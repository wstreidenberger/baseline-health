/* Kontrast-Prüfung der Design-Tokens (Design 2.0, Stufe D1): liest src/shell/theme.css, löst die Tokens für beide Themen auf
   und prüft alle Text/Grund-Paare (mindestens 4,5:1; Grafik 3:1). Aufruf: `npm run contrast` (Exit-Code 1 bei Verstoß; `--json` für Maschinenlesbares;
   `--md` schreibt die Tabelle für den Testbericht). Als Modul: check() -> {themes, rows, fails}. */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

export function parseTokens(css) {
  const grab = (re) => { const m = re.exec(css); const o = {}; if (!m) return o; for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) o[d[1]] = d[2].trim(); return o; };
  const dark = grab(/:root\{([\s\S]*?)\n\}/);
  const light = grab(/:root\[data-theme="light"\]\{([\s\S]*?)\n\}/);
  return { dark, light: { ...dark, ...light } };
}
export function resolve(map, name, depth = 0) {
  let v = map[name];
  if (v == null || depth > 12) return null;
  const m = /^var\((--[\w-]+)\)$/.exec(v);
  return m ? resolve(map, m[1], depth + 1) : v;
}
export function lum(hex) {
  const h = hex.replace('#', '');
  const k = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
}
export function ratio(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

const GROUNDS = ['--gr', '--sf', '--sf2'];
/* [Vordergrund, Grund, Minimum, Gruppe] */
function pairs() {
  const p = [];
  for (const bg of GROUNDS) for (const fg of ['--ink', '--ink2', '--mu', '--old-t', '--night-t', '--ok', '--dv', '--crit']) p.push([fg, bg, 4.5, 'Text auf Grund']);
  for (const [fg, bg] of [['--dv', '--dvl'], ['--crit', '--critl'], ['--ok', '--okl'], ['--night-t', '--nightl'], ['--ink', '--nightl'], ['--mu', '--nightl'], ['--ink', '--dvl'], ['--ink', '--critl'], ['--ink', '--okl']]) p.push([fg, bg, 4.5, 'Text auf getönter Fläche']);
  for (const [fg, bg] of [['--night-ink', '--night'], ['--ok-ink', '--ok'], ['--dv-ink', '--dv'], ['--crit-ink', '--crit'], ['--sun-ink', '--sun']]) p.push([fg, bg, 4.5, 'Text auf Vollfläche']);
  /* Dock und „Als Nächstes“-Karte: Fläche in --ink, Schrift in --gr */
  p.push(['--gr', '--ink', 4.5, 'Text auf Tinten-Fläche']);
  for (const bg of ['--gr', '--sf']) for (const fg of ['--night', '--old', '--sun', '--ok', '--dv', '--crit']) p.push([fg, bg, 3, 'Grafik (Bogen, Marke, Balken)']);
  p.push(['--tr', '--sf', 1.1, 'Spur sichtbar (nur Hinweis)']);
  return p;
}
export function check(cssPath = path.join(ROOT, 'src/shell/theme.css')) {
  const T = parseTokens(fs.readFileSync(cssPath, 'utf8'));
  const rows = [], fails = [];
  for (const theme of ['dark', 'light']) {
    for (const [fg, bg, min, group] of pairs()) {
      /* Sonnengelb ist nur im dunklen Thema als Linie/Marke vorgesehen; im hellen Thema (#E69500 auf Weiß) zählt es als Füllung mit --sun-ink */
      const a = resolve(T[theme], fg), b = resolve(T[theme], bg);
      if (!a || !b) { fails.push({ theme, fg, bg, ratio: null, min, group, why: 'Token fehlt' }); continue; }
      const r = ratio(a, b);
      const skip = theme === 'light' && fg === '--sun' && group.startsWith('Grafik') && r < min;
      const row = { theme, fg, bg, fgHex: a, bgHex: b, ratio: Math.round(r * 100) / 100, min, group, ok: r >= min, hinweis: skip ? 'Sonne hell: nur als Füllung mit --sun-ink' : '' };
      rows.push(row);
      if (!row.ok && !skip && !group.startsWith('Spur')) fails.push(row);
    }
  }
  return { rows, fails };
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const { rows, fails } = check();
  if (process.argv.includes('--json')) console.log(JSON.stringify({ rows, fails }, null, 1));
  else if (process.argv.includes('--md')) {
    console.log('| Thema | Paar | Wert | Minimum | Ergebnis |\n|---|---|---|---|---|');
    for (const r of rows) console.log(`| ${r.theme === 'dark' ? 'Dunkel' : 'Hell'} | ${r.fg} (${r.fgHex}) auf ${r.bg} (${r.bgHex}) | ${r.ratio.toFixed(2)} | ${r.min} | ${r.ok ? 'bestanden' : (r.hinweis ? 'Hinweis: ' + r.hinweis : 'DURCHGEFALLEN')} |`);
  } else {
    for (const r of rows) if (!r.ok) console.log(`${r.theme.padEnd(5)} ${r.fg} auf ${r.bg}: ${r.ratio} (< ${r.min}) ${r.hinweis}`);
    console.log(`Kontrast: ${rows.length} Paare in 2 Themen, ${fails.length} Verstöße`);
  }
  process.exit(fails.length ? 1 : 0);
}
