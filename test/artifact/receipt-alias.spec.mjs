/* Artifact-Ziel: Bon-Zuordnung (Paket B1, docs/SCHLAF-BONS-PLAN.md Abschnitt 6): Textweg BL.receipt.importText, Gedächtnis config/bon_zuordnung über die db-Capability,
   kein PDF-Knopf. Daten: das synthetische Fixture (eigenes Lebensmittel „Skyr natur“, Id skyr_natur). */
import { test, expect } from '@playwright/test';
import { openArtifact, go, dump, violations } from './helpers.mjs';

const ER = '#host-er';
const sheet = (page) => page.locator(`${ER} .sheet`).last();
const rowsOf = (page) => sheet(page).locator('.rc-row');
const bon = (datum) => ['REWE eBon', datum, 'ja! Skyr Natur 500g      1,29 B', 'SUMME EUR 1,29'].join('\n');
const importText = (page, text) => page.evaluate((t) => BL.receipt.importText(t).then((r) => ({ ok: r.ok })), text);

test.describe('Artifact: Bon-Zuordnung', () => {
  test('Textweg: Übernehmen merkt die Zuordnung in config, der nächste Import zeigt „Gemerkt“; es gibt keinen PDF-Knopf', async ({ page }) => {
    const errors = await openArtifact(page, { clock: '2026-11-06T12:00:00+01:00' });
    await go(page, 'ernaehrung', 'einkaeufe');
    expect(await page.evaluate(() => BL.receipt.available())).toBe(false);
    await expect(page.locator(`${ER} #ekActions`).getByRole('button', { name: 'Bon-PDF einlesen' })).toHaveCount(0);
    await page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('einkaeufe').get(); for (const d of q.docs) await s.doc('einkaeufe/' + d.id).delete(); });

    expect((await importText(page, bon('02.11.2026'))).ok).toBe(true);
    await expect(sheet(page)).toContainText('Einkauf prüfen');
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(rowsOf(page).first().locator('[data-rc-pick]')).toBeVisible();
    expect(Object.keys(await dump(page, 'config')).includes('bon_zuordnung')).toBe(false);   // vor „Übernehmen“ nichts gemerkt
    await sheet(page).locator('[data-rc="apply"]').click();
    await expect.poll(async () => Object.keys(await dump(page, 'einkaeufe')).filter((k) => /^2026-11-02_rewe/.test(k)).length).toBe(1);
    await expect.poll(async () => ((await dump(page, 'config')).bon_zuordnung || {}).map).toBeTruthy();
    const map = (await dump(page, 'config')).bon_zuordnung.map;
    expect(Object.keys(map)).toEqual(['rewe|ja skyr natur 500g']);
    expect(map['rewe|ja skyr natur 500g']).toMatchObject({ ref: 'skyr_natur', n: 1 });

    await importText(page, bon('09.11.2026'));
    await expect(rowsOf(page).first()).toContainText('Gemerkt: Skyr natur');
    await sheet(page).locator('[data-rc="cancel"]').click();
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
