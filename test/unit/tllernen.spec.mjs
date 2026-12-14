/* Paket TF5: Standard aus den Einheiten lernen (BL.tlLernen, src/core/84-tl-lernen.js). Ohne Browser, nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ctx = { console, JSON, Date, Math, Object };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(['src/core/00-head.js', 'src/core/84-tl-saetze.js', 'src/core/84-tl-lernen.js'].map(read).join('\n'), ctx, { filename: 'tllernen-vm.js' });
const L = ctx.BL.tlLernen;
const plain = (x) => JSON.parse(JSON.stringify(x));

/* Bausteine */
let nr = 0;
const S = (kg, reps, extra = {}) => ({ tag: '1', kg, reps, done: true, ...extra });
/** Sätze: warm = Anzahl Aufwärmsätze, arb = Liste [kg, reps, drops?] */
function ex(name, { warm = 0, arb = [[50, 10], [50, 10]], skipped, warmup, ss, mini } = {}) {
  const sets = [];
  for (let i = 0; i < warm; i++) sets.push({ tag: 'W', kg: 20, reps: 8, done: true });
  arb.forEach(([kg, reps, drops], i) => sets.push({ tag: String(i + 1), kg, reps, done: true, ...(drops ? { drops: drops.map(([k, r]) => ({ kg: k, reps: r })) } : {}), ...(mini && i > 0 ? { mini: true } : {}) }));
  return { grp: 'Brust', name, sets, ...(skipped ? { skipped: true } : {}), ...(warmup ? { warmup: true } : {}), ...(ss ? { ss } : {}) };
}
const dat = () => new Date(Date.UTC(2026, 0, 1) + (nr + 1) * 864e5).toISOString().slice(0, 10);       /* streng aufsteigend, auch über Tests hinweg */
function sess(date, exs, extra = {}) { nr++; return { id: `s${nr}`, n: nr, date, finished: true, ex: exs, ...extra }; }
const KAT = () => ({ 'Brustmaschine': { grp: 'Brust', sets: 2, warm: 0, step: 2.5 }, 'Rudern': { grp: 'Rücken', sets: 2, warm: 0, step: 2.5 }, 'Curl': { grp: 'Arme', sets: 2, warm: 0 }, 'Pushdown': { grp: 'Arme', sets: 2, warm: 0 }, 'Rückenstrecker': { grp: 'Rumpf', sets: 3, warm: 0 }, 'Seitheben': { grp: 'Schulter', sets: 2, warm: 0, myo: true } });
const PLAN = (o = {}) => ({ catalog: KAT(), blocks: [{ grp: 'Brust', rotate: [['Brustmaschine']] }, { grp: 'Rücken', rotate: [['Rudern']] }, { grp: 'Arme', rotate: [['Curl', 'Pushdown']] }, { grp: 'Rumpf', rotate: [['Rückenstrecker']] }], supersets: [], supersetsNo: [], ...o });
/* 2.31.0: Paare und Reihenfolge kommen als Vorschlag (vorschlaege). lerne() nimmt hier alle an (uebernimm), damit die Regeln wie bisher prüfbar bleiben;
   lerneRoh() liefert das Ergebnis ohne Annahme */
const lerneRoh = (plan, sessions, cur) => L.lerne({ plan, sessions, aktuell: cur || sessions[sessions.length - 1], jetzt: 1000 });
const kurz = (v) => { const o = { ...v }; ['gem', 'bx', 'by', 'kx', 'ky'].forEach((k) => delete o[k]); return o; };
const lerne = (plan, sessions, cur) => {
  const r = lerneRoh(plan, sessions, cur), vs = r.vorschlaege || [];
  let p = r.plan; vs.forEach((v) => { p = L.uebernimm(p || plan, v, 1000); });
  return { plan: p, aenderungen: r.aenderungen.concat(vs.map(kurz)) };
};
const einBrust = (o) => ex('Brustmaschine', o);

