/* Tiefschlaf-Kennzahlen M1–M7 (Paket T1, src/core/74-sleep-deep.js, src/data/sleep-norms.js). Läuft ohne Browser: die Dateien werden in einem vm-Kontext mit einem
   BL-Stub geladen (Muster wie sleep-pick.spec.mjs). Nächte: drei echte Nächte (test/fixtures/sleep-nights.json, 300 Tage zurück: Aufwachtage 07.–09.01.2026, Original 03.–05.11.2026)
   über M.sleepDocs + M.pickSleep (S1); Puls-Index: test/fixtures/pz-naechte-sample.json. Zeitzone fest Europe/Berlin. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const NIGHTS = JSON.parse(read('test/fixtures/sleep-nights.json'));
const PZ = JSON.parse(read('test/fixtures/pz-naechte-sample.json'));

let TZ_OLD;
test.beforeAll(() => { TZ_OLD = process.env.TZ; process.env.TZ = 'Europe/Berlin'; });
test.afterAll(() => { if (TZ_OLD === undefined) delete process.env.TZ; else process.env.TZ = TZ_OLD; });

function load() {
  const BL = {};
  const ctx = vm.createContext({ BL, console, Math, Date, JSON, Object, Array, isFinite, String, Number, Set });
  for (const f of ['src/core/71-health-map.js', 'src/data/sleep-norms.js', 'src/core/74-sleep-deep.js']) vm.runInContext(read(f), ctx, { filename: path.basename(f) });
  return BL;
}
/* pickSleep-Einträge der drei echten Nächte, ältestes zuerst */
function realNights(BL) {
  const docs = BL.healthMap.sleepDocs(NIGHTS, { quelle: 'mock' });
  const pick = BL.healthMap.pickSleep(docs);
  return Object.keys(pick).sort().map((d) => pick[d]);
}
/* synthetische Nacht */
const dstr = (i) => new Date(Date.UTC(2026, 2, 1 + i)).toISOString().slice(0, 10);
const syn = (i, quelle, tief, extra) => ({ datum: dstr(i), quelle, grund: quelle, unsicher: false, nacht: Object.assign({ tief, schlaf: 480 }, extra || {}), alt: { fitbit: null, withings: null } });

