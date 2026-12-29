import { CONFIRM_MS, HELD_UP_CAP_MS, HELD_UP_MS, HIDDEN_LATE_MS, HIDDEN_POLL_MS, HIDDEN_SETTLE_MS, OWN_BEAT_MS, OWN_CHANGE_MS, QUIET_MS, SETTLE_CAP_MS, valuePattern, type ResolvedLocator, type RunResult, type Step, type StepRecord, type TestCase } from '@qa/core';

/** Turns a test (ideally with a passing run) into a Playwright replay script that needs no AI. */

export function quoteJs(text: string): string {
  return `'${text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')}'`;
}

function comment(text: string): string {
  return text.replace(/[\r\n\u2028\u2029]+/g, ' ');
}

const among = (nth: number | undefined): string => (nth === undefined ? '' : `.nth(${nth})`);

export function locatorCode(locator: ResolvedLocator): string {
  switch (locator.strategy) {
    case 'role': {
      return `page.getByRole(${quoteJs(locator.role)}, { name: ${quoteJs(locator.name)}, exact: ${locator.exact} })${among(locator.nth)}`;
    }
    case 'label':
      return `page.getByLabel(${quoteJs(locator.label)}, { exact: ${locator.exact} })${among(locator.nth)}`;
    case 'placeholder':
      return `page.getByPlaceholder(${quoteJs(locator.text)}, { exact: ${locator.exact} })${among(locator.nth)}`;
    case 'text':
      return `page.getByText(${quoteJs(locator.text)}${locator.exact ? ', { exact: true }' : ''})${among(locator.nth)}`;
    case 'labelled-value':
      return labelHolder(locator.label);
    case 'native':
      throw new Error('This locator belongs to a phone app and has no Playwright form');
  }
}

/** The element that holds a label and its value: the label's parent. The Lab reads the same element. */
function labelHolder(label: string): string {
  return `page.getByText(${quoteJs(label)}, { exact: true }).filter({ visible: true }).first().locator('xpath=..')`;
}

export const SEEN_HELPER_NAME = 'expectSeen';
export const VALUE_HELPER_NAME = 'expectValue';
export const HIDDEN_HELPER_NAME = 'expectStaysHidden';

/**
 * What a person can read on the page: the same rule as Screen in @qa/runner-web, in one function that runs
 * in the page. Text that is transparent, clipped away, outside the page or in a closed block is not read.
 * The two are held together by the parity suite.
 */
