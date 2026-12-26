/**
 * The words the rules look for. English and Arabic are written apart: a translated list would miss how people
 * write. Arabic is in the normal form of `text.ts` (one alef, no hamza on its own, final heh for teh marbuta).
 */
interface Pair {
  en: string;
  ar: string;
}

/** Quality without a measure. */
export const QUALITY: Pair = {
  en: [
    'fast(?:er|est)?|quick(?:er|est|ly)?|rapid(?:ly)?|speedy|responsive(?:ly)?|slow(?:ly)?',
    'eas(?:y|ier|iest|ily)|simpl(?:e|er|y)|intuitive(?:ly)?|user-friendly|friendly|convenient(?:ly)?|effortless(?:ly)?|straightforward|comfortabl[ey]|usable',
    'prominent(?:ly)?|attractive(?:ly)?|beautiful(?:ly)?|nice(?:ly)?|modern|elegant(?:ly)?|professional(?:ly)?|appealing|pleasant|stylish|eye-catching|clean (?:design|look|layout|interface)',
    'good|great|excellent|better|best(?! before)|well-designed|high[- ]quality|high (?:performance|quality|availability)|robust|reliabl[ey]|stable|efficient(?:ly)?|smooth(?:ly)?|seamless(?:ly)?|flexibl[ey]|scalable|powerful',
    'secure(?:ly)?|safe(?:ly)?|appropriate(?:ly)?|suitabl[ey]|proper(?:ly)?|adequate(?:ly)?|acceptabl[ey]|reasonabl[ey]|sufficient(?:ly)?|optimal(?:ly)?|satisfactory|satisf(?:ied|ying)|meaningful|relevant|useful|helpful|normally|minimal|noticeabl[ey]|sensible|sensibly|correctly formatted',
    'clearly|clear (?:message|messages|error|errors|text|texts|instruction|instructions|explanation|way|wording|language|label|labels|warning|and \\p{L}+)|understandable|readable|legible',
  ].join('|'),
  ar: [
    '(?:ال)?(?:سريع|بطيء?|سهل|بسيط|سلس|مرن|مريح|جذاب|جميل|حلو|انيق|عصري|احترافي|ممتاز|جيد|رايع|كويس|زين|مرتب(?!(?:ه)? (?:حسب|ابجدي|تصاعدي|تنازلي|من|وفق|زمني))|واضح|مفهوم|مزدحم(?:ه)?|زحمه|مقروي?|موثوق|مستقر|ملايم|معقول|مناسب|لايق|متجاوب|بديهي)(?:ه|ا)?',
    'مقبول(?:ه)?|كاف(?:ي|يه)?|امن(?:ه)?(?= (?:و|,|\\.|$))',
    'ب(?:سهوله|سرعه|سلاسه|وضوح|كفاءه|كفاه|فعاليه|جوده|بساطه|احترافيه|مرونه|امان|يسر)|(?:ال)?جوده (?:ال)?عاليه|عالي(?:ه)? (?:ال)?(?:جوده|كفاه|اداء|ادا)|(?:ال)?اداء? (?:ال)?(?:عالي|قوي)|افضل (?:تجربه|شكل|اداء?|طريقه|جوده)|باحسن|باسهل|(?:ال)?سهوله (?:ال)?استخدام',
    '(?:بشكل|بصوره|بطريقه) (?:صحيح|سليم|طبيعي|افضل|لطيف|ودي|فعال|امن|لبق|مثالي)(?:ه)?',
  ].join('|'),
};

