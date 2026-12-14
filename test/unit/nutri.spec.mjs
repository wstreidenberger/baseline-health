/* Kern Ernährung (src/core/46-nutrigen.js, Paket P2, docs/ONBOARDING-PLAN.md C, E, G.6).
   Läuft ohne Browser: die Datei wird in einem vm-Kontext mit einem BL-Stub geladen, die Uhr steht fest auf 2026-11-01, die Datenbank ist ein Speicher im Arbeitsspeicher.
   Die Basis-DB (P3, src/data/foods-base.js) ist hier ein Stub aus fünf Zeilen; im Produktcode steht keiner. Nur synthetische Eingaben. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { mergeI18n } from '../../build/i18n-merge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

const FIXED = Date.parse('2026-11-01T12:00:00');
class FixedDate extends Date {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}

function makeStore(init) {
  const db = JSON.parse(JSON.stringify(init || {}));
  const snap = (c, id) => ({ id, exists: db[c] && db[c][id] !== undefined, data: () => JSON.parse(JSON.stringify(db[c][id])) });
  const q = (c, f) => ({
    get: async () => ({ docs: Object.keys(db[c] || {}).filter((id) => f(db[c][id])).map((id) => snap(c, id)) }),
    where: (field, op, val) => q(c, (d) => f(d) && (op === '==' ? d[field] === val : true))
  });
  return {
    db,
    collection: (c) => q(c, () => true),
    doc: (p) => { const [c, id] = p.split('/'); return { get: async () => snap(c, id), set: async (v) => { (db[c] = db[c] || {})[id] = JSON.parse(JSON.stringify(v)); } }; }
  };
}

const I18N = mergeI18n(ROOT);
function load(opts = {}) {
  const store = opts.store || makeStore(opts.db);
  const events = [];
  const BL = { emit: (...a) => events.push(a), on: () => () => {}, store: async () => store, data: {} };
  if (opts.t !== false) BL.t = (key, params, lang) => { const m = I18N.maps[lang || 'de']; let s = m[key]; if (s === undefined) return key; if (params) Object.keys(params).forEach((k) => { s = s.split('{' + k + '}').join(String(params[k])); }); return s; };
  if (opts.base) BL.data.foodsBase = opts.base;
  const ctx = vm.createContext({ BL, window: {}, console, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set });
  vm.runInContext(read('src/core/46-nutrigen.js'), ctx, { filename: '46-nutrigen.js' });
  return { BL, N: BL.nutri, store, events };
}

/* Stub der Basis-DB im Format von Plan B.3 (cols/rows/meta) */
const COLS = ['id', 'de', 'en', 'kat', 'tags', 'alg', 'portion', 'kcal', 'protein_g', 'fett_g', 'ges_fett_g', 'kh_g', 'zucker_g', 'ballaststoffe_g', 'salz_g', 'vitd_ug', 'jod_ug', 'ca_mg', 'b12_ug', 'src'];
const ROWS = [
  ['skyr_natur', 'Skyr natur', 'Skyr plain', 'Milchprodukt', ['vegetarisch', 'tierisch'], ['milch', 'laktose'], '1 Becher 150 g', 63, 11, 0.2, 0.1, 4, 4, 0, 0.1, null, 9, 120, 0.4, 'bls:M221300'],
  ['haferflocken', 'Haferflocken', 'Rolled oats', 'Getreide', ['vegan', 'vollkorn'], ['gluten'], '1 EL 10 g', 372, 13.5, 7, 1.3, 58.7, 1.1, 10, 0.01, null, 6, 54, null, 'bls:G151000'],
  ['tofu_natur', 'Tofu natur', 'Tofu plain', 'Protein', ['vegan'], ['soja'], '100 g', 126, 12.5, 7.5, 1.1, 1.2, 0.6, 1.3, 0.01, null, null, 160, null, 'bls:H100010'],
  ['haehnchenbrust', 'Hähnchenbrust', 'Chicken breast', 'Protein', ['fleisch', 'tierisch'], [], '1 Stück 120 g', 106, 23, 1.2, 0.3, 0, 0, 0, 0.1, 0.17, 0.4, 5, 0.3, 'usda:171477'],
  ['mandeln', 'Mandeln', 'Almonds', 'Nüsse/Samen', ['vegan'], ['schalenfruechte'], '1 Hand voll 30 g', 580, 21, 51, 3.9, 5.4, 4.2, 12, 0.01, null, null, 250, null, 'bls:H300020']
];
const BASE = { cols: COLS, rows: ROWS, meta: { quelle: 'Teststub', version: 1, lizenz: 'n/a', stand: '2026-11-01' } };

const m36 = { profile: { geburtsdatum: '1990-05-01', geschlecht: 'm', groesse_cm: 180 } };
const w30 = { profile: { geburtsdatum: '1996-06-01', geschlecht: 'w', groesse_cm: 165 } };

