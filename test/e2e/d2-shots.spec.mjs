/* Design 2.0, Stufe D2: Bildschirmfotos von Heute (nur mit BL_SHOTS=vorher|nachher; sonst übersprungen) und Messung der Seitenlänge.
     BL_SHOTS=vorher  BL_WWW=www-d2base BL_PORT=8196 npx playwright test test/e2e/d2-shots.spec.mjs --workers=1
     BL_SHOTS=nachher BL_WWW=www-d2 BL_PORT=8195 npx playwright test test/e2e/d2-shots.spec.mjs --workers=1
   Beispieldaten: test/fixtures/export-sample.json (erfunden), feste Uhr 2026-11-10 11:00. Fotos nach docs/design-2.0/img/d2/. */
import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const MODE = process.env.BL_SHOTS || '';
const OUT = path.resolve(import.meta.dirname, '../../docs/design-2.0/img/d2');
test.skip(!MODE, 'Bildschirmfotos nur mit BL_SHOTS=vorher|nachher');

test('Heute: Fotos und Länge', async ({ page }) => {
  test.setTimeout(240000);
  fs.mkdirSync(OUT, { recursive: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && window.BL.storeAdmin && window.BL.nav);
  await loadFixture(page);
  await page.waitForFunction(() => window.BL && window.BL.nav && window.BL.theme && document.getElementById('dock'));
  const lens = [];
  for (const th of ['dark', 'light']) {
    await page.evaluate((t) => BL.theme.set(t), th);
    for (const w of [320, 375]) {
      await page.setViewportSize({ width: w, height: 812 });
      await page.goto('/index.html#uebersicht');
      await page.waitForTimeout(2500);
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      const sw = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
      lens.push(`${th} ${w}: Höhe ${h}, scrollWidth ${sw[0]}/${sw[1]}`);
      await page.screenshot({ path: path.join(OUT, `${MODE}-heute-${th === 'dark' ? 'dunkel' : 'hell'}-${w}.png`), fullPage: true });
      await page.screenshot({ path: path.join(OUT, `${MODE}-heute-${th === 'dark' ? 'dunkel' : 'hell'}-${w}-erste.png`) });
    }
  }
  console.log('LAENGEN ' + MODE + '\n' + lens.join('\n'));
  console.log('ERRORS', JSON.stringify(errors));
});
