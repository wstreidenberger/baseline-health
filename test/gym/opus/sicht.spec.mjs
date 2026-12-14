import { test, expect } from '@playwright/test';
import { openGym, beginSession, jumpTo, tl } from '../gym.mjs';
const st = (page) => page.evaluate(() => { const r = BL.nav.root('tl'); const rows = [...r.querySelectorAll('.focus .set')]; const n = rows.findIndex((x) => !x.classList.contains('on')); const bar = r.getElementById('bar').getBoundingClientRect().top;
  const rr = n >= 0 ? rows[n].getBoundingClientRect() : null; return { n, y: Math.round(scrollY), top: rr && Math.round(rr.top), bottom: rr && Math.round(rr.bottom), bar: Math.round(bar) }; });
for (const f of [1.6, 2.0]) for (const ex of [0, 2, 9]) test(`nächster Satz sichtbar, Schrift ${f}, Übung ${ex}`, async ({ page }) => {
  await openGym(page, { font: f }); await beginSession(page); if (ex) await jumpTo(page, ex); await page.waitForTimeout(300);
  for (let k = 0; k < 7; k++) {
    if (k === 0) await page.evaluate(() => { const r = BL.nav.root('tl'); const x = r.querySelector('.focus .set:not(.on)'); if (x) x.scrollIntoView({ block: 'center', behavior: 'instant' }); }); await page.waitForTimeout(300);
    const a = await st(page); if (a.n < 0) break;
    expect(a.bottom, JSON.stringify(a)).toBeLessThanOrEqual(a.bar);
    /* echter Finger: Tipp an die Stelle des Hakens ohne vorheriges Scrollen */
    const b = await tl(page).locator('.focus .set').nth(a.n).locator('[data-chk]').boundingBox();
    const hit = await page.evaluate(([x, y]) => { const e = BL.nav.root('tl').elementFromPoint(x, y); return e && e.closest('[data-chk]') ? 'chk' : (e ? e.id || e.className : null); }, [b.x + b.width / 2, b.y + b.height / 2]);
    expect(hit, 'Tipp trifft Haken ' + JSON.stringify(a) + ' ' + JSON.stringify(b)).toBe('chk');
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(450);
    let neu = false;
    for (let z = 0; z < 4; z++) { const fb = tl(page).locator('[data-fbdone]'); if (!(await fb.count()) || !(await fb.first().isVisible())) break;
      const bb = await fb.first().boundingBox(); expect(bb.y + bb.height).toBeLessThanOrEqual(812); await fb.first().click(); await page.waitForTimeout(500); neu = true; }
    if (neu) { if (ex !== 9) break; await page.evaluate(() => { const r = BL.nav.root('tl'); const x = r.querySelector('.focus .set:not(.on)'); if (x) x.scrollIntoView({ block: 'center', behavior: 'instant' }); }); await page.waitForTimeout(300); }
    console.log(f, ex, JSON.stringify(await st(page)));
  }
});
