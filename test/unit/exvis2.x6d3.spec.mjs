/* Übungsdarstellung 2, Paket X6d-3 (Glute Kickback, Blätter „Kabelzug“ und „Maschine“ mit Umschalter): Prüfung nach docs/PLAN-EXVIS-2.md („Bauplan X6d-3“ mit Gegenlesen GL-1 bis GL-14). Ohne Browser.
   Die Bit-Gleichheit der 23 freigegebenen Blätter steht in exvis2.x6d3.bit.spec.mjs. */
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
const KAB = 'Glute Kickback', MA = 'Glute Kickback|maschine', dk = X.data[KAB], dm = X.data[MA], PK = dk.texte + '.', PM = dm.texte + '.';
const FREI = true;   /* freigeschaltet mit der Abnahme (2b6f702): beide Blätter zusammen (E14) */
const R = Math.PI / 180;
const plain = (x) => JSON.parse(JSON.stringify(x));
function mut(nm, fn, f) { const orig = X.data[nm]; X.data[nm] = plain(orig); fn(X.data[nm]); try { return f ? f() : X.check(nm, TEXTE); } finally { X.data[nm] = orig; } }
const us = Array.from({ length: 41 }, (_, i) => i / 40);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const segd = (q, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0; return dist(q, { x: a.x + t * dx, y: a.y + t * dy }); };
const pm = (u) => X.pose(MA, u);
const PL = () => dm.geraet.find((g) => g.t === 'kickplatte'), PO = () => dm.geraet.find((g) => g.t === 'rumpfpolster');
const plat = (p, g) => X.gears.kickplatte.geo(p, g || PL()), pad = (p, g) => X.gears.rumpfpolster.geo(p, g || PO());
function withPreview(f) { X.preview = true; try { return f(); } finally { X.preview = false; } }
function shoe(A, fr) {
  const q = (t, a, c, b) => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];
  const L = [[-8, 7], [-8.5, -1]]; for (let i = 1; i <= 10; i++) L.push(q(i / 10, [-8.5, -1], [-2, -6], [5, -2]));
  L.push([19, 3]); for (let i = 1; i <= 10; i++) L.push(q(i / 10, [19, 3], [22, 5], [21, 7])); L.push([-8, 7]);
  const a = fr * R, c = Math.cos(a), s = Math.sin(a);
  return L.map(([x, y]) => ({ x: A.x + x * c - y * s, y: A.y + x * s + y * c }));
}
function motion() {
  const p0 = pm(0), m = { H: 0, S: 0, HD: 0, G: 0, farA: 0, farK: 0 };
  for (const u of us) { const p = pm(u); m.H = Math.max(m.H, dist(p.H, p0.H)); m.S = Math.max(m.S, dist(p.S, p0.S)); m.HD = Math.max(m.HD, dist(p.HD, p0.HD)); m.G = Math.max(m.G, dist(p.G, p0.G)); m.farA = Math.max(m.farA, dist(p.far.A, p0.far.A)); m.farK = Math.max(m.farK, dist(p.far.K, p0.far.K)); }
  return m;
}

