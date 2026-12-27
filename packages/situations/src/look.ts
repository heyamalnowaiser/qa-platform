import type { Driver, Evidence, RunResult, ValueSpec } from '@qa/core';
import type { Condition, Looked, Situation } from './model';

/** What an engine may offer beside the ordinary driver. It is asked for here, so the core and the phone engines stay as they are. */
export interface SituationSite {
  /** Does this label show this value right now, by the rule of a value check, without waiting? */
  valueNow?(label: string, expected: ValueSpec): Promise<boolean>;
}
/** The evidence of a step with what was looked for, by id, and whether each was on the screen. */
export type LookedEvidence = Evidence & { situations?: Record<string, boolean> };

const trim = (path: string): string => path.replace(/^\/+|\/+$/g, '').replace(/(^|\/)index\.html?$/i, '');

export function isOnPage(url: string, page: Extract<Condition, { kind: 'page' }>): boolean {
  const [before = '', ...rest] = url.split('#');
  const path = trim(before.split('?')[0] ?? '');
  const wanted = trim(page.path);
  if (path !== wanted && !(page.hash !== undefined && path.endsWith(`/${wanted}`)) && !(page.hash !== undefined && wanted === '')) return false;
  const hash = (rest.join('#').split('?')[0] ?? '').replace(/^!/, '');
  return page.hash === undefined ? !/^\//.test(hash) || trim(hash) === '' : trim(hash) === trim(page.hash);
}

/**
 * Makes a driver look for the situations each time it records what a step left on the screen. The answer goes into
 * that evidence. It only reads: no waiting, no press, and no verdict changes. Give it a driver of one run.
 */
export function lookFor<D extends Driver & SituationSite>(driver: D, situations: readonly Situation[]): D {
  const wanted = situations.flatMap((one) => (one.condition ? [{ id: one.id, condition: one.condition }] : []));
  if (wanted.length === 0) return driver;
  const capture = driver.capture.bind(driver);
  const holds = async (condition: Condition, evidence: Evidence): Promise<boolean | undefined> => {
    if (condition.kind === 'page') return isOnPage(evidence.url, condition);
    return condition.kind === 'text' ? driver.seesNow?.(condition.text) : driver.valueNow?.(condition.label, condition.expected);
  };
  driver.capture = async () => {
    const evidence: LookedEvidence = await capture();
    const seen: Record<string, boolean> = {};
    for (const { id, condition } of wanted) {
      // A page that was just left cannot be asked. That is no "not seen": the situation is then not in the list.
      const is = await holds(condition, evidence).catch(() => undefined);
      if (is !== undefined) seen[id] = is;
    }
    evidence.situations = seen;
    return evidence;
  };
  return driver;
}

/** What a finished run saw, over all its attempts. */
export function lookedIn(run: RunResult, stepIds: readonly string[]): Looked | undefined {
  const asked = new Set<string>();
  const met = new Map<string, number>();
  for (const record of run.attempts.flatMap((attempt) => attempt.steps)) {
    const step = stepIds.indexOf(record.stepId) + 1;
    for (const [id, seen] of Object.entries((record.evidence as LookedEvidence).situations ?? {})) {
      asked.add(id);
      if (seen && step > 0) met.set(id, Math.min(met.get(id) ?? Infinity, step));
    }
  }
  return asked.size > 0 ? { asked: [...asked], met: [...met].map(([id, step]) => ({ id, step })) } : undefined;
}
