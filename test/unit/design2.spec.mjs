/* Design 2.0, Stufe D1 (docs/PLAN-2.0-DESIGN-D1.md): Rechnung der Tagesuhr (BL.dialMath), Vergleichsbalken-Hilfen, Tokens beider Themen, Kontrast,
   Thema in config/ui und BL.theme, i18n-Schlüssel der neuen Bauteile. Läuft ohne Browser: Kerndateien in einem vm-Kontext. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { check, parseTokens, resolve as resolveToken } from '../../build/contrast.mjs';
import { mergeI18n } from '../../build/i18n-merge.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function makeEnv(files, extra = {}) {
  const store = {};
  const attrs = {};
  const ctx = {
    console, JSON, Date, Promise, Math, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; } } },
    ...extra
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(files.map(read).join('\n'), ctx, { filename: 'design2-vm.js' });
  return { BL: ctx.BL, store, attrs, ctx };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test.describe('Tagesuhr: Rechnung (BL.dialMath)', () => {
  const { BL } = makeEnv(['src/core/00-head.js', 'src/core/61-dial-math.js']);
  const M = BL.dialMath;

  test('Winkel: Mitternacht oben, 6 Uhr rechts, Mittag unten, 18 Uhr links, im Uhrzeigersinn', () => {
    expect(M.angle('00:00')).toBe(0);
    expect(M.angle('06:00')).toBe(90);
    expect(M.angle('12:00')).toBe(180);
    expect(M.angle('18:00')).toBe(270);
    expect(M.angle('22:27')).toBe(336.75);
    expect(M.angle('05:35')).toBe(83.75);
    expect(M.angle(360)).toBe(90);
    expect(M.angle({ h: 11, m: 0 })).toBe(165);
    expect(M.angle(new Date(2026, 10, 10, 11, 0))).toBe(165);
    expect(M.angle('24:00')).toBe(360);
  });
  test('Eingaben: ungültige Zeiten ergeben NaN, Minuten werden auf den Tag gefaltet', () => {
    for (const bad of ['25:00', '12:60', 'abc', '', null, undefined, '24:01']) expect(Number.isNaN(M.toMin(bad)), String(bad)).toBe(true);
    expect(M.toMin(1500)).toBe(60);
    expect(M.toMin(-60)).toBe(1380);
    expect(M.hhmm(1347)).toBe('22:27');
    expect(M.hhmm('5:35')).toBe('05:35');
  });
  test('Punkte auf dem Kreis (Radius 120, Mitte 155)', () => {
    expect(M.point('00:00', 120)).toEqual({ x: 155, y: 35 });
    expect(M.point('06:00', 120)).toEqual({ x: 275, y: 155 });
    expect(M.point('12:00', 120)).toEqual({ x: 155, y: 275 });
    expect(M.point('18:00', 120)).toEqual({ x: 35, y: 155 });
    expect(M.point('11:00', 120)).toEqual({ x: 186.1, y: 270.9 });   /* Jetzt-Punkt des Entwurfs */
    expect(M.pct('00:00', 120)).toEqual({ left: 50, top: 11.29 });
    expect(M.pct('06:00', 120)).toEqual({ left: 88.71, top: 50 });
  });
  test('Bogen 22:27 bis 05:35 läuft über Mitternacht: 428 Minuten, 224,1 Einheiten, kleiner Bogen (107 Grad)', () => {
    expect(M.span('22:27', '05:35')).toBe(428);
    expect(M.wraps('22:27', '05:35')).toBe(true);
    expect(M.arcLen('22:27', '05:35', 120)).toBe(224.1);
    const d = M.arcPath('22:27', '05:35', 120);
    expect(d.startsWith('M' + M.point('22:27', 120).x + ' ' + M.point('22:27', 120).y + 'A120 120 0 0 1 ')).toBe(true);   /* 428 min = 107 Grad: kleiner Bogen */
    expect(d.endsWith(M.point('05:35', 120).x + ' ' + M.point('05:35', 120).y)).toBe(true);
  });
  test('Bögen: ohne Mitternacht, gleiche Zeiten, ganzer Tag, großer Bogen', () => {
    expect(M.span('06:00', '12:00')).toBe(360);
    expect(M.wraps('06:00', '12:00')).toBe(false);
    expect(M.span('08:00', '08:00')).toBe(0);
    expect(M.arcPath('08:00', '08:00', 120)).toBe('');
    expect(M.span('00:00', '24:00')).toBe(1440);
    expect(M.arcPath('00:00', '24:00', 120).split('A').length).toBe(3);   /* zwei Halbbögen */
    expect(M.arcPath('20:00', '10:00', 120)).toContain('A120 120 0 1 1');   /* 14 h = großer Bogen über Mitternacht */
    expect(M.span('23:50', '00:10')).toBe(20);
    expect(M.wraps('23:50', '00:10')).toBe(true);
    expect(M.span('x', '10:00')).toBe(0);
  });
  test('Zielringe: Anteil beginnt oben, Viertel endet rechts', () => {
    expect(M.fracPath(0, 94)).toBe('');
    expect(M.fracPath(0.25, 94)).toBe('M155 61A94 94 0 0 1 249 155');
    expect(M.fracPath(2, 94).split('A').length).toBe(3);
    expect(M.fracPath(NaN, 94)).toBe('');
  });
});

