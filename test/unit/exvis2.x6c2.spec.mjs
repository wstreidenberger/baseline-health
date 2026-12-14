/* Übungsdarstellung 2, Paket X6c-2 (Beinpresse schräg 45 Grad, zweites Bild, Umschalter): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X6c-2“, X6c2-E1 bis E15, Gegenlesen GL-1 bis GL-5). Ohne Browser. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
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
const name = 'Beinpresse', d = X.data[name], B = d.bauarten[1], T = 'exvis2.legpress45.';
const FREI2 = true;   /* zweite Bauart freigegeben mit der Abnahme 09cf0e7 (22.11.2026, X6c2-E15, BS2-1 bis BS2-5) */
const plain = (x) => JSON.parse(JSON.stringify(x));
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const segd = (q, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const pS = (u) => X.pose(name, u, 1), pQ = (u) => X.pose(name, u, 0);
const SCH = () => B.d.geraet.find((g) => g.t === 'pressschiene');
const sch = (p, g) => X.gears.pressschiene.geo(p, g || SCH());
/* Mutation an der Bauart: Datensatz ersetzen, prüfen, zurück */
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name].bauarten[1], X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
function withPreview(fn) { X.preview = true; try { return fn(); } finally { X.preview = false; } }

/* ---------- E11: bestehende Blätter bit-gleich ---------- */
let HMEMO = null;   /* frische Umgebung, einmal gerechnet: die Karten-ID (data-bmid) im Blatt zählt je Umgebung hoch, ein zweiter Lauf in derselben Umgebung gäbe andere Zeichen */
function hashes() {
  if (HMEMO) return HMEMO;
  const X = env().exvis2, sha = (s) => crypto.createHash('sha256').update(s).digest('hex'), all = [], per = {}; let n = 0;
  const saved = X.preview; X.preview = false;
  try {
    for (const nm of X.names().filter((x) => X.data[x].abgenommen === true && !x.startsWith('Glute Kickback') && !x.startsWith('Seitheben Maschine')).sort()) {   /* X7 ebenso (exvis2.x7.bit.spec). X6d-3: die zwei neuen Blätter (decken Bit-Gleichheit: exvis2.x6d3.bit.spec) bleiben draußen, sonst verschöbe ihre Karten-ID (bm…) die Zählung der späteren */
      const part = [];
      for (const lg of ['de', 'en']) { X.setTexts(TEXTE[lg]); part.push(X.html(nm, {}, {}, {})); }
      part.push(JSON.stringify(X.check(nm, TEXTE)));
      for (let i = 0; i <= 20; i++) { const u = i / 20; part.push(X.frameSvg(nm, u, { marks: true, trace: true, theme: 'light' }), X.frameSvg(nm, u, { marks: true, trace: true }), X.frameSvg(nm, u, {})); }
      X.data[nm].fehler.forEach((e, i) => part.push(X.frameSvg(nm, 0, { fehler: i, theme: 'light' }), X.frameSvg(nm, 0, { fehler: i })));
      n += part.length; const h = sha(part.join('\n')); all.push(nm + ' ' + h); per[nm] = { h: h.slice(0, 16), tail: sha(part.slice(2).join('\n')) };
    }
  } finally { X.preview = saved; }
  return (HMEMO = { n, count: all.length, total: sha(all.join('\n')), per });
}
const SOLL22 = { 'Arnold Press': '42a0bb7088ee63b2', 'Ausfallschritte': 'bb6bdbde2fc7ea21', 'Beinbeuger liegend': 'fad3e661872c2301', 'Beinstrecker': '4e109d13f3ffdf47', 'Brustmaschine eng': '836c94409c387aad', 'Bulgarian Split Squat': 'e63ffc7f99ca11e2', 'Goblet Squat': 'a85f884419f38b6d', 'Hammer Curl': '51441b6e3536ddac', 'Klimmzug': 'd95c182d7f4cef25', 'Klimmzug mit Band': '71a88b9b5f18ce81', 'Kurzhantel Bankdrücken': 'a026e8fa88a4007a', 'Kurzhantel Rudern einarmig': '1d049866bf24da9b', 'Kurzhantel Schrägbankdrücken': '05a615ccdcf6695b', 'Kurzhantel Schulterdrücken': 'f7ad97881074bc34', 'Kurzhantel Seitheben': '29949f1db8fbcd71', 'Liegestütze': '61f30051dfba0164', 'Pulldown breit': 'da7b9e2d91f71259', 'Rudern vertikal eng': 'aee881d64a762837', 'Rumänisches Kreuzheben Kurzhantel': 'aacb97b6ace1b3bd', 'Trizeps Pushdown': 'd714852278686bbf', 'Trizeps Pushdown Seil': '574c7527c57bc3b8', 'Trizeps Überkopf Kurzhantel': 'a82cb4d4077960f3' };
/* GK3-5 (X6d-3): Der Test des Gesamtwerts 8bd6cd16… am Stand 2057f4b (23 Datensätze, 1646 Teile; galt nur vor der Freischaltung der zweiten Bauart) ist gestrichen; den Bestand deckt exvis2.x6d3.bit.spec.mjs (Gesamtwert f24f90c4…). */
test('E11: 22 andere Blätter und 72 Teile der Beinpresse (ohne die zwei X.html) bleiben auch nach der Freischaltung gleich', () => {
  const h = hashes();
  for (const [k, v] of Object.entries(SOLL22)) expect(h.per[k].h, k).toBe(v);
  expect(h.per['Beinpresse'].tail).toBe('9b346e46ca56f8da1829cc579f81720f4867a4fe64e79767b5ee85f75195ab8b');
});

