#!/usr/bin/env node
/* ===================================================================
   i18n-extract.mjs – sammelt die übersetzbaren Texte (PLAN-STUFE2 F8) -> src/i18n/de.catalog.json
   Quellen
     Vorlagen   src/modules/<m>/template.html und src/shell/index.html: Textknoten und Attribute (placeholder aria-label title alt data-title data-sheet-title);
                Schlüssel = deutscher Text, Leerraum zu einem Leerzeichen zusammengezogen (so sucht BL.i18n.apply)
     Aufrufe    t("…") / BL.t("…") / T("…") / tt("…") / tn("…") in den JS-Dateien unter src: Schlüssel = Literal
     Literale   nur in den Dateien aus LITERAL_FILES (st, ov, pr, 60-nav, 62-ui, 80-premium, 30-ai): jede Zeichenkette, die nach Oberflächentext aussieht
                (Buchstaben plus Leerzeichen oder Satzzeichen, kein Selektor/Bezeichner/Adresse); HTML-Zeichenketten werden in Textknoten und Attribute zerlegt.
                Diese Treffer sind Kandidaten (kind "literal"): sie laufen zur Laufzeit über BL.i18n.watch/apply oder t(), der Bericht zeigt sie getrennt.
   Ergebnis  {"<Schlüssel>": {"module":"st","count":3,"kind":"text|attr|t|literal"}} ; Aufruf: node build/i18n-extract.mjs [--stdout] ; Modul: import { extract } …
   =================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const LITERAL_FILES = ['src/modules/st/script.js', 'src/modules/ov/script.js', 'src/modules/pr/script.js', 'src/core/60-nav.js', 'src/core/62-ui.js', 'src/core/80-premium.js', 'src/core/30-ai.js'];
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt', 'data-sheet-title', 'data-title'];
const LETTER = /[A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f]/;   /* ohne × (U+00D7) und ÷ (U+00F7): ein Schließen-Zeichen ist kein Übersetzungstext */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', shy: '\u00ad', middot: '\u00b7', hellip: '\u2026', ndash: '\u2013', mdash: '\u2014', laquo: '\u00ab', raquo: '\u00bb', bdquo: '\u201e', ldquo: '\u201c', rdquo: '\u201d' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const c = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(c) ? String.fromCodePoint(c) : m; }
  return ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : m;
});
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const walk = (dir, out = []) => { if (!fs.existsSync(dir)) return out; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, out); else out.push(p); } return out; };

/** Textknoten und Attribute eines HTML-Textes: [{key, kind}] */
export function htmlStrings(html) {
  const out = [];
  html = html.replace(/<!--[\s\S]*?-->/g, ' ');
  const skip = []; let i = 0;
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  let m, last = 0;
  const text = (t) => { if (skip.length) return; const k = norm(decode(t)); if (k && LETTER.test(k)) out.push({ key: k, kind: 'text' }); };
  while ((m = re.exec(html))) {
    text(html.slice(last, m.index)); last = re.lastIndex;
    const close = m[1] === '/', tag = m[2].toLowerCase(), attrs = m[3];
    const raw = /^(script|style|svg|code|pre|textarea)$/.test(tag);
    if (close) { if (raw && skip[skip.length - 1] === tag) skip.pop(); continue; }
    if (!skip.length) for (const a of ATTRS) { const am = new RegExp('(?:^|\\s)' + a + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')', 'i').exec(attrs); if (am) { const k = norm(decode(am[2] != null ? am[2] : am[3])); if (k && LETTER.test(k)) out.push({ key: k, kind: 'attr' }); } }
    if (raw && !/\/\s*$/.test(attrs)) {
      skip.push(tag);
      if (tag === 'script' || tag === 'style') { const end = html.toLowerCase().indexOf('</' + tag, re.lastIndex); if (end > 0) { re.lastIndex = end; last = end; } }
    }
  }
  text(html.slice(last));
  return out;
}

