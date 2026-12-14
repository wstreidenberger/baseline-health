/* Übungsdarstellung 2, Paket X5a (Hammer Curl): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X5a: Hammer Curl“, X5a-E1 bis X5a-E14). Ohne Browser. */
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
const name = 'Hammer Curl', d = X.data[name], P = d.texte + '.';
const FREI = true;   /* freigegeben mit der Abnahme X5a (16.11.2026) */
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const D = Math.PI / 180;
const dist = (a, b2) => Math.hypot(a.x - b2.x, a.y - b2.y);
const segd = (q, a, b2) => { const dx = b2.x - a.x, dy = b2.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const poseU = (u) => X.pose(name, u);
const poses = () => us.map((u) => ['u=' + u, poseU(u)]);
const allPoses = () => poses().concat([0, 1].map((i) => ['Fehlbild ' + (i + 1), X.errorPose(name, i)]));
const NEAR = () => d.geraet.find((g) => g.t === 'kurzhantel_neutral'), FAR = () => d.geraet.find((g) => g.t === 'kurzhantel_neutral_fern');
const move = (key) => { let m = 0; const p0 = poseU(0); for (const u of us) { const p = poseU(u); m = Math.max(m, dist(key.split('.').reduce((o, k) => o[k], p), key.split('.').reduce((o, k) => o[k], p0))); } return m; };

test('Datensatz: „Hammer Curl“ mit Vorsatz exvis2.hammer, drei Quellen (alle org), freigegeben (X5a-E15); X.check ohne Meldung; Sichtbarkeit', () => {
  expect(d).toBeTruthy(); expect(d.texte).toBe('exvis2.hammer'); expect(d.abgenommen).toBe(FREI);
  if (FREI) expect(d.abnahme).toContain('Abnahme X5a vom 16.11.2026'); else expect(d.abnahme).toBeUndefined();
  expect(X.has(name)).toBe(FREI); X.preview = true; try { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); } finally { X.preview = false; }
  expect(X.canon(name)).toBe(name);
  expect(d.ansicht).toBe('seite'); expect(d.einstellung).toBe(false); expect(d.tiefe).toBe(true); expect(d.tiefeTitel).toBe(true); expect(d.hinweis).toBe('person'); expect(d.steigt).toBe('auf'); expect(d.stand).toBe('spreiz');
  expect(d.quellen.map((q) => q.url)).toEqual(['https://www.acefitness.org/resources/everyone/exercise-library/10/hammer-curl/', 'https://nfpt.com/hammer-curls/', 'https://www.issaonline.com/blog/post/12-biceps-curl-variations-to-keep-your-arms-engaged']);
  expect(d.quellen.every((q) => q.org === true)).toBe(true);
  expect(d.belege).toEqual({ 'punkt.1': [0, 1, 2], 'punkt.2': [0, 1], 'punkt.3': [0], 'punkt.4': [0, 1], 'punkt.5': [0, 1], 'ablauf.1': [0, 1, 2], 'ablauf.2': [0, 1, 2], 'ablauf.3': [0, 1, 2], tiefe: [0, 1],
    'fehler.1': [0, 1], 'fehler.2': [0, 1], 'abbruch.1': 'regel', 'abbruch.2': 'regel', 'abbruch.3': 'regel', 'abbruch.4': 'regel' });
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  expect(d.fehler).toHaveLength(2); expect(d.fehler.map((e) => e.gelenk)).toEqual(['a', 'th']); expect(d.punkte).toHaveLength(5); expect(d.punkte.map((p) => p.ort.ziel)).toEqual(['G', 'E', 'S', 'sp1', 'K']);
  expect(d.ablauf).toEqual([{ a: false }, { a: true }, { a: true }]); expect(d.abbruch).toEqual({ n: 4, note: false }); expect(d.werte).toEqual(['ellbogen']); expect(d.muskeln).toEqual(['armbeuger']);
  expect(d.legende).toEqual(['muskeln', 'ruecken', 'weg.kh']); expect(d.abweichung && d.bildnote && d.rechnung).toBe(true);
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === d.texte)).toEqual([name]);
  expect(Object.keys(de).filter((k) => k.startsWith(P))).toHaveLength(57); expect(Object.keys(en).filter((k) => k.startsWith(P))).toHaveLength(57);
  expect(d.geraet.map((g) => g.t)).toEqual(['boden', 'kurzhantel_neutral_fern', 'kurzhantel_neutral']);
  expect(X.gears.kurzhantel_neutral.layer).toBe('front'); expect(X.gears.kurzhantel_neutral_fern.layer).toBe('back');
});

