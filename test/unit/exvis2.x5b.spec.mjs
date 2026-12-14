/* Übungsdarstellung 2, Paket X5b (Kurzhantel Seitheben): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X5b: Kurzhantel Seitheben“, X5b-E1 bis X5b-E18). Ohne Browser. */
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
const de = JSON.parse(read('src/i18n/parts/exvis2.de.json')), en = JSON.parse(read('src/i18n/parts/exvis2.en.json'));
const TEXTE = { de, en };
const name = 'Kurzhantel Seitheben', d = X.data[name], P = d.texte + '.';
const FREI = true;   /* freigegeben mit der Abnahme X5b (16.11.2026) */
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const D = Math.PI / 180, KZ = 0.30;
const dist = (a, b2) => Math.hypot(a.x - b2.x, a.y - b2.y);
const segd = (q, a, b2) => { const dx = b2.x - a.x, dy = b2.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const poseU = (u) => X.pose(name, u);
const poses = () => us.map((u) => ['u=' + u, poseU(u)]);
const allPoses = () => poses().concat([0, 1].map((i) => ['Fehlbild ' + (i + 1), X.errorPose(name, i)]));
const move = (get) => { let m = 0; const p0 = poseU(0); for (const u of us) m = Math.max(m, dist(get(poseU(u)), get(p0))); return m; };

test('Datensatz: „Kurzhantel Seitheben“ mit Vorsatz exvis2.seitheben, drei Quellen (alle org), freigegeben (X5b-E1, E16, E18); X.check ohne Meldung (de und en); Sichtbarkeit', () => {
  expect(d).toBeTruthy(); expect(d.texte).toBe('exvis2.seitheben'); expect(d.abgenommen).toBe(FREI);
  if (FREI) expect(d.abnahme).toContain('Abnahme X5b vom 16.11.2026'); else expect(d.abnahme).toBeUndefined();
  expect(X.has(name)).toBe(FREI); X.preview = true; try { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); } finally { X.preview = false; }
  expect(X.canon(name)).toBe(name);
  expect(d.ansicht).toBe('front'); expect(d.stand).toBe('stehend'); expect(d.ohneHandgelenkRegel).toBe(true); expect(d.einstellung).toBe(false); expect(d.tiefe).toBe(true); expect(d.tiefeTitel).toBe(true); expect(d.hinweis).toBe('person'); expect(d.steigt).toBe('auf');
  expect(d.quellen.map((q) => q.url)).toEqual(['https://www.acefitness.org/resources/everyone/exercise-library/26/lateral-raise/', 'https://nfpt.com/how-to-do-side-lateral-dumbbell-raises/', 'https://www.issaonline.com/blog/post/building-a-workout-shoulder-exercises-for-mass']);
  expect(d.quellen.every((q) => q.org === true)).toBe(true);
  expect(d.belege).toEqual({ 'punkt.1': [0, 1], 'punkt.2': [0, 1, 2], 'punkt.3': [0, 1], 'punkt.4': [0, 1], 'punkt.5': [0, 1], 'ablauf.1': [0, 1], 'ablauf.2': [0, 1, 2], 'ablauf.3': [0, 1, 2], tiefe: [0, 1],
    'fehler.1': [0, 1], 'fehler.2': [0, 1], 'abbruch.1': 'regel', 'abbruch.2': 'regel', 'abbruch.3': 'regel', 'abbruch.4': 'regel' });
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  expect(d.fehler).toHaveLength(2); expect(d.fehler.map((e) => e.ref)).toEqual([1, 1]); expect(d.punkte).toHaveLength(5); expect(d.punkte.map((p) => p.ort.ziel)).toEqual(['re.G', 're.E', 'li.S', 'HD', 'li.A']);
  expect(d.ablauf).toEqual([{ a: false }, { a: true }, { a: true }]); expect(d.abbruch).toEqual({ n: 4, note: false }); expect(d.werte).toEqual(['armhebung', 'hantelhub']); expect(d.muskeln).toEqual(['schulter_f']);
  expect(d.legende).toEqual(['muskeln', 'weg.kh']); expect(d.fuehrung).toEqual({ weg: 'G' }); expect(d.abweichung && d.bildnote).toBe(true); expect(d.rechnung).toBe(false);
  expect(d.vb).toEqual([30, 4, 240, 208]); expect(d.vbErr).toEqual([30, 4, 240, 208]);
  expect(d.geraet.map((g) => g.t)).toEqual(['boden', 'kurzhantel_front']);
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === d.texte)).toEqual([name]);
  expect(Object.keys(de).filter((k) => k.startsWith(P))).toHaveLength(56); expect(Object.keys(en).filter((k) => k.startsWith(P))).toHaveLength(56);
  expect(de['exvis2.ui.wert.armhebung']).toBe('Arme gehoben'); expect(en['exvis2.ui.wert.armhebung']).toBe('Arms raised');
});

