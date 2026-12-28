import { describeValue, isCheck, isKnownUnit, pagePath, type AppProfile, type Locale, type MacroDef, type Step, type TestCase, type ValueSpec } from '@qa/core';
import { candidate, CONFIDENT, idsOf, knownWords, resolveName, type GlossaryEntry, type GlossaryKind, type Lexicon, type MatchHow } from './lexicon';
import { alternatives, detectLocale, hasArabic, key, normalize, numberOf, numberWord, tokenize, type Token } from './text';
import { ACTION_CONCEPTS, conceptAt, FUNCTION_WORDS, isFiller, isFillerWord, KNOWN_WORDS, verbAt, WORDS, type VerbClass } from './vocab';
/**
 * Turns everyday Arabic or English into test steps for one app.
 *
 * It is a transparent rule engine, NOT AI, and must never be labelled as AI.
 * It reads a sentence in four moves:
 *   1. split it into actions (commas are optional; an attached "و" counts),
 *   2. find what each action is (open, click, type, check, or a flow the app profile knows),
 *   3. match the user's words to the real buttons, fields, pages and texts of the app,
 *   4. report exactly what it understood. Anything it is not sure of becomes one
 *      short question about that part only; the rest of the sentence is kept.
 * It never runs a guess silently.
 */
export type DraftStep = Step extends infer S ? (S extends Step ? Omit<S, 'id'> : never) : never;

export interface Match {
  said: string;
  matched: string;
  how: MatchHow;
  kind: 'button' | 'field' | 'text' | 'label' | 'page';
}

export type QuestionCode =
  | 'which-button'
  | 'which-field'
  | 'which-text'
  | 'which-label'
  | 'which-page'
  | 'which-feature'
  | 'unknown-words'
  | 'no-action'
  | 'what-value'
  | 'how-many'
  | 'count-out-of-range'
  | 'unsupported-check'
  | 'what-action';

export interface QuestionOption {
  label: string;
  /** Choosing this teaches the project glossary one entry. */
  glossary?: GlossaryEntry;
  /** Choosing this replaces the unclear part with these words. */
  rewritePart?: string;
}

export interface Question {
  code: QuestionCode;
  /** The words the question is about. */
  term: string;
  options: QuestionOption[];
  detail?: string;
}

export interface Override {
  field: string;
  /** "upper", "lower" and "spaced" type the right value written another way. */
  mode: 'wrong' | 'empty' | 'given' | 'upper' | 'lower' | 'spaced';
}

export type Part =
  | {
      status: 'ok';
      source: string;
      steps: DraftStep[];
      matches: Match[];
      macroId?: string;
      count?: number;
      overrides?: Override[];
      /** The user asked for a judgement ("is clear") or just to look ("see what happens"). */
      observe?: 'vague' | 'look';
      /** What the user expects of this action without naming a text: "make sure I can ...", "try ...". */
      intent?: Intent;
      /** A clause that only states an expectation ("it should refuse"); it has no steps of its own. */
      expects?: 'works' | 'refused';
      /** The same press the flow before it already makes ("log in and hit Log in"). */
      absorbed?: boolean;
      /** Steps were added in front so the app can reach this element; the user confirms them. */
      reach?: string;
      /** How many of this part's first steps were put in front that way. */
      reachSteps?: number;
      /** Something here is a reasoned guess, so the user confirms before anything runs. */
      guess?: boolean;
      /** A flow named only to say it has NOT happened ("before logging in"). */
      skips?: string;
      /** "twice", "3 times". */
      times?: number;
      /** A plain order ("click X", "type Y in Z"): it is done exactly as written. */
      literal?: boolean;
      /** The flow was named only by what is different in it ("leave the PIN empty"). */
      unnamed?: boolean;
    }
  | { status: 'question'; source: string; question: Question };

export type Intent = 'works' | 'refused' | 'look';

export interface Assumption {
  /** "refused": the app should refuse the action. "worked": the flow should succeed. */
  kind: 'refused' | 'worked';
  steps: DraftStep[];
  /** The user said it should work or be refused; only the exact text is the engine's proposal. */
  stated?: boolean;
}

export interface Goal {
  /** Undefined means the whole app. */
  pageId?: string;
  topic: string;
}

export interface Understanding {
  locale: Locale;
  source: string;
  kind: 'test' | 'goal' | 'empty';
  parts: Part[];
  goal?: Goal;
  /** An expected result the user did not state. It is only used if the user confirms it. */
  assumption?: Assumption;
  /** Every part was understood. */
  ready: boolean;
  /** Some words were matched by a close guess; the user must confirm before running. */
  needsConfirm: boolean;
  /** The run will show what happened and ask the user to judge it. */
  needsJudgement: boolean;
  /** Flows the user asked to leave out ("without logging in"). */
  skipped?: string[];
}

export interface UnderstandContext {
  profile: AppProfile;
  lexicon?: Lexicon;
  glossary?: readonly GlossaryEntry[];
  locale?: Locale;
}

interface Fill {
  field: string;
  value: string;
}

interface Phrase {
  ids: Set<string>;
  verbs: Set<string>;
  hasCount: boolean;
  fixedCount?: number;
}

interface Prepared {
  def: MacroDef;
  phrases: Phrase[];
  fills: Fill[];
  /** The presses of the fixed part of the flow, to recognise the flow inside a recorded way. */
  clicks: string[];
  /** The presses of the counted part ("add {n} items"). */
  eachClicks: string[];
  allIds: Set<string>;
}

interface Ctx {
  profile: AppProfile;
  locale: Locale;
  lexicon?: Lexicon;
  glossary: readonly GlossaryEntry[];
  ignore: Set<string>;
  depth: number;
  macros: Prepared[];
  known: Set<string>;
  /** Flows the user asked to leave out ("without logging in"). */
  skipped: Set<string>;
  /** The thing the last press was about ("Dr. Lina"), so "cancel it" has a meaning. */
  recentItem?: string;
  /** The user described the starting state ("with an empty cart"): nothing may be prepared in front. */
  asIs?: boolean;
}

const SLOT = 'nslot';

function sourceOf(tokens: Token[]): string {
  return tokens.map((t) => (t.quote ? `"${t.raw}"` : t.raw)).join(' ');
}

function rawOf(tokens: Token[]): string {
  return tokens.map((t) => t.raw).join(' ');
}

const k = (t: Token): string => key(t.norm);
const inSet = (set: ReadonlySet<string>, t: Token | undefined): boolean => !!t && !t.quote && (set.has(t.norm) || set.has(k(t)));
/** Any way of saying "not": "isn't", "shouldn't", "neither", "ولا". */
const isNot = (t: Token | undefined): boolean => inSet(WORDS.not, t) || inSet(WORDS.cant, t) || inSet(WORDS.nor, t) || (!!t && !t.quote && (/^[a-z]+n't$/.test(t.norm) || (/^[\u0648\u0641]/.test(t.norm) && WORDS.negate.has(t.norm.slice(1)))));
/** A word that says what is seen of a thing, rather than naming it. */
const saysSeen = (t: Token | undefined): boolean => isNot(t) || inSet(WORDS.gone, t) || inSet(WORDS.shown, t);
/** Digits, in either script, or an address: a value typed as it is. */
const valueLike = (t: Token): boolean => /[\d@]/.test(t.norm);
/** "ويظهر", "وان", "ومو": the attached letter off, when what is left is a word of a check. */
function offAnd(t: Token): Token {
  if (t.quote || !/^[\u0648\u0641]/.test(t.norm)) return t;
  const rest: Token = { ...t, raw: t.raw.slice(1), norm: t.norm.slice(1) };
  return saysSeen(rest) || inSet(WORDS.that, rest) || inSet(WORDS.modal, rest) || inSet(WORDS.textNoun, rest) ? rest : t;
}
const fillerTok = (ctx: Ctx, t: Token | undefined): boolean => !!t && !t.quote && (isFillerWord(t.norm) || ctx.ignore.has(t.norm));

function question(tokens: Token[], code: QuestionCode, term: string, options: QuestionOption[] = [], detail?: string): Part {
  const q: Question = { code, term, options };
  if (detail !== undefined) q.detail = detail;
  return { status: 'question', source: sourceOf(tokens), question: q };
}

function glossaryOptions(ctx: Ctx, term: string, kind: GlossaryKind, values: string[], labelOf: (value: string) => string = (v) => v): QuestionOption[] {
  return values.slice(0, 4).map((value) => ({ label: labelOf(value), glossary: { term, locale: ctx.locale, kind, value } }));
}

/* ---------- Macros: flows the app profile knows, such as "log in" ---------- */

function phraseOf(text: string, count: number | undefined): Phrase {
  const tokens = tokenize(text.replace('{n}', ` ${SLOT} `));
  const norms = tokens.map((t) => t.norm);
  const ids = new Set<string>();
  const verbs = new Set<string>();
  const all = idsOf(tokens, new Set());
  all.forEach((id) => {
    if (id === SLOT || isFiller(id) || WORDS.towards.has(id)) return;
    ids.add(id);
    if (ACTION_CONCEPTS.has(id)) verbs.add(id);
  });
  const lead = verbAt(norms, 0);
  if (lead) {
    const first = all[0];
    if (first && ids.has(first) && !ACTION_CONCEPTS.has(first) && !/^[A-Z_]+$/.test(first)) verbs.add(first);
  }
  const phrase: Phrase = { ids, verbs, hasCount: norms.includes(SLOT) };
  if (count !== undefined) phrase.fixedCount = count;
  return phrase;
}

const preparedCache = new WeakMap<AppProfile, Map<Locale, Prepared[]>>();

function prepare(profile: AppProfile, locale: Locale): Prepared[] {
  let byLocale = preparedCache.get(profile);
  if (!byLocale) {
    byLocale = new Map();
    preparedCache.set(profile, byLocale);
  }
  const hit = byLocale.get(locale);
  if (hit) return hit;
  const made: Prepared[] = profile.macros.map((def) => {
    const phrases = def.phrases[locale].map((p) => phraseOf(p.text, p.count));
    const fills: Fill[] = [];
    const clicks: string[] = [];
    for (const sentence of [...(def.steps?.[locale] ?? []), ...(def.each?.[locale] ?? [])]) {
      for (const step of innerSteps(sentence, profile, locale, def.id)) if (step.kind === 'fill') fills.push({ field: step.target.name, value: step.value });
    }
    for (const sentence of def.steps?.[locale] ?? []) {
      for (const step of innerSteps(sentence, profile, locale, def.id)) if (step.kind === 'click') clicks.push(step.target.name);
    }
    const allIds = new Set<string>();
    for (const phrase of phrases) for (const id of phrase.ids) allIds.add(id);
    const eachClicks: string[] = [];
    for (const sentence of def.each?.[locale] ?? []) {
      for (const step of innerSteps(sentence, profile, locale, def.id)) if (step.kind === 'click') eachClicks.push(step.target.name);
    }
    return { def, phrases, fills, clicks, eachClicks, allIds };
  });
  byLocale.set(locale, made);
  return made;
}

/** Macro sentences are written in the strict quoted style, so they need no app map and no macros. */
function innerSteps(sentence: string, profile: AppProfile, locale: Locale, macroId: string): DraftStep[] {
  const ctx: Ctx = { profile, locale, glossary: [], ignore: new Set(), depth: 1, macros: [], known: new Set(), skipped: new Set() };
  const steps: DraftStep[] = [];
  for (const clause of segment(tokenize(sentence), ctx)) {
    const part = interpret(clause.tokens, ctx);
    if (part.status !== 'ok') throw new Error(`Macro "${macroId}" contains a sentence that is not understood: ${sentence}`);
    steps.push(...part.steps);
  }
  return steps;
}

function expandMacro(ctx: Ctx, macro: Prepared, count: number, source: string, overrides: Map<string, string>): DraftStep[] | { max: number } {
  const def = macro.def;
  const sentences: string[] = [...(def.steps?.[ctx.locale] ?? [])];
  const each = def.each?.[ctx.locale];
  if (each) {
    if (count < 1 || count > each.length) return { max: each.length };
    sentences.push(...each.slice(0, count));
  }
  const steps: DraftStep[] = [];
  for (const sentence of sentences) {
    for (const step of innerSteps(sentence, ctx.profile, ctx.locale, def.id)) {
      const next = { ...step, source, viaMacro: def.id } as DraftStep;
      if (next.kind === 'fill' && overrides.has(next.target.name)) next.value = overrides.get(next.target.name) ?? '';
      steps.push(next);
    }
  }
  return steps;
}

function wrongValue(original: string): string {
  return original.includes('@') ? 'nobody@example.test' : 'wrong-value-123';
}

/* ---------- Splitting a sentence into actions ---------- */

type Link = 'start' | 'sep' | 'and' | 'then' | 'after' | 'cond' | 'before';

interface Clause {
  tokens: Token[];
  /** How this action is tied to the one before it. */
  link: Link;
  /** The linking word opened its own group: at the start, or right after a comma or "and". */
  fresh: boolean;
  /** This clause was moved in front of that one ("X after Y" does Y first). */
  anchor?: Clause;
  /** The words that say it comes before what was said earlier. */
  turned?: Token[];
  /** The order of this clause is a reading, not a certainty: it is confirmed before it runs. */
  unsure?: boolean;
}

function startsAction(tokens: Token[], at: number, ctx: Ctx): boolean {
  let i = at;
  for (let skipped = 0; skipped < 4 && fillerTok(ctx, tokens[i]); skipped++) i++;
  const first = tokens[i];
  if (!first || first.quote) return false;
  const rest: Token[] = [];
  for (let j = i; j < tokens.length && j < i + 4; j++) {
    const t = tokens[j];
    if (!t || t.quote) break;
    rest.push(t);
  }
  if (verbAt(rest.map((t) => t.norm), 0)) return true;
  const span = conceptAt(rest.map((t) => pickKey(t, ctx)), 0);
  return !!span && ACTION_CONCEPTS.has(span.id);
}

function pickKey(t: Token, ctx: Ctx): string {
  const options = alternatives(t.norm);
  return options.find((option) => ctx.known.has(option) || KNOWN_WORDS.has(option)) ?? options[0] ?? '';
}

/** "وتأكد" is "و" + "تأكد": split the attached letter off when what follows starts an action. */
function detach(tokens: Token[], ctx: Ctx): Token[] {
  return tokens.map((t, i) => {
    if (t.quote || !hasArabic(t.norm) || t.norm.length < 3 || !/^[\u0648\u0641]/.test(t.norm)) return t;
    if (WORDS.then.has(t.norm) || verbAt([t.norm, ...tokens.slice(i + 1, i + 3).map((x) => x.norm)], 0)) return t;
    const rest: Token = { ...t, raw: t.raw.slice(1), norm: t.norm.slice(1), conj: true };
    const probe = [rest, ...tokens.slice(i + 1, i + 4)];
    // "وخل الباسورد فاضي": no verb the engine acts on, but it names a flow by what is different in it.
    return startsAction(probe, 0, ctx) || (t.norm.startsWith('و') && namesFlow(ctx, [rest, ...tokens.slice(i + 1, spanEnd(tokens, i))])) ? rest : t;
  });
}

/** How many tokens of the longest of these phrases start here. */
function phraseAt(phrases: readonly string[][], tokens: Token[], at: number): number {
  let best = 0;
  for (const phrase of phrases) {
    if (phrase.length <= best) continue;
    const fits = phrase.every((word, j) => {
      const t = tokens[at + j];
      return !!t && !t.quote && t.norm === word;
    });
    if (fits) best = phrase.length;
  }
  return best;
}

/** Where the stretch of words that starts here ends: at the next comma, "and", "then" or linking word. */
function spanEnd(tokens: Token[], from: number): number {
  for (let i = from + 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t || t.quote) continue;
    if (t.sepBefore || t.conj || WORDS.and.has(t.norm) || WORDS.then.has(t.norm) || WORDS.after.has(t.norm) || WORDS.cond.has(t.norm) || WORDS.before.has(t.norm)) return i;
  }
  return tokens.length;
}

/** The words name a flow of the app profile, by its name ("logging in") or by what is wrong in it ("the password is wrong"). */
function namesFlow(ctx: Ctx, span: Token[]): boolean {
  if (ctx.depth !== 0 || span.length === 0) return false;
  return !!matchMacro(ctx, span, false) || !!macroByModifier(ctx, span);
}

type Tie = { link: 'after' | 'cond' | 'before'; length: number };

function connective(tokens: Token[], at: number): Tie | null {
  const t = tokens[at];
  if (!t || t.quote) return null;
  let length = phraseAt(WORDS.afterPhrases, tokens, at);
  if (length) return { link: 'after', length };
  length = phraseAt(WORDS.beforePhrases, tokens, at);
  if (length) return { link: 'before', length };
  if (WORDS.after.has(t.norm)) return { link: 'after', length: 1 };
  if (WORDS.before.has(t.norm)) return { link: 'before', length: 1 };
  if (WORDS.cond.has(t.norm)) {
    const next = tokens[at + 1];
    // "لو سمحت" is "please", not a condition.
    if (next && !next.quote && WORDS.polite.has(next.norm)) return null;
    return { link: 'cond', length: 1 };
  }
  return null;
}

/**
 * "X after Y", "X when Y", "X before Y": the linking word cuts the sentence when what
 * follows it is something to do, or a situation the app profile knows.
 */
function linkAt(tokens: Token[], at: number, current: Token[], ctx: Ctx): Tie | null {
  if (ctx.depth !== 0) return null;
  const tie = connective(tokens, at);
  if (!tie) return null;
  if (tie.link === 'cond') {
    // "check if ...", "شوف اذا ...": here the word only introduces what to check.
    const bare = current.filter((x) => !fillerTok(ctx, x) && !inSet(WORDS.that, x));
    const lead = bare.length > 0 && !bare[0]?.quote ? verbAt(bare.map((x) => (x.quote ? '\u0000' : x.norm)), 0) : null;
    if (lead && (lead.cls === 'CHECK' || lead.cls === 'SEE' || lead.cls === 'TEST') && lead.length === bare.length) return null;
  }
  const from = at + tie.length;
  if (from >= tokens.length) return null;
  return startsAction(tokens, from, ctx) || namesFlow(ctx, tokens.slice(from, spanEnd(tokens, from))) ? tie : null;
}

function segment(input: Token[], ctx: Ctx): Clause[] {
  const tokens = detach(input, ctx);
  const clauses: Clause[] = [];
  let current: Token[] = [];
  let link: Link = 'start';
  let fresh = true;
  /** Where the flow name that opened the current action ends; -1 when the action opened with a plain verb. */
  let flowEnd = -1;
  /** The current action already went on to say what is expected ("... I should see"): what follows is the expected thing. */
  let stating = false;
  const cut = (next: Link, nextFresh = true): void => {
    if (current.length > 0) clauses.push({ tokens: current, link, fresh });
    current = [];
    link = next;
    fresh = nextFresh;
    flowEnd = -1;
    stating = false;
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t) continue;
    if (!t.quote) {
      const pair = WORDS.thenPhrases.find((p) => p[0] === t.norm && p[1] === tokens[i + 1]?.norm && !tokens[i + 1]?.quote);
      if (pair && (startsAction(tokens, i + 2, ctx) || linkAt(tokens, i + 2, [], ctx))) {
        cut('then');
        i++;
        continue;
      }
      const tie = linkAt(tokens, i, current, ctx);
      if (tie) {
        const empty = current.every((x) => fillerTok(ctx, x));
        // After a comma, the linking word opens a new group only when the main action comes after it.
        const opens = empty || (t.sepBefore && spanEnd(tokens, i + tie.length) < tokens.length);
        if (empty) current = [];
        cut(tie.link, opens);
        i += tie.length - 1;
        continue;
      }
      if ((WORDS.then.has(t.norm) || WORDS.and.has(t.norm)) && (startsAction(tokens, i + 1, ctx) || linkAt(tokens, i + 1, [], ctx))) {
        cut(WORDS.then.has(t.norm) ? 'then' : 'and');
        continue;
      }
      // "apply SAVE10 twice. What happens to the discount?": the question is its own part; it never swallows the action before it.
      if (inSet(WORDS.what, t) && current.some((x) => !fillerTok(ctx, x)) && (!isAsking(ctx, { tokens: current, link, fresh }) || namesFlow(ctx, current))) cut('sep');
      else if ((t.conj || t.sepBefore) && current.length > 0 && (startsAction(tokens, i, ctx) || (t.conj && namesFlow(ctx, tokens.slice(i, spanEnd(tokens, i)))))) cut(t.conj ? 'and' : 'sep');
      // "log in add two items": a flow name is complete, so the next action word starts a new action.
      // But "after logging in the welcome message should show" is not cut at "should": its subject comes before it.
      else if (flowEnd >= 0 && i >= flowEnd && current.length > 0 && !fillerTok(ctx, t) && !WORDS.modal.has(t.norm) && !stating && startsAction(tokens, i, ctx)) {
        // "log in, don't click X": the "don't" goes with what follows it.
        const own = current.findLastIndex((x) => x.quote || !(fillerTok(ctx, x) || isNot(x) || WORDS.and.has(x.norm))) + 1;
        const carried = current.slice(own).some(isNot) ? current.slice(own) : [];
        if (carried.length > 0) current = current.slice(0, own);
        cut('and');
        current = carried;
      }
      if (flowEnd >= 0 && i >= flowEnd && current.length > 0 && WORDS.modal.has(t.norm)) stating = true;
      if (current.every((x) => fillerTok(ctx, x))) {
        const ahead = tokens.slice(i, i + 4).filter((x) => !x.quote);
        const span = verbAt(ahead.map((x) => x.norm), 0) ? null : conceptAt(ahead.map((x) => pickKey(x, ctx)), 0);
        flowEnd = span && ACTION_CONCEPTS.has(span.id) && !fillerTok(ctx, t) ? i + span.length : fillerTok(ctx, t) ? flowEnd : -1;
      }
    }
    current.push(t);
  }
  cut('start');
  return clauses;
}

