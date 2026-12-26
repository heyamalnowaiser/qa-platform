import type { Locale } from '@qa/core';
import { criticize, linesOf, type CriticLine, type Critique, type Finding, type FindingKind, type RuleId } from '@qa/critic';
import type { Workspace } from '@qa/workspace';
import { pick, type Pair } from './words';

/** What the requirement critic says, in one wording for the page, the report, the files, the command line and MCP. */
const KIND: Record<FindingKind, Pair> = {
  missing: ['Something is missing', 'فيه شي ناقص'],
  conflict: ['Two lines disagree', 'سطرين متعارضين'],
  untestable: ['Cannot be tested as written', 'ما ينختبر بهذي الصياغة'],
};
/** Why it is a problem, and the one question that settles it. */
const RULE: Record<RuleId, { why: Pair; ask: Pair }> = {
  'vague-quality': { why: ['Two people can look at the same screen and disagree on this word.', 'شخصين ممكن يشوفون نفس الشاشة ويختلفون على هذي الكلمة.'], ask: ['What would you see or measure when it is met?', 'وش بتشوفين أو تقيسين لو تحقق؟'] },
  'vague-amount': { why: ['It gives no number, so nobody knows where enough begins.', 'ما فيه رقم، فما أحد يعرف متى يكفي.'], ask: ['How many exactly, or at most?', 'كم بالضبط، أو كم الحد الأعلى؟'] },
  'vague-time': { why: ['It gives no time that can be measured.', 'ما فيه وقت ينقاس.'], ask: ['Within how long, or how often?', 'خلال كم، أو كل كم؟'] },
  'escape-clause': { why: ['With these words the line is met even when nothing happens.', 'بهذي الكلمات السطر متحقق حتى لو ما صار شي.'], ask: ['When must it happen, and when not?', 'متى لازم يصير، ومتى لا؟'] },
  'open-list': { why: ['The list has no end, so nobody can check all of it.', 'القائمة مفتوحة، فما أحد يقدر يختبرها كلها.'], ask: ['What is the full list?', 'وش القائمة الكاملة؟'] },
  'no-result': { why: ['It names an effort, and not what a person sees at the end.', 'يذكر مجهود، وما يذكر وش يشوف الشخص بالنهاية.'], ask: ['What exactly happens on the screen?', 'وش اللي يصير بالضبط على الشاشة؟'] },
  'limit-without-value': { why: ['A limit is named, but its value is not on any line.', 'فيه حد مذكور، وقيمته مو مكتوبة في أي سطر.'], ask: ['What is the value of this limit?', 'كم قيمة هذا الحد؟'] },
  undecided: { why: ['This part is still open.', 'هذا الجزء لسا ما تقرر.'], ask: ['What was decided, or who decides it?', 'وش القرار، أو مين يقرره؟'] },
  'points-elsewhere': { why: ['It points to something that is not in this text.', 'يحيل على شي مو موجود في هذا النص.'], ask: ['What does it say there, in one line?', 'وش المكتوب هناك، في سطر واحد؟'] },
  'failure-not-said': { why: ['Something is checked, and no line says what happens when it is not right.', 'فيه شي ينفحص، وما فيه سطر يقول وش يصير لو طلع غلط.'], ask: ['What does the person see when this check fails?', 'وش يشوف الشخص لو ما نجح الفحص؟'] },
  'who-not-said': { why: ['It does not say who may do it, so nobody can test who may not.', 'ما يقول مين يقدر يسويها، فما ينختبر مين اللي ما يقدر.'], ask: ['Who may do this?', 'مين يحق له يسوي هذا؟'] },
  'nothing-follows': { why: ['It says when, and not what happens then.', 'يقول متى، وما يقول وش يصير بعدها.'], ask: ['What happens then?', 'وش يصير بعدها؟'] },
  'different-values': { why: ['Both seem to speak of the same thing and give it different values.', 'الاثنين كأنهم عن نفس الشي، وكل واحد يعطيه قيمة ثانية.'], ask: ['Which value is right?', 'أي قيمة هي الصحيحة؟'] },
  'allowed-and-forbidden': { why: ['One line allows what the other forbids.', 'سطر يسمح باللي يمنعه الثاني.'], ask: ['Is it allowed, or is one of them for another case?', 'مسموح أو لا، أو واحد منهم لحالة ثانية؟'] },
  'required-and-optional': { why: ['One line demands what the other leaves open.', 'سطر يلزم باللي يخليه الثاني اختياري.'], ask: ['Is it required?', 'هل هو إلزامي؟'] },
  'only-one-role': { why: ['One line keeps this for one role, and the other gives it to someone else.', 'سطر يخليها لدور واحد بس، والثاني يعطيها لغيره.'], ask: ['Who may do it: only the first, or both?', 'مين يحق له: الأول بس، أو الاثنين؟'] },
  'opposite-results': { why: ['The same event ends in two opposite ways.', 'نفس الحدث له نتيجتين عكس بعض.'], ask: ['Which of the two should happen?', 'أي وحدة منهم المفروض تصير؟'] },
  'minimum-above-maximum': { why: ['The lowest value is above the highest one.', 'أقل قيمة أكبر من أعلى قيمة.'], ask: ['What are the lowest and the highest value?', 'كم أقل قيمة وكم أعلى قيمة؟'] },
};
const SAY = {
  title: ['Requirements read by rules, without AI', 'قراءة المتطلبات بقواعد، بدون ذكاء اصطناعي'],
  none: ['I found nothing with these rules. That does not mean that the requirements are good.', 'ما لقيت شي بهذي القواعد. هذا ما يعني إن المتطلبات كويسة.'],
  counts: ['{n} finding(s) in {lines} line(s): {missing} missing, {conflict} conflicting, {untestable} not testable.', '{n} ملاحظة في {lines} سطر: ناقص {missing}، متعارض {conflict}، ما ينختبر {untestable}.'],
  skipped: ['{n} line(s) were not judged: they look like headings.', '{n} سطر ما انحكم عليه: شكله عنوان.'],
  nothing: ['No line here can be read as a requirement.', 'ما فيه سطر هنا ينقرأ كمتطلب.'],
  why: ['Why', 'ليش'],
  ask: ['Question', 'السؤال'],
  wording: ['Suggested wording', 'صياغة مقترحة'],
  line: ['Line {n}', 'سطر {n}'],
} as const satisfies Record<string, Pair>;

