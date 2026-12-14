#!/usr/bin/env node
/* ===================================================================
   build.mjs – bündelt src/ zu www/index.html (PLAN.md 2.1)
   Aufruf:
     node build/build.mjs                  normaler Build -> $BL_WWW/index.html (Standard: www/)
     node build/build.mjs --legacy         setzt die Original-Artifact-Datei aus dem Stand des Tags `split-v0` wieder zusammen
                                           (Abnahme: Ergebnis muss dem Original entsprechen; siehe README/Plan 2.2)
   Optionen: --out <datei>   Ausgabedatei (nur Legacy sinnvoll), --ref <git-ref>   Quelle für --legacy (Standard split-v0),
             --orig <datei>  Originaldatei für den Legacy-Vergleich (Standard /home/claude/src-material/baseline/index.html)
   Umgebung: BL_WWW  Ausgabeordner (Standard www, bei BL_TARGET=artifact www-artifact) – jeder Agent kann einen eigenen verwenden, z. B. BL_WWW=www-c
             BL_TARGET=artifact  baut statt der App das Claude-Artifact: www-artifact/artifact.html (Fragment für den Publish, alles inline)
                                 und www-artifact/index.html (Fragment im Artifact-Skelett, für Tests). Zusätzliche Dateien aus src/artifact/ (siehe PLAN-ARTIFACT).
             BL_FONTS=google     (nur artifact) statt Inline-Schriften ein Google-Fonts-<link> (Rückfallweg, falls data:-Schriften im Viewer nicht laden)
   Es wird nie www/ gelöscht; Dateien werden atomar ersetzt (parallele Läufe/Tests sehen nie halbe Dateien).
   =================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { transformSync as esbuildTransform } from 'esbuild';
import { assembleLegacy } from './lib/legacy.mjs';
import { mergeI18n } from './i18n-merge.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const argVal = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const LEGACY = args.includes('--legacy');
const TARGET = process.env.BL_TARGET === 'artifact' ? 'artifact' : 'app';   // Build-Ziel, ersetzt __BL_TARGET__ (BL.target)
const ART = TARGET === 'artifact';
const WWW = path.resolve(ROOT, process.env.BL_WWW || (ART ? 'www-artifact' : 'www'));
const rd = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const warn = (m) => console.warn('WARNUNG: ' + m);

function writeAtomic(p, content) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, p);
}
function copyDir(from, to, skipTop = []) {
  if (!fs.existsSync(from)) return 0;
  let n = 0;
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (skipTop.includes(e.name)) continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) n += copyDir(a, b);
    else { fs.mkdirSync(to, { recursive: true }); const tmp = `${b}.tmp-${process.pid}`; fs.copyFileSync(a, tmp); fs.renameSync(tmp, b); n++; }
  }
  return n;
}
const chomp = (s) => s.replace(/\n$/, '');
const listFiles = (dirRel, ext) => (exists(dirRel) ? fs.readdirSync(path.join(ROOT, dirRel)).filter((f) => f.endsWith(ext)).sort() : []);

/** Syntaxprüfung eines JS-Stücks (nur Parser, wird nicht ausgeführt). wrap=true: als Funktionsrumpf prüfen. */
function checkSyntax(code, label, wrap) {
  try { new vm.Script(wrap ? `(function(){\n${code}\n})` : code, { filename: label }); }
  catch (e) { throw new Error(`Syntaxfehler in ${label}: ${e.message}`); }
  if (/<\/script/i.test(code)) throw new Error(`${label} enthält "</script" – das beendet das Inline-Skript. Als "<\\/script" schreiben.`);
}