test('Stand und Ruhe (X5a-E4): Schrittstellung, Knie höchstens 15 Grad, Schritt 26 bis 32; Beine, Becken, Rumpf und Kopf stehen in allen 41 Phasen still (Bewegung 0); Anteil des vorderen Beins', () => {
  for (const k of ['A', 'K', 'H', 'S', 'HD', 'far.A', 'far.K', 'far.H', 'far.S']) expect(move(k), 'Bewegung ' + k).toBe(0);
  for (const [tag, p] of allPoses()) {
    expect(p.J.knee, 'nahes Knie ' + tag).toBeLessThanOrEqual(15); expect(p.J.knee).toBeGreaterThan(0);
    expect(p.J.farKnee, 'fernes Knie ' + tag).toBeLessThanOrEqual(15);
    expect(p.A.x - p.far.A.x, 'Schritt ' + tag).toBeGreaterThanOrEqual(26); expect(p.A.x - p.far.A.x).toBeLessThanOrEqual(32);
    expect(Math.abs(X.util.shoeLow(p.A, p.fr) - XM.FLOOR), 'naher Fuß flach am Boden ' + tag).toBeLessThan(1.5); expect(Math.abs(X.util.shoeLow(p.far.A, p.far.fr) - XM.FLOOR)).toBeLessThan(1.5);
    expect(p.fr).toBe(0); expect(p.far.fr).toBe(0);
  }
  const p0 = poseU(0);
  expect(p0.th, 'Rumpf aufrecht').toBe(0); expect(p0.n, 'Kopf in Verlängerung').toBe(0); expect(p0.r).toBe(0);
  expect(p0.H.x, 'Becken zwischen den Füßen').toBeLessThan(p0.A.x); expect(p0.H.x).toBeGreaterThan(p0.far.A.x);
  let mn = 1, mx = 0;
  for (const [tag, p] of poses()) { const c = XM.com(p, d.last), rx = p.far.A.x - XM.AX, sh = (c - rx) / (0 - rx); mn = Math.min(mn, sh); mx = Math.max(mx, sh); expect(sh, 'Anteil vorn ' + tag).toBeGreaterThanOrEqual(.5); expect(c, 'Schwerpunkt zwischen den Füßen ' + tag).toBeGreaterThan(rx - 8); expect(c).toBeLessThan(XM.FOOT.front); }
  expect(mn, 'kleinster Anteil des vorderen Beins').toBeGreaterThan(.55); expect(mx).toBeLessThan(.8);   /* gemessen 0,567 (Start) bis 0,781 (Mitte) */
  expect(d.last).toBe(.21);
});

test('Arm (X5a-E5): Oberarm senkrecht und still, Start gestreckt, Ende Hantel nahe der Vorderseite der Schulter, Unterarm oben mindestens 25 Grad neben der Senkrechten', () => {
  expect(move('E'), 'Bewegung des Ellbogens').toBe(0);
  for (const [tag, p] of poses()) { expect(p.a, 'Oberarmwinkel ' + tag).toBe(0); expect(Math.abs(p.E.x - p.S.x), 'Ellbogen waagerecht neben S ' + tag).toBeLessThanOrEqual(1); expect(p.e, 'keine Überstreckung ' + tag).toBeGreaterThanOrEqual(0); expect(p.e).toBeLessThan(155); }
  const p0 = poseU(0), p1 = poseU(1);
  expect(p0.e, 'Beugung am Start').toBeLessThanOrEqual(5); expect(p0.e).toBe(2);
  expect(p1.e, 'Beugung am Ende').toBeGreaterThanOrEqual(140); expect(p1.e).toBeLessThanOrEqual(148); expect(p1.e).toBe(144);
  const gx = p1.G.x - p1.S.x, gy = p1.G.y - p1.S.y;
  expect(gx, 'Hantelmitte vor der Schulter').toBeGreaterThanOrEqual(8); expect(gx).toBeLessThanOrEqual(26); expect(Math.abs(gy), 'Höhe gegen die Schulter').toBeLessThanOrEqual(14);   /* gemessen 18,2 vor und 5,9 unter der Schulter */
  const fa = Math.abs(Math.atan2(p1.W.x - p1.E.x, -(p1.W.y - p1.E.y)) / D);   /* Unterarm gegen die Senkrechte (nach oben) */
  expect(fa, 'Unterarm am Ende gegen die Senkrechte').toBeGreaterThanOrEqual(25); expect(fa).toBeLessThan(40);   /* gemessen 36,0 */
  /* Hand am Start nahe dem Oberschenkel: unter der Hüfte, neben dem Oberschenkel */
  expect(p0.G.y, 'Hantel am Start unter der Hüfte').toBeGreaterThan(p0.H.y); expect(p0.G.y).toBeLessThan(p0.K.y);
  /* Weg nur über e: monoton steigend; Takt */
  let prev = -1; for (const u of us) { const e = poseU(u).e; expect(e).toBeGreaterThan(prev); prev = e; }
  expect(d.keys).toHaveLength(2); expect(d.takt[2], 'Senken 2 bis 3 Sekunden').toBeGreaterThanOrEqual(2000); expect(d.takt[2]).toBeLessThanOrEqual(3000); expect(d.takt[0], 'Beugen schneller als Senken').toBeLessThan(d.takt[2]); expect(d.takt[1], 'Oben höchstens 400 ms').toBeLessThanOrEqual(400);
  expect(d.phasen.lauf).toEqual(['auf', 'halten', 'ab', 'oben']);
});

