import type { CopyFile } from '../domain/backup'
import { isPhotoData } from '../domain/photo'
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

/**
 * Scrive nella cartella le foto che mancano, una per una: se una non si scrive si passa alla
 * successiva. `failed`: quante non si sono scritte, e si riprovano; `broken`: quelle che su questo telefono
 * mancano o sono rovinate, e quindi nella cartella non ci sono.
 */
export async function writeFolderPhotos(platform: Platform, photos: AsyncStore, snapshot: Snapshot): Promise<{ failed: number; broken: string[] }> {
  const there = new Set(await platform.list(PHOTOS_DIR))
  let failed = 0
  const broken: string[] = []
  for (const name of usedPhotos(snapshot)) {
    if (there.has(name)) continue
    try {
      const data = await photos.get(name)
      if (isPhotoData(data)) await platform.writeBinary(`${PHOTOS_DIR}/${name}`, data)
      else broken.push(name)
    } catch {
      failed += 1
    }
  }
  return { failed, broken }
}

/** Scrive il backup di oggi, senza le foto. Un telefono senza ricette non scrive niente. */
export async function writeFolderCopy(platform: Platform, snapshot: Snapshot, deviceId: string, now: Date, settings?: unknown): Promise<boolean> {
  if (snapshot.recipes.length === 0) return false
  const tag = deviceTag(deviceId)
  const contents = JSON.stringify({ format: 'riccy-copy', version: 1, exportedAt: now.toISOString(), snapshot, photos: {}, settings })
  await platform.writeText(`${BACKUP_DIR}/riccy-${dayOf(now)}-${tag}.json`, contents)
  // Il backup di oggi è scritto: se i più vecchi non si riescono a togliere, si riprova la prossima volta.
  try {
    const mine = (await listFolderBackups(platform)).filter((name) => name.endsWith(`-${tag}.json`))
    for (const old of mine.slice(KEEP_BACKUPS)) await platform.remove(`${BACKUP_DIR}/${old}`)
  } catch {
    // Niente da fare qui.
  }
  return true
}

/**
 * Pulizia di `photos/`. Si cancella solo una foto di questo telefono (è ancora qui, oppure è già in `orphans`
 * perché qui è stata cancellata; quelle di altri non si toccano),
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
    const since = orphans[name]
    if (!local.has(name) && !since) continue
    if (keep.has(name)) {
      // Serve ancora a un backup: se qui non c'è più ci si ricorda che era nostra, e i giorni ripartono.
      if (!local.has(name)) next[name] = now.toISOString()
      continue
    }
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
