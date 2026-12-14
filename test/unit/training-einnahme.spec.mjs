/* Einnahme-Frage beim Trainingsstart (docs/PLAN-TRAINING-EINNAHME.md 7.1): trainingKind, prePkgs, pickPrePkg, preStatus, bedingte Pakete in Adhärenz, Raster, Tagesstand und Snapshot,
   preTraining gegen einen Speicher im Arbeitsspeicher. Läuft ohne Browser (vm-Kontext wie autofill.spec.mjs), Uhr fest auf 2026-11-04 12:00. Nur synthetische Eingaben. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { mergeI18n } from '../../build/i18n-merge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));
const I18N = mergeI18n(ROOT);

let FIXED = Date.parse('2026-11-04T12:00:00');
class FixedDate extends Date {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}

function makeStore(init) {
  const db = JSON.parse(JSON.stringify(init || {}));
  const snap = (c, id) => ({ id, exists: !!(db[c] && db[c][id] !== undefined), data: () => JSON.parse(JSON.stringify(db[c][id])) });
  const q = (c, f) => ({
    get: async () => ({ docs: Object.keys(db[c] || {}).filter((id) => f(db[c][id])).map((id) => snap(c, id)) }),
    where: (field, op, val) => q(c, (d) => f(d) && (op === '==' ? d[field] === val : op === '>=' ? String(d[field] || '') >= val : true)),
    limit: () => q(c, f),
    onSnapshot: () => () => {}
  });
  const parts = (p) => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
  const writes = [];
  return {
    db, writes,
    collection: (c) => q(c, () => true),
    doc: (p) => {
      const [c, id] = parts(p);
      return {
        get: async () => snap(c, id),
        set: async (v) => { writes.push(p); (db[c] = db[c] || {})[id] = JSON.parse(JSON.stringify(v)); },
        update: async (v) => { Object.assign(db[c][id], JSON.parse(JSON.stringify(v))); },
        delete: async () => { if (db[c]) delete db[c][id]; },
        onSnapshot: () => () => {}
      };
    }
  };
}

function load(opts = {}) {
  const store = opts.store || makeStore(opts.db);
  const events = [], toasts = [];
  const L = {};
  const BL = {
    emit: (...a) => events.push(a), on: (ev, fn) => { (L[ev] = L[ev] || []).push(fn); return () => {}; }, store: async () => store, data: {},
    t: (key, params) => { const m = I18N.maps.de; let s = m[key]; if (s === undefined) return key; if (params) { s = s.replace(/\{(\w+), plural, one \{([^}]*)\} other \{([^}]*)\}\}/g, (m, k, one, other) => (params[k] === 1 ? one : other).replace('#', params[k])); Object.keys(params).forEach((k) => { s = s.split('{' + k + '}').join(String(params[k])); }); } return s; },
    ui: { esc: (s) => String(s), ext: { add() {}, on() {} }, icon: () => '', toast: (t, o) => toasts.push([t, o]) },
    nav: { register() {} }, i18n: { whenReady() {}, date: (s) => s, num: (x) => String(x) }
  };
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  const ctx = vm.createContext({
    BL, console, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set, Error, RegExp, setTimeout, clearTimeout,
    clone: (o) => JSON.parse(JSON.stringify(o)), isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x), pad2,
    isoDaysAgo: (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); },
    rows: (snap) => (snap && snap.docs ? snap.docs : []).filter((d) => d.exists !== false).map((d) => Object.assign({ id: d.id }, d.data())),
    need: async () => store, cap: (o) => o, window: {}
  });
  for (const f of ['08-util-day.js', '41-tools-write.js', '77-ext-log.js', '78-autofill.js']) vm.runInContext(read('src/core/' + f), ctx, { filename: f });
  return { BL, A: BL.autofill, P: BL.autofill.pure, store, events, toasts, fire: (ev, ...a) => (L[ev] || []).forEach((fn) => fn(...a)) };
}


const ITEMS = {
  mag: { name: 'Magnesium', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'] },
  d3: { name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'] },
  pre: { name: 'Pre', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Pre-Workout'] },
  post: { name: 'Post', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Post Workout'] },
  boo: { name: 'Booster', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Training morgens', 'Training abends'], zutaten: 'Citrullin, 6 g\nBeta-Alanin, 3 g\nHilfsstoff, 1 g' },
  kof: { name: 'Koffein', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Training morgens'], zutaten: 'Koffein, 200 mg' },
  pau: { name: 'Pausiert', kategorie: 'Supplement', status: 'pausiert', einnahmezeit: ['Training nachts'] }
};
const itemList = (o = ITEMS) => Object.keys(o).map((id) => Object.assign({ id }, o[id]));
const logDoc = (datum, zeit, items, quelle = 'app') => ({ datum, zeit, items, t: 1, quelle });
const TODAY = '2026-11-04';

test.describe('Trainingspakete: reine Funktionen', () => {
  test('T1 trainingKind', () => {
    const { BL } = load();
    for (const z of ['Pre-Workout', 'Training morgens', 'training abends', 'Workout', 'Vor dem Training']) expect(BL.intake.trainingKind(z), z).toBe('pre');
    for (const z of ['Post Workout', 'Post-Training']) expect(BL.intake.trainingKind(z), z).toBe('post');
    for (const z of ['Morgens', 'Sleep', 'Nachmittags', 'Mit dem Kaffee', 'Mittags']) expect(BL.intake.trainingKind(z), z).toBe(null);
  });

  test('T2 defaultPkgOn nach der Umstellung', () => {
    const { P } = load();
    for (const z of ['Morgens', 'Mittags', 'Sleep', 'Abends', 'Mit dem Kaffee', 'Nachmittags']) expect(P.defaultPkgOn(z), z).toBe(true);
    for (const z of ['Pre-Workout', 'Post Workout', 'Training morgens', 'training abends', 'Workout']) expect(P.defaultPkgOn(z), z).toBe(false);
  });

  test('T3 prePkgs: Anzeigereihenfolge, nur aktive', () => {
    const { BL } = load();
    const items = itemList({
      a: { name: 'A', status: 'aktiv', einnahmezeit: ['Morgens'] }, b: { name: 'B', status: 'aktiv', einnahmezeit: ['Pre-Workout'] },
      c: { name: 'C', status: 'aktiv', einnahmezeit: ['Post Workout'] }, d: { name: 'D', status: 'aktiv', einnahmezeit: ['Training morgens'] },
      e: { name: 'E', status: 'aktiv', einnahmezeit: ['Training abends'] }, f: { name: 'F', status: 'pausiert', einnahmezeit: ['Training nachts'] }
    });
    expect(plain(BL.intake.prePkgs(items))).toEqual(['Training morgens', 'Pre-Workout', 'Training abends']);
  });

  test('T4 pickPrePkg', () => {
    const { BL } = load();
    const pick = (z, h) => BL.intake.pickPrePkg(z, h);
    const ma = ['Training morgens', 'Training abends'];
    expect([pick(ma, 8), pick(ma, 13), pick(ma, 14), pick(ma, 22)]).toEqual(['Training morgens', 'Training morgens', 'Training abends', 'Training abends']);
    const pma = ['Training morgens', 'Pre-Workout', 'Training abends'];
    expect([pick(pma, 9), pick(pma, 15)]).toEqual(['Training morgens', 'Training abends']);
    const pa = ['Pre-Workout', 'Training abends'];
    expect([pick(pa, 9), pick(pa, 18)]).toEqual(['Pre-Workout', 'Training abends']);
    expect(pick(['Training abends'], 8)).toBe('Training abends');
    expect(pick([], 8)).toBe(null);
  });

  test('T5 preStatus', () => {
    const { BL } = load();
    const items = itemList({ boo: ITEMS.boo, kof: ITEMS.kof });
    const st = (logs) => plain(BL.intake.preStatus(items, logs, 'Training morgens', TODAY));
    expect(st([])).toEqual({ log: null, voll: false });
    expect(st([logDoc(TODAY, 'Training morgens', { boo: true, kof: true })]).voll).toBe(true);
    expect(st([logDoc(TODAY, 'Training morgens', { boo: true, kof: false })]).voll).toBe(false);
    expect(st([logDoc(TODAY, 'Training morgens', { boo: true })]).voll).toBe(false);
    expect(st([logDoc('2026-11-03', 'Training morgens', { boo: true, kof: true })])).toEqual({ log: null, voll: false });
  });
});

test.describe('Trainingspakete: bedingte Zählung', () => {
  const items = itemList({ m1: ITEMS.mag, m2: ITEMS.d3, boo: { name: 'Booster', status: 'aktiv', einnahmezeit: ['Training abends'] } });

  test('T6 calcAdherence', () => {
    const { BL } = load();
    const morg = (d) => logDoc(d, 'Morgens', { m1: true, m2: true });
    const run = (logs) => plain(BL.intake.calcAdherence(items, logs, 7, TODAY));
    expect(run([morg('2026-11-03')])).toMatchObject({ geplant: 2, genommen: 2, prozent: 100 });
    expect(run([morg('2026-11-03'), logDoc('2026-11-03', 'Training abends', { boo: false })])).toMatchObject({ geplant: 3, genommen: 2, prozent: 67 });
    /* vorgestern nur Morgens: das bedingte Paket zählt dort nicht, gestern mit Dokument schon */
    expect(run([morg('2026-11-02'), morg('2026-11-03'), logDoc('2026-11-03', 'Training abends', { boo: true })])).toMatchObject({ geplant: 5, genommen: 5, prozent: 100, tage: 2 });
  });

  test('T7 calcCells', () => {
    const { BL } = load();
    const logs = [logDoc('2026-11-02', 'Morgens', { m1: true, m2: true }), logDoc('2026-11-03', 'Training abends', { boo: true })];
    const c = plain(BL.intake.calcCells(items, logs, 3, TODAY));
    const row = (z) => c.zeiten.find((r) => r.zeit === z).cells.map((x) => x.state);
    expect(row('Training abends')).toEqual(['leer', 'voll', 'leer']);
    expect(row('Morgens')).toEqual(['voll', 'nichts', 'offen']);
    const c2 = plain(BL.intake.calcCells(items, [logDoc('2026-11-02', 'Training abends', { boo: false })], 3, TODAY));
    expect(c2.zeiten.find((r) => r.zeit === 'Training abends').cells.map((x) => x.state)).toEqual(['nichts', 'leer', 'leer']);
    /* Abnahme: Trainingspaket mit Auto-Füllen an ist heute (ohne Dokument) angenommen wie jedes Auto-Paket, frühere Tage ohne Dokument bleiben leer */
    const c3 = plain(BL.intake.calcCells(items, logs, 3, TODAY, { autoSlugs: ['morgens', 'training_abends'] }));
    expect(c3.zeiten.find((r) => r.zeit === 'Training abends').cells.map((x) => x.state + (x.angenommen ? '+a' : ''))).toEqual(['leer', 'voll', 'offen+a']);
    expect(c3.zeiten.find((r) => r.zeit === 'Morgens').cells.map((x) => x.state + (x.angenommen ? '+a' : ''))).toEqual(['voll', 'nichts', 'offen+a']);
  });

  test('T7b dayStatus und snapshotBlock: bedingtes Paket ohne Dokument ist null, mit Dokument true/false', async () => {
    const { BL, store } = load({ db: { sp_items: JSON.parse(JSON.stringify({ m1: ITEMS.mag, boo: { name: 'Booster', status: 'aktiv', einnahmezeit: ['Training abends'] } })) } });
    const its = itemList({ m1: ITEMS.mag, boo: { name: 'Booster', status: 'aktiv', einnahmezeit: ['Training abends'] } });
    const st = plain(BL.intake.dayStatus(its, [], TODAY));
    expect(st.find((x) => x.zeit === 'Training abends')).toMatchObject({ gesamt: 1, genommen: 0, hatLog: false, bedingt: true });
    expect(st.find((x) => x.zeit === 'Morgens').bedingt).toBe(false);
    const b1 = plain(await BL.intake.snapshotBlock(store, TODAY, its));
    expect(b1.heute).toMatchObject({ Morgens: false, 'Training abends': null, 'Pre-Workout': null });
    await store.doc('sp_log/2026-11-04_training_abends').set(logDoc(TODAY, 'Training abends', { boo: false }));
    expect(plain(await BL.intake.snapshotBlock(store, TODAY, its)).heute['Training abends']).toBe(false);
    await store.doc('sp_log/2026-11-04_training_abends').set(logDoc(TODAY, 'Training abends', { boo: true }));
    expect(plain(await BL.intake.snapshotBlock(store, TODAY, its)).heute['Training abends']).toBe(true);
  });
});

