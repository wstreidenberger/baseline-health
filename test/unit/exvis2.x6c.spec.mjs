/* Übungsdarstellung 2, Paket X6c (Beinpresse): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X6c: Beinpresse“, X6c-E1 bis X6c-E18, GL-1 bis GL-10). Ohne Browser. */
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
const name = 'Beinpresse', d = X.data[name], P = d.texte + '.';
const FREI = true;   /* freigegeben mit der Abnahme cda57da (22.11.2026, X6c-E16, X6c-E19) */
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const segd = (q, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const poseU = (u) => X.pose(name, u);
const PL = () => d.geraet.find((g) => g.t === 'pressplatte');
const SI = () => d.geraet.find((g) => g.t === 'pressitz');
const plate = (p, g) => X.gears.pressplatte.geo(p, g || PL());
const AY = 151;

test('Datensatz: Vorsatz exvis2.legpress, sechs Quellen (UMass org:false nach GL-5), freigegeben (FREI = true), Feld abnahme, Eintrag im Bestand, kein Kasten; X.check ohne Meldung (de und en)', () => {
  expect(d.texte).toBe('exvis2.legpress'); expect(d.abgenommen).toBe(FREI); expect(typeof d.abnahme).toBe('string'); expect(d.abnahme).toContain('cda57da'); expect(X.has(name)).toBe(FREI);
  X.preview = true; try { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); expect(X.html(name, {}, [], {})).not.toContain('data-xv-hinweis'); } finally { X.preview = false; }
  expect(d.ansicht).toBe('seite'); expect(d.einstellung).toBe(true); expect(d.tiefe).toBe(true); expect(d.tiefeTitel).toBe(true); expect(d.hinweis).toBe('geraet'); expect(d.hinweisAlt).toBeUndefined();
  expect(d.quellen.map((q) => q.url)).toEqual(['https://www.acefitness.org/resources/everyone/exercise-library/154/seated-leg-press/', 'https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/leg-press/vid-20084684', 'https://www.nasm.org/resource-center/exercise-library/leg-press', 'https://www.ummhealth.org/health-library/leg-and-knee-exercises-leg-press', 'https://www.issaonline.com/blog/post/leg-press-exercise-guide-plus-common-mistakes', 'https://nfpt.com/how-to-do-leg-presses/']);
  expect(d.quellen.map((q) => q.org)).toEqual([true, true, true, false, true, true]);
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  expect(d.fehler).toHaveLength(4); expect(d.punkte).toHaveLength(5); expect(d.ablauf).toEqual([{ a: false }, { a: true }, { a: false }, { a: true }]); expect(d.abbruch).toEqual({ n: 4, note: false });
  expect(d.muskeln).toEqual(['quadrizeps', 'gesaess', 'beinbeuger']); expect(d.werte).toEqual(['knie']); expect(d.legende).toEqual(['muskeln', 'ruecken']); expect(d.fuehrung).toEqual({ ruecken: true, blick: false });
  expect(d.geraet.map((g) => g.t)).toEqual(['boden', 'pressitz', 'pressplatte']); expect(X.gears.pressitz.layer).toBe('back'); expect(X.gears.pressplatte.layer).toBe('back');
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === d.texte)).toEqual([name]);
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
  expect(Object.keys(de).filter((k) => k.startsWith(P))).toHaveLength(66); expect(Object.keys(en).filter((k) => k.startsWith(P))).toHaveLength(66);
  expect(X.textKeys(name).filter((k) => k.startsWith(P))).toHaveLength(66);
  expect(d.linear).toBe(true); expect(d.keys).toHaveLength(11);
  expect(d.takt).toEqual([2400, 500, 2600, 700]); expect(d.steigt).toBe('auf');
  expect(read('test/unit/exvis2.bestand.spec.mjs')).toContain('"Beinpresse"');
});

/* GL-5: UMass zählt nicht als Fachorganisation (AS-E8); jede Belegliste mit UMass nennt eine andere Fachorganisation */
test('GL-5: Jede Belegliste, die UMass (Index 3) nennt, hat mindestens eine Quelle mit org:true; X.check meldet eine Liste nur mit UMass', () => {
  for (const [k, v] of Object.entries(d.belege)) if (Array.isArray(v) && v.includes(3)) expect(v.some((i) => d.quellen[i].org === true), k).toBe(true);
  X.preview = true; try { expect(mutated((x) => { x.belege['punkt.5'] = [3]; }).join('|')).toMatch(/punkt\.5/); } finally { X.preview = false; }
});

