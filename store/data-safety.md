# Data safety (Play Console, App content, Data safety)

Antworten für das Formular der Play Console, in der Reihenfolge der Oberfläche. Die Fragen stehen in der englischen Originalfassung, die Antworten sind deutsch erklärt. Die genauen Optionsnamen der Console können sich ändern; maßgeblich ist die Bedeutung. Maßstab ist das, was die App tatsächlich tut (siehe `store/privacy-de.html`); wer die App um einen Datenfluss erweitert, aktualisiert Formular und Datenschutzerklärung zusammen. Stand: Version 1.4 (Schlaf, Bon-Zuordnung, Open Food Facts auf Tippen).

## Zwei Varianten

Ob die App einen Server des Entwicklers kennt, entscheidet der Build: `store/owner.json` mit dem Feld `cloudUrl` schaltet Baseline Cloud ein (`BL.cloud.available()`); fehlt das Feld, ist die Cloud-Funktion aus und nicht sichtbar.

| Variante | Build | Konsequenz für das Formular |
|---|---|---|
| A: ohne Cloud | `cloudUrl` leer | Es gibt keinen Server des Entwicklers. Abschnitte 1 bis 4 gelten unverändert, der Cloud-Zusatz (Abschnitt 5) entfällt. Datenschutzerklärung: Abschnitt 6 streichen und Abschnitt 13 anpassen |
| B: mit Cloud | `cloudUrl` gesetzt | Zusätzlich Abschnitt 5: Daten gehen bei Opt-in an den Server des Entwicklers (Cloudflare, EU-Jurisdiktion) |

Die Konsole kennt nur eine Fassung je Release. Variante B ist die vollständige Antwort; sie ist auch dann richtig, wenn ein Nutzer die Cloud nie einschaltet, weil das Formular die Möglichkeit der Übermittlung abfragt.

## Grundlage der Antworten

- Standardmäßig gibt es keinen Server des Entwicklers. Daten liegen lokal auf dem Gerät. Mit Baseline Cloud (Opt-in, Variante B) gibt es einen Server: Cloudflare Worker mit Durable Objects (EU-Jurisdiktion) und D1 (EU-Jurisdiktion), Anmeldezustand in Workers KV (ohne Gesundheitsinhalte).
- Es gibt keine Drittanbieter-SDKs für Analyse, Absturzberichte, Werbung oder Anmeldung. Die Abhängigkeiten sind Capacitor und dessen Plugins (Dateien, Kamera, Teilen, sicherer Speicher, Health Connect, lokale Benachrichtigungen, Biometrie, Bildschirmschutz, PDF-Erstellung), die nichts senden. Die Google-Anmeldung läuft im Systembrowser (Custom Tab) gegen den Server, nicht über ein Google-SDK.
- Daten verlassen das Gerät nur auf Nutzeraktion: (a) KI-Coach, nur mit eigenem API-Schlüssel (Einstellungen, KI, Erweitert) und gesonderter Einwilligung, direkt an Anthropic PBC oder an den vom Nutzer eingetragenen Dienst (auch für "Fragen von der KI vorschlagen" im Arzt-Report); (a2) KI-Sitzung als Standardweg: auf Tippen öffnet die App einen Link `claude.ai/new?q=…` bzw. `chatgpt.com/?q=…` mit vorformulierter Anweisung. Mit verbundener Cloud enthält der Link nur Frage und Anweisung; ohne Verbindung enthält er (oder die Zwischenablage) eine Zusammenfassung der lokalen Daten, Körperwerte und Ernährungsprofil nur bei eingeschaltetem Schalter "Körperdaten", mit Infoblatt beim ersten Mal. Empfänger ist das eigene Konto des Nutzers bei Anthropic oder OpenAI; (b) Export einer Sicherung, eines Arzt-Reports oder FHIR-Bundles über das Teilen-Menü; (c) Öffnen von Links im Browser; (d) Baseline Cloud, nur nach Einwilligung in der App; (e) Abruf durch Claude oder ChatGPT im eigenen Konto des Nutzers, nachdem er den Connector dort eingerichtet hat; (f) seit Version 1.4, nur in der installierten App: Abfrage einer Barcodenummer bei Open Food Facts, ausschließlich auf Tippen und nach einmaliger Einwilligung (`src/core/48-off.js`). Gesendet werden nur die Nummer, die Feldliste und Name/Version der App; keine Konto-, Geräte- oder Gesundheitsdaten. Das Artifact enthält die Funktion nicht.
- Nicht übertragen werden: biometrische Daten (die App-Sperre nutzt den Systemdialog und erhält nur "bestätigt" oder "abgelehnt"), Standort, Kontakte, Kalender, Mikrofon, Werbe-Kennungen. Erinnerungen sind lokale Benachrichtigungen ohne Push-Dienst. Es gibt keine In-App-Käufe in dieser Version (Billing ist nur vorbereitet, siehe `docs/RELEASE.md`).
- Nach Googles Definition bedeutet "collect" das Übertragen von Daten aus der App vom Gerät weg, "share" das Weitergeben erhobener Daten an Dritte. Die Übertragung an den KI-Anbieter ist deshalb als erhoben und geteilt anzugeben, auch wenn der Entwickler sie nie sieht. Eine Ausnahme für nutzerveranlasste Übertragungen gäbe es nur für "share"; wir deklarieren vorsichtig und tragen beides ein. Zu viel Offenlegung ist unschädlich, zu wenig kann zur Ablehnung führen. Cloudflare ist Auftragsverarbeiter (Dienstleister) und zählt nicht als "share".