test.describe('targets (Plan E.4)', () => {
  test('Mann 36 J., 180 cm, 80 kg, aktiv: Grundumsatz 1.750, PAL 1,7, halten 2.975 kcal und 130 g Protein; abnehmen 2.575 kcal und 160 g', () => {
    const { N } = load();
    const h = N.targets(m36, { ziel: 'halten', aktivitaet: 'aktiv' }, 80);
    expect(h.eingaben.alter).toBe(36);
    expect(h.grundumsatz).toBe(1750);
    expect(h.pal).toBe(1.7);
    expect(h.erhalt).toBe(2975);
    expect(h.kcal).toBe(2975);
    expect(h.protein_g).toBe(130);
    expect(h.ballaststoffe_g).toBe(30);
    expect(h.salz_g).toBe(6);
    expect(h.ges_fett_g).toBe(33);
    expect(h.formel).toBe('mifflin+pal');
    expect(h.schranken).toEqual([]);
    const a = N.targets(m36, { ziel: 'abnehmen', aktivitaet: 'aktiv' }, 80);
    expect(a.kcal).toBe(2575);
    expect(a.protein_g).toBe(160);
  });

  test('aufbauen: + 250 kcal, 1,8 g/kg; Trainingstage erhöhen den PAL um 0,05 je Tag (höchstens 0,3)', () => {
    const { N } = load();
    const b = N.targets(m36, { ziel: 'aufbauen', aktivitaet: 'aktiv' }, 80);
    expect(b.kcal).toBe(3225);
    expect(b.protein_g).toBe(145);
    expect(N.targets(m36, { ziel: 'halten', aktivitaet: 'aktiv' }, 80, { trainingstage: 4 }).pal).toBe(1.9);
    expect(N.targets(m36, { ziel: 'halten', aktivitaet: 'aktiv' }, 80, { trainingstage: 7 }).pal).toBe(2);
  });

  test('Frau 30 J., 165 cm, 60 kg, sitzend, abnehmen: die Schranke 1,2 x Grundumsatz greift (1.320 -> 1.585 kcal)', () => {
    const { N } = load();
    const t = N.targets(w30, { ziel: 'abnehmen', aktivitaet: 'sitzend' }, 60);
    expect(t.eingaben.alter).toBe(30);
    expect(t.grundumsatz).toBe(1320);
    expect(t.erhalt).toBe(1848);
    expect(t.kcal).toBe(1585);
    expect(t.kcal).toBeGreaterThanOrEqual(1.2 * t.grundumsatz);
    expect(t.schranken.map((s) => s.id)).toContain('min_grundumsatz_1_2');
    expect(t.protein_g).toBe(120);
  });

  test('absolute Untergrenze 1.200 (w) bzw. 1.400 (m, d, leer), Defizit höchstens 500, Untergewicht ohne Defizit', () => {
    const { N } = load();
    const klein = N.targets({ profile: { geburtsdatum: '1950-01-01', geschlecht: 'w', groesse_cm: 150 } }, { ziel: 'abnehmen', aktivitaet: 'sitzend' }, 45);
    expect(klein.kcal).toBeGreaterThanOrEqual(1200);
    expect(klein.kcal).toBeGreaterThanOrEqual(Math.ceil(1.2 * klein.grundumsatz));
    const d = N.targets({ profile: { geburtsdatum: '1990-05-01', geschlecht: 'd', groesse_cm: 150 } }, { ziel: 'abnehmen', aktivitaet: 'sitzend' }, 45);
    expect(d.kcal).toBeGreaterThanOrEqual(1400);
    expect(d.schranken.map((s) => s.id)).toContain('min_absolut');
    const bp = N.targets({ profile: { geburtsdatum: '1990-05-01', geschlecht: 'm', groesse_cm: 190 } }, { ziel: 'halten', aktivitaet: 'sehr', konzepte: ['blueprint'] }, 150, { trainingstage: 6 });
    expect(bp.erhalt - bp.kcal).toBeLessThanOrEqual(500);
    expect(bp.schranken.map((s) => s.id)).toContain('max_defizit_500');
    const unter = N.targets({ profile: { geburtsdatum: '1990-05-01', geschlecht: 'm', groesse_cm: 190 } }, { ziel: 'abnehmen', aktivitaet: 'aktiv' }, 60);
    expect(Math.abs(unter.kcal - unter.erhalt)).toBeLessThanOrEqual(2.5);
    expect(unter.schranken.map((s) => s.id)).toContain('bmi_unter_18_5');
  });

  test('Konzepte: keto setzt kh_g 50, lowcarb 130, beide 50; carnivore blendet das Ballaststoffziel aus; dash, mediterran, wfpb, highprotein, blueprint, vegan', () => {
    const { N } = load();
    const ep = (o) => Object.assign({ ziel: 'halten', aktivitaet: 'aktiv' }, o);
    expect(N.targets(m36, ep({ konzepte: ['keto'] }), 80).kh_g).toBe(50);
    expect(N.targets(m36, ep({ konzepte: ['lowcarb'] }), 80).kh_g).toBe(130);
    expect(N.targets(m36, ep({ konzepte: ['lowcarb', 'keto'] }), 80).kh_g).toBe(50);
    expect(N.targets(m36, ep({ konzepte: ['dge'] }), 80).kh_g).toBeUndefined();
    const c = N.targets(m36, ep({ konzepte: ['carnivore'] }), 80);
    expect(c.ballaststoffe_g).toBeNull();
    expect(c.ausgeblendet).toContain('ballaststoffe_g');
    expect(c.hinweise).toContain('restriktiv');
    // Abnahme: Form carnivor ohne eigenes Konzept (gespeichert als ["dge"]): kein Widerspruchs-Hinweis, Ballaststoffziel ausgeblendet wie beim Konzept
    const cf = N.targets(m36, N.profil.normalize({ form: 'carnivor', konzepte: [], ziel: 'halten', aktivitaet: 'aktiv' }), 80);
    expect(cf.hinweise).not.toContain('widerspruch');
    expect(cf.ballaststoffe_g).toBeNull();
    expect(N.targets(m36, ep({ form: 'carnivor', konzepte: ['phd'] }), 80).hinweise).toContain('widerspruch');   // ein echtes, unvereinbares Konzept meldet weiter
    expect(N.targets(m36, ep({ form: 'omnivor', konzepte: ['dge'] }), 80).ballaststoffe_g).toBe(30);
    const dash = N.targets(m36, ep({ konzepte: ['dash'] }), 80);
    expect(dash.salz_g).toBe(5);
    expect(dash.ges_fett_g).toBe(Math.round(2975 * 0.06 / 9));
    expect(N.targets(m36, ep({ konzepte: ['mediterran'] }), 80).ges_fett_g).toBe(Math.round(2975 * 0.08 / 9));
    expect(N.targets(m36, ep({ konzepte: ['wfpb'] }), 80).ballaststoffe_g).toBe(35);
    expect(N.targets(m36, ep({ konzepte: ['phd'] }), 80).ballaststoffe_g).toBe(35);
    expect(N.targets(m36, ep({ konzepte: ['highprotein'] }), 80).protein_g).toBe(160);
    const bp = N.targets(m36, ep({ konzepte: ['blueprint'] }), 80);
    expect(bp.kcal).toBe(Math.round(2975 * 0.9 / 5) * 5);
    expect(N.targets(m36, ep({ konzepte: ['blueprint'], ziel: 'aufbauen' }), 80).kcal).toBe(3225);
    const vegan = N.targets(m36, ep({ form: 'vegan' }), 80);
    expect(vegan.protein_g).toBe(140);   /* 128 g + 10 % = 140,8 g, auf 5 g gerundet */
    const hv = N.targets(m36, ep({ form: 'vegan', konzepte: ['highprotein'] }), 80);
    expect(hv.protein_g).toBeLessThanOrEqual(Math.round(2.2 * 80));
    expect(hv.protein_g).toBe(175);
  });

  test('unvollständiges Profil: ohne Größe/Alter kein kcal-Ziel (Protein aus dem Gewicht), ohne Gewicht bleiben die Standardziele', () => {
    const { N } = load();
    const o = N.targets({ profile: { geschlecht: 'm' } }, { ziel: 'abnehmen', aktivitaet: 'aktiv' }, 80);
    expect(o.kcal).toBeNull();
    expect(o.protein_g).toBe(160);
    expect(o.hinweise).toContain('profil_unvollstaendig');
    const k = N.targets(m36, {}, null);
    expect(k.kcal).toBe(1840);
    expect(k.protein_g).toBe(150);
    expect(k.ballaststoffe_g).toBe(30);
    expect(k.ges_fett_g).toBe(20);
    expect(k.hinweise).toContain('profil_unvollstaendig');
    expect(N.targets(null, null, undefined).kcal).toBe(1840);
  });

  test('Alter folgt der festen Uhr; opts.heute überschreibt sie; BL.config.get()-Form und .profile-Form gleichwertig', () => {
    const { N } = load();
    expect(N.ageOf('1990-11-01')).toBe(36);
    expect(N.ageOf('1990-11-02')).toBe(35);
    expect(N.ageOf('1990-11-02', '2026-12-01')).toBe(36);
    const a = N.targets(m36, { aktivitaet: 'aktiv' }, 80), b = N.targets(m36.profile, { aktivitaet: 'aktiv' }, 80);
    expect(plain(a)).toEqual(plain(b));
    expect(N.toTagZiele(a)).toEqual({ ziel_kcal: 2975, ziel_protein: 130, ziel_ballaststoffe: 30, ziel_ges_fett: 33 });
    expect(N.tagHasOwnTargets({ ziel_kcal: 1840, ziel_protein: 150, ziel_ballaststoffe: 30, ziel_ges_fett: 20 })).toBe(false);
    expect(N.tagHasOwnTargets({ ziel_kcal: 2200 })).toBe(true);
    expect(N.tagHasOwnTargets(null)).toBe(false);
  });
});

