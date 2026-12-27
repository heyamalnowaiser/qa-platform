/**
 * "Masar": a tiny app that sells bus tickets, written for Stage 10 only to look for general causes of known gaps.
 * It is a test target in memory, never shipped to the site and no part of the benchmark. Its faults are switched on
 * with ?bugs=G1 and described in ./cases.ts. "Do not fix" them.
 */
type Lang = 'en' | 'ar';

const TRIPS = [
  { id: 'jeddah', price: 80, name: { en: 'Jeddah', ar: 'جدة' } },
  { id: 'abha', price: 95, name: { en: 'Abha', ar: 'أبها' } },
  { id: 'tabuk', price: 110, name: { en: 'Tabuk', ar: 'تبوك' } },
] as const;

const T = {
  en: {
    app: 'Masar', trips: 'Trips', basket: 'Basket', enter: 'Enter', leave: 'Leave', help: 'Help',
    phone: 'Phone', password: 'Password', enterButton: 'Continue', wrong: 'The phone or the password is wrong', hello: 'Good to see you, Noura',
    pick: 'Pick', picked: 'Ticket picked', drop: 'Drop', dropped: 'Ticket dropped', currency: 'SAR',
    none: 'No tickets here yet', fees: 'Fees', saving: 'Saving', due: 'Amount due', tickets: 'Tickets',
    voucher: 'Voucher', use: 'Use voucher', used: 'Voucher accepted: 25% off', old: 'This voucher is over', unknown: 'No such voucher',
    empty: 'Empty the basket', emptied: 'The basket is empty now', pay: 'Pay', paid: 'Your tickets are booked', first: 'Enter first to pay',
    helpTitle: 'How can we help?', helpText: 'Call 8001 at any hour', tripsTitle: 'Where to?', basketTitle: 'Your tickets', enterTitle: 'Your account',
  },
  ar: {
    app: 'مسار', trips: 'الرحلات', basket: 'تذاكري', enter: 'دخول العملاء', leave: 'خروج', help: 'المساعدة',
    phone: 'الجوال', password: 'كلمة المرور', enterButton: 'متابعة', wrong: 'الجوال أو كلمة المرور غير صحيحة', hello: 'حياك الله يا نورة',
    pick: 'اختر', picked: 'تم اختيار التذكرة', drop: 'إزالة', dropped: 'تمت إزالة التذكرة', currency: 'ريال',
    none: 'ما فيه تذاكر إلى الآن', fees: 'الرسوم', saving: 'التخفيض', due: 'المبلغ المستحق', tickets: 'عدد التذاكر',
    voucher: 'القسيمة', use: 'استخدم القسيمة', used: 'قبلنا القسيمة: خصم 25%', old: 'هذه القسيمة منتهية', unknown: 'لا توجد قسيمة بهذا الرقم',
    empty: 'إفراغ التذاكر', emptied: 'صارت التذاكر فارغة', pay: 'ادفع', paid: 'تم حجز تذاكرك', first: 'ادخل أولاً حتى تدفع',
    helpTitle: 'كيف نساعدك؟', helpText: 'اتصل على 8001 في أي وقت', tripsTitle: 'إلى أين؟', basketTitle: 'التذاكر المختارة', enterTitle: 'حساب العميل',
  },
} as const;

