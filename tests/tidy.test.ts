import { describe, expect, it } from 'vitest'
import { blankRecipe } from '../src/domain/recipes'
import { DAY } from '../src/domain/trash'
import { defaultCategories, type Recipe } from '../src/domain/types'
import { MemoryPlatform } from '../src/platform/memory'
import { MemoryStore } from '../src/storage/db'
import { Store } from '../src/state/store'

/* Qui si cancella davvero: ogni regola ha la prova che cancella quando deve, e soprattutto che non lo fa prima. */

const START = Date.parse('2026-12-01T10:00:00.000Z')

class Disk extends MemoryStore {
  full = false
  async set(key: string, value: string) {
    if (this.full) throw new Error('pieno')
    await super.set(key, value)
  }
  async setAll(entries: [string, string][]) {
    if (this.full) throw new Error('pieno')
    await super.setAll(entries)
  }
}

/** Un telefono con il suo archivio: `day(n)` lo riaccende n giorni dopo l'inizio. */
function phone() {
  const kv = new Disk()
  const photos = new MemoryStore()
  const thumbs = new MemoryStore()
  const platform = new MemoryPlatform()
  let time = START
  const day = async (n: number) => {
    time = START + n * DAY
    const store = new Store(platform, kv, photos, () => new Date(time), thumbs)
    await store.start()
    return store
  }
  /** Lo apre ogni tanto, come si fa davvero, fino al giorno `to`. */
  const until = async (from: number, to: number) => {
    for (let n = from; n < to; n += 3) await day(n)
    return day(to)
  }
  return { kv, photos, thumbs, platform, day, until }
}

const recipe = (title: string, more: Partial<Recipe> = {}): Recipe => ({ ...blankRecipe(new Date(START).toISOString()), title, ...more })
const titles = (store: Store) => store.get().snapshot.recipes.map((item) => item.title).sort()
const backup = (recipes: Recipe[]) => ({ format: 'riccy-copy' as const, version: 1 as const, exportedAt: '', photos: {}, snapshot: { recipes, categories: defaultCategories(), shopping: [], purged: {} } })

