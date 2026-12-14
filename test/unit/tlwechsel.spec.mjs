/* 2.31.0 (Nutzer 22.11.): Paare aus den Zeitstempeln erkennen (BL.tlLernen, src/core/84-tl-lernen.js, zeitWechsel). Ohne Browser, synthetische Daten. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ctx = { console, JSON, Date, Math, Object };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(['src/core/00-head.js', 'src/core/84-tl-saetze.js', 'src/core/84-tl-lernen.js'].map(read).join('\n'), ctx, { filename: 'tlwechsel-vm.js' });
const L = ctx.BL.tlLernen;
const plain = (x) => JSON.parse(JSON.stringify(x));
/* Vorschläge annehmen wie „Übernehmen“ in der App */
const lerneJa = (a) => { const r = L.lerne(a); let p = r.plan; (r.vorschlaege || []).forEach((v) => { p = L.uebernimm(p || a.plan, v, 1); }); return { plan: p, aenderungen: r.aenderungen.concat(r.vorschlaege || []), roh: r }; };

const FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel', BR = 'Brustmaschine';
const KAT = () => ({ [FP]: { grp: 'Schulter', sets: 3, warm: 1, myo: true }, [AR]: { grp: 'Schulter', sets: 2, warm: 1 }, [BR]: { grp: 'Brust', sets: 2, warm: 0 } });
const PLAN = (o = {}) => ({ catalog: KAT(), blocks: [{ grp: 'Schulter', rotate: [[FP, AR]] }, { grp: 'Brust', rotate: [[BR]] }], supersets: [], supersetsNo: [], ...o });
const T0 = Date.UTC(2026, 10, 22, 17, 0, 0);
let nr = 0;
/** Ablauf: Liste [Übung, Satz, Sekunden seit Start]; Satz = {tag, kg, reps, mini?} */
function sess(ablauf, date = '2026-11-22') {
  nr++; const ex = {};
  ablauf.forEach(([n, z, sec]) => { (ex[n] = ex[n] || { grp: 'Schulter', name: n, sets: [] }).sets.push({ done: true, at: T0 + nr * 864e5 + sec * 1000, ...z }); });
  return { id: 's' + nr, n: nr, date, finished: true, ex: Object.values(ex) };
}
const W = (kg = 15, reps = 10) => ({ tag: 'W', kg, reps });
const S = (tag, kg = 25, reps = 8, x = {}) => ({ tag, kg, reps, ...x });
const M = (tag) => ({ tag, kg: 25, reps: 4, mini: true });
/* des Nutzers Beispiel: Facepull Aufwärmen, Rudern Aufwärmen, Pause, Facepull Myo (Aktivierung + Minis), Pause, Rudern Satz 1, Pause, Rudern Satz 2 */
const nutzerLog = (pause = 60) => [[FP, W(), 0], [AR, W(), 40], [FP, S('1', 28, 15), 40 + pause + 60], [FP, M('2'), 40 + pause + 95], [FP, M('3'), 40 + pause + 130], [FP, M('4'), 40 + pause + 165],
  [AR, S('1'), 40 + pause + 165 + pause + 30], [AR, S('2'), 40 + pause + 165 + 2 * pause + 60], [BR, S('1', 45, 8), 40 + pause + 165 + 3 * pause + 120]];

test.describe('zeitWechsel', () => {
  test('des Nutzers Ablauf mit Pausen → Paar im Wechsel, Facepull vorn', () => {
    expect(plain(L.zeitWechsel(sess(nutzerLog(60)), FP, AR, KAT()))).toEqual({ erst: FP, pause: true });
  });
  test('ohne Pausen zwischen den Übungen → Superset', () => {
    const s = sess([[FP, S('1'), 0], [AR, S('1'), 35], [FP, S('2'), 120], [AR, S('2'), 155]]);
    expect(plain(L.zeitWechsel(s, FP, AR, KAT()))).toEqual({ erst: FP, pause: false });
  });
  test('nacheinander (A, A, B, B) → kein Paar', () => {
    const s = sess([[FP, S('1'), 0], [FP, S('2'), 90], [AR, S('1'), 200], [AR, S('2'), 290]]);
    expect(L.zeitWechsel(s, FP, AR, KAT())).toBeNull();
  });
  test('andere Übung dazwischen → kein Paar', () => {
    const s = sess([[FP, S('1'), 0], [BR, S('1'), 60], [AR, S('1'), 120], [FP, S('2'), 180], [AR, S('2'), 240]]);
    expect(L.zeitWechsel(s, FP, AR, KAT())).toBeNull();
  });
  test('Sätze ohne Uhrzeit zählen nicht', () => {
    const s = sess(nutzerLog()); s.ex.forEach((e) => e.sets.forEach((z) => { delete z.at; }));
    expect(L.zeitWechsel(s, FP, AR, KAT())).toBeNull();
  });
});

