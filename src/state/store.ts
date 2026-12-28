import { isEmptyPhone, mergeCopy, parseCopyFile, planRestore, toCopyFile, type CopyFile, type RestorePlan } from '../domain/backup'
import { packCopy, toBase64 } from '../domain/backupZip'
import { freeCategoryColor, isCategoryColor } from '../domain/colors'
import { parseStoredDraft, type StoredDraft } from '../domain/draft'
import { addVersion, parseHistory, type History, type Version } from '../domain/history'
import { newId } from '../domain/id'
import { stableStringify } from '../domain/json'
import { isPhotoData } from '../domain/photo'
import { readSharedText, recipeFromShare, shareCaption, shareFileName, SHARE_MIME, toShareFile, type ParsedShare, type ShareFile, type ShareLabels } from '../domain/share'
import { buildSharePage, riccyIntentUrl, type PageLabels } from '../domain/sharePage'
import { DOWNLOAD_URL } from '../version'
import { newShoppingItems } from '../domain/shopping'
import { isSnapshot, normalizeSnapshot, PERSONAL, emptySnapshot, type Category, type Recipe, type Snapshot } from '../domain/types'
import { DAY, trashDeadline, UNUSED_DAYS, TRASH_DAYS } from '../domain/trash'
import type { Platform } from '../platform/types'
import { MemoryStore, type AsyncStore } from '../storage/db'
import { BACKUP_DIR, cleanFolderPhotos, dayOf, listFolderBackups, readCopyPhotos, usedPhotos, writeFolderCopy, writeFolderPhotos } from '../storage/folderCopy'
import { cleanSettings, DEFAULT_SETTINGS, mergeSettings, type Settings } from './settings'

/*
 * Lo stato dell'app e tutte le operazioni sui dati. Non sa niente di React: l'interfaccia si
 * iscrive con `subscribe` e legge `get()`.
 *
 * Ogni modifica passa da `commit`, che salva in IndexedDB e, se c'è una cartella scelta, aggiorna poco dopo la copia automatica. Se il salvataggio
 * non riesce, lo stato torna a quello che è davvero su disco e `saveErrors` lo fa sapere a chi usa l'app.
 */

export type { FontChoice, Language, ListView, Settings, TextSize, Theme } from './settings'

export type SyncStatus = {
  folder: string | null
  busy: boolean
  /** Ultima copia riuscita, ISO. */
  lastOk: string | null
  /** `write`: ricette non copiate. `photos`: ricette copiate, qualche foto no. */
  /** 'write': cartella non scrivibile; 'photos': foto da riprovare; 'broken': foto che non si leggono più (`lost`). */
  problem: 'write' | 'photos' | 'broken' | null
  /** Le ricette la cui foto non è nella cartella perché su questo telefono non si legge più. */
  lost: string[]
}

export type AppState = {
  ready: boolean
  snapshot: Snapshot
  history: History
  settings: Settings
  sync: SyncStatus
  /** Cresce quando arrivano foto dalla cartella: chi non le aveva trovate riprova. */
  photoVersion: number
  /** Cresce a ogni salvataggio non riuscito: l'interfaccia mostra l'avviso. */
  saveErrors: number
  /** L'archivio non si apre: niente si mostra e niente si scrive finché non si riprova. */
  loadFailed: boolean
  /** Dati trovati rovinati e messi da parte. `seen`: l'avviso è già stato letto. */
  damaged: { key: string; seen: boolean } | null
  /** Da quando questo telefono svuota il cestino da solo (vedi `trashDeadline`). Vuoto finché non si sa. */
  trashSince: string
}

/** Un salvataggio non riuscito, già segnalato con `saveErrors`. */
export class SaveError extends Error {}

/** `device` si chiama ancora «sync» su disco: fino alla 0.1.1 lì c'era anche il registro della vecchia sincronizzazione. */
const KEYS = { doc: 'doc', device: 'sync', history: 'history', settings: 'settings', copied: 'folderCopy', cleanup: 'photoCleanup', exported: 'lastExport', latePhotos: 'folderPhotosLate', draft: 'draft', damagedSeen: 'damagedSeen', tidy: 'tidy' } as const

