/**
 * Storage sits behind this interface so a server database can replace the
 * browser later without touching the rest of the app.
 */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}