test.describe('Vergleichsbalken: Rechenhilfen (BL.ui.v2)', () => {
  const ctx = makeEnv(['src/core/00-head.js', 'src/core/61-dial-math.js']);
  ctx.ctx.BL.ui = { esc: (s) => String(s), icon: () => '' };
  vm.runInContext(read('src/core/63-ui-v2.js'), ctx.ctx);
  const V = ctx.ctx.BL.ui.v2;
  test('cmpFrac begrenzt auf 0 bis 1', () => {
    expect(V.cmpFrac(42, 100)).toBe(0.42);
    expect(V.cmpFrac(150, 100)).toBe(1);
    expect(V.cmpFrac(-5, 100)).toBe(0);
    expect(V.cmpFrac(5, 0)).toBe(0);
    expect(V.cmpFrac(NaN, 100)).toBe(0);
  });
  test('cmpState: im Rahmen bis 25 % Abstand zum Schnitt, darüber abweichend', () => {
    expect(V.cmpState(0.7, 1)).toBe('abweichend');
    expect(V.cmpState(0.8, 1)).toBe('rahmen');
    expect(V.cmpState(1.3, 1)).toBe('abweichend');
    expect(V.cmpState(5, null)).toBe('rahmen');
    expect(V.cmpState(5, 0)).toBe('rahmen');
    expect(V.cmpState(0.8, 1, 0.1)).toBe('abweichend');
  });
});