## 1. Abschnitt "Data collection and security"

| Formularfrage | Antwort | Begründung |
|---|---|---|
| Does your app collect or share any of the required user data types? | Ja | KI-Coach überträgt Nutzerdaten an den Anbieter; Baseline Cloud an den Server des Entwicklers (Variante B) |
| Is all of the user data collected by your app encrypted in transit? | Ja | Nur HTTPS. Android-Netzwerkkonfiguration verbietet Klartext; Ausnahme sind ausschließlich lokale Namen (localhost, .local, .lan, home.arpa, fritz.box) für einen selbst betriebenen KI-Server im eigenen Netz, den der Nutzer einträgt. Dort verlässt nichts das Heimnetz. Der Cloud-Server ist nur über HTTPS erreichbar (HSTS). |
| Which of the following methods of account creation does your app support? | Variante A: keine Kontoerstellung ("My app does not allow users to create an account"). Variante B: die Optionen für OAuth (Google) und für eine andere Authentifizierung (E-Mail-Code) | Mit Baseline Cloud legt die erste Anmeldung ein Konto an (E-Mail-Adresse, interne Nutzer-ID). Passwörter gibt es nicht. |
| Do you provide a way for users to request that their data is deleted? | Ja | Lokal: Einstellungen, Daten, "Alle Daten löschen" (zweistufig, auf Wunsch samt Serverdaten) und Deinstallation; beschrieben in der Datenschutzerklärung, Abschnitt 15. Variante B: Lösch-URL für das Konto `https://<Host des Servers>/account/delete` (der Host steht in `cloudUrl`; siehe `docs/CLOUD.md`); Löschen ohne Kontolöschung gibt es in der App unter "Sync beenden und Serverdaten löschen". Variante A: die Lösch-URL entfällt; falls das Formular dennoch eine verlangt, die öffentliche Adresse der Datenschutzerklärung |

## 2. Abschnitt "Data types": auswählen

Ankreuzen bei Data types:

