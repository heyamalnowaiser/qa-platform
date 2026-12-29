import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { REPORT_MAX } from '@qa/authoring';
import { adviseRelease } from '@qa/advisor';
import { CHECK_KINDS, RUNS_IN, type CheckKind } from '@qa/checks';
import { hideSecrets, type Locale, type Result } from '@qa/core';
import type { CriticLine, Critique } from '@qa/critic';
import { standingLabel, checkName, critiqueLines, critiqueOf, critiqueText, failureLines, twinLines, personaLines, personaName, requirementLines, toCsv, toXlsx, workTables, TABLE_IDS, type TableId } from '@qa/reports';
import { failureState } from '@qa/failures';
import { twinState } from '@qa/twins';
import { PERSONAS, stateOf } from '@qa/personas';
import { projectFrom } from './address';
import { Desk, DeskError, type Ran } from './desk';
import { Busy, Engine } from './engine';
import { serveMcp } from './mcp';
import { secretsFromEnv } from './secrets';
import { Store } from './store';
import { advise, affectedBy, affectedLines, bugLines, checkLines, evidenceLines, readingLines, plain, reportLines, verdictLines, word, worst } from './tell';

/** QA Platform in a terminal. Exit codes: 0 passed or done, 1 failed, 2 no verdict (inconclusive or blocked), 3 could not start. */

const HELP = `QA Platform, command line

  npm run qa -- <command>

  projects                       your websites
  add <address>                  add a website you own or may test
  explore <project>              read the site and draw its map (nothing is pressed)
  show <project>                 its pages, buttons and fields
  tests <project>                saved tests
  run <project> <test|all>       run a saved test, or all of them
  say <project> "<words>"        run a test in everyday Arabic or English
                                 --yes   run it when a word was matched by a close guess
                                 --save  keep the test and its result
  try <project> <test>           do a saved test as another kind of user:
                                 --as new, --as impatient or --as keyboard (all three without it)
                                 Nothing is ever sent on a real site this way.
  twin <project> <test>          do a saved test in Arabic and in English and list only what differs: another
                                 result, something missing, not translated, cut off, or not mirrored.
  break <project> <test>         do a saved test while something really goes wrong: slow network, offline,
                                 expired session, server error, double click. Only in the test browser.
  bug <project> <file|->         make a test from a written bug report (- reads what is piped in)
                                 It checks what should happen: it fails while the bug is there.
                                 --expected "<words>"  when the report does not say it
                                 --yes   the close guesses are right
                                 --save  keep the test, tied to the report
  critic <file|->                read requirements by rules, one per line, without AI
                                 critic --project <project>  reads the ones kept in a project
                                 Nothing is changed. Exit code 2 when there is something to look at.
  check <project> [path]         check a page: ${CHECK_KINDS.join(', ')}
                                 --kinds a,b   --phone (375 wide)
                                 Without --kinds: all but visual and api, and arabic only on an Arabic page.
                                 --status 200 --contains text --field a.b --equals value   (for api)
  report <project>               what the saved work says
                                 --out file.xlsx | file.csv (--table ${TABLE_IDS.join('|')})
  affected <project> <file|->    which saved tests a code difference (git diff) can affect, each with its reason, and which not
  release <project>              can we release? What was not tested, then go, no-go or needs review, with reasons
                                 --version "2.4.1"  first writes down which version is installed now:
                                 results from before no longer count. Exit code 0 go, 1 no-go, 2 needs review.
  mcp                            serve AI assistants over MCP (stdio); they start it with:
                                 node <this folder>/apps/local/qa.mjs mcp

  <project> is an id from "projects", or a part of it that only one has.
  --lang ar                      answers in Arabic
  A test that asks for a password reads it from QA_SECRET_<STEP>, for example QA_SECRET_S3.
  When several tests run together, name the test as well: QA_SECRET_<TEST>_<STEP>, for example QA_SECRET_T_1A2B3C_S3.
  A step that would send or change data on a real site is never done from here.`;

