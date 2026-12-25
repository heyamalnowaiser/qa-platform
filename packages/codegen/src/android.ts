import { CONFIRM_MS, HIDDEN_SETTLE_MS, SETTLE_CAP_MS, valuePattern, type ResolvedLocator, type RunResult, type Step, type StepRecord, type TestCase } from '@qa/core';
import { quoteJs, secretName } from './playwright';

/**
 * Turns a test and its passing Android run into a script for WebdriverIO and Appium, run by Node's own
 * test runner. It needs no part of QA Platform and no AI. The helpers follow the driver's rules
 * (packages/runner-mobile): an exact name or nothing, and no pass after a touch the app ignored.
 */
export interface AndroidCode {
  fileName: string;
  code: string;
}

export const comment = (text: string): string => text.replace(/[\r\n\u2028\u2029]+/g, ' ');

/** How WebdriverIO writes a native locator. */
function selector(locator: ResolvedLocator | undefined, step: Step): string {
  if (locator?.strategy !== 'native') throw new Error(`Step ${step.id} has no locator from a passing Android run`);
  return quoteJs(locator.using === 'xpath' ? locator.value : `android=${locator.value}`);
}

const LOOK = `const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const tidy = (text) => text.replace(/[\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069]/g, '').replace(/\\s+/g, ' ').trim();
const plain = (text) => text.replace(/&#(\\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** Every text on the screen, as a person or a screen reader gets it. */
const texts = (source) => [...source.matchAll(/ (?:text|content-desc)="([^"]*)"/g)].map((m) => tidy(plain(m[1]))).filter(Boolean);
/** The screen without what every touch changes anyway. */
const screen = async (driver) => (await driver.getPageSource()).replace(/ (?:focused|a11y-focused|selected)="[^"]*"/g, '');
const has = (source, text) => texts(source).some((one) => one.toLowerCase().includes(tidy(text).toLowerCase()));

async function drag(driver, from, to) {
  await driver.performActions([{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, ...from }, { type: 'pointerDown', button: 0 }, { type: 'pointerMove', duration: 400, ...to }, { type: 'pause', duration: 200 }, { type: 'pointerUp', button: 0 }] }]);
}

/** Scrolls one way until the probe holds or the screen no longer moves. */
async function scroll(driver, towards, probe) {
  for (let i = 0; i < 15; i++) {
    const before = await screen(driver);
    const list = before.match(/scrollable="true"[^>]*?bounds="\\[(-?\\d+),(-?\\d+)\\]\\[(-?\\d+),(-?\\d+)\\]"/);
    if (!list) return false;
    const [left, top, right, bottom] = list.slice(1).map(Number);
    const x = Math.round((left + right) / 2);
    const low = { x, y: Math.round(top + (bottom - top) * 0.8) };
    const high = { x, y: Math.round(top + (bottom - top) * 0.25) };
    await drag(driver, ...(towards === 'end' ? [low, high] : [high, low]));
    if (await probe()) return true;
    if ((await screen(driver)) === before) return false;
  }
  throw new Error('The screen is too long to scroll to its end');
}

/** On the screen within 6 seconds, or anywhere it can be scrolled to. */
async function look(driver, probe) {
  const until = Date.now() + 6000;
  do {
    if (await probe()) return true;
    await sleep(150);
  } while (Date.now() < until);
  return (await scroll(driver, 'end', probe)) || (await scroll(driver, 'start', probe));
}`;

/** Shared with the iOS script: finding, touching and waiting are the same there. */
export const ACT = `/** True when the app showed no reaction to the last touch: a check that holds then proves nothing. */
let silent = false;

/** Finds exactly this item, touches it, and waits until the app has reacted and stands still. */
async function act(driver, selector, touch) {
  if (selector) assert.ok(await look(driver, () => driver.$(selector).isExisting()), \`Not on the screen: \${selector}\`);
  const start = await screen(driver);
  await touch(selector ? driver.$(selector) : undefined);
  const acted = Date.now();
  let last = start;
  let changedAt = 0;
  for (;;) {
    const now = await screen(driver);
    if (changedAt === 0) {
      if (now !== start) changedAt = Date.now();
      else if (Date.now() - acted >= ${CONFIRM_MS}) return void (silent = true);
    } else if (now === last || Date.now() - changedAt >= ${SETTLE_CAP_MS}) return void (silent = false);
    last = now;
    await sleep(150);
  }
}`;

export const CONFIRMED = `const confirmed = () => assert.ok(!silent, 'Inconclusive: the check held, but the app showed no reaction to the touch before it.');`;

const NETWORK = `async function network(driver, online) {
  const connected = async () => ((await driver.execute('mobile: deviceInfo')).networks ?? []).some((one) => one.isConnected === true || one.state === 'CONNECTED');
  if ((await connected()) !== online) await driver.execute('mobile: setConnectivity', { wifi: online, data: online });
  await driver.waitUntil(async () => (await connected()) === online, { timeout: 40000, timeoutMsg: \`The phone did not go \${online ? 'online' : 'offline'}\` });
}`;