/** A clause that asks or states something, rather than one that does something. */
function isAsking(ctx: Ctx, clause: Clause): boolean {
  let tokens = clause.tokens;
  while (fillerTok(ctx, tokens[0])) tokens = tokens.slice(1);
  const first = tokens[0];
  if (!first) return false;
  if (!first.quote) {
    const verb = verbAt(tokens.map((t) => (t.quote ? '\u0000' : t.norm)), 0);
    if (verb) return verb.cls === 'CHECK' || verb.cls === 'SEE';
  }
  return !startsAction(tokens, 0, ctx);
}

/**
 * Put the actions in the order they happen.
 * "check the total after adding two items" adds first; "when I log in with a wrong
 * password" is the situation, so it comes before what is asked about it.
 */
function arrange(ctx: Ctx, clauses: Clause[]): Clause[] {
  const out: Clause[] = [];
  for (let i = 0; i < clauses.length; i++) {
    const clause = clauses[i];
    if (!clause) continue;
    const main = out[out.length - 1];
    if ((clause.link === 'after' || clause.link === 'cond') && !clause.fresh && main) {
      const group = [clause];
      // "what happens if I leave it blank and press Log in": everything done belongs to the situation.
      // "I should see X after I log in, add an item and press Checkout": the same holds when the main part only states a result.
      if (isAsking(ctx, main) || !startsAction(main.tokens, 0, ctx)) {
        for (let next = clauses[i + 1]; next && (next.link === 'and' || next.link === 'then' || next.link === 'sep') && !isAsking(ctx, next) && startsAction(next.tokens, 0, ctx); next = clauses[i + 1]) {
          group.push(next);
          i++;
        }
      }
      clause.anchor = main;
      out.splice(out.length - 1, 0, ...group);
      continue;
    }
    // "add the cardamom before you log in": two orders, in the order they were said.
    // "before logging in" names something that has NOT happened; only "before you log in" can be a second order, and never surely.
    const finite = !!clause.tokens[0] && !clause.tokens[0].quote && (inSet(WORDS.subject, clause.tokens[0]) || clause.tokens[0].norm === 'ما');
    if (clause.link === 'before' && !clause.fresh && finite && main && !isAsking(ctx, main) && startsAction(clause.tokens, 0, ctx)) {
      clause.link = 'then';
      clause.unsure = true;
    }
    out.push(clause);
  }
  return out;
}

const BEFORE_WORD: Record<Locale, string> = { en: 'before', ar: 'قبل' };

/** "add two items, but first log in", "but before that log in": what is said last happens first, and nobody said where exactly. */
function turnsOrder(ctx: Ctx, clauses: Clause[], at: number): Token[] | null {
  const clause = clauses[at];
  const before = clauses[at - 1];
  if (!clause || !before || !startsAction(clause.tokens, 0, ctx) || !clauses.slice(0, at).some((one) => !isAsking(ctx, one))) return null;
  const first = clause.tokens[0];
  if (clause.link === 'before') return first && !first.quote && ['that', 'this', 'ذلك', 'كذا', 'هذا'].includes(first.norm) ? [{ ...first, raw: BEFORE_WORD[ctx.locale], norm: BEFORE_WORD[ctx.locale] }, ...clause.tokens] : null;
  const lead = clause.tokens.slice(0, clause.tokens.findIndex((t) => !fillerTok(ctx, t)));
  const tail = first?.sepBefore ? [] : before.tokens.slice(before.tokens.findLastIndex((t) => !fillerTok(ctx, t)) + 1);
  const run = [...tail, ...lead];
  const but = run.findIndex((t) => WORDS.but.has(t.norm));
  if (but >= 0 && run.slice(but + 1).some((t) => WORDS.first.has(t.norm))) return [...tail.slice(but), ...clause.tokens];
  return at === clauses.length - 1 && lead.some((t) => WORDS.first.has(t.norm)) ? clause.tokens : null;
}

/** The word before this one names a page. */
function prev1(tokens: Token[], at: number, ctx: Ctx): boolean {
  const before = tokens[at - 1];
  if (!before || before.quote) return false;
  const place = findPage(ctx, [before]);
  return !!place.pageId && place.match?.how !== 'partial';
}

/**
 * Take out what the user asked NOT to do: "without logging in", "as a guest", "وانا مو مسجل دخول".
 * The flow is remembered so that nothing brings it back in by a side door.
 */
function skipPass(ctx: Ctx, tokens: Token[]): Token[] {
  const out: Token[] = [];
  const loginLike = (): void => {
    for (const macro of ctx.macros) if (macro.allIds.has('LOGIN')) ctx.skipped.add(macro.def.id);
  };
  const keep = (from: number, to: number): void => {
    // A comma before the removed words still separates what comes after them.
    const next = tokens[to];
    if (next && tokens.slice(from, to).some((t) => t.sepBefore)) tokens[to] = { ...next, sepBefore: true };
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t) continue;
    if (t.quote) {
      out.push(t);
      continue;
    }
    // "with an empty cart", "while the cart is empty", "والسلة فاضية": the starting state, which a fresh start already has.
    const attached = hasArabic(t.norm) && /^[\u0648\u0628]/.test(t.norm) && t.norm.length > 3 ? { ...t, raw: t.raw.slice(1), norm: t.norm.slice(1) } : null;
    if (WORDS.circumstance.has(t.norm) || attached) {
      let end = Math.min(spanEnd(tokens, i + 1), i + 6);
      const stop = tokens.findIndex((x, index) => index > i && index < end && !x.quote && inSet(WORDS.empty, x) && !WORDS.without.has(x.norm));
      // "with an empty cart": the place comes after the word, so take the page name too.
      if (stop >= 0) {
        let last = stop;
        while (last + 1 < end && tokens[last + 1] && !tokens[last + 1]?.quote && prev1(tokens, last + 2, ctx)) last++;
        end = last + 1;
      }
      const span = attached ? [attached, ...tokens.slice(i + 1, end)] : tokens.slice(i + 1, end);
      const emptyWords = span.filter((x) => !x.quote && inSet(WORDS.empty, x) && !WORDS.without.has(x.norm) && x.norm !== 'no' && x.norm !== 'غير');
      const others = span.filter((x) => !emptyWords.includes(x) && !fillerTok(ctx, x) && !inSet(WORDS.equals, x) && !['وهي', 'وهو'].includes(x.norm));
      if (emptyWords.length === 1 && others.length > 0 && !others.some((x) => x.quote) && end === (attached ? i + span.length : i + 1 + span.length)) {
        const place = findPage(ctx, others);
        if (place.pageId && place.match?.how !== 'partial') {
          ctx.asIs = true;
          keep(i, end);
          i = end - 1;
          continue;
        }
      }
    }
    // "السلة وهي فاضية": the same, said after the place.
    const after = tokens[i + 1];
    if ((t.norm === 'وهي' || t.norm === 'وهو') && after && !after.quote && inSet(WORDS.empty, after) && prev1(tokens, i, ctx)) {
      ctx.asIs = true;
      keep(i, i + 2);
      i++;
      continue;
    }
    if (WORDS.guest.has(t.norm)) {
      loginLike();
      keep(i, i + 1);
      continue;
    }
    const guest = phraseAt(WORDS.guestPhrases, tokens, i);
    if (guest) {
      loginLike();
      keep(i, i + guest);
      i += guest - 1;
      continue;
    }
    const out2 = phraseAt(WORDS.loggedOut, tokens, i);
    const prev = tokens[i - 1];
    if (out2 && !(prev && !prev.quote && verbAt([prev.norm], 0))) {
      loginLike();
      keep(i, i + out2);
      i += out2 - 1;
      continue;
    }
    if (WORDS.negate.has(t.norm)) {
      const state = phraseAt(WORDS.loggedIn, tokens, i + 1);
      if (state) {
        loginLike();
        keep(i, i + 1 + state);
        i += state;
        continue;
      }
    }
    const length = phraseAt(WORDS.withoutPhrases, tokens, i) || (WORDS.without.has(t.norm) || (t.norm.startsWith('و') && WORDS.without.has(t.norm.slice(1))) ? 1 : 0);
    if (length) {
      let from = i + length;
      if (tokens[from] && !tokens[from]?.quote && tokens[from]?.norm === 'ما') from++;
      const end = spanEnd(tokens, from);
      const span = tokens.slice(from, end);
      // "without typing a coupon": the field is simply left as it is.
      const typing = span[0] && !span[0].quote ? verbAt(span.map((x) => (x.quote ? '\u0000' : x.norm)), 0) : null;
      if (typing && (typing.cls === 'FILL' || typing.cls === 'ENTER') && ctx.lexicon && span.length > typing.length) {
        const named = lookup(ctx, span.slice(typing.length), ctx.lexicon.fields.map((f) => f.name), 'field', 'field').named;
        if (named && !named.soft) {
          keep(i, end);
          i = end - 1;
          continue;
        }
      }
      let hit = span.length > 0 && !span.some((x) => x.quote) ? matchMacro(ctx, span, false) : null;
      // "without booking anything": only the verb, and one flow alone owns it.
      if (!hit && span.length > 0 && !span.some((x) => x.quote)) hit = soleOwner(ctx, span);
      if (hit && !ctx.macros.some((macro) => fieldMentions(macro, span).length > 0)) {
        const ids = clauseIds(ctx, span);
        const extra = ids.some((part) => !hit.macro.allIds.has(part.id) && part.tokens.some((x) => !fillerTok(ctx, x) && !inSet(WORDS.subject, x) && !verbAt([x.norm], 0)));
        if (!extra) {
          ctx.skipped.add(hit.macro.def.id);
          keep(i, end);
          i = end - 1;
          continue;
        }
      }
    }
    out.push(t);
  }
  return out;
}

/* ---------- Words to real names ---------- */

interface Named {
  name: string;
  match: Match;
  /** A close guess rather than a sure match. */
  soft: boolean;
}

function lookup(ctx: Ctx, words: Token[], names: readonly string[], kind: Match['kind'], glossaryKind: GlossaryKind): { named?: Named; options: string[] } {
  const res = resolveName(words, names, ctx.glossary, [glossaryKind]);
  if (!res.best) return { options: res.options };
  return { named: { name: res.best.name, soft: res.best.score < CONFIDENT, match: { said: rawOf(words), matched: res.best.name, how: res.best.how, kind } }, options: res.options };
}

/** A quoted name is taken literally; if the app spells it slightly differently, the app's spelling is used. */
function literal(token: Token, names: readonly string[] | undefined, kind: Match['kind']): Named {
  const same = names?.find((name) => candidate(name).norm === token.norm);
  const name = same ?? token.raw;
  return { name, soft: false, match: { said: token.raw, matched: name, how: same ? 'exact' : 'as-written', kind } };
}

/** Drop words that carry no meaning here. If that would leave nothing, the "filler" words were the name. */
function strip(ctx: Ctx, tokens: Token[], extra: ReadonlySet<string> = new Set()): Token[] {
  const kept = tokens.filter((t) => t.quote || !(fillerTok(ctx, t) || inSet(extra, t)));
  return kept.length > 0 ? kept : tokens.filter((t) => t.quote || !inSet(extra, t));
}

/* ---------- Single actions ---------- */

/**
 * Several buttons fit what was said, but only one is there without doing anything first
 * ("Add: Saffron" on the shop page; "Remove: Saffron" only once it is in the cart): that is the one a person means.
 */
function readyOne(ctx: Ctx, words: Token[], options: string[]): Named | undefined {
  const ready = options.filter((name) => (ctx.lexicon?.where?.buttons[name]?.plainPages.length ?? 0) > 0);
  return options.length > 1 && ready.length === 1 ? lookup(ctx, words, ready, 'button', 'button').named : undefined;
}

/** Cut at the joining words, and at every comma or attached "و". */
function piecesOf(tokens: Token[], joins: (t: Token) => boolean): Token[][] {
  const out: Token[][] = [[]];
  for (const t of tokens) {
    const last = out[out.length - 1] ?? [];
    if (!t.quote && joins(t)) out.push([]);
    else if ((t.sepBefore || t.conj) && last.length > 0) out.push([t]);
    else last.push(t);
  }
  return out.filter((piece) => piece.length > 0);
}

function parseClick(ctx: Ctx, clause: Token[], rest: Token[]): Part {
  const words = strip(ctx, rest, WORDS.towards);
  const quoted = words.find((t) => t.quote);
  const names = ctx.lexicon?.buttons;
  let named: Named | undefined;
  if (words.filter((t) => t.quote).length > 1) {
    // "click "A" and "B"": each one is pressed, in that order. Anything less plain is left for the last look at the clause.
    const pieces = piecesOf(words, (t) => WORDS.and.has(t.norm) || WORDS.then.has(t.norm));
    if (pieces.every((piece) => piece.length === 1 && piece[0]?.quote)) {
      const all = pieces.map((piece) => literal(piece[0] as Token, names, 'button'));
      return { status: 'ok', source: sourceOf(clause), matches: all.map((one) => one.match), steps: all.map((one) => ({ kind: 'click', source: sourceOf(clause), target: { name: one.name } })) };
    }
  }
  if (quoted) named = literal(quoted, names, 'button');
  else if (words.length === 0) return question(clause, 'which-button', '', glossaryless(names));
  else if (!names) named = { name: rawOf(words), soft: false, match: { said: rawOf(words), matched: rawOf(words), how: 'as-written', kind: 'button' } };
  else {
    // The matcher sees every word: "Log out" is a name even though "out" alone means nothing.
    const said = rest.filter((t) => !t.quote);
    const found = lookup(ctx, said, names, 'button', 'button');
    const sole = found.named ?? readyOne(ctx, said, found.options);
    if (!sole) return question(clause, 'which-button', rawOf(words), glossaryOptions(ctx, rawOf(words), 'button', found.options));
    named = sole;
  }
  return { status: 'ok', source: sourceOf(clause), matches: [named.match], steps: [{ kind: 'click', source: sourceOf(clause), target: { name: named.name } }] };
}

function glossaryless(names: readonly string[] | undefined): QuestionOption[] {
  return (names ?? []).slice(0, 4).map((name) => ({ label: name, rewritePart: `"${name}"` }));
}

function pageNames(ctx: Ctx): Array<{ id: string; name: string }> {
  return ctx.profile.pages.flatMap((page) => page.names[ctx.locale].map((name) => ({ id: page.id, name })));
}

function findPage(ctx: Ctx, words: Token[]): { pageId?: string; match?: Match; options: string[] } {
  const pages = pageNames(ctx);
  const text = normalize(rawOf(words));
  const entry = ctx.glossary.find((g) => g.kind === 'page' && normalize(g.term) === text);
  if (entry && ctx.profile.pages.some((p) => p.id === entry.value)) {
    return { pageId: entry.value, match: { said: rawOf(words), matched: entry.value, how: 'glossary', kind: 'page' }, options: [] };
  }
  // Several names of the same page can fit equally well; that is one page, not a question.
  const res = resolveName(words, pages.map((p) => p.name), [], [], (name) => pages.find((p) => p.name === name)?.id ?? name);
  const options = [...new Set(res.options.map((name) => pages.find((p) => p.name === name)?.id ?? ''))].filter(Boolean);
  if (!res.best) return { options };
  const best = res.best;
  const page = pages.find((p) => p.name === best.name);
  if (!page) return { options };
  // Two different pages that fit equally well are a question, not a pick.
  return { pageId: page.id, match: { said: rawOf(words), matched: best.name, how: best.how, kind: 'page' }, options };
}

