/* Übungsdarstellung 2, Paket X4a (Latzug): Prüfung nach docs/PLAN-EXVIS-2.md („Automatische Prüfung“) für jede X4a-Übung. Ohne Browser. */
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
/* Übungen von X4a, die fertig im Datensatz stehen (die Liste wächst mit dem Fortschritt; docs/design-2.0/FORTSCHRITT-EXVIS2.md) */
const ALLE = ['Pulldown breit', 'Pulldown mittel'];   /* ein Datensatz, ein Alias; „Pulldown eng“ bleibt bei der alten Darstellung (X4a-E12, PD-1) */
const NAMES = ['Pulldown breit'];
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(name, fn) {
  const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]);
  try { return X.check(name, TEXTE); } finally { X.data[name] = orig; }
}
const us = Array.from({ length: 21 }, (_, i) => i / 20);

/* Freigabe: abgenommen:true seit der Nachprüfung X4a vom 15.11.2026 (eigener Commit „Freischaltung X4a“). */
const FREI = true;
test('X4a: Datensatz Pulldown breit, ein Alias (mittel); freigegeben, auch ohne Vorschau-Schalter sichtbar; Pulldown eng wie Reverse Pulldown eng ohne Datensatz und ohne Alias, alte Darstellung (X4-E1, X4a-E12 PD-1)', () => {
  expect(X.data['Pulldown breit']).toBeTruthy(); expect(X.data['Pulldown mittel']).toBeUndefined(); expect(X.data['Pulldown eng']).toBeUndefined();
  expect(X.canon('Pulldown mittel')).toBe('Pulldown breit'); expect(X.canon('Pulldown eng')).toBe('Pulldown eng');
  expect(X.data['Pulldown breit'].abgenommen).toBe(FREI);
  X.preview = false; for (const n of ALLE) expect(X.has(n), n).toBe(FREI);
  X.preview = true; try { for (const n of ALLE) expect(X.has(n), n).toBe(true); } finally { X.preview = false; }
  for (const n of ['Pulldown eng', 'Reverse Pulldown eng', 'Rudern vertikal breit', 'Aufrechtes Rudern Kabel']) { expect(X.canon(n)).toBe(n); expect(X.data[n]).toBeUndefined(); for (const pv of [false, true]) { X.preview = pv; try { expect(X.has(n), n + ' preview=' + pv).toBe(false); } finally { X.preview = false; } } }
});

