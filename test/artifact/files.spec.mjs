/* Artifact-Ziel: Dateien speichern (downloads) und Links öffnen (PLAN-ARTIFACT 9.6). */
import { test, expect } from '@playwright/test';
import { openArtifact, go, st } from './helpers.mjs';

const dl = (page) => page.evaluate(() => window.__downloads);

const im = (page) => page.locator('#host-im');

test.describe('Artifact: Dateien', () => {
  test('Sicherung speichern setzt bl.lastExport', async ({ page }) => {
    const errors = await openArtifact(page);
    await go(page, 'import');
    await im(page).locator('#btn-export').click();
    await expect(im(page).locator('#export-info')).toContainText('Downloads', { timeout: 20000 });
    const d = await dl(page);
    expect(d[0].filename).toMatch(/^baseline-export-\d{4}-\d{2}-\d{2}\.json$/);
    expect(d[0].bytes).toBeGreaterThan(1000);
    expect(await page.evaluate(() => localStorage.getItem('bl.lastExport'))).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(errors).toEqual([]);
  });

  test('Blutwerte als CSV: .csv-Datei mit BOM und Kopfzeile', async ({ page }) => {
    const errors = await openArtifact(page);
    await go(page, 'blutwerte');
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();      /* 1.7: CSV liegt im „+“-Blatt (eine Bereichs-Aktion neben Lupe und Profil) */
    await page.locator('#host-bw').getByRole('button', { name: 'CSV exportieren' }).click();
    await expect.poll(async () => (await dl(page)).length).toBe(1);
    const d = (await dl(page))[0];
    expect(d.filename).toBe('blutwerte.csv');
    expect(d.text.charCodeAt(0)).toBe(0xfeff);
    expect(d.text).toContain('"Datum";"Marker";"Wert"');
    expect(errors).toEqual([]);
  });

  test('Blutwerte als CSV über den Reiter „Report“ (#csvRow): dieselbe Datei wie über das „+“', async ({ page }) => {
    const errors = await openArtifact(page);
    await go(page, 'blutwerte', 'report');
    await page.locator('#host-bw #csvRow').click();
    await expect.poll(async () => (await dl(page)).length).toBe(1);
    const d = (await dl(page))[0];
    expect(d.filename).toBe('blutwerte.csv');
    expect(d.text.charCodeAt(0)).toBe(0xfeff);
    expect(d.text).toContain('"Datum";"Marker";"Wert"');
    expect(errors).toEqual([]);
  });

  test('Speichern abgelehnt (declined): kein Fehler, nur Hinweis „Abgebrochen“', async ({ page }) => {
    const errors = await openArtifact(page);
    await go(page, 'import');
    await page.evaluate(() => { window.__downloadsFail = { code: 'declined' }; });
    await im(page).locator('#btn-export').click();
    await expect(im(page).locator('#msg')).toContainText('abgebrochen');
    expect(await dl(page)).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('bl.lastExport'))).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Dateityp außerhalb der Liste: verständliche Meldung statt Absturz', async ({ page }) => {
    const errors = await openArtifact(page);
    const r = await page.evaluate(async () => { try { await BL.files.saveText({ filename: 'x.exe', data: 'abc', mime: 'text/plain' }); return 'ok'; } catch (e) { return e.message; } });
    expect(r).toContain('kann hier nicht gespeichert werden');
    const leer = await page.evaluate(async () => { try { await BL.files.saveText({ filename: 'x.txt', data: '', mime: 'text/plain' }); return 'ok'; } catch (e) { return e.message; } });
    expect(leer).toContain('leer');
    expect(errors).toEqual([]);
  });

  test('Dateinamen mit Sonderzeichen werden bereinigt', async ({ page }) => {
    await openArtifact(page);
    await page.evaluate(() => BL.files.saveText({ filename: 'a/b:c*d.txt', data: 'abc', mime: 'text/plain' }));
    expect((await dl(page))[0].filename).toBe('a_b_c_d.txt');
  });

  test('Aniva-Link öffnet über einen Anker in neuem Tab', async ({ page, context }) => {
    await context.route(/anivahealth\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>x</title>' }));
    const errors = await openArtifact(page);
    await go(page, 'einstellungen', 'ueber');
    const [popup] = await Promise.all([page.waitForEvent('popup'), st(page).locator('#abAniva').click()]);
    await expect.poll(() => popup.url()).toContain('anivahealth.com');
    expect(popup.url()).toContain('ref=');
    expect(errors).toEqual([]);
  });

  test('Nur http, https und mailto werden geöffnet', async ({ page }) => {
    await openArtifact(page);
    const r = await page.evaluate(async () => { try { await BL.files.openUrl('javascript:alert(1)'); return 'ok'; } catch (e) { return e.message; } });
    expect(r).toContain('Nur http, https und mailto');
  });
});
