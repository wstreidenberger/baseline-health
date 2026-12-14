/* Artifact-Ziel: Ernährung, Heute (D3 Paket E). „Wie Standardtag erfassen“ schreibt ernaehrung_log/{heute} flach über die Datenbank, „Rückgängig“ löscht nur den eben angelegten Tag.
   Feste Uhr 2026-11-08 12:00. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { openArtifact, FIXTURE, dump, violations, go, writePaths, clearWrites } from './helpers.mjs';

const FOODS = {
  skyr: { name: 'Skyr', kategorie: 'Protein', portion: '150 g', kcal: 60, protein_g: 10, fett_g: 0.2, kh_g: 4, ballaststoffe_g: 0 },
  brot: { name: 'Vollkornbrot', kategorie: 'Getreide', portion: '1 Scheibe', kcal: 250, protein_g: 8, fett_g: 2, kh_g: 45, ballaststoffe_g: 7 }
};
const REF = { name: 'Standard', titel: 'Standard', version: 2, ziel_kcal: 2000, ziel_protein: 100, ziel_ballaststoffe: 30, mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] },
  { slot: 'abend', name: 'Abendessen', zeit: '19:00', items: [{ ref: 'brot', f: 2 }] }] };
const seed = () => {
  const s = JSON.parse(JSON.stringify(FIXTURE));
  s.collections.lebensmittel = FOODS; s.collections.beispieltag = { standard: REF }; s.collections.ernaehrung_log = {};
  return s;
};
const TODAY = '2026-11-08';
const box = (page) => page.locator('#host-er #hdToday');

test.describe('Artifact: Ernährung Heute', () => {
  test('A1 Erfassen wie Standardtag schreibt flach, Rückgängig löscht den Tag wieder', async ({ page }) => {
    const errors = await openArtifact(page, { seed: seed(), clock: '2026-11-08T12:00:00+01:00' });
    await go(page, 'ernaehrung', 'heute');
    await expect(box(page).locator('.bl2-say')).toHaveText('Noch nichts erfasst.');
    await clearWrites(page);
    await box(page).locator('[data-act="std"]').click();
    await expect.poll(async () => (await dump(page, 'ernaehrung_log'))[TODAY] && true).toBe(true);
    const d = (await dump(page, 'ernaehrung_log'))[TODAY];
    expect(d.referenz).toBe('standard');
    expect(d.summe.kcal).toBe(2 * 60 + 250 + 2 * 250);
    expect(await writePaths(page)).toContain('ernaehrung_log/' + TODAY);
    await expect(box(page).locator('[data-act="std"]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Rückgängig' }).first().click();
    await expect.poll(async () => (await dump(page, 'ernaehrung_log'))[TODAY]).toBeUndefined();
    await expect(box(page).locator('.bl2-say')).toHaveText('Noch nichts erfasst.');
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
