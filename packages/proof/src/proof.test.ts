import type { Driver, Evidence, Step, StepObservation, TestCase } from '@qa/core';
import { describe, expect, it } from 'vitest';
import type { FaultSite } from './driver';
import { isCurrent, parseProof, stepsMark, type Proof } from './model';
import { MAX_FAULTS, planFaults, runsAtMost } from './plan';
import { proveTest, type ProveEvent } from './prove';

const open = (id: string, path: string): Step => ({ id, kind: 'open', source: '', pageId: path, path });
const click = (id: string, name: string): Step => ({ id, kind: 'click', source: '', target: { name } });
const fillIn = (id: string, name: string, value: string): Step => ({ id, kind: 'fill', source: '', target: { name }, value });
const sees = (id: string, text: string): Step => ({ id, kind: 'expectVisible', source: '', text });
const lacks = (id: string, text: string): Step => ({ id, kind: 'expectHidden', source: '', text });
const test = (...steps: Step[]): TestCase => ({ id: 't', title: 't', locale: 'en', appId: 'a', startPath: 'home', source: '', steps });

/** A small app: pages with texts, buttons that add a text or lead to a page. */
class FakeApp implements Driver, FaultSite {
  readonly kind = 'in-page' as const;
  page = 'home';
  shown: string[] = [];
  ignoring = false;
  failed = false;
  resets = 0;
  presses: string[] = [];
  constructor(
    private readonly pages: Record<string, string[]>,
    private readonly buttons: Record<string, { adds?: string; opens?: string }> = {},
    private readonly quirks: { deaf?: boolean; shakesOff?: boolean; held?: string } = {},
  ) {}
  reset(path: string): Promise<void> {
    this.resets++;
    this.failed = false;
    return this.go(path);
  }
  private async go(path: string): Promise<void> {
    this.page = path;
    this.shown = [...(this.pages[path] ?? [])];
  }
  async perform(step: Step): Promise<StepObservation> {
    const seen = (status: StepObservation['status'], code = 'x'): StepObservation => ({ status, note: { code, params: {} } });
    if (step.kind === 'open') return this.go(step.path).then(() => seen('ok'));
    const texts = this.failed ? ['error'] : this.shown;
    if (step.kind === 'click' || step.kind === 'fill') {
      if (step.target.name === this.quirks.held) return seen('held', 'needs-approval');
      const button = this.buttons[step.target.name];
      if (!button || this.failed) return seen('not-found', 'clickable-not-found');
      if (this.ignoring && !this.quirks.deaf) return seen('ok');
      this.presses.push(step.target.name);
      if (button.opens) await this.go(button.opens);
      if (button.adds) this.shown.push(button.adds);
      return seen('ok');
    }
    if (step.kind === 'expectVisible') return seen(texts.includes(step.text) ? 'ok' : 'check-failed');
    if (step.kind === 'expectHidden') return seen(texts.includes(step.text) ? 'check-failed' : 'ok');
    return seen('error');
  }
  capture = async (): Promise<Evidence> => ({ takenAt: 0, url: this.page, title: '', visibleText: '' });
  ignore = async (): Promise<void> => void (this.ignoring = true);
  heed = async (): Promise<boolean> => {
    this.ignoring = false;
    return !this.quirks.deaf;
  };
  failPage = async (): Promise<void> => void (this.failed = !this.quirks.shakesOff);
  mendPage = async (): Promise<void> => void (this.failed = false);
  pageFailed = async (): Promise<boolean> => this.failed;
}

const PAGES = { home: ['Shop', 'Tea'], cart: ['Shop', 'Your cart'] };
const shop = (quirks = {}): FakeApp => new FakeApp(PAGES, { Add: { adds: 'Added' }, Mute: {}, Cart: { opens: 'cart' } }, quirks);
const prove = async (one: TestCase, app = shop()): Promise<Proof> => {
  const proof = await proveTest(one, app, { now: () => 7 });
  if (!proof) throw new Error('stopped');
  return proof;
};

