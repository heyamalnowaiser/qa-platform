import { askText, missingText, noteOfLine, roleLabel, type ReportReading } from '@qa/authoring';
import { adviseRelease } from '@qa/advisor';
import { selectTests, type Selection } from '@qa/changes';
import type { CheckResult } from '@qa/checks';
import { hideSecrets, type AppProfile, type Locale, type Result, type RunResult, type StepStatus } from '@qa/core';
import { adviceLines, standingLabel, bugAnswerLabel, bugAnswerWhy, changeLines, criticCounts, criticSay, critiqueOf, findingLine, causeLabel, checkName, checkNote, coverageOf, ENOUGH_RUNS, foundText, healSummary, issueTitle, noteText, failureBrief, failuresOf, twinBrief, twinsOf, personaBrief, personasOf, reasonText, resultLabel, situationLines, stamp, steadinessOf, strictLines, trendOf, trustOf, trustWords } from '@qa/reports';
import { healStats, homeSummary, latestChecks, testsAndPages, type BugAnswer, type Workspace } from '@qa/workspace';
import type { Ran } from './desk';

/** Text from a website without the marks that steer a terminal (colours, the window's title, the clipboard). Line breaks and tabs stay. */
export const plain = (text: string): string => [...text].filter((char) => char === '\n' || char === '\t' || !/\p{Cc}/u.test(char)).join('');

/** Results as plain text, for a terminal and for an AI assistant. Same words as the page and its files. */

const W = {
  attempts: ['Attempts: {n}', 'عدد المحاولات: {n}'],
  cause: ['Likely cause: {cause}', 'السبب الأرجح: {cause}'],
  steps: ['Steps', 'الخطوات'],
  notRun: ['not reached', 'ما وصلنا لها'],
  screen: ['On the screen at that step', 'على الشاشة عند هذي الخطوة'],
  address: ['Address', 'العنوان'],
  approve: ['A person has to approve this step, in the app. It cannot be approved from here.', 'هذي الخطوة لازم يوافق عليها شخص من التطبيق. ما تنعطى الموافقة من هنا.'],
  kept: ['Kept with the project. The app shows it the next time the project is opened.', 'انحفظ مع المشروع. يطلع في التطبيق أول ما ينفتح المشروع مرة ثانية.'],
  personaKept: ['Kept beside the test. The last result and the history of the test did not change.', 'انحفظ جنب الاختبار. آخر نتيجة للاختبار وسجله ما تغيّروا.'],
  personas: ['Tester personalities:', 'شخصيات المختبرين:'],
  failures: ['Failure simulation:', 'محاكاة الأعطال:'],
  twins: ['Arabic beside English:', 'العربي جنب الإنجليزي:'],
  notKept: ['Not kept: this test is not saved.', 'ما انحفظ: هذا الاختبار مو محفوظ.'],
  otherSteps: ['Not kept: a saved test made from the same words has other steps now. It was left as it is.', 'ما انحفظ: فيه اختبار محفوظ من نفس الكلام بس خطواته الحين غير. تركناه مثل ما هو.'],
  notForPage: ['{check}: does not apply, the page is not in Arabic. It counts neither for nor against. Ask for it by name with --kinds {kind}.', '{check}: ما ينطبق، الصفحة مو عربية. ما ينحسب لها ولا عليها. إذا تبينه اطلبيه بالاسم: --kinds {kind}.'],
  changed: ['Of these, not run since their steps changed: {n}.', 'منها ما اشتغل من بعد ما تغيّرت خطواته: {n}.'],
  looked: ['Looked at', 'انفحص'],
  limits: ['Limits', 'الحدود'],
  wrong: ['wrong', 'غلط'],
  look: ['for a person to decide', 'يحتاج نظرة شخص'],
  counts: ['Automated tests: {tests}. Passed {passed}, failed {failed}, no verdict {other}, not run {notRun}.', 'الاختبارات الآلية: {tests}. ناجح {passed}، فاشل {failed}، بدون حكم {other}، ما اشتغل {notRun}.'],
  byHand: ['By hand, judged by a person: {n} cases, {open} not finished, {bad} failed or blocked.', 'يدوي، بحكم شخص: {n} حالة، {open} ما اكتملت، {bad} فاشلة أو متعطلة.'],
  bugs: ['Open issues: {n}', 'المشاكل المفتوحة: {n}'],
  coverage: ['Requirements with a test or a manual case: {covered} of {total}. Passed in all of theirs: {passed} of {total}.', 'متطلبات عليها اختبار أو حالة يدوية: {covered} من {total}. نجحت في كل اللي عليها: {passed} من {total}.'],
  noCoverage: ['No requirement is written, so coverage cannot be counted.', 'ما فيه متطلبات مكتوبة، فما تنحسب التغطية.'],
  runs: ['Runs kept: {n}, on {days} day(s).', 'التشغيلات المحفوظة: {n}، في {days} يوم.'],
  few: ['Not enough runs to speak of a trend (at least {least} on 2 days).', 'التشغيلات ما تكفي عشان نقول فيه اتجاه ({least} على الأقل وفي يومين).'],
  steady: ['Tests that gave the same answer every time: {steady}. Changed their answer: {changes}. Not enough runs: {few}.', 'اختبارات تعطي نفس الجواب كل مرة: {steady}. تغيّر جوابها: {changes}. تشغيلاتها ما تكفي: {few}.'],
  trust: ['Trust in each test (about the test, not about the website):', 'الثقة في كل اختبار (عن الاختبار، مو عن الموقع):'],
  raises: ['What raises it most', 'أكثر شيء يرفعها'],
  checks: ['Page checks, newest of each: {n}', 'فحوص الصفحات، آخر نتيجة لكل واحد: {n}'],
  bugLines: ['The report, line by line:', 'البلاغ سطر سطر:'],
  bugAsks: ['NEEDS YOU', 'ينتظرك'],
  bugTests: ['Tests made from bug reports:', 'اختبارات من بلاغات أخطاء:'],
  notRunYet: ['never run', 'ما اشتغل'],
  times: ['seen {n}, last {at}', 'انشافت {n}، آخرها {at}'],
} as const satisfies Record<string, readonly [string, string]>;

