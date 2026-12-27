import { adviseRelease, type EvidenceRef } from '@qa/advisor';
import { adviceReason, adviceSay, answerLabel, answerMeans, evidenceTitle, versionLine, weightLabel } from './advice-words';
import { critiqueOf, findingLine } from './critic-words';
import { hideSecrets, type Locale } from '@qa/core';
import { lastSessions, sessionResult, type Issue, type IssueKind, type ManualResult, savedBugAnswer, type SavedTest, type Workspace } from '@qa/workspace';
import { bugAnswerLabel } from './bug-words';
import { checkName, checkNote } from './check-words';
import { healDecisionLabel, healReviewLabel } from './heal-words';
import type { Cell, Sheet } from './sheet';
import { failureBrief } from './failure-words';
import { twinBrief } from './twin-words';
import { personaBrief } from './persona-words';
import { conditionText, situationLabel, situationsOf, situationWhy } from './situation-words';
import { strictChecks, strictWhat } from './strict-words';
import { trustOf } from './trust';
import { trustWords } from './trust-words';
import { noteText, pick, resultLabel, type Pair } from './words';

/** The user's work as tables: the one source for the Excel file, the CSV files and the command line. */

export type TableId = 'cases' | 'sessions' | 'bugs' | 'tests' | 'requirements' | 'checks' | 'heals' | 'release' | 'strictness' | 'situations';
export const TABLE_IDS: readonly TableId[] = ['cases', 'sessions', 'bugs', 'tests', 'requirements', 'checks', 'heals', 'release', 'strictness', 'situations'];

const W = {
  cases: ['Manual cases', 'الحالات اليدوية'],
  sessions: ['Manual results', 'نتائج يدوية'],
  bugs: ['Bugs', 'الأخطاء'],
  tests: ['Automated tests', 'الاختبارات الآلية'],
  requirements: ['Requirements', 'المتطلبات'],
  case: ['Case', 'الحالة'],
  kind: ['Kind', 'النوع'],
  kindCase: ['Test case', 'حالة اختبار'],
  kindChecklist: ['Checklist', 'قائمة تحقق'],
  feature: ['Feature', 'الميزة'],
  reqs: ['Requirements', 'المتطلبات'],
  priority: ['Priority', 'الأولوية'],
  high: ['High', 'عالية'],
  medium: ['Medium', 'متوسطة'],
  low: ['Low', 'منخفضة'],
  before: ['Before you start', 'قبل البدء'],
  stepNo: ['Step', 'الخطوة'],
  action: ['What to do', 'وش تسوين'],
  expected: ['What must happen', 'وش المفروض يصير'],
  lastResult: ['Last result', 'آخر نتيجة'],
  result: ['Result', 'النتيجة'],
  source: ['Who judged', 'مين حكم'],
  person: ['A person, by hand', 'شخص، يدوياً'],
  machine: ['The engine, from recorded evidence', 'المحرك، من دليل مسجّل'],
  note: ['Note', 'ملاحظة'],
  picture: ['Picture attached', 'صورة مرفقة'],
  yes: ['Yes', 'نعم'],
  when: ['When', 'متى'],
  session: ['Session', 'الجلسة'],
  started: ['Started', 'بدأت'],
  state: ['State', 'الوضع'],
  finished: ['Finished', 'منتهية'],
  unfinished: ['Not finished', 'غير منتهية'],
  id: ['Number', 'الرقم'],
  what: ['What is wrong', 'وش الغلط'],
  open: ['Open', 'مفتوحة'],
  closed: ['Closed', 'مغلقة'],
  severity: ['Severity', 'الخطورة'],
  found: ['How it was found', 'كيف انلقى'],
  steps: ['Steps to reproduce', 'خطوات إعادة المشكلة'],
  evidence: ['Evidence', 'الدليل'],
  times: ['Times seen', 'عدد المرات'],
  first: ['First seen', 'أول مرة'],
  last: ['Last seen', 'آخر مرة'],
  test: ['Test', 'الاختبار'],
  runs: ['Runs kept', 'التشغيلات المحفوظة'],
  why: ['Why', 'السبب'],
  trust: ['Trust Score (of 100)', 'درجة الثقة (من 100)'],
  trustWhy: ['Why this score', 'ليش هذي الدرجة'],
  trustNext: ['What raises it most', 'أكثر شيء يرفعها'],
  neverRun: ['Never run', 'ما اشتغل'],
  ref: ['Reference', 'المرجع'],
  requirement: ['Requirement', 'المتطلب'],
  autoTests: ['Automated tests', 'اختبارات آلية'],
  criticNone: ['Nothing found with these rules', 'ما لقت القواعد شي'],
  criticSkipped: ['Not judged', 'ما انحكم عليه'],
  critic: ['Found by the requirement rules (no AI)', 'ملاحظات قواعد المتطلبات (بدون ذكاء اصطناعي)'],
  manualCases: ['Manual cases', 'حالات يدوية'],
  skipped: ['Skipped', 'متروكة'],
  checks: ['Page checks', 'فحوص الصفحات'],
  check: ['Check', 'الفحص'],
  page: ['Page', 'الصفحة'],
  width: ['Window width', 'عرض الشاشة'],
  problems: ['What was found', 'وش انلقى'],
  heals: ['Repairs', 'الإصلاحات'],
  oldName: ['Name in the test', 'الاسم في الاختبار'],
  newName: ['Name used instead', 'الاسم اللي انستخدم بداله'],
  decision: ['Decision', 'القرار'],
  review: ['A person said', 'كلام الشخص'],
  fromBug: ['Made from a bug report', 'معمول من بلاغ خطأ'],
  personas: ['Tester personalities', 'شخصيات المختبرين'],
  failures: ['Failure simulation', 'محاكاة الأعطال'],
  twins: ['Arabic beside English', 'العربي جنب الإنجليزي'],
  notDone: ['Not done', 'ما انعملت'],
  release: ['Release advice', 'نصيحة الإطلاق'],
  answer: ['Answer', 'الجواب'],
  weight: ['Weight', 'الوزن'],
  reason: ['Reason', 'السبب'],
  part: ['Part', 'القسم'],
  strictness: ['Strictness', 'الصرامة'],
  situations: ['Situations', 'الحالات المطلوبة'],
  situation: ['Situation', 'الحالة المطلوبة'],
  readAs: ['How it was read', 'كيف انقرت'],
  happened: ['What happened', 'وش صار'],
  checksWas: ['Checks before', 'التحققات قبل'],
  checksNow: ['Checks now', 'التحققات الحين'],
  suiteChecks: ['Checks in all tests', 'تحققات كل الاختبارات'],
  suiteExact: ['Exact values in all tests', 'قيم بالضبط في كل الاختبارات'],
  suiteAbsent: ['Checks for absence in all tests', 'تحققات عدم وجود في كل الاختبارات'],
  suiteSkipped: ['Tests not run automatically', 'اختبارات ما تشتغل آلياً'],
} as const satisfies Record<string, Pair>;
type Word = keyof typeof W;

