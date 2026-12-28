/**
 * Plain rules about web addresses, shared by everything that reads a real site.
 * No browser and no network in here: only text in, an answer out.
 */

/** A link whose address is itself an action (sign out, delete, add to cart), whatever the link is called. */
const ACTION_ADDRESS = /(?<![a-z])(?:log|sign)[-_]?out(?![a-z])|\b(?:delete|remove|destroy|unsubscribe|cancel|purge)\b|add[-_]?to[-_]?(?:cart|bag|basket)|[?&](?:action|do|cmd)=/i;

export function isActionAddress(address: string): boolean {
  return ACTION_ADDRESS.test(address);
}

/**
 * A path inside a site, never an address of its own: what a test step may open. Judged by what a browser
 * would make of it, so blanks before "https://", a backslash and "//other.site" are all caught.
 */
export function isInsidePath(path: unknown): path is string {
  if (typeof path !== 'string' || path.length > 300 || path.includes('\\')) return false;
  const base = 'http://site.invalid/';
  return URL.canParse(path, base) && new URL(path, base).origin === new URL(base).origin && !/^\s*[a-z][a-z0-9+.-]*:/i.test(path);
}

const FILE = /\.(?:pdf|zip|rar|7z|gz|tar|exe|msi|dmg|apk|ipa|docx?|xlsx?|pptx?|csv|mp[34]|avi|mov|wav|png|jpe?g|gif|webp|svg|ico|bmp|css|js|json|xml|rss|atom|woff2?|ttf)$/i;

/** An address that hands over a file instead of showing a page. */
export function isFileAddress(address: string): boolean {
  try {
    return FILE.test(new URL(address).pathname);
  } catch {
    return false;
  }
}

const TRACKING = /^(?:utm_\w+|fbclid|gclid|msclkid|mc_cid|mc_eid|ref|ref_src|_ga|_gl)$/i;

/**
 * One page, one address: tracking parameters and in-page anchors are dropped, the rest is kept.
 * A hash that is a route ("#/login", "#!/cart") is part of the page.
 */
export function cleanAddress(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  for (const name of [...url.searchParams.keys()]) if (TRACKING.test(name)) url.searchParams.delete(name);
  if (!/^#[/!]/.test(url.hash)) url.hash = '';
  url.username = '';
  url.password = '';
  return url.href;
}

/**
 * The address as a path from the site root, without the leading slash: what a test step stores.
 * "/Talk:Main" keeps its place in the site as "./Talk:Main": without the dot a browser takes "Talk:" for the kind of address.
 */
export function routeOf(address: string): string {
  const url = new URL(address);
  const path = `${url.pathname.replace(/^\//, '')}${url.search}${url.hash}`;
  return /^[a-z][a-z0-9+.-]*:/i.test(path) ? `./${path}` : path;
}

/** Pages that differ only by a number or a long id look alike: "/item/12" and "/item/97". */
export function addressShape(address: string): string {
  const url = new URL(address);
  const path = url.pathname
    .split('/')
    .map((part) => (/\d/.test(part) || part.length > 40 ? '#' : part))
    .join('/');
  const query = [...new Set([...url.searchParams.keys()])].sort().join('&');
  return `${path}?${query}${url.hash.replace(/[\d]+/g, '#')}`;
}

/**
 * One rule of a robots.txt: it fits from the start of a path, "*" stands for anything and a "$" at the end
 * for the end of the path. Written by the site, so it is matched piece by piece and never as a pattern:
 * a pattern with many stars can keep a computer busy for hours.
 */
function robotsRule(rule: string): (path: string) => boolean {
  const toEnd = rule.endsWith('$');
  const [first = '', ...rest] = (toEnd ? rule.slice(0, -1) : rule).split('*');
  return (path) => {
    if (!path.startsWith(first)) return false;
    let at = first.length;
    for (const [i, piece] of rest.entries()) {
      if (toEnd && i === rest.length - 1) return path.length - piece.length >= at && path.endsWith(piece);
      const found = path.indexOf(piece, at);
      if (found < 0) return false;
      at = found + piece.length;
    }
    return !toEnd || at === path.length;
  };
}

/**
 * The paths a site asks automatic visitors to stay out of, from its robots.txt (the rules for every visitor, "*").
 * Returns a function that says whether a path may be visited. A site without the file allows everything.
 */
export function robotsRules(text: string): (path: string) => boolean {
  const allow: string[] = [];
  const disallow: string[] = [];
  let applies = false;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/).slice(0, 2000)) {
    const line = raw.replace(/#.*/, '').trim();
    const at = line.indexOf(':');
    if (at <= 0) continue;
    const field = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).trim();
    if (field === 'user-agent') {
      applies = lastWasAgent ? applies || value === '*' : value === '*';
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!applies || value === '') continue;
    if (field === 'disallow') disallow.push(value);
    else if (field === 'allow') allow.push(value);
  }
  const rules = [...allow.map((rule) => ({ rule, ok: true })), ...disallow.map((rule) => ({ rule, ok: false }))].map((entry) => ({ ...entry, fits: robotsRule(entry.rule) }));
  return (path: string): boolean => {
    // The longest matching rule wins; "allow" wins a tie.
    let best: { rule: string; ok: boolean } | null = null;
    for (const entry of rules) {
      if (!entry.fits(path)) continue;
      if (!best || entry.rule.length > best.rule.length || (entry.rule.length === best.rule.length && entry.ok)) best = entry;
    }
    return best ? best.ok : true;
  };
}
