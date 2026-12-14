# Baseline

**A local-first health and training app with an AI coach.** Training log with automatic progression, sleep and recovery, blood markers, nutrition, supplements and protocols. All data stays on the device unless you opt in to the optional self-hosted cloud. Android first (Capacitor), also runs as a single web page.

- Local-first: IndexedDB on the device, export/import as JSON, no tracking, no ads.
- Training log: plans with rotations, supersets, circuits, myo-reps, drop sets, partials; weight targets learned from your own history and per-gym machine stacks.
- Health Connect (read-only): sleep, heart rate, HRV, steps, weight, blood pressure, SpO2.
- AI coach: bring your own Anthropic or OpenAI key, or use the optional self-hosted Cloudflare Worker; strict guardrails (no diagnoses, no dosing advice).
- 10 languages (German is the source language; code comments and docs are mostly German).
- Not a medical device. See `docs/ARCHITECTURE.md` for the guardrails.

Quick start: `npm install && npm run dev` (Node 22), then open http://localhost:8080. Tests: `npx playwright test --workers=1`. License: MIT.

---

## Deutsch

Lokale Gesundheits-App für Training, Schlaf und Erholung, Blutwerte, Longevity (VO2max, Griffkraft, Körperzusammensetzung, Glukose-Tageskurve), Ernährung, Supplements, Einnahmen und Injektionen, Befinden und Selbstversuche, mit dem KI-Coach als eigener Claude-Sitzung (Standardweg ohne Schlüssel in der App; ein eigener API-Schlüssel oder Endpunkt bleibt nur unter „Erweitert“) und einem Arzt-Report aus den selbst erfassten Daten. Seit Version 1.3 führt eine Einrichtung beim ersten Start durch Health Connect, Profil, Training und Ernährung (jede Frage mit „Keine Angabe“), ein Ernährungsprofil mit Allergien und Zielwerten (nur lokal) steuert Warnungen und den Nährstoff-Check, eine eingebaute Basis-Lebensmitteldatenbank (BLS 4.0, 295 Lebensmittel) erlaubt schnelles Erfassen ohne Netz, und der Einkaufs-Import liest REWE-eBons, Rechnungen und Lidl-Bons als PDF lokal ein oder lässt sie die eigene Claude-Sitzung als Vorschlag anlegen. Seit Version 1.4 fügt die App mehrteilige Nächte und die Quellen Fitbit und Withings zusammen, zeigt Tiefschlaf in sieben wählbaren Kennzahlen mit Quellen, ordnet Bon-Artikel Lebensmitteln zu (die Wahl wird gemerkt) und kann ein Produkt auf Tippen und nach Einwilligung per Barcodenummer bei Open Food Facts nachschlagen (nur die Nummer verlässt das Gerät, nur in der installierten App). Seit Version 1.6 lassen sich einzelne Körpermaß-Messungen löschen und Ernährungstage verschieben, die App fragt bei unvollständigen Tagen nach, Heute zeigt die Schlafdauer wahlweise vom Gerät oder aus dem Puls, die Übergabe an Claude trägt keine Daten im Link, und eine eigene Aufnahme-Seite (`cam/`, Progress Cam) liegt bereit. Seit Version 1.7 findet die Suche (Lupe in der App-Bar oder Taste `/`) Bereiche, Reiter, Einstellungen und Aktionen, das Dock lässt sich in Einstellungen → Darstellung mit bis zu drei Bereichen belegen, „Mehr“ und die Einstellungen sind in Gruppen gegliedert, und Heute zeigt die Einnahme als Chips je Paket („Supps & Meds heute“). Seit Version 1.8 gibt es den Bereich „Haut & Pflege“ mit Produkten (Foto, Körperstelle, Inhaltsstoffliste auch per Foto-Erkennung), Routinen in vier Rhythmen und der Karte „Haut & Pflege heute“; die App bewertet Inhaltsstoffe nicht. Seit Version 1.9 hat Körper vier Reiter (Erholung mit Pulszonen-Karte, Schlaf, Maße, Daten), Blutwerte drei (Werte, Altersuhren, Report), „Mehr“ und die Einstellungen sind aufgeräumt, und die Karten auf Heute lassen sich einklappen (der Zustand bleibt auf dem Gerät erhalten). Standardmäßig bleiben alle Daten auf dem Gerät (IndexedDB): kein Konto, keine Werbung, kein Tracking. Technik: Capacitor 8, Android zuerst, iOS vorbereitet (ungetestet). Zehn Sprachen (de, en, es, fr, it, pt-BR, nl, pl, ru, tr; außer Deutsch und Englisch maschinell übersetzt).