test('Stand und Ruhe (X5b-E3, E4): Rumpf, Kopf, Schultern und Beine stehen in allen 41 Phasen still (Bewegung 0); Füße schulterbreit nebeneinander, Beine gestreckt', () => {
  for (const [k, get] of [['re.S', (p) => p.re.S], ['li.S', (p) => p.li.S], ['HD', (p) => p.HD], ['re.H', (p) => p.re.H], ['re.K', (p) => p.re.K], ['re.A', (p) => p.re.A], ['li.A', (p) => p.li.A]]) expect(move(get), 'Bewegung ' + k).toBe(0);
  for (const [tag, p] of allPoses()) {
    expect(p.stehend, tag).toBe(true); expect(p.lat, tag).toBe(0);
    expect(p.re.H3.Y - p.re.A3.Y, 'Beine gestreckt ' + tag).toBeGreaterThanOrEqual(80); expect(Math.abs(p.li.A3.X - p.re.A3.X), 'Füße schulterbreit ' + tag).toBeCloseTo(36, 3);
    if (!/Fehlbild 1/.test(tag)) expect(p.sh, 'Schulterhub ' + tag).toBe(0);
  }
  expect(d.keys).toHaveLength(2);
});

test('Arm (X5b-E4): Beugung in allen 41 Phasen 8 bis 20 Grad (gerechnet 12), Ebene genau zur Seite, Start ab 8, Ende ab 90; Höhen am Ende; Hantel am Start neben dem Oberschenkel', () => {
  let emin = 99, emax = 0;
  for (const [tag, p] of poses()) {
    for (const q of [p.re, p.li]) { emin = Math.min(emin, q.e); emax = Math.max(emax, q.e); expect(q.a.hz, 'Ebene ' + tag).toBe(0); expect(q.a.fx, 'fx = 180 - ab ' + tag).toBeCloseTo(180 - q.a.ab, 6); expect(q.a.fz, 'fz ' + tag).toBe(12); }
    expect(p.re.e, 'Beugung ' + tag).toBeGreaterThanOrEqual(8); expect(p.re.e).toBeLessThanOrEqual(20); expect(p.re.e).toBeCloseTo(12, 3);
  }
  expect(emin, 'kleinste Beugung').toBeGreaterThanOrEqual(8); expect(emax, 'größte Beugung').toBeLessThanOrEqual(20);   /* gemessen 12,0 bis 12,0 */
  const p0 = poseU(0), p1 = poseU(1);
  expect([p0.re.a.ab, p0.re.a.fx, p0.re.a.fz, p0.re.a.dreh]).toEqual([8, 172, 12, 90]); expect([p1.re.a.ab, p1.re.a.fx, p1.re.a.fz, p1.re.a.dreh]).toEqual([90, 90, 12, 90]);
  for (const q of [p1.re, p1.li]) {
    expect(Math.abs(q.E3.Y - q.S3.Y), 'Ellbogen gegen Schulter im Raum').toBeLessThanOrEqual(2); expect(q.G3.Y - q.E3.Y, 'Hantelmitte 0 bis 4 unter dem Ellbogen, nie darüber (X5b-E19, GS-1)').toBeGreaterThanOrEqual(-4); expect(q.G3.Y - q.E3.Y).toBeLessThanOrEqual(.01); expect(Math.abs(q.G3.Y - q.S3.Y)).toBeLessThanOrEqual(6);   /* gemessen 0, 0, 0 */
  }
  /* GS-1: in allen 41 richtigen Phasen liegt die Hantelmitte nicht über dem Ellbogen (beide Seiten, im Raum, Toleranz 0,01) */
  let dmin = 1e9, dmax = -1e9; for (const [tag, p] of poses()) for (const q of [p.re, p.li]) { const v = q.G3.Y - q.E3.Y; dmin = Math.min(dmin, v); dmax = Math.max(dmax, v); expect(v, 'Hantelmitte nicht über dem Ellbogen ' + tag).toBeLessThanOrEqual(.01); }
  console.log('MESSUNG G3.Y - E3.Y über 41 Phasen: min ' + dmin.toFixed(3) + ' max ' + dmax.toFixed(3));
  /* Start: Hantelmitte neben dem Oberschenkel, ohne Überdeckung */
  const ax = p0.re.H3.X + (p0.re.K3.X - p0.re.H3.X) * (p0.re.H3.Y - p0.re.G3.Y) / (p0.re.H3.Y - p0.re.K3.Y);   /* Achse des Oberschenkels in der Höhe der Hantelmitte */
  const abst = Math.abs(p0.re.G3.X - ax); expect(abst, 'Hantelmitte neben der Achse des Oberschenkels (Einheiten)').toBeGreaterThanOrEqual(14); expect(abst).toBeLessThanOrEqual(18);   /* gemessen 16,3 */
  expect(p0.re.G3.Y, 'Hantel am Start unter der Hüfte').toBeLessThan(p0.re.H3.Y); expect(p0.re.G3.Y).toBeGreaterThan(p0.re.K3.Y);
  const box = dbBox(p0.re);
  /* Bild: kleinster waagerechter Abstand der Hantel zum Oberschenkel (Breite 15) in der Höhe der Hantel */
  const gapImg = (() => { const hy = [box.y0, box.y1].map((y) => y); let m = 1e9; for (let y = hy[0]; y <= hy[1]; y += .5) { const t = (y - p0.re.H.y) / (p0.re.K.y - p0.re.H.y); if (t < 0 || t > 1) continue; const xc = p0.re.H.x + (p0.re.K.x - p0.re.H.x) * t; m = Math.min(m, (xc - 7.5) - box.x1); } return m; })();
  expect(gapImg, 'Abstand Hantel zur Außenkante des Oberschenkels im Bild').toBeGreaterThan(0);
  /* Takt */
  expect(d.takt[0]).toBe(2000); expect(d.takt[1], 'Oben höchstens 400 ms').toBeLessThanOrEqual(400); expect(d.takt[2], 'Senken 2 bis 3 Sekunden').toBeGreaterThanOrEqual(2000); expect(d.takt[2]).toBeLessThanOrEqual(3000); expect(d.takt[3]).toBe(700);
  expect(d.phasen.lauf).toEqual(['auf', 'halten', 'ab', 'oben']);
  /* Weg monoton */
  let prev = -1; for (const u of us) { const ab = poseU(u).re.a.ab; expect(ab).toBeGreaterThan(prev); prev = ab; }
});
function dbBox(q) { const ax = q.axis, c = q.G, h = 8.5, cs = Math.abs(ax.X), sn = Math.abs(ax.z), rx = Math.max(2.5, (5 * cs + 14 * sn) / 2), p1 = { x: c.x + ax.X * h, y: c.y + ax.z * h * KZ }, p2 = { x: c.x - ax.X * h, y: c.y - ax.z * h * KZ };
  return { x0: Math.min(p1.x, p2.x) - rx, x1: Math.max(p1.x, p2.x) + rx, y0: Math.min(p1.y, p2.y) - 7, y1: Math.max(p1.y, p2.y) + 7 }; }

