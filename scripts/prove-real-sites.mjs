// The real-site proof: drives the local app's own interface, as a person would, against
// public websites. Whatever happens is written to apps/web/public/quality/real-sites.json,
// failures included.
//
// Part 1, three public sites, reading only: explore, run and accept a suggested scenario,
// build one test without typing whose check did NOT already hold before the press, run it,
// save it, replay it from the library. Nothing is approved on these sites.
//
// Part 2, one practice login page (the-internet.herokuapp.com/login), in Arabic and in
// English: a login test is built in the builder alone with a made-up user name and a
// made-up wrong password. The run stops and waits; the script then presses the on-screen
// approval for that one Login step, which the owner allowed for this practice site only.
// It also runs the same test with a wrong expected text (it must fail), saves, replays,
// and looks for the password everywhere it must not be.
//
// It needs the internet and visits other people's sites, so it is run by hand
// (`node scripts/prove-real-sites.mjs`), never by the automatic checks.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '..');
const SERVER = join(ROOT, 'apps/local/dist/server.mjs');
const RESULTS = join(ROOT, 'e2e/.results');
const SHOTS = join(RESULTS, 'proof-shots');
const OUT = join(ROOT, 'apps/web/public/quality/real-sites.json');
const SITES = [
  { address: 'ar.wikipedia.org', ui: 'ar', note: 'Arabic' },
  { address: 'books.toscrape.com', ui: 'en', note: 'A shop made for practice' },
  { address: 'the-internet.herokuapp.com', ui: 'en', note: 'A site made for test practice' },
];
const LOGIN = { address: 'the-internet.herokuapp.com/login', user: 'made-up-user-7391', expected: 'Your username is invalid!', wrongExpected: 'You logged into a secure area!' };
const WAIT = 180_000;
const only = process.argv[2] ?? 'all';

if (!existsSync(SERVER)) {
  console.error('Build the local app first: npm run build:local');
  process.exit(1);
}
rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });

/** One local app with its own data folder, so each part of the proof starts from nothing. */
async function startApp(name, port) {
  const home = join(RESULTS, name);
  rmSync(home, { recursive: true, force: true });
  mkdirSync(home, { recursive: true });
  // The server's own output goes to server.log in its data folder, exactly as the desktop icon starts it.
  const log = openSync(join(home, 'server.log'), 'a');
  const server = spawn(process.execPath, [SERVER], { env: { ...process.env, QA_LOCAL_HOME: home, QA_PORT: String(port) }, stdio: ['ignore', log, log] });
  const base = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    const up = await fetch(`${base}api/ping`).then((reply) => reply.ok, () => false);
    if (up) break;
    await new Promise((done) => setTimeout(done, 200));
  }
  return { home, base, stop: () => server.kill() };
}

const browser = await chromium.launch();

/** Runs one phase and records how it went; a failure is written down, and the next phase is still tried. */
async function phase(record, name, work) {
  const started = Date.now();
  try {
    record[name] = { ok: true, ...(await work()), ms: Date.now() - started };
  } catch (error) {
    record[name] = { ok: false, problem: String(error instanceof Error ? error.message : error).split('\n')[0].slice(0, 300), ms: Date.now() - started };
  }
}

/** The verdict card number `count` (0 first): its result, its reason, and how many of its checks are marked weak. */
const verdictOf = async (page, count) => {
  const all = page.getByTestId('verdict');
  await all.nth(count).waitFor({ timeout: WAIT });
  const last = all.nth(count);
  return { result: await last.getAttribute('data-result'), reason: await last.getAttribute('data-reason'), weakChecks: await last.getByTestId('weak-check').count() };
};

async function openApp(base, ui) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((value) => {
    if (window.top === window) window.localStorage.setItem('qa-platform:locale', value);
  }, ui);
  const page = await context.newPage();
  const errors = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text().slice(0, 200)));
  page.on('pageerror', (error) => errors.push(String(error).slice(0, 200)));
  await page.goto(base);
  return { context, page, errors };
}

