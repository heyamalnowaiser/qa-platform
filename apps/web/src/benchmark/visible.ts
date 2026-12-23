/**
 * The visible benchmark: seeded bugs, correct behaviours and harmless UI changes
 * in the two demo apps. It was written by this project while building the engine,
 * so it is development evidence, not an independent audit. The held-out part is
 * written separately in Stage 3 and is never read here.
 *
 * Every bug and UI change is a switch in the demo app's own code (?bugs=B4, ?ui=H2)
 * and is described in docs/DEMO-APPS.md.
 */
export interface SeededBug {
  id: string;
  critical: boolean;
  what: string;
}

export interface Behaviour {
  id: string;
  /** The same test written in both languages, the way a tester would type it. */
  en: string;
  ar: string;
}

export interface BenchmarkApp {
  appId: string;
  bugs: SeededBug[];
  /** Harmless changes: wording or layout moves, behaviour stays. */
  harmless: Array<{ id: string; what: string }>;
  /** What the app must do when it has no bug. Also the reference list for scenario coverage. */
  behaviours: Behaviour[];
}

const bug = (id: string, critical: boolean, what: string): SeededBug => ({ id, critical, what });

export const SHOP_BENCHMARK: BenchmarkApp = {
  appId: 'dukkan',
  bugs: [
    bug('B1', false, 'The expired coupon shows "Error 17" instead of a clear message'),
    bug('B2', true, 'Applying the same coupon again stacks the discount'),
    bug('B3', true, 'The demo email logs in with an empty password'),
    bug('B4', true, 'The subtotal ignores the quantity'),
    bug('B5', true, 'The discount is added to the total instead of taken off'),
    bug('B6', false, 'The cart count in the menu is one too small'),
    bug('B7', false, 'Remove deletes the first product, not the chosen one'),
    bug('B8', true, 'A visitor who is not logged in can place an order'),
    bug('B9', false, 'The cart is not emptied after an order'),
    bug('B10', false, 'Log out leaves the visitor logged in'),
    bug('B11', true, 'Any password is accepted for the demo email'),
    bug('B12', false, 'A coupon that does not exist is accepted'),
    bug('B13', true, 'The coupon takes 1% off instead of 10%'),
    bug('B14', false, 'Nothing confirms that a product was added'),
    bug('B15', true, 'One click adds two of the product'),
    bug('B16', false, 'An email typed in capital letters is refused'),
    bug('B17', false, 'The subtotal shows the amount after the discount'),
    bug('B18', false, 'An empty cart shows no message'),
    bug('B19', false, 'A coupon typed in small letters is refused'),
    bug('B20', false, 'Sending the empty login form does nothing'),
  ],
  harmless: [
    { id: 'H1', what: '"Apply" is renamed "Apply coupon"' },
    { id: 'H2', what: '"Checkout" is renamed "Checkout now"' },
    { id: 'H3', what: 'The login button is renamed "Sign in"' },
    { id: 'H4', what: 'Products are listed in reverse order inside an extra box' },
    { id: 'H5', what: '"Coupon code" is renamed "Discount coupon code"' },
  ],
  behaviours: [
    { id: 'S1', en: 'Log in and check that "Welcome, Demo" is visible', ar: 'سجل الدخول وتحقق أن "أهلاً بك، ديمو" ظاهر' },
    {
      id: 'S2',
      en: 'Open the login page, type "demo@shop.test" in "Email", type "wrong1" in "Password", click "Log in", check that "Wrong email or password" is visible and check that "Welcome, Demo" is not visible',
      ar: 'افتح صفحة تسجيل الدخول، اكتب "demo@shop.test" في "البريد الإلكتروني"، اكتب "wrong1" في "كلمة المرور"، اضغط "دخول"، تحقق أن "البريد أو كلمة المرور غير صحيحة" ظاهر وتحقق أن "أهلاً بك، ديمو" غير ظاهر',
    },
    {
      id: 'S3',
      en: 'Open the login page, type "demo@shop.test" in "Email", click "Log in" and check that "Wrong email or password" is visible',
      ar: 'افتح صفحة تسجيل الدخول، اكتب "demo@shop.test" في "البريد الإلكتروني"، اضغط "دخول" وتحقق أن "البريد أو كلمة المرور غير صحيحة" ظاهر',
    },
    { id: 'S4', en: 'Open the login page, click "Log in" and check that "Wrong email or password" is visible', ar: 'افتح صفحة تسجيل الدخول، اضغط "دخول" وتحقق أن "البريد أو كلمة المرور غير صحيحة" ظاهر' },
    {
      id: 'S5',
      en: 'Open the login page, type "DEMO@SHOP.TEST" in "Email", type "demo1234" in "Password", click "Log in" and check that "Welcome, Demo" is visible',
      ar: 'افتح صفحة تسجيل الدخول، اكتب "DEMO@SHOP.TEST" في "البريد الإلكتروني"، اكتب "demo1234" في "كلمة المرور"، اضغط "دخول" وتحقق أن "أهلاً بك، ديمو" ظاهر',
    },
    { id: 'S6', en: 'Click "Add to cart: Arabic coffee" and check that "Added to cart" is visible', ar: 'اضغط "أضف للسلة: قهوة عربية" وتحقق أن "تمت الإضافة للسلة" ظاهر' },
    {
      id: 'S7',
      en: 'Click "Add to cart: Arabic coffee", click "Add to cart: Arabic coffee", open the cart and check the total is 90 SAR',
      ar: 'اضغط "أضف للسلة: قهوة عربية"، اضغط "أضف للسلة: قهوة عربية"، افتح السلة وتحقق أن الإجمالي 90 ريال',
    },
    { id: 'S8', en: 'Add two items and check that "Cart (2)" is visible', ar: 'أضف منتجين وتحقق أن "السلة (2)" ظاهر' },
    {
      id: 'S9',
      en: 'Add two items, open the cart, type "SAVE10" in "Coupon code", click "Apply", check the total is 94.5 SAR and check the discount is 10.5 SAR',
      ar: 'أضف منتجين، افتح السلة، اكتب "SAVE10" في "كود الخصم"، اضغط "تطبيق"، تحقق أن الإجمالي 94.5 ريال وتحقق أن الخصم 10.5 ريال',
    },
    {
      id: 'S10',
      en: 'Add two items, open the cart, type "SAVE10" in "Coupon code", click "Apply" and check the subtotal is 105 SAR',
      ar: 'أضف منتجين، افتح السلة، اكتب "SAVE10" في "كود الخصم"، اضغط "تطبيق" وتحقق أن المجموع الفرعي 105 ريال',
    },
    {
      id: 'S11',
      en: 'Add two items, open the cart, type "SAVE10" in "Coupon code", click "Apply", type "SAVE10" in "Coupon code", click "Apply" and check the total is 94.5 SAR',
      ar: 'أضف منتجين، افتح السلة، اكتب "SAVE10" في "كود الخصم"، اضغط "تطبيق"، اكتب "SAVE10" في "كود الخصم"، اضغط "تطبيق" وتحقق أن الإجمالي 94.5 ريال',
    },
    { id: 'S12', en: 'Add two items, apply an expired coupon and check that "This coupon has expired" is visible', ar: 'أضف منتجين، طبق كوبون منتهي وتحقق أن "انتهت صلاحية هذا الكوبون" ظاهر' },
    {
      id: 'S13',
      en: 'Add two items, open the cart, type "NOPE" in "Coupon code", click "Apply", check that "Coupon not found" is visible and check the discount is 0 SAR',
      ar: 'أضف منتجين، افتح السلة، اكتب "NOPE" في "كود الخصم"، اضغط "تطبيق"، تحقق أن "الكوبون غير موجود" ظاهر وتحقق أن الخصم 0 ريال',
    },
    {
      id: 'S14',
      en: 'Add two items, open the cart, type "save10" in "Coupon code", click "Apply" and check that "Coupon applied: 10% off" is visible',
      ar: 'أضف منتجين، افتح السلة، اكتب "save10" في "كود الخصم"، اضغط "تطبيق" وتحقق أن "تم تطبيق الكوبون: خصم 10%" ظاهر',
    },
    { id: 'S15', en: 'Add two items, open the cart, click "Remove: Dates box" and check the total is 45 SAR', ar: 'أضف منتجين، افتح السلة، اضغط "حذف: علبة تمر" وتحقق أن الإجمالي 45 ريال' },
    {
      id: 'S16',
      en: 'Add one item, open the cart, click "Checkout", check that "Please log in to checkout" is visible and check that "Order placed" is not visible',
      ar: 'أضف منتج واحد، افتح السلة، اضغط "إتمام الطلب"، تحقق أن "سجّل الدخول لإتمام الطلب" ظاهر وتحقق أن "تم استلام طلبك" غير ظاهر',
    },
    {
      id: 'S17',
      en: 'Log in, add one item, open the cart, click "Checkout", check that "Order placed" is visible and check that "Your cart is empty" is visible',
      ar: 'سجل الدخول، أضف منتج واحد، افتح السلة، اضغط "إتمام الطلب"، تحقق أن "تم استلام طلبك" ظاهر وتحقق أن "سلتك فارغة" ظاهر',
    },
    { id: 'S18', en: 'Open the cart and check that "Your cart is empty" is visible', ar: 'افتح السلة وتحقق أن "سلتك فارغة" ظاهر' },
    { id: 'S19', en: 'Log in, click "Log out" and check that "Account" is visible', ar: 'سجل الدخول، اضغط "تسجيل الخروج" وتحقق أن "حسابي" ظاهر' },
    { id: 'S20', en: 'Add three items, open the cart and check the total is 225 SAR', ar: 'أضف ثلاث منتجات، افتح السلة وتحقق أن الإجمالي 225 ريال' },
  ],
};

