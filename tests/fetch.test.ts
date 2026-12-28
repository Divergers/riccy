import { describe, expect, it, vi } from 'vitest'
import { nativeFetchImage, nativeFetchPage } from '../src/platform/fetch'

const get = vi.hoisted(() => vi.fn())
vi.mock('@capacitor/core', () => ({ CapacitorHttp: { get } }))

const answer = (data: unknown, headers: Record<string, string>) => get.mockResolvedValue({ data, headers, status: 200, url: 'https://example.com/finale' })

describe('scaricare dal telefono', () => {
  it('una pagina non in UTF-8 si legge con i suoi accenti', async () => {
    // Android manda il base64 su più righe.
    answer(btoa('<title>Tiram\u00eds\u00f9</title>').replace(/(.{8})/g, '$1\n'), { 'Content-Type': 'text/html; charset=ISO-8859-1' })
    expect(await nativeFetchPage('https://example.com/a')).toEqual({ html: '<title>Tiramísù</title>', url: 'https://example.com/finale' })
    expect(get.mock.calls[0][0].responseType).toBe('blob')
  })

  it('una risposta JSON, che Android interpreta da sé, non fa errore', async () => {
    answer({ nome: 'Torta' }, { 'content-type': 'application/json' })
    expect((await nativeFetchPage('https://example.com/a')).html).toBe('{"nome":"Torta"}')
  })

  it('le foto arrivano come prima', async () => {
    answer(btoa('foto'), { 'content-type': 'image/png' })
    const blob = await nativeFetchImage('https://example.com/a.png')
    expect([blob?.type, await blob?.text()]).toEqual(['image/png', 'foto'])
  })
})
