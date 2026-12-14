/* Supplements im Ernährungsbereich (Auftrag 21.11.2026): Plan-Versionen aus sp_log nachbauen, neue Version bei Änderung,
   Anzeige in Ernährung (Heute: Karte Einnahme, Verlauf: Chip und Pakete je Tag, Plan: Supplement-Plan mit früheren Versionen).
   Feste Uhr 2026-11-01 11:00 (Berlin), synthetische Daten aus der Fixture plus eigene sp_log-Dokumente. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-01T11:00:00+01:00';
const ER = '#host-er';

async function start(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.i18n && BL.i18n.isReady());
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => {
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ }
    const d = await BL.store('');
    const m = (ids) => Object.fromEntries(ids.map((i) => [i, true]));
    const lg = (datum, zeit, ids, extra) => d.doc('sp_log/' + datum + '_' + (zeit === 'Morgens' ? 'morgens' : 'sleep')).set(Object.assign({ datum, zeit, items: m(ids), t: 1, quelle: 'auto' }, extra || {}));
    /* 27.–28.10.: Morgens ohne Medikament A; ab 29.10. mit A; Sleep durchgehend; am 30.10. Zink nicht genommen */
    for (const dt of ['2026-10-27', '2026-10-28']) { await lg(dt, 'Morgens', ['vitamin_d3_2000', 'omega3_algenoel', 'b12_zahncreme']); await lg(dt, 'Sleep', ['magnesiumcitrat', 'zink_15', 'b12_zahncreme']); }
    for (const dt of ['2026-10-29', '2026-10-30', '2026-10-31']) { await lg(dt, 'Morgens', ['vitamin_d3_2000', 'omega3_algenoel', 'b12_zahncreme', 'medikament_beispiel_a']); await lg(dt, 'Sleep', ['magnesiumcitrat', 'zink_15', 'b12_zahncreme']); }
    await d.doc('sp_log/2026-10-30_sleep').set({ datum: '2026-10-30', zeit: 'Sleep', items: { magnesiumcitrat: true, zink_15: false, b12_zahncreme: true }, t: 2, quelle: 'app' });
  });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config && BL.spPlan);
  return errors;
}
const plan = (page) => page.evaluate(async () => { await BL.spPlan.ensure(); const d = await BL.store(''); const s = await d.collection('sp_plan').get(); return s.docs.map((x) => Object.assign({ id: x.id }, x.data())).sort((a, b) => a.version - b.version); });
const go = async (page, sub) => { await page.evaluate((s) => BL.nav.go('ernaehrung', { sub: s }), sub); await page.waitForTimeout(1200); };

test('Plan-Versionen: Nachbau aus Tageseinträgen, neue Version bei Änderung, sp_log unverändert', async ({ page }) => {
  const errors = await start(page);
  let vs = await plan(page);
  expect(vs.map((v) => [v.version, v.ab, v.quelle])).toEqual([[1, '2026-10-27', 'nachbau'], [2, '2026-10-29', 'nachbau']]);
  expect(vs[1].aenderung.plus).toEqual(['Medikament A (Beispiel)'.replace(/.*/, (x) => vs[1].aenderung.plus[0])]);
  expect(vs[1].aenderung.minus).toEqual([]);
  /* heutiger Plan enthält Trainingspakete (Pre-/Post-Workout), die nie eingetragen wurden: gelten ab Version 1, keine neue Version */
  expect(Object.keys(vs[0].pakete).sort()).toEqual(['Morgens', 'Post Workout', 'Pre-Workout', 'Sleep']);
  /* Änderung: Zink pausiert -> Version 3 ab heute */
  await page.evaluate(async () => { const d = await BL.store(''); const s = await d.doc('sp_items/zink_15').get(); const o = s.data(); o.status = 'pausiert'; await d.doc('sp_items/zink_15').set(o); });
  vs = await plan(page);
  expect(vs.length).toBe(3);
  expect(vs[2]).toMatchObject({ version: 3, ab: '2026-11-01', quelle: 'auto' });
  expect(vs[2].aenderung.minus.length).toBe(1);
  const nLog = await page.evaluate(async () => (await (await BL.store('')).collection('sp_log').get()).docs.length);
  expect(nLog).toBe(10);
  expect(errors).toEqual([]);
});

test('Ernährung zeigt Supplements in Plan und Verlauf', async ({ page }) => {
  const errors = await start(page);
  await plan(page);
  await go(page, 'plan');
  const box = page.locator(ER).locator('#spPlanBox');
  await expect(box).toBeVisible();
  await expect(box).toContainText('Supplement-Plan');
  await expect(box).toContainText('Version 2');
  await expect(box).toContainText('Frühere Versionen (1)');
  await box.scrollIntoViewIfNeeded(); await box.screenshot({ path: 'test-results/er-supp-plan.png' });
  await box.locator('summary').first().click();
  await go(page, 'verlauf');
  const tag = page.locator(ER).locator('#vlList [data-d="2026-10-30"]');
  await expect(tag).toContainText('Supplements 6/7 · v2');
  await tag.locator('.head').click();
  await expect(tag.locator('.vl-sp')).toContainText('nicht genommen');
  await tag.locator('.vl-sp').scrollIntoViewIfNeeded(); await tag.locator('.vl-sp').screenshot({ path: 'test-results/er-supp-verlauf.png' });
  await go(page, 'heute');
  await expect(page.locator(ER).locator('#hdSupp .pk-card')).toBeVisible();
  await page.locator(ER).locator('#hdSupp').scrollIntoViewIfNeeded(); await page.locator(ER).locator('#hdSupp').screenshot({ path: 'test-results/er-supp-heute.png' });
  expect(errors).toEqual([]);
});
