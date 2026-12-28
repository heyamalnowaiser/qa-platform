import type { AppProfile, Locale } from '@qa/core';
import { describe, expect, it } from 'vitest';
import { buildTestCase, detectLocale, signature, understand, type Lexicon, type Understanding } from './index';

/**
 * Nothing a sentence says may be lost: every quoted text, every number and every "not" is either in
 * the steps or the engine asks. A test that dropped one of them would say "passed" about something
 * it never looked at.
 */
const profile: AppProfile = {
  id: 'shop',
  names: { en: 'Shop', ar: 'متجر' },
  basePath: 'demo/shop/',
  localeQuery: 'lang',
  startPageId: 'products',
  pages: [
    { id: 'products', route: '#/', names: { en: ['shop', 'products'], ar: ['المتجر', 'المنتجات'] } },
    { id: 'login', route: '#/login', names: { en: ['login', 'sign in'], ar: ['تسجيل الدخول'] } },
    { id: 'cart', route: '#/cart', names: { en: ['cart'], ar: ['السلة'] } },
  ],
  macros: [
    {
      id: 'login',
      phrases: { en: [{ text: 'log in' }], ar: [{ text: 'سجل الدخول' }] },
      steps: {
        en: ['Open the login page', 'Type "demo@shop.test" in "Email"', 'Type "demo1234" in "Password"', 'Click "Log in"'],
        ar: ['افتح صفحة تسجيل الدخول', 'اكتب "demo@shop.test" في "البريد الإلكتروني"', 'اكتب "demo1234" في "كلمة المرور"', 'اضغط "دخول"'],
      },
      success: { en: 'Welcome, Demo', ar: 'أهلاً بك، ديمو' },
    },
    {
      id: 'add-items',
      phrases: { en: [{ text: 'add {n} items' }, { text: 'add one item', count: 1 }], ar: [{ text: 'أضف {n} منتجات' }, { text: 'أضف منتجين', count: 2 }] },
      steps: { en: ['Open the products page'], ar: ['افتح صفحة المنتجات'] },
      each: { en: ['Click "Add to cart: Coffee"', 'Click "Add to cart: Dates"', 'Click "Add to cart: Saffron"'], ar: ['اضغط "أضف للسلة: قهوة"', 'اضغط "أضف للسلة: تمر"', 'اضغط "أضف للسلة: زعفران"'] },
    },
  ],
  keepsStateOnReload: false,
};
const lexicon: Record<Locale, Lexicon> = {
  en: {
    buttons: ['Log in', 'Log out', 'Checkout', 'Apply', 'Add to cart: Coffee', 'Add to cart: Dates', 'Add to cart: Saffron'],
    fields: [{ name: 'Email', secret: false }, { name: 'Password', secret: true }, { name: 'Coupon code', secret: false }],
    texts: ['Your cart is empty', 'Welcome, Demo', 'Order placed', 'Coupon not found', 'Error 17', 'Total', 'Subtotal'],
    valueLabels: ['Total', 'Subtotal'],
  },
  ar: {
    buttons: ['دخول', 'خروج', 'إتمام الطلب', 'تطبيق', 'أضف للسلة: قهوة', 'أضف للسلة: تمر', 'أضف للسلة: زعفران'],
    fields: [{ name: 'البريد الإلكتروني', secret: false }, { name: 'كلمة المرور', secret: true }, { name: 'كود الخصم', secret: false }],
    texts: ['سلتك فارغة', 'أهلاً بك، ديمو', 'تم استلام طلبك', 'خطأ 17', 'الإجمالي'],
    valueLabels: ['الإجمالي'],
  },
};
const read = (text: string): Understanding => {
  const locale = detectLocale(text);
  return understand(text, { profile, lexicon: lexicon[locale], locale });
};
const says = (text: string): string => signature(read(text));
const table = (rows: Array<[string, string]>): void => {
  it.each(rows)('%s', (text, steps) => expect(says(text)).toBe(steps));
};
const asks = (rows: string[]): void => {
  it.each(rows)('asks: %s', (text) => {
    const u = read(text);
    expect(u.ready, signature(u)).toBe(false);
    expect(buildTestCase(u, profile)).toBeNull();
  });
};

describe('a quoted label with a value is a check of the value', () => {
  table([
    ['check that "Total" is 150', 'value:Total=150'],
    ['"Total" shows 999 SAR', 'value:Total=999 SAR'],
    ['"Total" should be "150 SAR"', 'value:Total=150 SAR'],
    ['"Total" is 150 and "Subtotal" is 100', 'value:Total=150 + value:Subtotal=100'],
    ['"Total" is 150, "Subtotal" is 100', 'value:Total=150 + value:Subtotal=100'],
    ['تأكد أن "الإجمالي" 999 ريال', 'value:الإجمالي=999 ريال'],
    ['"الإجمالي" ١٠٥ ريال', 'value:الإجمالي=105 ريال'],
    ['the "Total" in the cart is 150 SAR', 'value:Total=150 SAR'],
    ['the "Total" label shows 150 SAR', 'value:Total=150 SAR'],
    ['check that "105 SAR" is visible', 'see:105 SAR'],
  ]);
  asks(['"Total" is not 150', '"Total" is more than 150', '"Total" and "Subtotal" are 150', '"Email" shows "demo@shop.test"', 'there are 3 "Apply" buttons']);
});

