/*
 * Schermate dell'app per il sito: apre il dev server (npm run dev, porta 5175) in un Chrome nascosto
 * con la misura di un telefono 20:9 (come un Motorola Edge 30, 1080 × 2400), carica alcune ricette
 * di esempio e salva ogni schermata due volte:
 * - site/shots/<nome>.webp, 600 px di larghezza, leggera, per il sito;
 * - release/shots/<nome>.png, 1080 × 2400, per le schede di F-Droid (release/ non va in git).
 *
 *   node scripts/site-shots.mjs
 *   RICCY_LANG=en node scripts/site-shots.mjs   (app e ricette di esempio in inglese: en-<nome>)
 *
 * Usa un profilo di Chrome temporaneo: le ricette di esempio non toccano quelle vere.
 */
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const APP = process.env.APP ?? 'http://localhost:5175/'
const EN = process.env.RICCY_LANG === 'en'
const PREFIX = EN ? 'en-' : ''
const OUT = 'site/shots'
const OUT_FULL = 'release/shots'
/** Il telefono: 400 × 889 punti; × 2,7 = 1080 × 2400 pixel, × 1,5 = 600 px per il sito. */
const PHONE = { width: 400, height: 889, mobile: true }
const PORT = 9333
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const now = '2026-12-05T10:00:00.000Z'

const recipe = (id, title, categoryId, extra) => ({
  id, archive: 'me', title, categoryId, description: '', ingredients: [], steps: [], prepMinutes: null, cookMinutes: null,
  servings: '', tags: [], favorite: false, photo: null, sourceUrl: '', createdAt: now, updatedAt: now, deletedAt: null, ...extra,
})

const recipes = [
  recipe('r1', 'Risotto alla zucca', 'cat-primi', {
    description: 'Cremoso, dolce, con un filo di rosmarino. Il preferito dell\'autunno.',
    servings: '4 persone', prepMinutes: 15, cookMinutes: 25, favorite: true, updatedAt: '2026-12-05T09:00:00.000Z',
    ingredients: ['320 g riso Carnaroli', '500 g zucca a cubetti', '1 scalogno', '1 l brodo vegetale caldo', '40 g burro', '50 g parmigiano grattugiato', '1 rametto di rosmarino', 'Sale e pepe'],
    steps: [
      'Fai appassire lo scalogno tritato con metà del burro, poi aggiungi la zucca e lasciala ammorbidire per 10 minuti.',
      'Unisci il riso e tostalo per 2 minuti, mescolando.',
      'Aggiungi il brodo un mestolo alla volta, aspettando che si assorba, per circa 18 minuti.',
      'Spegni, manteca con il burro rimasto e il parmigiano. Lascia riposare un minuto e servi con il rosmarino.',
    ],
  }),
  recipe('r2', 'Tiramisù della nonna', 'cat-dolci', { favorite: true, servings: '8 porzioni', prepMinutes: 30, updatedAt: '2026-12-04T18:00:00.000Z' }),
  recipe('r3', 'Pollo al limone', 'cat-secondi', { servings: '4 persone', prepMinutes: 10, cookMinutes: 30, updatedAt: '2026-12-04T12:00:00.000Z' }),
  recipe('r4', 'Focaccia morbida', 'cat-lievitati', { favorite: true, servings: '1 teglia', prepMinutes: 20, cookMinutes: 25, updatedAt: '2026-12-03T17:00:00.000Z' }),
  recipe('r5', 'Insalata di farro e verdure', 'cat-contorni', { servings: '4 persone', prepMinutes: 15, cookMinutes: 30, updatedAt: '2026-12-02T13:00:00.000Z' }),
  recipe('r6', 'Pasta e ceci', 'cat-primi', { servings: '4 persone', prepMinutes: 10, cookMinutes: 35, updatedAt: '2026-12-01T20:00:00.000Z' }),
  recipe('r7', 'Bruschette al pomodoro', 'cat-antipasti', { servings: '6 fette', prepMinutes: 10, cookMinutes: 5, updatedAt: '2026-11-30T19:00:00.000Z' }),
]

const shoppingFrom = (recipeId, recipeTitle, items, checked = []) =>
  items.map((text, order) => ({ id: `${recipeId}-s${order}`, archive: 'me', text, recipeId, recipeTitle, checked: checked.includes(order), order, updatedAt: now, deletedAt: null }))

