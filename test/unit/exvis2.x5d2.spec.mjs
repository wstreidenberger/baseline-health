/* Übungsdarstellung 2, Paket X5d-2 (Trizeps Pushdown Seil): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X5d-2: Trizeps Pushdown Seil“, X5d2-E1 bis X5d2-E18). Ohne Browser. */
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
const BL = env(), X = BL.exvis2, XM = X.model;
const de = JSON.parse(read('src/i18n/parts/exvis2.de.json')), en = JSON.parse(read('src/i18n/parts/exvis2.en.json'));
const TEXTE = { de, en };
const name = 'Trizeps Pushdown Seil', d = X.data[name], P = d.texte + '.', PD = 'exvis2.pushdown.';
const FREI = true;   /* freigegeben mit der Abnahme X5d-2 (16.11.2026) */
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const D = Math.PI / 180;
const dist = (a, b2) => Math.hypot(a.x - b2.x, a.y - b2.y);
const segd = (q, a, b2) => { const dx = b2.x - a.x, dy = b2.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const poseU = (u) => X.pose(name, u);
const poses = () => us.map((u) => ['u=' + u, poseU(u)]);
const allPoses = () => poses().concat([0, 1].map((i) => ['Fehlbild ' + (i + 1), X.errorPose(name, i)]));
const CB = () => d.geraet.find((g) => g.t === 'kabelzug_seil'), SG = () => d.geraet.find((g) => g.t === 'seilgriff');
const cab = (p, g) => X.gears.kabelzug_seil.geo(p, g || CB()), grf = (p, g) => X.gears.seilgriff.geo(p, g || SG());
const move = (key) => { let m = 0; const p0 = poseU(0); for (const u of us) { const p = poseU(u); m = Math.max(m, dist(key.split('.').reduce((o, k) => o[k], p), key.split('.').reduce((o, k) => o[k], p0))); } return m; };
const forearm = (p) => Math.atan2(p.W.y - p.E.y, p.W.x - p.E.x) / D;   /* Winkel des Unterarms gegen die Waagerechte, positiv = Hand unter dem Ellbogen */

test('Datensatz: „Trizeps Pushdown Seil“ mit Vorsatz exvis2.pushseil, vier Quellen (alle org), freigegeben (FREI = true), Feld abnahme; X.check ohne Meldung (de und en); Sichtbarkeit', () => {
  expect(d).toBeTruthy(); expect(d.texte).toBe('exvis2.pushseil'); expect(d.abgenommen).toBe(FREI);
  if (FREI) expect(d.abnahme).toContain('Abnahme X5d-2 vom 16.11.2026'); else { expect(d.abnahme).toBeUndefined(); expect('abnahme' in d).toBe(false); }
  expect(X.has(name)).toBe(FREI); X.preview = true; try { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); } finally { X.preview = false; }
  expect(X.canon(name)).toBe(name); expect(X.canon('Trizeps Pushdown Seil')).not.toBe('Trizeps Pushdown'); expect(X.canon('Trizeps Pushdown SZ')).not.toBe(name);
  expect(d.ansicht).toBe('seite'); expect(d.einstellung).toBe(true); expect(d.tiefe).toBe(true); expect(d.tiefeTitel).toBe(true); expect(d.hinweis).toBe('geraet'); expect(d.steigt).toBe('auf'); expect(d.stand).toBe('frei'); expect(d.last).toBe(0); expect(d.rechnung).toBe(false);
  expect(d.quellen).toHaveLength(4); expect(d.quellen.every((q) => q.org === true)).toBe(true);
  expect(d.quellen.map((q) => q.url)).toEqual(['https://www.acefitness.org/resources/everyone/exercise-library/185/triceps-pushdowns/', 'https://nfpt.com/how-to-do-tricep-pushdowns-with-the-rope/',
    'https://www.issaonline.com/blog/post/top-exercises-to-enhance-your-triceps-workout', 'https://www.acefitness.org/resources/everyone/exercise-library/3/triceps-pressdown/']);
  expect(d.belege).toEqual({ 'punkt.1': [0, 1, 3], 'punkt.2': [0, 1], 'punkt.3': [0, 2], 'punkt.4': [0, 3], 'punkt.5': [0, 3], 'ablauf.1': [0, 1, 3], 'ablauf.2': [0, 1, 2], 'ablauf.3': [0, 1], tiefe: [0, 1], einst: [0, 3],
    'fehler.1': [0, 1], 'fehler.2': [0], 'abbruch.1': 'regel', 'abbruch.2': 'regel', 'abbruch.3': 'regel', 'abbruch.4': 'regel' });
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  expect(d.fehler).toHaveLength(2); expect(d.fehler.map((e) => e.gelenk)).toEqual(['a', 'th']); expect(d.punkte).toHaveLength(5); expect(d.punkte.map((p) => p.ort.ziel)).toEqual(['G', 'E', 'S', 'sp1', 'K']);
  expect(d.ablauf).toEqual([{ a: false }, { a: true }, { a: false }]); expect(d.abbruch).toEqual({ n: 4, note: false }); expect(d.werte).toEqual(['ellbogen']); expect(d.muskeln).toEqual(['trizeps']);
  expect(d.legende).toEqual(['muskeln', 'ruecken', 'weg.hand']); expect(d.fuehrung).toEqual({ ruecken: true, blick: true, weg: 'G' }); expect(d.abweichung && d.bildnote).toBe(true);
  expect(de['exvis2.ui.leg.weg.hand']).toBe('Weg der Hand'); expect(en['exvis2.ui.leg.weg.hand']).toBe('path of the hand');
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === d.texte)).toEqual([name]);
  expect(Object.keys(de).filter((k) => k.startsWith(P))).toHaveLength(57); expect(Object.keys(en).filter((k) => k.startsWith(P))).toHaveLength(57);
  expect(X.textKeys(name).filter((k) => k.startsWith(P))).toHaveLength(57);
  expect(d.geraet.map((g) => g.t)).toEqual(['boden', 'kabelzug_seil', 'seilgriff']); expect(X.gears.kabelzug_seil.layer).toBe('back'); expect(X.gears.seilgriff.layer).toBe('front');
  expect(d.keys).toHaveLength(2); expect(d.takt).toEqual([2000, 500, 2800, 600]); expect(d.keys[0].p).toEqual({ s: 6, k: 12, th: 0, r: 0, n: 0, a: 0, e: 100 }); expect(d.keys[1].p).toEqual({ s: 6, k: 12, th: 0, r: 0, n: 0, a: 0, e: 6 });
});

