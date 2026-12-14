/* Artifact-Ziel: Heute als Tagesuhr (D2, docs/PLAN-2.0-DESIGN-D2.md). Ergänzt in der Abnahme D2: Uhr, Antwort-Satz, Als Nächstes und Zeitliste
   entstehen mit dem simulierten window.claude und der Artifact-Datenbank; „Als Nächstes“ nimmt ein Paket über die Datenbank, „Rückgängig“ setzt es zurück.
   Feste Uhr Di 2026-11-10 11:00, synthetische Daten (Beispiel-Export). */
import { test, expect } from '@playwright/test';
import { openArtifact, FIXTURE, dump, violations, go } from './helpers.mjs';

test.describe('Artifact: Heute als Tagesuhr', () => {
  test('A1 Uhr, Satz, Als Nächstes, Zeitliste; Paket nehmen und Rückgängig über die Datenbank', async ({ page }) => {
    const errors = await openArtifact(page, { seed: FIXTURE, clock: '2026-11-10T11:00:00+01:00' });
    await go(page, 'uebersicht');
    const ov = page.locator('#host-ov');
    await expect(ov.locator('#dialBox .h3-sum')).toBeVisible({ timeout: 15000 });
    await expect(ov.locator('.h3-kopf')).not.toHaveText('');
    await expect(ov.locator('#timeList .bl2-li').first()).toBeVisible();
    const btn = ov.locator('#nextBox [data-act=next]');
    await expect(btn).toHaveText(/nehmen/, { timeout: 15000 });
    await btn.click();
    await expect.poll(async () => { const l = await dump(page, 'sp_log'); const d = l['2026-11-10_morgens']; return d ? Object.values(d.items).every(Boolean) : null; }, { timeout: 10000 }).toBe(true);
    await expect(ov.locator('#timeList .bl2-li.is-done', { hasText: 'Morgens' })).toHaveCount(1);
    await page.locator('.toast button', { hasText: 'Rückgängig' }).click();
    await expect.poll(async () => { const d = (await dump(page, 'sp_log'))['2026-11-10_morgens']; return d ? Object.values(d.items).some(Boolean) : null; }, { timeout: 10000 }).toBe(false);
    await expect(ov.locator('#timeList .bl2-li.is-done', { hasText: 'Morgens' })).toHaveCount(0);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('A2 Datumswechsel bei offener App (S-2): „n nehmen“ schreibt nicht für den Vortag, erst Neuzeichnen, dann der neue Tag', async ({ page }) => {
    const errors = await openArtifact(page, { seed: FIXTURE, clock: '2026-11-10T23:58:00+01:00' });
    await go(page, 'uebersicht');
    const ov = page.locator('#host-ov');
    const btn = ov.locator('#nextBox [data-act=next]');
    await expect(btn).toHaveText(/nehmen/, { timeout: 15000 });
    await expect(page.locator('#brand')).toContainText('Dienstag, 10. November');
    await page.clock.setFixedTime(new Date('2026-11-11T00:01:00+01:00'));
    await btn.click();
    await expect(page.locator('#brand')).toContainText('Mittwoch, 11. November');
    const l1 = await dump(page, 'sp_log');
    expect(l1['2026-11-10_morgens'], 'nichts für den Vortag').toBeFalsy(); expect(l1['2026-11-11_morgens'], 'erster Tipp schreibt noch nicht').toBeFalsy();
    await expect(btn).toHaveText(/nehmen/);
    await btn.click();
    await expect.poll(async () => { const d = (await dump(page, 'sp_log'))['2026-11-11_morgens']; return d ? Object.values(d.items).every(Boolean) : null; }, { timeout: 10000 }).toBe(true);
    expect((await dump(page, 'sp_log'))['2026-11-10_morgens']).toBeFalsy();
    expect(errors).toEqual([]);
  });
});
