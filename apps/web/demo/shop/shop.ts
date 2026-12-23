/**
 * Dukkan: a small demo shop used as a test target for the live lab.
 * It is deliberately imperfect. Its seeded bugs are listed in docs/DEMO-APPS.md.
 * All data lives in memory and is gone on reload; the only account is a demo account.
 */

type Lang = 'en' | 'ar';
type MsgKind = 'ok' | 'bad';

interface Product {
  id: string;
  price: number;
  name: Record<Lang, string>;
}

const PRODUCTS: Product[] = [
  { id: 'coffee', price: 45, name: { en: 'Arabic coffee', ar: 'قهوة عربية' } },
  { id: 'dates', price: 60, name: { en: 'Dates box', ar: 'علبة تمر' } },
  { id: 'saffron', price: 120, name: { en: 'Saffron', ar: 'زعفران' } },
  { id: 'cardamom', price: 35, name: { en: 'Cardamom', ar: 'هيل' } },
];

const DEMO_ACCOUNT = { email: 'demo@shop.test', password: 'demo1234' };

const T = {
  en: {
    shop: 'Dukkan', products: 'Products', cart: 'Cart', account: 'Account', logout: 'Log out',
    loginTitle: 'Log in', email: 'Email', password: 'Password', loginButton: 'Log in',
    wrongLogin: 'Wrong email or password', welcome: 'Welcome, Demo',
    add: 'Add to cart', added: 'Added to cart', currency: 'SAR',
    cartTitle: 'Your cart', empty: 'Your cart is empty', item: 'Item', qty: 'Qty', price: 'Price', remove: 'Remove',
    subtotal: 'Subtotal', discount: 'Discount', total: 'Total',
    coupon: 'Coupon code', apply: 'Apply', couponOk: 'Coupon applied: 10% off', couponExpired: 'This coupon has expired',
    couponUnknown: 'Coupon not found', checkout: 'Checkout', needLogin: 'Please log in to checkout', ordered: 'Order placed',
    demoNote: 'Demo app for testing. Nothing here is real.',
  },
  ar: {
    shop: 'دكان', products: 'المنتجات', cart: 'السلة', account: 'حسابي', logout: 'تسجيل الخروج',
    loginTitle: 'تسجيل الدخول', email: 'البريد الإلكتروني', password: 'كلمة المرور', loginButton: 'دخول',
    wrongLogin: 'البريد أو كلمة المرور غير صحيحة', welcome: 'أهلاً بك، ديمو',
    add: 'أضف للسلة', added: 'تمت الإضافة للسلة', currency: 'ريال',
    cartTitle: 'سلة المشتريات', empty: 'سلتك فارغة', item: 'المنتج', qty: 'الكمية', price: 'السعر', remove: 'حذف',
    subtotal: 'المجموع الفرعي', discount: 'الخصم', total: 'الإجمالي',
    coupon: 'كود الخصم', apply: 'تطبيق', couponOk: 'تم تطبيق الكوبون: خصم 10%', couponExpired: 'انتهت صلاحية هذا الكوبون',
    couponUnknown: 'الكوبون غير موجود', checkout: 'إتمام الطلب', needLogin: 'سجّل الدخول لإتمام الطلب', ordered: 'تم استلام طلبك',
    demoNote: 'تطبيق تجريبي للاختبار. لا شيء هنا حقيقي.',
  },
} as const;

const lang: Lang = new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'en';
const t = T[lang];

const state = {
  loggedIn: false,
  cart: new Map<string, number>(),
  discountRate: 0,
  message: null as { kind: MsgKind; text: string } | null,
  /** Lets one message survive the next route change (the welcome after login). */
  keepMessage: false,
};

const LATENCY_MS = 120;
const later = (fn: () => void): void => {
  setTimeout(fn, LATENCY_MS);
};

