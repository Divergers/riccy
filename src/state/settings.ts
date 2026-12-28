/* Le impostazioni dell'app, e come si leggono dall'archivio o da un backup. */

export type Theme = 'auto' | 'light' | 'dark' | 'teal' | 'tealDark' | 'highContrast'
export type TextSize = 'xsmall' | 'small' | 'normal' | 'large' | 'xlarge'
export type Language = 'auto' | 'it' | 'en'
export type ListView = 'rows' | 'photos' | 'big'
/** Caratteri del testo: quello del telefono, Atkinson Hyperlegible (fatto per leggere bene), Literata (con le grazie). */
export type FontChoice = 'system' | 'atkinson' | 'literata'

export type Settings = {
  /** Il tuo nome, se vuoi: compare nel titolo («Le ricette di …»). */
  userName: string
  font: FontChoice
  reduceMotion: boolean
  deviceName: string
  theme: Theme
  textSize: TextSize
  language: Language
  /** Ogni tanto Riccy propone di salvare un backup completo. */
  backupReminder: boolean
  sort: 'recent' | 'title'
  /** Come si vede l'elenco delle ricette (e delle preferite): righe di testo, con foto, grandi. */
  listView: ListView
}

export const DEFAULT_SETTINGS: Settings = {
  userName: '',
  font: 'system',
  reduceMotion: false,
  deviceName: '',
  // Alla prima apertura Riccy è in Ottanio, il tema della serie; «Automatico» resta tra le scelte.
  theme: 'teal',
  textSize: 'normal',
  language: 'auto',
  backupReminder: true,
  sort: 'recent',
  listView: 'photos',
}

const CHOICES: { [K in 'font' | 'theme' | 'textSize' | 'language' | 'sort' | 'listView']: readonly Settings[K][] } = {
  font: ['system', 'atkinson', 'literata'],
  theme: ['auto', 'light', 'dark', 'teal', 'tealDark', 'highContrast'],
  textSize: ['xsmall', 'small', 'normal', 'large', 'xlarge'],
  language: ['auto', 'it', 'en'],
  sort: ['recent', 'title'],
  listView: ['rows', 'photos', 'big'],
}

/** Solo valori conosciuti: tutto il resto torna a quello di partenza. */
export function cleanSettings(value: unknown): Settings {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  for (const [key, choices] of Object.entries(CHOICES)) if ((choices as readonly unknown[]).includes(raw[key])) out[key] = raw[key]
  for (const key of ['reduceMotion', 'backupReminder']) if (typeof raw[key] === 'boolean') out[key] = raw[key]
  if (typeof raw.userName === 'string') out.userName = raw.userName.slice(0, 40)
  if (typeof raw.deviceName === 'string') out.deviceName = raw.deviceName
  return out as Settings
}

/** Su un telefono nuovo: le impostazioni del backup, tranne quelle già cambiate qui. */
export function mergeSettings(here: Settings, backup: unknown): Settings {
  const changed = Object.entries(here).filter(([key, value]) => value !== DEFAULT_SETTINGS[key as keyof Settings])
  return { ...cleanSettings(backup), ...Object.fromEntries(changed) }
}
