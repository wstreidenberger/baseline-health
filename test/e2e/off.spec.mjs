/* Open Food Facts (Paket B2, docs/SCHLAF-BONS-PLAN.md Abschnitt 7): Sheet, Einwilligung, Abfrage, Übernahme, Fehlerpfade. Das Netz ist gemockt
   (page.route auf world.openfoodfacts.org, Antworten aus test/fixtures/off-sample.json). Im Web erscheint der Eintrag nur mit localStorage["bl.off.dev"]. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const SAMPLE = JSON.parse(fs.readFileSync(new URL('../fixtures/off-sample.json', import.meta.url), 'utf8'));
const ER = '#host-er';
const dump = (page, coll) => page.evaluate((c) => BL.storeAdmin.dump(c), coll);
const sheet = (page) => page.locator(`${ER} .sheet`).last();

async function openApp(page, { dev = true } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  const reqs = [];
  await page.route('**/world.openfoodfacts.org/**', async (route) => {
    const url = new URL(route.request().url());
    reqs.push({ url: route.request().url(), headers: route.request().headers() });
    const ean = url.pathname.split('/').pop();
    if (url.searchParams.get('force') === 'x') return route.abort();
    const body = SAMPLE[ean];
    if (!body) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ status: 0, code: ean }) });
    if (body.status === 0) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify(body) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (d) => { await BL.backup.markStarted(); try { localStorage.setItem('bl.lang', 'de'); if (d) localStorage.setItem('bl.off.dev', '1'); else localStorage.removeItem('bl.off.dev'); } catch (e) { /* egal */ } }, dev);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config && BL.off);
  await page.evaluate(async () => { const s = await BL.store(''); for (const c of ['lebensmittel', 'config']) { const q = await s.collection(c).get(); for (const d of q.docs) if (c === 'lebensmittel' || d.id === 'off') await s.doc(c + '/' + d.id).delete(); } });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.off);
  await page.evaluate(() => BL.nav.go('ernaehrung'));
  await page.waitForSelector(`${ER} #hdToday`, { state: 'attached' });
  await page.waitForTimeout(500);
  return { errors, reqs };
}
const openSheet = async (page) => { await page.evaluate(() => BL.off.open()); await expect(sheet(page)).toContainText('Produkt per Barcode'); };
const ask = async (page, ean) => { await sheet(page).locator('[data-of="ean"]').fill(ean); await sheet(page).locator('[data-of="go"]').click(); };

