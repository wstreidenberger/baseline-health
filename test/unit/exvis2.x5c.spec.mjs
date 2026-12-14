/* Übungsdarstellung 2, Paket X5c (Trizeps Überkopf Kurzhantel): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X5c: Trizeps Überkopf Kurzhantel“, X5c-E1 bis X5c-E15). Ohne Browser. */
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
const name = 'Trizeps Überkopf Kurzhantel', d = X.data[name], P = d.texte + '.';
const FREI = true;   /* freigegeben mit der Abnahme X5c (16.11.2026) */
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const D = Math.PI / 180;
const dist = (a, b2) => Math.hypot(a.x - b2.x, a.y - b2.y);
const segd = (q, a, b2) => { const dx = b2.x - a.x, dy = b2.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const poseU = (u) => X.pose(name, u);
const poses = () => us.map((u) => ['u=' + u, poseU(u)]);
const allPoses = () => poses().concat([0, 1].map((i) => ['Fehlbild ' + (i + 1), X.errorPose(name, i)]));
const HB = () => d.geraet.find((g) => g.t === 'kurzhantel_haengend');
const move = (key) => { let m = 0; const p0 = poseU(0); for (const u of us) { const p = poseU(u); m = Math.max(m, dist(key.split('.').reduce((o, k) => o[k], p), key.split('.').reduce((o, k) => o[k], p0))); } return m; };

const MESS = { atem: ['ablauf.2.a', 'ablauf.3.a', 'abweichung', 'ph.auf.h', 'ph.ab.h'] };   /* Messwerte: Linie 1 liegt in den Phasen u 0,425 bis 1 (24 von 41) mit der Strecke nach dem Anfang in der Hantel; sonst quert keine Linie die Hantel */

test('Datensatz: „Trizeps Überkopf Kurzhantel“ mit Vorsatz exvis2.ueberkopf, vier Quellen (alle org), freigegeben (FREI = true, Freischaltung X5c); X.check ohne Meldung; Sichtbarkeit', () => {
  expect(d).toBeTruthy(); expect(d.texte).toBe('exvis2.ueberkopf'); expect(d.abgenommen).toBe(FREI);
  if (FREI) expect(d.abnahme).toContain('Abnahme X5c vom 16.11.2026'); else expect(d.abnahme).toBeUndefined();
  expect(X.has(name)).toBe(FREI); X.preview = true; try { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); } finally { X.preview = false; }
  expect(X.canon(name)).toBe(name);
  expect(d.ansicht).toBe('seite'); expect(d.einstellung).toBe(false); expect(d.tiefe).toBe(true); expect(d.tiefeTitel).toBe(true); expect(d.hinweis).toBe('person'); expect(d.steigt).toBe('auf'); expect(d.stand).toBe('spreiz');
  expect(d.quellen).toHaveLength(4); expect(d.quellen.every((q) => q.org === true)).toBe(true);
  expect(d.quellen[0].url).toMatch(/acefitness\.org\/.*\/74\/triceps-extension\/$/); expect(d.quellen[1].url).toMatch(/^https:\/\/nfpt\.com\/how-to-do-seated-tricep-extension-with-dumbbells\/$/);
  expect(d.quellen[2].url).toBe('https://www.issaonline.com/blog/post/top-exercises-to-enhance-your-triceps-workout'); expect(d.quellen[3].url).toBe('https://www.issaonline.com/blog/post/10-best-exercises-for-toning-your-arms');
  expect(d.belege).toEqual({ 'punkt.1': [0, 1], 'punkt.2': [0, 1], 'punkt.3': [0, 2], 'punkt.4': [0], 'punkt.5': [0], 'ablauf.1': [0, 1, 2], 'ablauf.2': [0, 2], 'ablauf.3': [0, 1], tiefe: [0],
    'fehler.1': [0], 'fehler.2': [0], 'abbruch.1': 'regel', 'abbruch.2': 'regel', 'abbruch.3': 'regel', 'abbruch.4': 'regel' });
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  expect(d.fehler).toHaveLength(2); expect(d.fehler.map((e) => e.gelenk)).toEqual(['a', 'n']); expect(d.punkte).toHaveLength(5); expect(d.punkte.map((p) => p.ort.ziel)).toEqual(['G', 'E', 'S', 'sp2', 'K']);
  expect(d.ablauf).toEqual([{ a: false }, { a: true }, { a: true }]); expect(d.abbruch).toEqual({ n: 4, note: false }); expect(d.werte).toEqual(['ellbogen']); expect(d.muskeln).toEqual(['trizeps']);
  expect(d.legende).toEqual(['muskeln', 'ruecken', 'weg.h1']); expect(d.abweichung && d.bildnote && d.rechnung).toBe(true);
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === d.texte)).toEqual([name]);
  expect(Object.keys(de).filter((k) => k.startsWith(P))).toHaveLength(58); expect(Object.keys(en).filter((k) => k.startsWith(P))).toHaveLength(58);
  expect(d.geraet.map((g) => g.t)).toEqual(['boden', 'kurzhantel_haengend']); expect(X.gears.kurzhantel_haengend.layer).toBe('front');
  expect(d.last).toBe(.107);
});

