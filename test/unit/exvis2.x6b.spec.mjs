/* Übungsdarstellung 2, Paket X6b (Beinbeuger liegend): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X6b: Beinbeuger liegend“, X6b-E1 bis X6b-E17). Ohne Browser. */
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
const name = 'Beinbeuger liegend', d = X.data[name], P = d.texte + '.';
const FREI = true;   /* freigegeben mit der Abnahme 596f45e (22.11.2026, X6b-E16, E18) */
const R = Math.PI / 180;
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const segd = (q, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const poseU = (u) => X.pose(name, u);
const HB = () => d.geraet.find((g) => g.t === 'beugehebel');
const leg = (p, g) => X.gears.beugehebel.geo(p, g || HB());
/* Umriss des Schuhs (Pfad aus exvis2.js, foot()), gedreht um das Fußgelenk; Strich 1 (halb 0,5) */
function shoe(p) {
  const q = (t, a, c, b) => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];
  const L = [[-8, 7], [-8.5, -1]]; for (let i = 1; i <= 10; i++) L.push(q(i / 10, [-8.5, -1], [-2, -6], [5, -2]));
  L.push([19, 3]); for (let i = 1; i <= 10; i++) L.push(q(i / 10, [19, 3], [22, 5], [21, 7])); L.push([-8, 7]);
  const a = p.fr * R, c = Math.cos(a), s = Math.sin(a);
  return L.map(([x, y]) => ({ x: p.A.x + x * c - y * s, y: p.A.y + x * s + y * c }));
}
function padGap(p, g) { const o = leg(p, g), pts = shoe(p); let m = 1e9; for (let i = 0; i < pts.length - 1; i++) m = Math.min(m, segd(o.C, pts[i], pts[i + 1])); return m - o.r - 0.5; }

test('Datensatz: Vorsatz exvis2.legcurl, fünf Quellen (alle org), freigegeben (FREI = true), Feld abnahme, Eintrag im Bestand, kein Kasten; X.check ohne Meldung (de und en)', () => {
  expect(d.texte).toBe('exvis2.legcurl'); expect(d.abgenommen).toBe(FREI); expect(typeof d.abnahme).toBe('string'); expect(d.abnahme).toContain('596f45e'); expect(X.has(name)).toBe(FREI);
  expect(read('test/unit/exvis2.bestand.spec.mjs')).toContain('"Beinbeuger liegend"');
  X.preview = true; try { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); expect(X.html(name, {}, [], {})).not.toContain('data-xv-hinweis'); } finally { X.preview = false; }
  expect(d.ansicht).toBe('seite'); expect(d.einstellung).toBe(true); expect(d.tiefe).toBe(true); expect(d.tiefeTitel).toBe(true); expect(d.hinweis).toBe('geraet'); expect(d.hinweisAlt).toBeUndefined();
  expect(BL.exvis.map[name].h).toBeUndefined();
  expect(d.quellen.map((q) => q.url)).toEqual(['https://www.acefitness.org/resources/everyone/exercise-library/153/lying-hamstrings-curl/', 'https://www.nasm.org/resource-center/exercise-library/lying-leg-curl', 'https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/lying-hamstring-curl/vid-20084689', 'https://www.issaonline.com/blogs/training-tips/5-leg-curl-variations-for-a-stronger-lower-body', 'https://nfpt.com/how-to-do-lying-leg-curls/']);
  expect(d.quellen.every((q) => q.org === true)).toBe(true);
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  expect(d.fehler).toHaveLength(4); expect(d.punkte).toHaveLength(5); expect(d.ablauf).toEqual([{ a: false }, { a: true }, { a: false }, { a: false }]); expect(d.abbruch).toEqual({ n: 4, note: false });
  expect(d.muskeln).toEqual(['beinbeuger']); expect(d.werte).toEqual(['knie']); expect(d.legende).toEqual(['muskeln', 'ruecken']);
  expect(d.geraet.map((g) => g.t)).toEqual(['boden', 'beugebank', 'beugehebel']); expect(X.gears.beugebank.layer).toBe('back'); expect(X.gears.beugehebel.layer).toBe('front');
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === d.texte)).toEqual([name]);
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
  expect(Object.keys(de).filter((k) => k.startsWith(P))).toHaveLength(64); expect(Object.keys(en).filter((k) => k.startsWith(P))).toHaveLength(64);
  expect(X.textKeys(name).filter((k) => k.startsWith(P))).toHaveLength(64);
  expect(d.linear).toBe(true); expect(d.keys).toHaveLength(11);
  expect(d.takt).toEqual([2400, 500, 2600, 700]); expect(d.steigt).toBe('auf'); expect(d.fuehrung).toEqual({ ruecken: true, blick: false });
});
test('Bestand: kein bestehender Datensatz trägt den neuen Vorsatz; exvis2.js und exvis2.x6a.js kennen das neue Blatt nicht', () => {
  for (const n of X.names().filter((x) => x !== name)) expect(X.data[n].texte).not.toBe(d.texte);
  expect(read('src/data/exvis2.js')).not.toContain('Beinbeuger'); expect(read('src/data/exvis2.x6a.js')).not.toContain('Beinbeuger');
});

