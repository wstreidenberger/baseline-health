/* Paket Stufen-Auto: BL.tlStufen (src/core/84-tl-stufen.js), Abschnitt 9.1 des Plans (docs/PLAN-STUFEN-AUTO.md). Ohne Browser, nur synthetische Daten
   (die Fixtures tragen des Nutzers echte Gerätewerte aus get_training, Stand 22.11.2026). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ctx = { console, JSON, Date, Math, Object };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(['src/core/00-head.js', 'src/core/84-tl-saetze.js', 'src/core/84-tl-stufen.js'].map(read).join('\n'), ctx, { filename: 'tlstufen-vm.js' });
const St = ctx.BL.tlStufen;
const plain = (x) => JSON.parse(JSON.stringify(x));

/* Bausteine: ein Satz ist eine Zahl (getippt, ohne tg = Altbestand) oder ein Objekt */
let nr = 0;
const set = (s) => (typeof s === 'number' ? { tag: '1', kg: s, reps: 10, done: true } : { tag: '1', reps: 10, done: true, ...s });
const sess = (name, sets, extra = {}) => { nr++; return { id: `s${nr}`, n: nr, date: `2026-10-${String((nr % 28) + 1).padStart(2, '0')}`, finished: true, ex: [{ grp: 'Rücken', name, sets: sets.map(set) }], ...extra }; };
const verlauf = (name, listen) => listen.map((l) => sess(name, l));
const PLAN = (cat = {}, extra = {}) => ({ catalog: cat, blocks: [], ...extra });
const opt = (name, plan, sessions) => St.optionen({ name, plan, sessions });
const schaetzeAus = (name, sessions, plan = PLAN({ [name]: { grp: 'Rücken' } })) => St.schaetze(St.werte(St.schluessel(name, plan.catalog), sessions, plan.catalog, []), { fest: [] });

/* des Nutzers echte Werte */
const PULLDOWN = verlauf('Pulldown eng', [[61, 68], [68, 75], [75, 81.5], [75, 81.5], [61, 68, 75]]);
const KABELZUG = verlauf('Facepull', [[9.1, 11.3], [9.1, 11.3, 14.7], [11.3, 14.7, 18.1], [14.7, 18.1, 21.5], [18.1, 21.5, 24.9], [21.5, 24.9, 28.3], [24.9, 28.3, 31.8], [28.3, 31.8]]);
const TRIZEPS = verlauf('Trizeps Pushdown Seil', [[9.1, 11.3], [11.3, 14.7], [14.7, 18.1], [14.7, 18.1], [9.1, 11.3, 14.7]]);
const BUTTERFLY = verlauf('Butterfly', [[40.5, 45], [45, 49.5], [49.5, 54], [54, 63], [49.5, 54, 63]]);
const BEINSTRECKER = verlauf('Beinstrecker', [[59, 63], [59, 63]]);

test.describe('Fixtures mit des Nutzers echten Werten (GL-2)', () => {
  test('ein Wert aus nur einer Einheit neben unregelmäßigem Abstand (9,1 am Kabelzug) ist erst Kandidat', () => {
    const e = schaetzeAus('Facepull', [...verlauf('Facepull', [[9.1]]), ...KABELZUG.slice(2)]);
    expect(e.ausreisser).toContain(9.1); expect(e.liste).not.toContain(9.1);
  });
  test('Pulldown 61 · 68 · 75 · 81,5: Liste, nächste Stufe 88,5, kein 82', () => {
    const e = schaetzeAus('Pulldown eng', PULLDOWN);
    expect(e.form).toBe('liste');
    expect(e.oben.nach).toBe(81.5);
    expect(e.oben.vorschlag).toBe(88.5);
    expect(e.liste).not.toContain(82); expect(e.liste).not.toContain(82.5);
    expect(e.liste.slice(0, 5)).toEqual([40, 47, 54, 61, 68]);   /* drei Stufen nach unten mit dem untersten Abstand 7 */
  });
  test('Kabelzug (acht Werte): Liste, kein Schritt unter 2 kg, nächste 35,2', () => {
    const e = schaetzeAus('Facepull', KABELZUG);
    expect(e.form).toBe('liste');
    expect(e.oben.vorschlag).toBeGreaterThanOrEqual(35.2); expect(e.oben.vorschlag).toBeLessThanOrEqual(35.3);
    const l = e.liste; for (let i = 1; i < l.length; i++) expect(l[i] - l[i - 1]).toBeGreaterThan(2);
    expect(e.liste.filter((v) => v <= 31.8)).toContain(9.1);
  });
  test('Kabel Trizeps 9,1 · 11,3 · 14,7 · 18,1: Liste, nächste 21,5', () => {
    const e = schaetzeAus('Trizeps Pushdown Seil', TRIZEPS);
    expect(e.form).toBe('liste'); expect(e.oben.vorschlag).toBe(21.5);
  });
  test('Butterfly 40,5 · 45 · 49,5 · 54 · 63: gleich, Schritt 4,5, enthält 58,5, aber nicht 37,5 / 41 / 47,5', () => {
    const e = schaetzeAus('Butterfly', BUTTERFLY);
    expect(e.form).toBe('gleich'); expect(e.schritt).toBe(4.5);
    expect(e.liste).toContain(58.5); expect(e.liste).toContain(63); expect(e.liste).not.toContain(47.5);
    expect(e.liste).not.toContain(37.5); expect(e.liste).not.toContain(41);
    expect(e.oben.vorschlag).toBe(67.5);
  });
  test('Rastertoleranz: ein um 0,3 kg abweichendes Plattengewicht (54,3 statt 54) bleibt im 4,5-kg-Raster (Toleranz max(0,3; 1 %))', () => {
    const e = schaetzeAus('Butterfly', verlauf('Butterfly', [[40.5, 45], [45, 49.5], [49.5, 54.3], [54.3, 63], [49.5, 54.3, 63]]));
    expect(e.form).toBe('gleich'); expect(e.schritt).toBe(4.5);
  });
  test('Abdeckung: 10 · 12,5 · 30 passen formal auf ein 2,5-Raster, treffen aber nur 3 von 9 Rasterpunkten (unter 50 %): Liste, nicht gleichmäßig', () => {
    const e = schaetzeAus('Facepull', verlauf('Facepull', [[10, 12.5], [10, 12.5, 30], [12.5, 30]]));
    expect(e.form).toBe('liste');
    expect(e.liste).not.toContain(15); expect(e.liste).not.toContain(20);
  });
  test('Beinstrecker 59 · 63: Sicherheit 1, nächste 67', () => {
    const e = schaetzeAus('Beinstrecker', BEINSTRECKER);
    expect(e.sicherheit).toBe(1); expect(e.oben.vorschlag).toBe(67);
  });
});