for (const name of NAMES) {
  test.describe('X4a ' + name, () => {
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


const GEAR = (d, t) => d.geraet.find((g) => g.t === t);
const name1 = 'Pulldown breit', d1 = X.data[name1], R = Math.PI / 180;
const us2 = Array.from({ length: 41 }, (_, i) => i / 40);

test('Alias: Pulldown mittel teilt den Datensatz; X.check meldet für beide Namen nichts (mit Vorschau-Schalter)', () => {
  X.preview = true;
  try { for (const n of ALLE) { expect(X.check(n, TEXTE), n).toEqual([]); expect(X.has(n), n).toBe(true); expect(X.html(n, {}, [], {})).toContain('data-xv2="Pulldown breit"'); } } finally { X.preview = false; }
  expect(JSON.stringify(X.pose('Pulldown mittel', .4))).toBe(JSON.stringify(X.pose('Pulldown breit', .4)));
});
test('Lehnwinkel: in allen richtigen Phasen gleich, 12 Grad zur Senkrechten (Schemawert), deutlich unter der Grenze von ACE (30 Grad); Fehlbild zu weit zurück 40 Grad, klar darüber', () => {
  for (const u of us2) expect(X.pose(name1, u).th, 'u=' + u).toBeCloseTo(-12, 6);
  expect(Math.abs(X.pose(name1, 0).th)).toBeLessThan(30 - 10);
  expect(Math.abs(X.errorPose(name1, 0).th)).toBeGreaterThan(30 + 5);
  expect(d1.fehler[0].gelenk).toBe('th');
});
test('Stange: am Start über dem Kopf mit gestreckten Armen, am Ende vor der oberen Brust und vor dem Körper, in keiner Phase hinter dem Kopf oder dem Gesicht; Weg nahezu senkrecht', () => {
  const P0 = X.pose(name1, 0), P1 = X.pose(name1, 1);
  expect(P0.e).toBeLessThan(3); expect(P0.e).toBeGreaterThan(-8);                          /* Arme gestreckt, nicht durchgedrückt */
  expect(P0.G.y).toBeLessThan(P0.HD.y - 30);                                                /* Stange über dem Kopf */
  expect(P1.G.y - P1.S.y).toBeGreaterThan(0); expect(P1.G.y - P1.S.y).toBeLessThanOrEqual(10);   /* Höhe: zwischen Schulter und höchstens 10 Einheiten darunter (Schlüsselbeine, Datensatz 6; PD-11) */
  expect(P1.G.y).toBeLessThan(P1.sp[4].y);                                                  /* oberhalb der Rumpfmitte */
  const a = P1.endAng * R, fwd = (P1.G.x - P1.S.x) * Math.cos(a) + (P1.G.y - P1.S.y) * Math.sin(a);
  expect(fwd).toBeGreaterThan(13); expect(fwd).toBeLessThan(18);                            /* vor der Brust, am Körper anliegend (Brusthalbdicke 10,5 plus Hand 4,3) */
  const gx = us2.map((u) => X.pose(name1, u).G.x);
  expect(Math.max(...gx) - Math.min(...gx)).toBeLessThan(4);                                /* Weg nahezu senkrecht */
  for (const u of us2) {
    const P = X.pose(name1, u), face = P.HD.x + 9.2 * Math.cos(P.hdAng * R) + 3;
    expect(P.G.x - 4.3, 'vor dem Gesicht u=' + u).toBeGreaterThan(P.G.y < P.HD.y + 12 ? face : P.S.x - 1);
    expect(P.G.x, 'nicht hinter dem Kopf u=' + u).toBeGreaterThan(P.HD.x + 9);
  }
  for (let i = 1; i < us2.length; i++) expect(X.pose(name1, us2[i]).G.y, 'Stange sinkt stetig').toBeGreaterThanOrEqual(X.pose(name1, us2[i - 1]).G.y - 0.01);
});
test('Ellbogen: am Ende unter der Schulter, zeigen nach unten (Oberarm zeigt nach unten, hinter der Senkrechten höchstens leicht), nicht durchgedrückt (Grenze der Figur 155 Grad)', () => {
  const P1 = X.pose(name1, 1);
  expect(P1.E.y - P1.S.y).toBeGreaterThan(24);
  expect(Math.abs(P1.a)).toBeLessThan(25);                                                  /* Oberarm nahezu senkrecht nach unten */
  expect(P1.e).toBeLessThan(155); expect(P1.e).toBeGreaterThan(100);
  for (const u of us2) expect(X.pose(name1, u).J.sho, 'Schulter u=' + u).toBeLessThanOrEqual(X.limits().sho[1]);
});
test('Rolle und Seil: Rolle über und leicht vor dem Kopf; Seil zeigt in allen Phasen von der Stange zur Rolle nach oben (höchstens 35 Grad aus der Senkrechten), Stange nie über der Rolle', () => {
  const Z = GEAR(d1, 'zug_oben');
  for (const u of us2) {
    const P = X.pose(name1, u);
    expect(Z.py, 'Rolle über dem Kopf').toBeLessThan(P.HD.y - 40); expect(Z.px - P.HD.x, 'leicht vor dem Kopf').toBeGreaterThan(0); expect(Z.px - P.HD.x).toBeLessThan(45);
    expect(P.G.y - Z.py, 'Stange unter der Rolle u=' + u).toBeGreaterThanOrEqual(10);
    expect(Math.atan2(Math.abs(Z.px - P.G.x), P.G.y - Z.py) / R, 'Seilwinkel u=' + u).toBeLessThanOrEqual(35);
    for (const a of X.gears.zug_oben.anchors(P, Z)) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);
  }
  expect(X.gears.zug_oben.anchors(X.pose(name1, 0), Z).length).toBe(3);
  /* Mutationen: Seil nach unten (Rolle unter der Stange), Rolle weit seitlich, Stange hinter dem Kopf, Hand neben der Stange */
  expect(mutated(name1, (x) => { GEAR(x, 'zug_oben').py = 150; }).join()).toMatch(/Stange unter der Rolle/);
  expect(mutated(name1, (x) => { GEAR(x, 'zug_oben').px -= 80; }).join()).toMatch(/Seil zeigt von der Stange nach oben/);
  expect(mutated(name1, (x) => { x.keys.forEach((k) => { k.p.uk = 0.1; k.p.a = 200; k.p.e = 20; }); }).join()).not.toBe('');   /* Arme hinter den Kopf: die Prüfung meldet etwas */
  expect(mutated(name1, (x) => { x.keys[0].p = { ox: 40, s: 0, k: 90, th: -12, r: 0, n: 0, hand: { x: 100, y: 40 } }; }).join()).toMatch(/Hand erreicht den Griff nicht|Seil zeigt|Stange unter/);
});
test('Baustein sitz_polster: Gesäß auf dem Sitz und Oberschenkel unter dem Polster in allen Phasen (unter 1,5), beide Füße flach am Boden; Mutationen: Polster zu hoch, Sitz zu hoch, Polster neben dem Oberschenkel; im Fehlbild darf der Sitzkontakt fehlen, das Polster nicht', () => {
  const S = GEAR(d1, 'sitz_polster');
  expect(S.kontakt.map((c) => c.pt)).toEqual(['H']); expect(S.kontakt.every((c) => c.frei === true)).toBe(true);
  for (const u of us2) {
    const P = X.pose(name1, u), an = X.gears.sitz_polster.anchors(P, S);
    expect(an.length).toBe(2); for (const a of an) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);
    for (const a of X.gears.boden.anchors(P, d1.geraet[0])) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);
    expect(P.s).toBe(0); expect(P.fr).toBe(0); expect(Math.abs(P.far.A.y - P.A.y)).toBeLessThan(.01); expect(P.J.knee).toBeCloseTo(90, 6);   /* Füße flach, Knie 90 Grad */
  }
  expect(mutated(name1, (x) => { GEAR(x, 'sitz_polster').pady -= 6; }).join()).toMatch(/Oberschenkel unter dem Polster: Abweichung/);        /* Polster zu hoch */
  expect(mutated(name1, (x) => { GEAR(x, 'sitz_polster').h += 6; }).join()).toMatch(/Gesäß auf dem Sitz: Abweichung/);
  expect(mutated(name1, (x) => { GEAR(x, 'sitz_polster').padx = x.keys[0].p.ox + 400; }).join()).toMatch(/Oberschenkel unter dem Polster: Abweichung/);
  for (let i = 0; i < d1.fehler.length; i++) { const Pe = X.errorPose(name1, i); expect(X.gears.sitz_polster.anchors(Pe, S, { frei: true }).map((a) => a.n)).toEqual(['Oberschenkel unter dem Polster']); expect(X.gears.sitz_polster.anchors(Pe, S, { frei: true })[0].d).toBeLessThan(1.5); }
});
test('Fehlbilder: zwei (kein Hohlkreuz-Bild, PD-6): zu weit zurück (th), Kopf nach vorn geneigt (n) weichen je um mindestens 10 Grad ab; die Stange bleibt vor dem Körper', () => {
  expect(d1.fehler).toHaveLength(2);
  expect(d1.fehler.map((e) => e.gelenk)).toEqual(['th', 'n']);
  const ref = X.pose(name1, 1);
  const e = [0, 1].map((i) => X.errorPose(name1, i));
  expect(Math.abs(e[0].th - ref.th)).toBeGreaterThanOrEqual(10); expect(Math.abs(e[1].n - ref.n)).toBeGreaterThanOrEqual(10);
  expect(de[d1.texte + '.fehler.3.h']).toBeUndefined(); expect(en[d1.texte + '.fehler.3.h']).toBeUndefined();
  e.forEach((P) => { expect(P.G.x).toBeGreaterThan(P.S.x + 5); expect(P.clamp.arm).toBeLessThan(1.5); });
});
test('Texte und Quellen: ACE-30-Grad nur als Wortlaut der Quelle, drei Griffbreiten nur mit Maß der Quelle, keine Aussage zur Wirkung der Breite, keine Gewichte, keine Sekunden, kein Hersteller, Atmung nur beim Ziehen', () => {
  const P = d1.texte + '.', all = Object.keys(de).filter((k) => k.startsWith(P));
  expect(de[P + 'punkt.1.s']).toContain('ACE nennt dafür höchstens 30 Grad');
  expect(de[P + 'punkt.5.s']).not.toMatch(/\bEng\b/); expect(en[P + 'punkt.5.s']).not.toMatch(/Narrow/);
  for (const k of all.filter((k) => !/abweichung$/.test(k))) {
    expect(de[k], k).not.toMatch(/\bkg\b|Kilo|Sekunden|\bSek\b|Wiederholungen|Sätze\b|Hersteller|Technogym|Life Fitness/i);
    expect(de[k], k).not.toMatch(/mehr (äußerer )?Latissimus|betont|Wirkung der Breite|trainiert (mehr|stärker)/i);
    expect(en[k], k).not.toMatch(/\bkg\b|seconds|\breps\b|Technogym|Life Fitness|emphasi[sz]/i);
  }
  const atem = all.filter((k) => /atme|ausatm|einatm/i.test(de[k]) || /breathe|exhale|inhale/i.test(en[k]));
  expect(atem).toEqual([P + 'ablauf.3.a']);                       /* keine Atemzeile für den Rückweg (kein Wortlaut) */
  expect(de[P + 'tiefe.s']).toContain('Schlüsselbeine'); expect(de[P + 'tiefe.s']).toContain('nicht weiter als bis auf Brusthöhe'); expect(de[P + 'tiefe.s']).toContain('nach hinten wandern');
  expect(d1.quellen).toHaveLength(4); expect(d1.quellen.every((q) => q.org === true)).toBe(true);
  expect(d1.quellen.map((q) => new URL(q.url).hostname)).toEqual(['www.acefitness.org', 'nfpt.com', 'www.nasm.org', 'www.issaonline.com']);
  expect(de[P + 'abweichung']).toContain('Stange hinter den Nacken'); expect(de[P + 'abweichung']).toContain('ohne Maß');
  expect(d1.hinweis).toBe('geraet'); expect(d1.abgenommen).toBe(true); expect(d1.abnahme).toContain('Nachprüfung X4a vom 15.11.2026');
  for (let i = 1; i <= 4; i++) expect(d1.belege['abbruch.' + i]).toBe('regel');
});
test('Belege: Griffbreiten tragen NFPT (breit), NASM (schulterbreit), ISSA (breit, Warnung zu weit); Tiefe trägt ACE, NFPT, ISSA; Atmung ablauf.3 trägt ACE', () => {
  expect(d1.belege['punkt.5']).toEqual([0, 1, 2, 3]); expect(d1.belege['punkt.3']).toEqual([0, 1, 2]); expect(d1.belege['fehler.2']).toEqual([0, 2]); expect(d1.belege['fehler.3']).toBeUndefined(); expect(d1.belege.tiefe).toEqual([0, 1, 3]); expect(d1.belege['ablauf.3']).toEqual([0]);
  expect(d1.belege['punkt.1']).toEqual([0, 1, 2, 3]);
});
test('Motor-Zusätze X4a: Arme über Kopf (Ellbogenwinkel bleibt in (-180, 180]), side:-1, linear:true; bisherige Datensätze unverändert (Prüfung aller freigegebenen Übungen ohne Meldung)', () => {
  for (const n of Object.keys(X.data).filter((m) => X.data[m].abgenommen)) expect(X.check(n), n).toEqual([]);
  const base = { ox: 40, s: 0, k: 90, th: -12, r: 0, n: 0 };
  const S = X.model.pose(base).S, G = { x: S.x + 20, y: S.y - 50 };
  const A = X.model.pose({ ...base, hand: G }), B = X.model.pose({ ...base, hand: { ...G, side: -1 } });
  expect(A.E.x).toBeGreaterThan(B.E.x);                                                       /* side:-1 klappt den Ellbogen auf die andere Seite */
  for (const P of [A, B]) { expect(P.e).toBeGreaterThan(-180); expect(P.e).toBeLessThanOrEqual(180); expect(P.clamp.arm).toBeLessThan(1.5); }
  expect(d1.linear).toBe(true);
});

