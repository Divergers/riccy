/*
 * Lingua del sito. Chi arriva sulla pagina principale (italiana) con il browser in un'altra lingua va su
 * quella inglese. La scelta fatta a mano con EN / IT vale di più e resta solo su questo dispositivo.
 */
;(() => {
  const KEY = 'riccy-lang'
  let chosen = null
  try {
    chosen = localStorage.getItem(KEY)
  } catch {
    // Archivio bloccato: si segue la lingua del browser.
  }
  const browser = (navigator.languages?.[0] ?? navigator.language ?? 'it').toLowerCase()
  const wanted = chosen ?? (browser.startsWith('it') ? 'it' : 'en')
  // Solo dalla pagina principale: un link diretto a en.html si rispetta.
  if (document.documentElement.lang === 'it' && wanted === 'en') location.replace('en.html' + location.hash)

  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('.lang a')
    if (!link) return
    try {
      localStorage.setItem(KEY, link.hreflang)
    } catch {
      // La scelta non si può ricordare: il link funziona lo stesso.
    }
  })
})()
