import { CapacitorHttp } from '@capacitor/core'
import { MAX_PAGE } from '../domain/webImport'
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

function base64ToBlob(data: string, type: string): Blob {
  const raw = atob(data)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return new Blob([bytes], { type })
}

export async function nativeFetchPage(url: string): Promise<WebPage> {
  const response = await CapacitorHttp.get({ url: checkWebUrl(url), headers: HEADERS, responseType: 'text', connectTimeout: TIMEOUT, readTimeout: TIMEOUT })
  if (response.status < 200 || response.status >= 300) throw new Error(`HTTP ${response.status}`)
  const html = typeof response.data === 'string' ? response.data : JSON.stringify(response.data ?? '')
  return { html: html.slice(0, MAX_PAGE), url: response.url || url }
}

export async function nativeFetchImage(url: string): Promise<Blob | null> {
  try {
    const response = await CapacitorHttp.get({ url: checkWebUrl(url), headers: { ...HEADERS, Accept: 'image/*' }, responseType: 'blob', connectTimeout: TIMEOUT, readTimeout: TIMEOUT })
    if (response.status < 200 || response.status >= 300 || typeof response.data !== 'string') return null
    if (response.data.length > (MAX_IMAGE * 4) / 3) return null
    const type = Object.entries(response.headers ?? {}).find(([key]) => key.toLowerCase() === 'content-type')?.[1] ?? 'image/jpeg'
    return base64ToBlob(response.data, type)
  } catch {
    return null
  }
}

export async function devFetchPage(url: string): Promise<WebPage> {
  const response = await fetch(`/__proxy?url=${encodeURIComponent(checkWebUrl(url))}`)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const html = await response.text()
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
