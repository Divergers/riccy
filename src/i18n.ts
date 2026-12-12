/*
 * Le scritte passano da `t()`: la chiave è la frase italiana, il dizionario è inglese.
 * Una chiave che manca nel dizionario resta in italiano. `{n}` e simili si sostituiscono con `vars`.
 */

export type Lang = 'it' | 'en'

let current: Lang = 'it'

export function setLanguage(lang: Lang): void {
  current = lang
  document.documentElement.lang = lang
}

export function language(): Lang {
  return current
}

/** «Automatica»: italiano se il dispositivo è in italiano, altrimenti inglese. */
export function deviceLanguage(): Lang {
  const list = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : []
  for (const item of list) {
    const code = item.toLowerCase().slice(0, 2)
    if (code === 'it') return 'it'
    if (code === 'en') return 'en'
  }
  return 'it'
}

/**
 * Il testo nella lingua scelta. La chiave è il testo italiano; se la stessa parola ha due significati,
 * dopo «|» si scrive il contesto, che non si mostra: «Preparazione» (i passaggi) e
 * «Preparazione|tempo» (i minuti) in inglese sono «Method» e «Prep».
 */
export function t(key: string, vars?: Record<string, string | number>): string {
  let text = current === 'en' ? EN[key] ?? key : key
  const context = text.indexOf('|')
  if (context >= 0) text = text.slice(0, context)
  if (vars) for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value))
  return text
}

/** Le categorie predefinite si mostrano nella lingua scelta finché non le rinomini. */
const DEFAULT_NAMES: Record<string, string> = {
  'cat-antipasti': 'Antipasti',
  'cat-primi': 'Primi',
  'cat-secondi': 'Secondi',
  'cat-contorni': 'Contorni',
  'cat-dolci': 'Dolci',
  'cat-lievitati': 'Pane e lievitati',
  'cat-altro': 'Altro',
}

export function categoryName(category: { id: string; name: string }): string {
  return DEFAULT_NAMES[category.id] === category.name ? t(category.name) : category.name
}

