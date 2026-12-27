import type { Step, TestCase } from '@qa/core';
import { describe, expect, it } from 'vitest';
import { dropsBetween, exportWorkspace, importWorkspace, openDrops, parseWorkspace, strictnessOf, totalsOf, WorkspaceStore, type KeyValueStore, type StrictEntry } from './index';

const memory = (first?: string): KeyValueStore & { raw: () => string } => {
  const data = new Map<string, unknown>();
  let last = first ?? '';
  return { get: () => (last === '' ? null : last), set: (key: string, value: string) => { data.set(key, value); last = value; }, remove: () => void (last = ''), raw: () => last } as unknown as KeyValueStore & { raw: () => string };
};
const shown = (text: string): Partial<Step> => ({ kind: 'expectVisible', text });
const absent = (text: string): Partial<Step> => ({ kind: 'expectHidden', text });
const exact = (label: string, number: number): Partial<Step> => ({ kind: 'expectValue', label, expected: { number } });
const test = (id: string, ...steps: Array<Partial<Step>>): TestCase => ({ id, title: `Test ${id}`, locale: 'en', appId: 'shop', startPath: '', source: '', steps: steps.map((step, i) => ({ id: `s${i + 1}`, source: '', ...step })) }) as unknown as TestCase;
const between = (was: Array<Partial<Step>>, now: Array<Partial<Step>>): string[] => dropsBetween(strictnessOf(test('a', ...was), 'automation'), strictnessOf(test('a', ...now), 'automation'));
const log = (work: WorkspaceStore): Array<[StrictEntry['kind'], string]> => work.value.ledger.log.map((one) => [one.kind, one.drops.join(' ')]);

describe('what counts as weaker', () => {
  it.each<[string, Array<Partial<Step>>, Array<Partial<Step>>, string[]]>([
    ['a check less', [shown('Order placed'), exact('Total', 150)], [shown('Order placed')], ['fewer-checks']],
    ['an exact value turned into a text', [exact('Total', 150)], [shown('Total')], ['less-specific']],
    ['a shorter piece of the same text', [shown('Order placed')], [shown('Order')], ['less-specific']],
    ['only absence is left', [shown('Order placed')], [absent('Error')], ['less-specific', 'only-absence']],
    ['the last check gone', [shown('Order placed')], [], ['fewer-checks']],
    ['other words', [shown('Order placed')], [shown('Thank you')], []],
    ['another number', [exact('Total', 150)], [exact('Total', 15)], []],
    ['a longer text', [shown('Order')], [shown('Order placed')], []],
    ['one more check', [shown('Order placed')], [shown('Order placed'), absent('Error')], []],
    ['another order', [shown('A'), exact('Total', 1)], [exact('Total', 1), shown('A')], []],
    ['a weak one added does not hide that a strong one went', [exact('Total', 150), shown('A')], [shown('A'), absent('Error')], ['less-specific']],
    ['only absence before and after', [absent('A')], [absent('B')], []],
  ])('%s', (_, was, now, drops) => expect(between(was, now)).toEqual(drops));
});