test.describe('form(e, katalog)', () => {
  const K = KAT();
  test('Aufwärmsätze, Arbeitssätze, Drops je Satz, Folge', () => {
    const f = L.form(ex('Brustmaschine', { warm: 2, arb: [[40, 12], [50, 8, [[40, 6]]], [50, 8, [[40, 6]]]] }), K);
    expect(plain(f)).toEqual({ warm: 2, saetze: 3, drops: [0, 1, 1], folge: 'auf', myo: false });
  });
  test('Folge: genau eine halbe Stufe leichter zählt, weniger nicht; gleich schwer ist Top-Satz zuerst', () => {
    expect(L.form(ex('Brustmaschine', { arb: [[48.75, 10], [50, 10]] }), K).folge).toBe('auf');       /* 1,25 = halbe Stufe von 2,5 */
    expect(L.form(ex('Brustmaschine', { arb: [[49, 10], [50, 10]] }), K).folge).toBe('top');
    expect(L.form(ex('Brustmaschine', { arb: [[50, 10], [50, 10]] }), K).folge).toBe('top');
    expect(L.form(ex('Brustmaschine', { arb: [[50, 10]] }), K).folge).toBeNull();                        /* ein Satz: keine Folge */
  });
  test('übersprungene Übung, Aufwärmübung, nichts gemacht: null', () => {
    expect(L.form(ex('Brustmaschine', { skipped: true }), K)).toBeNull();
    expect(L.form(ex('Brustmaschine', { warmup: true }), K)).toBeNull();
    expect(L.form({ name: 'Brustmaschine', sets: [{ tag: '1', kg: 50, reps: 10, done: false }] }, K)).toBeNull();
    expect(L.form({ name: 'Brustmaschine', sets: [] }, K)).toBeNull();
  });
  test('nicht abgehakte Sätze und Mini-Sätze zählen nicht; Myo: keine Folge', () => {
    const e = ex('Seitheben', { arb: [[8, 15], [8, 5], [8, 4]], mini: true });
    const f = L.form(e, K);
    expect(f.myo).toBe(true); expect(f.saetze).toBe(1); expect(f.folge).toBeNull();
    const e2 = ex('Brustmaschine'); e2.sets[1].done = false;
    expect(L.form(e2, K).saetze).toBe(1);
  });
  test('Körpergewicht: Drop ohne Gewicht zählt, bei Kraftübung nicht; keine Folge bei Körpergewicht', () => {
    const e = ex('Rückenstrecker', { arb: [[0, 15, [[0, 8]]], [0, 12], [0, 10]] });
    const f = L.form(e, K);
    expect(f.drops).toEqual([1, 0, 0]); expect(f.folge).toBeNull();
    const kg = ex('Brustmaschine', { arb: [[50, 10, [[0, 8]]], [50, 10]] });
    expect(L.form(kg, K).drops).toEqual([0, 0]);
  });
});

