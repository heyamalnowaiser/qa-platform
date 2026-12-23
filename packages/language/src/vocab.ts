import { alternatives, hasArabic, key, normalize } from './text';

/**
 * The engine's general vocabulary: everyday words for common actions and
 * common things in apps, in Saudi Arabic, standard Arabic and casual English.
 * Nothing here belongs to one app. App words come from the app profile, the
 * app map and the project glossary.
 */

/** Words that mean the same thing. A match through a concept is shown to the user as a synonym match. */
const CONCEPT_PHRASES: Record<string, string[]> = {
  LOGIN: ['log in', 'login', 'log on', 'logon', 'sign in', 'signin', 'sign-in', 'log-in', 'تسجيل الدخول', 'تسجيل دخول', 'سجل دخول', 'سجل الدخول', 'سجلي دخول', 'سجلي الدخول', 'اسجل دخول', 'نسجل دخول', 'تسجل دخول', 'سجل دخولك', 'دخول', 'لوق ان', 'لوقن'],
  LOGOUT: ['log out', 'logout', 'sign out', 'signout', 'تسجيل الخروج', 'تسجيل خروج', 'سجل خروج', 'سجل الخروج', 'خروج', 'اطلع من الحساب'],
  SIGNUP: ['sign up', 'signup', 'register', 'create account', 'create an account', 'تسجيل جديد', 'انشاء حساب', 'حساب جديد', 'سجل حساب'],
  PASSWORD: ['password', 'pass', 'passcode', 'pwd', 'pass word', 'كلمة المرور', 'كلمة مرور', 'كلمة السر', 'كلمة سر', 'الرقم السري', 'رقم سري', 'باسورد', 'باسوورد', 'الباسورد', 'الباسوورد', 'الباس', 'رمز الدخول'],
  EMAIL: ['email', 'e-mail', 'mail', 'email address', 'e-mail address', 'البريد الالكتروني', 'بريد الكتروني', 'البريد', 'بريد', 'الايميل', 'ايميل', 'ايميلي', 'الايميل حقي'],
  USERNAME: ['username', 'user name', 'user', 'اسم المستخدم', 'اليوزر', 'يوزر'],
  ACCOUNT: ['account', 'my account', 'profile', 'الحساب', 'حساب', 'حسابي', 'الملف الشخصي'],
  CART: ['cart', 'basket', 'bag', 'shopping cart', 'shopping basket', 'shopping bag', 'السلة', 'سلة', 'سلتي', 'سلة المشتريات', 'سلة التسوق', 'العربة', 'عربة التسوق', 'الكارت'],
  PRODUCT: ['product', 'item', 'thing', 'منتج', 'غرض', 'صنف', 'سلعة', 'قطعة', 'عنصر'],
  PRODUCTS_PAGE: ['products', 'product list', 'catalog', 'catalogue', 'المنتجات', 'قائمة المنتجات'],
  TOTAL: ['total', 'grand total', 'total amount', 'total price', 'order total', 'sum', 'final price', 'final total', 'الاجمالي', 'اجمالي', 'المجموع', 'مجموع', 'المجموع الكلي', 'الاجمالي الكلي', 'المبلغ الاجمالي', 'المبلغ الكلي', 'المبلغ النهائي', 'السعر النهائي', 'التوتال', 'الحساب النهائي'],
  SUBTOTAL: ['subtotal', 'sub total', 'sub-total', 'المجموع الفرعي', 'الاجمالي الفرعي', 'المجموع قبل الخصم'],
  DISCOUNT: ['discount', 'الخصم', 'خصم', 'التخفيض', 'تخفيض'],
  COUPON: ['coupon', 'coupon code', 'promo', 'promo code', 'voucher', 'voucher code', 'discount code', 'كوبون', 'الكوبون', 'كود الخصم', 'كود خصم', 'رمز الخصم', 'رمز خصم', 'كود الكوبون', 'قسيمة', 'القسيمة', 'كود'],
  PRICE: ['price', 'cost', 'السعر', 'سعر', 'الثمن', 'التكلفة'],
  QUANTITY: ['quantity', 'qty', 'amount', 'الكمية', 'كمية', 'العدد', 'عدد'],
  ADD: ['add', 'put', 'throw', 'اضف', 'اضيف', 'ضيف', 'زود', 'ضف', 'اضافة', 'حط'],
  REMOVE: ['remove', 'delete', 'take out', 'drop', 'clear', 'احذف', 'حذف', 'شيل', 'امسح', 'مسح', 'ازل', 'ازالة', 'شل', 'فضي'],
  APPLY: ['apply', 'use', 'redeem', 'طبق', 'تطبيق', 'استخدم', 'فعل', 'استعمل'],
  SEARCH: ['search', 'find', 'look for', 'look up', 'ابحث', 'بحث', 'دور', 'البحث'],
  SAVE: ['save', 'احفظ', 'حفظ', 'خزن'],
  CANCEL: ['cancel', 'الغ', 'الغي', 'الغاء', 'كنسل'],
  SEND: ['send', 'submit', 'ارسل', 'ارسال', 'ابعث', 'دز'],
  BOOK: ['book', 'reserve', 'schedule', 'احجز', 'حجز'],
  CHECKOUT: ['checkout', 'check out', 'pay', 'place order', 'place the order', 'complete order', 'complete the order', 'buy', 'order', 'اتمام الطلب', 'اتم الطلب', 'اكمل الطلب', 'كمل الطلب', 'ادفع', 'الدفع', 'اطلب', 'اشتر', 'اشتري', 'خلص الطلب'],
  HOME: ['home', 'home page', 'homepage', 'main page', 'start page', 'الرئيسية', 'الصفحة الرئيسية', 'الهوم', 'البداية'],
  SHOP: ['shop', 'store', 'المتجر', 'متجر', 'الدكان'],
  PHONE: ['phone', 'phone number', 'mobile', 'mobile number', 'الجوال', 'رقم الجوال', 'جوال', 'الهاتف', 'رقم الهاتف', 'الموبايل'],
  NAME: ['name', 'full name', 'الاسم', 'اسم', 'الاسم الكامل'],
  DATE: ['date', 'day', 'التاريخ', 'تاريخ', 'اليوم', 'الموعد'],
  EXPIRED: ['expired', 'out of date', 'outdated', 'old', 'منتهي', 'منتهي الصلاحية', 'منتهية الصلاحية', 'منتهيه', 'انتهت صلاحيته', 'قديم', 'خلصت صلاحيته', 'منتهي صلاحيته'],
  SETTINGS: ['settings', 'preferences', 'options', 'الاعدادات', 'اعدادات', 'الضبط'],
};

