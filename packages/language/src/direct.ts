import type { AppProfile, Locale, Step, TestCase } from '@qa/core';
import { pagePath } from '@qa/core';
import { stableId, stepSignature, type DraftStep } from './understand';

/**
 * A test built from steps that are already exact: picked from lists in the no-typing builder,
 * or carried by a suggestion. No sentence is read here, so nothing can be misread.
 */
export function testFromSteps(profile: AppProfile, locale: Locale, drafts: readonly DraftStep[], source: string, title?: string): TestCase | null {
  if (drafts.length === 0) return null;
  const steps = drafts.map((draft, i) => ({ ...draft, id: `s${i + 1}` }) as Step);
  return {
    id: stableId(`${profile.id}|${locale}|steps|${drafts.map((step) => stepSignature(step)).join('>')}`),
    title: title ?? (source.length > 70 ? `${source.slice(0, 67)}...` : source),
    locale,
    appId: profile.id,
    startPath: pagePath(profile, profile.startPageId, locale),
    source,
    steps,
  };
}
