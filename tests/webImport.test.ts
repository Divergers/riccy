import { describe, expect, it } from 'vitest'
import { defaultCategories } from '../src/domain/types'
import { cleanText, draftFromExtracted, extractRecipe, firstUrl, isoMinutes } from '../src/domain/webImport'

const page = (jsonLd: unknown, extra = '') => `<!doctype html><html><head><title>Sito</title>
<meta property="og:image" content="https://cdn.example.com/og.jpg">
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>${extra}</head><body>...</body></html>`

describe('estrazione dal web', () => {
  it('legge una Recipe dentro @graph, con sezioni di passaggi e durate ISO', () => {
    const html = page({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebSite', name: 'Ricette' },
        {
          '@type': ['Recipe'],
          name: 'Tiramis&ugrave; classico',
          description: '<p>Il dolce <b>più</b> amato</p>',
          recipeIngredient: ['500 g mascarpone', '4 uova', '&frac12; tazza di caffè'],
          recipeInstructions: [
            { '@type': 'HowToSection', name: 'Crema', itemListElement: [{ '@type': 'HowToStep', text: 'Separa tuorli e albumi.' }, { '@type': 'HowToStep', text: 'Monta i tuorli con lo zucchero.' }] },
            { '@type': 'HowToStep', text: 'Componi a strati.' },
          ],
          prepTime: 'PT40M',
          cookTime: 'PT0M',
          recipeYield: ['8', '8 persone'],
          recipeCategory: 'Dolci',
          keywords: 'tiramisù, dolce al cucchiaio',
          image: { '@type': 'ImageObject', url: '/img/tiramisu.jpg' },
        },
      ],
    })
    const out = extractRecipe(html, 'https://www.example.com/tiramisu')
    expect(out.quality).toBe('full')
    expect(out.title).toBe('Tiramisù classico')
    expect(out.description).toBe('Il dolce più amato')
    expect(out.ingredients).toEqual(['500 g mascarpone', '4 uova', '½ tazza di caffè'])
    expect(out.steps).toEqual(['Separa tuorli e albumi.', 'Monta i tuorli con lo zucchero.', 'Componi a strati.'])
    expect(out.prepMinutes).toBe(40)
    expect(out.cookMinutes).toBeNull()
    expect(out.servings).toBe('8 persone')
    expect(out.imageUrl).toBe('https://www.example.com/img/tiramisu.jpg')
    expect(out.tags).toEqual(['tiramisù', 'dolce al cucchiaio'])
    const draft = draftFromExtracted(out, defaultCategories(), null, '2026-12-01T10:00:00.000Z')
    expect(draft.categoryId).toBe('cat-dolci')
    expect(draft.sourceUrl).toBe('https://www.example.com/tiramisu')
  })

  it('passaggi in un unico testo e solo il tempo totale', () => {
    const html = page({ '@type': 'Recipe', name: 'Pane', recipeIngredient: ['farina'], recipeInstructions: '1. Impasta.\n2. Lascia lievitare.\n3. Inforna.', totalTime: 'PT3H', recipeYield: 2, recipeCategory: 'Primi piatti' })
    const out = extractRecipe(html, 'https://example.com/pane')
    expect(out.steps).toEqual(['Impasta.', 'Lascia lievitare.', 'Inforna.'])
    expect(out.prepMinutes).toBe(180)
    expect(out.servings).toBe('2')
    expect(out.imageUrl).toBe('https://cdn.example.com/og.jpg')
    expect(draftFromExtracted(out, defaultCategories(), null, '2026-12-01T10:00:00.000Z').categoryId).toBe('cat-primi')
  })

  it('senza dati strutturati prende titolo, foto e descrizione', () => {
    const html = `<html><head><meta property="og:title" content="Pasta &amp; fagioli"><meta name="description" content="Buonissima"><meta property="og:image" content="https://x.it/a.jpg"></head></html>`
    const out = extractRecipe(html, 'https://x.it/pasta')
    expect(out.quality).toBe('basic')
    expect(out.title).toBe('Pasta & fagioli')
    expect(out.description).toBe('Buonissima')
    expect(out.ingredients).toEqual([])
    expect(out.imageUrl).toBe('https://x.it/a.jpg')
  })

  it('ignora i blocchi JSON-LD rotti e non accetta immagini con schemi strani', () => {
    const html = `<script type="application/ld+json">{ rotto</script>` + page({ '@type': 'Recipe', name: 'X', recipeIngredient: ['a'], image: 'javascript:alert(1)' }).replace(/<meta[^>]+>/, '')
    const out = extractRecipe(html, 'https://example.com/x')
    expect(out.title).toBe('X')
    expect(out.imageUrl).toBeNull()
  })

  it('scarta le etichette generiche, il titolo e gli ingredienti', () => {
    const html = page({ '@type': 'Recipe', name: 'Pasteis de nata', recipeIngredient: ['Farina 00 64 g', 'Acqua 250 g'], keywords: 'ricette, ricetta, cucina, Pasteis de nata, Farina 00, Acqua, portoghese' })
    expect(extractRecipe(html, 'https://example.com/p').tags).toEqual(['portoghese'])
  })

  it('pulisce i testi e legge le durate', () => {
    expect(cleanText('<script>x</script>Ciao&nbsp;<i>mondo</i>')).toBe('x Ciao mondo')
    expect(isoMinutes('PT1H30M')).toBe(90)
    expect(isoMinutes('P0DT0H45M')).toBe(45)
    expect(isoMinutes('PT20M30S')).toBe(21)
    expect(isoMinutes('boh')).toBeNull()
  })

  it('trova il link in un testo condiviso da Chrome', () => {
    expect(firstUrl('Torta paradiso https://www.giallozafferano.it/ricetta.html')).toBe('https://www.giallozafferano.it/ricetta.html')
    expect(firstUrl('niente link')).toBeNull()
  })
})
