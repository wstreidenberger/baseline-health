/* Opus-Abnahme EEG-Schlaf: unabhängige Nachrechnung von BL.sleepEeg (73) und der Wirkung auf BL.sleepDeep (74) mit EIGENEN erfundenen Fällen
   (keine Werte aus Plan 1.4, keine echten Nächte). Erwartungen von Hand gerechnet, im Kommentar je Fall. Zeitzone Europe/Berlin. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const DAY = 86400000, MIN = 60000;

let TZ_OLD;
test.beforeAll(() => { TZ_OLD = process.env.TZ; process.env.TZ = 'Europe/Berlin'; });
test.afterAll(() => { if (TZ_OLD === undefined) delete process.env.TZ; else process.env.TZ = TZ_OLD; });

function load() {
  const BL = {};
  const ctx = vm.createContext({ BL, console, Math, Date, JSON, Object, Array, isFinite, String, Number, Set });
  for (const f of ['src/core/71-health-map.js', 'src/data/sleep-norms.js', 'src/core/73-sleep-eeg.js', 'src/core/74-sleep-deep.js']) vm.runInContext(read(f), ctx, { filename: path.basename(f) });
  return BL;
}
const TODAY = '2026-06-30';
const dms = (d) => { const [y, m, x] = d.split('-').map(Number); return Date.UTC(y, m - 1, x); };
const back = (n) => new Date(dms(TODAY) - n * DAY).toISOString().slice(0, 10);
/* Nacht: Beginn = Aufwachtag 00:00 UTC + startMin (negativ = Vortag), Länge lenMin */
const span = (d, startMin, lenMin) => ({ start: dms(d) + startMin * MIN, ende: dms(d) + (startMin + lenMin) * MIN });
const eeg = (d, tief, o = {}) => {
  const sp = span(d, o.s ?? -60, o.len ?? 480);
  return { id: o.id || d + 'T2300', datum: back(1), zeit: '23:00', t: sp.start, dauer_min: o.len ?? 480, art: 'schlaf', quelle: 'manuell', geraet: 'muse_s',
    schlaf: { aufwachtag: d, ...sp, bett_min: o.len ?? 480, schlaf_min: 110 + 230 + tief, tief, rem: 110, leicht: 230, wach: 25 } };
};
const gnight = (d, tief, o = {}) => ({ tief, schlaf: 440, rem: 95, leicht: 300, wach: 30, bett_min: o.len ?? 480, ohneDaten_min: o.ohne ?? 0, ...span(d, o.s ?? -60, o.len ?? 480) });
const entry = (d, tief, o = {}) => {
  const f = o.nurW ? null : gnight(d, tief, o), w = o.w ? gnight(d, o.w.tief, o.w) : null;
  return { datum: d, quelle: o.nurW ? 'withings' : 'fitbit', grund: o.nurW ? 'nur_withings' : 'fitbit', unsicher: false, nacht: o.nurW ? w : f, alt: { fitbit: f, withings: w } };
};
const L = (e, g) => Math.log((e + 10) / (g + 10));
const close = (a, b, eps = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(eps);

test.describe('Opus: BL.sleepEeg unabhängig nachgerechnet', () => {
  test('Gewichtung (Halbwert 45 d), Fenster 90 d einschließlich, gewichteter Median und Quartile (4 Paare, unsicher)', () => {
    const BL = load(), S = BL.sleepEeg;
    /* Paare: (EEG, Fitbit, Alter) = (80,40,0) (70,50,45) (60,30,90) (75,45,10); (66,40,91) fällt als „alt“ heraus
       ln: 0,5878 w1 | 0,2877 w0,5 | 0,5596 w0,25 | 0,4353 w0,8572 -> sortiert 0,2877(0,5) 0,4353(0,8572) 0,5596(0,25) 0,5878(1); Summe 2,6072
       Median: Ziel 1,3036 -> kum 0,5 / 1,3572 -> 0,4353 -> e^ = 1,5454 -> 1,55. q1: Ziel 0,6518 -> 0,4353 -> 1,55. q3: Ziel 1,9554 -> 0,5878 -> 1,80. n = 4 < 5 -> unsicher */
    const ev = { [back(0)]: 80, [back(45)]: 70, [back(90)]: 60, [back(10)]: 75, [back(91)]: 66 };
    const dv = { [back(0)]: 40, [back(45)]: 50, [back(90)]: 30, [back(10)]: 45, [back(91)]: 40 };
    const en = S.nights(Object.keys(ev).map((d) => eeg(d, ev[d])));
    const picks = Object.keys(dv).map((d) => entry(d, dv[d]));
    const pr = S.pairs(en, picks, 'fitbit', TODAY);
    expect(pr.paare.length).toBe(4);
    expect(pr.ausgeschlossen.alt).toBe(1);
    const w = Object.fromEntries(pr.paare.map((p) => [p.alter_tage, p.w]));
    close(w[0], 1); close(w[45], 0.5); close(w[90], 0.25); close(w[10], Math.pow(0.5, 10 / 45));
    const ln0 = pr.paare.find((p) => p.alter_tage === 0).ln; close(ln0, L(80, 40));
    const k = S.calibrate(pr);
    expect(k.ok).toBe(true);
    expect(k.n).toBe(4);
    expect(k.faktor).toBe(1.55); expect(k.lo).toBe(1.55); expect(k.hi).toBe(1.8);
    expect(k.unsicher).toBe(true);
    /* Anwendung (Gerät+10)·f−10: 30 -> 40·1,55−10 = 52; Spanne lo 1,55 -> 52, hi 1,80 -> 62 */
    expect(S.korrigiert(30, k)).toEqual({ wert: 52, lo: 52, hi: 62 });
  });

  test('ältere Paare zählen weniger: gewichteter Median folgt dem jüngsten Paar, ungewichteter wäre ein anderer', () => {
    const BL = load(), S = BL.sleepEeg;
    /* (50,40,0) ln 0,1823 w1 | (90,40,80) ln 0,6931 w0,2916 | (95,40,80) ln 0,7419 w0,2916 -> Summe 1,583, Hälfte 0,79 -> 0,1823 -> Faktor 1,20 (ungewichtet 0,6931 -> 2,0) */
    const ds = [[back(0), 50, 40], [back(80), 90, 40], [back(81), 95, 40]];
    const en = S.nights(ds.map(([d, e]) => eeg(d, e)));
    const k = S.calibrate(S.pairs(en, ds.map(([d, , g]) => entry(d, g)), 'fitbit', TODAY));
    expect(k.ok).toBe(true);
    expect(k.faktor).toBe(1.2);
    expect(S.wMedian(k.paare.map((p) => p.ln), null, 0.5)).toBeCloseTo(L(90, 40), 9);
  });

  test('MAD-Ausreißer bei 6 Paaren, harte Grenze ln 3 (genau 3 bleibt, darüber raus), Quartile mit gleichen Gewichten', () => {
    const BL = load(), S = BL.sleepEeg;
    /* (60,40) 0,3365 | (66,44) 0,3417 | (55,35) 0,3677 | (70,50) 0,2877 | (62,42) 0,3254 | (80,30) 0,8109; alle Alter 0
       Median 0,3391, MAD 0,02115, Grenze 3·1,4826·0,02115 = 0,0941 -> (80,30) raus. Rest gleich gewichtet: Median 0,3365 -> 1,40; q1 0,3254 -> 1,38; q3 0,3417 -> 1,41 */
    const vals = [[60, 40], [66, 44], [55, 35], [70, 50], [62, 42], [80, 30]];
    /* Alter 0 für alle: eigenes pairsResult (ein Paar je Aufwachtag) */
    const paare = vals.map(([e, g], i) => ({ datum: '2026-06-' + String(10 + i), eeg: e, geraet: g, alter_tage: 0, ln: L(e, g), w: 1 }));
    const k = S.calibrate({ paare, ausgeschlossen: {} });
    expect(k.ausreisser).toEqual(['2026-06-15']);
    expect(k.n).toBe(5); expect(k.nAlle).toBe(6);
    expect(k.faktor).toBe(1.4); expect(k.lo).toBe(1.38); expect(k.hi).toBe(1.41);
    expect(k.unsicher).toBe(false);
    expect(k.ausgeschlossen.faktor).toBe(1);
    /* harte Grenze: EEG 20 / Gerät 0 -> genau ln 3 bleibt; EEG 21 / Gerät 0 -> raus */
    const hp = [[20, 0], [21, 0], [50, 40], [52, 41], [48, 39]].map(([e, g], i) => ({ datum: '2026-05-0' + (i + 1), eeg: e, geraet: g, alter_tage: 1, ln: L(e, g), w: 1 }));
    const k2 = S.calibrate({ paare: hp, ausgeschlossen: {} });
    expect(k2.ausreisser).toEqual(['2026-05-02']);
    expect(k2.n).toBe(4);
  });

  test('ok ab 3, unsicher unter 5 oder bei breiter Spanne (hi/lo > 1,6), zuwenig unter 3', () => {
    const BL = load(), S = BL.sleepEeg;
    const mk = (arr) => S.calibrate({ paare: arr.map(([e, g], i) => ({ datum: '2026-04-1' + i, eeg: e, geraet: g, alter_tage: 0, ln: L(e, g), w: 1 })), ausgeschlossen: {} });
    expect(mk([[50, 40], [52, 41]])).toMatchObject({ ok: false, grund: 'zuwenig', n: 2 });
    expect(mk([[50, 40], [52, 41], [48, 39]])).toMatchObject({ ok: true, unsicher: true, n: 3 });
    expect(mk([[50, 40], [52, 41], [48, 39], [51, 40], [49, 40]])).toMatchObject({ ok: true, unsicher: false, n: 5 });
    /* breit: ln von 0 bis ~0,9 -> q1/q3 weit auseinander */
    const wide = mk([[40, 40], [40, 40], [70, 40], [110, 40], [120, 40]]);
    expect(wide.ok).toBe(true);
    expect(wide.hi / wide.lo).toBeGreaterThan(1.6);
    expect(wide.unsicher).toBe(true);
  });

  test('Paarbildung: Aufwachtag, Überlappung genau 80 % ja / 75 % nein, Lücke 60 ja / 61 nein, Withings getrennt, keinWert', () => {
    const BL = load(), S = BL.sleepEeg;
    const d1 = back(1), d2 = back(2), d3 = back(3), d4 = back(4), d5 = back(5), d6 = back(6);
    const en = S.nights([eeg(d1, 60), eeg(d2, 60), eeg(d3, 60), eeg(d4, 60), eeg(d5, 60), eeg(d6, 60)]);
    const picks = [
      entry(d1, 40, { s: -60 + 96 }),            // 00:36–08:36: Überlappung 384/480 = 80 % -> Paar
      entry(d2, 40, { s: -60 + 120 }),           // 01:00–09:00: 360/480 = 75 % -> ueberlappung
      entry(d3, 40, { ohne: 60 }),               // 60 min ohne Daten -> Paar
      entry(d4, 40, { ohne: 61 }),               // 61 -> luecke
      entry(d5, 40, { w: { tief: 90, ohne: 0 } }),  // Fitbit-Paar und Withings-Paar
      { ...entry(d6, 40), alt: { fitbit: { ...gnight(d6, 40), tief: null }, withings: null } }   // kein Tiefschlafwert
    ];
    const f = S.pairs(en, picks, 'fitbit', TODAY), w = S.pairs(en, picks, 'withings', TODAY);
    expect(f.paare.map((p) => p.datum).sort()).toEqual([d1, d3, d5].sort());
    expect(f.ausgeschlossen).toMatchObject({ ueberlappung: 1, luecke: 1, keinWert: 1, alt: 0 });
    expect(w.paare.map((p) => p.datum)).toEqual([d5]);
    close(w.paare[0].ln, L(60, 90));
    /* EEG-Nacht unter einem anderen Aufwachtag paart nicht */
    const en2 = S.nights([eeg(back(7), 60)]);
    expect(S.pairs(en2, [entry(back(8), 40)], 'fitbit', TODAY).paare.length).toBe(0);
  });

  test('nights(): zu kurz (< 180 min Bett / < 120 min Schlaf) raus, längste je Aufwachtag, Meditation ignoriert', () => {
    const BL = load(), S = BL.sleepEeg, d = back(2);
    const short = eeg(d, 30, { len: 170, id: d + 'T0300', s: 180 });
    const long = eeg(d, 55, { len: 470, id: d + 'T2310', s: -50 });
    const longer = eeg(d, 65, { len: 490, id: d + 'T2250', s: -70 });
    const med = { id: d + 'T1800', datum: d, art: 'meditation', dauer_min: 20 };
    const n = S.nights([short, long, longer, med]);
    expect(Object.keys(n)).toEqual([d]);
    expect(n[d].tief).toBe(65); expect(n[d].id).toBe(d + 'T2250');
    const tiny = eeg(back(3), 10); tiny.schlaf.rem = 50; tiny.schlaf.leicht = 50; tiny.schlaf.schlaf_min = 110;
    expect(Object.keys(S.nights([tiny]))).toEqual([]);
  });

  test('apply: EEG-Vorrang, sonst (Gerät+10)·f−10 mit Untergrenze 0, Schalter aus, Originale unverändert, nur_eeg, keine Überlappung -> EEG verworfen', () => {
    const BL = load(), S = BL.sleepEeg;
    const days = [back(10), back(9), back(8), back(7), back(6)];
    const docs = [eeg(days[0], 70), eeg(days[1], 72), eeg(days[2], 68), eeg(back(1), 77), eeg(back(3), 81, { s: 300 })];   // back(3): Muse 05:00–13:00 überlappt die Gerätenacht kaum
    const en = S.nights(docs);
    const picks = [entry(days[0], 40), entry(days[1], 42), entry(days[2], 38), entry(days[3], 0), entry(back(3), 45), entry(back(2), 50)];
    const frozen = JSON.parse(JSON.stringify(picks)), docsFrozen = JSON.parse(JSON.stringify(docs));
    const kal = S.calibrateAll(en, picks, TODAY);
    expect(kal.fitbit.ok).toBe(true);
    expect(kal.fitbit.n).toBe(3);    // back(3) überlappt zu wenig
    const f = kal.fitbit.faktor;
    const out = S.apply(picks, en, kal, { ein: true });
    expect(JSON.parse(JSON.stringify(picks))).toEqual(frozen);
    expect(JSON.parse(JSON.stringify(docs))).toEqual(docsFrozen);
    const by = Object.fromEntries(out.map((e) => [e.datum, e]));
    expect(by[days[0]].nacht).toMatchObject({ tief: 70, tief_geraet: 40, tief_quelle: 'eeg' });
    expect(by[back(2)].nacht.tief_quelle).toBe('kal');
    expect(by[back(2)].nacht.tief).toBe(Math.max(0, Math.round((50 + 10) * f - 10)));
    expect(by[days[3]].nacht.tief).toBe(Math.max(0, Math.round(10 * f - 10)));
    expect(by[back(3)].nacht.tief_quelle).toBe('kal');                  // Muse-Nacht ohne Überlappung wird nicht vorgezogen
    expect(out.filter((e) => e.datum === back(3)).length).toBe(1);      // und nicht zusätzlich als nur_eeg
    expect(by[back(1)]).toMatchObject({ quelle: 'eeg', grund: 'nur_eeg' });
    expect(by[back(1)].nacht).toMatchObject({ tief: 77, tief_geraet: null, tief_quelle: 'eeg' });
    expect(out.map((e) => e.datum)).toEqual([...out.map((e) => e.datum)].sort());
    /* Faktor unter 1 und Gerät 0 -> Untergrenze 0 */
    expect(S.korrigiert(0, { ok: true, faktor: 0.5, lo: 0.4, hi: 0.6 })).toEqual({ wert: 0, lo: 0, hi: 0 });
    /* Schalter aus */
    const off = S.apply(picks, en, kal, { ein: false });
    expect(off.length).toBe(picks.length);
    off.forEach((e, i) => { expect(e.nacht.tief_quelle).toBe('geraet'); expect(e.nacht.tief).toBe(picks[i].nacht.tief); });
  });

  test('Wirkung auf M1–M5 und Kennzeichnung (params), M4 bleibt beim Gerät, M6 roh', () => {
    const BL = load(), S = BL.sleepEeg, D = BL.sleepDeep;
    const days = [back(6), back(5), back(4), back(3), back(2), back(1)];
    const en = S.nights([eeg(days[0], 70), eeg(days[1], 72), eeg(days[2], 68), eeg(days[3], 66), eeg(days[4], 74)]);
    const picks = days.map((d) => entry(d, 40, { w: { tief: 100 } }));
    picks[5].nacht.phasen = 'L30,D20,L60,R20,D20,L200';   // erste 3,5 h: 40 min Tief
    const kal = S.calibrateAll(en, picks, TODAY);
    const out = S.apply(picks, en, kal, { ein: true });
    const ctx = { nights: out, pz: { naechte: [] }, profil: {}, today: back(1) };
    const m1 = D.compute('m1', ctx), m2 = D.compute('m2', ctx), m4 = D.compute('m4', ctx), m6 = D.compute('m6', ctx);
    const f = kal.fitbit.faktor, exp1 = Math.round(50 * f - 10);
    expect(m1.wert).toBe(exp1);
    expect(m1.params).toMatchObject({ tief_quelle: 'kal', tief_geraet: 40, kal_n: 5 });
    expect(m2.wert).toBe(Math.round(exp1 / 440 * 1000) / 10);          // Nenner bleibt Geräte-Schlaf
    expect(m4.params.tief_geraet).toBe(40);
    expect(m4.wert).toBe(100);                                          // 40 von 40 Gerät, nicht 40 von ~exp1
    expect(m6.params).toMatchObject({ fitbit: 40, withings: 100, diff: -60 });   // M6 vergleicht Rohwerte
  });
});
