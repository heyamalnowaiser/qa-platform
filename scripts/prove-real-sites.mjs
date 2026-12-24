// The real-site proof: drives the local app's own interface, as a person would, against
// public websites. For each site: explore (reading only), run and accept a suggested
// scenario, build one test without typing, run it, save it, replay it from the library.
// Whatever happens is written to apps/web/public/quality/real-sites.json, failures included.
//
// It needs the internet and visits other people's sites, so it is run by hand
// (`node scripts/prove-real-sites.mjs`), never by the automatic checks. It only reads:
// the sites keep their default "ask before changing data" setting and nothing is approved.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '..');
const SERVER = join(ROOT, 'apps/local/dist/server.mjs');
const HOME = join(ROOT, 'e2e/.results/proof-home');
const SHOTS = join(ROOT, 'e2e/.results/proof-shots');
const OUT = join(ROOT, 'apps/web/public/quality/real-sites.json');
const PORT = 4878;
const BASE = `http://127.0.0.1:${PORT}/`;
const SITES = [
  { address: 'ar.wikipedia.org', ui: 'ar', note: 'Arabic' },
  { address: 'books.toscrape.com', ui: 'en', note: 'A shop made for practice' },
  { address: 'the-internet.herokuapp.com', ui: 'en', note: 'A site made for test practice' },
];
const WAIT = 180_000;

if (!existsSync(SERVER)) {
  console.error('Build the local app first: npm run build:local');
  process.exit(1);
}
rmSync(HOME, { recursive: true, force: true });
rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });
const server = spawn(process.execPath, [SERVER], { env: { ...process.env, QA_LOCAL_HOME: HOME, QA_PORT: String(PORT) }, stdio: 'ignore' });
for (let i = 0; i < 100; i++) {
  const up = await fetch(`${BASE}api/ping`).then((reply) => reply.ok, () => false);
  if (up) break;
  await new Promise((done) => setTimeout(done, 200));
}

const browser = await chromium.launch();
const results = [];

/** Runs one phase and records how it went; a failure is written down, and the next phase is still tried. */
async function phase(record, name, work) {
  const started = Date.now();
  try {
    record[name] = { ok: true, ...(await work()), ms: Date.now() - started };
  } catch (error) {
    record[name] = { ok: false, problem: String(error instanceof Error ? error.message : error).split('\n')[0].slice(0, 300), ms: Date.now() - started };
  }
}

const verdictOf = async (page, count) => {
  const all = page.getByTestId('verdict');
  await all.nth(count).waitFor({ timeout: WAIT });
  const last = all.nth(count);
  return { result: await last.getAttribute('data-result'), reason: await last.getAttribute('data-reason') };
};

for (const site of SITES) {
  const record = { site: site.address, note: site.note, interface: site.ui };
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((value) => {
    if (window.top === window) window.localStorage.setItem('qa-platform:locale', value);
  }, site.ui);
  const page = await context.newPage();
  const errors = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text().slice(0, 200)));
  page.on('pageerror', (error) => errors.push(String(error).slice(0, 200)));
  const slug = site.address.replace(/[^a-z0-9]+/gi, '-');
  let verdicts = 0;

  await page.goto(BASE);
  await phase(record, 'explore', async () => {
    await page.getByTestId('site-address').fill(site.address);
    await page.getByTestId('site-explore').click();
    const done = page.getByTestId('site-done');
    await done.waitFor({ timeout: WAIT });
    const state = await page.evaluate(async () => {
      const token = document.querySelector('meta[name="qa-local"]').content;
      const { projects } = await (await fetch('/api/projects', { headers: { 'X-QA-Token': token } })).json();
      const project = projects.at(-1);
      const data = await (await fetch(`/api/projects/${project.id}`, { headers: { 'X-QA-Token': token } })).json();
      const surveys = data.site ? data.site.map.states.map((entry) => entry.survey) : [];
      const count = (pick) => new Set(surveys.flatMap(pick)).size;
      return {
        writes: project.writes,
        siteLanguage: data.site?.map.locale ?? null,
        stop: data.site?.stop ?? null,
        pages: data.site ? data.site.profile.pages.map((entry) => entry.names.en[0]).slice(0, 12) : [],
        buttons: count((survey) => survey.buttons),
        links: count((survey) => survey.links),
        fields: count((survey) => survey.fields.map((field) => field.name)),
        findings: data.site ? data.site.findings.length : 0,
        skipped: data.site?.skipped ?? null,
      };
    });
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
    if (await page.getByTestId('builder-clear').isVisible()) await page.getByTestId('builder-clear').click();
    const start = await builder.getAttribute('data-page');
    await page.getByTestId('builder-kind').selectOption('click');
    // A press that is known to lead to another page is preferred; the first few real links are tried in turn.
    const candidates = await page.getByTestId('builder-target').locator('optgroup').first().locator('option').evaluateAll((options) => options.map((option) => option.value));
    let pressed = null;
    for (const name of candidates.slice(0, 25)) {
      await page.getByTestId('builder-target').selectOption(name);
      await page.getByTestId('builder-add').click();
      if ((await builder.getAttribute('data-page')) !== start) {
        pressed = name;
        break;
      }
      await page.getByTestId('builder-remove').last().click();
    }
    if (!pressed) {
      // No link with a known destination: the test opens the second page by name instead.
      await page.getByTestId('builder-kind').selectOption('open');
      const pages = await page.getByTestId('builder-target').locator('option').evaluateAll((options) => options.map((option) => option.value));
      if (pages.length < 2) throw new Error('Only one page is known, so there is nothing to move to');
      await page.getByTestId('builder-target').selectOption(pages[1]);
      await page.getByTestId('builder-add').click();
    }
    await page.getByTestId('builder-kind').selectOption('see');
    await page.getByTestId('builder-add').click();
    const steps = await page.getByTestId('builder-steps').locator('li span').allInnerTexts();
    await page.getByTestId('builder-run').click();
    const verdict = await verdictOf(page, verdicts++);
    await page.screenshot({ path: join(SHOTS, `${slug}-2-built-run.png`) });
    await page.getByRole('tab').nth(1).click();
    await page.locator('.timeline .cite').last().click();
    const picture = await page.getByTestId('evidence-shot').isVisible().catch(() => false);
    return { steps, typed: 0, ...verdict, evidencePicture: picture };
  });

  await phase(record, 'saved', async () => {
    const save = page.getByTestId('save-test').last();
    if (await save.isVisible().catch(() => false)) await save.click();
    await page.goto(`${BASE}#/library`);
    const kept = await page.getByTestId('library-run').count();
    if (kept === 0) throw new Error('Nothing was kept in the library');
    return { testsInLibrary: kept };
  });

  await phase(record, 'replayed', async () => {
    await page.reload();
    await page.goto(`${BASE}#/library`);
    await page.getByTestId('library-run').last().click();
    const verdict = await verdictOf(page, 0);
    return verdict;
  });

  record.interfaceErrors = errors;
  results.push(record);
  console.log(JSON.stringify(record));
  await context.close();
}

await browser.close();
server.kill();
writeFileSync(OUT, `${JSON.stringify({ generatedAt: new Date().toISOString(), readOnly: true, sites: results }, null, 1)}\n`, 'utf8');
console.log(`Written: ${OUT}`);
