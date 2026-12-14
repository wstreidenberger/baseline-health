/* 23.11.2026: Ziehen per Finger. Echte Touch-Ereignisse (CDP Input.dispatchTouchEvent) in einem mobilen Kontext
   (isMobile, hasTouch, 412×915 wie Pixel 7). Der Browser macht daraus Pointer-Ereignisse und beachtet touch-action –
   wie auf dem Handy. Kein Ersatz für einen Test mit echtem Finger auf echtem Gerät. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, rootEval, dbPlan, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

test.use({ isMobile: true, hasTouch: true, viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });

const FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel', BR = 'Brustmaschine eng';
const VIELE = ['Beinstrecker', 'Beinbeuger liegend', 'Beinpresse', 'Pulldown breit', 'Rudern vertikal eng', FP, AR, 'Scaption Kabel', BR, 'Bizeps Curl Kabel', 'Trizeps Pushdown Seil', 'Rückenstrecker'];

/* Finger: aufsetzen, in Schritten (≈60 Hz) bewegen, abheben. Optional am Ziel warten (Autoscroll) */
async function finger(page, from, to, { steps = 14, hold = 0, holdAt = null } = {}) {
  const c = await page.context().newCDPSession(page);
  const t = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, radiusX: 18, radiusY: 18, force: 1, id: 1 }] });
  await t('touchStart', from.x, from.y); await page.waitForTimeout(60);
  for (let i = 1; i <= steps; i++) { await t('touchMove', from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps); await page.waitForTimeout(16); }
  for (let k = 0; k < hold; k++) { const p = holdAt ? await holdAt() : to; await t('touchMove', p.x, p.y + (k % 2)); await page.waitForTimeout(30); }
  await t('touchEnd'); await page.waitForTimeout(350); await c.detach();
}
const scrollPos = (page) => page.evaluate(() => { const s = document.scrollingElement; let m = { win: s.scrollTop }; document.querySelectorAll('*').forEach((e) => { if (e.scrollTop > 0) m[e.id || e.className || e.tagName] = e.scrollTop; }); const r = BL.nav.root('tl'); r && r.querySelectorAll('*').forEach((e) => { if (e.scrollTop > 0) m['tl:' + (e.id || e.className)] = e.scrollTop; }); return m; });

