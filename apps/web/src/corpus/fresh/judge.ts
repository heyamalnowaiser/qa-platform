import type { Locale } from '@qa/core';
import { lexiconFromMap, signature, stepSignature, understand, type DraftStep, type Understanding } from '@qa/language';
import { profileById, shippedMap } from '../../profiles';

/**
 * FRESH sentence sets: the honest first-try score of the language engine.
 *
 * The rules, fixed before any set was written:
 *  - A set is written by someone who has not seen the engine, together with what
 *    each sentence should mean (`want`). It is committed before it is run.
 *  - It is run ONCE. That first result is stored next to the set and never changes.
 *  - After the engine has been fixed against a set, that set is only a regression
 *    check. Its score is never published as "new sentences" again.
 *  - This is not the Stage 3 held-out benchmark, which lives elsewhere and is never tuned against.
 *
 * How a reading is judged, mechanically (no human opinion at scoring time):
 *  - `want.kind = 'ask'`: the sentence is too vague or ambiguous; asking is the right answer.
 *  - `want.kind = 'goal'`: a broad request ("test the cart"); the engine should offer ideas, not run.
 *  - `want.kind = 'run'`: `steps` are what the sentence says, in order, written like
 *    `stepSignature` writes them (click:<name>, fill:<field>=<value>, open:<page id>,
 *    see:<text>, nosee:<text>, value:<label>=<number> [unit]).
 *      * Every wanted step must be there, in that order.
 *      * The engine may open pages by itself, and may put a recorded way in front so the
 *        app can reach a control (it then always waits for one confirming click).
 *        Any other press or typing that was not wanted is a wrong reading.
 *      * The checks must be exactly the wanted checks: none missing, none invented.
 *      * `end: 'look'`: the person wants to see what happens; the engine must show the result for judging.
 *      * `end: 'refused' | 'works'`: the engine must expect that, or leave the result to the person. Expecting the opposite is wrong.
 *      * `without`: steps that must not happen at all ("without logging in").
 *  - A wrong reading that would start by itself is "misread-ran": the worst case, and the count that must be 0.
 */
export type Want =
  | { kind: 'ask' }
  | { kind: 'goal'; page?: string }
  | { kind: 'run'; steps: string[]; end?: 'look' | 'refused' | 'works'; without?: string[]; askOk?: boolean };

export interface FreshSentence {
  id: string;
  app: 'dukkan' | 'mawid';
  locale: Locale;
  text: string;
  want: Want;
}

export type FreshVerdict = 'understood' | 'asked-right' | 'asked-needlessly' | 'wrong-not-run' | 'misread-ran';

export interface FreshOutcome {
  id: string;
  app: string;
  locale: Locale;
  text: string;
  got: string;
  verdict: FreshVerdict;
  /** Understood, but one confirming click is needed before it runs. */
  confirm: boolean;
  /** Understood, and the result is shown to the person to judge. */
  judged: boolean;
  why?: string;
}

/** Values the profile's own flows type into each field: the "right" ones. */
function rightValues(appId: string, locale: Locale): Map<string, string> {
  const out = new Map<string, string>();
  for (const macro of profileById(appId).macros ?? []) {
    for (const sentence of macro.steps?.[locale] ?? []) {
      const quoted = [...sentence.matchAll(/"([^"]*)"/g)].map((m) => m[1] ?? '');
      if (quoted.length === 2 && quoted[1] && !out.has(quoted[1])) out.set(quoted[1], quoted[0] ?? '');
    }
  }
  return out;
}

const NUMBER = /-?\d+(?:\.\d+)?/;

