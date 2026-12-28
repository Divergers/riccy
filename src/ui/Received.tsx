import { useState } from 'react'
import { formatMinutes, isGroupLine } from '../domain/recipes'
import type { ShareFile } from '../domain/share'
import { sharedCategoryName, t } from '../i18n'
import type { Store } from '../state/store'
import { Icon } from './icons'
import { useBack } from './kit'
import { photoSrc } from './photo'
import { hostOf } from './RecipeView'

/**
 * Una ricetta ricevuta (dal bottone «Apri in Riccy», da un file o da «Condividi»): si legge intera,
 * come le proprie, prima di decidere. Non è ancora tra le tue ricette: in cima la fascia lo dice,
 * con «Salva tra le mie ricette» e «Scarta». Scartare non perde niente: il file resta dov'era.
 */
export function Received({ store, file, onSaved, onDiscard }: { store: Store; file: ShareFile; onSaved: (id: string) => void; onDiscard: () => void }) {
  const [saving, setSaving] = useState(false)
  useBack(onDiscard)
  const { recipe, photo } = file

  const save = () => {
    if (saving) return
    setSaving(true)
    void store.saveShared(file).then(onSaved, () => setSaving(false))
  }

  return (
    <div className={`screen recipe received${photo ? ' has-cover' : ''}`}>
      <div className="received-bar" role="region" aria-label={t('Ricetta ricevuta')}>
        <p className="received-text">
          <Icon name="file" size={18} />
          <span>
            <strong>{t('Ricetta ricevuta')}</strong> · {t('leggila, poi decidi.')}
          </span>
        </p>
        <div className="received-actions">
          <button type="button" className="btn primary" disabled={saving} onClick={save}>
            <Icon name="check" size={18} />
            {t('Salva tra le mie ricette')}
          </button>
          <button type="button" className="btn ghost" onClick={onDiscard}>
            <Icon name="close" size={18} />
            {t('Scarta')}
          </button>
        </div>
      </div>

      {photo && <img className="cover" src={photoSrc(photo)} alt="" />}

      <div className="recipe-body">
        {recipe.category && <p className="eyebrow">{sharedCategoryName(recipe.category)}</p>}
        <h1 className="recipe-title">{recipe.title || t('Ricetta senza titolo')}</h1>

        {(recipe.servings || recipe.prepMinutes || recipe.cookMinutes) && (
          <div className="facts">
            {recipe.servings && (
              <div className="fact">
                <Icon name="people" size={20} />
                <span className="fact-value">{recipe.servings}</span>
                <span className="fact-label">{t('Porzioni')}</span>
              </div>
            )}
            {recipe.prepMinutes ? (
              <div className="fact">
                <Icon name="clock" size={20} />
                <span className="fact-value">{formatMinutes(recipe.prepMinutes)}</span>
                <span className="fact-label">{t('Preparazione|tempo')}</span>
              </div>
            ) : null}
            {recipe.cookMinutes ? (
              <div className="fact">
                <Icon name="pot" size={20} />
                <span className="fact-value">{formatMinutes(recipe.cookMinutes)}</span>
                <span className="fact-label">{t('Cottura')}</span>
              </div>
            ) : null}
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
                  <li key={index} className="line static">
                    <span className="dot" />
                    {line}
                  </li>
                ),
              )}
            </ul>
          </section>
        )}

        {recipe.steps.length > 0 && (
          <section>
            <h2 className="section-title">
              {t('Preparazione')}
              <span className="section-count">{recipe.steps.length}</span>
            </h2>
            <ol className="steps">
              {recipe.steps.map((step, index) => (
                <li key={index} className="line step static">
                  <span className="step-no">{index + 1}</span>
                  <span className="step-text">{step}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {recipe.sourceUrl && (
          <p className="source">
            <Icon name="link" size={18} />
            <a href={recipe.sourceUrl} target="_blank" rel="noreferrer noopener">
              {t('Fonte')}: {hostOf(recipe.sourceUrl)}
            </a>
          </p>
        )}
      </div>
    </div>
  )
}
