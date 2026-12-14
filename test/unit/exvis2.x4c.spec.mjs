/* Übungsdarstellung 2, Paket X4c-1 (Klimmzug): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X4c“, X4c-E5 bis X4c-E16). Ohne Browser. */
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
const name = 'Klimmzug', d = X.data[name], P = d.texte + '.';
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const BAR = () => d.geraet.find((g) => g.t === 'klimmzugstange');
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const HEAD_RY = 10.6, HEAD_RX = 9.2;   /* Halbmesser des gezeichneten Kopfes (Ellipse, wie in exvis2.js): Unterkante des Kopfkreises bei aufrechtem Kopf = Kopfmitte + 10,6 */
const headBottom = (p) => p.HD.y + Math.hypot(HEAD_RX * Math.sin(p.hdAng * XM.D), HEAD_RY * Math.cos(p.hdAng * XM.D));   /* tiefster Punkt der gedrehten Ellipse */
const sole = (p) => Math.min(XM.FLOOR - X.util.shoeLow(p.A, p.fr), XM.FLOOR - X.util.shoeLow(p.far.A, p.far.fr));
const pv = (fn) => { X.preview = true; try { return fn(); } finally { X.preview = false; } };

test('Datensatz: „Klimmzug“ mit Vorsatz exvis2.klimm, drei Quellen (alle org), freigegeben (Abnahme X4c-1); „Klimmzug mit Band“ hat einen Datensatz (seit X4c-2), ohne Freischaltung nur mit Vorschau-Schalter sichtbar; X.check ohne Meldung (mit Vorschau-Schalter)', () => {
  expect(d).toBeTruthy(); expect(d.texte).toBe('exvis2.klimm'); expect(d.abgenommen).toBe(true); expect(d.abnahme).toContain('Abnahme X4c-1 vom 15.11.2026'); expect(d.abnahme).toContain('Abnahme X4c-1: Klimmzug (15.11.2026)');
  expect(X.has(name)).toBe(true);
  pv(() => { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); });
  /* geändert mit X4c-2 (X4c-E41): „Klimmzug mit Band“ hat seit X4c-2 einen Datensatz; ohne Freischaltung (abgenommen:false) bleibt er ohne Vorschau-Schalter unsichtbar */
  for (const n of ['Klimmzug mit Band']) { expect(X.data[n]).toBeTruthy(); expect(X.canon(n)).toBe(n); for (const p of [false, true]) { X.preview = p; try { expect(X.has(n), n).toBe(p || X.data[n].abgenommen === true); } finally { X.preview = false; } } }
  expect(d.ansicht).toBe('seite'); expect(d.einstellung).toBe(false); expect(d.hinweis).toBe('person'); expect(d.steigt).toBe('auf'); expect(d.linear).toBe(true);
  expect(d.quellen.map((q) => q.url)).toEqual(['https://www.acefitness.org/resources/everyone/exercise-library/191/pull-ups/', 'https://www.nasm.org/exercise-library/pull-up', 'https://www.nfpt.com/?p=10925']);
  expect(d.quellen.every((q) => q.org === true)).toBe(true);
  for (let i = 1; i <= 4; i++) expect(d.belege['abbruch.' + i]).toBe('regel');
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  expect(d.fehler).toHaveLength(3); expect(d.fehler.map((e) => e.gelenk)).toEqual(['s', 'e', 'n']);
  expect(d.punkte).toHaveLength(5); expect(d.punkte.map((p) => p.ort.ziel)).toEqual(['G', 'S', 'sp2', 'E', 'HD']);
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
  /* der Vorsatz gehört nur diesem Datensatz */
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === d.texte)).toEqual([name]);
});