const siteState = (page) =>
  page.evaluate(async () => {
    const token = document.querySelector('meta[name="qa-local"]').content;
    const { projects } = await (await fetch('/api/projects', { headers: { 'X-QA-Token': token } })).json();
    const project = projects.at(-1);
    const data = await (await fetch(`/api/projects/${project.id}`, { headers: { 'X-QA-Token': token } })).json();
    const surveys = data.site ? data.site.map.states.map((entry) => entry.survey) : [];
    const count = (pick) => new Set(surveys.flatMap(pick)).size;
    return {
      state: {
        writes: project.writes,
        siteLanguage: data.site?.map.locale ?? null,
        stop: data.site?.stop ?? null,
        pages: data.site ? data.site.profile.pages.map((entry) => entry.names.en[0]).slice(0, 12) : [],
        buttons: count((survey) => survey.buttons),
        links: count((survey) => survey.links),
        fields: count((survey) => survey.fields.map((field) => field.name)),
        // One finding per cause; `findingsBeforeGrouping` is how many times those causes were seen in all.
        findings: data.site ? data.site.findings.length : 0,
        findingsBeforeGrouping: data.site?.rawFindings ?? null,
        findingsWithEvidence: data.site ? data.site.findings.filter((finding) => finding.evidence.length > 0).length : 0,
        skipped: data.site?.skipped ?? null,
      },
      findings: data.site ? data.site.findings : [],
    };
  });

/* ---------- Part 1: three public sites, reading only ---------- */
async function proveSites() {
  const app = await startApp('proof-home', 4878);
  const results = [];
  for (const site of SITES) {
    const record = { site: site.address, note: site.note, interface: site.ui };
    const { context, page, errors } = await openApp(app.base, site.ui);
    const slug = site.address.replace(/[^a-z0-9]+/gi, '-');
    let verdicts = 0;

    await phase(record, 'explore', async () => {
      await page.getByTestId('site-address').fill(site.address);
      await page.getByTestId('site-explore').click();
      const done = page.getByTestId('site-done');
      await done.waitFor({ timeout: WAIT });
      const { state, findings } = await siteState(page);
      // Every finding in full, for a person to review one by one. Kept out of git with the pictures.
      writeFileSync(join(SHOTS, `${slug}-findings.json`), JSON.stringify(findings, null, 1), 'utf8');
      await page.screenshot({ path: join(SHOTS, `${slug}-1-explored.png`) });
      if (state.pages.length === 0) throw new Error(`No page was read (stop: ${state.stop ?? 'unknown'}): ${(await done.innerText()).slice(0, 160)}`);
      return state;
    });

    await phase(record, 'scenario', async () => {
      const suggested = await page.getByTestId('scenario-run').count();
      if (suggested === 0) throw new Error('No runnable scenario was suggested');
      const sentence = await page.locator('.scenario').filter({ has: page.getByTestId('scenario-run') }).first().locator('.scenario-text').innerText().catch(() => '');
      await page.getByTestId('scenario-run').first().click();
      const verdict = await verdictOf(page, verdicts++);
      await page.getByRole('tab').first().click();
      await page.getByTestId('scenario-accept').first().click();
      return { suggested, sentence: sentence.slice(0, 200), ...verdict, accepted: true };
    });

    await phase(record, 'built', async () => {
      await page.getByTestId('mode-pick').click();
      const builder = page.getByTestId('builder');
      const target = page.getByTestId('builder-target');
      // A press that leads to another page, then a check for a text that page shows and the page before did not.
      // The builder says which texts were already there; the engine has the last word when the test runs.
      const tries = [];
      await page.getByTestId('builder-kind').selectOption('click');
      const candidates = await target.locator('optgroup[data-group="near"] option').evaluateAll((options) => options.map((option) => option.value));
      let final = null;
      for (const name of candidates.slice(0, 25)) {
        if (tries.length >= 4) break;
        if (await page.getByTestId('builder-clear').isVisible()) await page.getByTestId('builder-clear').click();
        const start = await builder.getAttribute('data-page');
        await page.getByTestId('builder-kind').selectOption('click');
        await target.selectOption(name);
        await page.getByTestId('builder-add').click();
        if ((await builder.getAttribute('data-page')) === start) continue;
        await page.getByTestId('builder-kind').selectOption('see');
        // Only texts of the page the press leads to, and of those only the ones that were not there before the press.
        const fresh = await target.locator('optgroup[data-group="near"] option:not([data-weak])').evaluateAll((options) => options.map((option) => option.value));
        if (fresh.length === 0) continue;
        await target.selectOption(fresh[0]);
        await page.getByTestId('builder-add').click();
        const steps = await page.getByTestId('builder-steps').locator('li > span:first-child').allInnerTexts();
        const markedWeakInBuilder = await page.getByTestId('builder-weak').count();
        await page.getByTestId('builder-run').click();
        const verdict = await verdictOf(page, verdicts++);
        final = { steps, markedWeakInBuilder, ...verdict };
        const attempt = { steps, result: verdict.result, reason: verdict.reason, weakChecks: verdict.weakChecks };
        tries.push(attempt);
        // Proof needs a pass whose check did not hold before the press. Anything else: try the next link, and say so.
        if (verdict.result !== 'passed' || verdict.weakChecks !== 0) continue;
        // Run it once more before keeping it, as a careful tester would: a page that changes by itself is not proof.
        await page.getByTestId('builder-run').click();
        const again = await verdictOf(page, verdicts++);
        attempt.secondRun = again.result;
        final.secondRun = again.result;
        if (again.result === 'passed') break;
      }
      if (!final) throw new Error('No link was found that leads to a page showing a text the page before did not show');
      await page.screenshot({ path: join(SHOTS, `${slug}-2-built-run.png`) });
      await page.getByRole('tab').nth(1).click();
      await page.locator('.timeline .cite').last().click();
      const picture = await page.getByTestId('evidence-shot').isVisible().catch(() => false);
      return { ...final, typed: 0, tries, evidencePicture: picture };
    });

    await phase(record, 'saved', async () => {
      const save = page.getByTestId('save-test').last();
      if (await save.isVisible().catch(() => false)) await save.click();
      await page.goto(`${app.base}#/library`);
      const kept = await page.getByTestId('library-run').count();
      if (kept === 0) throw new Error('Nothing was kept in the library');
      return { testsInLibrary: kept };
    });

    await phase(record, 'replayed', async () => {
      await page.reload();
      await page.goto(`${app.base}#/library`);
      await page.getByTestId('library-run').last().click();
      return verdictOf(page, 0);
    });

    record.interfaceErrors = errors;
    results.push(record);
    console.log(JSON.stringify(record));
    await context.close();
  }
  app.stop();
  return results;
}

