# Artifact-Ziel (`BL_TARGET=artifact`)

Dieselben Quellen, die die App bauen, erzeugen auch eine Seite für ein Claude-Artifact. Ein Build-Schalter mischt die Dateien aus `src/artifact/**` in die Kernschicht und tauscht vier Unterbauten aus: Datenspeicher, KI, Gesundheitsdaten und Dateien. Module, Vorlagen und Styles bleiben gleich. Der native Build (`npm run build`) ändert sich dadurch nicht.

## Bauen

```
npm run build:artifact              # check + BL_TARGET=artifact node build/build.mjs
BL_FONTS=google npm run build:artifact   # Notfallschalter: Google-Fonts-Link statt Inline-Schriften (nur wenn data:-Schriften im Viewer nicht laden)
```

Ausgabe in `www-artifact/` (ignoriert):

| Datei | Zweck |
|---|---|
| `artifact.html` | Fragment zum Veröffentlichen: beginnt mit `<title>Baseline</title>` und `<meta name="claude:viewport-fit-sides" content="cover">`, dann `<style>` (Schriften als `data:font/woff2`), Markup und Skripte. Kein Skelett, kein `<body>`. Größe: Testgrenze = hartes Limit des Viewers, 16 MB (16.000.000 Byte, `test/artifact/build.spec.mjs`); Stand 07.11.2026 ca. 4,3 MB. |
| `index.html` | Test- und Vorschaudatei: Skelett des Viewers (aus `build/legacy.json`, erster Abschnitt bis `<body>`) plus Fragment plus `</body></html>`. |

Der Build prüft am Ende selbst, dass das Fragment `window.claude.use("db")` enthält und weder `<script src`, `<link`, `fonts.googleapis` noch `native.js`.

## Aufbau

```
src/artifact/core/12-store-artifact.js   Backend "artifact" (db) hinter der Oberfläche von 11-store-local.js, BL.storeAdmin über die feste Liste KNOWN
src/artifact/core/36-ai-sample.js        Anbieter "sample" (Claude über das Konto des Betrachters) über den Erweiterungspunkt aiExtra
src/artifact/core/72-health-artifact.js  Google-Health-Connector als Unterbau von BL.health (nur lesen), Hauttemperatur als zusätzlicher Typ
src/artifact/core/73-bp-drive-artifact.js  Blutdruck aus Google Drive (Health-Sync-CSV, Server „Google Drive“: search_files, download_file_content), BL.health.bpDrive
src/artifact/core/96-files-artifact.js   Speichern über downloads, Links über Anker-Klick
src/artifact/data/guardrails-artifact.js Texte und Endpunkt der Einwilligung für "sample"
```

Die Dateien aus `src/artifact/core/` laufen in derselben Funktion wie `src/core/` und werden nach Dateinamen-Nummer einsortiert (12, 36, 72, 73, 96). Zusätzlich kennt der Kern vier schmale Haken, die im nativen Build wirkungslos sind: `aiExtra` in `30-ai.js`, die Endpunkt- und Anbietertexte als Daten in `33-guardrails.js`, `H.useBackend` in `70-health.js` und der Ersetzen-Schutz in `90-backup.js`. `BL.target` (`"app"` oder `"artifact"`) steht in `00-head.js`.

`check.mjs` behandelt `src/artifact/**` und `www-artifact/` als erlaubten Artifact-Code; überall sonst bleiben `window.claude`, `claude.ai`, „Connector“ und „Claude-Konto“ verboten.

### Abbildung der Laufzeit