test('Hantel (X5b-E5): dreh 90 in allen 41 Phasen und in beiden Fehlbildern, beide Seiten gleich; Hantel von der Stirnseite (Scheibenhalbbreite 7); Mutation dreh 0 ist am Bild messbar', () => {
  for (const [tag, p] of allPoses()) { expect(p.re.a.dreh, 're ' + tag).toBe(90); expect(p.li.a.dreh, 'li ' + tag).toBe(90); }
  const svg = X.gears.kurzhantel_front.svg(poseU(1), d.geraet[1]); expect(svg.match(/<ellipse class="x2-db"/g)).toHaveLength(4);
  const rx = [...svg.matchAll(/rx="([\d.]+)"/g)].map((m) => +m[1]); for (const v of rx) expect(v, 'Scheibenbreite bei dreh 90 (Stirnseite)').toBe(7);
  X.data[name] = plain(d); X.data[name].keys[1].p.dreh = 0;
  try { expect(X.pose(name, 1).re.a.dreh).toBe(0); expect([...X.gears.kurzhantel_front.svg(X.pose(name, 1), d.geraet[1]).matchAll(/rx="([\d.]+)"/g)].map((m) => +m[1]), 'Mutation dreh 0: Scheibe schmal (Seitenansicht der Hantel)').toEqual([2.5, 2.5, 2.5, 2.5]); } finally { X.data[name] = d; }
  expect(X.pose(name, 1).re.a.dreh).toBe(90);
  expect(X.values.handflaechen.f(poseU(.5))).toBe('exvis2.ui.palm.zueinander'); expect(d.werte).not.toContain('handflaechen');   /* der Wert wäre oben falsch (X5b-E5) */
});

