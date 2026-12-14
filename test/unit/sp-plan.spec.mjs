/* Supplement-Plan mit Versionen (core/77-sp-plan.js, Auftrag 21.11.2026): Schnappschuss, Vergleich, Nachbau aus sp_log, ensure() schreibt Versionen.
   Läuft ohne Browser im vm-Kontext, Uhr fest auf Samstag 2026-11-21 12:00. Nur synthetische Eingaben (Testmittel A bis E). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const FIXED = Date.parse('2026-11-21T12:00:00');
class FixedDate extends Date {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}

function makeStore(init) {
  const db = JSON.parse(JSON.stringify(init || {}));
  const snap = (c, id) => ({ id, exists: !!(db[c] && db[c][id] !== undefined), data: () => JSON.parse(JSON.stringify(db[c][id])) });
  const q = (c) => ({ get: async () => ({ docs: Object.keys(db[c] || {}).map((id) => snap(c, id)) }), where: () => q(c), onSnapshot: () => () => {} });
  const parts = (p) => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
  return {
    db,
    collection: (c) => q(c),
    doc: (p) => { const [c, id] = parts(p); return {
      get: async () => snap(c, id),
      set: async (v) => { (db[c] = db[c] || {})[id] = JSON.parse(JSON.stringify(v)); },
      delete: async () => { if (db[c]) delete db[c][id]; } }; }
  };
}
function load(init) {
  const store = makeStore(init);
  const BL = { emit: () => {}, on: () => () => {}, store: async () => store, data: {}, t: (k) => k,
    ui: { esc: (s) => String(s), ext: { add() {}, on() {} }, icon: () => '', toast() {} }, nav: { register() {} },
    i18n: { whenReady() {}, date: (s) => s, num: (x) => String(x), locale: () => 'de-DE', weekStart: () => 1, isoDayName: () => '', list: (a) => a.join(', ') } };
  const ctx = vm.createContext({ BL, console, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set, Error, RegExp, setTimeout, clearTimeout, Intl, window: {} });
  for (const f of ['08-util-day.js', '77-ext-log.js', '77-sp-plan.js']) vm.runInContext(read('src/core/' + f), ctx, { filename: f });
  return { BL, S: BL.spPlan, P: BL.spPlan.pure, store };
}
const A = { name: 'Testmittel A', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Kapsel' };
const B = { name: 'Testmittel B', status: 'aktiv', einnahmezeit: ['Morgens'], wochentage: [1, 4], dosierung: '10 mg' };   /* Mo + Do */
const C = { name: 'Testmittel C', status: 'aktiv', einnahmezeit: ['Sleep'], dosierung: '3 g' };
const D = { name: 'Testmittel D', status: 'aktiv', einnahmezeit: ['Training abends'] };
const E = { name: 'Testmittel E', status: 'aktiv', einnahmezeit: ['Morgens'] };
const items = (o) => Object.keys(o).map((id) => Object.assign({ id }, o[id]));
const map = (ids) => Object.fromEntries(ids.map((i) => [i, true]));
const lg = (datum, zeit, ids) => ({ datum, zeit, items: map(ids), t: 1, quelle: 'auto' });
const names = (p) => Object.fromEntries(Object.keys(p).map((z) => [z, p[z].map((e) => e.id)]));

