import { describe, expect, it } from 'vitest';
import { botCheckIn, isAllowedHost, isRead, isRiskyName, MASK, maskSecrets, maskUrl, riskOfClick, sameSite, siteOf, type BotSample, type ClickInfo } from './safety';

const info = (over: Partial<ClickInfo> = {}): ClickInfo => ({ tag: 'button', type: '', role: '', href: '', newTab: false, inForm: false, formMethod: 'get', formHasSecret: false, submits: false, botWidget: false, ...over });
const sample = (over: Partial<BotSample> = {}): BotSample => ({ title: 'Shop', text: 'Welcome to the shop', textLength: 4000, frames: [], marks: [], ...over });

describe('isRiskyName', () => {
  it('knows everyday words for changing something, in both languages', () => {
    for (const name of ['Buy now', 'Pay', 'Delete account', 'Send', 'Sign up', 'Log out', 'Add to cart', 'ادفع الآن', 'حذف', 'إرسال', 'تسجيل الدخول', 'أضف للسلة', 'الدفع']) expect(isRiskyName(name), name).toBe(true);
  });
  it('lets reading words through', () => {
    for (const name of ['About', 'Next page', 'Menu', 'Details', 'Search', 'من نحن', 'التالي', 'القائمة', 'بحث']) expect(isRiskyName(name), name).toBe(false);
  });
  it('matches whole words only', () => {
    expect(isRiskyName('Payload docs')).toBe(false);
    expect(isRiskyName('Address')).toBe(false);
  });
});

describe('riskOfClick', () => {
  it('holds a form that posts, whatever its button is called', () => {
    expect(riskOfClick(info({ inForm: true, submits: true, formMethod: 'post' }), 'Go')).toBe('sends-form');
  });
  it('holds a form with a secret field even when it only reads', () => {
    expect(riskOfClick(info({ inForm: true, submits: true, formHasSecret: true }), 'Go')).toBe('sends-secret');
  });
  it('lets a search form through, unless its button names an action', () => {
    expect(riskOfClick(info({ inForm: true, submits: true }), 'Search')).toBeNull();
    expect(riskOfClick(info({ inForm: true, submits: true }), 'Subscribe')).toBe('changes-data');
  });
  it('judges a plain link by its address, not its name', () => {
    expect(riskOfClick(info({ tag: 'a', href: 'https://example.com/orders' }), 'Order history')).toBeNull();
    expect(riskOfClick(info({ tag: 'a', href: 'https://example.com/logout' }), 'Bye')).toBe('changes-data');
    expect(riskOfClick(info({ tag: 'a', href: 'https://example.com/item?action=remove' }), 'x')).toBe('changes-data');
  });
  it('judges a button outside a form by its name', () => {
    expect(riskOfClick(info(), 'Menu')).toBeNull();
    expect(riskOfClick(info(), 'Delete')).toBe('changes-data');
  });
  it('never sends a form that sits behind a bot check', () => {
    expect(riskOfClick(info({ inForm: true, submits: true, botWidget: true }), 'Search')).toBe('bot-check');
  });
});

describe('a link that is a button in disguise', () => {
  const here = 'https://example.com/list?page=2';
  const link = (href: string): ClickInfo => info({ tag: 'a', href });
  it('is judged by its name when it leads nowhere', () => {
    expect(riskOfClick(link(`${here}#`), 'Delete account', here)).toBe('changes-data');
    expect(riskOfClick(link(`${here}#remove`), 'Remove item', here)).toBe('changes-data');
    expect(riskOfClick(link(`${here}#`), 'Show more', here)).toBeNull();
  });
  it('stays a link when it leads to another page or to a page of the same app', () => {
    expect(riskOfClick(link('https://example.com/orders#new'), 'Order history', here)).toBeNull();
    expect(riskOfClick(link(`${here}#/login`), 'Log in', here)).toBeNull();
    expect(riskOfClick(link(here), 'Log in', here)).toBeNull();
  });
});

describe('the site the user named', () => {
  it('allows the same host with or without www, and nothing else', () => {
    expect(isAllowedHost('www.example.com', 'example.com')).toBe(true);
    expect(isAllowedHost('EXAMPLE.com', 'www.example.com')).toBe(true);
    expect(isAllowedHost('shop.example.com', 'example.com')).toBe(false);
    expect(isAllowedHost('example.com.evil.test', 'example.com')).toBe(false);
    expect(isAllowedHost('127.0.0.1:4000', '127.0.0.1:5000')).toBe(false);
  });
  it('knows which requests belong to the same owner', () => {
    expect(siteOf('shop.example.com.sa')).toBe('example.com.sa');
    expect(siteOf('a.b.example.org')).toBe('example.org');
    expect(siteOf('127.0.0.1')).toBe('127.0.0.1');
    expect(sameSite('api.example.com', 'www.example.com')).toBe(true);
    expect(sameSite('tracker.test', 'example.com')).toBe(false);
  });
  it('treats only plain reads as reads', () => {
    expect(isRead('get')).toBe(true);
    expect(isRead('HEAD')).toBe(true);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(isRead(method)).toBe(false);
  });
});

describe('botCheckIn', () => {
  it('sees nothing on an ordinary page', () => {
    expect(botCheckIn(sample())).toBeNull();
  });
  it('stops at a page that is only a human check', () => {
    expect(botCheckIn(sample({ title: 'Just a moment...', text: 'Checking your browser', textLength: 80 }))).toBe('page');
    expect(botCheckIn(sample({ frames: [{ src: 'https://www.google.com/recaptcha/api2/bframe?k=1', width: 400, height: 580 }] }))).toBe('page');
  });
  it('does not call a long article about captchas a check', () => {
    expect(botCheckIn(sample({ text: 'Security check tips for your home', textLength: 9000 }))).toBeNull();
  });
  it('marks a widget beside a form as a widget, not a stop', () => {
    expect(botCheckIn(sample({ frames: [{ src: 'https://www.google.com/recaptcha/api2/anchor?k=1', width: 300, height: 78 }] }))).toBe('widget');
  });
});

describe('masking', () => {
  it('removes what was typed into a secret field', () => {
    expect(maskSecrets('Your password hunter22 is weak', ['hunter22'])).toBe(`Your password ${MASK} is weak`);
  });
  it('removes things that look like keys, tokens and card numbers', () => {
    expect(maskSecrets('card 4242 4242 4242 4242 ok')).toBe(`card ${MASK} ok`);
    expect(maskSecrets('Authorization: Bearer abcdefghijklmnopqrstuvwxyz012345')).toContain(MASK);
    // A made-up token in the shape of a real one, put together here so the repository holds nothing that looks like a secret.
    const madeUp = ['eyJhbGciOiJIUzI1NiJ9', 'eyJzdWIiOiIxMjM0NTYifQ', 'abcdefghijk'].join('.');
    expect(maskSecrets(`token ${madeUp} done`)).toBe(`token ${MASK} done`);
  });
  it('leaves ordinary numbers alone', () => {
    expect(maskSecrets('Order 1234567890123456 of 12 items, 105 SAR')).toBe('Order 1234567890123456 of 12 items, 105 SAR');
  });
  it('removes secret-looking values from an address and keeps the rest', () => {
    expect(maskUrl('/reset?token=abc123&lang=ar#top')).toBe(`/reset?token=${encodeURIComponent(MASK)}&lang=ar#top`);
    expect(maskUrl('https://user:pw@example.com/a?page=2')).toBe('https://example.com/a?page=2');
  });
});