/* X6b-E4: Becken, Oberschenkel, Rumpf und Hände fest, nur Unterschenkel und Fuß drehen um das Knie; ohne Motoränderung */
test('E4: Hüfte, Knie, Schulter, Kopf und Hand bewegen sich in 41 Phasen höchstens 0,5; Rumpf 88 bis 92 Grad; Hüfte −2 bis 2; Knie am Drehpunkt; Hüfte und Schulter auf der Liegefläche; Polster am Unterschenkel, 9 bis 11 über dem Knöchel, oberer Rand höchstens 14, Rand mindestens 2 vom Schuh', () => {
  const p0 = poseU(0), hb = HB(); const mx = {};
  for (const u of us) {
    const p = poseU(u);
    for (const k of ['H', 'K', 'S', 'HD', 'G']) { mx[k] = Math.max(mx[k] || 0, dist(p[k], p0[k])); expect(dist(p[k], p0[k]), k + ' u=' + u).toBeLessThanOrEqual(0.5); }
    expect(p.th, 'Rumpf').toBeGreaterThanOrEqual(88); expect(p.th).toBeLessThanOrEqual(92);
    expect(p.J.hip, 'Hüfte').toBeGreaterThanOrEqual(-2); expect(p.J.hip).toBeLessThanOrEqual(2);
    const g = leg(p, hb);
    expect(g.kniePivot, 'Knie am Drehpunkt u=' + u).toBeLessThanOrEqual(1.5);
    expect(Math.abs(g.randAbstand), 'Polster am Unterschenkel u=' + u).toBeLessThanOrEqual(1);
    expect(g.ueberKnoechel).toBeGreaterThanOrEqual(9); expect(g.ueberKnoechel).toBeLessThanOrEqual(11);
    expect(g.ueberKnoechel + g.r, 'oberer Rand höchstens 14 über dem Knöchel (unteres Drittel)').toBeLessThanOrEqual(14);
    expect(padGap(p), 'Polsterrand vom Schuh (einschließlich Strich) u=' + u).toBeGreaterThanOrEqual(2);
    expect(g.hebel, 'Hebellänge konstant').toBeGreaterThan(30); expect(g.hebel).toBeLessThan(40);
    for (const a of X.gears.beugebank.anchors(p, d.geraet.find((x) => x.t === 'beugebank'))) expect(a.d, a.n + ' u=' + u).toBeLessThanOrEqual(1.5);
  }
  expect(mx.G).toBe(0);
  const hs = leg(poseU(0)).hebel; for (const u of us) expect(Math.abs(leg(poseU(u)).hebel - hs)).toBeLessThan(0.2);
});
test('E4: Mutationen: Drehpunkt verschoben, Polster zu hoch oder zu tief, quer verschoben, Hand neben dem Griff, Hüfte neben der Liegefläche werden von X.check gemeldet', () => {
  X.preview = true; try {
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'beugehebel').dx = 4; }).join('|')).toContain('Knie am Drehpunkt');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'beugehebel').hoch = 13; }).join('|')).toContain('9 bis 11 Einheiten über dem Knöchel');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'beugehebel').hoch = 6; }).join('|')).toContain('9 bis 11 Einheiten über dem Knöchel');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'beugehebel').dn = 3; }).join('|')).toContain('Polster am Unterschenkel');
    expect(mutated((x) => { x.keys.forEach((k) => { k.p.hand.x += 40; }); }).join('|')).toContain('Hand erreicht den Griff');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'beugebank').h += 5; }).join('|')).toMatch(/Auflage/);
    expect(mutated((x) => { x.keys.forEach((k) => { k.p.ox += 5; }); }).join('|')).toMatch(/Knie am Drehpunkt/);
  } finally { X.preview = false; }
});

