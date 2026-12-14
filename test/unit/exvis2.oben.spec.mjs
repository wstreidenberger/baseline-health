/* Übungsdarstellung 2, Ansicht „oben“ (docs/PLAN-EXVIS-2.md, X3c2-E1 bis E5, E8): Abbildung, Bausteine, Prüfung mit Mutationstests. Ohne Browser.
   Die Probe „Probe oben“ ist ein Prüfdatensatz nur für diese Tests (kein Inhalt der App, kein Quellenanspruch). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function env(order) {
  const ctx = { console, JSON, Date, Math, localStorage: { getItem: () => null, setItem() {} } };
  ctx.window = ctx; vm.createContext(ctx);
  for (const f of order) vm.runInContext(read('src/data/' + f), ctx, { filename: f });
  return ctx.BL;
}
const REST = fs.readdirSync(path.join(ROOT, 'src/data')).filter((x) => /^exvis2\..+\.js$/.test(x)).sort();
const BL = env(['exvis.js', 'exvis2.js', ...REST]), X = BL.exvis2;
const plain = (x) => JSON.parse(JSON.stringify(x));
const us = Array.from({ length: 21 }, (_, i) => i / 20);
const dist3 = (a, b) => Math.hypot(a.X - b.X, a.Y - b.Y, a.z - b.z);
const V = X.viewOf({ ansicht: 'oben' });
const L = X.model.LEN;

const PN = 'Probe oben';
const SD = { ab: 90, hz: 30, fx: 0, fz: 0 }, SE = { ab: 90, hz: 96.5, fx: 0, fz: 0 };
const probe = () => ({
  texte: 'exvis2.probe', ansicht: 'oben', vb: [55, 22, 190, 112], vbErr: [55, 22, 190, 112],
  geraet: [{ t: 'boden', x: [0, 10], fern: 'frei' }, { t: 'sitz_oben', x0: 0 }, { t: 'hebel_oben', ziel: 'E', r: 31, padl: 26, dick: 9 }],
  stand: 'gestuetzt', hzMin: 0, ellbogenGleich: true,
  keys: [{ u: 0, p: SD }, { u: 1, p: SE }], takt: [2400, 500, 2400, 700],
  phasen: { ruhe: [{ bis: .02, k: 'start' }, { bis: .98, k: 'mitte' }, { bis: 1.01, k: 'ende' }], lauf: ['auf', 'halten', 'ab', 'oben'], knoepfe: [{ u: 0, k: 'start' }, { u: .5, k: 'mitte' }, { u: 1, k: 'ende' }] },
  steigt: 'auf', muskeln: ['brust_o'], werte: ['ellbogenabstand', 'ellbogen'], legende: ['muskeln', 'weg.griff'], fuehrung: { ruecken: false, blick: false, weg: 'G' },
  punkte: [
    { ort: { j: 'sp4', von: [0, -10], nach: [-60, -22], ziel: 'sp4' } },
    { ort: { j: 're.E', von: [-6, 2], nach: [-32, 4], ziel: 're.E' } },
    { ort: { j: 'li.E', von: [6, 2], nach: [32, 4], ziel: 'li.E' } },
    { ort: { j: 're.A', von: [-8, 8], nach: [-52, 20], ziel: 're.A' } }
  ],
  ablauf: [{ a: false }, { a: false }, { a: false }], tiefe: true, einstellung: true,
  fehler: [
    { pose: { ab: 90, hz: 70, fx: 0, fz: 0 }, mark: { ring: { j: 're.E', r: 16 } }, gelenk: 're_hz', ref: 1 },
    { pose: { ab: 90, hz: 96.5, fx: 0, fz: 0, li: { hz: 60 } }, mark: { ring: { j: 'li.E', r: 16 } }, gelenk: 'li_hz', ref: 1 }
  ],
  abbruch: { n: 4, note: false },
  belege: { 'punkt.1': [0], 'punkt.2': [0], 'punkt.3': [0], 'punkt.4': [0], 'ablauf.1': [0], 'ablauf.2': [0], 'ablauf.3': [0], tiefe: [0], einst: [0], 'fehler.1': [0], 'fehler.2': [0],
    'abbruch.1': 'regel', 'abbruch.2': 'regel', 'abbruch.3': 'regel', 'abbruch.4': 'regel' },
  quellen: [{ url: 'https://example.org/a', org: true }, { url: 'https://example.org/b', org: false }],
  hinweis: 'geraet', abgenommen: false
});
X.registerData(PN, probe());
function mutated(fn) {
  const orig = X.data[PN]; X.data[PN] = plain(orig); fn(X.data[PN]);
  try { return X.check(PN); } finally { X.data[PN] = orig; }
}
const run = (P, d = X.data[PN], isFehler = false) => { const v = []; V.checkPose(P, d, 0, '', (m) => v.push(m), isFehler); return v.join(' | '); };

test('X3c2-E8: Ansichten: seite, front und oben fertig, plannedViews leer; eine unbekannte Ansicht wird gemeldet (die Meldung „noch nicht gebaut“ entfällt, es gibt keine geplante Ansicht mehr)', () => {
  expect(plain(X.views)).toEqual({ seite: true, front: true, oben: true });
  expect(X.plannedViews).toEqual([]);
  expect(V.id).toBe('oben');
  for (const k of ['pose', 'fig', 'guides', 'pts4', 'bodyHit', 'named', 'jointPt', 'markPts', 'jval', 'checkPose', 'checkAll']) expect(V[k], k).toBeTruthy();
  const d = plain(X.data[PN]); d.ansicht = 'schraeg'; X.data['Probe schraeg'] = d;
  try { expect(X.check('Probe schraeg').join()).toContain('Ansicht unbekannt'); } finally { delete X.data['Probe schraeg']; }
});
test('X3c2-E1: Ladereihenfolge wie im Build (front, exvis2, oben, …) liefert dasselbe Bild', () => {
  expect(REST.indexOf('exvis2.front.js')).toBeLessThan(REST.indexOf('exvis2.oben.js'));
  const B2 = env(['exvis.js', 'exvis2.front.js', 'exvis2.js', ...REST.filter((f) => f !== 'exvis2.front.js')]).exvis2;
  B2.registerData(PN, probe());
  expect(B2.views.oben).toBe(true); expect(B2.plannedViews).toEqual([]);
  expect(B2.frameSvg(PN, .5, { marks: true })).toBe(X.frameSvg(PN, .5, { marks: true }));
});
test('X3c2-E1: das Raum-Modell der Frontansicht wird von oben auf die Bildebene gelegt: x = Mitte + X, y = Bezugslinie + z, rechte Seite links, Segmentlängen im Raum', () => {
  const F = X.frontModel;
  for (const hz of [0, 30, 60, 90, 120]) {
    const P = V.pose({ ab: 90, hz, fx: 0, fz: 0 }), Q = F.pose({ ab: 90, hz, fx: 0, fz: 0 });
    for (const sd of ['re', 'li']) {
      const q = P[sd], r = Q[sd];
      for (const k of ['S', 'E', 'W', 'G']) { expect(q[k].x).toBeCloseTo(150 + r[k + '3'].X, 9); expect(q[k].y).toBeCloseTo(100 + r[k + '3'].z, 9); expect(q[k + '3']).toEqual(r[k + '3']); }
      expect(dist3(q.S3, q.E3)).toBeCloseTo(L.ua, 6); expect(dist3(q.E3, q.W3)).toBeCloseTo(L.fa, 6); expect(dist3(q.W3, q.G3)).toBeCloseTo(L.grip, 6);
      expect(dist3(q.H3, q.K3)).toBeCloseTo(L.thigh, 6); expect(dist3(q.K3, q.A3)).toBeCloseTo(L.shin, 6);
    }
    expect(P.re.S.x).toBeLessThan(150); expect(P.li.S.x).toBeGreaterThan(150);
    expect(P.li.S3.X - P.re.S3.X).toBeCloseTo(36, 6); expect(P.li.H3.X - P.re.H3.X).toBeCloseTo(18, 6); expect(P.li.A3.X - P.re.A3.X).toBeCloseTo(36, 6);
    expect(dist3(P.Hc3, P.Sc3)).toBeCloseTo(L.spine, 6);
  }
});
test('X3c2-E2: Zeichnung: Schichten Gerät, Beine, Rumpf, Arme, Kopf zuoberst; hell und dunkel nur über Klassen und Tokens', () => {
  const svg = X.frameSvg(PN, 1, { marks: true, trace: true }).replace(/^[\s\S]*?<svg/, '<svg'), i = (s) => svg.indexOf(s);
  const head = svg.lastIndexOf('<circle class="x2-near x2-fillb"');
  expect(i('x2-plate')).toBeGreaterThan(-1); expect(i('x2-plate')).toBeLessThan(i('x2-shoe'));
  expect(i('x2-shoe')).toBeLessThan(svg.indexOf('rx="21"')); expect(svg.indexOf('rx="21"')).toBeLessThan(svg.indexOf('class="x2-musf"')); expect(svg.indexOf('class="x2-musf"')).toBeLessThan(head);
  expect(svg.indexOf('x2-mk')).toBeGreaterThan(head);   /* Markierungen liegen über allem */
  expect(svg).not.toMatch(/#[0-9a-fA-F]{3,6}\b|rgb\(/);
  expect(X.frameSvg(PN, 0, { theme: 'light' })).toContain('is-light');
  const d = X.data[PN]; for (let n = 0; n < d.fehler.length; n++) expect(X.frameSvg(PN, 0, { fehler: n })).toContain('x2-ring');
});
test('X3c2-E4: Bausteine: Anker von sitz_oben und hebel_oben unter 1,5 in 21 Phasen; Drehpunkte gespiegelt', () => {
  const d = X.data[PN];
  for (const u of us) { const P = X.pose(PN, u); for (const g of d.geraet) for (const a of (X.gears[g.t].anchors ? X.gears[g.t].anchors(P, g) : [])) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5); }
  const names = X.gears.hebel_oben.anchors(X.pose(PN, .5), d.geraet[2]).map((a) => a.n).join('|'); expect(names).toContain('Drehpunkte gespiegelt'); expect(names).toContain('Hebellänge');
});
test('X3c2-E5: Probe ohne Verstöße (Gelenke, Anker, Bildausschnitt, Markierungen, Fehlbilder, Weg, Ellbogenwinkel)', () => { expect(X.check(PN)).toEqual([]); });
test('X3c2-E17: Maße des Bildes (Öffnung am Start, Abstand der Polster am Ende, Ellbogenwinkel über den Weg) liegen fest', () => {
  const P0 = X.pose(PN, 0), P1 = X.pose(PN, 1), d = X.data[PN], hb = d.geraet[2];
  expect(P0.re.a.hz).toBe(30); expect(P1.re.a.hz).toBe(96.5);
  expect(Math.abs(P0.re.E.x - P0.li.E.x)).toBeCloseTo(2*(18 + 31*Math.cos(30*Math.PI/180)), 6);   /* Abstand der Ellbogen am Start (Schema 89,6) */
  expect(Math.abs(P1.re.E.x - P1.li.E.x)).toBeGreaterThan(26); expect(Math.abs(P1.re.E.x - P1.li.E.x)).toBeLessThan(32);
  const gap = V.gapOf(P1, hb); expect(gap).toBeGreaterThanOrEqual(.5); expect(gap).toBeLessThanOrEqual(4);   /* Polster kurz vor dem Treffen */
  const es = us.map((u) => X.pose(PN, u).re.e); expect(Math.min(...es)).toBeGreaterThanOrEqual(75); expect(Math.max(...es)).toBeLessThanOrEqual(90.0001); expect(Math.max(...es) - Math.min(...es)).toBeLessThanOrEqual(2);
  for (const u of us) { const P = X.pose(PN, u); expect(P.re.E3.Y).toBeCloseTo(P.re.S3.Y, 9); expect(Math.abs(P.re.W3.X - P.re.E3.X)).toBeLessThan(1e-9); expect(P.re.W3.Y).toBeGreaterThan(P.re.E3.Y); }   /* Ellbogen auf Schulterhöhe, Unterarm senkrecht */
  const dx = us.map((u) => { const P = X.pose(PN, u); return Math.abs(P.re.E.x - P.li.E.x); }); for (let i = 1; i < dx.length; i++) expect(dx[i]).toBeLessThan(dx[i - 1]);
});

