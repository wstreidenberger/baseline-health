/* Übungsdarstellung 2, Paket X3a: Prüfung nach docs/PLAN-EXVIS-2.md („Automatische Prüfung“) für jede X3a-Übung. Ohne Browser. */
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
const BL = env(), X = BL.exvis2;
const de = JSON.parse(read('src/i18n/parts/exvis2.de.json')), en = JSON.parse(read('src/i18n/parts/exvis2.en.json'));
const TEXTE = { de, en };
/* Übungen von X3a, die fertig im Datensatz stehen (die Liste wächst mit dem Fortschritt; docs/design-2.0/FORTSCHRITT-EXVIS2.md) */
const NAMES = ['Liegestütze', 'Kurzhantel Bankdrücken', 'Kurzhantel Schrägbankdrücken'].filter((n) => X.data[n]);
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(name, fn) {
  const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]);
  try { return X.check(name, TEXTE); } finally { X.data[name] = orig; }
}
const us = Array.from({ length: 21 }, (_, i) => i / 20);

test('X3a: alle drei Übungen vorhanden und freigegeben (Nachprüfung Opus, Commit 14b7ec0): ohne Vorschau-Schalter sichtbar, Abnahmevermerk gesetzt', () => {
  expect(NAMES.length).toBe(3);
  for (const n of NAMES) { expect(X.data[n].abgenommen).toBe(true); expect(X.data[n].abnahme).toContain('14b7ec0'); expect(X.has(n)).toBe(true); }
  X.data[NAMES[0]].abgenommen = false; expect(X.has(NAMES[0])).toBe(false); X.data[NAMES[0]].abgenommen = true;   /* ohne Freigabe weiter unsichtbar */
});