/* =========================== Legacy ====================================== */
function buildLegacy() {
  const ref = argVal('--ref') || 'split-v0';
  let useGit = false;
  try { execFileSync('git', ['rev-parse', '--verify', '-q', `${ref}^{commit}`], { cwd: ROOT, stdio: 'ignore' }); useGit = true; } catch { /* kein Tag */ }
  if (!useGit) warn(`Git-Ref "${ref}" nicht gefunden – baue aus dem Arbeitsbaum. Das ist nur gültig, solange src/ noch dem Split-Stand entspricht.`);
  const read = (rel) => (useGit
    ? execFileSync('git', ['show', `${ref}:${rel}`], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 }).toString('utf8')
    : rd(rel));
  const skeleton = JSON.parse(read('build/legacy.json'));
  const html = assembleLegacy(skeleton, read);
  const out = path.resolve(ROOT, argVal('--out') || path.join(WWW, 'index.html'));
  writeAtomic(out, html);
  console.log(`Legacy-Build: ${path.relative(ROOT, out)} (${html.length} Zeichen) aus ${useGit ? 'Git-Ref ' + ref : 'Arbeitsbaum'}`);
  if (!argVal('--out')) console.log(`HINWEIS: ${path.relative(ROOT, out)} ist jetzt der Legacy-Build (enthält Google-Fonts-Links und Artifact-Aufrufe). Für den echten Build: npm run build`);

  const origPath = argVal('--orig') || '/home/claude/src-material/baseline/index.html';
  if (fs.existsSync(origPath)) {
    const orig = fs.readFileSync(origPath, 'utf8');
    const ws = (s) => s.replace(/\s+/g, '');
    const byteEq = orig === html, wsEq = ws(orig) === ws(html);
    console.log(`Vergleich mit ${origPath}:\n  byte-identisch:        ${byteEq ? 'ja' : 'NEIN'}\n  whitespace-frei gleich: ${wsEq ? 'ja' : 'NEIN'}`);
    console.log(`Diff-Befehl (Plan 2.2):\n  diff <(tr -d '[:space:]' < ${origPath}) <(tr -d '[:space:]' < ${path.relative(ROOT, out)}) && echo LEER`);
    if (!wsEq) process.exitCode = 1;
  }
}

/* =========================== Normaler Build ============================== */
const MODULES = ['ov', 'zl', 'pz', 'hc', 'tl', 'er', 'sp', 'pf', 'bw', 'co', 'fo', 'st', 'im', 'pr', 'rp', 'ex', 'lg', 'bc', 'ci', 'cl', 'ob', 'nq', 'km', 'eg', 'dm', 'pt'];   // ob = Einrichtung (P1), nq = Ernährungs-Fragebogen (P4), km = Körpermaße & DEXA, eg = EEG (Muse), dm = Design-Muster (Design 2.0); fehlende Ordner überspringt buildModern()

function buildFonts() {
  const dir = path.join(WWW, 'fonts');
  if (exists('src/assets/fonts/fonts.css')) { copyDir(path.join(ROOT, 'src/assets/fonts'), dir); return 'src/assets/fonts'; }
  // Offline-Schriften aus @fontsource, nur woff2. Teilmengen: latin (Deutsch, Englisch, Spanisch …), latin-ext (Polnisch, Türkisch, Tschechisch …) und
  // cyrillic (Russisch); der Browser lädt über unicode-range nur, was ein Text braucht. Instrument Serif hat keine kyrillische Teilmenge (dort greift die Systemschrift).
  const RANGES = {
    latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
    'latin-ext': 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
    cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'
  };
  const SPEC = [
    ['inter', 'Inter', [[400, ''], [500, ''], [600, ''], [700, '']]],
    ['jetbrains-mono', 'JetBrains Mono', [[400, ''], [500, ''], [600, ''], [700, '']]],
    ['instrument-serif', 'Instrument Serif', [[400, ''], [400, '-italic']]],
    ['bricolage-grotesque', 'Bricolage Grotesque', [[700, ''], [800, '']]],            // Design 2.0: Anzeige (Antwort-Satz, Großzahl, Überschriften)
    ['instrument-sans', 'Instrument Sans', [[400, ''], [500, ''], [600, ''], [700, '']]]   // Design 2.0: Text
  ];
  let css = '/* erzeugt von build/build.mjs aus @fontsource – nicht von Hand ändern */\n';
  let n = 0;
  const subsets = {};
  for (const [pkg, family, variants] of SPEC) {
    for (const [w, it] of variants) {
      for (const sub of ['latin', 'latin-ext', 'cyrillic']) {
        const cssRel = `node_modules/@fontsource/${pkg}/${sub}-${w}${it}.css`;
        if (!exists(cssRel)) { if (sub === 'latin') warn(`${cssRel} fehlt (npm install?) – Schrift ${family} ${w}${it} übersprungen`); continue; }
        const m = /url\(\.\/files\/([^)]+\.woff2)\)\s*format\('woff2'\)/.exec(rd(cssRel));
        if (!m) { warn('keine woff2-Quelle in ' + cssRel); continue; }
        const from = path.join(ROOT, 'node_modules/@fontsource', pkg, 'files', m[1]);
        fs.mkdirSync(dir, { recursive: true });
        fs.copyFileSync(from, path.join(dir, m[1]));
        css += `@font-face{font-family:'${family}';font-style:${it ? 'italic' : 'normal'};font-weight:${w};font-display:swap;src:url(${m[1]}) format('woff2');unicode-range:${RANGES[sub]}}\n`;
        subsets[sub] = (subsets[sub] || 0) + 1;
        n++;
      }
    }
  }
  writeAtomic(path.join(dir, 'fonts.css'), css);
  return `@fontsource (${n} Schnitte: ${Object.entries(subsets).map(([k, v]) => k + ' ' + v).join(', ')})`;
}

