# Architektur

Baseline ist eine lokale Gesundheits-App (Training, Schlaf und Erholung, Blutwerte, Ernährung, Supplements, Ziele, Coach, seit Version 1.2 außerdem Longevity, Befinden, Einnahme- und Injektions-Log, Erinnerungen, Arzt-Report, App-Sperre, mehrere Profile, zehn Sprachen). Alle Daten liegen standardmäßig auf dem Gerät. Eine Webanwendung wird mit Capacitor 8 als Android-App verpackt (iOS ist vorbereitet, aber nie gebaut). Optional gibt es einen eigenen Cloud-Dienst (`server/`, Beschreibung in `docs/CLOUD.md`), den die App nur nach ausdrücklicher Einwilligung nutzt.

Gliederung dieses Dokuments: Schichten, Datenspeicher, Backup, Dateien, Native Schicht, Android, iOS, Stufe 2 (neue Kerndateien, Sammlungen, Erweiterungspunkte, Sprachen, Profile, Coach-Journal, Sperre und Verschlüsselung, Erinnerungen, Report), Baseline Cloud (Kurzfassung), MDR-Regelkasten, Tests, Health-Plugin.

## Schichten

```
shell/            Hülle (index.html, theme.css, shell.css, components.css, boot.js)
core/ NN-*.js     Kernschicht, alle Dateien in EINEM IIFE (gemeinsamer Scope), Reihenfolge nach Dateiname
data/             Daten- und Rechenskripte, je ein eigenes <script>
modules/<xx>/     template.html, style.css, script.js: je Modul ein Shadow-DOM-Bereich
native/plugins.js Capacitor-Plugins -> window.Cap (esbuild -> www/native.js)
i18n/             Sprachdateien (de, en, es, fr, it, pt-BR, nl, pl, ru, tr), status.json, glossar.md, parts/ (Blöcke je Namensraum)
server/           Cloudflare Worker "baseline-cloud" (eigenes Paket mit eigenem package.json; nicht Teil des App-Builds)
```

Der Build (`build/build.mjs`) setzt daraus eine einzige `www/index.html` zusammen: Hülle, ein `<template>` je Modul (Komponenten-CSS + Modul-CSS + HTML), `native.js`, die Kernschicht als ein Skript, die Datenskripte, je Modul `window.__panes.<xx> = function(document, claude){ … }` und zuletzt `shell/boot.js`. Ein Modul startet erst, wenn sein Bereich zum ersten Mal geöffnet wird (`60-nav.js`). Der erste Parameter `document` ist ein Ersatz, der Abfragen im Shadow-Root des Moduls ausführt.

Wichtige Kernbausteine: `BL.store` (Datenspeicher), `BL.config` (Oberfläche, Profil), `BL.ai` (KI-Anbieter), `BL.tools` (Werkzeuge des Coachs), `BL.health` (Gesundheitsdaten), `BL.snapshot` (Zusammenfassung für die Übersicht), `BL.handoff` (Übergabe an eine Claude-Sitzung, `core/93-handoff.js`), `BL.premium`, `BL.backup`, `BL.files`, `BL.nav`. Hinzu kommen in Stufe 2 `BL.t`/`BL.i18n`, `BL.units`, `BL.profiles`, `BL.lock`, `BL.crypto`, `BL.notify`, `BL.intake`/`BL.injections`/`BL.wellbeing`, `BL.report`, `BL.stats`/`BL.experiments`, `BL.toolsWrite` und `BL.vo2` (Tabelle unten). Ereignisse laufen über `BL.on/BL.emit`: `config`, `view`, `data:imported`, `data:erased`, `app:ready`, `app:resume`, `app:pause`, `back`; Stufe 2 ergänzt `coach:eintrag`, `befinden`, `injektion`, `intake`, `erinnerung`, `experiment`, `report`, `profil:wechsel`, `lock`, `lang`, `units`, `i18n:ready`.

## Datenspeicher (`core/10-store.js`, `core/11-store-local.js`)

`BL.store(prefix?)` liefert eine Datenbank-Oberfläche im Stil von Firestore (`doc`, `collection`, `get`, `set`, `update`, `delete`, `add`, `where`, `orderBy`, `limit`, `onSnapshot`). Das einzige Backend heißt `local` und speichert in IndexedDB (Datenbank `baseline`, ein Object-Store `docs`, Schlüssel `collection/id`, Index `coll`).

- Je Collection ein Cache im Arbeitsspeicher, beim ersten Zugriff aus IndexedDB geladen. Ausnahme (nur Durchreichen, kein Vollcache): `fo_img`, `coach_files`.
- Schreiben: gesammelte Schreibvorgänge pro Mikrotask in einer IndexedDB-Transaktion, danach Cache und Listener. `onSnapshot` ist ein Pub/Sub im selben Prozess (ein Aufruf je Änderungsserie).
- Ohne IndexedDB (z. B. privates Fenster) fällt der Store auf Arbeitsspeicher zurück und setzt `BL.storeVolatile = true`.
- Verwaltung: `BL.storeAdmin` (`ready`, `listCollections`, `count`, `dump`, `clearAll`, `bulkSet`). Das ist die einzige Schnittstelle, die Backup und Tests am Store vorbei benutzen.
- Die Oberfläche entspricht der früheren `db`-Capability der Artifact-Version, damit die Module unverändert weiterlaufen.
- Artifact-Ziel (`BL_TARGET=artifact`): `src/artifact/core/12-store-artifact.js` setzt `backendName = "artifact"` und legt die `db`-Capability hinter dieselbe Oberfläche. `BL.storeAdmin.listCollections()` arbeitet dort mit der festen Liste `KNOWN`, weil die Capability keine Collections auflisten kann. **Neue Collection einführen heißt: in `KNOWN` eintragen**, sonst fehlt sie im Export und bei „Alles löschen“. Details: `docs/ARTIFACT.md`.

## Backup und Import (`core/90-backup.js`)

Format (identisch zur Artifact-Version): `{ format: "baseline-export", version: 1, exportedAt, source, app: {version, platform}, collections: { <coll>: { <id>: <daten> } } }`.

- Export: `BL.backup.exportAll` / `share` (Dateiname `baseline-export-JJJJ-MM-TT.json`, nativ über das Teilen-Menü, im Browser als Download). Nie enthalten: API-Schlüssel (liegen in `BL.secure`), `config/entitlements` (lokaler Kaufstatus), `config/aktualisierung`. `coach_files` nur auf Wunsch.
- Import: `parse` prüft Format, Version und Inhalt; `importJSON(text, {modus})`. Modus `ersetzen` (Bestand vorher sichern, alles löschen, schreiben; bei Fehler wird der Bestand wiederhergestellt) oder `zusammenfuehren` (nur gleiche IDs werden überschrieben). `config/entitlements` wird ignoriert (der lokale Kaufstatus bleibt auch beim Ersetzen erhalten), `config/aktualisierung` verworfen, Einheiten mit `fake: true` werden importiert. `config` wird zuletzt geschrieben, damit ein Abbruch den Erststart-Bildschirm wieder auslöst. Danach: Zwischenspeicher (`bl.config.cache`, `tl-cache`, `tl-pend`) löschen, `BL.config.load()`, Ereignis `data:imported`, `BL.snapshot.build()`.
- Verschlüsselter Export (Stufe 2): `BL.backup.share({passwort})` verpackt denselben Inhalt mit `BL.crypto` (Format `baseline-export-enc`, siehe Abschnitt "Sperre und Verschlüsselung"); Dateiname `baseline-export-[profil-]JJJJ-MM-TT.enc.json`. `parse` meldet bei einer verschlüsselten Datei `{ok:false, encrypted:true, code:"need_password"}`, `parseAsync` und `importJSON` nehmen `passwort` entgegen. In Nebenprofilen steht das Profilkürzel im Dateinamen (`BL.profiles.fileTag()`).
- Auto-Backup (nur in der App): einmal täglich nach `Directory.Data/backups/auto-[profil-]JJJJ-MM-TT.json` (mit gesetztem Sicherungs-Passwort `.enc.json`) ohne Fotos, die letzten fünf bleiben, Status in Preferences `bl.autobackup`. Die Sicherungen liegen im App-Speicher und verschwinden beim Deinstallieren (`allowBackup=false`).
- Erststart: `BL.backup.isFirstRun()` (kein `config/ui`, keine Nutzerdaten) setzt `BL.firstRun`; `boot.js` öffnet dann den Import-Screen (`modules/im`).

## Dateien (`core/95-files.js`)

`BL.files` kapselt Teilen/Speichern, Dateiwahl, Galerie, Kamera, Links, Zwischenablage (`copyText`, `readClipboard`, Plugin `@capacitor/clipboard` 8.0.1), Links an andere Apps (`openApp`, Plugin `@capacitor/app-launcher` 8.0.1: Android-Intent, damit die Claude- bzw. ChatGPT-App den Chat-Link übernimmt), Text teilen (`shareText`) und Bildverkleinerung. In der App über Filesystem, Share, FilePicker, Camera und Browser; im Browser über `<a download>`, `<input type=file>` und `window.open`. Gleiche Oberfläche, deshalb laufen alle Tests im Browser.

## Native Schicht

`window.Cap` (aus `native/plugins.js`) enthält `Capacitor, Health, Filesystem, Directory, Encoding, Share, Clipboard, Camera, FilePicker, SecureStorage, Preferences, StatusBar, Style, SplashScreen, App, Browser, AppLauncher, isNative, platform` und seit Stufe 2 `LocalNotifications` (`@capacitor/local-notifications` 8.3.1), `BiometricAuth` samt `BiometryType`, `BiometryError`, `BiometryErrorType` (`@aparajita/capacitor-biometric-auth` 10.0.0), `PrivacyScreen` (`@capacitor-community/privacy-screen` 8.0.0) `PdfGenerator` (`@capgo/capacitor-pdf-generator` 8.0.49) und seit Version 1.3 `ShareTarget` (`@capgo/capacitor-share-target` 8.0.65, MPL-2.0, reine Java-Bibliothek; Teilen-Ziel für PDF, Empfang in `core/47-receipt.js`). `PdfGenerator` und `PrivacyScreen` haben im Browser keine Implementierung; jeder Aufruf steht hinter `Cap.isNative` mit Rückfall (Druckdialog bzw. HTML-Datei). Kernschicht und Module prüfen `Cap.isNative`, bevor sie ein Plugin voraussetzen. `boot.js` setzt die Statusleiste, blendet den Splash aus, übernimmt die Zurück-Taste (Ereignis `back` für Sheets, sonst zur Übersicht, sonst App beenden) und meldet Vordergrund/Hintergrund.

## Android

