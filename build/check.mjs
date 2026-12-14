#!/usr/bin/env node
/* ===================================================================
   check.mjs – Datenschutz- und Artifact-Reste-Prüfung (PLAN.md 2.6, 8.1 A2, 9.1; COMMON.md Regeln 6–8)
   Aufruf: node build/check.mjs [--strict] [--www | --www-only] [--verbose] [--write-findings <datei.md>]
   Stufen:
     hart     bricht immer ab: echte Exportdaten ("format":"baseline-export", "labor":"Aniva"), Schlüsselmaterial/Exportdateien im Repo,
              API-Schlüssel (sk-ant-…)
     weich    wird gemeldet; bricht nur ab, wenn strict (build/check.config.json {"strict":true}, Umgebung BL_CHECK_STRICT=1 oder --strict):
              window.claude / claude.use / mcp.callTool / fonts.googleapis, Artifact-Texte, echte Exportpfade, Eigentümerdaten
     hinweis  nur Information
   Geprüft werden Dateien, die git kennt (versioniert oder unversioniert-nicht-ignoriert) – .gitignore wird also respektiert.
   Artifact-/Schriften-Regeln gelten nur für src/ (und mit --www für den Build in $BL_WWW), Datenschutz-Regeln für alle Quellordner.
   Ausnahme Artifact-Ziel (PLAN-ARTIFACT 2.3): src/artifact/** und der Build www-artifact/ sind absichtlich Artifact-Code (window.claude, claude.ai, Claude-Konto);
   dort gelten nur die Datenschutz-Regeln (Leak, Eigentümerdaten), nicht die Artifact-/Schriften-/Text-Regeln.
   =================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const argVal = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const WWW = path.resolve(ROOT, process.env.BL_WWW || (process.env.BL_TARGET === 'artifact' ? 'www-artifact' : 'www'));
const cfg = fs.existsSync(path.join(ROOT, 'build/check.config.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'build/check.config.json'), 'utf8')) : {};
const STRICT = args.includes('--strict') || process.env.BL_CHECK_STRICT === '1' || cfg.strict === true;
const WWW_ONLY = args.includes('--www-only');
const WITH_WWW = WWW_ONLY || args.includes('--www');
const VERBOSE = args.includes('--verbose');
const OUT_MD = argVal('--write-findings');
const WWW_IS_ART = process.env.BL_TARGET === 'artifact' || /^www-artifact$/.test(path.basename(WWW));   // $BL_WWW des Artifact-Ziels (auch mit eigenem Ordnernamen)

/* ---------- Regeln ---------- */
const rev = (s) => [...s].reverse().join('');          // Eigentümerdaten umgekehrt ablegen, damit diese Datei selbst nicht anschlägt
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* Eigentümerdaten kommen nur aus der lokalen, nicht versionierten store/owner.json (Felder name, address, email, optional birthdate, phone).
   Fehlt die Datei, prüft die Regel nichts. So stehen keine persönlichen Daten in dieser Datei. */
