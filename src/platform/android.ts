import { registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core'
import { nativeFetchImage, nativeFetchPage } from './fetch'
import type { IncomingFile, Platform } from './types'

/*
 * Su Android: la cartella è scelta con il selettore di sistema (Storage Access Framework), quindi
 * può stare anche su Google Drive. Il codice nativo è `RiccyPlugin.java`.
 */

interface NativeRiccy {
  pickFolder(): Promise<{ label: string }>
  forgetFolder(): Promise<void>
  currentFolder(): Promise<{ label: string | null }>
  readText(options: { path: string }): Promise<{ text: string | null }>
  writeText(options: { path: string; text: string }): Promise<void>
  readBinary(options: { path: string }): Promise<{ data: string | null }>
  writeBinary(options: { path: string; data: string }): Promise<void>
  list(options: { dir: string }): Promise<{ names: string[] }>
  remove(options: { path: string }): Promise<void>
  shareRecipe(options: { fileName: string; contents: string; caption: string; mime: string }): Promise<void>
  saveFile(options: { fileName: string; contents: string; mime: string; base64?: boolean }): Promise<{ saved: boolean }>
  setBarColor(options: { color: string }): Promise<void>
  takeIncoming(): Promise<{ kind: 'file' | 'text' | null; name: string | null; text: string | null }>
}

const native = registerPlugin<NativeRiccy>('Riccy')

export function androidPlatform(): Platform {
  return {
    name: 'android',
    async currentFolder() {
      return (await native.currentFolder()).label
    },
    async pickFolder() {
      try {
        return (await native.pickFolder()).label
      } catch {
        return null
      }
    },
    forgetFolder: () => native.forgetFolder(),
    async readText(path) {
      return (await native.readText({ path })).text
    },
    writeText: (path, text) => native.writeText({ path, text }),
    async readBinary(path) {
      return (await native.readBinary({ path })).data
    },
    writeBinary: (path, data) => native.writeBinary({ path, data }),
    async list(dir) {
      return (await native.list({ dir })).names ?? []
    },
    remove: (path) => native.remove({ path }),
    shareRecipe: (fileName, contents, caption, mime) => native.shareRecipe({ fileName, contents, caption, mime }),
    async saveFile(fileName, contents, mime, base64) {
      // false = annullato; un errore vero arriva a chi chiama, che lo dice.
      return (await native.saveFile({ fileName, contents, mime, base64 })).saved
    },
    async takeIncoming(): Promise<IncomingFile | null> {
      const result = await native.takeIncoming()
      return result.text ? { kind: result.kind === 'text' ? 'text' : 'file', name: result.name ?? '', text: result.text } : null
    },
    async setSystemBars(color, dark) {
      // Le icone con il comando di Capacitor, che se lo ricorda e lo rimette quando il telefono
      // cambia modalità; lo sfondo con il nostro (sui telefoni dove la barra non è trasparente).
      await SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined)
      await native.setBarColor({ color }).catch(() => undefined)
    },
    fetchPage: nativeFetchPage,
    fetchImage: nativeFetchImage,
  }
}