test.describe('Katalogwerte: zweimal in Folge', () => {
  test('Satzzahl: zweimal 3 statt 2 → 3; einmal → nichts', () => {
    const a = sess('2026-11-01', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })]);
    const b = sess('2026-11-05', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })]);
    const r = lerne(PLAN(), [a, b]);
    expect(r.plan.catalog.Brustmaschine.sets).toBe(3);
    expect(plain(r.aenderungen)).toEqual([{ typ: 'sets', uebung: 'Brustmaschine', alt: 2, neu: 3 }]);
    expect(r.plan.lernLog[0]).toMatchObject({ uebung: 'Brustmaschine', feld: 'sets', alt: 2, neu: 3, t: 1000 });
    expect(lerne(PLAN(), [sess('2026-11-05', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })])]).plan).toBeNull();     /* erste Einheit ohne Vorgänger */
    const c = sess('2026-11-01', [einBrust()]);
    expect(lerne(PLAN(), [c, b]).plan).toBeNull();                                                                             /* nur einmal abweichend */
  });
  test('Vergleich mit dem letzten Auftreten derselben Übung, nicht mit der vorigen Einheit', () => {
    const a = sess('2026-11-01', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })]);
    const dazwischen = sess('2026-11-03', [ex('Rudern')]);
    const b = sess('2026-11-05', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })]);
    expect(lerne(PLAN(), [a, dazwischen, b]).plan.catalog.Brustmaschine.sets).toBe(3);
  });
  test('übersprungene Übung im Vorgänger: weiter zurück suchen; Deload, fake und Schnellsätze zählen nicht', () => {
    const a = sess('2026-10-28', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })]);
    const skip = sess('2026-11-01', [einBrust({ skipped: true })]);
    const deload = sess('2026-11-02', [einBrust({ arb: [[40, 10]] })], { deload: true });
    const fake = sess('2026-11-03', [einBrust({ arb: [[40, 10]] })], { fake: true });
    const quick = sess('2026-11-04', [einBrust({ arb: [[40, 10]] })], { quick: true });
    const b = sess('2026-11-05', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })]);
    expect(lerne(PLAN(), [a, skip, deload, fake, quick, b]).plan.catalog.Brustmaschine.sets).toBe(3);
    const bd = sess('2026-11-06', [einBrust({ arb: [[40, 10]] })], { deload: true });
    expect(lerne(PLAN(), [a, b, bd]).plan).toBeNull();                                                                         /* aktuelle Deload-Einheit lernt nichts */
  });
  test('Aufwärmsätze 1 → 0 und 1 → 2', () => {
    const mk = (w) => sess(dat(), [einBrust({ warm: w })]), P1 = () => { const p = PLAN(); p.catalog.Brustmaschine.warm = 1; return p; };
    expect(lerne(P1(), [mk(0), mk(0)]).plan.catalog.Brustmaschine.warm).toBe(0);
    expect(lerne(P1(), [mk(2), mk(2)]).plan.catalog.Brustmaschine.warm).toBe(2);
    expect(lerne(P1(), [mk(1), mk(1)]).plan).toBeNull();
    expect(lerne(P1(), [mk(0), mk(2)]).plan).toBeNull();                                                                      /* verschieden */
    expect(lerne(PLAN(), [mk(0), mk(0)]).plan).toBeNull();                                                                    /* Katalog 0, gemacht 0 */
  });
  test('Satzzahl über 6 wird nicht gelernt, Myo lernt weder Sätze noch Drops noch Folge', () => {
    const sieben = [[50, 10], [50, 10], [50, 10], [50, 10], [50, 10], [50, 10], [50, 10]];
    expect(lerne(PLAN(), [sess('2026-11-01', [einBrust({ arb: sieben })]), sess('2026-11-05', [einBrust({ arb: sieben })])]).plan).toBeNull();
    const my = () => sess(dat(), [ex('Seitheben', { arb: [[8, 15, [[6, 8]]], [8, 5, [[6, 8]]], [8, 4]], mini: true })]);
    expect(lerne(PLAN(), [my(), my()]).plan).toBeNull();
  });
  test('Drops: alle Sätze n, nur der letzte, keiner; andere Muster nichts', () => {
    const dr = (arb) => () => sess(dat(), [einBrust({ arb })]);
    const alle = dr([[50, 10, [[40, 8]]], [50, 10, [[40, 8]]]]);
    let r = lerne(PLAN(), [alle(), alle()]);
    expect(plain(r.plan.catalog.Brustmaschine)).toMatchObject({ drop: 1 }); expect(r.plan.catalog.Brustmaschine.dropAuf).toBeUndefined();
    const letzter = dr([[50, 10], [50, 10, [[40, 8], [30, 8]]]]);
    r = lerne(PLAN(), [letzter(), letzter()]);
    expect(r.plan.catalog.Brustmaschine).toMatchObject({ drop: 2, dropAuf: 'letzter' });
    expect(r.plan.lernLog[0]).toMatchObject({ feld: 'drop', alt: '0', neu: '2/letzter' });
    /* Katalog hat Drop an allen Sätzen, zweimal keiner → 0 */
    const kat = PLAN(); kat.catalog.Brustmaschine.drop = 1;
    const keiner = dr([[50, 10], [50, 10]]);
    r = lerne(kat, [keiner(), keiner()]);
    expect(r.plan.catalog.Brustmaschine.drop).toBeUndefined();
    /* anderes Muster (nur der erste Satz) und wechselndes Muster: nichts */
    const erster = dr([[50, 10, [[40, 8]]], [50, 10]]);
    expect(lerne(PLAN(), [erster(), erster()]).plan).toBeNull();
    expect(lerne(PLAN(), [alle(), letzter()]).plan).toBeNull();
    /* Katalog schon „letzter 2“ → keine Änderung */
    const k2 = PLAN(); k2.catalog.Brustmaschine.drop = 2; k2.catalog.Brustmaschine.dropAuf = 'letzter';
    expect(lerne(k2, [letzter(), letzter()]).plan).toBeNull();
  });
  test('Folge aufsteigend und zurück', () => {
    const auf = () => sess(dat(), [einBrust({ arb: [[40, 12], [50, 8]] })]);
    let r = lerne(PLAN(), [auf(), auf()]);
    expect(r.plan.catalog.Brustmaschine.folge).toBe('auf');
    const k = PLAN(); k.catalog.Brustmaschine.folge = 'auf';
    const top = () => sess(dat(), [einBrust({ arb: [[50, 8], [45, 10]] })]);
    r = lerne(k, [top(), top()]);
    expect(r.plan.catalog.Brustmaschine.folge).toBeUndefined();
    expect(lerne(PLAN(), [auf(), top()]).plan).toBeNull();
  });
  test('von Hand geänderter Katalogwert wird nicht sofort zurückgelernt (Katalogstand je Einheit)', () => {
    /* Vorgänger lief mit sets 3 im Katalog (std), danach hat er von Hand auf 2 gestellt; beide Einheiten hatten 3 Sätze */
    const a = sess('2026-11-01', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })], { std: { Brustmaschine: { warm: 0, sets: 3, drop: 0, dropAuf: 'alle', folge: 'top' } } });
    const b = sess('2026-11-05', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })], { std: { Brustmaschine: { warm: 0, sets: 2, drop: 0, dropAuf: 'alle', folge: 'top' } } });
    expect(lerne(PLAN(), [a, b]).plan).toBeNull();
    /* Katalog wurde nach dem Start der Einheit geändert: auch nichts */
    const c = sess('2026-11-05', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })], { std: { Brustmaschine: { warm: 0, sets: 4, drop: 0, dropAuf: 'alle', folge: 'top' } } });
    expect(lerne(PLAN(), [a, c]).plan).toBeNull();
    /* gleicher Katalogstand in beiden: gelernt */
    const std2 = { Brustmaschine: { warm: 0, sets: 2, drop: 0, dropAuf: 'alle', folge: 'top' } };
    const a2 = sess('2026-11-01', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })], { std: std2 });
    const b2 = sess('2026-11-05', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })], { std: std2 });
    expect(lerne(PLAN(), [a2, b2]).plan.catalog.Brustmaschine.sets).toBe(3);
  });
  test('Schalter lernen:false und Übung außerhalb des Katalogs', () => {
    const a = sess('2026-11-01', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })]), b = sess('2026-11-05', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })]);
    expect(lerne(PLAN({ lernen: false }), [a, b]).plan).toBeNull();
    expect(lerne(PLAN(), [sess('2026-11-01', [ex('Unbekannt')]), sess('2026-11-05', [ex('Unbekannt', { arb: [[1, 1], [1, 1], [1, 1]] })])]).plan).toBeNull();
  });
  test('Protokoll hält höchstens 30 Einträge, neueste zuerst; der Plan des Aufrufers bleibt unverändert', () => {
    const plan = PLAN({ lernLog: Array.from({ length: 30 }, (_, i) => ({ t: i, uebung: 'x', feld: 'sets', alt: 1, neu: 2 })) });
    const a = sess('2026-11-01', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })]), b = sess('2026-11-05', [einBrust({ arb: [[50, 10], [50, 10], [45, 10]] })]);
    const vorher = JSON.stringify(plan);
    const r = lerne(plan, [a, b]);
    expect(r.plan.lernLog).toHaveLength(30); expect(r.plan.lernLog[0].uebung).toBe('Brustmaschine');
    expect(JSON.stringify(plan)).toBe(vorher);
  });
});

