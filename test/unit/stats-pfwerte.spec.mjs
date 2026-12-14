/* Statistik: Experiment-Quelle pf_werte (RM-1211 R1): Zahlen-Schritte der Pflege als Messreihe, Auswertung ab 2 Werten je Zeitraum. Nur synthetische Zahlen. */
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

const plain = (x) => JSON.parse(JSON.stringify(x));
const START = '2026-10-15', HEUTE = '2026-11-08';
const lg = (datum, wert, extra = {}) => ({ datum, routine: 'hautcheck', routine_name: 'Testroutine', slot: null, schritte: { z1: true }, werte: { z1: wert }, uebersprungen: false, t: 1, quelle: 'app', ...extra });
const mk = (rows) => { const o = {}; rows.forEach((r, i) => { o[r.datum + '_' + (r.routine || 'x') + '_' + i] = r; }); return { pf_log: o, pf_routinen: { hautcheck: { id: 'hautcheck', name: 'Testroutine', schritte: [{ id: 'z1', text: 'Zählen', zahl: { label: 'Testpunkte', min: 0, max: 200, richtung: 'runter', ampel: [3, 10] } }, { id: 'a1', text: 'Haken' }] } } }; };
const exp = { titel: 'Test A', intervention: 'Testmittel A', start: START, zielgroessen: [{ quelle: 'pf_werte', key: 'hautcheck.z1', label: 'Testpunkte pro Woche', richtung: 'runter' }] };

