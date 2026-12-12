import type { CopyFile } from '../domain/backup'
import type { Snapshot } from '../domain/types'
import type { Platform } from '../platform/types'
import type { AsyncStore } from './db'

/*
 * La copia automatica nella cartella scelta: facoltativa, va in una direzione sola (dal telefono alla
 * cartella). In `backup/` un file al giorno per telefono, riscritto a ogni modifica; in `photos/` le
 * foto, scritte una volta sola e cancellate con prudenza (vedi `cleanFolderPhotos`).
 *
 * La sincronizzazione tra dispositivi è stata tolta: su Android l'app di Drive non mostra i file nuovi
 * di un altro dispositivo finché non la si apre.
 */

export const PHOTOS_DIR = 'photos'
export const BACKUP_DIR = 'backup'
export const KEEP_BACKUPS = 3
/** Una foto che nessun backup usa si cancella solo dopo questi giorni: l'elenco di Drive può essere vecchio. */
export const ORPHAN_DAYS = 7

/** Anche i nomi di prima, senza la sigla del telefono. */
const BACKUP_NAME = /^riccy-(\d{4}-\d{2}-\d{2})(-[\w]{1,8})?\.json$/

export function dayOf(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** La sigla di questo telefono nel nome: due telefoni sulla stessa cartella non si sovrascrivono. */
export function deviceTag(deviceId: string): string {
  return deviceId.replace(/\W/g, '').slice(0, 8)
}

export function usedPhotos(snapshot: Snapshot): Set<string> {
  const out = new Set<string>()
  for (const recipe of snapshot.recipes) if (recipe.photo) out.add(recipe.photo)
  return out
}

/** I backup nella cartella, dal più recente. */
export async function listFolderBackups(platform: Platform): Promise<string[]> {
  return (await platform.list(BACKUP_DIR)).filter((name) => BACKUP_NAME.test(name)).sort().reverse()
}

/** Scrive le foto che mancano e il backup di oggi. Un telefono senza ricette non scrive niente. */
export async function writeFolderCopy(platform: Platform, photos: AsyncStore, snapshot: Snapshot, deviceId: string, now: Date): Promise<boolean> {
  if (snapshot.recipes.length === 0) return false
  const there = new Set(await platform.list(PHOTOS_DIR))
  for (const name of usedPhotos(snapshot)) {
    if (there.has(name)) continue
    const data = await photos.get(name)
    if (data) await platform.writeBinary(`${PHOTOS_DIR}/${name}`, data)
  }
  const tag = deviceTag(deviceId)
  const contents = JSON.stringify({ format: 'riccy-copy', version: 1, exportedAt: now.toISOString(), snapshot, photos: {} })
  await platform.writeText(`${BACKUP_DIR}/riccy-${dayOf(now)}-${tag}.json`, contents)
  const mine = (await listFolderBackups(platform)).filter((name) => name.endsWith(`-${tag}.json`))
  for (const old of mine.slice(KEEP_BACKUPS)) await platform.remove(`${BACKUP_DIR}/${old}`)
  return true
}

/**
 * Pulizia di `photos/`. Si cancella solo una foto di questo telefono (quelle di altri non si toccano),
 * che non usano né le ricette di qui né alcun backup della cartella, e che risulta inutile da almeno
 * ORPHAN_DAYS giorni (`orphans`: quando è stata vista così la prima volta). Se un backup non si legge
 * si lancia un errore e non si cancella niente. Torna il nuovo `orphans`.
 */
export async function cleanFolderPhotos(
  platform: Platform,
  photos: AsyncStore,
  snapshot: Snapshot,
  orphans: Record<string, string>,
  now: Date,
): Promise<Record<string, string>> {
  const keep = usedPhotos(snapshot)
  for (const name of await platform.list(BACKUP_DIR)) {
    if (!name.endsWith('.json')) continue
    const text = await platform.readText(`${BACKUP_DIR}/${name}`)
    if (!text) throw new Error('backup illeggibile')
    const copy = JSON.parse(text) as { snapshot?: { recipes?: { photo?: unknown }[] } }
    if (!Array.isArray(copy.snapshot?.recipes)) throw new Error('backup illeggibile')
    for (const recipe of copy.snapshot.recipes) if (typeof recipe.photo === 'string') keep.add(recipe.photo)
  }
  const local = new Set(await photos.keys())
  const next: Record<string, string> = {}
  for (const name of await platform.list(PHOTOS_DIR)) {
    if (!local.has(name) || keep.has(name)) continue
    const since = orphans[name]
    if (since && now.getTime() - Date.parse(since) >= ORPHAN_DAYS * 86_400_000) await platform.remove(`${PHOTOS_DIR}/${name}`)
    else next[name] = since ?? now.toISOString()
  }
  return next
}

/** Le foto di un backup della cartella, che nel file non ci sono: si leggono da `photos/`. */
export async function readCopyPhotos(platform: Platform, file: CopyFile): Promise<CopyFile> {
  const photos = { ...file.photos }
  for (const name of usedPhotos(file.snapshot)) {
    if (photos[name]) continue
    const data = await platform.readBinary(`${PHOTOS_DIR}/${name}`).catch(() => null)
    if (data) photos[name] = data
  }
  return { ...file, photos }
}