test('Stand und Ruhe (X5c-E4): Schrittstellung; Beine, Becken, Rumpf, Schultern und Kopf stehen in allen 41 Phasen still (Bewegung 0); Anteil des vorderen Beins mindestens 52 Prozent; ferner Fuß höchstens 1,0 vom Boden; nahes Knie höchstens 18 Grad', () => {
  for (const k of ['A', 'K', 'H', 'S', 'HD', 'far.A', 'far.K', 'far.H', 'far.S']) expect(move(k), 'Bewegung ' + k).toBe(0);
  let mn = 1, mx = 0, ff = 0, nf = 0, kn = 0, kmin = 99;
  for (const [tag, p] of allPoses()) {
    expect(p.J.knee, 'nahes Knie ' + tag).toBeLessThanOrEqual(18); expect(p.J.knee).toBeGreaterThan(0); kn = Math.max(kn, p.J.knee); kmin = Math.min(kmin, p.J.knee);
    const fl = Math.abs(X.util.shoeLow(p.far.A, p.far.fr) - XM.FLOOR), nl = Math.abs(X.util.shoeLow(p.A, p.fr) - XM.FLOOR); ff = Math.max(ff, fl); nf = Math.max(nf, nl);
    expect(fl, 'ferner Fuß am Boden ' + tag).toBeLessThanOrEqual(1.0); expect(nl, 'naher Fuß am Boden ' + tag).toBeLessThan(1.5); expect(p.fr).toBe(0); expect(p.far.fr).toBe(0);
    expect(p.A.x - p.far.A.x, 'Schritt ' + tag).toBeGreaterThan(20);
  }
  const p0 = poseU(0);
  expect(p0.th, 'Rumpf aufrecht').toBe(0); expect(p0.n, 'Kopf in Verlängerung').toBe(0); expect(p0.r).toBe(0);
  expect(p0.H.x, 'Becken zwischen den Füßen').toBeLessThan(p0.A.x); expect(p0.H.x).toBeGreaterThan(p0.far.A.x);
  for (const [tag, p] of poses()) { const c = XM.com(p, d.last), rx = p.far.A.x - XM.AX, sh = (c - rx) / (0 - rx); mn = Math.min(mn, sh); mx = Math.max(mx, sh); expect(sh, 'Anteil vorn ' + tag).toBeGreaterThanOrEqual(.52); expect(c, 'Schwerpunkt zwischen den Füßen ' + tag).toBeGreaterThan(rx - 8); expect(c).toBeLessThan(XM.FOOT.front); }
  expect(mn, 'kleinster Anteil des vorderen Beins').toBeGreaterThan(.55); expect(mx).toBeLessThan(.75);   /* gemessen 0,564 (Start) bis 0,705 */
  expect(ff, 'ferner Fuß, größte Höhe über dem Boden').toBeLessThan(.9); expect(kn).toBe(18);   /* gemessen 0,83 und 18 Grad (Schemawert, ACE sagt nichts zu den Knien) */
});

