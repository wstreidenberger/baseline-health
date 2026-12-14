/* Übungsdarstellung 2, Frontansicht (docs/PLAN-EXVIS-2.md, X3b-E1, E2, E5, E11): Ansicht-Schicht, Front-Modell, Bausteine und Prüfung mit Mutationstests. Ohne Browser. */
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
const de = JSON.parse(read('src/i18n/parts/exvis2.de.json')), en = JSON.parse(read('src/i18n/parts/exvis2.en.json'));
const TEXTE = { de, en };
const N = 'Kurzhantel Schulterdrücken', d0 = X.data[N];
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn, name = N) {
  const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]);
  try { return X.check(name, TEXTE); } finally { X.data[name] = orig; }
}
const us = Array.from({ length: 21 }, (_, i) => i / 20);
const FV = X.viewOf(d0);
const SD = { ab: 90, hz: 30, fx: 0, fz: 0, dreh: 0 }, SU = { ab: 172, hz: 30, fx: 0, fz: 0, dreh: 0 };
const dist3 = (a, b) => Math.hypot(a.X - b.X, a.Y - b.Y, a.z - b.z);

test('X3b-E1 Ansicht-Schicht: Seite und Front sind eingetragen, Ansicht je Datensatz, unbekannte Ansicht fällt auf die Seite; registerView macht eine Ansicht nutzbar', () => {
  expect(X.views.seite).toBe(true); expect(X.views.front).toBe(true);
  expect(X.viewOf(X.data['Rumänisches Kreuzheben Kurzhantel']).id).toBe('seite'); expect(FV.id).toBe('front');
  for (const k of ['pose', 'fig', 'guides', 'pts4', 'bodyHit', 'named', 'jointPt', 'markPts', 'jval']) { expect(FV[k], k).toBeTruthy(); expect(X.viewOf(X.data['Rumänisches Kreuzheben Kurzhantel'])[k], 'seite ' + k).toBeTruthy(); }
  const d = plain(d0); d.ansicht = 'probeansicht'; X.data['Probe Ansicht'] = d;
  try { expect(X.check('Probe Ansicht').join()).toContain('Ansicht unbekannt'); X.registerView('probeansicht', FV); expect(X.views.probeansicht).toBe(true); expect(X.check('Probe Ansicht', TEXTE).filter((v) => /noch nicht gebaut|Ansicht unbekannt/.test(v))).toEqual([]); }
  finally { delete X.data['Probe Ansicht']; delete X.views.probeansicht; }
});
test('Ladereihenfolge: exvis2.front.js vor exvis2.js (so sortiert der Build) liefert dasselbe Ergebnis', () => {
  expect(REST[0]).toBe('exvis2.front.js');
  const B2 = env(['exvis.js', 'exvis2.front.js', 'exvis2.js', ...REST.filter((f) => f !== 'exvis2.front.js')]).exvis2;
  expect(B2.views.front).toBe(true); expect(B2.gears.sitz_front).toBeTruthy(); expect(B2.gears.kurzhantel_front).toBeTruthy();
  expect(B2.frameSvg(N, .5, { marks: true })).toBe(X.frameSvg(N, .5, { marks: true }));
});
test('Front-Modell: Segmentlängen im Raum gleich XM.LEN, Schultern 36 und Hüften 18 auseinander, beide Seiten gespiegelt, Kopf über der Mitte', () => {
  const L = X.model.LEN;
  for (const u of us) {
    const P = X.pose(N, u);
    for (const sd of ['re', 'li']) { const q = P[sd]; expect(dist3(q.S3, q.E3)).toBeCloseTo(L.ua, 6); expect(dist3(q.E3, q.W3)).toBeCloseTo(L.fa, 6); expect(dist3(q.W3, q.G3)).toBeCloseTo(L.grip, 6); expect(dist3(q.H3, q.K3)).toBeCloseTo(L.thigh, 6); expect(dist3(q.K3, q.A3)).toBeCloseTo(L.shin, 6); }
    expect(P.li.S3.X - P.re.S3.X).toBeCloseTo(36, 6); expect(P.li.H3.X - P.re.H3.X).toBeCloseTo(18, 6);
    expect(dist3(P.Hc3, P.Sc3)).toBeCloseTo(L.spine, 6);
    expect((P.re.E.x - 150) + (P.li.E.x - 150)).toBeCloseTo(0, 6); expect(P.re.E.y).toBeCloseTo(P.li.E.y, 6);
    expect(P.HD.x).toBeCloseTo(150, 6);
  }
  expect(X.pose(N, 0).J.knee).toBeCloseTo(90, 6); expect(X.pose(N, 0).J.hip).toBeCloseTo(90, 6);
});
test('Front-Modell: Hebung, Ebene und Richtung des Unterarms bestimmen die Ellbogenbeugung (Rechenbeispiele)', () => {
  const f = (p) => FV.pose(p);
  expect(f({ ab: 90, hz: 30, fx: 0, fz: 0 }).re.e).toBeCloseTo(90, 6);          /* Oberarm waagerecht, Unterarm senkrecht */
  expect(f({ ab: 180, hz: 30, fx: 0, fz: 0 }).re.e).toBeCloseTo(0, 6);          /* beide senkrecht nach oben: gestreckt */
  expect(f({ ab: 0, hz: 30, fx: 180, fz: 0 }).re.e).toBeCloseTo(0, 6);          /* Arm hängt, Unterarm nach unten: gestreckt */
  const a = f({ ab: 90, hz: 0 }), b = f({ ab: 90, hz: 90 });
  expect(a.re.E3.X - a.re.S3.X).toBeCloseTo(-31, 6); expect(a.re.E3.z - a.re.S3.z).toBeCloseTo(0, 6);   /* hz 0 = genau zur Seite (rechter Arm: X negativ) */
  expect(b.re.E3.z - b.re.S3.z).toBeCloseTo(31, 6); expect(b.re.E3.X - b.re.S3.X).toBeCloseTo(0, 6);   /* hz 90 = genau nach vorn */
  expect(b.re.E.x - b.re.S.x).toBeCloseTo(0, 6); expect(b.re.E.y - b.re.S.y).toBeCloseTo(31*.30, 6);   /* nach vorn erscheint verkürzt, nach unten versetzt */
  const c = f({ ab: 90, hz: 30, fx: 20 }); expect(c.re.W3.X - c.re.E3.X).toBeLessThan(0);   /* fx positiv: Unterarm nach außen (rechts = links im Bild) */
  expect(f({ lat: 10 }).Sc3.X).toBeGreaterThan(0); expect(f({ sh: 5 }).re.S3.Y - f({}).re.S3.Y).toBeCloseTo(5, 6);
  const o = f({ ab: 90, re: { ab: 60 } }); expect(o.re.a.ab).toBe(60); expect(o.li.a.ab).toBe(90);
});
test('Bausteine: sitz_front (Becken auf dem Sitz, Rumpfmitte vor der Lehnenmitte, beide Füße am Boden) und kurzhantel_front (Hände an den Hanteln) in 21 Phasen unter 1,5', () => {
  for (const u of us) {
    const P = X.pose(N, u);
    for (const g of d0.geraet) for (const a of (X.gears[g.t].anchors ? X.gears[g.t].anchors(P, g) : [])) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);
  }
  const names = d0.geraet.flatMap((g) => X.gears[g.t].anchors(X.pose(N, 0), g)).map((a) => a.n).join('|');
  for (const k of ['Becken rechts auf dem Sitz', 'Becken links auf dem Sitz', 'Rumpfmitte vor der Lehnenmitte', 'Hand an der Hantel', 'Fuß nah am Boden', 'Fuß fern am Boden']) expect(names).toContain(k);
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'sitz_front').h += 6; }).join()).toMatch(/Becken (rechts|links) auf dem Sitz: Abweichung/);
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'sitz_front').x0 = 10; }).join()).toContain('Rumpfmitte vor der Lehnenmitte');
  const L = X.gears.sitz_front.svg(X.pose(N, 0), d0.geraet[1]);
  expect(L).toContain('x2-bench');
  expect(d0.geraet.map((g) => g.t)).toEqual(['boden', 'sitz_front', 'kurzhantel_front']);
});
test('Baustein kurzhantel_front: Scheiben von der Seite schmal, bei dreh 90 als Scheibe zum Betrachter; Griff quer bei 0 und 180', () => {
  const w = (dreh) => { const svg = X.gears.kurzhantel_front.svg(FV.pose({ ...SD, dreh }), { t: 'kurzhantel_front' }); return [...svg.matchAll(/rx="([\d.]+)"/g)].map((m) => +m[1]); };
  expect(Math.max(...w(0))).toBeLessThan(3); expect(Math.min(...w(90))).toBeGreaterThan(6); expect(Math.max(...w(180))).toBeLessThan(3);
  expect(X.values.handflaechen.f(FV.pose({ ...SD, dreh: 0 }))).toBe('exvis2.ui.palm.vorn'); expect(X.values.handflaechen.f(FV.pose({ ...SD, dreh: 90 }))).toBe('exvis2.ui.palm.zueinander'); expect(X.values.handflaechen.f(FV.pose({ ...SD, dreh: 180 }))).toBe('exvis2.ui.palm.zudir');
});
test('Prüfung Front: richtiger Datensatz ohne Verstöße; Hebung 0 bis 180 (Mutation: 190 Grad)', () => {
  expect(X.check(N, TEXTE)).toEqual([]);
  expect(mutated((x) => { x.keys[1].p.ab = 190; }).join()).toContain('Hebung');
  expect(mutated((x) => { x.keys[1].p.ab = -5; }).join()).toContain('Hebung');
});
test('Prüfung Front: Ellbogen in den Gelenkgrenzen (Mutation: Unterarm gegen den Oberarm geklappt)', () => {
  expect(mutated((x) => { x.keys[1].p = { ab: 170, hz: 30, fx: 180, fz: 0, dreh: 0 }; }).join()).toMatch(/Ellbogen[^']* Grad außerhalb/);
});
test('Prüfung Front: in richtigen Posen Seitneigung und Schulterhub gleich 0 (Mutationen), im Fehlbild erlaubt', () => {
  expect(mutated((x) => { x.keys[0].p.lat = 5; }).join()).toContain('Seitneigung');
  expect(mutated((x) => { x.keys[1].p.sh = 3; }).join()).toContain('Schulterhub');
  expect(X.errorPose(N, 0).sh).toBeGreaterThan(0);
  expect(X.check(N, TEXTE).filter((v) => /Fehlbild/.test(v))).toEqual([]);
});
test('Prüfung Front: beide Seiten gespiegelt gleich unter 0,5 Einheiten (Mutation: eine Seite anders)', () => {
  expect(mutated((x) => { x.keys[0].p.re = { ab: 80 }; }).join()).toContain('Seiten nicht gespiegelt gleich');
  expect(mutated((x) => { x.keys[1].p.li = { hz: 45 }; }).join()).toContain('Seiten nicht gespiegelt gleich');
});
test('Prüfung Front: Handgelenk über dem Ellbogen unter 2 Einheiten (Mutation: Unterarm kippt nach innen oder außen)', () => {
  expect(mutated((x) => { x.keys[0].p.fx = 10; }).join()).toContain('nicht über dem Ellbogen');
  expect(mutated((x) => { x.keys[0].p.fx = -10; }).join()).toContain('nicht über dem Ellbogen');
  expect(mutated((x) => { x.ohneHandgelenkRegel = true; x.keys[0].p.fx = 10; }).join()).not.toContain('nicht über dem Ellbogen');
});
test('F97-E1 Prüfung Front: Seiten im Raum gespiegelt gleich und dreh beider Seiten gleich (FUNDE 97 Pose 1, Mutationen)', () => {
  expect(mutated((x) => { x.keys[0].p.re = { dreh: 30 }; x.keys[0].p.li = { dreh: 0 }; }).join()).toContain('Seiten nicht gespiegelt gleich: dreh');
  expect(mutated((x) => { x.keys[1].p.dreh = 0; x.keys[1].p.li = { dreh: 360.4 }; }).join()).not.toContain('Seiten nicht gespiegelt gleich');   /* über 360 Grad hinweg gleich */
  expect(mutated((x) => { x.keys[1].p.li = { dreh: 359 }; }).join()).toContain('Seiten nicht gespiegelt gleich: dreh');
  const run = (fn, fehler) => { const bad = []; const P = FV.pose(SD); fn(P); FV.checkPose(P, d0, 0, 't: ', (m) => bad.push(m), !!fehler); return bad.join(); };
  expect(run(() => {})).toBe('');
  for (const k of ['S', 'E', 'W', 'G']) {
    expect(run((P) => { P.li[k + '3'] = { ...P.li[k + '3'], z: P.li[k + '3'].z + 1 }; }), k + ' Tiefe').toContain('Seiten nicht gespiegelt gleich im Raum: ' + k);
    expect(run((P) => { P.li[k + '3'] = { ...P.li[k + '3'], Y: P.li[k + '3'].Y + 1 }; }), k + ' Höhe').toContain('Seiten nicht gespiegelt gleich im Raum: ' + k);
  }
  expect(run((P) => { P.li.E3 = { ...P.li.E3, z: P.li.E3.z + 1 }; }, true)).not.toContain('Seiten nicht gespiegelt');   /* im Fehlbild erlaubt */
  expect(run((P) => { P.li.a = { ...P.li.a, dreh: 40 }; }, true)).toBe('');
});
test('F97-E2 Prüfung Front: hz je Seite von 0 bis 90 Grad, auch im Fehlbild (FUNDE 97 Pose 2, Mutationen)', () => {
  expect(mutated((x) => { x.keys.forEach((k) => { k.p.hz = -45; }); }).join()).toMatch(/Ebene der Hebung re -45[^']* Grad außerhalb von 0 bis 90/);
  expect(mutated((x) => { x.keys[1].p.hz = 120; }).join()).toContain('außerhalb von 0 bis 90');
  expect(mutated((x) => { x.keys[1].p.hz = 0; }).join()).not.toContain('außerhalb von 0 bis 90');
  expect(mutated((x) => { x.keys[1].p.hz = 90; }).join()).not.toContain('außerhalb von 0 bis 90');
  expect(mutated((x) => { x.fehler[0].pose.hz = -45; }).join()).toContain('außerhalb von 0 bis 90');
  expect(mutated((x) => { x.fehler[1].pose.li = { hz: 95 }; }).join()).toMatch(/Ebene der Hebung li 95[^']* Grad außerhalb von 0 bis 90/);
  const bad = []; const P = FV.pose({ ...SD, hz: -45 }); FV.checkPose(P, d0, 0, 't: ', (m) => bad.push(m), true);
  expect(bad.join()).toContain('außerhalb von 0 bis 90');
});
test('F97-E3 Prüfung Front: Handgelenk auch in der Tiefe über dem Ellbogen, Abstand in z unter 2 (FUNDE 97 Pose 3, Mutationen)', () => {
  const m = mutated((x) => { x.keys[0].p.fz = 80; }).join();
  expect(m).toContain('nicht über dem Ellbogen'); expect(m).toMatch(/Handgelenk re nicht über dem Ellbogen[^']*Tiefe/);
  expect(mutated((x) => { x.keys[0].p.fz = -15; }).join()).toMatch(/nicht über dem Ellbogen[^']*Tiefe/);
  expect(mutated((x) => { x.keys[0].p.fx = 10; }).join()).toMatch(/nicht über dem Ellbogen[^']*Breite/);
  expect(mutated((x) => { x.ohneHandgelenkRegel = true; x.keys[0].p.fz = 80; }).join()).not.toContain('nicht über dem Ellbogen');
  expect(mutated((x) => { x.keys[0].p.fz = 3; }).join()).not.toContain('nicht über dem Ellbogen');   /* 25*sin 3 Grad = 1,3 unter 2 */
});
test('F97-E4 Gegenprobe: beide Übungen der Frontansicht bleiben ohne Meldung', () => {
  expect(X.check(N, TEXTE)).toEqual([]); expect(X.check('Arnold Press', TEXTE)).toEqual([]);
});
test('Prüfung Front: Segmentlängen im Raum unverändert (Mutation: verkürzter Oberarm in der Pose)', () => {
  const bad = []; const P = FV.pose(SD); P.re.E3 = { ...P.re.E3, Y: P.re.E3.Y + 3 };
  FV.checkPose(P, d0, 0, 't: ', (m) => bad.push(m), false);
  expect(bad.join()).toContain('Länge im Raum');
});
test('Prüfung Front: Hanteln berühren weder einander noch den Kopf, Abstand mindestens 2 (Mutationen an der fertigen Pose)', () => {
  const run = (fn) => { const bad = []; const P = FV.pose(SU); fn(P); FV.checkPose(P, d0, 1, 't: ', (m) => bad.push(m), false); return bad.join(); };
  expect(run(() => {})).toBe('');
  expect(run((P) => { P.re.G = { x: 147, y: P.re.G.y }; P.li.G = { x: 153, y: P.li.G.y }; })).toContain('Hanteln berühren einander');
  expect(run((P) => { P.re.G = { x: P.HD.x - 6, y: P.HD.y - 4 }; })).toContain('berührt den Kopf');
});
test('Prüfung Front: Weg der Hanteln ohne Umkehr in der Höhe (Mutation: Zwischenstellung zu tief)', () => {
  expect(mutated((x) => { x.keys = [{ u: 0, p: SD }, { u: .5, p: { ...SD, ab: 140 } }, { u: .7, p: { ...SD, ab: 110 } }, { u: 1, p: SU }]; }).join()).toContain('kehrt in der Höhe um');
  const h = us.map((u) => X.pose(N, u).re.G3.Y); for (let i = 1; i < h.length; i++) expect(h[i]).toBeGreaterThanOrEqual(h[i - 1] - 1e-9);
});
test('Prüfung Front: Markierungen (Ziel, Abstand, näher am Ziel als an jedem anderen Punkt, Kreis nicht auf Körper oder Gelenk)', () => {
  expect(mutated((x) => { x.punkte[2].ort.ziel = 'li.E'; delete x.punkte[2].ort.tol; }).join()).toContain('zeigt nicht auf ihr Ziel');
  expect(mutated((x) => { x.punkte[1].ort.ziel = 'sp8'; }).join()).toMatch(/liegt re\.S näher|zeigt nicht auf ihr Ziel/);
  expect(mutated((x) => { x.punkte[2].ort.nach = [-8, 4]; }).join()).toMatch(/der Kreis liegt auf/);
  expect(mutated((x) => { x.punkte[1].ort.nach = [0, 12]; }).join()).toMatch(/der Kreis liegt auf dem Körper|der Kreis liegt auf|überdecken sich/);
  expect(mutated((x) => { x.punkte[0].ort.nach = [100, -4]; }).join()).toContain('außerhalb des Bildausschnitts');
  expect(mutated((x) => { x.punkte[3].ort.nach = x.punkte[2].ort.nach.slice(); x.punkte[3].ort.j = 're.E'; }).join()).toContain('überdecken sich');
  const P = X.pose(N, 0); expect(FV.bodyHit(P, { x: 150, y: 125 })).toBe('Rumpf'); expect(FV.bodyHit(P, { x: 75, y: 125 })).toBe(null); expect(FV.bodyHit(P, { x: 150, y: 66 })).toBe('Kopf');
});
test('Prüfung Front: Fehlbild weicht im genannten Wert um mindestens 10 Grad oder Einheiten ab (Mutationen)', () => {
  expect(mutated((x) => { x.fehler[0].pose = plain(x.keys[0].p); }).join()).toContain('weicht im Gelenk sh');
  expect(mutated((x) => { x.fehler[1].pose.fx = -5; }).join()).toContain('weicht im Gelenk re_fx');
  expect(mutated((x) => { x.fehler[2].pose.ab = 85; }).join()).toContain('weicht im Gelenk ab');
});
test('Bildausschnitt: Figur und Hanteln liegen in allen Phasen und in den Fehlbildern im Bild (Mutation: Ausschnitt zu klein)', () => {
  expect(mutated((x) => { x.vb = [100, 60, 80, 80]; }).join()).toContain('außerhalb des Bildausschnitts');
});
test('Zeichnung: Front-Bild enthält Sitz, Lehne, Figur, Schulterkappe und beide Hanteln; Bildpunkte der Frontfigur sind beidseitig gespiegelt', () => {
  const svg = X.frameSvg(N, 0, { marks: true, trace: true });
  expect((svg.match(/class="x2-musf"/g) || []).length).toBe(2); expect((svg.match(/class="x2-trace"/g) || []).length).toBe(2); expect(svg).toContain('x2-bench'); expect((svg.match(/<ellipse class="x2-db"/g) || []).length).toBe(4);
  expect((X.frameSvg(N, 0, { fehler: 0 }).match(/class="x2-musf"/g) || []).length).toBe(0);
});

const AN = 'Arnold Press', ad = X.data[AN];
test('Arnold Press (stehend): Beine gestreckt, Füße schulterbreit am Boden, Rumpfmitte zwischen den Füßen; Mutationen: Rumpf weit zur Seite verschoben', () => {
  expect(ad).toBeTruthy(); expect(X.check(AN, TEXTE)).toEqual([]);
  for (const u of us) {
    const P = X.pose(AN, u);
    expect(P.stehend).toBe(true); expect(P.J.knee, 'Knie gestreckt u=' + u).toBeLessThan(.5); expect(P.J.hip, 'Hüfte (Beine leicht gespreizt) u=' + u).toBeLessThan(10);
    expect(P.li.A3.X - P.re.A3.X).toBeCloseTo(36, 6); expect(P.re.A3.Y).toBeCloseTo(7, 6);
    expect(Math.abs(X.util.shoeLow(P.A, P.fr) - X.model.FLOOR)).toBeLessThan(1.5);
    const L = X.model.LEN; expect(dist3(P.re.H3, P.re.K3)).toBeCloseTo(L.thigh, 6); expect(dist3(P.re.K3, P.re.A3)).toBeCloseTo(L.shin, 6);
  }
  expect(mutated((x) => { x.keys.forEach((k) => { k.p.ox = 60; }); }, AN).join()).toMatch(/Schwerpunkt|außerhalb des Bildausschnitts/);
  const bad = []; const P = X.viewOf(ad).pose(X.params(AN, 0)); P.Sc3 = { ...P.Sc3, X: 100 }; P.HD3 = { ...P.HD3, X: 100 }; X.viewOf(ad).checkPose(P, ad, 0, 't: ', (m) => bad.push(m), false);
  expect(bad.join()).toContain('Schwerpunkt');
});
test('Arnold Press: Drehung läuft über den ganzen Weg von 180 über 90 bis 0 Grad (gleichmäßig fallend), Handflächen-Wert zu dir, zueinander, nach vorn; Mitte zeigt die Hantel von der Stirnseite', () => {
  const dr = us.map((u) => X.pose(AN, u).re.a.dreh);
  expect(dr[0]).toBeCloseTo(180, 6); expect(dr[20]).toBeCloseTo(0, 6); expect(X.pose(AN, .5).re.a.dreh).toBeCloseTo(90, 6);
  for (let i = 1; i < dr.length; i++) expect(dr[i]).toBeLessThan(dr[i - 1]);
  const v = (u) => X.values.handflaechen.f(X.pose(AN, u));
  expect(v(0)).toBe('exvis2.ui.palm.zudir'); expect(v(.5)).toBe('exvis2.ui.palm.zueinander'); expect(v(1)).toBe('exvis2.ui.palm.vorn');
  const rx = (u) => [...X.gears.kurzhantel_front.svg(X.pose(AN, u), {}).matchAll(/rx="([\d.]+)"/g)].map((m) => +m[1]);
  expect(Math.min(...rx(.5))).toBeGreaterThan(6); expect(Math.max(...rx(0))).toBeLessThan(3); expect(Math.max(...rx(1))).toBeLessThan(3);
  expect(mutated((x) => { x.keys[1].p.ab = 20; x.keys[1].p.fz = 0; }, AN).join()).toContain('kehrt in der Höhe um');
});
test('Arnold Press: Start auf Schulterhöhe (Hand höchstens 14 Einheiten über dem Schultergelenk, nicht darunter), Hanteln berühren Kopf und einander nicht, Fehlbild Start zu tief liegt mindestens 8 Einheiten tiefer', () => {
  const P = X.pose(AN, 0); expect(P.re.G3.Y - P.re.S3.Y).toBeGreaterThan(-2); expect(P.re.G3.Y - P.re.S3.Y).toBeLessThan(14);
  expect(X.pose(AN, 0).re.G3.Y).toBeLessThan(X.pose(AN, 1).re.G3.Y);
  const lo = X.errorPose(AN, 2); expect(P.re.G.y - lo.re.G.y).toBeLessThan(-8);
  expect(mutated((x) => { x.keys[0].p.fx = -30; }, AN).join()).toMatch(/Kopf|einander/);
});
