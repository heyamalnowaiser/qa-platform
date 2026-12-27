import type { Locale, TestCase } from '@qa/core';
import type { FailureKind, FailureReport, FailureWhy } from '@qa/failures';
import { buildTestCase, lexiconFromMap, understand } from '@qa/language';
import { profileById, shippedMap } from '../profiles';

/**
 * The seeded problems for the failure simulation. Each is a switch in a demo app (?bugs=F1), and each was
 * put there so that an ordinary run does not see it: the test below passes with the problem on. `want` is
 * what has to be said about it, written down before the first measurement.
 *
 * Written by this project together with the feature, so it is development evidence, not an exam.
 */
export interface FailureCase {
  id: string;
  appId: 'dukkan' | 'mawid';
  /** The seeded problem. */
  problem: string;
  what: string;
  kind: FailureKind;
  want: FailureWhy;
  en: string;
  ar: string;
}

const ORDER = { en: 'Log in, add one item, open the cart, click "Checkout" and check that "Order placed" is visible', ar: 'سجل الدخول، أضف منتج واحد، افتح السلة، اضغط "إتمام الطلب" وتحقق أن "تم استلام طلبك" ظاهر' };
const COUPON = { en: 'Add two items, open the cart, type "SAVE10" in "Coupon code", click "Apply" and check the total is 94.5 SAR', ar: 'أضف منتجين، افتح السلة، اكتب "SAVE10" في "كود الخصم"، اضغط "تطبيق" وتحقق أن الإجمالي 94.5 ريال' };
const ADD = { en: 'Click "Add to cart: Saffron" and check that "Added to cart" is visible', ar: 'اضغط "أضف للسلة: زعفران" وتحقق أن "تمت الإضافة للسلة" ظاهر' };
const BOOK = { en: 'Sign in, click "Book: Dr. Huda", open my appointments and check the fees is 200 SAR', ar: 'سجل الدخول، اضغط "احجز: د. هدى"، افتح مواعيدي وتحقق أن مجموع الرسوم 200 ريال' };
const INSURE = { en: 'Sign in, book one appointment, open my appointments, type "INS2024" in "Insurance number", click "Apply insurance" and check that "Insurance applied: 20% covered" is visible', ar: 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اكتب "INS2024" في "رقم التأمين"، اضغط "تطبيق التأمين" وتحقق أن "تم تطبيق التأمين: تغطية 20%" ظاهر' };
const PAY = { en: 'Sign in, book one appointment, open my appointments, click "Confirm and pay" and check that "Payment received" is visible', ar: 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اضغط "تأكيد ودفع" وتحقق أن "تم استلام الدفع" ظاهر' };
const SIGN_IN = { en: 'Sign in and check that "Welcome, Sara" is visible', ar: 'سجل الدخول وتحقق أن "أهلاً بك، سارة" ظاهر' };

export const FAILURE_SET: readonly FailureCase[] = [
  { id: 'S1', appId: 'dukkan', problem: 'F1', what: 'An order the server refused is confirmed', kind: 'api', want: 'said-done', ...ORDER },
  { id: 'S2', appId: 'dukkan', problem: 'F2', what: 'Without a connection, "Add to cart" says nothing', kind: 'offline', want: 'nothing-said', ...ADD },
  { id: 'S3', appId: 'dukkan', problem: 'F3', what: 'When the server refuses the coupon, the page waits for ever', kind: 'api', want: 'endless', ...COUPON },
  { id: 'S4', appId: 'dukkan', problem: 'F4', what: 'A slow answer is waited for without any sign', kind: 'slow', want: 'no-sign', ...COUPON },
  { id: 'S5', appId: 'dukkan', problem: 'F5', what: 'Two quick presses send the order twice, and nothing shows it', kind: 'double', want: 'sent-twice', ...ORDER },
  { id: 'S6', appId: 'dukkan', problem: 'F6', what: 'Without a connection, the coupon that was typed is gone', kind: 'offline', want: 'typed-lost', ...COUPON },
  { id: 'S7', appId: 'dukkan', problem: 'F7', what: 'An order that is not answered soon is sent a second time', kind: 'slow', want: 'sent-twice', ...ORDER },
  { id: 'C1', appId: 'mawid', problem: 'F1', what: 'When the session has ended, booking says nothing', kind: 'session', want: 'nothing-said', ...BOOK },
  { id: 'C2', appId: 'mawid', problem: 'F2', what: 'A payment is confirmed although the session had ended', kind: 'session', want: 'said-done', ...PAY },
  { id: 'C3', appId: 'mawid', problem: 'F3', what: 'When the server fails, the insurance number that was typed is gone', kind: 'api', want: 'typed-lost', ...INSURE },
  { id: 'C4', appId: 'mawid', problem: 'F4', what: 'Without a connection, booking waits for ever', kind: 'offline', want: 'endless', ...BOOK },
  { id: 'C5', appId: 'mawid', problem: 'F5', what: 'An answer that took long is thrown away', kind: 'slow', want: 'broke', ...INSURE },
  { id: 'C6', appId: 'mawid', problem: 'F6', what: 'Two quick presses pay twice, and nothing shows it', kind: 'double', want: 'sent-twice', ...PAY },
  { id: 'C7', appId: 'mawid', problem: 'F7', what: 'When the server fails, signing in says nothing', kind: 'api', want: 'nothing-said', ...SIGN_IN },
];

export const finds = (one: FailureCase, report: FailureReport): boolean => report.results.some((each) => each.outcome === 'bad' && each.kind === one.kind && each.why === one.want);

/** The two tests of a case. A sentence that is not understood is a mistake in this file. */
export function failureTest(one: FailureCase, locale: Locale): TestCase {
  const profile = profileById(one.appId);
  const map = shippedMap(one.appId, locale);
  const test = map ? buildTestCase(understand(one[locale], { profile, lexicon: lexiconFromMap(map), locale }), profile) : null;
  if (!test) throw new Error(`Not understood: ${one[locale]}`);
  return test;
}
