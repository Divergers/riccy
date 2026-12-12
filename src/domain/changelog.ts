import { stableStringify } from './json'
import { cleanCategory, cleanRecipe, cleanShoppingItem, DEFAULT_BIRTH, type Category, type Recipe, type ShoppingItem, type Snapshot } from './types'

/*
 * Registro per dispositivo.
 *
 * Ogni dispositivo scrive solo il proprio file con l'ultima versione di ogni voce che ha toccato.
 * Ogni versione ha un timbro (orologio logico, dispositivo, numero progressivo). Per ogni voce vince
 * il timbro più alto: l'ordine in cui arrivano i file non conta e tutti i dispositivi arrivano allo
 * stesso risultato. Nessuno riscrive i dati di un altro.
 *
 * Quando una versione arrivata da fuori sostituisce una ricetta che qui era diversa, quella di qui
 * non si butta: finisce tra le versioni precedenti (history.ts), così nessuna modifica sparisce in silenzio.
 */

export type EntityType = 'recipe' | 'category' | 'shopping'
export type Entity = Recipe | Category | ShoppingItem

export type Stamp = { ts: number; device: string; seq: number }
export type Change = { type: EntityType; stamp: Stamp; data: Entity }

export type SyncState = {
  deviceId: string
  /** Timbro più alto visto finora: un dispositivo con l'ora indietro non perde contro quelli avanti. */
  clock: number
  /** Ultimo numero progressivo usato da questo dispositivo. */
  seq: number
  /** Ultimo numero progressivo già scritto nel file della cartella. */
  written: number
  /** Timbro vincente di ogni voce: `tipo:id` → timbro. */
  stamps: Record<string, Stamp>
  /** Le voci scritte da questo dispositivo, solo l'ultima versione di ciascuna. */
  own: Record<string, Change>
}

export type DeviceFile = {
  format: 'riccy-device'
  version: 1
  deviceId: string
  deviceName: string
  updatedAt: string
  changes: Change[]
}

const COLLECTIONS: { key: keyof Snapshot; type: EntityType }[] = [
  { key: 'recipes', type: 'recipe' },
  { key: 'categories', type: 'category' },
  { key: 'shopping', type: 'shopping' },
]

const KEY_OF: Record<EntityType, keyof Snapshot> = { recipe: 'recipes', category: 'categories', shopping: 'shopping' }

export function entityKey(type: EntityType, id: string): string {
  return `${type}:${id}`
}

export function compareStamp(a: Stamp, b: Stamp): number {
  if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1
  if (a.device !== b.device) return a.device < b.device ? -1 : 1
  if (a.seq !== b.seq) return a.seq < b.seq ? -1 : 1
  return 0
}

function timeOf(iso: string): number {
  const value = Date.parse(iso)
  return Number.isFinite(value) ? value : 0
}

export function emptySyncState(deviceId: string): SyncState {
  return { deviceId, clock: 0, seq: 0, written: 0, stamps: {}, own: {} }
}

/**
 * Registra come modifiche di questo dispositivo le voci nuove o cambiate tra `before` e `after`.
 * Le voci sparite non diventano cancellazioni: chi vuole cancellare imposta `deletedAt`.
 */
export function recordLocal(state: SyncState, before: Snapshot, after: Snapshot, now: number): SyncState {
  let next: SyncState | null = null
  for (const { key, type } of COLLECTIONS) {
    const previous = new Map((before[key] as Entity[]).map((item) => [item.id, item]))
    for (const data of after[key] as Entity[]) {
      const old = previous.get(data.id)
      if (old === data) continue
      if (old && stableStringify(old) === stableStringify(data)) continue
      if (!next) next = { ...state, stamps: { ...state.stamps }, own: { ...state.own } }
      next.seq += 1
      // Una categoria predefinita mai toccata tiene il timbro della sua nascita: perde contro le versioni vere.
      const pristine = data.updatedAt === DEFAULT_BIRTH
      if (!pristine) next.clock = Math.max(now, next.clock + 1)
      const stamp: Stamp = { ts: pristine ? timeOf(DEFAULT_BIRTH) : next.clock, device: next.deviceId, seq: next.seq }
      const id = entityKey(type, data.id)
      next.own[id] = { type, stamp, data }
      next.stamps[id] = stamp
    }
  }
  return next ?? state
}

export type Replaced = { before: Recipe; by: string }

/**
 * Applica le versioni arrivate da altri dispositivi. Restituisce gli stessi oggetti se non cambia nulla.
 * `replaced`: le ricette di qui sostituite da una versione diversa arrivata da un altro dispositivo.
 */
