/* Feste Wochentage bei Supps & Meds (RM-1211 R2, docs/PLAN-RM-1211.md): Fällig-Logik an einer Stelle (BL.intake.faellig/pkgItems), Tagesstand, Einnahmetreue,
   Raster, Eintragen, Anzeige-Texte, Auto-Füllen. Läuft ohne Browser (vm-Kontext wie training-einnahme.spec.mjs), Uhr fest auf Donnerstag 2026-11-12 12:00.
   Nur synthetische Eingaben (Testmittel A bis C). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { mergeI18n } from '../../build/i18n-merge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const I18N = mergeI18n(ROOT);

const FIXED = Date.parse('2026-11-12T12:00:00');
class FixedDate extends Date {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}
/* 2026-11-09 ist ein Montag */
const MO = '2026-11-09', DI = '2026-11-10', MI = '2026-11-11', DO = '2026-11-12', FR = '2026-11-13', SA = '2026-11-14', SO = '2026-11-15', MO2 = '2026-11-16';

function makeStore(init) {
  const db = JSON.parse(JSON.stringify(init || {}));
  const snap = (c, id) => ({ id, exists: !!(db[c] && db[c][id] !== undefined), data: () => JSON.parse(JSON.stringify(db[c][id])) });
  const q = (c, f) => ({
    get: async () => ({ docs: Object.keys(db[c] || {}).filter((id) => f(db[c][id])).map((id) => snap(c, id)) }),
    where: (field, op, val) => q(c, (d) => f(d) && (op === '==' ? d[field] === val : op === '>=' ? String(d[field] || '') >= val : true)),
    limit: () => q(c, f),
    onSnapshot: () => () => {}
  });
  const parts = (p) => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
  return {
    db,
    collection: (c) => q(c, () => true),
    doc: (p) => {
      const [c, id] = parts(p);
      return {
        get: async () => snap(c, id),
        set: async (v) => { (db[c] = db[c] || {})[id] = JSON.parse(JSON.stringify(v)); },
        update: async (v) => { Object.assign(db[c][id], JSON.parse(JSON.stringify(v))); },
        delete: async () => { if (db[c]) delete db[c][id]; },
        onSnapshot: () => () => {}
      };
    }
  };
}

function load(opts = {}) {
  const store = makeStore(opts.db);
  const L = {};
  const BL = {
    profileId: 'main', emit: () => {}, on: (ev, fn) => { (L[ev] = L[ev] || []).push(fn); return () => {}; }, store: async () => store, data: {},
    t: (key, params) => { let s = I18N.maps.de[key]; if (s === undefined) return key; if (params) Object.keys(params).forEach((k) => { s = s.split('{' + k + '}').join(String(params[k])); }); return s; },
    ui: { esc: (s) => String(s), ext: { add() {}, on() {} }, icon: () => '', toast() {} },
    nav: { register() {} },
    i18n: {
      whenReady() {}, date: (s) => s, num: (x) => String(x), locale: () => 'de-DE', weekStart: () => (opts.sonntag ? 7 : 1),
      isoDayName: (n, style) => new Intl.DateTimeFormat('de-DE', { weekday: style || 'long' }).format(new Date(2023, 0, 1 + (n % 7), 12)),
      list: (a) => new Intl.ListFormat('de-DE', { style: 'long', type: 'conjunction' }).format(a)
    }
  };
  const ctx = vm.createContext({
    BL, console, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set, Error, RegExp, setTimeout, clearTimeout, Intl,
    clone: (o) => JSON.parse(JSON.stringify(o)), isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x),
    rows: (snap) => (snap && snap.docs ? snap.docs : []).filter((d) => d.exists !== false).map((d) => Object.assign({ id: d.id }, d.data())),
    need: async () => store, cap: (o) => o, window: {}
  });
  for (const f of ['08-util-day.js', '41-tools-write.js', '75-notify.js', '77-ext-log.js', '78-autofill.js']) vm.runInContext(read('src/core/' + f), ctx, { filename: f });
  return { BL, N: BL.notify, I: BL.intake, A: BL.autofill, P: BL.autofill.pure, store };
}

