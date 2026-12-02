import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { FoodRecord } from '../types/nutrition';
import type { Prefs } from '../types/app';
import { BUILTIN_FOODS } from '../services/food-database/builtin';
import { buildIndex, type IndexedFood } from '../services/food-database/search';
import type { Collection } from '../services/storage/collection';
import { favoritesCol, foodsCol } from '../services/storage/db';
import { loadDraft, prefsStore, saveDraft } from '../services/storage/prefs';

export function useCollection<T extends { id: string }>(col: Collection<T>): readonly T[] {
  return useSyncExternalStore(col.subscribe, col.getSnapshot);
}

export function useFoods(): readonly FoodRecord[] {
  const stored = useCollection(foodsCol);
  return useMemo(() => [...BUILTIN_FOODS, ...stored], [stored]);
}

export function useFoodIndex(): IndexedFood[] {
  const foods = useFoods();
  return useMemo(() => buildIndex(foods), [foods]);
}

export function useFavoriteIds(): { foods: ReadonlySet<string>; recipes: ReadonlySet<string> } {
  const favs = useCollection(favoritesCol);
  return useMemo(() => ({
    foods: new Set(favs.filter((f) => f.kind === 'food').map((f) => f.refId)),
    recipes: new Set(favs.filter((f) => f.kind === 'recipe').map((f) => f.refId)),
  }), [favs]);
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(prefsStore.subscribe, prefsStore.getSnapshot);
}

export function useDebounced<T>(value: T, ms = 180): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Small external store. `persistAs` keeps it across reloads (unfinished calculations). */
export function createStore<T>(initial: T, persistAs?: string) {
  let value = initial;
  if (persistAs) {
    const saved = loadDraft<T>(persistAs);
    if (saved !== undefined) value = { ...(initial as object), ...(saved as object) } as T;
  }
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const store = {
    get: () => value,
    set(next: T | ((prev: T) => T)) {
      value = typeof next === 'function' ? (next as (p: T) => T)(value) : next;
      if (persistAs) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => saveDraft(persistAs, value), 250);
      }
      for (const l of listeners) l();
    },
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  };
  return store;
}

export function useStore<T>(store: ReturnType<typeof createStore<T>>): T {
  return useSyncExternalStore(store.subscribe, store.get);
}
