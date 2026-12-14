/* Übungsdarstellung 2, Paket X6a (Beinstrecker): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X6a: Beinstrecker“, X6a-E1 bis X6a-E16). Ohne Browser. */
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
const name = 'Beinstrecker', d = X.data[name], P = d.texte + '.';
const FREI = true;   /* freigegeben mit der Abnahme a4f0fd5 (19.11.2026, X6a-E16) */
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const segd = (q, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const poseU = (u) => X.pose(name, u);
const HB = () => d.geraet.find((g) => g.t === 'beinhebel');
const leg = (p, g) => X.gears.beinhebel.geo(p, g || HB());

test('Datensatz: Vorsatz exvis2.legext, drei Quellen (alle org), freigegeben (FREI = true), Feld abnahme, Eintrag im Bestand; X.check ohne Meldung (de und en)', () => {
  expect(d.texte).toBe('exvis2.legext'); expect(d.abgenommen).toBe(FREI); expect(typeof d.abnahme).toBe('string'); expect(d.abnahme).toContain('a4f0fd5');
  expect(X.has(name)).toBe(FREI);
  X.preview = true; try { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); } finally { X.preview = false; }
  expect(read('test/unit/exvis2.bestand.spec.mjs')).toContain('"Beinstrecker"');
  expect(d.ansicht).toBe('seite'); expect(d.einstellung).toBe(true); expect(d.tiefe).toBe(true); expect(d.tiefeTitel).toBe(true); expect(d.hinweis).toBe('geraet'); expect(d.hinweisAlt).toBe(true);
  expect(d.quellen.map((q) => q.url)).toEqual(['https://nfpt.com/how-to-do-leg-extensions/', 'https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/knee-extension/vid-20084686', 'https://issaonline.com/blog/post/top-exercises-for-stronger-legs']);
  expect(d.quellen.every((q) => q.org === true)).toBe(true);
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  expect(d.fehler).toHaveLength(3); expect(d.punkte).toHaveLength(5); expect(d.ablauf).toEqual([{ a: false }, { a: false }, { a: false }, { a: false }]); expect(d.abbruch).toEqual({ n: 4, note: false });
  expect(d.muskeln).toEqual(['quadrizeps']); expect(d.werte).toEqual(['knie']); expect(d.legende).toEqual(['muskeln', 'ruecken']);
  expect(d.geraet.map((g) => g.t)).toEqual(['boden', 'beinsitz', 'beinhebel']); expect(X.gears.beinsitz.layer).toBe('back'); expect(X.gears.beinhebel.layer).toBe('front');
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === d.texte)).toEqual([name]);
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
  expect(Object.keys(de).filter((k) => k.startsWith(P))).toHaveLength(58); expect(Object.keys(en).filter((k) => k.startsWith(P))).toHaveLength(58);
  expect(X.textKeys(name).filter((k) => k.startsWith(P))).toHaveLength(58);
  expect(d.linear).toBe(true); expect(d.keys).toHaveLength(11);
});