/** A name of a product or a feature, not a promise: "fast delivery costs 20". */
export const NAMED: Pair = {
  en: '(?:fast|quick|easy|simple|smart|safe|secure|best|good|modern|clean) (?:delivery|shipping|checkout|pay|payment|transfer|track|lane|login|search|view|links?|reorder|order|pass|start|save|seller|sellers|return|returns|pickup|booking)',
  ar: '(?:ال)?(?:توصيل|شحن|دفع|شراء?|شرا|تحويل|دخول|استلام|طلب|حجز|بحث|وصول|مسار|باقه|خدمه|خيار|باص|ارجاع) (?:ال)?(?:سريع|سهل|مرن|ممتاز|بسيط|امن|جيد)(?:ه)?',
};
export const PROMISES: Pair = { en: '(?:provides?|offers?|supports?|have|has|ensures?|be|is|are|gives?|guarantees?|with) (?:\\p{L}+ ){0,2}$', ar: '(?:يوفر|توفر|يقدم|تقدم|يدعم|تدعم|يضمن|تضمن|يكون|تكون|يتيح|تتيح) (?:\\p{L}+ ){0,2}$' };

export const AMOUNT: Pair = {
  en: 'some|several|many|(?:a |very )?few|a lot of|lots of|enough|numerous|a number of|various|most of|mostly|almost|nearly|approximately|roughly|usually|often|sometimes|occasionally|frequently|rarely|generally|typically|(?:large|big|small|huge|long|short|high|low|heavy|great) (?:files?|images?|photos?|texts?|numbers?|volumes?|amounts?|periods?|lists?|orders?|names?|traffic|loads?|quantit(?:y|ies)|screens?)',
  ar: 'بعض|عده|(?:ال)?عديد من|عدد من|(?:ال)?كثير(?:ه)?(?: من)?|كثير|قليل(?:ه)?(?: من)?|معظم|اغلب|غالبا|احيانا|عاده|تقريبا|حوالي|نوعا ما|نادرا|(?:ملفات|صور|اعداد|مبالغ|كميات|كميه|نصوص|ملف|صوره|طلبات|قوايم|عدد) (?:كبير|صغير|طويل|قصير|ضخم)(?:ه)?|كم (?:يوم|ساعه|دقيقه|ثانيه|مره|منتج|عنصر)',
};

export const TIME: Pair = {
  en: 'soon|as soon as possible|asap|shortly|promptly|in a timely (?:manner|fashion)|timely|periodically|regularly|from time to time|in real[- ]time|real[- ]time|instantly|right away|after a while|for a while|(?:a|an|the) (?:short|reasonable|long|acceptable|brief|suitable|appropriate) (?:time|period|while|delay|duration)|without (?:noticeable |any )?delay',
  ar: 'قريبا|باسرع (?:وقت|ما يمكن)(?: ممكن)?|في اسرع وقت(?: ممكن)?|سريعا|(?:بشكل|بصوره) (?:دوري|منتظم|مستمر|سريع)(?:ه)?|دوريا|بانتظام|من (?:وقت|حين|فتره) (?:لاخر|الي اخر|الي اخري|لاخري)|بين (?:فتره|حين) واخري?|(?:في )?(?:ال)?وقت (?:ال)?(?:مناسب|معقول|قصير|وجيز|الفعلي|الحقيقي)|بعد (?:فتره|شوي|مده)(?: (?:قصيره|وجيزه|طويله|معقوله|مناسبه))?|(?:خلال|ل) ?(?:فتره|مده|وقت) (?:قصيره?|وجيزه?|معقوله?|مناسبه?|طويله?|كافيه?)|اول باول|بدون تاخير|دون تاخير',
};

export const ESCAPE: Pair = {
  en: '(?:if|where|when|wherever|whenever) (?:possible|needed|necessary|appropriate|applicable|practical|feasible|required)|as (?:appropriate|needed|necessary|far as possible|much as possible|applicable)|to the extent (?:possible|practical)|ideally|preferably|might|perhaps|possibly|maybe|(?<=(?:should|must|will|shall|may|system|app|page|it|service) )(?:try|tries|attempts?|strives?|aims?|endeavou?rs?) to|at (?:its|the system\'s|their) discretion|nice to have',
  ar: '(?:اذا|ان|حيثما|كلما|متي ما|لو) (?:امكن|كان ممكنا?|تيسر|لزم(?: الامر)?|اقتضي الامر|احتاج الامر)|قدر (?:الامكان|المستطاع)|ما امكن|عند (?:الحاجه|اللزوم|الضروره|الاقتضاء?|الامكان)|حسب (?:الحاجه|الضروره|الامكان|الظروف|الاقتضاء?|المناسب|اللازم)|(?:و)?يفضل|(?:و)?يستحسن|ربما|قد (?=[يت])|(?:ي|ت)حاول(?:ون)?|يسعي|تسعي',
};

