import { describe, expect, it } from 'vitest'
import { blankRecipe } from '../src/domain/recipes'
import { isPantryLine, shoppingChoices, shoppingGroups, splitShopping } from '../src/domain/shopping'
import { MemoryPlatform } from '../src/platform/memory'
import { MemoryStore } from '../src/storage/db'
import { Store } from '../src/state/store'

const now = '2026-12-02T10:00:00.000Z'

async function newStore(platform = new MemoryPlatform()) {
  const store = new Store(platform, new MemoryStore(), new MemoryStore())
  await store.load()
  return store
}

describe('spesa', () => {
  it('dalla ricetta: niente titoli di gruppo, «q.b.» non scelto, quello già in lista non scelto', () => {
    const recipe = { ...blankRecipe(now), title: 'Crema', ingredients: ['Per la crema:', '500 ml latte', '4 tuorli', 'Sale q.b.', 'Vaniglia a piacere'] }
    const list = [{ id: 'x', archive: 'me', text: '4 tuorli', recipeId: null, recipeTitle: '', checked: false, order: 1, updatedAt: now, deletedAt: null }]
    expect(shoppingChoices(recipe, list)).toEqual([
      { line: '500 ml latte', chosen: true, already: false, other: false },
      { line: '4 tuorli', chosen: false, already: true, other: false },
      { line: 'Sale q.b.', chosen: false, already: false, other: false },
      { line: 'Vaniglia a piacere', chosen: false, already: false, other: false },
    ])
  })

  it('le uova di un\'altra ricetta non bastano per questa: scelte, e lo si dice', async () => {
    const store = await newStore()
    const torta = { ...blankRecipe(now), title: 'Torta', ingredients: ['3 uova'] }
    const flan = { ...blankRecipe(now), title: 'Flan', ingredients: ['3 uova'] }
    await store.saveRecipe(torta)
    await store.addToShopping(['3 uova'], torta.id)
    const list = store.get().snapshot.shopping
    expect(shoppingChoices(flan, list)).toEqual([{ line: '3 uova', chosen: true, already: false, other: true }])
    expect(shoppingChoices(torta, list)).toEqual([{ line: '3 uova', chosen: false, already: true, other: false }])
  })

  it('la virgola di un numero non divide la voce', () => {
    expect(splitShopping('1,5 l latte, pane,burro\n2 mele')).toEqual(['1,5 l latte', 'pane', 'burro', '2 mele'])
    expect(splitShopping('latte 2, 3 uova')).toEqual(['latte 2', '3 uova'])
    expect(splitShopping('0,5,1,5 kg')).toEqual(['0,5,1,5 kg'])
    expect(splitShopping(' , ')).toEqual([])
  })

  it('riconosce gli ingredienti da dispensa senza confondere le parole normali', () => {
    expect(isPantryLine('Pepe nero q.b.')).toBe(true)
    expect(isPantryLine('un pizzico di sale')).toBe(true)
    expect(isPantryLine('200 g qbano')).toBe(false)
    expect(isPantryLine('3 uova')).toBe(false)
  })

  it('divide per ricetta, le spuntate in fondo, le voci a mano in «Altro» per ultime', async () => {
    const store = await newStore()
    await store.saveRecipe({ ...blankRecipe(now), title: 'Torta', ingredients: ['farina', 'uova', 'mele'] })
    const recipeId = store.get().snapshot.recipes[0].id
    await store.addToShopping(['detersivo'], null)
    await store.addToShopping(['farina', 'uova', 'mele'], recipeId)
    const farina = store.get().snapshot.shopping.find((item) => item.text === 'farina')!
    await store.toggleShopping(farina.id)
    const groups = shoppingGroups(store.get().snapshot.shopping, (id) => store.recipe(id)?.title ?? null)
    expect(groups.map((group) => group.title)).toEqual(['Torta', ''])
    expect(groups[0].items.map((item) => item.text)).toEqual(['uova', 'mele', 'farina'])
    expect(groups[0].open).toBe(2)
  })
})
