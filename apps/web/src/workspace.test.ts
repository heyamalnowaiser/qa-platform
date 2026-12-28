import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adviseRelease } from '@qa/advisor';
import type { RunResult, TestCase } from '@qa/core';
import type { KeyValueStore } from './storage';
import { stepsMark, type Proof } from '@qa/proof';
import { codeWithoutSecrets, emptyWorkspace, exportWorkspace, homeSummary, importWorkspace, parseWorkspace, WorkspaceStore, type Workspace } from './workspace';

class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  get = (key: string): string | null => this.data.get(key) ?? null;
  set = (key: string, value: string): void => void this.data.set(key, value);
  remove = (key: string): void => void this.data.delete(key);
}

const test = (id: string): TestCase => ({ id, title: `Test ${id}`, locale: 'en', appId: 'dukkan', startPath: 'demo/shop/?lang=en#/', source: 'x', steps: [{ id: 's1', kind: 'expectVisible', source: 'x', text: 'Hello' }] });
const run = (result: RunResult['verdict']['result']): RunResult => ({
  testId: 't', driver: 'in-page', startedAt: 1, finishedAt: 2, attempts: [{ number: 1, outcome: { result, reason: 'check-failed' }, steps: [{ stepId: 's1', index: 0, kind: 'expectVisible', status: result === 'passed' ? 'ok' : 'check-failed', note: { code: 'text-not-seen', params: { text: 'Hello' } }, locator: { strategy: 'text', text: 'Hello' }, startedAt: 1, durationMs: 1, evidence: { takenAt: 1, url: '', title: '', visibleText: '' } }] }],
  verdict: { result, reason: result === 'passed' ? 'all-checks-held' : 'check-failed', cause: result === 'failed' ? 'product-bug' : null, ...(result === 'failed' ? { failedStepId: 's1' } : {}), expectations: [], citedAttempt: 1, attempts: 1 },
});

