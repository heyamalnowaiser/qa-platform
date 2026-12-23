// Draws the desktop icon from the brand mark: one .ico holding PNG pictures at several sizes.
// Run once (`node scripts/make-icon.mjs`); the result is committed as apps/local/assets/icon.ico.
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '..');
const SIZES = [256, 64, 48, 32, 16];
// The same mark as the site's logo, with the brand's light-theme colours written in.
const MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0E5A5E"/><path d="M8 17l5 5 11-12" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="23" r="2.4" fill="#E0A04A"/></svg>';

const browser = await chromium.launch();
const pictures = [];
for (const size of SIZES) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0;background:transparent">${MARK.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</body>`);
  pictures.push(await page.screenshot({ omitBackground: true, type: 'png' }));
  await page.close();
}
await browser.close();

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(SIZES.length, 4);
const entries = [];
let offset = 6 + 16 * SIZES.length;
SIZES.forEach((size, index) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size === 256 ? 0 : size, 0);
  entry.writeUInt8(size === 256 ? 0 : size, 1);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pictures[index].length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += pictures[index].length;
  entries.push(entry);
});
const target = join(ROOT, 'apps', 'local', 'assets', 'icon.ico');
writeFileSync(target, Buffer.concat([header, ...entries, ...pictures]));
console.log(`Icon written: ${target}`);