const OPTIONS = { project: { type: 'string' }, lang: { type: 'string' }, as: { type: 'string' }, expected: { type: 'string' }, version: { type: 'string' }, yes: { type: 'boolean' }, save: { type: 'boolean' }, kinds: { type: 'string' }, phone: { type: 'boolean' }, status: { type: 'string' }, contains: { type: 'string' }, field: { type: 'string' }, equals: { type: 'string' }, out: { type: 'string' }, table: { type: 'string' }, pages: { type: 'string' }, help: { type: 'boolean', short: 'h' } } as const;
const CODE: Record<Result, number> = { passed: 0, failed: 1, inconclusive: 2, blocked: 2 };

class Usage extends Error {}

const print = (...lines: string[]): void => void process.stdout.write(`${plain(lines.join('\n'))}\n`);
const aside = (line: string): void => void process.stderr.write(`${plain(line)}\n`);

export const makeDesk = (): Desk => {
  const read = (name: string): string => readFileSync(join(import.meta.dirname, name), 'utf8');
  const store = new Store();
  return new Desk(store, new Engine(store, read('page-agent.js'), read('axe.js')));
};

const REFUSED: Record<DeskError['code'], string> = {
  'no-project': 'No project is called "{x}". See: npm run qa -- projects',
  'many-projects': 'More than one project fits: {x}',
  'no-test': 'No saved test is called "{x}". See: npm run qa -- tests <project>',
  'many-tests': 'More than one test fits: {x}',
  'bad-test': 'This test cannot run on a website (it has no steps, or a step only a phone knows).',
  'needs-secret': 'The test asks for a value that is never saved. Put it in the environment for these steps: {x} (for example QA_SECRET_S3), or run the test in the app.',
  'shared-secret': 'More than one of these tests asks for a value at the same step, and one of them may mean a wrong password on purpose. Name the value of this test: {x}',
  'bad-path': '"{x}" is not a path on this website.',
  'action-path': 'Opening "{x}" does something on the site (it signs out, deletes or adds), and this site is for reading only.',
  unreadable: 'The saved work of "{x}" is there but cannot be read, whole or in part, so nothing is answered from it. The file was not changed. Open the project in the app: it says what is missing and what can be done.',
  stopped: 'Stopped.',
  failed: 'The browser did not finish the job.',
};

const keptWord = (ran: Ran): 'kept' | 'otherSteps' | 'notKept' => (ran.kept ? 'kept' : ran.otherSteps ? 'otherSteps' : 'notKept');

function kindsOf(text: string | undefined): CheckKind[] {
  if (!text) return CHECK_KINDS.filter((kind) => RUNS_IN[kind].local && kind !== 'api' && kind !== 'visual');
  const asked = text.split(',').map((one) => one.trim());
  const unknown = asked.filter((one) => !CHECK_KINDS.some((kind) => kind === one));
  if (unknown.length > 0) throw new Usage(`Unknown check: ${unknown.join(', ')}. Known: ${CHECK_KINDS.join(', ')}`);
  return CHECK_KINDS.filter((kind) => asked.includes(kind));
}

