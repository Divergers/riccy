import { useMemo, useState } from 'react'
import { shoppingGroups, splitShopping } from '../domain/shopping'
import { t } from '../i18n'
import type { AppState, Store } from '../state/store'
import { Icon } from './icons'
import type { Toast } from './kit'

/** La spesa delle ricette: voci con il quadratino, divise per ricetta. */
export function Shopping({ store, state, onOpen, toast }: { store: Store; state: AppState; onOpen: (id: string) => void; toast: (toast: Toast) => void }) {
  const [text, setText] = useState('')
  const groups = useMemo(
    () => shoppingGroups(state.snapshot.shopping, (id) => state.snapshot.recipes.find((recipe) => recipe.id === id && !recipe.deletedAt)?.title ?? null),
    [state.snapshot.shopping, state.snapshot.recipes],
  )
  const checked = state.snapshot.shopping.filter((item) => item.checked && !item.deletedAt).length
  const open = state.snapshot.shopping.filter((item) => !item.checked && !item.deletedAt).length

  const add = () => {
    const lines = splitShopping(text)
    if (lines.length === 0) return
    void store.addToShopping(lines, null)
    setText('')
  }

  return (
    <div className="screen shopping">
      <header className="top">
        <h1 className="brand">{t('La spesa')}</h1>
        {open > 0 && <span className="top-count">{open === 1 ? t('1 da prendere') : t('{n} da prendere', { n: open })}</span>}
      </header>

      <form
        className="quick-add"
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <input value={text} aria-label={t('Cosa aggiungere alla spesa')} placeholder={t('Aggiungi qualcosa')} onChange={(event) => setText(event.target.value)} enterKeyHint="done" />
        {/*
          Una parola, non un «+»: il + della barra crea una ricetta, questo aggiunge alla lista.
          Con la casella vuota è solo un contorno (niente giallo sbiadito); appena si scrive diventa giallo.
        */}
        <button type="submit" className={`btn add-btn ${text.trim() ? 'primary' : 'ghost'}`} aria-disabled={!text.trim()}>
          {t('Aggiungi')}
        </button>
      </form>

      {groups.length === 0 ? (
        <div className="empty">
          <Icon name="bag" size={56} />
          <p className="empty-title">{t('La lista è vuota.')}</p>
          <p>{t('Apri una ricetta e tocca «Aggiungi alla spesa»: gli ingredienti arrivano qui, divisi per ricetta.')}</p>
        </div>
      ) : (
        <>
          {groups.map((group) => (
            <section key={group.key} className="shop-group">
              <div className="shop-head">
                {group.recipeId && state.snapshot.recipes.some((recipe) => recipe.id === group.recipeId) ? (
                  <button type="button" className="shop-title link" onClick={() => onOpen(group.recipeId!)}>
                    {group.title || t('Ricetta senza titolo')}
                    <Icon name="forward" size={16} />
                  </button>
                ) : (
                  <span className="shop-title">{group.recipeId ? group.title || t('Ricetta senza titolo') : t('Altro')}</span>
                )}
                <button
                  type="button"
                  className="icon-btn small"
                  aria-label={t('Togli questo gruppo')}
                  onClick={() =>
                    void store.removeShoppingGroup(group.recipeId).then((ids) => {
                      if (ids.length) toast({ text: t('Gruppo tolto'), undo: () => void store.restoreShopping(ids) })
                    })
                  }
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
              <ul className="shop-list">
                {group.items.map((item) => (
                  <li key={item.id}>
                    <button type="button" role="checkbox" aria-checked={item.checked} className={`shop-item${item.checked ? ' done' : ''}`} onClick={() => void store.toggleShopping(item.id)}>
                      <span className="box">{item.checked && <Icon name="check" size={16} />}</span>
                      <span className="shop-text">{item.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {checked > 0 && (
            <button
              type="button"
              className="btn wide done-btn"
              onClick={() =>
                void store.clearCheckedShopping().then((ids) => {
                  if (ids.length) toast({ text: ids.length === 1 ? t('1 voce tolta') : t('{n} voci tolte', { n: ids.length }), undo: () => void store.restoreShopping(ids) })
                })
              }
            >
              <Icon name="check" size={18} />
              {checked === 1 ? t('Spesa fatta: togli la voce spuntata') : t('Spesa fatta: togli le {n} spuntate', { n: checked })}
            </button>
          )}
        </>
      )}
    </div>
  )
}
