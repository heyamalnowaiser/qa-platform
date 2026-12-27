import { runTest, type Step, type TestCase } from '@qa/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppiumIosPhone } from './appium-ios';
import { IosDriver } from './driver';
import { FakePhone } from './fake-phone';
import type { Box } from './screen';
import { canScroll, findControl, findField, findText, labelledText, structureText } from './screen';
import { boxesInPixels, iosLocator, keyboardKey, parseIosScreen } from './screen-ios';

/** Written the way XCUITest writes it: these lines are cut from a real screen of an iPhone 17 simulator. */
const item = (type: string, attributes: string, box: [number, number, number, number], inside = ''): string => {
  const [x, y, width, height] = box;
  const visible = attributes.includes('visible=') ? '' : ' visible="true"';
  return `<XCUIElementType${type} type="XCUIElementType${type}" ${attributes} enabled="true"${visible} x="${x}" y="${y}" width="${width}" height="${height}" index="0">${inside}</XCUIElementType${type}>`;
};
const text = (words: string, y: number, more = 'accessible="true"', x = 0): string => item('StaticText', `value="${words}" name="${words}" label="${words}" ${more} traits="StaticText"`, [x, y, 60, 20]);
const button = (words: string, y: number): string => item('Button', `name="${words}" label="${words}" accessible="true" traits="Button"`, [0, y, 402, 35], text(words, y + 7, 'accessible="false"'));
const screenOf = (list: string, more = '', app = 'demo.app'): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<AppiumAUT>${item('Application', `name="Rihla" label="Rihla" bundleId="${app}" processId="7"`, [0, 0, 402, 874], item('Window', '', [0, 0, 402, 874], item('ScrollView', '', [0, 62, 402, 778], list)) + more)}</AppiumAUT>`;
const keyboard = (returnKey: string): string =>
  item('Window', '', [0, 0, 402, 874], item('Other', 'name="Typing Predictions" label="Typing Predictions"', [0, 539, 402, 44], text('hunter2', 545)) + item('Keyboard', '', [0, 583, 402, 230], item('Key', 'name="q" label="q"', [0, 583, 40, 50]) + item('Button', `name="${returnKey}" label="${returnKey}"`, [300, 760, 100, 50])) + item('Button', 'name="dictation" label="Dictate"', [330, 820, 60, 50]));

describe('reading an iOS screen', () => {
  it('leaves out what is scrolled out of sight, the scroll bars and the title a button repeats', () => {
    const nodes = parseIosScreen(screenOf(button('Book', 100) + text('Row 1', 200) + text('Row 40', 1500, 'accessible="true" visible="false"') + item('Other', 'label="Vertical scroll bar, 2 pages"', [390, 62, 12, 700])));
    expect(structureText(nodes, [])).toBe('Application [0,0 402,874]\n  Window [0,0 402,874]\n    ScrollView (scroll) [0,62 402,840]\n      Button "Book" (tap, long-press) [0,100 402,135]\n      StaticText "Row 1" [0,200 60,220]');
    expect(findControl(nodes, 'Book')).toHaveProperty('found');
    expect(findText(nodes, 'Row 40')).toBeNull();
  });

  it('never takes the keyboard or the words it suggests for a part of the app', () => {
    const nodes = parseIosScreen(screenOf(text('Trips', 100), keyboard('Search')));
    for (const words of ['hunter2', 'Search', 'Dictate']) expect(findText(nodes, words)).toBeNull();
    expect(structureText(nodes, [])).not.toContain('Key');
    // The list ends where the suggestions begin: a finger lower down would type.
    expect(canScroll(nodes)?.box).toMatchObject({ top: 62, bottom: 539 });
  });

  it('does not take the hint of an empty field for its text', () => {
    const field = (value: string): string => item('TextField', `value="${value}" label="" placeholderValue="Passenger name" accessible="true" traits=""`, [0, 100, 402, 48]);
    expect(findText(parseIosScreen(screenOf(field('Passenger name'))), 'Passenger name')).toBeNull();
    const nodes = parseIosScreen(screenOf(field('Noura &amp; Ali')));
    expect(findText(nodes, 'Noura & Ali')).not.toBeNull();
    const match = findField(nodes, 'Passenger name');
    expect('found' in match && iosLocator(nodes, match.found)).toEqual({ strategy: 'native', using: '-ios class chain', value: '**/XCUIElementTypeTextField[`placeholderValue == "Passenger name" AND visible == 1`]' });
  });

  it('reads a label with its value from one row, and names one of two equal items by its place', () => {
    const row = (a: string, b: string, y: number): string => item('Other', '', [0, y, 402, 32], text(a, y) + text(b, y, 'accessible="true"', 300));
    const nodes = parseIosScreen(screenOf(row('Price', '120 SAR', 100) + row('Total', '120 SAR', 140)));
    expect(labelledText(nodes, 'Total')?.text).toContain('120 SAR');
    const second = nodes.filter((node) => node.text === '120 SAR')[1];
    expect(second && iosLocator(nodes, second).value).toBe('**/XCUIElementTypeStaticText[`label == "120 SAR" AND visible == 1`][2]');
  });

  it('keeps a hostile name inside the locator', () => {
    const nodes = parseIosScreen(screenOf(button('a&quot; OR 1 == 1 \\', 100)));
    const match = findControl(nodes, 'a" OR 1 == 1 \\');
    expect('found' in match && iosLocator(nodes, match.found).value).toBe('**/XCUIElementTypeButton[`label == "a\\" OR 1 == 1 \\\\" AND visible == 1`]');
  });

  it('finds the real key of the keyboard, and only when it is there', () => {
    expect(keyboardKey(screenOf('', keyboard('Search')), 'search')?.value).toContain('`name == "Search"`');
    expect(keyboardKey(screenOf('', keyboard('Search')), 'done')).toBeNull();
    // A button of the app with the same name is not a key.
    expect(keyboardKey(screenOf(button('Done', 100)), 'done')).toBeNull();
  });

  it('throws when the tool gives something that is not a screen', () => {
    expect(() => parseIosScreen('<html></html>')).toThrow();
  });
});

