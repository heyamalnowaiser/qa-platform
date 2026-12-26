import { AMOUNT, BY, BY_WHOM, ESCAPE, FAILURE, LIMIT, NAMED, NO_RESULT, OPEN_LIST, POINTER, PROMISES, QUALITY, ROLES, TIME, UNDECIDED, UNDECIDED_MARKS, VALIDATES } from './lexicon';
import { BLANK, RULE_KIND, type Finding, type RuleId } from './model';
import { canon, hits, quote, words, wordsOf, type Hit, type Line } from './text';

/** The rules that look at one line. Two of them also look for the answer on the other lines. */

interface Pair {
  en: string;
  ar: string;
}
const cache = new Map<string, RegExp>();
export function find(line: Line, pair: Pair): Hit[] {
  const source = line.arabic ? pair.ar : pair.en;
  const pattern = cache.get(source) ?? words(source, line.arabic);
  cache.set(source, pattern);
  return hits(line, pattern);
}

const UNIT = 'seconds?|secs?|ms|milliseconds?|minutes?|mins?|hours?|days?|weeks?|months?|years?|characters?|digits?|letters?|words?|pixels?|px|kb|mb|gb|steps?|clicks?|taps?|attempts?|times?|items?|percent|sar|riyals?|ثاني[هت]\\p{L}*|ثواني?|دقيق[هت]\\p{L}*|دقايق|ساع[هت]\\p{L}*|ساعات|يوم\\p{L}*|ايام|اسبوع\\p{L}*|اسابيع|شهر\\p{L}*|اشهر|شهور|سن[هو]\\p{L}*|حرف\\p{L}*|حروف|احرف|خان[هات]\\p{L}*|رقم\\p{L}*|ارقام|ميجا\\p{L}*|كيلو\\p{L}*|خطو\\p{L}*|محاول\\p{L}*|مر[هات]\\p{L}*|ريال\\p{L}*|بالم[يا]\\p{L}*';
const MEASURED = new RegExp(String.raw`\d\s*%|(?<![\p{L}\p{N}])(?:\d+(?:[.,]\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|واحد\p{L}*|ثلاث\p{L}*|اربع\p{L}*|خمس\p{L}*|ست\p{L}*|سبع\p{L}*|ثمان\p{L}*|تسع\p{L}*|عشر\p{L}*)[\s-]*(?:${UNIT})(?!\p{L})|(?:ثانيتين|دقيقتين|ساعتين|يومين|اسبوعين|شهرين|مرتين|محاولتين|خطوتين)`, 'u');
const measured = (line: Line): boolean => MEASURED.test(line.norm);
/** The part between two commas or full stops in which a word stands. A dot inside a number ends nothing. */
export function partAt(line: Line, at: number): { start: number; end: number; text: string } {
  const cuts = [...line.norm.matchAll(/[,;:](?!\d)|\.(?=\s|$)/g)].map((m) => m.index);
  const start = (cuts.filter((cut) => cut < at).at(-1) ?? -1) + 1;
  const end = cuts.find((cut) => cut >= at) ?? line.norm.length;
  return { start, end, text: line.norm.slice(start, end) };
}
/** The same part, or the one right after it, gives a number with a unit: "quickly, within 2 seconds" is explained. */
function measuredAt(line: Line, hit: Hit): boolean {
  const part = partAt(line, hit.start);
  const next = line.norm.slice(part.end + 1).trimStart();
  return MEASURED.test(part.text.split(/ and (?=(?:a|an|the|it|is|are)\b)/).find((one) => one.includes(hit.text)) ?? part.text) || (/^(?:within|in|at most|under|less than|every|which|that is|ie|خلال|كل|في اقل|بحد|يعني|اي)/.test(next) && MEASURED.test(partAt(line, part.end + 2).text));
}
/** Does the line itself give the value of a limit it names? A number about something else does not. */
function valueFor(line: Line, hit: Hit): boolean {
  const part = partAt(line, hit.start);
  const list = wordsOf(line).filter((word) => word.start >= part.start && word.end <= part.end);
  const before = list.filter((word) => word.end <= hit.start).slice(-3);
  if (before.some((word) => word.number !== null)) return true;
  if (MEASURED.test(hit.text)) return true;
  const after = list.filter((word) => word.start >= hit.end);
  const at = after.findIndex((word) => word.number !== null || MEASURED.test(word.text));
  if (at < 0) return /^[:=]\s*\d/.test(line.norm.slice(hit.end)) || (line.norm[part.end] === ':' && /^\s*\d/.test(line.norm.slice(part.end + 1)));
  const between = after.slice(0, at).map((word) => word.text);
  // "Whoever passes the limit is locked for 30 minutes": another verb stands between, so the number is not the limit.
  return line.arabic ? !between.some((word) => /^[يتن]\p{L}{3,}$/u.test(word) && !/^(?:يكون|تكون|يساوي|يبلغ|تبلغ|يزيد|تزيد|يقل|تقل|يتجاوز|تتجاوز)$/.test(word)) : at <= 2 || /^(?:is|are|be|of|to|than|exceed|equals?|at|within|=)$/.test(between.at(-1) ?? '') && !between.slice(0, -1).some((word) => /^(?:is|are|gets?|will|must)$/.test(word));
}
const numbered = (line: Line): boolean => wordsOf(line).some((word) => word.number !== null) || measured(line);

