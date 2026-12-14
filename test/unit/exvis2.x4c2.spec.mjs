/* Übungsdarstellung 2, Paket X4c-2 (Klimmzug mit Band): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X4c“, X4c-E26 bis X4c-E41). Ohne Browser. */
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
const name = 'Klimmzug mit Band', base = 'Klimmzug', d = X.data[name], b = X.data[base], P = d.texte + '.', PK = b.texte + '.';
const FREI = true;   /* freigegeben mit der Abnahme X4c-2 (16.11.2026): ohne Vorschau-Schalter die neue Darstellung */
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const dist = (a, b2) => Math.hypot(a.x - b2.x, a.y - b2.y);
const BAND = () => d.geraet.find((g) => g.t === 'band');
const BARG = () => d.geraet.find((g) => g.t === 'klimmzugstange');
const segd = (q, a, b2) => { const dx = b2.x - a.x, dy = b2.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const bandEnd = (p) => ({ x: p.A.x + 10.5, y: p.A.y + 7 });
const poses = () => us.map((u) => ['u=' + u, X.pose(name, u), X.pose(base, u)]).concat([0, 1, 2].map((i) => ['Fehlbild ' + (i + 1), X.errorPose(name, i), X.errorPose(base, i)]));

test('Datensatz: „Klimmzug mit Band“ mit Vorsatz exvis2.kband, fünf Quellen (alle org), freigegeben (X4c-2, 16.11.2026); X.check ohne Meldung; Sichtbarkeit', () => {
  expect(d).toBeTruthy(); expect(d.texte).toBe('exvis2.kband'); expect(d.abgenommen).toBe(FREI);
  if (FREI) expect(d.abnahme).toContain('Abnahme X4c-2 vom 16.11.2026'); else expect(d.abnahme).toBeUndefined();
  expect(X.has(name)).toBe(FREI); X.preview = true; try { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); } finally { X.preview = false; }
  expect(X.canon(name)).toBe(name);
  expect(d.ansicht).toBe('seite'); expect(d.einstellung).toBe(true); expect(d.tiefe).toBe(true); expect(d.hinweis).toBe('person'); expect(d.steigt).toBe('auf'); expect(d.linear).toBe(true);
  expect(d.quellen.map((q) => q.url)).toEqual([
    'https://www.nasm.org/resource-center/exercise-library/band-assisted-pull-up',
    'https://www.acefitness.org/resources/pros/expert-articles/5565/4-moves-to-help-you-master-the-pull-up',
    'https://www.acefitness.org/resources/everyone/exercise-library/191/pull-ups/', 'https://www.nasm.org/exercise-library/pull-up', 'https://www.nfpt.com/?p=10925']);
  expect(d.quellen.every((q) => q.org === true)).toBe(true);
  expect(d.belege).toEqual({ 'punkt.1': [0, 1], 'punkt.2': [0, 2, 4], 'punkt.3': [0, 1, 2, 3, 4], 'punkt.4': [0, 2, 3, 4], 'punkt.5': [2, 3, 4], 'ablauf.1': [0, 1, 2, 4], 'ablauf.2': [0, 2, 3], 'ablauf.3': [0, 2, 4], 'ablauf.4': [0, 2, 4],
    tiefe: [0, 2, 3, 4], einst: [0, 1], 'fehler.1': [0, 2, 3, 4], 'fehler.2': [0, 2, 3, 4], 'fehler.3': [2, 4], 'abbruch.1': 'regel', 'abbruch.2': 'regel', 'abbruch.3': 'regel', 'abbruch.4': 'regel' });
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  expect(d.fehler).toHaveLength(3); expect(d.fehler.map((e) => e.gelenk)).toEqual(['s', 'e', 'n']); expect(d.punkte).toHaveLength(5); expect(d.punkte.map((p) => p.ort.ziel)).toEqual(['A', 'G', 'S', 'sp2', 'HD']);
  expect(d.abbruch).toEqual({ n: 4, note: false });
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === d.texte)).toEqual([name]);
  /* Geräte: Boden, Band, Stange (wie „Klimmzug“, dazu das Band) */
  expect(d.geraet.map((g) => g.t).sort()).toEqual(['band', 'boden', 'klimmzugstange']);
  expect(BARG()).toEqual(b.geraet.find((g) => g.t === 'klimmzugstange')); expect(d.geraet.find((g) => g.t === 'boden')).toEqual(b.geraet.find((g) => g.t === 'boden'));
  expect(BAND()).toEqual({ t: 'band', x: BARG().x, y: BARG().y });
});