describe('the ledger', () => {
  it('writes down a new test, a stricter one, and a drop that waits for a person', () => {
    const work = new WorkspaceStore(memory());
    work.saveTest(test('a', shown('Order placed')));
    work.saveTest(test('a', shown('Order placed'), exact('Total', 150)));
    work.saveTest(test('a', shown('Order placed')));
    expect(log(work)).toEqual([['new', ''], ['change', ''], ['drop', 'fewer-checks']]);
    expect(openDrops(work.value, 'shop')).toHaveLength(1);
    expect(openDrops(work.value, 'other')).toEqual([]);
    // Runs, a second look and other work change nothing.
    work.addGlossary({ term: 'x', locale: 'en', kind: 'text', value: 'y' });
    expect(log(work)).toHaveLength(3);
  });
  it('small steps are one drop, measured against the strictest state', () => {
    const work = new WorkspaceStore(memory());
    work.saveTest(test('a', shown('Order placed'), shown('Thank you'), exact('Total', 150)));
    work.saveTest(test('a', shown('Order placed'), shown('Thank you')));
    work.saveTest(test('a', shown('Order placed')));
    const [open, ...more] = openDrops(work.value, 'shop');
    expect(more).toEqual([]);
    expect([open?.was?.checks.length, open?.now?.checks.length]).toEqual([3, 1]);
    work.saveTest(test('a', shown('Order placed'), shown('Thank you')));
    expect(openDrops(work.value, 'shop')[0]?.now?.checks).toHaveLength(2);
  });
  it('as strict as before closes it, and only accepting moves the measure', () => {
    const work = new WorkspaceStore(memory());
    const strict = test('a', shown('Order placed'), exact('Total', 150));
    work.saveTest(strict);
    work.saveTest(test('a', shown('Order placed')));
    work.saveTest(strict);
    expect([openDrops(work.value, 'shop').length, work.value.ledger.log.at(-1)?.kind]).toEqual([0, 'back']);
    work.saveTest(test('a', shown('Order placed')));
    const id = openDrops(work.value, 'shop')[0]?.id ?? '';
    expect(work.acceptDrop('nothing')).toBe(false);
    expect(work.acceptDrop(id, 7)).toBe(true);
    expect(work.acceptDrop(id, 8)).toBe(false);
    expect(work.value.ledger.log.at(-1)).toMatchObject({ id, acceptedAt: 7 });
    expect(openDrops(work.value, 'shop')).toEqual([]);
    work.saveTest(test('a'));
    expect(openDrops(work.value, 'shop')[0]).toMatchObject({ was: { checks: [{ text: 'Order placed' }] }, drops: ['fewer-checks'] });
  });
  it('a deleted test and one that no longer runs by itself are drops too', () => {
    const work = new WorkspaceStore(memory());
    work.saveTest(test('a', shown('A')));
    work.saveTest(test('b', shown('B')));
    work.updateTest('a', (saved) => (saved.type = 'first-manual'));
    work.removeTest('b');
    expect(openDrops(work.value, 'shop').map((one) => [one.testId, one.drops, one.now === null])).toEqual([['a', ['skipped'], false], ['b', ['removed'], true]]);
    expect(work.value.ledger.log.at(-1)?.suite).toEqual({ tests: 1, skipped: 1, checks: 0, exact: 0, absent: 0, onlyAbsent: 0 });
    // Making it again as it was closes the drop.
    work.saveTest(test('b', shown('B')));
    expect(openDrops(work.value, 'shop').map((one) => one.testId)).toEqual(['a']);
    work.removeTest('b');
    work.acceptDrop(openDrops(work.value, 'shop').find((one) => one.testId === 'b')?.id ?? '');
    expect(openDrops(work.value, 'shop').map((one) => one.testId)).toEqual(['a']);
  });
  it('work saved earlier starts with "no earlier record", and a check that goes right after is noticed', () => {
    const old = JSON.stringify({ version: 2, tests: [{ id: 'a', title: 'Test a', test: test('a', shown('A'), shown('B')), history: [] }] });
    const work = new WorkspaceStore(memory(old));
    expect(work.value.ledger.log).toMatchObject([{ kind: 'start', was: null, now: { checks: [{ text: 'A' }, { text: 'B' }] } }]);
    work.saveTest(test('a', shown('A')));
    expect(log(work)).toEqual([['start', ''], ['drop', 'fewer-checks']]);
  });
  it('is saved, read back, exported and imported without losing an open drop', () => {
    const store = memory();
    const work = new WorkspaceStore(store);
    work.saveTest(test('a', shown('A'), shown('B')));
    work.saveTest(test('a', shown('A')));
    expect(new WorkspaceStore(store).value.ledger).toEqual(work.value.ledger);
    const read = importWorkspace(exportWorkspace(work.value, []).text, []);
    expect(read?.workspace.ledger).toEqual(work.value.ledger);
  });
  it('drops what was tampered with, and never a password into the ledger', () => {
    const bad = { base: { a: { appId: 'shop', title: 'x', is: { skipped: 'no', checks: [] } } }, log: [{ id: 'd1', at: 1, appId: 'shop', testId: 'a', title: 'x', kind: 'drop', was: null, now: null, drops: [], suite: {} }, 7] };
    expect(parseWorkspace(JSON.stringify({ version: 2, ledger: bad }))?.ledger).toEqual({ base: {}, log: [] });
    const secret = strictnessOf(test('a', { kind: 'fill', target: { name: 'Password' }, value: 'Hunter2-long' } as Partial<Step>, shown('Hello Hunter2-long')), 'automation');
    expect(JSON.stringify(secret)).not.toContain('Hunter2-long');
  });
  it('counts what the suite looks at, without the tests that do not run', () => {
    const work = new WorkspaceStore(memory());
    work.saveTest(test('a', shown('A'), exact('Total', 1)));
    work.saveTest(test('b', absent('Error')));
    work.saveTest(test('c', shown('C')), 'manual');
    expect(totalsOf(work.value.tests, 'shop')).toEqual({ tests: 3, skipped: 1, checks: 3, exact: 1, absent: 1, onlyAbsent: 1 });
  });
});
