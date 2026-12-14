# Release auf Google Play

Diese Anleitung führt von einem sauberen Stand bis zum Test-Release und gilt ab Version 1.2 (Stufe 2). Alles, was Konto, Identität oder Geheimnisse betrifft, macht der Eigentümer selbst. Schlüssel, Passwörter und `store/owner.json` gehören nie ins Repository.

## 1. Voraussetzungen

- Google-Play-Console-Konto (einmalig 25 US-Dollar, Identitätsprüfung). Bei neuen privaten Konten verlangt Google vor der Produktionsfreigabe einen geschlossenen Test mit mindestens 12 Testern über mindestens 14 Tage; das gilt es früh zu planen.
- Node 22, JDK 21 und Android SDK (Plattform 36, Build-Tools 36.0.0) für lokale Builds; CI braucht nur die Geheimnisse unten.
- Zielvorgaben Stand 02.11.2026: targetSdk 36 (ist gesetzt). Im Paket liegen nur zwei native Bibliotheken von CameraX (siehe `docs/ARCHITECTURE.md`); sie sind für 16-KB-Seiten gebaut, die Prüfung steht in Abschnitt 6. Die vier Plugins der Stufe 2 (Benachrichtigungen, Biometrie, Privacy-Screen, PDF) bringen nach bisherigem Stand keine `.so` mit; das ist bei jedem neuen APK erneut zu prüfen.
- Optionaler Cloud-Dienst: Er hat einen eigenen Ablauf (`docs/CLOUD.md`). Für den Store-Build entscheidet die Datei `store/owner.json`: Mit `cloudUrl` zeigt die App den Cloud-Bereich (Data-Safety-Variante B), ohne sie bleibt er unsichtbar (Variante A). Beides muss zur Angabe in der Play Console passen.

## 2. Upload-Schlüssel erzeugen (einmalig)

Wer welchen Schlüssel besitzt, warum es zwei gibt und was bei Verlust zu tun ist, steht in [`store/signing.md`](../store/signing.md). Kurzfassung des Erzeugens:

```
keytool -genkeypair -v -keystore baseline-upload.jks -alias baseline -keyalg RSA -keysize 2048 -validity 10000
```

Die Datei `baseline-upload.jks` und beide Passwörter sicher aufbewahren (Passwortmanager plus Offline-Kopie). Geht der Upload-Schlüssel verloren, lässt er sich über die Play Console zurücksetzen lassen (Support-Antrag), solange Play App Signing aktiv ist. Den Schlüssel nie committen (`.gitignore` blockiert `*.jks` und `*.keystore`, `build/check.mjs` bricht bei Fund ab).

Für GitHub Actions als Base64 ausgeben:

```
base64 -w0 baseline-upload.jks
```

## 3. GitHub-Geheimnisse setzen

Repository, Settings, Secrets and variables, Actions, New repository secret:

| Name | Inhalt |
|---|---|
| `BL_KEYSTORE_B64` | Ausgabe von `base64 -w0 baseline-upload.jks` |
| `BL_KEYSTORE_PASSWORD` | Keystore-Passwort |
| `BL_KEY_ALIAS` | `baseline` |
| `BL_KEY_PASSWORD` | Passwort des Schlüssels |
| `BL_OWNER_JSON` | Inhalt von `store/owner.json` (Name, Adresse, E-Mail für die Datenschutzerklärung und, falls die Cloud im Build enthalten sein soll, `cloudUrl`), Aufbau siehe `store/owner.example.json` |

Der versionCode wird aus der Versionsnummer in `package.json` berechnet (Haupt × 1.000.000 + Neben × 1.000 + Patch, 1.4.1 → 1004001) und steigt damit mit jeder neuen Nummer. `VERSION_CODE` in der Umgebung überschreibt ihn nur, wenn ausdrücklich gesetzt.

## 4. Version festlegen

`versionName` kommt aus `package.json` (`"version"`). Vor einem Release erhöhen (für Stufe 2: `1.2.0`; die Versionshinweise dazu stehen in `store/release-notes/1.2.md`), dann Tag setzen:

```
git tag v1.2.0
git push origin v1.2.0
```

Der Tag löst `.github/workflows/android-release.yml` aus (oder von Hand: Actions, Android Release, Run workflow). Das Ergebnis liegt als Artefakt am Lauf: signiertes `app-release.aab` für Google Play und `app-release.apk` zum Direktinstallieren. Der Workflow prüft die Signatur mit `apksigner verify`.

## 5. Lokaler Release-Build (ohne CI)

```
npm run build
npx cap sync android
export BL_KEYSTORE_PATH=/pfad/zu/baseline-upload.jks BL_KEYSTORE_PASSWORD=... BL_KEY_ALIAS=baseline BL_KEY_PASSWORD=...
cd android && ./gradlew bundleRelease assembleRelease
```