/* ---------- Umschalter (E2, E9, GL-8) ---------- */
test('E2: ist der Teil-Datensatz nicht freigegeben (und keine Vorschau), liefert html das Blatt ohne Umschalter, Hülle und Text der Maschine; freigegeben (so ausgeliefert) erscheinen beide Blätter ohne Vorschau', () => {
  X.setTexts(de);
  expect(dk.abgenommen).toBe(true); expect(dm.abgenommen).toBe(true); expect(X.blattAktiv(dk)).toEqual([0, 1]);
  const h0 = X.html(KAB, {}, {}, {}); expect(h0.startsWith('<div class="xv2-bl"')).toBe(true); expect((h0.match(/<div class="xv2[ "]/g) || []).length).toBe(2);
  const save = dm.abgenommen; X.data[MA] = Object.assign({}, dm, { abgenommen: false });
  try {
    expect(X.blattAktiv(dk)).toEqual([]);
    const h = X.html(KAB, {}, {}, {});
    expect(h).not.toContain('xv2-bl'); expect(h).not.toContain('data-x2="blatt"'); expect(h).not.toContain('kickback_m'); expect(h).not.toContain(de[PM + 'sub']);
    expect((h.match(/<div class="xv2[ "]/g) || []).length).toBe(1); expect(h).not.toContain(' hidden');
  } finally { X.data[MA] = dm; }
  expect(dm.abgenommen).toBe(save);
});
test('E9: mit Vorschau Hülle .xv2-bl, zwei Wurzeln .xv2, genau eine ohne hidden, je ein Umschalter mit role=group, Name „Gerät“, zwei Knöpfen, im ersten Blatt „Kabelzug“ gedrückt, im zweiten „Maschine“', () => {
  X.setTexts(de);
  withPreview(() => {
    expect(X.blattAktiv(dk)).toEqual([0, 1]);
    const h = X.html(KAB, {}, {}, {}), dom = h.match(/<div class="xv2[ "][^>]*>/g);
    expect(h.startsWith('<div class="xv2-bl" data-xv2b="Glute Kickback" data-blatt="kabel">')).toBe(true); expect(h.endsWith('</div>')).toBe(true);
    expect(dom).toHaveLength(2); expect(dom[0]).not.toContain('hidden'); expect(dom[1]).toContain(' hidden'); expect(dom[0]).toContain('data-xv2="Glute Kickback"'); expect(dom[1]).toContain('data-xv2="Glute Kickback|maschine"');
    const segs = [...h.matchAll(/<div class="xv2-seg" role="group" aria-label="Gerät" style="grid-template-columns:repeat\(2,minmax\(0,1fr\)\);padding:0 6px 8px">(.*?)<\/div>/g)];
    expect(segs).toHaveLength(2);
    expect(segs[0][1]).toBe('<button type="button" data-x2="blatt" data-i="0" aria-pressed="true">Kabelzug</button><button type="button" data-x2="blatt" data-i="1" aria-pressed="false">Maschine</button>');
    expect(segs[1][1]).toBe('<button type="button" data-x2="blatt" data-i="0" aria-pressed="false">Kabelzug</button><button type="button" data-x2="blatt" data-i="1" aria-pressed="true">Maschine</button>');
    expect(h).toContain(de[PK + 'sub'].replace(/&/g, '&amp;')); expect(h).toContain(de[PM + 'sub'].replace(/&/g, '&amp;'));
    expect(h.indexOf('xv2-stage"><div class="xv2-seg"')).toBeGreaterThan(0);   /* Umschalter am Anfang der Bühne */
  });
  X.setTexts(en); withPreview(() => { const h = X.html(KAB, {}, {}, {}); expect(h).toContain('aria-label="Equipment"'); expect(h).toContain('>Cable</button>'); expect(h).toContain('>Machine</button>'); });
});
test('E9 (GL-8): ohne Teil-Datensatz ist das Blatt mit Vorschau zeichengleich mit dem Blatt ohne Feld blaetter; das bisherige html ist unverändert (html1 über Mantel)', () => {
  X.setTexts(de);
  const orig = X.data[MA]; delete X.data[MA];
  try { withPreview(() => { const a = X.html(KAB, {}, {}, {}), save = X.data[KAB]; X.data[KAB] = Object.assign({}, save); delete X.data[KAB].blaetter; try { const nz = (h) => h.replace(/bm\d+/g, 'bm'); expect(nz(X.html(KAB, {}, {}, {}))).toBe(nz(a)); }   /* die Körperkarte zählt ihre Kennung hoch */
     finally { X.data[KAB] = save; } expect(X.blattAktiv(X.data[KAB])).toEqual([]); }); }
  finally { X.data[MA] = orig; }
  /* der Teil-Datensatz allein (direkter Aufruf) ist ein einfaches Blatt ohne Umschalter */
  withPreview(() => { const h = X.html(MA, {}, {}, {}); expect(h).not.toContain('xv2-bl'); expect(h).not.toContain('data-x2="blatt"'); });
});
test('E9 (GL-8): ein Prüf-Datensatz mit drei Blättern ergibt Hülle, drei Wurzeln und drei Knöpfe (X6d-4 braucht keine Änderung an exvis2.js)', () => {
  X.setTexts(de); const T = dk.texte + '.';
  const keep = { b: dk.blaetter };
  X.data['Prüf drei'] = Object.assign(plain(dm), { teilVon: KAB, texte: 'exvis2.kickback_m' }); X.data[KAB].blaetter = [{ k: 'kabel' }, { k: 'maschine', name: MA }, { k: 'drei', name: 'Prüf drei' }]; de[T + 'wahl.3'] = 'Rolle';
  try { withPreview(() => {
    expect(X.blattAktiv(dk)).toEqual([0, 1, 2]);
    const h = X.html(KAB, {}, {}, {}), dom = h.match(/<div class="xv2[ "][^>]*>/g);
    expect(dom).toHaveLength(3); expect(dom.filter((x) => !x.includes(' hidden'))).toHaveLength(1);
    expect((h.match(/data-x2="blatt"/g) || []).length).toBe(9); expect(h).toContain('repeat(3,minmax(0,1fr))'); expect(h).toContain('>Rolle</button>');
  }); } finally { X.data[KAB].blaetter = keep.b; delete X.data['Prüf drei']; delete de[T + 'wahl.3']; X.setTexts(de); }
  expect(X.names()).not.toContain('Prüf drei');
});
test('E9.5: Mutationen am Feld blaetter werden mit „Blatt maschine: “ gemeldet', () => {
  const v = (fn) => mut(KAB, fn).join('|');
  expect(v((x) => { x.blaetter[1].name = 'Gibt es nicht'; })).toContain('Blatt maschine: Datensatz unbekannt');
  expect(mut(MA, (x) => { delete x.teilVon; }, () => X.check(KAB, TEXTE)).join('|')).toContain('Blatt maschine: teilVon fehlt');
  expect(v((x) => { x.blaetter[1].k = 'kabel'; })).toMatch(/Blatt kabel: k kommt mehrfach vor/);
  expect(v((x) => { x.blaetter[1].k = 'Maschine'; })).toContain('k fehlt oder ist nicht klein geschrieben');
  expect(mut(KAB, () => {}, () => { const t = plain(TEXTE); delete t.en[PK + 'wahl.2']; return X.check(KAB, t).join('|'); })).toContain('Blatt maschine: Text fehlt en ' + PK + 'wahl.2');
  expect(mut(KAB, () => {}, () => { const t = plain(TEXTE); delete t.de[PK + 'wahl.h']; return X.check(KAB, t).join('|'); })).toContain('Text fehlt de ' + PK + 'wahl.h');
  expect(mut(KAB, (x) => { x.abgenommen = false; }).join('|')).toContain('Blatt maschine: abgenommen:true, solange der Datensatz selbst nicht freigegeben ist');   /* Teil freigegeben bei nicht freigegebenem Blatt */
  expect(v((x) => { x.blaetter = [{ k: 'kabel' }]; })).toContain('Blätter: mindestens zwei Einträge');
  expect(v((x) => { x.blaetter[0].name = 'x'; })).toContain('der erste Eintrag ist der Datensatz selbst');
  expect(v((x) => { x.bauarten = [{ k: 'a' }, { k: 'b' }]; })).toContain('Blätter und Bauarten zugleich');
  expect(mut(MA, (x) => { x.texte = dk.texte; }, () => X.check(KAB, TEXTE)).join('|')).toContain('Blatt maschine: eigener Textpräfix fehlt');
});
test('Bestand: kein anderer Datensatz trägt blaetter oder teilVon; die Beinpresse trägt weiter bauarten; Katalog, MAP und MUS unverändert', () => {
  for (const n of X.names().filter((x) => x !== KAB && x !== MA && !/^Seitheben Maschine/.test(x))) { expect(X.data[n].blaetter, n).toBeUndefined(); expect(X.data[n].teilVon, n).toBeUndefined(); }
  expect(X.data[KAB].teilVon).toBeUndefined(); expect(dm.teilVon).toBe(KAB); expect(X.data['Beinpresse'].bauarten).toBeTruthy();
  expect(BL.exvis.map[KAB].g).toBe('Kabelzug / Maschine'); expect(BL.exvis.map[MA]).toBeUndefined(); expect(X.names()).toContain(MA);
  expect(Object.keys(X.data).filter((n) => X.data[n].texte === dm.texte)).toEqual([MA]); expect(Object.keys(X.data).filter((n) => X.data[n].texte === dk.texte)).toEqual([KAB]);
  const motor = read('src/data/exvis2.js'); expect(motor).not.toContain('Glute Kickback'); expect(motor).toContain('function html1(');
  for (const f of fs.readdirSync(path.join(ROOT, 'src/data')).filter((x) => /^exvis2\..+\.js$/.test(x) && !/^exvis2\.x6d3?\.js$/.test(x))) expect(read('src/data/' + f), f).not.toContain('Glute Kickback');
  const kat = read('src/data/exvis.js'); expect(kat).not.toContain('Glute Kickback|');
});