/* ---------- E1, E2: Datensatz, Freigabe je Bauart ---------- */
test('E1/E2: Feld bauarten (sitz, schraeg), Vorsatz exvis2.legpress45, abgenommen je Bauart (FREI2), nur sechs Felder in d, gleiche Zahl Punkte und Fehlbilder, kein anderer Datensatz trägt bauarten; X.check ohne Meldung (de, en, beide Bauarten, mit und ohne Vorschau)', () => {
  expect(d.bauarten).toHaveLength(2); expect(d.bauarten[0]).toEqual({ k: 'sitz' }); expect(B.k).toBe('schraeg'); expect(B.texte).toBe('exvis2.legpress45'); expect(B.abgenommen).toBe(FREI2); if (FREI2) { expect(typeof B.abnahme).toBe('string'); expect(B.abnahme).toContain('09cf0e7'); }
  expect(Object.keys(B.d).sort()).toEqual(['fehler', 'geraet', 'keys', 'punkte', 'vb', 'vbErr']);
  expect(B.d.punkte).toHaveLength(d.punkte.length); expect(B.d.fehler).toHaveLength(d.fehler.length); expect(B.d.keys).toHaveLength(11);
  B.d.fehler.forEach((e, i) => { expect(e.gelenk).toBe(d.fehler[i].gelenk); expect(e.ref).toBe(d.fehler[i].ref); });
  expect(B.d.geraet.map((g) => g.t)).toEqual(['boden', 'pressitz', 'pressschiene']); expect(B.d.geraet[1].neigung).toBe(35); expect(X.gears.pressschiene.layer).toBe('back');
  expect(Object.keys(X.data).filter((n) => X.data[n].bauarten)).toEqual([name]);
  expect(X.check(name, TEXTE)).toEqual([]); withPreview(() => expect(X.check(name, TEXTE)).toEqual([]));
  expect(X.check(name)).toEqual([]);
  expect(X.textKeys(name).filter((k) => k.startsWith('exvis2.legpress.'))).toHaveLength(66);
  expect(X.textKeysBau(name).sort()).toEqual(['wahl.h', 'wahl.1', 'wahl.2', 'sub', 'bildnote.1', 'bildnote.2', 'alt.2', 'abweichung'].map((k) => T + k).sort());
  for (const k of X.textKeysBau(name)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  expect(Object.keys(de).filter((k) => k.startsWith(T))).toHaveLength(8); expect(Object.keys(en).filter((k) => k.startsWith(T))).toHaveLength(8);
  expect(X.names()).toContain(name); expect(X.names().filter((n) => X.data[n].abgenommen === true)).toHaveLength(28);   /* X7: 28 (vorher 25) */
});

/* ---------- E9/E10: Anzeige ---------- */
test('E9: ohne Vorschau und mit abgenommen:false kein Umschalter und kein legpress45-Text; mit Vorschau Umschalter mit zwei Knöpfen, Gruppe, aria-pressed, data-bau, neues sub, bildnote.1, abweichung', () => {
  X.setTexts(de);
  const h0 = X.html(name, {}, {}, {});
  if (FREI2) { expect(h0).toContain('data-x2="bau"'); expect(X.bauAktiv(d)).toEqual([0, 1]); }
  else { expect(h0).not.toContain('data-x2="bau"'); expect(h0).not.toContain('data-bau'); expect(h0).toContain(de['exvis2.legpress.sub']); expect(h0).toContain(de['exvis2.legpress.abweichung'].slice(0, 60));
    expect(h0).not.toContain(de[T + 'sub'].slice(0, 80)); expect(X.bauAktiv(d)).toEqual([]); }
  const h1 = withPreview(() => X.html(name, {}, {}, {}));
  expect(X.bauAktiv(d)).toEqual(FREI2 ? [0, 1] : []);
  expect((h1.match(/data-x2="bau"/g) || []).length).toBe(2); expect(h1).toContain('role="group" aria-label="Bauart der Maschine"');
  expect(h1).toContain('data-i="0" aria-pressed="true">Im Sitzen</button>'); expect(h1).toContain('data-i="1" aria-pressed="false">Schräg 45 Grad</button>'); expect(h1).toContain('data-bau="sitz"');
  expect(h1).toContain('grid-template-columns:repeat(2,minmax(0,1fr));padding:0 6px 8px');
  expect(h1).toContain(de[T + 'sub']); expect(h1).toContain(de[T + 'bildnote.1'].slice(0, 80)); expect(h1).toContain(de[T + 'abweichung'].slice(0, 80)); expect(h1).not.toContain(de['exvis2.legpress.sub'].slice(0, 60));
  expect(h1.indexOf('data-x2="bau"')).toBeLessThan(h1.indexOf('data-x2="fig"')); expect(h1.indexOf('class="xv2-stage"')).toBeLessThan(h1.indexOf('data-x2="bau"'));
  X.setTexts(en); const h2 = withPreview(() => X.html(name, {}, {}, {})); expect(h2).toContain('aria-label="Machine type"'); expect(h2).toContain('>Inclined 45 degrees</button>'); X.setTexts(de);
  /* andere Blätter: kein Umschalter */
  withPreview(() => expect(X.html('Beinstrecker', {}, {}, {})).not.toContain('data-x2="bau"'));
});
test('E10: bauAktiv: leer ohne Vorschau und ohne Freigabe der Bauart, mit Freigabe [0,1]; ohne Feld bauarten leer; bauD(0) ist der Datensatz selbst', () => {
  expect(X.bauD(d, 0)).toBe(d); expect(X.bauD(d, undefined)).toBe(d); expect(X.bauAktiv(X.data['Beinstrecker'])).toEqual([]);
  const orig = B.abgenommen; B.abgenommen = false; try { expect(X.bauAktiv(d)).toEqual([]); B.abgenommen = true; expect(X.bauAktiv(d)).toEqual([0, 1]); } finally { B.abgenommen = orig; }
  expect(X.bauD(d, 1).geraet).toBe(B.d.geraet); expect(X.bauD(d, 1).quellen).toBe(d.quellen);
});
test('E10: frameSvg ohne Option gleich {bauart:0}, ungleich {bauart:1}; Fehlbilder ebenso', () => {
  for (const u of [0, .5, 1]) { expect(X.frameSvg(name, u)).toBe(X.frameSvg(name, u, { bauart: 0 })); expect(X.frameSvg(name, u)).not.toBe(X.frameSvg(name, u, { bauart: 1 })); }
  for (let i = 0; i < 4; i++) { expect(X.frameSvg(name, 0, { fehler: i })).toBe(X.frameSvg(name, 0, { fehler: i, bauart: 0 })); expect(X.frameSvg(name, 0, { fehler: i })).not.toBe(X.frameSvg(name, 0, { fehler: i, bauart: 1 })); }
});

/* ---------- E4/E5: Geometrie der schrägen Bauart (Gegenlesen GL-1: Lehne 35 Grad, Schiene 45 Grad) ---------- */
test('E4 (GL-1): 41 Phasen: Hüfte, Schulter, Kopf, Hand höchstens 0,5 Bewegung; Knöchel höchstens 0,5 von der 45-Grad-Geraden; Richtung 44 bis 46; Weg 24 bis 25,5; Knie höchstens 0,5 Grad vom Bild im Sitzen; Fußgelenk am Start ±0,5 gleich, sonst höchstens 8 Grad Abweichung; Rumpf −57 bis −53; Hüfte höchstens 125; Anker unter 1,5; Start 88 bis 92, Ende 8 bis 12', () => {
  const p0 = pS(0), s0 = pQ(0), a0 = p0.A;
  for (const u of us) {
    const p = pS(u), s = pQ(u);
    for (const k of ['H', 'S', 'HD', 'G']) expect(dist(p[k], p0[k]), k + ' u=' + u).toBeLessThanOrEqual(0.5);
    expect(Math.abs((p.A.x - a0.x) * Math.sin(Math.PI / 4) + (p.A.y - a0.y) * Math.cos(Math.PI / 4)), 'Knöchel auf der Geraden u=' + u).toBeLessThanOrEqual(0.5);
    expect(Math.abs(p.k - s.k), 'Knie u=' + u).toBeLessThanOrEqual(0.5); expect(p.J.knee).toBeCloseTo(p.k, 3);
    expect(Math.abs((p.fr - p.s) - (s.fr - s.s)), 'Fußgelenk u=' + u).toBeLessThanOrEqual(8);
    expect(p.th).toBeGreaterThanOrEqual(-57); expect(p.th).toBeLessThanOrEqual(-53); expect(Math.abs(p.r)).toBeLessThan(0.01);
    expect(p.J.hip, 'Hüfte u=' + u).toBeLessThanOrEqual(125);
    for (const g of B.d.geraet) for (const a of (X.gears[g.t].anchors ? X.gears[g.t].anchors(p, g) : [])) expect(a.d, a.n + ' u=' + u).toBeLessThanOrEqual(1.5);
    expect(sch(p).sohle).toBeLessThanOrEqual(1.5); expect(sch(p).bahn).toBe(0);
  }
  expect(Math.abs((p0.fr - p0.s) - (s0.fr - s0.s)), 'Fußgelenk am Start').toBeLessThanOrEqual(0.5);
  const a1 = pS(1).A, w = dist(a0, a1), ang = Math.atan2(a0.y - a1.y, a1.x - a0.x) * 180 / Math.PI;
  expect(w).toBeGreaterThan(24); expect(w).toBeLessThan(25.5); expect(ang).toBeGreaterThan(44); expect(ang).toBeLessThan(46);
  expect(p0.k).toBeGreaterThanOrEqual(88); expect(p0.k).toBeLessThanOrEqual(92); expect(pS(1).k).toBeGreaterThanOrEqual(8); expect(pS(1).k).toBeLessThanOrEqual(12);
  let prev = 1e9; for (const u of us) { const k = pS(u).k; expect(k).toBeLessThanOrEqual(prev + 1e-9); prev = k; }
  let pa = -1e9; for (const u of us) { const x = pS(u).A.x; expect(x).toBeGreaterThanOrEqual(pa - 1e-9); pa = x; }   /* kein Sprung von k (Befund Pflicht, X6c2-E4): die Figur zerreißt nicht */
  for (const u of us) expect(Math.abs(pS(u).k), 'k im Bereich').toBeLessThanOrEqual(180);
  for (const u of us) for (const a of X.gears.pressitz.anchors(pS(u), B.d.geraet[1])) expect(a.d, a.n).toBeLessThanOrEqual(1.5);
  expect(B.d.geraet[1].neigung).toBe(35);
});
test('E4: Schiene 45 Grad, Platte folgt dem Ballen, Plattenweg liegt in der Schiene', () => {
  const g = SCH(); expect(g.t0).toBeLessThan(sch(pS(0)).al + 1); expect(g.t1).toBeGreaterThan(sch(pS(1)).al);
  expect(sch(pS(0)).ballBahn).toBeLessThanOrEqual(1.5); expect(sch(pS(1)).ballBahn).toBeLessThanOrEqual(1.5);
  expect(sch(X.errorPose(name, 1, 1)).al - g.t0).toBeGreaterThanOrEqual(2);
});
test('E4: Mutationen an der Bauart werden mit „Bauart schraeg: “ gemeldet (Platte, Fuß, Figur, Hand, Schiene zu kurz, Fehlbild ohne Abweichung, unzulässiges Feld, fehlender Text, abgenommen)', () => {
  const m = (fn) => mutated(fn);
  const all = (r) => r.length > 0 && r.every((x) => /^Bauart schraeg: /.test(x));
  let r = m((b) => { b.d.geraet.find((g) => g.t === 'pressschiene').dx = 5; }); expect(all(r)).toBe(true); expect(r.join('|')).toContain('Ballen an der Platte');
  r = m((b) => { b.d.keys.forEach((k) => { k.p.fr = -60; }); }); expect(all(r)).toBe(true); expect(r.join('|')).toContain('Sohle flach an der Platte');
  r = m((b) => { b.d.keys.forEach((k) => { k.p.ox += 5; }); }); expect(all(r)).toBe(true);
  r = m((b) => { b.d.keys.forEach((k) => { k.p.hand.x += 20; }); }); expect(all(r)).toBe(true); expect(r.join('|')).toContain('Hand erreicht den Griff');
  r = m((b) => { b.d.geraet.find((g) => g.t === 'pressschiene').t1 = 10; }); expect(all(r)).toBe(true); expect(r.join('|')).toContain('Platte innerhalb der Schiene');
  r = m((b) => { b.d.fehler[1].pose = plain(b.d.keys[0].p); }); expect(all(r)).toBe(true); expect(r.join('|')).toContain('Fehlbild 2');
  r = m((b) => { b.d.beleg = 1; }); expect(all(r)).toBe(true); expect(r.join('|')).toContain('unzulässiges Feld in d: beleg');
  r = m((b, ds) => { b.texte = 'exvis2.legpress'; }); expect(all(r)).toBe(true); expect(r.join('|')).toContain('Textpräfix gleich dem des Datensatzes');
  r = m((b) => { b.d.punkte.pop(); }); expect(all(r)).toBe(true); expect(r.join('|')).toContain('Zahl der Punkte');
  r = m((b) => { b.d.fehler[0].gelenk = 'Hy'; }); expect(all(r)).toBe(true);
  r = m((b, ds) => { ds.abgenommen = false; b.abgenommen = true; }); expect(r.join('|')).toContain('Bauart schraeg: abgenommen:true, solange der Datensatz selbst nicht freigegeben ist');
  /* fehlender Textschlüssel */
  const orig = de[T + 'alt.2']; delete de[T + 'alt.2']; try { r = X.check(name, TEXTE); expect(r.join('|')).toContain('Bauart schraeg: Text fehlt (de): ' + T + 'alt.2'); } finally { de[T + 'alt.2'] = orig; }
});
test('GL-5: Mutationen am Datensatz der sitzenden Bauart werden weiterhin ohne Präfix gemeldet (Meldungen des Datensatzes zuerst, in gleicher Reihenfolge)', () => {
  const orig = X.data[name]; X.data[name] = plain(orig); try {
    X.data[name].geraet.find((g) => g.t === 'pressplatte').dx = 5;
    const r = X.check(name, TEXTE); expect(r.length).toBeGreaterThan(0); expect(r[0]).not.toMatch(/^Bauart/); expect(r.join('|')).toContain('Ballen an der Platte');
  } finally { X.data[name] = orig; }
});

/* ---------- E7: Fehlbilder der schrägen Bauart ---------- */
test('E7 (GL-1): Fehlbild 1 Knie 0; 2 Knie 115, Hüfte unter 135; 3 Hüfte ≥ 8 über ihrer Lage, Schulter bleibt, Rücken rund, Hüfte höchstens 135; 4 Schuh dreht 25 Grad, Ballen bleibt; je Abweichung mindestens 10 Grad oder 8 Einheiten', () => {
  const f1 = X.errorPose(name, 0, 1), f2 = X.errorPose(name, 1, 1), f3 = X.errorPose(name, 2, 1), f4 = X.errorPose(name, 3, 1), r0 = pS(0), r1 = pS(1);
  expect(f1.k).toBeCloseTo(0, 3); for (const k of ['H', 'S', 'HD', 'G']) expect(dist(f1[k], r1[k]), k).toBeLessThanOrEqual(0.5);
  expect(f2.k).toBeCloseTo(115, 3); expect(f2.J.hip).toBeLessThanOrEqual(135); expect(f2.J.hip).toBeLessThan(140);
  expect(r0.H.y - f3.H.y).toBeGreaterThanOrEqual(8); expect(f3.th).toBe(-89); expect(f3.r).toBe(30); expect(dist(f3.A, r0.A)).toBeLessThan(0.01); expect(dist(f3.S, r0.S)).toBeLessThan(1); expect(f3.J.hip).toBeLessThanOrEqual(135);
  expect(f4.fr).toBeCloseTo(-106.6 + 25, 6); expect(dist(sch(f4).B, sch(r0).B)).toBeLessThan(0.01); expect(sch(f4).ballAbstand).toBeLessThanOrEqual(1.5); expect(sch(f4).sohle).toBeGreaterThan(8);
  const V = X.viewOf(d); B.d.fehler.forEach((e, i) => { const diff = Math.abs(V.jval(X.errorPose(name, i, 1), e.gelenk) - V.jval(X.pose(name, e.ref, 1), e.gelenk)); expect(diff, 'Fehlbild ' + (i + 1)).toBeGreaterThanOrEqual(10); });
  for (let i = 0; i < 4; i++) for (const p of [X.errorPose(name, i, 1)]) expect(p.J.hip).toBeLessThanOrEqual(135);
});

/* ---------- E4: Bildausschnitt, E14: Markierungen ---------- */
test('E4: Bildausschnitt: Seitenverhältnis wie im Sitzen (Abweichung unter 1 Prozent), vb gleich vbErr; Zehen nicht angeschnitten (Schuhspitze innerhalb)', () => {
  expect(Math.abs(B.d.vb[2] / B.d.vb[3] / (d.vb[2] / d.vb[3]) - 1)).toBeLessThan(0.01); expect(B.d.vbErr).toEqual(B.d.vb);
  for (const u of us) { const p = pS(u), vb = B.d.vb; for (const q of [{ x: p.A.x + XM.FOOT.front + 1, y: XM.FLOOR }, { x: p.far.A.x - XM.FOOT.back, y: XM.FLOOR }, p.A, p.K, p.HD]) { expect(q.x).toBeGreaterThan(vb[0]); expect(q.x).toBeLessThan(vb[0] + vb[2]); expect(q.y).toBeGreaterThan(vb[1] + 4); expect(q.y).toBeLessThan(vb[1] + vb[3]); } }
  /* Zehenspitze des Schuhs: Punkt (21; 7) um fr gedreht, mit Abstand zum oberen Rand */
  for (const u of us) { const p = pS(u), c = Math.cos(p.fr * Math.PI / 180), s = Math.sin(p.fr * Math.PI / 180), toe = { x: p.A.x + 21 * c - 7 * s, y: p.A.y + 21 * s + 7 * c }; expect(toe.y, 'Zehen u=' + u).toBeGreaterThan(B.d.vb[1] + 4); }
});
test('E14: Markierungen der schrägen Bauart: Spitzen paarweise mindestens 12, Kreise mindestens 18, Linien queren weder Bein noch Platte noch Kopf noch Rumpf noch Arm (41 Phasen)', () => {
  const pg = SCH();
  for (const u of us) {
    const p = pS(u), g = sch(p, pg), m = B.d.punkte.map((q) => X.draw.markPts(p, q.ort));
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) { expect(dist(m[i].from, m[j].from), 'Spitzen ' + (i + 1) + (j + 1) + ' u=' + u).toBeGreaterThanOrEqual(12); expect(dist(m[i].to, m[j].to), 'Kreise ' + (i + 1) + (j + 1)).toBeGreaterThanOrEqual(18); }
    const segs = [[p.H, p.K, 7.5], [p.K, p.A, 5.3], [p.S, p.E, 4.8], [p.E, p.W, 4], [g.top, g.bottom, 0]]; for (let i = 0; i < p.sp.length - 1; i++) segs.push([p.sp[i], p.sp[i + 1], 10.5]);
    m.forEach((mk, n) => { for (let t = 0; t <= 1; t += .05) { const q = { x: mk.from.x + (mk.to.x - mk.from.x) * t, y: mk.from.y + (mk.to.y - mk.from.y) * t }; if (dist(q, mk.from) < 7) continue;
      expect(dist(q, p.HD), 'Kopf, Markierung ' + (n + 1)).toBeGreaterThan(9.5); for (const s of segs) expect(segd(q, s[0], s[1]), 'Markierung ' + (n + 1) + ' u=' + u).toBeGreaterThan(s[2] + 0.3); } });
  }
  expect(B.d.punkte.map((q) => q.ort.ziel)).toEqual(['sp7', 'H', 'A', 'K', 'G']);
});