const finding = (line: Line, rule: RuleId, hit: { start: number; end: number }, wording?: string): Finding => {
  const said = quote(line, hit.start, hit.end);
  return { rule, kind: RULE_KIND[rule], quotes: [{ line: line.id, words: said }], ...(wording && wording !== line.raw ? { wording } : {}) };
};

const inside = (hit: Hit, others: readonly { start: number; end: number }[]): boolean => others.some((one) => hit.start >= one.start && hit.end <= one.end);

/** The line with other words in place of the quoted ones. */
function reworded(line: Line, hit: Hit, by: string): string {
  const said = quote(line, hit.start, hit.end);
  const from = line.at[hit.start] ?? 0;
  const whole = line.raw.slice(0, from) + by + line.raw.slice(from + said.length);
  return whole
    .replace(/\s+/g, ' ')
    .replace(/\s*([,،])\s*(?=[,،.])/g, '')
    .replace(/\s+([,،.;؛])/g, '$1')
    .replace(/^[\s,،]+/, '')
    .replace(/[\s,،]+([.؟?!]?)$/, '$1')
    .trim();
}

/** A capital letter in the middle of an English sentence makes a name: "the Quick Pay button". */
const isName = (line: Line, hit: Hit): boolean => {
  if (line.arabic) return false;
  const from = line.at[hit.start] ?? 0;
  return from > 0 && /\p{Lu}/u.test(line.raw[from] ?? '') && !/[.!?:]\s*$/.test(line.raw.slice(0, from));
};