test('Figur gleich „Klimmzug“ (X4c-E30): in allen 41 Phasen und den drei Fehlbildern liegen alle benannten Punkte beider Datensätze an derselben Stelle (Abweichung 0); Takt, Phasen, Muskeln, Werte, Bildausschnitt gleich', () => {
  let m = 0;
  for (const [tag, p, q] of poses()) { for (const nm of X.viewOf(d).named) { const a = X.draw.jointPt(p, nm), c = X.draw.jointPt(q, nm); m = Math.max(m, dist(a, c)); } expect(p.J, tag).toEqual(q.J); }
  expect(m, 'größte Abweichung benannter Punkte').toBe(0);
  for (const k of ['keys', 'takt', 'phasen', 'steigt', 'stand', 'linear', 'muskeln', 'werte', 'legende', 'fuehrung', 'vb', 'vbErr', 'ablauf', 'fehler', 'ansicht']) expect(d[k], k).toEqual(b[k]);
  /* der Datensatz ist eine Kopie, kein gemeinsames Objekt */
  expect(d.keys).not.toBe(b.keys); expect(d.fehler).not.toBe(b.fehler);
  /* die Bestandsdatensätze sind unverändert: „Klimmzug“ hat nur zwei Geräte und drei Quellen */
  expect(b.geraet.map((g) => g.t)).toEqual(['boden', 'klimmzugstange']); expect(b.quellen).toHaveLength(3); expect(b.abgenommen).toBe(true);
});

test('Baustein band (X4c-E31): drei Anker in allen 41 Phasen und den Fehlbildern; Messwerte; Mutationen', () => {
  const B = BAND(), G = X.gears.band, bar = { x: B.x, y: B.y };
  let top = 0, bot = 0, head = 1e9, l0 = 0, l1 = 0;
  for (const [tag, p] of poses()) {
    const an = G.anchors(p, B);
    expect(an.map((a) => a.n)).toEqual(['Band oben an der Stange', 'Band unten an der Sohle', 'Band läuft nicht durch den Kopf']);
    for (const a of an) expect(a.d, tag + ' ' + a.n).toBeLessThan(1.5);
    top = Math.max(top, an[0].d); bot = Math.max(bot, an[1].d); head = Math.min(head, segd(p.HD, bar, bandEnd(p)));
    expect(bandEnd(p).y, tag + ' unteres Ende an der tiefsten Stelle der Sohle').toBeCloseTo(XM.FLOOR - (XM.FLOOR - X.util.shoeLow(p.A, p.fr)), 6);
    if (tag === 'u=0') l0 = dist(bar, bandEnd(p)); if (tag === 'u=1') l1 = dist(bar, bandEnd(p));
  }
  expect(top, 'größte Abweichung oben').toBeLessThan(1e-9); expect(bot, 'größte Abweichung unten').toBeLessThan(1e-9);
  expect(head, 'kleinster Abstand Kopfmitte zur Linie').toBeGreaterThanOrEqual(10.6 + 1); expect(head).toBeGreaterThan(13);   /* gemessen 14,03 (Nachtrag E43; vorher 13,16) */
  expect(l0, 'Länge am Start').toBeGreaterThan(199); expect(l0).toBeLessThan(201);   /* gemessen 200,3 */
  expect(l1, 'Länge am Ende').toBeGreaterThan(146); expect(l1).toBeLessThan(148);   /* gemessen 146,6 */
  /* Boden und Stange behalten ihre Anker (Hand an der Stange, Sohle mindestens 10 über dem Boden, Kopf frei) */
  for (const [tag, p] of poses()) for (const a of X.gears.klimmzugstange.anchors(p, BARG())) expect(a.d, tag + ' ' + a.n).toBeLessThan(1.5);
  /* Mutationen */
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'band').dy = 5; }).join()).toMatch(/Band unten an der Sohle: Abweichung/);
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'band').dx = 25; }).join()).toMatch(/Band unten an der Sohle: Abweichung/);
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'band').y -= 5; }).join()).toMatch(/Band oben an der Stange: Abweichung/);
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'band').x += 5; }).join()).toMatch(/Band oben an der Stange: Abweichung/);
  expect(mutated((x) => { x.geraet.find((g) => g.t === 'band').kopf = 16; }).join()).toMatch(/Band läuft nicht durch den Kopf: Abweichung/);   /* Kopf zu groß gerechnet: die Linie käme zu nah */
  /* das Band zeichnet sich hinter der Figur (Ebene back), mit dem Token --dv, und folgt dem Fuß */
  expect(G.layer).toBe('back'); const s0 = G.svg(X.pose(name, 0), BAND()), s1 = G.svg(X.pose(name, 1), BAND());
  expect(s0).toContain('var(--dv)'); expect(s0).not.toBe(s1);
  const p0 = X.pose(name, 0), e0 = bandEnd(p0); expect(s0).toContain('L' + (Math.round(e0.x * 10) / 10) + ' ' + (Math.round(e0.y * 10) / 10));
});