describe('cestino', () => {
  it('se la data va avanti per sbaglio, anche meno di 30 giorni, non si cancella niente', async () => {
    const { day, until } = phone()
    const store = await day(0)
    const torta = recipe('Torta')
    await store.saveRecipe(torta)
    await store.trashRecipe(torta.id)
    await day(2)
    expect(titles(await day(31))).toEqual(['Torta'])
    // Riaperta nello stesso giorno sbagliato, e poi con la data giusta.
    expect(titles(await day(31.5))).toEqual(['Torta'])
    expect(titles(await until(3, 33))).toEqual(['Torta'])
    expect(titles(await until(34, 35))).toEqual([])
  })

  it('dopo 30 giorni la ricetta e le sue versioni si cancellano, non prima', async () => {
    const { day, until } = phone()
    const store = await day(0)
    const torta = recipe('Torta')
    await store.saveRecipe(torta)
    await store.saveRecipe({ ...torta, title: 'Torta di mele' })
    await store.saveRecipe(recipe('Riso'))
    await store.trashRecipe(torta.id)
    const before = await until(1, 30)
    expect([titles(before), before.get().history[torta.id].length]).toEqual([['Riso', 'Torta di mele'], 1])
    expect(titles(await day(31))).toEqual(['Riso', 'Torta di mele'])
    const after = await day(32)
    expect([titles(after), after.get().history]).toEqual([['Riso'], {}])
    expect([titles(await day(33)), after.get().saveErrors]).toEqual([['Riso'], 0])
  })

  it('ripristinata proprio mentre la pulizia lavora, resta', async () => {
    const { kv, photos, platform, day, until } = phone()
    const store = await day(0)
    const torta = recipe('Torta')
    await store.saveRecipe(torta)
    await store.trashRecipe(torta.id)
    await until(1, 31)
    const late = new Store(platform, kv, photos, () => new Date(START + 32 * DAY))
    await late.load()
    const set = kv.set.bind(kv)
    kv.set = async (key, value) => {
      if (key === 'tidy') await late.restoreRecipe(torta.id)
      await set(key, value)
    }
    await late.tidy()
    expect([titles(late), late.recipe(torta.id)?.deletedAt]).toEqual([['Torta'], null])
  })

  it('chi aggiorna con ricette nel cestino da mesi ha comunque 30 giorni', async () => {
    const { kv, day, until } = phone()
    const old = '2026-08-01T10:00:00.000Z'
    await kv.set('doc', JSON.stringify({ recipes: [recipe('Vecchia', { createdAt: old, updatedAt: old, deletedAt: old })], categories: defaultCategories(), shopping: [] }))
    const first = await day(0)
    expect([titles(first), first.get().trashSince]).toEqual([['Vecchia'], new Date(START).toISOString()])
    expect(titles(await until(1, 30))).toEqual(['Vecchia'])
    expect(titles(await until(31, 32))).toEqual([])
  })

  it('con la data del telefono sbagliata o dopo una lunga assenza, i 30 giorni ripartono', async () => {
    const { day, until } = phone()
    const store = await day(0)
    const torta = recipe('Torta')
    await store.saveRecipe(torta)
    await store.trashRecipe(torta.id)
    expect(titles(await day(5000))).toEqual(['Torta'])
    expect(titles(await until(5001, 5030))).toEqual(['Torta'])
    expect(titles(await day(1))).toEqual(['Torta'])
    expect(titles(await until(2, 31))).toEqual(['Torta'])
    expect(titles(await until(32, 33))).toEqual([])
  })

  it('se non si riesce a scrivere non si perde niente, e non si disturba', async () => {
    const { kv, day, until } = phone()
    const store = await day(0)
    const torta = recipe('Torta')
    await store.saveRecipe(torta)
    await store.trashRecipe(torta.id)
    await until(1, 31)
    kv.full = true
    const failed = await day(32)
    expect([titles(failed), failed.get().ready, failed.get().loadFailed, failed.get().saveErrors]).toEqual([['Torta'], true, false, 0])
    kv.full = false
    expect(titles(await day(33))).toEqual([])
  })

  it('una ricetta con una bozza aperta aspetta, e modificata nel cestino ha altri 30 giorni', async () => {
    const { day, until } = phone()
    const store = await day(0)
    const torta = recipe('Torta')
    await store.saveRecipe(torta)
    const { toDraft } = await import('../src/domain/draft')
    await store.keepDraft({ id: torta.id, base: torta, draft: toDraft(torta) })
    await store.trashRecipe(torta.id)
    const later = await until(1, 40)
    expect(titles(later)).toEqual(['Torta'])
    await later.saveRecipe({ ...later.recipe(torta.id)!, title: 'Torta riscritta' })
    await later.dropDraft()
    expect(titles(await until(41, 70))).toEqual(['Torta riscritta'])
    expect(titles(await until(71, 72))).toEqual([])
  })

  it('eliminata a mano: non torna con «Aggiungi», torna con «Sostituisci»', async () => {
    const { day } = phone()
    const store = await day(0)
    const torta = recipe('Torta')
    const riso = recipe('Riso')
    await store.saveRecipe(torta)
    await store.saveRecipe(riso)
    // Solo dal cestino: una ricetta che c'è non si cancella per sbaglio.
    await store.deleteForever([torta.id])
    expect(titles(store)).toEqual(['Riso', 'Torta'])
    await store.trashRecipe(torta.id)
    await store.deleteForever([torta.id])
    const again = await day(1)
    expect(await again.recoverBackup(backup([torta, riso]))).toEqual({ added: 0, updated: 0, inTrash: 0, gone: 1 })
    expect(titles(again)).toEqual(['Riso'])
    await again.restoreBackup(backup([torta, riso]))
    expect([titles(again), again.get().snapshot.purged]).toEqual([['Riso', 'Torta'], {}])
    expect(titles(await day(2))).toEqual(['Riso', 'Torta'])
  })

  it('il cestino di un backup torna con i giorni interi, tranne quelle già eliminate per sempre', async () => {
    const { day, until } = phone()
    await day(0)
    const store = await until(1, 40)
    const old = '2026-10-01T10:00:00.000Z'
    const gone = recipe('Eliminata')
    await store.saveRecipe(gone)
    await store.trashRecipe(gone.id)
    await store.deleteForever([gone.id])
    await store.restoreBackup(backup([recipe('Riso'), recipe('Nel cestino', { deletedAt: old }), { ...gone, deletedAt: old }]))
    expect(titles(await until(41, 70))).toEqual(['Nel cestino', 'Riso'])
    expect(titles(await until(71, 72))).toEqual(['Riso'])
  })

  it('un telefono nuovo sa quali ricette erano state eliminate', async () => {
    const old = phone()
    const from = await old.day(0)
    const torta = recipe('Torta')
    await from.pickFolder()
    await from.saveRecipe(recipe('Riso'))
    await from.saveRecipe(torta)
    await from.trashRecipe(torta.id)
    await from.deleteForever([torta.id])
    await from.copyNow()
    const file = [...old.platform.files.keys()].find((key) => key.startsWith('backup/'))!
    const store = await phone().day(0)
    const read = await store.readBackup({ text: old.platform.files.get(file)! })
    if (!read.ok) throw new Error(read.message)
    await store.restoreBackup(read.file)
    expect(titles(store)).toEqual(['Riso'])
    expect(await store.recoverBackup(backup([torta]))).toMatchObject({ added: 0, gone: 1 })
  })

  it('con il cestino svuotato il telefono non passa per nuovo: spesa e impostazioni restano le sue', async () => {
    const store = await phone().day(0)
    const torta = recipe('Torta')
    await store.saveRecipe(torta)
    await store.trashRecipe(torta.id)
    await store.deleteForever([torta.id])
    await store.restoreBackup({ ...backup([recipe('Riso')]), settings: { userName: 'Altra' } })
    expect([titles(store), store.get().settings.userName]).toEqual([['Riso'], ''])
  })

  it('se le ricette non si aprono la pulizia non parte', async () => {
    const { kv, photos, day, until } = phone()
    await photos.set('a.jpg', 'Zm90bw==')
    await day(0)
    const get = kv.get.bind(kv)
    kv.get = async (key) => {
      if (key === 'doc') throw new Error('non si apre')
      return get(key)
    }
    const failed = await until(1, 25)
    expect([failed.get().loadFailed, failed.get().ready, photos.values.has('a.jpg')]).toEqual([true, false, true])
  })
})