describe('workspace: save, export, import, reset', () => {
  it('saves to the store and loads again', () => {
    const store = new MemoryStore();
    const ws = new WorkspaceStore(store);
    ws.saveTest(test('a'));
    ws.addGlossary({ term: 'the basket', locale: 'en', kind: 'page', value: 'cart' });
    const again = new WorkspaceStore(store);
    expect(again.value.tests.map((t) => t.id)).toEqual(['a']);
    expect(again.value.glossary).toHaveLength(1);
  });

  it('exports, resets and imports back the same work', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.recordRun(test('a'), run('failed'));
    ws.decideScenario('sc-1', 'rejected');
    const file = ws.exportJson();
    ws.reset();
    expect(ws.value).toEqual(emptyWorkspace());
    expect(ws.importJson(file)).toBe(true);
    expect(ws.value.tests[0]?.lastRun).toMatchObject({ result: 'failed', cause: 'product-bug', failedStep: 1 });
    expect(ws.value.scenarios).toEqual({ 'sc-1': 'rejected' });
  });

  it('refuses a file that is not a workspace and changes nothing', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    expect(ws.importJson('not json')).toBe(false);
    expect(ws.importJson('{"version":1}')).toBe(false);
    expect(ws.value.tests).toHaveLength(1);
  });

  it('drops an imported test that points at another site', () => {
    const evil = { version: 2, tests: [{ id: 'x', title: 'x', test: { ...test('x'), startPath: 'https://example.com/' } }, { id: 'y', title: 'y', test: { ...test('y'), steps: [{ id: 's1', kind: 'open', pageId: 'p', source: '', path: '//example.com' }] } }, { id: 'ok', title: 'ok', test: test('ok') }] };
    expect(parseWorkspace(JSON.stringify(evil))?.tests.map((t) => t.id)).toEqual(['ok']);
  });

  it('drops a step that lacks a field it is read by, and a run with no known result, and keeps the rest', () => {
    const step = (more: object): object => ({ id: 's1', source: 'x', ...more });
    const broken = [step({ kind: 'click' }), step({ kind: 'fill', target: { name: 'Email' } }), step({ kind: 'fill', value: 'x' }), step({ kind: 'expectVisible' }), step({ kind: 'expectValue', label: 'Total' }), step({ kind: 'open', path: ' https://elsewhere.invalid/' }), step({ kind: 'open', path: '/\\elsewhere.invalid' })];
    const good = { at: 5, result: 'failed', reason: 'check-failed', cause: 'product-bug', attempts: 1 };
    const file = JSON.stringify({
      version: 2,
      tests: [
        ...broken.map((one, i) => ({ id: `b${i}`, title: 'Broken', test: { ...test(`b${i}`), steps: [one] } })),
        { id: 'ok', title: 'Fine', test: test('ok'), lastRun: { at: 1 }, history: [{ at: 1 }, { ...good, result: 'splendid' }, { ...good, note: 'x', cause: 'moon' }, good] },
      ],
    });
    const read = parseWorkspace(file);
    expect(read?.tests.map((one) => one.id)).toEqual(['ok']);
    expect(read?.tests[0]?.lastRun).toBeUndefined();
    expect(read?.tests[0]?.history).toEqual([{ ...good, cause: null }, good]);
  });

  it('keeps the work that is here when new work cannot be taken in, and goes on saving', () => {
    const store = new MemoryStore();
    const ws = new WorkspaceStore(store);
    ws.saveTest(test('mine'));
    const broken = { ...emptyWorkspace(), tests: [{ id: 'x', title: 'x', locale: 'en', appId: 'dukkan', type: 'automation', createdAt: 0, history: [], test: { ...test('x'), steps: [{ id: 's1', kind: 'expectVisible' }] } }] } as unknown as ReturnType<typeof emptyWorkspace>;
    try {
      ws.replace(broken);
      ws.replace({ ...emptyWorkspace(), tests: null } as unknown as ReturnType<typeof emptyWorkspace>);
    } catch {
      // Refusing is fine; losing what was here is not.
    }
    ws.saveTest(test('later'));
    expect(new WorkspaceStore(store).value.tests.map((one) => one.id)).toContain('later');
  });

  it('never lets a typed password leave in code that was edited by hand', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    const typed: TestCase = { ...test('a'), steps: [{ id: 's1', kind: 'fill', source: 'x', target: { name: 'City' }, value: 'Riyadh' }] };
    ws.saveTest(typed);
    const code = ["await page.getByLabel('Password').fill('Real\\'Pass-77!');", "await page.locator('#x').fill(\"Other-88\");", "await page.getByLabel('City').fill('Riyadh');", 'const odd = 1;'].join('\n');
    ws.updateTest('a', (saved) => (saved.customCode = codeWithoutSecrets(code)));
    expect(ws.value.tests[0]?.customCode).toBe(code.replace("Real\\'Pass-77!", '[hidden]'));
    const file = exportWorkspace(ws.value, []).text;
    expect(file).not.toMatch(/Pass-77|Other-88/);
    expect(file).toContain("fill('Riyadh')");
  });

  it('replaces a glossary term instead of keeping two meanings', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.addGlossary({ term: 'Pay', locale: 'en', kind: 'button', value: 'Checkout' });
    ws.addGlossary({ term: 'pay', locale: 'en', kind: 'button', value: 'Apply' });
    expect(ws.value.glossary).toEqual([{ term: 'pay', locale: 'en', kind: 'button', value: 'Apply' }]);
  });

  it('counts the same issue again instead of listing it twice', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    const issue = { fingerprint: 'f1', kind: 'failed-check' as const, appId: 'dukkan', locale: 'en' as const, what: { code: 'text-not-seen', params: {} }, steps: ['Open the cart'], testIds: ['a'] };
    ws.reportIssue(issue);
    ws.setIssueStatus(ws.value.issues[0]?.id ?? '', 'closed');
    const again = ws.reportIssue({ ...issue, testIds: ['b'] });
    expect(ws.value.issues).toHaveLength(1);
    expect(again).toMatchObject({ count: 2, status: 'open', testIds: ['a', 'b'] });
  });
});

const answer = (ws: WorkspaceStore, appId = 'dukkan'): [string, string[]] => {
  const advice = adviseRelease(ws.value, appId, 1000);
  return [advice.answer, [...advice.untested, ...advice.found].filter((one) => one.weight !== 'note').map((one) => one.code)];
};