test('Farbe des Bandes: Token --dv, Kontrast zur Bühne (--sf2) hell und dunkel mindestens 3 zu 1', () => {
  const css = read('src/shell/theme.css'), lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255).map((v) => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const cr = (a, c) => { const x = lum(a), y = lum(c); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const li = css.indexOf(':root[data-theme="light"]'), dark = css.slice(0, li), light = css.slice(li);
  const tok = (s, n) => new RegExp('--' + n + ':(#[0-9A-Fa-f]{6})').exec(s)[1];
  const kd = cr(tok(dark, 'dv'), tok(dark, 'sf2')), kl = cr(tok(light, 'dv'), tok(light, 'sf2'));
  expect(kd, 'Kontrast dunkel').toBeGreaterThanOrEqual(3); expect(kl, 'Kontrast hell').toBeGreaterThanOrEqual(3);
  expect(kd).toBeGreaterThan(7); expect(kl).toBeGreaterThan(5);   /* gemessen 7,51 und 5,29 */
});

test('Mutationen: fehlender Beleg, ungültiger Beleg, fehlender Text (en), Beleg ohne Fachorganisation, fehlende Einstellung', () => {
  expect(mutated((x) => { delete x.belege['einst']; }).join()).toContain('Beleg fehlt: einst');
  expect(mutated((x) => { x.belege['punkt.1'] = [9]; }).join()).toContain('Beleg ungültig');
  expect(mutated((x) => { x.quellen.forEach((q) => { q.org = false; }); }).join()).toContain('Beleg ohne Fachorganisation');
  const k = P + 'einst.s', saved = en[k]; delete en[k];
  try { expect(X.check(name, TEXTE).join()).toContain('Text fehlt (en): ' + k); } finally { en[k] = saved; }
  expect(mutated((x) => { x.einstellung = false; }).join()).toContain('Beleg ohne Aussage: einst');
});

test('Bestehende Datensätze unverändert: alle freigegebenen prüfen ohne Meldung; „Klimmzug“ bleibt freigegeben; nur dieser Datensatz ist nicht freigegeben', () => {
  for (const n of Object.keys(X.data).filter((m) => X.data[m].abgenommen)) expect(X.check(n), n).toEqual([]);
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === true)).toHaveLength(FREI ? 28 : 27);   /* geändert mit der Freischaltung X7: achtundzwanzig freigegebene Datensätze (drei Blätter Seitheben Maschine, vorher 25) */
  expect(Object.keys(X.data).filter((m) => X.data[m].abgenommen === false)).toEqual([]);
  expect(X.data[base].abgenommen).toBe(true);
});

