/* P1 (24.11.2026): Neuladen und App-Wechsel mitten in der Einheit. Erledigte Sätze bleiben, die Einheit läuft weiter. */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, fillSet, readFocus, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';
test('Einheit übersteht App-Wechsel und Neuladen', async ({ page }) => {
  test.setTimeout(90000);
  const plan = mkPlan(['Beinstrecker', 'Beinbeuger liegend', 'Pulldown breit']);
  const errs = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  await fillSet(page, 0, 41, 9); await page.waitForTimeout(300);
  const vor = await readFocus(page);
  expect(vor.sets[0].on).toBe(true);
  /* App-Wechsel: Seite verdeckt und wieder sichtbar */
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(300);
  expect((await readFocus(page)).sets[0]).toMatchObject({ on: true });
  /* Neuladen (App vom System beendet) */
  await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
  await goTl(page);
  await expect.poll(async () => { const f = await readFocus(page); return f && f.name; }, { timeout: 10000 }).toBe(vor.name);
  const nach = await readFocus(page);
  expect(nach.sets[0].on).toBe(true);
  expect(nach.sets[0].kg[0] || nach.sets[0].kg[1]).toMatch(/41/);
  expect(nach.sets[0].reps[0] || nach.sets[0].reps[1]).toMatch(/9/);
  expect(errs).toEqual([]);
});
test('Pause läuft bei gesperrtem Bildschirm weiter', async ({ page }) => {
  test.setTimeout(60000);
  const plan = mkPlan(['Beinstrecker', 'Beinbeuger liegend']);
  await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  await fillSet(page, 0, 41, 9); await page.waitForTimeout(300);
  const sek = () => page.evaluate(() => { const t = BL.nav.root('tl').querySelector('#b-timer .bl2-rt-t'); const m = t && t.textContent.match(/(\d+):(\d+)/); return m ? +m[1] * 60 + +m[2] : null; });
  const a = await sek(); expect(a).toBeGreaterThan(20);
  /* Handy sperrt: Uhr springt 20 s weiter, ohne dass Ticks laufen */
  await page.clock.setFixedTime(new Date(Date.parse('2026-11-10T11:00:00+01:00') + 20000));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(100);
  const b = await sek();
  expect(a - b).toBeGreaterThanOrEqual(19);
});
