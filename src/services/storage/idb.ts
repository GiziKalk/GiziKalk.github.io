export const DB_NAME = 'gizikalk';
const DB_VERSION = 1;
export const STORES = ['foods', 'recipes', 'diary', 'favorites', 'datasets'] as const;
export type StoreName = (typeof STORES)[number];

let connection: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (connection) return connection;
  const p = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB tidak tersedia di peramban ini.')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); connection = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka penyimpanan.'));
    req.onblocked = () => reject(new Error('Penyimpanan terblokir oleh tab lain. Tutup tab GiziKalk lain lalu muat ulang.'));
  });
  connection = p;
  p.catch(() => { if (connection === p) connection = null; });
  return p;
}

/** Test helper: forget the cached connection. */
export function resetConnection(): void {
  void connection?.then((db) => db.close()).catch(() => undefined);
  connection = null;
}

async function run<T>(store: StoreName, mode: IDBTransactionMode, work: (s: IDBObjectStore, tx: IDBTransaction) => void | (() => T)): Promise<T | undefined> {
  const db = await openDb();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    let result: (() => T) | void;
    try { result = work(tx.objectStore(store), tx); } catch (e) { tx.abort(); reject(e); return; }
    tx.oncomplete = () => resolve(result ? result() : undefined);
    tx.onerror = () => reject(tx.error ?? new Error('Transaksi penyimpanan gagal.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaksi penyimpanan dibatalkan (mungkin penyimpanan penuh).'));
  });
}

export async function idbGetAll<T>(store: StoreName): Promise<T[]> {
  let req!: IDBRequest<T[]>;
  const out = await run<T[]>(store, 'readonly', (s) => { req = s.getAll() as IDBRequest<T[]>; return () => req.result; });
  return out ?? [];
}

export async function idbPutMany<T extends { id: string }>(store: StoreName, items: readonly T[]): Promise<void> {
  if (items.length === 0) return;
  await run(store, 'readwrite', (s) => { for (const it of items) s.put(it); });
}

export async function idbDeleteMany(store: StoreName, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await run(store, 'readwrite', (s) => { for (const id of ids) s.delete(id); });
}

export async function idbClear(store: StoreName): Promise<void> {
  await run(store, 'readwrite', (s) => { s.clear(); });
}
