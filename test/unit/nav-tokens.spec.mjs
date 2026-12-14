/* Drift-Schutz für Sprungziele (docs/PLAN-1.7-MENUE.md Abschnitt 0 und 16.1; Paket A1): Jeder Token, den Module, Benachrichtigungen und der Coach benutzen,
   muss in BL.nav bekannt sein (VIEW in 60-nav.js oder BL.nav.register in den Kerndateien); die Reiter-Tabelle SUBS nennt nur bekannte Tokens.
   Liest nur Quelltext, kein Browser nötig. Die Einstellungs-Aliase prüft Paket A3 (62-ui.js). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const nav = read('src/core/60-nav.js');

const viewBlock = /var VIEW = \{([\s\S]*?)\};/.exec(nav)[1];
const viewTokens = [...viewBlock.matchAll(/"?([a-z]+)"?\s*:\s*\["[a-z]+"/g)].map((m) => m[1]);
/* per BL.nav.register angemeldete Bereiche: Token als Literal oder in der Liste AREAS [[pane, token, …], …] */
const registered = new Set(['cloud', 'checkin']);
for (const f of ['src/core/94-onboarding.js', 'src/core/89-ext-longevity.js', 'src/core/64-eeg.js']) {
  const src = read(f);
  for (const m of src.matchAll(/\["[a-z]{2}", "([a-z]+)", /g)) registered.add(m[1]);
  for (const m of src.matchAll(/token: "([a-z]+)"/g)) registered.add(m[1]);
}
const known = new Set([...viewTokens, ...registered]);

test('VIEW enthält die festen Bereiche', () => {
  for (const t of ['uebersicht', 'ziele', 'koerper', 'abruf', 'training', 'ernaehrung', 'supplements', 'pflege', 'blutwerte', 'coach', 'fotos', 'einstellungen', 'import', 'profil']) expect(viewTokens, t).toContain(t);
});

test('registrierte Bereiche aus den Kerndateien sind vollständig (Plan Abschnitt 0)', () => {
  for (const t of ['checkin', 'eeg', 'koerpermasse', 'longevity', 'report', 'experimente', 'baselinecheck', 'einrichtung', 'ernaehrungsprofil', 'cloud']) expect(known.has(t), 'Token ' + t).toBe(true);
});

test('SUBS nennt nur bekannte Tokens und je Reiter Schlüssel und Beschriftung', () => {
  const sub = /var SUBS = \{([\s\S]*?)\n\};/.exec(nav)[1];
  const keys = [...sub.matchAll(/^\s{2}([a-z]+):\s*\[/gm)].map((m) => m[1]);
  expect(keys.length).toBeGreaterThanOrEqual(7);
  for (const k of keys) expect(known.has(k), 'SUBS-Token ' + k).toBe(true);
  for (const m of sub.matchAll(/\["([a-z]+)","([^"]+)"\]/g)) { expect(m[1].length).toBeGreaterThan(0); expect(m[2].length).toBeGreaterThan(0); }
});

test('Lupe: Knopf in der Hülle, Klick- und Tastenbehandlung, höchstens eine Bereichs-Aktion', () => {
  const html = read('src/shell/index.html');
  expect(html).toContain('id="ab-suche"');
  expect(html.indexOf('id="ab-suche"')).toBeLessThan(html.indexOf('id="ab-profil"'));
  expect(html).toContain('id="i-suche"');
  expect(nav).toContain('t.closest("#ab-suche")');
  expect(nav).toContain('st.actions.slice(0, capActs)');
  expect(nav).toContain('BL.search && BL.search.open) ? 1 : 2');
  expect(nav).toContain('e.key === "/"');
});

test('Reiter der Suche (SUBS): jeder Schlüssel des Trainings löst in tl/script.js auf (Drift-Schutz)', () => {
  const sub = /var SUBS = \{([\s\S]*?)\n\};/.exec(nav)[1];
  const train = /training:\s*\[(.*?)\],?[^\n]*\n/.exec(sub)[1];
  const tl = read('src/modules/tl/script.js');
  const map = /function subToTab\(sub\)\{ return \{([^}]*)\}/.exec(tl)[1];
  for (const m of train.matchAll(/\["([a-z]+)"/g)) expect(map, 'Reiter ' + m[1]).toMatch(new RegExp('\\b' + m[1] + ':'));
});

test('Haut & Pflege (Plan 1.8): pflege löst auf Pane pf auf, Reiter Heute · Routinen · Produkte · Verlauf, Symbol, Host, Modulliste im Build', () => {
  expect(nav).toMatch(/pflege:\["pf","pflege"\]/);
  expect(nav).toMatch(/var PANES = \{[^;]*\bpf:\{\}/);
  expect(nav).toMatch(/NAV_ICON = \{[^}]*pflege:"pflege"/);
  expect(nav).toMatch(/WIDE = \{[^}]*\bpf:1/);
  const sub = /var SUBS = \{([\s\S]*?)\n\};/.exec(nav)[1];
  const pf = /pflege:\s*\[(.*?)\],?\n/.exec(sub)[1];
  expect([...pf.matchAll(/\["([a-z]+)"/g)].map((m) => m[1])).toEqual(['heute', 'routinen', 'produkte', 'verlauf']);
  const html = read('src/shell/index.html');
  expect(html).toContain('id="host-pf"');
  expect(html).toContain('id="i-pflege"');
  expect(read('build/build.mjs')).toMatch(/MODULES = \[[^\]]*'sp', 'pf', 'bw'/);
  /* Dock-Kurzname und Anzeigename liegen in den Namensraum-Dateien (de und en) */
  const de = JSON.parse(read('src/i18n/parts/care.de.json')), en = JSON.parse(read('src/i18n/parts/care.en.json'));
  expect([de['module.pflege'], de['module.pflege.short'], en['module.pflege'], en['module.pflege.short']]).toEqual(['Haut & Pflege', 'Pflege', 'Skin & Care', 'Care']);
});

test('Haut & Pflege: Collections stehen in KNOWN, pf_img ist Read-Through und fehlt im Auto-Backup ohne Fotos, Erinnerungstyp pflege zielt auf pflege:heute', () => {
  const known = read('src/artifact/core/12-store-artifact.js');
  for (const c of ['pf_produkte', 'pf_img', 'pf_routinen', 'pf_log']) expect(known, c).toContain('"' + c + '"');
  expect(read('src/core/11-store-local.js')).toMatch(/READ_THROUGH = \{[^}]*pf_img:1/);
  expect(read('src/core/90-backup.js')).toMatch(/c === "pf_img"/);
  const nt = read('src/core/75-notify.js');
  expect(nt).toMatch(/TYPES = \[[^\]]*"pflege"/);
  expect(nt).toContain('pflege: "pflege:heute"');
  expect(nt).toContain('{key: "pflege_abend", typ: "pflege", zeit: "21:00"}');
});

test('Körper-Hub 1.9 (B1): Reiter Erholung · Schlaf · Maße · Daten · Zonen, Blutwerte-Reiter, Hosts km und rp als Panels, hub an Check-in und EEG', () => {
  const sub = /var SUBS = \{([\s\S]*?)\n\};/.exec(nav)[1];
  const keysOf = (tok) => [...new RegExp(tok + ':\\s*\\[(.*?)\\],?\\n').exec(sub)[1].matchAll(/\["([a-z]+)"/g)].map((m) => m[1]);
  expect(keysOf('koerper')).toEqual(['erholung', 'schlaf', 'masse', 'daten', 'zonen']);
  expect(keysOf('blutwerte')).toEqual(['werte', 'altersuhren', 'report']);
  const html = read('src/shell/index.html');
  expect(html).toContain('id="host-km" data-panel-host="pz:masse"');
  expect(html).toContain('id="host-rp" data-panel-host="bw:report"');
  expect(html).toContain('id="host-hc" data-panel-host="pz:daten"');
  expect(read('src/core/77-ext-log.js')).toMatch(/token: "checkin"[^}]*hub: "koerper"/);
  expect(read('src/core/64-eeg.js')).toMatch(/token: "eeg"[^}]*hub: "koerper"/);
  const pzT = read('src/modules/pz/template.html');
  expect([...pzT.matchAll(/data-panel-for="([a-z]+)"/g)].map((m) => m[1])).toEqual(['erholung', 'schlaf', 'masse', 'daten']);
  expect(pzT).not.toContain('id="zonen"');
  expect(pzT).toContain('id="zonenCard"');
  expect(pzT).toContain('id="sdQuelle"');
});
