/* 2.41.3 (Nutzer 26.11.): „Nachricht an Coach“ im Blatt „Wie war’s?“ schickt die Notiz mit Übung und Sätzen als Frage an den Coach; ohne Haken nichts */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, fillSet, tl, readFocus } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const PB = 'Pulldown breit';
test('Haken an: Notiz geht an den Coach, Einheit bleibt offen', async ({ page }) => {
  const plan = mkPlan([PB]);
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  await page.evaluate(() => { window.__cp = []; BL.on('coachprompt', (t) => window.__cp.push(t)); });
  const n = (await readFocus(page)).sets.length;
  for (let i = 0; i < n - 1; i++) await fillSet(page, i, 50, 10);
  const row = tl(page).locator('.focus .set').nth(n - 1);
  await row.locator('[data-f="kg"]').fill('50'); await row.locator('[data-f="reps"]').fill('9'); await row.locator('[data-chk]').click();
  await expect(tl(page).locator('[data-coachq]')).toBeVisible();
  await tl(page).locator('.fb-sheet [data-exnext], .fb [data-exnext]').last().fill('Zieht in die Kniekehle. Normal?');
  await tl(page).locator('[data-coachq]').check();
  await tl(page).locator('[data-fbdone]').click(); await page.waitForTimeout(400);
  const cp = await page.evaluate(() => window.__cp);
  expect(cp.length).toBe(1);
  expect(cp[0]).toContain('Pulldown'); expect(cp[0]).toContain('Zieht in die Kniekehle. Normal?'); expect(cp[0]).toContain('50×9');
  const s = await page.evaluate(async () => { const st = await BL.store(''); await new Promise((r) => setTimeout(r, 1200)); const q = await st.collection('sessions').get(); return q.docs.map((x) => x.data()).find((x) => !x.finished); });
  expect(s && !s.finished).toBe(true);
  expect(errors.filter((e) => !/coach/i.test(e))).toEqual([]);
});
