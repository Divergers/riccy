import { describe, expect, it } from 'vitest'
import { copyText } from '../src/domain/backupZip'
import { blankRecipe } from '../src/domain/recipes'
import { defaultCategories, type Recipe } from '../src/domain/types'
import { MemoryPlatform } from '../src/platform/memory'
import { MemoryStore } from '../src/storage/db'
import { Store } from '../src/state/store'

/* I difetti trovati nella revisione del 22/12/2026: ognuno qui ha la sua prova. */

const NOW = '2026-12-01T10:00:00.000Z'
const PHOTO = 'Zm90bw=='

/** Un archivio che si può «riempire»: finché `full` è vero, ogni scrittura fallisce e non scrive niente. */
class Disk extends MemoryStore {
  full = false
  private check() {
    if (this.full) throw new Error('pieno')
  }
  async set(key: string, value: string) {
    this.check()
    await super.set(key, value)
  }
  async setAll(entries: [string, string][]) {
    this.check()
    await super.setAll(entries)
  }
}

/** Una piattaforma che tiene l'ultimo backup esportato e può rifiutare certi file della cartella. */
class Phone extends MemoryPlatform {
  exported = ''
  refuse: (path: string) => boolean = () => false
  writes: string[] = []
  async writeText(path: string, contents: string) {
    this.writes.push(path)
    await super.writeText(path, contents)
  }
  async writeBinary(path: string, data: string) {
    if (this.refuse(path)) throw new Error('rifiutato')
    await super.writeBinary(path, data)
  }
  async saveFile(_name?: string, contents = '') {
    this.exported = contents
    return true
  }
  read() {
    return copyText(Uint8Array.from(atob(this.exported), (char) => char.charCodeAt(0)))
  }
}

async function open(kv = new Disk(), photos = new Disk(), platform = new Phone(), clock?: () => Date) {
  const store = new Store(platform, kv, photos, clock)
  await store.load()
  return { store, kv, photos, platform }
}

const recipe = (title: string, more: Partial<Recipe> = {}): Recipe => ({ ...blankRecipe(NOW), title, ...more })
const titles = (store: Store) => store.get().snapshot.recipes.map((item) => item.title)
const backups = (platform: MemoryPlatform) => [...platform.files.keys()].filter((key) => key.startsWith('backup/'))

describe('salvataggio non riuscito', () => {
  it('non sembra salvato, nemmeno al secondo tentativo, e poi riesce', async () => {
    const { store, kv, photos } = await open()
    const nonna = recipe('Torta della nonna')
    kv.full = true
    await expect(store.saveRecipe(nonna)).rejects.toThrow()
    await expect(store.saveRecipe(nonna)).rejects.toThrow()
    expect(titles(store)).toEqual([])
    expect(store.get().saveErrors).toBe(2)
    kv.full = false
    await store.saveRecipe(nonna)
    expect(titles((await open(kv, photos)).store)).toEqual(['Torta della nonna'])
  })

  it('torna alla versione su disco e non perde le versioni precedenti', async () => {
    const { store, kv } = await open()
    const riso = recipe('Riso')
    await store.saveRecipe(riso)
    kv.full = true
    await expect(store.saveRecipe({ ...riso, title: 'Risotto' })).rejects.toThrow()
    expect(titles(store)).toEqual(['Riso'])
    expect(store.get().history).toEqual({})
  })

  it('con due modifiche insieme lo schermo dice sempre quello che è su disco', async () => {
    for (const fails of [[1], [2], [1, 2]]) {
      const { store, kv, photos } = await open()
      let call = 0
      const write = kv.setAll.bind(kv)
      kv.setAll = async (entries) => {
        call += 1
        if (fails.includes(call)) throw new Error('pieno')
        await write(entries)
      }
      await Promise.allSettled([store.saveRecipe(recipe('Uno')), store.saveRecipe(recipe('Due'))])
      expect(titles(store), `falliscono ${fails}`).toEqual(titles((await open(kv, photos)).store))
    }
  })
})