test.describe('Reihenfolge', () => {
  /* Plan: Brust, Rücken, Arme (Curl, Pushdown), Rumpf. Nutzer macht Rudern zweimal vor der Brust. */
  const mk = (names, extra) => sess(dat(), names.map((n) => ex(n)), extra);
  test('verschiedene Blöcke: der Block von X rückt direkt vor den Block von Y', () => {
    const r = lerne(PLAN(), [mk(['Rudern', 'Brustmaschine']), mk(['Rudern', 'Brustmaschine']), mk(['Rudern', 'Brustmaschine'])]);
    expect(r.plan.blocks.map((b) => b.grp)).toEqual(['Rücken', 'Brust', 'Arme', 'Rumpf']);
    expect(plain(r.aenderungen)).toEqual([{ typ: 'reihenfolge', uebung: 'Rudern', vor: 'Brustmaschine' }]);
  });
  test('einmal, zweimal oder früher anders herum: nichts (2.31.0: erst nach 3 in Folge)', () => {
    expect(lerne(PLAN(), [mk(['Brustmaschine', 'Rudern']), mk(['Rudern', 'Brustmaschine'])]).plan).toBeNull();
    expect(lerne(PLAN(), [mk(['Rudern', 'Brustmaschine']), mk(['Rudern', 'Brustmaschine'])]).plan).toBeNull();
    expect(lerne(PLAN(), [mk(['Rudern', 'Brustmaschine']), mk(['Brustmaschine', 'Rudern']), mk(['Rudern', 'Brustmaschine']), mk(['Rudern', 'Brustmaschine'])]).plan).toBeNull();
    expect(lerne(PLAN(), [mk(['Rudern', 'Brustmaschine'])]).plan).toBeNull();
  });
  test('gleiche Variante: X rückt in der Variante direkt vor Y', () => {
    const r = lerne(PLAN(), [mk(['Pushdown', 'Curl']), mk(['Pushdown', 'Curl']), mk(['Pushdown', 'Curl'])]);
    expect(r.plan.blocks[2].rotate[0]).toEqual(['Pushdown', 'Curl']);
  });
  test('fester Zyklus: nichts lernen', () => {
    const p = PLAN({ cycle: { name: 'Z', days: [{ name: 'A', pick: {} }] } });
    expect(lerne(p, [mk(['Rudern', 'Brustmaschine']), mk(['Rudern', 'Brustmaschine'])]).plan).toBeNull();
  });
  test('mehrere Übungen vorgezogen: eine Übernahme, keine Kette', () => {
    const r = lerne(PLAN(), [mk(['Rückenstrecker', 'Brustmaschine', 'Rudern']), mk(['Rückenstrecker', 'Brustmaschine', 'Rudern']), mk(['Rückenstrecker', 'Brustmaschine', 'Rudern'])]);
    expect(r.plan.blocks[0].grp).toBe('Rumpf');
    expect(r.aenderungen.length).toBeGreaterThanOrEqual(1);
  });
  test('Paare zählen als eine Stelle: das zweite Glied lernt keine eigene Reihenfolge', () => {
    const p = () => sess(dat(), [ex('Curl', { ss: 'Pushdown' }), ex('Pushdown', { ss: 'Curl' }), ex('Brustmaschine')]);
    const r = lerne(PLAN({ supersets: [['Curl', 'Pushdown']] }), [p(), p(), p()]);
    expect(plain(r.aenderungen)).toEqual([{ typ: 'reihenfolge', uebung: 'Curl', vor: 'Brustmaschine' }]);
    expect(r.plan.blocks[0].grp).toBe('Arme');
  });
});

