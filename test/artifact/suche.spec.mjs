/* Artifact-Ziel: Suche (Plan 1.7, Paket A2). Der Index kennt weder Cloud noch Barcode (beides gibt es im Artifact nicht); Öffnen und ein Treffer funktionieren. */
import { test, expect } from '@playwright/test';
import { openArtifact, go } from './helpers.mjs';

const S = (page) => page.locator('#bl-search');
const titles = (page) => S(page).locator('.bls-row b').allInnerTexts();

test.describe('Artifact: Suche', () => {
  test('Index ohne Cloud-Bereich und ohne Barcode-Aktion', async ({ page }) => {
    const errors = await openArtifact(page);
    const idx = await page.evaluate(async () => (await BL.search.index()).map((e) => ({ id: e.id, title: e.title })));
    expect(idx.map((e) => e.id)).not.toContain('b:cloud');
    expect(idx.some((e) => /off-barcode/.test(e.id))).toBe(false);
    expect(idx.map((e) => e.id)).toContain('b:koerper');
    expect(idx.map((e) => e.id)).toContain('s:daten');
    expect(idx.map((e) => e.id)).toContain('b:pflege');   /* 1.8, P3 */
    expect(idx.find((e) => e.id === 'b:pflege').title).toBe('Haut & Pflege');
    expect(errors).toEqual([]);
  });

  test('Öffnen, suchen, Treffer „Daten & Sicherung“ öffnet die Einstellungsseite', async ({ page }) => {
    const errors = await openArtifact(page);
    await go(page, 'uebersicht');
    await page.evaluate(() => BL.search.open());
    await expect(S(page)).toBeVisible();
    await S(page).locator('.bls-in').fill('zurücksetzen');   // 1.9 (F-4): „export“ führt nur noch zu „Sicherung & Import“
    await page.waitForTimeout(400);
    expect(await titles(page)).toContain('Daten & Sicherung');
    await S(page).locator('.bls-row', { hasText: 'Daten & Sicherung' }).first().click();
    await expect(S(page)).toHaveCount(0);
    await page.waitForFunction(() => BL.nav.current() === 'einstellungen' && BL.nav.currentSub() === 'daten');
    await expect(page.locator('#host-st #stTitle')).toHaveText('Daten & Sicherung');
    expect(errors).toEqual([]);
  });
});
