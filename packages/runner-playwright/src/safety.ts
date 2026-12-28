/**
 * Safety rules for driving a real website. They are plain functions with no browser in them,
 * so each rule is tested on its own. Three promises are kept here:
 *
 *  1. Only the site the user named. A page may load its pictures and scripts from anywhere,
 *     but the browser's address never moves to another site.
 *  2. Read-only unless the user approved the step on screen. A press that would send data
 *     (a form that posts, a button with a name such as "Pay" or "Delete", any request that
 *     is not a plain read) is held back and shown to the user instead.
 *  3. Secrets stay out of evidence: what was typed into a secret field, and anything on the
 *     page that looks like a key, a token or a card number.
 */

import { HIDDEN, hideSecrets, isActionAddress } from '@qa/core';

/** What the page reports about the element a step is about to press. Collected in the page, judged here. */
export interface ClickInfo {
  tag: string;
  /** The type attribute of a button or input, lower case; empty when it has none. */
  type: string;
  role: string;
  /** Absolute address for a link; empty otherwise. */
  href: string;
  /** Opens in a new tab or window. */
  newTab: boolean;
  inForm: boolean;
  /** Lower case: "get", "post" or "dialog"; "get" when the form names none. */
  formMethod: string;
  formHasSecret: boolean;
  /** The element sends its form when pressed. */
  submits: boolean;
  /** The form (or the page, for a button outside a form) holds a visible bot-check widget. */
  botWidget: boolean;
}

export type ClickRisk = 'changes-data' | 'sends-form' | 'sends-secret' | 'bot-check';

const fold = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[\u0623\u0625\u0622]/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0649/g, '\u064A');

/**
 * Everyday words for an action that changes something for real: buying, paying, sending,
 * deleting, creating, signing in or out. General vocabulary in both languages, not any site's labels.
 */
const RISKY_WORDS = [
  'buy', 'purchase', 'order', 'checkout', 'pay', 'payment', 'donate', 'transfer', 'subscribe', 'unsubscribe', 'send', 'submit', 'post', 'publish', 'share',
  'delete', 'remove', 'erase', 'destroy', 'clear', 'cancel', 'confirm', 'register', 'signup', 'create', 'save', 'update', 'apply', 'book', 'reserve',
  'upload', 'import', 'comment', 'reply', 'like', 'follow', 'vote', 'rate', 'logout', 'signout', 'login', 'signin', 'add', 'accept', 'agree', 'join', 'enroll', 'renew', 'withdraw', 'deposit',
  'اشتر', 'اشتري', 'شراء', 'اطلب', 'طلب', 'ادفع', 'دفع', 'الدفع', 'اتمام', 'تبرع', 'تحويل', 'اشترك', 'اشتراك', 'ارسل', 'ارسال', 'انشر', 'نشر', 'شارك', 'مشاركه',
  'احذف', 'حذف', 'ازاله', 'ازل', 'امسح', 'مسح', 'الغاء', 'الغ', 'تاكيد', 'اكد', 'سجل', 'تسجيل', 'انشئ', 'انشاء', 'احفظ', 'حفظ', 'تحديث', 'حدث', 'طبق', 'تطبيق', 'احجز', 'حجز',
  'رفع', 'ارفع', 'استيراد', 'تعليق', 'علق', 'رد', 'اعجبني', 'تابع', 'متابعه', 'صوت', 'قيم', 'خروج', 'دخول', 'اضف', 'اضافه', 'موافق', 'اوافق', 'قبول', 'انضم', 'انضمام', 'جدد', 'تجديد', 'سحب', 'ايداع',
];
const RISKY_PHRASES = ['sign up', 'sign in', 'sign out', 'log in', 'log out', 'place order', 'add to cart', 'add to bag', 'add to basket', 'تسجيل الدخول', 'تسجيل الخروج', 'اضف للسله', 'اضف الى السله'].map(fold);
const RISKY = new Set(RISKY_WORDS.map(fold));

function words(name: string): string[] {
  return fold(name)
    .split(/[^\p{L}\p{N}]+/u)
    .map((word) => (word.length > 3 && word.startsWith('\u0627\u0644') ? word.slice(2) : word))
    .filter((word) => word.length > 0);
}

/** True when the name reads like an action that changes something for real. */
export function isRiskyName(name: string): boolean {
  const folded = fold(name);
  if (RISKY_PHRASES.some((phrase) => folded.includes(phrase))) return true;
  return words(name).some((word) => RISKY.has(word));
}

const SIGN_WORDS = new Set(['login', 'signin', 'logout', 'signout', 'دخول', 'خروج'].map(fold));
const SIGN_PHRASES = ['log in', 'sign in', 'log out', 'sign out'];

/** Signing in or out can be done twice without leaving anything behind. "Sign up" cannot. */
export function isSignInOrOut(name: string): boolean {
  const said = words(name);
  return said.some((word) => SIGN_WORDS.has(word)) || SIGN_PHRASES.some((phrase) => ` ${said.join(' ')} `.includes(` ${phrase} `));
}

