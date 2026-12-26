import { describe, expect, it } from 'vitest';
import type { TestCase } from '@qa/core';
import { exportWorkspace, importWorkspace } from './exchange';
import { caseProblems, LIMITS, parseSessions, sessionResult, type CaseDraft } from './manual';
import { emptyWorkspace, homeSummary, parseWorkspace, picturesOf, WorkspaceStore, type Workspace } from './workspace';
import type { KeyValueStore } from './storage';

class MemoryStore implements KeyValueStore {
  data = new Map<string, string>();
  get = (key: string): string | null => this.data.get(key) ?? null;
  set = (key: string, value: string): void => void this.data.set(key, value);
  remove = (key: string): void => void this.data.delete(key);
}
const draft = (over: Partial<CaseDraft> = {}): CaseDraft => ({ appId: 'dukkan', locale: 'ar', kind: 'case', title: 'إضافة منتج للسلة', priority: 'high', before: '', steps: [{ action: 'افتحي المتجر', expected: 'تظهر المنتجات' }, { action: 'أضيفي قهوة', expected: 'السلة فيها 1' }], requirementIds: [], ...over });
const login = (id: string, password: string, field = 'Password'): TestCase => ({ id, title: 'Log in', locale: 'en', appId: 'dukkan', startPath: 'demo/shop/', source: `type "${password}" in "${field}"`, steps: [{ id: 's1', kind: 'fill', source: `type "${password}" in "${field}"`, target: { name: field }, value: password }, { id: 's2', kind: 'expectVisible', source: 'x', text: 'Welcome' }] });
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('manual cases', () => {
  it('says what is missing before a case is kept', () => {
    expect(caseProblems(draft({ title: '  ' }))).toContain('no-title');
    expect(caseProblems(draft({ steps: [{ action: ' ', expected: '' }] }))).toContain('no-steps');
    expect(caseProblems(draft({ steps: [{ action: 'a', expected: '' }, { action: '', expected: 'a result with nothing to do' }] }))).toContain('no-steps');
    expect(caseProblems(draft({ before: 'x'.repeat(LIMITS.text + 1) }))).toContain('too-long');
    expect(caseProblems(draft())).toEqual([]);
  });

  it('creates, edits, copies, moves and removes', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    const a = ws.saveCase(draft());
    const b = ws.saveCase(draft({ title: 'B' }));
    ws.saveCase({ ...a, title: 'A2' });
    expect(ws.value.cases.map((c) => c.title)).toEqual(['A2', 'B']);
    expect(ws.value.cases[0]?.id).toBe(a.id);
    ws.moveCase(b.id, a.id);
    expect(ws.value.cases.map((c) => c.title)).toEqual(['B', 'A2']);
    const copy = ws.duplicateCase(a.id, (title) => `${title}+`);
    expect(copy?.id).not.toBe(a.id);
    ws.removeCase(a.id);
    expect(ws.value.cases.map((c) => c.title)).toEqual(['B', 'A2+']);
  });

  it('forgets a link to a feature or requirement that was removed', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    const feature = ws.saveFeature({ appId: 'dukkan', name: 'السلة', requirements: [{ id: '', ref: 'REQ-1', text: 'المجموع صحيح' }, { id: '', ref: '', text: 'الكمية تتغير' }] });
    const ids = feature.requirements.map((r) => r.id);
    const made = ws.saveCase(draft({ featureId: feature.id, requirementIds: ids }));
    ws.saveFeature({ ...feature, requirements: feature.requirements.slice(0, 1) });
    expect(ws.value.cases[0]?.requirementIds).toEqual(ids.slice(0, 1));
    ws.removeFeature(feature.id);
    expect(ws.value.cases[0]).toMatchObject({ id: made.id, requirementIds: [] });
    expect(ws.value.cases[0]?.featureId).toBeUndefined();
  });
});