/* ---------- Datensätze ---------- */
test('Datensätze: beide prüfen ohne Meldung (de und en), freigegeben, Quellen und Belege nach E3 und GL-2', () => {
  withPreview(() => { expect(X.check(KAB, TEXTE)).toEqual([]); expect(X.check(MA, TEXTE)).toEqual([]); expect(X.has(KAB)).toBe(true); expect(X.has(MA)).toBe(true); });
  expect(X.has(MA)).toBe(FREI); expect(X.has(KAB)).toBe(FREI);
  expect(dk.quellen.map((q) => q.url)).toEqual(['https://www.issaonline.com/blogs/training-tips/are-you-training-your-glutes-the-wrong-way', 'https://www.unmc.edu/cfhl/_documents/cable_kickback_transcript.txt', 'https://csun.edu/src/accessibility/bgm']);
  expect(dk.quellen.every((q) => q.org === true)).toBe(true);
  expect(dk.belege).toEqual({ 'punkt.1': [0, 2], 'punkt.2': [1], 'punkt.3': [1], 'punkt.4': [0, 1], 'punkt.5': [0, 1], 'ablauf.1': [0, 1], 'ablauf.2': [0, 1, 2], 'ablauf.3': [0, 1], 'ablauf.4': [1, 2], tiefe: [1], einst: [0, 1], 'fehler.1': [1], 'fehler.2': [1], 'abbruch.1': 'regel', 'abbruch.2': 'regel', 'abbruch.3': 'regel', 'abbruch.4': 'regel' });
  expect(dk.blaetter).toEqual([{ k: 'kabel' }, { k: 'maschine', name: MA }]);
  expect(dm.quellen.map((q) => [q.url.replace(/^https:\/\/([^/]+).*/, '$1'), q.org])).toEqual([['csun.edu', true], ['kb.cybexintl.com', false], ['manualmachine.com', false]]);
  expect(dm.quellen[0].url).toBe('https://csun.edu/src/accessibility/bgm');
  expect(dm.belege).toEqual({ 'punkt.1': [1, 2], 'punkt.2': [0, 2], 'punkt.3': [0, 1, 2], 'punkt.4': [0, 1, 2], 'punkt.5': [0, 1], 'ablauf.1': [0, 1, 2], 'ablauf.2': [0, 1], 'ablauf.3': [0, 1, 2], 'ablauf.4': [0, 1], tiefe: [0, 1, 2], einst: [0, 1, 2], 'fehler.1': [1, 2], 'fehler.2': [1, 2], 'abbruch.1': 'regel', 'abbruch.2': 'regel', 'abbruch.3': 'regel', 'abbruch.4': 'regel' });
  /* GL-2: Nur Hersteller tragen punkt.1 und beide Fehlbilder; jede andere Aussage trägt Quelle 0 (CSUN) */
  expect(dm.belegOhneOrg).toEqual(['punkt.1', 'fehler.1', 'fehler.2']);
  for (const [k, v] of Object.entries(dm.belege)) { if (Array.isArray(v)) expect(v.includes(0), k).toBe(!dm.belegOhneOrg.includes(k)); }
  expect(X.belegIds(dm).sort()).toEqual(Object.keys(dm.belege).sort());
  expect(dm.texte).toBe('exvis2.kickback_m'); expect(dm.ansicht).toBe('seite'); expect(dm.geraet.map((g) => g.t)).toEqual(['boden', 'rumpfpolster', 'kickplatte']); expect(dm.geraet[0].fern).toBe('boden');
  expect(dm.muskeln).toEqual(['gesaess', 'quadrizeps']); expect(dm.werte).toEqual(['knie']); expect(dm.legende).toEqual(['muskeln', 'ruecken']); expect(dm.fuehrung).toEqual({ ruecken: true, blick: false });
  expect(dm.fehler).toHaveLength(2); expect(dm.punkte).toHaveLength(5); expect(dm.abbruch).toEqual({ n: 4, note: false }); expect(dm.ablauf).toEqual([{ a: false }, { a: false }, { a: false }, { a: false }]);
  expect(dm.stand).toBe('gestuetzt'); expect(dm.linear).toBe(true); expect(dm.keys).toHaveLength(11); expect(dm.takt).toEqual([2400, 500, 2600, 700]); expect(dm.hinweis).toBe('geraet'); expect(dm.hinweisAlt).toBeUndefined(); expect(dm.abnahme).toContain("2b6f702");
  expect(X.gears.rumpfpolster.layer).toBe('back'); expect(X.gears.kickplatte.layer).toBe('back');
  for (const k of X.textKeys(MA).concat(X.textKeysBlatt(KAB)).concat(X.uiKeys)) { expect(de[k], 'de ' + k).toBeTruthy(); expect(en[k], 'en ' + k).toBeTruthy(); }
  expect(X.textKeysBlatt(KAB)).toEqual([PK + 'wahl.h', PK + 'wahl.1', PK + 'wahl.2']);
});
test('Seitenverhältnis (12): die Bildausschnitte beider Blätter sind gleich groß, die Bühne springt beim Umschalten nicht', () => {
  expect(dm.vb.slice(2)).toEqual(dk.vb.slice(2)); expect(dm.vbErr.slice(2)).toEqual(dk.vbErr.slice(2)); expect(dm.vb).toEqual(dm.vbErr);
});