test('Pose-Zusatz haengt (X4c-E5): die Hand liegt in jeder Phase und in jedem Fehlbild genau auf der Stange; ohne haengt bleibt die Pose unverändert; die Verschiebung ist starr', () => {
  const B = BAR();
  for (const u of us) { const p = X.pose(name, u); expect(dist(p.G, { x: B.x, y: B.y }), 'u=' + u).toBeLessThan(1e-9); }
  for (let i = 0; i < 3; i++) { const p = X.errorPose(name, i); expect(dist(p.G, { x: B.x, y: B.y }), 'Fehlbild ' + (i + 1)).toBeLessThan(1e-9); }
  /* Pose ohne haengt: kein Eingriff (das Feld fehlt, ox und lift bleiben, wie sie sind) */
  const q = { s: 0, k: 0, th: 0, r: 0, n: 0, a: 150, e: 20, uk: .9 };
  expect(XM.pose(q)).toEqual(XM.pose(Object.assign({}, q, { haengt: undefined })));
  expect(XM.pose(Object.assign({}, q, { ox: 7, lift: 3 }))).toEqual(XM.pose(Object.assign({}, q, { ox: 7, lift: 3, haengt: undefined })));
  /* mit haengt: gleich der Pose mit den berechneten ox und lift; starr verschoben (Abstand Hand zu Hüfte unverändert) */
  const p0 = XM.pose(q), ph = XM.pose(Object.assign({}, q, { haengt: { x: 150, y: 20 } }));
  expect(ph.G.x).toBeCloseTo(150, 9); expect(ph.G.y).toBeCloseTo(20, 9);
  expect(XM.pose(Object.assign({}, q, { ox: 150 - p0.G.x, lift: p0.G.y - 20 }))).toEqual(ph);
  expect(dist(ph.G, ph.H)).toBeCloseTo(dist(p0.G, p0.H), 9); expect(dist(ph.S, ph.HD)).toBeCloseTo(dist(p0.S, p0.HD), 9);
  expect(ph.J).toEqual(p0.J);   /* Gelenkwinkel unverändert */
  /* das Feld haengt steht in keinem anderen Datensatz, ändert also keinen Bestand */
  for (const n of Object.keys(X.data).filter((m) => m !== name && m !== 'Klimmzug mit Band')) { const o = X.data[n]; expect(JSON.stringify(o.keys) + JSON.stringify(o.fehler), n).not.toContain('haengt'); }
});

test('Baustein klimmzugstange (X4c-E6): drei Anker in allen 41 Phasen und in den Fehlbildern (Hand unter 1,5; Sohle mindestens 10 über dem Boden (X4c-E18); Kopf-Stange mindestens Kopfradius plus Stangenradius plus 1); Messwerte', () => {
  const B = BAR(), G = X.gears.klimmzugstange;
  let minSole = 1e9, minHead = 1e9, maxHand = 0;
  for (const u of us) {
    const p = X.pose(name, u), an = G.anchors(p, B);
    expect(an.map((a) => a.n)).toEqual(['Hand an der Stange', 'Schuhsohle mindestens 10 Einheiten über dem Boden', 'Kopf berührt die Stange nicht']);
    for (const a of an) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);
    minSole = Math.min(minSole, sole(p)); minHead = Math.min(minHead, dist(p.HD, { x: B.x, y: B.y })); maxHand = Math.max(maxHand, dist(p.G, { x: B.x, y: B.y }));
  }
  for (let i = 0; i < 3; i++) { const p = X.errorPose(name, i); for (const a of G.anchors(p, B)) expect(a.d, 'Fehlbild ' + (i + 1) + ' ' + a.n).toBeLessThan(1.5); minSole = Math.min(minSole, sole(p)); minHead = Math.min(minHead, dist(p.HD, { x: B.x, y: B.y })); }
  expect(minSole, 'kleinster Abstand Sohle zum Boden').toBeGreaterThanOrEqual(10);   /* gemessen 10,9 (X4c-E18: mindestens 10) */
  expect(minHead, 'kleinster Abstand Kopfmitte zur Stangenachse').toBeGreaterThanOrEqual(14.9);   /* gemessen 15,01; verlangt mindestens 10,6 + 2,8 + 1 = 14,4 */
  expect(maxHand).toBeLessThan(1e-9);
  expect(B.r).toBe(2.8); expect(B.x - X.pose(name, 0).S.x, 'Stange vor dem Schultergelenk').toBeGreaterThanOrEqual(12); expect(B.x - X.pose(name, 0).S.x).toBeLessThanOrEqual(15.1);
  /* der Boden prüft die Füße bei lift nicht (Plan E6); die fernen Füße prüft der Baustein selbst (fern:"frei" im Boden) */
  expect(d.geraet[0]).toMatchObject({ t: 'boden', fern: 'frei' });
  /* Mutationen: Stange um 5 Einheiten verschoben (waagerecht und senkrecht), Füße am Boden, Kopf in der Stange */
  expect(mutated((x) => { x.geraet[1].x += 5; }).join()).toMatch(/Hand an der Stange: Abweichung/);
  expect(mutated((x) => { x.geraet[1].y -= 5; }).join()).toMatch(/Hand an der Stange: Abweichung/);
  expect(mutated((x) => { x.geraet[1].y += 5; }).join()).toMatch(/Hand an der Stange: Abweichung/);
  expect(mutated((x) => { x.geraet[1].y += 1; x.keys.forEach((k) => { k.p.haengt.y += 1; }); x.fehler.forEach((e) => { e.pose.haengt.y += 1; }); }).join()).toMatch(/Schuhsohle mindestens 10 Einheiten über dem Boden/);   /* ganzer Hang 1 Einheit tiefer: Sohle nur noch 9,9 über dem Boden */
  expect(mutated((x) => { x.keys[x.keys.length - 1].p.n = 60; }).join()).toMatch(/Kopf berührt die Stange nicht: Abweichung/);   /* Kopf nach vorn in die Stange */
});

