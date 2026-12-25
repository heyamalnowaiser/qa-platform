import type { Phone } from './driver';
import type { NativeLocator } from './screen';

/** A small client for the parts of the W3C WebDriver protocol and of Appium that are needed here. No dependency. AppiumSession is what both phones share. */

export interface AppiumOptions {
  /** e.g. "http://127.0.0.1:4723" */
  server: string;
  app: string;
  activity: string;
  capabilities?: Record<string, unknown>;
}

const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';
/** Longer than Android's own second after wiping an app (seen at 1.04 s). */
export const WIPE_MS = 1500;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
/** The item was there a moment ago and is not any more. Everything else that goes wrong is a broken tool. */
const GONE = ['no such element', 'stale element reference'];

export class WebDriverError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(`${code}: ${message}`);
  }
}

/** What Android and iOS do in exactly the same way through Appium. */
export abstract class AppiumSession {
  protected constructor(
    private readonly server: string,
    private readonly session: string,
  ) {}

  protected static async start(server: string, capabilities: Record<string, unknown>): Promise<string> {
    return (await send<{ sessionId: string }>(server, 'POST', '/session', { capabilities: { alwaysMatch: capabilities, firstMatch: [{}] } }, 240000)).sessionId;
  }

  async close(): Promise<void> {
    await this.call('DELETE', '');
  }

  protected call<T>(method: string, path: string, body?: unknown, sensitive = false): Promise<T> {
    return send<T>(this.server, method, `/session/${this.session}${path}`, body, 60000, sensitive);
  }

  mobile<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    return this.call<T>('POST', '/execute/sync', { script: `mobile: ${name}`, args: [args] });
  }

  source(): Promise<string> {
    return this.call<string>('GET', '/source');
  }

  /** Finds the item and does something with it. False when it was gone before anything was done. */
  protected async on(locator: NativeLocator, act: (element: string) => Promise<unknown>): Promise<boolean> {
    try {
      const found = await this.call<Record<string, string>>('POST', '/element', { using: locator.using, value: locator.value });
      await act(found[ELEMENT] ?? '');
      return true;
    } catch (error) {
      if (error instanceof WebDriverError && GONE.includes(error.code)) return false;
      throw error;
    }
  }

  tap(locator: NativeLocator): Promise<boolean> {
    return this.on(locator, (id) => this.call('POST', `/element/${id}/click`, {}));
  }

  type(locator: NativeLocator, value: string, secret: boolean): Promise<boolean> {
    return this.on(locator, async (id) => {
      // A person taps the field first; that also brings up the keyboard.
      await this.call('POST', `/element/${id}/click`, {});
      await this.call('POST', `/element/${id}/clear`, {});
      await this.call('POST', `/element/${id}/value`, { text: value }, secret);
    });
  }

  async drag(from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
    const actions = [
      { type: 'pointerMove', duration: 0, x: from.x, y: from.y },
      { type: 'pointerDown', button: 0 },
      { type: 'pointerMove', duration: 400, x: to.x, y: to.y },
      // Held for a moment, so the list does not keep flying after the finger is lifted.
      { type: 'pause', duration: 200 },
      { type: 'pointerUp', button: 0 },
    ];
    await this.call('POST', '/actions', { actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions }] });
  }

  async rotate(to: 'landscape' | 'portrait'): Promise<'landscape' | 'portrait'> {
    await this.call('POST', '/orientation', { orientation: to.toUpperCase() });
    return (await this.call<string>('GET', '/orientation')).toLowerCase() === 'landscape' ? 'landscape' : 'portrait';
  }

  keyboardShown(): Promise<boolean> {
    return this.mobile<boolean>('isKeyboardShown');
  }

  picture(): Promise<string> {
    return this.call<string>('GET', '/screenshot');
  }
}

export class AppiumPhone extends AppiumSession implements Phone {
  private constructor(
    private readonly options: AppiumOptions,
    session: string,
  ) {
    super(options.server, session);
  }

  static async connect(options: AppiumOptions): Promise<AppiumPhone> {
    const always = {
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      'appium:appPackage': options.app,
      'appium:appActivity': options.activity,
      'appium:noReset': true,
      'appium:autoLaunch': false,
      'appium:newCommandTimeout': 300,
      'appium:uiautomator2ServerInstallTimeout': 120000,
      'appium:uiautomator2ServerLaunchTimeout': 90000,
      'appium:adbExecTimeout': 60000,
      ...options.capabilities,
    };
    const phone = new AppiumPhone(options, await AppiumSession.start(options.server, always));
    // Reading the screen waits for the app to be idle; half a second is enough here, because the driver itself watches for stillness.
    await phone.call('POST', '/appium/settings', { settings: { waitForIdleTimeout: 500 } });
    return phone;
  }

