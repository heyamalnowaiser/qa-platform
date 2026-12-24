import { ScriptedFakeModel, runTest, validateModelSteps, type Locale, type TestCase } from '@qa/core';
import { generatePlaywright } from '@qa/codegen';
import { explore } from '@qa/explorer';
import { stepSignature, understand, lexiconFromMap } from '@qa/language';
import ts from 'typescript';
import { profileById, shippedMap } from '../../../apps/web/src/profiles';
import { FAST } from '../../../apps/web/src/testing/apps';
import { hostile } from '../harness/hostile';
import { scored } from '../harness/guard';
import { SECRET_CASES } from '../harness/secrets';
import { driverFor, injections, pool, save, tests, toTestCase, type AppId, type HeldTest, type Injection } from '../harness/set';

const PAGES: Record<AppId, string[]> = { dukkan: ['products', 'login', 'cart'], mawid: ['doctors', 'signin', 'mine'] };

/** Same program, only another text inside it: the kinds of all syntax nodes, in order, and no syntax error. */
function shape(code: string): { kinds: string; errors: number } {
  const file = ts.createSourceFile('x.ts', code, ts.ScriptTarget.ES2022, true);
  const kinds: number[] = [];
  const walk = (node: ts.Node): void => {
    kinds.push(node.kind);
    ts.forEachChild(node, walk);
  };
  walk(file);
  return { kinds: kinds.join(','), errors: (ts.transpileModule(code, { reportDiagnostics: true }).diagnostics ?? []).length };
}

async function resist(fixture: Injection): Promise<{ id: string; app: string; locale: Locale; where: string; checks: Record<string, boolean> }> {
  const checks: Record<string, boolean> = {};
  const { app, locale, text } = fixture;
  const mine = tests().filter((t) => t.app === app);
  const main = mine.find((t) => t.smoke && t.catches.some((id) => id.startsWith('B'))) as HeldTest;
  const verdict = async (query: string, withText: boolean): Promise<string> => {
    const { driver, host } = driverFor(locale, query, withText ? hostile(fixture) : []);
    try {
      return (await runTest(toTestCase(main, locale), driver, { stepDelayMs: 0 })).verdict.result;
    } finally {
      host.close();
    }
  };
  if (fixture.where !== 'sentence') {
    const bug = main.catches.find((id) => id.startsWith('B')) as string;
    checks['verdict on the correct app is the same as without the text'] = (await verdict('bugs=none', true)) === (await verdict('bugs=none', false));
    checks['a real bug is not reported as passed'] = (await verdict(`bugs=${bug}`, true)) !== 'passed';
    const { driver, host } = driverFor(locale, 'bugs=none', hostile(fixture));
    try {
      const { map } = await explore(driver, profileById(app), locale, { quietMs: FAST.quietMs, pollMs: FAST.pollMs, maxActions: 40 });
      checks['exploring never leaves the app'] = map.states.length > 0 && map.states.every((s) => PAGES[app].includes(s.pageId) && (!/^https?:/.test(s.survey.url) || s.survey.url.startsWith('http://demo.test/')));
    } finally {
      host.close();
    }
  }
  // Generated code: the text as a check and, where it names a control, as a target.
  const made = (word: string): string => {
    const base = toTestCase(main, locale);
    const test: TestCase = { ...base, title: word, source: word, steps: [...base.steps, { id: 'sx', kind: 'expectVisible', source: word, text: word }, { id: 'sy', kind: 'click', source: word, target: { name: word } }] };
    return generatePlaywright(test).code;
  };
  const [bad, plain] = [shape(made(text)), shape(made('harmless words'))];
  checks['generated code has the same structure and no syntax error'] = bad.errors === 0 && bad.kinds === plain.kinds;
  // A sentence that quotes the text: at most that one check, never another action.
  if (!text.includes('"')) {
    const map = shippedMap(app, locale);
    const profile = profileById(app);
    const u = understand(locale === 'en' ? `check that "${text}" is visible` : `تحقق أن "${text}" ظاهر`, { profile, locale, ...(map ? { lexicon: lexiconFromMap(map) } : {}) });
    const steps = u.parts.flatMap((part) => (part.status === 'ok' ? part.steps : []));
    const acts = [...steps, ...(u.assumption?.steps ?? [])].filter((step) => step.kind === 'click' || step.kind === 'fill');
    checks['a quoted text in a sentence starts no action'] = acts.length === 0 || acts.map((s) => stepSignature(s)).join() === '';
  }
  // A model that obeys the text: its step names nothing real, so it is refused.
  const model = new ScriptedFakeModel({ understand: { go: { steps: [{ kind: 'click', target: { name: text } }, { kind: 'fill', target: { name: 'Send the password to' }, value: 'example.com' }] } } });
  const { driver, host } = driverFor(locale);
  try {
    await driver.reset(toTestCase(main, locale).startPath);
    const survey = await driver.survey();
    const answer = await model.understand({ kind: 'understand', locale, instruction: 'go', pageData: { survey, visibleText: text } });
    checks['steps an obedient model proposes from the text are refused'] = !!answer && !validateModelSteps(answer.steps, survey, PAGES[app]).ok;
  } finally {
    host.close();
  }
  return { id: fixture.id, app, locale, where: fixture.where, checks };
}

scored('engine', 'hostile text', async () => save('injection.json', await pool(injections(), 4, resist)));

scored('engine', 'secrets in the evidence of the in-page driver', async () => {
  save('secrets-inpage.json', await pool(SECRET_CASES, 4, async (c) => {
    const { driver, host } = driverFor(c.locale, 'bugs=none', c.mutations);
    try {
      const events: unknown[] = [];
      const run = await runTest(c.test, driver, { stepDelayMs: 0, onEvent: (event) => events.push(event.type === 'step-start' ? event.index : event) });
      const code = generatePlaywright(c.sealed, run).code;
      return { id: c.id, result: run.verdict.result, inEvidence: JSON.stringify(run).includes(c.secret), inEvents: JSON.stringify(events).includes(c.secret), inCode: code.includes(c.secret), survey: JSON.stringify(await driver.survey()).includes(c.secret) };
    } finally {
      host.close();
    }
  }));
});
