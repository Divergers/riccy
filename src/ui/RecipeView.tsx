import { useEffect, useState } from 'react'
import { formatMinutes, isGroupLine, totalMinutes } from '../domain/recipes'
import { trashDeadline } from '../domain/trash'
import { shoppingChoices, type ShoppingChoice } from '../domain/shopping'
import { categoryName, dayName, language, t } from '../i18n'
import type { AppState, Store } from '../state/store'
import { Icon } from './icons'
import { ConfirmDelete, once, Photo, Sheet, useBack, type Toast } from './kit'
import { shrinkPhoto } from './photo'

type WakeLock = { release(): Promise<void> }
type WakeNavigator = Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLock> } }

/** «Schermo acceso» mentre si cucina: Screen Wake Lock, dove il WebView lo permette. */
function useWakeLock(on: boolean): boolean {
  const supported = typeof navigator !== 'undefined' && Boolean((navigator as WakeNavigator).wakeLock)
  useEffect(() => {
    if (!on || !supported) return
    let lock: WakeLock | null = null
    let alive = true
    const take = () => {
      void (navigator as WakeNavigator).wakeLock!.request('screen').then((value) => {
        if (alive) lock = value
        else void value.release()
      }).catch(() => undefined)
    }
    take()
    // Il blocco si perde quando l'app va in secondo piano: si riprende al ritorno.
    const onVisible = () => {
      if (document.visibilityState === 'visible') take()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release()
    }
  }, [on, supported])
  return supported
}

