import type { VisualFacts } from '@qa/checks';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

/** How different two colours must be to count (0 is any difference, 1 is only black against white). */
const COLOUR = 0.1;
/** The side of the small square in which changes are counted together. */
const SQUARE = 24;

const read = (data: Buffer): PNG => PNG.sync.read(data);
const fromDataUrl = (url: string): Buffer | null => (url.startsWith('data:image/png;base64,') ? Buffer.from(url.slice('data:image/png;base64,'.length), 'base64') : null);

/** Puts a picture on a canvas of the given size, so two pages of different length can be laid over each other. */
function onCanvas(picture: PNG, width: number, height: number): PNG {
  if (picture.width === width && picture.height === height) return picture;
  const canvas = new PNG({ width, height, fill: true });
  canvas.data.fill(0);
  PNG.bitblt(picture, canvas, 0, 0, Math.min(picture.width, width), Math.min(picture.height, height), 0, 0);
  return canvas;
}

/** One byte per pixel: 1 where the two pictures differ. */
function differing(a: PNG, b: PNG): { mask: Uint8Array; count: number } {
  const out = Buffer.alloc(a.width * a.height * 4);
  const count = pixelmatch(a.data, b.data, out, a.width, a.height, { threshold: COLOUR, diffMask: true });
  const mask = new Uint8Array(a.width * a.height);
  // With diffMask only real differences are drawn, so any opaque pixel is one. Smoothed edges are drawn in yellow and do not count.
  for (let i = 0; i < mask.length; i++) mask[i] = (out[i * 4 + 3] ?? 0) > 0 && out[i * 4 + 1] === 0 ? 1 : 0;
  return { mask, count };
}

/**
 * Compares the accepted picture with the page now. The second picture of the page, taken a moment
 * later, shows what moves by itself; those places are left out of the comparison.
 */
export function comparePictures(before: string | null, first: Buffer, second: Buffer): { facts: VisualFacts; diff?: Buffer } {
  const now = read(first);
  const later = read(second);
  const width = Math.max(now.width, later.width);
  const height = Math.max(now.height, later.height);
  const moving = differing(onCanvas(now, width, height), onCanvas(later, width, height));
  const pixels = now.width * now.height;
  const oldData = before ? fromDataUrl(before) : null;
  if (!oldData) return { facts: { hasBefore: false, pixels, changed: 0, moving: moving.count } };
  const old = read(oldData);
  const w = Math.max(old.width, now.width);
  const h = Math.max(old.height, now.height);
  const a = onCanvas(old, w, h);
  const b = onCanvas(now, w, h);
  const { mask } = differing(a, b);
  const diff = new PNG({ width: w, height: h });
  let changed = 0;
  /** Changed pixels per small square. */
  const squares = new Map<number, number>();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const restless = x < width && y < height && moving.mask[y * width + x] === 1;
      const isNew = mask[i] === 1 && !restless;
      if (isNew) {
        changed++;
        const square = Math.floor(y / SQUARE) * w + Math.floor(x / SQUARE);
        squares.set(square, (squares.get(square) ?? 0) + 1);
      }
      // The page now, faded, with the changes in strong red.
      const grey = Math.round(((b.data[i * 4] ?? 0) * 0.3 + (b.data[i * 4 + 1] ?? 0) * 0.59 + (b.data[i * 4 + 2] ?? 0) * 0.11) * 0.25 + 191);
      diff.data.set(isNew ? [214, 0, 60, 255] : [grey, grey, grey, 255], i * 4);
    }
  }
  const facts: VisualFacts = { hasBefore: true, sameSize: old.width === now.width && old.height === now.height, before: `${old.width}x${old.height}`, now: `${now.width}x${now.height}`, pixels: w * h, changed, together: Math.max(0, ...squares.values()), moving: moving.count };
  return { facts, ...(changed > 0 ? { diff: PNG.sync.write(diff) } : {}) };
}
