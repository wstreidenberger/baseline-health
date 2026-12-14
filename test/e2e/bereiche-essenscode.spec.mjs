/* Paket A mit den Essens-Codes (Anmeldungen mit bereich "health"): ohne Gesundheit verschwinden „Code scannen“ und „Essens-Codes“
   aus der Erweiterungsliste und der Suche, mit Gesundheit stehen sie im Plus-Blatt von Ernährung ganz oben. Feste Uhr 2026-11-13 12:00. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-13T12:00:00+01:00';
const ER = '#host-er';

async function openApp(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { localStorage.setItem('bl.lang', 'de'); } catch (e) { /* egal */ } });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config && BL.bereiche && BL.essenscodeUi && BL.search);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } await BL.snapshot.build(); });
  return errors;
}
const setAreas = async (page, b) => {
  const r = await page.evaluate(async (x) => { const r = await BL.bereiche.setzeAlle(x); await BL.snapshot.build(); return r; }, b);
  expect(r.ok).toBe(true);
};
const suche = (page) => page.evaluate(async () => { const idx = await BL.search.index(); return idx.filter((e) => /essenscode/.test(e.id)).map((e) => e.title); });
const ext = (page) => page.evaluate(() => BL.ui.ext.list('ernaehrung:plus').map((e) => e.id).filter((i) => /essenscode/.test(i)));

test('Ohne Gesundheit: Essens-Codes weder in der Erweiterungsliste noch in der Suche', async ({ page }) => {
  test.setTimeout(90000);
  const errors = await openApp(page);
  await setAreas(page, { training: true, health: false, skin: true, coach: true });
  expect(await ext(page)).toEqual([]);
  expect(await suche(page)).toEqual([]);
  await page.evaluate(() => BL.search.open('code')); await page.waitForTimeout(700);
  const rows = await page.evaluate(() => [...document.querySelectorAll('#bl-search .bls-row b')].map((e) => e.textContent));
  expect(rows).not.toContain('Code scannen'); expect(rows).not.toContain('Essens-Codes');
  expect(errors).toEqual([]);
});

test('Mit Gesundheit: beide Einträge in Liste, Suche und ganz oben im Plus-Blatt von Ernährung', async ({ page }) => {
  test.setTimeout(90000);
  const errors = await openApp(page);
  await setAreas(page, { training: false, health: true, skin: false, coach: false });
  expect(await ext(page)).toEqual(['essenscode-scan', 'essenscode-liste']);
  expect((await suche(page)).sort()).toEqual(['Code scannen', 'Essens-Codes']);
  await page.evaluate(() => BL.nav.go('ernaehrung'));
  await page.waitForSelector(`${ER} #hdToday`, { state: 'attached' });
  await page.waitForFunction(() => !!(BL.er && BL.er.today && BL.er.today()), null, { timeout: 15000 });
  await page.waitForTimeout(500);
  await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
  const items = await page.locator(`${ER} .sheet .menu button span`).allTextContents();
  expect(items.slice(0, 2)).toEqual(['Code scannen', 'Essens-Codes']);
  expect(errors).toEqual([]);
});

test('Gesundheit aus und wieder an: Einträge kehren zurück', async ({ page }) => {
  test.setTimeout(90000);
  const errors = await openApp(page);
  await setAreas(page, { training: true, health: false, skin: false, coach: false });
  expect(await ext(page)).toEqual([]);
  await setAreas(page, { training: true, health: true, skin: false, coach: false });
  expect(await ext(page)).toEqual(['essenscode-scan', 'essenscode-liste']);
  expect(errors).toEqual([]);
});