for (const name of NAMES) {
  test.describe('X3a ' + name, () => {
    const d = X.data[name];
    test('Prüfung ohne Verstöße (Datensatz, Belege, de und en, Gelenke, Anker, Schwerpunkt, Bildausschnitt, Markierungen, Fehlbilder)', () => { expect(X.check(name, TEXTE)).toEqual([]); });
    test('Umfang: 3 bis 5 Punkte, 3 bis 5 Schritte, 2 bis 4 Fehlbilder, Abbruch mit Schwindel, 2 Quellen mit Fachorganisation, abgenommen ist boolesch', () => {
      expect(d.punkte.length).toBeGreaterThanOrEqual(3); expect(d.punkte.length).toBeLessThanOrEqual(5);
      expect(d.ablauf.length).toBeGreaterThanOrEqual(3); expect(d.ablauf.length).toBeLessThanOrEqual(5);
      expect(d.fehler.length).toBeGreaterThanOrEqual(2); expect(d.fehler.length).toBeLessThanOrEqual(4);
      expect(d.quellen.length).toBeGreaterThanOrEqual(2); expect(d.quellen.some((q) => q.org)).toBe(true);
      const ab = []; for (let i = 1; i <= d.abbruch.n; i++) ab.push(de[d.texte + '.abbruch.' + i]);
      expect(ab.join(' ')).toMatch(/Schmerz/); expect(ab.join(' ')).toMatch(/Taubheit/); expect(ab.join(' ')).toMatch(/Schwindel/); expect(ab.join(' ')).toMatch(/Technikverlust|Rücken/);
      expect(typeof d.abgenommen).toBe('boolean'); expect(['person', 'geraet']).toContain(d.hinweis);
    });
    test('Textschlüssel de und en vollständig, gleiche Platzhalter, keine Emoji; Belege für jede Aussage', () => {
      for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
      expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
      for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
    });
    test('Gelenke in den Grenzen, Wirbelsäule in „richtig“-Posen höchstens 5 Grad, in 21 Phasen', () => {
      const L = BL.exvis.limits;
      for (const u of us) {
        const P = X.pose(name, u);
        for (const [n, v, r] of [['Knie', P.J.knee, L.knee], ['Hüfte', P.J.hip, L.hip], ['Schulter', P.J.sho, L.sho], ['Ellbogen', P.J.elbow, L.elbow], ['Knie fern', P.J.farKnee, L.knee], ['Ellbogen fern', P.J.farElbow, L.elbow]]) {
          expect(v, n + ' u=' + u).toBeGreaterThanOrEqual(r[0]); expect(v, n + ' u=' + u).toBeLessThanOrEqual(r[1]);
        }
        expect(Math.abs(P.J.spine), 'Rundung u=' + u).toBeLessThanOrEqual(5);
        expect(P.clamp.arm).toBeLessThan(1.5); expect(P.clamp.farLeg).toBeLessThan(1.5); expect(P.clamp.farArm).toBeLessThan(1.5);
      }
    });
    test('Verankerung: Anker aller Gerätebausteine unter 1,5 Einheiten in 21 Phasen', () => {
      for (const u of us) {
        const P = X.pose(name, u);
        for (const g of d.geraet) for (const a of (X.gears[g.t].anchors ? X.gears[g.t].anchors(P, g) : [])) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);
      }
    });
    test('Schwerpunkt über der Standfläche (frei stehende Übungen)', () => {
      if (d.stand !== 'frei' && d.stand !== 'spreiz') return;
      for (const u of us) { const c = X.model.com(X.pose(name, u), d.last); expect(c, 'u=' + u).toBeLessThan(X.model.FOOT.front); expect(c, 'u=' + u).toBeGreaterThan(d.stand === 'frei' ? -X.model.FOOT.back : -70); }
    });
    test('Fehlbilder weichen messbar ab (10 Grad oder 8 Einheiten) und liegen im Bild', () => {
      expect(X.check(name, TEXTE).filter((v) => /^Fehlbild/.test(v))).toEqual([]);
      d.fehler.forEach((e, i) => { expect(e.ref).toBeGreaterThanOrEqual(0); expect(e.ref).toBeLessThanOrEqual(1); expect(e.mark, 'Markierung Fehlbild ' + (i + 1)).toBeTruthy(); });
    });
    test('Markierungen: im Bild, Mittelpunkte mindestens 18 Einheiten auseinander', () => {
      for (const u of us) {
        const P = X.pose(name, u), m = d.punkte.map((p) => X.draw.markPts(P, p.ort).to);
        const vb = d.vb || [20, 2, 260, 212];
        m.forEach((a) => { expect(a.x).toBeGreaterThan(vb[0] + 9); expect(a.x).toBeLessThan(vb[0] + vb[2] - 9); expect(a.y).toBeGreaterThan(vb[1] + 9); expect(a.y).toBeLessThan(vb[1] + vb[3] - 9); });
        for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) expect(Math.hypot(m[i].x - m[j].x, m[i].y - m[j].y), 'u=' + u).toBeGreaterThanOrEqual(18);
      }
    });
    test('Abspielen: Phasenname passt zur Bewegungsrichtung (steigendes u = steigt, fallendes u = Gegenteil)', () => {
      expect(['ab', 'auf']).toContain(d.steigt);
      const opp = d.steigt === 'ab' ? 'auf' : 'ab', T = d.takt, sum = T[0] + T[1] + T[2] + T[3];
      let prev = null, up = 0, down = 0;
      for (let t = 0; t < sum; t += 20) {
        const r = X.playAt(d, t);
        if (prev) {
          if (r.u - prev.u > 1e-6 && r.u < 1) { up++; expect(r.k, 't=' + t).toBe(d.steigt); }
          if (r.u - prev.u < -1e-6 && r.u > 0) { down++; expect(r.k, 't=' + t).toBe(opp); }
        }
        prev = r;
      }
      expect(up).toBeGreaterThan(10); expect(down).toBeGreaterThan(10);
      expect(X.playAt(d, T[0] + 10).k).toBe(d.phasen.lauf[1]);
      expect(X.playAt(d, sum - 10)).toEqual({ u: 0, k: d.phasen.lauf[3] });
    });
    test('Abspielen: vertauschte Phasennamen schlagen in der Prüfung an', () => {
      expect(mutated(name, (x) => { x.phasen.lauf = [x.phasen.lauf[2], x.phasen.lauf[1], x.phasen.lauf[0], x.phasen.lauf[3]]; }).join()).toContain('phasen.lauf passt nicht zu steigt');
    });
    test('Markierungen: jede nennt ein Ziel, die Linienspitze liegt unter 12 Einheiten davon entfernt (21 Phasen)', () => {
      for (const p of d.punkte) expect(typeof p.ort.ziel, 'ziel fehlt').toBe('string');
      for (const u of us) {
        const P = X.pose(name, u);
        d.punkte.forEach((p, i) => {
          const q = X.util.jointPt(P, p.ort.ziel), tip = X.draw.markPts(P, p.ort).from;
          expect(q, 'Ziel ' + p.ort.ziel).toBeTruthy();
          expect(Math.hypot(tip.x - q.x, tip.y - q.y), 'Markierung ' + (i + 1) + ' u=' + u).toBeLessThan(p.ort.tol || 12);
        });
      }
      expect(mutated(name, (x) => { x.punkte[0].ort.ziel = 'far.A'; delete x.punkte[0].ort.tol; }).join()).toContain('zeigt nicht auf ihr Ziel');
    });
    test('gespreizter Stand: Anteil des vorderen Beins (Hebelregel über die Knöchel) mindestens 50 Prozent, am tiefsten Punkt mindestens vornAnteil', () => {
      if (d.stand !== 'spreiz') return;
      for (const u of us) {
        const P = X.pose(name, u), c = X.model.com(P, d.last), rx = P.far.A.x - X.model.AX, sh = (c - rx) / (0 - rx);
        expect(sh, 'u=' + u).toBeGreaterThanOrEqual(u === 1 && d.vornAnteil ? d.vornAnteil : .5);
      }
      expect(mutated(name, (x) => { x.vornAnteil = .95; }).join()).toContain('Anteil des vorderen Beins');
    });
    test('Bewegung senkrecht: waagerechter Hüftweg höchstens 3 Einheiten (Datensätze mit senkrecht:true)', () => {
      if (!d.senkrecht) return;
      const xs = us.map((u) => X.pose(name, u).H.x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(3);
      expect(mutated(name, (x) => { x.keys[0].p.s = 0; x.keys[0].p.k = 90; x.keys.splice(1, x.keys.length - 2); }).join()).toContain('Hüfte wandert waagerecht');
    });
    test('die Prüfung schlägt an: fehlender Beleg, ungültiger Beleg, fehlender Text, Fehlbild gleicht der richtigen Pose', () => {
      expect(mutated(name, (x) => { delete x.belege['punkt.1']; }).join()).toContain('Beleg fehlt: punkt.1');
      expect(mutated(name, (x) => { x.belege['tiefe'] = [99]; }).join()).toContain('Beleg ungültig');
      expect(mutated(name, (x) => { x.fehler[0].pose = plain(X.params(name, x.fehler[0].ref)); }).join()).toContain('weicht im Gelenk');
      const k = d.texte + '.fehler.1.why', saved = en[k]; delete en[k];
      try { expect(X.check(name, TEXTE).join()).toContain('Text fehlt (en): ' + k); } finally { en[k] = saved; }
    });
  });
}