describe('home summary and the release advice from it', () => {
  it('says there is not enough evidence when nothing passed yet', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    expect(answer(ws)).toEqual(['needs-review', ['nothing-saved']]);
    ws.saveTest(test('a'));
    const summary = homeSummary(ws.value, 'dukkan');
    expect(answer(ws)).toEqual(['needs-review', ['never-run', 'version-unknown']]);
    expect(summary.needsYou.neverRun).toHaveLength(1);
  });

  it('says no when a saved test failed or an issue is open', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.saveTest(test('b'));
    ws.recordRun(test('a'), run('passed'));
    ws.recordRun(test('b'), run('failed'));
    const summary = homeSummary(ws.value, 'dukkan');
    expect(answer(ws)).toEqual(['no-go', ['version-unknown', 'test-failed']]);
    expect(summary.broken.tests.map((t) => t.id)).toEqual(['b']);
    expect(summary.counts).toEqual({ tests: 2, passed: 1, failed: 1, other: 0, notRun: 0 });
  });

  it('says go only when every saved automation test passed on a version somebody named, and review when something is unsettled', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.recordRun(test('a'), run('passed'));
    expect(answer(ws)).toEqual(['needs-review', ['version-unknown']]);
    expect(ws.setVersion('dukkan', '  1.0 ', 0)).toBe(true);
    expect(answer(ws)).toEqual(['go', []]);
    // The same name again is no new version. Another name is, and what ran before it no longer counts.
    expect(ws.setVersion('dukkan', '1.0', 500)).toBe(false);
    ws.saveTest(test('m'), 'first-manual');
    expect(answer(ws)).toEqual(['needs-review', ['first-manual']]);
    expect(answer(ws, 'another-app')).toEqual(['needs-review', ['nothing-saved']]);
    expect(ws.setVersion('dukkan', '1.1', 600)).toBe(true);
    expect(answer(ws)).toEqual(['needs-review', ['first-manual', 'other-version']]);
    // It is kept, travels with the export, and work from before it opens without one.
    expect(parseWorkspace(ws.exportJson())?.versions).toEqual({ dukkan: [{ name: '1.0', at: 0 }, { name: '1.1', at: 600 }] });
    expect(parseWorkspace(JSON.stringify({ version: 2, versions: { dukkan: [{ name: 5 }, { name: ' ', at: 1 }], x: 'no' } }))?.versions).toEqual({});
  });

  it('a pass dated by a wrong clock does not stay in front of a later failure', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.recordRun(test('a'), { ...run('passed'), finishedAt: Date.now() + 5 * 3600_000 });
    ws.recordRun(test('a'), { ...run('failed'), finishedAt: Date.now() });
    expect(ws.test('a')?.lastRun?.result).toBe('failed');
  });

  it('remembers how elements were found only from a passing run', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.recordRun(test('a'), run('failed'));
    expect(ws.test('a')?.locators).toBeUndefined();
    ws.recordRun(test('a'), run('passed'));
    expect(ws.test('a')?.locators).toEqual({ s1: { strategy: 'text', text: 'Hello' } });
  });
});

