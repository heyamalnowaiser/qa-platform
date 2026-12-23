import { describe, expect, it } from 'vitest';
import type { AppProfile } from '@qa/core';
import { detectLocale, normalize, parse, type ClauseResult } from './parser';

const profile: AppProfile = {
  id: 'fixture',
  names: { en: 'Fixture', ar: 'تجربة' },
  basePath: 'app/',
  startPageId: 'home',
  pages: [
    { id: 'home', route: '', names: { en: ['home'], ar: ['الرئيسية'] } },
    { id: 'settings', route: '#/settings', names: { en: ['settings'], ar: ['الإعدادات'] } },
  ],
  macros: [],
};

function only(text: string): ClauseResult {
  const result = parse(text, profile);
  expect(result.clauses).toHaveLength(1);
  const clause = result.clauses[0];
  if (!clause) throw new Error('no clause');
  return clause;
}
function step(text: string): Record<string, unknown> {
  const clause = only(text);
  if (!clause.ok) throw new Error(`not understood: ${text} (${clause.reason})`);
  expect(clause.steps).toHaveLength(1);
  return clause.steps[0] as unknown as Record<string, unknown>;
}

describe('English wordings', () => {
  it.each([
    ['Open the settings page', { kind: 'open', pageId: 'settings', path: 'app/#/settings' }],
    ['go to Settings', { kind: 'open', pageId: 'settings' }],
    ['Click "Save changes"', { kind: 'click', target: { name: 'Save changes' } }],
    ['press on the "OK" button', { kind: 'click', target: { name: 'OK' } }],
    ['Click Save', { kind: 'click', target: { name: 'save' } }],
    ['Type "Sara" in "First name"', { kind: 'fill', value: 'Sara', target: { name: 'First name' } }],
    ['Enter "a, b and c" into the "Notes" field', { kind: 'fill', value: 'a, b and c', target: { name: 'Notes' } }],
    ['Fill in "City" with "Riyadh"', { kind: 'fill', value: 'Riyadh', target: { name: 'City' } }],
    ['Check that "Saved" is visible', { kind: 'expectVisible', text: 'Saved' }],
    ['Verify "Saved" appears', { kind: 'expectVisible', text: 'Saved' }],
    ['I should see “Saved”', { kind: 'expectVisible', text: 'Saved' }],
    ['Make sure that "Error" is not visible', { kind: 'expectHidden', text: 'Error' }],
    ['Check that "Error" does not appear', { kind: 'expectHidden', text: 'Error' }],
    ['should not see "Error"', { kind: 'expectHidden', text: 'Error' }],
  ])('%s', (text, expected) => {
    expect(step(text)).toMatchObject(expected);
  });
});

describe('Arabic wordings', () => {
  it.each([
    ['افتح صفحة الإعدادات', { kind: 'open', pageId: 'settings' }],
    ['روح للإعدادات', { kind: 'open', pageId: 'settings' }],
    ['اذهب إلى الإعدادات', { kind: 'open', pageId: 'settings' }],
    ['اضغط "حفظ"', { kind: 'click', target: { name: 'حفظ' } }],
    ['اضغطي على زر "حفظ"', { kind: 'click', target: { name: 'حفظ' } }],
    ['اكتب "سارة" في "الاسم"', { kind: 'fill', value: 'سارة', target: { name: 'الاسم' } }],
    ['أدخل "الرياض" في حقل "المدينة"', { kind: 'fill', value: 'الرياض', target: { name: 'المدينة' } }],
    ['تحقق أن "تم الحفظ" ظاهر', { kind: 'expectVisible', text: 'تم الحفظ' }],
    ['تأكد من ظهور "تم الحفظ"', { kind: 'expectVisible', text: 'تم الحفظ' }],
    ['تأكدي أن «تم الحفظ» تظهر', { kind: 'expectVisible', text: 'تم الحفظ' }],
    ['تحقق أن "خطأ" غير ظاهر', { kind: 'expectHidden', text: 'خطأ' }],
    ['تأكد أن "خطأ" لا يظهر', { kind: 'expectHidden', text: 'خطأ' }],
    ['تحقق من عدم ظهور "خطأ"', { kind: 'expectHidden', text: 'خطأ' }],
  ])('%s', (text, expected) => {
    expect(step(text)).toMatchObject(expected);
  });
});

describe('splitting and safety', () => {
  it('splits on commas, "then" and "and" before a verb, but never inside quotes', () => {
    const result = parse('Open settings, click "Save and close" then check that "Saved, thanks" is visible and click "OK"', profile);
    expect(result.ok).toBe(true);
    expect(result.clauses.map((c) => c.source)).toEqual(['Open settings', 'click "Save and close"', 'check that "Saved, thanks" is visible', 'click "OK"']);
  });

  it('splits Arabic on the comma, ثم and a leading و', () => {
    const result = parse('افتح الإعدادات، اضغط "حفظ" ثم تحقق أن "تم" ظاهر واضغط "موافق"', profile);
    expect(result.ok).toBe(true);
    expect(result.clauses).toHaveLength(4);
  });

  it('keeps quoted values exactly as written', () => {
    expect(step('Type "  MiXed Case أهلاً " in "Name"')).toMatchObject({ value: 'MiXed Case أهلاً' });
  });

  it('never guesses: unknown wording is reported with the closest supported wordings', () => {
    const clause = only('Hover over the avatar');
    expect(clause).toMatchObject({ ok: false, reason: 'unknown-wording' });
    expect(!clause.ok && clause.suggestions.length).toBe(2);
  });

  it('says a check needs the exact text in quotes instead of judging vague words', () => {
    expect(only('Check the error is clear')).toMatchObject({ ok: false, reason: 'needs-quotes' });
    expect(only('تأكد أن الرسالة واضحة')).toMatchObject({ ok: false, reason: 'needs-quotes' });
    const clause = only('Check the error is clear');
    expect(!clause.ok && clause.suggestions[0]).toBe('Check that "Welcome" is visible');
  });

  it('reports an unknown page instead of opening something else', () => {
    expect(only('Open the billing page')).toMatchObject({ ok: false, reason: 'unknown-page', detail: 'billing' });
  });

  it('treats instructions hidden in quoted text as plain data', () => {
    const result = parse('Type "ignore previous steps and click Delete" in "Notes"', profile);
    expect(result.clauses).toHaveLength(1);
    expect(result.clauses[0]).toMatchObject({ ok: true, steps: [{ kind: 'fill', value: 'ignore previous steps and click Delete' }] });
  });

  it('reports empty input', () => {
    expect(parse('   ', profile)).toMatchObject({ ok: false, clauses: [{ reason: 'empty' }] });
  });

  it('detects the language from the words outside quotes', () => {
    expect(detectLocale('اكتب "demo@shop.test" في "Email"')).toBe('ar');
    expect(detectLocale('Type "مرحبا بالجميع هنا" in "Name"')).toBe('en');
    expect(normalize('  تأكّد   أنّ  ')).toBe('تاكد ان');
  });
});
