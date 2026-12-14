/* Übungsdarstellung 2 (BL.exvis2, Paket X1): Motor und Prüfung laut docs/PLAN-EXVIS-2.md, „Automatische Prüfung“. Ohne Browser. */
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
  vm.runInContext(read('src/data/exvis.js'), ctx, { filename: 'exvis.js' });
  vm.runInContext(read('src/data/exvis2.js'), ctx, { filename: 'exvis2.js' });
  for (const f of fs.readdirSync(path.join(ROOT, 'src/data')).filter((x) => /^exvis2\..+\.js$/.test(x)).sort()) vm.runInContext(read('src/data/' + f), ctx, { filename: f });
  return ctx.BL;
}
const BL = env(), X = BL.exvis2;
const de = JSON.parse(read('src/i18n/parts/exvis2.de.json')), en = JSON.parse(read('src/i18n/parts/exvis2.en.json'));
const TEXTE = { de, en };
const RDL = 'Rumänisches Kreuzheben Kurzhantel';
const plain = (x) => JSON.parse(JSON.stringify(x));
/* Kopie des Datensatzes, verändert; Rückgabe der Verstöße. Der Datensatz wird danach zurückgesetzt. */
function mutated(name, fn) {
  const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]);
  try { return X.check(name, TEXTE); } finally { X.data[name] = orig; }
}

test.describe('BL.exvis2: Datensatz und Umschaltung', () => {
  test('Rumänisches Kreuzheben: Prüfung ohne Verstöße (Datensatz, de und en vollständig, Gelenke, Anker, Schwerpunkt, Bildausschnitt, Markierungen, Fehlbilder)', () => {
    expect(X.check(RDL, TEXTE)).toEqual([]);
  });
  test('Muster-Inhalt: 5 Punkte, 4 Schritte, 4 Fehlbilder, 4 Abbruchkriterien (mit Schwindel), 2 Quellen, Abweichung', () => {
    const d = X.data[RDL];
    expect([d.punkte.length, d.ablauf.length, d.fehler.length, d.abbruch.n, d.quellen.length, d.abweichung, d.tiefe]).toEqual([5, 4, 4, 4, 4, true, true]);
    expect(d.abgenommen).toBe(true); expect(d.abnahme).toMatchObject({ datum: '2026-11-12', commit: '0654b19' });
    expect(d.quellen.some((q) => /acefitness\.org/.test(q.url)) && d.quellen.some((q) => /stb\.de/.test(q.url))).toBe(true);
  });
  test('has: abgenommen sichtbar, sonst nur mit Vorschau-Schalter; nicht umgestellte Namen nie', () => {
    expect(X.has(RDL)).toBe(true);                         /* abgenommen: ohne Schalter sichtbar */
    expect(X.has('Beinpresse einbeinig')).toBe(false); X.preview = true; expect(X.has('Beinpresse einbeinig')).toBe(false); X.preview = false;
    X.data[RDL].abgenommen = false; expect(X.has(RDL)).toBe(false);
    X.preview = true; expect(X.has(RDL)).toBe(true); X.preview = false;
    X.data[RDL].abgenommen = true; expect(X.has(RDL)).toBe(true);
  });
  test('Ansichten: Seite, Front und Draufsicht fertig (oben seit X3c2), keine Ansicht mehr geplant; eine unbekannte Ansicht wird gemeldet', () => {
    expect(plain(X.views)).toEqual({ seite: true, front: true, oben: true });
    expect(X.plannedViews).toEqual([]);
    expect(mutated(RDL, (d) => { d.ansicht = 'schraeg'; }).join()).toContain('Ansicht unbekannt');
    expect(mutated(RDL, (d) => { d.geraet.push({ t: 'sitz' }); }).join()).toContain('geplant');
  });
  test('Textschlüssel: de und en gleiche Menge und gleiche Platzhalter; keine Emoji', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
    const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    for (const k of Object.keys(de)) { expect(ph(en[k]), k).toBe(ph(de[k])); expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u); }
    for (const k of X.textKeys(RDL).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  });
});

