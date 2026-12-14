/* Haut & Pflege: Zahlen-Schritt (RM-1211 R1): Normalisierung, Ampel, Plus/Minus, Log mit Werten, Verlauf (src/core/82-care.js). Läuft ohne Browser, Uhr fest auf 2026-11-07 12:00; nur synthetische Eingaben. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { mergeI18n } from '../../build/i18n-merge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));
const I18N = mergeI18n(ROOT);

/* Sommerzeit-Tage nur mit fester Zeitzone prüfbar */
const TZ_VOR = process.env.TZ;
test.beforeAll(() => { process.env.TZ = 'Europe/Berlin'; });
test.afterAll(() => { if (TZ_VOR === undefined) delete process.env.TZ; else process.env.TZ = TZ_VOR; });

let FIXED = Date.parse('2026-11-07T12:00:00');
class FixedDate extends Date {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}

function makeStore(init) {
  const db = JSON.parse(JSON.stringify(init || {}));
  const subs = {};
  const snap = (c, id) => ({ id, exists: !!(db[c] && db[c][id] !== undefined), data: () => JSON.parse(JSON.stringify(db[c][id])) });
  const all = (c) => ({ docs: Object.keys(db[c] || {}).map((id) => snap(c, id)) });
  const ping = (c) => (subs[c] || []).slice().forEach((fn) => fn(all(c)));
  const parts = (p) => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
  return {
    db, subs,
    collection: (c) => ({ get: async () => all(c), onSnapshot: (fn) => { (subs[c] = subs[c] || []).push(fn); fn(all(c)); return () => { subs[c] = subs[c].filter((x) => x !== fn); }; } }),
    doc: (p) => {
      const [c, id] = parts(p);
      return {
        get: async () => snap(c, id),
        set: async (v) => { (db[c] = db[c] || {})[id] = JSON.parse(JSON.stringify(v)); ping(c); },
        delete: async () => { if (db[c]) delete db[c][id]; ping(c); }
      };
    }
  };
}

