import { CONFIRM_MS, describeValue, HIDDEN_SETTLE_MS, hideSecrets, holdsSecret, SETTLE_CAP_MS, unsupportedStep, valueMatches, type DeviceStep, type Driver, type Evidence, type Note, type Step, type StepObservation } from '@qa/core';
import { canScroll, couldBeValue, findControl, findField, findItem, findText, fingerprint, labelledText, locatorFor, parseScreen, secretBoxes, shownText, structureText, tidy, visibleText, type Box, type Match, type NativeLocator, type ScreenNode } from './screen';
import { boxesInPixels, iosLocator, parseIosScreen } from './screen-ios';

/** What the driver needs from a phone. The real one speaks to Appium (see ./appium); tests use a small fake. */
export interface Phone {
  /** Wipes the app's data and brings the phone back to normal: upright and online. */
  clean(): Promise<void>;
  openLink(link: string): Promise<void>;
  launch(): Promise<void>;
  /** The current screen as the XML of the phone's own tool. */
  source(): Promise<string>;
  /** False when the item was gone by then; nothing was pressed. */
  tap(locator: NativeLocator): Promise<boolean>;
  longPress(locator: NativeLocator): Promise<boolean>;
  /** Replaces the text of a field. "secret" keeps the value out of the tool's own log. */
  type(locator: NativeLocator, value: string, secret: boolean): Promise<boolean>;
  drag(from: { x: number; y: number }, to: { x: number; y: number }): Promise<void>;
  /** False when the keyboard on the screen has no such key; nothing was pressed. */
  pressKey(key: 'search' | 'done' | 'back'): Promise<boolean>;
  /** Turns the phone and answers how it is held now. */
  rotate(to: 'landscape' | 'portrait'): Promise<'landscape' | 'portrait'>;
  /** Leaves the app, waits, comes back. Answers whether the app was really behind and is in front again. */
  background(seconds: number): Promise<{ left: boolean; back: boolean }>;
  /** Switches the network and answers whether the phone is connected now. */
  network(online: boolean): Promise<boolean>;
  keyboardShown(): Promise<boolean>;
  /** A PNG of the screen, base64. */
  picture(): Promise<string>;
}

/** Covers these boxes, makes the picture small, and gives it as a data URL. */
export type Painter = (pngBase64: string, cover: readonly Box[]) => Promise<string>;

export interface PhoneDriverOptions {
  /** e.g. "demo.rihla"; shown as the address in the evidence. */
  app: string;
  paint?: Painter;
  timeoutMs?: number;
  pollMs?: number;
  confirmMs?: number;
  settleMs?: number;
}

const LINK = /^[a-z][a-z0-9+.-]*:\/\//i;
const MAX_SCROLLS = 15;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs the shared test model in an app on a phone. Everything here is the same on Android and iOS; how a screen is
 * read, how an item is named to the tool, and what a phone cannot do at all is in the two small classes below.
 * The rules are the web's: an exact name or nothing, a check that holds after a touch the app did not react to is
 * not a pass, and a tool that breaks throws, which the runner reports as blocked. What is not on the screen is
 * looked for by scrolling, as a person would.
 */
export abstract class PhoneDriver implements Driver {
  abstract readonly kind: 'android' | 'ios';
  private readonly timeoutMs: number;
  private readonly pollMs: number;
  private readonly confirmMs: number;
  private readonly settleMs: number;
  private silent = false;
  /** The start address is not a link into an app: this test belongs to another platform. */
  private foreign = false;
  private held: 'landscape' | 'portrait' = 'portrait';
  private online = true;
  private before = new Set<string>();
  private readonly secrets = new Set<string>();
  /** What the screen really said when a picture was taken, to answer for it when a secret turns up later. */
  private readonly raw = new WeakMap<Evidence, string>();

