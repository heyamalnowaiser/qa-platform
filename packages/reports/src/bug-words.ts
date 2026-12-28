import type { Locale, Result } from '@qa/core';
import { savedBugAnswer, standingOf, type BugAnswer, type SavedTest } from '@qa/workspace';
import { pick, resultLabel, type Pair } from './words';

/** What a run says about the bug report a test was made from: one wording for the page, the files, the command line and MCP. */
const LABEL: Record<BugAnswer, Pair> = {
  reproduced: ['Bug reproduced', 'المشكلة ظهرت'],
  'other-failure': ['Failed in another way', 'فشل بشكل ثاني'],
  'not-reproduced': ['Did not reproduce', 'المشكلة ما ظهرت'],
  fixed: ['Fixed', 'انحلّت'],
  undecided: ['No answer yet', 'ما فيه جواب بعد'],
};
const WHY: Record<BugAnswer, Pair> = {
  reproduced: ['What should happen did not happen, so the bug is there. This test passes once it is fixed.', 'اللي المفروض يصير ما صار، يعني المشكلة موجودة. هذا الاختبار ينجح إذا انحلّت.'],
  'other-failure': ['It failed, but the text the report speaks of was not on the screen. It may be the same bug or another one: someone has to look.', 'فشل، لكن النص اللي يذكره البلاغ ما كان على الشاشة. ممكن نفس المشكلة وممكن غيرها: لازم أحد يشوف.'],
  'not-reproduced': ['The test passed, but the bug was never seen with these steps. This is not a success: the report may miss a step, the bug may need other data, or it was fixed before.', 'الاختبار نجح، لكن المشكلة ما ظهرت ولا مرة بهذي الخطوات. هذا مو نجاح: ممكن البلاغ ناقصه خطوة، أو المشكلة تحتاج بيانات ثانية، أو انحلّت قبل.'],
  fixed: ['The same steps showed the bug before, and now what should happen does happen. Closing the issue is up to you.', 'نفس الخطوات أظهرت المشكلة قبل، والحين صار اللي المفروض يصير. إغلاق المشكلة بيدك.'],
  undecided: ['The run gave no verdict, so nothing is known about the bug.', 'التشغيل ما وصل لحكم، فما نعرف شيء عن المشكلة.'],
};
/** The colour of the stamp follows the result it counts with. */
export const BUG_TONE: Record<BugAnswer, Result> = { reproduced: 'failed', 'other-failure': 'failed', 'not-reproduced': 'inconclusive', fixed: 'passed', undecided: 'inconclusive' };
const NEVER: Pair = ['Never run', 'ما اشتغل'];
const CHANGED: Pair = ['Not run since its steps changed', 'ما اشتغل من بعد ما تغيّرت خطواته'];
/** Where a saved test stands, in words: what became of the bug it was made from, its last result, or that it has not run as it is now. */
export function standingLabel(locale: Locale, saved: Pick<SavedTest, 'fromBug' | 'lastRun' | 'test' | 'typed'>): string {
  const is = standingOf(saved);
  if (is === null || is === 'changed') return pick(is ? CHANGED : NEVER, locale);
  const bug = savedBugAnswer(saved);
  return bug ? bugAnswerLabel(locale, bug) : resultLabel(locale, is);
}
export const bugAnswerLabel = (locale: Locale, answer: BugAnswer): string => pick(LABEL[answer], locale);
export const bugAnswerWhy = (locale: Locale, answer: BugAnswer): string => pick(WHY[answer], locale);
