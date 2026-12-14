/* 2.40.2 (Nutzer 26.11.): Zirkel per Antippen statt Ziehen. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, rootEval, dbPlan, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel', BR = 'Brustmaschine eng', BC = 'Bizeps Curl Kabel';
const tap = async (page, name) => { await tl(page).locator('.zksel-x', { hasText: name }).first().click(); await page.waitForTimeout(80); };

test('Training: „Zirkel bilden“, 3 Übungen antippen = Zirkel in Einheit und Plan', async ({ page }) => {
  test.setTimeout(120000);
  const plan = mkPlan([FP, AR, BR, BC], {});
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  await tl(page).locator('[data-zksel="s"]').first().click(); await page.waitForTimeout(200);
  await expect(tl(page).locator('.zksel')).toHaveCount(1);
  await tap(page, FP); await tap(page, BC); await tap(page, AR);
  await expect(tl(page).locator('.zksel-x[aria-pressed="true"]')).toHaveCount(3);
  await tl(page).locator('[data-zkok]').click(); await page.waitForTimeout(300);
  await expect.poll(async () => ((await dbPlan(page)).zirkel || []).map((z) => z.ex.join('>')), { timeout: 5000 }).toEqual([[FP, BC, AR].join('>')]);
  expect(await rootEval(page, (r) => r.querySelectorAll('.segs button').length)).toBe(2);
  await tl(page).locator('[data-mode]').click(); await page.waitForTimeout(200);
  expect(await rootEval(page, (r) => [...r.querySelectorAll('.zkhead .sstabs button span')].map((s) => s.textContent))).toHaveLength(3);
  expect(errors).toEqual([]);
});

test('Training: 2 Übungen antippen = Paar; Abbrechen schließt', async ({ page }) => {
  test.setTimeout(120000);
  const plan = mkPlan([FP, AR, BR], {});
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  await tl(page).locator('[data-zksel="s"]').first().click(); await page.waitForTimeout(200);
  await tl(page).locator('[data-zkno]').click(); await page.waitForTimeout(150);
  await expect(tl(page).locator('.zksel')).toHaveCount(0);
  await tl(page).locator('[data-zksel="s"]').first().click(); await page.waitForTimeout(200);
  await tap(page, BR); await tap(page, FP);
  await tl(page).locator('[data-zkok]').click(); await page.waitForTimeout(300);
  expect(await rootEval(page, (r) => r.querySelectorAll('.segs button.pr').length)).toBe(1);
  expect(errors).toEqual([]);
});

test('Start-Liste: Zirkel bilden über Muskelgruppen; Einheit startet als Zirkel', async ({ page }) => {
  test.setTimeout(120000);
  const plan = mkPlan([FP, AR, BR, BC], {});
  plan.blocks = [{ grp: 'Schultern', rotate: [[FP, AR]] }, { grp: 'Brust', rotate: [[BR]] }, { grp: 'Arme', rotate: [[BC]] }];
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await goTl(page);
  { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click(); await page.waitForTimeout(300);
  await tl(page).locator('[data-zksel="start"]').click(); await page.waitForTimeout(200);
  await tap(page, FP); await tap(page, BC); await tap(page, BR); await tap(page, AR);
  await tl(page).locator('[data-zkok]').click(); await page.waitForTimeout(300);
  await expect.poll(async () => ((await dbPlan(page)).zirkel || [{ ex: [] }])[0].ex.length, { timeout: 5000 }).toBe(4);
  await tl(page).locator('#b-start').click(); await expect(tl(page).locator('#liveh')).toBeVisible();
  expect(await rootEval(page, (r) => r.querySelectorAll('.segs button').length)).toBe(1);
  expect(errors).toEqual([]);
});