/* Markierungen (X4c-E38) */
const MK = (p, i, ort) => X.draw.markPts(p, ort || d.punkte[i].ort);
test('Markierungen: Spitzen paarweise mindestens 12, Kreise mindestens 18 (41 Phasen); Kreise und Spitzen im Bildausschnitt; Spitze am Ziel; Markierungen 2 bis 5 wie bei „Klimmzug“', () => {
  let tip = 1e9, circ = 1e9; const vb = d.vb;
  for (const u of us) { const p = X.pose(name, u), m = d.punkte.map((q, i) => MK(p, i));
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) { tip = Math.min(tip, dist(m[i].from, m[j].from)); circ = Math.min(circ, dist(m[i].to, m[j].to)); }
    m.forEach((q, i) => { expect(q.to.x - 8.6, 'Kreis ' + (i + 1)).toBeGreaterThanOrEqual(vb[0]); expect(q.to.x + 8.6).toBeLessThanOrEqual(vb[0] + vb[2]); expect(q.to.y - 8.6).toBeGreaterThanOrEqual(vb[1]); expect(q.to.y + 8.6).toBeLessThanOrEqual(vb[1] + vb[3]);
      expect(dist(q.from, X.draw.jointPt(p, d.punkte[i].ort.ziel)), 'Spitze ' + (i + 1) + ' u=' + u).toBeLessThan(12); }); }
  expect(tip, 'kleinster Abstand der Spitzen').toBeGreaterThanOrEqual(12); expect(tip).toBeGreaterThan(20);   /* gemessen 21,1 */
  expect(circ, 'kleinster Abstand der Kreise').toBeGreaterThanOrEqual(18); expect(circ).toBeGreaterThan(28);   /* gemessen 29,1 */
  for (let i = 1; i < 5; i++) expect(d.punkte[i].ort, 'Markierung ' + (i + 1)).toEqual(b.punkte[[0, 0, 1, 2, 4][i]].ort);   /* Griff, Schulter, Bauch, Kopf: Orte wie bei „Klimmzug“ (dort 1, 2, 3, 5) */
  expect(MK(X.pose(name, 0), 1).to).toEqual(MK(X.pose(name, 1), 1).to);   /* Kreis 2 (Griff) steht fest */
  /* Mutation: Spitze der Markierung 1 nahe der Spitze der Markierung 4 */
  let m2 = 1e9; for (const u of us) { const p = X.pose(name, u), a = MK(p, 0, { j: 'sp2', von: [9, 0], nach: [41, -8] }).from, c = MK(p, 3).from; m2 = Math.min(m2, dist(a, c)); }
  expect(m2).toBeLessThan(12);
  expect(mutated((x) => { x.punkte[0].ort.von = [40, -30]; }).join()).toMatch(/Markierung 1 zeigt nicht auf ihr Ziel/);
});
function caps(p) {
  const c = []; for (let i = 0; i < p.sp.length - 1; i++) c.push(['Rumpf', p.sp[i], p.sp[i + 1], 12.1]);
  c.push(['Hüfte', p.H, p.H, 11.5], ['Oberschenkel', p.H, p.K, 9.1], ['Schienbein', p.K, p.A, 6.9], ['Oberarm', p.S, p.E, 6.35], ['Unterarm', p.E, p.W, 5.6], ['Schulter', p.S, p.S, 6.2], ['Hand', p.W, p.G, 4.3], ['Kopf', p.HD, p.HD, 10], ['Hals', p.HD, p.S, 4.5]);
  return c;
}
const crossed = (p, i, ex) => { const m = MK(p, i), L = dist(m.from, m.to), hit = new Set();
  for (let t = 0; t <= L; t += .5) { const q = { x: m.to.x + (m.from.x - m.to.x) * t / L, y: m.to.y + (m.from.y - m.to.y) * t / L }, rest = L - t;
    for (const [nm, a, c, w] of caps(p)) if (segd(q, a, c) < w - 1.6 - .3 && (rest > ex || /^(Kopf|Hals)$/.test(nm))) hit.add(nm); }
  return [...hit]; };