/* ---------- Geometrie der Maschine (E4 bis E7) ---------- */
test('E5/E7: Hüfte, Schulter, Kopf, Hand und Standfuß bewegen sich in 41 Phasen höchstens 0,5; Knie Start 54 bis 58, Ende 6 bis 10; Hüfte nie unter −20; Rumpf 18 bis 22; Standknie 5 bis 20; Schuh und Platte nie unter dem Boden; Schwerpunkt über dem Standfuß; alle Anker unter 1,5', () => {
  const m = motion(); for (const k of Object.keys(m).filter((x) => x !== 'farK')) expect(m[k], k).toBeLessThanOrEqual(0.5); expect(m.farK).toBeLessThanOrEqual(1.5); expect(m.G).toBe(0); expect(m.farA).toBe(0);
  const p0 = pm(0), p1 = pm(1); expect(p0.k).toBeGreaterThanOrEqual(54); expect(p0.k).toBeLessThanOrEqual(58); expect(p1.k).toBeGreaterThanOrEqual(6); expect(p1.k).toBeLessThanOrEqual(10);
  let prev = 999; for (const u of us) { const p = pm(u); if (u >= 0.3) { expect(p.k, 'Knie fällt u=' + u).toBeLessThanOrEqual(prev + 1e-9); } prev = p.k; expect(p.k).toBeLessThanOrEqual(58); }
  for (const u of us) {
    const p = pm(u);
    expect(p.th).toBeGreaterThanOrEqual(18); expect(p.th).toBeLessThanOrEqual(22); expect(p.r).toBe(0); expect(p.n).toBe(0);
    expect(p.J.hip, 'Hüfte u=' + u).toBeGreaterThanOrEqual(-20); expect(p.J.farKnee, 'Standknie u=' + u).toBeGreaterThanOrEqual(5); expect(p.J.farKnee).toBeLessThanOrEqual(20);
    expect(p.clamp).toEqual({ arm: 0, leg: 0, farArm: 0, farLeg: 0 }); expect(p.fr).toBe(22);
    for (const [A, fr] of [[p.A, p.fr], [p.far.A, p.far.fr]]) expect(Math.max(...shoe(A, fr).map((q) => q.y)), 'Schuh u=' + u).toBeLessThanOrEqual(XM.FLOOR + 0.6);
    const c = XM.AX + XM.com(p, 0); expect(c, 'Schwerpunkt u=' + u).toBeGreaterThan(p.far.A.x - 8); expect(c).toBeLessThan(p.far.A.x + 21);
    for (const a of X.gears.rumpfpolster.anchors(p, PO()).concat(X.gears.kickplatte.anchors(p, PL()))) expect(a.d, a.n + ' u=' + u).toBeLessThanOrEqual(1.5);
  }
});
test('E5: Weg des Ballens: Gerade (Abweichung höchstens 0,5), Richtung 12 bis 18 Grad über der Waagerechten, Weg 43 bis 48; Platte nie unter dem Boden', () => {
  const o = us.map((u) => plat(pm(u))); expect(Math.max(...o.map((q) => q.bahn))).toBeLessThanOrEqual(0.5);
  const a = o[0].b, b = o[40].b, w = dist(a, b), ang = Math.atan2(a.y - b.y, a.x - b.x) / R; expect(w).toBeGreaterThanOrEqual(43); expect(w).toBeLessThanOrEqual(48); expect(ang).toBeGreaterThanOrEqual(12); expect(ang).toBeLessThanOrEqual(18);
  /* tiefster Punkt der Platte (Unterkante, 2,6 unter der Sohle) in jeder Phase und in beiden Fehlbildern über der Bodenlinie */
  const ps = us.map(pm).concat([X.errorPose(MA, 0), X.errorPose(MA, 1)]);
  for (const p of ps) { const o2 = plat(p), m = o2.m; const ys = [-24, 5].flatMap((s) => [0, 2.6].map((c) => m.y + o2.sole.y * s + o2.sn.y * c)); expect(Math.max(...ys), 'Platte über dem Boden').toBeLessThanOrEqual(XM.FLOOR + 0.1); }
});
test('E6: Polster: parallel zur Rumpflinie, Rumpf liegt am Polster (alle Phasen), Hand am Griff; Polster liegt zwischen Bauch und Brust und reicht unter den Ellbogen (GL-5)', () => {
  for (const u of us) { const o = pad(pm(u)); expect(o.rumpf, 'Rumpf am Polster u=' + u).toBeLessThan(1.5); expect(o.hand).toBeLessThan(1.5); expect(o.luecke, 'Lücke Brust–Polster u=' + u).toBeGreaterThanOrEqual(0); expect(o.luecke, 'Lücke Brust–Polster u=' + u).toBeLessThanOrEqual(0.5); }   /* GK3-1: Polster liegt sichtbar an der Brust */
  const p = pm(1), o = pad(p), e = o.e, a = (q) => (q.x - 140) * e.x + (q.y - 115.5) * e.y, s = a(p.S);
  expect(s).toBeGreaterThan(40);   /* Schulter liegt über dem Polsterende (a < 46) */
  expect(a(p.E)).toBeLessThan(25);   /* Ellbogen liegt hoch auf dem Polster, Polster reicht darunter (Anfang bei 2) */
});
test('E6: Mutationen an den Bausteinen schlagen an: Polster vom Rumpf weg, Griff neben der Hand, Schiene gekippt, Platte gedreht, Standfuß verschoben', () => {
  const v = (fn) => mut(MA, fn).join('|');
  expect(v((x) => { x.geraet.find((g) => g.t === 'rumpfpolster').dc = 6; })).toContain('Rumpf am Polster');
  expect(v((x) => { x.geraet.find((g) => g.t === 'rumpfpolster').gx = 8; })).toContain('Hand am Griff');
  expect(v((x) => { x.geraet.find((g) => g.t === 'kickplatte').tilt = 5; })).toContain('Ballen auf der Bahn');
  expect(v((x) => { x.geraet.find((g) => g.t === 'kickplatte').rot = 6; })).toContain('Sohle flach an der Platte');
  expect(v((x) => { x.geraet.find((g) => g.t === 'kickplatte').dy = 4; })).toContain('Ballen auf der Bahn');
  expect(mut(MA, (x) => { x.keys[5].p.far.leg.x += 4; }, motion).farA).toBeGreaterThan(0.5);
  expect(mut(MA, (x) => { x.keys[5].p.ox += 3; x.keys[5].p.far.leg.x -= 3; }, motion).H).toBeGreaterThan(0.5);
  expect(v((x) => { x.keys.forEach((k) => { k.p.hand.x -= 8; }); })).toMatch(/Hand am Griff|Hand/);
});