  constructor(
    protected readonly phone: Phone,
    protected readonly options: PhoneDriverOptions,
  ) {
    this.timeoutMs = options.timeoutMs ?? 6000;
    this.pollMs = options.pollMs ?? 150;
    this.confirmMs = options.confirmMs ?? CONFIRM_MS;
    this.settleMs = options.settleMs ?? HIDDEN_SETTLE_MS;
  }

  /** The items of a screen. Throws when the text is not a screen: a broken tool must not look like an empty app. */
  protected abstract read(source: string): ScreenNode[];
  protected abstract locate(nodes: readonly ScreenNode[], node: ScreenNode): NativeLocator;
  /** Steps this phone has no way to do. They are reported, never imitated. */
  protected abstract cannot(step: Step): boolean;
  /** How far the edges of two items that touch may seem to overlap, because the tool rounds them. */
  protected abstract readonly rounding: number;
  /** Where to cover a picture, in the picture's own pixels. Null when the picture and the screen do not fit together. */
  protected abstract inPixels(boxes: readonly Box[], nodes: readonly ScreenNode[], png: string): Box[] | null;

  async reset(startPath: string): Promise<void> {
    this.silent = false;
    this.held = 'portrait';
    this.online = true;
    this.foreign = !LINK.test(startPath);
    await this.phone.clean();
    if (this.foreign) await this.phone.launch();
    else await this.phone.openLink(startPath);
  }

  protect(values: readonly string[]): void {
    for (const value of values) if (value !== '') this.secrets.add(value);
  }

  showed(evidence: Evidence, value: string): boolean {
    const raw = this.raw.get(evidence);
    // Not knowing counts as shown: a picture nobody can vouch for is left out.
    return raw === undefined ? true : holdsSecret(raw, [value]);
  }

  private hide(text: string): string {
    return hideSecrets(text, this.secrets);
  }

  private async screen(): Promise<ScreenNode[]> {
    return this.read(await this.phone.source());
  }

  async seesNow(text: string): Promise<boolean> {
    return findText(await this.screen(), text) !== null;
  }

  /** Looks until the probe answers or the time is up. The last screen is given back either way. */
  private async waitFor<T>(probe: (nodes: ScreenNode[]) => T | null): Promise<{ value: T | null; nodes: ScreenNode[] }> {
    const deadline = Date.now() + this.timeoutMs;
    for (;;) {
      const nodes = await this.screen();
      const value = probe(nodes);
      if (value !== null || Date.now() >= deadline) return { value, nodes };
      await sleep(this.pollMs);
    }
  }

  private async pull(area: Box, towards: 'end' | 'start'): Promise<void> {
    const x = Math.round((area.left + area.right) / 2);
    const height = area.bottom - area.top;
    const low = Math.round(area.top + height * 0.8);
    const high = Math.round(area.top + height * 0.25);
    await this.phone.drag({ x, y: towards === 'end' ? low : high }, { x, y: towards === 'end' ? high : low });
  }

  /** Scrolls one way until the probe answers or the screen no longer moves. */
  private async scroll<T>(nodes: ScreenNode[], towards: 'end' | 'start', probe: (nodes: ScreenNode[]) => T | null): Promise<{ value: T | null; nodes: ScreenNode[]; moved: boolean; ended: boolean }> {
    let now = nodes;
    let moved = false;
    for (let i = 0; i < MAX_SCROLLS; i++) {
      const area = canScroll(now);
      if (!area) return { value: null, nodes: now, moved, ended: true };
      await this.pull(area.box, towards);
      await sleep(this.pollMs);
      const next = await this.screen();
      const value = probe(next);
      if (value !== null) return { value, nodes: next, moved: true, ended: false };
      if (fingerprint(next) === fingerprint(now)) return { value: null, nodes: next, moved, ended: true };
      moved = true;
      now = next;
    }
    return { value: null, nodes: now, moved, ended: false };
  }