function firstName(ctx: Ctx, pageId: string): string {
  return ctx.profile.pages.find((p) => p.id === pageId)?.names[ctx.locale][0] ?? pageId;
}

function parseNav(ctx: Ctx, clause: Token[], rest: Token[]): Part {
  const words = strip(ctx, rest, WORDS.towards);
  if (words.length === 0) return question(clause, 'which-page', '', pageOptions(ctx, ''));
  const found = findPage(ctx, words);
  if (found.pageId && found.match) {
    return { status: 'ok', source: sourceOf(clause), matches: [found.match], steps: [{ kind: 'open', source: sourceOf(clause), pageId: found.pageId, path: pagePath(ctx.profile, found.pageId, ctx.locale) }] };
  }
  // Not a page: maybe the user named a link or a button ("open my account").
  if (ctx.lexicon) {
    const link = lookup(ctx, words, ctx.lexicon.buttons, 'button', 'button');
    if (link.named && !link.named.soft) return { status: 'ok', source: sourceOf(clause), matches: [link.named.match], steps: [{ kind: 'click', source: sourceOf(clause), target: { name: link.named.name } }] };
  }
  return question(clause, 'which-page', rawOf(words), pageOptions(ctx, rawOf(words), found.options), rawOf(words));
}

function pageOptions(ctx: Ctx, term: string, preferred: string[] = []): QuestionOption[] {
  const ids = [...new Set([...preferred, ...ctx.profile.pages.map((p) => p.id)])].slice(0, 5);
  return ids.map((id) => (term ? { label: firstName(ctx, id), glossary: { term, locale: ctx.locale, kind: 'page' as const, value: id } } : { label: firstName(ctx, id), rewritePart: firstName(ctx, id) }));
}

/** "type A in the email and B in the password": several values in one go. */
function parseFill(ctx: Ctx, clause: Token[], rest: Token[]): Part {
  const pieces: Token[][] = [[]];
  for (const t of rest) {
    const last = pieces[pieces.length - 1] ?? [];
    if (!t.quote && WORDS.and.has(t.norm) && last.length > 0) pieces.push([]);
    // "type "a" in "Email", "b" in "Password"": the first pair is complete.
    else if (t.sepBefore && last.filter((x) => x.quote).length >= 2) pieces.push([t]);
    else pieces[pieces.length - 1]?.push(t);
  }
  if (pieces.length >= 2 && pieces.every((piece) => piece.length > 0)) {
    const parts = pieces.map((piece) => fillOne(ctx, clause, piece));
    if (parts.every((p) => p.status === 'ok')) {
      const ok = parts as Array<Extract<Part, { status: 'ok' }>>;
      return { status: 'ok', source: sourceOf(clause), steps: ok.flatMap((p) => p.steps), matches: ok.flatMap((p) => p.matches) };
    }
  }
  return fillOne(ctx, clause, rest);
}

function fillOne(ctx: Ctx, clause: Token[], rest: Token[]): Part {
  const source = sourceOf(clause);
  const fieldNames = ctx.lexicon?.fields.map((f) => f.name);
  const quotes = rest.filter((t) => t.quote);
  const intoAt = rest.findIndex((t) => inSet(WORDS.into, t));
  const withAt = rest.findIndex((t, i) => i > 0 && inSet(WORDS.withValue, t) && !inSet(WORDS.into, t));
  const clean = (tokens: Token[]): Token[] => strip(ctx, tokens, new Set([...WORDS.into, ...WORDS.withValue, ...WORDS.equals]));
  let fieldWords: Token[];
  let valueWords: Token[];
  if (quotes.length >= 2) {
    const [a, b] = quotes as [Token, Token];
    const aIsField = fieldNames?.some((name) => candidate(name).norm === a.norm) ?? false;
    const valueFirst = withAt >= 0 && rest.indexOf(a) < withAt && rest.indexOf(b) > withAt ? false : !aIsField || (intoAt >= 0 && rest.indexOf(a) < intoAt);
    [valueWords, fieldWords] = valueFirst ? [[a], [b]] : [[b], [a]];
  } else if (intoAt >= 0 && intoAt < rest.length - 1 && (intoAt > 0 || quotes.length === 0)) {
    const before = clean(rest.slice(0, intoAt));
    const after = clean(rest.slice(intoAt + 1));
    if (before.length > 0) [valueWords, fieldWords] = [before, after];
    else [fieldWords, valueWords] = splitFieldFirst(ctx, after, fieldNames);
  } else if (withAt > 0) {
    [fieldWords, valueWords] = [clean(rest.slice(0, withAt)), clean(rest.slice(withAt + 1))];
  } else {
    const words = clean(rest);
    const quoted = words.find((t) => t.quote);
    if (quoted) [fieldWords, valueWords] = [words.filter((t) => t !== quoted), [quoted]];
    else {
      const front = splitFieldFirst(ctx, words, fieldNames);
      const back = splitFieldLast(ctx, words, fieldNames);
      [fieldWords, valueWords] = front[1].length > 0 && front[0].length > 0 ? front : back;
    }
  }
  // "type SAVE10 in coupon" and "type in coupon SAVE10" both leave the quoted or code-like part as the value.
  // Words left next to a code are not part of it: they must be explained elsewhere, never typed silently.
  if (valueWords.length > 1 && valueWords.some((t) => !t.quote && codeLike(ctx, t)) && valueWords.some((t) => !t.quote && !codeLike(ctx, t) && !fillerTok(ctx, t))) {
    return question(clause, 'what-value', rawOf(valueWords));
  }
  if (fieldWords.length === 0 && valueWords.length === 0) return question(clause, 'what-value', '');
  if (valueWords.length === 0) return question(clause, 'what-value', rawOf(fieldWords));
  let named: Named | undefined;
  const quotedField = fieldWords.length === 1 && fieldWords[0]?.quote ? fieldWords[0] : undefined;
  if (quotedField) named = literal(quotedField, fieldNames, 'field');
  else if (fieldWords.length === 0) return question(clause, 'which-field', '', (fieldNames ?? []).slice(0, 4).map((name) => ({ label: name, rewritePart: `${source} "${name}"` })));
  else if (!fieldNames) named = { name: rawOf(fieldWords), soft: false, match: { said: rawOf(fieldWords), matched: rawOf(fieldWords), how: 'as-written', kind: 'field' } };
  else {
    const found = lookup(ctx, fieldWords, fieldNames, 'field', 'field');
    if (!found.named) return question(clause, 'which-field', rawOf(fieldWords), glossaryOptions(ctx, rawOf(fieldWords), 'field', found.options.length > 0 ? found.options : fieldNames));
    named = found.named;
  }
  return { status: 'ok', source, matches: [named.match], steps: [{ kind: 'fill', source, target: { name: named.name }, value: rawOf(valueWords) }] };
}

function isField(ctx: Ctx, words: Token[], names: readonly string[] | undefined): boolean {
  if (words.length === 0) return false;
  if (!names) return false;
  const res = resolveName(words, names, ctx.glossary, ['field']);
  return !!res.best && res.best.score >= CONFIDENT;
}

/** "email demo@shop.test": the longest start that is a known field is the field; the rest is the value. */
function splitFieldFirst(ctx: Ctx, words: Token[], names: readonly string[] | undefined): [Token[], Token[]] {
  for (let n = Math.min(4, words.length - 1); n >= 1; n--) if (isField(ctx, words.slice(0, n), names)) return [words.slice(0, n), words.slice(n)];
  return [[], words];
}

function splitFieldLast(ctx: Ctx, words: Token[], names: readonly string[] | undefined): [Token[], Token[]] {
  for (let n = Math.min(4, words.length - 1); n >= 1; n--) if (isField(ctx, words.slice(words.length - n), names)) return [words.slice(words.length - n), words.slice(0, words.length - n)];
  // No known field name: without an app map the first word is the value and the rest names the field.
  if (!names && words.length >= 2) return [words.slice(1), words.slice(0, 1)];
  return [[], words];
}

/* ---------- Checks ---------- */

/** Is something said to be absent here ("the cart is not empty", but not "is not hidden")? What is picked for such words must not turn them round. */
export function saysNot(text: string): boolean {
  const words = tokenize(text);
  return (words.filter(isNot).length % 2 === 1) !== words.some((t) => inSet(WORDS.gone, t));
}

interface Said {
  tokens: Token[];
  /** It came after "but". */
  but: boolean;
}

/** What is said in front of the thing, and what is said after it. `null`: nothing is said there. */
function polarity(ctx: Ctx, tokens: Token[]): { front: boolean | null; back: boolean | null } {
  const light = (t: Token): boolean => !t.quote && (saysSeen(t) || fillerTok(ctx, t) || inSet(WORDS.equals, t) || inSet(WORDS.that, t) || inSet(WORDS.modal, t) || inSet(WORDS.aux, t));
  const from = tokens.findIndex((t) => !light(t));
  const to = tokens.findLastIndex((t) => !light(t));
  const negative = (words: Token[]): boolean => (words.filter(isNot).length % 2 === 1) !== words.some((t) => inSet(WORDS.gone, t));
  const front = tokens.slice(0, Math.max(0, from));
  const back = tokens.slice(to + 1);
  return { front: front.some(saysSeen) ? negative(front) : null, back: back.some((t) => saysSeen(t) || inSet(WORDS.equals, t)) ? negative(back) : null };
}

/** "A is visible and B is hidden": where one check ends and the next begins. */
function checkPieces(ctx: Ctx, rest: Token[]): Said[] {
  const quoted = rest.some((t) => t.quote);
  const out: Said[] = [{ tokens: [], but: false }];
  rest.forEach((t, i) => {
    const last = out[out.length - 1] as Said;
    const inside = i > 0 && i < rest.length - 1 && !t.quote;
    if (inside && WORDS.and.has(t.norm)) out.push({ tokens: [], but: false });
    else if (inside && hasArabic(t.norm) && t.norm.startsWith('و') && t.norm.length > 3 && /^(?:ال|لل)/.test(t.norm.slice(1))) out.push({ tokens: [{ ...t, raw: t.raw.slice(1), norm: t.norm.slice(1) }], but: false });
    else if (!quoted) last.tokens.push(t);
    // Around quoted texts a comma, "but", "nor" and an attached "و" part them as well.
    else if (inside && WORDS.but.has(t.norm)) out.push({ tokens: [], but: true });
    else if (i > 0 && (t.sepBefore || t.conj || inSet(WORDS.nor, t) || offAnd(t) !== t)) out.push({ tokens: [offAnd(t)], but: false });
    else last.tokens.push(t);
  });
  // A stretch that names nothing (", is visible") belongs to what stands before it.
  const pieces: Said[] = [];
  for (const piece of out) {
    if (piece.tokens.length === 0) {
      const before = pieces[pieces.length - 1];
      if (piece.but && before) before.but ||= false;
      continue;
    }
    // "In the cart, "X" is visible": a place, not one more thing to look for.
    const names = (words: Token[]): boolean => !(!words.some((t) => t.quote) && (inSet(WORDS.into, words[0]) || inSet(WORDS.towards, words[0]))) && words.some((t) => t.quote || !(saysSeen(t) || fillerTok(ctx, t) || inSet(WORDS.equals, t) || inSet(WORDS.that, t) || inSet(WORDS.modal, t) || inSet(WORDS.aux, t) || inSet(WORDS.then, t) || inSet(WORDS.after, t)));
    const before = pieces[pieces.length - 1];
    if (quoted && before && (!names(piece.tokens) || !names(before.tokens))) before.tokens.push(...piece.tokens);
    else pieces.push(piece);
  }
  return pieces;
}

/** Whether a piece that says nothing about itself is meant as "not there". Null when nobody can tell. */
function borrowed(ctx: Ctx, pieces: Said[], at: number): boolean | null {
  // ""A", "B" and "C" are not visible": what follows the last one is about all of them.
  for (const next of pieces.slice(at + 1)) {
    // ""Total" and "Subtotal" are 150": a value is not something to borrow in silence.
    if (next.tokens.some((t) => !t.quote && numberOf(t.norm) !== null)) return null;
    const said = polarity(ctx, next.tokens).back;
    if (said !== null) return said;
  }
  // "I should not see "A" and "B"": what stands in front of the first one is about all of them.
  for (let i = at - 1; i >= 0; i--) {
    const { front, back } = polarity(ctx, pieces[i]?.tokens ?? []);
    if (front !== null) return front && pieces.slice(i + 1, at + 1).some((one) => one.but) ? null : front;
    if (back !== null) return back ? null : false;
  }
  return false;
}

function parseCheck(ctx: Ctx, clause: Token[], given: Token[]): Part {
  let rest = given;
  // "both "A" and "B"": the number is how many are named. "Not both" is something no check can say.
  const quotes = rest.filter((t) => t.quote).length;
  const both = quotes > 1 ? rest.filter((t) => !t.quote && numberWord(t.norm) === quotes) : [];
  if (both.length > 0) {
    if (rest.some(isNot)) return question(clause, 'no-action', sourceOf(clause));
    rest = rest.filter((t) => !both.includes(t));
  }
  // "X is visible and Y is hidden": try each half as its own check.
  const pieces = checkPieces(ctx, rest);
  // "log in, "Welcome" should be visible": something to do stands in front, so this is no list of checks.
  const opens = clause.find((t) => !fillerTok(ctx, t));
  const ordered = !!opens && !opens.quote && ['CHECK', 'SEE'].includes(verbAt([opens.norm, ...clause.slice(clause.indexOf(opens) + 1).map((t) => (t.quote ? '\u0000' : t.norm))], 0)?.cls ?? '');
  if (quotes > 0 && !ordered && pieces.some(({ tokens }) => !tokens.some((t) => t.quote) && startsAction(tokens, 0, ctx) && polarity(ctx, tokens).back === null)) return question(clause, 'no-action', sourceOf(clause));
  if (pieces.length > 1) {
    const parts = pieces.map(({ tokens }, i): Part => {
      const part = checkOne(ctx, clause, tokens);
      const { front, back } = polarity(ctx, tokens);
      if (part.status !== 'ok' || front !== null || back !== null || part.steps.some((step) => step.kind === 'expectValue')) return part;
      const negative = borrowed(ctx, pieces, i);
      // Words nobody quoted, with nothing said about them, are a guess at best: next to quoted texts that asks.
      if (negative === null || (quotes > 0 && softMatch(part))) return question(clause, 'no-action', sourceOf(clause));
      return negative ? { ...part, steps: part.steps.map((step) => (step.kind === 'expectVisible' ? { ...step, kind: 'expectHidden' as const } : step)) } : part;
    });
    if (parts.every((p) => p.status === 'ok' && !p.observe)) {
      const ok = parts as Array<Extract<Part, { status: 'ok' }>>;
      return { status: 'ok', source: sourceOf(clause), steps: ok.flatMap((p) => p.steps), matches: ok.flatMap((p) => p.matches), ...(ok.some((p) => p.guess) ? { guess: true } : {}) };
    }
  }
  return checkOne(ctx, clause, rest);
}

/** What a value should be: a number with its unit when it is one, else the text as written. */
function specOf(value: Token, unit: Token | undefined): ValueSpec {
  if (!value.quote) return valueSpec(value, unit);
  const spoken = tokenize(value.raw);
  const [first, second] = spoken;
  return first && numberOf(first.norm) !== null && spoken.length <= 2 ? valueSpec(first, second && isKnownUnit(second.raw) ? second : undefined) : { text: value.raw };
}

/** ""Total" is 150", ""Total" shows "150 SAR"": a quoted label and its value, with nothing else said. */
function quotedValue(ctx: Ctx, clause: Token[], tokens: Token[]): Part {
  const ask = (): Part => question(clause, 'no-action', sourceOf(clause));
  const at = tokens.findIndex((t) => t.quote);
  const valueAt = tokens.findIndex((t, i) => i > at && (t.quote || numberOf(t.norm) !== null));
  const [label, value] = [tokens[at], tokens[valueAt]];
  if (!label || !value) return ask();
  const next = tokens[valueAt + 1];
  const unit = !value.quote && next && !next.quote && isKnownUnit(next.raw) ? next : undefined;
  const ties = (t: Token): boolean => !t.quote && (inSet(WORDS.equals, t) || inSet(WORDS.shown, t));
  const around = tokens.filter((t) => t !== label && t !== value && t !== unit);
  const negative = around.filter((t) => isNot(t) || inSet(WORDS.gone, t));
  const more = around.filter((t) => !(negative.includes(t) || ties(t) || (!t.quote && numberOf(t.norm) === null && (fillerTok(ctx, t) || inSet(WORDS.that, t) || inSet(WORDS.modal, t) || inSet(WORDS.aux, t) || inSet(WORDS.textNoun, t) || inSet(WORDS.into, t)))));
  if (more.length > 0) {
    // "in the cart "Total" is 150": where it is, and nothing else.
    const place = more.some((t) => t.quote || numberOf(t.norm) !== null) ? undefined : findPage(ctx, more);
    if (!place?.pageId || place.match?.how === 'partial' || startsAction(more, 0, ctx)) return ask();
  }
  if (value.quote && !tokens.slice(at + 1, valueAt).some(ties)) return ask();
  if (negative.length > 0) return question(clause, 'unsupported-check', sourceOf(clause));
  const labels = ctx.lexicon?.valueLabels;
  const found = labels ? lookup(ctx, [label], labels, 'label', 'label') : undefined;
  const sure = found?.named && (found.named.match.how === 'exact' || found.named.match.how === 'glossary') ? found.named : undefined;
  if (labels && !sure) return question(clause, 'which-label', label.raw, glossaryOptions(ctx, label.raw, 'label', [...new Set([...(found?.named ? [found.named.name] : []), ...(found?.options ?? []), ...labels])]));
  const named = sure ?? literal(label, undefined, 'label');
  const source = sourceOf(clause);
  return { status: 'ok', source, matches: [named.match], steps: [{ kind: 'expectValue', source, label: named.name, expected: specOf(value, unit) }] };
}

/** "للمستخدم" is "ل" + "المستخدم". */
const SUBJECTS = new Set([...WORDS.subject].map(key));
/** "no longer", "not anymore": still only "not". */
const LONGER = new Set(['longer', 'anymore', 'عاد']);

/**
 * The words around one quoted text that a look for this text does not cover: "disabled", "twice", "above".
 * What only describes it ("the welcome message") or says where it is ("the cart should say") is covered.
 */
