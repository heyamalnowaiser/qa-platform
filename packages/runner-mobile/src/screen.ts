import { hideAcross, holdsSecret, secretSpans, valueShows, type ResolvedLocator, type ValueSpec } from '@qa/core';

/** A phone's screen as a tree of items, and what the driver asks about it. Pure: text in, answers out. The first half reads Android's XML; ./screen-ios reads that of iOS. */

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface ScreenNode {
  /** The app that shows it, e.g. "demo.rihla". */
  app: string;
  /** The phone's own name for the kind of item, e.g. "android.widget.Button" or "XCUIElementTypeButton". */
  type: string;
  text: string;
  /** What a screen reader says for it, when that differs from the text. */
  description: string;
  hint: string;
  clickable: boolean;
  longClickable: boolean;
  scrollable: boolean;
  enabled: boolean;
  checked: boolean;
  password: boolean;
  box: Box;
  depth: number;
  parent: ScreenNode | null;
  children: ScreenNode[];
}

export type NativeLocator = Extract<ResolvedLocator, { strategy: 'native' }>;

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function unescapeXml(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_all, hex?: string, dec?: string, name?: string) => {
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    if (dec) return String.fromCodePoint(Number(dec));
    return ENTITY[(name ?? '').toLowerCase()] ?? '';
  });
}

export const tidy = (text: string): string => text.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();

function boxOf(bounds: string): Box {
  const [left = 0, top = 0, right = 0, bottom = 0] = [...bounds.matchAll(/-?\d+/g)].map((m) => Number(m[0]));
  return { left, top, right, bottom };
}

/** Every item of the screen, in reading order of the tree. Throws when the text is not a screen: a broken tool must not look like an empty app. */
export function parseScreen(xml: string): ScreenNode[] {
  if (!/<hierarchy[\s>]/.test(xml)) throw new Error('The phone did not return a readable screen');
  const nodes: ScreenNode[] = [];
  const stack: Array<ScreenNode | null> = [];
  for (const tag of xml.matchAll(/<(\/?)([\w.$-]+)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g)) {
    const [, closing, name = '', attributes = '', single] = tag;
    if (closing) {
      stack.pop();
      continue;
    }
    if (name === 'hierarchy') {
      stack.push(null);
      continue;
    }
    const attr = new Map([...attributes.matchAll(/([\w:.-]+)="([^"]*)"/g)].map((m) => [m[1] ?? '', unescapeXml(m[2] ?? '')]));
    const parent = stack.at(-1) ?? null;
    const is = (key: string): boolean => attr.get(key) === 'true';
    const node: ScreenNode = {
      app: attr.get('package') ?? '',
      type: attr.get('class') ?? name,
      text: attr.get('text') ?? '',
      description: attr.get('content-desc') ?? '',
      hint: attr.get('hint') ?? '',
      clickable: is('clickable'),
      longClickable: is('long-clickable'),
      scrollable: is('scrollable'),
      enabled: attr.get('enabled') !== 'false',
      checked: is('checked'),
      password: is('password'),
      box: boxOf(attr.get('bounds') ?? ''),
      depth: parent ? parent.depth + 1 : 0,
      parent,
      children: [],
    };
    parent?.children.push(node);
    nodes.push(node);
    if (!single) stack.push(node);
  }
  return nodes;
}

export const hasSize = (node: ScreenNode): boolean => node.box.right > node.box.left && node.box.bottom > node.box.top;
/** What a person reads on this item: its text, or else what a screen reader says. */
export const shownText = (node: ScreenNode): string => tidy(node.text || node.description);
const sameName = (a: string, b: string): boolean => tidy(a).toLowerCase() === tidy(b).toLowerCase();
export const isField = (node: ScreenNode): boolean => /EditText$|AutoCompleteTextView$|^XCUIElementType(?:SecureTextField|TextField|SearchField|TextView)$/.test(node.type);

/** What must be different for the app to have "reacted". Focus is left out: every touch moves it. */
export function fingerprint(nodes: readonly ScreenNode[]): string {
  return nodes.map((n) => [n.type, n.text, n.description, n.enabled, n.checked, n.password, n.box.left, n.box.top, n.box.right, n.box.bottom].join('\u0001')).join('\u0002');
}

export function findText(nodes: readonly ScreenNode[], text: string): ScreenNode | null {
  const wanted = tidy(text).toLowerCase();
  if (wanted === '') return null;
  return nodes.find((node) => hasSize(node) && [node.text, node.description].some((shown) => tidy(shown).toLowerCase().includes(wanted))) ?? null;
}

/** A Java string inside a UiSelector. */
const quoted = (text: string): string => `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** An XPath string; one that holds both kinds of quotes has to be put together. */
export function xpathText(text: string): string {
  if (!text.includes('"')) return `"${text}"`;
  if (!text.includes("'")) return `'${text}'`;
  return `concat(${text.split('"').map((part) => `"${part}"`).join(`, '"', `)})`;
}

/** The locator a person would write for this item: by the text it shows. */
export function locatorFor(nodes: readonly ScreenNode[], node: ScreenNode): NativeLocator {
  if (isField(node) && node.hint !== '') {
    const same = nodes.filter((other) => other.type === node.type && other.hint === node.hint);
    const path = `//${node.type}[@hint=${xpathText(node.hint)}]`;
    return { strategy: 'native', using: 'xpath', value: same.length > 1 ? `(${path})[${same.indexOf(node) + 1}]` : path };
  }
  const key = node.text !== '' ? 'text' : 'description';
  const same = nodes.filter((other) => other.type === node.type && other[key] === node[key]);
  const base = `new UiSelector().className(${quoted(node.type)}).${key}(${quoted(node[key])})`;
  return { strategy: 'native', using: '-android uiautomator', value: same.length > 1 ? `${base}.instance(${same.indexOf(node)})` : base };
}