/** Concepts that can start an action on their own ("add ...", "سجل دخول", "احذف ..."). */
export const ACTION_CONCEPTS = new Set(['LOGIN', 'LOGOUT', 'SIGNUP', 'ADD', 'REMOVE', 'APPLY', 'SEARCH', 'SAVE', 'CANCEL', 'SEND', 'BOOK', 'CHECKOUT']);

export type VerbClass = 'NAV' | 'CLICK' | 'FILL' | 'ENTER' | 'CHECK' | 'SEE' | 'TEST';

const VERB_PHRASES: Record<VerbClass, string[]> = {
  NAV: ['open', 'open up', 'go', 'go to', 'goto', 'go back to', 'visit', 'navigate', 'navigate to', 'head to', 'head over to', 'jump to', 'browse to', 'load', 'take me to', 'return to', 'switch to', 'bring up', 'افتح', 'روح', 'رح', 'اذهب', 'انتقل', 'توجه', 'ارجع', 'زور', 'خش', 'ودني', 'وديني', 'اعرض', 'طب'],
  CLICK: ['click', 'click on', 'press', 'press on', 'tap', 'tap on', 'hit', 'push', 'select', 'choose', 'pick', 'اضغط', 'انقر', 'دوس', 'اكبس', 'اختر', 'اختار', 'كلك', 'اكلك', 'حدد', 'المس', 'اضرب', 'دق'],
  FILL: ['type', 'type in', 'put', 'put in', 'enter', 'write', 'input', 'fill', 'fill in', 'fill out', 'key in', 'set', 'اكتب', 'املا', 'عبي', 'عب', 'سجل', 'ادرج', 'حط', 'خل'],
  ENTER: ['ادخل', 'دخل', 'ادخال'],
  CHECK: ['check', 'verify', 'make sure', 'confirm', 'ensure', 'expect', 'assert', 'validate', 'double check', 'be sure', 'should', 'i should', 'it should', 'we should', 'تحقق', 'تاكد', 'اتاكد', 'تثبت', 'شيك', 'راجع', 'لازم', 'المفروض', 'يفترض', 'اتحقق', 'تيقن'],
  SEE: ['see', 'look', 'watch', 'notice', 'tell me', 'show me', 'شوف', 'شف', 'اشوف', 'طالع', 'ناظر', 'لاحظ', 'عطني', 'قل لي', 'قلي', 'وريني', 'ورني'],
  TEST: ['test', 'try', 'try out', 'try to', 'examine', 'inspect', 'qa', 'جرب', 'اختبر', 'افحص', 'تست', 'جربلي', 'اختبرلي'],
};