test('Stand und Ruhe (X5d2-E4): Beine, Becken, Rumpf, Schultern, Kopf stehen in allen 41 Phasen still (Bewegung 0); Kniebeugung 8 bis 20 Grad (gerechnet 12); Schwerpunkt 0,9 bis 2,5 vor dem Knöchel (erlaubt −8 bis 21), im Fehlbild 2 unter 2,5; Füße nebeneinander', () => {
  for (const k of ['A', 'K', 'H', 'S', 'HD', 'far.A', 'far.K', 'far.H', 'far.S']) expect(move(k), 'Bewegung ' + k).toBe(0);
  let mn = 99, mx = -99, kmn = 99, kmx = -99;
  for (const [, p] of poses()) { const c = XM.com(p, d.last); mn = Math.min(mn, c); mx = Math.max(mx, c); expect(c).toBeGreaterThan(-8); expect(c).toBeLessThan(21); kmn = Math.min(kmn, p.J.knee); kmx = Math.max(kmx, p.J.knee); expect(p.J.knee, 'Kniebeugung').toBeGreaterThanOrEqual(8); expect(p.J.knee).toBeLessThanOrEqual(20); }
  expect(mn, 'kleinster Schwerpunkt vor dem Knöchel').toBeGreaterThan(.9); expect(mx, 'größter').toBeLessThan(2.5);   /* gemessen 0,98 (Ende) bis 2,37 (Start) */
  expect(kmn).toBe(12); expect(kmx).toBe(12);
  for (const [tag, p] of allPoses()) { expect(p.J.knee, 'Knie ' + tag).toBeGreaterThanOrEqual(8); expect(p.J.knee).toBeLessThanOrEqual(20); expect(Math.abs(X.util.shoeLow(p.A, p.fr) - XM.FLOOR), 'naher Fuß am Boden ' + tag).toBeLessThan(1.5); expect(Math.abs(X.util.shoeLow(p.far.A, p.far.fr) - XM.FLOOR)).toBeLessThan(1.5);
    expect(Math.abs(p.A.x - p.far.A.x), 'Füße nebeneinander ' + tag).toBeLessThan(5); expect(p.fr).toBe(0); }
  const p0 = poseU(0); expect(p0.th, 'Rumpf senkrecht').toBe(0); expect(p0.r).toBe(0); expect(p0.n, 'Kopf in Verlängerung').toBe(0); expect(p0.J.knee).toBe(12); expect(d.keys[0].p.s).toBe(6);
  const f2 = X.errorPose(name, 1); expect(XM.com(f2, d.last), 'Schwerpunkt Fehlbild 2').toBeLessThan(2.5); expect(XM.com(f2, d.last)).toBeGreaterThan(-8);   /* gemessen 1,20 */
  expect(p0.S.x).toBeCloseTo(140, 1); expect(p0.S.y).toBeCloseTo(65.46, 1); expect(p0.E.x).toBeCloseTo(140, 1); expect(p0.E.y).toBeCloseTo(96.46, 1); expect(p0.H.x).toBeCloseTo(140, 1); expect(p0.H.y).toBeCloseTo(114.5, 1); expect(p0.K.x).toBeCloseTo(144.4, 1); expect(p0.K.y).toBeCloseTo(156.2, 1);
});

test('Arme (X5d2-E5): Oberarm senkrecht und fest (a 0, E bewegt sich um 0, höchstens 1 Einheit neben S); Unterarm am Start 5 bis 15 Grad über der Waagerechten und in keiner Phase höher; Beugung am Ende 3 bis 10, nie unter 3; am Ende Handgelenk höchstens 4, Hand höchstens 5 Einheiten von der Senkrechten durch die Schulter', () => {
  expect(move('E'), 'Bewegung des Ellbogens').toBe(0);
  let emin = 999, prev = 1e9, fa0 = forearm(poseU(0)), fmax = -99;
  for (const u of us) { const p = poseU(u);
    expect(p.a, 'Oberarmwinkel u=' + u).toBe(0); expect(Math.abs(p.E.x - p.S.x), 'Ellbogen waagerecht neben der Schulter u=' + u).toBeLessThanOrEqual(1);
    expect(p.e, 'keine Durchstreckung u=' + u).toBeGreaterThanOrEqual(3); emin = Math.min(emin, p.e); expect(p.e, 'monoton fallend').toBeLessThan(prev); prev = p.e;
    expect(-forearm(p), 'Unterarm nie höher als am Start u=' + u).toBeLessThanOrEqual(-fa0 + 1e-9); fmax = Math.max(fmax, -forearm(p)); }
  const p0 = poseU(0), p1 = poseU(1);
  expect(-fa0, 'Unterarm am Start über der Waagerechten (Grad)').toBeGreaterThanOrEqual(5); expect(-fa0).toBeLessThanOrEqual(15); expect(-fa0).toBeCloseTo(10, 5); expect(fmax).toBeCloseTo(-fa0, 9);   /* gemessen 10,0 */
  expect(p0.e).toBe(100); expect(p1.e, 'Beugung am Ende').toBeGreaterThanOrEqual(3); expect(p1.e).toBeLessThanOrEqual(10); expect(p1.e).toBe(6); expect(emin, 'kleinste Beugung über 41 Phasen').toBe(6);
  expect(Math.abs(p1.W.x - p1.S.x), 'Handgelenk am Ende neben der Senkrechten durch die Schulter').toBeLessThanOrEqual(4); expect(Math.abs(p1.G.x - p1.S.x), 'Hand am Ende').toBeLessThanOrEqual(5); expect(Math.abs(p1.E.x - p1.S.x)).toBeLessThan(.01);   /* gemessen Handgelenk 2,61, Hand 3,24, Ellbogen 0,00 */
  expect(p1.G.x - XM.legFront(p1.G.y, p1.A, p1.K, p1.H), 'Hand am Ende gegen die Vorderkante des Oberschenkels (negativ = im Umriss des Beins)').toBeLessThan(0); expect(p1.G.y).toBeGreaterThan(p1.H.y);   /* gemessen −6,49 */
  expect(p0.G.x).toBeCloseTo(170.5, 1); expect(p0.G.y).toBeCloseTo(91.1, 1); expect(p1.G.x).toBeCloseTo(143.2, 1); expect(p1.G.y).toBeCloseTo(127.3, 1);
  expect(d.takt).toEqual([2000, 500, 2800, 600]); expect(d.takt[2], 'Zurückführen 2 bis 3 Sekunden').toBeGreaterThanOrEqual(2000); expect(d.takt[2]).toBeLessThanOrEqual(3000); expect(d.takt[0], 'Herunterdrücken langsam').toBeGreaterThanOrEqual(2000);
  expect(d.phasen.lauf).toEqual(['auf', 'halten', 'ab', 'oben']);
});