test.describe('Vorschläge (2.31.0)', () => {
  const mk = (names) => sess(dat(), names.map((n) => ex(n)));
  test('Reihenfolge und Paar ändern den Plan nicht selbst; uebernimm wendet einen Vorschlag an', () => {
    const plan = PLAN();
    const r = lerneRoh(plan, [mk(['Rudern', 'Brustmaschine']), mk(['Rudern', 'Brustmaschine']), mk(['Rudern', 'Brustmaschine'])]);
    expect(r.plan).toBeNull();
    expect(r.vorschlaege.map(kurz)).toEqual([{ typ: 'reihenfolge', uebung: 'Rudern', vor: 'Brustmaschine' }]);
    const p2 = L.uebernimm(plan, r.vorschlaege[0], 5);
    expect(p2.blocks.map((b) => b.grp)).toEqual(['Rücken', 'Brust', 'Arme', 'Rumpf']);
    expect(plan.blocks[0].grp).toBe('Brust');                                     /* Original unverändert */
    expect(p2.lernLog[0]).toMatchObject({ uebung: 'Rudern', feld: 'reihenfolge', neu: 'Brustmaschine' });
    /* „Nein“: abgelehnt, kommt nicht wieder */
    const p3 = PLAN(); L.neinDazu(p3, r.vorschlaege, 5);
    expect(lerneRoh(p3, [mk(['Rudern', 'Brustmaschine']), mk(['Rudern', 'Brustmaschine']), mk(['Rudern', 'Brustmaschine'])]).vorschlaege).toEqual([]);
  });
});

test.describe('Paare', () => {
  const p = (a, b, swapped) => sess(dat(), swapped ? [ex(b, { ss: a }), ex(a, { ss: b })] : [ex(a, { ss: b }), ex(b, { ss: a })]);
  const nop = (names) => sess(dat(), names.map((n) => ex(n)));
  test('zweimal als Paar (A, B) und nicht im Plan → aufnehmen, aus supersetsNo entfernen', () => {
    const r = lerne(PLAN({ supersetsNo: [['Pushdown', 'Curl']] }), [p('Curl', 'Pushdown'), p('Curl', 'Pushdown')]);
    expect(r.plan.supersets).toEqual([['Curl', 'Pushdown']]); expect(r.plan.supersetsNo).toEqual([]);
    expect(plain(r.aenderungen)).toEqual([{ typ: 'paar', aktion: 'neu', a: 'Curl', b: 'Pushdown' }]);
  });
  test('einmal als Paar: nichts; Übung schon in anderem Paar: nichts; Myo (seit 2.31.0): wird gepaart', () => {
    expect(lerne(PLAN(), [nop(['Curl', 'Pushdown']), p('Curl', 'Pushdown')]).plan).toBeNull();
    expect(lerne(PLAN({ supersets: [['Curl', 'Rudern']] }), [p('Curl', 'Pushdown'), p('Curl', 'Pushdown')]).plan).toBeNull();
    expect(lerne(PLAN(), [p('Curl', 'Seitheben'), p('Curl', 'Seitheben')]).plan.supersets).toEqual([['Curl', 'Seitheben']]);
  });
  test('Plan-Paar zweimal getrennt gemacht → entfernen; einmal → bleibt', () => {
    const plan = () => PLAN({ supersets: [['Curl', 'Pushdown']] });
    let r = lerne(plan(), [nop(['Curl', 'Pushdown']), nop(['Curl', 'Pushdown'])]);
    expect(r.plan.supersets).toEqual([]); expect(r.aenderungen[0]).toMatchObject({ typ: 'paar', aktion: 'weg' });
    expect(lerne(plan(), [p('Curl', 'Pushdown'), nop(['Curl', 'Pushdown'])]).plan).toBeNull();
    expect(lerne(plan(), [nop(['Curl']), nop(['Curl', 'Pushdown'])]).plan).toBeNull();               /* Partner fehlte früher: kein gemeinsames Auftreten */
  });
  test('getauschte Reihenfolge zweimal → Paar im Plan umdrehen (TF-7: die Planstelle legt die Grundreihenfolge fest)', () => {
    const armePD = () => PLAN({ blocks: [{ grp: 'Brust', rotate: [['Brustmaschine']] }, { grp: 'Arme', rotate: [['Pushdown', 'Curl']] }], supersets: [['Pushdown', 'Curl']] });   /* im Plan steht Pushdown vor Curl */
    const r = lerne(armePD(), [p('Curl', 'Pushdown'), p('Curl', 'Pushdown')]);
    expect(r.plan.supersets).toEqual([['Curl', 'Pushdown']]);
    expect(r.plan.supersetsOrd).toEqual([['Curl', 'Pushdown']]);                                  /* gelernt: Curl vorn, gegen die Planstelle */
    expect(r.aenderungen[0]).toMatchObject({ typ: 'paar', aktion: 'dreh', a: 'Curl', b: 'Pushdown' });
    expect(lerne(PLAN({ supersets: [['Curl', 'Pushdown']] }), [p('Curl', 'Pushdown'), p('Curl', 'Pushdown')]).plan).toBeNull();
    /* schon gelernt getauscht: gleiche Einheiten ändern nichts mehr */
    expect(lerne(r.plan, [p('Curl', 'Pushdown'), p('Curl', 'Pushdown')]).plan).toBeNull();
  });
  test('TF-7: Plan-Paar, dessen erster Eintrag im Plan später steht, lernt nichts, wenn die Einheiten nach Plan liefen', () => {
    /* Plan: Rücken (Pulldown, Rudern), Brust (Brustmaschine); Paar [Brustmaschine, Pulldown]. Wie vor Paket TF sitzt das Paar an der früheren Stelle, Pulldown zuerst. */
    const plan = () => PLAN({ catalog: { ...KAT(), Pulldown: { grp: 'Rücken', sets: 2, warm: 0 } }, blocks: [{ grp: 'Rücken', rotate: [['Pulldown', 'Rudern']] }, { grp: 'Brust', rotate: [['Brustmaschine']] }], supersets: [['Brustmaschine', 'Pulldown']] });
    const nachPlan = () => sess(dat(), [ex('Pulldown', { ss: 'Brustmaschine' }), ex('Brustmaschine', { ss: 'Pulldown' }), ex('Rudern')]);
    expect(lerne(plan(), [nachPlan(), nachPlan()]).plan).toBeNull();
    /* Nutzer tauscht das Paar zweimal (Brustmaschine zuerst): gelernt, jetzt zählt diese Reihenfolge */
    const getauscht = () => sess(dat(), [ex('Brustmaschine', { ss: 'Pulldown' }), ex('Pulldown', { ss: 'Brustmaschine' }), ex('Rudern')]);
    const g = lerne(plan(), [getauscht(), getauscht()]);
    expect(g.aenderungen.filter((a) => a.typ === 'paar')).toEqual([{ typ: 'paar', aktion: 'dreh', a: 'Brustmaschine', b: 'Pulldown' }]);
    expect(g.plan.supersetsOrd).toEqual([['Brustmaschine', 'Pulldown']]);
    expect(L.paarErst(g.plan, 'Pulldown', 'Brustmaschine')).toBe('Brustmaschine');
    expect(L.paarErst(plan(), 'Brustmaschine', 'Pulldown')).toBe('Pulldown');
  });
});

