import { CRITIC_MAX_LINES, type CriticLine, type Critique, type Finding } from './model';
import { judgeBounds, judgePair, statementsOf } from './pairs';
import { judgeLine } from './single';
import { lineOf, wordsOf } from './text';

/** Text as it was pasted, one requirement per line. Bullets and numbers in front are not part of it. */
export function linesOf(text: string): CriticLine[] {
  return text
    .split(/\r?\n/)
    .map((raw) => raw.replace(/^\s*(?:[-*\u2022\u25CF\u25AA]\s+|\(?[\d\u0660-\u0669]{1,3}[.)\u066B-]\s+|#+\s+)*/u, '').trim())
    .flatMap((words, i) => (words === '' ? [] : [{ id: String(i + 1), text: words }]))
    .slice(0, CRITIC_MAX_LINES);
}

/** Reads the requirements by rules. The same text always gives the same findings; nothing is changed. */
export function criticize(given: readonly CriticLine[]): Critique {
  const lines = given.slice(0, CRITIC_MAX_LINES).map((one) => lineOf(one.id, one.text));
  // A heading holds no sentence. It is not judged, and the page says so.
  const heading = (norm: string, count: number): boolean => count < 2 || (/:\s*$/.test(norm) && count <= 8);
  const read = lines.filter((line) => !heading(line.norm, wordsOf(line).length));
  const findings: Finding[] = [];
  const about = read.map(statementsOf);
  read.forEach((line, i) => {
    findings.push(...judgeLine(line, read));
    const own = about[i] ?? [];
    for (const one of own) {
      const bounds = judgeBounds(one);
      if (bounds) findings.push(bounds);
    }
    // Two lines are held against each other statement by statement; one disagreement between them is enough to say.
    for (const other of about.slice(i + 1)) {
      const clash = own.flatMap((x) => other.map((y) => judgePair(x, y))).find((one) => one !== null);
      if (clash) findings.push(clash);
    }
  });
  const kept = new Set(read.map((line) => line.id));
  return { findings, read: [...kept], skipped: lines.filter((line) => !kept.has(line.id)).map((line) => line.id) };
}
