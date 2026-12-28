import type { AppProfile } from '@qa/core';
import { detectLocale, stepSignature } from '@qa/language';
import { describe, expect, it } from 'vitest';
import { readReport, type ReportAnswers } from './from-bug';

/** "Should" speaks for its own sentence. What the bug shows must never become what the test expects. */
const profile: AppProfile = {
  id: 'shop',
  names: { en: 'Shop', ar: 'متجر' },
  basePath: 'demo/shop/',
  startPageId: 'cart',
  pages: [{ id: 'cart', route: '#/cart', names: { en: ['cart'], ar: ['السلة'] } }],
  macros: [],
} as unknown as AppProfile;
const lines = (text: string, answers: ReportAnswers = {}): string[] =>
  readReport(text, { profile, locale: detectLocale(text), isSecret: () => false }, answers).lines.map((line) => [line.id, line.role ?? '?', line.ask ?? line.state, ...line.steps.map((step) => stepSignature(step))].join(' '));

describe('one line that says both what happens and what should happen', () => {
  it.each([
    ['two sentences', 'The cart shows "Error 17". It should show "Expired".', ['1 ? which-result', '1d expected used see:Expired']],
    ['the right one first', 'It should show "Expired". It shows "Error 17".', ['1 expected used see:Expired', '1d ? which-result']],
    ['a comma', 'The cart shows "Error 17", it should show "Expired"', ['1 ? which-result', '1d expected used see:Expired']],
    ['nothing between them', 'The cart shows "Error 17" and should show "Expired"', ['1 ? which-result']],
    ['Arabic', 'السلة تظهر فيها "خطأ 17". المفروض تظهر "انتهت الصلاحية".', ['1 ? which-result', '1d expected used see:انتهت الصلاحية']],
    ['Arabic, a comma', 'تظهر "خطأ 17"، المفروض تظهر "انتهت الصلاحية"', ['1 ? which-result', '1d expected used see:انتهت الصلاحية']],
  ])('%s: the shown text is asked about', (_, text, wanted) => expect(lines(text)).toEqual(wanted));

  it('keeps the words of the report when there is something to do as well', () => {
    const text = 'The cart shows "Error 17" when I click "Apply". It should show "Expired".';
    const [first, second] = lines(text);
    expect(first).toBe('1 ? which-result');
    expect(second).toBe('1d expected used see:Expired');
    expect(lines(text, { lines: { '1': { result: 'actual' } } })[0]).toMatch(/used.*click:Apply$/);
  });

  it.each([
    ['"A", "B" and "C" should be visible', ['1 expected used see:A + see:B + see:C']],
    ['After that, "A" should be visible', ['1 expected used see:A']],
    ['"Dr. Huda" should be visible. "Dr. Omar" should be visible.', ['1 expected used see:Dr. Huda + see:Dr. Omar']],
  ])('does not part what belongs together: %s', (text, wanted) => expect(lines(text).map((one) => one.replace(/ (?=see:)/g, ' + ').replace('used + ', 'used '))).toEqual(wanted));
});