test('Start und Ende (X4c-E7): Hang mit Beugung höchstens 10 Grad; Ende mit Kinn auf Höhe der Stange (höchstens 3 Einheiten), Ellbogen unter der Schulter und höchstens 10 Einheiten waagerecht davon; Schulter wandert waagerecht höchstens 3; Körper senkrecht', () => {
  const B = BAR(), p0 = X.pose(name, 0), p1 = X.pose(name, 1);
  expect(p0.J.elbow, 'Ellbogenbeugung am Start').toBeLessThanOrEqual(10); expect(p0.J.elbow).toBeCloseTo(4.89, 1); expect(p0.J.farElbow).toBeLessThanOrEqual(10);
  expect(p0.G.y - p0.S.y).toBeLessThan(0);   /* Hand über der Schulter */
  const chin = headBottom(p1);   /* Unterkante des Kopfkreises */
  expect(Math.abs(chin - B.y), 'Kinn gegen Stangenachse').toBeLessThanOrEqual(3); expect(Math.abs(chin - B.y)).toBeLessThan(.01);   /* gemessen 0,001 */
  expect(Math.abs(p1.n)).toBe(0); expect(p1.hdAng).toBe(0);
  expect(p1.E.y - p1.S.y, 'Ellbogen unter der Schulter').toBeGreaterThan(20);
  expect(Math.abs(p1.E.x - p1.S.x), 'Ellbogen waagerecht von der Schulter').toBeLessThanOrEqual(10); expect(Math.abs(p1.E.x - p1.S.x)).toBeLessThan(2.5);   /* gemessen 2,2 */
  const sx = us.map((u) => X.pose(name, u).S.x); expect(Math.max(...sx) - Math.min(...sx), 'Schulter waagerecht').toBeLessThanOrEqual(3); expect(Math.max(...sx) - Math.min(...sx)).toBeLessThan(.5);   /* gemessen 0,2 */
  for (const u of us) { const p = X.pose(name, u); expect(p.th).toBe(0); expect(p.r).toBe(0); expect(p.s).toBe(0); expect(p.k).toBe(0); expect(Math.abs(p.J.spine)).toBeLessThanOrEqual(5); expect(p.H.x).toBeCloseTo(p.S.x, 9); expect(p.A.x).toBeCloseTo(p.S.x, 9); }   /* Körper senkrecht, Beine gestreckt nebeneinander */
  const sy = us.map((u) => X.pose(name, u).S.y); for (let i = 1; i < sy.length; i++) expect(sy[i], 'Körper steigt gleichmäßig, u=' + us[i]).toBeLessThan(sy[i - 1] + 1e-9);
  expect(sy[0] - sy[40], 'Weg nach oben').toBeGreaterThan(50); expect(sy[0] - sy[40]).toBeLessThan(55);   /* gemessen 53,7 */
  for (const u of us) { const p = X.pose(name, u); expect(p.J.elbow, 'Beugung u=' + u).toBeLessThan(155); expect(p.J.sho).toBeLessThanOrEqual(190); }
  /* Mutation: Ende zu tief (Kinn 7 Einheiten unter der Stange) fällt im Test oben auf */
  const tief = plain(X.params(name, 1)); tief.a = 80; tief.e = 100; const pt = XM.pose(tief); expect(Math.abs(headBottom(pt) - B.y)).toBeGreaterThan(3);
});

