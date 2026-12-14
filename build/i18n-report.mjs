#!/usr/bin/env node
/* ===================================================================
   i18n-report.mjs – Abdeckung der Übersetzungen je Sprache und Modul (PLAN-STUFE2 F8) -> test-results/i18n-report.md
   Grundlage
     src/i18n/de.catalog.json   Schlüssel mit Modul (siehe i18n-extract.mjs; vorher "node build/i18n-extract.mjs", sonst gilt der Stand der Datei)
     src/i18n/<code>.json und parts/*.<code>.json   zusammengeführt über i18n-merge.mjs
   Gemessen wird getrennt
     sichere Schlüssel   Texte der Vorlagen und t()-Aufrufe (kind text, attr, t): fehlt ein Eintrag, bleibt Oberflächentext deutsch
     Kandidaten          Zeichenketten aus den Dateien der Hülle (kind literal), darunter auch Code-Fragmente: nur als Hinweis, nicht als Fehler
     Namensräume         Schlüssel wie "report.title" (aus de.json und parts/*.de.json) je Sprache
   Ausgabe  Markdown mit Tabelle Modul x Sprache (Prozent), Liste fehlender Schlüssel der Sprache en je Modul, Liste fehlender Namensraum-Schlüssel;
            Aufruf: node build/i18n-report.mjs [--out datei] [--lang en] [--max 25] [--strict]. Exit 0 (Warnung), mit --strict Exit 1, wenn en im Zielbereich lückenhaft ist.
   Zielbereich (Abdeckungsziel dieser Runde: 100 % de und en): Hülle (shell, core), Einstellungen (st), Heute (ov), Profil & Mehr (pr), Import-Erststart (im)
   Bewusst offen (Technik- und Erklärtexte, siehe PLAN-STUFE2 F8): tl, er, pz sowie Importer-Prompts und Notfall-Wortlisten
   =================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { mergeI18n, CODES } from './i18n-merge.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
export const TARGET_MODULES = ['shell', 'core', 'st', 'ov', 'pr', 'im'];
const OPEN_MODULES = ['tl', 'er', 'pz'];

export function buildReport(root = ROOT, opt = {}) {
  const max = opt.max || 25, focus = opt.lang || 'en';
  const catFile = path.join(root, 'src/i18n/de.catalog.json');
  const cat = fs.existsSync(catFile) ? JSON.parse(fs.readFileSync(catFile, 'utf8')) : {};
  const M = mergeI18n(root);
  const mods = {};          // modul -> {safe:[keys], cand:[keys]}
  for (const [key, v] of Object.entries(cat)) {
    for (const m of String(v.module).split(',')) {
      const e = mods[m] || (mods[m] = { safe: [], cand: [] });
      (v.kind === 'literal' ? e.cand : e.safe).push(key);
    }
  }
  const langs = CODES.filter((c) => c !== 'de');
  const has = (code, key) => Object.prototype.hasOwnProperty.call(M.maps[code], key);
  const pct = (n, d) => (d ? Math.round((n / d) * 100) + ' %' : '–');
  const lines = [];
  lines.push('# Übersetzungsbericht', '', `Erzeugt von build/i18n-report.mjs. Katalog: ${Object.keys(cat).length} Schlüssel. Deutsch ist die Quelle (100 %).`, '');
  lines.push('## Abdeckung der sicheren Schlüssel je Modul', '', '| Modul | Schlüssel | ' + langs.join(' | ') + ' |', '|---|---|' + langs.map(() => '---').join('|') + '|');
  const missingFocus = {};
  for (const m of Object.keys(mods).sort()) {
    const e = mods[m]; if (!e.safe.length) continue;
    const cells = langs.map((c) => pct(e.safe.filter((k) => has(c, k)).length, e.safe.length));
    lines.push(`| ${m}${TARGET_MODULES.includes(m) ? ' (Ziel)' : OPEN_MODULES.includes(m) ? ' (offen)' : ''} | ${e.safe.length} | ${cells.join(' | ')} |`);
    missingFocus[m] = e.safe.filter((k) => !has(focus, k));
  }
  lines.push('', '## Kandidaten aus Dateien der Hülle (Zeichenketten in Skripten, teils Code-Fragmente)', '', '| Modul | Kandidaten | ' + langs.join(' | ') + ' |', '|---|---|' + langs.map(() => '---').join('|') + '|');
  for (const m of Object.keys(mods).sort()) {
    const e = mods[m]; if (!e.cand.length) continue;
    lines.push(`| ${m} | ${e.cand.length} | ${langs.map((c) => pct(e.cand.filter((k) => has(c, k)).length, e.cand.length)).join(' | ')} |`);
  }
  // Namensräume
  const ns = {};
  for (const k of Object.keys(M.maps.de)) { const n = k.split('.')[0]; (ns[n] = ns[n] || []).push(k); }
  lines.push('', '## Namensraum-Schlüssel (neue Bereiche)', '', '| Namensraum | Schlüssel | ' + langs.join(' | ') + ' |', '|---|---|' + langs.map(() => '---').join('|') + '|');
  const nsMissing = {};
  for (const n of Object.keys(ns).sort()) {
    lines.push(`| ${n} | ${ns[n].length} | ${langs.map((c) => pct(ns[n].filter((k) => has(c, k)).length, ns[n].length)).join(' | ')} |`);
    nsMissing[n] = ns[n].filter((k) => !has(focus, k));
  }
  // Zielbereich
  let gaps = 0;
  lines.push('', `## Lücken in ${focus} (Zielbereich: ${TARGET_MODULES.join(', ')} und alle Namensräume)`, '');
  for (const m of TARGET_MODULES) {
    const miss = (missingFocus[m] || []);
    gaps += miss.length;
    lines.push(`- **${m}**: ${miss.length} fehlend` + (miss.length ? ':' : ''));
    for (const k of miss.slice(0, max)) lines.push(`  - \`${k.replace(/`/g, "'").slice(0, 110)}\``);
    if (miss.length > max) lines.push(`  - … ${miss.length - max} weitere`);
  }
  for (const n of Object.keys(nsMissing).sort()) {
    const miss = nsMissing[n]; gaps += miss.length;
    if (miss.length) { lines.push(`- **${n}.\\***: ${miss.length} fehlend:`); for (const k of miss.slice(0, max)) lines.push(`  - \`${k}\``); }
  }
  lines.push('', '## Offene Bereiche (nicht Teil dieser Runde)', '');
  for (const m of OPEN_MODULES) if (mods[m]) lines.push(`- **${m}**: ${mods[m].safe.length} sichere Schlüssel, ${missingFocus[m] ? missingFocus[m].length : 0} ohne ${focus}-Übersetzung (zuständig: Übersetzungswelle CI-1)`);
  // Status je Sprache
  lines.push('', '## Review-Status', '');
  for (const c of CODES) { const s = M.status[c] || {}; lines.push(`- ${c}: ${s.status || '?'}${s.von ? ' (' + s.von + (s.t ? ', ' + s.t : '') + ')' : ''}, ${Object.keys(M.maps[c]).length} Einträge`); }
  if (M.warnings.length) { lines.push('', '## Warnungen der Zusammenführung', ''); for (const w of M.warnings) lines.push('- ' + w); }
  lines.push('');
  return { markdown: lines.join('\n'), gaps, warnings: M.warnings };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const a = process.argv.slice(2), val = (n, d) => { const i = a.indexOf(n); return i >= 0 && a[i + 1] ? a[i + 1] : d; };
  const out = path.resolve(ROOT, val('--out', 'test-results/i18n-report.md'));
  const r = buildReport(ROOT, { lang: val('--lang', 'en'), max: Number(val('--max', 25)) });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, r.markdown);
  console.log(`i18n-report: ${path.relative(ROOT, out)} – ${r.gaps} Lücken im Zielbereich (${val('--lang', 'en')})`);
  if (r.gaps) console.warn('WARNUNG: Übersetzungslücken im Zielbereich, siehe Bericht');
  if (a.includes('--strict') && r.gaps) process.exit(1);
}