/* X6a-E4: Becken, Oberschenkel, Rumpf und Hände fest, nur Unterschenkel und Fuß drehen um das Knie; ohne Motoränderung (Verschiebung des Knöchels je Schlüsselstellung) */
test('E4: Hüfte, Knie, Schulter, Kopf, Hand und Ellbogen bewegen sich in 41 Phasen höchstens 0,5 Einheiten; Knie höchstens 1,5 vom Drehpunkt; Polster am Schienbein knapp über dem Knöchel', () => {
  const p0 = poseU(0), hb = HB(); let mx = {};
  for (const u of us) {
    const p = poseU(u);
    for (const k of ['H', 'K', 'S', 'HD', 'G', 'E', 'W']) { mx[k] = Math.max(mx[k] || 0, dist(p[k], p0[k])); expect(dist(p[k], p0[k]), k + ' u=' + u).toBeLessThanOrEqual(0.5); }
    for (const k of ['H', 'K', 'S', 'G']) expect(dist(p.far[k], p0.far[k]), 'fern ' + k).toBeLessThanOrEqual(0.5);
    expect(Math.abs(p.H.y - p.K.y), 'Oberschenkel waagerecht').toBeLessThanOrEqual(0.5);
    expect(Math.abs(p.sp[0].x - p.S.x), 'Rumpf senkrecht').toBeLessThanOrEqual(0.01);
    const g = leg(p, hb);
    expect(g.kniePivot, 'Knie am Drehpunkt u=' + u).toBeLessThanOrEqual(1.5);
    expect(Math.abs(g.randAbstand), 'Polster am Schienbein u=' + u).toBeLessThanOrEqual(1);
    expect(g.ueberKnoechel).toBeGreaterThanOrEqual(4); expect(g.ueberKnoechel).toBeLessThanOrEqual(9);
    expect(g.hebel, 'Hebellänge konstant').toBeGreaterThan(36); expect(g.hebel).toBeLessThan(37.5);
  }
  expect(mx.G).toBe(0);
});
test('E4: Mutationen: Figur verschoben, Drehpunkt verschoben, Polster zu hoch oder zu tief, Hand neben dem Griff werden von X.check gemeldet', () => {
  X.preview = true; try {
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'beinhebel').dx = 4; }).join('|')).toContain('Knie am Drehpunkt');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'beinhebel').hoch = 12; }).join('|')).toContain('4 bis 9 Einheiten über dem Knöchel');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'beinhebel').hoch = 2; }).join('|')).toContain('4 bis 9 Einheiten über dem Knöchel');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'beinhebel').dn = 3; }).join('|')).toContain('Polster am Schienbein');
    expect(mutated((x) => { x.keys.forEach((k) => { k.p.ox += 5; }); }).join('|')).toMatch(/Knie am Drehpunkt|Auflage|Rücken an der Lehne/);
    expect(mutated((x) => { x.keys.forEach((k) => { k.p.hand.x += 20; }); }).join('|')).toContain('Hand erreicht den Griff');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'beinsitz').x1 += 30; }).join('|')).toBeTruthy();
  } finally { X.preview = false; }
});

/* X6a-E5, E6: Start und Ende */
test('E5, E6: Kniebeugung Start 88 bis 92, Ende 8 bis 12, gleichmäßig fallend; Fuß dreht mit dem Schienbein (Zehen oben, Fußgelenk angezogen)', () => {
  const k0 = poseU(0).k, k1 = poseU(1).k;
  expect(k0).toBeGreaterThanOrEqual(88); expect(k0).toBeLessThanOrEqual(92); expect(k1).toBeGreaterThanOrEqual(8); expect(k1).toBeLessThanOrEqual(12);
  let prev = 1e9; for (const u of us) { const p = poseU(u); expect(p.k).toBeLessThanOrEqual(prev + 1e-9); prev = p.k; expect(p.J.knee).toBeCloseTo(p.k, 3); expect(p.fr).toBeCloseTo(p.s, 6); }
  const e = poseU(1); expect(e.fr).toBeLessThan(-70);   /* am Ende zeigen die Zehen nach oben */
  expect(poseU(0).fr).toBeCloseTo(0, 6);
  expect(poseU(0).lift).toBeCloseTo(0, 6);   /* am Start steht der Fuß am Boden */
});
test('E5: Polsterlage: Start unten vor dem Schienbein, Ende oben vor dem Schienbein; Rücken an der Lehne und Gesäß auf dem Sitz in allen Phasen', () => {
  const c0 = leg(poseU(0)).C, c1 = leg(poseU(1)).C, p0 = poseU(0), p1 = poseU(1);
  expect(c0.y).toBeGreaterThan(p0.K.y + 30); expect(c0.x).toBeGreaterThan(p0.K.x);
  expect(Math.abs(c1.y - p1.K.y)).toBeLessThan(10); expect(c1.x).toBeGreaterThan(p1.K.x + 30);
  for (const u of us) { const p = poseU(u); for (const g of d.geraet.filter((x) => x.t === 'beinsitz')) for (const a of X.gears.beinsitz.anchors(p, g)) expect(a.d, a.n + ' u=' + u).toBeLessThanOrEqual(1.5); }
});

