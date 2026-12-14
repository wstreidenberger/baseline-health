/* Artifact-Ziel: Sammelkarte „Ernährung: n Tage prüfen“ (Paket P4, docs/PLAN-1.6-ANTWORTEN.md 7.7 A1). Feste Uhr 2026-11-08 12:00. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { openArtifact, FIXTURE, dump, violations, go } from './helpers.mjs';

const FOODS = {
  skyr: { name: 'Skyr', kategorie: 'Protein', portion: '150 g', kcal: 60, protein_g: 10, fett_g: 0.2, kh_g: 4, ballaststoffe_g: 0 },
  brot: { name: 'Vollkornbrot', kategorie: 'Getreide', portion: '1 Scheibe', kcal: 250, protein_g: 8, fett_g: 2, kh_g: 45, ballaststoffe_g: 7 }
};
const REF = { name: 'Standard', titel: 'Standard', version: 2, ziel_kcal: 2000, mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] },
  { slot: 'abend', name: 'Abendessen', zeit: '19:00', items: [{ ref: 'brot', f: 2 }] }] };
const day = (datum, kcal, extra = {}) => ({ datum, referenz: 'standard', ausgelassen: [], extra: [], mahlzeiten: [], summe: { kcal }, notiz: '', quelle: 'app', erfasst: datum + 'T20:00:00.000Z', ...extra });
const seed = () => {
  const s = JSON.parse(JSON.stringify(FIXTURE));
  s.collections.lebensmittel = FOODS; s.collections.beispieltag = { standard: REF };
  s.collections.ernaehrung_log = {};
  for (const d of ['2026-11-01', '2026-11-02', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']) s.collections.ernaehrung_log[d] = day(d, 870);
  s.collections.ernaehrung_log['2026-11-03'] = day('2026-11-03', 400);
  return s;
};
const card = (page) => page.locator('#host-er [data-ext="er-check"]');   /* D3 E: die Karte liegt im Verlauf der Ernährung */

test.describe('Artifact: Ernährung prüfen', () => {
  test('A1 Karte mit Artifact-Fußzeile; „Passt so“ schreibt flach über die Datenbank', async ({ page }) => {
    const errors = await openArtifact(page, { seed: seed(), clock: '2026-11-08T12:00:00+01:00' });
    await go(page, 'ernaehrung', 'verlauf');
    await page.evaluate(() => BL.erCheck.pruefen('test'));
    await expect(card(page)).toContainText('1 Tag prüfen');
    await expect(card(page)).toContainText('400 kcal · 46 %');
    await expect(card(page)).toContainText('Gilt nur auf dieser Seite');
    await card(page).locator('[data-act="mehr"]').click();
    await page.locator('#host-er .erchk-sheet [data-act="ok"]').click();
    await expect.poll(async () => (await dump(page, 'ernaehrung_log'))['2026-11-03'].geprueft).toBeTruthy();
    await expect(card(page)).toHaveCount(0);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
