# Texte: Baseline Cloud und KI-Connector

Wortlaut für die App (Bereich "Cloud & KI-Connector", Einstellungen, Löschdialog), für die Seiten des Servers und für die Anleitungen. Die App (`src/modules/cl/**`, `src/modules/st/script.js`) und der Server (`server/src/public/pages.ts`) übernehmen die Texte wörtlich; Änderungen gehören zuerst hierher und werden dann an beiden Stellen nachgezogen. Anrede "du", keine Emojis, keine Diagnose- oder Therapiebegriffe. `{{CLOUD_HOST}}` steht für den Host des Servers (die App setzt ihn aus der Server-Adresse ein).

Zusammenhang: `store/privacy-de.html` (Abschnitt 6), `store/data-safety.md` (Abschnitt Baseline Cloud), `docs/CLOUD.md` (Betrieb). Alle vier sagen dasselbe; bei Änderungen gemeinsam anpassen.

## 1. Einwilligung (Opt-in-Sheet "Baseline Cloud einrichten")

Titel: **Baseline Cloud einrichten**

Einleitung:
> Mit Baseline Cloud kannst du deine Daten aus deinem eigenen Claude- oder ChatGPT-Konto abfragen. Dazu lädt die App Zusammenfassungen (dieselben, die der Coach in der App nutzt) auf einen Server hoch. Das ist freiwillig. Ohne Einschalten verlässt nichts das Gerät.

Abschnitt "Was hochgeladen wird":
> Fertige Zusammenfassungen, keine Rohdaten:
> - Profil (Name, Geburtsdatum, Geschlecht, Ziele) und App-Konfiguration ohne KI-Schlüssel und Einwilligungen
> - neueste Blutwerte und biologisches Alter
> - Ernährung (Tagesübersicht und Referenztag), Supplements und Medikamente, Einnahme-Log, Injektions-Log
> - Training (zusammengefasst, bis zu 120 Tage), Ziele, Experimente, Notizen
> - nur mit dem Schalter "Körperwerte einschließen": Schlaf, Puls, HRV, Gewicht, Blutdruck, Befinden, Longevity-Messwerte (bis zu 90 Tage, als Tageswerte)

Abschnitt "Was nicht hochgeladen wird":
> Keine Rohdaten und Messreihen, keine Fotos, keine Chats mit dem Coach, keine API-Schlüssel, keine Einwilligungs- oder Kaufdaten, keine Dateien.

Abschnitt "Wo die Daten liegen":
> Auf dem Baseline-Server bei Cloudflare. Die Zusammenfassungen liegen in Rechenzentren mit EU-Jurisdiktion (Durable Objects), ebenso das Konto (D1). Anmelde- und Token-Daten liegen im global replizierten Speicher von Cloudflare, ohne Gesundheitsinhalte. Eine Anfrage kann kurzzeitig in einem nahen Rechenzentrum außerhalb der EU verarbeitet werden.

Abschnitt "Keine Ende-zu-Ende-Verschlüsselung":
> Die Übertragung ist per HTTPS verschlüsselt, und Cloudflare verschlüsselt den Speicher. Der Server kann die Zusammenfassungen aber im Klartext lesen. Das ist nötig, damit Claude oder ChatGPT sie abrufen können. Eine Ende-zu-Ende-Verschlüsselung ist deshalb nicht möglich.

Abschnitt "Wann Daten fließen und wer sie sieht":
> Die App überträgt beim Öffnen und beim Zurückkehren in die App (höchstens einmal pro Stunde), kurz nach Änderungen und wenn du "Jetzt synchronisieren" tippst. Im Hintergrund läuft nichts. Sehen kann die Zusammenfassungen nur dein Konto. Anthropic (Claude) oder OpenAI (ChatGPT) erhalten Inhalte nur, wenn du den Connector in deinem eigenen Konto verbindest und dort eine Frage stellst. Beide verarbeiten sie nach ihren eigenen Datenschutzbestimmungen. Claude und ChatGPT können nur Vorschläge anlegen; nichts wird ohne deine Bestätigung in der App übernommen.

Abschnitt "Löschen und Widerruf":
> Du kannst jederzeit in der App "Sync beenden und Serverdaten löschen" wählen oder auf `https://{{CLOUD_HOST}}/account/delete` Konto und Serverdaten löschen. Der Server hält Zusammenfassungen, bis du sie löschst; Konten ohne Anmeldung und Sync seit 18 Monaten werden gelöscht. Die Daten auf deinem Gerät bleiben unverändert.

