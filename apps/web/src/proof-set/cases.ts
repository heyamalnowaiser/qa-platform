import type { Locale, TestCase } from '@qa/core';
import { buildTestCase, lexiconFromMap, understand } from '@qa/language';
import type { NotProvenWhy, ProofOutcome } from '@qa/proof';
import { profileById, shippedMap } from '../profiles';

/**
 * The proof set: tests whose worth is known before "Prove it can fail" looks at them.
 *
 * The right answer does not come from the feature itself. Each strong and each weak test names a
 * seeded bug in the demo app that breaks the very thing the test is about. A strong test fails when
 * that bug is switched on; a weak one still passes. `proof-set.test.ts` checks that first, and only
 * then asks the feature.
 *
 * Written by this project together with the feature, so it is development evidence, not an exam.
 * It is a set of its own: nothing here is part of the benchmark or of its targets.
 */
export interface ProofCase {
  id: string;
  appId: 'dukkan' | 'mawid';
  en: string;
  ar: string;
  expect: ProofOutcome;
  /** For "not proven": the reason that must be given. */
  why?: NotProvenWhy;
  /** The seeded bug that shows, without this feature, whether the test notices anything. */
  bug?: string;
}

const strong = (id: string, appId: ProofCase['appId'], bug: string, en: string, ar: string): ProofCase => ({ id, appId, bug, en, ar, expect: 'proven' });
const weak = (id: string, appId: ProofCase['appId'], bug: string, en: string, ar: string): ProofCase => ({ id, appId, bug, en, ar, expect: 'weak' });
const none = (id: string, appId: ProofCase['appId'], why: NotProvenWhy, en: string, ar: string): ProofCase => ({ id, appId, why, en, ar, expect: 'not-proven' });