  /** On the screen, or anywhere it can be scrolled to: down to the end first, then up to the start. */
  private async look<T>(probe: (nodes: ScreenNode[]) => T | null): Promise<{ value: T | null; nodes: ScreenNode[] }> {
    const here = await this.waitFor(probe);
    if (here.value !== null || !canScroll(here.nodes)) return here;
    const down = await this.scroll(here.nodes, 'end', probe);
    if (down.value !== null) return down;
    return await this.scroll(down.nodes, 'start', probe);
  }

  /** Does the touch and waits for the app: it must change, then hold still for one more look. */
  private async watched(before: ScreenNode[], act: () => Promise<boolean>): Promise<boolean> {
    this.before = new Set(before.map(shownText));
    const start = fingerprint(before);
    if (!(await act())) return false;
    const acted = Date.now();
    let last = start;
    let changedAt = 0;
    for (;;) {
      const now = fingerprint(await this.screen());
      if (changedAt === 0) {
        if (now !== start) changedAt = Date.now();
        else if (Date.now() - acted >= this.confirmMs) {
          this.silent = true;
          return true;
        }
      } else if (now === last || Date.now() - changedAt >= SETTLE_CAP_MS) {
        this.silent = false;
        return true;
      }
      last = now;
      await sleep(this.pollMs);
    }
  }

  private confirmed(observation: StepObservation): StepObservation {
    if (!this.silent) return observation;
    return { ...observation, status: 'unconfirmed', note: { code: 'check-unconfirmed', params: observation.note.params } };
  }

  /** "It is not there" is only worth something while the app itself is on the screen: after a crash nothing of it is. */
  private absent(nodes: ScreenNode[], observation: StepObservation): StepObservation {
    if (nodes.some((node) => node.app === this.options.app)) return this.confirmed(observation);
    return { ...observation, status: 'unconfirmed', note: { code: 'app-not-in-front', params: {} } };
  }

  /** Finds a control by its exact name and touches it. When it vanishes between the look and the touch, it is looked for again. */
  private async touch(name: string, find: (nodes: ScreenNode[]) => Match, act: (locator: NativeLocator, node: ScreenNode) => Promise<boolean>, done: Note, missing: string): Promise<StepObservation> {
    let problem: 'missing' | 'disabled' | 'ambiguous' = 'missing';
    const probe = (nodes: ScreenNode[]): ScreenNode | null => {
      const match = find(nodes);
      if ('found' in match) return match.found;
      problem = match.problem;
      return null;
    };
    for (let tries = 0; tries < 3; tries++) {
      const { value: node, nodes } = await this.look(probe);
      if (!node) {
        const code = problem === 'missing' ? missing : problem === 'disabled' ? 'clickable-disabled' : 'name-ambiguous';
        return { status: 'not-found', note: { code, params: { name } } };
      }
      const locator = this.locate(nodes, node);
      if (await this.watched(nodes, () => act(locator, node))) return { status: 'ok', locator, note: done };
    }
    return { status: 'not-found', note: { code: missing, params: { name } } };
  }

