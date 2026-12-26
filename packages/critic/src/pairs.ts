import { hasArabic, normalize } from '@qa/language';
import { CONDITION, ROLES } from './lexicon';
import { RULE_KIND, type Finding, type RuleId } from './model';
import { find } from './single';
import { canon, quote, words, wordsOf, type Hit, type Line, type Word } from './text';

/**
 * The rules that hold two lines against each other. They speak only when both lines are about the same thing in
 * the same words, because a wrong "these two disagree" costs more trust than a missed one.
 */

/** Words that mean the same in a requirement. The first one of each row stands for all of them. */
const SAME_MEANING = [
  'customer user client buyer shopper guest-user', 'session inactivity inactive idle logout logged signed', 'show display appear see view visible', 'delete remove erase', 'cancel cancellation cancelled canceled', 'upload attach add',
  'length long character', 'expire expiry expires expiration validity valid timeout end ends', 'send sent receive receives deliver', 'buy purchase order checkout', 'edit change modify update', 'refund return money-back', 'register registration sign-up account', 'login log-in sign-in', 'photo image picture', 'phone mobile', 'choose select pick', 'price cost fee charge',
  'عميل مستخدم زبون مشتري', 'جلسه خمول نشاط خروج', 'يعرض تعرض يظهر تظهر عرض ظهور', 'حذف يحذف ازاله يزيل مسح', 'الغاء يلغي الغا لغي', 'رفع يرفع ارفاق يرفق', 'طول حرف احرف حروف خانات', 'صلاحيه تنتهي ينتهي انتهاء انتها مده', 'ارسال يرسل ترسل وصول يصل', 'شراء شرا طلب', 'تعديل يعدل تغيير يغير تحديث', 'استرجاع ارجاع استرداد', 'تسجيل حساب', 'صوره صور', 'جوال هاتف', 'رسوم سعر تكلفه قيمه',
].map((row) => row.split(' '));
const MEANS = new Map<string, string>(SAME_MEANING.flatMap((row) => row.map((word) => [canon(normalize(word)), canon(normalize(row[0] ?? word))] as const)));

/** Words that say nothing about what the line is about, on top of the ones every rule leaves out. */
const EMPTY = new Set(
  (
    'the a an of to in on at by for with and or is are be been was were it its this that these those their his her they as from into must should shall will would can could may might not no do does did has have had than then only also all any every each more most least less up out over within between system app application page screen site website platform able allow allows allowed permit permitted cannot per who which what where there here so maximum minimum max min limit limited exceed never always automatically required mandatory optional available possible service feature time number total before after when if once until unless about own them he she we you your our one use used using contain consist have exactly period longer later set stay keep kept get gets last take takes first field place placed form through am pm oclock working business day alone just again back first ' +
    'في من الي علي عن مع ان او ثم هذا هذه ذلك التي الذي كل اي هو هي كان يكون تكون يجب يمكن لازم يتم تتم تم لا ما لم لن الا اذا عند بعد قبل حتي بين خلال فقط اكثر اقل نظام تطبيق صفحه موقع شاشه منصه غير بحد حد اقصي ادني اعلي ايضا بشكل قد كما له لها به بها يسمح يقدر تقدر يحق مسموح ممنوع الزامي اجباري اختياري مطلوب دايما ابدا تلقاييا يدويا عدد يتجاوز يزيد يقل تتجاوز تزيد تقل بدون دون يستطيع نفس بما ليس يستغرق تستغرق كحد مره وقت يبدا تبدا هناك يحتوي تتكون يتكون حقل نموذج رقم من شهر ميلادي هجري لو لما فيه اليه منه عليه عليها فيها منها حاله صباحا مسا ظهرا عصرا ليلا عمل كامل واحد متي عندما وحده واحده جميع كافه جميعها'
  ).split(' '),
);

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

/**
 * One statement: a part of a line that can be true or false by itself. "The contact is mandatory; while it is empty,
 * Submit is disabled" holds two, and the second must not hide that the first disagrees with another line.
 */
