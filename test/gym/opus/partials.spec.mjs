import { test, expect } from '@playwright/test';
import { openGym, beginSession, jumpTo, tl, reloadGym, goTl, openSession } from '../gym.mjs';
import { seedData } from '../../artifact/helpers.mjs';
const planMit = (name, auf) => { const p = JSON.parse(JSON.stringify(seedData().collections.config.plan)); p.catalog[name] = { ...(p.catalog[name] || {}), part: { auf } }; return p; };
const leiste = (page) => page.evaluate(() => { const r = BL.nav.root('tl'); const q = r.querySelector('.partq'); const bar = r.getElementById('bar').getBoundingClientRect().top; return q ? { bottom: Math.round(q.getBoundingClientRect().bottom), bar: Math.round(bar) } : null; });
test('Partials-Leiste nach dem letzten Satz sichtbar und tippbar, überlebt Neuladen', async ({ page }) => {
  await openGym(page, { font: 1.6, plan: planMit('Pulldown eng', 'alle') }); await beginSession(page); await jumpTo(page, 2); await page.waitForTimeout(300);
  const n = await tl(page).locator('.focus .set').count();
  for (let i = 0; i < n; i++) { await tl(page).locator('.focus .set').nth(i).locator('[data-chk]').click(); await page.waitForTimeout(500);
    const l = await leiste(page); if (l) { expect(l.bottom, JSON.stringify(l)).toBeLessThanOrEqual(l.bar); if (i < n - 1) await tl(page).locator('[data-partn="1"]').click(); await page.waitForTimeout(300); } }
  /* letzte Leiste offen lassen, neu laden */
  expect(await leiste(page)).not.toBeNull();
  await reloadGym(page); await goTl(page); await jumpTo(page, 2); await page.waitForTimeout(300);
  expect(await leiste(page)).not.toBeNull();
  await tl(page).locator('[data-partn="3"]').click(); await page.waitForTimeout(1500);
  const s = await openSession(page); const ex = s.ex.find((x) => x.name === 'Pulldown eng');
  expect(ex.sets[ex.sets.length - 1].part).toBe(3);
});
