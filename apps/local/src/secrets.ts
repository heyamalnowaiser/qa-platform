import { hideSecrets, type Step, type TestCase } from '@qa/core';

/**
 * A value the user marked "ask every run" is never kept. It arrives beside the test for one run,
 * goes into a copy of the test that only the browser driver sees, and is gone when the run ends.
 * The test that is stored, sent back, logged or exported holds an empty value in its place.
 */

const asks = (step: Step): boolean => step.kind === 'fill' && step.secret === 'ask';

/** The run's secret values by step id. Not ok when a step that asks for one did not get a usable one. */
export function runSecrets(value: unknown, steps: readonly Step[]): { ok: true; values: Map<string, string> } | { ok: false } {
  const given = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const values = new Map<string, string>();
  for (const step of steps) {
    if (!asks(step)) continue;
    const one = given[step.id];
    if (typeof one !== 'string' || one.length > 2000) return { ok: false };
    values.set(step.id, one);
  }
  return { ok: true, values };
}

/** Values for the command line and MCP, from the environment only (QA_SECRET_S3): a command line is kept in the shell's history. */
export const secretsFromEnv = (): Record<string, string> => Object.fromEntries(Object.entries(process.env).flatMap(([name, value]) => (/^QA_SECRET_\w+$/i.test(name) && value ? [[name.slice('QA_SECRET_'.length).toLowerCase(), value]] : [])));

/** The name of one test's own value in the environment, without the start they all have: "T_1A2B_S3". */
const ownName = (testId: string, stepId: string): string => `${testId}_${stepId}`.replace(/\W/g, '_');
const stepsAsking = (test: TestCase): string[] => test.steps.filter(asks).map((step) => step.id);

/**
 * This test's values out of the environment, by step id. A value named after the test goes before one named after the step only.
 * When tests run together, "S3" may be the right password in one and the wrong one, on purpose, in the next. So a value named
 * after the step only is used for one of them at most; `unsure` names the variables that would settle it.
 */
export function secretsFor(test: TestCase, together: readonly TestCase[], given: Readonly<Record<string, string>>): { values: Record<string, string>; unsure: string[] } {
  const own = (testId: string, stepId: string): string | undefined => given[ownName(testId, stepId).toLowerCase()];
  const values: Record<string, string> = {};
  const unsure: string[] = [];
  for (const stepId of stepsAsking(test)) {
    const mine = own(test.id, stepId);
    const shared = given[stepId.toLowerCase()];
    const others = together.some((other) => other.id !== test.id && stepsAsking(other).includes(stepId) && own(other.id, stepId) === undefined);
    if (mine !== undefined) values[stepId] = mine;
    else if (shared !== undefined && others) unsure.push(`QA_SECRET_${ownName(test.id, stepId).toUpperCase()}`);
    else if (shared !== undefined) values[stepId] = shared;
  }
  return { values, unsure };
}

/** A copy of the test for the browser driver, with this run's values in place. */
export function withSecrets(test: TestCase, values: ReadonlyMap<string, string>): TestCase {
  return { ...test, steps: test.steps.map((step) => (asks(step) && step.kind === 'fill' ? { ...step, value: values.get(step.id) ?? '' } : step)) };
}

/** Anything about to be written to disk: a step that asks for its value never carries one, wherever it sits. */
export function scrubStored<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => scrubStored(item as unknown)) as T;
  if (typeof value !== 'object' || value === null) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = scrubStored(item);
  if (out.kind === 'fill' && out.secret === 'ask') out.value = '';
  return out as T;
}

/** Words the platform itself wrote: a verdict, a status, a code, an id. A secret like "passed" must not rewrite them. */
const OWN_WORDS = new Set(['type', 'kind', 'status', 'code', 'result', 'reason', 'cause', 'outcome', 'id', 'stepId', 'testId', 'appId', 'pageId', 'failedStepId', 'evidenceStepIds', 'strategy', 'role', 'driver', 'locale', 'secret', 'pictureLeftOut', 'persona', 'way', 'engine']);

/**
 * The last sweep before a run's result is sent or saved: a run-only value is hidden in every text,
 * wherever it sits (an error message that quotes what was typed, a page that printed it back) and
 * in whatever form (see hideSecrets in @qa/core).
 * The driver already masks what it gathers; this is the net under it. Pictures are left as they are.
 */
export function hideEverywhere<T>(value: T, secrets: Iterable<string>): T {
  const hide = [...secrets].filter((secret) => secret !== '');
  if (hide.length === 0) return value;
  const walk = (item: unknown): unknown => {
    if (typeof item === 'string') return item.startsWith('data:image/') ? item : hideSecrets(item, hide);
    if (Array.isArray(item)) return item.map(walk);
    if (typeof item !== 'object' || item === null) return item;
    return Object.fromEntries(Object.entries(item).map(([key, inner]) => [key, OWN_WORDS.has(key) ? inner : walk(inner)]));
  };
  return walk(value) as T;
}