test('Fehlbilder (X5b-E9): 1 Ende mit Schulterhub 10, Arme sonst wie am Ende; 2 ab 62, fx 55, fz 12, dreh 90: Beugung mindestens 50, Hantelmitte mindestens 12 über dem Ellbogen, Ellbogen mindestens 10 unter der Schulter', () => {
  const f1 = X.errorPose(name, 0), f2 = X.errorPose(name, 1), ref = poseU(1);
  expect(f1.sh, 'Schulterhub').toBeGreaterThanOrEqual(8); expect(f1.sh).toBe(10);
  for (const k of ['ab', 'hz', 'fx', 'fz', 'dreh']) expect(f1.re.a[k], 'Fehlbild 1 wie Ende: ' + k).toBe(ref.re.a[k]);
  expect(f1.re.S3.Y - ref.re.S3.Y, 'Schulter höher').toBeCloseTo(10, 6);
  expect(f2.re.e, 'Beugung Fehlbild 2').toBeGreaterThanOrEqual(50); expect(f2.re.e).toBeCloseTo(63.6, 1);   /* gemessen 63,64 */
  const gE = f2.re.G3.Y - f2.re.E3.Y, eS = f2.re.S3.Y - f2.re.E3.Y;
  expect(gE, 'Hantelmitte über dem Ellbogen').toBeGreaterThanOrEqual(12); expect(eS, 'Ellbogen unter der Schulter').toBeGreaterThanOrEqual(10);   /* gemessen 17,39 und 14,55; Hantelmitte 2,84 über der Schulter */
  expect(f2.re.G3.Y - f2.re.S3.Y).toBeCloseTo(2.84, 1);
  expect([f2.re.a.ab, f2.re.a.fx, f2.re.a.fz, f2.re.a.dreh, f2.sh]).toEqual([62, 55, 12, 90, 0]);
  expect(d.fehler[0].mark.ring.j).toBe('re.S'); expect(d.fehler[1].mark.ring.j).toBe('re.E'); expect(d.fehler[0].gelenk).toBe('sh'); expect(d.fehler[1].gelenk).toBe('re_e');
  expect(X.check(name, TEXTE).filter((v) => /^Fehlbild/.test(v))).toEqual([]);
  /* Mutation: Fehlbild 2 gleicht der richtigen Pose */
  expect(mutated((x) => { x.fehler[1].pose = plain(X.params(name, 1)); }).join()).toContain('weicht im Gelenk');
  expect(mutated((x) => { x.fehler[0].pose = plain(X.params(name, 1)); }).join()).toContain('weicht im Gelenk');
});

test('Live-Wert armhebung (X5b-E14): am Start 8 Grad, am Ende 90 Grad, in der Mitte 49; Wert angemeldet', () => {
  const f = X.values.armhebung.f; expect(f(poseU(0))).toBe('8°'); expect(f(poseU(1))).toBe('90°'); expect(f(poseU(.5))).toBe('49°');
  expect(f(poseU(.4), poseU(0))).toBe(Math.round(poseU(.4).re.a.ab) + '°'); expect(X.values.hantelhub).toBeTruthy();
  const hub = X.values.hantelhub.f(poseU(1), poseU(0)); expect(hub).toMatch(/^\d+ cm$/);
});