function beyondText(ctx: Ctx, tokens: Token[]): 'none' | 'maybe' | 'more' {
  const at = tokens.findIndex((t) => t.quote);
  const known = (t: Token): boolean =>
    t.quote || saysSeen(t) || inSet(WORDS.that, t) || inSet(WORDS.equals, t) || inSet(WORDS.textNoun, t) || inSet(WORDS.subject, t) || inSet(WORDS.system, t) || inSet(WORDS.aux, t) || inSet(WORDS.modal, t) || inSet(WORDS.into, t) || inSet(WORDS.towards, t) || inSet(WORDS.and, t) || inSet(WORDS.receive, t) || inSet(WORDS.again, t) || inSet(WORDS.then, t) || (inSet(WORDS.after, t) && t.norm !== 'once') || alternatives(t.norm).some((form) => SUBJECTS.has(form)) || LONGER.has(t.norm) || ['CHECK', 'SEE'].includes(verbAt([t.norm], 0)?.cls ?? '') || fillerTok(ctx, t);
  const names = (t: Token): boolean => inSet(WORDS.textNoun, t) || inSet(WORDS.fails, t);
  // "the welcome message "X"", "رسالة الترحيب "X"": the words next to the noun, up to a comma or a word of the check.
  let from = at;
  while (from > 0 && !tokens[from]?.sepBefore && !saysSeen(tokens[from - 1]) && !inSet(WORDS.equals, tokens[from - 1])) from--;
  const run = tokens.slice(from, at);
  const describes = run.some(names);
  const orders = run.some((t) => ['CLICK', 'FILL', 'NAV', 'ENTER'].includes(verbAt([t.norm], 0)?.cls ?? ''));
  const extra = tokens.filter((t, i) => (!known(t) || (i > at && t.norm === 'once')) && !(describes && !orders && i >= from && i < at));
  if (extra.length > 0) {
    const place = findPage(ctx, extra);
    const start = tokens.indexOf(extra[0] as Token);
    const near = tokens.slice(0, start).findLast((t) => !fillerTok(ctx, t) || inSet(WORDS.towards, t));
    const located = !startsAction(extra, 0, ctx) || inSet(WORDS.into, near) || inSet(WORDS.towards, near) || inSet(WORDS.withValue, near);
    return place.pageId && place.match?.how !== 'partial' && located ? 'none' : 'more';
  }
  // "the login error message": a flow is named inside the description. It is shown and confirmed.
  return run.some((t, i) => !fillerTok(ctx, t) && startsAction(run, i, ctx)) ? 'maybe' : 'none';
}

function checkOne(ctx: Ctx, clause: Token[], tokens: Token[]): Part {
  const source = sourceOf(clause);
  const plain = tokens.filter((t) => !t.quote);
  // "see what happens": the user wants to look, not to assert.
  if (plain.some((t) => inSet(WORDS.what, t)) && !saysMore(ctx, tokens) && (plain.some((t) => inSet(WORDS.outcome, t) || inSet(WORDS.shown, t) || inSet(WORDS.equals, t) || inSet(WORDS.receive, t)) || plain.length <= 2)) {
    return { status: 'ok', source, matches: [], steps: [{ kind: 'observe', source }], observe: 'look' };
  }
  if (plain.length === 0 && tokens.length === 0) return { status: 'ok', source, matches: [], steps: [{ kind: 'observe', source }], observe: 'look' };
  // Peel "that ... is (not) visible" off both ends; what stays in the middle is the subject.
  const texts = ctx.lexicon?.texts;
  let a = 0;
  let b = tokens.length;
  for (; a < b; a++) {
    const t = tokens[a];
    if (!t || t.quote) break;
    if (!(isNot(t) || inSet(WORDS.gone, t) || inSet(WORDS.shown, t) || inSet(WORDS.that, t) || fillerTok(ctx, t) || inSet(WORDS.textNoun, t) || inSet(WORDS.equals, t))) break;
  }
  for (; b > a; b--) {
    const t = tokens[b - 1];
    if (!t || t.quote) break;
    if (!(isNot(t) || inSet(WORDS.gone, t) || inSet(WORDS.shown, t) || fillerTok(ctx, t) || inSet(WORDS.equals, t))) break;
  }
  // Words like "not", "please" or "found" may belong to the app's own text ("Coupon not found").
  // So before trusting the peel, look for the longest stretch that is exactly a text the app shows.
  if (texts && !tokens.some((t) => t.quote)) {
    let start = 0;
    while (start < a && inSet(WORDS.that, tokens[start])) start++;
    search: for (let length = tokens.length - start; length > b - a; length--) {
      for (let from = start; from <= a; from++) {
        const to = from + length;
        if (to < b || to > tokens.length) continue;
        const res = resolveName(tokens.slice(from, to), texts, ctx.glossary, ['text']);
        if (res.best && res.best.score >= CONFIDENT) {
          a = from;
          b = to;
          break search;
        }
      }
    }
  }
  const quotes = tokens.filter((t) => t.quote).length;
  // Next to a quoted text every other word is about it, so none of them is a part of its name.
  const around = quotes > 0 ? plain : [...tokens.slice(0, a), ...tokens.slice(b)];
  const nots = around.filter(isNot).length;
  const gone = around.some((t) => inSet(WORDS.gone, t));
  if (nots > 1) return question(clause, 'no-action', sourceOf(clause));
  // "is not hidden" is "is visible".
  const negative = (nots === 1) !== gone;
  const sawShown = gone || around.some((t) => inSet(WORDS.shown, t));
  if (ctx.depth === 0 && (quotes > 1 || (quotes === 1 && plain.some((t) => numberOf(t.norm) !== null)))) return quotedValue(ctx, clause, tokens);
  // If peeling ate everything, the "filler" words were the subject ("check that Account is visible").
  let middle = tokens.slice(a, b);
  if (middle.length === 0) middle = tokens.filter((t) => t.quote || !(inSet(WORDS.that, t) || inSet(WORDS.not, t) || inSet(WORDS.gone, t) || inSet(WORDS.shown, t) || inSet(WORDS.equals, t)));
  const quoted = middle.find((t) => t.quote);
  const numberAt = middle.findIndex((t) => !t.quote && numberOf(t.norm) !== null);
  const judged = middle.some((t) => inSet(WORDS.judgement, t));
  const vague = (): Part => {
    const steps: DraftStep[] = [{ kind: 'observe', source }];
    // "is the total right": go where the value is, so the user judges the right screen.
    const about = middle.filter((t) => !t.quote && !inSet(WORDS.judgement, t) && !inSet(WORDS.equals, t) && !fillerTok(ctx, t));
    const label = about.length > 0 && ctx.lexicon ? lookup(ctx, about, ctx.lexicon.valueLabels, 'label', 'label').named : undefined;
    const pages = label ? ctx.lexicon?.labelPages?.[label.name] : undefined;
    const target = pages?.length === 1 ? pages[0] : undefined;
    if (target) steps.unshift({ kind: 'open', source, pageId: target, path: pagePath(ctx.profile, target, ctx.locale) });
    return { status: 'ok', source, matches: [], steps, observe: 'vague' };
  };
  /* A value next to a label: "the total is 105 SAR". */
  if (numberAt >= 0 || (quoted && middle.length > 1)) {
    const valueToken = numberAt >= 0 ? middle[numberAt] : quoted;
    const at = valueToken ? middle.indexOf(valueToken) : -1;
    const next = middle[at + 1];
    const unit = numberAt >= 0 && next && !next.quote && isKnownUnit(next.raw) ? next : undefined;
    const isLabelWord = (t: Token): boolean => t !== valueToken && t !== unit && !t.quote && !fillerTok(ctx, t) && !inSet(WORDS.equals, t) && !inSet(WORDS.that, t) && !inSet(WORDS.textNoun, t) && !(quoted && (inSet(WORDS.modal, t) || inSet(WORDS.after, t) || inSet(WORDS.then, t)));
    let labelWords = middle.slice(0, at).filter(isLabelWord);
    if (labelWords.length === 0) labelWords = middle.slice(at + (unit ? 2 : 1)).filter(isLabelWord);
    if (labelWords.length > 0 && valueToken) {
      const labels = ctx.lexicon?.valueLabels;
      let named: Named | undefined;
      let options: string[] = [];
      if (labels) {
        const found = lookup(ctx, labelWords, labels, 'label', 'label');
        named = found.named;
        options = found.options;
      } else named = { name: rawOf(labelWords), soft: false, match: { said: rawOf(labelWords), matched: rawOf(labelWords), how: 'as-written', kind: 'label' } };
      if (named) {
        if (negative) return question(clause, 'unsupported-check', rawOf(middle));
        const first: OkPart = { status: 'ok', source, matches: [named.match], steps: [{ kind: 'expectValue', source, label: named.name, expected: specOf(valueToken, unit) }] };
        // "the count must be 1 and the fees 150 SAR": what follows the value is a second check, never words to drop.
        const labelFirst = middle.slice(0, at).some(isLabelWord);
        let tail = labelFirst ? middle.slice(at + (unit ? 2 : 1)) : [];
        while (tail[0] && !tail[0].quote && (WORDS.and.has(tail[0].norm) || fillerTok(ctx, tail[0]))) tail = tail.slice(1);
        const head = tail[0];
        if (head && !head.quote && hasArabic(head.norm) && head.norm.startsWith('و') && head.norm.length > 2 && !ctx.known.has(key(head.norm))) tail = [{ ...head, raw: head.raw.slice(1), norm: head.norm.slice(1) }, ...tail.slice(1)];
        if (tail.some((t) => !t.quote && !fillerTok(ctx, t))) {
          if (!tail.some((t) => !t.quote && numberOf(t.norm) !== null)) return { ...first, guess: true };
          const second = parseCheck(ctx, tail, tail);
          if (second.status !== 'ok') return second;
          return { ...first, matches: [...first.matches, ...second.matches], steps: [...first.steps, ...second.steps.filter((step) => step.kind !== 'open').map((step) => ({ ...step, source }) as DraftStep)], ...(second.guess ? { guess: true } : {}) };
        }
        return first;
      }
      // A number with words that are not a known label: is the whole thing a text the app shows?
      if (!quoted && texts) {
        const said = middle.filter((t) => t.quote || !(fillerTok(ctx, t) || inSet(WORDS.subject, t) || inSet(WORDS.aux, t) || inSet(WORDS.receive, t) || inSet(WORDS.shown, t) || inSet(WORDS.that, t)));
        const whole = lookup(ctx, said.length > 0 ? said : middle, texts, 'text', 'text');
        if (whole.named && !whole.named.soft) return visibility(source, whole.named, negative);
      }
      if (!quoted) return question(clause, 'which-label', rawOf(labelWords), glossaryOptions(ctx, rawOf(labelWords), 'label', options.length > 0 ? options : (labels ?? [])));
    } else if (numberAt >= 0 && !quoted) {
      // Just a number: look for it as text, exactly as written.
      const said = rawOf(middle.filter((t) => t === valueToken || t === unit));
      return visibility(source, { name: said, soft: false, match: { said, matched: said, how: 'as-written', kind: 'text' } }, negative);
    }
  }
  /* A text that is (or is not) on the screen. */
  if (quoted) {
    const beyond = ctx.depth === 0 ? beyondText(ctx, tokens) : 'none';
    if (beyond === 'more') return question(clause, 'no-action', sourceOf(clause));
    const part = visibility(source, literal(quoted, texts, 'text'), negative);
    if (beyond === 'maybe' && part.status === 'ok') part.guess = true;
    return part;
  }
  const words = middle.filter((t) => !fillerTok(ctx, t) || middle.length <= 2);
  if (words.length === 0) return judged ? vague() : question(clause, 'which-text', '');
  if (!texts) {
    if (judged && !sawShown) return vague();
    const said = rawOf(middle);
    return visibility(source, { name: said, soft: false, match: { said, matched: said, how: 'as-written', kind: 'text' } }, negative);
  }
  let found = lookup(ctx, words, texts, 'text', 'text');
  // "the welcome message": the word "message" only says that it is a text.
  const lean = words.filter((t) => !inSet(WORDS.textNoun, t));
  if (!found.named && lean.length > 0 && lean.length < words.length) found = lookup(ctx, lean, texts, 'text', 'text');
  if (found.named && (!judged || !found.named.soft)) {
    const part = visibility(source, found.named, negative);
    // The shortest stretch that already names this text; what is left around it may name a place.
    if (!found.named.soft && !tokens.some((t) => t.quote)) {
      shortest: for (let length = 1; length < b - a; length++) {
        for (let from = a; from + length <= b; from++) {
          const res = resolveName(tokens.slice(from, from + length), texts, ctx.glossary, ['text']);
          if (res.best && res.best.name === found.named.name && res.best.score >= CONFIDENT) {
            a = from;
            b = from + length;
            break shortest;
          }
        }
      }
    }
    // Words left outside the text: a place ("the cart should say ...") is opened first; anything else makes this a guess to confirm.
    const extra = [...tokens.slice(0, a), ...tokens.slice(b)].filter(
      (t) => !t.quote && !(fillerTok(ctx, t) || inSet(WORDS.not, t) || inSet(WORDS.gone, t) || inSet(WORDS.shown, t) || inSet(WORDS.that, t) || inSet(WORDS.equals, t) || inSet(WORDS.textNoun, t) || inSet(WORDS.empty, t) || inSet(WORDS.subject, t) || inSet(WORDS.aux, t) || inSet(WORDS.into, t)),
    );
    if (extra.length > 0 && part.status === 'ok' && ctx.depth === 0) {
      const place = findPage(ctx, extra);
      if (place.pageId && place.match && place.match.how !== 'partial') {
        part.steps.unshift({ kind: 'open', source, pageId: place.pageId, path: pagePath(ctx.profile, place.pageId, ctx.locale) });
        part.matches.push(place.match);
      } else part.guess = true;
    }
    return part;
  }
  if (judged) return vague();
  // The name of a button or link is on the screen too ("check that the Log out button is there").
  if (ctx.lexicon) {
    const named = tokens.filter((t) => !t.quote && !(inSet(WORDS.not, t) || inSet(WORDS.gone, t) || inSet(WORDS.shown, t) || inSet(WORDS.that, t) || inSet(WORDS.equals, t)));
    const control = lookup(ctx, named.length > 0 ? named : middle, ctx.lexicon.buttons, 'text', 'button');
    if (control.named && !control.named.soft) return visibility(source, control.named, negative);
  }
  // The exact words appear inside something the app shows: look for them as written. This is a guess the user confirms.
  const said = rawOf(middle);
  const saidNorm = normalize(said);
  const guessed = (part: Part): Part => {
    if (part.status === 'ok') part.guess = true;
    return part;
  };
  if (saidNorm.length >= 3 && texts.some((text) => text.includes(said))) return guessed(visibility(source, { name: said, soft: false, match: { said, matched: said, how: 'exact', kind: 'text' } }, negative));
  const holder = texts.filter((text) => normalize(text).includes(saidNorm));
  if (saidNorm.length >= 3 && holder.length === 1 && holder[0]) return visibility(source, { name: holder[0], soft: false, match: { said, matched: holder[0], how: 'partial', kind: 'text' } }, negative);
  const options = found.options.length > 0 ? found.options : holder;
  return question(clause, 'which-text', said, [...glossaryOptions(ctx, said, 'text', options), { label: said, rewritePart: `${sourceOf(clause.slice(0, clause.length - tokens.length))} "${said}" ${negative ? WORD_NOT_VISIBLE[ctx.locale] : WORD_VISIBLE[ctx.locale]}`.trim() }]);
}

const WORD_VISIBLE: Record<Locale, string> = { en: 'is visible', ar: 'ظاهر' };
const WORD_NOT_VISIBLE: Record<Locale, string> = { en: 'is not visible', ar: 'غير ظاهر' };

function valueSpec(number: Token, unit: Token | undefined): ValueSpec {
  const spec: ValueSpec = { number: numberOf(number.norm) ?? 0 };
  if (unit) spec.unit = unit.raw;
  else if (number.norm.endsWith('%')) spec.unit = '%';
  return spec;
}

function visibility(source: string, named: Named, negative: boolean): Part {
  return { status: 'ok', source, matches: [named.match], steps: [{ kind: negative ? 'expectHidden' : 'expectVisible', source, text: named.name }] };
}

/* ---------- Flows from the app profile ---------- */

function clauseIds(ctx: Ctx, tokens: Token[]): Array<{ id: string; tokens: Token[] }> {
  const plain = tokens.filter((t) => !t.quote);
  const keys = plain.map((t) => pickKey(t, ctx));
  const out: Array<{ id: string; tokens: Token[] }> = [];
  for (let i = 0; i < keys.length; ) {
    const span = conceptAt(keys, i);
    const length = span?.length ?? 1;
    out.push({ id: span?.id ?? keys[i] ?? '', tokens: plain.slice(i, i + length) });
    i += length;
  }
  return out;
}

interface Modifier {
  mode: 'wrong' | 'empty' | 'upper' | 'lower' | 'spaced';
  tokens: Token[];
}

const RIGHT = new Set(['صحيح', 'صحيحه', 'صح', 'الصح', 'الصحيح', 'الصحيحه', 'مضبوط', 'مضبوطه', 'سليم', 'سليمه', 'correct', 'right', 'valid', 'normal', 'usual', 'proper', 'real']);

function modifiers(tokens: Token[]): Modifier[] {
  const out: Modifier[] = [];
  // "the coupon save10 in lowercase": the value is already written the way it is meant.
  const written = tokens.some((t) => t.quote || valueLike(t));
  tokens.forEach((t, i) => {
    if (t.quote) return;
    const next = tokens[i + 1];
    if (inSet(WORDS.not, t) && next && !next.quote && RIGHT.has(next.norm)) out.push({ mode: 'wrong', tokens: [t, next] });
    else if (inSet(WORDS.wrong, t)) out.push({ mode: 'wrong', tokens: [t] });
    else if (inSet(WORDS.empty, t) && !(next && !next.quote && RIGHT.has(next.norm))) out.push({ mode: 'empty', tokens: [t] });
    else if (written) return;
    else if (WORDS.upper.has(t.norm)) out.push({ mode: 'upper', tokens: [t] });
    else if (WORDS.lower.has(t.norm)) out.push({ mode: 'lower', tokens: [t] });
    else if (WORDS.spaced.has(t.norm)) out.push({ mode: 'spaced', tokens: [t] });
  });
  return out;
}

/** Which of this flow's fields the words mention ("password", "الباسورد"). */
function fieldMentions(macro: Prepared, tokens: Token[]): Array<{ field: string; tokens: Token[]; given?: Token }> {
  const names = [...new Set(macro.fills.map((f) => f.field))];
  const out: Array<{ field: string; tokens: Token[]; given?: Token }> = [];
  const used = new Set<Token>();
  for (let length = 3; length >= 1; length--) {
    for (let i = 0; i + length <= tokens.length; i++) {
      const span = tokens.slice(i, i + length);
      if (span.some((t) => t.quote || used.has(t))) continue;
      const res = resolveName(span, names);
      if (!res.best || res.best.score < CONFIDENT) continue;
      // Take the rest of the field's own name too ("the mobile" + "number").
      const own = candidate(res.best.name).plain;
      let end = i + length;
      for (let next = tokens[end]; next && !next.quote && !used.has(next) && own.has(key(next.norm)); next = tokens[end]) {
        span.push(next);
        end++;
      }
      span.forEach((t) => used.add(t));
      const mention: { field: string; tokens: Token[]; given?: Token } = { field: res.best.name, tokens: span };
      const after = tokens[end];
      if (after && (after.quote || valueLike(after))) mention.given = after;
      out.push(mention);
    }
  }
  return out;
}