describe('due tocchi su Salva', () => {
  it('se fallisce solo il primo, lo schermo tiene quello che il secondo ha scritto', async () => {
    const { store, kv, photos } = await open()
    const write = kv.setAll.bind(kv)
    let call = 0
    kv.setAll = async (entries) => {
      call += 1
      if (call === 1) throw new Error('pieno')
      await write(entries)
    }
    const riso = recipe('Riso')
    await Promise.allSettled([store.saveRecipe(riso), store.saveRecipe(riso)])
    expect(titles(store)).toEqual(['Riso'])
    expect(titles((await open(kv, photos)).store)).toEqual(['Riso'])
  })
})

describe('testi lunghi', () => {
  it('restano interi dopo il riavvio e nel backup', async () => {
    const { store, kv, photos, platform } = await open()
    const long = recipe('T'.repeat(250), {
      description: 'd'.repeat(6000),
      ingredients: [...Array.from({ length: 250 }, (_, i) => `ingrediente ${i}`), 'i'.repeat(600)],
      steps: [...Array.from({ length: 120 }, (_, i) => `passo ${i}`), 's'.repeat(7000)],
      servings: 'p'.repeat(80),
      prepMinutes: 60 * 24 * 30,
    })
    await store.saveRecipe(long)
    const pick = (item: Recipe) => ({ ...item, updatedAt: '' })
    expect(pick((await open(kv, photos)).store.get().snapshot.recipes[0])).toEqual(pick(long))
    await store.exportBackup('b.zip')
    const other = await open()
    const read = await other.store.readBackup({ text: platform.read() })
    expect(read.ok && pick(read.file.snapshot.recipes[0])).toEqual(pick(long))
  })

  it('restano interi anche in una ricetta ricevuta', async () => {
    const { store } = await open()
    const parsed = store.readShare(JSON.stringify({ format: 'riccy-recipe', version: 1, recipe: { title: 'Lunga', steps: ['s'.repeat(7000)] } }))
    expect(parsed.ok && parsed.file.recipe.steps[0].length).toBe(7000)
  })
})

describe('dati che non si leggono', () => {
  it("si mettono da parte una volta sola, l'app lo dice e i backup buoni restano", async () => {
    let now = new Date(2026, 11, 1)
    const { store, kv, photos, platform } = await open(undefined, undefined, undefined, () => now)
    await store.pickFolder()
    for (let day = 1; day <= 3; day++) {
      now = new Date(2026, 11, day)
      await store.saveRecipe(recipe(`Giorno ${day}`))
      await store.copyNow()
    }
    const good = new Map(platform.files)
    for (const broken of ['{"recipes":[', '{}', 'null']) {
      kv.values.set('doc', broken)
      const again = await open(kv, photos, platform, () => now)
      expect(again.store.get().damaged?.seen, broken).toBe(false)
      expect(kv.values.get(again.store.get().damaged!.key)).toBe(broken)
      await again.store.saveRecipe(recipe('Nuova'))
      await again.store.copyNow()
      for (const [path, contents] of good) expect(platform.files.get(path)).toBe(contents)
    }
    const kept = [...kv.values.keys()].filter((key) => key.startsWith('doc.corrupt.')).length
    const last = await open(kv, photos, platform, () => now)
    await last.store.damagedSeen()
    expect((await open(kv, photos, platform, () => now)).store.get().damaged?.seen).toBe(true)
    expect([...kv.values.keys()].filter((key) => key.startsWith('doc.corrupt.'))).toHaveLength(kept)
  })

  it('anche se la memoria è piena mentre si mettono da parte, i backup buoni restano', async () => {
    const { store, kv, photos, platform } = await open()
    await store.pickFolder()
    await store.saveRecipe(recipe('Buona'))
    await store.copyNow()
    const good = new Map(platform.files)
    kv.values.set('doc', '{')
    // Una scrittura riesce, poi la memoria è piena.
    const again = new Store(platform, kv, photos)
    let left = 1
    const [set, setAll] = [kv.set.bind(kv), kv.setAll.bind(kv)]
    const spend = () => { if (left-- <= 0) throw new Error('pieno') }
    kv.set = async (key, value) => { spend(); await set(key, value) }
    kv.setAll = async (entries) => { spend(); await setAll(entries) }
    await again.load()
    left = 100
    await again.load()
    await again.saveRecipe(recipe('Nuova'))
    await again.copyNow()
    expect(backups(platform)).toHaveLength(2)
    for (const [path, contents] of good) expect(platform.files.get(path)).toBe(contents)
  })

  it('dati rovinati di una volta, con le ricette di nuovo al loro posto, non danno un falso allarme', async () => {
    const { store, kv, photos } = await open()
    await store.saveRecipe(recipe('Riso'))
    kv.values.set('doc.corrupt.2026-12-01T10:00:00.000Z', '{')
    expect((await open(kv, photos)).store.get().damaged?.seen).toBe(true)
  })

  it("se l'archivio non si apre non parte da vuota, e si può riprovare", async () => {
    const { kv, photos } = await open()
    await (await open(kv, photos)).store.saveRecipe(recipe('Riso'))
    const store = new Store(new Phone(), kv, photos)
    const get = kv.get.bind(kv)
    kv.get = async () => { throw new Error('chiuso') }
    await store.load()
    expect([store.get().ready, store.get().loadFailed]).toEqual([false, true])
    kv.get = get
    await store.load()
    expect([store.get().ready, store.get().loadFailed, titles(store)]).toEqual([true, false, ['Riso']])
  })
})