- `appId app.baselinehealth`, minSdk 26, compileSdk/targetSdk 36, JDK 21, Gradle 8.14.3, AGP 8.13.0. `versionName` aus `package.json`, `versionCode` daraus berechnet (Haupt × 1.000.000 + Neben × 1.000 + Patch; `VERSION_CODE` überschreibt nur, wenn gesetzt). Build-Stempel `BL.build` (Zeit, Commit) setzt `build/build.mjs`.
- Manifest: `INTERNET`, `CAMERA`, `POST_NOTIFICATIONS` (lokale Erinnerungen, Abfrage erst beim ersten Einschalten), `USE_BIOMETRIC` (App-Sperre) und fünfzehn Health-Connect-Leserechte (vierzehn Datentypen: Schritte, Herzfrequenz, Ruheherzfrequenz, HRV, Schlaf, Sauerstoffsättigung, Atemfrequenz, Gewicht, Körperfett, Blutdruck, Gesamtkalorien, VO2max, Blutzucker, Körpergröße; dazu der Verlauf `READ_HEALTH_DATA_HISTORY`). Das Benachrichtigungs-Plugin bringt die Normalberechtigungen `RECEIVE_BOOT_COMPLETED` und `WAKE_LOCK` mit (Erinnerungen nach einem Neustart wiederherstellen). Alle `WRITE_*`-Rechte, die ungenutzten Lesetypen des Health-Plugins sowie `SCHEDULE_EXACT_ALARM` und `USE_EXACT_ALARM` (das Benachrichtigungs-Plugin deklariert sie selbst) sind per `tools:node="remove"` entfernt; Erinnerungen laufen bewusst inexakt (`isExactNotification:false`, bis etwa 10 Minuten Abweichung). Kein `BILLING`. Ein zweiter Intent-Filter für das Schema `app.baselinehealth://auth` gehört zur Cloud-Anmeldung (siehe `docs/CLOUD.md`). `allowBackup=false`, `dataExtractionRules` schließt Cloud-Sicherung und Geräteübertragung aus.
- Teilen-Ziel (Version 1.3): zusätzlicher Intent-Filter `ACTION_SEND` mit `application/pdf` an `MainActivity` (`launchMode="singleTask"`, Kaltstart und laufende App liefert Capacitor beide über `onNewIntent` an das Plugin). Das Plugin kopiert die geteilte Datei nach `cache/shared_files/share-*.tmp` und meldet `shareReceived`; `BL.receipt.fromShared` liest die Kopie und löscht sie sofort (das Plugin räumt sonst nur beim nächsten Teilen auf). Keine neue Berechtigung.
- Benachrichtigungs-Symbol: Drawable `ic_stat_baseline` (einfarbig), in `capacitor.config.ts` unter `LocalNotifications.smallIcon` und `iconColor` eingetragen.
- `network_security_config.xml`: Klartext (http) aus, Ausnahme `localhost`, `127.0.0.1`, `10.0.2.2` und lokale Namensendungen (`local`, `lan`, `home.arpa`, `fritz.box`). Android kennt hier keine IP-Bereiche; private Adressen wie `192.168.x.x` lassen sich deshalb nicht freigeben.
- Lokale KI im Heimnetz (LM Studio, `http://…:1234/v1`): Die WebView läuft unter `https://localhost` und blockiert `http://`-Ziele als Mixed Content. Deshalb steht `android.allowMixedContent: true` in `capacitor.config.ts`; ob ein Host erreichbar ist, entscheidet damit allein die Netzwerksicherheitskonfiguration. Das Ziel muss ein Name aus der Liste oben sein (z. B. `http://mein-pc.fritz.box:1234/v1`, `http://mein-pc.local:1234/v1`). Eine nackte IP wie `http://192.168.178.20:1234/v1` bleibt gesperrt (Fehler `net::ERR_CLEARTEXT_NOT_PERMITTED`), ebenso Klartext zu beliebigen Internet-Hosts. Außerdem muss LM Studio CORS erlauben (Einstellung „Enable CORS“ im lokalen Server). Ungetestet: kein Gerät, kein LM Studio verfügbar. Wer IP-Adressen braucht, muss `base-config cleartextTrafficPermitted="true"` setzen und die Beschränkung auf private Adressen im JavaScript der Endpunkt-Prüfung (Paket C) erzwingen; das ist eine Entscheidung des Eigentümers, weil damit Klartext auf Netzwerkebene nicht mehr ausgeschlossen ist.
- Datenschutzseite: `www/privacypolicy.html` (aus `store/privacy-de.html`); `strings.xml` verweist mit `health_connect_privacy_policy_url` darauf, die Rationale-Activity des Health-Plugins zeigt sie an.
- Native Bibliotheken: nur zwei `.so` je ABI (`libimage_processing_util_jni.so`, `libsurface_util_jni.so`) aus CameraX 1.4.2, das `@capacitor/camera` über `io.ionic.libs:ioncamera-android` mitbringt. Beide sind für 16-KB-Seiten gebaut (ELF-LOAD-Ausrichtung 0x4000), `zipalign -c -P 16 4` besteht. Eigener Code und alle anderen Plugins bringen keine `.so` mit; für die vier Stufe-2-Plugins (Benachrichtigungen, Biometrie, Privacy-Screen, PDF) und das Teilen-Ziel-Plugin (Version 1.3, reiner Java-Code, laut Paketinhalt ohne `.so`) ist das bei jedem neuen APK erneut zu prüfen. CI und `docs/RELEASE.md` prüfen genau diese Liste.
- Signierung nur, wenn `BL_KEYSTORE_PATH`, `BL_KEYSTORE_PASSWORD`, `BL_KEY_ALIAS`, `BL_KEY_PASSWORD` gesetzt sind (siehe `docs/RELEASE.md`).

Build: `npm run android:debug` (= Build, `cap sync android`, `./gradlew assembleDebug`) -> `android/app/build/outputs/apk/debug/app-debug.apk`.

Umgebungshinweis: In der Entwicklungsumgebung ohne direkten Zugriff auf `repo.maven.apache.org` (Antwort 429) hilft ein Init-Skript unter `~/.gradle/init.d`, das `mavenCentral()` auf `https://repo1.maven.org/maven2/` umbiegt. Es gehört nicht ins Repo.

## iOS (vorbereitet, ungetestet)

`ios/` wurde mit `npx cap add ios` erzeugt (Swift Package Manager, keine CocoaPods). `Info.plist` enthält die deutschen Texte für Health, Kamera und Fotos, `App.entitlements` die HealthKit-Berechtigung. Ein Build braucht einen Mac mit Xcode 26 und ein Apple-Developer-Konto. HRV ist unter iOS SDNN, unter Android RMSSD, die Werte sind nicht direkt vergleichbar.

## Stufe 2 (Version 1.2)

Die Funktionen F0 bis F11 der Stufe 2 sind als neue Kerndateien und neue Module umgesetzt. Alle neuen Kerndateien laufen in derselben IIFE wie die alten (Zugriff auf `BL`, `LS`, `state`, `clone`, `isObj`). Registrierungen für Erweiterungspunkte stehen in Kerndateien, nie in Modul-Skripten, weil ein Modul erst beim ersten Öffnen startet.

### Neue Kerndateien

| Datei | Baustein | Aufgabe |
|---|---|---|
| `core/05-profiles.js` | `BL.profiles` | Mehrere Profile auf einem Gerät (F7), läuft vor dem Store |
| `core/15-i18n.js` | `BL.i18n`, `BL.t` | Sprachen, Übersetzung, Zahl- und Datumsformat (F8) |
| `core/16-units.js` | `BL.units` | Einheiten-Anzeige (kg/lb, mg/dl und mmol/l, Marker-Faktoren) |
| `core/36-lock.js` | `BL.lock` | App-Sperre: Biometrie, Geräte-PIN, App-PIN, Inhalte verbergen (F4) |
| `core/41-tools-write.js` | `BL.toolsWrite` | Schreibende und neue lesende Coach-Werkzeuge (F0, F11) |
| `core/46-nutrigen.js` | `BL.nutri` | Ernährungsprofil, Konzepte, Ausschlüsse und Allergen-Schlüssel, Zielwerte (`targets`), Suche und Abgleich in Basis-DB und eigenen Lebensmitteln, `adopt`, `checkFood` (Version 1.3) |
| `core/47-receipt.js` | `BL.receipt` | Kassenbon- und Rechnungs-Parser (REWE, Lidl), pdf.js-Anbindung nur im App-Build, Vorschau-Blatt, Einkauf per KI-Sitzung (Version 1.3) |
| `core/75-notify.js` | `BL.notify` | Lokale Erinnerungen (F3) |
| `core/77-ext-log.js` | `BL.intake`, `BL.injections`, `BL.wellbeing` | Einnahme-Log, Injektions-Log, Befindens-Tagebuch (F3, F5) |
| `core/78-autofill.js` | `BL.autofill` | Auto-Füllen: ergänzt abgeschlossene Tage (höchstens 30, nie heute) in `sp_log` (Einnahme-Pakete) und `ernaehrung_log` (Vorlage), Tombstones, Mitternachts-Timer, Schalter in Supplements und Ernährung |
| `core/81-billing.js` | `BL.billing` | Vorbereitete Play-Billing-Schicht (F10) |
| `core/86-report.js` | `BL.report` | Arzt-Report als HTML, PDF, Teilen (F1) |
| `core/87-fhir.js` | `BL.fhir` | FHIR-R4-Bundle (F10) |
| `core/88-stats.js` | `BL.stats`, `BL.experiments` | Statistik und Selbstversuche (F2) |
| `core/89-ext-longevity.js` | `BL.measure` | Messwerte schreiben, Longevity-Registrierungen (F6) |
| `core/91-crypto.js` | `BL.crypto` | Passwortverschlüsselung für Export und Sicherung (F4) |
| `core/92-cloud.js` | `BL.cloud` | Anmeldung, Sync und Vorschläge der Baseline Cloud |
| `core/93-handoff.js` | `BL.handoff` | Übergabe an die eigene Claude-Sitzung (Standardweg ohne Schlüssel): Link, Zwischenablage, Import-Anweisungen |
| `core/94-onboarding.js` | `BL.onboarding` | Einrichtung: Zustand in `config/onboarding`, Banner, Registrierung der Bereiche `einrichtung` und `ernaehrungsprofil` (Version 1.3) |
| `data/foods-base.js` | `BL.data.foodsBase` | Basis-Lebensmitteldatenbank (BLS 4.0, 295 Zeilen), erzeugt von `build/foods-base.mjs` (Version 1.3) |
| `core/48-off.js` | `BL.off` | Produkt per Barcode aus Open Food Facts: EAN-Abfrage nur auf Tippen und mit Einwilligung, nur App-Build (Version 1.4) |
| `core/74-sleep-deep.js` | `BL.sleepDeep` | Tiefschlaf-Kennzahlen M1 bis M7 als reine Funktionen (Version 1.4) |
| `core/76-sleep-ui.js` | `BL.sleepUi` | `config/schlaf`, Methodenwahl, Erklärblätter, Zeile im Schlaf-Panel, Texte für Heute (Version 1.4) |
| `data/sleep-norms.js` | `BL.data.sleepNorms` | Normtabelle mit Quellen für M5 und Gerätegenauigkeit; wird als eigenes Skript nach dem Kern geladen (Version 1.4) |
| `data/vo2max.js` | `BL.vo2` | VO2max-Schätzer und Perzentil-Tabelle (F6) |