/* Bausteine: Maße aus geo (Lehre KB-2) und aus dem gezeichneten Pfad */
const rects = (svg) => [...svg.matchAll(/<rect class="([^"]*)" x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"/g)].map((m) => ({ c: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] }));
const circles = (svg) => [...svg.matchAll(/<circle class="([^"]*)" cx="([^"]*)" cy="([^"]*)" r="([^"]*)"/g)].map((m) => ({ c: m[1], x: +m[2], y: +m[3], r: +m[4] }));
test('Baustein kabelzug_seil (X5d2-E7): Maße aus geo in allen 41 Phasen und beiden Fehlbildern: J mindestens 10 unter der Rolle, Kabel höchstens 35 Grad, Rolle über dem Kopf, Kabel und Seil nicht im Kopf, Seil vor dem Körper; Zeichnung folgt geo; Mutationen schlagen an', () => {
  let un = 1e9, wi = 0, ro = 1e9, se = 1e9, seF = 1e9, roF = 1e9, jv = 1e9, jvF = 1e9;
  for (const [tag, p] of allPoses()) {
    const o = cab(p);
    expect(o.unterRolle, tag + ' J unter der Rollenachse').toBeGreaterThanOrEqual(10); expect(o.winkel, tag + ' Kabel aus der Senkrechten').toBeLessThanOrEqual(35);
    expect(o.rolleUnten, tag + ' Unterkante der Rolle über der Oberkante des Kopfes').toBeLessThan(o.kopfOben); expect(o.seilKopf, tag + ' Kabel und Seil zur Kopfmitte').toBeGreaterThanOrEqual(10.6 + 2);
    expect(o.jVorn, tag + ' J vor S und H').toBeGreaterThanOrEqual(8); expect(o.J.x - p.S.x).toBeGreaterThanOrEqual(8); expect(o.J.x - p.H.x).toBeGreaterThanOrEqual(8);
    expect(dist(o.G, p.G), 'Seil geht durch die Hand').toBeLessThan(.01); expect(o.px).toBeCloseTo(poseU(0).S.x + 40, 6); expect(o.py).toBe(22); expect(o.post).toBeCloseTo(o.px + 30, 6); expect(o.top).toBe(12);
    if (/^Fehlbild/.test(tag)) { seF = Math.min(seF, o.seilKopf); roF = Math.min(roF, o.kopfOben - o.rolleUnten); jvF = Math.min(jvF, o.jVorn); } else { un = Math.min(un, o.unterRolle); wi = Math.max(wi, o.winkel); ro = Math.min(ro, o.kopfOben - o.rolleUnten); se = Math.min(se, o.seilKopf); jv = Math.min(jv, o.jVorn); }
    for (const a of X.gears.kabelzug_seil.anchors(p, CB())) expect(a.d, tag + ' ' + a.n).toBeLessThan(1.5);
    const svg = X.gears.kabelzug_seil.svg(p, CB()), cs = circles(svg), pul = cs.find((c) => c.c === 'x2-bench'); expect(Math.abs(pul.x - o.px)).toBeLessThan(.06); expect(Math.abs(pul.y - o.py)).toBeLessThan(.06); expect(pul.r).toBe(o.r);
    const line = /d="M([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)"/.exec(svg).slice(1).map(Number); expect(Math.abs(line[0] - o.px) + Math.abs(line[1] - o.py) + Math.abs(line[2] - o.J.x) + Math.abs(line[3] - o.J.y), 'Kabel gezeichnet von der Rolle nach J').toBeLessThan(.3);
  }
  expect(un, 'kleinster Abstand J unter der Rolle').toBeGreaterThan(40); expect(wi, 'größter Kabelwinkel').toBeLessThan(15); expect(ro, 'Rolle über dem Kopf (Abstand Unterkante Rolle zu Oberkante Kopf), 41 Phasen').toBeGreaterThan(10); expect(se, 'Kabel und Seil zur Kopfmitte, 41 Phasen').toBeGreaterThan(31);
  expect(jv, 'J vor dem Körper, 41 Phasen').toBeGreaterThan(17);   /* gemessen 40,5; 14,92 Grad; 10,36; 31,84; 17,34 */
  expect(seF, 'Kabel und Seil zur Kopfmitte in den Fehlbildern').toBeGreaterThan(20); expect(roF).toBeGreaterThan(10); expect(jvF).toBeGreaterThan(15);   /* gemessen 20,15 (Fehlbild 2), J vor dem Körper 15,8 (Fehlbild 2) */
  expect(d.geraet[1].r).toBe(5.5);
  /* Mutationen */
  expect(mutated((x) => { x.geraet[1].dy = 12; }).join()).toMatch(/Rolle über dem Kopf: Abweichung/);
  expect(mutated((x) => { x.geraet[1].dx = -45; }).join()).toMatch(/Kabel und Seil nicht im Kopf: Abweichung/);
  expect(mutated((x) => { x.geraet[1].dy = 65; }).join()).toMatch(/Seilende unter der Rolle \(mindestens 10 Einheiten\): Abweichung/);
  expect(mutated((x) => { x.geraet[1].dx = -60; }).join()).toMatch(/Kabel höchstens 35 Grad aus der Senkrechten: Abweichung/);
  expect(mutated((x) => { x.geraet[1].dx = -60; }).join()).toMatch(/Seil hängt vor dem Körper: Abweichung/);
  expect(mutated((x) => { x.geraet[1].kopf = 40; }).join()).toMatch(/Kabel und Seil nicht im Kopf: Abweichung/);
  { const g = Object.assign({}, CB(), { dy: 12 }); expect(Math.min(...allPoses().map(([, q]) => cab(q, g).kopfOben - cab(q, g).rolleUnten)), 'gesenkte Rolle liegt nicht mehr über dem Kopf').toBeLessThan(0); }
  { const g = Object.assign({}, CB(), { dx: -45 }); expect(Math.min(...poses().map(([, q]) => cab(q, g).seilKopf)), 'verschobene Rolle: Kabel im Kopf').toBeLessThan(12.6); }
  { const g = Object.assign({}, CB(), { dx: -60 }); expect(Math.min(...poses().map(([, q]) => cab(q, g).jVorn)), 'nach hinten verschobene Rolle: J hängt nicht mehr vor dem Körper').toBeLessThan(8); }
  /* keine neue CSS-Klasse */
  const cls = new Set(); for (const [, p] of poses()) for (const m of X.gears.kabelzug_seil.svg(p, CB()).matchAll(/class="([^"]*)"/g)) cls.add(m[1]);
  expect([...cls].sort()).toEqual(['x2-bench', 'x2-benchl', 'x2-dbh', 'x2-lead']); expect(X.gears.kabelzug_stand, 'kabelzug_stand bleibt').toBeTruthy(); expect(X.gears.zugstange, 'zugstange bleibt').toBeTruthy();
});

