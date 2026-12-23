/**
 * Where the OpenRouter key lives. The provider only ever asks a vault for the key;
 * it never keeps a copy. The real vault (the Windows credential store) belongs to the
 * local app and is not part of this package.
 */
export interface KeyVault {
  get(): Promise<string | null>;
  set(key: string): Promise<void>;
  delete(): Promise<void>;
}

/**
 * Keeps the key in memory only. For tests. The key sits in a truly private field, so
 * printing or serialising the vault (or anything holding it) never shows the key.
 */
export class MemoryVault implements KeyVault {
  #key: string | null;

  constructor(initial: string | null = null) {
    this.#key = initial;
  }

  async get(): Promise<string | null> {
    return this.#key;
  }
  async set(key: string): Promise<void> {
    this.#key = key;
  }
  async delete(): Promise<void> {
    this.#key = null;
  }
}
