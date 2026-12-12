export type PlatformName = 'web' | 'android'

/**
 * Qualcosa arrivato da fuori: un file `.ricetta` (WhatsApp, file manager…) già letto come testo,
 * oppure un testo condiviso (di solito il link di una pagina, da Chrome).
 */
export type IncomingFile = { kind: 'file' | 'text'; name: string; text: string }

/** Una pagina web scaricata: il testo HTML e l'indirizzo finale dopo i reindirizzamenti. */
export type WebPage = { html: string; url: string }

export interface Platform {
  name: PlatformName
  /** La cartella condivisa (Drive, ecc.): nome da mostrare, oppure null se non è scelta. */
  currentFolder(): Promise<string | null>
  pickFolder(): Promise<string | null>
  forgetFolder(): Promise<void>
  /** Percorsi relativi alla cartella, con «/» (es. `devices/abc.json`). */
  readText(path: string): Promise<string | null>
  writeText(path: string, contents: string): Promise<void>
  /** Byte in base64 (le foto). */
  readBinary(path: string): Promise<string | null>
  writeBinary(path: string, base64: string): Promise<void>
  /** I nomi dei file dentro una sottocartella. Vuoto se non c'è. */
  list(dir: string): Promise<string[]>
  remove(path: string): Promise<void>
  /** Manda una ricetta: il foglio di condivisione di Android (WhatsApp…) oppure il download nel browser. */
  shareRecipe(fileName: string, contents: string, caption: string, mime: string): Promise<void>
  /** Salva un file dove sceglie la persona. `false` se ha annullato. */
  saveFile(fileName: string, contents: string, mime: string, base64?: boolean): Promise<boolean>
  /** Il file o il testo con cui è stata aperta l'app, una volta sola. */
  takeIncoming(): Promise<IncomingFile | null>
  /**
   * Solo Android: colore delle barre di sistema (stato e navigazione) e delle loro icone, perché
   * seguano il tema scelto in Riccy e non quello del telefono. `dark`: sfondo scuro, icone chiare.
   */
  setSystemBars?(color: string, dark: boolean): Promise<void>
  /** Scarica una pagina di ricette. Lancia un errore se non si raggiunge. */
  fetchPage(url: string): Promise<WebPage>
  /** Scarica un'immagine. Null se non si riesce: la ricetta si importa lo stesso, senza foto. */
  fetchImage(url: string): Promise<Blob | null>
}
