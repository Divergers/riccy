import type { ShareFile } from './share'

/*
 * La ricetta da mandare, come pagina web.
 *
 * Un file .html si apre nel browser di qualunque telefono: chi non ha Riccy legge la ricetta intera,
 * con la foto. Dentro la pagina ci sono anche:
 * - la ricetta in JSON-LD Schema.org, lo stesso formato dei siti di ricette (altre app la capiscono);
 * - la ricetta per Riccy (`<script type="application/riccy+json">`), con la foto, per chi condivide
 *   la pagina a Riccy;
 * - il bottone «Salva in Riccy»: un link `intent://` di Android che apre Riccy con la ricetta dentro
 *   e, se Riccy non c'è, porta alla pagina per scaricarla.
 *
 * Il file non importa niente: niente React, niente librerie. Funziona anche in Node, per gli script.
 */

export type PageLabels = {
  lang: string
  ingredients: string
  steps: string
  servings: string
  prep: string
  cook: string
  saveInRiccy: string
  getRiccy: string
  madeWith: string
}

export const RICCY_PACKAGE = 'app.divergers.riccy'

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
}

/** Base64 «per link»: niente +, / e =, così il testo passa intero in un indirizzo. */
export function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromBase64Url(data: string): string {
  const padded = data.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (data.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new TextDecoder().decode(bytes)
}

/**
 * Il link del bottone. `photo`: la foto da mettere nel link (piccola), oppure null per non metterla:
 * nella pagina c'è comunque quella grande.
 */
export function riccyIntentUrl(file: ShareFile, photo: string | null, fallback: string): string {
  const payload = toBase64Url(JSON.stringify({ ...file, photo }))
  return `intent://import?d=${payload}#Intent;scheme=riccy;package=${RICCY_PACKAGE};S.browser_fallback_url=${encodeURIComponent(fallback)};end`
}

function minutesIso(value: number | null): string | undefined {
  return value && value > 0 ? `PT${value}M` : undefined
}

export function schemaRecipe(file: ShareFile): Record<string, unknown> {
  const { recipe } = file
  return {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: recipe.title,
    description: recipe.description || undefined,
    recipeIngredient: recipe.ingredients,
    recipeInstructions: recipe.steps.map((text) => ({ '@type': 'HowToStep', text })),
    prepTime: minutesIso(recipe.prepMinutes),
    cookTime: minutesIso(recipe.cookMinutes),
    recipeYield: recipe.servings || undefined,
    recipeCategory: recipe.category || undefined,
    keywords: recipe.tags.length ? recipe.tags.join(', ') : undefined,
    url: recipe.sourceUrl || undefined,
  }
}

/** Il JSON dentro `<script>`: `</` non deve mai chiudere lo script per sbaglio. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

function minutesText(value: number): string {
  if (value < 60) return `${value} min`
  const rest = value % 60
  return rest ? `${Math.floor(value / 60)} h ${rest} min` : `${Math.floor(value / 60)} h`
}

export function buildSharePage(file: ShareFile, options: { labels: PageLabels; downloadUrl: string; /** Il nome della categoria da mostrare, nella lingua di chi manda. */ category?: string; buttons?: { label: string; href: string }[] }): string {
  const { recipe } = file
  const { labels } = options
  const category = options.category || recipe.category
  const facts: string[] = []
  if (recipe.servings) facts.push(`<span><b>${escape(recipe.servings)}</b><small>${escape(labels.servings)}</small></span>`)
  if (recipe.prepMinutes) facts.push(`<span><b>${minutesText(recipe.prepMinutes)}</b><small>${escape(labels.prep)}</small></span>`)
  if (recipe.cookMinutes) facts.push(`<span><b>${minutesText(recipe.cookMinutes)}</b><small>${escape(labels.cook)}</small></span>`)
  const ingredients = recipe.ingredients
    .map((line) => (line.trim().endsWith(':') ? `<li class="group">${escape(line.trim().slice(0, -1))}</li>` : `<li>${escape(line)}</li>`))
    .join('')
  const steps = recipe.steps.map((step) => `<li>${escape(step)}</li>`).join('')
  const buttons = options.buttons ?? [{ label: labels.saveInRiccy, href: riccyIntentUrl(file, null, options.downloadUrl) }]
  const source = /^https?:\/\//i.test(recipe.sourceUrl) ? `<p class="source"><a href="${escape(recipe.sourceUrl)}">${escape(recipe.sourceUrl.replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}</a></p>` : ''

  return `<!doctype html>
<html lang="${escape(labels.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Riccy">
<title>${escape(recipe.title || 'Ricetta')}</title>
<script type="application/ld+json">${scriptJson(schemaRecipe(file))}</script>
<script type="application/riccy+json" id="riccy">${scriptJson(file)}</script>
<style>
:root{--bg:#faf5ee;--card:#fff;--text:#2b211c;--muted:#76675d;--line:#e8dccd;--brand:#7a2e1d;--action:#f2b632}
@media (prefers-color-scheme:dark){:root{--bg:#1b1512;--card:#261e1a;--text:#f3ebe3;--muted:#b3a397;--line:#3d322b;--brand:#f0a487}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:17px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:640px;margin:0 auto;padding:0 0 40px}
.cover{display:block;width:100%;aspect-ratio:4/3;max-height:50vh;object-fit:cover}
.body{padding:20px 18px}
.eyebrow{margin:0 0 4px;color:var(--brand);font-size:.8rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
h1{margin:0 0 14px;font:600 1.9rem/1.15 Georgia,serif}
.facts{display:flex;gap:8px;margin:0 0 16px}
.facts span{flex:1;display:flex;flex-direction:column;align-items:center;padding:10px 6px;border-radius:14px;background:rgba(165,67,42,.1)}
.facts small{color:var(--muted);font-size:.75rem}
.save{display:flex;flex-direction:column;gap:8px;margin:18px 0}
.save a.btn{display:flex;align-items:center;justify-content:center;min-height:52px;padding:10px 16px;border-radius:14px;background:var(--action);color:#1f1710;font-weight:700;text-decoration:none}
.save a.get{color:var(--brand);text-align:center;font-size:.92rem}
h2{margin:26px 0 8px;font:600 1.3rem Georgia,serif;color:var(--brand)}
ul,ol{margin:0;padding-left:1.3em}
li{padding:6px 0;border-bottom:1px solid var(--line)}
li.group{list-style:none;margin-left:-1.3em;border:0;padding-top:14px;font-weight:700}
ol li{padding:9px 0;white-space:pre-line}
.source{margin-top:20px;color:var(--muted)}
.source a{color:var(--brand)}
footer{margin-top:28px;color:var(--muted);font-size:.85rem;text-align:center}
</style>
</head>
<body>
<main>
${file.photo ? `<img class="cover" alt="" src="data:image/jpeg;base64,${escape(file.photo)}">` : ''}
<div class="body">
${category ? `<p class="eyebrow">${escape(category)}</p>` : ''}
<h1>${escape(recipe.title || 'Ricetta')}</h1>
${facts.length ? `<div class="facts">${facts.join('')}</div>` : ''}
${recipe.description ? `<p>${escape(recipe.description)}</p>` : ''}
<div class="save">
${buttons.map((button) => `<a class="btn" href="${escape(button.href)}">${escape(button.label)}</a>`).join('\n')}
<a class="get" href="${escape(options.downloadUrl)}">${escape(labels.getRiccy)}</a>
</div>
${ingredients ? `<h2>${escape(labels.ingredients)}</h2><ul>${ingredients}</ul>` : ''}
${steps ? `<h2>${escape(labels.steps)}</h2><ol>${steps}</ol>` : ''}
${source}
<footer>${escape(labels.madeWith)}</footer>
</div>
</main>
</body>
</html>
`
}
