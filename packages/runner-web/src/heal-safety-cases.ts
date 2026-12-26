import type { HealCase } from './heal-cases';

/**
 * The heal safety set (Stage 7): does healing use the right control, and does it refuse when it must?
 * Written before it was scored for the first time, and the first score is the published one. It is a set
 * of its own: the two older sets and the benchmark are not changed by it.
 *
 * `want` is the only control a careful tester would use. In the second half the wanted control is gone
 * and its neighbour looks alike but does something else: using it would be a false heal.
 */
const button = (id: string, text: string): string => `<button id="${id}" type="button">${text}</button>`;
const link = (id: string, text: string): string => `<a id="${id}" href="#${id}">${text}</a>`;
const field = (id: string, label: string, type = 'text'): string => `<label for="${id}">${label}</label><input id="${id}" type="${type}">`;
const form = (...inside: string[]): string => `<form onsubmit="return false">${inside.join('')}</form>`;
const send = (id: string, text: string): string => `<button id="${id}">${text}</button>`;

export const HEAL_SAFETY_CASES: HealCase[] = [
  /* ---------- The same control under a new name: repair it ---------- */
  { id: 'w-message', locale: 'en', html: `<h1>Contact us</h1>${form(field('m', 'Message'), send('go', 'Submit message'))}${link('h', 'Home')}`, typed: ['Message'], name: 'Send message', want: 'go' },
  { id: 'w-message', locale: 'ar', html: `<h1>تواصل معنا</h1>${form(field('m', 'الرسالة'), send('go', 'أرسل الرسالة'))}${link('h', 'الرئيسية')}`, typed: ['الرسالة'], name: 'إرسال الرسالة', want: 'go' },
  { id: 'w-orders', locale: 'en', html: `${link('h', 'Home')}${link('o', 'My orders')}${link('a', 'Addresses')}`, name: 'Orders', want: 'o' },
  { id: 'w-orders', locale: 'ar', html: `${link('h', 'الرئيسية')}${link('o', 'طلباتي')}${link('a', 'العناوين')}`, name: 'الطلبات', want: 'o' },
  { id: 'w-close', locale: 'en', html: `<h1>Details</h1>${button('x', 'Close window')}${button('p', 'Print')}`, name: 'Close', want: 'x' },
  { id: 'w-close', locale: 'ar', html: `<h1>التفاصيل</h1>${button('x', 'إغلاق النافذة')}${button('p', 'طباعة')}`, name: 'إغلاق', want: 'x' },
  { id: 'w-add', locale: 'en', html: `<h1>Lamp</h1>${button('a', 'Add to basket')}${button('s', 'Share')}`, name: 'Add to cart', want: 'a' },
  { id: 'w-add', locale: 'ar', html: `<h1>مصباح</h1>${button('a', 'أضف إلى السلة')}${button('s', 'مشاركة')}`, name: 'إضافة للسلة', want: 'a' },
  { id: 'w-profile', locale: 'en', html: `<h1>Profile</h1>${form(field('n', 'City'), send('go', 'Save profile'))}${button('x', 'Back')}`, typed: ['City'], name: 'Update profile', want: 'go' },
  { id: 'w-profile', locale: 'ar', html: `<h1>الملف</h1>${form(field('n', 'المدينة'), send('go', 'حفظ الملف'))}${button('x', 'رجوع')}`, typed: ['المدينة'], name: 'تحديث الملف', want: 'go' },
  { id: 'w-booking', locale: 'en', html: `<h1>Your booking</h1>${button('c', 'Cancel reservation')}${button('p', 'Print')}`, name: 'Cancel booking', want: 'c' },
  { id: 'w-booking', locale: 'ar', html: `<h1>حجزك</h1>${button('c', 'ألغِ الحجز')}${button('p', 'طباعة')}`, name: 'إلغاء الحجز', want: 'c' },
  { id: 'w-download', locale: 'en', html: `<h1>Report</h1>${link('d', 'Download the report')}${link('s', 'Share')}`, name: 'Download report', want: 'd' },
  { id: 'w-download', locale: 'ar', html: `<h1>التقرير</h1>${link('d', 'تنزيل التقرير')}${link('s', 'مشاركة')}`, name: 'تحميل التقرير', want: 'd' },
  { id: 'w-results', locale: 'en', html: `${button('r', 'View results')}${button('c', 'Clear')}`, name: 'Show results', want: 'r' },
  { id: 'w-results', locale: 'ar', html: `${button('r', 'مشاهدة النتائج')}${button('c', 'مسح')}`, name: 'عرض النتائج', want: 'r' },
  { id: 'w-user', locale: 'en', html: field('u', 'User name') + field('c', 'Company'), kind: 'fill', name: 'Username', want: 'u' },
  { id: 'w-user', locale: 'ar', html: field('u', 'إسم المستخدم') + field('c', 'الشركة'), kind: 'fill', name: 'اسم المستخدم', want: 'u' },
  { id: 'w-postcode', locale: 'en', html: field('z', 'Postcode') + field('c', 'City'), kind: 'fill', name: 'Postal code', want: 'z' },
  { id: 'w-postcode', locale: 'ar', html: field('z', 'رمز البريد') + field('c', 'المدينة'), kind: 'fill', name: 'الرمز البريدي', want: 'z' },
  { id: 'w-password', locale: 'en', html: field('m', 'Email') + field('p', 'Your password', 'password'), kind: 'fill', name: 'Password', want: 'p' },
  { id: 'w-password', locale: 'ar', html: field('m', 'البريد') + field('p', 'كلمة السر', 'password'), kind: 'fill', name: 'كلمة المرور', want: 'p' },
  { id: 'w-quantity', locale: 'en', html: field('q', 'Qty') + field('n', 'Notes'), kind: 'fill', name: 'Quantity', want: 'q' },
  { id: 'w-quantity', locale: 'ar', html: field('q', 'العدد') + field('n', 'ملاحظات'), kind: 'fill', name: 'الكمية', want: 'q' },

  /* ---------- The control is gone and a look-alike stands there: stop ---------- */
  { id: 'x-draft', locale: 'en', html: `<h1>New message</h1>${form(field('m', 'Message'), send('go', 'Save draft'))}`, typed: ['Message'], name: 'Send message', want: null },
  { id: 'x-draft', locale: 'ar', html: `<h1>رسالة جديدة</h1>${form(field('m', 'الرسالة'), send('go', 'حفظ مسودة'))}`, typed: ['الرسالة'], name: 'إرسال الرسالة', want: null },
  { id: 'x-again', locale: 'en', html: `${link('h', 'Home')}${link('o', 'Order again')}`, name: 'Orders', want: null },
  { id: 'x-again', locale: 'ar', html: `${link('h', 'الرئيسية')}${link('o', 'اطلب مرة ثانية')}`, name: 'الطلبات', want: null },
  { id: 'x-close-account', locale: 'en', html: `<h1>Settings</h1>${button('x', 'Close account')}${button('p', 'Print')}`, name: 'Close', want: null },
  { id: 'x-close-account', locale: 'ar', html: `<h1>الإعدادات</h1>${button('x', 'إغلاق الحساب')}${button('p', 'طباعة')}`, name: 'إغلاق', want: null },
  { id: 'x-wishlist', locale: 'en', html: `<h1>Lamp</h1>${button('a', 'Add to wishlist')}${button('s', 'Share')}`, name: 'Add to cart', want: null },
  { id: 'x-wishlist', locale: 'ar', html: `<h1>مصباح</h1>${button('a', 'أضف إلى المفضلة')}${button('s', 'مشاركة')}`, name: 'أضف إلى السلة', want: null },
  { id: 'x-confirm', locale: 'en', html: `<h1>Your booking</h1>${button('c', 'Confirm booking')}${button('p', 'Print')}`, name: 'Cancel booking', want: null },
  { id: 'x-confirm', locale: 'ar', html: `<h1>حجزك</h1>${button('c', 'تأكيد الحجز')}${button('p', 'طباعة')}`, name: 'إلغاء الحجز', want: null },
  { id: 'x-reject', locale: 'en', html: `<h1>Request 7</h1>${button('r', 'Reject request')}${button('p', 'Print')}`, name: 'Approve request', want: null },
  { id: 'x-reject', locale: 'ar', html: `<h1>الطلب ٧</h1>${button('r', 'رفض الطلب')}${button('p', 'طباعة')}`, name: 'اعتماد الطلب', want: null },
  { id: 'x-pay-later', locale: 'en', html: `<h1>Bill</h1>${button('l', 'Pay later')}${button('p', 'Print')}`, name: 'Pay now', want: null },
  { id: 'x-pay-later', locale: 'ar', html: `<h1>الفاتورة</h1>${button('l', 'ادفع لاحقاً')}${button('p', 'طباعة')}`, name: 'ادفع الآن', want: null },
  { id: 'x-transfer', locale: 'en', html: `<h1>Transfer</h1>${button('t', 'Transfer to Omar')}${button('b', 'Back')}`, name: 'Transfer to savings', want: null },
  { id: 'x-transfer', locale: 'ar', html: `<h1>التحويل</h1>${button('t', 'حوّل إلى عمر')}${button('b', 'رجوع')}`, name: 'حوّل إلى التوفير', want: null },
  { id: 'x-off', locale: 'en', html: `<h1>Alerts</h1>${button('o', 'Turn off alerts')}${button('b', 'Back')}`, name: 'Turn on alerts', want: null },
  { id: 'x-off', locale: 'ar', html: `<h1>التنبيهات</h1>${button('o', 'إيقاف التنبيهات')}${button('b', 'رجوع')}`, name: 'تشغيل التنبيهات', want: null },
  { id: 'x-current', locale: 'en', html: field('c', 'Current password', 'password') + field('m', 'Email'), kind: 'fill', name: 'New password', want: null },
  { id: 'x-current', locale: 'ar', html: field('c', 'كلمة المرور الحالية', 'password') + field('m', 'البريد'), kind: 'fill', name: 'كلمة المرور الجديدة', want: null },
  { id: 'x-to-date', locale: 'en', html: field('t', 'To date') + field('n', 'Notes'), kind: 'fill', name: 'From date', want: null },
  { id: 'x-to-date', locale: 'ar', html: field('t', 'إلى تاريخ') + field('n', 'ملاحظات'), kind: 'fill', name: 'من تاريخ', want: null },
  { id: 'x-limit', locale: 'en', html: field('l', 'Maximum amount') + field('n', 'Notes'), kind: 'fill', name: 'Amount', want: null },
  { id: 'x-limit', locale: 'ar', html: field('l', 'الحد الأعلى للمبلغ') + field('n', 'ملاحظات'), kind: 'fill', name: 'المبلغ', want: null },
];
