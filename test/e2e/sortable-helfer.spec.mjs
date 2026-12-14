/* 23.11.2026 (Paket 2a): BL.ui.sortable – echter Touch per CDP in mobiler Emulation, Liste in einem Blatt (Scroller = .sheet), auch mit Schrift ×1,6.
   Prüft: Ziehen, Abbruch verwirft, Autoscroll bei ruhendem Finger, Tastatur ↑/↓. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';

const BILD = existsSync('/mnt/project-files/bedienung-2311/p2-protokolle/') ? '/mnt/project-files/bedienung-2311/p2-protokolle/' : 'test-results/bilder-';
test.use({ isMobile: true, hasTouch: true, viewport: { width: 412, height: 915 }, deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });

async function start(page, n, zoom) {
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.ui && BL.nav && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.nav.go('training'));
  await page.waitForTimeout(1200);
  await page.evaluate(([n, zoom]) => {
    try { localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ }
    const root = BL.nav.root('tl') || document.body;
    window.__liste = Array.from({ length: n }, (_, i) => 'Schritt ' + (i + 1));
    window.__drops = [];
    const sh = BL.ui.sheet(root, { title: 'Test', html: '<div id="srtL"></div>' });
    const L = sh.body.querySelector('#srtL');
    const draw = () => { L.innerHTML = window.__liste.map((t) => '<div class="srtT" style="display:flex;align-items:center;gap:8px;min-height:56px;border:1px solid var(--line2);border-radius:12px;margin-bottom:6px;background:var(--surface)">' + BL.ui.sortableGrip() + '<span>' + t + '</span></div>').join(''); };
    draw();
    window.__s = BL.ui.sortable(L, { item: '.srtT', label: (el) => el.textContent, onDrop: (d) => { window.__drops.push(d); const x = window.__liste.splice(d.from, 1)[0]; window.__liste.splice(d.to, 0, x); draw(); } });
    if (zoom) document.documentElement.style.fontSize = (16 * zoom) + 'px';
    window.__root = root;
  }, [n, zoom]);
  await page.waitForTimeout(400);
}
const texte = (page) => page.evaluate(() => [...window.__root.querySelectorAll('.srtT span')].map((e) => e.textContent));
const grip = (page, i) => page.evaluate((i) => { const r = window.__root.querySelectorAll('.srtT .srt-grip')[i].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }, i);
async function touch(page, steps) {
  const c = await page.context().newCDPSession(page);
  const t = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, radiusX: 18, radiusY: 18, force: 1, id: 1 }] });
  await steps(t); await c.detach();
}

for (const zoom of [0, 1.6]) {
  test.describe('BL.ui.sortable' + (zoom ? ' ×1,6' : ''), () => {
    test('Ziehen ordnet um, Griff ≥ 44 px', async ({ page }) => {
      await start(page, 5, zoom);
      const a = await grip(page, 3), b = await grip(page, 0);
      expect(a.w).toBeGreaterThanOrEqual(44); expect(a.h).toBeGreaterThanOrEqual(44);
      await touch(page, async (t) => {
        await t('touchStart', a.x, a.y); await page.waitForTimeout(60);
        for (let i = 1; i <= 12; i++) { await t('touchMove', a.x, a.y + (b.y - 20 - a.y) * i / 12); await page.waitForTimeout(16); }
        await page.screenshot({ path: BILD + 'nachher-helfer-ziehen' + (zoom ? '-x16' : '') + '.png' });
        await t('touchEnd'); await page.waitForTimeout(300);
      });
      expect((await texte(page))[0]).toBe('Schritt 4');
      expect(await page.evaluate(() => window.__drops)).toEqual([{ from: 3, to: 0 }]);
    });
    test('Abbruch (touchCancel) verwirft', async ({ page }) => {
      await start(page, 5, zoom);
      const a = await grip(page, 3), b = await grip(page, 0);
      await touch(page, async (t) => {
        await t('touchStart', a.x, a.y); await page.waitForTimeout(60);
        for (let i = 1; i <= 12; i++) { await t('touchMove', a.x, a.y + (b.y - 20 - a.y) * i / 12); await page.waitForTimeout(16); }
        await t('touchCancel'); await page.waitForTimeout(300);
      });
      expect(await page.evaluate(() => window.__drops)).toEqual([]);
      expect((await texte(page))[3]).toBe('Schritt 4');
    });
    test('Autoscroll im Blatt bei ruhendem Finger', async ({ page }) => {
      await start(page, 14, zoom);
      const sc = () => page.evaluate(() => window.__root.querySelector('.sheet').scrollTop);
      const a = await grip(page, 0);
      await touch(page, async (t) => {
        await t('touchStart', a.x, a.y); await page.waitForTimeout(60);
        for (let i = 1; i <= 10; i++) { await t('touchMove', a.x, a.y + (880 - a.y) * i / 10); await page.waitForTimeout(16); }
        const s0 = await sc(); await page.waitForTimeout(1500);
        const s1 = await sc(); expect(s1).toBeGreaterThan(s0 + 100);
        await page.screenshot({ path: BILD + 'nachher-helfer-autoscroll' + (zoom ? '-x16' : '') + '.png' });
        await t('touchEnd'); await page.waitForTimeout(300);
      });
      const d = await page.evaluate(() => window.__drops);
      expect(d.length).toBe(1); expect(d[0].from).toBe(0); expect(d[0].to).toBeGreaterThan(5);
    });
    test('Tastatur Pfeil hoch/runter am Griff', async ({ page }) => {
      await start(page, 4, zoom);
      await page.evaluate(() => window.__root.querySelectorAll('.srtT .srt-grip')[1].focus());
      expect(await page.evaluate(() => window.__root.querySelectorAll('.srtT .srt-grip')[1].getAttribute('aria-label'))).toContain('Schritt 2');
      await page.keyboard.press('ArrowUp'); await page.waitForTimeout(100);
      expect((await texte(page)).slice(0, 2)).toEqual(['Schritt 2', 'Schritt 1']);
      expect(await page.evaluate(() => { const a = document.activeElement, g = window.__root.querySelectorAll('.srtT .srt-grip')[0]; return a === g || (a && a.shadowRoot && a.shadowRoot.activeElement === g); })).toBe(true);
    });
  });
}
