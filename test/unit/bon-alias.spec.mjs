/* Bon-Zuordnung: Gedächtnis BL.nutri.alias (src/core/46-nutrigen.js, Paket B1, docs/SCHLAF-BONS-PLAN.md Abschnitt 6).
   Läuft ohne Browser: vm-Kontext mit BL-Stub und Speicher im Arbeitsspeicher (wie nutri.spec.mjs). Die Uhr läuft in Schritten, damit `t` verschieden ist. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const plain = (x) => JSON.parse(JSON.stringify(x));

function makeStore() {
  const db = {};
  return {
    db,
    collection: () => ({ get: async () => ({ docs: [] }) }),
    doc: (p) => { const [c, id] = p.split('/'); return { get: async () => ({ id, exists: !!(db[c] && db[c][id]), data: () => JSON.parse(JSON.stringify(db[c][id])) }), set: async (v) => { (db[c] = db[c] || {})[id] = JSON.parse(JSON.stringify(v)); } }; }
  };
}
function load() {
  const store = makeStore(), events = [];
  let tick = Date.parse('2026-11-06T10:00:00Z') / 1000;
  class StepDate extends Date {
    constructor(...a) { if (a.length === 0) super(tick++ * 1000); else super(...a); }
    static now() { return tick * 1000; }
  }
  const BL = { emit: (...a) => events.push(a), on: () => () => {}, store: async () => store, data: {} };
  const ctx = vm.createContext({ BL, window: {}, console, Math, Date: StepDate, JSON, Object, Array, isFinite, String, Number, Promise, Set });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/46-nutrigen.js'), 'utf8'), ctx, { filename: '46-nutrigen.js' });
  return { A: BL.nutri.alias, N: BL.nutri, store, events };
}
const doc = (store) => store.db.config && store.db.config.bon_zuordnung;

test.describe('BL.nutri.alias', () => {
  test('key normalisiert Laden und Artikel (Groß/Klein, Umlaute, Satzzeichen, Mehrfach-Leerzeichen); Packungsgröße bleibt Teil des Schlüssels', () => {
    const { A } = load();
    expect(A.key('REWE', 'JA! SKYR NATUR 500G')).toBe('rewe|ja skyr natur 500g');
    expect(A.key('REWE', 'ja!  Skyr   Natur 500g')).toBe(A.key('rewe', 'JA! SKYR NATUR 500G'));
    expect(A.key('Lidl Plus', 'Hirtenkäse')).toBe('lidl_plus|hirtenkaese');
    expect(A.key('REWE', 'Skyr 500g')).not.toBe(A.key('REWE', 'Skyr 150g'));
    expect(A.key('', 'Brot')).toBe('x|brot');
  });

  test('remember schreibt config/bon_zuordnung {v:1, map}, zählt n hoch, meldet bon:zuordnung; lookup findet den Eintrag', async () => {
    const { A, store, events } = load();
    expect(await A.lookup('REWE', 'ja! Skyr Natur 500g')).toBeNull();
    await A.remember('REWE', 'ja! Skyr Natur 500g', 'skyr');
    let d = plain(doc(store));
    expect(d.v).toBe(1);
    expect(Object.keys(d.map)).toEqual(['rewe|ja skyr natur 500g']);
    expect(d.map['rewe|ja skyr natur 500g']).toMatchObject({ ref: 'skyr', n: 1 });
    expect(d.map['rewe|ja skyr natur 500g'].t).toMatch(/^2026-11-06T/);
    expect(events.filter((e) => e[0] === 'bon:zuordnung')).toHaveLength(1);
    await A.remember('rewe', 'JA! SKYR NATUR 500G', 'skyr');
    d = plain(doc(store));
    expect(Object.keys(d.map)).toHaveLength(1);
    expect(d.map['rewe|ja skyr natur 500g'].n).toBe(2);
    expect(await A.lookup('REWE', 'ja! skyr natur 500g')).toMatchObject({ ref: 'skyr', n: 2, shopTreffer: true });
    await A.remember('REWE', 'ja! Skyr Natur 500g', 'skyr_natur');   // andere Zuordnung ersetzt die alte, n beginnt neu
    expect(plain(doc(store)).map['rewe|ja skyr natur 500g']).toMatchObject({ ref: 'skyr_natur', n: 1 });
  });

  test('lookup ohne Treffer im Laden: der jüngste Eintrag mit gleichem Artikel-Teil; sonst null; leere Eingaben schreiben nichts', async () => {
    const { A, store } = load();
    await A.remember('Lidl', 'Skyr Natur 500g', 'alt');
    await A.remember('Edeka', 'Skyr Natur 500g', 'neu');
    expect(await A.lookup('REWE', 'skyr natur 500g')).toMatchObject({ ref: 'neu', shopTreffer: false });
    expect(await A.lookup('Lidl', 'skyr natur 500g')).toMatchObject({ ref: 'alt', shopTreffer: true });
    expect(await A.lookup('REWE', 'skyr natur 150g')).toBeNull();
    const before = JSON.stringify(doc(store));
    await A.remember('REWE', '', 'x'); await A.remember('REWE', 'Brot', '');
    expect(JSON.stringify(doc(store))).toBe(before);
  });

  test('forget entfernt den Eintrag; all liefert die Map; Altlasten im Dokument werden ignoriert', async () => {
    const { A, store } = load();
    await A.remember('REWE', 'Brot', 'brot');
    await A.remember('REWE', 'Milch', 'milch');
    expect(Object.keys(await A.all()).sort()).toEqual(['rewe|brot', 'rewe|milch']);
    await A.forget('REWE', 'BROT');
    expect(Object.keys(await A.all())).toEqual(['rewe|milch']);
    await A.forget('REWE', 'gibt es nicht');
    store.db.config.bon_zuordnung.map['rewe|kaputt'] = { ref: 5 };
    store.db.config.bon_zuordnung.map['rewe|leer'] = null;
    expect(Object.keys(await A.all())).toEqual(['rewe|milch']);
  });

  test('Deckel 500 Einträge: die ältesten t fliegen raus', async () => {
    const { A, store } = load();
    const ops = []; for (let i = 0; i < 502; i++) ops.push({ shop: 'REWE', artikel: 'Artikel ' + i, ref: 'r' + i });
    for (let i = 0; i < 500; i += 100) await A.apply({ set: ops.slice(i, i + 100) });
    expect(Object.keys(plain(doc(store)).map)).toHaveLength(500);
    await A.remember('REWE', 'Artikel 500', 'r500');
    let keys = Object.keys(plain(doc(store)).map);
    expect(keys).toHaveLength(500);
    expect(keys).not.toContain('rewe|artikel 0');
    expect(keys).toContain('rewe|artikel 1');
    expect(keys).toContain('rewe|artikel 500');
    await A.remember('REWE', 'Artikel 1', 'r1');   // erneut gemerkt = jung, der nächste Neue verdrängt Artikel 2
    await A.remember('REWE', 'Artikel 501', 'r501');
    keys = Object.keys(plain(doc(store)).map);
    expect(keys).toHaveLength(500);
    expect(keys).toContain('rewe|artikel 1');
    expect(keys).not.toContain('rewe|artikel 2');
  });

  test('apply bündelt mehrere Änderungen in einem Schreibvorgang und einem Ereignis', async () => {
    const { A, events } = load();
    await A.remember('REWE', 'Brot', 'brot');
    events.length = 0;
    const r = await A.apply({ set: [{ shop: 'REWE', artikel: 'Milch', ref: 'milch' }, { shop: 'REWE', artikel: 'Käse', ref: 'kaese' }], del: [{ shop: 'REWE', artikel: 'Brot' }] });
    expect(r).toEqual({ ok: true, n: 3 });
    expect(Object.keys(await A.all()).sort()).toEqual(['rewe|kaese', 'rewe|milch']);
    expect(events.filter((e) => e[0] === 'bon:zuordnung')).toHaveLength(1);
  });

  test('find ist rein (ohne Speicher) und suggest liefert höchstens drei Kandidaten ohne Treffer-Duplikate', () => {
    const { A, N } = load();
    expect(A.find({ 'rewe|brot': { ref: 'b', n: 1, t: 'x' } }, 'REWE', 'Brot')).toMatchObject({ ref: 'b', shopTreffer: true });
    expect(A.find(null, 'REWE', 'Brot')).toBeNull();
    expect(N.suggest('Mibell Hirtenkäse 200g', { limit: 3 })).toEqual([]);   // ohne Basis-DB im Test-Kontext
  });
});