Baseline ist ein Wellness- und Informationsprodukt, kein Medizinprodukt: Die App stellt keine Diagnosen und gibt keine Therapie- oder Dosierungsempfehlungen (Regelkasten in `docs/ARCHITECTURE.md`).

**Keine echten Daten committen.** Exporte (`baseline-export*.json`, `*.export.json`), Schlüssel (`*.jks`, `*.keystore`), `store/owner.json`, `.dev.vars` und API-Schlüssel gehören nie ins Repo; `.gitignore` und `node build/check.mjs` fangen das ab. Tests laufen mit synthetischen Fixtures; echte Daten nur zur Laufzeit über die Umgebungsvariable `BL_REAL_EXPORT`.

## Dokumentation

| Datei | Inhalt |
|---|---|
| `docs/ARCHITECTURE.md` | Schichten, Datenspeicher, neue Kerndateien und Collections der Stufe 2, Erweiterungspunkte, Sprachen, Profile, Coach-Journal, Sperre, Android, MDR-Regelkasten |
| `docs/CLOUD.md` | Baseline Cloud: Aufbau, Sync-Modell, Einrichtung, Betrieb, Datenschutz im Betrieb |
| `docs/RELEASE.md` | Signierung, Version, Play-Console-Schritte, Prüfungen vor dem Hochladen, Play Billing aktivieren |
| `docs/TESTPLAN.md` | Prüfplan (Grundfunktionen, Stufe 2, Cloud) und Liste der nur am Gerät prüfbaren Punkte |
| `docs/ARTIFACT.md` | Artifact-Ziel (claude.ai): Aufbau, Veröffentlichen, Zurückrollen |
| `server/README.md` | Cloud-Server: Schnittstellen, Tests, Deploy, Fehlersuche |
| `store/` | Play-Store-Paket: Einträge in zehn Sprachen, Datenschutzerklärung, Data Safety, Health-Connect-Deklaration, Versionshinweise, Texte der Cloud |

## Setup

```
npm install
npx playwright install chromium      # einmalig, für die Tests
```

Voraussetzungen: Node 22 (`.nvmrc`), für Android JDK 21 und Android SDK (`ANDROID_HOME`, Platform 36, Build-Tools 36). Playwright auf kleinen Maschinen (zwei Kerne) immer mit `--workers=1` starten.

## Aufbau

```
src/shell/    Hülle: index.html, shell.css, theme.css (Tokens), components.css (in jeden Shadow-Root), boot.js
src/core/     Kernschicht, NN-*.js in Dateinamen-Reihenfolge, alles in EINEM IIFE (gemeinsamer Scope)
src/data/     Daten-/Rechenskripte (bw-catalog, clocks, dontdie, exvis, foods-base, guardrails-config, vo2max, units-marker), je ein eigenes <script>
src/modules/  ov zl pz hc tl er sp bw rm co fo st im pr ci rp (+ ex lg bc cl ob nq) – je template.html, style.css, script.js (Shadow-DOM-Modul)
src/i18n/     Sprachdateien (10 Sprachen), status.json, glossar.md, parts/ (Blöcke je Namensraum)
src/native/   plugins.js -> window.Cap (Capacitor-Plugins, esbuild-Bündel www/native.js)
server/       Baseline Cloud: Cloudflare Worker (eigenes Paket, eigene Tests)
store/        Play-Store-Paket (Texte, Datenschutz, Deklarationen) und Prüfskript für die Einträge
build/        split, build, bundle-native, check, check-ids, i18n-extract, i18n-merge, i18n-report, licenses
www/          Build-Ausgabe (ignoriert)
```

