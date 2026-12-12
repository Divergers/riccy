import { stableStringify } from './json'
import { cleanRecipe, type Recipe } from './types'

/*
 * Versioni precedenti di una ricetta, solo su questo dispositivo.
 *
 * Quando la sincronizzazione sostituisce una ricetta con una versione diversa scritta altrove,
 * oppure quando la si modifica qui, la versione di prima si tiene qui. Così, se due dispositivi
 * cambiano la stessa ricetta, quella che «perde» resta recuperabile invece di sparire.
 */

export type Version = {
  /** La ricetta com'era. */
  recipe: Recipe
  /** Quando è stata sostituita. */
  at: string
  /** `local` se modificata qui, `sync` se sostituita da un altro dispositivo. */
  reason: 'local' | 'sync'
  /** Nome del dispositivo che l'ha sostituita, se arrivata dalla sincronizzazione. */
  by?: string
}

export type History = Record<string, Version[]>

export const MAX_VERSIONS = 10

export function addVersion(history: History, version: Version): History {
  const list = history[version.recipe.id] ?? []
  const last = list[0]
  // Stessa ricetta di prima: non serve una versione in più.
  if (last && stableStringify(last.recipe) === stableStringify(version.recipe)) return history
  return { ...history, [version.recipe.id]: [version, ...list].slice(0, MAX_VERSIONS) }
}

export function parseHistory(text: string | null, now: string): History {
  if (!text) return {}
  try {
    const value = JSON.parse(text) as Record<string, unknown>
    const out: History = {}
    for (const [id, list] of Object.entries(value ?? {})) {
      if (!Array.isArray(list)) continue
      const versions: Version[] = []
      for (const item of list.slice(0, MAX_VERSIONS)) {
        const raw = item as Partial<Version>
        const recipe = cleanRecipe(raw?.recipe, now)
        if (!recipe || typeof raw.at !== 'string') continue
        versions.push({ recipe, at: raw.at, reason: raw.reason === 'sync' ? 'sync' : 'local', ...(typeof raw.by === 'string' ? { by: raw.by.slice(0, 60) } : {}) })
      }
      if (versions.length) out[id] = versions
    }
    return out
  } catch {
    return {}
  }
}