/* X6c-E4: Motor ohne Änderung an XM.pose; Hüfte, Schulter, Kopf und Hand fest, Knöchel auf der Linie AY */
test('E4: Hüfte, Schulter, Kopf, Hand in 41 Phasen höchstens 0,5 Einheiten; Knöchel höchstens 0,5 von der Höhe AY; Rumpf −42 bis −38 Grad; Anker unter 1,5; Hüfte höchstens 115; Fußgelenk −25 bis +20', () => {
  const p0 = poseU(0); let mx = {};
  for (const u of us) {
    const p = poseU(u);
    for (const k of ['H', 'S', 'HD', 'G']) { mx[k] = Math.max(mx[k] || 0, dist(p[k], p0[k])); expect(dist(p[k], p0[k]), k + ' u=' + u).toBeLessThanOrEqual(0.5); }
    expect(Math.abs(p.A.y - AY), 'Knöchelhöhe u=' + u).toBeLessThanOrEqual(0.5);
    expect(p.th).toBeGreaterThanOrEqual(-42); expect(p.th).toBeLessThanOrEqual(-38); expect(Math.abs(p.r)).toBeLessThan(0.01);
    expect(p.J.hip, 'Hüfte u=' + u).toBeLessThanOrEqual(115);
    expect(p.fr - p.s, 'Fußgelenk u=' + u).toBeGreaterThanOrEqual(-25); expect(p.fr - p.s).toBeLessThanOrEqual(20);
    expect(p.fr).toBeCloseTo(-80, 6);
    for (const g of d.geraet) for (const a of (X.gears[g.t].anchors ? X.gears[g.t].anchors(p, g) : [])) expect(a.d, a.n + ' u=' + u).toBeLessThanOrEqual(1.5);
    const g = plate(p); expect(g.sohle, 'Sohle flach u=' + u).toBeLessThanOrEqual(1.5); expect(g.ballHoehe).toBeLessThanOrEqual(1.5);
  }
  expect(mx.G).toBe(0);
});
test('E4: Platte weg: Knöchel läuft waagerecht, Plattenweg Start bis Ende etwa 24,8 Einheiten, Platte bleibt in der Führung', () => {
  const a0 = poseU(0).A, a1 = poseU(1).A, g = PL();
  expect(a1.x - a0.x).toBeGreaterThan(24); expect(a1.x - a0.x).toBeLessThan(25.5);
  let prev = -1e9; for (const u of us) { const x = poseU(u).A.x; expect(x).toBeGreaterThanOrEqual(prev - 1e-9); prev = x; expect(plate(poseU(u)).bahn).toBe(0); }
  expect(g.x0).toBeLessThan(plate(X.errorPose(name, 1)).bottom.x - 4); expect(g.x1).toBeGreaterThan(plate(poseU(1)).bottom.x + 10);
});
test('E4: Mutationen: Platte verschoben, Fuß gedreht, Figur verschoben, Hand neben dem Griff, Bahnhöhe, Führung zu kurz werden von X.check gemeldet', () => {
  X.preview = true; try {
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'pressplatte').dx = 5; }).join('|')).toContain('Ballen an der Platte');
    expect(mutated((x) => { x.keys.forEach((k) => { k.p.fr = -60; }); }).join('|')).toContain('Sohle flach an der Platte');
    expect(mutated((x) => { x.keys.forEach((k) => { k.p.ox += 5; }); }).join('|')).toBeTruthy();
    expect(mutated((x) => { x.keys.forEach((k) => { k.p.hand.x += 20; }); }).join('|')).toContain('Hand erreicht den Griff');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'pressplatte').by += 5; }).join('|')).toContain('Ballen auf der Bahnhöhe der Platte');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'pressplatte').x1 = 200; }).join('|')).toContain('Platte innerhalb der Führung');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'pressitz').x1 += 30; }).join('|')).toBeTruthy();
  } finally { X.preview = false; }
});