interface About {
  line: Line;
  start: number;
  end: number;
  words: Word[];
  /** What it is about, without people, numbers and small words. */
  topic: Set<string>;
  people: Set<string>;
  /** What the part in front of it says must have happened: "If the payment fails, ...". */
  given: Set<string> | null;
  givenFails: boolean;
}

const BARE = /^[وف]?(?:[بلك]?ال|لل|[بلك])?/;
const isEmpty = (word: Word): boolean => EMPTY.has(word.text) || EMPTY.has(word.stem) || (hasArabic(word.text) && [word.text.replace(BARE, ''), word.text.replace(/^[وفبلك]/, '')].some((bare) => bare.length > 1 && EMPTY.has(bare)));
const canonOf = (word: Word): string => (word.stem.startsWith('"') ? word.stem : (MEANS.get(canon(word.text)) ?? canon(word.text)));

/** "The branch manager": the word right in front of a person belongs to the title. "Can a manager" and "each customer" do not. */
const isTitle = (list: readonly Word[], i: number, isRole: (word: Word | undefined) => boolean): boolean => isRole(list[i + 1]) && /^(?:the|a|an|only)$/.test(list[i - 1]?.text ?? '');
/** "From the Payments screen" says where it is done, not what. */
const isPlace = (line: Line, word: Word): boolean => (/(?:^| )from (?:the )?$/.test(line.norm.slice(0, word.start)) && /^ (?:page|screen|tab|menu|list)/.test(line.norm.slice(word.end))) || /(?:^| )(?:من|في) (?:صفحه|شاشه|قايمه|تبويب) $/.test(line.norm.slice(0, word.start));

function part(line: Line, all: readonly Word[], start: number, end: number): Pick<About, 'words' | 'topic'> {
  const list = all.filter((word) => word.start >= start && word.end <= end);
  const roles = find(line, ROLES);
  const isRole = (word: Word | undefined): boolean => word !== undefined && roles.some((hit) => word.start >= hit.start && word.end <= hit.end);
  const topic = new Set<string>();
  list.forEach((word, i) => {
    // In Arabic the word after a person often belongs to the title: "مدير الفرع".
    if (word.number !== null || isRole(word) || (line.arabic && isRole(list[i - 1]) && !/^[وف]?(?:[بلك]?ال|لل)/.test(list[i - 1]?.text ?? '') && word.text.startsWith('ال')) || (!line.arabic && isTitle(list, i, isRole)) || isPlace(line, word) || isEmpty(word) || unitOf(word) || word.stem.length < 2) return;
    topic.add(canonOf(word));
  });
  return { words: list, topic };
}

const OPENS = { en: /^\s*(?:if|when|whenever|once|after|before|unless|while|until|for|in case)\b/, ar: /^\s*(?:و|ف)?(?:اذا|عند|لما|لو|في حال|بعد|قبل|حال|ان|متي|عندما|كلما|طالما)(?=\s)/ };

export function statementsOf(line: Line): About[] {
  const all = wordsOf(line);
  const people = new Set(find(line, ROLES).map((hit) => roleKey(hit.text)));
  const out: About[] = [];
  for (const sentence of spans(line.norm, 0, line.norm.length, /;|\.(?=\s|$)|:(?=\s)/g)) {
    let given: About['given'] = null;
    let givenFails = false;
    for (const piece of spans(line.norm, sentence.start, sentence.end, /,(?!\d)/g)) {
      const own = part(line, all, piece.start, piece.end);
      const text = line.norm.slice(piece.start, piece.end);
      if ((line.arabic ? OPENS.ar : OPENS.en).test(text) && piece.end < sentence.end) {
        given = new Set([...(given ?? []), ...own.topic]);
        givenFails ||= FAILS.test(text);
        continue;
      }
      const last = out.at(-1);
      // "a start date, an end date and a type": a piece that says little is the rest of the one before it.
      if (own.topic.size < 1 && last && last.start >= sentence.start) {
        last.end = piece.end;
        last.words.push(...own.words);
        continue;
      }
      out.push({ line, start: piece.start, end: piece.end, ...own, people, given, givenFails });
    }
  }
  // "If the client cancels before shipping the amount is returned" without a comma still opens with a condition; it stays in the topic.
  return out;
}
const FAILS = /fail|lost|drop|wrong|invalid|reject|declin|cancel|expire|\bnot\b|فشل|(?:ي|ت)نقطع|رفض|غلط|خطا|لم |ما |لا |الغ|لغ|انته/;

