/** Reads a unified diff. It is data: nothing in it is run, opened or followed, and no file is looked up. */

export interface Hunk {
  /** Line of the new file the hunk begins at. */
  start: number;
  /** The line git puts behind the second "@@": the last top-level line before the hunk. */
  section: string;
  lines: Array<{ op: '+' | '-' | ' '; text: string }>;
}

export interface ChangedFile {
  path: string;
  /** The old name of a renamed file. */
  from?: string;
  state: 'changed' | 'added' | 'deleted' | 'renamed';
  binary: boolean;
  hunks: Hunk[];
}

export const DIFF_MAX = 2_000_000;

/** `a/src/x` as git writes it; a name with odd letters stands in quotes with bytes as \ooo. */
function nameOf(raw: string): string | null {
  let name = (raw.split('\t', 1)[0] ?? '').trim();
  if (name === '/dev/null') return null;
  if (name.startsWith('"') && name.endsWith('"')) {
    const bytes: number[] = [];
    const inner = name.slice(1, -1);
    for (let i = 0; i < inner.length; i++) {
      const octal = /^\\([0-7]{3})/.exec(inner.slice(i));
      if (octal) {
        bytes.push(parseInt(octal[1] ?? '0', 8));
        i += 3;
      } else {
        if (inner[i] === '\\') i++;
        bytes.push(...new TextEncoder().encode(inner[i] ?? ''));
      }
    }
    name = new TextDecoder().decode(new Uint8Array(bytes));
  }
  return name.replace(/^[abciow]\//, '');
}

/** Null when it is not a diff that can be read to its end. Half a diff would hide the other half. */
export function parseDiff(text: string): ChangedFile[] | null {
  if (text.length > DIFF_MAX) return null;
  const files: ChangedFile[] = [];
  let file: ChangedFile | null = null;
  let hunk: Hunk | null = null;
  let left = { old: 0, now: 0 };
  let begun = false;
  for (const line of text.split(/\r?\n/)) {
    if (hunk && (left.old > 0 || left.now > 0)) {
      const op = line[0];
      if (op === '\\') continue;
      // Some editors cut the space of an empty line.
      if (op !== '+' && op !== '-' && op !== ' ' && line !== '') return null;
      const kind = op === '+' || op === '-' ? op : ' ';
      if (kind !== '+') left.old--;
      if (kind !== '-') left.now--;
      if (left.old < 0 || left.now < 0) return null;
      hunk.lines.push({ op: kind, text: line.slice(1) });
      continue;
    }
    if (/^diff --(cc|combined) /.test(line)) return null;
    if (line.startsWith('diff --git ')) {
      const names = /^diff --git ("(?:[^"\\]|\\.)*"|a\/.*?) ("(?:[^"\\]|\\.)*"|b\/.*)$/.exec(line);
      const path = names && nameOf(names[2] ?? '');
      if (!path) return null;
      file = { path, state: 'changed', binary: false, hunks: [] };
      files.push(file);
      hunk = null;
      begun = false;
      continue;
    }
    if (line.startsWith('--- ')) {
      const from = nameOf(line.slice(4));
      // A plain diff has no "diff --git" line: each "---" begins a file.
      if (!file || begun) {
        file = { path: from ?? '', state: from === null ? 'added' : 'changed', binary: false, hunks: [] };
        files.push(file);
      } else if (from === null) file.state = 'added';
      begun = true;
      hunk = null;
      continue;
    }
    if (!file) continue;
    if (line.startsWith('+++ ')) {
      const to = nameOf(line.slice(4));
      if (to === null) file.state = 'deleted';
      else file.path = to;
    } else if (line.startsWith('new file')) file.state = 'added';
    else if (line.startsWith('deleted file')) file.state = 'deleted';
    else if (line.startsWith('rename from ') || line.startsWith('copy from ')) {
      const from = nameOf(line.replace(/^(rename|copy) from /, ''));
      if (from) file.from = from;
      file.state = 'renamed';
    } else if (line.startsWith('Binary files ') || line.startsWith('GIT binary patch')) file.binary = true;
    else {
      const head = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/.exec(line);
      if (head) {
        left = { old: Number(head[1] ?? 1), now: Number(head[3] ?? 1) };
        hunk = { start: Number(head[2]), section: head[4] ?? '', lines: [] };
        file.hunks.push(hunk);
      } else if (line.startsWith('@@')) return null;
    }
  }
  if (left.old > 0 || left.now > 0) return null;
  if (files.length === 0 || files.some((one) => one.path === '')) return null;
  return files;
}
