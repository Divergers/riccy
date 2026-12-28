import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import type { CopyFile } from './backup'
import { isPhotoData } from './photo'

/*
 * Il backup di «Esporta»: uno zip con le ricette in `riccy.json` e le foto come normali .jpg in `foto/`.
 * «Importa» legge anche il vecchio file .json con le foto dentro.
 */

const DATA = 'riccy.json'
const PHOTO = /^foto\/([\w-]{1,80}\.jpg)$/
/** Un limite per ogni file dentro lo zip: un file costruito apposta non deve riempire la memoria. */
const MAX_ENTRY = 20 * 1024 * 1024

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(binary)
}

export function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
}

export function packCopy(file: CopyFile): Uint8Array {
  const entries: Zippable = { [DATA]: strToU8(JSON.stringify({ ...file, photos: {} })) }
  // Le foto sono già compresse: si mettono così come sono.
  for (const [name, data] of Object.entries(file.photos)) if (isPhotoData(data)) entries[`foto/${name}`] = [fromBase64(data), { level: 0 }]
  return zipSync(entries)
}

/**
 * Il testo di un file scelto con «Importa», zip o json, nella forma che legge `parseCopyFile`.
 * Uno zip rovinato o che non è di Riccy diventa un testo vuoto o non valido, e lì viene rifiutato.
 */
export function copyText(bytes: Uint8Array): string {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return strFromU8(bytes)
  try {
    const entries = unzipSync(bytes, { filter: (entry) => entry.originalSize <= MAX_ENTRY && (entry.name === DATA || PHOTO.test(entry.name)) })
    const file = JSON.parse(strFromU8(entries[DATA])) as CopyFile
    const photos: Record<string, string> = {}
    for (const [path, data] of Object.entries(entries)) {
      const name = PHOTO.exec(path)?.[1]
      if (name) photos[name] = toBase64(data)
    }
    return JSON.stringify({ ...file, photos })
  } catch {
    return ''
  }
}