test.describe('pf_werte als Messreihe', () => {
  test('series: ein Wert je Tag (zuletzt gespeichert), Übersprungenes, andere Routine/Schritt und Werte ohne Zahl zählen nicht; ungültiger Schlüssel liefert nichts', async () => {
    const { BL } = load(makeStore(mk([
      lg('2026-10-04', 9), lg('2026-10-11', 5, { slot: 'morgens', t: 1 }), lg('2026-10-11', 7, { slot: 'abends', t: 2 }),
      lg('2026-10-18', 3, { uebersprungen: true }), lg('2026-10-25', 4, { routine: 'andere' }), lg('2026-11-01', 0),
      { datum: '2026-11-02', routine: 'hautcheck', schritte: { a1: true }, uebersprungen: false, t: 1 }, lg('2026-11-03', 'x')
    ])));
    expect(plain(await BL.stats.series('pf_werte', 'hautcheck.z1', '2026-10-01', '2026-11-08'))).toEqual({ '2026-10-04': 9, '2026-10-11': 7, '2026-11-01': 0 });
    expect(plain(await BL.stats.series('pf_werte', 'hautcheck.a1', '2026-10-01', '2026-11-08'))).toEqual({});
    for (const k of ['', 'hautcheck', '.z1', 'hautcheck.', undefined]) expect(plain(await BL.stats.series('pf_werte', k, '2026-10-01', '2026-11-08')), String(k)).toEqual({});
  });

  test('evaluate mit je 2 Wochenwerten: Mittel und Differenz, ohne Effektstärke und Intervall; min_n 2', async () => {
    const { BL } = load(makeStore(mk([lg('2026-10-04', 12), lg('2026-10-11', 10), lg('2026-10-18', 6), lg('2026-10-25', 4), lg('2026-11-01', 2), lg('2026-11-08', 0)])));
    const doc = await BL.experiments.save(exp);
    const ev = await BL.experiments.evaluate(doc.id, { heute: HEUTE });
    const r = ev.ergebnisse[0];
    expect(r).toMatchObject({ quelle: 'pf_werte', key: 'hautcheck.z1', n_vor: 2, n_nach: 4, mittel_vor: 11, mittel_nach: 3, differenz: -8, hinweis: 'wenige_werte', min_n: 2, g: null, ki95: null });
    expect(r.hinweis_text).toBe('Wenige Werte: nur Mittelwerte, keine Aussage zur Sicherheit des Unterschieds.');
  });

  test('1 Wert vor dem Start: „zu_wenig“ mit Anzahl; kein Wert: „keine_daten“; Auswahl enthält den Zahlen-Schritt', async () => {
    const { BL } = load(makeStore(mk([lg('2026-10-11', 10), lg('2026-10-18', 6), lg('2026-10-25', 4)])));
    const doc = await BL.experiments.save(exp);
    const r = (await BL.experiments.evaluate(doc.id, { heute: HEUTE })).ergebnisse[0];
    expect(r).toMatchObject({ hinweis: 'zu_wenig', n_vor: 1, n_nach: 2, min_n: 2 });
    const r0 = (await BL.experiments.evaluate(doc.id, { heute: '2026-10-16' })).ergebnisse[0];
    expect(r0.hinweis).toBe('keine_daten');
    const l = load(makeStore(mk([])));
    const d2 = await l.BL.experiments.save(exp);
    expect((await l.BL.experiments.evaluate(d2.id, { heute: HEUTE })).ergebnisse[0].hinweis).toBe('keine_daten');
    const cat = plain(await BL.stats.catalog()).filter((c) => c.quelle === 'pf_werte');
    expect(cat).toEqual([{ quelle: 'pf_werte', key: 'hautcheck.z1', id: 'pf_werte:hautcheck.z1', label: 'Testroutine: Testpunkte', einheit: '', dec: 0 }]);
  });

  test('ab 7 Werten je Seite (täglich erfasst): Effektstärke und Intervall wie bei den anderen Quellen', async () => {
    const rows = []; for (let i = 1; i <= 8; i++) rows.push(lg(dayOf(START, -i), 10 + (i % 3))); for (let i = 0; i < 8; i++) rows.push(lg(dayOf(START, i), 4 + (i % 3)));
    const { BL } = load(makeStore(mk(rows)));
    const doc = await BL.experiments.save(exp);
    const r = (await BL.experiments.evaluate(doc.id, { heute: HEUTE })).ergebnisse[0];
    expect(r.n_vor).toBe(8); expect(r.n_nach).toBe(8); expect(r.hinweis).toBeNull();
    expect(r.g).not.toBeNull(); expect(r.ki95).not.toBeNull();
  });

  test('S-4: Label aus Routine und Schritt, wenn die Zielgröße keins hat (oder nur den Schlüssel); eigenes Label bleibt; ab 7 Werten kein hinweis_text', async () => {
    const { BL } = load(makeStore(mk([lg('2026-10-04', 12), lg('2026-10-11', 10), lg('2026-10-18', 6), lg('2026-10-25', 4)])));
    const e1 = await BL.experiments.evaluate({ ...exp, baseline_tage: 14, stoerfaktoren: [], zielgroessen: [{ quelle: 'pf_werte', key: 'hautcheck.z1' }] }, { heute: HEUTE });
    expect(e1.ergebnisse[0].label).toBe('Testroutine: Testpunkte');
    const e2 = await BL.experiments.evaluate({ ...exp, baseline_tage: 14, stoerfaktoren: [], zielgroessen: [{ quelle: 'pf_werte', key: 'hautcheck.z1', label: 'hautcheck.z1' }] }, { heute: HEUTE });
    expect(e2.ergebnisse[0].label).toBe('Testroutine: Testpunkte');
    const e3 = await BL.experiments.evaluate({ ...exp, baseline_tage: 14, stoerfaktoren: [] }, { heute: HEUTE });
    expect(e3.ergebnisse[0].label).toBe('Testpunkte pro Woche');
    const rows = []; for (let i = 1; i <= 8; i++) rows.push(lg(dayOf(START, -i), 10 + (i % 3))); for (let i = 0; i < 8; i++) rows.push(lg(dayOf(START, i), 4 + (i % 3)));
    const l = load(makeStore(mk(rows)));
    const r = (await l.BL.experiments.evaluate({ ...exp, baseline_tage: 14, stoerfaktoren: [] }, { heute: HEUTE })).ergebnisse[0];
    expect(r.hinweis).toBeNull(); expect(r.hinweis_text).toBeUndefined();
  });

  test('andere Quellen bleiben bei 7: effect ohne minN, 6 Werte sind zu wenig', () => {
    const { BL } = load(makeStore());
    expect(BL.stats.effect([1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 7]).zu_wenig).toBe(true);
    expect(BL.stats.effect([1, 2], [3, 4], { minN: 2 }).zu_wenig).toBe(false);
    expect(BL.stats.effect([1, 2], [3, 4], { minN: 1 }).zu_wenig).toBe(true);
  });
});