/* Feste Sätze nach dem Bericht der Abnahme X4a (docs/TESTREPORT.md) und X4a-E13: niemand ändert sie still. */
test('feste Sätze (Wortlaut der Abnahme, de und en): punkt.1, punkt.2, punkt.3, punkt.5, ablauf.1, einst, fehler.2.h, fehler.2.why', () => {
  const P = d1.texte + '.';
  const F = {
    'punkt.1.s': ['Lehn dich leicht zurück und halt den Oberkörper stabil. Spann den Bauch an und mach kein Hohlkreuz. Beim Ziehen lehnst du dich nicht weiter zurück. ACE nennt dafür höchstens 30 Grad.',
      'Lean back slightly and keep your torso stable. Brace your abs and do not arch your low back. Do not lean back further as you pull. ACE gives no more than 30 degrees.'],
    'punkt.2.s': ['Zieh die Schultern vor dem Zug nach hinten und unten, weg von den Ohren. Halt diese Stellung beim Ziehen. Oben, mit gestreckten Armen, dürfen die Schulterblätter leicht steigen.',
      'Pull your shoulders back and down, away from your ears, before you pull. Hold this position as you pull. At the top, with your arms extended, your shoulder blades may rise slightly.'],
    'punkt.3.s': ['Zieh die Ellbogen nach unten, zum Boden hin. Die Stange kommt vor dem Gesicht nach unten zur oberen Brust, nicht hinter den Nacken.',
      'Drive your elbows down towards the floor. The bar comes down in front of your face to your upper chest, not behind your neck.'],
    'punkt.5.s': ['Greif die Stange im Obergriff, fest mit beiden Händen. Breit heißt breiter als schulterbreit. Mittel heißt schulterbreit. Greif nicht zu weit: Laut ISSA kann ein zu weiter Griff Schultern und Brustmuskeln übermäßig belasten.',
      'Grip the bar overhand, firmly with both hands. Wide means wider than shoulder-width. Medium means shoulder-width. Do not grip too wide: according to ISSA, gripping too wide can place excessive stress on the shoulders and chest muscles.'],
    'ablauf.1.s': ['Stell die Sitzhöhe so ein, dass die Füße flach am Boden stehen. Setz dich so, dass die Oberschenkel fest unter dem Polster liegen.',
      'Set the seat height so that your feet are flat on the floor. Sit so that your thighs are firmly under the pad.'],
    'einst.s': ['Stell die Sitzhöhe so ein, dass die Füße flach am Boden stehen. Stell das Oberschenkelpolster so ein, dass es fest auf deinen Oberschenkeln liegt.',
      'Set the seat height so that your feet are flat on the floor. Adjust the thigh pad so that it sits firmly on your thighs.'],
    'fehler.2.h': ['Kopf nach vorn geneigt', 'Head tilted forward'],
    'fehler.2.why': ['Der Kopf kippt nach vorn. NASM nennt einen nach vorn gehaltenen Kopf als Fehler, der auftritt, wenn du müde wirst.',
      'The head tips forward. NASM names a forward head posture as a mistake that shows up as you tire.']
  };
  for (const [k, [d, e]] of Object.entries(F)) { expect(de[P + k], k + ' de').toBe(d); expect(en[P + k], k + ' en').toBe(e); }
  expect(de[P + 'abweichung']).toContain('„Pulldown breit“ und „Pulldown mittel“ teilen sich deshalb diesen Text.');
  expect(en[P + 'abweichung']).toContain('"Pulldown breit" and "Pulldown mittel" therefore share this text.');
  expect(de[P + 'abweichung']).toContain('„Pulldown eng“ bleibt deshalb bei der alten Darstellung.');
  expect(en[P + 'abweichung']).toContain('"Pulldown eng" therefore keeps the old illustration.');
  expect(de[P + 'abweichung']).toContain('NFPT lässt die Halswirbelsäule strecken, also den Kopf nach hinten nehmen, damit die Stange am Gesicht vorbeigeht.');
  expect(de[P + 'abweichung']).toContain('Nicht als Fehlbild gebaut: Stange hinter den Nacken');
  expect(en[P + 'abweichung']).toContain('Not built as a faulty picture: bar behind the neck');
  expect(de[P + 'abweichung']).not.toContain('drei Namen'); expect(en[P + 'abweichung']).not.toContain('three names');
});
