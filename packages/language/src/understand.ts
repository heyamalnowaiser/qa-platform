import { describeValue, isCheck, isKnownUnit, pagePath, type AppProfile, type Locale, type MacroDef, type Step, type TestCase, type ValueSpec } from '@qa/core';
import { candidate, CONFIDENT, idsOf, knownWords, resolveName, type GlossaryEntry, type GlossaryKind, type Lexicon, type MatchHow } from './lexicon';
import { alternatives, detectLocale, hasArabic, key, normalize, numberOf, numberWord, tokenize, type Token } from './text';
import { ACTION_CONCEPTS, conceptAt, isFiller, isFillerWord, KNOWN_WORDS, verbAt, WORDS, type VerbClass } from './vocab';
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
  | 'unsupported-check';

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
  mode: 'wrong' | 'empty' | 'given';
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
    }
  | { status: 'question'; source: string; question: Question };

export interface Assumption {
  /** "refused": the app should refuse the action. "worked": the flow should succeed. */
  kind: 'refused' | 'worked';
  steps: DraftStep[];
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
    for (const sentence of [...(def.steps?.[locale] ?? []), ...(def.each?.[locale] ?? [])]) {
      for (const step of innerSteps(sentence, profile, locale, def.id)) if (step.kind === 'fill') fills.push({ field: step.target.name, value: step.value });
    }
    const allIds = new Set<string>();
    for (const phrase of phrases) for (const id of phrase.ids) allIds.add(id);
    return { def, phrases, fills, allIds };
  });
  byLocale.set(locale, made);
  return made;
}

/** Macro sentences are written in the strict quoted style, so they need no app map and no macros. */
function innerSteps(sentence: string, profile: AppProfile, locale: Locale, macroId: string): DraftStep[] {
  const ctx: Ctx = { profile, locale, glossary: [], ignore: new Set(), depth: 1, macros: [], known: new Set() };
  const steps: DraftStep[] = [];
  for (const clause of segment(tokenize(sentence), ctx)) {
    const part = interpret(clause, ctx);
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
    return startsAction(probe, 0, ctx) ? rest : t;
  });
}

function segment(input: Token[], ctx: Ctx): Token[][] {
  const tokens = detach(input, ctx);
  const clauses: Token[][] = [];
  let current: Token[] = [];
  /** Where the flow name that opened the current action ends; -1 when the action opened with a plain verb. */
  let flowEnd = -1;
  const cut = (): void => {
    if (current.length > 0) clauses.push(current);
    current = [];
    flowEnd = -1;
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t) continue;
    if (!t.quote) {
      const pair = WORDS.thenPhrases.find((p) => p[0] === t.norm && p[1] === tokens[i + 1]?.norm && !tokens[i + 1]?.quote);
      if (pair && startsAction(tokens, i + 2, ctx)) {
        cut();
        i++;
        continue;
      }
      if ((WORDS.then.has(t.norm) || WORDS.and.has(t.norm)) && startsAction(tokens, i + 1, ctx)) {
        cut();
        continue;
      }
      if ((t.conj || t.sepBefore) && current.length > 0 && startsAction(tokens, i, ctx)) cut();
      // "log in add two items": a flow name is complete, so the next action word starts a new action.
      else if (flowEnd >= 0 && i >= flowEnd && current.length > 0 && !fillerTok(ctx, t) && startsAction(tokens, i, ctx)) cut();
      if (current.every((x) => fillerTok(ctx, x))) {
        const ahead = tokens.slice(i, i + 4).filter((x) => !x.quote);
        const span = verbAt(ahead.map((x) => x.norm), 0) ? null : conceptAt(ahead.map((x) => pickKey(x, ctx)), 0);
        flowEnd = span && ACTION_CONCEPTS.has(span.id) && !fillerTok(ctx, t) ? i + span.length : fillerTok(ctx, t) ? flowEnd : -1;
      }
    }
    current.push(t);
  }
  cut();
  return clauses;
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

