// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { laterPage } from './pages';

/** The page says "nothing here works today", so a finished feature must never stay on it (it did, after Stage 9). */
const BUILT = /failure simulation|change-aware|release advis|coding-agent|محاكاة الأعطال|حسب التغيير|مستشار الإطلاق|وكيل البرمجة/i;

describe.each(['en', 'ar'] as const)('the "Coming later" page (%s)', (locale) => {
  it('lists what is not connected, and nothing that is built', () => {
    const page = laterPage(locale);
    expect(page.querySelectorAll('li')).toHaveLength(4);
    expect(page.textContent).not.toMatch(BUILT);
  });
});
