import { parseMinutes, parseTags, splitLines } from './recipes'
import { cleanRecipe, wholeLines, wholeText, type Recipe } from './types'

/** Il modulo dell'editor lavora su testi: si converte in ricetta solo al salvataggio. */
export type Draft = {
  title: string
  description: string
  ingredients: string
  steps: string[]
  prep: string
  cook: string
  servings: string
  categoryId: string | null
  tags: string
  sourceUrl: string
  photo: string | null
}

/** La bozza tenuta da parte mentre si scrive. `id` null: una ricetta nuova. */
export type StoredDraft = { id: string | null; base: Recipe; draft: Draft }

export function toDraft(recipe: Recipe): Draft {
  return {
    title: recipe.title,
    description: recipe.description,
    ingredients: recipe.ingredients.join('\n'),
    steps: recipe.steps.length ? recipe.steps : [''],
    prep: recipe.prepMinutes == null ? '' : String(recipe.prepMinutes),
    cook: recipe.cookMinutes == null ? '' : String(recipe.cookMinutes),
    servings: recipe.servings,
    categoryId: recipe.categoryId,
    tags: recipe.tags.join(', '),
    sourceUrl: recipe.sourceUrl,
    photo: recipe.photo,
  }
}

export function fromDraft(base: Recipe, draft: Draft): Recipe {
  const url = draft.sourceUrl.trim()
  return {
    ...base,
    title: draft.title.trim(),
    description: draft.description.trim(),
    ingredients: splitLines(draft.ingredients),
    steps: draft.steps.map((step) => step.trim()).filter(Boolean),
    prepMinutes: parseMinutes(draft.prep),
    cookMinutes: parseMinutes(draft.cook),
    servings: draft.servings.trim(),
    categoryId: draft.categoryId,
    tags: parseTags(draft.tags),
    sourceUrl: url && !/^https?:\/\//i.test(url) ? `https://${url}` : url,
    photo: draft.photo,
  }
}

/** Rilegge la bozza salvata; se non si capisce, null. */
export function parseStoredDraft(text: string | null, now: string): StoredDraft | null {
  if (!text) return null
  try {
    const value = JSON.parse(text) as { id?: unknown; base?: unknown; draft?: Record<string, unknown> }
    const base = cleanRecipe(value.base, now)
    const raw = value.draft
    if (!base || !raw || typeof raw !== 'object') return null
    const steps = wholeLines(raw.steps)
    const draft: Draft = {
      title: wholeText(raw.title),
      description: wholeText(raw.description),
      ingredients: wholeText(raw.ingredients),
      steps: steps.length ? steps : [''],
      prep: wholeText(raw.prep),
      cook: wholeText(raw.cook),
      servings: wholeText(raw.servings),
      categoryId: typeof raw.categoryId === 'string' ? raw.categoryId : null,
      tags: wholeText(raw.tags),
      sourceUrl: wholeText(raw.sourceUrl),
      photo: typeof raw.photo === 'string' ? raw.photo : null,
    }
    return { id: typeof value.id === 'string' ? value.id : null, base, draft }
  } catch {
    return null
  }
}
