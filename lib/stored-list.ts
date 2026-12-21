import { useSyncExternalStore } from "react";

export interface StoredList<T> {
  get(): readonly T[];
  update(change: (items: readonly T[]) => readonly T[]): void;
  subscribe(listener: () => void): () => void;
}

const EMPTY: readonly never[] = [];

/** A list kept in web storage. If storage is unavailable, it lives in memory instead. */
export function createStoredList<T>(key: string, area: "localStorage" | "sessionStorage"): StoredList<T> {
  const listeners = new Set<() => void>();
  let items: readonly T[] = EMPTY;
  let raw: string | null = null;
  let memoryOnly = false;

  function get(): readonly T[] {
    if (memoryOnly) return items;
    try {
      // Read every time, as another tab may have changed it. The same text gives the same array.
      const stored = window[area].getItem(key);
      if (stored !== raw) {
        raw = stored;
        const parsed: unknown = stored ? JSON.parse(stored) : [];
        items = Array.isArray(parsed) ? (parsed as T[]) : EMPTY;
      }
    } catch {
      // Blocked or damaged storage: keep what we have.
    }
    return items;
  }

  return {
    get,
    update(change) {
      items = change(get());
      const text = JSON.stringify(items);
      try {
        window[area].setItem(key, text);
        raw = text;
        memoryOnly = false;
      } catch {
        memoryOnly = true;
      }
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      window.addEventListener("storage", listener);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", listener);
      };
    },
  };
}

export function useStoredList<T>(list: StoredList<T>): readonly T[] {
  return useSyncExternalStore(list.subscribe, list.get, () => EMPTY);
}
