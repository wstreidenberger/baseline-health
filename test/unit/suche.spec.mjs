/* Suche (src/core/63-search.js, Plan 1.7 Paket A2): Normalisierung, Ranking, Gruppenlimit, Synonyme, Index, Gültigkeit der statischen Tabellen.
   Läuft ohne Browser: 63-search.js wird in einem vm-Kontext mit BL-Stub geladen. Nur synthetische Eingaben. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { mergeI18n } from '../../build/i18n-merge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const I18N = mergeI18n(ROOT);

/* Reiter-Tabelle SUBS aus 60-nav.js (echte Quelle); BL.nav.subs gibt daraus {sub, label} zurück */
const SUBS_TAB = vm.runInNewContext('(' + (() => { const n = read('src/core/60-nav.js'); const i = n.indexOf('var SUBS = {'); return n.slice(n.indexOf('{', i), n.indexOf('};', i) + 1); })() + ')');
const realSubs = (tok) => (SUBS_TAB[tok] || []).map((x) => ({ sub: x[0], label: x[1] }));

function load(opts = {}) {
  const de = I18N.maps.de;
  const t = (k, p) => { let v = de[k] != null ? de[k] : k; if (p) v = v.replace(/\{(\w+)(?:, plural[^}]*\}[^}]*\})?\}/g, (m, n) => (p[n] != null ? p[n] : m)); return v; };
  const VIEWS = { uebersicht: 'uebersicht', training: 'training', koerper: 'koerper', ernaehrung: 'ernaehrung', supplements: 'supplements', pflege: 'pflege', blutwerte: 'blutwerte', ziele: 'ziele',
    coach: 'coach', einstellungen: 'einstellungen', profil: 'profil', report: 'profil', experimente: 'profil', eeg: 'profil', checkin: 'profil', abruf: 'profil', 'import': 'profil' };
  const visible = opts.visible || Object.keys(VIEWS);
  const gone = [];
  const store = {};
  const BL = {
    t, emit() {}, on() { return () => {}; }, target: opts.target || 'web',
    i18n: { tn: (k, fb) => (de[k] != null ? de[k] : fb), lang: () => 'de' },
    config: { get: () => ({ modules: Object.fromEntries(visible.map((k) => [k, { visible: true, order: 1 }])) }) },
    nav: {
      moduleOf: (tok) => VIEWS[tok] || null, ALWAYS_ALLOWED: { einstellungen: 1, profil: 1 },
      titleOf: (tok) => ({ koerper: 'Körper', supplements: 'Supps & Meds', pflege: 'Haut & Pflege', einstellungen: 'Einstellungen', report: 'Arzt-Report', import: 'Sicherung & Import', training: 'Training', ernaehrung: 'Ernährung', blutwerte: 'Blutwerte', ziele: 'Ziele', uebersicht: 'Heute', coach: 'Coach' }[tok] || tok),
      subs: realSubs, go: (tok, o) => gone.push([tok, o || null]), root: () => ({})
    },
    ui: {
      settingsIndex: () => [{ k: 'daten', titel: 'Daten & Sicherung', untertitel: 'Export', gruppe: 'Sicherheit & Daten', terms: ['Export', 'Zurücksetzen'] },
        { k: 'ext-schlaf', titel: 'Schlaf & Erholung', untertitel: '', gruppe: 'Erfassung', terms: ['Tiefschlaf', 'Puls'] },
        { k: 'ueber', titel: 'Über Baseline', untertitel: '1.7.0', gruppe: '', terms: ['Version'] }],
      ext: { list: (slot) => (opts.ext && opts.ext[slot]) || [] },
      barState: () => ({ actions: [] })
    },
    goals: opts.goals ? { list: async () => opts.goals } : undefined,
    experiments: opts.exps ? { list: async () => opts.exps, status: () => 'laeuft' } : undefined
  };
  const ctx = { BL, console, localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } }, setTimeout, clearTimeout, Promise, requestAnimationFrame: undefined };
  vm.createContext(ctx);
  vm.runInContext(read('src/core/63-search.js'), ctx, { filename: '63-search.js' });
  return { S: ctx.BL.search, gone, BL, store };
}
const titles = (groups, g) => (groups.find((x) => x.group === g) || { items: [] }).items.map((e) => e.title);

