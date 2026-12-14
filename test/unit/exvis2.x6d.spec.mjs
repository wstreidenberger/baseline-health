/* Übungsdarstellung 2, Paket X6d (Glute Kickback am Kabelzug): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X6d: Glute Kickback“, X6d-E1 bis X6d-E17, mit Gegenlesen GL-1 bis GL-7). Ohne Browser. */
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
const name = 'Glute Kickback', d = X.data[name], P = d.texte + '.';
const FREI = true;   /* freigeschaltet mit der Abnahme X6d-3 (2b6f702) */
const R = Math.PI / 180;
const plain = (x) => JSON.parse(JSON.stringify(x));
function mutated(fn) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return X.check(name, TEXTE); } finally { X.data[name] = orig; } }
function withData(fn, f) { const orig = X.data[name]; X.data[name] = plain(orig); fn(X.data[name]); try { return f(); } finally { X.data[name] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const segd = (q, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const poseU = (u) => X.pose(name, u);
const KZ = () => d.geraet.find((g) => g.t === 'kabelzug_tief');
const FM = () => d.geraet.find((g) => g.t === 'fussmanschette');
const rolle = (p, g) => X.gears.kabelzug_tief.geo(p, g || KZ());
const cuff = (p, g) => X.gears.fussmanschette.geo(p, g || FM());
/* Umriss des Schuhs (Pfad aus exvis2.js, foot()), gedreht um das Fußgelenk */
function shoe(p, A, fr) {
  const q = (t, a, c, b) => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];
  const L = [[-8, 7], [-8.5, -1]]; for (let i = 1; i <= 10; i++) L.push(q(i / 10, [-8.5, -1], [-2, -6], [5, -2]));
  L.push([19, 3]); for (let i = 1; i <= 10; i++) L.push(q(i / 10, [19, 3], [22, 5], [21, 7])); L.push([-8, 7]);
  const a = fr * R, c = Math.cos(a), s = Math.sin(a);
  return L.map(([x, y]) => ({ x: A.x + x * c - y * s, y: A.y + x * s + y * c }));
}
/* größte Bewegung der festen Punkte (Hüfte, Schulter, Kopf, Hand, Standfuß, Standknie) über 41 Phasen */
function motion() {
  const p0 = poseU(0), m = { H: 0, S: 0, HD: 0, G: 0, farA: 0, farK: 0 };
  for (const u of us) { const p = poseU(u); m.H = Math.max(m.H, dist(p.H, p0.H)); m.S = Math.max(m.S, dist(p.S, p0.S)); m.HD = Math.max(m.HD, dist(p.HD, p0.HD)); m.G = Math.max(m.G, dist(p.G, p0.G)); m.farA = Math.max(m.farA, dist(p.far.A, p0.far.A)); m.farK = Math.max(m.farK, dist(p.far.K, p0.far.K)); }
  return m;
}

test('Datensatz: Vorsatz exvis2.kickback, drei Quellen (alle org; X6d-3), freigegeben (X6d-3), kein Kasten; X.check ohne Meldung (de und en)', () => {
  expect(d.texte).toBe('exvis2.kickback'); expect(d.abgenommen).toBe(FREI); expect(X.has(name)).toBe(FREI);
  X.preview = true; try { expect(X.has(name)).toBe(true); expect(X.check(name, TEXTE)).toEqual([]); expect(X.html(name, {}, [], {})).toContain('data-xv2="' + name + '"'); expect(X.html(name, {}, [], {})).not.toContain('data-xv-hinweis'); } finally { X.preview = false; }
  expect(d.ansicht).toBe('seite'); expect(d.einstellung).toBe(true); expect(d.tiefe).toBe(true); expect(d.tiefeTitel).toBe(true); expect(d.hinweis).toBe('geraet'); expect(d.hinweisAlt).toBeUndefined();
  expect(BL.exvis.map[name].h).toBeUndefined(); expect(BL.exvis.map[name].g).toBe('Kabelzug / Maschine');
  expect(d.quellen.map((q) => q.url)).toEqual(['https://www.issaonline.com/blogs/training-tips/are-you-training-your-glutes-the-wrong-way', 'https://www.unmc.edu/cfhl/_documents/cable_kickback_transcript.txt', 'https://csun.edu/src/accessibility/bgm']);   /* X6d-3: CSUN als dritte Quelle */
  expect(d.quellen.every((q) => q.org === true)).toBe(true); expect(d.quellen.some((q) => q.belegOhneOrg)).toBe(false);
  expect(X.belegIds(d).sort()).toEqual(Object.keys(d.belege).sort());
  expect(d.belege).toEqual({ 'punkt.1': [0, 2], 'punkt.2': [1], 'punkt.3': [1], 'punkt.4': [0, 1], 'punkt.5': [0, 1], 'ablauf.1': [0, 1], 'ablauf.2': [0, 1, 2], 'ablauf.3': [0, 1], 'ablauf.4': [1, 2], tiefe: [1], einst: [0, 1], 'fehler.1': [1], 'fehler.2': [1], 'abbruch.1': 'regel', 'abbruch.2': 'regel', 'abbruch.3': 'regel', 'abbruch.4': 'regel' });   /* GL-1: fehler.2 nur [1] */
  expect(d.fehler).toHaveLength(2); expect(d.punkte).toHaveLength(5); expect(d.ablauf).toEqual([{ a: false }, { a: false }, { a: false }, { a: false }]); expect(d.abbruch).toEqual({ n: 4, note: false });
  expect(d.muskeln).toEqual(['gesaess']); expect(d.werte).toEqual(['fersenweg']); expect(d.legende).toEqual(['muskeln', 'ruecken']);
  expect(d.geraet.map((g) => g.t)).toEqual(['boden', 'kabelzug_tief', 'fussmanschette']); expect(X.gears.kabelzug_tief.layer).toBe('back'); expect(X.gears.fussmanschette.layer).toBe('front');
  expect(d.geraet[0].fern).toBe('boden'); expect(d.stand).toBe('gestuetzt'); expect(d.last).toBe(0);
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === d.texte)).toEqual([name]);
  for (const k of X.textKeys(name).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  for (const k of Object.keys(de)) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
  expect(Object.keys(de).filter((k) => k.startsWith(P))).toHaveLength(58); expect(Object.keys(en).filter((k) => k.startsWith(P))).toHaveLength(58);
  expect(X.textKeys(name).filter((k) => k.startsWith(P))).toHaveLength(55);
  expect(d.linear).toBe(true); expect(d.keys).toHaveLength(5);
  expect(d.takt).toEqual([2000, 600, 2600, 700]); expect(d.steigt).toBe('auf'); expect(d.fuehrung).toEqual({ ruecken: true, blick: false });
  expect(de['exvis2.ui.wert.fersenweg']).toBe('Ferse nach hinten'); expect(en['exvis2.ui.wert.fersenweg']).toBe('Heel moved back');
});
test('Bestand: kein bestehender Datensatz trägt den neuen Vorsatz; Motor und ältere Pakete kennen das neue Blatt nicht; die alte Vorlage bleibt', () => {
  for (const n of X.names().filter((x) => x !== name)) expect(X.data[n].texte).not.toBe(d.texte);
  for (const f of fs.readdirSync(path.join(ROOT, 'src/data')).filter((x) => /^exvis2\..+\.js$/.test(x) && x !== 'exvis2.x6d.js' && x !== 'exvis2.x6d3.js')) expect(read('src/data/' + f), f).not.toContain('Glute Kickback');
  expect(BL.exvis.map[name].t).toBe('kickback');
  expect(Object.keys(X.data).filter((n) => X.data[n].abgenommen === true).every((n) => X.has(n))).toBe(true);
});

/* X6d-E4: Hüfte, Schulter, Kopf, Hand und Standfuß fest, nur das Arbeitsbein schwingt; ohne Motoränderung */
test('E4: Hüfte, Schulter, Kopf, Hand, Standfuß und Standknie bewegen sich in 41 Phasen höchstens 0,5; Knie des Arbeitsbeins 0; Standknie 5 bis 20; Rumpf 8 bis 12; Hüfte nie unter −20; Schuh nie unter dem Boden; Schwerpunkt über dem Standfuß', () => {
  const m = motion(); for (const k of Object.keys(m)) expect(m[k], k).toBeLessThanOrEqual(0.5);
  expect(m.G).toBe(0);
  for (const u of us) {
    const p = poseU(u);
    expect(p.k, 'Knie Arbeitsbein').toBe(0); expect(p.J.knee).toBe(0);
    expect(p.J.farKnee, 'Standknie u=' + u).toBeGreaterThanOrEqual(5); expect(p.J.farKnee).toBeLessThanOrEqual(20);
    expect(p.th).toBeGreaterThanOrEqual(8); expect(p.th).toBeLessThanOrEqual(12); expect(p.r).toBe(0); expect(p.n).toBe(0);
    expect(p.J.hip, 'Hüfte u=' + u).toBeGreaterThanOrEqual(-20);
    expect(p.clamp).toEqual({ arm: 0, leg: 0, farArm: 0, farLeg: 0 });
    for (const [A, fr] of [[p.A, p.fr], [p.far.A, p.far.fr]]) expect(Math.max(...shoe(p, A, fr).map((q) => q.y)), 'Schuh nicht unter dem Boden u=' + u).toBeLessThanOrEqual(XM.FLOOR + 0.6);
    const cx = XM.AX + XM.com(p, 0); expect(cx, 'Schwerpunkt über dem Standfuß u=' + u).toBeGreaterThan(p.far.A.x - 8); expect(cx).toBeLessThan(p.far.A.x + 21);
    expect(dist(p.A, p.H), 'Bein gestreckt u=' + u).toBeCloseTo(84, 3);
    for (const a of X.gears.kabelzug_tief.anchors(p, KZ()).concat(X.gears.fussmanschette.anchors(p, FM()))) expect(a.d, a.n + ' u=' + u).toBeLessThanOrEqual(1.5);
  }
});
test('E4: Maße der Bausteine: Hand an der Pfostenkante, Rolle tief (höchstens 16 über dem Boden), Rolle mindestens 8 vor dem Standschuh, Manschette am Knöchel, Kabel höchstens 25 Grad gegen die Waagerechte; in allen Phasen und in den Fehlbildern', () => {
  const ps = us.map(poseU).concat([X.errorPose(name, 0), X.errorPose(name, 1)]);
  for (const p of ps) {
    const o = rolle(p), c = cuff(p);
    expect(p.clamp.arm).toBeLessThanOrEqual(1.5); expect(o.handKante).toBeLessThan(1.5); expect(o.rolleHoehe).toBeLessThanOrEqual(16); expect(o.rolleHoehe).toBeGreaterThan(5); expect(o.rolleVorn).toBeGreaterThanOrEqual(8);
    expect(c.schluss).toBeLessThan(1.5); expect(c.winkel).toBeLessThanOrEqual(25);
  }
  expect(cuff(poseU(0)).winkel).toBeLessThan(10); expect(rolle(poseU(0)).rolleVorn).toBeGreaterThan(15);
});
test('E4: Mutationen: Rolle über Kniehöhe, Rolle hinter die Figur, Manschette vom Knöchel, Hand neben dem Pfosten, Standfuß verschoben werden gemeldet', () => {
  X.preview = true; try {
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'kabelzug_tief').dy = -50; x.geraet.find((g) => g.t === 'fussmanschette').py -= 50; }).join('|')).toContain('Rolle tief');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'kabelzug_tief').dx = -50; x.geraet.find((g) => g.t === 'fussmanschette').px -= 50; }).join('|')).toContain('Rolle vor der Figur');
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'fussmanschette').dy = 4; }).join('|')).toContain('Manschette am nahen Knöchel');
    expect(mutated((x) => { x.keys.forEach((k) => { k.p.hand.x -= 8; }); }).join('|')).toMatch(/Hand an der Kante|Hand erreicht den Pfosten/);
    expect(mutated((x) => { x.geraet.find((g) => g.t === 'fussmanschette').py = 120; }).join('|')).toContain('Kabel gespannt und frei');
    expect(mutated((x) => { x.keys.forEach((k) => { k.p.far.leg.x += 30; }); }).join('|')).toContain('Rolle vor der Figur');
  } finally { X.preview = false; }
  expect(withData((x) => { x.keys[2].p.far.leg.x += 4; }, motion).farA).toBeGreaterThan(0.5);
  expect(withData((x) => { x.keys[2].p.ox += 3; x.keys[2].p.far.leg.x -= 3; }, motion).H).toBeGreaterThan(0.5);
});

