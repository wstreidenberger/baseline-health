# Health-Connect-Deklaration und Health-apps-Erklärung (Play Console)

Es gibt in der Play Console zwei Stellen, die zusammengehören und dieselben Aussagen tragen müssen:

1. App content, "Health apps" (Erklärung zu Gesundheitsfunktionen, zwei Bildschirme).
2. Health-Connect-Zugriff je Datentyp (Begründung für jede angeforderte Berechtigung; sie erscheint als Formular, sobald das App-Bundle Health-Connect-Berechtigungen enthält).

Ohne diese Deklaration sehen Nutzer beim Verbinden die Meldung, die App könne nicht auf Health Connect zugreifen. Die Texte sind englisch, weil das Formular englisch ist; darunter steht jeweils das deutsche Verständnis. Maßstab: Health Connect Permissions policy (nur Lesen, Nutzung nur für die erklärten Funktionen, keine Weitergabe an Dritte ohne ausdrückliche, informierte Einwilligung, keine Werbung, keine Kreditprüfung, Datenschutzerklärung nennt die Datenarten). Stand: Version 1.2. Gegenüber Version 1.0 neu: VO2 max, Blood glucose, Height (drei Typen).

## Bildschirm 1 der Health-apps-Erklärung: Funktionen

| Formularfrage | Antwort |
|---|---|
| Does your app have health features? | Yes |
| Select the health features of your app | Activity and fitness; Sleep management; Nutrition and weight management. Falls die Console eine Kategorie für Körpermaße und Vitalwerte anbietet (Blutdruck, Blutzucker, Größe, VO2 max), zusätzlich diese wählen; die Kategorienamen stehen nur in der Console |
| Not selected | Medical (no diagnosis, no treatment), Clinical, Mental health, Reproductive health, Menstrual cycle tracking, Disease-specific management |
| Is your app a medical device or does it provide diagnoses? | No. The app is a personal log; evaluations are informational and the app states it does not replace medical advice. It gives no diagnosis, no treatment and no dosing recommendations. The doctor report only compiles data the user recorded, without assessment. |
| Does your app use or share health data for advertising? | No |
| Is the app targeted at 18+? | Yes (Zielgruppe ab 18) |

Hinweis: Die App zeigt Blutwerte, Referenzbereiche, Blutzuckerkurven und Perzentile nach Normtabellen, stellt aber keine Diagnosen und gibt keine Behandlungs- oder Dosierungsempfehlungen (MDR-Abgrenzung: Wellness und Information). Deshalb nicht "Medical" ankreuzen. Wer die Bereiche später ändert, die Erklärung ebenfalls anpassen.

## Bildschirm 2: Begründung je Datentyp

Für jeden Datentyp ein Satz, englisch zum Einfügen, deutsch zum Verständnis. Alle Typen werden nur gelesen. Die Berechtigungen im Manifest sind genau diese fünfzehn Lese-Berechtigungen (vierzehn Datentypen plus Verlauf), alle Schreibrechte und weitere Lesetypen sind entfernt.

