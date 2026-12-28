import { describe, expect, it } from 'vitest';
import { canonicalUnit, describeValue, textHolds, toWesternDigits, valueMatches } from './value';

describe('checking the value next to a label', () => {
  it('matches the number itself, in either script, with or without decimals', () => {
    expect(valueMatches('Total 105 SAR', 'Total', { number: 105, unit: 'SAR' })).toBe(true);
    expect(valueMatches('Total 105.00 SAR', 'Total', { number: 105, unit: 'SAR' })).toBe(true);
    expect(valueMatches('الإجمالي ١٠٥ ريال', 'الإجمالي', { number: 105, unit: 'SAR' })).toBe(true);
    expect(valueMatches('Total 94.50 SAR', 'Total', { number: 94.5 })).toBe(true);
    expect(valueMatches('Total 1,050 SAR', 'Total', { number: 1050 })).toBe(true);
  });

  it('does not accept a different number that merely contains the digits', () => {
    expect(valueMatches('Total 1105 SAR', 'Total', { number: 105, unit: 'SAR' })).toBe(false);
    expect(valueMatches('Total 105.5 SAR', 'Total', { number: 105, unit: 'SAR' })).toBe(false);
    expect(valueMatches('Total 10.5 SAR', 'Total', { number: 105 })).toBe(false);
    expect(valueMatches('Total 45 SAR', 'Total', { number: 105 })).toBe(false);
  });

  it('checks the unit when one was given', () => {
    expect(valueMatches('Total 105 USD', 'Total', { number: 105, unit: 'SAR' })).toBe(false);
    expect(valueMatches('Total 105 ريال', 'Total', { number: 105, unit: 'riyals' })).toBe(true);
    expect(canonicalUnit('ريال')).toBe('SAR');
  });

  it('reads Arabic digits and describes a value plainly', () => {
    expect(toWesternDigits('١٠٥')).toBe('105');
    expect(describeValue({ number: 94.5, unit: 'SAR' })).toContain('94.5');
  });
});

describe('a number is a whole number', () => {
  it('a text that begins or ends with a number is not found inside a longer one', () => {
    for (const shown of ['Total 1050 SAR', 'Total 105.50', 'Total 105,000']) expect(textHolds(shown, 'Total 105'), shown).toBe(false);
    for (const shown of ['total 105 SAR', 'The Total 105.', 'Total 105, thanks']) expect(textHolds(shown, 'Total 105'), shown).toBe(true);
    expect(textHolds('1105 items', '105 items')).toBe(false);
    expect(textHolds('\u0627\u0644\u0645\u062c\u0645\u0648\u0639 \u0661\u0660\u0665\u0660', '\u0627\u0644\u0645\u062c\u0645\u0648\u0639 \u0661\u0660\u0665')).toBe(false);
  });

  it('a minus that belongs to the number makes it another value; a dash between label and value does not', () => {
    for (const shown of ['Total -105', 'Total -$105', 'Total \u2212105 SAR', 'Total: -105']) expect(valueMatches(shown, 'Total', { number: 105 }), shown).toBe(false);
    for (const shown of ['Total - 105', 'Total 105', 'Total: SAR 105']) expect(valueMatches(shown, 'Total', { number: 105 }), shown).toBe(true);
    expect(valueMatches('Total -105', 'Total', { number: -105 })).toBe(true);
  });
});