/* Artifact: Schriften als data:-URIs inline (kein Netz, keine <link>-Datei). Gleiche Schnitte wie buildFonts(). */
const FONT_SPEC = [
  ['inter', 'Inter', [[400, ''], [500, ''], [600, ''], [700, '']]],
  ['jetbrains-mono', 'JetBrains Mono', [[400, ''], [500, ''], [600, ''], [700, '']]],
  ['instrument-serif', 'Instrument Serif', [[400, ''], [400, '-italic']]],
  ['bricolage-grotesque', 'Bricolage Grotesque', [[700, ''], [800, '']]],
  ['instrument-sans', 'Instrument Sans', [[400, ''], [500, ''], [600, ''], [700, '']]]
];
function fontsInline() {
  let css = '/* Schriften inline (woff2, latin) – erzeugt von build/build.mjs aus @fontsource */\n';
  let n = 0;
  for (const [pkg, family, variants] of FONT_SPEC) {
    for (const [w, it] of variants) {
      const cssRel = `node_modules/@fontsource/${pkg}/latin-${w}${it}.css`;
      if (!exists(cssRel)) { warn(`${cssRel} fehlt (npm install?) – Schrift ${family} ${w}${it} übersprungen, Systemschrift als Ersatz`); continue; }
      const m = /url\(\.\/files\/([^)]+\.woff2)\)\s*format\('woff2'\)/.exec(rd(cssRel));
      if (!m) { warn('keine woff2-Quelle in ' + cssRel); continue; }
      const b64 = fs.readFileSync(path.join(ROOT, 'node_modules/@fontsource', pkg, 'files', m[1])).toString('base64');
      css += `@font-face{font-family:'${family}';font-style:${it ? 'italic' : 'normal'};font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64}) format('woff2')}\n`;
      n++;
    }
  }
  return { css, n };
}
/* Thema vor dem ersten Zeichnen (core/17-theme.js): liest localStorage["bl.theme"] (dark | light | system, Vorgabe dark) und setzt data-theme am Wurzelelement.
   Ohne localStorage (z. B. Artifact-Rahmen) bleibt es beim dunklen Thema; BL.theme setzt es nach dem Laden der Konfiguration nach. */
const THEME_BOOT = '<script>(function(){var t="dark";try{var m=localStorage.getItem("bl.theme");if(m==="light"||(m==="system"&&matchMedia("(prefers-color-scheme: light)").matches))t="light"}catch(e){}document.documentElement.setAttribute("data-theme",t)})()</script>\n';
const FONTS_GOOGLE_LINK = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap">\n';
/* Skelett des Artifact-Viewers (Kopf bis <body>): wortgleich aus dem ersten Textstück von build/legacy.json, nur für den Testbau www-artifact/index.html */
function artifactSkeleton() {
  const first = JSON.parse(rd('build/legacy.json'))[0].t;
  const i = first.indexOf('<body>\n');
  if (i < 0 || !first.startsWith('<!doctype html><html><head>')) throw new Error('Artifact-Skelett in build/legacy.json nicht gefunden');
  return first.slice(0, i + '<body>\n'.length);
}