function parseClick(ctx: Ctx, clause: Token[], rest: Token[]): Part {
  const words = strip(ctx, rest, WORDS.towards);
  const quoted = words.find((t) => t.quote);
  const names = ctx.lexicon?.buttons;
  let named: Named | undefined;
  if (quoted) named = literal(quoted, names, 'button');
  else if (words.length === 0) return question(clause, 'which-button', '', glossaryless(names));
  else if (!names) named = { name: rawOf(words), soft: false, match: { said: rawOf(words), matched: rawOf(words), how: 'as-written', kind: 'button' } };
  else {
    // The matcher sees every word: "Log out" is a name even though "out" alone means nothing.
    const found = lookup(ctx, rest.filter((t) => !t.quote), names, 'button', 'button');
    if (!found.named) return question(clause, 'which-button', rawOf(words), glossaryOptions(ctx, rawOf(words), 'button', found.options));
    named = found.named;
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

function parseFill(ctx: Ctx, clause: Token[], rest: Token[]): Part {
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

function parseCheck(ctx: Ctx, clause: Token[], rest: Token[]): Part {
  // "X is visible and Y is hidden": try each half as its own check.
  const cuts: number[] = [];
  rest.forEach((t, i) => {
    if (i > 0 && i < rest.length - 1 && !t.quote && (WORDS.and.has(t.norm) || (hasArabic(t.norm) && t.norm.startsWith('و') && t.norm.length > 3 && /^(?:ال|لل)/.test(t.norm.slice(1))))) cuts.push(i);
  });
  if (cuts.length > 0) {
    const pieces: Token[][] = [];
    let from = 0;
    for (const at of cuts) {
      pieces.push(rest.slice(from, at));
      const t = rest[at];
      from = t && WORDS.and.has(t.norm) ? at + 1 : at;
      if (t && !WORDS.and.has(t.norm)) rest = rest.map((x, i) => (i === at ? { ...x, raw: x.raw.slice(1), norm: x.norm.slice(1) } : x));
    }
    pieces.push(rest.slice(from));
    const parts = pieces.map((piece) => checkOne(ctx, clause, piece));
    if (parts.every((p) => p.status === 'ok' && !p.observe)) {
      const ok = parts as Array<Extract<Part, { status: 'ok' }>>;
      return { status: 'ok', source: sourceOf(clause), steps: ok.flatMap((p) => p.steps), matches: ok.flatMap((p) => p.matches) };
    }
  }
  return checkOne(ctx, clause, rest);
}

function checkOne(ctx: Ctx, clause: Token[], tokens: Token[]): Part {
  const source = sourceOf(clause);
  const plain = tokens.filter((t) => !t.quote);
  // "see what happens": the user wants to look, not to assert.
  if (plain.some((t) => inSet(WORDS.what, t)) && (plain.some((t) => inSet(WORDS.outcome, t) || inSet(WORDS.shown, t)) || plain.length <= 2)) {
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
    if (!(inSet(WORDS.not, t) || inSet(WORDS.gone, t) || inSet(WORDS.shown, t) || inSet(WORDS.that, t) || fillerTok(ctx, t) || inSet(WORDS.textNoun, t) || inSet(WORDS.equals, t))) break;
  }
  for (; b > a; b--) {
    const t = tokens[b - 1];
    if (!t || t.quote) break;
    if (!(inSet(WORDS.not, t) || inSet(WORDS.gone, t) || inSet(WORDS.shown, t) || fillerTok(ctx, t) || inSet(WORDS.equals, t))) break;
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
  let negative = false;
  let sawShown = false;
  for (const t of [...tokens.slice(0, a), ...tokens.slice(b)]) {
    if (inSet(WORDS.not, t)) negative = true;
    else if (inSet(WORDS.gone, t)) negative = sawShown = true;
    else if (inSet(WORDS.shown, t)) sawShown = true;
  }
  // If peeling ate everything, the "filler" words were the subject ("check that Account is visible").
  let middle = tokens.slice(a, b);
  if (middle.length === 0) middle = tokens.filter((t) => t.quote || !(inSet(WORDS.that, t) || inSet(WORDS.not, t) || inSet(WORDS.gone, t) || inSet(WORDS.shown, t) || inSet(WORDS.equals, t)));
  const quoted = middle.find((t) => t.quote);
  const numberAt = middle.findIndex((t) => !t.quote && numberOf(t.norm) !== null);
  const judged = middle.some((t) => inSet(WORDS.judgement, t));
  const vague = (): Part => ({ status: 'ok', source, matches: [], steps: [{ kind: 'observe', source }], observe: 'vague' });
  /* A value next to a label: "the total is 105 SAR". */
  if (numberAt >= 0 || (quoted && middle.length > 1)) {
    const valueToken = numberAt >= 0 ? middle[numberAt] : quoted;
    const at = valueToken ? middle.indexOf(valueToken) : -1;
    const next = middle[at + 1];
    const unit = numberAt >= 0 && next && !next.quote && isKnownUnit(next.raw) ? next : undefined;
    const isLabelWord = (t: Token): boolean => t !== valueToken && t !== unit && !t.quote && !fillerTok(ctx, t) && !inSet(WORDS.equals, t) && !inSet(WORDS.that, t) && !inSet(WORDS.textNoun, t);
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
        const spoken = valueToken.quote ? tokenize(valueToken.raw) : [];
        const quotedNumber = spoken[0] ? numberOf(spoken[0].norm) : null;
        let expected: ValueSpec;
        if (numberAt >= 0) expected = valueSpec(valueToken, unit);
        else if (quotedNumber !== null && spoken.length <= 2) expected = valueSpec(spoken[0] as Token, spoken[1] && isKnownUnit(spoken[1].raw) ? spoken[1] : undefined);
        else expected = { text: valueToken.raw };
        return { status: 'ok', source, matches: [named.match], steps: [{ kind: 'expectValue', source, label: named.name, expected }] };
      }
      // A number with words that are not a known label: is the whole thing a text the app shows?
      if (!quoted && texts) {
        const whole = lookup(ctx, middle, texts, 'text', 'text');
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
  if (quoted) return visibility(source, literal(quoted, texts, 'text'), negative);
  const words = middle.filter((t) => !fillerTok(ctx, t) || middle.length <= 2);
  if (words.length === 0) return judged ? vague() : question(clause, 'which-text', '');
  if (!texts) {
    if (judged && !sawShown) return vague();
    const said = rawOf(middle);
    return visibility(source, { name: said, soft: false, match: { said, matched: said, how: 'as-written', kind: 'text' } }, negative);
  }
  const found = lookup(ctx, words, texts, 'text', 'text');
  if (found.named && (!judged || !found.named.soft)) return visibility(source, found.named, negative);
  if (judged) return vague();
  // The exact words appear inside something the app shows: look for them as written.
  const said = rawOf(middle);
  const saidNorm = normalize(said);
  if (saidNorm.length >= 3 && texts.some((text) => text.includes(said))) return visibility(source, { name: said, soft: false, match: { said, matched: said, how: 'exact', kind: 'text' } }, negative);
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
  mode: 'wrong' | 'empty';
  tokens: Token[];
}

const RIGHT = new Set(['صحيح', 'صحيحه', 'صح', 'مضبوط', 'مضبوطه', 'سليم', 'سليمه', 'correct', 'right', 'valid']);

function modifiers(tokens: Token[]): Modifier[] {
  const out: Modifier[] = [];
  tokens.forEach((t, i) => {
    if (t.quote) return;
    const next = tokens[i + 1];
    if (inSet(WORDS.not, t) && next && !next.quote && RIGHT.has(next.norm)) out.push({ mode: 'wrong', tokens: [t, next] });
    else if (inSet(WORDS.wrong, t)) out.push({ mode: 'wrong', tokens: [t] });
    else if (inSet(WORDS.empty, t) && !(next && !next.quote && RIGHT.has(next.norm))) out.push({ mode: 'empty', tokens: [t] });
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
      if (after && (after.quote || /[\d@]/.test(after.raw))) mention.given = after;
      out.push(mention);
    }
  }
  return out;
}

function matchMacro(ctx: Ctx, tokens: Token[], strict: boolean): { macro: Prepared; phrase: Phrase } | null {
  const ids = new Set(clauseIds(ctx, tokens).map((s) => s.id));
  let best: { macro: Prepared; phrase: Phrase; score: number } | null = null;
  for (const macro of ctx.macros) {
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
    const mode = mods[0]?.mode ?? 'wrong';
    for (const mention of mentions) {
      const original = macro.fills.find((f) => f.field === mention.field)?.value ?? '';
      overrides.set(mention.field, mode === 'empty' ? '' : wrongValue(original));
      shown.push({ field: mention.field, mode });
    }
  } else {
    for (const mention of mentions) {
      if (!mention.given) continue;
      overrides.set(mention.field, mention.given.raw);
      shown.push({ field: mention.field, mode: 'given' });
      consumed.add(mention.given);
    }
  }
  const unknown = tokens.filter((t) => !consumed.has(t) && !t.quote && !fillerTok(ctx, t) && !inSet(WORDS.towards, t) && !inSet(WORDS.withValue, t) && !inSet(WORDS.into, t) && !inSet(WORDS.that, t) && !verbAt([t.norm], 0));
  const quotedExtra = tokens.filter((t) => t.quote && !consumed.has(t));
  if (unknown.length > 0 || quotedExtra.length > 0) {
    const term = rawOf([...unknown, ...quotedExtra]);
    const options: QuestionOption[] = unknown.length > 0 && quotedExtra.length === 0 ? [{ label: term, glossary: { term: unknown.map((t) => t.raw).join(' '), locale: ctx.locale, kind: 'ignore', value: '' } }] : [];
    return question(clause, 'unknown-words', term, options);
  }
  const steps = expandMacro(ctx, macro, count ?? 1, source, overrides);
  if (!Array.isArray(steps)) return question(clause, 'count-out-of-range', String(count), [], String(steps.max));
  const part: Part = { status: 'ok', source, steps, matches: [], macroId: macro.def.id };
  if (phrase?.hasCount && count !== undefined) part.count = count;
  if (shown.length > 0) part.overrides = shown;
  return part;
}

/** "wrong password" names a flow by itself when only one flow fills that field. */
function macroByModifier(ctx: Ctx, tokens: Token[]): Prepared | null {
  if (modifiers(tokens).length === 0) return null;
  const hits = ctx.macros.filter((macro) => fieldMentions(macro, tokens).length > 0);
  return hits.length === 1 && hits[0] ? hits[0] : null;
}

/* ---------- One action ---------- */

type Interpreted = Part | { goal: Goal; source: string };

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

function interpretAny(clause: Token[], ctx: Ctx, solo = false): Interpreted {
  let tokens = clause.slice();
  while (fillerTok(ctx, tokens[0])) tokens = tokens.slice(1);
  if (tokens.length === 0) return question(clause, 'no-action', sourceOf(clause));
  let norms = tokens.filter((t) => !t.quote || true).map((t) => (t.quote ? '\u0000' : t.norm));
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
  const rest = verb ? tokens.slice(verb.length) : tokens;
  const cls: VerbClass | null = verb?.cls ?? null;

  // "test the cart": a place or a feature with nothing else is a broad goal.
  if (tested && solo && !tokens.some((t) => t.quote)) {
    const asTopic = topic(ctx, clause, tokens, true);
    if (asTopic && 'goal' in asTopic) return asTopic;
  }
  // "the subtotal should be 60 SAR": the checking word sits in the middle.
  if (!verb) {
    for (let j = 1; j < tokens.length; j++) {
      const mid = tokens[j]?.quote ? null : verbAt(norms, j);
      if (mid?.cls === 'CHECK') return parseCheck(ctx, clause, [...tokens.slice(0, j), ...tokens.slice(j + mid.length)]);
    }
  }
  if (ctx.depth === 0) {
    // A flow the profile knows wins unless the user clearly said click, open or check.
    const byModifier = macroByModifier(ctx, tokens);
    const strictVerb = cls === 'CLICK' || cls === 'NAV' || cls === 'CHECK' || cls === 'SEE';
    const matched = strictVerb ? null : matchMacro(ctx, tokens, cls === 'FILL' && !byModifier);
    if (matched && (cls !== 'FILL' || !rest.some((t) => t.quote) || byModifier)) return runMacro(ctx, clause, tokens, matched.macro, matched.phrase);
    if (byModifier && !strictVerb) return runMacro(ctx, clause, tokens, byModifier, null);
  }
  switch (cls) {
    case 'CHECK':
    case 'SEE': {
      // "check the cart" names a place, not an expectation: alone it is a broad goal, inside a longer sentence it is unclear.
      const bare = !rest.some((t) => t.quote || numberOf(t.norm) !== null || inSet(WORDS.shown, t) || inSet(WORDS.not, t) || inSet(WORDS.gone, t) || inSet(WORDS.what, t) || inSet(WORDS.judgement, t));
      if (bare) {
        const asTopic = topic(ctx, clause, rest, true);
        if (asTopic && 'goal' in asTopic && asTopic.goal.pageId) return solo ? asTopic : question(clause, 'no-action', sourceOf(clause));
      }
      return parseCheck(ctx, clause, rest);
    }
    case 'NAV':
      return parseNav(ctx, clause, rest);
    case 'CLICK':
      return parseClick(ctx, clause, rest);
    case 'FILL':
      return parseFill(ctx, clause, rest);
    case 'ENTER': {
      // "ادخل" can mean go into a page, type a value, or log in.
      const hasValue = rest.some((t) => t.quote || /[\d@]/.test(t.raw));
      const words = strip(ctx, rest, WORDS.towards);
      const login = ctx.macros.find((m) => m.allIds.has('LOGIN'));
      // "ادخل بحسابي" (with my account) logs in; "ادخل على حسابي" (onto my account) opens a page.
      const withSomething = rest.some((t) => !t.quote && t.norm.startsWith('ب') && pickKey(t, ctx) !== key(t.norm));
      if (!hasValue && login && withSomething) return runMacro(ctx, clause, rest, login, null);
      if (!hasValue && words.length > 0 && findPage(ctx, words).pageId) return parseNav(ctx, clause, rest);
      if (hasValue) return parseFill(ctx, clause, rest);
      if (login && words.every((t) => login.allIds.has(pickKey(t, ctx)) || clauseIds(ctx, [t]).some((s) => s.id === 'ACCOUNT'))) return runMacro(ctx, clause, rest, login, null);
      return parseNav(ctx, clause, rest);
    }
    default:
      break;
  }
  if (tested) return topic(ctx, clause, tokens) ?? question(clause, 'no-action', sourceOf(clause));
  // "احذف القهوة": a verb that is really the name of a button.
  if (ctx.lexicon) {
    const words = strip(ctx, tokens, WORDS.towards);
    const found = startsAction(tokens, 0, ctx) ? lookup(ctx, words, ctx.lexicon.buttons, 'button', 'button') : { options: [] as string[], named: undefined };
    if (found.named) return { status: 'ok', source: sourceOf(clause), matches: [found.named.match], steps: [{ kind: 'click', source: sourceOf(clause), target: { name: found.named.name } }] };
    if (found.options.length > 0) return question(clause, 'which-button', rawOf(words), glossaryOptions(ctx, rawOf(words), 'button', found.options));
  }
  return question(clause, 'no-action', sourceOf(clause));
}

function interpret(clause: Token[], ctx: Ctx): Part {
  const result = interpretAny(clause, ctx);
  return 'goal' in result ? question(clause, 'no-action', result.source) : result;
}

/* ---------- Entry points ---------- */

function softMatch(part: Part): boolean {
  return part.status === 'ok' && part.matches.some((m) => m.how === 'partial');
}

/**
 * A value such as "Total" lives on one page. When the sentence checks it without
 * going there ("add two items and check the total"), the page is opened first.
 * The added step is shown to the user before anything runs.
 */
function openPagesForValues(ctx: Ctx, parts: Part[]): void {
  const where = ctx.lexicon?.labelPages;
  if (!where) return;
  let page = ctx.profile.startPageId;
  for (const part of parts) {
    if (part.status !== 'ok') continue;
    const steps: DraftStep[] = [];
    for (const step of part.steps) {
      if (step.kind === 'open') page = step.pageId;
      const pages = step.kind === 'expectValue' ? where[step.label] : undefined;
      const target = pages?.length === 1 ? pages[0] : undefined;
      if (step.kind === 'expectValue' && target && target !== page) {
        steps.push({ kind: 'open', source: part.source, pageId: target, path: pagePath(ctx.profile, target, ctx.locale) });
        part.matches.push({ said: step.label, matched: firstName(ctx, target), how: 'inferred', kind: 'page' });
        page = target;
      }
      steps.push(step);
    }
    part.steps = steps;
  }
}

export function understand(text: string, context: UnderstandContext): Understanding {
  const source = text.trim();
  const locale = context.locale ?? detectLocale(source);
  const glossary = (context.glossary ?? []).filter((g) => g.locale === locale);
  const ignore = new Set(glossary.filter((g) => g.kind === 'ignore').flatMap((g) => normalize(g.term).split(' ')));
  const ctx: Ctx = { profile: context.profile, locale, glossary, ignore, depth: 0, macros: prepare(context.profile, locale), known: new Set() };
  if (context.lexicon) ctx.lexicon = context.lexicon;
  const names = [...(context.lexicon?.buttons ?? []), ...(context.lexicon?.fields.map((f) => f.name) ?? []), ...(context.lexicon?.valueLabels ?? []), ...pageNames(ctx).map((p) => p.name)];
  ctx.known = knownWords(names);
  for (const macro of ctx.macros) for (const id of macro.allIds) ctx.known.add(id);
  const base = { locale, source, needsConfirm: false, needsJudgement: false };
  const clauses = segment(tokenize(source), ctx);
  if (clauses.length === 0) return { ...base, kind: 'empty', parts: [], ready: false };
  const interpreted = clauses.map((clause) => interpretAny(clause, ctx, clauses.length === 1));
  const first = interpreted[0];
  if (interpreted.length === 1 && first && 'goal' in first) return { ...base, kind: 'goal', parts: [], goal: first.goal, ready: true };
  const parts: Part[] = interpreted.map((item, i) => ('goal' in item ? question(clauses[i] ?? [], 'no-action', item.source) : item));
  openPagesForValues(ctx, parts);
  const ready = parts.every((p) => p.status === 'ok');
  const result: Understanding = { ...base, kind: 'test', parts, ready, needsConfirm: parts.some(softMatch) };
  if (!ready) return result;
  const ok = parts as Array<Extract<Part, { status: 'ok' }>>;
  const steps = ok.flatMap((p) => p.steps);
  // A vague check ("is the error clear") is answered by showing what happened, not by assuming a result.
  if (!steps.some((s) => isCheck(s as Step)) && !ok.some((p) => p.observe === 'vague')) {
    // No expected result was stated. Propose one from the profile, clearly as an assumption.
    const actions = ok.filter((p) => !p.observe);
    const last = actions[actions.length - 1];
    const def = last?.macroId ? context.profile.macros.find((m) => m.id === last.macroId) : undefined;
    if (last && def) {
      const changed = (last.overrides ?? []).some((o) => o.mode !== 'given');
      // A flow with a refusal text and no success text is a negative flow by nature ("apply an expired coupon").
      const refused = changed || (!def.success && !!def.failure);
      const expected: DraftStep[] = [];
      if (refused) {
        if (def.failure) expected.push({ kind: 'expectVisible', source: last.source, text: def.failure[locale] });
        if (def.success) expected.push({ kind: 'expectHidden', source: last.source, text: def.success[locale] });
      } else if (def.success && !(last.overrides ?? []).length) expected.push({ kind: 'expectVisible', source: last.source, text: def.success[locale] });
      if (expected.length > 0) result.assumption = { kind: refused ? 'refused' : 'worked', steps: expected };
    }
  }
  result.needsJudgement = steps.some((s) => s.kind === 'observe');
  return result;
}

function stableId(text: string): string {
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
  }
}

export function signature(u: Understanding): string {
  if (u.kind === 'empty') return 'empty';
  if (u.kind === 'goal') return `goal:${u.goal?.pageId ?? '*'}`;
  const parts = u.parts.map((part) => {
    if (part.status === 'question') return `ask:${part.question.code}`;
    if (part.macroId) {
      const count = part.count !== undefined ? `x${part.count}` : '';
      const overrides = (part.overrides ?? []).map((o) => `!${o.field}=${o.mode}`).join('');
      return `macro:${part.macroId}${count}${overrides}`;
    }
    return part.steps.map(stepSignature).join(' + ');
  });
  const assume = u.assumption ? ` +assume:${u.assumption.kind}` : '';
  return parts.join(' > ') + assume;
}