test('Fehlbilder (X4c-E11): „Mit Schwung“ (Stange zu Knöchel mindestens 10 Grad aus der Senkrechten, mittlere Höhe), „Unten nicht ganz gestreckt“ (Beugung mindestens 25 Grad, tiefster Punkt), „Nacken überstreckt“ (Kopf mindestens 20 Grad nach hinten, Kinn über der Stange)', () => {
  const B = BAR(), p0 = X.pose(name, 0), p1 = X.pose(name, 1);
  const f1 = X.errorPose(name, 0), f2 = X.errorPose(name, 1), f3 = X.errorPose(name, 2);
  const ang = (p) => Math.abs(Math.atan2(p.A.x - B.x, p.A.y - B.y)) * 180 / Math.PI;   /* Linie Stange zu Knöchel gegen die Senkrechte */
  expect(ang(f1), 'Stange zu Knöchel').toBeGreaterThanOrEqual(10); expect(ang(f1)).toBeLessThan(15);   /* gemessen 13,0 */
  expect(f1.A.x, 'Beine vor dem Körper').toBeGreaterThan(f1.S.x + 30); expect(f1.s).toBeLessThan(0); expect(f1.th).toBeLessThan(0);
  const rise = (p0.S.y - f1.S.y) / (p0.S.y - p1.S.y); expect(rise, 'Höhe auf dem Weg').toBeGreaterThan(.4); expect(rise).toBeLessThan(.6);   /* gemessen 0,50 */
  expect(f2.J.elbow, 'Ellbogenbeugung am tiefsten Punkt').toBeGreaterThanOrEqual(25); expect(f2.J.elbow).toBeCloseTo(30, 6);
  expect(Math.abs(f2.S.y - p0.S.y), 'tiefster Punkt: Schulter nahe dem Start').toBeLessThan(3);   /* gemessen 2,1 */
  expect(p0.J.elbow).toBeLessThanOrEqual(10);
  expect(f3.n, 'Kopf nach hinten (negativ)').toBeLessThanOrEqual(-20); expect(f3.n).toBeCloseTo(-25, 9);
  expect(headBottom(f3), 'Kinn (tiefster Punkt des Kopfes) über der Stangenachse').toBeLessThan(B.y - 3);   /* gemessen 5,04 darüber */
  expect(Math.abs(f3.th) + Math.abs(f3.s) + Math.abs(f3.k)).toBe(0);
  /* jedes weicht im benannten Gelenk deutlich ab (X.check meldet es sonst) */
  expect(mutated((x) => { x.fehler[0].pose = plain(X.params(name, .5)); }).join()).toContain('weicht im Gelenk');
  expect(mutated((x) => { x.fehler[1].pose = plain(X.params(name, 0)); }).join()).toContain('weicht im Gelenk');
  expect(mutated((x) => { x.fehler[2].pose = plain(X.params(name, 1)); }).join()).toContain('weicht im Gelenk');
  expect(mutated((x) => { x.fehler[0].pose.s = -3; x.fehler[0].pose.th = -3; }).join()).toContain('weicht im Gelenk');
});

