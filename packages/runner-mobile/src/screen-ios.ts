import { hasSize, isField, tidy, unescapeXml, type Box, type NativeLocator, type ScreenNode } from './screen';

/**
 * Reading an iOS screen from the XML that Apple's XCUITest gives through Appium. It becomes the same tree of items as on
 * Android, so that finding, comparing and hiding are one code. What differs on iOS, and is evened out here:
 * - the XML also lists what is scrolled out of sight ("visible" is false); Android lists only what is on the screen;
 * - an empty field gives its hint as its value;
 * - the keyboard is part of the app's own screen, with every key and with the words it suggests. It is left out: it is
 *   not the app, and the suggestions could hold what was typed;
 * - a button's own title is listed a second time inside the button; it is kept once;
 * - iOS does not say which items react to a long press, so every button may be held. Whether it did anything is
 *   decided afterwards by looking at the screen, as for every touch.
 */

const KEYBOARD = 'XCUIElementTypeKeyboard';
const SUGGESTIONS = 'Typing Predictions';
const SCROLLS = /^XCUIElementType(?:ScrollView|Table|CollectionView)$/;
/** "Vertical scroll bar, 2 pages": drawn by the system for a moment after each scroll. */
const SCROLL_BAR = /^(?:Vertical|Horizontal) scroll bar/;

interface Raw {
  type: string;
  attr: Map<string, string>;
  parent: Raw | null;
  children: Raw[];
}

