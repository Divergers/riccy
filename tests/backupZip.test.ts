import { strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { parseCopyFile, toCopyFile } from '../src/domain/backup'
import { copyText, packCopy, toBase64 } from '../src/domain/backupZip'
import { blankRecipe } from '../src/domain/recipes'
import { emptySnapshot } from '../src/domain/types'

const NOW = '2026-12-11T10:00:00.000Z'
const photo = toBase64(new Uint8Array([255, 216, 255, 0, 1, 2]))
const file = toCopyFile({ ...emptySnapshot(), recipes: [{ ...blankRecipe(NOW), title: 'Spätzle', photo: 'a.jpg' }] }, { 'a.jpg': photo }, NOW)

describe('backup in zip', () => {
  it('va e torna con ricette e foto, e le foto sono file veri', () => {
    const zip = packCopy(file)
    expect(Object.keys(unzipSync(zip)).sort()).toEqual(['foto/a.jpg', 'riccy.json'])
    const read = parseCopyFile(copyText(zip), NOW)
    expect(read.ok && read.file.snapshot.recipes[0].title).toBe('Spätzle')
    expect(read.ok && read.file.photos).toEqual({ 'a.jpg': photo })
  })

  it('legge ancora il vecchio json', () => {
    const read = parseCopyFile(copyText(strToU8(JSON.stringify(file))), NOW)
    expect(read.ok && read.file.photos).toEqual({ 'a.jpg': photo })
  })

  it('rifiuta uno zip qualsiasi', () => {
    expect(parseCopyFile(copyText(zipSync({ 'altro.txt': strToU8('x') })), NOW).ok).toBe(false)
  })
})