Ausgabe: `android/app/build/outputs/bundle/release/app-release.aab` und `android/app/build/outputs/apk/release/app-release.apk`. Ohne die vier Variablen entsteht ein unsigniertes Paket.

## 6. Prüfungen vor dem Hochladen

```
AAPT=$ANDROID_HOME/build-tools/36.0.0/aapt
$AAPT dump badging  android/app/build/outputs/apk/release/app-release.apk | grep -E "^package|sdkVersion|targetSdkVersion"
$AAPT dump permissions android/app/build/outputs/apk/release/app-release.apk
unzip -l android/app/build/outputs/apk/release/app-release.apk | grep '\.so$'     # nur libimage_processing_util_jni.so und libsurface_util_jni.so (je ABI)
$ANDROID_HOME/build-tools/36.0.0/zipalign -c -P 16 4 android/app/build/outputs/apk/release/app-release.apk && echo ok
```

Erwartet: Paket `app.baselinehealth`, minSdk 26, targetSdk 36. Berechtigungen:

| Gruppe | Einträge |
|---|---|
| App | `INTERNET`, `CAMERA`, `POST_NOTIFICATIONS`, `USE_BIOMETRIC` |
| Normalberechtigungen des Benachrichtigungs-Plugins | `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK` |
| Health Connect (nur Lesen) | fünfzehn `health.READ_*`: `STEPS`, `HEART_RATE`, `RESTING_HEART_RATE`, `HEART_RATE_VARIABILITY`, `SLEEP`, `OXYGEN_SATURATION`, `RESPIRATORY_RATE`, `WEIGHT`, `BODY_FAT`, `BLOOD_PRESSURE`, `TOTAL_CALORIES_BURNED`, `VO2_MAX`, `BLOOD_GLUCOSE`, `HEIGHT` und `HEALTH_DATA_HISTORY` |

Nicht vorhanden sein dürfen: jedes `WRITE_*`, `SCHEDULE_EXACT_ALARM`, `USE_EXACT_ALARM`, `READ_HEALTH_DATA_IN_BACKGROUND`, `com.android.vending.BILLING` (bis zur Aktivierung von Play Billing, Abschnitt 10). Eine unerwartete Berechtigung eines Plugins fällt hier auf und muss entweder im Manifest per `tools:node="remove"` entfernt oder in Datenschutzerklärung und Play-Deklaration aufgenommen werden. Als `.so` nur die zwei genannten CameraX-Dateien; `zipalign` meldet `ok`. Zusätzlich `unzip -l <aab oder apk> | grep -c 'i18n/.*\.json'` (elf Treffer: zehn Sprachdateien und `status.json`) und `node store/check-listings.mjs` (alle zehn Store-Einträge innerhalb der Zeichenlimits).

## 7. Play Console

1. App anlegen: Name "Baseline", Standardsprache Deutsch, App (nicht Spiel), kostenlos.
2. Play App Signing aktivieren (Standard bei neuen Apps); die AAB mit dem Upload-Schlüssel hochladen.
3. Zuerst "Interner Test" oder "Geschlossener Test": AAB hochladen, Tester per E-Mail-Liste eintragen, Link verteilen. Bei neuem privatem Konto den geschlossenen Test mit 12 Testern über 14 Tage laufen lassen, danach Produktionszugriff beantragen.
4. Store-Eintrag: Texte und Grafiken aus `store/`. Haupteintrag Deutsch aus `store/listing-de.md`; unter "Store-Einträge übersetzen" die übrigen neun Sprachen aus `store/listing-<sprache>.md` (en, es, fr, it, pt-BR, nl, pl, ru, tr) einfügen. Die acht übersetzten Einträge sind maschinell übersetzt (Statuszeile in der Datei) und vor der Veröffentlichung von Muttersprachlern gegenzulesen; `node store/check-listings.mjs` prüft Titel (30), Kurzbeschreibung (80) und vollständige Beschreibung (4.000 Zeichen). Screenshots 1080 × 1920 (Play lehnt ein Seitenverhältnis über 2:1 ab, also nicht 1080 × 2340), Icon 512 px aus `resources/icon-only.svg`, Feature-Grafik (`store/feature-graphic.png`, englisch `feature-graphic-en.png`). Versionshinweise je Sprache höchstens 500 Zeichen aus `store/release-notes/1.2.md`.
5. App-Inhalte ausfüllen: Datenschutzerklärung (öffentliche URL: mit Baseline Cloud die Seite `https://<Host des Servers>/privacy`, sonst eine gehostete Kopie von `privacypolicy.html`, z. B. über GitHub Pages), Anzeigen (keine), Zielgruppe und Inhalte, Content Rating, Datensicherheit (Texte in `store/data-safety.md`, Variante A ohne oder B mit Cloud, bei Konto die Lösch-URL `https://<Host des Servers>/account/delete`), Gesundheits-Apps-Erklärung und Health-Connect-Deklaration (Texte in `store/health-connect-declaration.md`, je Datentyp eine Begründung).
6. Health Connect: In der Deklaration die vierzehn gelesenen Typen plus Verlauf angeben, alle ohne Schreiben. Neu in Version 1.2 sind VO2 max, Blood glucose und Height; für Blood glucose gilt der vorgegebene Wortlaut "Anzeige der eigenen CGM-Daten als Tageskurve und Kennzahlen, keine Dosierungs- oder Therapiehinweise" (englisch in der Datei). Der Hinweis auf die Weitergabe an einen KI-Dienst (eigener Schlüssel des Nutzers, nur nach ausdrücklicher Einwilligung) und an den Cloud-Server (nur bei eingeschaltetem Sync) muss in Datenschutzerklärung, Data-Safety-Angaben und Deklaration übereinstimmen. Für Blood glucose gibt es einen Rückfall: Wird der Typ beanstandet, entfällt nur dieser Typ (Eintrag in `TYPES` in `70-health.js` und Berechtigung `READ_BLOOD_GLUCOSE`).
   Weitere Angaben zu Berechtigungen: `POST_NOTIFICATIONS` nur für lokale Erinnerungen (Abfrage erst beim ersten Einschalten, kein Push-Dienst), `USE_BIOMETRIC` nur für die optionale App-Sperre (die App erhält keine biometrischen Daten). Beides steht in Abschnitt 14 der Datenschutzerklärung.