Abschnitt "Verantwortlich":
> Verantwortlich ist der Entwickler der App (Angaben in der Datenschutzerklärung). Auftragsverarbeiter ist Cloudflare, Inc. Die Anmeldung läuft über Google oder einen E-Mail-Code; Google ist für die Anmeldung eigener Verantwortlicher.

Link: "Datenschutzerklärung" (`https://{{CLOUD_HOST}}/privacy`).

Pflicht-Kontrollkästchen:
> Ich willige in die Verarbeitung meiner Gesundheitsdaten auf dem Baseline-Server ein (Art. 9 Abs. 2 lit. a DSGVO). Ich kann die Einwilligung jederzeit widerrufen.

Optionales Kontrollkästchen (nur aktiv, wenn der Körperdaten-Schalter der KI-Einwilligung an ist):
> Körperwerte (Schlaf, Puls, HRV, Gewicht, Blutdruck, Befinden, Longevity-Messwerte) einschließen

Hinweis darunter: "Körperwerte in der Cloud setzen den Körperdaten-Schalter der KI-Einwilligung (Einstellungen, KI) voraus."

Schaltflächen: **Abbrechen** / **Einschalten und anmelden**

## 2. Kurzerklärung in den Einstellungen

Abschnittstitel: **Baseline Cloud & KI-Connector**

Statuszeilen:
- Aus: "Aus. Nichts verlässt dein Gerät."
- Eingerichtet, angemeldet: "Eingerichtet, angemeldet als {email}. Letzter Sync: {zeit}."
- Anmeldung nötig: "Anmeldung nötig. Tippe auf Anmelden."
- Fehler: "Sync fehlgeschlagen: {meldung}"

Untertitel: "Zusammenfassungen deiner Daten für Claude oder ChatGPT, freiwillig und jederzeit löschbar."

Schalter: "Körperwerte einschließen" (Beschreibung: "Schlaf, Puls, HRV, Gewicht, Blutdruck, Befinden und Longevity-Messwerte als Tageswerte")

Zeile "Letzter Sync": "Letzter Sync: {zeit} ({n} Zusammenfassungen)"

Hinweis zum Zeitpunkt: "Was du zwischendurch einträgst, kommt beim nächsten Öffnen der App mit."

## 3. Mit Claude nutzen (Schrittfolge)

Überschrift: **Mit Claude nutzen**

Connector-Adresse: `https://{{CLOUD_HOST}}/mcp` (Knopf "Kopieren"; genau so eintragen, mit `/mcp` am Ende).

1. Öffne claude.ai im Browser, Customize, Connectors.
2. Wähle "+", dann "Add custom connector".
3. Name "Baseline", als "MCP server URL" die Adresse oben einfügen.
4. Authentifizierung "Sign in now"; als OAuth-Client "Use Claude's published identity" (wird sie nicht angeboten: "Register automatically").
5. "Add", dann mit demselben Konto wie in der App anmelden (Google oder E-Mail-Code) und "Erlauben".
6. Im Chat über "+", Connectors "Baseline" einschalten.

Knöpfe: "Connector-Einstellungen in Claude öffnen" (`https://claude.ai/customize/connectors`), "In Claude öffnen" (Vorlage: "Nutze meinen Baseline-Connector und fasse meine letzte Trainingswoche zusammen.").

Hinweise:
- Die Einrichtung geht nur im Web; danach ist der Connector auch in der Claude-App verfügbar.
- Im kostenlosen Tarif ist ein eigener Connector möglich.
- Claude fragt vor Werkzeugen, die Vorschläge anlegen, um Erlaubnis. Vorschläge erscheinen in der Baseline-App unter "Vorschläge aus der Cloud" und werden erst nach "Übernehmen" gespeichert.
- Claude hat Zugriff auf Zusammenfassungen, nicht auf alle Rohdaten. Wie aktuell sie sind, steht in der Antwort ("Stand").

## 4. Mit ChatGPT nutzen (Schrittfolge)

Überschrift: **Mit ChatGPT nutzen**