test.describe('Supplement-Plan', () => {
  test('Schnappschuss: nur aktive Einträge mit Einnahmezeit, je Zeit', () => {
    const { P } = load();
    const p = P.snapshot(items({ a: A, c: C, x: { name: 'X', status: 'pausiert', einnahmezeit: ['Morgens'] }, y: { name: 'Y', status: 'aktiv' } }));
    expect(names(p)).toEqual({ Morgens: ['a'], Sleep: ['c'] });
    expect(p.Morgens[0].dosierung).toBe('1 Kapsel');
  });

  test('Vergleich: plus, minus, geändert; Dosis zählt nur, wo die alte Version sie kennt', () => {
    const { P } = load();
    const v1 = P.snapshot(items({ a: A, c: C }));
    const v2 = P.snapshot(items({ a: { ...A, dosierung: '2 Kapseln' }, e: E }));
    expect(P.diff(v1, v2)).toEqual({ plus: ['Testmittel E'], minus: ['Testmittel C'], geaendert: ['Testmittel A'] });
    const ohneDosis = JSON.parse(JSON.stringify(v1)); ohneDosis.Morgens[0].dosierung = null; ohneDosis.Sleep[0].dosierung = null;
    expect(P.same(ohneDosis, v1)).toBe(true);
    const zeitAnders = P.snapshot(items({ a: { ...A, einnahmezeit: ['Sleep'] }, c: C }));
    expect(P.diff(v1, zeitAnders).geaendert).toEqual(['Testmittel A']);
  });

  test('Nachbau: Wochentage und Trainingspakete erzeugen keine Version, echte Änderungen schon', () => {
    const { P } = load();
    const it = items({ a: A, b: B, c: C, d: D, e: E });
    const logs = [
      /* Di 10.11. bis So 15.11.: A morgens, B Mo/Do, C abends; Training abends erst am 12.11. */
      lg('2026-11-10', 'Morgens', ['a']), lg('2026-11-10', 'Sleep', ['c']),
      lg('2026-11-11', 'Morgens', ['a']), lg('2026-11-11', 'Sleep', ['c']),
      lg('2026-11-12', 'Morgens', ['a', 'b']), lg('2026-11-12', 'Sleep', ['c']), lg('2026-11-12', 'Training abends', ['d']),
      lg('2026-11-13', 'Morgens', ['a']), lg('2026-11-13', 'Sleep', ['c']),
      /* Sa 14.11.: E kommt dazu */
      lg('2026-11-14', 'Morgens', ['a', 'e']), lg('2026-11-14', 'Sleep', ['c']),
      lg('2026-11-16', 'Morgens', ['a', 'b', 'e']), lg('2026-11-16', 'Sleep', ['c']),
      /* Di 17.11.: C fällt weg */
      lg('2026-11-17', 'Morgens', ['a', 'e'])
    ];
    const vs = P.nachbau(it, logs);
    expect(vs.map((v) => v.ab)).toEqual(['2026-11-10', '2026-11-14']);
    expect(names(vs[0].pakete)).toEqual({ Morgens: ['a', 'b'], Sleep: ['c'], 'Training abends': ['d'] });
    expect(vs[1].aenderung.plus).toEqual(['Testmittel E']);
    expect(vs[0].pakete.Morgens[0].dosierung).toBeNull();
    /* fehlendes Sleep-Dokument am 17.11. ist keine Änderung (Paket noch nicht eingetragen) */
    expect(names(vs[1].pakete).Sleep).toEqual(['c']);
    expect(P.versionAt(vs, '2026-11-13').ab).toBe('2026-11-10');
    expect(P.versionAt(vs, '2026-11-20').ab).toBe('2026-11-14');
    expect(P.versionAt(vs, '2026-11-01')).toBeNull();
  });

  test('ensure: baut einmal nach, schreibt bei Änderung eine neue Version, fasst denselben Tag zusammen', async () => {
    const it = { a: A, c: C };
    const { S, store } = load({ sp_items: it, sp_log: {
      '2026-11-18_morgens': lg('2026-11-18', 'Morgens', ['a']), '2026-11-18_sleep': lg('2026-11-18', 'Sleep', ['c']),
      '2026-11-20_morgens': lg('2026-11-20', 'Morgens', ['a']) } });
    let r = await S.ensure();
    expect(r).toMatchObject({ nachbau: 1, neu: false, version: 1 });
    expect(Object.keys(store.db.sp_plan)).toEqual(['v0001']);
    expect(store.db.sp_plan.v0001).toMatchObject({ version: 1, ab: '2026-11-18', quelle: 'nachbau' });
    /* zweiter Lauf ohne Änderung: nichts Neues */
    r = await S.ensure();
    expect(r).toMatchObject({ nachbau: 0, neu: false });
    /* E kommt dazu: v2 ab heute */
    store.db.sp_items.e = E;
    r = await S.ensure();
    expect(r).toMatchObject({ neu: true, version: 2 });
    expect(store.db.sp_plan.v0002).toMatchObject({ ab: '2026-11-21', quelle: 'auto', aenderung: { plus: ['Testmittel E'], minus: [], geaendert: [] } });
    /* am selben Tag noch eine Änderung: v2 wird fortgeschrieben */
    store.db.sp_items.c = { ...C, status: 'pausiert' };
    r = await S.ensure();
    expect(r.version).toBe(2);
    expect(store.db.sp_plan.v0002.aenderung).toEqual({ plus: ['Testmittel E'], minus: ['Testmittel C'], geaendert: [] });
    /* am selben Tag alles zurückgenommen: v2 fällt weg */
    delete store.db.sp_items.e; store.db.sp_items.c = C;
    await S.ensure();
    expect(Object.keys(store.db.sp_plan)).toEqual(['v0001']);
    /* sp_log bleibt unverändert */
    expect(Object.keys(store.db.sp_log).length).toBe(3);
  });

  test('ensure ohne Altdaten: erste Version ab heute', async () => {
    const { S, store } = load({ sp_items: { a: A } });
    const r = await S.ensure();
    expect(r).toMatchObject({ nachbau: 0, neu: true, version: 1 });
    expect(store.db.sp_plan.v0001.ab).toBe('2026-11-21');
  });
});