const OPEN = `/** Opens a link in the app and waits until the app is on the screen. */
async function open(driver, app, link) {
  await driver.execute('mobile: deepLink', { url: link, package: app, waitForLaunch: false });
  const there = async () => (await driver.getPageSource().catch(() => '')).includes(\`package="\${app}"\`);
  await driver.waitUntil(there, { timeout: 30000, timeoutMsg: \`The app did not come to the screen: \${link}\` });
}`;

const HIDDEN = `async function staysHidden(driver, app, text) {
  const until = Date.now() + ${HIDDEN_SETTLE_MS};
  do {
    assert.ok(!has(await screen(driver), text), \`On the screen, but must not be: \${text}\`);
    await sleep(150);
  } while (Date.now() < until);
  const seen = async () => has(await screen(driver), text);
  assert.ok(!(await scroll(driver, 'end', seen)) && !(await scroll(driver, 'start', seen)), \`Further along the screen, but must not be: \${text}\`);
  assert.ok((await screen(driver)).includes(\`package="\${app}"\`), 'Inconclusive: the app is no longer on the screen.');
}`;

const VALUE = `/** The label and its value: every text in the row that holds the label. */
async function row(driver, label) {
  const parts = [];
  for (const item of await driver.$$(\`//*[@text=\${JSON.stringify(label)}]/..//*[@text!=""]\`)) parts.push(await item.getAttribute('text'));
  return tidy(parts.join(' '));
}`;

const BACKGROUND = `async function background(driver, app, seconds) {
  const inFront = async () => (await driver.execute('mobile: queryAppState', { appId: app })) === 4;
  await driver.execute('mobile: pressKey', { keycode: 3 });
  await sleep(seconds * 1000);
  assert.ok(!(await inFront()), 'The app did not go to the background');
  await driver.execute('mobile: activateApp', { appId: app });
  await driver.waitUntil(inFront, { timeout: 6000, timeoutMsg: 'The app did not come back' });
}`;

export const SWIPE = `async function swipe(driver, item, direction) {
  const { x, y } = await item.getLocation();
  const size = await item.getSize();
  const { width, height } = await driver.getWindowSize();
  const at = { x: Math.round(x + size.width / 2), y: Math.round(y + size.height / 2) };
  const across = (part) => ({ x: Math.round(width * part), y: at.y });
  if (direction === 'left') await drag(driver, across(0.8), across(0.15));
  else if (direction === 'right') await drag(driver, across(0.2), across(0.85));
  else await drag(driver, at, { x: at.x, y: Math.round(height * (direction === 'up' ? 0.1 : 0.9)) });
}`;

function stepLines(step: Step, record: StepRecord | undefined, app: string): string[] {
  const seeing = (text: string): string => `await look(driver, async () => has(await screen(driver), ${quoteJs(text)}))`;
  switch (step.kind) {
    case 'open':
      return [`await open(driver, ${quoteJs(app)}, ${quoteJs(step.path)});`, 'silent = false;'];
    case 'click':
      return [`await act(driver, ${selector(record?.locator, step)}, (item) => item.click());`];
    case 'longPress':
      return [`await act(driver, ${selector(record?.locator, step)}, async (item) => driver.execute('mobile: longClickGesture', { elementId: await item.elementId, duration: 900 }));`];
    case 'swipe':
      return [`await act(driver, ${selector(record?.locator, step)}, (item) => swipe(driver, item, ${quoteJs(step.direction)}));`];
    case 'fill': {
      const secret = step.secret !== undefined || record?.note.code === 'filled-secret';
      const at = selector(record?.locator, step);
      return [
        ...(secret ? [`// This value is never written down. Set ${secretName(step)} when you run this file.`, `assert.ok(process.env.${secretName(step)}, 'Set ${secretName(step)} first');`] : []),
        `assert.ok(await look(driver, () => driver.$(${at}).isExisting()), ${quoteJs(`Not on the screen: the field "${step.target.name}"`)});`,
        `await driver.$(${at}).click();`,
        `await driver.$(${at}).setValue(${secret ? `process.env.${secretName(step)}` : quoteJs(step.value)});`,
        'silent = false;',
      ];
    }
    case 'scroll':
      return [`await scroll(driver, ${quoteJs(step.to)}, async () => false);`, 'silent = false;'];
    case 'pressKey':
      return [`await act(driver, '', () => driver.execute(${step.key === 'back' ? `'mobile: pressKey', { keycode: 4 }` : `'mobile: performEditorAction', { action: ${quoteJs(step.key)} }`}));`];
    case 'rotate':
      return [`await driver.setOrientation(${quoteJs(step.to.toUpperCase())});`, `assert.equal(await driver.getOrientation(), ${quoteJs(step.to.toUpperCase())});`, 'silent = false;'];
    case 'background':
      return [`await background(driver, ${quoteJs(app)}, ${step.seconds});`, 'silent = false;'];
    case 'network':
      return [`await network(driver, ${step.online});`, 'silent = false;'];
    case 'expectVisible':
      return [`assert.ok(${seeing(step.text)}, ${quoteJs(`Not on the screen: ${step.text}`)});`, 'confirmed();'];
    case 'expectHidden':
      return [`await staysHidden(driver, ${quoteJs(app)}, ${quoteJs(step.text)});`, 'confirmed();'];
    case 'expectValue': {
      const pattern = `new RegExp(${quoteJs(valuePattern(step.label, step.expected))}, 'i')`;
      return [`assert.ok(await look(driver, async () => ${pattern}.test(await row(driver, ${quoteJs(step.label)}))), ${quoteJs(`Wrong or missing value: ${step.label}`)});`, 'confirmed();'];
    }
    case 'expectKeyboard':
      return [`await driver.waitUntil(async () => (await driver.isKeyboardShown()) === ${step.shown}, { timeout: 6000, timeoutMsg: ${quoteJs(step.shown ? 'The keyboard is not shown' : 'The keyboard is still shown')} });`, 'confirmed();'];
    case 'expectOrder': {
      const at = (text: string): string => `await driver.$(${quoteJs(`android=new UiSelector().text(${JSON.stringify(text)})`)}).getLocation('x')`;
      return [`assert.ok(${seeing(step.first)});`, `assert.ok(${at(step.first)} ${step.direction === 'ltr' ? '<' : '>'} ${at(step.second)}, ${quoteJs(`"${step.first}" does not come before "${step.second}"`)});`, 'confirmed();'];
    }
    case 'observe':
      return ['// (This step only showed a person what the app said; it checks nothing.)'];
  }
}