/** What rules cannot know. It stands beside every answer, also beside an empty one. */
const LIMITS: readonly Pair[] = [
  ['Whether a requirement is right, wanted or worth building.', 'هل المتطلب صحيح، أو مطلوب، أو يستاهل ينبني.'],
  ['Whether a whole requirement is absent, because nobody wrote it.', 'هل فيه متطلب كامل ناسينه وما انكتب.'],
  ['Many conflicts: two lines are compared only when they use nearly the same words. When the meaning is the same and the words are not, it stays silent.', 'كثير من التعارضات: يقارن سطرين بس إذا كلماتهم متقاربة. لو المعنى واحد والكلمات غير، يسكت.'],
  ['Sums, laws, and what a picture or another document says.', 'الحسابات والأنظمة، واللي في صورة أو ملف ثاني.'],
];

const fill = (text: string, params: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (_, key: string) => String(params[key] ?? ''));
export const criticSay = (locale: Locale, key: keyof typeof SAY, params: Record<string, string | number> = {}): string => fill(pick(SAY[key], locale), params);
export const findingKindLabel = (locale: Locale, kind: FindingKind): string => pick(KIND[kind], locale);
export const findingWhy = (locale: Locale, finding: Finding): string => pick(RULE[finding.rule].why, locale);
export const findingAsk = (locale: Locale, finding: Finding): string => pick(RULE[finding.rule].ask, locale);
export const criticLimits = (locale: Locale): string[] => LIMITS.map((one) => pick(one, locale));

export function criticCounts(locale: Locale, critique: Critique): string {
  if (critique.read.length === 0) return criticSay(locale, 'nothing');
  if (critique.findings.length === 0) return criticSay(locale, 'none');
  const of = (kind: FindingKind): number => critique.findings.filter((one) => one.kind === kind).length;
  return criticSay(locale, 'counts', { n: critique.findings.length, lines: critique.read.length, missing: of('missing'), conflict: of('conflict'), untestable: of('untestable') });
}

/** The words of a finding between marks of the reader's language. */
export const quoted = (locale: Locale, words: string): string => (locale === 'ar' ? `«${words}»` : `"${words}"`);
/** A finding in one line: what, the exact words, and the question. */
export const findingLine = (locale: Locale, finding: Finding): string => `${findingKindLabel(locale, finding.kind)}: ${finding.quotes.map((one) => quoted(locale, one.words)).join(' / ')}. ${findingWhy(locale, finding)} ${findingAsk(locale, finding)}`;

/** The whole answer as text, for the command line and MCP. */
export function critiqueLines(locale: Locale, lines: readonly CriticLine[], critique: Critique): string[] {
  const name = (id: string): string => {
    const at = lines.findIndex((one) => one.id === id);
    return /^\d+$/.test(id) || at < 0 ? criticSay(locale, 'line', { n: id }) : criticSay(locale, 'line', { n: at + 1 });
  };
  return [
    criticSay(locale, 'title'),
    criticCounts(locale, critique),
    ...critique.findings.flatMap((one) => [
      '',
      `${findingKindLabel(locale, one.kind)}`,
      ...one.quotes.map((quote) => `  ${name(quote.line)}: ${quoted(locale, quote.words)}`),
      `  ${criticSay(locale, 'why')}: ${findingWhy(locale, one)}`,
      `  ${criticSay(locale, 'ask')}: ${findingAsk(locale, one)}`,
      ...(one.wording ? [`  ${criticSay(locale, 'wording')}: ${one.wording}`] : []),
    ]),
    ...(critique.skipped.length > 0 ? ['', criticSay(locale, 'skipped', { n: critique.skipped.length })] : []),
    '',
    pick(['It cannot judge:', 'ما يقدر يحكم على:'], locale),
    ...criticLimits(locale).map((one) => `  - ${one}`),
  ];
}

/** The requirements a project keeps, read together: two features may disagree with each other. */
export function requirementLines(ws: Workspace, appId: string): CriticLine[] {
  return ws.features.filter((one) => one.appId === appId).flatMap((one) => one.requirements.map((r) => ({ id: r.id, text: r.text })));
}
export const critiqueOf = (ws: Workspace, appId: string): Critique => criticize(requirementLines(ws, appId));
export const critiqueText = (text: string): { lines: CriticLine[]; critique: Critique } => {
  const lines = linesOf(text);
  return { lines, critique: criticize(lines) };
};
