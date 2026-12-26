/**
 * Do two names mean the same control? Used when the exact name is gone: by the finder for a name that
 * only gained a count or a filler word, and by healing for a real rename. The answer is about the names
 * alone; healing adds where the control stands. When in doubt the answer is "different": a missed repair
 * costs a question, a wrong one presses the wrong button.
 *
 * Known limit: only the actions and things listed here are known by meaning. A rename to a word that is
 * not here is not repaired; the candidates are shown instead.
 */

/**
 *  same       the same action on the same thing, in other words
 *  near       the same action, with the thing named or left out ("Apply", "Apply coupon"): needs the place to confirm it
 *  generic    a word any form uses for sending it ("Continue"): needs the place and what the screen is for
 *  different  anything else
 */
export type Relation = 'same' | 'near' | 'generic' | 'different';

const MARKS = /[\u064B-\u0652\u0640]/g;
const WESTERN = (text: string): string => text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => String((digit.codePointAt(0) ?? 0) & 0xf));

/** A name as plain words: one spelling for the Arabic letters people mix up, no "the", no marks, western digits. */
export function words(name: string): string[] {
  return WESTERN(name)
    .toLowerCase()
    .replace(MARKS, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .split(/[^\p{L}\p{N}]+/u)
    .map((word) => (word.length > 4 && word.startsWith('لل') ? word.slice(2) : word.length > 3 && word.startsWith('ال') && word !== 'الغاء' && word !== 'الغي' ? word.slice(2) : word))
    .filter((word) => word.length > 0);
}

const ACTIONS: Record<string, string> = {
  login: 'log in, login, log on, sign in, signin, دخول, تسجيل الدخول, تسجيل دخول, سجل الدخول, سجل دخول, سجلي الدخول, الدخول الى حسابك',
  logout: 'log out, logout, log off, sign out, signout, خروج, تسجيل الخروج, تسجيل خروج, سجل الخروج, سجلي الخروج',
  register: 'register, sign up, signup, create account, create an account, open account, انشاء حساب, انشئ حساب, انشاء حساب جديد, فتح حساب, تسجيل جديد, تسجيل حساب جديد',
  apply: 'apply, redeem, use, تطبيق, طبق, طبقي, استخدام, استخدم, استخدمي',
  checkout: 'checkout, check out, proceed to checkout, اتمام الطلب, اتمام الشراء, اكمال الطلب, اكمل الطلب, اكمال الشراء',
  order: 'place order, order now, complete order, submit order, confirm order, تاكيد الطلب, اطلب الان, ارسال الطلب',
  pay: 'pay, make payment, دفع, ادفع, ادفعي, سداد, سدد',
  remove: 'remove, delete, حذف, احذف, احذفي, ازاله, ازل, ازيلي, امسح, مسح',
  clear: 'clear, empty, تفريغ, افرغ',
  cancel: 'cancel, الغاء, الغ, الغي',
  save: 'save, حفظ, احفظ, احفظي',
  send: 'send, submit, ارسال, ارسل, ارسلي',
  search: 'search, find, look up, بحث, ابحث, ابحثي',
  filter: 'filter, filters, تصفيه, فلتره, فلتر',
  next: 'next, continue, proceed, التالي, متابعه, تابع, تابعي, استمرار, استمر',
  back: 'back, go back, previous, رجوع, ارجع, عوده, السابق',
  close: 'close, dismiss, اغلاق, اغلق, اغلقي',
  add: 'add, اضافه, اضف, اضيفي, ضف, ضيف',
  book: 'book, reserve, حجز, احجز, احجزي',
  confirm: 'confirm, تاكيد, اكد, اكدي',
  edit: 'edit, modify, change, تعديل, عدل, عدلي, تغيير, غير, غيري',
  update: 'update, تحديث, حدث, حدثي',
  view: 'view, show, open, see, go to, عرض, اعرض, فتح, افتح, اذهب الى, الانتقال الى, شاهد',
  hide: 'hide, اخفاء, اخف',
  download: 'download, تنزيل, تحميل, نزل, حمل',
  upload: 'upload, attach, رفع, ارفق, ارفاق',
  print: 'print, طباعه, اطبع',
  share: 'share, مشاركه, شارك',
  copy: 'copy, نسخ, انسخ',
  subscribe: 'subscribe, اشتراك, اشترك, اشتركي',
  unsubscribe: 'unsubscribe, الغاء الاشتراك',
  follow: 'follow, متابعه الحساب',
  accept: 'accept, agree, allow, approve, قبول, اقبل, موافقه, اوافق, سماح',
  reject: 'reject, decline, deny, refuse, رفض, ارفض',
  yes: 'yes, نعم',
  no: 'no, لا',
  enable: 'enable, turn on, activate, تفعيل, فعل',
  disable: 'disable, turn off, deactivate, تعطيل, عطل',
  reset: 'reset, اعاده تعيين, اعاده ضبط',
  restore: 'restore, undo, استعاده, تراجع',
  choose: 'choose, select, pick, اختيار, اختر, اختاري',
  compare: 'compare, مقارنه, قارن',
  reply: 'reply, respond, رد, الرد',
  buy: 'buy, purchase, شراء, اشتر, اشتري',
  block: 'block, ban, حظر',
  report: 'report, ابلاغ, بلغ, تبليغ',
  start: 'start, begin, ابدا, ابدئي, بدء',
  stop: 'stop, end, ايقاف, اوقف, انهاء',
  create: 'create, new, انشاء, انشئ, جديد, جديده',
  enter: 'enter, go, ok, done, ادخل, ادخلي, تم, موافق, حسنا, انطلق, تسجيل, سجل',
};
/** Words any form may use for the button that sends it. */
const GENERIC = new Set(['next', 'send', 'enter']);
/** Actions a form is sent with. After typing into a form, only that form's own button can be one of these. */
export const FORM_ACTIONS: ReadonlySet<string> = new Set(['login', 'register', 'apply', 'checkout', 'order', 'pay', 'save', 'send', 'search', 'next', 'book', 'confirm', 'update', 'subscribe', 'enter', 'add', 'create']);
/** What cannot be taken back is never pressed on a hint: no repair to or from these unless the names say exactly the same. */
const HEAVY = new Set(['remove', 'clear', 'cancel', 'order', 'pay', 'buy', 'unsubscribe', 'disable', 'block', 'reset', 'reject', 'report']);

const THINGS: Record<string, string> = {
  cart: 'cart, basket, bag, shopping cart, shopping basket, shopping bag, سله, سله المشتريات, سله التسوق, عربه, عربه التسوق, حقيبه التسوق',
  coupon: 'coupon, discount, promo, promotion, voucher, promo code, coupon code, discount code, discount coupon, voucher code, promotion code, discount coupon code, كوبون, قسيمه, خصم, كود الخصم, رمز الخصم, كوبون الخصم, كود كوبون الخصم, قسيمه الخصم, رمز القسيمه, كود القسيمه, رمز ترويجي, الرمز الترويجي, رمز الكوبون, كود الكوبون',
  email: 'email, e mail, mail, email address, e mail address, بريد, ايميل, البريد الالكتروني, عنوان البريد الالكتروني, عنوان البريد',
  password: 'password, passphrase, passcode, كلمه المرور, كلمه السر, كلمه سر, كلمه مرور, الرقم السري, الباسورد, باسورد',
  phone: 'phone, mobile, telephone, cell, cell phone, mobile phone, phone number, mobile number, telephone number, mobile phone number, هاتف, جوال, موبايل, رقم الهاتف, رقم الجوال, رقم الموبايل, الهاتف المحمول, رقم الهاتف المحمول',
  username: 'username, user name, user id, login name, اسم المستخدم, اسم الدخول',
  fullname: 'name, full name, your name, اسم, الاسم الكامل, الاسم بالكامل',
  note: 'note, notes, comment, comments, remark, remarks, ملاحظه, ملاحظات, تعليق, تعليقات',
  quantity: 'quantity, qty, amount of items, كميه, العدد',
  postcode: 'postcode, post code, postal code, zip, zip code, رمز بريدي, الرمز البريدي',
  city: 'city, town, مدينه',
  address: 'address, عنوان',
  product: 'product, item, منتج, سلعه, صنف',
  change: 'changes, edits, تغييرات, تعديلات',
  account: 'account, my account, profile, حساب, حسابي, ملفي, الملف الشخصي',
  home: 'home, home page, homepage, main page, الرئيسيه, الصفحه الرئيسيه',
  settings: 'settings, preferences, options, اعدادات, تفضيلات, خيارات',
  help: 'help, support, مساعده, دعم',
};
/** Words that add nothing to what a control does. "All" is not one of them. */
const FILLERS = new Set(words('now please your my the a an to me us our and here just for of in on الان فضلا فضلك من الى في على هنا يا و'));
/** Words that turn a field into another field. */
const QUALIFIERS = new Set(words('new current old previous confirm confirmation repeat retype again verify verification first last middle second family billing shipping delivery work home emergency from start end min max minimum maximum primary secondary alternative other guest gift security extension جديد جديده حالي حاليه قديم قديمه سابق سابقه تاكيد اعاده تحقق اول اولى اخير اخيره عائله ثاني ثانيه فاتوره فواتير فوتره شحن توصيل تسليم عمل منزل طوارئ بدايه نهايه ادنى اعلى اساسي بديل ضيف هديه امان'));
/** Words that only say what a number is written on: "Membership number", "Membership card number". */
const CARRIERS = new Set(words('card number no id code reference بطاقه رقم معرف كود رمز مرجع'));

interface Phrase {
  of: string;
  words: string[];
}
const phrasesOf = (table: Record<string, string>): Phrase[] =>
  Object.entries(table)
    .flatMap(([of, list]) => list.split(',').map((phrase) => ({ of, words: words(phrase) })))
    .sort((a, b) => b.words.length - a.words.length);
const ACTION_PHRASES = phrasesOf(ACTIONS);
const THING_PHRASES = phrasesOf(THINGS);
const KNOWN = new Set([...ACTION_PHRASES, ...THING_PHRASES].filter((phrase) => phrase.words.length === 1).map((phrase) => phrase.words[0] ?? ''));

const singular = (word: string): string => (/^[a-z]{4,}s$/.test(word) && !word.endsWith('ss') ? word.slice(0, -1) : word);

/** Takes the longest known phrases out of a row of words. Things may stand in the plural; an action may not ("changes" is a thing). */
function take(row: string[], phrases: Phrase[], plural = false): { found: string[]; rest: string[] } {
  const left: Array<string | null> = [...row];
  const found: string[] = [];
  for (const phrase of phrases) {
    for (let i = 0; i + phrase.words.length <= left.length; i++) {
      if (!phrase.words.every((word, j) => left[i + j] === word || (plural && left[i + j] !== null && singular(left[i + j] ?? '') === word))) continue;
      found.push(phrase.of);
      left.fill(null, i, i + phrase.words.length);
    }
  }
  return { found, rest: left.filter((word): word is string => word !== null) };
}

interface Meaning {
  actions: Set<string>;
  things: Set<string>;
  numbers: string[];
}

const splitAnd = (row: string[]): string[] => row.map((word) => (word.length > 3 && word.startsWith('و') && KNOWN.has(word.slice(1)) ? word.slice(1) : word));

function meaningOf(name: string): Meaning {
  const row = splitAnd(words(name));
  const numbers = row.filter((word) => /\d/.test(word));
  const actions = take(row.filter((word) => !/\d/.test(word)), ACTION_PHRASES);
  const things = take(actions.rest, THING_PHRASES, true);
  return { actions: new Set(actions.found), things: new Set([...things.found, ...things.rest.filter((word) => !FILLERS.has(word)).map(singular)]), numbers };
}

/** The actions a name speaks of, for reading a heading or a wanted name. */
export const actionsIn = (name: string): ReadonlySet<string> => meaningOf(name).actions;
/** Does the name speak of this thing or action? */
export const speaksOf = (name: string, concept: string): boolean => meaningOf(name).things.has(concept) || meaningOf(name).actions.has(concept);

const within = <T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean => [...a].every((item) => b.has(item));
const equal = <T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean => a.size === b.size && within(a, b);

export function sameControl(wanted: string, candidate: string): Relation {
  if (words(wanted).join(' ') === words(candidate).join(' ')) return 'same';
  const a = meaningOf(wanted);
  const b = meaningOf(candidate);
  if (a.numbers.join(' ') !== b.numbers.join(' ')) return 'different';
  const looking = (m: Meaning): boolean => within(m.actions, new Set(['view']));
  // "Cart" and "View cart" lead to the same place; "Orders" and "Delete orders" do not.
  if (looking(a) && looking(b)) return a.things.size > 0 && equal(a.things, b.things) ? 'same' : 'different';
  if (a.actions.size === 0 || b.actions.size === 0) return 'different';
  if (equal(a.actions, b.actions)) {
    if (equal(a.things, b.things)) return 'same';
    if ([...a.actions].some((action) => HEAVY.has(action))) return 'different';
    return within(a.things, b.things) || within(b.things, a.things) ? 'near' : 'different';
  }
  if (within(b.actions, GENERIC) && b.things.size === 0 && ![...a.actions].some((action) => HEAVY.has(action))) return 'generic';
  return 'different';
}

/** "From date" and "To date": the first word alone says which end of a range a field is. */
const RANGE: Record<string, 'from' | 'to'> = { from: 'from', to: 'to', من: 'from', الي: 'to' };
const rangeEnd = (name: string): 'from' | 'to' | undefined => {
  const [first, ...rest] = words(name);
  return first !== undefined && rest.length > 0 && Object.hasOwn(RANGE, first) ? RANGE[first] : undefined;
};

/** The same for the name of a field. A field that is typed into by mistake gives a false result, so only clear cases count. */
export function sameField(wanted: string, candidate: string): boolean {
  // A hint in brackets, a star or "(optional)" is not part of the name.
  const bare = (name: string): string => name.replace(/[([{（][^)\]}）]*[)\]}）]/g, ' ').replace(/\b(?:optional|required)\b|اختياري|مطلوب|إلزامي/giu, ' ');
  const read = (name: string): { known: Set<string>; numbers: string } => {
    const row = splitAnd(words(bare(name)));
    const plain = row.filter((word) => !/\d/.test(word));
    const { found, rest } = take(plain, THING_PHRASES, true);
    return { known: new Set([...found, ...rest.filter((word) => !FILLERS.has(word)).map(singular)]), numbers: row.filter((word) => /\d/.test(word)).join(' ') };
  };
  if (rangeEnd(wanted) !== rangeEnd(candidate)) return false;
  const a = read(wanted);
  const b = read(candidate);
  if (a.known.size === 0 || a.numbers !== b.numbers) return false;
  const marks = (known: Set<string>): Set<string> => new Set([...known].filter((word) => QUALIFIERS.has(word)));
  if (!equal(marks(a.known), marks(b.known))) return false;
  if (equal(a.known, b.known)) return true;
  // "Search" and "Search products" are the one search box of a screen.
  if (speaksOf(wanted, 'search') && speaksOf(candidate, 'search') && a.known.size === 1) return true;
  const [less, more] = a.known.size < b.known.size ? [a.known, b.known] : [b.known, a.known];
  const extra = [...more].filter((word) => !less.has(word));
  return within(less, more) && extra.every((word) => CARRIERS.has(word)) && [...less].some((word) => !CARRIERS.has(word)) && less.size >= 2;
}

/** For the finder: the wanted name with only a count, a price or a filler word added ("Cart (2)", "Checkout now"). */
export function onlyDecorated(wanted: string, candidate: string): boolean {
  const a = words(wanted);
  const left = words(candidate);
  for (const word of a) {
    const at = left.indexOf(word);
    if (at < 0) return false;
    left.splice(at, 1);
  }
  // A number that is part of the name is not a count: "Plan" is not "Plan 2" when it stands without brackets or a colon.
  const counted = !/\d/.test(WESTERN(candidate)) || /[([:\u00B7\u2022-]\s*\d|\d\s*[)\]]/.test(WESTERN(candidate));
  return a.length > 0 && counted && left.every((word) => /^\d+$/.test(word) || FILLERS.has(word));
}
