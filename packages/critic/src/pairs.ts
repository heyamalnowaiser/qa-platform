import { hasArabic } from '@qa/language';
import { CONDITION, ROLES } from './lexicon';
import { RULE_KIND, type Finding, type RuleId } from './model';
import { find } from './single';
import { quote, words, wordsOf, type Hit, type Line, type Word } from './text';

/**
 * The rules that hold two lines against each other. They speak only when both lines are about the same thing in
 * the same words, because a wrong "these two disagree" costs more trust than a missed one.
 */

/** Words that mean the same in a requirement. The first one of each row stands for all of them. */
const SAME_MEANING = [
  'customer user client buyer shopper guest-user', 'session inactivity inactive idle logout logged signed', 'show display appear see view visible', 'delete remove erase', 'cancel cancellation cancelled canceled', 'upload attach add',
  'length long character', 'expire validity valid timeout end ends', 'send sent receive receives deliver', 'buy purchase order checkout', 'edit change modify update', 'refund return money-back', 'register registration sign-up account', 'login log-in sign-in', 'photo image picture', 'phone mobile', 'choose select pick', 'price cost fee charge',
  'عميل مستخدم زبون مشتري', 'جلسه خمول نشاط خروج', 'يعرض تعرض يظهر تظهر عرض ظهور', 'حذف يحذف ازاله يزيل مسح', 'الغاء يلغي الغا لغي', 'رفع يرفع ارفاق يرفق', 'طول حرف احرف حروف خانات', 'صلاحيه تنتهي ينتهي انتهاء انتها مده', 'ارسال يرسل ترسل وصول يصل', 'شراء شرا طلب', 'تعديل يعدل تغيير يغير تحديث', 'استرجاع ارجاع استرداد', 'تسجيل حساب', 'صوره صور', 'جوال هاتف', 'رسوم سعر تكلفه قيمه',
].map((row) => row.split(' '));
const MEANS = new Map<string, string>(SAME_MEANING.flatMap((row) => row.flatMap((word) => [[word, row[0] ?? word] as const])));

/** Words that say nothing about what the line is about, on top of the ones every rule leaves out. */
const EMPTY = new Set(
  (
    'the a an of to in on at by for with and or is are be been was were it its this that these those their his her they as from into must should shall will would can could may might not no do does did has have had than then only also all any every each more most least less up out over within between system app application page screen site website platform able allow allows allowed permit permitted cannot per who which what where there here so maximum minimum max min limit limited exceed never always automatically required mandatory optional available possible service feature time number total before after when if once until unless about own them he she we you your our one use used using contain consist have exactly period longer later set stay keep kept get gets last take takes ' +
    'في من الي علي عن مع ان او ثم هذا هذه ذلك التي الذي كل اي هو هي كان يكون تكون يجب يمكن لازم يتم تتم تم لا ما لم لن الا اذا عند بعد قبل حتي بين خلال فقط اكثر اقل نظام تطبيق صفحه موقع شاشه منصه غير بحد حد اقصي ادني اعلي ايضا بشكل قد كما له لها به بها يسمح يقدر تقدر يحق مسموح ممنوع الزامي اجباري اختياري مطلوب دايما ابدا تلقاييا يدويا عدد يتجاوز يزيد يقل تتجاوز تزيد تقل بدون دون يستطيع نفس بما ليس يستغرق تستغرق كحد مره وقت يبدا تبدا هناك يحتوي تتكون يتكون'
  ).split(' '),
);

const PEOPLE = (line: Line): Set<string> => new Set(find(line, ROLES).map((hit) => roleKey(hit.text)));
/** One name for a role, whatever is written onto it. "User" and "customer" are the same person in most texts. */
function roleKey(text: string): string {
  if (!hasArabic(text)) {
    const one = text.replace(/ies$/, 'y').replace(/s$/, '');
    if (/^(?:user|customer|client|buyer|shopper)$/.test(one)) return 'user';
    if (/^admin/.test(one)) return 'admin';
    if (/^(?:guest|visitor)$/.test(one)) return 'guest';
    return one;
  }
  const one = text.replace(/^(?:و|ف)?(?:لل|بال|ال|ل|ب)?/, '').replace(/(?:ين|ون|ات|ي|ه)$/, '');
  if (/^(?:مستخدم|عميل|عملا|زبون|مشتر)/.test(one)) return 'user';
  if (/^(?:زاير|زوار|ضيف|ضيوف)/.test(one)) return 'guest';
  if (/^(?:مدير|مدرا)/.test(one)) return 'manager';
  return one;
}