export const OPEN_LIST: Pair = {
  en: 'etc|and so on|and so forth|and (?:more|others|similar)|or similar|and the like|such as|including but not limited to|among others|for example|e\\.g',
  ar: 'الخ|(?:و)?غيرها|(?:و)?غيره|(?:و)?غير ذلك|(?:و)?ما الي ذلك|(?:و)?ما شابه(?: ذلك)?|(?:و)?نحو ذلك|(?:و)?نحوها|(?:و)?هكذا|مثل(?! (?:ما|باقي|هذا|هذه|ذلك))|علي سبيل المثال|(?:و)?كذا',
};

/** Verbs that say no result anyone could look at. */
export const NO_RESULT: Pair = {
  en: 'handles?|deals? with|takes? care of|takes? into account|considers?|caters? (?:for|to)|copes? with|accommodates?|improves?|enhances?|optimi[sz]es?|facilitates?|streamlines?|boosts?|(?:be )?optimi[sz]ed|supports? (?:the )?(?:users?|customers?|business|operations?|process|team|employees?|staff)|manages?(?= (?:errors?|exceptions?|failures?|problems?|the load|load|traffic|everything))|works? (?:well|as expected|correctly|properly|fine|normally)|behaves? (?:well|as expected|correctly|normally)|(?:correctly|as expected)(?=[.;,]|$)',
  ar: '(?:ي|ت)دعم (?:ال)?(?:نظام|تطبيق|منصه)(?= [^,.]* في )|(?:ي|ت)تعامل (?:ال\\p{L}+ )?مع|التعامل مع|(?:ي|ت)عالج(?: (?:ال)?(?:اخطاء?|مشاكل|حالات|استثناءات))|معالجه (?:ال)?(?:اخطاء?|مشاكل|حالات|استثناءات)|(?:ي|ت)حسن|تحسين|(?:ي|ت)طور|تطوير|(?:ي|ت)سهل|تسهيل|(?:ي|ت)راعي|مراعاه|(?:ي|ت)اخذ (?:بعين الاعتبار|في الاعتبار|بالاعتبار)|(?:ي|ت)هتم ب\\p{L}+|(?:ي|ت)عزز|تعزيز|(?:ي|ت)دعم (?:ال)?(?:مستخدمين|عملاء?|موظفين|عمليات|اعمال)|(?:ي|ت)خدم (?:ال)?(?:مستخدمين|عملاء?|موظفين)|كما هو متوقع|كالمتوقع',
};

