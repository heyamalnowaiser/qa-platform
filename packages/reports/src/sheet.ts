/**
 * A table on its way to a file. What a cell says is data: some of it was written by the app under
 * test or by whoever wrote the page, so it must never become a formula in someone's spreadsheet.
 */

export type Cell = string | number | null;
export interface Sheet {
  name: string;
  columns: string[];
  rows: Cell[][];
}

/**
 * Spreadsheets read a text that starts with one of these as a formula, also after blanks, and some
 * read the wide forms used in East Asian text the same way. A tab or a line break at the start can
 * push what follows into the start of a cell.
 */
const FORMULA = /^[\s\u00A0\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/;

/** Puts an apostrophe in front of a text that a spreadsheet could run. Numbers of ours stay numbers. */
export const safeText = (text: string): string => (FORMULA.test(text) ? `'${text}` : text);

const csvCell = (cell: Cell): string => {
  if (cell === null) return '';
  if (typeof cell === 'number') return String(cell);
  const text = safeText(cell);
  return /[",\r\n;\t]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const lines = (sheet: Pick<Sheet, 'columns' | 'rows'>, separator: string): string => `${[sheet.columns, ...sheet.rows].map((row) => row.map(csvCell).join(separator)).join('\r\n')}\r\n`;

/** Plain CSV for other programs: commas, and the mark at the start that says UTF-8. */
export const toCsv = (sheet: Pick<Sheet, 'columns' | 'rows'>): string => `\uFEFF${lines(sheet, ',')}`;

/**
 * CSV that opens right in Excel on any computer. Excel splits a comma file by the separator of the
 * computer's region: on an Arabic (Saudi) Windows that is ";", so a comma file lands in one column.
 * The "sep=," line fixes that and breaks the Arabic. UTF-16 with tabs does neither (tried in Excel itself).
 */
export function toExcelCsv(sheet: Pick<Sheet, 'columns' | 'rows'>): Uint8Array<ArrayBuffer> {
  const text = `\uFEFF${lines(sheet, '\t')}`;
  const out = new Uint8Array(text.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < text.length; i++) view.setUint16(i * 2, text.charCodeAt(i), true);
  return out;
}