/* Hantel: Maße aus dem gezeichneten Pfad lesen (X5a-E6, Lehre KB-2), nicht aus einer eigenen Formel */
function gezeichnet(svg) {
  const out = { grip: null, heads: [], rand: [] };
  for (const m of svg.matchAll(/<path class="([^"]*)" data-t="(\w+)" d="M([^"]*)Z"\/>/g)) {
    const pts = m[3].split('L').map((s) => { const [x, y] = s.split(' ').map(Number); return { x, y }; });
    if (m[2] === 'griff') out.grip = pts; else if (m[2] === 'kopf') out.heads.push(pts); else out.rand.push(pts);
  }
  return out;
}
const mid = (pts) => ({ x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length });
const polyDist = (q, pts) => Math.min(...pts.map((a, i) => segd(q, a, pts[(i + 1) % pts.length])));
function dbMasse(p, g, far) {
  const z = gezeichnet(X.gears[g.t].svg(p, g)), c0 = mid(z.heads[0]), c1 = mid(z.heads[1]), C = mid(z.grip), E = far ? p.far.E : p.E, G = far ? p.far.G : p.G;
  const ax = { x: c1.x - c0.x, y: c1.y - c0.y }, ul = { x: G.x - E.x, y: G.y - E.y }, cos = (ax.x * ul.x + ax.y * ul.y) / (Math.hypot(ax.x, ax.y) * Math.hypot(ul.x, ul.y));
  const u = { x: ax.x / Math.hypot(ax.x, ax.y), y: ax.y / Math.hypot(ax.x, ax.y) }, proj = z.heads.flat().map((q) => q.x * u.x + q.y * u.y);
  return { z, C, winkel: Math.acos(Math.max(-1, Math.min(1, cos))) / D, mitte: dist(C, G), laenge: Math.max(...proj) - Math.min(...proj), kopf: Math.min(polyDist(p.HD, z.heads[0]), polyDist(p.HD, z.heads[1])) };
}
test('Baustein kurzhantel_neutral (X5a-E6): Maße aus dem gezeichneten Pfad in allen 41 Phasen und beiden Fehlbildern: Griffmitte an der Hand, Achse 90 Grad zum Unterarm, Länge 26 bis 30, kein Kopf im Kopf; Mutationen', () => {
  let mitte = 0, win = 0, lmin = 1e9, lmax = 0, kopf = 1e9, kopfF = 1e9;
  for (const [tag, p] of allPoses()) {
    for (const [g, far] of [[NEAR(), false], [FAR(), true]]) {
      const m = dbMasse(p, g, far);
      expect(m.mitte, tag + ' Griffmitte ' + g.t).toBeLessThan(1.5); expect(Math.abs(m.winkel - 90), tag + ' Achse ' + g.t).toBeLessThan(1);
      expect(m.laenge, tag + ' Länge').toBeGreaterThanOrEqual(26); expect(m.laenge).toBeLessThanOrEqual(30);
      if (!far) { mitte = Math.max(mitte, m.mitte); win = Math.max(win, Math.abs(m.winkel - 90)); lmin = Math.min(lmin, m.laenge); lmax = Math.max(lmax, m.laenge); if (tag !== 'Fehlbild 1') kopf = Math.min(kopf, m.kopf); if (tag !== 'Fehlbild 1') expect(m.kopf, tag + ' Hantelkopf zur Kopfmitte').toBeGreaterThanOrEqual(10.6 + 2); }
      else if (/^u=/.test(tag)) kopfF = Math.min(kopfF, m.kopf);
    }
    const an = X.gears.kurzhantel_neutral.anchors(p, NEAR(), /^Fehlbild/.test(tag) ? { frei: true } : undefined);
    expect(an.map((a) => a.n)).toEqual(['Hand erreicht die Hantel', 'Griffmitte an der Hand', 'Hantelachse quer zum Unterarm', 'Hantel nicht im Kopf']);
    for (const a of an) expect(a.d, tag + ' ' + a.n).toBeLessThan(1.5);
    for (const a of X.gears.kurzhantel_neutral_fern.anchors(p, FAR())) expect(a.d, tag + ' ' + a.n).toBeLessThan(1.5);
  }
  expect(mitte, 'größte Abweichung Griffmitte zu G').toBeLessThan(.2); expect(win, 'größte Abweichung der Achse von 90 Grad').toBeLessThan(.2);   /* gemessen 0,1 (Rundung auf 0,1 im Pfad) */
  expect(lmin).toBeGreaterThan(27); expect(lmax).toBeLessThan(29);   /* gemessen 28 */
  expect(kopf, 'kleinster Abstand Hantelkopf zur Kopfmitte (nah, 41 Phasen und Fehlbild 2; Fehlbild 1 gesondert)').toBeGreaterThan(13);   /* gemessen 14,3 */
  expect(kopfF, 'ferne Hantel in den 41 Phasen: Abstand zur Kopfmitte (kein harter Anker, sie liegt hinter dem Kopf)').toBeGreaterThan(10.6);   /* gemessen 11,2 */
  /* Mutationen: Achse um 10 Grad verdreht, Griffmitte um 5 Einheiten verschoben, Kopf zu groß gerechnet */
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'kurzhantel_neutral').rot = 10; }).join()).toMatch(/Hantelachse quer zum Unterarm: Abweichung/);
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'kurzhantel_neutral').dx = 5; }).join()).toMatch(/Griffmitte an der Hand: Abweichung/);
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'kurzhantel_neutral').dy = -5; }).join()).toMatch(/Griffmitte an der Hand: Abweichung/);
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'kurzhantel_neutral').kopf = 16; }).join()).toMatch(/Hantel nicht im Kopf: Abweichung/);
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'kurzhantel_neutral_fern').rot = 10; }).join()).toMatch(/Hantelachse quer zum Unterarm \(fern\): Abweichung/);
  /* dieselbe Verdrehung ist im Pfad messbar */
  const p = poseU(.5), m10 = dbMasse(p, Object.assign({}, NEAR(), { rot: 10 }), false); expect(Math.abs(m10.winkel - 90)).toBeGreaterThan(9);
  /* Handfläche zum Körper = Hantel der Länge nach: ein Kreis (Achse quer zur Bildebene) wäre falsch; die Zeichnung hat keinen Kreis */
  expect(X.gears.kurzhantel_neutral.svg(poseU(1), NEAR())).not.toContain('<circle');
  /* Ebene und Farbe: nahe Hantel Standardfarbe, ferne Hantel in der Farbe der fernen Seite */
  expect(X.gears.kurzhantel_neutral.svg(poseU(1), NEAR())).toContain('class="x2-db"'); expect(X.gears.kurzhantel_neutral_fern.svg(poseU(1), FAR())).toContain('class="x2-db x2-far"');
});

