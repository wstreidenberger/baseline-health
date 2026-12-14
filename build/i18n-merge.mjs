#!/usr/bin/env node
/* ===================================================================
   i18n-merge.mjs – mischt die Sprachdaten (PLAN-STUFE2 F8)
   Quellen:  src/i18n/<code>.json                      Grunddateien (Besitzer C2, später CI-2 für es fr it pt-BR nl pl ru tr)
             src/i18n/parts/<namensraum>.<code>.json   Blöcke der übrigen Agenten (flache Objekte {"report.title":"…"})
             src/i18n/status.json                      Review-Status je Sprache
   Ergebnis: je Sprache eine flache Zuordnung Schlüssel -> Text. Bei doppelten Schlüsseln gewinnt die Grunddatei, danach die Teildatei in alphabetischer Reihenfolge
             (jeder Konflikt mit abweichendem Text wird gemeldet).
   Aufruf:   node build/i18n-merge.mjs [--out <ordner>] [--check]   schreibt <ordner>/<code>.json (kompakt) und status.json; ohne --out nur Zusammenfassung; --check bricht bei Fehlern mit Exit 1 ab
   Modul:    import { mergeI18n } from './i18n-merge.mjs'  ->  { codes, maps, status, warnings, parts }
   =================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const CODES = ['de', 'en', 'es', 'fr', 'it', 'pt-BR', 'nl', 'pl', 'ru', 'tr'];
const ROOT = path.resolve(import.meta.dirname, '..');
const PART_RE = /^([A-Za-z0-9_-]+)\.(de|en|es|fr|it|pt-BR|nl|pl|ru|tr)\.json$/;

function readJson(file, warnings) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { warnings.push(`${path.relative(ROOT, file)}: kein gültiges JSON (${e.message})`); return null; }
}

export function mergeI18n(root = ROOT) {
  const dir = path.join(root, 'src/i18n'), pdir = path.join(dir, 'parts');
  const warnings = [], maps = {}, origin = {}, parts = {};
  for (const c of CODES) { maps[c] = {}; origin[c] = {}; }
  const take = (code, obj, label) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { warnings.push(`${label}: erwartet ein flaches Objekt`); return; }
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v !== 'string') { warnings.push(`${label}: Wert von "${k}" ist kein Text`); continue; }
      if (Object.prototype.hasOwnProperty.call(maps[code], k)) {
        if (maps[code][k] !== v) warnings.push(`${label}: Schlüssel "${k}" doppelt (${origin[code][k]} gewinnt, abweichender Text verworfen)`);
        continue;
      }
      maps[code][k] = v; origin[code][k] = label;
    }
  };
  for (const c of CODES) {
    const f = path.join(dir, c + '.json');
    if (fs.existsSync(f)) take(c, readJson(f, warnings), `src/i18n/${c}.json`);
  }
  if (fs.existsSync(pdir)) {
    for (const f of fs.readdirSync(pdir).sort()) {
      if (!f.endsWith('.json')) continue;
      const m = PART_RE.exec(f);
      if (!m) { warnings.push(`src/i18n/parts/${f}: Dateiname muss <namensraum>.<sprache>.json heißen (Sprachen: ${CODES.join(' ')})`); continue; }
      (parts[m[1]] = parts[m[1]] || []).push(m[2]);
      take(m[2], readJson(path.join(pdir, f), warnings), `src/i18n/parts/${f}`);
    }
  }
  let status = {};
  const sf = path.join(dir, 'status.json');
  if (fs.existsSync(sf)) status = readJson(sf, warnings) || {};
  return { codes: CODES, maps, status, warnings, parts };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--out');
  const r = mergeI18n();
  if (oi >= 0 && args[oi + 1]) {
    const out = path.resolve(args[oi + 1]);
    fs.mkdirSync(out, { recursive: true });
    for (const c of CODES) fs.writeFileSync(path.join(out, c + '.json'), JSON.stringify(r.maps[c]));
    fs.writeFileSync(path.join(out, 'status.json'), JSON.stringify(r.status));
  }
  console.log('i18n-merge: ' + CODES.map((c) => `${c} ${Object.keys(r.maps[c]).length}`).join(' · ') + (Object.keys(r.parts).length ? ` · Teile: ${Object.keys(r.parts).sort().join(' ')}` : ''));
  for (const w of r.warnings) console.warn('WARNUNG: ' + w);
  if (args.includes('--check') && r.warnings.length) process.exit(1);
}
