import { stepsMark } from '@qa/proof';
import { describe, expect, it } from 'vitest';
import readXlsxFile, { readSheet } from 'read-excel-file/node';
import { emptyWorkspace, WorkspaceStore, type Issue, type Workspace } from '@qa/workspace';
import { bugReport } from './bug';
import { safeText, toCsv, toExcelCsv, type Sheet } from './sheet';
import { TABLE_IDS, workTables } from './tables';
import { toXlsx } from './xlsx';

const DANGEROUS = ['=1+1', '+966500000000', '-5 SAR', '@SUM(A1)', '\t=1+1', '\r=1', '  =HYPERLINK("https://x.test")', '\u200F=1+1', '\uFF1D1+1', '\uFEFF=1', '\n=2'];

/** A small CSV reader, written apart from the writer: it follows the CSV rules and nothing of ours. */
function readCsv(text: string, separator: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? '';
    if (quoted && c === '"' && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (quoted && c === '"') quoted = false;
    else if (quoted) cell += c;
    else if (c === '"' && cell === '') quoted = true;
    else if (c === separator || (c === '\r' && text[i + 1] === '\n')) {
      rows.at(-1)?.push(cell);
      cell = '';
      if (c === '\r') {
        rows.push([]);
        i++;
      }
    } else cell += c;
  }
  rows.pop();
  return rows;
}

const sheet = (rows: Sheet['rows']): Sheet => ({ name: 'جدول', columns: ['الحالة', 'ملاحظة'], rows });

describe('formula injection', () => {
  it('puts an apostrophe in front of every text a spreadsheet could run', () => {
    for (const text of DANGEROUS) expect(safeText(text)).toBe(`'${text}`);
    for (const text of ['سلة = 5', 'a+b', 'user@shop.test', '', '100', 'x -1']) expect(safeText(text)).toBe(text);
  });

  it('holds in the files that were written, for cells and for headings', async () => {
    const data: Sheet = { name: '=cmd', columns: ['=1+1', 'b'], rows: DANGEROUS.map((text) => [text, -5]) };
    const excel = await readSheet(Buffer.from(toXlsx([data])));
    const comma = readCsv(toCsv(data).slice(1), ',');
    const tabs = readCsv(new TextDecoder('utf-16le').decode(toExcelCsv(data)), '\t');
    expect(excel[0]?.[0]).toBe("'=1+1");
    expect(comma[0]?.[0]).toBe("'=1+1");
    DANGEROUS.forEach((text, i) => {
      expect(String(excel[i + 1]?.[0]).startsWith("'")).toBe(true);
      expect(excel[i + 1]?.[1]).toBe(-5);
      expect(comma[i + 1]?.[0]).toBe(`'${text}`);
      expect(tabs[i + 1]?.[0]).toBe(`'${text}`);
    });
  });
});

describe('files read back', () => {
  const rows: Sheet['rows'] = [['سلة "التسوق", المجموع; ١٢٣', 'سطر أول\nسطر ثاني'], ['<b>&amp;</b>', 7], [null, ''], ['رمز \u{1F600} و\u0000 نصف \uD83D', 1.5]];

  it('gives back Arabic, quotes, lines and numbers from Excel files', async () => {
    const back = await readSheet(Buffer.from(toXlsx([sheet(rows)], { rtl: true })));
    expect(back[0]).toEqual(['الحالة', 'ملاحظة']);
    expect(back[1]).toEqual(rows[0]);
    expect(back[2]).toEqual(rows[1]);
    expect(back.at(-1)).toEqual(['رمز \u{1F600} و نصف ', 1.5].map((x) => (typeof x === 'string' ? x.trim() : x)));
  });

  it('gives back the same from both kinds of CSV, each with its mark at the start', () => {
    const text = toCsv(sheet(rows));
    expect([...new TextEncoder().encode(text)].slice(0, 3)).toEqual([0xef, 0xbb, 0xbf]);
    expect(readCsv(text.slice(1), ',')[1]).toEqual(rows[0]);
    const bytes = toExcelCsv(sheet(rows));
    expect([...bytes.slice(0, 2)]).toEqual([0xff, 0xfe]);
    expect(readCsv(new TextDecoder('utf-16le').decode(bytes), '\t')[1]).toEqual(rows[0]);
  });

  it('names sheets as Excel allows and writes a large table quickly', async () => {
    const many = Array.from({ length: 20_000 }, (_, i): Sheet['rows'][number] => [`خطوة ${i}`, i]);
    const started = Date.now();
    const file = toXlsx([{ ...sheet(many), name: 'a/b*[c]: a very long name for one single sheet' }, { ...sheet([]), name: '' }, { ...sheet([]), name: '' }]);
    expect(Date.now() - started).toBeLessThan(5000);
    const all = await readXlsxFile(Buffer.from(file));
    expect(new Set(all.map((s) => s.sheet)).size).toBe(3);
    expect(all.every((s) => s.sheet.length <= 31 && !/[[\]:*?/\\]/.test(s.sheet))).toBe(true);
    expect(all[0]?.data).toHaveLength(20_001);
  });
});

