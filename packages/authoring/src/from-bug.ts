import { isCheck, pagePath, hideSecrets, type AppProfile, type Locale, type Step, type TestCase } from '@qa/core';
import { detectLocale, normalize, stableId, stepSignature, understand, type DraftStep, type GlossaryEntry, type Lexicon, type Question, type Understanding } from '@qa/language';
import type { Issue } from '@qa/workspace';
import type { NewIssue } from './issues';
import { sayStep } from './say';
import { DUMMY_SECRET, published } from './seal';

/**
 * Turns a written bug report into a regression test. The sentences are read by the one language engine;
 * this file only decides what each line of a report IS: a step, what should happen, what happened
 * instead, or something about the report itself. Two rules hold everywhere:
 *
 *   1. Every line is accounted for. It is used, noted with a reason, left out by the person, or it asks.
 *      While one line asks, no test is made.
 *   2. The test checks what SHOULD happen. A line that says what the bug does never becomes a check,
 *      and a line that could be either is never decided here.
 *
 * The pasted text is data: nothing in it is followed, it can only become steps the person sees first.
 */

export type LineRole = 'step' | 'before' | 'expected' | 'actual' | 'title' | 'info';
/** What a person can say a line is. */
export const LINE_ROLES: readonly LineRole[] = ['step', 'before', 'expected', 'actual', 'title', 'info'];

export type LineAsk =
  /** The engine asks about the words. */
  | 'words'
  /** Understood by a close guess, or with steps put in front: the person says yes first. */
  | 'confirm'
  /** The line states a result, and it is not clear if that is right or is the bug. */
  | 'which-result'
  /** What should happen is written, but not as something that can be checked. */
  | 'vague'
  /** The expected text is the very text the report complains about. */
  | 'same-as-actual'
  /** What should happen is mixed with something to do that no step does. */
  | 'has-action'
  /** A hidden value stands where it cannot be typed again. */
  | 'hidden';

export type LineState = 'used' | 'noted' | 'left-out' | 'ask';

export interface ReportLine {
  /** Stable for the same text: the line number, and a letter for the second half of a split line. */
  id: string;
  /** The words as they are written, with every password out of them. */
  said: string;
  role: LineRole | null;
  state: LineState;
  steps: DraftStep[];
  ask?: LineAsk;
  question?: Question;
  /** An expected result the app profile knows. A proposal only: it is used when the person takes it. */
  proposal?: DraftStep[];
  /** The line only repeats the press the line before it already makes. */
  repeats?: boolean;
  /** The line only says "look at it". */
  looks?: boolean;
  /** The result in this line was read as what the bug does, so it is not checked. */
  dropped?: boolean;
}

/** What the person said about one line. */
export interface LineAnswer {
  role?: LineRole | 'leave-out';
  /** The line in other words. */
  text?: string;
  /** Yes to a guess. */
  ok?: boolean;
  /** The result inside a step: it should happen, or it is the bug. */
  result?: 'expected' | 'actual';
  /** Take the proposal. */
  take?: boolean;
}

export interface ReportContext {
  profile: AppProfile;
  isSecret: (field: string) => boolean;
  lexicon?: Lexicon;
  glossary?: readonly GlossaryEntry[];
  locale?: Locale;
}

export interface ReportAnswers {
  lines?: Record<string, LineAnswer>;
  /** What should happen, written by the person because the report does not say it. */
  expected?: string;
}

export interface ReportReading {
  locale: Locale;
  title: string;
  lines: ReportLine[];
  /** Line ids in the order the test runs them; `lines` keeps the order of the report. */
  order: string[];
  /** What the report needs as a whole. */
  missing: Array<'steps' | 'expected'>;
  /** Proposed for a report that does not say what should happen. */
  proposal?: DraftStep[];
  /** Texts the report says the bug shows. */
  saw: string[];
  /** The passwords found in the text. In memory only: never kept, never shown. */
  values: string[];
  ready: boolean;
}

/** Longer texts are not a bug report. */
export const REPORT_MAX = 20_000;
/** Id of the line the person added for what should happen. */
export const ADDED = 'added';

/* ---------- Passwords ---------- */

const SECRET_WORD = String.raw`(?:pass\s?word|passcode|passphrase|pwd|pin(?:\s?code)?|otp|cvv|cvc|token|api[\s_-]?key|secret|كلمة (?:ال)?(?:مرور|سر)|(?:ال)?رمز (?:ال)?سري|(?:ال)?رقم (?:ال)?سري|(?:ال)?باسو?ورد|(?:ال)?باسورد)`;
const IS_SECRET_WORD = new RegExp(SECRET_WORD, 'iu');
const NOT_A_VALUE = /^(?:empty|blank|field|required|wrong|correct|invalid|valid|missing|hidden|box|none|فاضي\p{L}*|فارغ\p{L}*|مطلوب\p{L}*|غلط|خطأ|خاطئ\p{L}*|صحيح\p{L}*|الحقل)$/iu;
const HOLE = /^(?:\[hidden(?:-\d+)?\]|\u2022{6}|\.{6})$/;

