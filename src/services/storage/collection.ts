import { idbClear, idbDeleteMany, idbGetAll, idbPutMany, type StoreName } from './idb';

/**
 * An in-memory mirror of one IndexedDB store. Writes go to IndexedDB FIRST; memory is only updated when
 * the write succeeded, so what the screen shows is what was actually saved.
 * If IndexedDB is unavailable the collection keeps working in memory and reports `persistent = false`.
 */
export class Collection<T extends { id: string }> {
  private map = new Map<string, T>();
  private snapshot: readonly T[] = [];
  private listeners = new Set<() => void>();
  loaded = false;
  persistent = true;

  constructor(readonly store: StoreName) {}

  async load(): Promise<void> {
    try {
      const all = await idbGetAll<T>(this.store);
      this.map = new Map(all.map((x) => [x.id, x]));
      this.persistent = true;
    } catch {
      this.map = new Map();
      this.persistent = false;
    }
    this.loaded = true;
    this.publish();
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  getSnapshot = (): readonly T[] => this.snapshot;
  get = (id: string): T | undefined => this.map.get(id);
  has = (id: string): boolean => this.map.has(id);

  private publish(): void {
    this.snapshot = [...this.map.values()];
    for (const l of this.listeners) l();
  }

  async put(item: T): Promise<void> { await this.putMany([item]); }

  async putMany(items: readonly T[]): Promise<void> {
    if (this.persistent) await idbPutMany(this.store, items);
    for (const it of items) this.map.set(it.id, it);
    this.publish();
  }

  async remove(id: string): Promise<void> { await this.removeMany([id]); }

  async removeMany(ids: readonly string[]): Promise<void> {
    if (this.persistent) await idbDeleteMany(this.store, ids);
    for (const id of ids) this.map.delete(id);
    this.publish();
  }

  async clear(): Promise<void> {
    if (this.persistent) await idbClear(this.store);
    this.map.clear();
    this.publish();
  }
}