export const word = (locale: Locale, key: keyof typeof W, params: Record<string, string | number> = {}): string => W[key][locale === 'ar' ? 1 : 0].replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''));

const MARK: Record<StepStatus, string> = { ok: '+', 'check-failed': 'x', 'not-found': '?', error: '!', unconfirmed: '~', held: '!', unsupported: '!' };

/** The verdict in the platform's own words, without a word from the page. */
export function verdictLines(locale: Locale, run: RunResult): string[] {
  const { verdict } = run;
  return [`${resultLabel(locale, verdict.result)}. ${reasonText(locale, verdict.reason)}`, ...(verdict.cause ? [word(locale, 'cause', { cause: causeLabel(locale, verdict.cause) })] : []), word(locale, 'attempts', { n: verdict.attempts }), ...(verdict.reason === 'needs-approval' ? [word(locale, 'approve')] : [])];
}

/** What the run says about the bug report the test was made from. It comes before the verdict: a pass there is no success. */
export const bugLines = (locale: Locale, bug: BugAnswer | undefined): string[] => (bug ? [`${bugAnswerLabel(locale, bug)}. ${bugAnswerWhy(locale, bug)}`] : []);

/** Every line of a report and what became of it. It quotes the report. */
export function readingLines(locale: Locale, reading: ReportReading, steps: readonly string[][]): string[] {
  return [
    word(locale, 'bugLines'),
    ...reading.lines.flatMap((line, i) => {
      const note = noteOfLine(locale, line);
      return [`${line.id}. [${line.state === 'ask' ? word(locale, 'bugAsks') : line.role ? roleLabel(locale, line.role) : line.state}] ${line.said}`, ...(steps[i] ?? []).map((step) => `     > ${step}`), ...(line.state === 'ask' ? [`     ? ${askText(locale, line)}`] : note ? [`     ${note}`] : [])];
    }),
    ...reading.missing.map((what) => `? ${missingText(locale, what)}`),
  ];
}