async function main(): Promise<number> {
  const { values: flags, positionals } = parseArgs({ allowPositionals: true, options: OPTIONS });
  const [command, wanted, rest] = positionals;
  if (!command || flags.help) {
    print(HELP);
    return command || flags.help ? 0 : 3;
  }
  const locale: Locale = flags.lang === 'ar' ? 'ar' : 'en';
  const desk = makeDesk();
  if (command === 'mcp') {
    await serveMcp(desk);
    return 0;
  }
  process.once('SIGINT', () => void desk.stop());
  try {
    if (command === 'projects') {
      const all = desk.projects();
      print(...(all.length === 0 ? ['No website has been added yet. Add one: npm run qa -- add <address>'] : all.map((one) => `${one.id}  ${one.origin}${one.startPath}  ${one.explored ? `${one.pages} page(s)` : 'not explored'}`)));
      for (const one of desk.store.damaged()) aside(one.file === 'project.json' ? `  "${one.id}" is not in the list: its file project.json cannot be read. Nothing was changed.` : `  "${one.id}" counts as not explored: its file site.json cannot be read. Explore it again.`);
      return 0;
    }
    if (command === 'add') {
      const made = projectFrom(wanted, -1);
      if (typeof made === 'string') throw new Usage(made === 'long-address' ? 'That address is too long. A path of at most 300 characters can be opened by a test.' : 'That is not a web address.');
      if (!desk.store.project(made.id)) desk.store.saveProject(made);
      print(`${made.id}  ${made.origin}${made.startPath}`, made.writes === 'allow' ? 'On this computer: tests may press and type freely.' : 'A real site: reading only. A step that would send or change data is held.');
      return 0;
    }
    if (command === 'critic') {
      if (!wanted === !flags.project) throw new Usage('Which requirements? critic <file|-> or critic --project <project>');
      let lines: CriticLine[];
      let critique: Critique;
      let hide: string[] = [];
      if (flags.project) {
        const target = desk.project(flags.project);
        const work = desk.work(target);
        [lines, critique, hide] = [requirementLines(work, target.id), critiqueOf(work, target.id), [...desk.hidden(target)]];
      } else {
        const file = resolve(process.env.INIT_CWD ?? process.cwd(), wanted ?? '');
        if (wanted !== '-' && !existsSync(file)) throw new Usage(`There is no file ${file}`);
        ({ lines, critique } = critiqueText(readFileSync(wanted === '-' ? 0 : file, 'utf8')));
      }
      if (lines.length === 0) throw new Usage(flags.project ? 'No requirement is written in this project.' : 'There is no line to read.');
      print(...critiqueLines(locale, lines, critique).map((line) => hideSecrets(line, hide)));
      return critique.findings.length > 0 || critique.read.length === 0 ? 2 : 0;
    }
    if (!['explore', 'show', 'tests', 'run', 'try', 'break', 'twin', 'say', 'bug', 'check', 'report', 'release', 'affected'].includes(command)) throw new Usage(`Unknown command: ${command}`);
    if (!wanted) throw new Usage(`Which project? ${command} <project>`);
    const project = desk.project(wanted);
    const step = (line: string, status: string): void => aside(`  [${status}] ${line}`);

    if (command === 'explore') {
      const { site, kept } = await desk.explore(project, Number(flags.pages ?? 8) || 8, locale, (pages, last) => aside(`  ${pages} ${last}`));
      if (!kept) {
        print('No page could be read. What was known before is unchanged.');
        return 2;
      }
      print(`${site.profile.pages.length} page(s), ${site.findings.length} finding(s).`);
      return 0;
    }
    if (command === 'show') {
      const seen = desk.describe(project, locale);
      if (!seen.explored) print('Not explored yet, so only the first page is known. Run: explore');
      print('Pages:', ...seen.pages.map((page) => `  ${page.name}  ${page.path}`), 'Buttons:', ...seen.buttons.map((name) => `  ${name}`), 'Links:', ...seen.links.map((name) => `  ${name}`), 'Fields:', ...seen.fields.map((field) => `  ${field.name}${field.secret ? '  (secret)' : ''}`));
      return 0;
    }
    if (command === 'tests') {
      const tests = desk.savedTests(project);
      print(...(tests.length === 0 ? ['No test is saved in this project.'] : tests.map((one) => `${one.id}  ${one.title}  ${one.saved.lastRun ? standingLabel(locale, one.saved) : '-'}`)));
      return 0;
    }
    if (command === 'run') {
      if (!rest) throw new Usage('Which test? run <project> <test|all>');
      const ids = rest === 'all' ? desk.savedTests(project).filter((one) => one.type === 'automation').map((one) => one.id) : [rest];
      if (ids.length === 0) throw new Usage('No automated test is saved in this project.');
      const results: Result[] = [];
      let skipped = false;
      for (const id of ids) {
        try {
          const ran = await desk.runSaved(project, id, secretsFromEnv(), step, ids);
          // A report that did not reproduce is no pass.
          results.push(ran.bug === 'not-reproduced' ? 'inconclusive' : ran.run.verdict.result);
          print(`== ${ran.test.id}`, ...bugLines(locale, ran.bug), ...verdictLines(locale, ran.run), ...evidenceLines(locale, ran), word(locale, 'kept'), '');
        } catch (error) {
          // One test that cannot start does not hide the results of the others, and it is no pass either.
          if (ids.length === 1 || !(error instanceof DeskError) || error.code === 'stopped') throw error;
          print(`== ${id}`, REFUSED[error.code].replace('{x}', () => error.detail), '');
          skipped = true;
        }
      }
      const code = CODE[worst(results)];
      return code === 0 && skipped ? 2 : code;
    }
    if (command === 'try') {
      if (!rest) throw new Usage('Which test? try <project> <test> --as <new|impatient|keyboard>');
      const as = PERSONAS.filter((one) => flags.as === undefined || one === flags.as);
      if (as.length === 0) throw new Usage(`Unknown personality: ${flags.as}. Known: ${PERSONAS.join(', ')}`);
      const states: string[] = [];
      for (const persona of as) {
        const tried = await desk.tryAs(project, rest, persona, secretsFromEnv(), (n, of) => aside(`  ${personaName(locale, persona)} ${n}/${of}`));
        states.push(stateOf(tried.report, tried.test));
        print(...personaLines(locale, tried.test, tried.report, tried.say), '');
      }
      print(word(locale, 'personaKept'));
      return states.includes('bug') ? 1 : states.every((one) => one === 'fine') ? 0 : 2;
    }
    if (command === 'twin') {
      if (!rest) throw new Usage('Which test? twin <project> <test>');
      const tried = await desk.tryTwins(project, rest, secretsFromEnv(), (n, of) => aside(`  ${n}/${of}`));
      print(...twinLines(locale, tried.test, tried.report, tried.say), '', word(locale, 'personaKept'));
      const state = twinState(tried.report, tried.test);
      return state === 'differs' ? 1 : state === 'same' ? 0 : 2;
    }
    if (command === 'break') {
      if (!rest) throw new Usage('Which test? break <project> <test>');
      const tried = await desk.tryFailures(project, rest, secretsFromEnv(), (n, of) => aside(`  ${n}/${of}`));
      print(...failureLines(locale, tried.test, tried.report, tried.say), '', word(locale, 'personaKept'));
      const state = failureState(tried.report, tried.test);
      return state === 'bad' ? 1 : state === 'well' ? 0 : 2;
    }
    if (command === 'say') {
      if (!rest) throw new Usage('What should be tested? say <project> "<words>"');
      const said = await desk.say(project, positionals.slice(2).join(' '), { locale: /[\u0600-\u06FF]/.test(rest) ? 'ar' : flags.lang === 'ar' ? 'ar' : 'en', confirmed: flags.yes === true, save: flags.save === true, onStep: step });
      if (said.kind === 'unclear') {
        print('Not run. Something is unclear:', ...said.questions.map((question) => `  ${question}`));
        return 3;
      }
      if (said.kind === 'confirm') {
        print('Not run. A word was matched by a close guess. If these steps are right, add --yes:', ...said.lines.map((line, index) => `  ${index + 1}. ${line}`));
        return 3;
      }
      print(...verdictLines(locale, said.ran.run), ...evidenceLines(locale, said.ran), ...(said.assumption.length > 0 ? ['Not checked, because you did not say it:', ...said.assumption.map((line) => `  ${line}`)] : []), word(locale, keptWord(said.ran)));
      return CODE[said.ran.run.verdict.result];
    }
    if (command === 'bug') {
      if (!rest) throw new Usage('Which report? bug <project> <file|->');
      const file = resolve(process.env.INIT_CWD ?? process.cwd(), rest);
      if (rest !== '-' && !existsSync(file)) throw new Usage(`There is no file ${file}`);
      const text = readFileSync(rest === '-' ? 0 : file, 'utf8');
      if (text.trim() === '' || text.length > REPORT_MAX) throw new Usage(text.trim() === '' ? 'The report is empty.' : `The report is longer than ${REPORT_MAX} characters.`);
      const done = await desk.fromReport(project, text, { ...(flags.expected ? { expected: flags.expected } : {}), confirmed: flags.yes === true, save: flags.save === true, onStep: step });
      print(...readingLines(locale, done.reading, done.steps), '');
      if (done.kind !== 'ran') {
        print(done.kind === 'confirm' ? 'Not run. Some lines were matched by a close guess. If the steps under them are right, add --yes.' : 'Not run. Write the lines marked with "?" more exactly ("should ..." for what must happen, "Actual: ..." for the bug), or take them out, and try again.');
        return 3;
      }
      print(...bugLines(locale, done.ran.bug), ...verdictLines(locale, done.ran.run), ...evidenceLines(locale, done.ran), word(locale, keptWord(done.ran)));
      return done.ran.bug === 'not-reproduced' ? 2 : CODE[done.ran.run.verdict.result];
    }
    if (command === 'check') {
      const kinds = kindsOf(flags.kinds);
      const status = Number(flags.status ?? 200);
      if (!Number.isInteger(status) || status < 100 || status > 599) throw new Usage('--status is a number from 100 to 599.');
      if (flags.equals !== undefined && !flags.field) throw new Usage('--equals needs --field: which field should hold that value?');
      const left: CheckKind[] = [];
      const results = await desk.check(project, { ...(flags.kinds ? {} : { unasked: true }), ...(rest === undefined ? {} : { path: rest }), kinds, size: flags.phone ? 'phone' : 'desktop', locale, ...(kinds.includes('api') ? { api: { status, ...(flags.contains ? { contains: flags.contains } : {}), ...(flags.field ? { field: flags.field, ...(flags.equals !== undefined ? { equals: flags.equals } : {}) } : {}) } } : {}) }, (check) => aside(`  ${checkName(locale, check.kind)}: ${check.result}`), (kind) => left.push(kind));
      print(...results.flatMap((check) => [...checkLines(locale, check), '']), ...left.flatMap((kind) => [word(locale, 'notForPage', { check: checkName(locale, kind), kind }), '']), word(locale, 'kept'));
      return results.length + left.length < kinds.length ? 2 : CODE[worst(results.map((check) => check.result))];
    }
    if (command === 'affected') {
      if (!rest) throw new Usage('Which code difference? affected <project> <file|->   for example: git diff | npm run qa -- affected <project> -');
      const file = resolve(process.env.INIT_CWD ?? process.cwd(), rest);
      if (rest !== '-' && !existsSync(file)) throw new Usage(`There is no file ${file}`);
      const selection = affectedBy(desk.work(project), desk.profileOf(project), readFileSync(rest === '-' ? 0 : file, 'utf8'));
      print(...affectedLines(locale, selection, desk.hidden(project)));
      return 0;
    }
    if (command === 'release') {
      if (flags.version !== undefined && !desk.setVersion(project, flags.version)) aside('  That is the version already, or it has no name.');
      const work = desk.work(project);
      print(...advise(locale, work, project.id, desk.hidden(project)));
      return { go: 0, 'no-go': 1, 'needs-review': 2 }[adviseRelease(work, project.id, Date.now()).answer];
    }
    const work = desk.work(project);
    const hide = desk.hidden(project);
    if (!flags.out) {
      print(...reportLines(locale, work, project.id, hide));
      return 0;
    }
    const file = resolve(process.env.INIT_CWD ?? process.cwd(), flags.out);
    if (existsSync(file)) throw new Usage(`${file} exists already. Nothing was overwritten.`);
    const tables = workTables(work, { locale, appId: project.id, hide });
    if (extname(file).toLowerCase() === '.xlsx') writeFileSync(file, toXlsx(TABLE_IDS.map((id) => tables[id]), { rtl: locale === 'ar' }));
    else if (extname(file).toLowerCase() === '.csv') {
      const table = TABLE_IDS.find((id): id is TableId => id === (flags.table ?? 'tests'));
      if (!table) throw new Usage(`Unknown table. Known: ${TABLE_IDS.join(', ')}`);
      writeFileSync(file, toCsv(tables[table]));
    } else throw new Usage('--out takes a name that ends in .xlsx or .csv');
    print(file);
    return 0;
  } finally {
    await desk.close();
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  if (error instanceof DeskError) aside(REFUSED[error.code].replace('{x}', () => error.detail));
  else if (error instanceof Usage || (error instanceof TypeError && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS'))) aside(`${error.message}\nHelp: npm run qa -- --help`);
  else if (error instanceof Busy) aside('Another job is running.');
  else aside(`It did not work: ${error instanceof Error ? (error.message.split('\n')[0] ?? '') : String(error)}`);
  process.exitCode = 3;
}
