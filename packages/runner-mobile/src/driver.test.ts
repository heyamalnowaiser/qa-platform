import { runTest, type Step, type TestCase } from '@qa/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { AndroidDriver } from './driver';
import { FakePhone, type Item } from './fake-phone';
import type { Box } from './screen';

const START = 'demo://app/home';
const FAST = { app: 'demo.app', timeoutMs: 30, pollMs: 2, confirmMs: 40, settleMs: 5 };

type Loose = Step extends infer S ? (S extends Step ? Omit<S, 'id' | 'source'> : never) : never;
const testOf = (steps: Loose[], startPath = START): TestCase => ({ id: 't', title: 't', locale: 'en', appId: 'demo', startPath, source: '', steps: steps.map((step, i) => ({ ...step, id: `s${i + 1}`, source: 'words' }) as Step) });

const click = (name: string): Loose => ({ kind: 'click', target: { name } });
const see = (text: string): Loose => ({ kind: 'expectVisible', text });

let phone: FakePhone;
let covers: Box[][];
const driver = (): AndroidDriver => new AndroidDriver(phone, { ...FAST, paint: (_png, cover) => { covers.push([...cover]); return Promise.resolve('data:image/webp;base64,x'); } });
const run = (steps: Loose[], start?: string): ReturnType<typeof runTest> => runTest(testOf(steps, start), driver());

beforeEach(() => {
  phone = new FakePhone();
  covers = [];
});

/** A counter: the button adds one. */
function counter(works = true): void {
  let n = 1;
  phone.screen = () => [{ items: [{ text: 'Seats' }, { text: String(n) }] }, { text: 'Add a seat', tap: true }];
  phone.onTouch = (what) => {
    if (what === 'clean') n = 1;
    if (what.startsWith('tap') && works) n += 1;
  };
}

describe('verdicts on Android follow the same rules', () => {
  it('passes with evidence when the check holds', async () => {
    counter();
    const result = await run([click('Add a seat'), { kind: 'expectValue', label: 'Seats', expected: { number: 2 } }]);
    expect(result.driver).toBe('android');
    expect(result.verdict).toMatchObject({ result: 'passed', cause: null });
    expect(result.verdict.expectations[0]?.evidenceStepIds).toEqual(['s1', 's2']);
    expect(result.attempts[0]?.steps[1]?.evidence.structure).toContain('Button "Add a seat" (tap)');
  });

  it('fails in two attempts when the app shows a wrong value', async () => {
    counter();
    const result = await run([click('Add a seat'), { kind: 'expectValue', label: 'Seats', expected: { number: 3 } }]);
    expect(result.verdict).toMatchObject({ result: 'failed', cause: 'product-bug', attempts: 2 });
    expect(result.attempts[0]?.steps[1]?.note.params['actual']).toBe('2');
  });

  it('never replaces a missing control by a similar one', async () => {
    counter();
    const result = await run([click('Add seat'), see('Seats')]);
    expect(result.verdict).toMatchObject({ result: 'blocked', reason: 'element-not-found' });
    expect(phone.did.filter((what) => what.startsWith('tap'))).toEqual([]);
  });

  it('does not guess between two controls with the same name', async () => {
    phone.screen = () => [{ text: 'Open', tap: true }, { text: 'Open', tap: true }];
    const result = await run([click('Open'), see('Open')]);
    expect(result.verdict.result).toBe('blocked');
    expect(result.attempts[0]?.steps[0]?.note.code).toBe('name-ambiguous');
  });

  it('says so when the control is switched off', async () => {
    phone.screen = () => [{ text: 'Book', tap: true, off: true }];
    expect((await run([click('Book'), see('Book')])).attempts[0]?.steps[0]?.note.code).toBe('clickable-disabled');
  });

  it('does not pass a check after a touch the app ignored', async () => {
    counter(false);
    expect((await run([click('Add a seat'), see('Seats')])).verdict).toMatchObject({ result: 'inconclusive', reason: 'check-unconfirmed' });
  });

  it('does not take a crashed app for one that hides a text', async () => {
    phone.screen = () => (phone.front === 'demo.app' ? [{ text: 'Book', tap: true }] : [{ text: 'Home screen' }]);
    phone.onTouch = (what) => {
      if (what === 'clean') phone.front = 'demo.app';
      if (what.startsWith('tap')) phone.front = 'com.launcher';
    };
    for (const check of [{ kind: 'expectHidden', text: 'Booking confirmed' }, { kind: 'expectKeyboard', shown: false }] satisfies Loose[]) {
      const result = await run([click('Book'), check]);
      expect(result.verdict).toMatchObject({ result: 'inconclusive', reason: 'app-not-in-front', cause: null, attempts: 2 });
    }
    expect((await run([click('Book'), see('Booking confirmed')])).verdict).toMatchObject({ result: 'failed' });
  });

  it('is inconclusive without checks', async () => {
    counter();
    expect((await run([click('Add a seat')])).verdict).toMatchObject({ result: 'inconclusive', reason: 'no-checks' });
  });

  it('is blocked, never failed, when the phone or the tool breaks', async () => {
    counter();
    const result = await runTest(testOf([click('Add a seat'), see('nothing like this')]), driver(), {
      onEvent: (event) => {
        if (event.type === 'step-start' && event.index === 1) phone.broken = true;
      },
    });
    expect(result.verdict).toMatchObject({ result: 'blocked', reason: 'driver-error', cause: 'environment-problem' });
  });

  it('does not take an unreadable screen for an empty app', async () => {
    counter();
    phone.source = () => Promise.resolve('');
    expect((await run([{ kind: 'expectHidden', text: 'Error' }])).verdict).toMatchObject({ result: 'blocked', reason: 'driver-error' });
  });
});

