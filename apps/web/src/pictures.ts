import type { Locale } from '@qa/core';
import { checkPicturesOf, isPicture, newId, PICTURE_MAX, picturesOf, type PictureStore } from '@qa/workspace';
import { t } from './i18n';
import { isLocal, LocalPictures } from './local';
import { currentProject, localStore, workspace } from './session';
import { h } from './ui';

/** Pictures in the browser's own database: far more room than the text storage, and still only on this device. */
class BrowserPictures implements PictureStore {
  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('qa-platform-pictures', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('pictures');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('no picture storage'));
    });
  }

  private async use<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const transaction = db.transaction('pictures', mode);
        const request = work(transaction.objectStore('pictures'));
        // Kept only once the whole transaction is: a full disk fails there, not at the request.
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error('picture not kept'));
      });
    } finally {
      db.close();
    }
  }

  async put(id: string, dataUrl: string): Promise<void> {
    await this.use('readwrite', (store) => store.put(dataUrl, id));
  }

  async get(id: string): Promise<string | null> {
    const value: unknown = await this.use('readonly', (store) => store.get(id));
    return isPicture(value) ? value : null;
  }

  async remove(ids: readonly string[]): Promise<void> {
    for (const id of ids) await this.use('readwrite', (store) => store.delete(id));
  }
}

const browser = new BrowserPictures();
export const pictures = (): PictureStore => (isLocal ? new LocalPictures(currentProject()?.info.id ?? 'demo') : browser);

const SIDE = 1400;

/**
 * Draws the chosen file again as a plain JPEG. That makes it small, and leaves behind what a photo
 * carries unseen (the place it was taken, the device), and anything that is not a picture at all.
 */
async function redraw(file: File): Promise<string | null> {
  try {
    const image = await createImageBitmap(file);
    for (const [side, quality] of [[SIDE, 0.85], [1000, 0.7], [700, 0.6]] as const) {
      const scale = Math.min(1, side / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const pen = canvas.getContext('2d');
      if (!pen) return null;
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      const drawn = canvas.toDataURL('image/jpeg', quality);
      if (drawn.length <= PICTURE_MAX && isPicture(drawn)) return drawn;
    }
    return null;
  } catch {
    return null;
  }
}

/** Keeps a picture the person chose. Null when it is not one or could not be kept. */
export async function keepPicture(file: File): Promise<string | null> {
  const drawn = await redraw(file);
  if (!drawn) return null;
  const id = newId('pic');
  try {
    await pictures().put(id, drawn);
    return id;
  } catch {
    return null;
  }
}

/**
 * Removes the pictures that `before` pointed at and nothing points at any more. Only once the change is saved:
 * the work that is still in its place would otherwise point at pictures that are gone.
 */
export function dropPictures(before: ReadonlySet<string>): void {
  const now = picturesOf(workspace.value);
  const gone = [...before].filter((id) => !now.has(id));
  if (gone.length === 0 || !workspace.stored) return;
  // Taken now: another project may be open by the time the change is on the disk.
  const [place, project] = [pictures(), currentProject()?.info.id];
  const saved = localStore ? localStore.settled(project ? `workspace:${project}` : 'workspace') : Promise.resolve(true);
  void saved.then((yes) => (yes ? place.remove(gone) : undefined)).catch(() => undefined);
}

/** What a person attached, for the export file. The visual check's own pictures stay here. */
export async function allPictures(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const own = new Set(checkPicturesOf(workspace.value));
  for (const id of picturesOf(workspace.value)) {
    if (own.has(id)) continue;
    const picture = await pictures().get(id).catch(() => null);
    if (picture) out[id] = picture;
  }
  return out;
}

export function picturesView(locale: Locale, ids: readonly string[]): HTMLElement {
  const box = h('div', { class: 'pictures', 'data-testid': 'pictures' });
  for (const id of ids) {
    const slot = h('div');
    box.append(slot);
    void pictures()
      .get(id)
      .catch(() => null)
      .then((src) => slot.replaceChildren(src ? h('img', { src, alt: t(locale, 'mPictureAlt'), class: 'evidence-shot', 'data-testid': 'manual-picture' }) : h('p', { class: 'muted' }, t(locale, 'mPictureGone'))));
  }
  return box;
}
