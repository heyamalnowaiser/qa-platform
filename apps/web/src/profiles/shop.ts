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
        en: [{ text: 'log in' }, { text: 'login' }, { text: 'sign in' }, { text: 'log in with the demo account' }],
        ar: [{ text: 'سجل الدخول' }, { text: 'سجلي الدخول' }, { text: 'سجل دخول' }, { text: 'سجل الدخول بالحساب التجريبي' }],
      },
      steps: {
        en: ['Open the login page', 'Type "demo@shop.test" in "Email"', 'Type "demo1234" in "Password"', 'Click "Log in"'],
        ar: ['افتح صفحة تسجيل الدخول', 'اكتب "demo@shop.test" في "البريد الإلكتروني"', 'اكتب "demo1234" في "كلمة المرور"', 'اضغط "دخول"'],
      },
    },
    {
      id: 'add-items',
      phrases: {
        en: [{ text: 'add {n} items' }, { text: 'add {n} items to the cart' }, { text: 'add {n} item' }, { text: 'add {n} item to the cart' }, { text: 'add {n} products' }, { text: 'add {n} product' }],
        ar: [
          { text: 'أضف منتجين', count: 2 },
          { text: 'أضف منتجين للسلة', count: 2 },
          { text: 'أضيفي منتجين', count: 2 },
          { text: 'أضف منتج', count: 1 },
          { text: 'أضف منتج للسلة', count: 1 },
          { text: 'أضف {n} منتجات' },
          { text: 'أضف {n} منتجات للسلة' },
        ],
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
        en: [{ text: 'apply an expired coupon' }, { text: 'apply the expired coupon' }, { text: 'use an expired coupon' }],
        ar: [{ text: 'طبق كوبون منتهي' }, { text: 'طبقي كوبون منتهي' }, { text: 'استخدم كوبون منتهي' }, { text: 'طبق كوبون منتهي الصلاحية' }],
      },
      steps: {
        en: ['Open the cart', 'Type "OLD2020" in "Coupon code"', 'Click "Apply"'],
        ar: ['افتح السلة', 'اكتب "OLD2020" في "كود الخصم"', 'اضغط "تطبيق"'],
      },
    },
  ],
};