test.describe('Suche: reine Funktionen', () => {
  test('norm: Umlaute, ß, Satzzeichen, Akzente, Mehrfach-Leerzeichen', () => {
    const { S } = load();
    expect(S.norm('  Tiefschlaf—Äpfel, Öl & Über-Straße!  ')).toBe('tiefschlaf apfel ol uber strasse');
    expect(S.norm('Supps & Meds')).toBe('supps meds');
    expect(S.norm('Café Ünder')).toBe('cafe under');
    expect(S.norm(null)).toBe('');
  });

  test('F-5 Umschreibung ae/oe/ue: zweiter Versuch, direkte Treffer bleiben (neu, Dauer)', () => {
    const { S } = load();
    const mk = (id, title, o = {}) => Object.assign({ id, group: 'bereiche', title, sub: '', terms: [], run() {} }, o);
    const es = [mk('k', 'Körper'), mk('e', 'Ernährung'), mk('u', 'Über Baseline'), mk('n', 'Neue Einheit'), mk('d', 'Dauer'), mk('m', 'Maße')];
    const ids = (q) => S.query(q, es).flatMap((g) => g.items.map((e) => e.id));
    expect(ids('koerper')).toEqual(['k']);
    expect(ids('ernaehrung')).toEqual(['e']);
    expect(ids('ueber')).toEqual(['u']);
    expect(ids('neu')).toEqual(['n']);
    expect(ids('neue')).toEqual(['n']);
    expect(ids('dauer')).toEqual(['d']);
    expect(ids('masse')).toEqual(['m']);
    expect(ids('Körper')).toEqual(['k']);
    expect(ids('zzz')).toEqual([]);
  });

  test('Ranking: Titelanfang vor Titelwort vor Teilstring vor Synonym vor Untertitel; Gleichstand alphabetisch', () => {
    const { S } = load();
    const mk = (id, title, o = {}) => Object.assign({ id, group: 'bereiche', title, sub: '', terms: [], run() {} }, o);
    const es = [mk('e', 'Zeit im Schlaf', {}), mk('d', 'Nachtschlaf'), mk('c', 'Quelle', { terms: ['Schlafdauer'] }), mk('b', 'Schlafnacht'), mk('a', 'Anderes', { sub: 'Schlaf' }), mk('f', 'Schlaf')];
    const r = S.query('schlaf', es)[0].items.map((e) => e.id);
    expect(r).toEqual(['f', 'b', 'e', 'd', 'c', 'a']);
  });

  test('Gruppenlimit 6, Gruppenreihenfolge, leere Gruppen entfallen, leere Anfrage gibt nichts', () => {
    const { S } = load();
    const es = [];
    for (let i = 0; i < 9; i++) es.push({ id: 'x' + i, group: 'aktionen', title: 'Eintrag ' + i, sub: '', terms: [], run() {} });
    es.push({ id: 'y', group: 'bereiche', title: 'Eintrag Bereich', sub: '', terms: [], run() {} });
    const g = S.query('eintrag', es);
    expect(g.map((x) => x.group)).toEqual(['bereiche', 'aktionen']);
    expect(g[1].items.length).toBe(6);
    expect(S.query('', es)).toEqual([]);
    expect(S.query('qqqq', es)).toEqual([]);
  });

  test('mehrere Wörter: jedes Wort muss treffen (Präfix oder Teilstring)', () => {
    const { S } = load();
    const es = [{ id: 'a', group: 'einstellungen', title: 'Daten & Sicherung', sub: '', terms: ['Auto-Backup'], run() {} }, { id: 'b', group: 'einstellungen', title: 'Sicherheit', sub: '', terms: [], run() {} }];
    expect(S.query('daten sich', es)[0].items.map((e) => e.id)).toEqual(['a']);
    expect(S.query('auto backup', es)[0].items.map((e) => e.id)).toEqual(['a']);
  });
});