test.describe('Nachprüfung (TF-12)', () => {
  const p = (a, b) => sess(dat(), [ex(a, { ss: b }), ex(b, { ss: a })]);
  const nop = (names) => sess(dat(), names.map((n) => ex(n)));
  test('TF-12: abgelehntes Paar gilt in beiden Reihenfolgen (neu und weg), dreh bleibt gerichtet', () => {
    const neu = lerne(PLAN(), [p('Curl', 'Pushdown'), p('Curl', 'Pushdown')]);
    expect(neu.aenderungen[0]).toMatchObject({ typ: 'paar', aktion: 'neu', a: 'Curl', b: 'Pushdown' });
    const pl = PLAN(); L.neinDazu(pl, neu.aenderungen, 5);
    expect(lerne(pl, [p('Pushdown', 'Curl'), p('Pushdown', 'Curl')]).plan).toBeNull();          /* andere Reihenfolge: bleibt abgelehnt */
    const pw = PLAN({ supersets: [['Curl', 'Pushdown']] });
    const weg = lerne(pw, [nop(['Curl', 'Pushdown']), nop(['Curl', 'Pushdown'])]);
    expect(weg.aenderungen[0]).toMatchObject({ typ: 'paar', aktion: 'weg' });
    const pw2 = PLAN({ supersets: [['Pushdown', 'Curl']], lernNein: [{ uebung: 'Curl + Pushdown', feld: 'paar', wert: 'weg', t: 1 }] });
    expect(lerne(pw2, [nop(['Curl', 'Pushdown']), nop(['Curl', 'Pushdown'])]).plan).toBeNull();
  });
});

