import { useEffect, useRef, useState } from 'react'
import type { Recipe } from '../domain/types'
import { draftFromExtracted, extractRecipe, firstUrl } from '../domain/webImport'
import { t } from '../i18n'
import type { Platform } from '../platform/types'
import type { Store } from '../state/store'
import { Icon } from './icons'
import { FileButton, Sheet } from './kit'
import { setWebIncoming } from '../platform/web'
import { compressPhoto } from './photo'

export type Imported = { draft: Recipe; quality: 'full' | 'basic' }

/**
 * Dal link alla bozza: scarica la pagina, legge la ricetta, scarica la foto. Non salva niente:
 * la bozza si apre nell'editor e la persona la controlla prima di salvare.
 */
export async function importFromWeb(store: Store, platform: Platform, url: string): Promise<Imported> {
  const page = await platform.fetchPage(url)
  const extracted = extractRecipe(page.html, page.url)
  let photo: string | null = null
  if (extracted.imageUrl) {
    const blob = await platform.fetchImage(extracted.imageUrl)
    if (blob) {
      try {
        photo = await store.addPhoto(await compressPhoto(blob))
      } catch {
        photo = null
      }
    }
  }
  const draft = draftFromExtracted(extracted, store.get().snapshot.categories, photo, new Date().toISOString())
  return { draft, quality: extracted.quality }
}

/** «Nuova»: scrivere da zero oppure importare da un sito. */
export function NewRecipe({ store, platform, startUrl, onClose, onWrite, onImported }: {
  store: Store
  platform: Platform
  /** Link arrivato da «Condividi» di Chrome: l'import parte da solo. */
  startUrl: string | null
  onClose: () => void
  onWrite: () => void
  onImported: (imported: Imported) => void
}) {
  const [link, setLink] = useState(startUrl ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const started = useRef(false)
  // Se intanto il pannello si è chiuso (è arrivata un'altra ricetta), il risultato non serve più.
  const open = useRef(true)
  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])

  const run = async (text: string) => {
    const url = firstUrl(text.trim()) ?? (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text.trim()) ? `https://${text.trim()}` : null)
    if (!url) {
      setError(t('Incolla l\'indirizzo della pagina, quello che inizia con https://'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const imported = await importFromWeb(store, platform, url)
      if (open.current) onImported(imported)
    } catch {
      setError(t('Pagina non raggiungibile. Controlla il link e la connessione.'))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (startUrl && !started.current) {
      started.current = true
      void run(startUrl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startUrl])

  return (
    <Sheet title={t('Nuova ricetta')} onClose={busy ? () => undefined : onClose}>
      <button type="button" className="choice" disabled={busy} onClick={onWrite}>
        <span className="choice-icon">
          <Icon name="edit" />
        </span>
        <span className="choice-text">
          <strong>{t('Scrivila tu')}</strong>
          <span className="muted">{t('Parti da un foglio bianco.')}</span>
        </span>
      </button>

      <div className="choice card-like">
        <div className="choice-head">
          <span className="choice-icon">
            <Icon name="link" />
          </span>
          <span className="choice-text">
            <strong>{t('Importa da un sito')}</strong>
            <span className="muted">{t('Dal link arrivano ingredienti, passaggi e foto. Prima di salvare controlli tu.')}</span>
          </span>
        </div>
      <form
        className="sheet-form"
        onSubmit={(event) => {
          event.preventDefault()
          void run(link)
        }}
      >
        <input
          type="url"
          inputMode="url"
          value={link}
          disabled={busy}
          placeholder="https://…"
          aria-label={t('Link della ricetta')}
          onChange={(event) => {
            setLink(event.target.value)
            setError('')
          }}
        />
        <button type="submit" className="btn primary" disabled={busy || !link.trim()}>
          {busy ? t('Lettura…') : t('Importa')}
        </button>
      </form>
      {busy && <p className="status">{t('Lettura della pagina…')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <p className="help">{t('Funziona anche «Condividi» nel browser del telefono: scegli Riccy.')}</p>
      </div>
      {/* Una ricetta ricevuta come file (pagina .html di Riccy o vecchio .ricetta) finita nei Download: una scheda come le altre due. */}
      <FileButton
        accept={platform.name === 'android' ? '*/*' : '.html,.htm,.ricetta'}
        className="choice"
        onFile={(file) => void file.text().then((text) => setWebIncoming({ kind: 'file', name: file.name, text }))}
      >
        <span className="choice-icon">
          <Icon name="file" />
        </span>
        <span className="choice-text">
          <strong>{t('Apri una ricetta ricevuta come file')}</strong>
          <span className="muted">{t('Una ricetta mandata da un altro telefono: pagina .html o file .ricetta.')}</span>
        </span>
      </FileButton>
    </Sheet>
  )
}
