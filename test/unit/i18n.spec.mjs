/* Mehrsprachigkeit und Einheiten (PLAN-STUFE2 F8, Abnahme): Kern src/core/15-i18n.js und src/core/16-units.js laufen ohne Browser in einem vm-Kontext.
   Geprüft werden Rückfallkette, Platzhalter, Plural (de/en/pl/ru/ar-frei), Zahl- und Datumsformat je Sprache, fehlende Schlüssel, Sprachwahl aus dem System,
   die Zusammenführung der Sprachdateien (build/i18n-merge.mjs), die Unversehrtheit der Übersetzungen (Platzhalter, keine Emojis) und den Bericht (build/i18n-report.mjs).
   Nur synthetische Eingaben, keine Gesundheitsdaten. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mergeI18n, CODES } from '../../build/i18n-merge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/** Kern in einem eigenen Kontext laden: languages = navigator.languages, pref = gespeicherte Wahl (bl.lang), target = "web" | "artifact", cfg = config/ui */
function load({ languages = ['de-DE'], pref = null, target = 'web', cfg = {}, maps = {} } = {}) {
  const store = new Map(); if (pref) store.set('bl.lang', pref);
  const events = [];
  const BL = { target, data: {}, emit: (...a) => events.push(a), on: () => {}, config: { get: () => cfg, save: async (p) => { Object.assign(cfg, p); return { saved: true }; } } };
  const LS = { get: (k) => (store.has(k) ? store.get(k) : null), set: (k, v) => store.set(k, v) };
  const ctx = vm.createContext({ BL, LS, navigator: { languages, language: languages[0] }, console, Promise, setTimeout });
  vm.runInContext(read('src/core/15-i18n.js'), ctx, { filename: '15-i18n.js' });
  vm.runInContext(read('src/data/units-marker.js'), ctx, { filename: 'units-marker.js' });
  vm.runInContext(read('src/core/16-units.js'), ctx, { filename: '16-units.js' });
  for (const [code, map] of Object.entries(maps)) BL.i18n.register(code, map);
  return { BL, store, events, cfg };
}

