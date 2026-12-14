# Inhaltseinstufung (Play Console, App content, Content rating)

Ablauf laut Play Console: App content, Content rating, Start; E-Mail-Adresse für die Korrespondenz mit IARC eintragen; Kategorie wählen; Fragebogen ausfüllen; Zusammenfassung prüfen; Submit. Antworten müssen zutreffen und aktuell bleiben; bei Änderungen an Inhalt oder Funktionen den Fragebogen neu ausfüllen. Die genauen Fragetexte stehen nur in der Console; die Themen unten folgen dem IARC-Fragebogen. Weicht die Reihenfolge ab, gilt die Antwort zum Thema.

## Kategorie

"Utility, Productivity, Communication, or Other" (Dienstprogramm, Produktivität, Kommunikation oder Sonstiges). Nicht "Game", nicht "Social".

## Antworten

| Thema | Antwort | Begründung |
|---|---|---|
| Violence (Gewalt, Blut, Gewaltdarstellung) | Nein | Keine Darstellungen. Übungsfiguren sind schematische Strichfiguren. |
| Sexual content and nudity | Nein | Fortschrittsfotos bleiben lokal und sind kein veröffentlichter Inhalt. |
| Language (Schimpfwörter) | Nein | |
| Controlled substances (Drogen, Alkohol, Tabak, Wirkstoffe) | Nein | Die App bewirbt, zeigt oder verkauft keine Substanzen. Sie führt nur ein persönliches Protokoll, das der Nutzer selbst füllt (Supplements, ärztlich verordnete Medikamente). Gibt die Console eine eigene Frage zu Medikamenten oder Arzneimitteln vor, ehrlich beantworten: Nutzer erfassen eigene Einnahmen; die App gibt keine Dosierungsempfehlungen. |
| Gambling and simulated gambling | Nein | |
| Crude humor, horror, fear | Nein | |
| Users can interact or exchange content with each other | Nein | Kein Konto, keine Gemeinschaft, kein Austausch zwischen Nutzern. |
| Shares the user's location with other users | Nein | Kein Standortzugriff. |
| Allows digital purchases | Nein (in dieser Version) | Alle Funktionen sind kostenlos. Sobald Google Play Billing angebunden wird: Fragebogen neu ausfüllen. |
| Unrestricted web access (Browser) | Nein | Links öffnen im Systembrowser auf Tippen des Nutzers; die App ist kein Browser. |
| Generative AI content | Hinweis: KI-Coach ist optional (eigener API-Schlüssel) | Falls die Console die Frage stellt: Ja, optionale KI-Antworten, siehe Abschnitt unten. |

Erwartetes Ergebnis: niedrigste Einstufung (IARC 3+, USK 0, PEGI 3, ESRB Everyone). Zielgruppe in "Target audience and content" auf 18 Jahre und älter setzen, weil die App Gesundheitsdaten verarbeitet und die Datenschutzerklärung die Nutzung ab 18 festlegt. Das ist unabhängig von der Einstufung.

## KI-generierte Inhalte (Play-Richtlinie)

Die Richtlinie "AI-Generated Content" verlangt von Apps, die Inhalte mit KI erzeugen (ausdrücklich Chatbots), dass Nutzer Anstößiges direkt in der App melden oder markieren können, ohne die App zu verlassen. Der Coach ist ein KI-Chat. Deshalb braucht er eine Meldefunktion an jeder Antwort ("Antwort melden"), die die Meldung lokal ablegt und dem Nutzer einen Weg zum Entwickler zeigt (E-Mail-Entwurf über das Teilen-Menü). Das ist eine Anforderung an das Coach-Modul (WP-C) und im Bericht unter "Integration" vermerkt. Ohne diese Funktion kann der Review der App beanstanden.

## Weitere Erklärungen unter App content (gleiche Seite der Console)

| Erklärung | Antwort |
|---|---|
| Privacy policy | Öffentliche URL der gehosteten `privacypolicy.html` |
| Ads | Keine Werbung ("No, my app does not contain ads"). Der Empfehlungslink zu Aniva ist kein Werbenetzwerk und steht als Empfehlung gekennzeichnet in den Blutwerten. |
| App access | Alle Funktionen ohne Anmeldung zugänglich; kein Zugangsdaten-Text nötig |
| Target audience | 18 und älter |
| Government apps | Nein |
| Financial features | Nein |
| Health apps | Ja, siehe `store/health-connect-declaration.md` |
| Data safety | siehe `store/data-safety.md` |
| News app | Nein |
