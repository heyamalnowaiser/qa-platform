// @vitest-environment jsdom
import { twinBrief, twinLines } from '@qa/reports';
import { stepsMark } from '@qa/proof';
import type { TwinReport } from '@qa/twins';
import { describe, expect, it } from 'vitest';
import { TWIN_SET, twinTest } from './twin-set/cases';
import { WorkspaceStore, type KeyValueStore } from './workspace';

const [first] = TWIN_SET;
if (!first) throw new Error('no case');
const test = twinTest(first, 'en');
const report = (more: Partial<TwinReport> = {}): TwinReport => ({ at: 5, steps: stepsMark(test), engine: 'in-page', from: 'en', to: 'ar', first: { result: 'passed', reason: 'all-checks-held' }, twin: { result: 'passed', reason: 'all-checks-held' }, differences: [{ kind: 'untranslated', in: 'ar', stepId: test.steps[1]?.id ?? '', text: 'Qty', other: 'Qty', url: '/' }], unsure: 1, open: [], screens: 3, texts: 40, ...more }) as TwinReport;
const memory = (): KeyValueStore => { const kept = new Map<string, string>(); return { get: (key) => kept.get(key) ?? null, set: (key, value) => void kept.set(key, value), remove: (key) => void kept.delete(key) }; };
const store = (from = memory()): { work: WorkspaceStore; from: KeyValueStore } => ({ work: new WorkspaceStore(from), from });

describe('what a twin run found, kept', () => {
  it('stands beside the test, touches no run, and is there after opening the work again', () => {
    const { work, from } = store();
    const saved = work.saveTest(test);
    const before = JSON.stringify([saved.history, saved.lastRun]);
    work.recordTwins(saved.id, report());
    const again = store(from).work.test(saved.id);
    expect(again?.twins).toEqual(report());
    expect(JSON.stringify([again?.history, again?.lastRun])).toBe(before);
  });
  it('is not kept for other steps than the ones it was made with', () => {
    const { work } = store();
    const saved = work.saveTest(test);
    work.recordTwins(saved.id, report({ steps: 'other' }));
    expect(work.test(saved.id)?.twins).toBeUndefined();
  });
});

describe('what a twin run found, in words', () => {
  const say = (): string => 'a step';
  it('names the language, the text and what was seen only once', () => {
    const said = twinLines('en', test, report(), say).join('\n');
    expect(said).toContain('Not translated, Arabic: The Arabic page shows "Qty".');
    expect(said).toContain('Compared: 3 screens and 40 texts, English beside Arabic.');
    expect(said).toContain('not counted as a difference: 1');
    expect(twinLines('ar', test, report(), say).join('\n')).toContain('مو مترجم');
  });
  it('says why nothing was compared, and never "no difference" then', () => {
    const none = twinLines('en', test, report({ why: 'no-address', twin: undefined, differences: [] } as unknown as Partial<TwinReport>), say).join('\n');
    expect(none).toContain('Not compared');
    expect(none).not.toContain('No difference');
  });
  it('is empty for a test that was changed since', () => {
    const { work } = store();
    const saved = work.saveTest(test);
    expect(twinBrief('en', { ...saved, twins: report() }).length).toBeGreaterThan(0);
    expect(twinBrief('en', { ...saved, twins: report({ steps: 'other' }) })).toEqual([]);
  });
});