describe('copia automatica', () => {
  it('una foto che non si scrive non ferma le ricette né le altre foto, e si riprova da sola', async () => {
    const { store, platform } = await open()
    await store.pickFolder()
    const bad = await store.addPhoto(PHOTO)
    const good = await store.addPhoto(PHOTO)
    platform.refuse = (path) => path.endsWith(bad)
    await store.saveRecipe(recipe('Uno', { photo: bad }))
    await store.saveRecipe(recipe('Due', { photo: good }))
    await store.copyNow()
    expect(backups(platform)).toHaveLength(1)
    expect(platform.files.has(`photos/${good}`)).toBe(true)
    expect(store.get().sync.problem).toBe('photos')
    // Riprovando non si riscrivono le ricette: sarebbe un caricamento su Drive a ogni apertura.
    const writes = platform.writes.length
    await store.copyNow()
    expect(store.get().sync.problem).toBe('photos')
    platform.refuse = () => false
    await store.copyNow()
    expect(store.get().sync.problem).toBe(null)
    expect(platform.files.has(`photos/${bad}`)).toBe(true)
    expect(platform.writes).toHaveLength(writes)
  })
})

describe('foto rovinate', () => {
  const bad = `${'A'.repeat(300)}"><script>alert(1)</script>`

  it('in una ricetta ricevuta o in un backup si scartano, la ricetta resta', async () => {
    const { store } = await open()
    const parsed = store.readShare(JSON.stringify({ format: 'riccy-recipe', version: 1, recipe: { title: 'Riso' }, photo: bad }))
    expect(parsed.ok && [parsed.file.recipe.title, parsed.file.photo]).toEqual(['Riso', null])
    const read = await store.readBackup({ text: JSON.stringify({ format: 'riccy-copy', version: 1, snapshot: { recipes: [recipe('Riso', { photo: 'a.jpg' })] }, photos: { 'a.jpg': bad } }) })
    expect(read.ok && [read.file.photos, read.missing]).toEqual([{}, 1])
  })

  it('già sul telefono: il backup si esporta lo stesso e dice di quale ricetta, e la pagina resta pulita', async () => {
    const { store, photos, platform } = await open()
    photos.values.set('a.jpg', bad)
    photos.values.set('b.jpg', PHOTO)
    const riso = recipe('Riso', { photo: 'a.jpg' })
    await store.saveRecipe(riso)
    await store.saveRecipe(recipe('Orzo', { photo: 'b.jpg' }))
    expect(await store.exportBackup('b.zip')).toEqual({ saved: true, lost: ['Riso'], lostVersions: [] })
    expect(JSON.parse(platform.read()).photos).toEqual({ 'b.jpg': PHOTO })
    const page = { lang: 'it', saveInRiccy: '', getRiccy: '', madeWith: '', ingredients: '', steps: '' }
    await store.shareRecipe(riso.id, { openWith: '', getRiccy: '', page: page as never })
    expect(platform.shared[0].contents).not.toContain('<script>alert')
    // Un backup con la foto buona la rimette a posto.
    const read = await store.readBackup({ text: JSON.stringify({ format: 'riccy-copy', version: 1, snapshot: { recipes: [riso] }, photos: { 'a.jpg': PHOTO } }) })
    if (!read.ok) throw new Error(read.message)
    await store.recoverBackup(read.file)
    expect(await store.loadPhoto('a.jpg')).toBe(PHOTO)
  })
})

