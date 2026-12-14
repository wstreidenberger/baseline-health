# Echte Kassenbons: Layout-Befunde (07.11.2026)

Vier echte Papierbons, am 07.11.2026 fotografiert. Claude hat sie abgeschrieben und anonymisiert. Entfernt sind Adressen, Kassierer, PAYBACK-, Karten-, Bon- und TSE-Daten. Die Fotos liegen nicht im Repo.

Wichtig: Das sind Papierbons. Der digitale Bon (Lidl Plus, dm-App, REWE eBon) kann anders aussehen. Die App liest heute nur Text aus PDFs (`BL.receipt.pdfText`). Ein Foto liest nur Claude (Weg „Einkauf per KI-Sitzung“).

| Datei | Kette | Datum | Artikel | Summe |
|---|---|---|---|---|
| `rewe-papier-2026-11-05.txt` | REWE | 05.11.2026 | 2 | 5,47 € |
| `edeka-papier-2026-10-24.txt` | EDEKA | 24.10.2026 | 17 (24 Posten) | 87,42 € |
| `lidl-papier-2026-11-02.txt` | Lidl | 02.11.2026 | 25 | 71,95 € |
| `dm-papier-2026-11-02.txt` | dm | 02.11.2026 | 11 | 44,10 € |

## Befunde je Kette

**REWE**
- Name in Großbuchstaben, Preis und Steuerkennzeichen in derselben Zeile.
- Menge in der Zeile darunter: `2 Stk x 0,99`.
- `B` = 7 %. `A` kommt auf diesem Bon nicht vor (vermutlich 19 %).
- Summe: `SUMME EUR 5,47`. Zahlart: `Geg. VISA`.

**EDEKA**
- Menge in derselben Zeile: `Rapso Rapsöl 4,99 € x 3 14,97 A`.
- `A` = 7 %, `B` = 19 %.
- Zusatz hinter dem Kennzeichen: `W` (Bedeutung unklar, vermutlich Aktion), `*` = nicht rabattberechtigt (`8,99*B`).
- Coupons als eigene Zeilen ohne Betrag. `Posten: 24` zählt Stück, nicht Zeilen.
- Starke Abkürzungen: `Herz.Kartoffe`, `Viv.veg.Hä.-Schn.`, `Bio Voel R.Be`.

**Lidl**
- Menge in derselben Zeile: `Rote Bete gekocht 1,49 x 3 4,47 A`.
- Gewicht in der Zeile darunter: `1,250 kg x 1,59 EUR/kg`.
- Je Artikel null bis zwei Zeilen `Lidl Plus Rabatt`, dazu `Preisvorteil` und `Rabatt <Name>`. Ein Artikel kann auf 0,00 € fallen (Schokotröpfchen).
- `A` = 7 %, `B` = 19 %. Das geschätzte Fixture `lidl-bon-1.txt` nahm `A` für Pfand und `B` für Lebensmittel an. Das ist falsch.
- Nicht-Lebensmittel tragen eine Artikelnummer im Namen: `Aufbewahrung-0528863`.
- Summe: `zu zahlen 71,95`.

**dm**
- Menge als Präfix: `2x 5,95 Wild DeoStick CherryBl 11,90 1`.
- Steuerkennzeichen als Ziffer am Zeilenende: `1` = 19 %, `2` = 7 %. Lebensmittel haben `2`, aber auch Kaugummi.
- Rabatte als eigene Blöcke (`dm-Rabatte`, `Partner-Rabatte`). Die MwSt-Tabelle zeigt die Beträge vor dem Partner-Coupon.

## Prüfung der vorhandenen Parser (Stand a850839)

| Bon | Erkannt als | Ergebnis |
|---|---|---|
| REWE Papier | `rewe_ebon` | 2 von 2 Artikeln richtig, Menge richtig |
| Lidl Papier | `lidl_bon` | 24 Zeilen, Summe 83,19 statt 71,95. Fehler: Menge in derselben Zeile bleibt im Namen (`Rote Bete gekocht 1,49 x 3`, Menge 1). Rabatte nicht je Artikel abgezogen. `Duftkerze-0524332` lag richtig in `ausgelassen` (nonfood); `Aufbewahrung-0528863` war fälschlich Lebensmittel. |
| EDEKA Papier | – | kein Parser |
| dm Papier | – | kein Parser |

## Stand nach 1.6 (Paket P6)

| Bon | Erkannt als | Ergebnis |
|---|---|---|
| Lidl Papier | `lidl_bon` (experimentell) | 22 Lebensmittelzeilen, 3 in `ausgelassen` (`Aufbewahrung-0528863`, `Duftkerze-0524332`, `Allzw.Gefrierbeut.Zi`, alle nonfood; Letzteres über die Wortliste `LIDL_NONFOOD`), Summe 71,95 stimmt, Rabatte je Artikel abgezogen (Feld `rabatt`). Menge in der Zeile, Gewicht in der Folgezeile und Artikel auf 0,00 laufen. Der Bon ist ein Papierbon; der digitale Lidl-Plus-Bon bleibt ungeprüft. |
| REWE Papier | `rewe_ebon` | unverändert: 2 von 2 richtig, Summe 5,47 stimmt |
| EDEKA, dm | – | weiter kein Parser; Hinweis nennt den Weg „Foto an Claude“ |
