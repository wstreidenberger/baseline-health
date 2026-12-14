/* Essens-Codes: Kern BL.essenscode (src/core/49-essenscode.js, docs/PLAN-ESSENSCODES.md). Läuft ohne Browser in einem vm-Kontext mit BL-Stub.
   Die QR-Matrix wird mit jsqr (unabhängig vom Zeichner) wieder gelesen. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const req = createRequire(path.join(ROOT, 'package.json'));
const qrcode = req('qrcode-generator');
const jsQR = req('jsqr');
const plain = (x) => JSON.parse(JSON.stringify(x));

/* Speicher im Arbeitsspeicher: doc(pfad).get/set/update/delete, collection(name).get */
function fakeStore(init = {}) {
  const data = new Map(Object.entries(init));
  const snap = (p) => ({ id: p.split('/').pop(), exists: data.has(p), data: () => JSON.parse(JSON.stringify(data.get(p))) });
  return {
    data,
    doc: (p) => ({ get: async () => snap(p), set: async (v) => { data.set(p, JSON.parse(JSON.stringify(v))); }, update: async (v) => { data.set(p, Object.assign({}, data.get(p), JSON.parse(JSON.stringify(v)))); }, delete: async () => { data.delete(p); } }),
    collection: (c) => ({ get: async () => ({ docs: [...data.keys()].filter((k) => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map((k) => snap(k)) }) })
  };
}
function load({ foods = {}, codes = {}, prof = null, warn = null, now = 1760000000000 } = {}) {
  const init = {};
  for (const [id, f] of Object.entries(foods)) init['lebensmittel/' + id] = f;
  for (const [id, c] of Object.entries(codes)) init['er_codes/' + id] = c;
  const store = fakeStore(init), calls = [];
  const BL = {
    emit() {}, on() { return () => {}; }, t: (k) => k, store: async () => store,
    nutri: { profil: { load: async () => prof }, checkFood: (f) => (warn ? warn(f) : { warnungen: [] }), formName: (x) => x, concepts: () => [] },
    toolsWrite: { tool: (n) => ({ name: n }) },
    guard: {
      wrapTools: () => [{ execute: async (inp) => { calls.push(plain(inp)); return { status: 'eingetragen', eintrag_id: 'E' + calls.length }; } }],
      proposals: { undo: async () => ({ ok: true }), apply: async () => ({ ok: true }) }
    }
  };
  let t = now;
  const ctx = vm.createContext({ BL, console, Math, Date, JSON, Object, Array, String, Number, Promise, RegExp, Set, Error, Uint8Array, isFinite, setTimeout, window: { __blLibs: { qrcode, jsQR }, crypto: globalThis.crypto }, crypto: globalThis.crypto });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/49-essenscode.js'), 'utf8'), ctx, { filename: '49-essenscode.js' });
  BL.essenscode._test.now(() => t);
  return { BL, E: BL.essenscode, store, calls, tick: (ms) => { t += ms; } };
}
/* Matrix als Bild (Graustufen, RGBA) mit Rand und Vergrößerung, für den unabhängigen Leser */
function bildAus(m, px = 8, rand = 4) {
  const n = m.length + 2 * rand, w = n * px, d = new Uint8ClampedArray(w * w * 4).fill(255);
  for (let r = 0; r < m.length; r++) for (let c = 0; c < m.length; c++) if (m[r][c]) for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) { const i = (((r + rand) * px + y) * w + (c + rand) * px + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; }
  return { d, w };
}
const ALPHA = /^[2-9A-HJ-NP-Z]{8}$/;

test.describe('BL.essenscode Kern', () => {
  test('E1 Id: 8 Zeichen, Alphabet ohne 0 O 1 I, keine Doppel in 2000 Ids', () => {
    const { E } = load();
    const seen = new Set();
    for (let i = 0; i < 2000; i++) { const id = E.neueId(); expect(id).toMatch(ALPHA); expect(id).not.toMatch(/[01OI]/); seen.add(id); }
    expect(seen.size).toBe(2000);
  });
  test('E2 text und lies hin und zurück; fremde, leere und fast richtige Texte', () => {
    const { E } = load();
    const id = E.neueId();
    expect(E.text(id)).toBe('BASELINE:ESSEN:' + id);
    expect(plain(E.lies(E.text(id)))).toEqual({ ok: true, id });
    expect(plain(E.lies('  ' + E.text(id) + '\n'))).toEqual({ ok: true, id });
    for (const t of ['', '   ', null, undefined, 42]) expect(plain(E.lies(t))).toEqual({ ok: false, grund: 'leer' });
    for (const t of ['https://example.org', '4006381333931', 'BASELINE:ESSEN:', 'BASELINE:ESSEN:K7M2QX9', 'BASELINE:ESSEN:K7M2QX9AA', 'BASELINE:ESSEN:k7m2qx9a', 'BASELINE:ESSEN:K7M0QX9A', 'baseline:essen:K7M2QX9A', 'BASELINE:SUPP:K7M2QX9A', 'x BASELINE:ESSEN:K7M2QX9A']) expect(plain(E.lies(t)), t).toEqual({ ok: false, grund: 'fremd' });
  });
  test('E3 matrix: quadratisch, jsqr liest 20 zufällige Ids wieder zum selben Text', () => {
    const { E } = load();
    for (let i = 0; i < 20; i++) {
      const txt = E.text(E.neueId()), m = E.matrix(txt);
      expect(m.length).toBeGreaterThanOrEqual(21);
      expect(m.every((r) => r.length === m.length)).toBe(true);
      const { d, w } = bildAus(m);
      const r = jsQR(d, w, w);
      expect(r && r.data, txt).toBe(txt);
    }
  });
  test('E4 svg: schwarz auf weiß, Rand 4 Module, role img mit Namen, ohne Skript, wird gelesen', () => {
    const { E } = load();
    const txt = E.text('K7M2QX9A'), n = E.matrix(txt).length;
    const s = E.svg(txt, { name: 'Skyr <b>"Bowl"</b>' });
    expect(s).toContain('role="img"');
    expect(s).toContain('aria-label="ec.svg.label"'.replace('ec.svg.label', 'Essens-Code: Skyr &lt;b&gt;&quot;Bowl&quot;&lt;/b&gt;'));
    expect(s).toContain(`viewBox="0 0 ${n + 8} ${n + 8}"`);
    expect(s).toContain('fill="#ffffff"');
    expect(s).toContain('fill="#000000"');
    expect(s).not.toMatch(/<script|onload|<b>/i);
    /* Rand: der Pfad beginnt frühestens bei Modul 4 */
    const xs = [...s.matchAll(/M(\d+) (\d+)h/g)].map((x) => [+x[1], +x[2]]);
    expect(Math.min(...xs.map((x) => x[0]))).toBeGreaterThanOrEqual(4);
    expect(Math.min(...xs.map((x) => x[1]))).toBeGreaterThanOrEqual(4);
    /* Zeichnung stimmt mit der Matrix überein: gleiche dunkle Felder */
    const m = E.matrix(txt), dark = new Set();
    for (const p of s.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let k = 0; k < +p[3]; k++) dark.add((+p[2] - 4) + ',' + (+p[1] - 4 + k));
    let want = 0; m.forEach((r, y) => r.forEach((v, x) => { if (v) { want++; expect(dark.has(y + ',' + x)).toBe(true); } }));
    expect(dark.size).toBe(want);
  });
  test('E5 speichere, liste, hole, umbenennen, loesche; Prüfungen', async () => {
    const { E, store } = load();
    expect((await E.speichere({ name: '', items: [{ ref: 'a' }] })).grund).toBe('name');
    expect((await E.speichere({ name: 'X', items: [] })).grund).toBe('leer');
    expect((await E.speichere({ name: 'X', items: Array.from({ length: 21 }, (_, i) => ({ ref: 'a' + i })) })).grund).toBe('zuviele');
    const r = await E.speichere({ name: ' Skyr\nBowl ', items: [{ ref: 'skyr', name: 'Skyr', f: 1.5, menge_text: '150 g' }], mahlzeit: 'Frühstück' });
    expect(r.ok).toBe(true); expect(r.id).toMatch(ALPHA);
    const d = store.data.get('er_codes/' + r.id);
    expect(d).toMatchObject({ name: 'Skyr Bowl', mahlzeit: 'Frühstück', scans: 0, zuletzt: null, items: [{ ref: 'skyr', name: 'Skyr', f: 1.5, menge_text: '150 g' }] });
    expect(d.erstellt).toBe(d.geaendert);
    expect((await E.liste()).map((c) => c.name)).toEqual(['Skyr Bowl']);
    expect(plain(await E.umbenennen(r.id, 'Frühstück Skyr'))).toEqual({ ok: true });
    expect((await E.hole(r.id)).name).toBe('Frühstück Skyr');
    expect((await E.umbenennen(r.id, '  ')).grund).toBe('name');
    expect((await E.umbenennen('ZZZZZZZZ', 'x')).grund).toBe('unbekannt');
    expect(await E.hole('nope')).toBeNull();
    expect(plain(await E.loesche(r.id))).toEqual({ ok: true });
    expect(await E.hole(r.id)).toBeNull();
    expect(store.data.size).toBe(0);
  });
  test('E6 Druckblatt: je Code ein SVG und der Name, 12 je Seite, kein Skript, Namen maskiert', () => {
    const { E } = load();
    const codes = Array.from({ length: 13 }, (_, i) => ({ id: E.neueId(), name: 'Essen ' + i + (i === 3 ? ' <script>x</script>' : ''), kcal: 400 + i }));
    const h = E.blatt(codes);
    expect((h.match(/<svg /g) || []).length).toBe(13);
    expect((h.match(/<section class="seite">/g) || []).length).toBe(2);
    for (let i = 0; i < 13; i++) expect(h).toContain('Essen ' + i);
    expect(h).toContain('401 kcal');
    expect(h).not.toMatch(/<script/i);
    expect(h).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(h).toContain('repeat(3,62mm)');
    expect(h).toContain('width="45mm"');
    expect(E.blatt([])).toContain('<section class="seite"></section>');
  });
  test('E7 Sperre: 1,5 s nichts, danach bis 2 Minuten Rückfrage, mit nochmal erlaubt', async () => {
    const { E, calls, tick } = load({ foods: { skyr: { name: 'Skyr', kcal: 60 } }, codes: { K7M2QX9A: { name: 'Skyr', items: [{ ref: 'skyr', name: 'Skyr', f: 1, menge_text: '100 g' }], mahlzeit: 'Snack', scans: 0, zuletzt: null } } });
    expect((await E.trageEin('K7M2QX9A')).ok).toBe(true);
    expect(calls.length).toBe(1);
    expect((await E.trageEin('K7M2QX9A', { nochmal: true })).grund).toBe('sperre');
    tick(1499); expect((await E.trageEin('K7M2QX9A', { nochmal: true })).grund).toBe('sperre');
    tick(2); expect((await E.trageEin('K7M2QX9A')).grund).toBe('wiederholt');
    tick(118000); expect((await E.trageEin('K7M2QX9A')).grund).toBe('wiederholt');
    expect(calls.length).toBe(1);
    expect((await E.trageEin('K7M2QX9A', { nochmal: true })).ok).toBe(true);
    expect(calls.length).toBe(2);
    tick(120001); expect((await E.trageEin('K7M2QX9A')).ok).toBe(true);
    expect(calls.length).toBe(3);
  });
  test('E8 trageEin: gleiche Eingabe an log_meal wie Schnell erfassen, Zähler, Rückgängig stellt zurück', async () => {
    const { E, calls, store } = load({ foods: { skyr: { name: 'Skyr', kcal: 60 }, beeren: { name: 'Beeren', kcal: 40 } }, codes: { K7M2QX9A: { name: 'Bowl', items: [{ ref: 'skyr', name: 'Skyr', f: 1.5, menge_text: '150 g' }, { ref: 'beeren', name: 'Beeren', f: 0.5, menge_text: '50 g' }], mahlzeit: 'Frühstück', scans: 2, zuletzt: '2026-11-01T08:00:00.000Z' } } });
    const r = await E.trageEin('K7M2QX9A');
    expect(r.ok).toBe(true); expect(r.name).toBe('Bowl'); expect(r.id).toBe('E1');
    expect(calls[0]).toEqual({ items: [{ ref: 'skyr', f: 1.5, menge_text: '150 g' }, { ref: 'beeren', f: 0.5, menge_text: '50 g' }], mahlzeit: 'Frühstück' });
    expect(store.data.get('er_codes/K7M2QX9A').scans).toBe(3);
    expect(store.data.get('er_codes/K7M2QX9A').zuletzt).not.toBe('2026-11-01T08:00:00.000Z');
    expect((await r.undo()).ok).toBe(true);
    expect(store.data.get('er_codes/K7M2QX9A')).toMatchObject({ scans: 2, zuletzt: '2026-11-01T08:00:00.000Z' });
    expect((await E.trageEin('K7M2QX9A')).ok).toBe(true);   /* nach Rückgängig keine Rückfrage */
  });
  test('E9 unbekannte Id: nichts wird geschrieben; fehlendes Lebensmittel geht als Text (Q11)', async () => {
    const { E, calls, store } = load({ foods: { skyr: { name: 'Skyr', kcal: 60 } }, codes: { K7M2QX9A: { name: 'Mix', items: [{ ref: 'skyr', name: 'Skyr', f: 1, menge_text: '100 g' }, { ref: 'weg', name: 'Alter Käse', f: 1, menge_text: '30 g' }], mahlzeit: 'Snack', scans: 0, zuletzt: null } } });
    const before = JSON.stringify([...store.data]);
    expect((await E.trageEin('ZZZZZZZZ')).grund).toBe('unbekannt');
    expect((await E.trageEin('abc')).grund).toBe('unbekannt');
    expect(calls.length).toBe(0);
    expect(JSON.stringify([...store.data])).toBe(before);
    expect(await E.fehlend(await E.hole('K7M2QX9A'))).toBe(1);
    expect((await E.trageEin('K7M2QX9A')).ok).toBe(true);
    expect(calls[0].items).toEqual([{ ref: 'skyr', f: 1, menge_text: '100 g' }, { name: 'Alter Käse', menge_text: '30 g' }]);
  });
  test('E10 Warnung (Q10): ohne trotzdem wird nichts geschrieben, mit trotzdem schon', async () => {
    const warn = (f) => (f.id === 'skyr' ? { warnungen: [{ typ: 'allergen', key: 'milch', sicher: true }] } : { warnungen: [] });
    const { E, calls, store } = load({ prof: { allergene: ['milch'] }, warn, foods: { skyr: { name: 'Skyr', kcal: 60 } }, codes: { K7M2QX9A: { name: 'Skyr', items: [{ ref: 'skyr', name: 'Skyr', f: 1, menge_text: '100 g' }], mahlzeit: 'Snack', scans: 0, zuletzt: null } } });
    const r = await E.trageEin('K7M2QX9A');
    expect(r.ok).toBe(false); expect(r.grund).toBe('warnung');
    expect(r.warnungen[0].name).toBe('Skyr');
    expect(calls.length).toBe(0);
    expect(store.data.get('er_codes/K7M2QX9A').scans).toBe(0);
    const r2 = await E.trageEin('K7M2QX9A', { trotzdem: true });
    expect(r2.ok).toBe(true); expect(calls.length).toBe(1);
    const w = await E.warnungen(await E.hole('K7M2QX9A'));
    expect(w.length).toBe(1);
  });
  test('E11 Anzeige: kcal, Zeile, fehlend', async () => {
    const { E } = load({ foods: { skyr: { name: 'Skyr', kcal: 60 }, beeren: { name: 'Beeren', kcal: 40 } } });
    const i = await E.info({ items: [{ ref: 'skyr', f: 1.5, menge_text: '150 g' }, { ref: 'beeren', f: 0.5 }, { ref: 'x', name: 'Weg' }] });
    expect(i.kcal).toBe(110); expect(i.fehlend).toBe(1);
    expect(i.zeile).toBe('Skyr (150 g) · Beeren · Weg');
  });
  test('E_A1 Gleichzeitig: zwei Aufrufe mit Promise.all ergeben genau einen Eintrag, der zweite bekommt „sperre“', async () => {
    const { E, calls, store } = load({ foods: { skyr: { name: 'Skyr', kcal: 60 } }, codes: { K7M2QX9A: { name: 'Skyr', items: [{ ref: 'skyr', name: 'Skyr', f: 1, menge_text: '100 g' }], mahlzeit: 'Snack', scans: 0, zuletzt: null } } });
    const [a, b] = await Promise.all([E.trageEin('K7M2QX9A'), E.trageEin('K7M2QX9A')]);
    expect([a.ok, b.ok].filter(Boolean).length).toBe(1);
    expect([a, b].filter((r) => !r.ok)[0].grund).toBe('sperre');
    expect(calls.length).toBe(1);
    expect(store.data.get('er_codes/K7M2QX9A').scans).toBe(1);
  });
  test('E_H2 „Noch einmal“ (nochmal ohne trotzdem) prüft die Allergene erneut', async () => {
    let an = false;
    const warn = (f) => (an && f.id === 'skyr' ? { warnungen: [{ typ: 'allergen', key: 'milch', sicher: true }] } : { warnungen: [] });
    const { E, calls, tick } = load({ prof: { allergene: [] }, warn, foods: { skyr: { name: 'Skyr', kcal: 60 } }, codes: { K7M2QX9A: { name: 'Skyr', items: [{ ref: 'skyr', name: 'Skyr', f: 1, menge_text: '100 g' }], mahlzeit: 'Snack', scans: 0, zuletzt: null } } });
    expect((await E.trageEin('K7M2QX9A')).ok).toBe(true);
    an = true; tick(5000);
    const r = await E.trageEin('K7M2QX9A', { nochmal: true });
    expect(r.ok).toBe(false); expect(r.grund).toBe('warnung');
    expect(calls.length).toBe(1);
    expect((await E.trageEin('K7M2QX9A', { nochmal: true, trotzdem: true })).ok).toBe(true);
    expect(calls.length).toBe(2);
  });
});