function matchMacro(ctx: Ctx, tokens: Token[], strict: boolean): { macro: Prepared; phrase: Phrase } | null {
  const ids = new Set(clauseIds(ctx, tokens).map((s) => s.id));
  let best: { macro: Prepared; phrase: Phrase; score: number } | null = null;
  for (const macro of ctx.macros) {
    // "remove two items" is not "add two items": a flow never answers to another action's name.
    if ([...ids].some((id) => ACTION_CONCEPTS.has(id) && !macro.allIds.has(id))) continue;
    for (const phrase of macro.phrases) {
      let hit = 0;
      let missing = false;
      let verbMissing = false;
      for (const id of phrase.ids) {
        if (ids.has(id)) hit++;
        else if (strict || !phrase.verbs.has(id)) missing = true;
        else verbMissing = true;
      }
      // Without its verb, a flow is only recognised when at least two other words name it ("expired coupon").
      const needs = [...phrase.ids].filter((id) => !phrase.verbs.has(id)).length;
      if (missing || hit === 0 || (verbMissing && needs < 2)) continue;
      if (!best || hit > best.score) best = { macro, phrase, score: hit };
    }
  }
  return best;
}

function runMacro(ctx: Ctx, clause: Token[], tokens: Token[], macro: Prepared, phrase: Phrase | null): Part {
  const source = sourceOf(clause);
  const spans = clauseIds(ctx, tokens);
  const consumed = new Set<Token>();
  for (const span of spans) if (macro.allIds.has(span.id)) span.tokens.forEach((t) => consumed.add(t));
  // How many: a digit, a number word, an Arabic dual ("منتجين"), or one.
  let count: number | undefined = phrase?.fixedCount;
  let plural = false;
  if (phrase?.hasCount && count === undefined) {
    for (const t of tokens) {
      if (t.quote) continue;
      const n = numberOf(t.norm) ?? numberWord(t.norm) ?? numberWord(k(t));
      if (n !== null && count === undefined) {
        count = n;
        consumed.add(t);
      }
    }
    for (const span of spans) {
      if (!phrase.ids.has(span.id) || phrase.verbs.has(span.id)) continue;
      const word = span.tokens[span.tokens.length - 1];
      if (!word) continue;
      if (hasArabic(word.norm) ? /(?:ين|ان)$/.test(word.norm) && word.norm.length >= 5 : false) count ??= 2;
      else if (hasArabic(word.norm) ? word.norm.endsWith('ات') : word.norm.endsWith('s')) plural = true;
    }
    // "add all the items": as many as the flow knows.
    const whole = tokens.find((t) => !t.quote && inSet(WORDS.whole, t));
    const most = macro.def.each?.[ctx.locale]?.length;
    if (count === undefined && whole && most) {
      count = most;
      consumed.add(whole);
    }
    if (count === undefined) {
      if (plural) {
        const noun = rawOf(tokens.filter((t) => consumed.has(t)));
        return question(clause, 'how-many', noun, [1, 2, 3].map((n) => ({ label: String(n), rewritePart: source.replace(noun, noun.replace(/(\S+)$/, `${n} $1`)) })));
      }
      count = 1;
    }
  }
  // "with a wrong password", "بدون كلمة مرور": change one field of the flow.
  const mods = modifiers(tokens);
  const mentions = fieldMentions(macro, tokens);
  const overrides = new Map<string, string>();
  const shown: Override[] = [];
  mods.forEach((m) => m.tokens.forEach((t) => consumed.add(t)));
  mentions.forEach((m) => m.tokens.forEach((t) => consumed.add(t)));
  if (mods.length > 0) {
    if (mentions.length === 0) {
      const fields = [...new Set(macro.fills.map((f) => f.field))];
      return question(clause, 'which-field', rawOf(mods.flatMap((m) => m.tokens)), fields.slice(0, 4).map((field) => ({ label: field, rewritePart: `${source} "${field}"` })));
    }
    // Each field takes the word nearest to it; a field said to be right ("the correct mobile but a wrong PIN") stays as it is.
    const at = (t: Token | undefined): number => (t ? tokens.indexOf(t) : -1);
    const gapTo = (mention: (typeof mentions)[number], index: number): number => {
      const from = at(mention.tokens[0]);
      const to = at(mention.tokens[mention.tokens.length - 1]);
      return index < from ? from - index : index > to ? index - to : 0;
    };
    // "the demo email but leave the password empty": a change word belongs to the field nearest to it, and to no other.
    const owner = new Map<(typeof mentions)[number], Modifier>();
    for (const mod of mods) {
      const index = at(mod.tokens[0]);
      const nearest = mentions.slice().sort((a, b) => gapTo(a, index) - gapTo(b, index))[0];
      if (nearest && !owner.has(nearest)) owner.set(nearest, mod);
    }
    for (const mention of mentions) {
      const gap = (index: number): number => gapTo(mention, index);
      const taken = new Set(mods.flatMap((m) => m.tokens));
      const saidRight = tokens.some((t, index) => !t.quote && RIGHT.has(t.norm) && !taken.has(t) && gap(index) <= 2 && mentions.every((other) => other === mention || Math.min(Math.abs(index - at(other.tokens[0])), Math.abs(index - at(other.tokens[other.tokens.length - 1]))) >= gap(index)));
      if (saidRight) continue;
      const nearest = owner.get(mention);
      if (!nearest) continue;
      const mode = nearest.mode;
      const original = macro.fills.find((f) => f.field === mention.field)?.value ?? '';
      const value = mode === 'empty' ? '' : mode === 'upper' ? original.toUpperCase() : mode === 'lower' ? original.toLowerCase() : mode === 'spaced' ? ` ${original} ` : wrongValue(original);
      overrides.set(mention.field, value);
      shown.push({ field: mention.field, mode });
    }
    if (shown.length === 0) return question(clause, 'which-field', rawOf(mods.flatMap((m) => m.tokens)), [...new Set(macro.fills.map((f) => f.field))].slice(0, 4).map((field) => ({ label: field, rewritePart: `${source} "${field}"` })));
  } else {
    for (const mention of mentions) {
      if (!mention.given) continue;
      overrides.set(mention.field, mention.given.raw);
      shown.push({ field: mention.field, mode: 'given' });
      consumed.add(mention.given);
    }
  }
  // "log in with someone@example.test": a value without its field name goes to the only field of that shape.
  let guessed = false;
  if (mods.length === 0) {
    const shape = (value: string): string => (value.includes('@') ? 'mail' : /^\d+$/.test(value) ? `digits${value.length}` : /^\d/.test(value) ? 'number' : 'text');
    for (const t of tokens) {
      if (consumed.has(t) || !(t.quote || valueLike(t))) continue;
      const fits = [...new Set(macro.fills.filter((f) => shape(f.value) === shape(t.quote ? t.raw : t.norm) && !overrides.has(f.field)).map((f) => f.field))];
      const field = fits.length === 1 ? fits[0] : undefined;
      if (!field || phrase?.hasCount) continue;
      overrides.set(field, t.raw);
      shown.push({ field, mode: 'given' });
      consumed.add(t);
      guessed = true;
    }
  }
  const unknown = tokens.filter((t) => !consumed.has(t) && !t.quote && /[\p{L}\p{N}]/u.test(t.raw) && !fillerTok(ctx, t) && !inSet(WORDS.towards, t) && !inSet(WORDS.withValue, t) && !inSet(WORDS.into, t) && !inSet(WORDS.that, t) && !inSet(WORDS.equals, t) && !inSet(WORDS.subject, t) && !inSet(WORDS.aux, t) && !WORDS.and.has(t.norm) && !RIGHT.has(t.norm) && !inSet(WORDS.whole, t) && !verbAt([t.norm], 0));
  const quotedExtra = tokens.filter((t) => t.quote && !consumed.has(t));
  if (unknown.length > 0 || quotedExtra.length > 0) {
    const term = rawOf([...unknown, ...quotedExtra]);
    // "Not" is never a word to ignore.
    const options: QuestionOption[] = unknown.length > 0 && quotedExtra.length === 0 && !unknown.some(isNot) ? [{ label: term, glossary: { term: unknown.map((t) => t.raw).join(' '), locale: ctx.locale, kind: 'ignore', value: '' } }] : [];
    return question(clause, 'unknown-words', term, options);
  }
  const steps = expandMacro(ctx, macro, count ?? 1, source, overrides);
  if (!Array.isArray(steps)) return question(clause, 'count-out-of-range', String(count), [], String(steps.max));
  const part: Part = { status: 'ok', source, steps, matches: [], macroId: macro.def.id };
  if (phrase?.hasCount && count !== undefined) part.count = count;
  if (shown.length > 0) part.overrides = shown;
  if (guessed) part.guess = true;
  // The right value written another way: nobody can say in advance what the app should do, so the user looks.
  if (shown.some((o) => o.mode === 'upper' || o.mode === 'lower' || o.mode === 'spaced')) part.intent = 'look';
  return part;
}

/** "wrong password" names a flow by itself when only one flow fills that field. */
/** Only a verb was said, and exactly one flow is about that verb. */
function soleOwner(ctx: Ctx, span: Token[]): { macro: Prepared; phrase: Phrase } | null {
  const said = clauseIds(ctx, span).filter((part) => !part.tokens.every((x) => fillerTok(ctx, x) || inSet(WORDS.subject, x)));
  const id = said.length === 1 ? said[0]?.id : undefined;
  const owners = id ? ctx.macros.filter((macro) => macro.phrases.some((phrase) => phrase.verbs.has(id))) : [];
  const owner = owners.length === 1 ? owners[0] : undefined;
  const phrase = owner?.phrases[0];
  return owner && phrase ? { macro: owner, phrase } : null;
}

function macroByModifier(ctx: Ctx, tokens: Token[]): Prepared | null {
  if (modifiers(tokens).length === 0) return null;
  const hits = ctx.macros.filter((macro) => fieldMentions(macro, tokens).length > 0);
  return hits.length === 1 && hits[0] ? hits[0] : null;
}

/* ---------- One action ---------- */

type Interpreted = Part | { goal: Goal; source: string };
type OkPart = Extract<Part, { status: 'ok' }>;

interface Reading {
  /** The only clause of the sentence: a place named alone is then a broad goal. */
  solo?: boolean;
  /** Already inside "make sure I can ...": do not look for that shape again. */
  plain?: boolean;
}

const hasAction = (steps: readonly DraftStep[]): boolean => steps.some((s) => s.kind === 'open' || s.kind === 'click' || s.kind === 'fill');

/** A place or feature named on its own. With `sureOnly`, returns null unless the name is a sure match. */
function topic(ctx: Ctx, clause: Token[], rest: Token[], sureOnly = false): Interpreted | null {
  const words = strip(ctx, rest, new Set([...WORDS.towards, ...WORDS.that]));
  if (words.length === 0 || words.every((t) => inSet(WORDS.whole, t) || fillerTok(ctx, t))) {
    return sureOnly && rest.length === 0 ? null : { goal: { topic: rawOf(rest) || rawOf(clause) }, source: sourceOf(clause) };
  }
  const found = findPage(ctx, words.filter((t) => !inSet(WORDS.whole, t)));
  if (found.pageId && (!sureOnly || found.match?.how !== 'partial')) return { goal: { pageId: found.pageId, topic: rawOf(words) }, source: sourceOf(clause) };
  if (sureOnly) return null;
  return question(clause, 'which-feature', rawOf(words), pageOptions(ctx, rawOf(words), found.options));
}

/** "twice", "3 times", "مرتين": how often to do it. The words are taken out. */
function repeatOf(tokens: Token[]): { count: number; tokens: Token[] } {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t || t.quote) continue;
    const fixed = t.norm === 'twice' || t.norm === 'مرتين' ? 2 : t.norm === 'thrice' ? 3 : 0;
    if (fixed) return { count: fixed, tokens: [...tokens.slice(0, i), ...tokens.slice(i + 1)] };
    const n = numberOf(t.norm) ?? numberWord(t.norm);
    const next = tokens[i + 1];
    if (n !== null && n >= 2 && n <= 5 && next && !next.quote && (next.norm === 'times' || next.norm === 'time' || next.norm === 'مرات')) return { count: n, tokens: [...tokens.slice(0, i), ...tokens.slice(i + 2)] };
  }
  return { count: 1, tokens };
}

/** "is", "gets", "يكون": they tie a subject to what is said about it and are no part of an action. */
const LINKING = new Set(['be', 'been', 'being', 'was', 'were', 'gets', 'get', 'got', 'becomes', 'يكون', 'تكون', 'صار', 'يصير', 'تصير']);

interface Frame {
  /** The action the expectation is about; empty when the clause only states the expectation. */
  core: Token[];
  intent: 'works' | 'refused';
  pure: boolean;
  /** "can I ...?" without "make sure": a question, not a claim. */
  asked: boolean;
  /** Said with "can", "can't" or "lets me": an action is certainly meant. */
  able: boolean;
}

/**
 * "make sure I can log out", "check that login fails", "ما يخليني ادخل", "يطلع خطأ":
 * the user expects an action to work or to be refused, without naming a text.
 */
function frameOf(ctx: Ctx, tokens: Token[], lead: boolean): Frame | null {
  /** Words that name a field of some flow: "right" next to one describes the value. */
  let fieldTok: Set<Token> | undefined;
  let can = false;
  let cant = false;
  let letIn = false;
  let works = false;
  let fails = false;
  let neg = false;
  const core: Token[] = [];
  const light = (x: Token): boolean => fillerTok(ctx, x) || inSet(WORDS.that, x) || inSet(WORDS.subject, x) || inSet(WORDS.aux, x) || inSet(WORDS.shown, x) || inSet(WORDS.receive, x) || inSet(WORDS.equals, x) || inSet(WORDS.textNoun, x);
  const content = (): boolean => core.some((x) => x.quote || !light(x));
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t) continue;
    if (t.quote) {
      core.push(t);
      continue;
    }
    const prev = tokens[i - 1];
    const next = tokens[i + 1];
    fieldTok ??= new Set(ctx.macros.flatMap((macro) => fieldMentions(macro, tokens).flatMap((mention) => mention.tokens)));
    let back = i - 1;
    while (back >= 0 && tokens[back] && !tokens[back]?.quote && fillerTok(ctx, tokens[back])) back--;
    const shownWord = tokens[back];
    const afterShown = !!shownWord && !shownWord.quote && (inSet(WORDS.shown, shownWord) || inSet(WORDS.receive, shownWord) || inSet(WORDS.textNoun, shownWord));
    if (inSet(WORDS.cant, t)) cant = true;
    else if (RIGHT.has(t.norm) && ((!!prev && fieldTok.has(prev)) || (!!next && fieldTok.has(next)))) core.push(t);
    else if (inSet(WORDS.can, t) && !content()) can = true;
    else if (inSet(WORDS.letIn, t) && (lead || neg || hasArabic(t.norm) || /s$|ed$/.test(t.norm) || (!!prev && inSet(WORDS.system, prev)))) letIn = true;
    // "خطأ" is also "wrong": next to a field it describes the value, not the outcome.
    else if (inSet(WORDS.fails, t) && !(inSet(WORDS.wrong, t) && content() && !afterShown)) fails = true;
    else if (inSet(WORDS.works, t) && (lead || content())) works = true;
    else if (WORDS.negate.has(t.norm) && !(next && !next.quote && RIGHT.has(next.norm))) neg = true;
    // "is the error clear" asks for a judgement, not for an outcome.
    else if (inSet(WORDS.judgement, t) && !inSet(WORDS.works, t)) return null;
    else if (inSet(WORDS.aux, t) || LINKING.has(t.norm)) continue;
    else core.push(t);
  }
  if (!(can || cant || letIn || works || fails)) return null;
  const pure = core.every(
    (t) =>
      !t.quote &&
      (fillerTok(ctx, t) || inSet(WORDS.that, t) || inSet(WORDS.subject, t) || inSet(WORDS.aux, t) || inSet(WORDS.receive, t) || inSet(WORDS.shown, t) || inSet(WORDS.textNoun, t) || inSet(WORDS.equals, t) || inSet(WORDS.into, t) || inSet(WORDS.towards, t)),
  );
  let from = 0;
  for (let t = core[from]; t && !t.quote && (inSet(WORDS.that, t) || inSet(WORDS.subject, t) || inSet(WORDS.aux, t) || fillerTok(ctx, t) || t.norm === 'to'); t = core[from]) from++;
  const refused = cant || (fails && !neg) || (neg && !fails);
  return { core: core.slice(from), intent: refused ? 'refused' : 'works', pure, asked: !lead && can && !works && !fails && !cant && !neg, able: can || cant || letIn };
}

function tryFrame(ctx: Ctx, clause: Token[], tokens: Token[], lead: boolean): Part | null {
  const frame = frameOf(ctx, tokens, lead);
  if (!frame) return null;
  const source = sourceOf(clause);
  if (frame.pure) {
    // A real text of the app wins over a general word: "Error 17" is a text, "an error" is an outcome.
    const words = tokens.filter((t) => !t.quote && !(fillerTok(ctx, t) || inSet(WORDS.that, t) || inSet(WORDS.subject, t) || inSet(WORDS.aux, t) || inSet(WORDS.receive, t) || inSet(WORDS.shown, t) || inSet(WORDS.equals, t)));
    if (ctx.lexicon && words.length > 0) {
      const found = lookup(ctx, words, ctx.lexicon.texts, 'text', 'text');
      if (found.named && !found.named.soft) return null;
    }
    return { status: 'ok', source, steps: [], matches: [], expects: frame.intent };
  }
  if (frame.core.length === 0) return null;
  const inner = interpretAny(frame.core, ctx, { plain: true });
  // "make sure I can't book": an action is meant; if it is not clear which, ask that, and never read it as a text.
  if (!('goal' in inner) && inner.status === 'question' && frame.able && startsAction(frame.core, 0, ctx)) return { ...inner, source };
  if ('goal' in inner || inner.status !== 'ok' || !hasAction(inner.steps) || inner.observe || inner.steps.some((s) => isCheck(s as Step))) return null;
  return { ...inner, source, steps: inner.steps.map((s) => ({ ...s, source }) as DraftStep), intent: frame.asked ? 'look' : frame.intent };
}

