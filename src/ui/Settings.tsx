import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { CopyFile, RestorePlan } from '../domain/backup'
import { copyText } from '../domain/backupZip'
import { CATEGORY_COLORS, categoryColor, categoryColorId } from '../domain/colors'
import { activeCategories } from '../domain/recipes'
import { trashDeadline } from '../domain/trash'
import { categoryName, dayName, deviceLanguage, language, t } from '../i18n'
import { SaveError, type AppState, type FontChoice, type Language, type Store, type TextSize, type Theme } from '../state/store'
import { DONATE_URL, ISSUES_URL, SOURCE_URL, SPONSOR_URL, VERSION } from '../version'
import { BrandLogo } from './brands'
import { Icon } from './icons'
import { dayOf } from '../storage/folderCopy'
import { Busy, ConfirmDelete, FileButton, paint, Photo, Sheet, type Toast } from './kit'
import { THUMB } from './photo'
import { LIST_VIEWS, ViewPreview } from './RecipeList'

/*
 * Impostazioni: una riga per sezione, chiusa, con icona, nome e il valore
 * di adesso a destra. Si capisce com'è impostata l'app senza aprire niente; la freccia apre la sezione.
 * Niente «+» giallo: il + nell'app vuol dire solo «nuova ricetta». Le sezioni stanno in tre gruppi con un
 * titoletto (tu e l'app, le ricette, Riccy): ogni gruppo è un riquadro con le righe divise da una linea.
 */

/** I temi: Ottanio, Ottanio scuro e Alto contrasto, più Chiaro e Scuro caldi di Riccy. */
const THEMES: { id: Theme; label: string }[] = [
  { id: 'auto', label: 'Automatico' },
  { id: 'light', label: 'Chiaro' },
  { id: 'dark', label: 'Scuro' },
  { id: 'teal', label: 'Ottanio' },
  { id: 'tealDark', label: 'Ottanio scuro' },
  { id: 'highContrast', label: 'Alto contrasto' },
]

/** Cinque grandezze: si tocca una «A», sotto c'è il nome e una riga di anteprima. Niente cursore. */
const SIZES: { value: TextSize; label: string; px: number }[] = [
  { value: 'xsmall', label: 'Molto piccolo', px: 13 },
  { value: 'small', label: 'Piccolo', px: 15.5 },
  { value: 'normal', label: 'Normale', px: 18 },
  { value: 'large', label: 'Grande', px: 21.5 },
  { value: 'xlarge', label: 'Enorme', px: 26 },
]

const FONTS: { value: FontChoice; label: string }[] = [
  { value: 'system', label: 'Del telefono' },
  { value: 'atkinson', label: 'Atkinson' },
  { value: 'literata', label: 'Literata' },
]

/**
 * Le lingue, ognuna scritta nella sua lingua, con la sigla. Niente bandiere: una bandiera è un Paese,
 * non una lingua. Per aggiungerne una basta una riga qui e il suo dizionario in i18n.ts.
 */
const LANGUAGES: { value: Exclude<Language, 'auto'>; name: string; code: string }[] = [
  { value: 'it', name: 'Italiano', code: 'IT' },
  { value: 'en', name: 'English', code: 'EN' },
]

function copyLine(state: AppState): string {
  const copy = state.sync
  if (copy.busy) return t('Salvataggio della copia…')
  if (copy.problem === 'photos') return t('Le ricette sono copiate, qualche foto ancora no. Riccy ci riprova da solo.')
  if (copy.problem === 'broken') return t('Le ricette sono copiate, ma senza la foto di {names}: non si legge più. Puoi sceglierla di nuovo.', { names: titlesOf(copy.lost) })
  if (copy.problem) return t('Impossibile scrivere nella cartella adesso. Qui è tutto salvato.')
  if (!copy.lastOk) return t('La copia si aggiorna a ogni modifica.')
  const time = new Date(copy.lastOk).toLocaleTimeString(language() === 'en' ? 'en-GB' : 'it-IT', { hour: '2-digit', minute: '2-digit' })
  return t('Ultima copia alle {time}.', { time })
}

