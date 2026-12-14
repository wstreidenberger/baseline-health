#!/usr/bin/env node
/* Prüft die Play-Store-Einträge store/listing-<lang>.md in allen zehn Sprachen (Aufruf: node store/check-listings.mjs [--verbose]).
   Limits laut Play Console: Titel 30, Kurzbeschreibung 80, vollständige Beschreibung 4000 Zeichen (Zählung nach Unicode-Zeichen).
   Zusätzlich: Statuszeile "maschinell übersetzt" in den acht übersetzten Sprachen, Hinweis auf Aniva als Empfehlungslink, keine Emojis,
   kein Platzhaltertext. Exit 1 bei einem Verstoß. Die Überschriften der Abschnitte entsprechen test/e2e/exvis.spec.mjs
   (Titel|Title, Kurzbeschreibung|Short, Vollständige|Full). */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const LANGS = ['de', 'en', 'es', 'fr', 'it', 'pt-BR', 'nl', 'pl', 'ru', 'tr'];
const LIMIT = { title: 30, short: 80, long: 4000 };
const verbose = process.argv.includes('--verbose');
const EMOJI = /[\u2194-\u2199\u21a9\u21aa\u231a-\u23ff\u24c2\u2600-\u27bf\u2934\u2935\u2b00-\u2bff\u{1F000}-\u{1FFFF}\ufe0f\u200d]/u;   /* wie test/unit/no-emoji.spec.mjs */
const BAD = /\b(TO[D]O|FIXM[E]|XX[X])\b/;   /* Zeichenklassen, damit diese Datei selbst nicht als Platzhaltertext zählt */

const section = (md, re) => {
  const parts = md.split(/\n(?=## )/);
  const hit = parts.find((p) => re.test(p.split('\n')[0]));
  return hit ? hit.split('\n').slice(1).join('\n').trim() : null;
};
const len = (s) => [...s].length;

let failed = 0;
const rows = [];
for (const lang of LANGS) {
  const file = path.join(ROOT, `store/listing-${lang}.md`);
  const errs = [];
  if (!fs.existsSync(file)) { errs.push('Datei fehlt'); rows.push({ lang, errs }); failed++; continue; }
  const md = fs.readFileSync(file, 'utf8');
  const title = section(md, /^## (Titel|Title)/);
  const short = section(md, /^## (Kurzbeschreibung|Short)/);
  const long = section(md, /^## (Vollständige|Full)/);
  if (!title) errs.push('Abschnitt Titel fehlt');
  if (!short) errs.push('Abschnitt Kurzbeschreibung fehlt');
  if (!long) errs.push('Abschnitt Vollständige Beschreibung fehlt');
  const n = { title: title ? len(title) : 0, short: short ? len(short) : 0, long: long ? len(long) : 0 };
  if (n.title > LIMIT.title) errs.push(`Titel ${n.title} > ${LIMIT.title}`);
  if (n.short > LIMIT.short) errs.push(`Kurzbeschreibung ${n.short} > ${LIMIT.short}`);
  if (n.long > LIMIT.long) errs.push(`Langbeschreibung ${n.long} > ${LIMIT.long}`);
  if (long && n.long < 1200) errs.push(`Langbeschreibung nur ${n.long} Zeichen (mindestens 1200)`);
  if (title && /\n/.test(title)) errs.push('Titel enthält einen Zeilenumbruch');
  if (short && /\n/.test(short)) errs.push('Kurzbeschreibung enthält einen Zeilenumbruch');
  const machine = !['de', 'en'].includes(lang);
  if (machine && !/^Status: maschinell übersetzt/m.test(md)) errs.push('Statuszeile "Status: maschinell übersetzt" fehlt');
  if (long && !/aniva/i.test(long)) errs.push('kein Hinweis auf Aniva (Empfehlungslink)');
  if (long && !/baseline/i.test(long)) errs.push('Name Baseline fehlt');
  if (EMOJI.test(md)) errs.push('Emoji-anfälliges Zeichen gefunden');
  if (BAD.test(md)) errs.push('Platzhaltertext gefunden');
  if (['de', 'en'].includes(lang) && !/1080\s*[x×]\s*1920/.test(md)) errs.push('Screenshot-Vorgabe 1080 x 1920 fehlt');
  rows.push({ lang, n, errs });
  if (errs.length) failed++;
}

for (const r of rows) {
  const stat = r.errs.length ? 'FEHLER' : 'ok';
  const n = r.n ? `Titel ${String(r.n.title).padStart(2)}/${LIMIT.title}  Kurz ${String(r.n.short).padStart(2)}/${LIMIT.short}  Lang ${String(r.n.long).padStart(4)}/${LIMIT.long}` : '';
  console.log(`${r.lang.padEnd(6)} ${stat.padEnd(6)} ${n}`);
  for (const e of r.errs) console.log(`         - ${e}`);
}
if (verbose) console.log(`\n${rows.length} Dateien geprüft, ${failed} mit Verstößen`);
if (failed) { console.error(`\ncheck-listings: ${failed} Datei(en) mit Verstößen`); process.exit(1); }
console.log('\ncheck-listings: alle zehn Einträge innerhalb der Limits');
