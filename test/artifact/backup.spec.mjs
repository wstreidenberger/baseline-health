/* Artifact-Ziel: Import, Export, Ersetzen und Löschen gegen die simulierte Datenbank (PLAN-ARTIFACT 9.7). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openArtifact, go, st, writes, clearWrites, countsOf, seedData, FIXTURE, REAL, violations } from './helpers.mjs';

const FIXTURE_FILE = fileURLToPath(new URL('../fixtures/export-sample.json', import.meta.url));   // fileURLToPath statt .pathname: unter Windows sonst doppeltes Laufwerk
const dbCounts = (page) => page.evaluate(async () => {
  const o = {};
  for (const n of await BL.storeAdmin.listCollections()) o[n] = await BL.storeAdmin.count(n);
  return o;
});
/** Zählung ohne die Collections, die der Import bewusst verändert (Kaufstatus, Trigger-ID) oder die die App selbst baut */
const stable = (c) => Object.fromEntries(Object.entries(c).filter(([k]) => !['config', 'snapshot'].includes(k)));

const im = (page) => page.locator('#host-im');

test.describe('Artifact: Sicherung', () => {
  test('Zusammenführen, Export, Ersetzen nur nach Export, Alles löschen', async ({ page }) => {
    test.setTimeout(240000);
    const errors = await openArtifact(page, { seed: null });
    await page.evaluate(async () => { await BL.config.reset(); });
    const data = seedData();
    const want = countsOf(data);

    // 1. Zusammenführen in die (fast) leere Datenbank
    const r1 = await page.evaluate((d) => BL.backup.importJSON(d, { modus: 'zusammenfuehren' }), data);
    expect(r1.ok, r1.fehler).toBe(true);
    const after1 = await dbCounts(page);
    for (const [k, n] of Object.entries(stable(want))) expect(after1[k], 'Collection ' + k).toBe(n);
    expect(await page.evaluate(() => BL.storeAdmin.skipped.length)).toBe(0);
    if (REAL) console.log('Import echter Export: Collections=' + Object.keys(after1).length + ', Dokumente=' + Object.values(after1).reduce((a, b) => a + b, 0));

    // 2. Export: Datei wird zum Speichern angeboten, ist lesbar, Zählung gleich
    await page.evaluate(() => localStorage.removeItem('bl.lastExport'));
    const sh = await page.evaluate(() => BL.backup.share({ alles: true }));
    expect(sh.ok).toBe(true);
    expect(sh.filename).toMatch(/^baseline-export-\d{4}-\d{2}-\d{2}\.json$/);
    const dl = await page.evaluate(() => window.__downloads.map((d) => ({ filename: d.filename, bytes: d.bytes, hasText: d.text != null })));
    expect(dl).toHaveLength(1);
    expect(dl[0].filename).toBe(sh.filename);
    expect(dl[0].hasText).toBe(true);
    const parsed = await page.evaluate(() => BL.backup.parse(window.__downloads[0].text));
    expect(parsed.ok, parsed.fehler).toBe(true);
    for (const [k, n] of Object.entries(stable(parsed.info.counts))) expect(after1[k], 'Export ' + k).toBe(n);
    expect(await page.evaluate(() => localStorage.getItem('bl.lastExport'))).not.toBeNull();

    // 3. Ersetzen ohne frischen Export: abgelehnt, nichts gelöscht
    await page.evaluate(() => localStorage.removeItem('bl.lastExport'));
    await clearWrites(page);
    const r3 = await page.evaluate((d) => BL.backup.importJSON(d, { modus: 'ersetzen' }), FIXTURE);
    expect(r3.ok).toBe(false);
    expect(r3.fehler).toContain('Export');
    expect((await writes(page)).filter((w) => w.startsWith('delete'))).toEqual([]);
    expect(stable(await dbCounts(page))).toEqual(stable(after1));

    // 4. Nach einem Export: Ersetzen löscht und schreibt neu (Fixture)
    await page.evaluate(() => BL.backup.share({}));
    await clearWrites(page);
    const r4 = await page.evaluate((d) => BL.backup.importJSON(d, { modus: 'ersetzen' }), FIXTURE);
    expect(r4.ok, r4.fehler).toBe(true);
    const w4 = await writes(page);
    expect(w4.filter((w) => w.startsWith('delete')).length).toBeGreaterThan(0);
    expect(w4.filter((w) => w.startsWith('set')).length).toBeGreaterThan(0);
    const after4 = await dbCounts(page);
    for (const [k, n] of Object.entries(stable(countsOf(FIXTURE)))) expect(after4[k], 'Ersetzen ' + k).toBe(n);
    for (const k of Object.keys(stable(after4))) expect(countsOf(FIXTURE)[k], 'unerwartete Collection ' + k).toBeGreaterThan(0);
    expect(await violations(page)).toEqual([]);

    // 5. Alles löschen
    await page.evaluate(() => BL.backup.eraseAll({ mitBackups: true, mitSchluesseln: true }));
    expect(await page.evaluate(() => BL.storeAdmin.listCollections())).toEqual([]);
    expect(await page.evaluate(() => window.__fakeDbCount(''))).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Einstellungen: Sicherung exportieren lädt eine Datei herunter; Abbrechen ist kein Fehler', async ({ page }) => {
    const errors = await openArtifact(page);
    await go(page, 'import');
    await im(page).locator('#btn-export').click();
    await expect(im(page).locator('#export-info')).toContainText('Downloads', { timeout: 20000 });
    const d = await page.evaluate(() => window.__downloads);
    expect(d).toHaveLength(1);
    expect(d[0].filename).toMatch(/^baseline-export-\d{4}-\d{2}-\d{2}\.json$/);
    expect(await page.evaluate(() => BL.backup.lastExport())).not.toBeNull();
    await page.evaluate(() => { window.__downloadsFail = { code: 'declined' }; });
    await im(page).locator('#btn-export').click();
    await expect(im(page).locator('#msg')).toContainText('abgebrochen');
    expect(errors).toEqual([]);
  });

  test('Erststart: Einrichtung, „Sicherung einlesen“, Datei wählen, Vorschau, Import; die Daten überleben das Neuladen', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openArtifact(page, { seed: null });
    await page.locator('#host-ob .ob-card:not(.out) [data-a="next"]').click();      // Datenschutz
    await page.locator('#host-ob .ob-card:not(.out) [data-a="import"]').click();    // Sicherung einlesen
    await expect(page.locator('#host-im #btn-datei')).toBeVisible();
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#host-im #btn-datei').click()]);
    await fc.setFiles(FIXTURE_FILE);
    await expect(page.locator('#host-im #s-vorschau')).toBeVisible();
    await expect(page.locator('#host-im #c-modus')).toBeHidden();   // beim Erststart gibt es nur „Ersetzen“
    await page.locator('#host-im #btn-import').click();
    await expect(page.locator('#host-im #s-fertig')).toBeVisible({ timeout: 90000 });
    await expect(page.locator('#host-im #f-titel')).toHaveText('Import abgeschlossen');
    const want = countsOf(FIXTURE);
    const got = await dbCounts(page);
    for (const [k, n] of Object.entries(stable(want))) expect(got[k], k).toBe(n);
    await page.evaluate(() => window.__fakeDbSave());
    await page.reload();
    await page.waitForFunction(() => window.BL && window.BL.ready);
    await page.evaluate(() => BL.ready);
    expect(await page.evaluate(() => BL.firstRun)).toBe(false);
    expect(stable(await dbCounts(page))).toEqual(stable(got));
    expect(errors).toEqual([]);
  });

  test('Import mit Ersetzen über die Importansicht verlangt zuerst einen Export-Download', async ({ page }) => {
    const errors = await openArtifact(page);
    await go(page, 'import');
    await expect(page.locator('#host-im #c-export')).toBeVisible();
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#host-im #btn-datei').click()]);
    await fc.setFiles(FIXTURE_FILE);
    await expect(page.locator('#host-im #s-vorschau')).toBeVisible();
    await expect(page.locator('#host-im #c-modus')).toContainText('Braucht vorher einen Export');
    await expect(page.locator('#host-im #c-modus')).not.toContainText('Einstellungen, Daten');   // F-1: der alte Weg ist entfallen
    expect(await page.locator('#host-im input[name=modus]:checked').getAttribute('value')).toBe('zusammenfuehren');
    await page.locator('#host-im input[name=modus][value=ersetzen]').check();
    await page.locator('#host-im #opt-bestaetigt').check();
    await page.evaluate(() => localStorage.removeItem('bl.lastExport'));
    await clearWrites(page);
    await page.locator('#host-im #btn-import').click();
    await expect(page.locator('#host-im #s-fertig')).toBeVisible({ timeout: 60000 });
    await expect(page.locator('#host-im #f-titel')).toHaveText('Import nicht abgeschlossen');
    await expect(page.locator('#host-im #f-text')).toContainText('Export erstellen');
    await expect(page.locator('#host-im #f-text')).toContainText('Mehr → Sicherung & Import');
    await expect(page.locator('#host-im #f-text')).not.toContainText('Einstellungen');   // F-1: nicht mehr der entfallene Weg „Einstellungen, Daten, Sicherung exportieren“
    expect((await writes(page)).filter((w) => w.startsWith('delete'))).toEqual([]);
    // der Knopf führt direkt zu „Export erstellen“ (Fokus auf dem Export-Knopf)
    await expect(page.locator('#host-im #btn-weiter')).toHaveText('Export erstellen');
    await page.locator('#host-im #btn-weiter').click();
    await expect(page.locator('#host-im #s-wahl')).toBeVisible();
    await expect(page.locator('#host-im #btn-export')).toBeFocused();
    expect(errors).toEqual([]);
  });
});
