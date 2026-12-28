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
 * Tutto ciò che arriva dalla pagina è testo non fidato: si tolgono i tag. I testi restano interi:
 * il solo limite è la grandezza della pagina.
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

/** I nomi HTML dei caratteri da 160 a 255, in ordine. Maiuscole e minuscole contano: `Uuml` è Ü, `uuml` è ü. */
const LATIN1 = (
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest ' +
  'Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig ' +
  'agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'
).split(' ')

const NAMED = new Map<string, string>([
  ...LATIN1.map((name, index): [string, string] => [name, String.fromCharCode(160 + index)]),
  ...Object.entries({
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', Yuml: 'Ÿ',
    hellip: '…', rsquo: '’', lsquo: '‘', sbquo: '‚', rdquo: '”', ldquo: '“', bdquo: '„', ndash: '–', mdash: '—', minus: '−', bull: '•',
    euro: '€', trade: '™', prime: '′', Prime: '″', frac13: '⅓', frac23: '⅔', frac15: '⅕', frac18: '⅛', frac38: '⅜', frac58: '⅝', frac78: '⅞', frasl: '⁄',
    ensp: ' ', emsp: ' ', thinsp: ' ', zwnj: '', zwj: '', le: '≤', ge: '≥', asymp: '≈', lsaquo: '‹', rsaquo: '›', dagger: '†', permil: '‰',
  }),
])

/** I siti vecchi scrivono `&#146;` per l'apostrofo: i numeri da 128 a 159 valgono come in Windows-1252. */
const WINDOWS_1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const value = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      if (value >= 128 && value < 160) return WINDOWS_1252[value - 128]
      return Number.isFinite(value) && value > 0 && value < 0x110000 ? String.fromCodePoint(value) : match
    }
    return NAMED.get(code) ?? match
  })
}

/*
 * Le pagine possono essere enormi e scritte male (tag e virgolette mai chiusi). Le ricerche qui sotto passano
 * sul testo una volta sola: un'espressione che riparte da ogni «<» bloccherebbe l'app per minuti.
 */

function stripComments(text: string): string {
  let out = ''
  let from = 0
  for (;;) {
    const start = text.indexOf('<!--', from)
    const end = start < 0 ? -1 : text.indexOf('-->', start + 4)
    if (end < 0) return out + text.slice(from)
    out += `${text.slice(from, start)} `
    from = end + 3
  }
}

/** I blocchi `<nome …>contenuto</nome>`. */
function* elements(html: string, name: string): Generator<{ tag: string; content: string }> {
  const open = new RegExp(`<${name}(?=[\\s>])`, 'gi')
  const close = new RegExp(`</${name}\\s*>`, 'gi')
  while (open.exec(html)) {
    const start = open.lastIndex
    const end = html.indexOf('>', start)
    if (end < 0) return
    close.lastIndex = end + 1
    const found = close.exec(html)
    if (!found) return
    yield { tag: html.slice(start, end), content: html.slice(end + 1, found.index) }
    open.lastIndex = close.lastIndex
  }
}

/** Dove finisce il tag che comincia in `from`: un «>» tra virgolette non conta (si aprono solo dopo «=»). -1 se non si chiudono. */
function tagEnd(html: string, from: number): number {
  let index = from
  let value = false
  while (index < html.length) {
    const char = html[index]
    if (char === '>') return index
    if (value && (char === '"' || char === "'")) {
      index = html.indexOf(char, index + 1)
      if (index < 0) return -1
    }
    value = char === '=' || (value && /\s/.test(char))
    index += 1
  }
  return -1
}

/** Via i tag, a capo dove finisce un blocco. «cuoci a <180 °C» non è un tag: dopo il «<» ci vuole una lettera. */
function stripTags(text: string): string {
  return stripComments(text)
    .replace(/<br\s*\/?>|<\/(?:p|li|div|h[1-6])\s*>/gi, '\n')
    .replace(/<\/?[a-z][^<>]*>/gi, ' ')
}

