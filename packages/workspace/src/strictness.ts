import { hideSecrets, secretsIn, type TestCase } from '@qa/core';
import { newId } from './manual';
import type { SavedTest, Workspace } from './workspace';

/**
 * How strict the saved tests are, written down at every change of the saved work. A test is always compared with the
 * strictest state that a person has not let go of, so a check cannot disappear in small steps either. Whatever gets
 * weaker stays open until a person accepts it, or until the test is as strict as before.
 */

/** exact: a value was compared. shown: a text must be there. absent: a text must not be there. */
export type CheckLevel = 'exact' | 'shown' | 'absent';
export interface CheckMark {
  level: CheckLevel;
  text: string;
}
export interface Strictness {
  /** Not run automatically: kept as an idea to test by hand. */
  skipped: boolean;
  checks: CheckMark[];
}
export const DROPS = ['removed', 'skipped', 'fewer-checks', 'less-specific', 'only-absence'] as const;
export type Drop = (typeof DROPS)[number];

export interface Totals {
  tests: number;
  skipped: number;
  checks: number;
  exact: number;
  absent: number;
  /** Tests that run and only look for what must not be there. */
  onlyAbsent: number;
}
export interface StrictEntry {
  id: string;
  at: number;
  appId: string;
  testId: string;
  title: string;
  /** start: the test was there before the ledger, so nobody knows how strict it once was. */
  kind: 'start' | 'new' | 'change' | 'drop' | 'back';
  was: Strictness | null;
  /** Null when the test is gone. */
  now: Strictness | null;
  drops: Drop[];
  /** When a person accepted the drop. */
  acceptedAt?: number;
  /** The whole suite of this app after the change. */
  suite: Totals;
}
export interface Ledger {
  /** Per test: what it is measured against. */
  base: Record<string, { appId: string; title: string; is: Strictness }>;
  log: StrictEntry[];
}

export const LEDGER_KEPT = 500;
export const emptyLedger = (): Ledger => ({ base: {}, log: [] });

export function strictnessOf(test: TestCase, type: SavedTest['type']): Strictness {
  const hide = secretsIn(test.steps).filter((value) => value.trim() !== '');
  const mark = (level: CheckLevel, text: string): CheckMark => ({ level, text: hideSecrets(text, hide).slice(0, 300) });
  const checks = test.steps.flatMap((step): CheckMark[] => {
    if (step.kind === 'expectValue') return [mark('exact', `${step.label}: ${step.expected.number ?? step.expected.text ?? ''}${step.expected.unit ? ` ${step.expected.unit}` : ''}`)];
    if (step.kind === 'expectVisible') return [mark('shown', step.text)];
    if (step.kind === 'expectHidden') return [mark('absent', step.text)];
    return [];
  });
  return { skipped: type !== 'automation', checks };
}

const RANK: Record<CheckLevel, number> = { exact: 2, shown: 1, absent: 0 };
const same = (a: CheckMark, b: CheckMark): boolean => a.level === b.level && a.text === b.text;
const flat = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();
/** A lower kind of check, or a shorter piece of the same text. Other words of the same kind are a change, not a drop. */
const weaker = (now: CheckMark, was: CheckMark): boolean => RANK[now.level] < RANK[was.level] || (now.level === 'shown' && was.level === 'shown' && flat(now.text) !== flat(was.text) && flat(was.text).includes(flat(now.text)));
const onlyAbsent = (one: Strictness): boolean => one.checks.length > 0 && one.checks.every((check) => check.level === 'absent');

export function dropsBetween(was: Strictness, now: Strictness | null): Drop[] {
  if (!now) return ['removed'];
  const drops = new Set<Drop>();
  if (now.skipped && !was.skipped) drops.add('skipped');
  if (now.checks.length < was.checks.length) drops.add('fewer-checks');
  const added = [...now.checks];
  const gone = was.checks.filter((check) => {
    const at = added.findIndex((one) => same(one, check));
    if (at !== -1) added.splice(at, 1);
    return at === -1;
  });
  // What went is set against what came: first a piece of the same text, then the strictest that is left.
  for (const check of gone.sort((a, b) => RANK[b.level] - RANK[a.level])) {
    if (added.length === 0) break;
    added.sort((a, b) => RANK[b.level] - RANK[a.level]);
    const piece = added.findIndex((one) => flat(check.text).includes(flat(one.text)) || flat(one.text).includes(flat(check.text)));
    const [other] = added.splice(piece === -1 ? 0 : piece, 1);
    if (other && weaker(other, check)) drops.add('less-specific');
  }
  if (onlyAbsent(now) && !onlyAbsent(was)) drops.add('only-absence');
  return DROPS.filter((one) => drops.has(one));
}

export function totalsOf(tests: readonly SavedTest[], appId: string): Totals {
  const all = tests.filter((one) => one.appId === appId).map((one) => strictnessOf(one.test, one.type));
  const live = all.filter((one) => !one.skipped);
  const checks = live.flatMap((one) => one.checks);
  return { tests: all.length, skipped: all.length - live.length, checks: checks.length, exact: checks.filter((one) => one.level === 'exact').length, absent: checks.filter((one) => one.level === 'absent').length, onlyAbsent: live.filter(onlyAbsent).length };
}

const equal = (a: Strictness, b: Strictness): boolean => JSON.stringify(a) === JSON.stringify(b);
export const isOpenDrop = (entry: StrictEntry): boolean => entry.kind === 'drop' && entry.acceptedAt === undefined;
export const openDrops = (ws: Pick<Workspace, 'ledger'>, appId: string): StrictEntry[] => ws.ledger.log.filter((one) => one.appId === appId && isOpenDrop(one));

