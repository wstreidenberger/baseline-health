/* Design 2.0, Stufe D1: Bildschirmfotos für docs/design-2.0/img/ (nur mit BL_SHOTS=nachher bzw. BL_SHOTS=vorher; sonst übersprungen).
   vorher  = Stand vor D1 (Build von 1.9.0), nachher = Stand mit den neuen Tokens. Ablauf:
     BL_SHOTS=nachher BL_WWW=www-d1 BL_PORT=8191 npx playwright test test/e2e/design2-shots.spec.mjs --workers=1
     BL_SHOTS=vorher  BL_WWW=www-d1-base BL_PORT=8192 npx playwright test test/e2e/design2-shots.spec.mjs --workers=1
   Die Musterseite gibt es nur im Stand "nachher". Beispieldaten: test/fixtures/export-sample.json (erfunden). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const MODE = process.env.BL_SHOTS || '';
const OUT = path.resolve(import.meta.dirname, '../../docs/design-2.0/img');
test.skip(!MODE, 'Bildschirmfotos nur mit BL_SHOTS=vorher|nachher');

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && window.BL.storeAdmin && window.BL.nav);
  await loadFixture(page);
  await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
  return errors;
}
const settle = (page, ms = 1500) => page.waitForTimeout(ms);

test.describe('Bildschirmfotos D1', () => {
  test.beforeAll(() => { fs.mkdirSync(OUT, { recursive: true }); });

  test('Module im dunklen Thema (375)', async ({ page }) => {
    test.setTimeout(240000);
    await open(page);
    await page.setViewportSize({ width: 375, height: 812 });
    const shots = [['heute', 'uebersicht', null], ['koerper-schlaf', 'koerper', 'schlaf'], ['ernaehrung', 'ernaehrung', null], ['supps', 'supplements', null], ['blutwerte', 'blutwerte', null], ['einstellungen', 'einstellungen', null]];
    for (const [name, tok, sub] of shots) {
      await page.goto('/index.html#' + tok + (sub ? ':' + sub : ''));
      await settle(page, tok === 'koerper' ? 3000 : 1600);
      await page.screenshot({ path: path.join(OUT, `${MODE}-${name}-375.png`), fullPage: true });
    }
  });

  test('Musterseite: Dunkel und Hell bei 320 und 375', async ({ page }) => {
    test.skip(MODE !== 'nachher', 'Musterseite gibt es nur im Stand nachher');
    test.setTimeout(180000);
    const errors = await open(page);
    for (const w of [320, 375]) {
      await page.setViewportSize({ width: w, height: 812 });
      await page.goto('/index.html#design-muster');
      await page.waitForFunction(() => window.BL.nav.current() === 'design-muster');
      await settle(page, 1500);
      const sw = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      expect.soft(sw.sw, `Querscroll bei ${w}`).toBeLessThanOrEqual(sw.iw);
      for (const [th, name] of [['dark', 'dunkel'], ['light', 'hell']]) {
        const el = page.locator(`#host-dm .dm-th[data-th="${th}"]`);
        await el.screenshot({ path: path.join(OUT, `muster-${name}-${w}.png`) });
      }
      await page.screenshot({ path: path.join(OUT, `muster-seite-${w}.png`), fullPage: true });
    }
    expect(errors, 'Seitenfehler').toEqual([]);
  });

  test('Muster in der App im hellen Thema (375)', async ({ page }) => {
    test.skip(MODE !== 'nachher', 'nur im Stand nachher');
    test.setTimeout(120000);
    await open(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.evaluate(() => BL.theme.set('light'));
    for (const [name, tok] of [['heute', 'uebersicht'], ['einstellungen', 'einstellungen'], ['muster', 'design-muster']]) {
      await page.goto('/index.html#' + tok);
      await settle(page, 1600);
      await page.screenshot({ path: path.join(OUT, `nachher-hell-${name}-375.png`), fullPage: true });
    }
  });
});