export const LIMIT: Pair = {
  en: '(?:the |a )?(?:maximum|minimum|max|min)(?: (?:allowed|permitted|possible))?(?: \\p{L}+){0,2}|(?:the |a )?(?:allowed|permitted|specified|defined|agreed|configured|set|given|predefined|certain|specific|limited|fixed|daily|monthly|weekly) (?:number|limit|size|length|period|time|amount|range|duration|budget|quota|threshold|hours|age)(?: of \\p{L}+)?|(?:the |a )?(?:size|length|time|credit|spending|character|age|withdrawal|transfer|storage|usage|order|quantity|rate) limit|(?:exceeds?|reach(?:es)?|over|above|below|within) the (?:\\p{L}+ )?(?:limit|threshold|quota)|too (?:many|long|large|big|much|few)(?: \\p{L}+)?|(?:repeated|multiple|consecutive|repeatedly) (?:failed |wrong |incorrect )?(?:attempts|tries|failures)|(?:expires?|times? out)(?! (?:when|if|once|at|on|as|after the))|after (?:a |the )?(?:timeout|time-out|grace period|period of inactivity)|for a (?:limited )?(?:time|period)|(?:the )?cut-?off(?: time| date| point)?|(?:the )?(?:submission |payment |application )?deadline|a period of (?:time|inactivity)|is limited(?! to)|old enough|under age|underage',
  ar: '(?:ال)?حد (?:ال)?(?:اقصي|ادني|اعلي|مسموح(?: به)?)(?: \\p{L}+){0,2}|(?:ال)?(?:عدد|حجم|مده|فتره|وقت|مبلغ|طول|عمر|نطاق|مهله|نسبه|سن) (?:ال)?(?:محدده?|معينه?|مسموح(?:ه)?(?: ب(?:ه|ها))?|متفق عليها?|محدوده?|مقرره?|نظاميه?|قانوني)|(?:ي|ت)تجاوز (?:ال)?(?:حد|حجم|عدد|مبلغ|سقف|رصيد المسموح)(?: \\p{L}+)?|اكثر من (?:ال)?(?:لازم|مسموح|حد)|(?:تنتهي|ينتهي) (?:ال)?(?:صلاحيه|جلسه|رمز|مهله|رابط|عرض|كود)(?: \\p{L}+)?(?! (?:عند|اذا|في|بتاريخ|يوم|مع))|(?:بعد )?(?:عده|تكرار|كثره) (?:ال)?محاولات(?: (?:ال)?(?:فاشله|خاطيه))?|بعد (?:انتهاء?|مرور) (?:ال)?(?:مهله|مده|وقت)|فتره (?:من )?(?:عدم النشاط|الخمول)|(?:ال)?سقف (?:ال)?\\p{L}+',
};

export const UNDECIDED: Pair = {
  en: 'tb[dc]|to-?do|to be (?:decided|defined|confirmed|determined|agreed|specified|discussed|announced|finali[sz]ed|added|clarified)|(?:will be|is|are|was) (?:decided|defined|specified|agreed|determined|confirmed|discussed|clarified|announced) (?:later|soon|in (?:a|the) (?:later|next|future)[^.]*)|will be (?:decided|defined|agreed|determined|clarified|discussed|finali[sz]ed)|not (?:yet )?(?:decided|defined|agreed|specified|clear|known|confirmed)(?: yet)?|under (?:discussion|review by management)|(?:still )?(?:open|pending) (?:question|decision)|awaiting (?:a |the )?(?:decision|confirmation)|we will decide|still (?:open|undecided|unclear|being discussed)',
  ar: '(?:س)?(?:ي|ت)حدد(?:ها|ه)? (?:لاحقا|فيما بعد|بعدين|في وقت لاحق)|(?:س|سوف )(?:ي|ت)(?:تم )?(?:تحديد|حدد|الاتفاق|اعلان)(?:ها|ه)?(?: \\p{L}+){0,3}(?: لاحقا)?|(?:ي|ت)تم (?:تحديد|الاتفاق علي|توضيح|مناقشه)(?:ها|ه)?(?: \\p{L}+){0,4} (?:لاحقا|فيما بعد|بعدين)|لم (?:ي|ت)(?:حدد|حسم|عتمد بعد|تقرر|تم (?:تحديد|الاتفاق|البت))(?:ها|ه)?(?: \\p{L}+)?(?: بعد)?|ما (?:تحدد|تقرر|حددنا|اتفقنا|انحسم)(?:ت|ها|ه|نا)?(?: \\p{L}+){0,2}|قيد (?:النقاش|الدراسه|البحث|التحديد)|تحت الدراسه|(?:ب)?نحدد(?:ها|ه)? (?:بعدين|لاحقا)|بانتظار (?:قرار|راي|تاكيد|رد) (?:ال)?\\p{L}+|لاحقا(?=[.,]|$)|بعدين(?=[.,]|$)|غير محدد(?:ه)?(?: بعد)?',
};
export const UNDECIDED_MARKS = /\?\?+|\[\s*\]|\bxx+\b|_{3,}|\.{4,}/g;

