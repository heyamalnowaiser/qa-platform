import { describe, expect, it } from 'vitest';
import { HIDDEN, hideAcross, hideInRecord, hideInSurvey, hideSecrets, holdsSecret, secretsIn } from './secrets';
import type { PageSurvey, StepRecord } from './model';

describe('hiding a secret in a text', () => {
  const value = 'Ab#1 é"<x>';
  it('finds it as typed, in any letter case, percent-encoded, escaped and with unseen marks inside', () => {
    for (const shown of [value, value.toUpperCase(), encodeURIComponent(value), encodeURIComponent(encodeURIComponent(value)), new URLSearchParams({ p: value }).toString().slice(2), 'Ab#1 é&quot;&lt;x&gt;', 'Ab#1&#32;&#xE9;&#34;&#60;x&#62;', JSON.stringify(value).slice(1, -1), 'Ab#1\u00a0e\u0301"<x>'.normalize('NFC'), 'A\u200bb#1 é"<x>', 'Ab#1\n é"<x>']) {
      expect(hideSecrets(`before ${shown} after`, [value]), shown).toBe(`before ${HIDDEN} after`);
    }
  });

  it('finds Arabic values, with either kind of digits and direction marks', () => {
    for (const shown of ['سرّي123', 'سرّي١٢٣', '\u200fسرّي123', encodeURIComponent('سرّي123')]) expect(hideSecrets(`كلمة ${shown}`, ['سرّي123'])).toContain(HIDDEN);
    expect(holdsSecret('رقمك ٤٣٢١', ['4321'])).toBe(true);
  });

  it('hides very short values wherever they are, and never writes one inside the mask', () => {
    expect(hideSecrets('PIN 7, floor 17', ['7'])).toBe(`PIN ${HIDDEN}, floor 1${HIDDEN}`);
    expect(hideSecrets('d for door', ['d'])).not.toContain('d');
    expect(hideSecrets('d for door 12345', ['12345', 'd'])).not.toMatch(/d|1/);
  });

  it('leaves everything else alone, and does nothing for an empty or blank value', () => {
    expect(hideSecrets('Total 105 SAR', ['Zx9-made-up'])).toBe('Total 105 SAR');
    expect(hideSecrets('a b c', ['', '  '])).toBe('a b c');
  });

  it('finds a value split over several texts and keeps the rest of each', () => {
    expect(hideAcross(['Hi Zx', '9', '-ab, bye'], ['Zx9-ab'])).toEqual([`Hi ${HIDDEN}`, '', ', bye']);
    expect(hideAcross(['one Zx9-ab two Zx9', '-ab'], ['Zx9-ab'])).toEqual([`one ${HIDDEN} two ${HIDDEN}`, '']);
  });
});

describe('hiding in a reading of the live page', () => {
  const survey: PageSurvey = { url: '/me?p=Zx9-abc', title: 'Zx9-abc', buttons: ['Copy Zx9-abc'], links: ['Password help'], fields: [{ name: 'Password', required: true, secret: true, submit: 'Log in' }], headings: ['Your password is', 'Zx9-abc'], messages: ['Saved Zx9-', 'abc'], values: [{ label: 'Password', value: 'Zx9-abc' }], texts: ['zx9-ABC'], rows: [['Password', 'Zx9-abc']], issues: [{ code: 'console-error', detail: 'bad Zx9-abc' }] };
  it('takes the value out of every text of it', () => {
    const clean = hideInSurvey(survey, ['Zx9-abc']);
    expect(JSON.stringify(clean)).not.toMatch(/zx9|abc/i);
    expect(clean).toMatchObject({ links: ['Password help'], fields: [{ name: 'Password', submit: 'Log in' }], values: [{ label: 'Password', value: '[hidden]' }] });
  });
  it('keeps the names of controls when the value is a plain word, and everything when there is no value', () => {
    expect(hideInSurvey(survey, ['password'])).toMatchObject({ links: ['Password help'], fields: [{ name: 'Password' }], headings: ['Your [hidden] is', 'Zx9-abc'] });
    expect(hideInSurvey(survey, [''])).toBe(survey);
  });
});

describe('hiding in a step record', () => {
  const record: StepRecord = { stepId: 's1', index: 0, kind: 'click', status: 'ok', note: { code: 'clicked', params: { name: 'ok' } }, locator: { strategy: 'role', role: 'button', name: 'ok go', exact: true }, startedAt: 1, durationMs: 1, evidence: { takenAt: 1, url: '/ok', title: 'ok', visibleText: 'ok', screenshot: 'data:image/jpeg;base64,AA' } };
  it('changes texts only: a status or a code that spells the secret stays', () => {
    const clean = hideInRecord(record, ['ok']);
    expect(clean).toMatchObject({ stepId: 's1', status: 'ok', note: { code: 'clicked' } });
    expect(clean.evidence.visibleText).toBe(HIDDEN);
    expect(clean.locator).toBeUndefined();
    expect(clean.evidence.screenshot).toBeDefined();
  });
  it('leaves a picture that showed it out, and says so', () => {
    const clean = hideInRecord(record, ['ok'], true);
    expect(clean.evidence.screenshot).toBeUndefined();
    expect(clean.evidence.pictureLeftOut).toBe('secret');
  });
});

it('knows a test\'s secrets beforehand from the mark or the name of the field', () => {
  const fill = (name: string, value: string, secret?: 'ask'): Parameters<typeof secretsIn>[0][number] => ({ id: 's', kind: 'fill', source: '', target: { name }, value, ...(secret ? { secret } : {}) });
  expect(secretsIn([fill('Password', 'a1'), fill('Passenger', 'b2'), fill('كلمة المرور', 'c3'), fill('الرمز السري', 'd4'), fill('Code', 'e5', 'ask'), fill('Email', 'f6'), fill('PIN', '')])).toEqual(['a1', 'c3', 'd4', 'e5']);
});