export const READ_HELPER = String.raw`// What a person can read on the page now, by the same rule the QA Platform Lab uses: text that is
// transparent, clipped away, outside the page or in a closed block is not there for anybody.
async function readPage(page: Page, label = ''): Promise<Reading> {
  return readFrame(page.mainFrame(), label).catch(async () => {
    // Another page was being loaded: read that one.
    await page.waitForLoadState('load');
    return readFrame(page.mainFrame(), label);
  });
}

type Frame = ReturnType<Page['mainFrame']>;
type Reading = { text: string; value: string; row: string[]; broken: string; asksToSignIn: boolean; frames: number[] };

async function readFrame(frame: Frame, label: string): Promise<Reading> {
  const seen = await frame.evaluate((given) => {
    type Box = { left: number; top: number; right: number; bottom: number };
    const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();
    const labelOf = (text: string): string => clean(text.replace(/[\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')).replace(/\s*[:\uFF1A]$/, '');
    const wanted = labelOf(given);
    const buttons = 'input[type=submit], input[type=button], input[type=reset]';
    const inPlace = (start: Box, from: Element): boolean => {
      let box = start;
      let placed = 'static';
      for (let el: Element | null = from; el; el = el.parentElement) {
        const style = getComputedStyle(el);
        const outer: Element | null = el.parentElement;
        if (Number(style.opacity) < 0.01 || style.display === 'none') return false;
        if (el === from && el.tagName === 'DETAILS' && !el.hasAttribute('open')) return false;
        if (outer?.tagName === 'DETAILS' && !outer.hasAttribute('open') && outer.querySelector(':scope > summary') !== el) return false;
        if (el === document.body || el === document.documentElement) continue;
        const moved = style.transform !== '' && style.transform !== 'none';
        if (placed === 'fixed' ? !moved : placed === 'absolute' && !moved && style.position === 'static') continue;
        const flow = [style.overflowX, style.overflowY];
        if (style.display !== 'inline' && style.display !== 'contents' && flow.some((one) => one !== 'visible')) {
          const around = el.getBoundingClientRect();
          box = flow.some((one) => one === 'auto' || one === 'scroll') ? around : { left: Math.max(box.left, around.left), top: Math.max(box.top, around.top), right: Math.min(box.right, around.right), bottom: Math.min(box.bottom, around.bottom) };
          if (box.right - box.left <= 1 || box.bottom - box.top <= 1) return false;
        }
        placed = style.position === 'fixed' || style.position === 'absolute' ? style.position : 'static';
      }
      if (placed === 'fixed') return box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
      if (box.bottom + scrollY <= 0) return false;
      const rtl = [document.body, document.documentElement].some((el) => getComputedStyle(el).direction === 'rtl');
      return rtl ? box.left + scrollX < document.documentElement.clientWidth : box.right + scrollX > 0;
    };
    const shows = (el: Element, boxes: () => DOMRectList): boolean => {
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.visibility === 'collapse' || (style.color === 'rgba(0, 0, 0, 0)' && style.backgroundClip !== 'text')) return false;
      return [...boxes()].some((box) => box.width > 0 && box.height > 0 && inPlace(box, el));
    };
    const known = new Map<Element, string>();
    const textOf = (el: Element): string => {
      let text = known.get(el);
      if (text !== undefined) return text;
      text = '';
      if (el.matches(buttons)) text = shows(el, () => el.getClientRects()) ? (el as HTMLInputElement).value : '';
      else if (!el.matches('script, style, noscript, template, head, title')) {
        for (const node of el.childNodes) {
          const value = node.nodeValue ?? '';
          if (node.nodeType === 1) {
            const part = textOf(node as Element);
            const { display } = getComputedStyle(node as Element);
            text += node.nodeName !== 'BR' && (display === 'contents' || display.startsWith('inline')) ? part : ' ' + part + ' ';
          }
          else if (node.nodeType === 3) {
            const range = document.createRange();
            range.selectNodeContents(node);
            text += value.trim() === '' || shows(el, () => range.getClientRects()) ? value : ' ';
          }
        }
      }
      known.set(el, text);
      return text;
    };
    const body = document.body;
    if (!body) return { text: '', value: '', row: [], broken: 'empty', asksToSignIn: false, frames: [] };
    const text = clean(textOf(body));
    const isLabel = (el: Element): boolean => labelOf(textOf(el)) === wanted;
    const next = (el: Element, stop: string): Element[] => {
      const out: Element[] = [];
      for (let one = el.nextElementSibling; one && !one.matches(stop); one = one.nextElementSibling) out.push(one);
      return out;
    };
    // The value that belongs to a label: the last cell of its row, the one cell under it when it heads a column,
    // what follows it in a list, or else whatever stands with it in the same element.
    const besides = (el: Element): { value: string; row: string[] } | null => {
      const name = clean(textOf(el));
      let box = el;
      while (box.parentElement && box.parentElement !== body && labelOf(box.parentElement.textContent ?? '') === wanted) box = box.parentElement;
      const line = box.matches('td, th, [role=cell], [role=gridcell], [role=rowheader], [role=columnheader]') ? box.closest('tr, [role=row]') : null;
      if (line) {
        if (line.closest('thead') || (line.children.length > 1 && [...line.children].every((cell) => cell.matches('th, [role=columnheader]')))) {
          const under = [...(line.closest('table, [role=table], [role=grid]')?.querySelectorAll('tr, [role=row]') ?? [])].filter((one) => one !== line && !one.closest('thead, tfoot'));
          const cell = under[0]?.children[[...line.children].indexOf(box)];
          return under.length === 1 ? { value: clean(name + ' ' + (cell ? textOf(cell) : '')), row: [] } : null;
        }
        const cells = next(box, 'nothing').filter((cell) => !cell.querySelector('button, input, select, textarea, [role=button]')).map((cell) => clean(textOf(cell))).filter((text) => text !== '');
        return { value: clean(name + ' ' + (cells.pop() ?? '')), row: cells.map((cell) => name + ' ' + cell) };
      }
      if (box.tagName === 'DT') return { value: clean(name + ' ' + next(box, 'dt').map(textOf).join(' ')), row: [] };
      return box.parentElement && { value: clean(textOf(box.parentElement)), row: [] };
    };
    const holders = wanted === '' ? [] : [...body.querySelectorAll('*')].filter((el) => isLabel(el) && ![...el.children].some(isLabel)).flatMap((el) => besides(el) ?? []);
    const holder = holders.find((one) => labelOf(one.value) !== wanted) ?? holders[0];
    const something = 'img, svg, canvas, video, picture, input, button, select, textarea, iframe, object, embed';
    const loaded = performance.getEntriesByType('navigation')[0] as (PerformanceEntry & { responseStatus?: number }) | undefined;
    const empty = text === '' && ![...body.querySelectorAll(something)].some((el) => shows(el, () => el.getClientRects()));
    return {
      text,
      value: holder?.value ?? '',
      row: holder?.row ?? [],
      broken: empty ? 'empty' : (loaded?.responseStatus ?? 0) >= 400 ? 'an error page' : '',
      asksToSignIn: [...document.querySelectorAll('input[type=password]')].some((el) => getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length > 0),
      frames: [...document.querySelectorAll('iframe, frame')].flatMap((el, at) => (shows(el, () => el.getClientRects()) ? [at] : [])),
    };
  }, label);
  // A page inside the page is on the screen as well.
  for (const inner of frame.childFrames()) {
    const text = await inner
      .frameElement()
      .then((el) => el.evaluate((one) => [...document.querySelectorAll('iframe, frame')].indexOf(one as Element)))
      .then(async (at) => (seen.frames.includes(at) ? (await readFrame(inner, '')).text : ''))
      .catch(() => '');
    seen.text += ' \n ' + text;
  }
  return seen;
}

// The address on which a check has seen what it looked for: a page that is really there.
const vouched = new WeakMap<Page, string>();`.split('\n');

