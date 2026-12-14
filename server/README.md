# Baseline Cloud (Server)

Optionaler Cloudflare Worker `baseline-cloud` zur Baseline-App. Er tut drei Dinge:

1. **Sync**: Die App überträgt auf Wunsch fertige Zusammenfassungen ihrer Werkzeug-Ausgaben (den "Tool-Cache") in dein eigenes Konto. Ohne Opt-in in der App wird nichts übertragen.
2. **Remote-MCP-Server** unter `/mcp`: Claude, ChatGPT und andere MCP-Clients lesen diese Zusammenfassungen (`get_*`) und legen **Vorschläge** an (`propose_*`). Nichts wird ohne deine Bestätigung in der App übernommen.
3. **Anmeldung und OAuth**: ein eigener OAuth-Server (Dynamic Client Registration, Client-ID-Metadata-Documents, PKCE S256, Refresh-Rotation) mit Anmeldung per Google oder E-Mail-Code.

Der Server hat kein Rohdaten-Archiv: Er hält nur die Tool-Ausgaben, die die App liefert (je Eintrag höchstens 24 KB, insgesamt höchstens 512 KB), die Vorschläge und Metadaten.

Inhalt: [Aufbau](#aufbau) · [Lokale Entwicklung](#lokale-entwicklung) · [Tests](#tests) · [Deploy](#deploy) · [Anmeldung und E-Mail](#anmeldung-und-e-mail) · [Google-Anmeldung einrichten](#google-anmeldung-einrichten) · [Schnittstelle für die App](#schnittstelle-für-die-app) · [Betrieb](#betrieb) · [Datenschutz und Sicherheit](#datenschutz-und-sicherheit) · [Bekannte Eigenheiten](#bekannte-eigenheiten) · [Fehlersuche](#fehlersuche)

## Aufbau

| Pfad | Zweck |
|---|---|
| `src/index.ts` | Einstieg und Routing |
| `src/oauth.ts` | Authorization Server und zwei geschützte Ressourcen (`/mcp`, `/api`) |
| `src/public/` | Seiten: Anmeldung, Einwilligung, Verbinden, Datenschutz, Konto löschen |
| `src/api/app.ts` | Sync-API der App (`/api/*`) |
| `src/api/coach.ts` | Coach-Guthaben: Proxy `POST /api/coach/messages`, `GET /api/coach/status` |
| `src/coach/` | Coach-Guthaben: `config.ts` (Variablen, Freigabe), `policy.ts` (Feldfilter, Wellness-Rahmen, Werkzeugsperre), `usage.ts` (Zähler, Punkte), `stream.ts` (Verbrauch aus dem SSE-Strom) |
| `src/mcp/server.ts` | MCP-Werkzeuge, Rate-Limit, Protokoll |
| `src/do/user-store.ts` | Durable Object je Nutzer (SQLite, Jurisdiktion `eu`): Tool-Cache, Vorschläge |
| `src/db/index.ts` | D1: Konten, Anmeldecodes, laufende Anmeldungen, Rate-Limits, Protokoll |
| `src/tools/defs.json` | Werkzeug-Definitionen (erzeugt aus den App-Quellen, siehe unten) |
| `src/tools/variants.ts` | erlaubte Cache-Paare (Werkzeug, Variante), Auswahl der Variante, Körperwerte-Werkzeuge |
| `src/tools/entries.ts` | Prüfung der Eingabe von `propose_entry` (Felder, Bereiche, Längen) |
| `src/tools/texts.ts` | Anleitung, Hinweistexte und Leitplanken, die der Server den Werkzeugen und Antworten beigibt |
| `scripts/setup.mjs` | Ein-Befehl-Setup (Node), Wrapper `setup.ps1` und `setup.sh` |
| `scripts/smoke.mjs` | Rauchtest für einen laufenden Server |

Zwei Ressourcen im selben Worker, damit die Zugriffsarten getrennt bleiben:

| Ressource (Audience) | Scopes | Wer |
|---|---|---|
| `https://<host>/mcp` | `baseline.read`, `baseline.propose` | Claude, ChatGPT, Inspector (KI-Clients) |
| `https://<host>/api` | `baseline.sync` | nur die Baseline-App |

Ein KI-Token kann die Sync-API nicht benutzen und ein App-Token nicht den MCP-Server. KI-Clients bekommen `baseline.sync` nie. Die App bekommt nach der Anmeldung keine Einwilligungsseite (es ist ihr eigener Server), KI-Clients immer.

Speicherorte: Gesundheitsinhalte nur im Durable Object (`jurisdiction("eu")`). D1 (Konten, Codes als Hash, Rate-Limits, Protokoll ohne Inhalte) wird vom Setup mit `--jurisdiction=eu` angelegt. KV enthält nur OAuth-Zustand (Grants, Tokens als Hash, Registrierungen) und kurzlebige Entwicklungscodes, nie Gesundheitsinhalte.

## Lokale Entwicklung

Voraussetzung: Node.js 22 oder neuer.

```bash
cd server
npm ci
npm run setup:local      # legt .dev.vars mit zufälligen Entwicklungswerten an und wendet die lokalen Migrationen an
npm run dev              # http://127.0.0.1:8787  (wrangler dev --local, DEV_MODE=1, EMAIL_MODE=log)
npm run smoke            # Rauchtest gegen http://127.0.0.1:8787
```

Statt `setup:local` geht auch: `.dev.vars.example` nach `.dev.vars` kopieren und `npx wrangler d1 migrations apply baseline-cloud --local` ausführen. `.dev.vars` wird nie eingecheckt.

Im Entwicklungsmodus (`DEV_MODE=1` **und** Loopback-Host `127.0.0.1` oder `localhost`) gilt:

- Die Code-Seite der E-Mail-Anmeldung zeigt den 6-stelligen Code an, und `GET /dev/last-code?email=<adresse>` liefert ihn (für Tests und Inspector). Es wird keine E-Mail versendet.
- Die Web-App darf sich mit `http://127.0.0.1:<port>/index.html` oder `http://localhost:<port>/index.html` als Redirect anmelden (wie die Android-App, ohne Einwilligungsseite).
- Ohne Jurisdiktions-Unterstützung der lokalen Laufzeit weicht der Zugriff auf den gewöhnlichen Durable-Object-Namensraum aus. In Produktion (`DEV_MODE=0`) bricht er stattdessen ab, statt Daten still außerhalb der EU abzulegen.

`DEV_MODE` darf nie auf dem echten Server gesetzt sein. Das Setup schreibt `DEV_MODE = "0"` in die Deploy-Konfiguration.

### Mit dem MCP Inspector ausprobieren

```bash
npx @modelcontextprotocol/inspector
```

Transport "Streamable HTTP", URL `http://127.0.0.1:8787/mcp`, im Reiter Authentication den OAuth-Ablauf starten (Registrierung läuft automatisch). Auf der Anmeldeseite E-Mail-Adresse eingeben, den Code von der nächsten Seite übernehmen, "Erlauben". Danach `tools/list`, `get_sync_status`, `propose_goal` aufrufen.

### Werkzeug-Definitionen

`src/tools/defs.json` wird aus den App-Quellen erzeugt (`../src/core/40-tools.js`, `41-tools-write.js`, `50-goals.js`, `34-importer.js`) und ist die Quelle für Namen, Beschreibungen und Eingabe-Schemas der MCP-Werkzeuge:

```bash
npm run defs         # neu erzeugen
npm run defs:check   # Exit 1, wenn die Datei von den App-Quellen abweicht
```

Es sind 25 Werkzeuge: 18 lesende (`get_sync_status`, `get_profile`, `get_config`, `get_training`, `get_body`, `get_blood_latest`, `get_bio_age`, `get_nutrition`, `get_supplements`, `get_goals`, `get_wellbeing`, `get_intake`, `get_injections`, `get_measurements`, `get_longevity`, `get_experiments`, `get_notes`, `get_proposals`) und 7 Vorschlags-Werkzeuge (`propose_config`, `propose_training_plan`, `propose_goal`, `propose_goal_update`, `propose_import`, `propose_nutrition_profile`, `propose_entry`).

Ändert sich ein Werkzeug in der App, muss `npm run defs` laufen und das Ergebnis mit eingecheckt werden. Der Test `test/integration/defs-drift.spec.ts` schlägt an, wenn `defs.json` von den App-Quellen abweicht, wenn ein direktes `log_*`-Werkzeug der App in `propose_entry` keine Art hat (oder umgekehrt) und wenn Namen, Pflichtfelder oder Eigenschaften eines Lese-Werkzeugs auseinanderlaufen. Er braucht keinen laufenden Server: `E2E_BASE_URL=http://127.0.0.1:1 npx vitest run --project e2e test/integration/defs-drift.spec.ts`.

Leitplanken stehen in den Beschreibungen und Antworten (`src/tools/texts.ts`): Die Daten sind vom Nutzer selbst erfasst ("Selbst erfasste Daten"), die KI stellt keine Diagnosen, gibt keine Therapieempfehlungen und keine Dosis-, Absetz- oder Kombinationsvorschläge für verschreibungspflichtige Mittel (Arztvorbehalt), im Notfall verweist sie an 112.

## Tests

```bash
npm run typecheck
npm test
```

`npm test` führt zwei vitest-Projekte aus:

- **workers** (`test/unit`): läuft in der Workers-Laufzeit (Miniflare über `@cloudflare/vitest-plugin`) mit echtem D1, KV und Durable Objects. Deckt ab: Discovery (Ressourcen- und Server-Metadaten, 401-Challenge, CORS), Registrierung (Redirect-Regeln, Rate-Limit), vollständiger Anmeldeablauf für App und KI-Client (E-Mail-Code, Einwilligung, PKCE, Refresh-Rotation, Ressourcen- und Scope-Trennung), CIMD mit gemocktem Dokumentabruf, Google-Anmeldung mit gemocktem Token-Endpunkt (`email_verified:false`, nonce, Aussteller, Zielgruppe, einmaliger state), E-Mail-Versand (Resend, Cloudflare-Binding), Rate-Limits und Body-Grenzen, Coach-Guthaben (`coach.spec.ts`: Freigabe, Feldfilter, Wellness-Rahmen, Werkzeugsperre, Kontingente, Verbrauch, Fehlerabbildung, Schlüsselschutz; Upstream gemockt), Sync-Roundtrip mit synthetischem Cache, alle MCP-Werkzeuge, Vorschlags-Lebenszyklus, Export, Kontolöschung (Durable Object, Konto, Grants, Tokens, anonymisiertes Protokoll).
- **e2e** (`test/integration`): startet `wrangler dev --local` auf einem freien Port und spricht es über HTTP an: Roundtrip mit dem offiziellen `@modelcontextprotocol/client` (OAuth inkl. Registrierung, `tools/list`, Lesen, Vorschlag, Sync, Export, Löschen, Messung der Antwortzeiten) sowie das Setup-Skript gegen eine wrangler-Attrappe (alle 9 Schritte, Idempotenz, Domain-Variante, Geheimnisse nur über stdin).

Alle Daten in Tests sind synthetisch (`test/fixtures/cache-sample.json`). Die Datenschutzerklärung wird beim Start der Tests aus `../store` erzeugt (`src/generated/`, gitignored, enthält die Eigentümerdaten aus `../store/owner.json`).

## Deploy

Du brauchst: ein Cloudflare-Konto (kostenlos genügt zum Start; 2FA einschalten), Node 22, optional eine Domain. Das Setup ruft nur `wrangler` und legt nichts außerhalb deines Kontos an.

```powershell
# Windows
cd server
.\setup.ps1 -DryRun                 # zeigt, was passieren würde
.\setup.ps1                         # richtet ein
# Falls PowerShell die Skriptausführung blockiert:
#   powershell -ExecutionPolicy Bypass -File .\setup.ps1
# oder ohne PowerShell:  npm run setup
```

```bash
# Linux, macOS
cd server
./setup.sh --dry-run
./setup.sh
# oder: npm run setup
```

Das Setup fragt nach der Google-Client-ID (Enter = später) und danach verdeckt nach dem Google-Client-Geheimnis. Geheimnisse werden nie in Dateien geschrieben, nie ausgegeben und nur über stdin an `wrangler secret put` übergeben.

| Parameter (PowerShell / Node) | Wirkung |
|---|---|
| `-GoogleClientId <id>` / `--google-client-id <id>` | Web-Client-ID aus der Google Cloud Console (kein Geheimnis) |
| `-Domain cloud.example.de` / `--domain cloud.example.de` | Worker unter eigener Domain (Custom Domain) statt `workers.dev` |
| `-Email off\|cloudflare\|resend\|log` / `--email …` | E-Mail-Code-Anmeldung, Standard `off` (`log` gilt nur lokal) |
| `-EmailFrom "Baseline <login@example.de>"` / `--email-from …` | Absender |
| `-EmailAllow a@x.de,b@y.de` / `--email-allow …` | E-Mail-Codes nur an diese Adressen |
| `-Coach off\|allowlist\|all` / `--coach …` | Coach-Guthaben (Standard `off`); ungleich `off` fragt in Schritt 5 verdeckt `ANTHROPIC_API_KEY` ab |
| `-CoachAllow a@x.de,b@y.de` / `--coach-allow …` | Konto-Adressen für `--coach allowlist` (Pflicht dort) |
| `-CoachModel <id>` / `--coach-model …` | Modell, das der Server erzwingt (Standard `claude-sonnet-5-5`) |
| `-Rotate` / `--rotate` | Geheimnisse neu erzeugen bzw. neu abfragen |
| `-Check` / `--check` | nur Status, nichts ändern |
| `-DryRun` / `--dry-run` | nur Befehle anzeigen |
| `-Local` / `--local` | lokale Entwicklung vorbereiten statt Deploy |
| `-NoSmoke` / `--no-smoke` | Rauchtest nach dem Deploy auslassen |

Die neun Schritte (jeder ist idempotent und meldet `OK`, `übersprungen`, `TODO` oder `FEHLER`):

1. **Anmeldung**: `wrangler whoami`, sonst `wrangler login` (Browser-Bestätigung durch dich).
2. **KV**: Namespace `baseline-cloud-OAUTH_KV` suchen oder anlegen.
3. **D1**: Datenbank `baseline-cloud` suchen oder mit `--jurisdiction=eu` anlegen. Eine vorhandene Datenbank wird auf EU-Jurisdiktion geprüft, soweit wrangler sie nennt; sonst weist das Setup darauf hin, sie im Dashboard zu prüfen. Es wird nie etwas automatisch gelöscht. Schreibt `wrangler.deploy.toml`.
4. **Migrationen**: `wrangler d1 migrations apply baseline-cloud --remote`.
5. **Geheimnisse**: `SESSION_SECRET` und `CODE_PEPPER` werden zufällig erzeugt (32 Byte); `GOOGLE_CLIENT_SECRET` (wenn eine Client-ID gesetzt ist) und `RESEND_API_KEY` (bei `resend`) und `ANTHROPIC_API_KEY` (bei `--coach` ungleich `off`) fragt das Setup verdeckt ab; ohne Terminal meldet es den Befehl als offenen Punkt. Vorhandene Geheimnisse bleiben unberührt, außer mit `--rotate`.
6. **Variablen und Bindings** in `wrangler.deploy.toml`: `GOOGLE_CLIENT_ID`, `EMAIL_MODE`, `EMAIL_FROM`, `EMAIL_ALLOWLIST`, `COACH_MODE`, `COACH_ALLOWLIST`, `COACH_MODEL`; bei `cloudflare` das Binding `[[send_email]]`; bei Domain `[[routes]]` mit `custom_domain = true`.
7. **Deploy**: `wrangler deploy -c wrangler.deploy.toml`, Adresse aus der Ausgabe lesen, als `BASE_URL` eintragen und bei Änderung erneut deployen. Beim ersten Deploy eines neuen Kontos fragt wrangler nach dem Namen deiner `workers.dev`-Subdomain.
8. **Rauchtest** (`scripts/smoke.mjs`): `/healthz`, Ressourcen- und Server-Metadaten (S256, CIMD, Registrierung), `POST /mcp` ohne Token gibt 401 mit `WWW-Authenticate`.
9. **Zusammenfassung**: Connector-Adresse, Google-Redirect-URI, Lösch-URL, Datenschutz-URL, `cloudUrl` für `store/owner.json` und die offenen Punkte.

Die Konto-IDs stehen nur in `wrangler.deploy.toml` und die gemerkten Eingaben (ohne Geheimnisse) in `.setup-state.json`; beide sind gitignored. `wrangler.toml` bleibt konto-neutral. Erneuter Lauf mit denselben Eingaben ändert nichts; spätere Deploys: `npm run deploy` oder erneut `npm run setup`.

Nach dem Deploy: in der App `cloudUrl` (aus `store/owner.json`) auf die ausgegebene Adresse setzen, App neu bauen, Cloud einschalten, anmelden, synchronisieren. Dann in Claude unter Customize > Connectors einen benutzerdefinierten Connector mit der Adresse `https://<host>/mcp` anlegen (die Seite `/connect` des Servers erklärt Claude und ChatGPT Schritt für Schritt).

## Anmeldung und E-Mail

Es gibt zwei Anmeldearten, die du unabhängig voneinander einschaltest.

**Google** (kein Versanddienst und keine Domain nötig): Client-ID als Variable, Client-Geheimnis als Wrangler-Secret. Fordert nur `openid email` an. Der Server prüft Aussteller, Zielgruppe, Ablauf, nonce und `email_verified` des ID-Tokens und nutzt Google nur zur Identität (keine Google-Daten, kein Refresh-Token).

**E-Mail-Code** (6 Ziffern, 10 Minuten, 5 Versuche): braucht einen Versanddienst. `EMAIL_MODE` bestimmt ihn:

| Modus | Voraussetzung | Empfänger |
|---|---|---|
| `off` (Standard) | nichts | kein E-Mail-Login; die Anmeldeseite zeigt nur Google |
| `log` | nur lokal (`DEV_MODE=1`, Loopback) | kein Versand; Code erscheint auf der Seite und unter `/dev/last-code` |
| `resend` | Resend-Konto und API-Schlüssel (Secret `RESEND_API_KEY`) | mit verifizierter Domain beliebig; ohne Domain über `onboarding@resend.dev` nur an die Adresse deines Resend-Kontos (Resend: "Testing only") |
| `cloudflare` | Cloudflare Email Service (Beta), onboardete Absenderdomain, Binding `send_email` | beliebige Empfänger nur im Workers-Paid-Plan; an verifizierte Zieladressen auch im Free-Plan |

**Ohne Domain (Ausgangslage, Standardpfad)**: Dein Cloudflare-Konto hat keine Domain, der Worker läuft unter `https://baseline-cloud.<konto>.workers.dev`. Google-Login funktioniert damit für alle Nutzer. E-Mail-Codes sind nur eingeschränkt möglich: Cloudflare Email Service braucht eine Absenderdomain; die Resend-Sandbox sendet nur an die Adresse deines Resend-Kontos. Für dich selbst reicht das:

```bash
npm run setup -- --google-client-id <id> --email resend --email-from "Baseline <onboarding@resend.dev>" --email-allow deine@adresse.de
```

(`--email-allow` begrenzt die Codes auf deine Adresse; bei allen anderen Adressen antwortet die Seite gleich, sendet aber nichts, damit nicht erkennbar ist, welche Adressen freigeschaltet sind.)

**Mit Domain (ohne Codeänderung zuschaltbar)**: Domain bei Cloudflare als Zone führen, dann

```bash
npm run setup -- --domain cloud.example.de --email cloudflare --email-from "Baseline <login@example.de>"
# oder mit Resend (Domain dort verifizieren, Region eu-west-1, DNS-Einträge in der Cloudflare-Zone setzen):
npm run setup -- --domain cloud.example.de --email resend --email-from "Baseline <login@example.de>"
```

Bei `cloudflare` müssen Domain und Absender bei Email Service (Cloudflare-Dashboard > Email > Email Service) eingerichtet sein ("Onboard domain"; die DNS-Einträge für SPF, DKIM und DMARC setzt der Dialog in deiner Zone). Der Worker wechselt mit `--domain` auf die Custom Domain (`workers_dev = false`); die bisherige `workers.dev`-Adresse gilt dann nicht mehr, Connectoren und die App müssen auf die neue Adresse zeigen.

## Google-Anmeldung einrichten

Einmalig in der Google Cloud Console (Google Auth Platform, kein Billing nötig). Wenn sich die Oberfläche ändert, gelten die Begriffe, nicht die Reihenfolge der Klicks.

1. `https://console.cloud.google.com/projectcreate`: Projektname `Baseline Cloud`, Erstellen, Projekt auswählen.
2. Google Auth Platform: "Get started". App name `Baseline`, Support-E-Mail = deine Adresse, Audience **External**, Kontakt-E-Mail = deine Adresse, Richtlinie akzeptieren, Create.
3. Data access: Scopes `openid` und `.../auth/userinfo.email` hinzufügen (keine sensiblen Scopes, daher keine Verifizierung; kein Logo hochladen, das löst eine Markenprüfung aus). Der Server fragt nur `openid email` ab.
4. Audience: Der Status "Testing" reicht für `openid email` (Veröffentlichen ist ohne Prüfung möglich, aber nicht nötig).
5. Clients > Create client: Application type **Web application**, Name `Baseline Cloud Worker`. Authorized redirect URIs: `https://<host>/login/google/callback` (die genaue Adresse nennt dir die Zusammenfassung des Setups) und für lokale Tests `http://127.0.0.1:8787/login/google/callback`. Create.
6. Einfachster Weg: im Dialog nach „Create“ auf **Download JSON** klicken. Das Setup findet die Datei `client_secret_….json` im Ordner Downloads selbst (fragt kurz nach) oder bekommt sie mit `-GoogleJson <Pfad>` bzw. `--google-json <Pfad>`; Client-ID und Secret werden daraus übernommen, das Secret geht nur über stdin an wrangler. Danach die Datei löschen. Alternativ: **Client ID** kopieren und dem Setup geben (`--google-client-id` bzw. Prompt). Das **Client secret** gibst du nur im verdeckten Prompt des Setups ein (oder `npx wrangler secret put GOOGLE_CLIENT_SECRET -c wrangler.deploy.toml`). Die JSON-Datei brauchst du nicht; falls du sie heruntergeladen hast, lösche sie danach.

## Schnittstelle für die App

Basisadresse `BASE` = Adresse des Workers (aus `store/owner.json` als `cloudUrl`). Die App ist ein öffentlicher OAuth-Client (kein Client-Geheimnis).

| Schritt | Aufruf |
|---|---|
| Registrieren (einmalig, `client_id` merken) | `POST BASE/oauth/register`, JSON `{client_name:"Baseline App", redirect_uris:["app.baselinehealth://auth"], token_endpoint_auth_method:"none", grant_types:["authorization_code","refresh_token"], response_types:["code"]}` → `client_id`. Registrierungen gelten 365 Tage; bei `invalid_client` neu registrieren. |
| Anmelden (Custom Tab) | `GET BASE/authorize?response_type=code&client_id=…&redirect_uri=app.baselinehealth://auth&scope=baseline.sync offline_access&state=…&code_challenge=…&code_challenge_method=S256&resource=BASE/api` |
| Rückkehr | 302 auf `app.baselinehealth://auth?code=…&state=…&iss=BASE` (`state` prüfen) |
| Token holen | `POST BASE/oauth/token` (form-urlencoded): `grant_type=authorization_code&code&redirect_uri&client_id&code_verifier` (optional `resource=BASE/api`) |
| Erneuern | `POST BASE/oauth/token`: `grant_type=refresh_token&refresh_token&client_id`; das Refresh-Token wird bei jeder Erneuerung ersetzt, das neue speichern. Access-Token 8 Stunden, Refresh-Token 180 Tage. |

Wichtig: Die App fordert die Ressource **`BASE/api`** an (nicht `/mcp`); lässt sie `resource` weg, bindet der Server das Token ebenfalls an `/api`. Für die Web-Entwicklung der App ist `http://127.0.0.1:<port>/index.html` (oder `localhost`) als Redirect erlaubt, aber nur bei `DEV_MODE=1`.

Sync-API (alle Aufrufe mit `Authorization: Bearer <access_token>`, Antworten mit `Cache-Control: no-store`):

| Route | Zweck |
|---|---|
| `PUT /api/cache` | Vollersatz des Tool-Caches: `{stand:ISO, app:{version,platform}, koerperdaten:boolean, items:[{tool, variant, hash, data}]}` → `{ok, stored, removed, dropped, stand, proposals_open}`. Grenzen: 512 KB gesamt, höchstens 40 Einträge, je Eintrag `data` höchstens 24 KB, Variantenname höchstens 20 Zeichen, 60 Aufrufe je 15 Minuten. Erlaubt sind nur die Paare aus der Tabelle unten (genau die aus `src/tools/variants.ts`; ein anderes Paar ergibt 400 `invalid_cache`, ebenso ein doppeltes Paar). Die Körperwerte-Werkzeuge (`get_body`, `get_wellbeing`, `get_longevity`, `get_measurements`) werden ohne `koerperdaten:true` verworfen (`dropped`) und nie ausgeliefert. Was nicht mitkommt, wird gelöscht. |
| `GET /api/state` | Zustand: Nutzer, `stand`, `koerperdaten`, Einträge (`tool`, `variant`, `bytes`, `updated`), Vorschlagszähler, verbundene Anwendungen, Server |
| `GET /api/proposals?status=offen` | Vorschläge mit Inhalt: `{proposals:[{id, tool, input, source, status, created}]}` (`created` ISO-UTC, neueste zuerst, höchstens 200); `status` = `offen`, `abgeholt`, `uebernommen`, `verworfen`, `alle` |
| `POST /api/proposals/:id/status` | `{status:"abgeholt"\|"uebernommen"\|"verworfen", note?}`; `uebernommen` und `verworfen` sind endgültig (409 bei Wechsel) |
| `GET /api/export` | alle gespeicherten Daten des Nutzers samt Protokoll (Auskunft, Portabilität) |
| `DELETE /api/account` | löscht Durable Object, Grants und Tokens, Konto und Anmelderest; das Protokoll wird anonymisiert |

Die `tool`-Werte der Vorschläge sind die Namen der App-Werkzeuge (`set_config`, `save_training_plan`, `create_goal`, `update_goal`, `propose_import`, dazu bei `propose_entry` je Art das `log_*`-Werkzeug bzw. `add_note`, siehe unten); `input` ist das Argument dafür. Bei `propose_config` entfernt der Server `patch.ai` (KI-Einstellungen sind nie von außen vorschlagbar). Fehler kommen als `{error, detail?}` mit passendem Status (400, 401, 403, 404, 409, 413, 429 mit `Retry-After`).

### Coach-Guthaben (`/api/coach/…`)

Proxy zur Anthropic-Messages-API mit dem Schlüssel des Betreibers (Secret `ANTHROPIC_API_KEY`), standardmäßig aus. Zugriff nur mit App-Token (wie die übrige Sync-API, inklusive des allgemeinen Limits). Konzept, Variablen, Kontingente, Werkzeugsperre und offene Datenschutzpunkte: `../docs/CLOUD.md`, Abschnitt „Coach-Guthaben“.

| Route | Zweck |
|---|---|
| `GET /api/coach/status` | immer 200: `{enabled, reason?: "disabled"\|"not_allowed", model, limits:{daily_requests, monthly_points, max_tokens, max_images, pdf, max_body_kb}, today:{requests, remaining, resets_in}, month:{period, requests, input_tokens, output_tokens, cache_read, cache_write, points, remaining}, global_today:{remaining}}`. Kein Protokolleintrag, zählt nicht als Coach-Anfrage. |
| `POST /api/coach/messages` | Body im Format der Anthropic-Messages-API (`messages`, `system`, `tools`, `max_tokens`, `stream:true`). Antwort 200 `text/event-stream`, der Upstream-Strom unverändert. |

Fehler als `{error, detail?, scope?}`:

| Status | `error` | Ursache |
|---|---|---|
| 401 / 403 / 429 | (bestehend) | Token fehlt, falscher Scope oder Art; `rate_limited` des allgemeinen Limits |
| 403 | `coach_disabled` | `COACH_MODE` ist `off` (oder unbekannt) oder `ANTHROPIC_API_KEY` fehlt |
| 403 | `coach_not_allowed` | Modus `allowlist`, Konto steht nicht in `COACH_ALLOWLIST` |
| 413 | `payload_too_large` | Anfrage größer als `COACH_MAX_BODY_KB` (auch Upstream-413) |
| 400 | `invalid_json`, `invalid_request` | kein JSON; Feld oder Block nicht erlaubt (`detail` nennt das Feld); `stream:false` (`detail` beginnt mit `stream_required`); nach der Bereinigung bleibt keine Nachricht |
| 429 | `quota_exceeded` | `scope`: `day` (je Konto), `global`, `month` (Punkte); `Retry-After` in Sekunden |
| 400 | `upstream_rejected` | Anthropic lehnt die Anfrage ab; `detail` ist deren Meldung, von Schlüsselresten bereinigt |
| 429 / 503 / 529 | `upstream_busy` | Anthropic überlastet; `Retry-After` durchgereicht (Standard 30) |
| 502 | `upstream_config` | Anthropic antwortet 401, 403 oder 404 (Schlüssel, Rechte, Modell); `detail` nur „Status NNN“, im Log `coach_upstream NNN` |
| 502 | `upstream_unreachable`, `upstream_error` | Netzfehler; sonstiger Fehler bei Anthropic |
| 504 | `upstream_timeout` | keine Antwort-Header innerhalb `COACH_TIMEOUT_MS` |

Der Schlüssel erscheint nie in Antworten, Protokoll oder Log (der Test `Schlüsselschutz` in `test/unit/coach.spec.ts` prüft das). Die Tests mocken `fetch` auf `api.anthropic.com`; es gibt keinen echten Netzaufruf.

### Erlaubte Cache-Paare (Werkzeug, Variante)

Die App schickt je Paar die Ausgabe des gleichnamigen App-Werkzeugs mit den angegebenen Argumenten. 31 Paare sind erlaubt; mit `koerperdaten:false` bleiben 18 übrig (die 13 Paare der Körperwerte-Werkzeuge entfallen).

| Werkzeug | Variante (`variant`) | Argumente des App-Werkzeugs für diese Variante | Körperwerte |
|---|---|---|---|
| `get_profile` | `-` | keine | nein |
| `get_config` | `-` | keine | nein |
| `get_training` | `days=7`, `days=14`, `days=28`, `days=60`, `days=120` | `days` = Zahl | nein |
| `get_body` | `days=7`, `days=14`, `days=30`, `days=60` | `days` = Zahl | ja |
| `get_blood_latest` | `-` | keine | nein |
| `get_bio_age` | `-` | keine | nein |
| `get_nutrition` | `-` | keine | nein |
| `get_supplements` | `alle=0`, `alle=1` | `alle` = false / true | nein |
| `get_goals` | `alle=0`, `alle=1` | `alle` = false / true | nein |
| `get_wellbeing` | `days=14`, `days=30` | `days` = Zahl | ja |
| `get_intake` | `days=30` | `days: 30` | nein |
| `get_injections` | `days=90` | `days: 90` | nein |
| `get_experiments` | `-` | keine; die ungefilterte Liste (alle Status), der Server filtert bei `status` selbst anhand von `experimente[].status` | nein |
| `get_longevity` | `-` | keine | ja |
| `get_measurements` | `art=gewicht`, `art=blutdruck`, `art=griffkraft`, `art=vo2max`, `art=kz`, `art=taille` | `art` = die Messart (`art=kz` ist `koerperzusammensetzung`; Variantennamen sind auf 20 Zeichen begrenzt), `days: 90`; der Name der Variante trägt nur die Art, der Zeitraum ist fest 90 Tage | ja |
| `get_notes` | `days=30` | `days: 30` | nein |

Auswahl beim Lesen: Bei Varianten mit `days` liefert der Server die nächstgrößere vorhandene (sonst die größte) und nennt sie in `zeitraum_gerundet_auf`; ohne Angabe gilt der Standard des App-Werkzeugs. Bei `get_measurements` kommt die Variante zur Messart, `zeitraum_gerundet_auf` ist immer 90. Liegt eine Messart (noch) nicht im Cache, etwa weil die App älter ist, antwortet der Server mit einer Fehlermeldung, die die Arten nennt. Blutdruck und Gewicht liefert die App ab dieser Version kompakt (`format: 2`, `felder`, `werte` als Zeilen, `quellen`, `gezeigt`, bei Kürzung `hinweis_gekuerzt`; ältere Apps liefern Objekte, oder einen abgeschnittenen Text mit `gekuerzt: true`), der Server reicht die Daten unverändert durch. Fehlt die Variante im Cache, meldet der Server, dass die Auswertung noch nicht auf dem Server liegt, und rät dem Nutzer, die App zu öffnen. Insgesamt sind höchstens 40 Einträge je Sync erlaubt; mit allen 31 Paaren sind noch 9 frei.

### Einträge vorschlagen (`propose_entry`)

Ein KI-Client (Scope `baseline.propose`) kann einen einfachen Tagebucheintrag **vorschlagen**; er wird nie ohne Bestätigung gespeichert. Aufruf:

```json
{ "art": "wellbeing", "input": { "werte": { "stimmung": 4 }, "notiz": "gut geschlafen" } }
```

`art` (Pflicht) wählt die Eintragsart, `input` (Pflicht) die Felder des zugehörigen App-Werkzeugs (Namen, Typen und Aufzählungen stehen in `defs.json` unter `entries`; `datum` JJJJ-MM-TT, `zeit` HH:MM). Der Server speichert den Vorschlag so, dass die App ihn mit dem passenden Werkzeug ausführt:

| `art` | gespeichertes `tool` | Pflichtfelder in `input` |
|---|---|---|
| `wellbeing` | `log_wellbeing` | mindestens eines aus `werte`, `symptome`, `notiz`, `morgen` |
| `intake` | `log_intake` | `zeit` |
| `injection` | `log_injection` | `praeparat` |
| `measurement` | `log_measurement` | `art` (gewicht, koerperfett, blutdruck, griffkraft, vo2max, koerperzusammensetzung, taille) und die Werte dazu: `wert` (gewicht, koerperfett, vo2max, taille), `sys` und `dia` (blutdruck), `links_kg` und/oder `rechts_kg` (griffkraft), `felder` (koerperzusammensetzung); `groesse` wird abgelehnt mit Verweis auf `propose_config` |
| `note` | `add_note` | `text` |
| `meal` | `log_meal` | `items` |
| `set` | `log_set` | `uebung` und `wdh` oder `sekunden` |
| `day` | `log_day` | keine |
| `session` | `log_session` | `uebungen` |

Antwort an den Client: `{status:"wartet_auf_bestaetigung", vorschlag_id, art, hinweis}`. Der Vorschlag erscheint in `GET /api/proposals` als `{id, tool:"log_wellbeing", input:{…}, source:<Clientname>, status:"offen", created}`; `source` nennt den Herkunftsclient (zum Beispiel "Claude"), den die App auf der Vorschlagskarte anzeigen soll. `get_proposals` (KI-Seite) zeigt ihn als `werkzeug:"propose_entry"` mit `art`, aber ohne Inhalt.

Was der Server prüft, bevor er speichert:

- `art` muss eine der neun Arten sein, `input` ein Objekt mit höchstens 16 KB; unbekannte Felder auf oberster Ebene, falsche Typen, Werte außerhalb der Aufzählungen und die Pflichtfelder der Tabelle ergeben einen Werkzeugfehler (`isError`) mit lesbarem Text, der Client kann korrigieren und es erneut versuchen.
- Felder, die mit `_` beginnen, entfernt der Server (private Felder der App wie `_id` kommen nie von außen). Texte höchstens 2000 Zeichen, Listen höchstens 100 Einträge, Verschachtelung höchstens 6 Ebenen, die Schlüssel `__proto__`, `constructor` und `prototype` sind verboten.
- `datum` muss ein echtes Kalenderdatum ab 2000 sein und darf höchstens einen Tag nach dem heutigen UTC-Datum liegen; Wertebereiche wie in der App (zum Beispiel Befinden 1 bis 5).
- Derselbe Eintrag (gleiches `tool`, gleiche Felder), der schon `offen` oder `abgeholt` ist, wird nicht doppelt angelegt; der Client bekommt die vorhandene `vorschlag_id` zurück. Es gelten die allgemeinen Grenzen: höchstens 50 offene Vorschläge, 64 KB je Vorschlag.
- Im Protokoll steht nur `proposal_new` mit `propose_entry:<art>`, nie der Inhalt.

Für die App (Abholen und Übernehmen): Die Prüfung des Servers ist eine Vorabprüfung. Die App führt beim Übernehmen das Werkzeug `tool` mit `input` aus und prüft dabei erneut gegen ihre lokalen Daten (Übungskatalog, Lebensmittel, Geräte); `input` kann `datum` und `zeit` weglassen, dann gilt "heute" bzw. die aktuelle Zeit in der Zeitzone des Geräts. Da ein Vorschlag erst später übernommen wird, sollte die App fehlendes `datum` und `zeit` aus `created` (in Gerätezeit) füllen, nicht aus dem Zeitpunkt des Übernehmens. Nach dem Ausführen: `POST /api/proposals/:id/status` mit `uebernommen`; schlägt die Prüfung der App fehl, `verworfen` mit `note`.

`src/tools/defs.json` liefert die Werkzeug-Definitionen als `[{name, description, inputSchema, mutates, appTool, variants}]`. Lese-Werkzeuge übernehmen Beschreibung und Schema wörtlich aus der App (der Server hängt zur Laufzeit den Hinweistext an); Vorschlags-Werkzeuge verweisen mit `appTool` auf das App-Werkzeug.

## Betrieb

**Kosten.** Der Workers-Free-Plan reicht für dich und wenige Tester (100.000 Anfragen pro Tag; KV 1.000 Schreibvorgänge pro Tag; jede Anmeldung kostet etwa 3 bis 4, jede Token-Erneuerung 2 bis 3). Mit Zugriffstokens von 8 Stunden bleibt das bis etwa 80 aktive Clients im Rahmen. Workers Paid (5 US-Dollar im Monat) wird nötig für Cloudflare Email Service an beliebige Empfänger und ab etwa 80 bis 100 aktiven Nutzern. Eine Domain kostet etwa 10 Euro im Jahr.

**Aufräumen (Cron, täglich 03:17 UTC).** Abgelaufene Codes und unfertige Anmeldungen, Zähler älter als ein Tag, Protokoll älter als 90 Tage, abgelaufene OAuth-Daten in KV (fortsetzbar) und Konten ohne Anmeldung und Sync seit 18 Monaten werden gelöscht.

**Grenzen (je Nutzer, falls nicht anders genannt).** Code-Anforderung: 3 je Adresse in 15 Minuten und 10 je Absenderadresse in der Stunde; Code-Prüfung: 5 Versuche je Code und 30 je Absenderadresse und Stunde; Registrierung: 20 je Absenderadresse und Stunde; Sync-API: 600 Aufrufe je 15 Minuten, `PUT /api/cache` 60; MCP-Werkzeuge: 120 Aufrufe je 15 Minuten. Vorschläge: höchstens 64 KB je Vorschlag, 50 offene, `propose_import` höchstens 400 Zeilen, `propose_entry` höchstens 16 KB Eingabe.

**Protokoll.** Nur Ereignis, Zeit, Nutzer-ID, Clientname (gekürzt) und Werkzeugname, nie Inhalte, Codes oder Tokens. Nach Kontolöschung wird die Nutzer-ID im Protokoll auf `gelöscht` gesetzt. Der Worker schreibt nur Fehlercodes ins Log (kein `console.log` von Daten); die Beobachtbarkeit von Workers ist standardmäßig aus.

**Geheimnisse erneuern.** `npm run setup -- --rotate` erzeugt `SESSION_SECRET` und `CODE_PEPPER` neu (laufende Anmeldungen müssen dann neu starten, Tokens bleiben gültig) und fragt Google-Client-Geheimnis und Resend-Schlüssel neu ab.

**Vorfall.** Zugriff sofort beenden: `npx wrangler delete -c wrangler.deploy.toml` entfernt den Worker; Verbindungen einzelner Nutzer beendet `DELETE /api/account` oder die Seite `/account/delete`. Google-Client-Geheimnis in der Google Cloud Console zurücksetzen und mit `--rotate` neu eintragen.

**Konto löschen.** Nutzer: in der App "Sync beenden und Serverdaten löschen" oder `https://<host>/account/delete` (Anmeldung, Bestätigung). Das ist auch die Lösch-URL für die Play Console.

## Datenschutz und Sicherheit

- Gesundheitsinhalte liegen im Klartext im Durable Object des Nutzers (EU-Jurisdiktion, Cloudflare verschlüsselt den Speicher). Es gibt **keine Ende-zu-Ende-Verschlüsselung**: Der Server muss die Inhalte lesen können, um sie der KI zu liefern. Der Worker-Code selbst läuft im nächstgelegenen Rechenzentrum; die EU-Jurisdiktion bindet die Speicherung, nicht jede kurzzeitige Verarbeitung.
- Die KI-Anbieter (Anthropic, OpenAI) verarbeiten, was ihre Clients abrufen, nach eigenen Datenschutzbestimmungen, auf Veranlassung des Nutzers über dessen eigenes Konto.
- Zugriffstoken sind an ihre Ressource gebunden (RFC 8707) und werden vor jedem geschützten Aufruf vom OAuth-Provider geprüft; die Nutzer-ID kommt nur aus dem Token, nie aus der Anfrage. Tokens in der Adresszeile (`?access_token=`) werden nicht akzeptiert.
- Anmeldecodes liegen nur als Hash (mit Pepper und Anmelde-ID) in D1. Die Anmeldeseiten setzen `Content-Security-Policy`, `X-Frame-Options: DENY` und `Referrer-Policy: no-referrer`; das kurzlebige Sitzungs-Cookie (HMAC, 20 Minuten, `HttpOnly`, `SameSite=Lax`, `Secure` unter https) bindet den Browser an genau eine Anmeldung.
- Die Datenschutzerklärung unter `/privacy` ist die der App (`../store/privacy-de.html`, `privacy-en.html`), beim Build mit den Eigentümerdaten aus `../store/owner.json` ergänzt. `{{CLOUD_HOST}}` und `{{EMAIL_PROVIDER}}` setzt der Worker zur Laufzeit.

## Bekannte Eigenheiten

- **Refresh-Rotation mit Kulanz**: Der OAuth-Provider hält das vorherige Refresh-Token gültig, bis das neue zum ersten Mal benutzt wurde (verlorene Antworten). Erst danach ist das alte ungültig.
- **Zwei Ressourcen statt einer**: Die App meldet sich für `…/api`, KI-Clients für `…/mcp` (der Plan sah für die App `…/mcp` vor; das lässt sich mit getrennten Audiences nicht vereinbaren).
- **Abhängigkeiten**: Die im Plan genannten Pakete `arctic` und `@cloudflare/vitest-pool-workers` sind veraltet (deprecated) und wurden ersetzt: Die Google-OIDC-Anmeldung ist selbst geschrieben (rund 60 Zeilen), die Tests nutzen `@cloudflare/vitest-plugin`. `package.json` enthält `overrides` für `vitest` (feste Version), weil npm sonst beim Auflösen der Peer-Abhängigkeiten abbricht.
- **MCP-SDK v2**: Der Server nutzt `@modelcontextprotocol/server` 2.4.0 im zustandslosen Modus (`createMcpHandler`, `legacy: "stateless"`). Ältere Clients aus der Zeit vor v2 sprechen das Streamable-HTTP-Protokoll der Spezifikation 2025-06-18; der Test in `test/unit` verwendet diese Form, der Roundtrip in `test/integration` den offiziellen v2-Client.
- **Nicht enthalten**: Die optionale Fallback-Seite `/app/return` (für den Fall, dass der Browser das Schema `app.baselinehealth://` nicht öffnet) gibt es nicht; die App bekommt den Redirect direkt per 302.

## Fehlersuche

| Symptom | Ursache und Abhilfe |
|---|---|
| Setup: "Mehrere Konten" | `CLOUDFLARE_ACCOUNT_ID` auf das gewünschte Konto setzen und neu starten |
| Setup: Rauchtest nicht bestanden direkt nach dem ersten Deploy | Eine frische `workers.dev`-Adresse braucht manchmal einige Sekunden; `npm run smoke -- https://<host>` wiederholen |
| Anmeldeseite: "keine Anmeldeart eingerichtet" | Weder Google (Client-ID und Geheimnis) noch ein E-Mail-Dienst gesetzt: `npm run setup -- --google-client-id <id>` |
| Google: `redirect_uri_mismatch` | Die Redirect-URI in der Google Console muss exakt `https://<host>/login/google/callback` lauten |
| E-Mail-Code kommt nicht an | Spam-Ordner; bei `resend` ohne Domain nur an die Adresse des Resend-Kontos; bei `cloudflare` Domain onboardet? `EMAIL_ALLOWLIST` gesetzt? |
| App meldet `invalid_target` | Die App muss `resource=BASE/api` senden (oder weglassen) |
| Coach: App zeigt „Baseline-Guthaben“ nicht | Cloud nicht angemeldet, `COACH_MODE=off`, `ANTHROPIC_API_KEY` fehlt (`GET /api/coach/status` mit dem App-Token prüfen: `enabled`, `reason`) oder Konto nicht in `COACH_ALLOWLIST` |
| Coach: 502 `upstream_config` | Anthropic lehnt Schlüssel oder Modell ab: Schlüssel im Workspace prüfen und neu setzen (`npx wrangler secret put ANTHROPIC_API_KEY -c wrangler.deploy.toml`), `COACH_MODEL` prüfen; im Worker-Log steht nur der Status |
| Coach: 429 `quota_exceeded` | `scope` zeigt, welches Kontingent erreicht ist (`day`, `global`, `month`); Grenzen in `wrangler.toml` anpassen und deployen |
| Connector in Claude zeigt Fehler | `npm run smoke -- https://<host>` ausführen; die Adresse muss mit `/mcp` enden |
| `npm ci` bricht mit "edgesOut" ab | `package.json` enthält die nötigen `overrides`; `node_modules` und `package-lock.json` unverändert lassen und `npm ci` verwenden (nicht `npm install`) |
