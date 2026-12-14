/* Plan 1.9, B2 „Blutwerte-Hub“: Reiter Werte · Altersuhren · Report (src/modules/bw, rp als Host data-panel-host="bw:report"; docs/PLAN-1.9-MENUE-B2.md Abschnitte 4 und 2 Nr. 6).
   Feste Uhr, synthetischer Beispiel-Export, kein Netzwerk. Bilder (nur mit BL_SHOTS=1): docs/integration-1.9/img/b2-blutwerte-<reiter>-<breite>.png */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const IMG = path.join(ROOT, 'docs/integration-1.9/img');
const NOW = '2026-11-04T12:00:00+01:00';
const TABS = ['werte', 'altersuhren', 'report'];

const bw = (page) => page.locator('#host-bw');
const rp = (page) => page.locator('#host-rp');
const tab = (page, k) => bw(page).locator('.seg[data-panels] button[data-panel-for="' + k + '"]');
const panel = (page, k) => bw(page).locator('[data-panel="' + k + '"]');
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const m = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, h: document.documentElement.scrollHeight }));

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (x) => { if (x.type() === 'error' && !/Failed to load resource/.test(x.text())) errors.push('console: ' + x.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  if (o.size) await page.setViewportSize({ width: o.size, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n && BL.i18n.isReady());
  if (o.fixture !== false) await loadFixture(page, { reload: false }); else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async (lang) => {
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.seg.bw'); localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); } catch (e) { /* egal */ }
  }, o.lang || null);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  await go(page, 'blutwerte');
  await expect(bw(page)).toBeVisible({ timeout: 15000 });
  await expect(tab(page, 'werte')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(900);
  return errors;
}

test.describe('Blutwerte-Hub (B2)', () => {
  test('H1 drei Reiter, Standard „Werte“, je Reiter der richtige Inhalt', async ({ page }) => {
    const errors = await start(page);
    await expect(bw(page).locator('.seg[data-panels] button')).toHaveText(['Werte', 'Altersuhren', 'Report']);
    for (const k of TABS) await expect(tab(page, k)).toHaveAttribute('aria-pressed', k === 'werte' ? 'true' : 'false');
    await expect(panel(page, 'werte')).toBeVisible();
    await expect(panel(page, 'werte').locator('#bwHead')).toBeVisible();
    await expect(panel(page, 'werte').locator('#list')).toBeVisible();
    await expect(panel(page, 'altersuhren')).toBeHidden();
    await expect(panel(page, 'report')).toBeHidden();
    await expect(rp(page)).toBeHidden();
    await tab(page, 'altersuhren').click();
    await expect(tab(page, 'altersuhren')).toHaveAttribute('aria-pressed', 'true');
    await expect(panel(page, 'werte')).toBeHidden();
    const card = bw(page).locator('#clocksCard');
    await expect(card).toBeVisible();
    await expect(card).toHaveJSProperty('tagName', 'SECTION');
    await expect(card.locator('#clocksSum')).toBeVisible();
    expect((await card.locator('#clocks').innerText()).trim().length, 'Altersuhren mit Inhalt').toBeGreaterThan(5);
    await expect(card.locator('#clocksSum')).not.toHaveText('–');
    await tab(page, 'report').click();
    await expect(panel(page, 'report')).toBeVisible();
    await expect(bw(page).locator('#csvRow')).toBeVisible();
    await expect(rp(page)).toBeVisible();
    await expect(rp(page).locator('#rpPresets')).toBeVisible();
    await expect(panel(page, 'altersuhren')).toBeHidden();
    await tab(page, 'werte').click();
    await expect(rp(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('H2 Token: blutwerte:altersuhren, :uhren, :report, :aniva wählen den Reiter', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'blutwerte', { sub: 'altersuhren' });
    await expect(tab(page, 'altersuhren')).toHaveAttribute('aria-pressed', 'true');
    await expect(bw(page).locator('#clocksCard')).toBeVisible();
    await go(page, 'blutwerte', { sub: 'report' });
    await expect(tab(page, 'report')).toHaveAttribute('aria-pressed', 'true');
    await expect(rp(page)).toBeVisible();
    await go(page, 'blutwerte', { sub: 'uhren' });
    await expect(tab(page, 'altersuhren')).toHaveAttribute('aria-pressed', 'true');
    await go(page, 'blutwerte', { sub: 'aniva' });
    await expect(tab(page, 'werte')).toHaveAttribute('aria-pressed', 'true');
    await expect(bw(page).locator('.sheet[role="dialog"] #aniva-go')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('H3 Report: Token „report“ zeigt rp allein (Titel Arzt-Report), „blutwerte:report“ im Hub (Titel Blutwerte), Hinweis im Hub kürzer', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'report');
    await expect(rp(page)).toBeVisible();
    await expect(bw(page)).toBeHidden();
    const volltext = (await rp(page).locator('#rpHint').innerText()).trim();
    const titel1 = (await page.locator('#brand').innerText()).trim();
    await go(page, 'blutwerte', { sub: 'report' });
    await expect(rp(page)).toBeVisible();
    await expect(bw(page)).toBeVisible();
    const kurz = (await rp(page).locator('#rpHint').innerText()).trim();
    const titel2 = (await page.locator('#brand').innerText()).trim();
    expect(kurz.length, 'Hinweis im Hub kürzer').toBeLessThan(volltext.length);
    expect(titel1).not.toBe(titel2);
    expect(titel2).toMatch(/Blutwerte/);
    expect(await rp(page).locator('h1,h2').count(), 'rp bringt keine eigene Seitenüberschrift mit').toBe(0);
    await go(page, 'report');
    expect((await rp(page).locator('#rpHint').innerText()).trim(), 'Token „report“ zeigt wieder den vollen Hinweis').toBe(volltext);
    expect(errors).toEqual([]);
  });

  test('H4 CSV: Zeile im Report-Reiter und „+“-Blatt schreiben dieselbe Datei', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'blutwerte', { sub: 'report' });
    const [d1] = await Promise.all([page.waitForEvent('download'), bw(page).locator('#csvRow').click()]);
    expect(d1.suggestedFilename()).toBe('blutwerte.csv');
    const t1 = fs.readFileSync(await d1.path(), 'utf8');
    await go(page, 'blutwerte', { sub: 'werte' });
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    const menu = bw(page).locator('.sheet .menu');
    await expect(menu).toContainText('Wert eintragen');
    await expect(menu).toContainText('Befund per Coach einlesen');
    await expect(menu).toContainText('Arzt-Report erstellen');
    const [d2] = await Promise.all([page.waitForEvent('download'), menu.getByRole('button', { name: 'CSV exportieren' }).click()]);
    const t2 = fs.readFileSync(await d2.path(), 'utf8');
    expect(t1.charCodeAt(0), 'BOM').toBe(0xFEFF);
    expect(t1.split('\n').length).toBeGreaterThan(5);
    expect(t2).toBe(t1);
    /* das verborgene Original bleibt */
    await expect(bw(page).locator('#csv')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('H5 „+“-Blatt unverändert: Wert eintragen, Befund per Coach, CSV, Arzt-Report (führt zu „report“)', async ({ page }) => {
    const errors = await start(page);
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    const menu = bw(page).locator('.sheet .menu');
    await expect(menu.locator('button')).toContainText(['Wert eintragen', 'Befund per Coach einlesen', 'CSV exportieren', 'Arzt-Report erstellen']);
    await menu.getByRole('button', { name: 'Arzt-Report erstellen' }).click();
    await expect(rp(page)).toBeVisible();
    await expect(bw(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('H6 Tastatur und Fokus: Pfeil-frei, Enter/Leertaste wählen, Fokus bleibt auf dem Reiter, Tippfläche ≥ 44 px', async ({ page }) => {
    const errors = await start(page);
    for (const k of TABS) { const b = await tab(page, k).boundingBox(); expect(b.height, k).toBeGreaterThanOrEqual(43.5); }
    await tab(page, 'altersuhren').focus();
    await page.keyboard.press('Enter');
    await expect(tab(page, 'altersuhren')).toHaveAttribute('aria-pressed', 'true');
    await expect(tab(page, 'altersuhren')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(tab(page, 'report')).toBeFocused();
    await page.keyboard.press('Space');
    await expect(tab(page, 'report')).toHaveAttribute('aria-pressed', 'true');
    await expect(tab(page, 'report')).toBeFocused();
    await expect(rp(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('H7 Englisch: Reiter „Values · Age clocks · Report“, CSV-Zeile übersetzt', async ({ page }) => {
    const errors = await start(page, { lang: 'en' });
    await expect(bw(page).locator('.seg[data-panels] button')).toHaveText(['Values', 'Age clocks', 'Report']);
    await tab(page, 'report').click();
    await expect(bw(page).locator('#csvRow')).toContainText('All values as a file');
    expect(await bw(page).locator('#csvRow').innerText()).not.toMatch(/Alle Werte/);
    expect((await rp(page).locator('#rpHint').innerText()), 'Hinweis englisch').not.toMatch(/Daten|Ärztin/);
    expect(errors).toEqual([]);
  });

  for (const w of [375, 320]) {
    test('H8 ' + w + ' px: kein Querscroll in allen drei Reitern (alle Gruppen offen), Bilder', async ({ page }) => {
      test.setTimeout(90000);
      const errors = await start(page, { size: w });
      await page.evaluate(() => { const r = BL.nav.root('bw'); const c = r.getElementById('bwShowEmpty'); if (c && !c.hidden) c.click(); r.querySelectorAll('#list details.grp').forEach((d) => { d.open = true; }); });
      for (const k of TABS) {
        await tab(page, k).click();
        await page.waitForTimeout(700);
        const x = await m(page);
        expect(x.sw, k + ' Querscroll').toBeLessThanOrEqual(x.iw);
        if (k === 'report') {
          const r = await rp(page).boundingBox(); expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(w + 0.5);
          const c = await bw(page).locator('#csvRow').boundingBox(); expect(c.height).toBeGreaterThanOrEqual(43.5); expect(c.y + c.height, 'CSV-Zeile steht über dem Report').toBeLessThanOrEqual(r.y + 1);
        }
        test.info().annotations.push({ type: 'Höhe ' + k + ' ' + w, description: String(x.h) });
        if (process.env.BL_SHOTS) { fs.mkdirSync(IMG, { recursive: true }); await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: path.join(IMG, 'b2-blutwerte-' + k + '-' + w + '.png'), fullPage: true }); }
      }
      expect(errors).toEqual([]);
    });
  }

  test('H9 leere Datenbank: Reiter und Altersuhren-Karte ohne Fehler', async ({ page }) => {
    const errors = await start(page, { fixture: false });
    await tab(page, 'altersuhren').click();
    await expect(bw(page).locator('#clocks')).toContainText('Noch keine Werte');
    await expect(bw(page).locator('#clocksSum')).toHaveText('–');
    await tab(page, 'report').click();
    await expect(rp(page)).toBeVisible();
    expect(errors).toEqual([]);
  });
});
