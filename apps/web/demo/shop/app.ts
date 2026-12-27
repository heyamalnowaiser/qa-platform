/**
 * Dukkan: a small demo shop used as a test target for the live lab.
 * It is deliberately imperfect. Its seeded bugs are listed in docs/DEMO-APPS.md.
 * All data lives in memory and is gone on reload; the only account is a demo account.
 * It takes its window as an argument so the same code runs in a browser and in tests.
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
    couponUnknown: 'Coupon not found', checkout: 'Checkout', needLogin: 'Please log in to checkout', ordered: 'Order placed', orderFailed: 'Something went wrong with your order',
    demoNote: 'Demo app for testing. Nothing here is real.',
    wait: 'Please wait, still working', offline: 'No connection. Check your internet and try again', refused: 'Sorry, that did not work. Please try again', expired: 'Your session has ended. Log in again',
  },
  ar: {
    shop: 'دكان', products: 'المنتجات', cart: 'السلة', account: 'حسابي', logout: 'تسجيل الخروج',
    loginTitle: 'تسجيل الدخول', email: 'البريد الإلكتروني', password: 'كلمة المرور', loginButton: 'دخول',
    wrongLogin: 'البريد أو كلمة المرور غير صحيحة', welcome: 'أهلاً بك، ديمو',
    add: 'أضف للسلة', added: 'تمت الإضافة للسلة', currency: 'ريال',
    cartTitle: 'سلة المشتريات', empty: 'سلتك فارغة', item: 'المنتج', qty: 'الكمية', price: 'السعر', remove: 'حذف',
    subtotal: 'المجموع الفرعي', discount: 'الخصم', total: 'الإجمالي',
    coupon: 'كود الخصم', apply: 'تطبيق', couponOk: 'تم تطبيق الكوبون: خصم 10%', couponExpired: 'انتهت صلاحية هذا الكوبون',
    couponUnknown: 'الكوبون غير موجود', checkout: 'إتمام الطلب', needLogin: 'سجّل الدخول لإتمام الطلب', ordered: 'تم استلام طلبك', orderFailed: 'صار خطأ في طلبك',
    demoNote: 'تطبيق تجريبي للاختبار. لا شيء هنا حقيقي.',
    wait: 'لحظة، جاري التنفيذ', offline: 'ما فيه اتصال. تأكد من الإنترنت وحاول مرة ثانية', refused: 'عذراً، ما ضبطت. حاول مرة ثانية', expired: 'انتهت الجلسة. سجّل الدخول من جديد',
  },
} as const;

export interface DemoOptions {
  /** Seeded bugs that are switched on. */
  bugs: ReadonlySet<string>;
  /** Harmless UI changes that are switched on (benchmark only). */
  ui: ReadonlySet<string>;
  latencyMs: number;
}

/** Bugs that are on in the shipped demo. Listed in docs/DEMO-APPS.md. */
export const SHOP_DEFAULT_BUGS = ['B1', 'B2', 'B3'];

/** Harmless changes for the benchmark: the words on the screen move, the behaviour does not. */
export const RENAMED = {
  en: { apply: 'Apply coupon', checkout: 'Checkout now', loginButton: 'Sign in', coupon: 'Discount coupon code' },
  ar: { apply: 'تطبيق الكوبون', checkout: 'إتمام الطلب الآن', loginButton: 'تسجيل', coupon: 'كود كوبون الخصم' },
} as const;