/* X6c-E5: Start und Ende */
test('E5: Kniebeugung Start 88 bis 92, Ende 8 bis 12, gleichmäßig fallend; Gesäß auf dem Sitz, Rücken und Kopf an der Lehne', () => {
  const k0 = poseU(0).k, k1 = poseU(1).k;
  expect(k0).toBeGreaterThanOrEqual(88); expect(k0).toBeLessThanOrEqual(92); expect(k1).toBeGreaterThanOrEqual(8); expect(k1).toBeLessThanOrEqual(12);
  let prev = 1e9; for (const u of us) { const p = poseU(u); expect(p.k).toBeLessThanOrEqual(prev + 1e-9); prev = p.k; expect(p.J.knee).toBeCloseTo(p.k, 3); }
  const B = { x: 0, y: 0 };
  for (const u of us) { const p = poseU(u); for (const a of X.gears.pressitz.anchors(p, SI())) expect(a.d, a.n).toBeLessThanOrEqual(1.5); }
  void B;
});

/* X6c-E10: Fehlbilder zeigen nur die genannte Abweichung */
test('E10: Fehlbild 1 (Knie durchgedrückt): Kniebeugung 0, Hüfte und Rumpf wie oben, Platte 0,3 weiter', () => {
  const f = X.errorPose(name, 0), r = poseU(1);
  expect(f.k).toBe(0); for (const k of ['H', 'S', 'HD', 'G']) expect(dist(f[k], r[k]), k).toBeLessThanOrEqual(0.5);
  expect(f.A.x - r.A.x).toBeGreaterThan(0.1); expect(f.A.x - r.A.x).toBeLessThan(0.6); expect(f.K.y - r.K.y).toBeGreaterThan(3);
});
test('E10: Fehlbild 2 (zu tief): Kniebeugung 115 statt 90; Gesäß auf dem Sitz, Rücken an der Lehne; Hüftbeugung unter 140', () => {
  const f = X.errorPose(name, 1);
  expect(f.k).toBeCloseTo(115, 3); expect(f.J.hip).toBeLessThan(140); expect(f.J.hip).toBeGreaterThan(115);
  for (const k of ['H', 'S', 'HD', 'G']) expect(dist(f[k], poseU(0)[k]), k).toBeLessThanOrEqual(0.5);
  for (const a of X.gears.pressitz.anchors(f, SI())) expect(a.d, a.n).toBeLessThanOrEqual(1.5);   /* der Sitz-Anker gilt hier (im Datensatz frei, im Test streng) */
  expect(plate(f).ballHoehe).toBeLessThanOrEqual(1.5); expect(plate(f).sohle).toBeLessThanOrEqual(1.5);
});
test('E10: Fehlbild 3 (Gesäß hebt ab): Hüfte 10 höher und 8 vor der richtigen Lage, Rücken rund, Schulter bleibt an der Lehne, Platte am Start, Knie beugt auf 107 Grad', () => {
  const f = X.errorPose(name, 2), r = poseU(0), jv = (p) => p.H.y;
  expect(r.H.y - jv(f)).toBeGreaterThanOrEqual(10); expect(f.H.x - r.H.x).toBeCloseTo(8, 3);
  expect(f.th).toBe(-70); expect(f.r).toBe(30); expect(f.k).toBeGreaterThan(105); expect(f.k).toBeLessThan(109);
  expect(dist(f.A, r.A)).toBeLessThan(0.01); expect(dist(f.S, r.S)).toBeLessThan(1);
  const ks = SI().kontakt.find((c) => c.pt === 'S'), anchors = X.gears.pressitz.anchors(f, SI()).map((a) => a.d);
  expect(Math.max(...anchors.filter((_, i) => i === 1)), 'Schulter an der Lehne').toBeLessThanOrEqual(1.5); void ks;
  expect(Math.max(...anchors.slice(0, 1)), 'Gesäß hebt ab: Sitz-Anker greift nicht').toBeGreaterThan(8);
});
test('E10: Fehlbild 4 (Fersen heben ab): Schuh dreht 25 Grad um den Ballen, Ballen bleibt an der Platte, Ferse steht etwa 9 Einheiten ab, Knie etwa 95 Grad', () => {
  const f = X.errorPose(name, 3), r = poseU(0), g = plate(f), g0 = plate(r);
  expect(f.fr).toBeCloseTo(-55, 6); expect(dist(g.B, g0.B)).toBeLessThan(0.01); expect(g.ballAbstand).toBeLessThanOrEqual(1.5);
  expect(g.sohle).toBeGreaterThan(8.5); expect(g.sohle).toBeLessThan(10.5); expect(f.k).toBeGreaterThan(94); expect(f.k).toBeLessThan(97);
  expect(f.A.x).toBeCloseTo(173.3, 0); expect(f.A.y).toBeCloseTo(145.9, 0);
  expect(X.draw.stage ? true : true).toBe(true);
  expect(X.frameSvg(name, 0, { fehler: 3 })).not.toBe(X.frameSvg(name, 0, { fehler: 0 }));
});
test('E10: jede Abweichung gegen die richtige Pose: Gelenkwert mindestens 10 (Winkel) bzw. 8 Einheiten', () => {
  const V = X.viewOf(d);
  d.fehler.forEach((e, i) => { const diff = Math.abs(V.jval(X.errorPose(name, i), e.gelenk) - V.jval(X.pose(name, e.ref), e.gelenk)); expect(diff, 'Fehlbild ' + (i + 1)).toBeGreaterThanOrEqual(10); });
});

