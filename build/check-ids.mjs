#!/usr/bin/env node
/* ===================================================================
   check-ids.mjs – prüft, dass jede statisch referenzierte Element-ID aus script.js im Template (oder in einem HTML-String
   derselben script.js) existiert (PLAN.md 8.1 B4). Module laufen im Shadow-Root; dort gibt es nur die IDs des eigenen Templates.
   Erfasst:  $("x") / $('x')   (je nach $-Definition des Moduls: getElementById -> ID, querySelector -> "#x"-Teile des Selektors)
             getElementById("x"), querySelector("#x …"), querySelectorAll("#x …")  (nur vollständige String-Literale)
   Nicht erfasst: dynamisch zusammengesetzte IDs ("row-"+i), Template-Strings mit ${…}.
   Gültige IDs:  id="…" im template.html sowie in HTML-Strings, .id = "…", setAttribute("id","…"), {id:"…"} in script.js.
   Ausnahmen mit Begründung: build/check-ids.allow.json  { "<modul>": { "<id>": "Grund" } }
   Zusätzlich (Hinweis, kein Fehler): IDs aus src/core/*.js gegen src/shell/index.html.
   Aufruf: node build/check-ids.mjs [--module ov] [--verbose]       Exit 1 bei Fehlern
   =================================================================== */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const onlyMod = args.includes('--module') ? args[args.indexOf('--module') + 1] : null;
const verbose = args.includes('--verbose');
const rd = (p) => fs.readFileSync(p, 'utf8');
const allow = fs.existsSync(path.join(ROOT, 'build/check-ids.allow.json')) ? JSON.parse(rd(path.join(ROOT, 'build/check-ids.allow.json'))) : {};

const lineOf = (s, i) => s.slice(0, i).split('\n').length;
const LIT = String.raw`(["'])((?:(?!\1)[^\\\n]|\\.)*)\1`;                    // vollständiges String-Literal ('…' oder "…")
const idsInHtml = (s) => new Set([...s.matchAll(/\bid\s*=\s*\\?(["'])([^"'\\<>{}]+?)\\?\1/g)].map((m) => m[2]));
function idsDefinedInJs(s) {
  const set = new Set();
  for (const m of s.matchAll(/\bid\s*=\s*\\?["']([\w:.\-]+)/g)) set.add(m[1]);                    // id="x" in HTML-Strings (auch Präfix vor Verkettung)
  for (const m of s.matchAll(/\.id\s*=\s*["']([^"']+)["']/g)) set.add(m[1]);
  for (const m of s.matchAll(/setAttribute\(\s*["']id["']\s*,\s*["']([^"']+)["']/g)) set.add(m[1]);
  for (const m of s.matchAll(/\bid\s*:\s*["']([\w\-:.]+)["']/g)) set.add(m[1]);
  return set;
}
function selectorIds(sel) {
  // #id-Teile eines Selektors; Attributwerte [href="#x"] ausnehmen; Präfixe vor Verkettung (endet auf - oder _) auslassen
  const clean = sel.replace(/\[[^\]]*\]/g, '');
  return [...clean.matchAll(/#([A-Za-z_][\w\-]*)/g)].map((m) => m[1]).filter((x) => !/[-_]$/.test(x));
}
function dollarKinds(js) {
  const kinds = new Set();
  for (const m of js.matchAll(/(?:var|const|let|function)\s+\$\s*(?:=|\()([^\n]{0,160})/g)) {
    if (/getElementById/.test(m[1])) kinds.add('id'); else if (/querySelector/.test(m[1])) kinds.add('sel');
  }
  return kinds;
}
/** Liefert [{id, line, via}] für statische Referenzen in js. */
function refs(js, kinds) {
  const out = [];
  for (const m of js.matchAll(new RegExp(String.raw`(?<![\w$.])\$\(\s*${LIT}\s*[,)]`, 'g'))) {
    const lit = m[2], line = lineOf(js, m.index);
    const asSel = kinds.has('sel') && (!kinds.has('id') || /[#.\s\[>:]/.test(lit));
    if (asSel) selectorIds(lit).forEach((id) => out.push({ id, line, via: '$("' + lit + '")' }));
    else if (kinds.has('id') || kinds.size === 0) { if (lit && !/[#.\s\[>:]/.test(lit)) out.push({ id: lit, line, via: '$("' + lit + '")' }); }
  }
  for (const m of js.matchAll(new RegExp(String.raw`getElementById\(\s*${LIT}\s*\)`, 'g'))) out.push({ id: m[2], line: lineOf(js, m.index), via: 'getElementById' });
  for (const m of js.matchAll(new RegExp(String.raw`querySelector(?:All)?\(\s*${LIT}\s*[,)]`, 'g'))) selectorIds(m[2]).forEach((id) => out.push({ id, line: lineOf(js, m.index), via: 'querySelector("' + m[2] + '")' }));
  return out;
}

let errors = 0, notes = 0, checked = 0;
const modDir = path.join(ROOT, 'src/modules');
const mods = fs.existsSync(modDir) ? fs.readdirSync(modDir).filter((k) => fs.existsSync(path.join(modDir, k, 'script.js'))).sort() : [];
for (const k of mods) {
  if (onlyMod && k !== onlyMod) continue;
  const js = rd(path.join(modDir, k, 'script.js'));
  const tplFile = path.join(modDir, k, 'template.html');
  const tpl = fs.existsSync(tplFile) ? rd(tplFile) : '';
  const defined = new Set([...idsInHtml(tpl), ...idsDefinedInJs(js)]);
  const kinds = dollarKinds(js);
  const al = allow[k] || {};
  const missing = new Map();
  for (const r of refs(js, kinds)) {
    checked++;
    if (defined.has(r.id) || al[r.id]) continue;
    if (!missing.has(r.id)) missing.set(r.id, r);
  }
  if (missing.size) {
    errors += missing.size;
    console.log(`\n[${k}] ${missing.size} ID(s) in script.js ohne Gegenstück im Template:`);
    for (const r of missing.values()) console.log(`  - ${r.id}   (script.js:${r.line}, ${r.via})`);
  } else if (verbose) console.log(`[${k}] ok (Definition von $: ${[...kinds].join('/') || 'keine'})`);
}

/* Hinweis: core -> shell */
{
  const shellFile = path.join(ROOT, 'src/shell/index.html');
  if (fs.existsSync(shellFile) && !onlyMod) {
    const shellIds = idsInHtml(rd(shellFile));
    const coreDir = path.join(ROOT, 'src/core');
    for (const f of fs.readdirSync(coreDir).filter((x) => x.endsWith('.js')).sort()) {
      const js = rd(path.join(coreDir, f));
      const defined = new Set([...shellIds, ...idsDefinedInJs(js)]);
      const seen = new Set();
      for (const m of js.matchAll(new RegExp(String.raw`(?:\bD|document)\.getElementById\(\s*${LIT}\s*\)`, 'g'))) {
        if (defined.has(m[2]) || seen.has(m[2])) continue;
        seen.add(m[2]); notes++;
        console.log(`Hinweis: ${f}:${lineOf(js, m.index)} getElementById("${m[2]}") – nicht in src/shell/index.html (evtl. dynamisch erzeugt)`);
      }
    }
  }
}

if (errors) { console.error(`\ncheck-ids: ${errors} fehlende ID(s) (geprüfte statische Referenzen: ${checked}).`); process.exit(1); }
console.log(`check-ids: ok – ${checked} statische Referenzen in ${onlyMod ? 1 : mods.length} Modul(en) geprüft${notes ? `, ${notes} Hinweis(e) zur Shell` : ''}.`);
