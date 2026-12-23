import type { Locale, Result } from '@qa/core';

/**
 * Example tests offered in the Lab. `expected` is what a correct engine must
 * report on the demo shop as shipped (with its seeded bugs); null means the
 * sentence is intentionally not supported and must be reported as such.
 */
export interface Sample {
  id: string;
  locale: Locale;
  label: string;
  text: string;
  expected: Result | null;
}

export const SAMPLES: Sample[] = [
  {
    id: 'en-login',
    locale: 'en',
    label: 'Login works',
    text: 'Open the login page, type "demo@shop.test" in "Email", type "demo1234" in "Password", click "Log in", and check that "Welcome, Demo" is visible',
    expected: 'passed',
  },
  {
    id: 'en-cart-total',
    locale: 'en',
    label: 'Cart total adds up',
    text: 'Add two items, open the cart, and check that "105 SAR" is visible',
    expected: 'passed',
  },
  {
    id: 'en-expired-coupon',
    locale: 'en',
    label: 'Expired coupon message (finds a bug)',
    text: 'Log in, add two items, apply an expired coupon, and check that "This coupon has expired" is visible',
    expected: 'failed',
  },
  {
    id: 'en-unsupported',
    locale: 'en',
    label: 'A sentence it does not understand',
    text: 'Log in, add two items, apply an expired coupon, and check the error is clear.',
    expected: null,
  },
  {
    id: 'ar-login',
    locale: 'ar',
    label: 'تسجيل الدخول يشتغل',
    text: 'افتح صفحة تسجيل الدخول، اكتب "demo@shop.test" في "البريد الإلكتروني"، اكتب "demo1234" في "كلمة المرور"، اضغط "دخول"، وتحقق أن "أهلاً بك، ديمو" ظاهر',
    expected: 'passed',
  },
  {
    id: 'ar-cart-total',
    locale: 'ar',
    label: 'إجمالي السلة صحيح',
    text: 'أضف منتجين، افتح السلة، وتحقق أن "105 ريال" ظاهر',
    expected: 'passed',
  },
  {
    id: 'ar-expired-coupon',
    locale: 'ar',
    label: 'رسالة الكوبون المنتهي (يكشف خطأ)',
    text: 'سجل الدخول، أضف منتجين، طبق كوبون منتهي، وتحقق أن "انتهت صلاحية هذا الكوبون" ظاهر',
    expected: 'failed',
  },
  {
    id: 'ar-unsupported',
    locale: 'ar',
    label: 'جملة ما يفهمها',
    text: 'سجل الدخول، أضف منتجين، طبق كوبون منتهي، وتأكد أن رسالة الخطأ واضحة',
    expected: null,
  },
];