describe('ripristino', () => {
  const at = (day: number) => `2026-11-0${day}T10:00:00.000Z`
  const file = (recipes: Recipe[]) => ({ format: 'riccy-copy' as const, version: 1 as const, exportedAt: NOW, snapshot: { recipes, categories: defaultCategories(), shopping: [], purged: {} }, photos: {} })

  it('«Aggiungi» tiene la versione di prima e lascia nel cestino quelle cancellate, dicendolo', async () => {
    const { store } = await open()
    const riso = recipe('Riso mio')
    const via = recipe('Cancellata')
    await store.saveRecipe(riso)
    await store.saveRecipe(via)
    await store.trashRecipe(via.id)
    const later = '2099-01-01T00:00:00.000Z'
    const result = await store.recoverBackup(file([{ ...riso, title: 'Riso del backup', updatedAt: later }, { ...via, updatedAt: later }]))
    expect(result).toEqual({ added: 0, updated: 1, inTrash: 1, gone: 0 })
    expect(store.recipe(riso.id)?.title).toBe('Riso del backup')
    expect(store.get().history[riso.id][0].recipe.title).toBe('Riso mio')
    expect(store.recipe(via.id)?.deletedAt).toBeTruthy()
  })

  it('su un telefono nuovo torna tutto: date, cestino, spesa, versioni, impostazioni', async () => {
    const old = await open()
    await old.store.recoverBackup(file([recipe('Vecchia', { updatedAt: at(1) }), recipe('Recente', { updatedAt: at(3) }), recipe('Media', { updatedAt: at(2) })]))
    const orzo = recipe('Orzo')
    await old.store.saveRecipe(orzo)
    await old.store.saveRecipe({ ...orzo, title: 'Orzotto' })
    const via = recipe('Cestinata')
    await old.store.saveRecipe(via)
    await old.store.trashRecipe(via.id)
    await old.store.addToShopping(['latte'], null)
    await old.store.updateSettings({ userName: 'Anna', theme: 'dark', textSize: 'large' })
    await old.store.exportBackup('b.zip')

    const fresh = await open()
    await fresh.store.updateSettings({ textSize: 'xlarge' })
    const read = await fresh.store.readBackup({ text: old.platform.read() })
    if (!read.ok) throw new Error(read.message)
    await fresh.store.restoreBackup(read.file)
    const dates = (store: Store) => Object.fromEntries(store.get().snapshot.recipes.map((item) => [item.title, [item.updatedAt, item.deletedAt !== null]]))
    expect(dates(fresh.store)).toEqual(dates(old.store))
    expect(fresh.store.get().snapshot.shopping.map((item) => item.text)).toEqual(['latte'])
    expect(fresh.store.get().history[orzo.id][0].recipe.title).toBe('Orzo')
    // Quello che si è già scelto sul telefono nuovo resta.
    expect(fresh.store.get().settings).toMatchObject({ userName: 'Anna', theme: 'dark', textSize: 'xlarge' })
  })

  it('dove Riccy è già in uso la spesa e le impostazioni di adesso non si toccano', async () => {
    const { store } = await open()
    await store.saveRecipe(recipe('Riso'))
    await store.addToShopping(['pane'], null)
    const backup = file([recipe('Orzo')])
    await store.restoreBackup({ ...backup, snapshot: { ...backup.snapshot, shopping: [{ ...store.get().snapshot.shopping[0], id: 'x', text: 'latte' }] }, settings: { userName: 'Altra' } })
    expect(store.get().snapshot.shopping.map((item) => item.text)).toEqual(['pane'])
    expect(store.get().settings.userName).toBe('')
  })

  it('impostazioni inventate in un backup si ignorano', async () => {
    const { store } = await open()
    await store.restoreBackup({ ...file([recipe('Riso')]), settings: { theme: '"><b>', listView: 'rows', userName: 7 } })
    expect(store.get().settings).toMatchObject({ theme: 'teal', listView: 'rows', userName: '' })
  })
})

