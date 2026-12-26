import type { Locale } from '@qa/core';
import type { HealDecision, HealReview, HealStats } from '@qa/workspace';
import { pick, type Pair } from './words';

/** The user's own repairs in words. The two numbers always stand together, each with how many it was counted on. */

const DECIDED: Record<HealDecision, Pair> = { waiting: ['Waiting for you', 'تنتظرك'], accepted: ['Accepted', 'مقبول'], rejected: ['Rejected', 'مرفوض'] };
const REVIEWED: Record<HealReview | 'none', Pair> = { right: ['Right', 'صحيح'], wrong: ['Wrong element', 'عنصر غلط'], none: ['Not reviewed', 'ما تراجع'] };
export const healDecisionLabel = (locale: Locale, decision: HealDecision): string => pick(DECIDED[decision], locale);
export const healReviewLabel = (locale: Locale, review: HealReview | undefined): string => pick(REVIEWED[review ?? 'none'], locale);

export function healSummary(locale: Locale, stats: HealStats): string[] {
  if (stats.proposed === 0) return [pick(['No repair was ever proposed here, so there is nothing to say about repairs.', 'ما انقترح أي إصلاح هنا، فما فيه شيء ينقال عن الإصلاحات.'], locale)];
  const said = stats.right + stats.wrong;
  const lines: string[] = [
    pick([`Repairs proposed: ${stats.proposed}. Accepted: ${stats.accepted}, rejected: ${stats.rejected}, waiting: ${stats.waiting}.`, `الإصلاحات المقترحة: ${stats.proposed}. المقبول: ${stats.accepted}، المرفوض: ${stats.rejected}، ينتظر: ${stats.waiting}.`], locale),
    said === 0
      ? pick([`Known to be right: 0. Known to be wrong: 0. Nobody has reviewed any of the ${stats.proposed} yet, so the share of false repairs is not known.`, `المعروف إنه صحيح: 0. المعروف إنه غلط: 0. ما أحد راجع أي واحد من ${stats.proposed}، فنسبة الإصلاح الغلط غير معروفة.`], locale)
      : pick([`A person reviewed ${said} of ${stats.proposed}: right ${stats.right}, wrong ${stats.wrong}. Not reviewed: ${stats.notReviewed}; these are not counted as right.`, `راجع شخص ${said} من ${stats.proposed}: صحيح ${stats.right}، غلط ${stats.wrong}. ما تراجع: ${stats.notReviewed}؛ وهذي ما نحسبها صحيحة.`], locale),
  ];
  return lines;
}