test.describe('Abdeckung (GL-2)', () => {
  test('40 · 60 · 80 getippt: Liste, kein 45 / 50', () => {
    const e = schaetzeAus('X', verlauf('X', [[40, 60], [60, 80], [40, 80]]));
    expect(e.form).toBe('liste'); expect(e.liste).not.toContain(45); expect(e.liste).not.toContain(50); expect(e.oben.vorschlag).toBe(100);
  });
  test('40 · 45 · 50 · 60: gleich mit 55', () => {
    const e = schaetzeAus('X', verlauf('X', [[40, 45], [45, 50], [50, 60], [40, 60]]));
    expect(e.form).toBe('gleich'); expect(e.schritt).toBe(5); expect(e.liste).toContain(55);
  });
  test('Raster nur durch Feinheit (zu wenig Punkte belegt) wird nicht gewählt', () => {
    /* 40 · 50 · 70: Abstände 10 und 20, g = 10 hätte 60 unbelegt: 3 von 4 Punkten belegt reicht; g = 10 bleibt gültig, aber nie g = 5 (kein beobachteter Abstand) */
    const e = schaetzeAus('X', verlauf('X', [[40, 50], [50, 70], [40, 70]]));
    expect(e.schritt).toBe(10); expect(e.liste).not.toContain(45);
  });
});

test.describe('Beleg statt Vorschlag (GL-3)', () => {
  const kat = { Butterfly: { grp: 'Brust' } };
  const plan = PLAN(kat);
  const tgSatz = (kg, tg) => ({ kg, tg: { kg: tg } });
  test('übernommener Vorschlag abseits der Stufen (37,5) in 3 Einheiten: keine Stufe, steht in ausreisser', () => {
    const s = [...verlauf('Butterfly', [[40.5, 45], [45, 49.5], [49.5, 54], [54, 63]]), ...[0, 1, 2].map(() => sess('Butterfly', [tgSatz(37.5, 37.5), tgSatz(41, 41)]))];
    const e = St.schaetze(St.werte('Butterfly', s, kat, []), { fest: [] });
    expect(e.liste).not.toContain(37.5); expect(e.liste).not.toContain(41);
    expect(e.ausreisser).toEqual([37.5, 41]);
  });
  test('getippter Wert auf dem Raster in 1 Einheit zählt sofort', () => {
    const s = [...verlauf('Butterfly', [[40.5, 45], [45, 49.5], [49.5, 54], [54, 63]]), sess('Butterfly', [58.5])];
    const w = St.werte('Butterfly', s, kat, []);
    const e = St.schaetze(w, { fest: [] });
    expect(e.liste).toContain(58.5); expect(e.ausreisser).not.toContain(58.5);
    expect(w.find((x) => x.kg === 58.5).beleg).toBe(1);
  });
  test('getippter Wert daneben (47): in 1 Einheit Kandidat, in 2 Einheiten Stufe', () => {
    const basis = verlauf('Butterfly', [[40.5, 45], [45, 49.5], [49.5, 54], [54, 63]]);
    const eine = St.schaetze(St.werte('Butterfly', [...basis, sess('Butterfly', [47])], kat, []), { fest: [] });
    expect(eine.liste).not.toContain(47); expect(eine.ausreisser).toContain(47);
    const zwei = St.schaetze(St.werte('Butterfly', [...basis, sess('Butterfly', [47]), sess('Butterfly', [47])], kat, []), { fest: [] });
    expect(zwei.liste).toContain(47);
  });
  test('Satz ohne tg ist Beleg; Drop gleich tg.drops[k].kg ist keiner; Mini-Satz und Aufwärmsatz zählen nicht', () => {
    const w = St.werte('Butterfly', [sess('Butterfly', [{ kg: 50, tg: { kg: 50, drops: [{ kg: 40 }] }, drops: [{ kg: 40, reps: 8 }] }, { kg: 30, mini: true }, { tag: 'W', kg: 20 }, 55])], kat, []);
    const by = (k) => w.find((x) => x.kg === k);
    expect(by(55).beleg).toBe(1);              /* ohne tg: Beleg (Altbestand) */
    expect(by(50).beleg).toBe(0);              /* gleich dem Ziel: kein Beleg */
    expect(by(40).beleg).toBe(0);              /* Drop gleich dem Ziel-Drop */
    expect(by(30)).toBeUndefined(); expect(by(20)).toBeUndefined();
  });
  test('Drop ohne Ziel ist Beleg', () => {
    const w = St.werte('Butterfly', [sess('Butterfly', [{ kg: 50, tg: { kg: 50 }, drops: [{ kg: 40, reps: 8 }] }])], kat, []);
    expect(w.find((x) => x.kg === 40).beleg).toBe(1);
  });
  test('fake, fremd, quick und Homegym zählen nicht', () => {
    const s = [sess('Butterfly', [50], { fake: true }), sess('Butterfly', [51], { fremd: true }), sess('Butterfly', [52], { quick: true }), sess('Butterfly', [53], { loc: 'home' }), sess('Butterfly', [54])];
    expect(St.werte('Butterfly', s, kat, []).map((x) => x.kg)).toEqual([54]);
  });
});

