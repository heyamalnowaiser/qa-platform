import { HIDDEN_SETTLE_MS, valuePattern, type ResolvedLocator, type RunResult, type Step, type StepRecord, type TestCase } from '@qa/core';
import { ACT, comment, CONFIRMED, SWIPE } from './android';
import { quoteJs, secretName } from './playwright';

/**
 * Turns a test and its passing iOS run into a script for WebdriverIO and Appium, run by Node's own test runner.
 * The same idea and the same rules as the Android script (./android); the helpers differ where iOS does: how a
 * screen is read, the keys of the keyboard, the way to leave the app, and the network, which belongs to the Mac.
 */
export interface IosCode {
  fileName: string;
  code: string;
}

function selector(locator: ResolvedLocator | undefined, step: Step): string {
  if (locator?.strategy !== 'native') throw new Error(`Step ${step.id} has no locator from a passing iOS run`);
  return quoteJs(`${locator.using}:${locator.value}`);
}

const LOOK = `const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const tidy = (text) => text.replace(/[\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069]/g, '').replace(/\\s+/g, ' ').trim();
const plain = (text) => text.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** What is on the screen of the app: no keyboard (it has a window of its own), and nothing that is scrolled out of sight. */
const items = (source) => source.split('<XCUIElementTypeWindow ').filter((part) => !part.includes('<XCUIElementTypeKeyboard')).flatMap((part) => [...part.matchAll(/ type="(\\w+)"([^>]*)/g)]).map(([, type, rest]) => ({ type, ...Object.fromEntries([...rest.matchAll(/ (\\w+)="([^"]*)"/g)].map(([, key, value]) => [key, plain(value)])) })).filter((one) => one.visible === 'true' && !/^(?:Vertical|Horizontal) scroll bar/.test(one.label ?? ''));
/** An empty field gives its hint as its value; that is not a text of the app. */
const texts = (source) => items(source).flatMap((one) => [one.label, one.value === one.placeholderValue ? '' : one.value]).map((text) => tidy(text ?? '')).filter(Boolean);
/** The screen in one line, to see whether anything changed. */
const screen = async (driver) => JSON.stringify(items(await driver.getPageSource()).map(({ type, label, value, enabled, x, y, width, height }) => [type, label, value, enabled, x, y, width, height]));
const has = async (driver, text) => texts(await driver.getPageSource()).some((one) => one.toLowerCase().includes(tidy(text).toLowerCase()));

async function drag(driver, from, to) {
  await driver.performActions([{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerMove', duration: 0, ...from }, { type: 'pointerDown', button: 0 }, { type: 'pointerMove', duration: 400, ...to }, { type: 'pause', duration: 200 }, { type: 'pointerUp', button: 0 }] }]);
}

/** A list that is pulled past its end springs back for a moment. Waits until two looks in a row are the same. */
async function still(driver) {
  const until = Date.now() + 5000;
  let last = '';
  while (Date.now() < until) {
    const now = await screen(driver);
    if (now === last) return;
    last = now;
    await sleep(100);
  }
}

/** Scrolls one way until the probe holds or the screen no longer moves. */
async function scroll(driver, towards, probe) {
  for (let i = 0; i < 15; i++) {
    const before = await screen(driver);
    const source = await driver.getPageSource();
    const list = items(source).find((one) => /^XCUIElementType(?:ScrollView|Table|CollectionView)$/.test(one.type));
    if (!list) return false;
    // A finger on the keyboard would type, so the list ends where the keyboard or its suggestions begin.
    const keyboard = [...source.matchAll(/<XCUIElementType(?:Keyboard|Other)[^>]*?(?:type="XCUIElementTypeKeyboard"|name="Typing Predictions")[^>]*? y="(\\d+)"/g)].map((m) => Number(m[1]));
    const [left, top, width, height] = [list.x, list.y, list.width, list.height].map(Number);
    const bottom = Math.min(top + height, ...keyboard);
    const x = Math.round(left + width / 2);
    const low = { x, y: Math.round(top + (bottom - top) * 0.8) };
    const high = { x, y: Math.round(top + (bottom - top) * 0.25) };
    await drag(driver, ...(towards === 'end' ? [low, high] : [high, low]));
    await still(driver);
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

const APP = `/** Is the app the one in front? Only its name is asked for: reading the screen of an app that is just leaving can hang. */
const onScreen = async (driver, app) => (await driver.execute('mobile: activeAppInfo', {}).catch(() => ({}))).bundleId === app;