/** Words that carry no instruction by themselves. */
const FILLER_WORDS = [
  'please', 'pls', 'plz', 'kindly', 'the', 'a', 'an', 'to', 'on', 'my', 'me', 'for', 'i', 'we', 'want', 'wanna', 'need', 'would', 'like', 'can', 'could', 'you', 'just', 'now', 'first', 'also', 'it', 'its', 'this', 'up', 'out', 'page', 'screen', 'button', 'btn', 'link', 'tab', 'field', 'box', 'input', 'textbox', 'option', 'menu', 'section', 'area', 'of', 'at', 'again', 'once', 'quickly', 'let', "let's", 'lets', 'us', 'ok', 'okay', 'hey', 'hi', 'so', 'well', 'next', 'finally', 'lastly', 'there', 'here', 'do', 'some', 'our', 'your', 'one', 'called', 'named', 'labelled', 'labeled', 'that', 'says', 'new', 'but', 'however', 'leave', 'keep', 'while', 'when',
  'لو', 'سمحت', 'سمحتي', 'ممكن', 'ابي', 'ابغي', 'ابغا', 'ابغاك', 'ابيك', 'ودي', 'خلنا', 'خلينا', 'خلني', 'لي', 'لنا', 'يا', 'كمان', 'برضو', 'برضه', 'اول', 'اولا', 'شي', 'علي', 'الي', 'صفحه', 'الصفحه', 'شاشه', 'الشاشه', 'زر', 'الزر', 'زرار', 'ازرار', 'رابط', 'الرابط', 'حقل', 'الحقل', 'خانه', 'الخانه', 'مربع', 'هذا', 'هذي', 'هذه', 'ذا', 'بس', 'طيب', 'الحين', 'هالحين', 'بالله', 'تكفي', 'تكفين', 'فضلا', 'رجاء', 'حق', 'حقي', 'حقت', 'تبع', 'انا', 'اللي', 'الي', 'قسم', 'القسم', 'مره', 'ثانيه', 'بعد', 'اخر', 'اخيرا', 'بسرعه', 'عشان', 'علشان', 'نبي', 'نبغي', 'اريد', 'ارغب', 'قم', 'قومي', 'تبويب', 'خيار', 'قائمه', 'اسمه', 'اسمها', 'المسمي', 'جديد', 'جديده', 'ب', 'ل', 'عليه', 'عليها', 'فيه', 'فيها', 'اياه', 'لك', 'هل', 'لكن', 'اترك', 'اتركي', 'خل', 'خلي', 'وهو', 'وهي',
];