test('Baustein seilgriff (X5d2-E7): Verdickung (Radius 3,3) 5 bis 8 Einheiten von G auf der Seite, die der Rolle abgewandt ist; Strang von der Verdickung durch G zu J; Maße aus geo in allen Phasen und Fehlbildern; Zeichnung folgt geo; Mutationen schlagen an', () => {
  let kmn = 1e9, kmx = 0, dot = -1e9, strandMax = 0;
  for (const [tag, p] of allPoses()) {
    const o = grf(p), c = cab(p);
    expect(dist(o.G, p.G), tag + ' Strang durch die Hand').toBeLessThan(.01); expect(o.knobR).toBe(3.3); expect(o.knobAbstand, tag + ' Verdickung von G').toBeGreaterThanOrEqual(5); expect(o.knobAbstand).toBeLessThanOrEqual(8);
    expect(o.knobSeite, tag + ' Verdickung auf der der Rolle abgewandten Seite (Skalarprodukt mit J − G)').toBeLessThan(0); expect(dist(o.J, c.J), 'beide Bausteine lesen dieselbe Funktion').toBeLessThan(1e-9);
    kmn = Math.min(kmn, o.knobAbstand); kmx = Math.max(kmx, o.knobAbstand); dot = Math.max(dot, o.knobSeite);
    expect(p.clamp.arm, tag + ' Hand erreicht das Seil').toBeLessThan(1.5);
    for (const a of X.gears.seilgriff.anchors(p, SG())) expect(a.d, tag + ' ' + a.n).toBeLessThan(1.5);
    const svg = X.gears.seilgriff.svg(p, SG()), cs = circles(svg), db = cs.find((q) => q.c === 'x2-db'); expect(cs.map((q) => q.c)).toEqual(['x2-cutf', 'x2-db', 'x2-dbh']);
    expect(Math.abs(db.x - o.knob.x)).toBeLessThan(.06); expect(Math.abs(db.y - o.knob.y)).toBeLessThan(.06); expect(db.r).toBe(3.3); expect(cs[0].r).toBeGreaterThan(db.r); expect(Math.abs(cs[2].x - o.J.x)).toBeLessThan(.06); expect(Math.abs(cs[2].y - o.J.y)).toBeLessThan(.06); expect(cs[2].r).toBe(1.6);
    const pa = [...svg.matchAll(/<path class="([^"]*)" style="([^"]*)" d="M([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)Q([\d.-]+) ([\d.-]+) ([\d.-]+) ([\d.-]+)"/g)];
    expect(pa.map((m) => m[1])).toEqual(['x2-cutf', 'x2-db']); expect(pa[1][2]).toContain('stroke:var(--x2-db)'); expect(pa[1][2]).toContain('stroke-width:2.6');
    const v = pa[1].slice(3).map(Number); expect(dist({ x: v[0], y: v[1] }, o.knob)).toBeLessThan(.1); expect(dist({ x: v[2], y: v[3] }, p.G)).toBeLessThan(.1); expect(dist({ x: v[4], y: v[5] }, o.C)).toBeLessThan(.1); expect(dist({ x: v[6], y: v[7] }, o.J)).toBeLessThan(.1);
    expect(dist(o.C, p.G), 'Stützpunkt 9 von G').toBeCloseTo(9, 6); expect(dist(o.J, o.C), 'Strang 20 lang').toBeCloseTo(20, 6); strandMax = Math.max(strandMax, dist(o.J, p.G));
  }
  expect(kmn).toBeCloseTo(6.5, 6); expect(kmx).toBeCloseTo(6.5, 6); expect(dot, 'größtes Skalarprodukt Verdickung gegen Rolle (negativ)').toBeLessThan(0);   /* gemessen Abstand 6,5, größtes Skalarprodukt −104,9 */
  expect(mutated((x) => { x.geraet[1].dx = -60; }).join()).toMatch(/Seil hängt vor dem Körper: Abweichung/);
  const svg = X.gears.seilgriff.svg(poseU(1), SG()); expect(svg.match(/class="([^"]*)"/g).sort()).toEqual(['class="x2-cutf"', 'class="x2-cutf"', 'class="x2-db"', 'class="x2-db"', 'class="x2-dbh"']); expect(svg).not.toContain('<rect');
});

test('Hervorhebung trizeps (X5d2-E11): liegt hinten am Oberarm (Streckseite), in allen drei Stellungen genau ein Streifen', () => {
  for (const u of [0, .5, 1]) { const p = poseU(u), s = X.draw.fig(p, d).match(/<path class="x2-mus"[^>]*>/g) || []; expect(s, 'u=' + u).toHaveLength(1);
    const [x0, y0, x1, y1] = /d="M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)"/.exec(s[0]).slice(1).map(Number);
    for (const [x, y] of [[x0, y0], [x1, y1]]) { const t = (y - p.S.y) / (p.E.y - p.S.y), lx = p.S.x + (p.E.x - p.S.x) * t; expect(x, 'hinter dem Oberarm u=' + u).toBeLessThan(lx - 2); expect(y).toBeGreaterThan(p.S.y); expect(y).toBeLessThan(p.E.y); } }
  expect(X.draw.fig(poseU(1), d, { mus: false })).not.toContain('class="x2-mus"');
});

test('Fehlbilder (X5d2-E9, E15): 1 Ellbogen mindestens 12 vor der Schulter, Hand höchstens 4 über oder unter der Schulterhöhe; 2 Oberkörper mindestens 15 Grad nach vorn, a und e wie am Ende, Kniebeugung wie richtig (2 Grad genau), Ellbogen mindestens 8 vor der Rumpfachse; Ringe', () => {
  const f1 = X.errorPose(name, 0), f2 = X.errorPose(name, 1), ref0 = poseU(0), ref1 = poseU(1);
  expect(f1.E.x - f1.S.x, 'Ellbogen vor der Schulter').toBeGreaterThanOrEqual(12); expect(f1.a).toBe(34); expect(f1.e).toBe(106); expect(Math.abs(f1.G.y - f1.S.y), 'Hand gegen Schulterhöhe').toBeLessThanOrEqual(4); expect(f1.th).toBe(0); expect(f1.n).toBe(0);   /* gemessen Ellbogen 17,3 vor der Schulter, Hand 2,0 unter der Schulterhöhe */
  expect(f1.E.x - f1.S.x - (ref0.E.x - ref0.S.x), 'gegen richtige Pose').toBeGreaterThanOrEqual(12); expect(-forearm(f1), 'Unterarm im Fehlbild 1 (Grad über der Waagerechten)').toBeGreaterThan(40);   /* gemessen 50 */
  expect(f2.th, 'Oberkörper nach vorn (Grad)').toBeGreaterThanOrEqual(15); expect(f2.th).toBe(20); expect(f2.a).toBe(ref1.a); expect(f2.e).toBe(ref1.e); expect(f2.a).toBe(0); expect(f2.e).toBe(6);
  expect(Math.abs(f2.J.knee - ref1.J.knee), 'Kniebeugung wie in der richtigen Pose (Grad)').toBeLessThanOrEqual(2); expect(f2.J.knee).toBe(12);
  expect(f2.G.x - f2.S.x, 'Hand gegen Schulter wie am Ende (Länge des Armes)').toBeCloseTo(ref1.G.x - ref1.S.x, 6); expect(f2.G.y - f2.S.y).toBeCloseTo(ref1.G.y - ref1.S.y, 6);
  expect(f2.H.x - ref1.H.x, 'Becken geht nach hinten').toBeLessThan(-5); expect(f2.H.x - ref1.H.x).toBeGreaterThan(-12);   /* gemessen −8,7 */
  expect(f2.S.x - ref1.S.x, 'Schulter nach vorn').toBeGreaterThan(5);
  const ax = { x: f2.S.x - f2.H.x, y: f2.S.y - f2.H.y }, al = Math.hypot(ax.x, ax.y), nrm = { x: -ax.y / al, y: ax.x / al };
  const vorRumpf = Math.abs((f2.E.x - f2.S.x) * nrm.x + (f2.E.y - f2.S.y) * nrm.y);
  expect(vorRumpf, 'Ellbogen vor der Rumpfachse (Einheiten)').toBeGreaterThanOrEqual(8); /* gemessen 10,6; richtige Pose 0 */
  expect(Math.abs((ref1.E.x - ref1.S.x)), 'richtige Pose: Ellbogen auf der Rumpfachse').toBeLessThan(.01);
  expect(d.fehler[0].mark.ring.j).toBe('E'); expect(d.fehler[1].mark.ring.j).toBe('sp3'); expect(d.fehler[0].ref).toBe(0); expect(d.fehler[1].ref).toBe(1);
  expect(Math.abs(f1.th - ref0.th)).toBeLessThan(.01); expect(dist(f1.H, ref0.H), 'Becken unverändert (Fehlbild 1)').toBeLessThan(.01); expect(f1.J.knee).toBe(12);
  const sk = (p) => dist(p.S, p.HD); expect(sk(f2)).toBeCloseTo(sk(ref1), 6);
  expect(X.check(name, TEXTE)).toEqual([]);
});

