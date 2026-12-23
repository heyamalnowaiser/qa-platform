import { pagePath, type AppProfile, type Locale, type MacroDef, type Step, type TestCase } from '@qa/core';

/**
 * The offline, rule-based step parser. It is transparent on purpose:
 * a clause either matches a documented wording or is reported as not
 * understood with the closest supported wordings. It never guesses.
 * This is NOT AI and must never be labelled as AI.
 */

export type DraftStep = Step extends infer S ? (S extends Step ? Omit<S, 'id'> : never) : never;

export type UnsupportedReason = 'unknown-wording' | 'needs-quotes' | 'unknown-page' | 'count-out-of-range' | 'empty';

export type ClauseResult =
  | { ok: true; source: string; steps: DraftStep[]; macroId?: string }
  | { ok: false; source: string; reason: UnsupportedReason; suggestions: string[]; detail?: string };

export interface ParseResult {
  locale: Locale;
  clauses: ClauseResult[];
  /** True only when every clause was understood and there is at least one. */
  ok: boolean;
}

const OPEN = '\u27E6';
const CLOSE = '\u27E7';
const Q = `${OPEN}(\\d+)${CLOSE}`;
const QUOTE_RE = /"([^"\n]*)"|\u201C([^\u201D\n]*)\u201D|\u00AB([^\u00BB\n]*)\u00BB|\u201E([^\u201C\n]*)\u201C/g;
const ARABIC_RE = /[\u0600-\u06FF]/g;
const LATIN_RE = /[A-Za-z]/g;

interface Protected {
  masked: string;
  quotes: string[];
}

function protect(text: string): Protected {
  const quotes: string[] = [];
  const masked = text.replace(QUOTE_RE, (_m, a?: string, b?: string, c?: string, d?: string) => {
    quotes.push((a ?? b ?? c ?? d ?? '').trim());
    return ` ${OPEN}${quotes.length - 1}${CLOSE} `;
  });
  return { masked, quotes };
}

export function detectLocale(text: string): Locale {
  const outside = protect(text).masked;
  const basis = /[\u0600-\u06FFA-Za-z]/.test(outside) ? outside : text;
  const arabic = basis.match(ARABIC_RE)?.length ?? 0;
  const latin = basis.match(LATIN_RE)?.length ?? 0;
  return arabic > latin ? 'ar' : 'en';
}

/** Normalise wording for matching only. Quoted values are never touched. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '') // tashkeel and tatweel
    .replace(/[\u0623\u0625\u0622]/g, '\u0627') // alef forms
    .replace(/\u0649/g, '\u064A') // alef maqsura -> ya
    .replace(/\u0629/g, '\u0647') // ta marbuta -> ha
    .replace(/[\u2019']/g, "'")
    .replace(/[.!?\u061F:]+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const EN_VERBS = ['open', 'go to', 'visit', 'navigate', 'click', 'press', 'tap', 'type', 'enter', 'write', 'input', 'fill', 'check', 'verify', 'make sure', 'confirm', 'ensure', 'expect', 'i should', 'should'];
const AR_VERBS = ['افتح', 'افتحي', 'اذهب', 'اذهبي', 'روح', 'روحي', 'انتقل', 'انتقلي', 'اضغط', 'اضغطي', 'انقر', 'انقري', 'اكتب', 'اكتبي', 'ادخل', 'ادخلي', 'املا', 'املي', 'تحقق', 'تحققي', 'تاكد', 'تاكدي'];

function escapeRe(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function firstWords(profile: AppProfile, locale: Locale): string[] {
  const words = new Set<string>();
  for (const macro of profile.macros) {
    for (const phrase of macro.phrases[locale]) {
      const first = normalize(phrase.text).split(' ')[0];
      if (first) words.add(first);
    }
  }
  return [...words];
}

/** Split a sentence into clauses. Connectors inside quotes are already protected. */
function splitClauses(masked: string, profile: AppProfile, locale: Locale): string[] {
  const BAR = '\u0001';
  let text = masked.replace(/[,\u060C;\u061B\n\r]+/g, BAR).replace(/\.(\s+|$)/g, BAR);
  if (locale === 'en') {
    const verbs = [...EN_VERBS, ...firstWords(profile, 'en')].map(escapeRe).join('|');
    text = text.replace(/\b(?:and then|after that|then)\b/gi, BAR);
    text = text.replace(new RegExp(`\\s+and\\s+(?=(?:${verbs})\\b)`, 'gi'), BAR);
    text = text.replace(new RegExp(`(^|${BAR})\\s*and\\s+`, 'gi'), '$1');
  } else {
    const verbs = [...AR_VERBS, ...firstWords(profile, 'ar')].map(escapeRe).join('|');
    const norm = (s: string): string => s.replace(/[\u0623\u0625\u0622]/g, '\u0627');
    text = norm(text).replace(/(^|\s)(?:ثم|بعدين|وبعدين|وبعدها|بعدها|بعد ذلك)(?=\s)/g, BAR);
    text = text.replace(new RegExp(`(^|\\s|${BAR})و\\s?(?=(?:${verbs})(?:\\s|$))`, 'g'), BAR);
  }
  return text
    .split(BAR)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  'واحد': 1, 'واحده': 1, 'اثنين': 2, 'اثنتين': 2, 'ثنتين': 2, 'ثلاث': 3, 'ثلاثه': 3, 'اربع': 4, 'اربعه': 4, 'خمس': 5, 'خمسه': 5,
};