/* X6a-E10: Fehlbilder zeigen nur die genannte Abweichung */
test('E10: Fehlbild 1 (Knie durchgedrückt): Kniebeugung 0, sonst wie oben', () => {
  const f = X.errorPose(name, 0), r = poseU(1);
  expect(f.k).toBe(0); for (const k of ['H', 'K', 'S', 'HD', 'G', 'E']) expect(dist(f[k], r[k]), k).toBeLessThanOrEqual(0.5);
  expect(dist(f.A, r.A)).toBeGreaterThan(6); expect(Math.abs(f.A.y - f.K.y)).toBeLessThan(0.01);   /* Unterschenkel waagerecht, Knöchel 7 bis 8 Einheiten tiefer-gleich */
  expect(leg(f).kniePivot).toBeLessThanOrEqual(1.5);
});
test('E10: Fehlbild 2 (nicht ganz zurück): Kniebeugung 45 statt 90, sonst wie am Start', () => {
  const f = X.errorPose(name, 1), r = poseU(0);
  expect(f.k).toBe(45); for (const k of ['H', 'K', 'S', 'HD', 'G', 'E']) expect(dist(f[k], r[k]), k).toBeLessThanOrEqual(0.5);
  expect(leg(f).kniePivot).toBeLessThanOrEqual(1.5); expect(Math.abs(leg(f).randAbstand)).toBeLessThanOrEqual(1);
});
test('E10: Fehlbild 3 (Knie nicht am Drehpunkt): ganze Figur 10 Einheiten nach hinten (Knie 10 hinter dem Drehpunkt, GL-2), Kniebeugung wie am Start, Polster trotzdem am Schienbein', () => {
  const f = X.errorPose(name, 2), r = poseU(0), g = leg(f);
  expect(f.k).toBe(90); expect(g.kniePivot).toBeGreaterThanOrEqual(8); expect(g.kniePivot).toBeLessThanOrEqual(12); expect(HB().cx - f.K.x).toBeGreaterThan(8);
  for (const k of ['H', 'K', 'S', 'HD', 'G', 'E', 'A']) { expect(f[k].x - r[k].x, k + ' x').toBeCloseTo(f.K.x - r.K.x, 3); expect(f[k].y, k + ' y').toBeCloseTo(r[k].y, 3); }
  expect(Math.abs(g.randAbstand)).toBeLessThanOrEqual(1); expect(g.ueberKnoechel).toBeGreaterThanOrEqual(4); expect(g.ueberKnoechel).toBeLessThanOrEqual(9);
  const svg = (o) => X.frameSvg(name, 0, o); expect(svg({ fehler: 2 })).not.toBe(svg({ fehler: 1 }));
  /* der Sitz folgt der Figur (kein Spalt zwischen Rücken und Lehne), der Drehpunkt bleibt am Gerät */
  const hs = (x) => { const m = /class="x2-bench" x="([\d.]+)" y="[\d.]+" width="[\d.]+" height="[\d.]+" rx="3"/.exec(x); return +m[1]; };
  expect(hs(svg({ fehler: 2 })) - hs(svg({ fehler: 1 }))).toBeCloseTo(-10, 0);
});

/* X6a-E14: Markierungen */
test('E14: Markierungen: fünf, Spitzen paarweise mindestens 12, Kreise mindestens 18, Linien queren weder Bein noch Hebel noch Kopf noch Rumpf noch Arm (41 Phasen)', () => {
  const hb = HB();
  for (const u of us) {
    const p = poseU(u), g = leg(p), m = d.punkte.map((q) => X.draw.markPts(p, q.ort));
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) { expect(dist(m[i].from, m[j].from), 'Spitzen ' + (i + 1) + (j + 1) + ' u=' + u).toBeGreaterThanOrEqual(12); expect(dist(m[i].to, m[j].to), 'Kreise ' + (i + 1) + (j + 1)).toBeGreaterThanOrEqual(18); }
    const segs = [[p.H, p.K, 7.5], [p.K, p.A, 5.3], [p.S, p.E, 4.8], [p.E, p.W, 4], [g.pv, g.C, 2.5]]; for (let i = 0; i < p.sp.length - 1; i++) segs.push([p.sp[i], p.sp[i + 1], 10.5]);
    m.forEach((mk, n) => { for (let t = 0; t <= 1; t += .05) { const q = { x: mk.from.x + (mk.to.x - mk.from.x) * t, y: mk.from.y + (mk.to.y - mk.from.y) * t }; if (dist(q, mk.from) < 7) continue;
      expect(dist(q, p.HD), 'Kopf, Markierung ' + (n + 1)).toBeGreaterThan(9.5); for (const s of segs) expect(segd(q, s[0], s[1]), 'Markierung ' + (n + 1) + ' u=' + u).toBeGreaterThan(s[2] + 0.3); } });
  }
  expect(hb.cx).toBe(poseU(0).K.x);
});

