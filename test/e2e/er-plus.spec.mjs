/* Paket B3 (Plan 1.9, Abschnitt 5): „+“ der Ernährung (Schnell, Tag, Lebensmittel, Einkauf oder Bon, Barcode nur App), Quellen-Blatt für den Einkauf,
   Zeile „Ernährungsprofil“ im Reiter Plan (Slot ernaehrung:plan:rows), Nährstoff-Check bleibt in Plan und Heute, Training ohne Zahnrad.
   Bilder nach docs/integration-1.9/img/ (nur mit BL_SHOTS=1). Daten: nur das synthetische Beispiel. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const IMG = path.join(ROOT, 'docs/integration-1.9/img');
const settle = (page, ms = 900) => page.waitForTimeout(ms);
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);

async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  if (o.fixture) await loadFixture(page, { reload: false }); else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await settle(page, 700);
  return errors;
}
async function openEr(page, sub) {
  await go(page, 'ernaehrung', sub ? { sub } : null);
  await page.waitForSelector('#host-er #hdToday', { state: 'attached' });
  await settle(page, 1200);
}
const plus = (page) => page.locator('#appbar-action button').first();
/* Im Web-Build trägt 47-receipt.js „KI-Sitzung“ und „Bon-PDF“ in den Quellen-Slot ein; für die Fälle „ohne weitere Quelle“ (Artifact) werden sie abgeschaltet (gleiche id ersetzt den Eintrag) */
const ohneQuellen = (page) => page.evaluate(() => { window.__off = ['rcpt-ki', 'rcpt-pdf'].map((id) => BL.ui.ext.add('ernaehrung:einkauf:quellen', { id, when: () => false, onTap: () => {} })); });
const menu = (page) => page.locator('#host-er .sheet .menu');
const noScroll = async (page, name) => {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect.soft(r.sw, `Querscroll in ${name} (scrollWidth ${r.sw} > ${r.iw})`).toBeLessThanOrEqual(r.iw);
};
const shot = async (page, name) => { if (!process.env.BL_SHOTS) return; fs.mkdirSync(IMG, { recursive: true }); await settle(page, 500); await page.screenshot({ path: path.join(IMG, name + '.png'), fullPage: false }); };
async function scanTouch(page) {
  return page.evaluate(() => {
    const bad = [];
    const sel = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab]';
    const roots = [document];
    document.querySelectorAll('.host').forEach((h) => { if (h.shadowRoot && !h.hidden) roots.push(h.shadowRoot); });
    roots.forEach((root) => root.querySelectorAll(sel).forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (el.closest('[hidden]') || el.closest('[data-off]')) return;
      if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')) return;
      if (el.tagName === 'A' && cs.display === 'inline' && el.parentElement && el.parentElement.textContent.trim() !== el.textContent.trim()) return;
      let w = r.width, h = r.height;
      const ps = getComputedStyle(el, '::after');
      if (ps.content !== 'none' && ps.position === 'absolute') { w = Math.max(w, parseFloat(ps.width) || 0); h = Math.max(h, parseFloat(ps.height) || 0); }
      if (w < 43.5 || h < 43.5) bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ')[0]} ${Math.round(w)}x${Math.round(h)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
    }));
    return bad.slice(0, 40);
  });
}

