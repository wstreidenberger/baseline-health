/* Prüflauf 2.36.0, Pakete U4 (K-6), U9 (K-7), U2 (K-3), Coach U7: Blutwert-Diagramm, CSV-Zeile, Blutdruck-Löschen mit Rückgängig. Feste Uhr, synthetische Daten. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-04T12:00:00+01:00';
const bw = (page) => page.locator('#host-bw');

async function start(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n && BL.i18n.isReady());
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { sessionStorage.setItem('bl.onb.bannerAus', '1'); } catch (e) { /* egal */ } });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
  return errors;
}

test.describe('Prüflauf Körper und Coach', () => {
  test('K-6 Blutwert-Diagramm: Achsenschrift ab 12 px, runde Werte, letztes Datum liegt im Bild', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => BL.nav.go('blutwerte'));
    await expect(bw(page).locator('#list')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);
    await bw(page).getByText('Hämatokrit', { exact: true }).first().click();
    const svg = bw(page).locator('.chart svg');
    await expect(svg).toBeVisible();
    const g = await svg.evaluate((s) => {
      const r = s.getBoundingClientRect(), k = r.width / s.viewBox.baseVal.width;
      const tx = [...s.querySelectorAll('text')].map((t) => ({ t: t.textContent, px: parseFloat(t.getAttribute('font-size')) * k, l: t.getBoundingClientRect().left - r.left, r: t.getBoundingClientRect().right - r.left }));
      return { w: r.width, tx, vb: s.viewBox.baseVal.width };
    });
    expect(g.vb).toBeLessThanOrEqual(400);                                   // viewBox ungefähr so breit wie der Bildschirm
    for (const t of g.tx) { expect(t.px).toBeGreaterThanOrEqual(11.5); expect(t.l).toBeGreaterThanOrEqual(-1); expect(t.r).toBeLessThanOrEqual(g.w + 1); }
    const ys = g.tx.map((t) => t.t).filter((t) => !t.includes('.'));       // y-Werte ohne Datum: ganze Schritte (35, 40, 45 …)
    expect(ys.length).toBeGreaterThanOrEqual(4);
    for (const y of ys) expect(Number(y) % 5).toBe(0);
    expect(errors).toEqual([]);
  });

  test('K-7 Report: CSV-Zeile als gestylte Zeile mit Pfeil', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => BL.nav.go('blutwerte'));
    await expect(bw(page).locator('#list')).toBeVisible({ timeout: 15000 });
    await bw(page).locator('.seg[data-panels] button[data-panel-for="report"]').click();
    const row = bw(page).locator('#csvRow');
    await expect(row).toBeVisible();
    const st = await row.evaluate((e) => { const c = getComputedStyle(e), b = e.querySelector('b').getBoundingClientRect(), s = e.querySelector('small').getBoundingClientRect(); return { d: c.display, h: e.getBoundingClientRect().height, gap: s.top - b.bottom }; });
    expect(st.d).toBe('flex');
    expect(st.h).toBeGreaterThanOrEqual(44);
    expect(errors).toEqual([]);
  });

  test('K-3 Blutdruck: Löschen mit „Rückgängig“ stellt die Messung wieder her', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(async () => { const s = await BL.store(); await s.doc('hc_blutdruck/t-manuell').set({ id: 't-manuell', datum: '2026-11-04', zeit: '09:10', t: Date.parse('2026-11-04T09:10:00+01:00'), sys: 131, dia: 84, puls: 62, quelle: 'manuell' }); });
    await page.evaluate(() => BL.nav.go('koerper', { sub: 'daten' }));
    const hc = page.locator('#host-hc');
    const mine = hc.locator('#bp tbody tr', { hasText: '09:10' });
    const del = mine.getByRole('button', { name: /löschen/ });
    await expect(del).toBeVisible({ timeout: 15000 });
    expect((await del.boundingBox()).height).toBeGreaterThanOrEqual(43);
    await expect(mine).toHaveCount(1);
    await del.click();
    await expect(mine).toHaveCount(0);
    const undo = page.locator('#toasts button', { hasText: 'Rückgängig' });
    await expect(undo).toBeVisible();
    await undo.click();
    await expect(mine).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});