const citedOf = (run: RunResult): RunResult['attempts'][number] | undefined => run.attempts.find((attempt) => attempt.number === run.verdict.citedAttempt);
/** The step that decided, or the last one. */
const decisive = (run: RunResult): RunResult['attempts'][number]['steps'][number] | undefined => citedOf(run)?.steps.find((one) => one.stepId === run.verdict.failedStepId) ?? citedOf(run)?.steps.at(-1);

/** Every step in words with what became of it. It quotes the page. */
export const stepLines = (locale: Locale, run: RunResult, lines: readonly string[]): string[] =>
  lines.map((line, index) => {
    const record = citedOf(run)?.steps.find((one) => one.index === index);
    return `${index + 1}. [${record ? MARK[record.status] : ' '}] ${line}${record ? ` : ${noteText(locale, record.note)}` : ` (${word(locale, 'notRun')})`}`;
  });

/** The text on the page at the step that decided. All of it is the page's. */
export const screenLines = (run: RunResult): string[] => decisive(run)?.evidence.visibleText.split('\n').map((line) => line.trim()).filter(Boolean) ?? [];

/** What was done and seen. It quotes the page. */
export function evidenceLines(locale: Locale, ran: Ran): string[] {
  const { run, lines } = ran;
  const last = decisive(run);
  const screen = screenLines(run).slice(0, 15);
  return [`${word(locale, 'steps')}:`, ...stepLines(locale, run, lines), ...(last ? [`${word(locale, 'address')}: ${last.evidence.url}`] : []), ...(run.verdict.result !== 'passed' && screen.length > 0 ? [`${word(locale, 'screen')}:`, ...screen.map((line) => `  | ${line.slice(0, 200)}`)] : [])];
}

export function checkLines(locale: Locale, check: CheckResult): string[] {
  return [
    `${resultLabel(locale, check.result)}: ${checkName(locale, check.kind)} (/${check.address}, ${check.width})`,
    `  ${checkNote(locale, check.why)}`,
    ...check.problems.map((problem) => `  - [${word(locale, problem.weight)}] ${checkNote(locale, problem)}${problem.element ? `  ${problem.element}` : ''}`),
    `  ${word(locale, 'looked')}: ${check.looked.map((note) => checkNote(locale, note)).join('; ')}`,
    ...(check.limits.length > 0 ? [`  ${word(locale, 'limits')}: ${check.limits.map((note) => checkNote(locale, note)).join('; ')}`] : []),
  ];
}

export function issueLines(locale: Locale, ws: Workspace, appId: string, hide: readonly string[]): string[] {
  return ws.issues.filter((issue) => issue.appId === appId && issue.status === 'open').sort((a, b) => b.lastSeen - a.lastSeen).map((issue) => hideSecrets(`- ${issue.id}: ${issueTitle(locale, issue)} (${foundText(locale, issue.kind)}; ${word(locale, 'times', { n: issue.count, at: stamp(issue.lastSeen) })})`, [...hide]));
}

/** Every saved test with its score, the parts, the reasons and the next step: the same words as the page. */
export function trustLines(locale: Locale, ws: Workspace, appId: string, hide: readonly string[]): string[] {
  const tests = ws.tests.filter((test) => test.appId === appId && test.type === 'automation');
  if (tests.length === 0) return [];
  return [word(locale, 'trust'), ...tests.flatMap((test) => {
    const said = trustWords(locale, trustOf(test, ws.heals));
    return [`- ${test.title}: ${said.label}`, ...said.parts.map((part) => `    ${part.name}${part.points ? ` (${part.points})` : ''}: ${part.why}`), ...(said.cap ? [`    ${said.cap}`] : []), `    ${word(locale, 'raises')}: ${said.next}`];
  }).map((line) => hideSecrets(line, [...hide]))];
}

/** Whether the saved work allows a release: what was not tested first, then the answer, with the id of every piece of evidence. */
export const advise = (locale: Locale, ws: Workspace, appId: string, hide: readonly string[]): string[] => adviceLines(locale, ws, adviseRelease(ws, appId, Date.now())).map((line) => hideSecrets(line, [...hide]));

