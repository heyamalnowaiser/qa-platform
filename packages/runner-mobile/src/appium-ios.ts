import { AppiumSession, WebDriverError } from './appium';
import type { Phone } from './driver';
import { fingerprint, shownText } from './screen';
import { keyboardKey, parseIosScreen } from './screen-ios';

export interface AppiumIosOptions {
  /** e.g. "http://127.0.0.1:4723" */
  server: string;
  app: string;
  /** Which simulator, as Apple's tools name it. */
  udid: string;
  /**
   * The simulator uses the network of the Mac it runs on, and Apple gives no switch for the simulator alone. Whoever owns the
   * Mac may hand in a switch for the whole Mac; it answers whether the network is really there. Without it, a network step
   * is reported as not switched.
   */
  network?: (online: boolean) => Promise<boolean>;
  capabilities?: Record<string, unknown>;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
/** Apple's number for an app that is not running. */
const NOT_RUNNING = 1;

/** The tool's words for the moment in which one app takes the place of another. */
const isBetween = (error: unknown): boolean => error instanceof WebDriverError && / is not running/.test(error.message);

export class AppiumIosPhone extends AppiumSession implements Phone {
  private constructor(
    private readonly options: AppiumIosOptions,
    session: string,
  ) {
    super(options.server, session);
  }

  static async connect(options: AppiumIosOptions): Promise<AppiumIosPhone> {
    const session = await AppiumSession.start(options.server, {
      platformName: 'iOS',
      'appium:automationName': 'XCUITest',
      'appium:udid': options.udid,
      'appium:noReset': true,
      // The app is started by the test itself. It is not handed to the tool as "its" app, so after a crash the tool shows
      // what is really on the screen instead of only an error.
      'appium:autoLaunch': false,
      'appium:newCommandTimeout': 300,
      ...options.capabilities,
    });
    const phone = new AppiumIosPhone(options, session);
    // The driver itself watches until the screen stands still, so the tool need not wait as well.
    await phone.call('POST', '/appium/settings', { settings: { waitForIdleTimeout: 0.5, animationCoolOffTimeout: 0 } });
    return phone;
  }

  private state(): Promise<number> {
    return this.mobile<number>('queryAppState', { bundleId: this.options.app });
  }

  async clean(): Promise<void> {
    if (this.options.network && !(await this.network(true))) throw new Error('The network of the Mac did not come back');
    if (await this.onScreen()) await this.rotate('portrait');
    await this.mobile('terminateApp', { bundleId: this.options.app });
    const deadline = Date.now() + 10000;
    while ((await this.state()) > NOT_RUNNING) {
      if (Date.now() > deadline) throw new Error('The app did not close');
      await sleep(100);
    }
    await this.mobile('clearApp', { bundleId: this.options.app });
  }

  /**
   * While one app takes the place of another (a start, a crash) the tool still names the one that is gone, and answers that
   * it "is not running". That is a moment between two screens, not a broken tool, so it is asked again until there is a
   * screen. When there is none for thirty seconds, that is an error: after a crash a slow Mac has needed more than ten,
   * and opening a link is given the same thirty.
   */
  override async source(): Promise<string> {
    const deadline = Date.now() + 30000;
    for (;;) {
      try {
        return await super.source();
      } catch (error) {
        if (!isBetween(error) || Date.now() > deadline) throw error;
        await sleep(150);
      }
    }
  }

  async openLink(link: string): Promise<void> {
    // Given with the app that must open it. A link without one makes iOS ask "Open in ...?" over the app.
    await this.mobile('deepLink', { url: link, bundleId: this.options.app });
    if (!(await this.until(true, 30000))) throw new Error(`The app did not come to the screen within 30 seconds: ${link}`);
    // In front is not yet drawn. The next step must not reach an app that iOS is still opening. An app that stays empty is
    // not an error of the tool: what is missing on it is for the steps to say.
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && !parseIosScreen(await this.source()).some((node) => shownText(node) !== '')) await sleep(100);
  }

  async launch(): Promise<void> {
    await this.mobile('activateApp', { bundleId: this.options.app });
  }

  longPress(locator: Parameters<Phone['longPress']>[0]): Promise<boolean> {
    return this.on(locator, (id) => this.mobile('touchAndHold', { elementId: id, duration: 0.9 }));
  }

  /**
   * An iOS list that is pulled past its end springs back after the finger is lifted. A look in the middle of that would show
   * a screen that seems to have moved, so the drag is only over when two looks in a row are the same.
   */
  override async drag(from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
    await super.drag(from, to);
    const deadline = Date.now() + 5000;
    let last = '';
    while (Date.now() < deadline) {
      const now = fingerprint(parseIosScreen(await this.source()));
      if (now === last) return;
      last = now;
      await sleep(100);
    }
  }

  /** Presses the real key on the keyboard, as a finger would. */
  async pressKey(key: 'search' | 'done' | 'back'): Promise<boolean> {
    const at = key === 'back' ? null : keyboardKey(await this.source(), key);
    return at !== null && (await this.tap(at));
  }

  /**
   * Is the app the one in front? Only its name is asked for, not its screen: reading the screen of an app that is just leaving
   * can hang for a minute. The state that Apple reports for an app is not used either, it can be seconds old: it once
   * still said "in front" three seconds after the app had left, as the app's own log showed.
   */
  private async onScreen(): Promise<boolean> {
    try {
      return (await this.mobile<{ bundleId?: string }>('activeAppInfo', {})).bundleId === this.options.app;
    } catch (error) {
      if (isBetween(error)) return false;
      throw error;
    }
  }

  private async until(there: boolean, ms: number): Promise<boolean> {
    const deadline = Date.now() + ms;
    while ((await this.onScreen()) !== there) {
      if (Date.now() > deadline) return false;
      await sleep(150);
    }
    return true;
  }

  async background(seconds: number): Promise<{ left: boolean; back: boolean }> {
    await this.mobile('pressButton', { name: 'home' });
    const left = await this.until(false, 5000);
    await sleep(seconds * 1000);
    await this.mobile('activateApp', { bundleId: this.options.app });
    return { left, back: await this.until(true, 5000) };
  }

  async network(online: boolean): Promise<boolean> {
    return this.options.network ? await this.options.network(online) : !online;
  }
}