/** Testo pulito: niente tag HTML (anche scritti in codice, `&lt;p&gt;`), entità decodificate, spazi compattati. Mai accorciato. */
export function cleanText(value: unknown): string {
  if (typeof value === 'number') return String(value)
  if (typeof value !== 'string') return ''
  return decodeEntities(stripTags(decodeEntities(stripTags(value))))
    .split(/\r\n?|\n/)
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

/** Per titolo, porzioni e singoli ingredienti: tutto su una riga. */
function oneLine(value: unknown): string {
  return cleanText(value).replace(/\n/g, ' ')
}

/**
 * Le durate scritte a parole: «1 ora e 30 minuti», «1h30», «45 min», «1:30». Vale solo se si capisce tutto:
 * meglio un tempo vuoto di uno sbagliato, quindi «30-40 min» resta da scrivere a mano.
 */
function wordMinutes(text: string): number | null {
  if (/^\d+$/.test(text)) return Number(text)
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(text)
  if (clock) return Number(clock[1]) * 60 + Number(clock[2])
  const match = /^(?:(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hours?|or[ae]|heures?|horas?|std\.?|stunden?))?\s*(?:(?:e|and|et|y|und|,)\s+)?(?:(\d+)\s*(m|mins?\.?|minut[ioe]s?|minuten?|minutos?|['′])?)?$/i.exec(text)
  if (!match || (match[1] == null && (match[2] == null || !match[3]))) return null
  return Math.round(Number((match[1] ?? '0').replace(',', '.')) * 60 + Number(match[2] ?? 0))
}

/** Durata ISO 8601 («PT1H30M», «P0Y0M0DT0H35M0.000S», anche «PT1H30») o a parole, in minuti. */
export function isoMinutes(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.round(value)
  if (typeof value !== 'string') return null
  const text = cleanText(value).replace(/\s+/g, ' ')
  if (text.length > 60) return null
  const n = '(\\d+(?:[.,]\\d+)?)'
  const match = new RegExp(`^P(?:${n}Y)?(?:${n}M)?(?:${n}W)?(?:${n}D)?(?:T(?:${n}H)?(?:${n}(?:M|$))?(?:${n}S)?)?$`, 'i').exec(text)
  if (!match) return wordMinutes(text)
  const [years, months, weeks, days, hours, minutes, seconds] = match.slice(1).map((part) => (part == null ? null : Number(part.replace(',', '.'))))
  // «PT30» senza unità è ambiguo; mesi e anni non sono tempi di cucina.
  if (years || months || match.slice(1).every((part) => part == null) || (/\d$/.test(text) && hours == null)) return null
  return Math.round((weeks ?? 0) * 10080 + (days ?? 0) * 1440 + (hours ?? 0) * 60 + (minutes ?? 0) + (seconds ?? 0) / 60)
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

/** Un unico testo con tutti i passaggi: una riga per passaggio, oppure «1. … 2. … 3. …» di seguito. */
function splitSteps(text: string): string[] {
  const lines = text.split('\n')
  if (lines.length > 1) return lines.map((line) => line.replace(/^\d+[.)]\s+/, '').trim()).filter(Boolean)
  if (!/^1[.)]\s/.test(text)) return text ? [text.replace(/^\d+[.)]\s+/, '')] : []
  // I numeri devono essere di fila e venire dopo la fine di una frase: «aggiungi 2. cucchiai» non divide.
  const out: string[] = []
  let rest = text.replace(/^1[.)]\s+/, '')
  for (let next = 2; ; next += 1) {
    const cut = new RegExp(`[.!?;)]\\s+${next}[.)]\\s+`).exec(rest)
    if (!cut) break
    out.push(rest.slice(0, cut.index + 1))
    rest = rest.slice(cut.index + cut[0].length)
  }
  return [...out, rest]
}

/** Titoli che non dicono niente: «Passaggio 1», o «Preparazione» quando la sezione è una sola. */
const NUMBERED_NAME = /^(?:step|passo|passaggio|fase|étape|paso|schritt)?\s*\d+\s*[.:)]?$/i
const GENERIC_SECTIONS = new Set(['preparazione', 'procedimento', 'istruzioni', 'instructions', 'method', 'directions', 'preparation', 'steps'])