/* Markierungen (X5d2-E12) */
const MK = (p, i, ort) => X.draw.markPts(p, ort || d.punkte[i].ort);
function caps(p) {
  const c = []; for (let i = 0; i < p.sp.length - 1; i++) c.push(['Rumpf', p.sp[i], p.sp[i + 1], 12.1]);
  c.push(['Hüfte', p.H, p.H, 11.5], ['Oberschenkel', p.H, p.K, 9.1], ['Schienbein', p.K, p.A, 6.9], ['Oberarm', p.S, p.E, 6.35], ['Unterarm', p.E, p.W, 5.6], ['Schulter', p.S, p.S, 6.2], ['Hand', p.W, p.G, 4.3], ['Kopf', p.HD, p.HD, 10], ['Hals', p.HD, p.S, 4.5]);
  return c;
}
const crossed = (p, i, ex) => { const m = MK(p, i), L = dist(m.from, m.to), hit = new Set();
  for (let t = 0; t <= L; t += .5) { const q = { x: m.to.x + (m.from.x - m.to.x) * t / L, y: m.to.y + (m.from.y - m.to.y) * t / L }, rest = L - t;
    for (const [nm, a, c, w] of caps(p)) if (segd(q, a, c) < w - 1.6 - .3 && (rest > ex || /^(Kopf|Hals)$/.test(nm))) hit.add(nm); }
  return [...hit]; };