| Kategorie | Datentyp | Auswählen |
|---|---|---|
| Personal info | Name | Ja (optional, Profilname wird im Coach-Kontext mitgeschickt und liegt in der Cloud-Zusammenfassung "Profil") |
| Personal info | Email address | Variante B: Ja (optional, Konto bei Baseline Cloud). Variante A: nicht auswählen |
| Personal info | User IDs | Variante B: Ja (optional, interne Nutzer-ID und Google-Konto-ID; konservativ angegeben). Variante A: nicht auswählen |
| Personal info | Other info | Ja (Geburtsdatum, Geschlecht, Größe aus dem Profil, optional) |
| Financial info | Purchase history | Ja (Kassenbon-Import über den Coach, optional) |
| Health and fitness | Health info | Ja |
| Health and fitness | Fitness info | Ja |
| Messages | Other in-app messages | Ja (Coach-Nachrichten) |
| Photos and videos | Photos | Ja (Fortschrittsfotos und Befundfotos, nur wenn der Nutzer sie dem Coach gibt) |
| Files and docs | Files and docs | Ja (PDF und andere Dateien für den Import durch den Coach) |
| App activity | Other actions | Ja, in beiden Varianten (Barcodenummer eines Produkts, nur auf Wunsch an Open Food Facts, nicht mit dem Nutzer verknüpft: keine Kennung, kein Konto; optional; Zweck App functionality) |
| App activity | App interactions | Variante B: Ja (Server-Protokoll: Ereignis, Zeit, Name des Werkzeugs, 90 Tage, nie Inhalte; Zweck Sicherheit und Missbrauchsabwehr). Variante A: nicht auswählen |

Nicht auswählen: Location, Address, Phone number, Race and ethnicity, Political or religious beliefs, Sexual orientation, Emails, SMS or MMS, Videos, Voice or sound recordings, Music files, Other audio files, Calendar events, Contacts, In-app search history, Installed apps, Other user-generated content, Web browsing history, Crash logs, Diagnostics, Other app performance data, Device or other IDs. Biometrische Daten gibt es als Datentyp nicht; die App erhält keine (Systemdialog).

## 3. Abschnitt je Datentyp

Für jeden gewählten Typ lauten die Antworten gleich, soweit nicht anders vermerkt:

| Formularfrage | Antwort |
|---|---|
| Is this data collected, shared, or both? | Both (collected und shared) |
| Is this data processed ephemerally? | Nein (Chat-Verläufe liegen lokal weiter; die Übertragung selbst ist keine Ablage beim Entwickler, aber wir geben "Nein" an, weil die App den Inhalt nicht nur flüchtig verarbeitet) |
| Is this data required for your app, or can users choose whether it's collected? | Users can choose whether this data is collected (optional) |
| Why is this user data collected? | App functionality. Zusätzlich bei Email address und User IDs: Account management; bei User IDs und App interactions: Fraud prevention, security, and compliance |
| Why is this user data shared? | App functionality |

Je Typ der konkrete Inhalt, damit die Antwort beim Prüfen nachvollziehbar ist:

