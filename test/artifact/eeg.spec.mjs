/* Artifact-Ziel: EEG (Muse) speichert eine Sitzung (manuell und per CSV-Import) in eeg_sitzungen; sie steht im Export.
   Paket E2: Schlafnacht (Muse) über das Formular (erfundene Werte), Eintrag im Export, Zeile im Schlaf-Panel. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openArtifact, violations, dump } from './helpers.mjs';

const CSV = fs.readFileSync(new URL('../fixtures/mindmonitor-sample.csv', import.meta.url), 'utf8');
const eg = (page) => page.locator('#host-eg');
const sheet = (page) => eg(page).locator('.sheet');

test.describe('Artifact: EEG (Muse)', () => {
  test('manuelle Sitzung und CSV-Import landen in eeg_sitzungen und im Export', async ({ page }) => {
    const errors = await openArtifact(page, { seed: null });
    await page.evaluate(() => BL.nav.go('eeg', { add: true }));
    await expect(eg(page)).toBeVisible();
    await sheet(page).getByRole('button', { name: 'Sitzung eintragen' }).click();
    await sheet(page).locator('#eeD').fill('2026-10-24'); await sheet(page).locator('#eeZ').fill('06:45');
    await sheet(page).locator('#eeDur').fill('12'); await sheet(page).locator('#eeRuhe').fill('58');
    await sheet(page).locator('#eeSave').click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(eg(page).locator('#eeList .row')).toHaveCount(1);
    /* CSV */
    await page.evaluate(() => BL.nav.go('eeg', { add: true }));
    const chooser = page.waitForEvent('filechooser');
    await sheet(page).getByRole('button', { name: 'Mind-Monitor-CSV importieren' }).click();
    await (await chooser).setFiles({ name: 'mm.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await expect(sheet(page).locator('.ee-pick')).toHaveCount(2);
    await sheet(page).locator('#eeCGo').click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(eg(page).locator('#eeList .row')).toHaveCount(3);
    const d = await dump(page, 'eeg_sitzungen');
    expect(Object.keys(d).sort()).toEqual(['2026-10-20T0730', '2026-10-20T2110', '2026-10-24T0645']);
    expect(d['2026-10-24T0645'].muse.ruhe_pct).toBe(58);
    expect(d['2026-10-20T0730'].quelle).toBe('mindmonitor');
    const exp = await page.evaluate(async () => JSON.parse((await BL.backup.exportAll({})).json));
    expect(Object.keys(exp.collections.eeg_sitzungen).sort()).toEqual(['2026-10-20T0730', '2026-10-20T2110', '2026-10-24T0645']);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Schlafnacht (Muse): Formular speichert in eeg_sitzungen, Nacht steht im Export, Zeile im Schlaf-Panel', async ({ page }) => {
    const errors = await openArtifact(page, { seed: null });
    const tag = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); });
    const prev = await page.evaluate((t) => { const [y, m, d] = t.split('-').map(Number), x = new Date(y, m - 1, d - 1), p = (n) => String(n).padStart(2, '0'); return x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate()); }, tag);
    await page.evaluate(() => BL.nav.go('eeg', { add: 'schlaf' }));
    await expect(eg(page)).toBeVisible();
    const sh = sheet(page);
    await expect(sh.locator('[data-ee=nacht]')).toBeVisible();
    await sh.locator('#eeNTag').fill(tag); await sh.locator('#eeNStart').fill('23:10'); await sh.locator('#eeNEnde').fill('06:55');
    await sh.locator('#eeNWach').fill('40,5'); await sh.locator('#eeNRem').fill('95'); await sh.locator('#eeNLeicht').fill('250'); await sh.locator('#eeNTief').fill('72,3');
    await sh.locator('#eeNMehr summary').click();
    await sh.locator('#eeNScore').fill('75');
    await sh.locator('#eeNSave').click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(eg(page).locator('#eeList .row')).toHaveCount(1);
    await expect(eg(page).locator('#eeList .row').first()).toContainText('Schlafnacht · Tief 72,3 min · Score 75');
    const d = await dump(page, 'eeg_sitzungen'), id = prev + 'T2310';
    expect(Object.keys(d)).toEqual([id]);
    expect(d[id].art).toBe('schlaf'); expect(d[id].schlaf.aufwachtag).toBe(tag); expect(d[id].schlaf.schlaf_min).toBe(417.3); expect(d[id].schlaf.bett_min).toBe(465); expect(d[id].schlaf.score).toBe(75);
    const exp = await page.evaluate(async () => JSON.parse((await BL.backup.exportAll({})).json));
    expect(Object.keys(exp.collections.eeg_sitzungen)).toEqual([id]);
    expect(exp.collections.eeg_sitzungen[id].schlaf.tief).toBe(72.3);
    /* Detail ohne Gerätedaten */
    await eg(page).locator('#eeList .row').first().click();
    await expect(sheet(page).locator('[data-ee=v-keine]')).toBeVisible();
    await page.keyboard.press('Escape');
    /* Zeile im Schlaf-Panel */
    await page.evaluate(() => BL.nav.go('koerper', { sub: 'schlaf' }));
    const row = page.locator('#host-pz #schlafExt [data-ext="eeg-nacht"]');
    await expect(row).toContainText('Tief 72,3 min');
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