export type Match = { found: ScreenNode } | { problem: 'missing' | 'disabled' | 'ambiguous' };

/**
 * The control with exactly this name. A control under another name is never taken in its place, and two
 * different controls with the same name are not guessed between.
 */
export function findControl(nodes: readonly ScreenNode[], name: string, press: 'tap' | 'long' = 'tap'): Match {
  const holder = (node: ScreenNode): ScreenNode | null => {
    for (let at: ScreenNode | null = node; at; at = at.parent) if (press === 'long' ? at.longClickable : at.clickable) return at;
    return null;
  };
  const named = nodes.filter((node) => hasSize(node) && !isField(node) && (sameName(node.text, name) || sameName(node.description, name)));
  const usable = named.flatMap((node) => {
    const held = holder(node);
    return held ? [{ node, held }] : [];
  });
  const first = usable[0];
  if (!first) return { problem: 'missing' };
  const ready = usable.filter(({ node, held }) => node.enabled && held.enabled);
  if (ready.length === 0) return { problem: 'disabled' };
  if (new Set(ready.map(({ held }) => held)).size > 1) return { problem: 'ambiguous' };
  return { found: (ready[0] ?? first).node };
}

/** Any item that shows exactly this text, for a swipe that starts on it. */
export function findItem(nodes: readonly ScreenNode[], name: string): Match {
  const named = nodes.filter((node) => hasSize(node) && (sameName(node.text, name) || sameName(node.description, name)));
  if (named.length === 0) return { problem: 'missing' };
  if (named.length > 1) return { problem: 'ambiguous' };
  return { found: named[0] as ScreenNode };
}

export function findField(nodes: readonly ScreenNode[], name: string): Match {
  const named = nodes.filter((node) => hasSize(node) && isField(node) && (sameName(node.hint, name) || sameName(node.description, name)));
  if (named.length === 0) return { problem: 'missing' };
  if (named.length > 1) return { problem: 'ambiguous' };
  const field = named[0] as ScreenNode;
  return field.enabled ? { found: field } : { problem: 'disabled' };
}

