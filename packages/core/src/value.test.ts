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

describe('a value as sites really write it', () => {
  const sar = { number: 105, unit: 'SAR' };
  it('reads the currency the way the browser writes it, in either language', () => {
    for (const locale of ['ar-SA', 'ar-SA-u-nu-arab', 'ar-SA-u-nu-latn', 'ar-EG', 'en', 'en-SA'])
      for (const currencyDisplay of ['symbol', 'code'] as const) {
        const shown = new Intl.NumberFormat(locale, { style: 'currency', currency: 'SAR', currencyDisplay }).format(105);
        expect(valueMatches(`Total ${shown}`, 'Total', sar), JSON.stringify(shown)).toBe(true);
        const minus = new Intl.NumberFormat(locale, { style: 'currency', currency: 'SAR', currencyDisplay }).format(-105);
        for (const wanted of [sar, { number: 105 }]) expect(valueMatches(`Total ${minus}`, 'Total', wanted), JSON.stringify(minus)).toBe(false);
      }
    for (const shown of ['105 \uFDFC', '\u06F1\u06F0\u06F5 ريال', '105 ر.س.', '105 ريالاً', '\u20C1 105']) expect(valueMatches(`Total ${shown}`, 'Total', sar), shown).toBe(true);
    expect(valueMatches('Discount 10\u066A', 'Discount', { number: 10, unit: '%' })).toBe(true);
  });

  it('allows a remark beside the value, and still no other number', () => {
    for (const shown of ['105 SAR (VAT included)', '105 SAR (incl. 15% VAT)', '(3 items) 105 SAR', '105 SAR incl. VAT', '(105 SAR)']) {
      expect(valueMatches(`Total ${shown}`, 'Total', sar), shown).toBe(true);
      expect(valueMatches(`Total ${shown}`, 'Total', { number: 105 }), shown).toBe(true);
    }
    for (const shown of ['90 SAR (was 105 SAR)', '2 105 SAR', '105 SAR 90 SAR', '105 USD', '105 SARX', '105', '1050 SAR', '(105 SAR) 90 SAR']) expect(valueMatches(`Total ${shown}`, 'Total', sar), shown).toBe(false);
  });

  it('is quick on a long text that does not match', () => {
    const began = Date.now();
    expect(valueMatches(`Total ${'(a) (b '.repeat(3000)}`, 'Total', sar)).toBe(false);
    expect(Date.now() - began).toBeLessThan(1000);
  });

  it('a text is the same in either script of digits and with either kind of quote', () => {
    expect(textHolds('المجموع \u0661\u0660\u0665 ريال', 'المجموع 105 ريال')).toBe(true);
    expect(textHolds('Total 105', 'total \u0661\u0660\u0665')).toBe(true);
    expect(textHolds('You\u2019re in', "You're in")).toBe(true);
    expect(textHolds('\u200F105\u00A0ر.س.\u200F', '105 ر.س')).toBe(true);
    expect(valueMatches('Code \u201CA\u0661\u201D', 'Code', { text: '"A1"' })).toBe(true);
  });
});
