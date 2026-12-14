/* Übungsdarstellung 2, Paket X4b, Teil 1 (Rudern vertikal eng): Prüfung nach docs/PLAN-EXVIS-2.md („Automatische Prüfung“, X4b-E11). Ohne Browser. */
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
const name = 'Rudern vertikal eng', d = X.data[name], P = d.texte + '.';
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const GEAR = (t) => d.geraet.find((g) => g.t === t);
const R = Math.PI / 180;

test('Datensatz: nur „Rudern vertikal eng“, freigegeben (Abnahme X4b Teil 1); „mittel“ und „breit“ ohne Datensatz und ohne Alias; X.check ohne Meldung (auch mit Vorschau-Schalter)', () => {
  expect(d).toBeTruthy(); expect(d.abgenommen).toBe(true); expect(d.abnahme).toContain('Nachprüfung X4b Teil 1 vom 15.11.2026');
  for (const n of ['Rudern vertikal mittel', 'Rudern vertikal breit']) { expect(X.data[n]).toBeUndefined(); expect(X.canon(n)).toBe(n); for (const pv of [false, true]) { X.preview = pv; try { expect(X.has(n), n).toBe(false); } finally { X.preview = false; } } }
  X.preview = false; expect(X.has(name)).toBe(true);
  X.preview = true; try { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); } finally { X.preview = false; }
  expect(d.fehler).toHaveLength(2); expect(d.fehler.map((e) => e.gelenk)).toEqual(['th', 'n']);
  expect(d.quellen.map((q) => new URL(q.url).hostname)).toEqual(['www.acefitness.org', 'www.nasm.org']); expect(d.quellen.every((q) => q.org === true)).toBe(true);
  for (let i = 1; i <= 4; i++) expect(d.belege['abbruch.' + i]).toBe('regel');
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
});
test('Rumpf in allen richtigen Phasen aufrecht (Abweichung von der Senkrechten höchstens 3 Grad, keine Rundung); im Fehlbild „zurückgelehnt“ klar anders (mindestens 10 Grad)', () => {
  for (const u of us) { const p = X.pose(name, u); expect(Math.abs(p.th), 'u=' + u).toBeLessThanOrEqual(3); expect(Math.abs(p.J.spine)).toBeLessThanOrEqual(5); }
  expect(Math.abs(X.errorPose(name, 0).th - X.pose(name, 1).th)).toBeGreaterThanOrEqual(10);
  expect(Math.abs(X.errorPose(name, 1).n - X.pose(name, 1).n)).toBeGreaterThanOrEqual(10);
  expect(mutated((x) => { x.fehler[0].pose.th = -2; }).join()).toContain('weicht im Gelenk');
});
test('Brust am Polster in allen richtigen Phasen (unter 1,5 Einheiten), Gesäß auf dem Sitz, Füße am Boden; im Fehlbild „zurückgelehnt“ liegt die Brust deutlich vom Polster ab', () => {
  const S = GEAR('sitz_brustpolster');
  for (const u of us) {
    const p = X.pose(name, u), an = X.gears.sitz_brustpolster.anchors(p, S);
    expect(an.map((a) => a.n)).toEqual(['Gesäß auf dem Sitz', 'Brust am Polster']); for (const a of an) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);
    for (const a of X.gears.boden.anchors(p, d.geraet[0])) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5);
    expect(p.J.knee).toBeCloseTo(90, 6);
  }
  const pe = X.errorPose(name, 0), c = X.gears.sitz_brustpolster.anchors(pe, S).find((a) => a.n === 'Brust am Polster');
  expect(c.d, 'Brust im Fehlbild vom Polster entfernt').toBeGreaterThan(8);
  expect(X.gears.sitz_brustpolster.anchors(pe, S, { frei: true }).map((a) => a.n)).toEqual(['Gesäß auf dem Sitz']);
  const p1 = X.errorPose(name, 1); for (const a of X.gears.sitz_brustpolster.anchors(p1, S)) expect(a.d, 'Fehlbild Kopf: ' + a.n).toBeLessThan(1.5);   /* Kopf-Fehlbild: Brust bleibt am Polster */
  /* Mutationen: Polster zu weit vorn, Sitz zu hoch, Polster in der Höhe daneben */
  expect(mutated((x) => { GEAR_(x).padf += 6; }).join()).toMatch(/Brust am Polster: Abweichung/);
  expect(mutated((x) => { GEAR_(x).h += 6; }).join()).toMatch(/Gesäß auf dem Sitz: Abweichung/);
  expect(mutated((x) => { GEAR_(x).pady -= 60; }).join()).toMatch(/Brust am Polster: Abweichung/);
});
function GEAR_(x) { return x.geraet.find((g) => g.t === 'sitz_brustpolster'); }
test('Griff: am Start etwa auf Schulterhöhe (höchstens 6 Einheiten darunter), Arme nahezu gestreckt; Hand erreicht den Griff in allen Phasen; Griff auf dem Bogen des Hebels', () => {
  const p0 = X.pose(name, 0);
  expect(p0.G.y - p0.S.y).toBeGreaterThanOrEqual(-2); expect(p0.G.y - p0.S.y).toBeLessThanOrEqual(6);
  expect(p0.e).toBeLessThan(35); expect(p0.e).toBeGreaterThan(-8);
  const H = GEAR('hebel');
  for (const u of us) { const p = X.pose(name, u); expect(p.clamp.arm).toBeLessThan(1.5); for (const a of X.gears.hebel.anchors(p, H)) expect(a.d, a.n + ' u=' + u).toBeLessThan(1.5); }
  expect(mutated((x) => { x.keys[0].p.hand.cy -= 40; }).join()).not.toBe('');
});
test('Ende: Ellbogen hinter der Rumpflinie (hinter der Schulter) und unter der Schulter, Beugung innerhalb der Grenze der Figur; Griff vor dem Körper', () => {
  const p1 = X.pose(name, 1);
  expect(p1.E.x).toBeLessThan(p1.S.x - 3); expect(p1.E.y - p1.S.y).toBeGreaterThan(20);
  expect(p1.e).toBeLessThan(150);
  expect(p1.G.x).toBeGreaterThan(p1.S.x);
  for (const u of us) { const p = X.pose(name, u); expect(p.E.y - p.S.y, 'Ellbogen unter der Schulter u=' + u).toBeGreaterThan(u < .1 ? 0 : 5); expect(p.J.elbow).toBeLessThan(155); }   /* am Start liegt der gestreckte Arm fast waagerecht (RV-2): dort nur unter der Schulter */
  expect(mutated((x) => { x.keys[1].p.hand.w = x.keys[0].p.hand.w; })).toEqual([]);   /* ohne Weg bleibt die Pose am Start: die Prüfung der Anker schweigt, der Test zum Ende (oben) würde anschlagen */
  const q = plain(X.params(name, 1)); q.hand.w = X.params(name, 0).hand.w; expect(X.model.pose(q).E.x).toBeGreaterThan(p1.S.x);
});
test('Texte: keine Griffbreite, keine Griffart, keine Wirkung, keine Gewichte, keine Sekunden, kein Hersteller; Atmung nur für den Zug; Tiefe als Regel mit Grenze', () => {
  const all = Object.keys(de).filter((k) => k.startsWith(P));
  for (const k of all.filter((k) => !/abweichung$/.test(k))) {
    expect(de[k], k).not.toMatch(/\bkg\b|Kilo|Sekunden|\bSek\b|Wiederholungen|Hersteller|Technogym|Life Fitness|Obergriff|Untergriff|Hammergriff|schulterbreit|breit(er)? greif/i);
    expect(de[k], k).not.toMatch(/Latissimus|trainiert|stärkt|betont|Wirkung|Muskelaufbau/i);
    expect(en[k], k).not.toMatch(/\bkg\b|seconds|\breps\b|Technogym|Life Fitness|emphasi[sz]|strengthens|overhand|underhand/i);
  }
  const atem = all.filter((k) => /atme|ausatm|einatm/i.test(de[k]) || /breathe|exhale|inhale/i.test(en[k]));
  expect(atem.filter((k) => !/abweichung$/.test(k))).toEqual([P + 'ablauf.3.a']);
  expect(de[P + 'tiefe.s']).toBe('Zieh, bis deine Ellbogen an den Seiten deines Körpers vorbei sind. Lehn dich dafür nicht zurück. So verringerst du laut ACE unnötige Belastung im unteren Rücken.');
  expect(en[P + 'tiefe.s']).toBe('Pull until your elbows pass the sides of your body. Do not lean back to do it. According to ACE, this reduces unnecessary stress on your lower back.');
  expect(de[P + 'ablauf.3.s']).toBe('Beuge die Ellbogen und zieh die Griffe zu dir, ohne Schwung und ohne Ruck. Halte die Ellbogen nah an den Seiten deines Körpers und zieh, bis sie an den Seiten deines Körpers vorbei sind. Lehn dich dabei nicht zurück.');
  expect(en[P + 'ablauf.3.s']).toBe('Bend your elbows and pull the handles towards you, without momentum and without jerking. Keep your elbows close to the sides of your body and pull until they pass the sides of your body. Do not lean back as you do this.');
  expect(d.belege['ablauf.3']).toEqual([0, 1]);
  expect(de[P + 'ablauf.4.s']).toContain('langsam und kontrolliert'); expect(de[P + 'ablauf.4.s']).toContain('Halt kurz an.'); expect(en[P + 'ablauf.4.s']).toContain('slowly and under control');
  expect(d.hinweis).toBe('geraet');
});
test('Mutationen: fehlender Beleg, ungültiger Beleg, fehlender Text (en), Fehlbild gleicht der richtigen Pose', () => {
  expect(mutated((x) => { delete x.belege['punkt.3']; }).join()).toContain('Beleg fehlt: punkt.3');
  expect(mutated((x) => { x.belege['tiefe'] = [9]; }).join()).toContain('Beleg ungültig');
  expect(mutated((x) => { x.fehler[1].pose = plain(X.params(name, x.fehler[1].ref)); }).join()).toContain('weicht im Gelenk');
  const k = P + 'fehler.1.why', saved = en[k]; delete en[k];
  try { expect(X.check(name, TEXTE).join()).toContain('Text fehlt (en): ' + k); } finally { en[k] = saved; }
});
test('Bestehende Datensätze unverändert: Prüfung aller freigegebenen Übungen ohne Meldung', () => {
  for (const n of Object.keys(X.data).filter((m) => X.data[m].abgenommen)) expect(X.check(n), n).toEqual([]);
});

