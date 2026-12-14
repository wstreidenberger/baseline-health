/* Statistik und Experimente (src/core/88-stats.js, C5). Läuft ohne Browser: die Datei wird in einem vm-Kontext mit einem kleinen BL-Stub geladen,
   die Datenbank ist ein Speicher im Arbeitsspeicher. Referenzwerte (Hedges g, t-Verteilung, Spearman) wurden mit scipy gegengerechnet. Nur synthetische Zahlen. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/* kleiner Speicher mit collection(c).where(f, op, x).get() und doc(path).get/set/delete */
function makeStore(init) {
  const db = JSON.parse(JSON.stringify(init || {}));
  const snap = (c, id) => ({ id, exists: db[c] && db[c][id] !== undefined, data: () => JSON.parse(JSON.stringify(db[c][id])) });
  const q = (c, f) => ({
    get: async () => ({ docs: Object.keys(db[c] || {}).filter((id) => f(db[c][id])).map((id) => snap(c, id)) }),
    where: (field, op, val) => q(c, (d) => f(d) && (op === '>=' ? String(d[field] || '') >= val : op === '==' ? d[field] === val : true))
  });
  return {
    db,
    collection: (c) => q(c, () => true),
    doc: (p) => { const [c, id] = p.split('/'); return { get: async () => snap(c, id), set: async (v) => { (db[c] = db[c] || {})[id] = JSON.parse(JSON.stringify(v)); }, delete: async () => { if (db[c]) delete db[c][id]; } }; }
  };
}