test.describe('Suche: Index', () => {
  test('Szenarien aus der Abnahme: tief, export, version, puls, einnahme, supps', async () => {
    const { S } = load({ ext: { 'koerper:plus': [{ id: 'eeg-schlaf', order: 56, icon: 'longevity', label: () => 'Schlafnacht (Muse) eintragen', onTap() {} }] } });
    const idx = await S.index();
    const tief = S.query('tief', idx);
    expect(titles(tief, 'bereiche')).toContain('Schlaf');                 /* Reiter Schlaf · Körper über das Synonym */
    expect(titles(tief, 'einstellungen')).toContain('Schlaf & Erholung');
    expect(titles(tief, 'aktionen')).toContain('Schlafnacht (Muse) eintragen');
    expect(titles(S.query('export', idx), 'einstellungen')).toContain('Daten & Sicherung');
    expect(titles(S.query('export', idx), 'bereiche')).toContain('Sicherung & Import');
    expect(titles(S.query('version', idx), 'einstellungen')).toEqual(['Über Baseline']);
    expect(titles(S.query('puls', idx), 'bereiche')).toContain('Pulszonen');
    expect(titles(S.query('puls', idx), 'einstellungen')).toContain('Schlaf & Erholung');
    for (const q of ['supps', 'meds', 'supplements', 'medikamente', 'einnahme']) expect(titles(S.query(q, idx), 'bereiche'), q).toContain('Supps & Meds');
  });

  test('ausgeblendete Module fehlen, Zeilen für Bereiche ohne Token fehlen; Artifact-/Cloud-Tokens ohne Registrierung fehlen', async () => {
    const { S } = load({ visible: ['uebersicht', 'coach'] });
    const idx = await S.index();
    expect(idx.filter((e) => /^b:(training|koerper|blutwerte)$/.test(e.id))).toEqual([]);
    expect(idx.filter((e) => e.group === 'aktionen' && !/^a:fix:(abruf|eeg):/.test(e.id))).toEqual([]);            /* alle „+“-Bereiche ausgeblendet; „Abruf-Einstellungen“ und „EEG-Sitzung eintragen“ (1.9, F-3) gehören zu Bereichen unter Mehr, die immer erreichbar bleiben */
    expect(idx.map((e) => e.id)).not.toContain('b:cloud');
    expect(idx.map((e) => e.id)).toContain('b:uebersicht');
  });

  test('Haut & Pflege (1.8, P3): „eincremen“, „skincare“, „creme“ -> Bereich; „routine“ -> Reiter Routinen; feste „+“-Einträge', async () => {
    const { S, gone } = load();
    const idx = await S.index();
    for (const q of ['eincremen', 'skincare', 'creme', 'hautpflege', 'pflege']) expect(titles(S.query(q, idx), 'bereiche'), q).toContain('Haut & Pflege');
    const r = S.query('routine', idx);
    const e = r.find((g) => g.group === 'bereiche').items.find((x) => x.id === 'r:pflege:routinen');
    expect(e, 'Reiter Routinen').toBeTruthy();
    expect(e.sub).toBe('Haut & Pflege');
    S.run(e);
    expect(gone[0]).toEqual(['pflege', { sub: 'routinen' }]);
    expect(titles(S.query('pflegeprodukt', idx), 'aktionen')).toContain('Pflegeprodukt anlegen');
    expect(titles(S.query('pflegeroutine', idx), 'aktionen')).toContain('Pflegeroutine anlegen');
    expect(idx.map((x) => x.id)).toEqual(expect.arrayContaining(['a:fix:pflege:produkt', 'a:fix:pflege:routine']));
    /* ausgeblendet: nichts */
    const off = await load({ visible: ['uebersicht', 'coach'] }).S.index();
    expect(off.filter((x) => /pflege/.test(x.id))).toEqual([]);
  });

  test('Erweiterungseintrag mit when()=false fehlt; Treffer „Aktion“ ruft onTap des Eintrags nach dem Sprung', async () => {
    let tapped = 0;
    const { S, gone } = load({ ext: { 'koerper:plus': [
      { id: 'hidden', label: 'Versteckt', when: () => false, onTap() {} },
      { id: 'checkin', label: 'Check-in', onTap() { tapped++; } }] } });
    const idx = await S.index();
    expect(idx.map((e) => e.title)).not.toContain('Versteckt');
    const e = idx.find((x) => x.id === 'a:koerper:plus:checkin');
    S.run(e);
    expect(gone[0]).toEqual(['koerper', null]);
    await new Promise((r) => setTimeout(r, 200));
    expect(tapped).toBe(1);
  });

  test('Ziele und Experimente kommen asynchron dazu (nur aktive Ziele)', async () => {
    const { S } = load({ goals: [{ id: 'g1', titel: 'Zielgewicht 75 kg', status: 'aktiv' }, { id: 'g2', titel: 'Alt', status: 'erreicht' }], exps: [{ id: 'x1', titel: 'Magnesium abends', hypothese: 'Schlaf besser' }] });
    const idx = await S.index();
    const o = S.query('magnesium', idx);
    expect(titles(o, 'objekte')).toEqual(['Magnesium abends']);
    expect(titles(S.query('zielgewicht', idx), 'objekte')).toEqual(['Zielgewicht 75 kg']);
    expect(titles(S.query('alt', idx), 'objekte')).toEqual([]);
    expect(titles(S.query('besser', idx), 'objekte')).toEqual(['Magnesium abends']);   /* Hypothese als Suchbegriff */
  });

  test('Zuletzt benutzt speichert nur Kennungen (höchstens fünf)', async () => {
    const { S, store } = load();
    const idx = await S.index();
    idx.slice(0, 7).forEach((e) => S.run(e));
    const saved = JSON.parse(store['bl.suche.zuletzt']);
    expect(saved.length).toBe(5);
    expect(saved[0]).toBe(idx[6].id);
    expect(saved.every((x) => typeof x === 'string')).toBe(true);
  });
});