/* Feste Sätze nach X4b-E13 (GL-2, GL-6, GL-8), zeichengenau, de und en: niemand ändert sie still. */
test('feste Sätze (GL-6 im Untertitel, GL-2 in „Darauf achten“ und im Fehlbild, GL-8 in „Darauf achten“), de und en', () => {
  const GL6 = ['Diese Anleitung zeigt das Rudern mit den Ellbogen nah am Körper (nach ACE „Seated Row“). ACE nennt keine Griffbreite.', 'This guide shows the row with your elbows close to your body (based on ACE "Seated Row"). ACE does not state a grip width.'];
  const GL2 = ['Halte die Brust beim Ziehen am Polster.', 'Keep your chest in contact with the chest pad as you pull.'];
  const GL8 = ['Spann den Bauch an. Dein unterer Rücken behält seine natürliche Krümmung. Mach daraus bei der ganzen Übung kein Hohlkreuz.', 'Brace your abs. Keep the natural curve in your lower back, but do not arch your back at any point in the exercise.'];
  expect(de[P + 'sub'].startsWith(GL6[0])).toBe(true); expect(en[P + 'sub'].startsWith(GL6[1])).toBe(true);
  expect(de[P + 'punkt.1.s']).toContain(GL2[0]); expect(en[P + 'punkt.1.s']).toContain(GL2[1]);
  expect(de[P + 'fehler.1.fix']).toContain(GL2[0]); expect(en[P + 'fehler.1.fix']).toContain(GL2[1]);
  expect(de[P + 'punkt.3.s']).toBe(GL8[0]); expect(en[P + 'punkt.3.s']).toBe(GL8[1]);
  expect(de[P + 'abweichung']).toContain('ohne Griffbreite und ohne Griffart'); expect(en[P + 'abweichung']).toContain('without a grip width and without a grip type');
  expect(de[P + 'abweichung']).toContain('Brustmitte'); expect(en[P + 'abweichung']).toContain('mid-chest');
  expect(de[P + 'abweichung']).toContain('Es gilt die vorsichtigere Fassung'); expect(en[P + 'abweichung']).toContain('more cautious version applies');
  expect(de[P + 'abweichung']).toContain('Id 48'); expect(de[P + 'abweichung']).toContain('Nicht als Fehlbild gebaut: Hohlkreuz');
});

