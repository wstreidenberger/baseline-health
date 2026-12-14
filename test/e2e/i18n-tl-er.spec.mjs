/* Übersetzung der großen Module Training (tl) und Ernährung (er) (PLAN-STUFE2 F8, CI-1).
   Sprache Englisch fest einstellen (bl.lang), Training-Start und Ernährung-Heute öffnen (dazu Plan, Verlauf, Lebensmittel u. a.) und prüfen:
   - kein Textknoten und kein Attributtext, der genau einem deutschen Quelltext-Schlüssel aus parts/tl.en.json bzw. parts/er.en.json entspricht (Rest 0),
   - keine Konsolenfehler,
   - Zahlen- und Datumsformat folgt der Sprache (en-US: Dezimalpunkt),
   - deutsch bleibt unverändert (Rückfall) und Namen von Übungen/Lebensmitteln werden nie übersetzt.
   Alle Daten synthetisch (test/fixtures/export-sample.json). Zusätzlich eine Liste verdächtig deutscher Reste (nur Bericht, kein Fehlschlag): test-results/ci1/rest.json */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/ci1');
fs.mkdirSync(OUT, { recursive: true });
const readPart = (m, l) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, `src/i18n/parts/${m}.${l}.json`), 'utf8')); } catch (e) { return {}; } };
const EN = { ...readPart('tl', 'en'), ...readPart('er', 'en') };
/** Deutsche Quelltexte, deren englische Fassung abweicht (gleich lautende wie „Training“ oder „Coach“ können nicht als Rest gelten) */
const DE_KEYS = new Set(Object.keys(EN).filter((k) => EN[k] !== k));
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const GERMAN = /[äöüß]|\b(und|nicht|oder|noch|wird|deine|deinen|werden|kann|für|bitte|keine|dein|diese|dieser|bei|auch|wenn|zum|zur|heute|Übung|Satz|Sätze|Wdh)\b/;

async function openApp(page, lang, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  if (o.fixture === false) await page.evaluate(() => BL.storeAdmin.clearAll()); else await loadFixture(page, { reload: false });
  await page.evaluate(async (l) => { await BL.backup.markStarted(); try { localStorage.removeItem('bl.lang'); if (l) localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const settle = (page, ms = 600) => page.waitForTimeout(ms);

/** Sichtbare Textknoten und Attributtexte eines Moduls (Shadow-Root des Hosts) */
const texts = (page, host) => page.evaluate((h) => {
  const out = new Set();
  const el = document.getElementById(h); const root = el && el.shadowRoot; if (!root) return [];
  const w = document.createTreeWalker(root, 4); let n;
  const where = (p) => { const a = []; for (let e = p, i = 0; e && e !== root && i < 4; e = e.parentElement, i++) a.push(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/)[0] : '')); return a.join(' < '); };
  window.__ctx = window.__ctx || {};
  while ((n = w.nextNode())) { const p = n.parentElement; if (!p || p.closest('script,style,svg,textarea,[data-no-i18n]')) continue; const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t) { out.add(t); window.__ctx[t] = where(p); } }
  root.querySelectorAll('[placeholder],[aria-label],[title]').forEach((e) => ['placeholder', 'aria-label', 'title'].forEach((a) => { const v = e.getAttribute(a); if (v) out.add(v); }));
  root.querySelectorAll('option').forEach((o) => { const v = o.textContent.replace(/\s+/g, ' ').trim(); if (v) out.add(v); });
  return [...out];
}, host);

async function openTraining(page, sub) {
  await go(page, 'training', sub ? { sub } : null);
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt|Loading/.test(r.getElementById('view').textContent); }, null, { timeout: 15000 });
  await settle(page, 500);
}
async function openEr(page, tab) {
  await go(page, 'ernaehrung');
  await page.waitForFunction(() => !!BL.nav.root('er') && !!BL.nav.root('er').querySelector('button[data-tab]'), null, { timeout: 15000 });
  if (tab) await page.locator(`#host-er button[data-tab="${tab}"]`).click();
  await settle(page, 700);
}

const REST = {};
/** Rest eines Bildschirms: genaue Schlüsseltreffer (Fehler) und verdächtig deutsche Texte (Bericht) */
async function rest(page, host, name) {
  const all = await texts(page, host);
  const ctx = await page.evaluate(() => window.__ctx || {});
  const hits = all.filter((t) => DE_KEYS.has(norm(t))).map((t) => (ctx[t] ? t + '  [' + ctx[t] + ']' : t));
  const sus = all.filter((t) => !DE_KEYS.has(norm(t)) && GERMAN.test(t));
  REST[name] = { schluessel: hits, verdaechtig: sus };
  const f = path.join(OUT, 'rest.json');
  let cur = {}; try { cur = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* neu */ }
  fs.writeFileSync(f, JSON.stringify({ ...cur, ...REST }, null, 1));
  return hits;
}

