# Baseline Cloud: Betriebshandbuch

Baseline Cloud ist ein optionaler Dienst zur App. Er hat einen einzigen Zweck: Die App lädt auf Wunsch fertige Zusammenfassungen ihrer Coach-Werkzeug-Ausgaben in dein eigenes Konto, damit dein eigenes Claude- oder ChatGPT-Konto sie abfragen und Vorschläge machen kann. Ohne Einschalten in der App verlässt nichts das Gerät, und ohne gesetzte `cloudUrl` zeigt die App den Cloud-Bereich gar nicht an.

Baseline Cloud und der Connector sind für alle Nutzer kostenlos: weder die App (kein Premium-Gate) noch der Server prüfen einen Tarif. Die App nutzt die Verbindung auch als Rückweg für Importe (Kassenbon, Blutbefund, Etiketten, Trainingsplan): Claude liest das Dokument und legt die Daten per `propose_import` als Vorschlag an, den die Person in der App prüft (`BL.handoff`, `docs/INTEGRATION.md`).

Dieses Handbuch beschreibt Aufbau, Sync-Modell, Einrichtung und Betrieb für die Person, die den Dienst betreibt. Der Server ist fertig und getestet; der App-Teil (`src/core/92-cloud.js` mit `BL.cloud` und das Modul `src/modules/cl/`) ist ein eigenes Paket, dessen Stand `docs/INTEGRATION.md` führt. Was dieses Handbuch über die App sagt, gilt für das Zielverhalten dieses Pakets. Die Schnittstellen im Einzelnen, die Testläufe und die Fehlersuche stehen in `server/README.md`; die rechtliche Beschreibung für Nutzer steht in `store/privacy-de.html` (Abschnitt 6) und die App-Texte in `store/cloud-texts.md`.

