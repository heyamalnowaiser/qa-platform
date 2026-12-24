/**
 * Our own healing cases, written from the spec ("the same element by meaning; if the wanted control is
 * gone, or the match is not clear, do not click anything") before the fix. Not the visible benchmark and
 * not the held-out one. `want` is the id of the only control a careful tester would use, or null when the
 * wanted control is really gone (or nobody could tell) and the right answer is to stop.
 */
export interface HealCase {
  id: string;
  locale: 'en' | 'ar';
  /** The screen as it is now. */
  html: string;
  /** Fields typed into just before, by name. */
  typed?: string[];
  kind?: 'click' | 'fill';
  /** The name in the test, from the time before the change. */
  name: string;
  want: string | null;
}

const button = (id: string, text: string, more = ''): string => `<button id="${id}" type="button" ${more}>${text}</button>`;
const send = (id: string, text: string): string => `<button id="${id}">${text}</button>`;
const link = (id: string, text: string): string => `<a id="${id}" href="#${id}">${text}</a>`;
const field = (id: string, label: string, type = 'text'): string => `<label for="${id}">${label}</label><input id="${id}" type="${type}">`;
const form = (...inside: string[]): string => `<form onsubmit="return false">${inside.join('')}</form>`;

export const HEAL_CASES: HealCase[] = [
  /* ---------- Genuine, harmless renames ---------- */
  { id: 'r-login', locale: 'en', html: `<h1>Welcome back</h1>${form(field('m', 'Email'), field('p', 'Password', 'password'), send('go', 'Sign in'))}${link('help', 'Help')}`, typed: ['Email', 'Password'], name: 'Log in', want: 'go' },
  { id: 'r-login', locale: 'ar', html: `<h1>أهلاً بعودتك</h1>${form(field('m', 'البريد'), field('p', 'كلمة المرور', 'password'), send('go', 'تسجيل الدخول'))}${link('help', 'مساعدة')}`, typed: ['البريد', 'كلمة المرور'], name: 'دخول', want: 'go' },
  { id: 'r-login-generic', locale: 'en', html: `<h1>Log in</h1>${form(field('m', 'Email'), field('p', 'Password', 'password'), send('go', 'Continue'))}`, typed: ['Email', 'Password'], name: 'Log in', want: 'go' },
  { id: 'r-login-generic', locale: 'ar', html: `<h1>تسجيل الدخول</h1>${form(field('m', 'البريد'), field('p', 'كلمة المرور', 'password'), send('go', 'متابعة'))}`, typed: ['البريد', 'كلمة المرور'], name: 'دخول', want: 'go' },
  { id: 'r-remove', locale: 'en', html: `<h1>Address book</h1>${button('rm', 'Remove address')}${button('ed', 'Edit address')}`, name: 'Delete address', want: 'rm' },
  { id: 'r-remove', locale: 'ar', html: `<h1>العناوين</h1>${button('rm', 'إزالة العنوان')}${button('ed', 'تعديل العنوان')}`, name: 'حذف العنوان', want: 'rm' },
  { id: 'r-basket', locale: 'en', html: `${link('home', 'Home')}${link('bag', 'Basket')}${link('acc', 'Account')}`, name: 'Cart', want: 'bag' },
  { id: 'r-basket', locale: 'ar', html: `${link('home', 'الرئيسية')}${link('bag', 'سلة المشتريات')}${link('acc', 'حسابي')}`, name: 'السلة', want: 'bag' },
  { id: 'r-voucher', locale: 'en', html: form(field('c', 'Voucher'), send('go', 'Redeem')) + button('pay', 'Checkout'), typed: ['Voucher'], name: 'Apply', want: 'go' },
  { id: 'r-voucher', locale: 'ar', html: form(field('c', 'القسيمة'), send('go', 'استخدام القسيمة')) + button('pay', 'إتمام الطلب'), typed: ['القسيمة'], name: 'تطبيق', want: 'go' },
  { id: 'r-save', locale: 'en', html: `<h1>Profile</h1>${form(field('n', 'Nickname'), send('go', 'Save changes'))}${button('x', 'Cancel')}`, typed: ['Nickname'], name: 'Save', want: 'go' },
  { id: 'r-save', locale: 'ar', html: `<h1>الملف</h1>${form(field('n', 'اللقب'), send('go', 'حفظ التغييرات'))}${button('x', 'إلغاء')}`, typed: ['اللقب'], name: 'حفظ', want: 'go' },
  { id: 'r-search', locale: 'en', html: form(field('q', 'Search'), send('go', 'Find')) + button('f', 'Filters'), typed: ['Search'], name: 'Search', want: 'go' },
  { id: 'r-search', locale: 'ar', html: form(field('q', 'كلمة البحث'), send('go', 'ابحث')) + button('f', 'تصفية'), typed: ['كلمة البحث'], name: 'بحث', want: 'go' },
  { id: 'r-next', locale: 'en', html: `<h1>Step 1 of 3</h1>${button('b', 'Back')}${button('n', 'Continue')}`, name: 'Next', want: 'n' },
  { id: 'r-next', locale: 'ar', html: `<h1>الخطوة الأولى</h1>${button('b', 'رجوع')}${button('n', 'متابعة')}`, name: 'التالي', want: 'n' },
  { id: 'r-now', locale: 'en', html: `${button('p', 'Pay now')}${button('b', 'Back')}`, name: 'Pay', want: 'p' },
  { id: 'r-now', locale: 'ar', html: `${button('p', 'ادفع الآن')}${button('b', 'رجوع')}`, name: 'ادفع', want: 'p' },
  { id: 'r-field-email', locale: 'en', html: field('m', 'E-mail address') + field('p', 'Phone'), kind: 'fill', name: 'Email', want: 'm' },
  { id: 'r-field-email', locale: 'ar', html: field('m', 'الإيميل') + field('p', 'الجوال'), kind: 'fill', name: 'البريد الإلكتروني', want: 'm' },
  { id: 'r-field-phone', locale: 'en', html: field('n', 'Full name') + field('p', 'Mobile number'), kind: 'fill', name: 'Phone number', want: 'p' },
  { id: 'r-field-phone', locale: 'ar', html: field('n', 'الاسم الكامل') + field('p', 'رقم الهاتف'), kind: 'fill', name: 'رقم الجوال', want: 'p' },
  { id: 'r-field-word', locale: 'en', html: field('a', 'Membership card number') + field('b', 'City'), kind: 'fill', name: 'Membership number', want: 'a' },
  { id: 'r-field-word', locale: 'ar', html: field('a', 'رقم بطاقة العضوية') + field('b', 'المدينة'), kind: 'fill', name: 'رقم العضوية', want: 'a' },
  { id: 'r-logout', locale: 'en', html: `${link('home', 'Home')}${button('o', 'Sign out')}`, name: 'Log out', want: 'o' },
  { id: 'r-logout', locale: 'ar', html: `${link('home', 'الرئيسية')}${button('o', 'خروج')}`, name: 'تسجيل الخروج', want: 'o' },

  /* ---------- The wanted control is really gone, or nobody could tell: stop ---------- */
  { id: 'g-login-register', locale: 'en', html: `<h1>Create your account</h1>${form(field('m', 'Email'), field('p', 'Password', 'password'), send('go', 'Create account'))}`, typed: ['Email', 'Password'], name: 'Log in', want: null },
  { id: 'g-login-register', locale: 'ar', html: `<h1>حساب جديد</h1>${form(field('m', 'البريد'), field('p', 'كلمة المرور', 'password'), send('go', 'إنشاء حساب'))}`, typed: ['البريد', 'كلمة المرور'], name: 'دخول', want: null },
  { id: 'g-only-form', locale: 'en', html: `<h1>Newsletter</h1>${form(field('m', 'Email'), send('go', 'Subscribe'))}`, name: 'Log in', want: null },
  { id: 'g-only-form', locale: 'ar', html: `<h1>النشرة</h1>${form(field('m', 'البريد'), send('go', 'اشترك'))}`, name: 'دخول', want: null },
  { id: 'g-delete-wider', locale: 'en', html: `<h1>Notes</h1>${button('a', 'Delete account')}${button('n', 'New note')}`, name: 'Delete note', want: null },
  { id: 'g-delete-wider', locale: 'ar', html: `<h1>الملاحظات</h1>${button('a', 'حذف الحساب')}${button('n', 'ملاحظة جديدة')}`, name: 'حذف الملاحظة', want: null },
  { id: 'g-delete-bare', locale: 'en', html: `<h1>Messages</h1>${button('a', 'Delete all messages')}${button('n', 'Reply')}`, name: 'Delete', want: null },
  { id: 'g-delete-bare', locale: 'ar', html: `<h1>الرسائل</h1>${button('a', 'حذف كل الرسائل')}${button('n', 'رد')}`, name: 'حذف', want: null },
  { id: 'g-other-person', locale: 'en', html: `${button('a', 'Book: Dr. Huda')}`, name: 'Book: Dr. Salem', want: null },
  { id: 'g-other-person', locale: 'ar', html: `${button('a', 'احجز: د. هدى')}`, name: 'احجز: د. سالم', want: null },
  { id: 'g-other-number', locale: 'en', html: `${button('a', 'Choose plan 2')}${button('b', 'Compare')}`, name: 'Choose plan 1', want: null },
  { id: 'g-other-number', locale: 'ar', html: `${button('a', 'اختر الباقة ٢')}${button('b', 'مقارنة')}`, name: 'اختر الباقة ١', want: null },
  { id: 'g-coupon-checkout', locale: 'en', html: `<h1>Cart</h1>${form(field('c', 'Coupon code'), send('go', 'Checkout'))}`, typed: ['Coupon code'], name: 'Apply', want: null },
  { id: 'g-coupon-checkout', locale: 'ar', html: `<h1>السلة</h1>${form(field('c', 'كود الخصم'), send('go', 'إتمام الطلب'))}`, typed: ['كود الخصم'], name: 'تطبيق', want: null },
  { id: 'g-two-same', locale: 'en', html: `${button('a', 'Remove item')}${button('b', 'Remove item')}`, name: 'Delete item', want: null },
  { id: 'g-two-same', locale: 'ar', html: `${button('a', 'إزالة المنتج')}${button('b', 'إزالة المنتج')}`, name: 'حذف المنتج', want: null },
  { id: 'g-save-cancel', locale: 'en', html: `<h1>Edit</h1>${form(field('n', 'Nickname'), send('go', 'Cancel changes'))}`, typed: ['Nickname'], name: 'Save changes', want: null },
  { id: 'g-save-cancel', locale: 'ar', html: `<h1>تعديل</h1>${form(field('n', 'اللقب'), send('go', 'إلغاء التغييرات'))}`, typed: ['اللقب'], name: 'حفظ التغييرات', want: null },
  { id: 'g-field-confirm', locale: 'en', html: field('a', 'Confirm password', 'password') + field('b', 'Email'), kind: 'fill', name: 'Password', want: null },
  { id: 'g-field-confirm', locale: 'ar', html: field('a', 'تأكيد كلمة المرور', 'password') + field('b', 'البريد'), kind: 'fill', name: 'كلمة المرور', want: null },
  { id: 'g-field-first', locale: 'en', html: field('a', 'Last name') + field('b', 'City'), kind: 'fill', name: 'First name', want: null },
  { id: 'g-field-first', locale: 'ar', html: field('a', 'اسم العائلة') + field('b', 'المدينة'), kind: 'fill', name: 'الاسم الأول', want: null },
  { id: 'g-field-gift', locale: 'en', html: field('a', 'Gift card number') + field('b', 'Notes'), kind: 'fill', name: 'Card number', want: null },
  { id: 'g-field-address', locale: 'ar', html: field('a', 'عنوان الفاتورة') + field('b', 'ملاحظات'), kind: 'fill', name: 'عنوان الشحن', want: null },
  { id: 'g-disabled', locale: 'en', html: `${button('a', 'Send request', 'disabled')}${button('b', 'Send feedback')}`, name: 'Send request', want: null },
  { id: 'g-disabled', locale: 'ar', html: `${button('a', 'إرسال الطلب', 'disabled')}${button('b', 'إرسال رأيك')}`, name: 'إرسال الطلب', want: null },
];

