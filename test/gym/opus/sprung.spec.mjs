import { test } from '@playwright/test';
import { openGym, beginSession, jumpTo, tl, rootEval, tap, closeFeedback } from '../gym.mjs';
const pos = (page) => page.evaluate(() => { const r = BL.nav.root('tl'); const rows = [...r.querySelectorAll('.focus .set')]; return { y: Math.round(window.scrollY), rows: rows.map((x) => Math.round(x.getBoundingClientRect().top)), cur: rows.findIndex((x) => x.classList.contains('zqcur')), fb: !!r.querySelector('[data-fbdone]') }; });
for (const ex of [9, 11]) test('Sprung nach Haken in Satzfolge ' + ex, async ({ page }) => {
  await openGym(page); await beginSession(page); await jumpTo(page, ex); await page.waitForTimeout(300);
  for (let k = 0; k < 6; k++) {
    const a = await pos(page); if (a.cur < 0) break;
    const row = tl(page).locator('.focus .set').nth(a.cur);
    await tap(page, row.locator('[data-chk]')); await page.waitForTimeout(500);
    const b = await pos(page);
    console.log(ex, 'Haken Zeile', a.cur, 'y', a.y, '->', b.y, 'Zeile top', a.rows[a.cur], '->', b.rows[a.cur], 'neu cur', b.cur, 'top', b.rows[b.cur], 'fb', b.fb);
    if (b.fb) { await closeFeedback(page); const c = await pos(page); console.log('  nach Fertig y', c.y, 'cur top', c.rows[c.cur]); }
  }
});