/** «Per la crema», a capo, il passaggio. Se il testo comincia già così, resta com'è. */
function withHeading(heading: string, text: string): string {
  if (!heading) return text
  if (!text) return heading
  const start = fold(heading.replace(/\s*(?:…|\.{3})$/, ''))
  if (NUMBERED_NAME.test(heading) || fold(text.replace(/\n/g, ' ')).startsWith(start)) return text
  return `${/[:.!?]$/.test(heading) ? heading : `${heading}:`}\n${text}`
}

const hasType = (node: Record<string, unknown>, name: string) => typesOf(node).some((type) => type === name || type.endsWith(`/${name}`))

/**
 * Passaggi: testo semplice, `HowToStep`, `HowToSection` con i suoi passaggi, o un unico testo con tutto.
 * Il titolo di una sezione («Per la crema») va in testa al suo primo passaggio.
 */
function stepsOf(value: unknown, title: string, depth = 0): string[] {
  if (depth > 5) return []
  const items = list(value)
  const out: string[] = []
  for (const item of items) {
    if (typeof item === 'string') {
      out.push(...splitSteps(cleanText(item)))
      continue
    }
    if (!item || typeof item !== 'object') continue
    const node = item as Record<string, unknown>
    const name = oneLine(node.name)
    const inner = node.itemListElement ?? (hasType(node, 'ListItem') ? node.item : undefined)
    const steps = inner == null ? [] : stepsOf(inner, title, depth + 1)
    if (steps.length > 0) {
      const lone = items.length === 1 && GENERIC_SECTIONS.has(fold(name).replace(/:$/, ''))
      const titled = hasType(node, 'HowToSection') || hasType(node, 'HowToStep')
      steps[0] = withHeading(!titled || lone || fold(name) === fold(title) ? '' : name, steps[0])
      out.push(...steps)
      continue
    }
    const text = cleanText(node.text) || cleanText(node.description)
    // Un solo oggetto con dentro tutta la ricetta si divide; se sono tanti, ognuno è già un passaggio.
    const written = items.length === 1 ? splitSteps(text) : [text]
    written[0] = withHeading(name, written[0] ?? '')
    out.push(...written.filter(Boolean))
  }
  return out
}

/** Un ingrediente per voce, su una riga; un unico testo con tutto si divide a capo. */
function ingredientsOf(value: unknown): string[] {
  const items = list(value)
  const lines = items.length === 1 ? cleanText(items[0]).split('\n') : items.map(oneLine)
  return lines.filter(Boolean)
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
  const items = list(value).map(oneLine).filter(Boolean)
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
  const text = list(value).map(oneLine).join(',')
  const name = fold(title)
  const stuff = fold(ingredients.join('\n'))
  return parseTags(text)
    .filter((tag) => {
      const key = fold(tag)
      return !GENERIC_TAGS.has(key) && key !== name && !stuff.includes(key)
    })
    .slice(0, 6)
}

/**
 * Alcuni siti vanno a capo dentro le stringhe, e il JSON non lo permette: lì l'a capo diventa `\\n`.
 * Toglierlo unirebbe tutti i passaggi in uno.
 */
function repairJson(raw: string): string {
  let inside = false
  let out = ''
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index]
    if (inside && char === '\\') {
      out += char + (raw[index + 1] ?? '')
      index += 1
      continue
    }
    if (char === '"') inside = !inside
    if (!inside || char >= ' ') out += char
    else if (char === '\n') out += '\\n'
    else if (char === '\r') out += raw[index + 1] === '\n' ? '' : '\\n'
    else out += ' '
  }
  return out
}

function jsonLdBlocks(html: string): unknown[] {
  const out: unknown[] = []
  for (const { tag, content } of elements(html, 'script')) {
    if (!/application\/ld\+json/i.test(tag)) continue
    const raw = content.trim().replace(/^<!\[CDATA\[|\]\]>$/g, '')
    try {
      out.push(JSON.parse(raw))
    } catch {
      try {
        out.push(JSON.parse(repairJson(raw)))
      } catch {
        // Blocco illeggibile: si passa al prossimo.
      }
    }
  }
  return out
}