/* ---------- Part 2: a login test on the practice login page ---------- */

/** Every file under a folder, read as text: where a leaked value would be. */
function filesUnder(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [{ path, text: readFileSync(path, 'latin1') }];
  });
}

/** Everything a person can read on the page right now, except what is inside a password box. */
const onScreen = (page) => page.evaluate(() => `${document.body.innerText}\n${[...document.querySelectorAll('input:not([type="password"]), textarea')].map((box) => box.value).join('\n')}`);

async function proveLogin(ui, port) {
  const app = await startApp(`proof-login-${ui}`, port);
  // Made up for this run. It is typed into a public practice page and must appear nowhere else.
  const password = `Wrong-Pass-${ui}-${Math.floor(Math.random() * 90000) + 10000}`;
  const record = { site: LOGIN.address, interface: ui, madeUpValuesOnly: true };
  const { context, page, errors } = await openApp(app.base, ui);
  const seen = [];
  const look = async () => seen.push((await onScreen(page)).includes(password));
  let verdicts = 0;
  let loginPresses = 0;

  /** Waits for the next verdict. When the run is waiting for approval, records the wait, presses the on-screen approval, and returns both. */
  const runWithApproval = async (shot) => {
    const first = await verdictOf(page, verdicts++);
    const approvalShown = await page.getByTestId('approval').isVisible().catch(() => false);
    if (shot) await page.screenshot({ path: join(SHOTS, `login-${ui}-${shot}-1-waiting.png`) });
    await look();
    if (first.reason !== 'needs-approval') return { hold: { ...first, approvalShown }, after: null };
    const heldStep = await page.getByTestId('approval').locator('p').first().innerText();
    await page.getByTestId('approve-step').click();
    loginPresses++;
    const after = await verdictOf(page, verdicts++);
    if (shot) await page.screenshot({ path: join(SHOTS, `login-${ui}-${shot}-2-after.png`) });
    await look();
    return { hold: { ...first, approvalShown, heldStep: heldStep.slice(0, 160) }, after };
  };

  await phase(record, 'explore', async () => {
    await page.getByTestId('site-address').fill(LOGIN.address);
    await page.getByTestId('site-explore').click();
    await page.getByTestId('site-done').waitFor({ timeout: WAIT });
    return (await siteState(page)).state;
  });

  await phase(record, 'built', async () => {
    await page.getByTestId('site-build').click();
    const kind = page.getByTestId('builder-kind');
    const target = page.getByTestId('builder-target');
    const own = page.getByTestId('builder-own');
    await kind.selectOption('fill');
    await target.selectOption('Username');
    await own.fill(LOGIN.user);
    await page.getByTestId('builder-add').click();
    await target.selectOption('Password');
    const dots = (await own.getAttribute('type')) === 'password';
    await own.fill(password);
    await page.getByTestId('builder-add').click();
    const neverSaved = (await page.getByTestId('builder-secret').getAttribute('data-secret')) === 'ask';
    await kind.selectOption('click');
    await target.selectOption('Login');
    await page.getByTestId('builder-add').click();
    await kind.selectOption('see');
    await page.getByTestId('builder-text').fill(LOGIN.expected);
    await page.getByTestId('builder-add').click();
    const steps = await page.getByTestId('builder-steps').locator('li > span:first-child').allInnerTexts();
    await look();
    return { steps, passwordBoxShowsDots: dots, passwordMarkedNeverSaved: neverSaved, expectedTextTyped: LOGIN.expected, markedWeakInBuilder: await page.getByTestId('builder-weak').count() };
  });

  await phase(record, 'run', async () => {
    await page.getByTestId('builder-run').click();
    const { hold, after } = await runWithApproval('right-text');
    if (!after) throw new Error(`The run did not wait for approval: ${hold.result} (${hold.reason})`);
    return { waitedForApproval: hold, afterApproval: after };
  });

  await phase(record, 'code', async () => {
    await page.getByRole('tab').nth(2).click();
    const code = await onScreen(page);
    await look();
    return { readsPasswordFromEnvironment: code.includes('process.env.QA_SECRET_'), holdsPassword: code.includes(password) };
  });

  await phase(record, 'saved', async () => {
    await page.getByTestId('save-test').last().click();
    await page.getByTestId('saved').last().waitFor({ timeout: 20_000 });
    return {};
  });

  await phase(record, 'wrongExpectedText', async () => {
    await page.getByTestId('builder-remove').last().click();
    await page.getByTestId('builder-kind').selectOption('see');
    await page.getByTestId('builder-text').fill(LOGIN.wrongExpected);
    await page.getByTestId('builder-add').click();
    await page.getByTestId('builder-run').click();
    const { hold, after } = await runWithApproval('wrong-text');
    const final = after ?? hold;
    return { expectedTextTyped: LOGIN.wrongExpected, waitedForApproval: after !== null, ...final };
  });

  await phase(record, 'replayed', async () => {
    await page.reload();
    await page.goto(`${app.base}#/library`);
    verdicts = 0;
    await page.getByTestId('library-run').first().click();
    await page.getByTestId('secret-ask').waitFor({ timeout: WAIT });
    const ranBeforeAsking = (await page.getByTestId('verdict').count()) > 0;
    await page.screenshot({ path: join(SHOTS, `login-${ui}-replay-0-asks.png`) });
    await page.getByTestId('secret-input').fill(password);
    await page.getByTestId('secret-run').click();
    const { hold, after } = await runWithApproval('replay');
    const final = after ?? hold;
    return { askedForPasswordAgain: true, ranBeforeAsking, waitedForApprovalAgain: after !== null, ...final };
  });

  // Where the password must not be. The made-up user name is looked for too: finding it shows the search really reads these files.
  const files = filesUnder(app.home);
  const log = files.find((file) => file.path.endsWith('server.log'));
  const pictures = [];
  for (const file of files.filter((entry) => entry.path.endsWith('.json'))) {
    for (const match of file.text.matchAll(/data:image\/jpeg;base64,([A-Za-z0-9+/=]+)/g)) pictures.push(Buffer.from(match[1], 'base64'));
  }
  // The pictures are written out so a person can look at them: a text search cannot read pixels.
  pictures.forEach((picture, index) => writeFileSync(join(SHOTS, `login-${ui}-evidence-${String(index + 1).padStart(2, '0')}.jpg`), picture));
  record.password = {
    filesRead: files.length,
    inProjectFolder: files.some((file) => file.text.includes(password)),
    inServerLog: log ? log.text.includes(password) : null,
    serverLogExists: !!log,
    onScreenAtAnyPoint: seen.includes(true),
    screenLooks: seen.length,
    evidencePictures: pictures.length,
    searchFindsTheUserName: files.some((file) => file.text.includes(LOGIN.user)),
  };
  record.loginPressesApproved = loginPresses;
  record.interfaceErrors = errors;
  console.log(JSON.stringify(record));
  await context.close();
  app.stop();
  return record;
}

const before = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
// Each part can be run on its own (`sites` or `login`); the other part keeps its last result and its own date.
const now = () => new Date().toISOString();
const sites = only === 'login' ? (before.sites ?? []) : await proveSites();
const sitesRunAt = only === 'login' ? (before.sitesRunAt ?? before.generatedAt) : now();
const login = only === 'sites' ? (before.login ?? []) : [await proveLogin('ar', 4879), await proveLogin('en', 4880)];
const loginRunAt = only === 'sites' ? (before.loginRunAt ?? before.generatedAt) : now();
await browser.close();
// `sitesReadOnly`: nothing was approved on the three sites. The login part approves one press on one practice page; each row says how often.
writeFileSync(OUT, `${JSON.stringify({ generatedAt: sitesRunAt, sitesRunAt, loginRunAt, sitesReadOnly: true, sites, login }, null, 1)}\n`, 'utf8');
console.log(`Written: ${OUT}`);