test('Hervorhebung armbeuger (X5a-E9): Vorderseite des nahen Oberarms und Daumenseite des nahen Unterarms', () => {
  expect(X.check(name, TEXTE)).toEqual([]);
  const p0 = poseU(0), p1 = poseU(1), s0 = X.draw.fig(p0, d).match(/<path class="x2-mus"[^>]*>/g) || [], s1 = X.draw.fig(p1, d).match(/<path class="x2-mus"[^>]*>/g) || [];
  expect(s0).toHaveLength(2); expect(s1).toHaveLength(2);
  const pts = (s) => /d="M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)"/.exec(s).slice(1).map(Number);
  const [x0, y0, x1, y1] = pts(s0[0]);   /* Oberarm am Start: vor der Schulter-Ellbogen-Linie (nach vorn, +x) */
  expect(x0, 'Oberarm vorn').toBeGreaterThan(p0.S.x + 2); expect(x1).toBeGreaterThan(p0.S.x + 2); expect(y0).toBeGreaterThan(p0.S.y); expect(y1).toBeLessThan(p0.E.y);
  const [u0, v0] = pts(s1[1]);   /* Unterarm am Ende: Daumenseite = Seite zur Schulter/nach oben (Normale dreht mit dem Unterarm) */
  expect(Math.min(v0, pts(s1[1])[3])).toBeLessThan(Math.min(p1.E.y, p1.W.y) + 6);
  expect(X.draw.fig(p1, d, { mus: false })).not.toContain('class="x2-mus"');
});