async function maske(page) {
  await goTl(page);
  { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click();
  await page.waitForTimeout(300);
}
const startNamen = (page) => rootEval(page, (r) => [...r.querySelectorAll('.pick [data-excl]')].map((x) => x.dataset.excl));
const startBox = (page, nm) => rootEval(page, (r, n) => {
  const el = r.querySelector('[data-excl="' + n + '"]'); const row = el.closest('[data-dn]') || el.closest('.pexr');
  const g = row.querySelector('[data-grip]'), gb = (g || row).getBoundingClientRect(), rb = row.getBoundingClientRect();
  return { gx: gb.x + gb.width / 2, gy: gb.y + gb.height / 2, top: rb.top, h: rb.height, x: rb.x + rb.width * 0.6, gw: gb.width, gh: gb.height };
}, nm);

test.describe('Ziehen per Finger (Touch, mobil)', () => {
  test('Start-Liste: Griff mit dem Finger ziehen – dazwischen = umsortieren, auf die Mitte = kombinieren', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR], {});
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await page.setViewportSize({ width: 412, height: 915 });
    await maske(page);
    const blk = await rootEval(page, (r) => [...r.querySelectorAll('.pick')].map((b) => [...b.querySelectorAll('[data-excl]')].map((x) => x.dataset.excl)).filter((l) => l.length > 1)[0]);
    const x = blk[0], z = blk[blk.length - 1];
    const A = await startBox(page, z); console.log('Griff-Fläche', Math.round(A.gw), '×', Math.round(A.gh), 'px');
    const B = await startBox(page, x);
    await finger(page, { x: A.gx, y: A.gy }, { x: A.gx, y: B.top + B.h * 0.1 });
    const neu = await startNamen(page);
    expect(neu.indexOf(z)).toBeLessThan(neu.indexOf(x));
    expect((await dbPlan(page)).supersets || []).toEqual([]);
    const A2 = await startBox(page, x), B2 = await startBox(page, z);
    /* Bild mitten im Ziehen */
    const c = await page.context().newCDPSession(page);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: A2.gx, y: A2.gy, radiusX: 18, radiusY: 18, id: 1 }] });
    for (let i = 1; i <= 10; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: A2.gx, y: A2.gy + (B2.top + B2.h * 0.5 - A2.gy) * i / 10, id: 1 }] }); await page.waitForTimeout(16); }
    await page.screenshot({ path: 'test-results/touch-ziehen-kombinieren.png' });
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(350);
    await expect.poll(async () => ((await dbPlan(page)).supersets || []).length, { timeout: 5000 }).toBe(1);
    await expect(tl(page).locator('.pexpair')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('Start-Liste: Wischen auf dem Namen (nicht am Griff) scrollt nur und sortiert nichts um', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan(VIELE, {});
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await page.setViewportSize({ width: 412, height: 915 });
    await maske(page);
    const vorher = await startNamen(page), s0 = await scrollPos(page);
    const R = await startBox(page, vorher[3]);
    await finger(page, { x: R.x, y: R.top + R.h / 2 }, { x: R.x, y: R.top + R.h / 2 - 300 }, { steps: 10 });
    const s1 = await scrollPos(page);
    console.log('Scroll vorher', JSON.stringify(s0), 'nachher', JSON.stringify(s1));
    expect(await startNamen(page)).toEqual(vorher);
    expect(JSON.stringify(s1)).not.toBe(JSON.stringify(s0));
    expect(errors).toEqual([]);
  });

  test('„Alle Übungen“ in der laufenden Einheit: Finger zieht erste Übung ans Ende einer langen Liste (Autoscroll)', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan(VIELE, {});
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await page.setViewportSize({ width: 412, height: 915 });
    await beginSession(page);
    await tl(page).locator('[data-mode]').click(); await page.waitForTimeout(250);
    const reihe = () => rootEval(page, (r) => [...r.querySelectorAll('.lrw .lrow b')].map((b) => b.childNodes[0].textContent.trim()));
    const box = (k) => rootEval(page, (r, kk) => { const rows = r.querySelectorAll('.lrw'); const row = rows[kk < 0 ? rows.length + kk : kk], g = row.querySelector('[data-grip]'), gb = (g || row).getBoundingClientRect(), rb = row.getBoundingClientRect(); return { gx: gb.x + gb.width / 2, gy: gb.y + gb.height / 2, top: rb.top, h: rb.height, vis: rb.top >= 0 && rb.bottom <= innerHeight }; }, k);
    const vorher = await reihe();
    console.log('Übungen in der Liste', vorher.length);
    /* 1) kurze Strecke: Zeile 2 vor Zeile 0 */
    let A = await box(2), B = await box(0);
    await finger(page, { x: A.gx, y: A.gy }, { x: A.gx, y: B.top + B.h * 0.1 });
    let nach = await reihe();
    expect(nach[0]).toBe(vorher[2]);
    /* 2) lange Strecke: Zeile 0 ans Ende – das Ziel liegt außerhalb des Bildschirms, Finger bleibt unten am Rand stehen */
    const ende = await box(-1); console.log('letzte Zeile sichtbar?', ende.vis, 'top', Math.round(ende.top));
    A = await box(0);
    const H = 915;
    const s0 = await scrollPos(page);
    await finger(page, { x: A.gx, y: A.gy }, { x: A.gx, y: H - 60 }, { hold: 120, holdAt: async () => { const e = await box(-1); return { x: A.gx, y: e.vis ? e.top + e.h * 0.85 : H - 60 }; } });
    const s1 = await scrollPos(page);
    const fertig = await reihe();
    console.log('Scroll', JSON.stringify(s0), '→', JSON.stringify(s1), '| neu letzte:', fertig[fertig.length - 1], '| gezogen:', nach[0]);
    expect(fertig[fertig.length - 1]).toBe(nach[0]);
    expect(errors).toEqual([]);
  });
});
