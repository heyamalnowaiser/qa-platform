import type { Driver, Evidence, Step, StepObservation, TestCase } from '@qa/core';
import { describe, expect, it } from 'vitest';
import type { ClickStep, How, PersonaSite, Pressed } from './driver';
import { parsePersona, stateOf, type PersonaReport } from './model';
import { MAX_MOMENTS, planMoments } from './plan';
import { tryPersona, type PersonaEvent } from './try';

const open = (id: string, path: string): Step => ({ id, kind: 'open', source: '', pageId: path, path });
const click = (id: string, name: string): Step => ({ id, kind: 'click', source: '', target: { name } });
const fillIn = (id: string, name: string, value: string): Step => ({ id, kind: 'fill', source: '', target: { name }, value });
const sees = (id: string, text: string): Step => ({ id, kind: 'expectVisible', source: '', text });
const test = (...steps: Step[]): TestCase => ({ id: 't', title: 't', locale: 'en', appId: 'a', startPath: 'home', source: '', steps });

interface Rules {
  /** What a press leaves on the screen, by the way it was done. */
  after?: (how: How, count: number, app: FakeSite) => string[];
  held?: boolean;
  /** Something was kept from being sent during this way. */
  heldBack?: How;
  keys?: Pressed;
  gone?: boolean;
  follow?: Pressed | 'here' | null;
  after_reload?: string[];
  look?: { code: 'no-words'; params: Record<string, string> };
  reacted?: boolean;
}

/** One page with one button. What it shows depends on how it is pressed. */
class FakeSite implements Driver, PersonaSite {
  readonly kind = 'in-page' as const;
  shown: string[] = [];
  presses: How[] = [];
  resets = 0;
  reloads = 0;
  private count = 0;
  private back = false;
  constructor(readonly rules: Rules = {}) {}
  async reset(): Promise<void> {
    this.resets++;
    this.shown = [];
    this.count = 0;
    this.back = false;
  }
  private seen = (status: StepObservation['status'], code = 'x'): StepObservation => ({ status, note: { code, params: {} } });
  async perform(step: Step): Promise<StepObservation> {
    if (step.kind === 'click') return this.press(step, 'once');
    if (step.kind === 'expectVisible') return this.seen(this.shown.includes(step.text) ? 'ok' : 'check-failed');
    return this.seen('ok');
  }
  async press(step: ClickStep, how: How): Promise<Pressed> {
    this.presses.push(how);
    if (this.rules.held) return this.seen('held', 'needs-approval');
    if (how === 'keys' && this.rules.keys) return this.rules.keys;
    if (this.rules.heldBack === how) this.back = true;
    this.count++;
    this.shown = this.rules.after?.(how, this.count, this) ?? [`${step.target.name} done`];
    return { ...this.seen('ok'), ...(this.rules.reacted === undefined ? {} : { reacted: this.rules.reacted }) };
  }
  answer = async (): Promise<void> => undefined;
  isThere = async (): Promise<boolean> => !this.rules.gone;
  reload = async (): Promise<void> => {
    this.reloads++;
    this.count = 0;
    this.shown = [];
  };
  type = async (): Promise<Pressed> => this.seen('ok');
  follow = async (): Promise<Pressed | 'here' | null> => (this.rules.follow === undefined ? this.seen('ok') : this.rules.follow);
  look = async () => this.rules.look ?? null;
  heldBack = (): boolean => this.back;
  capture = async (): Promise<Evidence> => ({ takenAt: 0, url: 'home', title: '', visibleText: this.shown.join(' ') });
}

const buy = test(click('s1', 'Buy'), sees('s2', 'Buy done'));
const everything = (): boolean => true;

