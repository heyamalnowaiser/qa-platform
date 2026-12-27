import type { Evidence, Note, PageSurvey, ResolvedLocator, Step, StepRecord } from './model';

/**
 * One definition of "this text shows the secret". A page may print a secret back as it was typed,
 * inside an address (percent-encoded), as HTML source or code (escaped), with invisible marks or
 * line breaks between its letters, or with the other digits of the two scripts. Every driver, the
 * runner and the local server hide secrets with these functions, so none of them can be stricter
 * or looser than another.
 *
 * Known limits, on purpose: a value the page changes for real (reversed, hashed, base64, only a part
 * of it, other characters put between its letters) is not recognised, and neither is a value made of
 * blanks only.
 */

export const HIDDEN = '[hidden]';
const DOTS = '\u2022\u2022\u2022\u2022\u2022\u2022';

/** From this length on, blanks between the letters are read through: "Zx9 -abc" still shows "Zx9-abc". */
const SPREAD = 4;
/** Marks no one sees: soft hyphen, zero-width and direction marks. */
const UNSEEN = '[\\u00AD\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2069\\uFEFF]*';
const NAMED: Record<string, string> = { '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": 'apos', ' ': 'nbsp' };
const DIGIT_ZEROS = [0x30, 0x660, 0x6f0];

const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
const hex = (code: number, width: number): string => code.toString(16).padStart(width, '0');

function charPattern(char: string): string {
  const code = char.codePointAt(0) ?? 0;
  const zero = DIGIT_ZEROS.find((start) => code >= start && code <= start + 9);
  const same = zero === undefined ? [char] : DIGIT_ZEROS.map((start) => String.fromCodePoint(start + code - zero));
  const ways: string[] = [];
  for (const one of same) {
    const point = one.codePointAt(0) ?? 0;
    // A lone half of a surrogate pair cannot be encoded; it is matched as it is.
    const bytes = point >= 0xd800 && point <= 0xdfff ? [] : [...new TextEncoder().encode(one)];
    if (/\s/u.test(one)) ways.push('\\s+', '\\+');
    else ways.push(escaped(one), `\\\\${escaped(one)}`);
    if (bytes.length > 0) ways.push(bytes.map((byte) => `%(?:25)*${hex(byte, 2)}`).join(''));
    ways.push(`&(?:amp;)*#0*${point};?`, `&(?:amp;)*#x0*${point.toString(16)};?`);
    if (NAMED[one]) ways.push(`&(?:amp;)*${NAMED[one]};`);
    ways.push([...Array(one.length).keys()].map((i) => `\\\\u${hex(one.charCodeAt(i), 4)}`).join(''));
    if (point < 0x100) ways.push(`\\\\x${hex(point, 2)}`);
  }
  // Longest first, so "&amp;" is taken whole and not as its first letter.
  return `(?:${ways.sort((a, b) => b.length - a.length).join('|')})`;
}

function valuePatternOf(value: string): string {
  const letters = [...value.trim().replace(/\s+/g, ' ')];
  const between = letters.length >= SPREAD ? `${UNSEEN}\\s*${UNSEEN}` : UNSEEN;
  return letters.map(charPattern).join(between);
}

/** The values worth hiding: no empty or blank ones, the longest first, each once. */
function usable(values: Iterable<string>): string[] {
  return [...new Set([...values].filter((value) => value.trim() !== ''))].sort((a, b) => b.length - a.length);
}

let last: { key: string; pattern: RegExp } | null = null;

/** Finds every showing of these values in a text (global, any letter case). Null when there is nothing to hide. */
export function secretPattern(values: Iterable<string>): RegExp | null {
  const list = usable(values);
  if (list.length === 0) return null;
  const key = JSON.stringify(list);
  if (last?.key !== key) last = { key, pattern: new RegExp(list.flatMap((value) => [...new Set([value, value.normalize('NFC'), value.normalize('NFD')])]).map(valuePatternOf).join('|'), 'giu') };
  last.pattern.lastIndex = 0;
  return last.pattern;
}

/** What stands in for a secret. Never a text that itself contains one of the values. */
function maskFor(pattern: RegExp): string {
  pattern.lastIndex = 0;
  const clash = pattern.test(HIDDEN);
  pattern.lastIndex = 0;
  return clash ? DOTS : HIDDEN;
}

export function hideSecrets(text: string, values: Iterable<string>): string {
  const pattern = secretPattern(values);
  return pattern ? text.replace(pattern, maskFor(pattern)) : text;
}

export function holdsSecret(text: string, values: Iterable<string>): boolean {
  const pattern = secretPattern(values);
  if (!pattern) return false;
  const found = pattern.test(text);
  pattern.lastIndex = 0;
  return found;
}

/**
 * Where the values show in a row of texts read one after the other (the text nodes of a page): a
 * value split over several of them is found as well. Gives, per showing, the pieces and the part of each.
 */
export function secretSpans(pieces: readonly string[], values: Iterable<string>): Array<Array<{ piece: number; start: number; end: number }>> {
  const pattern = secretPattern(values);
  if (!pattern) return [];
  const starts: number[] = [];
  let length = 0;
  for (const piece of pieces) {
    starts.push(length);
    length += piece.length;
  }
  const out: Array<Array<{ piece: number; start: number; end: number }>> = [];
  let at = 0;
  for (const match of pieces.join('').matchAll(pattern)) {
    const from = match.index;
    const to = from + match[0].length;
    while (at > 0 && (starts[at] ?? 0) > from) at--;
    const spans: Array<{ piece: number; start: number; end: number }> = [];
    for (let i = at; i < pieces.length && (starts[i] ?? 0) < to; i++) {
      const start = starts[i] ?? 0;
      const end = start + (pieces[i]?.length ?? 0);
      if (end <= from) {
        at = i;
        continue;
      }
      spans.push({ piece: i, start: Math.max(from, start) - start, end: Math.min(to, end) - start });
    }
    out.push(spans);
  }
  return out;
}

/** The same row of texts with the values taken out, also where one is split over several texts. */
export function hideAcross(pieces: readonly string[], values: Iterable<string>): string[] {
  const list = [...values];
  const pattern = secretPattern(list);
  if (!pattern) return [...pieces];
  const mask = maskFor(pattern);
  const out = [...pieces];
  for (const spans of secretSpans(pieces, list).reverse()) {
    for (const [i, span] of [...spans.entries()].reverse()) {
      const text = out[span.piece] ?? '';
      out[span.piece] = text.slice(0, span.start) + (i === 0 ? mask : '') + text.slice(span.end);
    }
  }
  return out;
}

/**
 * A reading of the live page with the values taken out, before anyone else sees it. The name of a control
 * keeps a value that is one plain word: with the password "password", a field called "Password" gives
 * nothing away, and a control whose name is gone can no longer be pressed.
 */
export function hideInSurvey(survey: PageSurvey, values: Iterable<string>): PageSurvey {
  const list = usable(values);
  if (list.length === 0) return survey;
  const text = (one: string): string => hideSecrets(one, list);
  const telling = list.filter((value) => !/^\p{L}+$/u.test(value.trim()));
  const name = (one: string): string => hideSecrets(one, telling);
  return {
    ...survey,
    url: text(survey.url),
    title: text(survey.title),
    buttons: survey.buttons.map(name),
    links: survey.links.map(name),
    fields: survey.fields.map((field) => ({ ...field, name: name(field.name), ...(field.submit === undefined ? {} : { submit: name(field.submit) }) })),
    headings: hideAcross(survey.headings, list),
    messages: hideAcross(survey.messages, list),
    values: survey.values.map((pair) => ({ label: text(pair.label), value: text(pair.value) })),
    texts: hideAcross(survey.texts, list),
    ...(survey.rows ? { rows: survey.rows.map((cells) => hideAcross(cells, list)) } : {}),
    issues: survey.issues.map((issue) => ({ ...issue, detail: text(issue.detail) })),
  };
}

/** Names a field that asks for a secret, for the time before a driver has seen the field itself. */
const SECRET_NAME = /(?:^|[^\p{L}])(?:password|passcode|passphrase|pin|pwd|otp|cvv|cvc)(?:$|[^\p{L}])|كلمة (?:ال)?(?:مرور|سر)|(?:ال)?رمز (?:ال)?سري|(?:ال)?رقم (?:ال)?سري/iu;

/** Does this name, or this line of code, speak of a field that asks for a secret? */
export const isSecretName = (text: string): boolean => SECRET_NAME.test(text);

/** The secrets a test is already known to type, before it runs. */
export function secretsIn(steps: readonly Step[]): string[] {
  return steps.flatMap((step) => (step.kind === 'fill' && step.value !== '' && (step.secret !== undefined || SECRET_NAME.test(step.target.name)) ? [step.value] : []));
}

function hideNote(note: Note, values: readonly string[]): Note {
  return { code: note.code, params: Object.fromEntries(Object.entries(note.params).map(([name, text]) => [name, hideSecrets(text, values)])) };
}

const locatorHolds = (locator: ResolvedLocator, values: readonly string[]): boolean => Object.entries(locator).some(([key, text]) => key !== 'strategy' && typeof text === 'string' && holdsSecret(text, values));

/** Evidence with the values out of every text. A picture made of markup that still shows one is left out, and that is said. */
export function hideInEvidence(evidence: Evidence, values: readonly string[], pictureShows = false): Evidence {
  const out: Evidence = { ...evidence, url: hideSecrets(evidence.url, values), title: hideSecrets(evidence.title, values), visibleText: hideSecrets(evidence.visibleText, values) };
  if (out.structure !== undefined) out.structure = hideSecrets(out.structure, values);
  // The markup of a page holds short values by chance (a "1" in a style); a driver has already cleaned those one by one.
  const telling = values.filter((value) => value.trim().length >= SPREAD);
  if (pictureShows || (out.html !== undefined && holdsSecret(out.html, telling))) {
    if (out.html !== undefined || out.screenshot !== undefined) out.pictureLeftOut = 'secret';
    delete out.html;
    delete out.screenshot;
  }
  return out;
}

/** A step record as it may be kept and shown. Only texts are touched: never a status, a code or an id, so no verdict can change. */
export function hideInRecord(record: StepRecord, values: readonly string[], pictureShows = false): StepRecord {
  if (usable(values).length === 0) return record;
  const out: StepRecord = { ...record, note: hideNote(record.note, values), evidence: hideInEvidence(record.evidence, values, pictureShows) };
  if (out.observed) out.observed = hideAcross(out.observed, values);
  // A locator with a hole in it finds nothing, so it is dropped whole; code generation then uses the name in the test.
  if (out.locator && locatorHolds(out.locator, values)) delete out.locator;
  return out;
}
