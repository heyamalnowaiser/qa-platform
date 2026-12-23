import type { AppProfile } from '@qa/core';

/**
 * Everything the platform knows about the Dukkan demo shop is in this file.
 * A different app is tested by writing a different profile, not by changing the engine.
 * The account below is a demo account that exists only inside the demo app.
 */
export const shopProfile: AppProfile = {
  id: 'dukkan',
  names: { en: 'Dukkan demo shop', ar: 'متجر دكان التجريبي' },
  basePath: 'demo/shop/',
  localeQuery: 'lang',
  startPageId: 'products',
  pages: [
    { id: 'products', route: '#/', names: { en: ['shop', 'store', 'products', 'home', 'product list'], ar: ['المتجر', 'المنتجات', 'الرئيسية'] } },
    { id: 'login', route: '#/login', names: { en: ['login', 'log in', 'sign in', 'account'], ar: ['تسجيل الدخول', 'الدخول', 'حسابي'] } },
    { id: 'cart', route: '#/cart', names: { en: ['cart', 'basket', 'shopping cart'], ar: ['السلة', 'سلة المشتريات'] } },
  ],
  macros: [
    {
      id: 'login',
      phrases: {
        en: [{ text: 'log in' }, { text: 'log in with the demo account' }],
        ar: [{ text: 'سجل الدخول' }, { text: 'سجل الدخول بالحساب التجريبي' }],
      },
      steps: {
        en: ['Open the login page', 'Type "demo@shop.test" in "Email"', 'Type "demo1234" in "Password"', 'Click "Log in"'],
        ar: ['افتح صفحة تسجيل الدخول', 'اكتب "demo@shop.test" في "البريد الإلكتروني"', 'اكتب "demo1234" في "كلمة المرور"', 'اضغط "دخول"'],
      },
      success: { en: 'Welcome, Demo', ar: 'أهلاً بك، ديمو' },
      failure: { en: 'Wrong email or password', ar: 'البريد أو كلمة المرور غير صحيحة' },
    },
    {
      id: 'add-items',
      phrases: {
        en: [{ text: 'add {n} items' }, { text: 'add {n} items to the cart' }, { text: 'add one item', count: 1 }],
        ar: [{ text: 'أضف {n} منتجات' }, { text: 'أضف {n} منتجات للسلة' }, { text: 'أضف منتج واحد', count: 1 }, { text: 'أضف منتجين', count: 2 }],
      },
      steps: { en: ['Open the products page'], ar: ['افتح صفحة المنتجات'] },
      each: {
        en: ['Click "Add to cart: Arabic coffee"', 'Click "Add to cart: Dates box"', 'Click "Add to cart: Saffron"', 'Click "Add to cart: Cardamom"'],
        ar: ['اضغط "أضف للسلة: قهوة عربية"', 'اضغط "أضف للسلة: علبة تمر"', 'اضغط "أضف للسلة: زعفران"', 'اضغط "أضف للسلة: هيل"'],
      },
    },
    {
      id: 'expired-coupon',
      phrases: {
        en: [{ text: 'apply an expired coupon' }],
        ar: [{ text: 'طبق كوبون منتهي' }],
      },
      steps: {
        en: ['Open the cart', 'Type "OLD2020" in "Coupon code"', 'Click "Apply"'],
        ar: ['افتح السلة', 'اكتب "OLD2020" في "كود الخصم"', 'اضغط "تطبيق"'],
      },
      failure: { en: 'This coupon has expired', ar: 'انتهت صلاحية هذا الكوبون' },
    },
  ],
  // The demo keeps everything in memory on purpose (see docs/DEMO-APPS.md), so a reload is a fresh start by design.
  keepsStateOnReload: false,
  // Demo values the explorer may type. They exist only inside the demo shop.
  inputs: [{ field: { en: 'Coupon code', ar: 'كود الخصم' }, values: ['SAVE10', 'OLD2020', 'NOPE'] }],
};
