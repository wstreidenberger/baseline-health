/* Beta-Marke (docs/PLAN-BETA-MARKE.md, 2.6.2): Kern BL.beta (src/core/22-beta.js). Läuft ohne Browser: 00-head, 20-config, 21-bereiche, 22-beta in einem vm-Kontext.
   Prüft die Zuordnung (ist, bereich), Schutz gegen Tippfehler in der Liste und dass die Klasse bl2-beta nur über BL.beta entsteht. Nur synthetische Eingaben. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function makeBL() {
  const store = {};
  const ctx = {
    console, JSON, Date, Promise, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(['src/core/00-head.js', 'src/core/20-config.js', 'src/core/21-bereiche.js', 'src/core/22-beta.js'].map(read).join('\n'), ctx, { filename: 'beta-vm.js' });
  return ctx.BL;
}

/* Sprungziele, die BL.nav kennt (VIEW in 60-nav.js, per BL.nav.register angemeldete Bereiche) und ihre Reiter (SUBS) */
function bekannt() {
  const nav = read('src/core/60-nav.js');
  const tokens = new Set([...(/var VIEW = \{([\s\S]*?)\};/.exec(nav)[1]).matchAll(/"?([a-z-]+)"?\s*:\s*\["[a-z]+"/g)].map((m) => m[1]));
  for (const f of fs.readdirSync(path.join(ROOT, 'src/core')).filter((x) => x.endsWith('.js'))) {
    const src = read('src/core/' + f);
    const areas = /var AREAS = \[(.*)\];/.exec(src);
    if (areas) for (const m of areas[1].matchAll(/\["[a-z]{2}", "([a-z-]+)", /g)) tokens.add(m[1]);
    for (const m of src.matchAll(/BL\.nav\.register\(\{[^}]*token: "([a-z-]+)"/g)) tokens.add(m[1]);
  }
  const subs = {};
  const block = /var SUBS = \{([\s\S]*?)\n\};/.exec(nav)[1];
  for (const m of block.matchAll(/([a-z]+):\s*\[((?:\["[a-z]+","[^"]*"\],?)+)\]/g)) subs[m[1]] = [...m[2].matchAll(/\["([a-z]+)"/g)].map((x) => x[1]);
  return { tokens, subs };
}

test('ist: pflege, eeg und koerpermasse:dexa ja; Körpermaße, Maße und alles andere nein', () => {
  const B = makeBL().beta;
  for (const z of ['pflege', 'pflege:heute', 'pflege:routinen', 'pflege:produkte', 'pflege:verlauf', 'pflege/routinen', '#pflege', '#pflege/routinen', '#pflege:verlauf', 'eeg', 'eeg:detail', 'eeg/schlaf', '#eeg', 'koerpermasse:dexa', '#koerpermasse/dexa', 'koerpermasse/dexa', 'koerpermasse:dexa:x']) expect(B.ist(z), z).toBe(true);
  for (const z of ['koerpermasse', 'koerpermasse:masse', '#koerpermasse', '#koerpermasse/masse', 'koerpermasse:', 'uebersicht', 'training', 'training:train', 'koerper', 'koerper:schlaf', 'koerper:masse', 'ernaehrung', 'supplements', 'blutwerte', 'coach', 'longevity', 'experimente', 'baselinecheck', 'einstellungen:bereiche', 'pflegeplus', 'eegx', 'dexa', 'pflege2', '', '#', ':', '/', null, undefined, 0, {}, []]) expect(B.ist(z), String(z)).toBe(false);
});

test('bereich: nur skin (alle Module in der Liste); Training, Gesundheit, Coach und Unbekanntes nein', () => {
  const B = makeBL().beta;
  expect(B.bereich('skin')).toBe(true);
  for (const b of ['training', 'health', 'coach', 'nirgends', '', null, undefined]) expect(B.bereich(b), String(b)).toBe(false);
});

test('LISTE: eingefroren, liefert eine Kopie, Reihenfolge und Inhalt wie im Plan', () => {
  const B = makeBL().beta;
  expect(Object.isFrozen(B.LISTE)).toBe(true);
  expect([...B.LISTE]).toEqual(['pflege', 'eeg', 'koerpermasse:dexa']);
  const k = B.liste(); k.push('training');
  expect(B.ist('training')).toBe(false);
  expect(B.liste()).toEqual(['pflege', 'eeg', 'koerpermasse:dexa']);
});

test('Schutz gegen Tippfehler: jeder Schlüssel der Liste ist ein bekanntes Sprungziel, ein Reiter nur, wenn es ihn gibt', () => {
  const B = makeBL().beta, k = bekannt();
  for (const e of B.LISTE) {
    const [tok, sub] = e.split(':');
    expect(k.tokens.has(tok), `Sprungziel ${tok}`).toBe(true);
    if (sub) expect((k.subs[tok] || []).includes(sub), `Reiter ${tok}:${sub} steht in SUBS`).toBe(true);
  }
});

test('Markup: feste Form leer, mit Rolle und Namen; Knopf-Form ein Button mit Frage als Namen; Texte maskiert', () => {
  const B = makeBL().beta;
  expect(B.html()).toBe('<span class="bl2-beta" role="img" aria-label="Beta"></span>');
  expect(B.knopfHtml()).toBe('<button type="button" class="bl2-beta is-btn" data-beta aria-label="Beta. Was heißt das?"></button>');
  expect(B.knopfHtml({ id: 'x"y' })).toContain('id="x&quot;y"');
  expect(B.zeileHtml()).toContain('Beta: noch in Arbeit');
  expect(B.legende()).toMatch(/^β Beta: noch in Arbeit\./);
});

test('Quelltext: die Klasse bl2-beta entsteht nur in core/22-beta.js, kein Modul schreibt das Symbol von Hand', () => {
  const treffer = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = dir + '/' + f.name;
      if (f.isDirectory()) walk(rel);
      else if (/\.(js|html)$/.test(f.name) && read(rel).includes('bl2-beta')) treffer.push(rel);
    }
  };
  for (const d of ['src/core', 'src/modules', 'src/shell', 'src/artifact']) if (fs.existsSync(path.join(ROOT, d))) walk(d);
  expect(treffer.sort()).toEqual(['src/core/22-beta.js']);
});

test('Texte: de und en vollständig, gleiche Schlüssel, keine leeren Werte', () => {
  const de = JSON.parse(read('src/i18n/parts/beta.de.json')), en = JSON.parse(read('src/i18n/parts/beta.en.json'));
  expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
  for (const k of ['beta.name', 'beta.frage', 'beta.titel', 'beta.text', 'beta.ok', 'beta.legende']) { expect(de[k], k).toBeTruthy(); expect(en[k], k).toBeTruthy(); }
  expect(de['beta.text']).toBe('Dieser Bereich ist noch in Arbeit. Funktionen können fehlen oder sich ändern. Deine Daten bleiben erhalten.');
});
