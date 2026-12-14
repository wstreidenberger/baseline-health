/* Erzeugt die Seite mit den Open-Source-Lizenzen: $BL_WWW/licenses.html (Standard: www/licenses.html).
   Aufruf durch build/build.mjs (Umgebungsvariable BL_WWW) oder von Hand mit `npm run licenses`.
   Aufgenommen wird, was mit der App ausgeliefert wird: die Laufzeit-Pakete aus package.json (dependencies),
   die Schriften (@fontsource), Capacitor für Android und iOS sowie die Android-Bibliotheken des Gradle-Projekts.
   Entwicklungswerkzeuge (Playwright, esbuild, http-server, exceljs für build/foods-base.mjs …) stehen in devDependencies, werden nicht ausgeliefert und nicht aufgeführt.
   Daten, die in die App eingebaut sind (Basis-Lebensmitteldatenbank, BLS 4.0) oder auf Abruf einzeln gelesen werden (Open Food Facts), stehen im Block DATA mit Lizenz und Zitierweise.
   Das Skript bricht den Build nie ab: bei Fehlern entsteht eine Seite mit Hinweis und Link zu den Quellen, Exit-Code 0. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(import.meta.dirname, '..');
const WWW = path.resolve(ROOT, process.env.BL_WWW || 'www');
const OUT = path.join(WWW, 'licenses.html');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const readJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const warnings = [];

const rootPkg = readJSON(path.join(ROOT, 'package.json')) || {};
const FONT_PKGS = ['@fontsource/inter', '@fontsource/jetbrains-mono', '@fontsource/instrument-serif', '@fontsource/bricolage-grotesque', '@fontsource/instrument-sans'];
const PLATFORM_PKGS = ['@capacitor/android', '@capacitor/ios'];
const wanted = [...new Set([...Object.keys(rootPkg.dependencies || {}), ...PLATFORM_PKGS, ...FONT_PKGS])].sort();

function licenseFile(dir) {
  try {
    const f = fs.readdirSync(dir).find((n) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(n));
    return f ? fs.readFileSync(path.join(dir, f), 'utf8').trim() : '';
  } catch { return ''; }
}
function repoUrl(p) {
  let u = p.repository && (p.repository.url || p.repository);
  if (typeof u !== 'string') u = p.homepage || '';
  return u.replace(/^git\+/, '').replace(/\.git$/, '').replace(/^git:\/\//, 'https://').replace(/^ssh:\/\/git@github\.com\//, 'https://github.com/');
}
function licenseName(p) {
  if (typeof p.license === 'string') return p.license;
  if (p.license && p.license.type) return p.license.type;
  if (Array.isArray(p.licenses)) return p.licenses.map((l) => l.type).join(' OR ');
  return 'siehe Lizenztext';
}

const entries = [];
for (const name of wanted) {
  const dir = path.join(ROOT, 'node_modules', name);
  const pkg = readJSON(path.join(dir, 'package.json'));
  if (!pkg) { warnings.push(`Paket ${name} nicht installiert (npm ci ausführen)`); entries.push({ name, version: (rootPkg.dependencies || {})[name] || (rootPkg.devDependencies || {})[name] || '', license: 'unbekannt', url: '', text: '', kind: FONT_PKGS.includes(name) ? 'Schrift' : 'Paket' }); continue; }
  /* Pakete ohne Lizenzdatei (qrcode-generator: MIT, Copyright laut Kopfzeile der Quelle): Standardtext der MIT-Lizenz mit dem Urheber aus package.json */
  let text = licenseFile(dir);
  if (!text && name === 'qrcode-generator' && licenseName(pkg) === 'MIT') text = `MIT License\n\nCopyright (c) 2009 ${typeof pkg.author === 'string' ? pkg.author : 'Kazuhiko Arase'}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
  entries.push({ name, version: pkg.version, license: licenseName(pkg), url: repoUrl(pkg), text, kind: FONT_PKGS.includes(name) ? 'Schrift' : 'Paket' });
}

/* Android-Bibliotheken aus dem Gradle-Projekt (Apache-2.0, Capacitor Android steht oben als Paket) */
const NATIVE = [
  ['AndroidX (appcompat, core, activity, fragment, coordinatorlayout, core-splashscreen, webkit)', 'https://developer.android.com/jetpack/androidx'],
  ['Health Connect Client (androidx.health.connect:connect-client)', 'https://developer.android.com/health-and-fitness/guides/health-connect'],
  ['Kotlin-Standardbibliothek und kotlinx-coroutines', 'https://kotlinlang.org'],
  ['Apache Cordova Android (Brücke für Capacitor-Plugins)', 'https://cordova.apache.org']
];
/* Eingebaute Daten (src/data/foods-base.js): Name, Herausgeber, Lizenz, Zitierweise, Änderungen. Wortlaut wie im Kopf von src/data/foods-base.js und in docs/INTEGRATION.md (Onboarding P3). */
const DATA = [{
  name: 'Bundeslebensmittelschlüssel (BLS) 4.0 – Deutsche Nährstoffdatenbank',
  holder: 'Max Rubner-Institut (MRI), Karlsruhe',
  license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', url: 'https://blsdb.de',
  cite: 'Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 - Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0',
  changes: 'Auswahl von 295 Lebensmitteln und einzelner Nährstoffe, deutsche und englische Anzeigenamen, Standardportionen, Tags und Allergene ergänzt, Salz aus Natrium berechnet wo nötig, EPA+DHA summiert, Werte gerundet. Die Zahlen selbst stammen unverändert aus dem BLS. Die Nährwerte sind Richtwerte und ersetzen weder Packungsangaben noch ärztlichen Rat.'
}, {
  name: 'Open Food Facts – Produktdatenbank',
  holder: 'Open Food Facts und seine Mitwirkenden',
  license: 'Open Database License (ODbL) 1.0', licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/', url: 'https://world.openfoodfacts.org',
  cite: 'Open Food Facts (world.openfoodfacts.org), Daten unter der Open Database License (ODbL) 1.0; einzelne Inhalte unter der Database Contents License (DbCL).',
  changes: 'Es ist kein Auszug eingebaut. Produktdaten werden nur auf Abruf einzeln gelesen (nur auf Tippen und nach deiner Einwilligung, in der installierten App) und nur auf deinen Wunsch als eigenes Lebensmittel gespeichert, mit Quellenvermerk. Nährwerte je 100 g unverändert übernommen, fehlende Werte bleiben leer, kcal bei Bedarf aus kJ berechnet, Salz bei Bedarf aus Natrium berechnet, Werte gerundet.'
}];
let apache = '';
for (const rel of ['node_modules/detect-libc/LICENSE', 'node_modules/chevrotain/LICENSE.txt', 'node_modules/elementtree/LICENSE.txt']) {
  try { const t = fs.readFileSync(path.join(ROOT, rel), 'utf8'); if (/Apache License/.test(t) && /END OF TERMS AND CONDITIONS/.test(t)) { apache = t.trim(); break; } } catch { /* nächster Kandidat */ }
}

/* Gleiche Lizenztexte nur einmal ausgeben (z. B. MIT je Capacitor-Paket mit gleichem Wortlaut) */
const texts = new Map();
for (const e of entries) {
  if (!e.text) continue;
  const h = crypto.createHash('sha1').update(e.text).digest('hex');
  if (!texts.has(h)) texts.set(h, { text: e.text, users: [] });
  texts.get(h).users.push(e.name);
  e.hash = h;
}

const mpl = entries.filter((e) => /MPL/i.test(e.license));
const html = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Open-Source-Lizenzen – Baseline</title>
<style>
:root{--bg:#F7F8FA;--ink:#111827;--ink2:#374151;--line:#D1D5DB;--accent:#1D4ED8;--wash:#EEF2F7}
@media (prefers-color-scheme:dark){:root{--bg:#10151C;--ink:#F3F4F6;--ink2:#D1D5DB;--line:#2B3644;--accent:#7AA7FF;--wash:#1A222D}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:24px 16px 56px}
h1{font-size:1.6rem;line-height:1.25;margin:0 0 6px}
h2{font-size:1.15rem;margin:30px 0 8px;padding-top:14px;border-top:1px solid var(--line)}
p,li{color:var(--ink2)}
a{color:var(--accent);word-break:break-all}
table{border-collapse:collapse;width:100%;font-size:.92rem}
th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top;color:var(--ink2)}
th{background:var(--wash);color:var(--ink)}
details{margin:8px 0;border:1px solid var(--line);border-radius:10px;background:var(--wash)}
summary{cursor:pointer;padding:10px 12px;font-weight:600;color:var(--ink);min-height:44px}
pre{margin:0;padding:10px 12px 14px;white-space:pre-wrap;word-wrap:break-word;font:12.5px/1.5 ui-monospace,Consolas,monospace;color:var(--ink2);overflow-x:auto}
.note{background:var(--wash);border:1px solid var(--line);border-radius:12px;padding:10px 14px}
</style>
</head>
<body>
<main>
<h1>Open-Source-Lizenzen</h1>
<p>Baseline nutzt die unten genannten freien Softwarepakete. Wir danken den Autorinnen und Autoren. Die Lizenztexte stehen vollständig unter der Tabelle.</p>
${warnings.length ? `<p class="note">Hinweis zur Erzeugung dieser Seite: ${esc(warnings.join('; '))}.</p>` : ''}

<h2>Pakete und Schriften</h2>
<table>
<tr><th>Name</th><th>Version</th><th>Lizenz</th><th>Quelle</th></tr>
${entries.map((e) => `<tr><td>${esc(e.name)}${e.kind === 'Schrift' ? ' (Schrift)' : ''}</td><td>${esc(e.version)}</td><td>${esc(e.license)}</td><td>${e.url ? `<a href="${esc(e.url)}" rel="noopener">${esc(e.url.replace(/^https?:\/\//, ''))}</a>` : ''}</td></tr>`).join('\n')}
</table>

<h2>Android-Bibliotheken</h2>
<table>
<tr><th>Bibliothek</th><th>Lizenz</th><th>Quelle</th></tr>
${NATIVE.map(([n, u]) => `<tr><td>${esc(n)}</td><td>Apache-2.0</td><td><a href="${esc(u)}" rel="noopener">${esc(u.replace(/^https?:\/\//, ''))}</a></td></tr>`).join('\n')}
</table>
<h2>Daten</h2>
<table>
<tr><th>Datensatz</th><th>Herausgeber</th><th>Lizenz</th></tr>
${DATA.map((d) => `<tr><td>${esc(d.name)}<br><a href="${esc(d.url)}" rel="noopener">${esc(d.url.replace(/^https?:\/\//, ''))}</a></td><td>${esc(d.holder)}</td><td><a href="${esc(d.licenseUrl)}" rel="noopener">${esc(d.license)}</a></td></tr>`).join('\n')}
</table>
${DATA.map((d) => `<p class="note">Zitierweise: ${esc(d.cite)}<br>Änderungen: ${esc(d.changes)}</p>`).join('\n')}
${mpl.length ? `<h2>Hinweis zur Mozilla Public License 2.0</h2>
<p class="note">${esc(mpl.map((e) => e.name).join(', '))} steht unter der MPL-2.0. Der Quelltext dieser Dateien ist unter ${mpl.map((e) => e.url ? `<a href="${esc(e.url)}" rel="noopener">${esc(e.url.replace(/^https?:\/\//, ''))}</a>` : '').filter(Boolean).join(', ')} frei verfügbar. Werden Dateien dieses Pakets geändert, bleiben sie unter MPL-2.0 und der Quelltext der geänderten Dateien ist auf Anfrage erhältlich.</p>` : ''}

<h2>Lizenztexte</h2>
${[...texts.values()].map((t) => `<details><summary>${esc(t.users.join(', '))}</summary><pre>${esc(t.text)}</pre></details>`).join('\n')}
<details><summary>Apache License 2.0 (Android-Bibliotheken)</summary><pre>${apache ? esc(apache) : 'Der vollständige Text steht unter https://www.apache.org/licenses/LICENSE-2.0'}</pre></details>
</main>
</body>
</html>
`;

try {
  fs.mkdirSync(WWW, { recursive: true });
  fs.writeFileSync(OUT, html);
  console.log(`Lizenzen: ${path.relative(ROOT, OUT)} (${entries.length} Pakete, ${Math.round(html.length / 1024)} KB)${warnings.length ? ' – Hinweise: ' + warnings.join('; ') : ''}`);
} catch (e) {
  console.warn('Lizenzseite konnte nicht geschrieben werden: ' + e.message);
}
process.exitCode = 0;
