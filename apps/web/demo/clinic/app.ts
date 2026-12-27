/**
 * Mawid: a small demo clinic booking app, the second test target for the lab.
 * It is deliberately switchable: every seeded bug and every harmless UI change is
 * listed in docs/DEMO-APPS.md and turned on from the address (?bugs=B4 or ?ui=H2).
 * As shipped it has no bugs switched on. All data lives in memory; the only
 * account is a demo account that exists nowhere else.
 */
import { askServer, demoOptions, keepingTyped, type DemoOptions } from '../shop/app';

type Lang = 'en' | 'ar';
type MsgKind = 'ok' | 'bad';

interface Doctor {
  id: string;
  fee: number;
  name: Record<Lang, string>;
  field: Record<Lang, string>;
}

const DOCTORS: Doctor[] = [
  { id: 'salem', fee: 150, name: { en: 'Dr. Salem', ar: 'د. سالم' }, field: { en: 'Dental', ar: 'أسنان' } },
  { id: 'huda', fee: 200, name: { en: 'Dr. Huda', ar: 'د. هدى' }, field: { en: 'Eyes', ar: 'عيون' } },
  { id: 'omar', fee: 250, name: { en: 'Dr. Omar', ar: 'د. عمر' }, field: { en: 'Skin', ar: 'جلدية' } },
  { id: 'lina', fee: 100, name: { en: 'Dr. Lina', ar: 'د. لينا' }, field: { en: 'Children', ar: 'أطفال' } },
];

const DEMO_PATIENT = { mobile: '0500000000', pin: '4321' };

const T = {
  en: {
    clinic: 'Mawid', doctors: 'Doctors', mine: 'My appointments', account: 'My account', signOut: 'Sign out',
    signInTitle: 'Patient sign-in', mobile: 'Mobile number', pin: 'PIN', signIn: 'Sign in',
    wrongSignIn: 'Wrong mobile number or PIN', welcome: 'Welcome, Sara',
    book: 'Book', booked: 'Appointment booked', already: 'You already booked this doctor', needSignIn: 'Sign in to book an appointment', currency: 'SAR',
    mineTitle: 'My appointments', none: 'No appointments yet', doctor: 'Doctor', specialty: 'Specialty', fee: 'Fee', cancel: 'Cancel', cancelled: 'Appointment cancelled',
    count: 'Appointments', fees: 'Fees', cover: 'Insurance cover', due: 'Amount due',
    insurance: 'Insurance number', applyInsurance: 'Apply insurance', insuranceOk: 'Insurance applied: 20% covered', insuranceExpired: 'This insurance has expired',
    insuranceUnknown: 'Insurance not found', pay: 'Confirm and pay', paid: 'Payment received',
    demoNote: 'Demo app for testing. No real doctors, patients or payments.',
    wait: 'Please wait, still working', offline: 'No connection. Check your internet and try again', refused: 'Sorry, that did not work. Please try again', expired: 'Your session has ended. Sign in again',
  },
  ar: {
    clinic: 'موعد', doctors: 'الأطباء', mine: 'مواعيدي', account: 'حسابي', signOut: 'تسجيل الخروج',
    signInTitle: 'دخول المراجعين', mobile: 'رقم الجوال', pin: 'الرمز السري', signIn: 'دخول',
    wrongSignIn: 'رقم الجوال أو الرمز غير صحيح', welcome: 'أهلاً بك، سارة',
    book: 'احجز', booked: 'تم حجز الموعد', already: 'عندك موعد مع هذا الطبيب', needSignIn: 'سجّل الدخول لحجز موعد', currency: 'ريال',
    mineTitle: 'مواعيدي', none: 'ما عندك مواعيد', doctor: 'الطبيب', specialty: 'التخصص', fee: 'الرسوم', cancel: 'إلغاء', cancelled: 'تم إلغاء الموعد',
    count: 'عدد المواعيد', fees: 'مجموع الرسوم', cover: 'تغطية التأمين', due: 'المبلغ المطلوب',
    insurance: 'رقم التأمين', applyInsurance: 'تطبيق التأمين', insuranceOk: 'تم تطبيق التأمين: تغطية 20%', insuranceExpired: 'انتهت صلاحية هذا التأمين',
    insuranceUnknown: 'التأمين غير موجود', pay: 'تأكيد ودفع', paid: 'تم استلام الدفع',
    demoNote: 'تطبيق تجريبي للاختبار. لا يوجد أطباء أو مراجعون أو مدفوعات حقيقية.',
    wait: 'لحظة، جاري التنفيذ', offline: 'ما فيه اتصال. تأكد من الإنترنت وحاول مرة ثانية', refused: 'عذراً، ما ضبطت. حاول مرة ثانية', expired: 'انتهت الجلسة. سجّل الدخول من جديد',
  },
} as const;

