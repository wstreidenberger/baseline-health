# Play-Store-Eintrag (Deutsch)

Eintrag für die Play Console, Bereich "Store-Präsenz, Haupteintrag". Zeichenlimits laut Play Console: Titel 30, Kurzbeschreibung 80, vollständige Beschreibung 4000. `node store/check-listings.mjs` zählt alle zehn Einträge, `test/e2e/exvis.spec.mjs` prüft de und en. Status: Quelltext (Deutsch), Stand Version 1.2 (03.11.2026). Regeln für die Texte: Wellness und Information, keine Diagnose-, Heil- oder Therapieversprechen (MDR-Abgrenzung, `docs/ARCHITECTURE.md`); Aniva nur als gekennzeichneter Empfehlungslink.

## Titel
Baseline: Longevity Tracker

## Kurzbeschreibung
Blutwerte, Training, Schlaf, Longevity: lokal, mit eigener KI und Arzt-Report

## Vollständige Beschreibung
Baseline ist dein persönliches Gesundheitsprotokoll für Biohacking und Longevity: Blutwerte, Training, Schlaf, Ernährung, Supplements, Befinden und Messwerte an einem Ort. Standardmäßig bleiben deine Daten auf dem Gerät: kein Konto, keine Werbung, kein Tracking.

DEIN EINSTIEG: DER BASELINE-CHECK

Der Baseline-Check führt dich durch deine Ausgangswerte: Profil, ein Blutwerte-Startpanel, Fitnesstests (VO2max-Schätzung, Griffkraft, Aufstehtest, Einbeinstand), Körpermaße und ein erster Trainingsplan.

DAS KANN BASELINE

Blutwerte: Befunde erfassen, Verlauf je Marker, Referenzbereiche, Umrechnung zwischen Einheiten, biologisches Alter.
Training: Pläne mit Rotation, Sätze, Pausentimer, Rekorde, animierte Bewegungsabläufe mit Körperkarte.
Schlaf und Erholung: Schlafphasen, Ruhepuls, HRV, Pulszonen, ein Erholungswert aus deinen Wearable-Daten.
Longevity: VO2max im Vergleich mit einer veröffentlichten Normtabelle, Griffkraft, Körperzusammensetzung, die Glukose-Tageskurve deines CGM mit Kennzahlen.
Einnahmen und Injektionen: Tagespakete zum Abhaken, Regelmäßigkeit im Verlauf, Injektionsprotokoll mit Stellenrotation.
Befinden und Experimente: tägliches Check-in; zwei Zeiträume deiner Messreihen vergleichen (nur Statistik, keine Deutung).
Ernährung: Kalorien und Eiweiß, eigene Lebensmitteldatenbank, Einkäufe.

DEINE EIGENE KI

Der Coach läuft mit deinem eigenen API-Schlüssel (Anthropic oder ein kompatibler Anbieter). Er trägt Mahlzeiten, Befinden, Einnahmen, Messwerte und Trainingssätze auf Zuruf direkt ein, und jeden Eintrag machst du 24 Stunden lang rückgängig. Änderungen und Importe (Befunde, Etiketten, Pläne) zeigt er vorab als Vorschlag. Ohne Schlüssel und Einwilligung sendet die App nichts.

Optional verbindest du Baseline mit deinem eigenen Claude- oder ChatGPT-Konto: Nach deiner ausdrücklichen Einwilligung lädt die App dafür Zusammenfassungen auf einen Server (Cloudflare, EU), die du jederzeit löschst. Claude und ChatGPT können nur lesen und Vorschläge machen.

FÜR DEN ARZTTERMIN

Der Arzt-Report fasst deine selbst erfassten Daten (Blutwerte, Medikation, Vitalwerte, Training, Befinden, deine Fragen) als PDF zusammen, auf Wunsch als FHIR-Datei. Er enthält keine Bewertung. Du entscheidest, wer ihn erhält.

PRIVATSPHÄRE

App-Sperre mit Fingerabdruck oder Geräte-PIN, Export mit eigenem Passwort verschlüsselt, mehrere lokale Profile, keine Analyse-SDKs. Zehn Sprachen, außer Deutsch und Englisch maschinell übersetzt.

