import type { Locale, Result } from '@qa/core';

/**
 * Example sentences offered in the Lab, written the way people talk.
 * `expect` is what a correct engine must do with each on the demo shop as
 * shipped (with its seeded bugs). The unit and browser tests check all of them.
 */
export type SampleExpectation =
  | { kind: 'verdict'; result: Result }
  /** No expected result was stated: the Lab proposes one and waits for a click. */
  | { kind: 'assumption' }
  /** A broad goal: the Lab offers scenarios instead of guessing one test. */
  | { kind: 'goal' }
  /** A vague check: the Lab shows what the app said and asks the user to judge. */
  | { kind: 'judgement' };

export interface Sample {
  id: string;
  locale: Locale;
  label: string;
  text: string;
  expect: SampleExpectation;
}

export const SAMPLES: Sample[] = [
  { id: 'en-login', locale: 'en', label: 'Login works', text: 'Log in and make sure I see Welcome, Demo', expect: { kind: 'verdict', result: 'passed' } },
  { id: 'en-cart-total', locale: 'en', label: 'Cart total adds up', text: 'Log in, add two items to the cart and check the total is 105 SAR', expect: { kind: 'verdict', result: 'passed' } },
  { id: 'en-expired-coupon', locale: 'en', label: 'Expired coupon message (finds a bug)', text: 'Add two items, apply an expired coupon and check that "This coupon has expired" is visible', expect: { kind: 'verdict', result: 'failed' } },
  { id: 'en-negative', locale: 'en', label: 'A negative test', text: 'Try to log in with a wrong password and see what happens', expect: { kind: 'assumption' } },
  { id: 'en-vague', locale: 'en', label: 'A vague check', text: 'Log in, add two items, apply an expired coupon, and check the error is clear.', expect: { kind: 'judgement' } },
  { id: 'en-goal', locale: 'en', label: 'A broad goal', text: 'Test the cart for me', expect: { kind: 'goal' } },
  { id: 'ar-login', locale: 'ar', label: 'تسجيل الدخول يشتغل', text: 'سجل دخول وتأكد إنه يطلع أهلاً بك، ديمو', expect: { kind: 'verdict', result: 'passed' } },
  { id: 'ar-cart-total', locale: 'ar', label: 'مجموع السلة صحيح', text: 'سجل دخول وضيف منتجين للسلة وتأكد إن المجموع 105 ريال', expect: { kind: 'verdict', result: 'passed' } },
  { id: 'ar-expired-coupon', locale: 'ar', label: 'رسالة الكوبون المنتهي (يكشف خطأ)', text: 'ضيف منتجين وطبق كوبون منتهي وتحقق أن "انتهت صلاحية هذا الكوبون" ظاهر', expect: { kind: 'verdict', result: 'failed' } },
  { id: 'ar-negative', locale: 'ar', label: 'اختبار سلبي', text: 'جرب أدخل بكلمة مرور غلط وشف وش يصير', expect: { kind: 'assumption' } },
  { id: 'ar-vague', locale: 'ar', label: 'تحقق عام', text: 'سجل الدخول، أضف منتجين، طبق كوبون منتهي، وتأكد أن رسالة الخطأ واضحة', expect: { kind: 'judgement' } },
  { id: 'ar-goal', locale: 'ar', label: 'هدف واسع', text: 'اختبر لي السلة', expect: { kind: 'goal' } },
];

/** Examples for the Mawid demo clinic. As shipped it has no bug switched on, so these pass. */
export const CLINIC_SAMPLES: Sample[] = [
  { id: 'en-clinic-signin', locale: 'en', label: 'Sign-in works', text: 'Sign in and make sure I see Welcome, Sara', expect: { kind: 'verdict', result: 'passed' } },
  { id: 'en-clinic-fees', locale: 'en', label: 'Fees add up', text: 'Sign in, book two appointments and check the amount due is 350 SAR', expect: { kind: 'verdict', result: 'passed' } },
  { id: 'en-clinic-guest', locale: 'en', label: 'A visitor cannot book', text: 'Click "Book: Dr. Salem" and check that "Sign in to book an appointment" is visible', expect: { kind: 'verdict', result: 'passed' } },
  { id: 'en-clinic-goal', locale: 'en', label: 'A broad goal', text: 'Test my appointments for me', expect: { kind: 'goal' } },
  { id: 'ar-clinic-signin', locale: 'ar', label: 'الدخول يشتغل', text: 'سجل دخول وتأكد إنه يطلع أهلاً بك، سارة', expect: { kind: 'verdict', result: 'passed' } },
  { id: 'ar-clinic-fees', locale: 'ar', label: 'الرسوم مضبوطة', text: 'سجل دخول واحجز موعدين وتأكد إن المبلغ المطلوب 350 ريال', expect: { kind: 'verdict', result: 'passed' } },
  { id: 'ar-clinic-guest', locale: 'ar', label: 'الزائر ما يقدر يحجز', text: 'اضغط "احجز: د. سالم" وتحقق أن "سجّل الدخول لحجز موعد" ظاهر', expect: { kind: 'verdict', result: 'passed' } },
  { id: 'ar-clinic-goal', locale: 'ar', label: 'هدف واسع', text: 'اختبر لي مواعيدي', expect: { kind: 'goal' } },
];

/** Tests added to an empty library with one click, so Home has something real to summarise. */
export const STARTER_IDS: Record<Locale, string[]> = {
  en: ['en-login', 'en-cart-total', 'en-expired-coupon'],
  ar: ['ar-login', 'ar-cart-total', 'ar-expired-coupon'],
};