test.describe('lerne: Paar aus Zeitstempeln', () => {
  test('eine Einheit im Wechsel genügt: Paar + supersetsWechsel, Änderung mit zeit und wechsel', () => {
    const s = sess(nutzerLog());
    const r = lerneJa({ plan: PLAN(), sessions: [s], aktuell: s, jetzt: 1 });
    expect(plain(r.plan.supersets)).toEqual([[FP, AR]]);
    expect(plain(r.plan.supersetsWechsel)).toEqual([[FP, AR]]);
    expect(plain(r.aenderungen.filter((a) => a.typ === 'paar'))).toEqual([{ typ: 'paar', aktion: 'neu', a: FP, b: AR, wechsel: true, zeit: true }]);
    expect(r.roh.plan).toBeNull();                                                  /* ohne „Übernehmen“ bleibt der Plan */
  });
  test('Superset-Ablauf: Paar ohne supersetsWechsel', () => {
    const s = sess([[FP, S('1'), 0], [AR, S('1'), 35], [FP, S('2'), 120], [AR, S('2'), 155]]);
    const r = lerneJa({ plan: PLAN(), sessions: [s], aktuell: s, jetzt: 1 });
    expect(plain(r.plan.supersets)).toEqual([[FP, AR]]);
    expect(r.plan.supersetsWechsel).toBeUndefined();
  });
  test('abgelehnt (lernNein) oder schon anders gepaart → nichts', () => {
    const s = sess(nutzerLog());
    const nein = lerneJa({ plan: PLAN({ lernNein: [{ uebung: AR + ' + ' + FP, feld: 'paar', wert: 'neu', t: 1 }] }), sessions: [s], aktuell: s, jetzt: 1 });
    expect(nein.plan ? nein.plan.supersets : []).toEqual([]);
    const s2 = sess(nutzerLog());
    const belegt = lerneJa({ plan: PLAN({ supersets: [[FP, BR]] }), sessions: [s2], aktuell: s2, jetzt: 1 });
    expect(belegt.plan ? plain(belegt.plan.supersets) : [[FP, BR]]).toEqual([[FP, BR]]);
  });
  test('Plan-Paar bleibt, solange im Wechsel trainiert wird (auch ohne Paar in der App)', () => {
    const a = sess(nutzerLog()), b = sess(nutzerLog());
    const r = lerneJa({ plan: PLAN({ supersets: [[FP, AR]], supersetsWechsel: [[FP, AR]] }), sessions: [a, b], aktuell: b, jetzt: 1 });
    expect(r.plan ? plain(r.plan.supersets) : [[FP, AR]]).toEqual([[FP, AR]]);
  });
  test('Plan-Paar zweimal nacheinander gemacht → weg, auch aus supersetsWechsel', () => {
    const seq = () => sess([[FP, S('1'), 0], [FP, S('2'), 90], [AR, S('1'), 200], [AR, S('2'), 290]]);
    const a = seq(), b = seq();
    const r = lerneJa({ plan: PLAN({ supersets: [[FP, AR]], supersetsWechsel: [[FP, AR]] }), sessions: [a, b], aktuell: b, jetzt: 1 });
    expect(plain(r.plan.supersets)).toEqual([]);
    expect(r.plan.supersetsWechsel).toBeUndefined();
  });
});