7. Release prüfen und einführen. Die erste Prüfung durch Google dauert oft mehrere Tage.

## 8. Nach der Freigabe

- Jeder weitere Release braucht eine höhere `version` in `package.json` (`npm run version:patch` oder `version:minor`); der `versionCode` steigt damit automatisch.
- Der Upload-Schlüssel bleibt derselbe. Die Signatur der App gegenüber den Nutzern übernimmt Play App Signing.
- Daten der Nutzer bleiben bei Updates erhalten (IndexedDB der WebView, je Profil eine eigene Datenbank). Bei Deinstallation sind sie weg; deshalb weist die App auf Export und Auto-Backup hin. Verschlüsselte Exporte (`.enc.json`) lassen sich nur mit dem Passwort öffnen; es gibt keinen Zurücksetzen-Weg.
- Bei jedem Release prüfen, ob sich Datenflüsse geändert haben: dann Datenschutzerklärung, Data Safety und Health-Connect-Deklaration gemeinsam anpassen (siehe `docs/CLOUD.md`, Abschnitt "Datenschutz im Betrieb").

## 9. Debug-Build zum Ausprobieren

```
npm run android:debug
```

Ergebnis: `android/app/build/outputs/apk/debug/app-debug.apk`. Auf dem Telefon "Installation aus unbekannten Quellen" für den Dateimanager erlauben und die APK öffnen, oder per `adb install -r app-debug.apk`.

## 10. Play Billing aktivieren (vorbereitet, noch nicht aktiv)

Version 1.2 enthält nur die vorbereitete Schicht `BL.billing` (`src/core/81-billing.js`): Produkt-ID-Konstanten `app.baselinehealth.premium.monat` und `app.baselinehealth.premium.jahr` und eine Anbindung an `window.Cap.NativePurchases`, falls das Plugin vorhanden ist. Das Plugin ist nicht installiert, das APK enthält keine `BILLING`-Berechtigung, und alle Funktionen sind kostenlos (`tier:"free"` in `src/core/80-premium.js`). Zum Einschalten:

