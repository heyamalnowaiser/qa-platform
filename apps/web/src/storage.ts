import type { KeyValueStore } from '@qa/workspace';

export type { KeyValueStore };

const PREFIX = 'qa-platform:';

export class BrowserStore implements KeyValueStore {
  /** Called when saved work did not fit or could not be kept, so the interface can say so. */
  onError: (() => void) | null = null;
  /** Called with the key when another window of the same browser changed something. */
  onOther: ((key: string) => void) | null = null;

  constructor() {
    if (typeof window !== 'undefined') window.addEventListener('storage', (event) => event.storageArea === localStorage && event.key?.startsWith(PREFIX) && this.onOther?.(event.key.slice(PREFIX.length)));
  }

  get(key: string): string | null {
    try {
      return localStorage.getItem(PREFIX + key);
    } catch {
      return null;
    }
  }
  set(key: string, value: string): void {
    try {
      localStorage.setItem(PREFIX + key, value);
    } catch {
      // Private mode or a full disk. A lost preference is no harm; lost work must be said.
      if (key.startsWith('workspace')) this.onError?.();
    }
  }
  remove(key: string): void {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      // Nothing to remove.
    }
  }
}