| Bereich | Native App | Artifact |
|---|---|---|
| Datenspeicher | IndexedDB (`local`) | `db`-Capability; Wrapper ergänzt `forEach`, flaches `update`, Operator-Kurzformen, `limit(0)`, begrenzte Gleichzeitigkeit (8), ein Wiederholungsversuch bei `unavailable`/`resource_exhausted`, je Dokument nacheinander schreiben |
| KI | Anthropic oder eigener Endpunkt, API-Schlüssel | `sample` über das Konto des Betrachters; keine Schlüsselfelder; Werkzeugschleife läuft innerhalb von `sample`; PDF geht nicht, Bilder nur wenn `sample.limits().images` existiert |
| Gesundheitsdaten | Health Connect / HealthKit | `mcp` (Google Health, nur lesen), Quelle `google-health`, Priorität 4; Blutdruck zusätzlich aus Google Drive (Server „Google Drive“); Auto-Sync standardmäßig an (Start nach 3 s, Rückkehr zur Seite, höchstens 1× pro Stunde, kein Freigabe-Dialog) |
| Dateien speichern | Teilen-Menü / Download | `downloads.save` (der Betrachter bestätigt) |
| Links | Browser-Plugin | Anker mit `target="_blank"` |
| Dateien wählen, Fotos | FilePicker, Kamera | `<input type="file">` (unverändert) |

### Pflegeregel: neue Collection

Die `db`-Capability kennt keine Liste der Collections. `BL.storeAdmin.listCollections()` (Export, „Alles löschen“, Erststart-Erkennung) arbeitet im Artifact mit der festen Liste `KNOWN` am Anfang von `src/artifact/core/12-store-artifact.js`. **Wer eine neue Collection einführt, trägt sie dort ein**, sonst fehlt sie im Export und wird bei „Alles löschen“ nicht entfernt.

### Verhältnis zum täglichen Cloud-Job

Ein Job (täglich 11:35 Europe/Berlin) schreibt `hc_tage`, `hc_schlaf`, `hc_status/letzter_abruf` und `snapshot/aktuell` in dieselbe Datenbank. Er liest die Skripte `build_snapshot.py` und `import_gh.py` als Dateien dieses Artifacts, sie müssen also dort bleiben. Die App schreibt dieselben Dokument-IDs und Felder (Quelle `google-health`, `prio` 4, Schlaf-`src` `google`), es entstehen keine Dubletten. Der Job läuft unverändert weiter; mit dem Auto-Sync der Seite (höchstens stündlich) schreiben beide dieselben IDs mit denselben Feldern. Den Snapshot im Format des Jobs ersetzt die App beim nächsten Öffnen einmal durch ihr eigenes Format (höchstens ein Schreibvorgang pro Tag).

### Blutdruck aus Google Drive und Auto-Sync (ab 1.8.1)

