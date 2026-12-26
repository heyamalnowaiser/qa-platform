import { criticize } from './critic';
import { FINDING_KINDS, type Finding, type FindingKind } from './model';

/** A set of requirements whose problems are known beforehand. */
export interface KnownProblem {
  kind: FindingKind;
  line: number;
  words: string;
  line2?: number;
  words2?: string;
}
export interface KnownSet {
  id: string;
  locale: 'en' | 'ar';
  lines: string[];
  problems: KnownProblem[];
}
export interface Score {
  sets: number;
  lines: number;
  problems: Record<FindingKind, number>;
  found: Record<FindingKind, number>;
  /** Findings that match no known problem, whatever their kind. */
  falseAlarms: Record<FindingKind, number>;
  /** Sets without any problem, and how many of them got a finding all the same. */
  clean: number;
  cleanAlarmed: number;
  missed: string[];
  wrong: string[];
}

const near = (a: string, b: string): boolean => {
  const plain = (text: string): string => text.toLowerCase().replace(/\s+/g, ' ').trim();
  return plain(a).includes(plain(b)) || plain(b).includes(plain(a));
};
/** Found means: the same kind, on the same line, about the same words. For a conflict both lines have to be the right ones. */
function matches(finding: Finding, known: KnownProblem): boolean {
  if (finding.kind !== known.kind) return false;
  const lines = finding.quotes.map((quote) => Number(quote.line));
  if (known.kind !== 'conflict') return lines[0] === known.line && near(finding.quotes[0]?.words ?? '', known.words);
  const wanted = new Set([known.line, known.line2 ?? known.line]);
  return lines.every((line) => wanted.has(line)) && [...wanted].every((line) => lines.includes(line));
}

export function scoreSets(sets: readonly KnownSet[]): Score {
  const zero = (): Record<FindingKind, number> => Object.fromEntries(FINDING_KINDS.map((kind) => [kind, 0])) as Record<FindingKind, number>;
  const score: Score = { sets: sets.length, lines: 0, problems: zero(), found: zero(), falseAlarms: zero(), clean: 0, cleanAlarmed: 0, missed: [], wrong: [] };
  for (const set of sets) {
    const { findings } = criticize(set.lines.map((text, i) => ({ id: String(i), text })));
    score.lines += set.lines.length;
    for (const known of set.problems) {
      score.problems[known.kind]++;
      if (findings.some((one) => matches(one, known))) score.found[known.kind]++;
      else score.missed.push(`${set.id} ${known.kind}: ${known.words}${known.words2 ? ` <> ${known.words2}` : ''}`);
    }
    const alarms = findings.filter((one) => !set.problems.some((known) => matches(one, known)));
    for (const one of alarms) {
      score.falseAlarms[one.kind]++;
      score.wrong.push(`${set.id} ${one.rule}: ${one.quotes.map((quote) => quote.words).join(' <> ')}`);
    }
    if (set.problems.length === 0) {
      score.clean++;
      if (alarms.length > 0) score.cleanAlarmed++;
    }
  }
  return score;
}