const shopping = [
  ...shoppingFrom('r1', 'Risotto alla zucca', ['320 g riso Carnaroli', '500 g zucca a cubetti', '1 scalogno', '50 g parmigiano grattugiato'], [2]),
  ...shoppingFrom('r4', 'Focaccia morbida', ['500 g farina 0', '7 g lievito di birra', 'Olio extravergine'], [0]),
  ...shoppingFrom('manual', '', ['Caffè', 'Latte']).map((item) => ({ ...item, recipeId: null })),
]

const categories = [
  ['cat-antipasti', 'Antipasti'], ['cat-primi', 'Primi'], ['cat-secondi', 'Secondi'], ['cat-contorni', 'Contorni'],
  ['cat-dolci', 'Dolci'], ['cat-lievitati', 'Pane e lievitati'], ['cat-altro', 'Altro'],
].map(([id, name], order) => ({ id, archive: 'me', name, order, updatedAt: '2000-01-01T00:00:00.000Z', deletedAt: null }))

/* Le stesse ricette in inglese, per la pagina inglese del sito. */
const english = {
  'Risotto alla zucca': 'Pumpkin risotto', 'Tiramisù della nonna': 'Grandma\'s tiramisu', 'Pollo al limone': 'Lemon chicken',
  'Focaccia morbida': 'Soft focaccia', 'Insalata di farro e verdure': 'Spelt and vegetable salad', 'Pasta e ceci': 'Pasta and chickpeas',
  'Bruschette al pomodoro': 'Tomato bruschetta', 'Cremoso, dolce, con un filo di rosmarino. Il preferito dell\'autunno.': 'Creamy and sweet, with a hint of rosemary. An autumn favourite.',
  '4 persone': '4 people', '8 porzioni': '8 servings', '1 teglia': '1 tray', '6 fette': '6 slices',
  '320 g riso Carnaroli': '320 g Carnaroli rice', '500 g zucca a cubetti': '500 g diced pumpkin', '1 scalogno': '1 shallot',
  '1 l brodo vegetale caldo': '1 l hot vegetable stock', '40 g burro': '40 g butter', '50 g parmigiano grattugiato': '50 g grated parmesan',
  '1 rametto di rosmarino': '1 sprig of rosemary', 'Sale e pepe': 'Salt and pepper',
  '500 g farina 0': '500 g flour', '7 g lievito di birra': '7 g yeast', 'Olio extravergine': 'Extra virgin olive oil', 'Caffè': 'Coffee', 'Latte': 'Milk',
  'Fai appassire lo scalogno tritato con metà del burro, poi aggiungi la zucca e lasciala ammorbidire per 10 minuti.': 'Soften the chopped shallot in half of the butter, then add the pumpkin and cook for 10 minutes.',
  'Unisci il riso e tostalo per 2 minuti, mescolando.': 'Add the rice and toast it for 2 minutes, stirring.',
  'Aggiungi il brodo un mestolo alla volta, aspettando che si assorba, per circa 18 minuti.': 'Add the stock a ladle at a time, letting it absorb, for about 18 minutes.',
  'Spegni, manteca con il burro rimasto e il parmigiano. Lascia riposare un minuto e servi con il rosmarino.': 'Turn off the heat, stir in the remaining butter and the parmesan. Rest for a minute and serve with rosemary.',
}
const translate = (value) => (typeof value === 'string' ? english[value] ?? value : Array.isArray(value) ? value.map(translate) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, translate(item)])) : value)
const data = { recipes, categories, shopping }
const doc = JSON.stringify(EN ? { ...translate(data), categories } : data)
const settings = JSON.stringify({ theme: 'teal', listView: 'photos', language: EN ? 'en' : 'it', sort: 'recent' })

const profile = mkdtempSync(join(tmpdir(), 'riccy-shots-'))
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function connect() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
      const page = list.find((item) => item.type === 'page')
      if (page) return page.webSocketDebuggerUrl
    } catch {
      // Chrome non è ancora pronto.
    }
    await sleep(200)
  }
  throw new Error('Chrome non risponde')
}

const socket = new WebSocket(await connect())
await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
let next = 0
const waiting = new Map()
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  if (message.id && waiting.has(message.id)) {
    waiting.get(message.id)(message)
    waiting.delete(message.id)
  }
})
const send = (method, params = {}) => new Promise((resolve, reject) => {
  next += 1
  waiting.set(next, (message) => (message.error ? reject(new Error(`${method}: ${message.error.message}`)) : resolve(message.result)))
  socket.send(JSON.stringify({ id: next, method, params }))
})
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value

await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { ...PHONE, deviceScaleFactor: 2.7 })
await send('Page.navigate', { url: APP })
await sleep(2500)