const inRect = (q, r) => q.x >= r.x && q.x <= r.x + r.w && q.y >= r.y && q.y <= r.y + r.h;
/* Gerät als Formen: Pfosten, Fuß, Holm, Aufhängung (Rechtecke aus dem gezeichneten Pfad), Rolle (Kreis), Kabel (Strecke Rolle–J), Strang (Linienzug Verdickung, G, Kurve bis J), Verdickung (Kreis mit Rand) */
function geraetFormen(p) { const o = cab(p), strand = [o.knob, o.G].concat(o.curve); return { rects: rects(X.gears.kabelzug_seil.svg(p, CB())).map((r) => [r.y > 150 ? 'Fuß' : r.h > 100 ? 'Pfosten' : r.w > 20 ? 'Holm' : 'Aufhängung', r]), kabel: [{ x: o.px, y: o.py }, o.J], strand, rolle: { c: { x: o.px, y: o.py }, r: o.r }, knob: { c: o.knob, r: o.knobR + 1.5 }, curve: o.curve, J: o.J }; }
test('Markierungen: Spitzen paarweise mindestens 12, Kreise mindestens 18 (41 Phasen), Figur, Gerät (Rolle, Kabel, J, Strang, Verdickung) und Kreise im Bildausschnitt, Spitze am Ziel; Kreis 1 fest; Mutationen', () => {
  let tip = 1e9, circ = 1e9; const vb = d.vb, inVb = (q, r, v) => q.x - r >= (v || vb)[0] && q.x + r <= (v || vb)[0] + (v || vb)[2] && q.y - r >= (v || vb)[1] && q.y + r <= (v || vb)[1] + (v || vb)[3];
  for (const [tag, p] of allPoses()) {
    const ph = /^u=/.test(tag), v = ph ? vb : d.vbErr;
    if (ph) { const m = d.punkte.map((q, i) => MK(p, i));
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) { tip = Math.min(tip, dist(m[i].from, m[j].from)); circ = Math.min(circ, dist(m[i].to, m[j].to)); }
      m.forEach((q, i) => { expect(inVb(q.to, 8.6), 'Kreis ' + (i + 1) + ' ' + tag).toBe(true); expect(inVb(q.from, 0), 'Spitze ' + (i + 1) + ' ' + tag).toBe(true); expect(dist(q.from, X.draw.jointPt(p, d.punkte[i].ort.ziel)), 'Spitze ' + (i + 1) + ' ' + tag).toBeLessThan(12); }); }
    for (const q of [p.HD, p.far.A, p.A, p.G, p.W, p.E, p.S, p.K, p.far.K, p.H]) expect(inVb(q, 6, v), 'Figur im Bild ' + tag).toBe(true); expect(p.HD.y - 10.6).toBeGreaterThanOrEqual(v[1]);
    const gf = geraetFormen(p); for (const [, r] of gf.rects) expect(inVb({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, 0, v) && inVb({ x: r.x, y: r.y }, 0, v) && inVb({ x: r.x + r.w, y: r.y + r.h }, 0, v), 'Gerät im Bild ' + tag).toBe(true);
    expect(inVb(gf.rolle.c, gf.rolle.r, v), 'Rolle im Bild ' + tag).toBe(true); expect(inVb(gf.J, 2, v), 'J im Bild ' + tag).toBe(true); expect(inVb(gf.knob.c, gf.knob.r, v), 'Verdickung im Bild ' + tag).toBe(true);
    for (const q of gf.curve) expect(inVb(q, 2, v), 'Strang im Bild ' + tag).toBe(true);
    if (!ph) { const ri = d.fehler[+tag.slice(-1) - 1].mark.ring; expect(inVb(X.draw.jointPt(p, ri.j), ri.r + 1.2, d.vbErr), 'Ring im Ausschnitt ' + tag).toBe(true); }
  }
  expect(d.vb).toEqual([70, 4, 156, 206]); expect(d.vbErr).toEqual([110, 4, 120, 206]); expect(d.geraet[0]).toEqual({ t: 'boden', x: [114, 226] });
  expect(d.geraet[0].x[0], 'Bodenlinie liegt im Hauptbild').toBeGreaterThanOrEqual(d.vb[0]); expect(d.geraet[0].x[1]).toBeLessThanOrEqual(d.vb[0] + d.vb[2]);
  expect(d.geraet[0].x[0], 'Bodenlinie beginnt nicht vor dem Ausschnitt der Fehlbilder').toBeGreaterThanOrEqual(d.vbErr[0]); expect(d.geraet[0].x[1]).toBeLessThanOrEqual(d.vbErr[0] + d.vbErr[2]);
  expect(tip, 'kleinster Abstand der Spitzen (41 Phasen)').toBeGreaterThanOrEqual(12); expect(tip).toBeGreaterThan(15);   /* gemessen 15,17 (Markierungen 2 und 4, u 0) */
  expect(circ, 'kleinster Abstand der Kreise (41 Phasen)').toBeGreaterThanOrEqual(18); expect(circ).toBeGreaterThan(31);   /* gemessen 31,86 (Markierungen 1 und 5, u 0) */
  const c0 = MK(poseU(0), 0), c1 = MK(poseU(1), 0);
  expect(c0.to).toEqual(c1.to); expect(dist(c0.from, poseU(0).G), 'Spitze 1 am Start an der Hand').toBeLessThan(12); expect(dist(c1.from, poseU(1).G)).toBeLessThan(12);
  expect(d.punkte[0].ort).toEqual({ j: 'G', von: [5, 8], fest: [205, 136], ziel: 'G' }); expect(d.punkte[3].ort.rueck).toBeTruthy(); expect(d.punkte[4].ort).toEqual({ j: 'K', von: [7, 0], nach: [36, 0], ziel: 'K' });
  let m2 = 1e9; for (const u of us) { const p = poseU(u); m2 = Math.min(m2, dist(MK(p, 1, { j: 'E', von: [-9, -34], nach: [-58, -14], ziel: 'E' }).from, MK(p, 2).from)); }
  expect(m2, 'Mutation: Spitze 2 nahe Spitze 3').toBeLessThan(12);
  expect(mutated((x) => { x.punkte[1].ort.von = [-40, -30]; }).join()).toMatch(/Markierung 2 zeigt nicht auf ihr Ziel/);
});
test('Linien: keine Linie quert Rumpf, Arm, Kopf oder Hals (die letzten 8 Einheiten vor der Spitze ausgenommen) in allen 41 Phasen; Linien und Gerät: nur die Spitze von Linie 1 berührt in den Phasen u 0 bis 0,175 den Rand der Verdickung (Messwert); keine Linie quert Pfosten, Holm, Fuß, Rolle, Kabel oder Strang (X5d2-E12)', () => {
  for (const u of us) { const p = poseU(u); for (let i = 0; i < 5; i++) expect(crossed(p, i, 8), 'Linie ' + (i + 1) + ' u=' + u).toEqual([]); }
  const hits = {}; let clearK = 1e9, clearS = 1e9, tipKnob = 1e9, lineKnob = 1e9;
  for (const u of us) { const p = poseU(u), g = geraetFormen(p);
    d.punkte.forEach((q, i) => { const m = MK(p, i), L = dist(m.from, m.to);
      for (let t = 0; t <= L; t += .25) { const s = { x: m.from.x + (m.to.x - m.from.x) * t / L, y: m.from.y + (m.to.y - m.from.y) * t / L }, h = [];
        for (const [nm, r] of g.rects) if (inRect(s, r)) h.push(nm); if (dist(s, g.rolle.c) < g.rolle.r) h.push('Rolle'); const dk = segd(s, g.kabel[0], g.kabel[1]); if (dk < 1.2) h.push('Kabel');
        let ds = 1e9; for (let k = 0; k < g.strand.length - 1; k++) ds = Math.min(ds, segd(s, g.strand[k], g.strand[k + 1])); if (ds < 1.3) h.push('Strang'); if (dist(s, g.knob.c) < g.knob.r) h.push('Verdickung');
        for (const k of h) (hits[(i + 1) + ' ' + k] = hits[(i + 1) + ' ' + k] || new Set()).add(u);
        clearK = Math.min(clearK, dk); clearS = Math.min(clearS, ds); if (i === 0) lineKnob = Math.min(lineKnob, dist(s, g.knob.c)); }
      if (i === 0) tipKnob = Math.min(tipKnob, dist(m.from, g.knob.c)); }); }
  expect(Object.keys(hits), 'Linien, die Gerät queren oder berühren').toEqual(['1 Verdickung']); expect([...hits['1 Verdickung']].sort((a, b) => a - b), 'Phasen').toEqual([0, .025, .05, .075, .1, .125, .15, .175]);
  expect(lineKnob, 'kleinster Abstand von Linie 1 zur Mitte der Verdickung (Radius 3,3)').toBeGreaterThan(4.1); expect(tipKnob, 'Spitze 1 zur Mitte der Verdickung').toBeCloseTo(lineKnob, 9);   /* gemessen 4,19: die Spitze liegt 0,9 außerhalb der Verdickung, 0,6 innerhalb ihres Randes (Radius 4,8) */
  expect(clearK, 'kleinster Abstand einer Linie zum Kabel').toBeGreaterThan(27); expect(clearS, 'kleinster Abstand einer Linie zum Strang').toBeGreaterThan(4);   /* gemessen 27,98 und 4,19 */
  /* Mutation: Kreis 2 nach unten über Kopf und Schulter */
  const falsch = Object.assign({}, plain(d.punkte[1].ort), { von: [6, 0], nach: [10, 40] }), m = X.draw.markPts(poseU(.5), falsch), p5 = poseU(.5); let hit = false;
  const L = dist(m.from, m.to); for (let t = 0; t <= L; t += .5) { const q = { x: m.to.x + (m.from.x - m.to.x) * t / L, y: m.to.y + (m.from.y - m.to.y) * t / L }; for (const [, a, c, w] of caps(p5)) if (segd(q, a, c) < w - 1.9 && L - t > 8) hit = true; }
  expect(hit).toBe(true);
});

test('Belege-Mutationen: fehlender Beleg, ungültiger Beleg, fehlender Text (en), Beleg ohne Fachorganisation, fehlende Einstellung', () => {
  expect(mutated((x) => { delete x.belege['punkt.3']; }).join()).toContain('Beleg fehlt: punkt.3');
  expect(mutated((x) => { delete x.belege.einst; }).join()).toContain('Beleg fehlt: einst');
  expect(mutated((x) => { x.belege['punkt.1'] = [9]; }).join()).toContain('Beleg ungültig');
  expect(mutated((x) => { x.quellen.forEach((q) => { q.org = false; }); }).join()).toContain('Beleg ohne Fachorganisation');
  const k = P + 'tiefe.h', saved = en[k]; delete en[k];
  try { expect(X.check(name, TEXTE).join()).toContain('Text fehlt (en): ' + k); } finally { en[k] = saved; }
  const k2 = P + 'einst.s', s2 = de[k2]; delete de[k2];
  try { expect(X.check(name, TEXTE).join()).toContain('Text fehlt (de): ' + k2); } finally { de[k2] = s2; }
  expect(mutated((x) => { x.abgenommen = 'ja'; }).join()).toContain('abgenommen muss true oder false sein');
});

