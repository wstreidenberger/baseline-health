#!/usr/bin/env node
/* ===================================================================
   split.mjs – einmalige, mechanische Zerlegung des Baseline-Artifacts (eine HTML-Datei) in src/
   Aufruf:  node build/split.mjs [--in <index.html>] [--force]
   Schneidet nach Markern (Template-Tags, window.__panes.XX=function…, Abschnittskommentare der Kernschicht),
   nicht nach Zeilennummern. Die Zeilennummern aus PLAN.md 2.2 werden nur als Plausibilitätsprüfung ausgegeben.
   Schreibt außerdem build/legacy.json (Skelett für `build.mjs --legacy`) und prüft sich selbst:
   Skelett + geschriebene Dateien müssen die Originaldatei Byte für Byte ergeben.
   ACHTUNG: Nach dem Split ist src/ die Quelle der Wahrheit. Erneutes Ausführen überschreibt src/ -> nur mit --force.
   =================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { assembleLegacy } from './lib/legacy.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const argVal = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const INPUT = argVal('--in') || '/home/claude/src-material/baseline/index.html';
const FORCE = args.includes('--force');

if (!FORCE && fs.existsSync(path.join(ROOT, 'src/core/10-store.js'))) {
  console.error('src/ existiert bereits und ist ab jetzt die Quelle der Wahrheit. Zum Überschreiben: --force');
  process.exit(1);
}

const text = fs.readFileSync(INPUT, 'utf8');
if (text.includes('\r')) throw new Error('Unerwartet: CR-Zeichen in der Eingabe');
const lineOf = (off) => text.slice(0, off).split('\n').length;       // 1-basiert
const MODULES = ['ov', 'pz', 'hc', 'rm', 'zl', 'tl', 'er', 'sp', 'bw', 'st', 'fo', 'co'];          // Reihenfolge der <template>-Blöcke im Original
const SCRIPT_MODULES = ['ov', 'pz', 'hc', 'rm', 'zl', 'tl', 'er', 'sp', 'bw', 'st', 'co', 'fo'];   // Reihenfolge der Modul-<script>-Blöcke (co vor fo)

/* ---- Ausgabe-Sammler ---- */
const files = new Map();     // relPath -> Inhalt
const skeleton = [];         // Legacy-Skelett
const report = [];           // [Ziel, von, bis, Hinweis]
const T = (t) => { if (t) skeleton.push({ t }); };
const F = (f, extra = {}) => skeleton.push({ f, ...extra });
function put(rel, content, from, to, note = '') {
  if (files.has(rel)) throw new Error('doppelt: ' + rel);
  files.set(rel, content);
  if (from) report.push([rel, from, to, note]);
}
function must(cond, msg) { if (!cond) throw new Error('Split-Annahme verletzt: ' + msg); }
function idx(needle, from = 0) { const i = text.indexOf(needle, from); must(i >= 0, 'Marker nicht gefunden: ' + needle); return i; }

let pos = 0;   // alles vor pos ist bereits im Skelett

/* ---- 1. Kopf (Zeilen 1–7) und Shell-CSS ---- */
const styleOpen = idx('\n<style>\n/* Layout: sticky Tab-Leiste') + 1;
T(text.slice(0, styleOpen) + '<style>\n');
pos = styleOpen + '<style>\n'.length;
const styleClose = idx('</style>', pos);
must(text.slice(styleClose - 1, styleClose) === '\n', 'shell.css endet nicht mit Zeilenumbruch');
put('src/shell/shell.css', text.slice(pos, styleClose), lineOf(pos), lineOf(styleClose) - 1, 'Inhalt des <style>; WP-B ersetzt');
F('src/shell/shell.css');
pos = styleClose;

/* ---- 2. Shell-Markup (Zeilen 65–89) ---- */
const firstTpl = idx('<template id="tpl-' + MODULES[0] + '">');
const shellStart = text.indexOf('<div class="bar gut">', pos);
must(shellStart > pos && shellStart < firstTpl, 'Shell-Markup nicht gefunden');
T(text.slice(pos, shellStart));
const shellRegion = text.slice(shellStart, firstTpl);
const shellHtml = shellRegion.replace(/\s+$/, '') + '\n';
put('src/shell/index.html', shellHtml, lineOf(shellStart), lineOf(shellStart + shellHtml.length - 1), 'Hülle; WP-B ersetzt');
F('src/shell/index.html');
T(shellRegion.slice(shellHtml.length));
pos = firstTpl;

