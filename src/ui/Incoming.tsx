import { t } from '../i18n'
import { Sheet } from './kit'

/**
 * Qualcosa arrivato da fuori che non è una ricetta leggibile. Le ricette buone si aprono intere
 * in `Received.tsx`; qui resta solo il messaggio d'errore.
 */
export function IncomingError({ title = 'File non aperto', message, onClose }: { title?: string; message: string; onClose: () => void }) {
  return (
    <Sheet title={t(title)} onClose={onClose}>
      <p className="sheet-text">{t(message)}</p>
      <div className="sheet-actions">
        <button type="button" className="btn ghost wide" onClick={onClose}>
          {t('Chiudi')}
        </button>
      </div>
    </Sheet>
  )
}
