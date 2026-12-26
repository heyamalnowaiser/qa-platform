import { expect, it } from 'vitest';
import { criticize, linesOf } from './critic';

const DEV: Array<[string, string[]]> = [
  ['The page opens quickly.', ['vague-quality']],
  ['The page opens within 2 seconds.', []],
  ['The user can choose Fast Delivery for 20 SAR.', []],
  ['The user pays by card, cash, etc.', ['open-list']],
  ['The system should, if possible, send a message.', ['escape-clause']],
  ['The app handles errors.', ['no-result']],
  ['The maximum file size is checked before upload.', ['limit-without-value', 'failure-not-said']],
  ['The maximum file size is 5 MB.', []],
  ['The refund period is TBD.', ['undecided']],
  ['Prices follow the company policy.', ['points-elsewhere']],
  ['The system verifies the national ID number.', ['failure-not-said']],
  ['The system verifies the national ID number.\nIf the ID number is wrong, "Check the number" appears.', []],
  ['Leave requests must be approved before the leave starts.', ['who-not-said']],
  ['A manager approves leave requests before the leave starts.', []],
  ['The password has at least 8 characters.\nThe password is at least 6 characters long.', ['different-values']],
  ['The password has at least 8 characters.\nThe password has at most 20 characters.', []],
  ['A photo can be up to 5 MB.\nA document can be up to 10 MB.', []],
  ['Guests can place an order.\nGuests cannot place an order.', ['allowed-and-forbidden']],
  ['The customer can cancel the order.\nThe customer cannot cancel the order after it was shipped.', []],
  ['Only admins can delete invoices.\nAccountants can delete invoices.', ['only-one-role']],
  ['The phone number is required.\nThe phone number is optional.', ['required-and-optional']],
  ['The cart is kept when the user signs out.\nThe cart is emptied when the user signs out.', ['opposite-results']],
  ['The name has between 50 and 3 characters.', ['minimum-above-maximum']],
  ['تفتح الصفحة بسرعة.', ['vague-quality']],
  ['تفتح الصفحة خلال ثانيتين.', []],
  ['رسوم التوصيل السريع 20 ريال.', []],
  ['يدفع العميل بالبطاقة أو نقداً وغيرها.', ['open-list']],
  ['يرسل النظام رسالة إن أمكن.', ['escape-clause']],
  ['يتعامل النظام مع الأخطاء.', ['no-result']],
  ['النظام يتعامل مع الأخطاء.', ['no-result']],
  ['ترفض الملفات التي تتجاوز الحجم المسموح.', ['limit-without-value']],
  ['مدة الاسترجاع تحدد لاحقاً.', ['undecided']],
  ['الأسعار حسب سياسة الشركة.', ['points-elsewhere']],
  ['يتحقق النظام من رقم الهوية.', ['failure-not-said']],
  ['يجب اعتماد طلب الإجازة قبل بدايتها.', ['who-not-said']],
  ['كلمة المرور 8 أحرف على الأقل.\nكلمة المرور لا تقل عن 6 أحرف.', ['different-values']],
  ['يمكن للزائر إتمام الطلب.\nلا يمكن للزائر إتمام الطلب.', ['allowed-and-forbidden']],
  ['حذف الفواتير للمدير فقط.\nيمكن للمحاسب حذف الفواتير.', ['only-one-role']],
  ['رقم الجوال إلزامي.\nرقم الجوال اختياري.', ['required-and-optional']],
  ['تحفظ السلة عند تسجيل الخروج.\nتفرغ السلة عند تسجيل الخروج.', ['opposite-results']],
];
it.each(DEV)('%s', (text, rules) => {
  expect(criticize(linesOf(text)).findings.map((one) => `${one.rule}: ${one.quotes.map((q) => q.words).join(' <> ')}`).map((one) => one.split(':')[0])).toEqual(rules);
});

it('quotes a label at the end of a line whole', () => {
  const { findings } = criticize(linesOf('مدير الفرع فقط يعتمد الاسترجاع.\nيعتمد الكاشير الاسترجاع من شاشة «الطلبات».'));
  expect(findings.map((one) => one.quotes[1]?.words)).toEqual(['الكاشير الاسترجاع من شاشة «الطلبات»']);
});

/** Pairs that look alike and agree. A finding here is a false alarm. */
it.each([
  'If the payment succeeds, the cart is emptied.\nIf the payment fails, the cart is kept.',
  'Orders above 200 SAR are delivered free.\nOrders of 200 SAR or less cost 25 SAR to deliver.',
  'The password has 8 to 20 characters.\nThe username has 4 to 30 characters.',
  'The session expires after 30 minutes.\nA warning appears 2 minutes before the session expires.',
  'The customer can return an item within 14 days of delivery.\nThe refund reaches the customer within 5 days of the return.',
  'The member can borrow a book for 14 days.\nThe member can borrow a film for 3 days.',
  'The member can borrow up to 5 books.\nA book can be renewed 2 times by the member.',
  'Only the manager can approve refunds.\nThe cashier can print the refund receipt.',
  'The tenant can edit the request before it is sent.\nThe tenant cannot edit the request after it is sent.',
  'The Save button is enabled when all required fields are filled.\nThe Save button is disabled when a required field is empty.',
  'The email address is required.\nThe middle name is optional.',
  'A child ticket costs 20 SAR.\nAn adult ticket costs 40 SAR.',
  'The list shows the newest booking first.\nThe archive shows the oldest booking first.',
  'The driver sees the address after accepting the trip.\nThe driver does not see the phone number of the passenger.',
  'إذا نجح الدفع، تُفرّغ السلة.\nإذا فشل الدفع، تبقى السلة كما كانت.',
  'يعير الأمين الكتاب لمدة 14 يوماً.\nيعير الأمين الفيلم لمدة 3 أيام.',
  'سعر تذكرة الطفل 20 ريالاً.\nسعر تذكرة البالغ 40 ريالاً.',
  'يستطيع المستأجر تعديل الطلب قبل إرساله.\nلا يستطيع المستأجر تعديل الطلب بعد إرساله.',
  'مدير الفرع فقط يعتمد الاسترجاع.\nالكاشير يطبع إيصال الاسترجاع.',
  'البريد الإلكتروني إلزامي.\nالاسم الأوسط اختياري.',
  'تنتهي الجلسة بعد 30 دقيقة.\nيظهر تنبيه قبل انتهاء الجلسة بدقيقتين.',
  'The clinic is open between 22:00 and 06:00.\nThe pharmacy is open between 10:00 and 22:00.',
  'Rare maps cannot be borrowed, except by lecturers.\nA lecturer can borrow one rare map for 2 days.',
  'A visitor does not see the phone number of the seller.\nThe buyer sees the phone number of the seller.',
  'يكون العرض صالحاً لمدة 10 أيام.\nيظهر تاريخ انتهاء العرض في البطاقة.',
  'Only the director can approve loans above 5000 SAR.\nThe clerk approves loans up to 1000 SAR.',
  'يصل المبلغ خلال 5 أيام من الإرجاع.\nيقدر العميل يرجع المنتج خلال 14 يوم من الاستلام.',
])('no finding: %s', (text) => {
  expect(criticize(linesOf(text)).findings.map((one) => `${one.rule}: ${one.quotes.map((q) => q.words).join(' <> ')}`)).toEqual([]);
});