test.describe('Sicherheit (GL-5)', () => {
  test('ein Hauptsatz-Wert plus ein Drop-Wert (24,9 und 18,1): keine Schätzung', () => {
    const s = [sess('Aufrechtes Rudern Kabel', [{ kg: 24.9, drops: [{ kg: 18.1, reps: 8 }] }])];
    const e = schaetzeAus('Aufrechtes Rudern Kabel', s);
    expect(e.sicherheit).toBe(0); expect(e.liste).toBeNull();
  });
  test('Stufen 0 bis 3', () => {
    expect(schaetzeAus('X', verlauf('X', [[50]])).sicherheit).toBe(0);
    expect(schaetzeAus('X', verlauf('X', [[50, 55]])).sicherheit).toBe(1);              /* zwei Hauptsatz-Werte aus einer Einheit */
    expect(schaetzeAus('X', verlauf('X', [[50, 55, 60]])).sicherheit).toBe(1);          /* alles aus einer Einheit */
    expect(schaetzeAus('X', verlauf('X', [[50, 55], [55, 60]])).sicherheit).toBe(2);    /* drei Werte, zwei Einheiten */
    expect(schaetzeAus('X', verlauf('X', [[40, 45], [45, 50], [50, 60], [40, 60]])).sicherheit).toBe(3);   /* gleich, vier Werte, vier Einheiten */
  });
  test('Schritt bei Sicherheit 1 höchstens 10 kg', () => {
    const e = schaetzeAus('X', verlauf('X', [[20, 80]]));
    expect(e.sicherheit).toBe(1); expect(e.schritt).toBe(10);
  });
});

test.describe('Rangfolge in optionen (GL-4)', () => {
  const stackOptsRef = (c) => { const ad = c.addon || [0], o = {}; c.stack.forEach((k) => ad.forEach((a) => { o[Math.round((k + a) * 100) / 100] = 1; })); return Object.keys(o).map(Number).sort((a, b) => a - b); };
  test('stack ist bit-gleich zu stackOpts, mit addon', () => {
    const c = { grp: 'Arme', stack: [2.3, 4.5, 6.8, 9.1, 11.3, 14.7], addon: [0, 1.1, 2.3] };
    expect(opt('K', PLAN({ K: c }), []).liste).toEqual(stackOptsRef(c));
    expect(opt('K', PLAN({ K: { ...c, addon: undefined } }), []).liste).toEqual(stackOptsRef({ ...c, addon: undefined }));
  });
  test('step mit stufenQ: liste null (das Modul rechnet wie bisher)', () => {
    const o = opt('X', PLAN({ X: { step: 5, base: 10, max: 100, stufenQ: 'hand' } }), verlauf('X', [[40, 45], [45, 50, 55]]));
    expect(o.liste).toBeNull(); expect(o.quelle).toBe('raster');
  });
  test('Vorgabe 2,5 mit getippten 40 · 45 · 50 · 55 in 3 Einheiten: geschätzt, Schritt 5', () => {
    const o = opt('X', PLAN({ X: { grp: 'Brust', step: 2.5 } }), verlauf('X', [[40, 45], [45, 50], [50, 55]]));
    expect(o.quelle).toBe('geschaetzt'); expect(o.schritt).toBe(5); expect(o.liste).not.toContain(47.5);
  });
  test('Vorgabe mit Sicherheit 1: bleibt Vorgabe', () => {
    const o = opt('X', PLAN({ X: { step: 2.5 } }), verlauf('X', [[40, 45]]));
    expect(o.quelle).toBe('vorgabe'); expect(o.liste).toBeNull();
  });
  test('nichts im Plan: Schätzung ab Sicherheit 1, sonst 2,5-kg-Raster (liste null)', () => {
    expect(opt('X', PLAN({ X: {} }), verlauf('X', [[40, 45]])).quelle).toBe('geschaetzt');
    expect(opt('X', PLAN({ X: {} }), verlauf('X', [[40]])).liste).toBeNull();
  });
});