HEALTH CONNECT

Wenn du es erlaubst, liest Baseline Schritte, Herzfrequenz, Ruhepuls, HRV, Schlaf, Sauerstoffsättigung, Atemfrequenz, Gewicht, Körperfett, Blutdruck, Kalorien, VO2max, Blutzucker und Körpergröße. Es schreibt nichts zurück; jede Freigabe widerrufst du jederzeit.

WICHTIGE HINWEISE

Baseline ist kein Medizinprodukt und dient der Information. Die App stellt keine Diagnosen und gibt keine Therapie- oder Dosierungsempfehlungen; Referenzbereiche sind Orientierungswerte. Berichte und Antworten des KI-Coachs ersetzen keine ärztliche Beratung und können Fehler enthalten. Bei Beschwerden oder Notfällen wende dich an eine Ärztin, einen Arzt oder den Notruf 112.

Werbehinweis: In den Blutwerten und im Baseline-Check verweist Baseline auf einen Bluttest-Anbieter (Aniva). Das ist ein als Empfehlung gekennzeichneter Empfehlungslink; bei einem Kauf kann der Entwickler eine Provision erhalten. Die App funktioniert auch ohne ihn.

Für Android 8.0 oder neuer. Alle Funktionen sind in dieser Version kostenlos.

## Screenshots
Pflicht: mindestens 2, empfohlen 6, höchstens 8. Format PNG (24 Bit, ohne Alpha) oder JPEG.

Maße: 1080 x 1920 Pixel (Hochformat 9:16). Die Play Console verlangt, dass die längere Seite höchstens doppelt so lang ist wie die kürzere; 1080 x 2340 (Verhältnis 2,17:1) würde abgelehnt. 9:16 ab 1080 Pixel erfüllt zusätzlich die Empfehlung für Werbeflächen auf großen Bildschirmen. Aufnahme im Playwright-Test mit Viewport 360 x 640 bei Skalierung 3.

| Nr. | Ansicht (Hash) | Inhalt der Aufnahme | Bildunterschrift |
|---|---|---|---|
| 1 | `#uebersicht` | Heute-Ansicht mit Beispieldaten | Dein Tag auf einen Blick |
| 2 | `#training` | Fokuskarte mit geöffnetem Sheet "Ablauf" | Training mit Bewegungsablauf |
| 3 | `#koerper` | Schlaf, Puls und Erholung | Schlaf und Erholung |
| 4 | `#blutwerte` | Verlauf eines Markers mit Referenzbereich | Blutwerte im Verlauf |
| 5 | `#coach` | Coach-Chat mit Karte "Eingetragen" und Knopf "Rückgängig" | Coach mit eigenem Schlüssel |
| 6 | `#longevity` | Longevity-Kacheln (VO2max, Griffkraft, Körperzusammensetzung, Glukose) | Deine Longevity-Kennzahlen |
| 7 | `#report` | Arzt-Report: Formular und Vorschau | Arzt-Report für den Termin |
| 8 | `#einstellungen` | Abschnitt Daten (Export, Import, Löschen) | Deine Daten bleiben bei dir |

Die Aufnahmen entstehen aus dem Web-Build mit den synthetischen Beispieldaten (`test/fixtures/export-sample.json`), nie mit echten Daten. Die Liste in `test/e2e/exvis.spec.mjs` (`BL_STORE_SHOTS=1`) deckt bisher sechs Ansichten ab; für 6 bis 8 `#longevity` und `#report` ergänzen.

## Grafiken
- App-Symbol: 512 x 512 PNG (aus `resources/`, 32 Bit mit Alpha).
- Feature-Grafik: `store/feature-graphic.png`, 1024 x 500, 24 Bit ohne Alpha (Quelle `store/feature-graphic.svg`).

## Kategorie und Kontakt
- Kategorie: Gesundheit und Fitness.
- Datenschutzerklärung (öffentliche Adresse): gehostete Kopie von `privacypolicy.html`, mit Baseline Cloud alternativ die Seite `/privacy` des Servers.
- Kontakt-E-Mail der Entwicklerin oder des Entwicklers: aus `store/owner.json` (nicht versioniert).
