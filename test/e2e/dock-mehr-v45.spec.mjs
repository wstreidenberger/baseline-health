/* V4/V5 (22.11.2026): Jeder Dock-Platz zeigt seinen Namen (nicht nur der aktive). Der Knopf „Mehr“ oben rechts zeigt ein Menü-Symbol; die Initiale bleibt als Abzeichen. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

for (const w of [375, 320]) {
  test(`Dock bei ${w} px: alle Namen sichtbar und nicht abgeschnitten, Plätze mindestens 44 px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 760 });
    await page.goto('/index.html'); await page.waitForFunction(() => window.BL && BL.storeAdmin);
    await loadFixture(page); await page.waitForFunction(() => window.BL && BL.nav && BL.nav.current());
    await page.evaluate(() => BL.nav.go('ernaehrung')); await page.waitForTimeout(500);
    const r = await page.locator('#tabs .dk').evaluateAll((els) => els.map((b) => { const s = b.querySelector('span'), rb = b.getBoundingClientRect(), rs = s.getBoundingClientRect();
      return { t: s.textContent.trim(), w: rs.width, cut: s.scrollWidth > s.clientWidth + 1, bw: rb.width, bh: rb.height, inDock: rs.left >= rb.left - 1 && rs.right <= rb.right + 1 }; }));
    expect(r.map((x) => x.t)).toEqual(['Heute', 'Training', 'Körper', 'Ernährung', 'Coach']);
    for (const x of r) { expect(x.w, x.t).toBeGreaterThan(10); expect(x.cut, x.t).toBe(false); expect(x.inDock, x.t).toBe(true); expect(x.bw).toBeGreaterThanOrEqual(44); expect(x.bh).toBeGreaterThanOrEqual(44); }
    const dock = await page.locator('#tabs').boundingBox(); expect(dock.x).toBeGreaterThanOrEqual(0); expect(dock.x + dock.width).toBeLessThanOrEqual(w);
  });
}

test('Mehr-Knopf: Menü-Symbol, Initiale als Abzeichen, Name „Mehr“ für Screenreader', async ({ page }) => {
  await page.goto('/index.html'); await page.waitForFunction(() => window.BL && BL.storeAdmin);
  await loadFixture(page); await page.waitForFunction(() => window.BL && BL.nav && BL.nav.current());
  const b = page.locator('#ab-profil');
  await expect(b).toHaveAttribute('aria-label', 'Mehr');
  expect(await b.locator('svg').count()).toBe(1);
  await expect(b.locator('.ab-ini')).toHaveText('T');
  await b.click();
  expect(await page.evaluate(() => BL.nav.current())).toBe('profil');
});
