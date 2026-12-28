import { cleanHistory, type History } from './history'
import { stableStringify } from './json'
import { isPhotoData } from './photo'
import { isSnapshot, normalizeSnapshot, type Recipe, type Snapshot } from './types'

/*
 * Backup: ricette, categorie e foto in un solo file JSON (quelli giornalieri della cartella non
 * hanno le foto dentro: le foto sono già nella cartella).
 *
 * Due modi di usarlo:
 * - «Torna a questo backup» (planRestore): tutto torna com'era quel giorno; niente si distrugge.
 * - «Recupera da questo backup» (mergeCopy): aggiunge solo quello che manca e non tocca il resto.
 */

export type CopyFile = {
  format: 'riccy-copy'
  version: 1
  exportedAt: string
  snapshot: Snapshot
  /** Foto: nome del file → JPEG in base64. */
  photos: Record<string, string>
  /** Dalla 0.1.2: le versioni precedenti e le impostazioni. I backup di prima non le hanno. */
  history?: History
  settings?: unknown
}

export function toCopyFile(snapshot: Snapshot, photos: Record<string, string>, now: string, more: Pick<CopyFile, 'history' | 'settings'> = {}): CopyFile {
  return { format: 'riccy-copy', version: 1, exportedAt: now, snapshot, photos, ...more }
}

export function parseCopyFile(text: string, now: string): { ok: true; file: CopyFile } | { ok: false; message: string } {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, message: 'Questo file non è una copia di Riccy.' }
  }
  const file = (value && typeof value === 'object' ? value : {}) as Partial<CopyFile>
  if (file.format !== 'riccy-copy') return { ok: false, message: 'Questo file non è una copia di Riccy.' }
  if (file.version !== 1) return { ok: false, message: 'Questa copia viene da una versione più nuova di Riccy. Aggiorna l\'app.' }
  if (!isSnapshot(file.snapshot)) return { ok: false, message: 'Questo file non è una copia di Riccy.' }
  const photos: Record<string, string> = {}
  if (file.photos && typeof file.photos === 'object') {
    for (const [name, data] of Object.entries(file.photos)) {
      if (/^[\w-]{1,80}\.jpg$/.test(name) && isPhotoData(data)) photos[name] = data
    }
  }
  return {
    ok: true,
    file: { format: 'riccy-copy', version: 1, exportedAt: typeof file.exportedAt === 'string' ? file.exportedAt : '', snapshot: normalizeSnapshot(file.snapshot, now), photos, history: cleanHistory(file.history, now), settings: file.settings },
  }
}

export type MergeResult = {
  snapshot: Snapshot
  added: number
  updated: number
  /** Le versioni di adesso delle ricette aggiornate: finiscono nelle «Versioni precedenti». */
  replaced: Recipe[]
  /** Ricette del backup che qui sono nel cestino: le ha tolte la persona, quindi non tornano da sole. */
  inTrash: number
  /** Ricette del backup che qui sono state cancellate per sempre: nemmeno queste tornano da sole. */
  gone: number
}

/** Gli id cancellati per sempre, qui o nel backup, tranne quelli delle ricette che ci sono. */
function mergePurged(current: Snapshot, copy: Snapshot, recipes: Recipe[]): Record<string, string> {
  const purged = { ...copy.purged, ...current.purged }
  for (const { id } of recipes) delete purged[id]
  return purged
}

/** Unisce una copia ai dati di adesso: mai una cancellazione, vince la versione con `updatedAt` più recente. */
export function mergeCopy(current: Snapshot, copy: Snapshot): MergeResult {
  let added = 0
  let updated = 0
  let inTrash = 0
  let gone = 0
  const replaced: Recipe[] = []
  const recipes = current.recipes.slice()
  const recipeIndex = new Map(recipes.map((item, position) => [item.id, position]))
  for (const item of copy.recipes) {
    const position = recipeIndex.get(item.id)
    if (position === undefined) {
      if (item.deletedAt) continue
      if (current.purged[item.id]) {
        gone += 1
        continue
      }
      recipeIndex.set(item.id, recipes.length)
      recipes.push(item)
      added += 1
    } else if (item.deletedAt) {
      continue
    } else if (recipes[position].deletedAt) {
      inTrash += 1
    } else if (item.updatedAt > recipes[position].updatedAt) {
      replaced.push(recipes[position])
      recipes[position] = item
      updated += 1
    }
  }
  const categories = current.categories.slice()
  const categoryIndex = new Map(categories.map((item, position) => [item.id, position]))
  for (const item of copy.categories) {
    const position = categoryIndex.get(item.id)
    if (position === undefined) {
      if (item.deletedAt) continue
      categoryIndex.set(item.id, categories.length)
      categories.push(item)
    } else if (item.updatedAt > categories[position].updatedAt && !item.deletedAt) {
      categories[position] = item
    }
  }
  // La spesa non arriva dalle copie: è la lista di adesso, non quella del giorno della copia.
  return { snapshot: { recipes, categories, shopping: current.shopping, purged: mergePurged(current, copy, recipes) }, added, updated, replaced, inTrash, gone }
}