describe('the proof that a test can fail, kept with the test', () => {
  const proofFor = (t: TestCase): Proof => ({ at: 5, steps: stepsMark(t), outcome: 'proven', faults: [{ kind: 'error-page', stepId: 'start', checks: ['s1'], outcome: 'caught', endedAt: 's1', silent: [] }], unchecked: [], left: 0 });

  it('is kept beside the test and touches neither its last run, its history nor the answer on Home', () => {
    const store = new MemoryStore();
    const ws = new WorkspaceStore(store);
    ws.saveTest(test('a'));
    ws.recordRun(test('a'), run('passed'));
    const before = structuredClone(ws.value.tests[0]);
    const home = answer(ws);
    ws.recordProof('a', { ...proofFor(test('a')), outcome: 'weak', faults: [{ kind: 'error-page', stepId: 'start', checks: ['s1'], outcome: 'missed', silent: ['s1'] }] });
    const saved = new WorkspaceStore(store).value.tests[0];
    expect(saved?.proof?.outcome).toBe('weak');
    expect({ ...saved, proof: undefined }).toEqual({ ...before, proof: undefined });
    expect(answer(ws)).toEqual(home);
  });

  it('is dropped when the test is saved with other steps or another typed value, and kept when nothing changed', () => {
    const typed = (value: string): TestCase => ({ ...test('a'), steps: [{ id: 's0', kind: 'fill', source: '', target: { name: 'Code' }, value }, ...test('a').steps] });
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(typed('one'));
    ws.recordProof('a', proofFor(typed('one')));
    ws.saveTest(typed('one'));
    expect(ws.test('a')?.proof).toBeDefined();
    ws.saveTest(typed('two'));
    expect(ws.test('a')?.proof).toBeUndefined();
    // A proof that comes back after the test was edited is about a test that is gone.
    ws.recordProof('a', proofFor(test('a')));
    expect(ws.test('a')?.proof).toBeUndefined();
  });

  it('work saved before this feature opens as it is, and a broken proof is dropped without the test', () => {
    const old = JSON.stringify({ version: 2, tests: [{ id: 'a', title: 'A', type: 'automation', createdAt: 1, history: [], test: test('a') }] });
    expect(parseWorkspace(old)?.tests[0]).toMatchObject({ id: 'a' });
    expect(parseWorkspace(old)?.tests[0]).not.toHaveProperty('proof');
    const bad = JSON.stringify({ version: 2, tests: [{ id: 'a', title: 'A', type: 'automation', createdAt: 1, history: [], test: test('a'), proof: { ...proofFor(test('a')), faults: [] } }] });
    expect(parseWorkspace(bad)?.tests).toHaveLength(1);
    expect(parseWorkspace(bad)?.tests[0]).not.toHaveProperty('proof');
  });

  it('leaves in the export file and comes back whole', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(test('a'));
    ws.recordProof('a', proofFor(test('a')));
    const file = exportWorkspace(ws.value, ['s1', 'proven', 'caught']).text;
    expect(importWorkspace(file, [])?.workspace.tests[0]?.proof).toEqual(proofFor(test('a')));
  });
});

describe('saved work that cannot be read is never lost without a word', () => {
  const whole = (): string => {
    const store = new MemoryStore();
    const ws = new WorkspaceStore(store);
    ws.saveTest(test('a'));
    ws.saveTest(test('b'));
    return store.get('workspace') ?? '';
  };

  it('keeps a copy before anything new takes its place, and says so until the person lets it go', () => {
    const store = new MemoryStore();
    const broken = whole().slice(0, 200);
    store.set('workspace', broken);
    const ws = new WorkspaceStore(store);
    expect(ws.unread).toEqual({ raw: broken, lost: null, kept: true });
    ws.saveTest(test('new'));
    // Also at the next visit, when the new work reads well.
    const next = new WorkspaceStore(store);
    expect(next.value.tests.map((t) => t.id)).toEqual(['new']);
    expect(next.unread?.raw).toBe(broken);
    next.letUnreadGo();
    expect(new WorkspaceStore(store).unread).toBeNull();
    expect(new WorkspaceStore(store).value.tests.map((t) => t.id)).toEqual(['new']);
  });

  it('counts the parts it could not read and keeps the rest', () => {
    const data = JSON.parse(whole()) as { tests: Array<{ test: { startPath: string } }> };
    if (data.tests[1]) data.tests[1].test.startPath = 'https://elsewhere.example/';
    const store = new MemoryStore();
    store.set('workspace', JSON.stringify(data));
    const ws = new WorkspaceStore(store);
    expect(ws.value.tests.map((t) => t.id)).toEqual(['a']);
    expect(ws.unread).toMatchObject({ lost: 1, kept: true });
    expect(importWorkspace(JSON.stringify(data), [])?.lost).toBe(1);
  });

  it('saves nothing new while there is no room for a copy, until the person decides', () => {
    const store = new MemoryStore();
    store.set('workspace', 'broken');
    const set = store.set;
    store.set = (key, value) => (key.startsWith('unread:') ? undefined : set(key, value));
    const ws = new WorkspaceStore(store);
    expect(ws.unread?.kept).toBe(false);
    ws.saveTest(test('new'));
    expect(store.get('workspace')).toBe('broken');
    ws.letUnreadGo();
    expect(new WorkspaceStore(store).value.tests.map((t) => t.id)).toEqual(['new']);
  });

  it('lets go only of the copy that was shown; an older one is shown next', () => {
    const store = new MemoryStore();
    store.set('workspace', 'broken A');
    new WorkspaceStore(store).saveTest(test('a'));
    store.set('workspace', 'broken B');
    const ws = new WorkspaceStore(store);
    ws.saveTest(test('b'));
    const first = ws.unread?.raw;
    ws.letUnreadGo();
    expect([first, ws.unread?.raw].sort()).toEqual(['broken A', 'broken B']);
    ws.letUnreadGo();
    expect(ws.unread).toBeNull();
    expect(new WorkspaceStore(store).unread).toBeNull();
  });

  it('starting again with every place for a copy taken keeps the copies', () => {
    const store = new MemoryStore();
    for (const raw of ['one', 'two', 'three', 'four']) {
      store.set('workspace', raw);
      new WorkspaceStore(store);
    }
    const ws = new WorkspaceStore(store);
    expect(ws.unread).toMatchObject({ raw: 'four', kept: false });
    ws.letUnreadGo();
    ws.saveTest(test('new'));
    expect(ws.unread).toMatchObject({ kept: true });
    expect(new WorkspaceStore(store).value.tests.map((t) => t.id)).toEqual(['new']);
  });

  it('the newest manual session is there however many came before, and long code is not dropped unsaid', () => {
    const base = JSON.parse(whole()) as Workspace;
    const old = JSON.parse(readFileSync(new URL('./testing/old-work/stage-9.json', import.meta.url), 'utf8')) as Workspace;
    const [session] = old.sessions;
    if (!session || !base.tests[0]) throw new Error('nothing to copy');
    base.sessions = Array.from({ length: 700 }, (_, i) => ({ ...session, id: `s-${i}` }));
    base.tests[0].customCode = 'x'.repeat(150_000);
    const store = new MemoryStore();
    store.set('workspace', JSON.stringify(base));
    const ws = new WorkspaceStore(store);
    expect(ws.unread).toBeNull();
    expect(ws.value.sessions.at(-1)?.id).toBe('s-699');
    expect(ws.value.tests[0]?.customCode).toHaveLength(150_000);
    base.tests[0].customCode = 'x'.repeat(1_000_001);
    expect(importWorkspace(JSON.stringify(base), [])?.lost).toBe(1);
  });

  it('knows whether what is here is what is saved', () => {
    const store = new MemoryStore();
    const ws = new WorkspaceStore(store);
    ws.saveTest(test('a'));
    expect(ws.stored).toBe(true);
    store.set = () => undefined;
    ws.saveTest(test('b'));
    expect(ws.stored).toBe(false);
  });

  it('takes up what another window saved, so neither writes over the other', () => {
    const store = new MemoryStore();
    const [one, two] = [new WorkspaceStore(store), new WorkspaceStore(store)];
    one.saveTest(test('a'));
    two.refresh('workspace:other');
    expect(two.value.tests).toEqual([]);
    two.refresh('workspace');
    two.saveTest(test('b'));
    expect(new WorkspaceStore(store).value.tests.map((t) => t.id)).toEqual(['a', 'b']);
  });
});