/** The same rule as textHolds in @qa/core. */
export const WRITTEN_HELPER = String.raw`// A text as it reads: digits of any script and straight or curly quotes are the same to a person.
const plain = (text: string): string =>
  text
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String((digit.codePointAt(0) ?? 0) & 0xf))
    .replace(/[\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u066B/g, '.')
    .replace(/\u066C/g, ',')
    .replace(/\u066A/g, '%')
    .replace(/[^\S\n]+/g, ' ')
    .trim();

// A number at the edge of the text counts only as a whole number: "Total 105" is not in "Total 1050".
function written(text: string): (shown: string) => boolean {
  const wanted = plain(text.replace(/\s+/g, ' '));
  const starts = /^\d/.test(wanted) ? '(?<!\\d)(?<!\\d[.,])' : '';
  const ends = /\d$/.test(wanted) ? '(?!\\d)(?![.,]\\d)' : '';
  const pattern = new RegExp(starts + wanted.replace(/[.*+?^${'$'}{}()|[\]\\]/g, '\\$&') + ends, 'i');
  return (shown) => pattern.test(plain(shown));
}`.split('\n');

export const SEEN_HELPER = [
  `async function ${SEEN_HELPER_NAME}(page: Page, text: string): Promise<void> {`,
  '  const holds = written(text);',
  '  await expect.poll(async () => holds((await readPage(page)).text), `"${text}" should be visible`).toBe(true);',
  '  vouched.set(page, page.url());',
  '}',
];

export const VALUE_HELPER = String.raw`// Reads the label and the value that belongs to it.
async function ${VALUE_HELPER_NAME}(page: Page, label: string, pattern: RegExp): Promise<void> {
  try {
    await expect.poll(async () => (await readPage(page, label)).value, ${'`the value of "${label}"`'}).toMatch(pattern);
  } catch (error) {
    const { row } = await readPage(page, label);
    test.skip(row.some((cell) => pattern.test(cell)), 'Inconclusive: the row of the label shows this value, but not in its last column.');
    throw error;
  }
  vouched.set(page, page.url());
}`.split('\n');

/**
 * "Not visible" means the text stays absent for the whole settle time, so a
 * message that arrives late is still caught. Both web drivers run this exact
 * loop with the same numbers, so all give the same verdict. A text that is
 * missing on an empty page, an error page or a sign-in page that came instead
 * of the one that was opened proves nothing: inconclusive.
 */
