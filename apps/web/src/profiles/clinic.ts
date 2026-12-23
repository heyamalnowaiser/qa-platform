import type { AppProfile } from '@qa/core';

/**
 * Everything the platform knows about the Mawid demo clinic is in this file.
 * The engine is the same one that tests the shop; only this profile differs.
 * The patient below is a demo account that exists only inside the demo app.
 */
export const clinicProfile: AppProfile = {
  id: 'mawid',
  names: { en: 'Mawid demo clinic', ar: 'عيادة موعد التجريبية' },
  basePath: 'demo/clinic/',
  localeQuery: 'lang',
  startPageId: 'doctors',
  pages: [
    { id: 'doctors', route: '#/', names: { en: ['doctors', 'clinic', 'home', 'doctor list'], ar: ['الأطباء', 'العيادة', 'الرئيسية', 'الدكاترة'] } },
    { id: 'signin', route: '#/signin', names: { en: ['sign in', 'sign-in', 'login', 'log in', 'my account', 'patient sign-in'], ar: ['تسجيل الدخول', 'الدخول', 'حسابي', 'دخول المراجعين'] } },
    { id: 'mine', route: '#/mine', names: { en: ['my appointments', 'appointments', 'bookings'], ar: ['مواعيدي', 'المواعيد', 'الحجوزات'] } },
  ],
  macros: [
    {
      id: 'sign-in',
      phrases: {
        en: [{ text: 'sign in' }, { text: 'log in' }, { text: 'sign in as the demo patient' }],
        ar: [{ text: 'سجل الدخول' }, { text: 'سجل الدخول بحساب المراجع التجريبي' }],
      },
      steps: {
        en: ['Open the sign in page', 'Type "0500000000" in "Mobile number"', 'Type "4321" in "PIN"', 'Click "Sign in"'],
        ar: ['افتح صفحة تسجيل الدخول', 'اكتب "0500000000" في "رقم الجوال"', 'اكتب "4321" في "الرمز السري"', 'اضغط "دخول"'],
      },
      success: { en: 'Welcome, Sara', ar: 'أهلاً بك، سارة' },
      failure: { en: 'Wrong mobile number or PIN', ar: 'رقم الجوال أو الرمز غير صحيح' },
    },
    {
      id: 'book',
      phrases: {
        en: [{ text: 'book {n} appointments' }, { text: 'book {n} doctors' }, { text: 'book {n} visits' }, { text: 'book one appointment', count: 1 }],
        ar: [{ text: 'احجز {n} مواعيد' }, { text: 'احجز {n} موعد' }, { text: 'احجز عند {n} أطباء' }, { text: 'احجز موعد واحد', count: 1 }, { text: 'احجز موعدين', count: 2 }],
      },
      steps: { en: ['Open the doctors page'], ar: ['افتح صفحة الأطباء'] },
      guest: { en: 'Sign in to book an appointment', ar: 'سجّل الدخول لحجز موعد' },
      each: {
        en: ['Click "Book: Dr. Salem"', 'Click "Book: Dr. Huda"', 'Click "Book: Dr. Omar"', 'Click "Book: Dr. Lina"'],
        ar: ['اضغط "احجز: د. سالم"', 'اضغط "احجز: د. هدى"', 'اضغط "احجز: د. عمر"', 'اضغط "احجز: د. لينا"'],
      },
    },
    {
      id: 'expired-insurance',
      phrases: {
        en: [{ text: 'use an expired insurance' }, { text: 'apply an expired insurance' }],
        ar: [{ text: 'استخدم تأمين منتهي' }, { text: 'طبق تأمين منتهي' }],
      },
      steps: {
        en: ['Open my appointments', 'Type "INS2019" in "Insurance number"', 'Click "Apply insurance"'],
        ar: ['افتح مواعيدي', 'اكتب "INS2019" في "رقم التأمين"', 'اضغط "تطبيق التأمين"'],
      },
      failure: { en: 'This insurance has expired', ar: 'انتهت صلاحية هذا التأمين' },
    },
  ],
  // The demo keeps everything in memory on purpose (see docs/DEMO-APPS.md), so a reload is a fresh start by design.
  keepsStateOnReload: false,
  // Demo values the explorer may type. They exist only inside the demo clinic.
  inputs: [{ field: { en: 'Insurance number', ar: 'رقم التأمين' }, values: ['INS2024', 'INS2019', 'NOPE'] }],
};
