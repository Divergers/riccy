import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ShareFile } from '../domain/share'
import type { Recipe } from '../domain/types'
import { firstUrl } from '../domain/webImport'
import { deviceLanguage, setLanguage, t } from '../i18n'
import { takeWebIncoming } from '../platform/web'
import type { Platform } from '../platform/types'
import type { Store } from '../state/store'
import { Icon } from './icons'
import { IncomingError } from './Incoming'
import { NewRecipe } from './NewRecipe'
import { Busy, paint, Sheet, ToastBar, type Toast } from './kit'
import { dayOf } from '../storage/folderCopy'
import { RecipeEditor } from './RecipeEditor'
import { RecipeList } from './RecipeList'
import { Received } from './Received'
import { RecipeView } from './RecipeView'
import { Settings } from './Settings'
import { Shopping } from './Shopping'

type Tab = 'recipes' | 'favorites' | 'shopping' | 'settings'
type Screen =
  | { kind: 'tab' }
  | { kind: 'recipe'; id: string }
  | { kind: 'edit'; id: string | null; from: 'tab' | 'recipe'; preset?: Recipe; notice?: string }
  /** Una ricetta ricevuta, da leggere prima di salvarla o scartarla. */
  | { kind: 'received'; file: ShareFile }

export function App({ store, platform }: { store: Store; platform: Platform }) {
  const state = useSyncExternalStore((listener) => store.subscribe(listener), () => store.get())
  const [tab, setTab] = useState<Tab>('recipes')
  const [screen, setScreen] = useState<Screen>({ kind: 'tab' })
  const [toast, setToast] = useState<Toast | null>(null)
  /** Qualcosa arrivato da fuori che non si legge: il messaggio da mostrare. */
  const [incomingError, setIncomingError] = useState<string | null>(null)
  /** Il pannello «Nuova»: null chiuso, '' aperto, un link per importarlo subito (da «Condividi»). */
  const [newSheet, setNewSheet] = useState<string | null>(null)
  const clearToast = useCallback(() => setToast(null), [])
  /** Il promemoria del backup: chiesto all'apertura, se è ora. */
  const [reminder, setReminder] = useState<'ask' | 'saving' | null>(null)
  useEffect(() => {
    if (state.ready) void store.backupDue().then((due) => due && setReminder('ask'))
  }, [state.ready, store])
  const later = () => {
    setReminder(null)
    void store.postponeBackup()
  }
  const exportNow = async () => {
    setReminder('saving')
    await paint()
    try {
      const day = dayOf(new Date())
      const saved = await store.exportBackup(`riccy-backup-${day}.zip`)
      if (saved) setToast({ text: t('Backup salvato') })
      else void store.postponeBackup()
    } catch {
      setToast({ text: t('Backup non salvato. Riprova.') })
    }
    setReminder(null)
  }

  // Lingua, tema e testo: valgono solo per questo dispositivo.
  const { language, theme, textSize, font, reduceMotion } = state.settings
  setLanguage(language === 'auto' ? deviceLanguage() : language)
  // Con il tema «Automatico», se il telefono passa da chiaro a scuro mentre l'app è aperta, si segue subito.
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemDark(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])
  useEffect(() => {
    const root = document.documentElement
    const resolved = theme === 'auto' ? (systemDark ? 'dark' : 'light') : theme
    root.dataset.theme = resolved
    root.dataset.text = textSize
    root.dataset.font = font
    root.dataset.motion = reduceMotion ? 'reduce' : 'full'
    // Le barre (del browser, e su Android quelle di sistema) seguono lo sfondo del tema scelto qui,
    // non la modalità chiara o scura del telefono.
    const bar = getComputedStyle(root).getPropertyValue('--bg').trim() || '#f1ebe2'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar)
    void platform.setSystemBars?.(bar, resolved !== 'light')
  }, [theme, textSize, font, reduceMotion, platform, systemDark])

  // Un file `.ricetta` aperto da WhatsApp o da dentro l'app.
  useEffect(() => {
    const check = async () => {
      const file = takeWebIncoming() ?? (await platform.takeIncoming().catch(() => null))
      if (!file) return
      if (file.kind === 'text') {
        // Un link condiviso da Chrome: si importa la ricetta della pagina.
        const url = firstUrl(file.text)
        if (url) {
          setScreen({ kind: 'tab' })
          setNewSheet(url)
        }
        return
      }
      const parsed = store.readShare(file.text)
      if (parsed.ok) {
        setNewSheet(null)
        setScreen({ kind: 'received', file: parsed.file })
      } else setIncomingError(parsed.message)
    }
    void check()
    window.addEventListener('riccyincoming', check)
    return () => window.removeEventListener('riccyincoming', check)
  }, [platform, store])

  const openRecipe = useCallback((id: string) => setScreen({ kind: 'recipe', id }), [])
  const canPickFolder = platform.name === 'android' || 'showDirectoryPicker' in window

  /*
   * Le scritte della barra restano della grandezza scelta e su una riga. Se una non ci sta (testo
   * grande, telefono stretto, carattere di Android ingrandito) resta scritta solo la voce attiva:
   * le altre tengono l'icona, e il nome resta per chi usa la lettura dello schermo.
   */
  const barRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const bar = barRef.current
    if (!bar) return
    const fit = () => {
      bar.classList.remove('only-active')
      const labels = [...bar.querySelectorAll<HTMLElement>('.bar-label')]
      if (labels.some((label) => label.scrollWidth > label.clientWidth + 1)) bar.classList.add('only-active')
    }
    fit()
    void document.fonts?.ready.then(fit)
    let width = 0
    const observer = new ResizeObserver(([entry]) => {
      if (Math.round(entry.contentRect.width) === width) return
      width = Math.round(entry.contentRect.width)
      fit()
    })
    observer.observe(bar)
    return () => observer.disconnect()
  }, [state.ready, screen.kind, language, textSize, font])

  if (!state.ready) return <div className="loading" />

  const go = (next: Tab) => {
    setTab(next)
    setScreen({ kind: 'tab' })
    window.scrollTo(0, 0)
  }

  let content
  if (screen.kind === 'received') {
    content = (
      <Received
        store={store}
        file={screen.file}
        onDiscard={() => setScreen({ kind: 'tab' })}
        onSaved={(id) => {
          setScreen({ kind: 'recipe', id })
          setToast({ text: t('Ricetta salvata') })
        }}
      />
    )
  } else if (screen.kind === 'recipe') {
    content = (
      <RecipeView
        store={store}
        state={state}
        id={screen.id}
        onBack={() => setScreen({ kind: 'tab' })}
        onEdit={() => setScreen({ kind: 'edit', id: screen.id, from: 'recipe' })}
        onOpen={openRecipe}
        toast={setToast}
      />
    )
  } else if (screen.kind === 'edit') {
    content = (
      <RecipeEditor
        store={store}
        state={state}
        id={screen.id}
        preset={screen.preset}
        notice={screen.notice}
        toast={setToast}
        onDone={(saved) => {
          if (saved) setScreen({ kind: 'recipe', id: saved })
          else if (screen.from === 'recipe' && screen.id) setScreen({ kind: 'recipe', id: screen.id })
          else setScreen({ kind: 'tab' })
        }}
      />
    )
  } else if (tab === 'shopping') {
    content = <Shopping store={store} state={state} onOpen={openRecipe} toast={setToast} />
  } else if (tab === 'settings') {
    content = <Settings store={store} state={state} onOpen={openRecipe} toast={setToast} canPickFolder={canPickFolder} platformName={platform.name} />
  } else {
    content = <RecipeList key={tab} store={store} state={state} favorites={tab === 'favorites'} onOpen={openRecipe} onImportUrl={(url) => setNewSheet(url)} />
  }

  const showBar = screen.kind === 'tab'
  const toBuy = state.snapshot.shopping.filter((item) => !item.checked && !item.deletedAt).length


  return (
    <div className={`app${showBar ? ' with-bar' : ''}`}>
      <main key={screen.kind === 'tab' ? tab : screen.kind === 'received' ? `received-${screen.file.sharedAt}-${screen.file.recipe.title}` : `${screen.kind}-${screen.id ?? ''}`}>{content}</main>
      {showBar && (
        <nav ref={barRef} className="bar" aria-label={t('Sezioni')}>
          <button type="button" className={`bar-btn${tab === 'recipes' ? ' on' : ''}`} aria-current={tab === 'recipes' ? 'page' : undefined} onClick={() => go('recipes')}>
            {/* Chiuso quando non è la scheda attiva, aperto (e pieno) quando lo è. */}
            <Icon name={tab === 'recipes' ? 'bookOpen' : 'book'} filled={tab === 'recipes'} />
            <span className="bar-label">{t('Ricette')}</span>
          </button>
          <button type="button" className={`bar-btn${tab === 'favorites' ? ' on' : ''}`} aria-current={tab === 'favorites' ? 'page' : undefined} onClick={() => go('favorites')}>
            <Icon name="heart" filled={tab === 'favorites'} />
            <span className="bar-label">{t('Preferite')}</span>
          </button>
          {/* Al centro l'unica azione della barra, le altre sono posti. Il + si spiega da solo. */}
          <button type="button" className="bar-btn add" aria-label={t('Nuova ricetta')} onClick={() => setNewSheet('')}>
            <span className="add-circle">
              <Icon name="plus" size={30} />
            </span>
            {/* Invisibili: danno al + la stessa altezza di icona + etichetta degli altri, così il tondo finisce dove finiscono le scritte. */}
            <Icon name="plus" />
            <span className="add-spacer" aria-hidden="true">&nbsp;</span>
          </button>
          <button type="button" className={`bar-btn${tab === 'shopping' ? ' on' : ''}`} aria-current={tab === 'shopping' ? 'page' : undefined} onClick={() => go('shopping')}>
            <span className="bar-icon">
              <Icon name="bag" filled={tab === 'shopping'} />
              {toBuy > 0 && <span className="bar-badge">{toBuy > 99 ? '99+' : toBuy}</span>}
            </span>
            <span className="bar-label">{t('Spesa')}</span>
          </button>
          <button type="button" className={`bar-btn${tab === 'settings' ? ' on' : ''}`} aria-current={tab === 'settings' ? 'page' : undefined} onClick={() => go('settings')}>
            <Icon name="settings" filled={tab === 'settings'} />
            <span className="bar-label">{t('Opzioni')}</span>
          </button>
        </nav>
      )}
      <ToastBar toast={toast} onDone={clearToast} />
      {newSheet !== null && (
        <NewRecipe
          key={newSheet}
          store={store}
          platform={platform}
          startUrl={newSheet || null}
          onClose={() => setNewSheet(null)}
          onWrite={() => {
            setNewSheet(null)
            setScreen({ kind: 'edit', id: null, from: 'tab' })
          }}
          onImported={({ draft, quality }) => {
            setNewSheet(null)
            setScreen({
              kind: 'edit',
              id: null,
              from: 'tab',
              preset: draft,
              notice:
                quality === 'full'
                  ? t('Ecco la ricetta letta dalla pagina. Controlla e correggi quello che serve, poi salva.')
                  : t('La pagina non ha la ricetta completa: ci sono titolo, foto e link. Il resto scrivilo tu.'),
            })
          }}
        />
      )}
      {reminder === 'ask' && screen.kind === 'tab' && newSheet === null && !incomingError && (
        <Sheet title={t('Vuoi salvare un backup completo?')} onClose={later}>
          <p className="sheet-text">{t('Le ricette sono cambiate. Un backup tiene al sicuro ricette e foto.')}</p>
          <div className="sheet-actions">
            <button type="button" className="btn primary wide" onClick={() => void exportNow()}>
              {t('Esporta')}
            </button>
            <button type="button" className="btn ghost wide" onClick={later}>
              {t('Non ora')}
            </button>
          </div>
        </Sheet>
      )}
      {reminder === 'saving' && <Busy text={t('Preparo il backup…')} />}
      {incomingError && <IncomingError message={incomingError} onClose={() => setIncomingError(null)} />}
    </div>
  )
}
