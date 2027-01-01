/**
 * Lightweight IndexedDB key-value cache with TTL & version support.
 * Unlike localStorage (5MB cap that silently fails when Firestore docs contain base64 images),
 * IndexedDB stores 50MB+ safely across page reloads and browser tabs.
 */

const DB_NAME = 'olhares_da_cena_cache_v1';
const STORE_NAME = 'kv';
const DB_VERSION = 1;

interface CacheEntry<T> {
  value: T;
  timestamp: number;
  version?: number;
}

const memoryFallback = new Map<string, CacheEntry<any>>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function idbGet<T>(key: string): Promise<CacheEntry<T> | null> {
  const mem = memoryFallback.get(key);
  if (mem) return mem as CacheEntry<T>;

  const db = await openCacheDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const res = req.result as CacheEntry<T> | undefined;
        if (res && typeof res === 'object' && 'value' in res) {
          memoryFallback.set(key, res);
          resolve(res);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbSet<T>(key: string, value: T, version?: number): Promise<void> {
  const entry: CacheEntry<T> = {
    value,
    timestamp: Date.now(),
    version,
  };
  memoryFallback.set(key, entry);

  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbDelete(key: string): Promise<void> {
  memoryFallback.delete(key);
  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
