/* Übersetzung von Körper (pz), Blutwerte (bw) und Health-Daten (hc) (T2).
   Sprache Englisch bzw. Polnisch fest einstellen (bl.lang), Körper (alle Segmente samt Info-Blättern), Blutwerte (Marker, Eintragen, Bluttest, Altersuhren)
   und Health-Daten (Menü, Blättern) öffnen und prüfen:
   - kein Textknoten, Attributtext oder Optionstext, der genau einem deutschen Quelltext-Schlüssel aus parts/{pz,bw,hc}.<lang>.json entspricht (Rest 0),
   - keine Konsolenfehler,
   - Liste verdächtig deutscher Reste (Bericht, kein Fehlschlag): test-results/t2/rest.json (Datenwerte wie Markernamen sind dabei erlaubt).
   Alle Daten synthetisch (test/fixtures/export-sample.json), kein Netzwerk.
   Optional (nur mit BL_REAL_EXPORT): echter Export lädt, die drei Ansichten rendern ohne Fehler. Es werden weder Werte noch Texte ausgegeben oder gespeichert. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/t2');
fs.mkdirSync(OUT, { recursive: true });
const readPart = (m, l) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, `src/i18n/parts/${m}.${l}.json`), 'utf8')); } catch (e) { return {}; } };
const NS_KEY = /^[a-z][a-z0-9_]*(\.[A-Za-z0-9_\-]+)+$/;
const norm = (s) => s.replace(/\s+/g, ' ').trim();
/** Deutsche Quelltexte dieser drei Module, deren Übersetzung in der Sprache abweicht */
const deKeysFor = (lang) => {
  const T = {};
  for (const m of ['pz', 'bw', 'hc']) Object.assign(T, readPart(m, lang));
  return new Set(Object.keys(T).filter((k) => !NS_KEY.test(k) && T[k] !== k).map(norm));
};
const GERMAN = /[äöüß]|\b(und|nicht|oder|noch|wird|deine|deinen|werden|kann|für|bitte|keine|dein|diese|dieser|bei|auch|wenn|zum|zur|heute|Eintrag|Einträge|Nacht|Nächte|Tage|Tag|Schlaf|Puls|Wert|Werte|Blutdruck|Abruf|Messung|Messungen)\b/;