/* X6a-E15: Texte zeichengenau aus der Tabelle im Plan */
test('Texte: jeder Schlüssel der Tabelle im Bauplan X6a steht zeichengenau in de und en (en mit typografischen Anführungszeichen); 58 Schlüssel', () => {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('## Bauplan X6a')), tab = [];
  for (let i = i0; i < lines.length && !(i > i0 && lines[i].startsWith('## ')); i++)   /* bis zur nächsten Überschrift zweiter Ebene (seit dem Bauplan X6b folgt dort ein weiterer Plan mit eigener Tabelle) */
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
  expect(n, 'Schlüssel aus der Tabelle').toBe(58);
});

/* X6a-E12: Kasten „Hinweis zum Knie“ */
test('E12: Das neue Blatt zeigt den Kasten „Hinweis zum Knie“ mit dem Wortlaut der alten Vorlage (H6), nach der Bühne, vor den Werten; kein anderes neues Blatt zeigt einen', () => {
  const h = BL.exvis.map['Beinstrecker'].h; expect(h.titel).toBe('Hinweis zum Knie');
  X.preview = true; try {
    const html = X.html(name, {}, {}, {}), box = document0(html);
    expect(box).toEqual([h.titel, h.text, h.quelle]);
    expect(h.text).toContain('aus Sorge um das vordere Kreuzband'); expect(h.text).toContain('Vierteljahresschrift');   /* Stand nach H6-Abnahme (36efe8d); der Kasten nimmt den MAP-Text, keine Kopie */
    BL.exvis.map['Beinstrecker'].h = Object.assign({}, h, { text: 'PROBE-TEXT' }); try { expect(document0(X.html(name, {}, {}, {}))[1]).toBe('PROBE-TEXT'); } finally { BL.exvis.map['Beinstrecker'].h = h; }
    const i = (k) => html.indexOf('class="' + k); expect(i('xv2-stage')).toBeLessThan(i('xv2-hw')); expect(i('xv2-hw')).toBeLessThan(i('xv2-vals'));
    expect(html.split('data-xv-hinweis').length - 1).toBe(1);
    for (const n of X.names().filter((x) => x !== name)) expect(X.html(n, {}, {}, {})).not.toContain('data-xv-hinweis');
    expect(X.names().filter((x) => X.data[x].hinweisAlt)).toEqual([name]);
    const t2 = X.html(name, {}, {}, { tr: (s) => s.replace('Hinweis zum Knie', 'Note on the knee') }); expect(t2).toContain('Note on the knee');
  } finally { X.preview = false; }
  expect(mutated((x) => { x.texte = d.texte; x.hinweisAlt = true; })).toEqual([]);
});
function document0(html) { const m = /<div class="xv2-hw" data-xv-hinweis="knie"><b>([^<]*)<\/b><p>([^<]*)<\/p><small>([^<]*)<\/small><\/div>/.exec(html); const un = (s) => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'); return m ? [un(m[1]), un(m[2]), un(m[3])] : null; }

test('Schutz des Bestands: Bilder und Texte aller anderen Datensätze unberührt (Bestandstest zusätzlich), Motor unverändert für sie', () => {
  for (const n of X.names().filter((x) => x !== name)) { const dd = X.data[n]; expect(dd.hinweisAlt).toBeUndefined(); }
  expect(read('src/data/exvis2.js')).not.toContain('Beinstrecker');
});