test.describe('Gerätegruppe (GL-6)', () => {
  const kat = { 'Facepull': { grp: 'Arme', stufenG: 'Kabelzug' }, 'Bizeps Curl Kabel': { grp: 'Arme', stufenG: 'Kabelzug' }, 'Hammer Curl': { grp: 'Arme', kind: 'db' } };
  const plan = PLAN(kat);
  test('zwei Übungen mit gleichem stufenG: Werte gemischt, eine Liste für beide', () => {
    const s = [sess('Facepull', [9.1, 11.3]), sess('Bizeps Curl Kabel', [11.3, 14.7]), sess('Facepull', [14.7, 18.1]), sess('Bizeps Curl Kabel', [18.1])];
    expect(St.mitglieder('Kabelzug', kat).sort()).toEqual(['Bizeps Curl Kabel', 'Facepull']);
    const a = opt('Facepull', plan, s), b = opt('Bizeps Curl Kabel', plan, s);
    expect(a.quelle).toBe('geschaetzt'); expect(a.liste).toEqual(b.liste); expect(a.liste).toContain(11.3);
  });
  test('setze schreibt alle Mitglieder; Beitritt übernimmt die Stufen der Gruppe', () => {
    const p = St.setze(plan, ['Facepull', 'Bizeps Curl Kabel'], { stack: [5, 10, 15] }, 'hand', 1);
    expect(p.catalog['Facepull'].stack).toEqual([5, 10, 15]); expect(p.catalog['Bizeps Curl Kabel'].stack).toEqual([5, 10, 15]); expect(p.catalog['Bizeps Curl Kabel'].stufenQ).toBe('hand');
    const p2 = St.gruppe({ ...p, catalog: { ...p.catalog, 'Rudern Kabel': { grp: 'Rücken', stack: [1, 2] } } }, ['Rudern Kabel'], 'Kabelzug', 2);
    expect(p2.catalog['Rudern Kabel'].stack).toEqual([5, 10, 15]); expect(p2.catalog['Rudern Kabel'].stufenG).toBe('Kabelzug');
    expect(p2.stufen.g['Kabelzug'].log[0].vorher).toBeTruthy();
  });
  test('hat die Gruppe keine Stufen, gelten die der Übung für alle', () => {
    const p = St.gruppe(PLAN({ 'A': { stack: [5, 10] }, 'B': {} }), ['A', 'B'], 'Gerät', 1);
    expect(p.catalog.B.stack).toEqual([5, 10]); expect(p.catalog.A.stufenG).toBe('Gerät');
  });
  test('eine Frage für die Gruppe', () => {
    const s = [sess('Facepull', [9.1, 11.3]), sess('Bizeps Curl Kabel', [11.3, 14.7]), sess('Facepull', [14.7, 18.1])];
    const akt = { ...sess('Facepull', [18.1]), ex: [{ name: 'Facepull', sets: [set(18.1)] }, { name: 'Bizeps Curl Kabel', sets: [set(18.1)] }] };
    const r = St.nach({ plan, sessions: [...s, akt], aktuell: akt, jetzt: 5 });
    expect(r.frage).toBeTruthy(); expect(r.frage.schluessel).toBe('Kabelzug');
    expect(Object.keys(r.plan.stufen.g)).toEqual(['Kabelzug']);
  });
});

test.describe('Freie Gewichte (GL-11)', () => {
  test('Kurzhantel Seitheben und Langhantel Rudern ohne kind: keine Schätzung, keine Frage; Trizeps Pushdown SZ wird geschätzt', () => {
    const kat = { 'Kurzhantel Seitheben': { grp: 'Schulter' }, 'Langhantel Rudern': { grp: 'Rücken' }, 'Trizeps Pushdown SZ': { grp: 'Arme' }, 'Hammer Curl': { grp: 'Arme', kind: 'db' } };
    const plan = PLAN(kat), v = [[8, 10], [10, 12], [12, 14]];
    ['Kurzhantel Seitheben', 'Langhantel Rudern', 'Hammer Curl'].forEach((n) => { const o = opt(n, plan, verlauf(n, v)); expect(o.liste).toBeNull(); expect(o.quelle).toBe('frei'); expect(St.frei(n, kat)).toBe(true); });
    expect(opt('Trizeps Pushdown SZ', plan, verlauf('Trizeps Pushdown SZ', v)).quelle).toBe('geschaetzt');
    const akt = verlauf('Kurzhantel Seitheben', [[14]])[0];
    expect(St.nach({ plan, sessions: [...verlauf('Kurzhantel Seitheben', v), akt], aktuell: akt, jetzt: 1 }).frage).toBeNull();
  });
});

test.describe('fest und nein', () => {
  test('fest erweitert die Liste, nein entfernt einen Wert', () => {
    const plan = PLAN({ K: { stack: [5, 10, 15] } }, { stufen: { g: { K: { fest: [12.5], nein: [10] } } } });
    expect(opt('K', plan, []).liste).toEqual([5, 12.5, 15]);
  });
  test('Raster mit fest: Punkte von base bis max plus fest', () => {
    const plan = PLAN({ R: { step: 5, base: 10, max: 30, stufenQ: 'hand' } }, { stufen: { g: { R: { fest: [12.5] } } } });
    expect(opt('R', plan, []).liste).toEqual([10, 12.5, 15, 20, 25, 30]);
  });
  test('nein-Werte zählen nicht als Beobachtung', () => {
    const s = verlauf('X', [[37.5, 40, 45]]);
    expect(St.werte('X', s, { X: {} }, [37.5]).map((x) => x.kg)).toEqual([40, 45]);
  });
});