/* X6d-E6: Start und Ende */
test('E6: Winkel des Beins hinter der Senkrechten Start 10 bis 16, Ende 22 bis 30, gleichmäßig steigend; Ferse am Ende 4 bis 10 höher als am Start; Weg der Ferse nach hinten; Schuh dreht mit dem Bein', () => {
  const sig = (p) => Math.asin((p.H.x - p.A.x) / 84) / R, s0 = sig(poseU(0)), s1 = sig(poseU(1));
  expect(s0).toBeGreaterThanOrEqual(10); expect(s0).toBeLessThanOrEqual(16); expect(s1).toBeGreaterThanOrEqual(22); expect(s1).toBeLessThanOrEqual(30);
  let prev = -1e9; for (const u of us) { const p = poseU(u); expect(sig(p)).toBeGreaterThanOrEqual(prev - 1e-6); prev = sig(p); expect(p.fr).toBeCloseTo(sig(p) - s0, 0); }
  const dh = poseU(0).A.y - poseU(1).A.y; expect(dh).toBeGreaterThanOrEqual(4); expect(dh).toBeLessThanOrEqual(10);
  const w = poseU(0).A.x - poseU(1).A.x; expect(w).toBeGreaterThan(15); expect(w).toBeLessThan(21);
  expect(poseU(0).lift).toBeLessThan(1.5);   /* Start: Fuß knapp über dem Boden */
  expect(poseU(0).A.x).toBeLessThan(poseU(0).far.A.x - 10);   /* etwas hinter dem Standfuß */
});
test('E8: Live-Wert „Ferse nach hinten“ steigt vom Start an von 0 auf rund 18 cm und fällt nie unter 0', () => {
  const v = (p) => Math.round(Math.max(0, (poseU(0).A.x - p.A.x) * XM.CM));
  expect(v(poseU(0))).toBe(0); expect(v(poseU(1))).toBeGreaterThanOrEqual(17); expect(v(poseU(1))).toBeLessThanOrEqual(19);
});

