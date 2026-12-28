import { HIDDEN, hideSecrets, isSecretName, secretsIn, type TestCase } from '@qa/core';
import { isPicture, isPictureId } from './pictures';
import { readWorkspace, type Workspace } from './workspace';

/**
 * Work that leaves the app. An export file may be mailed, uploaded or put in a shared folder, so no
 * password goes into it:
 *
 *  - The password of a demo account is written as a mark ("{{demo-password-1}}"). The app knows the
 *    account from its own profile, so importing the file puts it back and every test still runs.
 *  - Any other value typed into a password field is taken out; the imported test asks for it at each run.
 */

export interface ExportFile {
  text: string;
  /** How many tests will ask for a value after an import, because it was not written down. */
  asks: number;
}

const mark = (index: number): string => `{{demo-password-${index + 1}}}`;

/** Words the platform wrote itself: ids, kinds, addresses inside the site. A password such as "s1" or "demo" must not break them. */
const OWN_WORDS = new Set(['id', 'kind', 'type', 'status', 'result', 'reason', 'cause', 'code', 'appId', 'pageId', 'path', 'startPath', 'locale', 'strategy', 'role', 'basis', 'featureId', 'caseId', 'requirementIds', 'testIds', 'pictureId', 'pictureIds', 'issueId', 'fromTestId', 'scenarioId', 'priority', 'severity', 'secret', 'proof', 'testId', 'stepId', 'decision', 'review', 'persona', 'way', 'outcome', 'engine', 'typed']);
const SHORT = 4;

/** A long value is hidden wherever it shows; a very short one only where it stands alone or between quotes. */
function hideOwn(text: string, values: readonly string[]): string {
  const long = values.filter((value) => value.trim().length >= SHORT);
  const short = values.filter((value) => value.trim().length < SHORT);
  if (short.includes(text)) return HIDDEN;
  const quoted = short.reduce((out, value) => out.split(`"${value}"`).join(`"${HIDDEN}"`), text);
  return hideSecrets(quoted, long);
}

/** Applies a change to every text of a value, except the platform's own words. */
function mapTexts(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === 'string') return change(value);
  if (Array.isArray(value)) return value.map((item) => mapTexts(item, change));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, OWN_WORDS.has(key) ? item : mapTexts(item, change)]));
}

/**
 * Code a person edited and that could not be turned into steps is kept as they wrote it. What it types into a
 * password field is taken out, and with "known" also every typed value the test itself does not type: in a file
 * that leaves the app nobody can tell whether it is a password.
 */
export function codeWithoutSecrets(code: string, known?: ReadonlySet<string>): string {
  return code
    .split('\n')
    .map((line) => line.replace(/(\.(?:fill|type|pressSequentially)\(\s*)(['"`])((?:\\.|(?!\2)[^\\])*)\2/g, (whole, call: string, quote: string, value: string) => (value !== '' && (isSecretName(line.replace(value, '')) || (known && !known.has(value.replace(/\\(.)/g, '$1')))) ? `${call}${quote}${HIDDEN}${quote}` : whole)))
    .join('\n');
}

/** The values a test types into password fields. */
export const passwordsOf = (test: TestCase): string[] => secretsIn(test.steps).filter((value) => value.trim() !== '');

/** Every password known in this work: the demo accounts' and whatever a saved test types into a password field. */
export function knownPasswords(ws: Workspace, demo: readonly string[]): string[] {
  return [...new Set([...demo, ...ws.tests.flatMap((saved) => passwordsOf(saved.test))])];
}

/** `examples`: values the app's own profile offers for trying a password field (a wrong one, a made-up one). They are nobody's password. */
export function exportWorkspace(ws: Workspace, demo: readonly string[], pictures: Readonly<Record<string, string>> = {}, examples: readonly string[] = []): ExportFile {
  let asks = 0;
  const open = new Set([...demo, ...examples]);
  const own = knownPasswords(ws, []).filter((value) => !open.has(value));
  const copy = structuredClone(ws);
  // The visual check's pictures stay on this device, so nothing in the file may point at them.
  copy.baselines = {};
  for (const check of copy.checks) delete check.pictureIds;
  for (const saved of copy.tests) {
    const typed = passwordsOf(saved.test);
    let asked = false;
    saved.test.steps = saved.test.steps.map((step) => {
      if (step.kind !== 'fill' || !typed.includes(step.value) || open.has(step.value) || step.secret === 'dummy') return step;
      asked = true;
      return { ...step, value: '', secret: 'ask' };
    });
    if (asked) asks++;
    if (saved.customCode !== undefined) saved.customCode = codeWithoutSecrets(saved.customCode, new Set([...open, ...saved.test.steps.flatMap((step) => (step.kind === 'fill' ? [step.value] : []))]));
  }
  const dummies = new Set(ws.tests.flatMap((saved) => saved.test.steps.flatMap((step) => (step.kind === 'fill' && step.secret === 'dummy' ? [step.value] : []))));
  const hide = own.filter((value) => !dummies.has(value));
  const clean = mapTexts(copy, (text) => demo.reduce((out, value, index) => out.split(value).join(mark(index)), hideOwn(text, hide))) as Workspace;
  return { text: JSON.stringify(Object.keys(pictures).length > 0 ? { ...clean, pictures } : clean, null, 1), asks };
}

export interface ImportFile {
  workspace: Workspace;
  pictures: Record<string, string>;
  /** Things in the file that could not be read, so the person hears of them before anything is replaced. */
  lost: number;
}

/** Reads an export file, from this version or an older one. Null when it is not one. */
export function importWorkspace(raw: string, demo: readonly string[]): ImportFile | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const { pictures: given, ...rest } = data as Record<string, unknown>;
  const read = readWorkspace(JSON.stringify(mapTexts(rest, (text) => demo.reduce((out, value, index) => out.split(mark(index)).join(value), text))));
  if (!read) return null;
  const pictures: Record<string, string> = {};
  if (typeof given === 'object' && given !== null) for (const [id, picture] of Object.entries(given)) if (isPictureId(id) && isPicture(picture)) pictures[id] = picture;
  return { workspace: read.work, pictures, lost: read.lost };
}