/**
 * Dopo una modifica si aspetta un po' prima di scrivere nella cartella: più modifiche di fila
 * diventano un caricamento solo (e una sola notifica di Drive). Uscendo dall'app si scrive subito.
 */
export const WRITE_DELAY = 20_000

/** Il lato lungo delle miniature: nel riquadro piccolo dell'elenco e nella vista «Grandi». */
export const THUMB = 320
export const BIG_THUMB = 1280

/** Quante foto intere si tengono in memoria: quella aperta e le ultime viste. */
const KEEP_PHOTOS = 6

/** Dove finiscono i dati rovinati: niente si butta. */
const DAMAGED = 'doc.corrupt.'

/** Ogni quanti giorni si propone di esportare, se nel frattempo le ricette sono cambiate. */
export const REMINDER_DAYS = 7

function isReadable(text: string | null): boolean {
  if (!text) return true
  try {
    return Boolean(JSON.parse(text))
  } catch {
    return false
  }
}

export class Store {
  private state: AppState = {
    ready: false,
    snapshot: emptySnapshot(),
    history: {},
    settings: DEFAULT_SETTINGS,
    sync: { folder: null, busy: false, lastOk: null, problem: null, lost: [] },
    photoVersion: 0,
    saveErrors: 0,
    loadFailed: false,
    damaged: null,
    trashSince: '',
  }
  /** La sigla di questo telefono: dà il nome ai suoi backup nella cartella, quindi non deve cambiare. */
  private device = ''
  /** Quello che è davvero su disco: ci si torna quando un salvataggio non riesce. */
  private stored: { snapshot: Snapshot; history: History } = { snapshot: this.state.snapshot, history: {} }
  private commits = 0
  /** Le impostazioni come sono scritte davvero: se una modifica non si salva si torna qui. */
  private storedSettings: Settings = DEFAULT_SETTINGS
  private draft: StoredDraft | null = null
  /** Versioni o bozza ci sono ma non si leggono: non si sa quali foto usano, quindi non se ne cancella nessuna. */
  private photosUnknown = false
  /** Le ultime foto intere lette, e tutte le miniature: fuori dallo stato, così una foto non ridisegna l'app. */
  private photos = new Map<string, string>()
  private thumbs = new Map<string, string>()
  private thumbJobs = new Map<string, Promise<string | null>>()
  private thumbQueue: Promise<unknown> = Promise.resolve()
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
    private readonly thumbStore: AsyncStore = new MemoryStore(),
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

  /** Apre l'archivio. Se non si riesce non si parte da vuoti: l'app lo dice e si può riprovare. */
  async load(): Promise<void> {
    try {
      await this.read()
    } catch {
      this.set({ loadFailed: true })
    }
  }

