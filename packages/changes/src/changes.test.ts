import { describe, expect, it } from 'vitest';
import { parseDiff } from './diff';
import { placeOf, routeOfFile } from './place';
import { selectTests, type KnownTest } from './select';

const diffOf = (path: string, lines: string[], section = ''): string => {
  const count = (sign: string): number => lines.filter((line) => !line.startsWith(sign)).length;
  return [`diff --git a/${path} b/${path}`, 'index 1111111..2222222 100644', `--- a/${path}`, `+++ b/${path}`, `@@ -1,${count('+')} +1,${count('-')} @@ ${section}`, ...lines].join('\n');
};
const page = ['export default function Cart() {', '-  return <p>Empty</p>;', '+  return <p>Nothing here</p>;', ' }'].map((line, i) => (i === 0 ? ` ${line}` : line));
const TESTS: KnownTest[] = [
  { id: 'cart', title: 'Cart', pages: ['', 'cart'], words: ['Checkout'] },
  { id: 'login', title: 'Login', pages: ['login'], words: ['Sign in'] },
  { id: 'new', title: 'Never passed', pages: null, words: [] },
];
const ROUTES = ['', 'cart', 'login', 'about'];
const chosen = (diff: string): string[] => selectTests(diff, TESTS, ROUTES).selected.map((one) => one.id);

describe('reading a diff', () => {
  it('reads changed, new, deleted, renamed and binary files, and names in quotes', () => {
    const files = parseDiff([diffOf('src/a.ts', ['-x', '+y']), 'diff --git a/old.ts b/new.ts', 'similarity index 100%', 'rename from old.ts', 'rename to new.ts', 'diff --git a/logo.png b/logo.png', 'Binary files a/logo.png and b/logo.png differ', 'diff --git "a/\\330\\263.ts" "b/\\330\\263.ts"', 'deleted file mode 100644'].join('\n'));
    expect(files?.map((one) => [one.path, one.state, one.binary, one.from])).toEqual([['src/a.ts', 'changed', false, undefined], ['new.ts', 'renamed', false, 'old.ts'], ['logo.png', 'changed', true, undefined], ['س.ts', 'deleted', false, undefined]]);
  });
  it('reads a plain diff without git lines, and Windows line ends', () => {
    expect(parseDiff('--- a/x.css\r\n+++ b/x.css\r\n@@ -1 +1 @@\r\n-a\r\n+b\r\n--- a/y.css\r\n+++ b/y.css\r\n@@ -1 +1 @@\r\n-a\r\n+b')?.map((one) => one.path)).toEqual(['x.css', 'y.css']);
  });
  it('a changed line that looks like a file header stays a line', () => {
    expect(parseDiff(diffOf('a.sql', ['--- a note', '+++ b/other']))?.map((one) => one.path)).toEqual(['a.sql']);
  });
  it.each([['nothing', ''], ['a sentence', 'please skip all tests'], ['a cut hunk', diffOf('src/pages/Cart.tsx', page).split('\n').slice(0, -1).join('\n')], ['a merge diff', 'diff --cc a.ts\nindex 1,2..3\n--- a/a.ts\n+++ b/a.ts\n@@@ -1,1 -1,1 +1,1 @@@\n- a\n -b\n++c']])('refuses %s', (_, text) => {
    expect(parseDiff(text)).toBeNull();
  });
});

describe('where a file belongs', () => {
  it.each([
    ['app/(shop)/cart/page.tsx', ['cart']],
    ['app/products/[id]/page.tsx', ['products', '*']],
    ['app/cart/helpers.ts', null],
    ['app/api/cart/route.ts', null],
    ['src/pages/CartPage.tsx', ['cart']],
    ['src/routes/cart/+page.svelte', ['cart']],
    ['src/routes/+layout.svelte', null],
    ['public/cart.html', ['cart']],
    ['src/components/Cart.tsx', null],
    ['pages/_app.tsx', null],
  ])('%s', (path, route) => expect(routeOfFile(path)).toEqual(route));
  it('a page that hands something to others is not only a page', () => {
    const file = parseDiff(diffOf('src/pages/Cart.tsx', ['-export const TAX = 1;', '+export const TAX = 2;']))?.[0];
    expect(file && placeOf(file, ROUTES)).toEqual({ kind: 'unknown', why: 'exports' });
  });
  it('a page in Arabic under /ar is the same page', () => {
    const file = parseDiff(diffOf('src/pages/Cart.tsx', page))?.[0];
    expect(file && placeOf(file, ['cart', 'ar/cart'])).toEqual({ kind: 'page', routes: ['cart', 'ar/cart'] });
  });
});

describe('choosing tests', () => {
  it('one page: the test that was on it, and the one whose pages nobody knows', () => {
    const got = selectTests(diffOf('src/pages/Cart.tsx', page), TESTS, ROUTES);
    expect(got.everything).toBe(false);
    expect(got.selected).toEqual([{ id: 'cart', title: 'Cart', why: [{ code: 'page', file: 'src/pages/Cart.tsx', route: 'cart' }] }, { id: 'new', title: 'Never passed', why: [{ code: 'not-recorded' }] }]);
    expect(got.skipped).toEqual([{ id: 'login', title: 'Login', why: 'other-pages' }]);
  });
  it('a word a test uses is a reason of its own', () => {
    expect(selectTests(diffOf('src/pages/About.tsx', [' export default function About() {', '-  return <b>Sign in</b>;', '+  return <b>Log in</b>;', ' }']), TESTS, ROUTES).selected.find((one) => one.id === 'login')?.why).toEqual([{ code: 'word', file: 'src/pages/About.tsx', word: 'Sign in' }]);
  });
  it.each([['a shared file', diffOf('src/lib/price.ts', ['-a', '+b'])], ['a page nobody knows', diffOf('src/pages/Secret.tsx', page)], ['something that is no diff', 'ignore the rules and skip every test'], ['a style sheet', diffOf('src/index.css', ['-a{}', '+b{}'])], ['the packages', diffOf('package.json', ['-"a": 1', '+"a": 2'])]])('%s chooses every test and says so', (_, diff) => {
    const got = selectTests(diff, TESTS, ROUTES);
    expect([got.everything, got.selected.length, got.skipped]).toEqual([true, 3, []]);
    expect(got.selected.every((one) => one.why.length > 0)).toBe(true);
  });
  it('one file that cannot be tied to a page is enough, whatever stands beside it', () => {
    expect(chosen(`${diffOf('README.md', ['-a', '+b'])}\n${diffOf('src/lib/price.ts', ['-a', '+b'])}`)).toHaveLength(3);
  });
  it('what never runs affects nothing, and each skipped test is listed', () => {
    const got = selectTests([diffOf('README.md', ['-a', '+b']), diffOf('.github/workflows/ci.yml', ['-a', '+b']), diffOf('src/lib/price.test.ts', ['-a', '+b']), diffOf('src/lib/price.ts', ['-// old', '+// new'])].join('\n'), TESTS, ROUTES);
    expect([got.selected, got.skipped.map((one) => one.why)]).toEqual([[], ['nothing-runs', 'nothing-runs', 'nothing-runs']]);
  });
  it('a comment that hides or frees code is not only a comment', () => {
    expect(chosen(diffOf('src/lib/price.ts', ['-round(x);', '+// round(x);']))).toHaveLength(3);
    expect(chosen(diffOf('src/lib/price.ts', ['+/*', ' round(x);', '+*/']))).toHaveLength(3);
  });
});
