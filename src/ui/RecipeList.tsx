import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { activeCategories, filterRecipes, formatMinutes, totalMinutes } from '../domain/recipes'
import { firstUrl } from '../domain/webImport'
import { categoryColor } from '../domain/colors'
import { categoryName, t } from '../i18n'
import type { AppState, ListView, Store } from '../state/store'
import { Icon } from './icons'
import { Photo, Sheet } from './kit'
import { BIG_THUMB, THUMB } from './photo'

/** Cosa si stava guardando nell'elenco: si ritrova tornando indietro da una ricetta. */
export type ListMemory = { query: string; categoryId: string | null }

/** I tre modi di vedere l'elenco, con il disegnino che li fa riconoscere nel pannello. */
export const LIST_VIEWS: { value: ListView; label: string; hint: string }[] = [
  { value: 'rows', label: 'Righe', hint: 'Solo i titoli: ne vedi tante insieme.' },
  { value: 'photos', label: 'Con foto', hint: 'Una foto piccola accanto al titolo.' },
  { value: 'big', label: 'Grandi', hint: 'La foto grande sopra il titolo.' },
]

export function ViewPreview({ view }: { view: ListView }) {
  return (
    <span className={`view-preview view-preview-${view}`} aria-hidden="true">
      <span />
      <span />
      {view !== 'big' && <span />}
    </span>
  )
}

/**
 * Il titolo della home su una riga sola: se il nome è lungo, il testo si rimpicciolisce fino a starci
 * (mai sotto il 70% della grandezza normale). Oltre quel limite va a capo: niente puntini.
 * La grandezza di partenza è quella del CSS, quindi segue la grandezza del testo scelta nelle impostazioni.
 */
function FitTitle({ text }: { text: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    const title = ref.current
    if (!title) return
    const fit = () => {
      title.style.fontSize = ''
      title.classList.remove('wrap')
      const base = parseFloat(getComputedStyle(title).fontSize)
      const room = title.clientWidth
      const needed = title.scrollWidth
      if (needed <= room) return
      const size = Math.floor(base * (room / needed) * 10) / 10
      const min = base * 0.7
      title.style.fontSize = `${Math.max(size, min)}px`
      if (size < min) title.classList.add('wrap')
    }
    fit()
    void document.fonts?.ready.then(fit)
    // Si rifà il conto solo se cambia la larghezza (telefono girato, finestra): l'altezza cambia per colpa nostra.
    let width = 0
    const observer = new ResizeObserver(([entry]) => {
      if (Math.round(entry.contentRect.width) === width) return
      width = Math.round(entry.contentRect.width)
      fit()
    })
    observer.observe(title.parentElement ?? title)
    return () => observer.disconnect()
  }, [text])
  return (
    <h1 ref={ref} className="brand">
      {text}
    </h1>
  )
}

/** Il tempo come 00:00, tutti della stessa lunghezza. */
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