describe('every quoted text is checked, with its own "not"', () => {
  table([
    ['check that "Email", "NOT ON THE PAGE" and "Password" are visible', 'see:Email + see:NOT ON THE PAGE + see:Password'],
    ['check that "Log out" is visible but "Log in" is not visible', 'see:Log out + nosee:Log in'],
    ['check that "Log out" is not visible but "Log in" is', 'nosee:Log out + see:Log in'],
    ['تأكد ان "خروج" ظاهر وان "دخول" مو ظاهر', 'see:خروج + nosee:دخول'],
    ['"خروج" ظاهر، "دخول" غير ظاهر', 'see:خروج + nosee:دخول'],
    ['"A" and "B" are not visible', 'nosee:A + nosee:B'],
    ['neither "A" nor "B" is visible', 'nosee:A + nosee:B'],
    ['لا "خروج" ولا "دخول" ظاهر', 'nosee:خروج + nosee:دخول'],
    ['لا يظهر "خروج" و"دخول"', 'nosee:خروج + nosee:دخول'],
    ['يظهر "خروج" ولا يظهر "دخول"', 'see:خروج + nosee:دخول'],
    ['I should see "A", "B" and not "C"', 'see:A + see:B + nosee:C'],
    ['"A", not "B", is visible', 'see:A + nosee:B'],
    ['both "A" and "B" are visible', 'see:A + see:B'],
    ['"Apply" shouldn\'t appear', 'nosee:Apply'],
    ['"Apply" is not there', 'nosee:Apply'],
    ['"Apply" is no longer visible', 'nosee:Apply'],
  ]);
  asks(['check that "A" or "B" is visible', 'either "A" or "B" is visible', 'تأكد ان "خروج" أو "دخول" ظاهر', '"A" and "B" are not both visible', 'I should not see "A" but "B"']);
});

describe('"not hidden" is visible', () => {
  table([
    ['"Apply" is not hidden', 'see:Apply'],
    ['"Apply" isn\'t gone', 'see:Apply'],
    ['"تطبيق" ما اختفى', 'see:تطبيق'],
    ['"تطبيق" مو مخفي', 'see:تطبيق'],
    ['Your cart is empty is not hidden', 'see:Your cart is empty'],
    ['"Apply" is hidden', 'nosee:Apply'],
  ]);
});

describe('an order not to do something is never a check and never done', () => {
  asks(['never click "Checkout"', 'never click Checkout', 'do not type "X" in "Coupon code"', 'open the cart, don\'t click "Apply"', 'log in, don\'t click Checkout', 'click "Apply" but not "Checkout"', 'افتح السلة ولا تكتب "SAVE10" في "كود الخصم"', 'افتح السلة ولا تضغط "تطبيق"', 'لا تضغط "تطبيق"', 'سجل دخول ولا تضغط "تطبيق"']);
  it('an unquoted sentence that needed a second reading is confirmed first', () => {
    const u = read('click Apply and the total should be 105 SAR');
    expect(signature(u)).toBe('click:Apply > value:Total=105 SAR');
    expect(u.needsConfirm).toBe(true);
  });
  it('offers no way to ignore the "not"', () => {
    for (const part of read('log in, don\'t click Checkout').parts) if (part.status === 'question') expect(part.question.options.filter((option) => option.glossary?.kind === 'ignore')).toEqual([]);
  });
});

describe('what no check can say is asked about', () => {
  asks(['the "Log in" button is disabled', '"Apply" appears twice', '"Apply" appears once', '"Apply" appears 3 times', '"Apply" is above "Checkout"', '"Apply" is above "Checkout" and "Email" is visible', 'زر "تطبيق" معطل', '"تطبيق" يظهر مرتين', '"Welcome, Demo" is visible after 5 seconds']);
  table([
    ['the welcome message "Welcome, Demo" appears', 'see:Welcome, Demo'],
    ['the cart should say "Your cart is empty"', 'see:Your cart is empty'],
    ['In the cart, "Your cart is empty" is visible', 'see:Your cart is empty'],
    ['log in. After that, "Welcome, Demo" should be visible', 'macro:login > see:Welcome, Demo'],
    ['make sure there is no "Error 17" message', 'nosee:Error 17'],
    ['رسالة الترحيب "أهلاً بك، ديمو" ظاهرة', 'see:أهلاً بك، ديمو'],
    ['تأكد ان كلمة "سلتك فارغة" ظاهرة للمستخدم', 'see:سلتك فارغة'],
  ]);
});