const contrastSweep = (page) => page.evaluate(() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const L = (c) => { const k = [c.r, c.g, c.b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
  const paper = { r: 15, g: 20, b: 27, a: 1 };
  const parentOf = (el) => el.parentElement || (el.getRootNode() && el.getRootNode().host) || null;
  const bgOf = (el) => { const stack = []; let n = el; while (n) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } n = parentOf(n); } let acc = paper; for (let i = stack.length - 1; i >= 0; i--) acc = over(stack[i], acc); return acc; };
  const out = [], seen = new Set();
  const scan = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let t; const els = new Set();
    while ((t = w.nextNode())) { if (t.nodeValue.trim() && t.parentElement && !['SCRIPT', 'STYLE', 'OPTION'].includes(t.parentElement.tagName)) els.add(t.parentElement); }
    root.querySelectorAll('*').forEach((el) => { if (el.shadowRoot) scan(el.shadowRoot); });
    els.forEach((el) => {
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
      if (el.closest('[hidden]') || el.closest('[data-off]') || el.closest('.sprite') || el.closest('.host[hidden]')) return;
      if (el.closest('svg')) return;   /* Diagrammbeschriftung wird in den Modul-Tests über die Tokens geprüft */
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
      if (el.disabled || el.closest(':disabled')) return;
      const bg = bgOf(el); let fg = parse(cs.color); if (!fg) return; fg = over(fg, bg);
      const l1 = L(fg), l2 = L(bg), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      const px = parseFloat(cs.fontSize), big = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
      if (ratio < (big ? 3 : 4.5)) { const key = `${el.tagName}.${String(el.className).split(' ')[0]}|${cs.color}`; if (!seen.has(key)) { seen.add(key); out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${el.textContent.trim().slice(0, 26)}" ${ratio.toFixed(2)}`); } }
    });
  };
  scan(document.body); return out;
});


test.describe('B3 Ernährung „+“', () => {
  test('Web: vier Einträge in fester Reihenfolge, kein Barcode, kein „Einkauf per Coach einlesen“ mehr', async ({ page }) => {
    const errors = await openApp(page, { fixture: true });
    await openEr(page);
    await plus(page).click();
    const t = await menu(page).locator('button').allTextContents();
    expect(t.map((x) => x.trim())).toEqual(['Code scannen', 'Essens-Codes', 'Schnell erfassen', 'Tag erfassen', 'Lebensmittel anlegen', 'Einkauf oder Bon einlesen']);   /* Essens-Codes: oben (Plan Q6) */
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('App-Simulation: fünf Einträge, Barcode zuletzt; Reihenfolge nach order', async ({ page }) => {
    const errors = await openApp(page, { fixture: true });
    await openEr(page);
    await page.evaluate(() => { window.__rm = BL.ui.ext.add('ernaehrung:plus', { id: 'off-barcode', order: 65, icon: 'plus', label: 'Produkt per Barcode (Open Food Facts)', onTap: () => { window.__bc = 1; } }); });
    await plus(page).click();
    const t = (await menu(page).locator('button').allTextContents()).map((x) => x.trim());
    expect(t).toEqual(['Code scannen', 'Essens-Codes', 'Schnell erfassen', 'Tag erfassen', 'Lebensmittel anlegen', 'Einkauf oder Bon einlesen', 'Produkt per Barcode (Open Food Facts)']);
    await shot(page, 'b3-plus-' + (await page.viewportSize()).width);
    await page.evaluate(() => window.__rm());
    expect(errors).toEqual([]);
  });

  test('Ohne weitere Quelle öffnet „Einkauf oder Bon einlesen“ den Coach-Weg direkt (Prompt unverändert)', async ({ page }) => {
    const errors = await openApp(page, { fixture: true });
    await openEr(page);
    await ohneQuellen(page);
    await page.evaluate(() => { window.__k = null; BL.handoff = Object.assign(BL.handoff || {}, { importOrCoach: (kind, cb) => { window.__k = kind; window.__cb = cb; } }); });
    await plus(page).click();
    await menu(page).getByRole('button', { name: 'Einkauf oder Bon einlesen' }).click();
    await expect(page.locator('#host-er .sheet')).toHaveCount(0);
    expect(await page.evaluate(() => window.__k)).toBe('einkaeufe');
    await page.evaluate(() => window.__cb());
    await page.waitForFunction(() => BL.nav.current() === 'coach');
    expect(errors).toEqual([]);
  });

  test('Quellen-Blatt (Web-Build): Coach, KI-Sitzung und Bon-PDF aus ernaehrung:einkauf:quellen; Tastatur, Escape gibt den Fokus zurück', async ({ page }) => {
    const errors = await openApp(page, { fixture: true });
    await openEr(page);
    await page.evaluate(() => { window.__rm = BL.ui.ext.add('ernaehrung:einkauf:quellen', { id: 'rcpt-pdf', order: 61, icon: 'import', label: 'Bon-PDF einlesen', onTap: () => { window.__pdf = 1; } }); });
    await plus(page).click();
    await menu(page).getByRole('button', { name: 'Einkauf oder Bon einlesen' }).click();
    const sheet = page.locator('#host-er .sheet');
    await expect(sheet.locator('h2')).toHaveText('Quelle wählen');
    const t = (await sheet.locator('.menu button').allTextContents()).map((x) => x.trim());
    expect(t).toEqual(['Foto über den Coach', 'Einkauf per KI-Sitzung erfassen', 'Bon-PDF einlesen']);
    await shot(page, 'b3-quellen-' + (await page.viewportSize()).width);
    await page.keyboard.press('Escape');
    await settle(page, 400);
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => window.__pdf)).toBeUndefined();
    await expect(plus(page)).toBeFocused();
    // Tastatur: + öffnen, Einkauf, zweites Blatt, Bon-PDF per Enter
    await plus(page).press('Enter');
    await menu(page).getByRole('button', { name: 'Einkauf oder Bon einlesen' }).focus();
    await page.keyboard.press('Enter');
    await expect(sheet.locator('h2')).toHaveText('Quelle wählen');
    await sheet.getByRole('button', { name: 'Bon-PDF einlesen' }).focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.__pdf)).toBe(1);
    await page.evaluate(() => window.__rm());
    expect(errors).toEqual([]);
  });

  test('Eintrag mit when() = false erscheint nicht im Quellen-Blatt; bleibt nur der Coach, öffnet er direkt', async ({ page }) => {
    await openApp(page, { fixture: true });
    await openEr(page);
    await ohneQuellen(page);
    await page.evaluate(() => { window.__k = null; BL.handoff = Object.assign(BL.handoff || {}, { importOrCoach: (kind) => { window.__k = kind; } }); window.__rm = BL.ui.ext.add('ernaehrung:einkauf:quellen', { id: 'test-aus', label: 'Aus', when: () => false, onTap: () => {} }); });
    await plus(page).click();
    await menu(page).getByRole('button', { name: 'Einkauf oder Bon einlesen' }).click();
    await expect(page.locator('#host-er .sheet')).toHaveCount(0);
    expect(await page.evaluate(() => window.__k)).toBe('einkaeufe');
    await page.evaluate(() => window.__rm());
  });
});