export const HIDDEN_HELPER = String.raw`// The text must stay absent for the whole settle time. "first" is the first look after a page was opened
// or something was typed: nothing tells yet that the app is done, so it takes longer. "opened" is the
// address that was opened, when nothing was pressed since.
async function ${HIDDEN_HELPER_NAME}(page: Page, text: string, { first = false, opened = '' } = {}): Promise<void> {
  const deadline = Date.now() + (first ? ${HIDDEN_LATE_MS} : ${HIDDEN_SETTLE_MS});
  const holds = written(text);
  let seen = await readPage(page);
  for (;;) {
    expect(holds(seen.text), ${'`"${text}" should not be visible`'}).toBe(false);
    if (Date.now() >= deadline) break;
    await page.waitForTimeout(${HIDDEN_POLL_MS});
    seen = await readPage(page);
  }
  const plain = (address: string): string => {
    const url = new URL(address, test.info().project.use.baseURL ?? page.url());
    return url.origin + url.pathname.replace(/\/(?:index\.html?)?$/, '') + url.search + url.hash.replace(/^#\/?$/, '');
  };
  const instead = opened !== '' && plain(opened) !== plain(page.url()) && seen.asksToSignIn;
  const sure = vouched.get(page) === page.url();
  test.skip(seen.broken === 'empty' || (!sure && (seen.broken !== '' || instead)), 'Inconclusive: the text was not there, but neither was the page (empty, an error, or a sign-in page).');
}`.split('\n');

export const SETTLE_HELPER_NAME = 'settle';
export const SETTLE_LINE = `await ${SETTLE_HELPER_NAME}(page);`;
export const WATCH_HELPER_NAME = 'watchClicks';
export const WATCH_LINE = `await ${WATCH_HELPER_NAME}(page);`;
export const CONFIRM_HELPER_NAME = 'confirmed';
export const CONFIRM_LINE = `await ${CONFIRM_HELPER_NAME}(page);`;

/** Lines the generator adds around steps. They belong to the step next to them and are not steps of their own. */
export const HELPER_LINES: ReadonlySet<string> = new Set([SETTLE_LINE, WATCH_LINE, CONFIRM_LINE]);

/**
 * The same rule the Lab's in-page driver follows (see CONFIRM_MS in @qa/core):
 * the page is watched from just before every click; a click is finished when the
 * page has changed and gone still; a click the page never reacts to is "silent",
 * and a check that holds after a silent click is not a pass but inconclusive.
 */
export const WATCH_HELPER = [
  '// The same rules the QA Platform Lab uses. The page is watched from just before every click,',
  '// so a check can tell the app\'s reaction from the screen as it was before the click.',
  `async function ${WATCH_HELPER_NAME}(page: Page): Promise<void> {`,
  "  page.on('popup', (tab) => tabs.set(page, tab));",
  '  await page.addInitScript(() => {',
  '    // "own" are the elements that change by themselves, like a clock: they are no answer to a click.',
  '    const state = { at: 0, inHand: false, answered: 0, first: 0, last: 0, beats: [] as number[] };',
  '    const own = new WeakSet<Element>();',
  '    (window as unknown as { __qaWatch: typeof state }).__qaWatch = state;',
  '    new MutationObserver((records) => {',
  '      const now = Date.now();',
  '      for (const record of records) {',
  '        const el = record.target.nodeType === 1 ? (record.target as Element) : record.target.parentElement;',
  '        if (!el) continue;',
  '        const small = ![...record.addedNodes, ...record.removedNodes].some((node) => node.nodeType === 1);',
  '        if (!state.inHand) {',
  '          if (small) own.add(el);',
  '        } else if (!small || !own.has(el)) state.answered = state.answered || now;',
  '      }',
  '      if (!state.inHand) return;',
  '      state.first = state.first || now;',
  '      state.last = now;',
  `      if (now - (state.beats[state.beats.length - 1] ?? 0) >= ${OWN_BEAT_MS}) state.beats.push(now);`,
  '    }).observe(document, { childList: true, subtree: true, attributes: true, characterData: true });',
  "    window.addEventListener('pointerdown', () => (state.inHand = true), true);",
  '    window.addEventListener(',
  "      'click',",
  '      () => {',
  '        Object.assign(state, { at: Date.now(), inHand: true, answered: 0, first: 0, last: 0, beats: [] });',
  '      },',
  '      true,',
  '    );',
  '    // A press can answer without a change in the page: a box is ticked, or something is copied.',
  '    const answer = (event: Event): void => {',
  "      if (!state.inHand || (event.type === 'change' && !(event.target as Element).matches('input[type=checkbox], input[type=radio]'))) return;",
  '      const now = Date.now();',
  '      Object.assign(state, { answered: state.answered || now, first: state.first || now, last: now });',
  '    };',
  "    for (const name of ['change', 'copy', 'qa-copied']) document.addEventListener(name, answer, true);",
  '    const clipboard = (window as unknown as { Clipboard?: { prototype: Record<string, (...given: unknown[]) => unknown> } }).Clipboard?.prototype;',
  "    for (const name of ['writeText', 'write']) {",
  '      const write = clipboard?.[name];',
  '      if (!clipboard || !write) continue;',
  '      clipboard[name] = function (this: unknown, ...given: unknown[]) {',
  "        document.dispatchEvent(new Event('qa-copied'));",
  '        return write.apply(this, given);',
  '      };',
  '    }',
  '  });',
  '}',
  '',
  '// The tab that the last click opened.',
  'const tabs = new WeakMap<Page, Page>();',
  '// Pages whose last click showed no reaction at all.',
  'const silent = new WeakSet<Page>();',
];