/** Only the first bytes of a picture matter here: its size. */
function png(width: number, height: number): string {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(head);
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return head.toString('base64');
}

describe('covering a picture', () => {
  const nodes = parseIosScreen(screenOf(text('x', 100)));
  const box: Box = { left: 10, top: 20, right: 30, bottom: 40 };
  it('turns points into the pixels of the picture', () => {
    expect(boxesInPixels([box], nodes, png(1206, 2622))).toEqual([{ left: 30, top: 60, right: 90, bottom: 120 }]);
  });
  it('gives up when the picture is not of this screen, so that the picture is left out', () => {
    expect(boxesInPixels([box], nodes, png(2622, 1206))).toBeNull();
    expect(boxesInPixels([box], nodes, Buffer.from('not a picture at all, but long enough').toString('base64'))).toBeNull();
  });
});

class FakeIphone extends FakePhone {
  xml: () => string = () => screenOf('');
  shot = png(1206, 2622);
  override source(): Promise<string> {
    return this.broken ? Promise.reject(new Error('the phone does not answer')) : Promise.resolve(this.xml());
  }
  override picture(): Promise<string> {
    return Promise.resolve(this.shot);
  }
}

type Loose = Step extends infer S ? (S extends Step ? Omit<S, 'id' | 'source'> : never) : never;
let phone: FakeIphone;
let covers: Box[][];
const run = (steps: Loose[], startPath = 'demo://app/home'): ReturnType<typeof runTest> => {
  const test: TestCase = { id: 't', title: 't', locale: 'en', appId: 'demo', startPath, source: '', steps: steps.map((step, i) => ({ ...step, id: `s${i + 1}`, source: 'words' }) as Step) };
  return runTest(test, new IosDriver(phone, { app: 'demo.app', timeoutMs: 30, pollMs: 2, confirmMs: 40, settleMs: 5, paint: (_png, cover) => { covers.push([...cover]); return Promise.resolve('data:image/webp;base64,x'); } }));
};
const see = (words: string): Loose => ({ kind: 'expectVisible', text: words });
const tap = (name: string): Loose => ({ kind: 'click', target: { name } });