test.describe('nach: stille Änderungen und Frage', () => {
  const stackPlan = (extra = {}) => PLAN({ K: { grp: 'Arme', stack: [10, 20, 30, 40], stufenQ: 'hand' } }, extra);
  test('Art max: Wert über max auf dem Raster hebt max still an', () => {
    const plan = PLAN({ R: { grp: 'Brust', step: 5, base: 10, max: 60, stufenQ: 'hand' } });
    const akt = sess('R', [65]);
    const r = St.nach({ plan, sessions: [akt], aktuell: akt, jetzt: 7 });
    expect(r.aenderungen).toEqual([{ art: 'max', schluessel: 'R', name: 'R', kg: 65 }]);
    expect(r.plan.catalog.R.max).toBe(65); expect(r.plan.stufen.g.R.log[0]).toMatchObject({ q: 'auto', art: 'max', sid: akt.id, kg: 65 });
  });
  test('Art dazu: getippter Wert neben den Stufen erst in der zweiten Einheit', () => {
    const plan = stackPlan();
    const s1 = sess('K', [25]);
    expect(St.nach({ plan, sessions: [s1], aktuell: s1, jetzt: 1 }).aenderungen).toEqual([]);
    const s2 = sess('K', [25]);
    const r = St.nach({ plan, sessions: [s1, s2], aktuell: s2, jetzt: 2 });
    expect(r.aenderungen).toEqual([{ art: 'dazu', schluessel: 'K', name: 'K', kg: 25 }]);
    expect(r.plan.stufen.g.K.fest).toEqual([25]);
    expect(opt('K', r.plan, []).liste).toEqual([10, 20, 25, 30, 40]);
  });
  test('Eine Frage nur bei unsicherem oben, nur einmal je nach, höchstens eine je Einheit', () => {
    const kat = { A: { grp: 'Brust' }, B: { grp: 'Rücken' } }, plan = PLAN(kat);
    const hist = [...verlauf('A', [[40, 45], [45, 50]]), ...verlauf('B', [[30, 35], [35, 40]])];
    const akt = { id: 'sx', n: 99, date: '2026-11-01', finished: true, ex: [{ name: 'A', sets: [set(50)] }, { name: 'B', sets: [set(40)] }] };
    const r = St.nach({ plan, sessions: [...hist, akt], aktuell: akt, jetzt: 3 });
    expect(r.frage).toMatchObject({ schluessel: 'A', nach: 50, vorschlag: 55 });
    expect(Object.keys(r.plan.stufen.g)).toEqual(['A']);
    /* zweites Mal für dasselbe nach: A wird nicht noch einmal gefragt (B ist erst jetzt an der Reihe: höchstens eine Frage je Einheit) */
    const r2 = St.nach({ plan: r.plan, sessions: [...hist, akt], aktuell: akt, jetzt: 4 });
    expect(r2.frage.schluessel).toBe('B');
    expect(St.nach({ plan: r2.plan, sessions: [...hist, akt], aktuell: akt, jetzt: 5 }).frage).toBeNull();
    /* Ziel liegt nicht über dem höchsten Wert (Topsatz unter dem Höchstwert): keine Frage */
    const akt2 = { id: 'sy', n: 100, date: '2026-11-02', finished: true, ex: [{ name: 'A', sets: [set(45)] }] };
    expect(St.nach({ plan, sessions: [...hist, akt2], aktuell: akt2, jetzt: 5 }).frage).toBeNull();
  });
  test('Topsatz am oberen Ende des Wdh-Bereichs hat Vorrang', () => {
    const kat = { A: { grp: 'Brust' }, B: { grp: 'Rücken' } }, plan = PLAN(kat);
    const hist = [...verlauf('A', [[40, 45], [45, 50]]), ...verlauf('B', [[30, 35], [35, 40]])];
    const akt = { id: 'sx', n: 99, date: '2026-11-01', finished: true, ex: [{ name: 'A', sets: [{ ...set(50), reps: 8 }] }, { name: 'B', sets: [{ ...set(40), reps: 12 }] }] };
    const r = St.nach({ plan, sessions: [...hist, akt], aktuell: akt, jetzt: 3, bereich: () => ({ a: 8, b: 12 }) });
    expect(r.frage.schluessel).toBe('B');
  });
  test('fragen:false, still, spaeter 2, fremd, deload, Homegym, eingetragene Stufen: keine Frage', () => {
    const base = () => { const hist = verlauf('A', [[40, 45], [45, 50]]); const akt = { id: 'sx', n: 99, date: '2026-11-01', finished: true, ex: [{ name: 'A', sets: [set(50)] }] }; return { hist, akt }; };
    const run = (plan, ex = {}) => { const { hist, akt } = base(); Object.assign(akt, ex); return St.nach({ plan, sessions: [...hist, akt], aktuell: akt, jetzt: 1 }).frage; };
    const K = { A: { grp: 'Brust' } };
    expect(run(PLAN(K))).toBeTruthy();
    expect(run(PLAN(K, { stufen: { fragen: false } }))).toBeNull();
    expect(run(PLAN(K, { stufen: { g: { A: { still: true } } } }))).toBeNull();
    expect(run(PLAN(K, { stufen: { g: { A: { spaeter: 2 } } } }))).toBeNull();
    expect(run(PLAN(K), { fremd: true })).toBeNull();
    expect(run(PLAN(K), { deload: true })).toBeNull();
    expect(run(PLAN(K), { loc: 'home' })).toBeNull();
    expect(run(PLAN({ A: { grp: 'Brust', stack: [40, 45, 50, 55] } }))).toBeNull();
  });
  test('Form gleich mit Sicherheit 3: es wird nicht nach der nächsten Stufe gefragt', () => {
    const hist = verlauf('X', [[40, 45], [45, 50], [50, 60], [40, 60]]), plan = PLAN({ X: { grp: 'Brust' } });
    const akt = { id: 'sx', n: 99, date: '2026-11-01', finished: true, ex: [{ name: 'X', sets: [set(60)] }] };
    expect(St.nach({ plan, sessions: [...hist, akt], aktuell: akt, jetzt: 1 }).frage).toBeNull();
  });
  test('offen: gültig, solange der Wert nicht belegt ist', () => {
    const kat = { A: { grp: 'Brust' } }, plan = PLAN(kat), hist = verlauf('A', [[40, 45], [45, 50]]);
    const akt = { id: 'sx', n: 99, date: '2026-11-01', finished: true, ex: [{ name: 'A', sets: [set(50)] }] };
    const r = St.nach({ plan, sessions: [...hist, akt], aktuell: akt, jetzt: 3 });
    expect(St.offen(r.plan, [...hist, akt]).map((x) => x.schluessel)).toEqual(['A']);
    expect(St.offen(r.plan, [...hist, akt, sess('A', [57.5])])).toEqual([]);   /* inzwischen belegt, nach ist nicht mehr der höchste Wert */
  });
});

