/* 23.11.2026 (Paket 2): Protokolle – Schritte und Reihen-Tage per Finger ordnen (BL.ui.sortable), „+ Tag“ fragt nach der Wechselregel,
   Löschen steht am Ende und hat „Rückgängig“. Echter Touch per CDP in mobiler Emulation, auch mit Schrift ×1,6. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';

const BILD = existsSync('/mnt/project-files/bedienung-2311/p2-protokolle/') ? '/mnt/project-files/bedienung-2311/p2-protokolle/' : 'test-results/bilder-';
test.use({ isMobile: true, hasTouch: true, viewport: { width: 412, height: 915 }, deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });

async function start(page, zoom, nSchritte = 6) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.protokolle);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async ([n, zoom]) => {
    await BL.backup.markStarted(); try { localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ }
    await BL.protokolle.start();
    const pr = BL.protokolle;
    const a = await pr.protokollSpeichern({ bereich: 'routine', name: 'Tag A', schritte: Array.from({ length: n }, (_, i) => ({ typ: 'manuell', text: 'Schritt ' + (i + 1) })) });
    const b = await pr.protokollSpeichern({ bereich: 'routine', name: 'Tag B', reihe: a.reihe, schritte: [{ typ: 'manuell', text: 'B1' }] });
    window.__ids = { a: a.id, b: b.id, r: a.reihe };
    BL.nav.go('protokolle');
    if (zoom) document.documentElement.style.fontSize = (16 * zoom) + 'px';
  }, [nSchritte, zoom]);
  await page.waitForTimeout(800);
  return errors;
}
const root = (page) => page.locator('#host-pt');
async function touch(page, steps) {
  const c = await page.context().newCDPSession(page);
  const t = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, radiusX: 18, radiusY: 18, force: 1, id: 1 }] });
  await steps(t); await c.detach();
}
const box = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }; };
const open = (page, fn) => page.evaluate(([fn]) => { const ids = window.__ids; BL.protokolle.ui[fn](BL.nav.root('pt'), fn === 'reiheBlatt' ? ids.r : ids.a); }, [fn]).then(() => page.waitForTimeout(700));
const stand = (page, pfad) => page.evaluate(async (p) => { const d = await BL.store(''); const s = await d.doc(p).get(); return s.data(); }, pfad);

for (const zoom of [0, 1.6]) {
  const tag = zoom ? ' ×1,6' : '';
  test.describe('Protokolle ordnen' + tag, () => {
    test('Schritt 4 per Finger an Platz 1, Speichern', async ({ page }) => {
      const errors = await start(page, zoom); await open(page, 'protokollBlatt');
      const grips = root(page).locator('.pts-step .srt-grip');
      await expect(grips).toHaveCount(6);
      const a = await box(grips.nth(3)), b = await box(grips.nth(0));
      expect(a.w).toBeGreaterThanOrEqual(44); expect(a.h).toBeGreaterThanOrEqual(44);
      await touch(page, async (t) => {
        await t('touchStart', a.x, a.y); await page.waitForTimeout(60);
        for (let i = 1; i <= 12; i++) { await t('touchMove', a.x, a.y + (b.y - 24 - a.y) * i / 12); await page.waitForTimeout(16); }
        await page.screenshot({ path: BILD + 'nachher-schritte-ziehen' + (zoom ? '-x16' : '') + '.png' });
        await t('touchEnd'); await page.waitForTimeout(300);
      });
      await expect(root(page).locator('.pts-step [data-text]').first()).toHaveValue('Schritt 4');
      await root(page).locator('[data-save]').click(); await page.waitForTimeout(500);
      const p = await stand(page, 'pr_protokolle/' + await page.evaluate(() => window.__ids.a));
      expect(p.schritte.map((s) => s.text).slice(0, 3)).toEqual(['Schritt 4', 'Schritt 1', 'Schritt 2']);
      expect(errors).toEqual([]);
    });
    test('Abbruch verwirft, Speichern lässt die Reihenfolge', async ({ page }) => {
      await start(page, zoom); await open(page, 'protokollBlatt');
      const grips = root(page).locator('.pts-step .srt-grip');
      const a = await box(grips.nth(3)), b = await box(grips.nth(0));
      await touch(page, async (t) => {
        await t('touchStart', a.x, a.y); await page.waitForTimeout(60);
        for (let i = 1; i <= 12; i++) { await t('touchMove', a.x, a.y + (b.y - 24 - a.y) * i / 12); await page.waitForTimeout(16); }
        await t('touchCancel'); await page.waitForTimeout(300);
      });
      await expect(root(page).locator('.pts-step [data-text]').first()).toHaveValue('Schritt 1');
    });
    test('Autoscroll im Blatt: 14 Schritte, Finger ruht unten', async ({ page }) => {
      await start(page, zoom, 14); await open(page, 'protokollBlatt');
      const sc = () => page.evaluate(() => BL.nav.root('pt').querySelector('.sheet').scrollTop);
      const a = await box(root(page).locator('.pts-step .srt-grip').first());
      await touch(page, async (t) => {
        await t('touchStart', a.x, a.y); await page.waitForTimeout(60);
        for (let i = 1; i <= 10; i++) { await t('touchMove', a.x, a.y + (880 - a.y) * i / 10); await page.waitForTimeout(16); }
        const s0 = await sc(); await page.waitForTimeout(1500);
        expect(await sc()).toBeGreaterThan(s0 + 100);
        await t('touchCancel'); await page.waitForTimeout(200);
      });
    });
    test('Reihe: Tage mit Griff, „+ Tag“ stellt die Regelfrage, Löschen am Ende mit Rückgängig', async ({ page }) => {
      const errors = await start(page, zoom); await open(page, 'reiheBlatt');
      await expect(root(page).locator('[data-up]')).toHaveCount(0);
      await expect(root(page).locator('[data-plist] .srt-grip')).toHaveCount(2);
      await expect(root(page).locator('[data-festnote]')).toBeVisible();
      await page.screenshot({ path: BILD + 'nachher-reihe-blatt' + (zoom ? '-x16' : '') + '.png' });
      const a = await box(root(page).locator('[data-plist] .srt-grip').nth(1)), b = await box(root(page).locator('[data-plist] .srt-grip').nth(0));
      await touch(page, async (t) => {
        await t('touchStart', a.x, a.y); await page.waitForTimeout(60);
        for (let i = 1; i <= 10; i++) { await t('touchMove', a.x, a.y + (b.y - 24 - a.y) * i / 10); await page.waitForTimeout(16); }
        await t('touchEnd'); await page.waitForTimeout(300);
      });
      await expect(root(page).locator('[data-pid]').first()).toHaveAttribute('data-pid', await page.evaluate(() => window.__ids.b));
      await root(page).locator('[data-save]').click(); await page.waitForTimeout(500);
      const r = await stand(page, 'pr_reihen/' + await page.evaluate(() => window.__ids.r));
      expect(r.protokolle[0]).toBe(await page.evaluate(() => window.__ids.b));
      /* „+ Tag“: danach die Frage nach der Wechselregel */
      await open(page, 'reiheBlatt');
      await root(page).locator('[data-addp]').click(); await page.waitForTimeout(800);
      await expect(root(page).locator('.sheet h3', { hasText: /Wie wird gewechselt/ })).toBeVisible();
      await expect(root(page).locator('[data-plist] [data-pid]')).toHaveCount(3);
      /* Löschen: unterhalb von Speichern, mit Abstand; danach Rückgängig */
      const sv = await box(root(page).locator('[data-save]')), dl = await box(root(page).locator('[data-loeschen]'));
      expect(dl.y - sv.y).toBeGreaterThan(sv.h + 20);
      await root(page).locator('[data-loeschen]').click(); await page.waitForTimeout(600);
      const lr = async () => (await stand(page, 'pr_reihen/' + await page.evaluate(() => window.__ids.r))).archiviert === true;
      expect(await lr()).toBe(true);
      await page.locator('.toast button, [data-toast-action], .toast .act').first().click({ timeout: 4000 }).catch(async () => { await page.getByRole('button', { name: /Rückgängig/ }).first().click(); });
      await page.waitForTimeout(800);
      expect(await lr()).toBe(false);
      expect(errors).toEqual([]);
    });
  });
}
