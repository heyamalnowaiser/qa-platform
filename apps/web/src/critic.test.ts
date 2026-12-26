import { criticize, linesOf, RULES } from '@qa/critic';
import { criticCounts, critiqueLines, critiqueOf, critiqueText, findingAsk, findingLine, findingWhy, workTables } from '@qa/reports';
import { WorkspaceStore } from '@qa/workspace';
import { describe, expect, it } from 'vitest';
import { canAccept, withLine } from './critic';

const store = (): WorkspaceStore => {
  const data = new Map<string, string>();
  return new WorkspaceStore({ get: (key) => data.get(key) ?? null, set: (key, value) => void data.set(key, value), remove: (key) => void data.delete(key) });
};

describe('accepting a wording', () => {
  it('changes one line and keeps what stood in front of it', () => {
    const text = '1. The page loads quickly.\r\n\r\n- The page loads quickly.\nREQ-3: Done.';
    const line = linesOf(text)[1];
    expect(line).toEqual({ id: '3', text: 'The page loads quickly.' });
    expect(withLine(text, '3', 'The page loads quickly.', 'The page loads\nwithin 2 seconds.')).toBe('1. The page loads quickly.\n\n- The page loads within 2 seconds.\nREQ-3: Done.');
    expect(withLine(text, '9', 'x', 'y')).toBe(text.replace('\r\n\r\n', '\n\n'));
    expect(withLine('Pay $1', '1', 'Pay $1', 'Pay $& $1 $$')).toBe('Pay $& $1 $$');
  });
  it('needs other words, and no value left open', () => {
    expect(canAccept('a b', ' a b ')).toBe(false);
    expect(canAccept('a b', '')).toBe(false);
    expect(canAccept('a b', 'within ___ seconds')).toBe(false);
    expect(canAccept('a b', 'within 2 seconds')).toBe(true);
  });
});

describe('what is said', () => {
  it('has a reason and one question for every rule, in both languages', () => {
    for (const rule of RULES) {
      const finding = { rule, kind: 'missing' as const, quotes: [] };
      for (const locale of ['en', 'ar'] as const) {
        expect(findingWhy(locale, finding).length).toBeGreaterThan(10);
        expect(findingAsk(locale, finding).match(/[?؟]/g)).toHaveLength(1);
      }
      expect(findingWhy('ar', finding)).toMatch(/[\u0600-\u06FF]/);
    }
  });
  it('never calls requirements good when it found nothing', () => {
    const { critique } = critiqueText('The page title is "Cart".');
    expect(critique.findings).toEqual([]);
    expect(criticCounts('en', critique)).toBe('I found nothing with these rules. That does not mean that the requirements are good.');
    expect(criticCounts('en', criticize([]))).toContain('No line');
  });
  it('writes both sides of a conflict, and always what it cannot judge', () => {
    const { lines, critique } = critiqueText('The session expires after 15 minutes.\nNote\nThe session expires after 30 minutes.');
    const said = critiqueLines('en', lines, critique).join('\n');
    expect(said).toContain('Line 1: "15 minutes"');
    expect(said).toContain('Line 3: "30 minutes"');
    expect(said).toContain('It cannot judge:');
    expect(said).toContain('1 line(s) were not judged');
  });
});

it('reads the requirements of one project across its features, for the report and the sheet', () => {
  const ws = store();
  ws.saveFeature({ appId: 'dukkan', name: 'Login', requirements: [{ id: 'a', ref: 'R1', text: 'The session expires after 15 minutes.' }, { id: 'b', ref: '', text: 'The page title is "Login".' }] });
  ws.saveFeature({ appId: 'dukkan', name: 'Account', requirements: [{ id: 'c', ref: '', text: 'The session expires after 30 minutes.' }, { id: 'd', ref: '', text: 'Heading' }] });
  ws.saveFeature({ appId: 'other', name: 'Else', requirements: [{ id: 'e', ref: '', text: 'The session expires after 60 minutes.' }] });
  const before = JSON.stringify(ws.value);
  const { findings } = critiqueOf(ws.value, 'dukkan');
  expect(findings.map((one) => one.quotes.map((quote) => quote.line))).toEqual([['a', 'c']]);
  const { columns, rows } = workTables(ws.value, { locale: 'en', appId: 'dukkan', hide: ['15 minutes'] }).requirements;
  const at = columns.indexOf('Found by the requirement rules (no AI)');
  expect(at).toBeGreaterThan(0);
  expect(rows.map((row) => String(row[at]).slice(0, 18))).toEqual(['Two lines disagree', 'Nothing found with', 'Two lines disagree', 'Not judged']);
  expect(rows.flat().join(' ')).not.toContain('15 minutes');
  expect(findings.map((one) => findingLine('ar', one))[0]).toContain('«15 minutes»');
  // Reading changes nothing.
  expect(JSON.stringify(ws.value)).toBe(before);
});