test.describe('antwort, setze, zurueck, zurueckEinheit', () => {
  const kat = { A: { grp: 'Brust' } }, hist = verlauf('A', [[40, 45], [45, 50]]);
  const akt = { id: 'sx', n: 99, date: '2026-11-01', finished: true, ex: [{ name: 'A', sets: [set(50)] }] };
  const gefragt = () => St.nach({ plan: PLAN(kat), sessions: [...hist, akt], aktuell: akt, jetzt: 3 }).plan;
  test('antwort legt den Wert in fest; zu kleiner Wert wird abgelehnt; „weiß nicht“ merkt nur gefragt', () => {
    const p = gefragt();
    expect(St.antwort(p, 'A', 50, 4)).toBeNull(); expect(St.antwort(p, 'A', 49, 4)).toBeNull();
    const a = St.antwort(p, 'A', 56, 4);
    expect(a.stufen.g.A.fest).toEqual([56]); expect(a.stufen.g.A.gefragt.offen).toBe(false); expect(a.stufen.g.A.log[0]).toMatchObject({ q: 'frage', kg: 56 });
    const w = St.antwort(p, 'A', null, 4);
    expect(w.stufen.g.A.fest).toBeUndefined(); expect(w.stufen.g.A.gefragt.offen).toBe(false);
    expect(opt('A', a, [...hist, akt]).liste).toContain(56);
  });
  test('spaeter zählt, still setzt Ruhe', () => {
    const p = gefragt();
    expect(St.spaeter(p, 'A').stufen.g.A.spaeter).toBe(1);
    expect(St.still(p, 'A').stufen.g.A.still).toBe(true);
    expect(St.fragenAus(p, true).stufen.fragen).toBe(false);
  });
  test('log höchstens 3; zurueck stellt genau den Stand davor her', () => {
    let p = PLAN({ A: { grp: 'Brust', stack: [10, 20] } });
    const stufen = [[10, 20, 30], [10, 25], [5, 10], [7, 14, 21]];
    stufen.forEach((s, i) => { p = St.setze(p, ['A'], { stack: s }, 'hand', i + 1); });
    expect(p.stufen.g.A.log.length).toBe(3); expect(p.stufen.g.A.log[0].t).toBe(4);
    const z = St.zurueck(p, 'A');
    expect(z.catalog.A.stack).toEqual([5, 10]); expect(z.stufen.g.A.log.length).toBe(2);
    expect(St.zurueck(PLAN({ A: {} }), 'A')).toBeNull();
    const e = St.setze(PLAN({ A: { stack: [1, 2] } }), ['A'], null, 'hand', 1);
    expect(e.catalog.A.stack).toBeUndefined(); expect(St.zurueck(e, 'A').catalog.A.stack).toEqual([1, 2]);
  });
  test('zurueckEinheit nimmt nur Änderungen dieser Einheit zurück und streicht die offene Frage (GL-9)', () => {
    let p = PLAN({ R: { step: 5, base: 10, max: 60, stufenQ: 'hand' }, K: { stack: [10, 20, 30], stufenQ: 'hand' } });
    p = St.setze(p, ['R'], { max: 65 }, 'auto', 5, 'sA', 'max'); p.stufen.g.R.log[0].kg = 65;
    p = St.setze(p, ['K'], { fest: [25] }, 'auto', 6, 'sB', 'dazu'); p.stufen.g.K.log[0].kg = 25;
    const a = St.zurueckEinheit(p, 'sA');
    expect(a.catalog.R.max).toBe(60); expect(a.stufen.g.K.fest).toEqual([25]);
    const b = St.zurueckEinheit(p, 'sB');
    expect(b.catalog.R.max).toBe(65); expect(b.stufen.g.K.fest).toBeUndefined();
    expect(St.zurueckEinheit(p, 'sZ')).toBeNull();
    const q = St.zurueckEinheit(gefragt(), 'sx'); expect(q.stufen.g.A.gefragt.offen).toBe(false);
  });
});