// Le ricette di esempio vanno nell'archivio dell'app (IndexedDB «riccy»), poi si ricarica.
await evaluate(`new Promise((resolve, reject) => {
  const request = indexedDB.open('riccy', 1)
  request.onupgradeneeded = () => { request.result.createObjectStore('kv'); request.result.createObjectStore('photos') }
  request.onsuccess = () => {
    const tx = request.result.transaction('kv', 'readwrite')
    tx.objectStore('kv').put(${JSON.stringify(doc)}, 'doc')
    tx.objectStore('kv').put(${JSON.stringify(settings)}, 'settings')
    tx.oncomplete = () => resolve(true)
    tx.onerror = () => reject(tx.error)
  }
  request.onerror = () => reject(request.error)
})`)
await send('Page.reload')
await sleep(2500)

/*
 * Come su un telefono vero: in alto la barra di stato (ora, rete, batteria), in basso la zona dei
 * gesti di Android. L'app la riceve dalle stesse variabili che usa Capacitor, così la barra in basso
 * e la sua linguetta stanno sopra la zona dei gesti e gli angoli tondi della cornice non tagliano niente.
 */
await evaluate(`(() => {
  const root = document.documentElement
  root.style.setProperty('--safe-area-inset-top', '34px')
  root.style.setProperty('--safe-area-inset-bottom', '22px')
  const bar = document.createElement('div')
  bar.setAttribute('aria-hidden', 'true')
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;height:34px;z-index:99;display:flex;align-items:center;justify-content:space-between;padding:0 30px;color:#fff;font:600 13px system-ui,sans-serif;pointer-events:none'
  bar.innerHTML = '<span>10:00</span><svg width="44" height="14" viewBox="0 0 44 14" fill="#fff"><path d="M1 13h3V9H1z M6 13h3V6H6z M11 13h3V3h-3z"/><rect x="22" y="2" width="18" height="10" rx="2.5" fill="none" stroke="#fff" stroke-width="1.4"/><rect x="24" y="4" width="12" height="6" rx="1"/><rect x="41" y="5" width="2" height="4" rx="1"/></svg>'
  document.body.appendChild(bar)
  const home = document.createElement('div')
  home.setAttribute('aria-hidden', 'true')
  home.style.cssText = 'position:fixed;bottom:8px;left:50%;width:110px;height:4px;margin-left:-55px;border-radius:2px;background:rgba(255,255,255,0.7);z-index:99;pointer-events:none'
  document.body.appendChild(home)
})()`)

mkdirSync(OUT, { recursive: true })
mkdirSync(OUT_FULL, { recursive: true })
async function shot(name) {
  await sleep(700)
  const full = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(OUT_FULL, `${PREFIX}${name}.png`), Buffer.from(full.data, 'base64'))
  // La stessa schermata a 600 px, in WebP: Chrome la ridisegna nitida, non la rimpicciolisce.
  await send('Emulation.setDeviceMetricsOverride', { ...PHONE, deviceScaleFactor: 1.5 })
  await sleep(400)
  const small = await send('Page.captureScreenshot', { format: 'webp', quality: 82 })
  writeFileSync(join(OUT, `${PREFIX}${name}.webp`), Buffer.from(small.data, 'base64'))
  await send('Emulation.setDeviceMetricsOverride', { ...PHONE, deviceScaleFactor: 2.7 })
  await sleep(300)
  console.log(`${OUT}/${PREFIX}${name}.webp  ${OUT_FULL}/${PREFIX}${name}.png`)
}
const click = (selector, text) => evaluate(`(() => {
  const item = [...document.querySelectorAll(${JSON.stringify(selector)})].find((node) => node.textContent.includes(${JSON.stringify(text)}))
  if (!item) return false
  item.click()
  return true
})()`)

await shot('elenco')
if (!(await click('.cards li *', EN ? 'Pumpkin risotto' : 'Risotto alla zucca'))) throw new Error('Ricetta non trovata')
await shot('ricetta')
// Dalla ricetta la barra non c'è: si torna all'elenco con «Indietro», poi si apre la spesa.
await evaluate(`document.querySelector('[aria-label="${EN ? 'Back' : 'Indietro'}"]')?.click()`)
await sleep(600)
if (!(await click('.bar-btn', EN ? 'Shopping' : 'Spesa'))) throw new Error('Spesa non trovata')
await shot('spesa')

socket.close()
chrome.kill()
await sleep(500)
try {
  rmSync(profile, { recursive: true, force: true })
} catch {
  // Chrome a volte tiene ancora un file: la cartella temporanea si pulisce da sola.
}