function work(): Workspace {
  const store = new WorkspaceStore({ get: () => null, set: () => undefined, remove: () => undefined });
  const feature = store.saveFeature({ appId: 'dukkan', name: 'السلة', requirements: [{ id: '', ref: 'REQ-1', text: 'المجموع صحيح' }] });
  const made = store.saveCase({ appId: 'dukkan', locale: 'ar', kind: 'case', title: '=خصم', priority: 'high', before: 'كلمة المرور demo1234', steps: [{ action: 'افتحي السلة', expected: 'تظهر' }, { action: 'طبقي الخصم', expected: '' }], featureId: feature.id, requirementIds: feature.requirements.map((r) => r.id) });
  const session = store.startSession(made.id);
  store.recordStep(session?.id ?? '', session?.steps[0]?.id ?? '', { result: 'failed', note: 'كتبت demo1234' });
  store.finishSession(session?.id ?? '');
  return store.value;
}

describe('tables of the work', () => {
  const options = { locale: 'ar' as const, appId: 'dukkan', hide: ['demo1234'] };

  it('marks a person\'s result as a person\'s, and never writes a password', () => {
    const tables = workTables(work(), options);
    expect(JSON.stringify(tables)).not.toContain('demo1234');
    expect(tables.sessions.rows[0]).toContain('شخص، يدوياً');
    expect(tables.sessions.rows[1]).toContain('ما انعملت');
    expect(tables.requirements.rows[0]?.[4]).toContain('فاشل');
    for (const id of TABLE_IDS) for (const row of tables[id].rows) expect(row).toHaveLength(tables[id].columns.length);
  });

  it('gives every automated test its Trust Score with the reasons, and words instead of a number when there is too little', () => {
    const store = new WorkspaceStore({ get: () => null, set: () => undefined, remove: () => undefined });
    const test = { id: 't', title: 'T', locale: 'en' as const, appId: 'dukkan', startPath: '', source: '', steps: [{ id: 's1', kind: 'expectVisible' as const, source: '', text: 'Hi' }] };
    store.saveTest(test);
    const row = (): unknown[] => workTables(store.value, { ...options, locale: 'en' }).tests.rows[0]?.slice(-3) ?? [];
    expect(row()[0]).toBe('Not enough data');
    for (let at = 1; at <= 5; at++) store.recordSummary('t', { at, result: 'passed', cause: null, reason: 'all-checks-held', attempts: 1, steps: stepsMark(test) });
    expect(row()[0]).toBe(65);
    expect(String(row()[1])).toContain('Proof that it can fail (0 of 35): Never tried.');
    expect(String(row()[2])).toContain('Prove it can fail');
  });

  it('is empty, not invented, when there is no work or it belongs to another app', () => {
    for (const ws of [emptyWorkspace(), work()]) for (const id of TABLE_IDS.filter((one) => one !== 'release')) expect(workTables(ws, { ...options, appId: 'other' })[id].rows).toEqual([]);
    // The advice of nothing is not nothing: it says that nothing was tested, first.
    const rows = workTables(emptyWorkspace(), { ...options, locale: 'en' }).release.rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual(['Needs review', 'Not tested', 'a person has to look', 'Nothing is saved for this app, so nothing was tested.', '', '', '']);
    expect(rows[1]).toContain('Version: not known.');
  });
});

describe('bug report', () => {
  const issue: Issue = { id: 'i1', fingerprint: 'f', kind: 'failed-check', appId: 'dukkan', locale: 'en', what: { code: 'user-report', params: { text: 'Total is wrong # @everyone [x](https://evil.test)' } }, steps: ['Open the cart', 'Type "demo1234" in "Password"'], expected: 'Total 30', evidence: ['Total: 25', '``` # not a heading'], testIds: [], count: 2, firstSeen: 1_700_000_000_000, lastSeen: 1_700_000_100_000, status: 'open' };
  const options = { locale: 'en' as const, appName: 'Dukkan', hide: ['demo1234'] };

  it('has the steps, what was expected, the evidence, and no password', () => {
    const text = bugReport(issue, emptyWorkspace(), options);
    expect(text).toContain('1. Open the cart');
    expect(text).toContain('Total 30');
    expect(text).toContain('Total: 25');
    expect(text).not.toContain('demo1234');
    expect(text).toContain('seen twice');
  });

  it('keeps text from a page as text', () => {
    const text = bugReport(issue, emptyWorkspace(), options);
    expect(text).toContain('\\[x\\]');
    expect(text).not.toContain('@everyone');
    expect(text).toContain('````text\nTotal: 25\n``` # not a heading\n````');
  });

  it('says so when a person judged it, and when nothing was recorded', () => {
    const bare: Issue = { ...issue, kind: 'manual', steps: [] };
    delete bare.evidence;
    delete bare.expected;
    const text = bugReport(bare, emptyWorkspace(), options);
    expect(text).toContain('It is not machine evidence');
    expect(text).toContain('No steps were recorded');
    expect(text).toContain('Not stated');
  });
});