/** Small linking words used to find the shape of a sentence. */
export const WORDS = {
  and: new Set(['and', '&', 'plus', 'و', 'ايضا', 'وكمان', 'وبعد']),
  then: new Set(['then', 'afterwards', 'after', 'next', 'ثم', 'بعدين', 'بعدها', 'وبعدين', 'وبعدها', 'تالي', 'وثم', 'ومن', 'عقبها', 'وعقبها']),
  thenPhrases: [['after', 'that'], ['and', 'then'], ['once', 'done'], ['بعد', 'ذلك'], ['بعد', 'كذا'], ['بعد', 'ما'], ['ومن', 'ثم'], ['من', 'ثم']],
  into: new Set(['in', 'into', 'inside', 'within', 'as', 'في', 'داخل', 'بداخل', 'جوا']),
  withValue: new Set(['with', 'using', 'ب', 'بقيمه', 'بالقيمه']),
  towards: new Set(['to', 'into', 'on', 'onto', 'علي', 'الي', 'ل', 'لـ', 'في', 'عال', 'ع']),
  that: new Set(['that', 'if', 'whether', 'ان', 'انه', 'انها', 'اذا', 'لو', 'من', 'هل', 'انو']),
  not: new Set(['not', "isn't", 'isnt', "aren't", 'arent', 'no', "doesn't", 'doesnt', "don't", 'dont', 'never', "won't", 'wont', "didn't", 'didnt', 'cannot', "can't", 'cant', 'without', 'غير', 'مو', 'مهو', 'ماهو', 'ما', 'لا', 'ليس', 'ليست', 'مب', 'مش', 'عدم', 'بدون', 'مافي', 'مافيه', 'لم', 'لن', 'ماهي', 'مهي']),
  gone: new Set(['hidden', 'gone', 'missing', 'absent', 'disappear', 'disappears', 'disappeared', 'vanish', 'vanishes', 'vanished', 'removed', 'مخفي', 'مخفيه', 'اختفي', 'يختفي', 'تختفي', 'اختفت', 'راح', 'راحت', 'يروح', 'تروح', 'مختفي', 'مختفيه', 'انحذف', 'انحذفت']),
  shown: new Set(['visible', 'shown', 'displayed', 'present', 'there', 'appear', 'appears', 'appeared', 'show', 'shows', 'showing', 'exist', 'exists', 'see', 'seen', 'display', 'displays', 'pops', 'pop', 'comes', 'written', 'listed', 'available', 'ظاهر', 'ظاهره', 'يظهر', 'تظهر', 'ظهر', 'ظهرت', 'ظهور', 'موجود', 'موجوده', 'وجود', 'معروض', 'معروضه', 'يطلع', 'تطلع', 'طلع', 'طلعت', 'طالع', 'طالعه', 'اشوف', 'نشوف', 'يبان', 'تبان', 'باين', 'باينه', 'مكتوب', 'مكتوبه', 'يجي', 'تجي', 'يوجد', 'توجد', 'معروف', 'تنعرض', 'ينعرض', 'انعرض', 'انعرضت', 'تشوف', 'يشوف', 'بين', 'تبين', 'يبين']),
  /** Words that only say "this is a piece of text". */
  textNoun: new Set(['text', 'message', 'msg', 'word', 'words', 'phrase', 'label', 'title', 'heading', 'notice', 'alert', 'banner', 'toast', 'نص', 'النص', 'رساله', 'الرساله', 'كلمه', 'الكلمه', 'عباره', 'العباره', 'عنوان', 'العنوان', 'تنبيه', 'التنبيه', 'جمله', 'الجمله', 'اشعار', 'الاشعار']),
  equals: new Set(['is', 'are', 'be', 'equals', 'equal', '=', 'shows', 'says', 'reads', 'becomes', 'became', 'was', 'comes', 'exactly', 'still', 'stays', 'remains', 'يساوي', 'تساوي', 'يكون', 'تكون', 'هو', 'هي', 'صار', 'صارت', 'يصير', 'تصير', 'بالضبط', 'يطلع', 'طلع', 'كان', 'باقي', 'يبقي', 'لسا', 'زي', 'نفسه']),
  /** A check that asks for a judgement a rule cannot make. */
  judgement: new Set(['clear', 'unclear', 'correct', 'incorrect', 'right', 'good', 'fine', 'proper', 'properly', 'correctly', 'understandable', 'friendly', 'nice', 'helpful', 'sensible', 'reasonable', 'ok', 'okay', 'works', 'working', 'work', 'fast', 'slow', 'pretty', 'ugly', 'confusing', 'accurate', 'meaningful', 'professional', 'appropriate', 'well', 'smooth', 'smoothly', 'broken', 'واضح', 'واضحه', 'صحيح', 'صحيحه', 'صح', 'مضبوط', 'مضبوطه', 'زين', 'زينه', 'تمام', 'مفهوم', 'مفهومه', 'منطقي', 'منطقيه', 'سليم', 'سليمه', 'يشتغل', 'تشتغل', 'شغال', 'شغاله', 'كويس', 'كويسه', 'حلو', 'حلوه', 'مناسب', 'مناسبه', 'مرتب', 'مرتبه', 'سريع', 'سريعه', 'بطيء', 'مفيد', 'مفيده', 'دقيق', 'دقيقه', 'مقبول', 'مقبوله', 'خربان', 'خربانه', 'يضبط', 'تضبط', 'ضابط', 'ضابطه', 'مزبوط']),
  /** "see what happens": the user wants to look, not to assert. */
  outcome: new Set(['happens', 'happen', 'happened', 'result', 'outcome', 'results', 'يصير', 'تصير', 'صار', 'يحصل', 'حصل', 'يحدث', 'النتيجه', 'نتيجه', 'بيصير', 'راح يصير', 'يسوي', 'تسوي', 'بيطلع']),
  what: new Set(['what', 'whatever', 'how', 'وش', 'ايش', 'ماذا', 'شنو', 'ويش', 'اش', 'كيف', 'شلون']),
  wrong: new Set(['wrong', 'incorrect', 'invalid', 'bad', 'false', 'fake', 'mistaken', 'غلط', 'خطا', 'خاطي', 'خاطيه', 'مغلوط', 'مغلوطه', 'غلطان', 'خربان', 'غلطه', 'مزيف', 'مزيفه', 'وهمي', 'وهميه']),
  empty: new Set(['empty', 'blank', 'no', 'without', 'missing', 'فاضي', 'فاضيه', 'فارغ', 'فارغه', 'بدون', 'بلا', 'خالي', 'خاليه', 'غير']),
  whole: new Set(['everything', 'all', 'app', 'application', 'site', 'website', 'whole', 'entire', 'كل', 'كلش', 'كله', 'الموقع', 'موقع', 'التطبيق', 'تطبيق', 'الكل', 'كامل', 'النظام']),
};