function money(amount: number): string {
  return `${Number.isInteger(amount) ? amount : amount.toFixed(2)} ${t.currency}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, ...children: Array<Node | string>): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

function say(kind: MsgKind, text: string): void {
  state.message = { kind, text };
  render();
}

function cartCount(): number {
  let count = 0;
  for (const qty of state.cart.values()) count += qty;
  return count;
}

function subtotal(): number {
  let sum = 0;
  for (const [id, qty] of state.cart) sum += (PRODUCTS.find((p) => p.id === id)?.price ?? 0) * qty;
  return sum;
}

function viewProducts(): HTMLElement {
  const list = el('ul', { class: 'grid' });
  for (const product of PRODUCTS) {
    const button = el('button', { type: 'button', 'aria-label': `${t.add}: ${product.name[lang]}` }, t.add);
    button.addEventListener('click', () =>
      later(() => {
        state.cart.set(product.id, (state.cart.get(product.id) ?? 0) + 1);
        say('ok', t.added);
      }),
    );
    list.append(el('li', { class: 'card' }, el('strong', {}, product.name[lang]), el('span', { class: 'price' }, money(product.price)), button));
  }
  return el('section', {}, el('h1', {}, t.products), list);
}

function viewLogin(): HTMLElement {
  const email = el('input', { type: 'email', name: 'email', autocomplete: 'off' });
  const password = el('input', { type: 'password', name: 'password', autocomplete: 'off' });
  const form = el('form', { novalidate: '' }, el('label', {}, t.email, email), el('label', {}, t.password, password), el('button', { type: 'submit' }, t.loginButton));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const typedEmail = email.value.trim().toLowerCase();
    const typedPassword = password.value;
    later(() => {
      // SEEDED BUG SHOP-B3: an empty password is accepted for the demo email.
      const passwordOk = typedPassword === DEMO_ACCOUNT.password || typedPassword === '';
      if (typedEmail === DEMO_ACCOUNT.email && passwordOk) {
        state.loggedIn = true;
        state.message = { kind: 'ok', text: t.welcome };
        state.keepMessage = true;
        location.hash = '#/';
        render();
      } else {
        say('bad', t.wrongLogin);
      }
    });
  });
  return el('section', {}, el('h1', {}, t.loginTitle), form);
}

function viewCart(): HTMLElement {
  const section = el('section', {}, el('h1', {}, t.cartTitle));
  if (state.cart.size === 0) {
    section.append(el('p', {}, t.empty));
    return section;
  }
  const body = el('tbody');
  for (const [id, qty] of state.cart) {
    const product = PRODUCTS.find((p) => p.id === id);
    if (!product) continue;
    const remove = el('button', { type: 'button', class: 'quiet', 'aria-label': `${t.remove}: ${product.name[lang]}` }, t.remove);
    remove.addEventListener('click', () =>
      later(() => {
        state.cart.delete(id);
        state.message = null;
        render();
      }),
    );
    body.append(el('tr', {}, el('td', {}, product.name[lang]), el('td', {}, String(qty)), el('td', {}, money(product.price * qty)), el('td', {}, remove)));
  }
  section.append(el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, t.item), el('th', {}, t.qty), el('th', {}, t.price), el('th', {}, ''))), body));

  const code = el('input', { type: 'text', name: 'coupon', autocomplete: 'off' });
  const apply = el('button', { type: 'button' }, t.apply);
  apply.addEventListener('click', () => {
    const typed = code.value.trim().toUpperCase();
    later(() => {
      if (typed === 'SAVE10') {
        // SEEDED BUG SHOP-B2: applying the same coupon again stacks the discount.
        state.discountRate += 0.1;
        say('ok', t.couponOk);
      } else if (typed === 'OLD2020') {
        // SEEDED BUG SHOP-B1: the expired-coupon message is an unclear code.
        say('bad', lang === 'ar' ? 'خطأ 17' : 'Error 17');
      } else {
        say('bad', t.couponUnknown);
      }
    });
  });
  section.append(el('div', { class: 'coupon' }, el('label', {}, t.coupon, code), apply));

  const sub = subtotal();
  const discount = sub * state.discountRate;
  section.append(
    el(
      'div',
      { class: 'totals' },
      el('div', {}, el('span', {}, t.subtotal), el('span', {}, money(sub))),
      el('div', {}, el('span', {}, t.discount), el('span', {}, money(discount))),
      el('div', { class: 'total' }, el('span', {}, t.total), el('span', {}, money(sub - discount))),
    ),
  );

  const checkout = el('button', { type: 'button' }, t.checkout);
  checkout.addEventListener('click', () =>
    later(() => {
      if (!state.loggedIn) {
        say('bad', t.needLogin);
        return;
      }
      state.cart.clear();
      state.discountRate = 0;
      say('ok', t.ordered);
    }),
  );
  section.append(checkout);
  return section;
}

function render(): void {
  const root = document.getElementById('app');
  if (!root) return;
  const route = location.hash.replace(/^#/, '') || '/';
  const count = cartCount();
  const nav = el(
    'nav',
    { 'aria-label': t.shop },
    el('a', { href: '#/' }, t.products),
    el('a', { href: '#/cart' }, count > 0 ? `${t.cart} (${count})` : t.cart),
  );
  if (state.loggedIn) {
    const logout = el('button', { type: 'button', class: 'quiet' }, t.logout);
    logout.addEventListener('click', () => {
      state.loggedIn = false;
      state.message = null;
      render();
    });
    nav.append(logout);
  } else {
    nav.append(el('a', { href: '#/login' }, t.account));
  }
  const main = el('main');
  if (state.message) main.append(el('p', { class: `msg ${state.message.kind}`, role: 'status' }, state.message.text));
  main.append(route === '/login' ? viewLogin() : route === '/cart' ? viewCart() : viewProducts());
  main.append(el('p', { class: 'price' }, t.demoNote));
  root.replaceChildren(el('header', {}, el('strong', {}, t.shop), nav), main);
}

document.documentElement.lang = lang;
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
document.title = lang === 'ar' ? 'دكان - متجر تجريبي' : 'Dukkan demo shop';
window.addEventListener('hashchange', () => {
  if (state.keepMessage) state.keepMessage = false;
  else state.message = null;
  render();
});
render();