test.describe('i18n-Kern', () => {
  test('Sprachwahl: Systemsprache, Regionen, Rückfall en, feste Wahl', () => {
    expect(load({ languages: ['de-AT'] }).BL.i18n.lang()).toBe('de');
    expect(load({ languages: ['en-GB', 'de'] }).BL.i18n.lang()).toBe('en');
    expect(load({ languages: ['pt-PT'] }).BL.i18n.lang()).toBe('pt-BR');
    expect(load({ languages: ['zh-CN', 'fr-CA'] }).BL.i18n.lang()).toBe('fr');       // erste angebotene Sprache der Liste
    expect(load({ languages: ['ja-JP'] }).BL.i18n.lang()).toBe('en');                // nichts passt: en
    expect(load({ languages: ['tr-TR'], pref: 'auto' }).BL.i18n.lang()).toBe('tr');
    expect(load({ languages: ['tr-TR'], pref: 'pl' }).BL.i18n.lang()).toBe('pl');    // feste Wahl schlägt das System
    expect(load({ languages: ['tr-TR'], pref: 'xx' }).BL.i18n.pref()).toBe('auto');  // ungültige Wahl wird ignoriert
    const a = load({ languages: ['ru-RU'], target: 'artifact' }).BL.i18n;
    expect(a.offered()).toEqual(['de', 'en']);
    expect(a.lang()).toBe('en');                                                     // im Artifact nur de und en
    const names = load().BL.i18n.LANGS;
    expect(names.map((l) => l.code)).toEqual(CODES);
    expect(names.find((l) => l.code === 'de').status).toBe('quelle');
  });

  test('Rückfallkette: gewählte Sprache, dann en, dann deutscher Quelltext, dann Schlüssel', () => {
    const { BL } = load({ languages: ['tr-TR'], maps: {
      de: { 'x.nur_de': 'Nur deutsch {name}' },
      en: { 'Speichern': 'Save', 'x.beide': 'Both en', 'x.nur_en': 'Only en' },
      tr: { 'x.beide': 'Her ikisi tr', 'Abbrechen': 'İptal' }
    } });
    const t = BL.t;
    expect(t('x.beide')).toBe('Her ikisi tr');            // Sprache hat Vorrang
    expect(t('Abbrechen')).toBe('İptal');
    expect(t('Speichern')).toBe('Save');                  // tr fehlt -> en
    expect(t('x.nur_en')).toBe('Only en');
    expect(t('x.nur_de', { name: 'Max' })).toBe('Nur deutsch Max'); // tr, en fehlen -> deutscher Text aus de
    expect(t('Ganz unbekannter Quelltext')).toBe('Ganz unbekannter Quelltext');  // Bestandscode: Quelltext selbst
    expect(t('x.unbekannt')).toBe('x.unbekannt');         // Namensraum-Schlüssel ohne Eintrag: Schlüssel
    expect(t('x.beide', null, 'en')).toBe('Both en');     // dritte Parameter: andere Sprache
    expect(t('x.beide', null, 'de')).toBe('x.beide');     // de hat den Schlüssel nicht -> Schlüssel
  });

  test('Platzhalter und Plural nach Intl.PluralRules (de, en, pl, ru, tr)', () => {
    const P = '{n, plural, =0 {keine} one {# Eintrag} few {# Einträge (few)} many {# Einträge (many)} other {# Einträge}}';
    const pluralIn = (lang, n) => { const { BL } = load({ languages: [lang], maps: { [lang === 'en' ? 'en' : lang]: { p: P }, de: { p: P } } }); return BL.t('p', { n }); };
    expect(pluralIn('de-DE', 0)).toBe('keine');
    expect(pluralIn('de-DE', 1)).toBe('1 Eintrag');
    expect(pluralIn('de-DE', 2)).toBe('2 Einträge');
    expect(pluralIn('en-US', 1)).toBe('1 Eintrag');
    expect(pluralIn('en-US', 5)).toBe('5 Einträge');
    // Polnisch: one = 1, few = 2-4 (12-14 ausgenommen), many = 5-21, 22-24 few
    expect(pluralIn('pl-PL', 1)).toBe('1 Eintrag');
    expect(pluralIn('pl-PL', 3)).toBe('3 Einträge (few)');
    expect(pluralIn('pl-PL', 5)).toBe('5 Einträge (many)');
    expect(pluralIn('pl-PL', 12)).toBe('12 Einträge (many)');
    expect(pluralIn('pl-PL', 22)).toBe('22 Einträge (few)');
    // Russisch: 1 one, 2-4 few, 5-20 many, 21 one, 22 few
    expect(pluralIn('ru-RU', 21)).toBe('21 Eintrag');
    expect(pluralIn('ru-RU', 23)).toBe('23 Einträge (few)');
    expect(pluralIn('ru-RU', 11)).toBe('11 Einträge (many)');
    expect(pluralIn('tr-TR', 2)).toBe('2 Einträge');    // Türkisch: one/other
    // Einfache Platzhalter, Mehrfachverwendung, unbekannte bleiben stehen
    const { BL } = load({ maps: { de: { a: '{x} und {x} und {y}' } } });
    expect(BL.t('a', { x: 'A' })).toBe('A und A und {y}');
    expect(BL.t('Hallo {name}', { name: 'Welt' })).toBe('Hallo Welt');
  });

  test('Zahl, Datum, Zeit, Wochentag je Sprache (Stichproben über Intl)', () => {
    const sample = (lang) => {
      const { BL } = load({ languages: [lang] });
      const I = BL.i18n;
      return { num: I.num(12345.5, { d: 1 }), date: I.date('2026-11-03', 'short'), long: I.date('2026-11-03', 'long'), day: I.dayName(1), time: I.time(new Date(2026, 10, 3, 14, 5)) };
    };
    const de = sample('de-DE'), en = sample('en-US'), pl = sample('pl-PL'), ru = sample('ru-RU'), tr = sample('tr-TR'), fr = sample('fr-FR');
    expect(de.num).toBe('12.345,5'); expect(de.date).toBe('03.11.2026'); expect(de.day).toBe('Montag'); expect(de.time).toBe('14:05');
    expect(en.num).toBe('12,345.5'); expect(en.date).toBe('11/03/2026'); expect(en.day).toBe('Monday'); expect(en.long).toBe('November 3, 2026');
    expect(pl.num.replace(/\s/g, ' ')).toBe('12 345,5'); expect(pl.day).toBe('poniedziałek');
    expect(ru.day).toBe('понедельник'); expect(ru.date).toBe('03.11.2026');
    expect(tr.num).toBe('12.345,5'); expect(tr.day).toBe('Pazartesi');
    expect(fr.date).toBe('03/11/2026'); expect(fr.day).toBe('lundi');
    const { BL } = load();
    expect(BL.i18n.num(null)).toBe('–'); expect(BL.i18n.num('abc')).toBe('–'); expect(BL.i18n.num(2, { d: 2, unit: 'kg' }).replace(/\s/g, ' ')).toBe('2,00 kg');
    expect(BL.i18n.date('kein Datum')).toBe('');
  });

  test('missing() zählt Rückgriffe, coachLine() nennt die Sprache', () => {
    const { BL } = load({ languages: ['en-US'], maps: { de: { 'k.da': 'da' }, en: { 'k.da': 'there', 'Nur en': 'Only en' } } });
    BL.t('k.fehlt'); BL.t('k.fehlt'); BL.t('Unbekannter Text'); BL.t('k.da');
    const m = BL.i18n.missing();
    expect(m['k.fehlt']).toBe(2);
    expect(m['Unbekannter Text']).toBe(1);
    expect(m['k.da']).toBeUndefined();
    expect(BL.i18n.report()).toContain('`k.fehlt` (2x)');
    expect(BL.i18n.coachLine()).toContain('Englisch');
    expect(load({ languages: ['de-DE'] }).BL.i18n.coachLine()).toBe('Antworte auf Deutsch.');
    expect(load({ languages: ['ru-RU'] }).BL.i18n.coachLine()).toContain('Русский');
  });

  test('setLang speichert in config/ui und bl.lang, lehnt unbekannte Codes ab', async () => {
    const { BL, store, cfg, events } = load({ languages: ['de-DE'] });
    await BL.i18n.setLang('pl', { noReload: true });
    expect(store.get('bl.lang')).toBe('pl');
    expect(cfg.lang).toBe('pl');
    expect(events.some((e) => e[0] === 'lang' && e[1] === 'pl')).toBe(true);
    await BL.i18n.setLang('auto', { noReload: true });
    expect(cfg.lang).toBe('auto');
    await expect(BL.i18n.setLang('xx', { noReload: true })).rejects.toThrow();
  });
});

