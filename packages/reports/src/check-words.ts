import type { CheckKind, CheckResult } from '@qa/checks';
import type { Locale, Note } from '@qa/core';
import { engineMessage, fill, pick, type Pair } from './words';

/** The page checks in words, as [English, Arabic]: one wording for the site, the reports, the command line and MCP. */

const KIND: Record<CheckKind, Pair> = {
  ui: ['Layout', 'شكل الصفحة'],
  accessibility: ['Accessibility', 'سهولة الوصول'],
  console: ['Hidden errors', 'الأخطاء المخفية'],
  links: ['Broken links', 'الروابط المكسورة'],
  arabic: ['Arabic and right-to-left', 'العربية والاتجاه'],
  speed: ['Speed', 'السرعة'],
  visual: ['Visual change', 'تغيّر الشكل'],
  api: ['API answer', 'رد الـ API'],
};
const ABOUT: Record<CheckKind, Pair> = {
  ui: ['Things pushed off the screen, covered buttons, cut text, missing pictures, technical text.', 'أشياء طالعة عن الشاشة، أزرار مغطّاة، نص مقصوص، صور ناقصة، نص تقني.'],
  accessibility: ['Can people who use a screen reader, a keyboard or need strong contrast use the page? Checked with axe-core.', 'هل يقدر يستخدم الصفحة اللي يعتمد على قارئ الشاشة أو الكيبورد أو يحتاج ألوان واضحة؟ ينفحص بأداة axe-core.'],
  console: ['Errors the page hides from visitors, and files or calls that did not arrive.', 'أخطاء ما يشوفها الزائر، وملفات أو طلبات ما وصلت.'],
  links: ['Opens every link of the page that stays on the site.', 'يفتح كل رابط في الصفحة يبقى داخل الموقع.'],
  arabic: ['Direction, joined letters, lost letters, words left in English.', 'الاتجاه، ترابط الحروف، الحروف الضايعة، والكلمات اللي بقت بالإنجليزي.'],
  speed: ['Loads the page 5 times and compares with the limits Google publishes.', 'يفتح الصفحة 5 مرات ويقارنها بالحدود اللي تنشرها قوقل.'],
  visual: ['Compares the page with the picture you accepted before.', 'يقارن الصفحة بالصورة اللي وافقتي عليها قبل.'],
  api: ['Asks one address of the site (read only) and checks the answer.', 'يطلب عنوان واحد من الموقع (قراءة بس) ويتحقق من الرد.'],
};

