import type { Locale } from '@qa/core';

/**
 * DEVELOPMENT sentences for the language engine, on the Dukkan demo shop.
 * Each has the meaning a person would expect, written as a compact signature
 * (see `signature` in @qa/language). The engine is tuned against this set, so
 * its pass rate says "the rules cover what we thought of", not "the engine is
 * right on new sentences". The held-out set that answers that question is
 * written in Stage 3 and is never read while tuning.
 */
export interface DevSentence {
  locale: Locale;
  text: string;
  expected: string;
}

const L = 'macro:login';
const add = (n: number): string => `macro:add-itemsx${n}`;
const X = 'macro:expired-coupon';

const AR_TOTAL = 'الإجمالي';
const AR_WRONG = 'البريد أو كلمة المرور غير صحيحة';
const AR_WELCOME = 'أهلاً بك، ديمو';
const AR_EMPTY = 'سلتك فارغة';
const AR_PW = 'كلمة المرور';
const AR_MAIL = 'البريد الإلكتروني';
const AR_COUPON = 'كود الخصم';

const ar = (text: string, expected: string): DevSentence => ({ locale: 'ar', text, expected });
const en = (text: string, expected: string): DevSentence => ({ locale: 'en', text, expected });

export const DEV_SENTENCES: DevSentence[] = [
  /* ----- Arabic: the three sentences the owner reported, then everyday variations ----- */
  ar('سجل دخول وضيف منتجين للسلة وتأكد إن المجموع 105 ريال', `${L} > ${add(2)} > open:cart + value:${AR_TOTAL}=105 ريال`),
  ar('جرب أدخل بكلمة مرور غلط وشف وش يصير', `macro:login!${AR_PW}=wrong > observe +assume:refused`),
  ar('اختبر لي السلة', 'goal:cart'),

  // Opening pages
  ar('افتح السلة', 'open:cart'),
  ar('روح للسلة', 'open:cart'),
  ar('ابي اروح لصفحة تسجيل الدخول', 'open:login'),
  ar('افتحي صفحة المنتجات', 'open:products'),
  ar('انتقل الى سلة المشتريات', 'open:cart'),
  ar('خلنا نفتح الرئيسية', 'open:products'),
  ar('ادخل على السلة', 'open:cart'),
  ar('لو سمحت افتح لي حسابي', 'open:login'),
  ar('ودني للمتجر', 'open:products'),

  // Pressing things, with and without quotes
  ar('اضغط "تطبيق"', 'click:تطبيق'),
  ar('اضغط على زر تطبيق', 'click:تطبيق'),
  ar('اضغطي زر الدفع', 'click:إتمام الطلب'),
  ar('دوس على اتمام الطلب', 'click:إتمام الطلب'),
  ar('انقر على دخول', 'click:دخول'),
  ar('اكبس زر تسجيل الخروج', 'click:تسجيل الخروج'),
  ar('اضغط اضف للسلة قهوة عربية', 'click:أضف للسلة: قهوة عربية'),
  ar('اختر الزعفران', 'click:أضف للسلة: زعفران'),
  ar('اضغط على السله', 'click:السلة'),
  ar('اضغط زر الطيران', 'ask:which-button'),
  ar('احذف', 'ask:which-button'),

  // Typing, with and without quotes, in different orders
  ar('اكتب "SAVE10" في "كود الخصم"', `fill:${AR_COUPON}=SAVE10`),
  ar('اكتب SAVE10 في الكوبون', `fill:${AR_COUPON}=SAVE10`),
  ar('حط الكوبون SAVE10', `fill:${AR_COUPON}=SAVE10`),
  ar('دخل الايميل demo@shop.test', `fill:${AR_MAIL}=demo@shop.test`),
  ar('اكتبي في خانة البريد demo@shop.test', `fill:${AR_MAIL}=demo@shop.test`),
  ar('عبي كود الخصم ب NOPE', `fill:${AR_COUPON}=NOPE`),
  ar('اكتب demo1234 في الباسورد', `fill:${AR_PW}=demo1234`),
  ar('املأ حقل كلمة السر بـ "abc 123"', `fill:${AR_PW}=abc 123`),
  ar('اكتب SAVE10 في حقل الشحن', 'ask:which-field'),

  // Checks that a text is (or is not) there
  ar('تحقق أن "سلتك فارغة" ظاهر', `see:${AR_EMPTY}`),
  ar('تأكد ان سلتك فارغة ظاهرة', `see:${AR_EMPTY}`),
  ar('تاكد انه يطلع سلتك فارغه', `see:${AR_EMPTY}`),
  ar('افتح السلة وشيك ان سلتك فارغة موجودة', `open:cart > see:${AR_EMPTY}`),
  ar('لازم تطلع رسالة تمت الإضافة للسلة', 'see:تمت الإضافة للسلة'),
  ar('تأكد من ظهور "أهلاً بك، ديمو"', `see:${AR_WELCOME}`),
  ar('تأكد ان اهلا بك ديمو ظاهر', `see:${AR_WELCOME}`),
  ar('تحقق أن "خطأ" غير ظاهر', 'nosee:خطأ'),
  ar('تأكد ان الكوبون غير موجود ما تطلع', 'nosee:الكوبون غير موجود'),
  ar('تأكد من عدم ظهور "خطأ 17"', 'nosee:خطأ 17'),
  ar('تاكد ان البريد او كلمة المرور غير صحيحة ما تطلع', `nosee:${AR_WRONG}`),
  ar('تأكد إن رسالة البريد أو كلمة المرور غير صحيحة ظاهرة', `see:${AR_WRONG}`),
  ar('تأكد ان عبارة الشحن مجاني ظاهرة', 'ask:which-text'),

  // Checks on the value next to a label
  ar('تأكد إن المجموع 105 ريال', `open:cart + value:${AR_TOTAL}=105 ريال`),
  ar('تحقق ان الاجمالي يساوي ١٠٥ ريال', `open:cart + value:${AR_TOTAL}=105 ريال`),
  ar('تأكد أن الإجمالي 105', `open:cart + value:${AR_TOTAL}=105`),
  ar('شيك ان المجموع الفرعي 60 ريال', 'open:cart + value:المجموع الفرعي=60 ريال'),
  ar('تأكد ان الخصم 0 ريال', 'open:cart + value:الخصم=0 ريال'),
  ar('لازم يكون المبلغ الكلي 94.5 ريال', `open:cart + value:${AR_TOTAL}=94.5 ريال`),
  ar('تأكد إن المجموع 105 ريال والخصم 0 ريال', `open:cart + value:${AR_TOTAL}=105 ريال + value:الخصم=0 ريال`),
  ar('تأكد ان رسوم الشحن 20 ريال', 'ask:which-label'),

  // Flows the shop profile knows
  ar('سجل الدخول', `${L} +assume:worked`),
  ar('سجلي دخول', `${L} +assume:worked`),
  ar('ابغاك تسجل دخول', `${L} +assume:worked`),
  ar('ادخل بحسابي', `${L} +assume:worked`),
  ar('سجل دخول وتأكد ان اهلا بك ديمو ظاهرة', `${L} > see:${AR_WELCOME}`),
  ar('أضف منتجين', add(2)),
  ar('ضيف منتج للسلة', add(1)),
  ar('ضيف ٣ منتجات', add(3)),
  ar('حط 4 منتجات في السلة', add(4)),
  ar('زود ثلاث منتجات للسلة', add(3)),
  ar('اضف غرضين للسلة', add(2)),
  ar('ضيف 9 منتجات', 'ask:count-out-of-range'),
  ar('ضيف منتجات للسلة', 'ask:how-many'),
  ar('طبق كوبون منتهي', `${X} +assume:refused`),
  ar('استخدم كوبون منتهي الصلاحية', `${X} +assume:refused`),
  ar('جرب كوبون قديم', `${X} +assume:refused`),

  // Several actions in one breath, no commas
  ar('افتح السلة وتحقق أن "سلتك فارغة" ظاهر', `open:cart > see:${AR_EMPTY}`),
  ar('ضيف منتجين وافتح السلة وتاكد ان الاجمالي 105 ريال', `${add(2)} > open:cart > value:${AR_TOTAL}=105 ريال`),
  ar('ضيف ٣ منتجات وافتح السلة واكتب SAVE10 في الكوبون واضغط تطبيق وتأكد ان الاجمالي 202.5 ريال', `${add(3)} > open:cart > fill:${AR_COUPON}=SAVE10 > click:تطبيق > value:${AR_TOTAL}=202.5 ريال`),
  ar('سجل دخول ثم ضيف منتج وبعدين روح للسلة واضغط اتمام الطلب وتأكد ان تم استلام طلبك ظاهر', `${L} > ${add(1)} > open:cart > click:إتمام الطلب > see:تم استلام طلبك`),
  ar('ضيف منتج، افتح السلة، اضغط إتمام الطلب، وتأكد ان سجّل الدخول لإتمام الطلب تطلع', `${add(1)} > open:cart > click:إتمام الطلب > see:سجّل الدخول لإتمام الطلب`),
  ar('أضف منتجين، افتح السلة، وتحقق أن "105 ريال" ظاهر', `${add(2)} > open:cart > see:105 ريال`),
  ar('ضيف منتج وروح للسلة واحذف القهوة وتأكد ان سلتك فارغة ظاهرة', `${add(1)} > open:cart > click:حذف: قهوة عربية > see:${AR_EMPTY}`),
  ar('سجل الدخول، أضف منتجين، طبق كوبون منتهي، وتحقق أن "انتهت صلاحية هذا الكوبون" ظاهر', `${L} > ${add(2)} > ${X} > see:انتهت صلاحية هذا الكوبون`),

  // Negative tests: the expected result is proposed as an assumption
  ar('سجل دخول بكلمة مرور خاطئة', `macro:login!${AR_PW}=wrong +assume:refused`),
  ar('سجل دخول بدون باسورد', `macro:login!${AR_PW}=empty +assume:refused`),
  ar('ادخل بايميل غلط', `macro:login!${AR_MAIL}=wrong +assume:refused`),
  ar('جرب تسجل دخول وكلمة السر فاضية', `macro:login!${AR_PW}=empty +assume:refused`),
  ar('سجل دخول بكلمة مرور غير صحيحة وتأكد ان اهلا بك ديمو ما تطلع', `macro:login!${AR_PW}=wrong > nosee:${AR_WELCOME}`),
  ar('سجل دخول ببيانات غلط', 'ask:which-field'),

  // Vague checks: show what happened and ask, never invent a verdict
  ar('سجل الدخول، أضف منتجين، طبق كوبون منتهي، وتأكد أن رسالة الخطأ واضحة', `${L} > ${add(2)} > ${X} > observe`),
  ar('طبق كوبون منتهي وتأكد ان الرسالة مفهومة', `${X} > observe`),
  ar('ضيف منتجين وافتح السلة وتأكد ان كل شي تمام', `${add(2)} > open:cart > observe`),
  ar('طبق كوبون منتهي وشوف وش يطلع', `${X} > observe +assume:refused`),

  // Broad goals: suggest scenarios instead of running one test
  ar('اختبر السلة', 'goal:cart'),
  ar('جرب لي تسجيل الدخول', 'goal:login'),
  ar('افحص صفحة المنتجات', 'goal:products'),
  ar('اختبر لي الموقع كله', 'goal:*'),
  ar('اختبر صفحة الفواتير', 'ask:which-feature'),

  // Things it must ask about instead of guessing
  ar('ضيف منتجين بالطريقة السريعة', 'ask:unknown-words'),
  ar('السلة الحلوة', 'ask:no-action'),
  ar('افتح صفحة التقارير', 'ask:which-page'),

  /* ----- English ----- */
  // Opening pages
  en('Open the cart', 'open:cart'),
  en('go to the login page', 'open:login'),
  en('Navigate to products', 'open:products'),
  en('please open my basket', 'open:cart'),
  en('head over to the shopping cart', 'open:cart'),
  en('take me to the home page', 'open:products'),
  en('visit the store', 'open:products'),
  en('I want to go to sign in', 'open:login'),
  en('open the reports page', 'ask:which-page'),

  // Pressing things
  en('Click "Apply"', 'click:Apply'),
  en('click apply', 'click:Apply'),
  en('press the Apply button', 'click:Apply'),
  en('tap on checkout', 'click:Checkout'),
  en('hit the pay button', 'click:Checkout'),
  en('click Log out', 'click:Log out'),
  en('press add to cart for arabic coffee', 'click:Add to cart: Arabic coffee'),
  en('choose saffron', 'click:Add to cart: Saffron'),
  en('click the teleport button', 'ask:which-button'),
  en('click add to cart', 'ask:which-button'),

  // Typing
  en('Type "SAVE10" in "Coupon code"', 'fill:Coupon code=SAVE10'),
  en('type SAVE10 in the coupon box', 'fill:Coupon code=SAVE10'),
  en('enter SAVE10 as the coupon code', 'fill:Coupon code=SAVE10'),
  en('fill the coupon with NOPE', 'fill:Coupon code=NOPE'),
  en('Fill in "Email" with "demo@shop.test"', 'fill:Email=demo@shop.test'),
  en('put demo@shop.test in the email field', 'fill:Email=demo@shop.test'),
  en('enter email demo@shop.test', 'fill:Email=demo@shop.test'),
  en('write demo1234 into password', 'fill:Password=demo1234'),
  en('type "hello world" into the promo code', 'fill:Coupon code=hello world'),
  en('type SAVE10 in the shipping field', 'ask:which-field'),

  // Checks that a text is (or is not) there
  en('Check that "Your cart is empty" is visible', 'see:Your cart is empty'),
  en('make sure your cart is empty shows up', 'see:Your cart is empty'),
  en('verify that Added to cart appears', 'see:Added to cart'),
  en('I should see Welcome, Demo', 'see:Welcome, Demo'),
  en('confirm the message coupon not found is displayed', 'see:Coupon not found'),
  en('check that "Error" is not visible', 'nosee:Error'),
  en("make sure Wrong email or password doesn't appear", 'nosee:Wrong email or password'),
  en('ensure there is no Error 17', 'nosee:Error 17'),
  en('check order placed is shown', 'see:Order placed'),
  en('I should not see "Coupon not found"', 'nosee:Coupon not found'),
  en('check that free shipping is visible', 'ask:which-text'),

  // Checks on the value next to a label
  en('check the total is 105 SAR', 'open:cart + value:Total=105 SAR'),
  en('make sure the total equals 105', 'open:cart + value:Total=105'),
  en('verify total = 94.5 SAR', 'open:cart + value:Total=94.5 SAR'),
  en('the subtotal should be 60 SAR', 'open:cart + value:Subtotal=60 SAR'),
  en('confirm that the discount is 0 SAR', 'open:cart + value:Discount=0 SAR'),
  en('check that the grand total is 105 riyals', 'open:cart + value:Total=105 riyals'),
  en('check the total is 105 SAR and the discount is 0 SAR', 'open:cart + value:Total=105 SAR + value:Discount=0 SAR'),
  en('check the shipping fee is 20 SAR', 'ask:which-label'),

  // Flows the shop profile knows
  en('Log in', `${L} +assume:worked`),
  en('sign in', `${L} +assume:worked`),
  en('please login with the demo account', `${L} +assume:worked`),
  en('log in and check that Welcome, Demo is visible', `${L} > see:Welcome, Demo`),
  en('Add two items', add(2)),
  en('add 3 products to the cart', add(3)),
  en('add an item to my basket', add(1)),
  en('put a couple of items in the cart', add(2)),
  en('add four things to the bag', add(4)),
  en('add 9 items', 'ask:count-out-of-range'),
  en('add items to the cart', 'ask:how-many'),
  en('apply an expired coupon', `${X} +assume:refused`),
  en('use an outdated promo code', `${X} +assume:refused`),
  en('try an old voucher', `${X} +assume:refused`),

  // Several actions in one breath
  en('Add two items, open the cart, and check that "105 SAR" is visible', `${add(2)} > open:cart > see:105 SAR`),
  en('log in add two items and check the total is 105 SAR', `${L} > ${add(2)} > open:cart + value:Total=105 SAR`),
  en('add 2 items then go to the cart and make sure the total is 105 SAR', `${add(2)} > open:cart > value:Total=105 SAR`),
  en('add three items, open the cart, type SAVE10 in the coupon, click apply and check the total is 202.5 SAR', `${add(3)} > open:cart > fill:Coupon code=SAVE10 > click:Apply > value:Total=202.5 SAR`),
  en('sign in, add an item, open the cart, press checkout and verify Order placed appears', `${L} > ${add(1)} > open:cart > click:Checkout > see:Order placed`),
  en('add an item and open the cart and hit checkout and check that Please log in to checkout is shown', `${add(1)} > open:cart > click:Checkout > see:Please log in to checkout`),
  en('add one item, go to the cart, remove the coffee and check your cart is empty is visible', `${add(1)} > open:cart > click:Remove: Arabic coffee > see:Your cart is empty`),
  en('Log in then check that "Welcome, Demo" is visible and check that "Error" is not visible', `${L} > see:Welcome, Demo > nosee:Error`),
  en('Log in, add two items, apply an expired coupon, and check that "This coupon has expired" is visible', `${L} > ${add(2)} > ${X} > see:This coupon has expired`),
  en('Open the cart. Check that "Your cart is empty" is visible.', 'open:cart > see:Your cart is empty'),

  // Negative tests
  en('log in with a wrong password', 'macro:login!Password=wrong +assume:refused'),
  en('try to sign in with an incorrect password and see what happens', 'macro:login!Password=wrong > observe +assume:refused'),
  en('login with an empty password', 'macro:login!Password=empty +assume:refused'),
  en('sign in without a password', 'macro:login!Password=empty +assume:refused'),
  en('log in using an invalid email', 'macro:login!Email=wrong +assume:refused'),
  en('log in with a wrong password and check that Welcome, Demo is not visible', 'macro:login!Password=wrong > nosee:Welcome, Demo'),
  en('log in with wrong details', 'ask:which-field'),

  // Vague checks
  en('Log in, add two items, apply an expired coupon, and check the error is clear.', `${L} > ${add(2)} > ${X} > observe`),
  en('apply an expired coupon and make sure the message is understandable', `${X} > observe`),
  en('add two items and open the cart and check everything works', `${add(2)} > open:cart > observe`),
  en('apply an expired coupon and see what happens', `${X} > observe +assume:refused`),

  // Broad goals
  en('test the cart', 'goal:cart'),
  en('try out the login', 'goal:login'),
  en('test the products page for me', 'goal:products'),
  en('test everything', 'goal:*'),
  en('check the cart', 'goal:cart'),
  en('test the invoices page', 'ask:which-feature'),

  // Things it must ask about instead of guessing
  en('add two items via the turbo lane', 'ask:unknown-words'),
  en('the shiny cart', 'ask:no-action'),
];
