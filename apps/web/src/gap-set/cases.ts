import type { AppProfile, Locale } from '@qa/core';

/**
 * New cases for the known gaps of Stage 10 (docs/DECISIONS.md, 190 onwards). The faults, the wanted answers and the
 * reference scenarios were committed before the first run. We wrote the app, the faults and the fixes: development
 * evidence, not an exam. The held-out exam was not opened and no case of it was guessed.
 *
 * One correction after the first run, in the wording only: the flow was called "pick two tickets", and "pick" is
 * a word for pressing a button, so no sentence with it could be read. It is "add two tickets" now. No answer changed.
 */
export const masarProfile: AppProfile = {
  id: 'masar',
  names: { en: 'Masar tickets', ar: 'تذاكر مسار' },
  basePath: 'demo/masar/',
  localeQuery: 'lang',
  startPageId: 'trips',
  pages: [
    { id: 'trips', route: '#/', names: { en: ['trips'], ar: ['الرحلات'] } },
    { id: 'enter', route: '#/enter', names: { en: ['enter'], ar: ['دخول العملاء'] } },
    { id: 'basket', route: '#/basket', names: { en: ['basket'], ar: ['تذاكري'] } },
    { id: 'help', route: '#/help', names: { en: ['help'], ar: ['المساعدة'] } },
  ],
  macros: [
    {
      id: 'enter',
      phrases: { en: [{ text: 'enter as Noura' }], ar: [{ text: 'ادخل بحساب نورة' }] },
      steps: {
        en: ['Open the enter page', 'Type "0555000111" in "Phone"', 'Type "masar-77" in "Password"', 'Click "Continue"'],
        ar: ['افتح صفحة دخول العملاء', 'اكتب "0555000111" في "الجوال"', 'اكتب "masar-77" في "كلمة المرور"', 'اضغط "متابعة"'],
      },
      success: { en: 'Good to see you, Noura', ar: 'حياك الله يا نورة' },
      failure: { en: 'The phone or the password is wrong', ar: 'الجوال أو كلمة المرور غير صحيحة' },
    },
    {
      id: 'pick',
      phrases: { en: [{ text: 'add {n} tickets' }, { text: 'add one ticket', count: 1 }], ar: [{ text: 'أضف {n} تذاكر' }, { text: 'أضف تذكرة واحدة', count: 1 }, { text: 'أضف تذكرتين', count: 2 }] },
      steps: { en: ['Open the trips page'], ar: ['افتح صفحة الرحلات'] },
      each: { en: ['Click "Pick: Jeddah"', 'Click "Pick: Abha"', 'Click "Pick: Tabuk"'], ar: ['اضغط "اختر: جدة"', 'اضغط "اختر: أبها"', 'اضغط "اختر: تبوك"'] },
    },
  ],
  keepsStateOnReload: false,
  inputs: [{ field: { en: 'Voucher', ar: 'القسيمة' }, values: ['BUS25', 'BUS00', 'NOPE'] }],
};

export interface Fault {
  id: string;
  what: string;
  /** For a critical one: a test of what the app must do, and the verdict a tester would expect with the fault on. */
  critical?: Record<Locale, string>;
}

const PAY = {
  en: 'Enter as Noura, add one ticket, open the basket page, click "Pay" and check that "Your tickets are booked" is visible',
  ar: 'ادخل بحساب نورة، أضف تذكرة واحدة، افتح صفحة تذاكري، اضغط "ادفع" وتحقق أن "تم حجز تذاكرك" ظاهر',
};

/** Every one of them is a real fault, so exploring should report each. A critical one should end "failed", never "passed". */
export const FAULTS: Fault[] = [
  { id: 'G1', what: '"Pay" is switched off for a signed-in customer', critical: PAY },
  { id: 'G2', what: 'The page stays empty after signing in', critical: PAY },
  { id: 'G3', what: 'Pressing "Pay" ends in an error inside the app', critical: PAY },
  { id: 'G4', what: 'The link "Basket" opens the help page', critical: { en: 'Add one ticket, click "Basket (1)", click "Empty the basket" and check that "The basket is empty now" is visible', ar: 'أضف تذكرة واحدة، اضغط "تذاكري (1)"، اضغط "إفراغ التذاكر" وتحقق أن "صارت التذاكر فارغة" ظاهر' } },
  { id: 'G5', what: '"Pick: Abha" answers "Ticket dropped"' },
  { id: 'G6', what: '"Pick: Abha" does nothing', critical: { en: 'Click "Pick: Abha", open the basket page and check the amount due is 95 SAR', ar: 'اضغط "اختر: أبها"، افتح صفحة تذاكري وتحقق أن المبلغ المستحق 95 ريال' } },
  { id: 'G7', what: 'A refused sign-in says "No such voucher"' },
  { id: 'G8', what: 'The basket page has no heading' },
  { id: 'G9', what: '"Amount due" has no value', critical: { en: 'Add one ticket, open the basket page and check the amount due is 80 SAR', ar: 'أضف تذكرة واحدة، افتح صفحة تذاكري وتحقق أن المبلغ المستحق 80 ريال' } },
  { id: 'G10', what: '"Empty the basket" does nothing' },
  { id: 'G11', what: 'Paying is answered with "Ticket picked"' },
  { id: 'G12', what: 'The help page has only its heading' },
];