/* store/owner.json (gitignored) einmal lesen; fehlt sie, null */
let ownerCache;
function loadOwner() {
  if (ownerCache !== undefined) return ownerCache;
  ownerCache = null;
  if (exists('store/owner.json')) { try { ownerCache = JSON.parse(rd('store/owner.json')); } catch (e) { warn('store/owner.json ist kein gültiges JSON: ' + e.message); } }
  return ownerCache;
}

/* Host der Cloud-Adresse aus store/owner.json (cloudUrl); ohne gültige https-Adresse leer */
function cloudHost(owner) {
  try { const u = new URL(String(owner && owner.cloudUrl || '').trim()); return u.protocol === 'https:' ? u.host : ''; } catch (e) { return ''; }
}

function buildPrivacy() {
  const out = [];
  const owner = loadOwner();
  const map = { name: ['{{OWNER_NAME}}', '[Name eintragen]'], address: ['{{OWNER_ADDRESS}}', '[Adresse eintragen]'], email: ['{{OWNER_EMAIL}}', '[E-Mail eintragen]'] };
  for (const [src, dst] of [['store/privacy-de.html', 'privacypolicy.html'], ['store/privacy-en.html', 'privacypolicy-en.html']]) {
    if (!exists(src)) continue;
    let html = rd(src);
    for (const [k, [ph, marker]] of Object.entries(map)) html = html.split(ph).join(owner && owner[k] ? String(owner[k]) : marker);
    /* Cloud: {{CLOUD_HOST}} = Host aus owner.cloudUrl (nie in versionierten Dateien); fehlt er, neutrale Worte und der Link ohne Adresse */
    const en = src.endsWith('-en.html');
    const host = cloudHost(owner);
    if (host) html = html.split('{{CLOUD_HOST}}').join(host);
    else {
      html = html.replace(/<a href="https:\/\/\{\{CLOUD_HOST\}\}(\/[^"]*)"[^>]*>https:\/\/\{\{CLOUD_HOST\}\}\1<\/a>/g, (m, pth) => (en ? pth + ' on the Baseline Cloud server' : pth + ' auf dem Baseline-Cloud-Server'));
      html = html.split('{{CLOUD_HOST}}').join(en ? 'the Baseline Cloud server' : 'dem Baseline-Cloud-Server');
    }
    html = html.split('{{EMAIL_PROVIDER}}').join(en ? 'none (sign-in with Google)' : 'keiner (Anmeldung per Google)');
    writeAtomic(path.join(WWW, dst), html);
    out.push(dst);
  }
  if (out.length && !owner) warn('store/owner.json fehlt – Datenschutzerklärung enthält sichtbare Marker ("[Name eintragen]" …). Vorlage: store/owner.example.json');
  return out;
}

/* pdf.js (Apache-2.0) für „Bon-PDF einlesen“ (core/47-receipt.js): nur im App-Build, legacy-Variante ohne Neuheiten-Voraussetzungen.
   Hauptdatei und Worker liegen als eigene Dateien unter vendor/pdfjs und werden beim ersten Import per import() geladen (nicht im Start-HTML). */
function buildPdfjs() {
  const dir = path.join(ROOT, 'node_modules/pdfjs-dist/legacy/build');
  const files = ['pdf.min.mjs', 'pdf.worker.min.mjs'];
  if (!files.every((f) => fs.existsSync(path.join(dir, f)))) { warn('pdfjs-dist fehlt (npm install?) – "Bon-PDF einlesen" funktioniert dann nicht'); return 'fehlt'; }
  const out = path.join(WWW, 'vendor/pdfjs');
  fs.mkdirSync(out, { recursive: true });
  let bytes = 0;
  for (const f of files) { fs.copyFileSync(path.join(dir, f), path.join(out, f)); bytes += fs.statSync(path.join(dir, f)).size; }
  const lic = path.join(ROOT, 'node_modules/pdfjs-dist/LICENSE');
  if (fs.existsSync(lic)) fs.copyFileSync(lic, path.join(out, 'LICENSE'));
  return `pdfjs ${(bytes / 1024).toFixed(0)} KB`;
}