/* X6b-E5, E6: Start und Ende */
test('E5, E6: Kniebeugung Start 8 bis 12, Ende 98 bis 102, steigend; Fuß im rechten Winkel zum Unterschenkel und dreht mit ihm', () => {
  const k0 = poseU(0).k, k1 = poseU(1).k;
  expect(k0).toBeGreaterThanOrEqual(8); expect(k0).toBeLessThanOrEqual(12); expect(k1).toBeGreaterThanOrEqual(98); expect(k1).toBeLessThanOrEqual(102);
  let prev = -1e9; for (const u of us) { const p = poseU(u); expect(p.k).toBeGreaterThanOrEqual(prev - 1e-9); prev = p.k; expect(p.J.knee).toBeCloseTo(p.k, 3); expect(p.fr).toBeCloseTo(p.s, 6); }
  expect(d.keys.every((k, i) => i === 0 || k.p.k - d.keys[i - 1].p.k <= 9.0001)).toBe(true);
  const dk = d.keys.map((k) => k.p); for (const k of dk) expect(k.s - k.k).toBeCloseTo(90, 6);
});
test('E5: Polsterlage: Start nahe am Knie auf der Wadenseite oben, Ende hinter dem Gesäß-Seite des Schienbeins', () => {
  const c0 = leg(poseU(0)).C, c1 = leg(poseU(1)).C, p0 = poseU(0), p1 = poseU(1);
  expect(c0.x).toBeLessThan(p0.K.x - 20); expect(c0.y).toBeLessThan(p0.K.y);   /* waagerechter Unterschenkel, Polster auf der Oberseite */
  expect(c1.y).toBeLessThan(p1.K.y - 20); expect(c1.x).toBeGreaterThan(p1.K.x);   /* senkrechter Unterschenkel, Polster zum Gesäß hin */
});