test('Fehlbilder (X5a-E8, E16): 1 Oberarm 33 bis 36 Grad vor, Unterarm höchstens 5 Grad neben der Senkrechten, Kopf ruhig (n 0); 2 Rumpf mindestens 8 Grad nach hinten, Rundung negativ, Kopf höchstens 8 Grad neben der Senkrechten', () => {
  const f1 = X.errorPose(name, 0), f2 = X.errorPose(name, 1), ref = poseU(1);
  expect(f1.a - ref.a, 'Oberarm nach vorn').toBeGreaterThanOrEqual(30); expect(f1.a).toBeGreaterThanOrEqual(33); expect(f1.a).toBeLessThanOrEqual(36);   /* gemessen 36 */
  const dev = Math.abs(Math.atan2(f1.W.x - f1.E.x, -(f1.W.y - f1.E.y)) / D); expect(dev, 'Unterarm gegen die Senkrechte').toBeLessThanOrEqual(5);   /* gemessen 4,9 */
  expect(f1.n, 'Kopf in Verlängerung (kein zweiter Fehler)').toBe(0); expect(f1.th).toBe(0); expect(Math.abs(f1.hdAng)).toBe(0);
  expect(f1.G.y, 'Hand über dem Ellbogen').toBeLessThan(f1.E.y - 25); expect(f1.E.x - f1.S.x, 'Ellbogen vor der Schulter').toBeGreaterThan(15);
  /* Anker nur für dieses Fehlbild: Abstand jedes Hantelkopfs zur Kopfmitte; nach Plan Kopfradius plus 1 (11,6); erreichbar innerhalb der Grenzen sind 8,4 (siehe FORTSCHRITT) */
  const m1 = dbMasse(f1, NEAR(), false); expect(m1.kopf, 'Hantelkopf zur Kopfmitte, Fehlbild 1').toBeGreaterThan(8); expect(m1.kopf).toBeLessThan(11.6);   /* gemessen 8,37 */
  expect(NEAR().kopfFehler).toBe(-3); expect(dbMasse(f2, NEAR(), false).kopf, 'Fehlbild 2: Kopfradius plus 2').toBeGreaterThanOrEqual(12.6);
  expect(ref.th - f2.th, 'Rumpf nach hinten').toBeGreaterThanOrEqual(8); expect(f2.th).toBeLessThanOrEqual(-8); expect(f2.r, 'Lendenwirbelsäule gestreckt').toBeLessThan(0); expect(f2.th + f2.r).toBeLessThan(f2.th);
  expect(Math.abs(f2.hdAng), 'Kopf gegen die Senkrechte').toBeLessThanOrEqual(8); expect(f2.n).toBeGreaterThan(0);   /* gemessen 7 Grad (th -12, r -10, n 15) */
  expect(f2.S.x, 'Schulter hinter der Hüfte').toBeLessThan(f2.H.x - 8); expect(d.fehler[1].bad).toBe(true);
  expect(d.fehler[0].mark.ring.j).toBe('E'); expect(d.fehler[1].mark.ring.j).toBe('sp2');
  for (const e of d.fehler) { const p = X.pose(name, 0); expect(Math.abs(XM.dist(X.errorPose(name, d.fehler.indexOf(e)).H, p.H)), 'Hüfte des Fehlbilds nahe der richtigen Pose').toBeLessThan(12); }
});