| Datentyp | Welche Daten gehen wann an wen |
|---|---|
| Name | Profilname, nur wenn der Coach das Profil abruft (und, Variante B, in der Cloud-Zusammenfassung "Profil"). Empfänger: der vom Nutzer eingerichtete KI-Anbieter; Server des Entwicklers bei Cloud |
| Email address | Nur Variante B: Adresse für die Anmeldung bei Baseline Cloud (E-Mail-Code oder Google). Empfänger: Server des Entwicklers; E-Mail-Dienst nur für den Versand des Codes, falls eingerichtet |
| User IDs | Nur Variante B: interne Nutzer-ID, bei Google-Anmeldung die Google-Konto-ID. Empfänger: Server des Entwicklers |
| Other info | Geburtsdatum, Geschlecht und Größe zur Altersberechnung und Einordnung (Profil), nur auf Abruf durch den Coach bzw. in der Cloud-Zusammenfassung "Profil" |
| Purchase history | Inhalt eines vom Nutzer an den Coach gegebenen Kassenbons (Artikel, Preise, Datum), nur wenn der Nutzer ihn sendet. Ein Bon-PDF, das der Nutzer in der App einliest, wird lokal gelesen (pdf.js, kein Netz, PDF nicht gespeichert) und verlässt das Gerät nicht; später fließen die gespeicherten Einkäufe wie die übrigen Ernährungsdaten |
| Health info | Blutwerte, Supplements und Medikamentenlisten, Einnahme- und Injektionsprotokoll, Ernährung, **Ernährungsprofil mit Allergien und Unverträglichkeiten (Fragebogen und Einrichtung, Art. 9 DSGVO; geht nur mit: Cloud plus "Körperwerte einschließen"; KI-Sitzung ohne Verbindung plus "Körperdaten"; eigener Schlüssel, wenn der Coach die Ernährung abruft)**, Gewicht, Blutdruck, Blutzucker, Schlaf, Befinden und weitere Körperwerte; Körperwerte (auch aus Health Connect) nur, wenn zusätzlich der Schalter "Körperdaten" eingeschaltet ist, in der Cloud zusätzlich der Schalter "Körperwerte einschließen" |
| Fitness info | Trainingseinheiten, Sätze, Pulszonen, Schritte, Erholungswerte, VO2max, Griffkraft, Fitnesstests, nur auf Abruf durch den Coach bzw. in Cloud-Zusammenfassungen |
| Other in-app messages | Texte, die der Nutzer im Coach schreibt (nie in die Cloud) |
| Photos | Fotos, die der Nutzer im Coach anhängt oder zur Auswertung auswählt (nie in die Cloud) |
| Files and docs | PDF- und Bilddateien, die der Nutzer im Coach oder in der KI-Sitzung anhängt (nie in die Cloud; ein lokal eingelesenes Bon-PDF verlässt das Gerät nicht) |
| Other actions | Beide Varianten: die Barcodenummer (EAN, 8 bis 14 Ziffern) einer Produktabfrage, gesendet an Open Food Facts (Frankreich, offene Datenbank unter ODbL), nur wenn der Nutzer sie eingibt oder scannt, "Abfragen" tippt und zuvor einmal eingewilligt hat. Dazu technisch die IP-Adresse (jede Verbindung) und die Kennung "Baseline/<Version>". Es gibt kein Konto und keine Geräte- oder Werbe-Kennung. Die Antwort wird nur auf "Als Lebensmittel übernehmen" lokal gespeichert; die letzten höchstens 20 Nummern merkt sich die App lokal. Höchstens 15 Abfragen pro Minute |
| App interactions | Nur Variante B: Serverprotokoll (Ereignis, Zeitpunkt, interne Nutzer-ID, Client- und Werkzeugname). Keine Inhalte |

Empfänger: Anthropic PBC (USA) oder der vom Nutzer eingetragene Dienst (Coach); bei Baseline Cloud der Server des Entwicklers (Cloudflare, Auftragsverarbeiter, EU-Jurisdiktion für die Speicherung) und, auf Veranlassung des Nutzers über dessen eigenes Konto, Anthropic PBC oder OpenAI (Connector).

## 4. Abschnitt "Security practices" und Zusätze

| Formularfrage | Antwort |
|---|---|
| Data is encrypted in transit | Ja |
| You can request that data is deleted | Ja |
| Committed to follow the Play Families Policy | Nein (Zielgruppe 18+) |
| Independent security review | Nein |

Verschlüsselung im Ruhezustand ist keine Formularfrage, aber Google erwartet sie bei Health-Connect-Daten. Auf dem Gerät fügt die App der Datenbank keine eigene Verschlüsselung hinzu; sie liegt im privaten App-Speicher und wird von der Geräteverschlüsselung des Systems geschützt, der API-Schlüssel im Android-KeyStore-gestützten sicheren Speicher. Die optionale App-Sperre (Biometrie oder PIN) und der optionale verschlüsselte Export (AES-GCM mit Passwort des Nutzers) ändern das nicht: die Datenbank bleibt unverschlüsselt. Auf dem Server verschlüsselt Cloudflare den Speicher; es gibt keine Ende-zu-Ende-Verschlüsselung, weil der Server die Inhalte für Claude und ChatGPT lesen muss. Das steht ehrlich so in der Datenschutzerklärung (Abschnitte 3, 6 und 7); die Aussage nicht erweitern.

## 5. Zusatz Baseline Cloud (nur Variante B)