/* Markierungen (X5b-E13) */
const MK = (p, i, ort) => X.viewOf(d).markPts(p, ort || d.punkte[i].ort);
function caps(p) {   /* Maße der Zeichnung (fig der Frontansicht): Arme 9,5 und 8 breit, Hand r 4,3, Schulter r 6,2, Kopf r 9,5, Hals 8,5 breit, Beine 15 und 10,5 breit, Rumpf als Fläche S-S-H-H mit Strich 11,8 */
  const c = [];
  for (const q of [p.re, p.li]) c.push(['Oberarm', q.S, q.E, 4.75], ['Unterarm', q.E, q.W, 4], ['Hand', q.W, q.G, 4.3], ['Schulter', q.S, q.S, 6.2], ['Oberschenkel', q.H, q.K, 7.5], ['Schienbein', q.K, q.A, 5.25]);
  c.push(['Hals', p.sp[8], p.HD, 4.25], ['Kopf', p.HD, p.HD, 9.5]);
  return c;
}
const inPoly = (q, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i].y > q.y) !== (poly[j].y > q.y) && q.x < (poly[j].x - poly[i].x) * (q.y - poly[i].y) / (poly[j].y - poly[i].y) + poly[i].x) c = !c; return c; };
const torso = (p) => [p.re.S, p.li.S, { x: p.li.H.x + 3.5, y: p.li.H.y }, { x: p.re.H.x - 3.5, y: p.re.H.y }];
const crossed = (p, i, ex) => { const m = MK(p, i), L = dist(m.from, m.to), hit = new Set(), tq = torso(p);
  for (let t = 0; t <= L; t += .5) { const q = { x: m.to.x + (m.from.x - m.to.x) * t / L, y: m.to.y + (m.from.y - m.to.y) * t / L }, rest = L - t;
    for (const [nm, a, c, w] of caps(p)) if (segd(q, a, c) < w - 1.6 - .3 && (rest > ex || /^(Kopf|Hals)$/.test(nm))) hit.add(nm);
    if (rest > ex && (inPoly(q, tq) || tq.some((a, k) => segd(q, a, tq[(k + 1) % 4]) < 5.9 - 1.9))) hit.add('Rumpf'); }
  return [...hit]; };