const meets = (a, b2, c, e) => { const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return o(a, b2, c) * o(a, b2, e) < 0 && o(c, e, a) * o(c, e, b2) < 0; };
test('Linien: keine Linie quert Rumpf, Arm, Kopf oder Hals (die letzten 8 Einheiten vor der Spitze ausgenommen; Linie 5 endet im Kopf); nur Linie 4 (Bauch) quert das Band, in allen 41 Phasen', () => {
  const B = BAND(), hits = {};
  for (const u of us) { const p = X.pose(name, u), e = bandEnd(p);
    for (let i = 0; i < 4; i++) expect(crossed(p, i, 8), 'Linie ' + (i + 1) + ' u=' + u).toEqual([]);
    expect(crossed(p, 4, 8).filter((n) => n !== 'Kopf' && n !== 'Hals'), 'Linie 5 u=' + u).toEqual([]);
    d.punkte.forEach((q, i) => { const m = MK(p, i); if (meets(m.from, m.to, { x: B.x, y: B.y }, e)) (hits[i + 1] = hits[i + 1] || []).push(u); }); }
  expect(Object.keys(hits)).toEqual(['4']); expect(hits[4]).toHaveLength(41);   /* Bauchlinie (Markierung 4) quert das Band: in jeder Phase einmal; die anderen vier nie */
});

test('Gleichlauf der Texte (X4c-E39): die Schlüssel „= klimm.…“ sind in de und en zeichengleich dem Schlüssel von „Klimmzug“', () => {
  const same = { 'scrub': 'scrub', 'punkt.2.t': 'punkt.1.t', 'punkt.3.t': 'punkt.2.t', 'punkt.4.t': 'punkt.3.t', 'punkt.4.s': 'punkt.3.s', 'punkt.5.t': 'punkt.5.t', 'punkt.5.s': 'punkt.5.s',
    'ablauf.2.t': 'ablauf.2.t', 'ablauf.2.s': 'ablauf.2.s', 'ablauf.3.t': 'ablauf.3.t', 'ablauf.3.s': 'ablauf.3.s', 'ablauf.3.a': 'ablauf.3.a', 'ablauf.4.t': 'ablauf.4.t', 'tiefe.s': 'tiefe.s',
    'fehler.1.h': 'fehler.1.h', 'fehler.1.fix': 'fehler.1.fix', 'fehler.2.h': 'fehler.2.h', 'fehler.2.fix': 'fehler.2.fix', 'fehler.3.h': 'fehler.3.h', 'fehler.3.fix': 'fehler.3.fix',
    'abbruch.1': 'abbruch.1', 'abbruch.2': 'abbruch.2', 'abbruch.4': 'abbruch.4', 'quelle.3': 'quelle.1', 'quelle.4': 'quelle.2', 'quelle.5': 'quelle.3' };
  for (const k of Object.keys(de).filter((k) => k.startsWith(PK + 'ph.'))) same[k.slice(PK.length)] = k.slice(PK.length);
  expect(Object.keys(same).filter((k) => /^ph\./.test(k)).length).toBe(Object.keys(de).filter((k) => k.startsWith(PK + 'ph.')).length); expect(Object.keys(de).filter((k) => k.startsWith(P + 'ph.')).length).toBe(17);
  for (const [k, v] of Object.entries(same)) { expect(de[P + k], 'de ' + k).toBe(de[PK + v]); expect(en[P + k], 'en ' + k).toBe(en[PK + v]); }
  /* die neu gesetzten Schlüssel unterscheiden sich vom Blatt „Klimmzug“, wo es die Tabelle verlangt */
  for (const k of ['sub', 'alt', 'bildnote', 'punkt.1.s', 'punkt.2.s', 'punkt.3.s', 'ablauf.1.s', 'ablauf.4.s', 'einst.s', 'fehler.1.why', 'fehler.2.why', 'fehler.3.why', 'abbruch.3', 'abweichung']) expect(de[P + k], k).not.toBe(de[PK + k]);
  expect(de[P + 'quellen.intro']).toBe('Inhaltlich gegen fünf Quellen:'); expect(en[P + 'quellen.intro']).toBe('Content checked against five sources:');
  /* kein Schlüssel exvis2.kband.* ohne Verwendung */
  const used = new Set(X.textKeys(name)); for (const k of Object.keys(de).filter((k) => k.startsWith(P))) expect(used.has(k) || /\.ph\.[a-z]+\.b$/.test(k), k).toBe(true);
});