test.describe('B3 Reiter Plan', () => {
  test('Zeile „Ernährungsprofil“ oben im Plan; leer: „noch nicht ausgefüllt“; Tap öffnet den Bereich', async ({ page }) => {
    const errors = await openApp(page, { fixture: true });
    await page.evaluate(async () => { await (await BL.store()).doc('config/ernaehrungsprofil').delete(); });
    await openEr(page, 'plan');
    const row = page.locator('#host-er #planExt [data-ext="ernaehrungsprofil"] .row');
    await expect(row).toBeVisible();
    await expect(row).toContainText('Ernährungsprofil');
    await expect(row).toContainText('noch nicht ausgefüllt');
    expect(await page.evaluate(() => { const p = document.querySelector('#host-er'); const r = p.shadowRoot || p; const px = r.querySelector('#planExt'); return px && px.nextElementSibling ? px.nextElementSibling.id : null; })).toBe('tagProps');
    await row.click();
    await page.waitForFunction(() => BL.nav.current() === 'ernaehrungsprofil');
    expect(errors).toEqual([]);
  });

  test('Zeile zeigt die Ernährungsform, sobald ein Profil existiert', async ({ page }) => {
    await openApp(page, { fixture: true });
    await page.evaluate(async () => { await (await BL.store()).doc('config/ernaehrungsprofil').set({ v: 1, form: 'vegan', konzepte: [] }); BL.emit('ernaehrungsprofil', {}); });
    await openEr(page, 'plan');
    const row = page.locator('#host-er #planExt [data-ext="ernaehrungsprofil"] .row');
    await expect(row).toContainText('Ernährungsprofil · Vegan');
    await expect(row).toContainText('Fragebogen ansehen oder ändern');
  });

  test('Nährstoff-Check wandert wie bisher: in Plan unter #tagMeters, in Heute vor #hdRows; nicht doppelt', async ({ page }) => {
    await openApp(page, { fixture: true });
    await openEr(page, 'plan');
    const where = () => page.evaluate(() => { const r = document.querySelector('#host-er'); const root = r.shadowRoot || r; const c = root.querySelectorAll('#hdCheck'); return { n: c.length, panel: c[0] && c[0].closest('section.panel').id }; });
    expect(await where()).toEqual({ n: 1, panel: 'panel-tag' });
    await page.locator('#host-er nav.tabs button[data-tab="heute"]').click();
    expect(await where()).toEqual({ n: 1, panel: 'panel-heute' });
  });

  test('Plan-Reiter bei 375 und 320 px: kein Querscroll, Tippflächen >= 44 px, Kontrast >= 4,5:1', async ({ page }) => {
    for (const w of [375, 320]) {
      await openApp(page, { fixture: true, size: [w] });
      await openEr(page, 'plan');
      await noScroll(page, 'Plan ' + w);
      expect(await scanTouch(page), 'Tippflächen ' + w).toEqual([]);
      expect(await contrastSweep(page), 'Kontrast ' + w).toEqual([]);
      await shot(page, 'b3-plan-' + w);
      await plus(page).click();
      await shot(page, 'b3-plus-web-' + w);
      await noScroll(page, '+ ' + w);
      expect(await scanTouch(page), '+ Tippflächen ' + w).toEqual([]);
      expect(await contrastSweep(page), '+ Kontrast ' + w).toEqual([]);
      await page.keyboard.press('Escape');
    }
  });

  test('Quellen-Blatt bei 320 px: kein Querscroll, Tippflächen und Kontrast', async ({ page }) => {
    await openApp(page, { fixture: true, size: [320] });
    await openEr(page);
    await plus(page).click();
    await menu(page).getByRole('button', { name: 'Einkauf oder Bon einlesen' }).click();
    await expect(page.locator('#host-er .sheet h2')).toHaveText('Quelle wählen');
    await noScroll(page, 'Quellen 320');
    expect(await scanTouch(page)).toEqual([]);
    expect(await contrastSweep(page)).toEqual([]);
    await shot(page, 'b3-quellen-320');
  });

  test('Englisch: neue Texte sind übersetzt', async ({ page }) => {
    await openApp(page, { fixture: true });
    await page.evaluate(async () => { await BL.config.save({ lang: 'en' }); });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.ui); await settle(page, 1200);
    await openEr(page, 'plan');
    await expect(page.locator('#host-er #planExt [data-ext="ernaehrungsprofil"] .row')).toContainText('Nutrition profile');
    await plus(page).click();
    await expect(menu(page)).toContainText('Import purchase or receipt');
  });
});

test.describe('B3 Training ohne Zahnrad', () => {
  test('kein #gear; der Reiter „Plan“ erreicht den Plan', async ({ page }) => {
    const errors = await openApp(page, { fixture: true });
    await go(page, 'training');
    await page.waitForFunction(() => BL.nav.root('tl') && BL.nav.root('tl').querySelector('#hnav'));
    await settle(page, 800);
    expect(await page.evaluate(() => BL.nav.root('tl').querySelector('#gear'))).toBeNull();
    await page.evaluate(() => BL.nav.root('tl').querySelector('[data-nav="plan"]').click());
    await expect.poll(() => page.evaluate(() => BL.nav.root('tl').querySelector('[data-nav="plan"]').getAttribute('aria-pressed'))).toBe('true');
    expect(errors).toEqual([]);
  });
});