function textsUnder(node: ScreenNode): string[] {
  return [shownText(node), ...node.children.flatMap(textsUnder)].filter((text) => text !== '');
}

/** The label and its value as one text: everything in the row that holds the label. Null when the label is not on the screen. */
export function labelledText(nodes: readonly ScreenNode[], label: string): { text: string; node: ScreenNode } | null {
  const node = nodes.find((one) => hasSize(one) && tidy(shownText(one)).replace(/\s*[:\uFF1A]$/, '').toLowerCase() === tidy(label).toLowerCase());
  if (!node) return null;
  return { text: node.parent ? textsUnder(node.parent).join(' ') : shownText(node), node };
}

/**
 * The label is not on the screen. Only when nothing there could be the value either, and nothing is left
 * to scroll to, is it the app that does not show it (the same rule as on the web, decision 65).
 */
export function couldBeValue(nodes: readonly ScreenNode[], label: string, expected: ValueSpec): string[] {
  const wanted = tidy(label).toLowerCase().split(' ');
  return nodes
    .map(shownText)
    .filter((text) => text !== '' && (valueShows(text, expected) || wanted.some((word) => text.toLowerCase().split(' ').includes(word))))
    .slice(0, 3);
}

export function canScroll(nodes: readonly ScreenNode[]): ScreenNode | null {
  return nodes.find((node) => node.scrollable && hasSize(node)) ?? null;
}

export function visibleText(nodes: readonly ScreenNode[], secrets: readonly string[]): string {
  return hideAcross(nodes.map(shownText), secrets).filter((text) => text !== '').join('\n').slice(0, 4000);
}

/** The screen as an indented tree, for people. Values of secrets never appear, also when split over several items. */
export function structureText(nodes: readonly ScreenNode[], secrets: readonly string[]): string {
  const texts = hideAcross(nodes.map((node) => node.text), secrets);
  const descriptions = hideAcross(nodes.map((node) => node.description), secrets);
  const hints = hideAcross(nodes.map((node) => node.hint), secrets);
  return nodes
    .map((node, i) => {
      const parts = [(node.type.split('.').at(-1) ?? node.type).replace(/^XCUIElementType/, '')];
      // The dots of a password field tell its length, so they are not written down either.
      if (node.password) parts.push('"[hidden]"');
      else if (texts[i]) parts.push(JSON.stringify(texts[i]));
      if (descriptions[i]) parts.push(`says=${JSON.stringify(descriptions[i])}`);
      if (hints[i]) parts.push(`hint=${JSON.stringify(hints[i])}`);
      const flags = [node.clickable && 'tap', node.longClickable && 'long-press', node.scrollable && 'scroll', node.password && 'password', !node.enabled && 'off'].filter(Boolean);
      if (flags.length > 0) parts.push(`(${flags.join(', ')})`);
      parts.push(`[${node.box.left},${node.box.top} ${node.box.right},${node.box.bottom}]`);
      return `${'  '.repeat(node.depth)}${parts.join(' ')}`;
    })
    .join('\n');
}

/** Where a picture of this screen must be covered: password fields, and every item that takes part in showing a secret. */
export function secretBoxes(nodes: readonly ScreenNode[], secrets: readonly string[]): Box[] {
  const covered = new Set(nodes.filter((node) => node.password));
  for (const pick of [(node: ScreenNode) => node.text, (node: ScreenNode) => node.description]) {
    for (const spans of secretSpans(nodes.map(pick), secrets)) {
      for (const span of spans) {
        const node = nodes[span.piece];
        if (node) covered.add(node);
      }
    }
  }
  return [...covered].map((node) => node.box);
}

export function showsSecret(nodes: readonly ScreenNode[], secrets: readonly string[]): boolean {
  return holdsSecret(nodes.map((node) => `${node.text}\n${node.description}\n${node.hint}`).join('\n'), secrets);
}