/** «riccy-2026-12-02.json» → «2 dicembre». */
function backupDay(name: string): string {
  const match = /(\d{4})-(\d{2})-(\d{2})/.exec(name)
  if (!match) return name
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return date.toLocaleDateString(language() === 'en' ? 'en-GB' : 'it-IT', { weekday: 'long', day: 'numeric', month: 'long' })
}

/** L'esito di «Esporta»: se qualche foto è rimasta fuori, dice di quali ricette. */
export function backupToast({ lost, lostVersions }: { lost: string[]; lostVersions: string[] }): Toast {
  if (lost.length > 0) return { text: t('Backup salvato, ma senza la foto di {names}: non si legge più.', { names: titlesOf(lost) }), warn: true }
  if (lostVersions.length > 0) return { text: t('Backup salvato, ma senza la foto di una versione precedente di {names}: non si legge più.', { names: titlesOf(lostVersions) }), warn: true }
  return { text: t('Backup salvato') }
}

/** Al massimo tre titoli: «Riso», «Torta», «Pane»… */
function titlesOf(titles: string[]): string {
  const names = titles.slice(0, 3).map((title) => `«${title || t('Ricetta senza titolo')}»`).join(', ')
  return titles.length > 3 ? `${names}…` : names
}

/** Una sezione: riga chiusa con icona, nome e valore; il corpo si apre con un tocco. */
function Fold({ icon, title, value, warn, children, onOpen, startOpen }: { icon: string; title: string; value?: string; warn?: boolean; children: ReactNode; onOpen?: () => void; startOpen?: boolean }) {
  const box = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (!startOpen || !box.current) return
    box.current.open = true
    box.current.scrollIntoView({ block: 'start' })
  }, [startOpen])
  return (
    <details ref={box} className="fold" onToggle={(event) => (event.currentTarget.open ? onOpen?.() : undefined)}>
      <summary>
        <span className="fold-icon">
          <Icon name={icon} size={20} />
        </span>
        <span className="fold-name">{title}</span>
        {value && <span className={`fold-value${warn ? ' warn' : ''}`}>{value}</span>}
        <span className="fold-toggle" aria-hidden="true" />
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  )
}

/** Interruttore con una riga di spiegazione. */
function Toggle({ on, label, detail, onClick }: { on: boolean; label: string; detail?: string; onClick: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="toggle-row" onClick={onClick}>
      <span className="toggle-text">
        <span className="toggle-label">{label}</span>
        {detail && <span className="help">{detail}</span>}
      </span>
      <span className={`switch${on ? ' on' : ''}`} aria-hidden="true">
        <span className="knob" />
      </span>
    </button>
  )
}

type OpenBackup = { title: string; file: CopyFile; plan: RestorePlan; missing: number }

