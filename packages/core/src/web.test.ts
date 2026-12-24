import { describe, expect, it } from 'vitest';
import { addressShape, cleanAddress, isActionAddress, isFileAddress, robotsRules, routeOf } from './web';

describe('addresses', () => {
  it('knows a link that is an action by its address', () => {
    expect(isActionAddress('https://example.com/account/logout')).toBe(true);
    expect(isActionAddress('https://example.com/cart?action=remove&id=3')).toBe(true);
    expect(isActionAddress('https://example.com/add-to-cart/9')).toBe(true);
    expect(isActionAddress('https://example.com/blog/how-we-log-outages')).toBe(false);
    expect(isActionAddress('https://example.com/products')).toBe(false);
  });
  it('knows a file from a page', () => {
    expect(isFileAddress('https://example.com/report.pdf')).toBe(true);
    expect(isFileAddress('https://example.com/about.html')).toBe(false);
    expect(isFileAddress('https://example.com/page?file=a.pdf')).toBe(false);
  });
  it('gives one address per page', () => {
    expect(cleanAddress('https://example.com/a?utm_source=x&page=2#section')).toBe('https://example.com/a?page=2');
    expect(cleanAddress('https://example.com/app/#/login')).toBe('https://example.com/app/#/login');
    expect(cleanAddress('mailto:someone@example.com')).toBeNull();
    expect(cleanAddress('javascript:void(0)')).toBeNull();
  });
  it('stores a path from the site root', () => {
    expect(routeOf('https://example.com/')).toBe('');
    expect(routeOf('https://example.com/a/b?x=1#/c')).toBe('a/b?x=1#/c');
  });
  it('sees look-alike pages as one shape', () => {
    expect(addressShape('https://example.com/item/12')).toBe(addressShape('https://example.com/item/97'));
    expect(addressShape('https://example.com/list?page=2')).toBe(addressShape('https://example.com/list?page=7'));
    expect(addressShape('https://example.com/about')).not.toBe(addressShape('https://example.com/contact'));
  });
});

describe('robotsRules', () => {
  const allowed = robotsRules(['User-agent: somebot', 'Disallow: /', '', 'User-agent: *', 'Disallow: /admin', 'Disallow: /search*sort=', 'Allow: /admin/help', 'Disallow: /*.json$'].join('\n'));
  it('follows the rules written for every visitor', () => {
    expect(allowed('/')).toBe(true);
    expect(allowed('/admin/users')).toBe(false);
    expect(allowed('/admin/help')).toBe(true);
    expect(allowed('/search?q=a&sort=price')).toBe(false);
    expect(allowed('/data.json')).toBe(false);
    expect(allowed('/data.json.html')).toBe(true);
  });
  it('allows everything when the file is missing or empty', () => {
    expect(robotsRules('')('/anything')).toBe(true);
    expect(robotsRules('<html>not found</html>')('/anything')).toBe(true);
  });
});