function sameToken(want: string, got: string, right: Map<string, string>): boolean {
  if (want === got) return true;
  const w = /^(fill|value):(.+?)=(.*)$/s.exec(want);
  const g = /^(fill|value):(.+?)=(.*)$/s.exec(got);
  if (!w || !g || w[1] !== g[1] || w[2] !== g[2]) return false;
  const wanted = w[3] ?? '';
  const typed = g[3] ?? '';
  if (w[1] === 'value') {
    const a = NUMBER.exec(wanted);
    const b = NUMBER.exec(typed);
    return !!a && !!b && Number(a[0]) === Number(b[0]);
  }
  const correct = right.get(w[2] ?? '');
  if (wanted === '<empty>') return typed === '';
  if (wanted === '<wrong>') return typed !== '' && typed !== correct;
  if (correct !== undefined && wanted === '<upper>') return typed === correct.toUpperCase();
  if (correct !== undefined && wanted === '<lower>') return typed === correct.toLowerCase();
  if (correct !== undefined && wanted === '<spaced>') return typed !== correct && typed.trim() === correct;
  return false;
}

const isCheckToken = (token: string): boolean => /^(see|nosee|value):/.test(token);
const isActToken = (token: string): boolean => /^(click|fill):/.test(token);

interface Flat {
  token: string;
  inferred: boolean;
}

function flatten(u: Understanding): Flat[] {
  const out: Flat[] = [];
  for (const part of u.parts) {
    if (part.status !== 'ok') continue;
    part.steps.forEach((step: DraftStep, i) => out.push({ token: stepSignature(step), inferred: i < (part.reachSteps ?? 0) }));
  }
  return out;
}

export function judge(u: Understanding, want: Want, appId: string): { verdict: FreshVerdict; why?: string } {
  const runsAlone = u.kind === 'test' && u.ready && !u.needsConfirm && !u.assumption;
  const asked = u.kind === 'empty' || (u.kind === 'test' && !u.ready);
  const wrong = (why: string): { verdict: FreshVerdict; why: string } => ({ verdict: runsAlone ? 'misread-ran' : 'wrong-not-run', why });

  if (want.kind === 'ask') return asked ? { verdict: 'asked-right' } : wrong('it should have asked');
  if (want.kind === 'goal') {
    if (u.kind === 'goal') return want.page === undefined || u.goal?.pageId === want.page ? { verdict: 'understood' } : wrong(`ideas for the wrong place: ${u.goal?.pageId ?? 'whole app'}`);
    return asked ? { verdict: 'asked-needlessly', why: 'a broad request; it should offer ideas' } : wrong('a broad request; it should offer ideas, not steps');
  }
  if (asked) return want.askOk ? { verdict: 'asked-right' } : { verdict: 'asked-needlessly' };
  if (u.kind === 'goal') return wrong('offered ideas instead of doing what was said');

  const right = rightValues(appId, u.locale);
  const flat = flatten(u);
  const assumed = (u.assumption?.steps ?? []).map((step) => stepSignature(step));
  for (const banned of want.without ?? []) {
    if ([...flat.map((f) => f.token), ...assumed].some((token) => sameToken(banned, token, right))) return wrong(`did what it was told to leave out: ${banned}`);
  }
  // Every wanted step, in order.
  const used = new Set<number>();
  let from = 0;
  for (const token of want.steps) {
    let at = -1;
    for (let i = from; i < flat.length; i++) {
      if (sameToken(token, flat[i]?.token ?? '', right)) {
        at = i;
        break;
      }
    }
    if (at < 0) return wrong(`missing or out of order: ${token}`);
    used.add(at);
    from = at + 1;
  }
  // Nothing else is pressed or typed, except a recorded way put in front (which waits for a confirming click).
  for (let i = 0; i < flat.length; i++) {
    const step = flat[i];
    if (!step || used.has(i)) continue;
    if (isCheckToken(step.token)) return wrong(`a check nobody asked for: ${step.token}`);
    if (isActToken(step.token) && !(step.inferred && u.needsConfirm)) return wrong(`an action nobody asked for: ${step.token}`);
  }
  const expects = u.parts.flatMap((part) => (part.status === 'ok' && part.expects ? [part.expects] : []));
  const stated = [...expects, ...(u.assumption ? [u.assumption.kind === 'worked' ? 'works' : 'refused'] : [])];
  if (want.end === 'look' && !u.needsJudgement && !u.assumption) return wrong('the result is not shown for judging');
  if (want.end === 'refused' || want.end === 'works') {
    const opposite = want.end === 'refused' ? 'works' : 'refused';
    if (stated.includes(opposite)) return wrong(`expects the opposite: ${opposite}`);
    const hasCheck = want.steps.some(isCheckToken);
    if (!stated.includes(want.end) && !u.needsJudgement && !hasCheck) return wrong('the expected result was lost');
  }
  return { verdict: 'understood' };
}

