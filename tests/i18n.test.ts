import { afterEach, describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { deviceLanguage, setLanguage, sharedCategoryName, t } from '../src/i18n'

// I test girano senza browser: a setLanguage basta una pagina finta.
Object.assign(globalThis, { document: { documentElement: {} } })

describe('traduzioni', () => {
  afterEach(() => setLanguage('it'))

  it('la stessa parola con due significati: il contesto dopo «|» non si vede', () => {
    setLanguage('it')
    expect(t('Preparazione')).toBe('Preparazione')
    expect(t('Preparazione|tempo')).toBe('Preparazione')
    setLanguage('en')
    expect(t('Preparazione')).toBe('Method')
    expect(t('Preparazione|tempo')).toBe('Prep')
    expect([t('Annulla'), t('Annulla|azione')]).toEqual(['Cancel', 'Undo'])
  })

  it('italiano solo se il telefono lo parla, altrimenti inglese', () => {
    const { language } = navigator
    const phone = (languages: string[]) => {
      Object.defineProperty(navigator, 'languages', { value: languages, configurable: true })
      return deviceLanguage()
    }
    expect([phone(['de-DE', 'de']), phone(['fr-FR', 'it-IT']), phone(['it-IT', 'en-US']), phone([])]).toEqual(['en', 'it', 'it', 'en'])
    phone([language])
  })

  it('una categoria ricevuta si mostra tradotta, se è una di quelle di partenza', () => {
    setLanguage('en')
    expect([sharedCategoryName('Dolci'), sharedCategoryName('Fermentati')]).toEqual(['Desserts', 'Fermentati'])
  })

  it("ogni scritta dell'interfaccia ha la sua traduzione", () => {
    const dictionary = readFileSync('src/i18n.ts', 'utf8').split('const EN')[1]
    const missing: string[] = []
    for (const file of readdirSync('src/ui')) {
      for (const [, quoted] of readFileSync(`src/ui/${file}`, 'utf8').matchAll(/\bt\(\s*('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")/g)) {
        const key = quoted.slice(1, -1).replace(/\\(['"])/g, '$1')
        const written = [`'${key.replace(/'/g, "\\'")}':`, `"${key}":`, `  ${key}:`]
        if (!written.some((form) => dictionary.includes(form))) missing.push(`${file}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })
})
