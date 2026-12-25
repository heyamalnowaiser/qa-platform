// Runs the suite on the Android emulator that is already up, and keeps the evidence in ./out.
// Usage: node dist/run.mjs [ar|en]      (see .github/workflows/android.yml)
import { execFileSync } from 'node:child_process';
import { generateAndroid } from '@qa/codegen';
import { AndroidDriver, AppiumPhone } from '@qa/runner-mobile';
import { runSuite } from '../../mobile/bench';
import { APP_ID } from '../../mobile/suite';

const APP = { id: APP_ID, activity: '.MainActivity' };
const adb = (...args: string[]): string => execFileSync('adb', args, { encoding: 'utf8', timeout: 60000, maxBuffer: 64 * 1024 * 1024 });

await runSuite<AppiumPhone>({
  phone: 'android',
  prepare: () => {
    // Room enough for the whole of a long test.
    adb('logcat', '-G', '8M');
    // No "keeps stopping" window of the system over the app under test: a crash is read from the screen itself.
    adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1');
    return Promise.resolve();
  },
  connect: (server) => AppiumPhone.connect({ server, app: APP.id, activity: APP.activity }),
  driver: (phone, paint) => new AndroidDriver(phone, { app: APP.id, paint }),
  breakTool: () => {
    adb('shell', 'am', 'force-stop', 'io.appium.uiautomator2.server.test');
    adb('shell', 'am', 'force-stop', 'io.appium.uiautomator2.server');
  },
  startVideo: (phone) => phone.startVideo(),
  stopVideo: async (phone) => {
    const film = await phone.stopVideo();
    return film ? Buffer.from(film, 'base64') : null;
  },
  startLog: () => void adb('logcat', '-c'),
  appLog: () => Promise.resolve(adb('logcat', '-d', '-v', 'time', '-s', 'Rihla:*')),
  phoneLog: () => adb('logcat', '-d', '-v', 'time', '-b', 'main,system,events,crash'),
  device: async (phone) => {
    const device = await phone.mobile<Record<string, unknown>>('deviceInfo');
    return { api: String(device['apiVersion'] ?? ''), android: String(device['platformVersion'] ?? ''), model: String(device['model'] ?? ''), screen: String(device['realDisplaySize'] ?? '') };
  },
  generate: (test, run) => generateAndroid(test, run, APP),
});