export function mountMasar(win: Window): void {
  const { document, location } = win;
  const params = new URLSearchParams(location.search);
  const bugs = new Set((params.get('bugs') ?? '').split(','));
  const bug = (id: string): boolean => bugs.has(id);
  const lang: Lang = params.get('lang') === 'ar' ? 'ar' : 'en';
  const t = T[lang];
  const wait = Number(params.get('latency') ?? 40);
  const state = { inside: false, picked: new Set<string>(), rate: 0, message: '', keep: false };

  const el = (tag: string, props: Record<string, string> = {}, ...children: Array<Node | string>): HTMLElement => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
    node.append(...children);
    return node;
  };
  const later = (work: () => void): void => void win.setTimeout(work, wait);
  const say = (text: string): void => {
    state.message = text;
    draw();
  };
  const button = (name: string, press: () => void, label?: string): HTMLElement => {
    const node = el('button', { type: 'button', ...(label ? { 'aria-label': label } : {}) }, name);
    node.addEventListener('click', press);
    return node;
  };
  const money = (value: number): string => `${Math.round(value * 100) / 100} ${t.currency}`;

  function trips(): HTMLElement[] {
    const list = TRIPS.map((trip) =>
      el('li', {}, el('b', {}, trip.name[lang]), el('i', {}, money(trip.price)), button(t.pick, () => {
        // G6: one of the buttons does nothing.
        if (bug('G6') && trip.id === 'abha') return;
        later(() => {
          state.picked.add(trip.id);
          // G5: one of the buttons answers with the words of another action.
          say(bug('G5') && trip.id === 'abha' ? t.dropped : t.picked);
        });
      }, `${t.pick}: ${trip.name[lang]}`)),
    );
    return [el('h1', {}, t.tripsTitle), el('ul', {}, ...list)];
  }

  function enter(): HTMLElement[] {
    const phone = el('input', { name: 'phone', type: 'text' }) as HTMLInputElement;
    const password = el('input', { name: 'password', type: 'password' }) as HTMLInputElement;
    const form = el('form', {}, el('label', {}, t.phone, phone), el('label', {}, t.password, password), el('button', { type: 'submit' }, t.enterButton));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const right = phone.value.replace(/\s/g, '') === '0555000111' && password.value === 'masar-77';
      later(() => {
        // G7: a refused sign-in is answered with the words of the voucher.
        if (!right) return say(bug('G7') ? t.unknown : t.wrong);
        state.inside = true;
        state.message = t.hello;
        state.keep = true;
        location.hash = '#/';
        draw();
      });
    });
    return [el('h1', {}, t.enterTitle), form];
  }

  function basket(): HTMLElement[] {
    // G8: the page has lost its heading.
    const title = bug('G8') ? [] : [el('h1', {}, t.basketTitle)];
    if (state.picked.size === 0) return [...title, el('p', {}, t.none)];
    const mine = TRIPS.filter((trip) => state.picked.has(trip.id));
    const fees = mine.reduce((sum, trip) => sum + trip.price, 0);
    const saving = fees * state.rate;
    const row = (label: string, value: string): HTMLElement => el('div', {}, el('span', {}, label), el('span', {}, value));
    const code = el('input', { name: 'voucher', type: 'text' }) as HTMLInputElement;
    const pay = button(t.pay, () => {
      // G3: the press ends in an error inside the app.
      if (bug('G3')) throw new Error('order is not a function');
      later(() => {
        if (!state.inside) return say(t.first);
        state.picked.clear();
        state.rate = 0;
        // G11: a booking is answered with the words for one picked ticket.
        say(bug('G11') ? t.picked : t.paid);
      });
    });
    // G1: a signed-in customer cannot press "Pay".
    if (bug('G1') && state.inside) pay.setAttribute('disabled', '');
    return [
      ...title,
      el('table', {}, el('tbody', {}, ...mine.map((trip) => el('tr', {}, el('td', {}, trip.name[lang]), el('td', {}, money(trip.price)), el('td', {}, button(t.drop, () => later(() => {
        state.picked.delete(trip.id);
        say(t.dropped);
      }), `${t.drop}: ${trip.name[lang]}`)))))),
      // G10: this button does nothing.
      button(t.empty, () => bug('G10') ? undefined : later(() => {
        state.picked.clear();
        say(t.emptied);
      })),
      el('section', {}, el('label', {}, t.voucher, code), button(t.use, () => {
        const typed = code.value.trim().toUpperCase();
        later(() => {
          if (typed === 'BUS25') state.rate = 0.25;
          say(typed === 'BUS25' ? t.used : typed === 'BUS00' ? t.old : t.unknown);
        });
      })),
      row(t.tickets, String(mine.length)),
      row(t.fees, money(fees)),
      row(t.saving, money(saving)),
      // G9: the label stands there without its value.
      row(t.due, bug('G9') ? '' : money(fees - saving)),
      pay,
    ];
  }

  // G12: the page has its heading and nothing else.
  const help = (): HTMLElement[] => [el('h1', {}, t.helpTitle), ...(bug('G12') ? [] : [el('p', {}, t.helpText)])];

  function draw(): void {
    const root = document.getElementById('app');
    if (!root) return;
    // G2: the page stays empty for a signed-in customer.
    if (bug('G2') && state.inside) {
      root.replaceChildren();
      return;
    }
    const route = location.hash.replace(/^#/, '') || '/';
    const count = state.picked.size;
    // G4: the link of the basket opens the help page.
    const nav = el('nav', {}, el('a', { href: '#/' }, t.trips), el('a', { href: bug('G4') ? '#/help' : '#/basket' }, count > 0 ? `${t.basket} (${count})` : t.basket), el('a', { href: '#/help' }, t.help));
    nav.append(state.inside ? button(t.leave, () => {
      state.inside = false;
      state.message = '';
      draw();
    }) : el('a', { href: '#/enter' }, t.enter));
    const page = route === '/enter' ? enter() : route === '/basket' ? basket() : route === '/help' ? help() : trips();
    root.replaceChildren(nav, ...(state.message ? [el('p', { role: 'status' }, state.message)] : []), ...page);
  }

  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t.app;
  win.addEventListener('hashchange', () => {
    if (state.keep) state.keep = false;
    else state.message = '';
    draw();
  });
  draw();
}
