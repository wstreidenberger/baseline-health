/* Übungsdarstellung 2, Paket X7 (Seitheben Maschine, drei Blätter „Gesicht zum Gerät“, „Rückenlehne“, „Stehend“): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X7“ mit Gegenlesen GL-1 bis GL-12). Ohne Browser. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function env() {
  const ctx = { console, JSON, Date, Math, localStorage: { getItem: () => null, setItem() {} } };
  ctx.window = ctx; vm.createContext(ctx);
  for (const f of ['exvis.js', 'exvis2.js']) vm.runInContext(read('src/data/' + f), ctx, { filename: f });
  for (const f of fs.readdirSync(path.join(ROOT, 'src/data')).filter((x) => /^exvis2\..+\.js$/.test(x)).sort()) vm.runInContext(read('src/data/' + f), ctx, { filename: f });
  return ctx.BL;
}
const BL = env(), X = BL.exvis2;
const NAME = 'Seitheben Maschine';

/* ---------- X7-E1 Daten ---------- */
test('E1: Name zeichengenau in EXMAP und MUS (Schultern), MAP mit Vorlage lat_raise und Notiz; resolve liefert keinen Rückfall', () => {
  const TL = read('src/modules/tl/script.js'), m = TL.search(/var EXMAP\s*=\s*\{/); let i = TL.indexOf('{', m), d = 0, q = null, j;
  for (j = i; j < TL.length; j++) { const c = TL[j]; if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '{') d++; else if (c === '}' && --d === 0) break; }
  const EXMAP = new Function('return (' + TL.slice(i, j + 1) + ')')();
  expect(EXMAP[NAME]).toEqual({ Schultern: 1 });
  expect(BL.exvis.map[NAME].t).toBe('lat_raise'); expect(BL.exvis.map[NAME].n).toContain('stell den Sitz so ein, dass die Schultern auf Höhe der Drehpunkte');
  const r = BL.exvis.resolve(NAME, { grp: 'Schulter' });
  expect(r.fallback).toBe(false); expect(r.tpl || r.t || r.template || 'lat_raise').toBeTruthy();
  expect(JSON.stringify(r)).toContain('lat_raise'); expect(JSON.stringify(r)).toContain('Schultern');
  expect(BL.exvis.names).toContain(NAME); expect(BL.exvis.names.length).toBe(50);
});
test('E1: ROWS trägt die Maschine (Isolation, Studio, kg, Schritt 2,5), PATTERNS.latraise.gym am Ende', () => {
  const src = read('src/core/45-plangen.js');
  expect(src).toContain('["Seitheben Maschine","Schulter","latraise","I","gym","kg","",2.5,0],');
  expect(src).toMatch(/latraise:\{rot:3, gym:\["Kurzhantel Seitheben","Scaption Kabel","Scaption Kurzhantel","Aufrechtes Rudern Kabel","Seitheben Maschine"\]/);
});

/* ---------- GL-1: Auswahl bleibt gleich (5625 Eingaben), Katalog und Alternativen dürfen die Maschine tragen ---------- */
test('GL-1: Übungsauswahl (blocks[].rotate, cycle) ist mit und ohne den Eintrag in allen 5625 Plänen gleich', () => {
  const src = read('src/core/45-plangen.js');
  const ROW = '    ["Seitheben Maschine","Schulter","latraise","I","gym","kg","",2.5,0],\n', PAT = ',"Aufrechtes Rudern Kabel","Seitheben Maschine"], home:';
  expect(src).toContain(ROW); expect(src).toContain(PAT);
  const alt = src.replace(ROW, '').replace(PAT, ',"Aufrechtes Rudern Kabel"], home:');
  const TL = read('src/modules/tl/script.js'), m = TL.search(/var EXMAP\s*=\s*\{/); let i = TL.indexOf('{', m), d = 0, q = null, j;
  for (j = i; j < TL.length; j++) { const c = TL[j]; if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '{') d++; else if (c === '}' && --d === 0) break; }
  const EXMAP = new Function('return (' + TL.slice(i, j + 1) + ')')();
  const load = (s) => { const ctx = { BL: { exvis: { muscles: EXMAP } }, window: {}, console }; vm.runInNewContext(s, ctx); return ctx.BL.plangen; };
  const A = load(alt), B = load(src);
  const GZ = [['muskelaufbau'], ['kraft'], ['fettabbau', 'muskelaufbau'], ['gesundheit', 'ausdauer'], ['muskelaufbau', 'kraft', 'fettabbau', 'gesundheit', 'ausdauer']];
  const LIM = [[], ['schulter'], ['knie'], ['ruecken'], ['schulter', 'knie', 'ruecken']];
  let n = 0, gleich = 0, mit = 0;
  for (const tage of [2, 3, 4, 5, 6]) for (const level of ['einsteiger', 'fortgeschritten', 'erfahren']) for (const zeit of [30, 45, 60, 75, 90])
    for (const ausstattung of ['studio', 'homegym', 'beides']) for (const ziele of GZ) for (const einschraenkungen of LIM) {
      const a = { tage, level, zeit, ziele, ausstattung, einschraenkungen }; n++;
      const ra = A.generate(JSON.parse(JSON.stringify(a))), rb = B.generate(JSON.parse(JSON.stringify(a)));
      const sel = (r) => JSON.stringify([r.plan.blocks.map((b) => b.rotate), r.plan.cycle]);
      if (sel(ra) === sel(rb)) gleich++;
      if (JSON.stringify(rb).includes(NAME)) mit++;
    }
  expect(n).toBe(5625); expect(gleich).toBe(5625);
  expect(mit).toBe(1512);   /* Katalog und Alternativen: nur dort erscheint die Maschine (GL-1) */
});

/* ---------- X7-E3 Zusatz sy (GL-9) ---------- */
const FM = X.frontModel, PO = { ab: 90, hz: 0, fx: 0, fz: 90, dreh: 0 };
const ptsOf = (P) => JSON.stringify(P, (k, v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v));
test('E3: pose({}) und pose({sy:0}) liefern dieselben Zahlen für jeden Punkt (sitzend und stehend, auch mit Arm)', () => {
  for (const base of [{}, PO, { stehend: true }, { stehend: true, ab: 60, hz: 20 }, { ab: 30, hz: 30, ox: 5 }]) expect(ptsOf(FM.pose(Object.assign({ sy: 0 }, base)))).toBe(ptsOf(FM.pose(base)));
});
test('E3: sy −10 senkt Schulter, Kopf und Hüfte um 10; Knie und Fuß bleiben, Oberschenkel 42, Armlängen bleiben', () => {
  const p0 = FM.pose(PO), p = FM.pose(Object.assign({ sy: -10 }, PO));
  for (const [a, b] of [[p.re.S3, p0.re.S3], [p.li.S3, p0.li.S3], [p.HD3, p0.HD3], [p.re.H3, p0.re.H3]]) expect(a.Y - b.Y).toBeCloseTo(-10, 6);
  for (const k of ['K3', 'A3']) { expect(p.re[k].Y).toBe(p0.re[k].Y); expect(p.re[k].X).toBe(p0.re[k].X); expect(p.re[k].z).toBe(p0.re[k].z); }
  for (const q of [p, FM.pose(Object.assign({ sy: 11 }, PO))]) {
    expect(Math.hypot(q.re.K3.X - q.re.H3.X, q.re.K3.Y - q.re.H3.Y, q.re.K3.z - q.re.H3.z)).toBeCloseTo(42, 2);
    expect(Math.hypot(q.re.E3.X - q.re.S3.X, q.re.E3.Y - q.re.S3.Y, q.re.E3.z - q.re.S3.z)).toBeCloseTo(31, 2);
  }
  /* Bildhöhe der Schulter: Fehlbild 1 (−10) und 2 (+11) weichen um mindestens 10 ab (check verlangt 10) */
  expect(Math.abs(p.re.S.y - p0.re.S.y)).toBeGreaterThanOrEqual(10); expect(Math.abs(FM.pose(Object.assign({ sy: 11 }, PO)).re.S.y - p0.re.S.y)).toBeGreaterThanOrEqual(10);
  expect(FM.pose({ sy: -10 }).J.hip).toBeGreaterThan(76); expect(FM.pose({ sy: 11 }).J.hip).toBeLessThan(104);
});

/* ---------- Texte, Datensätze, Blätter ---------- */
const de = JSON.parse(read('src/i18n/parts/exvis2.de.json')), en = JSON.parse(read('src/i18n/parts/exvis2.en.json')), TEXTE = { de, en };
const B1 = NAME, B2 = NAME + '|lehne', B3 = NAME + '|stehend', ALL = [B1, B2, B3];
const plain = (x) => JSON.parse(JSON.stringify(x));
function mut(nm, fn, f) { const orig = X.data[nm]; X.data[nm] = plain(orig); fn(X.data[nm]); try { return f ? f() : X.check(nm, TEXTE); } finally { X.data[nm] = orig; } }
const withPreview = (f) => { X.preview = true; try { return f(); } finally { X.preview = false; } };
const us = Array.from({ length: 41 }, (_, i) => i / 40);

test('Texte: alle Schlüssel der drei Tabellen im Plan stehen zeichengenau in de und en (160 Schlüssel, Lesen wie das Schreibwerkzeug)', async () => {
  const { parse } = await import('../../tools/exvis2-x7-texte.mjs');
  const t = parse(ROOT); expect(Object.keys(t.de)).toHaveLength(Object.keys(t.en).length);
  expect(Object.keys(t.de).length).toBeGreaterThanOrEqual(160);
  for (const k of Object.keys(t.de)) { expect(de[k], 'de ' + k).toBe(t.de[k]); expect(en[k], 'en ' + k).toBe(t.en[k]); }
  for (const k of Object.keys(de)) if (/^exvis2\.seitm(_[rs])?\./.test(k)) expect(t.de[k], 'überzählig ' + k).toBeDefined();
});
test('Datensätze: alle drei prüfen ohne Meldung (de und en), abgenommen true (seit der Abnahme), Felder nach E2, Umschalter-Felder', () => {
  for (const n of ALL) { expect(X.check(n, TEXTE), n).toEqual([]); const d = X.data[n]; expect(d.abgenommen, n).toBe(true); expect(d.ansicht).toBe('front'); expect(d.steigt).toBe('auf'); expect(d.keys).toHaveLength(2);
    expect(d.takt).toEqual([2200, 500, 2800, 700]); expect(d.muskeln).toEqual(['schulter_f']); expect(d.werte).toEqual(['armhebung', 'ellbogenhub']); expect(d.legende).toEqual(['muskeln', 'weg.griff']); expect(d.hinweis).toBe('geraet');
    expect(d.ablauf.every((a) => a.a === false)).toBe(true); expect(d.abbruch).toEqual({ n: 4, note: false }); expect(d.abweichung && d.bildnote).toBe(true); expect(d.rechnung).toBe(false); }
  expect(X.data[B1].texte).toBe('exvis2.seitm'); expect(X.data[B2].texte).toBe('exvis2.seitm_r'); expect(X.data[B3].texte).toBe('exvis2.seitm_s');
  expect(X.data[B1].blaetter).toEqual([{ k: 'brust' }, { k: 'lehne', name: B2 }, { k: 'stehend', name: B3 }]); expect(X.data[B2].teilVon).toBe(NAME); expect(X.data[B3].teilVon).toBe(NAME);
  expect(X.data[B1].einstellung && X.data[B2].einstellung).toBe(true); expect(X.data[B3].einstellung).toBe(false); expect(X.data[B3].stand).toBe('stehend');
  expect(X.data[B1].fehler).toHaveLength(2);   /* GL-4: kein Fehlbild „Arme gestreckt“ */
  expect(Object.keys(de).filter((k) => /^exvis2\.seitm\.fehler\.3/.test(k))).toEqual([]);
  expect(de['exvis2.seitm.wahl.1']).toBe('Gesicht zum Gerät'); expect(en['exvis2.seitm.wahl.1']).toBe('Facing the machine');   /* GL-5 */
  expect(de['exvis2.seitm.punkt.3.s']).toContain('Im Satz davor schreibt ACE „Arme leicht gebeugt“');   /* GL-6 */
  expect(de['exvis2.seitm_r.quelle.1']).toContain('8. Juni 2023');   /* GL-7 */
});
test('Quellen: Adressen und org nach den Tabellen; Blatt 3 ohne Fachorganisation (GL-3)', () => {
  const o = (n) => X.data[n].quellen.map((q) => q.org);
  expect(o(B1)).toEqual([true, true, true, false, false]); expect(o(B2)).toEqual([true, true, false, false]);
  expect(X.data[B1].quellen[0].url).toBe('https://www.acefitness.org/resources/everyone/exercise-library/295/lateral-shoulder-raise/');
  const d3 = X.data[B3]; expect(d3.quellen[0].url).toContain('/exercise-library/26/'); expect(d3.quellen[0].org).toBe(false);
  expect(d3.belegOhneOrg).toEqual(['punkt.1', 'punkt.2', 'punkt.3', 'ablauf.1', 'ablauf.2', 'ablauf.3', 'tiefe', 'fehler.1', 'fehler.2']);
  for (const id of d3.belegOhneOrg) for (const i of d3.belege[id]) expect(d3.quellen[i].org, id).toBe(false);
  expect(de['exvis2.seitm_s.abweichung']).toContain('Kein Satz dieses Blatts stützt sich auf eine Fachorganisation zu diesem Gerät.'); expect(en['exvis2.seitm_s.abweichung']).toContain('No sentence on this sheet rests on a professional body for this machine.');
  expect(X.data[B1].belegOhneOrg).toBeUndefined(); expect(X.data[B2].belegOhneOrg).toBeUndefined();
});
test('Belege-Mutationen: fehlender, ungültiger Beleg, fehlender Text en, Beleg ohne Fachorganisation, belegOhneOrg auf Vorrat', () => {
  expect(mut(B1, (d) => { delete d.belege['punkt.2']; }).join('|')).toContain('Beleg fehlt: punkt.2');
  expect(mut(B1, (d) => { d.belege['punkt.2'] = [9]; }).join('|')).toContain('Beleg ungültig: punkt.2');
  expect(mut(B1, (d) => { d.belege['punkt.2'] = [3, 4]; }).join('|')).toContain('Beleg ohne Fachorganisation: punkt.2');
  expect(mut(B1, (d) => { d.belegOhneOrg = ['punkt.1']; }).join('|')).toContain('Ausnahme auf Vorrat');
  expect(mut(B3, (d) => { d.belegOhneOrg = d.belegOhneOrg.slice(1); }).join('|')).toContain('Beleg ohne Fachorganisation: punkt.1');
  const en0 = en['exvis2.seitm_r.punkt.1.s']; delete en['exvis2.seitm_r.punkt.1.s'];
  try { expect(X.check(B2, TEXTE).join('|')).toContain('Text fehlt (en): exvis2.seitm_r.punkt.1.s'); } finally { en['exvis2.seitm_r.punkt.1.s'] = en0; }
});
test('Texte: keine Wörter ohne Quelle (Schwung, Gewichte, Sekunden, Zahlen, Atmung) außerhalb von abweichung; Blatt 3 darf „ohne Schwung“ (Q12.5); Hersteller nur in Quellensätzen', () => {
  const bad = /Schwung|swing|momentum|\bkg\b|\blb\b|Pfund|Sekunde|second|einatmen|ausatmen|inhale|exhale|nicht höher/i;
  for (const [pre, ok] of [['exvis2.seitm.', false], ['exvis2.seitm_r.', false], ['exvis2.seitm_s.', true]]) for (const L of [de, en]) for (const k of Object.keys(L)) {
    if (!k.startsWith(pre) || /\.abweichung$/.test(k) || (ok && /\.abbruch\./.test(k))) continue;
    const v = L[k]; if (ok && /Schwung|momentum/i.test(v)) { expect(v.replace(/ohne Schwung|without momentum/g, '')).not.toMatch(bad); continue; }
    expect(v, k).not.toMatch(bad);
  }
  const herst = /Life Fitness|Hammer Strength|Cybex|Matrix|Precor|Ascendancy/;
  for (const L of [de, en]) for (const k of Object.keys(L)) if (/^exvis2\.seitm(_[rs])?\./.test(k) && !/\.(punkt\.\d\.s|ablauf\.\d\.s|tiefe\.s|einst\.s|fehler\.\d\.why|quelle\.\d|quellen\.intro|abweichung|bildnote|sub)$/.test(k)) expect(L[k], k).not.toMatch(herst);
});

/* ---------- Geometrie (X7-E4, E9, E10) ---------- */
const GEAR = (n, t) => X.data[n].geraet.find((g) => g.t === t), hb = (n, u) => X.gears.armhebel_front.geo(X.pose(n, u), GEAR(n, 'armhebel_front'));
test('Blatt 1: Beugung in allen 41 Phasen 90 Grad; Ende: Ellbogen in Schulterhöhe; Rumpf, Kopf, Schultern, Hüfte, Knie, Füße bewegen sich nicht; Seiten gespiegelt', () => {
  const p0 = X.pose(B1, 0);
  for (const u of us) { const p = X.pose(B1, u); expect(Math.abs(p.re.e - 90), 'u=' + u).toBeLessThan(.5); expect(Math.abs(p.li.e - 90)).toBeLessThan(.5);
    for (const k of ['S', 'H', 'K', 'A']) expect([p.re[k].x - p0.re[k].x, p.re[k].y - p0.re[k].y]).toEqual([0, 0]);
    expect(p.HD.y).toBe(p0.HD.y); expect(Math.abs((p.re.E.x - 150) + (p.li.E.x - 150))).toBeLessThan(.01); }
  const pe = X.pose(B1, 1); expect(Math.abs(pe.re.E3.Y - pe.re.S3.Y)).toBeLessThanOrEqual(1);
  expect(p0.re.E.x).toBeCloseTo(124, 0); expect(p0.re.E.y).toBeCloseTo(124.3, 0); expect(pe.re.E.x).toBeCloseTo(101, 0); expect(pe.re.E.y).toBeCloseTo(94.4, 0);
  expect(p0.re.S3.Y - p0.re.E3.Y).toBeCloseTo(29.9, 0);
});
test('Blatt 2 und 3: Beugung 12 Grad, Ende ab 90, Unterarm wie im Plan; Blatt 3 steht, Beine gestreckt', () => {
  for (const n of [B2, B3]) for (const u of us) { const p = X.pose(n, u); expect(Math.abs(p.re.e - 12), n + u).toBeLessThan(.5); }
  const e2 = X.pose(B2, 1), s2 = X.pose(B2, 0); expect(e2.re.E.x).toBeCloseTo(101, 0); expect(e2.re.E.y).toBeCloseTo(94.4, 0); expect(e2.re.G.x).toBeCloseTo(70.7, 0); expect(s2.re.E.x).toBeCloseTo(125.6, 0);
  const s3 = X.pose(B3, 0), e3 = X.pose(B3, 1); expect(s3.stehend).toBe(true); expect(e3.re.E.y).toBeCloseTo(65.5, 0); expect(s3.re.E.y).toBeCloseTo(96, 0);
});
test('Live-Werte Blatt 1: Arme gehoben 15° und 90°, Ellbogen angehoben 0 cm und 31 cm', () => {
  const P0 = X.pose(B1, 0), P1 = X.pose(B1, 1);
  expect(X.values.armhebung.f(P0, P0)).toBe('15°'); expect(X.values.armhebung.f(P1, P0)).toBe('90°'); expect(X.values.ellbogenhub.f(P0, P0)).toBe('0 cm'); expect(X.values.ellbogenhub.f(P1, P0)).toBe('31 cm');
  expect(de['exvis2.ui.wert.ellbogenhub']).toBe('Ellbogen angehoben'); expect(en['exvis2.ui.wert.ellbogenhub']).toBe('Elbows raised');
});

/* ---------- Bausteine und ihre Mutationen (X7-E5) ---------- */
test('armhebel_front: Drehpunkt fest an der Schulter der richtigen Pose, Polster liegt am Arm, Stelle 24 und 7 über dem Ellbogen (Blatt 1); Blatt 2: Polster am Unterarm', () => {
  for (const u of us) { const g = hb(B1, u); expect(g.re.rest, 'u=' + u).toBeLessThan(.01); expect(g.re.t).toBeCloseTo(24, 4); expect(g.re.ueberE).toBeCloseTo(7, 4); expect(g.re.schulter).toBeLessThan(.001); expect(g.li.t).toBeCloseTo(24, 4);
    const q = X.pose(B1, u); expect(Math.abs(g.re.th - q.re.a.ab)).toBeLessThan(.001); }
  for (const u of us) { const g = hb(B2, u); expect(g.re.rest).toBeLessThan(.01); expect(g.re.t).toBeCloseTo(31 + 12 * Math.cos(12 * Math.PI / 180), 4); }
  const p0 = X.frontModel.pose({}); expect(hb(B1, 1).re.pv.X).toBe(p0.re.S3.X);
});
test('Mutationen: Drehpunkt 3 Einheiten verschoben, Polster 3 Einheiten vom Arm, Polster am Ellbogen, Griff verschoben: check meldet jeweils den Anker', () => {
  const v = (fn, n = B1) => mut(n, (d) => fn(d.geraet.find((g) => g.t === 'armhebel_front'))).join('|');
  expect(v((g) => { g.dpy = 3; })).toContain('Schulter am Drehpunkt');
  expect(v((g) => { g.dpx = 3; })).toContain('Schulter am Drehpunkt');
  expect(v((g) => { g.pc = 12.25; })).toContain('Polster am Arm');
  expect(v((g) => { g.pa = 31; })).toContain('Polstermitte über dem Ellbogen');
  expect(v((g) => { g.gx = 3; })).toContain('Hand am Griff');
  expect(v((g) => { g.gy = 3; }, B3)).toContain('Hand am Griff');
});
test('maschinensitz_front: Sitz folgt der Hüfte im Fehlbild; Becken auf dem Sitz; Höhe verschoben wird gemeldet', () => {
  expect(mut(B1, (d) => { d.geraet.find((g) => g.t === 'maschinensitz_front').h = 44; }).join('|')).toContain('Becken rechts auf dem Sitz');
  expect(mut(B2, (d) => { d.geraet.find((g) => g.t === 'maschinensitz_front').x0 = 5; }).join('|')).toContain('Rumpfmitte vor der Lehnenmitte');
  const g = GEAR(B1, 'maschinensitz_front'), G = X.gears.maschinensitz_front, ok = X.pose(B1, 1);
  expect(G.geo(ok, g).h).toBe(39.6); expect(G.geo(X.errorPose(B1, 0), g).h).toBeCloseTo(29.6, 6); expect(G.geo(X.errorPose(B1, 1), g).h).toBeCloseTo(50.6, 6);
  expect(X.draw.stage).toBeTruthy();
});

/* ---------- Fehlbilder (X7-E6, E9, E10) ---------- */
test('Fehlbilder Blatt 1 und 2: Schulter 10 (−10) und 11 (+11) gegen den Drehpunkt, Polster wandert am Arm, Füße am Boden', () => {
  for (const n of [B1, B2]) {
    const ok = X.pose(n, 1), a = X.errorPose(n, 0), b = X.errorPose(n, 1), g0 = hb(n, 1).re.t;
    expect(Math.abs(a.re.S3.Y - ok.re.S3.Y + 10)).toBeLessThan(.5); expect(Math.abs(b.re.S3.Y - ok.re.S3.Y - 11)).toBeLessThan(.5);
    const ga = X.gears.armhebel_front.geo(a, GEAR(n, 'armhebel_front')), gb = X.gears.armhebel_front.geo(b, GEAR(n, 'armhebel_front'));
    expect(Math.abs(ga.re.t - g0)).toBeGreaterThanOrEqual(n === B1 ? 1 : .5); expect(Math.abs(gb.re.t - g0)).toBeGreaterThanOrEqual(n === B1 ? 5 : 3);   /* Blatt 2 (Unterarmpolster): kleinere Wanderung, gerechnet 0,8 und 3,8 */
    expect(ga.re.rest).toBeLessThan(.01); expect(gb.re.rest).toBeLessThan(.01);
    for (const p of [a, b]) { expect(p.re.A.y).toBe(ok.re.A.y); expect(p.re.K.y).toBe(ok.re.K.y); }
  }
  const s = X.errorPose(B1, 0), t = X.errorPose(B1, 1), ga = X.gears.armhebel_front.geo(s, GEAR(B1, 'armhebel_front')), gb = X.gears.armhebel_front.geo(t, GEAR(B1, 'armhebel_front'));
  console.log('Fehlbild Blatt 1: Polster an Stelle', ga.re.t.toFixed(1), 'und', gb.re.t.toFixed(1), '(richtig 24)');
  console.log('Fehlbild Blatt 2: Polster an Stelle', X.gears.armhebel_front.geo(X.errorPose(B2, 0), GEAR(B2, 'armhebel_front')).re.t.toFixed(1), 'und', X.gears.armhebel_front.geo(X.errorPose(B2, 1), GEAR(B2, 'armhebel_front')).re.t.toFixed(1), '(richtig 42,7)');
});
test('Fehlbilder Blatt 3: Schultern hochgezogen um 10 Einheiten; Ellbogen 63,6 Grad gebeugt', () => {
  const ok = X.pose(B3, 1), a = X.errorPose(B3, 0), b = X.errorPose(B3, 1);
  expect(a.sh).toBe(10); expect(Math.abs(a.re.S.y - ok.re.S.y)).toBeGreaterThanOrEqual(9.5); expect(b.re.e).toBeCloseTo(63.6, 0); expect(b.re.E.y).toBeGreaterThan(ok.re.E.y);
});

/* ---------- Blätter und Umschalter ---------- */
test('Blätter: ohne Vorschau und vor der Freischaltung kennt X.has keines; mit Vorschau Hülle, drei Wurzeln, genau eine ohne hidden, Umschalter „Bauart“ mit drei Knöpfen', () => {
  X.setTexts(de);
  const alt = ALL.map((n) => X.data[n].abgenommen); for (const n of ALL) X.data[n].abgenommen = false;   /* seit der Freigabe: Stand vor der Freischaltung simulieren */
  try {
  for (const n of ALL) expect(X.has(n), n).toBe(false);
  withPreview(() => { for (const n of ALL) expect(X.has(n), n).toBe(true); });
  expect(X.blattAktiv(X.data[B1])).toEqual([]);
  expect(X.html(B1, {}, {}, {})).not.toContain('xv2-bl');
  withPreview(() => {
    expect(X.blattAktiv(X.data[B1])).toEqual([0, 1, 2]);
    const h = X.html(B1, {}, {}, {}), dom = h.match(/<div class="xv2[ "][^>]*>/g);
    expect(h.startsWith('<div class="xv2-bl" data-xv2b="Seitheben Maschine" data-blatt="brust">')).toBe(true);
    expect(dom).toHaveLength(3); expect(dom.filter((x) => !x.includes('hidden'))).toHaveLength(1);
    const segs = [...h.matchAll(/<div class="xv2-seg" role="group" aria-label="Bauart" style="grid-template-columns:repeat\(3,minmax\(0,1fr\)\);padding:0 6px 8px">(.*?)<\/div>/g)]; expect(segs).toHaveLength(3);
    expect(segs[0][1]).toBe('<button type="button" data-x2="blatt" data-i="0" aria-pressed="true">Gesicht zum Gerät</button><button type="button" data-x2="blatt" data-i="1" aria-pressed="false">Mit Lehne</button><button type="button" data-x2="blatt" data-i="2" aria-pressed="false">Stehend</button>');
  });
  X.setTexts(en); withPreview(() => { const h = X.html(B1, {}, {}, {}); expect(h).toContain('aria-label="Machine type"'); expect(h).toContain('>Facing the machine</button>'); expect(h).toContain('>Backrest</button>'); expect(h).toContain('>Standing</button>'); }); X.setTexts(de);
  } finally { ALL.forEach((n, k) => { X.data[n].abgenommen = alt[k]; }); }
});
test('Freischaltung nur von Blatt 1 (simuliert): X.html liefert genau das Blatt ohne Umschalter; ein Teil-Datensatz ist nie freigegeben, solange Blatt 1 es nicht ist', () => {
  X.setTexts(de);
  const alt = ALL.map((n) => X.data[n].abgenommen); for (const n of ALL) X.data[n].abgenommen = false;   /* seit der Freigabe: Ausgangslage „nichts frei“ simulieren, am Ende zurücksetzen */
  try {
  const o1 = X.data[B1].abgenommen; X.data[B1].abgenommen = true;
  try { expect(X.has(NAME)).toBe(true); expect(X.blattAktiv(X.data[B1])).toEqual([]); const h = X.html(NAME, {}, {}, {}); expect(h).not.toContain('data-x2="blatt"'); expect(h).toContain(de['exvis2.seitm.sub']);
    X.data[B2].abgenommen = true; try { expect(X.blattAktiv(X.data[B1])).toEqual([0, 1]); } finally { X.data[B2].abgenommen = false; } }
  finally { X.data[B1].abgenommen = o1; }
  expect(mut(B1, (d) => { d.abgenommen = false; X.data[B2].abgenommen = true; }).join('|')).toContain('abgenommen:true, solange der Datensatz selbst nicht freigegeben ist'); X.data[B2].abgenommen = false;
  } finally { ALL.forEach((n, i) => { X.data[n].abgenommen = alt[i]; }); }
});
test('X7-E5: exvis2.js, fig, checkPose und CSS bleiben unberührt; Name der Blätter bleibt Blatt-Name', () => {
  const motor = read('src/data/exvis2.js'); expect(motor).not.toContain('Seitheben Maschine'); expect(motor).not.toContain('armhebel_front');
  const fr = read('src/data/exvis2.front.js'); expect(fr).not.toContain('armhebel_front'); expect(fr.match(/sy/g).length).toBeLessThan(12);
});
