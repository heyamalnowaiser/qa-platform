import type { LineAnswer } from '@qa/authoring';

/**
 * Bug reports about bugs that are really seeded in the demo apps, written the way people write them.
 * Each is read, made into a test, and run with its bug on (it must fail and show the bug) and with no
 * bug at all (it must say "did not reproduce"). `answers` are the questions a person has to settle first.
 */
export interface KnownReport {
  id: string;
  app: 'dukkan' | 'mawid';
  bug: string;
  text: string;
  answers?: Record<string, LineAnswer>;
}

export const REPORTS: KnownReport[] = [
  {
    id: 'en-expired',
    app: 'dukkan',
    bug: 'B1',
    text: `Expired coupon shows Error 17
Steps to reproduce:
1. Add coffee to the cart
2. Open the cart
3. Type OLD2020 in the coupon field
4. Click Apply
Expected result: "This coupon has expired" appears
Actual result: It shows "Error 17"
Environment: Chrome 140, Windows 11`,
    answers: { '3': { ok: true } },
  },
  {
    id: 'ar-expired',
    app: 'dukkan',
    bug: 'B1',
    text: `1. أضف زعفران للسلة وافتح السلة
2. اكتب OLD2020 في كود الخصم واضغط تطبيق ويطلع "خطأ 17" بدل "انتهت صلاحية هذا الكوبون"`,
  },
  {
    id: 'en-stacked',
    app: 'dukkan',
    bug: 'B2',
    text: `Same coupon twice
1. Add Arabic coffee
2. Go to cart
3. Apply coupon SAVE10
4. Apply coupon SAVE10 again
The total should be 40.50 but it is 36`,
  },
  {
    id: 'en-empty-password',
    app: 'dukkan',
    bug: 'B3',
    text: `# Login accepts an empty password

**Steps to reproduce**
1. Open the login page
2. Email: demo@shop.test
3. Leave the password empty
4. Click Log in

**Expected**
"Wrong email or password" appears

**Actual**
"Welcome, Demo"`,
  },
  {
    id: 'ar-remove',
    app: 'dukkan',
    bug: 'B9',
    text: `السلة ما تفضى بعد الطلب
الخطوات:
- سجل دخول
- أضف علبة تمر للسلة
- افتح السلة
- اضغط إتمام الطلب
المتوقع: تظهر "سلتك فارغة"
الفعلي: المنتج باقي في السلة`,
    answers: { '4': { ok: true } },
  },
  {
    id: 'en-gherkin',
    app: 'dukkan',
    bug: 'B12',
    text: `Given the cart is open
When I type NOPE in the coupon code
And I click Apply
Then "Coupon not found" appears`,
    // The coupon box only shows with something in the cart, which the report forgot to say.
    answers: { '1': { text: 'Open the cart' }, '2': { ok: true } },
  },
  {
    id: 'ar-insurance',
    app: 'mawid',
    bug: 'B6',
    text: `تأمين غير معروف يعرض رمز داخلي
الخطوات
١. افتح مواعيدي
٢. اكتب "ABC" في "رقم التأمين"
٣. اضغط "تطبيق التأمين"
المفروض: تظهر "التأمين غير موجود"
اللي صار: يطلع ERR_INS_404`,
    answers: { '4': { ok: true } },
  },
  {
    id: 'en-visitor',
    app: 'mawid',
    bug: 'B1',
    text: `Bug: a visitor can book
How to reproduce:
1) Click "Book: Dr. Huda" without signing in
Expected: "Sign in to book an appointment" is shown
Actual: "Appointment booked" is shown`,
    answers: { '3': { text: 'Click "Book: Dr. Huda"' } },
  },
];