test.describe('Konzepte, Formen und Regeln (Plan C, E.2)', () => {
  const KEYS = ['dge', 'phd', 'mediterran', 'mind', 'dash', 'blueprint', 'optimix', 'basisch', 'paleo', 'lowcarb', 'keto', 'carnivore', 'if168', 'if1410', 'tre_early', 'highprotein', 'wfpb', 'okinawa', 'nordic'];

  test('die Konzeptliste hat 19 Schlüssel; Name, Kernregel und Evidenzsatz gibt es in de und en', () => {
    const { N, BL } = load();
    expect(N.KONZEPTE).toEqual(KEYS);
    const list = N.concepts();
    expect(list.map((c) => c.key)).toEqual(KEYS);
    for (const k of KEYS) for (const lang of ['de', 'en']) for (const suf of ['', '.kern', '.ev']) {
      const key = 'nq.k.' + k + suf, txt = BL.t(key, null, lang);
      expect(txt, key + ' ' + lang).not.toBe(key);
      expect(txt.length, key + ' ' + lang).toBeGreaterThan(3);
    }
    for (const c of list) { expect(c.name).not.toBe('nq.k.' + c.key); expect(c.ev.length).toBeGreaterThan(20); }
  });

  test('Evidenztexte sind ehrlich und neutral: basisch nennt den fehlenden Beleg für den Blut-pH, keine Emojis, keine Empfehlung', () => {
    const { BL } = load();
    expect(BL.t('nq.k.basisch.ev', null, 'de')).toMatch(/nicht belegt/);
    expect(BL.t('nq.k.basisch.ev', null, 'en')).toMatch(/not supported/);
    expect(BL.t('nq.k.basisch.ev', null, 'de')).toMatch(/Gemüse/);
    const emoji = /[\u{1F000}-\u{1FFFF}☀-➿]/u;
    for (const lang of ['de', 'en']) for (const [k, v] of Object.entries(I18N.maps[lang])) if (k.startsWith('nq.k.')) {
      expect(emoji.test(v), k).toBe(false);
      expect(/empfehl(en|ung)|recommended|we recommend/i.test(v) && !/Leitlinie|guideline|DGE/i.test(v), k).toBe(false);
    }
  });

  test('optimiX erscheint nur bei Alter unter 18 oder ohne Altersangabe', () => {
    const { N } = load();
    const has = (o) => N.concepts(o).some((c) => c.key === 'optimix');
    expect(has({})).toBe(true);
    expect(has({ alter: null })).toBe(true);
    expect(has({ alter: 17 })).toBe(true);
    expect(has({ alter: 18 })).toBe(false);
    expect(has({ alter: 36 })).toBe(false);
    expect(has({ alter: 36, alle: true })).toBe(true);
    expect(N.concepts({ alter: 36 })).toHaveLength(18);
    expect(N.targets(m36, { konzepte: ['optimix'] }, 80).hinweise).toContain('optimix_erwachsene');
  });

  test('Vereinbarkeit mit der Ernährungsform (Plan C): carnivore und paleo sind mit vegan unvereinbar, keto eingeschränkt', () => {
    const { N } = load();
    expect(N.compat('carnivore', 'vegan')).toBe('nein');
    expect(N.compat('paleo', 'vegan')).toBe('nein');
    expect(N.compat('paleo', 'vegetarisch')).toBe('nein');
    expect(N.compat('keto', 'vegan')).toBe('eingeschraenkt');
    expect(N.compat('blueprint', 'omnivor')).toBe('eingeschraenkt');
    expect(N.compat('blueprint', 'flexitarisch')).toBe('eingeschraenkt');
    expect(N.compat('wfpb', 'omnivor')).toBe('nein');
    expect(N.compat('dge', 'carnivor')).toBe('nein');
    expect(N.compat('if168', 'carnivor')).toBe('ja');
    expect(N.compat('lowcarb', 'vegan')).toBe('ja');
    expect(N.concepts({ form: 'vegan' }).filter((c) => c.vereinbar === 'nein').map((c) => c.key).sort()).toEqual(['carnivore', 'paleo']);
    expect(N.compat('gibt-es-nicht', 'vegan')).toBeNull();
    expect(N.conflicts('vegan', ['paleo', 'dge'])).toEqual([{ a: 'paleo', b: 'vegan', art: 'form' }]);
    expect(N.conflicts('omnivor', ['keto', 'phd'])).toEqual([{ a: 'keto', b: 'phd', art: 'konzept' }]);
  });

  test('rules("vegan") schließt fleisch, fisch und tierisch aus; die übrigen Formen nach E.2', () => {
    const { N } = load();
    expect(N.rules('vegan').ausschluss_tags).toEqual(['fleisch', 'fisch', 'tierisch']);
    expect(N.rules('vegan').hervor).toEqual(['Vitamin B12', 'Jod', 'Eisen', 'Calcium', 'Zink', 'EPA+DHA']);
    expect(N.rules('vegetarisch').ausschluss_tags).toEqual(['fleisch', 'fisch']);
    expect(N.rules('vegetarisch').hervor).toEqual(['Eisen', 'Zink', 'Vitamin B12']);
    expect(N.rules('pescetarisch').ausschluss_tags).toEqual(['fleisch']);
    expect(N.rules('omnivor').ausschluss_tags).toEqual([]);
    expect(N.rules('flexitarisch').hinweise).toContain('fleisch_max_2x_woche');
    const c = N.rules('carnivor');
    expect(c.nur_mit_tags).toEqual(['tierisch', 'fleisch', 'fisch']);
    expect(c.nicht_abgedeckt).toEqual(['Ballaststoffe', 'Vitamin C', 'Folat']);
    expect(N.rules('unbekannt').form).toBe('omnivor');
  });

  test('Regeln mehrerer Konzepte: restriktivere Regel gewinnt', () => {
    const { N } = load();
    const r = N.rules('omnivor', ['paleo', 'wfpb', 'mediterran', 'nordic', 'if168', 'if1410', 'tre_early', 'phd', 'mind']);
    expect(r.ausschluss_tags).toEqual(['tierisch', 'fleisch', 'fisch', 'verarbeitet']);
    expect(r.ausschluss_gruppen.map((g) => g.gruppe)).toEqual(['getreide', 'huelsenfruechte', 'milchprodukt', 'zucker']);
    expect(r.fenster).toEqual({ fenster_h: 8, ende_max: '17:00' });
    expect(r.grenzen.fisch_pro_woche_min).toBe(2);
    expect(r.grenzen.rotes_fleisch_g_woche_max).toBe(100);
    expect(r.bevorzugt_fett).toEqual(['olivenoel', 'nuesse', 'rapsoel']);
    expect(r.hinweise).toContain('restriktiv');
    expect(N.rules('vegetarisch', ['mediterran']).grenzen.fisch_pro_woche_min).toBeUndefined();
    expect(N.rules('vegan', ['highprotein']).hinweise).toContain('highprotein_vegan');
  });
});