/**
 * A clause that asks "what happens" may still say to DO something ("leave it empty, what happens").
 * Those words must never be swallowed by the question: a typed code, a changed field, an unknown word.
 */
function saysMore(ctx: Ctx, tokens: Token[]): boolean {
  return tokens.some((t) => {
    if (t.quote) return true;
    if (codeLike(ctx, t) || inSet(WORDS.wrong, t) || inSet(WORDS.empty, t)) return true;
    if (fillerTok(ctx, t) || inSet(WORDS.what, t) || inSet(WORDS.outcome, t) || inSet(WORDS.shown, t) || inSet(WORDS.equals, t) || inSet(WORDS.receive, t) || inSet(WORDS.subject, t) || inSet(WORDS.aux, t) || inSet(WORDS.that, t) || inSet(WORDS.textNoun, t) || inSet(WORDS.cond, t) || inSet(WORDS.into, t) || inSet(WORDS.towards, t)) return false;
    const id = pickKey(t, ctx);
    if (verbAt([t.norm], 0)) return !['CHECK', 'SEE', 'TEST'].includes(verbAt([t.norm], 0)?.cls ?? '');
    // A word the app itself uses (a label, a page) is what the question is about.
    return !(ctx.known.has(id) || alternatives(t.norm).some((option) => ctx.known.has(option))) || ACTION_CONCEPTS.has(id);
  });
}

/** A value the user typed as is: a code, an address, a number with letters. */
function codeLike(ctx: Ctx, t: Token): boolean {
  if (t.quote) return true;
  if (/@/.test(t.raw)) return true;
  if (/\d/.test(t.norm) && /[A-Za-z]/.test(t.raw)) return true;
  return /^[A-Z]{3,}$/.test(t.raw) && !isKnownUnit(t.raw) && !ctx.known.has(key(t.norm)) && !KNOWN_WORDS.has(key(t.norm));
}

/** The thing a family button is about: "Dr. Lina" in "Book: Dr. Lina". */
function itemOf(name: string): string | null {
  const at = name.indexOf(': ');
  return at > 0 ? name.slice(at + 2) : null;
}

/**
 * An action named by what it does: "remove the dates box", "apply coupon SAVE10",
 * "book Dr. Huda and Dr. Omar", "cancel it". The words are matched to the app's own buttons.
 */
function parseAct(ctx: Ctx, clause: Token[], tokens: Token[]): Part | null {
  const lex = ctx.lexicon;
  if (!lex) return null;
  const source = sourceOf(clause);
  const names = [...lex.buttons, ...(lex.expectedButtons ?? [])];
  const plain = tokens.filter((t) => !t.quote);
  const head = conceptAt(plain.map((t) => pickKey(t, ctx)), 0);
  const actionId = head && ACTION_CONCEPTS.has(head.id) ? head.id : null;
  const headTokens = plain.slice(0, actionId ? (head?.length ?? 0) : 0);
  const does = (name: string): boolean => !actionId || candidate(name).ids.has(actionId);
  const expected = new Set(lex.expectedButtons ?? []);
  const press = (list: Named[], guess = false): Part => {
    const part: OkPart = { status: 'ok', source, matches: list.map((n) => n.match), steps: list.map((n) => ({ kind: 'click', source, target: { name: n.name } }) as DraftStep) };
    if (guess || list.some((n) => expected.has(n.name))) part.guess = true;
    return part;
  };
  const find = (words: Token[]): { named?: Named; options: string[] } => {
    // Only the buttons that do this action compete: "book ... appointment" is not the "My appointments" link.
    const pool = names.filter(does);
    const found = lookup(ctx, words, pool.length > 0 ? pool : names, 'button', 'button');
    if (!found.named) {
      const options = found.options.filter(does);
      const sole = readyOne(ctx, words, options);
      if (!sole) return { options };
      found.named = sole;
    }
    if (!does(found.named.name)) return { options: names.filter(does).slice(0, 4) };
    const named = found.named;
    // The user gave the action and the whole item ("add saffron" for "Add to cart: Saffron"): the rest of the name is the same on every such button.
    const item = itemOf(named.name);
    if (named.soft && item && actionId) {
      const said = new Set(clauseIds(ctx, words).map((part) => part.id));
      const stranger = (id: string): boolean => !candidate(named.name).ids.has(id) && !isFiller(id) && !FUNCTION_WORDS.has(id) && !/^[A-Z_]+$/.test(id);
      if ([...candidate(item).ids].every((id) => said.has(id)) && ![...said].some(stranger)) return { named: { ...named, soft: false, match: { ...named.match, how: 'synonym' } }, options: [] };
    }
    return { named, options: found.options };
  };

  /* A value: "apply coupon SAVE10" types it where it belongs and presses the button attached to that field. */
  const valueToken = tokens.find((t) => t.quote) ?? plain.slice(headTokens.length).find((t) => codeLike(ctx, t));
  if (valueToken) {
    const others = plain.filter((t) => t !== valueToken);
    const nouns = strip(ctx, others.slice(headTokens.length), new Set([...WORDS.withValue, ...WORDS.into, ...WORDS.towards, ...WORDS.equals]));
    const fieldNames = lex.fields.map((f) => f.name);
    let field: Named | undefined;
    let button: string | undefined;
    if (nouns.length > 0 && !nouns.every((t) => fillerTok(ctx, t))) {
      const found = lookup(ctx, nouns, fieldNames, 'field', 'field');
      if (found.named && !found.named.soft) field = found.named;
    }
    if (!field && others.length > 0) {
      const found = find(others);
      const owners = found.named ? Object.entries(lex.fieldSubmit ?? {}).filter(([, submit]) => submit === found.named?.name) : [];
      const owner = owners.length === 1 ? owners[0] : undefined;
      if (found.named && owner) {
        field = { name: owner[0], soft: found.named.soft, match: { said: rawOf(others), matched: owner[0], how: 'inferred', kind: 'field' } };
        button = found.named.name;
      }
    }
    if (field) {
      button ??= actionId !== 'ADD' ? lex.fieldSubmit?.[field.name] : undefined;
      const steps: DraftStep[] = [{ kind: 'fill', source, target: { name: field.name }, value: valueToken.raw }];
      if (button) steps.push({ kind: 'click', source, target: { name: button } });
      const part: OkPart = { status: 'ok', source, matches: [field.match], steps };
      if (field.soft) part.guess = true;
      return part;
    }
  }

  const words = tokens.flatMap((t) => (t.quote ? tokenize(t.raw) : [t]));
  /* "add saffron and cardamom": one action, several things. Looked for first, so that no named thing is ever dropped. */
  const several = (list: Token[]): Part | null => {
  const objects = list.slice(headTokens.length);
  const pieces: Token[][] = [[]];
  for (const t of objects) {
    const last = pieces[pieces.length - 1] ?? [];
    if (WORDS.and.has(t.norm)) {
      if (last.length > 0) pieces.push([]);
      continue;
    }
    const bare = hasArabic(t.norm) && t.norm.startsWith('و') && t.norm.length >= 2 && !ctx.known.has(key(t.norm)) ? { ...t, raw: t.raw.slice(1), norm: t.norm.slice(1) } : null;
    if ((t.sepBefore || t.conj) && last.length > 0) pieces.push([t]);
    else if (bare && last.length > 0 && (ctx.known.has(key(bare.norm)) || alternatives(bare.norm).some((option) => ctx.known.has(option)))) pieces.push([bare]);
    else last.push(t);
  }
  if (pieces.length >= 2 && pieces.every((piece) => piece.length > 0)) {
    const found = pieces.map((piece) => find([...headTokens, ...piece]).named);
    const family = new Set(found.map((n) => (n && itemOf(n.name) !== null ? n.name.slice(0, n.name.indexOf(': ')) : '')));
    // "book Dr. Omar and Dr. Lina": "book" is the app's own word, so every name must be one button of the same family.
    if (found.every((n): n is Named => !!n) && (actionId || (family.size === 1 && !family.has('')))) return press(found as Named[]);
  }
  return null;
  };
  const many = several(words);
  if (many) return many;
  const direct = find(words);
  if (direct.named) {
    // "apply the insurance": the button belongs to a field and no value was given, so the value is asked for.
    const owner = actionId ? Object.entries(lex.fieldSubmit ?? {}).find(([, submit]) => submit === direct.named?.name)?.[0] : undefined;
    const said = words.slice(headTokens.length).filter((t) => !fillerTok(ctx, t));
    const fieldIds = owner ? candidate(owner).ids : new Set<string>();
    if (owner && said.length > 0 && said.every((t) => clauseIds(ctx, [t]).some((part) => fieldIds.has(part.id))) && !candidate(direct.named.name).ids.has(pickKey(said[0] as Token, ctx))) {
      const values = (ctx.profile.inputs ?? []).find((input) => input.field[ctx.locale] === owner)?.values ?? [];
      return question(clause, 'what-value', owner, values.slice(0, 4).map((value) => ({ label: value, rewritePart: `${source} ${value}` })));
    }
    return press([direct.named]);
  }

  /* "from the cart", "من السلة": where it is, not what it is. */
  let placed: Token[] | undefined;
  for (let at = words.length - 1; at >= Math.max(1, headTokens.length); at--) {
    const place = words.slice(at);
    const first = place[0];
    const prep = !!first && (inSet(WORDS.from, first) || inSet(WORDS.into, first) || inSet(WORDS.towards, first));
    const attached = !!first && hasArabic(first.norm) && /^(?:لل|بال|ل|ب)/.test(first.norm) && pickKey(first, ctx) !== key(first.norm);
    if (!prep && !attached) continue;
    const named = prep ? place.slice(1) : place;
    const page = named.length > 0 ? findPage(ctx, named) : { options: [] as string[], pageId: undefined, match: undefined };
    if (!page.pageId || page.match?.how === 'partial') continue;
    placed = words.slice(0, at);
    break;
  }

  const objects = (placed ?? words).slice(headTokens.length);
  const afterPlace = placed ? several(placed) : null;
  if (afterPlace) return afterPlace;
  if (placed) {
    const found = find(placed);
    if (found.named) return press([found.named]);
  }

  /* "add everything", "احذف كل شي": every button of this action's family. */
  if (actionId && objects.some((t) => inSet(WORDS.whole, t)) && !objects.some((t) => clauseIds(ctx, [t]).some((part) => !inSet(WORDS.whole, t) && !isFiller(part.id) && !FUNCTION_WORDS.has(part.id) && !/^[A-Z_]+$/.test(part.id)))) {
    const family = names.filter((name) => does(name) && itemOf(name) !== null);
    const prefixes = new Set(family.map((name) => name.slice(0, name.indexOf(': '))));
    if (family.length >= 2 && prefixes.size === 1) return press(family.map((name) => ({ name, soft: false, match: { said: rawOf(words), matched: name, how: 'inferred' as MatchHow, kind: 'button' as const } })));
  }

  /* "cancel it": the thing the sentence was just about. */
  const itemIds = new Set(names.filter(does).flatMap((name) => [...candidate(itemOf(name) ?? '').ids]));
  const nothingNamed = objects.every((t) => fillerTok(ctx, t) || inSet(WORDS.subject, t) || !clauseIds(ctx, [t]).some((part) => itemIds.has(part.id)));
  if (actionId && ctx.recentItem && nothingNamed) {
    const same = names.filter((name) => does(name) && itemOf(name) === ctx.recentItem);
    const only = same.length === 1 ? same[0] : undefined;
    const pronoun = objects.every((t) => fillerTok(ctx, t) || inSet(WORDS.subject, t));
    if (only) return press([{ name: only, soft: false, match: { said: rawOf(words), matched: only, how: 'inferred', kind: 'button' } }], !pronoun);
  }

  /* The only button that does this at all. */
  const doers = actionId ? names.filter(does) : [];
  const sole = doers.length === 1 ? doers[0] : undefined;
  const anyItem = new Set(names.flatMap((name) => [...candidate(itemOf(name) ?? '').ids]));
  const namesItem = objects.some((t) => clauseIds(ctx, [t]).some((part) => anyItem.has(part.id) && !/^[A-Z_]+$/.test(part.id)));
  if (sole && !namesItem && !objects.some((t) => !fillerTok(ctx, t) && !ctx.known.has(pickKey(t, ctx)) && !KNOWN_WORDS.has(pickKey(t, ctx)))) {
    return press([{ name: sole, soft: true, match: { said: rawOf(words), matched: sole, how: 'partial', kind: 'button' } }], true);
  }
  // "make sure I can't book": no item was named and one flow alone is about this action, so that flow is meant. Shown as a guess.
  if (actionId && !namesItem) {
    const own = soleOwner(ctx, tokens);
    const flow = own ? runMacro(ctx, clause, tokens, own.macro, null) : null;
    if (flow?.status === 'ok') {
      flow.guess = true;
      return flow;
    }
  }
  const shown = strip(ctx, words, WORDS.towards);
  const options = direct.options.length > 0 ? direct.options : doers.slice(0, 4);
  if (options.length > 0 || actionId) return question(clause, 'which-button', rawOf(shown), glossaryOptions(ctx, rawOf(shown), 'button', options));
  return null;
}

function look(source: string, steps: DraftStep[] = []): OkPart {
  return { status: 'ok', source, matches: [], steps: [...steps, { kind: 'observe', source }], observe: 'look' };
}

