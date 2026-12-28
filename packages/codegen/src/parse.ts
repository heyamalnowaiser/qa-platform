import type { Step, TestCase } from '@qa/core';
import { generatePlaywright, HELPER_LINES, HIDDEN_HELPER_NAME, SEEN_HELPER_NAME } from './playwright';

/**
 * The way back: reads edited Playwright code and says which steps it now
 * describes. Only the statements this project generates are understood. Any
 * other line is reported, never guessed, so the user's code is not overwritten.
 */

/** A step read from code. `from` is the original step when the line was not changed. */
export type CodeStep =
  | { kind: 'open'; path: string; from?: Step }
  | { kind: 'click'; name: string; from?: Step }
  | { kind: 'fill'; name: string; value: string; from?: Step }
  | { kind: 'expectVisible'; text: string; from?: Step }
  | { kind: 'expectHidden'; text: string; from?: Step }
  | { kind: 'keep'; from: Step };

export interface CodeProblem {
  /** 1-based line number in the edited code. */
  line: number;
  text: string;
}

export interface ParsedCode {
  steps: CodeStep[];
  problems: CodeProblem[];
  /** True when the code is exactly what the generator would write for the original test. */
  unchanged: boolean;
}

const STR = String.raw`(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")`;

function unquote(single: string | undefined, double: string | undefined): string {
  const body = single ?? double ?? '';
  return body.replace(/\\(u2028|u2029|.)/g, (_m, c: string) => (c === 'n' ? '\n' : c === 'r' ? '\r' : c === 'u2028' ? '\u2028' : c === 'u2029' ? '\u2029' : c));
}

const OPTIONS = String.raw`(?:\s*,\s*\{[^}]*\})?`;
const PATTERNS: Array<{ re: RegExp; make: (m: RegExpMatchArray) => CodeStep }> = [
  { re: new RegExp(String.raw`^await page\.goto\(${STR}\);?$`), make: (m) => ({ kind: 'open', path: unquote(m[1], m[2]) }) },
  { re: new RegExp(String.raw`^await page\.getByRole\(['"](?:button|link|tab|menuitem|checkbox|radio|switch)['"]\s*,\s*\{\s*name:\s*${STR}[^}]*\}\)(?:\.nth\(\d+\)|\.first\(\))?\.click\(\);?$`), make: (m) => ({ kind: 'click', name: unquote(m[1], m[2]) }) },
  { re: new RegExp(String.raw`^await page\.getByRole\('button'\s*,\s*\{\s*name:\s*${STR}\s*\}\)\.or\(page\.getByRole\('link'\s*,\s*\{[^}]*\}\)\)\.first\(\)\.click\(\);?$`), make: (m) => ({ kind: 'click', name: unquote(m[1], m[2]) }) },
  { re: new RegExp(String.raw`^await page\.getBy(?:Label|Placeholder)\(${STR}${OPTIONS}\)(?:\.nth\(\d+\)|\.first\(\))?\.(?:fill|selectOption)\(${STR}\);?$`), make: (m) => ({ kind: 'fill', name: unquote(m[1], m[2]), value: unquote(m[3], m[4]) }) },
  { re: new RegExp(String.raw`^await page\.getByRole\(['"](?:combobox|listbox)['"]\s*,\s*\{\s*name:\s*${STR}[^}]*\}\)(?:\.nth\(\d+\)|\.first\(\))?\.selectOption\(${STR}\);?$`), make: (m) => ({ kind: 'fill', name: unquote(m[1], m[2]), value: unquote(m[3], m[4]) }) },
  { re: new RegExp(String.raw`^await page\.getBy(?:Label|Text)\(${STR}${OPTIONS}\)(?:\.nth\(\d+\)|\.first\(\))?\.(?:click\(\)|dispatchEvent\('click'\));?$`), make: (m) => ({ kind: 'click', name: unquote(m[1], m[2]) }) },
  { re: new RegExp(String.raw`^await expect\(page\.getByText\(${STR}${OPTIONS}\)(?:\.filter\(\{\s*visible:\s*true\s*\}\))?(?:\.first\(\))?\)\.toBeVisible\(\);?$`), make: (m) => ({ kind: 'expectVisible', text: unquote(m[1], m[2]) }) },
  { re: new RegExp(String.raw`^await ${HIDDEN_HELPER_NAME}\(page\s*,\s*${STR}(?:\s*,\s*\{.*\})?\);?$`), make: (m) => ({ kind: 'expectHidden', text: unquote(m[1], m[2]) }) },
  { re: new RegExp(String.raw`^await ${SEEN_HELPER_NAME}\(page\s*,\s*${STR}\);?$`), make: (m) => ({ kind: 'expectVisible', text: unquote(m[1], m[2]) }) },
  { re: new RegExp(String.raw`^await expect\(page\.getByText\(${STR}${OPTIONS}\)(?:\.filter\(\{\s*visible:\s*true\s*\}\))?(?:\.first\(\))?\)\.(?:toBeHidden|not\.toBeVisible)\(\);?$`), make: (m) => ({ kind: 'expectHidden', text: unquote(m[1], m[2]) }) },
];