const OWNER = (() => {
  let o = null; try { o = JSON.parse(fs.readFileSync(path.join(ROOT, 'store/owner.json'), 'utf8')); } catch { return []; }
  const out = [];
  const add = (label, v) => { v = String(v || '').trim(); if (v.length >= 4) out.push([label, new RegExp(esc(v), 'i')]); };
  String(o.name || '').split(/\s+/).forEach((w) => add('Name', w));
  String(o.address || '').split(',').forEach((w) => add('Adresse', w));
  add('E-Mail', o.email); add('Geburtsdatum', o.birthdate); add('Telefon', o.phone);
  return out;
})();
const REF_OK = /(?!)/g;   // kein Empfehlungslink mehr im Code
const SYNTH_OK = ['test/fixtures/export-sample.json'];     // synthetische Fixture darf das Exportformat enthalten, wenn sie als synthetisch markiert ist
const CODE_RULES = [
  ['artifact-window-claude', 'artifact', /window\.claude\b/g],
  ['artifact-claude-use', 'artifact', /\bclaude\s*\.\s*use\s*\(/g],
  ['artifact-use-capability', 'artifact', /\.use\(\s*["'`](?:db|sample|downloads|mcp|user)["'`]/g],
  ['artifact-mcp-calltool', 'artifact', /\bmcp\s*\.\s*callTool\b/g],
  ['artifact-meta', 'artifact', /claude:viewport-fit-sides/g],
  ['fonts-googleapis', 'fonts', /fonts\.(?:googleapis|gstatic)\.com/g],
  ['text-artifact', 'text', /claude\.ai|Connectoren?\b|Claude Code Remote|Claude-Konto/g]
];
/* Erlaubte Stellen für 'text-artifact': Baseline Cloud (src/core/92-cloud.js, src/modules/cl, src/i18n/parts/cloud.*) nennt claude.ai und ChatGPT ausdrücklich,
   weil die Anleitung den Weg in die Einstellungen der KI-Dienste beschreibt und Links auf deren Seiten setzt. Nur diese Wendungen werden vor der Prüfung entfernt. */
const TEXT_OK = new RegExp([
  String.raw`https://claude\.ai/(?:customize/connectors|new\?q=)`,                       // Links: Connector-Einstellungen in Claude, neuer Chat mit Frage
  String.raw`(?:Öffne|Open) claude\.ai (?:im|in the) [Bb]rowser`,                           // Anleitung, Schritt 1 (de/en)
  String.raw`benutzerdefinierte Connectoren`                                              // Hinweis zum kostenlosen Tarif von ChatGPT
].join('|'), 'g');
/* Dateien der Cloud-Anleitung: die Sprachteile (src/i18n/parts/cloud.<lang>.json) sind von der Regel ganz ausgenommen */
const TEXT_OK_FILE = /^src\/i18n\/parts\/cloud\.[A-Za-z-]+\.json$/;
/* Gebaute Sprachdateien <www>/i18n/<lang>.json: von 'text-artifact' sind nur die Werte der Schlüssel ausgenommen, die aus src/i18n/parts/cloud.<lang>.json stammen.
   Die Datei steht in einer Zeile; darum wird je Schlüssel geprüft (Treffer: Zeile 1, Auszug aus dem Wert). Alle anderen Schlüssel bleiben geprüft. */
const I18N_BUILT = /(?:^|[\\/])i18n[\\/]([A-Za-z-]+)\.json$/;
function builtI18nKeys(f) {
  const m = I18N_BUILT.exec(f.rel);
  if (!m || f.rel.startsWith('src/') || !f.abs.startsWith(WWW + path.sep)) return null;
  let cloud;   // ohne Cloud-Teil für diese Sprache (z. B. status.json): keine Ausnahme, Zeile für Zeile wie sonst
  try { cloud = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/i18n/parts', 'cloud.' + m[1] + '.json'), 'utf8')); } catch { return null; }
  return cloud && typeof cloud === 'object' ? new Set(Object.keys(cloud)) : null;
}
const RULE_PLAN = {
  'artifact-window-claude': 'Plan 1.3 (Ersatztabelle): window.claude entfällt', 'artifact-claude-use': 'Plan 1.3: claude.use(...) ersetzen',
  'artifact-use-capability': 'Plan 1.3: db -> BL.store local, sample entfällt, downloads -> BL.files.saveText, mcp -> BL.health / entfällt',
  'artifact-mcp-calltool': 'Plan 1.3/4.4: mcp.callTool -> BL.health.call bzw. entfällt', 'artifact-meta': 'Plan 2.2: Artifact-Meta entfernen',
  'fonts-googleapis': 'Plan 1.1 Fonts: Schriften kommen aus www/fonts', 'text-artifact': 'Plan 4.4/5.9: keine Artifact-/claude.ai-Texte in der App',
  'leak-export-format': 'COMMON 6: echte Exportdaten nie im Repo', 'leak-labor': 'COMMON 6: echte Blutwerte nie im Repo', 'leak-sk-ant': 'API-Schlüssel nie im Repo',
  'leak-file': 'COMMON 6/7: Exportdatei / Schlüsselmaterial / owner.json nicht im Repo', 'leak-real-path': 'COMMON 6: nur BL_REAL_EXPORT (Umgebungsvariable) verwenden, keinen echten Pfad nennen',
  'owner-data': 'COMMON 7 / Plan 1.3: Eigentümerdaten -> config.profile (Geburtsdatum) bzw. Platzhalter {{OWNER_*}}', 'eigenname': 'Eigenname im Code – ggf. neutralisieren'
};
const BIN_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.jar', '.apk', '.aab', '.jks', '.keystore', '.pdf', '.zip', '.gz', '.so', '.class', '.dex']);
const FORBIDDEN_NAME = /(^|\/)(baseline-export[^/]*\.json|[^/]*\.export\.json|[^/]*\.jks|[^/]*\.keystore|[^/]*\.pem|\.dev\.vars|owner\.json)$|^export\//;

/* ---------- Dateiliste ---------- */
function gitFiles() {
  try {
    const out = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
    return out.split('\0').filter(Boolean).filter((f) => fs.existsSync(path.join(ROOT, f)));
  } catch {
    const res = [];
    const skip = new Set(['node_modules', '.git', 'www', 'test-results']);
    (function walk(d) { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
      if (skip.has(e.name) || e.name.startsWith('www-')) continue;
      const rel = path.join(d, e.name);
      e.isDirectory() ? walk(rel) : res.push(rel);
    } })('.');
    return res.map((f) => f.replace(/^\.\//, ''));
  }
}
function walkWww() {
  const res = [];
  if (!fs.existsSync(WWW)) return res;
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    e.isDirectory() ? walk(p) : res.push(p);
  } })(WWW);
  return res;
}
const LEAK_ROOTS = ['src/', 'test/', 'store/', 'docs/', 'build/', 'server/', 'android/app/src/', 'ios/', '.github/', 'resources/'];
const LEAK_FILES = new Set(['README.md', 'package.json', 'capacitor.config.ts', 'playwright.config.mjs', '.gitignore']);
const SELF = new Set(['build/check.mjs', 'build/legacy.json']);   // legacy.json enthält absichtlich den Original-Kopf (Artifact-Titel, Google-Fonts-Links)
const textFiles = [];    // {abs, rel, code:boolean, leak:boolean}
if (!WWW_ONLY) {
  for (const rel of gitFiles()) {
    const ext = path.extname(rel).toLowerCase();
    if (BIN_EXT.has(ext) || SELF.has(rel)) continue;
    const leak = LEAK_ROOTS.some((r) => rel.startsWith(r)) || LEAK_FILES.has(rel);
    const code = rel.startsWith('src/') && !rel.startsWith('src/artifact/');   // src/artifact/** ist absichtlich Artifact-Code
    if (leak || code) textFiles.push({ abs: path.join(ROOT, rel), rel, code, leak });
  }
}
if (WITH_WWW) for (const abs of walkWww()) {
  const ext = path.extname(abs).toLowerCase();
  if (BIN_EXT.has(ext)) continue;
  const relW = path.relative(ROOT, abs);
  textFiles.push({ abs, rel: relW, code: !WWW_IS_ART, leak: true });   // Build des Artifact-Ziels: nur Leak-Regeln
}

/* ---------- Prüfen ---------- */
const hits = [];    // {file, line, rule, cat, sev, excerpt}
const add = (file, line, rule, cat, sev, text, m, mask) => {
  const i = Math.max(0, (m ? m.index : 0) - 40);
  let ex = text.slice(i, i + 130).replace(/\s+/g, ' ').trim();
  if (mask && m) ex = text.slice(i, i + 130).replace(m[0], '<' + mask + '>').replace(/\s+/g, ' ').trim();
  hits.push({ file, line, rule, cat, sev, excerpt: ex });
};

// verbotene Dateinamen (git-bekannt, also nicht ignoriert)
if (!WWW_ONLY) for (const rel of gitFiles()) if (FORBIDDEN_NAME.test(rel)) add(rel, 0, 'leak-file', 'leak', 'hart', rel, null);

for (const f of textFiles) {
  let content;
  try { const st = fs.statSync(f.abs); if (st.size > 80 * 1024 * 1024) continue; content = fs.readFileSync(f.abs, 'utf8'); } catch { continue; }
  const synthetic = SYNTH_OK.includes(f.rel) && /"Testperson"|"synthetic"|synthetisch/.test(content);
  const cloudKeys = f.code ? builtI18nKeys(f) : null;
  let i18nMap = null;
  if (cloudKeys) { try { i18nMap = JSON.parse(content); } catch { i18nMap = null; } }
  if (i18nMap && (typeof i18nMap !== 'object' || Array.isArray(i18nMap))) i18nMap = null;
  if (i18nMap) {
    for (const [rule, cat, re] of CODE_RULES) {
      if (rule !== 'text-artifact') continue;
      for (const [k, v] of Object.entries(i18nMap)) {
        if (cloudKeys.has(k)) continue;
        const sv = typeof v === 'string' ? v : JSON.stringify(v);   // Werte, die kein Text sind: unverändert geprüft (kein TEXT_OK)
        const tx = typeof v === 'string' ? sv.replace(TEXT_OK, ' ') : sv;
        re.lastIndex = 0; const m = re.exec(tx); if (m) add(f.rel, 1, rule, cat, 'weich', k + ': ' + sv, m);
      }
    }
  }
  const lines = content.split('\n');
  lines.forEach((text, i) => {
    const n = i + 1;
    if (f.leak) {
      let m;
      if (!synthetic) {
        if ((m = /"format"\s*:\s*"baseline-export"/.exec(text))) add(f.rel, n, 'leak-export-format', 'leak', 'hart', text, m);
        if ((m = /"labor"\s*:\s*"Aniva"/.exec(text))) add(f.rel, n, 'leak-labor', 'leak', 'hart', text, m);
      }
      if ((m = /sk-ant-[A-Za-z0-9_-]{20,}/.exec(text))) add(f.rel, n, 'leak-sk-ant', 'leak', 'hart', text, m, 'key');
      if ((m = /\/home\/claude\/export\b/.exec(text))) add(f.rel, n, 'leak-real-path', 'leak', 'weich', text, m);
      const t2 = text.replace(REF_OK, '');
      for (const [label, re] of OWNER) { const mo = re.exec(t2); if (mo) { add(f.rel, n, 'owner-data', 'owner', 'weich', t2, mo, 'owner:' + label); break; } }
    }
    if (f.code) for (const [rule, cat, re] of CODE_RULES) {
      if (rule === 'text-artifact' && i18nMap) continue;   // gebaute Sprachdatei: oben je Schlüssel geprüft
      if (rule === 'text-artifact' && TEXT_OK_FILE.test(f.rel)) continue;   // Cloud-Anleitung in allen Sprachen (Übersetzungen treffen TEXT_OK nicht wörtlich)
      const tx = rule === 'text-artifact' ? text.replace(TEXT_OK, ' ') : text;
      re.lastIndex = 0; const m = re.exec(tx); if (m) add(f.rel, n, rule, cat, 'weich', text, m);
    }
  });
}


/* ---------- Doppelte Schlüssel in den Sprachteilen (src/i18n/parts) ----------
   JSON.parse nimmt bei doppeltem Schlüssel still den letzten Wert; ein neuer Block mit altem Vorsatz überschreibt so freigegebene Texte (Plan X4b-E14, N1/N2).
   Rohtext lesen, Schlüssel der obersten Ebene zählen. Doppelt in einer Datei: harter Fehler. In zwei Dateien derselben Sprache: gezählt und gemeldet (siehe unten). */
function topKeys(txt) {
  const keys = []; let depth = 0, i = 0;
  while (i < txt.length) {
    const c = txt[i];
    if (c === '"') {
      let j = i + 1; while (j < txt.length && txt[j] !== '"') j += txt[j] === '\\' ? 2 : 1;
      if (depth === 1) { let k = j + 1; while (k < txt.length && /\s/.test(txt[k])) k++; if (txt[k] === ':') keys.push([JSON.parse(txt.slice(i, j + 1)), txt.slice(0, i).split('\n').length]); }
      i = j + 1; continue;
    }
    if (c === '{' || c === '[') depth++; else if (c === '}' || c === ']') depth--;
    i++;
  }
  return keys;
}
const crossLang = {};   // Sprache -> {Schlüssel -> [Dateien]}
if (!WWW_ONLY) for (const rel of gitFiles()) {
  const m = /^src\/i18n\/parts\/([^/]+?)\.([A-Za-z-]+)\.json$/.exec(rel); if (!m) continue;
  let txt; try { txt = fs.readFileSync(path.join(ROOT, rel), 'utf8'); } catch { continue; }
  const seen = new Map();
  for (const [k, line] of topKeys(txt)) {
    if (seen.has(k)) hits.push({ file: rel, line, rule: 'i18n-doppelt', cat: 'i18n', sev: 'hart', excerpt: 'Schlüssel doppelt (erste Stelle Z. ' + seen.get(k) + '): ' + k });
    else { seen.set(k, line); const L = (crossLang[m[2]] = crossLang[m[2]] || {}); (L[k] = L[k] || []).push(m[1]); }
  }
}
const crossDup = {};
for (const [lang, L] of Object.entries(crossLang)) crossDup[lang] = Object.entries(L).filter(([, a]) => a.length > 1);

/* ---------- Ausgabe ---------- */
const lineKey = (h) => h.file + ':' + h.line;
const distinctLines = (arr) => new Set(arr.map(lineKey)).size;
const hard = hits.filter((h) => h.sev === 'hart'), soft = hits.filter((h) => h.sev === 'weich'), info = hits.filter((h) => h.sev === 'hinweis');
const byFile = new Map();
for (const h of hits) { if (!byFile.has(h.file)) byFile.set(h.file, []); byFile.get(h.file).push(h); }
const byCat = {};
for (const h of hits) (byCat[h.cat] = byCat[h.cat] || new Set()).add(lineKey(h));

function ownerOf(file) {
  const rules = [
    [/^src\/artifact\//, 'ART'],
    [/^src\/core\/(00-head|10-store|11-store-local|90-backup|95-files|99-tail)\.js$/, 'A'], [/^src\/(native\/|shell\/boot\.js)/, 'A'], [/^src\/modules\/im\/(script\.js)$/, 'A'],
    [/^src\/core\/(20-config|30-ai|31-ai-anthropic|32-ai-openai|33-guardrails|34-importer|35-secure|40-tools)\.js$/, 'C'], [/^src\/data\/guardrails-config\.js$/, 'C'],
    [/^src\/modules\/(co\/(template\.html|script\.js)|st\/script\.js|fo\/script\.js)$/, 'C'],
    [/^src\/core\/(60-nav)\.js$/, 'B'], [/^src\/shell\/(index\.html|shell\.css|theme\.css|components\.css)$/, 'B'], [/^src\/modules\/[a-z]+\/style\.css$/, 'B'],
    [/^src\/modules\/(ov|zl|pz|tl|er|sp|bw|rm|st|fo)\/template\.html$/, 'B'], [/^src\/modules\/(co|hc|im)\/template\.html$/, 'B (Phase 2) / D bei hc'],
    [/^src\/core\/(70-health|71-health-map|85-snapshot)\.js$/, 'D'], [/^src\/data\/clocks\.js$/, 'D (nur Geburtsdatum-Zeile)'],
    [/^src\/modules\/(ov|pz|hc|bw|sp|rm)\/script\.js$/, 'D'], [/^src\/modules\/hc\/template\.html$/, 'D'],
    [/^src\/core\/80-premium\.js$/, 'E'], [/^src\/data\/exvis\.js$/, 'E'], [/^src\/modules\/(tl|zl)\/script\.js$/, 'E'],
    [/^src\/(core\/50-goals\.js|data\/(bw-catalog|dontdie)\.js|modules\/er\/script\.js)$/, 'unberührt laut Plan 8 (Hauptsitzung)']
  ];
  for (const [re, o] of rules) if (re.test(file)) return o;
  return 'offen';
}

const mode = STRICT ? 'strict (erzwungen)' : 'nicht erzwungen (build/check.config.json: strict=false; Umschalten in Phase 2)';
console.log(`check: ${distinctLines(hits)} Zeilen mit Treffern in ${byFile.size} Dateien – hart: ${distinctLines(hard)}, weich: ${distinctLines(soft)}, Hinweise: ${distinctLines(info)} – ${mode}`);
if (hits.length && !VERBOSE) {
  console.log('  ' + Object.entries(byCat).map(([c, s]) => `${c}: ${s.size}`).join(' | '));
  const rows = [...byFile.entries()].map(([f, a]) => [f, distinctLines(a), [...new Set(a.map((h) => h.rule))].join(',')]).sort((a, b) => b[1] - a[1]);
  for (const [f, n, r] of rows.slice(0, 25)) console.log(`  ${String(n).padStart(3)}  ${f}  [${r}]`);
  if (rows.length > 25) console.log(`  … ${rows.length - 25} weitere Dateien (--verbose oder --write-findings)`);
}
{ const n = Object.values(crossDup).reduce((a, x) => a + x.length, 0);
  console.log(`check: Schlüssel in zwei Dateien derselben Sprache (i18n/parts): ${n}` + (n ? ' – ' + Object.entries(crossDup).filter(([, x]) => x.length).map(([l, x]) => l + ' ' + x.length).join(', ') : ''));
  if (VERBOSE) for (const [l, x] of Object.entries(crossDup)) for (const [k, a] of x) console.log(`  ${l}: ${k} in ${a.join(', ')}`); }
const failing = hard.length > 0 || (STRICT && soft.length > 0);
if (VERBOSE || failing) {
  for (const [f, a] of byFile) {
    console.log(`\n${f}`);
    for (const h of a.filter((x) => failing ? x.sev !== 'hinweis' || VERBOSE : true)) console.log(`  ${h.line ? 'Z. ' + h.line : '—'} [${h.rule}] ${h.excerpt}`);
  }
}

/* ---------- Findings-Datei ---------- */
if (OUT_MD) {
  const L = [];
  L.push('# CHECK-FINDINGS (Stand nach Phase 0)', '');
  L.push(`Erzeugt von \`node build/check.mjs --write-findings\` am ${new Date().toISOString().slice(0, 10)} auf dem Split-Stand (src/ ist noch fast identisch mit dem Artifact).`);
  L.push('Zweck: Phase-1-Agenten arbeiten die Treffer in **ihren** Dateien ab (Besitz laut PLAN.md Abschnitt 8). Treffer in fremden Dateien nicht selbst ändern, sondern im Bericht unter „Integration" melden.');
  L.push('Prüfstufen: `hart` bricht den Build immer ab (aktuell 0 Treffer erwartet), `weich` wird gemeldet und bricht erst ab, wenn `build/check.config.json` auf `{"strict":true}` steht (Phase 2, Agent A), `hinweis` nie.', '');
  L.push('## Zusammenfassung', '');
  L.push(`Zeilen mit Treffern: **${distinctLines(hits)}** in **${byFile.size}** Dateien (hart ${distinctLines(hard)}, weich ${distinctLines(soft)}, Hinweise ${distinctLines(info)}). Je Kategorie: ${Object.entries(byCat).map(([c, s]) => `${c} ${s.size}`).join(', ')}.`, '');
  L.push('| Datei | Besitzer | Zeilen | Regeln |', '|---|---|---:|---|');
  const rows = [...byFile.entries()].map(([f, a]) => [f, ownerOf(f), distinctLines(a), [...new Set(a.map((h) => h.rule))].join(', ')]).sort((a, b) => a[1].localeCompare(b[1]) || b[2] - a[2]);
  for (const [f, o, n, r] of rows) L.push(`| \`${f}\` | ${o} | ${n} | ${r} |`);
  L.push('', '## Regeln', '');
  for (const r of [...new Set(hits.map((h) => h.rule))]) L.push(`- \`${r}\` – ${RULE_PLAN[r] || ''}`);
  L.push('', '## Hinweise zur Abarbeitung', '');
  L.push('- Geburtsdatum (Regel `owner-data`): `config.profile.geburtsdatum` (Plan 1.3). Fundstellen: `data/clocks.js` (D, nur diese Zeile), `core/40-tools.js` (C), `modules/bw/template.html` (Text im Template gehört B; B ersetzt das Datum durch ein leeres Element, D befüllt es aus der Config – Abstimmung über den Bericht „Integration").');
  L.push('- `RHR_FIX`/`HFMAX` in pz stehen nicht in dieser Liste (keine Muster-Treffer), gehören aber laut Plan 1.3 in die Config (D).');
  L.push('- `core/10-store.js` (A): `backends.artifact`/`claude.use("db")` wird durch `backends.local` ersetzt (Plan 3); `core/60-nav.js` (B): `passClaude` wird zu `BL.compat` (Plan 1.3), der Kommentar „claude-Ersatz" entfällt.');
  L.push('## Fundstellen nach Datei', '');
  for (const [f, a] of [...byFile.entries()].sort((x, y) => ownerOf(x[0]).localeCompare(ownerOf(y[0])) || x[0].localeCompare(y[0]))) {
    L.push(`### \`${f}\` (${ownerOf(f)}) – ${distinctLines(a)} Zeile(n)`, '');
    const seen = new Map();
    for (const h of a) { const k = lineKey(h); if (!seen.has(k)) seen.set(k, { h, rules: [] }); seen.get(k).rules.push(h.rule); }
    for (const { h, rules } of seen.values()) L.push(`- Z. ${h.line} \`${[...new Set(rules)].join(', ')}\` – \`${h.excerpt.replace(/`/g, "'")}\``);
    L.push('');
  }
  fs.mkdirSync(path.dirname(path.resolve(OUT_MD)), { recursive: true });
  fs.writeFileSync(path.resolve(OUT_MD), L.join('\n'));
  console.log(`Findings geschrieben: ${path.resolve(OUT_MD)}`);
}

if (failing) {
  console.error(hard.length ? '\ncheck: HARTE Treffer – Build abgebrochen (Exportdaten/Schlüssel dürfen nie ins Repo).' : '\ncheck: strict – Build abgebrochen (weiche Treffer müssen behoben werden).');
  process.exit(1);
}
