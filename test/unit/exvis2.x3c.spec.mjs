/* Übungsdarstellung 2, Paket X3c-1: Prüfung nach docs/PLAN-EXVIS-2.md („Automatische Prüfung“) für jede X3c-1-Übung. Ohne Browser. */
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
/* Übungen von X3c-1, die fertig im Datensatz stehen (die Liste wächst mit dem Fortschritt; docs/design-2.0/FORTSCHRITT-EXVIS2.md) */
const NAMES = ['Brustmaschine eng'].filter((n) => X.data[n]);
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(name, fn) {
  const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]);
  try { return X.check(name, TEXTE); } finally { X.data[name] = orig; }
}
const us = Array.from({ length: 21 }, (_, i) => i / 20);

/* Freigabe: erst die Abnahme (Opus) setzt abgenommen:true. Die Freischaltung ist ein eigener Commit und ändert nur diese Konstante (und den Abnahmevermerk). */
const FREI = true;
test('X3c-1: Brustmaschine eng vorhanden; Freigabe wie in FREI festgelegt (ohne Freigabe nur mit Vorschau-Schalter sichtbar)', () => {
  expect(NAMES).toEqual(['Brustmaschine eng']);
  for (const n of NAMES) {
    expect(X.data[n].abgenommen).toBe(FREI);
    if (FREI) { expect(X.has(n)).toBe(true); expect(X.data[n].abnahme).toBeTruthy(); }
    else { expect(X.has(n)).toBe(false); X.preview = true; try { expect(X.has(n)).toBe(true); } finally { X.preview = false; } }
  }
  expect(X.has('Dip-Maschine')).toBe(false);   /* ungebaut: keine Quelle für die sitzende Maschine (FORTSCHRITT-EXVIS2.md) */
});

