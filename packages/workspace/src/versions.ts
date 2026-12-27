/**
 * Which version of the app is installed. The platform cannot see that, so a person says it, and from that
 * moment on every result belongs to that version. What was recorded before the first word is of an unknown one.
 */
export interface VersionMark {
  /** As the person calls it: "2.4.1", "Tuesday's build". */
  name: string;
  at: number;
}

export type Versions = Record<string, VersionMark[]>;
export const VERSIONS_KEPT = 50;
export const VERSION_MAX = 80;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const cleanVersion = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, VERSION_MAX);

export function parseVersions(v: unknown): Versions {
  if (!isObject(v)) return {};
  const out: Versions = {};
  for (const [appId, list] of Object.entries(v)) {
    if (appId.length > 80 || !Array.isArray(list)) continue;
    const marks = (list as unknown[]).flatMap((one): VersionMark[] => (isObject(one) && typeof one.name === 'string' && cleanVersion(one.name) !== '' && typeof one.at === 'number' && Number.isFinite(one.at) ? [{ name: cleanVersion(one.name), at: one.at }] : []));
    if (marks.length > 0) out[appId] = marks.sort((a, b) => a.at - b.at).slice(-VERSIONS_KEPT);
  }
  return out;
}

export const versionNow = (ws: { versions: Versions }, appId: string): VersionMark | null => ws.versions[appId]?.at(-1) ?? null;

/** The version that was installed at a moment, as far as anybody said. */
export const versionAt = (ws: { versions: Versions }, appId: string, at: number): VersionMark | null => ws.versions[appId]?.findLast((one) => one.at <= at) ?? null;
