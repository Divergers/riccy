import { describe, expect, it } from 'vitest'
import { blankRecipe, filterRecipes, parseMinutes, parseTags } from '../src/domain/recipes'
import { parseShareFile, readSharedText, shareCaption, shareFileName } from '../src/domain/share'
import { defaultCategories } from '../src/domain/types'
import { MemoryPlatform } from '../src/platform/memory'
import { MemoryStore } from '../src/storage/db'
import { Store } from '../src/state/store'

const labels = {
  openWith: 'Apri il file con Chrome per leggere la ricetta.',
  getRiccy: 'Scarica Riccy',
  page: {
    lang: 'it',
    ingredients: 'Ingredienti',
    steps: 'Preparazione',
    servings: 'Porzioni',
    prep: 'Preparazione',
    cook: 'Cottura',
    saveInRiccy: 'Apri in Riccy',
    getRiccy: 'Non hai Riccy? Scaricala',
    madeWith: 'Ricetta mandata con Riccy',
  },
}

async function newStore(platform = new MemoryPlatform()) {
  const store = new Store(platform, new MemoryStore(), new MemoryStore())
  await store.load()
  return { store, platform }
}

describe('ricetta mandata', () => {
  it('va e torna: chi la riceve la salva come ricetta nuova, con foto e categoria per nome', async () => {
    const sender = await newStore()
    const photo = await sender.store.addPhoto('Rk9UTw==')
    await sender.store.saveRecipe({
      ...blankRecipe('2026-12-01T10:00:00.000Z', 'cat-dolci'),
      title: 'Torta di mele',
      ingredients: ['Per l\'impasto:', '200 g farina', '3 mele'],
      steps: ['Sbatti le uova', 'Inforna a 180°'],
      prepMinutes: 20,
      cookMinutes: 40,
      favorite: true,
      photo,
    })
    const id = sender.store.get().snapshot.recipes[0].id
    await sender.store.shareRecipe(id, labels, async () => 'UElDQ09MQQ==')
    const sent = sender.platform.shared[0]
    expect(sent.fileName).toBe('Torta di mele.html')
    expect(sent.mime).toBe('text/html')
    expect(sent.contents).toContain('<h1>Torta di mele</h1>')
    expect(sent.contents).toContain('intent://import?d=')
    expect(sent.caption.startsWith('*Torta di mele*')).toBe(true)
    expect(sent.caption).toContain(labels.openWith)
    expect(sent.caption).toContain('Scarica Riccy: https://')

    const receiver = await newStore()
    const parsed = receiver.store.readShare(sent.contents)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const newId = await receiver.store.saveShared(parsed.file)
    const saved = receiver.store.recipe(newId)!
    expect(newId).not.toBe(id)
    expect(saved.title).toBe('Torta di mele')
    expect(saved.favorite).toBe(false)
    expect(saved.categoryId).toBe('cat-dolci')
    expect(await receiver.store.loadPhoto(saved.photo!)).toBe('Rk9UTw==')
  })

  it('una categoria che chi riceve non ha viene creata', async () => {
    const { store } = await newStore()
    const parsed = parseShareFile(JSON.stringify({ format: 'riccy-recipe', version: 1, recipe: { title: 'Kimchi', category: 'Fermentati' }, photo: null }))
    if (!parsed.ok) throw new Error('non letto')
    const id = await store.saveShared(parsed.file)
    const category = store.get().snapshot.categories.find((item) => item.id === store.recipe(id)!.categoryId)
    expect(category?.name).toBe('Fermentati')
  })

  it('rifiuta file che non sono ricette o di versioni più nuove', () => {
    expect(parseShareFile('ciao').ok).toBe(false)
    expect(parseShareFile(JSON.stringify({ format: 'altro' })).ok).toBe(false)
    expect(parseShareFile(JSON.stringify({ format: 'riccy-recipe', version: 2, recipe: { title: 'x' } })).ok).toBe(false)
    expect(parseShareFile(JSON.stringify({ format: 'riccy-recipe', version: 1, recipe: {} })).ok).toBe(false)
  })

  it('non accetta link pericolosi come fonte', () => {
    const parsed = parseShareFile(JSON.stringify({ format: 'riccy-recipe', version: 1, recipe: { title: 'x', sourceUrl: 'javascript:alert(1)' } }))
    expect(parsed.ok && parsed.file.recipe.sourceUrl).toBe('')
  })

  it('la didascalia è corta anche per le ricette lunghe: la ricetta intera sta nella pagina', () => {
    const recipe = { ...blankRecipe('2026-12-01T10:00:00.000Z'), title: 'Lunga', ingredients: ['farina'], steps: Array.from({ length: 30 }, (_, i) => `Passaggio molto lungo numero ${i} con tante parole`) }
    const caption = shareCaption(recipe, labels, 'https://example.org/scarica')
    expect(caption).toBe('*Lunga*\nApri il file con Chrome per leggere la ricetta.\n\nScarica Riccy: https://example.org/scarica')
  })

  it('legge anche i vecchi .ricetta e una pagina di ricetta qualunque', () => {
    const old = readSharedText(JSON.stringify({ format: 'riccy-recipe', version: 1, recipe: { title: 'Vecchia' }, photo: null }))
    expect(old.ok && old.file.recipe.title).toBe('Vecchia')
    const other = readSharedText('<html><script type="application/ld+json">{"@type":"Recipe","name":"Altrui","recipeIngredient":["sale"]}</script></html>')
    expect(other.ok && other.file.recipe.ingredients).toEqual(['sale'])
    expect(readSharedText('<html><body>niente</body></html>').ok).toBe(false)
    expect(readSharedText('testo qualunque').ok).toBe(false)
  })

  it('il nome del file non ha caratteri vietati', () => {
    expect(shareFileName('Pasta: aglio/olio?')).toBe('Pasta aglio olio.html')
    expect(shareFileName('   ')).toBe('Ricetta.html')
  })
})

describe('ricerca e campi', () => {
  it('cerca senza accenti in titolo, ingredienti ed etichette', () => {
    const now = '2026-12-01T10:00:00.000Z'
    const recipes = [
      { ...blankRecipe(now), title: 'Crème brûlée', tags: ['francese'] },
      { ...blankRecipe(now), title: 'Pasta e ceci', ingredients: ['rosmarino'] },
    ]
    const find = (query: string) => filterRecipes(recipes, defaultCategories(), { query, favorites: false, categoryId: null }, 'recent').map((r) => r.title)
    expect(find('creme')).toEqual(['Crème brûlée'])
    expect(find('ROSMARINO')).toEqual(['Pasta e ceci'])
    expect(find('francese')).toEqual(['Crème brûlée'])
  })

  it('legge i minuti scritti in modi diversi', () => {
    expect(parseMinutes('45')).toBe(45)
    expect(parseMinutes('1:30')).toBe(90)
    expect(parseMinutes('1h30')).toBe(90)
    expect(parseMinutes('2 ore')).toBe(120)
    expect(parseMinutes('20 min')).toBe(20)
    expect(parseMinutes('')).toBeNull()
  })

  it('etichette senza doppioni', () => {
    expect(parseTags('veloce, #Veloce, vegano , ')).toEqual(['veloce', 'vegano'])
  })
})
