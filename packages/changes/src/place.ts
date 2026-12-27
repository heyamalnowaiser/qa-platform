import type { ChangedFile, Hunk } from './diff';

/**
 * Where a changed file belongs, from its name and the changed lines alone. The project itself is never read,
 * so the rules only say "this page" when the layout of the usual frameworks makes it so, and "cannot tell" otherwise.
 */
export type Place =
  /** The file of one page and nothing else, as far as the change shows. */
  | { kind: 'page'; routes: string[] }
  /** Not part of the running site. */
  | { kind: 'none'; why: 'about-the-code' | 'tests-only' | 'comments-only' }
  /** Everything has to be tested. */
  | { kind: 'unknown'; why: 'shared' | 'no-page' | 'exports' | 'binary' };

const ABOUT = /^(readme|changelog|contributing|license|licence|code_of_conduct|security|authors)(\.[\w-]+)*$/i;
const ABOUT_FILE = new Set(['.gitignore', '.gitattributes', '.editorconfig', '.prettierignore', '.eslintignore', '.gitlab-ci.yml', 'codeowners']);
const CODE = /\.(m|c)?[jt]sx?$/i;
const PAGE_FILE = /\.((m|c)?[jt]sx?|vue|svelte|astro|html?|php|ejs|hbs|pug|twig|erb|njk|jinja2?|cshtml|jsp)$/i;
const ROOTS = new Set(['pages', 'routes', 'views', 'screens', 'app']);
/** Folders that only hold the site and are no part of an address. */
const SITE_FOLDERS = new Set(['public', 'static', 'site', 'www', 'src', 'html', 'web', 'htdocs', 'dist']);
/** What frameworks themselves look for in the file of a page. No other file imports these. */
const CONVENTION = /^export\s+(default\b|(async\s+)?(const|let|var|function)\s+(metadata|viewport|generateMetadata|generateStaticParams|getServerSideProps|getStaticProps|getStaticPaths|getInitialProps|loader|action|actions|load|meta|links|headers|revalidate|dynamic|dynamicParams|runtime|config|prerender|ssr|csr|trailingSlash)\b)/;

