/** Una foto del telefono pesa 3–8 MB: il lato lungo va a 1600 px, JPEG 0,78. Di solito 150–400 KB. */
export async function compressPhoto(file: Blob, longSide = 1600, quality = 0.78): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const scale = Math.min(1, longSide / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Foto non letta')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    const url = canvas.toDataURL('image/jpeg', quality)
    const comma = url.indexOf(',')
    if (comma < 0 || !url.startsWith('data:image/jpeg')) throw new Error('Foto non letta')
    return url.slice(comma + 1)
  } finally {
    bitmap.close()
  }
}

/** Il lato lungo delle miniature: nel riquadro piccolo dell'elenco e nella vista «Grandi». */
export { BIG_THUMB, THUMB } from '../state/store'

export function photoSrc(data: string): string {
  return `data:image/jpeg;base64,${data}`
}

/** Una foto già salvata (base64), rimpicciolita: per l'elenco e per il link «Apri in Riccy», che deve restare corto. */
export async function shrinkPhoto(data: string, longSide = 480, quality = 0.72): Promise<string> {
  const raw = atob(data)
  const bytes = new Uint8Array(raw.length)
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index)
  return compressPhoto(new Blob([bytes], { type: 'image/jpeg' }), longSide, quality)
}
