import { describe, expect, it } from 'vitest'
import { blankRecipe } from '../src/domain/recipes'
import type { Recipe } from '../src/domain/types'
import { MemoryPlatform } from '../src/platform/memory'
import { MemoryStore } from '../src/storage/db'
import { SaveError, Store } from '../src/state/store'

/* Quello che non riesce si dice, e l'app non mostra come fatto quello che non lo è. */

const NOW = '2026-12-01T10:00:00.000Z'
const GOOD = 'Zm90bw=='
const recipe = (title: string, more: Partial<Recipe> = {}): Recipe => ({ ...blankRecipe(NOW), title, ...more })

class Disk extends MemoryStore {
  refuse = ''
  async set(key: string, value: string) {
    if (key === this.refuse) throw new Error('pieno')
    await super.set(key, value)
  }
}

async function open(kv = new Disk(), photos = new MemoryStore(), platform = new MemoryPlatform()) {
  const store = new Store(platform, kv, photos)
  await store.start()
  return { store, kv, photos, platform }
}

describe('impostazioni', () => {
  it('se non si salvano tornano come prima, e chi chiama lo sa', async () => {
    const { store, kv } = await open()
    await store.updateSettings({ theme: 'dark' })
    kv.refuse = 'settings'
    await expect(store.updateSettings({ userName: 'Anna' })).rejects.toBeInstanceOf(SaveError)
    expect(store.get()).toMatchObject({ settings: { theme: 'dark', userName: '' }, saveErrors: 1 })
  })

  it('due modifiche insieme: se la prima non si scrive, la seconda le salva tutte e due', async () => {
    const { store, kv } = await open()
    kv.refuse = 'settings'
    const first = store.updateSettings({ userName: 'Anna' }).catch(() => (kv.refuse = ''))
    const second = store.updateSettings({ theme: 'dark' }).catch(() => undefined)
    await Promise.all([first, second])
    const again = await open(kv)
    expect(again.store.get().settings).toMatchObject({ theme: store.get().settings.theme, userName: store.get().settings.userName })
  })

  it('cambiate da sole arrivano nella copia della cartella, una volta sola', async () => {
    const { store, platform } = await open()
    await store.pickFolder()
    await store.saveRecipe(recipe('Riso'))
    await store.copyNow()
    const copy = () => [...platform.files].find(([name]) => name.startsWith('backup/'))![1]
    await store.updateSettings({ userName: 'Anna' })
    await store.copyNow()
    expect(JSON.parse(copy()).settings.userName).toBe('Anna')
    const before = copy()
    await store.copyNow()
    expect(copy()).toBe(before)
  })
})

describe('foto che non si leggono più', () => {
  it('la copia nella cartella dice di quale ricetta, finché non è a posto', async () => {
    const { store, kv, photos, platform } = await open()
    await photos.set('x.jpg', '<<rotta>>')
    await photos.set('y.jpg', '<<rotta>>')
    await store.pickFolder()
    const riso = recipe('Riso', { photo: 'x.jpg' })
    const via = recipe('Nel cestino', { photo: 'y.jpg' })
    await store.saveRecipe(riso)
    await store.saveRecipe(via)
    await store.trashRecipe(via.id)
    await store.copyNow()
    expect(store.get().sync).toMatchObject({ problem: 'broken', lost: ['Riso'] })
    // Resta anche riaprendo l'app.
    const again = await open(kv, photos, platform)
    expect(again.store.get().sync).toMatchObject({ problem: 'broken', lost: ['Riso'] })
    await again.store.saveRecipe({ ...riso, photo: await again.store.addPhoto(GOOD) })
    await again.store.copyNow()
    expect(again.store.get().sync).toMatchObject({ problem: null, lost: [] })
  })

  it('«Esporta» lo dice anche per una versione precedente', async () => {
    const { store, photos } = await open()
    await photos.set('x.jpg', '<<rotta>>')
    const torta = recipe('Torta', { photo: 'x.jpg' })
    await store.saveRecipe(torta)
    expect(await store.exportBackup('b.zip')).toEqual({ saved: true, lost: ['Torta'], lostVersions: [] })
    await store.saveRecipe({ ...torta, photo: null })
    expect(await store.exportBackup('b.zip')).toEqual({ saved: true, lost: [], lostVersions: ['Torta'] })
    await store.trashRecipe(torta.id)
    expect(await store.exportBackup('b.zip')).toEqual({ saved: true, lost: [], lostVersions: [] })
  })
})
