/* Artifact-Ziel: Körper 2.0 (D3 K, docs/PLAN-2.0-DESIGN-D3.md). Ergänzt in der Abnahme D3 K: Erholung, Schlaf, Maße und Daten mit dem simulierten
   window.claude (Connector) und der Artifact-Datenbank: Sätze, Schlaf-Uhr, Zielbalken, Blutdruck-Hinweis in Maße mit Knopf zu Daten, „Jetzt abrufen“ ruft den Connector.
   Feste Uhr Mo 2026-11-02 11:00 (neueste Nacht des Beispiel-Exports ist frisch), synthetische Daten. */
import { test, expect } from '@playwright/test';
import { openArtifact, FIXTURE, violations, go } from './helpers.mjs';

test.describe('Artifact: Körper 2.0', () => {
  test('K-A1 vier Reiter mit Satz, Uhr, Zielbalken, Blutdruck-Hinweis und Abruf über den Connector', async ({ page }) => {
    const errors = await openArtifact(page, { seed: FIXTURE, mcp: {}, clock: '2026-11-02T11:00:00+01:00' });
    await go(page, 'koerper');
    const pz = page.locator('#host-pz');
    await page.evaluate(() => BL.nav.go('koerper', { sub: 'erholung' }));
    await expect(pz.locator('#scoreBand')).toHaveText('Heute locker: HRV seit 2 Tagen niedrig.', { timeout: 15000 });
    await expect(pz.locator('#eCmp .bl2-cmp')).toHaveCount(3);
    await page.evaluate(() => BL.nav.go('koerper', { sub: 'schlaf' }));
    await expect(pz.locator('#sDial .bl2-dial')).toBeVisible({ timeout: 15000 });
    await expect(pz.locator('#sDial')).toContainText('Wenig Tiefschlaf.');
    await expect(pz.locator('#sDial .bl2-dial')).not.toHaveClass(/is-old/);
    await expect(pz.locator('#sCmp .bl2-cmp')).toHaveCount(4);
    await page.evaluate(() => BL.nav.go('koerper', { sub: 'masse' }));
    await expect(page.locator('#kmSatz')).toHaveText('80,6 kg, noch 2,6 kg bis 78.', { timeout: 15000 });
    await expect(page.locator('#kmRng .bl2-rng')).toHaveAttribute('aria-label', /bis 78 kg/);
    await page.locator('#kmBpFold > summary').click();
    await expect(page.locator('#kmBpTx')).toContainText(/Blutdruck \d+\/\d+/);
    await page.locator('#kmBpGo').click();
    await expect(page.locator('#host-hc #fBp')).toBeVisible();
    await expect(page.locator('#host-hc #h-conn')).not.toHaveText('Gesundheitsdaten sind hier nicht verfügbar.');
    const fetch = page.locator('#host-hc #btnFetch');
    await expect(fetch).toBeEnabled({ timeout: 15000 });
    await fetch.click();
    await expect.poll(() => page.evaluate(() => (window.__mcpCalls || []).length), { timeout: 20000 }).toBeGreaterThan(0);
    await expect(page.locator('#host-hc #h-conn')).toHaveText('Daten sind aktuell.', { timeout: 20000 });
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