  private async read(): Promise<void> {
    const now = this.nowIso()
    const [doc, deviceText, history, settings] = await Promise.all([this.kv.get(KEYS.doc), this.kv.get(KEYS.device), this.kv.get(KEYS.history), this.kv.get(KEYS.settings)])
    let snapshot = emptySnapshot()
    let device = ''
    if (doc) {
      let value: unknown = null
      try {
        value = JSON.parse(doc)
      } catch {
        value = null
      }
      if (isSnapshot(value)) snapshot = normalizeSnapshot(value, now)
      else {
        // Dati illeggibili: si tengono da parte, si riparte da vuoto e l'app lo dice.
        // Il telefono prende anche una sigla nuova, così i backup buoni nella cartella, fatti con quella
        // di prima, non vengono né riscritti né tolti. Le due cose si scrivono insieme: se la memoria è
        // piena, riprovando non si torna alla sigla vecchia.
        device = newId()
        await this.kv.setAll([[`${DAMAGED}${now}`, doc], [KEYS.device, JSON.stringify({ deviceId: device })]])
        await this.kv.remove(KEYS.doc)
      }
    }
    const damagedKey = (await this.kv.keys()).filter((key) => key.startsWith(DAMAGED)).sort().pop()
    // Se qui ci sono di nuovo delle ricette, l'avviso non serve più: il file resta comunque in Backup.
    const damaged = damagedKey ? { key: damagedKey, seen: snapshot.recipes.length > 0 || (await this.kv.get(KEYS.damagedSeen)) === damagedKey } : null
    if (deviceText && !device) {
      try {
        const parsed = JSON.parse(deviceText) as { deviceId?: unknown } | null
        if (typeof parsed?.deviceId === 'string') device = parsed.deviceId
      } catch {
        device = ''
      }
    }
    const known = device !== ''
    this.device = device || newId()
    let parsedSettings = DEFAULT_SETTINGS
    if (settings) {
      try {
        parsedSettings = cleanSettings(JSON.parse(settings))
      } catch {
        parsedSettings = DEFAULT_SETTINGS
      }
    }
    const folder = await this.platform.currentFolder().catch(() => null)
    const draftText = await this.kv.get(KEYS.draft)
    this.draft = parseStoredDraft(draftText, now)
    this.photosUnknown = Boolean(draftText && !this.draft) || !isReadable(history)
    const slim = JSON.stringify({ deviceId: this.device })
    if (!known) await this.kv.set(KEYS.device, slim)
    // Il registro della vecchia sincronizzazione era una seconda copia di tutte le ricette: via. Se non riesce, alla prossima.
    else if (deviceText !== slim) await this.kv.set(KEYS.device, slim).catch(() => undefined)
    const versions = parseHistory(history, now)
    this.stored = { snapshot, history: versions }
    this.storedSettings = parsedSettings
    this.set({ ready: true, loadFailed: false, snapshot, history: versions, settings: parsedSettings, damaged, sync: { ...this.state.sync, folder } })
  }

  // ---- Salvataggio ----

  private queue(task: () => Promise<void>): Promise<void> {
    this.saving = this.saving.then(task, task)
    return this.saving
  }

  /** Dati e versioni insieme: o si scrive tutto o niente. */
  private persistAll(): Promise<void> {
    const saved = { snapshot: this.state.snapshot, history: this.state.history }
    const entries: [string, string][] = [
      [KEYS.doc, JSON.stringify(saved.snapshot)],
      [KEYS.history, JSON.stringify(saved.history)],
    ]
    return this.queue(async () => {
      await this.kv.setAll(entries)
      this.stored = saved
    })
  }

  /**
   * Ogni modifica ai dati passa da qui. Si vede subito e si scrive subito dopo; se la scrittura non
   * riesce si torna a quello che è su disco, così niente sembra salvato quando non lo è. Se nel
   * frattempo è partita un'altra modifica, che contiene anche questa, decide quella.
   */
  private async commit(change: Snapshot, history = this.state.history, quiet = false): Promise<void> {
    // Una ricetta che c'è di nuovo (salvata, o tornata da un backup) non è più tra quelle cancellate.
    const back = change.recipes.filter((item) => change.purged[item.id])
    const next = back.length ? { ...change, purged: { ...change.purged } } : change
    for (const { id } of back) delete next.purged[id]
    this.set({ snapshot: next, history })
    const turn = ++this.commits
    try {
      await this.persistAll()
    } catch {
      if (turn === this.commits) {
        this.set({ snapshot: this.stored.snapshot, history: this.stored.history })
      }
      throw quiet ? new SaveError('Pulizia non riuscita') : this.saveFailed()
    }
    this.scheduleSync(WRITE_DELAY)
  }

  /** Segnala un salvataggio non riuscito. L'errore serve a chi chiama, per non dire «fatto». */
  private saveFailed(): SaveError {
    this.set({ saveErrors: this.state.saveErrors + 1 })
    return new SaveError('Salvataggio non riuscito')
  }

  // ---- Bozza ----

  /** La ricetta che si stava scrivendo, se l'app si è chiusa prima di salvarla. */
  savedDraft(): StoredDraft | null {
    return this.draft
  }