  async perform(step: Step): Promise<StepObservation> {
    if (this.foreign || this.cannot(step)) return unsupportedStep(step, this.kind);
    switch (step.kind) {
      case 'open': {
        // An address of a website means nothing to an app: said so, not skipped.
        if (!LINK.test(step.path)) return unsupportedStep(step, this.kind);
        await this.phone.openLink(step.path);
        this.silent = false;
        // The link was handed over; what it opened is for the checks to say.
        await this.waitFor((nodes) => (nodes.some((node) => shownText(node) !== '') ? true : null));
        return { status: 'ok', note: { code: 'opened', params: { path: step.path } } };
      }
      case 'click':
        return await this.touch(step.target.name, (nodes) => findControl(nodes, step.target.name), (locator) => this.phone.tap(locator), { code: 'clicked', params: { name: step.target.name } }, 'clickable-not-found');
      case 'fill': {
        let secret = step.secret !== undefined;
        let locator: NativeLocator | null = null;
        const { value: node, nodes } = await this.look((now) => {
          const match = findField(now, step.target.name);
          return 'found' in match ? match.found : null;
        });
        if (node) {
          secret ||= node.password;
          // Remembered before it is typed: the app may print it back at once.
          if (secret) this.protect([step.value]);
          locator = this.locate(nodes, node);
          if (!(await this.phone.type(locator, step.value, secret))) locator = null;
        }
        if (!locator) return { status: 'not-found', note: { code: 'field-not-found', params: { name: step.target.name } } };
        this.silent = false;
        return { status: 'ok', locator, note: { code: secret ? 'filled-secret' : 'filled', params: secret ? { name: step.target.name } : { name: step.target.name, value: step.value } } };
      }
      case 'expectVisible': {
        const { value } = await this.look((nodes) => findText(nodes, step.text));
        if (!value) return { status: 'check-failed', note: { code: 'text-not-seen', params: { text: step.text } } };
        return this.confirmed({ status: 'ok', locator: { strategy: 'text', text: step.text }, note: { code: 'text-seen', params: { text: step.text } } });
      }
      case 'expectHidden': {
        const seen: StepObservation = { status: 'check-failed', note: { code: 'text-seen-unexpectedly', params: { text: step.text } } };
        const deadline = Date.now() + this.settleMs;
        let nodes: ScreenNode[];
        do {
          nodes = await this.screen();
          if (findText(nodes, step.text)) return seen;
          await sleep(this.pollMs);
        } while (Date.now() < deadline);
        // "Not visible" is only true when it is not further down either.
        if (canScroll(nodes)) {
          const down = await this.scroll(nodes, 'end', (now) => findText(now, step.text));
          if (down.value || (await this.scroll(down.nodes, 'start', (now) => findText(now, step.text))).value) return seen;
        }
        return this.absent(await this.screen(), { status: 'ok', locator: { strategy: 'text', text: step.text }, note: { code: 'text-absent', params: { text: step.text } } });
      }
      case 'expectValue': {
        const expected = describeValue(step.expected);
        let seen: string | null = null;
        const { value: ok, nodes } = await this.look((now) => {
          const row = labelledText(now, step.label);
          if (row) seen = row.text;
          return row && valueMatches(row.text, step.label, step.expected) ? true : null;
        });
        const locator = { strategy: 'labelled-value', label: step.label } as const;
        if (ok) return this.confirmed({ status: 'ok', locator, note: { code: 'value-matched', params: { label: step.label, expected } } });
        if (seen === null) {
          const others = couldBeValue(nodes, step.label, step.expected);
          if (others.length === 0 && nodes.some((node) => shownText(node) !== '')) return { status: 'check-failed', note: { code: 'value-missing', params: { label: step.label, expected } } };
          return { status: 'not-found', note: others.length > 0 ? { code: 'label-unclear', params: { label: step.label, seen: this.hide(others.join(', ')) } } : { code: 'label-not-found', params: { label: step.label } } };
        }
        const actual = tidy(seen).replace(tidy(step.label), '').replace(/^[\s:\uFF1A]+/, '').trim();
        return { status: 'check-failed', locator, note: { code: 'value-mismatch', params: { label: step.label, expected, actual: this.hide(actual) } } };
      }
      case 'observe': {
        await sleep(this.settleMs);
        const observed = [...new Set((await this.screen()).map(shownText).filter((text) => text !== '' && !this.before.has(text)))].slice(0, 5).map((text) => this.hide(text));
        if (observed.length === 0) return { status: 'ok', observed, note: { code: 'observed-nothing', params: {} } };
        return { status: 'ok', observed, note: { code: 'observed', params: { text: observed.join(' | ') } } };
      }
      default:
        return await this.device(step);
    }
  }

