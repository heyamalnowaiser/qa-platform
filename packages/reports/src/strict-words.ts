import type { Locale } from '@qa/core';
import { openDrops, totalsOf, type CheckLevel, type Drop, type StrictEntry, type Strictness, type Totals, type Workspace } from '@qa/workspace';
import { stamp } from './tables';
import { fill, pick, type Pair } from './words';

/** The strictness ledger in plain words, for the page, the files, the command line and MCP. */

const DROP: Record<Drop, Pair> = {
  removed: ['the test was deleted', 'الاختبار انحذف'],
  skipped: ['the test no longer runs by itself', 'الاختبار ما عاد يشتغل لحاله'],
  'fewer-checks': ['it has fewer checks', 'صارت تحققاته أقل'],
  'less-specific': ['a check became less specific', 'فيه تحقق صار أقل دقة'],
  'only-absence': ['it now only checks that something is not there', 'صار يتحقق بس من عدم وجود شي'],
};
const KIND: Record<StrictEntry['kind'], Pair> = {
  start: ['No earlier record. Counting starts here.', 'ما فيه سجل أقدم. العد يبدأ من هنا.'],
  new: ['New test', 'اختبار جديد'],
  change: ['Changed, not weaker', 'تغيّر، وما ضعف'],
  drop: ['Weaker', 'ضعف'],
  back: ['As strict as before again', 'رجع بنفس صرامته'],
};
const LEVEL: Record<CheckLevel, Pair> = { exact: ['must be exactly', 'لازم يكون بالضبط'], shown: ['must be visible', 'لازم يظهر'], absent: ['must not be visible', 'لازم ما يظهر'] };
const W = {
  title: ['How strict are the tests?', 'وش مدى صرامة الاختبارات؟'],
  about: ['Every change of a saved test is written down here. When a test gets weaker, it stays open until a person accepts it or the test is as strict as before.', 'كل تغيير على اختبار محفوظ ينكتب هنا. إذا ضعف اختبار، يبقى مفتوح لين يقبله شخص أو يرجع الاختبار بنفس صرامته.'],
  totals: ['{tests} tests, {skipped} of them not run automatically. {checks} checks: {exact} compare an exact value, {absent} only look for what must not be there. Tests with nothing but such checks: {onlyAbsent}.', '{tests} اختبار، منها {skipped} ما تشتغل آلياً. {checks} تحقق: {exact} تقارن قيمة بالضبط، و{absent} تتأكد بس من عدم وجود شي. اختبارات كل تحققاتها من هذا النوع: {onlyAbsent}.'],
  open: ['Got weaker and nobody accepted it: {n}', 'ضعفت وما أحد قبلها: {n}'],
  none: ['No drop is waiting.', 'ما فيه ضعف ينتظر قرار.'],
  accepted: ['A person accepted it, {at}.', 'قبله شخص، {at}.'],
  before: ['Before', 'قبل'],
  after: ['Now', 'الحين'],
  noChecks: ['no checks', 'بدون تحققات'],
  gone: ['the test is gone', 'الاختبار مو موجود'],
  trend: ['All changes, newest first', 'كل التغييرات، الأحدث أول'],
  checks: ['{n} checks', '{n} تحقق'],
  limits: ['It counts checks and compares their kind and words. It cannot tell whether a check looks at the right thing. A text replaced by other words counts as changed, not as weaker.', 'يعد التحققات ويقارن نوعها وكلامها. ما يقدر يعرف هل التحقق على الشي الصحيح. وإذا تبدل النص بكلام ثاني ينحسب تغيير، مو ضعف.'],
} as const satisfies Record<string, Pair>;

export const strictSay = (locale: Locale, key: keyof typeof W, params: Record<string, string | number> = {}): string => fill(pick(W[key], locale), params);
export const dropLabel = (locale: Locale, drop: Drop): string => pick(DROP[drop], locale);
export const strictKind = (locale: Locale, kind: StrictEntry['kind']): string => pick(KIND[kind], locale);
export const totalsLine = (locale: Locale, totals: Totals): string => strictSay(locale, 'totals', { ...totals });

/** Every check of a state in one line each. */
export function strictChecks(locale: Locale, one: Strictness | null): string[] {
  if (!one) return [strictSay(locale, 'gone')];
  return one.checks.length === 0 ? [strictSay(locale, 'noChecks')] : one.checks.map((check) => `${pick(LEVEL[check.level], locale)}: ${check.text}`);
}

/** What happened, in one sentence. */
export function strictWhat(locale: Locale, entry: StrictEntry): string {
  const comma = locale === 'ar' ? '، ' : ', ';
  return [`${strictKind(locale, entry.kind)}${entry.drops.length > 0 ? `: ${entry.drops.map((one) => dropLabel(locale, one)).join(comma)}.` : ''}`, ...(entry.acceptedAt === undefined ? [] : [strictSay(locale, 'accepted', { at: stamp(entry.acceptedAt) })])].join(' ');
}

export function strictLines(locale: Locale, ws: Workspace, appId: string): string[] {
  const totals = totalsOf(ws.tests, appId);
  const open = openDrops(ws, appId);
  if (totals.tests === 0 && open.length === 0) return [];
  return [strictSay(locale, 'title'), totalsLine(locale, totals), open.length > 0 ? strictSay(locale, 'open', { n: open.length }) : strictSay(locale, 'none'), ...open.map((one) => `- ${one.testId}: ${one.title}. ${strictWhat(locale, one)}`)];
}