test.describe('Tiefschlaf-Kennzahlen', () => {
  test('METHODS: sieben Methoden, m4 experimentell, m7 relativ; unbekannte Methode liefert key sd.unbekannt', () => {
    const S = load().sleepDeep;
    expect(S.METHODS.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']);
    expect(S.METHODS.find((m) => m.id === 'm4').experimentell).toBe(true);
    expect(S.METHODS.find((m) => m.id === 'm7').relativ).toBe(true);
    expect(S.compute('mX', {}).key).toBe('sd.unbekannt');
    for (const m of S.METHODS) expect(S.compute(m.id, { nights: [] }).wert).toBeNull();
  });

  test('M1/M2 auf den drei echten Nächten (05.11.: 47 min, 7,9 %; 04.11.: 30 min, 5,4 %; 03.11.: 23 min, 3,7 %)', () => {
    const BL = load(), S = BL.sleepDeep, n = realNights(BL);
    expect(n.map((e) => e.datum)).toEqual(['2026-01-07', '2026-01-08', '2026-01-09']);
    const at = (k) => ({ nights: n.slice(0, k + 1) });
    expect(S.compute('m1', at(2))).toMatchObject({ wert: 47, einheit: 'min', key: 'sd.m1', experimentell: false });
    expect(S.compute('m1', at(1)).wert).toBe(30);
    expect(S.compute('m1', at(0)).wert).toBe(23);
    expect(S.compute('m2', at(2))).toMatchObject({ wert: 7.9, einheit: '%', params: { tief: 47, schlaf: 596 } });
    expect(S.compute('m2', at(1)).wert).toBe(5.4);
    expect(S.compute('m2', at(0)).wert).toBe(3.7);
    // ctx.today wählt die Nacht
    expect(S.compute('m1', { nights: n, today: '2026-01-08' }).wert).toBe(30);
    // Schlaf < 60 min -> null
    expect(S.compute('m2', { nights: [syn(0, 'fitbit', 10, { schlaf: 50 })] })).toMatchObject({ wert: null, key: 'sd.m2.zu_kurz' });
    // Unsicherheit der Nacht wird durchgereicht
    expect(S.compute('m1', { nights: [Object.assign(syn(0, 'fitbit', 20), { unsicher: true })] }).unsicher).toBe(true);
  });

  test('Hilfsfunktionen: median, quartiles (Interpolation), theilSen (Gerade exakt), rle', () => {
    const S = load().sleepDeep;
    expect(S.median([5, 1, 3])).toBe(3);
    expect(S.median([1, 2, 3, 4])).toBe(2.5);
    expect(S.median([])).toBeNull();
    expect(S.quartiles([1, 2, 3, 4, 5])).toEqual({ q1: 2, med: 3, q3: 4, iqr: 2 });
    expect(S.quartiles([1, 2, 3, 4])).toEqual({ q1: 1.75, med: 2.5, q3: 3.25, iqr: 1.5 });
    expect(S.theilSen([0, 1, 2, 3, 4].map((x) => ({ x, y: 3 + 2 * x })))).toBe(2);
    expect(S.theilSen([{ x: 1, y: 1 }])).toBeNull();
    // ein Ausreißer ändert die Steigung nicht (Median der Paarsteigungen)
    expect(S.theilSen([0, 1, 2, 3, 4, 5, 6].map((x) => ({ x, y: x === 3 ? 100 : x })))).toBe(1);
    expect(S.rle('L40,D50,N12,xx,R30')).toEqual([{ level: 'L', min: 40 }, { level: 'D', min: 50 }, { level: 'N', min: 12 }, { level: 'R', min: 30 }]);
  });

  test('M3: Basislinie, Median/IQR 14 und 28 Tage, Theil-Sen-Trend auf 30 Nächten (tief = 30 + i)', () => {
    const S = load().sleepDeep;
    const nights = Array.from({ length: 30 }, (_, i) => syn(i, 'fitbit', 30 + i));
    const r = S.compute('m3', { nights });
    // heute i=29, tief 59. 14 Tage davor: 45..58 (Median 51,5, Q1 48,25, Q3 54,75); 28 Tage davor: 31..58 (Median 44,5, Q1 37,75, Q3 51,25)
    expect(r.wert).toBe(7.5);
    expect(r.einheit).toBe('min');
    expect(r.params).toMatchObject({ med14: 51.5, iqr14: 6.5, med28: 44.5, iqr28: 13.5, abw_iqr: 1.15, trend_woche: 7, n14: 14, n28: 28 });
    // zu wenig Nächte: weniger als 7 im 14-Tage-Fenster
    const few = S.compute('m3', { nights: nights.slice(0, 7) });   // heute i=6: 6 Nächte davor
    expect(few).toMatchObject({ wert: null, key: 'sd.zuwenig', params: { n: 6 } });
    // 7 davor reichen für den Median, aber nicht für den Trend (8 Punkte < 10)
    const sieben = S.compute('m3', { nights: nights.slice(0, 8) });
    expect(sieben.wert).toBe(4);   // heute 37, Median 33
    expect(sieben.key).toBe('sd.m3');
    expect(sieben.params.trend_woche).toBeNull();
    expect(sieben.params.med14).toBe(33);   // 30..36
    // IQR 0 -> keine IQR-Einheiten
    const flat = S.compute('m3', { nights: Array.from({ length: 10 }, (_, i) => syn(i, 'fitbit', 40)) });
    expect(flat.params.iqr14).toBe(0);
    expect(flat.params.abw_iqr).toBeNull();
  });

  test('M3: Geräte werden nicht gemischt (Fitbit-Nächte gegen Fitbit, Withings gegen Withings)', () => {
    const S = load().sleepDeep;
    const nights = Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? syn(i, 'fitbit', 30 + i) : syn(i, 'withings', 999)));
    const f = S.compute('m3', { nights, today: dstr(28) });   // Fitbit: davor 14,16,…,26 -> tief 44..56, Median 50
    expect(f.params).toMatchObject({ med14: 50, n14: 7, quelle: 'fitbit' });
    expect(f.wert).toBe(8);   // 58 - 50
    const w = S.compute('m3', { nights });                    // heute i=29 Withings: 7 Withings-Nächte, alle 999
    expect(w.wert).toBe(0);
    expect(w.params.med14).toBe(999);
  });

  test('M4: erste 3,5 h aus phasen — Withings 05.11. gegen unabhängige Zählung der Minutenstufen, Fitbit mit Lücke, ohne phasen -> null', () => {
    const BL = load(), S = BL.sleepDeep, n = realNights(BL);
    const e = n[2];   // Aufwachtag 09.01. = 05.11., Nacht = Withings
    expect(e.quelle).toBe('withings');
    // unabhängig aus den Rohdaten (Minutenraster): Einschlafen = erste Nicht-Wach-Minute, dann 210 min zählen
    const raw = NIGHTS.sleep.find((s) => s.dateOfSleep === '2026-01-09' && s.levels.data.length > 500);
    const grid = []; raw.levels.data.forEach((d) => { for (let k = 0; k < d.seconds / 60; k++) grid.push(d.level); });
    const on = grid.findIndex((l) => l !== 'wake');
    const win = grid.slice(on, on + 210), erwartet = win.filter((l) => l === 'deep').length;
    const r = S.compute('m4', { nights: n });
    expect(r).toMatchObject({ experimentell: true, einheit: '%', key: 'sd.m4' });
    expect(r.params.tief35).toBe(erwartet);
    expect(r.params.tief).toBe(47);
    expect(r.wert).toBe(Math.round(erwartet / 47 * 1000) / 10);
    expect(r.params).toMatchObject({ fenster_min: 210, abgedeckt_min: 210, luecke_min: 0 });
    // ohne phasen
    const ohne = JSON.parse(JSON.stringify(n)); delete ohne[2].nacht.phasen;
    expect(S.compute('m4', { nights: ohne })).toMatchObject({ wert: null, key: 'sd.m4.keine_phasen' });
    // handgerechnet: W5 (vor dem Einschlafen), L20, D30, N15 (Lücke zwischen Teilen), D40, L200 -> Fenster ab L: 20 + 30 + 15 (N) + 40 + 105 L = 210; tief35 = 70 von 80
    const h = { datum: '2026-01-01', quelle: 'fitbit', nacht: { tief: 80, schlaf: 400, phasen: 'W5,L20,D30,N15,D40,L200', teile: 2, luecke_min: 15, ohneDaten_min: 0 } };
    const g = S.compute('m4', { nights: [h] });
    expect(g.wert).toBe(87.5);
    expect(g.params).toMatchObject({ tief35: 70, tief: 80, luecke_min: 15, abgedeckt_min: 195, teile: 2 });
    expect(g.unsicher).toBe(true);
    expect(g.details.einschraenkung).toBe('sd.m4.einschraenkung_luecke');
    // Nacht kürzer als das Fenster
    expect(S.compute('m4', { nights: [{ datum: '2026-01-01', quelle: 'fitbit', nacht: { tief: 10, schlaf: 100, phasen: 'L40,D10' } }] }).params.abgedeckt_min).toBe(50);
    // tief = 0
    expect(S.compute('m4', { nights: [{ datum: '2026-01-01', quelle: 'fitbit', nacht: { tief: 0, schlaf: 400, phasen: 'L300' } }] })).toMatchObject({ wert: null, key: 'sd.m4.kein_tief' });
  });

  test('M5: Normtabelle — Quellen, Widerspruch, keine erfundenen Bereiche, Alter fehlt, Alter ohne Zeile', () => {
    const BL = load(), S = BL.sleepDeep, n = realNights(BL), N = BL.data.sleepNorms;
    expect(N.widerspruch).toBe(true);
    expect(N.widerspruch_key).toBe('sd.m5.widerspruch');
    expect(N.quellen).toEqual(['10.1093/sleep/27.7.1255', '10.1016/S2213-2600(19)30057-8', '10.1001/jama.284.7.861']);
    // jede Zeile trägt eine DOI der Quellenliste des Auftrags und nur belegte Zahlen (Van Cauter 2000: 18,9 % mit 16–25 J., 3,4 % mit 36–50 J.)
    for (const r of N.tabelle) expect(r.quelle).toMatch(/^10\./);
    expect(N.tabelle.map((r) => [r.von, r.bis, r.geschlecht, r.mittel])).toEqual([[16, 25, 'm', 18.9], [36, 50, 'm', 3.4]]);
    for (const r of N.tabelle) { expect(r.lo).toBeNull(); expect(r.hi).toBeNull(); }
    // 32 Jahre, männlich: keine Zeile -> leer mit Hinweis, trotzdem unsicher und mit den drei DOIs
    const a = S.compute('m5', { nights: n, profil: { alter: 32, geschlecht: 'm' } });
    expect(a).toMatchObject({ wert: 7.9, key: 'sd.m5.kein_band', unsicher: true });
    expect(a.params.quellen).toEqual(N.quellen);
    expect(a.params.widerspruch).toBe(true);
    expect(a.params.lage).toBeNull();
    expect(S.normBand(32, 'm')).toBeNull();
    // Alter in einer Zeile: nur Mittelwert, keine Einordnung
    const b = S.compute('m5', { nights: n, profil: { alter: 40, geschlecht: 'm' } });
    expect(b).toMatchObject({ key: 'sd.m5.nur_mittel', unsicher: true });
    expect(b.params).toMatchObject({ mittel: 3.4, sem: 1, lage: null, quelle: '10.1001/jama.284.7.861' });
    expect(S.compute('m5', { nights: n, profil: { alter: 20, geschlecht: 'männlich' } }).params.mittel).toBe(18.9);
    // Frau oder Geschlecht unbekannt: die Zeilen gelten nur für Männer
    expect(S.compute('m5', { nights: n, profil: { alter: 40, geschlecht: 'w' } }).key).toBe('sd.m5.kein_band');
    expect(S.compute('m5', { nights: n, profil: { alter: 40 } }).key).toBe('sd.m5.kein_band');
    // Alter fehlt
    expect(S.compute('m5', { nights: n, profil: { alter: null, geschlecht: 'm' } })).toMatchObject({ key: 'sd.m5.kein_alter', unsicher: true });
    expect(S.compute('m5', { nights: n }).key).toBe('sd.m5.kein_alter');
    // Einordnung greift, sobald eine Zeile ein Band trägt (hier eine geprüfte Test-Tabelle)
    N.tabelle.push({ von: 30, bis: 35, geschlecht: null, lo: 10, hi: 20, quelle: 'test' });
    expect(S.compute('m5', { nights: n, profil: { alter: 32, geschlecht: 'm' } })).toMatchObject({ key: 'sd.m5', params: { lo: 10, hi: 20, lage: 'unter' } });
  });

  test('M6: Gerätevergleich (03.11. −31, 04.11. +2, 05.11. 21 − 47 = −26, Median über drei Nächte −26), fehlende Seite', () => {
    const BL = load(), S = BL.sleepDeep, n = realNights(BL);
    const r = S.compute('m6', { nights: n });
    expect(r).toMatchObject({ wert: -26, einheit: 'min', unsicher: true, params: { fitbit: 21, withings: 47, diff: -26, med14: -26, n: 3 } });
    expect(r.details.geraete.length).toBeGreaterThan(0);
    expect(S.compute('m6', { nights: n, today: '2026-01-08' }).wert).toBe(2);
    expect(S.compute('m6', { nights: n, today: '2026-01-07' }).wert).toBe(-31);
    expect(S.compute('m6', { nights: n.slice(0, 2), today: '2026-01-07' }).params.n).toBe(1);
    const einseitig = [Object.assign(syn(0, 'fitbit', 30), { alt: { fitbit: { tief: 30 }, withings: null } })];
    expect(S.compute('m6', { nights: einseitig })).toMatchObject({ wert: null, key: 'sd.m6.nur_eine', unsicher: true, params: { fitbit: 30, withings: null } });
  });

  test('M7: Puls-Index relativ zur eigenen Basis (Median der nicht eingeschränkten Nächte), nie Minuten', () => {
    const S = load().sleepDeep;
    const nachten = PZ.naechte, kal = PZ.kalibrierung;
    expect(kal.zielTief).toBe(75);
    // 8 echte Nächte: davor nur 7 -> zu wenig
    const wenig = S.compute('m7', { nights: [], pz: { naechte: nachten, kalibrierung: kal } });
    expect(wenig).toMatchObject({ wert: null, key: 'sd.zuwenig', einheit: '%', params: { n: 7 } });
    // vier zusätzliche frühere Nächte (100, 110, 90, 105) und eine eingeschränkte (500, zählt nicht)
    const mk = (datum, tief, eing) => ({ datum, eingeschraenkt: !!eing, kalibriert: true, idx: { tief } });
    const extra = [mk('2025-12-30', 100), mk('2025-12-31', 110), mk('2026-01-01', 90), mk('2026-01-02', 105), mk('2025-12-29', 500, true)];
    const r = S.compute('m7', { nights: [], pz: { naechte: extra.concat(nachten), kalibrierung: kal } });
    // Basis: 60, 77, 90, 100, 103, 105, 110, 116, 119, 121, 121 -> Median 105; heute 98 -> 98/105*100 − 100 = −6,67 %
    expect(r.params).toMatchObject({ idx: 98, basis: 105, n: 11, kalibriert: true, zielTief: 75, kalN: 28 });
    expect(r.wert).toBe(-6.7);
    expect(r.einheit).toBe('%');
    expect(r.relativ).toBe(true);
    expect(r.unsicher).toBe(false);
    // eingeschränkte Nacht heute -> kein Wert
    const eing = JSON.parse(JSON.stringify(extra.concat(nachten))); eing[eing.length - 1].eingeschraenkt = true;
    expect(S.compute('m7', { nights: [], pz: { naechte: eing, kalibrierung: kal } })).toMatchObject({ wert: null, key: 'sd.m7.eingeschraenkt' });
    // ohne Kalibrierung unsicher
    expect(S.compute('m7', { nights: [], pz: { naechte: extra.concat(nachten) } }).unsicher).toBe(true);
  });

  test('keine Methode liefert für M7 Minuten; nur M7 liest pz_naechte', () => {
    const BL = load(), S = BL.sleepDeep, n = realNights(BL);
    const ctx = { nights: n, pz: { naechte: PZ.naechte, kalibrierung: PZ.kalibrierung }, profil: { alter: 32, geschlecht: 'm' } };
    for (const m of S.METHODS) { const r = S.compute(m.id, ctx); if (m.id === 'm7') expect(r.einheit).not.toBe('min'); }
    // ohne pz-Daten rechnen alle anderen Methoden gleich
    for (const id of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6']) expect(S.compute(id, ctx)).toEqual(S.compute(id, { nights: n, profil: ctx.profil }));
    expect(read('src/core/74-sleep-deep.js').match(/idx\.tief/g).length).toBeGreaterThan(0);
    // Quelltext: pz_naechte (idx.tief) wird nur in m7 gelesen
    const src = read('src/core/74-sleep-deep.js'), i7 = src.indexOf('function m7'), iF = src.indexOf('var FN');
    expect(src.slice(0, i7).replace(/\/\*[\s\S]*?\*\//g, '').includes('idx.tief')).toBe(false);
    expect(src.slice(iF).includes('idx.tief')).toBe(false);
  });

  test('deterministisch: gleiche Eingabe, gleiches Ergebnis; Eingabe bleibt unverändert', () => {
    const BL = load(), S = BL.sleepDeep, n = realNights(BL);
    const ctx = { nights: n, pz: { naechte: PZ.naechte, kalibrierung: PZ.kalibrierung }, profil: { alter: 40, geschlecht: 'm' } };
    const snap = JSON.stringify(ctx);
    const a = S.METHODS.map((m) => S.compute(m.id, ctx)), b = S.METHODS.map((m) => S.compute(m.id, ctx));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(ctx)).toBe(snap);
  });

  /* EEG-Schicht (Paket E1, PLAN-EEG-SCHLAF 3.6): Herkunft des Tiefschlafwerts in params, unsicher bei unsicherer Kalibrierung, M4 gegen den Gerätewert */
  test('EEG-Felder: M1–M3 melden tief_quelle/tief_geraet/kal_n; Nächte ohne EEG-Schicht bleiben "geraet" mit tief_geraet = tief', () => {
    const S = load().sleepDeep;
    const plain = [syn(0, 'fitbit', 40)];
    for (const id of ['m1', 'm2']) expect(S.compute(id, { nights: plain }).params).toMatchObject({ tief_quelle: 'geraet', tief_geraet: 40, kal_n: null });
    expect(S.compute('m1', { nights: plain }).params.tief_lo).toBeUndefined();
    // kalibrierte Nacht: unsicher nur bei unsicherer Kalibrierung
    const kal = (u) => ({ datum: dstr(0), quelle: 'fitbit', unsicher: false, nacht: { tief: 55, tief_geraet: 38, tief_quelle: 'kal', tief_lo: 54, tief_hi: 57, schlaf: 452, kal: { faktor: 1.35, lo: 1.33, hi: 1.39, n: 5, unsicher: u } }, alt: {} });
    expect(S.compute('m1', { nights: [kal(false)] })).toMatchObject({ wert: 55, unsicher: false, params: { tief_quelle: 'kal', tief_geraet: 38, kal_n: 5, tief_lo: 54, tief_hi: 57 } });
    expect(S.compute('m1', { nights: [kal(true)] }).unsicher).toBe(true);
    expect(S.compute('m2', { nights: [kal(true)] }).unsicher).toBe(true);
    // M3: Basislinie über die (korrigierte) Reihe, Herkunft der heutigen Nacht in params
    const reihe = []; for (let i = 0; i < 9; i++) reihe.push(Object.assign(syn(i, 'fitbit', 50 + i), {}));
    const heute = syn(9, 'fitbit', 60, { tief_quelle: 'eeg', tief_geraet: 41, eeg: { id: 'x' } });
    const r3 = S.compute('m3', { nights: reihe.concat([heute]) });
    expect(r3.params).toMatchObject({ tief: 60, tief_quelle: 'eeg', tief_geraet: 41, kal_n: null });
    expect(r3.wert).not.toBeNull();
  });

  test('M7: Ziel-Herkunft aus pz_kalibrierung (ziel_quelle, ziel_n) wird in params gemeldet; ohne Angaben null', () => {
    const S = load().sleepDeep;
    const mk = (datum, tief) => ({ datum, eingeschraenkt: false, kalibriert: true, idx: { tief } });
    const naechte = []; for (let i = 0; i < 12; i++) naechte.push(mk(dstr(i), 100 + i));
    const a = S.compute('m7', { nights: [], pz: { naechte, kalibrierung: { cD: 1, n: 14, zielTief: 62, ziel_quelle: 'eeg', ziel_n: 7 } } });
    expect(a.params).toMatchObject({ zielTief: 62, zielQuelle: 'eeg', zielN: 7 });
    const b = S.compute('m7', { nights: [], pz: { naechte, kalibrierung: { cD: 1, n: 14, zielTief: 75 } } });
    expect(b.params).toMatchObject({ zielTief: 75, zielQuelle: null, zielN: null });
  });
});