describe('manual sessions', () => {
  const start = (): { ws: WorkspaceStore; store: MemoryStore; id: string; steps: string[] } => {
    const store = new MemoryStore();
    const ws = new WorkspaceStore(store);
    const made = ws.saveCase(draft());
    const session = ws.startSession(made.id);
    if (!session) throw new Error('no session');
    return { ws, store, id: session.id, steps: session.steps.map((s) => s.id) };
  };

  it('keeps every answer at once, pauses, and goes on where it stopped after a restart', () => {
    const { ws, store, id, steps } = start();
    ws.recordStep(id, steps[0] ?? '', { result: 'passed', note: 'تمام' });
    ws.changeSession(id, (s) => (s.at = 1));
    // The browser is closed without a pause.
    const again = new WorkspaceStore(store);
    expect(again.session(id)).toMatchObject({ status: 'paused', at: 1 });
    const resumed = again.startSession(again.value.cases[0]?.id ?? '');
    expect(resumed?.id).toBe(id);
    expect(resumed?.steps[0]).toMatchObject({ result: 'passed', note: 'تمام' });
    expect(again.value.sessions).toHaveLength(1);
    expect(ws.value.sessions).toHaveLength(1);
  });

  it('never calls a session passed when a step was skipped or not reached', () => {
    const { ws, id, steps } = start();
    ws.recordStep(id, steps[0] ?? '', { result: 'passed' });
    const now = (): string => sessionResult(ws.session(id) as never);
    expect(now()).toBe('inconclusive');
    ws.recordStep(id, steps[1] ?? '', { result: 'skipped' });
    expect(now()).toBe('inconclusive');
    ws.recordStep(id, steps[1] ?? '', { result: 'blocked' });
    expect(now()).toBe('blocked');
    ws.recordStep(id, steps[0] ?? '', { result: 'failed' });
    expect(now()).toBe('failed');
    ws.recordStep(id, steps[0] ?? '', { result: 'passed' });
    ws.recordStep(id, steps[1] ?? '', { result: 'passed' });
    expect(now()).toBe('passed');
  });

  it('keeps a finished session as it was, whatever happens to the case', () => {
    const { ws, id, steps } = start();
    ws.recordStep(id, steps[0] ?? '', { result: 'failed' });
    ws.finishSession(id);
    expect(ws.recordStep(id, steps[0] ?? '', { result: 'passed' })).toBeNull();
    const made = ws.value.cases[0];
    if (made) ws.saveCase({ ...made, title: 'changed', steps: [{ action: 'other', expected: '' }] });
    ws.removeCase(made?.id ?? '');
    expect(ws.session(id)).toMatchObject({ title: 'إضافة منتج للسلة', status: 'finished' });
    expect(ws.session(id)?.steps[0]?.result).toBe('failed');
  });

  it('is always a person\'s work, whatever a file says', () => {
    const { ws } = start();
    const raw = JSON.parse(JSON.stringify(ws.value.sessions)) as Array<Record<string, unknown>>;
    expect(parseSessions(raw.map((s) => ({ ...s, source: 'machine', status: 'running' })))[0]).toMatchObject({ source: 'manual', status: 'paused' });
  });

  it('never lets a manual pass alone say "yes" on Home, and lets a manual failure stop a "yes"', () => {
    const { ws, id, steps } = start();
    for (const step of steps) ws.recordStep(id, step, { result: 'passed' });
    ws.finishSession(id);
    expect(homeSummary(ws.value, 'dukkan').release).toBe('no-evidence');
    const auto = login('a', 'x', 'Email');
    ws.saveTest(auto);
    ws.updateTest('a', (t) => (t.lastRun = { at: 1, result: 'passed', cause: null, reason: 'all-checks-held', attempts: 1 }));
    expect(homeSummary(ws.value, 'dukkan').release).toBe('yes');
    const second = ws.startSession(ws.value.cases[0]?.id ?? '');
    ws.recordStep(second?.id ?? '', steps[0] ?? '', { result: 'failed' });
    ws.finishSession(second?.id ?? '');
    const summary = homeSummary(ws.value, 'dukkan');
    expect(summary.release).toBe('needs-review');
    expect(summary.needsYou.byHandBad).toHaveLength(1);
  });
});

describe('work from before Stage 6', () => {
  it('still opens, with nothing lost and nothing invented', () => {
    const old = { version: 2, glossary: [{ term: 'السلة', locale: 'ar', kind: 'page', value: 'cart' }], tests: [{ id: 'a', title: 'a', test: login('a', 'x', 'Email'), type: 'automation', createdAt: 5, history: [{ at: 1, result: 'passed', cause: null, reason: 'all-checks-held', attempts: 1 }] }], issues: [{ id: 'i', fingerprint: 'f', kind: 'finding', appId: 'dukkan', locale: 'ar', what: { code: 'finding-raw-text', params: { detail: 'x' } }, steps: ['a'], evidence: ['b'], basis: 'general', testIds: [], count: 3, firstSeen: 1, lastSeen: 2, status: 'closed' }], scenarios: { s: 'accepted' } };
    const ws = parseWorkspace(JSON.stringify(old));
    expect(ws).toMatchObject({ glossary: old.glossary, scenarios: old.scenarios, features: [], cases: [], sessions: [] });
    expect(ws?.tests[0]).toMatchObject({ id: 'a', history: [{ result: 'passed' }] });
    expect(ws?.issues[0]).toEqual(old.issues[0]);
  });

  it('drops broken pieces of a file and keeps the good ones', () => {
    const ws = parseWorkspace(JSON.stringify({ version: 2, features: [null, { id: 'f1', appId: 'dukkan', name: 'F', requirements: [{ id: 'r1', text: 'ok' }, { id: '../x', text: 'bad' }] }], cases: 'nonsense', sessions: [{ id: 's' }], issues: [{ id: 'x' }, 5] }));
    expect(ws?.features[0]?.requirements).toEqual([{ id: 'r1', ref: '', text: 'ok' }]);
    expect(ws?.cases).toEqual([]);
    expect(ws?.sessions).toEqual([]);
    expect(ws?.issues).toEqual([]);
  });
});

