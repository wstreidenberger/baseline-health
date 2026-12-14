/* EEG-Kalibrierung des Tiefschlafs (Paket E1, PLAN-EEG-SCHLAF 1.4, 3.1, 3.6, 3.7): BL.sleepEeg (src/core/73-sleep-eeg.js) in einem vm-Kontext mit BL-Stub
   (Muster wie sleep-deep.spec.mjs). Alle Zahlen sind erfunden: die Rechenfälle aus Plan 1.4 (Faktor 1,35 usw.) und test/fixtures/eeg-nights-sample.json.
   Zeitzone fest Europe/Berlin. Außerdem: Kalibrierziel des Puls-Index (CORE.calibrate aus src/modules/pz/script.js). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const FX = JSON.parse(read('test/fixtures/eeg-nights-sample.json'));
const DAY = 86400000;

let TZ_OLD;
test.beforeAll(() => { TZ_OLD = process.env.TZ; process.env.TZ = 'Europe/Berlin'; });
test.afterAll(() => { if (TZ_OLD === undefined) delete process.env.TZ; else process.env.TZ = TZ_OLD; });

function load() {
  const BL = {};
  const ctx = vm.createContext({ BL, console, Math, Date, JSON, Object, Array, isFinite, String, Number, Set });
  for (const f of ['src/core/71-health-map.js', 'src/data/sleep-norms.js', 'src/core/73-sleep-eeg.js', 'src/core/74-sleep-deep.js']) vm.runInContext(read(f), ctx, { filename: path.basename(f) });
  return BL;
}
const TODAY = '2026-03-01';
const dayMs = (datum) => { const [y, m, d] = datum.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const back = (n) => new Date(dayMs(TODAY) - n * DAY).toISOString().slice(0, 10);   // n Tage vor TODAY
/* Nacht 23:00–07:00 (UTC-Stempel, die Zeitzone spielt hier keine Rolle) */
const span = (datum, shiftMin = 0, lenMin = 480) => { const s = dayMs(datum) - 60 * 60000 + shiftMin * 60000; return { start: s, ende: s + lenMin * 60000 }; };
const eegDoc = (datum, tief, o = {}) => {
  const sp = span(datum, o.shift || 0, o.len || 480), rem = o.rem == null ? 100 : o.rem, leicht = o.leicht == null ? 250 : o.leicht;
  return { id: o.id || datum + 'T2300', datum, zeit: '23:00', t: sp.start, dauer_min: o.len || 480, art: 'schlaf', quelle: 'manuell', geraet: 'muse_s',
    schlaf: { aufwachtag: datum, start: sp.start, ende: sp.ende, bett_min: o.len || 480, schlaf_min: rem + leicht + tief, tief, rem, leicht, wach: 30, score: o.score == null ? 70 : o.score, intensitaet: 50 } };
};
const dev = (datum, tief, o = {}) => Object.assign({ tief, schlaf: 452, rem: 100, leicht: 300, wach: 28, bett_min: o.len || 480, ohneDaten_min: o.ohne || 0 }, span(datum, o.shift || 0, o.len || 480));
/* pickSleep-Eintrag mit Fitbit-Nacht (quelle fitbit) bzw. Withings (quelle withings, passiv) */
const pick = (datum, tief, o = {}) => {
  const g = dev(datum, tief, o), w = o.withings ? dev(datum, o.withings.tief, o.withings) : null;
  const wiq = o.nurWithings;
  return { datum, quelle: wiq ? 'withings' : 'fitbit', grund: wiq ? 'nur_withings' : 'fitbit', unsicher: false, nacht: wiq ? w : g, alt: { fitbit: wiq ? null : g, withings: w } };
};
const eegMap = (BL, docs) => BL.sleepEeg.nights(docs);
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };

/* Rechenfall aus Plan 1.4: (Alter in Tagen, EEG, Fitbit) */
const TABLE = [[26, 66, 47], [23, 58, 39], [18, 72, 60], [10, 49, 30], [4, 81, 24], [1, 63, 44]];
function tableCase(BL) {
  const docs = TABLE.map(([a, e]) => eegDoc(back(a), e));
  const picks = TABLE.map(([a, , f]) => pick(back(a), f));
  return { eeg: eegMap(BL, docs), picks };
}