export function parsePlaywright(edited: string, original: TestCase, originalCode: string): ParsedCode {
  const generated = generatePlaywright(original);
  // Lines of the original script, each tied to the step it came from.
  const known = new Map<string, Step[]>();
  for (const { stepId, line } of generated.stepLines) {
    const step = original.steps.find((s) => s.id === stepId);
    if (!step) continue;
    known.set(line, [...(known.get(line) ?? []), step]);
  }
  for (const { stepId, line } of linesOf(original, originalCode)) {
    const step = original.steps.find((s) => s.id === stepId);
    if (step && !known.has(line)) known.set(line, [step]);
  }
  const fixed = new Set(originalCode.split('\n').map((l) => l.trim()));
  const steps: CodeStep[] = [];
  const problems: CodeProblem[] = [];
  let inTest = false;
  let depth = 0;
  let first = true;
  for (const [index, raw] of edited.split('\n').entries()) {
    const line = raw.trim();
    if (!inTest) {
      if (/^test\(/.test(line)) {
        inTest = true;
        depth = 1;
      } else if (line && !line.startsWith('//') && !fixed.has(line)) problems.push({ line: index + 1, text: line });
      continue;
    }
    if (line === '});') {
      depth = 0;
      inTest = false;
      continue;
    }
    // The waits around a click or a check belong to that step; they are not steps of their own.
    if (!line || line.startsWith('//') || HELPER_LINES.has(line)) continue;
    const queue = known.get(line);
    const from = queue?.shift();
    if (from) {
      steps.push({ kind: 'keep', from });
      first = false;
      continue;
    }
    let made: CodeStep | null = null;
    for (const pattern of PATTERNS) {
      const m = line.match(pattern.re);
      if (m) {
        made = pattern.make(m);
        break;
      }
    }
    // The script always begins by opening the start address; that line is not a step.
    if (first && made?.kind === 'open' && made.path === original.startPath) {
      first = false;
      continue;
    }
    first = false;
    if (made) steps.push(made);
    else problems.push({ line: index + 1, text: line });
  }
  if (depth !== 0 || inTest) problems.push({ line: edited.split('\n').length, text: '});' });
  return { steps, problems, unchanged: edited.trim() === originalCode.trim() };
}

/** Which line of a given script belongs to which step, by position among the statement lines. */
function linesOf(test: TestCase, code: string): Array<{ stepId: string; line: string }> {
  const body = code.split('\n').map((l) => l.trim());
  const start = body.findIndex((l) => /^test\(/.test(l));
  const statements = body.slice(start + 1).filter((l) => l && !l.startsWith('//') && l !== '});' && !HELPER_LINES.has(l));
  const steps = test.steps.filter((s, i) => !(i === 0 && s.kind === 'open' && s.path === test.startPath) && s.kind !== 'observe');
  // statements[0] is the opening goto.
  return steps.flatMap((step, i) => {
    const line = statements[i + 1];
    return line ? [{ stepId: step.id, line }] : [];
  });
}
