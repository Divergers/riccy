import { parseCopyFile, mergeCopy, planRestore, toCopyFile, type CopyFile, type RestorePlan } from '../domain/backup'
import { packCopy, toBase64 } from '../domain/backupZip'
import { freeCategoryColor, isCategoryColor } from '../domain/colors'
import { emptySyncState, recordLocal, type SyncState } from '../domain/changelog'
import { addVersion, parseHistory, type History, type Version } from '../domain/history'
import { newId } from '../domain/id'
import { stableStringify } from '../domain/json'
import { readSharedText, recipeFromShare, shareCaption, shareFileName, SHARE_MIME, toShareFile, type ParsedShare, type ShareFile, type ShareLabels } from '../domain/share'
import { buildSharePage, riccyIntentUrl, type PageLabels } from '../domain/sharePage'
import { DOWNLOAD_URL } from '../version'
import { newShoppingItems } from '../domain/shopping'
import { normalizeSnapshot, PERSONAL, emptySnapshot, type Category, type Recipe, type Snapshot } from '../domain/types'
import type { Platform } from '../platform/types'
import type { AsyncStore } from '../storage/db'
import { BACKUP_DIR, cleanFolderPhotos, dayOf, listFolderBackups, readCopyPhotos, usedPhotos, writeFolderCopy } from '../storage/folderCopy'

/*
 * Lo stato dell'app e tutte le operazioni sui dati. Non sa niente di React: l'interfaccia si
 * iscrive con `subscribe` e legge `get()`.
 *
 * Ogni modifica passa da `commit`, che registra la versione nel registro (`changelog.ts`), salva in
 * IndexedDB e, se c'è una cartella scelta, aggiorna poco dopo la copia automatica.
 */

export type Theme = 'auto' | 'light' | 'dark' | 'teal' | 'tealDark' | 'highContrast'
export type TextSize = 'xsmall' | 'small' | 'normal' | 'large' | 'xlarge'
export type Language = 'auto' | 'it' | 'en'
export type ListView = 'rows' | 'photos' | 'big'
/** Caratteri del testo: quello del telefono, Atkinson Hyperlegible (fatto per leggere bene), Literata (con le grazie). */
export type FontChoice = 'system' | 'atkinson' | 'literata'

export type Settings = {
  /** Il tuo nome, se vuoi: compare nel titolo («Le ricette di …»). */
  userName: string
  font: FontChoice
  reduceMotion: boolean
  deviceName: string
  theme: Theme
  textSize: TextSize
  language: Language
  /** Ogni tanto Riccy propone di salvare un backup completo. */
  backupReminder: boolean
  sort: 'recent' | 'title'
  /** Come si vede l'elenco delle ricette (e delle preferite): righe di testo, con foto, grandi. */
  listView: ListView
}

export type SyncStatus = {
  folder: string | null
  busy: boolean
  /** Ultima copia riuscita, ISO. */
  lastOk: string | null
  problem: 'write' | null
}

export type AppState = {
  ready: boolean
  snapshot: Snapshot
  history: History
  settings: Settings
  sync: SyncStatus
  /** Foto già lette: nome → base64. */
  photos: Record<string, string>
  /** Cresce quando arrivano foto dalla cartella: chi non le aveva trovate riprova. */
  photoVersion: number
}

const DEFAULT_SETTINGS: Settings = {
  userName: '',
  font: 'system',
  reduceMotion: false,
  deviceName: '',
  // Alla prima apertura Riccy è in Ottanio, il tema della serie; «Automatico» resta tra le scelte.
  theme: 'teal',
  textSize: 'normal',
  language: 'auto',
  backupReminder: true,
  sort: 'recent',
  listView: 'photos',
}

const KEYS = { doc: 'doc', sync: 'sync', history: 'history', settings: 'settings', copied: 'folderCopy', cleanup: 'photoCleanup', exported: 'lastExport' } as const

/**
 * Dopo una modifica si aspetta un po' prima di scrivere nella cartella: più modifiche di fila
 * diventano un caricamento solo (e una sola notifica di Drive). Uscendo dall'app si scrive subito.
 */
export const WRITE_DELAY = 20_000

/** Ogni quanti giorni si propone di esportare, se nel frattempo le ricette sono cambiate. */
export const REMINDER_DAYS = 7