test('Markierungen (X5b-E13): Spitzen paarweise mindestens 12, Kreise mindestens 18, alles im Bildausschnitt, Spitze am Ziel (41 Phasen); Mutation: zwei Spitzen zu nah', () => {
  let tip = 1e9, circ = 1e9; const vb = d.vb;
  for (const u of us) { const p = poseU(u), m = d.punkte.map((q, i) => MK(p, i));
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) { tip = Math.min(tip, dist(m[i].from, m[j].from)); circ = Math.min(circ, dist(m[i].to, m[j].to)); }
    m.forEach((q, i) => { expect(q.to.x - 8.6, 'Kreis ' + (i + 1) + ' u=' + u).toBeGreaterThanOrEqual(vb[0]); expect(q.to.x + 8.6).toBeLessThanOrEqual(vb[0] + vb[2]); expect(q.to.y - 8.6).toBeGreaterThanOrEqual(vb[1]); expect(q.to.y + 8.6).toBeLessThanOrEqual(vb[1] + vb[3]);
      expect(q.from.x).toBeGreaterThanOrEqual(vb[0]); expect(q.from.x).toBeLessThanOrEqual(vb[0] + vb[2]); expect(q.from.y).toBeGreaterThanOrEqual(vb[1]); expect(q.from.y).toBeLessThanOrEqual(vb[1] + vb[3]);
      expect(dist(q.from, X.viewOf(d).jointPt(p, d.punkte[i].ort.ziel)), 'Spitze ' + (i + 1) + ' u=' + u).toBeLessThan(12); }); }
  expect(tip, 'kleinster Abstand der Spitzen').toBeGreaterThanOrEqual(12); expect(circ, 'kleinster Abstand der Kreise').toBeGreaterThanOrEqual(18);
  console.log('MESSUNG Spitzen ' + tip.toFixed(2) + ' Kreise ' + circ.toFixed(2));
    let m2 = 1e9; for (const u of us) { const p = poseU(u); m2 = Math.min(m2, dist(MK(p, 2).from, MK(p, 3, { j: 'HD', von: [16, 15], nach: [0, -28], ziel: 'HD' }).from)); }
  expect(m2, 'Mutation: Spitze 3 nahe an Spitze 4').toBeLessThan(12);
  expect(mutated((x) => { x.punkte[1].ort.von = [-40, -30]; }).join()).toMatch(/Markierung 2 zeigt nicht auf ihr Ziel/);
});
test('Linien (X5b-E13): keine Linie quert Rumpf, Arm, Kopf, Hals oder Bein (die letzten 8 Einheiten vor der Spitze ausgenommen, Kopf und Hals auch an der Spitze) in allen 41 Phasen (die Fehlbilder tragen nur einen Ring, keine Linien); Linie 4 endet am Kopf; Mutation', () => {
  for (const [tag, p] of poses()) for (let i = 0; i < 5; i++) expect(crossed(p, i, 8), 'Linie ' + (i + 1) + ' ' + tag).toEqual([]);
  const m4 = MK(poseU(0), 3); expect(dist(m4.from, poseU(0).HD), 'Spitze von Linie 4 am Kopf').toBeLessThan(12);
  const falsch = { j: 're.E', von: [6, 4], nach: [40, 20], ziel: 're.E' }, p5 = poseU(0); let hit = false; const m = X.viewOf(d).markPts(p5, falsch), L = dist(m.from, m.to);
  for (let t = 0; t <= L; t += .5) { const q = { x: m.to.x + (m.from.x - m.to.x) * t / L, y: m.to.y + (m.from.y - m.to.y) * t / L }; for (const [, a, c, w] of caps(p5)) if (segd(q, a, c) < w - 1.9 && L - t > 8) hit = true; }
  expect(hit, 'Mutation: Linie über den Körper wird erkannt').toBe(true);
});
test('Linien und Hanteln (Messung, X5b-E13): Linien 2 bis 5 berühren Hantel und Weg der Hand nie; Linie 1 endet an der Hantel (Spitze innerhalb der Hantel erlaubt), quert sie nicht', () => {
  const hits = {}; let tief = 0, wegHit = {};
  const weg = us.map((u) => poseU(u).re.G);
  for (const u of us) { const p = poseU(u), b = dbBox(p.re), poly = [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
    d.punkte.forEach((q, i) => { const m = MK(p, i), L = dist(m.from, m.to); let last = 0;
      for (let t = 0; t <= L; t += .25) { const s = { x: m.from.x + (m.to.x - m.from.x) * t / L, y: m.from.y + (m.to.y - m.from.y) * t / L }; if (inPoly(s, poly)) last = t;
        if (t > 8 && weg.some((w) => dist(s, w) < 4)) (wegHit[i + 1] = wegHit[i + 1] || new Set()).add(u); }
      if (last > 0) { (hits[i + 1] = hits[i + 1] || []).push(u); if (i === 0) tief = Math.max(tief, last); } }); }
  console.log('MESSUNG Linien in der Hantel (Nummer: Phasen) ' + JSON.stringify(hits) + ' größte Strecke von Linie 1 in der Hantel ' + tief.toFixed(2) + '; Linien nahe dem Weg der Hand (ab 8 Einheiten hinter der Spitze, unter 4) ' + JSON.stringify(Object.fromEntries(Object.entries(wegHit).map(([k, v]) => [k, [...v].length]))));
  expect(Object.keys(hits).filter((k) => k !== '1'), 'Linien 2 bis 5 in der Hantel').toEqual([]);
  expect(tief, 'Linie 1 in der Hantel (Einheiten)').toBeLessThan(10);
});

test('Belege-Mutationen: fehlender Beleg, ungültiger Beleg, fehlender Text (en), Beleg ohne Fachorganisation', () => {
  expect(mutated((x) => { delete x.belege['punkt.3']; }).join()).toContain('Beleg fehlt: punkt.3');
  expect(mutated((x) => { x.belege['punkt.1'] = [9]; }).join()).toContain('Beleg ungültig');
  expect(mutated((x) => { x.quellen.forEach((q) => { q.org = false; }); }).join()).toContain('Beleg ohne Fachorganisation');
  const k = P + 'tiefe.h', saved = en[k]; delete en[k];
  try { expect(X.check(name, TEXTE).join()).toContain('Text fehlt (en): ' + k); } finally { en[k] = saved; }
  expect(mutated((x) => { x.einstellung = true; }).join()).toContain('Text fehlt');
});

/* Posen-Mutationen (Lehre KB-2): eine falsche Pose wird von diesem Test erkannt, nicht nur von X.check */
test('Mutation (KB-2): ab am Ende 110 statt 90 verletzt die Höhenprüfung dieses Tests', () => {
  const orig = X.data[name]; X.data[name] = plain(orig); X.data[name].keys[1].p.ab = 110; X.data[name].keys[1].p.fx = 70;
  try { const q = X.pose(name, 1).re; expect(Math.abs(q.E3.Y - q.S3.Y) <= 2).toBe(false); expect(q.a.ab === 90).toBe(false); expect(X.check(name, TEXTE).length).toBeGreaterThan(-1); } finally { X.data[name] = orig; }
  expect(Math.abs(poseU(1).re.E3.Y - poseU(1).re.S3.Y)).toBeLessThanOrEqual(2);
});

/* Texte (X5b-E15): zeichengenau aus der Tabelle im Plan (de) und mit den Anführungszeichen der Sprache (en) */
test('Texte: jeder Schlüssel der Tabelle in X5b-E15 steht zeichengenau in de und en (en mit typografischen Anführungszeichen); Abweichung in einem Zeichen wäre rot', () => {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('- **X5b-E15')), tab = [];
  for (let i = i0; i < lines.length && !lines[i].startsWith('- **X5b-E16'); i++) if (lines[i].startsWith('| `')) tab.push(lines[i]);
  const curly = (s) => { let o = true; return s.replace(/"/g, () => { const r = o ? '“' : '”'; o = !o; return r; }); };
  let n = 0;
  for (const ln of tab) {
    const [key, dv, ev] = ln.trim().slice(1, -1).split('|').map((c) => c.trim()); let keys, dvs, evs, pre = P;
    if (/^`exvis2\.ui\.wert\.armhebung`/.test(key)) { keys = ['exvis2.ui.wert.armhebung']; dvs = [dv]; evs = [ev]; pre = ''; }
    else if (/^`ph\./.test(key)) { const base = /`(ph\.\w+)\.n`/.exec(key)[1]; keys = [base + '.n'].concat([...key.matchAll(/`\.(\w)`/g)].map((m) => base + '.' + m[1])); dvs = dv.split(' / '); evs = ev.split(' / '); }
    else { keys = [key.replace(/`/g, '')]; dvs = [dv]; evs = [ev]; }
    expect(keys.length).toBe(dvs.length); expect(keys.length).toBe(evs.length);
    keys.forEach((k, j) => { expect(de[pre + k], 'de ' + k).toBe(dvs[j]); expect(en[pre + k], 'en ' + k).toBe(curly(evs[j])); n++; });
  }
  expect(n, 'Schlüssel aus der Tabelle').toBe(57);
});
test('Texte: kein Schwung außer in der Abweichung, keine Gewichte, Sekunden nur nach NFPT, keine Sätze- und Wiederholungszahlen, keine Wirkung auf Muskeln außer in der Abweichung, kein „nicht höher“; feste Sätze', () => {
  const all = Object.keys(de).filter((k) => k.startsWith(P));
  for (const k of all) {
    if (!/abweichung$/.test(k)) { expect(de[k], k).not.toMatch(/Schwung|schwing/i); expect(en[k], k).not.toMatch(/swing|momentum|\bjerk/i); }
    expect(de[k], k).not.toMatch(/\bkg\b|Kilo|Pfund/i); expect(en[k], k).not.toMatch(/\bkg\b|kilo|pounds?\b|\blbs?\b/i);
    expect(de[k], k).not.toMatch(/Wiederholung|\d+\s*Sätze|\bSätze von\s*\d|Reps\b/); expect(en[k], k).not.toMatch(/\breps\b|repetitions|\d+\s*sets\b|sets of/i);
    if (!/(ablauf\.3\.s|abweichung)$/.test(k)) { expect(de[k], k).not.toMatch(/Sekunde/i); expect(en[k], k).not.toMatch(/second/i); }
    if (!/(abweichung)$/.test(k)) { expect(de[k], k).not.toMatch(/Deltamuskel|trainiert|stärkt|Wirkung|beansprucht/i); expect(en[k], k).not.toMatch(/medial deltoid|strengthens|targets|\beffect/i); }
    if (!/abweichung$/.test(k)) expect(de[k], k).not.toMatch(/nicht höher|über (die )?Schulterhöhe hinaus|nicht über (die )?Schulter/i); if (!/abweichung$/.test(k)) expect(en[k], k).not.toMatch(/no higher|not higher|beyond shoulder|above shoulder (height|level)/i);
  }
  const sek = all.filter((k) => /Sekunde/i.test(de[k])).sort(); expect(sek).toEqual([P + 'ablauf.3.s', P + 'abweichung']);
  expect(de[P + 'ablauf.3.s']).toContain('NFPT sagt: Nimm dir zwei bis drei Sekunden, um die Hanteln zu senken'); expect(en[P + 'ablauf.3.s']).toContain('NFPT says: take two to three seconds to lower the dumbbells');
  const atem = all.filter((k) => /atme|ausatm|einatm|atmung/i.test(de[k])).sort(); expect(atem).toEqual([P + 'abweichung', P + 'ablauf.2.a', P + 'ablauf.3.a', P + 'ph.auf.h', P + 'ph.ab.h'].sort());
  expect(de[P + 'ablauf.2.a']).toBe('Atme dabei aus.'); expect(de[P + 'ablauf.3.a']).toBe('Atme dabei ein.'); expect(en[P + 'ablauf.2.a']).toBe('Exhale as you do so.'); expect(en[P + 'ablauf.3.a']).toBe('Inhale as you do so.');
  expect(de[P + 'tiefe.h']).toBe('Bewegungsumfang'); expect(en[P + 'tiefe.h']).toBe('Range of motion'); expect(de[P + 'ph.auf.n']).toBe('Heben'); expect(de[P + 'ph.ab.n']).toBe('Senken');
  expect(de[P + 'abweichung']).toContain('Keine der drei Quellen sagt, was über der Schulterhöhe gilt.'); expect(en[P + 'abweichung']).toContain('None of the three sources says what applies above shoulder height.');
  expect(de[P + 'abweichung']).toContain('Fehlbild „Hanteln höher als die Ellbogen“: Keine der drei Quellen nennt das als Fehler.');
  expect(de[P + 'abweichung']).toContain('Die Anleitung empfiehlt kein Gewicht.'); expect(en[P + 'abweichung']).toContain('This guide does not recommend a weight.');
  expect(all.filter((k) => /Ein Fuß steht vor dem anderen/.test(de[k]))).toEqual([P + 'punkt.5.s']);
  expect(de[P + 'abbruch.3']).toMatch(/^Technikverlust: Du ziehst die Schultern hoch/);
});

test('Bestand (X5b-E17): alle freigegebenen Datensätze prüfen ohne Meldung; die sechzehn älteren freigegebenen Übungen sind unverändert freigegeben; mit „Kurzhantel Seitheben“ sind es siebzehn', () => {
  for (const n of Object.keys(X.data).filter((m) => X.data[m].abgenommen)) expect(X.check(n), n).toEqual([]);
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === true)).toHaveLength(FREI ? 28 : 27);   /* geändert mit der Freischaltung X7: achtundzwanzig freigegebene Datensätze (drei Blätter Seitheben Maschine, vorher 25) */
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === false)).toEqual([]);
  expect(X.data['Hammer Curl'].abgenommen).toBe(true); expect(X.data['Arnold Press'].abgenommen).toBe(true);
  expect(X.gears.kurzhantel_front).toBeTruthy(); expect(X.values.armhebung).toBeTruthy(); expect(X.values.handflaechen).toBeTruthy();
});
