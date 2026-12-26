import type { Locale, TestCase } from '@qa/core';
import { buildTestCase, lexiconFromMap, understand } from '@qa/language';
import type { AdviceCode, Persona, Way } from '@qa/personas';
import { profileById, shippedMap } from '../profiles';

/**
 * The seeded problems for the tester personalities. Each is a switch in a demo app (?bugs=P1), and each
 * was put there so that an ordinary run does not see it: the test below passes with the problem on.
 * `want` is what the personality has to say, written down before it was asked.
 *
 * Written by this project together with the feature, so it is development evidence, not an exam.
 */
export interface PersonaCase {
  id: string;
  appId: 'dukkan' | 'mawid';
  /** The seeded problem. */
  problem: string;
  what: string;
  persona: Persona;
  way: Way | null;
  /** A bug, or a piece of advice with this code. */
  want: 'bug' | AdviceCode;
  /** Needs a real browser: the Lab cannot do it. */
  localOnly?: true;
  en: string;
  ar: string;
}

export const PERSONA_SET: readonly PersonaCase[] = [
  { id: 'I1', appId: 'dukkan', problem: 'P1', what: 'A second quick press on "Checkout" covers the order with an error', persona: 'impatient', way: 'double', want: 'bug', en: 'Log in, add one item, open the cart, click "Checkout" and check that "Order placed" is visible', ar: 'سجل الدخول، أضف منتج واحد، افتح السلة، اضغط "إتمام الطلب" وتحقق أن "تم استلام طلبك" ظاهر' },
  { id: 'I2', appId: 'dukkan', problem: 'P2', what: 'A page loaded again while it was adding a product takes no more products', persona: 'impatient', way: 'reload', want: 'bug', en: 'Click "Add to cart: Saffron" and check that "Cart (1)" is visible', ar: 'اضغط "أضف للسلة: زعفران" وتحقق أن "السلة (1)" ظاهر' },
  { id: 'I3', appId: 'dukkan', problem: 'P8', what: 'The coupon is lost when the page is left and opened again before the answer', persona: 'impatient', way: 'back', want: 'bug', localOnly: true, en: 'Add two items, open the cart, type "SAVE10" in "Coupon code", click "Apply" and check the total is 94.5 SAR', ar: 'أضف منتجين، افتح السلة، اكتب "SAVE10" في "كود الخصم"، اضغط "تطبيق" وتحقق أن الإجمالي 94.5 ريال' },
  { id: 'I4', appId: 'mawid', problem: 'P1', what: 'Two quick presses on "Book" book the same doctor twice', persona: 'impatient', way: 'double', want: 'bug', en: 'Sign in, click "Book: Dr. Huda", open my appointments and check the fees is 200 SAR', ar: 'سجل الدخول، اضغط "احجز: د. هدى"، افتح مواعيدي وتحقق أن مجموع الرسوم 200 ريال' },
  { id: 'I5', appId: 'mawid', problem: 'P2', what: 'A booking is lost when the page is left before the answer', persona: 'impatient', way: 'hurry', want: 'bug', en: 'Sign in, click "Book: Dr. Omar", open my appointments and check the fees is 250 SAR', ar: 'سجل الدخول، اضغط "احجز: د. عمر"، افتح مواعيدي وتحقق أن مجموع الرسوم 250 ريال' },
  { id: 'N1', appId: 'dukkan', problem: 'P3', what: 'After the login form was sent empty once, the right password is refused', persona: 'new', way: 'early', want: 'bug', en: 'Log in and check that "Welcome, Demo" is visible', ar: 'سجل الدخول وتحقق أن "أهلاً بك، ديمو" ظاهر' },
  { id: 'N2', appId: 'dukkan', problem: 'P4', what: 'The "Cart" link does nothing', persona: 'new', way: 'links', want: 'bug', en: 'Add two items, open the cart and check the total is 105 SAR', ar: 'أضف منتجين، افتح السلة وتحقق أن الإجمالي 105 ريال' },
  { id: 'N3', appId: 'mawid', problem: 'P3', what: 'After "Apply insurance" was pressed too early, the right number is not found', persona: 'new', way: 'early', want: 'bug', en: 'Sign in, book one appointment, open my appointments, type "INS2024" in "Insurance number", click "Apply insurance" and check that "Insurance applied: 20% covered" is visible', ar: 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اكتب "INS2024" في "رقم التأمين"، اضغط "تطبيق التأمين" وتحقق أن "تم تطبيق التأمين: تغطية 20%" ظاهر' },
  { id: 'N4', appId: 'mawid', problem: 'P4', what: 'No link leads to "My appointments"', persona: 'new', way: 'links', want: 'no-way', en: 'Open my appointments and check that "No appointments yet" is visible', ar: 'افتح مواعيدي وتحقق أن "ما عندك مواعيد" ظاهر' },
  { id: 'N5', appId: 'mawid', problem: 'P5', what: 'Nothing on the screen says what the insurance field is for', persona: 'new', way: null, want: 'no-label', en: 'Sign in, book one appointment, open my appointments, type "WRONG" in "Insurance number", click "Apply insurance" and check that "Insurance not found" is visible', ar: 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اكتب "WRONG" في "رقم التأمين"، اضغط "تطبيق التأمين" وتحقق أن "التأمين غير موجود" ظاهر' },
  { id: 'N6', appId: 'dukkan', problem: 'B20', what: 'Sending the empty login form does nothing', persona: 'new', way: null, want: 'no-answer', en: 'Log in and check that "Welcome, Demo" is visible', ar: 'سجل الدخول وتحقق أن "أهلاً بك، ديمو" ظاهر' },
  { id: 'K1', appId: 'dukkan', problem: 'P5', what: '"Checkout" is never reached with the Tab key', persona: 'keyboard', way: 'keys', want: 'bug', localOnly: true, en: 'Log in, add one item, open the cart, click "Checkout" and check that "Order placed" is visible', ar: 'سجل الدخول، أضف منتج واحد، افتح السلة، اضغط "إتمام الطلب" وتحقق أن "تم استلام طلبك" ظاهر' },
  { id: 'K2', appId: 'dukkan', problem: 'P6', what: 'No key presses "Apply"', persona: 'keyboard', way: 'keys', want: 'bug', localOnly: true, en: 'Add two items, open the cart, type "SAVE10" in "Coupon code", click "Apply" and check the total is 94.5 SAR', ar: 'أضف منتجين، افتح السلة، اكتب "SAVE10" في "كود الخصم"، اضغط "تطبيق" وتحقق أن الإجمالي 94.5 ريال' },
  { id: 'K3', appId: 'mawid', problem: 'P6', what: 'The Tab key does not leave the insurance field', persona: 'keyboard', way: 'keys', want: 'bug', localOnly: true, en: 'Sign in, book one appointment, open my appointments, type "INS2024" in "Insurance number", click "Apply insurance" and check that "Insurance applied: 20% covered" is visible', ar: 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اكتب "INS2024" في "رقم التأمين"، اضغط "تطبيق التأمين" وتحقق أن "تم تطبيق التأمين: تغطية 20%" ظاهر' },
  { id: 'K4', appId: 'dukkan', problem: 'P7', what: 'Nothing shows that "Add to cart" has the keyboard focus', persona: 'keyboard', way: null, want: 'no-focus-sign', localOnly: true, en: 'Click "Add to cart: Saffron" and check that "Added to cart" is visible', ar: 'اضغط "أضف للسلة: زعفران" وتحقق أن "تمت الإضافة للسلة" ظاهر' },
];

/** The two tests of a case. A sentence that is not understood is a mistake in this file. */
export function personaTest(one: PersonaCase, locale: Locale): TestCase {
  const profile = profileById(one.appId);
  const map = shippedMap(one.appId, locale);
  const test = map ? buildTestCase(understand(one[locale], { profile, lexicon: lexiconFromMap(map), locale }), profile) : null;
  if (!test) throw new Error(`Not understood: ${one[locale]}`);
  return test;
}
