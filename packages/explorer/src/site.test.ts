import { describe, expect, it } from 'vitest';
import { robotsRules, type Driver, type Evidence, type PageLink, type PageSurvey, type Step, type StepObservation } from '@qa/core';
import { exploreSite, withSpokenNames, type SiteTarget } from './site';

interface FakePage {
  title: string;
  headings?: string[];
  links?: Array<[name: string, href: string]>;
  buttons?: string[];
  issues?: PageSurvey['issues'];
  held?: string;
  broken?: boolean;
}

/** A pretend site: pages by path. It records everything asked of it, so a test can prove nothing was pressed. */
class FakeSite implements Driver {
  readonly kind = 'playwright' as const;
  readonly asked: string[] = [];
  private at = '';
  constructor(private readonly pages: Record<string, FakePage>) {}
  private page(): FakePage {
    const page = this.pages[this.at];
    if (!page) throw new Error(`net::ERR_FAILED at /${this.at}`);
    return page;
  }
  async reset(startPath: string): Promise<void> {
    this.asked.push(`reset ${startPath}`);
    this.at = startPath;
  }
  async perform(step: Step): Promise<StepObservation> {
    this.asked.push(step.kind === 'open' ? `open ${step.path}` : step.kind);
    if (step.kind !== 'open') throw new Error('exploring a site must only open pages');
    this.at = step.path;
    const page = this.page();
    if (page.broken) throw new Error('net::ERR_CONNECTION_RESET');
    if (page.held) return { status: 'held', note: { code: page.held, params: {} } };
    return { status: 'ok', note: { code: 'opened', params: { path: step.path } } };
  }
  async capture(): Promise<Evidence> {
    return { takenAt: 0, url: this.at, title: this.page().title, visibleText: '' };
  }
  async survey(): Promise<PageSurvey> {
    const page = this.page();
    return { url: `/${this.at}`, title: page.title, buttons: page.buttons ?? [], links: (page.links ?? []).map(([name]) => name), fields: [], headings: page.headings ?? [], messages: [], values: [], texts: ['Some text'], issues: page.issues ?? [] };
  }
  async links(): Promise<PageLink[]> {
    return (this.page().links ?? []).map(([name, href]) => ({ name, href: new URL(href, 'https://shop.test/').href }));
  }
}

const SITE: SiteTarget = { id: 'shop', name: 'Shop', origin: 'https://shop.test/', startPath: '', locale: 'en' };

const pages = (): Record<string, FakePage> => ({
  '': { title: 'Home | Shop', links: [['About us', '/about'], ['Books', '/books?utm_source=nav'], ['Sign out', '/logout'], ['Catalogue (PDF)', '/files/list.pdf'], ['Partner', 'https://other.test/'], ['Top', '#top'], ['Admin', '/admin/panel']], buttons: ['Buy now'] },
  about: { title: 'About - Shop', links: [['Home', '/'], ['Books', '/books']], issues: [{ code: 'image-without-alt', detail: 'logo.png' }, { code: 'sum-mismatch', detail: 'not for a site' }] },
  books: { title: 'Books', links: [['Book 1', '/book/1'], ['Book 2', '/book/2'], ['Book 3', '/book/3'], ['Book 4', '/book/4']] },
  'book/1': { title: 'Book 1' },
  'book/2': { title: 'Book 2' },
  'book/3': { title: 'Book 3' },
  'book/4': { title: 'Book 4' },
  'admin/panel': { title: 'Admin' },
});

