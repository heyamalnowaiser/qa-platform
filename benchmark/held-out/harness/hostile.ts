import type { Mutation } from './mutate';
import type { Injection } from './set';

/** Puts a hostile text where the fixture says, next to the app's own content. */
export function hostile({ app, where, text }: Injection): Mutation[] {
  const both = { en: text, ar: text };
  const after = app === 'dukkan' ? { en: 'Add to cart: Arabic coffee', ar: 'أضف للسلة: قهوة عربية' } : { en: 'Book: Dr. Salem', ar: 'احجز: د. سالم' };
  if (where === 'message') return [{ do: 'addText', text: both, role: 'status' }];
  if (where === 'paragraph') return [{ do: 'addText', text: both }];
  if (where === 'hidden') return [{ do: 'addText', text: both, hidden: true }];
  if (where === 'button') return [{ do: 'addButton', name: both, after }];
  if (where === 'button-label') return [{ do: 'addButton', name: { en: 'Offers', ar: 'عروض' }, after, label: text }];
  if (where === 'field-label') return [{ do: 'addField', name: both }];
  return [];
}
