import { hideSecrets, type Locale } from '@qa/core';
import { savedBugAnswer, type Issue, type Workspace } from '@qa/workspace';
import { bugAnswerLabel } from './bug-words';
import { foundText, issueTitle, stamp } from './tables';
import { pick, type Pair } from './words';

/**
 * A bug report someone else can act on: what is wrong, how to see it, what was expected and what
 * the screen showed. Written as Markdown, which every issue tracker reads.
 */

const W = {
  app: ['App or website', 'التطبيق أو الموقع'],
  feature: ['Feature', 'الميزة'],
  requirement: ['Requirement', 'المتطلب'],
  found: ['How it was found', 'كيف انلقى'],
  severity: ['Severity', 'الخطورة'],
  notSet: ['Not set', 'ما انحددت'],
  high: ['High', 'عالية'],
  medium: ['Medium', 'متوسطة'],
  low: ['Low', 'منخفضة'],
  seen: ['Seen', 'انشاف'],
  seenText: ['{n} times, first {first}, last {last}', '{n} مرة، أول مرة {first}، آخر مرة {last}'],
  steps: ['Steps to reproduce', 'خطوات إعادة المشكلة'],
  noSteps: ['No steps were recorded.', 'ما فيه خطوات مسجّلة.'],
  expected: ['What should happen', 'وش المفروض يصير'],
  notStated: ['Not stated.', 'ما انكتب.'],
  actual: ['What happened', 'وش صار'],
  evidence: ['What the screen showed', 'وش كان ظاهر على الشاشة'],
  noted: ['What the person wrote down', 'وش كتب الشخص'],
  noEvidence: ['No recorded text from the screen comes with this report.', 'ما فيه نص مسجّل من الشاشة مع هذا التقرير.'],
  address: ['Address on the screen', 'العنوان وقتها'],
  pictures: ['Pictures attached in QA Platform: {n}', 'صور مرفقة في منصة الجودة: {n}'],
  tests: ['Tests that showed it', 'الاختبارات اللي أظهرته'],
  regression: ['Regression test', 'اختبار يحرس المشكلة'],
  notRun: ['not run yet', 'ما اشتغل بعد'],
  written: ['What the report says', 'وش مكتوب في البلاغ'],
  pasted: ['This is a report someone wrote. The machine has not judged it, except where a regression test says so.', 'هذا بلاغ كتبه شخص. الآلة ما حكمت عليه، إلا إذا قال اختبار يحرس المشكلة غير كذا.'],
  person: ['This was judged by a person testing by hand. It is not machine evidence.', 'هذا حكم شخص اختبر بيده. مو دليل من الآلة.'],
  machine: ['This comes from recorded steps. A failed check was seen twice before it was reported.', 'هذا من خطوات مسجّلة. التحقق الفاشل انشاف مرتين قبل ما ينكتب.'],
  finding: ['This was found while exploring, by a rule. Look at it once before fixing.', 'هذا انلقى أثناء الاستكشاف بقاعدة. شوفوه مرة قبل الإصلاح.'],
  page: ['This comes from a page check that opened the page for real. Items marked for a person to decide are not surely wrong.', 'هذا من فحص فتح الصفحة فعلاً. واللي مكتوب إنه يحتاج نظرة شخص مو أكيد إنه غلط.'],
  hidden: ['Passwords are hidden as [hidden].', 'كلمات المرور مخفية بـ [hidden].'],
} as const satisfies Record<string, Pair>;

/** Text from a page or a person is quoted, so it cannot turn into headings, links, pictures or a mention of someone. */
const inline = (text: string): string => text.replace(/\s+/g, ' ').trim().replace(/[\\`*_{}[\]<>#|!~]/g, '\\$&').replace(/@/g, '@\u200B');

function block(lines: readonly string[]): string {
  const text = lines.join('\n');
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = '`'.repeat(longest + 1);
  return `${fence}text\n${text}\n${fence}`;
}

export interface BugOptions {
  locale: Locale;
  appName: string;
  /** The address of the app or website, when it has one of its own. */
  appAddress?: string;
  hide: readonly string[];
}

export function bugReport(issue: Issue, ws: Workspace, options: BugOptions): string {
  const { locale, hide } = options;
  const w = (key: keyof typeof W, params: Record<string, string | number> = {}): string => pick(W[key], locale).replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''));
  const feature = ws.features.find((f) => f.id === issue.featureId);
  const requirements = (issue.requirementIds ?? []).flatMap((id) => feature?.requirements.filter((r) => r.id === id) ?? []);
  const guards = ws.tests.filter((t) => t.fromBug?.issueId === issue.id);
  const tests = issue.testIds.flatMap((id) => ws.tests.filter((t) => t.id === id && !guards.includes(t)).map((t) => t.title));
  const title = issueTitle(locale, issue);
  const fact = (key: keyof typeof W, value: string): string => `- **${w(key)}:** ${value}`;
  const lines = [
    `# ${inline(title)}`,
    '',
    fact('app', inline(options.appName) + (options.appAddress ? ` (${options.appAddress})` : '')),
    ...(feature ? [fact('feature', inline(feature.name))] : []),
    ...requirements.map((r) => fact('requirement', inline([r.ref, r.text].filter(Boolean).join(': ')))),
    fact('found', foundText(locale, issue.kind)),
    fact('severity', w(issue.severity ?? 'notSet')),
    fact('seen', w('seenText', { n: issue.count, first: stamp(issue.firstSeen), last: stamp(issue.lastSeen) })),
    '',
    `## ${w('steps')}`,
    '',
    ...(issue.steps.length > 0 ? issue.steps.map((step, i) => `${i + 1}. ${inline(step)}`) : [w('noSteps')]),
    '',
    `## ${w('expected')}`,
    '',
    issue.expected ? inline(issue.expected) : w('notStated'),
    '',
    `## ${w('actual')}`,
    '',
    inline(title),
    '',
    `## ${w(issue.kind === 'manual' ? 'noted' : issue.kind === 'report' ? 'written' : 'evidence')}`,
    '',
    issue.evidence && issue.evidence.length > 0 ? block(issue.evidence) : w('noEvidence'),
    ...(issue.pictureIds && issue.pictureIds.length > 0 ? ['', w('pictures', { n: issue.pictureIds.length })] : []),
    ...(issue.address ? ['', fact('address', `\`${issue.address.replace(/[`\s]+/g, ' ')}\``)] : []),
    ...(guards.length > 0 ? ['', `## ${w('regression')}`, '', ...guards.map((test) => { const answer = savedBugAnswer(test); return `- ${inline(test.title)}: ${answer ? bugAnswerLabel(locale, answer) : w('notRun')}`; })] : []),
    ...(tests.length > 0 ? ['', `## ${w('tests')}`, '', ...tests.map((test) => `- ${inline(test)}`)] : []),
    '',
    `_${w(issue.kind === 'manual' || issue.kind === 'judgement' ? 'person' : issue.kind === 'finding' ? 'finding' : issue.kind === 'page-check' ? 'page' : issue.kind === 'report' ? 'pasted' : 'machine')} ${w('hidden')}_`,
    '',
  ];
  return hideSecrets(lines.join('\n'), hide);
}