export function Settings({ store, state, onOpen, toast, canPickFolder, platformName, showBackup }: {
  store: Store
  state: AppState
  onOpen: (id: string) => void
  toast: (toast: Toast) => void
  canPickFolder: boolean
  platformName: 'web' | 'android'
  /** Apre subito la sezione Backup. */
  showBackup?: boolean
}) {
  const settings = state.settings
  const [trash, setTrash] = useState(false)
  /** Le ricette da cancellare per sempre: quelle che c'erano quando si è chiesto. */
  const [emptying, setEmptying] = useState<string[] | null>(null)
  const [editing, setEditing] = useState<{ id: string | null; name: string } | null>(null)
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null)
  const [coloring, setColoring] = useState<{ id: string; name: string } | null>(null)
  const [userName, setUserName] = useState(settings.userName)
  const [backups, setBackups] = useState<string[] | null>(null)
  const [backup, setBackup] = useState<OpenBackup | null>(null)
  const [working, setWorking] = useState<string | null>(null)
  /** Un lavoro sul backup con l'avviso di attesa. */
  const wait = async (message: string, job: () => Promise<void>) => {
    setWorking(message)
    await paint()
    try {
      await job()
    } finally {
      setWorking(null)
    }
  }
  const failed = (reason: unknown) => {
    // Un salvataggio non riuscito lo dice già l'app.
    if (!(reason instanceof SaveError)) toast({ text: t('Non riuscito. Riprova.'), warn: true })
  }
  const categories = activeCategories(state.snapshot.categories)
  const trashed = state.snapshot.recipes.filter((item) => item.deletedAt).sort((a, b) => ((a.deletedAt ?? '') < (b.deletedAt ?? '') ? 1 : -1))
  const themeLabel = t(THEMES.find((theme) => theme.id === settings.theme)?.label ?? '')
  const sizeLabel = t(SIZES.find((size) => size.value === settings.textSize)?.label ?? '')
  const languageName = (value: string) => LANGUAGES.find((item) => item.value === value)?.name ?? value
  const languageValue = settings.language === 'auto' ? `${t('Automatica')} · ${languageName(deviceLanguage())}` : languageName(settings.language)

  // I backup della cartella si leggono quando si apre la sezione, e di nuovo se cambia la cartella.
  const loadBackups = () => void store.folderBackups().then(setBackups)
  useEffect(() => {
    if (backups !== null) loadBackups()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.sync.folder])

  const openBackup = (title: string, source: () => Promise<{ text: string } | { folder: string }>) =>
    void wait(t('Apro il backup…'), async () => {
      const result = await store.readBackup(await source())
      if (!result.ok) toast({ text: t(result.message) })
      else setBackup({ title, file: result.file, plan: store.previewRestore(result.file), missing: result.missing })
    }).catch(failed)

  const restoreAll = (file: CopyFile) =>
    void wait(t('Ripristino in corso…'), async () => {
      await store.restoreBackup(file)
      setBackup(null)
      toast({ text: t('Fatto: le ricette sono come nel backup.') })
    }).catch(failed)

  return (
    <div className="screen settings">
      <header className="top">
        <h1 className="brand">{t('Impostazioni')}</h1>
      </header>

      <section className="fold-group" aria-label={t("Tu e l'app")}>
        <h2 className="fold-group-title">{t("Tu e l'app")}</h2>
        <div className="fold-box">
      <Fold icon="user" title={t('Tu')} value={settings.userName}>
        <label className="field">
          <span className="label">{t('Il tuo nome, se vuoi')}</span>
          <input
            value={userName}
            maxLength={40}
            autoComplete="given-name"
            onChange={(event) => setUserName(event.target.value)}
            onBlur={() => {
              const clean = userName.trim().slice(0, 40)
              setUserName(clean)
              if (clean !== settings.userName) void store.updateSettings({ userName: clean })
            }}
          />
          <span className="help">{t('Compare nel titolo: «Le ricette di …».')}</span>
        </label>
      </Fold>

      <Fold icon="palette" title={t('Aspetto')} value={`${themeLabel} · ${sizeLabel}`}>
        <span className="label">{t('Tema')}</span>
        <div className="themes" role="radiogroup" aria-label={t('Tema')}>
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              role="radio"
              aria-checked={settings.theme === theme.id}
              className={`theme-swatch${settings.theme === theme.id ? ' on' : ''}`}
              onClick={() => void store.updateSettings({ theme: theme.id })}
            >
              <span className={`swatch-box swatch-${theme.id}`} aria-hidden="true">
                <span className="swatch-card" />
                <span className="swatch-dot" />
              </span>
              <span className="swatch-label">{t(theme.label)}</span>
            </button>
          ))}
        </div>

        <span className="label">{t('Grandezza del testo')}</span>
        <div className="tiles" role="radiogroup" aria-label={t('Grandezza del testo')}>
          {SIZES.map((size) => (
            <button
              key={size.value}
              type="button"
              role="radio"
              aria-checked={settings.textSize === size.value}
              aria-label={t(size.label)}
              className={`tile-btn${settings.textSize === size.value ? ' on' : ''}`}
              style={{ fontSize: size.px }}
              onClick={() => void store.updateSettings({ textSize: size.value })}
            >
              A
            </button>
          ))}
        </div>
        <p className="size-name">{sizeLabel}</p>
        <p className="size-preview">{t('Torta di mele della nonna: 200 g di farina, 3 uova e 3 mele.')}</p>

        <span className="label">{t('Elenco delle ricette')}</span>
        <div className="view-pick" role="radiogroup" aria-label={t('Elenco delle ricette')}>
          {LIST_VIEWS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={settings.listView === option.value}
              className={`view-pick-item${settings.listView === option.value ? ' on' : ''}`}
              onClick={() => void store.updateSettings({ listView: option.value })}
            >
              <ViewPreview view={option.value} />
              <span>{t(option.label)}</span>
            </button>
          ))}
        </div>

        <span className="label">{t('Carattere')}</span>
        <div className="segmented fonts" role="radiogroup" aria-label={t('Carattere')}>
          {FONTS.map((font) => (
            <button
              key={font.value}
              type="button"
              role="radio"
              aria-checked={settings.font === font.value}
              className={`segment font-${font.value}${settings.font === font.value ? ' on' : ''}`}
              onClick={() => void store.updateSettings({ font: font.value })}
            >
              {t(font.label)}
            </button>
          ))}
        </div>
        <Toggle
          on={settings.reduceMotion}
          label={t('Riduci animazioni')}
          detail={t('Pannelli e avvisi compaiono senza movimento.')}
          onClick={() => void store.updateSettings({ reduceMotion: !settings.reduceMotion })}
        />
      </Fold>

      <Fold icon="globe" title={t('Lingua')} value={languageValue}>
        {/* Tasti quadrati come quelli della grandezza del testo: AUTO, poi una sigla per lingua; il nome sotto. */}
        <div className="tiles" role="radiogroup" aria-label={t('Lingua')}>
          <button
            type="button"
            role="radio"
            aria-checked={settings.language === 'auto'}
            aria-label={t('Automatica')}
            className={`tile-btn${settings.language === 'auto' ? ' on' : ''}`}
            onClick={() => void store.updateSettings({ language: 'auto' })}
          >
            <Icon name="globe" size={18} />
            <span className="tile-small">AUTO</span>
          </button>
          {LANGUAGES.map((item) => (
            <button
              key={item.value}
              type="button"
              role="radio"
              aria-checked={settings.language === item.value}
              aria-label={item.name}
              lang={item.value}
              className={`tile-btn${settings.language === item.value ? ' on' : ''}`}
              onClick={() => void store.updateSettings({ language: item.value })}
            >
              {item.code}
            </button>
          ))}
        </div>
        <p className="size-name">{languageValue}</p>
      </Fold>

        </div>
      </section>

      <section className="fold-group" aria-label={t('Le tue ricette')}>
        <h2 className="fold-group-title">{t('Le tue ricette')}</h2>
        <div className="fold-box">
      <Fold icon="tag" title={t('Categorie')} value={String(categories.length)}>
        <ul className="manage">
          {categories.map((item, index) => (
            <li key={item.id}>
              <button
                type="button"
                className="cat-color"
                style={{ background: categoryColor(item) }}
                aria-label={t('Colore di «{name}»', { name: categoryName(item) })}
                onClick={() => setColoring({ id: item.id, name: categoryName(item) })}
              />
              <span className="manage-name">{categoryName(item)}</span>
              <button type="button" className="icon-btn small" aria-label={t('Sposta su')} disabled={index === 0} onClick={() => void store.moveCategory(item.id, -1)}>
                <Icon name="up" size={18} />
              </button>
              <button type="button" className="icon-btn small" aria-label={t('Sposta giù')} disabled={index === categories.length - 1} onClick={() => void store.moveCategory(item.id, 1)}>
                <Icon name="down" size={18} />
              </button>
              <button type="button" className="icon-btn small" aria-label={t('Rinomina')} onClick={() => setEditing({ id: item.id, name: categoryName(item) })}>
                <Icon name="edit" size={18} />
              </button>
              <button type="button" className="icon-btn small" aria-label={t('Elimina')} onClick={() => setRemoving({ id: item.id, name: categoryName(item) })}>
                <Icon name="trash" size={18} />
              </button>
            </li>
          ))}
        </ul>
        <div className="fold-actions one">
          <button type="button" className="btn ghost" onClick={() => setEditing({ id: null, name: '' })}>
            <Icon name="plus" size={18} />
            {t('Nuova categoria')}
          </button>
        </div>
      </Fold>

      <Fold icon="trash" title={t('Cestino')} value={String(trashed.length)}>
        <p className="help">{t('Le ricette restano qui 30 giorni, poi si cancellano per sempre. Prima puoi ripristinarle.')}</p>
        <div className="fold-actions one">
          <button type="button" className="btn ghost" onClick={() => setTrash(true)}>
            <Icon name="trash" size={18} />
            {t('Apri il cestino')}
          </button>
        </div>
      </Fold>

      <Fold icon="archive" title={t('Backup')} onOpen={loadBackups} startOpen={showBackup} value={state.sync.problem ? t('Da controllare') : undefined} warn={Boolean(state.sync.problem)}>
        <p className="help">{t('Una copia di tutte le ricette: per tornare indietro o passare a un altro telefono.')}</p>
        {state.damaged && (
          <>
            <p className="status warn">{t('Qui ci sono dati rovinati messi da parte. Puoi salvarli in un file: chi sa farlo può provare a recuperare le ricette.')}</p>
            <div className="fold-actions one">
              <button type="button" className="btn ghost" onClick={() => void store.saveDamaged().catch(failed)}>
                <Icon name="exportFile" size={18} />
                {t('Salva i dati rovinati')}
              </button>
            </div>
          </>
        )}
        <span className="label">{t('Copia automatica')}</span>
        <p className="help">{t('Consigliata una cartella di questo telefono: su Google Drive i file possono comparire in ritardo.')}</p>
        {state.sync.folder ? (
          <>
            <p className={`status${state.sync.problem ? ' warn' : ''}`}>
              {state.sync.folder} · {copyLine(state)}
            </p>
            <div className="fold-actions">
              {canPickFolder && (
                <button type="button" className="btn ghost" onClick={() => void store.pickFolder().then(loadBackups)}>
                  <Icon name="folder" size={18} />
                  {t('Cambia')}
                </button>
              )}
              <button type="button" className="btn ghost" onClick={() => void store.forgetFolder()}>
                <Icon name="unlink" size={18} />
                {t('Scollega')}
              </button>
            </div>
            {backups === null ? (
              <p className="help">{t('Ricerca dei backup…')}</p>
            ) : backups.length === 0 ? (
              <p className="help">{t('Ancora nessuna copia: arriva con la prima ricetta.')}</p>
            ) : (
              <ul className="manage">
                {backups.map((name) => (
                  <li key={name}>
                    <span className="manage-name">{backupDay(name)}</span>
                    <button type="button" className="btn ghost small" onClick={() => openBackup(backupDay(name), async () => ({ folder: name }))}>
                      {t('Apri')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <p className="status warn">{t('Le ricette sono solo su questo telefono.')}</p>
            {canPickFolder ? (
              <div className="fold-actions one">
                <button type="button" className="btn primary" onClick={() => void store.pickFolder().then(loadBackups)}>
                  <Icon name="folder" size={18} />
                  {t('Scegli dove salvare')}
                </button>
              </div>
            ) : (
              <p className="help">{t('Il browser non permette di scegliere una cartella. Usa Chrome o Edge.')}</p>
            )}
          </>
        )}
        <span className="label">{t('Per passare a un altro telefono')}</span>
        <div className="fold-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              const day = dayOf(new Date())
              void wait(t('Preparo il backup…'), async () => {
                const { saved, ...lost } = await store.exportBackup(`riccy-backup-${day}.zip`)
                if (saved) toast(backupToast(lost))
              }).catch(() => toast({ text: t('Backup non salvato. Riprova.'), warn: true }))
            }}
          >
            <Icon name="exportFile" size={18} />
            {t('Esporta')}
          </button>
          <FileButton
            accept={platformName === 'android' ? '*/*' : '.zip,.json'}
            className="btn ghost"
            onFile={(file) => openBackup(backupDay(file.name), async () => ({ text: copyText(new Uint8Array(await file.arrayBuffer())) }))}
          >
            <Icon name="importFile" size={18} />
            {t('Importa')}
          </FileButton>
        </div>
        <Toggle
          on={settings.backupReminder}
          label={t('Promemoria backup')}
          detail={t('Se le ricette sono cambiate, dopo 7 giorni Riccy propone di esportarle.')}
          onClick={() => void store.updateSettings({ backupReminder: !settings.backupReminder })}
        />
      </Fold>

        </div>
      </section>

      <section className="fold-group" aria-label={t('Su Riccy')}>
        <h2 className="fold-group-title">{t('Su Riccy')}</h2>
        <div className="fold-box">
      <Fold icon="lock" title={t('Privacy')}>
        <ul className="privacy">
          <li>{t('Nessun account, nessun server nostro, nessuna statistica: Riccy non manda niente a noi.')}</li>
          <li>{t('Le ricette stanno sul telefono. Se scegli una cartella per la copia automatica, ricette, foto e impostazioni vanno anche lì, non cifrate: se la cartella è su Google Drive, Google le può leggere.')}</li>
          <li>{t('Quando importi una ricetta da un sito, Riccy apre quella pagina come farebbe Chrome sul telefono: il sito vede il tuo indirizzo internet, come quando lo visiti.')}</li>
          <li>{t('Quando mandi una ricetta, la pagina con la foto va a chi scegli tu, per esempio su WhatsApp.')}</li>
          <li>{t('Il backup automatico di Android è spento: i tuoi dati non finiscono in copie che non controlli.')}</li>
        </ul>
      </Fold>

      <Fold icon="info" title={t('Informazioni')} value={VERSION}>
        <p className="panel-text">{t('Riccy {v}. Le tue ricette, sul tuo telefono. Nessun account, nessun server.', { v: VERSION })}</p>
        {/* I link si aprono nel browser del telefono, solo quando si toccano. */}
        <div className="support">
          <p className="help">{t('Riccy è gratis e senza pubblicità. Se ti è utile, puoi offrire un caffè.')}</p>
          <a className="btn wide brand-liberapay" href={DONATE_URL} target="_blank" rel="noreferrer noopener">
            <BrandLogo name="liberapay" />
            {t('Dona con Liberapay')}
          </a>
          <a className="btn wide brand-github" href={SPONSOR_URL} target="_blank" rel="noreferrer noopener">
            <BrandLogo name="github" />
            {t('Sponsor su GitHub')}
          </a>
        </div>
        <ul className="info-links">
          <li>
            <a href={SOURCE_URL} target="_blank" rel="noreferrer noopener">
              <Icon name="link" size={20} />
              <span className="info-link-text">
                <span>{t('Codice sorgente')}</span>
                <span className="help">github.com/Divergers/riccy</span>
              </span>
            </a>
          </li>
          <li>
            <a href={ISSUES_URL} target="_blank" rel="noreferrer noopener">
              <Icon name="info" size={20} />
              <span className="info-link-text">
                <span>{t('Segnala un problema')}</span>
                <span className="help">{t('Su GitHub, nelle segnalazioni')}</span>
              </span>
            </a>
          </li>
        </ul>
        <p className="help">{t("Riccy è software libero, con licenza GPL-3.0 o successive. Il nome e l'icona di Riccy non sono liberi: chi ne fa una copia deve cambiarli.")}</p>
        <p className="help">{t('Caratteri: Fraunces, Atkinson Hyperlegible e Literata (licenza SIL Open Font). Fatto con React e Capacitor (licenza MIT).')}</p>
      </Fold>
        </div>
      </section>


      {trash && (
        <Sheet title={t('Cestino')} onClose={() => setTrash(false)}>
          {trashed.length === 0 ? (
            <p className="sheet-text muted">{t('Il cestino è vuoto.')}</p>
          ) : (
            <ul className="cards compact">
              {trashed.map((recipe) => {
                const deadline = trashDeadline(recipe, state.trashSince)
                return (
                <li key={recipe.id} className="trash-row">
                  <button type="button" className="card" onClick={() => { setTrash(false); onOpen(recipe.id) }}>
                    <Photo store={store} name={recipe.photo} className="thumb" size={THUMB} version={state.photoVersion} title={recipe.title} color={categoryColor(categories.find((item) => item.id === recipe.categoryId))} />
                    <span className="card-text">
                      <span className="card-title">{recipe.title || t('Ricetta senza titolo')}</span>
                      {deadline && <span className="card-meta">{t('Si cancella dopo {day}', { day: dayName(deadline) })}</span>}
                    </span>
                  </button>
                  <button type="button" className="btn small" onClick={() => void store.restoreRecipe(recipe.id)}>
                    {t('Ripristina')}
                  </button>
                </li>
                )
              })}
            </ul>
          )}
          {trashed.length > 0 && (
            <div className="sheet-actions">
              <button type="button" className="btn ghost danger wide" onClick={() => { setTrash(false); setEmptying(trashed.map((recipe) => recipe.id)) }}>
                <Icon name="trash" size={18} />
                {t('Svuota il cestino')}
              </button>
            </div>
          )}
        </Sheet>
      )}

      {emptying && (
        <ConfirmDelete
          title={t('Svuotare il cestino?')}
          text={emptying.length === 1 ? t('1 ricetta e le sue versioni precedenti si cancellano da questo telefono. Non si può annullare.') : t('{n} ricette e le loro versioni precedenti si cancellano da questo telefono. Non si può annullare.', { n: emptying.length })}
          action={t('Svuota il cestino')}
          onClose={() => setEmptying(null)}
          onConfirm={() => {
            setEmptying(null)
            void store.deleteForever(emptying).then(() => toast({ text: t('Cestino svuotato') }), failed)
          }}
        />
      )}

      {working && <Busy text={working} />}

      {backup && (
        <Sheet title={t('Backup di {day}', { day: backup.title })} onClose={() => setBackup(null)}>
          <p className="sheet-text">
            {(() => {
              const n = backup.file.snapshot.recipes.filter((item) => !item.deletedAt).length
              return n === 1 ? t('1 ricetta in questo backup.') : t('{n} ricette in questo backup.', { n })
            })()}
          </p>
          {backup.missing > 0 && (
            <p className="status warn">
              {state.sync.folder
                ? t('Foto che ora non si trovano nella cartella: {n}. Riprova tra poco.', { n: backup.missing })
                : t('Foto che ora non si trovano: {n}. Per averle, collega la cartella del backup e usa Apri.', { n: backup.missing })}
            </p>
          )}
          {state.snapshot.recipes.length === 0 ? (
            // App vuota: niente da confrontare, un tasto solo.
            <div className="restore-choice">
              <button type="button" className="btn primary wide" onClick={() => restoreAll(backup.file)}>
                <Icon name="history" size={18} />
                {t('Ripristina')}
              </button>
            </div>
          ) : (
            <>
              <div className="restore-choice">
                <strong>{t('Aggiungi quelle che mancano')}</strong>
                <p className="help">{t('Aggiunge le ricette che qui non ci sono. Se il backup ha una versione più recente di una ricetta, aggiorna quella e tiene la tua tra le versioni precedenti.')}</p>
                <button
                  type="button"
                  className="btn primary wide"
                  onClick={() =>
                    void wait(t('Ripristino in corso…'), async () => {
                      const result = await store.recoverBackup(backup.file)
                      setBackup(null)
                      const done = result.added + result.updated === 0 ? t('Nel backup non c\'era niente da recuperare.') : t('Recuperate: {a} nuove, {u} aggiornate.', { a: result.added, u: result.updated })
                      const trash = result.inTrash ? ` ${t('Nel tuo cestino, da dove puoi ripristinarle: {n}.', { n: result.inTrash })}` : ''
                      const gone = result.gone ? ` ${t('Eliminate per sempre, quindi non aggiunte: {n}.', { n: result.gone })}` : ''
                      toast({ text: done + trash + gone, warn: result.inTrash + result.gone > 0 })
                    }).catch(failed)
                  }
                >
                  <Icon name="importFile" size={18} />
                  {t('Aggiungi')}
                </button>
              </div>
              <div className="restore-choice">
                <strong>{t('Sostituisci con il backup')}</strong>
                <p className="help">
                  {backup.plan.trashed + backup.plan.reverted + backup.plan.added === 0
                    ? t('Le tue ricette sono già uguali a questo backup.')
                    : [
                        t('Le tue ricette diventano quelle del backup.'),
                        backup.plan.trashed ? t('Vanno nel cestino: {n}.', { n: backup.plan.trashed }) : '',
                        backup.plan.reverted ? t('Tornano alla versione del backup: {n}.', { n: backup.plan.reverted }) : '',
                        backup.plan.added ? t('Si aggiungono: {n}.', { n: backup.plan.added }) : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                </p>
                <button
                  type="button"
                  className="btn ghost wide"
                  disabled={backup.plan.trashed + backup.plan.reverted + backup.plan.added === 0}
                  onClick={() => restoreAll(backup.file)}
                >
                  <Icon name="history" size={18} />
                  {t('Sostituisci')}
                </button>
              </div>
            </>
          )}
        </Sheet>
      )}

      {editing && (
        <Sheet title={editing.id ? t('Rinomina') : t('Nuova categoria')} onClose={() => setEditing(null)}>
          <form
            className="sheet-form"
            onSubmit={(event) => {
              event.preventDefault()
              const done = editing.id ? store.renameCategory(editing.id, editing.name) : store.addCategory(editing.name)
              void Promise.resolve(done).then(() => setEditing(null))
            }}
          >
            <input autoFocus value={editing.name} aria-label={t('Nome della categoria')} placeholder={t('Nome della categoria')} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
            <button type="submit" className="btn primary" disabled={!editing.name.trim()}>
              {editing.id ? t('Salva') : t('Aggiungi')}
            </button>
          </form>
        </Sheet>
      )}

      {coloring && (
        <Sheet title={t('Colore di «{name}»', { name: coloring.name })} onClose={() => setColoring(null)}>
          <p className="sheet-text muted">{t("Le ricette senza foto di questa categoria hanno l'iniziale su questo colore.")}</p>
          <div className="color-pick" role="radiogroup" aria-label={t('Colore')}>
            {CATEGORY_COLORS.map((color) => {
              const current = state.snapshot.categories.find((item) => item.id === coloring.id)
              const on = current ? categoryColorId(current) === color.id : false
              return (
                <button
                  key={color.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={t(color.label)}
                  className={`color-swatch${on ? ' on' : ''}`}
                  onClick={() => void store.setCategoryColor(coloring.id, color.id).then(() => setColoring(null))}
                >
                  <span className="color-dot" style={{ background: color.hex }}>
                    {coloring.name.trim().charAt(0).toUpperCase()}
                  </span>
                </button>
              )
            })}
          </div>
        </Sheet>
      )}

      {removing && (
        <Sheet title={t('Elimina')} onClose={() => setRemoving(null)}>
          <p className="sheet-text">{t('Eliminare «{name}»? Le sue ricette restano, senza categoria.', { name: removing.name })}</p>
          <div className="sheet-actions">
            <button type="button" className="btn danger wide" onClick={() => void store.deleteCategory(removing.id).then(() => setRemoving(null))}>
              {t('Elimina')}
            </button>
            <button type="button" className="btn ghost wide" onClick={() => setRemoving(null)}>
              {t('Annulla')}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
