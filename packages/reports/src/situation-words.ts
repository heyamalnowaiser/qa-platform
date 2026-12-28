import { describeValue, type Locale } from '@qa/core';
import { stateOfSituation, type Condition, type Situation, type SituationState, type Unread } from '@qa/situations';
import { speaksFor, type Workspace } from '@qa/workspace';
import { stamp } from './tables';
import { fill, pick, type Pair } from './words';

/** The must-reach situations in plain words, for the page, the files, the command line and MCP. */

const STATE: Record<SituationState['state'], Pair> = {
  reached: ['Reached', 'وصلنا لها'],
  never: ['Never reached', 'ما وصلنا لها أبداً'],
  'no-run': ['Not looked for yet', 'ما دوّرنا عليها للحين'],
  unread: ['Cannot be checked', 'ما تنفحص'],
};
const UNREAD: Record<Unread, Pair> = {
  'not-understood': ['I did not understand it, so no run looks for it. Put the text that must appear between quotes, for example: "This coupon has expired" is visible.', 'ما فهمتها، فما فيه تشغيل يدوّر عليها. حطي النص اللي لازم يطلع بين علامتين، مثل: "الكوبون منتهي" ظاهر.'],
  action: ['This is something to do, not something to see. Write what is on the screen when it has happened.', 'هذا شي ينعمل، مو شي ينشاف. اكتبي وش يكون على الشاشة لما يصير.'],
  absence: ['That something is not there is true on almost every page, so it says nothing. Write what must appear.', 'عدم وجود شي صحيح في كل الصفحات تقريباً، فما يعني شي. اكتبي وش اللي لازم يطلع.'],
  judgement: ['Only a person can judge this. Write an exact text, value or page.', 'هذا ما يحكم عليه إلا شخص. اكتبي نص أو قيمة أو صفحة بالضبط.'],
  several: ['These are several situations. Write each one on a line of its own.', 'هذي أكثر من حالة. اكتبي كل وحدة في سطر لحالها.'],
  secret: ['It holds a password, so it is not looked for.', 'فيها كلمة مرور، فما ندوّر عليها.'],
};
const W = {
  title: ['Situations the tests must reach', 'حالات لازم توصل لها الاختبارات'],
  text: ['Looks for the text "{text}" on the screen.', 'يدوّر على النص "{text}" على الشاشة.'],
  value: ['Looks for "{label}" showing {value}.', 'يدوّر على "{label}" وقيمته {value}.'],
  page: ['Looks for the page {path} being open.', 'يدوّر على الصفحة {path} تكون مفتوحة.'],
  by: ['By "{title}", after step {step}, {at}', 'عن طريق "{title}"، بعد الخطوة {step}، {at}'],
  never: ['The last runs of {runs} saved test(s) looked for it after every step. None saw it.', 'آخر تشغيل لـ {runs} اختبار محفوظ دوّر عليها بعد كل خطوة. ما أحد شافها.'],
  noRun: ['Run the saved tests. A run from before the situation was written says nothing about it.', 'شغّلي الاختبارات المحفوظة. التشغيل اللي قبل كتابة الحالة ما يقول عنها شي.'],
  counts: ['Reached: {reached}. Never reached: {never}. Not looked for yet: {open}. Cannot be checked: {unread}.', 'وصلنا لها: {reached}. ما وصلنا لها أبداً: {never}. ما دوّرنا عليها للحين: {open}. ما تنفحص: {unread}.'],
  limits: ['A run looks once, right after each step. Something that shows only for a moment between two steps can be missed. Reached means that it was on the screen, not that a check was made on it.', 'التشغيل يطالع مرة وحدة بعد كل خطوة. الشي اللي يطلع لحظة بين خطوتين ممكن يفوت. ووصلنا لها يعني كانت على الشاشة، مو إن فيه تحقق عليها.'],
} as const satisfies Record<string, Pair>;

export const situationSay = (locale: Locale, key: keyof typeof W, params: Record<string, string | number> = {}): string => fill(pick(W[key], locale), params);
export const situationLabel = (locale: Locale, state: SituationState['state']): string => pick(STATE[state], locale);
export const unreadWhy = (locale: Locale, why: Unread): string => pick(UNREAD[why], locale);

/** How the words were read, so that the user can see a wrong reading. */
export function conditionText(locale: Locale, condition: Condition): string {
  if (condition.kind === 'text') return situationSay(locale, 'text', { text: condition.text });
  if (condition.kind === 'value') return situationSay(locale, 'value', { label: condition.label, value: describeValue(condition.expected) });
  return situationSay(locale, 'page', { path: `/${condition.path}${condition.hash === undefined ? '' : `#${condition.hash}`}` });
}

export const situationsOf = (ws: Workspace, appId: string): Array<{ one: Situation; is: SituationState }> => {
  const runs = ws.tests.filter((test) => test.appId === appId).flatMap((test) => (test.lastRun && speaksFor(test, test.lastRun) !== 'no' ? [{ testId: test.id, title: test.title, at: test.lastRun.at, looked: test.lastRun.looked }] : []));
  return ws.situations.filter((one) => one.appId === appId).map((one) => ({ one, is: stateOfSituation(one, runs) }));
};

export function situationWhy(locale: Locale, is: SituationState): string[] {
  if (is.state === 'reached') return is.by.map((one) => situationSay(locale, 'by', { title: one.title, step: one.step, at: stamp(one.at) }));
  if (is.state === 'never') return [situationSay(locale, 'never', { runs: is.runs })];
  return [is.state === 'no-run' ? situationSay(locale, 'noRun') : unreadWhy(locale, is.why)];
}

export function situationCounts(locale: Locale, list: ReadonlyArray<{ is: SituationState }>): string {
  const count = (state: SituationState['state']): number => list.filter((one) => one.is.state === state).length;
  return situationSay(locale, 'counts', { reached: count('reached'), never: count('never'), open: count('no-run'), unread: count('unread') });
}

export function situationLines(locale: Locale, ws: Workspace, appId: string): string[] {
  const list = situationsOf(ws, appId);
  if (list.length === 0) return [];
  return [situationSay(locale, 'title'), situationCounts(locale, list), ...list.map(({ one, is }) => `- ${situationLabel(locale, is.state)}: ${one.text}. ${situationWhy(locale, is).join(' ')}`)];
}