/* Texte (X5d2-E13): zeichengenau aus der Tabelle im Plan (de) und mit den Anführungszeichen der Sprache (en) */
test('Texte: jeder Schlüssel der Tabelle in X5d2-E13 steht zeichengenau in de und en (en mit typografischen Anführungszeichen); 57 Schlüssel', () => {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('- **X5d2-E13')), tab = [];
  for (let i = i0; i < lines.length && !lines[i].startsWith('- **X5d2-E14'); i++) if (lines[i].startsWith('| `')) tab.push(lines[i]);
  const curly = (s) => { let o = true; return s.replace(/"/g, () => { const r = o ? '“' : '”'; o = !o; return r; }); };
  let n = 0;
  for (const ln of tab) {
    const [key, dv, ev] = ln.trim().slice(1, -1).split('|').map((c) => c.trim()); let keys, dvs, evs;
    if (/^`ph\./.test(key)) { const base = /`(ph\.\w+)\.n`/.exec(key)[1]; keys = [base + '.n'].concat([...key.matchAll(/`\.(\w)`/g)].map((m) => base + '.' + m[1])); dvs = dv.split(' / '); evs = ev.split(' / '); }
    else { keys = [key.replace(/`/g, '')]; dvs = [dv]; evs = [ev]; }
    expect(keys.length).toBe(dvs.length); expect(keys.length).toBe(evs.length);
    keys.forEach((k, j) => { expect(de[P + k], 'de ' + k).toBe(dvs[j]); expect(en[P + k], 'en ' + k).toBe(curly(evs[j])); n++; });
  }
  expect(n, 'Schlüssel aus der Tabelle').toBe(57);
});
test('Texte: Gleichlauf mit exvis2.pushdown.* (Stand nach X5d2-E17), zeichengleich, de und en', () => {
  const gleich = ['punkt.2.t', 'punkt.2.s', 'punkt.3.t', 'punkt.3.s', 'punkt.4.t', 'ablauf.1.t', 'ablauf.2.t', 'ablauf.2.a', 'ablauf.3.t', 'tiefe.h', 'fehler.1.h', 'fehler.2.h', 'fehler.2.why', 'fehler.2.fix', 'abbruch.1', 'abbruch.2', 'abbruch.4', 'quelle.1', 'quelle.3']
    .concat(Object.keys(de).filter((k) => k.startsWith(PD + 'ph.') && k !== PD + 'ph.ende.h').map((k) => k.slice(PD.length)));
  expect(gleich.length).toBeGreaterThan(30);
  for (const k of gleich) { expect(de[P + k], 'de ' + k).toBe(de[PD + k]); expect(en[P + k], 'en ' + k).toBe(en[PD + k]); }
  expect(de[P + 'ph.ende.h']).not.toBe(de[PD + 'ph.ende.h']);
  expect(de[P + 'fehler.2.fix']).toBe('Halte den Oberkörper senkrecht zum Boden und die Ellbogen direkt an deiner Seite.'); expect(en[PD + 'fehler.2.why']).toContain('The elbows are also in front of the torso'); expect(en[PD + 'abweichung']).not.toContain('are then');
});
test('Texte (X5d2-E15): kein Hohlkreuz/Schwung/swing/momentum, „arch“ nur in „natural arch in your low back“, „Knie“ nur in alt, bildnote, punkt.5, ablauf.1.s, abweichung, „auseinander“ nur bei den Füßen und in zwei Wörtern der Abweichung, „Stange“/„bar“ nur in sub und abweichung, „Oberschenkel“/„thigh“ nur in bildnote und abweichung, „neben“/„next to“ nur in „nebeneinander“, „direkt an deiner Seite“ und einem Satz der abweichung, keine Gewichte, Sekunden nur nach NFPT, keine Sätze- und Wiederholungszahlen, keine Wirkung außer in der Abweichung', () => {
  const all = Object.keys(de).filter((k) => k.startsWith(P)), nk = (k) => k.slice(P.length);
  const KNIE = ['alt', 'bildnote', 'punkt.5.t', 'punkt.5.s', 'ablauf.1.s', 'abweichung'], STANGE = ['sub', 'abweichung'], OSCH = ['bildnote', 'abweichung'];
  for (const k of all) {
    expect(de[k], k).not.toMatch(/Hohlkreuz|Schwung|schwing/i); expect(en[k], k).not.toMatch(/swing|momentum|\bjerk/i);
    expect(en[k].replace(/natural arch in your low back/g, ''), k).not.toMatch(/\barch/i);
    if (!KNIE.includes(nk(k))) { expect(de[k], k).not.toMatch(/Knie/); expect(en[k], k).not.toMatch(/knee/i); }
    if (!STANGE.includes(nk(k))) { expect(de[k], k).not.toMatch(/Stange/); expect(en[k], k).not.toMatch(/\bbars?\b/i); }
    if (!OSCH.includes(nk(k))) { expect(de[k], k).not.toMatch(/Oberschenkel/); expect(en[k], k).not.toMatch(/thigh/i); }
    expect(de[k], k).not.toMatch(/Wiederholung|\d+\s*Sätze|\bSätze von\s*\d|Reps\b/); expect(en[k], k).not.toMatch(/\breps\b|repetitions|\d+\s*sets\b|sets of/i);
    expect(de[k], k).not.toMatch(/\bkg\b|Kilo|Gewichte? von/i); expect(en[k], k).not.toMatch(/\bkg\b|kilo|pounds|\blbs?\b/i);
    if (!/(ablauf\.3\.s|abweichung)$/.test(k)) { expect(de[k], k).not.toMatch(/Sekunde/i); expect(en[k], k).not.toMatch(/seconds|second(?! strand)/i); }
    if (!/abweichung$/.test(k)) { expect(de[k], k).not.toMatch(/Wirkung|trainiert|stärkt|isolier|Latissimus|beansprucht/i); expect(en[k], k).not.toMatch(/\beffects?\b|strengthens|targets|isolat|\blats\b/i); }
    for (const m of de[k].matchAll(/auseinander/g)) { const before = de[k].slice(Math.max(0, m.index - 10), m.index), word = de[k].slice(m.index, m.index + 24); expect(before.match(/hüftbreit $/) || (/abweichung$/.test(k) && /^auseinander(ziehen|zuziehen)/.test(word)), k + ' auseinander').toBeTruthy(); }
    for (const m of en[k].matchAll(/\bapart\b/g)) { const before = en[k].slice(Math.max(0, m.index - 10), m.index), after = en[k].slice(Math.max(0, m.index - 5), m.index + 5); expect(before.match(/hip-width $/) || (/abweichung$/.test(k) && /rope apart/.test(en[k].slice(m.index - 5, m.index + 5))), k + ' apart ' + after).toBeTruthy(); }
    expect(de[k].replace(/nebeneinander|vor oder neben den Oberschenkeln/g, ''), k).not.toMatch(/neben/); expect(en[k].replace(/next to each other|right next to your side|in front of or next to your thighs/g, ''), k).not.toMatch(/next to/);
    expect(en[k], k).not.toMatch(/spread/i);
  }
  const sek = all.filter((k) => /Sekunde/i.test(de[k])).sort(); expect(sek).toEqual([P + 'ablauf.3.s', P + 'abweichung']);
  expect(de[P + 'ablauf.3.s']).toContain('NFPT sagt: Nimm dir zwei bis drei Sekunden, um das Seil zu heben'); expect(en[P + 'ablauf.3.s']).toContain('NFPT says: take two to three seconds to raise the rope up');
  expect(all.filter((k) => /Knie/.test(de[k])).sort()).toEqual(KNIE.map((k) => P + k).sort()); expect(en[P + 'bildnote']).toContain('Your knees are slightly bent (ACE, short page).');
  const atem = all.filter((k) => /atme|ausatm|einatm|atmung/i.test(de[k])).sort(); expect(atem).toEqual(['abweichung', 'ablauf.2.a', 'ph.auf.h'].map((k) => P + k).sort());
  expect(de[P + 'ablauf.2.a']).toBe('Atme dabei sanft aus.'); expect(en[P + 'ablauf.2.a']).toBe('Gently exhale as you do so.'); expect(all.filter((k) => /einatm|inhale/i.test(de[k] + en[k]))).toEqual([P + 'abweichung']);
  expect(de[P + 'tiefe.h']).toBe('Bewegungsumfang'); expect(en[P + 'tiefe.h']).toBe('Range of motion'); expect(de[P + 'ph.auf.n']).toBe('Herunterdrücken'); expect(de[P + 'ph.ab.n']).toBe('Zurückführen');
  expect(de[P + 'tiefe.s']).toContain('Das Bild zeigt diese Angaben.'); expect(de[P + 'tiefe.s']).not.toMatch(/höher als ACE|weiter als|je nachdem|was zuerst/);
  for (const k of ['tiefe.s', 'ablauf.3.s']) { expect(de[P + k], k).not.toMatch(/ACE (sagt|nennt für)|Brust|Rumpfs/); expect(en[P + k], k).not.toMatch(/ACE says|ACE gives a different|chest level|mid-line/); expect(de[P + k], k).toContain('ACE und ISSA nennen'); expect(en[P + k], k).toContain('ACE and ISSA give a different description'); }
  expect(de[P + 'ablauf.3.s']).toContain('Die Anleitung folgt für den Weg nach oben NFPT.'); expect(en[P + 'ablauf.3.s']).toContain('For the way up this guide follows NFPT.');
  expect(de[P + 'fehler.1.fix']).toContain('knapp über der Waagerechten'); expect(en[P + 'fehler.1.fix']).toContain('just past parallel'); expect(de[P + 'fehler.1.fix']).not.toMatch(/Rumpfs|ACE|Brust/); expect(en[P + 'fehler.1.fix']).not.toMatch(/mid-line|ACE|chest/);
  expect(de[P + 'abweichung']).toContain('Die Anleitung folgt NFPT.'); expect(en[P + 'abweichung']).toContain('This guide follows NFPT.');
  expect(en[P + 'punkt.2.s']).toContain('If you lock them out, this can result in injury to your elbows.'); expect(en[P + 'punkt.2.s']).not.toContain('Otherwise');
  expect(de[P + 'ablauf.1.s']).not.toMatch(/ISSA|Brusthöhe/); expect(en[P + 'ablauf.1.s']).not.toMatch(/ISSA|chest level/);
  expect(de[P + 'abbruch.3']).toMatch(/^Technikverlust: Die Ellbogen wandern nach vorn oder weg vom Körper/);
  expect(de[P + 'fehler.2.why']).not.toMatch(/Folge|führt|Verletzung|Belastung|dadurch/); expect(en[P + 'fehler.2.why']).not.toMatch(/as a result|because|therefore/i); expect(de[P + 'fehler.2.why']).toContain('vor dem Rumpf'); expect(en[P + 'fehler.2.why']).toContain('also in front of the torso');
  expect(de[P + 'fehler.2.fix']).toContain('Oberkörper senkrecht zum Boden und die Ellbogen direkt an deiner Seite');
  expect(de[P + 'abweichung']).toContain('Wohin die Handflächen zeigen, sagen ACE und NFPT nicht');
  expect(de[P + 'abweichung']).toContain('Keine der Quellen sagt, das Seil am Ende auseinanderzuziehen'); expect(en[P + 'abweichung']).toContain('none of the sources says to pull the rope apart at the end');
  expect(de[P + 'abweichung']).toContain('keine der vier Quellen nennt das Vorbeugen als Fehler'); expect(de[P + 'abweichung']).toContain('Sie sind möglicherweise auch für Menschen mit schwachem Trizeps oder schwacher Schulter schwer.');
  expect(de[P + 'bildnote']).toContain('Unten liegt die Hand im Bild im Umriss des Oberschenkels.'); expect(en[P + 'bildnote']).toContain('At the bottom the hand overlaps the thigh in the picture.'); expect(en[P + 'bildnote']).toContain('How the strand bends at the fist is schematic.');
  expect([...en[P + 'abweichung'].matchAll(/rope apart/g)], 'rope apart in abweichung').toHaveLength(3); expect(all.filter((k) => /ACE sagt auf der Seite zum Seil|ACE says on its page for the rope/.test(de[k] + en[k])), 'ACE-Seite heißt „kurze Seite“').toEqual([]);
  expect(de[P + 'abweichung']).toContain('vor oder neben den Oberschenkeln'); expect(en[P + 'abweichung']).toContain('in front of or next to your thighs');
  expect(all).toHaveLength(57);
});