test('Arme (X5c-E5): Oberarm senkrecht nach oben (a 180) und still; Ellbogen unbewegt; Beugung Start 88 bis 92, Ende 3 bis 10, nie unter 3; Unterarm am Start waagerecht; Hand und Hantelmitte am Ende über Schulter und Kopf', () => {
  expect(move('E'), 'Bewegung des Ellbogens').toBe(0);
  let emin = 999; let prev = 1e9;
  for (const u of us) { const p = poseU(u); expect(p.a, 'Oberarmwinkel u=' + u).toBe(180); expect(Math.abs(p.E.x - p.S.x), 'Ellbogen waagerecht neben S').toBeLessThanOrEqual(1); expect(p.E.y, 'Ellbogen über der Schulter').toBeLessThan(p.S.y); expect(p.e, 'keine Durchstreckung u=' + u).toBeGreaterThanOrEqual(3); emin = Math.min(emin, p.e); expect(p.e, 'monoton fallend').toBeLessThan(prev); prev = p.e; }
  const p0 = poseU(0), p1 = poseU(1);
  expect(p0.e, 'Beugung am Start').toBeGreaterThanOrEqual(88); expect(p0.e).toBeLessThanOrEqual(92); expect(p0.e).toBe(90);
  expect(p1.e, 'Beugung am Ende').toBeGreaterThanOrEqual(3); expect(p1.e).toBeLessThanOrEqual(10); expect(p1.e).toBe(6); expect(emin, 'kleinste Beugung über 41 Phasen').toBe(6);
  const dev = Math.abs(Math.atan2(p0.W.y - p0.E.y, p0.E.x - p0.W.x) / D); expect(dev, 'Unterarm am Start gegen die Waagerechte (zeigt nach hinten)').toBeLessThanOrEqual(3); expect(p0.W.x).toBeLessThan(p0.E.x);   /* gemessen 0 */
  expect(Math.abs(p1.G.x - p1.S.x), 'Hand am Ende waagerecht neben der Schulter').toBeLessThanOrEqual(5); expect(Math.abs(p1.G.x - p1.HD.x), 'Hantelmitte am Ende waagerecht neben der Kopfmitte').toBeLessThanOrEqual(6);   /* gemessen 3,2 und 3,2 */
  expect(p1.G.y, 'Hand am Ende über dem Kopf').toBeLessThan(p1.HD.y - 40);
  expect(p0.G.x, 'Hand am Start hinter dem Kopf').toBeLessThan(p0.HD.x - 20);
  expect(d.keys).toHaveLength(2); expect(d.takt).toEqual([2000, 400, 2800, 700]); expect(d.takt[1], 'Oben höchstens 400 ms').toBeLessThanOrEqual(400); expect(d.takt[2], 'Senken 2 bis 3 Sekunden').toBeGreaterThanOrEqual(2000); expect(d.takt[2]).toBeLessThanOrEqual(3000);
  expect(d.phasen.lauf).toEqual(['auf', 'halten', 'ab', 'oben']);
});