/* Bild nach X4b-E14 (N3): Maße zu K1 bis K4 am Datensatz, nicht an Pixeln. Radien wie gezeichnet (Breite des Gliedes plus 1,6 je Seite für die Hintergrundkante). */
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function segd(q, a, b) { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); }
function figCaps(P) {
  const c = []; for (let i = 0; i < P.sp.length - 1; i++) c.push(['Rumpf', P.sp[i], P.sp[i + 1], 12.1]);
  const F = P.far;
  c.push(['Hüfte', P.H, P.H, 11.5], ['Oberschenkel', P.H, P.K, 9.1], ['Schienbein', P.K, P.A, 6.9], ['Oberarm', P.S, P.E, 6.35], ['Unterarm', P.E, P.W, 5.6], ['Schulter', P.S, P.S, 6.2], ['Hand', P.W, P.G, 4.3], ['Kopf', P.HD, P.HD, 10]);
  c.push(['Oberarm fern', F.S, F.E, 6.35], ['Unterarm fern', F.E, F.W, 5.6]);
  c.push(['Hals', P.HD, P.S, 4.5]);
  return c;
}
function hebelCaps(P) { const H = GEAR('hebel'); return [['Hebel', { x: H.cx, y: H.cy }, P.G, 2.3], ['Griff', P.G, P.G, 5.6], ['Drehpunkt', { x: H.cx, y: H.cy }, { x: H.cx, y: H.cy }, 4.6]]; }
function padRect() { const S = GEAR('sitz_brustpolster'); return { x0: S.padf, x1: S.padf + S.padd, y0: S.pady - S.padh / 2, y1: S.pady + S.padh / 2 }; }
function padFree(P) {
  const r = padRect(), caps = figCaps(P).concat(hebelCaps(P)); let n = 0, f = 0;
  for (let x = r.x0 + .25; x < r.x1; x += .5) for (let y = r.y0 + .25; y < r.y1; y += .5) { n++; if (!caps.some(([, a, b, w]) => segd({ x, y }, a, b) < w)) f++; }
  return f / n;
}
const MK = (P, i) => X.draw.markPts(P, d.punkte[i].ort);
const crossed = (P, i, ex, ort) => { /* Namen der Teile, die die Linie von Kreis i quert; die letzten ex Einheiten vor der Spitze zählen nicht (Kopf und Hals immer) */
  const m = ort ? X.draw.markPts(P, ort) : MK(P, i), L = dist(m.from, m.to), hit = new Set(), caps = figCaps(P).filter((c) => !/fern$/.test(c[0]));   /* die ferne Seite liegt hinter dem Rumpf */
  for (let t = 0; t <= L; t += .5) { const q = { x: m.to.x + (m.from.x - m.to.x) * t / L, y: m.to.y + (m.from.y - m.to.y) * t / L }, rest = L - t;
    for (const [nm, a, b, w] of caps) if (segd(q, a, b) < w - 1.6 - .3 && (rest > ex || /^(Kopf|Hals)$/.test(nm))) hit.add(nm); }
  return [...hit];
};
test('K1: Das Polster ist als Polster zu erkennen: am Start liegt mindestens ein Drittel seiner Fläche frei (nicht von Arm, Hand, Rumpf oder Hebel verdeckt); Oberkante auf Brusthöhe, nach unten verlängert', () => {
  const r = padRect(), p0 = X.pose(name, 0);
  expect(padFree(p0), 'frei am Start').toBeGreaterThanOrEqual(1 / 3);
  for (const u of [.5, 1]) expect(padFree(X.pose(name, u)), 'frei bei u=' + u).toBeGreaterThanOrEqual(1 / 4);
  expect(r.y1 - r.y0).toBeGreaterThanOrEqual(34); expect(r.y0).toBeLessThanOrEqual(p0.sp[6].y - 10); expect(r.y0).toBeGreaterThanOrEqual(p0.sp[7].y - 8);
});
test('K2: Kreis 1 („Brust am Polster“) liegt vor der Brust, die Spitze an der Berührstelle (Brustfläche am Polster); die Linie quert in keiner Phase Rumpf, Arm, Kopf oder Hals (die letzten 8 Einheiten vor der Spitze ausgenommen)', () => {
  const S = GEAR('sitz_brustpolster');
  for (const u of us) {
    const P = X.pose(name, u), m = MK(P, 0);
    expect(m.from.x, 'Spitze an der Polsterfläche u=' + u).toBeCloseTo(S.padf, 0);
    expect(Math.abs(m.from.y - P.sp[7].y), 'Spitze in Brusthöhe').toBeLessThan(1.5);
    expect(m.from.y).toBeGreaterThan(padRect().y0); expect(m.from.y).toBeLessThan(padRect().y1);
    expect(m.to.x, 'Kreis vor der Brust').toBeGreaterThan(S.padf + S.padd + 8.6);
    expect(crossed(P, 0, u < .125 ? 12 : 8), 'Linie 1 u=' + u).toEqual([]);   /* 12 statt 8 nur am Start (u unter 0,125; NRV-3, F114-E9): dort liegt der gestreckte Arm (RV-2) vor der Berührstelle, die Spitze steckt rund 10 Einheiten unter dem Arm. Gemessen nötig: u 0 und 0,025: 11; 0,05: 10,5; 0,075: 9,5; 0,1: 8,5; ab 0,125 reicht 8 */
  }
  expect(d.punkte[0].ort.j).toBe('sp7');
  const hinten = Object.assign({}, plain(d.punkte[0].ort), { nach: [-30, 0] });   /* Mutation: Kreis hinter dem Rücken, Linie quert den Rumpf */
  expect(crossed(X.pose(name, 0), 0, 8, hinten)).toContain('Rumpf');
});
test('K3: keine Linie quert Kopf, Gesicht oder Hals; keine quert Rumpf oder Arm außer am Ende ihres Wegs. Ausnahme Kreis 4 am Ende des Zugs: der Ellbogen liegt dort hinter der Brustfläche, die Linie berührt den Rumpf (festgehalten, nicht verdeckt)', () => {
  for (const u of us) { const P = X.pose(name, u); for (let i = 0; i < d.punkte.length; i++) {
    const h = crossed(P, i, i === 0 && u < .125 ? 12 : 8).filter((n) => i !== 3 || /^(Kopf|Hals)$/.test(n)); expect(h, 'Linie ' + (i + 1) + ' u=' + u).toEqual([]); } }
  for (const u of [0, .25, .5]) expect(crossed(X.pose(name, u), 3, 8), 'Linie 4 u=' + u).toEqual([]);
  expect(crossed(X.pose(name, 1), 3, 8)).toContain('Rumpf');
});
test('K4 und K5: Kein Kreis liegt an Start, Mitte oder Ende auf Figur, Polster, Griff oder Hebel; Kreis 4 steht fest im Bild, seine Spitze folgt dem Ellbogen; keine Ausnahme außer ort.frei an Kreis 1', () => {
  const r = padRect(), pad = (q) => Math.hypot(Math.max(r.x0 - q.x, 0, q.x - r.x1), Math.max(r.y0 - q.y, 0, q.y - r.y1));
  for (const u of [0, .5, 1]) { const P = X.pose(name, u); d.punkte.forEach((p, i) => { const c = MK(P, i).to;
    for (const [nm, a, b, w] of figCaps(P).concat(hebelCaps(P))) expect(segd(c, a, b) - w, 'Kreis ' + (i + 1) + ' auf ' + nm + ' u=' + u).toBeGreaterThan(8.6);
    expect(pad(c), 'Kreis ' + (i + 1) + ' auf dem Polster u=' + u).toBeGreaterThan(8.6); }); }
  const c0 = MK(X.pose(name, 0), 3), c1 = MK(X.pose(name, 1), 3);
  expect(c0.to).toEqual(c1.to); expect(dist(c0.from, X.pose(name, 0).E)).toBeLessThan(1e-9); expect(dist(c1.from, X.pose(name, 1).E)).toBeLessThan(1e-9); expect(dist(c0.from, c1.from)).toBeGreaterThan(30);
  expect(d.punkte.filter((p) => p.ort.tol !== undefined)).toHaveLength(0); expect(d.punkte.map((p) => !!p.ort.frei)).toEqual([true, false, false, false, false]);
  expect(mutated((x) => { x.punkte[0].ort.nach = [20, 5]; }).join()).toMatch(/Markierung 1/);   /* Kreis auf dem Polster oder der Figur */
});