/* X6d-E10: Fehlbilder zeigen nur die genannte Abweichung */
test('E10 (X6d-3): Fehlbild 1 (Oberkörper weit vorgebeugt): th 33 bis 37, r 0, Knöchel, Hüfte, Hand und Standfuß wie in der richtigen Endstellung, Kopf links von der Pfostenkante, Hand erreicht den Pfosten; der Hohlkreuz-Test und der Bogen-Test entfallen (Fehlbild Hohlkreuz entfällt)', () => {
  const f = X.errorPose(name, 0), r = poseU(1);
  expect(f.th).toBeGreaterThanOrEqual(33); expect(f.th).toBeLessThanOrEqual(37); expect(f.r).toBe(0); expect(f.k).toBe(0);
  for (const k of ['A', 'H', 'G']) expect(dist(f[k], r[k]), k).toBeLessThanOrEqual(0.5); expect(dist(f.far.A, r.far.A)).toBeLessThanOrEqual(0.5);
  expect(f.HD.x).toBeLessThan(rolle(f).kante); expect(rolle(f).handKante).toBeLessThan(1.5); expect(f.clamp.arm).toBeLessThanOrEqual(1.5); expect(f.J.hip).toBeGreaterThanOrEqual(-20);
});
test('E10: Fehlbild 2 (Arbeitsbein gebeugt): Oberschenkel 26 Grad hinter der Senkrechten, Knie 60 Grad, Hüfte, Rumpf, Hand und Standfuß wie am Ende', () => {
  const f = X.errorPose(name, 1), r = poseU(1);
  expect(f.k).toBe(60); expect(f.J.knee).toBe(60);
  for (const k of ['H', 'S', 'HD', 'G']) expect(dist(f[k], r[k]), k).toBeLessThanOrEqual(0.5); expect(dist(f.far.A, r.far.A)).toBeLessThanOrEqual(0.5);
  expect(Math.atan2(f.H.x - f.K.x, f.K.y - f.H.y) / R).toBeCloseTo(26, 3);
  expect(f.A.x).toBeLessThan(f.K.x - 35); expect(Math.abs(f.A.y - f.K.y)).toBeLessThan(5);   /* Unterschenkel zeigt nach hinten */
  expect(dist(f.K, r.K)).toBeLessThan(0.5);   /* Knie liegt wie am Ende (Oberschenkel gleich) */
  expect(f.th).toBe(r.th);
});

