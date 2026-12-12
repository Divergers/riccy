import { newId } from './id'
import { fold } from './recipes'
import { PERSONAL, type Category, type Recipe } from './types'
import { extractRecipe } from './webImport'

/*
 * Una ricetta sola da mandare a qualcuno (WhatsApp, email…).
 *
 * Dal 03/12/2026 si manda una pagina `.html` (sharePage.ts): chi non ha Riccy la legge nel browser,
 * chi ce l'ha tocca «Apri in Riccy». Dentro la pagina c'è la ricetta in questo formato (ShareFile):
 * un JSON con la ricetta e la foto di copertina in base64. Non porta id, preferita, date né archivio:
 * chi la riceve la salva come ricetta nuova e sua. La categoria viaggia per nome, perché gli id delle
 * categorie di un'altra persona non dicono niente. I vecchi file `.ricetta` (solo il JSON) si leggono ancora.
 */

export const SHARE_EXTENSION = '.html'
export const SHARE_MIME = 'text/html'
const MAX_FILE = 12 * 1024 * 1024
const MAX_PHOTO = 8 * 1024 * 1024

export type SharedRecipe = {
  title: string
  description: string
  ingredients: string[]
  steps: string[]
  prepMinutes: number | null
  cookMinutes: number | null
  servings: string
  category: string
  tags: string[]
  sourceUrl: string
}

export type ShareFile = {
  format: 'riccy-recipe'
  version: 1
  sharedAt: string
  recipe: SharedRecipe
  /** Foto di copertina, JPEG in base64. */
  photo: string | null
}

export function toShareFile(recipe: Recipe, categories: Category[], photo: string | null, now: string): ShareFile {
  const category = recipe.categoryId ? categories.find((item) => item.id === recipe.categoryId)?.name ?? '' : ''
  return {
    format: 'riccy-recipe',
    version: 1,
    sharedAt: now,
    recipe: {
      title: recipe.title,
      description: recipe.description,
      ingredients: recipe.ingredients,
      steps: recipe.steps,
      prepMinutes: recipe.prepMinutes,
      cookMinutes: recipe.cookMinutes,
      servings: recipe.servings,
      category,
      tags: recipe.tags,
      sourceUrl: recipe.sourceUrl,
    },
    photo,
  }
}

/** Nome del file: il titolo senza caratteri che i file system rifiutano. */
export function shareFileName(title: string): string {
  const clean = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
  return `${clean || 'Ricetta'}${SHARE_EXTENSION}`
}

/**
 * Quello che arriva da fuori, qualunque sia: il link del bottone (JSON), un vecchio `.ricetta` (JSON),
 * la pagina `.html` di Riccy (si legge il blocco per Riccy, con la foto) o una pagina di ricetta
 * qualunque condivisa a Riccy (si legge la ricetta Schema.org, senza foto).
 */