## Build

```
npm run build          # check + native.js bündeln + www/index.html bauen (Schriften, Sprachdateien, Datenschutzseite, Assets inklusive)
npm run dev            # build + http-server auf :8080
npm test               # build + Playwright (Chromium headless)
npm run check:ids      # IDs aus script.js gegen template.html
npm run check:strict   # check.mjs mit Erzwingung (Ziel: 0 Treffer)
node store/check-listings.mjs   # Zeichenlimits und Pflichtangaben der zehn Store-Einträge
node build/i18n-report.mjs      # Übersetzungsabdeckung je Sprache und Modul -> test-results/i18n-report.md
```

Ausgabeordner pro Lauf/Agent: `BL_WWW=www-x npm run build` (und `BL_PORT` für Tests). Es wird nie `www/` gelöscht, Dateien werden atomar ersetzt.

### Artifact-Ziel

`npm run build:artifact` (`BL_TARGET=artifact`) baut aus denselben Quellen eine einzelne Seite für ein Claude-Artifact (`www-artifact/artifact.html`, Schriften inline) und mischt dafür `src/artifact/**` in die Kernschicht: Datenspeicher über die `db`-Capability, KI über `sample` (Konto des Betrachters), Gesundheitsdaten über den Google-Health-Connector, Speichern über `downloads`. Profile, App-Sperre, Benachrichtigungen und die Cloud gibt es dort nicht; nur Deutsch und Englisch sind eingebettet. `npm run test:artifact` prüft das gegen ein simuliertes `window.claude`. Aufbau, Veröffentlichen, Zurückrollen und die Pflegeregel für neue Collections: `docs/ARTIFACT.md`.

`check.mjs`: harte Treffer (echte Exportdaten, Schlüssel, `sk-ant-…`) brechen immer ab; weitere Treffer (Artifact-Reste wie `window.claude`, `fonts.googleapis`, Eigentümerdaten) bricht er ab, sobald `build/check.config.json` auf `"strict": true` steht.

`store/owner.json` (gitignored, Vorlage `store/owner.example.json`) liefert Name, Adresse und E-Mail für die Datenschutzerklärung (`{{OWNER_NAME}}` usw.) und die Adresse des Cloud-Servers (`cloudUrl`); fehlt die Datei, bleiben sichtbare Marker stehen und der Build warnt, und ohne `cloudUrl` bleibt die Cloud in der App unsichtbar.

### Legacy-Abnahme

`npm run build:legacy` (schreibt nach `$BL_WWW/index.html`, danach wieder `npm run build`) setzt die ursprüngliche Artifact-Datei aus dem Skelett `build/legacy.json` und dem Stand des Git-Tags `split-v0` wieder zusammen (die Quellen ändern sich ab Phase 1 absichtlich) und vergleicht sie mit `/home/claude/src-material/baseline/index.html`:

```
node build/build.mjs --legacy --out /tmp/legacy.html
diff <(tr -d '[:space:]' < /home/claude/src-material/baseline/index.html) <(tr -d '[:space:]' < /tmp/legacy.html) && echo LEER
```

## Baseline Cloud (optional)

Die Cloud lädt auf Wunsch Zusammenfassungen der Coach-Werkzeug-Ausgaben in dein eigenes Konto, damit dein Claude- oder ChatGPT-Konto sie lesen und Vorschläge machen kann; ohne Einwilligung in der App geht nichts vom Gerät. Einrichtung in drei Zeilen (Details in `docs/CLOUD.md`):

```
cd server && npm ci && npm run setup     # Cloudflare-Konto, Google-Client, Deploy (vorher: npm run setup:dry)
# die ausgegebene Adresse als "cloudUrl" in store/owner.json eintragen
npm run build                            # App neu bauen, Cloud in der App einschalten, anmelden, synchronisieren
```

Optional (Standard aus) kann der Server den KI-Coach über das Anthropic-Guthaben des Betreibers bereitstellen („Baseline-Guthaben“, unter KI > Erweitert, nur mit angemeldeter Cloud; Einrichtung in `docs/CLOUD.md`, Abschnitt „Coach-Guthaben“).