test.describe('Tokens (src/shell/theme.css)', () => {
  const css = read('src/shell/theme.css');
  const T = parseTokens(css);
  /* Plan D1, Tabelle „Tokens“; Abweichungen nur bei Kontrast: Hell --ok und --dv (siehe docs/design-2.0/FORTSCHRITT.md) */
  const PLAN = {
    '--gr': ['#E9ECF2', '#0B0C14'], '--sf': ['#FFFFFF', '#171928'], '--sf2': ['#F4F6FA', '#1F2233'], '--ink': ['#11131A', '#EEF0F6'], '--mu': ['#555C6B', '#A0A6B8'],
    '--tr': ['#D0D5E0', '#262A3C'], '--night': ['#2A2A86', '#7C78FF'], '--sun': ['#E69500', '#FFB81F'], '--ok': ['#0B7556', '#4FD1A5'], '--dv': ['#B93A08', '#FF9A5C'],
    '--dvl': ['#FBE4D6', '#3A2010'], '--crit': ['#B4233C', '#FF8597'], '--critl': ['#FBE3E7', '#40161F'], '--old': ['#7A8290', '#7F8799']
  };
  test('alle Rollen des Plans in beiden Themen', () => {
    for (const [k, [light, dark]] of Object.entries(PLAN)) {
      expect(resolveToken(T.light, k), k + ' hell').toBe(light);
      expect(resolveToken(T.dark, k), k + ' dunkel').toBe(dark);
    }
  });
  test('alte Namen und Aliase bleiben und zeigen auf die neuen Werte', () => {
    const MAP = { '--paper': '--gr', '--surface': '--sf', '--surface2': '--sf2', '--wash': '--sf2', '--g1': '--mu', '--line': '--tr', '--mint': '--ok', '--amber': '--dv', '--coral': '--crit', '--accent': '--night',
      '--bg': '--gr', '--panel': '--sf', '--muted': '--mu', '--warn': '--dv', '--bad': '--crit', '--danger': '--crit', '--hi': '--crit', '--tief': '--night', '--deep': '--night', '--rem': '--ok', '--wach': '--sun', '--awake': '--sun', '--z5': '--crit', '--done': '--ok' };
    for (const theme of ['dark', 'light']) {
      for (const [old, neu] of Object.entries(MAP)) {
        expect(resolveToken(T[theme], old), `${old} (${theme})`).toBe(resolveToken(T[theme], neu));
      }
    }
    for (const n of ['--ink2', '--g2', '--g3', '--line2', '--accent-l', '--accent-ink', '--accent-t', '--hl', '--mint-l', '--coral-l', '--teal', '--teal-l', '--teal-ink', '--violet', '--violet-l', '--amber-l', '--sticker', '--mint-ink', '--coral-ink',
      '--amber-ink', '--violet-ink', '--sh', '--f-ui', '--f-mono', '--f-hand', '--pop', '--back', '--io', '--lo', '--mid', '--light', '--leicht', '--erh', '--nodata', '--p', '--f', '--k', '--z1', '--z2', '--z3', '--z4']) {
      expect(resolveToken(T.dark, n), n).toBeTruthy();
    }
  });
  test('kein Punktraster, Schriften der Skala, Typo und Radien', () => {
    expect(css).not.toMatch(/--paper-dot/);
    expect(css).not.toMatch(/radial-gradient\(var\(--paper-dot/);
    expect(css).toMatch(/--f-disp:"Bricolage Grotesque"/);
    expect(css).toMatch(/--f-ui:"Instrument Sans"/);
    expect(css).toMatch(/--t-say:800 31px\/\.98/);
    expect(css).toMatch(/--t-big:800 58px\/\.9/);
    expect(css).toMatch(/--t-h1:700 22px/);
    expect(css).toMatch(/--t-h2:700 18px/);
    expect(css).toMatch(/--t-body:500 15px\/1\.45/);
    expect(css).toMatch(/--t-small:500 13px/);
    expect(css).toMatch(/--t-label:600 13px/);
    expect(css).toMatch(/--r-card:22px/);
    expect(css).toMatch(/--r-pill:999px/);
  });
  test('Dunkel ist die Vorgabe (color-scheme), Hell nur über data-theme', () => {
    expect(css).toMatch(/:root\{\s*color-scheme:dark;/);
    expect(css).toMatch(/:root\[data-theme="light"\]\{\s*color-scheme:light;/);
  });
  test('Musterseite führt dieselben Werte wie theme.css (beide Themen nebeneinander)', () => {
    const m = read('src/modules/dm/style.css');
    for (const theme of ['dark', 'light']) {
      const block = new RegExp('\\.dm-th\\[data-th="' + theme + '"\\]\\{([^}]*)\\}').exec(m)[1];
      const vals = Object.fromEntries([...block.matchAll(/(--[\w-]+):([^;]+)(?:;|$)/g)].map((x) => [x[1], x[2].trim()]));
      expect(Object.keys(vals).length).toBeGreaterThan(20);
      for (const [k, v] of Object.entries(vals)) expect(v, `${k} (${theme})`).toBe(resolveToken(T[theme], k));
    }
  });
});

test.describe('Kontrast (build/contrast.mjs)', () => {
  test('alle Text/Grund-Paare beider Themen mindestens 4,5:1, Grafik 3:1', () => {
    const { rows, fails } = check();
    expect(fails, JSON.stringify(fails)).toEqual([]);
    expect(rows.length).toBeGreaterThan(80);
    expect(new Set(rows.map((r) => r.theme))).toEqual(new Set(['dark', 'light']));
    const textRows = rows.filter((r) => r.min === 4.5);
    expect(Math.min(...textRows.map((r) => r.ratio))).toBeGreaterThanOrEqual(4.5);
  });
});

test.describe('Thema in config/ui und BL.theme', () => {
  const FILES = ['src/core/00-head.js', 'src/core/17-theme.js', 'src/core/20-config.js'];
  function env(extra) {
    const e = makeEnv(FILES, extra);
    e.BL.store = async () => ({ doc: () => ({ get: async () => ({ exists: false }), set: async () => {}, onSnapshot: () => () => {} }) });
    return e;
  }
  test('Vorgabe Dunkel, data-theme wird beim Laden gesetzt', () => {
    const { BL, attrs } = env();
    expect(BL.theme.get()).toBe('dark');
    expect(BL.theme.effective()).toBe('dark');
    expect(attrs['data-theme']).toBe('dark');
  });
  test('set speichert in localStorage (geräteweit, ohne Profil-Präfix) und config/ui, wendet an', async () => {
    const { BL, store, attrs } = env();
    await BL.theme.set('light');
    expect(store['bl.theme']).toBe('light');
    expect(attrs['data-theme']).toBe('light');
    expect(BL.config.get().theme).toBe('light');
    expect(BL.theme.get()).toBe('light');
    await expect(BL.theme.set('lila')).rejects.toThrow();
  });
  test('System folgt prefers-color-scheme', () => {
    let light = true;
    const { BL, store } = env({ matchMedia: () => ({ matches: light, addEventListener: () => {} }) });
    store['bl.theme'] = 'system';
    expect(BL.theme.effective()).toBe('light');
    light = false;
    expect(BL.theme.effective()).toBe('dark');
    expect(BL.theme.effective('light')).toBe('light');
    expect(BL.theme.effective('kaputt')).toBe('dark');
  });
  test('Konfiguration: ungültige Werte werden verworfen, Zurücksetzen behält das Thema, Ereignis theme', async () => {
    const { BL } = env();
    const events = [];
    BL.on('theme', (t) => events.push(t));
    const bad = await BL.config.save({ theme: 'blau' });
    expect(bad.dropped).toContain('theme');
    expect(BL.config.get().theme).toBeUndefined();
    await BL.config.save({ theme: 'light' });
    await BL.config.reset();
    expect(BL.config.get().theme).toBe('light');
    expect(plain(events)).toContain('light');
  });
  test('config/ui-Snapshot: syncConfig überschreibt den Zwischenspeicher', () => {
    const { BL, store, attrs } = env();
    BL.theme.syncConfig('light');
    expect(store['bl.theme']).toBe('light');
    expect(attrs['data-theme']).toBe('light');
    BL.theme.syncConfig('unsinn');
    expect(store['bl.theme']).toBe('light');
  });
});

test.describe('Sprachdaten der neuen Bauteile', () => {
  test('jeder benutzte Schlüssel ui2.*, dm.*, stg.theme.* steht in de und en', () => {
    const { maps } = mergeI18n(ROOT);
    const files = ['src/core/62-ui.js', 'src/core/63-ui-v2.js', 'src/core/96-design-muster.js', 'src/modules/dm/script.js', 'src/modules/st/script.js'];
    const used = new Set();
    for (const f of files) for (const m of read(f).matchAll(/\b(?:T|L)\("((?:ui2|dm|stg\.theme)\.[\w.]+)"/g)) used.add(m[1]);
    for (const m of read('src/modules/dm/script.js').matchAll(/T\("(dm\.[\w.]+)"/g)) used.add(m[1]);
    for (const m of read('src/core/63-ui-v2.js').matchAll(/T\("(ui2\.[\w.]+)"/g)) used.add(m[1]);
    /* zusammengesetzte Schlüssel der Marken: ui2.dial.z.<zustand> */
    for (const z of ['offen', 'erledigt', 'verpasst']) used.add('ui2.dial.z.' + z);
    expect(used.size).toBeGreaterThan(60);
    for (const k of [...used].filter((x) => !x.endsWith('.'))) { expect(maps.de[k], 'de ' + k).toBeTruthy(); expect(maps.en[k], 'en ' + k).toBeTruthy(); }
  });
});

test.describe('Schriften', () => {
  test('Bricolage Grotesque und Instrument Sans sind eingebaut, kein Verweis auf Google Fonts', () => {
    const b = read('build/build.mjs');
    expect(b).toMatch(/\['bricolage-grotesque', 'Bricolage Grotesque', \[\[700, ''\], \[800, ''\]\]\]/);
    expect(b).toMatch(/\['instrument-sans', 'Instrument Sans', \[\[400, ''\], \[500, ''\], \[600, ''\], \[700, ''\]\]\]/);
    expect(read('build/licenses.mjs')).toMatch(/@fontsource\/bricolage-grotesque/);
    expect(read('build/licenses.mjs')).toMatch(/@fontsource\/instrument-sans/);
    for (const f of ['src/shell/theme.css', 'src/shell/components.css', 'src/shell/shell.css']) expect(read(f)).not.toMatch(/fonts\.googleapis/);
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.devDependencies['@fontsource/bricolage-grotesque']).toBeTruthy();
    expect(pkg.devDependencies['@fontsource/instrument-sans']).toBeTruthy();
  });
});