| Frage oder Punkt | Antwort |
|---|---|
| Was wird übertragen | Nur Zusammenfassungen (Ausgaben der Coach-Werkzeuge, höchstens 24 KB je Eintrag und 512 KB gesamt), keine Rohdaten, Fotos, Chats, Schlüssel. Körperwerte nur mit dem Schalter "Körperwerte einschließen" (Standard aus) |
| Rechtsgrundlage | ausdrückliche Einwilligung (Art. 9 Abs. 2 lit. a DSGVO) im Opt-in-Sheet der App, Wortlaut in `store/cloud-texts.md` |
| Speicherort | Durable Objects und D1 mit EU-Jurisdiktion (Cloudflare); Anmeldezustand in Workers KV ohne Gesundheitsinhalte |
| Verschlüsselung | Übertragung HTTPS; Speicher bei Cloudflare verschlüsselt; keine Ende-zu-Ende-Verschlüsselung (offen gesagt) |
| Löschen | In der App "Sync beenden und Serverdaten löschen"; im Web `https://<Host des Servers>/account/delete`; inaktive Konten nach 18 Monaten |
| Weitergabe | Auftragsverarbeiter Cloudflare; Anthropic und OpenAI nur über das eigene Konto des Nutzers nach Einrichtung des Connectors |
| Werbung, Verkauf | Nein |
| Account-Löschseite | Die Play Console verlangt für Apps mit Kontoerstellung eine Lösch-URL: `https://<Host des Servers>/account/delete` im Feld eintragen. Die Seite meldet an, bestätigt und löscht (Durable Object, Konto, Zugriffsberechtigungen, anonymisiertes Protokoll) |

## 6. Zusatzfrage Health Connect

Beim Health-Connect-Zugriff fragt die Console, ob die Daten weitergegeben werden. Antwort: Ja, ausschließlich auf Veranlassung des Nutzers an den von ihm eingerichteten KI-Dienst oder, ohne Cloud-Verbindung, per Zwischenablage-Übergabe in seine eigene Claude-Sitzung, jeweils nur nach gesonderter Einwilligung und Freischaltung "Körperdaten". Variante B zusätzlich: bei eingeschaltetem Baseline Cloud als Tageszusammenfassungen an den Server des Entwicklers (Körperwerte nur mit eigenem Schalter, Standard aus) und von dort auf Veranlassung des Nutzers über dessen Claude- oder ChatGPT-Konto. Keine Weitergabe zu Werbung, Verkauf oder Bonitätsprüfung. Das deckt sich mit `store/health-connect-declaration.md` und der Datenschutzerklärung, Abschnitte 4, 5 und 6. Blutzucker, VO2max und Größe gehören zu den vierzehn gelesenen Typen; für Blutzucker gilt die Begründung "Anzeige der eigenen CGM-Daten als Tageskurve und Kennzahlen, keine Dosierungs- oder Therapiehinweise".

## 7. Rückfallplan bei Beanstandung

Beanstandet Google die Weitergabe von Health-Connect-Daten, gibt es vier Rückfallstufen, die die App bereits unterstützt:

1. Der Werkzeugzugriff `get_body` des Coachs steckt hinter dem Schalter `consent.ai.koerperdaten` (Doc `config/consent`, Feld `koerperdaten`, Standard aus). Als Rückfall im Store-Build den Schalter ganz entfernen, sodass Körperdaten (und damit Health-Connect-Werte) nie an die KI gehen.
2. Alle anderen Datentypen (Training, Blutwerte, Ernährung) bleiben unverändert. In Data safety dann "Health info" auf die Bestandteile ohne Health-Connect-Daten eingrenzen und die Health-Connect-Zusatzfrage mit "Nein" beantworten.
3. Cloud ohne Körperwerte: den Schalter "Körperwerte einschließen" im Store-Build entfernen. Dann gehen keine Health-Connect-Werte in die Cloud, die übrigen Zusammenfassungen bleiben.
4. Cloud ganz aus dem Store-Build: `cloudUrl` leer lassen. Dann gilt Variante A (keine Übermittlung an den Entwickler), Datenschutzerklärung Abschnitt 6 entfernen.

Für Blutzucker gilt zusätzlich: Wird der Typ abgelehnt, genügt es, ihn in der Typliste der App (`TYPES` in `src/core/70-health.js`) und die Berechtigung `READ_BLOOD_GLUCOSE` im Manifest zu entfernen; die Anzeige entfällt, alles andere bleibt.

Nach jeder Änderung `store/privacy-de.html`, `store/privacy-en.html`, dieses Dokument und `store/health-connect-declaration.md` gemeinsam anpassen.