describe('an action, then an expectation that starts with a quoted text', () => {
  table([
    ['log in, "Welcome, Demo" should be visible', 'macro:login > see:Welcome, Demo'],
    ['log in, add two items, "Order placed" should be visible', 'macro:login > macro:add-itemsx2 > see:Order placed'],
    ['click Checkout, and "Order placed" should be visible', 'click:Checkout > see:Order placed'],
    ['click "Log in" and "Order placed" should appear', 'click:Log in > see:Order placed'],
    ['click "Apply" and "A" should appear but "B" should not appear', 'click:Apply > see:A + nosee:B'],
    ['log in shows "Error 17"', 'macro:login > see:Error 17'],
    ['click "Apply" and the total should be 105 SAR', 'click:Apply > value:Total=105 SAR'],
    ['open the cart, "Your cart is empty" should be visible', 'open:cart > see:Your cart is empty'],
    ['اضغط "دخول" ويظهر "أهلاً بك، ديمو"', 'click:دخول > see:أهلاً بك، ديمو'],
    ['اضغط "دخول" و"أهلاً بك، ديمو" يظهر', 'click:دخول > see:أهلاً بك، ديمو'],
    ['سجل دخول، "أهلاً بك، ديمو" لازم تظهر', 'macro:login > see:أهلاً بك، ديمو'],
  ]);
});

describe('several things to press or type', () => {
  table([
    ['type "a" in "Email", "b" in "Password", click "Log in"', 'fill:Email=a + fill:Password=b > click:Log in'],
    ['type "a" in "Email" and "b" in "Password"', 'fill:Email=a + fill:Password=b'],
    ['اكتب "a" في "البريد الإلكتروني"، "b" في "كلمة المرور"', 'fill:البريد الإلكتروني=a + fill:كلمة المرور=b'],
    ['click "Apply" and "Checkout"', 'click:Apply + click:Checkout'],
    ['click "Apply", "Checkout"', 'click:Apply + click:Checkout'],
    ['اضغط "تطبيق" و"إتمام الطلب"', 'click:تطبيق + click:إتمام الطلب'],
    ['add "Saffron" and "Coffee"', 'click:Add to cart: Saffron + click:Add to cart: Coffee'],
  ]);
  asks(['click "Apply" or "Checkout"', 'type "a" in "Email" and "Password"', 'type "a" and "b" in "Email" and "Password"', 'type "a", "b" in "Email"']);
});

describe('digits are digits in either script', () => {
  const typed = (text: string): string[] => {
    const u = read(text);
    expect(u.ready).toBe(true);
    return u.parts.flatMap((part) => (part.status === 'ok' ? part.steps.flatMap((step) => (step.kind === 'fill' ? [step.value] : [])) : []));
  };
  it('a password in Arabic digits is the password that is typed', () => {
    expect(typed('سجل دخول بكلمة مرور 12345')).toEqual(['demo@shop.test', '12345']);
    expect(typed('سجل دخول بكلمة مرور ١٢٣٤٥')).toEqual(['demo@shop.test', '١٢٣٤٥']);
    expect(says('سجل دخول بكلمة مرور ١٢٣٤٥')).toBe(says('سجل دخول بكلمة مرور 12345'));
  });
});

describe('"but first"', () => {
  asks(['add two items, but first log in', 'add two items, but before that log in', 'ضيف منتجين بس اول سجل دخول', 'ضيف منتجين، بس أول شي سجل دخول']);
  table([
    ['first log in, then add two items', 'macro:login > macro:add-itemsx2'],
    ['open the shop, first add saffron, then add coffee', 'open:products > click:Add to cart: Saffron > click:Add to cart: Coffee'],
  ]);
});

describe('words that are used up do not ask', () => {
  table([
    ['add two items', 'macro:add-itemsx2'],
    ['add 3 items and check the total is 105 SAR', 'macro:add-itemsx3 > value:Total=105 SAR'],
    ['ضيف ٣ منتجات', 'macro:add-itemsx3'],
    ['ضيف منتجين', 'macro:add-itemsx2'],
    ['type SAVE10 in the coupon code', 'fill:Coupon code=SAVE10'],
    ['type "......" in "Password"', 'fill:Password=......'],
    ['type "10" in "Coupon code"', 'fill:Coupon code=10'],
    ['click "Apply" twice', 'click:Apply + click:Apply'],
    ['log in without a password', 'macro:login!Password=empty +assume:refused'],
    ['make sure Coupon not found is visible', 'see:Coupon not found'],
    ['check that Error 17 is not visible', 'nosee:Error 17'],
    ['open "cart"', 'open:cart'],
  ]);
});
