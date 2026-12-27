import type { TwinNode } from './page';

/**
 * Finds the same element on the page in the other language. The words differ, so the elements are paired by what
 * does not: the kind of element, its name in the code, its place among its neighbours, and the numbers in it.
 */

const digits = (text: string): string => (text.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).match(/\d+(?:[.,]\d+)*/g) ?? []).join(' ');
const numbers = new WeakMap<TwinNode, string>();
const numbersIn = (node: TwinNode): string => {
  let out = numbers.get(node);
  if (out === undefined) {
    out = [digits(node.text), ...node.kids.map(numbersIn)].filter(Boolean).join(' ');
    numbers.set(node, out);
  }
  return out;
};

/** The same kind of element by the same name in the code. A green message and a red one are not. */
export const alike = (a: TwinNode, b: TwinNode): boolean => a.tag === b.tag && a.mark === b.mark;

function score(a: TwinNode, b: TwinNode): number {
  if (a.tag !== b.tag) return -1;
  let out = 2;
  if (a.mark === b.mark) out += 3;
  else if (a.mark !== '' && b.mark !== '') out -= 1;
  const [x, y] = [numbersIn(a), numbersIn(b)];
  if (x !== '' || y !== '') out += x === y ? 3 : -1;
  if (a.kids.length === b.kids.length) out += 1;
  return out;
}

const NEIGHBOURS = 400;

export interface Pairing {
  /** From the first page to the second, by path. */
  pairs: Map<string, TwinNode>;
  onlyFirst: TwinNode[];
  onlySecond: TwinNode[];
}

/** Lines up two lists of children in their order, with the best total likeness. */
function lineUp(a: readonly TwinNode[], b: readonly TwinNode[]): Array<[TwinNode | null, TwinNode | null]> {
  const [n, m] = [a.length, b.length];
  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const at = (i: number, j: number): number => best[i]?.[j] ?? 0;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const like = score(a[i] as TwinNode, b[j] as TwinNode);
      (best[i] as Float64Array)[j] = Math.max(at(i + 1, j), at(i, j + 1), like > 0 ? like + at(i + 1, j + 1) : 0);
    }
  }
  const out: Array<[TwinNode | null, TwinNode | null]> = [];
  let [i, j] = [0, 0];
  while (i < n || j < m) {
    const [x, y] = [a[i] ?? null, b[j] ?? null];
    const like = x && y ? score(x, y) : -1;
    if (x && y && like > 0 && Math.abs(at(i, j) - (like + at(i + 1, j + 1))) < 1e-9) {
      out.push([x, y]);
      i++;
      j++;
    } else if (y === null || (x && at(i + 1, j) >= at(i, j + 1))) {
      out.push([x, null]);
      i++;
    } else {
      out.push([null, y]);
      j++;
    }
  }
  return out;
}

export function pairPages(first: TwinNode, second: TwinNode): Pairing {
  const out: Pairing = { pairs: new Map([[first.path, second]]), onlyFirst: [], onlySecond: [] };
  const visit = (a: TwinNode, b: TwinNode): void => {
    for (const [x, y] of lineUp(a.kids.slice(0, NEIGHBOURS), b.kids.slice(0, NEIGHBOURS))) {
      if (x && y) {
        out.pairs.set(x.path, y);
        visit(x, y);
      } else if (x) out.onlyFirst.push(x);
      else if (y) out.onlySecond.push(y);
    }
  };
  visit(first, second);
  return out;
}