export const POINTER: Pair = {
  en: '(?:as |like )?(?:described|mentioned|defined|shown|specified|listed|explained|stated|agreed|discussed|outlined) (?:above|below|earlier|before|previously|elsewhere|in (?:the |our )?(?:\\p{L}+ )?(?:document|documentation|design|appendix|annex|attachment|spec|specification|meeting|email|contract|file|guide|manual|policy|sheet|section|table)(?: (?:\\p{L}|\\d+)(?!\\p{L}))?)|as (?:agreed|discussed|usual|before|today)|same (?:way )?as (?:before|today|(?:in )?the (?:old|current|existing|previous|other|legacy)(?: \\p{L}+)?)|(?:like|as in|as) (?:in )?the (?:old|current|existing|previous|legacy)(?: \\p{L}+)?|see (?:the )?(?:\\p{L}+ )?(?:document|attachment|design|annex|appendix|file|section|email|spreadsheet)|(?:appendix|annex|attachment) (?:\\p{L}|\\d+)|(?:according to|per|following|in line with|as per|based on|comply with|complies with|meets?|follows?) (?:the |our |all )?(?:\\p{L}+ ){0,2}(?:policy|policies|rules|regulations?|procedures?|guidelines?|standards?|laws?|agreement|practice|practices|matrix)|the usual \\p{L}+|(?:the )?standard (?:rules|procedure|process|way)',
  ar: '(?:كما |ما |مثل ما |حسب ما )?(?:هو |هي )?(?:موضح|مذكور|مبين|وارد|محدد|مشار اليه)(?:ه)? (?:اعلاه|ادناه|سابقا|في (?:ال)?(?:وثيقه|مستند|تصميم|ملحق|ملف|مرفق|دليل|عقد|لايحه|جدول|اجتماع|ايميل|بريد)(?: \\p{L}+)?)|كما (?:ذكر|سبق|اتفقنا|اتفق|تم الاتفاق)(?: \\p{L}+)?|(?:حسب|وفق|وفقا ل|طبقا ل|بناء علي|بحسب|وفقا لل|طبقا لل|وفق ا) ?(?:ال)?(?:\\p{L}+ )?(?:ال)?(?:سياسه|سياسات|لوايح|لايحه|انظمه|اجراءات|تعليمات|ضوابط|معايير|متفق عليه|اتفاق|وثيقه|مستند|ملحق|مصفوفه|نظام المعتمد|متبع|معتمد|قواعد)(?: \\p{L}+)?|(?:حسب|وفق|وفقا ل|بحسب|طبقا ل) ?(?:ال|لل)?(?:جدول|ملحق|مرفق|بند|نموذج|قايمه)(?: رقم)?(?: (?:\\d+|\\p{L}+))?|(?:انظر|راجع|شوف|شوفي) (?:ال)?(?:ملحق|مرفق|ملف|وثيقه|تصميم|مستند|دليل)|في (?:ال)?(?:مرفق|ملحق)|(?:نفس|مثل|زي) (?:ال)?(?:نظام|تطبيق|موقع|نسخه|طريقه|شكل|الي)? ?(?:ال)?(?:قديم|سابق|حالي|اول)(?:ه)?|كالمعتاد|زي العاده|كالعاده|المتبع(?:ه)?|بنفس الطريقه المعتاده',
};

