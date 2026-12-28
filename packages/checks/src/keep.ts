import type { CheckResult } from './model';

/** Check results kept. */
export const CHECKS_KEPT = 300;

const placeOf = (one: CheckResult): string => JSON.stringify([one.appId, one.kind, one.address, one.width]);
/** The same check again: the same kind on the same page and width, and for an API check the same expectation. */
const keyOf = (one: CheckResult): string => placeOf(one) + (one.expected ? JSON.stringify([one.expected.status, one.expected.contains ?? null, one.expected.field ?? null, one.expected.equals ?? null]) : '');

/** The newest result of each check, by the time it was made: work from the command line can arrive late. */
export function newestChecks(checks: readonly CheckResult[]): CheckResult[] {
  const last = new Map<string, CheckResult>();
  for (const one of checks) {
    const known = last.get(keyOf(one));
    if (!known || one.at >= known.at) last.set(keyOf(one), one);
  }
  const all = [...last.values()];
  // An API check saved before its expectation was written down: nobody can say which one it was, so any newer one takes its place.
  return all.filter((one) => one.kind !== 'api' || one.expected || !all.some((other) => other.expected && other.at >= one.at && placeOf(other) === placeOf(one)));
}

/**
 * The list cut to its size, oldest first. The newest result of a check stays when it is no pass, however old it is:
 * dropping it would turn a known failure into silence.
 */
export function keepChecks(checks: readonly CheckResult[], most = CHECKS_KEPT): CheckResult[] {
  if (checks.length <= most) return [...checks];
  const stays = new Set(newestChecks(checks).filter((one) => one.result !== 'passed'));
  const goes = new Set(checks.filter((one) => !stays.has(one)).sort((a, b) => a.at - b.at).slice(0, checks.length - most));
  return checks.filter((one) => !goes.has(one));
}