describe('what a personality tries', () => {
  it('only places with a check after them, and what the engine cannot do is named', () => {
    const one = test(open('s1', 'home'), click('s2', 'A'), open('s3', 'cart'), sees('s4', 'x'), click('s5', 'B'));
    expect(planMoments(one, 'impatient', everything).moments).toEqual([{ way: 'double', stepId: 's2' }, { way: 'hurry', stepId: 's2' }, { way: 'reload', stepId: 's2' }, { way: 'back', stepId: 's2' }]);
    expect(planMoments(one, 'impatient', (way) => way !== 'back')).toMatchObject({ cannot: ['back'], moments: [{}, {}, {}] });
    expect(planMoments(one, 'new', everything).moments).toEqual([{ way: 'links', stepId: 'all' }]);
    expect(planMoments(one, 'keyboard', everything).moments).toEqual([{ way: 'keys', stepId: 'all' }]);
    expect(planMoments(one, 'keyboard', () => false)).toEqual({ moments: [], left: 0, cannot: ['keys'] });
  });
  it('a form is sent too early only when the test fills it in, and a long test is not tried everywhere', () => {
    expect(planMoments(test(fillIn('s1', 'Name', 'x'), click('s2', 'Send'), sees('s3', 'x')), 'new', everything).moments).toEqual([{ way: 'early', stepId: 's2' }]);
    expect(planMoments(test(fillIn('s1', 'Name', ''), click('s2', 'Send'), sees('s3', 'x')), 'new', everything).moments).toEqual([]);
    const long = planMoments(test(...Array.from({ length: 12 }, (_, i) => click(`c${i}`, 'A')), sees('s', 'x')), 'impatient', everything);
    expect(long.moments.length).toBeLessThanOrEqual(MAX_MOMENTS);
    expect(long.left).toBeGreaterThan(0);
    expect(long.moments[0]).toEqual({ way: 'double', stepId: 'c11' });
  });
});

describe('a bug, or not', () => {
  const only = (report: PersonaReport | null, way: string) => report?.moments.find((one) => one.way === way);

  it('is a bug when it fails twice this way and passes when it is done calmly', async () => {
    const site = new FakeSite({ after: (how) => (how === 'twice' ? ['Error'] : ['Buy done']) });
    const report = await tryPersona(buy, site, 'impatient');
    expect(only(report, 'double')).toMatchObject({ outcome: 'bug', saw: { stepId: 's2', screen: 'Error' } });
    expect(site.presses.filter((how) => how === 'twice')).toHaveLength(2);
    expect(only(report, 'reload')).toMatchObject({ outcome: 'fine' });
    expect(stateOf(report as PersonaReport, buy)).toBe('bug');
  });
  it('is not decided when two slow presses end the same way: maybe the app means it', async () => {
    const site = new FakeSite({ after: (how, count) => (how === 'twice' || count === 2 ? ['Two bought'] : ['Buy done']) });
    expect(only(await tryPersona(buy, site, 'impatient'), 'double')).toMatchObject({ outcome: 'undecided', why: 'same-slowly' });
  });
  it('is not decided when the two tries do not agree', async () => {
    let tries = 0;
    const site = new FakeSite({ after: (how) => (how === 'twice' && ++tries === 1 ? ['Error'] : ['Buy done']) });
    expect(only(await tryPersona(buy, site, 'impatient'), 'double')).toMatchObject({ outcome: 'undecided', why: 'unclear' });
  });
  it('looks only when the second press is answered too, quick or slow', async () => {
    for (const calmPasses of [true, false]) {
      const site = new FakeSite();
      const press = site.press.bind(site);
      let presses = 0;
      site.reset = async () => void ((presses = 0), (site.shown = []));
      site.press = async (step, how) => ({ ...(await press(step, how)), ...((presses += how === 'twice' ? 2 : 1), {}) });
      // The error comes with the second answer, after "Buy done" was already on the screen.
      site.answer = async () => void (presses === 2 && (!calmPasses || site.presses.at(-1) === 'twice') && (site.shown = ['Error']));
      expect(only(await tryPersona(buy, site, 'impatient'), 'double')).toMatchObject(calmPasses ? { outcome: 'bug', saw: { screen: 'Error' } } : { outcome: 'undecided', why: 'same-slowly' });
    }
  });
  it('a double press that came too late to be quick is done once more, and is never called fine when it stays late', async () => {
    for (const [lateRuns, outcome] of [[1, { outcome: 'fine' }], [9, { outcome: 'undecided', why: 'not-done' }]] as const) {
      const site = new FakeSite();
      const press = site.press.bind(site);
      let late = 0;
      site.press = async (step, how) => ({ ...(await press(step, how)), ...(how === 'twice' && ++late <= lateRuns ? { late: true } : {}) });
      expect(only(await tryPersona(buy, site, 'impatient'), 'double')).toMatchObject(outcome);
      expect(late).toBe(2);
    }
  });
  it('is never a bug when something was kept from being sent: that was our doing', async () => {
    const site = new FakeSite({ heldBack: 'twice', after: (how) => (how === 'twice' ? ['Error'] : ['Buy done']) });
    expect(only(await tryPersona(buy, site, 'impatient'), 'double')).toMatchObject({ outcome: 'undecided', why: 'held' });
  });
  it('a control no key can press is a bug, only when an ordinary press is answered', async () => {
    const dead: Pressed = { status: 'error', note: { code: 'keys-dead', params: {} }, fact: { code: 'keys-dead', params: { name: 'Buy' } }, tabs: 3 };
    const report = await tryPersona(buy, new FakeSite({ keys: dead }), 'keyboard');
    expect(only(report, 'keys')).toMatchObject({ outcome: 'bug', fact: { code: 'keys-dead', params: { name: 'Buy' } } });
    expect(report?.tabs).toBe(3);
    // Pressing it again changes nothing on this page, with a mouse either: its silence says nothing about the keys.
    const silent = await tryPersona(test(click('s1', 'Buy'), { id: 's2', kind: 'expectHidden', source: '', text: 'Sold out' }), new FakeSite({ keys: dead, reacted: false }), 'keyboard');
    expect(only(silent, 'keys')).toMatchObject({ outcome: 'fine' });
  });
  it('a page no visible link leads to is advice, and the test goes on by its address', async () => {
    const one = test(open('s1', 'cart'), click('s2', 'Buy'), sees('s3', 'Buy done'));
    const report = await tryPersona(one, new FakeSite({ follow: null }), 'new');
    expect(report?.moments).toMatchObject([{ way: 'links', outcome: 'fine' }]);
    expect(report?.advice).toEqual([{ code: 'no-way', stepId: 's1', params: { page: 'cart' } }]);
  });
});

