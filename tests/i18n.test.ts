import { afterEach, describe, expect, it } from 'vitest'
import { setLanguage, t } from '../src/i18n'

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
  })
})
