/* 2.41.2 (Nutzer 26.11.): Satz löschen per Wischen nach links statt ×; kurzes Wischen löscht nicht, „Rückgängig“ holt den Satz zurück */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const PB = 'Pulldown breit';
test('Wischen nach links löscht den Satz, kurz wischen nicht, × unsichtbar, Rückgängig', async ({ page }) => {
  const plan = mkPlan([PB]);
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const n0 = (await readFocus(page)).sets.length;
  const row = tl(page).locator('.focus .set').last();
  const del = row.locator('[data-del]');
  const bb = await del.boundingBox(); expect(bb.width).toBeLessThanOrEqual(2);
  const swipe = async (dx) => { const b = await row.boundingBox(), y = b.y + 12, x = b.x + b.width - 20;
    await page.mouse.move(x, y); await page.mouse.down(); for (let k = 1; k <= 8; k++) await page.mouse.move(x + (dx * k) / 8, y); await page.mouse.up(); await page.waitForTimeout(250); };
  await swipe(-40);
  expect((await readFocus(page)).sets.length).toBe(n0);
  await swipe(-200);
  expect((await readFocus(page)).sets.length).toBe(n0 - 1);
  await expect(tl(page).locator('#toast [data-undo]')).toBeVisible();
  await tl(page).locator('#toast [data-undo]').click(); await page.waitForTimeout(200);
  expect((await readFocus(page)).sets.length).toBe(n0);
  expect(errors).toEqual([]);
});
