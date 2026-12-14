/* Sicherung & Import (Bereich import): Import einer verschlüsselten Sicherung: Passwort-Stufe, falsches Passwort, Entschlüsseln, Vorschau.
   1.9 (B4): Der Weg lag bis 1.8 doppelt unter Einstellungen → Daten & Sicherung; dort steht nur noch die Verweiszeile auf diesen Bereich. */
import { test, expect } from '@playwright/test';
import { openApp, st } from '../helpers/c-helpers.mjs';

test('Import einer verschlüsselten Sicherung fragt das Passwort ab und zeigt danach die Vorschau', async ({ page }) => {
  const errors = await openApp(page);
  await page.evaluate(async () => {
    await BL.store().then((d) => d.doc('ziele/z1').set({ id: 'z1', titel: 'Testziel', status: 'aktiv' }));
    const r = await BL.backup.exportAll({ mitDateien: false });
    const plain = typeof r.json === 'string' ? r.json : JSON.stringify(r.json);
    const enc = await BL.crypto.encrypt(plain, 'richtiges-passwort-123');
    BL.files.pickFiles = async () => [{ name: 'baseline-export.enc.json', text: enc }];
  });
  await page.evaluate(() => BL.nav.go('import'));
  const im = page.locator('#host-im');
  await im.locator('#btn-datei').click();
  await expect(im.locator('#s-passwort')).toBeVisible();
  const pw = im.locator('#pwi-in');
  await expect(pw).toBeVisible();
  await pw.fill('falsch-falsch');
  await im.locator('#pwi-ok').click();
  await expect(im.locator('#msg')).not.toHaveText(/^$|entschlüsselt/, { timeout: 30000 });
  await expect(im.locator('#s-passwort')).toBeVisible();
  await expect(im.locator('#s-vorschau')).toBeHidden();
  await pw.fill('richtiges-passwort-123');
  await im.locator('#pwi-ok').click();
  await expect(im.locator('#s-vorschau')).toBeVisible({ timeout: 30000 });
  await expect(im.locator('#v-total')).not.toHaveText('');
  /* Einstellungen → Daten & Sicherung bietet den Import nicht mehr doppelt an, sondern verweist hierher */
  await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'daten' }));
  await expect(st(page).locator('#daImport')).toHaveCount(0);
  await st(page).locator('#daGoImport').click();
  await page.waitForFunction(() => BL.nav.current() === 'import');
  expect(errors).toEqual([]);
});