const EN: Record<string, string> = {
  // Categorie predefinite
  Antipasti: 'Starters',
  Primi: 'First courses',
  Secondi: 'Main courses',
  Contorni: 'Sides',
  Dolci: 'Desserts',
  'Pane e lievitati': 'Bread & baking',
  Altro: 'Other',

  // Barra e titoli
  Ricette: 'Recipes',
  Preferite: 'Favourites',
  Nuova: 'New',
  Impostazioni: 'Settings',
  Opzioni: 'Options',
  "Tu e l'app": 'You and the app',
  'Su Riccy': 'About Riccy',
  'Una ricetta mandata da un altro telefono: pagina .html o file .ricetta.': 'A recipe sent from another phone: an .html page or a .ricetta file.',
  'Le tue ricette': 'Your recipes',
  'Cerca una ricetta o un ingrediente': 'Search a recipe or an ingredient',
  Tutte: 'All',
  Recenti: 'Recent',
  'A-Z': 'A-Z',
  'Link della ricetta': 'Recipe link',
  Sezioni: 'Sections',
  'Cosa aggiungere alla spesa': 'What to add to the shopping list',
  'Ancora nessuna ricetta.': 'No recipes yet.',
  'Tocca «Nuova» per scrivere la prima, oppure apri una ricetta ricevuta su WhatsApp.': 'Tap “New” to write your first one, or open a recipe you received on WhatsApp.',
  'Nessuna ricetta trovata.': 'No recipes found.',
  'Nessuna preferita ancora. Tocca il cuore in una ricetta.': 'No favourites yet. Tap the heart on a recipe.',
  '{n} ricette': '{n} recipes',
  '{n} preferite': '{n} favourites',
  '1 preferita': '1 favourite',
  '{f} su {n}': '{f} of {n}',
  '1 ricetta': '1 recipe',
  Indietro: 'Back',

  // Scheda ricetta
  Ingredienti: 'Ingredients',
  Preparazione: 'Method',
  'Preparazione|tempo': 'Prep',
  Porzioni: 'Servings',
  Tempo: 'Time',
  'Prep.': 'Prep',
  Cottura: 'Cooking',
  Totale: 'Total',
  Fonte: 'Source',
  Modifica: 'Edit',
  Condividi: 'Share',
  'Aggiungi alle preferite': 'Add to favourites',
  'Togli dalle preferite': 'Remove from favourites',
  Duplica: 'Duplicate',
  copia: 'copy',
  'Versioni precedenti': 'Previous versions',
  'Sposta nel cestino': 'Move to bin',
  'Nel cestino': 'Moved to bin',
  'Schermo acceso': 'Keep screen on',
  'Tocca un ingrediente o un passaggio per spuntarlo mentre cucini.': 'Tap an ingredient or a step to tick it off while cooking.',
  'Ricetta senza titolo': 'Untitled recipe',
  'Questa ricetta è nel cestino.': 'This recipe is in the bin.',
  Ripristina: 'Restore',
  'Ricetta duplicata': 'Recipe duplicated',

  // Versioni
  'Modificata qui': 'Edited here',
  'Sostituita da {name}': 'Replaced by {name}',
  'Sostituita da un altro dispositivo': 'Replaced by another device',
  'Riporta questa': 'Bring this back',
  'Nessuna versione precedente.': 'No previous versions.',
  'Versione riportata': 'Version restored',
  'Qui restano le ultime versioni di questa ricetta, solo su questo dispositivo. Se due dispositivi l\'hanno cambiata insieme, la versione che non ha vinto è qui.':
    'The latest versions of this recipe are kept here, on this device only. If two devices changed it at the same time, the version that did not win is here.',

  // Editor
  'Nuova ricetta': 'New recipe',
  'Modifica ricetta': 'Edit recipe',
  Salva: 'Save',
  Titolo: 'Title',
  'Es. Torta di mele della nonna': 'E.g. Grandma\'s apple pie',
  Categoria: 'Category',
  Nessuna: 'None',
  '+ Nuova categoria': '+ New category',
  'Nome della categoria': 'Category name',
  Aggiungi: 'Add',
  'Es. 4 persone': 'E.g. 4 people',
  'Preparazione (min)': 'Prep (min)',
  'Cottura (min)': 'Cooking (min)',
  Descrizione: 'Description',
  'Due righe per ricordarti com\'è': 'A couple of lines to remember what it is like',
  'Una riga per ingrediente. Una riga che finisce con «:» fa da titolo di gruppo, per esempio «Per la crema:».':
    'One line per ingredient. A line ending with “:” is a group title, for example “For the cream:”.',
  'Passaggio {n}': 'Step {n}',
  '+ Aggiungi passaggio': '+ Add step',
  'Togli passaggio': 'Remove step',
  'Sposta su': 'Move up',
  'Sposta giù': 'Move down',
  Etichette: 'Tags',
  'Separate da virgola: veloce, vegetariana': 'Comma separated: quick, vegetarian',
  'Link della ricetta originale': 'Link to the original recipe',
  'Aggiungi una foto': 'Add a photo',
  'Cambia foto': 'Change photo',
  'Togli foto': 'Remove photo',
  'Foto non letta. Prova con un\'altra.': 'Could not read the photo. Try another one.',
  'Salvare le modifiche?': 'Save your changes?',
  'Non salvare': 'Don\'t save',
  'Continua a scrivere': 'Keep writing',
  'Scrivi almeno il titolo.': 'Write at least the title.',
  'Ricetta salvata': 'Recipe saved',

  // Import dal web
  'Scrivila tu': 'Write it yourself',
  'Parti da un foglio bianco.': 'Start from a blank page.',
  'Importa da un sito': 'Import from a website',
  'Dal link arrivano ingredienti, passaggi e foto. Prima di salvare controlli tu.': 'Ingredients, steps and photo come from the link. You check them before saving.',
  'Funziona anche «Condividi» nel browser del telefono: scegli Riccy.': "“Share” in your phone's browser works too: choose Riccy.",
  Importa: 'Import',
  'Lettura…': 'Reading…',
  'Lettura della pagina…': 'Reading the page…',
  "Incolla l'indirizzo della pagina, quello che inizia con https://": 'Paste the page address, the one starting with https://',
  'Pagina non raggiungibile. Controlla il link e la connessione.': "This page can't be reached. Check the link and your connection.",
  'Ecco la ricetta letta dalla pagina. Controlla e correggi quello che serve, poi salva.': 'Here is the recipe read from the page. Check and fix what you need, then save.',
  'La pagina non ha la ricetta completa: ci sono titolo, foto e link. Il resto scrivilo tu.':
    "The page doesn't have the full recipe: here are the title, photo and link. Write the rest yourself.",

  // Messaggi dei file
  'Questo file non è una ricetta di Riccy.': 'This file is not a Riccy recipe.',
  'Il file è troppo grande per essere una ricetta.': 'The file is too large to be a recipe.',
  "Questa ricetta viene da una versione più nuova di Riccy. Aggiorna l'app.": 'This recipe comes from a newer version of Riccy. Update the app.',
  'La ricetta nel file è vuota.': 'The recipe in the file is empty.',
  'Questo file non è una copia di Riccy.': 'This file is not a Riccy copy.',
  "Questa copia viene da una versione più nuova di Riccy. Aggiorna l'app.": 'This copy comes from a newer version of Riccy. Update the app.',

  // Spesa
  Spesa: 'Shopping',
  'La spesa': 'Shopping list',
  '1 da prendere': '1 to get',
  '{n} da prendere': '{n} to get',
  'Aggiungi qualcosa': 'Add something',
  'La lista è vuota.': 'The list is empty.',
  'Apri una ricetta e tocca «Aggiungi alla spesa»: gli ingredienti arrivano qui, divisi per ricetta.':
    'Open a recipe and tap “Add to shopping list”: the ingredients land here, grouped by recipe.',
  'Togli questo gruppo': 'Remove this group',
  'Gruppo tolto': 'Group removed',
  '1 voce tolta': '1 item removed',
  '{n} voci tolte': '{n} items removed',
  'Spesa fatta: togli la voce spuntata': 'Done shopping: remove the ticked item',
  'Spesa fatta: togli le {n} spuntate': 'Done shopping: remove the {n} ticked items',
  'Aggiungi alla spesa': 'Add to shopping list',
  'Togli quello che hai già in casa.': 'Untick what you already have at home.',
  'già in lista': 'already on the list',
  '1 voce nella spesa': '1 item on the shopping list',
  '{n} voci nella spesa': '{n} items on the shopping list',
  'Aggiungi 1 voce': 'Add 1 item',
  'Aggiungi {n} voci': 'Add {n} items',
  'Cerca o incolla un link': 'Search or paste a link',
  'Cerca tra le preferite': 'Search your favourites',
  'Importa la ricetta da questo link': 'Import the recipe from this link',
  'Tocca il + per scriverne una, oppure incolla qui sopra il link di una ricetta.': 'Tap + to write one, or paste a recipe link above.',

  // Impostazioni a righe
  Tu: 'You',
  'Scegli una foto': 'Choose a photo',
  'Usa le iniziali': 'Use initials',
  'Il tuo nome, se vuoi': 'Your name, if you like',
  'Compare nel titolo: «Le ricette di …».': 'It appears in the title: “…’s recipes”.',
  'Le ricette di {name}': "{name}'s recipes",
  'Grandezza del testo': 'Text size',
  Carattere: 'Font',
  'Del telefono': 'Phone default',
  'Riduci animazioni': 'Reduce motion',
  'Pannelli e avvisi compaiono senza movimento.': 'Panels and notices appear without movement.',
  '«Automatica» segue la lingua del telefono.': '“Automatic” follows the phone language.',
  'Scegli una cartella su Google Drive: telefono e tablet ci scrivono e si allineano da soli.':
    'Choose a folder on Google Drive: your phone and tablet write there and stay in step on their own.',

  'Tutte le ricette': 'All recipes',
  Ordine: 'Order',

  // Ricetta mandata e ricevuta (pagina .html)
  'Apri il file con Chrome per leggere la ricetta.': 'Open the file with Chrome to read the recipe.',
  'Scarica Riccy': 'Get Riccy',
  'Apri in Riccy': 'Open in Riccy',
  'Non hai Riccy? Scaricala': "Don't have Riccy? Get it",
  'Ricetta mandata con Riccy': 'Recipe sent with Riccy',
  'leggila, poi decidi.': 'read it, then decide.',
  'Salva tra le mie ricette': 'Save to my recipes',
  Scarta: 'Discard',
  'Apri una ricetta ricevuta come file': 'Open a recipe received as a file',
  "In questa pagina non c'è una ricetta da salvare.": "There's no recipe to save on this page.",

  // Impostazioni (03/12)
  'Molto piccolo': 'Extra small',
  Piccolo: 'Small',
  'Torta di mele della nonna: 200 g di farina, 3 uova e 3 mele.': "Grandma's apple pie: 200 g flour, 3 eggs and 3 apples.",
  'Segue il telefono: {name}': 'Follows the phone: {name}',
  'Altri dispositivi': 'Other devices',
  Sincronizza: 'Sync',
  'Le ricette eliminate restano qui finché non le ripristini.': 'Deleted recipes stay here until you restore them.',
  'Una copia di tutte le ricette: per tornare indietro o passare a un altro telefono.': 'A copy of all your recipes: to go back in time or move to another phone.',
  Esporta: 'Export',
  'Scegli una cartella su Google Drive: telefono e tablet si allineano da soli.': 'Choose a Google Drive folder: your phone and tablet stay in step on their own.',
  'Nessuno, per ora.': 'None yet.',
  Togli: 'Remove',
  'Togliere «{name}»?': 'Remove “{name}”?',
  'Il suo file esce dalla cartella. Le ricette che ha scritto restano qui e passano nel file di questo dispositivo, così le riceve anche chi si collega dopo. Se quel dispositivo torna a usare la cartella, rientra da solo.':
    'Its file leaves the folder. The recipes it wrote stay here and move into this device’s file, so devices that join later get them too. If that device uses the folder again, it comes back on its own.',
  'Non riesco a raggiungere la cartella: non ho tolto niente. Riprova più tardi.': 'I can’t reach the folder: nothing was removed. Try again later.',
  Backup: 'Backup',
  "Un backup è una copia di tutte le tue ricette. Puoi tornare a com'era un giorno, oppure recuperare solo quello che manca.":
    'A backup is a copy of all your recipes. You can go back to how things were on a day, or recover only what is missing.',
  'Nella cartella, uno al giorno': 'In the folder, one a day',
  'Ricerca dei backup…': 'Looking for backups…',
  'Ancora nessuno: il primo arriva oggi, alla prima modifica.': 'None yet: the first one arrives today, with your first change.',
  Apri: 'Open',
  'Backup salvato': 'Backup saved',
  'Salva un backup in un file': 'Save a backup to a file',
  'Apri un backup da file': 'Open a backup from a file',
  'Con una cartella scelta, ogni giorno un backup va anche nella cartella «backup».': 'With a folder chosen, a daily backup also goes into its “backup” folder.',
  'Backup di {day}': 'Backup of {day}',
  '{n} ricette in questo backup.': '{n} recipes in this backup.',
  'Torna a questo backup': 'Go back to this backup',
  'Le tue ricette sono già uguali a questo backup.': 'Your recipes already match this backup.',
  "Tutto torna com'era: {t} vanno nel cestino, {r} tornano com'erano, {a} tornano indietro. Niente si perde: il cestino e le «Versioni precedenti» tengono quello di adesso.":
    'Everything goes back: {t} move to the bin, {r} go back to how they were, {a} come back. Nothing is lost: the bin and “Previous versions” keep what you have now.',
  'Fatto: le ricette sono come nel backup.': 'Done: your recipes are as in the backup.',
  Recupera: 'Recover',
  "Nel backup non c'era niente da recuperare.": 'Nothing to recover in the backup.',
  'Recuperate: {a} nuove, {u} aggiornate.': 'Recovered: {a} new, {u} updated.',
  'Questo backup non si legge adesso. Riprova tra poco.': "This backup can't be read right now. Try again shortly.",
  Privacy: 'Privacy',
  'Nessun account, nessun server nostro, nessuna statistica: Riccy non manda niente a noi.': 'No account, no server of ours, no statistics: Riccy sends nothing to us.',
  'Le ricette stanno sul telefono. Se scegli una cartella su Google Drive, ricette e foto vanno anche lì, così come sono, non cifrate: Google le può leggere.':
    'Your recipes live on your phone. If you choose a Google Drive folder, recipes and photos also go there as they are, not encrypted: Google can read them.',
  'Quando importi una ricetta da un sito, Riccy apre quella pagina come farebbe Chrome sul telefono: il sito vede il tuo indirizzo internet, come quando lo visiti.':
    'When you import a recipe from a website, Riccy opens that page like Chrome on your phone would: the site sees your internet address, as when you visit it.',
  'Quando mandi una ricetta, la pagina con la foto va a chi scegli tu, per esempio su WhatsApp.': 'When you send a recipe, the page with its photo goes to whoever you choose, for example on WhatsApp.',
  'Il backup automatico di Android è spento: i tuoi dati non finiscono in copie che non controlli.': "Android's automatic backup is off: your data doesn't end up in copies you don't control.",
  'Riccy {v}. Le tue ricette, sul tuo telefono. Nessun account, nessun server.': 'Riccy {v}. Your recipes, on your phone. No account, no server.',
  'Riccy è gratis e senza pubblicità. Se ti è utile, puoi offrire un caffè.': 'Riccy is free and has no ads. If you find it useful, you can buy me a coffee.',
  'Dona con Liberapay': 'Donate with Liberapay',
  'Sponsor su GitHub': 'Sponsor on GitHub',
  'Codice sorgente': 'Source code',
  'Segnala un problema': 'Report a problem',
  'Su GitHub, nelle segnalazioni': 'On GitHub, in the issues',
  "Riccy è software libero, con licenza GPL-3.0. Il nome e l'icona di Riccy non sono liberi: chi ne fa una copia deve cambiarli.":
    "Riccy is free software, licensed under the GPL-3.0. The Riccy name and icon are not: anyone making a copy must change them.",
  'Caratteri: Fraunces, Atkinson Hyperlegible e Literata (licenza SIL Open Font). Fatto con React e Capacitor (licenza MIT).':
    'Fonts: Fraunces, Atkinson Hyperlegible and Literata (SIL Open Font License). Made with React and Capacitor (MIT License).',

  // Elenco (03/12)
  'Come vedere le ricette': 'How to show recipes',
  'Elenco delle ricette': 'Recipe list',
  Righe: 'Rows',
  'Con foto': 'With photos',
  Grandi: 'Large',
  'Solo i titoli: ne vedi tante insieme.': 'Titles only: you see many at once.',
  'Una foto piccola accanto al titolo.': 'A small photo next to the title.',
  'La foto grande sopra il titolo.': 'A large photo above the title.',

  // Ricevute
  'Ricetta ricevuta': 'Recipe received',
  'Salva nelle mie ricette': 'Save to my recipes',
  'Non ora': 'Not now',
  '{n} ingredienti · {s} passaggi': '{n} ingredients · {s} steps',
  'Hai già una ricetta con questo titolo: questa si salva come una ricetta in più.': 'You already have a recipe with this title: this one will be saved as an extra recipe.',
  'File non aperto': 'File not opened',
  Chiudi: 'Close',

  // Condivisione
  'Aprila con Riccy per salvarla tra le tue ricette.': 'Open it with Riccy to save it to your recipes.',
  'La preparazione completa è nel file.': 'The full method is in the file.',

  // Impostazioni
  'Cartella condivisa': 'Shared folder',
  'Scegli una cartella su Google Drive (o un\'altra cartella sincronizzata): telefono e tablet ci scrivono e si allineano da soli.':
    'Choose a folder on Google Drive (or another synced folder): your phone and tablet write there and stay in step on their own.',
  'Scegli cartella': 'Choose folder',
  'Cambia cartella': 'Change folder',
  Scollega: 'Disconnect',
  'Sincronizza ora': 'Sync now',
  'Dati solo su questo dispositivo.': 'Data only on this device.',
  'Aggiungi quelle che mancano': 'Add what’s missing',
  'Aggiunge le ricette che qui non ci sono. Se il backup ha una versione più recente di una ricetta, aggiorna quella.': 'Adds the recipes that aren’t here. If the backup has a newer version of a recipe, it updates that one.',
  'Sostituisci con il backup': 'Replace with the backup',
  'Le tue ricette diventano quelle del backup.': 'Your recipes become the ones in the backup.',
  'Vanno nel cestino: {n}.': 'Moved to the trash: {n}.',
  'Tornano alla versione del backup: {n}.': 'Back to the backup version: {n}.',
  'Si aggiungono: {n}.': 'Added: {n}.',
  'Sostituisci': 'Replace',
  'Allineato alle {time}.': 'In step at {time}.',
  '1 ricetta in questo backup.': '1 recipe in this backup.',
  'Salvataggio della copia…': 'Saving the copy…',
  'La copia si aggiorna a ogni modifica.': 'The copy updates after every change.',
  'Ultima copia alle {time}.': 'Last copy at {time}.',
  'Copia automatica': 'Automatic copy',
  'Ancora nessuna copia: arriva con la prima ricetta.': 'No copy yet: it comes with your first recipe.',
  'Le ricette sono solo su questo telefono.': 'Your recipes are only on this phone.',
  'Scegli dove salvare': 'Choose where to save',
  'Per passare a un altro telefono': 'To move to another phone',
  'Le ricette stanno sul telefono. Se scegli una cartella per la copia automatica, ricette e foto vanno anche lì, non cifrate: se la cartella è su Google Drive, Google le può leggere.': 'Recipes live on the phone. If you choose a folder for the automatic copy, recipes and photos also go there, unencrypted: if the folder is on Google Drive, Google can read them.',
  'Qui restano le ultime versioni di questa ricetta, solo su questo dispositivo.': 'The latest versions of this recipe are kept here, only on this device.',
  'Cambia': 'Change',
  'Apro il backup…': 'Opening the backup…',
  'Ripristino in corso…': 'Restoring…',
  'Preparo il backup…': 'Preparing the backup…',
  'Consigliata una cartella di questo telefono: su Google Drive i file possono comparire in ritardo.': 'A folder on this phone is recommended: on Google Drive files may show up late.',
  'Promemoria backup': 'Backup reminder',
  'Se le ricette sono cambiate, dopo 7 giorni Riccy propone di esportarle.': 'If your recipes changed, after 7 days Riccy offers to export them.',
  'Foto che ora non si trovano: {n}. Per averle, collega la cartella del backup e usa Apri.': 'Photos that can’t be found right now: {n}. To get them, link the backup folder and use Open.',
  'Vuoi salvare un backup completo?': 'Save a full backup?',
  'Le ricette sono cambiate. Un backup tiene al sicuro ricette e foto.': 'Your recipes have changed. A backup keeps recipes and photos safe.',
  'Foto che ora non si trovano nella cartella: {n}. Riprova tra poco.': 'Photos that can’t be found in the folder right now: {n}. Try again shortly.',
  'Backup non salvato. Riprova.': 'Backup not saved. Try again.',
  'Controllato alle {time}: nessun altro dispositivo, per ora.': 'Checked at {time}: no other device yet.',
  'Se ne usi già un altro, Drive può metterci un po’ a scaricare la cartella: tocca Sincronizza tra poco.': 'If you already use another one, Drive may need a while to download the folder: tap Sync in a moment.',
  'Allineamento in corso…': 'Syncing…',
  'Cartella non raggiungibile adesso. Qui è tutto salvato.': 'Can\'t reach the folder right now. Everything is saved here.',
  'Impossibile scrivere nella cartella adesso. Qui è tutto salvato.': 'Can\'t write to the folder right now. Everything is saved here.',
  'Ancora da allineare.': 'Not synced yet.',
  'Altri dispositivi: {list}': 'Other devices: {list}',
  'senza nome': 'unnamed',
  'Nome di questo dispositivo': 'This device\'s name',
  'Es. Telefono di Marco': 'E.g. Marco\'s phone',
  'Lo vedono gli altri dispositivi della cartella.': 'Other devices in the folder see it.',
  'Il browser non permette di scegliere una cartella. Usa Chrome o Edge.': 'This browser can\'t choose a folder. Use Chrome or Edge.',
  Aspetto: 'Appearance',
  Tema: 'Theme',
  Automatico: 'Automatic',
  Chiaro: 'Light',
  Scuro: 'Dark',
  Ottanio: 'Teal',
  'Ottanio scuro': 'Dark teal',
  'Alto contrasto': 'High contrast',
  Testo: 'Text',
  Normale: 'Normal',
  Grande: 'Large',
  'Molto grande': 'Extra large',
  Enorme: 'Huge',
  Lingua: 'Language',
  Automatica: 'Automatic',
  Italiano: 'Italiano',
  English: 'English',
  Categorie: 'Categories',
  Rinomina: 'Rename',
  Elimina: 'Delete',
  'Eliminare «{name}»? Le sue ricette restano, senza categoria.': 'Delete “{name}”? Its recipes stay, without a category.',
  Cestino: 'Bin',
  'Apri il cestino': 'Open the bin',
  'Nuova categoria': 'New category',
  'Colore di «{name}»': 'Colour of “{name}”',
  "Le ricette senza foto di questa categoria hanno l'iniziale su questo colore.": 'Recipes in this category without a photo show their initial on this colour.',
  Colore: 'Colour',
  Terracotta: 'Terracotta',
  Arancio: 'Orange',
  Ocra: 'Ochre',
  Oliva: 'Olive',
  Verde: 'Green',
  Blu: 'Blue',
  Viola: 'Purple',
  Prugna: 'Plum',
  Rosa: 'Pink',
  Grigio: 'Grey',
  'Il cestino è vuoto.': 'The bin is empty.',
  'Le ricette nel cestino restano finché non le ripristini.': 'Recipes in the bin stay until you restore them.',
  Copie: 'Copies',
  'Una copia completa, con le foto, in un solo file. Importarla aggiunge le ricette che mancano e non cancella niente.':
    'A full copy, with photos, in a single file. Importing it adds missing recipes and deletes nothing.',
  'Esporta una copia': 'Export a copy',
  'Importa una copia': 'Import a copy',
  'Apri un file .ricetta': 'Open a .ricetta file',
  'Copia salvata': 'Copy saved',
  'Copia importata: {a} nuove, {u} aggiornate.': 'Copy imported: {a} new, {u} updated.',
  'Nella copia non c\'era niente di nuovo.': 'Nothing new in the copy.',
  'Con una cartella scelta, ogni giorno una copia dei dati va anche nella cartella «backup».': 'With a folder chosen, a daily copy of your data also goes into its “backup” folder.',
  Informazioni: 'About',
  'Riccy {v} · le tue ricette, sul tuo telefono. Nessun account, nessun server.': 'Riccy {v} · your recipes, on your phone. No account, no server.',
}
