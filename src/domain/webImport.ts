import { blankRecipe, fold, parseTags } from './recipes'
import type { Category, Recipe } from './types'

/*
 * Ricette dalle pagine web.
 *
 * La maggior parte dei siti di ricette descrive la ricetta in un blocco nascosto per i motori di
 * ricerca: Schema.org `Recipe` in JSON-LD. Lo leggiamo da lì, senza eseguire niente della pagina.
 * Se non c'è, prendiamo almeno titolo, foto e link (meta Open Graph) e la persona completa a mano.
 *
 * Il risultato non si salva mai da solo: apre l'editor, dove si controlla tutto prima di salvare.
 * Tutto ciò che arriva dalla pagina è testo non fidato: si tolgono tag e si limita la lunghezza.
 */

export const MAX_PAGE = 5 * 1024 * 1024

export type Extracted = {
  /** `full`: ricetta strutturata trovata. `basic`: solo titolo/foto/link, il resto è da scrivere. */
  quality: 'full' | 'basic'
  title: string
  description: string
  ingredients: string[]
  steps: string[]
  prepMinutes: number | null
  cookMinutes: number | null
  servings: string
  category: string
  tags: string[]
  imageUrl: string | null
  sourceUrl: string
}

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', egrave: 'è', eacute: 'é', agrave: 'à', aacute: 'á',
  igrave: 'ì', iacute: 'í', ograve: 'ò', oacute: 'ó', ugrave: 'ù', uacute: 'ú', Egrave: 'È', Eacute: 'É', Agrave: 'À',
  ccedil: 'ç', ntilde: 'ñ', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', hellip: '…', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', times: '×', middot: '·', euro: '€', laquo: '«', raquo: '»',
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const value = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(value) && value > 0 && value < 0x110000 ? String.fromCodePoint(value) : match
    }
    return NAMED[code] ?? match
  })
}

/** Testo pulito: niente tag HTML, entità decodificate, spazi compattati. */
export function cleanText(value: unknown, max = 5000): string {
  if (typeof value === 'number') return String(value)
  if (typeof value !== 'string') return ''
  const noTags = value.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]*>/g, ' ')
  return decodeEntities(decodeEntities(noTags))
    .split('\n')
    .map((line) => line.replace(/[ \t ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, max)
}

/** Durata ISO 8601 («PT1H30M», «P0DT0H45M») in minuti. Anche un numero semplice vale come minuti. */
export function isoMinutes(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.round(value)
  if (typeof value !== 'string') return null
  const match = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(value.trim())
  if (!match || value.trim() === 'P' || value.trim().toUpperCase() === 'PT') return /^\d+$/.test(value.trim()) ? Number(value.trim()) : null
  const [, d, h, m, s] = match
  const total = Number(d ?? 0) * 1440 + Number(h ?? 0) * 60 + Number(m ?? 0) + Number(s ?? 0) / 60
  return Number.isFinite(total) ? Math.round(total) : null
}

function typesOf(node: Record<string, unknown>): string[] {
  const type = node['@type']
  if (typeof type === 'string') return [type]
  return Array.isArray(type) ? type.filter((item): item is string => typeof item === 'string') : []
}

/** Cerca il primo oggetto `Recipe` dovunque sia: array, `@graph`, annidato in una pagina. */
export function findRecipeNode(value: unknown, depth = 0): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || depth > 8) return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findRecipeNode(item, depth + 1)
      if (found) return found
    }
    return null
  }
  const node = value as Record<string, unknown>
  if (typesOf(node).some((type) => type.toLowerCase() === 'recipe' || type.toLowerCase().endsWith('/recipe'))) return node
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) {
    const found = findRecipeNode(node[key], depth + 1)
    if (found) return found
  }
  return null
}

function list(value: unknown): unknown[] {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

/** Passaggi: testo semplice, `HowToStep`, `HowToSection` con i suoi passaggi, o un unico testo a righe. */
function stepsOf(value: unknown, depth = 0): string[] {
  if (depth > 5) return []
  const out: string[] = []
  for (const item of list(value)) {
    if (typeof item === 'string') {
      const text = cleanText(item)
      // Un solo testo con tutti i passaggi: una riga per passaggio.
      out.push(...text.split('\n').map((line) => line.replace(/^\d+[.)]\s+/, '').trim()).filter(Boolean))
    } else if (item && typeof item === 'object') {
      const node = item as Record<string, unknown>
      if (typesOf(node).includes('HowToSection') || Array.isArray(node.itemListElement)) {
        out.push(...stepsOf(node.itemListElement, depth + 1))
      } else {
        const text = cleanText(node.text ?? node.name ?? node.description)
        if (text) out.push(text)
      }
    }
  }
  return out.map((step) => step.slice(0, 5000)).slice(0, 100)
}

function imageOf(value: unknown, base: string): string | null {
  for (const item of list(value)) {
    const raw = typeof item === 'string' ? item : item && typeof item === 'object' ? (item as Record<string, unknown>).url ?? (item as Record<string, unknown>).contentUrl : null
    if (typeof raw === 'string' && raw.trim()) {
      const url = absoluteUrl(decodeEntities(raw.trim()), base)
      if (url) return url
    }
  }
  return null
}

