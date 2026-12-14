/* Supps & Meds, Verwalten-Liste: Unterzeile zeigt die Dosierung, gekürzt bis zum ersten " = " oder auf 60 Zeichen.
   Synthetische Daten (Testmittel A, B, C, L), feste Uhr. */
import { test, expect } from '@playwright/test';

const DO = { now: '2026-11-12T11:00:00+01:00', today: '2026-11-12' };   /* Donnerstag */
const DI = { now: '2026-11-10T11:00:00+01:00', today: '2026-11-10' };   /* Dienstag */
const A = { id: 'ta', name: 'Testmittel A', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '2 Kapseln = 500 mg Wirkstoff' };
const L = { id: 'tl', name: 'Testmittel L', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Abends'], dosierung: 'x'.repeat(70) };
const B = { id: 'tb', name: 'Testmittel B', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Morgens'], wochentage: [1, 4], dosierung: '1 Tablette' };
const C = { id: 'tc', name: 'Testmittel C', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Sleep'], wochentage: [7] };
const sp = (page) => page.locator('#host-sp');
const ov = (page) => page.locator('#host-ov');

async function start(page, tag, items, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(tag.now));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.supps);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async ([theme, lang]) => {
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); localStorage.setItem('bl.theme', theme || 'dark'); } catch (e) { /* egal */ }
  }, [o.theme, o.lang || null]);
  if (o.lang || o.theme) { await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.supps && BL.storeAdmin); await page.evaluate(() => BL.storeAdmin.clearAll()); }
  await seed(page, items, o.extra);
  return errors;
}
const seed = (page, items, extra) => page.evaluate(async ({ items, extra }) => {
  const s = await BL.store('');
  for (const it of items) { const { id, ...r } = it; await s.doc('sp_items/' + id).set(r); }
  for (const [p, d] of Object.entries(extra || {})) await s.doc(p).set(d);
}, { items, extra });
const go = async (page, sub) => { await page.evaluate((s) => BL.nav.go('supplements', { sub: s }), sub || 'heute'); await page.waitForTimeout(700); };
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('Liste zeigt Dosierung gekürzt in der Unterzeile', async ({ page }) => {
  const errors = await start(page, DO, [A, B, C, L]);
  await go(page, 'verwalten');
  const row = (n) => sp(page).locator('#list .mk', { hasText: n }).locator('.dos-k');
  await expect(row('Testmittel A')).toHaveText('2 Kapseln');
  await expect(row('Testmittel A')).toHaveAttribute('title', '2 Kapseln = 500 mg Wirkstoff');
  await expect(row('Testmittel B')).toHaveText('1 Tablette');
  await expect(row('Testmittel B')).not.toHaveAttribute('title', /.+/);
  await expect(sp(page).locator('#list .mk', { hasText: 'Testmittel B' }).locator('.wt-k')).toHaveText('Mo, Do');
  await expect(row('Testmittel C')).toHaveCount(0);
  const t = await row('Testmittel L').textContent();
  expect(t.length).toBe(60);
  expect(t.endsWith('…')).toBe(true);
  expect(await noHScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});