/* X6b-E10: Fehlbilder zeigen nur die genannte Abweichung */
test('E10: Fehlbild 1 (Hüfte hebt ab): Endpose, Hüfte 12 über der richtigen Lage, Schulter auf der Liegefläche, Knie und Unterschenkel wie oben', () => {
  const f = X.errorPose(name, 0), r = poseU(1);
  expect(r.H.y - f.H.y).toBeGreaterThanOrEqual(11); expect(r.H.y - f.H.y).toBeLessThanOrEqual(13);
  expect(f.th).toBeCloseTo(104.2, 1); expect(f.k - f.s).toBeCloseTo(-73.4, 1); expect(f.S.y).toBeCloseTo(150, 0); expect(Math.abs(f.S.x - r.S.x)).toBeLessThan(5);
  for (const k of ['K', 'A']) expect(dist(f[k], r[k]), k).toBeLessThanOrEqual(0.5);
  expect(f.r).toBe(0); expect(leg(f).kniePivot).toBeLessThanOrEqual(1.5);
  expect(f.J.hip).toBeGreaterThan(25); expect(f.J.hip).toBeLessThan(35);
});
test('E10: Fehlbild 2 (nicht weit genug zurück): Kniebeugung 50 statt 10, sonst wie am Start', () => {
  const f = X.errorPose(name, 1), r = poseU(0);
  expect(f.k).toBe(50); for (const k of ['H', 'K', 'S', 'HD', 'G']) expect(dist(f[k], r[k]), k).toBeLessThanOrEqual(0.5);
  expect(leg(f).kniePivot).toBeLessThanOrEqual(1.5); expect(Math.abs(leg(f).randAbstand)).toBeLessThanOrEqual(1);
});
test('E10: Fehlbild 3 (Polster an der Ferse): ganze Figur 10 nach vorn, Kopfende, Polster am Hebel rutscht auf Knöchelhöhe; Liegefläche bleibt (GL-4: Abstand zum Schuh gemessen, siehe Plan)', () => {
  const f = X.errorPose(name, 2), r = poseU(0), g = leg(f);
  expect(f.k).toBe(10); expect(g.kniePivot).toBeGreaterThanOrEqual(7); expect(g.kniePivot).toBeLessThanOrEqual(10.5); expect(f.K.x - HB().cx).toBeGreaterThan(7);
  for (const k of ['H', 'K', 'S', 'HD', 'A']) { expect(f[k].x - r[k].x, k + ' x').toBeCloseTo(f.K.x - r.K.x, 3); expect(f[k].y, k + ' y').toBeCloseTo(r[k].y, 3); }
  expect(dist(f.G, r.G)).toBeLessThanOrEqual(0.5);
  expect(g.ueberKnoechel, 'Polstermitte auf Knöchelhöhe (Ferse)').toBeLessThanOrEqual(2); expect(g.ueberKnoechel).toBeGreaterThanOrEqual(-1);
  /* Messwert zu GL-4: Das Polster überdeckt den Schuh an der Ferse (Rand 3 bis 4 im Schuh); gemeldet, nicht verbogen */
  expect(padGap(f)).toBeLessThan(0); expect(padGap(f)).toBeGreaterThan(-5);
  const svg = (o) => X.frameSvg(name, 0, o); expect(svg({ fehler: 2 })).not.toBe(svg({ fehler: 1 }));
  const bank = (x) => { const m = /class="x2-bench" x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="8" rx="3"/.exec(x); return [+m[1], +m[2]]; };
  expect(bank(svg({ fehler: 2 }))).toEqual(bank(svg({ fehler: 1 })));
});
test('E10: Fehlbild 4 (Nacken überstreckt): Endpose mit n = −40, sonst wie oben; Ring verdeckt weder Griff noch Hand (GL-10, gegen das Endbild mit n = 0 gemessen)', () => {
  const f = X.errorPose(name, 3), r = poseU(1);
  expect(f.n).toBe(-40); for (const k of ['H', 'K', 'S', 'A', 'G']) expect(dist(f[k], r[k]), k).toBeLessThanOrEqual(0.5);
  expect(dist(f.HD, r.HD)).toBeGreaterThan(5);
  const ring = d.fehler[3].mark.ring, c = X.draw ? f.HD : f.HD;
  for (const p of [f, r]) { expect(dist(p.HD, p.G) - ring.r, 'Ring zur Hand').toBeGreaterThan(8); const bar = d.geraet.find((x) => x.t === 'beugebank'); expect(bar.gy - 1.8 - (c.y + ring.r), 'Ring über dem Griff').toBeGreaterThan(0); }
  expect(dist(r.HD, r.G) - ring.r).toBeGreaterThan(8);
});

/* X6b-E14: Markierungen */
test('E14: Markierungen: fünf, Spitzen paarweise mindestens 12, Kreise mindestens 18, Linien queren weder Bein noch Hebel noch Kopf noch Rumpf noch Arm (41 Phasen)', () => {
  for (const u of us) {
    const p = poseU(u), g = leg(p), m = d.punkte.map((q) => X.draw.markPts(p, q.ort));
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) { expect(dist(m[i].from, m[j].from), 'Spitzen ' + (i + 1) + (j + 1) + ' u=' + u).toBeGreaterThanOrEqual(12); expect(dist(m[i].to, m[j].to), 'Kreise ' + (i + 1) + (j + 1)).toBeGreaterThanOrEqual(18); }
    const segs = [[p.H, p.K, 7.5], [p.K, p.A, 5.3], [p.S, p.E, 4.8], [p.E, p.W, 4], [g.pv, g.C, 2.5]]; for (let i = 0; i < p.sp.length - 1; i++) segs.push([p.sp[i], p.sp[i + 1], 10.5]);
    m.forEach((mk, n) => { for (let t = 0; t <= 1; t += .05) { const q = { x: mk.from.x + (mk.to.x - mk.from.x) * t, y: mk.from.y + (mk.to.y - mk.from.y) * t }; if (dist(q, mk.from) < 7) continue;
      expect(dist(q, p.HD), 'Kopf, Markierung ' + (n + 1)).toBeGreaterThan(9.5); for (const s of segs) expect(segd(q, s[0], s[1]), 'Markierung ' + (n + 1) + ' u=' + u).toBeGreaterThan(s[2] + 0.3); } });
  }
});