interface Trie {
  ids: Map<string, string>;
  max: number;
}

function buildTrie(groups: Record<string, string[]>): Trie {
  const ids = new Map<string, string>();
  let max = 1;
  for (const [id, phrases] of Object.entries(groups)) {
    for (const phrase of phrases) {
      const keys = normalize(phrase).split(' ').map(key);
      max = Math.max(max, keys.length);
      const joined = keys.join(' ');
      if (!ids.has(joined)) ids.set(joined, id);
    }
  }
  return { ids, max };
}

const CONCEPTS = buildTrie(CONCEPT_PHRASES);
const VERBS = buildTrie(VERB_PHRASES);
const FILLERS = new Set(FILLER_WORDS.map((word) => key(normalize(word))));

/** Every single word the general vocabulary knows, used to choose how to read an attached letter. */
export const KNOWN_WORDS: ReadonlySet<string> = new Set([...CONCEPTS.ids.keys(), ...VERBS.ids.keys()].flatMap((phrase) => phrase.split(' ')).concat([...FILLERS]));

export function isFiller(wordKey: string): boolean {
  return FILLERS.has(wordKey);
}

/** True for a filler word even with a letter attached to it ("لصفحة" is "ل" + "صفحة"). */
export function isFillerWord(norm: string): boolean {
  return FILLERS.has(norm) || alternatives(norm).some((option) => FILLERS.has(option));
}

export interface Span {
  id: string;
  /** Number of tokens covered. */
  length: number;
}

function longest(trie: Trie, keys: string[], at: number): Span | null {
  for (let length = Math.min(trie.max, keys.length - at); length >= 1; length--) {
    const id = trie.ids.get(keys.slice(at, at + length).join(' '));
    if (id) return { id, length };
  }
  return null;
}

export function conceptAt(keys: string[], at: number): Span | null {
  return longest(CONCEPTS, keys, at);
}

const AR_VERB_SUFFIX = ['ي', 'وا', 'ه', 'ها', 'هم', 'لي', 'ين', 'ون', 'ن', 'لنا', 'هن'];
const AR_PRESENT = ['ا', 'ت', 'ي', 'ن', 'ب'];

/** Forms a verb may take: feminine, plural, first person, with a pronoun ("اضغطي", "نضغط", "اضغطه"). */
function verbForms(word: string): string[] {
  if (!hasArabic(word)) {
    const out = [word];
    if (word.endsWith('ing') && word.length > 5) out.push(word.slice(0, -3), `${word.slice(0, -3)}e`);
    if (word.endsWith('ed') && word.length > 4) out.push(word.slice(0, -2), word.slice(0, -1));
    if (word.endsWith('s') && word.length > 3) out.push(word.slice(0, -1));
    if (word.endsWith('es') && word.length > 4) out.push(word.slice(0, -2));
    return out;
  }
  const out = new Set([word]);
  const bases = [word];
  for (const suffix of AR_VERB_SUFFIX) if (word.endsWith(suffix) && word.length - suffix.length >= 2) bases.push(word.slice(0, -suffix.length));
  for (const base of bases) {
    out.add(base);
    for (const prefix of AR_PRESENT) {
      if (base.startsWith(prefix) && base.length - prefix.length >= 2) {
        out.add(base.slice(prefix.length));
        out.add(`ا${base.slice(prefix.length)}`);
      }
    }
  }
  return [...out];
}

/** The verb class that starts at this position, if any. `norms` are normalised words, not stems. */
export function verbAt(norms: string[], at: number): { cls: VerbClass; length: number } | null {
  for (let length = Math.min(VERBS.max, norms.length - at); length >= 1; length--) {
    const rest = norms.slice(at + 1, at + length).map(key);
    for (const form of verbForms(norms[at] ?? '')) {
      const id = VERBS.ids.get([key(form), ...rest].join(' ')) ?? VERBS.ids.get([form, ...rest].join(' '));
      if (id) return { cls: id as VerbClass, length };
    }
  }
  return null;
}
