/*
 * Archivio locale: IndexedDB, perché localStorage è troppo piccolo per centinaia di ricette e foto.
 * Due contenitori: `kv` (testi: dati, stato della sync, versioni, impostazioni) e `photos` (base64).
 * Le miniature stanno in un archivio a parte: si rifanno dalle foto, quindi si possono anche perdere.
 */

export interface AsyncStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  /** Più voci insieme: o si scrivono tutte o nessuna. */
  setAll(entries: [string, string][]): Promise<void>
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
  async setAll(entries: [string, string][]) {
    for (const [key, value] of entries) this.values.set(key, value)
  }
  async remove(key: string) {
    this.values.delete(key)
  }
  async keys() {
    return [...this.values.keys()]
  }
}

type StoreName = 'kv' | 'photos' | 'thumbs'

const DATABASES: Record<StoreName, { name: string; stores: StoreName[] }> = {
  kv: { name: 'riccy', stores: ['kv', 'photos'] },
  photos: { name: 'riccy', stores: ['kv', 'photos'] },
  thumbs: { name: 'riccy-thumbs', stores: ['thumbs'] },
}

const opening = new Map<string, Promise<IDBDatabase>>()

function openDb(storeName: StoreName): Promise<IDBDatabase> {
  const { name, stores } = DATABASES[storeName]
  let database = opening.get(name)
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1)
      request.onupgradeneeded = () => {
        for (const store of stores) request.result.createObjectStore(store)
      }
      request.onsuccess = () => {
        // Se il sistema chiude l'archivio, la prossima operazione lo riapre.
        request.result.onclose = () => { opening.delete(name) }
        resolve(request.result)
      }
      request.onerror = () => {
        opening.delete(name)
        reject(request.error)
      }
    })
    opening.set(name, database)
  }
  return database
}

function run<T>(storeName: StoreName, mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest | null): Promise<T | null> {
  return openDb(storeName).then((db) => new Promise<T | null>((resolve, reject) => {
    const tx = db.transaction(storeName, mode)
    const request = action(tx.objectStore(storeName))
    let value: T | null = null
    if (request) request.onsuccess = () => { value = (request.result as T | undefined) ?? null }
    tx.oncomplete = () => resolve(value)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  }))
}

export function indexedStore(storeName: StoreName): AsyncStore {
  return {
    async get(key) {
      const value = await run<unknown>(storeName, 'readonly', (store) => store.get(key))
      return typeof value === 'string' ? value : null
    },
    async set(key, value) {
      await run(storeName, 'readwrite', (store) => store.put(value, key))
    },
    async setAll(entries) {
      await run(storeName, 'readwrite', (store) => {
        for (const [key, value] of entries) store.put(value, key)
        return null
      })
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
