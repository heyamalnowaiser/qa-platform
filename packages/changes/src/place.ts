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

/**
 * Documentation by its name: without an ending, with the name of a licence, or with the ending of a written text.
 * Any other ending is code or data that may run ("security.ts", "license.php"), whatever the name says.
 */
const ABOUT = /^(readme|changelog|contributing|license|licence|code_of_conduct|security|authors)(([-_.][\w-]+)*\.(md|markdown|txt|text|rst|adoc|asciidoc|org|textile|rdoc)|[-.](mit|apache|bsd|gpl|lgpl|agpl|mpl|isc|cc0|unlicense|zlib)([-.]?\d+)*)?$/i;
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
  // An .mdx file holds code.
  if (parts[0] === 'docs' && /\.md$/i.test(name)) return 'about-the-code';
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

/** The top-level line that the changed line stands in: from the hunk itself, or what git wrote behind the "@@". Null when neither says it. */
function scopes(hunk: Hunk): Array<string | null> {
  const out: Array<string | null> = [];
  let scope = hunk.section.trim() === '' && hunk.start > 1 ? null : hunk.section;
  for (const line of hunk.lines) {
    if (/^[^\s})\]/*]/.test(line.text)) scope = line.text;
    if (line.op !== ' ') out.push(scope);
  }
  return out;
}

const BLOCK = /^(?:\s*<(?:script|style)|<template)\b/i;
const BLOCK_END = /^(?:\s*<\/(?:script|style)|<\/template)>/i;

/**
 * May a change in a file made of blocks (Vue, Svelte, Astro) reach other pages: through a style that is not kept to the
 * file, or through the module script of a Svelte file? The block is read from the hunk. When its tag is out of sight,
 * the lines have to show that they are neither; otherwise nobody knows, and that is a yes.
 */
function blockReachesOut(path: string, hunk: Hunk): boolean {
  const svelte = /\.svelte$/i.test(path);
  const vue = /\.vue$/i.test(path);
  const part: { open: string | null; close: string | null; lines: Hunk['lines'] } = { open: null, close: null, lines: [] };
  const reaches = (): boolean => {
    const { open, close, lines } = part;
    if (!lines.some((line) => line.op !== ' ' && line.text.trim() !== '')) return false;
    if (lines.some((line) => /:global\b/.test(line.text))) return true;
    if (open !== null) {
      // A tag that goes on in the next line does not show all it says.
      if (/^\s*<style/i.test(open)) return !open.includes('>') || (vue ? !/\bscoped\b/.test(open) : /\bglobal\b/.test(open));
      return svelte && /^\s*<script/i.test(open) && (!open.includes('>') || /\bmodule\b/.test(open));
    }
    if (close !== null) return /style/i.test(close) || (svelte && /script/i.test(close));
    // A tag at the start of a line is markup. A line of a program is no style, and in a Svelte file it may be the module's.
    if (lines.some((line) => /^\s*<\/?[A-Za-z]/.test(line.text))) return false;
    return svelte || !lines.some((line) => /^\s*(?:import|export|const|let|var|function|async|await|return|if)\b/.test(line.text));
  };
  for (const line of hunk.lines) {
    if (BLOCK.test(line.text)) {
      if (reaches()) return true;
      Object.assign(part, { open: line.text, close: null, lines: [line] });
      if (/<\/(script|style|template)>\s*$/i.test(line.text)) {
        if (reaches()) return true;
        Object.assign(part, { open: '', close: null, lines: [] });
      }
    } else if (BLOCK_END.test(line.text)) {
      part.close = line.text;
      if (reaches()) return true;
      // Between the blocks: the markup of a Svelte or Astro file, and nothing in a Vue file.
      Object.assign(part, { open: '', close: null, lines: [] });
    } else part.lines.push(line);
  }
  return reaches();
}

/** Could another file use what was changed here? */
function mayBeUsedElsewhere(file: ChangedFile, segments: readonly string[]): boolean {
  const changed = file.hunks.flatMap((hunk) => hunk.lines.filter((line) => line.op !== ' ').map((line) => line.text));
  // A style sheet that a page loads is in force on every page visited after it.
  if (changed.some((text) => /import\s+['"][^'"]+['"]/.test(text))) return true;
  if (/\.(vue|svelte|astro)$/i.test(file.path)) return file.hunks.some((hunk) => blockReachesOut(file.path, hunk));
  if (!CODE.test(file.path)) return false;
  const own = segments.at(-1) ?? 'home';
  return file.hunks.some((hunk) =>
    scopes(hunk).some((scope) => {
      if (scope === null) return true;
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