function toCount(word: string): number | null {
  const western = word.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  if (/^\d+$/.test(western)) return Number(western);
  return NUMBER_WORDS[word] ?? null;
}

interface Ctx {
  profile: AppProfile;
  locale: Locale;
  quotes: string[];
  depth: number;
}

type Outcome = { steps: DraftStep[]; macroId?: string } | { reason: UnsupportedReason; detail?: string } | null;

function findPage(ctx: Ctx, raw: string): string | null {
  const wanted = normalize(raw);
  const candidates = new Set([wanted]);
  if (ctx.locale === 'ar') {
    if (wanted.startsWith('لل')) candidates.add(`ال${wanted.slice(2)}`);
    if (wanted.startsWith('ال')) candidates.add(wanted.slice(2));
    else candidates.add(`ال${wanted}`);
  } else {
    candidates.add(wanted.replace(/^the /, ''));
  }
  for (const page of ctx.profile.pages) {
    if (page.names[ctx.locale].some((name) => candidates.has(normalize(name)))) return page.id;
  }
  return null;
}

/** Resolve a captured target: a quote placeholder or raw words. */
function targetText(ctx: Ctx, captured: string): string | null {
  const whole = new RegExp(`^${Q}$`).exec(captured.trim());
  if (whole) return ctx.quotes[Number(whole[1])] ?? null;
  if (captured.includes(OPEN)) return null;
  return captured.trim();
}

function quote(ctx: Ctx, index: string | undefined): string {
  return ctx.quotes[Number(index)] ?? '';
}

function parseMacro(ctx: Ctx, clause: string, source: string): Outcome {
  if (ctx.depth > 0) return null;
  for (const macro of ctx.profile.macros) {
    for (const phrase of macro.phrases[ctx.locale]) {
      const pattern = escapeRe(normalize(phrase.text)).replace('\\{n\\}', '(\\S+)');
      const match = new RegExp(`^${pattern}$`).exec(clause);
      if (!match) continue;
      let count = phrase.count ?? 1;
      if (match[1] !== undefined) {
        const parsed = toCount(match[1]);
        if (parsed === null) continue;
        count = parsed;
      }
      return expandMacro(ctx, macro, count, source);
    }
  }
  return null;
}

function expandMacro(ctx: Ctx, macro: MacroDef, count: number, source: string): Outcome {
  const sentences: string[] = [...(macro.steps?.[ctx.locale] ?? [])];
  const each = macro.each?.[ctx.locale];
  if (each) {
    if (count < 1 || count > each.length) return { reason: 'count-out-of-range', detail: String(each.length) };
    sentences.push(...each.slice(0, count));
  }
  const steps: DraftStep[] = [];
  for (const sentence of sentences) {
    const inner = parseInner(sentence, ctx.profile, ctx.locale, 1);
    for (const clause of inner) {
      if (!clause.ok) throw new Error(`Macro "${macro.id}" contains an unsupported sentence: ${clause.source}`);
      for (const step of clause.steps) steps.push({ ...step, source, viaMacro: macro.id });
    }
  }
  return { steps, macroId: macro.id };
}

const EN_CHECK = '(?:check|verify|make sure|confirm|ensure|expect)';
const AR_CHECK = '(?:تحقق|تحققي|تاكد|تاكدي)';
const AR_THAT = '(?:ان|انه|من ان)';
const AR_SHOWN = '(?:ظاهر|ظاهره|موجود|موجوده|معروض|معروضه|يظهر|تظهر)';