/** Values written next to a word for a password, wherever they stand in the text. */
function writtenSecrets(text: string): string[] {
  const out: string[] = [];
  const add = (value: string | undefined): void => {
    const clean = (value ?? '').trim();
    if (clean === '' || HOLE.test(clean) || NOT_A_VALUE.test(clean)) return;
    out.push(clean);
    const bare = clean.replace(/[.,;:!?،؛؟)\]]+$/u, '');
    if (bare !== '' && bare !== clean) out.push(bare);
  };
  for (const line of text.split(/\r?\n/)) {
    // "Password: my pass 1" is the whole rest of the line; anywhere else the value is one word.
    const whole = new RegExp(String.raw`^[\s\d.)*•_-]*${SECRET_WORD}[*_]*\s*[:=][*_]*\s*(.+)$`, 'iu').exec(line);
    if (whole && !/["“«']/.test(whole[1] ?? '')) {
      const rest = (whole[1] ?? '').trim();
      if (rest.split(/\s+/).length <= 4) {
        add(rest);
        continue;
      }
    }
    for (const m of line.matchAll(new RegExp(String.raw`${SECRET_WORD}[*_"”»']*\s*(?:is|was|هي|هو)?\s*[:=]?\s*["“«']([^"”»']+)["”»']`, 'giu'))) add(m[1]);
    for (const m of line.matchAll(new RegExp(String.raw`${SECRET_WORD}[*_]*\s*[:=][*_]*\s*([^\s"“«']\S*)`, 'giu'))) add(m[1]);
    // The value may come first: Type "x" in "Password", or Type x in the password field.
    for (const m of line.matchAll(new RegExp(String.raw`(?:["“«']([^"”»']+)["”»']|(\S+))\s+(?:in|into|in the|into the|في|بـ?)\s+(?:the\s+|حقل\s+|خانة\s+)?["“«']?${SECRET_WORD}`, 'giu'))) add(m[1] ?? m[2]);
    // Without a colon only a word that looks like a password counts: "password Hunter22".
    for (const m of line.matchAll(new RegExp(String.raw`${SECRET_WORD}\s+(?:is\s+|هي\s+|هو\s+)?([^\s"“«']*\d[^\s"“«']*)`, 'giu'))) add(m[1]);
    // "name@site.test / Hunter22"
    for (const m of line.matchAll(/[\w.+-]+@[\w-]+\.[\w.-]+\s*[/|]\s*(\S+)/g)) add(m[1]);
  }
  return out;
}

/** The text with every value replaced by a numbered mark, so the person can still tell two of them apart. */
export function maskReport(text: string, values: readonly string[]): string {
  // The longest first: a short value may be a part of a long one.
  return values
    .map((value, i) => ({ value, mark: `[hidden-${i + 1}]` }))
    .sort((a, b) => b.value.length - a.value.length)
    .reduce((out, { value, mark }) => {
      // A mark that already stands in the text must not be read as a value ("hidden" is a possible password).
      return out.split(/(\[hidden-\d+\])/).map((part, i) => (i % 2 === 1 ? part : hideSecrets(part, [value]).replace(/\[hidden\]|\u2022{6}/g, mark))).join('');
    }, text);
}

const unmask = (text: string, values: readonly string[]): string => text.replace(/\[hidden-(\d+)\]/g, (mark, n: string) => values[Number(n) - 1] ?? mark);

/* ---------- The shape of a report ---------- */

type Section = LineRole | 'none';
const HEADINGS: Record<Exclude<Section, 'none'>, readonly string[]> = {
  step: ['steps', 'steps to reproduce', 'step to reproduce', 'reproduction steps', 'steps for reproduction', 'steps taken', 'how to reproduce', 'to reproduce', 'reproduction', 'repro', 'repro steps', 'str', 'when', 'الخطوات', 'خطوات', 'خطوات الإعادة', 'خطوات إعادة المشكلة', 'خطوات اعادة الخطأ', 'خطوات تكرار المشكلة', 'خطوات تكرار الخطأ', 'خطوات إعادة الإنتاج', 'خطوات إعادة إنتاج المشكلة', 'خطوات إعادة إنتاج الخطأ', 'طريقة إعادة المشكلة', 'كيف تصير المشكلة', 'كيف تتكرر المشكلة'],
  before: ['preconditions', 'precondition', 'pre conditions', 'pre condition', 'prerequisites', 'prerequisite', 'given', 'setup', 'before you start', 'الشروط المسبقة', 'شروط مسبقة', 'المتطلبات المسبقة', 'متطلبات مسبقة', 'قبل البدء', 'قبل الخطوات', 'شرط مسبق'],
  expected: ['expected', 'expected result', 'expected results', 'expected behavior', 'expected behaviour', 'expected outcome', 'expectation', 'expected output', 'what should happen', 'what i expected', 'what you expected to happen', 'what did you expect', 'what did you expect to happen', 'then', 'المتوقع', 'النتيجة المتوقعة', 'النتائج المتوقعة', 'السلوك المتوقع', 'المفروض', 'المفترض', 'وش المفروض يصير', 'وش المتوقع', 'ايش المفروض يصير', 'ما المفروض يحدث', 'ما يجب أن يحدث'],
  actual: ['actual', 'actual result', 'actual results', 'actual behavior', 'actual behaviour', 'actual outcome', 'actual output', 'what happened', 'what happens', 'what actually happened', 'what happens instead', 'observed', 'observed result', 'observed behavior', 'observed behaviour', 'current result', 'current behavior', 'current behaviour', 'got', 'الفعلي', 'النتيجة الفعلية', 'النتائج الفعلية', 'السلوك الفعلي', 'النتيجة الحالية', 'السلوك الحالي', 'وش صار', 'وش يصير', 'ايش صار', 'اللي صار', 'اللي يصير', 'الحاصل', 'ما حدث', 'ما حدث فعلا', 'ماذا حدث'],
  title: ['title', 'summary', 'bug', 'issue', 'bug title', 'subject', 'problem', 'العنوان', 'عنوان المشكلة', 'الملخص', 'ملخص', 'المشكلة', 'الخطأ', 'الموضوع'],
  info: ['environment', 'env', 'browser', 'device', 'os', 'operating system', 'platform', 'version', 'app version', 'build', 'severity', 'priority', 'reporter', 'reported by', 'assignee', 'status', 'labels', 'date', 'reported on', 'attachments', 'attachment', 'screenshot', 'screenshots', 'video', 'log', 'logs', 'console', 'frequency', 'reproducibility', 'url', 'link', 'ticket', 'id', 'test data owner', 'app or website', 'feature', 'requirement', 'how it was found', 'seen', 'what the screen showed', 'what the person wrote down', 'address on the screen', 'tests that showed it', 'what the report says', 'regression test', 'البيئة', 'بيئة الاختبار', 'المتصفح', 'الجهاز', 'النظام', 'نظام التشغيل', 'الإصدار', 'النسخة', 'الخطورة', 'الأولوية', 'المبلغ', 'بلغ عنه', 'التاريخ', 'المرفقات', 'مرفقات', 'صورة', 'صور', 'السجل', 'التكرار', 'الرابط', 'الحالة', 'التطبيق أو الموقع', 'الميزة', 'المتطلب', 'كيف انلقى', 'انشاف', 'وش كان ظاهر على الشاشة', 'وش كتب الشخص', 'العنوان وقتها', 'الاختبارات اللي أظهرته', 'وش مكتوب في البلاغ', 'اختبار يحرس المشكلة'],
};
const plain = (text: string): string => normalize(text.replace(/[-_/]/g, ' ')).replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
const HEADING_OF = new Map<string, LineRole>(Object.entries(HEADINGS).flatMap(([role, names]) => names.map((name) => [plain(name), role as LineRole] as const)));
/** Words that open a sentence as well as a section: they are a heading only with a colon, or alone on their line. */
const GHERKIN = /^(given|when|then|and)\s+(.+)$/i;