function spans(text: string, from: number, to: number, cut: RegExp): Array<{ start: number; end: number }> {
  const out: Array<{ start: number; end: number }> = [];
  let start = from;
  for (const match of text.slice(from, to).matchAll(cut)) {
    out.push({ start, end: from + match.index });
    start = from + match.index + match[0].length;
  }
  out.push({ start, end: to });
  return out.filter((one) => text.slice(one.start, one.end).trim() !== '');
}

/** The rule words inside this statement only. */
const within = (one: About, pair: { en: string; ar: string }): Hit[] => find(one.line, pair).filter((hit) => hit.start >= one.start && hit.end <= one.end);

/** In Arabic a small word may be written onto the next one ("لحجز"), and only the other line shows where the word begins. */
const has = (set: ReadonlySet<string>, word: string): boolean => set.has(word) || (/^[بلكوف]\p{L}{2}/u.test(word) && set.has(word.slice(1))) || (/^[\u0600-\u06FF]{2}/.test(word) && ['ب', 'ل', 'ك', 'و', 'ف'].some((letter) => set.has(letter + word)));
const minus = (a: ReadonlySet<string>, b: ReadonlySet<string>): string[] => [...a].filter((one) => !has(b, one));
const shared = (a: About, b: About, without: ReadonlySet<string> = new Set()): number => [...a.topic].filter((one) => has(b.topic, one) && !has(without, one)).length;

/** "Clothing within 14 days" and "electronics within 7 days": another word in the same place names another thing. */
function swapped(a: About, b: About, x: string, y: string): boolean {
  const around = (one: About, word: string): [string, string] => {
    const list = one.words.filter((each) => each.number === null && !unitOf(each));
    const at = list.findIndex((each) => canonOf(each) === word);
    const name = (each: Word | undefined): string => (each ? canonOf(each) : '');
    return [name(list[at - 1]), name(list[at + 1])];
  };
  const [beforeX, afterX] = around(a, x);
  const [beforeY, afterY] = around(b, y);
  return beforeX === beforeY || afterX === afterY;
}

/** The same subject: one side says nothing that the other does not, so neither can be about something else. */
function sameSubject(a: About, b: About, least = 2, without: ReadonlySet<string> = new Set()): boolean {
  if (!sameGiven(a, b)) return false;
  // What the other line puts into its condition is said there too.
  const left = minus(a.topic, b.topic).filter((one) => !has(without, one) && !(!a.given && b.given && has(b.given, one)));
  const right = minus(b.topic, a.topic).filter((one) => !has(without, one) && !(!b.given && a.given && has(a.given, one)));
  const both = shared(a, b, without);
  if (both < least) return false;
  if (left.length === 0 || right.length === 0) return true;
  if (both < 2 || left.length > 2 || right.length > 2 || Math.min(left.length, right.length) > 1 || both < left.length + right.length) return false;
  return !left.some((x) => right.some((y) => swapped(a, b, x, y)));
}
function sameGiven(a: About, b: About): boolean {
  if (!a.given && !b.given) return true;
  if (!a.given || !b.given) {
    // The condition of one side may stand inside the sentence of the other.
    const [open, other] = a.given ? [a.given, b] : [b.given ?? new Set<string>(), a];
    return open.size > 0 && minus(open, other.topic).length === 0;
  }
  const theirs = b.given;
  const both = [...a.given].filter((one) => has(theirs, one)).length;
  return a.givenFails === b.givenFails && both >= 1 && both / Math.max(1, Math.min(a.given.size, b.given.size)) > 0.5;
}
/** Who it is about: the first person each statement names. The others are only spoken of ("the landlord's number"). */
function samePeople(a: About, b: About): boolean {
  const [x, y] = [within(a, ROLES)[0], within(b, ROLES)[0]];
  if (x && y) return roleKey(x.text) === roleKey(y.text);
  return a.people.size === 0 || b.people.size === 0 || [...a.people].some((one) => b.people.has(one));
}
/** "Cannot be borrowed, except by lecturers": the line itself says that there are cases in which it does not hold. */
const EXCEPT = /(?<!\p{L})(?:except|excluding|unless|apart from|other than|ما عدا|عدا|باستثنا|الا|سوي)(?!\p{L})/u;
const conditions = (one: About): string[] => within(one, CONDITION).map((hit) => hit.text);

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
  const unit = UNITS.find(([pattern]) => pattern.test(word.text) || (hasArabic(word.text) && pattern.test(word.text.replace(BARE, ''))));
  return unit ? [unit[1], unit[2]] : null;
};

