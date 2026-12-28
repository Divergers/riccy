import { describe, expect, it } from 'vitest'
import { blankRecipe } from '../src/domain/recipes'
import { MemoryPlatform } from '../src/platform/memory'
import { MemoryStore } from '../src/storage/db'
import { BIG_THUMB, Store } from '../src/state/store'

const FULL = 'Zm90bw=='

async function open() {
  const photos = new MemoryStore()
  const thumbs = new MemoryStore()
  const make = async () => {
    const store = new Store(new MemoryPlatform(), new MemoryStore(), photos, undefined, thumbs)
    await store.load()
    return store
  }
  return { photos, thumbs, make }
}

describe('miniature', () => {
  it('si creano una volta sola, anche se chieste insieme, e al riavvio si rileggono', async () => {
    const { photos, make } = await open()
    await photos.set('a.jpg', FULL)
    let made = 0
    const shrink = async (_data: string, size: number) => `piccola-${size}-${(made += 1)}`
    const store = await make()
    expect(await Promise.all([store.loadThumb('a.jpg', 320, shrink), store.loadThumb('a.jpg', 320, shrink)])).toEqual(['piccola-320-1', 'piccola-320-1'])
    expect(store.photoInMemory('a.jpg', 320)).toBe('piccola-320-1')
    // Aprendo la ricetta, finché la foto intera non arriva c'è già la miniatura.
    expect(store.photoInMemory('a.jpg')).toBe('piccola-320-1')
    expect(await store.loadThumb('a.jpg', BIG_THUMB, shrink)).toBe(`piccola-${BIG_THUMB}-2`)
    expect(store.photoInMemory('a.jpg')).toBe(`piccola-${BIG_THUMB}-2`)
    expect(await (await make()).loadThumb('a.jpg', 320, shrink)).toBe('piccola-320-1')
    expect(made).toBe(2)
  })

  it('una foto rovinata o mancante non ferma le altre, e non ridisegna tutta l\'app', async () => {
    const { photos, make } = await open()
    await photos.set('rotta.jpg', 'xx')
    await photos.set('b.jpg', FULL)
    const store = await make()
    let redraws = 0
    store.subscribe(() => { redraws += 1 })
    const shrink = async (data: string) => {
      if (data === 'xx') throw new Error('illeggibile')
      return 'piccola'
    }
    expect(await Promise.all(['rotta.jpg', 'manca.jpg', 'b.jpg'].map((name) => store.loadThumb(name, 320, shrink)))).toEqual([null, null, 'piccola'])
    await store.loadPhoto('b.jpg')
    expect(redraws).toBe(0)
  })

  it('la foto rovinata sostituita da un backup rifà la sua miniatura', async () => {
    const { photos, thumbs, make } = await open()
    const store = await make()
    await store.saveRecipe({ ...blankRecipe('2026-12-02T10:00:00.000Z'), title: 'Torta', photo: 'a.jpg' })
    await photos.set('a.jpg', '***rovinata***')
    await thumbs.set('a.jpg@320', 'vecchia')
    const shrink = async (data: string) => `da-${data}`
    expect(await store.loadThumb('a.jpg', 320, shrink)).toBe('vecchia')
    await store.recoverBackup({ snapshot: store.get().snapshot, photos: { 'a.jpg': FULL } } as unknown as Parameters<Store['recoverBackup']>[0])
    expect(await store.loadThumb('a.jpg', 320, shrink)).toBe(`da-${FULL}`)
  })

  it('in memoria restano solo le ultime foto intere', async () => {
    const { photos, make } = await open()
    const store = await make()
    for (let index = 0; index < 20; index += 1) {
      await photos.set(`${index}.jpg`, FULL)
      await store.loadPhoto(`${index}.jpg`)
    }
    const kept = Array.from({ length: 20 }, (_, index) => `${index}.jpg`).filter((name) => store.photoInMemory(name))
    expect(kept).toEqual(['14.jpg', '15.jpg', '16.jpg', '17.jpg', '18.jpg', '19.jpg'])
  })
})