/* RV-1 (Abnahme 15.11.2026, X4b-E15): Die Spitzen aller fünf Markierungen liegen in allen 41 Phasen paarweise mindestens 12 Einheiten auseinander. */
function minTipGap(ortFn) {
  let m = 1e9;
  for (const u of us) { const P = X.pose(name, u), t = d.punkte.map((p, i) => X.draw.markPts(P, ortFn ? ortFn(p, i) : p.ort).from);
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) m = Math.min(m, dist(t[i], t[j])); }
  return m;
}
test('RV-1: Spitzen der fünf Markierungen paarweise mindestens 12 Einheiten auseinander (alle 41 Phasen); mit dem alten Ort (sp3) wäre der Test rot', () => {
  expect(d.punkte[2].ort.j).not.toBe('sp3');
  expect(minTipGap(), 'kleinster Abstand der Spitzen').toBeGreaterThanOrEqual(12);
  const alt = minTipGap((p, i) => i === 2 ? { j: 'sp3', rueck: [9, 34], ziel: 'sp3' } : p.ort);
  expect(alt, 'alter Ort sp3').toBeLessThan(12);
});
test('RV-2: Ellbogenbeugung am Start höchstens 10 Grad; Griff am Start etwa auf Schulterhöhe', () => {
  const p0 = X.pose(name, 0);
  expect(p0.J.elbow, 'Beugung u=0').toBeLessThanOrEqual(10);
  expect(Math.abs(p0.G.y - p0.S.y)).toBeLessThanOrEqual(6);
});
