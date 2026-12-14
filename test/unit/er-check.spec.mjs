/* Ernährung: Nachfrage und „Tag nicht auswerten“ (src/core/79-er-check.js, Paket P4, docs/PLAN-1.6-ANTWORTEN.md 7.7).
   Läuft ohne Browser: 41-tools-write.js und 79-er-check.js in einem vm-Kontext mit BL-Stub, Uhr fest auf 2026-11-08 12:00. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));
const FIXED = Date.parse('2026-11-08T12:00:00');
class FixedDate extends Date {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}
function load() {
  const BL = { emit() {}, on() { return () => {}; }, t: (k) => k, store: async () => null, ui: { esc: String, ext: { add() {} } } };
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  const ctx = vm.createContext({
    BL, console, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set, Error, RegExp, setTimeout, clearTimeout,
    clone: (o) => JSON.parse(JSON.stringify(o)), isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x), pad2,
    isoDaysAgo: (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); },
    rows: (snap) => (snap && snap.docs ? snap.docs : []).map((d) => Object.assign({ id: d.id }, d.data())),
    need: async () => null, cap: (o) => o, window: {}
  });
  for (const f of ['41-tools-write.js', '79-er-check.js']) vm.runInContext(read('src/core/' + f), ctx, { filename: f });
  return { BL, C: BL.erCheck, P: BL.erCheck.pure };
}
const FOODS = [{ id: 'skyr', name: 'Skyr', kcal: 60, protein_g: 10 }, { id: 'brot', name: 'Brot', kcal: 250, protein_g: 8 }];
const REF = { id: 'standard', titel: 'Standard', mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] },
  { slot: 'abend', name: 'Abendessen', items: [{ ref: 'brot', f: 2 }] }] };   // 870 kcal
const TODAY = '2026-11-08';
const day = (datum, kcal, extra = {}) => Object.assign({ datum, referenz: 'standard', quelle: 'app', mahlzeiten: [], extra: [], summe: kcal === null ? undefined : { kcal } }, extra);
const bew = (P, o) => plain(P.bewerten(Object.assign({ logs: [], refs: { standard: REF }, foods: FOODS, tomb: [], today: TODAY, cfgVorlage: 'standard' }, o)));

test.describe('BL.erCheck (rein)', () => {
  test('C1 zaehlt und filter', () => {
    const { C } = load();
    expect(C.zaehlt({ auswerten: false })).toBe(false);
    for (const d of [{}, { auswerten: true }, { auswerten: null }, null]) expect(C.zaehlt(d)).toBe(true);
    expect(plain(C.filter([{ id: 1 }, { id: 2, auswerten: false }, { id: 3, auswerten: true }]).map((x) => x.id))).toEqual([1, 3]);
  });
  test('C2 refKcal', () => {
    const { P } = load();
    expect(P.refKcal(REF, FOODS)).toBe(870);
    expect(P.refKcal({ mahlzeiten: [] }, FOODS)).toBe(null);
    expect(P.refKcal(null, FOODS)).toBe(null);
  });
  test('C3 Fenster heute-7 bis heute-1, nie heute, aufsteigend', () => {
    const { P } = load();
    const r = bew(P, { logs: [day('2026-10-01', 870)], jeErfasst: true });
    expect(r.map((x) => x.datum)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
    expect(r.every((x) => x.art === 'leer')).toBe(true);
  });
  test('C4 leer: Tombstone, kein Tag je erfasst, Vorlage ohne Mahlzeiten', () => {
    const { P } = load();
    const logs = [day('2026-11-01', 870)];
    expect(bew(P, { logs, tomb: ['2026-11-02', '2026-11-03T'] }).map((x) => x.datum)).toEqual(['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
    expect(bew(P, { logs: [] })).toEqual([]);
    expect(bew(P, { logs: [], jeErfasst: true }).length).toBe(7);
    expect(bew(P, { logs, refs: { standard: { id: 'standard', mahlzeiten: [] } } })).toEqual([]);
    expect(bew(P, { logs, refs: {} })).toEqual([]);
  });
  test('C5 wenig: unter 70 %, genau 70 % nicht, summe fehlt wird nachgerechnet', () => {
    const { P } = load();
    const r = bew(P, { logs: [day('2026-11-03', 500), day('2026-11-04', 609), day('2026-11-05', 608)], jeErfasst: true });
    const w = r.filter((x) => x.art === 'wenig');
    expect(w.map((x) => x.datum)).toEqual(['2026-11-03', '2026-11-05']);
    expect(w[0]).toMatchObject({ kcal: 500, soll: 870, vorlage: 'Standard' });
    expect(w[0].anteil).toBeCloseTo(0.5747, 3);
    const n = bew(P, { logs: [day('2026-11-03', null, { mahlzeiten: [{ items: [{ ref: 'skyr', f: 2 }] }], extra: [{ ref: 'brot', f: 1 }] }), day('2026-11-04', null, { mahlzeiten: [{ items: [{ ref: 'skyr', f: 1 }] }] })], jeErfasst: true });
    expect(n.filter((x) => x.art === 'wenig').map((x) => [x.datum, x.kcal])).toEqual([['2026-11-03', 370], ['2026-11-04', 60]]);
  });
  test('C6 Ausnahmen: auto, geprueft, auswerten:false', () => {
    const { P } = load();
    const logs = [day('2026-11-03', 100, { quelle: 'auto' }), day('2026-11-04', 100, { geprueft: '2026-11-05T10:00:00Z' }), day('2026-11-05', 100, { auswerten: false }), day('2026-11-06', 100)];
    expect(bew(P, { logs, jeErfasst: true }).filter((x) => x.art === 'wenig').map((x) => x.datum)).toEqual(['2026-11-06']);
  });
  test('C7 Referenz: unbekannte Vorlage fällt auf standard, ohne Vorlage keine Frage', () => {
    const { P } = load();
    const logs = [day('2026-11-03', 100, { referenz: 'x' })];
    expect(bew(P, { logs }).filter((x) => x.art === 'wenig').length).toBe(1);
    expect(bew(P, { logs, refs: {} })).toEqual([]);
  });
  test('C8 basis offen wird markiert', () => {
    const { P } = load();
    const r = bew(P, { logs: [day('2026-11-03', 120, { basis: 'offen' })] });
    expect(r.find((x) => x.datum === '2026-11-03')).toMatchObject({ art: 'wenig', basis: true });
  });
  test('C9 Drift: alle Dateien mit ernaehrung_log sind bekannt (neue Leser müssen zaehlt() bewusst einbauen)', () => {
    const out = [];
    const walk = (d) => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const p = d + '/' + e.name; if (e.isDirectory()) walk(p); else if (/\.(js|mjs|html)$/.test(e.name) && fs.readFileSync(path.join(ROOT, p), 'utf8').includes('ernaehrung_log')) out.push(p); } };
    walk('src');
    /* D3 T (S-1): core/69-ernaehrung.js (Erfassen wie Standardtag: legt heute nur an, liest keinen Verlauf) und core/85-snapshot.js (nur „gibt es heute einen Eintrag?“ für Heute; auch ein ausgeschlossener Tag ist erfasst) sind bewusst ohne zaehlt(); core/72-protokolle.js (Stand des Ernährungsprotokolls: nur „gibt es heute einen Eintrag?“) ebenso */
    expect(out.sort()).toEqual(['src/artifact/core/12-store-artifact.js', 'src/core/40-tools.js', 'src/core/41-tools-write.js', 'src/core/69-ernaehrung.js', 'src/core/72-protokolle.js', 'src/core/78-autofill.js', 'src/core/79-er-check.js', 'src/core/85-snapshot.js', 'src/core/88-stats.js', 'src/modules/er/script.js', 'src/modules/ex/script.js', 'src/modules/im/script.js']);
  });
});
