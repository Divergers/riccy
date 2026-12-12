import type { Category } from './types'

/*
 * I colori delle categorie: la tessera con l'iniziale di una ricetta senza foto prende il colore
 * della sua categoria, così le ricette dello stesso tipo si riconoscono a colpo d'occhio.
 * Tutti tengono la lettera bianca sopra 5:1. Nella categoria si salva il nome del colore, non il codice:
 * se un colore si ritocca, le categorie lo seguono.
 */
export const CATEGORY_COLORS: { id: string; label: string; hex: string }[] = [
  { id: 'terracotta', label: 'Terracotta', hex: '#a5432a' },
  { id: 'arancio', label: 'Arancio', hex: '#b04e14' },
  { id: 'ocra', label: 'Ocra', hex: '#866412' },
  { id: 'oliva', label: 'Oliva', hex: '#5c7428' },
  { id: 'verde', label: 'Verde', hex: '#2e7a4c' },
  { id: 'blu', label: 'Blu', hex: '#3c5ea6' },
  { id: 'viola', label: 'Viola', hex: '#6e4b9a' },
  { id: 'prugna', label: 'Prugna', hex: '#8c3c70' },
  { id: 'rosa', label: 'Rosa', hex: '#b0385a' },
  { id: 'grigio', label: 'Grigio', hex: '#5f6166' },
]

/** Le categorie di partenza hanno già colori diversi tra loro. */
const DEFAULT_COLORS: Record<string, string> = {
  'cat-antipasti': 'viola',
  'cat-primi': 'arancio',
  'cat-secondi': 'blu',
  'cat-contorni': 'verde',
  'cat-dolci': 'rosa',
  'cat-lievitati': 'ocra',
  'cat-altro': 'grigio',
}

/** Ricette senza categoria: grigio, come «Altro». */
const NO_CATEGORY = '#5f6166'

export function isCategoryColor(value: unknown): value is string {
  return typeof value === 'string' && CATEGORY_COLORS.some((color) => color.id === value)
}

/** Il nome del colore di una categoria: quello scelto, altrimenti quello di partenza, altrimenti uno in base all'ordine. */
export function categoryColorId(category: Category): string {
  if (category.color && isCategoryColor(category.color)) return category.color
  if (DEFAULT_COLORS[category.id]) return DEFAULT_COLORS[category.id]
  return CATEGORY_COLORS[Math.abs(category.order) % CATEGORY_COLORS.length].id
}

export function categoryColor(category: Category | undefined): string {
  if (!category) return NO_CATEGORY
  const id = categoryColorId(category)
  return CATEGORY_COLORS.find((color) => color.id === id)?.hex ?? NO_CATEGORY
}

/** Per una categoria nuova: il primo colore che nessun'altra usa ancora. */
export function freeCategoryColor(categories: Category[]): string {
  const used = new Set(categories.filter((item) => !item.deletedAt).map(categoryColorId))
  return (CATEGORY_COLORS.find((color) => !used.has(color.id)) ?? CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length]).id
}
