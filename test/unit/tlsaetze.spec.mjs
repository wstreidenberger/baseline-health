/* Zählregel für Trainingssätze (BL.tlSaetze, src/core/84-tl-saetze.js): dieselbe Regel wie im Trainingsmodul (filled, kindOf, bwMark). Ohne Browser. Nur synthetische Sätze. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ctx = { console, JSON, Date, Math, Object };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(['src/core/00-head.js', 'src/core/84-tl-saetze.js'].map(read).join('\n'), ctx, { filename: 'tlsaetze-vm.js' });
const T = ctx.BL.tlSaetze;
const plain = (x) => JSON.parse(JSON.stringify(x));
const KAT = { 'Klimmzüge': { kind: 'bw', grp: 'Rücken' }, 'Bankdrücken': { kind: 'kg' }, 'Kurzhantel Curl': { grp: 'Arme' } };

test.describe('Zählregel Trainingssätze', () => {
  test('Körpergewicht laut Katalog zählt ohne kg und ohne bw', () => {
    expect(T.zaehlt({ reps: 8, done: true }, 'Klimmzüge', KAT)).toBe(true);
    expect(T.zaehlt({ reps: 8 }, 'Klimmzüge', KAT)).toBe(true);          /* alter Satz ohne done */
    expect(T.zaehlt({ reps: 0 }, 'Klimmzüge', KAT)).toBe(false);          /* ohne Wiederholungen nie */
  });
  test('Körpergewicht laut Vorgabe-Liste (Katalog ohne Eintrag oder ohne Katalog)', () => {
    expect(T.zaehlt({ reps: 12, done: true }, 'Rückenstrecker', KAT)).toBe(true);
    expect(T.zaehlt({ reps: 12 }, 'Hyperextension', null)).toBe(true);
    expect(T.zaehlt({ reps: 12 }, 'Hyperextension', undefined)).toBe(true);
    expect(plain(Object.keys(T.BW_DEF))).toContain('Back Extension');
  });
  test('ausdrückliche Art im Katalog gilt vor der Vorgabe-Liste', () => {
    expect(T.kindOf('Rückenstrecker', { 'Rückenstrecker': { kind: 'kg' } })).toBe('kg');
    expect(T.zaehlt({ reps: 12, done: true }, 'Rückenstrecker', { 'Rückenstrecker': { kind: 'kg' } })).toBe(false);
    expect(T.zaehlt({ reps: 12, done: true, kg: 10 }, 'Rückenstrecker', { 'Rückenstrecker': { kind: 'kg' } })).toBe(true);
  });
  test('normaler Satz ohne kg zählt nicht', () => {
    expect(T.zaehlt({ reps: 10, done: true }, 'Bankdrücken', KAT)).toBe(false);
    expect(T.zaehlt({ reps: 10, done: true }, 'Kurzhantel Curl', KAT)).toBe(false);    /* kein kind: gilt als kg */
    expect(T.zaehlt({ reps: 10, done: true }, 'Unbekannt', KAT)).toBe(false);
    expect(T.zaehlt({ reps: 10, kg: 0 }, 'Bankdrücken', KAT)).toBe(false);
    expect(T.zaehlt({ reps: 10, kg: 60, done: true }, 'Bankdrücken', KAT)).toBe(true);
  });
  test('nicht abgehakter Satz (done:false) und Aufwärmsatz zählen nicht', () => {
    expect(T.zaehlt({ reps: 8, done: false }, 'Klimmzüge', KAT)).toBe(false);
    expect(T.zaehlt({ reps: 8, kg: 60, done: false }, 'Bankdrücken', KAT)).toBe(false);
    expect(T.zaehlt({ reps: 8, kg: 40, tag: 'W', done: true }, 'Bankdrücken', KAT)).toBe(false);
    expect(T.ausgefuellt({ reps: 8, done: false }, 'Klimmzüge', KAT)).toBe(true);   /* ausgefüllt, aber nicht abgehakt */
  });
  test('Satz mit bw:true zählt in jeder Übung', () => {
    expect(T.zaehlt({ reps: 6, bw: true, done: true }, 'Bankdrücken', KAT)).toBe(true);
    expect(T.zaehlt({ reps: 6, bw: true }, 'Unbekannt', null)).toBe(true);
    expect(T.zaehlt({ reps: 0, bw: true }, 'Unbekannt', null)).toBe(false);
  });
  test('Arbeitssätze: übersprungene und Aufwärmübungen zählen nicht, Rest nach der Regel', () => {
    const sets = [{ reps: 8, done: true }, { reps: 8, done: false }, { reps: 8, tag: 'W' }, { reps: 8, kg: 5 }];
    expect(T.arbeitssaetze({ name: 'Klimmzüge', sets }, KAT).length).toBe(2);
    expect(T.arbeitssaetze({ name: 'Klimmzüge', sets, skipped: true }, KAT).length).toBe(0);
    expect(T.arbeitssaetze({ name: 'Klimmzüge', sets, warmup: true }, KAT).length).toBe(0);
    expect(T.arbeitssaetze({ name: 'Bankdrücken', sets }, KAT).length).toBe(1);
    expect(T.arbeitssaetze(null, KAT)).toEqual([]);
    expect(T.arbeitssaetze({ name: 'Klimmzüge' }, KAT)).toEqual([]);
  });
  test('Katalog mit Namen wie Object-Eigenschaften: kein Zugriff über die Prototyp-Kette', () => {
    expect(T.kindOf('constructor', {})).toBe('kg');
    expect(T.kindOf('toString', KAT)).toBe('kg');
  });
});