export function judgeLine(line: Line, all: readonly Line[]): Finding[] {
  const out: Finding[] = [];
  const taken: Array<{ start: number; end: number }> = [];
  const add = (rule: RuleId, hit: Hit, wording?: string): void => {
    // One place is spoken about once: the rule that comes first explains it best.
    if (taken.some((one) => hit.start < one.end && one.start < hit.end) || out.some((one) => one.rule === rule && one.quotes[0]?.words === quote(line, hit.start, hit.end))) return;
    taken.push({ start: hit.start, end: hit.end });
    out.push(finding(line, rule, hit, wording));
  };
  const others = all.filter((one) => one !== line);
  const promise = new RegExp(line.arabic ? PROMISES.ar : PROMISES.en, 'u');
  const names = find(line, NAMED).filter((hit) => !promise.test(line.norm.slice(0, hit.start)));

  for (const hit of [...find(line, UNDECIDED), ...hits(line, UNDECIDED_MARKS)]) add('undecided', hit);
  for (const hit of find(line, POINTER)) add('points-elsewhere', hit);

  for (const hit of find(line, ESCAPE)) {
    const tries = /^(?:try|tries|attempts?|strives?|aims?|endeavou?rs?) to$/.test(hit.text);
    add('escape-clause', hit, tries || /حاول|سع[يى]/.test(hit.text) || /^(?:و)?(?:يفضل|يستحسن|قد)$/.test(hit.text) || /^(?:might|perhaps|possibly|maybe|nice to have)$/.test(hit.text) ? undefined : reworded(line, hit, ''));
  }
  // An example of how something is written is not an open list.
  const format = /format|pattern|written as|صيغه|تنسيق|نمط/.test(line.norm);
  for (const hit of find(line, OPEN_LIST)) if (!format) add('open-list', hit, /^(?:و)?(?:etc|and so on|and so forth|and (?:more|others|similar)|or similar|and the like|among others|الخ|غيرها|غيره|غير ذلك|ما الي ذلك|ما شابه(?: ذلك)?|نحو ذلك|نحوها|هكذا|كذا)$/.test(hit.text) ? reworded(line, hit, '') : undefined);

  for (const hit of find(line, TIME)) if (!measuredAt(line, hit) && !inside(hit, names) && !isName(line, hit)) add('vague-time', hit, /^(?:soon|as soon as possible|asap|shortly|promptly|in a timely (?:manner|fashion)|instantly|right away)$/.test(hit.text) ? reworded(line, hit, `within ${BLANK} seconds`) : /^(?:قريبا|سريعا|باسرع|في اسرع|بشكل سريع)/.test(hit.text) ? reworded(line, hit, `خلال ${BLANK} ثانية`) : undefined);
  for (const hit of find(line, QUALITY)) {
    if (inside(hit, names) || isName(line, hit) || measuredAt(line, hit)) continue;
    // "Encrypted with TLS" says what secure means.
    if (/^(?:secure|safe|امن)/.test(hit.text) && /https|tls|ssl|encrypt|certificate|تشفير|مشفر/.test(line.norm)) continue;
    add('vague-quality', hit, /^(?:quickly|rapidly)$/.test(hit.text) ? reworded(line, hit, `within ${BLANK} seconds`) : /^(?:و)?بسرعه$/.test(hit.text) ? reworded(line, hit, `خلال ${BLANK} ثانية`) : undefined);
  }
  for (const hit of find(line, AMOUNT)) {
    if (isName(line, hit)) continue;
    // "How many" and "as many as" ask or compare; they promise no amount.
    if (/(?:how|as|so|too|with) $/.test(line.norm.slice(0, hit.start)) && /^(?:many|few)$/.test(hit.text)) continue;
    if (/^(?:usually|often|sometimes|عاده|غالبا|احيانا)/.test(hit.text) || !measured(line) || /^(?:approximately|roughly|almost|nearly|حوالي|تقريبا|some|several|بعض|عده)/.test(hit.text)) add('vague-amount', hit, /^(?:some|several|many|few|a few|numerous|بعض|عده)$/.test(hit.text) ? reworded(line, hit, BLANK) : undefined);
  }
  for (const hit of find(line, NO_RESULT)) {
    // "Handles a wrong code by showing an error" does say the result.
    if (/^(?: \S+){0,6} by \S+ing\b/.test(line.norm.slice(hit.end)) || /(?:عن طريق|من خلال|وذلك ب)/.test(line.norm.slice(hit.end))) continue;
    add('no-result', hit);
  }

  {
    for (const hit of find(line, LIMIT)) {
      if (inside(hit, taken) || valueFor(line, hit)) continue;
      const shared = new Set(meaning(line));
      const said = others.some((one) => numbered(one) && meaning(one).some((stem) => shared.has(stem)) && (find(one, LIMIT).length > 0 || /at most|at least|up to|more than|less than|within|between|limit|after|بحد|حد |الي|اكثر|اقل|يتجاوز|خلال|بين|بعد/.test(one.norm)));
      if (!said) add('limit-without-value', hit);
    }
  }

  // "Is valid for 30 days" gives a period; it checks nothing.
  const checks = find(line, VALIDATES).find((hit) => !/^ (?:for|until|from|لمده|حتي|خلال|من تاريخ|\d)/.test(line.norm.slice(hit.end)));
  // "Checks that the code has not expired" names the check, not what happens when it fails.
  const own = checks ? partAt(line, checks.start) : null;
  const answeredHere = own !== null && find(line, FAILURE).some((hit) => hit.start < own.start || hit.start >= own.end || SAYS_FAILURE.test(hit.text) || / (?:if|when|and|unless) | (?:اذا|لو|و\p{L}+) /u.test(line.norm.slice(checks?.end ?? 0, hit.start + 1)));
  if (checks && !answeredHere) {
    const about = new Set(meaning(line));
    const at = all.indexOf(line);
    const answered = others.some((one) => find(one, FAILURE).some((hit) => meaning(one).some((stem) => about.has(stem)) || (all.indexOf(one) === at + 1 && SAYS_FAILURE.test(hit.text))));
    if (!answered) add('failure-not-said', checks);
  }

  const act = find(line, BY_WHOM)[0];
  if (act && find(line, BY).length === 0) {
    // A person who stands before the action does it; in Arabic also one right after it with "ل". "The patient's file" names no doer.
    const doer = find(line, ROLES).some((hit) => (hit.end <= act.start && !/^['’]/.test(line.norm.slice(hit.end))) && (line.arabic || !/^(?:can|may|could|must|should|shall|has|have|needs?|will|is|are)\b/.test(act.text)) || (line.arabic && /^(?:ل|لل)/.test(hit.text)));
    const parts = wordsOf(line).filter((word) => word.start >= act.start && word.end <= act.end);
    const verb = canon((line.arabic ? parts[1] : parts.at(-1))?.text ?? '');
    // Another line says who does it: a person first, then the same verb. "Stays in the donor's list" names nobody who acts.
    const elsewhere = others.some((one) => wordsOf(one).some((word) => canon(word.text) === verb && find(one, ROLES).some((hit) => (line.arabic ? Math.abs(hit.start - word.start) < 60 : hit.end <= word.start && word.start - hit.end < 40) && !/^['’]/.test(one.norm.slice(hit.end)))));
    if (!doer && !elsewhere) add('who-not-said', act);
  }

  const opened = line.arabic ? /^(?:و)?(?:اذا|عند|لما|في حال|لو)(?= )/.exec(line.norm) : /^(?:if|when|once|after|unless)(?= )/.exec(line.norm);
  if (opened && !/[,:؛]/.test(line.norm) && wordsOf(line).length <= 7 && !/ (?:then|must|should|shall|will|is shown|appears?|shows?|displays?|gets?|receives?) | (?:ف|س)?(?:ي|ت)(?:ظهر|رسل|عرض|صل|جب|تم|نتقل|غلق|فتح|لغي)/.test(line.norm)) add('nothing-follows', { start: 0, end: line.norm.trimEnd().length, text: line.norm, groups: [] });
  return out;
}

const SAYS_FAILURE = /^(?:otherwise|or else|else|if |reject|refus|error|declin|denied|blocked|warning|(?:ال)?خطا|(?:ي|ت)رفض|رفض|والا|(?:و)?الا |اذا|ان لم|تنبيه|تحذير|(?:ي|ت)منع|وفي حال عدم|عند عدم)/;

const STOP = new Set(
  (
    'the a an of to in on at by for with and or is are be been was were it its this that these those their his her they as from into must should shall will would can could may might not no do does did has have had if when after before than then only also all any every each more most least less up out over under within between system app application page screen site website platform able allow allowed cannot per one two three who which what where there here new so ' +
    'في من الي علي عن مع ان او ثم هذا هذه ذلك التي الذي كل اي هو هي كان يكون تكون يجب يمكن لازم يتم تتم لا ما لم لن الا اذا عند بعد قبل حتي بين خلال فقط اكثر اقل نظام تطبيق صفحه موقع شاشه منصه غير بحد حد اقصي ادني ايضا بشكل قد كما له لها به بها يسمح يقدر تقدر'
  ).split(' '),
);
/** The words of a line that carry its subject, as light stems. */
export const meaning = (line: Line): string[] => [...new Set(wordsOf(line).filter((word) => word.number === null && !STOP.has(word.text) && !STOP.has(word.stem) && word.stem.length > 1).map((word) => word.stem))];