test.describe('BL.sleepEeg: Nächte, Paare, Kalibrierung', () => {
  test('K: Konstanten wie im Plan', () => {
    const K = load().sleepEeg.K;
    expect(K).toEqual({ C_MIN: 10, N_MIN: 3, N_SICHER: 5, FENSTER_TAGE: 90, HALBWERT_TAGE: 45, MAX_FAKTOR: 3, OVERLAP_MIN: 0.8, MIN_BETT: 180, MIN_SCHLAF: 120 });
  });

  test('nights: Fixture (8 Nächte + Meditation): zu kurze Nacht und Meditation raus, sieben Aufwachtage, längste je Tag', () => {
    const BL = load(), E = BL.sleepEeg;
    expect(FX.docs.filter((d) => d.art === 'schlaf').length).toBe(8);
    const n = E.nights(FX.docs);
    expect(Object.keys(n).sort()).toEqual(['2025-12-22', '2025-12-28', '2025-12-31', '2026-01-02', '2026-01-06', '2026-01-07', '2026-01-10']);
    expect(n['2026-01-04']).toBeUndefined();
    expect(n['2025-12-28']).toMatchObject({ datum: '2025-12-28', tief: 61, rem: 88, leicht: 281, wach: 35, schlaf: 430, bett_min: 465, score: 74, intensitaet: 52, hilfe_min: 6, id: '2025-12-27T2255' });
    expect(n['2026-01-02'].tief).toBe(58.5);
    // zweite, kürzere Sitzung am selben Aufwachtag (Nickerchen) gewinnt nicht; eine längere schon
    const nap = eegDoc('2025-12-28', 99, { id: 'nap', len: 200 }), lang = eegDoc('2025-12-28', 77, { id: 'lang', len: 520 });
    expect(E.nights(FX.docs.concat([nap]))['2025-12-28'].tief).toBe(61);
    expect(E.nights(FX.docs.concat([nap, lang]))['2025-12-28']).toMatchObject({ tief: 77, id: 'lang' });
    // ungültige Eingaben
    expect(E.nights(null)).toEqual({});
    expect(E.nights([{ art: 'schlaf' }, { art: 'schlaf', schlaf: { aufwachtag: 'x', tief: 5 } }, null])).toEqual({});
    // zu wenig Schlaf (schlaf_min < 120)
    expect(E.nights([eegDoc('2026-02-01', 10, { rem: 20, leicht: 50 })])).toEqual({});
  });

  test('Rechenfall Plan 1.4: Fitbit, sechs Paare -> Nacht E ausgeschlossen, Faktor 1,35 (1,33–1,39), n = 5, nicht unsicher', () => {
    const BL = load(), E = BL.sleepEeg, { eeg, picks } = tableCase(BL);
    const pr = E.pairs(eeg, picks, 'fitbit', TODAY);
    expect(pr.paare.length).toBe(6);
    expect(pr.ausgeschlossen).toEqual({ ueberlappung: 0, luecke: 0, keinWert: 0, alt: 0, faktor: 0 });
    const byAge = Object.fromEntries(pr.paare.map((p) => [p.alter_tage, p]));
    const lnWant = { 26: 0.288, 23: 0.328, 18: 0.158, 10: 0.389, 4: 0.984, 1: 0.301 }, wWant = { 26: 0.670, 23: 0.702, 18: 0.758, 10: 0.857, 4: 0.940, 1: 0.985 };
    for (const a of Object.keys(lnWant)) { expect(byAge[a].ln).toBeCloseTo(lnWant[a], 3); expect(byAge[a].w).toBeCloseTo(wWant[a], 3); }
    expect(byAge[26]).toMatchObject({ datum: back(26), eeg: 66, geraet: 47 });
    const k = E.calibrate(pr);
    expect(k).toMatchObject({ ok: true, faktor: 1.35, lo: 1.33, hi: 1.39, n: 5, nAlle: 6, unsicher: false, grund: null, ausreisser: [back(4)] });
    expect(k.ausgeschlossen.faktor).toBe(1);
    expect(k.paare.find((p) => p.datum === back(4))).toMatchObject({ ausgeschlossen: 'ausreisser', faktor: 2.68 });
    expect(k.paare.filter((p) => !p.ausgeschlossen).length).toBe(5);
    // calibrateAll: Withings hat hier keine Paare
    const all = E.calibrateAll(eeg, picks, TODAY);
    expect(all.fitbit).toMatchObject({ ok: true, faktor: 1.35, n: 5 });
    expect(all.withings).toMatchObject({ ok: false, grund: 'zuwenig', n: 0, nAlle: 0, faktor: null });
  });

  test('Rechenfall Plan 1.4: neue Fitbit-Nacht 38 min -> 55 min (Spanne 54–57); M2 55/452 = 12,2 % statt 8,4 %', () => {
    const BL = load(), E = BL.sleepEeg, { eeg, picks } = tableCase(BL);
    const kal = E.calibrateAll(eeg, picks, TODAY);
    expect(E.korrigiert(38, kal.fitbit)).toEqual({ wert: 55, lo: 54, hi: 57 });
    expect(E.korrigiert(38, kal.withings)).toBeNull();
    expect(E.korrigiert(null, kal.fitbit)).toBeNull();
    expect(E.korrigiert(0, kal.fitbit).wert).toBe(4);   // (0 + 10) * 1,35 - 10 = 3,5 -> 4: aus 0 wird höchstens wenig
    const neu = pick(TODAY, 38);
    neu.nacht.schlaf = 452;
    const out = E.apply([neu], {}, kal, { ein: true });
    expect(out.length).toBe(1);
    expect(out[0].nacht).toMatchObject({ tief: 55, tief_geraet: 38, tief_quelle: 'kal', tief_lo: 54, tief_hi: 57, kal: { faktor: 1.35, lo: 1.33, hi: 1.39, n: 5, unsicher: false } });
    const S = BL.sleepDeep;
    const m2 = S.compute('m2', { nights: out });
    expect(m2).toMatchObject({ wert: 12.2, unsicher: false, params: { tief: 55, schlaf: 452, tief_quelle: 'kal', tief_geraet: 38, kal_n: 5, tief_lo: 54, tief_hi: 57 } });
    expect(S.compute('m2', { nights: [neu] }).wert).toBe(8.4);
    expect(S.compute('m1', { nights: out })).toMatchObject({ wert: 55, params: { tief_quelle: 'kal', kal_n: 5 } });
  });

  test('Withings: zwei Paare -> zu wenig; Paar mit Gerät 0 und EEG 40 -> harte Grenze (Faktor), gezählt', () => {
    const BL = load(), E = BL.sleepEeg;
    const spec = [[12, 66, 47], [8, 58, 61]];
    const docs = spec.map(([a, e]) => eegDoc(back(a), e)), picks = spec.map(([a, , w]) => pick(back(a), 50, { nurWithings: true, withings: { tief: w } }));
    const k2 = E.calibrate(E.pairs(eegMap(BL, docs), picks, 'withings', TODAY));
    expect(k2).toMatchObject({ ok: false, grund: 'zuwenig', n: 2, nAlle: 2, faktor: null, lo: null, hi: null, unsicher: true });
    // drittes Paar 0 / 40: ln(50/10) = 1,61 > ln 3 -> raus, n bleibt 2
    docs.push(eegDoc(back(5), 40)); picks.push(pick(back(5), 50, { nurWithings: true, withings: { tief: 0 } }));
    const k3 = E.calibrate(E.pairs(eegMap(BL, docs), picks, 'withings', TODAY));
    expect(k3).toMatchObject({ ok: false, grund: 'zuwenig', n: 2, nAlle: 3, ausreisser: [back(5)] });
    expect(k3.ausgeschlossen.faktor).toBe(1);
    // mit einem guten dritten Paar: ok (n = 3, unsicher wegen n < 5)
    docs.push(eegDoc(back(3), 60)); picks.push(pick(back(3), 50, { nurWithings: true, withings: { tief: 55 } }));
    const k4 = E.calibrate(E.pairs(eegMap(BL, docs), picks, 'withings', TODAY));
    expect(k4).toMatchObject({ ok: true, n: 3, nAlle: 4, unsicher: true, ausreisser: [back(5)] });
    expect(k4.faktor).toBeGreaterThan(0.9); expect(k4.faktor).toBeLessThan(1.3);
    // Fitbit wird davon nicht berührt
    expect(E.calibrate(E.pairs(eegMap(BL, docs), picks, 'fitbit', TODAY)).n).toBe(0);
  });

  test('pairs: Überlappung < 80 % -> ueberlappung; Lücke > 60 min -> luecke; Alter > 90 d -> alt; beide 0 / ohne Wert -> keinWert', () => {
    const BL = load(), E = BL.sleepEeg;
    const docs = [eegDoc(back(5), 60), eegDoc(back(6), 60), eegDoc(back(7), 60), eegDoc(back(8), 0, { rem: 100, leicht: 250 }), eegDoc(back(9), 60), eegDoc(back(10), 60), eegDoc(back(90), 60), eegDoc(back(91), 60)];
    const picks = [
      pick(back(5), 40, { shift: 180 }),                        // Gerätenacht ab 02:00 (3 h später): 300 von 480 min = 62,5 % -> raus
      pick(back(6), 40, { ohne: 90 }),                          // 90 min ohne Phasendaten
      pick(back(7), 40, { ohne: 60 }),                          // genau 60: ok
      pick(back(8), 0),                                         // beide 0
      pick(back(9), 40, { shift: 96 }),                         // 384 von 480 = 80 %: ok (Grenze eingeschlossen)
      pick(back(10), 40),
      pick(back(90), 40),                                       // 90 Tage: gerade noch drin
      pick(back(91), 40),                                       // 91 Tage: raus
    ];
    picks.push({ datum: back(11), quelle: 'fitbit', nacht: {}, alt: { fitbit: { tief: null, start: 1, ende: 2 }, withings: null } });
    const pr = E.pairs(E.nights(docs), picks, 'fitbit', TODAY);
    expect(pr.ausgeschlossen).toEqual({ ueberlappung: 1, luecke: 1, keinWert: 1, alt: 1, faktor: 0 });
    expect(pr.paare.map((p) => p.datum)).toEqual([back(90), back(10), back(9), back(7)]);
    // Withings: ohneDaten_min gleiche Regel (60 ok, 61 nicht)
    const w1 = pick(back(7), 50, { nurWithings: true, withings: { tief: 40, ohne: 61 } }), w2 = pick(back(6), 50, { nurWithings: true, withings: { tief: 40, ohne: 60 } });
    const pw = E.pairs(E.nights([eegDoc(back(7), 60), eegDoc(back(6), 60)]), [w1, w2], 'withings', TODAY);
    expect(pw.ausgeschlossen.luecke).toBe(1);
    expect(pw.paare.length).toBe(1);
    // Paar wird auch aus alt gebildet, wenn die gewählte Quelle die andere ist (beide Geräte zählen)
    const beide = pick(back(4), 45, { withings: { tief: 70 } });
    const pb = E.pairs(E.nights([eegDoc(back(4), 60)]), [beide], 'withings', TODAY);
    expect(pb.paare.length).toBe(1); expect(pb.paare[0].geraet).toBe(70);
  });

  test('Gewichtung: ältere Paare ändern den Median weniger; MAD = 0 schaltet den Ausreißertest ab', () => {
    const BL = load(), E = BL.sleepEeg;
    // drei alte Paare (Alter 80/79/78) mit Verhältnis 80/50 = 1,6, zwei junge (2/1) mit 55/50 = 1,1
    const spec = [[80, 70], [79, 70], [78, 70], [2, 45], [1, 45]];
    const docs = spec.map(([a, e]) => eegDoc(back(a), e)), picks = spec.map(([a]) => pick(back(a), 40));
    const pr = E.pairs(E.nights(docs), picks, 'fitbit', TODAY);
    const k = E.calibrate(pr);
    expect(k).toMatchObject({ ok: true, faktor: 1.1, n: 5, ausreisser: [] });
    // ungewichtet läge der Median bei den alten Paaren
    expect(E.wMedian(pr.paare.map((p) => p.ln), null, 0.5)).toBeCloseTo(Math.log(1.6), 6);
    expect(E.wMedian(pr.paare.map((p) => p.ln), pr.paare.map((p) => p.w), 0.5)).toBeCloseTo(Math.log(1.1), 6);
    expect(k.hi / k.lo).toBeLessThan(1.6);
    expect(k.unsicher).toBe(false);
  });

  test('wMedian: Treppenfunktion mit Gewichten, Interpolation ohne; leer -> null', () => {
    const E = load().sleepEeg;
    expect(E.wMedian([1, 2, 3, 4], null, 0.5)).toBe(2.5);
    expect(E.wMedian([1, 2, 3, 4], null, 0.25)).toBe(1.75);
    expect(E.wMedian([1, 2, 3], [1, 1, 8], 0.5)).toBe(3);
    expect(E.wMedian([1, 2, 3], [8, 1, 1], 0.5)).toBe(1);
    expect(E.wMedian([5, 1, 3], [1, 1, 1], 0.5)).toBe(3);
    expect(E.wMedian([], [], 0.5)).toBeNull();
    expect(E.wMedian([1, 2], [0, 0], 0.5)).toBeNull();
    expect(E.wMedian(null, null)).toBeNull();
  });

  test('Spanne: breite Faktoren (hi/lo > 1,6) machen die Kalibrierung unsicher; n = 5 ohne breite Spanne nicht', () => {
    const BL = load(), E = BL.sleepEeg;
    // Verhältnisse 1,0 / 1,2 / 1,4 / 1,8 / 2,2 bei gleichem Alter -> Median 1,4, q1 1,2, q3 1,8 -> 1,5 (nicht > 1,6)
    const mk = (ratios) => {
      const docs = [], picks = [];
      ratios.forEach((r, i) => { const a = 10 + i; docs.push(eegDoc(back(a), Math.round(r * 50 - 10))); picks.push(pick(back(a), 40)); });
      return E.calibrate(E.pairs(E.nights(docs), picks, 'fitbit', TODAY));
    };
    const a = mk([1.0, 1.2, 1.4, 1.8, 2.2]);
    expect(a.ok).toBe(true); expect(a.n).toBe(5);
    const b = mk([1.0, 1.0, 1.0, 2.5, 2.5]);   // gleiches Alter nicht nötig; q1 = 1,0, q3 = 2,5 -> hi/lo 2,5
    expect(b.hi / b.lo).toBeGreaterThan(1.6);
    expect(b.unsicher).toBe(true);
  });
});

