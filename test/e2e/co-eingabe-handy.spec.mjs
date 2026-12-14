/* Paket 4 (Bedienung 23.11.2026), PB-16 (C-7, C-13): Coach-Eingabe am Handy. Das Textfeld hat eine eigene Zeile über die volle Breite,
   Anhang links und Senden rechts darunter; Enter macht auf Touch eine neue Zeile und sendet nicht (gesendet wird mit dem Knopf).
   Mobile Emulation mit Touch (pointer: coarse), Schrift ×1 und ×1,6. Bilder nur mit P4_BILD=vorher|nachher. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openApp, openCoach } from '../helpers/c-helpers.mjs';

test.use({ isMobile: true, hasTouch: true, viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, colorScheme: 'dark',
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });

const co = (page) => page.locator('#host-co');
for (const F of [1, 1.6]) {
  test(`Coach-Eingabe am Handy ${F === 1 ? '×1' : '×1,6'}: Textfeld volle Breite, Enter = neue Zeile, Senden mit dem Knopf`, async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    if (F !== 1) await page.evaluate((f) => { document.documentElement.style.fontSize = (16 * f) + 'px'; }, F);
    await openCoach(page);
    const inp = co(page).locator('#inp');
    await inp.waitFor();
    const wrap = await co(page).locator('.cbar').boundingBox(), bi = await inp.boundingBox(), bs = await co(page).locator('#send').boundingBox(), ba = await co(page).locator('#attach').boundingBox();
    console.log('F', F, 'Feld', Math.round(bi.width), 'von', Math.round(wrap.width), '· Senden', Math.round(bs.width), '×', Math.round(bs.height));
    expect(bi.width).toBeGreaterThan(wrap.width - 4);              /* volle Breite */
    expect(bs.y).toBeGreaterThan(bi.y + bi.height - 2);            /* Senden unter dem Textfeld */
    expect(ba.y).toBeGreaterThan(bi.y + bi.height - 2);            /* Anhang ebenso */
    expect(bs.height).toBeGreaterThanOrEqual(43.5); expect(ba.width).toBeGreaterThanOrEqual(43.5);
    await inp.tap(); await page.keyboard.type('Erste Zeile'); await page.keyboard.press('Enter'); await page.keyboard.type('Zweite Zeile');
    expect(await inp.inputValue()).toBe('Erste Zeile\nZweite Zeile');
    expect(await co(page).locator('.msg').filter({ hasText: 'Erste Zeile' }).count()).toBe(0);   /* nichts gesendet */
    if (process.env.P4_BILD) { fs.mkdirSync('/mnt/project-files/bedienung-2311/p4-ernaehrung/', { recursive: true }); await page.screenshot({ path: '/mnt/project-files/bedienung-2311/p4-ernaehrung/' + process.env.P4_BILD + '-coach-eingabe-f' + Math.round(F * 100) + '.png' }); }
    expect(errors).toEqual([]);
  });
}