describe('bozza', () => {
  it('sopravvive alla chiusura e sparisce quando si decide', async () => {
    const { store, kv, photos } = await open()
    const base = recipe('')
    const draft = { title: 'A metà', description: '', ingredients: '3 uova\n', steps: ['Mesc'], prep: '1h', cook: '', servings: '', categoryId: null, tags: '', sourceUrl: '', photo: null }
    await store.keepDraft({ id: null, base, draft })
    const again = await open(kv, photos)
    expect(again.store.savedDraft()).toEqual({ id: null, base, draft })
    await again.store.dropDraft()
    expect((await open(kv, photos)).store.savedDraft()).toBe(null)
  })
})

describe('aggiornare da una versione con la vecchia sincronizzazione', () => {
  const old = async () => {
    const torta = recipe('Torta')
    const kv = new Disk()
    const stamp = { ts: 5, device: 'telefono-1234', seq: 1 }
    await kv.set('doc', JSON.stringify({ recipes: [torta], categories: defaultCategories(), shopping: [] }))
    await kv.set('sync', JSON.stringify({ deviceId: 'telefono-1234', clock: 5, seq: 1, written: 0, stamps: { [`recipe:${torta.id}`]: stamp }, own: { [`recipe:${torta.id}`]: { type: 'recipe', stamp, data: torta } } }))
    return { kv, torta }
  }

  it('il registro sparisce; ricette e sigla del telefono restano, anche dopo modifiche e riavvii', async () => {
    const { kv, torta } = await old()
    const { store, platform } = await open(kv)
    expect(kv.values.get('sync')).toBe('{"deviceId":"telefono-1234"}')
    expect(titles(store)).toEqual(['Torta'])
    await store.pickFolder()
    await store.saveRecipe({ ...torta, title: 'Torta di mele' })
    await store.copyNow()
    expect(kv.values.get('sync')).toBe('{"deviceId":"telefono-1234"}')
    expect(backups(platform).every((name) => name.endsWith('-telefono.json'))).toBe(true)
    const again = await open(kv)
    expect([again.store.deviceId(), ...titles(again.store)]).toEqual(['telefono-1234', 'Torta di mele'])
  })

  it('con la memoria piena si apre lo stesso, e il registro si toglie la volta dopo', async () => {
    const { kv } = await old()
    kv.full = true
    const { store } = await open(kv)
    expect([store.get().loadFailed, store.deviceId(), ...titles(store)]).toEqual([false, 'telefono-1234', 'Torta'])
    kv.full = false
    await open(kv)
    expect(kv.values.get('sync')).toBe('{"deviceId":"telefono-1234"}')
  })
})
