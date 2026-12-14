/* 23.11.2026 (DND-7): Haut & Pflege – Schritte einer Routine per Finger ordnen (BL.ui.sortable). Echter Touch per CDP in mobiler Emulation,
   auch mit Schrift ×1,6 (Wurzel-Schrift, Nachbildung). Gespeichert wird erst mit „Speichern“; Abbruch verwirft. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SAMPLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/care-sample.json'), 'utf8'));
const BILD = process.env.BL_SHOTS_DIR || '';
test.use({ isMobile: true, hasTouch: true, viewport: { width: 412, height: 915 }, deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });

const RID = 'gesicht_test_k1l2';
async function start(page, zoom) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.clock.setFixedTime(new Date('2026-11-04T10:00:00+01:00'));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.backup && BL.care && BL.nav);
  await page.evaluate(async ([cols, zoom]) => {
    await BL.storeAdmin.clearAll(); await BL.backup.markStarted(); try { localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ }
    const db = await BL.store(''); for (const c of Object.keys(cols)) for (const id of Object.keys(cols[c])) await db.doc(c + '/' + id).set(cols[c][id]);
    BL.nav.go('pflege', { sub: 'routinen' });
    if (zoom) document.documentElement.style.fontSize = (16 * zoom) + 'px';
  }, [SAMPLE.collections, zoom]);
  await page.waitForFunction(() => { const r = BL.nav.root('pf'); return r && r.querySelector('#routinenListe [data-rid]'); });
  await page.evaluate((id) => BL.pflegeUi.openRoutine(id), RID);
  await page.waitForTimeout(600);
  return errors;
}
const root = (page) => page.locator('#host-pf');
const namen = (page) => page.evaluate(() => [...BL.nav.root('pf').querySelectorAll('[data-steps] .pf-step')].map((li) => { const s = li.querySelector('select'); return s.value || (li.querySelector('[data-s="text"]') || {}).value; }));
const dbSchritte = (page, id) => page.evaluate(async (x) => (await (await BL.store('')).doc('pf_routinen/' + x).get()).data().schritte.map((s) => s.produkt || s.text), id);
async function zug(page, from, to, ende = 'touchEnd') {
  const c = await page.context().newCDPSession(page);
  const t = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, radiusX: 18, radiusY: 18, force: 1, id: 1 }] });
  await t('touchStart', from.x, from.y); await page.waitForTimeout(60);
  for (let i = 1; i <= 16; i++) { await t('touchMove', from.x, from.y + (to.y - from.y) * i / 16); await page.waitForTimeout(16); }
  await page.waitForTimeout(100);
  await t(ende); await page.waitForTimeout(400); await c.detach();
}
const griff = async (page, i) => { const b = await root(page).locator('[data-steps] .pf-step').nth(i).locator('.srt-grip').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }; };
const karte = async (page, i) => root(page).locator('[data-steps] .pf-step').nth(i).boundingBox();

for (const zoom of [0, 1.6]) {
  const tag = zoom ? ' ×1,6' : '';
  test.describe('Pflege-Schritte ziehen' + tag, () => {
    test('Griff 44 px; letzten Schritt per Finger vor den zweiten ziehen, Speichern schreibt die neue Reihenfolge' + tag, async ({ page }) => {
      test.setTimeout(60000);
      const errors = await start(page, zoom);
      const vorher = await namen(page); expect(vorher.length).toBe(3);
      const g = await griff(page, 2); expect(g.w).toBeGreaterThanOrEqual(44); expect(g.h).toBeGreaterThanOrEqual(44);
      await root(page).locator('[data-steps] .pf-step').nth(2).locator('.srt-grip').scrollIntoViewIfNeeded();
      const g2 = await griff(page, 2), k0 = await karte(page, 1);
      if (BILD && !zoom) await page.screenshot({ path: BILD + 'nachher-pflege-schritte.png' });
      await zug(page, g2, { x: g2.x, y: k0.y + k0.height * 0.3 });
      const nachher = await namen(page);
      expect(nachher).toEqual([vorher[0], vorher[2], vorher[1]]);
      expect(await dbSchritte(page, RID)).toEqual(vorher);   /* noch nicht gespeichert */
      await root(page).locator('.sheet button[type="submit"]').click(); await page.waitForTimeout(600);
      const db = await dbSchritte(page, RID);
      expect(db).toEqual(nachher);
      expect(errors).toEqual([]);
    });
    test('Abbruch (touchCancel) verwirft den Zug' + tag, async ({ page }) => {
      test.setTimeout(60000);
      const errors = await start(page, zoom);
      const vorher = await namen(page);
      await root(page).locator('[data-steps] .pf-step').nth(2).locator('.srt-grip').scrollIntoViewIfNeeded();
      const g2 = await griff(page, 2), k0 = await karte(page, 1);
      await zug(page, g2, { x: g2.x, y: k0.y + k0.height * 0.3 }, 'touchCancel');
      expect(await namen(page)).toEqual(vorher);
      expect(errors).toEqual([]);
    });
  });
}