Erweitert wurden `00-head.js` (Profil-Präfix der `LS`-Schlüssel), `11-store-local.js` (Datenbankname je Profil), `20-config.js` (Felder `lang`, `units`, `profile.groesse_cm`, `ai.direktEintraege`, `overview.sections.longevity`), `33-guardrails.js` (Direkteintrag und Rückgängig), `35-secure.js` (Schlüssel `lockPin`, `backupPw`), `40-tools.js` (hängt `BL.toolsWrite` an), `60-nav.js` (`register`, `go` mit Optionen, Stapel für die Zurück-Taste), `62-ui.js` (`BL.ui.ext`, `BL.ui.sheet`, `BL.ui.info`), `70-health.js` und `71-health-map.js` (neue Typen), `85-snapshot.js` (Felder `supplements.heute`, `befinden`, `longevity`), `90-backup.js` (verschlüsselter Export, Profilkürzel) und `95-files.js` (`pauseSecure`/`resumeSecure` vor Kamera, Dateiwahl und Teilen).

Reihenfolge im Bundle (Zahlenpräfix): `05-profiles` vor `10-store`, `15-i18n` und `16-units` vor `20-config`, `36-lock` nach `35-secure`, `41-tools-write` nach `40-tools`, `75-notify` nach `71-health-map`, `91-crypto` vor `95-files`. Welche dieser Dateien und Module beim Schreiben noch fehlten (Pakete in Arbeit), steht in `docs/INTEGRATION.md`.

### Einrichtung, Ernährungsprofil, Einkaufs-Import (Version 1.3)

Module: `ob` (Einrichtung, Token `einrichtung`, Kartenstapel mit Datenschutz, Health Connect, Profil, Training, Ernährung) und `nq` (Ernährungs-Fragebogen, Token `ernaehrungsprofil`); beide liegen wie die übrigen neuen Bereiche unter "Profil & Mehr", ihre Hosts `host-ob` und `host-nq` stehen in `shell/index.html`, `MODULES` in `build/build.mjs`. Erststart (`shell/boot.js`) öffnet `einrichtung` statt des Import-Screens (Rückfall auf `import`, solange kein `tpl-ob` im Build ist). Der Banner `#onb-banner` sitzt zwischen App-Bar und Seite und zeigt den Stand, solange die Einrichtung nicht `fertig` ist.

Daten: `BL.data.foodsBase = {meta, cols, rows}` (Zeilen als Arrays in der Reihenfolge von `cols`, Werte je 100 g, fehlend = `null`); Quelle, Lizenz (CC BY 4.0) und Änderungen stehen im Dateikopf und in `licenses.html`. Eigene Lebensmittel (`lebensmittel/<id>`) bekommen beim Übernehmen aus der Basis (`BL.nutri.adopt`) das Feld `basis_id`; eine neue Collection entsteht dadurch nicht (`KNOWN` unverändert).

Konfigurations-Dokumente (keine neue Collection):

| Dokument | Inhalt | Schreiber |
|---|---|---|
| `config/onboarding` | `status` (`offen`, `pausiert`, `fertig`), `quelle` (`erststart`, `import`, `update`), `schritte` (`health`, `profil`, `fokus`, `training`, `ernaehrung`, `extras`) mit Zustand je Schritt (`offen`, `erledigt`, `uebersprungen`, `nv` = nicht verfügbar), `letzterSchritt` | `BL.onboarding` (Modul `ob`; die Ereignisse `plan` und `ernaehrungsprofil` setzen erledigte Schritte selbst) |
| `config/ernaehrungsprofil` | Ernährungsform, Konzepte, Allergene und Unverträglichkeiten (Schlüssel aus `BL.nutri`), Abneigungen, Mahlzeiten und Essensfenster, Kochen/Läden/Budget, Zielrichtung, `ziele` (berechnet), `uebernommen_in_beispieltag` | `BL.nutri.profil.save` (Modul `nq`, Coach-Vorschlag `propose_nutrition_profile` erst nach "Übernehmen") |
| `config/autofill` | `{v:1, sp:{an, seit, pakete, tomb}, er:{an, seit, vorlage, tomb}}`: Schalter je Bereich, Startdatum `seit` (JJJJ-MM-TT), Pakete (Zeit-Slugs) bzw. Vorlagen-ID, `tomb` = Tombstones gelöschter Auto-Einträge (Datum bzw. Datum_Slug, auf 31 Tage und 120 Einträge begrenzt) | `BL.autofill` (Schalter in Supplements "Heute" und Ernährung "Heute"); liegt in der bestehenden Collection `config`, `KNOWN` bleibt unverändert |

Datenfluss des Ernährungsprofils: lokal. In den Cloud-Cache (`ctx.profil` in `buildCache`) und in die Zusammenfassung der Claude-Sitzung ohne Verbindung (`exportForAI`) geht es nur mit dem Körperdaten-Schalter; der Coach mit eigenem Schlüssel erhält es als Teil von `get_nutrition` (nicht über `koerper:true` abgesichert, siehe `docs/INTEGRATION.md`, Onboarding P9).

Neue Erweiterungspunkte und Ereignisse:

- Slot `ernaehrung:einkaeufe:actions` (Gastgeber `er`, Container `#ekActions` im Tab Einkäufe; `47-receipt.js` trägt "Einkauf per KI-Sitzung erfassen" (`rcpt-ki`, 60) und "Bon-PDF einlesen" (`rcpt-pdf`, 61) ein, zusätzlich in `ernaehrung:plus`, nur im App-Build). Weitere Einträge: `ernaehrung:plus` "Ernährungsprofil" (`46-nutrigen.js`), `coach:chips` "Ernährungsprofil prüfen", `profil:rows` "Einrichtung" (`94-onboarding.js`, Order 58). `heute:rows`: die Zeile "Baseline-Check fortsetzen" erscheint nur, solange keine Einrichtung läuft (`89-ext-longevity.js`).
- Ereignisse: `onboarding` (Zustand geändert, `BL.onboarding.banner` rendert neu), `ernaehrungsprofil` (Profil gespeichert), `lebensmittel` (Basis-Zeile übernommen, `{id, basis:true}`); vorhanden und genutzt: `plan`, `consent`, `data:imported`, `app:ready`, `back`.
- Speicher im Browser: `localStorage["bl.onb.privacyOk"]` ist als einziger neuer Schlüssel geräteweit (`LS_GLOBAL` in `00-head.js`: der Datenschutz-Hinweis der Einrichtung wird einmal je Gerät bestätigt, nicht je Profil). `bl.onb.bannerAus` liegt roh in `sessionStorage` (Banner bis zum Ende der Sitzung ausgeblendet), nie in `BL.LS`.
- pdf.js (`pdfjs-dist` 5.6.205, Apache-2.0): `build.mjs` kopiert den legacy-Build nach `www/vendor/pdfjs` (Hauptdatei und Worker, zusammen 1,7 MB); `47-receipt.js` lädt ihn erst beim ersten Bon-PDF per `import()`. Das Artifact-Ziel hat weder pdf.js noch den PDF-Knopf. pdf.js bringt keine `.so`-Bibliothek mit.

### Schlaf (Version 1.4)

Plan: `docs/SCHLAF-BONS-PLAN.md`, Stand je Paket: `docs/INTEGRATION.md` ("Schlaf und Bons 1.4").

- **Zusammenführung (`core/71-health-map.js`).** `M.mergeSleep` fügt Sitzungen derselben Quelle zusammen, wenn der Abstand höchstens 90 min beträgt (Fitbit teilt eine Nacht oft in zwei Teile). `M.sleepCompleteness(f, w)` vergleicht die Fitbit-Nacht mit der Withings-Nacht: Fitbit gilt als vollständig und gewinnt, wenn es höchstens 60 min ohne Phasendaten hat und (bei vorhandener Withings-Nacht) mindestens 70 % des Withings-Schlafs erreicht; sonst fällt die Wahl auf Withings (ohne Withings gibt es keinen Rückfall) (`grund`: `fitbit`, `nur_fitbit`, `nur_withings`, `fitbit_unvollstaendig_luecke`, `fitbit_unvollstaendig_kurz`). `M.pickSleep` liefert je Aufwachtag die Nacht mit `quelle`, `grund`, `unsicher` und `alt:{fitbit, withings}`; `dedupeSleep` räumt nur innerhalb einer Quelle auf, Withings wird neben Fitbit gespeichert (nötig für Rückfall und Gerätevergleich M6).
- **Felder in `hc_schlaf`.** Zusätzlich `bett_min`, `daten_min`, `ohneDaten_min`, `phasen` (RLE „L40,D50,R30,W5,N12“; N = Lücke zwischen Abschnitten), `quelle_id` (nur App), `geraet_vermutet`; zusammengeführte Nächte `teile`, `fragmente`, `luecke_min`. Bestand ohne diese Felder bleibt gültig. `config/health` trägt die Kennzeichen `schlafV2` (Migration) und `schlafNeuabruf` (einmaliger Neuabruf des vollen Fensters, damit bisher verworfene Withings-Nächte nachkommen). `hc_status/letzter_abruf.schlaf_quellen` listet die Quellkennungen des Laufs (Diagnose).
- **pz (`modules/pz`).** Der Nachtrahmen kommt aus `pickSleep`; Minuten ohne Phasendaten zählen als „ohne Daten“ (`nd`), nie als Schlaf; `alg` 12; Slot `koerper:schlaf:rows` (Container `#schlafExt`).
- **Kennzahlen (`BL.sleepDeep`).** `compute(id, ctx)` rechnet M1 bis M7 aus den gewählten Nächten und `pz_naechte`; ohne ausreichende Daten ist `wert` null mit einem Schlüssel `key` für die Erklärung. Die Normtabelle (`data/sleep-norms.js`) enthält nur Zahlen, die im Abstract der Quelle stehen (Mittelwerte); Streubereiche `lo`/`hi` sind leer, M5 gibt dann „nur Mittelwert“ aus.
- **Oberfläche (`BL.sleepUi`).** `config/schlaf = {v:1, tief_methode}` (fehlend = `m2`), Ereignis `schlaf:config`; Einstellungen-Abschnitt mit sieben Methoden und Erklärblättern; Zeile im Schlaf-Panel über den Slot; `85-snapshot.js` (Version 3) liefert `heute.schlaf` mit Dauer und `tief_min` aus der Gerätenacht (nie aus dem Puls-Index) und `tief` der gewählten Methode.

