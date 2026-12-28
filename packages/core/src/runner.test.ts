import { describe, expect, it } from 'vitest';
import { judgeRun, runTest, type Driver, type Evidence, type Step, type StepObservation, type TestCase } from './index';

const ok = (code = 'done'): StepObservation => ({ status: 'ok', note: { code, params: {} } });
const evidence = (): Evidence => ({ takenAt: 1, url: '/x', title: 't', visibleText: 'hello' });

/** A scripted fake driver: each attempt plays the next script. */
function fakeDriver(scripts: Array<(step: Step) => StepObservation>): Driver & { resets: number } {
  let attempt = -1;
  return {
    kind: 'in-page',
    resets: 0,
    async reset() {
      attempt++;
      this.resets++;
    },
    async perform(step) {
      const script = scripts[Math.min(attempt, scripts.length - 1)];
      if (!script) throw new Error('no script');
      return script(step);
    },
    async capture() {
      return evidence();
    },
  };
}

const steps: Step[] = [
  { id: 's1', kind: 'open', source: 'open', pageId: 'home', path: 'demo/' },
  { id: 's2', kind: 'click', source: 'click', target: { name: 'Go' } },
  { id: 's3', kind: 'expectVisible', source: 'check', text: 'Done' },
];
const test: TestCase = { id: 't1', title: 'sample', locale: 'en', appId: 'app', startPath: 'demo/', source: '...', steps };
const noSleep = { sleep: async () => {} };

describe('runTest', () => {
  it('passes when every step is ok and cites evidence for each expectation', async () => {
    const driver = fakeDriver([() => ok()]);
    const run = await runTest(test, driver, noSleep);
    expect(run.verdict.result).toBe('passed');
    expect(run.verdict.cause).toBeNull();
    expect(run.attempts).toHaveLength(1);
    expect(run.verdict.expectations).toEqual([
      { stepId: 's3', kind: 'expectVisible', text: 'Done', outcome: 'met', evidenceStepIds: ['s2', 's3'], attempt: 1 },
    ]);
  });

  it('is inconclusive, never passed, when the test has no checks', async () => {
    const driver = fakeDriver([() => ok()]);
    const run = await runTest({ ...test, steps: steps.slice(0, 2) }, driver, noSleep);
    expect(run.verdict.result).toBe('inconclusive');
    expect(run.verdict.reason).toBe('no-checks');
    expect(run.verdict.cause).toBe('test-problem');
    expect(run.attempts).toHaveLength(1);
  });

  it('re-runs a failure once and reports a product bug when both attempts agree', async () => {
    const failing = (step: Step): StepObservation =>
      step.id === 's3' ? { status: 'check-failed', note: { code: 'text-not-seen', params: {} } } : ok();
    const driver = fakeDriver([failing, failing]);
    const run = await runTest(test, driver, noSleep);
    expect(run.attempts).toHaveLength(2);
    expect(driver.resets).toBe(2);
    expect(run.verdict.result).toBe('failed');
    expect(run.verdict.cause).toBe('product-bug');
    expect(run.verdict.failedStepId).toBe('s3');
    expect(run.verdict.expectations[0]?.outcome).toBe('not-met');
  });

  it('is inconclusive when the two attempts disagree', async () => {
    const failing = (step: Step): StepObservation =>
      step.id === 's3' ? { status: 'check-failed', note: { code: 'text-not-seen', params: {} } } : ok();
    const run = await runTest(test, fakeDriver([failing, () => ok()]), noSleep);
    expect(run.verdict.result).toBe('inconclusive');
    expect(run.verdict.reason).toBe('attempts-disagree');
    expect(run.verdict.citedAttempt).toBe(1);
  });

  it('is blocked with a test problem when an element cannot be found, and stops the attempt', async () => {
    const missing = (step: Step): StepObservation =>
      step.id === 's2' ? { status: 'not-found', note: { code: 'element-not-found', params: {} } } : ok();
    const run = await runTest(test, fakeDriver([missing]), noSleep);
    expect(run.verdict.result).toBe('blocked');
    expect(run.verdict.cause).toBe('test-problem');
    expect(run.attempts[0]?.steps).toHaveLength(2);
    expect(run.verdict.expectations[0]).toMatchObject({ outcome: 'not-evaluated', evidenceStepIds: [] });
  });

  it('does not call a failed check a bug while a replaced control before it is not accepted', async () => {
    const driver = fakeDriver([(step) => (step.kind === 'click' ? { status: 'ok', note: { code: 'healed', params: { from: 'Go', to: 'Start' } } } : step.kind === 'expectVisible' ? { status: 'check-failed', note: { code: 'text-not-seen', params: {} } } : ok())]);
    const run = await runTest(test, driver, noSleep);
    expect(run.verdict).toMatchObject({ result: 'inconclusive', reason: 'repair-unproven', cause: 'test-problem', failedStepId: 's3' });
    expect(run.verdict.expectations[0]?.outcome).toBe('not-met');
  });

  it('reports an environment problem when the driver throws, even if attempts disagree', async () => {
    const boom = (step: Step): StepObservation => {
      if (step.id === 's1') throw new Error('page gone');
      return ok();
    };
    const run = await runTest(test, fakeDriver([boom, () => ok()]), noSleep);
    expect(run.verdict.result).toBe('blocked');
    expect(run.verdict.cause).toBe('environment-problem');
    expect(run.attempts[0]?.steps[0]?.note.params.message).toBe('page gone');
  });

  it('emits live events in order', async () => {
    const seen: string[] = [];
    await runTest(test, fakeDriver([() => ok()]), { ...noSleep, onEvent: (e) => seen.push(e.type) });
    expect(seen).toEqual(['attempt-start', 'step-start', 'step-end', 'step-start', 'step-end', 'step-start', 'step-end', 'attempt-end']);
  });
});