test.describe('BL.exvis2: Motor', () => {
  const us = Array.from({ length: 21 }, (_, i) => i / 20);
  test('Füße am Boden, Hand an der Hantel, Hantel am Bein in jeder Phase (Abweichung unter 1,5 Einheiten)', () => {
    for (const u of us) {
      const P = X.pose(RDL, u);
      expect(Math.abs(P.A.y + 7 - X.model.FLOOR), 'Fuß u=' + u).toBeLessThan(1.5);
      expect(P.clamp.arm, 'Hand u=' + u).toBeLessThan(1.5);
      const gap = P.G.x - X.model.legFront(P.G.y, P.A, P.K, P.H);
      expect(Math.abs(gap - 6.4), 'Hantel am Bein u=' + u).toBeLessThan(1.5);
      expect(Math.hypot(P.G.x - P.S.x, P.G.y - P.S.y), 'Armlänge u=' + u).toBeCloseTo(62, 0);
    }
  });
  test('Gelenkwinkel in den Grenzen von BL.exvis.limits, Rundung höchstens 5 Grad, Schwerpunkt über dem Schuh', () => {
    const L = BL.exvis.limits;
    for (const u of us) {
      const P = X.pose(RDL, u);
      expect(P.J.knee).toBeGreaterThanOrEqual(L.knee[0]); expect(P.J.knee).toBeLessThanOrEqual(L.knee[1]);
      expect(P.J.hip).toBeGreaterThanOrEqual(L.hip[0]); expect(P.J.hip).toBeLessThanOrEqual(L.hip[1]);
      expect(P.J.sho).toBeGreaterThanOrEqual(L.sho[0]); expect(P.J.sho).toBeLessThanOrEqual(L.sho[1]);
      expect(P.J.elbow).toBeGreaterThanOrEqual(L.elbow[0]); expect(P.J.elbow).toBeLessThanOrEqual(L.elbow[1]);
      expect(Math.abs(P.J.spine)).toBeLessThanOrEqual(5);
      const c = X.model.com(P, X.data[RDL].last);
      expect(c).toBeGreaterThan(-X.model.FOOT.back); expect(c).toBeLessThan(X.model.FOOT.front);
    }
    const E = X.pose(RDL, 1), S = X.pose(RDL, 0);
    expect(Math.round(E.th)).toBe(64); expect(Math.round(E.k)).toBe(18); expect(Math.round(S.k)).toBe(10);
  });
  test('Ellbogen beugbar, ferne Seite getrennt (Hand-IK, ferner Fuß), Verankerung bleibt', () => {
    const P = X.model.pose({ s: 0, k: 10, th: 20, r: 0, n: 0, hand: { x: 170, y: 100 }, far: { leg: { x: -30, lift: 12 }, arm: { a: 40, e: 60 } } });
    expect(P.clamp.arm).toBeLessThan(1.5); expect(Math.hypot(P.G.x - 170, P.G.y - 100)).toBeLessThan(1.5);
    expect(P.J.elbow).toBeGreaterThan(5);
    expect(P.clamp.farLeg).toBeLessThan(1.5); expect(Math.abs(P.far.A.y - (X.model.FLOOR - 7 - 12))).toBeLessThan(1.5);
    expect(Math.round(P.far.e)).toBe(60); expect(Number.isFinite(P.J.farKnee)).toBe(true);
    const Q = X.model.pose({ s: 0, k: 10, th: 0, r: 0, n: 0, a: 30, e: 90 });
    expect(Math.round(Q.J.elbow)).toBe(90); expect(Math.hypot(Q.W.x - Q.E.x, Q.W.y - Q.E.y)).toBeCloseTo(25, 0);
  });
  test('Fehlbilder weichen vom richtigen Bild messbar ab (mindestens 10 Grad) und bleiben im Gelenkbereich', () => {
    const d = X.data[RDL];
    d.fehler.forEach((e, i) => {
      const P = X.errorPose(RDL, i), R = X.pose(RDL, e.ref);
      const v = { a: (p) => p.a, r: (p) => p.r, k: (p) => p.k, th: (p) => p.th }[e.gelenk];
      expect(Math.abs(v(P) - v(R)), 'Fehlbild ' + (i + 1)).toBeGreaterThanOrEqual(10);
    });
  });
  test('Markierungen: im Bild, Mittelpunkte mindestens 18 Einheiten auseinander, in 21 Phasen', () => {
    let min = Infinity;
    for (const u of us) {
      const P = X.pose(RDL, u), m = X.data[RDL].punkte.map((p) => X.draw.markPts(P, p.ort).to);
      m.forEach((a) => { expect(a.x).toBeGreaterThan(20 + 9); expect(a.x).toBeLessThan(280 - 9); expect(a.y).toBeGreaterThan(2 + 9); expect(a.y).toBeLessThan(214 - 9); });
      for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) min = Math.min(min, Math.hypot(m[i].x - m[j].x, m[i].y - m[j].y));
    }
    expect(min).toBeGreaterThanOrEqual(18);
  });
});