/* Hantel: Maße aus dem gezeichneten Pfad lesen (X5c-E6, Lehre KB-2), nicht aus einer eigenen Formel; der Baustein liefert zusätzlich geo */
function gezeichnet(svg) {
  const rs = [...svg.matchAll(/<rect class="([^"]*)" x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"/g)].map((m) => ({ c: m[1], x: +m[2], y: +m[3], w: +m[4], h: +m[5] }));
  return { rand: rs.filter((r) => r.c === 'x2-cutf'), heads: rs.filter((r) => r.c === 'x2-db'), grip: rs.find((r) => r.c === 'x2-dbh') };
}
const rectDist = (q, r) => Math.hypot(Math.max(r.x - q.x, 0, q.x - (r.x + r.w)), Math.max(r.y - q.y, 0, q.y - (r.y + r.h)));
function dbMasse(p, g) {
  const z = gezeichnet(X.gears.kurzhantel_haengend.svg(p, g)), all = z.heads.concat([z.grip]);
  return { z, mittig: Math.abs(z.heads[0].x + z.heads[0].w / 2 - p.G.x), versatz: Math.abs(z.grip.x + z.grip.w / 2 - p.G.x), griff: dist({ x: z.grip.x + z.grip.w / 2, y: z.grip.y }, p.G), unter: p.G.y - z.heads[0].y,
    vorn: Math.max(...all.map((r) => r.x + r.w)), kopf: Math.min(...all.map((r) => rectDist(p.HD, r))), achse: Math.max(...z.heads.map((r) => Math.abs(r.x + r.w / 2 - z.grip.x - z.grip.w / 2))) };
}
test('Baustein kurzhantel_haengend (X5c-E6): Maße aus dem gezeichneten Pfad in allen 41 Phasen und beiden Fehlbildern: Achse senkrecht, mittig auf der Hand, Oberkante des Griffs an der Hand, Hand 10 unter der Oberkante, kein Teil im Kopf; Mutationen', () => {
  let griff = 0, achse = 0, mittig = 0, kopf = 1e9, kopfAt = '', kopfF = 1e9;
  for (const [tag, p] of allPoses()) {
    const m = dbMasse(p, HB());
    expect(m.achse, tag + ' Achse senkrecht').toBeLessThan(.1); expect(m.mittig, tag + ' mittig auf der Hand').toBeLessThan(.1); expect(m.griff, tag + ' Oberkante des Griffs an der Hand').toBeLessThan(1.5); expect(m.unter, tag + ' Hand unter der Oberkante').toBeGreaterThan(9.9); expect(m.unter).toBeLessThan(10.1);
    expect(m.z.heads).toHaveLength(2); expect(m.z.heads[0].w).toBe(20); expect(m.z.heads[0].h).toBe(9.5); expect(m.z.grip.h).toBe(12.9); expect(m.kopf, tag + ' Hantel zur Kopfmitte').toBeGreaterThanOrEqual(10.6 + 2);
    griff = Math.max(griff, m.griff); achse = Math.max(achse, m.achse); mittig = Math.max(mittig, m.mittig); if (/^Fehlbild/.test(tag)) kopfF = Math.min(kopfF, m.kopf); else if (m.kopf < kopf) { kopf = m.kopf; kopfAt = tag; }
    const an = X.gears.kurzhantel_haengend.anchors(p, HB());
    expect(an.map((a) => a.n)).toEqual(['Hand erreicht die Hantel', 'Oberkante des Griffs an der Hand', 'Hantel nicht im Kopf']);
    for (const a of an) expect(a.d, tag + ' ' + a.n).toBeLessThan(1.5);
    const o = X.gears.kurzhantel_haengend.geo(p, HB()); expect(Math.abs(o.top.x - m.z.heads[0].x), 'geo gleich Pfad').toBeLessThan(.06); expect(Math.abs(o.bot.y - m.z.heads[1].y)).toBeLessThan(.06);
  }
  expect(kopf, 'kleinster Abstand der Hantel zur Kopfmitte (41 Phasen)').toBeGreaterThan(18); expect(kopfAt).toBe('u=0.5'); expect(kopfF, 'Fehlbilder').toBeGreaterThan(18);   /* gemessen 18,27 (Mitte), Fehlbild 1 18,39 */
  expect(griff).toBeLessThan(.6); expect(achse).toBeLessThan(.1); expect(mittig).toBeLessThan(.1);   /* gemessen 0,55 (Rundung), 0 */
  /* am Start liegt die Vorderkante der Hantel hinter der Hinterkante des Kopfes („behind your head“) */
  const p0 = poseU(0), m0 = dbMasse(p0, HB()); expect(p0.HD.x - 10.6 - m0.vorn, 'Hantel hinter dem Kopf am Start').toBeGreaterThan(10); expect(p0.HD.x - 10.6 - m0.vorn).toBeLessThan(11);   /* gemessen 10,4 */
  /* Mutationen: Hantel zum Kopf verschoben (berührt ihn) schlägt an, Griff 5 Einheiten von der Hand weg schlägt an, Kopf zu groß gerechnet schlägt an */
  expect(mutated((x) => { x.geraet[1].dx = 18; }).join()).toMatch(/Hantel nicht im Kopf: Abweichung/);
  expect(mutated((x) => { x.geraet[1].dy = 5; }).join()).toMatch(/Oberkante des Griffs an der Hand: Abweichung/);
  expect(mutated((x) => { x.geraet[1].dy = -5; }).join()).toMatch(/Oberkante des Griffs an der Hand: Abweichung/);
  expect(mutated((x) => { x.geraet[1].kopf = 20; }).join()).toMatch(/Hantel nicht im Kopf: Abweichung/);
  { const g = Object.assign({}, HB(), { dx: 18 }); expect(Math.min(...poses().map(([, q]) => dbMasse(q, g).kopf)), 'verschobene Hantel kommt dem Kopf unter Radius plus 2 nahe').toBeLessThan(12.6); }
  /* die Hantel ist keine Neutralgriff-Hantel: kein Kreis, gleiche Klassen wie kurzhantel_steil, keine neue Klasse */
  const svg = X.gears.kurzhantel_haengend.svg(poseU(1), HB()); expect(svg).not.toContain('<circle'); expect(svg.match(/class="([^"]*)"/g).sort()).toEqual(['class="x2-cutf"', 'class="x2-db"', 'class="x2-db"', 'class="x2-dbh"']);
  expect(X.gears.kurzhantel_steil, 'kurzhantel_steil bleibt').toBeTruthy();
});