test.describe('Suche: statische Tabellen', () => {
  test('FIXED_PLUS und Bereichstokens zeigen auf bekannte Tokens (Drift-Schutz gegen VIEW in 60-nav.js)', () => {
    const { S } = load();
    const nav = read('src/core/60-nav.js');
    const viewBlock = nav.slice(nav.indexOf('var VIEW = {'), nav.indexOf('};', nav.indexOf('var VIEW = {')));
    const fromNav = new Set([...viewBlock.matchAll(/"?([a-z]+)"?:\[/g)].map((m) => m[1]));
    const regSrc = ['64-eeg.js', '77-ext-log.js', '89-ext-longevity.js'].map((f) => read('src/core/' + f)).join('\n');
    for (const f of S._fixedPlus) expect(fromNav.has(f.token) || regSrc.includes('"' + f.token + '"'), `FIXED_PLUS ${f.id} -> ${f.token}`).toBe(true);
    /* registrierte Zusatz-Bereiche stehen im Quelltext der Kerndateien */
    const reg = ['64-eeg.js', '77-ext-log.js', '89-ext-longevity.js', '92-cloud.js', '94-onboarding.js', '96-design-muster.js'].map((f) => read('src/core/' + f)).join('\n');
    for (const t of S._areaTokens) expect(fromNav.has(t) || reg.includes('"' + t + '"'), `Bereichstoken ${t}`).toBe(true);
  });

  test('jedes FIXED_PLUS-Label und jeder Synonym-Schlüssel ist in de und en vorhanden', () => {
    const { S } = load();
    const de = I18N.maps.de, en = I18N.maps.en;
    for (const f of S._fixedPlus) if (/^[a-z]+\.[a-z.]+$/.test(f.label)) { expect(de[f.label], f.label).toBeTruthy(); if (en) expect(en[f.label], f.label).toBeTruthy(); }
    const syn = Object.keys(de).filter((k) => k.startsWith('such.syn.'));
    expect(syn.length, 'mindestens 40 Synonymeinträge').toBeGreaterThanOrEqual(40);
    if (en) for (const k of syn) expect(en[k], k).toBeTruthy();
  });

  test('Haut & Pflege: AREA_TOKENS, PLUS_SLOTS und iconOf kennen pflege; Token löst in VIEW (60-nav.js) auf', () => {
    const { S } = load();
    expect(S._areaTokens).toContain('pflege');
    const nav = read('src/core/60-nav.js');
    expect(nav).toMatch(/pflege:\["pf","pflege"\]/);
    expect(read('src/core/63-search.js')).toContain('["pflege", "pf", "pflege:plus"]');
    expect(S._fixedPlus.filter((f) => f.token === 'pflege').map((f) => f.id)).toEqual(['produkt', 'routine']);
    expect(SUBS_TAB.pflege.map((x) => x[0])).toEqual(['heute', 'routinen', 'produkte', 'verlauf']);
  });

  test('Anzeigename „Supps & Meds“ mit den Synonymen Supplements, Medikamente, Einnahme (Plan Abschnitt 19)', () => {
    const de = I18N.maps.de;
    expect(de['such.syn.supplements']).toMatch(/Supps & Meds/);
    for (const w of ['Supplements', 'Medikamente', 'Einnahme']) expect(de['such.syn.supplements']).toContain(w);
  });
});
