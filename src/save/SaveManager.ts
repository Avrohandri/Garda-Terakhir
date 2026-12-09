import { parseSave, type SaveData } from './SaveData';

const KEY = 'garda-terakhir.save';

/** The part of `Storage` we use, so tests can pass a fake. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Loads and writes the save in localStorage. Storage can be missing or full
 * (private browsing, quota): the game then keeps working for this session.
 */
export class SaveManager {
  readonly data: SaveData;

  constructor(private readonly store: KeyValueStore | null = safeLocalStorage()) {
    let raw: string | null;
    try {
      raw = store?.getItem(KEY) ?? null;
    } catch {
      raw = null;
    }
    this.data = parseSave(raw);
  }

  /** Returns false if the save could not be written. */
  save(): boolean {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.data));
      return this.store !== null;
    } catch {
      return false;
    }
  }
}

function safeLocalStorage(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