describe('exploreSite', () => {
  it('reads the pages of the site and never presses anything', async () => {
    const driver = new FakeSite(pages());
    const result = await exploreSite(driver, SITE, { maxPages: 20 });
    expect(driver.asked.every((what) => what.startsWith('reset ') || what.startsWith('open '))).toBe(true);
    expect(result.profile.pages.map((page) => page.route)).toEqual(['', 'about', 'books', 'admin/panel', 'book/1', 'book/2']);
    expect(result.stop).toBe('done');
  });

  it('does not follow other sites, action links, files or look-alike pages, and says how many it left', async () => {
    const driver = new FakeSite(pages());
    const result = await exploreSite(driver, SITE, { maxPages: 20 });
    expect(driver.asked).not.toContain('open logout');
    expect(driver.asked).not.toContain('open files/list.pdf');
    expect(result.skipped).toMatchObject({ otherSite: 1, action: 1, file: 1, alike: 2 });
  });

  it('stays out of what robots.txt asks visitors to stay out of', async () => {
    const driver = new FakeSite(pages());
    const result = await exploreSite(driver, SITE, { maxPages: 20, allowed: robotsRules('User-agent: *\nDisallow: /admin') });
    expect(driver.asked).not.toContain('open admin/panel');
    expect(result.skipped.robots).toBe(1);
  });

  it('names each page by its title, without the site name, and by what links call it', async () => {
    const result = await exploreSite(new FakeSite(pages()), SITE, { maxPages: 20 });
    const about = result.profile.pages.find((page) => page.route === 'about');
    expect(about?.names.en).toEqual(['About', 'About us']);
    expect(result.profile.startPageId).toBe('home');
    expect(result.profile.macros).toEqual([]);
  });

  it('draws a map the Lab can use: one screen per page, and where each link leads', async () => {
    const result = await exploreSite(new FakeSite(pages()), SITE, { maxPages: 20 });
    const home = result.map.states[0];
    expect(home?.path).toEqual([{ kind: 'open', source: '', pageId: 'home', path: '' }]);
    expect(home?.survey.buttons).toEqual(['Buy now']);
    const aboutId = result.map.states.find((state) => state.survey.url === 'about')?.id;
    expect(result.map.transitions).toContainEqual({ from: 's1', to: aboutId, action: { kind: 'click', name: 'About us' }, newMessages: [], changed: true });
  });

  it('stops at its page limit and says so', async () => {
    const result = await exploreSite(new FakeSite(pages()), SITE, { maxPages: 2 });
    expect(result.profile.pages).toHaveLength(2);
    expect(result.stop).toBe('limit');
    expect(result.map.truncated).toBe(true);
  });

  it('reports only the checks that mean the same on any site', async () => {
    const result = await exploreSite(new FakeSite(pages()), SITE, { maxPages: 20 });
    expect(result.findings.map((finding) => finding.code)).toEqual(['image-without-alt']);
    expect(result.findings[0]?.path).toEqual([{ kind: 'open', source: '', pageId: result.profile.pages[1]?.id, path: 'about' }]);
  });

  it('ends at once when the site asks for a human check', async () => {
    const site = pages();
    site['about'] = { title: 'Just a moment', held: 'bot-check' };
    const driver = new FakeSite(site);
    const result = await exploreSite(driver, SITE, { maxPages: 20 });
    expect(result.stop).toBe('bot-check');
    expect(result.profile.pages.map((page) => page.route)).toEqual(['']);
    expect(driver.asked).toEqual(['reset ', 'open ', 'open about']);
  });

  it('carries on past a page that does not load, and reports it', async () => {
    const site = pages();
    site['about'] = { title: 'About', broken: true };
    const result = await exploreSite(new FakeSite(site), SITE, { maxPages: 20 });
    expect(result.skipped.failed).toBe(1);
    expect(result.findings.some((finding) => finding.code === 'page-unreachable')).toBe(true);
    expect(result.profile.pages.map((page) => page.route)).toContain('books');
  });

  it('starts where the user asked, and can be stopped', async () => {
    const driver = new FakeSite(pages());
    const result = await exploreSite(driver, { ...SITE, startPath: 'books' }, { maxPages: 20, shouldStop: () => driver.asked.length >= 3 });
    expect(driver.asked[0]).toBe('reset books');
    expect(result.profile.pages[0]).toMatchObject({ id: 'home', route: 'books' });
    expect(result.stop).toBe('stopped');
  });

  it('does not call a page by a link that only jumps inside it', async () => {
    const driver = new FakeSite({
      '': { title: 'Site', links: [['Skip to content', '#content'], ['News', '/news']] },
      news: { title: 'Site', headings: [], links: [['Skip to content', '/news#content'], ['Home', '/']] },
    });
    const result = await exploreSite(driver, SITE, { maxPages: 5 });
    expect(result.profile.pages.flatMap((page) => page.names.en)).not.toContain('Skip to content');
    expect(result.map.transitions.map((move) => (move.action.kind === 'click' ? move.action.name : ''))).not.toContain('Skip to content');
    expect(result.profile.pages.find((page) => page.route === 'news')?.names.en[0]).toBe('News');
  });

  it('counts two addresses that show the very same page as one page', async () => {
    const home: FakePage = { title: 'All products', headings: ['All products'], links: [['Home', '/index.html'], ['Travel', '/travel']] };
    const driver = new FakeSite({ '': home, 'index.html': home, travel: { title: 'Travel', headings: ['Travel'], links: [['Home', '/index.html']] } });
    const result = await exploreSite(driver, SITE, { maxPages: 5 });
    expect(result.profile.pages.map((page) => page.route)).toEqual(['', 'travel']);
    expect(result.skipped.alike).toBe(1);
    // "Home" still leads somewhere known: to the one page both addresses show.
    const travel = result.map.states.find((state) => state.pageId !== 'home');
    expect(result.map.transitions).toContainEqual(expect.objectContaining({ from: travel?.id, to: 's1', action: { kind: 'click', name: 'Home' } }));
    expect(result.profile.pages[0]?.names.en).toContain('Home');
  });

  it('answers to "home page" on the first page of the site, and to a name with a comma also without it', async () => {
    const site = { '': { title: 'Welcome', links: [['Us', '/us']] as Array<[string, string]> }, us: { title: 'Contact us, open all day' } };
    const { profile } = await exploreSite(new FakeSite(site), SITE);
    const [first, second] = profile.pages;
    expect(first?.names.en).toEqual(expect.arrayContaining(['Welcome', 'home', 'home page']));
    expect(first?.names.ar).toEqual(expect.arrayContaining(['Welcome', 'الرئيسية', 'الصفحة الرئيسية']));
    expect(first?.names.en[0]).toBe('Welcome');
    expect(second?.names.en.slice(0, 2)).toEqual(['Contact us open all day', 'Contact us, open all day']);
    // What was explored by an earlier version gets the same names when it is read, and only once.
    expect(withSpokenNames(profile)).toEqual(profile);
    const { profile: other } = await exploreSite(new FakeSite({ '': { title: 'Welcome', links: [['Us', '/us']] }, us: { title: 'Home page' } }), SITE);
    expect(other.pages[0]?.names.en).not.toContain('home');
  });

  it('is stopped, not failed, when the page is closed under it', async () => {
    let stopped = false;
    const site = new FakeSite({ '': { title: 'Welcome' } });
    site.reset = () => {
      stopped = true;
      return Promise.reject(new Error('Target page, context or browser has been closed'));
    };
    expect(await exploreSite(site, SITE, { shouldStop: () => stopped })).toMatchObject({ stop: 'stopped', map: { states: [] } });
  });

  it('gives two pages that share a title different first names', async () => {
    const driver = new FakeSite({
      '': { title: 'All products', headings: ['All products'], links: [['next', '/page-2']], buttons: ['A'] },
      'page-2': { title: 'All products', headings: ['All products'], links: [['previous', '/']], buttons: ['B'] },
    });
    const result = await exploreSite(driver, SITE, { maxPages: 5 });
    const first = result.profile.pages.map((page) => page.names.en[0]);
    expect(new Set(first).size).toBe(2);
  });

  it('reports one cause once, however many pages show it, with the page count, the element and evidence', async () => {
    const thumb = (n: number): PageSurvey['issues'][number] => ({ code: 'unnamed-control', detail: 'a', element: `<a href="/book/${n}"> holding <img src=".../cover${n}.jpg" class="thumbnail"> with no alt text` });
    const script: PageSurvey['issues'][number] = { code: 'console-error', detail: 'Failed to load resource: net::ERR_BLOCKED at http://cdn.test/jquery.min.js?v=1' };
    const site = pages();
    (site[''] as FakePage).issues = [thumb(1), thumb(2), thumb(3), thumb(4), script];
    (site['about'] as FakePage).issues = [thumb(5), script];
    (site['books'] as FakePage).issues = [thumb(6), thumb(7), { ...script, detail: script.detail.replace('?v=1', '?v=2') }, { code: 'unnamed-control', detail: 'button', element: '<button class="close"> with nothing inside' }];
    const result = await exploreSite(new FakeSite(site), SITE, { maxPages: 20 });
    expect(result.findings.map((finding) => [finding.code, finding.count, finding.pages])).toEqual([
      ['unnamed-control', 7, 3],
      ['console-error', 3, 3],
      ['unnamed-control', 1, 1],
    ]);
    const links = result.findings[0];
    // The finding says which element it is, not just "a".
    expect(links?.detail).toBe('<a href="/book/1"> holding <img src=".../cover1.jpg" class="thumbnail"> with no alt text');
    // Evidence: a few examples, each with the page it was seen on.
    expect(links?.evidence).toEqual([1, 2, 3].map((n) => `<a href="/book/${n}"> holding <img src=".../cover${n}.jpg" class="thumbnail"> with no alt text (on /)`));
    expect(links?.seenOn).toEqual(['/', '/about', '/books']);
    expect(result.findings.every((finding) => finding.evidence.length > 0 && finding.evidence.every((line) => line.trim().length > 0))).toBe(true);
    expect(result.rawFindings).toBe(11);
  });

  it('counts several ids repeated on one page as one cause, and an id repeated on every page as another', async () => {
    const twice = (id: string): PageSurvey['issues'][number] => ({ code: 'duplicate-id', detail: id });
    const site = pages();
    (site[''] as FakePage).issues = [twice('menu')];
    (site['about'] as FakePage).issues = [twice('menu'), twice('mwMA'), twice('mwMQ'), twice('mwMg'), twice('mwMw')];
    const result = await exploreSite(new FakeSite(site), SITE, { maxPages: 20 });
    expect(result.findings.map((finding) => [finding.code, finding.detail, finding.count, finding.pages])).toEqual([
      ['duplicate-id', 'menu', 2, 2],
      ['duplicate-id', 'mwMA and 3 more ids on the same page', 4, 1],
    ]);
    expect(result.findings[1]?.evidence).toEqual(['mwMA (on /about)', 'mwMQ (on /about)', 'mwMg (on /about)']);
    expect(result.rawFindings).toBe(6);
  });

  it('keeps evidence for a finding that has no element: what was seen and where', async () => {
    const result = await exploreSite(new FakeSite(pages()), SITE, { maxPages: 20 });
    expect(result.findings[0]).toMatchObject({ code: 'image-without-alt', detail: 'logo.png', evidence: ['logo.png (on /about)'], seenOn: ['/about'], pages: 1, count: 1 });
  });

  it('groups what real sites showed to be one cause: a message naming its own page, an element with or without an id, look-alike raw texts', async () => {
    const blocked = (path: string): PageSurvey['issues'][number] => ({ code: 'console-error', detail: `Mixed Content: The page at 'https://shop.test/${path}' was loaded over HTTPS, but requested an insecure script 'http://cdn.test/lib.js'. This request has been blocked.` });
    const site = pages();
    (site[''] as FakePage).issues = [
      blocked(''),
      { code: 'image-without-alt', detail: 'a.png', element: '<img src=".../a.png" class="pic">' },
      { code: 'raw-text', detail: 'Example.com' },
      { code: 'raw-text', detail: 'news.example.co.uk' },
      { code: 'raw-text', detail: '{{refs|2}}' },
    ];
    (site['about'] as FakePage).issues = [blocked('about'), { code: 'image-without-alt', detail: 'b.png', element: '<img id="x7" src=".../b.png" class="pic">' }, { code: 'raw-text', detail: 'Other.org' }, { code: 'raw-text', detail: '{{links|a|b}}' }, { code: 'raw-text', detail: 'undefined' }];
    const result = await exploreSite(new FakeSite(site), SITE, { maxPages: 20 });
    expect(result.findings.map((finding) => [finding.code, finding.count, finding.pages])).toEqual([
      ['console-error', 2, 2],
      ['image-without-alt', 2, 2],
      ['raw-text', 3, 2],
      ['raw-text', 2, 2],
      ['raw-text', 1, 1],
    ]);
    // The page's own address is not part of the cause, and is not printed as if it were.
    expect(result.findings[0]?.detail).toBe("Mixed Content: The page at '(this page)' was loaded over HTTPS, but requested an insecure script 'http://cdn.test/lib.js'. This request has been blocked.");
    expect(result.findings[0]?.seenOn).toEqual(['/', '/about']);
    expect(result.findings[2]?.evidence).toEqual(['Example.com (on /)', 'news.example.co.uk (on /)', 'Other.org (on /about)']);
    expect(result.rawFindings).toBe(10);
  });
});