function interpretAny(clause: Token[], ctx: Ctx, reading: Reading = {}): Interpreted {
  let tokens = clause.slice();
  while (fillerTok(ctx, tokens[0])) tokens = tokens.slice(1);
  const source = sourceOf(clause);
  // Only small words: nothing to do here, and nothing to ask about either, when the sentence says more elsewhere.
  if (tokens.length === 0) return ctx.depth === 0 && !reading.solo ? { status: 'ok', source, steps: [], matches: [] } : question(clause, 'no-action', sourceOf(clause));
  if (ctx.depth === 0) {
    const repeat = repeatOf(tokens);
    if (repeat.count > 1 && repeat.tokens.length > 0) {
      const once = interpretAny(repeat.tokens, ctx, { plain: reading.plain ?? false });
      if (!('goal' in once) && once.status === 'ok' && hasAction(once.steps) && !once.steps.some((s) => isCheck(s as Step) || s.kind === 'observe')) {
        const steps: DraftStep[] = [];
        for (let n = 0; n < repeat.count; n++) steps.push(...once.steps.map((s) => ({ ...s, source }) as DraftStep));
        return { ...once, source, steps, times: repeat.count };
      }
    }
  }
  let norms = tokens.map((t) => (t.quote ? '\u0000' : t.norm));
  let verb = tokens[0]?.quote ? null : verbAt(norms, 0);
  let tested = false;
  if (verb?.cls === 'TEST') {
    tested = true;
    tokens = tokens.slice(verb.length);
    while (fillerTok(ctx, tokens[0])) tokens = tokens.slice(1);
    norms = tokens.map((t) => (t.quote ? '\u0000' : t.norm));
    verb = tokens[0] && !tokens[0].quote ? verbAt(norms, 0) : null;
    if (verb?.cls === 'TEST') verb = null;
  }
  // The name of an action wins over a shorter verb: "سجل خروج" is "log out", not "type"; "checking out" is not "check".
  if (verb && ctx.depth === 0) {
    const span = conceptAt(tokens.slice(0, 4).map((t) => (t.quote ? '\u0000' : pickKey(t, ctx))), 0);
    if (span && ACTION_CONCEPTS.has(span.id) && span.length > verb.length) verb = null;
  }
  const rest = verb ? tokens.slice(verb.length) : tokens;
  const cls: VerbClass | null = verb?.cls ?? null;
  // "confirm and pay": a checking word with nothing after it says nothing by itself.
  if (ctx.depth === 0 && (cls === 'CHECK' || cls === 'SEE') && rest.every((t) => fillerTok(ctx, t))) return { status: 'ok', source, steps: [], matches: [] };
  // "try X" does X and looks at what happens.
  const done = (result: Interpreted, literal = false): Interpreted => {
    if ('goal' in result || result.status !== 'ok') return result;
    if (tested && hasAction(result.steps) && !result.intent) result.intent = 'look';
    if (literal) result.literal = true;
    return result;
  };

  // "test the cart": a place or a feature with nothing else is a broad goal.
  if (tested && reading.solo && !tokens.some((t) => t.quote)) {
    const asTopic = topic(ctx, clause, tokens, true);
    if (asTopic && 'goal' in asTopic) return asTopic;
  }
  if (!verb && ctx.depth === 0) {
    const plain = tokens.filter((t) => !t.quote);
    // "what happens", "وش يصير": the user wants to look, not to assert.
    if (plain.length === tokens.length && plain.some((t) => inSet(WORDS.what, t)) && plain.some((t) => inSet(WORDS.outcome, t) || inSet(WORDS.receive, t) || inSet(WORDS.shown, t)) && !saysMore(ctx, tokens)) return look(source);
    // "what's in the cart": go there and look.
    if (inSet(WORDS.what, tokens[0])) {
      const words = strip(ctx, tokens.slice(1), new Set([...WORDS.into, ...WORDS.towards, ...WORDS.equals, ...WORDS.shown]));
      const found = words.length > 0 && !words.every((t) => fillerTok(ctx, t)) ? findPage(ctx, words) : undefined;
      if (found?.pageId && found.match && found.match.how !== 'partial') return look(source, [{ kind: 'open', source, pageId: found.pageId, path: pagePath(ctx.profile, found.pageId, ctx.locale) }]);
    }
  }
  // "the subtotal should be 60 SAR": the checking word sits in the middle.
  if (!verb) {
    for (let j = 1; j < tokens.length; j++) {
      const mid = tokens[j]?.quote ? null : verbAt(norms, j);
      if (mid?.cls !== 'CHECK') continue;
      const without = [...tokens.slice(0, j), ...tokens.slice(j + mid.length)];
      return (ctx.depth === 0 && !reading.plain ? tryFrame(ctx, clause, without, true) : null) ?? parseCheck(ctx, clause, without);
    }
  }
  if (ctx.depth === 0 && !reading.plain && (cls === null || cls === 'CHECK' || cls === 'SEE')) {
    const framed = tryFrame(ctx, clause, rest, cls !== null);
    if (framed) return framed;
  }
  if (ctx.depth === 0) {
    // A flow the profile knows wins unless the user clearly said click, open or check.
    const byModifier = macroByModifier(ctx, tokens);
    const strictVerb = cls === 'CLICK' || cls === 'NAV' || cls === 'CHECK' || cls === 'SEE';
    const matched = strictVerb ? null : matchMacro(ctx, tokens, cls === 'FILL' && !byModifier);
    if (matched && (cls !== 'FILL' || !rest.some((t) => t.quote) || byModifier)) {
      const flow = runMacro(ctx, clause, tokens, matched.macro, matched.phrase);
      // "book Dr. Huda": the flow leaves a word unexplained, and the same words name one button exactly.
      if (flow.status === 'question' && flow.question.code === 'unknown-words' && ctx.lexicon && startsAction(tokens, 0, ctx)) {
        const act = parseAct(ctx, clause, tokens);
        // Several named things ("book Dr. Omar and Dr. Lina") are kept even as a reading to confirm: none is dropped.
        if (act && act.status === 'ok' && (!softMatch(act) || act.steps.filter((step) => step.kind === 'click').length > 1)) return done(act);
      }
      return done(flow);
    }
    if (byModifier && !strictVerb) {
      const flow = runMacro(ctx, clause, tokens, byModifier, null);
      if (flow.status === 'ok') flow.unnamed = true;
      return done(flow);
    }
  }
  const actionFirst = (): boolean => {
    const span = conceptAt(tokens.slice(0, 4).map((t) => (t.quote ? '\u0000' : pickKey(t, ctx))), 0);
    return !!span && ACTION_CONCEPTS.has(span.id);
  };
  switch (cls) {
    case 'CHECK':
    case 'SEE': {
      // "check the cart" names a place, not an expectation: alone it is a broad goal; inside a longer sentence it means go there and look.
      const bare = !rest.some((t) => t.quote || numberOf(t.norm) !== null || inSet(WORDS.shown, t) || inSet(WORDS.not, t) || inSet(WORDS.gone, t) || inSet(WORDS.what, t) || inSet(WORDS.judgement, t));
      if (bare) {
        const asTopic = topic(ctx, clause, rest, true);
        if (asTopic && 'goal' in asTopic && asTopic.goal.pageId) {
          if (reading.solo) return asTopic;
          return look(source, [{ kind: 'open', source, pageId: asTopic.goal.pageId, path: pagePath(ctx.profile, asTopic.goal.pageId, ctx.locale) }]);
        }
      }
      // "see the total": a value with nothing expected of it. Go where it is and show it.
      if (bare && ctx.lexicon && ctx.depth === 0 && !reading.solo) {
        const words = strip(ctx, rest, new Set([...WORDS.towards, ...WORDS.that]));
        const label = words.length > 0 ? lookup(ctx, words, ctx.lexicon.valueLabels, 'label', 'label') : undefined;
        const pages = label?.named && !label.named.soft ? ctx.lexicon.labelPages?.[label.named.name] : undefined;
        const target = pages?.length === 1 ? pages[0] : undefined;
        if (label?.named && target) {
          const part = look(source, [{ kind: 'open', source, pageId: target, path: pagePath(ctx.profile, target, ctx.locale) }]);
          part.matches.push(label.named.match);
          return part;
        }
      }
      return parseCheck(ctx, clause, rest);
    }
    case 'NAV':
      return done(parseNav(ctx, clause, rest));
    case 'CLICK':
      return done(parseClick(ctx, clause, rest), true);
    case 'FILL': {
      const filled = parseFill(ctx, clause, rest);
      // "put saffron in the cart": the verb is also the name of an action.
      if (filled.status === 'question' && ctx.depth === 0 && actionFirst()) {
        const act = parseAct(ctx, clause, tokens);
        if (act && act.status === 'ok') return done(act);
      }
      return done(filled, true);
    }
    case 'ENTER': {
      // "ادخل" can mean go into a page, type a value, or log in.
      const hasValue = rest.some((t) => t.quote || valueLike(t));
      const words = strip(ctx, rest, WORDS.towards);
      const login = ctx.macros.find((m) => m.allIds.has('LOGIN'));
      // "ادخل بحسابي" (with my account) logs in; "ادخل على حسابي" (onto my account) opens a page.
      const withSomething = rest.some((t) => !t.quote && t.norm.startsWith('ب') && pickKey(t, ctx) !== key(t.norm));
      if (!hasValue && login && withSomething) return done(runMacro(ctx, clause, rest, login, null));
      if (!hasValue && words.length > 0 && findPage(ctx, words).pageId) return done(parseNav(ctx, clause, rest));
      if (hasValue) return done(parseFill(ctx, clause, rest), true);
      if (login && words.every((t) => login.allIds.has(pickKey(t, ctx)) || clauseIds(ctx, [t]).some((s) => s.id === 'ACCOUNT'))) return done(runMacro(ctx, clause, rest, login, null));
      return done(parseNav(ctx, clause, rest));
    }
    default:
      break;
  }
  // "احذف القهوة", "apply coupon SAVE10": a verb that is really the name of a button.
  if (ctx.lexicon && ctx.depth === 0 && startsAction(tokens, 0, ctx)) {
    const act = parseAct(ctx, clause, tokens);
    if (act && (act.status === 'ok' || !tested)) return done(act);
  }
  // "the coupon SAVE10": a value and the field it belongs to, with no verb at all.
  if (ctx.lexicon && ctx.depth === 0 && tokens.some((t) => !t.quote && codeLike(ctx, t))) {
    const act = parseAct(ctx, clause, tokens);
    if (act && act.status === 'ok' && act.steps.some((s) => s.kind === 'fill')) return done(act);
  }
  if (tested) return topic(ctx, clause, tokens) ?? question(clause, 'no-action', sourceOf(clause));
  // "the total is 105 SAR", "is the welcome message shown": a statement or a question about what is on the screen.
  if (ctx.depth === 0) {
    let words = tokens;
    while (words[0] && !words[0].quote && (inSet(WORDS.aux, words[0]) || fillerTok(ctx, words[0]))) words = words.slice(1);
    const asked = words.length < tokens.length;
    const stated = words.some((t) => t.quote || numberOf(t.norm) !== null || inSet(WORDS.shown, t) || inSet(WORDS.gone, t));
    const judged = words.length >= 2 && words.some((t) => !t.quote && inSet(WORDS.judgement, t)) && clause.some((t) => !t.quote && (inSet(WORDS.aux, t) || inSet(WORDS.textNoun, t)));
    // "is there a message?": nothing to compare with, so show what the app says.
    if (asked && words.length > 0 && words.every((t) => !t.quote && (fillerTok(ctx, t) || inSet(WORDS.textNoun, t) || inSet(WORDS.shown, t) || inSet(WORDS.fails, t) || inSet(WORDS.equals, t)))) return look(source);
    if (words.length > 0 && (asked || stated || judged)) {
      const check = parseCheck(ctx, clause, words);
      if (check.status === 'ok' && (!check.observe || asked || judged)) return check;
      if (check.status === 'question' && stated) return check;
    }
  }
  return question(clause, 'no-action', sourceOf(clause));
}

function interpret(clause: Token[], ctx: Ctx): Part {
  const result = interpretAny(clause, ctx);
  return 'goal' in result ? question(clause, 'no-action', result.source) : result;
}

/* ---------- The last look at a clause: nothing in it may be lost ---------- */

/** One place in a step that holds words: a name, a value, a text. `left` are the words no quoted text has claimed yet. */
interface Slot {
  norm: string;
  left: Set<string>;
}

function slotsOf(ctx: Ctx, steps: readonly DraftStep[]): Slot[] {
  const slot = (text: string): Slot => ({ norm: normalize(text), left: new Set(candidate(text).ids) });
  return steps.flatMap((step): Slot[] => {
    switch (step.kind) {
      case 'click':
        return [slot(step.target.name)];
      case 'fill':
        return [slot(step.target.name), slot(step.value)];
      case 'expectVisible':
      case 'expectHidden':
        return [slot(step.text)];
      case 'expectValue':
        return [slot(step.label), slot(describeValue(step.expected))];
      case 'open': {
        const names = ctx.profile.pages.find((page) => page.id === step.pageId)?.names[ctx.locale] ?? [];
        return names.length > 0 ? [{ norm: '\u0000', left: new Set(names.flatMap((name) => [...candidate(name).ids])) }] : [];
      }
      default:
        return [];
    }
  });
}

/**
 * Every quoted text, every number and every "not" of a clause has to be found in what was made of it.
 * It does not matter which rule read the clause: what is not found was dropped or turned around, and
 * the clause asks instead of running.
 */
function losesWords(ctx: Ctx, clause: Token[], part: OkPart): boolean {
  const { steps } = part;
  const plain = clause.filter((t) => !t.quote);
  const slots = slotsOf(ctx, steps);
  const learned = new Set(part.matches.filter((m) => m.how === 'glossary').map((m) => normalize(m.said)));

  /* Quoted texts. Each needs a place of its own; the exact ones choose first. */
  const waiting = clause.filter((t) => {
    if (!t.quote || learned.has(t.norm)) return false;
    const same = slots.findIndex((slot) => slot.norm === t.norm);
    if (same < 0) return true;
    slots.splice(same, 1);
    return false;
  });
  for (const t of waiting) {
    const spec = numberOf(tokenize(t.raw)[0]?.norm ?? '');
    const value = spec === null ? undefined : steps.find((step) => step.kind === 'expectValue' && 'number' in step.expected && step.expected.number === spec);
    if (value) continue;
    const ids = [...candidate(t.raw).ids];
    const holder = ids.length > 0 ? slots.find((slot) => ids.every((id) => slot.left.has(id))) : undefined;
    if (!holder) return true;
    for (const id of ids) holder.left.delete(id);
  }

  // "the expired coupon shows "Error 17"": what is shown is looked at, never typed.
  const small = (t: Token): boolean => fillerTok(ctx, t) || inSet(WORDS.textNoun, t) || inSet(WORDS.fails, t);
  const shown = clause.filter((t, i) => t.quote && inSet(WORDS.shown, clause.slice(0, i).findLast((x) => x.quote || inSet(WORDS.shown, x) || !small(x))));
  if (steps.some((step) => step.kind === 'fill' && shown.some((t) => t.norm === normalize(step.value)))) return true;

  // What the person judges is shown to them as it is, so nothing passes by itself.
  const judged = steps.some((step) => step.kind === 'observe') && !steps.some((step) => isCheck(step as Step));
  if (judged) return false;
  const written = new Set(slotsOf(ctx, steps).flatMap((slot) => slot.norm.split(/[\s:,]+/)));
  /** Words the person taught the project ("the page 2 thing" is the cart). */
  const taught = new Set([...learned].flatMap((term) => term.split(' ')));

  /* Numbers, in digits or words: a count, a repeat, a value, or a part of a name. */
  const changed = new Set(modifiers(clause).flatMap((m) => m.tokens));
  const sizes = [part.count, part.times, ...(steps.some((step) => step.viaMacro) ? [] : [steps.filter((step) => step.kind !== 'open').length])];
  for (const [i, t] of plain.entries()) {
    if (written.has(t.norm) || taught.has(t.norm)) continue;
    const digits = numberOf(t.norm);
    const twice = t.norm === 'twice' || t.norm === 'مرتين' ? 2 : t.norm === 'thrice' ? 3 : null;
    const word = twice ?? numberWord(t.norm);
    const n = digits ?? (word !== null && word >= 2 ? word : null);
    if (n === null) {
      // "SAVE10", "a1@b.test"
      if (/\d/.test(t.norm)) return true;
      continue;
    }
    if (steps.some((step) => step.kind === 'expectValue' && 'number' in step.expected && step.expected.number === n)) continue;
    const times = twice !== null || inSet(WORDS.times, plain[i + 1]);
    if (times ? part.times !== n : !sizes.includes(n)) return true;
  }

  /* "Not". A flow that should be refused, a field left empty and a text that is not there have used theirs. */
  if (part.expects || part.intent === 'works' || part.intent === 'refused') return false;
  const loose = plain.filter((t) => !written.has(t.norm) && !(part.overrides && changed.has(t)));
  const nots = loose.filter(isNot).length;
  const checking = steps.length > 0 && !hasAction(steps.filter((step) => step.kind !== 'open'));
  const gones = checking ? loose.filter((t) => inSet(WORDS.gone, t)).length : 0;
  if (nots + gones > 0 && !steps.some((step) => step.kind === 'expectHidden') && !(checking && nots === 1 && gones === 1)) return true;

  /* "click "Log in", the menu should open": words of their own next to a quoted order. */
  if (!checking && !part.macroId && waiting.length < clause.length && clause.some((t) => t.quote)) {
    if (loose.some((t) => (inSet(WORDS.modal, t) || inSet(WORDS.shown, t)) && !fillerTok(ctx, t))) return true;
    const known = new Set(slotsOf(ctx, steps).flatMap((slot) => [...slot.left]));
    const small = (t: Token): boolean => fillerTok(ctx, t) || [WORDS.into, WORDS.towards, WORDS.from, WORDS.withValue, WORDS.equals, WORDS.then, WORDS.but, WORDS.times].some((set) => inSet(set, t));
    const verb = clause.findIndex((t) => !fillerTok(ctx, t));
    for (const piece of piecesOf(clause.slice(verb), (t) => WORDS.and.has(t.norm))) {
      if (piece.some((t) => t.quote)) continue;
      const lead = verbAt(piece.map((t) => t.norm), 0)?.length ?? 0;
      if (piece.slice(lead).some((t) => !small(t) && numberOf(t.norm) === null && numberWord(t.norm) === null && !clauseIds(ctx, [t]).every((one) => known.has(one.id)))) return true;
    }
  }
  return false;
}

/** "never click X", "ولا تكتب X": something the test must not do. No step says that, so the whole clause is asked about. */
function forbids(ctx: Ctx, clause: Token[]): boolean {
  return clause.some((t, i) => isNot(t) && !inSet(WORDS.cant, t) && startsAction(clause, i + 1, ctx) && !['CHECK', 'SEE', 'TEST'].includes(verbAt(clause.slice(i + 1).filter((x) => !fillerTok(ctx, x)).map((x) => (x.quote ? '\u0000' : x.norm)), 0)?.cls ?? ''));
}

/** One clause, read and then looked over once more. */
function interpretWhole(clause: Token[], ctx: Ctx, reading: Reading = {}): Interpreted {
  const result = interpretAny(clause, ctx, reading);
  if ('goal' in result) return result;
  if (result.status === 'question') return forbids(ctx, clause) ? question(clause, 'no-action', sourceOf(clause)) : result;
  if (!losesWords(ctx, clause, result)) return result;
  return question(clause, 'no-action', sourceOf(clause));
}

/** "log in with a wrong password an error should appear": an action and a statement with nothing between them. */
function repair(tokens: Token[], ctx: Ctx, sureOnly = false): Part[] | null {
  let fallback: Part[] | null = null;
  for (let at = 1; at < tokens.length; at++) {
    // "the expired coupon shows "Error 17"" states a result: its quoted text is nothing to type or press.
    const start = tokens.slice(0, at);
    if (start.some((t) => t.quote) && start.some((t) => inSet(WORDS.shown, t) && !fillerTok(ctx, t))) continue;
    const head = interpretWhole(start, ctx);
    if ('goal' in head || head.status !== 'ok' || !hasAction(head.steps) || head.steps.some((s) => isCheck(s as Step) || s.kind === 'observe')) continue;
    const after = tokens.slice(at).map((t, i) => (i === 0 ? offAnd(t) : t));
    // "click "A" and "B"": a second quoted text is something to look for only when the words say so.
    if (after.some((t) => t.quote) && !after.some((t) => inSet(WORDS.shown, t) || inSet(WORDS.gone, t) || inSet(WORDS.modal, t) || inSet(WORDS.equals, t) || inSet(WORDS.receive, t) || ['CHECK', 'SEE'].includes(t.quote ? '' : (verbAt([t.norm], 0)?.cls ?? '')))) continue;
    const tail = interpretWhole(after, ctx);
    if ('goal' in tail || tail.status !== 'ok' || hasAction(tail.steps)) continue;
    if (tail.steps.length === 0 && !tail.expects) continue;
    // The first split whose statement is sure wins; a guessed one is kept only if nothing better exists.
    if (!softMatch(tail) && !tail.observe) return [head, tail];
    fallback ??= [head, tail];
  }
  return sureOnly ? null : fallback;
}

/**
 * "give the login page a proper test", "I need the whole app checked": a word that asks for
 * testing, a place (or the whole app), and nothing else. Only tried when nothing more exact was understood.
 */
function broadGoal(ctx: Ctx, clause: Token[]): Interpreted | null {
  if (clause.some((t) => t.quote || codeLike(ctx, t) || inSet(WORDS.modal, t) || inSet(WORDS.cond, t))) return null;
  const appWords = new Set(tokenize(ctx.profile.names[ctx.locale]).map((t) => pickKey(t, ctx)));
  const norms = clause.map((t) => t.norm);
  let testing = false;
  let whole = false;
  const named: Token[] = [];
  for (let i = 0; i < clause.length; i++) {
    const t = clause[i];
    if (!t) continue;
    const verb = verbAt(norms, i);
    // "try" and "check that" start one test, not a broad request.
    if (inSet(WORDS.testNoun, t) || (verb?.cls === 'TEST' && !inSet(WORDS.tryVerb, t))) testing = true;
    else if (inSet(WORDS.whole, t) || appWords.has(pickKey(t, ctx))) whole = true;
    else if (!(fillerTok(ctx, t) || inSet(WORDS.subject, t) || inSet(WORDS.aux, t) || inSet(WORDS.can, t) || inSet(WORDS.into, t) || inSet(WORDS.towards, t) || inSet(WORDS.from, t))) named.push(t);
  }
  if (!testing) return null;
  if (named.length === 0) return whole ? { goal: { topic: rawOf(clause) }, source: sourceOf(clause) } : null;
  // The place may sit among other words ("the appointments page tested end to end, whatever matters"): a goal runs nothing, so it is safe to offer.
  for (let size = Math.min(3, named.length); size >= 1; size--) {
    for (let at = 0; at + size <= named.length; at++) {
      const found = findPage(ctx, named.slice(at, at + size));
      if (found.pageId && found.match && found.match.how !== 'partial') return { goal: { pageId: found.pageId, topic: rawOf(named.slice(at, at + size)) }, source: sourceOf(clause) };
    }
  }
  return whole ? { goal: { topic: rawOf(clause) }, source: sourceOf(clause) } : null;
}

/** The rules made steps of the clause, but the last look at it found words missing in them. */
const lost = (result: Interpreted): boolean => 'goal' in result || result.status === 'ok';

