/* 2.40.1 (Nutzer 26.11.): Zirkel per Ziehen. Übung auf ein Paar ziehen = Zirkel mit 3, dann 4 Übungen, auch aus verschiedenen Muskelgruppen.
   Synthetische Daten (test/helpers/tl-seed-daten.mjs). */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, rootEval, dbPlan, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel', BR = 'Brustmaschine eng', BC = 'Bizeps Curl Kabel';

async function zieh(page, selA, selB, f) {
  const box = (sel) => rootEval(page, (r, s) => { const row = r.querySelector(s), g = row.querySelector('[data-grip]'), gb = (g || row).getBoundingClientRect(), rb = row.getBoundingClientRect(); return { gx: gb.x + gb.width / 2, gy: gb.y + gb.height / 2, top: rb.top, h: rb.height }; }, sel);
  await rootEval(page, (r, s) => { const b = r.querySelector(s); window.scrollBy(0, b.getBoundingClientRect().top - 120); }, selB); await page.waitForTimeout(150);
  const A = await box(selA), B = await box(selB); await page.mouse.move(A.gx, A.gy); await page.mouse.down();
  const ty = B.top + B.h * f; for (let i = 1; i <= 10; i++) { await page.mouse.move(A.gx, A.gy + (ty - A.gy) * i / 10); await page.waitForTimeout(16); }
  await page.mouse.up(); await page.waitForTimeout(300);
}
const zeile = (n) => '[data-dn="' + n + '"][data-dg="s"]';

test('„Alle Übungen“: Übung auf Paar ziehen = Zirkel mit 3, dann 4 Übungen; Plan merkt den Zirkel', async ({ page }) => {
  test.setTimeout(120000);
  const plan = mkPlan([FP, AR, BR, BC], {}, { supersets: [[FP, AR]], supersetsWechsel: [[FP, AR]] });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  await tl(page).locator('[data-mode]').click(); await page.waitForTimeout(200);
  await expect(tl(page).locator('.lpair')).toHaveCount(1);
  /* Index der ersten Einzelzeile nach dem Paar */
  const einzel = async () => rootEval(page, (r) => { const x = [...r.querySelectorAll('.lrw[data-dn]')].find((e) => !/Zirkel/.test(e.textContent)); return x ? x.dataset.dn : null; });
  const paar = await rootEval(page, (r) => r.querySelector('.lpair').dataset.dn);
  let e = await einzel();
  await zieh(page, zeile(e), zeile(paar), 0.5);
  await expect.poll(async () => ((await dbPlan(page)).zirkel || []).length, { timeout: 5000 }).toBe(1);
  expect((await dbPlan(page)).zirkel[0].ex.length).toBe(3);
  expect((await dbPlan(page)).supersets || []).toEqual([]);
  expect(await rootEval(page, (r) => r.querySelectorAll('.segs button').length)).toBe(2);
  /* vierte Übung auf ein Zirkel-Glied ziehen */
  e = await einzel();
  const glied = await rootEval(page, (r) => [...r.querySelectorAll('.lrw[data-dn]')].find((x) => /Zirkel/.test(x.textContent)).dataset.dn);
  await zieh(page, zeile(e), zeile(glied), 0.5);
  await expect.poll(async () => ((await dbPlan(page)).zirkel || [{ ex: [] }])[0].ex.length, { timeout: 5000 }).toBe(4);
  expect(((await dbPlan(page)).zirkel || []).length).toBe(1);
  expect(await rootEval(page, (r) => r.querySelectorAll('.segs button').length)).toBe(1);
  await tl(page).locator('[data-mode]').click(); await page.waitForTimeout(200);
  expect(await rootEval(page, (r) => r.querySelectorAll('.zkhead .sstabs button').length)).toBe(4);
  expect(errors).toEqual([]);
});

test('Start-Liste: Übung auf Paar ziehen = Zirkel', async ({ page }) => {
  test.setTimeout(120000);
  const plan = mkPlan([FP, AR, BR], {}, { supersets: [[FP, AR]], supersetsWechsel: [[FP, AR]] });
  plan.blocks = [{ grp: 'Schultern', rotate: [[FP, BR, AR]] }];
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await goTl(page);
  { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click(); await page.waitForTimeout(300);
  await expect(tl(page).locator('.pexpair')).toHaveCount(1);
  const einz = await rootEval(page, (r) => r.querySelector('.pick .pexr[data-dn]').dataset.dn);
  const pr = await rootEval(page, (r) => r.querySelector('.pick .pexpair').dataset.dn);
  await zieh(page, '.pick [data-dn="' + einz + '"]', '.pick .pexpair[data-dn="' + pr + '"]', 0.5);
  await expect.poll(async () => ((await dbPlan(page)).zirkel || []).length, { timeout: 5000 }).toBe(1);
  await expect(tl(page).locator('.pexzk .pexr')).toHaveCount(3);
  expect(errors).toEqual([]);
});