/* ---- 3. Templates (<template id="tpl-XX"><style>…</style>…</template>) ---- */
const tplOrder = [];
const removed = [];
for (;;) {
  const m = /<template id="tpl-([a-z]+)"><style>\n/y;
  m.lastIndex = pos;
  const r = m.exec(text);
  if (!r) break;
  const key = r[1];
  tplOrder.push(key);
  const sStart = pos + r[0].length;
  const sEnd = idx('</style>', sStart);
  const tEnd = idx('</template>', sEnd);
  must(text.slice(sEnd - 1, sEnd) === '\n', 'style.css von ' + key + ' endet nicht mit Zeilenumbruch');
  let after = text.slice(sEnd + '</style>'.length, tEnd);
  let afterStyle = '';
  const metaRe = /^<meta name="claude:viewport-fit-sides" content="cover">\n/;
  const mm = metaRe.exec(after);
  if (mm) { afterStyle = mm[0]; after = after.slice(afterStyle.length); removed.push(`modules/${key}/template.html: Zeile ${lineOf(sEnd)}: ${mm[0].trim()}`); }
  T(`<template id="tpl-${key}"><style>\n`);
  put(`src/modules/${key}/style.css`, text.slice(sStart, sEnd), lineOf(sStart), lineOf(sEnd) - 1);
  F(`src/modules/${key}/style.css`);
  T('</style>' + afterStyle);
  put(`src/modules/${key}/template.html`, after + '\n', lineOf(sEnd), lineOf(tEnd), 'style.css = <style>-Inhalt; Rest = template.html (ein Zeilenumbruch angehängt, der Build entfernt ihn wieder)');
  F(`src/modules/${key}/template.html`, { chomp: true });
  T('</template>');
  pos = tEnd + '</template>'.length;
  // Text bis zum nächsten Template bzw. <script> (Leerzeilen) ins Skelett
  const nextTpl = text.indexOf('<template id="tpl-', pos);
  const nextScript = text.indexOf('<script>', pos);
  const stop = (nextTpl >= 0 && nextTpl < nextScript) ? nextTpl : nextScript;
  T(text.slice(pos, stop));
  pos = stop;
}
must(tplOrder.join(',') === MODULES.join(','), 'Template-Reihenfolge weicht ab: ' + tplOrder.join(','));

/* ---- 4. Kernschicht (erstes <script>) ---- */
must(text.startsWith('<script>\n', pos), 'Kern-<script> erwartet');
const coreOpen = pos + '<script>\n'.length;
const coreClose = idx('\n</script>', coreOpen) + 1;     // Beginn von "</script>"
const core = text.slice(coreOpen, coreClose);
const ccLines = core.split('\n'); ccLines.pop();         // letzte Zeile endet mit \n -> leeres Rest-Element
const iFn = ccLines.indexOf('(function(){');
must(iFn > 0 && ccLines[iFn + 1] === '"use strict";', 'IIFE-Kopf nicht gefunden');
const iEnd = ccLines.lastIndexOf('})();');
must(iEnd === ccLines.length - 1, 'IIFE-Ende nicht am Blockende');
const secMarks = [
  ['10-store', /^   1\. STORE$/],
  ['20-config', /^   2\. KONFIGURATION$/],
  ['30-ai', /^   3\. KI-ADAPTER$/],
  ['40-tools', /^   4\. COACH-WERKZEUGE/],
  ['50-goals', /^   6\. ZIELE/],
  ['60-nav', /^   5\. HÜLLE/]
];
const cuts = secMarks.map(([name, re]) => {
  const i = ccLines.findIndex((l) => re.test(l));
  must(i > 1 && ccLines[i - 1].startsWith('/* ====') && ccLines.slice(i + 1, i + 4).some((l) => l.includes('=== */')), 'Abschnittskommentar ' + name);
  return [name, i - 1];
});
must(cuts.every((c, i) => i === 0 || c[1] > cuts[i - 1][1]), 'Abschnitte nicht aufsteigend');
const join = (a, b) => ccLines.slice(a, b).join('\n') + '\n';
const coreFirstLine = lineOf(coreOpen);
const bannerLines = iFn;                 // Zeilen vor "(function(){": Kopfkommentar
const headBody = join(iFn + 2, cuts[0][1]);
put('src/core/00-head.js', join(0, iFn) + headBody, coreFirstLine + iFn + 2, coreFirstLine + cuts[0][1] - 1,
  'Kopfkommentar (erste ' + bannerLines + ' Zeilen) + LS, BL, clone, isObj, Ereignisbus; ohne "(function(){"use strict";"');