/** Gli attributi di un tag, ognuno con le sue virgolette: «Torta dell'Abate» tra virgolette doppie resta intero. */
function attributes(tag: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const [, name, double, single, bare] of tag.matchAll(/[\s"'/]([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    if (!out.has(name.toLowerCase())) out.set(name.toLowerCase(), double ?? single ?? bare)
  }
  return out
}

function metaTags(html: string): Map<string, string> {
  const out = new Map<string, string>()
  const open = /<meta(?=\s)/gi
  let quotes = true
  while (open.exec(html)) {
    let end = quotes ? tagEnd(html, open.lastIndex) : -1
    if (end < 0) {
      // Da qui in poi le virgolette non si chiudono: basta il primo «>».
      quotes = false
      end = html.indexOf('>', open.lastIndex)
      if (end < 0) break
    }
    const attrs = attributes(html.slice(open.lastIndex, end))
    open.lastIndex = end
    const content = cleanText(attrs.get('content'))
    for (const key of [attrs.get('property'), attrs.get('name')]) {
      if (key && content && !out.has(key.toLowerCase())) out.set(key.toLowerCase(), content)
    }
  }
  return out
}

/**
 * Dai byte della pagina al testo. I siti vecchi non sono in UTF-8: se i byte non lo sono, vale la codifica
 * dichiarata dal sito, poi quella nella pagina, poi Windows-1252, la più comune. Così gli accenti restano giusti.
 */
export function decodePage(bytes: Uint8Array, contentType = ''): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    const head = new TextDecoder('windows-1252').decode(bytes.subarray(0, 4096))
    const declared = [contentType, ...(head.match(/<meta[^>]*>/gi) ?? [])].map((text) => /charset\s*=\s*["']?\s*([\w-]+)/i.exec(text)?.[1])
    for (const name of [...declared, 'windows-1252']) {
      if (!name) continue
      try {
        return new TextDecoder(name).decode(bytes)
      } catch {
        // Codifica sconosciuta: si prova la prossima.
      }
    }
    return new TextDecoder().decode(bytes)
  }
}

export function extractRecipe(html: string, pageUrl: string): Extracted {
  const page = html.slice(0, MAX_PAGE)
  const metas = metaTags(page)
  const meta = (...names: string[]) => names.map((name) => metas.get(name)).find(Boolean) ?? ''
  const sourceUrl = (meta('og:url') && absoluteUrl(meta('og:url'), pageUrl)) || pageUrl
  let node: Record<string, unknown> | null = null
  for (const block of jsonLdBlocks(page)) {
    node = findRecipeNode(block)
    if (node) break
  }
  if (node) {
    const title = oneLine(node.name) || oneLine(node.headline) || oneLine(meta('og:title', 'twitter:title'))
    const ingredients = ingredientsOf(node.recipeIngredient ?? node.ingredients)
    const steps = stepsOf(node.recipeInstructions, title)
    let prep = isoMinutes(node.prepTime)
    let cook = isoMinutes(node.cookTime)
    const total = isoMinutes(node.totalTime)
    // Solo il tempo totale: lo mettiamo come preparazione, così il totale mostrato resta giusto.
    if (prep == null && cook == null && total) prep = total
    if (prep === 0) prep = null
    if (cook === 0) cook = null
    const category = list(node.recipeCategory).map(oneLine).find(Boolean) ?? ''
    return {
      quality: ingredients.length > 0 || steps.length > 0 ? 'full' : 'basic',
      title,
      description: cleanText(node.description),
      ingredients,
      steps,
      prepMinutes: prep,
      cookMinutes: cook,
      servings: yieldOf(node.recipeYield),
      category,
      tags: keywordsOf(node.keywords, title, ingredients),
      imageUrl: imageOf(node.image ?? node.thumbnailUrl, pageUrl) ?? imageOf(meta('og:image', 'twitter:image'), pageUrl),
      sourceUrl,
    }
  }
  const [titleTag] = elements(page, 'title')
  return {
    quality: 'basic',
    title: oneLine(meta('og:title', 'twitter:title')) || oneLine(titleTag?.content),
    description: meta('og:description', 'description'),
    ingredients: [],
    steps: [],
    prepMinutes: null,
    cookMinutes: null,
    servings: '',
    category: '',
    tags: [],
    imageUrl: imageOf(meta('og:image', 'twitter:image'), pageUrl),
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