/** A time on the clock and a day of the month are values too. */
const CLOCK = /(?<!\p{L})(?:(?:at |by )?(\d{1,2})(?::(\d\d))? ?(am|pm|a\.m\.|p\.m\.)|(?:ال)?ساعه (\d{1,2})(?::(\d\d))?(?: (صباح|مسا|ظهر|عصر|ليل|ص|م)\p{L}*)?|(\d{1,2}):(\d\d)(?!\d))/gu;
const ORDINALS = [['first', 'الاول'], ['second', 'الثاني'], ['third', 'الثالث'], ['fourth', 'الرابع'], ['fifth', 'الخامس'], ['sixth', 'السادس'], ['seventh', 'السابع'], ['eighth', 'الثامن'], ['ninth', 'التاسع'], ['tenth', 'العاشر']];
const MONTH_DAY = new RegExp(String.raw`(?<!\p{L})(?:on (?:the |day )?(\d{1,2})(?:st|nd|rd|th)(?! \p{L}*(?:floor|time))|(?:on )?the (${ORDINALS.map((row) => row[0]).join('|')}) day|(?:ال)?يوم (${ORDINALS.map((row) => row[1]).join('|')}|\d{1,2})(?= من| في|[\s.]*$))`, 'gu');

type Bound = 'least' | 'most' | 'exact';
interface Amount {
  unit: string;
  value: number;
  bound: Bound;
  hit: { start: number; end: number };
}
const LEAST = /(?:at least|minimum|no (?:less|fewer) than|not less than|more than|over|above|from|علي الاقل|بحد ادني|كحد ادني|(?:لا|ما) (?:ي|ت)قل عن|(?:ال)?حد (?:ال)?ادني|اكثر من|من)[^\d]{0,60}$/;
const MOST = /(?:at most|maximum|(?:for|in|during) the first|up to|no (?:more|longer) than|not (?:exceed|more than)|within|less than|under|below|to|علي الاكثر|بحد اقصي|كحد اقصي|(?:لا|ما) (?:ي|ت)(?:زيد|تجاوز)(?: عن| علي)?|(?:ال)?حد (?:ال)?(?:اقصي|اعلي)|حتي|خلال|اقل من|الي)[^\d]{0,60}$/;

