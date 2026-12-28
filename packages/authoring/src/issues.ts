import { hideSecrets, type AppProfile, type Locale, type RunResult, type Step, type TestCase } from '@qa/core';
import { withSpokenNames, type Finding } from '@qa/explorer';
import { stepSignature, type Lexicon } from '@qa/language';
import type { Issue, SavedTest } from '@qa/workspace';
import { sayStep } from './say';
import { privateValues, reportLines } from './seal';

/**
 * What a run or a look around leaves behind as an issue: one wording and one key, whether it was
 * started from the Lab, the command line or an AI assistant. No value typed for a secret field goes in.
 */

export type NewIssue = Omit<Issue, 'id' | 'count' | 'firstSeen' | 'lastSeen' | 'status'>;
export type SecretField = (name: string) => boolean;

/** The app being tested, as far as words need it. */
export interface About {
  profile: AppProfile;
  /** Is a field secret, by what is known of the app? */
  isSecret: SecretField;
}

/** By the map of the app when it knows the field, by its name when it does not. */
export const secretByName = (lexicon: Lexicon | undefined): SecretField => (field) => lexicon?.fields.some((f) => f.name === field && f.secret) ?? /pass|كلمة المرور|سري/i.test(field);

/** The steps that typed into a field the browser itself called secret. */
export const secretSteps = (run: RunResult | null | undefined): Set<string> => new Set(run?.attempts.flatMap((attempt) => attempt.steps.filter((record) => record.note.code === 'filled-secret').map((record) => record.stepId)));

/** A field is secret by its name, or because the driver met a secret field when it typed. */
export function secretFieldOf(about: About, test: TestCase, run?: RunResult | null): SecretField {
  const met = secretSteps(run);
  return (name) => about.isSecret(name) || test.steps.some((step) => step.kind === 'fill' && step.target.name === name && met.has(step.id));
}

/** Values this test types for secret fields. They stay in the test, so it can run again, and never go into a report or exported code. */
export const keptValues = (about: About, test: TestCase, run?: RunResult | null): string[] => privateValues(test, about.profile, secretFieldOf(about, test, run));

/** A step of a test in words, without any value the test types for a secret field, whichever step repeats it. */
export function tellStep(about: About, test: TestCase, step: Step, run?: RunResult | null): string {
  const own = step.kind === 'fill' && step.value !== '' && secretFieldOf(about, test, run)(step.target.name) ? [step.value] : [];
  return reportLines({ ...test, steps: [step] }, about.profile, [...new Set([...keptValues(about, test, run), ...own])])[0] ?? '';
}

/** An issue with every such value out of its words and out of its key. */
export function issueOf(about: About, test: TestCase, run: RunResult | null, issue: Pick<Issue, 'fingerprint' | 'kind' | 'what' | 'evidence' | 'expected' | 'address'>, steps: Step[] = test.steps, covers?: Pick<SavedTest, 'featureId' | 'requirementIds'>): NewIssue {
  const values = keptValues(about, test, run);
  const what = { code: issue.what.code, params: Object.fromEntries(Object.entries(issue.what.params).map(([name, text]) => [name, hideSecrets(text, values)])) };
  return {
    ...issue,
    ...(issue.evidence ? { evidence: issue.evidence.map((line) => hideSecrets(line, values)) } : {}),
    ...(issue.expected ? { expected: hideSecrets(issue.expected, values) } : {}),
    ...(issue.address ? { address: hideSecrets(issue.address, values) } : {}),
    ...(covers?.featureId ? { featureId: covers.featureId, requirementIds: [...(covers.requirementIds ?? [])] } : {}),
    what,
    fingerprint: hideSecrets(issue.fingerprint, values),
    appId: test.appId,
    locale: test.locale,
    steps: reportLines({ ...test, steps }, about.profile, values),
    testIds: [test.id],
  };
}

/** What the screen showed, as short lines. */
export const screenLines = (text: string): string[] => text.split('\n').map((line) => line.trim().slice(0, 300)).filter(Boolean).slice(0, 40);

/** The issue of a run whose verdict is "failed" because of the product. Any other verdict leaves none. */
export function failureIssue(about: About, test: TestCase, run: RunResult, covers?: Pick<SavedTest, 'featureId' | 'requirementIds'>): NewIssue | null {
  const { verdict } = run;
  if (verdict.result !== 'failed' || verdict.cause !== 'product-bug' || !verdict.failedStepId) return null;
  const index = test.steps.findIndex((s) => s.id === verdict.failedStepId);
  const step = test.steps[index];
  const record = run.attempts.find((a) => a.number === verdict.citedAttempt)?.steps.find((r) => r.stepId === verdict.failedStepId);
  if (!step || !record) return null;
  const fingerprint = `${test.appId}|${test.locale}|check|${stepSignature(step)}|${record.note.code}|${record.note.params.actual ?? ''}`;
  return issueOf(about, test, run, { fingerprint, kind: 'failed-check', what: record.note, expected: tellStep(about, test, step, run), evidence: screenLines(record.evidence.visibleText), address: record.evidence.url }, test.steps.slice(0, index + 1), covers);
}

const SEEN_ON = { en: 'Seen {count} time(s) on {pages} page(s): {list}', ar: 'انشاف {count} مرة في {pages} صفحة: {list}' } as const;

/** The issue of something exploring a website found. One cause is one issue: a few examples as evidence, and on how many pages it was seen. */
export function siteFindingIssue(about: About, locale: Locale, finding: Finding): NewIssue {
  const { profile } = about;
  const seen = finding.seenOn && finding.seenOn.length > 0 ? [SEEN_ON[locale].replace('{count}', String(finding.count ?? 1)).replace('{pages}', String(finding.pages ?? 1)).replace('{list}', () => finding.seenOn?.join('  ') ?? '')] : [];
  const steps = finding.path.map((step) => sayStep(profile, locale, { id: '', ...step } as Step, step.kind === 'fill' && about.isSecret(step.target.name)));
  return { fingerprint: `${profile.id}|finding|${finding.code}|${finding.detail}`, kind: 'finding', appId: profile.id, locale, what: { code: `finding-${finding.code}`, params: { detail: finding.detail } }, steps, evidence: [...finding.evidence, ...seen], basis: finding.basis, testIds: [] };
}

/** A project that was never explored still has one page: the address the user gave. */
export const bareProfile = (info: { id: string; name: string; startPath: string }): AppProfile => withSpokenNames({ id: info.id, names: { en: info.name, ar: info.name }, basePath: '', startPageId: 'home', pages: [{ id: 'home', route: info.startPath, names: { en: [info.name], ar: [info.name] } }], macros: [] });