export const SETTLE_HELPER = [
  '// After a click: wait until the page has started changing and has then gone still.',
  `// If it shows no change at all within ${CONFIRM_MS} ms, the click was silent.`,
  `async function ${SETTLE_HELPER_NAME}(page: Page): Promise<void> {`,
  '  let reacted = true;',
  '  try {',
  '    reacted = await page.evaluate(',
  '      ([confirm, quiet, cap, ownMs, heldUp, heldUpCap]) =>',
  '        new Promise<boolean>((resolve) => {',
  '          type Watch = { at: number; inHand: boolean; answered: number; first: number; last: number; beats: number[] };',
  '          const state = (window as unknown as { __qaWatch?: Watch }).__qaWatch;',
  '          // A new document since the click: the click loaded a page, and that is a reaction.',
  '          if (!state || state.at === 0) return resolve(true);',
  '          const done = (reacted: boolean): void => {',
  '            state.inHand = false;',
  '            resolve(reacted);',
  '          };',
  '          // The same element, again and again at an even pace: the page does that by itself.',
  '          const byItself = (now: number): boolean => {',
  '            const gaps = state.beats.slice(1).map((at, i) => at - (state.beats[i] ?? at));',
  '            if (gaps.length < 2) return false;',
  '            const longest = Math.max(...gaps);',
  '            return longest <= Math.min(...gaps) * 1.6 + 60 && now - state.last <= longest * 1.6 + 60;',
  '          };',
  '          let looked = Date.now();',
  '          let left = heldUpCap;',
  '          const tick = (): void => {',
  '            const now = Date.now();',
  '            // Time in which the whole computer was held up is not time the page had.',
  '            const late = Math.min(Math.max(0, now - looked - heldUp), left);',
  '            looked = now;',
  '            if (late > 0) {',
  '              left -= late;',
  '              const later = (at: number): number => (at > 0 ? Math.min(now, at + late) : at);',
  '              Object.assign(state, { at: later(state.at), first: later(state.first), answered: later(state.answered), last: later(state.last) });',
  '            }',
  '            if (state.answered > 0) {',
  "              const busy = document.querySelector('[aria-busy=\"true\"]') !== null;",
  '              if ((now - state.last >= quiet && !busy) || now - state.answered >= cap) return done(true);',
  '            } else if (state.first > 0 && now - state.first >= ownMs && !byItself(now)) return done(true);',
  '            if (state.answered === 0 && now - state.at >= confirm) return done(state.first > 0 && !byItself(now));',
  '            setTimeout(tick, 20);',
  '          };',
  '          tick();',
  '        }),',
  `      [${CONFIRM_MS}, ${QUIET_MS}, ${SETTLE_CAP_MS}, ${OWN_CHANGE_MS}, ${HELD_UP_MS}, ${HELD_UP_CAP_MS}] as const,`,
  '    );',
  '  } catch {',
  '    // The click loaded a new page; wait for that page instead.',
  "    await page.waitForLoadState('load');",
  '  }',
  '  // A link that opens a new tab is followed in this one.',
  '  const tab = tabs.get(page);',
  '  tabs.delete(page);',
  '  if (tab) {',
  "    await tab.waitForLoadState('domcontentloaded').catch(() => undefined);",
  '    const address = tab.url();',
  '    await tab.close();',
  '    if (/^https?:/.test(address)) {',
  '      await page.goto(address);',
  '      reacted = true;',
  '    }',
  '  }',
  '  if (reacted) silent.delete(page);',
  '  else silent.add(page);',
  '}',
];