test('Hervorhebung trizeps (X5c-E9): liegt auf der Streckseite des Oberarms, bei senkrechtem Oberarm und nach hinten gebeugtem Unterarm also vorn', () => {
  expect(X.check(name, TEXTE)).toEqual([]);
  for (const u of [0, 1]) { const p = poseU(u), s = X.draw.fig(p, d).match(/<path class="x2-mus"[^>]*>/g) || []; expect(s, 'u=' + u).toHaveLength(1);
    const [x0, y0, x1, y1] = /d="M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)"/.exec(s[0]).slice(1).map(Number);
    expect(x0, 'vorn vor dem Oberarm').toBeGreaterThan(p.S.x + 2); expect(x1).toBeGreaterThan(p.S.x + 2); expect(Math.max(y0, y1)).toBeLessThanOrEqual(p.S.y); expect(Math.min(y0, y1)).toBeGreaterThanOrEqual(p.E.y); }
  expect(X.draw.fig(poseU(1), d, { mus: false })).not.toContain('class="x2-mus"');
});

test('Fehlbilder (X5c-E8): 1 Oberarm mindestens 10 Grad hinter der Senkrechten, Ellbogen mindestens 110 Grad gebeugt; 2 Kopf mindestens 20 Grad nach vorn, Arme wie am Start; Ringe', () => {
  const f1 = X.errorPose(name, 0), f2 = X.errorPose(name, 1), ref0 = poseU(0), ref1 = poseU(1);
  expect(f1.a - 180, 'Oberarm hinter der Senkrechten').toBeGreaterThanOrEqual(10); expect(f1.e, 'Ellbogen gebeugt').toBeGreaterThanOrEqual(110); expect(f1.n, 'Kopf ruhig (kein zweiter Fehler)').toBe(0); expect(f1.th).toBe(0);
  expect(f1.E.x, 'Ellbogen hinter der Schulter').toBeLessThan(f1.S.x - 4); expect(f1.G.y, 'Hantel hinter dem oberen Rücken: unter der Schulterhöhe der Startpose').toBeGreaterThan(ref0.G.y + 15);   /* gemessen a 190, e 122 */
  expect(f2.n - ref0.n, 'Kopf nach vorn').toBeGreaterThanOrEqual(20); expect(Math.abs(f2.hdAng)).toBeGreaterThanOrEqual(20); expect(f2.a).toBe(ref0.a); expect(f2.e).toBe(ref0.e); expect(dist(f2.G, ref0.G), 'Arme wie am Start').toBeLessThan(.01); expect(dist(f2.E, ref0.E)).toBeLessThan(.01);
  expect(d.fehler[0].mark.ring.j).toBe('E'); expect(d.fehler[1].mark.ring.j).toBe('HD'); expect(d.fehler[0].ref).toBe(0); expect(d.fehler[1].ref).toBe(0);
  for (const i of [0, 1]) { const p = X.errorPose(name, i); expect(dist(p.H, ref0.H), 'Hüfte unverändert').toBeLessThan(.01); expect(dist(p.far.A, ref0.far.A)).toBeLessThan(.01); }
  expect(ref1.e).toBe(6);
});