function parseEnglish(ctx: Ctx, clause: string, source: string): Outcome {
  let m: RegExpExecArray | null;

  if ((m = new RegExp(`^(?:type|enter|write|input)\\s+${Q}\\s+(?:in to|into|inside|in)(?:\\s+the)?\\s+${Q}(?:\\s+(?:field|box|input))?$`).exec(clause))) {
    return { steps: [{ kind: 'fill', source, value: quote(ctx, m[1]), target: { name: quote(ctx, m[2]) } }] };
  }
  if ((m = new RegExp(`^fill(?:\\s+in)?(?:\\s+the)?\\s+${Q}(?:\\s+(?:field|box|input))?\\s+with\\s+${Q}$`).exec(clause))) {
    return { steps: [{ kind: 'fill', source, value: quote(ctx, m[2]), target: { name: quote(ctx, m[1]) } }] };
  }

  const hidden = [
    `^${EN_CHECK}(?:\\s+that)?\\s+${Q}\\s+(?:(?:is|are)\\s+)?(?:not\\s+(?:visible|shown|displayed|there|present)|hidden|missing|absent)$`,
    `^${EN_CHECK}(?:\\s+that)?\\s+${Q}\\s+(?:does not|doesn't|do not|don't)\\s+(?:appear|show(?:\\s+up)?)$`,
    `^${EN_CHECK}(?:\\s+that)?\\s+(?:i|we|you)\\s+(?:do not|don't|cannot|can't|can not)\\s+see\\s+${Q}$`,
    `^(?:i\\s+)?should\\s+not\\s+see\\s+${Q}$`,
  ];
  for (const pattern of hidden) {
    if ((m = new RegExp(pattern).exec(clause))) return { steps: [{ kind: 'expectHidden', source, text: quote(ctx, m[1]) }] };
  }
  const visible = [
    `^${EN_CHECK}(?:\\s+that)?\\s+${Q}\\s+(?:(?:is|are)\\s+)?(?:visible|shown|displayed|there|present|appears?|shows?(?:\\s+up)?)$`,
    `^${EN_CHECK}(?:\\s+that)?\\s+(?:i|we|you)\\s+(?:can\\s+)?see\\s+${Q}$`,
    `^(?:i\\s+)?should\\s+see\\s+${Q}$`,
  ];
  for (const pattern of visible) {
    if ((m = new RegExp(pattern).exec(clause))) return { steps: [{ kind: 'expectVisible', source, text: quote(ctx, m[1]) }] };
  }

  if ((m = /^(?:click|press|tap)(?:\s+on)?(?:\s+the)?\s+(.+?)(?:\s+(?:button|link|tab))?$/.exec(clause))) {
    const name = targetText(ctx, m[1] ?? '');
    if (name) return { steps: [{ kind: 'click', source, target: { name } }] };
    return { reason: 'unknown-wording' };
  }
  if ((m = /^(?:open|go to|visit|navigate to)\s+(?:the\s+)?(.+?)(?:\s+(?:page|screen))?$/.exec(clause))) {
    const name = targetText(ctx, m[1] ?? '');
    const pageId = name ? findPage(ctx, name) : null;
    if (!pageId) return { reason: 'unknown-page', detail: name ?? '' };
    return { steps: [{ kind: 'open', source, pageId, path: pagePath(ctx.profile, pageId, ctx.locale) }] };
  }

  if (new RegExp(`^(?:${EN_CHECK}|(?:i\\s+)?should)\\b`).test(clause) || /^(?:type|enter|write|input|fill)\b/.test(clause)) {
    return { reason: 'needs-quotes' };
  }
  return null;
}

