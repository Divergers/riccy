import { CapacitorHttp } from '@capacitor/core'
import { decodePage, MAX_PAGE } from '../domain/webImport'
import type { WebPage } from './types'

/*
 * Scaricare pagine e foto dai siti di ricette.
 *
 * Su Android si usa il client HTTP nativo di Capacitor: niente CORS, la pagina non viene mai
 * aperta né eseguita, se ne legge solo il testo. Nel browser di sviluppo si passa dal piccolo
 * proxy di Vite (`/__proxy`, vedi vite.config.ts), che esiste solo con `npm run dev`.
 */

const MAX_IMAGE = 15 * 1024 * 1024
const TIMEOUT = 20_000
// Alcuni siti rispondono male ai client sconosciuti: ci presentiamo come un normale telefono.
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'it-IT,it;q=0.9,en;q=0.7',
}

export function checkWebUrl(url: string): string {
  const parsed = new URL(url)
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Indirizzo non valido')
  return parsed.href
}

function base64ToBytes(data: string): Uint8Array<ArrayBuffer> {
  const raw = atob(data)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return bytes
}

function contentType(headers: Record<string, string> | undefined): string {
  return Object.entries(headers ?? {}).find(([key]) => key?.toLowerCase() === 'content-type')?.[1] ?? ''
}

/** Si chiedono i byte (`blob`: arrivano in base64), perché come testo Android li leggerebbe sempre in UTF-8. */
export async function nativeFetchPage(url: string): Promise<WebPage> {
  const response = await CapacitorHttp.get({ url: checkWebUrl(url), headers: HEADERS, responseType: 'blob', connectTimeout: TIMEOUT, readTimeout: TIMEOUT })
  if (response.status < 200 || response.status >= 300) throw new Error(`HTTP ${response.status}`)
  const type = contentType(response.headers)
  // Una risposta JSON Capacitor la interpreta da sé, qualunque cosa si chieda.
  const json = type.includes('application/json') || typeof response.data !== 'string'
  const html = json ? JSON.stringify(response.data ?? '') : decodePage(base64ToBytes(response.data), type)
  return { html: html.slice(0, MAX_PAGE), url: response.url || url }
}

export async function nativeFetchImage(url: string): Promise<Blob | null> {
  try {
    const response = await CapacitorHttp.get({ url: checkWebUrl(url), headers: { ...HEADERS, Accept: 'image/*' }, responseType: 'blob', connectTimeout: TIMEOUT, readTimeout: TIMEOUT })
    if (response.status < 200 || response.status >= 300 || typeof response.data !== 'string') return null
    if (response.data.length > (MAX_IMAGE * 4) / 3) return null
    return new Blob([base64ToBytes(response.data)], { type: contentType(response.headers) || 'image/jpeg' })
  } catch {
    return null
  }
}

export async function devFetchPage(url: string): Promise<WebPage> {
  const response = await fetch(`/__proxy?url=${encodeURIComponent(checkWebUrl(url))}`)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const html = decodePage(new Uint8Array(await response.arrayBuffer()), response.headers.get('content-type') ?? '')
  return { html: html.slice(0, MAX_PAGE), url: response.headers.get('x-final-url') || url }
}

export async function devFetchImage(url: string): Promise<Blob | null> {
  try {
    const response = await fetch(`/__proxy?url=${encodeURIComponent(checkWebUrl(url))}`)
    if (!response.ok) return null
    const blob = await response.blob()
    return blob.size <= MAX_IMAGE ? blob : null
  } catch {
    return null
  }
}
