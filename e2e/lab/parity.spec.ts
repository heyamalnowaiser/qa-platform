import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { openLab, say, VERDICT_WAIT } from './helpers';

/**
 * The Lab and the code it generates must never disagree about the same test.
 * Each case is run in the Lab here; the code the Lab shows for it is saved to
 * e2e/parity/ together with the Lab's verdict. `scripts/check-parity.mjs` then
 * runs that code with real Playwright and fails if any verdict differs.
 *
 * The first cases are the reported bug: a message that arrives late. The demo
 * shop answers after ?latency= milliseconds, so "is not visible" must keep
 * watching in both places instead of passing at once in one of them.
 */
interface ParityCase {
  id: string;
  locale: 'en' | 'ar';
  query: string;
  text: string;
  lab: 'passed' | 'failed' | 'inconclusive';
}

const CASES: ParityCase[] = [
  { id: 'late-message-hidden', locale: 'en', query: '', text: 'Click "Add to cart: Arabic coffee" and check that "Added to cart" is not visible', lab: 'failed' },
  { id: 'later-message-hidden', locale: 'en', query: 'latency=450', text: 'Click "Add to cart: Arabic coffee" and check that "Added to cart" is not visible', lab: 'failed' },
  { id: 'later-message-visible', locale: 'en', query: 'latency=450', text: 'Click "Add to cart: Arabic coffee" and check that "Added to cart" is visible', lab: 'passed' },
  { id: 'late-message-hidden-ar', locale: 'ar', query: 'latency=450', text: 'اضغط "أضف للسلة: قهوة عربية" وتحقق أن "تمت الإضافة للسلة" غير ظاهر', lab: 'failed' },
  { id: 'never-shown', locale: 'en', query: '', text: 'Open the cart and check that "Order placed" is not visible', lab: 'passed' },
  { id: 'after-redirect', locale: 'en', query: 'latency=450', text: 'Log in and check that "Wrong email or password" is not visible', lab: 'passed' },
  { id: 'total-right', locale: 'en', query: '', text: 'Add two items and check the total is 105 SAR', lab: 'passed' },
  { id: 'total-wrong', locale: 'en', query: '', text: 'Add two items and check the total is 100 SAR', lab: 'failed' },
  { id: 'coupon-bug-on', locale: 'en', query: '', text: 'Add two items, apply an expired coupon and check that "This coupon has expired" is visible', lab: 'failed' },
  { id: 'coupon-bug-off', locale: 'en', query: 'bugs=none', text: 'Add two items, apply an expired coupon and check that "This coupon has expired" is visible', lab: 'passed' },
  { id: 'clinic-fees', locale: 'en', query: 'app=mawid', text: 'Sign in, book two appointments, open my appointments and check the amount due is 350 SAR', lab: 'passed' },
  // Checks that would run too early: the app answers 500 ms, 1 s and 3 s after the click.
  // A short pause must never turn the screen from before the click into a pass.
  { id: 'slow-500-visible', locale: 'en', query: 'latency=500', text: 'Click "Add to cart: Arabic coffee" and check that "Added to cart" is visible', lab: 'passed' },
  { id: 'slow-1000-hidden', locale: 'en', query: 'latency=1000', text: 'Click "Add to cart: Arabic coffee" and check that "Added to cart" is not visible', lab: 'failed' },
  { id: 'slow-3000-hidden', locale: 'en', query: 'latency=3000', text: 'Click "Add to cart: Arabic coffee" and check that "Added to cart" is not visible', lab: 'failed' },
  { id: 'slow-3000-visible-ar', locale: 'ar', query: 'latency=3000', text: 'اضغط "أضف للسلة: قهوة عربية" وتحقق أن "تمت الإضافة للسلة" ظاهر', lab: 'passed' },
  // The total is 105 before the click and 60 after it. Checking "105" must fail however late the app answers.
  { id: 'slow-1000-stale-value', locale: 'en', query: 'latency=1000', text: 'Add two items, open the cart, click "Remove: Arabic coffee" and check the total is 105 SAR', lab: 'failed' },
  { id: 'slow-3000-stale-value', locale: 'en', query: 'latency=3000', text: 'Add two items, open the cart, click "Remove: Arabic coffee" and check the total is 105 SAR', lab: 'failed' },
  { id: 'slow-3000-new-value', locale: 'en', query: 'latency=3000', text: 'Add two items, open the cart, click "Remove: Arabic coffee" and check the total is 60 SAR', lab: 'passed' },
  // The link to the page you are already on changes nothing, so the check after it proves nothing: inconclusive, not passed.
  { id: 'silent-click', locale: 'en', query: '', text: 'Open the cart, click "Cart" and check that "Your cart is empty" is visible', lab: 'inconclusive' },
  { id: 'clinic-fees-bug', locale: 'ar', query: 'app=mawid&bugs=B3', text: 'سجل الدخول، احجز موعدين، افتح مواعيدي وتحقق أن المبلغ المطلوب 350 ريال', lab: 'failed' },
];

const PARITY_DIR = resolve(import.meta.dirname, '..', 'parity');

for (const item of CASES) {
  test(`parity case "${item.id}" is ${item.lab} in the Lab`, async ({ page }, testInfo) => {
    await openLab(page, item.locale, item.query);
    await say(page, item.text);
    const verdict = page.getByTestId('verdict');
    await expect(verdict).toBeVisible(VERDICT_WAIT);
    const result = await verdict.getAttribute('data-result');
    expect(result).toBe(item.lab);

    await page.getByTestId('tab-code').click();
    let code: string;
    if (result === 'passed') {
      code = await page.getByTestId('generated-code').inputValue();
    } else {
      await page.getByTestId('failing-code-box').locator('summary').click();
      code = await page.getByTestId('failing-code').inputValue();
    }
    expect(code).toContain("from '@playwright/test'");
    if (testInfo.project.name !== 'desktop') return;
    mkdirSync(PARITY_DIR, { recursive: true });
    writeFileSync(resolve(PARITY_DIR, `${item.id}.spec.ts`), code.endsWith('\n') ? code : `${code}\n`, 'utf8');
    writeFileSync(resolve(PARITY_DIR, `${item.id}.json`), `${JSON.stringify({ id: item.id, lab: result, text: item.text, query: item.query })}\n`, 'utf8');
  });
}