/* QR-Pakete einbetten: je Paket ein eigenes Skript, ohne Modul-Umgebung (exports/module/define sind lokal undefined), Ergebnis in window.__blLibs */
function qrLibs() {
  const one = (name, rel, expr) => {
    const f = path.join(ROOT, rel);
    if (!fs.existsSync(f)) { warn(`${name} fehlt (npm install?) – Essens-Codes können dann keine Codes zeichnen oder lesen`); return ''; }
    let code = fs.readFileSync(f, 'utf8');
    try { code = esbuildTransform(code, { minify: true, legalComments: 'none' }).code; } catch (e) { warn(`${name}: Verkleinern nicht möglich (${e.message}), unverkleinert eingebettet`); }
    code = code.split('</script').join('<\\/script');
    return `<script>window.__blLibs=window.__blLibs||{};(function(){var exports,module,define;\n${code}\n;window.__blLibs.${name}=${expr};})();</script>\n`;
  };
  return one('qrcode', 'node_modules/qrcode-generator/dist/qrcode.js', 'qrcode') + one('jsQR', 'node_modules/jsqr/dist/jsQR.js', '(function(){var r=window.jsQR;try{delete window.jsQR;}catch(e){}return r;})()');
}

function buildModern() {
  const t0 = Date.now();
  const mods = MODULES.filter((k) => exists(`src/modules/${k}/script.js`) || exists(`src/modules/${k}/template.html`));
  /* Kern-Dateien: src/core (+ bei artifact src/artifact/core), nach Dateiname sortiert (Nummernpräfixe: 12, 36, 72, 96 ordnen die Artifact-Dateien ein) */
  const coreFiles = listFiles('src/core', '.js').filter((f) => !(ART && f === '48-off.js')).map((f) => 'src/core/' + f)   // Open Food Facts: nur App-Build (Plan 1.4, B2)
    .concat(ART ? listFiles('src/artifact/core', '.js').map((f) => 'src/artifact/core/' + f) : [])
    .sort((a, b) => { const x = path.basename(a), y = path.basename(b); return x < y ? -1 : x > y ? 1 : 0; });   // Codepunkt-Reihenfolge wie bisher (listFiles().sort())
  const comp = exists('src/shell/components.css') ? rd('src/shell/components.css') : '';

  /* Syntaxprüfung je Datei (Fehler nennen die Datei) */
  for (const f of coreFiles) checkSyntax(rd(f), f, true);
  for (const f of listFiles('src/data', '.js')) checkSyntax(rd('src/data/' + f), 'src/data/' + f, false);
  if (ART) for (const f of listFiles('src/artifact/data', '.js')) checkSyntax(rd('src/artifact/data/' + f), 'src/artifact/data/' + f, false);
  for (const k of mods) if (exists(`src/modules/${k}/script.js`)) checkSyntax(rd(`src/modules/${k}/script.js`), `src/modules/${k}/script.js`, true);
  if (exists('src/shell/boot.js')) checkSyntax(rd('src/shell/boot.js'), 'src/shell/boot.js', false);

  const theme = (exists('src/shell/theme.css') ? rd('src/shell/theme.css') : '') + '\n' + rd('src/shell/shell.css');
  let fontsInfo = '';
  const parts = [];
  if (ART) {
    /* Fragment wie es das Artifact-Werkzeug erwartet: beginnt mit <title>/<style>, kein Dokumentgerüst, nichts von außen nachladen */
    let fcss = '', flink = '';
    if (process.env.BL_FONTS === 'google') { flink = FONTS_GOOGLE_LINK; fontsInfo = 'Google Fonts (Link)'; }
    else { const f = fontsInline(); fcss = f.css; fontsInfo = `inline (${f.n} Schnitte)`; }
    parts.push('<title>Baseline</title>\n<meta name="claude:viewport-fit-sides" content="cover">\n' + THEME_BOOT + flink + '<style>\n' + fcss + theme + '</style>\n');
  } else {
    parts.push('<!doctype html>\n<html lang="de"><head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<title>Baseline</title>\n' + THEME_BOOT + '<link rel="stylesheet" href="fonts/fonts.css">\n<style>\n' + theme + '</style>\n</head><body>\n');
  }
  parts.push(rd('src/shell/index.html') + '\n');
  /* Tempo 05.12.2026: gemeinsames Komponenten-CSS nur einmal im Dokument (vorher in jeder der 26 Vorlagen: ~1,4 MB doppelt zu lesen); 60-nav.js mount() setzt es vor das Modul-CSS */
  parts.push(`<template id="tpl-comp"><style>\n${comp}\n</style></template>\n`);
  for (const k of mods) {
    const style = exists(`src/modules/${k}/style.css`) ? rd(`src/modules/${k}/style.css`) : '';
    const tpl = exists(`src/modules/${k}/template.html`) ? chomp(rd(`src/modules/${k}/template.html`)) : '';
    parts.push(`<template id="tpl-${k}"><style>\n${style}</style>${tpl}</template>\n`);
  }
  /* Plattform-Brücke: nativ native.js (Capacitor-Plugins -> window.Cap), im Artifact nur die Kennung (alle Stellen prüfen window.Cap.isNative) */
  parts.push(ART ? '\n<script>window.Cap={isNative:false,platform:"artifact"};</script>\n' : '\n<script src="native.js"></script>\n');
  const appVersion = JSON.parse(rd('package.json')).version;   // ersetzt __BL_VERSION__ in core/00-head.js (BL.version)
  /* Build-Stempel (BL.build): Zeit des Builds und Kurz-Hash des Commits; "+" am Hash = Arbeitskopie hatte nicht eingecheckte Änderungen. Ohne git bleibt der Hash leer. */
  const buildTime = process.env.BL_BUILD_TIME || new Date().toISOString();
  let commit = process.env.BL_COMMIT || '';
  if (!commit) {
    try {
      commit = execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore']}).toString().trim();
      const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], {cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore']}).toString().trim();
      if (commit && dirty) commit += '+';
    } catch (e) { commit = ''; }
  }
  /* BL.LINKS.meldung (Empfänger für „Antwort melden“): E-Mail aus store/owner.json, fehlt sie, leer. Nie in versionierten Dateien. */
  const owner0 = loadOwner();
  const meldung = JSON.stringify(owner0 && typeof owner0.email === 'string' ? owner0.email.trim() : '').slice(1, -1).split('<').join('\\u003c');
  /* BL.LINKS.cloud: Adresse des Cloud-Servers (https, ohne Pfad und Abschluss-Schrägstrich) aus owner.cloudUrl, sonst leer */
  const cloudHost0 = cloudHost(owner0);
  /* BL_CLOUD_URL (Umgebung) überschreibt owner.cloudUrl, auch leer: Testläufe bauen ohne Cloud-Adresse, damit der Override config/cloud.server.url gilt */
  const cloudEnv = process.env.BL_CLOUD_URL;
  const cloudUrl = JSON.stringify(cloudEnv !== undefined ? (/^https:\/\/[^/\s]+$/.test(cloudEnv.trim()) ? cloudEnv.trim() : '') : (cloudHost0 ? 'https://' + cloudHost0 : '')).slice(1, -1).split('<').join('\\u003c');
  /* BL.LINKS.cam: Adresse der Aufnahme-Seite (Progress Cam, https, nur Ursprung) aus owner.camUrl, sonst leer; ohne Adresse zeigt der Foto-Tab keinen Link */
  let camUrl0 = '';
  try { const u = new URL(String(owner0 && owner0.camUrl || '').trim()); if (u.protocol === 'https:') camUrl0 = u.origin; } catch (e) { camUrl0 = ''; }
  const camUrl = JSON.stringify(camUrl0).slice(1, -1).split('<').join('\\u003c');
  /* Sprachdaten (F8): src/i18n/<code>.json plus parts/*.<code>.json; Status je Sprache wird in 15-i18n.js eingesetzt */
  const I18N = mergeI18n(ROOT);
  for (const w of I18N.warnings) warn('i18n: ' + w);
  const statusJson = JSON.stringify(I18N.status).split('<').join('\\u003c');
  /* QR-Pakete (Essens-Codes, docs/PLAN-ESSENSCODES.md Q12): qrcode-generator (MIT) und jsqr (Apache-2.0), verkleinert und inline eingebettet (auch im Artifact, dort gibt es keine Nebendateien).
     Sie stehen danach unter BL.libs.qrcode und BL.libs.jsQR (window.__blLibs, vom Kern in BL.libs übernommen). */
  parts.push(qrLibs());
  parts.push('<script>(function(){"use strict";\n' + coreFiles.map((f) => rd(f)).join('\n').split('__BL_VERSION__').join(appVersion).split('__BL_TARGET__').join(TARGET).split('__BL_BUILD_TIME__').join(buildTime).split('__BL_COMMIT__').join(commit.replace(/[^0-9a-f+]/g, '')).split('__BL_MELDUNG__').join(meldung).split('__BL_CLOUD_URL__').join(cloudUrl).split('__BL_CAM_URL__').join(camUrl).split('"__BL_I18N_STATUS__"').join(statusJson) + '\n})();</script>\n');
  /* Artifact: de und en inline (kein Nachladen möglich); App/Web: Dateien www/i18n/<code>.json (siehe unten), geladen wird nur die aktive Sprache plus en und de */
  if (ART) {
    const reg = ['de', 'en'].map((c) => `BL.i18n.register(${JSON.stringify(c)},${JSON.stringify(I18N.maps[c]).split('<').join('\\u003c')});`).join('\n');
    parts.push('<script>\n' + reg + '\n</script>\n');
  }
  const data = (f) => (exists('src/data/' + f) ? rd('src/data/' + f) : '');
  parts.push(`<script>\n${data('bw-catalog.js')}</script>\n`);
  parts.push(`<script>\n${data('clocks.js')}\n${data('dontdie.js')}</script>\n`);
  parts.push(`<script>\n${data('exvis.js')}</script>\n`);
  parts.push(`<script>\n${data('guardrails-config.js')}</script>\n`);
  /* Weitere Daten-Dateien (Stufe 2: units-marker, vo2max, fhir-codes …) automatisch, alphabetisch, jede als eigenes Skript */
  const DATA_FIXED = new Set(['bw-catalog.js', 'clocks.js', 'dontdie.js', 'exvis.js', 'guardrails-config.js', 'upcoming.js']);
  for (const f of listFiles('src/data', '.js')) if (!DATA_FIXED.has(f)) parts.push(`<script>\n${rd('src/data/' + f)}</script>\n`);
  if (ART) for (const f of listFiles('src/artifact/data', '.js')) parts.push(`<script>\n${rd('src/artifact/data/' + f)}</script>\n`);   // überschreibt/ergänzt BL.data.guardrails nach der Basisdatei
  for (const k of mods) {
    if (!exists(`src/modules/${k}/script.js`)) continue;
    parts.push(`<script>window.__panes=window.__panes||{};window.__panes.${k}=function(document,claude){\n${rd(`src/modules/${k}/script.js`)}};</script>\n`);
  }
  parts.push('<script>\n' + (exists('src/shell/boot.js') ? rd('src/shell/boot.js') : 'BL.boot();\n') + '</script>\n');

  if (ART) return finishArtifact(parts.join(''), t0, mods, coreFiles, fontsInfo);

  parts.push('</body></html>\n');
  const html = parts.join('');
  writeAtomic(path.join(WWW, 'index.html'), html);

  const fonts = buildFonts();
  for (const c of I18N.codes) writeAtomic(path.join(WWW, 'i18n', c + '.json'), JSON.stringify(I18N.maps[c]));
  writeAtomic(path.join(WWW, 'i18n', 'status.json'), JSON.stringify(I18N.status));
  const assets = copyDir(path.join(ROOT, 'src/assets'), path.join(WWW, 'assets'), ['fonts']);   // fonts/ wurde oben behandelt
  const pdfjs = buildPdfjs();
  const priv = buildPrivacy();
  if (exists('build/licenses.mjs')) {
    try { execFileSync(process.execPath, [path.join(ROOT, 'build/licenses.mjs')], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, BL_WWW: WWW } }); }
    catch (e) { warn('build/licenses.mjs fehlgeschlagen: ' + e.message); }
  }
  /* native.js gehört in jeden Ausgabeordner (auch bei eigenem BL_WWW): fehlt es, wird es hier gebündelt (esbuild, < 1 s) */
  if (!fs.existsSync(path.join(WWW, 'native.js')) && exists('build/bundle-native.mjs')) {
    try { execFileSync(process.execPath, [path.join(ROOT, 'build/bundle-native.mjs')], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, BL_WWW: WWW } }); }
    catch (e) { warn('build/bundle-native.mjs fehlgeschlagen: ' + e.message); }
  }
  if (!fs.existsSync(path.join(WWW, 'native.js'))) warn('native.js fehlt – "node build/bundle-native.mjs" ausführen (siehe Fehlermeldung davor)');

  const kb = (html.length / 1024).toFixed(0);
  console.log(`Build: ${path.relative(ROOT, path.join(WWW, 'index.html'))} ${kb} KB, ${mods.length} Module (${mods.join(' ')}), ${coreFiles.length} core-Dateien, Schriften: ${fonts}, Assets: ${assets} Dateien, ${pdfjs}` +
    (priv.length ? `, Datenschutz: ${priv.join(' ')}` : '') + ` – ${Date.now() - t0} ms`);
}