function absoluteUrl(value: string, base: string): string | null {
  try {
    const url = new URL(value, base)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function yieldOf(value: unknown): string {
  const items = list(value).map((item) => cleanText(item, 60)).filter(Boolean)
  // Spesso c'è sia «4» sia «4 porzioni»: si tiene la versione più descrittiva.
  return items.sort((a, b) => b.length - a.length)[0] ?? ''
}

/** Parole che i siti mettono ovunque per i motori di ricerca: come etichette non dicono niente. */
const GENERIC_TAGS = new Set(['ricetta', 'ricette', 'cucina', 'cucinare', 'cibo', 'food', 'recipe', 'recipes', 'cooking', 'facile', 'easy'])

/**
 * Etichette utili: niente parole generiche, niente titolo ripetuto, niente nomi di ingredienti
 * (molti siti mettono «Farina 00», «Acqua»…). Al massimo 6.
 */
function keywordsOf(value: unknown, title: string, ingredients: string[]): string[] {
  const text = list(value).map((item) => cleanText(item, 500)).join(',')
  const name = fold(title)
  const stuff = fold(ingredients.join('\n'))
  return parseTags(text)
    .filter((tag) => {
      const key = fold(tag)
      return !GENERIC_TAGS.has(key) && key !== name && !stuff.includes(key)
    })
    .slice(0, 6)
}

function jsonLdBlocks(html: string): unknown[] {
  const out: unknown[] = []
  const pattern = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi
  for (const match of html.matchAll(pattern)) {
    const raw = match[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, '')
    try {
      out.push(JSON.parse(raw))
    } catch {
      // Alcuni siti mettono caratteri di controllo dentro le stringhe: si riprova togliendoli.
      try {
        out.push(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ')))
      } catch {
        // Blocco illeggibile: si passa al prossimo.
      }
    }
  }
  return out
}

function metaContent(html: string, names: string[]): string {
  for (const name of names) {
    const escaped = name.replace(/[.:]/g, '\\$&')
    const a = new RegExp(`<meta[^>]+(?:property|name)\\s*=\\s*["']${escaped}["'][^>]*content\\s*=\\s*["']([^"']*)["']`, 'i').exec(html)
    const b = new RegExp(`<meta[^>]+content\\s*=\\s*["']([^"']*)["'][^>]*(?:property|name)\\s*=\\s*["']${escaped}["']`, 'i').exec(html)
    const value = (a ?? b)?.[1]
    if (value && value.trim()) return cleanText(value, 2000)
  }
  return ''
}

export function extractRecipe(html: string, pageUrl: string): Extracted {
  const page = html.slice(0, MAX_PAGE)
  const sourceUrl = metaContent(page, ['og:url']) && absoluteUrl(metaContent(page, ['og:url']), pageUrl) ? absoluteUrl(metaContent(page, ['og:url']), pageUrl)! : pageUrl
  let node: Record<string, unknown> | null = null
  for (const block of jsonLdBlocks(page)) {
    node = findRecipeNode(block)
    if (node) break
  }
  if (node) {
    const ingredients = list(node.recipeIngredient ?? node.ingredients).map((item) => cleanText(item, 500)).filter(Boolean).slice(0, 200)
    const steps = stepsOf(node.recipeInstructions)
    let prep = isoMinutes(node.prepTime)
    let cook = isoMinutes(node.cookTime)
    const total = isoMinutes(node.totalTime)
    // Solo il tempo totale: lo mettiamo come preparazione, così il totale mostrato resta giusto.
    if (prep == null && cook == null && total) prep = total
    if (prep === 0) prep = null
    if (cook === 0) cook = null
    const category = list(node.recipeCategory).map((item) => cleanText(item, 60)).find(Boolean) ?? ''
    const title = cleanText(node.name ?? node.headline, 200) || metaContent(page, ['og:title', 'twitter:title'])
    return {
      quality: ingredients.length > 0 || steps.length > 0 ? 'full' : 'basic',
      title,
      description: cleanText(node.description, 1000),
      ingredients,
      steps,
      prepMinutes: prep,
      cookMinutes: cook,
      servings: yieldOf(node.recipeYield),
      category,
      tags: keywordsOf(node.keywords, title, ingredients),
      imageUrl: imageOf(node.image ?? node.thumbnailUrl, pageUrl) ?? imageOf(metaContent(page, ['og:image', 'twitter:image']), pageUrl),
      sourceUrl,
    }
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(page)?.[1] ?? ''
  return {
    quality: 'basic',
    title: metaContent(page, ['og:title', 'twitter:title']) || cleanText(titleTag, 200),
    description: metaContent(page, ['og:description', 'description']).slice(0, 1000),
    ingredients: [],
    steps: [],
    prepMinutes: null,
    cookMinutes: null,
    servings: '',
    category: '',
    tags: [],
    imageUrl: imageOf(metaContent(page, ['og:image', 'twitter:image']), pageUrl),
    sourceUrl,
  }
}

/** La bozza da aprire nell'editor. La categoria si abbina per nome a una di quelle che hai già. */
export function draftFromExtracted(extracted: Extracted, categories: Category[], photo: string | null, now: string): Recipe {
  const wanted = fold(extracted.category)
  const active = categories.filter((item) => !item.deletedAt && item.name.trim())
  // Prima il nome identico, poi una categoria contenuta («Primi piatti» → «Primi»).
  const category = wanted
    ? active.find((item) => fold(item.name) === wanted) ?? active.find((item) => new RegExp(`\\b${fold(item.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(wanted))
    : undefined
  return {
    ...blankRecipe(now, category?.id ?? null),
    title: extracted.title,
    description: extracted.description,
    ingredients: extracted.ingredients,
    steps: extracted.steps,
    prepMinutes: extracted.prepMinutes,
    cookMinutes: extracted.cookMinutes,
    servings: extracted.servings,
    tags: extracted.tags,
    sourceUrl: extracted.sourceUrl,
    photo,
  }
}

/** Il primo link http(s) in un testo condiviso (Chrome condivide spesso «Titolo https://…»). */
export function firstUrl(text: string): string | null {
  const match = /https?:\/\/[^\s<>"']+/i.exec(text)
  if (!match) return null
  return absoluteUrl(match[0].replace(/[.,;:!?)\]]+$/, ''), 'https://example.invalid/')
}
