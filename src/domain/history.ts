import { stableStringify } from './json'
import { cleanRecipe, type Recipe } from './types'

/*
 * Versioni precedenti di una ricetta, solo su questo dispositivo.
 *
 * Quando una ricetta si modifica o un backup la sostituisce, la versione di prima si tiene qui.
 * Quelle con `reason: 'sync'` vengono dalla vecchia sincronizzazione tra dispositivi, che non c'è più.
 */

export type Version = {
  /** La ricetta com'era. */
  recipe: Recipe
  /** Quando è stata sostituita. */
  at: string
  /** `local` se modificata qui, `sync` se sostituita da un altro dispositivo (vecchi dati). */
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
    return cleanHistory(JSON.parse(text), now)
  } catch {
    return {}
  }
}

/** Le versioni lette da fuori (archivio o backup): quelle che non si capiscono si saltano. */
export function cleanHistory(value: unknown, now: string): History {
  try {
    const out: History = {}
    for (const [id, list] of Object.entries((value ?? {}) as Record<string, unknown>)) {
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