test.describe('Trainingspakete: preTraining', () => {
  const db = (extra) => Object.assign({ sp_items: JSON.parse(JSON.stringify({ boo: ITEMS.boo, kof: ITEMS.kof, mag: ITEMS.mag, pau: ITEMS.pau })) }, extra);

  test('T8 preTraining gegen den Speicher', async () => {
    let L = load({ db: db() });
    let r = plain(await L.BL.intake.preTraining(new FixedDate()));
    expect(r.datum).toBe(TODAY);
    expect(r.wahl).toBe('Training morgens');
    expect(r.pakete.map((p) => p.zeit)).toEqual(['Training morgens', 'Training abends']);
    const morgens = r.pakete[0];
    expect(morgens.items.map((i) => [i.id, i.rx, i.kombi])).toEqual([['kof', true, false], ['boo', false, true]]);
    expect(morgens.log).toBe(null); expect(morgens.voll).toBe(false);
    expect(r.pakete[1].items.map((i) => i.id)).toEqual(['boo']);
    FIXED = Date.parse('2026-11-04T18:00:00');
    try {
      r = plain(await load({ db: db() }).BL.intake.preTraining(new FixedDate()));
      expect(r.wahl).toBe('Training abends');
    } finally { FIXED = Date.parse('2026-11-04T12:00:00'); }
    L = load({ db: db({ sp_log: { '2026-11-04_training_morgens': logDoc(TODAY, 'Training morgens', { boo: true, kof: false }) } }) });
    r = plain(await L.BL.intake.preTraining(new FixedDate()));
    expect(r.pakete[0].log).toEqual({ boo: true, kof: false }); expect(r.pakete[0].voll).toBe(false);
    L = load({ db: db({ sp_log: { '2026-11-04_training_morgens': logDoc(TODAY, 'Training morgens', { boo: true, kof: true }) } }) });
    r = plain(await L.BL.intake.preTraining(new FixedDate()));
    expect(r.pakete[0].voll).toBe(true);
    /* nur ein Dokument von gestern: heute kein Stand */
    L = load({ db: db({ sp_log: { '2026-11-03_training_morgens': logDoc('2026-11-03', 'Training morgens', { boo: true, kof: true }) } }) });
    expect(plain(await L.BL.intake.preTraining(new FixedDate())).pakete[0].voll).toBe(false);
    /* ohne Trainingszeiten */
    L = load({ db: { sp_items: { mag: ITEMS.mag } } });
    expect(await L.BL.intake.preTraining(new FixedDate())).toBe(null);
  });

  test('T9 summary und get_intake: bedingte Pakete drücken die Adhärenz nicht', async () => {
    const L = load({ db: db({ sp_log: { '2026-11-03_morgens': logDoc('2026-11-03', 'Morgens', { mag: true }) } }) });
    const r = plain(await L.BL.intake.summary(7));
    expect(r.adhaerenz_7t).toBe(100);
    const g = await L.BL.toolsWrite.tool('get_intake');
    expect(g.description).toContain('quelle training');
    /* Abnahme: die Beschreibung nennt quelle training, also steht sie auch im Ergebnis (nur bei solchen Paketen; andere unverändert) */
    const L2 = load({ db: db({ sp_log: { '2026-11-04_training_morgens': logDoc(TODAY, 'Training morgens', { boo: true, kof: false }, 'training'), '2026-11-04_morgens': logDoc(TODAY, 'Morgens', { mag: true }) } }) });
    const r2 = plain(await L2.BL.intake.summary(1));
    expect(r2.tage[0].pakete).toEqual([{ zeit: 'Morgens', genommen: 1, geplant: 1, offen: [] }, { zeit: 'Training morgens', genommen: 1, geplant: 2, offen: ['Koffein'], quelle: 'training' }]);
  });

  test('T10 intake.log mit quelle training schreibt die Quelle und lässt Abwahl zu', async () => {
    const L = load({ db: db() });
    await L.BL.intake.log({ zeit: 'Training morgens', items: ['boo'], genommen: true, quelle: 'training' });
    await L.BL.intake.log({ zeit: 'Training morgens', items: ['kof'], genommen: false, quelle: 'training' });
    const d = L.store.db.sp_log['2026-11-04_training_morgens'];
    expect(d).toMatchObject({ zeit: 'Training morgens', items: { boo: true, kof: false }, quelle: 'training' });
  });
});