function parseArabic(ctx: Ctx, clause: string, source: string): Outcome {
  let m: RegExpExecArray | null;

  if ((m = new RegExp(`^(?:اكتب|اكتبي|ادخل|ادخلي)\\s+${Q}\\s+(?:في|داخل)\\s+(?:حقل\\s+|خانه\\s+)?${Q}$`).exec(clause))) {
    return { steps: [{ kind: 'fill', source, value: quote(ctx, m[1]), target: { name: quote(ctx, m[2]) } }] };
  }
  if ((m = new RegExp(`^(?:املا|املي|عبي)\\s+(?:حقل\\s+|خانه\\s+)?${Q}\\s+ب\\s*${Q}$`).exec(clause))) {
    return { steps: [{ kind: 'fill', source, value: quote(ctx, m[2]), target: { name: quote(ctx, m[1]) } }] };
  }

  const hidden = [
    `^${AR_CHECK}\\s+${AR_THAT}\\s+${Q}\\s+(?:غير\\s+${AR_SHOWN}|(?:لا|ما)\\s+(?:يظهر|تظهر)|مخفي|مخفيه)$`,
    `^${AR_CHECK}\\s+من\\s+عدم\\s+(?:ظهور|وجود)\\s+${Q}$`,
  ];
  for (const pattern of hidden) {
    if ((m = new RegExp(pattern).exec(clause))) return { steps: [{ kind: 'expectHidden', source, text: quote(ctx, m[1]) }] };
  }
  const visible = [
    `^${AR_CHECK}\\s+${AR_THAT}\\s+${Q}\\s+${AR_SHOWN}$`,
    `^${AR_CHECK}\\s+من\\s+(?:ظهور|وجود)\\s+${Q}$`,
    `^${AR_CHECK}\\s+${AR_THAT}\\s+(?:يظهر|تظهر)\\s+${Q}$`,
  ];
  for (const pattern of visible) {
    if ((m = new RegExp(pattern).exec(clause))) return { steps: [{ kind: 'expectVisible', source, text: quote(ctx, m[1]) }] };
  }

  if ((m = /^(?:اضغط|اضغطي|انقر|انقري)\s+(?:علي\s+)?(?:زر\s+|الزر\s+|رابط\s+)?(.+)$/.exec(clause))) {
    const name = targetText(ctx, m[1] ?? '');
    if (name) return { steps: [{ kind: 'click', source, target: { name } }] };
    return { reason: 'unknown-wording' };
  }
  if ((m = /^(?:افتح|افتحي|اذهب|اذهبي|روح|روحي|انتقل|انتقلي)\s+(?:الي\s+|علي\s+)?(?:صفحه\s+|شاشه\s+)?(.+)$/.exec(clause))) {
    const name = targetText(ctx, m[1] ?? '');
    const pageId = name ? findPage(ctx, name) : null;
    if (!pageId) return { reason: 'unknown-page', detail: name ?? '' };
    return { steps: [{ kind: 'open', source, pageId, path: pagePath(ctx.profile, pageId, ctx.locale) }] };
  }

  if (new RegExp(`^(?:${AR_CHECK}|اكتب|اكتبي|ادخل|ادخلي|املا|املي|عبي)(?:\\s|$)`).test(clause)) return { reason: 'needs-quotes' };
  return null;
}

/* ---------- Suggestions for wording that was not understood ---------- */

const TEMPLATES: Record<Locale, Array<{ example: string; keys: string[] }>> = {
  en: [
    { example: 'Open the login page', keys: ['open', 'go', 'visit', 'navigate', 'page', 'screen', 'load'] },
    { example: 'Click "Log in"', keys: ['click', 'press', 'tap', 'push', 'select', 'choose', 'button', 'link', 'submit'] },
    { example: 'Type "demo@shop.test" in "Email"', keys: ['type', 'enter', 'write', 'fill', 'input', 'field', 'apply', 'use', 'set', 'coupon', 'code'] },
    { example: 'Check that "Welcome" is visible', keys: ['check', 'verify', 'see', 'visible', 'shown', 'appears', 'sure', 'confirm', 'ensure', 'expect', 'should', 'error', 'message', 'clear', 'correct'] },
    { example: 'Check that "Error" is not visible', keys: ['not', 'hidden', 'gone', 'disappear', 'disappears', 'missing', 'no', 'without'] },
  ],
  ar: [
    { example: 'افتح صفحة تسجيل الدخول', keys: ['افتح', 'اذهب', 'روح', 'انتقل', 'صفحه', 'شاشه'] },
    { example: 'اضغط "دخول"', keys: ['اضغط', 'انقر', 'اختر', 'زر', 'رابط', 'دوس'] },
    { example: 'اكتب "demo@shop.test" في "البريد الإلكتروني"', keys: ['اكتب', 'ادخل', 'املا', 'حقل', 'خانه', 'طبق', 'استخدم', 'كوبون', 'كود'] },
    { example: 'تحقق أن "مرحباً" ظاهر', keys: ['تحقق', 'تاكد', 'ظاهر', 'يظهر', 'تظهر', 'شوف', 'رساله', 'الخطا', 'خطا', 'واضح', 'واضحه', 'صحيح'] },
    { example: 'تحقق أن "خطأ" غير ظاهر', keys: ['غير', 'لا', 'ما', 'مخفي', 'اختفي', 'عدم', 'بدون'] },
  ],
};