test.describe('Sprachdateien', () => {
  const M = mergeI18n(ROOT);
  const ph = (s) => (s.match(/\{[A-Za-z_]\w*\}/g) || []).sort().join(',');

  test('Zusammenführung: zehn Sprachen, keine Warnungen, Status je Sprache', () => {
    expect(M.codes).toEqual(['de', 'en', 'es', 'fr', 'it', 'pt-BR', 'nl', 'pl', 'ru', 'tr']);
    expect(M.warnings).toEqual([]);
    for (const c of M.codes) expect(M.status[c] && M.status[c].status, 'Status ' + c).toBeTruthy();
    expect(M.status.de.status).toBe('quelle');
    expect(M.status.en.status).toBe('reviewed');
    for (const c of ['es', 'fr', 'it', 'pt-BR', 'nl', 'pl', 'ru', 'tr']) expect(M.status[c].status, c).toBe('machine');
    expect(Object.keys(M.maps.en).length).toBeGreaterThan(500);
  });

  test('Namensraum-Schlüssel: jeder deutsche Schlüssel hat eine englische Entsprechung', () => {
    const missing = Object.keys(M.maps.de).filter((k) => !(k in M.maps.en));
    expect(missing, 'in en fehlend: ' + missing.join(', ')).toEqual([]);
  });

  test('acht weitere Sprachen: Modulnamen, Sprachliste und Marker vollständig, Hülle zu mindestens 97 Prozent', () => {
    const en = Object.keys(M.maps.en);
    const eigen = en.filter((k) => /^(lang|module|marker)\./.test(k) && !/\.short$/.test(k));
    const hülle = en.filter((k) => !/^[a-z][a-z0-9]*(\.[A-Za-z0-9_\-]+)+$/.test(k));   // Quelltext-Schlüssel (deutscher Text)
    expect(eigen.length).toBeGreaterThan(40);
    for (const c of ['es', 'fr', 'it', 'pt-BR', 'nl', 'pl', 'ru', 'tr']) {
      const fehlt = eigen.filter((k) => !(k in M.maps[c]));
      expect(fehlt, c + ': Namensräume lang/module/marker').toEqual([]);
      const quote = hülle.filter((k) => k in M.maps[c]).length / hülle.length;
      expect(quote, c + ' Abdeckung der Hülle').toBeGreaterThan(0.97);
    }
  });

  test('Platzhalter bleiben in jeder Sprache erhalten, keine Emojis, keine leeren Texte', () => {
    const problems = [];
    for (const c of M.codes) {
      for (const [k, v] of Object.entries(M.maps[c])) {
        if (!v.trim()) problems.push(`${c}: leerer Text für ${k}`);
        if (/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(v)) problems.push(`${c}: Emoji in ${k}`);
        const ns = /^[a-z][a-z0-9_]*(\.[A-Za-z0-9_\-]+)+$/.test(k);
        const src = ns ? (M.maps.de[k] != null ? M.maps.de[k] : null) : k;   // Quelltext-Schlüssel sind der deutsche Text selbst
        if (src != null && c !== 'de' && ph(src) !== ph(v)) problems.push(`${c}: Platzhalter von "${k.slice(0, 50)}" weichen ab`);
      }
    }
    expect(problems.slice(0, 20)).toEqual([]);
  });

  test('Übersetzungen der Hülle in en vollständig (Katalogschlüssel der Zielbereiche)', () => {
    const cat = JSON.parse(read('src/i18n/de.catalog.json'));
    const mine = (f) => /^src\/(modules\/(st|ov|pr|im)\/|shell\/)/.test(f);
    const dyn = (k) => /^[.#<"]|["=]$|^\W|\{position|^[A-Za-z]+:$|^[\w.\-]+\([^)]*\)$/.test(k);   // Code-Fragmente
    // Namespace-Schlüssel (z. B. backup.exp.passwort) liefern ihre Agenten in src/i18n/parts/<namespace>.<code>.json; die Lücken meldet build/i18n-report.mjs
    const nsKey = (k) => /^[a-z][a-z0-9]*(\.[A-Za-z0-9_]+)+$/.test(k);
    const fehlt = Object.entries(cat).filter(([k, v]) => v.kind !== 'literal' && (v.files || []).some(mine) && !(k in M.maps.en) && !dyn(k) && !nsKey(k)).map(([k]) => k);
    expect(fehlt, 'Vorlagentexte ohne en: ' + fehlt.slice(0, 15).join(' | ')).toEqual([]);
  });
});

test.describe('BL.units', () => {
  const U = (cfg = {}, languages = ['de-DE']) => load({ languages, cfg: { units: cfg } }).BL.units;

  test('Anzeigeeinheit aus Region und Auswahl, Umrechnung beider Richtungen', () => {
    expect(U({}, ['de-DE']).pref('gewicht')).toBe('kg');
    expect(U({}, ['en-US']).pref('gewicht')).toBe('lb');
    expect(U({}, ['en-GB']).pref('gewicht')).toBe('kg');
    expect(U({ system: 'imperial' }).pref('laenge')).toBe('in');
    expect(U({ system: 'imperial', gewicht: 'kg' }).pref('gewicht')).toBe('kg');     // Einzelwahl schlägt das System
    const u = U({ system: 'imperial' });
    expect(u.conv('gewicht', 100, 'kg', 'lb')).toBeCloseTo(220.462, 3);
    expect(u.conv('gewicht', 220.462, 'lb', 'kg')).toBeCloseTo(100, 3);
    expect(u.conv('laenge', 180, 'cm', 'in')).toBeCloseTo(70.866, 2);
    expect(u.conv('distanz', 10, 'km', 'mi')).toBeCloseTo(6.21371, 4);
    expect(u.conv('temp', 37, 'c', 'f')).toBeCloseTo(98.6, 5);
    expect(u.conv('temp', 98.6, 'f', 'c')).toBeCloseTo(37, 5);
    expect(u.conv('glukose', 90, 'mgdl', 'mmoll')).toBeCloseTo(4.996, 2);
    expect(u.conv('gewicht', 'x')).toBeNaN();
  });

  test('fmt und tile: Text in der Anzeigeeinheit, Speicherwert bleibt unberührt', () => {
    const u = U({ system: 'imperial' });
    const f = u.fmt('gewicht', 80);
    expect(f.einheit).toBe('lb'); expect(f.wert).toBeCloseTo(176.4, 1); expect(f.text.replace(/\s/g, ' ')).toBe('176,4 lb');   // Leerzeichen zwischen Zahl und Einheit ist geschützt
    expect(u.tile({ k: 'Gewicht', v: '78,4', u: 'kg' })).toEqual({ v: '172,8', u: 'lb' });
    expect(u.tile({ k: 'Schritte', v: '8.200', u: '' })).toEqual({ v: '8.200', u: '' });   // keine Gewichtseinheit: unverändert
    expect(u.tile({ k: 'Ruhepuls', v: '55', u: 'bpm' })).toEqual({ v: '55', u: 'bpm' });
    const m = U({});
    expect(m.fmt('gewicht', 80).text.replace(/\s/g, ' ')).toBe('80,0 kg');
    expect(m.tile({ v: '78,4', u: 'kg' })).toEqual({ v: '78,4', u: 'kg' });
  });

  test('Blutwert-Marker: Faktortabelle, HbA1c affin, Referenzbereich, Auswahl je Marker', () => {
    const u = U({ marker: { chol: 'mmol/l', hba1c: '%', tt: 'ng/dl' } });
    expect(u.marker.options('chol', 'mg/dl')).toEqual(['mg/dl', 'mmol/l']);
    expect(u.marker.conv('chol', 200, 'mg/dl', 'mmol/l')).toBeCloseTo(5.172, 2);
    expect(u.marker.conv('tg', 150, 'mg/dl', 'mmol/l')).toBeCloseTo(1.694, 2);
    expect(u.marker.conv('krea', 1, 'mg/dl', 'µmol/l')).toBeCloseTo(88.4, 3);
    expect(u.marker.conv('vitd', 30, 'ng/ml', 'nmol/l')).toBeCloseTo(74.88, 2);
    expect(u.marker.conv('glu', 90, 'mg/dl', 'mmol/l')).toBeCloseTo(4.996, 2);
    // HbA1c: katalog mmol/mol -> % (affin); Gegenprobe über die Umkehrfunktion
    const a = u.marker.alternatives('hba1c')[0];
    expect(a.u).toBe('%');
    expect(a.from(a.to(42))).toBeCloseTo(42, 6);
    expect(u.marker.conv('hba1c', 42, 'mmol/mol', '%')).toBeCloseTo(6.0, 1);
    expect(u.marker.conv('chol', 200, 'mg/dl', 'unbekannt')).toBeNull();
    // Anzeige: gewählte Einheit, Katalogwert bleibt Quelle
    expect(u.marker.unit('chol', 'mg/dl')).toBe('mmol/l');
    expect(u.marker.unit('ldl', 'mg/dl')).toBe('mg/dl');
    expect(u.marker.fmt('chol', 200, 'mg/dl')).toMatchObject({ einheit: 'mmol/l', umgerechnet: true });
    expect(u.marker.fmt('ldl', 100, 'mg/dl')).toMatchObject({ einheit: 'mg/dl', umgerechnet: false });
    const r = u.marker.range('chol', 125, 200, 'mg/dl');
    expect(r.einheit).toBe('mmol/l'); expect(r.lo).toBeCloseTo(3.2, 1); expect(r.hi).toBeCloseTo(5.2, 1);
    // Glukose-Schalter wirkt auf den Marker glu
    expect(U({ glukose: 'mmoll' }).marker.unit('glu', 'mg/dl')).toBe('mmol/l');
  });

  test('Faktortabelle: jede Alternative ist endlich und ungleich null', () => {
    const tab = load().BL.data.unitsMarker;
    for (const [id, list] of Object.entries(tab)) for (const a of list) {
      if (typeof a.to === 'function') { expect(Number.isFinite(a.to(10)), id).toBe(true); expect(Number.isFinite(a.from(10)), id).toBe(true); }
      else { expect(Number.isFinite(a.mul) && a.mul > 0, `${id} ${a.u}`).toBe(true); }
    }
  });
});

test.describe('Bericht und Werkzeuge', () => {
  test('i18n-report.mjs schreibt test-results/i18n-report.md mit Modulen und Sprachen', () => {
    const out = path.join(ROOT, 'test-results/i18n-report-test.md');
    const r = spawnSync(process.execPath, [path.join(ROOT, 'build/i18n-report.mjs'), '--out', out], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    const md = fs.readFileSync(out, 'utf8');
    expect(md).toContain('# Übersetzungsbericht');
    for (const m of ['shell', 'st', 'ov', 'pr']) expect(md).toContain('| ' + m);
    expect(md).toMatch(/\| Modul \| Schlüssel \| en \| es \| fr \| it \| pt-BR \| nl \| pl \| ru \| tr \|/);
    expect(md).toContain('## Review-Status');
    fs.rmSync(out, { force: true });
  });

  test('i18n-extract.mjs findet Vorlagentexte und t()-Aufrufe', async () => {
    const { extract, htmlStrings } = await import('../../build/i18n-extract.mjs');
    const s = htmlStrings('<div title="Hinweis"><h2>Überschrift</h2><script>var a="Kein Text";</script><p>Zeile <b>fett</b></p></div>').map((x) => x.key);
    expect(s).toEqual(expect.arrayContaining(['Hinweis', 'Überschrift', 'Zeile', 'fett']));
    expect(s).not.toContain('Kein Text');
    // Abnahme: Zeichen wie „×“ (Schließen-Knopf) sind kein Text; Umlaute und ß bleiben Buchstaben
    const z = htmlStrings('<button aria-label="×">×</button><i title="÷">÷</i><p>ß</p><p>Ä</p>').map((x) => x.key);
    expect(z).toEqual(['ß', 'Ä']);
    const cat = extract(ROOT);
    expect(Object.keys(cat).length).toBeGreaterThan(500);
    expect(cat['Speichern']).toBeTruthy();
  });
});