interface About {
  line: Line;
  words: Word[];
  /** What it is about, without people, numbers and small words. */
  topic: Set<string>;
  people: Set<string>;
}
export function aboutOf(line: Line): About {
  const list = wordsOf(line);
  const roles = find(line, ROLES);
  const isRole = (word: Word): boolean => roles.some((hit) => word.start >= hit.start && word.end <= hit.end);
  const topic = new Set<string>();
  for (const word of list) {
    if (word.number !== null || isRole(word) || EMPTY.has(word.text) || EMPTY.has(word.stem) || unitOf(word) || word.stem.length < 2) continue;
    topic.add(MEANS.get(word.stem) ?? MEANS.get(word.text) ?? word.stem);
  }
  return { line, words: list, topic, people: PEOPLE(line) };
}

const minus = (a: ReadonlySet<string>, b: ReadonlySet<string>): string[] => [...a].filter((one) => !b.has(one));
const shared = (a: About, b: About, without: ReadonlySet<string> = new Set()): number => [...a.topic].filter((one) => b.topic.has(one) && !without.has(one)).length;
/** The same subject: one side says nothing that the other does not, so neither can be about something else. */
function sameSubject(a: About, b: About, least = 2, without: ReadonlySet<string> = new Set()): boolean {
  const left = minus(a.topic, b.topic).filter((one) => !without.has(one));
  const right = minus(b.topic, a.topic).filter((one) => !without.has(one));
  const both = shared(a, b, without);
  if (both < least) return false;
  return left.length === 0 || right.length === 0 || (both >= 3 && left.length === 1 && right.length === 1 && both / (both + 2) >= 0.6);
}
const samePeople = (a: About, b: About): boolean => a.people.size === 0 || b.people.size === 0 || [...a.people].some((one) => b.people.has(one));
const conditions = (one: About): string[] => find(one.line, CONDITION).map((hit) => hit.text);

/* ---------- Numbers with a unit ---------- */

const UNITS: Array<[RegExp, string, number]> = [
  [/^(?:seconds?|secs?|ثاني[هت]\p{L}*|ثواني?|ثوان)$/u, 'time', 1],
  [/^(?:minutes?|mins?|دقيق[هت]\p{L}*|دقايق)$/u, 'time', 60],
  [/^(?:hours?|hrs?|ساع[هت]\p{L}*|ساعات)$/u, 'time', 3600],
  [/^(?:days?|يوما?|ايام)$/u, 'time', 86_400],
  [/^(?:weeks?|اسبوعا?|اسابيع)$/u, 'time', 604_800],
  [/^(?:months?|شهرا?|اشهر|شهور)$/u, 'time', 2_592_000],
  [/^(?:years?|سنه|سنوات|سنين|عاما?|اعوام)$/u, 'time', 31_536_000],
  [/^(?:characters?|digits?|letters?|chars?|حرفا?|حروف|احرف|خان(?:ه|ات)|ارقام)$/u, 'length', 1],
  [/^(?:kb|kilobytes?|كيلوبايت)$/u, 'size', 1],
  [/^(?:mb|megabytes?|ميجا(?:بايت)?|ميغا(?:بايت)?)$/u, 'size', 1024],
  [/^(?:gb|gigabytes?|جيجا(?:بايت)?)$/u, 'size', 1_048_576],
  [/^(?:sar|riyals?|ريالا?|ريالات|usd|dollars?|درهما?)$/u, 'money', 1],
  [/^(?:percent|بالمي?ه|بالمايه|بالماي?ه)$/u, 'percent', 1],
  [/^(?:attempts?|tries|times|محاول(?:ه|ات)|مرات)$/u, 'attempts', 1],
];
const DUAL: Record<string, [string, number]> = { ثانيتين: ['time', 2], دقيقتين: ['time', 120], ساعتين: ['time', 7200], يومين: ['time', 172_800], اسبوعين: ['time', 1_209_600], شهرين: ['time', 5_184_000], سنتين: ['time', 63_072_000], محاولتين: ['attempts', 2], مرتين: ['attempts', 2], حرفين: ['length', 2] };
const unitOf = (word: Word): [string, number] | null => {
  const unit = UNITS.find(([pattern]) => pattern.test(word.text));
  return unit ? [unit[1], unit[2]] : null;
};