describe('a file that leaves the app', () => {
  const DEMO = ['demo1234', '4321'];
  const full = (): Workspace => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(login('demo', 'demo1234'));
    ws.saveTest(login('own', 'My$ecret "9"'));
    ws.saveTest(login('short', 'ab', 'PIN'));
    const feature = ws.saveFeature({ appId: 'dukkan', name: 'الدخول', requirements: [{ id: '', ref: 'R1', text: 'يدخل بالحساب الصحيح' }] });
    const made = ws.saveCase(draft({ featureId: feature.id, requirementIds: feature.requirements.map((r) => r.id), before: 'الرمز 4321 وكلمة المرور demo1234' }));
    const session = ws.startSession(made.id);
    ws.recordStep(session?.id ?? '', session?.steps[0]?.id ?? '', { result: 'failed', note: 'كتبت My$ecret "9" وما دخل', pictureId: 'pic-1' });
    ws.reportIssue({ fingerprint: 'x|My$ecret "9"', kind: 'manual', appId: 'dukkan', locale: 'ar', what: { code: 'user-report', params: { text: 'demo1234 ما يشتغل' } }, steps: ['a'], testIds: [], pictureIds: ['pic-1'] });
    return ws.value;
  };

  it('holds no password: not a demo one, not a typed one', () => {
    const { text, asks } = exportWorkspace(full(), DEMO, { 'pic-1': PNG });
    for (const secret of [...DEMO, 'My$ecret']) expect(text).not.toContain(secret);
    expect(JSON.parse(text).tests[2].test.steps[0]).toMatchObject({ value: '', secret: 'ask' });
    expect(asks).toBe(2);
  });

  it('comes back the same, with the demo accounts working and the rest asked for', () => {
    const before = full();
    const back = importWorkspace(exportWorkspace(before, DEMO, { 'pic-1': PNG, '../evil': PNG }).text, DEMO);
    expect(back?.pictures).toEqual({ 'pic-1': PNG });
    expect(back?.workspace.tests[0]).toEqual(before.tests[0]);
    expect(back?.workspace.tests[1]?.test.steps[0]).toMatchObject({ value: '', secret: 'ask' });
    expect(back?.workspace.features).toEqual(before.features);
    expect(back?.workspace.cases).toEqual(before.cases);
    expect(back?.workspace.sessions[0]).toMatchObject({ status: 'paused', steps: [{ result: 'failed', pictureId: 'pic-1' }, {}] });
    expect(picturesOf(back?.workspace ?? emptyWorkspace())).toEqual(new Set(['pic-1']));
  });

  it('keeps a value that is only an example', () => {
    const ws = new WorkspaceStore(new MemoryStore());
    ws.saveTest(login('wrong', 'wrong-value-123'));
    const { text, asks } = exportWorkspace(ws.value, DEMO, {}, ['wrong-value-123']);
    expect(asks).toBe(0);
    expect(importWorkspace(text, DEMO)?.workspace.tests).toEqual(ws.value.tests);
  });

  it('refuses what is not an export, and a picture that is not a picture', () => {
    expect(importWorkspace('nope', DEMO)).toBeNull();
    expect(importWorkspace('{"version":1}', DEMO)).toBeNull();
    expect(importWorkspace('[]', DEMO)).toBeNull();
    const file = JSON.stringify({ ...emptyWorkspace(), pictures: { a: 'data:image/svg+xml;base64,PHN2Zz4=', b: 'javascript:alert(1)', c: PNG } });
    expect(Object.keys(importWorkspace(file, DEMO)?.pictures ?? {})).toEqual(['c']);
  });
});