test('Texte: kein Untergriff, Atmung nur beim Hochziehen, keine Gewichte, Sekunden, Sätze- und Wiederholungszahlen, keine Wirkung außer dem einen Satz in der Abweichung; feste Sätze', () => {
  const all = Object.keys(de).filter((k) => k.startsWith(P));
  for (const k of all.filter((k) => !/abweichung$/.test(k))) {
    expect(de[k], k).not.toMatch(/\bkg\b|Kilo|Sekunden|\bSek\b|Wiederholungen|Sätze|Hersteller|Untergriff|Chin-?up|Gewichtsgürtel|Sprung|spring|\d+\s*[-–]\s*\d+/i);
    expect(de[k], k).not.toMatch(/Latissimus|trainiert|stärkt|betont|Wirkung|Muskelaufbau|Kraftaufbau|Muskelarbeit/i);
    expect(en[k], k).not.toMatch(/\bkg\b|seconds|\breps\b|repetitions|\bsets\b|underhand|chin-?up|weight belt|jump|emphasi[sz]|strengthens|muscle engagement|activation/i);
    expect(de[k], k).not.toMatch(/Knöchel kreuz|Bein.* kreuz|kreuz(e|t|en) /i);
  }
  const atem = all.filter((k) => /atme|ausatm|einatm|atmung/i.test(de[k]) || /breath|exhale|inhale/i.test(en[k]));
  expect(atem.sort()).toEqual([P + 'abweichung', P + 'ablauf.3.a'].sort());
  expect(de[P + 'ablauf.3.a']).toBe('Atme beim Hochziehen langsam aus.'); expect(en[P + 'ablauf.3.a']).toBe('Exhale slowly as you pull up.');
  expect(de[P + 'abweichung']).toContain('für das Ablassen nennt keine Quelle eine.'); expect(de[P + 'abweichung']).toContain('Wirkung: NASM nennt bei den Fehlern auch Folgen für Muskelarbeit, Kraftaufbau, Form und Wirksamkeit. Sie stehen nicht in der Anleitung.');
  expect(en[P + 'abweichung']).toContain('Effect: with the mistakes NASM also names consequences for muscle engagement, strength progression, form and effectiveness. They are not in this guide.');
  expect(de[P + 'abweichung']).not.toMatch(/3-5|5-10/); expect(en[P + 'abweichung']).not.toMatch(/3-5|5-10/);
  /* Zuordnung offen benannt (X4c-E26) */
  expect(de[P + 'abweichung']).toContain('Dass sie auch mit Band gelten, ist eine Zuordnung der App nach dem Satz von ACE.'); expect(en[P + 'abweichung']).toContain('That they also apply with a band is a mapping made by the app, based on ACE\'s sentence.');
  expect(de[P + 'sub']).toContain('ACE sagt dazu: einen normalen Klimmzug ausführen.'); expect(en[P + 'sub']).toContain('ACE says to perform a standard pull-up.');
  /* Einsteigen (X4c-E36): nichts im Blatt außer der Lücke unter den Abweichungen */
  expect(de[P + 'abweichung']).toContain('Einsteigen: Wie du in das Band steigst und wieder herauskommst, beschreibt keine Quelle. Die Anleitung sagt dazu nichts.');
  for (const k of all.filter((k) => !/abweichung$/.test(k))) expect(de[k], k).not.toMatch(/steig(st|e) (in|auf)|einsteig/i);
  /* Fuß oder Knie (X4c-E29) */
  for (const k of ['punkt.1.s', 'ablauf.1.s', 'einst.s']) { expect(de[P + k], k).toMatch(/Knie/); expect(en[P + k], k).toMatch(/knee/); }
  expect(de[P + 'bildnote']).toContain('Das Bild zeigt den Fuß im Band und die Beine gestreckt. NASM und ACE nennen auch das Knie im Band.');
  /* Abbruch (X4c-E37): Zeile 3 nennt Fuß oder Knie im Band; die anderen nicht */
  expect(de[P + 'abbruch.3']).toBe('Technikverlust: Du schwingst, ziehst die Schultern hoch, machst ein Hohlkreuz, überstreckst den Nacken, kommst unten nicht mehr in die volle Streckung, dein Griff lässt nach, oder dein Fuß oder Knie verrutscht im Band');
  expect(en[P + 'abbruch.3']).toBe('Loss of technique: you swing, raise your shoulders, arch your lower back, overextend your neck, no longer reach full extension at the bottom, your grip starts to give, or your foot or knee slips in the band');
  for (const i of [1, 2, 4]) expect(de[P + 'abbruch.' + i]).not.toMatch(/Band/);
  /* Name des Abschnitts im englischen Text */
  expect(en['exvis2.ui.achten']).toBe('What to watch'); expect(en['exvis2.ui.einstellung']).toBe('Setup'); expect(en[P + 'abweichung']).toContain('under "What to watch"'); expect(en[P + 'abweichung']).toContain('under "Setup"');
  expect(de[P + 'abweichung']).toContain('unter „Einstellung“');
  /* Griff: Breite nur nach NASM beim Band, keine Griffart für das Band */
  expect(de[P + 'punkt.2.s']).toContain('Griffbreite: NASM nennt beim Band etwas breiter als schulterbreit.'); expect(en[P + 'punkt.2.s']).toContain('Grip width: for the band version NASM says slightly wider than shoulder-width.');
  /* Band wählen (X4c-E35): nur Aussagen der zwei Quellen */
  expect(de[P + 'einst.s']).toContain('NASM sagt: Nimm zu Beginn dickere Bänder (mehr Hilfe). Nimm nach und nach dünnere Bänder, wenn du stärker wirst.'); expect(de[P + 'einst.s']).not.toMatch(/Anfänger|empfehl|Bandstärke/i); expect(en[P + 'einst.s']).toContain('NASM says: use thicker bands (greater assistance) initially. Progressively use thinner bands as strength improves.');
  /* Namen */
  expect(de[P + 'fehler.1.h']).toBe('Körper schwingt'); expect(de[P + 'fehler.2.h']).toBe('Unten nicht ganz gestreckt'); expect(de[P + 'fehler.3.h']).toBe('Nacken überstreckt');
  expect(de[P + 'ph.auf.n']).toBe('Hochziehen'); expect(de[P + 'ph.ab.n']).toBe('Ablassen');
});