interface Raw {
  id: string;
  text: string;
  role: LineRole | null;
  numbered: boolean;
  /** A mark of the format with no words of its own. */
  bare: boolean;
  dropResult?: boolean;
  /** This half says what the app does ("and it opens the cart"). It is never something for the test to do. */
  outcome?: boolean;
}

/** Markdown and list marks off; the words stay. */
function clean(line: string): { text: string; numbered: boolean; hashed: boolean } {
  let text = line.replace(/@\u200B/g, '@').replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim();
  text = text.replace(/^(?:>\s*)+/, '');
  const hashed = /^#{1,6}\s/.test(text);
  text = text.replace(/^#{1,6}\s+/, '');
  const number = /^(?:step\s+|خطوة\s+)?[(]?[\d\u0660-\u0669]{1,2}\s*[.):\-ـ]\s+(?=\S)/iu.exec(text);
  if (number) text = text.slice(number[0].length);
  else text = text.replace(/^(?:[-*+•▪◦–]\s+)(?:\[[ xX]\]\s+)?/, '');
  text = text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/^_(.+)_$/, '$1').replace(/\\([\\`*_{}[\]<>#|!~])/g, '$1');
  return { text: text.trim(), numbered: !!number, hashed };
}

const EXPECTS = /\b(?:should(?:n['’]?t)?|must(?:n['’]?t)?|ought to|supposed to|expect(?:ed|s)?)\b|(?:^|\s)و?(?:المفروض|مفروض|المتوقع|متوقع|المفترض|يفترض|لازم|يجب)(?=\s|$)/iu;
const HAPPENS = /\b(?:actually|currently|wrongly|incorrectly|mistakenly|by mistake|unexpectedly)\b|(?:^|\s)(?:فعليا|فعلياً|حاليا|حالياً|بالغلط|للأسف|بالخطأ)(?=\s|$)/iu;

const NOT_THERE = /\b(?:never|not|no|none|nothing|without|missing|cannot|can['’]?t|does ?n['’]?t|did ?n['’]?t|is ?n['’]?t|was ?n['’]?t)\b|(?:^|\s)(?:ما|لا|لم|لن|مو|بدون|غير ظاهر|ناقص)(?=\s|$)/iu;
/** A sentence that orders a check says itself that this is what should be so. */
const ORDERS_CHECK = /^(?:check|verify|confirm|make sure|ensure|assert)\s+(?:that\s+)?|^(?:تحققي?|تأكدي?)\s+(?:من\s+)?(?:أن|ان|إن)/iu;

/** Where a quoted piece of a sentence starts and ends: a "but" inside quotes joins nothing. */
function outsideQuotes(text: string, pattern: RegExp): { index: number; length: number } | null {
  const quoted: Array<[number, number]> = [...text.matchAll(/"[^"]*"|“[^”]*”|«[^»]*»/g)].map((m) => [m.index, m.index + m[0].length]);
  for (const m of text.matchAll(pattern)) if (!quoted.some(([a, b]) => m.index >= a && m.index < b)) return { index: m.index, length: m[0].length };
  return null;
}
const BUT = /[,;،]?\s+(?:but(?: instead| actually)?|however|whereas|yet|لكن\p{L}{0,2}|ولكن\p{L}{0,2}|بس|بينما)[,،]?\s+/giu;
const INSTEAD = /[,;،]?\s+(?:instead of|rather than|بدلا من|بدلاً من|بدل ما|بدل)\s+/giu;
/** "... and it opens the login page", "ويطلع خطأ": from here on the app is doing it, not the person. */
const AND_IT = /[,;،]?\s+(?:(?:and|then|and then)\s+(?=(?:it|the (?:app|page|site|website|system|cart|screen|message|total|error))\s|i (?:see|get|saw|got)\s)|و(?=[يت](?:طلع|ظهر|فتح|حذف|نحذف|ضيف|نضاف|روح|عرض|قول|نقص|زيد|تغير|صير)\p{L}*(?:\s|$)))/giu;
const NUMBER = /[\d\u0660-\u0669]+(?:[.,٫][\d\u0660-\u0669]+)?/g;
const QUOTED = /"([^"]+)"|“([^”]+)”|«([^»]+)»/;

/** "It shows A instead of B": what should have been there, as a sentence of its own. Null when it cannot be said without guessing. */
function wantedInstead(shown: string, wanted: string, locale: Locale): string | null {
  const want = wanted.trim().replace(/[.!؟?]+$/, '');
  const quoted = QUOTED.exec(want);
  if (quoted) return locale === 'ar' ? `يظهر ${quoted[0]}` : `${quoted[0]} appears`;
  if (/^[\d\u0660-\u0669.,٫]+(?:\s*(?:%|SAR|ريال|\p{L}{1,6}))?$/u.test(want)) {
    const numbers = [...shown.matchAll(NUMBER)];
    const last = numbers.length === 1 ? numbers[0] : undefined;
    const value = NUMBER.exec(want)?.[0];
    NUMBER.lastIndex = 0;
    if (last && value) return `${shown.slice(0, last.index)}${value}${shown.slice(last.index + last[0].length)}`;
  }
  return null;
}

/** The end of a sentence. "Dr. Huda" is not one. */
const SENTENCE_END = /(?<!(?:^|\s)(?:dr|mr|mrs|ms|st|vs|no|e\.g|i\.e|د|أ|م))[.!?؟…]+\s+(?=\S)/giu;
/** A comma may part a statement of what is there from what should be there. */
const COMMA = /\s*[,;،؛–—]\s+/gu;
/** A text or a number that is said to be on the screen. */
const STATES = /\b(?:shows?|showed|says?|said|displays?|displayed|appears?|appeared|is|are|was|were|gives?|gave|sees?|saw|gets?|got)\b|(?:^|\s)و?(?:[يت]ظهر|[يت]طلع|[يت]كتب|[يت]قول|ظهرت?|طلعت?|مكتوبه?|مكتوبة|ظاهره?|ظاهرة|اشوف|أشوف|يعطيني)(?=\s|$)/iu;
const statesResult = (words: string): boolean => (QUOTED.test(words) || /[\d\u0660-\u0669]/.test(words)) && STATES.test(words.replace(new RegExp(QUOTED.source, 'g'), ' ')) && !ORDERS_CHECK.test(words.trim());

/** "The cart shows "A" and should show "B"": "should" comes after another stated result, so it does not speak for the whole line. */
const mixesResults = (words: string): boolean => {
  const should = EXPECTS.exec(words);
  return !!should && !/^(?:when|if|after|once|while|لما|لمن|اذا|إذا|لو|بعد)\s/iu.test(words.trim()) && statesResult(words.slice(0, should.index));
};

/**
 * "The cart shows "Error 17". It should show "Expired".": "should" speaks for its own sentence only.
 * Sentences that say it and sentences that do not are parted; so is a stated result before a comma.
 */
function sentences(text: string): string[] {
  const parts: string[] = [];
  let rest = text;
  for (let end = outsideQuotes(rest, SENTENCE_END); end; end = outsideQuotes(rest, SENTENCE_END)) {
    parts.push(rest.slice(0, end.index + end.length));
    rest = rest.slice(end.index + end.length);
  }
  parts.push(rest);
  const out: string[] = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if (last !== undefined && EXPECTS.test(last) === EXPECTS.test(part)) out[out.length - 1] = last + part;
    else out.push(part);
  }
  return out.flatMap((part) => {
    const should = EXPECTS.exec(part);
    if (!should) return [part];
    // The last comma before "should" that has a stated result in front of it.
    let cut = 0;
    for (let from = 0; ; ) {
      const comma = outsideQuotes(' '.repeat(from) + part.slice(from), COMMA);
      if (!comma || comma.index >= should.index) break;
      from = comma.index + comma.length;
      const before = part.slice(0, comma.index);
      if (statesResult(before) && !EXPECTS.test(before)) cut = from;
    }
    return cut > 0 ? [part.slice(0, cut).replace(/\s*[,;،؛–—]\s+$/u, ''), part.slice(cut)] : [part];
  });
}

/** One line can say two things: "It should say A but it says B". Each half gets its own role. */
function halves(raw: Raw, locale: Locale): Raw[] {
  if (raw.role === 'title' || raw.role === 'info' || raw.bare) return [raw];
  if (raw.role === null || raw.role === 'step' || raw.role === 'before') {
    const parts = sentences(raw.text);
    // A letter of its own for each part, away from the "b" and "c" of the halves below.
    if (parts.length > 1) return parts.flatMap((text, i) => halves({ ...raw, id: i === 0 ? raw.id : `${raw.id}${String.fromCharCode(99 + i)}`, text: text.trim() }, locale));
  }
  const half = (suffix: string, text: string, role: LineRole | null, dropResult = false): Raw => ({ ...raw, id: `${raw.id}${suffix}`, text: text.trim(), role, ...(dropResult ? { dropResult } : {}) });
  const does = raw.role === null || raw.role === 'step' || raw.role === 'before' ? outsideQuotes(raw.text, AND_IT) : null;
  if (does) return [half('', raw.text.slice(0, does.index), raw.role), ...halves({ ...half('c', raw.text.slice(does.index + does.length), null), outcome: true }, locale)];
  const instead = outsideQuotes(raw.text, INSTEAD);
  if (instead) {
    const first = raw.text.slice(0, instead.index);
    const second = raw.text.slice(instead.index + instead.length);
    if (raw.role === 'expected' || EXPECTS.test(first)) return [half('', first, 'expected'), half('b', second, 'actual')];
    const wanted = wantedInstead(first, second, locale);
    // In the steps the first half may also hold something to do; only its result is the bug.
    return [half('', first, raw.role === 'actual' ? 'actual' : raw.role, true), half('b', wanted ?? second, 'expected')];
  }
  const but = outsideQuotes(raw.text, BUT);
  if (but && raw.role !== 'actual') {
    const first = raw.text.slice(0, but.index);
    const second = raw.text.slice(but.index + but.length);
    const wantsFirst = raw.role === 'expected' || EXPECTS.test(first);
    const wantsSecond = EXPECTS.test(second);
    if (wantsFirst && !wantsSecond) return [half('', first, 'expected'), half('b', second, 'actual')];
    if (wantsSecond && !wantsFirst) return [half('', first, raw.role, true), half('b', second, 'expected')];
  }
  return [raw];
}

function split(text: string, locale: Locale): { lines: Raw[]; title: string } {
  const out: Raw[] = [];
  let section: Section = 'none';
  let fenced = false;
  let title = '';
  const sources = text.split(/\r?\n/);
  const shapes = sources.map(clean);
  const heading = (line: string): { role: LineRole; rest: string } | null => {
    const alone = HEADING_OF.get(plain(line));
    if (alone && !/[.!؟?]$/.test(line.trim())) return { role: alone, rest: '' };
    const colon = /^([^:："“«]{2,45})[:：]\s*(.*)$/.exec(line);
    const role = colon ? HEADING_OF.get(plain(colon[1] ?? '')) : undefined;
    if (colon && role) return { role, rest: (colon[2] ?? '').trim() };
    return null;
  };
  // A first line above a list or a section is what the report is called.
  const first = shapes.findIndex((shape) => shape.text !== '');
  const structured = (from: number): boolean => shapes.slice(from + 1).some((shape) => shape.numbered || heading(shape.text) !== null);
  for (const [index, shape] of shapes.entries()) {
    const id = String(index + 1);
    if (shape.text === '') continue;
    const push = (words: string, role: LineRole | null, bare = false): void => {
      out.push(...halves({ id, text: words, role, numbered: shape.numbered, bare }, locale));
    };
    if (/^(?:`{3,}|~{3,})/.test(shape.text)) {
      fenced = !fenced;
      push(shape.text, 'info', true);
      continue;
    }
    if (fenced && section === 'info') {
      push(shape.text, 'info');
      continue;
    }
    if (/^[-=_*]{3,}$/.test(shape.text)) {
      push(shape.text, 'info', true);
      continue;
    }
    const head = heading(shape.text);
    if (head) {
      // One fact about the report ("Browser: Chrome") is a line; a heading alone opens a section.
      if (head.rest === '') {
        section = head.role;
        push(shape.text, 'info', true);
      } else if (head.role === 'title') {
        title = head.rest;
        push(head.rest, 'title');
      } else if (head.role === 'info') push(shape.text, 'info');
      else {
        section = head.role;
        push(head.rest, head.role);
      }
      continue;
    }
    if (title === '' && ((shape.hashed && section === 'none') || (index === first && !shape.numbered && structured(index)))) {
      title = shape.text;
      push(shape.text, 'title');
      continue;
    }
    // The note our own report ends with speaks about the report.
    if (/^_.*\[hidden\].*_$/.test((sources[index] ?? '').trim().replace(/\\/g, ''))) {
      push(shape.text, 'info');
      continue;
    }
    if (section === 'title') {
      title ||= shape.text;
      push(shape.text, 'title');
      continue;
    }
    const spoken = GHERKIN.exec(shape.text);
    if (spoken) {
      const word = (spoken[1] ?? '').toLowerCase();
      if (word === 'given') section = 'before';
      else if (word === 'then') section = 'expected';
      else if (word === 'when' && (section === 'none' || section === 'before')) section = 'step';
      if (word !== 'and' || section !== 'none') {
        push(word === 'when' && section !== 'step' ? shape.text : (spoken[2] ?? ''), section === 'none' ? null : section);
        continue;
      }
    }
    push(shape.text, section === 'none' ? null : section);
  }
  return { lines: out, title };
}