  keepDraft(draft: StoredDraft): Promise<void> {
    this.draft = draft
    const text = JSON.stringify(draft)
    // La bozza è una rete in più: se non si scrive, chi sta scrivendo non va interrotto.
    return this.queue(() => this.kv.set(KEYS.draft, text)).catch(() => undefined)
  }

  dropDraft(): Promise<void> {
    if (!this.draft) return Promise.resolve()
    this.draft = null
    return this.queue(() => this.kv.remove(KEYS.draft)).catch(() => undefined)
  }

  // ---- Dati rovinati ----

  async damagedSeen(): Promise<void> {
    const { damaged } = this.state
    if (!damaged) return
    this.set({ damaged: { ...damaged, seen: true } })
    await this.kv.set(KEYS.damagedSeen, damaged.key).catch(() => undefined)
  }

  /** Salva in un file i dati rovinati, così come sono: chi sa farlo può provare a recuperarli. */
  async saveDamaged(): Promise<boolean> {
    const text = this.state.damaged && (await this.kv.get(this.state.damaged.key))
    return text ? this.platform.saveFile(`riccy-dati-rovinati-${dayOf(this.clock())}.json`, text, 'application/json') : false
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
    if (old && stableStringify({ ...old, updatedAt: '' }) === stableStringify({ ...saved, updatedAt: '' })) {
      // Niente di nuovo da scrivere, ma «salvata» si dice solo se è davvero su disco.
      if (this.stored.snapshot !== this.state.snapshot) await this.commit(this.state.snapshot)
      return
    }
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
   * non cambia.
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

  /** Dal cestino, per sempre: via anche le versioni precedenti. Le foto se ne vanno con la pulizia (`tidy`). */
  async deleteForever(ids: string[]): Promise<void> {
    const gone = new Set(ids.filter((id) => this.recipe(id)?.deletedAt))
    if (gone.size) await this.commit(...this.without(gone))
  }

  private without(gone: ReadonlySet<string>): [Snapshot, History] {
    const { snapshot, history } = this.state
    const now = this.nowIso()
    return [
      {
        ...snapshot,
        recipes: snapshot.recipes.filter((item) => !gone.has(item.id)),
        purged: { ...snapshot.purged, ...Object.fromEntries([...gone].map((id) => [id, now])) },
      },
      Object.fromEntries(Object.entries(history).filter(([id]) => !gone.has(id))),
    ]
  }

  /** Riporta una versione precedente: diventa una modifica nuova. */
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
    await this.photoStore.set(name, data).catch(() => {
      throw this.saveFailed()
    })
    this.keepPhoto(name, data)
    return name
  }

  /** Legge una foto (prima dalla memoria, poi da IndexedDB). Null se non è ancora arrivata. */
  async loadPhoto(name: string): Promise<string | null> {
    const data = this.photos.get(name) ?? (await this.photoStore.get(name))
    if (data) this.keepPhoto(name, data)
    return data
  }

  private keepPhoto(name: string, data: string): void {
    this.photos.delete(name)
    this.photos.set(name, data)
    for (const old of this.photos.keys()) {
      if (this.photos.size <= KEEP_PHOTOS) break
      this.photos.delete(old)
    }
  }

  /**
   * La foto, o la sua miniatura, se è già in memoria: compare subito. Aprendo una ricetta la foto intera
   * non c'è ancora: intanto si mostra la miniatura dell'elenco, senza far lampeggiare il segnaposto.
   */
  photoInMemory(name: string, size?: number): string | null {
    const thumb = (side: number) => this.thumbs.get(`${name}@${side}`)
    return (size ? thumb(size) : this.photos.get(name) ?? thumb(BIG_THUMB) ?? thumb(THUMB)) ?? null
  }