/* X6b-E15: Texte zeichengenau aus der Tabelle im Plan */
test('Texte: jeder Schlüssel der Tabelle im Bauplan X6b steht zeichengenau in de und en (en mit typografischen Anführungszeichen); 64 Schlüssel', () => {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('## Bauplan X6b')), tab = [];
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
  expect(n, 'Schlüssel aus der Tabelle').toBe(64);
});
test('Texte (Gegenlesen): GL-1 ISSA-Sätze, GL-2 Achillessehne/ACE, GL-5 Knie ragen über die Kante, GL-6 Arme, GL-9 Becken oder Wirbelsäule', () => {
  expect(de[P + 'abweichung']).toContain('sind sie sehr straff, können sie bei der Übung sogar reißen'); expect(en[P + 'abweichung']).toContain('if they are excessively tight, they may even tear during this exercise');
  expect(de[P + 'abweichung']).toContain('Die Achillessehne liegt knapp über der Ferse; dort rät ACE vom Kontakt ab.'); expect(en[P + 'abweichung']).toContain('The Achilles tendon is just above the heel, where ACE advises against contact.');
  for (const k of ['punkt.1.s', 'ablauf.1.s', 'einst.s']) { expect(de[P + k], k).toMatch(/über die Kante der Auflage hinaus/); expect(de[P + k], k).not.toContain('knapp hinter der Kante'); expect(en[P + k], k).toContain('just off the edge of the pad'); }
  expect(de[P + 'punkt.5.s']).toContain('um deine Arme ruhig zu halten (ACE)'); expect(en[P + 'punkt.5.s']).toContain('to stabilize your arms (ACE)');
  for (const k of ['sub', 'bildnote', 'ph.ende.h', 'tiefe.s']) { expect(de[P + k], k).toContain('Becken'); expect(de[P + k], k).not.toMatch(/Becken (und|oder) Rücken/); expect(en[P + k], k).not.toMatch(/pelvis (and|or) back/); }
});

/* Abnahme X6b (596f45e): BB-2 Satz zur Ferse, BB-4 Spitze von Markierung 2 am Polster */
test('Abnahme: BB-2 abweichung sagt, dass das Polster im Fehlbild 3 vor den Schuh gezeichnet ist; BB-4 Spitze von Markierung 2 liegt in allen 41 Phasen höchstens 10,5 vom Polsterrand und nicht auf dem Schuh', () => {
  expect(de[P + 'abweichung']).toContain('Das Polster ist darin als Schema vor den Schuh gezeichnet und deckt die Ferse teilweise zu.');
  expect(en[P + 'abweichung']).toContain('In it, the pad is drawn as a schema in front of the shoe and partly covers the heel.');
  expect(d.punkte[1].ort.j).toBe('A');
  for (const u of us) {
    const p = poseU(u), g = leg(p), tip = X.draw.markPts(p, d.punkte[1].ort).from;
    expect(dist(tip, g.C) - g.r, 'Spitze zum Polsterrand u=' + u).toBeLessThanOrEqual(10.5);
    const pts = shoe(p); let m = 1e9; for (let i = 0; i < pts.length - 1; i++) m = Math.min(m, segd(tip, pts[i], pts[i + 1]));
    expect(m, 'Spitze vom Schuhumriss u=' + u).toBeGreaterThan(2);
  }
});