describe('steps', () => {
  it('reports a website step as unsupported, runs nothing after it and does not try again', async () => {
    counter();
    const result = await run([{ kind: 'open', pageId: 'login', path: 'demo/shop/#/login' }, see('Seats')], 'demo/shop/#/login');
    expect(result.verdict).toMatchObject({ result: 'blocked', reason: 'step-unsupported', attempts: 1 });
    expect(result.attempts[0]?.steps).toHaveLength(1);
  });

  it('looks further down before it says a text is missing or absent', async () => {
    let page = 0;
    phone.screen = () => [{ type: 'android.widget.ScrollView', scroll: true, box: [0, 0, 1000, 2000], items: [{ text: ['Top', 'Middle', 'Bottom'][page] ?? '' }] }];
    phone.onTouch = (what) => {
      if (what === 'clean') page = 0;
      if (what === 'drag 500,1600 500,500') page = Math.min(2, page + 1);
      if (what === 'drag 500,500 500,1600') page = Math.max(0, page - 1);
    };
    expect((await run([see('Bottom')])).verdict.result).toBe('passed');
    expect((await run([{ kind: 'expectHidden', text: 'Bottom' }])).verdict.result).toBe('failed');
    expect((await run([see('Nowhere')])).verdict.result).toBe('failed');
    expect((await run([{ kind: 'scroll', to: 'end' }, see('Bottom')])).verdict.result).toBe('passed');
    phone.screen = () => [{ text: 'Short' }];
    const short = await run([{ kind: 'scroll', to: 'end' }, see('Bottom')]);
    expect(short.attempts[0]?.steps[0]?.note.code).toBe('nothing-to-scroll');
    expect(short.verdict.result).toBe('failed');
  });

  it('reads the order of a row, and says nothing when it cannot', async () => {
    const row = (left: Item, right: Item): Item[] => [{ ...left, box: [0, 10, 100, 40] }, { ...right, box: [500, 10, 600, 40] }];
    const order = (direction: 'ltr' | 'rtl'): Loose => ({ kind: 'expectOrder', first: 'Price', second: '120', direction });
    phone.screen = () => row({ text: 'Price' }, { text: '120' });
    expect((await run([order('ltr')])).verdict.result).toBe('passed');
    expect((await run([order('rtl')])).verdict.result).toBe('failed');
    phone.screen = () => [{ text: 'Price', box: [0, 10, 100, 40] }, { text: '120', box: [500, 90, 600, 120] }];
    expect((await run([order('ltr')])).verdict.result).toBe('blocked');
  });

  it('blocks when the phone did not turn, go to the background, or change its network', async () => {
    counter();
    phone.turned = 'portrait';
    phone.leaves = false;
    phone.switches = false;
    for (const step of [{ kind: 'rotate', to: 'landscape' }, { kind: 'background', seconds: 1 }, { kind: 'network', online: false }] as const) {
      expect((await run([step, see('Seats')])).verdict).toMatchObject({ result: 'blocked', reason: 'driver-error' });
    }
  });

  it('checks the keyboard', async () => {
    counter();
    phone.keyboard = true;
    expect((await run([{ kind: 'expectKeyboard', shown: true }])).verdict.result).toBe('passed');
    expect((await run([{ kind: 'expectKeyboard', shown: false }])).verdict.result).toBe('failed');
  });

  it('swipes and presses long on the named item', async () => {
    let gone = false;
    phone.screen = () => (gone ? [{ text: 'Cancelled' }] : [{ text: 'Riyadh to Jeddah', long: true, box: [0, 100, 400, 140] }]);
    phone.onTouch = (what) => {
      gone = what.startsWith('drag') || what.startsWith('long');
    };
    expect((await run([{ kind: 'swipe', target: { name: 'Riyadh to Jeddah' }, direction: 'left' }, see('Cancelled')])).verdict.result).toBe('passed');
    expect(phone.did).toContain('drag 800,120 150,120');
    expect((await run([{ kind: 'longPress', target: { name: 'Riyadh to Jeddah' } }, see('Cancelled')])).verdict.result).toBe('passed');
  });
});