export const VALIDATES: Pair = {
  en: '(?:system|app|gate|service|site|scanner|it|which|and) compares?(?: \\p{L}+){1,8}|validat(?:e|es|ed|ion)(?: \\p{L}+){0,8}|verif(?:y|ies|ied)(?: \\p{L}+){0,3}|(?:system|app|page|form|service|site|it|which|and) checks? (?:that|whether|if|the|for)(?: \\p{L}+){0,8}|(?:is|are|be) checked(?: (?:against|for|before|with)(?: \\p{L}+){0,2})?|must (?:be (?:valid|unique|correct|verified|approved by the bank)|match(?: \\p{L}+){0,3})',
  ar: '(?:ي|ت)قارن(?: \\p{L}+){1,3}|(?:ي|ت)تحقق (?:ال\\p{L}+ )?من(?: \\p{L}+){0,3}|التحقق من(?: \\p{L}+){0,3}|(?:ي|ت)تاكد (?:ال\\p{L}+ )?(?:من|ان)(?: \\p{L}+){0,3}|التاكد من(?: \\p{L}+){0,3}|(?:ي|ت)فحص (?:ال\\p{L}+ )?(?:\\p{L}+ ?){1,2}|(?:ي|ت)كون (?:\\p{L}+ ){1,4}(?:صحيحا?|صالحا?|صحيحه|صالحه|فريدا?|فريده|مطابقا?|مطابقه)|(?:ي|ت)(?:طابق|تطابق)(?: \\p{L}+){0,3}',
};
export const FAILURE: Pair = {
  en: "otherwise|or else|else|if (?:not|it is not|it does not|they do not)|invalid|incorrect|wrong|reject\\p{L}*|refus\\p{L}*|errors?|fail\\p{L}*|(?:does|do|is|are|did) ?n[o']t|cannot|already (?:used|exists?|registered|taken|in use)|declin\\p{L}*|denied|blocked|mismatch|expired|missing|unless|not (?:found|valid|match\\p{L}*|registered|accepted|allowed|saved|sent)|warning|(?:is|are) different|empty|unknown",
  ar: '(?:ال)?خطا|اخطاء?|(?:ي|ت)رفض|رفض|مرفوض(?:ه)?|غير (?:صحيح|صالح|مطابق|موجود|مسجل|متطابق|متوفر|مقبول)(?:ه)?|خاطي(?:ه)?|غلط|والا|(?:و)?الا (?:ف|ي|ت)\\p{L}+|اذا لم|اذا ما|اذا كان(?:ت)? غير|ان لم|لم (?:ي|ت)\\p{L}+|لا (?:ي|ت)\\p{L}+|ما (?:ي|ت)\\p{L}+|(?:ي|ت)فشل|فشل(?:ت)?|تعذر|(?:ي|ت)منع|مكرر(?:ه)?|مسجل(?:ه)? (?:مسبقا|من قبل)|مستخدم(?:ه)? من قبل|منته(?:ي|يه)|تنبيه|تحذير|وفي حال عدم|عند عدم|ناقص(?:ه)?|فارغ(?:ه)?|مختلف(?:ه)?',
};

