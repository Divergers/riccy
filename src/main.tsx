import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import '@fontsource/fraunces/600.css'
import '@fontsource/atkinson-hyperlegible/latin-400.css'
import '@fontsource/atkinson-hyperlegible/latin-700.css'
import '@fontsource/literata/400.css'
import '@fontsource/literata/700.css'
import './app.css'
import { createPlatform } from './platform'
import { indexedStore } from './storage/db'
import { SaveError, Store } from './state/store'
import { App } from './ui/App'
import { handleBack } from './ui/kit'

const platform = createPlatform()
const store = new Store(platform, indexedStore('kv'), indexedStore('photos'), undefined, indexedStore('thumbs'))

// Il dev server può rieseguire questo modulo: si riusa la stessa radice, niente app montata due volte.
const holder = window as Window & { __riccyRoot?: Root }
const root = holder.__riccyRoot ?? createRoot(document.getElementById('root')!)
holder.__riccyRoot = root
root.render(
  <StrictMode>
    <App store={store} platform={platform} />
  </StrictMode>,
)

// Un salvataggio non riuscito è già stato detto a chi usa l'app: non è un errore sfuggito.
window.addEventListener('unhandledrejection', (event) => {
  if (event.reason instanceof SaveError) event.preventDefault()
})

void store.start()

// Copia nella cartella: all'apertura, dopo ogni modifica e, uscendo dall'app, subito quello che
// aspettava di essere raggruppato.
document.addEventListener('visibilitychange', () => {
  void store.copyNow()
})

if (Capacitor.isNativePlatform()) {
  void CapApp.addListener('backButton', () => {
    if (!handleBack()) void CapApp.exitApp()
  })
}