beforeEach(() => {
  phone = new FakeIphone();
  covers = [];
});

describe('verdicts on iOS follow the same rules', () => {
  it('passes with evidence, and names the phone', async () => {
    let booked = false;
    phone.xml = () => screenOf(button('Book', 100) + (booked ? text('Booking confirmed', 200) : ''));
    phone.onTouch = (what) => void (booked = what.startsWith('tap'));
    const result = await run([tap('Book'), see('Booking confirmed')]);
    expect(result).toMatchObject({ driver: 'ios', verdict: { result: 'passed' } });
  });

  it('reports Back as unsupported and presses nothing instead', async () => {
    phone.xml = () => screenOf(text('Trips', 100));
    expect((await run([{ kind: 'pressKey', key: 'back' }, see('Trips')])).verdict).toMatchObject({ result: 'blocked', reason: 'step-unsupported' });
    expect(phone.did.filter((what) => !/^(?:clean|open)/.test(what))).toEqual([]);
  });

  it('reports a key that the keyboard does not have, and a test of a website', async () => {
    phone.xml = () => screenOf(text('Trips', 100));
    phone.lacksKey = true;
    expect((await run([{ kind: 'pressKey', key: 'search' }, see('Trips')])).attempts[0]?.steps[0]?.note.code).toBe('key-not-found');
    expect((await run([see('Trips')], 'demo/shop/#/login')).verdict).toMatchObject({ result: 'blocked', reason: 'step-unsupported' });
  });

  it('reads the order of two items that touch, and still sees the wrong order', async () => {
    // The real places of the app's name and the button beside it: rounded, they overlap by one point.
    const bar = (nameX: number, buttonX: number): string => item('StaticText', 'label="Rihla" value="Rihla"', [nameX, 76, 183, 25]) + item('Button', 'label="Trips" traits="Button"', [buttonX, 66, 69, 45]);
    const order: Loose = { kind: 'expectOrder', first: 'Rihla', second: 'Trips', direction: 'rtl' };
    phone.xml = () => screenOf(bar(203, 135));
    expect((await run([order])).verdict.result).toBe('passed');
    phone.xml = () => screenOf(bar(16, 199));
    expect((await run([order])).verdict.result).toBe('failed');
  });

  it('is inconclusive when the app crashed, and blocked when the tool broke or the network did not switch', async () => {
    let crashed = false;
    phone.xml = () => (crashed ? screenOf(text('Calendar', 100), '', 'com.apple.springboard') : screenOf(button('Book', 100)));
    phone.onTouch = (what) => {
      if (what === 'clean') crashed = false;
      if (what.startsWith('tap')) crashed = true;
    };
    expect((await run([tap('Book'), { kind: 'expectHidden', text: 'No bookings yet' }])).verdict).toMatchObject({ result: 'inconclusive', reason: 'app-not-in-front' });
    phone.switches = false;
    expect((await run([{ kind: 'network', online: false }, see('Book')])).verdict.result).toBe('blocked');
    phone.broken = true;
    expect((await run([see('Book')])).verdict).toMatchObject({ result: 'blocked', reason: 'driver-error' });
  });

  it('covers a typed secret that the app shows, and leaves the picture out when it cannot be sure', async () => {
    let shown = false;
    const field = (): string => (shown ? item('TextField', 'value="demo1234" label="" placeholderValue="Password" accessible="true"', [0, 100, 402, 48]) : item('SecureTextField', 'value="••••••••" label="" placeholderValue="Password" accessible="true"', [0, 100, 402, 48]));
    phone.xml = () => screenOf(field() + button('Show password', 200));
    phone.onTouch = (what) => {
      if (what === 'clean') shown = false;
      if (what.startsWith('tap')) shown = true;
    };
    const steps: Loose[] = [{ kind: 'fill', target: { name: 'Password' }, value: 'demo1234', secret: 'dummy' }, tap('Show password'), see('Show password')];
    const result = await run(steps);
    expect(result.verdict.result).toBe('passed');
    expect(JSON.stringify(result.attempts)).not.toContain('demo1234');
    expect(covers.at(-1)).toContainEqual({ left: 0, top: 300, right: 1206, bottom: 444 });
    // The picture was taken while the phone turned: its shape does not fit the screen that was read.
    phone.shot = png(2622, 1206);
    const unsure = await run(steps);
    expect(unsure.attempts[0]?.steps.at(-1)?.evidence).toMatchObject({ pictureLeftOut: 'secret' });
    expect(unsure.attempts[0]?.steps.at(-1)?.evidence.screenshot).toBeUndefined();
  });
});

