/* Icone a tratto, 24×24, disegnate qui: niente librerie di icone da scaricare. */

const paths: Record<string, string> = {
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z M4 21a2 2 0 0 1 2-2h13 M9 7h6',
  /* Versione piena del libro: la riga sulla copertina resta come un taglio. */
  bookFilled: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z M8.5 5.8h7v2.8h-7Z M4 21a2 2 0 0 1 2-2h13',
  /* Libro aperto, per la voce Ricette della barra: due pagine e la costola al centro. */
  bookOpen: 'M2.5 5.5C5 4.3 8.8 4.2 12 6.2c3.2-2 7-1.9 9.5-.7v13.8c-2.5-1.2-6.3-1.3-9.5.7-3.2-2-7-1.9-9.5-.7Z M12 6.2v13.6',
  /* Piena: le due pagine separate da uno spazio, così la costola si vede. */
  bookOpenFilled: 'M2.5 5.5C5 4.3 8.6 4.2 10.8 5.6v13.7c-2.3-1.2-5.8-1.1-8.3.1Z M13.2 5.6c2.2-1.4 5.8-1.3 8.3-.1v13.9c-2.5-1.2-6-1.3-8.3-.1Z',
  /* Busta della spesa (al posto del carrello, che sa di negozio online). */
  bag: 'M5 8h14l-1.2 12H6.2L5 8Z M9 8V6.5a3 3 0 0 1 6 0V8',
  /* Piena: il manico è un anello sottile chiuso, così resta un manico e non un pieno. */
  bagFilled: 'M5 8h14l-1.2 12H6.2L5 8Z M8.4 8V6.5a3.6 3.6 0 0 1 7.2 0V8h-1.5V6.5a2.1 2.1 0 0 0-4.2 0V8Z',
  heart: 'M12 20s-7-4.4-9-8.6C1.6 8.4 3.4 5 6.8 5c2 0 3.3 1.1 4.2 2.4h2C13.9 6.1 15.2 5 17.2 5c3.4 0 5.2 3.4 3.8 6.4-2 4.2-9 8.6-9 8.6Z',
  plus: 'M12 5v14 M5 12h14',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
  /* Versione piena dell'ingranaggio: il buco al centro più largo, così si vede anche pieno. */
  settingsFilled: 'M12 15.8a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z M20 20l-4-4',
  back: 'M15 18l-6-6 6-6',
  edit: 'M4 20h4L19 9l-4-4L4 16v4Z M14 6l4 4',
  trash: 'M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3',
  share: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M8.6 13.5l6.8 4 M15.4 6.5l-6.8 4',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4V8Z M12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7v5l3 2',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5 M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 14.8c2 .6 3.2 2.4 3.5 5.2',
  close: 'M6 6l12 12 M18 6L6 18',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z',
  link: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1 M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1',
  copy: 'M9 9h11v11H9V9Z M5 15H4V4h11v1',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l3 2',
  sync: 'M20 11a8 8 0 0 0-14.6-4.5L4 8 M4 3v5h5 M4 13a8 8 0 0 0 14.6 4.5L20 16 M20 21v-5h-5',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4',
  pot: 'M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-6Z M2 10h20 M9 6c0-1 1-1.5 1-2.5 M14 6c0-1 1-1.5 1-2.5',
  file: 'M6 3h8l5 5v13H6V3Z M14 3v5h5',
  // Esporta: freccia che esce dal vassoio, verso l'alto.
  exportFile: 'M12 15V3 M7 8l5-5 5 5 M4 17v3h16v-3',
  // Importa: freccia che entra nel vassoio, verso il basso.
  importFile: 'M12 3v12 M7 10l5 5 5-5 M4 17v3h16v-3',
  palette: 'M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z M7.5 11.5h.01 M10 7.5h.01 M14.5 7.5h.01 M17 11h.01',
  tag: 'M3 12V4h8l10 10-8 8L3 12Z M7.5 7.5h.01',
  archive: 'M3 4h18v4H3V4Z M5 8v12h14V8 M10 12h4',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 11v6 M12 7.5h.01',
  cart: 'M3 4h2.5l2.2 11h10.6l2-8H6.6 M9.5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z M17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  forward: 'M9 6l6 6-6 6',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M4 21c.8-4 4-6.5 8-6.5s7.2 2.5 8 6.5',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M3 12h18 M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9 M12 3C9.5 5.6 8.2 8.6 8.2 12s1.3 6.4 3.8 9',
  lock: 'M6 11h12v10H6V11Z M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11 M12 15v2',
  rows: 'M4 6h16 M4 12h16 M4 18h16',
  listPhoto: 'M3 5h6v6H3V5Z M3 13h6v6H3v-6Z M12 7h9 M12 15h9',
  grid: 'M4 4h16v9H4V4Z M4 16h16 M4 20h10',
  unlink: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4 M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4 M4 4l16 16',
}

export function Icon({ name, size = 22, filled = false }: { name: keyof typeof paths | string; size?: number; filled?: boolean }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      fillRule="evenodd"
      stroke="currentColor"
      strokeWidth={filled ? 1.4 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Piena: i contorni interni (il buco dell'ingranaggio, la riga del libro) restano vuoti. */}
      <path d={(filled && paths[`${name}Filled`]) || paths[name] || ''} />
    </svg>
  )
}