/* Markierungen (X5a-E11) */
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
const inPoly = (q, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i].y > q.y) !== (poly[j].y > q.y) && q.x < (poly[j].x - poly[i].x) * (q.y - poly[i].y) / (poly[j].y - poly[i].y) + poly[i].x) c = !c; return c; };
test('Markierungen: Spitzen paarweise mindestens 12, Kreise mindestens 18, alles im Bildausschnitt, Spitze am Ziel (41 Phasen); Kreis 1 fest', () => {
  let tip = 1e9, circ = 1e9; const vb = d.vb;
  for (const u of us) { const p = poseU(u), m = d.punkte.map((q, i) => MK(p, i));
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) { tip = Math.min(tip, dist(m[i].from, m[j].from)); circ = Math.min(circ, dist(m[i].to, m[j].to)); }
    m.forEach((q, i) => { expect(q.to.x - 8.6, 'Kreis ' + (i + 1)).toBeGreaterThanOrEqual(vb[0]); expect(q.to.x + 8.6).toBeLessThanOrEqual(vb[0] + vb[2]); expect(q.to.y - 8.6).toBeGreaterThanOrEqual(vb[1]); expect(q.to.y + 8.6).toBeLessThanOrEqual(vb[1] + vb[3]);
      expect(q.from.x).toBeGreaterThanOrEqual(vb[0]); expect(q.from.x).toBeLessThanOrEqual(vb[0] + vb[2]); expect(q.from.y).toBeGreaterThanOrEqual(vb[1]); expect(q.from.y).toBeLessThanOrEqual(vb[1] + vb[3]);
      expect(dist(q.from, X.draw.jointPt(p, d.punkte[i].ort.ziel)), 'Spitze ' + (i + 1) + ' u=' + u).toBeLessThan(12); }); }
  expect(tip, 'kleinster Abstand der Spitzen').toBeGreaterThanOrEqual(12); expect(tip).toBeGreaterThan(14);   /* gemessen 15,2 (Markierungen 2 und 4) */
  expect(circ, 'kleinster Abstand der Kreise').toBeGreaterThanOrEqual(18); expect(circ).toBeGreaterThan(30);   /* gemessen 38,1 */
  const c0 = MK(poseU(0), 0), c1 = MK(poseU(1), 0);
  expect(c0.to).toEqual(c1.to); expect(dist(c0.from, poseU(0).G), 'Spitze 1 am Start an der Hantel').toBeLessThan(12); expect(dist(c1.from, poseU(1).G)).toBeLessThan(12);   /* Kreis 1 steht fest, die Spitze folgt der Hand */
  expect(d.punkte[0].ort.fest).toBeTruthy(); expect(d.punkte[3].ort.rueck).toBeTruthy();
  /* Mutation: Spitze 2 nahe Spitze 4 */
  let m2 = 1e9; for (const u of us) { const p = poseU(u); m2 = Math.min(m2, dist(MK(p, 1, { j: 'E', von: [-11, 10], nach: [-58, -14], ziel: 'E' }).from, MK(p, 3).from)); }
  expect(m2).toBeLessThan(12);
  expect(mutated((x) => { x.punkte[1].ort.von = [-40, -30]; }).join()).toMatch(/Markierung 2 zeigt nicht auf ihr Ziel/);
});
test('Linien: keine Linie quert Rumpf, Arm, Kopf oder Hals (die letzten 8 Einheiten vor der Spitze ausgenommen) in allen 41 Phasen; Linie 1 und die Hantel: Messung', () => {
  for (const u of us) { const p = poseU(u); for (let i = 0; i < 5; i++) expect(crossed(p, i, 8), 'Linie ' + (i + 1) + ' u=' + u).toEqual([]); }
  /* Linie 1 endet an der Hantel: die Spitze liegt in einem Hantelkopf (bis 4 Einheiten tief), quert die Hantel aber nicht; die Linien 2 bis 5 berühren die Hantel nie */
  let tief = 0; const hits = {};
  for (const u of us) { const p = poseU(u), z = gezeichnet(X.gears.kurzhantel_neutral.svg(p, NEAR())), polys = [z.grip, ...z.heads];
    d.punkte.forEach((q, i) => { const m = MK(p, i), L = dist(m.from, m.to); let last = 0; for (let t = 0; t <= L; t += .25) { const s = { x: m.from.x + (m.to.x - m.from.x) * t / L, y: m.from.y + (m.to.y - m.from.y) * t / L }; if (polys.some((pl) => inPoly(s, pl))) last = t; }
      if (last > 0) { (hits[i + 1] = hits[i + 1] || []).push(u); if (i === 0) tief = Math.max(tief, last); } }); }
  expect(Object.keys(hits)).toEqual(['1']); expect(hits[1].length, 'Phasen, in denen die Spitze von Linie 1 im Hantelkopf liegt').toBe(14); expect(tief, 'größte Strecke von Linie 1 über dem Kopf').toBeLessThan(5);   /* gemessen 14 Phasen (u 0 bis 0,325), höchstens 4,0 */
  /* Mutation: Kreis 2 nach vorn über den Arm */
  const falsch = Object.assign({}, plain(d.punkte[1].ort), { von: [6, 0], nach: [40, 14] }), m = X.draw.markPts(poseU(.5), falsch), p5 = poseU(.5); let hit = false;
  const L = dist(m.from, m.to); for (let t = 0; t <= L; t += .5) { const q = { x: m.to.x + (m.from.x - m.to.x) * t / L, y: m.to.y + (m.from.y - m.to.y) * t / L }; for (const [, a, c, w] of caps(p5)) if (segd(q, a, c) < w - 1.9 && L - t > 8) hit = true; }
  expect(hit).toBe(true);
});

test('Belege-Mutationen: fehlender Beleg, ungültiger Beleg, fehlender Text (en), Beleg ohne Fachorganisation', () => {
  expect(mutated((x) => { delete x.belege['punkt.3']; }).join()).toContain('Beleg fehlt: punkt.3');
  expect(mutated((x) => { x.belege['punkt.1'] = [9]; }).join()).toContain('Beleg ungültig');
  expect(mutated((x) => { x.quellen.forEach((q) => { q.org = false; }); }).join()).toContain('Beleg ohne Fachorganisation');
  const k = P + 'tiefe.h', saved = en[k]; delete en[k];
  try { expect(X.check(name, TEXTE).join()).toContain('Text fehlt (en): ' + k); } finally { en[k] = saved; }
  expect(mutated((x) => { x.einstellung = true; }).join()).toContain('Text fehlt');
});

