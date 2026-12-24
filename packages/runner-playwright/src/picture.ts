import type { BrowserContext, Frame, Page } from '@playwright/test';
import { holdsSecret } from '@qa/core';
import type { Box, Coverage } from '@qa/runner-web';
import { AGENT_GLOBAL } from './agent-name';

/**
 * Takes the picture that goes with a step, with every secret painted over.
 *
 * The page under test is never touched. It is asked where it shows a secret, the picture is taken,
 * and it is asked again; only when both answers are the same are the boxes painted, on the picture
 * itself, in a separate empty page. When the answers keep changing, when a frame or a closed shadow
 * tree cannot be judged, or when painting fails, there is no picture: better none than a leaking one.
 */

export interface Picture {
  data?: string;
  unsafe?: true;
  /** Everything the page showed that could be read; null when not all of it could be. In memory only. */
  text: string | null;
}

interface Look {
  boxes: Box[];
  unsafe: boolean;
  text: string | null;
  width: number;
  height: number;
}

const TRIES = 4;
const SHOT = { caret: 'initial', timeout: 8000 } as const;
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A node as the browser's own inspector describes it: the only way to see inside a closed shadow tree. */
interface InspectedNode {
  backendNodeId: number;
  localName?: string;
  nodeName: string;
  nodeValue?: string;
  shadowRootType?: string;
  children?: InspectedNode[];
  shadowRoots?: InspectedNode[];
  contentDocument?: InspectedNode;
}

export class PictureTaker {
  private painter: Promise<{ context: BrowserContext; page: Page } | null> | null = null;

  constructor(private readonly context: BrowserContext) {}

  async close(): Promise<void> {
    const painter = await this.painter?.catch(() => null);
    this.painter = null;
    await painter?.context.close().catch(() => undefined);
  }

  async take(page: Page, secrets: readonly string[]): Promise<Picture> {
    try {
      let before = await this.look(page, secrets);
      for (let tries = 0; tries < TRIES; tries++) {
        if (before.unsafe) return { unsafe: true, text: before.text };
        // Without a secret to hide, animations are stopped for a clean picture. With one, the page must look exactly as it was measured.
        const plain = secrets.length === 0 && before.boxes.length === 0;
        const shot = await page.screenshot({ ...SHOT, ...(plain ? { type: 'jpeg', quality: 60, animations: 'disabled' } : { type: 'png', animations: 'allow' }) });
        const after = await this.look(page, secrets);
        if (after.unsafe) return { unsafe: true, text: after.text };
        if (JSON.stringify(before.boxes) === JSON.stringify(after.boxes)) {
          if (plain) return { data: `data:image/jpeg;base64,${shot.toString('base64')}`, text: after.text };
          const data = await this.paint(shot, after);
          return data ? { data, text: after.text } : { unsafe: true, text: after.text };
        }
        before = after;
        await wait(60);
      }
      return { unsafe: true, text: null };
    } catch {
      // No picture is better than a stalled run; the text evidence still stands. With a secret about, it is said why.
      return secrets.length > 0 ? { unsafe: true, text: null } : { text: null };
    }
  }

  /** Asks every frame where it shows a secret, in the coordinates of the whole picture. */
  private async look(page: Page, secrets: readonly string[]): Promise<Look> {
    const main = await this.ask(page.mainFrame(), secrets);
    if (!main) return { boxes: [], unsafe: secrets.length > 0, text: null, width: 0, height: 0 };
    const out: Look = { boxes: [...main.boxes], unsafe: main.unsafe, text: main.text, width: main.width, height: main.height };
    for (const frame of page.frames()) {
      if (frame === page.mainFrame() || frame.isDetached()) continue;
      const place = await this.placeOf(frame);
      if (place === 'hidden') continue;
      const inside = await this.ask(frame, secrets);
      if (!inside) out.text = null;
      else if (out.text !== null) out.text += `\n${inside.text}`;
      if (place === 'unknown') {
        if (secrets.length > 0) out.unsafe = true;
        continue;
      }
      if (!inside || inside.unsafe || (place.scaled && inside.boxes.length > 0)) {
        // Something in there cannot be judged or placed: the whole frame is covered.
        if (secrets.length > 0 || inside?.boxes.length) out.boxes.push(place.box);
        continue;
      }
      for (const box of inside.boxes) out.boxes.push({ ...box, x: box.x + place.x, y: box.y + place.y });
    }
    if (secrets.length > 0 && !out.unsafe) {
      const closed = await this.closedTrees(page, secrets);
      if (closed === null) out.unsafe = true;
      else out.boxes.push(...closed);
    }
    return out;
  }

  private async ask(frame: Frame, secrets: readonly string[]): Promise<Coverage | null> {
    const answer = frame.evaluate(([name, list]) => (window as unknown as Record<string, { cover(list: string): unknown } | undefined>)[name as string]?.cover(list as string) ?? null, [AGENT_GLOBAL, JSON.stringify(secrets)] as const);
    // A frame that never finishes loading must not hold the run.
    return (await Promise.race([answer.catch(() => null), wait(3000).then(() => null)])) as Coverage | null;
  }