test('Texte: keine Griffbreite als Maß ohne Quelle, kein Untergriff, kein Kreuzen im Blatt außer unter den Abweichungen, Atmung nur beim Hochziehen, keine Gewichte, Sekunden, Wirkung', () => {
  const all = Object.keys(de).filter((k) => k.startsWith(P));
  for (const k of all.filter((k) => !/abweichung$/.test(k))) {
    expect(de[k], k).not.toMatch(/\bkg\b|Kilo|Sekunden|\bSek\b|Wiederholungen|Hersteller|Untergriff|Chin-?up|Gewichtsgürtel|Sprung|spring/i);
    expect(de[k], k).not.toMatch(/Latissimus|trainiert|stärkt|betont|Wirkung|Muskelaufbau/i);
    expect(en[k], k).not.toMatch(/\bkg\b|seconds|\breps\b|underhand|chin-?up|weight belt|jump|emphasi[sz]|strengthens/i);
  }
  /* Beine kreuzen (X4c-E9): im Blatt weder Anweisung noch Fehler; nur unter „Abweichungen“ */
  for (const k of all.filter((k) => !/abweichung$/.test(k))) { expect(de[k], k).not.toMatch(/Knöchel kreuz|Bein.* kreuz|über das andere|kreuz(e|t|en) /i); expect(en[k], k).not.toMatch(/cross(ing)? (the |your )?(ankles?|legs?)|over the other/i); }
  expect(de[P + 'abweichung']).toContain('Die Anleitung zeigt die Beine nebeneinander und nennt das Kreuzen nicht.');
  expect(en[P + 'abweichung']).toContain('This guide shows the legs side by side and does not mention crossing.');
  /* Atmung (X4c-E10): nur ablauf.3.a (und die Abweichung, die sie nennt); nichts beim Ablassen */
  const atem = all.filter((k) => /atme|ausatm|einatm|atmung/i.test(de[k]) || /breath|exhale|inhale/i.test(en[k]));
  expect(atem.sort()).toEqual([P + 'abweichung', P + 'ablauf.3.a'].sort());
  expect(de[P + 'ablauf.3.a']).toBe('Atme beim Hochziehen langsam aus.'); expect(en[P + 'ablauf.3.a']).toBe('Exhale slowly as you pull up.');
  expect(de[P + 'abweichung']).toContain('Für das Ablassen nennt keine der drei Quellen eine Atmung.');
  expect(d.ablauf.map((a) => !!a.a)).toEqual([false, false, true, false]);
  /* Höhe oben (X4c-E8): Kinn auf Höhe der Stange; der Widerspruch steht unter den Abweichungen */
  expect(de[P + 'ablauf.3.s']).toBe('Zieh dich langsam nach oben. Beuge dabei die Ellbogen und zieh sie gerade nach unten, an die Seiten deines Körpers. Halte die Schultern unten. Halte den Körper senkrecht und schwing nicht. Zieh, bis dein Kinn auf Höhe der Stange ist.');
  expect(en[P + 'ablauf.3.s']).toBe('Pull your body up slowly. Bend your elbows and pull them straight down, to the sides of your body. Keep your shoulders down. Keep your body vertical and do not swing. Pull until your chin is level with the bar.');
  expect(de[P + 'tiefe.s']).toBe('Oben: Zieh, bis dein Kinn auf Höhe der Stange ist. Überstreck den Nacken nicht, um das Kinn höher zu bringen. Unten: Lass dich ab, bis die Arme ganz gestreckt sind.');
  expect(en[P + 'tiefe.s']).toBe('Top: pull until your chin is level with the bar. Do not overextend your neck to get your chin higher. Bottom: lower yourself until your arms are fully extended.');
  expect(de[P + 'abweichung']).toContain('Die Anleitung nimmt ACE, die Grenze, die am frühesten endet.'); expect(en[P + 'abweichung']).toContain('This guide follows ACE, the limit that ends earliest.');
  /* Nachtrag X4c-E18 (zeichengenau): Warnungen mit Nennung der Quelle, Schulter, Kinn „höher“, bildnote */
  for (const [k, a, b] of [
    ['punkt.2.s', 'Zieh die Schulterblätter nach hinten und unten und versuch, sie die ganze Übung so zu halten. Zieh die Schultern beim Hochziehen nicht hoch. ACE sagt: Die Übung soll ausgeführt werden, ohne die Schulter zu beeinträchtigen.', 'Pull your shoulder blades back and down and try to hold them there throughout the exercise. Do not raise your shoulders as you pull up. ACE says: this exercise should be performed without compromise to the shoulder.'],
    ['punkt.5.s', 'Halte den Kopf in Linie mit dem Rumpf. Schieb ihn nicht nach vorn. Überstreck den Nacken nicht, um das Kinn höher zu bringen.', 'Keep your head in line with your trunk. Do not push it forward. Do not overextend your neck to get your chin higher.'],
    ['ablauf.4.s', 'Halt kurz an. Lass dich dann langsam und kontrolliert ab, bis die Arme ganz gestreckt sind. Halte dabei die Schultern hinten und unten, die Handgelenke gerade und den Rumpf senkrecht. NFPT warnt: Je schneller du die Bewegung machst, desto weniger Kontrolle hast du, und das erhöht das Verletzungsrisiko.', 'Pause briefly. Then lower yourself slowly and with control until your arms are fully extended. Keep your shoulders back and down, your wrists straight and your trunk vertical. NFPT warns: the faster you perform this movement, the less control you will have, which in turn will increase your risk of injury.'],
    ['fehler.2.why', 'Am tiefsten Punkt bleiben die Ellbogen gebeugt. NASM sagt: Vermeide es, die Ellbogen beim Ablassen nicht ganz zu strecken. ACE und NFPT nennen unten ganz gestreckte Arme. NFPT warnt: Sonst kann es zu einer Verletzung der Ellbogen kommen.', 'At the bottom the elbows stay bent. NASM says to avoid not fully extending the elbows on the descent. ACE and NFPT call for fully extended arms at the bottom. NFPT warns: failure to do so can result in injury to your elbows.'],
    ['fehler.3.why', 'Der Kopf kippt nach hinten, um das Kinn höher zu bringen. NFPT sagt: Überstreck die Halswirbelsäule nicht bei dem Versuch, das Kinn über die Stange zu bringen.', 'The head tilts back to get the chin higher. NFPT says: do not overextend your cervical spine in an attempt to get your chin over the bar.']]) { expect(de[P + k], 'de ' + k).toBe(a); expect(en[P + k], 'en ' + k).toBe(b); }
  expect(d.belege['ablauf.3']).toEqual([0, 2]);
  expect(de[P + 'bildnote']).toContain('Die Ellbogen bleiben in einer Linie mit den Körperseiten; von der Seite wirkt der Oberarm deshalb kürzer.'); expect(de[P + 'bildnote']).not.toContain('zeigen zur Seite');
  expect(en[P + 'bildnote']).toContain('The elbows stay in line with the sides of your body; from the side the upper arm therefore looks shorter.');
  for (const k of ['punkt.2.s', 'ablauf.4.s', 'fehler.2.why']) expect(de[P + k], k).toMatch(/ACE sagt|NFPT warnt/);   /* Warnungen nennen ihre Quelle */
  for (const k of all.filter((k) => /\.(s|why|fix|h)$/.test(k) && k !== P + 'fehler.3.why')) expect(de[k] + en[k], k).not.toMatch(/Kinn über die Stange|chin over the bar/);   /* „über die Stange“ nur im gekennzeichneten NFPT-Zitat (fehler.3.why) */
  expect(de[P + 'tiefe.s'] + de[P + 'punkt.5.s']).not.toMatch(/über die Stange|zuerst/); expect(de[P + 'punkt.2.s']).not.toMatch(/zuerst/i); expect(en[P + 'punkt.2.s']).not.toMatch(/First/);
  /* Abbruchkriterien (X4c-E13): vier Zeilen; Zeile 3 nennt den nachlassenden Griff */
  expect(d.abbruch).toEqual({ n: 4, note: false });
  expect(de[P + 'abbruch.3']).toBe('Technikverlust: Du schwingst, ziehst die Schultern hoch, machst ein Hohlkreuz, überstreckst den Nacken, kommst unten nicht mehr in die volle Streckung, oder dein Griff lässt nach');
  expect(en[P + 'abbruch.3']).toBe('Loss of technique: you swing, raise your shoulders, arch your lower back, overextend your neck, no longer reach full extension at the bottom, or your grip starts to give');
  for (const i of [1, 2, 4]) expect(de[P + 'abbruch.' + i]).not.toMatch(/Griff/);
  /* Griff und Breite (X4c-E2): nur die zwei Maße der Quellen, keine Wirkung der Breite */
  expect(de[P + 'punkt.1.s']).toContain('Griffbreite: NFPT nennt etwa schulterbreit, NASM das 1- bis 1,5-Fache der Schulterbreite.');
  expect(en[P + 'punkt.1.s']).toContain('Grip width: NFPT says about shoulder-width, NASM 1 to 1.5 times shoulder width.');
  expect(de[P + 'sub']).toContain('die Handflächen zeigen von dir weg'); expect(de[P + 'sub']).toContain('Die Griffbreite siehst du von der Seite nicht.');
  expect(de[P + 'abweichung']).toContain('Nicht als Fehlbild gebaut: hochgezogene Schultern und Hohlkreuz'); expect(de[P + 'abweichung']).toContain('beide Warnungen stehen unter „Darauf achten“');
  expect(en[P + 'abweichung']).toContain('both warnings are under "What to watch"');   /* englischer Name des Abschnitts aus exvis2.ui.achten */
  expect(en['exvis2.ui.achten']).toBe('What to watch'); expect(de['exvis2.ui.achten']).toBe('Darauf achten');
  /* hochgezogene Schultern und Hohlkreuz stehen in „Darauf achten“ (Punkt 2, Punkt 3) und im Abbruch, nicht als Fehlbild (NPX-1) */
  expect(de[P + 'punkt.2.s']).toContain('Zieh die Schultern beim Hochziehen nicht hoch.'); expect(de[P + 'punkt.3.s']).toContain('mach kein Hohlkreuz');
  for (let i = 1; i <= 3; i++) expect(de[P + 'fehler.' + i + '.h']).not.toMatch(/Schulter|Hohlkreuz/);
  expect(de[P + 'bildnote']).toContain('NFPT lässt auch gebeugte Knie mit geschlossenen Knöcheln zu, solange die Füße den Boden nicht berühren.');
  /* Vorsatz-Schlüssel und Namen */
  expect(de[P + 'fehler.1.h']).toBe('Körper schwingt'); expect(de[P + 'fehler.2.h']).toBe('Unten nicht ganz gestreckt'); expect(de[P + 'fehler.3.h']).toBe('Nacken überstreckt');
  expect(en[P + 'fehler.1.h']).toBe('Body swinging'); expect(en[P + 'fehler.2.h']).toBe('Arms not fully extended at the bottom'); expect(en[P + 'fehler.3.h']).toBe('Neck overextended');
  expect(de[P + 'ph.auf.n']).toBe('Hochziehen'); expect(de[P + 'ph.ab.n']).toBe('Ablassen');
});