T('<script>\n');
F('src/core/00-head.js', { from: 1, to: bannerLines });
T('(function(){\n"use strict";\n');
F('src/core/00-head.js', { from: bannerLines + 1 });
for (let k = 0; k < cuts.length; k++) {
  const a = cuts[k][1], b = k + 1 < cuts.length ? cuts[k + 1][1] : iEnd;
  const rel = `src/core/${cuts[k][0]}.js`;
  put(rel, join(a, b), coreFirstLine + a, coreFirstLine + b - 1, k === cuts.length - 1 ? 'ohne abschließendes "})();"' : '');
  F(rel);
}
T('})();\n</script>');
pos = coreClose + '</script>'.length;

/* ---- 5. Daten-Skripte ---- */
function nextScriptBlock() {
  const o = idx('<script>\n', pos);
  const c = idx('\n</script>', o) + 1;
  T(text.slice(pos, o) + '<script>\n');
  const content = text.slice(o + '<script>\n'.length, c);
  pos = c + '</script>'.length;
  return { content, from: lineOf(o + '<script>\n'.length) };
}
{
  // bw-catalog
  const b = nextScriptBlock();
  must(b.content.startsWith('BL.data.bwCatalog='), 'bw-catalog');
  put('src/data/bw-catalog.js', b.content, b.from, b.from + b.content.split('\n').length - 2);
  F('src/data/bw-catalog.js'); T('</script>');
}
{
  // clocks + dontdie
  const b = nextScriptBlock();
  const lines = b.content.split('\n'); lines.pop();
  const iDD = lines.findIndex((l) => l.startsWith('BL.dontdie = (function(){'));
  must(iDD > 0 && lines.some((l) => l.startsWith('BL.clocks = (function(){')), 'clocks/dontdie');
  let cut = iDD; while (cut > 0 && !lines[cut].startsWith('/* ====')) cut--;     // Kommentarkopf gehört zu dontdie
  must(lines[cut + 1].includes('FITNESS-TESTS NACH'), 'dontdie-Kommentarkopf');
  put('src/data/clocks.js', lines.slice(0, cut).join('\n') + '\n', b.from, b.from + cut - 1);
  put('src/data/dontdie.js', lines.slice(cut).join('\n') + '\n', b.from + cut, b.from + lines.length - 1, 'Kommentarkopf + BL.dontdie');
  F('src/data/clocks.js'); F('src/data/dontdie.js'); T('</script>');
}