async function openApp(page, lang, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  if (o.data) await page.evaluate(async (d) => { await BL.storeAdmin.ready(); await BL.backup.importJSON(d, { modus: 'ersetzen' }); }, o.data);
  else await loadFixture(page, { reload: false });
  await page.evaluate(async (l) => { await BL.backup.markStarted(); try { localStorage.removeItem('bl.lang'); if (l) localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const settle = (page, ms = 500) => page.waitForTimeout(ms);

/** Sichtbare Textknoten, Attributtexte und Optionstexte des Moduls (Shadow-Root des Hosts) sowie geöffneter Blätter */
const texts = (page, host) => page.evaluate((h) => {
  const out = new Set();
  const roots = [];
  const el = document.getElementById(h); if (el && el.shadowRoot) roots.push(el.shadowRoot);
  document.querySelectorAll('.sheet, [role="dialog"], .toast').forEach((d) => roots.push(d));
  for (const root of roots) {
    const w = document.createTreeWalker(root, 4); let n;
    while ((n = w.nextNode())) {
      const p = n.parentElement; if (!p || p.closest('script,style,svg,textarea,[data-no-i18n]')) continue;
      const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t) out.add(t);
    }
    root.querySelectorAll('[placeholder],[aria-label],[title],[alt],[data-title],[data-sheet-title]').forEach((e) => ['placeholder', 'aria-label', 'title', 'alt', 'data-title', 'data-sheet-title'].forEach((a) => { const v = e.getAttribute(a); if (v) out.add(v.replace(/\s+/g, ' ').trim()); }));
  }
  return [...out];
}, host);

const ALL = {};
test.beforeEach(() => { for (const k of Object.keys(ALL)) delete ALL[k]; });
const add = (name, list) => { ALL[name] = [...new Set([...(ALL[name] || []), ...list])]; };
const closeSheets = async (page) => { await page.keyboard.press('Escape'); await settle(page, 250); };

/** Alle Blätter eines Moduls öffnen: erst Knöpfe mit data-sheet bzw. data-info, jeweils Texte lesen */
async function sweep(page, host, name, sel) {
  const n = await page.locator(`#${host} ${sel}`).count();
  for (let i = 0; i < n; i++) {
    const b = page.locator(`#${host} ${sel}`).nth(i);
    if (!(await b.isVisible().catch(() => false))) continue;
    await b.click({ timeout: 3000 }).catch(() => {});
    await settle(page, 300);
    add(name, await texts(page, host));
    await closeSheets(page);
  }
}
const openAllDetails = (page, host) => page.evaluate((h) => { const r = document.getElementById(h).shadowRoot; r.querySelectorAll('details').forEach((d) => { d.open = true; }); }, host);

async function walkScreens(page, lang) {
  // Körper: alle Segmente samt Info-Blättern
  for (const sub of ['erholung', 'schlaf', 'zonen', 'daten']) {
    await go(page, 'koerper', { sub }); await settle(page, 700);
    await openAllDetails(page, 'host-pz');
    add('pz.' + sub, await texts(page, 'host-pz'));
    await sweep(page, 'host-pz', 'pz.' + sub, '[data-info]');
  }
  // Schlaf: eine Nacht antippen (Balken) und Diagramm-Tooltips
  await go(page, 'koerper', { sub: 'schlaf' }); await settle(page, 600);
  const bar = page.locator('#host-pz #schlaf svg rect, #host-pz #schlaf svg path').first();
  if (await bar.count()) { await bar.hover({ force: true, timeout: 2000 }).catch(() => {}); await settle(page, 200); add('pz.schlaf', await texts(page, 'host-pz')); }
  // Blutwerte
  await go(page, 'blutwerte'); await settle(page, 700);
  await openAllDetails(page, 'host-bw');
  await page.locator('#host-bw #bwShowEmpty').click({ timeout: 2000 }).catch(() => {});
  await settle(page, 300);
  add('bw', await texts(page, 'host-bw'));
  await sweep(page, 'host-bw', 'bw', '[data-sheet]');
  await sweep(page, 'host-bw', 'bw', '#bwAdd');
  const rows = page.locator('#host-bw #list button');
  for (let i = 0; i < Math.min(3, await rows.count()); i++) {
    await rows.nth(i).click({ timeout: 2000 }).catch(() => {}); await settle(page, 300);
    add('bw', await texts(page, 'host-bw')); await closeSheets(page);
  }
  // Health-Daten
  await go(page, 'abruf'); await settle(page, 700);
  await openAllDetails(page, 'host-hc');
  add('hc', await texts(page, 'host-hc'));
  await sweep(page, 'host-hc', 'hc', '[data-sheet]');
  await sweep(page, 'host-hc', 'hc', 'details > summary');
  add('hc', await texts(page, 'host-hc'));
}

for (const lang of ['en', 'pl']) {
  test(`Körper, Blutwerte, Health-Daten in ${lang}: kein deutscher Rest`, async ({ page }) => {
    test.setTimeout(240000);
    const errors = await openApp(page, lang);
    expect(await page.evaluate(() => BL.i18n.lang())).toBe(lang);
    await walkScreens(page, lang);
    const DE = deKeysFor(lang);
    let hits = 0, sus = 0; const out = {};
    for (const [name, list] of Object.entries(ALL)) {
      const h = list.filter((t) => DE.has(norm(t)));
      const s = list.filter((t) => !DE.has(norm(t)) && GERMAN.test(t));
      hits += h.length; sus += s.length; out[name] = { n: list.length, schluessel: h, verdaechtig: s };
    }
    const f = path.join(OUT, 'rest.json');
    let cur = {}; try { cur = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* neu */ }
    fs.writeFileSync(f, JSON.stringify({ ...cur, [lang]: out }, null, 1));
    console.log(`T2 ${lang}: Schlüsseltreffer ${hits}, verdächtig ${sus}, Texte ${Object.values(ALL).reduce((a, l) => a + l.length, 0)}`);
    expect(hits, 'deutsche Quelltexte in der Oberfläche: ' + JSON.stringify(out, null, 1).slice(0, 3000)).toBe(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
}

test('Deutsche Oberfläche unverändert: alle drei Ansichten rendern ohne Fehler', async ({ page }) => {
  test.setTimeout(180000);
  const errors = await openApp(page, 'de');
  await walkScreens(page, 'de');
  const all = Object.values(ALL).flat();
  expect(all.length).toBeGreaterThan(100);
  expect(errors, 'Konsolenfehler').toEqual([]);
});

test('Echter Export (optional, nur BL_REAL_EXPORT): Ansichten rendern ohne Fehler', async ({ page }) => {
  test.skip(!process.env.BL_REAL_EXPORT, 'BL_REAL_EXPORT nicht gesetzt');
  test.setTimeout(240000);
  const data = JSON.parse(fs.readFileSync(process.env.BL_REAL_EXPORT, 'utf8'));
  for (const lang of ['en', 'pl']) {
    for (const k of Object.keys(ALL)) delete ALL[k];
    const errors = await openApp(page, lang, { data });
    await walkScreens(page, lang);
    expect(errors, 'Konsolenfehler (' + lang + ')').toEqual([]);
  }
  console.log('T2 echter Export: rendert ohne Fehler');
});
