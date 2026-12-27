import type { Locale, TestCase } from '@qa/core';
import { buildTestCase, lexiconFromMap, understand } from '@qa/language';
import type { DifferenceKind, TwinReport } from '@qa/twins';
import { profileById, shippedMap } from '../profiles';

/**
 * The seeded differences for the twin runs. Each is a switch in a demo app (?bugs=T1) that is wrong in one language
 * only. `want`, `in` and `text` say what has to be reported, written down before the first measurement. `from` lists
 * the languages the test is started in: a wrong result in Arabic makes the Arabic test fail by itself, so there the
 * twin run has nothing to add.
 *
 * Written by this project together with the feature, so it is development evidence, not an exam.
 */
export interface TwinCase {
  id: string;
  appId: 'dukkan' | 'mawid';
  problem: string;
  what: string;
  want: DifferenceKind;
  in: Locale;
  /** Part of the text of the difference, in either language. Empty when the difference is the whole page or the verdict. */
  text: string;
  from: readonly Locale[];
  en: string;
  ar: string;
}

const BOTH = ['en', 'ar'] as const;
const COUPON = { en: 'Add two items, open the cart, type "SAVE10" in "Coupon code", click "Apply" and check the total is 94.5 SAR', ar: 'أضف منتجين، افتح السلة، اكتب "SAVE10" في "كود الخصم"، اضغط "تطبيق" وتحقق أن الإجمالي 94.5 ريال' };
const ADD = { en: 'Click "Add to cart: Saffron" and check that "Added to cart" is visible', ar: 'اضغط "أضف للسلة: زعفران" وتحقق أن "تمت الإضافة للسلة" ظاهر' };
const EMPTY = { en: 'Open the cart page, check that "Your cart is empty" is visible', ar: 'افتح صفحة السلة وتحقق أن "سلتك فارغة" ظاهر' };
const INSURE = { en: 'Sign in, book one appointment, open my appointments, type "INS2024" in "Insurance number", click "Apply insurance" and check the amount due is 120 SAR', ar: 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اكتب "INS2024" في "رقم التأمين"، اضغط "تطبيق التأمين" وتحقق أن المبلغ المطلوب 120 ريال' };
const BOOK = { en: 'Sign in, click "Book: Dr. Huda", open my appointments and check the fees is 200 SAR', ar: 'سجل الدخول، اضغط "احجز: د. هدى"، افتح مواعيدي وتحقق أن مجموع الرسوم 200 ريال' };
const SIGN_IN = { en: 'Sign in and check that "Welcome, Sara" is visible', ar: 'سجل الدخول وتحقق أن "أهلاً بك، سارة" ظاهر' };

export const TWIN_SET: readonly TwinCase[] = [
  { id: 'S1', appId: 'dukkan', problem: 'T1', what: 'There is no subtotal in Arabic', want: 'missing', in: 'ar', text: 'Subtotal', from: BOTH, ...COUPON },
  { id: 'S2', appId: 'dukkan', problem: 'T2', what: 'A table heading is in English on the Arabic page', want: 'untranslated', in: 'ar', text: 'Qty', from: BOTH, ...COUPON },
  { id: 'S3', appId: 'dukkan', problem: 'T3', what: 'The word "Discount" is cut in English, the Arabic word fits', want: 'cut', in: 'en', text: 'Discount', from: BOTH, ...COUPON },
  { id: 'S4', appId: 'dukkan', problem: 'T4', what: 'The amounts of the cart keep the left-to-right order in Arabic', want: 'not-mirrored', in: 'ar', text: 'الإجمالي', from: BOTH, ...COUPON },
  { id: 'S5', appId: 'dukkan', problem: 'T5', what: 'The whole Arabic page is laid out from left to right', want: 'direction', in: 'ar', text: '', from: BOTH, ...EMPTY },
  { id: 'S6', appId: 'dukkan', problem: 'T6', what: 'The coupon takes 1% off instead of 10%, in Arabic only', want: 'verdict', in: 'ar', text: '', from: ['en'], ...COUPON },
  { id: 'S7', appId: 'dukkan', problem: 'T7', what: 'No link leads to the login page in English', want: 'missing', in: 'en', text: 'حسابي', from: BOTH, ...ADD },
  { id: 'C1', appId: 'mawid', problem: 'T1', what: 'A heading is in Arabic on the English page', want: 'untranslated', in: 'en', text: 'دخول المراجعين', from: BOTH, ...SIGN_IN },
  { id: 'C2', appId: 'mawid', problem: 'T2', what: 'The words on a button are cut in Arabic', want: 'cut', in: 'ar', text: 'تطبيق التأمين', from: BOTH, ...INSURE },
  { id: 'C3', appId: 'mawid', problem: 'T3', what: 'The whole English page is laid out from right to left', want: 'direction', in: 'en', text: '', from: BOTH, ...SIGN_IN },
  { id: 'C4', appId: 'mawid', problem: 'T4', what: 'A message stays on the left in Arabic', want: 'not-mirrored', in: 'ar', text: 'أهلاً بك، سارة', from: BOTH, ...SIGN_IN },
  { id: 'C5', appId: 'mawid', problem: 'T5', what: 'An appointment cannot be cancelled in English', want: 'missing', in: 'en', text: 'إلغاء', from: BOTH, ...BOOK },
  { id: 'C6', appId: 'mawid', problem: 'T6', what: 'The insurance covers 2% instead of 20%, in English only', want: 'verdict', in: 'en', text: '', from: ['ar'], ...INSURE },
  { id: 'C7', appId: 'mawid', problem: 'T7', what: 'The specialties are in English on the Arabic page', want: 'untranslated', in: 'ar', text: 'Dental', from: BOTH, ...SIGN_IN },
];

export const findsTwin = (one: TwinCase, report: TwinReport): boolean => report.differences.some((each) => each.kind === one.want && each.in === one.in && `${each.text}\n${each.other ?? ''}`.includes(one.text));

export function twinTest(one: TwinCase, locale: Locale): TestCase {
  const profile = profileById(one.appId);
  const map = shippedMap(one.appId, locale);
  const test = map ? buildTestCase(understand(one[locale], { profile, lexicon: lexiconFromMap(map), locale }), profile) : null;
  if (!test) throw new Error(`Not understood: ${one[locale]}`);
  return test;
}
