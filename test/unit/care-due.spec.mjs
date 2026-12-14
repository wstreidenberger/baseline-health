/* Haut & Pflege: Fälligkeit, Tagesstand, Raster, Log, Normalisierung (src/core/82-care.js, docs/PLAN-1.8-PFLEGE.md 3, 6.1, 11).
   Läuft ohne Browser: 08-util-day.js und 82-care.js in einem vm-Kontext mit BL-Stub und Speicher im Arbeitsspeicher; die Uhr steht fest auf 2026-11-07 12:00 (Europe/Berlin).
   Nur synthetische Eingaben (test/fixtures/care-sample.json). */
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
const SAMPLE = JSON.parse(read('test/fixtures/care-sample.json'));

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
const R = (id, rhythmus, extra = {}) => Object.assign({ id, name: 'R ' + id, stellen: [], schritte: [st('a'), st('b')], rhythmus, seit: '2026-10-01', aktiv: true, reihenfolge: 1, erinnerung: null, erstellt: '2026-10-01T08:00:00.000Z', t: 1 }, extra);
const lg = (datum, routine, slot, schritte, extra = {}) => Object.assign({ datum, routine, routine_name: routine, slot, schritte, uebersprungen: false, t: 1, quelle: 'app' }, extra);
const noTraining = { training: () => false };

