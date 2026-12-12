import { newId } from './id'
import { fold, isGroupLine } from './recipes'
import { PERSONAL, type Recipe, type ShoppingItem } from './types'

/*
 * La spesa delle ricette.
 *
 * Non è una lista della spesa qualsiasi: ogni voce sa da quale ricetta
 * viene e la lista si divide per ricetta. Le quantità non si sommano tra ricette diverse: con
 * «q.b.», «2-3» e unità diverse un totale sbagliato al supermercato è peggio di due righe.
 */

/** Ingredienti che di solito si hanno già in casa: nel pannello partono non scelti. */
export function isPantryLine(line: string): boolean {
  return /\bq\.?\s?b\.?(?=\s|$|[,;)])|quanto basta|un pizzico|a piacere|to taste|as needed|\bpinch\b/i.test(line)
}

export type ShoppingChoice = { line: string; chosen: boolean; already: boolean }

/** Le righe della ricetta che si possono comprare, con la scelta di partenza del pannello. */
export function shoppingChoices(recipe: Recipe, list: ShoppingItem[]): ShoppingChoice[] {
  const open = new Set(list.filter((item) => !item.deletedAt && !item.checked).map((item) => fold(item.text.trim())))
  return recipe.ingredients
    .filter((line) => line.trim() && !isGroupLine(line))
    .map((line) => {
      const already = open.has(fold(line.trim()))
      return { line: line.trim(), chosen: !already && !isPantryLine(line), already }
    })
}

export function newShoppingItems(lines: string[], recipe: Pick<Recipe, 'id' | 'title'> | null, list: ShoppingItem[], now: string): ShoppingItem[] {
  let order = list.reduce((max, item) => Math.max(max, item.order), 0)
  return lines
    .map((line) => line.trim().slice(0, 500))
    .filter(Boolean)
    .map((text) => ({
      id: newId(),
      archive: PERSONAL,
      text,
      recipeId: recipe?.id ?? null,
      recipeTitle: recipe?.title ?? '',
      checked: false,
      order: (order += 1),
      updatedAt: now,
      deletedAt: null,
    }))
}

export type ShoppingGroup = { key: string; recipeId: string | null; title: string; items: ShoppingItem[]; open: number }

/**
 * La lista divisa per ricetta, nell'ordine in cui le ricette sono state aggiunte; «Altro» (le voci
 * scritte a mano) in fondo. Dentro un gruppo le voci spuntate scendono in fondo.
 */
export function shoppingGroups(list: ShoppingItem[], currentTitle: (id: string) => string | null): ShoppingGroup[] {
  const groups = new Map<string, ShoppingGroup>()
  const items = list.filter((item) => !item.deletedAt).sort((a, b) => a.order - b.order)
  for (const item of items) {
    const key = item.recipeId ?? ''
    let group = groups.get(key)
    if (!group) {
      const title = item.recipeId ? currentTitle(item.recipeId) ?? item.recipeTitle : ''
      group = { key, recipeId: item.recipeId, title, items: [], open: 0 }
      groups.set(key, group)
    }
    group.items.push(item)
    if (!item.checked) group.open += 1
  }
  const out = [...groups.values()]
  for (const group of out) group.items.sort((a, b) => Number(a.checked) - Number(b.checked) || a.order - b.order)
  return [...out.filter((group) => group.recipeId), ...out.filter((group) => !group.recipeId)]
}
