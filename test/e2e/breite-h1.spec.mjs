/* H1 (24.11.2026, des Nutzers Handy): Ein zu breites Element darf die Seite nicht verbreitern. Vorher wuchs die Ansicht auf 456 px, Dock und Knöpfe ragten über den Rand. */
import { test, expect } from '@playwright/test';
import { startTl, goTl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';
test.use({ isMobile: true, hasTouch: true, viewport: { width: 384, height: 832 } });
test('zu breites Element verbreitert die Seite nicht', async ({ page }) => {
  const plan = mkPlan(['Beinstrecker', 'Beinbeuger liegend']);
  await startTl(page, { plan, sessions: mkSessions(plan) });
  await goTl(page);
  await page.evaluate(() => { const R = BL.nav.root('tl'); const d = document.createElement('div'); d.style.cssText = 'width:440px;height:20px'; R.getElementById('view').appendChild(d); });
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => { scrollTo(200, 0); const dock = document.querySelector('.dock'); return { sw: document.scrollingElement.scrollWidth, W: innerWidth, x: scrollX, vv: visualViewport.width, dockR: dock && Math.round(dock.getBoundingClientRect().right) }; });
  expect(r.x).toBe(0); expect(r.dockR).toBeLessThanOrEqual(r.vv);
});