/* ---- 6. Modul-Skripte (window.__panes.XX=function(document,claude){…};) ---- */
const paneRe = /window\.__panes=window\.__panes\|\|\{\};\nwindow\.__panes\.([a-z]+)=function\(document,claude\)\{\n/g;
const scriptOrder = [];
for (;;) {
  const o = text.indexOf('<script>\n', pos);
  const first = text.slice(o + 9, o + 9 + 40);
  if (!first.startsWith('window.__panes=')) break;
  const c = idx('\n</script>', o) + 1;
  T(text.slice(pos, o) + '<script>\n');
  const content = text.slice(o + 9, c);
  const startLine = lineOf(o + 9);
  const ms = [...content.matchAll(paneRe)];
  must(ms.length > 0 && ms[0].index === 0, 'Pane-Skript beginnt nicht mit window.__panes');
  ms.forEach((m, i) => {
    const key = m[1];
    const bodyStart = m.index + m[0].length;
    const bodyEnd = i + 1 < ms.length ? ms[i + 1].index : content.length;
    let body = content.slice(bodyStart, bodyEnd);
    must(body.endsWith('};\n'), 'Pane ' + key + ' endet nicht mit "};"');
    body = body.slice(0, -3);
    must(body.endsWith('\n'), 'Pane ' + key + ': Rumpf endet nicht mit Zeilenumbruch');
    scriptOrder.push(key);
    const from = startLine + content.slice(0, bodyStart).split('\n').length - 1;
    put(`src/modules/${key}/script.js`, body, from, from + body.split('\n').length - 2);
    T(`window.__panes=window.__panes||{};\nwindow.__panes.${key}=function(document,claude){\n`);
    F(`src/modules/${key}/script.js`);
    T('};\n');
  });
  T('</script>');
  pos = c + '</script>'.length;
}
must(scriptOrder.join(',') === SCRIPT_MODULES.join(','), 'Pane-Skript-Reihenfolge: ' + scriptOrder.join(','));

/* ---- 7. Start-Skript und Schluss ---- */
{
  const b = nextScriptBlock();
  must(b.content === 'BL.boot();\n', 'Start-Skript ist nicht nur BL.boot(): ' + JSON.stringify(b.content.slice(0, 80)));
  put('src/shell/boot.js', b.content, b.from, b.from);
  F('src/shell/boot.js'); T('</script>' + text.slice(pos));    // "</script>\n\n</body></html>"
  pos = text.length;
}
// Skelett: aufeinanderfolgende Textstücke zusammenfassen
const skel = [];
for (const s of skeleton) {
  const last = skel[skel.length - 1];
  if (s.t !== undefined && last && last.t !== undefined) last.t += s.t; else skel.push({ ...s });
}

/* ---- 8. Stubs für neue Dateien (nur anlegen, wenn nicht vorhanden) ---- */
const jsHead = (title, wp, planRef, note) =>
  `/* ===================================================================\n   ${title}\n   Besitzer: ${wp} (PLAN.md ${planRef}). ${note}\n   =================================================================== */\n`;
const STUB = 'Phase 0: leerer Platzhalter, damit der Build läuft; wird in Phase 1 gefüllt.';
const stubs = {
  'src/core/11-store-local.js': jsHead('Store-Backend "local" (IndexedDB, gleiche Oberfläche wie die db-Capability des Artifacts)', 'WP-A', '3', STUB),
  'src/core/31-ai-anthropic.js': jsHead('KI-Provider Anthropic (Messages API, Streaming, Tool-Use, Vision/PDF)', 'WP-C', '5.2', STUB),
  'src/core/32-ai-openai.js': jsHead('KI-Provider OpenAI-kompatibel (z. B. LM Studio, chat/completions mit stream)', 'WP-C', '5.2', STUB),
  'src/core/33-guardrails.js': jsHead('BL.guard – Guardrails (Systemregeln, scan, wrapTools, wrapFile)', 'WP-C', '5.3', STUB),
  'src/core/34-importer.js': jsHead('BL.importer – Import über den Coach (validate/commit, Tool propose_import)', 'WP-C', '5.6', STUB),
  'src/core/35-secure.js': jsHead('BL.secure – API-Schlüssel im sicheren Speicher', 'WP-C', '5.1', STUB),
  'src/core/70-health.js': jsHead('BL.health – Health Connect / HealthKit Adapter', 'WP-D', '4.1/4.2', STUB),
  'src/core/71-health-map.js': jsHead('Mapping Health-Samples -> hc_*-Collections', 'WP-D', '4.3', STUB),
  'src/core/80-premium.js': jsHead('BL.premium – Feature-Flags und Entitlements', 'WP-E', '7.5', STUB),
  'src/core/85-snapshot.js': jsHead('BL.snapshot – Übersichts-Snapshot aus lokalen Daten', 'WP-D', '4.5', STUB),
  'src/core/90-backup.js': jsHead('BL.backup – Export, Import, Auto-Backup', 'WP-A', '6.2', STUB),
  'src/core/95-files.js': jsHead('BL.files – Dateien, Kamera, Teilen, Links', 'WP-A', '6.1', STUB),
  'src/core/99-tail.js': jsHead('Abschluss der Kernschicht (läuft nach allen anderen core-Dateien, noch innerhalb der IIFE)', 'WP-A', '8', STUB),
  'src/data/exvis.js': jsHead('BL.exvis – Übungs-Visualisierung (Templates, Zuordnung, Körperkarte)', 'WP-E', '7.6', STUB + ' Eigenes <script> nach dem Kern-IIFE.'),
  'src/data/guardrails-config.js': jsHead('Guardrail-Regeln als Daten (Systemprompt-Bausteine, Notfall-Wortliste, Limits)', 'WP-C', '5.3',
    STUB + ' Eigenes <script> nach dem Kern-IIFE (Abweichung von Plan 2.1: dort nicht aufgeführt). BL existiert dann bereits; 33-guardrails.js darf die Daten nur lazy zur Laufzeit lesen, z. B. aus BL.data.guardrails.'),
  'src/native/plugins.js': jsHead('Capacitor-Plugins -> window.Cap (wird mit esbuild nach www/native.js gebündelt)', 'WP-A', '2.4',
    STUB + ' Bis dahin setzt der Stub nur den Web-Fallback.') + 'window.Cap = window.Cap || { isNative: false, platform: "web" };\n',
  'src/modules/im/style.css': '/* Import-Screen (WP-A Logik, WP-B Optik in Phase 2; PLAN.md 6.3). Phase 0: Platzhalter. */\n',
  'src/modules/im/template.html': '<!-- Import-Screen (PLAN.md 6.3). Phase 0: Platzhalter. -->\n<div class="wrap"></div>\n',
  'src/modules/im/script.js': '/* Import-Screen (WP-A, PLAN.md 6.3). Phase 0: Platzhalter, damit der Build läuft. */\n'
};
for (const [rel, content] of Object.entries(stubs)) if (!files.has(rel)) files.set(rel, content);

const sel = ['.card', '.card.sm', '.eyebrow', '.eyebrow em', '.mark', 'h1.title', 'h2.title', '.section-h', '.btn', '.btn.primary', '.btn.ghost', '.btn.okb', '.btn.badb', '.btn.sm', '.btn.wide', '.btn.danger',
  '.pill', '.pill.ok', '.pill.due', '.pill.open', '.pill.bad', '.chip', '.chip[aria-pressed=true]', '.stat', '.stats', '.list', '.item', '.empty', '.note', '.help', '.err', '.ok-box', '.prog', '.prog span', '.prog.accent',
  '.stamp', '.donebadge', '.field', '.input', 'textarea.input', 'select.input', '.table', '.table th', '.table .num', '.sheet-bg', '.sheet', '.dock', '.msg', '.msg.ok', '.msg.warn', '.msg.bad', '.hand', '.spark',
  '.k-mint', '.k-coral', '.k-amber', '.k-violet'];
files.set('src/shell/components.css',
  '/* components.css – gemeinsame Komponenten, wird in JEDEN Shadow-Root vor style.css eingefügt (PLAN.md 7.2).\n' +
  '   Phase 0: nur Klassennamen aus 7.2 mit leeren Regeln; WP-B füllt sie (Karten, Buttons, Pills, Chips, Sheets, Dock …).\n' +
  '   Shadow DOM erbt nur Custom Properties aus theme.css; Selektoren hier gelten daher nur innerhalb der Module. */\n' +
  sel.map((c) => c + ' {}').join('\n') +
  '\n@media (prefers-reduced-motion: reduce) {\n  /* Animationen abschalten (WP-B) */\n}\n');
files.set('src/shell/theme.css',
  '/* theme.css – Design-Tokens und Basis (PLAN.md 7.1). Phase 0: nur die Artifact-Basis, die die Originaldatei vom Host bekam.\n' +
  '   WP-B ersetzt diese Datei durch die Tokens des KI-Trainer-Looks. Die Regel für [hidden] und der Reset MÜSSEN bleiben,\n' +
  '   die App setzt hidden an vielen Stellen und verlässt sich auf display:none. */\n' +
  ':root{color-scheme:light;box-sizing:border-box}\n' +
  'html{scroll-padding-top:env(safe-area-inset-top,0px)}\n' +
  'body{margin:0;padding:0;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}\n' +
  'img{max-width:100%}\n' +
  '[hidden]:not([hidden=until-found i]){display:none!important}\n');

/* ---- 9. Schreiben und Selbstprüfung ---- */
const newFiles = new Set([...Object.keys(stubs), 'src/shell/components.css', 'src/shell/theme.css']);   // neue Dateien nie überschreiben (könnten schon gefüllt sein)
for (const [rel, content] of files) {
  const p = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  if (newFiles.has(rel) && fs.existsSync(p)) continue;
  fs.writeFileSync(p, content);
}
const skelText = '[\n' + skel.map((s) => JSON.stringify(s)).join(',\n') + '\n]\n';
fs.writeFileSync(path.join(ROOT, 'build/legacy.json'), skelText);

const rebuilt = assembleLegacy(JSON.parse(skelText), (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8'));
if (rebuilt !== text) {
  let i = 0; while (i < text.length && rebuilt[i] === text[i]) i++;
  console.error(`SELBSTPRÜFUNG FEHLGESCHLAGEN: erste Abweichung bei Zeichen ${i} (Zeile ${lineOf(i)})`);
  console.error('Original:', JSON.stringify(text.slice(i - 40, i + 60)));
  console.error('Neu:     ', JSON.stringify(rebuilt.slice(i - 40, i + 60)));
  process.exit(1);
}

/* ---- 10. Bericht ---- */
const PLAN = {
  'src/shell/shell.css': [9, 61], 'src/shell/index.html': [65, 89],
  'src/modules/ov/template.html': [91, 256], 'src/modules/pz/template.html': [257, 512], 'src/modules/hc/template.html': [513, 603],
  'src/modules/rm/template.html': [604, 729], 'src/modules/zl/template.html': [730, 814], 'src/modules/tl/template.html': [815, 1232],
  'src/modules/er/template.html': [1233, 1784], 'src/modules/sp/template.html': [1785, 1925], 'src/modules/bw/template.html': [1926, 2029],
  'src/modules/st/template.html': [2030, 2123], 'src/modules/fo/template.html': [2126, 2225], 'src/modules/co/template.html': [2226, 2274],
  'src/core/00-head.js': [2284, 2301], 'src/core/10-store.js': [2302, 2350], 'src/core/20-config.js': [2352, 2617], 'src/core/30-ai.js': [2618, 2807],
  'src/core/40-tools.js': [2809, 3042], 'src/core/50-goals.js': [3043, 3563], 'src/core/60-nav.js': [3565, 3695],
  'src/data/bw-catalog.js': [3700, 3722], 'src/data/clocks.js': [3726, 3989], 'src/data/dontdie.js': [3991, 4149],
  'src/modules/ov/script.js': [4155, 4306], 'src/modules/pz/script.js': [4310, 5247], 'src/modules/hc/script.js': [5251, 5763],
  'src/modules/rm/script.js': [5767, 5898], 'src/modules/zl/script.js': [5905, 6100], 'src/modules/tl/script.js': [6107, 8391],
  'src/modules/er/script.js': [8398, 9700], 'src/modules/sp/script.js': [9706, 9912], 'src/modules/bw/script.js': [9918, 10089],
  'src/modules/st/script.js': [10095, 10246], 'src/modules/co/script.js': [10252, 10420], 'src/modules/fo/script.js': [10427, 10724]
};
const rows = report.map(([rel, a, b, note]) => {
  const pl = PLAN[rel]; const tol = 6;
  const dev = pl && (Math.abs(pl[0] - a) > tol || Math.abs(pl[1] - b) > tol) ? `  (Plan: ${pl[0]}–${pl[1]})` : '';
  return `${rel.padEnd(34)} Z. ${String(a).padStart(5)}–${String(b).padEnd(5)}${dev}${note ? '  ' + note : ''}`;
});
console.log(rows.join('\n'));
console.log('\nEntfernt (nicht im Legacy-Diff, im Legacy-Build wieder eingesetzt):\n  ' + (removed.join('\n  ') || '–'));
console.log(`\nSelbstprüfung: Skelett + Dateien ergeben die Originaldatei byte-identisch (${text.length} Zeichen, ${files.size} Dateien, ${skel.length} Skelett-Einträge).`);