| Datentyp (Console) | Text zum Einfügen | Deutsch |
|---|---|---|
| Steps | Daily step count is shown in the overview and used for activity goals and trends. | Tagesschritte für Übersicht, Ziele und Trends. |
| Heart rate | Heart rate samples are used to calculate heart rate zones, training load and overnight recovery. | Pulswerte für Pulszonen, Trainingslast und nächtliche Erholung. |
| Resting heart rate | Resting heart rate is shown as a recovery indicator and trend. | Ruhepuls als Erholungs-Kennzahl und Trend. |
| Heart rate variability | Heart rate variability is used for the overnight recovery score and training recommendations. | HRV für den Erholungswert und Trainingshinweise. |
| Sleep | Sleep duration and sleep stages are used for the recovery score and sleep trends. | Schlafdauer und -phasen für Erholungswert und Schlaftrend. |
| Oxygen saturation | Overnight oxygen saturation is shown as an additional recovery and sleep signal. | Nächtliche Sauerstoffsättigung als zusätzliches Signal. |
| Respiratory rate | Overnight respiratory rate is shown as an additional recovery and sleep signal. | Nächtliche Atemfrequenz als zusätzliches Signal. |
| Weight | Body weight is used for the weight history and weight goals. | Körpergewicht für Verlauf und Gewichtsziele. |
| Body fat | Body fat percentage is used to track body composition over time. | Körperfettanteil für die Körperzusammensetzung. |
| Blood pressure | Blood pressure readings are shown as a history with a note when values are outside the usual range. | Blutdruckverlauf mit Hinweis bei Werten außerhalb des üblichen Bereichs. |
| Total calories burned | Total energy expenditure is used for nutrition planning (calorie targets). | Energieumsatz für die Ernährungsplanung. |
| VO2 max (new) | VO2 max values are shown as a fitness indicator with their trend and compared with a published reference table, for information only. | VO2max als Fitness-Kennzahl mit Verlauf und Vergleich mit einer veröffentlichten Normtabelle, rein informativ. |
| Blood glucose (new) | Display of the user's own continuous glucose monitor data as a daily curve and summary figures (mean, variability, time in range). No dosing or treatment advice. | Anzeige der eigenen CGM-Daten als Tageskurve und Kennzahlen, keine Dosierungs- oder Therapiehinweise. |
| Height (new) | Body height is used to calculate body-composition indices (for example fat-free mass index and waist-to-height ratio) and is shown in the profile. | Körpergröße für Körperzusammensetzungs-Kennzahlen und Profil. |
| History ("Read health data history", access to data older than 30 days) | On first connection the app reads up to 120 days of past data so that trends and baselines are correct from day one. | Erstimport von bis zu 120 Tagen, damit Trends und Ausgangswerte von Anfang an stimmen. |

Der Blutzucker gilt als besonders sensibler Typ. Die Begründung in der Zeile oben ist wörtlich so zu übernehmen; sie beschreibt nur die Anzeige. Die App wertet Blutzucker nicht klinisch aus und leitet nichts daraus ab.

Gemeinsamer Zusatz, falls das Formular ein Freitextfeld für alle Typen anbietet:

> All data is read only, stored locally on the user's device and never sent to the developer by default. It is only sent to an AI service if the user has set up the AI coach with their own API key, given separate consent and explicitly enabled access to body data, or if the user, without a cloud connection, hands a summary to their own Claude session (clipboard and link, after an information sheet, again only with body data enabled). If the user turns on the optional Baseline Cloud, summaries derived from this data (daily values of the last 90 days at most, no raw samples; body data only with a separate switch that is off by default) are stored on the developer's server (Cloudflare, EU jurisdiction) so the user can query them from their own Claude or ChatGPT account; encrypted in transit and at rest; deletable in the app and on the web. Data is not used for advertising, not sold and not used for credit decisions.

## Datenschutz-URL

Die in der Console angegebene Datenschutz-URL und der Text, den die Health-Connect-Rationale-Seite in der App zeigt (`privacypolicy.html`, aus `store/privacy-de.html`), müssen inhaltlich übereinstimmen. Beides entsteht aus derselben Datei; die gehostete Kopie nach jedem Release neu veröffentlichen. Mit Baseline Cloud liefert der Server die Erklärung selbst aus: `https://<Host des Servers>/privacy` (Deutsch) und `https://<Host des Servers>/privacy?lang=en`; er setzt dabei die Platzhalter für Host und E-Mail-Dienst ein. Die Datenschutzerklärung nennt die Datentypen (Abschnitt 4), die lokale Speicherung (Abschnitt 3), die Weitergabe an den KI-Dienst nur mit Einwilligung (Abschnitt 5), Baseline Cloud (Abschnitt 6), App-Sperre und Verschlüsselung (Abschnitt 7) und die Löschung (Abschnitt 15).