/** Un telefono dove Riccy è ancora vuoto: qui un backup riporta tutto, anche spesa e impostazioni. */
export function isEmptyPhone(snapshot: Snapshot): boolean {
  // Con delle ricette cancellate per sempre non è nuovo: è in uso, con il cestino svuotato.
  return snapshot.recipes.length === 0 && Object.keys(snapshot.purged).length === 0 && !snapshot.shopping.some((item) => !item.deletedAt)
}

export type RestorePlan = {
  snapshot: Snapshot
  /** Ricette che oggi ci sono e nel backup no: vanno nel cestino (si possono ripristinare). */
  trashed: number
  /** Ricette che tornano com'erano quel giorno. */
  reverted: number
  /** Ricette del backup che qui mancavano o erano nel cestino: tornano. */
  added: number
  /** Le versioni di adesso delle ricette cambiate: finiscono nelle «Versioni precedenti». */
  replaced: Recipe[]
}

function sameRecipe(a: Recipe, b: Recipe): boolean {
  return stableStringify({ ...a, updatedAt: '', createdAt: '', favorite: false }) === stableStringify({ ...b, updatedAt: '', createdAt: '', favorite: false })
}

/**
 * «Torna a questo backup»: le ricette e le categorie tornano esattamente come quel giorno.
 * Niente si distrugge: quello che c'è in più va nel cestino, quello che cambia lascia la versione di
 * adesso nelle «Versioni precedenti». Le ricette riprendono la data che avevano, così l'ordine
 * «Recenti» è quello di quel giorno. La spesa non si tocca, tranne su un telefono ancora vuoto.
 */
export function planRestore(current: Snapshot, backup: Snapshot, now: string): RestorePlan {
  let trashed = 0
  let reverted = 0
  let added = 0
  const replaced: Recipe[] = []
  const inBackup = new Map(backup.recipes.filter((item) => !item.deletedAt).map((item) => [item.id, item]))
  const recipes: Recipe[] = []
  const seen = new Set<string>()
  for (const item of current.recipes) {
    seen.add(item.id)
    const old = inBackup.get(item.id)
    if (!old) {
      if (!item.deletedAt) {
        trashed += 1
        recipes.push({ ...item, deletedAt: now, updatedAt: now })
      } else recipes.push(item)
      continue
    }
    if (item.deletedAt) {
      added += 1
      recipes.push({ ...old, deletedAt: null })
    } else if (!sameRecipe(item, old)) {
      reverted += 1
      replaced.push(item)
      recipes.push({ ...old, favorite: item.favorite, deletedAt: null })
    } else recipes.push(item)
  }
  for (const old of inBackup.values()) {
    if (seen.has(old.id)) continue
    added += 1
    recipes.push(old)
  }
  // Quelle che nel backup erano già nel cestino tornano nel cestino, con i loro giorni da capo.
  // Quelle che qui sono state cancellate per sempre no.
  for (const old of backup.recipes) {
    if (old.deletedAt && !seen.has(old.id) && !current.purged[old.id]) recipes.push({ ...old, deletedAt: now })
  }
  const backupCategories = new Map(backup.categories.map((item) => [item.id, item]))
  const categories = current.categories.map((item) => {
    const old = backupCategories.get(item.id)
    if (!old) return item.deletedAt ? item : { ...item, deletedAt: now, updatedAt: now }
    return stableStringify({ ...old, updatedAt: '' }) === stableStringify({ ...item, updatedAt: '' }) ? item : { ...old, updatedAt: now }
  })
  for (const old of backup.categories) if (!current.categories.some((item) => item.id === old.id)) categories.push({ ...old, updatedAt: now })
  const shopping = isEmptyPhone(current) ? backup.shopping.filter((item) => !item.deletedAt) : current.shopping
  return { snapshot: { recipes, categories, shopping, purged: mergePurged(current, backup, recipes) }, trashed, reverted, added, replaced }
}