  async clean(): Promise<void> {
    await this.network(true);
    await this.mobile('terminateApp', { appId: this.options.app });
    await this.mobile('clearApp', { appId: this.options.app });
    await this.rotate('portrait');
    // When the old window is still closing while the app is wiped, Android gives it one second and then kills whatever carries the
    // app's name. An app started before that second is over is killed with it, so the start waits until it has passed.
    await sleep(WIPE_MS);
  }

  async openLink(link: string): Promise<void> {
    // Android can wait for the launch itself, but it never answers when the start is lost. So we look for the app, with a time limit.
    await this.mobile('deepLink', { url: link, package: this.options.app, waitForLaunch: false });
    const deadline = Date.now() + 30000;
    while (!(await this.onScreen())) {
      if (Date.now() > deadline) throw new Error(`The app did not come to the screen within 30 seconds: ${link}`);
      await sleep(150);
    }
  }

  private async onScreen(): Promise<boolean> {
    try {
      return (await this.source()).includes(`package="${this.options.app}"`);
    } catch (error) {
      // Between two apps there is a moment with no window at all.
      if (error instanceof WebDriverError && /root AccessibilityNodeInfo/.test(error.message)) return false;
      throw error;
    }
  }

  async launch(): Promise<void> {
    await this.mobile('activateApp', { appId: this.options.app });
  }

  longPress(locator: NativeLocator): Promise<boolean> {
    return this.on(locator, (id) => this.mobile('longClickGesture', { elementId: id, duration: 900 }));
  }

  async pressKey(key: 'search' | 'done' | 'back'): Promise<boolean> {
    if (key === 'back') await this.mobile('pressKey', { keycode: 4 });
    else await this.mobile('performEditorAction', { action: key });
    return true;
  }

  private async inFront(): Promise<boolean> {
    // 4: the app is running in the foreground.
    return (await this.mobile<number>('queryAppState', { appId: this.options.app })) === 4;
  }

  async background(seconds: number): Promise<{ left: boolean; back: boolean }> {
    await this.mobile('pressKey', { keycode: 3 });
    await sleep(seconds * 1000);
    const left = !(await this.inFront());
    await this.mobile('activateApp', { appId: this.options.app });
    let back = await this.inFront();
    for (let i = 0; i < 20 && !back; i++) {
      await sleep(250);
      back = await this.inFront();
    }
    return { left, back };
  }

  /** Is the phone really connected, not only switched on? */
  private async connected(): Promise<boolean> {
    const { networks } = await this.mobile<{ networks?: Array<{ isConnected?: boolean; state?: string }> }>('deviceInfo');
    return (networks ?? []).some((one) => one.isConnected === true || one.state === 'CONNECTED');
  }

  async network(online: boolean): Promise<boolean> {
    if ((await this.connected()) === online) return online;
    await this.mobile('setConnectivity', { wifi: online, data: online });
    const deadline = Date.now() + 40000;
    while ((await this.connected()) !== online) {
      if (Date.now() > deadline) return !online;
      await sleep(300);
    }
    return online;
  }

  async startVideo(): Promise<void> {
    await this.call('POST', '/appium/start_recording_screen', { options: { videoSize: '360x800', bitRate: 200000, timeLimit: 170, forceRestart: true } });
  }

  stopVideo(): Promise<string> {
    return this.call<string>('POST', '/appium/stop_recording_screen', { options: {} });
  }
}

async function send<T>(server: string, method: string, path: string, body: unknown, timeoutMs: number, sensitive = false): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8' };
  // Appium then leaves the request out of its log.
  if (sensitive) headers['x-appium-is-sensitive'] = 'true';
  const init: RequestInit = { method, headers, signal: AbortSignal.timeout(timeoutMs) };
  if (body !== undefined) init.body = JSON.stringify(body);
  // When the tool does not answer, the evidence must say which request it was. The value of a typed text is never named.
  const asked = `${method} ${path.replace(/^\/session\/[^/]+/, '')} ${typeof body === 'object' && body !== null && 'script' in body ? String(body.script) : ''}`.trim();
  const response = await fetch(`${server}${path}`, init).catch((error: unknown) => {
    throw new Error(`${asked}: ${error instanceof Error ? error.message : String(error)}`);
  });
  const answer = (await response.json()) as { value: T & { error?: string; message?: string } };
  if (!response.ok) throw new WebDriverError(answer.value?.error ?? String(response.status), (answer.value?.message ?? '').split('\n')[0] ?? '');
  return answer.value;
}