/** Old entries go first; one that waits for a person never goes. */
function trimmed(log: StrictEntry[]): StrictEntry[] {
  let extra = log.length - LEDGER_KEPT;
  return extra <= 0 ? log : log.filter((one) => isOpenDrop(one) || extra-- <= 0);
}

/** Brings the ledger up to the saved work. `start`: the tests that are not in it yet were there before it. */
export function follow(ws: Pick<Workspace, 'tests' | 'ledger'>, at: number, start = false): void {
  const { base } = ws.ledger;
  const seen = new Set<string>();
  const write = (entry: Omit<StrictEntry, 'id' | 'at' | 'suite'>): void => {
    // A drop that is still open is one drop, however many steps it takes.
    ws.ledger.log = ws.ledger.log.filter((one) => !(one.testId === entry.testId && isOpenDrop(one)));
    ws.ledger.log.push({ id: newId('d'), at, ...entry, suite: totalsOf(ws.tests, entry.appId) });
  };
  for (const saved of ws.tests) {
    seen.add(saved.id);
    const now = strictnessOf(saved.test, saved.type);
    const title = hideSecrets(saved.title, secretsIn(saved.test.steps).filter((value) => value.trim() !== '')).slice(0, 300);
    const known = Object.hasOwn(base, saved.id) ? base[saved.id] : undefined;
    const about = { appId: saved.appId, testId: saved.id, title };
    if (!known) {
      base[saved.id] = { appId: saved.appId, title, is: now };
      write({ ...about, kind: start ? 'start' : 'new', was: null, now, drops: [] });
      continue;
    }
    known.title = title;
    const open = ws.ledger.log.find((one) => one.testId === saved.id && isOpenDrop(one));
    if (equal(open?.now ?? known.is, now) && (!open || open.now)) continue;
    const drops = dropsBetween(known.is, now);
    if (drops.length > 0) write({ ...about, kind: 'drop', was: known.is, now, drops });
    else {
      write({ ...about, kind: open ? 'back' : 'change', was: known.is, now, drops: [] });
      known.is = now;
    }
  }
  for (const [testId, known] of Object.entries(base)) {
    if (seen.has(testId) || ws.ledger.log.some((one) => one.testId === testId && isOpenDrop(one) && one.now === null)) continue;
    write({ appId: known.appId, testId, title: known.title, kind: 'drop', was: known.is, now: null, drops: ['removed'] });
  }
  ws.ledger.log = trimmed(ws.ledger.log);
}

/** A person says that the drop is right. From then on the test is measured against what it is now. */
export function acceptDrop(ledger: Ledger, id: string, at: number): boolean {
  const entry = ledger.log.find((one) => one.id === id && isOpenDrop(one));
  if (!entry) return false;
  entry.acceptedAt = at;
  const known = ledger.base[entry.testId];
  if (!entry.now) delete ledger.base[entry.testId];
  else if (known) known.is = entry.now;
  return true;
}

/* ---------- Reading it back ---------- */

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const time = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parseStrictness(v: unknown): Strictness | null {
  if (!isObject(v) || typeof v.skipped !== 'boolean' || !Array.isArray(v.checks) || v.checks.length > 200) return null;
  const checks = (v.checks as unknown[]).flatMap((one): CheckMark[] => (isObject(one) && typeof one.level === 'string' && Object.hasOwn(RANK, one.level) && text(one.text, 300) ? [{ level: one.level as CheckLevel, text: one.text }] : []));
  return checks.length === v.checks.length ? { skipped: v.skipped, checks } : null;
}
const KINDS = ['start', 'new', 'change', 'drop', 'back'] as const;
const COUNTS = ['tests', 'skipped', 'checks', 'exact', 'absent', 'onlyAbsent'] as const;

export function parseLedger(v: unknown): Ledger {
  const out = emptyLedger();
  if (!isObject(v)) return out;
  if (isObject(v.base)) {
    for (const [id, one] of Object.entries(v.base)) {
      const is = isObject(one) ? parseStrictness(one.is) : null;
      if (is && isObject(one) && id.length <= 80 && text(one.appId, 80) && text(one.title, 300)) out.base[id] = { appId: one.appId, title: one.title, is };
    }
  }
  for (const one of Array.isArray(v.log) ? (v.log as unknown[]) : []) {
    if (!isObject(one) || !text(one.id, 80) || !time(one.at) || !text(one.appId, 80) || !text(one.testId, 80) || !text(one.title, 300) || !isObject(one.suite)) continue;
    const kind = KINDS.find((each) => each === one.kind);
    const [was, now] = [parseStrictness(one.was), parseStrictness(one.now)];
    const suite = one.suite;
    if (!kind || (one.was !== null && !was) || (one.now !== null && !now) || !COUNTS.every((key) => count(suite[key]))) continue;
    const drops = Array.isArray(one.drops) ? DROPS.filter((each) => (one.drops as unknown[]).includes(each)) : [];
    if ((kind === 'drop') !== drops.length > 0) continue;
    out.log.push({ id: one.id, at: one.at, appId: one.appId, testId: one.testId, title: one.title, kind, was, now, drops, ...(time(one.acceptedAt) ? { acceptedAt: one.acceptedAt } : {}), suite: Object.fromEntries(COUNTS.map((key) => [key, suite[key]])) as unknown as Totals });
  }
  out.log = trimmed(out.log.sort((a, b) => a.at - b.at));
  return out;
}
