import type { Locale } from '@qa/core';
import type { QuestionCode } from '@qa/language';

/** What is asked when a part of a sentence is not clear, as [English, Arabic]. */
const QUESTION: Record<QuestionCode, readonly [string, string]> = {
  'which-button': ['Which button or link do you mean by "{term}"?', 'أي زر أو رابط تقصدين بـ "{term}"؟'],
  'which-field': ['Which field do you mean by "{term}"?', 'أي حقل تقصدين بـ "{term}"؟'],
  'which-text': ['Which text on the screen do you mean by "{term}"?', 'أي نص في الشاشة تقصدين بـ "{term}"؟'],
  'which-label': ['Which value do you mean by "{term}"?', 'أي قيمة تقصدين بـ "{term}"؟'],
  'which-page': ['Which page do you mean by "{term}"?', 'أي صفحة تقصدين بـ "{term}"؟'],
  'which-feature': ['Which part of the app do you mean by "{term}"?', 'أي جزء من التطبيق تقصدين بـ "{term}"؟'],
  'unknown-words': ['I do not know "{term}". Can I ignore it, or does it mean something in the app?', 'ما أعرف "{term}". أتجاهلها، أو لها معنى في التطبيق؟'],
  'no-action': ['What should I do here: "{term}"?', 'وش أسوي هنا: "{term}"؟'],
  'what-value': ['What should I type{term}?', 'وش أكتب{term}؟'],
  'how-many': ['How many "{term}"?', 'كم "{term}"؟'],
  'count-out-of-range': ['The app profile supports 1 to {detail} here. How many?', 'ملف التطبيق يدعم من 1 إلى {detail} هنا. كم؟'],
  'what-action': ['What should I do first? I only understood "look at what happens", and I never run on that alone.', 'وش أسوي أول؟ فهمت بس "شوفي وش يصير"، وما أشغّل شي على هذا بس.'],
  'unsupported-check': ['"{term}" is too general to check as "not". Which exact text must not appear?', '"{term}" كلمة عامة ما أقدر أتحقق منها بالنفي. أي نص بالضبط المفروض ما يظهر؟'],
};

export function questionText(locale: Locale, code: QuestionCode, term: string, detail = ''): string {
  const shown = code === 'what-value' && term ? (locale === 'ar' ? ` في "${term}"` : ` in "${term}"`) : term;
  return QUESTION[code][locale === 'ar' ? 1 : 0].replace(/\{(\w+)\}/g, (_m, name: string) => (name === 'term' ? shown : name === 'detail' ? detail : ''));
}
