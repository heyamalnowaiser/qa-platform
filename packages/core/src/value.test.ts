import { describe, expect, it } from 'vitest';
import { canonicalUnit, describeValue, toWesternDigits, valueMatches } from './value';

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
