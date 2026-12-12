import { fromBase64 } from '../domain/backupZip'
import { devFetchImage, devFetchPage } from './fetch'
import type { IncomingFile, Platform } from './types'

/** Tetti per i file letti dalla cartella condivisa, come su Android: un file rovinato o gigante non blocca l'app. */
const MAX_FOLDER_TEXT = 100 * 1024 * 1024
const MAX_FOLDER_PHOTO = 20 * 1024 * 1024

/*
 * Nel browser (sviluppo e prove): la cartella si sceglie con il selettore di Chrome o Edge
 * (File System Access API), la condivisione scarica il file.
 */

type DirectoryHandle = FileSystemDirectoryHandle & {
  queryPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>
  entries(): AsyncIterable<[string, FileSystemFileHandle | FileSystemDirectoryHandle]>
}

type PickerWindow = Window & {
  showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<DirectoryHandle>
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('riccy-folder', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('handles')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function handleStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest | null): Promise<T | null> {
  const db = await openDb()
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction('handles', mode)
      const request = run(tx.objectStore('handles'))
      let value: T | null = null
      if (request) request.onsuccess = () => { value = (request.result as T | undefined) ?? null }
      tx.oncomplete = () => resolve(value)
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

const loadHandle = () => handleStore<DirectoryHandle>('readonly', (store) => store.get('folder'))

async function root(): Promise<DirectoryHandle | null> {
  const handle = await loadHandle()
  if (!handle) return null
  if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return handle
  // Il permesso si può chiedere solo dopo un tocco: senza, la cartella risulta non raggiungibile.
  try {
    return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted' ? handle : null
  } catch {
    return null
  }
}

function parts(path: string): string[] | null {
  const list = path.split('/')
  return list.every((part) => part && part !== '..' && part !== '.') ? list : null
}

async function dirOf(path: string, create: boolean): Promise<{ dir: DirectoryHandle; name: string } | null> {
  const list = parts(path)
  const base = await root()
  if (!list || !base) return null
  let dir = base
  for (const part of list.slice(0, -1)) {
    try {
      dir = (await dir.getDirectoryHandle(part, { create })) as DirectoryHandle
    } catch {
      return null
    }
  }
  return { dir, name: list[list.length - 1] }
}

async function readFile(path: string): Promise<File | null> {
  const place = await dirOf(path, false)
  if (!place) return null
  try {
    return await (await place.dir.getFileHandle(place.name)).getFile()
  } catch {
    return null
  }
}

async function writeFile(path: string, data: string | Uint8Array): Promise<void> {
  const place = await dirOf(path, true)
  if (!place) throw new Error('Cartella non raggiungibile')
  const file = await place.dir.getFileHandle(place.name, { create: true })
  const writable = await file.createWritable()
  await writable.write(typeof data === 'string' ? data : new Blob([data as Uint8Array<ArrayBuffer>]))
  await writable.close()
}

export function bytesToBase64(bytes: Uint8Array): string {
  let text = ''
  for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  return btoa(text)
}

export function base64ToBytes(data: string): Uint8Array {
  const raw = atob(data)
  const out = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) out[index] = raw.charCodeAt(index)
  return out
}

function download(fileName: string, contents: BlobPart, mime: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

let incoming: IncomingFile | null = null

/** Un file `.ricetta` aperto da dentro l'app («Apri un file .ricetta»), anche su Android: passa da qui. */
export function setWebIncoming(file: IncomingFile): void {
  incoming = file
  window.dispatchEvent(new Event('riccyincoming'))
}

export function takeWebIncoming(): IncomingFile | null {
  const file = incoming
  incoming = null
  return file
}

export function webPlatform(): Platform {
  return {
    name: 'web',
    async currentFolder() {
      return (await loadHandle())?.name ?? null
    },
    async pickFolder() {
      const picker = (window as PickerWindow).showDirectoryPicker
      if (!picker) return null
      const handle = await picker({ mode: 'readwrite' })
      await handleStore('readwrite', (store) => store.put(handle, 'folder'))
      return handle.name
    },
    async forgetFolder() {
      await handleStore('readwrite', (store) => store.delete('folder'))
    },
    async readText(path) {
      const file = await readFile(path)
      if (file && file.size > MAX_FOLDER_TEXT) throw new Error('File troppo grande')
      return file ? await file.text() : null
    },
    async writeText(path, contents) {
      await writeFile(path, contents)
    },
    async readBinary(path) {
      const file = await readFile(path)
      if (file && file.size > MAX_FOLDER_PHOTO) throw new Error('File troppo grande')
      return file ? bytesToBase64(new Uint8Array(await file.arrayBuffer())) : null
    },
    async writeBinary(path, data) {
      await writeFile(path, base64ToBytes(data))
    },
    async list(dirPath) {
      const base = await root()
      const list = parts(dirPath)
      if (!base || !list) return []
      let dir = base
      try {
        for (const part of list) dir = (await dir.getDirectoryHandle(part)) as DirectoryHandle
      } catch {
        return []
      }
      const names: string[] = []
      for await (const [name, handle] of dir.entries()) if (handle.kind === 'file') names.push(name)
      return names
    },
    async remove(path) {
      const place = await dirOf(path, false)
      if (!place) return
      try {
        await place.dir.removeEntry(place.name)
      } catch {
        // Già sparito.
      }
    },
    async shareRecipe(fileName, contents, _caption, mime) {
      download(fileName, contents, mime)
    },
    async saveFile(fileName, contents, mime, base64) {
      download(fileName, base64 ? (fromBase64(contents) as Uint8Array<ArrayBuffer>) : contents, mime)
      return true
    },
    async takeIncoming() {
      return takeWebIncoming()
    },
    fetchPage: devFetchPage,
    fetchImage: devFetchImage,
  }
}