/* ---------- Fehlbilder (E8, GL-1) ---------- */
test('GL-1: Fehlbild 1 der Maschine: Rumpf behält den Winkel, die Figur rückt als Ganzes nach hinten (Hüfte 10 bis 12 weiter hinten), Hände am Griff, Knie wie am Ende, Platte auf der Schiene; Hüfte über −30; Rumpf 8 bis 14 vom Polster', () => {
  const f = X.errorPose(MA, 0), r = pm(1);
  expect(f.th).toBe(r.th); expect(f.r).toBe(0); expect(f.k).toBeCloseTo(r.k, 3);
  expect(r.H.x - f.H.x).toBeGreaterThanOrEqual(10); expect(r.H.x - f.H.x).toBeLessThanOrEqual(12); expect(Math.abs(f.H.y - r.H.y)).toBeLessThan(0.5);
  expect(dist(f.G, r.G)).toBeLessThanOrEqual(0.5); expect(dist(f.far.A, r.far.A)).toBeLessThanOrEqual(0.5); expect(f.J.hip).toBeGreaterThan(-30); expect(f.J.hip).toBeLessThan(r.J.hip);
  expect(f.clamp.arm).toBeLessThanOrEqual(1.5); expect(f.clamp.farLeg).toBeLessThanOrEqual(1.5);
  const o = pad(f), q = plat(f); expect(o.rumpf).toBeGreaterThan(8); expect(o.rumpf).toBeLessThan(14); expect(o.luecke).toBeGreaterThanOrEqual(10.5);   /* GK3-1: Lücke mindestens 10,5 */ expect(o.hand).toBeLessThan(1.5);
  expect(q.bahn).toBeLessThanOrEqual(0.5); expect(q.sohle).toBeLessThan(1.5); expect(q.t).toBeGreaterThan(plat(r).t);   /* Platte läuft mit, über das richtige Ende hinaus */
  expect(X.gears.kickplatte.anchors(f, PL()).every((a) => a.d <= 1.5)).toBe(true);
  const e = dm.fehler[0]; expect(e.gelenk).toBe('Hx'); expect(e.ref).toBe(1); expect(e.mark.ring.j).toBe('sp5');
  /* GK3-1: Ring in die Lücke: Mittelpunkt zwischen Rumpfvorderkante und Polster, berührt beide */
  const nn = o.nn, sp = f.sp[5], c = (q) => (q.x - 140) * nn.x + (q.y - 115.5) * nn.y, cr = c({ x: sp.x + e.mark.ring.dx, y: sp.y + e.mark.ring.dy }), front = c(sp) + 10.5, face = o.c0;
  expect(cr).toBeGreaterThan(front); expect(cr).toBeLessThan(face); expect(cr - e.mark.ring.r).toBeLessThan(front); expect(cr + e.mark.ring.r).toBeGreaterThan(face);
});
test('E8: Fehlbild 2 der Maschine: Start, Fuß hebt von der Platte ab (Knie mindestens 10 Grad mehr gebeugt, Ballen mindestens 10 von der Bahn), Hüfte, Schulter, Hand und Standfuß wie am Start', () => {
  const f = X.errorPose(MA, 1), s = pm(0);
  expect(f.k - s.k).toBeGreaterThanOrEqual(10); for (const k of ['H', 'S', 'HD', 'G']) expect(dist(f[k], s[k]), k).toBeLessThanOrEqual(0.5); expect(dist(f.far.A, s.far.A)).toBeLessThanOrEqual(0.5);
  expect(plat(f).bahn).toBeGreaterThanOrEqual(10); expect(f.th).toBe(s.th); expect(dm.fehler[1].gelenk).toBe('k'); expect(dm.fehler[1].ref).toBe(0);
});
test('E8: Fehlbild 1 des Kabels (E3): th 33 bis 37, r 0, Knöchel, Hüfte, Hand und Standfuß höchstens 0,5 von der richtigen Endstellung, Kopf links von der Pfostenkante, Hand erreicht den Pfosten', () => {
  const f = X.errorPose(KAB, 0), r = X.pose(KAB, 1);
  expect(f.th).toBeGreaterThanOrEqual(33); expect(f.th).toBeLessThanOrEqual(37); expect(f.r).toBe(0); expect(f.k).toBe(0);
  for (const k of ['A', 'H', 'G']) expect(dist(f[k], r[k]), k).toBeLessThanOrEqual(0.5); expect(dist(f.far.A, r.far.A)).toBeLessThanOrEqual(0.5);
  const kz = dk.geraet.find((g) => g.t === 'kabelzug_tief'), o = X.gears.kabelzug_tief.geo(f, kz);
  expect(f.HD.x).toBeLessThan(o.kante); expect(o.handKante).toBeLessThan(1.5); expect(f.clamp.arm).toBeLessThanOrEqual(1.5);
  expect(f.th - r.th).toBeGreaterThanOrEqual(10); expect(dk.fehler[0].gelenk).toBe('th'); expect(dk.fehler[0].mark.ring.j).toBe('sp5');
  expect(f.J.hip).toBeGreaterThanOrEqual(-20);
});

