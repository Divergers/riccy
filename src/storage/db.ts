/*
 * Archivio locale: IndexedDB, perché localStorage è troppo piccolo per centinaia di ricette e foto.
 * Due contenitori: `kv` (testi: dati, stato della sync, versioni, impostazioni) e `photos` (base64).
 */

export interface AsyncStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
  keys(): Promise<string[]>
}

export class MemoryStore implements AsyncStore {
  readonly values = new Map<string, string>()
  async get(key: string) {
    return this.values.get(key) ?? null
  }
  async set(key: string, value: string) {
    this.values.set(key, value)
  }
  async remove(key: string) {
    this.values.delete(key)
  }
  async keys() {
    return [...this.values.keys()]
  }
}

let opening: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open('riccy', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('kv')
        request.result.createObjectStore('photos')
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => {
        opening = null
        reject(request.error)
      }
    })
  }
  return opening
}

function run<T>(storeName: string, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest | null): Promise<T | null> {
  return openDb().then((db) => new Promise<T | null>((resolve, reject) => {
    const tx = db.transaction(storeName, mode)
    const request = action(tx.objectStore(storeName))
    let value: T | null = null
    if (request) request.onsuccess = () => { value = (request.result as T | undefined) ?? null }
    tx.oncomplete = () => resolve(value)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  }))
}

export function indexedStore(storeName: 'kv' | 'photos'): AsyncStore {
  return {
    async get(key) {
      const value = await run<unknown>(storeName, 'readonly', (store) => store.get(key))
      return typeof value === 'string' ? value : null
    },
    async set(key, value) {
      await run(storeName, 'readwrite', (store) => store.put(value, key))
    },
    async remove(key) {
      await run(storeName, 'readwrite', (store) => store.delete(key))
    },
    async keys() {
      const value = await run<IDBValidKey[]>(storeName, 'readonly', (store) => store.getAllKeys())
      return (value ?? []).map(String)
    },
  }
}
