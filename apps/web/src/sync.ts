import { describeValue, type AppProfile, type Locale, type Step, type TestCase } from '@qa/core';
import type { CodeStep, ParsedCode } from '@qa/codegen';
import { understand, type DraftStep, type GlossaryEntry, type Lexicon } from '@qa/language';

/**
 * The two views of one test: plain language and code. Each step has one
 * canonical sentence that the language engine reads back to the same step,
 * so an edit on either side can be turned into a proposal for the other.
 */

const MASK = '\u2022\u2022\u2022\u2022\u2022\u2022';

function pageName(profile: AppProfile, pageId: string, locale: Locale): string {
  return profile.pages.find((p) => p.id === pageId)?.names[locale][0] ?? pageId;
}

/** A step in the reader's language. With `mask`, a secret value is never printed. */
export function sayStep(profile: AppProfile, locale: Locale, step: Step, mask = false): string {
  const ar = locale === 'ar';
  switch (step.kind) {
    case 'open': {
      const name = pageName(profile, step.pageId, locale);
      return ar ? `افتح صفحة ${name}` : `Open the ${name} page`;
    }
    case 'click':
      return ar ? `اضغط "${step.target.name}"` : `Click "${step.target.name}"`;
    case 'fill': {
      const value = mask ? MASK : step.value;
      return ar ? `اكتب "${value}" في "${step.target.name}"` : `Type "${value}" in "${step.target.name}"`;
    }
    case 'expectVisible':
      return ar ? `تحقق أن "${step.text}" ظاهر` : `Check that "${step.text}" is visible`;
    case 'expectHidden':
      return ar ? `تحقق أن "${step.text}" غير ظاهر` : `Check that "${step.text}" is not visible`;
    case 'expectValue':
      return ar ? `تحقق أن ${step.label} ${describeValue(step.expected)}` : `Check that the ${step.label} is ${describeValue(step.expected)}`;
    case 'observe':
      return ar ? 'شوف وش يصير' : 'See what happens';
    default:
      // A step only a phone knows. The Lab never makes one; it is shown as it was written.
      return step.source;
  }
}

export function planLines(test: TestCase, profile: AppProfile): string[] {
  return test.steps.map((step) => sayStep(profile, test.locale, step));
}

export interface Problem {
  line: number;
  text: string;
}

export interface Proposal {
  steps: Step[];
  problems: Problem[];
}

function renumber(steps: DraftStep[]): Step[] {
  return steps.map((step, i) => ({ ...step, id: `s${i + 1}` }) as Step);
}

/** Reads an edited plain-language plan, one step per line. Lines that were not touched keep their step. */
export function stepsFromPlan(text: string, test: TestCase, profile: AppProfile, lexicon?: Lexicon, glossary: readonly GlossaryEntry[] = []): Proposal {
  const original = new Map<string, Step[]>();
  for (const step of test.steps) {
    const line = sayStep(profile, test.locale, step);
    original.set(line, [...(original.get(line) ?? []), step]);
  }
  const steps: DraftStep[] = [];
  const problems: Problem[] = [];
  for (const [index, raw] of text.split('\n').entries()) {
    const line = raw.trim();
    if (!line) continue;
    const kept = original.get(line)?.shift();
    if (kept) {
      steps.push(kept);
      continue;
    }
    const context = { profile, locale: test.locale, glossary, ...(lexicon ? { lexicon } : {}) };
    const u = understand(line, context);
    if (u.kind !== 'test' || !u.ready || u.needsConfirm) {
      problems.push({ line: index + 1, text: line });
      continue;
    }
    // A line is read on its own, so it may open the page a value lives on. Skip that when we are already there.
    const here = steps.findLast((s) => s.kind === 'open');
    for (const part of u.parts) {
      if (part.status !== 'ok') continue;
      const inferred = part.matches.some((m) => m.how === 'inferred');
      steps.push(...part.steps.filter((s) => !(inferred && s.kind === 'open' && here?.kind === 'open' && here.pageId === s.pageId)));
    }
  }
  return { steps: renumber(steps), problems };
}

/** Turns steps read from edited code into real steps. A page address that the profile does not know is a problem. */
export function stepsFromCode(parsed: ParsedCode, test: TestCase, profile: AppProfile): Proposal {
  const problems: Problem[] = [...parsed.problems];
  const steps: DraftStep[] = [];
  const say = (step: DraftStep): string => sayStep(profile, test.locale, { ...step, id: '' } as Step);
  for (const item of parsed.steps) {
    const made = fromCode(item, test, profile);
    if (!made) problems.push({ line: 0, text: item.kind === 'open' ? item.path : item.kind });
    else steps.push(item.kind === 'keep' ? made : { ...made, source: say(made) });
  }
  return { steps: renumber(steps), problems };
}

function fromCode(item: CodeStep, test: TestCase, profile: AppProfile): DraftStep | null {
  const source = '';
  switch (item.kind) {
    case 'keep':
      return item.from;
    case 'open': {
      const query = profile.localeQuery ? `?${profile.localeQuery}=${test.locale}` : '';
      const page = profile.pages.find((p) => `${profile.basePath}${query}${p.route}` === item.path);
      return page ? { kind: 'open', source, pageId: page.id, path: item.path } : null;
    }
    case 'click':
      return { kind: 'click', source, target: { name: item.name } };
    case 'fill':
      return { kind: 'fill', source, target: { name: item.name }, value: item.value };
    case 'expectVisible':
      return { kind: 'expectVisible', source, text: item.text };
    case 'expectHidden':
      return { kind: 'expectHidden', source, text: item.text };
  }
}

export interface DiffLine {
  op: 'same' | 'add' | 'remove';
  text: string;
}

/** A plain line diff (longest common subsequence). Small inputs only: a test has a handful of lines. */
export function diffLines(before: string[], after: string[]): DiffLine[] {
  const n = before.length;
  const m = after.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const row = lcs[i];
      if (row) row[j] = before[i] === after[j] ? (lcs[i + 1]?.[j + 1] ?? 0) + 1 : Math.max(lcs[i + 1]?.[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      out.push({ op: 'same', text: before[i] ?? '' });
      i++;
      j++;
    } else if ((lcs[i + 1]?.[j] ?? 0) >= (lcs[i]?.[j + 1] ?? 0)) out.push({ op: 'remove', text: before[i++] ?? '' });
    else out.push({ op: 'add', text: after[j++] ?? '' });
  }
  while (i < n) out.push({ op: 'remove', text: before[i++] ?? '' });
  while (j < m) out.push({ op: 'add', text: after[j++] ?? '' });
  return out;
}

/** A test with new steps; its plain-language source becomes the canonical sentences. */
export function withSteps(test: TestCase, steps: Step[], profile: AppProfile): TestCase {
  const next = { ...test, steps };
  return { ...next, source: planLines(next, profile).join('\n') };
}