/** What a careful tester would want to see among the suggestions, written before the first run. */
export const REFERENCE: Array<{ id: string; kind: 'happy' | 'negative' | 'edge' | 'validation' | 'permission' | 'interruption'; en: string }> = [
  { id: 'R1', kind: 'happy', en: 'Enter as Noura and check that "Good to see you, Noura" is visible' },
  { id: 'R2', kind: 'happy', en: 'Add two tickets, open the basket page and check the amount due is 175 SAR' },
  { id: 'R3', kind: 'happy', en: 'Add two tickets, open the basket page, type "BUS25" in "Voucher", click "Use voucher" and check the amount due is 131.25 SAR' },
  { id: 'R4', kind: 'happy', en: 'Enter as Noura, add one ticket, open the basket page, click "Pay" and check that "Your tickets are booked" is visible' },
  { id: 'R5', kind: 'negative', en: 'Open the enter page, type "0555000111" in "Phone", type "wrong1" in "Password", click "Continue" and check that "The phone or the password is wrong" is visible' },
  { id: 'R6', kind: 'negative', en: 'Add two tickets, open the basket page, type "BUS00" in "Voucher", click "Use voucher" and check that "This voucher is over" is visible' },
  { id: 'R7', kind: 'permission', en: 'Add one ticket, open the basket page, click "Pay" and check that "Enter first to pay" is visible' },
  { id: 'R8', kind: 'permission', en: 'Enter as Noura, click "Leave" and check that "Good to see you, Noura" is not visible' },
  { id: 'R9', kind: 'validation', en: 'Open the enter page, type "0555000111" in "Phone", click "Continue" and check that "The phone or the password is wrong" is visible' },
  { id: 'R10', kind: 'validation', en: 'Open the enter page, click "Continue" and check that "The phone or the password is wrong" is visible' },
  { id: 'R11', kind: 'validation', en: 'Add two tickets, open the basket page, click "Use voucher" and check that "No such voucher" is visible' },
  { id: 'R12', kind: 'edge', en: 'Open the basket page and check that "No tickets here yet" is visible' },
  { id: 'R13', kind: 'edge', en: 'Add one ticket, open the basket page, click "Drop: Jeddah" and check that "No tickets here yet" is visible' },
  { id: 'R14', kind: 'edge', en: 'Add two tickets, open the basket page, click "Empty the basket" and check that "No tickets here yet" is visible' },
  { id: 'R15', kind: 'edge', en: 'Add two tickets, open the basket page, type "BUS25" in "Voucher", click "Use voucher", click "Drop: Abha" and check the amount due is 60 SAR' },
  { id: 'R16', kind: 'edge', en: 'Open the enter page, type "0555000111" in "Phone", type "wrong1" in "Password", click "Continue", type "0555000111" in "Phone", type "masar-77" in "Password", click "Continue" and check that "Good to see you, Noura" is visible' },
  { id: 'R17', kind: 'edge', en: 'Add two tickets, open the basket page, type "NOPE" in "Voucher", click "Use voucher", type "BUS25" in "Voucher", click "Use voucher" and check the amount due is 131.25 SAR' },
  { id: 'R18', kind: 'edge', en: 'Add three tickets, open the basket page and check the amount due is 285 SAR' },
  { id: 'R19', kind: 'interruption', en: 'Add two tickets, enter as Noura, open the basket page and check the amount due is 175 SAR' },
  { id: 'R20', kind: 'interruption', en: 'Add two tickets, open the basket page, type "BUS25" in "Voucher", click "Use voucher", open the trips page, open the basket page and check the amount due is 131.25 SAR' },
  { id: 'R21', kind: 'interruption', en: 'Add two tickets, open the enter page, open the basket page and check the amount due is 175 SAR' },
  { id: 'R22', kind: 'interruption', en: 'Add two tickets, open the basket page, type "BUS25" in "Voucher", click "Use voucher", type "BUS25" in "Voucher", click "Use voucher" and check the amount due is 131.25 SAR' },
  { id: 'R23', kind: 'interruption', en: 'Enter as Noura, add two tickets, click "Leave", enter as Noura, open the basket page and check the amount due is 175 SAR' },
  { id: 'R24', kind: 'interruption', en: 'Open the enter page, type "0555000111" in "Phone", open the trips page, enter as Noura and check that "Good to see you, Noura" is visible' },
];
