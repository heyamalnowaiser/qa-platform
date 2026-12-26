import { AMOUNT, BY, BY_WHOM, ESCAPE, FAILURE, LIMIT, NAMED, NO_RESULT, OPEN_LIST, POINTER, PROMISES, QUALITY, ROLES, TIME, UNDECIDED, UNDECIDED_MARKS, VALIDATES } from './lexicon';
import { BLANK, RULE_KIND, type Finding, type RuleId } from './model';
import { hits, LABEL, quote, words, wordsOf, type Hit, type Line } from './text';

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
/** The line gives a number with a unit, so a word such as "quickly" on it is explained. */
const measured = (line: Line): boolean => MEASURED.test(line.norm);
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

  if (!measured(line)) for (const hit of find(line, TIME)) if (!inside(hit, names) && !isName(line, hit)) add('vague-time', hit, /^(?:soon|as soon as possible|asap|shortly|promptly|in a timely (?:manner|fashion)|instantly|right away)$/.test(hit.text) ? reworded(line, hit, `within ${BLANK} seconds`) : /^(?:قريبا|سريعا|باسرع|في اسرع|بشكل سريع)/.test(hit.text) ? reworded(line, hit, `خلال ${BLANK} ثانية`) : undefined);
  for (const hit of find(line, QUALITY)) {
    if (inside(hit, names) || isName(line, hit) || measured(line)) continue;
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

  if (!numbered(line)) {
    for (const hit of find(line, LIMIT)) {
      if (inside(hit, taken)) continue;
      const shared = new Set(meaning(line));
      const said = others.some((one) => numbered(one) && meaning(one).some((stem) => shared.has(stem)) && (find(one, LIMIT).length > 0 || /at most|at least|up to|more than|less than|within|between|limit|after|بحد|حد |الي|اكثر|اقل|يتجاوز|خلال|بين|بعد/.test(one.norm)));
      if (!said) add('limit-without-value', hit);
    }
  }

  const checks = find(line, VALIDATES)[0];
  if (checks && !line.norm.includes(LABEL + ' instead') && find(line, FAILURE).length === 0) {
    const about = new Set(meaning(line));
    const at = all.indexOf(line);
    const answered = others.some((one) => find(one, FAILURE).length > 0 && (meaning(one).filter((stem) => about.has(stem)).length > 0 || all.indexOf(one) === at + 1));
    if (!answered) add('failure-not-said', checks);
  }

  const act = find(line, BY_WHOM)[0];
  if (act && find(line, ROLES).length === 0 && find(line, BY).length === 0) add('who-not-said', act);

  const opened = line.arabic ? /^(?:و)?(?:اذا|عند|لما|في حال|لو)(?= )/.exec(line.norm) : /^(?:if|when|once|after|unless)(?= )/.exec(line.norm);
  if (opened && !/[,:؛]/.test(line.norm) && wordsOf(line).length <= 7 && !/ (?:then|must|should|shall|will|is shown|appears?|shows?|displays?|gets?|receives?) | (?:ف|س)?(?:ي|ت)(?:ظهر|رسل|عرض|صل|جب|تم|نتقل|غلق|فتح|لغي)/.test(line.norm)) add('nothing-follows', { start: 0, end: line.norm.trimEnd().length, text: line.norm, groups: [] });
  return out;
}

const STOP = new Set(
  (
    'the a an of to in on at by for with and or is are be been was were it its this that these those their his her they as from into must should shall will would can could may might not no do does did has have had if when after before than then only also all any every each more most least less up out over under within between system app application page screen site website platform able allow allowed cannot per one two three who which what where there here new so ' +
    'في من الي علي عن مع ان او ثم هذا هذه ذلك التي الذي كل اي هو هي كان يكون تكون يجب يمكن لازم يتم تتم لا ما لم لن الا اذا عند بعد قبل حتي بين خلال فقط اكثر اقل نظام تطبيق صفحه موقع شاشه منصه غير بحد حد اقصي ادني ايضا بشكل قد كما له لها به بها يسمح يقدر تقدر'
  ).split(' '),
);
/** The words of a line that carry its subject, as light stems. */
export const meaning = (line: Line): string[] => [...new Set(wordsOf(line).filter((word) => word.number === null && !STOP.has(word.text) && !STOP.has(word.stem) && word.stem.length > 1).map((word) => word.stem))];