  /**
   * La miniatura per l'elenco (`size`: lato lungo in pixel). Si crea la prima volta con `shrink` e poi si
   * rilegge. Una alla volta, per non bloccare lo schermo. Null se la foto manca o non si riesce a leggere.
   */
  loadThumb(name: string, size: number, shrink: (data: string, longSide: number) => Promise<string>): Promise<string | null> {
    const key = `${name}@${size}`
    const ready = this.thumbs.get(key)
    if (ready) return Promise.resolve(ready)
    const running = this.thumbJobs.get(key)
    if (running) return running
    const make = async () => {
      const full = this.photos.get(name) ?? (await this.photoStore.get(name))
      if (!full) return null
      const small = await shrink(full, size)
      // È solo una scorciatoia: se non si riesce a scrivere, si rifà la prossima volta.
      void this.thumbStore.set(key, small).catch(() => undefined)
      return small
    }
    const job = (async () => {
      let data = await this.thumbStore.get(key).catch(() => null)
      if (!data) {
        const turn = this.thumbQueue.then(make, make)
        this.thumbQueue = turn.catch(() => undefined)
        data = await turn.catch(() => null)
      }
      if (data) this.thumbs.set(key, data)
      return data
    })().finally(() => this.thumbJobs.delete(key))
    this.thumbJobs.set(key, job)
    return job
  }

  // ---- Condivisione ----

