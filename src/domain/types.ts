/*
 * Il modello delle ricette.
 *
 * Ogni ricetta e ogni categoria è una voce con id stabile, `updatedAt` e `deletedAt`. `deletedAt` manda la
 * voce nel cestino: aggiungendo le ricette di un backup quelle tolte non tornano da sole. Dopo un po' si
 * cancella davvero (vedi `trash.ts`) e di una ricetta resta solo l'id, in `purged`.
 *
 * Pensato già per un futuro archivio di famiglia: `archive` dice a quale archivio appartiene la
 * voce. Per ora esiste solo l'archivio personale, `me`.
 */

import { isCategoryColor } from './colors'

export const PERSONAL = 'me'

export type Recipe = {
  id: string
  archive: string
  title: string
  description: string
  /** Una riga per ingrediente. Una riga che finisce con «:» è il titolo di un gruppo («Per la crema:»). */
  ingredients: string[]
  /** I passaggi, in ordine. */
  steps: string[]
  prepMinutes: number | null
  cookMinutes: number | null
  /** Testo libero: «4», «4-6 persone», «1 teglia 24 cm». */
  servings: string
  categoryId: string | null
  tags: string[]
  favorite: boolean
  /** Nome del file della foto di copertina (`<id>.jpg`), oppure null. */
  photo: string | null
  sourceUrl: string
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export type Category = {
  id: string
  archive: string
  name: string
  order: number
  /** Nome del colore (domain/colors.ts). Manca nelle categorie di prima: si usa quello di partenza. */
  color?: string
  updatedAt: string
  deletedAt: string | null
}

/**
 * Una voce della spesa. Nasce quasi sempre da una ricetta («Aggiungi alla spesa») e se lo ricorda:
 * la lista si divide per ricetta. `recipeTitle` è il titolo di quando è stata aggiunta, così il
 * gruppo ha un nome anche se la ricetta nel frattempo è finita nel cestino.
 * `recipeId` null: una voce scritta a mano, nel gruppo «Altro».
 */
export type ShoppingItem = {
  id: string
  archive: string
  text: string
  recipeId: string | null
  recipeTitle: string
  checked: boolean
  /** Ordine di inserimento, per tenere le voci nell'ordine della ricetta. */
  order: number
  updatedAt: string
  deletedAt: string | null
}

export type Snapshot = {
  recipes: Recipe[]
  categories: Category[]
  shopping: ShoppingItem[]
  /**
   * Le ricette cancellate per sempre: id → quando. Di loro resta solo questo, perché «Aggiungi quelle che
   * mancano» da un vecchio backup non le faccia ricomparire.
   */
  purged: Record<string, string>
}

/** Data di nascita delle categorie predefinite: perde contro qualunque modifica vera. */
export const DEFAULT_BIRTH = '2000-01-01T00:00:00.000Z'

const DEFAULT_CATEGORIES: [string, string][] = [
  ['cat-antipasti', 'Antipasti'],
  ['cat-primi', 'Primi'],
  ['cat-secondi', 'Secondi'],
  ['cat-contorni', 'Contorni'],
  ['cat-dolci', 'Dolci'],
  ['cat-lievitati', 'Pane e lievitati'],
  ['cat-altro', 'Altro'],
]

/** Le categorie di partenza hanno id fissi: due dispositivi nuovi non creano doppioni. */
export function defaultCategories(): Category[] {
  return DEFAULT_CATEGORIES.map(([id, name], order) => ({
    id,
    archive: PERSONAL,
    name,
    order,
    updatedAt: DEFAULT_BIRTH,
    deletedAt: null,
  }))
}

export function emptySnapshot(): Snapshot {
  return { recipes: [], categories: defaultCategories(), shopping: [], purged: {} }
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

/** Il testo di una ricetta: intero. Accorciarlo qui vorrebbe dire perderlo al primo riavvio. */
export function wholeText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function wholeLines(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

export function cleanMinutes(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : null
}

function isoOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? value : fallback
}

/** Una ricetta letta da fuori (file, cartella, copia): campi mancanti o sbagliati diventano vuoti, i testi restano interi. */
export function cleanRecipe(value: unknown, now: string): Recipe | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (typeof item.id !== 'string' || !item.id || item.id.length > 100) return null
  const photo = typeof item.photo === 'string' && /^[\w-]{1,80}\.jpg$/.test(item.photo) ? item.photo : null
  return {
    id: item.id,
    archive: typeof item.archive === 'string' && item.archive ? item.archive.slice(0, 100) : PERSONAL,
    title: wholeText(item.title),
    description: wholeText(item.description),
    ingredients: wholeLines(item.ingredients),
    steps: wholeLines(item.steps),
    prepMinutes: cleanMinutes(item.prepMinutes),
    cookMinutes: cleanMinutes(item.cookMinutes),
    servings: wholeText(item.servings),
    categoryId: typeof item.categoryId === 'string' && item.categoryId ? item.categoryId.slice(0, 100) : null,
    tags: wholeLines(item.tags),
    favorite: item.favorite === true,
    photo,
    sourceUrl: wholeText(item.sourceUrl),
    createdAt: isoOr(item.createdAt, now),
    updatedAt: isoOr(item.updatedAt, now),
    deletedAt: typeof item.deletedAt === 'string' ? isoOr(item.deletedAt, now) : null,
  }
}

export function cleanCategory(value: unknown, now: string): Category | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (typeof item.id !== 'string' || !item.id || item.id.length > 100) return null
  const color = isCategoryColor(item.color) ? { color: item.color } : {}
  return {
    ...color,
    id: item.id,
    archive: typeof item.archive === 'string' && item.archive ? item.archive.slice(0, 100) : PERSONAL,
    name: text(item.name, 60),
    order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : 0,
    updatedAt: isoOr(item.updatedAt, now),
    deletedAt: typeof item.deletedAt === 'string' ? isoOr(item.deletedAt, now) : null,
  }
}

