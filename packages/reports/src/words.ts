import type { Cause, Locale, Note, ReasonCode, Result } from '@qa/core';

/** The engine's own answers in words, as [English, Arabic]: one wording for the site, the reports, the command line and MCP. */
const RESULT: Record<Result, readonly [string, string]> = {
  passed: ['Passed', 'ناجح'],
  failed: ['Failed', 'فاشل'],
  inconclusive: ['Inconclusive', 'غير محسوم'],
  blocked: ['Blocked', 'متعطل'],
};
const CAUSE: Record<Cause, readonly [string, string]> = {
  'product-bug': ['Product bug', 'خطأ في المنتج'],
  'test-problem': ['Test problem', 'مشكلة في الاختبار'],
  'environment-problem': ['Environment problem', 'مشكلة في البيئة'],
  'test-data-problem': ['Test-data problem', 'مشكلة في بيانات الاختبار'],
};
const REASON: Record<ReasonCode, readonly [string, string]> = {
  'all-checks-held': ['Every check held, and each one cites recorded steps.', 'كل التحققات صحّت، وكل واحد منها يستند إلى خطوات مسجّلة.'],
  'check-failed': ['A check did not hold, both times it was looked at. The app did not show what the test expects.', 'تحقق ما صحّ في المرتين اللي تأكدت فيها. التطبيق ما عرض اللي يتوقعه الاختبار.'],
  'no-checks': ['The steps ran, but the test checks nothing, so there is no evidence to pass it on. Add a check.', 'الخطوات تنفذت، لكن الاختبار ما يتحقق من شيء، فما فيه دليل ينجّحه. أضيفي تحقق.'],
  'element-not-found': ['An element the test needs could not be found, so the test could not continue. The name may be wrong, or the element may really be missing.', 'عنصر يحتاجه الاختبار ما انوجد، فما قدر يكمل. يمكن الاسم غلط، ويمكن العنصر فعلاً ناقص.'],
  'driver-error': ['The page could not be driven (it did not load or stopped responding).', 'تعذّر التحكم بالصفحة (ما حمّلت أو توقفت عن الاستجابة).'],
  'needs-judgement': ['The steps ran. The result is yours to judge: I show what the app said and I do not call it right or wrong.', 'الخطوات تنفذت. الحكم لك: أعرض وش قال التطبيق وما أقول صح أو غلط.'],
  'check-unconfirmed': [
    'A check held, but the app showed no reaction at all to the click before it. So what I checked is the screen as it was before the click, and that proves nothing. This is not a pass and not a bug.',
    'تحقق صحّ، لكن التطبيق ما أظهر أي تغيّر بعد الضغطة اللي قبله. يعني اللي تحققت منه هو الشاشة مثل ما كانت قبل الضغطة، وهذا ما يثبت شيء. ما ينحسب نجاح ولا خطأ.',
  ],
  'page-in-doubt': [
    'A text was not there, but neither was the page: it came empty, as an error page, or as a sign-in page instead of the one that was opened. A text that is missing there proves nothing. This is not a pass.',
    'النص ما كان موجود، لكن الصفحة نفسها بعد ما كانت موجودة: طلعت فاضية، أو صفحة خطأ، أو صفحة تسجيل دخول بدل الصفحة المطلوبة. غياب نص عن صفحة مثل هذي ما يثبت شيء، فما ينحسب نجاح.',
  ],
  'app-not-in-front': ['The check held, but the app was no longer on the screen: it may have crashed or opened another app. A text that is missing there proves nothing. This is not a pass.', 'التحقق صحّ، لكن التطبيق ما عاد ظاهر على الشاشة: يمكن انهار أو فتح تطبيق ثاني. غياب النص هناك ما يثبت شيء. ما ينحسب نجاح.'],
  'attempts-disagree': ['It was tried twice and gave different results, so this is not reported as a bug.', 'جرّبته مرتين وأعطى نتيجتين مختلفتين، فما ينحسب خطأ.'],
  'repair-unproven': ['A check did not hold after a renamed element was replaced. Either the replacement is wrong or the app has a bug, so nothing is claimed yet: accept the new name and the test runs again with it.', 'فيه تحقق ما صحّ بعد استبدال عنصر تغيّر اسمه. إما البديل غلط أو التطبيق فيه خطأ، فما نحكم الحين: اقبلي الاسم الجديد والاختبار يشتغل مرة ثانية به.'],
  'step-unsupported': ['This test has a step that this platform cannot do, so the test stopped there. Nothing is claimed about the app.', 'في الاختبار خطوة ما تقدر عليها هذي المنصة، فالاختبار وقف عندها. ما نحكم على التطبيق بشيء.'],
  'needs-approval': [
    'I stopped before a step that would send or change data on this site. Nothing was sent. I only do such a step when you approve it here.',
    'وقفت قبل خطوة ترسل أو تغيّر بيانات في هذا الموقع. ما انرسل شيء. ما أسوي مثل هذي الخطوة إلا إذا وافقتي عليها هنا.',
  ],
  'bot-check': [
    'The site showed a check that is meant for a person ("I am not a robot"). I never try to get past one, so the test stopped here.',
    'الموقع عرض تحقق مخصص للإنسان ("أنا لست روبوت"). أنا ما أحاول أتجاوزه أبداً، فالاختبار وقف هنا.',
  ],
  'left-site': [
    'This step leads to another website, one you did not name. I only test the site of this project, so the test stopped here.',
    'هذي الخطوة تودّي لموقع ثاني ما سمّيتيه. أنا أختبر موقع هذا المشروع فقط، فالاختبار وقف هنا.',
  ],
  'dialog-dismissed': [
    'The page asked something in a window of the browser ("Are you sure?"). I always answer no, because yes may change something for real. So the rest of this test did not happen, and this is neither a bug nor a pass.',
    'الصفحة سألت سؤال في نافذة من المتصفح (مثل "متأكدة؟"). أنا دايم أجاوب لا، لأن نعم ممكن تغيّر شيء فعلاً. فباقي الاختبار ما صار، وهذا ما ينحسب خطأ ولا نجاح.',
  ],
};
const NOTE: Record<string, readonly [string, string]> = {
  opened: ['Opened {path}', 'انفتح {path}'],
  clicked: ['Clicked "{name}"', 'انضغط "{name}"'],
  filled: ['Typed "{value}" in "{name}"', 'انكتب "{value}" في "{name}"'],
  'filled-secret': ['Typed a hidden value in "{name}"', 'انكتبت قيمة مخفية في "{name}"'],
  'clickable-disabled': ['"{name}" is on the screen but switched off, so it could not be pressed', '"{name}" موجود في الشاشة لكنه معطّل، فما انضغط'],
  'clickable-covered': ['"{name}" is there but could not be pressed (something covers it, or it is off the screen)', '"{name}" موجود لكن ما انضغط (شيء يغطيه، أو هو خارج الشاشة)'],
  'name-ambiguous': ['More than one item is named "{name}", so none was touched', 'فيه أكثر من عنصر اسمه "{name}"، فما انضغط ولا واحد'],
  'item-not-found': ['Nothing on the screen is named "{name}"', 'ما فيه شيء في الشاشة اسمه "{name}"'],
  'long-pressed': ['Pressed and held "{name}"', 'انضغط مطوّل على "{name}"'],
  swiped: ['Swiped "{name}" ({direction})', 'انسحب "{name}" ({direction})'],
  scrolled: ['Scrolled as far as the screen goes', 'انزلت الشاشة لآخرها'],
  'app-not-in-front': ['The app was no longer on the screen, so this could not be confirmed', 'التطبيق ما عاد ظاهر على الشاشة، فما قدرت أتأكد من هذا'],
  'nothing-to-scroll': ['Everything is on the screen already, there was nothing to scroll', 'كل شيء ظاهر في الشاشة، ما فيه شيء يتمرّر'],
  'scroll-too-long': ['The end was not reached after {times} scrolls', 'ما وصلنا للآخر بعد {times} تمريرة'],
  'key-not-found': ['The keyboard on the screen has no key "{key}", so nothing was pressed', 'لوحة المفاتيح الظاهرة ما فيها زر "{key}"، فما انضغط شيء'],
  'key-pressed': ['Pressed the key "{key}"', 'انضغط زر "{key}"'],
  turned: ['The phone was turned ({to})', 'الجوال اندار ({to})'],
  'not-turned': ['The phone did not turn ({to})', 'الجوال ما اندار ({to})'],
  'was-in-background': ['The app was really in the background for {seconds} seconds, then in front again', 'التطبيق كان فعلاً في الخلفية {seconds} ثواني، وبعدها رجع قدّام'],
  'not-in-background': ['The app did not go to the background and back', 'التطبيق ما راح للخلفية ورجع'],
  'went-online': ['The phone is connected again', 'الجوال رجع متصل'],
  'went-offline': ['The phone has no network now', 'الجوال الحين بدون شبكة'],
  'network-not-switched': ['The network could not be switched ({to})', 'تعذّر تغيير الشبكة ({to})'],
  'keyboard-shown': ['The keyboard is shown', 'لوحة المفاتيح ظاهرة'],
  'keyboard-hidden': ['The keyboard is hidden', 'لوحة المفاتيح مخفية'],
  'order-right': ['"{first}" comes before "{second}": it is on the {side}', '"{first}" يجي قبل "{second}" في اتجاه القراءة ({side})'],
  'order-wrong': ['"{first}" does not come before "{second}": it is on the {side}', '"{first}" ما يجي قبل "{second}" في اتجاه القراءة ({side})'],
  'order-unclear': ['"{first}" and "{second}" are not both on the screen once and in one row, so their order says nothing', '"{first}" و"{second}" مو موجودين مرة وحدة وفي صف واحد، فترتيبهم ما يدل على شيء'],
  'step-unsupported': ['This platform ({platform}) cannot do this step ({kind}), so nothing was done', 'هذي المنصة ({platform}) ما تقدر تسوي هذي الخطوة ({kind})، فما انعمل شيء'],
  'field-not-editable': ['The field "{name}" could not be filled', 'الحقل "{name}" ما قدرت أعبّيه'],
  'needs-approval': ['Held: "{name}" would send or change data on this site, and you have not approved it', 'موقوف: "{name}" يرسل أو يغيّر بيانات في الموقع، وأنتِ ما وافقتي عليه'],
  'bot-check': ['Held: the site asks for a human check here, and I never get past one', 'موقوف: الموقع يطلب تحقق بشري هنا، وأنا ما أتجاوزه أبداً'],
  'left-site': ['Held: "{name}" leads to another website ({host})', 'موقوف: "{name}" يودّي لموقع ثاني ({host})'],
  'dialog-dismissed': ['Held: a window of the browser said "{text}". It was closed with no, so what comes after it cannot be judged', 'موقوف: نافذة من المتصفح قالت "{text}". تسكّرت بـ"لا"، فاللي بعدها ما ينحكم عليه'],
  'sent-elsewhere': ['Held: after "{name}" the page wanted to send data to another address ({host}), and I stopped it because you have not approved it. What is missing now may be missing because of that, so it is not called a bug', 'موقوف: بعد "{name}" الصفحة بغت ترسل بيانات لعنوان ثاني ({host})، ووقّفتها لأنك ما وافقتي. اللي ناقص الحين ممكن ناقص بسبب هذا، فما ينحسب خطأ'],
  'text-seen': ['"{text}" was visible on the page', '"{text}" كان ظاهر في الصفحة'],
  'text-absent': ['"{text}" was not on the page, as expected', '"{text}" ما كان في الصفحة، كما هو متوقع'],
  'choice-not-found': ['The list "{name}" has no choice called "{value}"', 'القائمة "{name}" ما فيها خيار اسمه "{value}"'],
  'text-not-seen': ['"{text}" never became visible', '"{text}" ما ظهر أبداً'],
  'text-seen-unexpectedly': ['"{text}" was visible but should not be', '"{text}" ظاهر والمفروض ما يظهر'],
  'value-matched': ['"{label}" is {expected}', '"{label}" يساوي {expected}'],
  'check-unconfirmed': ['This held, but the app showed no reaction to the last click, so it could not be confirmed', 'هذا صحّ، لكن التطبيق ما أظهر أي تغيّر بعد آخر ضغطة، فما قدرت أتأكد منه'],
  'held-late': ['This did not hold at first and held a moment later, so it is not counted as a pass or as a bug', 'هذا ما صحّ أول مرة، وصحّ بعدها بلحظات، فما ينحسب نجاح ولا خطأ'],
  'page-blank': ['"{text}" was not there, but the page was empty, so that proves nothing', '"{text}" ما كان موجود، لكن الصفحة فاضية، فهذا ما يثبت شيء'],
  'page-error': ['"{text}" was not there, but the site answered with an error page, so that proves nothing', '"{text}" ما كان موجود، لكن الموقع رد بصفحة خطأ، فهذا ما يثبت شيء'],
  'page-sign-in': ['"{text}" was not there, but a sign-in page came instead of the page that was opened, so that proves nothing', '"{text}" ما كان موجود، لكن طلعت صفحة تسجيل دخول بدل الصفحة المطلوبة، فهذا ما يثبت شيء'],
  'value-mismatch': ['"{label}" is {actual}, expected {expected}', '"{label}" يساوي {actual}، والمتوقع {expected}'],
  'value-missing': ['The app shows no value named "{label}", and "{expected}" is nowhere on the screen', 'التطبيق ما عرض قيمة باسم "{label}"، و"{expected}" مو موجودة في أي مكان في الشاشة'],
  'label-unclear': ['No value is named exactly "{label}". This may be the same one under another name: {seen}. So it is not called a bug', 'ما فيه قيمة اسمها "{label}" بالضبط. ممكن تكون هي نفسها باسم ثاني: {seen}. عشان كذا ما ينحسب خطأ'],
  'value-in-other-column': ['The row of "{label}" shows {expected}, but not in its last column. Nobody can say which column was meant, so it is not called a bug', 'صف "{label}" فيه {expected}، بس مو في آخر عمود. ما ينعرف أي عمود مقصود، عشان كذا ما ينحسب خطأ'],
  'label-not-found': ['No value named "{label}" was found on the screen', 'ما انوجدت قيمة باسم "{label}" في الشاشة'],
  observed: ['The app showed: {text}', 'التطبيق عرض: {text}'],
  'observed-nothing': ['The app showed no new message', 'التطبيق ما عرض رسالة جديدة'],
  healed: ['"{from}" was not found; "{to}" was used instead', '"{from}" ما انوجد؛ انستخدم "{to}" بداله'],
  'user-report': ['{text}', '{text}'],
  'judged-wrong': ['You judged this wrong: {text}', 'حكمتي إن هذا غلط: {text}'],
  'finding-unnamed-control': ['A control has no name a screen reader can read ({detail})', 'عنصر تحكم بدون اسم يقرأه قارئ الشاشة ({detail})'],
  'finding-unlabelled-field': ['A field has no label ({detail})', 'حقل بدون عنوان ({detail})'],
  'finding-duplicate-id': ['Two elements share the id "{detail}"', 'عنصران لهما نفس المعرّف "{detail}"'],
  'finding-image-without-alt': ['An image has no text alternative ({detail})', 'صورة بدون نص بديل ({detail})'],
  'finding-raw-text': ['The app shows a raw or technical text: "{detail}"', 'التطبيق يعرض نص خام أو تقني: "{detail}"'],
  'finding-wrong-direction': ['An Arabic screen is not right-to-left ({detail})', 'شاشة عربية مو من اليمين لليسار ({detail})'],
  'finding-foreign-text': ['Text in the wrong language: "{detail}"', 'نص بلغة غلط: "{detail}"'],
  'finding-console-error': ['The app logged an error: {detail}', 'التطبيق سجّل خطأ: {detail}'],
  'finding-sum-mismatch': ['The amounts do not add up: {detail}', 'المبالغ ما تتطابق: {detail}'],
  'finding-negative-amount': ['An amount is negative: {detail}', 'مبلغ بالسالب: {detail}'],
  'finding-page-unreachable': ['A page linked from the site did not open: {detail}', 'صفحة مربوطة من الموقع ما انفتحت: {detail}'],
  'finding-dead-control': ['Pressing "{detail}" changed nothing and showed no message', 'الضغط على "{detail}" ما غيّر شيء وما عرض رسالة'],
  'finding-blank-screen': ['A screen is blank ({detail})', 'شاشة فاضية ({detail})'],
  'finding-duplicate-control': ['Two controls have the same name: "{detail}"', 'عنصران لهما نفس الاسم: "{detail}"'],
  'finding-percent-mismatch': ['The message promises a percentage the amounts do not show: "{detail}"', 'الرسالة تعد بنسبة ما تبان في المبالغ: "{detail}"'],
  'finding-count-mismatch': ['A count does not match what is listed: {detail}', 'العدد ما يطابق المعروض: {detail}'],
  'finding-count-jump': ['One press changed a counter by more than one ({detail})', 'ضغطة وحدة غيّرت العدّاد بأكثر من واحد ({detail})'],
  'finding-wrong-item': ['The wrong item was changed or shown ({detail})', 'العنصر الغلط هو اللي تغيّر أو ظهر ({detail})'],
  'finding-no-confirmation': ['Pressing "{detail}" changed something but told the user nothing', 'الضغط على "{detail}" غيّر شيء وما قال للمستخدم أي شيء'],
  'finding-repeat-changed': ['Sending the same value again changed the figures again ({detail})', 'إرسال نفس القيمة مرة ثانية غيّر الأرقام مرة ثانية ({detail})'],
  'finding-invalid-accepted': ['A wrong or made-up value was accepted ({detail})', 'قيمة غلط أو وهمية انقبلت ({detail})'],
  'finding-empty-accepted': ['An empty "{detail}" was accepted', '"{detail}" الفاضي انقبل'],
  'finding-format-refused': ['The right value typed another way was refused ({detail})', 'القيمة الصحيحة مكتوبة بطريقة ثانية انرفضت ({detail})'],
  'finding-ending-missing': ['A known flow did not end the way the app profile says ({detail})', 'مسار معروف ما انتهى زي ما يقول ملف التطبيق ({detail})'],
  'finding-lost-on-reload': ['What was done is gone after reloading the page ({detail})', 'اللي انعمل راح بعد إعادة تحميل الصفحة ({detail})'],
  'finding-differs-from-good': ['Differs from the known-good version: {detail}', 'يختلف عن النسخة السليمة المعروفة: {detail}'],
  'finding-wrong-page': ['A link named after one page opens another ({detail})', 'رابط باسم صفحة يفتح صفحة ثانية ({detail})'],
  'finding-odd-answer': ['A button answers with the message of another action ({detail})', 'زر يرد برسالة إجراء ثاني ({detail})'],
  'finding-wrong-refusal': ['A wrong value was not answered with the refusal the app profile names ({detail})', 'قيمة غلط ما جاها رد الرفض المكتوب في ملف التطبيق ({detail})'],
  'finding-no-heading': ['Only this page has no heading ({detail})', 'هذي الصفحة هي الوحيدة بدون عنوان ({detail})'],
  'finding-empty-page': ['Only this page has nothing under its heading ({detail})', 'هذي الصفحة هي الوحيدة اللي ما تحت عنوانها شيء ({detail})'],
  'finding-empty-value': ['"{detail}" is shown without a value, next to values that are there', '"{detail}" ظاهر بدون قيمة، وجنبه قيم موجودة'],
  'finding-guest-allowed': ['A visitor who is not signed in was not turned away ({detail})', 'زائر مو مسجّل دخول ما انرفض ({detail})'],
  'finding-flow-broken': ['A known flow could not be completed: {detail}', 'مسار معروف ما اكتمل: {detail}'],
  'clickable-not-found': ['No button or link named "{name}" was found', 'ما انوجد زر أو رابط باسم "{name}"'],
  'field-not-found': ['No field named "{name}" was found', 'ما انوجد حقل باسم "{name}"'],
  'reset-failed': ['The app could not be loaded: {message}', 'تعذّر تحميل التطبيق: {message}'],
  'driver-threw': ['The step could not run: {message}', 'تعذّر تنفيذ الخطوة: {message}'],
};