test.describe('BL.sleepEeg.apply', () => {
  test('Originale bleiben unverändert (tief eingefroren, deep-equal vor/nach); EEG hat Vorrang; kalibriert nur ohne EEG; nur_eeg-Einträge', () => {
    const BL = load(), E = BL.sleepEeg, { eeg, picks } = tableCase(BL);
    const kal = E.calibrateAll(eeg, picks, TODAY);
    // Nächte: eine mit EEG (Aufwachtag A: EEG 66 / Fitbit 47), eine ohne EEG (kalibriert), eine EEG-Nacht ohne Gerät
    const mitEeg = picks[0], ohneEeg = pick(TODAY, 38);
    const extraEeg = E.nights([eegDoc(back(40), 71)]);
    const alleEeg = Object.assign({ [back(26)]: eeg[back(26)] }, extraEeg);
    const input = [ohneEeg, mitEeg];
    const snap = JSON.stringify([input, alleEeg, kal]);
    deepFreeze(input); deepFreeze(alleEeg); deepFreeze(kal);
    const out = E.apply(input, alleEeg, kal, { ein: true });
    expect(JSON.stringify([input, alleEeg, kal])).toBe(snap);
    expect(out.map((e) => e.datum)).toEqual([back(40), back(26), TODAY]);
    const [nur, eg, kl] = out;
    expect(eg.nacht).toMatchObject({ tief: 66, tief_geraet: 47, tief_quelle: 'eeg', eeg: { id: back(26) + 'T2300', score: 70, intensitaet: 50 } });
    expect(eg.nacht.kal).toBeUndefined();
    expect(eg.alt).toBe(mitEeg.alt);                           // alt wird durchgereicht, nicht kopiert
    expect(eg.nacht).not.toBe(mitEeg.nacht);                   // flache Kopie
    expect(kl.nacht).toMatchObject({ tief: 55, tief_geraet: 38, tief_quelle: 'kal' });
    expect(nur).toMatchObject({ quelle: 'eeg', grund: 'nur_eeg', unsicher: false, alt: {}, nacht: { tief: 71, tief_geraet: null, tief_quelle: 'eeg', schlaf: 421 } });
    expect(nur.nacht.start).toBeGreaterThan(0);
    // Einheit: M1/M2/M3 sehen die Nacht; M4 ohne Phasen, M6 nur eine Seite
    const S = BL.sleepDeep, c = { nights: out, today: back(40) };
    expect(S.compute('m1', c)).toMatchObject({ wert: 71, params: { tief_quelle: 'eeg' } });
    expect(S.compute('m4', c).key).toBe('sd.m4.keine_phasen');
    expect(S.compute('m6', c).key).toBe('sd.m6.nur_eine');
    expect(S.compute('m2', c).wert).toBe(16.9);                 // 71 / 421
  });

  test('Schalter aus: alles Gerät, keine EEG-Nächte, keine nur_eeg-Einträge; Eingaben ohne EEG ergeben Kopien mit tief_quelle "geraet"', () => {
    const BL = load(), E = BL.sleepEeg, { eeg, picks } = tableCase(BL);
    const kal = E.calibrateAll(eeg, picks, TODAY);
    const input = picks.concat([pick(TODAY, 38)]);
    const out = E.apply(input, Object.assign({}, eeg, E.nights([eegDoc(back(50), 70)])), kal, { ein: false });
    expect(out.length).toBe(input.length);
    out.forEach((e, i) => { expect(e.nacht.tief).toBe(input[i].nacht.tief); expect(e.nacht.tief_quelle).toBe('geraet'); expect(e.nacht.tief_geraet).toBe(input[i].nacht.tief); expect(e.nacht.kal).toBeUndefined(); });
    // ohne EEG und ohne Kalibrierung
    const o2 = E.apply(input, {}, { fitbit: { ok: false }, withings: { ok: false } }, { ein: true });
    o2.forEach((e, i) => { expect(e.nacht.tief_quelle).toBe('geraet'); expect(e.nacht.tief).toBe(input[i].nacht.tief); });
    expect(E.apply(null, null, null, null)).toEqual([]);
  });

  test('EEG-Nacht ohne ausreichende Überlappung mit der gewählten Gerätenacht -> nicht vorgezogen (kalibriert bzw. Gerät)', () => {
    const BL = load(), E = BL.sleepEeg, { eeg, picks } = tableCase(BL);
    const kal = E.calibrateAll(eeg, picks, TODAY);
    const d = back(60);
    const eg = E.nights([eegDoc(d, 80)]);
    const fremd = pick(d, 38, { shift: 240 });                 // Gerätenacht 4 h später: 240 von 480 min = 50 %
    const o = E.apply([fremd], eg, kal, { ein: true });
    expect(o.length).toBe(1);                                  // der Tag ist belegt, kein nur_eeg
    expect(o[0].nacht).toMatchObject({ tief: 55, tief_quelle: 'kal' });
    const o2 = E.apply([fremd], eg, { fitbit: { ok: false } }, { ein: true });
    expect(o2[0].nacht).toMatchObject({ tief: 38, tief_quelle: 'geraet', tief_geraet: 38 });
    // Withings-Nacht (passiv) wird mit dem Withings-Faktor kalibriert, nicht mit dem Fitbit-Faktor
    const wk = { fitbit: kal.fitbit, withings: { ok: true, faktor: 0.8, lo: 0.7, hi: 0.9, n: 3, unsicher: true } };
    const wp = pick(back(70), 100, { nurWithings: true, withings: { tief: 100 } });
    const o3 = E.apply([wp], {}, wk, { ein: true })[0];
    expect(o3.nacht).toMatchObject({ tief: Math.round(110 * 0.8 - 10), tief_quelle: 'kal', tief_lo: Math.round(110 * 0.7 - 10), tief_hi: Math.round(110 * 0.9 - 10) });
    expect(o3.nacht.kal).toMatchObject({ n: 3, unsicher: true });
    expect(BL.sleepDeep.compute('m1', { nights: [o3] }).unsicher).toBe(true);   // unsichere Kalibrierung -> unsicher
  });

  test('Fixture-Lauf: 7 EEG-Nächte, vier mit Fitbit-Nacht (23:00–07:00) -> vier Paare, drei nur_eeg-Einträge, Reihenfolge nach Datum', () => {
    const BL = load(), E = BL.sleepEeg, eeg = E.nights(FX.docs);
    const fitbit = { '2025-12-28': 52, '2025-12-31': 36, '2026-01-02': 47, '2026-01-06': 41 };
    const picks = Object.keys(fitbit).map((d) => {
      const s = Date.UTC(...d.split('-').map((x, i) => (i === 1 ? +x - 1 : +x)), 0, 0) - 3600000 - 3600000, e = s + 480 * 60000;   // 23:00 MEZ Vortag bis 07:00 MEZ
      const g = { tief: fitbit[d], schlaf: 430, start: s, ende: e, bett_min: 480, ohneDaten_min: 0 };
      return { datum: d, quelle: 'fitbit', grund: 'fitbit', unsicher: false, nacht: g, alt: { fitbit: g, withings: null } };
    });
    const now = '2026-01-10';
    const kal = E.calibrateAll(eeg, picks, now);
    expect(kal.fitbit.nAlle).toBe(4);
    expect(kal.fitbit.ok).toBe(true);
    expect(kal.fitbit.n).toBe(4);
    expect(kal.fitbit.unsicher).toBe(true);            // n < 5
    const out = E.apply(picks, eeg, kal, { ein: true });
    expect(out.map((e) => e.datum)).toEqual(['2025-12-22', '2025-12-28', '2025-12-31', '2026-01-02', '2026-01-06', '2026-01-07', '2026-01-10']);
    expect(out.filter((e) => e.grund === 'nur_eeg').map((e) => e.datum)).toEqual(['2025-12-22', '2026-01-07', '2026-01-10']);
    out.filter((e) => e.alt.fitbit).forEach((e) => expect(e.nacht.tief_quelle).toBe('eeg'));
    expect(out.find((e) => e.datum === '2025-12-28').nacht.tief).toBe(61);
  });

  test('M4 rechnet gegen den Gerätewert (tief_geraet), nicht gegen den EEG- oder kalibrierten Wert; Rückfall auf tief', () => {
    const S = load().sleepDeep;
    // W5, L20, D30 ... Fenster 210: tief35 = 30 (D30 liegt im Fenster); Gerät 40, EEG 64
    const mk = (extra) => ({ datum: '2026-01-01', quelle: 'fitbit', nacht: Object.assign({ tief: 64, schlaf: 400, phasen: 'W5,L20,D30,L300' }, extra) });
    const mit = S.compute('m4', { nights: [mk({ tief_geraet: 40, tief_quelle: 'eeg' })] });
    expect(mit.wert).toBe(75);
    expect(mit.params).toMatchObject({ tief35: 30, tief: 64, tief_geraet: 40 });
    expect(S.compute('m4', { nights: [mk({})] }).wert).toBe(46.9);   // ohne tief_geraet: 30 / 64
    // Gerät 0 min, EEG > 0: kein Anteil
    expect(S.compute('m4', { nights: [mk({ tief_geraet: 0 })] })).toMatchObject({ wert: null, key: 'sd.m4.kein_tief' });
  });

  test('ziel: ab fünf Nächten der letzten 90 Tage, gewichteter Median, auf 20–180 min geklemmt', () => {
    const E = load().sleepEeg;
    const m = (arr) => Object.fromEntries(arr.map(([a, t]) => [back(a), { datum: back(a), tief: t }]));
    expect(E.ziel({}, TODAY)).toBeNull();
    expect(E.ziel(m([[1, 50], [2, 50], [3, 50], [4, 50]]), TODAY)).toBeNull();
    expect(E.ziel(m([[1, 50], [2, 50], [3, 50], [4, 50], [5, 50]]), TODAY)).toEqual({ zielTief: 50, n: 5 });
    expect(E.ziel(m([[1, 5], [2, 5], [3, 5], [4, 5], [5, 5]]), TODAY).zielTief).toBe(20);
    expect(E.ziel(m([[1, 300], [2, 300], [3, 300], [4, 300], [5, 300]]), TODAY).zielTief).toBe(180);
    // zu alte (> 90 Tage) und künftige Nächte zählen nicht
    expect(E.ziel(m([[1, 50], [2, 50], [3, 50], [4, 50], [91, 50], [95, 50], [-3, 50]]), TODAY)).toBeNull();
    // Gewichtung: zwei junge Nächte mit 40 überstimmen drei alte mit 100
    expect(E.ziel(m([[1, 40], [2, 40], [85, 100], [86, 100], [87, 100]]), TODAY)).toEqual({ zielTief: 40, n: 5 });
    // Rundung auf ganze Minuten
    expect(E.ziel(m([[1, 62.4], [2, 62.4], [3, 62.4], [4, 62.4], [5, 62.4]]), TODAY).zielTief).toBe(62);
  });

  test('rein: gleiche Eingabe, gleiches Ergebnis; keine BL.t-Aufrufe, kein DOM/Store im Quelltext', () => {
    const BL = load(), E = BL.sleepEeg, { eeg, picks } = tableCase(BL);
    const a = JSON.stringify(E.calibrateAll(eeg, picks, TODAY)), b = JSON.stringify(E.calibrateAll(eeg, picks, TODAY));
    expect(a).toBe(b);
    const src = read('src/core/73-sleep-eeg.js').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(/BL\.t\(|document|BL\.store|localStorage|fetch\(/.test(src)).toBe(false);
  });
});

/* ---------- Kalibrierziel im Puls-Index (src/modules/pz/script.js, CORE.calibrate) ---------- */
function loadCore() {
  const src = read('src/modules/pz/script.js'), i = src.indexOf('const CORE = (() => {'), j = src.indexOf('\n})();', i);
  expect(i).toBeGreaterThanOrEqual(0); expect(j).toBeGreaterThan(i);
  const ctx = vm.createContext({ Math, Number, Array, Object, JSON, Date, isFinite, String });
  return vm.runInContext(src.slice(i, j + 6) + '\nCORE;', ctx);
}
/* zwölf synthetische Nächte (480 Minutenpulswerte, fester Seed) */
function synthNights(CORE) {
  let seed = 90210; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const items = [], hist = [];
  for (let k = 0; k < 12; k++) {
    const hr = [], mn = [], mx = [], wk = [];
    for (let m = 0; m < 480; m++) {
      const v = 58 + 6 * Math.sin(m / 37 + k) + 4 * Math.sin(m / 11) + 3 * (rnd() - 0.5) + (m < 20 || m > 455 ? 10 : 0);
      hr.push(Math.round(v)); mn.push(Math.round(v) - 1 - Math.floor(rnd() * 2)); mx.push(Math.round(v) + 1 + Math.floor(rnd() * 5)); wk.push(0);
    }
    const P = CORE.prepNight(hr, mn, mx, wk, null);
    items.push({ P, base: CORE.baseFrom(hist.slice(-28)) });
    hist.push(P.stats);
  }
  return items;
}

test.describe('Puls-Index M7: Kalibrierziel', () => {
  test('CORE.calibrate(items, ziel): Standard 75 min unverändert, eigenes Ziel (z. B. 62) wird getroffen; ALG bleibt 12', () => {
    const CORE = loadCore();
    expect(CORE.ALG).toBe(12);
    expect(CORE.ZIEL_TIEF).toBe(75);
    const items = synthNights(CORE);
    expect(CORE.calibrate(items.slice(0, 9))).toBeNull();      // weniger als 10 Nächte
    const std = CORE.calibrate(items), c62 = CORE.calibrate(items, 62), c90 = CORE.calibrate(items, 90);
    expect(std).toMatchObject({ zielTief: 75, n: 12, zielRem: 0.22 });
    expect(c62).toMatchObject({ zielTief: 62, n: 12 });
    expect(JSON.stringify(CORE.calibrate(items, 75))).toBe(JSON.stringify(std));
    expect(c62.cD).toBeLessThan(std.cD); expect(c90.cD).toBeGreaterThan(std.cD);
    // der Mehrnächte-Schnitt des Tiefschlaf-Index trifft das Ziel (ganzzahlig gerundete Nächte -> Toleranz 1 min)
    const mean = (c) => items.reduce((a, it) => a + CORE.stageNight(it.P, it.base, c, 0).idx.tief, 0) / items.length;
    for (const [c, z] of [[std, 75], [c62, 62], [c90, 90]]) expect(Math.abs(mean(c) - z)).toBeLessThan(1.5);
  });

  test('Quelltext: Ziel aus BL.sleepEeg.ziel nur mit Schalter, Neukalibrierung bei Zielabweichung > 5 min, Statuszeile', () => {
    const src = read('src/modules/pz/script.js');
    expect(src).toMatch(/BL\.sleepEeg\.ziel\(BL\.sleepEeg\.nights\(docs\), end\)/);
    expect(src).toMatch(/eeg_kalibrierung === false/);
    expect(src).toMatch(/raw\.doc\('config\/schlaf'\)/);
    expect(src).toMatch(/Math\.abs\(\(isNum\(kal\.zielTief\) \? kal\.zielTief : CORE\.ZIEL_TIEF\) - zielTief\) > 5/);
    expect(src).toMatch(/ziel_quelle: zielQuelle, ziel_n: zielN/);
    expect(src).toMatch(/const ALG = 12;/);
    expect(read('src/modules/pz/template.html')).toMatch(/id="kalZiel"/);
  });
});
