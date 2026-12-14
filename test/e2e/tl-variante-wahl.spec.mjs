/* 2.41.1 (Nutzer 26.11.): 3× dieselbe Variante gewählt -> wird wieder vorgeschlagen; sonst Rotation. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, goTl, rootEval, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const BS = 'Beinstrecker', BB = 'Beinbeuger liegend', BP = 'Beinpresse';
async function maske(page) {
  await goTl(page);
  { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click(); await page.waitForTimeout(300);
}
const gewaehlt = (page) => rootEval(page, (r) => [...r.querySelectorAll('[data-pick^="Beine|"][aria-pressed="true"]')].map((b) => b.dataset.pick));
for (const [titel, v, soll] of [['3× Variante 1 -> Variante 1', [[0], [0], [0]], ['Beine|0']], ['gemischt -> nächste in der Reihe', [[0], [1], [0]], ['Beine|1']]]) {
  test(titel, async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([BS, BB, BP], {});
    plan.blocks = [{ grp: 'Beine', rotate: [[BS, BB], [BP, BS]] }];
    const ss = mkSessions(plan).sort((a, b) => b.n - a.n);
    ss.slice(0, 3).forEach((s, i) => { s.variants = { Beine: v[i] }; });
    const errors = await startTl(page, { plan, sessions: ss });
    await maske(page);
    expect(await gewaehlt(page)).toEqual(soll);
    expect(errors).toEqual([]);
  });
}