const itemList = (o) => Object.keys(o).map((id) => Object.assign({ id }, o[id]));
const A = { name: 'Testmittel A', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'] };
const B = { name: 'Testmittel B', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'], wochentage: [1, 4] };
const C = { name: 'Testmittel C', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Mittags'], wochentage: [7] };
const log = (datum, zeit, items) => ({ datum, zeit, items, t: 1, quelle: 'app' });
const ids = (l) => l.map((i) => i.id).sort();   /* Reihenfolge im Paket (Art, Name) prüft ein anderer Test */

test.describe('R2 Fällig-Logik', () => {
  test('W1 wochentageOf: gültig, leer, ungültig, alle sieben, Text', () => {
    const { I } = load();
    expect(I.wochentageOf({ wochentage: [4, 1] })).toEqual([1, 4]);
    expect(I.wochentageOf({ wochentage: [] })).toEqual([]);
    expect(I.wochentageOf({})).toEqual([]);
    expect(I.wochentageOf(null)).toEqual([]);
    expect(I.wochentageOf({ wochentage: [0, 8, -1, 2.5, 'x', null] })).toEqual([]);
    expect(I.wochentageOf({ wochentage: [1, 1, 9, '4'] })).toEqual([1, 4]);
    expect(I.wochentageOf({ wochentage: [1, 2, 3, 4, 5, 6, 7] })).toEqual([]);
    expect(I.wochentageOf({ wochentage: '1, 4' })).toEqual([1, 4]);
    expect(I.wochentageOf({ wochentage: 5 })).toEqual([]);
  });

  test('W2 faellig an allen sieben Tagen (Mo, Do) und für Einträge ohne Feld', () => {
    const { I } = load();
    const wt = [MO, DI, MI, DO, FR, SA, SO].map((d) => I.faellig(B, d));
    expect(wt).toEqual([true, false, false, true, false, false, false]);
    expect([MO, DI, MI, DO, FR, SA, SO].every((d) => I.faellig(A, d))).toBe(true);
    expect([MO, DI, MI, DO, FR, SA, SO].map((d) => I.faellig(C, d))).toEqual([false, false, false, false, false, false, true]);
    /* ungültiges Wochentag-Feld = täglich; ungültiges Datum = heute (Donnerstag) */
    expect(I.faellig({ wochentage: ['x'] }, MI)).toBe(true);
    expect(I.faellig(B, 'kein-datum')).toBe(true);
    expect(I.faellig(C, undefined)).toBe(false);
  });

  test('W3 pkgItems: Paket am Tag X; ohne Datum heute; pkgAlle ignoriert die Tage; Vergangenheit nach Wochentag des Datums', () => {
    const { I } = load();
    const items = itemList({ a: A, b: B, c: C });
    expect(ids(I.pkgItems(items, 'Morgens', MO))).toEqual(['a', 'b']);
    expect(ids(I.pkgItems(items, 'Morgens', DI))).toEqual(['a']);
    expect(ids(I.pkgItems(items, 'Morgens'))).toEqual(['a', 'b']);   /* heute = Donnerstag */
    expect(ids(I.pkgItems(items, 'Morgens', '2026-10-29'))).toEqual(['a', 'b']);   /* ein Donnerstag in der Vergangenheit */
    expect(ids(I.pkgItems(items, 'Morgens', '2026-10-30'))).toEqual(['a']);   /* Freitag */
    expect(ids(I.pkgItems(items, 'Sleep', DI))).toEqual([]);
    expect(ids(I.pkgAlle(items, 'Sleep'))).toEqual(['b']);
    expect(ids(I.pkgItems(items, 'Mittags', SO))).toEqual(['c']);
    expect(ids(I.pkgItems(items, 'Mittags', MO2))).toEqual([]);
  });

  test('W4 naechsteEinnahme: ab heute inklusive, nach heutiger Einnahme der nächste Tag, täglich = null', () => {
    const { I } = load();
    expect(I.naechsteEinnahme(B, DO)).toBe(DO);
    expect(I.naechsteEinnahme(B, FR)).toBe(MO2);
    expect(I.naechsteEinnahme(C, DO)).toBe(SO);
    expect(I.naechsteEinnahme(A, DO)).toBe(null);
    const b = Object.assign({ id: 'b' }, B);
    expect(I.naechsteEinnahme(b, DO, [log(DO, 'Morgens', { b: true })])).toBe(MO2);
    expect(I.naechsteEinnahme(b, DO, [log(DO, 'Morgens', { b: false })])).toBe(DO);
    expect(I.naechsteEinnahme(b, DO, [log(DI, 'Morgens', { b: true })])).toBe(DO);
  });

  test('W5 dayStatus: nicht fällige Pakete fehlen; Paket nur mit nicht fälligen Einträgen erscheint nicht', () => {
    const { I } = load();
    const items = itemList({ a: A, b: B, c: C });
    const st = (d, logs = []) => I.dayStatus(items, logs, d).map((x) => `${x.zeit}:${x.genommen}/${x.gesamt}`);
    expect(st(DO)).toEqual(['Morgens:0/2', 'Sleep:0/1']);
    expect(st(DI)).toEqual(['Morgens:0/1']);
    expect(st(SO)).toEqual(['Morgens:0/1', 'Mittags:0/1']);
    expect(st(DO, [log(DO, 'Morgens', { a: true, b: true })])).toEqual(['Morgens:2/2', 'Sleep:0/1']);
  });

  test('W6 Einnahmetreue: nicht fällige Tage zählen nicht als versäumt; Alt-Daten unverändert', () => {
    const { I } = load();
    const B1 = Object.assign({}, B, { einnahmezeit: ['Morgens'] });
    const items = itemList({ a: A, b: B1 });
    const logs = [
      log(MO, 'Morgens', { a: true, b: true }), log(DI, 'Morgens', { a: true }),
      /* Mittwoch ohne Dokument: nur A geplant */
      log(DO, 'Morgens', { a: true, b: true })
    ];
    const r = I.calcAdherence(items, logs, 7, DO);
    expect(r.geplant).toBe(2 + 1 + 1 + 2);
    expect(r.genommen).toBe(5);
    expect(r.prozent).toBe(83);
    /* Gegenprobe: ohne Wochentage wäre Mittwoch 2 geplant */
    const alt = itemList({ a: A, b: Object.assign({}, B1, { wochentage: undefined }) });
    const r2 = I.calcAdherence(alt, [log(MO, 'Morgens', { a: true, b: true }), log(DI, 'Morgens', { a: true, b: true }), log(DO, 'Morgens', { a: true, b: true })], 7, DO);
    expect(r2.geplant).toBe(2 + 2 + 2 + 2);
    expect(r2.genommen).toBe(6);
  });

  test('W7 Raster: nicht fälliger Tag ist leer, fälliger vergangener Tag ohne Log ist „nichts“', () => {
    const { I } = load();
    const items = itemList({ b: B });
    const c = I.calcCells(items, [log(MO, 'Morgens', { b: true })], 5, DO);
    const row = c.zeiten.find((z) => z.zeit === 'Morgens');
    const by = Object.fromEntries(row.cells.map((x) => [x.datum, x.state]));
    expect(by[MO]).toBe('voll');
    expect(by[DI]).toBe('leer');
    expect(by[MI]).toBe('leer');
    expect(by[DO]).toBe('offen');
    /* eine Woche später: Donnerstag ohne Log gilt als versäumt */
    const c2 = I.calcCells(items, [log(MO, 'Morgens', { b: true })], 5, FR);
    expect(Object.fromEntries(c2.zeiten[0].cells.map((x) => [x.datum, x.state]))[DO]).toBe('nichts');
  });
});

test.describe('R2 Eintragen und Auto-Füllen', () => {
  const db = () => ({ sp_items: { a: A, b: B, c: C } });

  test('W8 log: Paket am Dienstag enthält nur fällige Einträge, am Donnerstag alle', async () => {
    const { I, store } = load({ db: db() });
    await I.log({ datum: DI, zeit: 'Morgens' });
    expect(Object.keys(store.db.sp_log[DI + '_morgens'].items)).toEqual(['a']);
    await I.log({ datum: DO, zeit: 'Morgens' });
    expect(Object.keys(store.db.sp_log[DO + '_morgens'].items).sort()).toEqual(['a', 'b']);
    expect(store.db.sp_log[DO + '_morgens'].items).toEqual({ a: true, b: true });
  });

  test('W9 log: nichts fällig -> Fehler mit eigenem Text; einzeln benannter Eintrag geht trotzdem', async () => {
    const { I, store } = load({ db: db() });
    await expect(I.log({ datum: DI, zeit: 'Sleep' })).rejects.toMatchObject({ code: 'empty', message: expect.stringContaining('kein Eintrag fällig') });
    await expect(I.log({ datum: DI, zeit: 'Frühstück' })).rejects.toBeTruthy();
    expect(store.db.sp_log).toBeUndefined();
    await I.log({ datum: DI, zeit: 'Sleep', items: ['Testmittel B'] });
    expect(store.db.sp_log[DI + '_sleep'].items).toEqual({ b: true });
  });

  test('W10 Auto-Füllen: planSp trägt je Tag nur fällige Einträge ein', () => {
    const { I, P } = load();
    const items = itemList({ a: A, b: B });
    const cfg = { sp: { an: true, seit: MO, pakete: {}, tomb: [] }, er: { an: false, seit: null, vorlage: 'standard', tomb: [] } };
    const plan = P.planSp({ cfg, items, logs: [], today: DO });
    const by = Object.fromEntries(plan.filter((e) => e.zeit === 'Morgens').map((e) => [e.datum, e.ids]));
    expect(by[MO].slice().sort()).toEqual(['a', 'b']);
    expect(by[DI]).toEqual(['a']);
    expect(by[MI]).toEqual(['a']);
    expect(plan.filter((e) => e.zeit === 'Sleep').map((e) => e.datum)).toEqual([MO]);
    expect(I).toBeTruthy();
  });
});

test.describe('R2 Anzeige-Texte', () => {
  test('W11 tageText und rhythmusText in der Reihenfolge der Sprache', () => {
    const { I } = load();
    expect(I.tageText(B, 'kurz')).toBe('Mo, Do');
    expect(I.tageText(B, 'lang')).toBe('Montag und Donnerstag');
    expect(I.rhythmusText(B)).toBe('Montag und Donnerstag, morgens, sleep');
    expect(I.tageText(A, 'kurz')).toBe('');
    expect(I.rhythmusText(A)).toBe('');
    const sonntag = load({ sonntag: true });
    expect(sonntag.I.tageText({ wochentage: [1, 7, 3] }, 'kurz')).toBe('So, Mo, Mi');
    expect(load().I.tageText({ wochentage: [1, 7, 3] }, 'kurz')).toBe('Mo, Mi, So');
  });

  test('W12 naechsteText: heute und kommender Tag', () => {
    const { I } = load();
    expect(I.naechsteText(B, DO)).toBe('Nächste Einnahme: heute');
    expect(I.naechsteText(B, FR)).toBe('Nächste Einnahme: Mo 2026-11-16');   /* Stub-Datumsformat: unverändert */
    expect(I.naechsteText(A, DO)).toBe('');
  });
  test('W12b S-1/S-2/H-3: pausiert, archiviert oder ohne Einnahmezeit: keine nächste Einnahme; Wahrheitswerte und Text-Tage zählen nicht als Tage', () => {
    const { I } = load();
    const p = { ...B, status: 'pausiert' }, ar = { ...B, status: 'archiviert' }, oz = { ...B, einnahmezeit: [] };
    for (const it of [p, ar, oz]) { expect(I.naechsteEinnahme(it, DO)).toBeNull(); expect(I.naechsteText(it, DO)).toBe(''); }
    expect(I.naechsteEinnahme(B, DO)).toBe(DO);
    expect(JSON.parse(JSON.stringify(I.wochentageOf({ wochentage: [true, false, null, {}] })))).toEqual([]);
    expect(JSON.parse(JSON.stringify(I.wochentageOf({ wochentage: [1, '4'] })))).toEqual([1, 4]);
  });
});

test.describe('R2 Erinnerungen', () => {
  const rem = { id: 'e1', typ: 'einnahme', titel: 'Einnahme', zeit: '08:00', tage: null, aktiv: true };
  const dayOf = (sched) => sched.map((e) => e.tag);

  test('W13 computeSchedule: Einnahme-Erinnerung nur an Tagen mit fälligen Einträgen', () => {
    const { N } = load();
    expect(dayOf(N.computeSchedule(rem, {}))).toEqual([0]);                                  /* ohne Angabe: täglich wie bisher */
    expect(dayOf(N.computeSchedule(rem, { einnahmeTage: [1, 2, 3, 4, 5, 6, 7] }))).toEqual([0]);
    expect(dayOf(N.computeSchedule(rem, { einnahmeTage: [1, 4] }))).toEqual([1, 4]);
    expect(dayOf(N.computeSchedule(Object.assign({}, rem, { tage: [1, 2, 4] }), { einnahmeTage: [4, 5] }))).toEqual([4]);
    expect(N.computeSchedule(Object.assign({}, rem, { tage: [2, 3] }), { einnahmeTage: [1, 4] })).toEqual([]);
    /* andere Typen bleiben unberührt */
    expect(dayOf(N.computeSchedule(Object.assign({}, rem, { typ: 'training' }), { einnahmeTage: [1, 4] }))).toEqual([0]);
  });

  test('W14 einnahmeTage aus den Einträgen: täglicher Eintrag hebt die Einschränkung auf, nur Mo+Do-Einträge beschränken', async () => {
    const wenig = load({ db: { sp_items: { b: B } } });
    expect(await wenig.N.einnahmeTage()).toEqual([1, 4]);
    const mit = load({ db: { sp_items: { a: A, b: B } } });
    expect(await mit.N.einnahmeTage()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const ohne = load({ db: { sp_items: { x: { name: 'Ohne Zeit', status: 'aktiv', einnahmezeit: [] }, p: Object.assign({}, B, { status: 'pausiert' }) } } });
    expect(await ohne.N.einnahmeTage()).toBe(null);
  });

  test('W15 plan: geplante Benachrichtigungen folgen den fälligen Tagen', async () => {
    const { N } = load({ db: { sp_items: { b: B } } });
    const mock = N.setMock({ perm: 'granted' });
    const r = await N.plan(Object.assign({}, rem));
    expect(r.ok).toBe(true);
    const days = (await N.pending()).map((n) => n.schedule.on.weekday).sort();
    expect(days).toEqual([2, 5]);   /* Capacitor: 1 = Sonntag, 2 = Montag … Montag und Donnerstag */
    expect(mock).toBeTruthy();
  });
});