test('Mutationen: fehlender Beleg, ungültiger Beleg, fehlender Text (en), Beleg ohne Fachorganisation', () => {
  expect(mutated((x) => { delete x.belege['punkt.3']; }).join()).toContain('Beleg fehlt: punkt.3');
  expect(mutated((x) => { x.belege['tiefe'] = [9]; }).join()).toContain('Beleg ungültig');
  expect(mutated((x) => { x.quellen.forEach((q) => { q.org = false; }); }).join()).toContain('Beleg ohne Fachorganisation');
  const k = P + 'fehler.3.why', saved = en[k]; delete en[k];
  try { expect(X.check(name, TEXTE).join()).toContain('Text fehlt (en): ' + k); } finally { en[k] = saved; }
});
test('Bestehende Datensätze unverändert: Prüfung aller freigegebenen Übungen ohne Meldung; „Klimmzug“ ist freigegeben', () => {
  for (const n of Object.keys(X.data).filter((m) => X.data[m].abgenommen)) expect(X.check(n), n).toEqual([]);
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === false)).toEqual([]);
});

/* Markierungen (X4c-E15, RV-1): Spitzen paarweise mindestens 12 Einheiten auseinander in allen 41 Phasen; Kreis 1 steht fest; keine Linie quert Rumpf, Arm, Kopf oder Hals außer am Ende ihres Wegs */
const MK = (p, i, ort) => X.draw.markPts(p, ort || d.punkte[i].ort);
function minTipGap(ortFn) {
  let m = 1e9;
  for (const u of us) { const p = X.pose(name, u), t = d.punkte.map((q, i) => MK(p, i, ortFn ? ortFn(q, i) : q.ort).from); for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) m = Math.min(m, dist(t[i], t[j])); }
  return m;
}
test('RV-1: Spitzen der fünf Markierungen paarweise mindestens 12 Einheiten auseinander (41 Phasen), Kreise mindestens 18; mit einem Ort nahe der Schulter wäre der Test rot', () => {
  expect(minTipGap(), 'kleinster Abstand der Spitzen').toBeGreaterThanOrEqual(12); expect(minTipGap()).toBeGreaterThan(15);   /* gemessen 15,03 (Markierungen 3 und 4 am Ende) */
  let mc = 1e9; for (const u of us) { const p = X.pose(name, u), t = d.punkte.map((q, i) => MK(p, i).to); for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) mc = Math.min(mc, dist(t[i], t[j])); }
  expect(mc, 'kleinster Abstand der Kreise').toBeGreaterThanOrEqual(18); expect(mc).toBeGreaterThan(25);   /* gemessen 25,2 */
  expect(minTipGap((q, i) => i === 2 ? { j: 'S', von: [0, 0], nach: [36, 14], ziel: 'S' } : q.ort), 'Markierung 3 an der Schulter').toBeLessThan(12);
});
function segd(q, a, b) { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); }
function caps(p) {
  const c = []; for (let i = 0; i < p.sp.length - 1; i++) c.push(['Rumpf', p.sp[i], p.sp[i + 1], 12.1]);
  c.push(['Hüfte', p.H, p.H, 11.5], ['Oberschenkel', p.H, p.K, 9.1], ['Schienbein', p.K, p.A, 6.9], ['Oberarm', p.S, p.E, 6.35], ['Unterarm', p.E, p.W, 5.6], ['Schulter', p.S, p.S, 6.2], ['Hand', p.W, p.G, 4.3], ['Kopf', p.HD, p.HD, 10], ['Hals', p.HD, p.S, 4.5]);
  return c;
}
const crossed = (p, i, ex) => { const m = MK(p, i), L = dist(m.from, m.to), hit = new Set();
  for (let t = 0; t <= L; t += .5) { const q = { x: m.to.x + (m.from.x - m.to.x) * t / L, y: m.to.y + (m.from.y - m.to.y) * t / L }, rest = L - t;
    for (const [nm, a, b, w] of caps(p)) if (segd(q, a, b) < w - 1.6 - .3 && (rest > ex || /^(Kopf|Hals)$/.test(nm))) hit.add(nm); }
  return [...hit]; };
