import { judgeVisual } from '@qa/checks';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { comparePictures } from './picture-diff';

/** A white page with black marks at the given places. */
function page(marks: Array<[x: number, y: number, side: number]>): Buffer {
  const png = new PNG({ width: 1000, height: 2000 });
  png.data.fill(255);
  for (const [x, y, side] of marks) for (let dy = 0; dy < side; dy++) for (let dx = 0; dx < side; dx++) png.data.set([0, 0, 0, 255], ((y + dy) * 1000 + x + dx) * 4);
  return PNG.sync.write(png);
}
const url = (picture: Buffer): string => `data:image/png;base64,${picture.toString('base64')}`;
const judge = (before: Buffer, now: Buffer) => judgeVisual(comparePictures(url(before), now, now).facts);

describe('a small change on a long page', () => {
  it('is a change when it stands in one place, and nothing is made of a page that stayed the same', () => {
    expect(judge(page([[100, 100, 40]]), page([[100, 100, 40]])).result).toBe('passed');
    // 64 of two million pixels, far below the share that counts as drawing noise.
    expect(judge(page([[100, 100, 40]]), page([[100, 100, 40], [502, 1202, 8]])).result).toBe('failed');
  }, 30_000);
});