/* X6d-E14: Markierungen */
test('E14: Markierungen: fünf, Spitzen paarweise mindestens 12, Kreise mindestens 18, Linien queren weder Beine noch Kabel noch Kopf noch Rumpf noch Arme (41 Phasen)', () => {
  for (const u of us) {
    const p = poseU(u), c = cuff(p), m = d.punkte.map((q) => X.draw.markPts(p, q.ort)), F = p.far;
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) { expect(dist(m[i].from, m[j].from), 'Spitzen ' + (i + 1) + (j + 1) + ' u=' + u).toBeGreaterThanOrEqual(12); expect(dist(m[i].to, m[j].to), 'Kreise ' + (i + 1) + (j + 1)).toBeGreaterThanOrEqual(18); }
    const segs = [[p.H, p.K, 7.5], [p.K, p.A, 5.3], [F.H, F.K, 7.5], [F.K, F.A, 5.3], [p.S, p.E, 4.8], [p.E, p.W, 4], [F.S, F.E, 4.8], [F.E, F.W, 4], [c.ring, { x: c.px, y: c.py }, 1.5]]; for (let i = 0; i < p.sp.length - 1; i++) segs.push([p.sp[i], p.sp[i + 1], 10.5]);
    m.forEach((mk, n) => { for (let t = 0; t <= 1; t += .05) { const q = { x: mk.from.x + (mk.to.x - mk.from.x) * t, y: mk.from.y + (mk.to.y - mk.from.y) * t }; if (dist(q, mk.from) < 7) continue;
      expect(dist(q, p.HD), 'Kopf, Markierung ' + (n + 1)).toBeGreaterThan(9.5); for (const s of segs) expect(segd(q, s[0], s[1]), 'Markierung ' + (n + 1) + ' u=' + u).toBeGreaterThan(s[2] + 0.3); } });
  }
});

