import type { IncomingFile, Platform, WebPage } from './types'

/** Una cartella finta in memoria: per i test. */
export class MemoryPlatform implements Platform {
  name = 'web' as const
  folder: string | null = null
  reachable = true
  readonly files = new Map<string, string>()
  shared: { fileName: string; contents: string; caption: string; mime: string }[] = []
  incoming: IncomingFile | null = null
  pages = new Map<string, string>()

  private check(): void {
    if (!this.reachable) throw new Error('Cartella non raggiungibile')
  }

  async currentFolder() {
    return this.folder
  }
  async pickFolder() {
    this.folder = 'Prova'
    return this.folder
  }
  async forgetFolder() {
    this.folder = null
  }
  async readText(path: string) {
    this.check()
    return this.files.get(path) ?? null
  }
  async writeText(path: string, contents: string) {
    this.check()
    this.files.set(path, contents)
  }
  async readBinary(path: string) {
    this.check()
    return this.files.get(path) ?? null
  }
  async writeBinary(path: string, data: string) {
    this.check()
    this.files.set(path, data)
  }
  async list(dir: string) {
    this.check()
    const prefix = `${dir}/`
    return [...this.files.keys()].filter((key) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/')).map((key) => key.slice(prefix.length))
  }
  async remove(path: string) {
    this.files.delete(path)
  }
  async shareRecipe(fileName: string, contents: string, caption: string, mime: string) {
    this.shared.push({ fileName, contents, caption, mime })
  }
  async saveFile() {
    return true
  }
  async takeIncoming() {
    const file = this.incoming
    this.incoming = null
    return file
  }
  async fetchPage(url: string): Promise<WebPage> {
    const html = this.pages.get(url)
    if (html == null) throw new Error('Pagina non raggiungibile')
    return { html, url }
  }
  async fetchImage() {
    return null
  }
}