1. **Play Console vorbereiten.** Zahlungsprofil und Steuerangaben anlegen (Einstellungen, Zahlungsprofil). Unter "Monetarisieren, Produkte, Abos" zwei Abos mit den Produkt-IDs oben und je einem Basisplan (Monat, Jahr) und Preisen anlegen und aktivieren. Lizenztester (Einstellungen, Lizenztests) eintragen.
2. **Plugin installieren.** `npm install @capgo/native-purchases@8.9.6` (Version am 02.11.2026 geprüft, Play Billing 7.x, MPL-2.0; vorher `npm view` und die Release-Hinweise lesen). In `native/plugins.js` importieren und als `NativePurchases` in `window.Cap` aufnehmen; `BL.billing.available()` wird damit wahr. Danach `npm run licenses` ausführen, damit `licenses.html` den MPL-Hinweis enthält.
3. **Manifest prüfen.** Das Plugin bringt `com.android.vending.BILLING` mit. Mit `aapt dump permissions` bestätigen, dass genau diese eine Berechtigung hinzukam, und die Erwartungsliste in Abschnitt 6 anpassen. Native Bibliotheken erneut prüfen (`unzip -l ... | grep '\.so$'`, `zipalign`).
4. **Kaufstatus.** `BL.billing.buy(id)` und `restore()` schreiben bei Erfolg `BL.premium.setEntitlements({pro:true, bis, quelle:"play"})`; der Status liegt nur lokal in `config/entitlements` und wird nie exportiert oder importiert. Eine Prüfung der Käufe auf einem eigenen Server gibt es nicht; wer sie ergänzt, muss Datenschutzerklärung und Data Safety anpassen.
5. **Funktionen einordnen.** In `src/core/80-premium.js` die Stufe (`tier`) der kostenpflichtigen Funktionen auf `premium` setzen. Danach stimmen zwei Aussagen nicht mehr und sind zu ändern: der Satz "Alle Funktionen sind in dieser Version kostenlos" in allen zehn Store-Einträgen und die Angabe "kostenlos" in der Datenschutzerklärung, falls sie dort steht.
6. **Store-Angaben.** In der Play Console "Enthält In-App-Käufe" setzen; in der Datenschutzerklärung einen Absatz ergänzen (Zahlung wickelt Google Play ab, die App speichert nur den lokalen Kaufstatus); in der Data-Safety-Erklärung prüfen, ob Käufe als Datenart anzugeben sind; Preise und Abo-Bedingungen im Store-Eintrag nennen.
7. **Testen.** Im internen Test mit einem Lizenztester kaufen, die App neu starten, auf einem zweiten Gerät "Käufe wiederherstellen" ausführen, ein Abo kündigen und ablaufen lassen (`bis` und `abgelaufen` in `BL.premium.state()`), und sicherstellen, dass ein Import den Kaufstatus nicht verändert. Die Schicht ist bisher nur mit einer Attrappe (`Cap.NativePurchases` als Mock) getestet, nie gegen Google Play.

## 11. Progress Cam (Cloudflare Pages)

`cam/` enthält eine eigene statische Seite (Kamera mit Countdown und Posen-Ansage). Sie ist nicht Teil von App, APK oder Artifact. Sie lädt nichts von außen und schickt nichts weg: die Fotos bleiben im Browser-Speicher des Handys (IndexedDB `progresscam`). Die Dateien: `cam/index.html`, `cam/_headers` (Content-Security-Policy mit `connect-src 'none'`, Kamera nur für die Seite selbst), `cam/robots.txt`. Der Dateiname `JJJJ-MM-TT_HHMM_<pose>[_n].jpg` passt zur Zuordnung im Foto-Tab.

Der Deploy gehört nicht zur Umsetzung. Er läuft später über dem Rechner des Betreibers (Geräte-Brücke), Claude führt die Befehle aus.

1. **Voraussetzung.** `wrangler` ist angemeldet: `npx wrangler whoami`.
2. **Projekt anlegen (einmalig).** `npx wrangler pages project create progress-cam --production-branch main`. Der Name ist frei. Die Adresse wird `https://progress-cam.pages.dev`, bei vergebenem Namen mit Zufallssuffix.
3. **Hochladen (je Stand).** Aus dem Repo-Wurzelverzeichnis: `npx wrangler pages deploy cam --project-name progress-cam --commit-dirty=true`. Das lädt nur den Ordner `cam/` (`index.html`, `_headers`, `robots.txt`).
4. **Am Handy prüfen.** Adresse in Chrome öffnen, "Kamera testen", Kamerazugriff erlauben, einen Durchlauf machen, "Teilen / Speichern", die Fotos in Baseline unter Fotos hochladen (Datum und Pose werden aus dem Dateinamen erkannt). Ansage und Teilen sind nur am Gerät prüfbar.
5. **Link in der App.** Die Adresse in `store/owner.json` als `camUrl` eintragen (nur `https`, Vorlage: `store/owner.example.json`). Der nächste App-Build zeigt im Foto-Tab die Zeile "Aufnahme-Seite". Ohne Eintrag bleibt sie unsichtbar. Die Adresse steht nie in versionierten Dateien.
6. **Entfernen.** `npx wrangler pages project delete progress-cam`.

Alternative, falls Pages im Konto nicht angeboten wird: Workers Static Assets mit `cam/wrangler.toml` (`name = "progress-cam"`, `[assets] directory = "./"`, `compatibility_date`) und `npx wrangler deploy -c cam/wrangler.toml`. Die Adresse enthält dann den Kontonamen (`workers.dev`) und darf nicht in versionierte Dateien. Bei Workers gilt `_headers` ebenfalls (Static Assets).

Tests: `npx playwright test -c playwright.cam.config.mjs --workers=1` (Fake-Kamera; der Skriptname `npm run test:cam` kommt im Abschlusspaket in `package.json`).