describe('prove it can fail: what counts as proof', () => {
  it('a check that fails right after the broken press proves the test', async () => {
    const proof = await prove(test(click('s1', 'Add'), sees('s2', 'Added')));
    expect(proof).toMatchObject({ outcome: 'proven', at: 7, faults: [{ kind: 'ignored', stepId: 's1', checks: ['s2'], outcome: 'caught', endedAt: 's2', silent: [] }] });
  });

  it('a test that still passes is weak, and the check that noticed nothing is named', async () => {
    const proof = await prove(test(click('s1', 'Add'), sees('s2', 'Tea'), lacks('s3', 'Oops')));
    expect(proof.outcome).toBe('weak');
    expect(proof.faults[0]).toMatchObject({ outcome: 'missed', silent: ['s2', 's3'] });
  });

  it('one unnoticed fault outweighs a caught one', async () => {
    const proof = await prove(test(click('s1', 'Add'), sees('s2', 'Added'), click('s3', 'Cart'), sees('s4', 'Shop')));
    expect(proof.faults.map((f) => f.outcome)).toEqual(['caught', 'missed']);
    expect(proof.outcome).toBe('weak');
  });

  it('a check beside the one that caught it is still said to notice nothing', async () => {
    const proof = await prove(test(click('s1', 'Add'), sees('s2', 'Tea'), sees('s3', 'Added')));
    expect(proof).toMatchObject({ outcome: 'proven', faults: [{ outcome: 'caught', endedAt: 's3', silent: ['s2'] }] });
  });

  it('a test that only stops under a fault proves nothing', async () => {
    // "Not visible" holds on the wrong page; the next press then has nothing to press.
    const app = new (class extends FakeApp {
      override async perform(step: Step): Promise<StepObservation> {
        if (step.kind === 'click' && step.target.name === 'Pay') return { status: this.page === 'cart' ? 'ok' : 'not-found', note: { code: 'clickable-not-found', params: {} } };
        return super.perform(step);
      }
    })({ home: ['Shop'], cart: ['Your cart'] }, { Cart: { opens: 'cart' } });
    const proof = await prove(test(click('s1', 'Cart'), lacks('s2', 'Error'), click('s3', 'Pay')), app);
    expect(proof).toMatchObject({ outcome: 'not-proven', why: 'all-unclear', unchecked: ['s3'], faults: [{ outcome: 'unclear', why: 'stopped', endedAt: 's3', silent: ['s2'] }] });
  });

  it('a failure at another check than the ones right after the fault proves nothing about them', async () => {
    const proof = await prove(test(click('s1', 'Add'), sees('s2', 'Tea'), click('s3', 'Mute'), sees('s4', 'Added')));
    expect(proof.faults[0]).toMatchObject({ outcome: 'unclear', why: 'elsewhere', endedAt: 's4', silent: ['s2'] });
  });

  it('a fault that did not take hold proves nothing, whatever the run says', async () => {
    const press = await prove(test(click('s1', 'Add'), sees('s2', 'Added')), shop({ deaf: true }));
    expect(press).toMatchObject({ outcome: 'not-proven', faults: [{ outcome: 'unclear', why: 'not-placed' }] });
    const page = await prove(test(sees('s1', 'Tea')), shop({ shakesOff: true }));
    expect(page).toMatchObject({ outcome: 'not-proven', faults: [{ kind: 'error-page', why: 'not-placed' }] });
  });

  it('a test that does not pass by itself, checks nothing or waits for approval is not proven and nothing is broken', async () => {
    const failing = shop();
    expect(await prove(test(click('s1', 'Add'), sees('s2', 'Gold')), failing)).toMatchObject({ outcome: 'not-proven', why: 'not-passing', first: { result: 'failed', reason: 'check-failed', stepId: 's2' }, faults: [] });
    expect(failing.resets).toBe(2);
    const empty = shop();
    expect(await prove(test(click('s1', 'Add')), empty)).toMatchObject({ outcome: 'not-proven', why: 'no-checks' });
    expect(empty.resets).toBe(0);
    const held = shop({ held: 'Add' });
    expect(await prove(test(click('s1', 'Add'), sees('s2', 'Added')), held)).toMatchObject({ why: 'not-passing', first: { result: 'blocked', reason: 'needs-approval' } });
    expect(held.presses).toEqual([]);
  });

  it('is not kept when it is stopped, and tells what it is doing', async () => {
    let stop = false;
    expect(await proveTest(test(click('s1', 'Add'), sees('s2', 'Added')), shop(), { onEvent: (e) => (stop = e.type === 'fault'), stopped: () => stop })).toBeNull();
    const events: ProveEvent['type'][] = [];
    await proveTest(test(click('s1', 'Add'), sees('s2', 'Added')), shop(), { onEvent: (e) => events.push(e.type) });
    expect(events).toEqual(['first', 'fault', 'result']);
  });

  it('leaves the test as it was', async () => {
    const one = test(click('s1', 'Add'), sees('s2', 'Added'));
    const before = structuredClone(one);
    await prove(one);
    expect(one).toEqual(before);
  });
});