test('Bestand (X5d2-E15): alle freigegebenen Datensätze prüfen ohne Meldung; mit „Trizeps Pushdown Seil“ sind zwanzig Übungen freigegeben (FREI = true); kein Datensatz ist mehr nicht freigegeben; Bausteine der älteren Pakete bleiben; „Trizeps Pushdown SZ“ hat keinen Datensatz', () => {
  for (const n of Object.keys(X.data).filter((m) => X.data[m].abgenommen)) expect(X.check(n), n).toEqual([]);
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === true)).toHaveLength(FREI ? 28 : 27);   /* geändert mit der Freischaltung X7: achtundzwanzig freigegebene Datensätze (drei Blätter Seitheben Maschine, vorher 25) */
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === false)).toEqual(FREI ? [] : [name]);
  expect(X.data['Trizeps Pushdown'].abgenommen).toBe(true); expect(X.data['Trizeps Überkopf Kurzhantel'].abgenommen).toBe(true); expect(X.data['Kurzhantel Seitheben'].abgenommen).toBe(true); expect(X.data['Hammer Curl'].abgenommen).toBe(true); expect(X.data['Pulldown breit'].abgenommen).toBe(true);
  for (const g of ['boden', 'kurzhantel', 'kurzhantel_steil', 'kurzhantel_neutral', 'kurzhantel_haengend', 'zug_oben', 'sitz_polster', 'kabelzug_stand', 'zugstange', 'kabelzug_seil', 'seilgriff']) expect(X.gears[g], g).toBeTruthy();
  expect(X.data['Trizeps Pushdown SZ']).toBeUndefined();
  expect(Object.keys(X.data).filter((n) => !X.data[n].texte)).toEqual([]);
});