type Bound = 'least' | 'most' | 'exact';
interface Amount {
  unit: string;
  value: number;
  bound: Bound;
  hit: { start: number; end: number };
}
const LEAST = /(?:at least|minimum(?: of| is)?|no (?:less|fewer) than|not less than|more than|over|above|from|علي الاقل|بحد ادني|كحد ادني|(?:لا|ما) (?:ي|ت)قل عن|(?:ال)?حد (?:ال)?ادني|اكثر من|من)[^\d]{0,24}$/;
const MOST = /(?:at most|maximum(?: of| is)?|up to|no (?:more|longer) than|not (?:exceed|more than)|within|less than|under|below|to|علي الاكثر|بحد اقصي|كحد اقصي|(?:لا|ما) (?:ي|ت)(?:زيد|تجاوز)(?: عن| علي)?|(?:ال)?حد (?:ال)?(?:اقصي|اعلي)|حتي|خلال|اقل من|الي)[^\d]{0,24}$/;

function amounts(one: About): Amount[] {
  const out: Amount[] = [];
  one.words.forEach((word, i) => {
    const dual = DUAL[word.text.replace(/^(?:و|ب|ل)/, '')];
    const next = one.words[i + 1];
    let unit = dual?.[0];
    let value = dual?.[1] ?? word.number;
    let end = word.end;
    if (value === null) return;
    if (!unit) {
      const named = next ? unitOf(next) : null;
      if (word.text.endsWith('%') || one.line.norm[word.end] === '%') unit = 'percent';
      else if (named && next) {
        unit = named[0];
        value *= named[1];
        end = next.end;
      } else if (next && next.number === null && next.text.length > 2 && !EMPTY.has(next.stem)) {
        unit = `count:${MEANS.get(next.stem) ?? next.stem}`;
        end = next.end;
      } else unit = 'number';
    }
    const before = one.line.norm.slice(0, word.start);
    const after = one.line.norm.slice(end, end + 28);
    const most = MOST.exec(before)?.index ?? -1;
    const least = LEAST.exec(before)?.index ?? -1;
    const bound: Bound = /^\s*(?:or (?:more|longer)|at least|علي الاقل|كحد ادني|بحد ادني|فاكثر|او اكثر)/.test(after) ? 'least' : /^\s*(?:or (?:less|fewer)|at most|maximum|علي الاكثر|كحد اقصي|بحد اقصي|فاقل|او اقل)/.test(after) ? 'most' : most > least ? 'most' : least > most ? 'least' : 'exact';
    out.push({ unit, value, bound, hit: { start: word.start, end } });
  });
  return out;
}

const apart = (a: Amount, b: Amount): boolean => {
  if (a.bound === b.bound) return a.value !== b.value;
  const low = a.bound === 'least' ? a : b.bound === 'least' ? b : null;
  const high = a.bound === 'most' ? a : b.bound === 'most' ? b : null;
  if (low && high) return low.value > high.value;
  // "Within 5 days" and "after 3 days" can both hold; "in 7 days" and "at most 5 days" cannot.
  const exact = a.bound === 'exact' ? a : b;
  return low ? exact.value < low.value : high ? exact.value > high.value : false;
};

/* ---------- Allowed, forbidden, required, optional ---------- */