/** Only a passing run gives a script: its locators are the ones that really found something. */
export function generateAndroid(test: TestCase, run: RunResult, app: { id: string; activity: string }): AndroidCode {
  const attempt = run.driver === 'android' && run.verdict.result === 'passed' ? run.attempts.find((a) => a.number === run.verdict.citedAttempt) : undefined;
  if (!attempt) throw new Error('Android code is only written from a passing Android run');
  const uses = (...kinds: Array<Step['kind']>): boolean => test.steps.some((step) => kinds.includes(step.kind));
  const body: string[] = [];
  let lastSource = '';
  for (const step of test.steps) {
    if (step.source !== lastSource) body.push(`// ${comment(step.source)}`);
    lastSource = step.source;
    body.push(...stepLines(step, attempt.steps.find((r) => r.stepId === step.id), app.id));
  }
  const code = [
    '// Generated by QA Platform from a passing run on an Android emulator. This script replays the test without AI.',
    '// It needs Node, the "webdriverio" package, an Appium server with the UiAutomator2 driver, and the app installed.',
    '// Plain-language source:',
    ...test.source.split(/\r?\n/).map((line) => `//   ${comment(line)}`),
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    "import { remote } from 'webdriverio';",
    '',
    LOOK,
    '',
    ACT,
    CONFIRMED,
    '',
    NETWORK,
    ...(uses('open') ? ['', OPEN] : []),
    ...(uses('expectHidden') ? ['', HIDDEN] : []),
    ...(uses('expectValue') ? ['', VALUE] : []),
    ...(uses('background') ? ['', BACKGROUND] : []),
    ...(uses('swipe') ? ['', SWIPE] : []),
    '',
    `test(${quoteJs(comment(test.title))}, async () => {`,
    '  const driver = await remote({',
    "    hostname: process.env.APPIUM_HOST ?? '127.0.0.1',",
    '    port: Number(process.env.APPIUM_PORT ?? 4723),',
    "    logLevel: 'error',",
    '    capabilities: {',
    "      platformName: 'Android',",
    "      'appium:automationName': 'UiAutomator2',",
    `      'appium:appPackage': ${quoteJs(app.id)},`,
    `      'appium:appActivity': ${quoteJs(app.activity)},`,
    "      'appium:noReset': true,",
    "      'appium:autoLaunch': false,",
    "      'wdio:enforceWebDriverClassic': true,",
    '    },',
    '  });',
    '  try {',
    '    // Start clean: online, upright, and with no data from an earlier run.',
    '    await network(driver, true);',
    `    await driver.execute('mobile: terminateApp', { appId: ${quoteJs(app.id)} });`,
    `    await driver.execute('mobile: clearApp', { appId: ${quoteJs(app.id)} });`,
    "    await driver.setOrientation('PORTRAIT');",
    '    await sleep(1500); // After wiping an app, Android may for one second still kill a new start of it.',
    ...body.map((line) => `    ${line}`),
    '  } finally {',
    '    await driver.deleteSession();',
    '  }',
    '});',
    '',
  ].join('\n');
  return { fileName: `${test.id.replace(/[^a-z0-9-]/gi, '-')}.test.mjs`, code };
}