test.describe('Befunde der Abnahme (TF-2, TF-3, TF-4, TF-6)', () => {
  const drei = [[50, 10], [50, 10], [45, 10]];
  test('TF-2: nur aus der jüngsten Einheit der Übung (Nachtragen mit früherem Datum lernt nichts)', () => {
    const a = sess('2026-11-01', [einBrust({ arb: drei })]);
    const neuer = sess('2026-11-03', [einBrust()]);                                    /* jüngste Einheit folgt dem Standard (2 Sätze) */
    const nachgetragen = sess('2026-10-30', [einBrust({ arb: drei })]); nachgetragen.n = 99;   /* höhere Nummer, aber früheres Datum */
    const a2 = sess('2026-10-28', [einBrust({ arb: drei })]);
    expect(lerne(PLAN(), [a2, neuer, nachgetragen], nachgetragen).plan).toBeNull();
    /* Gegenprobe: ohne spätere Einheit wird gelernt */
    expect(lerne(PLAN(), [a2, nachgetragen], nachgetragen).plan.catalog.Brustmaschine.sets).toBe(3);
    /* gleiches Datum: die höhere Nummer gilt als später */
    const g1 = sess('2026-11-05', [einBrust({ arb: drei })]), g2 = sess('2026-11-05', [einBrust({ arb: drei })]), g3 = sess('2026-11-05', [einBrust()]);
    expect(lerne(PLAN(), [a, g1, g2, g3], g2).plan).toBeNull();                        /* g3 (höhere Nummer, gleiches Datum) ist jünger */
    expect(lerne(PLAN(), [a, g1, g2], g2).plan.catalog.Brustmaschine.sets).toBe(3);
    /* eine spätere Einheit, in der die Übung übersprungen wurde, zählt nicht */
    const sp = sess('2026-11-09', [einBrust({ skipped: true })]);
    expect(lerne(PLAN(), [a, g1, sp], g1).plan.catalog.Brustmaschine.sets).toBe(3);
  });
  test('TF-2: gleiche Regel für Reihenfolge und Paare', () => {
    const mk = (d, names) => sess(d, names.map((n) => ex(n)));
    const a0 = mk('2026-10-28', ['Rudern', 'Brustmaschine']), a = mk('2026-11-01', ['Rudern', 'Brustmaschine']), b = mk('2026-11-05', ['Rudern', 'Brustmaschine']), spaeter = mk('2026-11-09', ['Brustmaschine', 'Rudern']);
    expect(lerne(PLAN(), [a0, a, b], b).plan.blocks[0].grp).toBe('Rücken');
    expect(lerne(PLAN(), [a0, a, b, spaeter], b).plan).toBeNull();
    const pp = (d, swap) => sess(d, [ex('Curl', { ss: 'Pushdown' }), ex('Pushdown', { ss: 'Curl' })]);
    const p1 = pp('2026-11-01'), p2 = pp('2026-11-05'), p3 = sess('2026-11-09', [ex('Curl'), ex('Pushdown')]);
    expect(lerne(PLAN(), [p1, p2], p2).plan.supersets).toEqual([['Curl', 'Pushdown']]);
    expect(lerne(PLAN(), [p1, p2, p3], p2).plan).toBeNull();
  });
  test('TF-3: Aufwärmsätze zählen nach den Zeilen beim Abschließen (e.wz), nicht nach abgehakten', () => {
    const P1 = () => { const p = PLAN(); p.catalog.Brustmaschine.warm = 1; return p; };
    const leer = () => { const e = einBrust({ warm: 0 }); e.wz = 1; return sess(dat(), [e]); };          /* Zeile war da, wurde nicht ausgefüllt */
    expect(L.form(leer().ex[0], KAT()).warm).toBe(1);
    expect(lerne(P1(), [leer(), leer()]).plan).toBeNull();
    /* von Hand gelöschte Zeile: wz 0 → gelernt */
    const weg = () => { const e = einBrust({ warm: 0 }); e.wz = 0; return sess(dat(), [e]); };
    expect(lerne(P1(), [weg(), weg()]).plan.catalog.Brustmaschine.warm).toBe(0);
    /* hinzugefügte Zeile, nicht abgehakt: wz 2 */
    const mehr = () => { const e = einBrust({ warm: 1 }); e.wz = 2; return sess(dat(), [e]); };
    expect(lerne(P1(), [mehr(), mehr()]).plan.catalog.Brustmaschine.warm).toBe(2);
    /* ohne wz (alte Einheit): gespeicherte Aufwärmsätze, wie bisher */
    expect(L.form(einBrust({ warm: 2 }), KAT()).warm).toBe(2);
  });
  test('TF-4: abgelehnte Werte (lernNein) werden nicht wieder gelernt; neinDazu, neinFrei, Grenze 50', () => {
    const a = sess('2026-11-01', [einBrust({ arb: drei })]), b = sess('2026-11-05', [einBrust({ arb: drei })]);
    const r = lerne(PLAN(), [a, b]);
    const p2 = JSON.parse(JSON.stringify(r.plan)); p2.catalog.Brustmaschine.sets = 2;
    expect(plain(L.neinVon(r.aenderungen[0]))).toEqual({ uebung: 'Brustmaschine', feld: 'sets', wert: 3 });
    L.neinDazu(p2, r.aenderungen, 77);
    expect(p2.lernNein).toEqual([{ uebung: 'Brustmaschine', feld: 'sets', wert: 3, t: 77 }]);
    expect(lerne(p2, [a, b]).plan).toBeNull();                                          /* gesperrt */
    L.neinDazu(p2, r.aenderungen, 78); expect(p2.lernNein).toHaveLength(1);              /* keine Doppelten */
    const c = sess('2026-11-01', [einBrust({ arb: [[50, 10], [50, 10], [45, 10], [40, 10]] })]), d = sess('2026-11-05', [einBrust({ arb: [[50, 10], [50, 10], [45, 10], [40, 10]] })]);
    expect(lerne(p2, [c, d]).plan.catalog.Brustmaschine.sets).toBe(4);                  /* anderer Wert bleibt erlaubt */
    L.neinFrei(p2, 'Brustmaschine', 'warm'); expect(p2.lernNein).toHaveLength(1);
    L.neinFrei(p2, 'Brustmaschine', 'sets'); expect(p2.lernNein).toBeUndefined();
    expect(lerne(p2, [a, b]).plan.catalog.Brustmaschine.sets).toBe(3);                  /* wieder erlaubt */
    const voll = PLAN(); voll.lernNein = Array.from({ length: 50 }, (_, i) => ({ uebung: 'x' + i, feld: 'sets', wert: 1, t: i }));
    L.neinDazu(voll, r.aenderungen, 5); expect(voll.lernNein).toHaveLength(50); expect(voll.lernNein[0].uebung).toBe('Brustmaschine');
    /* Drop, Reihenfolge und Paar: gleiche Sperre */
    const dr = () => sess(dat(), [einBrust({ arb: [[50, 10], [50, 10, [[40, 8]]]] })]);
    const pd = PLAN({ lernNein: [{ uebung: 'Brustmaschine', feld: 'drop', wert: '1/letzter', t: 1 }] });
    expect(lerne(pd, [dr(), dr()]).plan).toBeNull();
    const rf = () => sess(dat(), [ex('Rudern'), ex('Brustmaschine')]);
    expect(lerne(PLAN({ lernNein: [{ uebung: 'Rudern', feld: 'reihenfolge', wert: 'Brustmaschine', t: 1 }] }), [rf(), rf()]).plan).toBeNull();
    const pp = () => sess(dat(), [ex('Curl', { ss: 'Pushdown' }), ex('Pushdown', { ss: 'Curl' })]);
    expect(lerne(PLAN({ lernNein: [{ uebung: 'Curl + Pushdown', feld: 'paar', wert: 'neu', t: 1 }] }), [pp(), pp()]).plan).toBeNull();
  });
  test('TF-6: Reihenfolge ändert die Variante, die in beiden Einheiten benutzt wurde; verschiedene Varianten: nichts', () => {
    const plan = () => PLAN({ catalog: { ...KAT(), A: { grp: 'Rücken', sets: 2, warm: 0 }, B: { grp: 'Rücken', sets: 2, warm: 0 }, C: { grp: 'Rücken', sets: 2, warm: 0 } },
      blocks: [{ grp: 'Rücken', rotate: [['A', 'C'], ['A', 'B', 'C']] }] });
    const mk = (v, names) => sess(dat(), names.map((n) => ex(n)), { variants: { 'Rücken': [v] } });
    const r = lerne(plan(), [mk(1, ['C', 'A', 'B']), mk(1, ['C', 'A', 'B']), mk(1, ['C', 'A', 'B'])]);
    expect(r.plan.blocks[0].rotate).toEqual([['A', 'C'], ['C', 'A', 'B']]);                 /* benutzt war Variante 1 */
    const r0 = lerne(plan(), [mk(0, ['C', 'A']), mk(0, ['C', 'A']), mk(0, ['C', 'A'])]);
    expect(r0.plan.blocks[0].rotate).toEqual([['C', 'A'], ['A', 'B', 'C']]);
    expect(lerne(plan(), [mk(0, ['C', 'A']), mk(0, ['C', 'A']), mk(1, ['C', 'A', 'B'])]).plan).toBeNull();     /* verschiedene Varianten */
    /* ohne s.variants (alte Einheiten): wie bisher die erste Variante mit beiden */
    const alt = () => sess(dat(), ['C', 'A'].map((n) => ex(n)));
    expect(lerne(plan(), [alt(), alt(), alt()]).plan.blocks[0].rotate[0]).toEqual(['C', 'A']);
  });
});