test('Motor-Zusätze X3a: Pose-Parameter ox verschiebt nur waagerecht; Bestand ohne ox unverändert', () => {
  const p = { s: 3, k: 10, th: 20, r: 0, n: 0 }, a = X.model.pose(p), b = X.model.pose({ ...p, ox: 30 });
  expect(b.A.x - a.A.x).toBeCloseTo(30, 6); expect(b.S.x - a.S.x).toBeCloseTo(30, 6); expect(b.S.y).toBeCloseTo(a.S.y, 6); expect(b.J.hip).toBeCloseTo(a.J.hip, 6);
});
test('Motor-Zusätze X3a: Körperlinie ab Knöchel (Stütz), Gelenkwert Hdev, Feld variante braucht Beleg und Text', () => {
  const svg = X.frameSvg('Liegestütze', 0, {});
  expect(svg).toContain('x2-gok');
  const P = X.pose('Liegestütze', 0), q = X.errorPose('Liegestütze', 0), r = X.errorPose('Liegestütze', 1);
  const dev = (Q) => { const ax = Q.S.x - Q.A.x, ay = Q.S.y - Q.A.y, L = Math.hypot(ax, ay); return ((Q.H.x - Q.A.x) * ay - (Q.H.y - Q.A.y) * ax) / L; };
  expect(Math.abs(dev(P))).toBeLessThan(1); expect(dev(q)).toBeLessThan(-8); expect(dev(r)).toBeGreaterThan(8);
  expect(X.textKeys('Liegestütze')).toContain('exvis2.pushup.variante');
  expect(X.belegIds(X.data['Liegestütze'])).toContain('variante');
});