## Verschlüsselung

Google erwartet für Health-Connect-Daten Verschlüsselung bei der Übertragung und im Ruhezustand. Übertragung: nur HTTPS. Ruhezustand auf dem Gerät: privater App-Speicher plus Geräteverschlüsselung des Systems; der API-Schlüssel liegt im KeyStore-gestützten Speicher. Eine eigene Verschlüsselung der Datenbank gibt es nicht und sie wird nirgends behauptet. Exportdateien lassen sich mit einem Passwort verschlüsseln (AES-GCM). Bei Baseline Cloud ist der Speicher bei Cloudflare verschlüsselt; Ende-zu-Ende-Verschlüsselung gibt es dort nicht.

## Weitere Berechtigungen (keine Health-Deklaration, aber konsistent halten)

| Berechtigung | Zweck | Hinweis |
|---|---|---|
| `POST_NOTIFICATIONS` | lokale Erinnerungen | Abfrage erst beim ersten Einschalten (Android 13 und neuer); kein Push-Dienst |
| `USE_BIOMETRIC` | optionale App-Sperre | nur Systemdialog; die App erhält keine biometrischen Daten |
| `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK` | Erinnerungen nach Neustart wiederherstellen | Normalberechtigungen des Benachrichtigungs-Plugins |
| `INTERNET`, `CAMERA` | wie bisher | |

Bewusst nicht beantragt: `SCHEDULE_EXACT_ALARM` und `USE_EXACT_ALARM` (Erinnerungen sind inexakt, bis etwa 10 Minuten Abweichung), `BILLING` (kein Play Billing in dieser Version), alle `WRITE_*`-Rechte von Health Connect, `READ_HEALTH_DATA_IN_BACKGROUND`.

## Risiko und Rückfall

Das Hauptrisiko ist die Weitergabe von Gesundheitsdaten an einen KI-Dienst oder (mit Baseline Cloud) an den Server des Entwicklers: Die Richtlinie verbietet Übertragungen an Dritte ohne ausdrückliche, informierte Einwilligung des Nutzers. Die App erfüllt das mit einer eigenen Einwilligung vor dem ersten KI-Aufruf, einem getrennten Schalter für Körperdaten (Standard aus) und einer eigenen Einwilligung für Baseline Cloud samt eigenem Körperwerte-Schalter (Standard aus). Wird die Deklaration dennoch beanstandet, greifen die Rückfallstufen in `store/data-safety.md` (Abschnitt 7): Körperdaten-Zugriff des Coachs entfernen, Cloud ohne Körperwerte, Cloud ganz aus dem Store-Build, und für Blutzucker das Entfernen des einen Typs (Eintrag in `TYPES` und Berechtigung `READ_BLOOD_GLUCOSE`).

## Vor dem Absenden prüfen

- Manifest enthält genau die fünfzehn Lese-Berechtigungen, keine `WRITE_*` (Prüfung: `aapt dump permissions`). Dazu `INTERNET`, `CAMERA`, `POST_NOTIFICATIONS`, `USE_BIOMETRIC` sowie die Normalberechtigungen des Benachrichtigungs-Plugins; weder `SCHEDULE_EXACT_ALARM` noch `BILLING`.
- Hintergrund-Lesen (`READ_HEALTH_DATA_IN_BACKGROUND`) ist nicht beantragt; die App liest nur im Vordergrund.
- Falls die Console Bildschirmaufnahmen oder Screenshots der Berechtigungsanfrage verlangt: auf einem echten Gerät Health Connect verbinden und aufnehmen (ungetestet, da kein Gerät in der Entwicklungsumgebung).
- Ob das Wearable VO2 max, Blutzucker und Größe nach Health Connect schreibt, lässt sich nur am Gerät prüfen. Fehlen die Werte, bleiben die manuellen Eingaben (Tests, CGM-Anbindung des Nutzers, Coach) die Quelle; die Deklaration bleibt trotzdem zutreffend.