test('Linien: Linien 1 bis 4 queren in keiner der 41 Phasen Rumpf, Arm, Kopf oder Hals (die letzten 8 Einheiten vor der Spitze ausgenommen); Linie 5 endet im Kopf; Spitze jeder Linie am Ziel; Kreis 1 steht fest im Bild', () => {
  for (const u of us) { const p = X.pose(name, u); for (let i = 0; i < 4; i++) expect(crossed(p, i, 8), 'Linie ' + (i + 1) + ' u=' + u).toEqual([]); expect(crossed(p, 4, 8).filter((n) => n !== 'Kopf' && n !== 'Hals'), 'Linie 5 u=' + u).toEqual([]); }
  for (const u of [0, .5, 1]) { const p = X.pose(name, u); d.punkte.forEach((q, i) => { const m = MK(p, i), z = X.draw.jointPt(p, q.ort.ziel); expect(dist(m.from, z), 'Spitze ' + (i + 1) + ' u=' + u).toBeLessThan(12); }); }
  const c0 = MK(X.pose(name, 0), 0), c1 = MK(X.pose(name, 1), 0);
  expect(c0.to).toEqual(c1.to); expect(dist(c0.from, c1.from)).toBeLessThan(1e-9);   /* die Hand wandert nicht: Kreis und Spitze fest */
  expect(dist(c0.from, X.pose(name, 0).G)).toBeLessThan(5);
  /* Mutation: Kreis 2 (Schulter) nach rechts über den Arm: die Linie quert den Rumpf */
  const falsch = Object.assign({}, plain(d.punkte[1].ort), { nach: [30, 8] });
  const m = X.draw.markPts(X.pose(name, 0), falsch), p0 = X.pose(name, 0); let hit = false;
  const L = dist(m.from, m.to); for (let t = 0; t <= L; t += .5) { const q = { x: m.to.x + (m.from.x - m.to.x) * t / L, y: m.to.y + (m.from.y - m.to.y) * t / L }; for (const [nm, a, b, w] of caps(p0)) if (segd(q, a, b) < w - 1.9 && L - t > 8) hit = true; }
  expect(hit).toBe(true);
});
test('Alle Kreise (Radius 8,6) und alle Spitzen liegen in allen 41 Phasen im Bildausschnitt', () => {
  const vb = d.vb;
  for (const u of us) { const p = X.pose(name, u); d.punkte.forEach((q, i) => { const m = MK(p, i);
    expect(m.to.x - 8.6, 'Kreis ' + (i + 1)).toBeGreaterThanOrEqual(vb[0]); expect(m.to.x + 8.6).toBeLessThanOrEqual(vb[0] + vb[2]);
    expect(m.to.y - 8.6).toBeGreaterThanOrEqual(vb[1]); expect(m.to.y + 8.6).toBeLessThanOrEqual(vb[1] + vb[3]);
    expect(m.from.x).toBeGreaterThanOrEqual(vb[0]); expect(m.from.x).toBeLessThanOrEqual(vb[0] + vb[2]); expect(m.from.y).toBeGreaterThanOrEqual(vb[1]); expect(m.from.y).toBeLessThanOrEqual(vb[1] + vb[3]); }); }
});