test('Fehlbilder behalten ihre Aussage: dieselben drei Posen wie „Klimmzug“, Band folgt dem Fuß', () => {
  for (let i = 0; i < 3; i++) { const p = X.errorPose(name, i), e = bandEnd(p); expect(dist(p.A, X.errorPose(base, i).A)).toBe(0); expect(X.gears.band.anchors(p, BAND())[1].d).toBeLessThan(1e-9); expect(e.y).toBeCloseTo(p.A.y + 7, 9); }
  const f1 = X.errorPose(name, 0); expect(f1.A.x, 'Beine pendeln nach vorn').toBeGreaterThan(f1.S.x + 30);
});

test('Nachtrag X4c-E43 (GB-1 bis GB-6): feste Sätze', () => {
  expect(de[P + 'sub']).toContain('Danach richtet sich die App: Griffart, Haltung und Weg stehen hier wie im Blatt „Klimmzug“ (Obergriff). Das ist eine Zuordnung der App, nicht ein Satz einer Quelle.'); expect(de[P + 'sub']).not.toMatch(/deshalb/);
  expect(en[P + 'sub']).toContain('The app follows this: grip type, posture and path are given here as in the guide for "Klimmzug" (pull-up, overhand grip). This is a mapping made by the app, not a statement of a source.'); expect(en[P + 'sub']).not.toContain('with it');
  expect(de[P + 'ablauf.1.t']).toBe('Hang und Band'); expect(en[P + 'ablauf.1.t']).toBe('Hang and band');
  expect(de[P + 'ablauf.1.s']).toBe('Am Start hängst du mit gestreckten Armen an der Stange. Du greifst sie fest von oben, die Handflächen zeigen von dir weg, die Daumen umschließen sie. Das Band liegt als Schlaufe um die Stange, dein Fuß oder Knie ist in der unteren Schlaufe.');
  expect(en[P + 'ablauf.1.s']).toBe('At the start you hang from the bar with your arms straight. You grasp it firmly from above with your palms facing away from you and your thumbs wrapped around it. The band is looped around the bar, and your foot or knee is in the bottom loop.');
  expect(de[P + 'fehler.2.why']).toContain('an welchem Ende, sagt NASM dort nicht.'); expect(en[P + 'fehler.2.why']).toContain('NASM does not say there at which end.');
  expect(de[P + 'quelle.2']).toContain('(Einleitung und Abschnitt „Assisted Pull-up“)'); expect(en[P + 'quelle.2']).toContain('(introduction and section "Assisted Pull-up")');
  expect(de[P + 'abweichung']).toContain('beschreiben ACE (Übungsbibliothek), NASM und NFPT;'); expect(de[P + 'abweichung']).toContain('aus ACEs Beschreibung des Klimmzugs in der Übungsbibliothek:');
  expect(en[P + 'abweichung']).toContain('ACE (exercise library), NASM and NFPT describe'); expect(en[P + 'abweichung']).toContain("from ACE's description of the pull-up in its exercise library:");
  expect(de[P + 'abweichung']).toContain('Die Anleitung sagt dazu nichts. Schritt 1 unter „Ablauf“ beschreibt nur, wie du am Start hängst, nicht den Weg dorthin.');
  expect(en[P + 'abweichung']).toContain('This guide says nothing about it. Step 1 under "' + en['exvis2.ui.ablauf'] + '" only describes how you hang at the start, not how you get there.');
  expect(de['exvis2.ui.ablauf']).toBe('Ablauf');
});