/* ---------- Reading ---------- */

const isAction = (step: DraftStep): boolean => step.kind === 'click' || step.kind === 'fill';
const checks = (step: DraftStep): boolean => isCheck(step as Step);
const checkedText = (step: DraftStep): string => (step.kind === 'expectVisible' || step.kind === 'expectHidden' ? step.text : '');

/** Are these the words of the line itself, and not only something close in meaning? */
const says = (words: string, text: string): boolean => plain(text) !== '' && ` ${plain(words)} `.includes(` ${plain(text)} `);

interface Said {
  steps: DraftStep[];
  question?: Question;
  /** Something in it is a guess. */
  guess: boolean;
  proposal?: DraftStep[];
  /** The words say that something is accepted or refused, without a text to look for. */
  stated: boolean;
  looks: boolean;
}

const LEAVE_EMPTY = [/^(?:leave|keep)\s+(?:the\s+)?(.+?)\s+(?:field\s+)?(?:empty|blank)[.!]?$/i, /^(?:خلي|خل|اترك|اتركي|سيب)\s+(?:حقل\s+)?(.+?)\s+(?:فاضي|فاضيه|فاضية|فارغ|فارغا|فارغاً|فارغة)[.!]?$/u];

export function readReport(given: string, context: ReportContext, answers: ReportAnswers = {}, held: readonly string[] = []): ReportReading {
  const { profile, lexicon, glossary = [] } = context;
  const text = unmask(given.slice(0, REPORT_MAX), held);
  const locale = context.locale ?? detectLocale(text);
  const engine = (words: string): Understanding => understand(words, { profile, locale, glossary, ...(lexicon ? { lexicon } : {}) });
  const open = published(profile);
  const secrets: string[] = held.filter((value) => value !== '');
  const secret = (value: string): void => {
    if (value.trim() !== '' && value !== DUMMY_SECRET && !open.has(value) && !HOLE.test(value) && !secrets.includes(value)) secrets.push(value);
  };
  const decided = answers.lines ?? {};
  for (const words of [text, answers.expected ?? '', ...Object.values(decided).map((answer) => answer.text ?? '')]) for (const value of writtenSecrets(unmask(words, held))) secret(value);

  const fieldNamed = (words: string): string | null => {
    const wanted = plain(words).replace(/^(?:the|حقل) /, '').replace(/ field$/, '');
    return lexicon?.fields.find((field) => plain(field.name) === wanted)?.name ?? null;
  };
  const typing = (field: string, value: string): string => (locale === 'ar' ? `اكتب "${value}" في "${field}"` : `Type "${value}" in "${field}"`);

  /** One sentence through the engine, with the two ways a report writes a typed value ("Email: x", "leave the password empty"). */
  const read = (words: string): Said => {
    const empty = LEAVE_EMPTY.map((pattern) => pattern.exec(words)?.[1]).find((name) => name !== undefined);
    const emptied = empty ? fieldNamed(empty) : null;
    const pair = /^([^:："“«]{2,40})[:：]\s*(.+)$/.exec(words);
    const field = pair ? fieldNamed(pair[1] ?? '') : null;
    const typed = pair && field ? (pair[2] ?? '').trim().replace(/^["“«](.*)["”»]$/, '$1') : '';
    if (emptied) return { steps: [{ kind: 'fill', source: words, target: { name: emptied }, value: '' }], guess: false, stated: false, looks: false };
    if (field && !typed.includes('"')) return { steps: [{ kind: 'fill', source: typing(field, typed), target: { name: field }, value: typed }], guess: false, stated: false, looks: false };
    const u = engine(words);
    const asked = u.parts.find((part) => part.status === 'question');
    const all = u.parts.flatMap((part) => {
      if (part.status !== 'ok') return [];
      // A way put in front is a guess about where a line starts. In a report the lines before it say that.
      return acted && part.reachSteps ? part.steps.slice(part.reachSteps) : part.steps;
    });
    const steps = all.filter((step) => step.kind !== 'observe');
    const guess = u.parts.some((part) => part.status === 'ok' && (part.guess || part.matches.some((m) => m.how === 'partial') || (!acted && !!part.reach)));
    const vague = u.parts.some((part) => part.status === 'ok' && part.observe === 'vague');
    const said: Said = { steps, guess, stated: !!u.assumption?.stated || vague, looks: all.length > 0 && steps.length === 0 && !vague };
    if (u.kind !== 'test') said.question = { code: 'no-action', term: words, options: [] };
    else if (asked?.status === 'question') said.question = asked.question;
    if (u.assumption) said.proposal = u.assumption.steps;
    return said;
  };

  let page = profile.startPageId;
  /** Something was pressed or typed by an earlier line. */
  let acted = false;
  let before: { words: string; steps: DraftStep[] } | null = null;
  /** Puts steps after the ones already there: a page that is already open is not opened again, and a control is looked for where it lives. */
  const place = (steps: readonly DraftStep[]): { steps: DraftStep[]; guess: boolean } => {
    const out: DraftStep[] = [];
    let guess = false;
    for (const step of steps) {
      if (step.kind === 'open') {
        // Opening the page we are on again is only left out when the line did not ask for it as its one thing.
        if (step.pageId === page && acted && steps.length > 1) continue;
        page = step.pageId;
      } else if ((step.kind === 'click' || step.kind === 'fill') && !step.viaMacro) {
        const seen = step.kind === 'click' ? lexicon?.where?.buttons[step.target.name] : lexicon?.where?.fields[step.target.name];
        // It only shows after something was done, and the report has not done anything yet: a step is missing in it.
        // The shortest recorded way is put in front, and the person confirms it.
        const way = seen && !acted && seen.plainPages.length === 0 ? seen.ways?.[0] : undefined;
        if (way) {
          out.push(...way.steps.map((one) => ({ ...one, source: step.source }) as DraftStep));
          page = way.pageId;
          guess = true;
        } else if (seen && !seen.pages.includes(page)) {
          const choices = seen.plainPages.length > 0 ? seen.plainPages : seen.pages;
          const target = choices[0];
          if (target && (seen.plainPages.length > 0 || acted)) {
            out.push({ kind: 'open', source: step.source, pageId: target, path: pagePath(profile, target, locale) });
            page = target;
            if (choices.length > 1) guess = true;
          }
        }
      }
      out.push(step);
      if (isAction(step)) {
        acted = true;
        if (step.kind === 'click') page = lexicon?.leads?.[step.target.name] ?? page;
      }
    }
    return { steps: out, guess };
  };

  const shape = split(text, locale);
  const raws = [...shape.lines];
  if (answers.expected?.trim()) raws.push({ id: ADDED, text: unmask(answers.expected.trim(), held), role: 'expected', numbered: false, bare: false });

  const lines: ReportLine[] = [];
  const saw: string[] = [];
  const late: Array<{ raw: Raw; line: ReportLine; answer: LineAnswer }> = [];
  let lastStepProposal: DraftStep[] | undefined;

  const labels = new Set((lexicon?.valueLabels ?? []).map(plain));
  const collectSaw = (words: string): void => {
    // "X never appeared" names what was NOT there.
    if (NOT_THERE.test(words)) return;
    const quoted = [...words.matchAll(new RegExp(QUOTED.source, 'g'))].map((m) => m[1] ?? m[2] ?? m[3] ?? '').filter((one) => one !== '' && !labels.has(plain(one)));
    let known = quoted;
    if (known.length === 0) known = read(words).steps.filter((step) => step.kind === 'expectVisible' && says(words, step.text)).map(checkedText);
    // Not a sentence the engine reads as a check, but it still holds a text the app is known to show, or one number.
    if (known.length === 0) known = (lexicon?.texts ?? []).filter((one) => one.length >= 6 && says(words, one)).sort((a, b) => b.length - a.length).slice(0, 1);
    const numbers = [...words.matchAll(NUMBER)].map((m) => m[0]);
    if (known.length === 0 && numbers.length === 1) known = numbers;
    for (const one of known) if (!saw.includes(one)) saw.push(one);
  };

  const asks = (line: ReportLine, ask: LineAsk, said?: Said): void => {
    line.state = 'ask';
    line.ask = ask;
    if (said?.question) line.question = said.question;
  };

  const readStep = (raw: Raw, line: ReportLine, answer: LineAnswer): void => {
    let said = read(raw.text);
    if (raw.outcome) said = { steps: said.steps.filter(checks), guess: said.guess, stated: true, looks: false };
    if (said.question && before) {
      // "cancel it" means the thing of the line before.
      const joined = engine(`${before.words}${locale === 'ar' ? '، ' : ', '}${raw.text}`);
      const own = joined.ready ? joined.parts.flatMap((part) => (part.status === 'ok' ? part.steps : [])) : [];
      const start = before.steps.filter(isAction).length;
      const actions = own.filter((step) => step.kind !== 'observe');
      let seen = 0;
      const from = actions.findIndex((step) => isAction(step) && seen++ >= start);
      if (joined.ready && start > 0 && from > 0) said = { steps: actions.slice(from), guess: true, stated: false, looks: false };
    }
    // "A clear message should appear" is about a result, even when a word in it is close to the name of a button.
    if (EXPECTS.test(raw.text) && !said.steps.some(checks) && (!raw.numbered || said.guess || said.question)) {
      line.role = 'expected';
      return readExpected(raw, line, answer);
    }
    if (said.looks) {
      line.state = 'noted';
      line.looks = true;
      return;
    }
    if (said.question) return asks(line, 'words', said);
    const acts = said.steps.some(isAction) || said.steps.some((step) => step.kind === 'open' && !said.steps.some(checks));
    const results = said.steps.some(checks) || said.stated;
    if (results && !acts) {
      // Only a result. The words say which one it is, or the person does.
      const which = answer.result ?? (raw.dropResult || HAPPENS.test(raw.text) ? 'actual' : mixesResults(raw.text) ? null : EXPECTS.test(raw.text) || (ORDERS_CHECK.test(raw.text) && !said.stated) ? 'expected' : null);
      if (which === null) return asks(line, 'which-result');
      line.role = which;
      if (which === 'actual') {
        line.state = 'noted';
        return collectSaw(raw.text);
      }
      return readExpected(raw, line, answer);
    }
    let steps = said.steps;
    if (results) {
      const which = answer.result ?? (raw.dropResult || HAPPENS.test(raw.text) ? 'actual' : EXPECTS.test(raw.text) && !mixesResults(raw.text) && !said.stated ? 'expected' : null);
      if (which === null) return asks(line, 'which-result');
      if (which === 'actual') {
        collectSaw(raw.text);
        steps = steps.slice(0, steps.findLastIndex(isAction) + 1);
        line.dropped = true;
      } else if (said.stated) return asks(line, 'vague');
    }
    lastStepProposal = said.proposal;
    // A flow such as "log in" ends with its own press; the next line often names that press again.
    const last = before?.steps.at(-1);
    const only = steps.length === 1 ? steps[0] : undefined;
    if (only?.kind === 'click' && last?.kind === 'click' && last.viaMacro && last.target.name === only.target.name && !/\b(?:again|twice|second time)\b|مرة ثانية|مره ثانيه|كمان|مرتين/iu.test(raw.text)) {
      line.repeats = true;
      line.state = 'used';
      return;
    }
    const placed = place(steps);
    line.steps = placed.steps.map(typedOf);
    before = { words: raw.text, steps: line.steps };
    if ((said.guess || placed.guess) && !answer.ok) return asks(line, 'confirm');
    line.state = 'used';
  };

  /** A value that was hidden before the report got here is asked for at every run. */
  const typedOf = (step: DraftStep): DraftStep => {
    if (step.kind !== 'fill') return step;
    if (HOLE.test(step.value.trim())) return { ...step, value: '', secret: 'ask' };
    // A field that the app does not have may be a misspelled password field, so its value is hidden too.
    const unknown = lexicon !== undefined && !lexicon.fields.some((field) => field.name === step.target.name);
    if (step.value !== '' && (context.isSecret(step.target.name) || unknown || IS_SECRET_WORD.test(step.target.name))) secret(step.value);
    return step;
  };

  const readExpected = (raw: Raw, line: ReportLine, answer: LineAnswer): void => {
    const said = read(raw.text);
    const proposal = said.proposal ?? lastStepProposal;
    if (answer.take && proposal) {
      line.steps = proposal.map((step) => ({ ...step }));
      line.state = 'used';
      return;
    }
    const vague = (ask: LineAsk = 'vague'): void => {
      asks(line, ask, said);
      if (proposal) line.proposal = proposal;
    };
    if (said.question || said.stated || said.looks || !said.steps.some(checks)) return vague();
    let steps = said.steps;
    if (steps.some(isAction)) {
      // "After pressing Apply it says X": the press is one of the steps, so only the result is new.
      const done = new Set(lines.flatMap((one) => one.steps.filter(isAction).map((step) => stepSignature(step))));
      if (!steps.filter(isAction).every((step) => done.has(stepSignature(step)))) return vague('has-action');
      steps = steps.filter((step) => !isAction(step) && step.kind !== 'open');
    }
    // "Not logged in" is not the same as the words "Log in" being gone: what must not be there has to be named.
    const quoted = [...raw.text.matchAll(new RegExp(QUOTED.source, 'g'))].map((m) => plain(m[1] ?? m[2] ?? m[3] ?? ''));
    if (steps.some((step) => step.kind === 'expectHidden' && !quoted.includes(plain(step.text)))) return vague();
    // Nor is "logged in" the words "Log in" on a button. A text that is only close in meaning is shown and has to be confirmed.
    const buttons = new Set((lexicon?.buttons ?? []).map(plain));
    const loose = steps.filter((step) => step.kind === 'expectVisible' && !says(raw.text, step.text));
    if (loose.some((step) => buttons.has(plain(checkedText(step))))) return vague();
    if (steps.some((step) => step.kind === 'expectVisible' && saw.some((one) => plain(one) === plain(step.text)))) return asks(line, 'same-as-actual');
    if (steps.some((step) => /\[hidden(?:-\d+)?\]|\u2022{6}/.test(checkedText(step)))) return asks(line, 'hidden');
    // The report may name the same result twice: in its last step and under "expected".
    const same = lines.find((one) => one !== line && one.state === 'used' && one.steps.length > 0 && one.steps.filter(checks).map((step) => stepSignature(step)).join() === steps.filter(checks).map((step) => stepSignature(step)).join());
    if (same && !lines.slice(lines.indexOf(same) + 1).some((one) => one.steps.some(isAction))) {
      line.repeats = true;
      line.state = 'used';
      return;
    }
    line.steps = place(steps).steps;
    if ((said.guess || loose.length > 0) && !answer.ok) return asks(line, 'confirm');
    line.state = 'used';
  };

  // What the report says went wrong is read first: an expected line is held against it.
  const roleOf = (raw: Raw): LineRole | null => {
    const chosen = decided[raw.id]?.role;
    return chosen && chosen !== 'leave-out' ? chosen : raw.role;
  };
  for (const raw of raws) if (roleOf(raw) === 'actual' && !raw.bare && decided[raw.id]?.role !== 'leave-out') collectSaw(unmask(decided[raw.id]?.text ?? raw.text, held));

  const walk = raws.map((raw) => {
    const answer = decided[raw.id] ?? {};
    const words = unmask(answer.text ?? raw.text, held);
    const role = roleOf(raw);
    const line: ReportLine = { id: raw.id, said: words, role, state: 'noted', steps: [] };
    // A result the person called "expected" by choosing the role needs no second question.
    const mine: Raw = { ...raw, text: words, role };
    if (answer.role) {
      delete mine.dropResult;
      delete mine.outcome;
    }
    lines.push(line);
    return { raw: mine, line, answer };
  });
  const lastStep = walk.findLastIndex(({ raw }) => raw.role === 'step' || (raw.role === null && raw.numbered));
  // What has to be true first comes first, wherever the report wrote it.
  const order = [...walk.filter(({ raw }) => raw.role === 'before'), ...walk.filter(({ raw }) => raw.role !== 'before')];
  for (const one of order) {
    const { raw, line, answer } = one;
    if (answer.role === 'leave-out') {
      line.state = 'left-out';
      continue;
    }
    if (raw.bare || raw.role === 'title' || raw.role === 'info' || raw.role === 'actual') continue;
    // A result written between the steps is checked right there; one in its own section is checked at the end.
    if (raw.role === 'expected' && !(raw.numbered && walk.indexOf(one) < lastStep)) late.push(one);
    else if (raw.role === 'expected') readExpected(raw, line, answer);
    else readStep(raw, line, answer);
    if (raw.role === null && line.role === null && line.state === 'used') line.role = 'step';
  }
  for (const { raw, line, answer } of late) readExpected(raw, line, answer);

  // The order the test runs in: what comes first, the steps, then the results of the other sections.
  const moved = new Set(late.map(({ line }) => line));
  const ordered = [...order.map(({ line }) => line).filter((line) => !moved.has(line)), ...late.map(({ line }) => line)];
  const used = ordered.filter((line) => line.state === 'used');
  const missing: ReportReading['missing'] = [];
  if (!ordered.some((line) => line.state !== 'left-out' && line.role !== 'expected' && (line.steps.some(isAction) || line.steps.some((step) => step.kind === 'open')) ) && !lines.some((line) => line.state === 'ask' && (line.role === 'step' || line.role === null || line.role === 'before'))) missing.push('steps');
  if (!ordered.some((line) => line.steps.some(checks) || (line.repeats && line.role === 'expected') || (line.state === 'ask' && (line.role === 'expected' || line.ask === 'which-result')))) missing.push('expected');

  const hide = (words: string): string => maskReport(words, secrets);
  for (const line of lines) line.said = hide(line.said);
  const firstExpected = lines.find((line) => line.role === 'expected' && line.state === 'used');
  const title = hide(shape.title || firstExpected?.said || lines.find((line) => line.state === 'used')?.said || '');
  const reading: ReportReading = { locale, title: title.length > 90 ? `${title.slice(0, 87)}...` : title, lines, order: ordered.map((line) => line.id), missing, saw, values: secrets, ready: missing.length === 0 && used.length > 0 && lines.every((line) => line.state !== 'ask') };
  if (missing.includes('expected') && lastStepProposal) reading.proposal = lastStepProposal;
  return reading;
}

/* ---------- From a reading to a test ---------- */

export interface MadeTest {
  test: TestCase;
  /** Values for the "ask every run" steps, by step id. In memory for this visit only. */
  values: Map<string, string>;
  /** Texts the report says the bug shows, without passwords. */
  saw: string[];
}

/** The regression test. Null while anything in the report still asks. */
export function testFromReport(reading: ReportReading, profile: AppProfile): MadeTest | null {
  if (!reading.ready) return null;
  const { locale } = reading;
  const drafts = reading.order.flatMap((id) => reading.lines.filter((line) => line.id === id && line.state === 'used')).flatMap((line) => line.steps);
  const hide = (text: string): string => hideSecrets(text, reading.values);
  const values = new Map<string, string>();
  const steps = drafts.map((draft, i): Step => {
    const id = `s${i + 1}`;
    if (draft.kind === 'fill' && reading.values.includes(draft.value)) {
      values.set(id, draft.value);
      const sealed = { ...draft, id, value: '', secret: 'ask' as const };
      return { ...sealed, source: sayStep(profile, locale, sealed, true) };
    }
    const step = { ...draft, id } as Step;
    if (step.kind === 'expectVisible' || step.kind === 'expectHidden') step.text = hide(step.text);
    if (step.kind === 'fill') step.value = hide(step.value);
    return { ...step, source: sayStep(profile, locale, step) };
  });
  const test: TestCase = {
    id: stableId(`${profile.id}|${locale}|bug|${steps.map((step) => stepSignature(step)).join('>')}`),
    title: reading.title.length > 70 ? `${reading.title.slice(0, 67)}...` : reading.title,
    locale,
    appId: profile.id,
    startPath: pagePath(profile, profile.startPageId, locale),
    source: steps.map((step) => sayStep(profile, locale, step, step.kind === 'fill' && step.secret === 'ask')).join('\n'),
    steps,
  };
  return { test, values, saw: reading.saw.map(hide) };
}

/** An issue that is already kept, written as a report the reader above reads back. What it says went wrong stays apart. */
export function issueText(issue: Issue, actual: string): string {
  const ar = issue.locale === 'ar';
  const [title, steps, expected, happened] = ar ? ['العنوان', 'الخطوات', 'المتوقع', 'الفعلي'] : ['Title', 'Steps', 'Expected', 'Actual'];
  const one = (text: string): string => text.replace(/\s+/g, ' ').trim();
  return [`${title}: ${one(actual)}`, `${steps}:`, ...issue.steps.map((step, i) => `${i + 1}. ${one(step)}`), ...(issue.expected ? issue.expected.split('\n').filter((line) => line.trim() !== '').map((line) => `${expected}: ${one(line)}`) : []), `${happened}: ${one(actual)}`].join('\n');
}

/** The pasted report as an issue of its own, so the test has something to belong to. Its words are kept with every password out. */
export function reportIssue(reading: ReportReading, made: MadeTest, profile: AppProfile): NewIssue {
  const { test } = made;
  const line = (step: Step): string => sayStep(profile, test.locale, step, step.kind === 'fill' && step.secret === 'ask');
  return {
    fingerprint: `${test.appId}|${test.locale}|report|${stableId(reading.lines.map((one) => one.said).join('\n'))}`,
    kind: 'report',
    appId: test.appId,
    locale: test.locale,
    what: { code: 'user-report', params: { text: reading.title } },
    steps: test.steps.filter((step) => !isCheck(step)).map(line),
    expected: test.steps.filter(isCheck).map(line).join('\n'),
    evidence: reading.lines.map((one) => one.said.slice(0, 300)).slice(0, 60),
    testIds: [],
  };
}