describe('secrets', () => {
  const SECRET = 'Zx9-abc7';
  const fill: Loose = { kind: 'fill', target: { name: 'Password' }, value: SECRET };

  /** An app that prints the password back, once whole and once split over two items. */
  function printsBack(): void {
    let typed = '';
    phone.screen = () => [
      { type: 'android.widget.EditText', hint: 'Password', text: typed ? '\u2022\u2022\u2022\u2022' : 'Password', password: true, box: [0, 10, 900, 60] },
      { text: typed ? `You typed ${typed}` : '', box: [0, 70, 900, 90] },
      { text: typed.slice(0, 4), box: [0, 100, 400, 120] },
      { text: typed.slice(4), box: [400, 100, 900, 120] },
    ];
    phone.onTouch = (what) => {
      if (what === 'clean') typed = '';
      if (what.startsWith('type')) typed = SECRET;
    };
  }

  it('keeps them out of every text and covers them in pictures', async () => {
    printsBack();
    const events: unknown[] = [];
    const result = await runTest(testOf([see('Password'), fill, see('You typed')]), driver(), { onEvent: (event) => events.push(event) });
    expect(result.verdict.result).toBe('passed');
    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(JSON.stringify(result)).not.toContain(SECRET.slice(4));
    expect(JSON.stringify(events)).not.toContain(SECRET);
    expect(phone.did.some((what) => what.endsWith('as a secret'))).toBe(true);
    expect(covers.at(-1)).toHaveLength(4);
    expect(result.attempts[0]?.steps[2]?.evidence.screenshot).toBeDefined();
  });

  it('leaves a picture out, and says so, when the screen moves or the keyboard is open', async () => {
    printsBack();
    phone.keyboard = true;
    const open = await run([fill, see('You typed')]);
    expect(open.attempts[0]?.steps[1]?.evidence).toMatchObject({ pictureLeftOut: 'secret' });
    expect(open.attempts[0]?.steps[1]?.evidence.screenshot).toBeUndefined();
    phone.keyboard = false;
    const before = phone.screen;
    let tick = 0;
    phone.screen = () => [...before(), { text: `clock ${tick++}` }];
    expect((await run([fill, see('You typed')])).attempts[0]?.steps[1]?.evidence.pictureLeftOut).toBe('secret');
  });
});
