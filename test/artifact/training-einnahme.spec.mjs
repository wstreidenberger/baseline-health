/* Artifact-Ziel: Einnahme-Frage beim Trainingsstart (docs/PLAN-TRAINING-EINNAHME.md 7.3, A1; A2 deckt build.spec.mjs mit der Größengrenze ab). */
import { test, expect } from '@playwright/test';
import { openArtifact, go, dump, violations } from './helpers.mjs';

test.describe('Artifact: Einnahme-Frage beim Trainingsstart', () => {
  test('A1: Sheet ohne Chips, Speichern schreibt quelle training über die db-Capability, Einheit läuft', async ({ page }) => {
    const errors = await openArtifact(page, { clock: '2026-11-04T12:00:00+01:00' });
    await go(page, 'training');
    const tl = page.locator('#host-tl');
    const hero = tl.locator('.hero-action [data-go="train"]');
    await expect(hero).toBeVisible({ timeout: 15000 });
    await hero.click();                                   /* „Starten“ öffnet die Maske */
    await tl.locator('#b-start').click();
    const sheet = tl.locator('#sheet .sheet[role="dialog"]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('h4')).toHaveText('Vor dem Training');
    await expect(sheet.locator('.chips')).toHaveCount(0);
    await expect(sheet.locator('input[data-pre-it]')).toHaveCount(1);
    await sheet.locator('[data-pre-save]').click();
    await expect(tl.locator('#liveh')).toBeVisible({ timeout: 15000 });
    const d = (await dump(page, 'sp_log'))['2026-11-04_pre_workout'];
    expect(d).toBeTruthy();
    expect(d.quelle).toBe('training');
    expect(Object.values(d.items)).toEqual([true]);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
