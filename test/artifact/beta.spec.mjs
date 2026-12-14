/* Artifact-Ziel: Beta-Marke (docs/PLAN-BETA-MARKE.md, 2.6.2). Der Artifact-Build nimmt core/22-beta.js und beta.<lang>.json mit:
   Marke in der App-Bar auf Pflege, Hinweis-Blatt öffnet und schließt, Marke an der Zeile in „Mehr“, keine Schreibvorgänge am simulierten Server. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import { openArtifact, writes, clearWrites } from './helpers.mjs';

test.describe('Artifact: Beta-Marke', () => {
  test('Kern im Build, Marke in der App-Bar auf Pflege, Blatt öffnet und schließt, nichts geschrieben; Marke in Mehr', async ({ page }) => {
    const errors = await openArtifact(page, { seed: null, clock: '2026-11-04T10:00:00+01:00' });
    expect(await page.evaluate(() => [typeof BL.beta, BL.beta && BL.beta.liste().join(',')])).toEqual(['object', 'pflege,eeg,koerpermasse:dexa']);
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await expect(page.locator('#brand-beta')).toHaveCount(0);
    await page.evaluate(() => BL.nav.go('pflege'));
    await expect(page.locator('#host-pf')).toBeVisible();
    const k = page.locator('#brand-beta');
    await expect(k).toBeVisible();
    await expect(k).toHaveAttribute('aria-label', 'Beta. Was heißt das?');
    expect((await page.locator('#brand').textContent()).trim()).toBe('Haut & Pflege');
    await clearWrites(page);
    await k.click();
    const b = page.locator('#host-pf [role="dialog"][aria-modal="true"]');
    await expect(b).toBeVisible();
    await expect(b.locator('h2')).toHaveText('Beta');
    await expect(b).toContainText('Dieser Bereich ist noch in Arbeit. Funktionen können fehlen oder sich ändern. Deine Daten bleiben erhalten.');
    await b.getByRole('button', { name: 'Verstanden' }).click();
    await expect(b).toHaveCount(0);
    expect(await writes(page), 'das Blatt schreibt nichts').toEqual([]);
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(page.locator('#host-pr')).toBeVisible();
    await expect(page.locator('#host-pr [data-ext="pflege"] b .bl2-beta')).toHaveCount(1, { timeout: 10000 });
    expect(errors).toEqual([]);
  });
});