test('Markierung 3 (X4c-E18): Spitze an der Vorderseite des Bauchs (Höhe sp2), Kreis vorn und unter dem Ellbogenkreis; in allen 41 Phasen frei von Arm, Stange, Kopf und Kreis 4', () => {
  const B = BAR();
  expect(d.punkte[2].ort.j).toBe('sp2');
  for (const u of us) {
    const p = X.pose(name, u), m = MK(p, 2), c4 = MK(p, 3).to;
    expect(m.from.x - p.sp[2].x, 'Spitze vor der Wirbelsäule u=' + u).toBeCloseTo(8, 6);   /* Vorderseite des Rumpfs (Rumpfhälfte 10,5, Spitze 8 davor) */
    expect(m.to.x - p.sp[2].x, 'Kreis vorn u=' + u).toBeGreaterThan(30);
    for (const [nm, a, b, w] of caps(p)) expect(segd(m.to, a, b) - w, 'Kreis 3 auf ' + nm + ' u=' + u).toBeGreaterThan(8.6);
    expect(dist(m.to, { x: B.x, y: B.y }) - B.r, 'Kreis 3 an der Stange u=' + u).toBeGreaterThan(8.6);
    expect(dist(m.to, c4), 'Kreis 3 zu Kreis 4 u=' + u).toBeGreaterThanOrEqual(18);
    expect(m.to.y, 'Kreis 3 unter dem Ellbogenkreis').toBeGreaterThan(c4.y);
  }
});