export const CONFIRM_HELPER = [
  '// A check that holds after a silent click only describes the screen from before the click.',
  '// That is not a pass: the test stops here as inconclusive (Playwright reports it as skipped).',
  `async function ${CONFIRM_HELPER_NAME}(page: Page): Promise<void> {`,
  "  test.skip(silent.has(page), 'Inconclusive: the check held, but the app showed no reaction to the click before it.');",
  '}',
];

/** Used only when no run recorded how the element was found. */
function fallbackLocator(step: Step): string {
  if (step.kind === 'click') {
    const name = quoteJs(step.target.name);
    return `page.getByRole('button', { name: ${name} }).or(page.getByRole('link', { name: ${name} })).first()`;
  }
  if (step.kind === 'fill') return `page.getByLabel(${quoteJs(step.target.name)})`;
  return 'page';
}

/** The environment variable a never-saved value is read from in exported code. */
export function secretName(step: Step): string {
  return `QA_SECRET_${step.id.replace(/[^a-z0-9]/gi, '_').toUpperCase()}`;
}

/** What a "not visible" check has to know about the steps before it. */
interface Before {
  first: boolean;
  opened: string | null;
}

const pattern = (source: string): string => `new RegExp(${quoteJs(source)}, 'i')`;

/** A field that is chosen from, not typed into. */
const LISTS = new Set(['combobox', 'listbox']);

function stepCode(step: Step, record: StepRecord | undefined, afterClick: boolean, before: Before): string {
  const locator = record?.locator;
  const where = locator ? locatorCode(locator) : fallbackLocator(step);
  // A checkbox the page does not show, because it draws its own: the click goes to the box itself.
  const byBox = step.kind === 'click' && locator?.strategy === 'label';
  // Before the first click there is nothing to confirm.
  const confirm = afterClick ? `\n${CONFIRM_LINE}` : '';
  switch (step.kind) {
    case 'open':
      return `await page.goto(${quoteJs(step.path)});`;
    case 'click':
      return `await ${where}.${byBox ? "dispatchEvent('click')" : 'click()'};\n${SETTLE_LINE}`;
    case 'fill':
      // A value that is asked for at each run is never written down: the script reads it from the environment.
      return `await ${where}.${locator?.strategy === 'role' && LISTS.has(locator.role) ? 'selectOption' : 'fill'}(${step.secret === 'ask' ? `process.env.${secretName(step)} ?? ''` : quoteJs(step.value)});`;
    case 'expectVisible':
      return `await ${SEEN_HELPER_NAME}(page, ${quoteJs(step.text)});${confirm}`;
    case 'expectHidden': {
      const known = [...(before.first ? ['first: true'] : []), ...(before.opened !== null ? [`opened: ${quoteJs(before.opened)}`] : [])];
      return `await ${HIDDEN_HELPER_NAME}(page, ${quoteJs(step.text)}${known.length > 0 ? `, { ${known.join(', ')} }` : ''});${confirm}`;
    }
    case 'expectValue':
      return `await ${VALUE_HELPER_NAME}(page, ${quoteJs(step.label)}, ${pattern(valuePattern(step.label, step.expected))});${confirm}`;
    case 'observe':
      return '// (This step only showed a person what the app said; it checks nothing.)';
    default:
      // Never skipped: the script stops here, as the Lab does.
      return `throw new Error(${quoteJs(`Only a phone can do this step: ${step.kind}`)});`;
  }
}

