/* Protokolle 2.31.0: Seite „Protokolle“ (eine Zeile je Bereich, Knopf Anlegen/Wechseln), Reparatur der Migration, Protokolle im Dock.
   Synthetische Daten. Bilder: test-results/protokolle/. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/protokolle');
fs.mkdirSync(OUT, { recursive: true });

async function openApp(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.protokolle);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
async function seed(page) {
  await page.evaluate(async () => {
    const d = await BL.store('');
    const heute = BL.util.day.ymd(), gestern = BL.util.day.addDays(heute, -1), vor3 = BL.util.day.addDays(heute, -3);
    await d.doc('beispieltag/standard').set({ name: '1500 kcal', ziel_kcal: 1500 });
    await d.doc('sp_items/kreatin').set({ name: 'Kreatin', status: 'aktiv', einnahmezeit: ['morgens'] });
    await d.doc('pf_routinen/abend').set({ name: 'Abends', aktiv: true });
    await d.doc('injektionen/i1').set({ datum: vor3, praeparat: 'Retatrutide', dosis_mg: 2 });
    await d.doc('pz_morgen/' + gestern).set({ datum: gestern });
  });
}
const P = (page, js) => page.evaluate(js);

test.describe('Protokolle-Seite', () => {
  test('Leere Bereiche zeigen „Anlegen“; Anlegen aktiviert das Protokoll aus den Daten', async ({ page }) => {
    const errors = await openApp(page);
    await seed(page);
    await P(page, async () => { await BL.protokolle.start(); BL.nav.go('protokolle'); });
    const root = page.locator('#host-pt');
    await expect(root.locator('.pt-z').first()).toBeVisible();
    await page.waitForTimeout(400);
    /* Supplements, Haut, Messung, Injektion: beim ersten Start nicht migriert (BL.firstRun) oder migriert; jede Zeile hat genau einen Knopf */
    const zeilen = await root.locator('.pt-z').count();
    expect(zeilen).toBeGreaterThanOrEqual(6);
    expect(await root.locator('.pt-z .pt-k').count()).toBe(zeilen);
    await page.screenshot({ path: path.join(OUT, 'heute-vorher-390.png'), fullPage: true });
    /* Ein leerer Bereich: Anlegen -> aktiv */
    const anlegen = root.locator('.pt-k[data-anlegen="supplements"]');
    if (await anlegen.count()) {
      await anlegen.click();
      await page.waitForFunction(() => BL.protokolle.aktiveReihen('supplements', BL.util.day.ymd()).length === 1, null, { timeout: 8000 });
      await page.keyboard.press('Escape');
    }
    expect(await P(page, () => BL.protokolle.aktiveReihen('supplements', BL.util.day.ymd()).length)).toBe(1);
    /* Kein waagerechtes Scrollen bei 320 px */
    await page.setViewportSize({ width: 320, height: 700 });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: path.join(OUT, 'heute-320.png'), fullPage: true });
    /* Reiter „Alle“: Protokolle je Bereich und darunter die Phasen */
    await root.locator('#ptSeg [data-panel-for="reihen"]').click();
    await expect(root.locator('#ptPhasen')).toBeAttached();
    expect(await root.locator('#ptSeg [data-panel-for]').count()).toBe(3);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(OUT, 'alle-390.png'), fullPage: true });
    expect(errors).toEqual([]);
  });

  test('Migration nach Abbruch: fehlende Bereiche werden nachgeholt', async ({ page }) => {
    const errors = await openApp(page);
    await seed(page);
    const r = await P(page, async () => {
      const d = await BL.store('');
      /* Stand wie live 2.29.0: Ernährung migriert, Meta „fertig“ (Version 1), sonst nichts */
      await d.doc('pr_reihen/e1').set({ bereich: 'ernaehrung', name: '1500 kcal', protokolle: ['pe1'], regel: { art: 'fest', start: '2026-11-01' } });
      await d.doc('pr_protokolle/pe1').set({ bereich: 'ernaehrung', reihe: 'e1', name: '1500 kcal', inhalt: { beispieltag: 'standard' }, schritte: [], version: 1, ab: '2026-11-01' });
      await d.doc('pr_aktiv/ernaehrung').set({ bereich: 'ernaehrung', verlauf: [{ ab: '2026-11-01', reihen: ['e1'], seq: 1 }] });
      await d.doc('pr_meta/stand').set({ migriert: 1, version: 1 });
      await BL.protokolle.start();
      await BL.protokolle.migrieren();
      const h = BL.util.day.ymd();
      return ['ernaehrung', 'supplements', 'pflege', 'messung', 'injektion'].map((b) => BL.protokolle.aktiveReihen(b, h).length);
    });
    expect(r).toEqual([1, 1, 1, 1, 1]);
    expect(errors).toEqual([]);
  });

  test('2.41.3: fehlt der Stand (Lesefehler nach Update), werden vorhandene Protokolle nicht doppelt angelegt', async ({ page }) => {
    const errors = await openApp(page);
    await seed(page);
    const r = await P(page, async () => {
      const d = await BL.store('');
      await d.doc('pr_reihen/s1').set({ bereich: 'supplements', name: 'Basis', protokolle: ['ps1'], regel: { art: 'fest', start: '2026-11-01' } });
      await d.doc('pr_protokolle/ps1').set({ bereich: 'supplements', reihe: 's1', name: 'Basis', inhalt: {}, schritte: [], version: 1, ab: '2026-11-01' });
      await BL.protokolle.start();
      await BL.protokolle.migrieren();
      const q = await d.collection('pr_protokolle').get();
      return q.docs.length;
    });
    expect(r).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Dock: Protokolle ist wählbar und öffnet die Seite', async ({ page }) => {
    const errors = await openApp(page);
    await P(page, async () => { await BL.config.save({ dock: ['training', 'koerper', 'protokolle'] }); BL.nav.go('uebersicht'); });
    await expect(page.locator('#tabs .dk[data-tab="protokolle"]')).toBeVisible();
    await page.locator('#tabs .dk[data-tab="protokolle"]').click();
    await expect(page.locator('#tabs .dk[data-tab="protokolle"]')).toHaveAttribute('aria-selected', 'true');
    expect(await page.locator('#tabs .dk[data-tab="protokolle"]').getAttribute('aria-label')).toBe('Protokolle');
    await page.locator('#dock').screenshot({ path: path.join(OUT, 'dock-390.png') });
    expect(errors).toEqual([]);
  });
  test('Injektion aus Supplements: ohne „injektionen“ werden aktive Einträge mit Form Injektion ein Protokoll (2.33.1)', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(async () => {
      const d = await BL.store(''), h = BL.util.day.ymd();
      const wd = new Date(h + 'T12:00:00').getDay() || 7, anders = wd === 1 ? 2 : 1;
      await d.doc('sp_items/trt').set({ name: 'TRT (Testosteron)', status: 'aktiv', form: 'Injektion s.c.', einnahmezeit: ['Morgens'] });
      await d.doc('sp_items/reta').set({ name: 'Retatrutide', status: 'aktiv', form: 'Injektion s.c., Pen', einnahmezeit: ['Morgens'], wochentage: [anders] });
      await d.doc('sp_items/kreatin').set({ name: 'Kreatin', status: 'aktiv', form: 'Pulver', einnahmezeit: ['Morgens'] });
      await d.doc('sp_log/' + h + '_morgens').set({ datum: h, items: { trt: true }, zeit: 'Morgens' });
    });
    await P(page, async () => { await BL.protokolle.start(); await BL.protokolle.standardAnlegen('injektion', { aktivieren: true }); });
    const r = await P(page, async () => { const h = BL.util.day.ymd(); const rs = BL.protokolle.aktiveReihen('injektion', h); const tg = await BL.protokolle.tag(h);
      const b = tg.bereiche.find((x) => x.bereich === 'injektion'); return { namen: rs.map((x) => x.name), stand: b && b.eintraege[0] && b.eintraege[0].stand }; });
    expect(r.namen).toEqual(['Retatrutide + TRT']);
    /* Retatrutide ist heute nicht fällig (anderer Wochentag), TRT ist laut sp_log genommen */
    expect(r.stand).toEqual({ erledigt: 1, gesamt: 1 });
    expect(errors).toEqual([]);
  });
});