  private async device(step: DeviceStep): Promise<StepObservation> {
    switch (step.kind) {
      case 'longPress':
        return await this.touch(step.target.name, (nodes) => findControl(nodes, step.target.name, 'long'), (locator) => this.phone.longPress(locator), { code: 'long-pressed', params: { name: step.target.name } }, 'clickable-not-found');
      case 'swipe':
        return await this.touch(step.target.name, (nodes) => findItem(nodes, step.target.name), (_locator, node) => this.swipe(node, step.direction), { code: 'swiped', params: { name: step.target.name, direction: step.direction } }, 'item-not-found');
      case 'scroll': {
        const nodes = await this.screen();
        // A short screen is at its end already. Said so: the checks after it decide, on what is really there.
        this.silent = false;
        if (!canScroll(nodes)) return { status: 'ok', note: { code: 'nothing-to-scroll', params: {} } };
        const { ended } = await this.scroll(nodes, step.to, () => null);
        // Not reaching the end is the tool's limit, never a finding about the app.
        if (!ended) return { status: 'error', note: { code: 'scroll-too-long', params: { times: String(MAX_SCROLLS) } } };
        return { status: 'ok', note: { code: 'scrolled', params: { to: step.to } } };
      }
      case 'pressKey':
        if (!(await this.watched(await this.screen(), () => this.phone.pressKey(step.key)))) return { status: 'not-found', note: { code: 'key-not-found', params: { key: step.key } } };
        return { status: 'ok', note: { code: 'key-pressed', params: { key: step.key } } };
      case 'rotate': {
        this.held = await this.phone.rotate(step.to);
        if (this.held !== step.to) return { status: 'error', note: { code: 'not-turned', params: { to: step.to } } };
        this.silent = false;
        await this.still();
        return { status: 'ok', note: { code: 'turned', params: { to: step.to } } };
      }
      case 'background': {
        const { left, back } = await this.phone.background(step.seconds);
        if (!left || !back) return { status: 'error', note: { code: 'not-in-background', params: {} } };
        this.silent = false;
        await this.still();
        return { status: 'ok', note: { code: 'was-in-background', params: { seconds: String(step.seconds) } } };
      }
      case 'network': {
        this.online = await this.phone.network(step.online);
        if (this.online !== step.online) return { status: 'error', note: { code: 'network-not-switched', params: { to: step.online ? 'online' : 'offline' } } };
        this.silent = false;
        return { status: 'ok', note: { code: step.online ? 'went-online' : 'went-offline', params: {} } };
      }
      case 'expectKeyboard': {
        const deadline = Date.now() + this.timeoutMs;
        let shown = await this.phone.keyboardShown();
        while (shown !== step.shown && Date.now() < deadline) {
          await sleep(this.pollMs);
          shown = await this.phone.keyboardShown();
        }
        const note: Note = { code: shown ? 'keyboard-shown' : 'keyboard-hidden', params: {} };
        return shown === step.shown ? this.absent(await this.screen(), { status: 'ok', note }) : { status: 'check-failed', note };
      }
      case 'expectOrder': {
        const { value } = await this.look((nodes) => {
          const first = findItem(nodes, step.first);
          const second = findItem(nodes, step.second);
          return 'found' in first && 'found' in second ? { a: first.found.box, b: second.found.box } : null;
        });
        const params = { first: step.first, second: step.second };
        // Without both, once each and in one row, nothing can be said about their order.
        if (!value || value.a.top >= value.b.bottom || value.b.top >= value.a.bottom) return { status: 'not-found', note: { code: 'order-unclear', params } };
        const right = step.direction === 'ltr' ? value.a.right <= value.b.left + this.rounding : value.a.left >= value.b.right - this.rounding;
        const where = { ...params, side: value.a.left < value.b.left ? 'left' : 'right' };
        return right ? this.confirmed({ status: 'ok', note: { code: 'order-right', params: where } }) : { status: 'check-failed', note: { code: 'order-wrong', params: where } };
      }
    }
  }

  /** Waits until two looks in a row show the same screen. */
  private async still(): Promise<void> {
    const deadline = Date.now() + SETTLE_CAP_MS;
    let last = '';
    while (Date.now() < deadline) {
      const now = fingerprint(await this.screen());
      if (now === last) return;
      last = now;
      await sleep(this.pollMs);
    }
  }

