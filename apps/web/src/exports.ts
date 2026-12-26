import type { Locale } from '@qa/core';
import { bugReport, stamp, TABLE_IDS, toCsv, toExcelCsv, toXlsx, workTables, type Sheet, type TableId } from '@qa/reports';
import { knownPasswords } from '@qa/workspace';
import { t } from './i18n';
import { PROFILES } from './profiles';
import { DUMMY_SECRET, published } from '@qa/authoring';
import { currentProfile, currentProject, workspace } from './session';
import { h } from './ui';
import type { Issue } from './workspace';

/** Files that leave the app: Excel, CSV, bug reports and the export file. No password goes into any of them. */

const PASSWORD_FIELD = /pass|\bpin\b|مرور|سري/i;
/** The demo accounts' passwords, read from the profiles. The order is part of the export file's format: new ones go last. */
export const DEMO_PASSWORDS: readonly string[] = [
  ...new Set(PROFILES.flatMap((profile) => profile.macros.flatMap((macro) => [...(macro.steps?.en ?? []), ...(macro.steps?.ar ?? [])])).flatMap((line) => {
    const typed = /"([^"]+)"[^"]*"([^"]+)"/.exec(line);
    return typed?.[1] && typed[2] && PASSWORD_FIELD.test(typed[2]) ? [typed[1]] : [];
  })),
];
/** Values the profiles offer for trying a password field. They open nothing. */
export const EXAMPLE_VALUES: readonly string[] = [...new Set([DUMMY_SECRET, 'wrong-value-123', 'nobody@example.test', ...PROFILES.flatMap((profile) => [...published(profile)])])].filter((value) => !DEMO_PASSWORDS.includes(value));

export const hiddenValues = (): string[] => knownPasswords(workspace.value, DEMO_PASSWORDS).filter((value) => !EXAMPLE_VALUES.includes(value));

export function saveFile(name: string, content: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  h('a', { href: url, download: name }).click();
  // The browser reads the address when the download starts, which may be after this line.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fileName = (what: string, ending: string): string => `qa-platform-${currentProfile().id}-${what}-${stamp(Date.now()).slice(0, 10)}.${ending}`;

export function bugText(locale: Locale, issue: Issue): string {
  const profile = currentProfile();
  const project = currentProject();
  return bugReport(issue, workspace.value, { locale, appName: profile.names[locale], ...(project ? { appAddress: project.info.origin + project.info.startPath } : {}), hide: hiddenValues() });
}

export async function copyBug(locale: Locale, issue: Issue): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(bugText(locale, issue));
    return true;
  } catch {
    return false;
  }
}

export const downloadBug = (locale: Locale, issue: Issue): void => saveFile(fileName(`bug-${issue.id}`, 'md'), bugText(locale, issue), 'text/markdown;charset=utf-8');

/** The box that turns saved work into an Excel or CSV file. */
export function exportBox(locale: Locale): HTMLElement {
  const tables = (): Record<TableId, Sheet> => workTables(workspace.value, { locale, appId: currentProfile().id, hide: hiddenValues() });
  const format = h('select', { id: 'ex-format', 'data-testid': 'export-format' });
  for (const [value, key] of [['xlsx', 'exXlsx'], ['csv-excel', 'exCsvExcel'], ['csv', 'exCsvPlain']] as const) format.append(h('option', { value }, t(locale, key)));
  const table = h('select', { id: 'ex-table', 'data-testid': 'export-table' });
  const names = tables();
  for (const id of TABLE_IDS) table.append(h('option', { value: id }, names[id].name));
  const tableField = h('div', { class: 'builder-field', hidden: true }, h('label', { for: 'ex-table' }, t(locale, 'exTable')), table);
  format.addEventListener('change', () => (tableField.hidden = format.value === 'xlsx'));
  const said = h('p', { class: 'muted', role: 'status', 'data-testid': 'export-status' });
  const go = h('button', { type: 'button', class: 'secondary', 'data-testid': 'export-file' }, t(locale, 'exDownload'));
  go.addEventListener('click', () => {
    const all = tables();
    const id = TABLE_IDS.find((name) => name === table.value) ?? 'cases';
    const chosen = format.value === 'xlsx' ? TABLE_IDS.map((name) => all[name]) : [all[id]];
    const rows = chosen.reduce((sum, sheet) => sum + sheet.rows.length, 0);
    if (rows === 0) {
      said.textContent = t(locale, 'exEmpty');
      return;
    }
    const name = format.value === 'xlsx' ? fileName('work', 'xlsx') : fileName(id, 'csv');
    if (format.value === 'xlsx') saveFile(name, toXlsx(chosen, { rtl: locale === 'ar' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    else saveFile(name, format.value === 'csv' ? toCsv(all[id]) : toExcelCsv(all[id]), 'text/csv');
    said.textContent = t(locale, 'exDone', { name, rows });
  });
  return h('details', { class: 'editor', 'data-testid': 'export-box' }, h('summary', {}, t(locale, 'exTitle')), h('div', { class: 'builder-add' }, h('div', { class: 'builder-field' }, h('label', { for: 'ex-format' }, t(locale, 'exFormat')), format), tableField, go), h('p', { class: 'muted' }, t(locale, 'exNote')), said);
}