export class Store {
  private state: AppState = {
    ready: false,
    snapshot: emptySnapshot(),
    history: {},
    settings: DEFAULT_SETTINGS,
    sync: { folder: null, busy: false, lastOk: null, problem: null },
    photos: {},
    photoVersion: 0,
  }
  private syncState: SyncState = emptySyncState('')
  private listeners = new Set<() => void>()
  private saving: Promise<void> = Promise.resolve()
  private syncTimer: ReturnType<typeof setTimeout> | null = null
  private syncing: Promise<void> | null = null
  private syncAgain = false

  constructor(
    private readonly platform: Platform,
    private readonly kv: AsyncStore,
    private readonly photoStore: AsyncStore,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  get(): AppState {
    return this.state
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private set(patch: Partial<AppState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  private nowIso(): string {
    return this.clock().toISOString()
  }

  async load(): Promise<void> {
    const now = this.nowIso()
    const [doc, sync, history, settings] = await Promise.all([this.kv.get(KEYS.doc), this.kv.get(KEYS.sync), this.kv.get(KEYS.history), this.kv.get(KEYS.settings)])
    let snapshot = emptySnapshot()
    if (doc) {
      try {
        snapshot = normalizeSnapshot(JSON.parse(doc), now)
      } catch {
        // Dati illeggibili: si tengono da parte e si riparte da vuoto (la cartella li può riportare).
        await this.kv.set(`doc.corrupt.${now}`, doc)
      }
    }
    let syncState: SyncState | null = null
    if (sync) {
      try {
        const parsed = JSON.parse(sync) as SyncState
        if (parsed && typeof parsed.deviceId === 'string' && parsed.deviceId) syncState = parsed
      } catch {
        syncState = null
      }
    }
    this.syncState = syncState ?? emptySyncState(newId())
    let parsedSettings = DEFAULT_SETTINGS
    if (settings) {
      try {
        parsedSettings = { ...DEFAULT_SETTINGS, ...(JSON.parse(settings) as Partial<Settings>) }
      } catch {
        parsedSettings = DEFAULT_SETTINGS
      }
    }
    const folder = await this.platform.currentFolder().catch(() => null)
    this.set({ ready: true, snapshot, history: parseHistory(history, now), settings: parsedSettings, sync: { ...this.state.sync, folder } })
    if (!syncState) await this.persistSync()
  }

  // ---- Salvataggio ----

  private queue(task: () => Promise<void>): Promise<void> {
    this.saving = this.saving.then(task, task)
    return this.saving
  }

  private persistSync(): Promise<void> {
    const text = JSON.stringify(this.syncState)
    return this.queue(() => this.kv.set(KEYS.sync, text))
  }

  private persistAll(): Promise<void> {
    const doc = JSON.stringify(this.state.snapshot)
    const sync = JSON.stringify(this.syncState)
    const history = JSON.stringify(this.state.history)
    return this.queue(async () => {
      await this.kv.set(KEYS.doc, doc)
      await this.kv.set(KEYS.sync, sync)
      await this.kv.set(KEYS.history, history)
    })
  }

  /** Ogni modifica ai dati passa da qui. */
  private commit(next: Snapshot, history = this.state.history): Promise<void> {
    const before = this.state.snapshot
    this.syncState = recordLocal(this.syncState, before, next, this.clock().getTime())
    this.set({ snapshot: next, history })
    this.scheduleSync(WRITE_DELAY)
    return this.persistAll()
  }

  // ---- Ricette ----

  recipe(id: string): Recipe | undefined {
    return this.state.snapshot.recipes.find((item) => item.id === id)
  }

  async saveRecipe(recipe: Recipe): Promise<void> {
    const now = this.nowIso()
    const list = this.state.snapshot.recipes
    const position = list.findIndex((item) => item.id === recipe.id)
    const old = position >= 0 ? list[position] : null
    const saved: Recipe = { ...recipe, updatedAt: now, createdAt: old?.createdAt ?? recipe.createdAt ?? now }
    if (old && stableStringify({ ...old, updatedAt: '' }) === stableStringify({ ...saved, updatedAt: '' })) return
    const recipes = list.slice()
    if (position >= 0) recipes[position] = saved
    else recipes.unshift(saved)
    const history = old && !old.deletedAt && old.title ? addVersion(this.state.history, { recipe: old, at: now, reason: 'local' }) : this.state.history
    await this.commit({ ...this.state.snapshot, recipes }, history)
  }

  private async patchRecipe(id: string, patch: Partial<Recipe>): Promise<void> {
    const now = this.nowIso()
    const recipes = this.state.snapshot.recipes.map((item) => (item.id === id ? { ...item, ...patch, updatedAt: now } : item))
    await this.commit({ ...this.state.snapshot, recipes })
  }

  /**
   * Il cuore non è una modifica della ricetta: la data resta quella di prima, così l'ordine «Recenti»
   * non cambia. La sincronizzazione lo porta lo stesso (usa i suoi timbri, non `updatedAt`).
   */
  async toggleFavorite(id: string): Promise<void> {
    const recipe = this.recipe(id)
    if (!recipe) return
    const recipes = this.state.snapshot.recipes.map((item) => (item.id === id ? { ...item, favorite: !item.favorite } : item))
    await this.commit({ ...this.state.snapshot, recipes })
  }

  /** Nel cestino: si può ripristinare. */
  trashRecipe(id: string): Promise<void> {
    return this.patchRecipe(id, { deletedAt: this.nowIso() })
  }

  restoreRecipe(id: string): Promise<void> {
    return this.patchRecipe(id, { deletedAt: null })
  }

  /** Riporta una versione precedente: diventa una modifica nuova, che arriva anche agli altri dispositivi. */
  restoreVersion(version: Version): Promise<void> {
    const current = this.recipe(version.recipe.id)
    return this.saveRecipe({ ...version.recipe, favorite: current?.favorite ?? version.recipe.favorite, deletedAt: null })
  }

  duplicateRecipe(id: string, copyLabel: string): Promise<string | null> {
    const recipe = this.recipe(id)
    if (!recipe) return Promise.resolve(null)
    const now = this.nowIso()
    const copy: Recipe = { ...recipe, id: newId(), title: `${recipe.title} (${copyLabel})`, favorite: false, createdAt: now, updatedAt: now, deletedAt: null }
    return this.saveRecipe(copy).then(() => copy.id)
  }

  // ---- Categorie ----

  async addCategory(name: string): Promise<Category | null> {
    const clean = name.trim().slice(0, 60)
    if (!clean) return null
    const order = this.state.snapshot.categories.reduce((max, item) => Math.max(max, item.order), -1) + 1
    const color = freeCategoryColor(this.state.snapshot.categories)
    const category: Category = { id: newId(), archive: PERSONAL, name: clean, order, color, updatedAt: this.nowIso(), deletedAt: null }
    await this.commit({ ...this.state.snapshot, categories: [...this.state.snapshot.categories, category] })
    return category
  }

  private patchCategory(id: string, patch: Partial<Category>): Promise<void> {
    const now = this.nowIso()
    const categories = this.state.snapshot.categories.map((item) => (item.id === id ? { ...item, ...patch, updatedAt: now } : item))
    return this.commit({ ...this.state.snapshot, categories })
  }

  renameCategory(id: string, name: string): Promise<void> {
    const clean = name.trim().slice(0, 60)
    return clean ? this.patchCategory(id, { name: clean }) : Promise.resolve()
  }

  setCategoryColor(id: string, color: string): Promise<void> {
    return isCategoryColor(color) ? this.patchCategory(id, { color }) : Promise.resolve()
  }

  /** Le ricette della categoria restano: risultano senza categoria. */
  deleteCategory(id: string): Promise<void> {
    return this.patchCategory(id, { deletedAt: this.nowIso() })
  }

  /** Sposta una categoria di un posto (−1 su, +1 giù) nell'elenco attivo. */
  async moveCategory(id: string, direction: -1 | 1): Promise<void> {
    const active = this.state.snapshot.categories.filter((item) => !item.deletedAt).sort((a, b) => a.order - b.order)
    const position = active.findIndex((item) => item.id === id)
    const target = position + direction
    if (position < 0 || target < 0 || target >= active.length) return
    const reordered = active.slice()
    ;[reordered[position], reordered[target]] = [reordered[target], reordered[position]]
    const orders = new Map(reordered.map((item, index) => [item.id, index]))
    const now = this.nowIso()
    const categories = this.state.snapshot.categories.map((item) => {
      const order = orders.get(item.id)
      return order === undefined || order === item.order ? item : { ...item, order, updatedAt: now }
    })
    await this.commit({ ...this.state.snapshot, categories })
  }

  // ---- Spesa ----

  /** Aggiunge alla spesa le righe scelte di una ricetta (o voci scritte a mano, con `recipeId` null). */
  async addToShopping(lines: string[], recipeId: string | null): Promise<number> {
    const recipe = recipeId ? this.recipe(recipeId) ?? null : null
    const items = newShoppingItems(lines, recipe, this.state.snapshot.shopping, this.nowIso())
    if (items.length === 0) return 0
    await this.commit({ ...this.state.snapshot, shopping: [...this.state.snapshot.shopping, ...items] })
    return items.length
  }

  private patchShopping(ids: Set<string>, patch: (item: Snapshot['shopping'][number]) => Partial<Snapshot['shopping'][number]>): Promise<void> {
    const now = this.nowIso()
    const shopping = this.state.snapshot.shopping.map((item) => (ids.has(item.id) ? { ...item, ...patch(item), updatedAt: now } : item))
    return this.commit({ ...this.state.snapshot, shopping })
  }

  toggleShopping(id: string): Promise<void> {
    return this.patchShopping(new Set([id]), (item) => ({ checked: !item.checked }))
  }

  /** «Spesa fatta»: toglie le voci spuntate. Torna i loro id, per «Annulla». */
  async clearCheckedShopping(): Promise<string[]> {
    const ids = this.state.snapshot.shopping.filter((item) => item.checked && !item.deletedAt).map((item) => item.id)
    if (ids.length) await this.patchShopping(new Set(ids), () => ({ deletedAt: this.nowIso() }))
    return ids
  }

  /** Toglie dalla spesa tutte le voci di una ricetta (o tutte le voci a mano, con null). Torna gli id. */
  async removeShoppingGroup(recipeId: string | null): Promise<string[]> {
    const ids = this.state.snapshot.shopping.filter((item) => !item.deletedAt && item.recipeId === recipeId).map((item) => item.id)
    if (ids.length) await this.patchShopping(new Set(ids), () => ({ deletedAt: this.nowIso() }))
    return ids
  }

  restoreShopping(ids: string[]): Promise<void> {
    return this.patchShopping(new Set(ids), () => ({ deletedAt: null }))
  }

  // ---- Foto ----

  async addPhoto(data: string): Promise<string> {
    const name = `${newId()}.jpg`
    await this.photoStore.set(name, data)
    this.set({ photos: { ...this.state.photos, [name]: data } })
    return name
  }

  /** Legge una foto (prima dalla memoria, poi da IndexedDB). Null se non è ancora arrivata. */
  async loadPhoto(name: string): Promise<string | null> {
    const cached = this.state.photos[name]
    if (cached) return cached
    const data = await this.photoStore.get(name)
    if (data) this.set({ photos: { ...this.state.photos, [name]: data } })
    return data
  }

  // ---- Condivisione ----

  /**
   * Manda una ricetta come pagina .html. `smallPhoto` riduce la copertina per il bottone «Apri in
   * Riccy», che porta la ricetta dentro il link: la foto grande sta nella pagina, nel link ne va una
   * piccola (circa 480 px). Senza, il bottone porta la ricetta senza foto.
   */
  async shareRecipe(id: string, labels: ShareLabels & { page: PageLabels }, smallPhoto?: (data: string) => Promise<string | null>): Promise<void> {
    const recipe = this.recipe(id)
    if (!recipe) return
    const photo = recipe.photo ? await this.loadPhoto(recipe.photo) : null
    const file = toShareFile(recipe, this.state.snapshot.categories, photo, this.nowIso())
    const linkPhoto = photo && smallPhoto ? await smallPhoto(photo).catch(() => null) : null
    const html = buildSharePage(file, {
      labels: labels.page,
      downloadUrl: DOWNLOAD_URL,
      buttons: [{ label: labels.page.saveInRiccy, href: riccyIntentUrl(file, linkPhoto, DOWNLOAD_URL) }],
    })
    await this.platform.shareRecipe(shareFileName(recipe.title), html, shareCaption(recipe, labels, DOWNLOAD_URL), SHARE_MIME)
  }

  readShare(text: string): ParsedShare {
    return readSharedText(text)
  }

  /** Salva una ricetta ricevuta come ricetta nuova. Torna il suo id. */
  async saveShared(file: ShareFile): Promise<string> {
    const now = this.nowIso()
    const photoName = file.photo ? await this.addPhoto(file.photo) : null
    const { recipe, newCategory } = recipeFromShare(file.recipe, this.state.snapshot.categories, photoName, now)
    const categories = newCategory ? [...this.state.snapshot.categories, newCategory] : this.state.snapshot.categories
    await this.commit({ ...this.state.snapshot, recipes: [recipe, ...this.state.snapshot.recipes], categories })
    return recipe.id
  }

  // ---- Backup ----

  /** Un backup completo in un file, con le foto dentro: per tenerlo dove vuoi o portarlo su un altro telefono. */
  async exportBackup(fileName: string): Promise<boolean> {
    const photos: Record<string, string> = {}
    for (const name of usedPhotos(this.state.snapshot)) {
      const data = await this.loadPhoto(name)
      if (data) photos[name] = data
    }
    const file = toCopyFile(this.state.snapshot, photos, this.nowIso())
    const saved = await this.platform.saveFile(fileName, toBase64(packCopy(file)), 'application/zip', true)
    if (saved) await this.markBackup(this.recipesFingerprint())
    return saved
  }

  /** Ricette e categorie: la lista della spesa da sola non vale un nuovo backup. */
  private recipesFingerprint(): string {
    return JSON.stringify([this.state.snapshot.recipes, this.state.snapshot.categories])
  }

  private markBackup(data: string): Promise<void> {
    return this.kv.set(KEYS.exported, JSON.stringify({ at: this.nowIso(), data }))
  }

  /**
   * È ora di proporre un backup? Solo con il promemoria acceso, ricette cambiate dall'ultima esportazione
   * e almeno REMINDER_DAYS giorni passati. La prima volta si comincia solo a contare.
   */
  async backupDue(): Promise<boolean> {
    if (!this.state.settings.backupReminder || !this.state.snapshot.recipes.some((item) => !item.deletedAt)) return false
    let last: { at?: string; data?: string } = {}
    try {
      last = JSON.parse((await this.kv.get(KEYS.exported)) ?? '{}')
    } catch {
      last = {}
    }
    if (!last.at) {
      await this.markBackup('')
      return false
    }
    return last.data !== this.recipesFingerprint() && this.clock().getTime() - Date.parse(last.at) >= REMINDER_DAYS * 86_400_000
  }

  /** «Non ora»: se ne riparla tra REMINDER_DAYS giorni. */
  postponeBackup(): Promise<void> {
    return this.markBackup('')
  }

  /** I backup giornalieri nella cartella (nomi dei file), dal più recente. */
  folderBackups(): Promise<string[]> {
    return this.state.sync.folder ? listFolderBackups(this.platform).catch(() => []) : Promise.resolve([])
  }

  /** Legge un backup: un file scelto (testo) oppure uno giornaliero della cartella (nome). */
  /** `missing`: le foto di un backup della cartella che non si trovano né lì né sul telefono. */
  async readBackup(source: { text: string } | { folder: string }): Promise<{ ok: true; file: CopyFile; missing: number } | { ok: false; message: string }> {
    const text = 'text' in source ? source.text : await this.platform.readText(`${BACKUP_DIR}/${source.folder}`).catch(() => null)
    // Un file scelto a mano che risulta vuoto è rovinato o non è di Riccy: riprovare non serve.
    if (!text) return { ok: false, message: 'text' in source ? 'Questo file non è una copia di Riccy.' : 'Questo backup non si legge adesso. Riprova tra poco.' }
    const read = parseCopyFile(text, this.nowIso())
    if (!read.ok) return read
    // Il file della cartella scelto con «Importa» non ha le foto: se la cartella è collegata si prendono lì.
    const file = this.state.sync.folder ? await readCopyPhotos(this.platform, read.file) : read.file
    const local = new Set(await this.photoStore.keys())
    const missing = [...usedPhotos(file.snapshot)].filter((name) => !file.photos[name] && !local.has(name)).length
    return { ok: true, file, missing }
  }

  /** Cosa farebbe «Torna a questo backup», senza farlo: per il riepilogo prima di confermare. */
  previewRestore(file: CopyFile): RestorePlan {
    return planRestore(this.state.snapshot, file.snapshot, this.nowIso())
  }

  private async keepBackupPhotos(file: CopyFile): Promise<void> {
    for (const [name, data] of Object.entries(file.photos)) {
      if (!(await this.photoStore.get(name))) await this.photoStore.set(name, data)
    }
  }

  /** «Torna a questo backup»: tutto com'era quel giorno; quello che c'è in più va nel cestino. */
  async restoreBackup(file: CopyFile): Promise<RestorePlan> {
    await this.keepBackupPhotos(file)
    const now = this.nowIso()
    const plan = planRestore(this.state.snapshot, file.snapshot, now)
    let history = this.state.history
    for (const recipe of plan.replaced) history = addVersion(history, { recipe, at: now, reason: 'local' })
    await this.commit(plan.snapshot, history)
    this.set({ photoVersion: this.state.photoVersion + 1 })
    return plan
  }

  /** «Recupera da questo backup»: aggiunge solo quello che manca, il resto non si tocca. */
  async recoverBackup(file: CopyFile): Promise<{ added: number; updated: number }> {
    await this.keepBackupPhotos(file)
    const merged = mergeCopy(this.state.snapshot, file.snapshot)
    if (merged.added > 0 || merged.updated > 0) await this.commit(merged.snapshot)
    this.set({ photoVersion: this.state.photoVersion + 1 })
    return { added: merged.added, updated: merged.updated }
  }

  // ---- Impostazioni ----

  async updateSettings(patch: Partial<Settings>): Promise<void> {
    const settings = { ...this.state.settings, ...patch }
    this.set({ settings })
    const text = JSON.stringify(settings)
    await this.queue(() => this.kv.set(KEYS.settings, text))
  }

  // ---- Copia automatica nella cartella ----

  async pickFolder(): Promise<void> {
    const folder = await this.platform.pickFolder()
    if (!folder) return
    await this.kv.set(KEYS.copied, '')
    this.set({ sync: { folder, busy: false, lastOk: null, problem: null } })
    await this.copyNow()
  }

  async forgetFolder(): Promise<void> {
    await this.platform.forgetFolder()
    await this.kv.set(KEYS.copied, '')
    this.set({ sync: { folder: null, busy: false, lastOk: null, problem: null } })
  }

  scheduleSync(delay: number): void {
    if (this.syncTimer) clearTimeout(this.syncTimer)
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null
      void this.copyNow()
    }, delay)
  }

  /** La pulizia delle foto nella cartella, al massimo una volta al giorno: legge tutti i backup. */
  private async cleanPhotosOncePerDay(): Promise<void> {
    const now = this.clock()
    let saved: { day?: string; orphans?: Record<string, string> } = {}
    try {
      saved = JSON.parse((await this.kv.get(KEYS.cleanup)) ?? '{}')
    } catch {
      saved = {}
    }
    if (saved.day === dayOf(now)) return
    const orphans = await cleanFolderPhotos(this.platform, this.photoStore, this.state.snapshot, saved.orphans ?? {}, now)
    await this.kv.set(KEYS.cleanup, JSON.stringify({ day: dayOf(now), orphans }))
  }

  /** Una copia alla volta; se ne chiede un'altra mentre gira, si rifà subito dopo. */
  copyNow(): Promise<void> {
    if (this.syncing) {
      this.syncAgain = true
      return this.syncing
    }
    this.syncing = this.copyOnce().finally(() => {
      this.syncing = null
      if (this.syncAgain) {
        this.syncAgain = false
        void this.copyNow()
      }
    })
    return this.syncing
  }

  private async copyOnce(): Promise<void> {
    if (!this.state.sync.folder) return
    const snapshot = this.state.snapshot
    // Se niente è cambiato dall'ultima copia non si scrive: ogni scrittura è un caricamento su Drive.
    const data = JSON.stringify(snapshot)
    if (data === (await this.kv.get(KEYS.copied))) return
    this.set({ sync: { ...this.state.sync, busy: true } })
    try {
      const written = await writeFolderCopy(this.platform, this.photoStore, snapshot, this.syncState.deviceId, this.clock())
      if (written) {
        await this.kv.set(KEYS.copied, data)
        // La pulizia non deve far sembrare fallita una copia già scritta.
        await this.cleanPhotosOncePerDay().catch(() => undefined)
      }
      this.set({ sync: { ...this.state.sync, busy: false, lastOk: written ? this.nowIso() : this.state.sync.lastOk, problem: null } })
    } catch {
      this.set({ sync: { ...this.state.sync, busy: false, problem: 'write' } })
    }
  }

  /** Solo per i test e per «Informazioni». */
  deviceId(): string {
    return this.syncState.deviceId
  }
}
