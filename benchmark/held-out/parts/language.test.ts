import { runSet } from '../../../apps/web/src/corpus/fresh/judge';
import { profileById, shippedMap } from '../../../apps/web/src/profiles';
import { isCheck } from '@qa/core';
import { lexiconFromMap, stepSignature, understand, type DraftStep } from '@qa/language';
import { suggestScenarios } from '@qa/scenarios';
import { scored } from '../harness/guard';
import { references, save, sentences, token, type Reference } from '../harness/set';

/**
 * Sentences: judged by the project's own mechanical judge (corpus/fresh/judge.ts), unchanged, so the number can be
 * compared with the earlier first-run scores. "understood" and "asked-right" are correct; everything else is not.
 * One equal reading is accepted, decided before the run: a field the sentence leaves empty may be emptied or not touched.
 */
scored('engine', 'sentences', () => {
  const list = sentences();
  const untouched = runSet(list.map((s) => (s.want.kind === 'run' ? { ...s, want: { ...s.want, steps: s.want.steps.filter((step) => !step.endsWith('=<empty>')) } } : s)));
  const outcomes = runSet(list).map((o, i) => (o.verdict !== 'understood' && untouched[i]?.verdict === 'understood' ? untouched[i] : o));
  save('language.json', outcomes.map((o, i) => ({ ...o, set: list[i]?.set })));
});

/** `*` in a reference stands for any text that is not empty; letter case matters; amounts are compared as numbers. */
function same(want: string, got: string): boolean {
  const pattern = new RegExp(`^${want.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`);
  if (pattern.test(got)) return true;
  if (!want.startsWith('value:') || !got.startsWith('value:')) return false;
  const [a, b] = [token(want), token(got)];
  const n = [a.value, b.value].map((v) => Number(/-?\d+(?:\.\d+)?/.exec(v)?.[0] ?? NaN));
  return a.name === b.name && (a.value === '*' || n[0] === n[1]);
}

interface Suggested { id: string; category: string; sentence: string; actions: string[]; checks: string[] }

/**
 * A reference scenario is covered when one suggestion performs its essential actions in order, none of its excluded
 * ones, and shares at least one check with it (a check the suggestion proposes as an assumption counts).
 * `actionsOnly` is the looser reading: the same actions, whatever is checked.
 */
function match(ref: Reference, list: Suggested[]): { covered: boolean; actionsOnly: boolean; by?: string } {
  if (ref.do.length === 0) {
    const hit = list.find((s) => (ref.words ?? []).length > 0 && (ref.words ?? []).every((group) => group.some((word) => s.sentence.toLowerCase().includes(word.toLowerCase()))));
    return { covered: !!hit, actionsOnly: !!hit, ...(hit ? { by: hit.sentence } : {}) };
  }
  const acts = list.filter((s) => {
    let at = 0;
    for (const action of s.actions) if (at < ref.do.length && same(ref.do[at] as string, action)) at++;
    return at === ref.do.length && !(ref.not ?? []).some((banned) => s.actions.some((action) => same(banned, action)));
  });
  const hit = acts.find((s) => s.checks.some((check) => ref.check.some((want) => same(want, check))));
  return { covered: !!hit, actionsOnly: acts.length > 0, ...(hit ? { by: hit.sentence } : {}) };
}

scored('engine', 'scenario suggestions', () => {
  const suggested = (['dukkan', 'mawid'] as const).map((app) => {
    const profile = profileById(app);
    const map = shippedMap(app, 'en');
    if (!map) throw new Error(`no map for ${app}`);
    const list = suggestScenarios(profile, map, 'en').map((s): Suggested => {
      const u = understand(s.sentence, { profile, lexicon: lexiconFromMap(map), locale: 'en' });
      const steps: DraftStep[] = s.steps ?? [...u.parts.flatMap((part) => (part.status === 'ok' ? part.steps : [])), ...(u.assumption?.steps ?? [])];
      const checks = steps.filter((step) => isCheck({ ...step, id: '' } as Parameters<typeof isCheck>[0]));
      return { id: s.id, category: s.category, sentence: s.sentence, actions: steps.filter((step) => step.kind === 'click' || step.kind === 'fill').map((step) => stepSignature(step)), checks: checks.map((step) => stepSignature(step)) };
    });
    return { app, list };
  });
  save('scenarios.json', {
    suggested: suggested.map(({ app, list }) => ({ app, count: list.length, list })),
    references: references().map((ref) => ({ id: ref.id, app: ref.app, category: ref.category, title: ref.title, ...match(ref, suggested.find((s) => s.app === ref.app)?.list ?? []) })),
  });
});
