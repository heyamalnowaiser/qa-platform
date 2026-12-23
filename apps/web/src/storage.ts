/**
 * Storage sits behind this interface so a server database can replace the
 * browser later without touching the rest of the app.
 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

const PREFIX = 'qa-platform:';

export class BrowserStore implements KeyValueStore {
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
      // Private mode or a full disk: the preference simply does not persist.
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