/** Harmless changes for the benchmark: the words on the screen move, the behaviour does not. */
export const RENAMED = {
  en: { applyInsurance: 'Apply', pay: 'Confirm and pay now', signIn: 'Enter', insurance: 'Insurance card number' },
  ar: { applyInsurance: 'تطبيق', pay: 'تأكيد ودفع الآن', signIn: 'ادخل', insurance: 'رقم بطاقة التأمين' },
} as const;

/** The shipped clinic has no bug switched on. */
export const CLINIC_DEFAULT_BUGS: string[] = [];

export function mountClinic(win: Window, options: DemoOptions = demoOptions(win.location.search, CLINIC_DEFAULT_BUGS)): void {
  const document = win.document;
  const location = win.location;
  const bug = (id: string): boolean => options.bugs.has(id);
  const ui = (id: string): boolean => options.ui.has(id);
  const lang: Lang = new URLSearchParams(location.search).get('lang') === 'ar' ? 'ar' : 'en';
  const t = {
    ...T[lang],
    // HARMLESS UI CHANGES H1, H2, H3, H5: only the wording changes.
    ...(ui('H1') ? { applyInsurance: RENAMED[lang].applyInsurance } : {}),
    ...(ui('H2') ? { pay: RENAMED[lang].pay } : {}),
    ...(ui('H3') ? { signIn: RENAMED[lang].signIn } : {}),
    ...(ui('H5') ? { insurance: RENAMED[lang].insurance } : {}),
    // SEEDED DIFFERENCE CLINIC-T1: one heading is still Arabic on the English page.
    ...(bug('T1') ? { signInTitle: T.ar.signInTitle } : {}),
  };

  const state = {
    signedIn: false,
    booked: [] as string[],
    /** How many bookings were ever made; only the seeded bug B8 reads it. */
    everBooked: 0,
    coverRate: 0,
    message: null as { kind: MsgKind; text: string } | null,
    keepMessage: false,
    /** Only the seeded problems P2 and P3 read these. */
    moves: 0,
    refused: false,
  };

  /** Actions the server has not answered yet. The same one is not sent again meanwhile. */
  const flying = new Set<string>();
  /** `often`: pressing it again gets an answer of its own ("you already booked this doctor"). */
  const later = (what: string, fn: () => void, often = false): void => {
    if (!often && flying.has(what)) return;
    flying.add(what);
    const redraw = (kind: MsgKind, text: string): void => {
      state.message = { kind, text };
      keepingTyped(document.getElementById('app'), render);
    };
    let late = false;
    askServer(
      win,
      what,
      options.latencyMs,
      (reply) => {
        flying.delete(what);
        if (state.message?.text === t.wait) state.message = null;
        // SEEDED PROBLEM CLINIC-F5: an answer that took long is thrown away.
        if (bug('F5') && late) return render();
        // SEEDED PROBLEM CLINIC-F2: a payment is confirmed although the session had ended.
        if (reply === 'ok' || (bug('F2') && reply === 'expired' && what === 'pay')) return fn();
        // SEEDED PROBLEM CLINIC-F1: when the session has ended, booking says nothing.
        if (bug('F1') && reply === 'expired' && what.startsWith('book')) return;
        // SEEDED PROBLEM CLINIC-F7: when the server fails, signing in says nothing.
        if (bug('F7') && reply === 'refused' && what === 'sign-in') return;
        // SEEDED PROBLEM CLINIC-F4: without a connection, booking waits for ever.
        if (bug('F4') && reply === 'offline' && what.startsWith('book')) return redraw('ok', t.wait);
        if (reply === 'expired') state.signedIn = false;
        // SEEDED PROBLEM CLINIC-F3: when the server fails, the insurance number that was typed is gone.
        if (bug('F3') && reply === 'refused') return say('bad', t.refused);
        redraw('bad', t[reply]);
      },
      () => {
        late = true;
        redraw('ok', t.wait);
      },
    );
  };
  const money = (amount: number): string => `${Number.isInteger(amount) ? amount : amount.toFixed(2)} ${t.currency}`;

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

  function viewDoctors(): HTMLElement {
    const list = el('ul', { class: 'doctors' });
    // HARMLESS UI CHANGE H4: the doctors are listed the other way round, inside an extra box.
    const doctors = ui('H4') ? [...DOCTORS].reverse() : DOCTORS;
    for (const doctor of doctors) {
      const button = el('button', { type: 'button', 'aria-label': `${t.book}: ${doctor.name[lang]}` }, t.book);
      button.addEventListener('click', () => {
        const pressedAt = state.moves;
        const knownThen = state.booked.includes(doctor.id);
        later(`book-${doctor.id}`, () => {
          // SEEDED PROBLEM CLINIC-P2: a booking is lost when the page is left before the answer.
          if (bug('P2') && state.moves !== pressedAt) return;
          // SEEDED BUG CLINIC-B1: a visitor who is not signed in can book.
          if (!state.signedIn && !bug('B1')) {
            say('bad', t.needSignIn);
            return;
          }
          // SEEDED BUG CLINIC-B15: the next doctor in the list is booked instead of the chosen one.
          const chosen = bug('B15') ? (DOCTORS[(DOCTORS.indexOf(doctor) + 1) % DOCTORS.length] ?? doctor) : doctor;
          // SEEDED BUG CLINIC-B2: the same doctor can be booked twice.
          // SEEDED PROBLEM CLINIC-P1: it is asked too early, at the press, so two quick presses book twice.
          if ((bug('P1') ? knownThen : state.booked.includes(chosen.id)) && !bug('B2')) {
            say('bad', t.already);
            return;
          }
          state.booked.push(chosen.id);
          state.everBooked++;
          // SEEDED BUG CLINIC-B14: nothing confirms the booking.
          if (bug('B14')) render();
          else say('ok', t.booked);
        }, true);
      });
      // SEEDED DIFFERENCE CLINIC-T7: the specialties of the doctors are in English on the Arabic page.
      const row = [el('strong', {}, doctor.name[lang]), el('span', { class: 'muted' }, doctor.field[bug('T7') ? 'en' : lang]), el('span', {}, money(doctor.fee)), button];
      list.append(el('li', { class: 'doctor' }, ...(ui('H4') ? [el('div', { class: 'doctor', style: 'border:0;padding:0;flex:1' }, ...row)] : row)));
    }
    return el('section', {}, el('h1', {}, t.doctors), list);
  }

  function viewSignIn(): HTMLElement {
    const mobile = el('input', { type: 'tel', name: 'mobile', autocomplete: 'off' });
    const pin = el('input', { type: 'password', name: 'pin', autocomplete: 'off', inputmode: 'numeric' });
    const form = el('form', { novalidate: '' }, el('label', {}, t.mobile, mobile), el('label', {}, t.pin, pin), el('button', { type: 'submit' }, t.signIn));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      // SEEDED BUG CLINIC-B16: spaces inside the mobile number are not ignored.
      const typedMobile = bug('B16') ? mobile.value : mobile.value.replace(/\s+/g, '');
      const typedPin = pin.value;
      later('sign-in', () => {
        // SEEDED BUG CLINIC-B20: sending an empty form does nothing at all.
        if (bug('B20') && typedMobile === '' && typedPin === '') return;
        // SEEDED BUG CLINIC-B12: an empty PIN is accepted.  SEEDED BUG CLINIC-B11: any PIN is accepted.
        const pinOk = typedPin === DEMO_PATIENT.pin || (bug('B12') && typedPin === '') || (bug('B11') && typedPin !== '');
        if (typedMobile === DEMO_PATIENT.mobile && pinOk) {
          state.signedIn = true;
          state.message = { kind: 'ok', text: t.welcome };
          state.keepMessage = true;
          location.hash = '#/';
          render();
        } else {
          say('bad', t.wrongSignIn);
        }
      });
    });
    return el('section', {}, el('h1', {}, t.signInTitle), form);
  }

  function viewMine(): HTMLElement {
    const section = el('section', {}, el('h1', {}, t.mineTitle));
    if (state.booked.length === 0) {
      // SEEDED BUG CLINIC-B17: an empty list says nothing.
      if (!bug('B17')) section.append(el('p', {}, t.none));
      return section;
    }
    const body = el('tbody');
    state.booked.forEach((id, index) => {
      const doctor = DOCTORS.find((d) => d.id === id);
      if (!doctor) return;
      const cancel = el('button', { type: 'button', class: 'quiet', 'aria-label': `${t.cancel}: ${doctor.name[lang]}` }, t.cancel);
      cancel.addEventListener('click', () =>
        later(`cancel-${index}`, () => {
          // SEEDED BUG CLINIC-B7: the first appointment is cancelled, whichever one was chosen.
          state.booked.splice(bug('B7') ? 0 : index, 1);
          say('ok', t.cancelled);
        }),
      );
      // SEEDED DIFFERENCE CLINIC-T5: an appointment cannot be cancelled in English.
      body.append(el('tr', {}, el('td', {}, doctor.name[lang]), el('td', {}, doctor.field[lang]), el('td', {}, money(doctor.fee)), bug('T5') && lang === 'en' ? el('td') : el('td', {}, cancel)));
    });
    section.append(el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, t.doctor), el('th', {}, t.specialty), el('th', {}, t.fee), el('th', {}, ''))), body));

    // SEEDED PROBLEM CLINIC-P5: nothing on the screen says what the field is for.
    const number = el('input', { type: 'text', name: 'insurance', autocomplete: 'off', ...(bug('P5') ? { 'aria-label': t.insurance } : {}) });
    // SEEDED PROBLEM CLINIC-P6: the Tab key does not leave the field.
    if (bug('P6')) number.addEventListener('keydown', (event) => event.key === 'Tab' && event.preventDefault());
    // SEEDED DIFFERENCE CLINIC-T2: the words on the button do not fit in Arabic.
    const apply = el('button', { type: 'button', ...(bug('T2') && lang === 'ar' ? { style: 'width:70px;overflow:hidden;white-space:nowrap' } : {}) }, t.applyInsurance);
    apply.addEventListener('click', () => {
      // SEEDED BUG CLINIC-B18: the number is compared exactly, so small letters are refused.
      const typed = bug('B18') ? number.value.trim() : number.value.trim().toUpperCase();
      later('insurance', () => {
        // SEEDED BUG CLINIC-B13: the insurance covers 2% instead of 20%.
        // SEEDED DIFFERENCE CLINIC-T6: the same, in English only.
        const rate = bug('B13') || (bug('T6') && lang === 'en') ? 0.02 : 0.2;
        // SEEDED PROBLEM CLINIC-P3: after the button was pressed with an empty field, no number is found any more.
        if (bug('P3') && typed === '') state.refused = true;
        if (state.refused) {
          say('bad', t.insuranceUnknown);
          return;
        }
        // SEEDED BUG CLINIC-B5: the expired insurance is accepted.
        if (typed === 'INS2024' || (bug('B5') && typed === 'INS2019')) {
          state.coverRate = rate;
          say('ok', t.insuranceOk);
        } else if (typed === 'INS2019') {
          say('bad', t.insuranceExpired);
        } else {
          // SEEDED BUG CLINIC-B6: an unknown number shows an internal code.
          say('bad', bug('B6') ? 'ERR_INS_404' : t.insuranceUnknown);
        }
      });
    });
    section.append(el('div', { class: 'insurance' }, bug('P5') ? number : el('label', {}, t.insurance, number), apply));

    const feeOf = (id: string): number => DOCTORS.find((d) => d.id === id)?.fee ?? 0;
    // SEEDED BUG CLINIC-B3: only the first appointment is counted in the fees.
    const fees = bug('B3') ? feeOf(state.booked[0] ?? '') : state.booked.reduce((sum, id) => sum + feeOf(id), 0);
    const cover = fees * state.coverRate;
    // SEEDED BUG CLINIC-B4: the insurance cover is added to the amount due.  SEEDED BUG CLINIC-B19: it is ignored.
    const due = bug('B4') ? fees + cover : bug('B19') ? fees : fees - cover;
    section.append(
      el(
        'div',
        { class: 'summary' },
        // SEEDED BUG CLINIC-B8: cancelled appointments are still counted.
        el('div', {}, el('span', {}, t.count), el('span', {}, String(bug('B8') ? state.everBooked : state.booked.length))),
        el('div', {}, el('span', {}, t.fees), el('span', {}, money(fees))),
        el('div', {}, el('span', {}, t.cover), el('span', {}, money(cover))),
        el('div', { class: 'due' }, el('span', {}, t.due), el('span', {}, money(due))),
      ),
    );

    const pay = el('button', { type: 'button' }, t.pay);
    pay.addEventListener('click', () =>
      later('pay', () => {
        // SEEDED BUG CLINIC-B9: the appointments stay listed as unpaid after paying.
        if (!bug('B9')) {
          state.booked = [];
          state.everBooked = 0;
        }
        state.coverRate = 0;
        say('ok', t.paid);
        // SEEDED PROBLEM CLINIC-F6: two quick presses pay twice, and nothing on the screen shows it.
      }, bug('F6')),
    );
    section.append(pay);
    return section;
  }

  function render(): void {
    const root = document.getElementById('app');
    if (!root) return;
    const route = location.hash.replace(/^#/, '') || '/';
    const nav = el('nav', { 'aria-label': t.clinic }, el('a', { href: '#/' }, t.doctors));
    // SEEDED PROBLEM CLINIC-P4: no link leads to "My appointments".
    if (!bug('P4')) nav.append(el('a', { href: '#/mine' }, t.mine));
    if (state.signedIn) {
      const out = el('button', { type: 'button', class: 'quiet' }, t.signOut);
      out.addEventListener('click', () => {
        // SEEDED BUG CLINIC-B10: signing out leaves the patient signed in.
        if (!bug('B10')) {
          state.signedIn = false;
          state.booked = [];
          state.everBooked = 0;
          state.coverRate = 0;
        }
        state.message = null;
        render();
      });
      nav.append(out);
    } else {
      nav.append(el('a', { href: '#/signin' }, t.account));
    }
    const main = el('main');
    // SEEDED DIFFERENCE CLINIC-T4: the message stays on the left in Arabic.
    if (state.message) main.append(el('p', { class: `msg ${state.message.kind}`, role: 'status', ...(bug('T4') ? { style: 'text-align:left' } : {}) }, state.message.text));
    main.append(route === '/signin' ? viewSignIn() : route === '/mine' ? viewMine() : viewDoctors());
    main.append(el('p', { class: 'muted' }, t.demoNote));
    root.replaceChildren(el('header', {}, el('strong', {}, t.clinic), nav), main);
  }

  document.documentElement.lang = lang;
  // SEEDED DIFFERENCE CLINIC-T3: the English page is laid out from right to left.
  document.documentElement.dir = lang === 'ar' || bug('T3') ? 'rtl' : 'ltr';
  document.title = lang === 'ar' ? 'موعد - عيادة تجريبية' : 'Mawid demo clinic';
  win.addEventListener('hashchange', () => {
    state.moves++;
    if (state.keepMessage) state.keepMessage = false;
    else state.message = null;
    render();
  });
  render();
}
