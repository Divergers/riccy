import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Store } from '../state/store'
import { t } from '../i18n'
import { Icon } from './icons'
import { photoSrc, shrinkPhoto } from './photo'

/* Pezzi comuni: pannello dal basso, chip, foto, conferme. Niente controlli nativi del sistema. */

/*
 * Tasto Indietro di Android: chi è aperto in cima (pannello, editor, scheda) registra cosa fare.
 * Vince l'ultimo registrato; se nessuno lo gestisce, si esce dall'app.
 */
const backStack: { current: () => void }[] = []

export function handleBack(): boolean {
  const top = backStack[backStack.length - 1]
  if (!top) return false
  top.current()
  return true
}

/**
 * Un'azione che crea qualcosa parte una volta sola: un secondo tocco ravvicinato si ignora, anche se
 * nel frattempo la schermata è cambiata e il dito finisce sullo stesso pulsante di quella nuova.
 */
const REST = 600
const resting = new Set<string>()

export function once(key: string, job: () => Promise<unknown>): void {
  if (resting.has(key)) return
  resting.add(key)
  const done = () => void setTimeout(() => resting.delete(key), REST)
  // L'errore di un salvataggio lo dice già l'app.
  void job().then(done, done)
}

export function useBack(handler: () => void): void {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    const entry = { current: () => ref.current() }
    backStack.push(entry)
    return () => {
      const index = backStack.indexOf(entry)
      if (index >= 0) backStack.splice(index, 1)
    }
  }, [])
}

export function Sheet({ title, onClose, children }: { title?: string; onClose: () => void; children: ReactNode }) {
  useBack(onClose)
  const titleId = useId()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  /*
   * Accessibilità del pannello: all'apertura il focus entra (se una casella non l'ha già preso da sola),
   * con Tab gira solo dentro il pannello, alla chiusura torna dov'era prima.
   */
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const node = box.current
    if (node && !node.contains(document.activeElement)) node.focus({ preventScroll: true })
    const onTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !node) return
      const items = [...node.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select, a[href], summary, [tabindex]:not([tabindex="-1"])')].filter((item) => item.offsetParent !== null)
      if (items.length === 0) {
        event.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onTab)
    return () => {
      document.removeEventListener('keydown', onTab)
      if (before && document.contains(before)) before.focus({ preventScroll: true })
    }
  }, [])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        ref={box}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-grip" />
        {title && <h2 className="sheet-title" id={titleId}>{title}</h2>}
        {children}
      </div>
    </div>
  )
}

/** Prima di cancellare per sempre: cosa si perde, scritto chiaro. */
export function ConfirmDelete({ title, text, action, onConfirm, onClose }: { title: string; text: string; action: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="sheet-text">{text}</p>
      <div className="sheet-actions">
        <button type="button" className="btn danger wide" onClick={onConfirm}>
          {action}
        </button>
        <button type="button" className="btn ghost wide" onClick={onClose}>
          {t('Annulla')}
        </button>
      </div>
    </Sheet>
  )
}

/** Scelta fra poche voci, tutte su una riga. */
export function Segmented<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className={`segment${option.value === value ? ' on' : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function Chips<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <div className="chips" role="radiogroup">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className={`chip${option.value === value ? ' on' : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.value === value && <Icon name="check" size={16} />}
          {option.label}
        </button>
      ))}
    </div>
  )
}

/** La foto di una ricetta. Se non è ancora arrivata dalla cartella, un segnaposto. */
/** Colori per le tessere senza foto, se chi chiama non passa quello della categoria: sempre lo stesso per lo stesso titolo. */
const TILE_COLORS = ['#c2562f', '#b7832a', '#6f8a3c', '#3f7f78', '#8a4f7d', '#a5432a', '#5b6fa8', '#9a6b3f']

function tileColor(seed: string): string {
  let hash = 0
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) | 0
  return TILE_COLORS[Math.abs(hash) % TILE_COLORS.length]
}