/** Zeichenkettenliterale (' und ") eines JS-Textes mit grober Berücksichtigung von Kommentaren und Regex-Literalen: [{value, line, quote}] */
export function jsLiterals(src) {
  const out = []; let i = 0, line = 1, prev = '';
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); const chunk = src.slice(i, e < 0 ? n : e + 2); line += (chunk.match(/\n/g) || []).length; i = e < 0 ? n : e + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, v = '';
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') { const d = src[j + 1]; v += d === 'n' ? '\n' : d === 't' ? '\t' : d === 'u' && /^[0-9a-fA-F]{4}$/.test(src.slice(j + 2, j + 6)) ? String.fromCharCode(parseInt(src.slice(j + 2, j + 6), 16)) : d; j += d === 'u' ? 6 : 2; continue; }
        if (src[j] === '\n') break;
        v += src[j++];
      }
      out.push({ value: v, line, quote: c }); i = j + 1; prev = c; continue;
    }
    if (c === '`') {   // Vorlagenzeichenkette: statische Teile als ein Literal, Ausdrücke überspringen
      let j = i + 1, v = '', depth = 0;
      while (j < n) {
        if (src[j] === '\\') { v += src[j + 1]; j += 2; continue; }
        if (depth === 0 && src[j] === '`') break;
        if (src[j] === '$' && src[j + 1] === '{') { depth++; j += 2; continue; }
        if (depth > 0) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; continue; }
        if (src[j] === '\n') line++;
        v += src[j++];
      }
      out.push({ value: v, line, quote: '`' }); i = j + 1; prev = '`'; continue;
    }
    if (c === '/' && /[(,=:\[!&|?{};+\-*%<>~^]|^$/.test(prev) ) {   // Regex-Literal
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n') { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; j++; }
      i = j + 1; prev = ')'; continue;
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}

const CALL_RE = /(?:(?<![\w.$])(?:t|T|tt|tn)|\bBL\.t)\(\s*(["'])((?:\\.|(?!\1)[^\\\n])*)\1/g;
const unesc = (s) => s.replace(/\\(.)/g, (m, d) => (d === 'n' ? '\n' : d === 't' ? '\t' : d));
const CODEY = /^(?:[.#\/:\[]|https?:|[a-z-]+:[a-z-]|[\w.$-]+\([^)]*\)$|[a-z]+(?:[A-Z][a-z0-9]*)+$|[\w-]+\.[a-z]{2,5}$|[A-Z_]{3,}$|\d)/;
/** Sieht die Zeichenkette nach sichtbarem Text aus? */
function looksLikeText(s) {
  const t = norm(s);
  if (t.length < 3 || !LETTER.test(t)) return false;
  if (/^[\w.$-]+$/.test(t) && !/^[A-Z\u00c0-\u00dc]/.test(t)) return false;        // Bezeichner, Klassen, Schlüsselwörter
  if (CODEY.test(t) && !/\s/.test(t)) return false;
  if (/^[a-z][\w-]*(\s[a-z][\w-]*)*$/.test(t) && !/[.!?:…]$/.test(t) && !/[äöüß]/.test(t) && t.split(' ').length < 3) return false;   // Klassenlisten wie "btn ghost sm"
  if (/^(?:[a-z-]+\s*:\s*[^;]+;?\s*)+$/.test(t)) return false;                    // CSS-Deklarationen
  if (/^[\w-]+\.(?:html|json|js|css|png|svg)$/.test(t) || /\.(?:json|html|js|css|png|svg)$/i.test(t)) return false;
  return /\s/.test(t) || /[.!?:…]$/.test(t) || /^[A-Z\u00c0-\u00dc]/.test(t);
}

export function extract(root = ROOT) {
  const cat = {};
  const add = (key, module, kind, file) => {
    if (!key) return;
    const e = cat[key] || (cat[key] = { module, count: 0, kind });
    e.count++;
    if (file) { const fl = e.files || (e.files = []); if (!fl.includes(file)) fl.push(file); }
    if (e.kind === 'literal' && kind !== 'literal') e.kind = kind;
    if (e.module !== module && !String(e.module).split(',').includes(module)) e.module = e.module + ',' + module;
  };
  const rel = (p) => path.relative(root, p).split(path.sep).join('/');
  for (const f of walk(path.join(root, 'src'))) {
    const r = rel(f);
    const m = /^src\/modules\/([a-z]+)\//.exec(r);
    const module = m ? m[1] : /^src\/shell\//.test(r) ? 'shell' : /^src\/core\/(\d+)-/.test(r) ? 'core' : null;
    if (!module) continue;
    if (/\.html$/.test(r) && (m || r === 'src/shell/index.html')) {
      for (const s of htmlStrings(fs.readFileSync(f, 'utf8'))) add(s.key, module, s.kind, r);
    } else if (/\.js$/.test(r) && !/^src\/(data|artifact|native)\//.test(r)) {
      const src = fs.readFileSync(f, 'utf8');
      let cm; CALL_RE.lastIndex = 0;
      while ((cm = CALL_RE.exec(src))) { const k = unesc(cm[2]); if (/^[a-z][\w-]*(\.[\w-]+)*\.$/.test(k)) continue; /* Präfix wie t("inj.lage." + x): der Schlüssel entsteht erst zur Laufzeit */ add(k, module, 't', r); }
      if (LITERAL_FILES.includes(r)) {
        for (const lit of jsLiterals(src)) {
          if (/[<>]/.test(lit.value) && /<[a-zA-Z]/.test(lit.value)) { for (const s of htmlStrings(lit.value)) add(s.key, module, 'literal', r); }
          else if (looksLikeText(lit.value)) add(norm(lit.value), module, 'literal', r);
        }
      }
    }
  }
  const sorted = {};
  for (const k of Object.keys(cat).sort((a, b) => cat[a].module.localeCompare(cat[b].module) || a.localeCompare(b, 'de'))) sorted[k] = cat[k];
  return sorted;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const cat = extract();
  const per = {};
  for (const [k, v] of Object.entries(cat)) { const mk = v.module; per[mk] = per[mk] || { total: 0, literal: 0 }; per[mk].total++; if (v.kind === 'literal') per[mk].literal++; }
  if (process.argv.includes('--stdout')) console.log(JSON.stringify(cat, null, 1));
  else fs.writeFileSync(path.join(ROOT, 'src/i18n/de.catalog.json'), JSON.stringify(cat, null, 1) + '\n');
  console.log('i18n-extract: ' + Object.keys(cat).length + ' Schlüssel – ' + Object.entries(per).map(([m, c]) => `${m} ${c.total}${c.literal ? ` (${c.literal} Kandidaten)` : ''}`).join(' · '));
}