describe('what it does not do', () => {
  it('does not begin with a test that has no check, does not pass by itself, or gives it nothing to do', async () => {
    const site = new FakeSite();
    expect(await tryPersona(test(click('s1', 'Buy')), site, 'impatient')).toMatchObject({ why: 'no-checks', moments: [] });
    expect(site.resets).toBe(0);
    expect(await tryPersona(test(click('s1', 'Buy'), sees('s2', 'Nope')), site, 'impatient')).toMatchObject({ why: 'not-passing', first: { result: 'failed' }, moments: [] });
    expect(await tryPersona(buy, site, 'new')).toMatchObject({ why: 'nothing-to-do', moments: [] });
    // A press that is held on a real site never happens in any other way either.
    const held = new FakeSite({ held: true });
    expect(await tryPersona(buy, held, 'impatient')).toMatchObject({ why: 'not-passing', first: { reason: 'needs-approval' } });
    expect(held.presses).not.toContain('twice');
  });
  it('keeps nothing when it is stopped, tells how far it is, and leaves the test as it was', async () => {
    const before = JSON.stringify(buy);
    const events: PersonaEvent[] = [];
    let stop = false;
    expect(await tryPersona(buy, new FakeSite(), 'impatient', { stopped: () => stop, onEvent: (event) => (events.push(event), (stop = event.type === 'moment')) })).toBeNull();
    expect(events.map((one) => one.type)).toEqual(['first', 'moment']);
    expect(JSON.stringify(buy)).toBe(before);
  });
});

describe('a kept report', () => {
  it('is read back as it was, speaks only for the steps it was about, and rubbish is dropped', async () => {
    const report = (await tryPersona(buy, new FakeSite({ after: (how) => (how === 'twice' ? ['Error'] : ['Buy done']) }), 'impatient')) as PersonaReport;
    expect(parsePersona(JSON.parse(JSON.stringify(report)))).toEqual(report);
    expect(stateOf(report, test(click('s1', 'Sell'), sees('s2', 'Buy done')))).toBe('old');
    for (const bad of [null, 'x', {}, { ...report, persona: 'angry' }]) expect(parsePersona(bad)).toBeNull();
    // A way that is not this personality's, or an outcome nobody knows: the whole report is not believed.
    for (const bad of [{ way: 'keys', stepId: 's1', outcome: 'bug' }, { way: 'double', stepId: 's1', outcome: 'great' }]) expect(parsePersona({ ...report, moments: [bad] })).toBeNull();
  });
  it('is only fine when something was tried and nothing stayed open', async () => {
    const report = (await tryPersona(buy, new FakeSite(), 'impatient')) as PersonaReport;
    expect(stateOf(report, buy)).toBe('fine');
    expect(stateOf({ ...report, moments: [] }, buy)).toBe('undecided');
    expect(stateOf({ ...report, moments: [...report.moments, { way: 'double', stepId: 's1', outcome: 'undecided', why: 'held' }] }, buy)).toBe('undecided');
  });
});
