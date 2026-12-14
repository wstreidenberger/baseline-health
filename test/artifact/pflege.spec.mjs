/* Artifact-Ziel: Haut & Pflege (Plan 1.8, P2). Bereich öffnet, Produkt mit Foto unter der 256-KiB-Grenze der db-Capability, Routine abhaken, KI-Knopf nur mit Bild-KI (sample.limits().images),
   Export enthält pf_*. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import { openArtifact, violations, dump } from './helpers.mjs';

const root = (page) => page.locator('#host-pf');
const sheet = (page) => root(page).locator('.sheet');
async function openPf(page, opts = {}) {
  const errors = await openArtifact(page, { seed: null, clock: '2026-11-04T10:00:00+01:00', ...opts });
  await page.evaluate(() => BL.nav.go('pflege'));
  await expect(root(page)).toBeVisible();
  await page.waitForFunction(() => { const r = BL.nav.root('pf'); return r && r.querySelector('[data-panel]'); });
  return errors;
}
async function bigJpeg(page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d');
    const id = x.createImageData(1600, 1200); let s = 777;
    for (let i = 0; i < id.data.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; id.data[i] = (s >> 8) & 255; id.data[i + 1] = (s >> 12) & 255; id.data[i + 2] = (s >> 4) & 255; id.data[i + 3] = 255; }
    x.putImageData(id, 0, 0); return c.toDataURL('image/jpeg', 0.92).split(',')[1];
  });
  return Buffer.from(b64, 'base64');
}

test.describe('Artifact: Haut & Pflege', () => {
  test('Bereich öffnet mit Titel, vier Reitern und Leerzustand; keine Fehler, keine Verstöße gegen die db-Regeln', async ({ page }) => {
    const errors = await openPf(page);
    await expect(page.locator('#brand')).toContainText('Haut & Pflege');
    await expect(root(page).locator('.seg button')).toHaveText(['Heute', 'Routinen', 'Produkte', 'Verlauf']);
    await expect(root(page).locator('#heuteLeer')).toBeVisible();
    expect(errors).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test('Produkt mit Foto speichern: pf_img und Produkt-Dokument bleiben unter 256 KiB, Vorschau in der Liste', async ({ page }) => {
    const errors = await openPf(page);
    const buf = await bigJpeg(page);
    await page.evaluate(() => BL.nav.go('pflege', { sub: 'produkte' }));
    await root(page).locator('#produkteLeerBtn').click();
    await sheet(page).locator('[data-f=name]').fill('Artifact Creme');
    await sheet(page).locator('[data-st=gesicht]').click();
    const fc = page.waitForEvent('filechooser');
    await sheet(page).locator('[data-foto=galerie]').click();
    await (await fc).setFiles({ name: 't.jpg', mimeType: 'image/jpeg', buffer: buf });
    await expect(sheet(page).locator('[data-bild] img')).toBeVisible({ timeout: 15000 });
    await sheet(page).locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(root(page).locator('#produkteListe .pf-th img')).toBeVisible();
    const img = await dump(page, 'pf_img'), prod = await dump(page, 'pf_produkte');
    const ids = Object.keys(prod);
    expect(ids.length).toBe(1);
    expect(JSON.stringify(img[ids[0]]).length).toBeLessThan(256 * 1024);
    expect(JSON.stringify(prod[ids[0]]).length).toBeLessThan(256 * 1024);
    expect(prod[ids[0]].hat_bild).toBe(true);
    expect(errors).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test('Routine anlegen und abhaken: pf_routinen und pf_log im Speicher, Export enthält pf_*', async ({ page }) => {
    const errors = await openPf(page);
    await page.evaluate(async () => { await BL.care.saveRoutine({ name: 'Abend', schritte: [{ text: 'Reinigen' }, { text: 'Creme' }], rhythmus: { art: 'taeglich', slots: [] }, seit: '2026-11-01' }); });
    await expect(root(page).locator('#heuteKarten .pf-card')).toHaveCount(1);
    await root(page).locator('#heuteKarten .pf-cb').first().check();
    await expect(root(page).locator('#heuteKarten .pill')).toHaveText('1/2');
    const logs = await dump(page, 'pf_log');
    expect(Object.keys(logs).length).toBe(1);
    expect(Object.values(logs)[0]).toMatchObject({ datum: '2026-11-04', uebersprungen: false });
    const exp = await page.evaluate(async () => (await BL.backup.exportAll({})).counts);
    expect(exp.pf_routinen).toBe(1); expect(exp.pf_log).toBe(1);
    expect(errors).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test('KI-Knopf „Inhaltsstoffe per Foto lesen“: ohne sample.limits().images ausgeblendet (Hinweis statt Knopf), mit Bild-KI sichtbar', async ({ page }) => {
    const errors = await openPf(page, { images: false });
    await page.evaluate(() => { BL.importer.startPf = async () => true; });
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await expect(sheet(page).locator('[data-ki-sub]')).toHaveText('Hier ohne Bild-KI: Inhaltsstoffe eintippen oder einfügen.');
    await expect(sheet(page).locator('[data-ki-btn]')).toBeHidden();
    await expect(sheet(page).locator('[data-f=inci]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('KI-Knopf mit Bild-KI (sample.limits().images) sichtbar', async ({ page }) => {
    const errors = await openPf(page, { images: true });
    await page.evaluate(() => { BL.importer.startPf = async () => true; });
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await expect(sheet(page).locator('[data-ki-btn]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Fotowahl abgebrochen (F-2): kein Entwurf, Speichern ergibt ein Produkt und kein zweites Blatt', async ({ page }) => {
    const errors = await openPf(page, { images: true });
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await sheet(page).locator('[data-f=name]').fill('Abbruchcreme');
    await sheet(page).locator('[data-st=koerper]').click();
    await expect(sheet(page).locator('[data-ki-btn]')).toBeVisible();
    await sheet(page).locator('[data-ki-btn]').click();
    await expect(page.locator('button[data-menu]').filter({ hasText: 'Aus Galerie' })).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => sessionStorage.getItem('bl.pf.entwurf'))).toBeNull();
    await sheet(page).locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    await page.waitForTimeout(1000);
    await expect(sheet(page)).toHaveCount(0);
    expect(Object.keys(await dump(page, 'pf_produkte')).length).toBe(1);
    expect(errors).toEqual([]);
  });
});