test.describe('Open Food Facts (nur App)', () => {
  test('ohne Testhaken kein Plus-Eintrag im Web', async ({ page }) => {
    const { errors } = await openApp(page, { dev: false });
    expect(await page.evaluate(() => BL.off.isAvailable())).toBe(false);
    const shown = await page.evaluate(async () => {
      const c = document.createElement('div'); document.body.appendChild(c);
      await BL.ui.ext.render('ernaehrung:plus', c, { root: BL.nav.root('er') });
      const t = c.textContent; c.remove(); return t;
    });
    expect(shown).not.toContain('Open Food Facts');
    expect(errors).toEqual([]);
  });

  test('mit Testhaken: Plus-Eintrag vorhanden, ohne Einwilligung kein Request, Einwilligung, genau eine Abfrage, Übernahme', async ({ page }) => {
    test.setTimeout(90000);
    const { errors, reqs } = await openApp(page);
    const shown = await page.evaluate(async () => {
      const c = document.createElement('div'); document.body.appendChild(c);
      await BL.ui.ext.render('ernaehrung:plus', c, { root: BL.nav.root('er') });
      const t = c.textContent; c.remove(); return t;
    });
    expect(shown).toContain('Produkt per Barcode (Open Food Facts)');
    await openSheet(page);
    await expect(sheet(page)).toContainText('Daten: Open Food Facts, Open Database License (ODbL)');
    await expect(sheet(page).locator('[data-of="scan"]')).toHaveCount(0);   // kein BarcodeDetector im Test-Chromium
    // ungültige Nummer: weder Einwilligung noch Request
    await ask(page, '4009990001230');
    await expect(sheet(page)).toContainText('keine gültige Barcodenummer');
    expect(reqs).toHaveLength(0);
    // gültige Nummer: erst die Einwilligung, noch kein Request
    await ask(page, '4009990001239');
    await expect(sheet(page)).toContainText('Nur die Barcodenummer wird gesendet');
    await expect(sheet(page)).toContainText('Nichts aus deinen Daten');
    expect(reqs).toHaveLength(0);
    expect(await dump(page, 'config').then((c) => c.off)).toBeUndefined();
    // Abbrechen: weiter kein Request
    await sheet(page).locator('[data-of="no"]').click();
    expect(reqs).toHaveLength(0);
    await ask(page, '4009990001239');
    await sheet(page).locator('[data-of="yes"]').click();
    await expect(sheet(page)).toContainText('Haferdrink ungesüßt');
    expect(reqs).toHaveLength(1);
    const u = new URL(reqs[0].url);
    expect(u.pathname).toBe('/api/v2/product/4009990001239');
    expect(u.searchParams.get('app_name')).toBe('Baseline');
    expect(u.searchParams.has('app_uuid')).toBe(false);
    expect(reqs[0].headers.cookie).toBeUndefined();
    expect(reqs[0].headers.authorization).toBeUndefined();
    expect(Object.keys(await dump(page, 'config').then((c) => c.off))).toEqual(expect.arrayContaining(['einwilligung', 'letzte', 'v']));
    await expect(sheet(page)).toContainText('Testmarke');
    await expect(sheet(page)).toContainText('Allergene laut Datenbank: Glutenhaltiges Getreide, Sulfite');
    await expect(sheet(page).locator('.of-t')).toContainText('Salz (g)');
    expect(Object.keys(await dump(page, 'lebensmittel'))).toHaveLength(0);   // vor „Übernehmen“ nichts gespeichert
    await sheet(page).locator('[data-of="take"]').click();
    await expect(page.locator('.toast').filter({ hasText: 'Als Lebensmittel gespeichert' }).first()).toBeVisible();
    const lm = await dump(page, 'lebensmittel');
    expect(Object.keys(lm)).toEqual(['off_4009990001239']);
    expect(lm.off_4009990001239).toMatchObject({ name: 'Haferdrink ungesüßt', quelle_typ: 'Open Food Facts (ODbL)', off_ean: '4009990001239', marke: 'Testmarke', salz_g: 0.1, kcal: 45 });
    expect(lm.off_4009990001239.basis_id).toBeUndefined();
    // zweite Abfrage: Einwilligung bleibt, „zuletzt“ zeigt die Nummer
    await sheet(page).locator('[data-of="back"]').click();
    await expect(sheet(page).locator('[data-of-last="4009990001239"]')).toBeVisible();
    await ask(page, '4000417025005');
    await expect(sheet(page)).toContainText('Test-Riegel');
    expect(reqs).toHaveLength(2);
    await expect(sheet(page).locator('.of-t')).toContainText('–');   // fehlende Werte als Strich, nicht als 0
    // Einwilligung zurücknehmen
    await sheet(page).locator('[data-of="back"]').click();
    await sheet(page).locator('[data-of="revoke"]').click();
    await expect(sheet(page)).toContainText('Einwilligung zurückgenommen');
    expect((await dump(page, 'config')).off.einwilligung).toBeNull();
    await ask(page, '4009990001239');
    await expect(sheet(page)).toContainText('Nur die Barcodenummer wird gesendet');
    expect(reqs).toHaveLength(2);
    expect(errors).toEqual([]);
  });

  test('404 (unbekannt), Netzfehler und Limit zeigen die Texte; das Limit macht keinen 16. Request', async ({ page }) => {
    test.setTimeout(90000);
    const { errors, reqs } = await openApp(page);
    await page.evaluate(() => BL.off.setConsent(true));
    await openSheet(page);
    await ask(page, '99900014');
    await expect(sheet(page)).toContainText('nicht eingetragen');
    await page.route('**/world.openfoodfacts.org/**', (route) => route.abort('failed'));
    await ask(page, '4009990001239');
    await expect(sheet(page)).toContainText('Keine Verbindung zu Open Food Facts');
    const before = reqs.length;
    await page.evaluate(async () => { for (let i = 0; i < 20; i++) { const r = await BL.off.lookup('4009990001239'); if (!r.ok && r.grund === 'limit') break; } });
    await ask(page, '4009990001239');
    await expect(sheet(page)).toContainText('Zu viele Abfragen');
    expect(reqs.length).toBe(before);   // abgebrochene Requests werden vom Mock nicht mehr gezählt; das Limit selbst ruft das Netz nicht
    expect(errors).toEqual([]);
  });

  test('Scan-Knopf nur, wenn BarcodeDetector EAN unterstützt', async ({ page }) => {
    await page.addInitScript(() => {
      window.BarcodeDetector = class { static async getSupportedFormats() { return ['ean_13', 'qr_code']; } async detect() { return []; } };
      if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => { throw new Error('keine Kamera'); } } });
    });
    const { errors } = await openApp(page);
    await openSheet(page);
    await expect(sheet(page).locator('[data-of="scan"]')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