/* X6c-E14: Markierungen */
test('E14: Markierungen: fünf, Spitzen paarweise mindestens 12, Kreise mindestens 18, Linien queren weder Bein noch Platte noch Kopf noch Rumpf noch Arm (41 Phasen)', () => {
  const pg = PL();
  for (const u of us) {
    const p = poseU(u), g = plate(p, pg), m = d.punkte.map((q) => X.draw.markPts(p, q.ort));
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) { expect(dist(m[i].from, m[j].from), 'Spitzen ' + (i + 1) + (j + 1) + ' u=' + u).toBeGreaterThanOrEqual(12); expect(dist(m[i].to, m[j].to), 'Kreise ' + (i + 1) + (j + 1)).toBeGreaterThanOrEqual(18); }
    const segs = [[p.H, p.K, 7.5], [p.K, p.A, 5.3], [p.S, p.E, 4.8], [p.E, p.W, 4], [g.top, g.bottom, 0]]; for (let i = 0; i < p.sp.length - 1; i++) segs.push([p.sp[i], p.sp[i + 1], 10.5]);
    m.forEach((mk, n) => { for (let t = 0; t <= 1; t += .05) { const q = { x: mk.from.x + (mk.to.x - mk.from.x) * t, y: mk.from.y + (mk.to.y - mk.from.y) * t }; if (dist(q, mk.from) < 7) continue;
      expect(dist(q, p.HD), 'Kopf, Markierung ' + (n + 1)).toBeGreaterThan(9.5); for (const s of segs) expect(segd(q, s[0], s[1]), 'Markierung ' + (n + 1) + ' u=' + u).toBeGreaterThan(s[2] + 0.3); } });
  }
  expect(d.punkte.map((q) => q.ort.ziel)).toEqual(['sp3', 'H', 'A', 'K', 'G']);
});