/** A link that leads nowhere ("#"): it is a button in the clothes of a link, so its name is judged like a button's. */
function isScriptLink(href: string, here: string): boolean {
  if (!href.includes('#') || !URL.canParse(href) || /^#[/!]/.test(new URL(href).hash)) return false;
  return href.replace(/#.*$/, '') === here.replace(/#.*$/, '');
}

/**
 * Should this press wait for the user's approval? Null means it may go ahead, and even then
 * the network is watched: a press that turns out to send data is stopped (see `isRead`).
 */
export function riskOfClick(info: ClickInfo, name: string, here = ''): ClickRisk | null {
  if (info.botWidget && info.submits) return 'bot-check';
  if (info.submits && info.inForm) {
    if (info.formHasSecret) return 'sends-secret';
    if (info.formMethod !== 'get') return 'sends-form';
    // A form that only reads (a search box) may be sent, unless its button says otherwise.
    return isRiskyName(name) ? 'changes-data' : null;
  }
  const plainLink = info.tag === 'a' && /^https?:/i.test(info.href);
  if (plainLink && !isScriptLink(info.href, here)) return isActionAddress(info.href) ? 'changes-data' : null;
  return isRiskyName(name) ? 'changes-data' : null;
}

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** A request that only reads. Everything else may change something on the other side. */
export const isRead = (method: string): boolean => READS.has(method.toUpperCase());

const bare = (host: string): string => host.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');

/** The same host, with or without "www." and whatever the port spelling. Nothing wider: a sister site is another site. */
export function isAllowedHost(host: string, baseHost: string): boolean {
  return bare(host) === bare(baseHost);
}

const SECOND_LEVEL = new Set(['com', 'co', 'net', 'org', 'gov', 'edu', 'ac', 'sch', 'med', 'mil', 'pub']);

/** The part of a host that names its owner ("shop.example.com.sa" gives "example.com.sa"). A rough rule, used only to decide whose request was blocked. */
export function siteOf(hostname: string): string {
  const parts = bare(hostname.replace(/:\d+$/, '')).split('.');
  if (parts.length <= 2 || /^\d+$/.test(parts[parts.length - 1] ?? '')) return parts.join('.');
  const [third = '', second = '', top = ''] = parts.slice(-3);
  return top.length === 2 && SECOND_LEVEL.has(second) ? [third, second, top].join('.') : [second, top].join('.');
}

export const sameSite = (a: string, b: string): boolean => siteOf(a) === siteOf(b);

/* ---------- Bot checks: never bypassed, only noticed ---------- */

export interface BotSample {
  title: string;
  /** The first few hundred characters of visible text. */
  text: string;
  /** How much visible text the page has in all. */
  textLength: number;
  /** Visible frames: where they come from and how big they are. */
  frames: Array<{ src: string; width: number; height: number }>;
  /** Marks a bot-check service leaves in the page itself. */
  marks: string[];
}

const CHECK_TITLE = /just a moment|attention required|access denied|verify(?:ing)? (?:you are|that you are) (?:a )?human|are you (?:a )?(?:human|robot)|security check|checking your browser|pardon our interruption|unusual traffic|bot (?:check|verification)|\u062A\u062D\u0642\u0642 \u0645\u0646 \u0623\u0646\u0643 (?:\u0625\u0646\u0633\u0627\u0646|\u0644\u0633\u062A \u0631\u0648\u0628\u0648\u062A)/i;
const CHECK_FRAME = /recaptcha\/(?:api2|enterprise)\/bframe|hcaptcha\.com\/captcha|challenges\.cloudflare\.com|arkoselabs|funcaptcha|geetest|captcha-delivery|px-captcha|perimeterx/i;
const WIDGET_FRAME = /recaptcha\/(?:api2|enterprise)\/anchor|hcaptcha\.com|challenges\.cloudflare\.com|turnstile|captcha/i;

/**
 * "page": the site is asking whoever is there to prove they are a person, so nothing more is done.
 * "widget": a check sits next to a form; reading the page is fine, sending that form is not.
 */
export function botCheckIn(sample: BotSample): 'page' | 'widget' | null {
  const challenge = sample.frames.some((frame) => CHECK_FRAME.test(frame.src) && frame.width >= 250 && frame.height >= 200);
  if (challenge) return 'page';
  // A page that says little more than "prove you are human" is the check itself.
  const says = CHECK_TITLE.test(sample.title) || CHECK_TITLE.test(sample.text);
  if (says && sample.textLength < 600) return 'page';
  if (sample.marks.includes('challenge')) return 'page';
  if (sample.frames.some((frame) => WIDGET_FRAME.test(frame.src) && frame.width >= 60 && frame.height >= 40) || sample.marks.includes('widget')) return 'widget';
  return null;
}

/* ---------- Secrets stay out of evidence ---------- */

export const MASK = HIDDEN;

const SECRET_PATTERNS: RegExp[] = [
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /\b(?:sk|pk|rk)[-_](?:live|test|ant|or)?[-_]?[A-Za-z0-9_-]{20,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/g,
];

function luhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (double) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    double = !double;
  }
  return sum % 10 === 0;
}

/** Removes what was typed into secret fields, and anything that looks like a key, a token or a card number. */
export function maskSecrets(text: string, typed: Iterable<string> = []): string {
  let out = hideSecrets(text, typed);
  for (const pattern of SECRET_PATTERNS) out = out.replace(pattern, MASK);
  return out.replace(/\b\d(?:[ -]?\d){12,18}\b/g, (match) => {
    const digits = match.replace(/\D/g, '');
    return digits.length >= 13 && digits.length <= 19 && luhn(digits) ? MASK : match;
  });
}

const SECRET_PARAM = /pass|pwd|secret|token|key|code|session|sid|auth|signature|sig|otp|pin/i;

/** An address with the values of secret-looking parameters removed, for logs and evidence. */
export function maskUrl(address: string, typed: Iterable<string> = []): string {
  let url: URL;
  try {
    url = new URL(address, 'http://relative.invalid/');
  } catch {
    return maskSecrets(address, typed);
  }
  for (const name of [...url.searchParams.keys()]) if (SECRET_PARAM.test(name)) url.searchParams.set(name, MASK);
  url.username = '';
  url.password = '';
  const shown = url.host === 'relative.invalid' ? `${url.pathname}${url.search}${url.hash}` : url.href;
  return maskSecrets(shown, typed);
}