/** Which saved tests a code difference can affect. The text is data: it is read and nothing else. */
export function affectedBy(ws: Workspace, profile: AppProfile, diff: string): Selection {
  const { tests, routes } = testsAndPages(ws, profile.id, profile.pages.map((page) => page.route), profile.basePath);
  return selectTests(diff, tests, routes);
}
export const affectedLines = (locale: Locale, selection: Selection, hide: readonly string[]): string[] => changeLines(locale, selection).map((line) => hideSecrets(line, [...hide]));

/** The report in short: counted from saved work only, and "not enough" where it is. */
export function reportLines(locale: Locale, ws: Workspace, appId: string, hide: readonly string[]): string[] {
  const summary = homeSummary(ws, appId);
  const cover = coverageOf(ws, appId);
  const critique = critiqueOf(ws, appId);
  const trend = trendOf(ws, appId);
  const steady = steadinessOf(ws, appId);
  const checks = latestChecks(ws, appId);
  const issues = issueLines(locale, ws, appId, hide);
  const heals = healStats(ws.heals.filter((one) => one.appId === appId));
  const personas = ws.tests.filter((one) => one.appId === appId && personasOf(one).length > 0);
  const twins = ws.tests.filter((one) => one.appId === appId && twinsOf(one));
  const broken = ws.tests.filter((one) => one.appId === appId && failuresOf(one));
  const guards = ws.tests.filter((one) => one.appId === appId && one.fromBug);
  const count = (state: string): number => steady.filter((one) => one.state === state).length;
  return [
    ...advise(locale, ws, appId, hide),
    '',
    word(locale, 'counts', summary.counts),
    ...(summary.needsYou.changed.length > 0 ? [word(locale, 'changed', { n: summary.needsYou.changed.length })] : []),
    word(locale, 'byHand', { n: ws.cases.filter((one) => one.appId === appId).length, open: summary.needsYou.byHandOpen.length, bad: summary.needsYou.byHandBad.length }),
    cover.requirements.total > 0 ? word(locale, 'coverage', cover.requirements) : word(locale, 'noCoverage'),
    word(locale, 'runs', { n: trend.runs, days: trend.days.length }),
    ...(trend.enough ? [] : [word(locale, 'few', { least: ENOUGH_RUNS })]),
    ...(steady.length > 0 ? [word(locale, 'steady', { steady: count('steady'), changes: count('changes'), few: count('not-enough') })] : []),
    ...(heals.proposed > 0 ? healSummary(locale, heals) : []),
    ...situationLines(locale, ws, appId).map((line) => hideSecrets(line, [...hide])),
    ...strictLines(locale, ws, appId).map((line) => hideSecrets(line, [...hide])),
    ...trustLines(locale, ws, appId, hide),
    ...(personas.length > 0 ? [word(locale, 'personas'), ...personas.map((one) => hideSecrets(`- ${one.title}: ${personaBrief(locale, one).join(' ')}`, [...hide]))] : []),
    ...(twins.length > 0 ? [word(locale, 'twins'), ...twins.map((one) => hideSecrets(`- ${one.title}: ${twinBrief(locale, one).join('. ')}`, [...hide]))] : []),
    ...(broken.length > 0 ? [word(locale, 'failures'), ...broken.map((one) => hideSecrets(`- ${one.title}: ${failureBrief(locale, one).join('. ')}`, [...hide]))] : []),
    ...(guards.length > 0 ? [word(locale, 'bugTests'), ...guards.map((one) => hideSecrets(`- ${one.title}: ${one.lastRun ? standingLabel(locale, one) : word(locale, 'notRunYet')}`, [...hide]))] : []),
    ...(cover.requirements.total > 0 ? [criticSay(locale, 'title'), criticCounts(locale, critique), ...critique.findings.map((one) => hideSecrets(`- ${findingLine(locale, one)}`, [...hide]))] : []),
    word(locale, 'checks', { n: checks.length }),
    ...checks.map((check) => `- ${resultLabel(locale, check.result)}: ${checkName(locale, check.kind)} (/${check.address})`),
    word(locale, 'bugs', { n: issues.length }),
    ...issues,
  ];
}

const ORDER: readonly Result[] = ['failed', 'blocked', 'inconclusive', 'passed'];
/** The worst of several results; nothing at all is no pass. */
export const worst = (results: readonly Result[]): Result => ORDER.find((one) => results.includes(one)) ?? 'inconclusive';