/* ---------- Mutationstests: zu jeder Regel eine absichtlich falsche Pose oder ein falscher Datensatz ---------- */
test('Regel Hebung 0 bis 180 Grad', () => { const P = X.pose(PN, 0); P.re.a = { ...P.re.a, ab: 200 }; expect(run(P)).toContain('Hebung re 200 Grad außerhalb von 0 bis 180'); });
test('Regel Ellbogen in den Grenzen (auch im Fehlbild)', () => { const P = X.pose(PN, 0); P.li.e = 170; expect(run(P)).toContain('Ellbogen li 170 Grad außerhalb'); expect(run(P, X.data[PN], true)).toContain('Ellbogen li'); });
test('Regel Segmentlängen im Raum', () => {
  for (const [k, n] of [['E3', 'Oberarm'], ['W3', 'Unterarm'], ['G3', 'Griff'], ['K3', 'Oberschenkel'], ['A3', 'Schienbein']]) { const P = X.pose(PN, 0); P.re[k] = { ...P.re[k], z: P.re[k].z + 3 }; expect(run(P, X.data[PN], true), n).toContain(n + ' re: Länge im Raum'); }
  const P = X.pose(PN, 0); P.Sc3 = { ...P.Sc3, Y: P.Sc3.Y + 2 }; expect(run(P)).toContain('Rumpf: Länge im Raum');
});
test('Regel lat und sh gleich 0 in richtigen Posen, im Fehlbild erlaubt', () => {
  expect(mutated((d) => { d.keys[1].p.lat = 5; }).join()).toContain('Seitneigung');
  expect(mutated((d) => { d.keys[1].p.sh = 2; }).join()).toContain('Schulterhub');
  expect(mutated((d) => { d.fehler[0].pose.lat = 6; d.fehler[0].pose.sh = 2; }).join()).not.toMatch(/Seitneigung|Schulterhub/);
});
test('Regel beide Seiten im Raum gespiegelt gleich (0,5), im Fehlbild erlaubt', () => {
  expect(mutated((d) => { d.keys[1].p.li = { hz: 90 }; }).join()).toContain('Seiten nicht gespiegelt gleich im Raum');
  expect(mutated((d) => { d.keys[1].p.re = { ab: 100 }; }).join()).toContain('Seiten nicht gespiegelt gleich im Raum: E');
  expect(X.check(PN)).toEqual([]);   /* das Fehlbild 2 hat ungleiche Seiten und wird nicht gemeldet */
});
test('Regel hz nie unter hzMin in richtigen Posen; im Fehlbild darf hz darunter liegen; ohne hzMin keine Grenze', () => {
  expect(mutated((d) => { d.keys[0].p.hz = -10; }).join()).toContain('hinter der Körperlinie');
  expect(mutated((d) => { d.hzMin = 40; }).join()).toContain('hinter der Körperlinie');
  const v = mutated((d) => { d.fehler[0].pose.hz = -25; }); expect(v.join()).not.toContain('hinter der Körperlinie'); expect(v).toEqual([]);
  expect(mutated((d) => { delete d.hzMin; d.keys[0].p.hz = -10; }).join()).not.toContain('hinter der Körperlinie');
});
test('Regel Polster überdecken sich nicht; Berühren nur mit beruehren:true', () => {
  expect(mutated((d) => { d.keys[1].p.hz = 100; }).join()).toContain('Polster überdecken sich oder berühren einander');
  expect(mutated((d) => { d.keys[1].p.hz = 98; }).join()).toContain('Polster überdecken sich oder berühren einander');
  expect(mutated((d) => { d.keys[1].p.hz = 98; d.beruehren = true; }).join()).not.toContain('Polster überdecken');   /* Abstand 0,37: berühren fast, erlaubt nur mit beruehren */
  expect(mutated((d) => { d.keys[1].p.hz = 99.5; d.beruehren = true; }).join()).toContain('Polster überdecken sich (');
  expect(V.gapOf(X.pose(PN, 1), X.data[PN].geraet[2])).toBeGreaterThan(.5);
});
test('Regel Griffe (ziel G) überdecken sich nicht: Kreise schneiden sich nicht', () => {
  expect(mutated((d) => { d.geraet[2].ziel = 'G'; }).join()).toBe('');
  expect(mutated((d) => { d.geraet[2].ziel = 'G'; d.keys[1].p.hz = 118; }).join()).toContain('Griffe überdecken sich');
});
test('Regel Weg ohne Umkehr', () => {
  expect(mutated((d) => { d.keys = [{ u: 0, p: SD }, { u: .5, p: { ...SE, hz: 95 } }, { u: 1, p: { ...SE, hz: 70 } }]; }).join()).toContain('kehrt um');
  expect(mutated((d) => { d.geraet[2].ziel = 'G'; d.keys = [{ u: 0, p: SD }, { u: .5, p: { ...SE, hz: 95 } }, { u: 1, p: { ...SE, hz: 70 } }]; }).join()).toContain('Weg der Griffe kehrt um');
});
test('Regel Ellbogenwinkel über den Weg höchstens 2 Grad Unterschied (wenn ellbogenGleich)', () => {
  expect(mutated((d) => { d.keys[1].p.fz = -15; }).join()).toContain('Ellbogenwinkel ändert sich');
  expect(mutated((d) => { d.ellbogenGleich = false; d.keys[1].p.fz = -15; }).join()).not.toContain('Ellbogenwinkel');
});
test('Regel Anker: Hebellänge, Lage des Drehpunkts, Sitz, Rückenpolster, Becken', () => {
  expect(mutated((d) => { d.geraet[2].r = 25; }).join()).toContain('gleich Hebellänge: Abweichung');
  expect(mutated((d) => { d.geraet[2].px = 6; }).join()).toContain('gleich Hebellänge: Abweichung');
  expect(mutated((d) => { d.geraet[1].x0 = 5; }).join()).toContain('Rumpfmitte vor der Polstermitte');
  expect(mutated((d) => { d.geraet[1].rueck = -50; }).join()).toContain('Schultern am Rückenpolster');
  expect(mutated((d) => { d.geraet[1].zb = -30; }).join()).toContain('Becken rechts auf dem Sitz');
  expect(mutated((d) => { d.geraet[1].w = 10; }).join()).toContain('Becken');
});
test('Regel Markierungen: Ziel, näheste Stelle, Kreis nicht auf dem Körper, im Bild, mindestens 18 auseinander', () => {
  expect(mutated((d) => { d.punkte[1].ort.ziel = 'li.A'; }).join()).toContain('zeigt nicht auf ihr Ziel');
  expect(mutated((d) => { d.punkte[0].ort.nach = [0, 8]; }).join()).toMatch(/Kreis liegt auf|Kreis liegt auf dem Körper/);
  expect(mutated((d) => { d.punkte[1].ort.nach = [30, 5]; }).join()).toMatch(/Kreis liegt auf|überdecken sich|Körper/);
  expect(mutated((d) => { d.punkte[3].ort.nach = [-50, 60]; }).join()).toContain('außerhalb des Bildausschnitts');
  expect(mutated((d) => { d.punkte[2] = { ort: { j: 're.E', von: [-6, 2], nach: [-32, 12], ziel: 're.E' } }; }).join()).toContain('überdecken sich');
  expect(V.bodyHit(X.pose(PN, 0), { x: 150, y: 58 })).toBeTruthy(); expect(V.bodyHit(X.pose(PN, 0), { x: 141, y: 70 })).toBe('Oberschenkel'); expect(V.bodyHit(X.pose(PN, 0), { x: 150, y: 40 })).toBe('Rumpf'); expect(V.bodyHit(X.pose(PN, 0), { x: 150, y: 20 })).toBe(null);
});
test('Regel Fehlbild weicht ab (10 Grad oder 8 Einheiten) und liegt im Bild', () => {
  expect(mutated((d) => { d.fehler[0].pose = plain(X.params(PN, 1)); }).join()).toContain('weicht im Gelenk');
  expect(mutated((d) => { d.fehler[0].pose.hz = 20; d.vbErr = [200, 22, 40, 40]; }).join()).toContain('außerhalb des Bildausschnitts');
});
test('Regel Bildausschnitt für alle Punkte der Figur', () => { expect(mutated((d) => { d.vb = [100, 22, 100, 112]; }).join()).toContain('Figur außerhalb des Bildausschnitts'); });
test('Live-Werte: Abstand der Ellbogen und der Griffe nehmen vom Start zum Ende ab; kein Sollwert', () => {
  const P0 = X.pose(PN, 0), P1 = X.pose(PN, 1);
  expect(parseInt(X.values.ellbogenabstand.f(P0, P0))).toBeGreaterThan(parseInt(X.values.ellbogenabstand.f(P1, P0)));
  expect(X.values.griffabstand.f(P1, P0)).toMatch(/^\d+ cm$/); expect(X.values.ellbogen.f(P1, P0)).toBe('90°');
});
test('Bestand: ohne Datensatz in der Ansicht oben ändert sich kein Bild der Seiten- und Frontansicht (Stichprobe)', () => {
  const B = env(['exvis.js', 'exvis2.js', ...REST.filter((f) => f !== 'exvis2.oben.js')]).exvis2;
  for (const n of Object.keys(X.data).filter((n) => X.data[n].ansicht !== 'oben')) for (const u of [0, .5, 1]) expect(X.frameSvg(n, u, { marks: true, trace: true })).toBe(B.frameSvg(n, u, { marks: true, trace: true }));
});