/** Closes the app and wipes its data, with the phone upright. */
async function clean(driver, app) {
  if (await onScreen(driver, app)) await driver.setOrientation('PORTRAIT');
  await driver.execute('mobile: terminateApp', { bundleId: app });
  await driver.waitUntil(async () => (await driver.execute('mobile: queryAppState', { bundleId: app })) <= 1, { timeout: 10000, timeoutMsg: 'The app did not close' });
  await driver.execute('mobile: clearApp', { bundleId: app });
}`;

const OPEN = `/** Opens a link in the app and waits until the app is on the screen. */
async function open(driver, app, link) {
  await driver.execute('mobile: deepLink', { url: link, bundleId: app });
  await driver.waitUntil(() => onScreen(driver, app), { timeout: 30000, timeoutMsg: \`The app did not come to the screen: \${link}\` });
  // In front is not yet drawn. Wait until something on it can be seen; what is missing is for the checks to say.
  await driver.waitUntil(async () => /<XCUIElementType(?:StaticText|Button|TextField)[^>]* visible="true"/.test(await driver.getPageSource().catch(() => '')), { timeout: 10000 }).catch(() => {});
}`;

const HIDDEN = `async function staysHidden(driver, app, text) {
  const until = Date.now() + ${HIDDEN_SETTLE_MS};
  do {
    assert.ok(!(await has(driver, text)), \`On the screen, but must not be: \${text}\`);
    await sleep(150);
  } while (Date.now() < until);
  const seen = () => has(driver, text);
  assert.ok(!(await scroll(driver, 'end', seen)) && !(await scroll(driver, 'start', seen)), \`Further along the screen, but must not be: \${text}\`);
  assert.ok(await onScreen(driver, app), 'Inconclusive: the app is no longer on the screen.');
}`;

const VALUE = `/** The label and its value: every text in the row that holds the label. */
async function row(driver, label) {
  const parts = [];
  for (const item of await driver.$$(\`//XCUIElementTypeStaticText[@label=\${JSON.stringify(label)} and @visible="true"]/../XCUIElementTypeStaticText\`)) parts.push(await item.getAttribute('label'));
  return tidy(parts.join(' '));
}`;

const KEY = `/** Presses the real key on the keyboard. An iPhone has no Back button and no other way to send a key. */
const key = (name) => \`-ios class chain:**/XCUIElementTypeKeyboard/**/XCUIElementTypeButton[\\\`name ==[c] "\${name}"\\\`]\`;`;

const BACKGROUND = `async function background(driver, app, seconds) {
  await driver.execute('mobile: pressButton', { name: 'home' });
  await driver.waitUntil(async () => !(await onScreen(driver, app)), { timeout: 6000, timeoutMsg: 'The app did not go to the background' });
  await sleep(seconds * 1000);
  await driver.execute('mobile: activateApp', { bundleId: app });
  await driver.waitUntil(() => onScreen(driver, app), { timeout: 6000, timeoutMsg: 'The app did not come back' });
}`;

/** The simulator has no network switch of its own, so the script calls the one it is given. */
const NETWORK = `/**
 * The simulator uses the network of the Mac, and Apple gives no switch for the simulator alone. Set QA_NETWORK_SWITCH to a
 * command that takes "on" or "off", switches the network of the whole Mac, and fails when it could not.
 */
function network(online) {
  assert.ok(process.env.QA_NETWORK_SWITCH, 'Set QA_NETWORK_SWITCH first');
  execFileSync(process.env.QA_NETWORK_SWITCH, [online ? 'on' : 'off'], { stdio: 'ignore', timeout: 90000 });
}`;

function stepLines(step: Step, record: StepRecord | undefined, app: string): string[] {
  const seeing = (text: string): string => `await look(driver, () => has(driver, ${quoteJs(text)}))`;
  switch (step.kind) {
    case 'open':
      return [`await open(driver, ${quoteJs(app)}, ${quoteJs(step.path)});`, 'silent = false;'];
    case 'click':
      return [`await act(driver, ${selector(record?.locator, step)}, (item) => item.click());`];
    case 'longPress':
      return [`await act(driver, ${selector(record?.locator, step)}, async (item) => driver.execute('mobile: touchAndHold', { elementId: await item.elementId, duration: 0.9 }));`];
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
      if (step.key === 'back') throw new Error('An iPhone has no Back button');
      return [`await act(driver, key(${quoteJs(step.key)}), (item) => item.click());`];
    case 'rotate':
      return [`await driver.setOrientation(${quoteJs(step.to.toUpperCase())});`, `assert.equal(await driver.getOrientation(), ${quoteJs(step.to.toUpperCase())});`, 'silent = false;'];
    case 'background':
      return [`await background(driver, ${quoteJs(app)}, ${step.seconds});`, 'silent = false;'];
    case 'network':
      return [`network(${step.online});`, 'silent = false;'];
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
      const at = (text: string): string => `Number(items(await driver.getPageSource()).find((one) => tidy(one.label ?? '') === ${quoteJs(text)}).x)`;
      return [`assert.ok(${seeing(step.first)});`, `assert.ok(${seeing(step.second)});`, `assert.ok(${at(step.first)} ${step.direction === 'ltr' ? '<' : '>'} ${at(step.second)}, ${quoteJs(`"${step.first}" does not come before "${step.second}"`)});`, 'confirmed();'];
    }
    case 'observe':
      return ['// (This step only showed a person what the app said; it checks nothing.)'];
  }
}

/** Only a passing run gives a script: its locators are the ones that really found something. */
export function generateIos(test: TestCase, run: RunResult, app: { id: string }): IosCode {
  const attempt = run.driver === 'ios' && run.verdict.result === 'passed' ? run.attempts.find((a) => a.number === run.verdict.citedAttempt) : undefined;
  if (!attempt) throw new Error('iOS code is only written from a passing iOS run');
  const uses = (...kinds: Array<Step['kind']>): boolean => test.steps.some((step) => kinds.includes(step.kind));
  const body: string[] = [];
  let lastSource = '';
  for (const step of test.steps) {
    if (step.source !== lastSource) body.push(`// ${comment(step.source)}`);
    lastSource = step.source;
    body.push(...stepLines(step, attempt.steps.find((r) => r.stepId === step.id), app.id));
  }
  const code = [
    '// Generated by QA Platform from a passing run on an iOS simulator. This script replays the test without AI.',
    '// It needs a Mac with Xcode, Node, the "webdriverio" package, an Appium server with the XCUITest driver, and the app installed.',
    '// Set IOS_UDID to the simulator to use. Extra Appium settings can be given as JSON in IOS_CAPABILITIES.',
    '// Plain-language source:',
    ...test.source.split(/\r?\n/).map((line) => `//   ${comment(line)}`),
    "import assert from 'node:assert/strict';",
    ...(uses('network') ? ["import { execFileSync } from 'node:child_process';"] : []),
    "import { test } from 'node:test';",
    "import { remote } from 'webdriverio';",
    '',
    LOOK,
    '',
    ACT,
    CONFIRMED,
    '',
    APP,
    ...(uses('open') ? ['', OPEN] : []),
    ...(uses('expectHidden') ? ['', HIDDEN] : []),
    ...(uses('expectValue') ? ['', VALUE] : []),
    ...(uses('pressKey') ? ['', KEY] : []),
    ...(uses('background') ? ['', BACKGROUND] : []),
    ...(uses('network') ? ['', NETWORK] : []),
    ...(uses('swipe') ? ['', SWIPE] : []),
    '',
    `test(${quoteJs(comment(test.title))}, async () => {`,
    '  const driver = await remote({',
    "    hostname: process.env.APPIUM_HOST ?? '127.0.0.1',",
    '    port: Number(process.env.APPIUM_PORT ?? 4723),',
    "    logLevel: 'error',",
    '    connectionRetryTimeout: 240000,',
    '    capabilities: {',
    "      platformName: 'iOS',",
    "      'appium:automationName': 'XCUITest',",
    "      'appium:udid': process.env.IOS_UDID,",
    "      'appium:noReset': true,",
    "      'appium:autoLaunch': false,",
    "      'wdio:enforceWebDriverClassic': true,",
    "      ...JSON.parse(process.env.IOS_CAPABILITIES ?? '{}'),",
    '    },',
    '  });',
    '  try {',
    '    await driver.updateSettings({ waitForIdleTimeout: 0.5, animationCoolOffTimeout: 0 });',
    `    // Start clean: upright${uses('network') ? ', online' : ''}, and with no data from an earlier run.`,
    ...(uses('network') ? ['    network(true);'] : []),
    `    await clean(driver, ${quoteJs(app.id)});`,
    ...body.map((line) => `    ${line}`),
    '  } finally {',
    ...(uses('network') ? ['    network(true);'] : []),
    '    await driver.deleteSession();',
    '  }',
    '});',
    '',
  ].join('\n');
  return { fileName: `${test.id.replace(/[^a-z0-9-]/gi, '-')}.test.mjs`, code };
}