describe('where a fault fits', () => {
  const kinds = async (one: TestCase, app = shop()): Promise<string[]> => (await prove(one, app)).faults.map((f) => `${f.kind}@${f.stepId}:${f.outcome}`);

  it('an opened page: the page before it stays, or an error when there is no other page before it', async () => {
    expect(await kinds(test(open('s1', 'cart'), sees('s2', 'Your cart')))).toEqual(['stayed@s1:caught']);
    expect(await kinds(test(open('s1', 'cart'), sees('s2', 'Shop')))).toEqual(['stayed@s1:missed']);
    expect(await kinds(test(open('s1', 'home'), sees('s2', 'Tea')))).toEqual(['error-page@s1:caught']);
    expect(await kinds(test(open('s1', 'home'), lacks('s2', 'Oops')))).toEqual(['error-page@s1:missed']);
    expect(await kinds(test(sees('s1', 'Tea')))).toEqual(['error-page@start:caught']);
  });

  it('a press and the page opened after it are broken one at a time', async () => {
    const app = new (class extends FakeApp {
      override async perform(step: Step): Promise<StepObservation> {
        const seen = await super.perform(step);
        if (step.kind === 'open' && this.presses.includes('Add')) this.shown.push('1 item');
        return seen;
      }
      override reset(path: string): Promise<void> {
        this.presses = [];
        return super.reset(path);
      }
    })(PAGES, { Add: { adds: 'Added' } });
    expect(await kinds(test(click('s1', 'Add'), open('s2', 'cart'), sees('s3', '1 item')), app)).toEqual(['ignored@s1:caught', 'stayed@s2:caught']);
  });

  it('opening the page the test already stands on is not "stayed": that would be no fault at all', async () => {
    expect(await kinds(test(click('s1', 'Cart'), open('s2', 'cart'), sees('s3', 'Your cart')))).toEqual(['ignored@s1:missed', 'error-page@s2:caught']);
  });

  it('a page opened after the broken one is well again', async () => {
    expect(await kinds(test(open('s1', 'home'), lacks('s2', 'Oops'), open('s3', 'cart'), sees('s4', 'Your cart')))).toEqual(['error-page@s1:missed', 'stayed@s3:caught']);
  });

  it('never tries more than the limit, says how many are left, and knows the cost before it starts', () => {
    const steps = Array.from({ length: MAX_FAULTS + 3 }, (_, i) => [click(`c${i}`, 'Add'), sees(`v${i}`, 'Added')]).flat();
    expect(planFaults(test(...steps), null)).toMatchObject({ left: 3, unchecked: [] });
    expect(runsAtMost(test(...steps))).toBe(1 + 2 * MAX_FAULTS);
    expect(runsAtMost(test(click('s1', 'Add'), sees('s2', 'Added')))).toBe(3);
  });
});

describe('what is kept', () => {
  it('speaks only for the steps it was made with, and holds nothing that was typed', async () => {
    const one = test(fillIn('s1', 'Add', 'hunter-2-secret'), sees('s2', 'Added'));
    const proof = await prove(one);
    expect(isCurrent(proof, one)).toBe(true);
    expect(isCurrent(proof, test(fillIn('s1', 'Add', 'x'), sees('s2', 'Tea')))).toBe(false);
    expect(JSON.stringify(proof)).not.toContain('hunter');
    expect(stepsMark(one)).toBe(stepsMark(test(fillIn('s1', 'Add', 'another'), sees('s2', 'Added'))));
  });

  it('is read back whole, and an edited file cannot claim more than its own record shows', async () => {
    const weak = await prove(test(click('s1', 'Add'), sees('s2', 'Tea')));
    expect(parseProof(JSON.parse(JSON.stringify(weak)))).toEqual(weak);
    const none = await prove(test(click('s1', 'Add'), sees('s2', 'Gold')));
    expect(parseProof(JSON.parse(JSON.stringify(none)))).toEqual(none);
    expect(parseProof({ ...weak, outcome: 'proven' })).toBeNull();
    expect(parseProof({ ...weak, faults: [] })).toBeNull();
    expect(parseProof({ ...weak, faults: [{ ...weak.faults[0], kind: 'magic' }] })).toBeNull();
    expect(parseProof({ ...weak, faults: [{ ...weak.faults[0], silent: ['<b>', 's2'] }] })?.faults[0]?.silent).toEqual(['s2']);
    for (const junk of [null, 1, 'x', [], {}, { at: 1 }]) expect(parseProof(junk)).toBeNull();
  });
});