const NOTES: Record<string, Pair> = {
  'why-wrong': ['Wrong by a clear rule: {n}.', 'غلط بقاعدة واضحة: {n}.'],
  'why-look': ['Nothing is surely wrong, but {n} need your eyes.', 'ما فيه غلط أكيد، بس فيه {n} تحتاج نظرتك.'],
  'why-clean': ['Nothing wrong was found in what was looked at.', 'ما انلقى غلط في اللي انفحص.'],
  'why-nothing': ['There was nothing here to check, so nothing is claimed.', 'ما كان فيه شيء ينفحص هنا، فما نحكم بشيء.'],
  'why-could-not': ['The check could not be done: {message}', 'تعذّر الفحص: {message}'],
  'why-bot': ['The site asked for a human check. I never try to get past one.', 'الموقع طلب تحقق بشري. أنا ما أحاول أتجاوزه أبداً.'],
  'why-left': ['The address leads to another website ({message}). I only check the site of this project.', 'العنوان يودّي لموقع ثاني ({message}). أنا أفحص موقع هذا المشروع بس.'],
  'why-page-status': ['The page itself answered with an error ({message}).', 'الصفحة نفسها ردّت بخطأ ({message}).'],
  'why-stopped': ['You stopped it before it finished.', 'وقّفتيه قبل ما يخلّص.'],
  'why-not-arabic': ['This page is not in Arabic (it says "{lang}"), so Arabic quality cannot be judged here.', 'الصفحة هذي مو بالعربي (مكتوب فيها "{lang}")، فما ينحكم على جودة العربية هنا.'],
  'why-few-loads': ['The page was opened {n} times, but its first paint was seen fewer than 3 times. That is too little to judge.', 'انفتحت الصفحة {n} مرات، بس أول ظهور لها انقاس أقل من 3 مرات. هذا ما يكفي للحكم.'],
  'why-no-picture': ['There is no accepted picture to compare with yet. Look at this one; if the page is right, accept it.', 'ما فيه صورة معتمدة نقارن بها للحين. شوفي هذي، وإذا الصفحة صح اعتمديها.'],
  'why-moving': ['{percent}% of the page changes by itself from one second to the next, so a comparison means nothing.', '{percent}% من الصفحة يتغيّر لحاله من ثانية لثانية، فالمقارنة ما تعني شيء.'],
  'why-visual': ['The page looks different from the picture you accepted. You decide: a bug, or a new look to accept.', 'الصفحة شكلها غير الصورة اللي اعتمدتيها. القرار لك: خطأ، أو شكل جديد تعتمدينه.'],

  'looked-elements': ['{n} visible elements', '{n} عنصر ظاهر'],
  'looked-controls': ['{n} buttons, links and fields', '{n} زر ورابط وحقل'],
  'looked-images': ['{n} pictures', '{n} صورة'],
  'looked-rules': ['{n} rules ({engine})', '{n} قاعدة ({engine})'],
  'looked-watch': ['Watched for {seconds} seconds while the page opened', 'مراقبة {seconds} ثانية وقت فتح الصفحة'],
  'looked-links': ['{n} links', '{n} رابط'],
  'looked-texts': ['{n} texts', '{n} نص'],
  'looked-letters': ['{arabic} Arabic letters, {latin} Latin letters', '{arabic} حرف عربي، {latin} حرف لاتيني'],
  'looked-loads': ['{n} loads, one after the other', '{n} مرات تحميل ورا بعض'],
  'looked-pixels': ['{n} pixels compared', '{n} نقطة مقارَنة'],
  'looked-answer': ['Status {status} in {ms} ms, type {type}', 'الحالة {status} خلال {ms} مللي ثانية، النوع {type}'],
  'looked-expected': ['Expected: {what}', 'المتوقع: {what}'],
  'looked-compared': ['{n} things compared', '{n} أشياء انقارنت'],
  'speed-first': ['First thing on the screen: {median} ms (from {min} to {max}, {n} loads)', 'أول شيء يظهر: {median} مللي ثانية (من {min} إلى {max}، {n} مرات)'],
  'speed-biggest': ['Biggest part on the screen: {median} ms (from {min} to {max}, {n} loads)', 'أكبر جزء في الشاشة: {median} مللي ثانية (من {min} إلى {max}، {n} مرات)'],
  'speed-jump': ['How much the page jumps: {median} (from {min} to {max}, {n} loads)', 'كم تنقز الصفحة: {median} (من {min} إلى {max}، {n} مرات)'],
  'speed-loaded': ['Everything loaded: {median} ms (from {min} to {max}, {n} loads)', 'اكتمل التحميل: {median} مللي ثانية (من {min} إلى {max}، {n} مرات)'],
  'speed-weight': ['{kb} KB in {requests} files', '{kb} كيلوبايت في {requests} ملف'],

  'ui-sideways': ['The page can be pushed sideways by {px} pixels', 'الصفحة تنسحب بالعرض {px} نقطة'],
  'ui-broken-image': ['A picture does not show: {src}', 'صورة ما تظهر: {src}'],
  'ui-covered': ['"{name}" is covered by something else, so it cannot be pressed: {by}', '"{name}" مغطّى بشيء ثاني، فما ينضغط: {by}'],
  'ui-raw-text': ['Technical text shows on the page: "{text}"', 'نص تقني ظاهر في الصفحة: "{text}"'],
  'ui-clipped': ['A text is cut off: "{text}"', 'نص مقصوص: "{text}"'],
  'ui-small': ['"{name}" is small and too close to another one ({size}; WCAG asks for 24x24, or room around it)', '"{name}" صغير وقريب مرة من غيره ({size}، و WCAG يطلب 24x24 أو مسافة حوله)'],
  'a11y-rule': ['{help} ({rule}, places: {n})', '{help} ({rule}، المواضع: {n})'],
  'console-error': ['The page logged an error: {text}', 'الصفحة سجّلت خطأ: {text}'],
  'console-error-times': ['The page logged an error {n} times: {text}', 'الصفحة سجّلت خطأ {n} مرات: {text}'],
  'console-request': ['Did not arrive (status {status}): {what}', 'ما وصل (الحالة {status}): {what}'],
  'link-gone': ['"{name}" leads nowhere: {href} ({detail})', '"{name}" ما يودّي لمكان: {href} ({detail})'],
  'link-error': ['"{name}" ends in a server error: {href} ({detail})', '"{name}" ينتهي بخطأ في الخادم: {href} ({detail})'],
  'link-unknown': ['Could not tell about "{name}": {href} ({detail})', 'ما قدرت أحكم على "{name}": {href} ({detail})'],
  'ar-page-direction': ['The Arabic page is not right-to-left ({dir})', 'الصفحة العربية مو من اليمين لليسار ({dir})'],
  'ar-lang': ['The page is written in Arabic but says its language is "{lang}", so a screen reader reads it wrong', 'الصفحة مكتوبة بالعربي بس تقول إن لغتها "{lang}"، فقارئ الشاشة يقراها غلط'],
  'ar-spaced': ['Space between letters breaks the joined Arabic letters: "{text}"', 'فيه مسافة بين الحروف تفكّ ترابط العربي: "{text}"'],
  'ar-block-direction': ['An Arabic text is laid out from left to right: "{text}"', 'نص عربي مرصوص من اليسار لليمين: "{text}"'],
  'ar-broken': ['Letters were lost: "{text}"', 'فيه حروف ضاعت: "{text}"'],
  'ar-foreign': ['English words on an Arabic page: "{text}"', 'كلمات إنجليزية في صفحة عربية: "{text}"'],
  'ar-digits': ['Two kinds of digits on one page: ٠١٢ in {arabic} texts and 012 in {western}', 'نوعين من الأرقام في صفحة وحدة: ٠١٢ في {arabic} نص و 012 في {western}'],
  'speed-first-poor': ['The first thing shows after {median} ms. Slow by the published limit ({limit} ms)', 'أول شيء يظهر بعد {median} مللي ثانية. بطيء حسب الحد المنشور ({limit})'],
  'speed-first-middle': ['The first thing shows after {median} ms: between good ({good}) and slow ({poor})', 'أول شيء يظهر بعد {median} مللي ثانية: بين الجيد ({good}) والبطيء ({poor})'],
  'speed-biggest-poor': ['The biggest part shows after {median} ms. Slow by the published limit ({limit} ms)', 'أكبر جزء يظهر بعد {median} مللي ثانية. بطيء حسب الحد المنشور ({limit})'],
  'speed-biggest-middle': ['The biggest part shows after {median} ms: between good ({good}) and slow ({poor})', 'أكبر جزء يظهر بعد {median} مللي ثانية: بين الجيد ({good}) والبطيء ({poor})'],
  'speed-jump-poor': ['The page jumps a lot while it loads: {median} (limit {limit})', 'الصفحة تنقز كثير وهي تحمّل: {median} (الحد {limit})'],
  'speed-jump-middle': ['The page jumps while it loads: {median}, between good ({good}) and bad ({poor})', 'الصفحة تنقز وهي تحمّل: {median}، بين الجيد ({good}) والسيئ ({poor})'],
  'visual-size': ['The page has another size: it was {before}, now {now}', 'مقاس الصفحة تغيّر: كان {before} وصار {now}'],
  'visual-changed': ['{percent}% of the page looks different ({n} pixels)', '{percent}% من الصفحة تغيّر شكله ({n} نقطة)'],
  'api-status': ['The status is {status}, expected {expected}', 'الحالة {status}، والمتوقع {expected}'],
  'api-text': ['The answer does not hold "{text}"', 'الرد ما فيه "{text}"'],
  'api-text-cut': ['"{text}" is not in the part that was read. The answer is longer than that', '"{text}" مو في الجزء اللي انقرى. الرد أطول من كذا'],
  'api-json': ['The answer is not valid JSON (type {type})', 'الرد مو JSON صحيح (النوع {type})'],
  'api-json-cut': ['The answer is too long to be read whole, so its fields could not be checked (type {type})', 'الرد أطول من إنه ينقرى كامل، فما قدرت أتحقق من حقوله (النوع {type})'],
  'api-field-missing': ['The answer has no "{field}"', 'الرد ما فيه "{field}"'],
  'api-field': ['"{field}" is "{actual}", expected "{expected}"', '"{field}" يساوي "{actual}"، والمتوقع "{expected}"'],

  'limit-more': ['{n} more were found and are not listed', 'فيه {n} زيادة ما انعرضت'],
  'limit-one-width': ['One window width only', 'عرض شاشة واحد بس'],
  'limit-taste': ['Colours, spacing and taste are not judged', 'الألوان والمسافات والذوق ما ينحكم عليها'],
  'limit-a11y-machine': ['A machine finds only part of accessibility problems. A pass is not a certificate; try the page with a keyboard and a screen reader too', 'الآلة تلقى جزء بس من مشاكل سهولة الوصول. النجاح هنا مو شهادة؛ جرّبي الصفحة بالكيبورد وقارئ الشاشة بعد'],
  'limit-a11y-unsure': ['axe-core could not decide {n} rules alone: {rules}', 'axe-core ما قدر يحسم {n} قواعد لحاله: {rules}'],
  'limit-frames': ['{n} frames inside the page were not looked into', '{n} إطارات داخل الصفحة ما انفحصت'],
  'limit-console-load': ['Only while the page opens. Errors after a press are caught when a test runs', 'وقت فتح الصفحة بس. الأخطاء بعد الضغط تنمسك وقت تشغيل الاختبار'],
  'limit-console-foreign': ['{n} errors came from other websites inside the page. Not judged', '{n} خطأ جا من مواقع ثانية داخل الصفحة. ما انحكم عليها'],
  'limit-console-late': ['The page had started before the watch began, so early errors may be missed', 'الصفحة بدأت قبل المراقبة، فممكن فاتت أخطاء من البداية'],
  'limit-links-foreign': ['{n} links go to other websites. Not opened', '{n} رابط يروح لمواقع ثانية. ما انفتحت'],
  'limit-links-skipped': ['{n} links were not opened: an action such as signing out, or the site asks robots to stay away', '{n} رابط ما انفتح: إجراء مثل تسجيل الخروج، أو الموقع يطلب من الآلات ما تفتحه'],
  'limit-links-over': ['{n} links left out: the page has too many', '{n} رابط ما انفحص: الصفحة فيها روابط كثيرة'],
  'limit-links-unanswered': ['{n} links were not opened: the ones before them got no answer', '{n} رابط ما انفتح: الروابط اللي قبلها ما جاها رد'],
  'limit-arabic-meaning': ['Spelling, grammar and meaning are not judged', 'الإملاء والنحو والمعنى ما ينحكم عليها'],
  'limit-speed-here': ['Measured on this device and this connection. Your visitors may see other numbers', 'القياس من هذا الجهاز وهذا النت. زوّارك ممكن يشوفون أرقام ثانية'],
  'limit-speed-published': ['Limits are Google\'s: first 1800/3000 ms, biggest 2500/4000 ms, jump 0.1/0.25', 'الحدود من قوقل: الأول 1800/3000، والأكبر 2500/4000 مللي ثانية، والنقز 0.1/0.25'],
  'limit-speed-frame': ['Opened inside this page, with files the browser may have kept, so it is faster than a first visit', 'انفتحت داخل هذي الصفحة وبملفات ممكن المتصفح محتفظ فيها، فهي أسرع من أول زيارة'],
  'limit-visual-meaning': ['It sees that something changed, not whether the change is right', 'يشوف إن فيه شيء تغيّر، مو هل التغيير صح'],
  'limit-visual-cut': ['The page is {height} pixels long and only the first 6000 were compared', 'طول الصفحة {height} بكسل، والمقارنة كانت لأول 6000 بس'],
  'limit-visual-moving': ['{percent}% of the page moves by itself and was left out', '{percent}% من الصفحة يتحرك لحاله وانترك'],
  'limit-api-read': ['Read only (GET). Nothing is created, changed or deleted', 'قراءة بس (GET). ما ينشأ ولا يتغيّر ولا ينحذف شيء'],
};