### Bon-Zuordnung (Version 1.4)

`47-receipt.js` führt Parser in einer Registrierung (`BL.receipt.register`, `parsers()`); eingebaut sind `rewe_rechnung`, `lidl_bon` und `rewe_ebon`. `BL.nutri.alias` (in `46-nutrigen.js`) merkt bestätigte Zuordnungen von Bon-Artikel zu Lebensmittel in `config/bon_zuordnung = {v:1, map:{"<shop>|<artikel>": {ref, n, t}}}` (höchstens 500 Einträge, älteste fliegen raus; Ereignis `bon:zuordnung`). Der Importer (`34-importer.js`, `imEk`) wählt in dieser Reihenfolge `lebensmittel_ref`, gemerkte Zuordnung, eigenes Lebensmittel, Basis-Vorschlag, sonst Kandidatenliste; geschrieben wird nur beim Übernehmen. „Zuordnen“ im Tab Einkäufe (`modules/er`) und die Coach-Karte (`modules/co`) nutzen dasselbe Gedächtnis.

### Open Food Facts (optional, Version 1.4)

`core/48-off.js` (`BL.off`) fragt ein einzelnes Produkt über seine EAN bei `world.openfoodfacts.org` ab. Nur im App-Build: im Artifact-Build nimmt `build/build.mjs` die Datei nicht auf, `BL.off` ist dort undefiniert. Der Eintrag „Produkt per Barcode“ in `ernaehrung:plus` erscheint nativ immer, im Web nur mit `localStorage["bl.off.dev"]` (Testhaken). Ablauf: gültige EAN (Prüfziffer) → gespeicherte Einwilligung (`config/off.einwilligung`, sonst Einwilligungs-Blatt) → Limiter (höchstens 15 Anfragen in 60 s, im Speicher) → ein Versuch mit 10 s Zeitlimit. Nativ über `Cap.CapacitorHttp.get` (aus `@capacitor/core`, keine neue Abhängigkeit) mit `User-Agent: Baseline/<Version> (app.baselinehealth)`; im Browser `fetch` mit `app_name` und `app_version`, ohne Cookies und Referrer. Es verlässt nur die EAN (plus Feldliste und App-Kennung) das Gerät. Die Antwort wird nur auf „Als Lebensmittel übernehmen“ als `lebensmittel/off_<ean>` gespeichert (`quelle_typ: "Open Food Facts (ODbL)"`, fehlende Werte `null`); `config/off` hält zusätzlich die letzten höchstens 20 Nummern für die Anzeige. Der Kamera-Scan nutzt `BarcodeDetector` nur, wenn das System EAN-Formate meldet. Lizenz: ODbL 1.0, Nennung im Blatt, in `licenses.html` (Block „Daten“) und unter „Über“.

### Sammlungen und Konfiguration (Stufe 2)

Jede neue Collection steht in `KNOWN` (`src/artifact/core/12-store-artifact.js`), sonst fehlt sie im Export und bei "Alles löschen" der Artifact-Version. `RAUSCHEN` in `90-backup.js` bleibt unverändert, neue Collections zählen als Nutzerdaten.

| Collection | Inhalt (Schlüssel) | Schreiber |
|---|---|---|
| `befinden` | `befinden/<datum>`: `werte` je Dimension (1 bis 5), `symptome`, `notiz`, `quelle` | Check-in (`ci`), Coach `log_wellbeing` |
| `injektionen` | `injektionen/<id>`: Datum, Zeit, Präparat, Dosis, Stelle, Notiz | Supplements (Segment Injektionen), Coach `log_injection` |
| `erinnerungen` | `erinnerungen/<id>`: Typ, Titel, Zeit `HH:MM`, Wochentage (1 = Montag, `null` = täglich), `aktiv`, `ziel`, `native_ids` | `BL.notify`, Coach `propose_reminder` |
| `experimente` | `experimente/<id>`: Hypothese, Intervention, Zeitraum, Zielgrößen, Störfaktoren, Status, Auswertung | `BL.experiments`, Coach `propose_experiment` |
| `koerper_messungen` | `koerper_messungen/<datum>`: Gewicht, Körperfett, Magermasse, Viszeralfett, Knochendichte, Taille und mehr | Longevity, Coach `log_measurement` |
| `hc_glukose` | `hc_glukose/<datum>`: Tageskurve (`punkte`) und Kennzahlen (Mittel, SD, CV, TIR, GMI) | Health-Abruf (`71-health-map.js`) |
| `reports` | `reports/<id>`: Metadaten eines Arzt-Reports (Zeitraum, Abschnitte, Sprache), kein HTML | `BL.report` |
| `notizen` | `notizen/<id>`: Freitext mit Datum und Bezug | Coach `add_note` |
| `sp_log` (wiederverwendet) | `sp_log/<datum>_<zeitSlug>`: Einnahme-Paket abgehakt (Zeiten morgens, mittags, pre_workout, post_workout, sleep) | `BL.intake`, Coach `log_intake` |
| `sp_log` (erweitert) | zusätzlich `quelle: "auto"` für automatisch ergänzte Pakete und `auto_pakete` (Slugs aller Pakete, die der Lauf für diesen Tag eingeplant hat; später gewählte Pakete oder neue Einnahmezeiten entstehen für den Tag nicht mehr rückwirkend); `vorbelegung` beim manuellen Abhaken eines angenommenen Pakets (App: `true`, Coach/Connector `log_intake`: `"auto"` = nur wenn das Paket an dem Tag als angenommen gilt) | `BL.autofill` über `BL.intake.autoFill` (schreibt nur, wenn das Dokument fehlt) |
| `sp_log` (erweitert) | zusätzlich `quelle: "training"`: Einnahme aus dem Sheet „Vor dem Training“ beim Start einer Einheit (`BL.intake.preTraining`, Schreiben über `BL.intake.log`). **Bedingte Pakete** (`BL.intake.trainingKind(zeit)` ≠ `null`: Slugs `pre_workout`, `post_workout`, Zeiten mit „training“ oder „workout“; „post“ zusammen mit „training“/„workout“ = nachher) zählen in Adhärenz (`calcAdherence`, `get_intake`), Raster (`calcCells`), Heute-Zeile „Einnahme heute“ und Snapshot (`supplements.heute`: `null` statt `false`) nur an Tagen mit Dokument. Eigene Zeiten ohne diese Wörter (z. B. „Gym“) werden nicht erkannt | Training (`tl`), `BL.intake.log` |
| `ernaehrung_log` (erweitert) | zusätzlich `quelle: "auto"`, `basis: "offen"` (Tag aus `log_meal` ohne Abschluss, wird aufgefüllt), `extras_manuell` | `BL.autofill` über `BL.toolsWrite.er.buildDayDoc` |
| `coach_vorschlaege` (erweitert) | zusätzlich Journal der Direkteinträge: `status` `eingetragen` oder `rueckgaengig`, `direkt:true`, `vorher`, `nachher`, `bis` | `33-guardrails.js` |
| `hc_tage` (erweitert) | zusätzliche Typen `VO2max` und `Größe`; Quelle `manuell` möglich | Health-Abruf, `BL.measure` |
| `beispieltag` (erweitert) | optional `quelle_datum` (JJJJ-MM-TT) und `quelle_referenz`, wenn die Vorlage aus einem erfassten Tag entstand (Ernährung → Verlauf/Heute → "Als Vorlage speichern"); `titel` = `name` | Ernährung (`er`) |