export function cleanShoppingItem(value: unknown, now: string): ShoppingItem | null {
  if (!value || typeof value !== 'object') return null
  const item = value as Record<string, unknown>
  if (typeof item.id !== 'string' || !item.id || item.id.length > 100) return null
  return {
    id: item.id,
    archive: typeof item.archive === 'string' && item.archive ? item.archive.slice(0, 100) : PERSONAL,
    text: wholeText(item.text),
    recipeId: typeof item.recipeId === 'string' && item.recipeId ? item.recipeId.slice(0, 100) : null,
    recipeTitle: wholeText(item.recipeTitle),
    checked: item.checked === true,
    order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : 0,
    updatedAt: isoOr(item.updatedAt, now),
    deletedAt: typeof item.deletedAt === 'string' ? isoOr(item.deletedAt, now) : null,
  }
}

/** Dati di Riccy leggibili? Un JSON valido ma senza ricette vuol dire dati rovinati, non un'app vuota. */
export function isSnapshot(value: unknown): boolean {
  return Boolean(value) && Array.isArray((value as Partial<Snapshot>).recipes)
}

export function normalizeSnapshot(value: unknown, now: string): Snapshot {
  const item = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof Snapshot, unknown>>
  const recipes = Array.isArray(item.recipes) ? item.recipes.map((r) => cleanRecipe(r, now)).filter((r): r is Recipe => r !== null) : []
  const categories = Array.isArray(item.categories)
    ? item.categories.map((c) => cleanCategory(c, now)).filter((c): c is Category => c !== null)
    : defaultCategories()
  const shopping = Array.isArray(item.shopping)
    ? item.shopping.map((s) => cleanShoppingItem(s, now)).filter((s): s is ShoppingItem => s !== null)
    : []
  const alive = new Set(recipes.map((recipe) => recipe.id))
  const purged: Record<string, string> = {}
  if (item.purged && typeof item.purged === 'object') {
    for (const [id, at] of Object.entries(item.purged)) if (id.length <= 100 && !alive.has(id)) purged[id] = isoOr(at, now)
  }
  return { recipes, categories, shopping, purged }
}
