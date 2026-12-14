# Play Store listing (Nederlands)

Status: maschinell übersetzt aus listing-en.md (03.11.2026, Version 1.2). Nicht von Muttersprachlern geprüft; vor der Veröffentlichung gegenlesen lassen. Fachbegriffe nach src/i18n/glossar.md, Anrede wie in der App. Limits: Titel 30, Kurzbeschreibung 80, Beschreibung 4000 (`node store/check-listings.mjs`). Regeln: Wellness und Information, keine Diagnose-, Heil- oder Therapieversprechen; Aniva nur als gekennzeichneter Empfehlungslink.

## Title
Baseline: Longevity Tracker

## Short description
Bloedwaarden, training, slaap, longevity: lokaal, eigen AI, rapport voor je arts

## Full description
Baseline is je persoonlijke gezondheidslogboek voor biohacking en longevity: bloedwaarden, training, slaap, voeding, supplementen, welzijn en metingen op één plek. Standaard blijven je gegevens op je toestel: geen account, geen advertenties, geen tracking.

BEGIN MET DE BASELINE-CHECK

De Baseline-check leidt je door je beginwaarden: profiel, een startpanel met bloedwaarden, fitnesstests (VO2max-schatting, knijpkracht, opstaantest, eenbenige stand), lichaamsmaten en een eerste trainingsschema.

WAT BASELINE DOET

Bloedwaarden: uitslagen vastleggen, verloop per marker, referentiebereiken, omrekening tussen eenheden, biologische leeftijd.
Training: schema's met rotatie, sets, rusttimer, records, geanimeerde bewegingsreeksen met lichaamskaart.
Slaap en herstel: slaapfasen, rusthartslag, HRV, hartslagzones, een herstelscore uit de gegevens van je wearable.
Longevity: VO2max vergeleken met een gepubliceerde normtabel, knijpkracht, lichaamssamenstelling, de dagelijkse glucosecurve van je CGM met kerncijfers.
Inname en injecties: dagpakketten om af te vinken, regelmaat in de tijd, injectielogboek met rotatie van injectieplaatsen.
Welzijn en experimenten: dagelijkse check-in; vergelijk twee periodes uit je meetreeksen (alleen statistiek, geen duiding).
Voeding: calorieën en eiwit, je eigen voedingsdatabase.

JE EIGEN AI

De coach werkt met je eigen API-sleutel (Anthropic of een compatibele aanbieder). Op verzoek legt hij maaltijden, welzijn, inname, metingen en trainingssets direct vast, en elke invoer kun je 24 uur lang ongedaan maken. Wijzigingen en imports (uitslagen, etiketten, schema's) toont hij eerst als voorstel. Zonder sleutel en toestemming verstuurt de app niets.

Optioneel koppel je Baseline aan je eigen Claude- of ChatGPT-account: na je uitdrukkelijke toestemming uploadt de app daarvoor samenvattingen naar een server (Cloudflare, EU) die je op elk moment kunt verwijderen. Claude en ChatGPT kunnen alleen lezen en voorstellen doen.

VOOR JE AFSPRAAK MET DE ARTS

Het artsenrapport vat de gegevens samen die je zelf hebt vastgelegd (bloedwaarden, medicatie, vitale waarden, training, welzijn, je vragen) als pdf, op verzoek als FHIR-bestand. Het bevat geen beoordeling. Jij bepaalt wie het krijgt.

PRIVACY

Appvergrendeling met vingerafdruk of pincode van het toestel, export versleuteld met je eigen wachtwoord, meerdere lokale profielen, geen analyse-SDK's. Tien talen, alle behalve Duits en Engels automatisch vertaald.

HEALTH CONNECT

Als je het toestaat, leest Baseline stappen, hartslag, rusthartslag, HRV, slaap, zuurstofsaturatie, ademhalingsfrequentie, gewicht, lichaamsvet, bloeddruk, calorieën, VO2max, bloedglucose en lengte. Het schrijft niets terug; elke toestemming kun je op elk moment intrekken.

BELANGRIJKE OPMERKINGEN

Baseline is geen medisch hulpmiddel en dient ter informatie. De app stelt geen diagnoses en geeft geen behandel- of doseeradviezen; referentiebereiken zijn richtwaarden. Rapporten en antwoorden van de AI-coach vervangen geen medisch advies en kunnen fouten bevatten. Neem bij klachten of in een noodgeval contact op met een arts of het lokale alarmnummer.

Advertentievermelding: in de bloedwaarden en in de Baseline-check verwijst Baseline naar een aanbieder van bloedtesten (Aniva). Dat is een verwijslink die als aanbeveling is gemarkeerd; bij een aankoop kan de ontwikkelaar een commissie ontvangen. De app werkt ook zonder.

Voor Android 8.0 of nieuwer. Alle functies zijn in deze versie gratis.

## Screenshots
Vorgaben und Aufnahmen wie in `store/listing-en.md` (1080 x 1920, dieselben acht Ansichten). Bildunterschriften in dieser Sprache:

| Nr. | Bildunterschrift |
|---|---|
| 1 | Je dag in één oogopslag |
| 2 | Training met bewegingsreeks |
| 3 | Slaap en herstel |
| 4 | Bloedwaarden in de tijd |
| 5 | Coach met je eigen sleutel |
| 6 | Je longevity-cijfers |
| 7 | Artsenrapport voor je afspraak |
| 8 | Je gegevens blijven bij jou |
