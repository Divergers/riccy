<h1><img src="fastlane/metadata/android/en-US/images/icon.png" width="48" height="48" align="absmiddle" alt=""> Riccy</h1>

**Le tue ricette, sul tuo telefono.** Un ricettario personale per Android: semplice, leggibile,
senza account e senza pubblicità.

[English](README.md) · [Sito](https://divergers.github.io/riccy/)

<p>
  <a href="https://github.com/Divergers/riccy/releases/latest"><img src=".github/buttons/it/download.svg" height="38" alt="Scarica l'APK"></a>&nbsp;<a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/Divergers/riccy"><img src=".github/buttons/obtainium.png" height="38" alt="Aggiungi a Obtainium"></a>
  <a href="https://liberapay.com/Mk07/donate"><img src="https://liberapay.com/assets/widgets/donate.svg" width="105" alt="Dona con Liberapay"></a>&nbsp;<a href="https://github.com/sponsors/Mirko007-80"><img src=".github/buttons/it/sponsors.svg" height="38" alt="Sponsor su GitHub"></a>
</p>

<pre><a href="fastlane/metadata/android/it-IT/images/phoneScreenshots/1.png"><img src="fastlane/metadata/android/it-IT/images/phoneScreenshots/1.png" width="200" alt="L'elenco delle ricette"></a> <a href="fastlane/metadata/android/it-IT/images/phoneScreenshots/2.png"><img src="fastlane/metadata/android/it-IT/images/phoneScreenshots/2.png" width="200" alt="Una ricetta aperta"></a> <a href="fastlane/metadata/android/it-IT/images/phoneScreenshots/3.png"><img src="fastlane/metadata/android/it-IT/images/phoneScreenshots/3.png" width="200" alt="La lista della spesa"></a> <a href="fastlane/metadata/android/it-IT/images/phoneScreenshots/4.png"><img src="fastlane/metadata/android/it-IT/images/phoneScreenshots/4.png" width="200" alt="L'elenco delle ricette, metà con il tema chiaro e metà con quello scuro"></a> <a href="fastlane/metadata/android/it-IT/images/phoneScreenshots/5.png"><img src="fastlane/metadata/android/it-IT/images/phoneScreenshots/5.png" width="200" alt="Una ricetta aperta, metà con il tema chiaro e metà con quello scuro"></a></pre>

## Cosa fa

- **Importa da un link**: incolli l'indirizzo di un sito di ricette e Riccy legge titolo, ingredienti,
  passaggi e foto. Prima di salvare controlli tu.
- **Scrivi le tue ricette** con foto, categorie colorate, tempi e porzioni; le preferite si segnano con un cuore.
- **Lista della spesa**: con un tocco gli ingredienti di una ricetta finiscono nella spesa, divisi per ricetta.
- **Mentre cucini**: tocchi un ingrediente o un passaggio per spuntarlo, e lo schermo può restare acceso.
- **Il tuo backup**: ricette e foto in un solo file zip, da esportare e importare su un altro telefono. Se
  scegli una cartella, Riccy ci salva anche una copia dopo le modifiche (gli ultimi tre giorni), e ogni
  sette giorni può ricordarti di esportare.
- **Condividi su WhatsApp**: la ricetta parte come pagina web. Chi non ha Riccy la legge nel browser,
  chi ce l'ha la salva con un tocco.
- **Puoi tornare indietro**: cestino per 30 giorni e versioni precedenti di ogni ricetta.
- **Leggibile per tutti**: cinque grandezze del testo, il carattere Atkinson Hyperlegible, temi Chiaro,
  Scuro, Ottanio, Ottanio scuro e Alto contrasto. In italiano e in inglese.

## Privacy

Nessun account e nessun server: le ricette stanno sul telefono. I backup vanno solo dove li salvi tu: nel
file che esporti e, se vuoi, in una cartella che scegli. Non sono cifrati. Nessuna statistica, nessuna
pubblicità, nessun tracciamento. Riccy usa internet solo quando importi una ricetta da un link.

## Scaricare

- **GitHub**: l'APK firmato è nelle [Release](https://github.com/Divergers/riccy/releases/latest).
- **Obtainium**: [aggiungi Riccy](https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/Divergers/riccy) e ti avvisa quando esce una versione nuova. Obtainium richiede Android 8 o più recente: con Android 7 scarica l'APK da GitHub.

Android 7 o più recente. L'impronta SHA-256 del certificato di firma è
`c0b4fa108df7d8b7b0a88124802791c0a29809b8d60295e937815c375860d2fa`
(si controlla con `apksigner verify --print-certs riccy-0.1.2.apk`).

## Problemi e idee

Apri una [segnalazione](https://github.com/Divergers/riccy/issues): scrivi cosa hai fatto, cosa ti
aspettavi e cosa è successo, con il modello del telefono e la versione di Android.

## Sostieni Riccy

Riccy è gratis e lo resterà. Se ti è utile, puoi offrire un caffè su
[Liberapay](https://liberapay.com/Mk07/donate) o con [GitHub Sponsors](https://github.com/sponsors/Mirko007-80).

## Licenza

Riccy è software libero: puoi usarlo, studiarlo, modificarlo e distribuirlo secondo la
[GNU General Public License, versione 3 o successive](LICENSE) (GPL-3.0-or-later).
Chi distribuisce una versione modificata deve pubblicarne il codice con la stessa licenza.

**Nome e icona.** La licenza vale per il codice, non per il nome «Riccy» né per la sua icona (il cappello
da cuoco). Una copia modificata va distribuita con un altro nome e un'altra icona, così nessuno la scambia
per l'originale.

I caratteri Fraunces, Atkinson Hyperlegible e Literata hanno la licenza SIL Open Font; React e Capacitor
la licenza MIT.

## Per chi programma

Riccy è sviluppata con l'aiuto dell'intelligenza artificiale. Il codice è tutto qui: si può leggere, compilare e
controllare.
Le novità di ogni versione sono nel [registro delle modifiche](CHANGELOG.md).

<details>
<summary><b>Compilare</b></summary>

Servono Node 24.13.0 (con npm 11.6.2), JDK 21 e l'SDK di Android (piattaforma 36).

```sh
npm ci
npm test
npm run dev          # http://127.0.0.1:5175/
```

L'APK:

```sh
npm run build
npx cap sync android
cd android
./gradlew assembleRelease     # su Windows: gradlew.bat assembleRelease
```

Senza `android/keystore.properties` l'APK esce senza firma. La build è riproducibile: compilata due
volte, anche su sistemi diversi, dà lo stesso APK bit per bit.

Nel browser, con `npm run dev`, la cartella del backup si sceglie con Chrome o Edge e l'import
dal web passa da un piccolo proxy che esiste solo nel dev server (`vite.config.ts`). Nell'APK si usa il
client HTTP nativo di Capacitor.

</details>

<details>
<summary><b>Come è fatta</b></summary>

React 19, Vite e TypeScript dentro Capacitor 8. Il codice nativo è in
`android/app/src/main/java/app/divergers/riccy/` (cartella, salvataggio file, condivisione, file in arrivo).

- **Backup** (`src/domain/backupZip.ts`, `src/storage/folderCopy.ts`): lo zip esportato contiene `riccy.json`
  e le foto. La copia automatica scrive un json al giorno in `backup/` e le foto, una volta sola, in
  `photos/`. Non c'è sincronizzazione tra dispositivi.
- **Import dal web** (`src/domain/webImport.ts`): legge la ricetta Schema.org (JSON-LD) della pagina, senza
  eseguire niente; senza dati strutturati prende almeno titolo, foto e link. Il testo non viene accorciato
  né ripulito: si controlla nell'editor prima di salvare.
- **Condivisione** (`src/domain/sharePage.ts`): una pagina HTML con la ricetta e un link `intent://` che la
  apre in Riccy.
- **Traduzioni** (`src/i18n.ts`): la chiave è la frase italiana.
- **Icona**: `python scripts/make-icons.py` rifà icone Android, schermate d'avvio e favicon.

</details>