export const ROLES: Pair = {
  en: 'admins?|administrators?|managers?|users?|customers?|clients?|buyers?|guests?|visitors?|doctors?|patients?|nurses?|teachers?|students?|parents?|guardians?|employees?|staff|agents?|drivers?|couriers?|owners?|supervisors?|hr|cashiers?|receptionists?|support team|team|members?|sellers?|merchants?|citizens?|residents?|applicants?|principals?|directors?|officers?|accountants?|editors?|reviewers?|operators?|recruiters?|holders?|subscribers?|tellers?|pharmacists?|finance|registrars?|librarians?|technicians?|coordinators?|assistants?|secretar(?:y|ies)|trainers?|coach(?:es)?|landlords?|moderators?|instructors?|engineers?|inspectors?|analysts?|approvers?|requesters?|shoppers?|vendors?|suppliers?|carriers?|riders?|donors?|volunteers?|organi[sz]ers?|attendees?|renters?|lecturers?|professors?|deans?|dispatchers?|waiters?|chefs?|brokers?|adjusters?|claimants?|insured|auditors?|candidates?|tenants?|hosts?|passengers?|clerks?|beneficiar(?:y|ies)|department|committee',
  ar: '(?:ل|ب)?(?:ال|لل)?(?:مدير|مشرف|مسوول|مستخدم|عميل|زاير|ضيف|طبيب|مريض|ممرض|معلم|طالب|موظف|سايق|مندوب|مالك|كاشير|عضو|بايع|تاجر|مواطن|مقيم|مراجع|محاسب|مدقق|مشغل|مشترك|صيدلي|مستفيد|متقدم|مرشح|مستاجر|نزيل|راكب|مودع|والد|اداري|دكتور|زبون|مشتري|سكرتير|محرر|وكيل|فني|مدرب|مفتش|مهندس|منسق|امين|متبرع|متطوع|منظم|حاضر|موجر|محاضر|عميد|نادل|طاه|وسيط|مسجل|ناقل|سائق|مرسل|مستلم|اب|ام)(?:ه|ين|ون|ات|ي|و|ا)?|(?:ل|ب)?(?:ال|لل)?(?:عملاء?|مدراء?|زوار|ضيوف|اطباء?|مرضي|طلاب|موظفو|اولياء? الامور|ولي الامر|ولي امر|بايعين|تجار|اعضاء?|نزلاء?|اداره|قسم \\p{L}+|لجنه|فريق \\p{L}+|موارد البشريه|حسابات)',
};
/** People decide these things; a requirement that leaves out who, leaves out who may not. */
export const BY_WHOM: Pair = {
  en: '(?:(?:can|may|could) (?:also )?(?:only )?be|(?:must|should|shall|has to|have to|needs? to|will) be) (?:approved|deleted|cancell?ed|edited|modified|changed|reviewed|assigned|rejected|exported|refunded|removed|updated|viewed|accessed|withdrawn|reversed|voided|restored|suspended|reset|unblocked|escalated|moved|merged|reopened|closed|archived|authori[sz]ed|signed|confirmed|overridden|adjusted|transferred|waived|published|corrected|printed|downloaded|unlocked|extended)|(?:is|are) (?:approved|reviewed|authori[sz]ed|signed)|(?:requires?|needs?) (?:an? |the )?(?:approval|authori[sz]ation|review|confirmation|permission)|(?:deleting|editing|changing|approving|exporting|viewing|cancell?ing) [^.,]{3,40} is (?:allowed|possible|permitted)',
  ar: '(?:يمكن|يجوز|يسمح ب|بالامكان|ممكن) (?:ال)?(?:اعتماد|الغاء?|حذف|تعديل|مراجعه|موافقه علي|تغيير|تصدير|اسناد|رفض|استرجاع|اعاده فتح|اغلاق|نقل|نشر|تمديد|طباعه|تحديث|ازاله|تصحيح|ايقاف|تفعيل|الاطلاع علي|استعراض)(?:ها|ه)?(?: \\p{L}+)?|(?:(?:يجب|لازم|ينبغي) (?:ان )?(?:يتم )?|يتم |تتم )(?:ال)?(?:اعتماد|موافقه علي|مراجعه|توقيع|تعميد)(?:ها|ه)?(?: \\p{L}+)?|(?:يحتاج|تحتاج|يتطلب|تتطلب|يستلزم)(?: \\p{L}+){0,2} (?:الي )?(?:ال)?(?:موافقه|اعتماد|مراجعه|تعميد|تصريح)',
};
export const BY: Pair = { en: 'by|from (?:the|a|an)|automatically|the system|self-service|anyone|everyone|nobody|no one', ar: 'من قبل|من طرف|بواسطه|عن طريق|تلقاييا|تلقايي|اليا|النظام|للجميع|لاحد|اي شخص|من (?:ال)?(?:مدير|مشرف|مسوول|اداره|ولي)' };

export const CONDITION: Pair = {
  en: 'if|when|after|before|unless|until|except|during|once|while|without|for (?:orders|amounts|items|customers|users)|over|under|above|below|within|on (?:weekends|holidays|fridays|weekdays|sundays|saturdays)|from',
  ar: 'اذا|عند|بعد|قبل|الا|حتي|خلال|لما|لو|اثناء|بدون|دون|في حال|ما لم|ما عدا|باستثناء|ايام|يوم|من|فوق|تحت',
};