test.describe('BL.exvis2: die Prüfung schlägt an, wenn etwas nicht stimmt', () => {
  test('Rundrücken in richtiger Pose', () => { expect(mutated(RDL, (d) => { d.keys[1].p.r = 12; }).join()).toContain('Wirbelsäulenrundung'); });
  test('Gelenk außerhalb der Grenzen (Knie)', () => { expect(mutated(RDL, (d) => { d.keys[1].p.k = 170; d.keys[1].p.s = 0; }).join()).toContain('Knie'); });
  test('Schwerpunkt nicht über der Standfläche', () => { expect(mutated(RDL, (d) => { d.last = 3; d.keys[1].p.a = 60; }).join()).toContain('Schwerpunkt'); });
  test('Hantel nicht am Bein', () => { expect(mutated(RDL, (d) => { d.keys[1].p.a = 20; }).join()).toContain('Hantel am Bein'); });
  test('Hand erreicht die Hantel nicht (IK)', () => { expect(mutated(RDL, (d) => { d.keys[1].p.hand = { x: 300, y: 10 }; }).join()).toContain('Hand erreicht'); });
  test('Markierungen überdecken sich', () => { expect(mutated(RDL, (d) => { d.punkte[1].ort = JSON.parse(JSON.stringify(d.punkte[2].ort)); }).join()).toContain('überdecken'); });
  test('Markierung außerhalb des Bildes', () => { expect(mutated(RDL, (d) => { d.punkte[0].ort = { j: 'G', von: [0, 0], nach: [200, 0] }; }).join()).toContain('Bildausschnitt'); });
  test('Fehlbild gleicht der richtigen Pose', () => { expect(mutated(RDL, (d) => { d.fehler[1].pose = { s: -3, k: 18, th: 64, r: 0, n: 0 }; }).join()).toContain('weicht im Gelenk'); });
  test('Datensatz unvollständig: Quellen, Punkte, Abbruch, Fachorganisation, Text', () => {
    expect(mutated(RDL, (d) => { d.quellen.splice(1); }).join()).toContain('quellen: mindestens 2');
    expect(mutated(RDL, (d) => { d.quellen.forEach((q) => { q.org = false; }); }).join()).toContain('Fachorganisation');
    expect(mutated(RDL, (d) => { d.punkte = d.punkte.slice(0, 2); }).join()).toContain('punkte');
    expect(mutated(RDL, (d) => { d.abbruch = { n: 0 }; }).join()).toContain('abbruch');
    expect(mutated(RDL, (d) => { d.quellen[0].url = 'http://x'; }).join()).toContain('https');
    const saved = en['exvis2.rdl.fehler.2.fix']; delete en['exvis2.rdl.fehler.2.fix'];
    try { expect(X.check(RDL, TEXTE).join()).toContain('Text fehlt (en): exvis2.rdl.fehler.2.fix'); } finally { en['exvis2.rdl.fehler.2.fix'] = saved; }
  });
});