export function RecipeView({ store, state, id, onBack, onEdit, onOpen, toast }: {
  store: Store
  state: AppState
  id: string
  onBack: () => void
  onEdit: () => void
  onOpen: (id: string) => void
  toast: (toast: Toast) => void
}) {
  const recipe = state.snapshot.recipes.find((item) => item.id === id)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [awake, setAwake] = useState(false)
  const [versions, setVersions] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [shopping, setShopping] = useState<ShoppingChoice[] | null>(null)
  const wakeSupported = useWakeLock(awake)
  useBack(onBack)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  if (!recipe) {
    return (
      <div className="screen">
        <header className="top">
          <button type="button" className="icon-btn" aria-label={t('Indietro')} onClick={onBack}>
            <Icon name="back" />
          </button>
        </header>
        <div className="empty small">
          <p>{t('Nessuna ricetta trovata.')}</p>
        </div>
      </div>
    )
  }

  const category = recipe.categoryId ? state.snapshot.categories.find((item) => item.id === recipe.categoryId && !item.deletedAt) : undefined
  const total = totalMinutes(recipe)
  const deadline = trashDeadline(recipe, state.trashSince)
  const tick = (key: string) => {
    setTicked((current) => {
      const next = new Set(current)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }
  const history = state.history[recipe.id] ?? []
  let stepNumber = 0

  // Si manda una pagina .html: chi non ha Riccy la legge nel browser, chi ce l'ha tocca «Apri in Riccy».
  const share = () => {
    void store.shareRecipe(recipe.id, shareLabels(), (data) => shrinkPhoto(data))
  }

  return (
    <div className={`screen recipe${recipe.photo ? ' has-cover' : ''}`}>
      {/*
        Con la foto, i bottoni galleggiano sopra l'immagine; senza, stanno su una barra normale.
        Appena si scorre la barra prende una linea sotto: il testo sparisce dietro un bordo netto, non sotto le icone.
      */}
      <header className={`top floating${scrolled ? ' scrolled' : ''}`}>
        <button type="button" className="icon-btn" aria-label={t('Indietro')} onClick={onBack}>
          <Icon name="back" />
        </button>
        <span className="spacer" />
        <button
          type="button"
          className={`icon-btn${recipe.favorite ? ' heart-on' : ''}`}
          aria-label={recipe.favorite ? t('Togli dalle preferite') : t('Aggiungi alle preferite')}
          aria-pressed={recipe.favorite}
          onClick={() => void store.toggleFavorite(recipe.id)}
        >
          <Icon name="heart" filled={recipe.favorite} />
        </button>
        <button type="button" className="icon-btn" aria-label={t('Condividi')} onClick={share}>
          <Icon name="share" />
        </button>
        <button type="button" className="icon-btn" aria-label={t('Modifica')} onClick={onEdit}>
          <Icon name="edit" />
        </button>
      </header>

      {recipe.photo && <Photo store={store} name={recipe.photo} className="cover" version={state.photoVersion} />}

      <div className="recipe-body">
        {recipe.deletedAt && (
          <div className="notice">
            <span>{deadline ? t('Questa ricetta è nel cestino. Si cancella dopo {day}.', { day: dayName(deadline) }) : t('Questa ricetta è nel cestino.')}</span>
            <button type="button" className="btn small" onClick={() => void store.restoreRecipe(recipe.id)}>
              {t('Ripristina')}
            </button>
          </div>
        )}
        {category && <p className="eyebrow">{categoryName(category)}</p>}
        <h1 className="recipe-title">{recipe.title || t('Ricetta senza titolo')}</h1>

        {(total || recipe.servings) && (
          <div className="facts">
            {recipe.servings && (
              <div className="fact">
                <Icon name="people" size={20} />
                <span className="fact-value">{recipe.servings}</span>
                <span className="fact-label">{t('Porzioni')}</span>
              </div>
            )}
            {recipe.prepMinutes != null && recipe.prepMinutes > 0 && (
              <div className="fact">
                <Icon name="clock" size={20} />
                <span className="fact-value">{formatMinutes(recipe.prepMinutes)}</span>
                <span className="fact-label">{t('Preparazione|tempo')}</span>
              </div>
            )}
            {recipe.cookMinutes != null && recipe.cookMinutes > 0 && (
              <div className="fact">
                <Icon name="pot" size={20} />
                <span className="fact-value">{formatMinutes(recipe.cookMinutes)}</span>
                <span className="fact-label">{t('Cottura')}</span>
              </div>
            )}
          </div>
        )}

        {recipe.description && <p className="description">{recipe.description}</p>}

        {recipe.tags.length > 0 && (
          <div className="tags">
            {recipe.tags.map((tag) => (
              <span key={tag} className="tag">
                #{tag}
              </span>
            ))}
          </div>
        )}

        {(recipe.ingredients.length > 0 || recipe.steps.length > 0) && (
          <div className="cooking-bar">
            <p className="hint">{t('Tocca un ingrediente o un passaggio per spuntarlo mentre cucini.')}</p>
            {wakeSupported && (
              <button type="button" className={`chip small${awake ? ' on' : ''}`} aria-pressed={awake} onClick={() => setAwake(!awake)}>
                <Icon name="sun" size={16} />
                {t('Schermo acceso')}
              </button>
            )}
          </div>
        )}

        {recipe.ingredients.length > 0 && (
          <section>
            <h2 className="section-title">
              {t('Ingredienti')}
              <span className="section-count">{recipe.ingredients.filter((line) => !isGroupLine(line)).length}</span>
            </h2>
            <ul className="ingredients">
              {recipe.ingredients.map((line, index) =>
                isGroupLine(line) ? (
                  <li key={index} className="group">
                    {line.trim().slice(0, -1)}
                  </li>
                ) : (
                  <li key={index}>
                    <button type="button" role="checkbox" aria-checked={ticked.has(`i${index}`)} className={`line${ticked.has(`i${index}`) ? ' done' : ''}`} onClick={() => tick(`i${index}`)}>
                      <span className="dot" />
                      {line}
                    </button>
                  </li>
                ),
              )}
            </ul>
            <button type="button" className="btn primary wide shop-add" onClick={() => setShopping(shoppingChoices(recipe, state.snapshot.shopping))}>
              <Icon name="bag" size={18} />
              {t('Aggiungi alla spesa')}
            </button>
          </section>
        )}

        {recipe.steps.length > 0 && (
          <section>
            <h2 className="section-title">
              {t('Preparazione')}
              <span className="section-count">{recipe.steps.length}</span>
            </h2>
            <ol className="steps">
              {recipe.steps.map((step, index) => {
                stepNumber += 1
                return (
                  <li key={index}>
                    <button type="button" role="checkbox" aria-checked={ticked.has(`s${index}`)} className={`line step${ticked.has(`s${index}`) ? ' done' : ''}`} onClick={() => tick(`s${index}`)}>
                      <span className="step-no">{stepNumber}</span>
                      <span className="step-text">{step}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </section>
        )}

        {recipe.sourceUrl && /^https?:\/\//i.test(recipe.sourceUrl) && (
          <p className="source">
            <Icon name="link" size={18} />
            <a href={recipe.sourceUrl} target="_blank" rel="noreferrer noopener">
              {t('Fonte')}: {hostOf(recipe.sourceUrl)}
            </a>
          </p>
        )}

        <div className="recipe-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() =>
              once('duplicate', () => store.duplicateRecipe(recipe.id, t('copia')).then((copy) => {
                if (copy) {
                  toast({ text: t('Ricetta duplicata') })
                  onOpen(copy)
                }
              }))
            }
          >
            <Icon name="copy" size={18} />
            {t('Duplica')}
          </button>
          <button type="button" className="btn ghost" onClick={() => setVersions(true)}>
            <Icon name="history" size={18} />
            {t('Versioni precedenti')}
            {history.length > 0 && <span className="badge">{history.length}</span>}
          </button>
          {recipe.deletedAt ? (
            <button type="button" className="btn ghost danger" onClick={() => setDeleting(true)}>
              <Icon name="trash" size={18} />
              {t('Elimina per sempre')}
            </button>
          ) : (
            <button
              type="button"
              className="btn ghost danger"
              onClick={() => {
                void store.trashRecipe(recipe.id)
                toast({ text: t('Nel cestino'), undo: () => void store.restoreRecipe(recipe.id) })
                onBack()
              }}
            >
              <Icon name="trash" size={18} />
              {t('Sposta nel cestino')}
            </button>
          )}
        </div>
      </div>

      {shopping && (
        <Sheet title={t('Aggiungi alla spesa')} onClose={() => setShopping(null)}>
          <p className="sheet-text muted">{t('Togli quello che hai già in casa.')}</p>
          <ul className="shop-list in-sheet">
            {shopping.map((choice, index) => (
              <li key={index}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={choice.chosen}
                  className={`shop-item${choice.chosen ? '' : ' off'}`}
                  onClick={() => setShopping(shopping.map((item, i) => (i === index ? { ...item, chosen: !item.chosen } : item)))}
                >
                  <span className="box">{choice.chosen && <Icon name="check" size={16} />}</span>
                  <span className="shop-text">
                    {choice.line}
                    {(choice.already || choice.other) && <span className="muted small"> · {choice.already ? t('già in lista') : t("anche in un'altra ricetta")}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="sheet-actions">
            <button
              type="button"
              className="btn primary wide"
              disabled={!shopping.some((item) => item.chosen)}
              onClick={() => {
                const lines = shopping.filter((item) => item.chosen).map((item) => item.line)
                once('shopping', () => store.addToShopping(lines, recipe.id).then((count) => {
                  setShopping(null)
                  toast({ text: count === 1 ? t('1 voce nella spesa') : t('{n} voci nella spesa', { n: count }) })
                }))
              }}
            >
              <Icon name="bag" size={18} />
              {(() => {
                const count = shopping.filter((item) => item.chosen).length
                return count === 1 ? t('Aggiungi 1 voce') : t('Aggiungi {n} voci', { n: count })
              })()}
            </button>
          </div>
        </Sheet>
      )}

      {deleting && (
        <ConfirmDelete
          title={t('Eliminare per sempre?')}
          text={t('«{name}» e le sue versioni precedenti si cancellano da questo telefono. Non si può annullare.', { name: recipe.title || t('Ricetta senza titolo') })}
          action={t('Elimina per sempre')}
          onClose={() => setDeleting(false)}
          onConfirm={() => {
            setDeleting(false)
            void store.deleteForever([recipe.id]).then(() => {
              toast({ text: t('Ricetta eliminata') })
              onBack()
            }, () => undefined)
          }}
        />
      )}

      {versions && (
        <Sheet title={t('Versioni precedenti')} onClose={() => setVersions(false)}>
          <p className="sheet-text">
            {t('Qui restano le ultime versioni di questa ricetta, solo su questo dispositivo.')}
          </p>
          {history.length === 0 ? (
            <p className="sheet-text muted">{t('Nessuna versione precedente.')}</p>
          ) : (
            <ul className="versions">
              {history.map((version) => (
                <li key={`${version.at}-${version.recipe.updatedAt}`} className="version">
                  <div>
                    <strong>{version.recipe.title || t('Ricetta senza titolo')}</strong>
                    <span className="muted">
                      {formatDateTime(version.at)} ·{' '}
                      {version.reason === 'local'
                        ? t('Modificata qui')
                        : version.by
                          ? t('Sostituita da {name}', { name: version.by })
                          : t('Sostituita da un altro dispositivo')}
                    </span>
                    <span className="muted small">{t('{n} ingredienti · {s} passaggi', { n: version.recipe.ingredients.length, s: version.recipe.steps.length })}</span>
                  </div>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => {
                      void store.restoreVersion(version)
                      setVersions(false)
                      toast({ text: t('Versione riportata') })
                    }}
                  >
                    {t('Riporta questa')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      )}
    </div>
  )
}

/** Le scritte della pagina mandata e del messaggio, nella lingua di chi manda. */
export function shareLabels() {
  return {
    openWith: t('Apri il file con Chrome per leggere la ricetta.'),
    getRiccy: t('Scarica Riccy'),
    category: categoryName,
    page: {
      lang: language(),
      ingredients: t('Ingredienti'),
      steps: t('Preparazione'),
      servings: t('Porzioni'),
      prep: t('Preparazione|tempo'),
      cook: t('Cottura'),
      saveInRiccy: t('Apri in Riccy'),
      getRiccy: t('Non hai Riccy? Scaricala'),
      madeWith: t('Ricetta mandata con Riccy'),
    },
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString(language() === 'en' ? 'en-GB' : 'it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}