/* ---------- Markierungen (E12) ---------- */
test('E12: Markierungen der Maschine: fünf, Spitzen paarweise mindestens 12, Kreise mindestens 18, Linien queren weder Beine noch Kopf noch Rumpf noch Arme (41 Phasen)', () => {
  for (const u of us) {
    const p = pm(u), m = dm.punkte.map((q) => X.draw.markPts(p, q.ort)), F = p.far;
    expect(m).toHaveLength(5);
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) { expect(dist(m[i].from, m[j].from), 'Spitzen ' + (i + 1) + (j + 1) + ' u=' + u).toBeGreaterThanOrEqual(12); expect(dist(m[i].to, m[j].to), 'Kreise ' + (i + 1) + (j + 1)).toBeGreaterThanOrEqual(18); }
    const segs = [[p.H, p.K, 7.5], [p.K, p.A, 5.3], [F.H, F.K, 7.5], [F.K, F.A, 5.3], [p.S, p.E, 4.8], [p.E, p.W, 4], [F.S, F.E, 4.8], [F.E, F.W, 4]]; for (let i = 0; i < p.sp.length - 1; i++) segs.push([p.sp[i], p.sp[i + 1], 10.5]);
    m.forEach((mk, n) => { for (let t = 0; t <= 1; t += .05) { const q = { x: mk.from.x + (mk.to.x - mk.from.x) * t, y: mk.from.y + (mk.to.y - mk.from.y) * t }; if (dist(q, mk.from) < 7) continue;
      expect(dist(q, p.HD), 'Kopf, Markierung ' + (n + 1)).toBeGreaterThan(9.5); for (const s of segs) expect(segd(q, s[0], s[1]), 'Markierung ' + (n + 1) + ' u=' + u).toBeGreaterThan(s[2] + 0.3); } });
  }
  expect(dm.punkte.map((q) => q.ort.ziel)).toEqual(['sp5', 'G', 'far.K', 'A', 'H']);
});