- Google Health hat kein Blutdruck-Tool. Health Sync schreibt täglich CSV-Dateien in den Drive-Ordner `1WrZvtjfUO1iqGMZehuqgr9P1r-rqW6Xx`: `Blutdruck JJJJ.MM.TT Health Connect.csv` (ein Tag) und `Blutdruck <von>-<bis> Health Connect.csv` (rollierend 30 Tage); Zeilen `Datum,Zeit,Systolisch,Diastolisch` (Ortszeit, keine Pulsspalte). Der Baseline-Connector (`get_measurements`) ist keine Blutdruck-Quelle mehr.
- Jeder Lauf sucht neu (`search_files`, Ordner-ID, `title contains 'Blutdruck'`), weil Health Sync alte Dateien löscht und gespeicherte Datei-IDs veralten. Gelesen werden die Bereichsdatei mit dem neuesten Ende (ganz) plus die Tagesdateien nach deren Ende (`download_file_content`, Base64). Eine nicht lesbare Datei wird übersprungen (Hinweis in `bp_hinweis`). Pro Sync eine Suche (60-s-Zwischenspeicher); der Blutdruck gleicht bei **jedem** Sync die vollen 90 Tage ab.
- Dublettenregel: gleicher Zeitstempel (Sekunde) und gleiche Werte = eine Messung. Gleicher Zeitstempel mit anderen Werten = zwei Messungen (Serienmessungen kommen vor, zwei echte Messungen in einer Sekunde nicht): sortiert nach sys, dia; die erste behält die ID `JJJJ-MM-TTTHHMMSS`, weitere `-2`, `-3`. Liegt unter der ID schon eine andere Messung (älterer Import), bleibt sie unverändert und die neue geht auf das nächste freie Suffix. Bestehende Einträge werden nie verändert; dieselbe Messung (gleiche Minute, sys/dia) mit gleicher oder besserer Quelle bleibt wie sie ist. `manuell`-Einträge werden nie angefasst. Quelle neuer Einträge: `drive`.
- Quellen im Artifact: `health-connect` / `google-health` / `healthkit` (Tabelle „Gerät“), `baseline-app` für ältere Einträge aus der Baseline-App, `drive` für Health-Sync-Dateien. Im Artifact selbst angelegte Einträge bleiben `manuell`.
- Freigabe: `permissions.state("mcp:Google Drive")`. „denied“: nie ein Aufruf. „prompt“: nur der manuelle Abruf („Jetzt abrufen“) ruft und fragt den Betrachter, der automatische Lauf bleibt still. Fehlt die Capability oder der Connector, bricht nichts ab: der Google-Health-Abruf läuft weiter, `hc_status/letzter_abruf` sagt es.
- `hc_status/letzter_abruf`: `bp_via` (`"drive"` im Artifact, auch bei Ausfall; sonst `null`), `drive_t` (letzter erfolgreicher Drive-Abruf), `dateien` (gelesene Dateien), `bp_hinweis` (Grund, sonst `null`), `bp_letzter` / `bp_letzter_t` (neueste Messung in `hc_blutdruck`).
- Warnung auf Heute: Ist `bp_via` `"drive"` und die neueste Messung älter als 3 Tage, erscheint das Signal „Blutdruck nicht aktuell“ (`signal.bp.stale`, `src/core/85-snapshot.js`). Es verschwindet mit dem nächsten Wert. Web und APK (Health Connect) zeigen es nie.
- Bekannte Grenze: Der Drive-Import läuft im Sync nach der Prüfung des Google-Health-Connectors; ist dieser nicht verfügbar, endet der Sync vorher.
- Auto-Sync: `autoSyncDefault: true`; Schalter in den Einstellungen bleibt bedienbar. Der tägliche Cloud-Job bleibt unverändert; die Stundenbremse (`config/health.letzterSync`) wird nur vom Artifact geschrieben.
- Die ersten 90 Tage Blutdruck holt schon der erste Sync nach dem Veröffentlichen (jeder Sync gleicht 90 Tage ab; „Alles neu einlesen“ ist dafür nicht nötig). Zeitzone: IDs sind Ortszeit des jeweiligen Geräts; stehen Handy und Browser in verschiedenen Zonen, entstehen Dubletten (für Europe/Berlin kein Thema).

## Testen

```
npm run test:artifact                                   # baut und führt test/artifact/*.spec.mjs aus
BL_REAL_EXPORT=/pfad/zum/export.json npm run test:artifact   # dasselbe mit echten Daten als Inhalt der simulierten Datenbank
```

`test/artifact/fake-claude.mjs` bildet `window.claude` nach den Typdefinitionen der Laufzeit nach (strenge Pfadgrammatik, nur die neun Operatoren, Abfrageergebnisse ohne `forEach`, eingefrorene `data()`, 256-KiB-Grenze, ein Schreibvorgang je Dokument, `sample` mit Werkzeugen und Bildern, `mcp` mit synthetischen Google-Health-Antworten, `downloads`, `permissions`, `user`). Echte Daten werden nur zur Laufzeit aus `BL_REAL_EXPORT` gelesen, nie kopiert; die Tests geben dabei nur Zählungen aus.

Der native Lauf bleibt unabhängig davon: `BL_WWW=www-x BL_PORT=4210 npx playwright test` (die Artifact-Tests sind dort ausgenommen).

Nur im echten Viewer prüfbar: Erlaubnis-Dialoge von claude.ai (KI, Connector, Speichern), tatsächliche Antworten und Kontingente von `sample`, `db` und `mcp`, Laden der Inline-Schriften, Verhalten bei Mehrfach-Tabs und parallelem Cloud-Job.