function load(opts = {}) {
  const store = opts.store || makeStore(opts.db);
  const events = [], L = {};
  const BL = {
    emit: (...a) => { events.push(a); (L[a[0]] || []).forEach((fn) => fn(...a.slice(1))); }, on: (ev, fn) => { (L[ev] = L[ev] || []).push(fn); return () => {}; }, store: async () => store, data: {},
    t: (key, params) => { const m = I18N.maps.de; let s = m[key]; if (s === undefined) return key; if (params) Object.keys(params).forEach((k) => { s = s.split('{' + k + '}').join(String(params[k])); }); return s; },
    ui: { esc: (s) => String(s) }, i18n: { date: (s, st) => (st === 'dm' ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' : s) }
  };
  const ctx = vm.createContext({ BL, console, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set, Error, RegExp, setTimeout, clearTimeout });
  for (const f of ['08-util-day.js', '82-care.js']) vm.runInContext(read('src/core/' + f), ctx, { filename: f });
  return { BL, C: BL.care, D: BL.util.day, store, events, fire: (ev, ...a) => (L[ev] || []).forEach((fn) => fn(...a)) };
}

const st = (id, text = 'Schritt ' + id) => ({ id, produkt: null, text, produkt_name: '', hinweis: '' });

const noTraining = { training: () => false };
const Z = { label: 'Testpunkte', min: 0, max: 99, richtung: 'runter', ampel: [3, 10] };
const stZ = (id = 'z', zahl = Z) => ({ id, produkt: null, text: 'Zählen', produkt_name: '', hinweis: '', zahl });
const stT = (id) => ({ id, produkt: null, text: 'Schritt ' + id, produkt_name: '', hinweis: '' });
const base = (schritte, extra = {}) => Object.assign({ id: 'r1', name: 'Hautcheck', stellen: [], schritte, rhythmus: { art: 'taeglich', slots: [] }, seit: '2026-10-01', aktiv: true, reihenfolge: 1, erinnerung: null, erstellt: '2026-10-01T08:00:00.000Z', t: 1 }, extra);

test.describe('normZahl / normRoutine', () => {
  test('Standardwerte, Grenzen, Richtung, Ampel; ohne zahl bleibt der Schritt unverändert', () => {
    const { C } = load();
    expect(plain(C.normZahl({ label: ' Pickel ' }))).toEqual({ label: 'Pickel', min: 0, max: 999, richtung: 'runter' });
    expect(plain(C.normZahl({ label: 'A', min: '1', max: 5, richtung: 'hoch', ampel: [2, 4] }))).toEqual({ label: 'A', min: 1, max: 5, richtung: 'hoch', ampel: [2, 4] });
    expect(C.normZahl(null)).toBeNull();
    for (const bad of [{ label: '' }, { label: 'A', min: 5, max: 5 }, { label: 'A', min: 1.5 }, { label: 'A', richtung: 'quer' }, { label: 'A', ampel: [5, 2] }, { label: 'A', ampel: [1] }, { label: 'A', max: 'x' }, 'text'])
      expect(() => C.normZahl(bad), JSON.stringify(bad)).toThrow();
    const r = C.normRoutine({ name: 'X', schritte: [{ text: 'a' }, { text: 'b', zahl: { label: 'Z', ampel: [1, 2] } }], rhythmus: { art: 'taeglich', slots: [] } });
    expect(r.schritte[0].zahl).toBeUndefined();
    expect(plain(r.schritte[1].zahl)).toMatchObject({ label: 'Z', ampel: [1, 2] });
  });
});

test.describe('Ampel und Plus/Minus', () => {
  test('Bänder an den Grenzen, beide Richtungen, ohne Ampel/Wert null', () => {
    const { C } = load();
    const v = (z, xs) => xs.map((x) => C.ampelOf(z, x));
    expect(v(Z, [0, 3, 4, 10, 11, 99])).toEqual(['gruen', 'gruen', 'gelb', 'gelb', 'rot', 'rot']);
    expect(v({ ...Z, richtung: 'hoch' }, [0, 3, 4, 10, 11])).toEqual(['rot', 'rot', 'gelb', 'gelb', 'gruen']);
    expect(C.ampelOf({ label: 'A', min: 0, max: 9, richtung: 'runter' }, 5)).toBeNull();
    expect(C.ampelOf(Z, null)).toBeNull();
  });
  test('zahlNext: leer + Plus = 1, leer + Minus = 0, Klammerung an min/max', () => {
    const { C } = load();
    expect(C.zahlNext(Z, null, 1)).toBe(1);
    expect(C.zahlNext(Z, null, -1)).toBe(0);
    expect(C.zahlNext(Z, 0, -1)).toBe(0);
    expect(C.zahlNext(Z, 99, 1)).toBe(99);
    expect(C.zahlNext(Z, 5, 1)).toBe(6);
    expect(C.zahlNext(Z, 5, -1)).toBe(4);
  });
});

test.describe('log mit Werten', () => {
  async function setup(schritte) {
    const t = load();
    t.store.db.pf_routinen = { r1: base(schritte) };
    return t;
  }
  test('Wert setzen erledigt den Schritt, 0 ist ein Wert, null löscht; Abhak-Schritte bleiben unberührt', async () => {
    const { C, store } = await setup([stT('a'), stZ('z')]);
    await C.log({ routine: 'r1', schritte: ['a'] });
    let d = store.db.pf_log['2026-11-07_r1'];
    expect(plain(d.schritte)).toEqual({ a: true, z: false });
    expect(d.werte).toBeUndefined();
    await C.log({ routine: 'r1', schritte: ['z'], werte: { z: 0 } });
    d = store.db.pf_log['2026-11-07_r1'];
    expect(plain(d.schritte)).toEqual({ a: true, z: true });
    expect(plain(d.werte)).toEqual({ z: 0 });
    await C.log({ routine: 'r1', schritte: ['z'], werte: { z: 7 } });
    expect(plain(store.db.pf_log['2026-11-07_r1'].werte)).toEqual({ z: 7 });
    await C.log({ routine: 'r1', schritte: ['a'], erledigt: false });
    d = store.db.pf_log['2026-11-07_r1'];
    expect(plain(d.schritte)).toEqual({ a: false, z: true });
    expect(plain(d.werte)).toEqual({ z: 7 });
    await C.log({ routine: 'r1', schritte: ['z'], werte: { z: null } });
    d = store.db.pf_log['2026-11-07_r1'];
    expect(plain(d.schritte)).toEqual({ a: false, z: false });
    expect(d.werte).toBeUndefined();
  });
  test('„alles erledigt“ (ohne schritte) setzt keinen Zahlen-Schritt; Ablehnungen: Bereich, Bruch, falscher Schritt, fehlender Wert', async () => {
    const { C, store } = await setup([stT('a'), stZ('z')]);
    await C.log({ routine: 'r1' });
    expect(plain(store.db.pf_log['2026-11-07_r1'].schritte)).toEqual({ a: true, z: false });
    await expect(C.log({ routine: 'r1', werte: { z: 100 } })).rejects.toBeTruthy();
    await expect(C.log({ routine: 'r1', werte: { z: 1.5 } })).rejects.toBeTruthy();
    await expect(C.log({ routine: 'r1', werte: { z: '3' } })).rejects.toBeTruthy();
    await expect(C.log({ routine: 'r1', werte: { a: 1 } })).rejects.toBeTruthy();
    await expect(C.log({ routine: 'r1', schritte: ['z'] })).rejects.toBeTruthy();
    expect(store.db.pf_log['2026-11-07_r1'].werte).toBeUndefined();
  });
  test('Routine ohne Zahlen-Schritt: Dokument unverändert (kein werte-Feld); skip/reset wie bisher', async () => {
    const { C, store } = await setup([stT('a'), stT('b')]);
    await C.log({ routine: 'r1' });
    expect(Object.keys(store.db.pf_log['2026-11-07_r1']).sort()).toEqual(['datum', 'quelle', 'routine', 'routine_name', 'schritte', 'slot', 't', 'uebersprungen']);
    await C.skip({ routine: 'r1' });
    expect(store.db.pf_log['2026-11-07_r1'].uebersprungen).toBe(true);
    await C.reset({ routine: 'r1' });
    expect(store.db.pf_log['2026-11-07_r1']).toBeUndefined();
  });
  test('Tagesstand zählt den Zahlen-Schritt erst mit Wert als erledigt', async () => {
    const { C, store } = await setup([stT('a'), stZ('z')]);
    await C.log({ routine: 'r1', schritte: ['z'], werte: { z: 2 } });
    const logs = Object.values(store.db.pf_log);
    const e = C.dayStatus([store.db.pf_routinen.r1].map((r) => ({ ...r })), logs, '2026-11-07', noTraining).filter((x) => x.routine.id === 'r1')[0];
    expect(e.erledigt).toBe(1);
    expect(e.gesamt).toBe(2);
  });
});

test.describe('Auslassen behält den Stand (S-3)', () => {
  test('mit Zahl: auslassen behält Haken und Wert, zählt aber nicht mit; log ohne Änderung stellt sie wieder her', async () => {
    const t = load(); t.store.db.pf_routinen = { r1: base([stT('a'), stZ('z')]) };
    const { C, store } = t;
    await C.log({ routine: 'r1', schritte: ['a'] });
    await C.log({ routine: 'r1', schritte: ['z'], werte: { z: 5 } });
    await C.skip({ routine: 'r1' });
    let d = store.db.pf_log['2026-11-07_r1'];
    expect(d.uebersprungen).toBe(true);
    expect(plain(d.schritte)).toEqual({ a: true, z: true }); expect(plain(d.werte)).toEqual({ z: 5 });
    const e = C.dayStatus([store.db.pf_routinen.r1], Object.values(store.db.pf_log), '2026-11-07', noTraining)[0];
    expect(e.erledigt).toBe(0); expect(e.uebersprungen).toBe(true);
    expect(Object.keys(C.zahlTage('r1', 'z', Object.values(store.db.pf_log)))).toEqual([]);   /* ausgelassen: Wert zählt nicht in den Verlauf */
    await C.log({ routine: 'r1', schritte: [] });
    d = store.db.pf_log['2026-11-07_r1'];
    expect(d.uebersprungen).toBe(false);
    expect(plain(d.schritte)).toEqual({ a: true, z: true }); expect(plain(d.werte)).toEqual({ z: 5 });
  });
  test('ohne Zahl: gleiches Verhalten; ohne vorigen Eintrag bleibt schritte leer und kein werte-Feld', async () => {
    const t = load(); t.store.db.pf_routinen = { r1: base([stT('a'), stT('b')]) };
    const { C, store } = t;
    await C.skip({ routine: 'r1' });
    expect(plain(store.db.pf_log['2026-11-07_r1'].schritte)).toEqual({}); expect(store.db.pf_log['2026-11-07_r1'].werte).toBeUndefined();
    await C.reset({ routine: 'r1' });
    await C.log({ routine: 'r1', schritte: ['a'] });
    await C.skip({ routine: 'r1' });
    await C.log({ routine: 'r1', schritte: [] });
    expect(plain(store.db.pf_log['2026-11-07_r1'].schritte)).toEqual({ a: true, b: false });
    expect(store.db.pf_log['2026-11-07_r1'].uebersprungen).toBe(false);
  });
});

test.describe('Verlauf', () => {
  test('Wert je Tag (letzter Eintrag gewinnt), übersprungen und Fremdes ignoriert, Mittel der letzten 4, Altdaten ohne werte', () => {
    const { C } = load();
    const r = base([stT('a'), stZ('z')]);
    const logs = [
      { datum: '2026-11-01', routine: 'r1', slot: 'morgens', schritte: { z: true }, werte: { z: 8 }, t: 1 },
      { datum: '2026-11-01', routine: 'r1', slot: 'abends', schritte: { z: true }, werte: { z: 6 }, t: 2 },
      { datum: '2026-11-02', routine: 'r1', slot: null, schritte: { z: true }, werte: { z: 4 }, t: 1 },
      { datum: '2026-11-03', routine: 'r1', slot: null, schritte: {}, uebersprungen: true, werte: { z: 99 }, t: 1 },
      { datum: '2026-11-04', routine: 'r1', slot: null, schritte: { a: true }, t: 1 },
      { datum: '2026-11-05', routine: 'andere', slot: null, schritte: { z: true }, werte: { z: 50 }, t: 1 },
      { datum: '2026-11-06', routine: 'r1', slot: null, schritte: { z: true }, werte: { z: 0 }, t: 1 },
      { datum: '2026-11-07', routine: 'r1', slot: null, schritte: { z: true }, werte: { z: 12 }, t: 1 }
    ];
    const v = C.zahlVerlauf(r, 'z', logs);
    expect(v.punkte.map((p) => [p.datum, p.wert, p.stufe])).toEqual([['2026-11-01', 6, 'gelb'], ['2026-11-02', 4, 'gelb'], ['2026-11-06', 0, 'gruen'], ['2026-11-07', 12, 'rot']]);
    expect(v.letzte[0].datum).toBe('2026-11-07');
    expect(v.n).toBe(4);
    expect(v.mittel4).toBe(5.5);
    const leer = C.zahlVerlauf(r, 'z', []);
    expect(leer).toMatchObject({ n: 0, mittel4: null });
    expect(C.zahlVerlauf(r, 'z', logs, { max: 2 }).punkte.length).toBe(2);
  });
});
