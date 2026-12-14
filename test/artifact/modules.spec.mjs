/* Artifact-Ziel: alle Ansichten öffnen sich ohne Fehler (PLAN-ARTIFACT 9.3). */
import { test, expect } from '@playwright/test';
import { openArtifact, MOD, go, violations } from './helpers.mjs';

const TOKENS = ['uebersicht', 'ziele', 'koerper', 'abruf', 'training', 'ernaehrung', 'supplements', 'blutwerte', 'coach', 'fotos', 'einstellungen', 'koerpermasse', 'eeg'];

test.describe('Artifact: Module', () => {
  test('jede Ansicht rendert ohne Fehler; Import-Ansicht über Einstellungen erreichbar', async ({ page }) => {
    const errors = await openArtifact(page);
    const ausgeblendet = [];
    for (const t of TOKENS) {
      // laut Konfiguration ausgeblendete Module (echte Daten) öffnet die Navigation nicht: das ist kein Fehler
      const shown = await page.evaluate((x) => { BL.nav.go(x); return BL.nav.current() === x; }, t);
      if (!shown) { ausgeblendet.push(t); continue; }
      await page.waitForTimeout(800);
      await expect(page.locator('#host-' + MOD[t]), t).toBeVisible();
      expect(errors, 'Fehler nach ' + t).toEqual([]);
    }
    expect(TOKENS.length - ausgeblendet.length).toBeGreaterThanOrEqual(8);
    if (ausgeblendet.length) console.log('laut Konfiguration ausgeblendet (nicht geprüft): ' + ausgeblendet.join(', '));
    await go(page, 'import');
    await page.waitForTimeout(500);
    await expect(page.locator('#host-im #c-export')).toBeVisible();
    await go(page, 'uebersicht');
    expect(errors).toEqual([]);
    expect(await violations(page)).toEqual([]);
    // höchstens 64 gleichzeitige Abos je Ansicht (db-Capability): alle Module zusammen müssen darunter bleiben
    const subs = await page.evaluate(() => ({ max: window.__claudeStats.maxSubs, abgelehnt: window.__claudeStats.subsRejected }));
    console.log('gleichzeitige Abos nach allen Ansichten: ' + subs.max + ' (Grenze 64)');
    expect(subs.abgelehnt).toBe(0);
    expect(subs.max).toBeLessThanOrEqual(64);
  });

  test('mit verbundenem Connector: Ansichten ohne Fehler (Körper, Datenabruf)', async ({ page }) => {
    const errors = await openArtifact(page, { mcp: {} });
    for (const t of ['koerper', 'abruf', 'uebersicht']) {
      await go(page, t);
      await page.waitForTimeout(1200);
      expect(errors, t).toEqual([]);
    }
  });
});
