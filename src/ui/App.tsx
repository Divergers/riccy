import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import type { StoredDraft } from '../domain/draft'
import type { ShareFile } from '../domain/share'
import type { Recipe } from '../domain/types'
import { firstUrl } from '../domain/webImport'
import { deviceLanguage, setLanguage, t } from '../i18n'
import { takeWebIncoming } from '../platform/web'
import type { IncomingFile, Platform } from '../platform/types'
import type { Store } from '../state/store'
import { Icon } from './icons'
import { IncomingError } from './Incoming'
import { NewRecipe } from './NewRecipe'
import { Busy, paint, Sheet, ToastBar, type Toast } from './kit'
import { dayOf } from '../storage/folderCopy'
import { RecipeEditor } from './RecipeEditor'
import { RecipeList, type ListMemory } from './RecipeList'
import { Received } from './Received'
import { RecipeView } from './RecipeView'
import { backupToast, Settings } from './Settings'
import { Shopping } from './Shopping'

type Tab = 'recipes' | 'favorites' | 'shopping' | 'settings'
type Screen =
  | { kind: 'tab' }
  | { kind: 'recipe'; id: string }
  | { kind: 'edit'; id: string | null; from: 'tab' | 'recipe'; preset?: Recipe; notice?: string; resume?: StoredDraft }
  /** Una ricetta ricevuta, da leggere prima di salvarla o scartarla. */
  | { kind: 'received'; file: ShareFile }

/** Un nome per ogni schermata: quando cambia, la schermata riparte da capo (da una bozza a una importata, per esempio). */
function keyOf(screen: Screen, tab: Tab): string {
  if (screen.kind === 'tab') return tab
  if (screen.kind === 'received') return `received-${screen.file.sharedAt}-${screen.file.recipe.title}`
  if (screen.kind === 'edit') return `edit-${screen.id ?? screen.resume?.base.id ?? screen.preset?.id ?? ''}`
  return `recipe-${screen.id}`
}

const freshList = (): ListMemory => ({ query: '', categoryId: null })

/**
 * Dove si riparte cambiando schermata: tornando indietro (a una scheda, o alla ricetta dopo la modifica)
 * si ritrova il punto di prima, andando avanti si parte dall'inizio.
 */
function useScrollMemory(key: string, isTab: boolean): RefObject<Map<string, number>> {
  const spots = useRef(new Map<string, number>())
  const current = useRef(key)
  // Si legge qui, mentre sullo schermo c'è ancora la schermata di prima: gli eventi di scorrimento arrivano in ritardo.
  if (current.current !== key) spots.current.set(current.current, window.scrollY)
  useLayoutEffect(() => {
    const before = current.current
    if (before === key) return
    current.current = key
    const back = isTab || before === key.replace('recipe-', 'edit-')
    window.scrollTo(0, back ? spots.current.get(key) ?? 0 : 0)
    if (!back) spots.current.delete(key)
  }, [key, isTab])
  return spots
}

