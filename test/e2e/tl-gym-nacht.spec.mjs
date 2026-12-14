/* Gym-Test 27.11.2026 (Haiku-Tester mit Kopie echter Daten): Eingabe, Doppeltipp, Satzfolge. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus, fillSet, rootEval, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const PB = 'Pulldown breit', CS = 'Bizeps Curl Kabel', TS = 'Trizeps Pushdown Seil';
const live = (page) => page.evaluate(async () => { await new Promise((r) => setTimeout(r, 900)); const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.map((x) => x.data()).find((x) => !x.finished); });

test('ungültige Eingabe wird nicht still gespeichert, Doppeltipp nimmt den Haken nicht zurück', async ({ page }) => {
  const plan = mkPlan([PB]);
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const row = tl(page).locator('.focus .set').nth(0);
  await row.locator('[data-f="kg"]').fill('1,2,5');
  await row.locator('[data-chk]').click();
  await expect(row).not.toHaveClass(/\bon\b/);
  await expect(row.locator('[data-f="kg"]')).toHaveClass(/\bbad\b/);
  await row.locator('[data-f="kg"]').fill('62,5');
  await expect(row.locator('[data-f="kg"]')).not.toHaveClass(/\bbad\b/);
  await row.locator('[data-f="reps"]').fill('8,5');
  await row.locator('[data-chk]').click();
  await expect(row).not.toHaveClass(/\bon\b/);
  await row.locator('[data-f="reps"]').fill('8');
  await row.locator('[data-chk]').dblclick();
  await expect(row).toHaveClass(/\bon\b/);
  let s = await live(page);
  expect(s.ex[0].sets[0]).toMatchObject({ kg: 62.5, reps: 8, done: true });
  await page.waitForTimeout(500);
  await row.locator('[data-chk]').click();                           /* bewusst später: zurücknehmen geht */
  await expect(row).not.toHaveClass(/\bon\b/);
  expect(errors).toEqual([]);
});

test('Satzfolge: Haken zurück setzt „jetzt“ neu, „Satz fertig“ trifft die markierte Zeile, Pause der Folge, Nummer nicht zu W', async ({ page }) => {
  const plan = mkPlan([CS, TS], {}, { zirkel: [{ ex: [CS, TS], seq: [{ n: CS, p: 15 }, { n: TS, p: 15 }, { n: CS, p: 15 }, { n: TS, p: 90 }] }] });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  expect(await rootEval(page, (r) => r.querySelector('.rmeta') ? r.querySelector('.rmeta').textContent : '')).toMatch(/0:15/);
  const rows = tl(page).locator('.focus .set');
  await fillSet(page, 0, 20, 10);
  expect(await rootEval(page, (r) => [...r.querySelectorAll('.focus .set')].findIndex((x) => x.classList.contains('zqcur')))).toBe(1);
  await page.waitForTimeout(500);
  await rows.nth(0).locator('[data-chk]').click();                  /* zurücknehmen */
  await page.waitForTimeout(200);
  expect(await rootEval(page, (r) => [...r.querySelectorAll('.focus .set')].findIndex((x) => x.classList.contains('zqcur')))).toBe(0);
  /* Nummer antippen: bleibt Arbeitssatz */
  await rows.nth(0).locator('[data-tag]').click(); await page.waitForTimeout(200);
  const s = await live(page);
  expect(s.ex.find((x) => x.name === CS).sets.map((x) => x.tag)).not.toContain('W');
  expect(errors).toEqual([]);
});