export function readSharedText(text: string): ParsedShare {
  const trimmed = text.trimStart()
  if (trimmed.startsWith('{')) return parseShareFile(trimmed)
  if (!/<html|<script|<!doctype/i.test(trimmed.slice(0, 2000))) return { ok: false, message: 'Questo file non è una ricetta di Riccy.' }
  const own = /<script[^>]*type=["']application\/riccy\+json["'][^>]*>([\s\S]*?)<\/script>/i.exec(trimmed)
  if (own) return parseShareFile(own[1])
  const found = extractRecipe(trimmed, 'https://example.invalid/')
  if (found.quality !== 'full') return { ok: false, message: 'In questa pagina non c\'è una ricetta da salvare.' }
  return {
    ok: true,
    file: {
      format: 'riccy-recipe',
      version: 1,
      sharedAt: '',
      recipe: {
        title: found.title,
        description: found.description,
        ingredients: found.ingredients,
        steps: found.steps,
        prepMinutes: found.prepMinutes,
        cookMinutes: found.cookMinutes,
        servings: found.servings,
        category: found.category,
        tags: found.tags,
        sourceUrl: found.sourceUrl.startsWith('https://example.invalid') ? '' : found.sourceUrl,
      },
      photo: null,
    },
  }
}

function strings(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string').slice(0, maxItems).map((item) => item.slice(0, maxLength))
}

function minutes(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(Math.round(value), 60 * 24 * 14) : null
}

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

export type ParsedShare = { ok: true; file: ShareFile } | { ok: false; message: string }

/** Legge un file `.ricetta`. Tutto ciò che arriva da fuori è ripulito e limitato. */
export function parseShareFile(text: string): ParsedShare {
  if (text.length > MAX_FILE) return { ok: false, message: 'Il file è troppo grande per essere una ricetta.' }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, message: 'Questo file non è una ricetta di Riccy.' }
  }
  const file = (value && typeof value === 'object' ? value : {}) as Partial<ShareFile>
  if (file.format !== 'riccy-recipe') return { ok: false, message: 'Questo file non è una ricetta di Riccy.' }
  if (file.version !== 1) return { ok: false, message: 'Questa ricetta viene da una versione più nuova di Riccy. Aggiorna l\'app.' }
  const raw = (file.recipe && typeof file.recipe === 'object' ? file.recipe : {}) as Record<string, unknown>
  const recipe: SharedRecipe = {
    title: str(raw.title, 200).trim(),
    description: str(raw.description, 5000),
    ingredients: strings(raw.ingredients, 200, 500),
    steps: strings(raw.steps, 100, 5000),
    prepMinutes: minutes(raw.prepMinutes),
    cookMinutes: minutes(raw.cookMinutes),
    servings: str(raw.servings, 60),
    category: str(raw.category, 60).trim(),
    tags: strings(raw.tags, 30, 40),
    sourceUrl: /^https?:\/\//i.test(str(raw.sourceUrl, 2000)) ? str(raw.sourceUrl, 2000) : '',
  }
  if (!recipe.title && recipe.ingredients.length === 0 && recipe.steps.length === 0) {
    return { ok: false, message: 'La ricetta nel file è vuota.' }
  }
  const photo = typeof file.photo === 'string' && file.photo.length <= MAX_PHOTO && /^[A-Za-z0-9+/=]+$/.test(file.photo.slice(0, 200)) ? file.photo : null
  return { ok: true, file: { format: 'riccy-recipe', version: 1, sharedAt: str(file.sharedAt, 40), recipe, photo } }
}

/**
 * La ricetta ricevuta diventa una ricetta nuova di questo archivio. La categoria si abbina per nome;
 * se manca, `newCategory` dice quale creare.
 */
export function recipeFromShare(
  shared: SharedRecipe,
  categories: Category[],
  photoName: string | null,
  now: string,
): { recipe: Recipe; newCategory: Category | null } {
  let categoryId: string | null = null
  let newCategory: Category | null = null
  if (shared.category) {
    const match = categories.find((item) => !item.deletedAt && fold(item.name) === fold(shared.category))
    if (match) categoryId = match.id
    else {
      const order = categories.reduce((max, item) => Math.max(max, item.order), -1) + 1
      newCategory = { id: newId(), archive: PERSONAL, name: shared.category, order, updatedAt: now, deletedAt: null }
      categoryId = newCategory.id
    }
  }
  return {
    recipe: {
      id: newId(),
      archive: PERSONAL,
      title: shared.title || 'Ricetta ricevuta',
      description: shared.description,
      ingredients: shared.ingredients,
      steps: shared.steps,
      prepMinutes: shared.prepMinutes,
      cookMinutes: shared.cookMinutes,
      servings: shared.servings,
      categoryId,
      tags: shared.tags,
      favorite: false,
      photo: photoName,
      sourceUrl: shared.sourceUrl,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    },
    newCategory,
  }
}

export type ShareLabels = {
  /** «Apri il file con Chrome per leggere la ricetta.» */
  openWith: string
  /** «Scarica Riccy» */
  getRiccy: string
}

/**
 * Il testo del messaggio, accanto al file: il titolo, come aprire la pagina e dove si scarica Riccy.
 * Corto apposta: la ricetta intera sta nella pagina. Gli asterischi sono il grassetto di WhatsApp.
 */
export function shareCaption(recipe: Recipe, labels: ShareLabels, downloadUrl: string): string {
  const out = [`*${recipe.title.trim() || 'Ricetta'}*`, labels.openWith]
  if (downloadUrl) out.push('', `${labels.getRiccy}: ${downloadUrl}`)
  return out.join('\n')
}
