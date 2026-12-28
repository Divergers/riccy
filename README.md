<h1><img src="fastlane/metadata/android/en-US/images/icon.png" width="48" height="48" align="absmiddle" alt=""> Riccy</h1>

**Your recipes, on your phone.** A personal recipe book for Android: simple, easy to read,
no account and no ads.

[Italiano](README.it.md) · [Website](https://divergers.github.io/riccy/en.html)

<p>
  <a href="https://github.com/Divergers/riccy/releases/latest"><img src=".github/buttons/en/download.svg" height="38" alt="Download the APK"></a>&nbsp;<a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/Divergers/riccy"><img src=".github/buttons/obtainium.png" height="38" alt="Get it on Obtainium"></a>
  <a href="https://liberapay.com/Mk07/donate"><img src="https://liberapay.com/assets/widgets/donate.svg" width="105" alt="Donate with Liberapay"></a>&nbsp;<a href="https://github.com/sponsors/Mirko007-80"><img src=".github/buttons/en/sponsors.svg" height="38" alt="Sponsor on GitHub"></a>
</p>

<pre><a href="fastlane/metadata/android/en-US/images/phoneScreenshots/1.png"><img src="fastlane/metadata/android/en-US/images/phoneScreenshots/1.png" width="200" alt="The recipe list"></a> <a href="fastlane/metadata/android/en-US/images/phoneScreenshots/2.png"><img src="fastlane/metadata/android/en-US/images/phoneScreenshots/2.png" width="200" alt="An open recipe"></a> <a href="fastlane/metadata/android/en-US/images/phoneScreenshots/3.png"><img src="fastlane/metadata/android/en-US/images/phoneScreenshots/3.png" width="200" alt="The shopping list"></a> <a href="fastlane/metadata/android/en-US/images/phoneScreenshots/4.png"><img src="fastlane/metadata/android/en-US/images/phoneScreenshots/4.png" width="200" alt="The recipe list, half in the light theme and half in the dark one"></a> <a href="fastlane/metadata/android/en-US/images/phoneScreenshots/5.png"><img src="fastlane/metadata/android/en-US/images/phoneScreenshots/5.png" width="200" alt="An open recipe, half in the light theme and half in the dark one"></a></pre>

## What it does

- **Import from a link**: paste the address of a recipe website and Riccy reads the title, ingredients,
  steps and photo. You check everything before saving.
- **Write your own recipes** with photos, coloured categories, times and servings; mark favourites with a heart.
- **Shopping list**: with one tap a recipe's ingredients go to the shopping list, grouped by recipe.
- **While you cook**: tap an ingredient or a step to tick it off, and keep the screen on.
- **Your backup**: export recipes and photos to a single zip file and import it on another phone. If you
  choose a folder, Riccy also saves a copy there after your changes (the last three days), and every seven
  days it can remind you to export.
- **Share on WhatsApp**: the recipe goes out as a web page. People without Riccy read it in the browser,
  people with Riccy save it with one tap.
- **You can go back**: a bin that keeps recipes for 30 days, and previous versions of every recipe.
- **Easy to read for everyone**: five text sizes, the Atkinson Hyperlegible font, and Light, Dark, Teal,
  Dark teal and High contrast themes. In Italian and English.

## Privacy

No account and no server: your recipes stay on your phone. Backups go only where you save them: the file
you export and, if you want, a folder you choose. They are not encrypted. No analytics, no ads, no
tracking. Riccy uses the internet only when you import a recipe from a link.

## Download

- **GitHub**: the signed APK is in the [Releases](https://github.com/Divergers/riccy/releases/latest).
- **Obtainium**: [add Riccy](https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/Divergers/riccy) and it tells you when a new version is out. Obtainium needs Android 8 or newer: on Android 7, download the APK from GitHub.

Android 7 or newer. The SHA-256 fingerprint of the signing certificate is
`c0b4fa108df7d8b7b0a88124802791c0a29809b8d60295e937815c375860d2fa`
(check it with `apksigner verify --print-certs riccy-0.1.2.apk`).

## Problems and ideas

Open an [issue](https://github.com/Divergers/riccy/issues): say what you did, what you expected and what
happened, with your phone model and Android version. Italian or English, both are fine.

## Support Riccy

Riccy is free and will stay free. If you find it useful, you can buy its maker a coffee on
[Liberapay](https://liberapay.com/Mk07/donate) or through [GitHub Sponsors](https://github.com/sponsors/Mirko007-80).

## Licence

Riccy is free software: you can use, study, change and share it under the
[GNU General Public License, version 3 or later](LICENSE) (GPL-3.0-or-later).
Anyone who distributes a modified version must publish its source code under the same licence.

**Name and icon.** The licence covers the code, not the name "Riccy" or its icon (the chef's hat).
A modified copy must be distributed with a different name and icon, so nobody mistakes it for the original.

The Fraunces, Atkinson Hyperlegible and Literata fonts are under the SIL Open Font License; React and
Capacitor under the MIT License.

## For developers

Riccy is built with the help of AI. Its code is all here: you can read it, build it and check it.
What changed in each version is in the [changelog](CHANGELOG.md) (in Italian).

<details>
<summary><b>Building</b></summary>

You need Node 24.13.0 (with npm 11.6.2), JDK 21 and the Android SDK (platform 36).

```sh
npm ci
npm test
npm run dev          # http://127.0.0.1:5175/
```

The APK:

```sh
npm run build
npx cap sync android
cd android
./gradlew assembleRelease     # on Windows: gradlew.bat assembleRelease
```

Without `android/keystore.properties` the APK is unsigned. The build is reproducible: built twice, even
on different systems, it gives the same APK bit for bit.

In the browser, with `npm run dev`, the backup folder can be chosen in Chrome or Edge, and web import goes
through a small proxy that exists only in the dev server (`vite.config.ts`). The APK uses Capacitor's
native HTTP client.

</details>

<details>
<summary><b>How it works</b></summary>

React 19, Vite and TypeScript inside Capacitor 8. The native code is in
`android/app/src/main/java/app/divergers/riccy/` (folder access, saving files, sharing, incoming files).

- **Backup** (`src/domain/backupZip.ts`, `src/storage/folderCopy.ts`): the exported zip holds `riccy.json`
  and the photos. The automatic copy writes one json per day in `backup/` and the photos, once, in `photos/`.
  There is no sync between devices.
- **Web import** (`src/domain/webImport.ts`): reads the page's Schema.org recipe (JSON-LD) without running
  anything; without structured data it takes at least the title, photo and link. The text is never
  shortened or cleaned up: you check it in the editor before saving.
- **Sharing** (`src/domain/sharePage.ts`): an HTML page with the recipe and an `intent://` link that opens
  it in Riccy.
- **Translations** (`src/i18n.ts`): the key is the Italian sentence.
- **Icon**: `python scripts/make-icons.py` rebuilds the Android icons, splash screens and favicon.

</details>