test.describe('lies (GL-14)', () => {
  test('Liste, Raster, Text, Dubletten, Grenzen', () => {
    expect(plain(St.lies({ stufen: [5, 10, 15, 20] }))).toMatchObject({ step: 5, base: 5, max: 20 });
    expect(plain(St.lies({ stufen: [5, 10, 17] })).stack).toEqual([5, 10, 17]);
    expect(St.lies({ stufen: [5, 10, 15, 20] }, { liste: true }).stack).toEqual([5, 10, 15, 20]);
    expect(plain(St.lies({ von: 4.5, bis: 81, schritt: 4.5 }))).toMatchObject({ step: 4.5, base: 4.5, max: 81 });
    expect(St.lies('5 10 15 22,5 30').stack).toEqual([5, 10, 15, 22.5, 30]);
    expect(St.lies('5,10,15').step).toBe(5);
    expect(St.lies({ stufen: [5, 5, 10, 10, 20] }).stack).toEqual([5, 10, 20]);
    expect(St.lies({ stufen: [5] }).fehler).toBe('zahl');
    expect(St.lies({ stufen: [5, 0, 10] }).fehler).toBe('zahl');
    expect(St.lies({ stufen: [5, 1000] }).fehler).toBe('zahl');
    expect(St.lies({ von: 10, bis: 5, schritt: 2 }).fehler).toBe('zahl');
    expect(St.lies({ von: 0, bis: 100, schritt: 0 }).fehler).toBe('zahl');
    expect(St.lies({ von: 0, bis: 1000, schritt: 1 }).fehler).toBe('zahl');
    expect(St.lies({ stufen: Array.from({ length: 61 }, (_, i) => i + 1) }).fehler).toBe('zahl');
  });
  test('Pfund: immer stack, jede Stufe auf 0,1 kg gerundet (45,4 statt 45,36)', () => {
    const r = St.lies({ stufen: [5, 10, 15, 100], einheit: 'lb' });
    expect(r.stack).toEqual([2.3, 4.5, 6.8, 45.4]); expect(r.warn).toContain('lb'); expect(r.step).toBeUndefined();
    const g = St.lies({ von: 10, bis: 100, schritt: 10, einheit: 'lb' });
    expect(g.stack.length).toBe(10); expect(g.stack[9]).toBe(45.4); expect(g.step).toBeUndefined();
    expect(St.lies({ von: 1, bis: 100, schritt: 1, einheit: 'lb' }).fehler).toBe('lb');
  });
  test('zusatz wird addon; Raster mit zusatz wird zur Liste', () => {
    expect(St.lies({ stufen: [5, 10, 20], zusatz: [2.5] }).addon).toEqual([2.5]);
    const r = St.lies({ von: 5, bis: 20, schritt: 5, zusatz: [2.5] });
    expect(r.stack).toEqual([5, 10, 15, 20]); expect(r.addon).toEqual([2.5]);
  });
});

test.describe('Größe (GL-15)', () => {
  test('60 Geräte mit vollem log und 60 Stufen: unter 100 KB', () => {
    const kat = {}; for (let i = 0; i < 60; i++) kat['Gerät ' + i] = { grp: 'Brust', stack: Array.from({ length: 60 }, (_, k) => k + 1), stufenQ: 'hand' };
    let p = PLAN(kat);
    for (let i = 0; i < 60; i++) for (let r = 0; r < 5; r++) { p = St.setze(p, ['Gerät ' + i], { stack: Array.from({ length: 60 }, (_, k) => k + 1 + r) }, 'hand', r + 1); p = St.setze(p, ['Gerät ' + i], { fest: Array.from({ length: 70 }, (_, k) => 100 + k + r) }, 'frage', r + 1); }
    expect(p.stufen.g['Gerät 0'].log.length).toBe(3); expect(p.stufen.g['Gerät 0'].fest.length).toBeLessThanOrEqual(60);
    expect(JSON.stringify(p.stufen).length + JSON.stringify(p.catalog).length).toBeLessThan(100000);
  });
  test('Einträge ohne Katalog-Eintrag fallen weg, wenn es mehr als Katalog plus 20 gibt', () => {
    let p = PLAN({ A: { stack: [1, 2] } });
    p.stufen = { g: {} }; for (let i = 0; i < 40; i++) p.stufen.g['alt' + i] = { fest: [i + 1], log: [{ t: i, q: 'hand', vorher: {} }] };
    p = St.setze(p, ['A'], { fest: [3] }, 'frage', 99);
    expect(Object.keys(p.stufen.g).length).toBeLessThanOrEqual(21); expect(p.stufen.g.A).toBeTruthy();
  });
});

test('Eingaben bleiben unverändert, Ergebnis ist reines JSON', () => {
  const plan = PLAN({ A: { grp: 'Brust' } }), s = verlauf('A', [[40, 45], [45, 50]]), akt = { id: 'sx', n: 99, ex: [{ name: 'A', sets: [set(50)] }] };
  const a = JSON.stringify([plan, s, akt]);
  const r = St.nach({ plan, sessions: [...s, akt], aktuell: akt, jetzt: 1 });
  St.optionen({ name: 'A', plan, sessions: s }); St.setze(plan, ['A'], { stack: [1, 2] }, 'hand', 1); St.antwort(r.plan, 'A', 60, 2);
  expect(JSON.stringify([plan, s, akt])).toBe(a);
  expect(JSON.parse(JSON.stringify(r.plan))).toEqual(r.plan);
});