interface Answer {
  status: number;
  value: unknown;
}

describe('speaking to Appium on iOS', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A pretend server: gives the prepared answers to "source", and an empty one to everything else. */
  /** Gives the answers in turn: to every look at the screen, and to every question which app is in front. */
  const phoneWith = async (screens: Answer[], fronts: Answer[] = []): Promise<AppiumIosPhone> => {
    const next = (answers: Answer[]): Answer => answers.shift() ?? { status: 500, value: { error: 'unknown error', message: 'asked too often' } };
    vi.stubGlobal('fetch', (url: string, init?: { body?: string }) => {
      const answer = url.endsWith('/session') ? { status: 200, value: { sessionId: 'one' } } : url.endsWith('/source') ? next(screens) : init?.body?.includes('mobile: activeAppInfo') ? next(fronts) : { status: 200, value: null };
      return Promise.resolve(new Response(JSON.stringify({ value: answer.value }), { status: answer.status }));
    });
    return await AppiumIosPhone.connect({ server: 'http://127.0.0.1:1', app: 'demo.app', udid: 'x' });
  };
  const front = (app: string): Answer => ({ status: 200, value: { bundleId: app } });
  // The words Appium really used when it was asked in the moment after a start.
  const between = { status: 404, value: { error: 'stale element reference', message: "The previously found element \"Application 'demo.app'\" is not present in the current view anymore. Original error: Application demo.app is not running" } };

  it('waits for a screen while one app takes the place of another', async () => {
    const phone = await phoneWith([between, between, { status: 200, value: 'the screen' }]);
    expect(await phone.source()).toBe('the screen');
  });

  it('gives a crashed app thirty seconds to make room, and then says it is an error', async () => {
    vi.useFakeTimers();
    try {
      const wait = async (ms: number, screens: Answer[]): Promise<string> => {
        const phone = await phoneWith(screens);
        const end = Date.now() + ms;
        // Between two apps until that moment, then the next screen.
        vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify({ value: Date.now() < end ? between.value : 'the screen' }), { status: Date.now() < end ? between.status : 200 })));
        const read = phone.source().catch((error: unknown) => `error: ${String(error)}`);
        await vi.advanceTimersByTimeAsync(ms + 1000);
        return read;
      };
      expect(await wait(25_000, [])).toBe('the screen');
      expect(await wait(40_000, [])).toMatch(/^error: .*not running/s);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says that the app left and came back, without reading the screen of an app that is leaving', async () => {
    const phone = await phoneWith([], [front('demo.app'), front('com.apple.springboard'), between, front('com.apple.springboard'), front('demo.app')]);
    expect(await phone.background(0)).toEqual({ left: true, back: true });
  });

  it('is only done with opening a link when the app has drawn something', async () => {
    const screens = [screenOf(''), screenOf(''), screenOf(text('Trips', 100)), screenOf(text('too late', 100))].map((value) => ({ status: 200, value }));
    const phone = await phoneWith(screens, [front('com.apple.springboard'), front('demo.app')]);
    await phone.openLink('demo://app/trips');
    expect(screens).toHaveLength(1);
  });

  it('does not wait when the tool is broken', async () => {
    const phone = await phoneWith([{ status: 500, value: { error: 'unknown error', message: 'Could not proxy command to the remote server. ECONNREFUSED' } }, { status: 200, value: 'the screen' }]);
    await expect(phone.source()).rejects.toThrow('ECONNREFUSED');
  });
});