test.describe('Belegt und Skip (2.31.0)', () => {
  const mk = (names, belegt = []) => sess(dat(), names.map((n) => ({ ...ex(n), ...(belegt.includes(n) ? { belegt: true } : {}) })));
  test('„Belegt“ zählt nicht als abweichende Reihenfolge: weder in dieser noch in früheren Einheiten', () => {
    const R = ['Rudern', 'Brustmaschine'];
    expect(lerneRoh(PLAN(), [mk(R), mk(R), mk(R, ['Brustmaschine'])]).vorschlaege).toEqual([]);
    expect(lerneRoh(PLAN(), [mk(R), mk(R, ['Brustmaschine']), mk(R)]).vorschlaege).toEqual([]);
    /* die Einheit mit „Belegt“ wird übersprungen: R, R, (belegt), R = drei echte in Folge */
    expect(lerneRoh(PLAN(), [mk(R), mk(R), mk(R, ['Brustmaschine']), mk(R)]).vorschlaege.map(kurz)).toEqual([{ typ: 'reihenfolge', uebung: 'Rudern', vor: 'Brustmaschine' }]);
  });
});

test('2.42.0: Satzfolge (e.zq) lehrt nichts: Drops und Aufwärmsätze der Übung bleiben', () => {
  const plan = PLAN(); plan.catalog.Pushdown = { grp: 'Arme', sets: 1, warm: 1, drop: 3 };
  const zq = () => ({ ...ex('Pushdown', { arb: [[20, 10], [20, 9]] }), zq: true, zk: 'a|b', wz: 0 });
  const a = sess(dat(), [zq()]), b = sess(dat(), [zq()]);
  const r = lerne(plan, [a, b], b);
  expect(plain(r.plan ? r.plan.catalog.Pushdown : plan.catalog.Pushdown)).toEqual({ grp: 'Arme', sets: 1, warm: 1, drop: 3 });
  expect(r.aenderungen.filter((x) => x.uebung === 'Pushdown' && x.typ !== 'reihenfolge')).toEqual([]);
  expect(L.form(zq(), plan.catalog)).toBeNull();
});