## Veröffentlichen (Hauptsitzung)

1. Sicherung des Bestands: aktuelles Artifact lesen und als `index.published-JJJJ-MM-TT.html` ablegen, Dateiliste prüfen (`build_snapshot.py`, `import_gh.py`), frischer Export der Datenbank, Zeitpunkt des nächsten Job-Laufs notieren und außerhalb von 10:30 bis 10:45 UTC veröffentlichen.
2. Veröffentlichen auf die bestehende URL: Datei `www-artifact/artifact.html`, Titel „Baseline“, `capabilities` wortgleich wie gespeichert (kein `contract`, damit der gepinnte Stand erhalten bleibt):

```json
{"db":{},"downloads":{},"mcp":{"servers":[{"server":"Baseline","tools":["get_measurements"]},{"server":"Google Health","tools":["get_activity_timeseries","get_body_log","get_heart_rate_intraday","get_heart_rate_range","get_hrv","get_respiratory_rate","get_skin_temperature","get_sleep_range","get_spo2"]},{"server":"Google Drive","tools":["search_files","download_file_content"]},{"server":"Claude Code Remote","tools":["fire_trigger"]}]},"sample":{},"user":{}}
```

   „Google Drive“ und „Claude Code Remote“ ruft die Seite nicht mehr; sie bleiben nur, damit die Freigaben unverändert bleiben, und können in einem späteren Veröffentlichen entfallen.
3. Prüfen im Viewer: Seite lädt mit Stand in der Übersicht, Einstellungen zeigen „Claude über dein Claude-Konto“, Coach (Einwilligung, dann Freigabe-Dialog, dann Antwort), Datenabruf „Jetzt abrufen“, Export und Blutwerte-CSV kommen als Datei an, am Folgetag Lauf des Cloud-Jobs erfolgreich.
4. Stufe 2 nur bei Bedarf: fehlt `sample.limits().images`, `"sample":{"images":true}` und `contract:"latest"` setzen und die Bildtests im Viewer wiederholen.

## Zurückrollen

Das Fragment des alten Stands ist der Inhalt der gesicherten Seite zwischen `</style></head><body>` und `</body></html>`. Mit `capabilities` wie oben und ohne `contract` veröffentlichen. Die Datenbank braucht kein Zurückrollen: die Formate sind kompatibel, neue Collections (`coach_chats`, `coach_meldungen`, `importe`, `config/consent`, `config/health`) stören die alte Version nicht. Wurde Stufe 2 veröffentlicht, beim Zurückrollen `contract:"0.2.90"` mitgeben.

## Was im Artifact entfällt oder anders ist

- **Blutdruck** kommt im Artifact automatisch aus den Health-Sync-Dateien in Google Drive (siehe oben), von Hand oder über eine ausgewählte CSV-Datei. Google Health hat kein Blutdruck-Tool. In Web und APK gilt Health Connect.
- **„Jetzt aktualisieren“ per Cloud-Job** entfällt. Die Übersicht rechnet den Snapshot lokal; Google-Health-Werte holt der Datenabruf.
- **PDF im Coach** geht über `sample` nicht (Fotos der Seiten anhängen). Bilder gehen nur, wenn die Laufzeit sie meldet.
- **Dokumentgrenze 256 KiB**: Foto-Anhänge des Coachs werden auf 1100 Pixel Kantenlänge verkleinert und bei Bedarf stufenweise weiter, bis sie unter 190 KB bleiben; ein trotzdem zu großer Anhang bricht das Senden mit klarer Meldung ab. Fotos im Foto-Modul werden ohnehin auf höchstens 200 KB verkleinert.
- **Automatische Sicherung** gibt es nicht. „Ersetzen“ beim Import verlangt einen Export-Download in den letzten 15 Minuten, weil das Löschen Dokument für Dokument läuft.
- **Datenschutzerklärung und Lizenzen** (eigene Dateien der App) fehlen in der Seite, die Knöpfe sind ausgeblendet.