export const PROOF_SET: readonly ProofCase[] = [
  strong('P1', 'dukkan', 'B14', 'Click "Add to cart: Saffron" and check that "Added to cart" is visible', 'اضغط "أضف للسلة: زعفران" وتحقق أن "تمت الإضافة للسلة" ظاهر'),
  strong('P2', 'dukkan', 'B4', 'Click "Add to cart: Cardamom", click "Add to cart: Cardamom", open the cart and check the total is 70 SAR', 'اضغط "أضف للسلة: هيل"، اضغط "أضف للسلة: هيل"، افتح السلة وتحقق أن الإجمالي 70 ريال'),
  strong('P3', 'dukkan', 'B12', 'Add one item, open the cart, type "WRONG" in "Coupon code", click "Apply" and check that "Coupon not found" is visible', 'أضف منتج واحد، افتح السلة، اكتب "WRONG" في "كود الخصم"، اضغط "تطبيق" وتحقق أن "الكوبون غير موجود" ظاهر'),
  strong('P4', 'dukkan', 'B18', 'Open the cart and check that "Your cart is empty" is visible', 'افتح السلة وتحقق أن "سلتك فارغة" ظاهر'),
  strong('P5', 'dukkan', 'B10', 'Log in, click "Log out" and check that "Welcome, Demo" is not visible and check that "Account" is visible', 'سجل الدخول، اضغط "تسجيل الخروج" وتحقق أن "أهلاً بك، ديمو" غير ظاهر وتحقق أن "حسابي" ظاهر'),
  strong('P6', 'mawid', 'B14', 'Sign in, click "Book: Dr. Omar" and check that "Appointment booked" is visible', 'سجل الدخول، اضغط "احجز: د. عمر" وتحقق أن "تم حجز الموعد" ظاهر'),
  strong('P7', 'mawid', 'B15', 'Sign in, click "Book: Dr. Huda", open my appointments and check the fees is 200 SAR', 'سجل الدخول، اضغط "احجز: د. هدى"، افتح مواعيدي وتحقق أن مجموع الرسوم 200 ريال'),
  strong('P8', 'mawid', 'B6', 'Sign in, book one appointment, open my appointments, type "WRONG" in "Insurance number", click "Apply insurance" and check that "Insurance not found" is visible', 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اكتب "WRONG" في "رقم التأمين"، اضغط "تطبيق التأمين" وتحقق أن "التأمين غير موجود" ظاهر'),
  strong('P9', 'mawid', 'B17', 'Open my appointments and check that "No appointments yet" is visible', 'افتح مواعيدي وتحقق أن "ما عندك مواعيد" ظاهر'),
  strong('P10', 'mawid', 'B3', 'Sign in, book two appointments, open my appointments and check the amount due is 350 SAR', 'سجل الدخول، احجز موعدين، افتح مواعيدي وتحقق أن المبلغ المطلوب 350 ريال'),

  weak('P11', 'dukkan', 'B14', 'Click "Add to cart: Saffron" and check that "Saffron" is visible', 'اضغط "أضف للسلة: زعفران" وتحقق أن "زعفران" ظاهر'),
  weak('P12', 'dukkan', 'B15', 'Click "Add to cart: Saffron" and check that "Order placed" is not visible', 'اضغط "أضف للسلة: زعفران" وتحقق أن "تم استلام طلبك" غير ظاهر'),
  weak('P13', 'dukkan', 'B18', 'Open the cart and check that "Dukkan" is visible', 'افتح السلة وتحقق أن "دكان" ظاهر'),
  weak('P14', 'dukkan', 'B11', 'Open the login page, type "demo@shop.test" in "Email", type "wrong1" in "Password", click "Log in" and check that "Dukkan" is visible', 'افتح صفحة تسجيل الدخول، اكتب "demo@shop.test" في "البريد الإلكتروني"، اكتب "wrong1" في "كلمة المرور"، اضغط "دخول" وتحقق أن "دكان" ظاهر'),
  weak('P15', 'dukkan', 'B12', 'Add one item, open the cart, type "WRONG" in "Coupon code", click "Apply" and check that "Coupon code" is visible', 'أضف منتج واحد، افتح السلة، اكتب "WRONG" في "كود الخصم"، اضغط "تطبيق" وتحقق أن "كود الخصم" ظاهر'),
  weak('P16', 'mawid', 'B14', 'Sign in, click "Book: Dr. Omar" and check that "Dr. Omar" is visible', 'سجل الدخول، اضغط "احجز: د. عمر" وتحقق أن "د. عمر" ظاهر'),
  weak('P17', 'mawid', 'B17', 'Open my appointments and check that "My appointments" is visible', 'افتح مواعيدي وتحقق أن "مواعيدي" ظاهر'),
  weak('P18', 'mawid', 'B6', 'Sign in, book one appointment, open my appointments, type "WRONG" in "Insurance number", click "Apply insurance" and check that "Insurance applied" is not visible', 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اكتب "WRONG" في "رقم التأمين"، اضغط "تطبيق التأمين" وتحقق أن "تم تطبيق التأمين" غير ظاهر'),
  weak('P19', 'mawid', 'B10', 'Sign in, click "Sign out" and check that "Doctors" is visible', 'سجل الدخول، اضغط "تسجيل الخروج" وتحقق أن "الأطباء" ظاهر'),
  weak('P20', 'mawid', 'B11', 'Open the sign in page, type "0500000000" in "Mobile number", type "9999" in "PIN", click "Sign in" and check that "Mawid" is visible', 'افتح صفحة تسجيل الدخول، اكتب "0500000000" في "رقم الجوال"، اكتب "9999" في "الرمز السري"، اضغط "دخول" وتحقق أن "موعد" ظاهر'),

  none('P21', 'dukkan', 'not-passing', 'Open the cart and check that "Free gold" is visible', 'افتح السلة وتحقق أن "ذهب مجاني" ظاهر'),
  none('P22', 'dukkan', 'not-passing', 'Click "Add to cart: Gold" and check that "Added to cart" is visible', 'اضغط "أضف للسلة: ذهب" وتحقق أن "تمت الإضافة للسلة" ظاهر'),
  none('P23', 'mawid', 'not-passing', 'Sign in, book one appointment, open my appointments and check the fees is 999 SAR', 'سجل الدخول، احجز موعد واحد، افتح مواعيدي وتحقق أن مجموع الرسوم 999 ريال'),
  none('P24', 'mawid', 'not-passing', 'Click "Book: Dr. Nobody" and check that "Appointment booked" is visible', 'اضغط "احجز: د. لا أحد" وتحقق أن "تم حجز الموعد" ظاهر'),
];

/** Every sentence of the set as a test, in both languages. */
export function proofTests(): Array<{ one: ProofCase; locale: Locale; test: TestCase }> {
  return PROOF_SET.flatMap((one) =>
    (['en', 'ar'] as const).map((locale) => {
      const profile = profileById(one.appId);
      const map = shippedMap(one.appId, locale);
      const test = map ? buildTestCase(understand(one[locale], { profile, lexicon: lexiconFromMap(map), locale }), profile) : null;
      if (!test) throw new Error(`Not understood: ${one[locale]}`);
      return { one, locale, test };
    }),
  );
}
