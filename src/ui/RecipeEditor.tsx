import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { fromDraft, toDraft, type Draft, type StoredDraft } from '../domain/draft'
import { stableStringify } from '../domain/json'
import { activeCategories, blankRecipe } from '../domain/recipes'
import type { Recipe } from '../domain/types'
import { categoryName, t } from '../i18n'
import { SaveError, type AppState, type Store } from '../state/store'
import { Icon } from './icons'
import { FileButton, Photo, Sheet, useBack, type Toast } from './kit'
import { compressPhoto } from './photo'

/** Si aspetta una pausa nella scrittura prima di mettere al sicuro la bozza. */
const DRAFT_DELAY = 800

export function RecipeEditor({ store, state, id, preset, resume, notice, writing, onDone, toast }: {
  store: Store
  state: AppState
  /** null: ricetta nuova. */
  id: string | null
  /** Ricetta nuova già riempita (importata dal web): da controllare e salvare. */
  preset?: Recipe
  /** Una bozza rimasta a metà, da riprendere. */
  resume?: StoredDraft
  /** Avviso in cima, per esempio dopo un'importazione. */
  notice?: string
  /** Vero finché c'è qualcosa di scritto e non salvato: quello che arriva da fuori aspetta. */
  writing: RefObject<boolean>
  onDone: (savedId: string | null) => void
  toast: (toast: Toast) => void
}) {
  const base = useMemo(() => (id ? store.recipe(id) : undefined) ?? resume?.base ?? preset ?? blankRecipe(new Date().toISOString()), [store, id, preset, resume])
  const [draft, setDraft] = useState<Draft>(() => resume?.draft ?? toDraft(base))
  // Una ricetta importata, o una bozza ripresa, non è ancora salvata: uscire chiede sempre conferma.
  const [initial] = useState(() => (resume || (preset && !id) ? '' : stableStringify(toDraft(base))))
  const [asking, setAsking] = useState(false)
  const [newCategory, setNewCategory] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const categories = activeCategories(state.snapshot.categories)
  const changed = stableStringify(draft) !== initial
  const set = (patch: Partial<Draft>) => {
    setError('')
    setDraft((current) => ({ ...current, ...patch }))
  }

  /*
   * La bozza si mette al sicuro mentre si scrive, quando si esce dall'app e quando l'editor si chiude
   * senza che la persona abbia deciso. Salvando o scegliendo «Non salvare» si toglie.
   */
  const decided = useRef(false)
  const keep = useRef(() => undefined as void)
  keep.current = () => {
    if (changed && !decided.current) void store.keepDraft({ id, base, draft })
  }
  useEffect(() => {
    writing.current = changed
    if (!changed) {
      void store.dropDraft()
      return
    }
    const timer = setTimeout(() => keep.current(), DRAFT_DELAY)
    return () => clearTimeout(timer)
  }, [changed, draft, store, writing])
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') keep.current()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      keep.current()
      writing.current = false
    }
  }, [writing])
  const finish = (saved: string | null) => {
    decided.current = true
    void store.dropDraft()
    onDone(saved)
  }

  const save = async () => {
    // Un secondo tocco mentre si salva non deve chiudere l'editor prima di sapere com'è andata.
    if (saving) return
    if (!draft.title.trim()) {
      setError(t('Scrivi almeno il titolo.'))
      setAsking(false)
      // Il cursore va nella casella da sistemare (WCAG 3.3.1).
      titleRef.current?.focus()
      return
    }
    setSaving(true)
    try {
      await store.saveRecipe(fromDraft(base, draft))
    } catch {
      // L'avviso lo mostra l'app; qui resta tutto quello che è stato scritto.
      setSaving(false)
      setAsking(false)
      return
    }
    toast({ text: t('Ricetta salvata') })
    finish(base.id)
  }
  const leave = () => {
    if (changed) setAsking(true)
    else finish(null)
  }
  useBack(leave)

  const setStep = (index: number, value: string) => set({ steps: draft.steps.map((step, i) => (i === index ? value : step)) })
  const moveStep = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= draft.steps.length) return
    const steps = draft.steps.slice()
    ;[steps[index], steps[target]] = [steps[target], steps[index]]
    set({ steps })
  }

  return (
    <div className="screen editor" data-leave="editor">
      <header className="top">
        <button type="button" className="icon-btn" aria-label={t('Indietro')} onClick={leave}>
          <Icon name="close" />
        </button>
        <h1 className="top-title">{id ? t('Modifica ricetta') : t('Nuova ricetta')}</h1>
        <button type="button" className="btn primary small" onClick={() => void save()}>
          {t('Salva')}
        </button>
      </header>

      <div className="form">
        {notice && <p className="notice-text top-notice">{notice}</p>}
        <div className="photo-field">
          {draft.photo ? <Photo store={store} name={draft.photo} className="cover small" version={state.photoVersion} /> : null}
          <div className="row">
            <FileButton
              accept="image/*"
              className="btn ghost"
              onFile={(file) => {
                void compressPhoto(file)
                  .then((data) => store.addPhoto(data))
                  .then((name) => set({ photo: name }))
                  .catch((reason) => {
                    // Se è il salvataggio a non riuscire, l'avviso lo mostra l'app.
                    if (!(reason instanceof SaveError)) setError(t('Foto non letta. Prova con un\'altra.'))
                  })
              }}
            >
              <Icon name="camera" size={18} />
              {draft.photo ? t('Cambia foto') : t('Aggiungi una foto')}
            </FileButton>
            {draft.photo && (
              <button type="button" className="btn ghost" onClick={() => set({ photo: null })}>
                {t('Togli foto')}
              </button>
            )}
          </div>
        </div>

        <label className="field">
          <span className="label">{t('Titolo')}</span>
          <input ref={titleRef} className="big" aria-invalid={error && !draft.title.trim() ? true : undefined} aria-describedby={error ? 'editor-error' : undefined} value={draft.title} placeholder={t('Es. Torta di mele della nonna')} onChange={(event) => set({ title: event.target.value })} />
        </label>
        {error && <p className="error" id="editor-error" role="alert">{error}</p>}

        <div className="field">
          <span className="label">{t('Categoria')}</span>
          <div className="chips wrap" role="group" aria-label={t('Categoria')}>
            <button type="button" aria-pressed={draft.categoryId === null} className={`chip${draft.categoryId === null ? ' on' : ''}`} onClick={() => set({ categoryId: null })}>
              {t('Nessuna')}
            </button>
            {categories.map((item) => (
              <button key={item.id} type="button" aria-pressed={draft.categoryId === item.id} className={`chip${draft.categoryId === item.id ? ' on' : ''}`} onClick={() => set({ categoryId: item.id })}>
                {categoryName(item)}
              </button>
            ))}
            <button type="button" className="chip add" onClick={() => setNewCategory('')}>
              {t('+ Nuova categoria')}
            </button>
          </div>
        </div>

        <div className="field-row">
          <label className="field">
            <span className="label">{t('Porzioni')}</span>
            <input value={draft.servings} placeholder={t('Es. 4 persone')} onChange={(event) => set({ servings: event.target.value })} />
          </label>
          <label className="field narrow">
            <span className="label">{t('Preparazione (min)')}</span>
            <input inputMode="numeric" value={draft.prep} onChange={(event) => set({ prep: event.target.value })} />
          </label>
          <label className="field narrow">
            <span className="label">{t('Cottura (min)')}</span>
            <input inputMode="numeric" value={draft.cook} onChange={(event) => set({ cook: event.target.value })} />
          </label>
        </div>

        <label className="field">
          <span className="label">{t('Descrizione')}</span>
          <textarea rows={2} value={draft.description} placeholder={t('Due righe per ricordarti com\'è')} onChange={(event) => set({ description: event.target.value })} />
        </label>

        <label className="field">
          <span className="label">{t('Ingredienti')}</span>
          <textarea rows={7} value={draft.ingredients} placeholder={t('200 g farina\n3 uova\nPer la crema:\n500 ml latte')} onChange={(event) => set({ ingredients: event.target.value })} />
          <span className="help">{t('Una riga per ingrediente. Una riga che finisce con «:» fa da titolo di gruppo, per esempio «Per la crema:».')}</span>
        </label>

        <div className="field">
          <span className="label">{t('Preparazione')}</span>
          <ol className="step-edit">
            {draft.steps.map((step, index) => (
              <li key={index}>
                <span className="step-no">{index + 1}</span>
                <textarea rows={3} value={step} aria-label={t('Passaggio {n}', { n: index + 1 })} placeholder={t('Passaggio {n}', { n: index + 1 })} onChange={(event) => setStep(index, event.target.value)} />
                <span className="step-tools">
                  <button type="button" className="icon-btn small" aria-label={t('Sposta su')} disabled={index === 0} onClick={() => moveStep(index, -1)}>
                    <Icon name="up" size={18} />
                  </button>
                  <button type="button" className="icon-btn small" aria-label={t('Sposta giù')} disabled={index === draft.steps.length - 1} onClick={() => moveStep(index, 1)}>
                    <Icon name="down" size={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn small"
                    aria-label={t('Togli passaggio')}
                    onClick={() => set({ steps: draft.steps.length > 1 ? draft.steps.filter((_, i) => i !== index) : [''] })}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </span>
              </li>
            ))}
          </ol>
          <button type="button" className="btn ghost" onClick={() => set({ steps: [...draft.steps, ''] })}>
            {t('+ Aggiungi passaggio')}
          </button>
        </div>

        <label className="field">
          <span className="label">{t('Etichette')}</span>
          <input value={draft.tags} placeholder={t('Separate da virgola: veloce, vegetariana')} onChange={(event) => set({ tags: event.target.value })} />
        </label>

        <label className="field">
          <span className="label">{t('Fonte')}</span>
          <input type="url" inputMode="url" value={draft.sourceUrl} placeholder={t('Link della ricetta originale')} onChange={(event) => set({ sourceUrl: event.target.value })} />
        </label>

        <button type="button" className="btn primary wide" onClick={() => void save()}>
          {t('Salva')}
        </button>
      </div>

      {asking && (
        <Sheet title={t('Salvare le modifiche?')} onClose={() => setAsking(false)}>
          <div className="sheet-actions">
            <button type="button" className="btn primary wide" onClick={() => void save()}>
              {t('Salva')}
            </button>
            <button type="button" className="btn ghost wide" onClick={() => finish(null)}>
              {t('Non salvare')}
            </button>
            <button type="button" className="btn ghost wide" onClick={() => setAsking(false)}>
              {t('Continua a scrivere')}
            </button>
          </div>
        </Sheet>
      )}

      {newCategory !== null && (
        <Sheet title={t('+ Nuova categoria')} onClose={() => setNewCategory(null)}>
          <form
            className="sheet-form"
            onSubmit={(event) => {
              event.preventDefault()
              void store.addCategory(newCategory).then((category) => {
                if (category) set({ categoryId: category.id })
                setNewCategory(null)
              }, () => undefined)
            }}
          >
            <input autoFocus value={newCategory} aria-label={t('Nome della categoria')} placeholder={t('Nome della categoria')} onChange={(event) => setNewCategory(event.target.value)} />
            <button type="submit" className="btn primary" disabled={!newCategory.trim()}>
              {t('Aggiungi')}
            </button>
          </form>
        </Sheet>
      )}
    </div>
  )
}
