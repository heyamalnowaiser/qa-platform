import type { Phone } from './driver';
import type { NativeLocator } from './screen';

/** A pretend phone for tests: the "app" is a function that draws items, and touches are told to it. */
export interface Item {
  type?: string;
  text?: string;
  says?: string;
  hint?: string;
  tap?: boolean;
  long?: boolean;
  scroll?: boolean;
  off?: boolean;
  password?: boolean;
  box?: [number, number, number, number];
  items?: Item[];
}

const xml = (text: string): string => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function draw(items: Item[], app = 'demo.app'): string {
  let row = 0;
  const one = (item: Item): string => {
    row += 1;
    const type = item.type ?? (item.tap ? 'android.widget.Button' : 'android.widget.TextView');
    const [l, t, r, b] = item.box ?? [0, row * 10, 1000, row * 10 + 10];
    return `<${type} package="${app}" class="${type}" text="${xml(item.text ?? '')}" content-desc="${xml(item.says ?? '')}" hint="${xml(item.hint ?? '')}" clickable="${item.tap ?? false}" long-clickable="${item.long ?? false}" scrollable="${item.scroll ?? false}" enabled="${!item.off}" password="${item.password ?? false}" bounds="[${l},${t}][${r},${b}]">${(item.items ?? []).map(one).join('')}</${type}>`;
  };
  return `<?xml version='1.0' ?><hierarchy rotation="0">${one({ type: 'android.widget.FrameLayout', box: [0, 0, 1000, 2000], items })}</hierarchy>`;
}

export class FakePhone implements Phone {
  readonly did: string[] = [];
  screen: () => Item[] = () => [];
  onTouch: (what: string) => void = () => undefined;
  keyboard = false;
  broken = false;
  turned: 'landscape' | 'portrait' | null = null;
  switches = true;
  lacksKey = false;
  leaves = true;
  /** The app whose screen is shown. */
  front = 'demo.app';

  private act(what: string): Promise<boolean> {
    if (this.broken) return Promise.reject(new Error('the phone does not answer'));
    this.did.push(what);
    this.onTouch(what);
    return Promise.resolve(true);
  }
  async clean(): Promise<void> {
    await this.act('clean');
  }
  async openLink(link: string): Promise<void> {
    await this.act(`open ${link}`);
  }
  async launch(): Promise<void> {
    await this.act('launch');
  }
  source(): Promise<string> {
    return this.broken ? Promise.reject(new Error('the phone does not answer')) : Promise.resolve(draw(this.screen(), this.front));
  }
  tap(locator: NativeLocator): Promise<boolean> {
    return this.act(`tap ${locator.value}`);
  }
  longPress(locator: NativeLocator): Promise<boolean> {
    return this.act(`long ${locator.value}`);
  }
  type(locator: NativeLocator, value: string, secret: boolean): Promise<boolean> {
    return this.act(`type ${value} in ${locator.value}${secret ? ' as a secret' : ''}`);
  }
  async drag(from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
    await this.act(`drag ${from.x},${from.y} ${to.x},${to.y}`);
  }
  async pressKey(key: string): Promise<boolean> {
    if (this.lacksKey) return false;
    return await this.act(`key ${key}`);
  }
  async rotate(to: 'landscape' | 'portrait'): Promise<'landscape' | 'portrait'> {
    await this.act(`rotate ${to}`);
    return this.turned ?? to;
  }
  async background(): Promise<{ left: boolean; back: boolean }> {
    await this.act('background');
    return { left: this.leaves, back: true };
  }
  async network(online: boolean): Promise<boolean> {
    await this.act(`network ${online}`);
    return this.switches ? online : !online;
  }
  keyboardShown(): Promise<boolean> {
    return Promise.resolve(this.keyboard);
  }
  picture(): Promise<string> {
    return Promise.resolve('cGljdHVyZQ==');
  }
}
