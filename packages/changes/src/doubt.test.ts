import { describe, expect, it } from 'vitest';
import { selectTests, type KnownTest } from './select';

const diffOf = (path: string, lines: string[], section = '', start = 40): string => {
  const count = (sign: string): number => lines.filter((line) => !line.startsWith(sign)).length;
  return [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`, `@@ -${start},${count('+')} +${start},${count('-')} @@${section ? ` ${section}` : ''}`, ...lines].join('\n');
};
const TESTS: KnownTest[] = [{ id: 'cart', title: 'Cart', pages: ['cart'], words: [] }, { id: 'login', title: 'Login', pages: ['login'], words: [] }];
const chosen = (diff: string): string[] => selectTests(diff, TESTS, ['cart', 'login']).selected.map((one) => one.id);
const EDIT = ['-a', '+b'];

describe('a name alone never makes code into documentation', () => {
  it.each(['src/security.ts', 'src/components/Security.tsx', 'lib/authors.js', 'license.php', 'security.html', 'src/changelog.vue', 'server/license.py', 'README.js', 'docs/live.mdx', 'src/contributing.css', 'src/security.config.json', 'license-check'])('%s chooses every test', (path) => {
    expect(chosen(diffOf(path, EDIT))).toEqual(['cart', 'login']);
  });
  it.each(['README', 'README.md', 'README.ar.md', 'readme-ar.md', 'LICENSE', 'LICENSE-MIT', 'LICENSE-APACHE-2.0', 'LICENCE.txt', 'CHANGELOG.rst', 'AUTHORS', 'SECURITY.adoc', 'CODE_OF_CONDUCT.md', 'packages/core/README.markdown', '.gitignore', 'CODEOWNERS', 'docs/guide.md'])('%s chooses none', (path) => {
    expect(chosen(diffOf(path, EDIT))).toEqual([]);
  });
});

describe('a change that may reach further than its page chooses every test', () => {
  const ALL = ['cart', 'login'];
  it.each([
    ['a global style of a Vue page, with its tag', 'src/pages/Cart.vue', [' <style>', ' .total {', '-  color: red;', '+  color: blue;', ' }', ' </style>'], ''],
    ['a style of a Vue page, tag out of sight', 'src/pages/Cart.vue', [' .total {', '-  color: red;', '+  color: blue;', ' }'], 'const total = 1'],
    ['a scoped style that lost its mark', 'src/pages/Cart.vue', ['-<style scoped>', '+<style>', ' .a {}'], ''],
    ['a scoped style with a global part', 'src/pages/Cart.vue', [' <style scoped>', ' :global(.btn) {', '-  color: red;', '+  color: blue;', ' }'], ''],
    ['the module script of a Svelte page, with its tag', 'src/routes/cart/+page.svelte', [' <script module>', '-  export const TAX = 1;', '+  export const TAX = 2;', ' </script>'], ''],
    ['a script of a Svelte page, tag out of sight', 'src/routes/cart/+page.svelte', ['-  export const TAX = 1;', '+  export const TAX = 2;', ' </script>'], ''],
    ['an exported helper, nothing behind the @@', 'src/pages/Cart.tsx', ['   const rate = 1;', '-  return x;', '+  return x * rate;'], ''],
  ])('%s', (_, path, lines, section) => expect(chosen(diffOf(path, lines, section))).toEqual(ALL));

  it.each([
    ['the template of a Vue page', 'src/pages/Cart.vue', ['   <div>', '-    <p>Empty</p>', '+    <p>Nothing</p>', '   </div>'], ''],
    ['the script of a Vue page', 'src/pages/Cart.vue', [' <script setup>', '-const a = 1', '+const a = 2', ' </script>'], ''],
    ['a scoped style of a Vue page', 'src/pages/Cart.vue', [' <style scoped>', '-.a { color: red }', '+.a { color: blue }', ' </style>'], ''],
    ['the own script of a Svelte page', 'src/routes/cart/+page.svelte', [' <script>', '-  let a = 1;', '+  let a = 2;', ' </script>'], ''],
    ['the markup of a Svelte page', 'src/routes/cart/+page.svelte', [' </script>', '-<p>Empty</p>', '+<p>Nothing</p>'], ''],
    ['the page function, named behind the @@', 'src/pages/Cart.tsx', ['-  return 1;', '+  return 2;'], 'export default function Cart() {'],
  ])('and %s stays the page', (_, path, lines, section) => expect(chosen(diffOf(path, lines, section))).toEqual(['cart']));
});
