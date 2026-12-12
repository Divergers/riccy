import { newId } from './id'
import { PERSONAL, type Category, type Recipe } from './types'

export function blankRecipe(now: string, categoryId: string | null = null): Recipe {
  return {
    id: newId(),
    archive: PERSONAL,
    title: '',
    description: '',
    ingredients: [],
    steps: [],
    prepMinutes: null,
    cookMinutes: null,
    servings: '',
    categoryId,
    tags: [],
    favorite: false,
    photo: null,
    sourceUrl: '',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }
}

/** Minuscole e senza accenti: «Crème brûlée» si trova scrivendo «creme brulee». */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/** Una riga di ingredienti che finisce con «:» è il titolo di un gruppo. */
export function isGroupLine(line: string): boolean {
  return line.trim().endsWith(':') && line.trim().length > 1
}

/** Da un testo con una riga per voce: righe vuote via, spazi tolti ai lati. */
export function splitLines(text: string): string[] {
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
}

export type ListFilter = { query: string; favorites: boolean; categoryId: string | null }
export type SortOrder = 'recent' | 'title'

function haystack(recipe: Recipe, categories: Map<string, Category>): string {
  const category = recipe.categoryId ? categories.get(recipe.categoryId)?.name ?? '' : ''
  return fold([recipe.title, recipe.description, recipe.ingredients.join(' '), recipe.steps.join(' '), recipe.tags.join(' '), category].join('\n'))
}

/** Tutte le parole cercate devono comparire, in qualunque campo. Il titolo conta di più nell'ordine. */
export function filterRecipes(recipes: Recipe[], categoryList: Category[], filter: ListFilter, sort: SortOrder): Recipe[] {
  const categories = new Map(categoryList.map((item) => [item.id, item]))
  const words = fold(filter.query).split(/\s+/).filter(Boolean)
  const scored: { recipe: Recipe; score: number }[] = []
  for (const recipe of recipes) {
    if (recipe.deletedAt) continue
    if (filter.favorites && !recipe.favorite) continue
    if (filter.categoryId && recipe.categoryId !== filter.categoryId) continue
    if (words.length > 0) {
      const all = haystack(recipe, categories)
      if (!words.every((word) => all.includes(word))) continue
      const title = fold(recipe.title)
      scored.push({ recipe, score: words.filter((word) => title.includes(word)).length })
    } else {
      scored.push({ recipe, score: 0 })
    }
  }
  const byTitle = (a: Recipe, b: Recipe) => a.title.localeCompare(b.title, 'it', { sensitivity: 'base' })
  scored.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score
    if (sort === 'title') return byTitle(a.recipe, b.recipe)
    return a.recipe.updatedAt < b.recipe.updatedAt ? 1 : a.recipe.updatedAt > b.recipe.updatedAt ? -1 : byTitle(a.recipe, b.recipe)
  })
  return scored.map((item) => item.recipe)
}

export function activeCategories(categories: Category[]): Category[] {
  return categories
    .filter((item) => !item.deletedAt)
    .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.name.localeCompare(b.name, 'it')))
}

export function totalMinutes(recipe: Pick<Recipe, 'prepMinutes' | 'cookMinutes'>): number | null {
  if (recipe.prepMinutes == null && recipe.cookMinutes == null) return null
  return (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0)
}

/** «45 min», «1 h», «1 h 20 min». */
export function formatMinutes(value: number): string {
  if (value < 60) return `${value} min`
  const hours = Math.floor(value / 60)
  const rest = value % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

/** Da quanto scritto nel campo: «90», «1h30», «1:30», «1 h 30 min». Vuoto o illeggibile → null. */
export function parseMinutes(text: string): number | null {
  const clean = text.trim().toLowerCase()
  if (!clean) return null
  const colon = /^(\d+):(\d{1,2})$/.exec(clean)
  if (colon) return Number(colon[1]) * 60 + Number(colon[2])
  const hours = /(\d+)\s*(h|ore|ora)/.exec(clean)
  const mins = /(\d+)\s*(m|min|minuti)?\s*$/.exec(clean.replace(/(\d+)\s*(h|ore|ora)/, ''))
  if (hours) return Number(hours[1]) * 60 + (mins ? Number(mins[1]) : 0)
  if (/^\d+$/.test(clean)) return Number(clean)
  if (mins) return Number(mins[1])
  return null
}

/** Etichette: separate da virgola, senza «#», senza doppioni (ignorando maiuscole e accenti). */
export function parseTags(text: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of text.split(',')) {
    const tag = raw.trim().replace(/^#+/, '').slice(0, 40)
    if (!tag || seen.has(fold(tag))) continue
    seen.add(fold(tag))
    out.push(tag)
  }
  return out.slice(0, 30)
}