function readTree(xml: string): Raw[] {
  if (!/<XCUIElementTypeApplication[\s>]/.test(xml)) throw new Error('The phone did not return a readable screen');
  const roots: Raw[] = [];
  const stack: Array<Raw | null> = [];
  for (const tag of xml.matchAll(/<(\/?)([\w.$-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g)) {
    const [, closing, name = '', attributes = '', single] = tag;
    if (closing) {
      stack.pop();
      continue;
    }
    if (!name.startsWith('XCUIElementType')) {
      if (!single) stack.push(null);
      continue;
    }
    const parent = stack.at(-1) ?? null;
    const raw: Raw = { type: name, attr: new Map([...attributes.matchAll(/([\w:.-]+)="([^"]*)"/g)].map((m) => [m[1] ?? '', unescapeXml(m[2] ?? '')])), parent, children: [] };
    if (parent) parent.children.push(raw);
    else roots.push(raw);
    if (!single) stack.push(raw);
  }
  return roots;
}

function boxOf(raw: Raw): Box {
  const n = (key: string): number => Number(raw.attr.get(key) ?? 0) || 0;
  return { left: n('x'), top: n('y'), right: n('x') + n('width'), bottom: n('y') + n('height') };
}

/** The keyboard has a window of its own, with the suggestions above it and the emoji and dictation buttons below it. */
const isKeyboard = (raw: Raw): boolean => raw.type === KEYBOARD || (raw.type === 'XCUIElementTypeWindow' && find(raw, (one) => one.type === KEYBOARD) !== null);
const isVisible = (raw: Raw): boolean => raw.attr.get('visible') === 'true';
/** A holder may be called invisible while something in it is seen; then it stays, without texts of its own. */
const holdsVisible = (raw: Raw): boolean => !isKeyboard(raw) && (isVisible(raw) || raw.children.some(holdsVisible));

function find(raw: Raw, wanted: (one: Raw) => boolean): Raw | null {
  if (wanted(raw)) return raw;
  for (const child of raw.children) {
    const found = find(child, wanted);
    if (found) return found;
  }
  return null;
}

export function parseIosScreen(xml: string): ScreenNode[] {
  const roots = readTree(xml);
  const nodes: ScreenNode[] = [];
  const walk = (raw: Raw, parent: ScreenNode | null, app: string, keyboardTop: number): void => {
    const label = raw.attr.get('label') ?? '';
    if (isKeyboard(raw) || (parent && !holdsVisible(raw)) || SCROLL_BAR.test(label)) return;
    const shown = isVisible(raw);
    // A button also lists its own title as a text inside it. That is one item for a person, and must not count as two of the same name.
    if (raw.type === 'XCUIElementTypeStaticText' && raw.attr.get('accessible') !== 'true' && parent?.type === 'XCUIElementTypeButton' && tidy(label) === tidy(parent.text)) return;
    const field = isField({ type: raw.type } as ScreenNode);
    const value = raw.attr.get('value') ?? '';
    const hint = field ? (raw.attr.get('placeholderValue') ?? '') : '';
    const text = !shown ? '' : field ? (value === hint ? '' : value) : raw.type === 'XCUIElementTypeStaticText' ? value || label : label;
    const box = boxOf(raw);
    const node: ScreenNode = {
      app,
      type: raw.type,
      text: parent ? text : '',
      // A field's label is its name for a screen reader; without one of its own it repeats the hint.
      description: shown && field && label !== hint ? label : '',
      hint,
      clickable: raw.type === 'XCUIElementTypeButton' || /\b(?:Button|Link)\b/.test(raw.attr.get('traits') ?? ''),
      longClickable: raw.type === 'XCUIElementTypeButton' || /\b(?:Button|Link)\b/.test(raw.attr.get('traits') ?? ''),
      scrollable: SCROLLS.test(raw.type),
      enabled: raw.attr.get('enabled') !== 'false',
      checked: raw.type === 'XCUIElementTypeSwitch' && value === '1',
      password: raw.type === 'XCUIElementTypeSecureTextField',
      // A finger on the keyboard would type, so a list ends where the keyboard begins.
      box: SCROLLS.test(raw.type) ? { ...box, bottom: Math.max(box.top, Math.min(box.bottom, keyboardTop)) } : box,
      depth: parent ? parent.depth + 1 : 0,
      parent,
      children: [],
    };
    parent?.children.push(node);
    nodes.push(node);
    for (const child of raw.children) walk(child, node, app, keyboardTop);
  };
  for (const root of roots) {
    const tops = [(one: Raw): boolean => one.type === KEYBOARD, (one: Raw): boolean => one.attr.get('name') === SUGGESTIONS].flatMap((wanted) => {
      const part = find(root, (one) => wanted(one) && isVisible(one));
      return part ? [boxOf(part).top] : [];
    });
    walk(root, null, root.attr.get('bundleId') ?? '', Math.min(...tops, Number.POSITIVE_INFINITY));
  }
  return nodes;
}

/** A text inside a class chain predicate, which is itself between backticks. */
const quoted = (text: string): string => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** The locator a person would write for this item: by its kind and the text it shows, among what is on the screen. */
export function iosLocator(nodes: readonly ScreenNode[], node: ScreenNode): NativeLocator {
  const key = isField(node) && node.hint !== '' ? 'hint' : node.text !== '' ? 'text' : 'description';
  const name = key === 'hint' ? 'placeholderValue' : isField(node) && key === 'text' ? 'value' : 'label';
  const same = nodes.filter((other) => hasSize(other) && other.type === node.type && other[key] === node[key]);
  const base = `**/${node.type}[\`${name} == ${quoted(node[key])} AND visible == 1\`]`;
  return { strategy: 'native', using: '-ios class chain', value: same.length > 1 ? `${base}[${same.indexOf(node) + 1}]` : base };
}

/** The boxes in the pixels of the picture. Null when the picture is not of a screen with this shape, for example while the phone turns. */
export function boxesInPixels(boxes: readonly Box[], nodes: readonly ScreenNode[], pngBase64: string): Box[] | null {
  if (boxes.length === 0) return [];
  const screen = nodes[0]?.box;
  if (!screen || !hasSize(nodes[0] as ScreenNode)) return null;
  const head = Uint8Array.from(atob(pngBase64.slice(0, 44)), (char) => char.charCodeAt(0));
  if (head.length < 24 || head[1] !== 0x50 || head[2] !== 0x4e || head[3] !== 0x47) return null;
  const at = (i: number): number => new DataView(head.buffer).getUint32(i);
  const x = at(16) / (screen.right - screen.left);
  const y = at(20) / (screen.bottom - screen.top);
  if (Math.abs(x - y) > 0.02 * x) return null;
  return boxes.map((box) => ({ left: Math.floor(box.left * x), top: Math.floor(box.top * y), right: Math.ceil(box.right * x), bottom: Math.ceil(box.bottom * y) }));
}

/** The key on the keyboard that is on the screen, or null. "search" is the return key when the field asks for a search. */
export function keyboardKey(xml: string, key: 'search' | 'done'): NativeLocator | null {
  const wanted = key === 'search' ? 'Search' : 'Done';
  for (const root of readTree(xml)) {
    const keyboard = find(root, (one) => one.type === KEYBOARD && isVisible(one));
    const found = keyboard && find(keyboard, (one) => one.type === 'XCUIElementTypeButton' && tidy(one.attr.get('name') ?? '').toLowerCase() === wanted.toLowerCase());
    if (found) return { strategy: 'native', using: '-ios class chain', value: `**/${KEYBOARD}/**/XCUIElementTypeButton[\`name == ${quoted(found.attr.get('name') ?? '')}\`]` };
  }
  return null;
}