function amounts(one: About): Amount[] {
  const out: Amount[] = [];
  const own = one.line.norm.slice(one.start, one.end);
  const put = (unit: string, value: number, m: RegExpMatchArray): void => void out.push({ unit, value, bound: 'exact', hit: { start: one.start + (m.index ?? 0), end: one.start + (m.index ?? 0) + m[0].length } });
  for (const m of own.matchAll(CLOCK)) {
    if (m[7] !== undefined) {
      put('clock', Number(m[7]) * 60 + Number(m[8]), m);
      continue;
    }
    const hour = Number(m[1] ?? m[4] ?? 0) % 12;
    const half = (m[3] ?? m[6] ?? '').replace(/\./g, '');
    put('clock', (hour + (/^(?:pm|م)/.test(half) && !/^صباح/.test(half) || /^(?:ظهر|عصر|ليل)/.test(half) ? 12 : 0)) * 60 + Number(m[2] ?? m[5] ?? 0), m);
  }
  for (const m of own.matchAll(MONTH_DAY)) {
    const day = m[1] ?? m[2] ?? m[3] ?? '';
    put('day of the month', /^\d/.test(day) ? Number(day) : ORDINALS.findIndex((row) => row.includes(day)) + 1, m);
  }
  const used = out.map(({ hit }) => hit);
  one.words.forEach((word, i) => {
    const dual = DUAL[word.text.replace(/^(?:و|ب|ل)/, '')];
    const next = one.words[i + 1];
    let unit = dual?.[0];
    let value = dual?.[1] ?? word.number;
    let end = word.end;
    if (value === null || used.some((hit) => word.start >= hit.start && word.end <= hit.end)) return;
    if (!unit) {
      const named = next ? unitOf(next) : null;
      if (word.text.endsWith('%') || one.line.norm[word.end] === '%') unit = 'percent';
      else if (named && next) {
        unit = named[0];
        value *= named[1];
        end = next.end;
      } else if (next && next.number === null && next.text.length > 2 && !EMPTY.has(next.stem)) {
        unit = `count:${canonOf(next)}`;
        end = next.end;
      } else unit = 'number';
    }
    const before = one.line.norm.slice(one.start, word.start);
    const after = one.line.norm.slice(end, end + 28);
    // "2 minutes before it ends" is a distance, not how long it lasts.
    if (/^\s*(?:before|قبل)/.test(after) || (/^ب/.test(word.text) && /قبل/.test(before))) unit += ' before';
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
const REQUIRED = { en: "required|mandatory|obligatory|compulsory|must (?:be (?:entered|filled|provided|selected|given)|carry|contain|state|enter|provide|fill|add|select|have|register|create|log in|sign in|give|upload|include|attach|choose)|(?:has|have) to (?:enter|provide|register|log in|sign in|create)", ar: '(?<!غير )(?:الزامي|اجباري|مطلوب)(?:ه)?|(?:يجب|لازم|يلزم)(?: علي)?(?: \\p{L}+)?(?: ان)? (?:ي|ت)?(?:دخل|ادخال|تعبيه|عبي|كتب|كتابه|ارفاق|رفق|سجل|تسجيل|اختار|تحديد|حدد|انشا)' };
const OPTIONAL = { en: "optional(?:ly)?|not (?:required|mandatory|necessary)|(?:can|may) leave (?:\\p{L}+ ){1,6}(?:empty|blank)|(?:can|may) (?:be )?(?:left (?:empty|blank)|skip(?:ped)?|omit(?:ted)?|leave)|without (?:an? |the )?(?:registering|registration|account|logging in|signing in|entering|providing|creating)|does not (?:have|need) to", ar: 'اختياري(?:ه)?|غير (?:مطلوب|الزامي|اجباري|ملزم)(?:ه)?|(?:يمكن|ممكن|يجوز)(?: \\p{L}+)? (?:ترك|تجاوز|تخطي|تركه|تركها)|(?:بدون|دون|من غير) (?:ال)?(?:تسجيل|حساب|انشاء?|ادخال|الحاجه)|لا يلزم|لا يشترط|مو لازم|ليس (?:الزاميا|مطلوبا|شرطا)' };
const ONLY = { en: 'only|alone|exclusively|no one other than|nobody (?:but|except)|no one (?:but|except)|restricted to|limited to', ar: 'فقط|وحد(?:ه|ها|هم)|لوحده|حصرا|حصريا|بس|يقتصر|تقتصر|لا (?:يمكن|يحق|يستطيع|يسمح|يجوز)(?= [^,.]* الا )' };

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
for (const pair of [FORBIDS, ALLOWS, REQUIRED, OPTIONAL, ONLY]) for (const source of [pair.en, pair.ar]) for (const word of source.match(/\p{L}{3,}/gu) ?? []) RULE_WORDS.add(canon(word));
for (const word of ['log', 'login', 'sign', 'account', 'register', 'registration', 'create', 'enter', 'تسجيل', 'سجل', 'حساب', 'ادخال', 'ترك', 'تعبيه']) RULE_WORDS.add(MEANS.get(canon(word)) ?? canon(word)).add(canon(word));

const said = (one: About, hit: { start: number; end: number }): { line: string; words: string } => ({ line: one.line.id, words: quote(one.line, hit.start, hit.end) });

/** From the first word of the rule to the end of the thing it speaks about, so that both sides can be read by themselves. */
function clause(one: About, hit: Hit): { start: number; end: number } {
  return { start: hit.start, end: one.line.norm.slice(0, one.end).trimEnd().length };
}

/** Only the piece around the hit: what follows "and" is another result. */
function around(one: About, hit: { start: number; end: number }): About {
  const cuts = [...one.line.norm.slice(one.start, one.end).matchAll(one.line.arabic ? / (?=(?:و|ثم )(?:ي|ت|لا |ما )\p{L}{2,})/gu : / and | then /g)].map((m) => ({ start: one.start + m.index, end: one.start + m.index + m[0].length }));
  const start = cuts.filter((cut) => cut.end <= hit.start).at(-1)?.end ?? one.start;
  const end = cuts.find((cut) => cut.start >= hit.end)?.start ?? one.end;
  return { ...one, start, end, ...part(one.line, one.words, start, end) };
}

export function judgePair(a: About, b: About): Finding | null {
  if (a.line.arabic !== b.line.arabic) return null;
  const clash = (rule: RuleId, x: { start: number; end: number }, y: { start: number; end: number }): Finding => ({ rule, kind: RULE_KIND[rule], quotes: [said(a, x), said(b, y)] });
  const first = (one: About, pair: { en: string; ar: string }): Hit | undefined => within(one, pair)[0];

  // Only one role, and still another one.
  for (const [x, y, turned] of [[a, b, false], [b, a, true]] as const) {
    const only = first(x, ONLY);
    const mine = within(x, ROLES);
    const theirs = within(y, ROLES)[0];
    if (!only || mine.length === 0 || !theirs || first(y, FORBIDS) || first(y, ONLY)) continue;
    // "Only on weekdays" limits the day, not the person: the word has to stand beside the role.
    const role = mine.find((one) => (one.start >= only.end && one.start - only.end <= 14) || (only.start >= one.end && only.start - one.end <= 14) || (one.start > only.start && /^(?:لا|nobody|no one)/.test(only.text)));
    if (!role || y.people.has(roleKey(role.text))) continue;
    const [mineOf, theirsOf] = [amounts(x), amounts(y)];
    // "Above 500 only the manager" leaves the smaller ones to somebody else.
    if (mineOf.length > 0 && theirsOf.length > 0 && !mineOf.some((one) => theirsOf.some((two) => one.unit === two.unit && one.value === two.value))) continue;
    if (sameSubject(x, y, 1, RULE_WORDS) || (sameGiven(x, y) && shared(x, y, RULE_WORDS) >= 2 && minus(x.topic, y.topic).filter((one) => !has(RULE_WORDS, one)).length <= 1)) {
      const here = { start: Math.min(only.start, role.start), end: Math.max(only.end, role.end) };
      const there = { start: theirs.start, end: y.line.norm.slice(0, y.end).trimEnd().length };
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

  // "Above 200" and "200 or less" are two cases, and each may have a result of its own.
  const cases = [amounts(a), amounts(b)] as const;
  if (cases[0].length > 0 && cases[1].length > 0 && !cases[0].some((x) => cases[1].some((y) => x.unit === y.unit && x.value === y.value && x.bound === y.bound))) return otherValues(a, b, cases[0], cases[1]);

  const when = [conditions(a), conditions(b)] as const;
  const sameWhen = when[0].length === 0 || when[1].length === 0 || when[0].some((one) => when[1].includes(one));

  // Allowed, and forbidden.
  for (const [x, y, turned] of [[a, b, false], [b, a, true]] as const) {
    const no = first(x, FORBIDS);
    const yes = first(y, ALLOWS);
    if (!no || !yes || first(y, FORBIDS)) continue;
    // A rule and its exception fit together: "can be cancelled" and "cannot be cancelled after it was shipped".
    const exception = EXCEPT.test(x.line.norm) || EXCEPT.test(y.line.norm) || conditions(x).length > 0 && !(conditions(y).length > 0 && minus(x.topic, y.topic).length === 0);
    if (!exception && sameWhen && sameSubject(x, y, 1, RULE_WORDS)) return turned ? clash('allowed-and-forbidden', clause(y, yes), clause(x, no)) : clash('allowed-and-forbidden', clause(x, no), clause(y, yes));
  }

  // Opposite results of the same event.
  for (const [left, right] of OPPOSITES) {
    const one = words(left, a.line.arabic);
    const two = words(right, a.line.arabic);
    const at = (one: About, pattern: RegExp): Hit | undefined => [...one.line.norm.matchAll(pattern)].map((m) => ({ start: m.index, end: m.index + m[0].length, text: m[0], groups: [] })).find((hit) => hit.start >= one.start && hit.end <= one.end);
    for (const [x, y] of [[one, two], [two, one]] as const) {
      const here = at(a, x);
      const there = at(b, y);
      if (!here || !there || at(a, y) || at(b, x)) continue;
      const own = new Set([...a.words, ...b.words].filter((word) => (word.start >= here.start && word.end <= here.end && a.words.includes(word)) || (word.start >= there.start && word.end <= there.end && b.words.includes(word))).map(canonOf));
      const near = [around(a, here), around(b, there)] as const;
      if (sameWhen && sameSubject(near[0], near[1], 1, own) && (shared(near[0], near[1], own) >= 2 || Math.min(minus(near[0].topic, own).length, minus(near[1].topic, own).length) <= 1)) return clash('opposite-results', here, there);
    }
  }

  // The same verb, once with "not".
  for (const [x, y] of [[a, b], [b, a]] as const) {
    for (const no of [...x.line.norm.slice(x.start, x.end).matchAll(/(?<!\p{L})(?:(?:does|do|is|are|will|must|should) not(?: be)?|no \p{L}+ (?:is|are|will be)|(?:و|ف)?(?:لا|ما|لن))\s+(\p{L}{3,})/gu)]) {
      const verb = canon(no[1] ?? '');
      const other = y.words.find((word) => canon(word.text) === verb);
      if (!other || verb.length < 2 || /(?<!\p{L})(?:not|لا|ما|لن|لم|غير)\s+(?:be )?$/u.test(y.line.norm.slice(0, other.start)) || EMPTY.has(no[1] ?? '')) continue;
      const from = x.start + no.index;
      if (sameWhen && sameSubject(around(x, { start: from, end: from + no[0].length }), y, 2)) {
        const neg = said(x, { start: from, end: from + no[0].length });
        const pos = said(y, other);
        return { rule: 'opposite-results', kind: 'conflict', quotes: x === a ? [neg, pos] : [pos, neg] };
      }
    }
  }

  return otherValues(a, b, cases[0], cases[1]);
}

/** Other values for the same thing. */
function otherValues(a: About, b: About, left: readonly Amount[], right: readonly Amount[]): Finding | null {
  for (const x of left) {
    for (const y of right) {
      if (x.unit !== y.unit || x.unit === 'number' || !apart(x, y)) continue;
      // Both lines may hold several numbers; one pair that agrees says that they are about the same rule with another part.
      if (right.some((one) => one.unit === x.unit && one.value === x.value)) continue;
      if (sameSubject(a, b, Math.min(2, Math.max(1, Math.min(a.topic.size, b.topic.size))))) return { rule: 'different-values', kind: 'conflict', quotes: [said(a, x.hit), said(b, y.hit)] };
    }
  }
  return null;
}

/** A minimum above the maximum in one and the same line. */
export function judgeBounds(one: About): Finding | null {
  const list = amounts(one);
  const between = /(?:between|بين) \d/.test(one.line.norm.slice(one.start, one.end));
  for (const low of list) {
    for (const high of list) {
      // From 22:00 to 06:00 is a night, not a mistake.
      if (low === high || low.unit === 'clock' || high.unit === 'clock' || (low.unit !== high.unit && low.unit !== 'number')) continue;
      const wrong = between ? low.hit.start < high.hit.start && low.value > high.value : low.bound === 'least' && high.bound === 'most' && low.value > high.value;
      if (wrong) return { rule: 'minimum-above-maximum', kind: 'conflict', quotes: [said(one, low.hit), said(one, high.hit)] };
    }
  }
  return null;
}