export function RecipeList({ store, state, favorites, memory, onOpen, onImportUrl }: {
  store: Store
  state: AppState
  favorites: boolean
  memory: ListMemory
  onOpen: (id: string) => void
  /** Nella casella è stato incollato un link: si importa la ricetta di quella pagina. */
  onImportUrl: (url: string) => void
}) {
  const [query, setQuery] = useState(memory.query)
  const [chosenId, setCategoryId] = useState<string | null>(memory.categoryId)
  useEffect(() => {
    Object.assign(memory, { query, categoryId: chosenId })
  }, [memory, query, chosenId])
  /** Il menu delle categorie, sotto la ricerca: si apre e si chiude toccando il nome della categoria. */
  const [menu, setMenu] = useState(false)
  /** Il pannello per scegliere come vedere l'elenco. */
  const [viewSheet, setViewSheet] = useState(false)
  const view = state.settings.listView
  const categories = useMemo(() => activeCategories(state.snapshot.categories), [state.snapshot.categories])
  const byId = useMemo(() => new Map(categories.map((item) => [item.id, item])), [categories])
  // Solo le categorie che hanno almeno una ricetta: niente filtri che portano al vuoto.
  const used = new Set(state.snapshot.recipes.filter((item) => !item.deletedAt && (!favorites || item.favorite)).map((item) => item.categoryId))
  // Se l'ultima ricetta della categoria scelta è stata tolta o spostata, si torna a vedere tutto.
  const categoryId = chosenId && used.has(chosenId) && byId.has(chosenId) ? chosenId : null
  const recipes = useMemo(
    // Si cerca con il nome che si vede: in inglese «desserts», non «dolci».
    () => filterRecipes(state.snapshot.recipes, state.snapshot.categories.map((item) => ({ ...item, name: categoryName(item) })), { query, favorites, categoryId }, state.settings.sort),
    [state.snapshot, query, favorites, categoryId, state.settings.sort],
  )
  const total = state.snapshot.recipes.filter((item) => !item.deletedAt).length
  const favoriteCount = state.snapshot.recipes.filter((item) => !item.deletedAt && item.favorite).length
  const recipeWord = total === 1 ? t('1 ricetta') : t('{n} ricette', { n: total })
  const countLine = total === 0
    ? t('{n} ricette', { n: 0 })
    : favorites
      ? t('{f} su {n}', { f: favoriteCount, n: recipeWord })
      : favoriteCount > 0
        ? `${recipeWord} · ${favoriteCount === 1 ? t('1 preferita') : t('{n} preferite', { n: favoriteCount })}`
        : recipeWord
  const link = firstUrl(query)
  const shownCategories = categories.filter((item) => used.has(item.id))
  const currentCategory = categoryId ? byId.get(categoryId) : undefined

  return (
    <div className="screen">
      {/* In alto solo il titolo, su una riga, e sotto quante ricette ci sono. */}
      <header className="top list-top">
        <div className="list-title">
          <FitTitle text={favorites ? t('Preferite') : state.settings.userName ? t('Le ricette di {name}', { name: state.settings.userName }) : t('Le tue ricette')} />
          <p className="list-count">{countLine}</p>
        </div>
      </header>

      {(total > 0 || !favorites) && (
        <>
          <label className="search">
            <Icon name={link ? 'link' : 'search'} size={20} />
            <input type="search" value={query} aria-label={favorites ? t('Cerca tra le preferite') : t('Cerca o incolla un link')} placeholder={favorites ? t('Cerca tra le preferite') : t('Cerca o incolla un link')} onChange={(event) => setQuery(event.target.value)} />
            {query && (
              <button type="button" className="icon-btn small" aria-label={t('Chiudi')} onClick={() => setQuery('')}>
                <Icon name="close" size={18} />
              </button>
            )}
          </label>
          {link && (
            <button type="button" className="link-card" onClick={() => { onImportUrl(link); setQuery('') }}>
              <span className="choice-icon">
                <Icon name="link" />
              </span>
              <span className="choice-text">
                <strong>{t('Importa la ricetta da questo link')}</strong>
                <span className="muted link-host">{link.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}</span>
              </span>
              <Icon name="forward" size={20} />
            </button>
          )}
          {!link && total > 0 && (
            <>
              {/* Una riga di solo testo: a sinistra cosa stai guardando, a destra in che ordine. */}
              <div className="list-bar">
                {shownCategories.length > 0 ? (
                  <button type="button" className="category-toggle" aria-expanded={menu} onClick={() => setMenu(!menu)}>
                    {currentCategory ? categoryName(currentCategory) : t('Tutte le ricette')}
                    <Icon name={menu ? 'up' : 'down'} size={16} />
                  </button>
                ) : (
                  <span className="category-toggle static">{t('Tutte le ricette')}</span>
                )}
                <span className="sort-text" role="radiogroup" aria-label={t('Ordine')}>
                  {(['recent', 'title'] as const).map((sort, index) => (
                    <span key={sort}>
                      {index > 0 && <span className="sort-sep" aria-hidden="true"> · </span>}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={state.settings.sort === sort}
                        className={`sort-link${state.settings.sort === sort ? ' on' : ''}`}
                        onClick={() => void store.updateSettings({ sort })}
                      >
                        {sort === 'recent' ? t('Recenti') : t('A-Z')}
                      </button>
                    </span>
                  ))}
                </span>
                <button type="button" className="icon-btn small view-btn" aria-label={t('Come vedere le ricette')} onClick={() => setViewSheet(true)}>
                  <Icon name={view === 'rows' ? 'rows' : view === 'big' ? 'grid' : 'listPhoto'} size={20} />
                </button>
              </div>
              {menu && (
                <div className="category-menu" role="listbox" aria-label={t('Categorie')}>
                  {[null, ...shownCategories].map((item) => {
                    const id = item?.id ?? null
                    const count = state.snapshot.recipes.filter((recipe) => !recipe.deletedAt && (!favorites || recipe.favorite) && (id === null || recipe.categoryId === id)).length
                    return (
                      <button
                        key={id ?? 'all'}
                        type="button"
                        role="option"
                        aria-selected={categoryId === id}
                        className={`category-item${categoryId === id ? ' on' : ''}`}
                        onClick={() => {
                          setCategoryId(id)
                          setMenu(false)
                        }}
                      >
                        <span>{item ? categoryName(item) : t('Tutte le ricette')}</span>
                        <span className="category-count">{count}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      {link ? null : total === 0 ? (
        <div className="empty">
          <Icon name="book" size={56} />
          <p className="empty-title">{t('Ancora nessuna ricetta.')}</p>
          <p>{t('Tocca il + per scriverne una, oppure incolla qui sopra il link di una ricetta.')}</p>
        </div>
      ) : recipes.length === 0 ? (
        <div className="empty small">
          <p>{favorites && !query && !categoryId ? t('Nessuna preferita ancora. Tocca il cuore in una ricetta.') : t('Nessuna ricetta trovata.')}</p>
        </div>
      ) : (
        <>
          <ul className={`cards view-${view}`}>
            {recipes.map((recipe) => {
              const minutes = totalMinutes(recipe)
              const category = recipe.categoryId ? byId.get(recipe.categoryId) : undefined
              const meta = [category ? categoryName(category) : '', minutes ? formatMinutes(minutes) : ''].filter(Boolean).join(' · ')
              const title = recipe.title || t('Ricetta senza titolo')
              // Il cuore è un pulsante a sé, fuori da quello che apre la ricetta: toccarlo mette o toglie la preferita.
              const heart = (
                <button
                  type="button"
                  className={`card-heart${recipe.favorite ? ' on' : ''}`}
                  aria-label={recipe.favorite ? t('Togli dalle preferite') : t('Aggiungi alle preferite')}
                  aria-pressed={recipe.favorite}
                  onClick={() => void store.toggleFavorite(recipe.id)}
                >
                  <span className="heart-dot">
                    <Icon name="heart" size={view === 'rows' ? 18 : 20} filled={recipe.favorite} />
                  </span>
                </button>
              )
              if (view === 'rows') {
                // Righe: solo testo, una riga sola; a destra il tempo e il cuore.
                return (
                  <li key={recipe.id}>
                    <button type="button" className="row-item" onClick={() => onOpen(recipe.id)}>
                      <span className="row-main">
                        <span className="row-title">{title}</span>
                        {category && <span className="row-category">{categoryName(category)}</span>}
                      </span>
                      {minutes ? (
                        <span className="row-meta">
                          <Icon name="clock" size={12} />
                          <span aria-hidden="true">{clock(minutes)}</span>
                          <span className="sr-only">{formatMinutes(minutes)}</span>
                        </span>
                      ) : null}
                    </button>
                    {heart}
                  </li>
                )
              }
              if (view === 'big') {
                // Grandi: la foto sopra, il titolo sotto (su due colonne quando lo schermo è largo).
                return (
                  <li key={recipe.id}>
                    <button type="button" className="big-card" onClick={() => onOpen(recipe.id)}>
                      <Photo store={store} name={recipe.photo} className="big-photo" size={BIG_THUMB} version={state.photoVersion} title={recipe.title} color={categoryColor(category)} />
                      <span className="card-text">
                        <span className="card-title">{title}</span>
                        <span className="card-line">
                          {category && (
                            <span className="card-meta">{categoryName(category)}</span>
                          )}
                          {minutes ? (
                            <span className="card-time">
                              <Icon name="clock" size={12} />
                              <span aria-hidden="true">{clock(minutes)}</span>
                              <span className="sr-only">{formatMinutes(minutes)}</span>
                            </span>
                          ) : null}
                        </span>
                      </span>
                    </button>
                    {heart}
                  </li>
                )
              }
              // Con foto: tutte le card alte uguali, il titolo al massimo su due righe.
              return (
                <li key={recipe.id}>
                  <button type="button" className="card" onClick={() => onOpen(recipe.id)}>
                    <Photo store={store} name={recipe.photo} className="thumb" size={THUMB} version={state.photoVersion} title={recipe.title} color={categoryColor(category)} />
                    <span className="card-text">
                      <span className="card-title">{title}</span>
                      {meta && <span className="card-meta">{meta}</span>}
                    </span>
                  </button>
                  {heart}
                </li>
              )
            })}
          </ul>
          <p className="count">{recipes.length === 1 ? t('1 ricetta') : t('{n} ricette', { n: recipes.length })}</p>
        </>
      )}

      {viewSheet && (
        <Sheet title={t('Come vedere le ricette')} onClose={() => setViewSheet(false)}>
          <div className="view-options" role="radiogroup" aria-label={t('Come vedere le ricette')}>
            {LIST_VIEWS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={view === option.value}
                className={`view-option${view === option.value ? ' on' : ''}`}
                onClick={() => {
                  void store.updateSettings({ listView: option.value })
                  setViewSheet(false)
                }}
              >
                <ViewPreview view={option.value} />
                <span className="view-option-text">
                  <strong>{t(option.label)}</strong>
                  <span className="help">{t(option.hint)}</span>
                </span>
                {view === option.value && <Icon name="check" size={20} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  )
}