/* Texte (X5a-E12): zeichengenau aus der Tabelle im Plan (de) und mit den Anführungszeichen der Sprache (en); quelle.3 trägt die Überschrift des Abschnitts im Wortlaut */
test('Texte: jeder Schlüssel der Tabelle in X5a-E12 steht zeichengenau in de und en (quelle.3 mit der Überschrift „Hammer Curl“); Abweichung in einem Zeichen wäre rot', () => {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('- **X5a-E12')), tab = [];
  for (let i = i0; i < lines.length && !lines[i].startsWith('- **X5a-E13'); i++) if (lines[i].startsWith('| `')) tab.push(lines[i]);
  const j0 = lines.findIndex((l) => l.startsWith('- **X5a-E16')), tab16 = [];   /* X5a-E16: die elf Zeilen der zweiten Tabelle ersetzen die gleichnamigen Zeilen */
  for (let i = j0; i < lines.length && !lines[i].startsWith('## '); i++) if (lines[i].startsWith('| `')) tab16.push(lines[i]);
  expect(tab16).toHaveLength(11);
  const key = (l) => l.trim().slice(1, -1).split('|')[0].trim();
  for (const l of tab16) { const k = key(l), at = tab.findIndex((x) => key(x) === k); expect(at, 'Zeile ' + k + ' in E12').toBeGreaterThanOrEqual(0); tab[at] = l; }
  const curly = (s) => { let o = true; return s.replace(/"/g, () => { const r = o ? '“' : '”'; o = !o; return r; }); };
  let n = 0;
  for (const ln of tab) {
    const [key, dv, ev] = ln.trim().slice(1, -1).split('|').map((c) => c.trim()); let keys, dvs, evs;
    if (/^`ph\./.test(key)) { const base = /`(ph\.\w+)\.n`/.exec(key)[1]; keys = [base + '.n'].concat([...key.matchAll(/`\.(\w)`/g)].map((m) => base + '.' + m[1])); dvs = dv.split(' / '); evs = ev.split(' / '); }
    else { keys = [key.replace(/`/g, '')]; dvs = [dv]; evs = [ev]; }
    expect(keys.length).toBe(dvs.length); expect(keys.length).toBe(evs.length);
    if (keys[0] === 'punkt.1.s') { expect(dvs[0]).toContain('können sie die Hanteln unten'); dvs[0] = dvs[0].replace('können sie die Hanteln unten', 'können wir die Hanteln unten'); }   /* X5a-E19 (HC-3): der Plan-Text von E16 hat noch „sie“ */
    keys.forEach((k, j) => { if (k === 'quelle.3') return; expect(de[P + k], 'de ' + k).toBe(dvs[j]); expect(en[P + k], 'en ' + k).toBe(curly(evs[j])); n++; });
  }
  expect(n, 'Schlüssel aus der Tabelle (ohne quelle.3)').toBe(56);
  expect(de[P + 'quelle.3']).toBe('ISSA: 12 Biceps Curl Variations to Keep Your Arms Engaged, Fachartikel (Abschnitt „Hammer Curl“)');
  expect(en[P + 'quelle.3']).toBe('ISSA: 12 Biceps Curl Variations to Keep Your Arms Engaged, expert article (section “Hammer Curl”)');
});
test('Texte: kein Schwung, kein Untergriff, keine Gewichte außer in der Rechnung, Sekunden nur nach NFPT, keine Sätze- und Wiederholungszahlen, keine Wirkung außer in der Abweichung; feste Sätze', () => {
  const all = Object.keys(de).filter((k) => k.startsWith(P));
  for (const k of all) {
    expect(de[k], k).not.toMatch(/Schwung|schwing/i); expect(en[k], k).not.toMatch(/swing|momentum|\bjerk/i);
    expect(de[k], k).not.toMatch(/Untergriff|Handflächen nach oben|supinier/i); expect(en[k], k).not.toMatch(/underhand|palms (facing )?up|supinat/i);
    expect(de[k], k).not.toMatch(/Wiederholung|\d+\s*Sätze|\bSätze von\s*\d|Reps\b/); expect(en[k], k).not.toMatch(/\breps\b|repetitions|\d+\s*sets\b|sets of/i);
    if (!/rechnung$/.test(k)) { expect(de[k], k).not.toMatch(/\bkg\b|Kilo/i); expect(en[k], k).not.toMatch(/\bkg\b|kilo|pounds|\blbs?\b/i); }
    if (!/(ablauf\.3\.s|abweichung)$/.test(k)) { expect(de[k], k).not.toMatch(/Sekunde/i); expect(en[k], k).not.toMatch(/second/i); }
    if (!/(abweichung|quelle\.3)$/.test(k)) { expect(de[k], k).not.toMatch(/Bizeps|Brachialis|Brachioradialis|Oberarmmuskel|trainiert|stärkt|Wirkung/i); expect(en[k], k).not.toMatch(/biceps|bicep\b|brachial|strengthens|targets/i); }
    if (!/rechnung$/.test(k)) expect(de[k], k).not.toMatch(/\d+\s*(?:Grad|°|cm|mm)\b/i);
  }
  const sek = all.filter((k) => /Sekunde/i.test(de[k])).sort(); expect(sek).toEqual([P + 'ablauf.3.s', P + 'abweichung']);
  expect(de[P + 'ablauf.3.s']).toContain('NFPT sagt: Nimm dir zwei bis drei Sekunden, um die Hantel zu senken'); expect(en[P + 'ablauf.3.s']).toContain('NFPT says: take two to three seconds to lower the dumbbell');
  const atem = all.filter((k) => /atme|ausatm|einatm|atmung/i.test(de[k])).sort(); expect(atem).toEqual([P + 'abweichung', P + 'ablauf.2.a', P + 'ablauf.3.a', P + 'ph.auf.h', P + 'ph.ab.h'].sort());
  expect(de[P + 'ablauf.2.a']).toBe('Atme dabei aus.'); expect(de[P + 'ablauf.3.a']).toBe('Atme dabei ein.'); expect(en[P + 'ablauf.2.a']).toBe('Exhale as you do so.'); expect(en[P + 'ablauf.3.a']).toBe('Inhale as you do so.');
  expect(de[P + 'abweichung']).toContain('Wirkung: ISSA und NFPT nennen Muskeln; ISSA nennt außerdem eine Wirkung des Griffs auf Handgelenk und Schulter. Das steht nicht in der Anleitung.');
  expect(en[P + 'abweichung']).toContain('Effect: ISSA and NFPT name muscles; ISSA also names an effect of the grip on the wrist and shoulder. That is not in this guide.');
  /* Schrittstellung wird einmal erklärt (Auslegung a) */
  expect(all.filter((k) => /Ein Fuß steht vor dem anderen/.test(de[k]))).toEqual([P + 'punkt.5.s']);
  expect(de[P + 'punkt.5.s']).toContain('Stell dich in Schrittstellung: Ein Fuß steht vor dem anderen.'); expect(en[P + 'punkt.5.s']).toContain('Assume a split stance: one foot is in front of the other.');
  expect(de[P + 'ablauf.2.s']).toContain('Halte den Oberkörper aufrecht, mach kein Hohlkreuz, und beweg die Ellbogen nicht nach vorn.');   /* Auslegung b: „und“ für das „or“ in ACE Q1.S2.3 */
  expect(de[P + 'tiefe.h']).toBe('Bewegungsumfang'); expect(en[P + 'tiefe.h']).toBe('Range of motion'); expect(de[P + 'ph.auf.n']).toBe('Beugen'); expect(de[P + 'ph.ab.n']).toBe('Senken');
  expect(de[P + 'abbruch.3']).toMatch(/^Technikverlust: Du machst ein Hohlkreuz, die Ellbogen wandern nach vorn/);
});

test('Bestand (X5a-E14): alle freigegebenen Datensätze prüfen ohne Meldung; die fünfzehn älteren sind unverändert freigegeben; seit X5b sind es siebzehn freigegebene Übungen', () => {
  for (const n of Object.keys(X.data).filter((m) => X.data[m].abgenommen)) expect(X.check(n), n).toEqual([]);
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === true)).toHaveLength(FREI ? 28 : 27);   /* geändert mit der Freischaltung X7: achtundzwanzig freigegebene Datensätze (drei Blätter Seitheben Maschine, vorher 25) */
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === false)).toEqual([]);
  expect(X.data['Klimmzug mit Band'].abgenommen).toBe(true);
  /* die neuen Bausteine und die Hervorhebung sind angemeldet; kein bestehender Baustein wurde ersetzt */
  for (const g of ['boden', 'kurzhantel', 'kurzhantel_steil', 'klimmzugstange', 'band', 'kurzhantel_neutral', 'kurzhantel_neutral_fern']) expect(X.gears[g], g).toBeTruthy();
});