/** Saved work written by the real code of earlier versions (see testing/old-work/README.md). */
describe('work saved by every earlier version', () => {
  const folder = new URL('./testing/old-work/', import.meta.url);
  const files = readdirSync(folder).filter((name) => name.endsWith('.json'));
  it('is there for every stage that changed what is saved', () => expect(files).toHaveLength(9));

  for (const name of files) {
    it(`${name}: opens whole, survives a save, and exports and imports`, () => {
      const raw = readFileSync(new URL(name, folder), 'utf8');
      const old = JSON.parse(raw) as Record<string, unknown[]>;
      const store = new MemoryStore();
      store.set('workspace', raw);
      const ws = new WorkspaceStore(store);
      expect(ws.unread).toBeNull();
      const kinds = ['tests', 'issues', 'glossary', 'features', 'cases', 'sessions', 'situations'] as const;
      for (const kind of kinds) expect(ws.value[kind], kind).toHaveLength(old[kind]?.length ?? 0);
      // Everything that was in an old test is still in it.
      old.tests?.forEach((test, i) => expect(ws.value.tests[i]).toMatchObject(test as object));
      expect(ws.value.scenarios).toEqual(old.scenarios);
      ws.addGlossary({ term: 'new', locale: 'en', kind: 'page', value: 'home' });
      expect(new WorkspaceStore(store).value.tests).toEqual(ws.value.tests);
      const read = importWorkspace(exportWorkspace(ws.value, ['demo1234', '4321']).text, ['demo1234', '4321']);
      expect(read?.lost).toBe(0);
      expect(read?.workspace.tests).toEqual(ws.value.tests);
    });
  }
});