export type Pair = readonly [string, string];
export const pick = (pair: Pair, locale: Locale): string => pair[locale === 'ar' ? 1 : 0];
export const fill = (text: string, params: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''));

export const resultLabel = (locale: Locale, result: Result): string => pick(RESULT[result], locale);
export const causeLabel = (locale: Locale, cause: Cause): string => pick(CAUSE[cause], locale);
export const reasonText = (locale: Locale, reason: ReasonCode): string => pick(REASON[reason], locale);

const NEVER_SENDS: Pair = [
  'A step of this test sends or changes data. This way of trying a test never sends anything, on any site, also on your own, so there is nothing to approve. An ordinary run of the test can do that step.',
  'فيه خطوة في هذا الاختبار ترسل أو تغيّر بيانات. هذي الطريقة في التجربة ما ترسل شيء أبداً، في أي موقع حتى موقعك، فما فيه شيء توافقين عليه. التشغيل العادي للاختبار يقدر يسوي هذي الخطوة.',
];
/** Why the first run of a trial (a personality, a failure, a comparison, a proof) did not pass. Nothing can be approved there. */
export const trialReasonText = (locale: Locale, reason: ReasonCode): string => (reason === 'needs-approval' ? pick(NEVER_SENDS, locale) : reasonText(locale, reason));
/** What the browser engine says when a website keeps it waiting. The seconds stay as they are. */
const NO_ANSWER = /The website did not answer within (\d+) seconds.*/s;
const NO_ANSWER_WORDS: Pair = ['the website did not answer within {n} seconds. This says nothing about the test: look whether the site is up, then run it again', 'الموقع ما رد خلال {n} ثانية. هذا ما يقول شيء عن الاختبار: تأكدي إن الموقع شغّال وشغّليه مرة ثانية'];
/** An error of the engine as a person reads it, in their language when it is one that is known. */
export function engineMessage(locale: Locale, message: string): string {
  const n = NO_ANSWER.exec(message)?.[1];
  return n ? fill(pick(NO_ANSWER_WORDS, locale), { n }) : message;
}

const WINDOW: Pair = ['{said}. The browser showed a window: "{text}". It was closed with no', '{said}. المتصفح عرض نافذة: "{text}". تسكّرت بـ"لا"'];
const WINDOW_ALERT: Pair = ['{said}. The browser showed a message: "{text}"', '{said}. المتصفح عرض رسالة: "{text}"'];

export function noteText(locale: Locale, note: Note): string {
  const pair = NOTE[note.params.why === 'sent-elsewhere' ? 'sent-elsewhere' : note.code];
  const { message, window, windowText } = note.params;
  const said = pair ? fill(pick(pair, locale), message ? { ...note.params, message: engineMessage(locale, message) } : note.params) : note.code;
  return window ? fill(pick(window === 'alert' ? WINDOW_ALERT : WINDOW, locale), { said, text: windowText ?? '' }) : said;
}