test('Stütz: Zehen und Hände am Boden, Hüfte auf der Linie Knöchel-Schulter in allen Phasen; die Prüfung schlägt bei Verstoß an', () => {
  const name = 'Liegestütze', d = X.data[name];
  for (const u of us) {
    const P = X.pose(name, u);
    expect(Math.abs(X.util.shoeLow(P.A, P.fr) - X.model.FLOOR), 'Zehen u=' + u).toBeLessThan(1.5);
    expect(Math.abs(P.G.y - (X.model.FLOOR - 3)), 'Hand u=' + u).toBeLessThan(1.5);
    expect(P.clamp.arm, 'Hand erreicht den Boden u=' + u).toBeLessThan(1.5);
    const ax = P.S.x - P.A.x, ay = P.S.y - P.A.y, L = Math.hypot(ax, ay);
    expect(Math.abs(((P.H.x - P.A.x) * ay - (P.H.y - P.A.y) * ax) / L), 'Hüfte u=' + u).toBeLessThan(1);
    expect(P.G.x, 'Hände unter den Schultern: Abstand u=' + u).toBeLessThan(P.S.x + 8);
  }
  expect(Math.abs(X.pose(name, 0).G.x - X.pose(name, 0).S.x), 'Hände unter den Schultern oben').toBeLessThan(2);
  expect(mutated(name, (x) => { x.keys[0].p.lift = 0; x.keys[1].p.lift = 0; }).join()).toContain('Zehen am Boden');
  expect(mutated(name, (x) => { x.keys[1].p.hand = { x: 186, y: 190 }; }).join()).toContain('Hand am Boden');
  expect(mutated(name, (x) => { x.keys[1].p.hand = { x: 120, y: 202 }; }).join()).toMatch(/Hand erreicht den Boden|Hand erreicht den Griff nicht/);
});

test('Rückenlage auf der Bank: Gesäß, Rücken, Schultern und Kopf liegen in allen Phasen auf (Abweichung unter 1,5), Füße am Boden; die Prüfung schlägt bei Verstoß an, im Fehlbild gilt die Auflage nicht', () => {
  for (const name of ['Kurzhantel Bankdrücken', 'Kurzhantel Schrägbankdrücken'].filter((n) => X.data[n])) {
    const d = X.data[name], bench = d.geraet.find((g) => g.t === 'bank_schraeg');
    expect(bench.kontakt.map((c) => c.pt)).toEqual(expect.arrayContaining(['H', 'S', 'HD']));
    for (const u of us) {
      const P = X.pose(name, u);
      const an = X.gears.bank_schraeg.anchors(P, bench);
      expect(an.length).toBeGreaterThanOrEqual(4);
      for (const a of an) expect(a.d, name + ' ' + a.n + ' u=' + u).toBeLessThan(1.5);
      expect(Math.abs(X.util.shoeLow(P.A, P.fr) - X.model.FLOOR), 'Fuß u=' + u).toBeLessThan(1.5);
      expect(P.clamp.arm).toBeLessThan(1.5);
      expect(Math.abs(P.J.elbow - (180 - P.a)), 'Unterarm senkrecht u=' + u).toBeLessThan(.01);
    }
    expect(mutated(name, (x) => { x.keys[0].p.k = 81; x.keys[1].p.k = 81; }).join()).toMatch(/Gesäß auf (der Bank|dem Sitz): Abweichung/);
    expect(mutated(name, (x) => { x.geraet.find((g) => g.t === 'bank_schraeg').h += 6; }).join()).toMatch(/(Bank|Sitz|Lehne): Abweichung/);
    const Pe = X.errorPose(name, 0);   /* Fehlbild 1 hebt Gesäß ab: ohne frei verletzt es die Auflage, mit frei wird sie nicht geprüft */
    expect(Math.max(...X.gears.bank_schraeg.anchors(Pe, bench).map((a) => a.d))).toBeGreaterThan(1.5);
    expect(X.gears.bank_schraeg.anchors(Pe, bench, { frei: true })).toEqual([]);
    expect(X.check(name, TEXTE).filter((v) => /^Fehlbild/.test(v))).toEqual([]);
  }
});