1. Öffne chatgpt.com im Browser (Plus, Pro, Business, Enterprise oder Edu), Einstellungen, Apps (bzw. Apps & Connectors), Erweitert, "Developer mode" einschalten.
2. Öffne `https://chatgpt.com/plugins`, "+", "Add custom MCP server" (oder in den Einstellungen "Create app").
3. Name "Baseline", Beschreibung nach Wahl, als Verbindung die Adresse mit `/mcp`, Authentifizierung "OAuth", den Risikohinweis bestätigen, "Create".
4. Mit demselben Konto wie in der App anmelden und "Erlauben".
5. Die App im Chat aktivieren und mit `@Baseline` ansprechen.

Knöpfe: "ChatGPT-Einrichtung öffnen" (`https://chatgpt.com/plugins`), "In ChatGPT öffnen" (Vorlage: "@Baseline fasse meine letzte Trainingswoche zusammen").

Hinweise: Nur im Web einzurichten. Der kostenlose Tarif unterstützt benutzerdefinierte Connectoren nicht. Vorschläge lösen eine Bestätigungsabfrage in ChatGPT aus (gewollt); die eigentliche Bestätigung folgt in der Baseline-App.

## 5. Fehlerbehebung

| Meldung oder Symptom | Was hilft |
|---|---|
| "Couldn't reach the MCP server" | Adresse prüfen: genau `https://{{CLOUD_HOST}}/mcp`, ohne Leerzeichen und mit `/mcp` am Ende |
| "Authorization failed" | In der App unter Cloud & KI-Connector neu anmelden und synchronisieren; Connector in Claude entfernen und neu anlegen |
| Antworten sind veraltet | Baseline-App öffnen (der Sync läuft beim Öffnen) oder "Jetzt synchronisieren" |
| "Körperwerte nicht freigegeben" | In der App unter Cloud & KI-Connector "Körperwerte einschließen" einschalten; setzt den Körperdaten-Schalter der KI-Einwilligung voraus |
| Ein Vorschlag fehlt in der App | In der App synchronisieren; Vorschläge werden beim Sync abgeholt |
| Anmeldung schlägt fehl | Mit demselben Konto anmelden wie in der App; E-Mail-Codes sind nur eingerichtet, wenn der Betreiber den E-Mail-Versand aktiviert hat, sonst Google verwenden |

## 6. Ohne Cloud: Export für Claude oder ChatGPT

Überschrift: **Ohne Cloud**

> Du kannst auch ohne Server arbeiten: "Zusammenfassung (Markdown) teilen" und "Daten (JSON) teilen" erzeugen eine Datei mit denselben Zusammenfassungen. Hänge sie im Chat an oder lege sie in ein Claude-Projekt. Die Datei enthält Gesundheitsdaten im Klartext; teile sie nur dort, wo du es willst.

## 7. Löschdialog ("Alle Daten löschen")

Zusatzzeile, wenn Baseline Cloud eingerichtet ist: "Baseline Cloud ist eingerichtet. Die Daten auf dem Server bleiben beim Löschen auf dem Gerät erhalten, solange du sie nicht löschst."

Kontrollkästchen: "Auch meine Serverdaten löschen (Baseline Cloud)"

## 8. Serverseiten (Referenz)

Die Seiten des Servers (`server/src/public/pages.ts`) tragen: Startseite ("Optionaler Server der Baseline-App: Er hält Zusammenfassungen deiner Daten bereit, damit Claude oder ChatGPT sie in deinem eigenen Konto abfragen können. Ohne dass du es in der App einschaltest, wird nichts übertragen."), "Verbinden" (Abschnitte 3 und 4 in Kurzform), Anmeldung, Einwilligung für Claude und ChatGPT ("Lesen" und "Vorschläge anlegen"), "Konto und Serverdaten löschen" und "Konto gelöscht". Sie bleiben deutsch.

E-Mail mit dem Anmeldecode (nur wenn der Betreiber den E-Mail-Versand eingerichtet hat):

- Betreff: "Dein Baseline-Anmeldecode"
- Text: "Dein Code: 123 456. Er ist 10 Minuten gültig. Wenn du das nicht angefordert hast, ignoriere diese Nachricht."

Datenschutzerklärung des Servers: `https://{{CLOUD_HOST}}/privacy` (Deutsch) und `https://{{CLOUD_HOST}}/privacy?lang=en` (Englisch); sie ist die Datenschutzerklärung der App, der Server setzt `{{CLOUD_HOST}}` und `{{EMAIL_PROVIDER}}` ein. Lösch-URL für die Play Console: `https://{{CLOUD_HOST}}/account/delete`.
