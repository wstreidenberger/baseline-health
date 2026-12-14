/* Übungsdarstellung 2, Paket X2: Prüfung nach docs/PLAN-EXVIS-2.md („Automatische Prüfung“) für jede X2-Übung. Ohne Browser. */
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
/* Übungen von X2, die fertig im Datensatz stehen (die Liste wächst mit dem Fortschritt; docs/design-2.0/FORTSCHRITT-EXVIS2.md) */
const NAMES = ['Goblet Squat', 'Ausfallschritte', 'Bulgarian Split Squat', 'Hip Thrust Bank', 'Kurzhantel Rudern einarmig', 'Rückenstrecker'].filter((n) => X.data[n]);
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(name, fn) {
  const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]);
  try { return X.check(name, TEXTE); } finally { X.data[name] = orig; }
}
const us = Array.from({ length: 21 }, (_, i) => i / 20);

test('X2: mindestens eine Übung vorhanden, Alias-Tabelle für Rückenstrecker', () => {
  expect(NAMES.length).toBeGreaterThan(0);
  if (X.data['Rückenstrecker']) for (const a of ['Hyperextension', 'Hyperextensions', 'Rückenstrecker Bank', 'Back Extension']) { expect(X.canon(a)).toBe('Rückenstrecker'); expect(X.has(a)).toBe(false); }
});

for (const name of NAMES) {
  test.describe('X2 ' + name, () => {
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
        m.forEach((a) => { expect(a.x).toBeGreaterThan(29); expect(a.x).toBeLessThan(271); expect(a.y).toBeGreaterThan(11); expect(a.y).toBeLessThan(205); });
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

test('Markierungsziele: alte Fehlplatzierungen (Rudern 3 an Hantel/Unterarm, Goblet 2 mit Kreis auf der Hüfte, Ausfallschritte 5 auf dem Oberschenkel) schlagen an', () => {
  const cases = [
    ['Kurzhantel Rudern einarmig', 2, { j: 'W', von: [7, 2], nach: [34, 22], ziel: 'E' }, /zeigt nicht auf ihr Ziel E|liegt W näher/],
    ['Kurzhantel Rudern einarmig', 2, { j: 'E', von: [0, 7], nach: [-6, 32], ziel: 'E' }, /Kreis liegt auf G|Kreis liegt auf dem Körper/],
    ['Goblet Squat', 1, { j: 'E', von: [-5, 3], nach: [-33, 20], ziel: 'E' }, /Kreis liegt auf dem Körper|Kreis liegt auf far\.H|näher als ihrem Ziel/],
    ['Ausfallschritte', 4, { j: 'G', von: [7, 0], nach: [32, 6], ziel: 'G' }, /Kreis liegt auf dem Körper|Kreis liegt auf K/]
  ];
  for (const [name, i, ort, re] of cases) expect(mutated(name, (x) => { x.punkte[i].ort = ort; }).join(' | '), name + ' Markierung ' + (i + 1)).toMatch(re);
});