const FORBIDS = { en: "cannot|can ?n[o']t|must not|mustn't|may not|shall not|should not|(?:is|are) not (?:allowed|permitted|able)|(?:is|are) (?:forbidden|prohibited|prevented|blocked)|never|no \\p{L}+ (?:can|may)|does not (?:allow|accept|support|permit)|do not (?:allow|accept)|not (?:possible|available|accepted)", ar: 'لا (?:يمكن|يسمح|يجوز|يحق|يستطيع|يقدر|يقبل|تقبل|يتاح|يدعم)(?:ه|ون)?|ما (?:يقدر|تقدر|يصير|يمكن|يسمح|نسمح|يحق|نقبل|يقبل)(?:ون)?|ممنوع|(?:ي|ت)منع|يحظر|غير (?:مسموح|متاح|متاحه|ممكن)|لا (?:ي|ت)تم|ابدا' };
const ALLOWS = { en: '(?:can|may)(?! ?n[o\'t])|(?:is|are) (?:allowed|permitted|able) to|allows?|lets?|accepts?|supports?|(?:is|are) (?:possible|available|accepted)', ar: '(?<!لا |ما |غير )(?:يمكن|يسمح|يجوز|يحق|يستطيع|يقدر|تقدر|يقبل|تقبل|يتاح|متاح|متاحه|مسموح|يتيح|تتيح|نسمح|نقبل)(?:ه|ون)?' };
const REQUIRED = { en: "required|mandatory|obligatory|compulsory|must (?:be (?:entered|filled|provided|selected|given)|enter|provide|fill|add|select|have|register|create|log in|sign in|give|upload)|(?:has|have) to (?:enter|provide|register|log in|sign in|create)", ar: '(?<!غير )(?:الزامي|اجباري|مطلوب)(?:ه)?|(?:يجب|لازم|يلزم)(?: علي)?(?: \\p{L}+)?(?: ان)? (?:ي|ت)?(?:دخل|ادخال|تعبيه|عبي|كتب|كتابه|ارفاق|رفق|سجل|تسجيل|اختار|تحديد|حدد|انشا)' };
const OPTIONAL = { en: "optional(?:ly)?|not (?:required|mandatory|necessary)|(?:can|may) (?:be )?(?:left (?:empty|blank)|skip(?:ped)?|omit(?:ted)?|leave)|without (?:an? |the )?(?:registering|registration|account|logging in|signing in|entering|providing|creating)|does not (?:have|need) to", ar: 'اختياري(?:ه)?|غير (?:مطلوب|الزامي|اجباري|ملزم)(?:ه)?|(?:يمكن|ممكن|يجوز)(?: \\p{L}+)? (?:ترك|تجاوز|تخطي|تركه|تركها)|(?:بدون|دون|من غير) (?:ال)?(?:تسجيل|حساب|انشاء?|ادخال|الحاجه)|لا يلزم|لا يشترط|مو لازم|ليس (?:الزاميا|مطلوبا|شرطا)' };
const ONLY = { en: 'only|exclusively|nobody (?:but|except)|no one (?:but|except)|restricted to|limited to', ar: 'فقط|حصرا|حصريا|بس|يقتصر|تقتصر|لا (?:يمكن|يحق|يستطيع|يسمح|يجوز)(?= [^,.]* الا )' };