test.describe('BL.util.day', () => {
  test('ymd, addDays, dayDiff über beide Umstellungen, isoWeekday, isYmd, slugify, msToMidnight', () => {
    const { D } = load();
    expect(D.ymd()).toBe('2026-11-07');
    expect(D.ymd(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(D.addDays('2026-03-28', 3)).toBe('2026-03-31');
    expect(D.addDays('2026-10-24', 3)).toBe('2026-10-27');
    expect(D.addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(D.dayDiff('2026-03-28', '2026-03-31')).toBe(3);
    expect(D.dayDiff('2026-10-24', '2026-10-27')).toBe(3);
    expect(D.dayDiff('2026-11-07', '2026-11-01')).toBe(-6);
    expect(D.isoWeekday('2026-12-27')).toBe(7);
    expect(D.isoWeekday('2026-12-28')).toBe(1);
    expect(D.isoWeekday('2026-11-04')).toBe(3);
    expect(D.isYmd('2026-02-29')).toBe(false);
    expect(D.isYmd('2028-02-29')).toBe(true);
    expect(D.isYmd('2026-2-9')).toBe(false);
    expect(D.slugify('Gesichtscreme Süß & Öl')).toBe('gesichtscreme_suess_oel');
    expect(D.msToMidnight(new Date(2026, 10, 7, 23, 59, 50))).toBe(10000);
    expect(D.atMs('2026-11-07', '08:30')).toBe(new Date(2026, 10, 7, 8, 30).getTime());
  });
});

test.describe('Fälligkeit', () => {
  test('täglich: vor Start nicht, ab Start mit Slots; ohne seit gilt das Erstelldatum; inaktiv nie', () => {
    const { C } = load();
    const r = R('t', { art: 'taeglich', slots: ['abends', 'morgens'] }, { seit: '2026-11-01' });
    expect(C.isDue(r, '2026-10-31', noTraining)).toMatchObject({ due: false, grund: 'vor_start' });
    expect(plain(C.isDue(r, '2026-11-01', noTraining))).toMatchObject({ due: true, slots: ['morgens', 'abends'] });
    expect(C.isDue(r, '2026-11-07', noTraining).due).toBe(true);
    expect(plain(C.isDue(R('t2', { art: 'taeglich', slots: [] }), '2026-11-07', noTraining).slots)).toEqual([null]);
    const o = R('t3', { art: 'taeglich', slots: [] }, { seit: undefined, erstellt: '2026-11-03T09:00:00.000Z' });
    expect(C.isDue(o, '2026-11-02', noTraining).due).toBe(false);
    expect(C.isDue(o, '2026-11-03', noTraining).due).toBe(true);
    expect(C.isDue(R('t4', { art: 'taeglich', slots: [] }, { aktiv: false }), '2026-11-07', noTraining)).toMatchObject({ due: false, grund: 'inaktiv' });
  });

  test('Wochentage: Jahreswechsel (So 2026-12-27 = 7, Mo 2026-12-28 = 1), Start, Slots', () => {
    const { C } = load();
    const so = R('w', { art: 'wochentage', tage: [7], slots: ['abends'] });
    expect(plain(C.isDue(so, '2026-12-27', noTraining))).toMatchObject({ due: true, slots: ['abends'] });
    expect(C.isDue(so, '2026-12-28', noTraining)).toMatchObject({ due: false, grund: 'kein_wochentag' });
    const mo = R('w2', { art: 'wochentage', tage: [1, 5], slots: [] });
    expect(C.isDue(mo, '2026-12-28', noTraining).due).toBe(true);
    expect(C.isDue(mo, '2027-01-01', noTraining).due).toBe(true);   /* Freitag */
    expect(C.isDue(mo, '2027-01-02', noTraining).due).toBe(false);
    const spaet = R('w3', { art: 'wochentage', tage: [3], slots: [] }, { seit: '2026-11-05' });
    expect(C.isDue(spaet, '2026-11-04', noTraining).due).toBe(false);   /* Mittwoch vor Start */
    expect(C.isDue(spaet, '2026-11-11', noTraining).due).toBe(true);
  });

  test('Intervall ab Start: Takt über beide Umstellungen, Startdatum, Tag vor Start, Takt 365', () => {
    const { C } = load();
    const a = R('i', { art: 'intervall', alle_tage: 3, anker: 'start', slots: [] }, { seit: '2026-03-28' });
    const due = (r, ds) => ds.map((d) => C.isDue(r, d, noTraining).due);
    expect(due(a, ['2026-03-27', '2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31', '2026-04-03', '2026-04-04'])).toEqual([false, true, false, false, true, true, false]);
    const b = R('i2', { art: 'intervall', alle_tage: 3, anker: 'start', slots: [] }, { seit: '2026-10-24' });
    expect(due(b, ['2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27', '2026-10-30'])).toEqual([true, false, false, true, true]);
    const j = R('i3', { art: 'intervall', alle_tage: 365, anker: 'start', slots: [] }, { seit: '2025-11-07' });
    expect(due(j, ['2025-11-06', '2025-11-07', '2026-11-06', '2026-11-07', '2027-11-07'])).toEqual([false, true, false, true, true]);
    expect(C.isDue(a, '2026-03-31', noTraining).grund).toBe('takt');
  });

  test('Intervall ab letzter Erledigung: ohne Log, am Takt-Tag, verspätet, überfällig bleibt fällig, Log am selben Tag zählt nicht', () => {
    const { C } = load();
    const r = R('l', { art: 'intervall', alle_tage: 3, anker: 'letzte', slots: [] }, { seit: '2026-11-01' });
    const ctx = (logs) => Object.assign({ logs }, noTraining);
    expect(C.isDue(r, '2026-10-31', ctx([])).due).toBe(false);
    expect(C.isDue(r, '2026-11-01', ctx([]))).toMatchObject({ due: true, grund: 'erstmals' });
    expect(C.isDue(r, '2026-11-09', ctx([])).due).toBe(true);
    const l1 = [lg('2026-11-01', 'l', null, { a: true, b: false })];
    expect(C.isDue(r, '2026-11-03', ctx(l1)).due).toBe(false);
    expect(C.isDue(r, '2026-11-04', ctx(l1))).toMatchObject({ due: true, grund: 'takt' });
    /* verspätet erledigt am 05.: wieder fällig am 08., nicht am 07. */
    const l2 = [lg('2026-11-01', 'l', null, { a: true }), lg('2026-11-05', 'l', null, { a: true })];
    expect(C.isDue(r, '2026-11-07', ctx(l2)).due).toBe(false);
    expect(C.isDue(r, '2026-11-08', ctx(l2)).due).toBe(true);
    /* überfällig: bleibt jeden Tag fällig, bis erledigt */
    expect(C.isDue(r, '2026-11-05', ctx(l1))).toMatchObject({ due: true, grund: 'ueberfaellig' });
    expect(C.isDue(r, '2026-11-06', ctx(l1)).due).toBe(true);
    /* Log am Tag selbst ändert die Fälligkeit an diesem Tag nicht (Tagesstand zeigt ihn als erledigt) */
    const l3 = l1.concat([lg('2026-11-04', 'l', null, { a: true, b: true })]);
    expect(C.isDue(r, '2026-11-04', ctx(l3)).due).toBe(true);
    expect(C.isDue(r, '2026-11-05', ctx(l3)).due).toBe(false);
    /* ausgelassen und ohne erledigten Schritt zählt nicht als Erledigung */
    const l4 = [lg('2026-11-02', 'l', null, {}, { uebersprungen: true }), lg('2026-11-03', 'l', null, { a: false, b: false })];
    expect(C.isDue(r, '2026-11-05', ctx(l4)).due).toBe(true);
    /* Log einer anderen Routine zählt nicht */
    expect(C.isDue(r, '2026-11-02', ctx([lg('2026-11-01', 'x', null, { a: true })])).due).toBe(true);
  });

  test('Ereignis Training: Einheit beendet, Schnelleinheit, offene Einheit nur heute, sonst nicht', async () => {
    const { C, fire } = load({ db: { sessions: { s1: { date: '2026-11-03', finished: true }, s2: { date: '2026-11-04', finished: false, quick: true }, s3: { date: '2026-11-05', finished: false }, s4: { date: '2026-11-06', finished: true, fake: true } } } });
    const r = R('e', { art: 'ereignis', ereignis: 'training', slots: [] });
    let ctx = await C.trainingCtx();
    expect(ctx.heute).toBe('2026-11-07');
    expect([ctx.training('2026-11-03'), ctx.training('2026-11-04'), ctx.training('2026-11-05'), ctx.training('2026-11-06'), ctx.training('2026-11-07')]).toEqual([true, true, false, false, false]);
    expect(C.isDue(r, '2026-11-03', ctx)).toMatchObject({ due: true, grund: 'training' });
    expect(C.isDue(r, '2026-11-05', ctx)).toMatchObject({ due: false, grund: 'kein_training' });
    expect(C.isDue(r, '2026-11-07', ctx).due).toBe(false);
    fire('tl:session', { open: true });
    ctx = await C.trainingCtx();
    expect(ctx.training('2026-11-07')).toBe(true);
    expect(ctx.training('2026-11-06')).toBe(false);
    expect(C.isDue(r, '2026-11-07', ctx).due).toBe(true);
    fire('tl:session', { open: false });
    expect((await C.trainingCtx()).training('2026-11-07')).toBe(false);
    /* vor dem Start der Routine nicht fällig */
    const spaet = R('e2', { art: 'ereignis', ereignis: 'training', slots: [] }, { seit: '2026-11-04' });
    expect(C.isDue(spaet, '2026-11-03', ctx).due).toBe(false);
    expect(C.isDue(spaet, '2026-11-04', ctx).due).toBe(true);
    /* ohne ctx.training nie */
    expect(C.isDue(r, '2026-11-03', {}).due).toBe(false);
  });

  test('Bedarf: ohne Log nie fällig, mit Log fällig mit den geloggten Slots', () => {
    const { C } = load();
    const r = R('b', { art: 'ereignis', ereignis: 'bedarf', slots: [] });
    expect(C.isDue(r, '2026-11-05', { logs: [] })).toMatchObject({ due: false, grund: 'kein_log' });
    expect(C.isDue(r, '2026-11-05', {})).toMatchObject({ due: false });
    const logs = [lg('2026-11-05', 'b', null, { a: true }), lg('2026-11-06', 'b', 'abends', { a: true }), lg('2026-11-04', 'x', null, { a: true })];
    expect(plain(C.isDue(r, '2026-11-05', { logs }))).toMatchObject({ due: true, slots: [null], grund: 'bedarf' });
    expect(plain(C.isDue(r, '2026-11-06', { logs })).slots).toEqual(['abends']);
    expect(C.isDue(r, '2026-11-04', { logs }).due).toBe(false);
  });

  test('dueList: Reihenfolge morgens, ohne Slot, abends, dann Reihenfolge und Name; key', () => {
    const { C } = load();
    const rs = [
      R('x', { art: 'taeglich', slots: ['abends'] }, { reihenfolge: 1, name: 'Zähne' }),
      R('y', { art: 'taeglich', slots: [] }, { reihenfolge: 5, name: 'Mitte' }),
      R('z', { art: 'taeglich', slots: ['morgens', 'abends'] }, { reihenfolge: 3, name: 'Gesicht' }),
      R('v', { art: 'taeglich', slots: ['abends'] }, { reihenfolge: 1, name: 'Arme' })
    ];
    expect(C.dueList(rs, '2026-11-07', noTraining).map((e) => e.key)).toEqual(['z:morgens', 'y', 'v:abends', 'x:abends', 'z:abends']);
    expect(C.keyOf('z', 'abends')).toBe('z:abends');
    expect(plain(C.parseKey('z:abends'))).toEqual({ routine: 'z', slot: 'abends' });
    expect(plain(C.parseKey('gesicht_test_k1l2'))).toEqual({ routine: 'gesicht_test_k1l2', slot: null });
  });
});

test.describe('Tagesstand und Raster', () => {
  test('dayStatus: Reihenfolge, Zähler nur für aktuelle Schritte, ausgelassen, Log ohne Fälligkeit, Bedarf', () => {
    const { C } = load();
    const rs = [
      R('g', { art: 'taeglich', slots: ['morgens', 'abends'] }, { schritte: [st('a'), st('b'), st('c')], name: 'Gesicht' }),
      R('h', { art: 'wochentage', tage: [1], slots: [] }, { name: 'Haare' }),
      R('b', { art: 'ereignis', ereignis: 'bedarf', slots: [] }, { name: 'Rasur' })
    ];
    const logs = [
      lg('2026-11-07', 'g', 'morgens', { a: true, b: true, c: false, alt: true }),
      lg('2026-11-07', 'g', 'abends', {}, { uebersprungen: true }),
      lg('2026-11-07', 'h', null, { a: true }),   /* Samstag: nicht fällig, aber Log */
      lg('2026-11-07', 'b', null, { a: true, b: true }),
      lg('2026-11-07', 'weg', null, { a: true }),   /* Routine gelöscht: fehlt im Tagesstand */
      lg('2026-11-06', 'g', 'morgens', { a: true, b: true, c: true })
    ];
    const s = C.dayStatus(rs, logs, '2026-11-07', noTraining);
    expect(s.map((e) => e.key)).toEqual(['g:morgens', 'h', 'b', 'g:abends']);
    expect(plain(s.map((e) => [e.gesamt, e.erledigt, e.hatLog, e.uebersprungen, e.bedarf]))).toEqual([[3, 2, true, false, false], [2, 1, true, false, false], [2, 2, true, false, true], [3, 0, true, true, false]]);
    expect(s.map(C.chipState)).toEqual(['teil', 'teil', 'voll', 'skip']);
    /* ohne Logs: nur die fälligen Kombinationen, Bedarf fehlt */
    const o = C.dayStatus(rs, [], '2026-11-07', noTraining);
    expect(o.map((e) => e.key)).toEqual(['g:morgens', 'g:abends']);
    expect(o.map(C.chipState)).toEqual(['offen', 'offen']);
    expect(plain(o[0])).toMatchObject({ gesamt: 3, erledigt: 0, hatLog: false, uebersprungen: false, bedarf: false });
  });

  test('dayStatus nutzt die Logs für „ab letzter Erledigung“ ohne ctx.logs', () => {
    const { C } = load();
    const r = R('l', { art: 'intervall', alle_tage: 3, anker: 'letzte', slots: [] }, { seit: '2026-11-01' });
    expect(C.dayStatus([r], [lg('2026-11-05', 'l', null, { a: true })], '2026-11-07', noTraining).length).toBe(0);
    expect(C.dayStatus([r], [lg('2026-11-05', 'l', null, { a: true })], '2026-11-08', noTraining).length).toBe(1);
  });

  test('calcCells: voll, teil, nichts, offen, skip, leer; Tage alt -> neu; Kennzahlen', () => {
    const { C } = load();
    const g = R('g', { art: 'taeglich', slots: ['morgens', 'abends'] }, { seit: '2026-11-03' });
    const w = R('w', { art: 'wochentage', tage: [1, 3, 5], slots: [] }, { seit: '2026-11-01' });
    const b = R('b', { art: 'ereignis', ereignis: 'bedarf', slots: [] });
    const logs = [
      lg('2026-11-03', 'g', 'morgens', { a: true, b: true }), lg('2026-11-03', 'g', 'abends', { a: true, b: true }),
      lg('2026-11-04', 'g', 'morgens', { a: true, b: true }), lg('2026-11-04', 'g', 'abends', { a: true, b: false }),
      lg('2026-11-05', 'g', 'morgens', {}, { uebersprungen: true }), lg('2026-11-05', 'g', 'abends', {}, { uebersprungen: true }),
      lg('2026-11-06', 'g', 'morgens', { a: true, b: true }),
      lg('2026-11-04', 'w', null, { a: true, b: true }),
      lg('2026-11-05', 'b', null, { a: true })
    ];
    const m = C.calcCells([g, w, b], logs, 7, '2026-11-07', noTraining);
    expect(m.tage).toEqual(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
    const st_ = (i) => m.zeilen[i].cells.map((c) => c.state);
    expect(st_(0)).toEqual(['leer', 'leer', 'voll', 'teil', 'skip', 'teil', 'offen']);
    expect(st_(1)).toEqual(['leer', 'nichts', 'leer', 'voll', 'leer', 'nichts', 'leer']);   /* 01.11.2026 ist ein Sonntag: Mo 02. und Fr 06. verpasst, Mi 04. erledigt */
    expect(st_(2)).toEqual(['leer', 'leer', 'leer', 'leer', 'teil', 'leer', 'leer']);
    expect(plain(m.zeilen[0].cells[3])).toEqual({ datum: '2026-11-04', state: 'teil', n: 3, m: 4 });
    expect(plain(m.zeilen[0].cells[2])).toEqual({ datum: '2026-11-03', state: 'voll', n: 4, m: 4 });
    expect(m.zeilen[0].cells[4].m).toBe(0);
    expect(plain(C.rowStats(m.zeilen[0]))).toEqual({ n: 1, m: 3 });   /* voll 03., teil 04. und 06. zählen als fällig, skip und offen nicht */
    expect(plain(C.rowStats(m.zeilen[2]))).toEqual({ n: 1, m: null });
  });

  test('rowStats: „alle X Tage ab letzter Erledigung“ zählt einen überfälligen Zeitraum einmal (F-6); ab Start und andere Rhythmen zählen je Tag', () => {
    const { C } = load();
    /* alle 3 Tage ab letzter, erledigt 30.10. und 07.11., Fenster 30 Tage bis 08.11., Start 01.10. */
    const r = R('x', { art: 'intervall', alle_tage: 3, anker: 'letzte', slots: [] }, { seit: '2026-10-01', schritte: [st('a')] });
    const logs = [lg('2026-10-30', 'x', null, { a: true }), lg('2026-11-07', 'x', null, { a: true })];
    const m = C.calcCells([r], logs, 30, '2026-11-08', noTraining);
    const cells = m.zeilen[0].cells;
    /* Raster bleibt ehrlich: jeder überfällige Tag ist eine leere Pflicht-Zelle */
    expect(cells.filter((c) => c.state === 'nichts').length).toBeGreaterThan(3);
    /* Kennzahl: 2 erledigt; Strecke bis 30.10. (ab Fensterbeginn) zählt einmal, Strecke 02.11. bis 06.11. zählt einmal */
    expect(plain(C.rowStats(m.zeilen[0]))).toEqual({ n: 2, m: 4 });
    /* ab Startdatum: jeder verpasste Takt-Tag zählt einzeln */
    const s2 = R('y', { art: 'intervall', alle_tage: 3, anker: 'start', slots: [] }, { seit: '2026-11-01', schritte: [st('a')] });
    const m2 = C.calcCells([s2], [], 10, '2026-11-08', noTraining);
    expect(plain(C.rowStats(m2.zeilen[0]))).toEqual({ n: 0, m: 3 });   /* 01., 04. und 07.11. verpasst */
  });

  test('calcCells: Standardlänge 30 Tage, heute offen, Training als Ereignis', async () => {
    const { C } = load({ db: { sessions: { s1: { date: '2026-11-05', finished: true } } } });
    const t = R('t', { art: 'ereignis', ereignis: 'training', slots: [] }, { seit: '2026-10-01' });
    const ctx = await C.trainingCtx();
    const m = C.calcCells([t], [lg('2026-11-05', 't', null, { a: true, b: true })], 30, '2026-11-07', ctx);
    expect(m.tage.length).toBe(30);
    expect(m.tage[29]).toBe('2026-11-07');
    expect(m.zeilen[0].cells.filter((c) => c.state !== 'leer').map((c) => c.state)).toEqual(['voll']);
    const m2 = C.calcCells([t], [], 7, '2026-11-07', ctx);
    expect(m2.zeilen[0].cells.filter((c) => c.state !== 'leer').map((c) => c.state)).toEqual(['nichts']);
  });

  test('chipState', () => {
    const { C } = load();
    expect(C.chipState({ gesamt: 3, erledigt: 3, uebersprungen: false })).toBe('voll');
    expect(C.chipState({ gesamt: 3, erledigt: 1, uebersprungen: false })).toBe('teil');
    expect(C.chipState({ gesamt: 3, erledigt: 0, uebersprungen: false })).toBe('offen');
    expect(C.chipState({ gesamt: 3, erledigt: 3, uebersprungen: true })).toBe('skip');
  });
});

test.describe('Log', () => {
  const base = () => load({ db: { pf_routinen: { g: Object.assign({}, R('g', { art: 'taeglich', slots: ['morgens', 'abends'] }), { schritte: [st('a'), st('b'), st('c')], name: 'Gesicht' }) } } });

  test('logId', () => {
    const { C } = load();
    expect(C.logId('2026-11-07', 'g', 'abends')).toBe('2026-11-07_g_abends');
    expect(C.logId('2026-11-07', 'g', null)).toBe('2026-11-07_g');
  });

  test('log: alle Schritte, Merge einzelner Schritte, erledigt:false, Slots getrennt, Ereignis care', async () => {
    const { C, store, events } = base();
    let r = await C.log({ routine: 'g', slot: 'morgens' });
    expect(r.pfad).toBe('pf_log/2026-11-07_g_morgens');
    expect(plain(store.db.pf_log['2026-11-07_g_morgens'])).toMatchObject({ datum: '2026-11-07', routine: 'g', routine_name: 'Gesicht', slot: 'morgens', schritte: { a: true, b: true, c: true }, uebersprungen: false, quelle: 'app' });
    await C.log({ routine: 'g', slot: 'morgens', schritte: ['b'], erledigt: false });
    expect(plain(store.db.pf_log['2026-11-07_g_morgens'].schritte)).toEqual({ a: true, b: false, c: true });
    /* neues Dokument mit einem Schritt: fehlende Schritt-IDs werden false */
    await C.log({ routine: 'g', slot: 'abends', schritte: ['c'] });
    expect(plain(store.db.pf_log['2026-11-07_g_abends'].schritte)).toEqual({ a: false, b: false, c: true });
    expect(store.db.pf_log['2026-11-07_g_abends'].slot).toBe('abends');
    /* Datum in der Vergangenheit, ohne Slot */
    await C.log({ datum: '2026-11-01', routine: 'g', erledigt: false, quelle: 'import' });
    expect(plain(store.db.pf_log['2026-11-01_g'])).toMatchObject({ slot: null, quelle: 'import', schritte: { a: false, b: false, c: false } });
    expect(events.filter((e) => e[0] === 'care').length).toBe(4);
    expect(plain(events.filter((e) => e[0] === 'care')[0][1])).toEqual({ datum: '2026-11-07', routine: 'g', slot: 'morgens', id: '2026-11-07_g_morgens' });
  });

  test('skip setzt uebersprungen, ein folgendes log hebt es auf, reset löscht das Dokument', async () => {
    const { C, store } = base();
    await C.skip({ routine: 'g', slot: 'abends' });
    expect(plain(store.db.pf_log['2026-11-07_g_abends'])).toMatchObject({ uebersprungen: true, schritte: {} });
    await C.log({ routine: 'g', slot: 'abends', schritte: ['a'] });
    expect(plain(store.db.pf_log['2026-11-07_g_abends'])).toMatchObject({ uebersprungen: false, schritte: { a: true, b: false, c: false } });
    await C.reset({ datum: '2026-11-07', routine: 'g', slot: 'abends' });
    expect(store.db.pf_log['2026-11-07_g_abends']).toBeUndefined();
    await C.reset({ datum: '2026-11-07', routine: 'gibtsnicht' });   /* kein Fehler */
  });

  test('Fehler: Zukunft, zu alt, ungültiges Datum, unbekannte Routine, Slot, Schritt-ID', async () => {
    const { C } = base();
    const code = async (p) => { try { await p; return null; } catch (e) { return [e.code, e.feld]; } };
    expect(await code(C.log({ datum: '2026-11-08', routine: 'g' }))).toEqual(['invalid_argument', 'datum']);
    expect(await code(C.log({ datum: '2025-11-06', routine: 'g' }))).toEqual(['invalid_argument', 'datum']);
    expect(await C.log({ datum: '2025-11-07', routine: 'g' })).toBeTruthy();   /* genau 365 Tage */
    expect(await code(C.log({ datum: '2026-02-30', routine: 'g' }))).toEqual(['invalid_argument', 'datum']);
    expect(await code(C.log({ routine: 'unbekannt' }))).toEqual(['not_found', 'routine']);
    expect(await code(C.log({}))).toEqual(['invalid_argument', 'routine']);
    expect(await code(C.log({ routine: 'g', slot: 'mittags' }))).toEqual(['invalid_argument', 'slot']);
    expect(await code(C.log({ routine: 'g', schritte: ['zzz'] }))).toEqual(['invalid_argument', 'schritte']);
    expect(await code(C.skip({ datum: '2026-11-08', routine: 'g' }))).toEqual(['invalid_argument', 'datum']);
    expect(await code(C.reset({ datum: '2026-11-08', routine: 'g' }))).toEqual(['invalid_argument', 'datum']);
  });

  test('zwei schnelle log-Aufrufe überschreiben sich nicht (seriell)', async () => {
    const { C, store } = base();
    await Promise.all([C.log({ routine: 'g', slot: 'morgens', schritte: ['a'] }), C.log({ routine: 'g', slot: 'morgens', schritte: ['b'] }), C.log({ routine: 'g', slot: 'morgens', schritte: ['c'] })]);
    expect(plain(store.db.pf_log['2026-11-07_g_morgens'].schritte)).toEqual({ a: true, b: true, c: true });
  });
});

test.describe('Normalisierung', () => {
  const code = (fn) => { try { fn(); return null; } catch (e) { return [e.code, e.feld]; } };
  const okR = () => ({ name: 'Gesicht', schritte: [{ text: 'Reinigen' }], rhythmus: { art: 'taeglich', slots: ['morgens'] } });

  test('normProdukt: Pflichtfelder, Stellen, Typ, INCI (Kommas, Zeilen, 151 -> 150, 80 Zeichen), Quelle, kein sp_item', () => {
    const { C } = load();
    expect(code(() => C.normProdukt({ stellen: ['gesicht'] }))).toEqual(['invalid_argument', 'name']);
    expect(code(() => C.normProdukt({ name: '  ', stellen: ['gesicht'] }))).toEqual(['invalid_argument', 'name']);
    expect(code(() => C.normProdukt({ name: 'X' }))).toEqual(['invalid_argument', 'stellen']);
    expect(code(() => C.normProdukt({ name: 'X', stellen: [] }))).toEqual(['invalid_argument', 'stellen']);
    expect(code(() => C.normProdukt({ name: 'X', stellen: ['fuss'] }))).toEqual(['invalid_argument', 'stellen']);
    const p = C.normProdukt({ name: 'Testcreme', marke: 'M', typ: 'gibtsnicht', stellen: ['koerper', 'gesicht', 'gesicht'], inci: 'Aqua, Glycerin\nParfum;  Tocopherol ,,', sp_item: 'x', rx: 1, status: 'weg', quelle: 'foo' });
    expect(plain(p)).toMatchObject({ name: 'Testcreme', marke: 'M', typ: 'sonstiges', stellen: ['gesicht', 'koerper'], inci: ['Aqua', 'Glycerin', 'Parfum', 'Tocopherol'], inci_quelle: 'manuell', rx: false, status: 'aktiv', thumb: null, hat_bild: false, quelle: 'app' });
    expect('sp_item' in p).toBe(false);
    const viele = C.normProdukt({ name: 'X', stellen: ['haare'], inci: Array.from({ length: 151 }, (_, i) => 'Stoff' + i), inci_quelle: 'foto_ki' });
    expect(viele.inci.length).toBe(150);
    expect(viele.inci[149]).toBe('Stoff149');
    expect(viele.inci_quelle).toBe('foto_ki');
    expect(C.normProdukt({ name: 'X', stellen: ['haare'], inci: ['a'.repeat(90)] }).inci[0].length).toBe(80);
    expect(C.normProdukt({ name: 'X', stellen: ['haare'], inci: [], inci_quelle: 'foto_ki' }).inci_quelle).toBe('leer');
    expect(C.normProdukt({ name: 'X'.repeat(130), stellen: ['haare'] }).name.length).toBe(120);
    expect(C.normProdukt({ name: 'X', stellen: ['haare'], rx: true, status: 'archiviert', quelle: 'import' })).toMatchObject({ rx: true, status: 'archiviert', quelle: 'import' });
    /* Vorschaubild: nur Bild-Data-URL bis 12 KB */
    expect(C.normProdukt({ name: 'X', stellen: ['haare'], thumb: 'data:image/jpeg;base64,AAAA' }).thumb).toBe('data:image/jpeg;base64,AAAA');
    expect(C.normProdukt({ name: 'X', stellen: ['haare'], thumb: 'http://x' }).thumb).toBe(null);
    expect(code(() => C.normProdukt({ name: 'X', stellen: ['haare'], thumb: 'data:image/jpeg;base64,' + 'A'.repeat(13000) }))).toEqual(['too_large', 'thumb']);
  });

  test('normRoutine: Pflichtfelder, Schritte 1 bis 20, Schritt-IDs, Rhythmus je Art, Startdatum', () => {
    const { C } = load();
    const with_ = (o) => Object.assign(okR(), o);
    expect(code(() => C.normRoutine(with_({ name: '' })))).toEqual(['invalid_argument', 'name']);
    expect(code(() => C.normRoutine(with_({ schritte: [] })))).toEqual(['invalid_argument', 'schritte']);
    expect(code(() => C.normRoutine(with_({ schritte: Array.from({ length: 21 }, (_, i) => ({ text: 'S' + i })) })))).toEqual(['invalid_argument', 'schritte']);
    expect(C.normRoutine(with_({ schritte: Array.from({ length: 20 }, (_, i) => ({ text: 'S' + i })) })).schritte.length).toBe(20);
    expect(code(() => C.normRoutine(with_({ schritte: [{ produkt: null, text: '' }] })))).toEqual(['invalid_argument', 'schritte']);
    expect(code(() => C.normRoutine(with_({ stellen: ['fuss'] })))).toEqual(['invalid_argument', 'stellen']);
    expect(code(() => C.normRoutine(with_({ rhythmus: { art: 'taeglich', slots: ['mittags'] } })))).toEqual(['invalid_argument', 'rhythmus']);
    expect(code(() => C.normRoutine(with_({ rhythmus: { art: 'wochentage', tage: [] } })))).toEqual(['invalid_argument', 'rhythmus']);
    expect(code(() => C.normRoutine(with_({ rhythmus: { art: 'wochentage', tage: [0] } })))).toEqual(['invalid_argument', 'rhythmus']);
    expect(code(() => C.normRoutine(with_({ rhythmus: { art: 'wochentage' } })))).toEqual(['invalid_argument', 'rhythmus']);
    expect(code(() => C.normRoutine(with_({ rhythmus: { art: 'intervall', alle_tage: 1 } })))).toEqual(['invalid_argument', 'rhythmus']);
    expect(code(() => C.normRoutine(with_({ rhythmus: { art: 'intervall', alle_tage: 366 } })))).toEqual(['invalid_argument', 'rhythmus']);
    expect(code(() => C.normRoutine(with_({ rhythmus: { art: 'ereignis', ereignis: 'duschen' } })))).toEqual(['invalid_argument', 'rhythmus']);
    expect(code(() => C.normRoutine(with_({ rhythmus: { art: 'woechentlich' } })))).toEqual(['invalid_argument', 'rhythmus']);
    expect(code(() => C.normRoutine(with_({ rhythmus: null })))).toEqual(['invalid_argument', 'rhythmus']);
    expect(code(() => C.normRoutine(with_({ seit: '2026-11-08' })))).toEqual(['invalid_argument', 'seit']);
    expect(code(() => C.normRoutine(with_({ seit: '2026-13-01' })))).toEqual(['invalid_argument', 'seit']);
    const r = C.normRoutine(with_({ rhythmus: { art: 'wochentage', tage: [5, 1, 5.0, 3], slots: ['abends', 'morgens'] } }));
    expect(plain(r.rhythmus)).toEqual({ art: 'wochentage', tage: [1, 3, 5], slots: ['morgens', 'abends'] });
    expect(r.seit).toBe('2026-11-07');
    expect(r.aktiv).toBe(true);
    expect(plain(C.normRoutine(with_({ rhythmus: { art: 'intervall', alle_tage: 3 }, seit: '2026-11-01' })).rhythmus)).toEqual({ art: 'intervall', alle_tage: 3, anker: 'letzte', slots: [] });
    expect(plain(C.normRoutine(with_({ rhythmus: { art: 'intervall', alle_tage: 365, anker: 'start' } })).rhythmus)).toEqual({ art: 'intervall', alle_tage: 365, anker: 'start', slots: [] });
    expect(plain(C.normRoutine(with_({ rhythmus: { art: 'ereignis', ereignis: 'bedarf' } })).rhythmus)).toEqual({ art: 'ereignis', ereignis: 'bedarf', slots: [] });
    /* Schritt-IDs: vorhandene bleiben, fehlende und doppelte werden vergeben */
    const s = C.normRoutine(with_({ schritte: [{ id: 'abc1', text: 'A' }, { id: 'abc1', text: 'B' }, { text: 'C' }, { produkt: 'p1', produkt_name: 'Creme' }] })).schritte;
    expect(s[0].id).toBe('abc1');
    expect(new Set(s.map((x) => x.id)).size).toBe(4);
    expect(s[3]).toMatchObject({ produkt: 'p1', text: '', produkt_name: 'Creme' });
  });

  test('Beispieldaten sind gültig und stimmen mit der Normalisierung überein', () => {
    const { C } = load();
    for (const [id, p] of Object.entries(SAMPLE.collections.pf_produkte)) expect(plain(C.normProdukt(p)), id).toMatchObject({ name: p.name, stellen: p.stellen, typ: p.typ });
    for (const [id, r] of Object.entries(SAMPLE.collections.pf_routinen)) expect(plain(C.normRoutine(r)).schritte.map((x) => x.id), id).toEqual(r.schritte.map((x) => x.id));
  });
});

test.describe('Texte', () => {
  test('rhythmusText, Labels', () => {
    const { C } = load();
    const T = (rhythmus, extra) => C.rhythmusText(R('x', rhythmus, extra));
    expect(T({ art: 'taeglich', slots: ['morgens', 'abends'] })).toBe('täglich morgens und abends');
    expect(T({ art: 'taeglich', slots: ['abends'] })).toBe('täglich abends');
    expect(T({ art: 'taeglich', slots: [] })).toBe('täglich');
    expect(T({ art: 'wochentage', tage: [5, 1, 3], slots: ['abends'] })).toBe('Mo, Mi, Fr abends');
    expect(T({ art: 'wochentage', tage: [2], slots: [] })).toBe('Di');
    expect(T({ art: 'intervall', alle_tage: 3, anker: 'start', slots: [] }, { seit: '2026-11-01' })).toBe('alle 3 Tage ab 01.11.');
    expect(T({ art: 'intervall', alle_tage: 3, anker: 'letzte', slots: ['abends'] })).toBe('alle 3 Tage nach der letzten Erledigung abends');
    expect(T({ art: 'ereignis', ereignis: 'training', slots: [] })).toBe('nach dem Training');
    expect(T({ art: 'ereignis', ereignis: 'bedarf', slots: [] })).toBe('bei Bedarf');
    expect([C.stelleLabel('zaehne'), C.typLabel('spuelung'), C.slotLabel('morgens'), C.slotLabel(null)]).toEqual(['Zähne', 'Spülung', 'morgens', '']);
    expect(plain(C.STELLEN)).toEqual(['gesicht', 'koerper', 'haare', 'zaehne', 'sonstiges']);
    expect(plain(C.TYPEN).length).toBe(10);
    expect(plain(C.RHYTHMEN)).toEqual(['taeglich', 'wochentage', 'intervall', 'ereignis']);
    expect(plain(C.EREIGNISSE)).toEqual(['training', 'bedarf']);
  });
});

test.describe('Produkte, Routinen, Beobachter', () => {
  test('saveProdukt: Id, Foto, Foto entfernen, Größengrenze, Teil-Aktualisierung behält Erstelldatum', async () => {
    const { C, store } = load();
    const id = await C.saveProdukt({ name: 'Testcreme Süß', stellen: ['gesicht'], inci: 'Aqua, Glycerin' }, { img: { img: 'data:image/jpeg;base64,AAAA', w: 960, h: 640 } });
    expect(id).toMatch(/^testcreme_suess_[a-z0-9]{4}$/);
    expect(store.db.pf_img[id]).toMatchObject({ img: 'data:image/jpeg;base64,AAAA', w: 960, h: 640 });
    expect(store.db.pf_produkte[id]).toMatchObject({ hat_bild: true, inci: ['Aqua', 'Glycerin'], inci_quelle: 'manuell' });
    const erstellt = store.db.pf_produkte[id].erstellt;
    await C.saveProdukt({ id, status: 'archiviert' });
    expect(store.db.pf_produkte[id]).toMatchObject({ status: 'archiviert', hat_bild: true, name: 'Testcreme Süß', erstellt });
    await C.saveProdukt({ id, status: 'aktiv' }, { img: null });
    expect(store.db.pf_img[id]).toBeUndefined();
    expect(store.db.pf_produkte[id]).toMatchObject({ hat_bild: false, thumb: null });
    let err = null;
    try { await C.saveProdukt({ id, name: 'X', stellen: ['haare'] }, { img: { img: 'data:image/jpeg;base64,' + 'A'.repeat(245761), w: 1, h: 1 } }); } catch (e) { err = e; }
    expect(err && [err.code, err.feld]).toEqual(['too_large', 'img']);
    err = null;
    try { await C.saveProdukt({ name: 'X', stellen: ['haare'] }, { img: { img: 'kein-bild' } }); } catch (e) { err = e; }
    expect(err && err.code).toBe('invalid_argument');
    /* Import mit eigener Id */
    expect(await C.saveProdukt({ id: 'importiert_1', name: 'Import', stellen: ['zaehne'], quelle: 'import', inci: ['Aqua'], inci_quelle: 'foto_ki' })).toBe('importiert_1');
    expect(store.db.pf_produkte.importiert_1).toMatchObject({ quelle: 'import', inci_quelle: 'foto_ki' });
  });

  test('removeProdukt: Foto weg, Schritte in Routinen behalten den Namen als Text', async () => {
    const { C, store } = load();
    const pid = await C.saveProdukt({ name: 'Testcreme', stellen: ['gesicht'] }, { img: { img: 'data:image/jpeg;base64,AAAA', w: 1, h: 1 } });
    const rid = await C.saveRoutine({ name: 'Abend', schritte: [{ produkt: pid, produkt_name: 'Testcreme' }, { text: 'Zahnseide' }], rhythmus: { art: 'taeglich', slots: ['abends'] } });
    const rid2 = await C.saveRoutine({ name: 'Andere', schritte: [{ text: 'X' }], rhythmus: { art: 'taeglich', slots: [] } });
    const t2 = store.db.pf_routinen[rid2].t;
    await C.removeProdukt(pid);
    expect(store.db.pf_produkte[pid]).toBeUndefined();
    expect(store.db.pf_img[pid]).toBeUndefined();
    expect(plain(store.db.pf_routinen[rid].schritte[0])).toMatchObject({ produkt: null, text: 'Testcreme', produkt_name: 'Testcreme' });
    expect(store.db.pf_routinen[rid].schritte[1].text).toBe('Zahnseide');
    expect(store.db.pf_routinen[rid2].t).toBe(t2);
  });

  test('saveRoutine: Id, Reihenfolge zählt hoch, Bearbeiten behält Erstelldatum; removeRoutine behält oder löscht den Verlauf', async () => {
    const { C, store } = load();
    const mk = (n) => ({ name: n, schritte: [{ text: 'A' }, { text: 'B' }], rhythmus: { art: 'taeglich', slots: [] } });
    const a = await C.saveRoutine(mk('Erste Routine'));
    const b = await C.saveRoutine(mk('Zweite'));
    expect(a).toMatch(/^erste_routine_[a-z0-9]{4}$/);
    expect([store.db.pf_routinen[a].reihenfolge, store.db.pf_routinen[b].reihenfolge]).toEqual([1, 2]);
    const erstellt = store.db.pf_routinen[a].erstellt;
    await C.saveRoutine({ id: a, aktiv: false });
    expect(store.db.pf_routinen[a]).toMatchObject({ aktiv: false, name: 'Erste Routine', erstellt, reihenfolge: 1 });
    await C.log({ routine: a });
    await C.log({ routine: b });
    await C.removeRoutine(a);
    expect(store.db.pf_routinen[a]).toBeUndefined();
    expect(Object.keys(store.db.pf_log).length).toBe(2);
    await C.removeRoutine(b, { mitVerlauf: true });
    expect(Object.keys(store.db.pf_log)).toEqual([`2026-11-07_${a}`]);
    let err = null;
    try { await C.saveRoutine({ name: 'Ohne Schritte', schritte: [], rhythmus: { art: 'taeglich' } }); } catch (e) { err = e; }
    expect(err && err.feld).toBe('schritte');
  });

  test('loadAll und watch: Erstaufruf mit allen Daten, Änderungen, Abmelden; Trainings-Einheiten lösen aus', async () => {
    const { C, store, fire } = load({ db: { pf_produkte: { p: { name: 'P' } }, pf_routinen: { r: R('r', { art: 'taeglich', slots: [] }) }, pf_log: {} } });
    const all = await C.loadAll();
    expect(all.produkte.map((x) => x.id)).toEqual(['p']);
    expect(all.routinen.map((x) => x.id)).toEqual(['r']);
    const seen = [];
    const off = C.watch((s) => seen.push(plain({ n: [s.produkte.length, s.routinen.length, s.logs.length], tr: s.ctx.training('2026-11-07') })));
    await new Promise((r) => setTimeout(r, 20));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[seen.length - 1]).toEqual({ n: [1, 1, 0], tr: false });
    const vor = seen.length;
    await C.log({ routine: 'r' });
    await new Promise((r) => setTimeout(r, 20));
    expect(seen.length).toBeGreaterThan(vor);
    expect(seen[seen.length - 1].n).toEqual([1, 1, 1]);
    fire('tl:session', { open: true });
    await new Promise((r) => setTimeout(r, 20));
    expect(seen[seen.length - 1].tr).toBe(true);
    off();
    const n = seen.length;
    await C.log({ routine: 'r', erledigt: false });
    await new Promise((r) => setTimeout(r, 20));
    expect(seen.length).toBe(n);
    expect((store.subs.pf_log || []).length).toBe(0);
  });
});