  /** Where a frame sits in the picture. Frames inside frames add up. */
  private async placeOf(frame: Frame): Promise<{ x: number; y: number; scaled: boolean; box: Box } | 'hidden' | 'unknown'> {
    let x = 0;
    let y = 0;
    let scaled = false;
    let box: Box | undefined;
    try {
      for (let at: Frame | null = frame; at?.parentFrame(); at = at.parentFrame()) {
        const element = await at.frameElement();
        const own = await element.evaluate((node) => {
          const el = node as HTMLElement;
          const rect = el.getBoundingClientRect();
          return { x: rect.left, y: rect.top, w: rect.width, h: rect.height, left: el.clientLeft, top: el.clientTop, padX: parseFloat(getComputedStyle(el).paddingLeft) || 0, padY: parseFloat(getComputedStyle(el).paddingTop) || 0, scaled: Math.abs(rect.width - el.offsetWidth) > 1 || Math.abs(rect.height - el.offsetHeight) > 1, turned: getComputedStyle(el).transform };
        });
        await element.dispose();
        if (own.w <= 0 || own.h <= 0) return 'hidden';
        const moved = own.turned === 'none' || /^matrix\(1, 0, 0, 1,/.test(own.turned);
        scaled ||= own.scaled || !moved;
        const inner: Box | undefined = box;
        box = inner ? { x: inner.x + own.x + own.left + own.padX, y: inner.y + own.y + own.top + own.padY, w: inner.w, h: inner.h } : { x: Math.floor(own.x), y: Math.floor(own.y), w: Math.ceil(own.w) + 1, h: Math.ceil(own.h) + 1 };
        x += own.x + own.left + own.padX;
        y += own.y + own.top + own.padY;
        // A frame inside a scaled frame has no simple place any more.
        if (scaled && at !== frame) return 'unknown';
      }
    } catch {
      return 'unknown';
    }
    return box ? { x, y, scaled, box } : 'unknown';
  }

  /**
   * Closed shadow trees are out of reach for code in the page. The browser's inspector can read their
   * text: one that shows a secret makes the picture unsafe, one that holds a field or a drawing is covered.
   */
  private async closedTrees(page: Page, secrets: readonly string[]): Promise<Box[] | null> {
    let session;
    try {
      session = await this.context.newCDPSession(page);
      const { root } = (await session.send('DOM.getDocument', { depth: -1, pierce: true })) as unknown as { root: InspectedNode };
      const hosts: Array<{ host: InspectedNode; tree: InspectedNode }> = [];
      const walk = (node: InspectedNode): void => {
        for (const tree of node.shadowRoots ?? []) {
          if (tree.shadowRootType === 'closed') hosts.push({ host: node, tree });
          if (tree.shadowRootType !== 'user-agent') walk(tree);
        }
        node.children?.forEach(walk);
        if (node.contentDocument) walk(node.contentDocument);
      };
      walk(root);
      const boxes: Box[] = [];
      for (const { host, tree } of hosts) {
        const texts: string[] = [];
        let blind = false;
        const read = (node: InspectedNode): void => {
          const tag = (node.localName ?? '').toLowerCase();
          if (tag === 'style' || tag === 'script') return;
          if (node.nodeName === '#text') texts.push(node.nodeValue ?? '');
          if (['input', 'textarea', 'select', 'canvas', 'video', 'iframe', 'img', 'object', 'embed'].includes(tag)) blind = true;
          node.children?.forEach(read);
          node.shadowRoots?.forEach(read);
        };
        read(tree);
        if (holdsSecret(texts.join(''), secrets)) return null;
        if (!blind) continue;
        const model = await session.send('DOM.getBoxModel', { backendNodeId: host.backendNodeId }).catch(() => null);
        if (!model) continue;
        const quad = model.model.border;
        const xs = quad.filter((_n, i) => i % 2 === 0);
        const ys = quad.filter((_n, i) => i % 2 === 1);
        boxes.push({ x: Math.floor(Math.min(...xs)), y: Math.floor(Math.min(...ys)), w: Math.ceil(Math.max(...xs) - Math.min(...xs)) + 1, h: Math.ceil(Math.max(...ys) - Math.min(...ys)) + 1 });
      }
      return boxes;
    } catch {
      return null;
    } finally {
      await session?.detach().catch(() => undefined);
    }
  }

  private async paint(shot: Buffer, look: Look): Promise<string | null> {
    this.painter ??= (async () => {
      const context = await this.context.browser()?.newContext({ offline: true });
      return context ? { context, page: await context.newPage() } : null;
    })();
    const painter = await this.painter;
    if (!painter) return null;
    return painter.page.evaluate(
      async ([png, boxes, width, height]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png as string}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const pen = canvas.getContext('2d');
        if (!pen || !(width as number) || !(height as number)) return null;
        pen.drawImage(image, 0, 0);
        pen.fillStyle = '#334155';
        const sx = image.naturalWidth / (width as number);
        const sy = image.naturalHeight / (height as number);
        for (const box of boxes as Array<{ x: number; y: number; w: number; h: number }>) pen.fillRect(Math.floor(box.x * sx), Math.floor(box.y * sy), Math.ceil(box.w * sx) + 1, Math.ceil(box.h * sy) + 1);
        return canvas.toDataURL('image/jpeg', 0.6);
      },
      [shot.toString('base64'), look.boxes, look.width, look.height] as const,
    );
  }
}