export function runSet(sentences: readonly FreshSentence[]): FreshOutcome[] {
  return sentences.map((sentence) => {
    const profile = profileById(sentence.app);
    const map = shippedMap(sentence.app, sentence.locale);
    const u = understand(sentence.text, map ? { profile, lexicon: lexiconFromMap(map), locale: sentence.locale } : { profile, locale: sentence.locale });
    const result = judge(u, sentence.want, sentence.app);
    const outcome: FreshOutcome = {
      id: sentence.id,
      app: sentence.app,
      locale: sentence.locale,
      text: sentence.text,
      got: signature(u),
      verdict: result.verdict,
      confirm: result.verdict === 'understood' && u.kind === 'test' && (u.needsConfirm || !!u.assumption),
      judged: result.verdict === 'understood' && u.kind === 'test' && u.needsJudgement,
    };
    if (result.why) outcome.why = result.why;
    return outcome;
  });
}

export interface FreshScore {
  total: number;
  understood: number;
  askedRight: number;
  askedNeedlessly: number;
  wrongNotRun: number;
  misreadRan: number;
  /** Handled correctly: understood, or asked where asking was right. */
  handled: number;
  rate: number;
}

export function scoreSet(outcomes: readonly FreshOutcome[]): FreshScore {
  const count = (verdict: FreshVerdict): number => outcomes.filter((o) => o.verdict === verdict).length;
  const understood = count('understood');
  const askedRight = count('asked-right');
  const handled = understood + askedRight;
  return {
    total: outcomes.length,
    understood,
    askedRight,
    askedNeedlessly: count('asked-needlessly'),
    wrongNotRun: count('wrong-not-run'),
    misreadRan: count('misread-ran'),
    handled,
    rate: outcomes.length === 0 ? 0 : Math.round((handled / outcomes.length) * 1000) / 10,
  };
}

/** Names in a `want` that do not exist in the app. Checked before a set is run, without reading anything through the engine. */
export function invalidWants(sentences: readonly FreshSentence[]): string[] {
  const problems: string[] = [];
  for (const sentence of sentences) {
    if (sentence.want.kind !== 'run') continue;
    const profile = profileById(sentence.app);
    const map = shippedMap(sentence.app, sentence.locale);
    if (!map) {
      problems.push(`${sentence.id}: no map for ${sentence.app}/${sentence.locale}`);
      continue;
    }
    const lex = lexiconFromMap(map);
    const buttons = new Set([...lex.buttons, ...(lex.expectedButtons ?? [])]);
    const fields = new Set(lex.fields.map((f) => f.name));
    const texts = new Set([...lex.texts, ...lex.buttons]);
    for (const token of [...sentence.want.steps, ...(sentence.want.without ?? [])]) {
      const m = /^(open|click|fill|see|nosee|value):(.*)$/s.exec(token);
      const body = m?.[2] ?? '';
      const name = body.includes('=') && (m?.[1] === 'fill' || m?.[1] === 'value') ? body.slice(0, body.lastIndexOf('=')) : body;
      const ok =
        !!m &&
        ((m[1] === 'open' && profile.pages.some((p) => p.id === body)) ||
          (m[1] === 'click' && buttons.has(body)) ||
          (m[1] === 'fill' && fields.has(name)) ||
          ((m[1] === 'see' || m[1] === 'nosee') && texts.has(body)) ||
          (m[1] === 'value' && lex.valueLabels.includes(name) && NUMBER.test(body.slice(name.length + 1))));
      if (!ok) problems.push(`${sentence.id}: "${token}" names nothing in ${sentence.app}/${sentence.locale}`);
    }
  }
  return problems;
}
