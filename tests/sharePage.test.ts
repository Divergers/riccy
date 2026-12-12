import { describe, expect, it } from 'vitest'
import { parseShareFile, type ShareFile } from '../src/domain/share'
import { buildSharePage, fromBase64Url, riccyIntentUrl, toBase64Url } from '../src/domain/sharePage'
import { extractRecipe } from '../src/domain/webImport'

const file: ShareFile = {
  format: 'riccy-recipe',
  version: 1,
  sharedAt: '2026-12-03T10:00:00.000Z',
  recipe: {
    title: 'Crème brûlée <della nonna>',
    description: 'Con l\'accento è più buona',
    ingredients: ['Per la crema:', '500 ml panna', '6 tuorli'],
    steps: ['Scalda la panna.', 'Unisci i tuorli e inforna a 150°.'],
    prepMinutes: 20,
    cookMinutes: 40,
    servings: '6',
    category: 'Dolci',
    tags: ['francese'],
    sourceUrl: '',
  },
  photo: null,
}

const labels = {
  lang: 'it',
  ingredients: 'Ingredienti',
  steps: 'Preparazione',
  servings: 'Porzioni',
  prep: 'Preparazione',
  cook: 'Cottura',
  saveInRiccy: 'Salva in Riccy',
  getRiccy: 'Scarica Riccy',
  madeWith: 'Mandata con Riccy',
}

describe('pagina della ricetta', () => {
  it('il link del bottone porta la ricetta intera, accenti compresi', () => {
    const url = riccyIntentUrl(file, null, 'https://example.org/scarica')
    expect(url.startsWith('intent://import?d=')).toBe(true)
    expect(url).toContain('package=app.divergers.riccy')
    expect(url).toContain('S.browser_fallback_url=https%3A%2F%2Fexample.org%2Fscarica')
    const data = /d=([^#]+)/.exec(url)![1]
    expect(data).toMatch(/^[A-Za-z0-9_-]+$/)
    const parsed = parseShareFile(fromBase64Url(data))
    expect(parsed.ok && parsed.file.recipe.title).toBe('Crème brûlée <della nonna>')
  })

  it('base64 per link va e torna', () => {
    expect(fromBase64Url(toBase64Url('Più però così — 🍰'))).toBe('Più però così — 🍰')
  })

  it('la pagina si legge con l\'import dal web e non lascia passare HTML', () => {
    const html = buildSharePage(file, { labels, downloadUrl: 'https://example.org/scarica' })
    expect(html).toContain('Crème brûlée &lt;della nonna&gt;')
    expect(html).not.toContain('<della nonna>')
    const extracted = extractRecipe(html, 'https://example.org/ricetta')
    expect(extracted.quality).toBe('full')
    expect(extracted.ingredients).toEqual(['Per la crema:', '500 ml panna', '6 tuorli'])
    expect(extracted.steps).toEqual(['Scalda la panna.', 'Unisci i tuorli e inforna a 150°.'])
    expect(extracted.prepMinutes).toBe(20)
    const own = /<script type="application\/riccy\+json" id="riccy">([\s\S]*?)<\/script>/.exec(html)![1]
    const parsed = parseShareFile(own)
    expect(parsed.ok && parsed.file.recipe.steps).toHaveLength(2)
  })
})