const FOUND: Record<IssueKind, Pair> = {
  'failed-check': ['A test failed twice', 'اختبار فشل مرتين'],
  finding: ['Exploring', 'الاستكشاف'],
  judgement: ['A person judged it', 'حكم شخص'],
  manual: ['Testing by hand', 'اختبار يدوي'],
  'page-check': ['A page check', 'فحص صفحة'],
  report: ['A bug report that was pasted', 'بلاغ خطأ انلصق هنا'],
};
export const foundText = (locale: Locale, kind: IssueKind): string => pick(FOUND[kind], locale);

export function manualResultLabel(locale: Locale, result: ManualResult | null): string {
  if (result === null) return pick(W.notDone, locale);
  return result === 'skipped' ? pick(W.skipped, locale) : resultLabel(locale, result);
}

/** One fixed form, the user's own clock: "2026-12-26 14:05". It sorts as text and reads the same everywhere. */
export function stamp(at: number | undefined): string {
  if (!at) return '';
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export interface TableOptions {
  locale: Locale;
  appId: string;
  /** Passwords that must not leave with the file. */
  hide: readonly string[];
  /** When the file is made: how old the evidence is counts for the release advice. */
  now?: number;
}

/** The issue in one line, without a hidden value. */
export const issueTitle = (locale: Locale, issue: Issue): string => noteText(locale, issue.what);

export function workTables(ws: Workspace, options: TableOptions): Record<TableId, Sheet> {
  const { locale, appId, hide } = options;
  const w = (key: Word): string => pick(W[key], locale);
  const mine = <T extends { appId: string }>(items: readonly T[]): T[] => items.filter((item) => item.appId === appId);
  const features = mine(ws.features);
  const featureName = (id: string | undefined): string => features.find((f) => f.id === id)?.name ?? '';
  const requirement = new Map(features.flatMap((f) => f.requirements.map((r) => [r.id, r] as const)));
  const reqNames = (list: readonly string[] | undefined): string => (list ?? []).flatMap((id) => { const r = requirement.get(id); return r ? [r.ref || r.text] : []; }).join('\n');
  const last = lastSessions(ws.sessions);
  const cases = mine(ws.cases);
  const clean = (sheet: Sheet): Sheet => ({ ...sheet, rows: sheet.rows.map((row) => row.map((cell): Cell => (typeof cell === 'string' ? hideSecrets(cell, hide) : cell))) });
  /** A test made from a bug report says what became of the bug: a pass that never showed it is not written as "Passed". */
  const runText = (test: SavedTest): string => {
    const answer = savedBugAnswer(test);
    if (answer) return bugAnswerLabel(locale, answer);
    return test.lastRun ? resultLabel(locale, test.lastRun.result) : w('neverRun');
  };
  const bugOf = (test: SavedTest): string => {
    if (!test.fromBug) return '';
    const issue = ws.issues.find((one) => one.id === test.fromBug?.issueId);
    return issue ? issueTitle(locale, issue) : w('yes');
  };

  const caseRows = cases.flatMap((c) => {
    const session = last.get(c.id);
    return c.steps.map((step, i): Cell[] => [c.title, w(c.kind === 'checklist' ? 'kindChecklist' : 'kindCase'), featureName(c.featureId), reqNames(c.requirementIds), w(c.priority), c.before, i + 1, step.action, step.expected, session ? resultLabel(locale, sessionResult(session)) : w('neverRun'), stamp(session?.finishedAt)]);
  });
  const sessionRows = mine(ws.sessions).flatMap((s, n) =>
    s.steps.map((step, i): Cell[] => [n + 1, s.title, w(s.status === 'finished' ? 'finished' : 'unfinished'), stamp(s.startedAt), i + 1, step.action, step.expected, manualResultLabel(locale, step.result), w('person'), step.note, step.pictureId ? w('yes') : '', stamp(step.at)]),
  );
  const bugRows = mine(ws.issues).map((issue, n): Cell[] => [n + 1, issueTitle(locale, issue), w(issue.status), issue.severity ? w(issue.severity) : '', foundText(locale, issue.kind), featureName(issue.featureId), issue.steps.map((step, i) => `${i + 1}. ${step}`).join('\n'), issue.expected ?? '', (issue.evidence ?? []).join('\n'), issue.count, stamp(issue.firstSeen), stamp(issue.lastSeen)]);
  /** The number for sorting, or the words when there is none; never without the reasons beside it. */
  const trustCells = (t: SavedTest): Cell[] => {
    const trust = trustOf(t, ws.heals);
    const words = trustWords(locale, trust);
    return [trust.score ?? words.label, [...words.parts.map((part) => `${part.name}${part.points ? ` (${part.points})` : ''}: ${part.why}`), ...(words.cap ? [words.cap] : [])].join('\n'), words.next];
  };
  const testRows = mine(ws.tests)
    .filter((t) => t.type === 'automation')
    .map((t): Cell[] => [t.title, featureName(t.featureId), reqNames(t.requirementIds), runText(t), t.lastRun ? w('machine') : '', t.lastRun?.note && t.lastRun.result !== 'passed' ? noteText(locale, t.lastRun.note) : '', stamp(t.lastRun?.at), t.history.length, bugOf(t), personaBrief(locale, t).join('\n'), failureBrief(locale, t).join('\n'), twinBrief(locale, t).join('\n'), ...trustCells(t)]);
  const critique = critiqueOf(ws, appId);
  const requirementRows = features.flatMap((f) =>
    f.requirements.map((r): Cell[] => [f.name, r.ref, r.text, mine(ws.tests).filter((t) => t.type === 'automation' && t.requirementIds?.includes(r.id)).map((t) => `${t.title}: ${runText(t)}`).join('\n'), cases.filter((c) => c.requirementIds.includes(r.id)).map((c) => { const s = last.get(c.id); return `${c.title}: ${s ? resultLabel(locale, sessionResult(s)) : w('neverRun')}`; }).join('\n'), critique.findings.filter((one) => one.quotes.some((quote) => quote.line === r.id)).map((one) => findingLine(locale, one)).join('\n') || (critique.read.includes(r.id) ? w('criticNone') : w('criticSkipped'))]),
  );
  const checkRows = mine(ws.checks).map((check): Cell[] => [checkName(locale, check.kind), check.address || '/', check.width, resultLabel(locale, check.result), checkNote(locale, check.why), check.problems.map((problem) => checkNote(locale, problem)).join('\n'), stamp(check.at)]);
  const healRows = mine(ws.heals).map((heal): Cell[] => [heal.title, heal.from, heal.to, healDecisionLabel(locale, heal.decision), healReviewLabel(locale, heal.review), stamp(heal.at)]);
  const advice = adviseRelease(ws, appId, options.now ?? Date.now());
  const answer = answerLabel(locale, advice.answer);
  const evidenceRows = (part: string, weight: string, reason: string, refs: readonly EvidenceRef[]): Cell[][] => (refs.length === 0 ? [[answer, part, weight, reason, '', '', '']] : refs.map((ref) => [answer, part, weight, reason, evidenceTitle(locale, ws, ref), ref.id, stamp(ref.at)]));
  const releaseRows = [
    ...([['untested', advice.untested], ['found', advice.found]] as const).flatMap(([part, list]) => list.flatMap((one) => evidenceRows(adviceSay(locale, part), weightLabel(locale, one.weight), adviceReason(locale, one, advice), one.evidence))),
    [answer, w('answer'), '', answerMeans(locale, advice.answer), versionLine(locale, advice), '', stamp(advice.version?.at)] satisfies Cell[],
    ...(advice.passed.length > 0 ? evidenceRows(adviceSay(locale, 'counts'), '', '', advice.passed) : []),
  ];
  const strictRows = mine(ws.ledger.log).map((one): Cell[] => [one.title, strictWhat(locale, one), one.was ? strictChecks(locale, one.was).join('\n') : '', strictChecks(locale, one.now).join('\n'), one.suite.checks, one.suite.exact, one.suite.absent, one.suite.skipped, stamp(one.at)]);
  const cols = (...keys: Word[]): string[] => keys.map(w);
  return {
    cases: clean({ name: w('cases'), columns: cols('case', 'kind', 'feature', 'reqs', 'priority', 'before', 'stepNo', 'action', 'expected', 'lastResult', 'when'), rows: caseRows }),
    sessions: clean({ name: w('sessions'), columns: cols('session', 'case', 'state', 'started', 'stepNo', 'action', 'expected', 'result', 'source', 'note', 'picture', 'when'), rows: sessionRows }),
    bugs: clean({ name: w('bugs'), columns: cols('id', 'what', 'state', 'severity', 'found', 'feature', 'steps', 'expected', 'evidence', 'times', 'first', 'last'), rows: bugRows }),
    tests: clean({ name: w('tests'), columns: cols('test', 'feature', 'reqs', 'lastResult', 'source', 'why', 'when', 'runs', 'fromBug', 'personas', 'failures', 'twins', 'trust', 'trustWhy', 'trustNext'), rows: testRows }),
    requirements: clean({ name: w('requirements'), columns: cols('feature', 'ref', 'requirement', 'autoTests', 'manualCases', 'critic'), rows: requirementRows }),
    checks: clean({ name: w('checks'), columns: cols('check', 'page', 'width', 'result', 'why', 'problems', 'when'), rows: checkRows }),
    heals: clean({ name: w('heals'), columns: cols('test', 'oldName', 'newName', 'decision', 'review', 'when'), rows: healRows }),
    release: clean({ name: w('release'), columns: cols('answer', 'part', 'weight', 'reason', 'evidence', 'id', 'when'), rows: releaseRows }),
    situations: clean({ name: w('situations'), columns: cols('situation', 'readAs', 'result', 'why'), rows: situationsOf(ws, appId).map(({ one, is }): Cell[] => [one.text, one.condition ? conditionText(locale, one.condition) : '', situationLabel(locale, is.state), situationWhy(locale, is).join('\n')]) }),
    strictness: clean({ name: w('strictness'), columns: cols('test', 'happened', 'checksWas', 'checksNow', 'suiteChecks', 'suiteExact', 'suiteAbsent', 'suiteSkipped', 'when'), rows: strictRows }),
  };
}