/** `size`: basta una miniatura con questo lato lungo. Si carica solo quando sta per entrare nello schermo. */
export function Photo({ store, name, className, version, title, color, size }: { store: Store; name: string | null; className: string; version: number; title?: string; color?: string; size?: number }) {
  const [data, setData] = useState<string | null>(name ? store.photoInMemory(name, size) : null)
  const [near, setNear] = useState(!size || data !== null)
  const empty = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (near || !empty.current) return
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: '600px 0px' })
    observer.observe(empty.current)
    return () => observer.disconnect()
  }, [near])
  useEffect(() => {
    let alive = true
    if (!name) {
      setData(null)
      return
    }
    if (!near) return
    void (size ? store.loadThumb(name, size, shrinkPhoto) : store.loadPhoto(name)).then((value) => {
      if (alive) setData(value)
    }, () => undefined)
    return () => {
      alive = false
    }
  }, [store, name, version, size, near])
  if ((!name || !data) && title !== undefined) {
    const letter = title.trim().charAt(0).toUpperCase() || '?'
    return (
      <div ref={empty} className={`${className} tile`} style={{ background: color ?? tileColor(title.trim().toLowerCase()) }} aria-hidden="true">
        {letter}
      </div>
    )
  }
  if (!name || !data) {
    return (
      <div ref={empty} className={`${className} photo-empty`} aria-hidden="true">
        <Icon name="pot" size={className.includes('cover') ? 48 : 26} />
      </div>
    )
  }
  return <img className={className} src={photoSrc(data)} alt="" decoding={size ? 'async' : 'auto'} />
}

/**
 * Il cappello di Riccy, senza sfondo: lo stesso segno dell'icona dell'app, un tratto e il pallino.
 * Prende il colore del tema (--hat): giallo sui temi scuri e Ottanio, terracotta sul Chiaro.
 */
export function HatMark({ className }: { className?: string }) {
  return (
    <svg className={`hat-mark${className ? ` ${className}` : ''}`} viewBox="10 8 80 80" aria-hidden="true">
      <path
        d="M31 58V82H69V58C86 55 86 28 67 32C65 12 35 12 33 32C14 28 14 55 31 58H44"
        fill="none"
        stroke="currentColor"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="52" cy="58" r="9" fill="currentColor" />
    </svg>
  )
}

/** `warn`: qualcosa non è andato. Resta di più, e chi usa la lettura dello schermo lo sente subito. */
export type Toast = { text: string; undo?: () => void; warn?: boolean }

export function ToastBar({ toast, onDone }: { toast: Toast | null; onDone: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!toast) return
    timer.current = setTimeout(onDone, toast.warn ? 8000 : toast.undo ? 6000 : 2500)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [toast, onDone])
  if (!toast) return null
  return (
    <div className="toast" role={toast.warn ? 'alert' : 'status'}>
      <span>{toast.text}</span>
      {toast.undo && (
        <button
          type="button"
          className="toast-undo"
          onClick={() => {
            toast.undo?.()
            onDone()
          }}
        >
          {t('Annulla|azione')}
        </button>
      )}
    </div>
  )
}

/** Un bottone che nasconde il campo file del sistema: niente «Scegli file». */
export function FileButton({ accept, onFile, className, children }: { accept: string; onFile: (file: File) => void; className: string; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onFile(file)
        }}
      />
    </>
  )
}

/** «Attendi»: per le operazioni che con molte foto durano qualche secondo. Copre lo schermo, niente doppi tocchi. */
export function Busy({ text }: { text: string }) {
  return (
    <div className="busy" role="status">
      <span>{text}</span>
    </div>
  )
}

/** Un attimo perché l'avviso compaia prima di un lavoro che tiene ferma la schermata. */
export const paint = () => new Promise<void>((resolve) => setTimeout(resolve, 60))