function interpretClause(clause: Clause, ctx: Ctx, solo: boolean): Interpreted[] {
  const first = interpretWhole(clause.tokens, ctx, { solo });
  let result: Interpreted[] = [first];
  if (solo && !('goal' in first) && first.status === 'question') {
    const goal = broadGoal(ctx, clause.tokens);
    if (goal) return [goal];
  }
  // A clause that follows "after" or "when" must do something; if it reads as a statement, look for the action inside it.
  const tied = (clause.link === 'after' || clause.link === 'cond') && !('goal' in first) && first.status === 'ok' && !hasAction(first.steps);
  if (!('goal' in first) && (first.status === 'question' || tied)) {
    const split = repair(clause.tokens, ctx);
    if (split) result = split;
    // The first reading lost a word, so this is a second one. Without quoted texts to hold on to it is confirmed.
    if (split && first.status === 'question' && !clause.tokens.some((t) => t.quote) && lost(interpretAny(clause.tokens, ctx, { solo }))) for (const part of split) if (part.status === 'ok') part.guess = true;
  } else if (!('goal' in first) && first.status === 'ok' && softMatch(first) && !hasAction(first.steps)) {
    // A statement that left words unexplained: they may be the action it is about.
    const split = repair(clause.tokens, ctx, true);
    if (split) result = split;
  }
  // "before logging in": the flow is named as something that has NOT happened yet.
  const only = result.length === 1 ? result[0] : undefined;
  if (clause.link === 'before' && only && !('goal' in only) && only.status === 'question' && only.question.code === 'what-value') {
    // "before applying a coupon": it has not happened, so which value it would take does not matter.
    return [{ status: 'ok', source: only.source, steps: [], matches: [], skips: only.source, guess: true }];
  }
  if (clause.link === 'before' && only && !('goal' in only) && only.status === 'ok' && hasAction(only.steps)) {
    if (only.macroId) ctx.skipped.add(only.macroId);
    return [{ status: 'ok', source: only.source, steps: [], matches: [], skips: only.macroId ?? only.source, guess: true }];
  }
  return result;
}

/* ---------- Entry points ---------- */

function softMatch(part: Part): boolean {
  return part.status === 'ok' && (part.matches.some((m) => m.how === 'partial') || !!part.guess || !!part.reach);
}

/** A recorded way that goes through a flow the user asked to leave out. */
function usesSkipped(ctx: Ctx, steps: readonly { kind: string; target?: { name: string } }[]): boolean {
  for (const id of ctx.skipped) {
    const macro = ctx.macros.find((m) => m.def.id === id);
    if (!macro) continue;
    if (macro.clicks.length > 0 && macro.clicks.every((name) => steps.some((s) => s.kind === 'click' && s.target?.name === name))) return true;
    if (macro.eachClicks.some((name) => steps.some((s) => s.kind === 'click' && s.target?.name === name))) return true;
  }
  return false;
}

/**
 * Go where the thing is. A button, a field or a value lives on some page; when the
 * sentence uses it without going there ("add two items and check the total"), the
 * page is opened first. When a button only appears after something was done
 * ("remove the dates box" needs it in the cart), the shortest recorded way there is
 * put in front. Every added step is shown to the user; a way put in front must be
 * confirmed before anything runs.
 */
function reachPass(ctx: Ctx, parts: Part[]): void {
  const lex = ctx.lexicon;
  if (!lex) return;
  const where = lex.where;
  let page = ctx.profile.startPageId;
  /** Nothing but opening pages has happened so far. */
  let untouched = true;
  // A single plain order ("click X") is done exactly as written. In a longer sentence the engine goes where the thing is.
  const single = parts.length === 1;
  for (const part of parts) {
    if (part.status !== 'ok') continue;
    const steps: DraftStep[] = [];
    const open = (target: string, said: string): void => {
      steps.push({ kind: 'open', source: part.source, pageId: target, path: pagePath(ctx.profile, target, ctx.locale) });
      part.matches.push({ said, matched: firstName(ctx, target), how: 'inferred', kind: 'page' });
      page = target;
    };
    for (const step of part.steps) {
      if (step.kind === 'open') {
        page = step.pageId;
        steps.push(step);
        continue;
      }
      const acts = step.kind === 'click' || step.kind === 'fill';
      if (!step.viaMacro) {
        if (step.kind === 'expectValue') {
          const pages = lex.labelPages?.[step.label];
          const target = pages?.length === 1 ? pages[0] : undefined;
          if (target && target !== page) open(target, step.label);
        } else if (step.kind === 'expectVisible' && !single && !untouched) {
          // After something was done, a lasting text that lives on one other page is looked for there.
          const seen = where?.texts[step.text];
          const target = seen?.pages.length === 1 ? seen.pages[0] : undefined;
          if (target && target !== page) open(target, step.text);
        } else if (acts && where && !(part.literal && single)) {
          const name = step.target.name;
          const seen = step.kind === 'click' ? where.buttons[name] : where.fields[name];
          if (seen) {
            const here = seen.pages.includes(page);
            if (untouched && seen.plainPages.length === 0) {
              // It only shows after something was done. Put the shortest recorded way in front.
              const way = ctx.asIs ? undefined : (seen.ways ?? []).find((w) => !usesSkipped(ctx, w.steps));
              if (way && !part.reach) {
                steps.unshift(...way.steps.map((s) => ({ ...s, source: part.source }) as DraftStep));
                part.reach = name;
                part.reachSteps = way.steps.length;
                page = way.pageId;
              } else if (!here && seen.pages.length === 1 && seen.pages[0]) open(seen.pages[0], name);
            } else if (!here) {
              const choices = untouched && seen.plainPages.length > 0 ? seen.plainPages : seen.pages;
              const target = choices[0];
              if (target) {
                open(target, name);
                if (choices.length > 1) part.guess = true;
              }
            }
          }
        }
      }
      if (acts) {
        untouched = false;
        if (step.kind === 'click') page = lex.leads?.[step.target.name] ?? page;
      }
      steps.push(step);
    }
    part.steps = steps;
  }
}

const AND_WORD: Record<Locale, string> = { en: ' and ', ar: ' و' };

export function understand(text: string, context: UnderstandContext): Understanding {
  const source = text.trim();
  const locale = context.locale ?? detectLocale(source);
  const glossary = (context.glossary ?? []).filter((g) => g.locale === locale);
  const ignore = new Set(glossary.filter((g) => g.kind === 'ignore').flatMap((g) => normalize(g.term).split(' ')));
  const ctx: Ctx = { profile: context.profile, locale, glossary, ignore, depth: 0, macros: prepare(context.profile, locale), known: new Set(), skipped: new Set() };
  if (context.lexicon) ctx.lexicon = context.lexicon;
  const names = [...(context.lexicon?.buttons ?? []), ...(context.lexicon?.fields.map((f) => f.name) ?? []), ...(context.lexicon?.valueLabels ?? []), ...pageNames(ctx).map((p) => p.name)];
  ctx.known = knownWords(names);
  for (const macro of ctx.macros) for (const id of macro.allIds) ctx.known.add(id);
  const base = { locale, source, needsConfirm: false, needsJudgement: false };
  const said = segment(skipPass(ctx, tokenize(source)), ctx);
  said.forEach((clause, i) => {
    const turned = turnsOrder(ctx, said, i);
    if (turned) clause.turned = turned;
  });
  const clauses = arrange(ctx, said);
  if (clauses.length === 0) return { ...base, kind: 'empty', parts: [], ready: false };
  const solo = clauses.length === 1 && ctx.skipped.size === 0;
  const interpreted: Interpreted[] = [];
  const again: boolean[] = [];
  /** What a moved clause said should be TRUE, kept until the clause it was moved in front of has been done. */
  const held = new Map<Clause, Interpreted[]>();
  for (const clause of clauses) {
    let items: Interpreted[] = clause.turned ? [question(clause.turned, 'no-action', sourceOf(clause.turned))] : interpretClause(clause, ctx, solo);
    if (clause.anchor) {
      // "if I book twice after signing in it should say X": only the doing moves forward; the expectation stays last.
      let last = -1;
      items.forEach((item, at) => {
        if (!('goal' in item) && item.status === 'ok' && hasAction(item.steps)) last = at;
      });
      if (last >= 0 && last < items.length - 1) {
        held.set(clause.anchor, [...(held.get(clause.anchor) ?? []), ...items.slice(last + 1)]);
        items = items.slice(0, last + 1);
      }
    }
    if (clause.unsure) for (const item of items) if (!('goal' in item) && item.status === 'ok') item.guess = true;
    items = [...items, ...(held.get(clause) ?? [])];
    for (const item of items) {
      interpreted.push(item);
      again.push(clause.tokens.some((t) => inSet(WORDS.again, t)));
      if ('goal' in item || item.status !== 'ok') continue;
      // Remember what the sentence was just about, so "cancel it" has a meaning.
      for (const step of item.steps) {
        const thing = step.kind === 'click' ? itemOf(step.target.name) : null;
        if (thing) ctx.recentItem = thing;
      }
    }
  }
  const first = interpreted[0];
  if (interpreted.length === 1 && first && 'goal' in first && ctx.skipped.size === 0) return { ...base, kind: 'goal', parts: [], goal: first.goal, ready: true };
  const ask = (from: string, code: QuestionCode, options: QuestionOption[] = []): Part => ({ status: 'question', source: from, question: { code, term: from, options } });
  const parts: Part[] = interpreted.map((item) => ('goal' in item ? ask(item.source, 'no-action') : item));
  // What could be done here: the flows the app profile knows.
  const suggest = (from: string): QuestionOption[] =>
    ctx.macros.slice(0, 3).flatMap((macro) => {
      const phrase = macro.def.phrases[locale][0]?.text.replace('{n}', locale === 'ar' ? 'منتجين' : 'two').replace(/\s+/g, ' ');
      return phrase && !phrase.includes('منتجين منتجات') ? [{ label: phrase, rewritePart: `${phrase}${AND_WORD[locale]}${from}` }] : [];
    });

  // "… and it should refuse": the expectation belongs to the action before it.
  parts.forEach((part, i) => {
    if (part.status !== 'ok' || !part.expects) return;
    let target: OkPart | undefined;
    for (let j = i - 1; j >= 0 && !target; j--) {
      const before = parts[j];
      if (before?.status === 'ok' && hasAction(before.steps)) target = before;
    }
    if (target) target.intent = part.expects;
    else parts[i] = ask(part.source, 'what-action', suggest(part.source));
  });
  // "log in and press Log in": the flow already made that press.
  parts.forEach((part, i) => {
    const only = part.status === 'ok' && !part.macroId && part.steps.length === 1 ? part.steps[0] : undefined;
    if (part.status !== 'ok' || !only || only.kind !== 'click' || again[i]) return;
    let before: OkPart | undefined;
    for (let j = i - 1; j >= 0 && !before; j--) {
      const earlier = parts[j];
      if (earlier?.status === 'ok' && earlier.steps.length > 0) before = earlier;
    }
    const last = before?.macroId ? before.steps[before.steps.length - 1] : undefined;
    if (last?.kind === 'click' && last.target.name === only.target.name) {
      part.steps = [];
      part.absorbed = true;
    }
  });
  // "leave the PIN empty and sign in", "سجل دخول وخل الباسورد فاضي": one flow, said in two halves.
  for (let i = 1; i < parts.length; i++) {
    const a = parts[i - 1];
    const b = parts[i];
    if (a?.status !== 'ok' || b?.status !== 'ok' || !a.macroId || a.macroId !== b.macroId || again[i]) continue;
    const bare = (p: OkPart): boolean => !p.overrides?.length && !p.unnamed && p.count === undefined;
    if (a.unnamed && bare(b)) {
      if (b.intent) a.intent = b.intent;
      parts.splice(i--, 1);
    } else if (b.unnamed && bare(a)) {
      if (a.intent && !b.intent) b.intent = a.intent;
      parts.splice(--i, 1);
    }
  }
  // A clause that said nothing by itself ("confirm" in "confirm and pay") is left out.
  for (let i = parts.length - 1; i >= 0 && parts.length > 1; i--) {
    const p = parts[i];
    if (p?.status === 'ok' && p.steps.length === 0 && !p.expects && !p.absorbed && !p.skips) parts.splice(i, 1);
  }
  // "type NOPE in the coupon and make sure it says ...": a value was typed and a result is expected at once, so the button attached to that field is pressed. Shown as a guess.
  parts.forEach((part, i) => {
    const next = parts[i + 1];
    const last = part.status === 'ok' ? part.steps[part.steps.length - 1] : undefined;
    if (part.status !== 'ok' || last?.kind !== 'fill' || last.viaMacro || !next || next.status !== 'ok' || hasAction(next.steps)) return;
    const submit = ctx.lexicon?.fieldSubmit?.[last.target.name];
    if (!submit || !parts.slice(i + 1).every((p) => p.status === 'ok' && !hasAction(p.steps))) return;
    part.steps.push({ kind: 'click', source: part.source, target: { name: submit } });
    part.matches.push({ said: last.target.name, matched: submit, how: 'inferred', kind: 'button' });
    part.guess = true;
  });
  reachPass(ctx, parts);

  // The hard rule: when nothing was understood but "look at what happens", never run. Ask what to do.
  if (!parts.some((p) => p.status !== 'ok')) {
    const all = parts.flatMap((p) => (p.status === 'ok' ? p.steps : []));
    if (!hasAction(all) && !all.some((s) => isCheck(s as Step))) {
      let asked = false;
      parts.forEach((part, i) => {
        if (part.status === 'ok' && (part.steps.some((s) => s.kind === 'observe') || (!asked && i === parts.length - 1))) {
          parts[i] = ask(part.source, 'what-action', suggest(part.source));
          asked = true;
        }
      });
    }
  }

  const ready = parts.every((p) => p.status === 'ok');
  const result: Understanding = { ...base, kind: 'test', parts, ready, needsConfirm: parts.some(softMatch) };
  if (ctx.skipped.size > 0) result.skipped = [...ctx.skipped];
  if (!ready) return result;
  const ok = parts as OkPart[];
  const steps = ok.flatMap((p) => p.steps);
  // A vague check ("is the error clear") is answered by showing what happened, not by assuming a result.
  if (!steps.some((s) => isCheck(s as Step)) && !ok.some((p) => p.observe === 'vague')) {
    // No text was named as the expected result. Propose one from the profile, clearly as an assumption.
    const actions = ok.filter((p) => hasAction(p.steps));
    const last = actions[actions.length - 1];
    const def = last?.macroId ? context.profile.macros.find((m) => m.id === last.macroId) : undefined;
    const expected: DraftStep[] = [];
    let refused = false;
    if (last && def) {
      const overrides = last.overrides ?? [];
      const changed = overrides.some((o) => o.mode === 'wrong' || o.mode === 'empty');
      // A flow with a refusal text and no success text is a negative flow by nature ("apply an expired coupon").
      const negative = !def.success && !!def.failure;
      refused = last.intent === 'refused' || (last.intent !== 'works' && (changed || negative));
      if (refused) {
        // A negative flow that was changed ("a wrong coupon" instead of an expired one) may be refused in other words.
        if (def.failure && !(negative && overrides.length > 0)) expected.push({ kind: 'expectVisible', source: last.source, text: def.failure[locale] });
        if (def.success) expected.push({ kind: 'expectHidden', source: last.source, text: def.success[locale] });
      } else if (def.success && (overrides.length === 0 || last.intent === 'works')) expected.push({ kind: 'expectVisible', source: last.source, text: def.success[locale] });
    }
    if (expected.length > 0) {
      result.assumption = { kind: refused ? 'refused' : 'worked', steps: expected };
      if (last?.intent === 'works' || last?.intent === 'refused') result.assumption.stated = true;
    }
    else if (last && (last.intent || /[?\u061F]\s*$/.test(source)) && !steps.some((s) => s.kind === 'observe')) {
      // The user expects something of this action, but no text of the app says it: show what happened and let them judge.
      parts.splice(parts.indexOf(last) + 1, 0, look(last.source));
    }
  }
  result.needsJudgement = (parts as OkPart[]).some((p) => p.steps.some((s) => s.kind === 'observe'));
  return result;
}

export function stableId(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `t-${(hash >>> 0).toString(36)}`;
}

export interface BuildOptions {
  title?: string;
  /** Add the proposed expected result. Only after the user confirmed it. */
  withAssumption?: boolean;
  /** Extra checks the user added after judging what they saw. */
  extraChecks?: DraftStep[];
}

/** Build a runnable test. Returns null unless every part was understood. */
export function buildTestCase(u: Understanding, profile: AppProfile, options: BuildOptions = {}): TestCase | null {
  if (u.kind !== 'test' || !u.ready) return null;
  const drafts: DraftStep[] = [];
  for (const part of u.parts) if (part.status === 'ok') drafts.push(...part.steps);
  const added = [...(options.withAssumption && u.assumption ? u.assumption.steps : []), ...(options.extraChecks ?? [])];
  // Once a real check exists, "look and tell me" steps are no longer needed.
  const kept = added.length > 0 ? drafts.filter((s) => s.kind !== 'observe') : drafts;
  const steps = [...kept, ...added].map((draft, i) => ({ ...draft, id: `s${i + 1}` }) as Step);
  const suffix = added.length > 0 ? `|+${added.map((s) => stepSignature(s)).join(',')}` : '';
  return {
    id: stableId(`${profile.id}|${u.locale}|${u.source}${suffix}`),
    title: options.title ?? (u.source.length > 70 ? `${u.source.slice(0, 67)}...` : u.source),
    locale: u.locale,
    appId: profile.id,
    startPath: pagePath(profile, profile.startPageId, u.locale),
    source: u.source,
    steps,
  };
}

/* ---------- A compact, comparable summary (used by tests and the published pass rate) ---------- */

export function stepSignature(step: DraftStep | Step): string {
  switch (step.kind) {
    case 'open':
      return `open:${step.pageId}`;
    case 'click':
      return `click:${step.target.name}`;
    case 'fill':
      return `fill:${step.target.name}=${step.value}`;
    case 'expectVisible':
      return `see:${step.text}`;
    case 'expectHidden':
      return `nosee:${step.text}`;
    case 'expectValue':
      return `value:${step.label}=${describeValue(step.expected)}`;
    case 'observe':
      return 'observe';
    default:
      return step.kind;
  }
}

export function signature(u: Understanding): string {
  if (u.kind === 'empty') return 'empty';
  if (u.kind === 'goal') return `goal:${u.goal?.pageId ?? '*'}`;
  const parts = u.parts.map((part) => {
    if (part.status === 'question') return `ask:${part.question.code}`;
    if (part.expects) return `expect:${part.expects}`;
    if (part.skips) return `skip:${part.skips}`;
    if (part.absorbed) return 'same';
    if (part.macroId) {
      const count = part.count !== undefined ? `x${part.count}` : '';
      const overrides = (part.overrides ?? []).map((o) => `!${o.field}=${o.mode}`).join('');
      return `macro:${part.macroId}${count}${overrides}${part.times ? `*${part.times}` : ''}`;
    }
    return part.steps.map(stepSignature).join(' + ');
  });
  const skipped = (u.skipped ?? []).map((id) => ` -${id}`).join('');
  const assume = u.assumption ? ` +assume:${u.assumption.kind}` : '';
  return parts.join(' > ') + skipped + assume;
}