/** The short reasons a link answer carries. Numbers and hosts stay as they are. */
const DETAIL: Record<string, Pair> = {
  'no-place': ['no such place on the page', 'ما فيه هذا المكان في الصفحة'],
  blank: ['a blank screen', 'شاشة فاضية'],
  'same-as-unknown': ['same as a screen that does not exist', 'نفس شاشة مو موجودة'],
  'no answer': ['no answer', 'ما فيه رد'],
  'too many redirects': ['too many redirects', 'تحويلات كثيرة'],
};

export const CHECK_NOTE_CODES: readonly string[] = Object.keys(NOTES);
export const checkName = (locale: Locale, kind: CheckKind): string => pick(KIND[kind], locale);
export const checkAbout = (locale: Locale, kind: CheckKind): string => pick(ABOUT[kind], locale);

export function checkNote(locale: Locale, note: Note): string {
  const pair = NOTES[note.code];
  if (!pair) return note.code;
  const detail = note.params.detail ? DETAIL[note.params.detail] : undefined;
  const params = note.params.message ? { ...note.params, message: engineMessage(locale, note.params.message) } : note.params;
  return fill(pick(pair, locale), detail ? { ...params, detail: pick(detail, locale) } : params);
}

/** What a failed check says when it becomes an issue. */
export function checkEvidence(locale: Locale, check: CheckResult): string[] {
  return [checkNote(locale, check.why), ...check.problems.map((problem) => `${checkNote(locale, problem)}${problem.element ? `  ${problem.element}` : ''}`), ...check.looked.map((note) => checkNote(locale, note)), ...check.limits.map((note) => checkNote(locale, note))];
}