/* ---------- E8: Texte ---------- */
test('E8/E12(10): die Tabelle im Bauplan X6c-2 steht zeichengenau in de und en (acht Schlüssel, en mit typografischen Anführungszeichen); GL-2 und GL-3 stehen darin', () => {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('## Bauplan X6c-2')), tab = [];
  for (let i = i0; i < lines.length && !(i > i0 && lines[i].startsWith('## ')); i++) if (lines[i].startsWith('| `') && !lines[i].startsWith('| Schlüssel')) tab.push(lines[i]);
  const curly = (s) => { let o = true; return s.replace(/"/g, () => { const r = o ? '“' : '”'; o = !o; return r; }); };
  let n = 0;
  for (const ln of tab) { const [key, dv, ev] = ln.trim().slice(1, -1).split('|').map((c) => c.trim()); const k = T + key.replace(/`/g, ''); expect(de[k], 'de ' + k).toBe(dv); expect(en[k], 'en ' + k).toBe(curly(ev)); n++; }
  expect(n).toBe(8);
  for (const k of ['sub', 'bildnote.1', 'bildnote.2', 'abweichung']) { expect(de[T + k]).toContain('Wie du das Gewicht an dieser Maschine sicherst, sagt keine Quelle.'); expect(en[T + k]).toContain('No source says how to lock the weight on this machine.'); expect(de[T + k]).not.toContain('Wie du sie sicherst'); expect(en[T + k]).not.toContain('how to secure it'); }
  expect(de[T + 'bildnote.2']).toContain('die Lehne in 35 Grad'); expect(de[T + 'bildnote.2']).toContain('Sitz mit zurückgelehnter Lehne'); expect(en[T + 'bildnote.2']).toContain('the backrest at 35 degrees'); expect(de[T + 'alt.2']).toContain('an der zurückgelehnten Lehne'); expect(en[T + 'alt.2']).toContain('against the reclined backrest');
  expect(de[T + 'abweichung']).toContain('Hüfte und Fußgelenke nicht.'); expect(en[T + 'abweichung']).toContain('the hips and ankles are not.');
  expect(de[T + 'alt.2']).toMatch(/^Seitenansicht schräge 45-Grad-Beinpresse/);
  for (const k of Object.keys(de).filter((k) => k.startsWith(T))) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
});
