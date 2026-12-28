# Registro delle modifiche

Tutte le novità di Riccy, scritte per chi la usa. La più recente in alto.
Sezioni: Aggiunto, Cambiato, Corretto, Deprecato, Rimosso, Sicurezza.

## [0.1.2] – 2026-12-28

### Aggiunto
- Bozza automatica: se Riccy si chiude mentre scrivi, alla riapertura ti propone di continuare.
- Se arriva una ricetta o un link mentre scrivi, Riccy chiede cosa fare invece di chiudere quello che stavi scrivendo.
- Un segno su Opzioni e la scritta «Da controllare» su Backup quando la copia automatica non riesce.
- Il backup esportato contiene anche le versioni precedenti e le impostazioni.
- «Elimina per sempre» per una ricetta nel cestino e «Svuota il cestino». Le ricette eliminate così non ricompaiono aggiungendo quelle di un vecchio backup.

### Cambiato
- Il cestino si svuota da solo: una ricetta si cancella per sempre dopo 30 giorni, e il cestino dice quando. Chi aggiorna ha 30 giorni interi anche per quelle che c'erano già.
- Le foto che non servono più e le voci tolte dalla spesa si cancellano dopo 7 giorni.
- «Aggiungi quelle che mancano» tiene la tua versione tra quelle precedenti e dice quante ricette del backup sono nel tuo cestino.
- L'elenco usa miniature: con tante ricette si apre molto prima e occupa meno memoria.
- Sui telefoni che non sono né in italiano né in inglese Riccy parte in inglese.
- Se un ingrediente è già nella spesa per un'altra ricetta, si aggiunge lo stesso e Riccy lo dice.
- Importando da un sito restano i titoli delle parti della ricetta («Per la crema:»), in testa al primo passaggio.
- Tolti i vecchi dati della sincronizzazione: Riccy occupa meno spazio e salva più in fretta.
- Su un telefono nuovo il ripristino riporta anche l'ordine «Recenti», il cestino, la lista della spesa e le impostazioni.

### Corretto
- Se il telefono non ha spazio, Riccy lo dice e non fa più sembrare salvata una ricetta che non lo è.
- I testi lunghi non si accorciano più al riavvio, nei backup e nelle ricette ricevute.
- Se i dati salvati sono rovinati o non si aprono, Riccy lo dice invece di mostrarsi vuoto, e non tocca i backup buoni.
- Una foto che non si scrive non ferma più la copia automatica delle ricette.
- Una ricetta si apre sempre dall'inizio; tornando indietro ritrovi l'elenco com'era, con ricerca, categoria e posizione.
- Nella spesa «1,5 l latte» resta una voce sola.
- Due tocchi ravvicinati su «Duplica» o «Aggiungi alla spesa» non creano più doppioni.
- Se condividi con Riccy un testo senza link, ora lo dice.
- In inglese erano rimasti in italiano «Annulla», l'esempio degli ingredienti e la categoria nelle ricette condivise.
- Importando da un sito: i passaggi non finiscono più tutti in uno, i titoli con l'apostrofo restano interi e i testi non si accorciano più.
- Importando da un sito: più tempi riconosciuti (se Riccy non capisce un tempo, lo lascia vuoto) e lettere accentate giuste anche sui siti vecchi.
- Chi usa un lettore di schermo sente quali ingredienti e passaggi sono spuntati e quale categoria è scelta.
- Una foto rovinata non fa più fallire «Esporta»: Riccy dice di quale ricetta è, anche se era di una versione precedente. Lo dice anche per la copia automatica nella cartella.
- Se arrivano più ricette mentre scrivi, si aprono tutte, una alla volta.
- Un'impostazione che non si riesce a salvare torna com'era, invece di sembrare cambiata.
- La copia automatica si aggiorna anche se cambi solo le impostazioni.

### Sicurezza
- Le foto nelle ricette ricevute e nei backup si controllano per intero.

## [0.1.1] – 2026-12-13

### Cambiato
- In Opzioni → Informazioni la licenza è scritta per intero: GPL-3.0 o successive.
- Riccy si può aggiungere a Obtainium, per sapere quando esce una versione nuova su GitHub (link nel sito e nel README).

### Rimosso
- Testi rimasti della vecchia sincronizzazione tra dispositivi, che l'app non mostrava più.

## [0.1.0] – 2026-12-12 · prima versione pubblica

### Aggiunto
- Ricette con foto, ingredienti, passaggi, categorie e preferite; tre modi di vedere l'elenco.
- Import di una ricetta da un link: si controlla tutto prima di salvarla.
- Lista della spesa con gli ingredienti delle ricette, divisi per ricetta.
- Backup: ricette e foto in un file zip da esportare e importare; copia automatica facoltativa in una cartella (ultimi tre giorni); promemoria ogni sette giorni.
- Condivisione su WhatsApp come pagina web: chi non ha Riccy legge la ricetta nel browser, chi ce l'ha la salva con un tocco.
- Temi Chiaro, Scuro, Ottanio, Ottanio scuro e Alto contrasto; cinque grandezze del testo; italiano e inglese.
- Cestino e versioni precedenti di ogni ricetta.
- Le preferite si segnano con il cuore direttamente dall'elenco.
- Ogni categoria ha un colore: le ricette senza foto mostrano l'iniziale su quel colore.
- In Opzioni → Informazioni: le donazioni (Liberapay e GitHub Sponsors), il codice sorgente e dove segnalare un problema.
- Riccy è software libero con licenza GPL-3.0.

### Sicurezza
- I file di un backup hanno una grandezza massima: un file rovinato non blocca l'app.
- Riccy apre solo file passati nel modo moderno di Android (niente più indirizzi `file://`).
