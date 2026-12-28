/**
 * Una foto valida: base64 scritto bene dall'inizio alla fine. Una sola foto rovinata basterebbe a far
 * fallire un backup intero, e finirebbe così com'è nella pagina che si manda ad altri.
 */
export function isPhotoData(data: unknown): data is string {
  if (typeof data !== 'string' || !data || data.length % 4 !== 0) return false
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  // Si cerca un carattere sbagliato, invece di confrontare tutto: una foto può essere lunga milioni di caratteri.
  return !/[^A-Za-z0-9+/]/.test(padding ? data.slice(0, -padding) : data)
}