/* Markierungen (X5c-E11) */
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
test('Markierungen: Spitzen paarweise mindestens 12, Kreise mindestens 18, Figur, Hantel und Kreise im Bildausschnitt, Spitze am Ziel (41 Phasen und Fehlbilder); Kreis 1 fest', () => {
  let tip = 1e9, circ = 1e9; const vb = d.vb, inVb = (q, r) => q.x - r >= vb[0] && q.x + r <= vb[0] + vb[2] && q.y - r >= vb[1] && q.y + r <= vb[1] + vb[3];
  for (const [tag, p] of allPoses()) { const m = d.punkte.map((q, i) => MK(p, i));
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) { tip = Math.min(tip, dist(m[i].from, m[j].from)); circ = Math.min(circ, dist(m[i].to, m[j].to)); }
    m.forEach((q, i) => { expect(inVb(q.to, 8.6), 'Kreis ' + (i + 1) + ' ' + tag).toBe(true); expect(inVb(q.from, 0), 'Spitze ' + (i + 1) + ' ' + tag).toBe(true);
      if (/^u=/.test(tag)) expect(dist(q.from, X.draw.jointPt(p, d.punkte[i].ort.ziel)), 'Spitze ' + (i + 1) + ' ' + tag).toBeLessThan(12); });
    const z = gezeichnet(X.gears.kurzhantel_haengend.svg(p, HB())); for (const r of z.heads.concat([z.grip])) expect(inVb({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, 0) && inVb({ x: r.x, y: r.y }, 0) && inVb({ x: r.x + r.w, y: r.y + r.h }, 0), 'Hantel im Bild ' + tag).toBe(true);
    for (const q of [p.HD, p.far.A, p.A, p.G, p.W, p.E, p.S, p.K, p.far.K, p.H]) expect(inVb(q, 6), 'Figur im Bild ' + tag).toBe(true); expect(p.HD.y - 10.6).toBeGreaterThanOrEqual(vb[1]); }
  for (const i of [0, 1]) { const p = X.errorPose(name, i), v = d.vbErr; for (const q of [p.HD, p.far.A, p.A, p.G, p.W, p.E, p.S, p.K, p.far.K, p.H]) { expect(q.x - 6, 'Fehlbild ' + (i + 1) + ' im Ausschnitt vbErr').toBeGreaterThanOrEqual(v[0]); expect(q.x + 6).toBeLessThanOrEqual(v[0] + v[2]); } const z = gezeichnet(X.gears.kurzhantel_haengend.svg(p, HB())); for (const r of z.heads) { expect(r.x).toBeGreaterThanOrEqual(v[0]); expect(r.x + r.w).toBeLessThanOrEqual(v[0] + v[2]); } }
  expect(d.vbErr).toEqual([78, -16, 100, 228]);
  expect(tip, 'kleinster Abstand der Spitzen').toBeGreaterThanOrEqual(12); expect(tip).toBeGreaterThan(14);
  expect(circ, 'kleinster Abstand der Kreise').toBeGreaterThanOrEqual(18); expect(circ).toBeGreaterThan(25);
  const c0 = MK(poseU(0), 0), c1 = MK(poseU(1), 0);
  expect(c0.to).toEqual(c1.to); expect(dist(c0.from, poseU(0).G), 'Spitze 1 am Start an der Hand').toBeLessThan(12); expect(dist(c1.from, poseU(1).G)).toBeLessThan(12);
  expect(d.punkte[0].ort.fest).toBeTruthy(); expect(d.punkte[3].ort.rueck).toBeTruthy();
  /* Mutation: Spitze 2 nahe Spitze 3 */
  let m2 = 1e9; for (const u of us) { const p = poseU(u); m2 = Math.min(m2, dist(MK(p, 1, { j: 'E', von: [6, 24], nach: [40, -6], ziel: 'E' }).from, MK(p, 2).from)); }
  expect(m2).toBeLessThan(12);
  expect(mutated((x) => { x.punkte[1].ort.von = [-40, -30]; }).join()).toMatch(/Markierung 2 zeigt nicht auf ihr Ziel/);
});
test('Linien: keine Linie quert Rumpf, Arm, Kopf oder Hals (die letzten 8 Einheiten vor der Spitze ausgenommen) in allen 41 Phasen; welche Linie die Hantel quert (X5c-E16: keine)', () => {
  for (const u of us) { const p = poseU(u); for (let i = 0; i < 5; i++) expect(crossed(p, i, 8), 'Linie ' + (i + 1) + ' u=' + u).toEqual([]); }
  const hits = {}; let tief = 0;
  for (const u of us) { const p = poseU(u), z = gezeichnet(X.gears.kurzhantel_haengend.svg(p, HB())), rs = z.heads.concat([z.grip]);
    d.punkte.forEach((q, i) => { const m = MK(p, i), L = dist(m.from, m.to); let first = -1; for (let t = 0; t <= L; t += .25) { const s = { x: m.from.x + (m.to.x - m.from.x) * t / L, y: m.from.y + (m.to.y - m.from.y) * t / L }; if (rs.some((r) => inRect(s, r))) { first = t; break; } }
      if (first >= 0) { (hits[i + 1] = hits[i + 1] || []).push(u); let inn = 0; for (let t = 0; t <= L; t += .25) { const s2 = { x: m.from.x + (m.to.x - m.from.x) * t / L, y: m.from.y + (m.to.y - m.from.y) * t / L }; if (rs.some((r) => inRect(s2, r))) inn += .25; } tief = Math.max(tief, inn); } }); }
  expect(hits, 'keine Linie liegt in der Hantel (X5c-E16)').toEqual({}); expect(tief).toBe(0);
  /* Linie 1 in keinem der drei Rechtecke (aus geo gelesen) und mindestens 8 von der Ellbogenmitte */
  let l1 = 1e9, l1g = 1e9;
  for (const u of us) { const p = poseU(u), o = X.gears.kurzhantel_haengend.geo(p, HB()), m = MK(p, 0), L = dist(m.from, m.to);
    for (let t = 0; t <= L; t += .25) { const s2 = { x: m.from.x + (m.to.x - m.from.x) * t / L, y: m.from.y + (m.to.y - m.from.y) * t / L }; for (const r of [o.top, o.grip, o.bot]) { expect(inRect(s2, r), 'Linie 1 in der Hantel u=' + u).toBe(false); l1g = Math.min(l1g, rectDist(s2, r)); } l1 = Math.min(l1, dist(s2, p.E)); } }
  expect(l1, 'kleinster Abstand der Linie 1 zur Ellbogenmitte').toBeGreaterThanOrEqual(8); expect(l1g, 'kleinster Abstand der Linie 1 zur Hantel').toBeGreaterThan(0);
  /* Mutation: Kreis 2 nach unten über Kopf und Schulter */
  const falsch = Object.assign({}, plain(d.punkte[1].ort), { von: [6, 0], nach: [10, 40] }), m = X.draw.markPts(poseU(.5), falsch), p5 = poseU(.5); let hit = false;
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

/* Texte (X5c-E12): zeichengenau aus der Tabelle im Plan (de) und mit den Anführungszeichen der Sprache (en) */
test('Texte: jeder Schlüssel der Tabelle in X5c-E12 steht zeichengenau in de und en (en mit typografischen Anführungszeichen); Abweichung in einem Zeichen wäre rot', () => {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('- **X5c-E12')), tab = [];
  for (let i = i0; i < lines.length && !lines[i].startsWith('- **X5c-E13'); i++) if (lines[i].startsWith('| `')) tab.push(lines[i]);
  const curly = (s) => { let o = true; return s.replace(/"/g, () => { const r = o ? '“' : '”'; o = !o; return r; }); };
  let n = 0;
  for (const ln of tab) {
    const [key, dv, ev] = ln.trim().slice(1, -1).split('|').map((c) => c.trim()); let keys, dvs, evs;
    if (/^`ph\./.test(key)) { const base = /`(ph\.\w+)\.n`/.exec(key)[1]; keys = [base + '.n'].concat([...key.matchAll(/`\.(\w)`/g)].map((m) => base + '.' + m[1])); dvs = dv.split(' / '); evs = ev.split(' / '); }
    else { keys = [key.replace(/`/g, '')]; dvs = [dv]; evs = [ev]; }
    expect(keys.length).toBe(dvs.length); expect(keys.length).toBe(evs.length);
    keys.forEach((k, j) => { expect(de[P + k], 'de ' + k).toBe(dvs[j]); expect(en[P + k], 'en ' + k).toBe(curly(evs[j])); n++; });
  }
  expect(n, 'Schlüssel aus der Tabelle').toBe(58);
});
test('Texte: kein Hohlkreuz/arch/Schwung/swing/momentum, „Knie“ nur in bildnote, keine Gewichte außer in der Rechnung, Sekunden nur nach NFPT, keine Sätze- und Wiederholungszahlen, keine Wirkung außer in der Abweichung; feste Sätze', () => {
  const all = Object.keys(de).filter((k) => k.startsWith(P));
  for (const k of all) {
    expect(de[k], k).not.toMatch(/Hohlkreuz|Schwung|schwing/i); expect(en[k], k).not.toMatch(/\barch|swing|momentum|\bjerk/i);
    if (!/bildnote$/.test(k)) { expect(de[k], k).not.toMatch(/Knie/); expect(en[k], k).not.toMatch(/knee/i); }
    expect(de[k], k).not.toMatch(/Wiederholung|\d+\s*Sätze|\bSätze von\s*\d|Reps\b/); expect(en[k], k).not.toMatch(/\breps\b|repetitions|\d+\s*sets\b|sets of/i);
    if (!/rechnung$/.test(k)) { expect(de[k], k).not.toMatch(/\bkg\b|Kilo/i); expect(en[k], k).not.toMatch(/\bkg\b|kilo|pounds|\blbs?\b/i); }
    if (!/(ablauf\.3\.s|abweichung)$/.test(k)) { expect(de[k], k).not.toMatch(/Sekunde/i); expect(en[k], k).not.toMatch(/second/i); }
    if (!/abweichung$/.test(k)) { expect(de[k], k).not.toMatch(/Wirkung|trainiert|stärkt|isolier|Latissimus|beansprucht/i); expect(en[k], k).not.toMatch(/\beffects?\b|strengthens|targets|isolat|\blats\b/i); }
  }
  const sek = all.filter((k) => /Sekunde/i.test(de[k])).sort(); expect(sek).toEqual([P + 'ablauf.3.s', P + 'abweichung']);
  expect(de[P + 'ablauf.3.s']).toContain('NFPT sagt: Nimm dir zwei bis drei Sekunden, um die Hantel hinter den Kopf zu senken'); expect(en[P + 'ablauf.3.s']).toContain('NFPT says: take two to three seconds to lower the dumbbell down behind your head');
  const atem = all.filter((k) => /atme|ausatm|einatm|atmung/i.test(de[k])).sort(); expect(atem).toEqual(MESS.atem.map((k) => P + k).sort());
  expect(de[P + 'ablauf.2.a']).toBe('Atme dabei aus.'); expect(de[P + 'ablauf.3.a']).toBe('Atme dabei ein.'); expect(en[P + 'ablauf.2.a']).toBe('Exhale as you do so.'); expect(en[P + 'ablauf.3.a']).toBe('Inhale as you do so.');
  const knie = all.filter((k) => /Knie/.test(de[k])); expect(knie).toEqual([P + 'bildnote']); expect(en[P + 'bildnote']).toContain('how the knees are positioned');
  expect(all.filter((k) => /Ein Fuß steht vor dem anderen/.test(de[k]))).toEqual([P + 'punkt.5.s']);
  expect(de[P + 'tiefe.h']).toBe('Bewegungsumfang'); expect(en[P + 'tiefe.h']).toBe('Range of motion'); expect(de[P + 'ph.auf.n']).toBe('Hochdrücken'); expect(de[P + 'ph.ab.n']).toBe('Senken');
  expect(de[P + 'tiefe.s']).toContain('bis die Ellbogen 90 Grad gebeugt sind oder bis die Oberarme beginnen, nach hinten zu wandern'); expect(de[P + 'tiefe.s']).not.toMatch(/je nachdem|was zuerst/);
  expect(de[P + 'abbruch.3']).toMatch(/^Technikverlust: Die Oberarme wandern, du drückst die Ellbogen durch/);
  expect(de[P + 'sub']).toContain('NFPT beschreibt sie im Sitzen mit Rückenlehne'); expect(de[P + 'abweichung']).toContain('Ein Teil eines Satzes von NFPT zur Startstellung steht nicht in der Anleitung');
  expect(de[P + 'abweichung']).toContain('Das steht nicht in der Anleitung.'); expect(en[P + 'abweichung']).toContain('That is not in this guide.');
});

test('Bestand (X5c-E14): alle freigegebenen Datensätze prüfen ohne Meldung; die siebzehn freigegebenen Übungen sind unverändert freigegeben; kein Datensatz ist mehr nicht freigegeben (FREI = true, achtzehn freigegebene)', () => {
  for (const n of Object.keys(X.data).filter((m) => X.data[m].abgenommen)) expect(X.check(n), n).toEqual([]);
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === true)).toHaveLength(FREI ? 28 : 27);   /* geändert mit der Freischaltung X7: achtundzwanzig freigegebene Datensätze (drei Blätter Seitheben Maschine, vorher 25) */
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === false)).toEqual([]);
  expect(X.data['Kurzhantel Seitheben'].abgenommen).toBe(true); expect(X.data['Hammer Curl'].abgenommen).toBe(true); expect(X.data['Goblet Squat'].abgenommen).toBe(true);
  for (const g of ['boden', 'kurzhantel', 'kurzhantel_steil', 'kurzhantel_neutral', 'kurzhantel_neutral_fern', 'kurzhantel_front', 'kurzhantel_haengend']) expect(X.gears[g], g).toBeTruthy();
});