describe('foto e spesa', () => {
  it('si cancellano solo le foto che non servono a niente, dopo 7 giorni', async () => {
    const { photos, thumbs, day, until } = phone()
    const store = await day(0)
    const names: Record<string, string> = {}
    for (const key of ['ricetta', 'copia', 'cestino', 'versione', 'bozza', 'inutile']) names[key] = await store.addPhoto('Zm90bw==')
    await store.saveRecipe(recipe('A', { photo: names.ricetta }))
    const torta = recipe('B', { photo: names.versione })
    await store.saveRecipe(torta)
    await store.saveRecipe({ ...torta, photo: null })
    const via = recipe('C', { photo: names.cestino })
    await store.saveRecipe(via)
    await store.trashRecipe(via.id)
    // Una copia usa la stessa foto: eliminare l'originale non deve toglierla.
    const first = recipe('D', { photo: names.copia })
    await store.saveRecipe(first)
    await store.duplicateRecipe(first.id, 'copia')
    await store.trashRecipe(first.id)
    await store.deleteForever([first.id])
    const { toDraft } = await import('../src/domain/draft')
    const draft = recipe('E')
    await store.keepDraft({ id: null, base: draft, draft: { ...toDraft(draft), photo: names.bozza } })
    await store.loadThumb(names.inutile, 320, async () => 'mini')
    await day(1)
    await day(7)
    expect(photos.values.size).toBe(6)
    await day(8)
    expect([...photos.values.keys()].sort()).toEqual(Object.values(names).filter((name) => name !== names.inutile).sort())
    expect(thumbs.values.size).toBe(0)
    expect((await until(9, 20)).get().saveErrors).toBe(0)
    expect(photos.values.size).toBe(5)
  })

  it('con dati rovinati, versioni o bozza illeggibili non se ne cancella nessuna', async () => {
    for (const [key, value] of [['doc', '{rotto'], ['history', '{rotto'], ['draft', '{rotto']]) {
      const { kv, photos, day, until } = phone()
      await photos.set('a.jpg', 'Zm90bw==')
      await kv.set(key, value)
      await day(0)
      await until(1, 25)
      expect([key, photos.values.has('a.jpg')]).toEqual([key, true])
    }
  })

  it('dopo un guasto le foto di allora restano, quelle inutili arrivate dopo si puliscono', async () => {
    const { kv, photos, day, until } = phone()
    await photos.set('prima.jpg', 'Zm90bw==')
    await kv.set('doc', '{rotto')
    const store = await day(0)
    await store.saveRecipe(recipe('Riso'))
    const dopo = await store.addPhoto('Zm90bw==')
    await until(1, 20)
    expect([photos.values.has('prima.jpg'), photos.values.has(dopo)]).toEqual([true, false])
  })

  it('la foto tolta dal telefono si toglie anche dalla cartella, quando nessun backup la usa più', async () => {
    const { photos, platform, day, until } = phone()
    const store = await day(0)
    await store.pickFolder()
    const photo = await store.addPhoto('Zm90bw==')
    const torta = recipe('Torta', { photo })
    await store.saveRecipe(torta)
    await store.saveRecipe(recipe('Riso'))
    await store.copyNow()
    await store.trashRecipe(torta.id)
    await store.deleteForever([torta.id])
    await store.copyNow()
    await until(1, 9)
    expect([photos.values.has(photo), platform.files.has(`photos/${photo}`)]).toEqual([false, true])
    // Una modifica al giorno: i backup vecchi escono dagli ultimi tre, poi passano i 7 giorni.
    for (let n = 10; n < 25; n += 1) {
      const now = await day(n)
      await now.saveRecipe(recipe(`Nuova ${n}`))
      await now.copyNow()
    }
    expect(platform.files.has(`photos/${photo}`)).toBe(false)
  })

  it('spesa: via le voci tolte da 7 giorni, restano quelle da prendere e quelle spuntate', async () => {
    const { day } = phone()
    const store = await day(0)
    await store.addToShopping(['pane', 'latte', 'uova'], null)
    const [pane, latte] = store.get().snapshot.shopping
    await store.toggleShopping(pane.id)
    await store.clearCheckedShopping()
    await store.toggleShopping(latte.id)
    const texts = (now: Store) => now.get().snapshot.shopping.map((item) => item.text)
    expect(texts(await day(6))).toEqual(['pane', 'latte', 'uova'])
    expect(texts(await day(7))).toEqual(['latte', 'uova'])
  })
})