test.describe('Allergene und Lebensmittelprüfung (Plan E.3)', () => {
  test('allergenGuess: Wortlisten je Schlüssel', () => {
    const { N } = load();
    expect(N.allergenGuess('Skyr Natur')).toContain('milch');
    expect(N.allergenGuess('Vollkornbrot')).toContain('gluten');
    expect(N.allergenGuess('Tofu')).toEqual(['soja']);
    expect(N.allergenGuess('Hähnchenbrust')).toEqual([]);
    expect(N.allergenGuess('Mandelmilch')).toEqual(['schalenfruechte']);
    expect(N.allergenGuess('Hafermilch')).toEqual(['gluten']);
    expect(N.allergenGuess('Erdnussbutter')).toEqual(['erdnuesse']);
    expect(N.allergenGuess('Rührei')).toContain('eier');
    expect(N.allergenGuess('Lachsfilet')).toContain('fisch');
    expect(N.allergenGuess('Buchweizen')).toEqual([]);
    expect(N.allergenGuess('Laktosefreie Milch')).toContain('milch');
    expect(N.allergenGuess('Laktosefreie Milch')).not.toContain('laktose');
    expect(N.allergenGuess('Veganer Joghurt')).not.toContain('milch');
    expect(N.allergenGuess('Hummus')).toContain('sesam');
    expect(N.allergenGuess('')).toEqual([]);
    expect(N.allergenGuess(null)).toEqual([]);
  });

  test('checkFood meldet "vermutet" bei der Heuristik und "sicher" bei einem alg-Feld', () => {
    const { N } = load();
    const ep = { allergene: ['milch'], unvertraeglichkeiten: [] };
    const v = N.checkFood('Skyr Natur', ep);
    expect(v.vermutet).toEqual(['milch']);
    expect(v.sicher).toEqual([]);
    expect(v.ok).toBe(false);
    expect(v.warnungen).toContainEqual({ typ: 'allergen', key: 'milch', sicher: false });
    const s = N.checkFood({ de: 'Irgendwas', alg: ['milch'] }, ep);
    expect(s.sicher).toEqual(['milch']);
    expect(s.vermutet).toEqual([]);
    expect(s.warnungen).toContainEqual({ typ: 'allergen', key: 'milch', sicher: true });
    const frei = N.checkFood({ de: 'Skyr Natur', alg: [] }, ep);
    expect(frei.ok).toBe(true);   /* ein leeres alg-Feld ist eine Angabe: sicher ohne Allergen */
    expect(N.checkFood('Tofu', ep).ok).toBe(true);
    expect(N.checkFood('Skyr', {}).ok).toBe(true);
    expect(N.checkFood('Skyr').ok).toBe(true);
  });

  test('checkFood: Unverträglichkeiten, Zöliakie (auch Spuren), Ernährungsform, Konzept-Gruppen und Abneigungen', () => {
    const { N } = load();
    expect(N.checkFood({ de: 'Milch', alg: ['milch', 'laktose'] }, { unvertraeglichkeiten: ['laktose'] }).sicher).toEqual(['laktose']);
    expect(N.checkFood('Joghurt', { unvertraeglichkeiten: ['fruktose'] }).ok).toBe(true);
    expect(N.checkFood('Apfelsaft', { unvertraeglichkeiten: ['fruktose'] }).vermutet).toEqual(['fruktose_hoch']);
    expect(N.checkFood({ de: 'Haferflocken', alg: ['gluten'] }, { unvertraeglichkeiten: ['zoeliakie'] }).sicher).toEqual(['gluten']);
    expect(N.checkFood({ de: 'Malzbier', alg: [] }, { unvertraeglichkeiten: ['zoeliakie'] }).vermutet).toEqual(['gluten']);
    const vegan = N.checkFood({ de: 'Skyr natur', tags: ['vegetarisch', 'tierisch'] }, { form: 'vegan' });
    expect(vegan.form).toEqual({ ok: false, verstoss: ['tierisch'], vermutet: false });
    expect(vegan.warnungen).toContainEqual({ typ: 'form', form: 'vegan', verstoss: ['tierisch'], sicher: true });
    const geraten = N.checkFood('Hähnchenbrust', { form: 'vegetarisch' });
    expect(geraten.form.ok).toBe(false);
    expect(geraten.form.vermutet).toBe(true);
    expect(N.checkFood({ de: 'Tofu', tags: ['vegan'] }, { form: 'vegan' }).ok).toBe(true);
    expect(N.checkFood('Veganer Aufschnitt', { form: 'vegan' }).ok).toBe(true);
    expect(N.checkFood({ de: 'Brokkoli', tags: ['vegan'] }, { form: 'carnivor' }).form.ok).toBe(false);
    expect(N.checkFood({ de: 'Rinderhack', tags: ['fleisch', 'tierisch'] }, { form: 'carnivor' }).form.ok).toBe(true);
    const paleo = N.checkFood({ de: 'Haferflocken', kat: 'Getreide', tags: ['vegan'], alg: ['gluten'] }, { form: 'omnivor', konzepte: ['paleo'] });
    expect(paleo.konzepte).toEqual([{ konzept: 'paleo', gruppe: 'getreide' }]);
    expect(N.checkFood('Rote Linsen', { konzepte: ['paleo'] }).konzepte).toEqual([{ konzept: 'paleo', gruppe: 'huelsenfruechte' }]);
    expect(N.checkFood({ id: 'tofu_natur', de: 'Tofu natur' }, { abneigungen: [{ id: 'tofu_natur', name: 'Tofu' }] }).abneigung).toBe(true);
    expect(N.checkFood('Rosenkohl', { abneigungen: [{ name: 'Rosenkohl' }] }).abneigung).toBe(true);
    expect(N.checkFood('Rosenkohl Suppe', { abneigungen: [{ name: 'Rosenkohl' }] }).abneigung).toBe(true);
    expect(N.checkFood('Blumenkohl', { abneigungen: [{ name: 'Rosenkohl' }] }).abneigung).toBe(false);
  });
});