const OPPOSITES: Array<[string, string]> = [
  ['shown|shows?|displayed|displays?|visible|appears?', 'hidden|hides?|disappears?|not (?:shown|displayed|visible)|removed from'],
  ['enabled|active', 'disabled|inactive|greyed out'],
  ['accepts?|accepted|approved', 'rejects?|rejected|refused|refuses?|declined'],
  ['automatic(?:ally)?', 'manual(?:ly)?'],
  ['ascending', 'descending'],
  ['newest(?: first)?|latest first|most recent first', 'oldest(?: first)?'],
  ['lowest(?: price)?(?: first)?|cheapest', 'highest(?: price)?(?: first)?|most expensive'],
  ['keeps?|kept|saved|stored|retained|remains?', 'deleted|cleared|removed|emptied|discarded|erased|lost'],
  ['opens?|opened|unlocked', 'closed|closes|locked'],
  ['on by default|turned on|switched on|checked by default', 'off by default|turned off|switched off|unchecked by default'],
  ['free|free of charge|no charge', 'paid|charged|costs?'],
  ['by (?:sms|text message)', 'by e-?mail'],
  ['includes?|included|including|inclusive', 'excludes?|excluded|excluding|exclusive|not included'],
  ['(?:ي|ت)ظهر|(?:ي|ت)عرض|ظاهر(?:ه)?', '(?:ي|ت)ختفي|(?:ي|ت)خفي|مخفي(?:ه)?|لا (?:ي|ت)ظهر|ما (?:ي|ت)ظهر|لا (?:ي|ت)عرض'],
  ['مفعل(?:ه)?|(?:ي|ت)تفعل|نشط(?:ه)?', 'معطل(?:ه)?|غير مفعل(?:ه)?|(?:ي|ت)تعطل|موقف(?:ه)?'],
  ['(?:ي|ت)قبل|مقبول(?:ه)?', '(?:ي|ت)رفض|مرفوض(?:ه)?|لا (?:ي|ت)قبل'],
  ['تلقاييا|اليا|تلقايي', 'يدويا|يدوي|بعد موافقه'],
  ['تصاعديا?', 'تنازليا?'],
  ['(?:من )?الاحدث|الاجدد', '(?:من )?الاقدم'],
  ['(?:من )?الاقل|الارخص', '(?:من )?الاعلي|الاغلي'],
  ['(?:ي|ت)حفظ|(?:ي|ت)بقي|(?:ي|ت)حتفظ|محفوظ(?:ه)?|تبقي', '(?:ي|ت)حذف|(?:ي|ت)مسح|(?:ي|ت)زول|(?:ي|ت)فرغ|(?:ي|ت)فقد'],
  ['(?:ي|ت)فتح|مفتوح(?:ه)?', '(?:ي|ت)غلق|(?:ي|ت)قفل|مغلق(?:ه)?|مقفل(?:ه)?'],
  ['مجاني(?:ه)?|مجانا|بدون رسوم|ببلاش', 'برسوم|مدفوع(?:ه)?|رسوم(?:ه|ها)?|بمقابل'],
  ['شامل(?:ه)?|(?:ي|ت)شمل', 'غير شامل(?:ه)?|لا (?:ي|ت)شمل|بدون احتساب'],
];

const RULE_WORDS = new Set<string>();
for (const pair of [FORBIDS, ALLOWS, REQUIRED, OPTIONAL, ONLY]) for (const source of [pair.en, pair.ar]) for (const word of source.match(/\p{L}{3,}/gu) ?? []) RULE_WORDS.add(word);
for (const word of ['log', 'login', 'sign', 'account', 'register', 'registration', 'create', 'enter', 'تسجيل', 'سجل', 'حساب', 'ادخال', 'ترك', 'تعبيه']) RULE_WORDS.add(word);

const said = (one: About, hit: { start: number; end: number }): { line: string; words: string } => ({ line: one.line.id, words: quote(one.line, hit.start, hit.end) });

/** From the first word of the rule to the end of the thing it speaks about, so that both sides can be read by themselves. */
function clause(one: About, hit: Hit): { start: number; end: number } {
  const rest = /[.;,]/.exec(one.line.norm.slice(hit.end));
  return { start: hit.start, end: rest ? hit.end + rest.index : one.line.norm.trimEnd().length };
}