/* Abnahme X3a B-1, S-2, P-1: Lage der Hantel am tiefsten Punkt (Abstand zur Schulter entlang des Rumpfs, fußwärts; Höhe über der Brustoberfläche) */
function lage(P) {
  const L = Math.hypot(P.H.x - P.S.x, P.H.y - P.S.y), t = { x: (P.H.x - P.S.x) / L, y: (P.H.y - P.S.y) / L }, n = { x: t.y, y: -t.x };
  const d = (Q) => ({ f: (Q.x - P.S.x) * t.x + (Q.y - P.S.y) * t.y, h: (Q.x - P.S.x) * n.x + (Q.y - P.S.y) * n.y - 10.5 });
  return { hantel: d(P.G), ellbogen: d(P.E), L };
}
const LAGE = { 'Kurzhantel Bankdrücken': { f: [15, 20], ef: [0, .5] }, 'Kurzhantel Schrägbankdrücken': { f: [2, 8], ef: [0, .57] } };
for (const name of Object.keys(LAGE).filter((n) => X.data[n])) {
  test('Lage der Hantel unten ' + name + ': fußwärts der Schulter im Bereich, 0 bis 8 Einheiten über der Brustoberfläche, Ellbogen nicht auf Höhe der unteren Rippen; oben über der Schulter', () => {
    const l = lage(X.pose(name, 1)), r = LAGE[name], d = X.data[name];
    expect(l.hantel.f, 'Hantel fußwärts').toBeGreaterThanOrEqual(r.f[0]); expect(l.hantel.f, 'Hantel fußwärts').toBeLessThanOrEqual(r.f[1]);
    expect(l.hantel.h, 'Hantel über der Brust').toBeGreaterThanOrEqual(0); expect(l.hantel.h, 'Hantel über der Brust').toBeLessThanOrEqual(8);
    expect(l.ellbogen.f / l.L, 'Ellbogen im Rumpfdrittel').toBeLessThanOrEqual(r.ef[1]);
    { const P0 = X.pose(name, 0); expect(Math.abs(P0.G.x - P0.S.x), 'oben über der Schulter').toBeLessThanOrEqual(6); expect(P0.G.y, 'oben höher als die Schulter').toBeLessThan(P0.S.y - 40); }
    for (const u of us) expect(lage(X.pose(name, u)).hantel.f, 'Weg der Hantel u=' + u).toBeLessThanOrEqual(r.f[1] + 1);   /* kein Ausschwingen nach außen */
    expect(d.bildnote).toBe(true);
    for (const k of ['exvis2.dbpress.bildnote', 'exvis2.dbincline.bildnote']) { expect(de[k]).toMatch(/Ellbogen schräg nach außen/); expect(en[k]).toMatch(/elbows point diagonally outwards/); }
  });
  test('Gegenprobe ' + name + ': mit der alten Pose (Oberarm in voller Länge) liegt die Hantel außerhalb des Bereichs', () => {
    const d = X.data[name], p = JSON.parse(JSON.stringify(d.keys[1].p)); p.uk = 1;
    if (name === 'Kurzhantel Bankdrücken') { p.a = 60; p.e = 120; } else { p.a = 30; p.e = 150; }
    const l = lage(X.model.pose(p)), r = LAGE[name];
    expect(l.hantel.f > r.f[1] || l.hantel.f < r.f[0] || l.ellbogen.f / l.L > r.ef[1]).toBe(true);
  });
}
test('Motor-Zusatz X3a-Fix: Pose-Parameter uk (Oberarm waagerecht verkürzt); Vorgabe 1 ändert nichts, Unterarm bleibt senkrecht', () => {
  const p = { ox: 60, s: 8, k: 96, th: -90, r: 0, n: 0, a: 60, e: 120 }, a = X.model.pose(p), b = X.model.pose({ ...p, uk: 1 }), c = X.model.pose({ ...p, uk: .5 });
  expect(b.E).toEqual(a.E); expect(b.G).toEqual(a.G);
  expect(c.E.y).toBeCloseTo(a.E.y, 6); expect(c.E.x - c.S.x).toBeCloseTo((a.E.x - a.S.x) * .5, 6);
  expect(c.G.x).toBeCloseTo(c.E.x, 6); expect(c.W.x).toBeCloseTo(c.E.x, 6);
});