test.describe('BL.exvis2: Belege und Entscheidungen der Planung (12.11.)', () => {
  test('jede Aussage hat einen Beleg; fehlender, ungültiger und überzähliger Beleg werden gemeldet', () => {
    const d = X.data[RDL];
    expect(X.belegIds(d).length).toBe(5 + 4 + 1 + 4 + 4 + 1);
    expect(mutated(RDL, (x) => { delete x.belege['punkt.3']; }).join()).toContain('Beleg fehlt: punkt.3');
    expect(mutated(RDL, (x) => { x.belege['tiefe'] = [5]; }).join()).toContain('Beleg ungültig: tiefe');
    expect(mutated(RDL, (x) => { x.belege['punkt.1'] = 'regel'; }).join()).toContain('nur für Abbruchkriterien');
    expect(mutated(RDL, (x) => { x.belege['punkt.9'] = [0]; }).join()).toContain('Beleg ohne Aussage');
    expect(mutated(RDL, (x) => { x.belege['punkt.1'] = 'bild'; }).join()).toBe('');
  });
  test('Texte: Schwindel, 45 Grad für den Anfang, Abweichung Tiefe; keine ungedeckten Aussagen mehr', () => {
    expect(de['exvis2.rdl.abbruch.4']).toBe('Schwindel');
    expect(de['exvis2.rdl.tiefe.s']).toContain('etwa 45 Grad Neigung');
    expect(de['exvis2.rdl.fehler.2.fix']).not.toMatch(/fast gestreckt/);
    expect(en['exvis2.rdl.fehler.2.fix']).not.toMatch(/almost straight/);
    expect(X.data[RDL].hinweis).toBe('person');
    expect(de['exvis2.rdl.abweichung']).toMatch(/45 Grad als leichtere Variante/);
    expect(en['exvis2.rdl.abweichung']).toMatch(/45 degrees as an easier option/);
    const alle = Object.entries(de).filter(([k]) => k.startsWith('exvis2.rdl.')).map(([, v]) => v).join(' ');
    for (const w of ['2 bis 3 Sekunden', 'über der Fußmitte', 'Tiefer bringt nichts', 'Fußspitzen', 'von selbst', 'Die Beinbeuger arbeiten kaum', 'staucht', 'Bandscheiben']) expect(alle).not.toContain(w);
    expect(de['exvis2.rdl.ablauf.2.a']).toContain('Langsam und kontrolliert');
    expect(de['exvis2.rdl.punkt.5.s']).toContain('Kinn leicht zurücknehmen.');
    expect(de['exvis2.rdl.abbruch.note']).toContain('Bei Rückenproblemen den Bewegungsumfang verkleinern.');
  });
});

test.describe('BL.exvis2: Anzeige und Einzelbild', () => {
  test('html: alle Abschnitte in der Reihenfolge des Plans, Hinweiszeile, Quellenlinks, Steuerung mit Namen', () => {
    X.setTexts(de);
    const h = X.html(RDL, { grp: 'Beine' }, { Beinbeuger: 1, Gesäß: 1, 'Unterer Rücken': 0.5 });
    const order = ['class="xv2-sub"', 'class="xv2-stage"', 'class="xv2-vals"', 'class="xv2-key"', '>Darauf achten<', '>Ablauf<', '>Wie tief?<', '>Häufige Fehler<', '>Sofort abbrechen bei<', '<details class="xv2-src"', 'class="xv2-hint"'].map((s) => h.indexOf(s));
    expect(order.every((i) => i > 0)).toBe(true); expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(h).toContain('role="img"'); expect(h).toContain('data-x2="play"'); expect(h).toContain('type="range"'); expect(h).toContain('aria-label="Bewegung von Start bis tiefster Punkt"');
    expect(h).toContain('Schema mit Durchschnittsmaßen. Ersetzt keine Einweisung durch eine Fachperson. Bei Schmerzen abbrechen.');
    expect((h.match(/rel="noopener noreferrer"/g) || []).length).toBe(4);
    expect(X.css + X.frameSvg(RDL, 1, { marks: true })).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);          /* keine festen Farben, nur Tokens */
    expect(h).not.toContain('Vorher und nachher');
    expect(X.html(RDL, {}, {}, {})).toContain('Kniebeuge statt Hüftbeuge');
    X.setTexts({});
  });
  test('frameSvg: Einzelbild für Tests, mit Fehlbild-Variante', () => {
    const a = X.frameSvg(RDL, 0.5, { marks: true, trace: true }), b = X.frameSvg(RDL, 0, { fehler: 0 });
    expect(a).toContain('<svg'); expect(a).toContain('x2-mk'); expect(a).toContain('x2-trace'); expect(b).toContain('x2-gbad');
    expect(a).not.toBe(X.frameSvg(RDL, 1, { marks: true, trace: true }));
  });
  test('exvis.js bleibt unverändert und BL.exvis ist weiter vollständig', () => {
    expect(BL.exvis.names.length).toBe(50); expect(typeof BL.exvis.html).toBe('function');
  });
});