export function judgePair(a: About, b: About): Finding | null {
  if (a.line.arabic !== b.line.arabic) return null;
  const clash = (rule: RuleId, x: { start: number; end: number }, y: { start: number; end: number }): Finding => ({ rule, kind: RULE_KIND[rule], quotes: [said(a, x), said(b, y)] });
  const first = (one: About, pair: { en: string; ar: string }): Hit | undefined => find(one.line, pair)[0];

  // Only one role, and still another one.
  for (const [x, y, turned] of [[a, b, false], [b, a, true]] as const) {
    const only = first(x, ONLY);
    if (!only || x.people.size === 0 || y.people.size === 0 || [...y.people].some((one) => x.people.has(one)) || first(y, FORBIDS) || first(y, ONLY)) continue;
    // "Only on weekdays" limits the day, not the person: the word has to stand beside the role.
    const near = find(x.line, ROLES).some((role) => Math.abs(role.start - only.end) <= 12 || Math.abs(only.start - role.end) <= 12 || (only.start < role.start && /^(?:لا|nobody|no one)/.test(only.text)));
    if (near && sameSubject(x, y, 1, RULE_WORDS)) {
      const here = clause(x, { ...only, start: Math.min(only.start, find(x.line, ROLES)[0]?.start ?? only.start) });
      const there = { start: find(y.line, ROLES)[0]?.start ?? 0, end: y.line.norm.trimEnd().length };
      return turned ? clash('only-one-role', there, here) : clash('only-one-role', here, there);
    }
  }
  if (!samePeople(a, b)) return null;

  // Required, and optional.
  for (const [x, y, turned] of [[a, b, false], [b, a, true]] as const) {
    const must = first(x, REQUIRED);
    const free = first(y, OPTIONAL);
    if (!must || !free || first(x, OPTIONAL)) continue;
    if (sameSubject(x, y, 1, RULE_WORDS)) return turned ? clash('required-and-optional', free, must) : clash('required-and-optional', must, free);
  }

  const when = [conditions(a), conditions(b)] as const;
  const sameWhen = when[0].length === 0 || when[1].length === 0 || when[0].some((one) => when[1].includes(one));

  // Allowed, and forbidden.
  for (const [x, y, turned] of [[a, b, false], [b, a, true]] as const) {
    const no = first(x, FORBIDS);
    const yes = first(y, ALLOWS);
    if (!no || !yes || first(y, FORBIDS)) continue;
    // A rule and its exception fit together: "can be cancelled" and "cannot be cancelled after it was shipped".
    const exception = conditions(x).length > 0 && !(conditions(y).length > 0 && minus(x.topic, y.topic).length === 0);
    if (!exception && sameWhen && sameSubject(x, y, 1, RULE_WORDS)) return turned ? clash('allowed-and-forbidden', clause(y, yes), clause(x, no)) : clash('allowed-and-forbidden', clause(x, no), clause(y, yes));
  }

  // Opposite results of the same event.
  for (const [left, right] of OPPOSITES) {
    const one = words(left, a.line.arabic);
    const two = words(right, a.line.arabic);
    const at = (line: Line, pattern: RegExp): Hit | undefined => [...line.norm.matchAll(pattern)].map((m) => ({ start: m.index, end: m.index + m[0].length, text: m[0], groups: [] }))[0];
    for (const [x, y] of [[one, two], [two, one]] as const) {
      const here = at(a.line, x);
      const there = at(b.line, y);
      if (!here || !there || at(a.line, y) || at(b.line, x)) continue;
      const own = new Set([...a.words, ...b.words].filter((word) => (word.start >= here.start && word.end <= here.end && a.words.includes(word)) || (word.start >= there.start && word.end <= there.end && b.words.includes(word))).map((word) => MEANS.get(word.stem) ?? MEANS.get(word.text) ?? word.stem));
      if (sameWhen && sameSubject(a, b, 1, own) && (shared(a, b, own) >= 2 || Math.min(a.topic.size, b.topic.size) <= 2)) return clash('opposite-results', here, there);
    }
  }

  // Other values for the same thing.
  const right = amounts(b);
  for (const x of amounts(a)) {
    for (const y of right) {
      if (x.unit !== y.unit || x.unit === 'number' || !apart(x, y)) continue;
      // Both lines may hold several numbers; one pair that agrees says that they are about the same rule with another part.
      if (right.some((one) => one.unit === x.unit && one.value === x.value)) continue;
      if (sameSubject(a, b, Math.min(2, Math.max(1, Math.min(a.topic.size, b.topic.size))))) return clash('different-values', x.hit, y.hit);
    }
  }
  return null;
}

/** A minimum above the maximum in one and the same line. */
export function judgeBounds(one: About): Finding | null {
  const list = amounts(one);
  const between = /(?:between|بين) \d/.test(one.line.norm);
  for (const low of list) {
    for (const high of list) {
      if (low === high || (low.unit !== high.unit && low.unit !== 'number')) continue;
      const wrong = between ? low.hit.start < high.hit.start && low.value > high.value : low.bound === 'least' && high.bound === 'most' && low.value > high.value;
      if (wrong) return { rule: 'minimum-above-maximum', kind: 'conflict', quotes: [said(one, low.hit), said(one, high.hit)] };
    }
  }
  return null;
}