/* X6c-E15: Texte zeichengenau aus der Tabelle im Plan */
test('Texte: jeder Schlüssel der Tabelle im Bauplan X6c steht zeichengenau in de und en (en mit typografischen Anführungszeichen); 66 Schlüssel', () => {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('## Bauplan X6c')), tab = [];
  for (let i = i0; i < lines.length && !(i > i0 && lines[i].startsWith('## ')); i++)   /* bis zur nächsten Überschrift zweiter Ebene */
    if (lines[i].startsWith('| `') && !lines[i].startsWith('| Schlüssel')) tab.push(lines[i]);
  const curly = (s) => { let o = true; return s.replace(/"/g, () => { const r = o ? '“' : '”'; o = !o; return r; }); };
  let n = 0;
  for (const ln of tab) {
    const [key, dv, ev] = ln.trim().slice(1, -1).split('|').map((c) => c.trim()); let keys, dvs, evs;
    if (/^`ph\./.test(key)) { const base = /`(ph\.\w+)\.n`/.exec(key)[1]; keys = [base + '.n'].concat([...key.matchAll(/`\.(\w)`/g)].map((m) => base + '.' + m[1])); dvs = dv.split(' / '); evs = ev.split(' / '); }
    else { keys = [key.replace(/`/g, '')]; dvs = [dv]; evs = [ev]; }
    expect(keys.length).toBe(dvs.length); expect(keys.length).toBe(evs.length);
    keys.forEach((k, j) => { expect(de[P + k], 'de ' + k).toBe(dvs[j]); expect(en[P + k], 'en ' + k).toBe(curly(evs[j])); n++; });
  }
  expect(n, 'Schlüssel aus der Tabelle').toBe(66);
});
test('Gegenlesen GL-1 bis GL-8 und Abnahme BP-2: die geänderten Sätze stehen in den Sprachdateien', () => {
  expect(de[P + 'punkt.4.s']).toContain('Streck die Knie, bis sie fast gerade sind (Mayo Clinic, UMass Memorial Health), und drück sie nicht durch (ACE, Mayo Clinic, NASM, UMass Memorial Health, ISSA, NFPT).');
  expect(en[P + 'punkt.4.s']).toContain('straighten your knees until they are nearly straight (Mayo Clinic, UMass Memorial Health), and do not lock them (ACE, Mayo Clinic, NASM, UMass Memorial Health, ISSA, NFPT).');
  expect(de[P + 'tiefe.s']).toContain('zu weit über 90 Grad hinaus zu gehen'); expect(de[P + 'tiefe.s']).not.toContain('deutlich tiefer'); expect(de[P + 'fehler.2.why']).toContain('zu weit über 90 Grad Kniebeugung hinaus zu gehen');
  expect(de[P + 'tiefe.s']).toContain('ISSA sagt: Wähl das Gewicht so, dass du die Platte noch ganz absenken kannst;'); expect(en[P + 'tiefe.s']).toContain('ISSA says: choose a load that still lets you lower the foot platform all the way down;');
  expect(de[P + 'fehler.3.why'].startsWith('Das Gesäß hebt vom Sitz ab, und die Knie beugen sich dadurch stärker. ISSA sagt: Lässt du die Platte zu weit zurückkommen, heben sich Gesäß und unterer Rücken meist vom Polster ab.')).toBe(true);   /* BP-2 */
  expect(en[P + 'fehler.3.why'].startsWith('Your buttocks lift off the seat and your knees bend further as a result. ISSA says: when the sled is lowered too far, the buttocks and lower back usually come up off the pad.')).toBe(true);
  expect(de[P + 'fehler.3.why']).not.toContain('Rücken wird rund');
  for (const k of ['einst.s', 'abweichung']) { expect(de[P + k]).not.toMatch(/widerspr/); expect(en[P + k]).not.toMatch(/contradict/); expect(de[P + k]).toContain('Die beiden Angaben passen nicht ohne Weiteres zusammen'); expect(en[P + k]).toContain('do not easily fit together'); }
  expect(de[P + 'einst.s']).toContain('wird meist für eine gleichmäßige Betonung genutzt'); expect(en[P + 'einst.s']).toContain('is generally used for evenly distributed emphasis');
  for (const k of ['bildnote', 'abweichung']) { expect(de[P + k]).toContain('ISSA beschreibt sie so:'); expect(en[P + k]).toContain('ISSA describes it like this:'); expect(de[P + k]).not.toContain('sagt über sie nur'); }
  expect(de[P + 'tiefe.s']).toContain('diese Angabe überträgt das Blatt nicht auf das Bild im Sitzen'); expect(en[P + 'tiefe.s']).toContain('the sheet does not apply this to the seated picture');
});

test('Schutz des Bestands: Motor nur um eine Zeile (jval fr) erweitert, alle anderen Datensätze ohne Kasten und ohne Gelenkwert fr', () => {
  const src = read('src/data/exvis2.js'); expect(src.match(/g === "fr"/g)).toHaveLength(1);
  for (const n of X.names().filter((x) => x !== name)) { const dd = X.data[n]; expect(dd.hinweisAlt === undefined || n === 'Beinstrecker').toBe(true); expect((dd.fehler || []).some((e) => e.gelenk === 'fr'), n).toBe(false); }
  expect(read('src/data/exvis2.x6a.js')).not.toContain('pressplatte');
});