Inhalt: [Aufbau](#aufbau) · [Sync-Modell](#sync-modell) · [Einrichtung](#einrichtung) · [Claude und ChatGPT verbinden](#claude-und-chatgpt-verbinden) · [Coach-Guthaben](#coach-guthaben) · [Betrieb](#betrieb) · [Datenschutz im Betrieb](#datenschutz-im-betrieb) · [Play Console](#play-console) · [Nur am echten System prüfbar](#nur-am-echten-system-prüfbar)

## Aufbau

Ein Cloudflare Worker (`server/`, Name `baseline-cloud`, Hono, `workers-oauth-provider`, MCP-SDK v2) mit vier Speichern:

| Speicher | Inhalt | Standort |
|---|---|---|
| Durable Object je Nutzer (SQLite) | Tool-Cache (Gesundheitsinhalte) und Vorschläge | EU-Jurisdiktion (`jurisdiction("eu")`) |
| D1 `baseline-cloud` | Konten (interne ID, E-Mail, Google-Kennung), Anmeldecodes als Hash, laufende Anmeldungen, Rate-Limits, Protokoll ohne Inhalte, Coach-Verbrauch als Zähler (nie Inhalte) | EU-Jurisdiktion (`--jurisdiction=eu` beim Anlegen) |
| KV `OAUTH_KV` | OAuth-Zustand: Registrierungen, Grants, Tokens nur als Hash | global repliziert, nie Gesundheitsinhalte |
| Wrangler-Secrets | `SESSION_SECRET`, `CODE_PEPPER`, `GOOGLE_CLIENT_SECRET`, bei Resend `RESEND_API_KEY`, nur für das Coach-Guthaben `ANTHROPIC_API_KEY` | Cloudflare |

Zwei geschützte Ressourcen im selben Worker halten die Zugriffsarten getrennt:

| Ressource | Rechte (Scopes) | Wer |
|---|---|---|
| `https://<host>/mcp` | `baseline.read`, `baseline.propose` | Claude, ChatGPT, MCP Inspector |
| `https://<host>/api` | `baseline.sync` | nur die Baseline-App |

Ein KI-Token kann die Sync-API nicht benutzen und ein App-Token nicht den MCP-Server. Die Nutzer-ID kommt immer aus dem Token, nie aus der Anfrage.

Öffentliche Seiten des Workers: `/login`, die Einwilligungsseite für KI-Clients, `/connect` (Anleitung für Claude und ChatGPT), `/privacy` (Datenschutzerklärung der App, deutsch und mit `?lang=en` englisch), `/account/delete` (Konto löschen). Die Datenschutzerklärung erzeugt `server/scripts/build-privacy.mjs` aus `store/privacy-de.html` und `privacy-en.html` mit den Angaben aus `store/owner.json`; die Platzhalter `{{CLOUD_HOST}}` (Adresse des Workers) und `{{EMAIL_PROVIDER}}` (Name des E-Mail-Dienstes je nach Konfiguration) setzt der Worker erst zur Laufzeit ein.

### Werkzeuge

`server/src/tools/defs.json` (Stand 03.11.2026: 24 Werkzeuge, erzeugt aus den App-Quellen mit `npm --prefix server run defs`) legt Namen, Beschreibungen und Eingabe-Schemas fest. Lesend: `get_sync_status`, `get_profile`, `get_config`, `get_training`, `get_body`, `get_blood_latest`, `get_bio_age`, `get_nutrition`, `get_supplements`, `get_goals`, `get_wellbeing`, `get_intake`, `get_injections`, `get_measurements`, `get_longevity`, `get_experiments`, `get_notes`, `get_proposals`. Schreibend gibt es nur Vorschläge: `propose_config`, `propose_training_plan`, `propose_goal`, `propose_goal_update`, `propose_import`, `propose_entry`. Körperwerte (`get_body`, `get_wellbeing`, `get_longevity`, `get_measurements`) gibt der Server nur heraus, wenn die App sie mit dem Körperwerte-Schalter hochgeladen hat. Der Befehl `npm --prefix server run defs:check` meldet Abweichungen zwischen App und Server.

## Sync-Modell

- Das Gerät ist die Quelle der Wahrheit. `BL.cloud.sync()` führt die lokalen Coach-Werkzeuge aus (im Coach ist jede Ausgabe auf etwa 6 KB begrenzt, für den Cache gilt ein Limit von 20 KB; zu lange Listen verlieren ihre ältesten Zeilen und bleiben gültiges JSON, `get_measurements` für Blutdruck und Gewicht kommt kompakt als `format: 2`), bildet einen SHA-256 je Ausgabe und sendet alles in einem einzigen `PUT /api/cache`. Der Server ersetzt seinen Bestand vollständig; was nicht mitkommt (zum Beispiel die Körperwerte nach dem Abschalten des Schalters), wird gelöscht. Es gibt kein Rohdaten-Archiv: keine Tagesreihen, keine Sessions, keine Fotos, keine Chats, keine API-Schlüssel, keine Einwilligungs- oder Kaufdaten.
- Grenzen: Body höchstens 512 KB, höchstens 40 Einträge, je Eintrag höchstens 24 KB, 60 Aufrufe je 15 Minuten. Erlaubt sind nur die Paare aus `server/src/tools/variants.ts` (Stand 04.11.2026: 31 Varianten; `get_measurements` kennt auch `art=kz` für die Körperzusammensetzung und `art=taille`). Kennt ein älterer Server ein Paar noch nicht (400 `invalid_cache`, „Variante nicht erlaubt: …“), lässt die App es weg und sendet erneut (bis zu viermal); das Weggelassene merkt sie sich bis zum nächsten App-Start.
- Auslöser in der App: `app:ready` und `app:resume`, wenn der letzte Sync länger als eine Stunde her ist; das Ereignis `snapshot` (nach Health-Abruf, Import oder Coach-Import, 20 Sekunden entprellt); Übernehmen oder Verwerfen eines Cloud-Vorschlags; der Knopf "Jetzt synchronisieren". Einen Hintergrund-Sync gibt es nicht: Was zwischendurch eingetragen wird, kommt beim nächsten Öffnen der App mit. Die Werkzeuge melden deshalb `stand` und Alter der Daten.
- Nach dem Hochladen holt die App offene Vorschläge (`GET /api/proposals?status=offen`), legt sie als Karten mit Herkunft "cloud" lokal an und meldet `abgeholt`. Übernehmen oder Verwerfen meldet `uebernommen` oder `verworfen` zurück. Nichts wird ohne Bestätigung in der App geschrieben; die KI-Einstellungen (`patch.ai`) sind von außen nie vorschlagbar.
- Opt-in: Die App fragt vor dem ersten Hochladen eine ausdrückliche Einwilligung nach Art. 9 DSGVO mit Versionsnummer und Zeitstempel ab (`config/cloud.consent`), getrennt davon einen Schalter für Körperwerte (Standard aus, setzt den Körperdaten-Schalter der KI-Einwilligung voraus). Widerruf bedeutet "Sync beenden und Serverdaten löschen".
- "Alle Daten löschen" in der App bietet an, auch die Serverdaten zu löschen; ein Import ersetzt beim nächsten Sync den gesamten Server-Bestand.
- Ohne Cloud gibt es einen manuellen Weg: In der App lassen sich Zusammenfassung (Markdown) und Daten (JSON) für Claude oder ChatGPT teilen und als Datei anhängen.

## Einrichtung

Voraussetzungen: ein Cloudflare-Konto (kostenlos genügt; Zwei-Faktor-Anmeldung einschalten, Vertragsbedingungen und Datenverarbeitungsvertrag im Dashboard bestätigen), Node.js 22 oder neuer und ein Google-Konto für die Google-Anmeldung. Eine eigene Domain ist optional.

Kurzfassung (drei Schritte):

1. `cd server && npm ci`, danach `.\setup.ps1` (Windows) oder `./setup.sh` bzw. `npm run setup` und im Browser die Cloudflare-Anmeldung bestätigen. Zuerst mit `--dry-run` ansehen, was passiert.
2. Google-Client anlegen (unten) und beim Setup Client-ID und, verdeckt, das Client-Geheimnis eingeben.
3. Die ausgegebene Adresse als `cloudUrl` in die lokale `store/owner.json` eintragen (Vorlage `store/owner.example.json`), die App neu bauen, Cloud einschalten, anmelden, synchronisieren.

### Was das Setup tut

`server/scripts/setup.mjs` (Wrapper `setup.ps1` und `setup.sh`) arbeitet neun idempotente Schritte ab: Anmeldung (`wrangler whoami` oder `login`), KV anlegen, D1 mit `--jurisdiction=eu` anlegen, Migrationen anwenden, Geheimnisse setzen (`SESSION_SECRET` und `CODE_PEPPER` zufällig, Google-Geheimnis und Resend-Schlüssel verdeckt abgefragt und nur über stdin an `wrangler secret put`), Variablen und Bindings in `wrangler.deploy.toml` schreiben, deployen, Rauchtest, Zusammenfassung. Konto-IDs stehen nur in `wrangler.deploy.toml` und die gemerkten Eingaben in `.setup-state.json`; beide sind nicht versioniert. Geheimnisse landen nie in Dateien und nie in der Ausgabe. Parameter und Einzelheiten: `server/README.md`, Abschnitt "Deploy".

### Google-Anmeldung einrichten

Einmalig in der Google Cloud Console (Google Auth Platform, kein Billing nötig). Wenn sich die Oberfläche ändert, gelten die Begriffe, nicht die Reihenfolge der Klicks.

1. Projekt anlegen (`https://console.cloud.google.com/projectcreate`), Name zum Beispiel `Baseline Cloud`.
2. Google Auth Platform, "Get started": App name `Baseline`, Support-E-Mail und Kontakt-E-Mail eintragen, Zielgruppe **External**, Richtlinie akzeptieren.
3. Data access: nur die Bereiche `openid` und `.../auth/userinfo.email` hinzufügen. Der Server fragt nur `openid email` an und nutzt Google ausschließlich zur Identität (keine Google-Daten, kein Refresh-Token). Kein Logo hochladen, das löst eine Markenprüfung aus.
4. Audience: Der Status "Testing" reicht für diese Bereiche; dann dürfen sich nur eingetragene Testnutzer anmelden. Für fremde Nutzer den Status auf "In production" stellen (bei `openid email` ohne weitere Prüfung möglich).
5. Clients, "Create client": Typ **Web application**. Authorized redirect URI: `https://<host>/login/google/callback` (die genaue Adresse nennt die Zusammenfassung des Setups; für lokale Tests zusätzlich `http://127.0.0.1:8787/login/google/callback`).
6. Nach "Create" **Download JSON** wählen: Das Setup übernimmt Client-ID und Geheimnis daraus (`--google-json <Pfad>`), danach die Datei löschen. Alternativ die Client-ID angeben und das Geheimnis nur im verdeckten Prompt eingeben.

### E-Mail-Anmeldung

Optional, standardmäßig aus (`EMAIL_MODE=off`; dann zeigt die Anmeldeseite nur Google). Der Code hat 6 Ziffern, gilt 10 Minuten und erlaubt 5 Versuche.

| Modus | Voraussetzung | Empfänger |
|---|---|---|
| `off` | nichts | kein E-Mail-Login |
| `resend` | Resend-Konto, Geheimnis `RESEND_API_KEY` | mit verifizierter Domain beliebig; ohne Domain über `onboarding@resend.dev` nur an die Adresse des eigenen Resend-Kontos |
| `cloudflare` | Cloudflare Email Service (Beta), eingerichtete Absenderdomain, Binding `send_email` | beliebige Empfänger nur im Plan Workers Paid; an verifizierte Zieladressen auch im Free-Plan |
| `log` | nur lokal (`DEV_MODE=1`, Loopback) | kein Versand, der Code erscheint auf der Seite |

Ohne Domain (Ausgangslage) reicht Google für alle Nutzer; E-Mail-Codes sind nur für dich selbst praktikabel (`--email resend --email-allow deine@adresse`). Mit Domain: Zone bei Cloudflare führen und `npm run setup -- --domain cloud.example.de --email cloudflare --email-from "Baseline <login@example.de>"`. Der Worker wechselt dabei auf die Custom Domain; die bisherige `workers.dev`-Adresse gilt dann nicht mehr, und die App sowie alle Connectoren müssen auf die neue Adresse zeigen (`cloudUrl` ändern, App neu bauen, Connectoren neu anlegen). Welcher E-Mail-Dienst aktiv ist, erscheint in der Datenschutzerklärung über `{{EMAIL_PROVIDER}}`.

### Die Adresse des Servers

Die Adresse des eigenen Workers (`https://baseline-cloud.<konto>.workers.dev` oder die Custom Domain) steht nur in der lokalen, nicht versionierten `store/owner.json` (Feld `cloudUrl`) und in `server/wrangler.deploy.toml`. Sie gehört nicht in versionierte Dateien, weil eine `workers.dev`-Adresse den Kontonamen enthält. Der Build setzt sie in `BL.LINKS.cloud` ein; ohne `cloudUrl` bleibt der Wert leer, `BL.cloud.available()` ist `false`, und Einstellungen sowie Cloud-Bereich bleiben unsichtbar (auch im Artifact und in Builds ohne `owner.json`). Wer einen anderen Server betreibt, trägt dessen Adresse im Cloud-Bereich der App unter "Erweitert" ein (Feld `config/cloud.server.url`).

## Claude und ChatGPT verbinden

Die Connector-Adresse lautet `https://<host>/mcp` (mit `/mcp` am Ende, ohne Leerzeichen). Die Schritt-für-Schritt-Anleitung steht in der App (Bereich "Cloud & KI-Connector") und auf `/connect`; Wortlaut in `store/cloud-texts.md`. Zum Testen:

- Claude: im Browser `claude.ai`, Customize, Connectors, "Add custom connector", Name `Baseline`, Adresse einfügen, Anmeldung mit demselben Konto wie in der App (Google oder E-Mail-Code), "Erlauben"; im Chat den Connector einschalten. Zum Prüfen: "Nutze meinen Baseline-Connector und fasse meine letzte Trainingswoche zusammen." Claude fragt vor Vorschlags-Werkzeugen um Erlaubnis. Der Free-Plan erlaubt einen eigenen Connector.
- ChatGPT: nur im Web und nur in Tarifen mit Developer Mode (Plus, Pro, Business, Enterprise, Edu): Settings, Apps, Advanced settings, Developer mode einschalten; `chatgpt.com/plugins`, "Add custom MCP server", Name `Baseline`, Adresse mit `/mcp`, Authentifizierung OAuth, Risikohinweis bestätigen, anmelden und erlauben; im Chat mit `@Baseline` ansprechen. Vorschlags-Werkzeuge lösen eine Bestätigungsabfrage aus; das ist gewollt.
- Prüfung der Verbindung ohne Chat: `npm --prefix server run smoke -- https://<host>`. Lokal geht der MCP Inspector: `npx @modelcontextprotocol/inspector`, Transport "Streamable HTTP", Adresse `http://127.0.0.1:8787/mcp`.

Wenn ein Client "Couldn't reach the MCP server" meldet, stimmt meist die Adresse nicht (kein `/mcp`). Bei "Authorization failed" in der App neu anmelden und synchronisieren, den Connector entfernen und neu anlegen. Weitere Fälle: `server/README.md`, Abschnitt "Fehlersuche".

## Coach-Guthaben

**Zweck.** Optional kann die App den KI-Coach über das Anthropic-API-Guthaben des Betreibers nutzen, ohne dass der Nutzer einen eigenen Schlüssel braucht. In der App erscheint das als Anbieter „Baseline-Guthaben“ unter KI > „Erweitert“, und nur dann, wenn die Cloud angemeldet ist und der Server `enabled` meldet. Der Server ist ein Proxy: `POST /api/coach/messages` nimmt eine Anfrage im Format der Anthropic-Messages-API entgegen, prüft und begrenzt sie und reicht den Antwortstrom unverändert weiter; `GET /api/coach/status` nennt Freigabe, Modell und Restkontingent. Standard ist **aus** (`COACH_MODE=off`). Im Artifact-Ziel der App gibt es das Ganze nicht.

**Einrichtung.**

1. In der Anthropic Console einen **eigenen Workspace** nur für Baseline anlegen und dort ein **Spend-Limit** setzen (Empfehlung für die Testphase: 50 Euro im Monat). Den API-Schlüssel nur in diesem Workspace erzeugen.
2. Schlüssel als Secret auf den Worker legen, nie in eine Datei, ein Skript oder eine Variable: `npx wrangler secret put ANTHROPIC_API_KEY -c wrangler.deploy.toml` oder über das Setup: `npm run setup -- --coach allowlist --coach-allow <adresse>` (das Setup fragt den Schlüssel verdeckt ab und übergibt ihn nur über stdin; ohne Terminal meldet es den Befehl als offenen Punkt). `--coach all` erlaubt alle angemeldeten App-Konten, `--coach off` schaltet ab; `--coach-model <id>` ändert das Modell.
3. Lokal (`npm run dev`): `ANTHROPIC_API_KEY` und `COACH_MODE=all` in `server/.dev.vars` (nie einchecken).

Der Schlüssel verlässt den Worker nie: er erscheint in keiner Antwort, in keinem Log und nicht in der App. Fehlt er, antwortet der Server mit `coach_disabled`, auch bei `COACH_MODE=all`.

**Variablen** (in `wrangler.toml`, `[vars]`; das Setup schreibt `COACH_MODE`, `COACH_ALLOWLIST`, `COACH_MODEL` in `wrangler.deploy.toml`):

| Variable | Standard | Bedeutung |
|---|---|---|
| `COACH_MODE` | `off` | `off`, `allowlist` (nur `COACH_ALLOWLIST`) oder `all`; jeder andere Wert gilt als `off` |
| `COACH_ALLOWLIST` | leer | Konto-Adressen, kommagetrennt, ohne Beachtung der Groß-/Kleinschreibung |
| `COACH_MODEL` | `claude-sonnet-5-5` | wird serverseitig erzwungen, die App kann es nicht wählen |
| `COACH_MAX_TOKENS` | `12000` | Obergrenze für `max_tokens` je Anfrage (die App darf nur weniger anfordern) |
| `COACH_DAILY_REQUESTS` | `80` | Anfragen je Konto in 24 Stunden (festes Fenster ab der ersten Anfrage, kein Kalendertag) |
| `COACH_GLOBAL_DAILY_REQUESTS` | `1000` | Anfragen aller Konten zusammen in 24 Stunden |
| `COACH_MONTHLY_POINTS` | `3000000` | Token-Punkte je Konto und Kalendermonat (UTC) |
| `COACH_MAX_BODY_KB` | `1536` | größte Anfrage |
| `COACH_MAX_IMAGES` | `3` | Bilder je Anfrage |
| `COACH_PDF` | `0` | `1` erlaubt PDF-Anhänge (`document`) |
| `COACH_MAX_MESSAGES` | `80` | Nachrichten je Anfrage |
| `COACH_TIMEOUT_MS` | `120000` | Zeitlimit bis zum Eintreffen der Antwort von Anthropic; ein laufender Stream wird nicht abgebrochen |

**Was der Server erzwingt.** Von der Anfrage der App gilt nur der Inhalt:

- Erlaubte Felder sind `model` (wird ersetzt), `max_tokens` (auf die Obergrenze gekappt), `messages`, `system`, `tools`, `stream` (nur `true`). Alles andere (`temperature`, `tool_choice`, `thinking`, `metadata`, `stop_sequences`, `service_tier`, `container`, `mcp_servers` …) wird verworfen. Die Header der App werden nicht weitergegeben; der Server setzt `x-api-key`, `anthropic-version` (`2026-10-21`) und `content-type` selbst. `metadata.user_id` ist ein Pseudonym (SHA-256 über Pepper und Konto-ID, 32 Zeichen), nie die Konto-ID oder E-Mail.
- Nachrichten und Blöcke werden gegen eine Liste geprüft (Text, Bild als base64, `document` nur bei `COACH_PDF=1`, `tool_use`, `tool_result`, `thinking`, `redacted_thinking`); alles andere ergibt 400 `invalid_request`. Nur eigene Werkzeuge (`custom`, höchstens 48, Name `^[A-Za-z0-9_-]{1,64}$`) sind erlaubt, Server-Werkzeuge wie Websuche oder Code-Ausführung ergeben 400.
- Der **Wellness-Rahmen** des Betreibers steht immer als erster Systemblock vor allen Systemtexten der App (Coach: Training, Bewegung, Ernährung, Schlaf, Erholung, Stress, Gewohnheiten; kein Arzt, keine Diagnose, keine Empfehlung zu Behandlung, Medikament, Hormon oder Dosis, keine Deutung individueller Laborwerte, Notfallhinweise). Der Wortlaut steht als `WELLNESS_SYSTEM` in `server/src/coach/policy.ts`. Der letzte Block der App behält sein `cache_control`.
- **Werkzeugsperre** (`BLOCKED_TOOLS` in `policy.ts`, bewusst konservativ): `get_blood_latest`, `get_bio_age`, `get_injections`, `log_injection`, `get_intake`, `log_intake`, `get_supplements`, `propose_import`, `propose_change`, `propose_delete`, `propose_report`, `propose_reminder`. Diese Werkzeuge werden (ohne Beachtung der Groß-/Kleinschreibung) aus der Werkzeugliste entfernt (ohne Fehler) und samt Aufrufen und Ergebnissen aus dem Verlauf gelöscht; danach werden leere oder nur aus Denkblöcken bestehende Nachrichten entfernt, gleiche Rollen zusammengezogen und führende sowie abschließende Assistant-Nachrichten verworfen. Eine Anfrage, deren letzte Nachricht vom Assistenten stammt (vorgegebene Antwort, Prefill), lehnt der Server mit 400 ab. Grund: Die Anthropic Usage Policy (ab 12.11.2026) schließt Medical-High-risk-Anwendungen aus; Blutwerte, Injektionen, Einnahmen, Supplements und Änderungen an Daten bleiben deshalb beim eigenen Schlüssel. Körperwerte über `get_body`, `get_measurements`, `get_longevity` und `get_wellbeing` bleiben lesbar; der Rahmen erlaubt dazu nur Beschreibung ohne medizinische Schlüsse. Die App lehnt zusätzlich Report-Fragen (`purpose: "report"`) mit diesem Anbieter ab.
- **Gerätestufen-Werkzeug läuft im Guthaben.** `propose_geraetestufen` (Stufen-Auto) steht nicht auf der Sperrliste: es enthält nur Zahlen und Übungsnamen aus dem Plan, keinen Gesundheitsbezug, und erzeugt nur eine Vorschlagskarte. Es geht daher auch mit Foto-Anhang durch (`mitAnhang` in `gdWrapTools`); ohne Serveränderung, nur `server/src/tools/defs.json` wird neu erzeugt (`npm --prefix server run defs`).

**Kontingente und Kosten.** Reihenfolge der Prüfung: Freigabe, Größe, Form, Monat (nur Lesen), Tag je Konto, Tag global, Monat (Reservierung). Die erste Monatsprüfung liest nur, damit eine abgewiesene Anfrage keinen Tageszähler verbraucht. Der Tageszähler steigt vor dem Aufruf bei Anthropic und wird bei einem Fehler nicht zurückgegeben. Danach reserviert der Server in einer Anweisung (atomar) eine Schätzung auf den Monat (Input etwa Zeichen/4, Output = `max_tokens`); gleichzeitige Anfragen sehen diese Reservierungen, damit das Monatskontingent nicht parallel überläuft. Nach dem Stream ersetzt der echte Verbrauch aus den Token-Zählern die Reservierung; bei einem Fehler vor dem Stream wird sie zurückgenommen. Bricht der Stream vor dem Endstand ab (App oder Anthropic), bleibt die Output-Reservierung stehen, weil Anthropic den bis dahin erzeugten Output berechnet und ein Abbrechen das Kontingent sonst umgehen würde (Protokoll: `abbruch`). `Punkte = Input + 1,25 × Cache-Schreiben + 0,1 × Cache-Lesen + 5 × Output`. **Annahme, nicht geprüft:** Sonnet-Preise von etwa 3 US-Dollar je Million Input- und 15 US-Dollar je Million Output-Token; dann entspricht 1 Million Punkte etwa 3 US-Dollar, das Standardlimit von 3 Millionen Punkten je Konto und Monat etwa 9 US-Dollar, und eine Coach-Nachricht mit Werkzeugen kostet grob 0,05 bis 0,12 US-Dollar. Die tatsächlichen Preise in der Console prüfen und die Grenzen danach anpassen. Das Spend-Limit des Workspaces ist die letzte Sicherung.

**Protokoll.** Je Anfrage ein Eintrag `coach` mit Konto-ID, gekürztem Clientnamen und Zählern (`in=… out=… cr=… cw=…`), bei Verweigerung (403 oder 429) `coach_denied` mit Grund oder Geltungsbereich. Nie Inhalte, Texte, Werkzeugnamen oder Schlüssel. Der Verbrauch je Monat liegt in D1 (`coach_usage`), steht im Export (`coach_usage`), wird bei Kontolöschung entfernt und nach drei Monaten vom Cron gelöscht.

**Fehlercodes** (JSON `{error, detail?, scope?}`): 403 `coach_disabled` / `coach_not_allowed`; 413 `payload_too_large`; 400 `invalid_json` / `invalid_request` / `upstream_rejected`; 429 `quota_exceeded` mit `scope` `day`, `month` oder `global` und `Retry-After`; 429/503/529 `upstream_busy`; 502 `upstream_config` (Schlüssel oder Modell bei Anthropic abgelehnt, nur der Status wird genannt) / `upstream_unreachable` / `upstream_error`; 504 `upstream_timeout`. Bricht der Upstream nach Beginn des Streams ab, endet der Strom mit einem `error`-Ereignis.

**Offene Punkte vor einer Freischaltung für Dritte** (nicht Teil dieser Umsetzung, die Texte sind bewusst unverändert):

- Datenschutzerklärung (`store/privacy-de.html`, `privacy-en.html`): Abschnitte, die sagen, KI-Anfragen gingen nur mit dem eigenen Schlüssel des Nutzers an den Anbieter, müssen den Weg über den Baseline-Server und von dort an Anthropic (USA) beschreiben; Hinweis auf fehlende Speicherung von Inhalten und die Zähler.
- `store/data-safety.md` und `store/health-connect-declaration.md`: Weitergabe von Gesundheitsdaten an Anthropic über den Server des Betreibers.
- `store/cloud-texts.md`: Texte für Einwilligung und Offenlegung. Der Einwilligungstext in der App (`guardrails-config.js`) ist bereits angepasst und muss mit diesen Dokumenten abgeglichen werden.
- Prüfen, ob die Vereinbarungen mit Anthropic (Auftragsverarbeitung, Nutzungsrichtlinie) für Dritte ausreichen.

## Betrieb

### Kosten

Der Plan Workers Free genügt für dich und wenige Testnutzer: 100.000 Anfragen pro Tag, **1.000 KV-Schreibvorgänge pro Tag**. Eine Anmeldung kostet etwa 3 bis 4, eine Token-Erneuerung 2 bis 3 Schreibvorgänge; mit Zugriffstoken von 8 Stunden reicht das für etwa 80 aktive Clients. Workers Paid (5 US-Dollar im Monat) wird nötig für Cloudflare Email Service an beliebige Empfänger und ab etwa 80 bis 100 aktiven Nutzern. Resend ist eine kostenlose Alternative (3.000 Mails im Monat), speichert aber Kontodaten in den USA. Eine Domain kostet etwa 10 Euro im Jahr. Pro Nutzer liegen etwa 100 KB Gesundheitsinhalte im Durable Object.

### Aufräumen und Fristen

Ein täglicher Cron (03:17 UTC) löscht abgelaufene Codes und unfertige Anmeldungen, Zähler älter als ein Tag, Coach-Verbrauch (`coach_usage`) von Monaten, die mehr als drei Monate zurückliegen, Protokolleinträge älter als 90 Tage, abgelaufene OAuth-Daten in KV und Konten ohne Anmeldung und ohne Sync seit 18 Monaten. Diese Fristen nennt auch die Datenschutzerklärung; wer sie ändert, ändert beide Stellen.

### Grenzen

Code-Anforderung: 3 je Adresse in 15 Minuten und 10 je Absenderadresse in der Stunde. Code-Prüfung: 5 Versuche je Code. Registrierung eines Clients: 20 je Absenderadresse und Stunde. Sync-API: 600 Aufrufe je 15 Minuten, `PUT /api/cache` 60. MCP-Werkzeuge: 120 Aufrufe je 15 Minuten. Vorschläge: höchstens 64 KB je Vorschlag, 50 offene, `propose_import` höchstens 400 Zeilen. Antworten mit 429 tragen `Retry-After`.

### Beobachten

Der Worker protokolliert nur Fehlercodes (kein `console.log` von Daten, Beobachtbarkeit standardmäßig aus). Im Cloudflare-Dashboard zeigen Workers, D1 und Durable Objects Anfragen, Fehler und Speicher; Auffälligkeiten sind eine steigende Zahl von 401, 429 und 5xx. Das Anwendungsprotokoll in D1 (`audit`) enthält Ereignis, Zeit, Nutzer-ID, gekürzten Clientnamen und Werkzeugnamen, nie Inhalte, Codes oder Tokens. Nach einer Kontolöschung wird die Nutzer-ID im Protokoll auf `gelöscht` gesetzt.

### Aktualisieren

Neue Version bereitstellen: `npm --prefix server run typecheck`, `npm --prefix server test`, dann `npm --prefix server run deploy` (oder erneut `npm run setup`, was nichts Vorhandenes ändert). Hat sich ein Coach-Werkzeug in der App geändert, vorher `npm --prefix server run defs` ausführen und `defs.json` einchecken. Migrationen liegen in `server/migrations/`; das Setup wendet sie mit `wrangler d1 migrations apply baseline-cloud --remote` an.

### Geheimnisse erneuern

`npm run setup -- --rotate` erzeugt `SESSION_SECRET` und `CODE_PEPPER` neu (laufende Anmeldungen müssen neu starten, vorhandene Tokens bleiben gültig) und fragt Google-Client-Geheimnis und Resend-Schlüssel neu ab. Nach Verdacht auf ein Leck zusätzlich das Google-Client-Geheimnis in der Google Cloud Console zurücksetzen.

### Auskunft, Export und Löschung

- Nutzer: In der App "Serverdaten herunterladen" (`GET /api/export`: alle gespeicherten Daten samt Protokoll) und "Sync beenden und Serverdaten löschen" (`DELETE /api/account`). Im Web: `https://<host>/account/delete` (Anmeldung, Bestätigung). Die Löschung entfernt das Durable Object, Grants und Tokens, das Konto und den Anmelderest; das Protokoll wird anonymisiert. Ein Backup des Servers gibt es nicht; was dort liegt, ist nur der letzte hochgeladene Stand, die Quelle bleibt das Gerät.
- Betreiber: Eine Löschanfrage per E-Mail beantwortest du, indem du den Nutzer auf `/account/delete` verweist oder im Cloudflare-Dashboard das Durable Object und die Zeile in `users` entfernst. Zugriff auf Gesundheitsinhalte hast du nur über dein Cloudflare-Konto; schütze es mit Zwei-Faktor-Anmeldung.
- Berichtigung geschieht beim nächsten Sync; die Quelle ist immer das Gerät.

### Vorfall

Zugriff sofort beenden: `npx wrangler delete -c wrangler.deploy.toml` entfernt den Worker (Daten in D1 und im Durable Object bleiben bis zur Löschung der Ressourcen im Dashboard). Einzelne Nutzer trennt `DELETE /api/account`. Danach Google-Client-Geheimnis zurücksetzen und `--rotate` ausführen. Bei einer Verletzung des Schutzes personenbezogener Daten gilt die Meldepflicht an die Aufsichtsbehörde binnen 72 Stunden und, bei hohem Risiko, an die Betroffenen (Art. 33 und 34 DSGVO); für die Benachrichtigung der Nutzer ist die E-Mail-Adresse im Konto die einzige Kontaktangabe.

## Datenschutz im Betrieb

- Verantwortlich ist die Person, die den Dienst betreibt (Angaben aus `store/owner.json`). Cloudflare ist Auftragsverarbeiter (Datenverarbeitungsvertrag im Dashboard bestätigen, Link in der Datenschutzerklärung); Gesundheitsinhalte liegen in EU-Jurisdiktion, die Verarbeitung durch den Worker kann kurzzeitig in einem anderen Rechenzentrum stattfinden. Der E-Mail-Dienst (Cloudflare Email Service oder Resend Inc., USA, Standardvertragsklauseln) sieht nur Adresse und Code. Google ist für die Anmeldung eigener Verantwortlicher. Anthropic und OpenAI verarbeiten, was ihre Clients abrufen, auf Veranlassung des Nutzers über dessen eigenes Konto. Beim Coach-Guthaben (optional, siehe dort) gehen die Coach-Nachrichten über den Server an Anthropic, ohne dass der Server Inhalte speichert.
- Es gibt **keine Ende-zu-Ende-Verschlüsselung**: Der Server muss die Zusammenfassungen im Klartext lesen, um sie der KI zu liefern. Transport nur über HTTPS, Speicher bei Cloudflare verschlüsselt. Das steht wörtlich im Einwilligungsdialog der App und in der Datenschutzerklärung und darf dort nicht abgeschwächt werden.
- Rechtsgrundlage ist die ausdrückliche Einwilligung (Art. 9 Abs. 2 Buchst. a DSGVO). Sicherheitsmaßnahmen: Token an ihre Ressource gebunden (RFC 8707), PKCE S256, Refresh-Rotation, Codes nur als Hash mit Pepper, Rate-Limits, Content-Security-Policy auf allen Seiten, Mandantentrennung durch ein Durable Object je Nutzer, Protokoll ohne Inhalte.
- Änderungen an Datenflüssen (neue Werkzeuge, neue Felder im Cache, andere Speicherorte) gleichzeitig in `store/privacy-de.html`, `privacy-en.html`, `store/data-safety.md`, `store/health-connect-declaration.md` und `store/cloud-texts.md` nachziehen; die Dateien müssen dieselben Datenflüsse beschreiben.

## Play Console

- **Lösch-URL** (Pflicht für Apps mit Konto, Bereich "Data safety"): `https://<host>/account/delete`.
- **Datenschutz-URL**: `https://<host>/privacy` (Deutsch) bzw. `https://<host>/privacy?lang=en`, alternativ eine gehostete Kopie von `privacypolicy.html`. Beide Wege zeigen denselben Text; mit dem Worker entfällt das Neuveröffentlichen nach jedem Release.
- **Data safety**: Variante B mit Cloud (Abschnitt 5 in `store/data-safety.md`): Übermittlung von Gesundheitsdaten nur bei eingeschaltetem Sync, optional, verschlüsselt bei der Übertragung, löschbar; zusätzlich E-Mail-Adresse und Nutzer-ID. Wird die Cloud aus dem Store-Build genommen (leere `cloudUrl`), gilt Variante A.
- **Health Connect**: Der gemeinsame Zusatztext in `store/health-connect-declaration.md` nennt die optionale Cloud. Fällt die Prüfung negativ aus, greifen die Rückfallstufen in `store/data-safety.md`, Abschnitt 7 (Cloud ohne Körperwerte, Cloud ganz aus dem Store-Build).

## Nur am echten System prüfbar

Lokal getestet sind Server (`npm --prefix server test`: Unit- und Integrationstests mit Miniflare und `wrangler dev`) und die App gegen einen Mock oder den lokalen Server. Erst nach dem Deploy lassen sich prüfen: die echte Verbindung aus Claude (Abruf des Client-Metadaten-Dokuments durch Anthropic, Callback, Token-Erneuerung nach 8 Stunden) und aus ChatGPT (Registrierung, Bestätigungsdialog, Oberfläche), der Google-Login mit der echten Konfiguration, die Zustellung der E-Mail-Codes (Spam-Ordner, DNS), die Rückkehr aus der Custom Tab in die App über das Schema `app.baselinehealth://auth`, die Antwortzeit des Workers aus dem Netz der KI-Anbieter (10-Sekunden-Grenze), der reale Verbrauch an KV-Schreibvorgängen, beim Coach-Guthaben der echte Durchlauf gegen die Anthropic-API (Header, Streaming, Fehlercodes, Token-Zähler, tatsächliche Kosten je Nachricht) und die Vorschau-Links (`?q=`) in den aktuellen Web-Oberflächen. Bekannte Risiken: Das MCP-SDK v2 ist gegen Clients von Claude und ChatGPT nicht getestet (Rückfall: `agents`-Paket oder SDK v1, Umbau nur in `server/src/mcp/server.ts`); der Schema-Link kann von anderen Apps beansprucht werden (PKCE begrenzt den Schaden, App Links mit `assetlinks.json` wären die Ausbaustufe); Vorschläge aus der Cloud sind nicht editierbar, nur übernehmen oder verwerfen.
