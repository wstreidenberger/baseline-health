/* Artifact-Ziel: Essens-Codes (docs/PLAN-ESSENSCODES.md). Eintrag „Code scannen“ vorhanden, Foto-Weg (Dateiauswahl) und Liste gehen,
   er_codes steht in KNOWN, Export und Import tragen die Codes, Druckblatt als HTML-Datei zum Speichern. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openArtifact, go, dump, violations } from './helpers.mjs';

const ER = '#host-er';
const sheet = (page) => page.locator(`${ER} .sheet`).last();
async function openEr(page) {
  const errors = await openArtifact(page, { clock: '2026-11-13T12:00:00+01:00' });
  await go(page, 'ernaehrung');
  await page.waitForFunction(() => !!(BL.er && BL.er.today && BL.er.today()), null, { timeout: 15000 });
  await page.waitForTimeout(500);
  return errors;
}
const seed = (page, name = 'Skyr-Bowl') => page.evaluate(async (n) => (await BL.essenscode.speichere({ name: n, mahlzeit: 'Frühstück', items: [{ ref: 'skyr_natur', name: 'Skyr natur', f: 1, menge_text: '150 g' }] })).id, name);

test.describe('Artifact: Essens-Codes', () => {
  test('Pakete eingebettet, er_codes in KNOWN, Eintrag „Code scannen“ im Plus-Blatt und in der Suche', async ({ page }) => {
    const errors = await openEr(page);
    await seed(page);
    const r = await page.evaluate(async () => ({ known: await BL.storeAdmin.listCollections(), hasQr: typeof BL.essenscode.matrix === 'function', m: BL.essenscode.matrix('BASELINE:ESSEN:K7M2QX9A').length, off: typeof BL.off }));
    expect(r.hasQr).toBe(true); expect(r.m).toBeGreaterThanOrEqual(21);
    expect(r.off).toBe('undefined');   /* Produkt-Strichcodes gibt es im Artifact nicht (Q15) */
    expect(r.known).toContain('er_codes');   /* ohne Bedingung */
    expect(fs.readFileSync('src/artifact/core/12-store-artifact.js', 'utf8')).toMatch(/var KNOWN = \[[^\]]*"er_codes"/);
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    const items = await page.locator(`${ER} .sheet .menu button span`).allTextContents();
    expect(items.slice(0, 2)).toEqual(['Code scannen', 'Essens-Codes']);
    expect(errors).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test('Foto-Weg über die Dateiauswahl und Liste ohne Kamera tragen ein, Rückgängig geht, fremde Bilder schreiben nichts', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openEr(page);
    const id = await seed(page);
    const png = async (t) => Buffer.from(await page.evaluate(async (t) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 480; const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, 480, 480);
      if (t) { const img = new Image(); img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(BL.essenscode.svg(t, { breite: 440 })); await img.decode(); cx.drawImage(img, 20, 20, 440, 440); }
      return cv.toDataURL('image/png').split(',')[1];
    }, t), 'base64');
    await page.locator(`${ER} #hdToday [data-act="scan"]`).click();
    await expect(sheet(page).locator('.ec-tab[aria-pressed="true"]')).toHaveText('Foto vom Code');
    for (const [t, msg] of [['https://example.org', 'Das ist kein Essens-Code.'], [null, 'Kein Code erkannt. Gerade von vorn aufnehmen, näher herangehen, mehr Licht.']]) {
      const [fc] = await Promise.all([page.waitForEvent('filechooser'), sheet(page).getByRole('button', { name: 'Foto aufnehmen' }).click()]);
      await fc.setFiles({ name: 'c.png', mimeType: 'image/png', buffer: await png(t) });
      await expect(sheet(page).locator('.ec-msg')).toHaveText(msg);
    }
    expect(Object.keys(await dump(page, 'ernaehrung_log')).filter((k) => k === '2026-11-13')).toEqual([]);
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), sheet(page).getByRole('button', { name: 'Foto aufnehmen' }).click()]);
    await fc.setFiles({ name: 'c.png', mimeType: 'image/png', buffer: await png('BASELINE:ESSEN:' + id) });
    await expect(page.locator('#toasts .toast').first()).toContainText('Skyr-Bowl eingetragen.');
    expect((await dump(page, 'ernaehrung_log'))['2026-11-13'].extra.length).toBe(1);
    await page.locator('#toasts .toast').first().getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(async () => (await dump(page, 'ernaehrung_log'))['2026-11-13']).toBeUndefined();
    /* Liste */
    await page.waitForTimeout(1600);
    await page.locator(`${ER} #hdToday [data-act="scan"]`).click();
    await sheet(page).getByRole('button', { name: 'Ohne Kamera' }).click();
    await sheet(page).locator('[data-ec-code]').click();
    await expect.poll(async () => ((await dump(page, 'ernaehrung_log'))['2026-11-13'] || { extra: [] }).extra.length).toBe(1);
    expect(errors).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test('Export und Import tragen die Codes; Druckblatt kommt als HTML-Datei zum Speichern', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openEr(page);
    const id = await seed(page, 'Export-Code');
    await page.evaluate(() => localStorage.removeItem('bl.lastExport'));
    const sh = await page.evaluate(() => BL.backup.share({ alles: true }));
    expect(sh.ok).toBe(true);
    const text = await page.evaluate(() => window.__downloads[0].text);
    const parsed = await page.evaluate((t) => BL.backup.parse(t), text);
    expect(parsed.ok, parsed.fehler).toBe(true);
    expect(parsed.info.counts.er_codes).toBe(1);
    /* löschen und wieder einspielen */
    await page.evaluate(async (i) => { await BL.essenscode.loesche(i); }, id);
    expect(Object.keys(await dump(page, 'er_codes')).length).toBe(0);
    const imp = await page.evaluate((t) => BL.backup.importJSON(JSON.parse(t), { modus: 'zusammenfuehren' }), text);
    expect(imp.ok, JSON.stringify(imp)).toBe(true);
    expect((await dump(page, 'er_codes'))[id].name).toBe('Export-Code');
    /* Druckblatt */
    await page.evaluate(() => { window.__downloads.length = 0; });
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await page.locator(`${ER} .sheet .menu`).getByRole('button', { name: 'Essens-Codes' }).click();
    await sheet(page).getByRole('button', { name: 'Codes drucken' }).click();
    await sheet(page).getByRole('button', { name: 'Blatt erzeugen' }).click();
    await expect.poll(async () => page.evaluate(() => window.__downloads.length)).toBeGreaterThan(0);
    const dl = await page.evaluate(() => ({ f: window.__downloads[0].filename, t: window.__downloads[0].text }));
    expect(dl.f).toMatch(/essens-codes.*\.html$/);
    expect((dl.t.match(/<svg /g) || []).length).toBe(1);
    expect(dl.t).toContain('Export-Code');
    expect(dl.t).not.toMatch(/<script/i);
    expect(errors).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });
});
