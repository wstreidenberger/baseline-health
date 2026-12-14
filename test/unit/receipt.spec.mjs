/* Einkaufs-Import: Bon-Parser BL.receipt (src/core/47-receipt.js, Paket P6, docs/ONBOARDING-PLAN.md F.3.2, G.6).
   Läuft ohne Browser: die Datei wird in einem vm-Kontext mit einem BL-Stub geladen. Der Kontext hat weder fetch noch XMLHttpRequest noch WebSocket:
   der Parser läuft damit nachweislich ohne Netzwerk. Eingaben: nur die erfundenen Fixtures in test/fixtures/receipts (Zeilen mit # werden vorher entfernt).
   ACHTUNG: Das Layout der REWE-Rechnung ist geschätzt; vor Release mit einem echten PDF prüfen. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { mergeI18n } from '../../build/i18n-merge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const plain = (x) => JSON.parse(JSON.stringify(x));
const fixture = (name) => fs.readFileSync(path.join(ROOT, 'test/fixtures/receipts', name), 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n');

const I18N = mergeI18n(ROOT);
function load() {
  const BL = { on: () => () => {}, emit: () => {}, data: {} };
  BL.t = (key, params) => { let s = I18N.maps.de[key]; if (s === undefined) return key; if (params) Object.keys(params).forEach((k) => { s = s.split('{' + k + '}').join(String(params[k])); }); return s; };
  const ctx = vm.createContext({ BL, console, Math, Date, JSON, Object, Array, isFinite, String, Number, Promise, Set, document: {} });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/47-receipt.js'), 'utf8'), ctx, { filename: '47-receipt.js' });
  return BL.receipt;
}
const R = load();
const by = (res, re) => res.zeilen.find((z) => re.test(z.name));

test.describe('BL.receipt: Erkennung', () => {
  test('detect erkennt eBon, Rechnung und Lidl-Bon; anderes ergibt null', () => {
    expect(R.detect(fixture('rewe-ebon-1.txt'))).toBe('rewe_ebon');
    expect(R.detect(fixture('rewe-rechnung-1.txt'))).toBe('rewe_rechnung');
    expect(R.detect(fixture('echt/lidl-papier-2026-11-02.txt'))).toBe('lidl_bon');
    expect(R.detect('Einkaufszettel: Milch, Brot')).toBeNull();
    expect(R.detect('')).toBeNull();
    expect(R.detect(null)).toBeNull();
  });
});

test.describe('BL.receipt: REWE eBon', () => {
  const res = R.parse(fixture('rewe-ebon-1.txt'));

  test('Kopf, Datum, Quelle und Summe stimmen mit der Fixture überein', () => {
    expect(res.ok).toBe(true);
    expect(res.typ).toBe('rewe_ebon');
    expect(res.shop).toBe('REWE');
    expect(res.quelle).toBe('REWE eBon (PDF)');
    expect(res.datum).toBe('2026-11-02');
    expect(res.summe).toBe(19.28);
    expect(res.positionen_summe).toBe(19.28);
    expect(res.codes).not.toContain('summe');
    expect(res.experimentell).toBe(false);
  });

  test('sieben Lebensmittelzeilen mit Menge, Einheit und Preisen (Stück und kg)', () => {
    expect(res.zeilen).toHaveLength(7);
    const skyr = by(res, /skyr/i);
    expect(plain(skyr)).toMatchObject({ name: 'Ja! Skyr Natur 500g', menge: 4, einheit: 'Stück', preis: 1.29, gesamt: 5.16, packung_g: 500 });
    const ban = by(res, /bananen/i);
    expect(plain(ban)).toMatchObject({ menge: 0.732, einheit: 'kg', preis: 2.99, gesamt: 2.19 });
    expect(plain(by(res, /h-milch/i))).toMatchObject({ menge: 2, einheit: 'Stück', preis: 1.09, gesamt: 2.18, packung_ml: 1000 });
    expect(plain(by(res, /eier/i))).toMatchObject({ menge: 1, gesamt: 3.29, packung_stk: 10 });
    expect(by(res, /cola/i).gesamt).toBe(1.19);
  });

  test('gleiche Zeilen werden zusammengefasst (Importer würde die zweite sonst als Dublette abwählen)', () => {
    const tom = res.zeilen.filter((z) => /tomaten/i.test(z.name));
    expect(tom).toHaveLength(1);
    expect(plain(tom[0])).toMatchObject({ menge: 2, gesamt: 3.98, preis: 1.99 });
    expect(res.codes).toContain('merged');
  });

  test('Pfand, Tragetasche, Rabatt und PAYBACK sind keine Zeilen; die Summe der Zeilen plus Ausgelassenes ergibt die Belegsumme', () => {
    const names = res.zeilen.map((z) => z.name.toLowerCase()).join('|');
    expect(names).not.toMatch(/pfand|tragetasche|preisvorteil|payback|bonus|summe|geg/);
    expect(res.ausgelassen.map((a) => a.grund).sort()).toEqual(['gebuehr', 'pfand', 'rabatt']);
    const food = res.zeilen.reduce((s, z) => s + z.gesamt, 0), aus = res.ausgelassen.reduce((s, a) => s + a.gesamt, 0);
    expect(Math.round((food + aus) * 100) / 100).toBe(res.summe);
  });

  test('Zeilen im Format von propose_import (kind einkaeufe)', () => {
    const rows = R.rows(res);
    expect(rows).toHaveLength(7);
    expect(plain(rows[0])).toEqual({ datum: '2026-11-02', shop: 'REWE', artikel: 'Ja! Skyr Natur 500g', menge: 4, einheit: 'Stück', gesamtpreis: 5.16 });
    expect(R.rows(res, '2026-11-01')[1].datum).toBe('2026-11-01');
  });

  test('deterministisch: gleicher Text, gleiches Ergebnis', () => {
    expect(plain(R.parse(fixture('rewe-ebon-1.txt')))).toEqual(plain(res));
  });

  test('Summenabweichung wird gemeldet (die Zeilen bleiben, der Hinweis nennt beide Summen)', () => {
    const t = fixture('rewe-ebon-1.txt').replace('SUMME                       EUR    19,28', 'SUMME                       EUR    25,00');
    const r = R.parse(t);
    expect(r.ok).toBe(true);
    expect(r.codes).toContain('summe');
    expect(r.hinweise.join(' ')).toContain('19,28');
  });
});

test.describe('BL.receipt: REWE Rechnung (Layout geschätzt)', () => {
  const res = R.parse(fixture('rewe-rechnung-1.txt'));

  test('Fünf-Spalten-Zeilen ergeben Artikel mit Packungsgröße; die Kategorie-Spalte wird nicht Teil des Namens', () => {
    expect(res.ok).toBe(true);
    expect(res.typ).toBe('rewe_rechnung');
    expect(res.quelle).toBe('REWE Rechnung (PDF)');
    expect(res.datum).toBe('2026-11-02');
    expect(res.zeilen).toHaveLength(4);
    expect(plain(res.zeilen[0])).toMatchObject({ name: 'ja! Skyr Natur 500g', menge: 4, einheit: 'Stück', preis: 1.29, gesamt: 5.16, packung_g: 500, kategorie: 'Käse, Eier & Molkerei' });
    expect(plain(res.zeilen[1])).toMatchObject({ name: 'REWE Bio Bananen 1kg', menge: 2, gesamt: 4.38, packung_g: 1000 });
    expect(plain(res.zeilen[3])).toMatchObject({ name: 'Hafer Drink Barista 1l', menge: 6, gesamt: 8.7, packung_ml: 1000 });
    res.zeilen.forEach((z) => expect(z.name).not.toMatch(/Molkerei|Obst &|Getränke/));
  });

  test('Haushalt, Blumen, Pfand und Liefergebühr werden ausgelassen; Summe stimmt mit dem Rechnungsbetrag', () => {
    expect(res.ausgelassen.map((a) => a.name)).toEqual(['Spülmittel Zitrone 500ml', 'Tulpen Bund', 'Pfand Mehrweg Kasten', 'Pfandtasche', 'Liefergebühr']);
    expect(res.summe).toBe(33.22);
    expect(res.positionen_summe).toBe(33.22);
    expect(res.codes).not.toContain('summe');
  });

  test('Der Hinweis auf das ungeprüfte Layout steht im Ergebnis; Lieferadresse und Name tauchen nirgends auf', () => {
    expect(res.codes).toContain('rechnung_exp');
    expect(JSON.stringify(res)).not.toMatch(/Mustermann|Musterweg|PN0000/);
  });

  test('ohne Spaltenlücken (Kategorie und Artikel durch ein Leerzeichen getrennt) bleibt der Name ohne bekannte Kategorie', () => {
    const t = fixture('rewe-rechnung-1.txt').replace(/Käse, Eier & Molkerei {4}/, 'Käse, Eier & Molkerei ');
    const r = R.parse(t);
    expect(r.zeilen[0].name).toBe('ja! Skyr Natur 500g');
  });

  test('Rechnung ohne Preisspalten-Layout: ok:false mit Hinweis, nichts wird geraten', () => {
    const t = 'REWE Digital GmbH\nRechnung\nRechnungsnummer: PN0000000000\nRechnungsdatum: 02.11.2026\nja! Skyr Natur 500g, 4 Stück, je 1,29 Euro\nBananen\nRechnungsbetrag 5,16 €';
    const r = R.parse(t);
    expect(r.ok).toBe(false);
    expect(r.zeilen).toEqual([]);
    expect(r.codes).toContain('layout_rechnung');
  });
});

test.describe('BL.receipt: Lidl-Bon (echter Papierbon, experimentell)', () => {
  const res = R.parse(fixture('echt/lidl-papier-2026-11-02.txt'));

  test('L1 Erkennung: Lidl, REWE Papier; EDEKA und dm ohne Parser', () => {
    expect(R.detect(fixture('echt/lidl-papier-2026-11-02.txt'))).toBe('lidl_bon');
    expect(R.detect(fixture('echt/rewe-papier-2026-11-05.txt'))).toBe('rewe_ebon');
    expect(R.detect(fixture('echt/edeka-papier-2026-10-24.txt'))).toBeNull();
    expect(R.detect(fixture('echt/dm-papier-2026-11-02.txt'))).toBeNull();
  });

  test('L2 Kopf: Datum, Summe stimmt, nur der Hinweis lidl_exp, experimentell', () => {
    expect(res.ok).toBe(true);
    expect(res.typ).toBe('lidl_bon');
    expect(res.shop).toBe('Lidl');
    expect(res.experimentell).toBe(true);
    expect(res.datum).toBe('2026-11-02');
    expect(res.summe).toBe(71.95);
    expect(res.positionen_summe).toBe(71.95);
    expect(res.codes).not.toContain('summe');
    expect(res.codes).toEqual(['lidl_exp']);
    expect(res.hinweise[0]).toContain('Papierbon');
  });

  test('L3 Menge in der Zeile und Rabatte je Artikel', () => {
    expect(plain(by(res, /rote bete/i))).toMatchObject({ name: 'Rote Bete gekocht', menge: 3, einheit: 'Stück', preis: 1.49, gesamt: 3.75, rabatt: 0.72 });
    const skyr = plain(by(res, /skyr/i));
    expect(skyr).toMatchObject({ menge: 9, preis: 1.29, gesamt: 10.86, rabatt: 0.75 });
    expect(skyr.packung_g).toBeUndefined();
    expect(skyr.packung_ml).toBeUndefined();
    expect(skyr.packung_stk).toBeUndefined();
    expect(plain(by(res, /veganes hack/i))).toMatchObject({ menge: 4, preis: 1.79, gesamt: 6.32, rabatt: 0.84 });
  });

  test('L4 Gewicht in der Folgezeile', () => {
    expect(plain(by(res, /kürbis/i))).toMatchObject({ menge: 1.25, einheit: 'kg', preis: 1.59, gesamt: 1.86, rabatt: 0.13 });
  });

  test('L5 Artikel mit Rabatt gleich Preis fällt auf 0,00 und bleibt eine Zeile', () => {
    expect(plain(by(res, /schokotr/i))).toMatchObject({ gesamt: 0, rabatt: 1.59 });
  });

  test('L6 Artikelnummer im Namen und Wortliste (Gefrierbeutel) = Nicht-Lebensmittel; 22 Lebensmittelzeilen', () => {
    expect(res.zeilen).toHaveLength(22);
    expect(res.ausgelassen.map((a) => [a.name, a.grund]).sort()).toEqual([['Aufbewahrung-0528863', 'nonfood'], ['Duftkerze-0524332', 'nonfood'], ['Allzw.Gefrierbeut.Zi', 'nonfood']].sort());
    expect(res.positionen_summe).toBe(71.95);
  });

  test('L6b Wortliste gilt nur für Lidl und ist eng: Teebeutel bleibt Lebensmittel, bei REWE zählt die Liste nicht', () => {
    const lidl = R.parse('Lidl\nBio Teebeutel   1,99 A\nAlufolie 30m   1,29 B\nBatterien AA   3,99 B\nzu zahlen   7,27\n02.11.26 19:09');
    expect(lidl.zeilen.map((z) => z.name)).toEqual(['Bio Teebeutel']);
    expect(lidl.ausgelassen.map((a) => a.name).sort()).toEqual(['Alufolie 30m', 'Batterien AA']);
    const rewe = R.parse(fixture('rewe-ebon-1.txt'));
    expect(rewe.zeilen.length).toBeGreaterThan(0);
  });

  test('L7 Rabattzeile ohne Artikel davor: Hinweis unlesbar, kein Absturz', () => {
    const r = R.parse('Lidl\n  Lidl Plus Rabatt   -0,13\nBio Kiwi   3,49 A\nzu zahlen   3,49\n02.11.26 19:09');
    expect(r.codes).toContain('unlesbar');
    expect(r.zeilen).toHaveLength(1);
    expect(r.zeilen[0].gesamt).toBe(3.49);
  });

  test('L7b Rabatt größer als der Preis: 0,00 und Hinweis rabatt_minus', () => {
    const r = R.parse('Lidl\nBio Kiwi   1,00 A\n  Lidl Plus Rabatt   -1,50\nzu zahlen   0,00\n02.11.26 19:09');
    expect(r.codes).toContain('rabatt_minus');
    expect(r.zeilen[0].gesamt).toBe(0);
  });

  test('L10 rows(): gesamtpreis nach Rabatt, 0,00 bleibt erhalten', () => {
    const rows = R.rows(res);
    expect(rows).toHaveLength(22);
    expect(rows.find((x) => /rote bete/i.test(x.artikel))).toMatchObject({ shop: 'Lidl', datum: '2026-11-02', menge: 3, gesamtpreis: 3.75 });
    expect(rows.find((x) => /schokotr/i.test(x.artikel)).gesamtpreis).toBe(0);
    expect(rows.every((x) => x.gesamtpreis >= 0)).toBe(true);
  });
});

test.describe('BL.receipt: REWE Papierbon und Rabattzeilen bei REWE', () => {
  test('L8 REWE eBon: Rabattzeile PREISVORTEIL AKTION bleibt ausgelassen (eigene Zeile)', () => {
    const res = R.parse(fixture('rewe-ebon-1.txt'));
    expect(res.ausgelassen.some((a) => /preisvorteil/i.test(a.name) && a.grund === 'rabatt')).toBe(true);
    expect(res.zeilen.every((z) => z.rabatt === undefined)).toBe(true);
  });

  test('L9 REWE Papierbon (echt): 2 Zeilen, Menge, Summe', () => {
    const res = R.parse(fixture('echt/rewe-papier-2026-11-05.txt'));
    expect(res.typ).toBe('rewe_ebon');
    expect(res.zeilen).toHaveLength(2);
    expect(plain(by(res, /karotten/i))).toMatchObject({ menge: 2, preis: 0.99, gesamt: 1.98 });
    expect(plain(by(res, /churros/i))).toMatchObject({ gesamt: 3.49 });
    expect(res.summe).toBe(5.47);
    expect(res.positionen_summe).toBe(5.47);
  });
});

test.describe('BL.receipt: kaputte und fremde Eingaben', () => {
  test('leerer Text, fremder Text und Zufallszeilen ergeben ok:false mit klarem Hinweis', () => {
    const empty = R.parse('');
    expect(empty).toMatchObject({ ok: false, zeilen: [] });
    expect(empty.codes).toEqual(['leer']);
    expect(empty.hinweise[0]).toContain('kein Text');
    const other = R.parse('Hallo Welt\nDas ist kein Beleg 12,50');
    expect(other.ok).toBe(false);
    expect(other.codes).toEqual(['unbekannt']);
    const broken = R.parse('REWE eBon\nxx 12\n??? ,,\nSUMME EUR 10,00');
    expect(broken.ok).toBe(false);
    expect(broken.codes).toContain('layout_bon');
    expect(broken.hinweise.join(' ')).toContain('Layout');
    expect(broken.zeilen).toEqual([]);
  });

  test('ein eBon ohne Steuerkennzeichen (anderes Layout) liefert kein Gemisch aus Fehlgriffen', () => {
    const t = 'REWE Markt GmbH\neBon\nSKYR NATUR 500G   1,29\nBANANEN   2,19\nSUMME EUR 3,48';
    const r = R.parse(t);
    expect(r.ok).toBe(false);
    expect(r.zeilen).toEqual([]);
  });

  test('nur Pfand und Rabatt: ok:false mit Hinweis', () => {
    const t = 'REWE eBon\nPFAND 0,25 EINWEG        0,25 A\nSUMME EUR 0,25\nDatum 02.11.2026';
    const r = R.parse(t);
    expect(r.ok).toBe(false);
    expect(r.codes).toContain('nur_nonfood');
  });

  test('Mengenzeile, die nicht zum Preis passt, wird gemeldet und als Menge 1 übernommen', () => {
    const t = 'REWE eBon\nSKYR NATUR 500G      5,16 B\n  3 Stk x   1,29\nSUMME EUR 5,16\n02.11.2026';
    const r = R.parse(t);
    expect(r.ok).toBe(true);
    expect(r.zeilen[0]).toMatchObject({ menge: 1, gesamt: 5.16 });
    expect(r.codes).toContain('menge');
  });

  test('fehlendes Datum wird gemeldet (das Blatt verlangt dann ein Datum)', () => {
    const t = 'REWE eBon\nSKYR NATUR 500G      1,29 B\nSUMME EUR 1,29';
    const r = R.parse(t);
    expect(r.ok).toBe(true);
    expect(r.datum).toBe('');
    expect(r.codes).toContain('kein_datum');
  });
});

test.describe('BL.receipt: Hilfen', () => {
  test('Packungsgröße aus dem Namen', () => {
    expect(plain(R.packung('ja! Skyr Natur 500g'))).toEqual({ packung_g: 500 });
    expect(plain(R.packung('Mineralwasser 1,5 l 6er'))).toEqual({ packung_ml: 1500, packung_stk: 6 });
    expect(plain(R.packung('Reis 1kg'))).toEqual({ packung_g: 1000 });
    expect(plain(R.packung('Eier 10 Stück'))).toEqual({ packung_stk: 10 });
    expect(plain(R.packung('Bananen'))).toEqual({});
  });

  test('itemsToLines: Zeilen nach y gruppiert, Lücken werden Spaltentrenner (zwei Leerzeichen)', () => {
    const it = (str, x, y, w) => ({ str, transform: [9, 0, 0, 9, x, y], width: w });
    const lines = R.itemsToLines([it('5,16 B', 300, 700, 30), it('JA! SKYR NATUR 500G', 20, 700.5, 100), it('4 Stk x 1,29', 40, 688, 60), it('SUMME', 20, 650, 30), it('EUR', 52, 650, 15)]);
    expect(lines).toEqual(['JA! SKYR NATUR 500G  5,16 B', '4 Stk x 1,29', 'SUMME EUR']);
  });
});

/* Paket B1: Parser-Registrierung (docs/SCHLAF-BONS-PLAN.md Abschnitt 6). Ein eigener Kontext je Test, damit Eintragungen nichts verschieben. */
test.describe('BL.receipt: Parser-Registrierung', () => {
  const testParser = {
    typ: 'test_bon', shop: 'Testmarkt', quelleKey: 'x.nicht.da', quelleDe: 'Testmarkt Bon (PDF)', experimentell: true,
    detect: (t) => /TESTMARKT/.test(t),
    parse: (t) => ({ ok: true, datum: '2026-11-03', zeilen: [{ name: 'Testbrot', menge: 1, einheit: 'Stück', preis: 2.5, gesamt: 2.5 }], summe: 2.5, positionen_summe: 2.5 })
  };

  test('die drei eingebauten Parser stehen in der alten Reihenfolge (Rechnung vor den Bons)', () => {
    const Q = load();
    expect(Q.parsers().map((p) => p.typ)).toEqual(['rewe_rechnung', 'lidl_bon', 'rewe_ebon']);
    expect(Q.parsers().find((p) => p.typ === 'lidl_bon').experimentell).toBe(true);
    expect(Q.parsers().some((p) => /kaufland|lidl_plus/i.test(p.typ))).toBe(false);
  });

  test('ein eingetragener Test-Parser wird von detect und parse gefunden; fehlende Felder kommen aus der Eintragung', () => {
    const Q = load();
    expect(Q.register(testParser)).toBe('test_bon');
    expect(Q.detect('TESTMARKT Kassenbon')).toBe('test_bon');
    const r = plain(Q.parse('TESTMARKT Kassenbon\nTestbrot 2,50 A'));
    expect(r).toMatchObject({ ok: true, typ: 'test_bon', shop: 'Testmarkt', quelle: 'Testmarkt Bon (PDF)', experimentell: true, datum: '2026-11-03', summe: 2.5, ausgelassen: [], hinweise: [], codes: [] });
    expect(r.zeilen).toHaveLength(1);
    expect(plain(Q.rows(Q.parse('TESTMARKT'))[0])).toEqual({ datum: '2026-11-03', shop: 'Testmarkt', artikel: 'Testbrot', menge: 1, einheit: 'Stück', gesamtpreis: 2.5 });
    expect(Q.parsers().map((p) => p.typ)).toEqual(['rewe_rechnung', 'lidl_bon', 'rewe_ebon', 'test_bon']);
  });

  test('Reihenfolge: der erste passende Parser gewinnt; eingebaute Texte werden weiter wie vorher erkannt', () => {
    const Q = load();
    Q.register(testParser);
    expect(Q.detect(fixture('rewe-ebon-1.txt'))).toBe('rewe_ebon');
    expect(Q.detect(fixture('rewe-rechnung-1.txt'))).toBe('rewe_rechnung');
    Q.register({ typ: 'zuerst', detect: (t) => /TESTMARKT/.test(t), parse: () => ({ ok: false }) });
    expect(Q.detect('TESTMARKT')).toBe('test_bon');   // „zuerst“ steht hinter test_bon, weil später eingetragen
    Q.register({ ...testParser, shop: 'Ersatz' });   // gleicher typ ersetzt, ohne die Stelle zu wechseln
    expect(Q.parse('TESTMARKT').shop).toBe('Ersatz');
    expect(Q.parsers().map((p) => p.typ).indexOf('test_bon')).toBe(3);
  });

  test('unbekannter Text bleibt ok:false; ein Parser, der wirft, liefert ok:false statt eines Fehlers; ungültige Eintragung wirft', () => {
    const Q = load();
    Q.register(testParser);
    const u = Q.parse('Hallo Welt');
    expect(u.ok).toBe(false);
    expect(u.codes).toEqual(['unbekannt']);
    Q.register({ typ: 'kaputt', detect: (t) => /KAPUTT/.test(t), parse: () => { throw new Error('x'); } });
    const k = Q.parse('KAPUTT');
    expect(k.ok).toBe(false);
    expect(k.codes).toEqual(['parser_fehler']);
    expect(() => Q.register({ typ: 'x' })).toThrow();
    expect(() => Q.register(null)).toThrow();
    expect(Q.parse('').codes).toEqual(['leer']);
  });
});