const slug = (name: string): string => name.replace(/([a-z\d])([A-Z])/g, '$1-$2').replace(/[\s_]+/g, '-').toLowerCase();
/** An address as it is compared: no slashes at the ends, no "index", no file ending. */
const plain = (route: string): string => slug(route.replace(/^#?\/+|\/+$/g, '')).replace(/\.(html?|php)$/, '').replace(/(^|\/)index$/, '').replace(/\/$/, '');

const isComment = (path: string, text: string): boolean => {
  const line = text.trim();
  if (line === '') return true;
  if (CODE.test(path)) return /^\/\//.test(line) || /^\/\*(?:(?!\*\/).)*\*\/$/.test(line);
  if (/\.(css|scss|less)$/i.test(path)) return /^\/\*(?:(?!\*\/).)*\*\/$/.test(line);
  if (/\.html?$/i.test(path)) return /^<!--(?:(?!-->).)*-->$/.test(line);
  return false;
};

function outside(path: string): 'about-the-code' | 'tests-only' | null {
  const parts = path.split('/');
  const name = parts.at(-1) ?? '';
  if (['.github', '.gitlab', '.circleci', '.vscode', '.idea', '.husky'].includes(parts[0] ?? '')) return 'about-the-code';
  // A readme inside a folder of pages may itself be a page.
  if (parts.slice(0, -1).every((one) => !ROOTS.has(one) && one !== 'content' && one !== 'posts') && (ABOUT.test(name) || ABOUT_FILE.has(name.toLowerCase()))) return 'about-the-code';
  if (parts[0] === 'docs' && /\.mdx?$/i.test(name)) return 'about-the-code';
  if (/\.(test|spec|cy|stories)\.[\w.]+$/i.test(name) || parts.some((one) => one === '__tests__' || one === '__mocks__' || one === '__snapshots__') || ['test', 'tests', 'e2e', 'cypress'].includes(parts[0] ?? '')) return 'tests-only';
  return null;
}

/** The address a file stands for by the rules of the common frameworks, as segments; "*" stands for any one. Null when it is no page file. */
export function routeOfFile(path: string): Array<string | '*'> | null {
  if (!PAGE_FILE.test(path)) return null;
  const parts = path.split('/');
  const file = parts.pop() ?? '';
  const base = file.replace(PAGE_FILE, '');
  let at = -1;
  parts.forEach((one, i) => {
    if (ROOTS.has(one)) at = i;
  });
  if (at === -1) {
    // A plain site: the file is the address.
    if (!/\.(html?|php)$/i.test(file)) return null;
    const folders = [...parts];
    while (folders[0] !== undefined && SITE_FOLDERS.has(folders[0])) folders.shift();
    return plain([...folders, base].join('/')).split('/').filter(Boolean);
  }
  const root = parts[at];
  const inner = parts.slice(at + 1);
  if (inner[0] === 'api' || inner.some((one) => /^[_.@]/.test(one) || /^\[{1,2}\.\.\./.test(one) || one === 'components' || one === 'partials' || one === 'layouts')) return null;
  const nested = /^(\+page(\.server)?|page)$/.test(base);
  if (/^[_+]/.test(base) && !nested) return null;
  if (/^(layout|template|loading|error|global-error|not-found|default|middleware|route)$/i.test(base)) return null;
  // In an app folder only a "page" file is a page; anything beside it can be used from anywhere.
  if (root === 'app' && !nested) return null;
  const segments = nested ? inner : [...inner, ...(/^index$/i.test(base) ? [] : [base.length > 4 ? base.replace(/(Page|View|Screen|\.page|\.view)$/, '') : base])];
  return segments.filter((one) => !/^\(.*\)$/.test(one)).map((one) => (/^(\[.*\]|\$.+|:.+)$/.test(one) ? (/^\[{1,2}(locale|lang|lng)\]{1,2}$/i.test(one) ? '?' : '*') : slug(one)));
}

function matches(segments: ReadonlyArray<string>, route: string): boolean {
  const parts = plain(route).split('/').filter(Boolean);
  const fits = (wanted: readonly string[]): boolean => wanted.length === parts.length && wanted.every((one, i) => one === '*' || one === parts[i]);
  // A language in the address may or may not be part of what the platform knows the page by.
  const own = segments.filter((one) => one !== '?');
  return fits(own) || fits(segments.map((one) => (one === '?' ? '*' : one))) || (/^[a-z]{2}(-[a-z]{2})?$/.test(parts[0] ?? '') && fits(['*', ...own]));
}

/** The top-level line that the changed line stands in: from the hunk itself, or what git wrote behind the "@@". */
function scopes(hunk: Hunk): string[] {
  const out: string[] = [];
  let scope = hunk.section;
  for (const line of hunk.lines) {
    if (/^[^\s})\]/*]/.test(line.text)) scope = line.text;
    if (line.op !== ' ') out.push(scope);
  }
  return out;
}

/** Could another file use what was changed here? */
function mayBeUsedElsewhere(file: ChangedFile, segments: readonly string[]): boolean {
  const changed = file.hunks.flatMap((hunk) => hunk.lines.filter((line) => line.op !== ' ').map((line) => line.text));
  // A style sheet that a page loads is in force on every page visited after it.
  if (changed.some((text) => /import\s+['"][^'"]+['"]/.test(text))) return true;
  if (/\.vue$/i.test(file.path)) return file.hunks.some((hunk) => scopes(hunk).some((scope) => /^<style(?![^>]*\bscoped\b)/i.test(scope)));
  if (/\.svelte$/i.test(file.path)) return file.hunks.some((hunk) => scopes(hunk).some((scope) => /^<script[^>]*\bmodule\b/i.test(scope))) || changed.some((text) => text.includes(':global'));
  if (!CODE.test(file.path)) return false;
  const own = segments.at(-1) ?? 'home';
  return file.hunks.some((hunk) =>
    scopes(hunk).some((scope) => {
      const line = scope.trim();
      if (line === '' || /^import\b/.test(line) || /^['"]use (client|server)['"]/.test(line) || CONVENTION.test(line)) return false;
      // `function Cart() {` with "export default Cart" further down is the page as well.
      const name = /^(?:async\s+)?(?:function|const|class)\s+([A-Za-z]\w*)/.exec(line)?.[1];
      return !(name && /^[A-Z]/.test(name) && slug(name.replace(/(Page|View|Screen)$/, '')) === own);
    }),
  );
}

/** `routes`: the addresses of the pages the platform knows. */
export function placeOf(file: ChangedFile, routes: readonly string[]): Place {
  const names = [file.path, ...(file.from ? [file.from] : [])];
  const none = names.map(outside);
  if (none.every((one) => one !== null)) return { kind: 'none', why: none[0] ?? 'about-the-code' };
  if (file.binary) return { kind: 'unknown', why: 'binary' };
  const lines = file.hunks.flatMap((hunk) => hunk.lines.filter((line) => line.op !== ' '));
  if (file.state === 'changed' && lines.length > 0 && lines.every((line) => isComment(file.path, line.text))) return { kind: 'none', why: 'comments-only' };
  const found: string[] = [];
  for (const name of names) {
    const segments = routeOfFile(name);
    if (!segments) return { kind: 'unknown', why: 'shared' };
    const hit = routes.filter((route) => matches(segments, route));
    if (hit.length === 0) return { kind: 'unknown', why: 'no-page' };
    if (mayBeUsedElsewhere(file, segments)) return { kind: 'unknown', why: 'exports' };
    found.push(...hit);
  }
  return { kind: 'page', routes: [...new Set(found)] };
}
