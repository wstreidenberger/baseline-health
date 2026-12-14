/* Protokolle (core/72-protokolle.js, Auftrag 22.11.2026): Wechselregeln, Verlauf, Namen, Versionen.
   Läuft ohne Browser im vm-Kontext, Uhr fest auf Sonntag 2026-11-22 12:00. Nur synthetische Eingaben. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const FIXED = Date.parse('2026-11-22T12:00:00');
class FixedDate extends Date {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}
function load() {
  const BL = { emit: () => {}, on: () => () => {}, store: async () => null, t: (k) => k };
  const ctx = vm.createContext({ BL, console, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set, Error, RegExp, setTimeout, clearTimeout, Intl, window: {}, localStorage: { getItem: () => null } });
  for (const f of ['08-util-day.js', '72-protokolle.js']) vm.runInContext(read('src/core/' + f), ctx, { filename: f });
  return BL.protokolle.pure;
}
const R = (n, regel) => ({ protokolle: Array.from({ length: n }, (_, i) => 'p' + i), regel });

test.describe('Protokolle', () => {
  test('fest und täglich weiter', () => {
    const P = load();
    expect(P.regelIndex(R(2, { art: 'fest' }), '2026-11-22')).toBe(0);
    const r = R(2, { art: 'taeglich', start: '2026-11-20' });
    expect(['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23'].map((d) => P.regelIndex(r, d))).toEqual([0, 1, 0, 1]);
    expect(P.regelIndex(R(3, { art: 'taeglich', start: '2026-11-22' }), '2026-11-21')).toBe(2);   /* vor dem Start rückwärts weiter */
    expect(P.regelIndex(R(0, { art: 'fest' }), '2026-11-22')).toBe(-1);
  });
  test('Wochentage mit freien Tagen', () => {
    const P = load();
    const r = R(2, { art: 'wochentage', wt: { 1: 0, 2: 1, 3: 0, 4: 1, 5: 0, 6: -1, 7: -1 } });
    expect(P.regelIndex(r, '2026-11-23')).toBe(0);   /* Montag */
    expect(P.regelIndex(r, '2026-11-24')).toBe(1);   /* Dienstag */
    expect(P.regelIndex(r, '2026-11-22')).toBe(-1);  /* Sonntag frei */
  });
  test('Trainingstag / Ruhetag', () => {
    const P = load();
    const r = R(2, { art: 'training', training: 0, ruhe: 1 });
    expect(P.regelIndex(r, '2026-11-22', { training: (d) => d === '2026-11-22' })).toBe(0);
    expect(P.regelIndex(r, '2026-11-23', { training: () => false })).toBe(1);
  });
  test('alle n Tage', () => {
    const P = load();
    const zwei = R(2, { art: 'intervall', n: 3, start: '2026-11-22' });
    expect(['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25'].map((d) => P.regelIndex(zwei, d))).toEqual([1, 0, 0, 1]);
    const eins = R(1, { art: 'intervall', n: 7, start: '2026-11-19' });
    expect(P.regelIndex(eins, '2026-11-26')).toBe(0);
    expect(P.regelIndex(eins, '2026-11-22')).toBe(-1);
  });
  test('nach Erledigung: zählt erledigte Tage ab Start, Position aus dem Trainingslog geht vor', () => {
    const P = load();
    const r = R(3, { art: 'erledigung', start: '2026-11-01' });
    expect(P.regelIndex(r, '2026-11-22', { erledigtTage: () => ['2026-11-02', '2026-11-05', '2026-11-05', '2026-10-30', '2026-11-22'] })).toBe(2);
    expect(P.regelIndex(r, '2026-11-22', { pos: () => 4, erledigtTage: () => [] })).toBe(1);
    expect(P.regelIndex(Object.assign(R(3, { art: 'erledigung', start: '2026-11-01', versatz: 1 })), '2026-11-22', { erledigtTage: () => [] })).toBe(1);
  });
  test('Verlauf: ab, bis und Rückfall', () => {
    const P = load();
    let v = P.verlaufSetzen([], { ab: '2026-11-01', reihen: ['a'] });
    v = P.verlaufSetzen(v, { ab: '2026-11-20', bis: '2026-11-21', reihen: ['b'] });
    v = P.verlaufSetzen(v, { ab: '2026-11-25', reihen: ['c'] });
    expect(P.aktivAm(v, '2026-10-31')).toBe(null);
    expect(P.aktivAm(v, '2026-11-20').reihen).toEqual(['b']);
    expect(P.aktivAm(v, '2026-11-22').reihen).toEqual(['a']);
    expect(P.aktivAm(v, '2026-11-26').reihen).toEqual(['c']);
    v = P.verlaufSetzen(v, { ab: '2026-11-23', reihen: ['d'] });   /* ersetzt spätere Einträge ohne bis */
    expect(P.aktivAm(v, '2026-11-26').reihen).toEqual(['d']);
    v = P.verlaufSetzen(v, { ab: '2026-11-23', reihen: ['e'] });   /* gleicher Tag: neuer gewinnt */
    expect(P.aktivAm(v, '2026-11-23').reihen).toEqual(['e']);
  });
  test('Namen und Versionen', () => {
    const P = load();
    expect(P.nameErnaehrung({ id: 'standard', ziel_kcal: 1500 })).toBe('1500 kcal');
    expect(P.nameErnaehrung({ name: 'Reta 2 mg Cut', ziel_kcal: 1500 })).toBe('Reta 2 mg Cut');
    expect(P.nameErnaehrung({ name: 'Standard' })).toBe('Standard');
    expect(P.nameVorschlagPhase({ praeparat: 'Retatrutide', dosis_mg: 2, ziel: 'aufbau_defizit' })).toBe('Reta 2 mg Cut');
    expect(P.nameVorschlagPhase({ ziel: 'erhalt' })).toBe('Erhalt');
    expect(P.nameVorschlagPhase({})).toBe('Start');
    expect(P.naechsteVersion(null, '2026-11-22')).toEqual({ version: 1, ab: '2026-11-22' });
    expect(P.naechsteVersion({ version: 3, ab: '2026-11-22' }, '2026-11-22')).toEqual({ version: 3, ab: '2026-11-22' });
    expect(P.naechsteVersion({ version: 3, ab: '2026-11-20' }, '2026-11-22')).toEqual({ version: 4, ab: '2026-11-22' });
  });

  test('Migration 2: setzt einen abgebrochenen Lauf fort, repariert fehlende Protokolle, legt nichts doppelt an', async () => {
    const db = new Map();
    const put = (p, d) => db.set(p, JSON.parse(JSON.stringify(d)));
    const coll = (c) => [...db.keys()].filter((k) => k.startsWith(c + '/') && k.split('/').length === 2);
    const snap = (keys) => ({ docs: keys.map((k) => ({ id: k.split('/')[1], exists: true, data: () => JSON.parse(JSON.stringify(db.get(k))) })) });
    const store = {
      collection: (c) => ({ get: async () => snap(coll(c)), where: (f, op, v) => ({ get: async () => snap(coll(c).filter((k) => db.get(k)[f] === v)) }), onSnapshot: () => () => {} }),
      doc: (p) => ({ get: async () => ({ exists: db.has(p), data: () => JSON.parse(JSON.stringify(db.get(p))) }), set: async (d) => put(p, d), delete: async () => db.delete(p) })
    };
    /* Stand wie nach dem Abbruch in 2.29.0: Ernährung fertig, Trainingsreihe ohne Protokoll-Dokument, kein aktives Training, Meta „fertig“ */
    put('beispieltag/standard', { ziel_kcal: 1500 }); put('beispieltag/reta', { name: 'Reta 2 mg' });
    put('pr_reihen/e1', { bereich: 'ernaehrung', name: '1500 kcal', protokolle: ['pe1'], regel: { art: 'fest', start: '2026-11-22' } });
    put('pr_protokolle/pe1', { bereich: 'ernaehrung', reihe: 'e1', name: '1500 kcal', inhalt: { beispieltag: 'standard' }, schritte: [], version: 1, ab: '2026-11-22' });
    put('pr_reihen/e2', { bereich: 'ernaehrung', name: 'Reta 2 mg', protokolle: ['pe2'], regel: { art: 'fest', start: '2026-11-22' } });
    put('pr_protokolle/pe2', { bereich: 'ernaehrung', reihe: 'e2', name: 'Reta 2 mg', inhalt: { beispieltag: 'reta' }, schritte: [], version: 1, ab: '2026-11-22' });
    put('pr_aktiv/ernaehrung', { bereich: 'ernaehrung', verlauf: [{ ab: '2026-11-22', reihen: ['e1'], seq: 1 }] });
    put('pr_reihen/tr', { bereich: 'training', name: 'Founders Training', protokolle: ['ptr'], regel: { art: 'fest', start: '2026-11-22' }, inhalt: { plan: { blocks: [{ grp: 'Alt' }] } } });
    put('pr_versionen/ptr_v0001', { pid: 'ptr', version: 1, ab: '2026-11-22', name: 'Founders Training', inhalt: { tag: null }, schritte: [] });
    put('pr_meta/stand', { migriert: 1, version: 1 });
    put('config/plan', { blocks: [{ grp: 'Neu' }], catalog: { x: 1 } });
    put('sp_items/a', { status: 'aktiv' }); put('pf_routinen/r', { aktiv: true });
    put('injektionen/i1', { datum: '2026-11-19', praeparat: 'Retatrutide', dosis_mg: 2 });
    put('pz_morgen/2026-11-21', { datum: '2026-11-21' });
    const BL = { emit: () => {}, on: () => () => {}, store: async () => store, t: (k) => k };
    const ctx = vm.createContext({ BL, console: { warn: () => {}, error: console.error, log: console.log }, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set, Error, RegExp, setTimeout, clearTimeout, Intl, window: {}, localStorage: { getItem: () => null } });
    for (const f of ['08-util-day.js', '72-protokolle.js']) vm.runInContext(read('src/core/' + f), ctx, { filename: f });
    await BL.protokolle.start();
    const P = BL.protokolle;
    expect(db.get('pr_protokolle/ptr').name).toBe('Founders Training');
    for (const b of ['ernaehrung', 'training', 'supplements', 'pflege', 'messung', 'injektion']) expect(P.aktiveReihen(b, '2026-11-22').length, b).toBe(1);
    expect(P.eins('training', '2026-11-22').protokoll.id).toBe('ptr');
    expect(P.eins('ernaehrung', '2026-11-22').reihe.id).toBe('e1');   /* aktive Ernährung bleibt */
    expect(db.get('pr_reihen/tr').inhalt.plan.blocks[0].grp).toBe('Neu');   /* aktueller Plan übernommen, Abgleich überschreibt nichts */
    expect(db.get('config/plan').blocks[0].grp).toBe('Neu');
    expect(P.reihenVon('ernaehrung').length).toBe(2);
    expect(P.reihenVon('routine').length).toBe(3);
    expect(P.phasen().length).toBe(1);
    expect(db.get('pr_meta/stand').version).toBe(3);
    const n = db.size;
    await P.migrieren();   /* zweiter Lauf: nichts Neues */
    expect(db.size).toBe(n);
  });

  test('Migration: aktive Ernährung = Vorlage der letzten Einträge (nicht „Standard“ mit 2.405 kcal)', async () => {
    const db = new Map();
    const put = (p, d) => db.set(p, JSON.parse(JSON.stringify(d)));
    const coll = (c) => [...db.keys()].filter((k) => k.startsWith(c + '/') && k.split('/').length === 2);
    const snap = (keys) => ({ docs: keys.map((k) => ({ id: k.split('/')[1], exists: true, data: () => JSON.parse(JSON.stringify(db.get(k))) })) });
    const store = {
      collection: (c) => ({ get: async () => snap(coll(c)), where: (f, op, v) => ({ get: async () => snap(coll(c).filter((k) => db.get(k)[f] === v)) }), onSnapshot: () => () => {} }),
      doc: (p) => ({ get: async () => ({ exists: db.has(p), data: () => JSON.parse(JSON.stringify(db.get(p))) }), set: async (d) => put(p, d), delete: async () => db.delete(p) })
    };
    put('beispieltag/blueprint', { name: 'Blueprint-Modus', ziel_kcal: 2250 });
    put('beispieltag/standard_cut', { name: 'Standard', ziel_kcal: 2405 });
    put('beispieltag/standard_1500', { name: 'Standard 1500kcal', ziel_kcal: 1500 });
    put('ernaehrung_log/2026-11-20', { datum: '2026-11-20', referenz: 'standard_1500' });
    put('ernaehrung_log/2026-11-01', { datum: '2026-11-01', referenz: 'standard_cut' });
    const BL = { emit: () => {}, on: () => () => {}, store: async () => store, t: (k) => k };
    const ctx = vm.createContext({ BL, console: { warn: () => {}, error: console.error, log: console.log }, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set, Error, RegExp, setTimeout, clearTimeout, Intl, window: {}, localStorage: { getItem: () => null } });
    for (const f of ['08-util-day.js', '72-protokolle.js']) vm.runInContext(read('src/core/' + f), ctx, { filename: f });
    await BL.protokolle.start();
    expect(BL.protokolle.vorlage('2026-11-22')).toBe('standard_1500');
    expect(BL.protokolle.reihenVon('ernaehrung').length).toBe(3);
  });
});