export function applyRemote(
  state: SyncState,
  snapshot: Snapshot,
  changes: readonly Change[],
): { state: SyncState; snapshot: Snapshot; changed: boolean; replaced: Replaced[] } {
  const winners = new Map<string, Change>()
  for (const change of changes) {
    const id = entityKey(change.type, change.data.id)
    const current = winners.get(id)?.stamp ?? state.stamps[id]
    if (current && compareStamp(change.stamp, current) <= 0) continue
    winners.set(id, change)
  }
  let clock = state.clock
  for (const change of changes) if (change.stamp.ts > clock) clock = change.stamp.ts
  if (winners.size === 0) {
    const same = clock === state.clock
    return { state: same ? state : { ...state, clock }, snapshot, changed: false, replaced: [] }
  }

  const next: Snapshot = { recipes: snapshot.recipes.slice(), categories: snapshot.categories.slice(), shopping: snapshot.shopping.slice() }
  const index = new Map<string, number>()
  for (const { key, type } of COLLECTIONS) {
    ;(next[key] as Entity[]).forEach((item, position) => index.set(entityKey(type, item.id), position))
  }
  const stamps = { ...state.stamps }
  const replaced: Replaced[] = []
  let own = state.own
  let seq = state.seq
  for (const [id, change] of winners) {
    const list = next[KEY_OF[change.type]] as Entity[]
    const position = index.get(id)
    if (position === undefined) {
      index.set(id, list.length)
      list.push(change.data)
    } else {
      const before = list[position]
      if (change.type === 'recipe' && change.stamp.device !== state.deviceId && stableStringify(before) !== stableStringify(change.data)) {
        replaced.push({ before: before as Recipe, by: change.stamp.device })
      }
      list[position] = change.data
    }
    stamps[id] = change.stamp
    // Il proprio file letto dalla cartella con versioni più nuove di quelle ricordate: le riprende.
    if (change.stamp.device === state.deviceId) {
      if (own === state.own) own = { ...state.own }
      own[id] = change
      if (change.stamp.seq > seq) seq = change.stamp.seq
    }
  }
  return { state: { ...state, clock, seq, stamps, own }, snapshot: next, changed: true, replaced }
}

/**
 * Prende nel proprio file le versioni di un altro dispositivo che sono ancora quelle vincenti, prima di
 * togliere il suo file dalla cartella: così chi arriva dopo le riceve lo stesso. Il timbro resta il suo,
 * quindi per chi le ha già non cambia niente e una versione più nuova vince comunque.
 * Il numero progressivo sale di uno: il proprio file va riscritto. Se non c'è niente da prendere,
 * restituisce lo stesso stato.
 */
export function adoptChanges(state: SyncState, changes: readonly Change[]): SyncState {
  let own: Record<string, Change> | null = null
  for (const change of changes) {
    const id = entityKey(change.type, change.data.id)
    const winner = state.stamps[id]
    if (!winner || compareStamp(change.stamp, winner) !== 0) continue
    if (compareStamp(state.own[id]?.stamp ?? { ts: -1, device: '', seq: -1 }, winner) === 0) continue
    if (!own) own = { ...state.own }
    own[id] = change
  }
  return own ? { ...state, own, seq: state.seq + 1 } : state
}

/**
 * Le voci la cui versione vincente viene da un dispositivo che nella cartella non ha più un file
 * (tolto, cancellato a mano, cartella nuova): passano nel proprio file, con il loro timbro.
 * Si copia la versione vincente così com'è: una ricetta nel cestino ci resta, perché la versione
 * vincente è proprio quella con `deletedAt`.
 * `present`: i dispositivi che hanno un file nella cartella.
 */
export function adoptOrphans(state: SyncState, snapshot: Snapshot, present: ReadonlySet<string>): SyncState {
  const orphans: Change[] = []
  for (const { key, type } of COLLECTIONS) {
    for (const data of snapshot[key] as Entity[]) {
      const stamp = state.stamps[entityKey(type, data.id)]
      if (!stamp || stamp.device === state.deviceId || present.has(stamp.device)) continue
      orphans.push({ type, stamp, data })
    }
  }
  return orphans.length ? adoptChanges(state, orphans) : state
}

export function toDeviceFile(state: SyncState, deviceName: string, now: string): DeviceFile {
  return {
    format: 'riccy-device',
    version: 1,
    deviceId: state.deviceId,
    deviceName,
    updatedAt: now,
    changes: Object.values(state.own).sort((a, b) => a.stamp.seq - b.stamp.seq),
  }
}

/** Una versione ben formata, con i dati ripuliti. Vale per tutto ciò che arriva dalla cartella. */
export function cleanChange(value: unknown, now: string): Change | null {
  if (!value || typeof value !== 'object') return null
  const change = value as Partial<Change>
  const stamp = change.stamp as Partial<Stamp> | undefined
  if (!stamp || typeof stamp.ts !== 'number' || typeof stamp.device !== 'string' || typeof stamp.seq !== 'number') return null
  if (!Number.isFinite(stamp.ts) || !Number.isFinite(stamp.seq) || stamp.device.length > 200) return null
  const clean = { ts: stamp.ts, device: stamp.device, seq: stamp.seq }
  if (change.type === 'recipe') {
    const data = cleanRecipe(change.data, now)
    return data ? { type: 'recipe', stamp: clean, data } : null
  }
  if (change.type === 'category') {
    const data = cleanCategory(change.data, now)
    return data ? { type: 'category', stamp: clean, data } : null
  }
  if (change.type === 'shopping') {
    const data = cleanShoppingItem(change.data, now)
    return data ? { type: 'shopping', stamp: clean, data } : null
  }
  return null
}

export function parseDeviceFile(text: string, now: string): DeviceFile | null {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const file = value as Partial<DeviceFile>
  if (file.format !== 'riccy-device' || file.version !== 1 || typeof file.deviceId !== 'string' || !Array.isArray(file.changes)) return null
  return {
    format: 'riccy-device',
    version: 1,
    deviceId: file.deviceId,
    deviceName: typeof file.deviceName === 'string' ? file.deviceName.slice(0, 60) : '',
    updatedAt: typeof file.updatedAt === 'string' ? file.updatedAt : '',
    changes: file.changes.map((item) => cleanChange(item, now)).filter((item): item is Change => item !== null),
  }
}