Konfigurations-Dokumente: `config/ui.tl.vorfrage` (boolean, fehlend = an: Frage nach den Trainings-Einnahmen beim Start einer Einheit; Schalter in der Karte „Anzeige im Training", Coach `set_config`), `config/injektion` (Präparate, Stellen, Intervalle), `config/erinnerungen` (Berechtigung, Kanal), `config/befinden` (Dimensionen, Symptom-Tags), `config/ui` (Felder `lang`, `units`, `ai.direktEintraege`, `profile.groesse_cm`, `overview.sections.longevity`), `config/baselinecheck` (Stand des Baseline-Checks), `config/cloud` (Cloud-Zustand, nur wenn der Sync eingeschaltet wurde). Außerhalb der Datenbank: `localStorage["bl.profiles"]`, `bl.profile.active`, `bl.lang`, `bl.lock` (geräteweit, ohne Profilpräfix, weil vor dem Store gelesen) sowie in `BL.secure` die Schlüssel `bl.lock.pin` (PIN-Hash) und `bl.backup.pw` (Sicherungs-Passwort).

Auto-Füllen (`core/78-autofill.js`): Tagesgrenze ist die lokale Zeit (nicht UTC). Läufe bei `app:ready` (nach 1,5 s), `app:resume`, `data:imported` (2 s), Änderung des Schalters und um Mitternacht (Timer `arm()`, nach `app:resume` neu gestellt). Ein Lauf ist durch einen Mutex mit Folgelauf geschützt, prüft die Existenz jedes Dokuments und überspringt Tombstones; Löschen oder Rückgängig eines Auto-Eintrags (`noteDelete`) legt einen Tombstone an. Ereignis `autofill` (Konfiguration oder Dokumente geändert) löst `ext:supplements:heute`, Neuzeichnen in `sp`/`er` und die Neuberechnung in `77-ext-log.js` aus. Statistik: automatische Tage zählen als "angenommen" und sind in `get_intake` als `auto:true` gekennzeichnet.

Trainingsstart (`modules/tl`): `startSession()` und `startHome()` prüfen in dieser Reihenfolge `sessionOpen()`, `blutGuard()` (Bluttest innerhalb von 72 h) und `preGuard()`. Der Guard fragt `BL.intake.preTraining(now)` (Vorher-Pakete mit aktiven Einträgen, Vorauswahl nach Uhrzeit, Stand von heute) und zeigt das Sheet „Vor dem Training“ im Container `#sheet` des Moduls (nicht über `BL.ui.sheet`, damit es die Navigation der Heute-Karte überlebt). Kein Sheet bei `tl.vorfrage === false`, ohne Vorher-Paket oder wenn das vorgewählte Paket heute schon vollständig ist; ein Lesefehler fragt nicht. Solange `preGuard` liest oder `preFinish` speichert und startet, bricht ein weiterer Start ab (`preBusy`, Doppeltipp legt keine zweite Einheit an).

### Erweiterungspunkte `BL.ui.ext` und `BL.nav.register`

`BL.ui.ext` (in `core/62-ui.js`) lässt Kerndateien Zeilen, Kacheln und Menüeinträge in fremde Module einhängen, ohne deren Dateien zu ändern:

```
BL.ui.ext.add(slot, {id, order=50, when?(ctx), html?(ctx), bind?(el, ctx), label?, sub?, icon?, goto?, onTap?(root, ctx)}) -> remove()
BL.ui.ext.list(slot)                        Einträge sortiert nach order, dann id
BL.ui.ext.render(slot, container, ctx, {as?}) -> Promise   leert container, je Eintrag <div class="ext" data-ext="<id>">, ruft bind
BL.ui.ext.on(slot, fn) -> unsub             Ereignis "ext:<slot>" nach add(); der Gastgeber rendert neu
```

| Slot | Gastgeber | Eintragsform |
|---|---|---|
| `heute:rows` | `ov`, unter "Worauf achten" | Zeile (Titel, Untertitel, Chevron, `onTap`) |
| `heute:doors` | `ov`, im Kachel-Raster | Kachel (Eyebrow, Wert, Kontext) |
| `profil:rows` | `pr`, einsortiert nach `group` und `order` in die vier Gruppen von „Mehr“ | Zeile |
| `settings:sections` | `st`: Zeile in der Startliste und Unterseite `section.card[data-panel="ext-<id>"]` | `{id, titel, untertitel?(), html(), bind(el)}` |
| `koerper:plus`, `supplements:plus`, `blutwerte:plus`, `training:plus`, `ernaehrung:plus` | "+"-Sheet des Bereichs | `{label, icon, onTap(root)}` |
| `koerper:erholung:rows` | `pz`, unter dem Erholungs-Wert | Zeile |
| `blutwerte:overflow`, `blutwerte:detail` | `bw`, Kopfmenü und Marker-Detail | `{label, onTap}` bzw. `html` |
| `coach:chips` | `co`, Kontext-Chips | `{label, prompt}` |
| `supplements:heute` | `sp`, Segment "Heute" (Einnahme-Pakete) | `html/bind` |

`BL.nav.register({pane, token, tab, title, wide?, group?, subs?, hub?})` ergänzt `PANES`, `VIEW`, `VIEW_TITLE` und `WIDE` um einen Bereich; `group` ordnet die Zeile in „Mehr“ einer Gruppe zu (`bereiche`, `auswertung`, `daten`, `app`), `subs` nennt die Reiter für die Suche (`[{sub, label}]`), `hub` ist für Stufe B2 vorgesehen. `BL.nav.meta(token)`, `BL.nav.subs(token)` und `BL.nav.tokens()` lesen diese Angaben. Neue Bereiche liegen alle unter „Mehr“ (Tab `profil`), damit das Dock bei vier Plätzen bleibt: `rp` (Token `report`), `ci` (`checkin`), `ex` (`experimente`), `lg` (`longevity`), `bc` (`baselinecheck`), `cl` (`cloud`). Die Hosts `host-<xx>` stehen in `shell/index.html`, die Modulliste `MODULES` in `build/build.mjs`; fehlende Modulordner überspringt der Build. `ALWAYS_ALLOWED` in `isAllowed` hält `einstellungen` und `profil` immer offen. `BL.nav.go(token, opts)` reicht `opts` per `BL.emit("view", token, opts)` weiter, `BL.nav.back()` führt einen Stapel der letzten Tokens (Zurück-Taste: Sheet, dann zurück, dann Heute). `BL.ui.sheet(root, {title, html|node, bind?, onClose})` öffnet ein Sheet im Shadow-Root des Moduls, `BL.ui.toast(text)` zeigt Meldungen für Kerncode.

### Mehrsprachigkeit (`core/15-i18n.js`, `src/i18n/`)

- Sprachen: `de` (Quelle), `en` (Rückfallsprache, geprüft), `es`, `fr`, `it`, `pt-BR`, `nl`, `pl`, `ru`, `tr` (maschinell übersetzt, Status in `src/i18n/status.json`, in den Einstellungen und im Store-Eintrag sichtbar). Gewählt wird "Systemsprache (automatisch)" oder eine feste Sprache (`config/ui.lang`, gespiegelt in `localStorage["bl.lang"]`, damit der Start sie vor dem Store kennt). Nach einem Wechsel lädt die App neu, weil Module ihre Vorlagen nur beim Start rendern.
- Schlüssel: Bestandscode benutzt den deutschen Quelltext selbst als Schlüssel (exakt, Leerraum normalisiert); neuer Code benutzt Namensraum-Schlüssel (`report.title`, `intake.*`, `inj.*`, `remind.*`, `lock.*`, `wb.*`, `lg.*`, `prof.*`, `bc.*`, `fhir.*`). Rückfallkette von `BL.t(key, params, lang?)`: gewählte Sprache, dann `en`, dann `de`, dann der Schlüssel selbst. Platzhalter `{name}`, Plural `{n, plural, one {# Eintrag} other {# Einträge}}` über `Intl.PluralRules`.
- `BL.i18n.apply(root)` übersetzt statische Texte und Attribute (`placeholder`, `aria-label`, `title`, `alt`) im Shadow-Root eines Moduls vor dem Modulskript; `watch(root)` beobachtet nachträglich eingefügten Text. `BL.i18n.num/date/time/rel/dayName` formatieren mit `Intl` in der aktiven Sprache; `BL.i18n.coachLine()` liefert den Satz für den Systemprompt des Coachs.
- Dateien: `src/i18n/<code>.json` (nativ als `www/i18n/<code>.json` nachgeladen, nur aktive Sprache plus `en` und `de`; Artifact: nur `de` und `en` inline), `src/i18n/parts/<namensraum>.<de|en>.json` (Blöcke der einzelnen Funktionen, `build/i18n-merge.mjs` mischt sie hinein), `src/i18n/glossar.md` (Fachbegriffe, Anrede je Sprache), `src/i18n/de.catalog.json` (aus `build/i18n-extract.mjs`). `build/i18n-report.mjs` schreibt die Abdeckung je Sprache und Modul nach `test-results/i18n-report.md`. Der Build bindet für Kyrillisch und Latin-Extended Schriften-Teilmengen ein (nativ und Web).
- Bewusst deutsch geblieben (Rückfall greift): Technik- und Erklärtexte in `data/exvis.js`, Hinweise in `45-plangen.js`, Importer-Prompts, Teile von `tl`, `er`, `pz`. Die Abdeckung misst `build/i18n-report.mjs`.
- Einheiten (`core/16-units.js`, `src/data/units-marker.js`): Anzeige in metrisch oder imperial und bei Glukose in mg/dl oder mmol/l; Speicherung bleibt in der Katalog-Einheit. `BL.units.fmt(kind, wert, {d})`, `conv(kind, wert, von, nach)`. Die Faktoren stimmen mit `34-importer.js` überein.

### Profile (`core/05-profiles.js`)

Jedes Nebenprofil hat eine eigene IndexedDB `baseline__p_<id>`; das Hauptprofil `main` bleibt die Datenbank `baseline`. Die Registry steht in `localStorage["bl.profiles"]` (`[{id, name, erstellt, farbe}]`, `main` immer zuerst, höchstens 8 Profile), das aktive Profil in `bl.profile.active`. `LS`-Schlüssel bekommen in Nebenprofilen das Präfix `p<id>:`; ausgenommen sind `bl.profiles`, `bl.profile.active`, `bl.lang` und `bl.lock`. Ein Wechsel lädt die Seite neu (`BL.emit("profil:wechsel")` kurz vorher), deshalb muss kein Modul das Profil kennen. Gesundheitsdaten-Abruf, Auto-Sync und Billing gibt es nur im Hauptprofil (`BL.profiles.isMain()`); API-Schlüssel und App-Sperre gelten für alle Profile. Dateinamen von Export und Auto-Sicherung tragen das Kürzel (`BL.profiles.fileTag()`). Löschen entfernt Datenbank, Präfix-Schlüssel und Sicherungen des Profils. Im Artifact gibt es keine Profile (`available()` ist `false`).

### Coach: direkt eintragen und Rückgängig (F0, F11)

- Werkzeuge mit `direct:true` und einer Methode `before(input)`, die die betroffenen Dokumentpfade nennt (höchstens 20), schreibt der Coach sofort: `log_day`, `log_meal`, `log_wellbeing`, `log_intake`, `log_injection`, `log_measurement`, `log_set`, `log_session`, `add_note`. `BL.guard.wrapTools` (`33-guardrails.js`) sichert vorher den Zustand der Pfade, führt `execute` aus, berechnet Prüfsummen des Ergebnisses und legt ein Journal in `coach_vorschlaege/<id>` an (`status:"eingetragen"`, `direkt:true`, `vorher`, `nachher`, `bis` = Zeit + 24 Stunden). Die Chat-Karte "Eingetragen" bietet "Rückgängig"; das funktioniert nach einem Neuladen und bis zum Ablauf der 24 Stunden. Rückgängig lehnt ab, wenn ein neuerer Eintrag dieselben Pfade berührt (ausdrückliches Erzwingen möglich); Journal-Einträge älter als 30 Tage werden aufgeräumt. Ist die Sicherung der betroffenen Dokumente größer als 300 KB, entsteht statt eines Direkteintrags ein normaler Vorschlag.
- Nie direkt: Anhänge (Fotos, Dateien im Kontext), Aufrufe über den Connector (`ctx.cloud`) und alles, wenn der Schalter `config/ui.ai.direktEintraege` aus ist. Dann entsteht eine Vorschlagskarte; `execute` läuft erst nach "Übernehmen".
- Reine Vorschläge (`mutates`, nie direkt): `propose_change` und `propose_delete` (nur Allowlist-Collections: befinden, injektionen, sp_log, ernaehrung_log, notizen, koerper_messungen, hc_blutdruck mit Quelle `manuell`, dd_tests, experimente, erinnerungen, `sessions` mit `quick:true`), `propose_experiment`, `propose_report`, `propose_reminder`, dazu die bisherigen `set_config`, `save_training_plan`, Ziele und Import.
- Lesend neu: `get_wellbeing`, `get_intake`, `get_injections`, `get_experiments`, `get_experiment`, `get_longevity`, `get_measurements`, `get_reminders`, `get_notes`. Körperdaten-Werkzeuge (`get_wellbeing`, `get_longevity`, `get_measurements`) liefern nur mit dem Körperdaten-Schalter der KI-Einwilligung.
- Alle Eingaben prüft eine Tabelle `VALIDATE` am Ende von `41-tools-write.js` (Datum nicht in der Zukunft, Skalen, Aufzählungen) sowohl vor dem Direkteintrag als auch vor dem Vorschlag.
- Der Connector (`server/`) kennt dieselben Schreib-Werkzeuge nur als Vorschlag: `propose_entry({tool, input})` mit einer Auswahl der `log_*`-Namen. Ein Drift-Test stellt sicher, dass jedes Werkzeug mit `direct:true` im Auswahlfeld von `propose_entry` steht.

### Sperre und Verschlüsselung (F4)

- `BL.lock` (`36-lock.js`): Wege zum Entsperren sind die Biometrie mit Geräte-PIN-Rückfall im selben Systemdialog (`allowDeviceCredential:true`) und eine eigene App-PIN (4 bis 8 Ziffern, nur als PBKDF2-SHA-256-Hash mit 100.000 Runden und 16-Byte-Salz in `BL.secure`). `shell/boot.js` ruft `BL.lock.gate()`, bevor irgendein Inhalt erscheint; das Overlay `#bl-lock` liegt im Light DOM, App und Dock sind währenddessen `inert`. Sperre nach 0, 1, 5 oder 15 Minuten im Hintergrund. Ab fünf falschen PINs wächst die Wartezeit; nach zehn bleibt nur der Notausgang (zweistufig, mit optionaler verschlüsselter Sicherung über das hinterlegte Sicherungs-Passwort, dann Löschen aller Daten). Zustand in `localStorage["bl.lock"]` (`enabled`, `methode`, `timeoutMin`, `verbergen`, `fails`), die PIN selbst nie dort. Die App erhält keine biometrischen Daten, nur das Ergebnis des Systemdialogs.
- "Inhalte verbergen" (Standard aus) setzt `FLAG_SECURE` über `Cap.PrivacyScreen` und blockiert damit auch Bildschirmfotos und die Vorschau in der App-Übersicht. `core/95-files.js` schaltet es vor Kamera, Dateiwahl und Teilen-Dialog kurz ab (`pauseSecure`/`resumeSecure`).
- `BL.crypto` (`91-crypto.js`): WebCrypto, PBKDF2-HMAC-SHA-256 mit 600.000 Iterationen und 16-Byte-Salz, AES-GCM-256 mit 96-Bit-IV und 128-Bit-Tag; die Kopfwerte sind als zusätzlich authentifizierte Daten gebunden. Vor der Verschlüsselung wird mit gzip komprimiert, wenn die Laufzeit es kann. Passwort mindestens 8 Zeichen, Unicode NFKC normalisiert. Dateiformat (JSON, Kopf im Klartext): `{format:"baseline-export-enc", version:1, exportedAt, app, kdf:{name, hash, iterations, salt}, cipher:{name, iv, tagLength}, komprimiert, data}`. Der Klartext ist das unveränderte `baseline-export`-JSON. Fehlercodes: `bad_password` (Passwort falsch oder Datei verändert), `bad_format`, `unsupported`. Argon2 (speicherhart) gibt es in WebCrypto nicht; die Stärke hängt deshalb an der Länge des Passworts, und das steht so in der App und in der Datenschutzerklärung.
- Auto-Sicherung nutzt das Sicherungs-Passwort aus `BL.secure` (`bl.backup.pw`), wenn gesetzt; ältere Klartext-Sicherungen desselben Profils werden nach einer verschlüsselten gelöscht.

### Erinnerungen (`core/75-notify.js`)

Lokale Benachrichtigungen über `Cap.LocalNotifications`, Kanal `baseline`. Jede Benachrichtigung trägt `isExactNotification:false`, weil das Plugin ab Version 8.3 sonst die Systemeinstellung "Alarme & Erinnerungen" öffnet; die Zustellung weicht bis etwa 10 Minuten ab, und die Einstellungen sagen das. Kennungen sind ein 31-Bit-Hash aus Profil, Erinnerung und Wochentag (täglich = Tag 0), Capacitor zählt Wochentage mit 1 = Sonntag. Texte bleiben allgemein (Sperrbildschirm). Tippen auf eine Benachrichtigung öffnet den Bereich `extra.ziel` über `BL.nav.go`. Neu geplant wird beim Start (`app:ready`) und nach jeder Änderung; nach einem Neustart des Geräts stellt das Plugin sie über `RECEIVE_BOOT_COMPLETED` wieder her. Der Bluttest-Termin ergibt sich aus der letzten Messung plus dem Intervall aus `config/bluttest`. Im Browser und im Artifact meldet `available()` `false`; Tests nutzen `setMock()`.

### Arzt-Report, FHIR und Statistik

- `BL.report` (`86-report.js`): `collect` liest nur lokale Daten und liefert die Abschnitte Stammdaten (nur auf Wunsch), Medikation, Injektionen, Blutwerte mit Verlaufsgrafik je auffälligem Marker, Vitalwerte, Training, Befinden, Ereignisse und Fragen; `html` erzeugt ein helles A4-Druckdokument mit Inline-CSS und SVG ohne Skripte; `create` legt nur Metadaten in `reports/<id>` ab. Die Sprache des Reports ist unabhängig von der App-Sprache (Schlüssel `report.*`). PDF: nativ `Cap.PdfGenerator.fromData` und dann `BL.files.saveBase64` (Teilen-Dialog), im Browser neues Fenster mit Druckdialog, im Artifact HTML-Datei. Die Fußzeile lautet sinngemäß "Selbst erfasste Daten, keine ärztliche Bewertung". Die einzige KI-Funktion `fragenKI` formuliert höchstens acht Fragen an die Ärztin oder den Arzt (keine Empfehlungen, keine Diagnosen), als "von der KI formuliert" gekennzeichnet; sie sendet Reportdaten nur dann an den KI-Anbieter, wenn der Nutzer "Fragen von der KI vorschlagen lassen" auslöst.
- `BL.fhir` (`87-fhir.js`): `bundle({von, bis, stammdaten})` erzeugt ein R4-`Bundle` vom Typ `collection` mit `Observation` (UCUM-Einheiten; LOINC nur für geprüfte Codes, sonst `text` und lokales System), `MedicationStatement` und `MedicationAdministration`. Die Datei entsteht lokal und wird nur geteilt, wenn der Nutzer es auslöst.
- `BL.stats` (`88-stats.js`): rein funktional und deterministisch (Zufall nur über `mulberry32` mit festem Startwert). `effect` vergleicht zwei Zeiträume (Mittelwert-Differenz, Hedges g, 95-%-Konfidenzintervall per Bootstrap mit 2000 Ziehungen), `spearman` rechnet Rangkorrelationen ab n = 10, `lagged` verschiebt Reihen um Tage, `mehrfachtest(k)` warnt vor Zufallstreffern. Unter 7 Werten je Fenster wird nur "zu wenig Daten" gemeldet. Die Statistik beschreibt Daten, sie belegt keine Ursache.

### Longevity und Health Connect (F6)

Neue lesbare Typen: `vo2Max`, `bloodGlucose`, `height` (Berechtigungen `READ_VO2_MAX`, `READ_BLOOD_GLUCOSE`, `READ_HEIGHT`). Mapping in `71-health-map.js`: Typ `VO2max` und `Größe` in `hc_tage`, die Glukose in `hc_glukose/<datum>` mit Kennzahlen (Mittel, SD, CV, Zeit im Zielbereich 70 bis 180 und 70 bis 140 mg/dl, GMI nach der Formel 3,31 + 0,02392 mal Mittel). Manuelle Werte (`quelle:"manuell"`) löscht "Alles neu einlesen" nie, und ein Gerätewert überschreibt einen manuellen Wert desselben Tages nicht. `BL.vo2` (`data/vo2max.js`) schätzt VO2max (Cooper 12 Minuten, Uth-Formel, Rockport) und ordnet über eine veröffentlichte Perzentil-Tabelle ein (Quelle im Kommentar; ohne Quelle oder Geschlecht gibt es kein Perzentil). Körperzusammensetzung ohne Health Connect: `koerper_messungen`, weil das Plugin Magermasse, Knochen- und Wassermasse nicht liefert. Die Einordnung heißt in der Oberfläche "Einordnung nach Normtabelle (Quelle)".

### Billing (vorbereitet, nicht aktiv)

`BL.billing` (`81-billing.js`) enthält nur Produkt-ID-Konstanten (`app.baselinehealth.premium.monat`, `app.baselinehealth.premium.jahr`) und eine Schicht über `window.Cap.NativePurchases`, falls das Plugin vorhanden ist; ohne Plugin liefern `buy` und `restore` `{ok:false, grund:"nicht verfügbar"}`, und die Premium-Knöpfe bleiben unsichtbar. Das Plugin `@capgo/native-purchases` ist nicht installiert, das Manifest enthält keine `BILLING`-Berechtigung. Die Aktivierung beschreibt `docs/RELEASE.md`, Abschnitt "Play Billing aktivieren". Entitlements schreibt ausschließlich `BL.premium.setEntitlements`; der Kaufstatus kommt nie aus einer Importdatei.

### Datenvertrag für ein späteres Widget (nicht implementiert)

Ein Android-Widget braucht Kotlin (`AppWidgetProvider`, `RemoteViews`) und eine eigene Plugin-Brücke; das ist in Stufe 2 nicht enthalten. Vorgesehener Vertrag: `BL.widget.publish({erholung, schlaf_h, training_woche, stand})` schreibt in `Preferences` unter `bl.widget`, und das Widget liest nur diese Zeile. Diese Funktion gibt es nicht.

## Baseline Cloud (Kurzfassung)

Die Cloud ist optional und standardmäßig aus; ohne Einwilligung verlässt nichts das Gerät. Das Gerät bleibt die Quelle der Wahrheit: Die App führt ihre Coach-Werkzeuge lokal aus und lädt die fertigen Ausgaben (den Tool-Cache) als Ganzes mit `PUT /api/cache` hoch; der Server hat kein Rohdaten-Archiv. Claude und ChatGPT lesen diese Zusammenfassungen über einen Remote-MCP-Server (`/mcp`) mit den Berechtigungen `baseline.read` und `baseline.propose`; ihre Vorschläge landen als Karten mit Herkunft "cloud" in `coach_vorschlaege` und gelten erst nach "Übernehmen" in der App. Die App selbst meldet sich per OAuth (PKCE) für die Ressource `/api` mit dem Recht `baseline.sync` an, Tokens liegen in `BL.secure`. Aufbau, Sync-Modell, Einrichtung und Betrieb: `docs/CLOUD.md`; Schnittstelle im Detail: `server/README.md`.

## MDR-Regelkasten

Baseline ist ein Wellness- und Informationsprodukt, kein Medizinprodukt. Maßstab ist die Zweckbestimmung in Texten, Store-Eintrag und Oberfläche (MDCG 2019-11 Rev. 1: Speichern, Archivieren, einfache Suche und Darstellung von Daten sowie allgemeine Wellness-Anwendungen ohne medizinische Aussagen sind kein Medizinprodukt; Software, die Informationen für diagnostische oder therapeutische Entscheidungen liefert oder physiologische Prozesse überwacht, ist eines). Für jeden neuen Text in App, Report, Coach-Werkzeugen und Store gilt:

- Keine Diagnose-, Krankheits- oder Therapiebegriffe als Aussage über den Nutzer; keine Risikowahrscheinlichkeiten; keine Dosierungs- oder Behandlungsempfehlungen.
- Erlaubt sind Messwerte, Referenzbereiche (Laborangabe oder allgemeiner Richtwert mit Quelle), Trends, Mittelwerte, Perzentile als "Einordnung nach Normtabelle (Quelle)", Fragen an die Ärztin oder den Arzt (keine Empfehlungen) und die Zeile "Selbst erfasste Daten, keine ärztliche Bewertung".
- Experimente werten Zusammenhänge statistisch aus, ohne klinische Deutung ("Effekt auf Messreihe X", nie "verbessert deine Gesundheit").
- Blutzucker erscheint nur als eigene Kurve und Kennzahlen, ohne Dosierungs- oder Therapiehinweise.
- Die Guardrail-Regeln in `src/data/guardrails-config.js` bleiben verbindlich; der Coach nennt Arztvorbehalt und Notfallnummern.
- Aniva erscheint nur als gekennzeichneter Empfehlungslink (`BL.LINKS.aniva`) mit Werbehinweis.

## Erweiterungen 1.6

- **Prüfung unvollständiger Ernährungstage** (`core/79-er-check.js`, `BL.erCheck`): bewertet die letzten Tage gegen die Vorlage und den Soll-Wert (ganzzahlig, 70 %-Schwelle), zeigt eine Sammelkarte im Slot `heute:rows` und schreibt `auswerten:false` und `geprueft` ins Tagesdokument. Statistik (`88-stats.js`), Auto-Füllen (`78-autofill.js`) und `get_nutrition` überspringen nicht ausgewertete Tage.
- **Tag verschieben** (`modules/er`): Datum im Bearbeiten-Dialog frei; Umzug schreibt den Zieltag, löscht den alten und sperrt ihn per `BL.autofill.block`.
- **Schlafdauer auf Heute** (`core/76-sleep-ui.js`): `config/schlaf.dauer_quelle` (`geraet` oder `puls`); Snapshot-Version 4 trägt `dauer_puls_min`, `puls_eingeschraenkt`, `puls_datum`.
- **Messung löschen** (`BL.measure.remove`, `core/89-ext-longevity.js`).
- **Übergabe an Claude** (`core/93-handoff.js`): Der Link trägt immer nur die Kurzfrage, nie die Zusammenfassung.
- **Bon-Parser** (`core/47-receipt.js`): Zeilenform `POSQ`, Rabattzeilen `RAB` (nur `lidl_bon`).
- **Aufnahme-Seite** (`cam/`): eigene statische Seite (Progress Cam) ohne Konto, Tracking oder Upload; fotografierte Bilder bleiben im Browser des Handys. Die App verlinkt sie nur, wenn `store/owner.json` eine https-Adresse (`camUrl`) enthält (`BL.LINKS.cam`, Platzhalter `__BL_CAM_URL__` im Build). Deploy: `docs/RELEASE.md` Abschnitt 11. Tests: `npm run test:cam`.

## Erweiterungen 1.7

- **Konfiguration `dock`** (`core/20-config.js`, Schema 2 von `config/ui`): 0 bis 3 Schlüssel aus `training, koerper, ernaehrung, supplements, blutwerte, ziele`. Heute und Coach stehen fest im Dock, die Plätze dazwischen füllt `dock`. `dockKeys` liest `cfg.dock` (nur sichtbare, dock-fähige Bereiche; ausgeblendete bleiben in `dock` und kehren zurück, nichts rückt nach). Eine Änderung von `dock` zählt als Layout-Änderung (Preset wird `custom`). `upgradeSaved` migriert Schema 1: ohne `dock` bei benanntem Preset das Preset-Dock, sonst das bisherige Dock; ein gespeichertes Label „Supplements“ (alter Standardname) wird „Supps & Meds“. `get_config` und `set_config` (`core/40-tools.js`) führen `dock`, `SCHEMA_TEXT` beschreibt es dem Coach; `server/src/tools/defs.json` wird mit `npm --prefix server run defs` erzeugt.
- **Suche** (`core/63-search.js`, `BL.search`): Overlay `#bl-search` im Light-DOM, Index bei jedem Öffnen neu aus `BL.nav` (Titel, Reiter über `BL.nav.subs`), `BL.ui.settingsIndex()` (Einstellungsseiten), den „+“-Slots der Bereiche (`<x>:plus`, `blutwerte:overflow`), einer festen Tabelle `FIXED_PLUS`, `BL.goals.list` und `BL.experiments.list`. Normalisierung ohne Umlaute und Akzente, Ranking Titelanfang vor Titelwort vor Teilstring vor Synonym vor Untertitel, höchstens sechs Treffer je Gruppe. Synonyme in `src/i18n/parts/such.*.json`. Öffner: Lupe `#ab-suche` in der App-Bar, Taste `/` außerhalb von Eingabefeldern, Suchzeile in „Mehr“. Die Suche öffnet nicht bei aktiver Sperre.
- **Einstellungen** (`core/62-ui.js`, `core/63-settings-ext.js`): `ST_GROUPS` und `ST_PAGES` (mit `g`, `order`, `terms`) beschreiben vier Gruppen mit 13 Zeilen; `BL.ui.settingsIndex()` liefert sie der Suche; `ALIAS` hält die alten Sprungziele gültig; `show(k, {scrollTo})`. Erweiterungen melden sich über `settings:sections` mit `group`, `order`, `terms`. `63-settings-ext.js` baut die Seiten „Anzeige im Training“ und „Auto-Füllen“.
- **Mehr** (`modules/pr`): Suchzeile, Profilkarte, vier Gruppen; Zeilen aus `profil:rows` ordnen sich nach `group` oder `GROUP_OF` ein, leere Gruppen sind versteckt.
- **Supps & Meds heute** (`core/77-ext-log.js`): Karte mit einem Chip je Paket; Trainingspakete erscheinen mit Dokument, offener Einheit oder Auto-Füllen. Fokus kehrt nach dem Schließen des Tages-Blatts auf den Chip zurück.
- **Name:** Anzeigename „Supps & Meds“ (`module.supplements`, alle zehn Sprachen); der Schlüssel `supplements` bleibt.

## Erweiterungen 1.8

Bereich „Haut & Pflege“ (Schlüssel `pflege`, Pane `pf`, Dock-Kurzname „Pflege“); Plan `docs/PLAN-1.8-PFLEGE.md`, Stand der Pakete in `docs/INTEGRATION.md`.

- **Collections** (alle in `KNOWN` von `artifact/core/12-store-artifact.js`, Nutzerdaten):

| Collection | Inhalt | Schreiber |
|---|---|---|
| `pf_produkte` | Name, Marke, Typ, Körperstellen, INCI-Liste, `inci_quelle`, `rx`, Status, Vorschaubild (≤ 12 KB), Notiz, `quelle` | Modul `pf`, Importer (`imCommitPf`) |
| `pf_img` | Hauptbild je Produkt (Data-URL, ≤ 240 KB); fehlt im Auto-Backup ohne Fotos (`90-backup.js`) | Modul `pf` |
| `pf_routinen` | Name, Schritte (Produkt oder Text, optional `zahl` {label, min, max, richtung, ampel}), Rhythmus (`taeglich`, `wochentage`, `intervall`, `ereignis`), `seit`, `aktiv`, Erinnerung | Modul `pf` |
| `pf_log` | ein Dokument je Tag, Routine und Slot: `schritte`, `werte` (Zahlen-Schritte, optional), `uebersprungen`, `quelle` | `BL.care.log`, `skip` |

- **`BL.care`** (`core/82-care.js`): reine Funktionen für Normalisierung (`normProdukt`, `normRoutine`), Fälligkeit (`isDue`, `dueList`, `dayStatus`, `calcCells`; `ctx.logs` nötig für „ab letzter Erledigung“ und „Bedarf“), Log (`log`, `skip`, `reset`), Laden und Beobachten (`loadAll`, `watch`), Speichern (`saveProdukt`, `removeProdukt`, `saveRoutine`, `removeRoutine`) und das Tages-Blatt `openDaySheet`. Das Ereignis `care` meldet jede Schreibänderung.
- **`BL.util.day`** (`core/08-util-day.js`): `ymd`, `isYmd`, `addDays`, `dayDiff`, `isoWeekday`, `atMs`, `slugify`, `msToMidnight`. `77-ext-log.js` nutzt sie; `78-autofill.js` hat noch eigene Hilfen.
- **`BL.ui.chipCard`** (`core/65-chipcard.js`): gemeinsame Chip-Karte mit Fokus-Rückgabe (Nachfassen 0/120/400/900 ms) für „Supps & Meds heute“ und „Haut & Pflege heute“.
- **Slots:** `pflege:plus` („+“-Blatt), `pflege:heute` und `pflege:rows` (Erweiterungen im Bereich), `heute:rows` (Karte, `core/83-care-ext.js`, order 46), `profil:rows` (Zeile in Mehr, order 15). Der Erinnerungstyp `pflege` (Ziel `pflege:heute`) liegt in `75-notify.js`.
- **Konfiguration:** `pflege` ist Kernmodul in `DEFAULT_MODULES` (hinter `supplements`), dockfähig, in allen Presets; `upgradeSaved` fügt es sichtbar und ohne Dock-Platz ein.
- **Import:** Art `pf_produkte` in `BL.importer` (`imPf`, `imCommitPf`, `startPf`) und in `propose_import` (Werkzeugdefinitionen: `npm --prefix server run defs`).
- **Datenschutz:** Pflegedaten bleiben lokal; keine Cloud-Synchronisierung, kein Snapshot, keine Coach-Sicht. Nur das Etikettenfoto geht beim Einlesen an den gewählten KI-Anbieter. Die App bewertet Inhaltsstoffe nicht (MDR-Regelkasten).

## Erweiterungen 1.9

Menü B2 (Plan `docs/PLAN-1.9-MENUE-B2.md`, Stand der Pakete in `docs/INTEGRATION.md` „Menü B2 1.9“).

- **Hosts im Panel:** `host-km` (`data-panel-host="pz:masse"`, Modul `km` im Körper-Reiter Maße) und `host-rp` (`bw:report`, Modul `rp` im Blutwerte-Reiter Report), Muster `host-hc` = `pz:daten`. Die Tokens `koerpermasse` und `report` bleiben eigenständig gültig.
- **Reiter:** Körper = Erholung · Schlaf · Maße · Daten (Pulszonen als Karte `#zonenCard` in Erholung, Token `koerper:zonen`); Blutwerte = Werte · Altersuhren · Report. `SUBS` in `core/60-nav.js` führt sie für die Suche (Blutwerte mit Schlüsseln `bw.tab.*`).
- **`hub`:** `BL.nav.register(..., {hub:"koerper"})` (Check-in, EEG, Körpermaße). „Mehr“ (`modules/pr/script.js`) blendet Zeilen aus, deren Ziel `BL.nav.meta(token).hub` hat; die Tokens bleiben gültig.
- **Umleitung:** `einstellungen:gesund` und `gesundheit` leiten auf den Token `abruf`; Auto-Abruf und Zeitraum liegen in `#hcAbrufBox` (Menü von `hc`). Sicherung (Export, Import, Auto-Backup) nur im Bereich `import`; „Daten & Sicherung“ verweist darauf.
- **Slots:** `ernaehrung:plan:rows` (Host `#planExt` im Plan-Reiter, Ernährungsprofil aus `46-nutrigen.js`), `ernaehrung:einkauf:quellen` (Quellen-Blatt von „Einkauf oder Bon einlesen“; KI-Sitzung und Bon-PDF aus `47-receipt.js`). Der Eintrag `einkauf` in `ernaehrung:plus` liegt im Kern (`93-handoff.js`), weil Modulskripte erst beim ersten Öffnen starten und die Suche ihn früher braucht. Körper-„+“ hat fünf Einträge.
- **Heute einklappbar:** `BL.ui.fold` (`core/66-fold.js`; `scan`, `state`, `set`). Zustand nur in `localStorage` `bl.ov.fold` (kein `config`-Schreiben, kein Neuzeichnen); `BL.ui.chipCard` und die Sammelkarte Ernährung nutzen es über `data-fold`.
- **Eintrittsanimation:** Karten in `.ext` (Erweiterungen) animieren nicht (`components.css`); sie entstehen spät und mehrfach.
- **Pflege-Import:** Das Ziel-Produkt (`imPfZielNow` in `34-importer.js`) gilt nur für den Coach-Lauf aus dem Produkt-Blatt. **Postfach:** `refreshRow()` aktualisiert den Knopf an Ort und Stelle (Ereignis `profil:zeile`).

### Gewichtsstufen automatisch (`core/84-tl-stufen.js`)
`BL.tlStufen` ist reine Logik ohne Oberfläche. Katalogfelder: `stack`, `addon`, `step`, `base`, `max`, `device`, `stufenQ` (`hand`, `coach`, `frage`; fehlt bei Vorgabe oder Altbestand), `stufenG` (Gruppe); `config/plan.stufen = {fragen, g:{Schlüssel:{fest, nein, gefragt, spaeter, still, log}}}`. Die Schätzung läuft live aus den Einheiten und wird nie gespeichert; ein übernommener Vorschlag (`tg`) zählt nicht als Beleg, ein getipptes Gewicht schon. Rangfolge: eingetragen > Schätzung > Vorgabe > 2,5-kg-Raster. Einziger Schreiber des Plans ist `BL.tl.stufenSetzen` (Trainingsmodul); das Coach-Werkzeug `propose_geraetestufen` (`41-tools-write.js`) schreibt darüber, ohne laufendes Modul direkt in `config/plan`. Rücksicherung (`behalten`) und tl-pend (`abgleich`) erhalten Stufen. Frage und Karte nie während einer offenen Einheit (E4); „Anderes Studio“ nimmt stille Änderungen der Einheit zurück (GL-9).

### Design 2.0 „Tagesuhr“ (Stufe D1)

Plan: `docs/PLAN-2.0-DESIGN-D1.md`, Entwurf: `docs/design-2.0/entwurf-tagesuhr.dc.html`, Stand und Abweichungen: `docs/design-2.0/FORTSCHRITT.md`, Funde für D3/D4: `docs/design-2.0/FUNDE.md`. D1 baut nur das Fundament; kein Bildschirm ist umgebaut.

- **Tokens (`shell/theme.css`).** Neue Rollen `--gr --sf --sf2 --ink --mu --tr --night --sun --ok --dv --crit --old` (plus Hilfen `--old-t --night-t --night2 --nightl --okl --tr2 --*-ink`). Dunkel steht in `:root` (Vorgabe), Hell in `:root[data-theme="light"]`. Die alten Namen (`--paper --surface --g1 --line --accent --mint --amber --coral` und alle Aliase) bleiben und zeigen auf die neuen Werte. Das Punktraster entfällt. Typo-Skala: `--t-say` (Antwort-Satz), `--t-big` (Großzahl), `--t-h1`, `--t-h2`, `--t-body`, `--t-small`, `--t-label`; Radien `--r-card`, `--r-btn`, `--r-pill`. Schriften: Anzeige „Bricolage Grotesque“ (`--f-disp`, 700 und 800), Text „Instrument Sans“ (`--f-ui`, 400 bis 700), `--f-mono` nur für Code. Inter bleibt als Rückfall (Kyrillisch).
- **Schriften im Build.** `build/build.mjs` (`buildFonts`, `fontsInline`) bindet die @fontsource-Pakete `bricolage-grotesque` und `instrument-sans` ein: Web mit latin und latin-ext als Dateien, Artifact mit latin inline. Lizenz (OFL-1.1) in `build/licenses.mjs`.
- **Thema (`core/17-theme.js`).** `BL.theme.get/set/effective/apply`, Wahl „dark“ (Vorgabe), „light“ (Vorschau bis D4), „system“. Wahrheit ist `config/ui.theme` (Validierung in `20-config.js`, bleibt beim Zurücksetzen), Zwischenspeicher `localStorage["bl.theme"]` (geräteweit, `LS_GLOBAL`). Das Skript `THEME_BOOT` im Seitenkopf (`build.mjs`) setzt `data-theme` vor dem ersten Zeichnen. Ereignis `theme`. Nativ setzt `apply()` Stil und Farbe der Statusleiste. Einstellung: Darstellung -> Thema (`modules/st`). Sicherung: `config/ui.theme` steht im Export; der Import einer Sicherung mit Thema übernimmt es sofort, eine Sicherung ohne Thema (vor D1) lässt das Thema des Geräts stehen. „Alles löschen“ lässt `bl.theme` stehen (wie die Sprache). (Gemessen in der D1-Abnahme.)
- **Kontrast (`build/contrast.mjs`, `npm run contrast`).** Löst die Tokens beider Themen auf und prüft alle Text/Grund-Paare (4,5:1, Grafik 3:1). Hell weicht für `--ok` und `--dv` leicht vom Plan ab (Kontrast).
- **Bauteile.** CSS `bl2-*` am Ende von `shell/components.css` (nur neue Tokens). Die Tagesuhr ist `BL.ui.dial(opts)` / `BL.ui.dialHtml(opts)` in `core/62-ui.js` (Bögen, Marken als Tasten mit `aria-label` und 44 px Trefferfläche, Jetzt-Punkt, Mitte, Zustand „Daten alt“); die Rechnung steht getrennt in `core/61-dial-math.js` (`BL.dialMath`: Winkel, Bögen über Mitternacht, Pfade, Prozentlage). Die übrigen Bauteile liefert `BL.ui.v2` (`core/63-ui-v2.js`): `next, row, cmp, hint, tabs, dock, btn, acts, rings, fold, old`. Texte: Namensraum `ui2.*`.
- **Musterseite.** Modul `dm` (Token `design-muster`, registriert in `core/96-design-muster.js`): zeigt alle zwölf Bauteile mit erfundenen Daten in Dunkel und Hell. Erreichbar nur über die Suche (`AREA_TOKENS` in `63-search.js`) und Einstellungen -> Über Baseline; nicht in „Mehr“, nicht im Dock. Die Tokens beider Themen stehen in `modules/dm/style.css` noch einmal je Fläche (ein Unit-Test vergleicht sie mit `theme.css`).
- **Tests.** `test/unit/design2.spec.mjs` (Rechnung, Tokens, Kontrast, Thema, i18n, Schriften), `test/e2e/design2.spec.mjs` (Thema ohne Aufblitzen, Musterseite, Tagesuhr, Tastatur), `test/e2e/design2-shots.spec.mjs` (Bildschirmfotos, nur mit `BL_SHOTS=vorher|nachher`).

## Tests

Playwright (Chromium headless) gegen den Web-Build. Ausgabeordner pro Lauf: `BL_WWW`, Port: `BL_PORT`. Beispieldaten: `test/fixtures/export-sample.json` (synthetisch, "Testperson", erzeugt von `test/fixtures/make-sample.mjs`, reproduzierbar per Seed, `npm run fixtures`). Echte Daten nur zur Laufzeit über `BL_REAL_EXPORT=<Pfad> npx playwright test test/e2e/backup.spec.mjs`; der Test gibt ausschließlich Zählungen aus. Die Stufe-2-Specs und ihre Reihenfolge stehen in `docs/TESTPLAN.md`; der Server hat eigene Tests (`npm run cloud:test`).

## Pfad für einen Eingriff in das Health-Plugin (Kotlin-Fork)

`@capgo/capacitor-health` ist ein Einzelanbieter-Plugin. Zeigt sich auf echten Geräten ein Fehler, den das Plugin nicht behebt (Lesen, Paginierung, Typabbildung), gibt es zwei Wege:

1. Kleiner Eingriff: `patch-package` (Entwicklungsabhängigkeit hinzufügen, `postinstall: patch-package`), Änderung in `node_modules/@capgo/capacitor-health/android/src/main/java/app/capgo/plugin/health/HealthManager.kt` (Lesen und Umwandeln) bzw. `HealthPlugin.kt` (Brücke zu JavaScript), Patch unter `patches/` committen.
2. Eigene Kopie: `node_modules/@capgo/capacitor-health` nach `native/capacitor-health/` kopieren, in `package.json` auf `"@capgo/capacitor-health": "file:native/capacitor-health"` umstellen, `npm install`, `npx cap sync`. Die Kotlin-Quellen liegen unter `android/src/main/java/app/capgo/plugin/health/` (`HealthPlugin.kt`, `HealthManager.kt`, `HealthDataType.kt`, `WorkoutType.kt`, `PermissionsRationaleActivity.kt`), Plugin-Manifest und Gradle-Datei (Kotlin 2.4.21, AGP 8.13.0) bleiben die Grundlage. Die Lizenz ist MPL-2.0: geänderte Dateien müssen unter MPL-2.0 weitergegeben werden und der Quelltext dieser Dateien muss auf Anfrage verfügbar sein (Lizenzhinweis in `licenses.html` beibehalten).

Die JavaScript-Seite (`core/70-health.js`, `71-health-map.js`) spricht das Plugin nur über `Health.readSamples`, `checkAuthorization`, `requestAuthorization`, `isAvailable` und `openHealthConnectSettings` an. Ein Fork ändert deshalb nur die Kotlin-Seite.