test.describe('Basis-DB (Plan B): ohne Datei leer, mit Stub gemäß B.3 und B.4', () => {
  test('ohne BL.data.foodsBase liefert BL.nutri ohne Fehler leere Ergebnisse', async () => {
    const { N } = load();
    expect(N.foods()).toEqual([]);
    expect(N.byId('skyr_natur')).toBeNull();
    expect(N.search('skyr')).toEqual([]);
    expect(N.search('')).toEqual([]);
    expect(N.match('Skyr Natur 500g')).toBeNull();
    expect(await N.adopt('skyr_natur')).toEqual({ ok: false, grund: 'keine_basis' });
    expect(N.concepts().length).toBe(19);
  });

  test('foods() baut Objekte aus cols/rows; ein kaputter Eintrag stört nicht; auch eine Liste von Objekten und BL.foodsBase werden gelesen', () => {
    const { N } = load({ base: { cols: COLS, rows: ROWS.concat([['kaputt'], [null]]) } });
    const f = N.foods();
    expect(f).toHaveLength(5);
    expect(f[0].id).toBe('skyr_natur');
    expect(f[0].tags).toEqual(['vegetarisch', 'tierisch']);
    expect(f[0].ges_fett_g).toBe(0.1);
    expect(f[3].src).toEqual({ db: 'USDA', id: '171477' });
    expect(f[1].b12_ug).toBeNull();
    expect(f[1].ca_mg).toBe(54);
    const viaObj = load({ base: ROWS.map((r) => Object.fromEntries(COLS.map((c, i) => [c, r[i]]))) });
    expect(viaObj.N.foods()).toHaveLength(5);
  });

  test('search: Umlaute normalisiert, Präfix vor Wortanfang vor Teilstring, eigene Lebensmittel zuerst, Ergebnis je Portion', () => {
    const { N } = load({ base: BASE });
    expect(N.search('haehnchen')[0].id).toBe('haehnchenbrust');
    expect(N.search('hähnchen')[0].id).toBe('haehnchenbrust');
    expect(N.search('skyr').map((r) => r.id)).toEqual(['skyr_natur']);
    expect(N.search('natur').map((r) => r.id).sort()).toEqual(['skyr_natur', 'tofu_natur']);
    expect(N.search('tofu nat')[0].id).toBe('tofu_natur');
    expect(N.search('chicken')[0].id).toBe('haehnchenbrust');
    expect(N.search('zzz')).toEqual([]);
    const eigene = [{ id: 'mein-skyr', name: 'Skyr Vanille', kcal: 90, protein_g: 10, portion: '1 Becher' }];
    const r = N.search('skyr', { eigene });
    expect(r.map((x) => [x.quelle, x.id])).toEqual([['eigen', 'mein-skyr'], ['basis', 'skyr_natur']]);
    expect(r[1].je_portion).toEqual({ kcal: 94.5, protein_g: 16.5, g: 150, portion: '1 Becher 150 g' });
    expect(r[0].je_portion.kcal).toBe(90);
    expect(N.search('n', { limit: 2 })).toHaveLength(2);
    expect(N.portionInfo({ portion: '1 EL 10 g' })).toEqual({ text: '1 EL 10 g', g: 10, faktor: 0.1 });
    expect(N.portionInfo({ portion: '100 ml' }).g).toBe(100);
    expect(N.portionInfo({}).g).toBe(100);
  });

  test('match: Markenwörter und Packungsgrößen fallen weg, Schwelle 0,72', () => {
    const { N } = load({ base: BASE });
    const m = N.match('ja! Skyr Natur 500g');
    expect(m.id).toBe('skyr_natur');
    expect(m.score).toBe(1);
    expect(N.match('REWE Bio Haferflocken 500 g').id).toBe('haferflocken');
    expect(N.match('Milbona Skyr Natur 4x150g').id).toBe('skyr_natur');
    expect(N.match('Tofu Natur 2 x 200 g').id).toBe('tofu_natur');
    expect(N.match('Schokoladenkuchen')).toBeNull();
    expect(N.match('Skyr Vanille')).toBeNull();
    expect(N.match('Skyr Vanille', { schwelle: 0.3 }).id).toBe('skyr_natur');
    expect(N.match('')).toBeNull();
    expect(N.match('ja!')).toBeNull();
  });

  test('adopt legt lebensmittel/<id> im Format von B.4 an; eigene Einträge mit gleicher basis_id oder gleichem Namen haben Vorrang', async () => {
    const { N, store, events } = load({ base: BASE });
    const a = await N.adopt('skyr_natur');
    expect(a).toEqual({ ok: true, neu: true, id: 'skyr_natur' });
    const d = store.db.lebensmittel.skyr_natur;
    expect(d).toEqual({
      name: 'Skyr natur', kategorie: 'Milchprodukt', portion: '100 g', kcal: 63, protein_g: 11, fett_g: 0.2, ges_fett_g: 0.1, kh_g: 4, zucker_g: 4, ballaststoffe_g: 0, salz_g: 0.1,
      mikronaehrstoffe: '', mikro_richtwert: 'Jod: 9 µg; Calcium: 120 mg; Vitamin B12: 0,4 µg', quelle_typ: 'Richtwert (BLS 4.0)', notiz: '', basis_id: 'skyr_natur', allergene: ['milch', 'laktose'], tags: ['vegetarisch', 'tierisch']
    });
    expect(events.some((e) => e[0] === 'lebensmittel')).toBe(true);
    expect(await N.adopt('skyr_natur')).toEqual({ ok: true, neu: false, id: 'skyr_natur', vorhanden: 'basis' });
    const u = await N.adopt('haehnchenbrust');
    expect(store.db.lebensmittel.haehnchenbrust.quelle_typ).toBe('Richtwert (USDA)');
    expect(store.db.lebensmittel.haehnchenbrust.mikro_richtwert).toBe('Vitamin D: 0,17 µg; Jod: 0,4 µg; Calcium: 5 mg; Vitamin B12: 0,3 µg');
    expect(u.neu).toBe(true);
    expect(await N.adopt('gibt-es-nicht')).toEqual({ ok: false, grund: 'unbekannt' });
    /* eigenes Lebensmittel mit gleichem Namen (anderer Schreibweise) oder basis_id: kein Duplikat */
    const own = load({ base: BASE, db: { lebensmittel: { meins: { name: 'tofu  Natur', kcal: 100 }, x2: { name: 'Hafer', basis_id: 'haferflocken' } } } });
    expect(await own.N.adopt('tofu_natur')).toEqual({ ok: true, neu: false, id: 'meins', vorhanden: 'eigen' });
    expect(await own.N.adopt('haferflocken')).toEqual({ ok: true, neu: false, id: 'x2', vorhanden: 'eigen' });
    expect(Object.keys(own.store.db.lebensmittel).sort()).toEqual(['meins', 'x2']);
  });

  test('der doc von adopt wird vom Nährstoff-Check des er-Moduls gelesen (Namen und Einheiten wie in NUTR)', async () => {
    const er = read('src/modules/er/script.js');
    const names = [...er.matchAll(/\{k:'([^']+)', u:'([^']+)'/g)].map((m) => [m[1], m[2]]);
    const { N } = load();
    expect(N.MIKRO.map((m) => [m[1], m[2]])).toEqual(names);
    expect(N.MACRO_KEYS).toEqual(['kcal', 'protein_g', 'fett_g', 'ges_fett_g', 'kh_g', 'zucker_g', 'ballaststoffe_g', 'salz_g']);
    expect(N.TAG_DEFAULTS).toEqual({ ziel_kcal: 1840, ziel_protein: 150, ziel_ballaststoffe: 30, ziel_ges_fett: 20 });
    expect(er).toMatch(/const TAG_DEFAULTS = \{ziel_kcal:1840, ziel_protein:150, ziel_ballaststoffe:30, ziel_ges_fett:20\}/);
  });
});

test.describe('Ernährungsprofil (Plan E.5)', () => {
  test('normalize: Standardwerte, unbekannte Schlüssel fallen weg, Abneigungen dedupliziert', () => {
    const { N } = load();
    const d = N.profil.normalize({ form: 'vegan', konzepte: ['keto', 'quatsch'], allergene: ['milch', 'x'], unvertraeglichkeiten: ['laktose', 'y'], abneigungen: ['Rosenkohl', { name: 'rosenkohl' }, { id: 'tofu_natur', name: 'Tofu' }, 5, { name: '' }],
      mahlzeiten_pro_tag: '3', essensfenster: ['12:00', '20:00'], kocht: 'ja', laeden: ['rewe', 'zzz'], budget_monat: '250,5', ziel: 'abnehmen', aktivitaet: 'aktiv' });
    expect(d).toMatchObject({ v: 1, form: 'vegan', konzepte: ['keto'], allergene: ['milch'], unvertraeglichkeiten: ['laktose'], mahlzeiten_pro_tag: 3, essensfenster: ['12:00', '20:00'], kocht: 'ja', laeden: ['rewe'], budget_monat: 250.5,
      ziel: 'abnehmen', aktivitaet: 'aktiv', ziele: null, uebernommen_in_beispieltag: false });
    expect(d.abneigungen).toEqual([{ name: 'Rosenkohl' }, { id: 'tofu_natur', name: 'Tofu' }]);
    const leer = N.profil.normalize(null);
    expect(leer).toMatchObject({ form: 'omnivor', konzepte: ['dge'], allergene: [], abneigungen: [], essensfenster: null, ziel: 'halten', aktivitaet: null, kocht: null, budget_monat: null });
    expect(N.profil.normalize({ essensfenster: ['25:00', '20:00'] }).essensfenster).toBeNull();
    expect(N.profil.normalize({ ziele: { kcal: 2000, protein_g: 'x', ballaststoffe_g: null } }).ziele).toEqual({ kcal: 2000, ballaststoffe_g: null });
  });

  test('save berechnet die Ziele aus Profil, Gewicht und Trainingstagen, schreibt config/ernaehrungsprofil und sendet das Ereignis; load liest zurück', async () => {
    const db = { hc_tage: { 'Gewicht__2026-10-30': { typ: 'Gewicht', datum: '2026-10-30', felder: { Gewicht: { avg: 79 } } }, 'Gewicht__2026-10-31': { typ: 'Gewicht', datum: '2026-10-31', felder: { Gewicht: { avg: 80 } } } },
      config: { trainingsprofil: { tage: 4 } } };
    const { N, store, events, BL } = load({ db });
    BL.config = { get: () => m36 };
    expect(await N.profil.load()).toBeNull();
    expect(await N.weightKg()).toBe(80);
    expect(await N.trainingstage()).toBe(4);
    const d = await N.profil.save({ form: 'omnivor', konzepte: ['dge'], ziel: 'halten', aktivitaet: 'aktiv' });
    expect(d.ziele.kcal).toBe(Math.round(1750 * 1.9 / 5) * 5);
    expect(d.ziele.protein_g).toBe(130);
    expect(store.db.config.ernaehrungsprofil.ziele.kcal).toBe(d.ziele.kcal);
    expect(events.filter((e) => e[0] === 'ernaehrungsprofil')).toHaveLength(1);
    expect((await N.profil.load()).form).toBe('omnivor');
    const o = await N.profil.save({ ziele: { kcal: 2000 } }, { ziele: false });
    expect(o.ziele).toEqual({ kcal: 2000 });
    const ohne = await N.profil.save({ aktivitaet: 'aktiv' }, { ziele: false });
    expect(ohne.ziele).toBeNull();
  });

  test('coachProfil: Kurzform ohne Ids, ohne Zielgewicht', () => {
    const { N } = load();
    expect(N.coachProfil(null)).toBeNull();
    const c = N.coachProfil({ form: 'vegan', konzepte: ['dge'], allergene: ['soja'], abneigungen: [{ id: 'a', name: 'Rosenkohl' }], ziel: 'abnehmen', ziele: { kcal: 2000 } });
    expect(c).toMatchObject({ form: 'vegan', konzepte: ['dge'], allergene: ['soja'], unvertraeglichkeiten: [], abneigungen: ['Rosenkohl'], ziel: 'abnehmen', ziele: { kcal: 2000 } });
    expect(JSON.stringify(c)).not.toMatch(/zielgewicht|gewicht_kg/i);
  });
});

test.describe('Werkzeug propose_nutrition_profile: Schlüsselmengen und Quelle stimmen mit BL.nutri überein', () => {
  test('die Aufzählungen im Schema (41-tools-write.js, ohne BL.nutri geladen) sind dieselben wie in BL.nutri', () => {
    const { N } = load();
    const box = { BL: {} };
    vm.runInNewContext(read('src/core/41-tools-write.js'), box);
    const t = box.BL.toolsWrite.tool('propose_nutrition_profile');
    expect(t).toBeTruthy();
    expect(t.mutates).toBe(true);
    expect(t.direct).toBeFalsy();
    const p = t.inputSchema.properties;
    expect(p.form.enum).toEqual(N.FORMS);
    expect(p.konzepte.items.enum).toEqual(N.KONZEPTE);
    expect(p.allergene.items.enum).toEqual(N.ALLERGENE);
    expect(p.unvertraeglichkeiten.items.enum).toEqual(N.UNVERTRAEGLICHKEITEN);
    expect(p.ziel.enum).toEqual(N.ZIELE);
    expect(p.aktivitaet.enum).toEqual(N.AKTIVITAET);
    expect(p.kocht.enum).toEqual(N.KOCHT);
    expect(p.laeden.items.enum).toEqual(N.LAEDEN);
    expect(Object.keys(p)).not.toContain('ziele');
    expect(Object.keys(p)).not.toContain('datum');
    expect(Object.keys(p)).not.toContain('zeit');
  });
});