test.describe('Gruppe zurücknehmen (ST-3)', () => {
  const kat = () => ({ Latzug: { grp: 'Rücken', stack: [10, 20, 30], stufenQ: 'hand' }, Rudern: { grp: 'Rücken', stack: [5, 15, 25, 35], stufenQ: 'coach' } });
  test('nach „Gleiches Gerät wie“ stellt die Rücknahme die eigenen Stufen beider Übungen wieder her und löst die Gruppe', () => {
    const p0 = PLAN(kat());
    const p1 = plain(St.gruppe(p0, ['Rudern', 'Latzug'], 'Latzug', 10));
    expect(p1.catalog.Rudern.stufenG).toBe('Latzug'); expect(p1.catalog.Rudern.stack).toEqual(p1.catalog.Latzug.stack);
    const p2 = plain(St.zurueck(p1, 'Latzug'));
    expect(p2.catalog.Rudern).toEqual(p0.catalog.Rudern); expect(p2.catalog.Latzug).toEqual(p0.catalog.Latzug);
    expect(p2.catalog.Rudern.stufenG).toBeUndefined(); expect(p2.catalog.Latzug.stufenG).toBeUndefined();
  });
  test('„Eigenes Gerät“ ist zurücknehmbar (Eintrag unter dem eigenen Schlüssel) und holt die Übung in die Gruppe zurück', () => {
    const p1 = plain(St.gruppe(PLAN(kat()), ['Rudern', 'Latzug'], 'Latzug', 10));
    const p2 = plain(St.gruppe(p1, ['Rudern'], null, 20));
    expect(p2.catalog.Rudern.stufenG).toBeUndefined();
    const p3 = plain(St.zurueck(p2, 'Rudern'));
    expect(p3.catalog.Rudern.stufenG).toBe('Latzug'); expect(p3.catalog.Rudern.stack).toEqual(p1.catalog.Rudern.stack);
    expect(St.zurueck(p3, 'Rudern')).toBeNull();                         /* der Eintrag unter dem Gruppenschlüssel ist ebenfalls weg, nichts doppelt */
    const p4 = plain(St.zurueck(p3, 'Latzug'));                         /* die Gruppe selbst lässt sich noch auflösen */
    expect(p4.catalog.Rudern.stack).toEqual([5, 15, 25, 35]);
  });
});

test.describe('Pulldown eng + mittel als ein Gerät (ST-4)', () => {
  /* des Nutzers Werte: 61 und 75 je in vier Einheiten, 68 und 81,5 je in einer (am Gerät: 61 · 68 · 75 · 81,5) */
  const S = (n, kgs, i) => ({ id: 'g' + i, n: i, date: '2026-11-0' + i, finished: true, ex: [{ name: n, sets: kgs.map((k) => ({ tag: '1', kg: k, reps: 8, done: true })) }] });
  const ss = [S('Pulldown eng', [75], 1), S('Pulldown mittel', [61], 2), S('Pulldown eng', [75, 81.5], 3), S('Pulldown mittel', [61, 68], 4), S('Pulldown eng', [75], 5), S('Pulldown mittel', [61], 6), S('Pulldown eng', [75], 7), S('Pulldown mittel', [61], 8)];
  const kat = { 'Pulldown eng': { grp: 'R', stufenG: 'Pulldown' }, 'Pulldown mittel': { grp: 'R', stufenG: 'Pulldown' } };
  test('68 und 81,5 bleiben Stufen, es entsteht keine nie belegte 85', () => {
    const o = St.optionen({ name: 'Pulldown eng', plan: PLAN(kat), sessions: ss });
    expect(o.quelle).toBe('geschaetzt');
    for (const v of [61, 68, 75, 81.5]) expect(o.liste).toContain(v);
    expect(o.liste).not.toContain(85); expect(o.liste).not.toContain(82);
    expect(o.ausreisser).toEqual([]);
    expect(o.oben.nach).toBe(81.5);
  });
});

test.describe('Vorgabe gegen Schätzung nach oben (ST-12)', () => {
  const nach = (o, top) => o.liste.find((v) => v > top + 0.05);
  test('(a) 45/50 getippt und Antwort 55 auf die Frage: die Stufe nach 50 ist 55, auch bei Vorgabe 2,5', () => {
    const plan = PLAN({ X: { grp: 'Brust', step: 2.5 } }, { stufen: { g: { X: { fest: [55] } } } });
    const o = opt('X', plan, verlauf('X', [[45, 50], [45, 50]]));
    expect(o.quelle).toBe('geschaetzt'); expect(nach(o, 50)).toBe(55);
  });
  test('(b) 40 · 45 · 50 getippt, Plan step 2,5 ohne Herkunft: nächstes Ziel nach 50 ist 55, nicht 52,5', () => {
    const o = opt('X', PLAN({ X: { grp: 'Brust', step: 2.5 } }), verlauf('X', [[40, 45], [45, 50], [40, 50]]));
    expect(o.quelle).toBe('geschaetzt'); expect(nach(o, 50)).toBe(55); expect(o.liste).not.toContain(52.5);
  });
});