function bigrams(text: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < text.length - 1; i++) out.add(text.slice(i, i + 2));
  return out;
}

function dice(a: string, b: string): number {
  const x = bigrams(a);
  const y = bigrams(b);
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const gram of x) if (y.has(gram)) shared++;
  return (2 * shared) / (x.size + y.size);
}

export function suggest(clause: string, profile: AppProfile, locale: Locale, limit = 2): string[] {
  const text = normalize(clause.replace(new RegExp(Q, 'g'), ' '));
  const tokens = new Set(text.split(' ').map((t) => (locale === 'ar' ? t.replace(/^(?:و|ال)/, '') : t)));
  const scored: Array<{ example: string; score: number }> = [];
  for (const template of TEMPLATES[locale]) {
    let score = dice(text, normalize(template.example));
    for (const key of template.keys) if (tokens.has(locale === 'ar' ? key.replace(/^ال/, '') : key)) score += 1;
    scored.push({ example: template.example, score });
  }
  for (const macro of profile.macros) {
    const phrase = macro.phrases[locale][0];
    if (!phrase) continue;
    const example = phrase.text.replace('{n}', locale === 'ar' ? '3' : 'two');
    const shared = normalize(example).split(' ').filter((w) => tokens.has(w)).length;
    scored.push({ example, score: dice(text, normalize(example)) + shared });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.example);
}

/* ---------- Entry points ---------- */

function parseInner(text: string, profile: AppProfile, locale: Locale, depth: number): ClauseResult[] {
  const { masked, quotes } = protect(text);
  const ctx: Ctx = { profile, locale, quotes, depth };
  const results: ClauseResult[] = [];
  for (const raw of splitClauses(masked, profile, locale)) {
    const source = raw.replace(new RegExp(Q, 'g'), (_m, i: string) => `"${quotes[Number(i)] ?? ''}"`).replace(/\s+/g, ' ').trim();
    const clause = normalize(raw);
    if (!clause) continue;
    const outcome = parseMacro(ctx, clause, source) ?? (locale === 'en' ? parseEnglish(ctx, clause, source) : parseArabic(ctx, clause, source));
    if (outcome && 'steps' in outcome) {
      const result: ClauseResult = { ok: true, source, steps: outcome.steps };
      if (outcome.macroId) result.macroId = outcome.macroId;
      results.push(result);
    } else {
      const result: ClauseResult = {
        ok: false,
        source,
        reason: outcome?.reason ?? 'unknown-wording',
        suggestions: suggest(raw, profile, locale),
      };
      if (outcome?.detail !== undefined) result.detail = outcome.detail;
      results.push(result);
    }
  }
  return results;
}

/** Parse plain Arabic or English into steps for one app profile. */
export function parse(text: string, profile: AppProfile, forcedLocale?: Locale): ParseResult {
  const locale = forcedLocale ?? detectLocale(text);
  const clauses = parseInner(text, profile, locale, 0);
  if (clauses.length === 0) {
    return { locale, ok: false, clauses: [{ ok: false, source: text.trim(), reason: 'empty', suggestions: suggest('', profile, locale, 3) }] };
  }
  return { locale, clauses, ok: clauses.every((c) => c.ok) };
}

function stableId(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `t-${(hash >>> 0).toString(36)}`;
}

/** Build a runnable test. Returns null unless every clause was understood. */
export function buildTestCase(text: string, result: ParseResult, profile: AppProfile, title?: string): TestCase | null {
  if (!result.ok) return null;
  const steps: Step[] = [];
  for (const clause of result.clauses) {
    if (!clause.ok) return null;
    for (const draft of clause.steps) steps.push({ ...draft, id: `s${steps.length + 1}` } as Step);
  }
  const source = text.trim();
  return {
    id: stableId(`${profile.id}|${result.locale}|${source}`),
    title: title ?? (source.length > 70 ? `${source.slice(0, 67)}...` : source),
    locale: result.locale,
    appId: profile.id,
    startPath: pagePath(profile, profile.startPageId, result.locale),
    source,
    steps,
  };
}
