import { describe, expect, it } from 'vitest';
import { checkNote, noteText, reasonText, trialReasonText } from './index';

describe('what the engine could not do, in words', () => {
  const message = 'The website did not answer within 30 seconds (it sent nothing, or never finished its page)';
  it('a website that does not answer is said in both languages, in a run and in a page check', () => {
    expect(noteText('en', { code: 'reset-failed', params: { message } })).toMatch(/did not answer within 30 seconds/);
    for (const said of [noteText('ar', { code: 'reset-failed', params: { message } }), checkNote('ar', { code: 'why-could-not', params: { message } })]) {
      expect(said).toMatch(/الموقع ما رد خلال 30 ثانية/);
      expect(said).not.toMatch(/website/);
    }
    expect(noteText('ar', { code: 'driver-threw', params: { message: 'something else' } })).toMatch(/something else/);
  });

  it('a window of the browser is said with the step it came in', () => {
    const params = { name: 'Delete', windowText: 'Sure?' };
    expect(noteText('en', { code: 'clicked', params: { ...params, window: 'confirm' } })).toBe('Clicked "Delete". The browser showed a window: "Sure?". It was closed with no');
    expect(noteText('en', { code: 'clicked', params: { ...params, window: 'alert' } })).toBe('Clicked "Delete". The browser showed a message: "Sure?"');
    expect(noteText('ar', { code: 'clicked', params: { ...params, window: 'confirm' } })).toMatch(/نافذة/);
  });

  it('a request to another address that was stopped is named, not blamed on the site', () => {
    const note = { code: 'needs-approval', params: { name: 'Save', why: 'sent-elsewhere', host: 'api.example.test', step: 's1' } };
    expect(noteText('en', note)).toMatch(/another address \(api\.example\.test\).*not called a bug/);
    expect(noteText('ar', note)).toMatch(/api\.example\.test/);
  });

  it('a trial never asks for an approval that cannot be given', () => {
    expect(reasonText('en', 'needs-approval')).toMatch(/approve it here/);
    expect(trialReasonText('en', 'needs-approval')).toMatch(/nothing to approve/);
    expect(trialReasonText('ar', 'needs-approval')).not.toBe(reasonText('ar', 'needs-approval'));
    expect(trialReasonText('en', 'bot-check')).toBe(reasonText('en', 'bot-check'));
  });
});