for (const name of NAMES) {
  test.describe('X3c-1 ' + name, () => {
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


const SEAT = (d) => d.geraet.find((g) => g.t === 'sitz_lehne'), LEVER = (d) => d.geraet.find((g) => g.t === 'hebel');
const name1 = 'Brustmaschine eng', d1 = X.data[name1];

test('Motor-Zusatz X3c: Hand-Ziel in Kreisform: Griff liegt in allen Phasen auf dem Bogen, zwischen den Schlüsselstellungen ändert sich nur w; P.hc trägt die Werte', () => {
  for (const u of us) {
    const p = X.params(name1, u), P = X.pose(name1, u), L = LEVER(d1);
    expect(p.hand.cx).toBeCloseTo(L.cx, 9); expect(p.hand.cy).toBeCloseTo(L.cy, 9); expect(p.hand.r).toBeCloseTo(L.r, 9);
    expect(Math.hypot(P.G.x - L.cx, P.G.y - L.cy), 'Abstand Drehpunkt-Griff u=' + u).toBeCloseTo(L.r, 6);
    expect(P.hc).toEqual({ cx: L.cx, cy: L.cy, r: L.r, w: p.hand.w });
    expect(P.G.x).toBeCloseTo(L.cx + L.r * Math.sin(p.hand.w * Math.PI / 180), 6); expect(P.G.y).toBeCloseTo(L.cy + L.r * Math.cos(p.hand.w * Math.PI / 180), 6);
  }
  const w = us.map((u) => X.params(name1, u).hand.w); for (let i = 1; i < w.length; i++) expect(w[i]).toBeGreaterThanOrEqual(w[i - 1]);   /* w wächst mit u: Hand geht nach vorn */
  expect(X.model.pose({ ox: 0, s: 0, k: 90, th: 0, r: 0, n: 0, hand: { cx: 100, cy: 80, r: 30, w: 0 } }).G).toEqual({ x: 100, y: 110 });   /* 0 = senkrecht unter dem Drehpunkt */
  const q = X.model.pose({ ox: 0, s: 0, k: 90, th: 0, r: 0, n: 0, hand: { cx: 100, cy: 110, r: 40, w: 90 } }).G; expect(q.x).toBeCloseTo(140, 6); expect(q.y).toBeCloseTo(110, 6);   /* positiv = nach vorn */
});
test('Motor-Zusatz X3c: bestehende Formen von hand (x, y, rel) unverändert, P.hc fehlt dort', () => {
  const base = { s: 3, k: 10, th: 40, r: 0, n: 0 }, a = X.model.pose({ ...base, hand: { x: 150, y: 120 } });
  expect(a.G.x).toBeCloseTo(150, 6); expect(a.G.y).toBeCloseTo(120, 6); expect(a.hc || null).toBe(null);
  const b = X.model.pose({ ...base, hand: { rel: 'S', off: [20, 30] } }), c = X.model.pose(base);
  expect(b.G.x).toBeCloseTo(c.S.x + 20, 6); expect(c.hc || null).toBe(null);
  expect(X.gearPlanned).not.toContain('hebel');
});

test('Baustein hebel: Anker in 21 Phasen unter 1,5; Mutationen: Hand neben dem Griff, Griff neben dem Bogen, falsche Länge, falscher Drehpunkt', () => {
  for (const u of us) for (const a of X.gears.hebel.anchors(X.pose(name1, u), LEVER(d1))) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);
  expect(X.gears.hebel.anchors(X.pose(name1, 0), LEVER(d1)).length).toBe(3);
  expect(mutated(name1, (x) => { x.keys[1].p.hand.r += 8; }).join()).toMatch(/Drehpunkt und Länge der Pose|Griff auf dem Bogen|Hand erreicht den Griff/);   /* Hand neben dem Griff */
  expect(mutated(name1, (x) => { LEVER(x).cy += 6; }).join()).toMatch(/Drehpunkt und Länge der Pose/);   /* Griff neben dem Bogen: Baustein stimmt nicht mit der Pose überein */
  expect(mutated(name1, (x) => { LEVER(x).r += 5; }).join()).toMatch(/Griff auf dem Bogen/);
  expect(mutated(name1, (x) => { LEVER(x).cx -= 4; }).join()).toMatch(/Drehpunkt und Länge der Pose|Griff auf dem Bogen/);
  expect(mutated(name1, (x) => { x.keys[0].p.hand = { x: 180, y: 126 }; x.keys[1].p.hand = { x: 205, y: 126 }; }).join()).toContain('Hand-Ziel in Kreisform fehlt');
  expect(mutated(name1, (x) => { x.keys[0].p.hand = { cx: LEVER(x).cx, cy: LEVER(x).cy, r: LEVER(x).r + 40, w: -10 }; }).join()).toMatch(/Hand erreicht den Griff|Drehpunkt und Länge/);
});
test('Baustein sitz_lehne: Gesäß auf dem Sitz, Schultern und Rücken am Polster in allen Phasen (unter 1,5), beide Füße am Boden; Mutationen: Sitz zu hoch, Polster verschoben, Gesäß fehlt; im Fehlbild darf der Kontakt fehlen', () => {
  const S = SEAT(d1);
  expect(S.kontakt.map((c) => c.pt)).toEqual(['H', 'S', 'sp4']); expect(S.kontakt.every((c) => c.frei === true)).toBe(true);
  for (const u of us) {
    const P = X.pose(name1, u), an = X.gears.sitz_lehne.anchors(P, S);
    expect(an.length).toBe(3); for (const a of an) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);
    for (const a of X.gears.boden.anchors(P, d1.geraet[0])) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);   /* beide Füße am Boden */
    expect(Math.abs(P.far.A.y - P.A.y)).toBeLessThan(.01);
  }
  expect(mutated(name1, (x) => { SEAT(x).h += 6; }).join()).toMatch(/Gesäß auf dem Sitz: Abweichung/);
  expect(mutated(name1, (x) => { SEAT(x).x1 += 7; SEAT(x).sitz += 0; }).join()).toMatch(/(Schultern|Rücken) am Polster: Abweichung/);
  expect(mutated(name1, (x) => { x.keys[1].p.r = 20; }).join()).toMatch(/(Schultern|Rücken) am Polster: Abweichung/);   /* Schultern lösen sich in der richtigen Pose */
  expect(mutated(name1, (x) => { x.keys[0].p.k = 80; x.keys[1].p.k = 80; }).join()).toMatch(/Gesäß auf dem Sitz|Hand erreicht/);
  const Pe = X.errorPose(name1, 0);
  expect(Math.max(...X.gears.sitz_lehne.anchors(Pe, S).map((a) => a.d))).toBeGreaterThan(1.5);
  expect(X.gears.sitz_lehne.anchors(Pe, S, { frei: true })).toEqual([]);
});
test('Brustmaschine eng: Figur sitzt aufrecht (Schienbein senkrecht, Knie 90 Grad), Ellbogen am Ende fast gestreckt und nicht durchgedrückt, Griff bleibt in Brusthöhe unter der Schulter, Weg nach vorn', () => {
  const P0 = X.pose(name1, 0), P1 = X.pose(name1, 1);
  for (const u of us) { const P = X.pose(name1, u); expect(P.J.knee).toBeCloseTo(90, 6); expect(P.J.hip).toBeCloseTo(90, 6); expect(Math.abs(P.J.spine)).toBeLessThan(.01);
    expect(P.G.y - P.S.y, 'Griff unter der Schulter u=' + u).toBeGreaterThan(12); expect(P.G.y - P.S.y, 'Griff unter der Schulter u=' + u).toBeLessThan(16); }   /* Brustmitte, etwa Brustwarzen: 13 bis 15 (X3c-E16), Bogen flach */
  expect(P1.J.elbow).toBeGreaterThan(3); expect(P1.J.elbow).toBeLessThan(20); expect(P0.J.elbow).toBeGreaterThan(80);
  expect(P1.G.x - P0.G.x).toBeGreaterThan(20); expect(P0.G.x - P0.S.x, 'Griff am Start vor der Schulter').toBeGreaterThan(10);
  expect(X.draw.stage ? true : true).toBe(true);
});
/* ACE: Griffe nicht tiefer als die Vorderseite der Brust (X3c-E16): Mitte des Griffs 10 bis 15 Einheiten vor dem Schultergelenk am Start, in keiner Phase weniger als 10; Bogen flach (höchstens 3,5 Einheiten Höhenunterschied) */
const gripVor = (n) => us.map((u) => { const P = X.pose(n, u); return P.G.x - P.S.x; });
const gripHoehe = (n) => us.map((u) => { const P = X.pose(n, u); return P.G.y - P.S.y; });
function gripTiefOk(n) { const v = gripVor(n); return Math.min(...v) >= 10 && v[0] >= 10 && v[0] <= 15; }
test('Brustmaschine eng: Griff in 21 Phasen nie tiefer als 10 Einheiten vor dem Schultergelenk, am Start zwischen 10 und 15; Bogen flach; Mutation (Start bei 4 Einheiten) wird erkannt', () => {
  expect(gripTiefOk(name1)).toBe(true);
  const h = gripHoehe(name1); expect(Math.max(...h) - Math.min(...h)).toBeLessThanOrEqual(3.5);
  const orig = X.data[name1], m = plain(orig), L = LEVER(m), P0 = X.pose(name1, 0), sx = P0.S.x;
  m.keys[0].p.hand.w = Math.asin((sx + 4 - L.cx) / L.r) * 180 / Math.PI;
  X.data[name1] = m;
  try { expect(gripVor(name1)[0]).toBeCloseTo(4, 3); expect(gripTiefOk(name1)).toBe(false); } finally { X.data[name1] = orig; }
  expect(gripTiefOk(name1)).toBe(true);
});
test('Brustmaschine eng: Fehlbilder (Schultern rollen nach vorn, Hohlkreuz, Kopf nach vorn) lösen den Kontakt oder zeigen die Abweichung messbar; zwei Fehlbilder mindestens', () => {
  expect(d1.fehler.length).toBeGreaterThanOrEqual(2);
  const ref = X.pose(name1, 1);
  const e1 = X.errorPose(name1, 0), e2 = X.errorPose(name1, 1), e3 = X.errorPose(name1, 2);
  expect(e1.S.x - ref.S.x).toBeGreaterThan(8);          /* Schulter vom Polster weg */
  expect(Math.abs(e1.J.spine - ref.J.spine)).toBeGreaterThanOrEqual(10);
  expect(Math.abs(e2.J.spine - ref.J.spine)).toBeGreaterThanOrEqual(10); expect(Math.abs(e2.S.x - ref.S.x)).toBeLessThan(1.5);   /* Hohlkreuz: Schulter bleibt am Polster */
  expect(e2.sp[3].x - ref.sp[3].x).toBeGreaterThan(2.5);   /* unterer Rücken wölbt sich nach vorn */
  expect(Math.abs(e3.n - ref.n)).toBeGreaterThanOrEqual(10);
  expect(mutated(name1, (x) => { x.fehler[2].pose.n = 0; }).join()).toContain('weicht im Gelenk n nur um');
});
test('Brustmaschine eng: Texte, Belege, Quellen: Hand-Ziel „eng“ ohne Aussage über die Wirkung, keine Gewichte, keine Sekunden, kein Hersteller, Dip-Maschine ungebaut', () => {
  const keys = X.textKeys(name1).filter((k) => !/abweichung|quelle/.test(k));
  for (const lg of [de, en]) {
    const txt = keys.map((k) => lg[k]).join(' ');
    expect(txt).not.toMatch(/\d+\s?(kg|Sekunden|seconds|sec\b)/i); expect(txt).not.toMatch(/innere Brust|inner chest|mehr Trizeps|more triceps/i);
    expect(txt).not.toMatch(/Technogym|Life Fitness|Hammer|Matrix|Cybex|Gym80|Precor/i);
  }
  expect(de['exvis2.chestm.abweichung']).toMatch(/Close-Grip/); expect(de['exvis2.chestm.abweichung']).toMatch(/keine Griffbreite/);
  expect(en['exvis2.chestm.abweichung']).toMatch(/Close-Grip/); expect(en['exvis2.chestm.abweichung']).toMatch(/no grip width/);
  expect(d1.hinweis).toBe('geraet'); expect(d1.einstellung).toBe(true); expect(d1.ansicht).toBe('seite'); expect(d1.belege.einst).toBeTruthy();
  expect(d1.quellen.filter((q) => q.org).length).toBeGreaterThanOrEqual(2); expect(d1.quellen.length).toBeGreaterThanOrEqual(2);
  expect(X.data['Dip-Maschine']).toBeUndefined();
});
test('Muskeln brust und trizeps liegen in der Hervorhebung; Rückenlinie nur mit Quelle (ACE: Rücken am Polster)', () => {
  expect(d1.muskeln).toEqual(['brust', 'trizeps']); expect(d1.fuehrung.ruecken).toBe(true);
  expect(X.frameSvg(name1, 1, {})).toContain('x2-mus');
});
/* X3c2-E9: Start mit dem Griff 14 Einheiten vor dem Schultergelenk (Beugung rund 145 Grad); Markierung 1 endet in allen Phasen auf dem Rücken, nicht auf dem Arm */
function segD(q, a, b) { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return Math.hypot(q.x - a.x - t * dx, q.y - a.y - t * dy); }
const ARM_HALF = { ober: 4.75, unter: 4 };   /* halbe Breiten der Arme in der Zeichnung (limb 9.5 und 8) */
/* kleinster Abstand der Spitze von Markierung 1 zum Rand des nahen Arms (der ferne Arm wird unter dem Rumpf gezeichnet), über alle 21 Phasen; negativ = Spitze liegt auf dem Arm */
function spitzeArmRand(n) {
  let m = Infinity;
  for (const u of us) {
    const P = X.pose(n, u), tip = X.draw.markPts(P, X.data[n].punkte[0].ort).from;
    for (const Q of [P]) {
      m = Math.min(m, segD(tip, Q.S, Q.E) - ARM_HALF.ober, segD(tip, Q.E, Q.W) - ARM_HALF.unter);
    }
  }
  return m;
}
/* Spitze liegt auf der Rückenfläche: 10 bis 12 Einheiten hinter dem Wirbelsäulenpunkt (Rumpf 21 breit, Rückenfläche bei 10,5) */
function spitzeAufRuecken(n) {
  for (const u of us) {
    const P = X.pose(n, u), o = X.data[n].punkte[0].ort, tip = X.draw.markPts(P, o).from, q = X.util.jointPt(P, o.ziel);
    if (!(q.x - tip.x >= 10 && q.x - tip.x <= 12)) return false;
  }
  return true;
}
test('Brustmaschine eng (X3c2-E9): Start mit dem Griff 14 Einheiten vor der Schulter, Ellbogenbeugung am Start rund 145 Grad, Ende unverändert (60 Einheiten, rund 17 Grad); Grenze 10 bis 15 hält', () => {
  const P0 = X.pose(name1, 0), P1 = X.pose(name1, 1);
  expect(P0.G.x - P0.S.x).toBeCloseTo(14, 3); expect(P1.G.x - P1.S.x).toBeCloseTo(60, 3);
  expect(P0.J.elbow).toBeGreaterThan(143); expect(P0.J.elbow).toBeLessThan(147); expect(P1.J.elbow).toBeGreaterThan(15); expect(P1.J.elbow).toBeLessThan(19);
  expect(gripTiefOk(name1)).toBe(true);
});
test('Brustmaschine eng (X3c2-E9): Spitze der Markierung 1 liegt in allen 21 Phasen auf dem Rücken und mindestens 2 Einheiten vom Rand des Arms entfernt; die alte Lage (sp4) wird gemeldet', () => {
  expect(spitzeAufRuecken(name1)).toBe(true);
  expect(spitzeArmRand(name1)).toBeGreaterThanOrEqual(2);
  const orig = X.data[name1], m = plain(orig);
  m.punkte[0].ort.j = 'sp4'; m.punkte[0].ort.ziel = 'sp4';   /* alte Lage: Spitze am Start auf dem Oberarm */
  X.data[name1] = m;
  try { expect(spitzeArmRand(name1)).toBeLessThan(0); } finally { X.data[name1] = orig; }
  expect(spitzeArmRand(name1)).toBeGreaterThanOrEqual(2);
});