function load(store) {
  const events = [];
  const BL = {
    emit: (...a) => events.push(a), store: async () => store, guard: { id: (() => { let n = 0; return () => 'id' + (++n); })() },
    healthMap: { pickSleep: () => ({}) }, t: undefined
  };
  const ctx = vm.createContext({ BL, window: {}, console, Math, Date, JSON, Object, Array, isFinite, String, Number, Promise, Set });
  vm.runInContext(read('src/core/84-tl-saetze.js'), ctx, { filename: '84-tl-saetze.js' });
  vm.runInContext(read('src/core/88-stats.js'), ctx, { filename: '88-stats.js' });
  return { BL, events };
}
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const dayOf = (start, n) => { const d = new Date(start + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ruhepuls = (datum, v) => ({ id: 'Ruhepuls__' + datum, typ: 'Ruhepuls', datum, felder: { Ruheherzfrequenz: { n: 1, sum: v, min: v, max: v, avg: v } } });

test.describe('BL.stats: Effekt, Verteilung, Rangkorrelation', () => {
  test('Hedges g und Differenz entsprechen dem Referenzwert; das Intervall enthält die Differenz und ist mit festem Startwert wiederholbar', () => {
    const { BL } = load(makeStore());
    const a = range(1, 7), b = range(3, 9);
    const e = BL.stats.effect(a, b);
    expect(e.diff).toBeCloseTo(2, 10);
    expect(e.g).toBeCloseTo(0.8667252, 5);
    expect(e.n_a).toBe(7); expect(e.n_b).toBe(7);
    expect(e.zu_wenig).toBe(false);
    expect(e.ki95[0]).toBeLessThan(e.diff); expect(e.ki95[1]).toBeGreaterThan(e.diff);
    const e2 = BL.stats.effect(a, b);
    expect(e2.ki95).toEqual(e.ki95);
    const e3 = BL.stats.effect(a, b, { seed: 7 });
    expect(e3.ki95).not.toEqual(e.ki95);
  });

  test('weniger als 7 Werte in einem Zeitraum: zu_wenig; ohne Werte kein Ergebnis; Nicht-Zahlen werden ignoriert', () => {
    const { BL } = load(makeStore());
    expect(BL.stats.effect([1, 2, 3, 4, 5, 6], range(1, 20)).zu_wenig).toBe(true);
    expect(BL.stats.effect(range(1, 20), [1, 2, 3]).zu_wenig).toBe(true);
    const leer = BL.stats.effect([], [1, 2, 3]);
    expect(leer.diff).toBeNull(); expect(leer.g).toBeNull(); expect(leer.ki95).toBeNull();
    const mix = BL.stats.effect([1, null, 'x', 2, NaN, 3], [4, 5, undefined, 6]);
    expect(mix.n_a).toBe(3); expect(mix.n_b).toBe(3);
    expect(mix.diff).toBeCloseTo(3, 10);
    /* gleiche Werte: keine Streuung, kein g, aber eine Differenz */
    const flach = BL.stats.effect([5, 5, 5, 5, 5, 5, 5], [6, 6, 6, 6, 6, 6, 6]);
    expect(flach.diff).toBe(1); expect(flach.g).toBeNull();
  });

  test('t-Verteilung: zweiseitige p-Werte stimmen mit scipy überein', () => {
    const { BL } = load(makeStore());
    expect(BL.stats.pT(0, 5)).toBeCloseTo(1, 10);
    expect(BL.stats.pT(2.2281, 10)).toBeCloseTo(0.0500033, 6);
    expect(BL.stats.pT(1.96, 1000)).toBeCloseTo(0.0502732, 6);
    expect(BL.stats.pT(-2.2281, 10)).toBeCloseTo(BL.stats.pT(2.2281, 10), 12);
  });

  test('Spearman: gleichsinnige Reihe 1, gegenläufige -1, Bindungen mit mittleren Rängen, Referenzwert samt p-Näherung; unter 10 Paaren zu_wenig ohne p', () => {
    const { BL } = load(makeStore());
    const x = range(1, 12);
    const up = BL.stats.spearman(x, x.map((v) => v * v + 3));
    expect(up.rho).toBeCloseTo(1, 12); expect(up.p_naeherung).toBe(0); expect(up.zu_wenig).toBe(false);
    expect(BL.stats.spearman(x, x.map((v) => -v)).rho).toBeCloseTo(-1, 12);
    const ref = BL.stats.spearman(range(1, 10), [2, 1, 4, 3, 6, 5, 8, 7, 10, 9]);
    expect(ref.rho).toBeCloseTo(0.9393939, 6);
    expect(ref.p_naeherung).toBeCloseTo(5.484e-5, 8);
    const kurz = BL.stats.spearman([1, 2, 3, 4, 5], [5, 4, 3, 2, 1]);
    expect(kurz.zu_wenig).toBe(true); expect(kurz.p_naeherung).toBeNull(); expect(kurz.rho).toBeCloseTo(-1, 12);
    /* Bindungen */
    const ties = BL.stats.spearman([1, 1, 2, 2, 3, 3, 4, 4, 5, 5], [1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
    expect(ties.rho).toBeGreaterThan(0.9); expect(ties.rho).toBeLessThanOrEqual(1);
    /* konstante Reihe: keine Korrelation */
    expect(BL.stats.spearman(range(1, 12), Array(12).fill(3)).rho).toBeNull();
  });

  test('lagged: Y wird um die Verzögerung nach hinten verschoben, nur Tage mit beiden Werten; Bonferroni und Hinweis zum Mehrfachtest', () => {
    const { BL } = load(makeStore());
    const sx = { '2026-10-01': 1, '2026-10-02': 2, '2026-10-03': 3 };
    const sy = { '2026-10-02': 10, '2026-10-03': 20, '2026-10-04': 30 };
    expect(JSON.parse(JSON.stringify(BL.stats.lagged(sx, sy, 1)))).toEqual({ x: [1, 2, 3], y: [10, 20, 30], tage: ['2026-10-01', '2026-10-02', '2026-10-03'] });
    expect(JSON.parse(JSON.stringify(BL.stats.lagged(sx, sy, 0)))).toEqual({ x: [2, 3], y: [10, 20], tage: ['2026-10-02', '2026-10-03'] });
    expect(BL.stats.bonferroni(5)).toBeCloseTo(0.01, 12);
    expect(BL.stats.bonferroni(0)).toBe(0.05);
    const t = BL.stats.mehrfachtest(4);
    expect(t).toContain('4'); expect(t).toContain('0,2'); expect(t).toContain('0,013');
  });
});

test.describe('BL.experiments: Fenster, Auswertung, Störfaktoren', () => {
  const START = '2026-10-15';
  /* Baseline 14 Tage vor dem Start um 60, danach 21 Tage um 57 (mit kleiner fester Streuung) */
  function seed(opts = {}) {
    const rows = {};
    for (let i = -14; i < 21; i++) {
      const d = dayOf(START, i), noise = [0, 1, -1, 2, -2, 1, -1][((i % 7) + 7) % 7];
      rows['Ruhepuls__' + d] = ruhepuls(d, (i < 0 ? 60 : 57) + noise);
    }
    if (opts.dropBaseline) for (let i = -14; i < -4; i++) delete rows['Ruhepuls__' + dayOf(START, i)];
    return { hc_tage: rows };
  }
  const base = { titel: 'Magnesium abends', intervention: 'Magnesium vor dem Schlafen', start: START, zielgroessen: [{ quelle: 'hc_tage', key: 'Ruhepuls', richtung: 'runter' }] };
  const HEUTE = dayOf(START, 20);

  test('normalize: Pflichtangaben, Grenzen der Baseline, Ziele werden auf bekannte Quellen begrenzt', () => {
    const { BL } = load(makeStore());
    const E = BL.experiments;
    expect(() => E.normalize({ ...base, titel: '  ' })).toThrow(/Titel/);
    expect(() => E.normalize({ ...base, start: '' })).toThrow(/Start/);
    expect(() => E.normalize({ ...base, ende: '2026-10-01' })).toThrow(/Ende|Enddatum/);
    expect(() => E.normalize({ ...base, zielgroessen: [{ quelle: 'unbekannt', key: 'x' }] })).toThrow(/Zielgröße/);
    expect(E.normalize(base).baseline_tage).toBe(14);
    expect(E.normalize({ ...base, baseline_tage: 2 }).baseline_tage).toBe(14);
    expect(E.normalize({ ...base, baseline_tage: 30 }).baseline_tage).toBe(30);
    expect(E.normalize({ ...base, zielgroessen: [{ quelle: 'hc_tage', key: 'HRV', richtung: 'quer' }] }).zielgroessen[0].richtung).toBe('egal');
  });

  test('windows und status: Baseline = Tage vor dem Start, Intervention bis heute bzw. Ende', () => {
    const { BL } = load(makeStore());
    const E = BL.experiments;
    const d = { start: START, baseline_tage: 14, ende: null };
    expect(JSON.parse(JSON.stringify(E.windows(d, HEUTE)))).toEqual({ baseline: [dayOf(START, -14), dayOf(START, -1)], intervention: [START, HEUTE] });
    expect(E.windows({ ...d, ende: dayOf(START, 9) }, HEUTE).intervention).toEqual([START, dayOf(START, 9)]);
    expect(E.status(d, HEUTE)).toBe('laeuft');
    expect(E.status(d, dayOf(START, -3))).toBe('geplant');
    expect(E.status({ ...d, status: 'beendet' }, HEUTE)).toBe('beendet');
  });

  test('evaluate: Mittelwerte, Differenz, Intervall und n stimmen; Störfaktor-Tage (mit je einem Tag davor und danach) verringern n', async () => {
    const store = makeStore(seed());
    const { BL, events } = load(store);
    const E = BL.experiments;
    const doc = await E.save(base);
    expect(doc.status).toBe('laeuft'); expect(doc.quelle).toBe('app'); expect(doc.stoerfaktoren).toEqual([]);
    expect(events.some((e) => e[0] === 'experiment')).toBe(true);
    const ev = await E.evaluate(doc.id, { heute: HEUTE });
    const r = ev.ergebnisse[0];
    expect(r.n_vor).toBe(14); expect(r.n_nach).toBe(21);
    expect(r.mittel_vor).toBeGreaterThan(59); expect(r.mittel_vor).toBeLessThan(61);
    expect(r.mittel_nach).toBeGreaterThan(56); expect(r.mittel_nach).toBeLessThan(58);
    expect(r.differenz).toBeLessThan(-2); expect(r.differenz).toBeGreaterThan(-4);
    expect(r.ki95[0]).toBeLessThan(r.differenz); expect(r.ki95[1]).toBeGreaterThan(r.differenz);
    expect(r.ki95[1]).toBeLessThan(0);
    expect(r.hinweis).toBeNull();
    expect(r.label).toBeTruthy(); expect(r.einheit).toBe('bpm');
    expect(ev.stoer_tage).toBe(0);
    /* Störfaktor mitten in der Intervention: drei Tage fallen weg */
    await E.addStoerfaktor(doc.id, { datum: dayOf(START, 10), art: 'reise', notiz: 'Wochenende weg' });
    const ev2 = await E.evaluate(doc.id, { heute: HEUTE });
    expect(ev2.ergebnisse[0].n_nach).toBe(18);
    expect(ev2.ergebnisse[0].n_vor).toBe(14);
    expect(ev2.stoer_tage).toBe(3);
    /* am Rand der Baseline: nur der Tag vor dem Start gehört zur Baseline, der Tag nach dem Start zur Intervention */
    await E.addStoerfaktor(doc.id, { datum: START, art: 'alkohol' });
    const ev3 = await E.evaluate(doc.id, { heute: HEUTE });
    expect(ev3.ergebnisse[0].n_vor).toBe(13); expect(ev3.ergebnisse[0].n_nach).toBe(16);
    /* entfernen */
    await E.removeStoerfaktor(doc.id, 1);
    expect((await E.get(doc.id)).stoerfaktoren).toHaveLength(1);
    const fehler = await E.addStoerfaktor(doc.id, { datum: '' }).then(() => null, (e) => e.message);
    expect(fehler).toMatch(/Datum/);
    /* Bearbeiten (Speichern ohne stoerfaktoren) behält die Störfaktoren und den Status */
    const ed = await E.save({ id: doc.id, ...base, titel: 'Magnesium am Abend' });
    expect(ed.titel).toBe('Magnesium am Abend'); expect(ed.stoerfaktoren).toHaveLength(1); expect(ed.status).toBe('laeuft');
  });

  test('zu wenig Daten (weniger als 7 Werte in einem Zeitraum): Hinweis zu_wenig; fehlende Reihe: keine_daten; Reihen auf Wunsch', async () => {
    const store = makeStore(seed({ dropBaseline: true }));
    const { BL } = load(store);
    const E = BL.experiments;
    const doc = await E.save({ ...base, zielgroessen: [{ quelle: 'hc_tage', key: 'Ruhepuls' }, { quelle: 'hc_tage', key: 'HRV' }] });
    const ev = await E.evaluate(doc.id, { heute: HEUTE, reihen: true });
    expect(ev.ergebnisse[0].n_vor).toBe(4);
    expect(ev.ergebnisse[0].hinweis).toBe('zu_wenig');
    expect(ev.ergebnisse[1].hinweis).toBe('keine_daten');
    expect(ev.ergebnisse[0].reihe.length).toBe(4 + 21);
    expect(ev.ergebnisse[0].reihe[0]).toHaveLength(3);
    const ohne = await E.evaluate(doc.id, { heute: HEUTE });
    expect(ohne.ergebnisse[0].reihe).toBeUndefined();
  });

  test('finish setzt Ende und Status, speichert die Auswertung ohne Tageswerte; die Zusammenhangs-Auswertung liefert Punkte und rho', async () => {
    const store = makeStore(seed());
    const { BL } = load(store);
    const E = BL.experiments;
    const doc = await E.save(base);
    const fin = await E.finish(doc.id, { heute: HEUTE });
    expect(fin.status).toBe('beendet'); expect(fin.ende).toBe(HEUTE);
    expect(fin.auswertung.ergebnisse[0].reihe).toBeUndefined();
    expect(fin.auswertung.n_baseline).toBe(14); expect(fin.auswertung.n_intervention).toBe(21);
    expect((await E.list())[0].id).toBe(doc.id);
    const bearb = await E.save({ id: doc.id, ...base, ende: HEUTE });
    expect(bearb.status).toBe('beendet'); expect(bearb.auswertung.n_baseline).toBe(14);
    await E.remove(doc.id);
    expect(await E.get(doc.id)).toBeNull();
    /* Zusammenhang: Ruhepuls gegen sich selbst um einen Tag verschoben */
    const z = await BL.stats.zusammenhang({ x: { quelle: 'hc_tage', key: 'Ruhepuls' }, y: { quelle: 'hc_tage', key: 'Ruhepuls' }, lag: 0, tage: 30, heute: HEUTE });
    expect(z.n).toBe(30); expect(z.rho).toBeCloseTo(1, 10); expect(z.punkte).toHaveLength(30);
    const z1 = await BL.stats.zusammenhang({ x: { quelle: 'hc_tage', key: 'Ruhepuls' }, y: { quelle: 'hc_tage', key: 'Ruhepuls' }, lag: 1, tage: 30, heute: HEUTE });
    expect(z1.lag).toBe(1); expect(z1.n).toBeGreaterThanOrEqual(28);
  });
});

test.describe('BL.stats: Ernährungstage mit auswerten:false (Paket P4)', () => {
  test('S-A Loader ernaehrung_log: ausgeschlossener Tag liefert keinen Punkt', async () => {
    const day = (datum, extra = {}) => Object.assign({ datum, referenz: 'standard', mahlzeiten: [{ name: 'M', items: [{ ref: 'skyr', f: 2 }] }] }, extra);
    const store = makeStore({
      lebensmittel: { skyr: { name: 'Skyr', kcal: 60, protein_g: 10 } },
      ernaehrung_log: { '2026-11-01': day('2026-11-01'), '2026-11-02': day('2026-11-02', { auswerten: false }), '2026-11-03': day('2026-11-03', { auswerten: true }) }
    });
    const { BL } = load(store);
    expect(await BL.stats.series('ernaehrung_log', 'kcal', '2026-11-01', '2026-11-03')).toEqual({ '2026-11-01': 120, '2026-11-03': 120 });
    expect(await BL.stats.series('ernaehrung_log', 'protein', '2026-11-01', '2026-11-03')).toEqual({ '2026-11-01': 20, '2026-11-03': 20 });
  });
});

test.describe('BL.stats: Trainingssätze wie im Trainingsmodul (Zählregel)', () => {
  test('S-B Loader sessions: Körpergewicht-Sätze laut Katalog und Vorgabe-Liste zählen ohne kg und ohne bw; normaler Satz ohne kg und nicht abgehakter Satz nicht', async () => {
    const sess = (datum) => ({ date: datum, finished: true, ex: [
      { name: 'Klimmzüge', sets: [{ reps: 8, done: true }, { reps: 7, done: true }, { reps: 6, done: false }] },     /* Katalog: bw -> 2 */
      { name: 'Rückenstrecker', sets: [{ reps: 12, done: true }] },                                                 /* Vorgabe-Liste -> 1 */
      { name: 'Bankdrücken', sets: [{ reps: 10, done: true }, { reps: 8, kg: 60, done: true }, { reps: 6, bw: true, done: true }] }   /* ohne kg zählt nicht; kg und bw:true zählen -> 2 */
    ] });
    const store = makeStore({ config: { plan: { catalog: { 'Klimmzüge': { kind: 'bw' }, 'Bankdrücken': { kind: 'kg' } } } }, sessions: { a: sess('2026-11-02') } });
    const { BL } = load(store);
    expect(await BL.stats.series('sessions', 'saetze', '2026-11-01', '2026-11-03')).toEqual({ '2026-11-02': 5 });
  });
  test('S-C ohne Plan-Dokument: Vorgabe-Liste und Sätze mit kg oder bw:true zählen weiter', async () => {
    const store = makeStore({ sessions: { a: { date: '2026-11-02', finished: true, ex: [{ name: 'Rückenstrecker', sets: [{ reps: 12 }] }, { name: 'Klimmzüge', sets: [{ reps: 8 }, { reps: 8, bw: true }] }] } } });
    const { BL } = load(store);
    expect(await BL.stats.series('sessions', 'saetze', '2026-11-01', '2026-11-03')).toEqual({ '2026-11-02': 2 });
  });
});