export function App({ store, platform }: { store: Store; platform: Platform }) {
  const state = useSyncExternalStore((listener) => store.subscribe(listener), () => store.get())
  const [tab, setTab] = useState<Tab>('recipes')
  const [screen, setScreen] = useState<Screen>({ kind: 'tab' })
  const [toast, setToast] = useState<Toast | null>(null)
  const screenKey = keyOf(screen, tab)
  const spots = useScrollMemory(screenKey, screen.kind === 'tab')
  /** Ricerca e categoria dell'elenco: restano aprendo una ricetta, si azzerano cambiando scheda. */
  const listMemory = useRef(freshList())
  /** Qualcosa arrivato da fuori che non si legge: il messaggio da mostrare. */
  const [incomingError, setIncomingError] = useState<{ title?: string; message: string } | null>(null)
  /** Il pannello «Nuova»: null chiuso, '' aperto, un link per importarlo subito (da «Condividi»). */
  const [newSheet, setNewSheet] = useState<string | null>(null)
  const clearToast = useCallback(() => setToast(null), [])
  /** Vero mentre nell'editor c'è qualcosa di non salvato. */
  const writing = useRef(false)
  /** Quello che è arrivato da fuori mentre si scriveva, in fila: si apre, uno alla volta, appena si finisce. */
  const [held, setHeld] = useState<{ files: IncomingFile[]; asking: boolean }>({ files: [], asking: false })
  /** Una bozza rimasta a metà: si chiede cosa farne. `next`: dove si stava andando. */
  const [draftSheet, setDraftSheet] = useState<{ next: Screen | null } | null>(null)
  /** Una ricetta importata che aspetta la fine della bozza: si apre subito dopo. */
  const [queued, setQueued] = useState<Screen | null>(null)
  const [showBackup, setShowBackup] = useState(false)
  useEffect(() => {
    if (state.ready && store.savedDraft()) setDraftSheet({ next: null })
  }, [state.ready, store])
  useEffect(() => {
    if (state.saveErrors > 0) setToast({ text: t("Non salvato: il telefono non ha più spazio o l'archivio non risponde. Libera un po' di spazio e riprova."), warn: true })
  }, [state.saveErrors])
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
      const { saved, ...lost } = await store.exportBackup(`riccy-backup-${day}.zip`)
      if (saved) setToast(backupToast(lost))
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
  const deliver = useCallback(
    (file: IncomingFile) => {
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
      } else setIncomingError({ message: parsed.message })
    },
    [store],
  )
  useEffect(() => {
    const check = async () => {
      const file = takeWebIncoming() ?? (await platform.takeIncoming().catch(() => null))
      if (!file) return
      if (file.kind === 'text' && !firstUrl(file.text)) {
        setIncomingError({ title: 'Niente da importare', message: "Nel testo condiviso non c'è un link. Riccy importa una ricetta dal link della sua pagina." })
        return
      }
      if (writing.current) setHeld((now) => ({ files: [...now.files, file], asking: true }))
      else deliver(file)
    }
    void check()
    window.addEventListener('riccyincoming', check)
    return () => window.removeEventListener('riccyincoming', check)
  }, [platform, deliver])
  // La fila di quello che è arrivato: il prossimo si apre quando non c'è altro di aperto da finire.
  useLayoutEffect(() => {
    const [next, ...rest] = held.files
    if (!next || held.asking || queued || incomingError || newSheet !== null) return
    if (screen.kind === 'edit' || screen.kind === 'received' || (draftSheet && store.savedDraft())) return
    setHeld({ files: rest, asking: false })
    deliver(next)
  }, [held, queued, incomingError, newSheet, screen, draftSheet, store, deliver])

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

  if (state.loadFailed) {
    return (
      <div className="app">
        <main>
          <div className="screen load-failed" role="alert">
            <h1 className="brand">{t('Riccy non riesce ad aprire le ricette')}</h1>
            <p>{t('Le ricette non sono state toccate. Riprova; se non basta, chiudi Riccy, riavvia il telefono e riaprilo.')}</p>
            <button type="button" className="btn primary wide" onClick={() => void store.start()}>
              {t('Riprova')}
            </button>
          </div>
        </main>
      </div>
    )
  }
  if (!state.ready) return <div className="loading" />

  /** C'è posto per una bozza sola: se ce n'è una a metà, prima si decide cosa farne. */
  const openEditor = (next: Screen) => {
    if (store.savedDraft()) setDraftSheet({ next })
    else setScreen(next)
  }
  const pending = draftSheet ? store.savedDraft() : null
  /** Quella che si stava aprendo è già stata importata: non va persa. */
  const imported = draftSheet?.next?.kind === 'edit' && draftSheet.next.preset ? draftSheet.next : null

  const go = (next: Tab) => {
    setShowBackup(false)
    spots.current.delete(next)
    if (next !== tab) listMemory.current = freshList()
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
        onEdit={() => openEditor({ kind: 'edit', id: screen.id, from: 'recipe' })}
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
        resume={screen.resume}
        writing={writing}
        toast={setToast}
        onDone={(saved) => {
          if (saved) setScreen({ kind: 'recipe', id: saved })
          else if (screen.from === 'recipe' && screen.id) setScreen({ kind: 'recipe', id: screen.id })
          else setScreen({ kind: 'tab' })
          if (queued) {
            setQueued(null)
            setScreen(queued)
          }
        }}
      />
    )
  } else if (tab === 'shopping') {
    content = <Shopping store={store} state={state} onOpen={openRecipe} toast={setToast} />
  } else if (tab === 'settings') {
    content = <Settings store={store} state={state} onOpen={openRecipe} toast={setToast} canPickFolder={canPickFolder} platformName={platform.name} showBackup={showBackup} />
  } else {
    content = <RecipeList key={tab} store={store} state={state} favorites={tab === 'favorites'} memory={listMemory.current} onOpen={openRecipe} onImportUrl={(url) => setNewSheet(url)} />
  }

  const showBar = screen.kind === 'tab'
  const toBuy = state.snapshot.shopping.filter((item) => !item.checked && !item.deletedAt).length


  return (
    <div className={`app${showBar ? ' with-bar' : ''}`}>
      <main key={screenKey}>{content}</main>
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
            <span className="bar-icon">
              <Icon name="settings" filled={tab === 'settings'} />
              {state.sync.problem && (
                <span className="bar-badge">
                  <span aria-hidden="true">!</span>
                  <span className="sr-only">{t('La copia automatica va controllata')}</span>
                </span>
              )}
            </span>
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
            openEditor({ kind: 'edit', id: null, from: 'tab' })
          }}
          onImported={({ draft, quality }) => {
            setNewSheet(null)
            openEditor({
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
      {held.asking && (
        <Sheet title={t('È arrivata una ricetta')} onClose={() => setHeld({ ...held, asking: false })}>
          <p className="sheet-text">{t('Stai ancora scrivendo. Se continui, quella arrivata si apre appena finisci. Se la apri ora, quello che hai scritto resta come bozza.')}</p>
          <div className="sheet-actions">
            <button type="button" className="btn primary wide" onClick={() => setHeld({ ...held, asking: false })}>
              {t('Continua a scrivere')}
            </button>
            <button
              type="button"
              className="btn ghost wide"
              onClick={() => {
                setHeld({ files: held.files.slice(1), asking: false })
                deliver(held.files[0])
                setDraftSheet({ next: null })
              }}
            >
              {t('Apri quella arrivata')}
            </button>
          </div>
        </Sheet>
      )}
      {state.damaged && !state.damaged.seen && screen.kind === 'tab' && newSheet === null && (
        <Sheet title={t('Le ricette salvate non si leggono')} onClose={() => void store.damagedSeen()}>
          <p className="sheet-text">{t('I dati di Riccy su questo telefono sono rovinati. Non sono stati cancellati: sono da parte, in Opzioni → Backup. Per riavere le ricette, apri un backup.')}</p>
          <div className="sheet-actions">
            <button
              type="button"
              className="btn primary wide"
              onClick={() => {
                void store.damagedSeen()
                go('settings')
                setShowBackup(true)
              }}
            >
              {t('Vai ai backup')}
            </button>
            <button type="button" className="btn ghost wide" onClick={() => void store.damagedSeen()}>
              {t('Chiudi')}
            </button>
          </div>
        </Sheet>
      )}
      {draftSheet && pending && newSheet === null && !incomingError && !(state.damaged && !state.damaged.seen) && (draftSheet.next || screen.kind === 'tab') && (
        <Sheet title={t('Hai una ricetta non finita')} onClose={() => imported ? undefined : setDraftSheet(null)}>
          <p className="sheet-text">
            {pending.draft.title.trim() ? t('«{name}» non è stata salvata.', { name: pending.draft.title.trim() }) : t('È senza titolo e non è stata salvata.')}
            {draftSheet.next && ` ${t('Prima di aprirne un\'altra, scegli cosa farne.')}`}
            {imported && ` ${t('Se continui, quella importata si apre appena finisci.')}`}
          </p>
          <div className="sheet-actions">
            <button
              type="button"
              className="btn primary wide"
              onClick={() => {
                setDraftSheet(null)
                setQueued(imported)
                const known = pending.id !== null && store.recipe(pending.id) !== undefined
                setScreen({ kind: 'edit', id: pending.id, from: known ? 'recipe' : 'tab', resume: pending })
              }}
            >
              {t('Continua a scrivere')}
            </button>
            <button
              type="button"
              className="btn ghost danger wide"
              onClick={() => {
                void store.dropDraft()
                setDraftSheet(null)
                if (draftSheet.next) setScreen(draftSheet.next)
              }}
            >
              {t('Butta la bozza')}
            </button>
            {!draftSheet.next && (
              <button type="button" className="btn ghost wide" onClick={() => setDraftSheet(null)}>
                {t('Non ora')}
              </button>
            )}
          </div>
        </Sheet>
      )}
      {reminder === 'ask' && screen.kind === 'tab' && newSheet === null && !incomingError && !draftSheet && !(state.damaged && !state.damaged.seen) && (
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
      {incomingError && <IncomingError title={incomingError.title} message={incomingError.message} onClose={() => setIncomingError(null)} />}
    </div>
  )
}