  /**
   * Manda una ricetta come pagina .html. `smallPhoto` riduce la copertina per il bottone «Apri in
   * Riccy», che porta la ricetta dentro il link: la foto grande sta nella pagina, nel link ne va una
   * piccola (circa 480 px). Senza, il bottone porta la ricetta senza foto.
   */
  async shareRecipe(id: string, labels: ShareLabels & { page: PageLabels; category?: (category: Category) => string }, smallPhoto?: (data: string) => Promise<string | null>): Promise<void> {
    const recipe = this.recipe(id)
    if (!recipe) return
    const stored = recipe.photo ? await this.loadPhoto(recipe.photo) : null
    const photo = isPhotoData(stored) ? stored : null
    const file = toShareFile(recipe, this.state.snapshot.categories, photo, this.nowIso())
    const category = this.state.snapshot.categories.find((item) => item.id === recipe.categoryId)
    const linkPhoto = photo && smallPhoto ? await smallPhoto(photo).catch(() => null) : null
    const html = buildSharePage(file, {
      labels: labels.page,
      category: category && labels.category ? labels.category(category) : undefined,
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

  /**
   * Un backup completo in un file, con le foto dentro: per tenerlo dove vuoi o portarlo su un altro
   * telefono. Una foto che manca o è rovinata non lo ferma: `lost` dice di quali ricette, `lostVersions` di quali ricette
   * manca la foto di una versione precedente.
   */
  async exportBackup(fileName: string): Promise<{ saved: boolean; lost: string[]; lostVersions: string[] }> {
    const { snapshot, history, settings } = this.state
    const photos: Record<string, string> = {}
    const add = async (name: string) => {
      const data = this.photos.get(name) ?? (await this.photoStore.get(name).catch(() => null))
      if (isPhotoData(data)) photos[name] = data
    }
    for (const name of usedPhotos(snapshot)) await add(name)
    // Anche le foto delle versioni precedenti, se sono diverse da quella di adesso.
    for (const { recipe } of Object.values(history).flat()) if (recipe.photo && !photos[recipe.photo]) await add(recipe.photo)
    const active = snapshot.recipes.filter((item) => !item.deletedAt)
    const missing = (photo: string | null) => photo !== null && !photos[photo]
    const lost = active.filter((item) => missing(item.photo)).map((item) => item.title)
    const lostVersions = active
      .filter((item) => (history[item.id] ?? []).some(({ recipe }) => recipe.photo !== item.photo && missing(recipe.photo)))
      .map((item) => item.title)
    const file = toCopyFile(snapshot, photos, this.nowIso(), { history, settings })
    const saved = await this.platform.saveFile(fileName, toBase64(packCopy(file)), 'application/zip', true)
    // Il file c'è: se non si riesce a segnare la data, il promemoria torna solo un po' prima.
    if (saved) await this.markBackup(this.recipesFingerprint()).catch(() => undefined)
    return { saved, lost, lostVersions }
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
    try {
      for (const [name, data] of Object.entries(file.photos)) {
        // Se quella di qui manca o è rovinata, vale quella del backup.
        if (isPhotoData(await this.photoStore.get(name))) continue
        await this.photoStore.set(name, data)
        this.photos.delete(name)
        // La miniatura era della foto di prima: si rifà.
        await this.dropThumbs(name)
      }
    } catch {
      throw this.saveFailed()
    }
  }

  /** Le versioni precedenti del backup, per le ricette che qui non ne hanno. */
  private withBackupHistory(history: History, file: CopyFile, snapshot: Snapshot): History {
    const out = { ...history }
    for (const { id } of snapshot.recipes) {
      const versions = file.history?.[id]
      if (versions && !out[id]) out[id] = versions
    }
    return out
  }

  /** «Torna a questo backup»: tutto com'era quel giorno; quello che c'è in più va nel cestino. */
  async restoreBackup(file: CopyFile): Promise<RestorePlan> {
    await this.keepBackupPhotos(file)
    const now = this.nowIso()
    const newPhone = isEmptyPhone(this.state.snapshot)
    const plan = planRestore(this.state.snapshot, file.snapshot, now)
    let history = this.withBackupHistory(this.state.history, file, plan.snapshot)
    for (const recipe of plan.replaced) history = addVersion(history, { recipe, at: now, reason: 'local' })
    await this.commit(plan.snapshot, history)
    this.set({ photoVersion: this.state.photoVersion + 1 })
    if (newPhone && file.settings) await this.updateSettings(mergeSettings(this.state.settings, file.settings))
    return plan
  }

  /**
   * «Aggiungi quelle che mancano»: il resto non si tocca. Una ricetta aggiornata lascia la versione di
   * adesso nelle «Versioni precedenti»; quelle che stanno nel cestino ci restano (`inTrash`) e
   * quelle cancellate per sempre non tornano (`gone`).
   */
  async recoverBackup(file: CopyFile): Promise<{ added: number; updated: number; inTrash: number; gone: number }> {
    await this.keepBackupPhotos(file)
    const merged = mergeCopy(this.state.snapshot, file.snapshot)
    if (merged.added > 0 || merged.updated > 0) {
      const now = this.nowIso()
      let history = this.withBackupHistory(this.state.history, file, merged.snapshot)
      for (const recipe of merged.replaced) history = addVersion(history, { recipe, at: now, reason: 'local' })
      await this.commit(merged.snapshot, history)
    }
    this.set({ photoVersion: this.state.photoVersion + 1 })
    return { added: merged.added, updated: merged.updated, inTrash: merged.inTrash, gone: merged.gone }
  }

  // ---- Pulizia ----

  /** All'avvio: apre l'archivio, fa pulizia e aggiorna la copia nella cartella. */
  async start(): Promise<void> {
    await this.load()
    // Se la pulizia non riesce non è un problema di chi usa l'app: si riprova al prossimo avvio.
    if (this.state.ready) await this.tidy().catch(() => undefined)
    await this.copyNow()
  }

  /**
   * Cancella davvero quello che è scaduto (vedi `trash.ts`). Prima si scrive quando si è passati di qui; se
   * non ci si riesce non si cancella niente. Se dall'ultima volta è passato troppo tempo, o l'orologio è
   * tornato indietro, può essere sbagliata la data del telefono: i giorni ripartono tutti da oggi. Per lo
   * stesso motivo una ricetta scaduta si cancella solo se risulta scaduta anche a un'altra apertura, almeno
   * un giorno dopo: se la data era andata avanti per sbaglio, intanto è tornata giusta.
   */
  async tidy(): Promise<void> {
    const now = this.clock()
    const iso = now.toISOString()
    let saved: { since?: string; seen?: string; photos?: Record<string, string>; expired?: Record<string, string>; kept?: { key: string; names: string[] } } = {}
    try {
      saved = JSON.parse((await this.kv.get(KEYS.tidy)) ?? '{}') ?? {}
    } catch {
      saved = {}
    }
    const gap = now.getTime() - Date.parse(saved.seen ?? '')
    const steady = Date.parse(saved.since ?? '') <= now.getTime() && gap >= 0 && gap <= TRASH_DAYS * DAY
    const since = steady ? saved.since! : iso
    this.set({ trashSince: since })

    const before = steady ? saved.photos ?? {} : {}
    const photos: Record<string, string> = {}
    const names = await this.photoStore.keys()
    // Se le ricette si sono rovinate, le foto che c'erano in quel momento restano: servono se si recuperano.
    const damage = this.state.damaged?.key
    const kept = damage && saved.kept?.key !== damage ? { key: damage, names } : saved.kept
    if (!this.photosUnknown) {
      const used = this.photosInUse()
      for (const name of kept?.names ?? []) used.add(name)
      for (const name of names) if (!used.has(name)) photos[name] = before[name] ?? iso
    }
    const expired: Record<string, string> = {}
    for (const { id } of this.expired(now, since)) expired[id] = (steady && saved.expired?.[id]) || iso
    await this.kv.set(KEYS.tidy, JSON.stringify({ since, seen: iso, photos, expired, kept }))
    if (!steady) return

    // Mentre si scriveva può essere stata ripristinata o modificata: si cancella solo quello che è scaduto ancora adesso.
    const again = this.expired(now, since).filter(({ id }) => expired[id] && now.getTime() - Date.parse(expired[id]) >= DAY)
    await this.dropExpired(now, new Set(again.map(({ id }) => id)))
    for (const [name, unused] of Object.entries(photos)) {
      if (now.getTime() - Date.parse(unused) >= UNUSED_DAYS * DAY) await this.dropPhoto(name, unused)
    }
  }

  /** Le ricette nel cestino che hanno finito i loro giorni. Con una bozza ancora aperta si decide prima quella. */
  private expired(now: Date, since: string): Recipe[] {
    return this.state.snapshot.recipes.filter((item) => {
      const deadline = trashDeadline(item, since)
      return deadline !== null && deadline <= now && this.draft?.id !== item.id
    })
  }

  /** Le ricette scadute nel cestino e le voci tolte dalla spesa, in una scrittura sola. */
  private async dropExpired(now: Date, expired: ReadonlySet<string>): Promise<void> {
    const [snapshot, history] = this.without(expired)
    const shopping = snapshot.shopping.filter((item) => !item.deletedAt || !(now.getTime() - Date.parse(item.deletedAt) >= UNUSED_DAYS * DAY))
    if (expired.size || shopping.length < snapshot.shopping.length) await this.commit({ ...snapshot, shopping }, history, true)
  }

  /** Le foto che servono: ricette (anche nel cestino), versioni precedenti e bozza. */
  private photosInUse(): Set<string> {
    const used = usedPhotos(this.state.snapshot)
    for (const { recipe } of Object.values(this.state.history).flat()) if (recipe.photo) used.add(recipe.photo)
    for (const photo of [this.draft?.base.photo, this.draft?.draft.photo]) if (photo) used.add(photo)
    return used
  }

  private async dropPhoto(name: string, unused: string): Promise<void> {
    if (this.state.sync.folder) {
      // La copia nella cartella si toglie da lì, con le sue regole: ma deve sapere che la foto era nostra.
      const { day, orphans } = await this.folderCleanup()
      await this.kv.set(KEYS.cleanup, JSON.stringify({ day, orphans: { ...orphans, [name]: orphans[name] ?? unused } }))
    }
    // Un ultimo controllo: intanto può essere tornata utile.
    if (this.photosInUse().has(name)) return
    await this.photoStore.remove(name)
    this.photos.delete(name)
    await this.dropThumbs(name)
  }

  private async dropThumbs(name: string): Promise<void> {
    for (const size of [THUMB, BIG_THUMB]) {
      this.thumbs.delete(`${name}@${size}`)
      await this.thumbStore.remove(`${name}@${size}`).catch(() => undefined)
    }
  }

  // ---- Impostazioni ----

  async updateSettings(patch: Partial<Settings>): Promise<void> {
    const settings = { ...this.state.settings, ...patch }
    this.set({ settings })
    const text = JSON.stringify(settings)
    try {
      await this.queue(async () => {
        await this.kv.set(KEYS.settings, text)
        this.storedSettings = settings
      })
    } catch {
      // Se intanto è partita un'altra modifica, ci pensa quella: porta con sé anche questa.
      if (this.state.settings === settings) this.set({ settings: this.storedSettings })
      throw this.saveFailed()
    }
  }

  // ---- Copia automatica nella cartella ----

  async pickFolder(): Promise<void> {
    const folder = await this.platform.pickFolder()
    if (!folder) return
    await this.kv.set(KEYS.copied, '')
    this.set({ sync: { folder, busy: false, lastOk: null, problem: null, lost: [] } })
    await this.copyNow()
  }

  async forgetFolder(): Promise<void> {
    await this.platform.forgetFolder()
    await this.kv.set(KEYS.copied, '')
    this.set({ sync: { folder: null, busy: false, lastOk: null, problem: null, lost: [] } })
  }

  scheduleSync(delay: number): void {
    if (this.syncTimer) clearTimeout(this.syncTimer)
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null
      void this.copyNow()
    }, delay)
  }

  private async folderCleanup(): Promise<{ day?: string; orphans: Record<string, string> }> {
    try {
      const saved = JSON.parse((await this.kv.get(KEYS.cleanup)) ?? '{}') as { day?: string; orphans?: Record<string, string> }
      return { day: saved.day, orphans: saved.orphans ?? {} }
    } catch {
      return { orphans: {} }
    }
  }

  /** La pulizia delle foto nella cartella, al massimo una volta al giorno: legge tutti i backup. */
  private async cleanPhotosOncePerDay(): Promise<void> {
    const now = this.clock()
    const saved = await this.folderCleanup()
    if (saved.day === dayOf(now)) return
    const orphans = await cleanFolderPhotos(this.platform, this.photoStore, this.state.snapshot, saved.orphans, now)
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
    // Le foto rimaste indietro si riprovano da sole, senza riscrivere anche le ricette.
    // Anche le impostazioni stanno nella copia: se cambiano solo quelle, si copia uscendo dall'app.
    const settings = this.state.settings
    const data = JSON.stringify([snapshot, settings])
    const changed = data !== (await this.kv.get(KEYS.copied))
    const late = (await this.kv.get(KEYS.latePhotos)) === '1'
    if (!changed && !late) {
      if (this.state.sync.problem) this.set({ sync: { ...this.state.sync, problem: null, lost: [] } })
      return
    }
    this.set({ sync: { ...this.state.sync, busy: true } })
    try {
      // Prima le ricette: una foto che non si scrive non deve lasciarle senza copia.
      const written = changed && (await writeFolderCopy(this.platform, snapshot, this.device, this.clock(), settings))
      if (written) await this.kv.set(KEYS.copied, data).catch(() => undefined)
      const { failed, broken } =
        snapshot.recipes.length > 0 ? await writeFolderPhotos(this.platform, this.photoStore, snapshot).catch(() => ({ failed: 1, broken: [] as string[] })) : { failed: 0, broken: [] }
      const lost = snapshot.recipes.filter((item) => !item.deletedAt && item.photo && broken.includes(item.photo)).map((item) => item.title)
      // Anche una foto rovinata si ricontrolla: così l'avviso resta finché non è a posto.
      await this.kv.set(KEYS.latePhotos, failed || lost.length ? '1' : '').catch(() => undefined)
      // La pulizia non deve far sembrare fallita una copia già scritta.
      if (written && !failed) await this.cleanPhotosOncePerDay().catch(() => undefined)
      this.set({ sync: { ...this.state.sync, busy: false, lastOk: written || late ? this.nowIso() : this.state.sync.lastOk, problem: failed ? 'photos' : lost.length ? 'broken' : null, lost } })
    } catch {
      this.set({ sync: { ...this.state.sync, busy: false, problem: 'write' } })
    }
  }

  /** Solo per i test e per «Informazioni». */
  deviceId(): string {
    return this.device
  }
}
