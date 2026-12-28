import { describe, expect, it } from 'vitest'
import { defaultCategories } from '../src/domain/types'
import { cleanText, decodePage, draftFromExtracted, extractRecipe, firstUrl, isoMinutes } from '../src/domain/webImport'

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
    expect(out.steps).toEqual(['Crema:\nSepara tuorli e albumi.', 'Monta i tuorli con lo zucchero.', 'Componi a strati.'])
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

  const steps = (recipeInstructions: unknown, name = 'Prova') => extractRecipe(page({ '@type': 'Recipe', name, recipeIngredient: ['a'], recipeInstructions }), 'https://example.com/x').steps

  it('un testo unico con tutta la ricetta si divide in passaggi', () => {
    const three = ['Impasta.', 'Inforna.', 'Servi.']
    expect(steps([{ '@type': 'HowToStep', text: '1. Impasta.\n2. Inforna.\n3. Servi.' }])).toEqual(three)
    expect(steps('<ol><li>Impasta.</li><li>Inforna.</li><li>Servi.</li></ol>')).toEqual(three)
    expect(steps('1. Impasta. 2. Inforna. 3. Servi.')).toEqual(three)
    expect(steps(['1. Impasta.', '2. Inforna.', '3. Servi.'])).toEqual(three)
    expect(steps({ '@type': 'ItemList', itemListElement: three.map((text) => ({ '@type': 'ListItem', item: { '@type': 'HowToStep', text } })) })).toEqual(three)
    expect(steps([{ '@type': 'HowToStep', text: '', name: 'Impasta.' }, { '@type': 'HowToStep', text: 'Inforna.' }, 'Servi.'])).toEqual(three)
  })

  it('non divide dove non deve', () => {
    expect(steps('1. Usa la teglia da 24 cm e aggiungi 2. cucchiai')).toEqual(['Usa la teglia da 24 cm e aggiungi 2. cucchiai'])
    expect(steps('Unisci 1. uovo. 2. uova')).toEqual(['Unisci 1. uovo. 2. uova'])
    expect(steps([{ '@type': 'HowToStep', text: 'Impasta.<br>Copri.' }, { '@type': 'HowToStep', text: 'Inforna.' }])).toEqual(['Impasta.\nCopri.', 'Inforna.'])
  })

  it("un a capo non valido dentro il JSON non unisce i passaggi", () => {
    const html = '<script type="application/ld+json">{\n"@type": "Recipe",\r\n\t"name": "Pane \\"buono\\"", "recipeIngredient": ["farina"], "recipeInstructions": "Impasta.\nLascia\tlievitare.\r\nInforna."\n}</script>'
    const out = extractRecipe(html, 'https://example.com/pane')
    expect(out.title).toBe('Pane "buono"')
    expect(out.steps).toEqual(['Impasta.', 'Lascia lievitare.', 'Inforna.'])
  })

  it('i titoli di sezioni e passaggi restano, quelli che non dicono niente no', () => {
    const step = (text: string, name?: string) => ({ '@type': 'HowToStep', text, ...(name ? { name } : {}) })
    const section = (name: string, ...itemListElement: unknown[]) => ({ '@type': 'HowToSection', name, itemListElement })
    expect(steps([section('Sugo:', step('Soffriggi.'), step('Cuoci.')), section('Pasta', step('Lessa.'))])).toEqual(['Sugo:\nSoffriggi.', 'Cuoci.', 'Pasta:\nLessa.'])
    expect(steps([section('Preparazione', step('Soffriggi.'), step('Cuoci.'))])).toEqual(['Soffriggi.', 'Cuoci.'])
    expect(steps([{ '@type': 'HowToSection', name: 'Sugo', text: 'Soffriggi.' }, section('Prova', step('Lessa.'))])).toEqual(['Sugo:\nSoffriggi.', 'Lessa.'])
    expect(steps([step('Unisci farina e acqua.', 'Impasto'), step('Cuoci per un’ora.', 'Passaggio 2'), step('Servi la torta tiepida.', 'Servi la torta…')])).toEqual(['Impasto:\nUnisci farina e acqua.', 'Cuoci per un’ora.', 'Servi la torta tiepida.'])
  })

  it('nessun passaggio sparisce se la sezione è vuota o il testo è più in dentro', () => {
    expect(steps([{ '@type': 'HowToSection', name: 'Sugo', text: 'Soffriggi.', itemListElement: [] }, 'Servi.'])).toEqual(['Sugo:\nSoffriggi.', 'Servi.'])
    expect(steps([{ '@type': 'HowToStep', name: 'Impasto', itemListElement: [{ '@type': 'HowToDirection', text: 'Unisci tutto.' }] }, 'Servi.'])).toEqual(['Impasto:\nUnisci tutto.', 'Servi.'])
  })

  it('non accorcia niente', () => {
    const long = 'parola '.repeat(2000).trim()
    const many = Array.from({ length: 250 }, (_, index) => `voce ${index}`)
    const out = extractRecipe(page({ '@type': 'Recipe', name: long, description: long, recipeIngredient: [long, ...many], recipeInstructions: [long, ...many], recipeYield: long }), 'https://example.com/x')
    expect([out.title, out.description, out.ingredients[0], out.steps[0], out.servings]).toEqual([long, long, long, long, long])
    expect([out.ingredients.length, out.steps.length]).toEqual([251, 251])
    expect(extractRecipe(`<meta name="description" content="${long}">`, 'https://example.com/x').description).toBe(long)
  })

  it('un ingrediente per riga', () => {
    const ingredients = (recipeIngredient: unknown) => extractRecipe(page({ '@type': 'Recipe', name: 'X', recipeIngredient }), 'https://example.com/x').ingredients
    expect(ingredients(['<div>200 g</div><div>farina</div>', '3\nuova'])).toEqual(['200 g farina', '3 uova'])
    expect(ingredients('200 g farina\n3 uova')).toEqual(['200 g farina', '3 uova'])
  })

  it("il titolo con l'apostrofo resta intero, in qualunque ordine siano gli attributi", () => {
    const title = (meta: string) => extractRecipe(meta, 'https://example.com/x').title
    expect(title(`<meta property="og:title" content="Torta dell'Abate">`)).toBe("Torta dell'Abate")
    expect(title(`<meta content='Torta "della nonna"' data-x="a>b" property='og:title' />`)).toBe('Torta "della nonna"')
    expect(title(`<meta name="twitter:title" content="Seconda"><meta property="og:title" content="Torta > crostata">`)).toBe('Torta > crostata')
    expect(title(`<meta name="description" content="teglia da 24" di diametro"><meta property="og:title" content="Crostata">`)).toBe('Crostata')
  })

  it('simboli e lettere accentate scritti in codice', () => {
    expect(cleanText('M&uuml;sli, cr&ecirc;pe, &Uuml;ber, l&#146;uovo &#150; &frac34;')).toBe('Müsli, crêpe, Über, l’uovo – ¾')
    expect(cleanText('&lt;p&gt;Mescola&lt;/p&gt;')).toBe('Mescola')
    expect(cleanText('forno <180 °C e >160 °C')).toBe('forno <180 °C e >160 °C')
    expect(cleanText('a<!-- nota > x -->b &pippo;')).toBe('a b &pippo;')
  })

  it('legge i tempi scritti in altri modi, e lascia vuoti quelli che non capisce', () => {
    const times: [string, number | null][] = [
      ['PT1H30', 90], ['P0Y0M0DT0H35M0.000S', 35], ['P0Y0M0W0DT1H', 60], ['PT0,5H', 30], ['30 min', 30], ['45 minuti', 45], ['1 ora', 60],
      ['1 ora e 30 minuti', 90], ['1h30', 90], ['1h 5m', 65], ['2 hours 15 minutes', 135], ['1:30', 90], ['20', 20],
      ['PT1800S', 30], ['PT3600S', 60], ['PT90S', 2], ['PT1H30S', 61],
      ['30-40 min', null], ['P1Y', null], ['PT', null], ['PT30', null], ['', null], ['una notte', null], ['3 cucchiai', null],
    ]
    expect(times.map(([text]) => [text, isoMinutes(text)])).toEqual(times)
  })

  it('gli accenti dei siti vecchi restano giusti', () => {
    const latin = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0))
    const utf8 = new TextEncoder().encode('Tiramisù è così')
    expect(decodePage(utf8, 'text/html')).toBe('Tiramisù è così')
    // Il sito dichiara la codifica sbagliata, ma i byte sono UTF-8: vincono i byte.
    expect(decodePage(utf8, 'text/html; charset=iso-8859-1')).toBe('Tiramisù è così')
    expect(decodePage(latin('un uovo è cotto'), 'text/html; charset=ISO-8859-1')).toBe('un uovo è cotto')
    expect(decodePage(latin('<meta charset="windows-1252"><p>più</p>'), 'text/html')).toContain('più')
    expect(decodePage(latin('perché'), 'text/html; charset=boh')).toBe('perché')
    expect(decodePage(Uint8Array.from([0xef, 0xf0]), 'text/html; charset=windows-1251')).toBe('пр')
  })

  it('una pagina enorme e rotta non blocca l\'app', () => {
    const recipe = '<script type="application/ld+json">{"@type":"Recipe","name":"'
    const broken = ['<meta content="a ', '<meta a=', `${recipe}a\\"\n`, '<!--', '<title>', '<script type="application/ld+json">'].map((piece) => piece.repeat(1_000_000 / piece.length))
    const start = performance.now()
    for (const html of [...broken, `${recipe}${'<a '.repeat(300_000)}"}</script>`]) extractRecipe(html, 'https://example.com/x')
    // Con le vecchie espressioni ci volevano minuti: il margine è largo apposta.
    expect(performance.now() - start).toBeLessThan(4000)
  })

  it('trova il link in un testo condiviso da Chrome', () => {
    expect(firstUrl('Torta paradiso https://www.giallozafferano.it/ricetta.html')).toBe('https://www.giallozafferano.it/ricetta.html')
    expect(firstUrl('niente link')).toBeNull()
  })
})