describe('judgeRun', () => {
  it('refuses to pass when an expectation has no recorded evidence', () => {
    const verdict = judgeRun(test, [{ number: 1, steps: [], outcome: { result: 'passed', reason: 'all-checks-held' } }]);
    expect(verdict.result).toBe('inconclusive');
  });
  it('stops at a held step: blocked, no cause, and no second attempt on a real site', async () => {
    for (const code of ['needs-approval', 'bot-check', 'left-site'] as const) {
      const driver = fakeDriver([(step) => (step.id === 's2' ? { status: 'held', note: { code, params: { name: 'Go' } } } : ok())]);
      const run = await runTest(test, driver, noSleep);
      expect(run.verdict.result).toBe('blocked');
      expect(run.verdict.reason).toBe(code);
      expect(run.verdict.cause).toBeNull();
      expect(run.verdict.failedStepId).toBe('s2');
      expect(run.attempts).toHaveLength(1);
      expect(driver.resets).toBe(1);
      // The check after the held step was never looked at, so it is not evidence of anything.
      expect(run.verdict.expectations[0]?.outcome).toBe('not-evaluated');
    }
  });
});

describe('a check that already held before the action', () => {
  /** A driver that can also say what is on the screen right now, and remembers when it was asked. */
  function seeingDriver(already: string[]): Driver & { asked: string[] } {
    const asked: string[] = [];
    return {
      kind: 'in-page',
      asked,
      async reset() {},
      async perform() {
        return ok();
      },
      async capture() {
        return evidence();
      },
      async seesNow(text) {
        asked.push(text);
        return already.includes(text);
      },
    };
  }

  it('is marked weak when its text was on the screen before the press, and the verdict stays as it is', async () => {
    const run = await runTest(test, seeingDriver(['Done']), noSleep);
    expect(run.verdict.result).toBe('passed');
    expect(run.verdict.expectations[0]?.weak).toBe(true);
    expect(run.attempts[0]?.steps[2]?.heldBefore).toBe(true);
  });

  it('is not marked when the text appeared only after the press', async () => {
    const driver = seeingDriver([]);
    const run = await runTest(test, driver, noSleep);
    expect(driver.asked).toEqual(['Done']);
    expect(run.verdict.expectations[0]).not.toHaveProperty('weak');
    expect(run.attempts[0]?.steps[2]).not.toHaveProperty('heldBefore');
  });

  it('looks before the last press only: opening a page is a fresh load, never a weak check', async () => {
    const opened: TestCase = { ...test, steps: [steps[0] as Step, { id: 's2', kind: 'expectVisible', source: 'check', text: 'Done' }] };
    const driver = seeingDriver(['Done']);
    const run = await runTest(opened, driver, noSleep);
    expect(driver.asked).toEqual([]);
    expect(run.verdict.expectations[0]).not.toHaveProperty('weak');
  });

  it('covers every visible-check that follows the press, and no other kind of check', async () => {
    const many: TestCase = {
      ...test,
      steps: [
        steps[1] as Step,
        { id: 's2', kind: 'expectVisible', source: '', text: 'Old' },
        { id: 's3', kind: 'expectHidden', source: '', text: 'Error' },
        { id: 's4', kind: 'expectVisible', source: '', text: 'New' },
      ],
    };
    const driver = seeingDriver(['Old']);
    const run = await runTest(many, driver, noSleep);
    expect(driver.asked).toEqual(['Old', 'New']);
    expect(run.verdict.expectations.map((e) => e.weak ?? false)).toEqual([true, false, false]);
  });

  it('a failed check is never called weak', async () => {
    const driver = seeingDriver(['Done']);
    driver.perform = async (step) => (step.id === 's3' ? { status: 'check-failed', note: { code: 'text-not-seen', params: {} } } : ok());
    const run = await runTest(test, driver, noSleep);
    expect(run.verdict.result).toBe('failed');
    expect(run.verdict.expectations[0]).not.toHaveProperty('weak');
  });
});

describe('a test that sent data', () => {
  const failing = (step: Step): StepObservation => (step.id === 's3' ? { status: 'check-failed', note: { code: 'text-not-seen', params: {} } } : ok());

  it('is not run a second time: the check is looked at twice instead, and the verdict says so', async () => {
    const driver = Object.assign(fakeDriver([failing]), { sentData: () => true });
    const looked: string[] = [];
    const perform = driver.perform.bind(driver);
    driver.perform = (step) => (looked.push(step.id), perform(step));
    const { verdict } = await runTest(test, driver, noSleep);
    expect(verdict).toMatchObject({ result: 'failed', cause: 'product-bug', attempts: 1, notRepeated: true });
    expect(looked).toEqual(['s1', 's2', 's3', 's3']);
    expect(driver.resets).toBe(1);
  });

  it('is inconclusive when the check held only the second time', async () => {
    let looks = 0;
    const driver = Object.assign(fakeDriver([(step) => (step.id === 's3' && looks++ > 0 ? ok() : failing(step))]), { sentData: () => true });
    expect((await runTest(test, driver, noSleep)).verdict).toMatchObject({ result: 'inconclusive', reason: 'attempts-disagree', attempts: 1 });
  });

  it('does nothing more once it is stopped', async () => {
    let stopped = false;
    const pressed: string[] = [];
    const driver = fakeDriver([(step) => (pressed.push(step.id), (stopped = step.id === 's2'), step.id === 's2' ? { status: 'not-found', note: { code: 'x', params: {} } } : ok())]);
    await runTest(test, driver, { ...noSleep, stopped: () => stopped });
    expect(pressed).toEqual(['s1', 's2']);
    expect(driver.resets).toBe(1);
  });
});