/* Artifact-Abschluss: Fragment prüfen und schreiben (artifact.html = Publish-Datei, index.html = Fragment im Viewer-Skelett für Tests) */
function finishArtifact(frag, t0, mods, coreFiles, fontsInfo) {
  const googleFonts = process.env.BL_FONTS === 'google';
  if (frag.length > 16 * 1024 * 1024) throw new Error('Artifact > 16 MB');
  const must = [
    ['claude:viewport-fit-sides', 'Viewer-Meta'],
    ['window.claude.use("db")', 'Store-Backend (db)'],
    ['BL.target', 'BL.target']
  ];
  const mustNot = [['<script src', 'externes Skript'], ['<link ', 'externes Stylesheet/Link'], ['native.js', 'native.js']];
  if (!googleFonts) { mustNot.push(['fonts.googleapis', 'Google-Fonts-Verweis']); if ((frag.match(/@font-face\{[^}]*data:font\/woff2/g) || []).length < 3) throw new Error('Artifact-Check: weniger als drei Inline-@font-face mit data:font/woff2'); }
  for (const [t, what] of must) if (!frag.includes(t)) throw new Error(`Artifact-Check: erwartet "${t}" (${what}) fehlt im Fragment`);
  for (const [t, what] of mustNot) if (frag.includes(t)) throw new Error(`Artifact-Check: "${t}" (${what}) darf nicht im Fragment stehen`);
  if (!frag.startsWith('<title>Baseline</title>')) throw new Error('Artifact-Check: Fragment beginnt nicht mit <title>');
  if (/\bsrc=["'](?!data:)/i.test(frag.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<template[\s\S]*?<\/template>/g, ''))) throw new Error('Artifact-Check: Markup lädt eine externe Ressource (src=)');
  writeAtomic(path.join(WWW, 'artifact.html'), frag);
  writeAtomic(path.join(WWW, 'index.html'), artifactSkeleton() + frag + '\n</body></html>\n');
  console.log(`Build (artifact): ${path.relative(ROOT, path.join(WWW, 'artifact.html'))} ${(frag.length / 1024).toFixed(0)} KB (${(frag.length / 1048576).toFixed(2)} MB), ${mods.length} Module (${mods.join(' ')}), ${coreFiles.length} Kern-Dateien (davon ${coreFiles.filter((f) => f.startsWith('src/artifact/')).length} Artifact), Schriften: ${fontsInfo} – ${Date.now() - t0} ms`);
}

try {
  if (LEGACY) buildLegacy(); else buildModern();
} catch (e) {
  console.error('FEHLER: ' + e.message);
  process.exit(1);
}