  /** The finger starts on the item and goes most of the way across the screen. */
  private async swipe(node: ScreenNode, direction: 'left' | 'right' | 'up' | 'down'): Promise<boolean> {
    let root = node;
    while (root.parent) root = root.parent;
    const { left, right, top, bottom } = root.box;
    const middle = { x: Math.round((node.box.left + node.box.right) / 2), y: Math.round((node.box.top + node.box.bottom) / 2) };
    const across = (part: number): number => Math.round(left + (right - left) * part);
    const along = (part: number): number => Math.round(top + (bottom - top) * part);
    if (direction === 'left') await this.phone.drag({ x: across(0.8), y: middle.y }, { x: across(0.15), y: middle.y });
    else if (direction === 'right') await this.phone.drag({ x: across(0.2), y: middle.y }, { x: across(0.85), y: middle.y });
    else await this.phone.drag(middle, { x: middle.x, y: along(direction === 'up' ? 0.1 : 0.9) });
    return true;
  }

  async capture(): Promise<Evidence> {
    const secrets = [...this.secrets];
    let nodes = await this.screen();
    let picture: string | null = null;
    let safe = true;
    if (this.options.paint) {
      const { paint } = this.options;
      if (secrets.length === 0) {
        const shot = await this.phone.picture();
        const cover = this.inPixels(secretBoxes(nodes, []), nodes, shot);
        if (cover) picture = await paint(shot, cover);
        else safe = false;
      } else {
        // The boxes are only right when the screen held still around the picture, and the keyboard may show what was typed.
        safe = false;
        for (let i = 0; i < 3 && !safe; i++) {
          if (await this.phone.keyboardShown()) break;
          const shot = await this.phone.picture();
          const after = await this.screen();
          const cover = this.inPixels(secretBoxes(nodes, secrets), nodes, shot);
          if (cover && fingerprint(after) === fingerprint(nodes)) {
            picture = await paint(shot, cover);
            safe = true;
          }
          nodes = after;
        }
      }
    }
    const evidence: Evidence = {
      takenAt: Date.now(),
      url: `${this.options.app} (${this.held}, ${this.online ? 'online' : 'offline'})`,
      title: this.options.app,
      visibleText: visibleText(nodes, secrets),
      structure: structureText(nodes, secrets),
    };
    if (picture) evidence.screenshot = picture;
    else if (!safe) evidence.pictureLeftOut = 'secret';
    this.raw.set(evidence, nodes.flatMap((node) => [node.text, node.description, node.hint]).join('\n'));
    return evidence;
  }
}

export class AndroidDriver extends PhoneDriver {
  readonly kind = 'android' as const;
  protected readonly rounding = 0;
  protected read(source: string): ScreenNode[] {
    return parseScreen(source);
  }
  protected locate(nodes: readonly ScreenNode[], node: ScreenNode): NativeLocator {
    return locatorFor(nodes, node);
  }
  protected cannot(): boolean {
    return false;
  }
  /** Android measures the screen in the pixels of the picture. */
  protected inPixels(boxes: readonly Box[]): Box[] {
    return [...boxes];
  }
}

export class IosDriver extends PhoneDriver {
  readonly kind = 'ios' as const;
  /** Places are given in whole points, two or three pixels each. */
  protected readonly rounding = 1;
  protected read(source: string): ScreenNode[] {
    return parseIosScreen(source);
  }
  protected locate(nodes: readonly ScreenNode[], node: ScreenNode): NativeLocator {
    return iosLocator(nodes, node);
  }
  /** An iPhone has no Back button, and Apple's tool offers none. A swipe or a button of the app would be something else. */
  protected cannot(step: Step): boolean {
    return step.kind === 'pressKey' && step.key === 'back';
  }
  /** iOS measures the screen in points, a picture has two or three pixels for each. */
  protected inPixels(boxes: readonly Box[], nodes: readonly ScreenNode[], png: string): Box[] | null {
    return boxesInPixels(boxes, nodes, png);
  }
}