export interface PlaywrightCode {
  fileName: string;
  code: string;
  /** False when some locators are best guesses because no passing run backed them. */
  fromPassingRun: boolean;
  /** Each statement line (trimmed) and the step it was written for. */
  stepLines: Array<{ stepId: string; line: string }>;
}

export function generatePlaywright(test: TestCase, run?: RunResult): PlaywrightCode {
  const passing = run && run.verdict.result === 'passed' ? run.attempts.find((a) => a.number === run.verdict.citedAttempt) : undefined;
  const usesSeen = test.steps.some((step) => step.kind === 'expectVisible');
  const usesValue = test.steps.some((step) => step.kind === 'expectValue');
  const usesHidden = test.steps.some((step) => step.kind === 'expectHidden');
  const usesClick = test.steps.some((step) => step.kind === 'click');
  const firstClick = test.steps.findIndex((step) => step.kind === 'click');
  const usesConfirm = firstClick >= 0 && test.steps.some((step, i) => i > firstClick && (step.kind === 'expectVisible' || step.kind === 'expectHidden' || step.kind === 'expectValue'));
  const lines: string[] = [
    '// Generated by QA Platform. This script replays the test without AI.',
    passing ? '// Locators come from a passing run of the plain-language test below.' : '// No passing run yet: locators are best guesses and may need a review.',
    '// Plain-language source:',
    ...test.source.split(/\r?\n/).map((line) => `//   ${comment(line)}`),
    '// Set `baseURL` in your Playwright config to the site root; paths below are relative to it.',
    usesSeen || usesValue || usesHidden || usesClick ? "import { expect, test, type Page } from '@playwright/test';" : "import { expect, test } from '@playwright/test';",
    '',
    ...(usesClick ? [...WATCH_HELPER, '', ...SETTLE_HELPER, ''] : []),
    ...(usesConfirm ? [...CONFIRM_HELPER, ''] : []),
    ...(usesSeen || usesValue || usesHidden ? [...READ_HELPER, ''] : []),
    ...(usesSeen || usesHidden ? [...WRITTEN_HELPER, ''] : []),
    ...(usesSeen ? [...SEEN_HELPER, ''] : []),
    ...(usesValue ? [...VALUE_HELPER, ''] : []),
    ...(usesHidden ? [...HIDDEN_HELPER, ''] : []),
    `test(${quoteJs(comment(test.title))}, async ({ page }) => {`,
    ...(usesClick ? [`  ${WATCH_LINE}`] : []),
    `  await page.goto(${quoteJs(test.startPath)});`,
  ];
  let clicked = false;
  const before: Before = { first: true, opened: test.startPath };
  let lastSource = '';
  const stepLines: Array<{ stepId: string; line: string }> = [];
  for (const [index, step] of test.steps.entries()) {
    if (index === 0 && step.kind === 'open' && step.path === test.startPath) continue;
    if (step.source !== lastSource) {
      lines.push(`  // ${comment(step.source)}`);
      lastSource = step.source;
    }
    if (step.kind === 'fill' && step.secret === 'ask') lines.push(`  // This value is never saved with the test. Set ${secretName(step)} when you run this file.`);
    if (step.kind === 'fill' && step.secret === 'dummy') lines.push('  // A made-up value, not a real password.');
    const [line = '', ...more] = stepCode(step, passing?.steps.find((r) => r.stepId === step.id), clicked, before).split('\n');
    if (step.kind === 'click') clicked = true;
    // The same bookkeeping as in the drivers: see `early` and `opened` there.
    if (step.kind === 'open' || step.kind === 'fill') before.first = true;
    else if (step.kind === 'click' || step.kind === 'expectHidden') before.first = false;
    if (step.kind === 'open') before.opened = step.path;
    else if (step.kind === 'click') before.opened = null;
    if (step.kind !== 'observe') stepLines.push({ stepId: step.id, line });
    lines.push(...[line, ...more].map((text) => `  ${text}`));
  }
  lines.push('});', '');
  const slug = test.id.replace(/[^a-z0-9-]/gi, '-');
  return { fileName: `${slug}.spec.ts`, code: lines.join('\n'), fromPassingRun: passing !== undefined, stepLines };
}