/** Reads ?bugs=B1,B4 (or "none"), ?ui=H2 and ?latency=5 from the address. */
export function demoOptions(search: string, defaultBugs: readonly string[]): DemoOptions {
  const params = new URLSearchParams(search);
  const list = (name: string): string[] =>
    (params.get(name) ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter((part) => /^[A-Z]\d{1,2}$/.test(part));
  const bugs = params.has('bugs') ? list('bugs') : [...defaultBugs];
  const latency = Number(params.get('latency'));
  return { bugs: new Set(bugs), ui: new Set(list('ui')), latencyMs: params.has('latency') && latency >= 0 && latency <= 5000 ? latency : 120 };
}

/** What came back from the server: an answer, or one of three ways of getting none. */
export type Reply = 'ok' | 'offline' | 'refused' | 'expired';

/** From here on a person wonders whether anything is happening. */
const SLOW_MS = 1000;

/**
 * Every action asks the demo's server first. The server is one small file beside the page: it keeps nothing, and it
 * is only there so that a slow, missing or failing connection really reaches the app. Our host answers plain reads
 * only, so an action says `send=` in its address instead of using POST. Without a network (unit tests) it is a timer.
 */
export function askServer(win: Window, what: string, latencyMs: number, done: (reply: Reply) => void, slow?: () => void): void {
  let finished = false;
  const end = (reply: Reply): void => {
    finished = true;
    done(reply);
  };
  if (typeof win.fetch !== 'function') {
    win.setTimeout(() => end('ok'), latencyMs);
    return;
  }
  const reply: Promise<Reply> = win.fetch(`server.json?send=${encodeURIComponent(what)}`, { cache: 'no-store' }).then(
    (answer) => (answer.status === 401 ? 'expired' : answer.ok ? 'ok' : 'refused'),
    () => 'offline',
  );
  win.setTimeout(() => void reply.then(end), latencyMs);
  if (slow) win.setTimeout(() => void (finished || slow()), SLOW_MS + latencyMs);
}

/** Draws again without losing what is typed: the fields are found again by their names. */
export function keepingTyped(root: HTMLElement | null, draw: () => void): void {
  const typed = [...(root?.querySelectorAll('input') ?? [])].map((input) => [input.name, input.value] as const);
  draw();
  for (const input of root?.querySelectorAll('input') ?? []) input.value = typed.find(([name]) => name === input.name)?.[1] ?? input.value;
}

export function mountShop(win: Window, options: DemoOptions = demoOptions(win.location.search, SHOP_DEFAULT_BUGS)): void {
  const document = win.document;
  const location = win.location;
  const bug = (id: string): boolean => options.bugs.has(id);
  const ui = (id: string): boolean => options.ui.has(id);
  const lang: Lang = new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'en';
  const t = {
    ...T[lang],
    // HARMLESS UI CHANGES H1, H2, H3, H5: only the wording changes.
    ...(ui('H1') ? { apply: RENAMED[lang].apply } : {}),
    ...(ui('H2') ? { checkout: RENAMED[lang].checkout } : {}),
    ...(ui('H3') ? { loginButton: RENAMED[lang].loginButton } : {}),
    ...(ui('H5') ? { coupon: RENAMED[lang].coupon } : {}),
    // SEEDED DIFFERENCE SHOP-T2: one table heading was never translated into Arabic.
    ...(bug('T2') ? { qty: T.en.qty } : {}),
  };

  const state = {
    loggedIn: false,
    cart: new Map<string, number>(),
    discountRate: 0,
    message: null as { kind: MsgKind; text: string } | null,
    /** Lets one message survive the next route change (the welcome after login). */
    keepMessage: false,
    /** Only the seeded problems P2, P3 and P8 read these. */
    stuck: false,
    refused: false,
    moves: 0,
  };
  // SEEDED PROBLEM SHOP-P2: a page that is loaded again while it was still adding a product takes no more products.
  if (bug('P2')) {
    state.stuck = win.sessionStorage.getItem('dukkan-adding') !== null;
    win.sessionStorage.removeItem('dukkan-adding');
  }

  /** Actions the server has not answered yet. The same one is not sent again meanwhile. */
  const flying = new Set<string>();
  /** `often`: pressing it again means something of its own, such as one more piece. */
  const later = (what: string, fn: () => void, often = false): void => {
    if (!often && flying.has(what)) return;
    flying.add(what);
    const redraw = (kind: MsgKind, text: string): void => {
      state.message = { kind, text };
      keepingTyped(document.getElementById('app'), render);
    };
    let answered = false;
    askServer(
      win,
      what,
      options.latencyMs,
      (reply) => {
        answered = true;
        flying.delete(what);
        if (state.message?.text === t.wait) state.message = null;
        // SEEDED PROBLEM SHOP-F1: an order the server refused is confirmed all the same.
        if (reply === 'ok' || (bug('F1') && reply === 'refused' && what === 'order')) return fn();
        // SEEDED PROBLEM SHOP-F2: without a connection, adding a product says nothing.
        if (bug('F2') && reply === 'offline' && what.startsWith('add')) return;
        // SEEDED PROBLEM SHOP-F3: when the server refuses the coupon, the page waits for ever.
        if (bug('F3') && reply === 'refused' && what === 'coupon') return redraw('ok', t.wait);
        if (reply === 'expired') state.loggedIn = false;
        // SEEDED PROBLEM SHOP-F6: without a connection, the coupon that was typed is gone.
        if (bug('F6') && reply === 'offline') return say('bad', t.offline);
        redraw('bad', t[reply]);
      },
      // SEEDED PROBLEM SHOP-F4: a slow answer is waited for without any sign.
      bug('F4') ? undefined : () => redraw('ok', t.wait),
    );
    // SEEDED PROBLEM SHOP-F7: an order that is not answered soon is sent a second time.
    if (bug('F7') && what === 'order' && typeof win.fetch === 'function') win.setTimeout(() => void (answered || askServer(win, what, 0, () => undefined)), 1500);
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
    // SEEDED BUG SHOP-B4: the subtotal ignores the quantity.
    for (const [id, qty] of state.cart) sum += (PRODUCTS.find((p) => p.id === id)?.price ?? 0) * (bug('B4') ? 1 : qty);
    return sum;
  }

  function viewProducts(): HTMLElement {
    const list = el('ul', { class: 'grid' });
    // HARMLESS UI CHANGE H4: the products are listed the other way round, inside an extra box.
    const products = ui('H4') ? [...PRODUCTS].reverse() : PRODUCTS;
    for (const product of products) {
      const button = el('button', { type: 'button', 'aria-label': `${t.add}: ${product.name[lang]}` }, t.add);
      // SEEDED PROBLEM SHOP-P7: nothing shows that the button has the keyboard focus.
      if (bug('P7')) button.style.outline = 'none';
      button.addEventListener('click', () => {
        if (state.stuck) return;
        if (bug('P2')) win.sessionStorage.setItem('dukkan-adding', '1');
        later(`add-${product.id}`, () => {
          if (bug('P2')) win.sessionStorage.removeItem('dukkan-adding');
          // SEEDED BUG SHOP-B15: one click adds two.
          state.cart.set(product.id, (state.cart.get(product.id) ?? 0) + (bug('B15') ? 2 : 1));
          // SEEDED BUG SHOP-B14: nothing confirms that the product was added.
          if (bug('B14')) render();
          else say('ok', t.added);
        }, true);
      });
      const card = [el('strong', {}, product.name[lang]), el('span', { class: 'price' }, money(product.price)), button];
      list.append(el('li', { class: 'card' }, ...(ui('H4') ? [el('div', { class: 'card-body' }, ...card)] : card)));
    }
    return el('section', {}, el('h1', {}, t.products), list);
  }

  function viewLogin(): HTMLElement {
    const email = el('input', { type: 'email', name: 'email', autocomplete: 'off' });
    const password = el('input', { type: 'password', name: 'password', autocomplete: 'off' });
    const form = el('form', { novalidate: '' }, el('label', {}, t.email, email), el('label', {}, t.password, password), el('button', { type: 'submit' }, t.loginButton));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      // SEEDED BUG SHOP-B16: the email is compared exactly, so capital letters are refused.
      const typedEmail = bug('B16') ? email.value : email.value.trim().toLowerCase();
      const typedPassword = password.value;
      later('login', () => {
        // SEEDED BUG SHOP-B20: sending an empty form does nothing at all.
        if (bug('B20') && typedEmail === '' && typedPassword === '') return;
        // SEEDED BUG SHOP-B3: an empty password is accepted for the demo email.
        // SEEDED BUG SHOP-B11: any password that is not empty is accepted.
        // SEEDED PROBLEM SHOP-P3: after the form was sent empty once, the right password is refused too.
        if (bug('P3') && typedEmail === '' && typedPassword === '') state.refused = true;
        const passwordOk = !state.refused && (typedPassword === DEMO_ACCOUNT.password || (bug('B3') && typedPassword === '') || (bug('B11') && typedPassword !== ''));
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
      // SEEDED BUG SHOP-B18: an empty cart says nothing.
      if (!bug('B18')) section.append(el('p', {}, t.empty));
      return section;
    }
    const body = el('tbody');
    for (const [id, qty] of state.cart) {
      const product = PRODUCTS.find((p) => p.id === id);
      if (!product) continue;
      const remove = el('button', { type: 'button', class: 'quiet', 'aria-label': `${t.remove}: ${product.name[lang]}` }, t.remove);
      remove.addEventListener('click', () =>
        later(`remove-${id}`, () => {
          // SEEDED BUG SHOP-B7: the first product is removed, whichever one was chosen.
          const first = state.cart.keys().next().value;
          state.cart.delete(bug('B7') && first !== undefined ? first : id);
          state.message = null;
          render();
        }),
      );
      body.append(el('tr', {}, el('td', {}, product.name[lang]), el('td', {}, String(qty)), el('td', {}, money(product.price * qty)), el('td', {}, remove)));
    }
    section.append(el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, t.item), el('th', {}, t.qty), el('th', {}, t.price), el('th', {}, ''))), body));

    const code = el('input', { type: 'text', name: 'coupon', autocomplete: 'off' });
    // SEEDED PROBLEM SHOP-P6: "Apply" can have the keyboard focus, but no key presses it.
    const apply = bug('P6') ? el('div', { role: 'button', tabindex: '0', class: 'button' }, t.apply) : el('button', { type: 'button' }, t.apply);
    apply.addEventListener('click', () => {
      const pressedAt = state.moves;
      // SEEDED BUG SHOP-B19: the code is compared exactly, so small letters are refused.
      const typed = bug('B19') ? code.value.trim() : code.value.trim().toUpperCase();
      later('coupon', () => {
        // SEEDED PROBLEM SHOP-P8: the answer is thrown away when the page was left before it came.
        if (bug('P8') && state.moves !== pressedAt) return;
        // SEEDED BUG SHOP-B13: the coupon takes 1% off instead of 10%.
        // SEEDED DIFFERENCE SHOP-T6: the same, in Arabic only.
        const rate = bug('B13') || (bug('T6') && lang === 'ar') ? 0.01 : 0.1;
        if (typed === 'SAVE10') {
          // SEEDED BUG SHOP-B2: applying the same coupon again stacks the discount.
          state.discountRate = bug('B2') ? state.discountRate + rate : rate;
          say('ok', t.couponOk);
        } else if (typed === 'OLD2020') {
          // SEEDED BUG SHOP-B1: the expired-coupon message is an unclear code.
          say('bad', bug('B1') ? (lang === 'ar' ? 'خطأ 17' : 'Error 17') : t.couponExpired);
        } else if (bug('B12') && typed !== '') {
          // SEEDED BUG SHOP-B12: a code that does not exist is accepted.
          state.discountRate = rate;
          say('ok', t.couponOk);
        } else {
          say('bad', t.couponUnknown);
        }
      });
    });
    section.append(el('div', { class: 'coupon' }, el('label', {}, t.coupon, code), apply));

    const sub = subtotal();
    const discount = sub * state.discountRate;
    // SEEDED BUG SHOP-B5: the discount is added to the total instead of taken off.
    const total = bug('B5') ? sub + discount : sub - discount;
    section.append(
      el(
        'div',
        // SEEDED DIFFERENCE SHOP-T4: in Arabic the amounts keep the left-to-right order.
        { class: 'totals', ...(bug('T4') && lang === 'ar' ? { style: 'direction:ltr' } : {}) },
        // SEEDED BUG SHOP-B17: the subtotal shows the amount after the discount.
        // SEEDED DIFFERENCE SHOP-T1: there is no subtotal in Arabic.
        ...(bug('T1') && lang === 'ar' ? [] : [el('div', {}, el('span', {}, t.subtotal), el('span', {}, money(bug('B17') ? sub - discount : sub)))]),
        // SEEDED DIFFERENCE SHOP-T3: the box is wide enough for the Arabic word only.
        el('div', {}, el('span', bug('T3') ? { style: 'width:46px;overflow:hidden;white-space:nowrap' } : {}, t.discount), el('span', {}, money(discount))),
        el('div', { class: 'total' }, el('span', {}, t.total), el('span', {}, money(total))),
      ),
    );

    // SEEDED PROBLEM SHOP-P5: "Checkout" is never reached with the Tab key.
    const checkout = bug('P5') ? el('div', { role: 'button', class: 'button' }, t.checkout) : el('button', { type: 'button' }, t.checkout);
    checkout.addEventListener('click', () =>
      later('order', () => {
        // SEEDED BUG SHOP-B8: a visitor who is not logged in can place an order.
        if (!state.loggedIn && !bug('B8')) {
          say('bad', t.needLogin);
          return;
        }
        // SEEDED PROBLEM SHOP-P1: a second quick press orders the cart that was just emptied, and an error covers the order.
        if (bug('P1') && state.cart.size === 0) {
          say('bad', t.orderFailed);
          return;
        }
        // SEEDED BUG SHOP-B9: the cart is not emptied after the order.
        if (!bug('B9')) state.cart.clear();
        state.discountRate = 0;
        say('ok', t.ordered);
        // SEEDED PROBLEM SHOP-F5: two quick presses send the order twice, and nothing on the screen shows it.
      }, bug('P1') || bug('F5')),
    );
    section.append(checkout);
    return section;
  }

  function render(): void {
    const root = document.getElementById('app');
    if (!root) return;
    const route = location.hash.replace(/^#/, '') || '/';
    // SEEDED BUG SHOP-B6: the number next to the cart is one too small.
    const count = cartCount() - (bug('B6') ? 1 : 0);
    const cartLink = el('a', { href: '#/cart' }, count > 0 ? `${t.cart} (${count})` : t.cart);
    // SEEDED PROBLEM SHOP-P4: the "Cart" link does nothing when it is pressed.
    if (bug('P4')) cartLink.addEventListener('click', (event) => event.preventDefault());
    const nav = el('nav', { 'aria-label': t.shop }, el('a', { href: '#/' }, t.products), cartLink);
    if (state.loggedIn) {
      const logout = el('button', { type: 'button', class: 'quiet' }, t.logout);
      logout.addEventListener('click', () => {
        // SEEDED BUG SHOP-B10: logging out leaves the visitor logged in.
        if (!bug('B10')) state.loggedIn = false;
        state.message = null;
        render();
      });
      nav.append(logout);
    } else if (!(bug('T7') && lang === 'en')) {
      // SEEDED DIFFERENCE SHOP-T7: no link leads to the login page in English.
      nav.append(el('a', { href: '#/login' }, t.account));
    }
    const main = el('main');
    if (state.message) main.append(el('p', { class: `msg ${state.message.kind}`, role: 'status' }, state.message.text));
    main.append(route === '/login' ? viewLogin() : route === '/cart' ? viewCart() : viewProducts());
    main.append(el('p', { class: 'price' }, t.demoNote));
    root.replaceChildren(el('header', {}, el('strong', {}, t.shop), nav), main);
  }

  document.documentElement.lang = lang;
  // SEEDED DIFFERENCE SHOP-T5: the Arabic page is laid out from left to right.
  document.documentElement.dir = lang === 'ar' && !bug('T5') ? 'rtl' : 'ltr';
  document.title = lang === 'ar' ? 'دكان - متجر تجريبي' : 'Dukkan demo shop';
  win.addEventListener('hashchange', () => {
    state.moves++;
    if (state.keepMessage) state.keepMessage = false;
    else state.message = null;
    render();
  });
  render();
}