/* Nachtrag X4c-E43 (GB-8): Ein echtes Band läuft vor dem Körper. Die Mittellinie dringt in keiner Phase und in keinem Fehlbild in den Umriss von Rumpf, Hüfte, Knie, Ober- und Unterschenkel (nah und fern, Breiten des Figurenmodells) ein; ausgenommen die letzten 12 Einheiten vor der Sohle, Arm und Hand. */
function bodyCaps(p) {
  const c = []; for (let i = 0; i < p.sp.length - 1; i++) c.push(['Rumpf', p.sp[i], p.sp[i + 1], 10.5]);
  c.push(['Hüfte', p.H, p.H, 11.5], ['Oberschenkel', p.H, p.K, 7.5], ['Schienbein', p.K, p.A, 5.25], ['Knie', p.K, p.K, 6.4], ['Oberschenkel fern', p.far.H, p.far.K, 7.5], ['Schienbein fern', p.far.K, p.far.A, 5.25]);
  return c;
}
function bandEndGezeichnet(p, g) {   /* unteres Ende so, wie der Baustein es zeichnet: erster Pfad „M x y L x y“ aus X.gears.band.svg */
  const m = /^<path d="M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)"/.exec(X.gears.band.svg(p, g)); expect(m, 'erster Pfad des Bausteins').toBeTruthy();
  return { a: { x: +m[1], y: +m[2] }, e: { x: +m[3], y: +m[4] } };
}
function bandClear(p, opt) {   /* kleinster Abstand der Bandlinie zum Umriss (negativ = dringt ein); Linie aus dem gezeichneten Pfad; opt: Optionen am Baustein (z. B. dx) */
  const { a, e } = bandEndGezeichnet(p, Object.assign({}, BAND(), opt || {})), L = dist(a, e); let m = 1e9;
  for (let t = 0; t <= L - 12; t += .25) { const q = { x: a.x + (e.x - a.x) * t / L, y: a.y + (e.y - a.y) * t / L }; for (const [, u, v, r] of bodyCaps(p)) m = Math.min(m, segd(q, u, v) - r); }
  return m;
}
test('Band gegen Körper (X4c-E43, GB-8): die Bandlinie liegt in allen 41 Phasen und 3 Fehlbildern außerhalb von Rumpf, Hüfte und Beinen; mit dem alten unteren Ende (4 Einheiten weiter hinten) wäre der Test rot', () => {
  let m = 1e9; for (const [tag, p] of poses()) { const c = bandClear(p); expect(c, tag).toBeGreaterThan(0); m = Math.min(m, c); }
  expect(m, 'kleinster Abstand Bandlinie zum Umriss').toBeGreaterThan(.5);   /* gemessen 1,04 */
  let alt = 1e9; for (const [, p] of poses()) alt = Math.min(alt, bandClear(p, { dx: -4 }));
  expect(alt, 'altes unteres Ende (Option dx:-4, Mitte der Sohle): dringt ein').toBeLessThan(0); expect(-alt, 'Eindringtiefe').toBeGreaterThan(0);   /* gemessen -1,14 (Hüfte, Start) */
});