/* ---------- Texte (E13) ---------- */
function tabellen() {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('## Bauplan X6d-3')), tab = { k: [], m: [] };
  let cur = null;
  for (let i = i0; i < lines.length && !(i > i0 && lines[i].startsWith('## ')); i++) {
    if (lines[i].startsWith('| Schlüssel `exvis2.kickback_m.`')) cur = 'm'; else if (lines[i].startsWith('| Schlüssel `exvis2.kickback.`')) cur = 'k';
    else if (cur && lines[i].startsWith('| `')) tab[cur].push(lines[i]);
  }
  return tab;
}
const curly = (s) => { let o = true; return s.replace(/"/g, () => { const r = o ? '“' : '”'; o = !o; return r; }); };
function liesTabelle(rows) {
  const out = [];
  for (const ln of rows) {
    const [key, dv, ev] = ln.trim().slice(1, -1).split('|').map((c) => c.trim());
    if (/^`ph\./.test(key)) { const base = /`(ph\.\w+)\.n`/.exec(key)[1], keys = [base + '.n'].concat([...key.matchAll(/`\.(\w)`/g)].map((m) => base + '.' + m[1])), dvs = dv.split(' / '), evs = ev.split(' / '); expect(keys.length).toBe(dvs.length); keys.forEach((k, j) => out.push([k, dvs[j], evs[j]])); }
    else out.push([key.replace(/`/g, ''), dv, ev]);
  }
  return out;
}
test('Texte (E13 a): Tabelle 1 des Bauplans X6d-3 überlagert die Tabelle des Bauplans X6d: 58 Schlüssel exvis2.kickback.* stehen zeichengenau in de und en', () => {
  const lines = read('docs/PLAN-EXVIS-2.md').split('\n'), i0 = lines.findIndex((l) => l.startsWith('## Bauplan X6d:')), alt = [];
  for (let i = i0; i < lines.length && !(i > i0 && lines[i].startsWith('## ')); i++) if (lines[i].startsWith('| `') && !lines[i].startsWith('| Schlüssel')) alt.push(lines[i]);
  const map = new Map(); for (const [k, d, e] of liesTabelle(alt)) map.set(k, [d, e]); for (const [k, d, e] of liesTabelle(tabellen().k)) map.set(k, [d, e]);
  expect(map.size).toBe(58);
  for (const [k, [d, e]] of map) { expect(de[PK + k], 'de ' + k).toBe(d); expect(en[PK + k], 'en ' + k).toBe(curly(e)); }
  expect(Object.keys(de).filter((k) => k.startsWith(PK))).toHaveLength(58); expect(Object.keys(en).filter((k) => k.startsWith(PK))).toHaveLength(58);
});
test('Texte (E13 b): Tabelle 2 des Bauplans X6d-3: 55 Schlüssel exvis2.kickback_m.* stehen zeichengenau in de und en', () => {
  const rows = liesTabelle(tabellen().m); expect(rows).toHaveLength(55);
  for (const [k, d, e] of rows) { expect(de[PM + k], 'de ' + k).toBe(d); expect(en[PM + k], 'en ' + k).toBe(curly(e)); }
  expect(Object.keys(de).filter((k) => k.startsWith(PM))).toHaveLength(55); expect(Object.keys(en).filter((k) => k.startsWith(PM))).toHaveLength(55);
  for (const k of Object.keys(de).filter((x) => x.startsWith('exvis2.kickback'))) expect(de[k] + en[k]).not.toMatch(/[\u{1F300}-\u{1FAFF}←-⇿☀-➿]/u);
});
test('Texte (E13 c): beide Blätter: keine Sekunden, keine Gradzahl außer in bildnote, keine Satz- und Wiederholungszahlen, keine Gewichte, kein Wort zur Atmung außer in abweichung, keine Wirkungsaussage', () => {
  for (const [P, tab] of [[PM, 'm'], [PK, 'k']]) {
    const keys = Object.keys(de).filter((k) => k.startsWith(P));
    for (const [L, T] of [['de', de], ['en', en]]) for (const k of keys) {
      const t = T[k], short = k.slice(P.length);
      expect(t, L + ' ' + k).not.toMatch(/Sekunde|\bsecond|\bsec\b|\d\s*s\b/i); expect(t, L + ' ' + k).not.toMatch(/\bkg\b|Kilo|\blbs?\b|pounds/i);
      expect(t, L + ' ' + k).not.toMatch(/\d+\s*(x|mal|Sätze|Satz|Wiederholung|Wdh|reps?|sets?)\b/i);
      if (short !== 'bildnote') expect(t, L + ' ' + k).not.toMatch(/\d\s*(°|Grad|degrees?)/i);
      if (short !== 'abweichung') expect(t, L + ' ' + k).not.toMatch(/atm|breath|\binhale|exhale|einatm|ausatm/i);
      if (!/^quelle/.test(short)) expect(t, L + ' ' + k).not.toMatch(/stärk|trainier|aktivier|beanspruch|Muskelaufbau|strengthen|activat|\btarget|builds? |works? (the|your)/i);
    }
  }
  expect(de[PM + 'bildnote']).toContain('20 Grad nach vorn'); expect(de[PM + 'bildnote']).toContain('56 Grad'); expect(de[PM + 'bildnote']).toContain('8 Grad'); expect(en[PM + 'bildnote']).toContain('20 degrees'); expect(en[PM + 'bildnote']).toContain('56 degrees');
  const p0 = pm(0), p1 = pm(1), th = Math.round(p0.th), k0 = Math.round(p0.k), k1 = Math.round(p1.k);   /* die Zahlen der bildnote sind die des Bilds */
  expect([th, k0, k1]).toEqual([20, 56, 8]);
});
test('Texte (E13 d): jeder Satz der Maschine mit einer Anweisung nennt CSUN, Life Fitness oder Cybex (punkt.*.s, ablauf.*.s, tiefe.s, einst.s, fehler.*.why und .fix)', () => {
  const keys = Object.keys(de).filter((k) => k.startsWith(PM) && /^(punkt\.\d\.s|ablauf\.\d\.s|tiefe\.s|einst\.s|fehler\.\d\.(why|fix))$/.test(k.slice(PM.length)));
  expect(keys).toHaveLength(5 + 4 + 2 + 4);
  for (const k of keys) { expect(de[k], k).toMatch(/CSUN|Life Fitness|Cybex/); expect(en[k], k).toMatch(/CSUN|Life Fitness|Cybex/); }
});
test('Texte (Gegenlesen): GL-1, GL-2, GL-3, GL-4, GL-9, GL-10, GL-11 stehen im Plan und in den Sprachdateien', () => {
  /* GL-1 */
  expect(de[PM + 'fehler.1.why']).toContain('Die Platte ist hinten, und der Oberkörper hat sich vom Polster gelöst.'); expect(de[PM + 'fehler.1.why']).not.toMatch(/aufgerichtet/); expect(de[PM + 'fehler.1.why']).toContain('nennen keine Folge eines Fehlers.'); expect(en[PM + 'fehler.1.why']).toContain('name no consequence of a mistake.'); expect(de[PM + 'sub']).toContain('Jede Anweisung unten nennt, von wem sie stammt.'); expect(en[PM + 'sub']).toContain('Every instruction below names where it comes from.');   /* GK3-2, GK3-4 */ expect(en[PM + 'fehler.1.why']).not.toMatch(/straightened/);
  expect(de[PM + 'bildnote']).toContain('Life Fitness schreibt „aufrecht am Polster“; im Bild liegt der Oberkörper an einem schrägen Polster und ist 20 Grad nach vorn geneigt (Schemawert).');
  expect(en[PM + 'bildnote']).toContain('Life Fitness writes “upright on the pad”; in the picture the torso rests on an angled pad and is leaned 20 degrees forward (schematic value).');
  /* GL-2 */
  expect(de[PM + 'abweichung']).toContain('Nur auf Hersteller stützen sich: der Punkt „Oberkörper am Polster“ und beide Fehlbilder.'); expect(en[PM + 'abweichung']).toContain('Resting on manufacturers only: the point “Torso on the pad” and both wrong-form pictures.');
  /* GL-3 */
  expect(de[PM + 'abweichung']).toContain('Wie weit das Knie des Arbeitsbeins am Start gebeugt ist, sagt keine Quelle.'); expect(de[PM + 'abweichung']).toContain('und sagt nicht, welches Knie gemeint ist.'); expect(de[PM + 'abweichung']).not.toContain('weil die Platte im Schema über dem Boden bleiben muss');
  expect(de[PM + 'tiefe.s']).toContain('Wie die Startstellung aussieht, beschreibt keine Quelle genauer als: ein Fuß auf der Platte, Knie leicht gebeugt (Life Fitness, beim Einstellen).'); expect(en[PM + 'tiefe.s']).toContain('(Life Fitness, under setup).');
  /* GL-4 */
  expect(de[PM + 'punkt.3.s']).toContain('Cybex schreibt für seine Maschine: Unterschenkel und Unterarme auf die Polster legen; ob du dabei stehst oder kniest, sagt Cybex nicht.'); expect(de[PM + 'punkt.3.s']).not.toContain('ruht der Unterschenkel dieses Beins');
  expect(de[PM + 'bildnote']).toContain('Cybex ein Bauchpolster, Polster für Unterschenkel und Unterarme und eine Fußstange.'); expect(de[PM + 'abweichung']).toContain('ist ein Schluss dieser Anleitung.'); expect(de[PM + 'abweichung']).not.toContain('steht man nicht auf dem anderen Bein.');
  expect(en[PM + 'abweichung']).toContain('is a conclusion of this guide.');
  /* GL-9, GL-10 */
  expect(de[PM + 'abweichung']).toContain('Die Muskelkarte unten gilt für die Übung insgesamt und zeigt nur das Gesäß.'); expect(en[PM + 'abweichung']).toContain('The muscle map below applies to the exercise as a whole and shows only the gluteus.');
  expect(de[PM + 'ablauf.4.s']).toContain('Life Fitness schreibt: die Fußplatte drehen und mit dem anderen Bein wiederholen.'); expect(de[PM + 'ablauf.4.s']).not.toContain('umstellen');
  /* GL-11 */
  expect(de[PK + 'fehler.1.why']).toContain('Die Richtung nennt UNMC nicht; das Bild zeigt die Neigung nach vorn wie die richtige Haltung.'); expect(en[PK + 'fehler.1.why']).toContain('UNMC does not name the direction; the picture shows the lean forward, like the correct position.');
  expect(de[PK + 'fehler.1.h']).toBe('Oberkörper weit vorgebeugt'); expect(de[PK + 'fehler.1.fix']).toContain('(UNMC)');
  expect(de[PK + 'sub']).toContain('CSUN'); expect(de[PK + 'quelle.3']).toContain('Gluteus Extension');
  const plan = read('docs/PLAN-EXVIS-2.md');
  expect(plan).toContain('Marquette: `org:false` nach AS-E8 (eigene Adresse der Sportmannschaften)'); expect(plan).toContain('### Entscheidungen beim Bau X6d-3');
  expect(plan).toContain('GL-1'); expect(plan).toContain('Umgang mit dem Gegenlesen');
});
test('E14: beide Blätter zusammen freigeschaltet (abgenommen:true, abnahme mit der Abnahme-Nummer), BELEGE-Abschnitt für beide Blätter vorhanden (GL-6)', () => {
  expect(dk.abgenommen).toBe(true); expect(dm.abgenommen).toBe(true); expect(dk.abnahme).toMatch(/2b6f702/); expect(dm.abnahme).toBe(dk.abnahme);
  const b = read('docs/design-2.0/BELEGE-EXVIS2.md'); expect(b).toContain('Glute Kickback|maschine'); expect(b).toContain('Glute Kickback'); expect(b).toMatch(/Paket X6d-3/); expect(b).toMatch(/freigegeben mit der Abnahme 2b6f702/);
  const bx = read('docs/design-2.0/BELEGE-X6D-GLUTE-KICKBACK.md'); expect(bx).toContain('## X6d-3'); for (const s of ['M1.5', 'M2.6', 'M3.5', 'Q7.9']) expect(bx, s).toContain(s);
});