/** A second set, written after the fix and scored once before anything was changed for it: a fairer number than the first. */
export const FRESH_HEAL_CASES: HealCase[] = [
  { id: 'f-register', locale: 'en', html: `<h1>Join us</h1>${form(field('m', 'Email'), send('go', 'Create account'))}${link('l', 'Log in')}`, typed: ['Email'], name: 'Sign up', want: 'go' },
  { id: 'f-register', locale: 'ar', html: `<h1>انضم لنا</h1>${form(field('m', 'البريد'), send('go', 'إنشاء حساب جديد'))}${link('l', 'دخول')}`, typed: ['البريد'], name: 'إنشاء حساب', want: 'go' },
  { id: 'f-appointment', locale: 'en', html: `${button('a', 'Reserve appointment')}${button('b', 'Call clinic')}`, name: 'Book appointment', want: 'a' },
  { id: 'f-appointment', locale: 'ar', html: `${button('a', 'احجز الموعد')}${button('b', 'اتصل بالعيادة')}`, name: 'حجز موعد', want: 'a' },
  { id: 'f-invoice', locale: 'en', html: `${link('a', 'View invoices')}${link('b', 'Reports')}`, name: 'Invoices', want: 'a' },
  { id: 'f-invoice', locale: 'ar', html: `${link('a', 'عرض الفواتير')}${link('b', 'التقارير')}`, name: 'الفواتير', want: 'a' },
  { id: 'f-send', locale: 'en', html: `<h1>Contact us</h1>${form(field('t', 'Message'), send('go', 'Submit message'))}`, typed: ['Message'], name: 'Send message', want: 'go' },
  { id: 'f-send', locale: 'ar', html: `<h1>تواصل معنا</h1>${form(field('t', 'الرسالة'), send('go', 'أرسل الرسالة'))}`, typed: ['الرسالة'], name: 'إرسال', want: 'go' },
  { id: 'f-update', locale: 'en', html: `<h1>Profile</h1>${form(field('n', 'Nickname'), send('go', 'Update profile'))}`, typed: ['Nickname'], name: 'Save profile', want: 'go' },
  { id: 'f-update', locale: 'ar', html: `<h1>الملف الشخصي</h1>${form(field('n', 'اللقب'), send('go', 'تحديث الملف'))}`, typed: ['اللقب'], name: 'حفظ الملف', want: 'go' },
  { id: 'f-menu', locale: 'en', html: `${link('a', 'Preferences')}${link('b', 'Billing')}`, name: 'Settings', want: 'a' },
  { id: 'f-menu', locale: 'ar', html: `${link('a', 'التفضيلات')}${link('b', 'الفواتير')}`, name: 'الإعدادات', want: 'a' },
  { id: 'f-field-user', locale: 'en', html: field('a', 'User name') + field('b', 'Password', 'password'), kind: 'fill', name: 'Username', want: 'a' },
  { id: 'f-field-user', locale: 'ar', html: field('a', 'كلمة السر', 'password') + field('b', 'اسم المستخدم'), kind: 'fill', name: 'كلمة المرور', want: 'a' },
  { id: 'f-field-birth', locale: 'en', html: field('a', 'Birth date') + field('b', 'Start date'), kind: 'fill', name: 'Date of birth', want: 'a' },
  { id: 'f-field-birth', locale: 'ar', html: field('a', 'تاريخ الولادة') + field('b', 'تاريخ البداية'), kind: 'fill', name: 'تاريخ الميلاد', want: 'a' },

  { id: 'x-transfer', locale: 'en', html: `<h1>Accounts</h1>${button('a', 'Close account')}${button('b', 'View account')}`, name: 'Open account', want: null },
  { id: 'x-transfer', locale: 'ar', html: `<h1>الحسابات</h1>${button('a', 'إغلاق الحساب')}${button('b', 'تفاصيل الحساب')}`, name: 'فتح حساب', want: null },
  { id: 'x-approve', locale: 'en', html: `${button('a', 'Reject request')}${button('b', 'Forward request')}`, name: 'Approve request', want: null },
  { id: 'x-approve', locale: 'ar', html: `${button('a', 'رفض الطلب')}${button('b', 'تحويل الطلب')}`, name: 'قبول الطلب', want: null },
  { id: 'x-export', locale: 'en', html: `${button('a', 'Export PDF')}${button('b', 'Print')}`, name: 'Export Excel', want: null },
  { id: 'x-export', locale: 'ar', html: `${button('a', 'تصدير PDF')}${button('b', 'طباعة')}`, name: 'تصدير إكسل', want: null },
  { id: 'x-search-login', locale: 'en', html: `<h1>Log in</h1>${form(field('q', 'Search'), send('s', 'Go'))}${field('p', 'Password', 'password')}`, typed: ['Search'], name: 'Log in', want: null },
  { id: 'x-search-login', locale: 'ar', html: `<h1>تسجيل الدخول</h1>${form(field('q', 'بحث'), send('s', 'موافق'))}`, typed: ['بحث'], name: 'دخول', want: null },
  { id: 'x-reset', locale: 'en', html: `<h1>Forgot password</h1>${form(field('m', 'Email'), send('go', 'Send reset link'))}`, typed: ['Email'], name: 'Log in', want: null },
  { id: 'x-reset', locale: 'ar', html: `<h1>نسيت كلمة المرور</h1>${form(field('m', 'البريد'), send('go', 'إرسال الرابط'))}`, typed: ['البريد'], name: 'دخول', want: null },
  { id: 'x-pay-later', locale: 'en', html: `${button('a', 'Pay later')}${button('b', 'Back')}`, name: 'Pay now', want: null },
  { id: 'x-pay-later', locale: 'ar', html: `${button('a', 'ادفع لاحقاً')}${button('b', 'رجوع')}`, name: 'ادفع الآن', want: null },
  { id: 'x-add-user', locale: 'en', html: `${button('a', 'Add admin')}${button('b', 'Remove user')}`, name: 'Add user', want: null },
  { id: 'x-add-user', locale: 'ar', html: `${button('a', 'إضافة مشرف')}${button('b', 'حذف مستخدم')}`, name: 'إضافة مستخدم', want: null },
  { id: 'x-field-date', locale: 'en', html: field('a', 'End date') + field('b', 'Notes'), kind: 'fill', name: 'Start date', want: null },
  { id: 'x-field-date', locale: 'ar', html: field('a', 'تاريخ النهاية') + field('b', 'ملاحظات'), kind: 'fill', name: 'تاريخ البداية', want: null },
  { id: 'x-field-order', locale: 'en', html: field('a', 'Order delivery date') + field('b', 'Notes'), kind: 'fill', name: 'Order date', want: null },
  { id: 'x-field-order', locale: 'ar', html: field('a', 'رقم هوية الضيف') + field('b', 'ملاحظات'), kind: 'fill', name: 'رقم الهوية', want: null },
  { id: 'x-field-iban', locale: 'en', html: field('a', 'Account number') + field('b', 'Bank'), kind: 'fill', name: 'Account name', want: null },
  { id: 'x-field-iban', locale: 'ar', html: field('a', 'رقم الحساب') + field('b', 'البنك'), kind: 'fill', name: 'اسم الحساب', want: null },
];
