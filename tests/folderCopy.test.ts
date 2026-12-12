import { describe, expect, it } from 'vitest'
import { blankRecipe } from '../src/domain/recipes'
import { MemoryPlatform } from '../src/platform/memory'
import { MemoryStore } from '../src/storage/db'
import { cleanFolderPhotos, KEEP_BACKUPS, ORPHAN_DAYS, writeFolderCopy } from '../src/storage/folderCopy'
import { Store } from '../src/state/store'
import { emptySnapshot } from '../src/domain/types'

const NOW = '2026-12-11T10:00:00.000Z'

async function device(folder: MemoryPlatform) {
  const store = new Store(folder, new MemoryStore(), new MemoryStore())
  await store.load()
  return store
}

const backups = (folder: MemoryPlatform) => [...folder.files.keys()].filter((key) => key.startsWith('backup/'))

describe('copia automatica nella cartella', () => {
  it('segue le modifiche, e un telefono nuovo la ripristina con le foto', async () => {
    const folder = new MemoryPlatform()
    const phone = await device(folder)
    await phone.pickFolder()
    expect(backups(folder)).toEqual([])
    const photo = await phone.addPhoto('FOTO')
    await phone.saveRecipe({ ...blankRecipe(NOW), title: 'Polenta', photo })
    await phone.copyNow()
    await phone.saveRecipe({ ...phone.get().snapshot.recipes[0], title: 'Polenta concia' })
    await phone.copyNow()
    expect(backups(folder)).toHaveLength(1)

    const other = await device(folder)
    const read = await other.readBackup({ folder: backups(folder)[0].slice('backup/'.length) })
    if (!read.ok) throw new Error(read.message)
    await other.restoreBackup(read.file)
    expect(other.get().snapshot.recipes[0].title).toBe('Polenta concia')
    expect(await other.loadPhoto(photo)).toBe('FOTO')
  })

  it('tiene gli ultimi giorni di questo telefono e non tocca quelli degli altri', async () => {
    const folder = new MemoryPlatform()
    folder.files.set('backup/riccy-2026-11-01-altro.json', '{}')
    const snapshot = { ...emptySnapshot(), recipes: [{ ...blankRecipe(NOW), title: 'Riso' }] }
    for (let day = 1; day <= KEEP_BACKUPS + 2; day++) await writeFolderCopy(folder, new MemoryStore(), snapshot, 'mio', new Date(2026, 11, day))
    expect(backups(folder)).toHaveLength(KEEP_BACKUPS + 1)
    expect(folder.files.has('backup/riccy-2026-11-01-altro.json')).toBe(true)
  })

  it('cancella solo foto sue, inutili da una settimana, e niente se un backup non si legge', async () => {
    const folder = new MemoryPlatform()
    const mine = new MemoryStore()
    await mine.set('vecchia.jpg', 'A')
    await mine.set('di-altri.jpg', 'B')
    for (const name of ['vecchia.jpg', 'di-altri.jpg', 'sconosciuta.jpg']) folder.files.set(`photos/${name}`, 'X')
    folder.files.set('backup/riccy-2026-12-01-altro.json', JSON.stringify({ snapshot: { recipes: [{ photo: 'di-altri.jpg' }] } }))
    const first = await cleanFolderPhotos(folder, mine, emptySnapshot(), {}, new Date(2026, 11, 3))
    expect(Object.keys(first)).toEqual(['vecchia.jpg'])
    folder.files.set('backup/riccy-2026-12-02-altro.json', 'rotto')
    await expect(cleanFolderPhotos(folder, mine, emptySnapshot(), first, new Date(2026, 11, 20))).rejects.toThrow()
    folder.files.delete('backup/riccy-2026-12-02-altro.json')
    await cleanFolderPhotos(folder, mine, emptySnapshot(), first, new Date(2026, 11, 3 + ORPHAN_DAYS - 1))
    expect(folder.files.has('photos/vecchia.jpg')).toBe(true)
    await cleanFolderPhotos(folder, mine, emptySnapshot(), first, new Date(2026, 11, 3 + ORPHAN_DAYS))
    expect(folder.files.has('photos/vecchia.jpg')).toBe(false)
    expect(folder.files.has('photos/di-altri.jpg')).toBe(true)
    expect(folder.files.has('photos/sconosciuta.jpg')).toBe(true)
  })

  it('dice quante foto mancano, e un file vuoto non è un backup', async () => {
    const folder = new MemoryPlatform()
    folder.files.set('backup/riccy-2026-12-01-x.json', JSON.stringify({ format: 'riccy-copy', version: 1, photos: {}, snapshot: { ...emptySnapshot(), recipes: [{ ...blankRecipe(NOW), title: 'Riso', photo: 'persa.jpg' }] } }))
    const phone = await device(folder)
    await phone.pickFolder()
    const read = await phone.readBackup({ folder: 'riccy-2026-12-01-x.json' })
    expect(read.ok && read.missing).toBe(1)
    // Il file della cartella scelto con «Importa» ritrova le foto nella cartella collegata.
    folder.files.set('photos/persa.jpg', 'Zm90bw==')
    const imported = await phone.readBackup({ text: folder.files.get('backup/riccy-2026-12-01-x.json')! })
    expect(imported.ok && imported.missing).toBe(0)
    expect(imported.ok && imported.file.photos['persa.jpg']).toBe('Zm90bw==')
    expect(await phone.readBackup({ text: '' })).toEqual({ ok: false, message: 'Questo file non è una copia di Riccy.' })
  })
})

describe('promemoria di esportazione', () => {
  it('dopo 7 giorni, solo se le ricette sono cambiate, e si può spegnere', async () => {
    let now = new Date(2026, 11, 1)
    const store = new Store(new MemoryPlatform(), new MemoryStore(), new MemoryStore(), () => now)
    await store.load()
    await store.saveRecipe({ ...blankRecipe(NOW), title: 'Riso' })
    expect(await store.backupDue()).toBe(false)
    now = new Date(2026, 11, 9)
    expect(await store.backupDue()).toBe(true)
    await store.updateSettings({ backupReminder: false })
    expect(await store.backupDue()).toBe(false)
    await store.updateSettings({ backupReminder: true })
    await store.exportBackup('b.zip')
    now = new Date(2026, 11, 20)
    expect(await store.backupDue()).toBe(false)
  })
})