export const CLINIC_BENCHMARK: BenchmarkApp = {
  appId: 'mawid',
  bugs: [
    bug('B1', true, 'A visitor who is not signed in can book'),
    bug('B2', false, 'The same doctor can be booked twice'),
    bug('B3', true, 'Only the first appointment is counted in the fees'),
    bug('B4', true, 'The insurance cover is added to the amount due'),
    bug('B5', true, 'An expired insurance is accepted'),
    bug('B6', false, 'An unknown insurance shows the internal code ERR_INS_404'),
    bug('B7', false, 'Cancel removes the first appointment, not the chosen one'),
    bug('B8', false, 'Cancelled appointments are still counted'),
    bug('B9', false, 'Appointments stay listed after paying'),
    bug('B10', false, 'Sign out leaves the patient signed in'),
    bug('B11', true, 'Any PIN is accepted'),
    bug('B12', true, 'An empty PIN is accepted'),
    bug('B13', true, 'The insurance covers 2% instead of 20%'),
    bug('B14', false, 'Nothing confirms a booking'),
    bug('B15', true, 'The next doctor in the list is booked instead of the chosen one'),
    bug('B16', false, 'A mobile number typed with spaces is refused'),
    bug('B17', false, 'An empty appointment list shows no message'),
    bug('B18', false, 'An insurance number typed in small letters is refused'),
    bug('B19', true, 'The amount due ignores the insurance cover'),
    bug('B20', false, 'Sending the empty sign-in form does nothing'),
  ],
  harmless: [
    { id: 'H1', what: '"Apply insurance" is renamed "Apply"' },
    { id: 'H2', what: '"Confirm and pay" is renamed "Confirm and pay now"' },
    { id: 'H3', what: 'The sign-in button is renamed "Enter"' },
    { id: 'H4', what: 'Doctors are listed in reverse order inside an extra box' },
    { id: 'H5', what: '"Insurance number" is renamed "Insurance card number"' },
  ],
  behaviours: [
    { id: 'C1', en: 'Sign in and check that "Welcome, Sara" is visible', ar: 'سجل الدخول وتحقق أن "أهلاً بك، سارة" ظاهر' },
    {
      id: 'C2',
      en: 'Open the sign in page, type "0500000000" in "Mobile number", type "9999" in "PIN", click "Sign in", check that "Wrong mobile number or PIN" is visible and check that "Welcome, Sara" is not visible',
      ar: 'افتح صفحة تسجيل الدخول، اكتب "0500000000" في "رقم الجوال"، اكتب "9999" في "الرمز السري"، اضغط "دخول"، تحقق أن "رقم الجوال أو الرمز غير صحيح" ظاهر وتحقق أن "أهلاً بك، سارة" غير ظاهر',
    },
    {
      id: 'C3',
      en: 'Open the sign in page, type "0500000000" in "Mobile number", click "Sign in" and check that "Wrong mobile number or PIN" is visible',
      ar: 'افتح صفحة تسجيل الدخول، اكتب "0500000000" في "رقم الجوال"، اضغط "دخول" وتحقق أن "رقم الجوال أو الرمز غير صحيح" ظاهر',
    },
    { id: 'C4', en: 'Open the sign in page, click "Sign in" and check that "Wrong mobile number or PIN" is visible', ar: 'افتح صفحة تسجيل الدخول، اضغط "دخول" وتحقق أن "رقم الجوال أو الرمز غير صحيح" ظاهر' },
    {
      id: 'C5',
      en: 'Open the sign in page, type "0500 000 000" in "Mobile number", type "4321" in "PIN", click "Sign in" and check that "Welcome, Sara" is visible',
      ar: 'افتح صفحة تسجيل الدخول، اكتب "0500 000 000" في "رقم الجوال"، اكتب "4321" في "الرمز السري"، اضغط "دخول" وتحقق أن "أهلاً بك، سارة" ظاهر',
    },
    {
      id: 'C6',
      en: 'Click "Book: Dr. Salem", check that "Sign in to book an appointment" is visible and check that "Appointment booked" is not visible',
      ar: 'اضغط "احجز: د. سالم"، تحقق أن "سجّل الدخول لحجز موعد" ظاهر وتحقق أن "تم حجز الموعد" غير ظاهر',
    },
    { id: 'C7', en: 'Sign in, click "Book: Dr. Salem" and check that "Appointment booked" is visible', ar: 'سجل الدخول، اضغط "احجز: د. سالم" وتحقق أن "تم حجز الموعد" ظاهر' },
    {
      id: 'C8',
      en: 'Sign in, click "Book: Dr. Salem", click "Book: Dr. Salem" and check that "You already booked this doctor" is visible',
      ar: 'سجل الدخول، اضغط "احجز: د. سالم"، اضغط "احجز: د. سالم" وتحقق أن "عندك موعد مع هذا الطبيب" ظاهر',
    },
    {
      id: 'C9',
      en: 'Sign in, book two appointments, open my appointments, check the fees is 350 SAR and check the amount due is 350 SAR',
      ar: 'سجل الدخول، احجز موعدين، افتح مواعيدي، تحقق أن مجموع الرسوم 350 ريال وتحقق أن المبلغ المطلوب 350 ريال',
    },
    {
      id: 'C10',
      en: 'Sign in, book two appointments, open my appointments, click "Cancel: Dr. Huda", check the appointments is 1 and check the fees is 150 SAR',
      ar: 'سجل الدخول، احجز موعدين، افتح مواعيدي، اضغط "إلغاء: د. هدى"، تحقق أن عدد المواعيد 1 وتحقق أن مجموع الرسوم 150 ريال',
    },
    {
      id: 'C11',
      en: 'Sign in, book two appointments, open my appointments, type "INS2024" in "Insurance number", click "Apply insurance", check the insurance cover is 70 SAR and check the amount due is 280 SAR',
      ar: 'سجل الدخول، احجز موعدين، افتح مواعيدي، اكتب "INS2024" في "رقم التأمين"، اضغط "تطبيق التأمين"، تحقق أن تغطية التأمين 70 ريال وتحقق أن المبلغ المطلوب 280 ريال',
    },
    { id: 'C12', en: 'Sign in, book one appointment, use an expired insurance and check that "This insurance has expired" is visible', ar: 'سجل الدخول، احجز موعد واحد، استخدم تأمين منتهي وتحقق أن "انتهت صلاحية هذا التأمين" ظاهر' },
    {
      id: 'C13',
      en: 'Sign in, book one appointment, open my appointments, type "NOPE" in "Insurance number", click "Apply insurance" and check that "Insurance not found" is visible',
      ar: 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اكتب "NOPE" في "رقم التأمين"، اضغط "تطبيق التأمين" وتحقق أن "التأمين غير موجود" ظاهر',
    },
    {
      id: 'C14',
      en: 'Sign in, book one appointment, open my appointments, type "ins2024" in "Insurance number", click "Apply insurance" and check that "Insurance applied: 20% covered" is visible',
      ar: 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اكتب "ins2024" في "رقم التأمين"، اضغط "تطبيق التأمين" وتحقق أن "تم تطبيق التأمين: تغطية 20%" ظاهر',
    },
    {
      id: 'C15',
      en: 'Sign in, book one appointment, open my appointments, click "Confirm and pay", check that "Payment received" is visible and check that "No appointments yet" is visible',
      ar: 'سجل الدخول، احجز موعد واحد، افتح مواعيدي، اضغط "تأكيد ودفع"، تحقق أن "تم استلام الدفع" ظاهر وتحقق أن "ما عندك مواعيد" ظاهر',
    },
    { id: 'C16', en: 'Open my appointments and check that "No appointments yet" is visible', ar: 'افتح مواعيدي وتحقق أن "ما عندك مواعيد" ظاهر' },
    { id: 'C17', en: 'Sign in, click "Sign out" and check that "My account" is visible', ar: 'سجل الدخول، اضغط "تسجيل الخروج" وتحقق أن "حسابي" ظاهر' },
    { id: 'C18', en: 'Sign in, click "Book: Dr. Lina", open my appointments and check the fees is 100 SAR', ar: 'سجل الدخول، اضغط "احجز: د. لينا"، افتح مواعيدي وتحقق أن مجموع الرسوم 100 ريال' },
    { id: 'C19', en: 'Sign in, book three appointments, open my appointments and check the amount due is 600 SAR', ar: 'سجل الدخول، احجز ثلاث مواعيد، افتح مواعيدي وتحقق أن المبلغ المطلوب 600 ريال' },
    { id: 'C20', en: 'Sign in, book one appointment, open my appointments and check the appointments is 1', ar: 'سجل الدخول، احجز موعد واحد، افتح مواعيدي وتحقق أن عدد المواعيد 1' },
  ],
};

export const VISIBLE_BENCHMARK: BenchmarkApp[] = [SHOP_BENCHMARK, CLINIC_BENCHMARK];
