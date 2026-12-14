/* Bug-Liste B15 (Coach-Sitzung Nutzer 22.11.): Eine Übung der Gruppe Schulter steht im Plan im Arm-Block (nach den Armen) und erscheint dort;
   die Notiz des Coachs an der letzten Einheit („nächstes Mal“) steht auf der Startseite. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, segNames, rootEval, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const BZ = 'Bizeps Curl Kabel', TZ = 'Trizeps Pushdown Seil', AR = 'Aufrechtes Rudern Kabel';

test('B15: Rudern im Arm-Block nach den Armen; Coach-Notiz der letzten Einheit sichtbar', async ({ page }) => {
  test.setTimeout(90000);
  const plan = mkPlan([BZ, TZ, AR]);
  plan.blocks = [{ grp: 'Arme', rotate: [[BZ, TZ, AR]] }];
  const ss = mkSessions(plan);
  const neu = ss.slice().sort((a, b) => b.n - a.n)[0];
  neu.next = 'Rudern nach den Armen, 2 min Pause.';
  const errors = await startTl(page, { plan, sessions: ss });
  await goTl(page);
  { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click(); await page.waitForTimeout(300);
  const arme = await rootEval(page, (r) => [...r.querySelectorAll('.pick')].map((b) => ({ h: b.querySelector('.pick-h b').textContent, n: [...b.querySelectorAll('[data-excl]')].map((x) => x.dataset.excl) })));
  const blk = arme.find((b) => b.n.includes(AR));
  expect(blk.h).toBe('Arme');
  expect(blk.n).toEqual([BZ, TZ, AR]);
  await expect(tl(page).locator('.nextbox.sess')).toContainText('Rudern nach den Armen, 2 min Pause.');
  await tl(page).locator('#b-start').click(); await expect(tl(page).locator('#liveh')).toBeVisible();
  expect(await segNames(page)).toEqual([BZ, TZ, AR]);
  expect(errors).toEqual([]);
});
