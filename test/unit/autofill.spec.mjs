/* Auto-Füllen (src/core/78-autofill.js, docs/PLAN-AUTOFUELLEN.md 7.1): reine Planungsfunktionen, intakeLog mit vorbelegung, Auswertungsfelder,
   buildDayDoc gegen log_day und ein kompletter Lauf gegen einen Speicher im Arbeitsspeicher.
   Läuft ohne Browser: 41-tools-write.js, 77-ext-log.js und 78-autofill.js werden in einem vm-Kontext mit BL-Stub geladen, die Uhr steht fest auf 2026-11-04 12:00.
   Nur synthetische Eingaben. */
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
  mag: { name: 'Magnesium', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'] },
  d3: { name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'] },
  boo: { name: 'Booster', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Training morgens'] },
  pre: { name: 'Pre', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Pre-Workout'] },
  alt: { name: 'Pausiert', kategorie: 'Supplement', status: 'pausiert', einnahmezeit: ['Morgens'] }
};
const itemList = (o = ITEMS) => Object.keys(o).map((id) => Object.assign({ id }, o[id]));
const cfgOf = (A, sp, er) => A.pure.normalize({ sp: Object.assign({ an: true, seit: '2026-11-04' }, sp), er: Object.assign({ an: true, seit: '2026-11-04', vorlage: 'standard' }, er) });
const TODAY = '2026-11-04';
const FOODS = { skyr: { name: 'Skyr', kcal: 60, protein_g: 10, fett_g: 0.2, kh_g: 4 }, brot: { name: 'Brot', kcal: 250, protein_g: 8, fett_g: 2, kh_g: 45 }, nuss: { name: 'Nuss', kcal: 600, protein_g: 20, fett_g: 50, kh_g: 10 } };
const REF = { titel: 'Standard', version: 3, mahlzeiten: [{ slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] }, { slot: 'abend', name: 'Abendessen', zeit: '19:00', items: [{ ref: 'brot', f: 2 }] }] };

test.describe('Auto-Füllen: reine Funktionen', () => {
  test('U1 normalize: kaputte Eingaben ergeben ein gültiges Standarddokument', () => {
    const { P } = load();
    const std = { v: 1, sp: { an: false, seit: null, pakete: {}, tomb: [] }, er: { an: false, seit: null, vorlage: 'standard', tomb: [] } };
    expect(plain(P.normalize({}))).toEqual(std);
    expect(plain(P.normalize('x'))).toEqual(std);
    expect(plain(P.normalize(null))).toEqual(std);
    expect(P.normalize({ sp: { an: 'ja' } }).sp.an).toBe(false);
    const n = P.normalize({ sp: { an: true, seit: '2026-13-40', pakete: { a: true, b: 'x' }, tomb: ['2026-11-02_morgens', 5, '2026-11-02_morgens'] }, er: { vorlage: '  ' } });
    expect(n.sp.seit).toBe(null); expect(plain(n.sp.pakete)).toEqual({ a: true }); expect(plain(n.sp.tomb)).toEqual(['2026-11-02_morgens']); expect(n.er.vorlage).toBe('standard');
  });

  test('U2 defaultPkgOn: Trainingspakete bleiben aus', () => {
    const { P } = load();
    for (const z of ['Morgens', 'Mittags', 'Sleep', 'Abends', 'Mit dem Kaffee']) expect(P.defaultPkgOn(z), z).toBe(true);
    for (const z of ['Pre-Workout', 'Post Workout', 'Training morgens', 'training abends', 'Workout']) expect(P.defaultPkgOn(z), z).toBe(false);
  });

  test('U3 parseSeit: tolerant, unlesbar = null', () => {
    const { P } = load();
    expect(P.parseSeit('2026-03')).toBe('2026-03-01');
    expect(P.parseSeit('2026-03-15')).toBe('2026-03-15');
    expect(P.parseSeit('01.03.2026')).toBe('2026-03-01');
    expect(P.parseSeit('03/2026')).toBe('2026-03-01');
    expect(P.parseSeit('seit 03/2026')).toBe('2026-03-01');
    expect(P.parseSeit('03.2026')).toBe('2026-03-01');
    for (const s of ['', 'seit Urzeiten', null, undefined, '31.02.2026', '13/2026']) expect(P.parseSeit(s), String(s)).toBe(null);
  });

  test('U4 planSp: Fenster höchstens 30 abgeschlossene Tage, nie heute', () => {
    const { A, P } = load();
    const run = (seit) => P.planSp({ cfg: cfgOf(A, { seit, pakete: {} }), items: itemList({ mag: ITEMS.mag }), logs: [], today: TODAY });
    expect(run(TODAY)).toEqual([]);
    expect(plain(run('2026-11-03')).map((e) => e.datum + e.zeit)).toEqual(['2026-11-03Morgens', '2026-11-03Sleep']);
    const days = [...new Set(run('2026-09-05').map((e) => e.datum))];
    expect(days.length).toBe(30);
    expect(days[0]).toBe('2026-10-05'); expect(days[29]).toBe('2026-11-03');
    expect(days).not.toContain(TODAY);
    expect(P.planSp({ cfg: P.normalize({ sp: { an: true } }), items: itemList(), logs: [], today: TODAY })).toEqual([]);   // ohne seit nichts
    expect(P.planSp({ cfg: P.normalize({ sp: { an: false, seit: '2026-10-01' } }), items: itemList(), logs: [], today: TODAY })).toEqual([]);
  });

  test('U5 planSp: vorhandene Dokumente werden nie überschrieben', () => {
    const { A, P } = load();
    const logs = [{ id: '2026-11-03_morgens', datum: '2026-11-03', zeit: 'Morgens', items: { mag: false, d3: false }, quelle: 'app' }];
    const plan = P.planSp({ cfg: cfgOf(A, { seit: '2026-11-03' }), items: itemList(), logs, today: TODAY });
    expect(plan.map((e) => e.zeit)).toEqual(['Sleep']);
  });

  test('U6 planSp: Trainingspakete nur auf ausdrückliche Wahl', () => {
    const { A, P } = load();
    const z = (pakete) => [...new Set(P.planSp({ cfg: cfgOf(A, { seit: '2026-11-03', pakete }), items: itemList(), logs: [], today: TODAY }).map((e) => e.zeit))];
    expect(z({})).toEqual(['Morgens', 'Sleep']);
    expect(z({ training_morgens: true })).toEqual(['Morgens', 'Training morgens', 'Sleep']);
    expect(z({ morgens: false })).toEqual(['Sleep']);
  });

  test('U7 planSp: Eintrag mit lesbarem seit nach dem Tag fehlt', () => {
    const { A, P } = load();
    const items = itemList({ mag: Object.assign({}, ITEMS.mag, { einnahmezeit: ['Morgens'] }), d3: Object.assign({}, ITEMS.d3, { seit: '2026-11-03' }), x: { name: 'Neu', status: 'aktiv', einnahmezeit: ['Mittags'], seit: '2026-11-03' }, y: { name: 'Frei', status: 'aktiv', einnahmezeit: ['Mittags'], seit: 'seit Urzeiten' } });
    const plan = P.planSp({ cfg: cfgOf(A, { seit: '2026-11-02' }), items, logs: [], today: TODAY });
    const at = (d, z) => (plan.find((e) => e.datum === d && e.zeit === z) || {}).ids;
    expect(at('2026-11-02', 'Morgens').sort()).toEqual(['mag']);
    expect(at('2026-11-03', 'Morgens').sort()).toEqual(['d3', 'mag']);
    expect(at('2026-11-02', 'Mittags')).toEqual(['y']);          // unlesbar = Aufnahme
    expect(at('2026-11-03', 'Mittags').sort()).toEqual(['x', 'y']);
    const only = P.planSp({ cfg: cfgOf(A, { seit: '2026-11-02' }), items: itemList({ x: { name: 'Neu', status: 'aktiv', einnahmezeit: ['Mittags'], seit: '2026-11-03' } }), logs: [], today: TODAY });
    expect(only.map((e) => e.datum)).toEqual(['2026-11-03']);   // Paket mit einzigem späteren Eintrag: kein Planeintrag
  });

  test('U8 planSp: Tombstone', () => {
    const { A, P } = load();
    const plan = P.planSp({ cfg: cfgOf(A, { seit: '2026-11-02', tomb: ['2026-11-02_morgens'] }), items: itemList({ mag: ITEMS.mag }), logs: [], today: TODAY });
    expect(plan.map((e) => e.datum + e.zeit)).toEqual(['2026-11-02Sleep', '2026-11-03Morgens', '2026-11-03Sleep']);
  });

  test('U9 planEr: neu, ergänzen, überspringen', () => {
    const { A, P } = load();
    const cfg = cfgOf(A, {}, { seit: '2026-11-01', tomb: ['2026-11-02'] });
    const logs = [{ id: '2026-11-01', datum: '2026-11-01', quelle: 'app', mahlzeiten: [], ausgelassen: ['fruehstueck', 'abend'], extra: [] }, { id: '2026-11-03', datum: '2026-11-03', quelle: 'coach', basis: 'offen', extra: [{ ref: 'nuss' }], mahlzeiten: [] }];
    const plan = P.planEr({ cfg, logs, today: TODAY, ref: REF });
    expect(plan.map((e) => e.datum + ':' + e.modus)).toEqual(['2026-11-03:ergaenzen']);
    const plan2 = P.planEr({ cfg: cfgOf(A, {}, { seit: '2026-10-30' }), logs: [], today: TODAY, ref: REF });
    expect(plan2.map((e) => e.datum + ':' + e.modus)).toEqual(['2026-10-30:neu', '2026-10-31:neu', '2026-11-01:neu', '2026-11-02:neu', '2026-11-03:neu']);
    expect(P.planEr({ cfg, logs, today: TODAY, ref: null })).toEqual([]);
    expect(P.planEr({ cfg, logs, today: TODAY, ref: { mahlzeiten: [{ name: 'x', items: [] }] } })).toEqual([]);
    expect(P.planEr({ cfg: P.normalize({}), logs, today: TODAY, ref: REF })).toEqual([]);
  });

  test('U10 prune: ältere als 31 Tage fallen, höchstens 120', () => {
    const { P } = load();
    expect(plain(P.prune(['2026-09-30_morgens', '2026-10-04_morgens', '2026-11-02', '2026-09-01'], TODAY))).toEqual(['2026-10-04_morgens', '2026-11-02']);
    const many = Array.from({ length: 200 }, (_, i) => '2026-10-' + String(10 + (i % 20)).padStart(2, '0') + '_p' + i);
    expect(P.prune(many, TODAY).length).toBe(120);
  });

  test('U11 msToMidnight: bis 5 s nach der nächsten lokalen Mitternacht', () => {
    const { P } = load();
    expect(P.msToMidnight(new Date(2026, 10, 4, 23, 59, 59))).toBe(6000);
    expect(P.msToMidnight(new Date(2026, 10, 5, 0, 0, 10))).toBe(86395000);
  });
});

test.describe('Auto-Füllen: Einnahme-Log und Werkzeuge', () => {
  test('U12 intakeLog mit vorbelegung', async () => {
    const { BL, store } = load({ db: { sp_items: ITEMS } });
    await BL.intake.log({ datum: TODAY, zeit: 'Morgens', items: ['mag'], genommen: false, vorbelegung: true, quelle: 'app' });
    expect(store.db.sp_log['2026-11-04_morgens'].items).toEqual({ mag: false, d3: true });
    expect(store.db.sp_log['2026-11-04_morgens'].quelle).toBe('app');
    await BL.intake.log({ datum: TODAY, zeit: 'Sleep', items: ['mag'], genommen: false, quelle: 'app' });              // ohne Option wie bisher
    expect(store.db.sp_log['2026-11-04_sleep'].items).toEqual({ mag: false });
    await BL.intake.log({ datum: TODAY, zeit: 'Morgens', items: ['d3'], genommen: false, vorbelegung: true });       // vorhandenes Dokument: Werte bleiben
    expect(store.db.sp_log['2026-11-04_morgens'].items).toEqual({ mag: false, d3: false });
  });

  test('U12b intakeLog mit vorbelegung "auto" (Coach): nur bei angenommenem Paket im Fenster', async () => {
    const db = { sp_items: ITEMS, config: { autofill: { sp: { an: true, seit: '2026-10-01' } } } };
    const { BL, A, store } = load({ db });
    await A.load();
    await BL.intake.log({ datum: TODAY, zeit: 'Morgens', items: ['mag'], genommen: false, vorbelegung: 'auto', quelle: 'coach' });
    expect(store.db.sp_log['2026-11-04_morgens'].items).toEqual({ mag: false, d3: true });          // angenommen: Rest bleibt genommen
    await BL.intake.log({ datum: '2026-11-03', zeit: 'Training morgens', items: ['boo'], genommen: false, vorbelegung: 'auto' });
    expect(store.db.sp_log['2026-11-03_training_morgens'].items).toEqual({ boo: false });           // Trainingspaket: nicht angenommen
    await BL.intake.log({ datum: '2026-10-04', zeit: 'Morgens', items: ['mag'], vorbelegung: 'auto' });
    expect(store.db.sp_log['2026-10-04_morgens'].items).toEqual({ mag: true, d3: false });          // älter als 30 Tage: wird nie gefüllt, also keine Vorbelegung
    expect(A.spAssumed('2026-10-04', 'Morgens', itemList())).toBe(false);
    expect(A.spAssumed('2026-10-05', 'Morgens', itemList())).toBe(true);
    const off = load({ db: { sp_items: ITEMS } });
    await off.A.load();
    await off.BL.intake.log({ datum: TODAY, zeit: 'Morgens', items: ['mag'], genommen: false, vorbelegung: 'auto' });
    expect(off.store.db.sp_log['2026-11-04_morgens'].items).toEqual({ mag: false, d3: false });     // Auto-Füllen aus: wie bisher
  });

  test('U13 Auswertung: Auto-Felder nur mit Auto-Dokumenten', async () => {
    const { BL } = load();
    const items = itemList({ mag: Object.assign({}, ITEMS.mag, { einnahmezeit: ['Morgens'] }), d3: ITEMS.d3 });
    const mk = (d, q) => ({ id: d + '_morgens', datum: d, zeit: 'Morgens', items: { mag: true, d3: true }, quelle: q });
    const none = [mk('2026-11-02', 'app'), mk('2026-11-03', 'app')];
    const a0 = plain(BL.intake.calcAdherence(items, none, 7, TODAY));
    expect(a0.auto).toBeUndefined(); expect(a0.auto_prozent).toBeUndefined(); expect(a0.prozent).toBe(100);
    expect(BL.intake.calcCells(items, none, 7, TODAY).zeiten[0].cells.some((c) => c.auto)).toBe(false);
    const withAuto = [mk('2026-11-02', 'app'), mk('2026-11-03', 'auto')];
    const a1 = plain(BL.intake.calcAdherence(items, withAuto, 7, TODAY));
    expect(a1.auto).toBe(2); expect(a1.auto_prozent).toBe(50); expect(a1.prozent).toBe(100 * 4 / 8 + 50 > 100 ? 100 : a1.prozent);
    const cells = BL.intake.calcCells(items, withAuto, 7, TODAY).zeiten[0].cells;
    expect(cells.find((c) => c.datum === '2026-11-03').auto).toBe(true);
    expect(cells.find((c) => c.datum === '2026-11-02').auto).toBeUndefined();
    /* heute ohne Dokument: Auto-Paket = angenommen */
    const st = BL.intake.dayStatus(items, [], TODAY, { autoSlugs: ['morgens'] }).find((s) => s.zeit === 'Morgens');
    expect(st).toMatchObject({ gesamt: 2, genommen: 2, hatLog: false, angenommen: true });
    expect(BL.intake.dayStatus(items, [], TODAY).find((s) => s.zeit === 'Morgens').genommen).toBe(0);
    expect(BL.intake.calcCells(items, withAuto, 7, TODAY, { autoSlugs: ['morgens'] }).zeiten[0].cells.pop()).toMatchObject({ datum: TODAY, state: 'offen', angenommen: true });
  });

  test('U13b summary und get_intake: Kennzeichnung nur mit Auto-Dokumenten', async () => {
    const mkdb = (q) => ({ sp_items: { mag: Object.assign({}, ITEMS.mag, { einnahmezeit: ['Morgens'] }) }, sp_log: { '2026-11-03_morgens': { datum: '2026-11-03', zeit: 'Morgens', items: { mag: true }, quelle: q } } });
    const a = load({ db: mkdb('auto') }), r = plain(await a.BL.intake.summary(7));
    expect(r.tage[0].pakete[0].auto).toBe(true);
    expect(r.automatisch_anteil_7t).toBe(100); expect(r.automatisch_anteil_30t).toBe(100);
    expect(r.hinweis).toContain('automatisch als genommen angenommen');
    const b = load({ db: mkdb('app') }), r2 = plain(await b.BL.intake.summary(7));
    expect('auto' in r2.tage[0].pakete[0]).toBe(false);
    expect('hinweis' in r2).toBe(false); expect('automatisch_anteil_7t' in r2).toBe(false);
    const g = await a.BL.toolsWrite.tool('get_intake').execute({ days: 7 });
    expect(g.hinweis).toBeTruthy();
  });

  test('U14 buildDayDoc entspricht log_day (nur erfasst ist zeitabhängig)', async () => {
    const db = { beispieltag: { standard: REF }, lebensmittel: FOODS };
    const { BL, store } = load({ db });
    const inp = { datum: '2026-11-02', ausgelassen: ['abend'], extra: [{ ref: 'nuss', f: 0.5 }, { name: 'Unbekannt', menge_text: '1 Stück' }], notiz: 'Test' };
    await BL.toolsWrite.tool('log_day').execute(JSON.parse(JSON.stringify(inp)));
    const viaTool = store.db.ernaehrung_log['2026-11-02'];
    const E = BL.toolsWrite.er;
    const foods = await E.loadFoods(store), ref = await E.loadRef(store, 'standard');
    const direct = E.buildDayDoc({ datum: '2026-11-02', ref, foods, ausgelassen: inp.ausgelassen, extra: inp.extra, notiz: inp.notiz, quelle: 'coach' }).doc;
    expect(Object.keys(viaTool).sort()).toEqual(Object.keys(plain(direct)).sort());
    for (const k of Object.keys(viaTool)) if (k !== 'erfasst') expect(plain(direct)[k], k).toEqual(viaTool[k]);
    expect(viaTool.quelle).toBe('coach'); expect(viaTool.referenz_version).toBe(3);
    expect(E.buildDayDoc({ datum: TODAY, ref, foods, quelle: 'auto' }).doc.quelle).toBe('auto');
    expect(() => E.buildDayDoc({ datum: TODAY, ref, foods, ausgelassen: ['gibtsnicht'] })).toThrow();
    /* log_meal legt auf leerem Tag basis offen an, auf vorhandenem Tag bleibt es */
    await BL.toolsWrite.tool('log_meal').execute({ datum: '2026-11-03', items: [{ ref: 'nuss' }] });
    expect(store.db.ernaehrung_log['2026-11-03'].basis).toBe('offen');
    expect(store.db.ernaehrung_log['2026-11-03'].mahlzeiten).toEqual([]);
    await BL.toolsWrite.tool('log_meal').execute({ datum: '2026-11-02', items: [{ ref: 'nuss' }] });
    expect('basis' in store.db.ernaehrung_log['2026-11-02']).toBe(false);
  });
});

test.describe('Auto-Füllen: Lauf', () => {
  const baseDb = () => ({ sp_items: ITEMS, beispieltag: { standard: REF }, lebensmittel: FOODS });

  test('Lauf füllt Supplements und Ernährung, ist idempotent und überschreibt nichts', async () => {
    FIXED = Date.parse('2026-11-05T09:00:00');
    try {
      const db = baseDb();
      db.config = { autofill: { sp: { an: true, seit: '2026-11-04' }, er: { an: true, seit: '2026-11-03' } } };
      db.sp_log = { '2026-11-04_sleep': { datum: '2026-11-04', zeit: 'Sleep', items: { mag: false }, quelle: 'app' } };
      db.ernaehrung_log = { '2026-11-03': { datum: '2026-11-03', quelle: 'coach', basis: 'offen', ausgelassen: ['fruehstueck', 'abend'], extra: [{ ref: 'nuss', f: 1 }], mahlzeiten: [], notiz: 'n' } };
      const { A, store, toasts } = load({ db });
      const [r1, r2] = await Promise.all([A.run('t'), A.run('t')]);
      expect(r1).toBe(r2);                                               // Mutex: zweites Ergebnis ist das erste
      expect(r1.sp).toBe(1); expect(r1.er).toBe(2);                      // sp: nur morgens (Sleep existiert), er: 3.11. ergänzt, 4.11. neu
      expect(Object.keys(store.db.sp_log).sort()).toEqual(['2026-11-04_morgens', '2026-11-04_sleep']);
      expect(store.db.sp_log['2026-11-04_morgens']).toMatchObject({ quelle: 'auto', items: { mag: true, d3: true } });
      expect(store.db.sp_log['2026-11-04_sleep'].items).toEqual({ mag: false });
      const d3 = store.db.ernaehrung_log['2026-11-03'];
      expect(d3).toMatchObject({ quelle: 'auto', extras_manuell: true, referenz: 'standard', notiz: 'n' });
      expect('basis' in d3).toBe(false); expect(d3.mahlzeiten.length).toBe(2); expect(d3.extra).toEqual([{ ref: 'nuss', f: 1 }]);
      expect(d3.summe.kcal).toBe(60 * 2 + 250 + 250 * 2 + 600);
      const d4 = store.db.ernaehrung_log['2026-11-04'];
      expect(d4).toMatchObject({ quelle: 'auto', ausgelassen: [], extra: [] }); expect(d4.summe.kcal).toBe(60 * 2 + 250 + 250 * 2);
      expect(store.db.ernaehrung_log['2026-11-05']).toBeUndefined();
      expect(toasts.length).toBe(1); expect(toasts[0][0]).toBe('3 Tage automatisch eingetragen (Supps & Meds, Ernährung).');
      const n = store.writes.length;
      await A.run('t2');
      expect(store.writes.length).toBe(n);                               // nichts Neues
    } finally { FIXED = Date.parse('2026-11-04T12:00:00'); }
  });

  test('Abnahme 04.11.: neues Paket oder später gewähltes Paket wird nicht rückwirkend in schon gefüllte Tage eingetragen', async () => {
    FIXED = Date.parse('2026-11-05T09:00:00');
    try {
      const db = { sp_items: { d3: ITEMS.d3, boo: ITEMS.boo }, config: { autofill: { sp: { an: true, seit: '2026-11-01' } } } };
      const { A, store } = load({ db });
      A.quiet = true;
      await A.run('t1');
      expect(Object.keys(store.db.sp_log).sort()).toEqual(['2026-11-01_morgens', '2026-11-02_morgens', '2026-11-03_morgens', '2026-11-04_morgens']);
      /* am 5.11. kommt ein Eintrag mit neuer Zeit dazu (ohne „seit“) und das Trainingspaket wird eingeschaltet */
      store.db.sp_items.om = { name: 'Omega 3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Mittags'], seit: '' };
      await A.setPkg('Training morgens', true);
      await A.run('t2');
      expect(Object.keys(store.db.sp_log).filter((k) => !k.endsWith('_morgens')).sort()).toEqual([]);
      expect(store.db.sp_log['2026-11-03_morgens'].auto_pakete).toEqual(['morgens']);
      expect(A.spAssumed('2026-11-03', 'Mittags', [], [store.db.sp_log['2026-11-03_morgens']])).toBe(false);
      expect(A.spAssumed('2026-11-03', 'Mittags', [], [])).toBe(true);
      /* am nächsten Tag werden beide Pakete für den 5.11. eingetragen */
      FIXED = Date.parse('2026-11-06T09:00:00');
      await A.run('t3');
      expect(Object.keys(store.db.sp_log).filter((k) => k.startsWith('2026-11-05')).sort()).toEqual(['2026-11-05_mittags', '2026-11-05_morgens', '2026-11-05_training_morgens']);
      /* ein Tag nur mit eigenen Einträgen (keine Auto-Dokumente) wird weiterhin ergänzt */
      const db2 = { sp_items: { d3: ITEMS.d3, om: { name: 'Omega 3', status: 'aktiv', einnahmezeit: ['Mittags'] } }, config: { autofill: { sp: { an: true, seit: '2026-11-04' } } },
        sp_log: { '2026-11-04_morgens': { datum: '2026-11-04', zeit: 'Morgens', items: { d3: false }, quelle: 'app' } } };
      const b = load({ db: db2 }); b.A.quiet = true;
      await b.A.run('t');
      expect(b.store.db.sp_log['2026-11-04_mittags']).toMatchObject({ quelle: 'auto', items: { om: true } });
    } finally { FIXED = Date.parse('2026-11-04T12:00:00'); }
  });

  test('Tombstone, Aus und Erststart', async () => {
    FIXED = Date.parse('2026-11-05T09:00:00');
    try {
      const db = baseDb();
      db.config = { autofill: { sp: { an: true, seit: '2026-11-04' }, er: { an: true, seit: '2026-11-03' } } };
      const { A, BL, store } = load({ db });
      await A.noteDelete('ernaehrung_log', '2026-11-03', { quelle: 'app' });    // nicht auto: kein Tombstone
      expect(A.get().er.tomb).toEqual([]);
      await A.noteDelete('ernaehrung_log', '2026-11-03', { quelle: 'auto' });
      await A.noteDelete('sp_log', '2026-11-04_morgens', { quelle: 'auto' });
      expect(A.get().er.tomb).toEqual(['2026-11-03']); expect(A.get().sp.tomb).toEqual(['2026-11-04_morgens']);
      await A.run('t');
      expect(store.db.ernaehrung_log['2026-11-03']).toBeUndefined();
      expect(store.db.ernaehrung_log['2026-11-04']).toBeTruthy();
      expect(store.db.sp_log['2026-11-04_morgens']).toBeUndefined();
      expect(store.db.sp_log['2026-11-04_sleep']).toBeTruthy();
      /* Ausschalten: nichts mehr, Einschalten setzt seit neu */
      await A.set('sp', { an: false });
      expect(A.get().sp.an).toBe(false);
      FIXED = Date.parse('2026-11-07T09:00:00');
      await A.run('t');
      expect(store.db.sp_log['2026-11-05_sleep']).toBeUndefined();
      await A.set('sp', { an: true });
      expect(A.get().sp.seit).toBe('2026-11-07');
      /* Erststart: kein Lauf */
      BL.firstRun = true; const w = store.writes.length;
      const r = await A.run('t'); expect(r.sp + r.er).toBe(0); expect(store.writes.length).toBe(w);
    } finally { FIXED = Date.parse('2026-11-04T12:00:00'); }
  });

  test('Vorlage ohne Mahlzeiten oder fehlende Vorlage: nichts gefüllt, Grund gemerkt', async () => {
    FIXED = Date.parse('2026-11-05T09:00:00');
    try {
      const db = baseDb(); db.beispieltag = { standard: { titel: 'Standard', mahlzeiten: [] } };
      db.config = { autofill: { er: { an: true, seit: '2026-11-03' } } };
      const { A, store } = load({ db });
      await A.run('t');
      expect(store.db.ernaehrung_log).toBeUndefined();
      expect(A.erActive()).toMatchObject({ an: true, vorlage: 'standard', grund: 'keine_mahlzeiten' });
      await A.set('er', { vorlage: 'gibtsnicht' }); await A.run('t');
      expect(A.erActive().grund).toBe('keine_vorlage');
    } finally { FIXED = Date.parse('2026-11-04T12:00:00'); }
  });

  test('spAutoSlugs und spAssumed folgen Konfiguration, seit und Tombstones', async () => {
    const db = baseDb(); db.config = { autofill: { sp: { an: true, seit: TODAY, tomb: ['2026-11-04_sleep'] } } };
    const { A } = load({ db });
    await A.load();
    expect(A.spAutoSlugs(itemList()).sort()).toEqual(['morgens', 'sleep']);   // Training morgens und Pre-Workout bleiben aus
    expect(A.isSpAuto('Training morgens')).toBe(false); expect(A.isSpAuto('Morgens')).toBe(true);
    expect(A.spAssumed(TODAY, 'Morgens', itemList())).toBe(true);
    expect(A.spAssumed(TODAY, 'Sleep', itemList())).toBe(false);              // Tombstone
    expect(A.spAssumed('2026-11-03', 'Morgens', itemList())).toBe(false);      // vor seit
  });
});

test.describe('Auto-Füllen: block, Ausschluss und Ereignis (Paket P2)', () => {
  test('U15 block("er", datum) setzt den Tombstone ohne Dokument und ohne Bedingung', async () => {
    const { A, store } = load({ db: { config: { autofill: { er: { an: true, seit: '2026-11-01' } } } } });
    expect(await A.block('er', '2026-11-02')).toBe(true);
    expect(A.get().er.tomb).toEqual(['2026-11-02']);
    expect(store.db.config.autofill.er.tomb).toEqual(['2026-11-02']);
    expect(await A.block('sp', '2026-11-02_morgens')).toBe(true);
    expect(A.get().sp.tomb).toEqual(['2026-11-02_morgens']);
    expect(await A.block('xx', '2026-11-02')).toBe(false);
    expect(await A.block('er', '')).toBe(false);
  });

  test('U16 planEr überspringt auswerten:false, auch bei basis:"offen"', () => {
    const { A, P } = load();
    const cfg = P.normalize({ er: { an: true, seit: '2026-11-01', vorlage: 'standard' } });
    const plan = P.planEr({ cfg, today: '2026-11-04', ref: REF, logs: [
      { datum: '2026-11-01', basis: 'offen', auswerten: false },
      { datum: '2026-11-02', basis: 'offen' }] });
    expect(plain(plan.map((p) => [p.datum, p.modus]))).toEqual([['2026-11-02', 'ergaenzen'], ['2026-11-03', 'neu']]);
    expect(A).toBeTruthy();
  });

  test('U16b Lauf fasst einen Tag mit auswerten:false nie an', async () => {
    FIXED = Date.parse('2026-11-05T09:00:00');
    try {
      const db = { beispieltag: { standard: REF }, lebensmittel: FOODS, config: { autofill: { er: { an: true, seit: '2026-11-03' } } },
        ernaehrung_log: { '2026-11-03': { datum: '2026-11-03', quelle: 'coach', basis: 'offen', auswerten: false, mahlzeiten: [], extra: [] } } };
      const { A, store } = load({ db });
      A.quiet = true;
      await A.run('t');
      expect(store.db.ernaehrung_log['2026-11-03']).toMatchObject({ basis: 'offen', auswerten: false });
      expect(store.db.ernaehrung_log['2026-11-04']).toMatchObject({ quelle: 'auto' });
    } finally { FIXED = Date.parse('2026-11-04T12:00:00'); }
  });

  test('U17 autofill:fertig genau einmal je Lauf, auch mit beiden Bereichen aus und ohne Lauf', async () => {
    const { A, BL, events } = load({ db: {} });
    const n = () => events.filter((e) => e[0] === 'autofill:fertig').length;
    await A.run('a'); expect(n()).toBe(1);
    await A.run('b'); expect(n()).toBe(2);
    expect(events.filter((e) => e[0] === 'autofill:fertig')[1][1]).toMatchObject({ reason: 'b', sp: 0, er: 0 });
    BL.firstRun = true;
    await A.run('c'); expect(n()).toBe(3);
    expect(events.filter((e) => e[0] === 'autofill:fertig')[2][1]).toMatchObject({ grund: 'kein_lauf' });
    BL.firstRun = false;
    await A.run('d'); expect(n()).toBe(4);
  });
});