/* X6d-E15: Texte zeichengenau aus der Tabelle im Plan */
test('Texte: jeder Schlüssel der Tabelle im Bauplan X6d steht zeichengenau in de und en (en mit typografischen Anführungszeichen); 54 Schlüssel', () => {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('## Bauplan X6d')), tab = [];
  for (let i = i0; i < lines.length && !(i > i0 && lines[i].startsWith('## ')); i++)   /* bis zur nächsten Überschrift zweiter Ebene */
    if (lines[i].startsWith('| `') && !lines[i].startsWith('| Schlüssel')) tab.push(lines[i]);
  const curly = (s) => { let o = true; return s.replace(/"/g, () => { const r = o ? '“' : '”'; o = !o; return r; }); };
  const lines3 = read('docs/PLAN-EXVIS-2.md').split('\n'), j0 = lines3.findIndex((l) => l.startsWith('## Bauplan X6d-3')), ueber = new Set();   /* X6d-3 überlagert 9 Schlüssel dieser Tabelle; sie prüft exvis2.x6d3.spec */
  for (let i = j0; i < lines3.length && !(i > j0 && lines3[i].startsWith('## ')); i++) if (lines3[i].startsWith('| `')) { const m = /^\| `([^`]+)` \|/.exec(lines3[i]); if (m) ueber.add(m[1]); }
  let n = 0, skip = 0;
  for (const ln of tab) {
    const [key, dv, ev] = ln.trim().slice(1, -1).split('|').map((c) => c.trim()); let keys, dvs, evs;
    if (/^`ph\./.test(key)) { const base = /`(ph\.\w+)\.n`/.exec(key)[1]; keys = [base + '.n'].concat([...key.matchAll(/`\.(\w)`/g)].map((m) => base + '.' + m[1])); dvs = dv.split(' / '); evs = ev.split(' / '); }
    else { keys = [key.replace(/`/g, '')]; dvs = [dv]; evs = [ev]; }
    expect(keys.length).toBe(dvs.length); expect(keys.length).toBe(evs.length);
    keys.forEach((k, j) => { if (ueber.has(k)) { skip++; return; } expect(de[P + k], 'de ' + k).toBe(dvs[j]); expect(en[P + k], 'en ' + k).toBe(curly(evs[j])); n++; });
  }
  expect(n + skip, 'Schlüssel aus der Tabelle').toBe(54);
});
test('Texte (Gegenlesen): GL-1 bis GL-5 stehen im Plan und in den Sprachdateien', () => {
  expect(de[P + 'punkt.4.s']).toContain('ISSA nennt damit die Richtung, nicht die Stellung des Knies.'); expect(en[P + 'punkt.4.s']).toContain('ISSA names the direction, not the position of the knee.');
  expect(de[P + 'fehler.2.why']).toContain('der Unterschenkel zeigt nach hinten.'); expect(de[P + 'fehler.2.why']).not.toContain('Ferse geht zum Gesäß'); expect(en[P + 'fehler.2.why']).toContain('the lower leg points backward.');
  expect(de[P + 'fehler.2.why']).toContain('Diese Anleitung zeigt die Form mit gestrecktem Bein. Ob ein gebeugtes Knie bei anderen Formen ein Fehler ist, sagt keine der zwei Quellen.');
  expect(en[P + 'fehler.2.why']).toContain('This guide shows the straight-leg form. Neither source says whether a bent knee is a mistake in other forms.');
  expect(de[P + 'sub']).toContain('Drei Quellen beschreiben die Übung in wenigen Sätzen'); expect(en[P + 'sub']).toContain('three sources describe the exercise in a few sentences');   /* X6d-3: neuer Wortlaut mit CSUN */
  expect(de[P + 'abweichung']).toContain('ISSA in vier Anleitungssätzen'); expect(en[P + 'abweichung']).toContain('ISSA in four instruction sentences');
  expect(de[P + 'bildnote']).toContain('Das Bein mit der Manschette ist im Bild das nahe, das Standbein steht dahinter.'); expect(de[P + 'bildnote']).not.toContain('das vordere');
  expect(en[P + 'bildnote']).toContain('The leg with the cuff is the near one in the picture');
});
test('Texte (E15): keine Sekunden, keine Gradzahl außer in bildnote, keine Satz- und Wiederholungszahlen, keine Gewichte, kein Wort zur Atmung außer in abweichung, kein „Glute Press“, keine Wirkungsaussage', () => {
  const keys = Object.keys(de).filter((k) => k.startsWith(P));
  for (const [L, T] of [['de', de], ['en', en]]) for (const k of keys) {
    const t = T[k], short = k.slice(P.length);
    expect(t, L + ' ' + k).not.toMatch(/Sekunde|\bsecond|\bsec\b|\d\s*s\b/i);
    expect(t, L + ' ' + k).not.toMatch(/Glute Press/);
    if (short !== 'abweichung') expect(t, L + ' ' + k).not.toMatch(/\bACE\b/);   /* ACE nur im Satz der Suche in abweichung */
    expect(t, L + ' ' + k).not.toMatch(/\bkg\b|Kilo|\blbs?\b|pounds/i);
    expect(t, L + ' ' + k).not.toMatch(/\d+\s*(x|mal|Sätze|Satz|Wiederholung|Wdh|reps?|sets?)\b/i);
    if (short !== 'bildnote') expect(t, L + ' ' + k).not.toMatch(/\d\s*(°|Grad|degrees?)/i);
    if (short !== 'abweichung') expect(t, L + ' ' + k).not.toMatch(/atm|breath|\binhale|exhale|einatm|ausatm/i);
    if (!/^quelle/.test(short)) expect(t, L + ' ' + k).not.toMatch(/stärk|trainier|aktivier|beanspruch|Muskelaufbau|strengthen|activat|\btarget|builds? |works? (the|your)/i);
  }
  expect(de[P + 'bildnote']).toContain('10 Grad'); expect(en[P + 'bildnote']).toContain('10 degrees');
  for (const k of ['ablauf.1', 'ablauf.2', 'ablauf.3', 'ablauf.4']) { expect(de[P + k + '.s']).not.toMatch(/atm/i); }
});
test('Plan: Gegenlesen-Vermerk steht in X6d-E17; freigeschaltet mit der Abnahme X6d-3, Version nicht gesetzt', () => {
  const plan = read('docs/PLAN-EXVIS-2.md'); expect(plan).toContain('E17 Gegenlesen (Opus, 21.11.): trägt mit Änderungen; Bedingung 1 trägt');
  expect(plan).toContain('GL-1 bis GL-7 übernommen'); expect(d.abgenommen).toBe(true); expect(d.abnahme).toMatch(/2b6f702/);   /* Freischaltung mit der Abnahme X6d-3 */
});