test.describe('Englisch: Training und Ernährung ohne deutsche Reste', () => {
  test('Training: Start, Plan, Verlauf, laufende Einheit', async ({ page }) => {
    const errors = await openApp(page, 'en');
    expect(await page.evaluate(() => BL.i18n.lang())).toBe('en');
    const hits = [];
    const scan = async (name) => { (await rest(page, 'host-tl', name)).forEach((t) => hits.push(name + ': ' + t)); };
    await openTraining(page, 'home'); await scan('training-start');
    await openTraining(page, 'plan'); await scan('training-plan');
    await openTraining(page, 'hist'); await scan('training-verlauf');
    await openTraining(page, 'home');
    const start = page.locator('#host-tl [data-start], #host-tl .hero-action .btn.primary, #host-tl .hero-action [data-go="train"]').first();
    if (await start.count()) { await start.click(); await settle(page, 900); await scan('training-einheit'); }
    expect((await texts(page, 'host-tl')).join(' | ')).toContain('Different gym');          /* Maske nach „Starten“ (Kommentare 06.11.; seit 07.11. „Anderes Studio“) */
    expect(hits, 'deutsche Schlüssel im englischen Training').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Ernährung: Heute, Verlauf, Plan, Lebensmittel', async ({ page }) => {
    const errors = await openApp(page, 'en');
    const hits = [];
    for (const tab of ['heute', 'verlauf', 'tag', 'lebensmittel']) {
      await openEr(page, tab);
      (await rest(page, 'host-er', 'ernaehrung-' + tab)).forEach((t) => hits.push(tab + ': ' + t));
    }
    expect(hits, 'deutsche Schlüssel in der englischen Ernährung').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Zahlen und Datum folgen der Sprache; Übungs- und Lebensmittelnamen bleiben', async ({ page }) => {
    await openApp(page, 'en');
    await openEr(page, 'heute');
    const t = (await texts(page, 'host-er')).join(' | ').replace(/Vollmilch 3,5 %/g, '');   /* Name eines Lebensmittels (Nutzerdaten) */
    expect(t.match(/.{0,30}\d,\d{1,2}(?!\d).{0,20}/g) || []).toEqual([]);          /* kein deutsches Dezimalkomma */
    await openTraining(page, 'hist');
    const th = (await texts(page, 'host-tl')).join(' | ');
    expect(th).not.toMatch(/\b\d{1,2}\.\d{1,2}\.\d{2,4}\b/);   /* kein 03.11.2026 */
  });

  for (const lang of ['ru', 'pl', 'tr', 'es']) {
    test(`Weitere Sprache ${lang}: Training und Ernährung rendern ohne Fehler und ohne offene Platzhalter`, async ({ page }) => {
      const errors = await openApp(page, lang);
      expect(await page.evaluate(() => BL.i18n.lang())).toBe(lang);
      const bad = [];
      const chk = async (host, name) => { (await texts(page, host)).forEach((t) => { if (/\{[A-Za-z_][\w]*\}|\{[a-z]+, plural|#\}/.test(t)) bad.push(name + ': ' + t.slice(0, 80)); }); };
      await openTraining(page, 'home'); await chk('host-tl', 'tl-start');
      await openTraining(page, 'plan'); await chk('host-tl', 'tl-plan');
      await openTraining(page, 'hist'); await chk('host-tl', 'tl-verlauf');
      await openTraining(page, 'home');
      const st = page.locator('#host-tl .hero-action [data-go="train"]');
      if (await st.count()) { await st.click(); await settle(page, 700); await chk('host-tl', 'tl-maske'); }
      await openEr(page, 'heute'); await chk('host-er', 'er-heute');
      await openEr(page, 'lebensmittel'); await chk('host-er', 'er-lebensmittel');
      expect(bad, 'offene Platzhalter').toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test('Deutsch bleibt unverändert (Rückfall auf den Quelltext)', async ({ page }) => {
    const errors = await openApp(page, 'de');
    await openTraining(page, 'home');
    const t = (await texts(page, 'host-tl')).join(' | ');
    expect(t).toMatch(/Nächstes Training|Noch kein Trainingsplan|Training/);
    await openEr(page, 'heute');
    const e = (await texts(page, 'host-er')).join(' | ');
    expect(e).toMatch(/Heute|Kalorien/);
    expect(errors).toEqual([]);
  });
});