Entwicklung und Tests des Servers: `npm run cloud:dev`, `npm run cloud:test`, `npm run cloud:typecheck`.

## Android und iOS

`android/` und `ios/` sind erzeugte Projekte, die mit eingecheckt werden (Web-Dateien, Plugin-Listen und `capacitor.config.json` darin sind ignoriert und entstehen bei `cap sync`).

```
npm run android:debug               # build + cap sync + ./gradlew assembleDebug -> android/app/build/outputs/apk/debug/app-debug.apk
npm run android:release             # signiert nur, wenn BL_KEYSTORE_PATH, BL_KEYSTORE_PASSWORD, BL_KEY_ALIAS, BL_KEY_PASSWORD gesetzt sind
npx capacitor-assets generate --assetPath resources --android --ios   # Icons und Splash neu erzeugen (Quellen: resources/*.svg)
```

Android: minSdk 26, targetSdk 36, Berechtigungen `INTERNET`, `CAMERA`, `POST_NOTIFICATIONS` und `USE_BIOMETRIC` plus genau fünfzehn Health-Connect-Leserechte (vierzehn Datentypen und Verlauf, nur Lesen), keine exakten Alarme, kein Play Billing; als native Bibliotheken nur die zwei CameraX-Dateien (16-KB-ausgerichtet). Einzelheiten: `docs/ARCHITECTURE.md`.

iOS: `npx cap add ios` wurde ohne CocoaPods ausgeführt (Swift Package Manager, `ios/App/CapApp-SPM`). Es lässt sich auf Linux nur erzeugen, nicht bauen (Mac mit Xcode 26 nötig); `Info.plist` und `App.entitlements` (HealthKit) sind vorbereitet, ein Lauf auf dem Gerät ist ungetestet.

Release-Signierung, Play-Console-Schritte und CI: `docs/RELEASE.md`.

## Tests

```
npx playwright test --workers=1                                  # alle Tests gegen den Web-Build ($BL_WWW)
npx playwright test test/e2e/store.spec.mjs test/e2e/backup.spec.mjs --workers=1
npm run fixtures                                                 # synthetische Beispieldaten neu erzeugen (test/fixtures/export-sample.json)
npm run cloud:test                                               # Server-Tests (Unit und Integration)
BL_REAL_EXPORT=/pfad/zum/baseline-export.json npx playwright test test/e2e/backup.spec.mjs   # echter Export, Ausgabe nur Zählungen
```

Der Prüfplan mit allen Abnahmekriterien steht in `docs/TESTPLAN.md`; Punkte, die sich nur auf einem Gerät oder mit dem echten Server prüfen lassen (Biometrie, Benachrichtigungen, PDF, Health-Connect-Geräte, Claude- und ChatGPT-Verbindung), sind dort gesondert aufgeführt.

## Lizenz und Drittanbieter

Der eigene Code steht unter der MIT-Lizenz (`LICENSE`). Die Lizenzen der ausgelieferten Pakete listet `www/licenses.html` auf (erzeugt von `build/licenses.mjs`, Aufruf `npm run licenses`): darunter pdf.js (Apache-2.0), die Schriften Inter, JetBrains Mono, Instrument Serif, Bricolage Grotesque und Instrument Sans unter OFL-1.1, die eingebauten Nährwerte des Bundeslebensmittelschlüssels 4.0 (Max Rubner-Institut, CC BY 4.0, Block „Daten“), die einzeln auf Abruf gelesenen Produktdaten von Open Food Facts (ODbL 1.0, ebenfalls im Block „Daten“, kein Auszug eingebaut) und das Health-Plugin `@capgo/capacitor-health` MPL-2.0 (geänderte Dateien müssten unter MPL-2.0 weitergegeben werden, siehe `docs/ARCHITECTURE.md`). Aniva erscheint nur als gekennzeichneter Empfehlungslink; der Entwickler kann bei einem Kauf eine Provision erhalten.
