/* Foto-Tab und Progress Cam (Paket P7): Dateinamen der Aufnahme-Seite (cam/index.html) werden vom Foto-Tab zugeordnet;
   der Link zur Aufnahme-Seite erscheint nur, wenn der Build eine Adresse kennt (BL.LINKS.cam aus store/owner.json camUrl). */
import { test, expect } from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const go = (page, tok) => page.evaluate((t) => BL.nav.go(t), tok);

async function start(page, camUrl) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async (u) => { await BL.backup.markStarted(); if (u !== undefined) BL.LINKS.cam = u; }, camUrl);
  await go(page, 'fotos');
  await page.waitForSelector('#host-fo #foCam', { timeout: 15000 });
  return errors;
}

test.describe('Fotos und Progress Cam', () => {
  test('Datei aus der Aufnahme-Seite (JJJJ-MM-TT_HHMM_<pose>[_n].jpg) wird mit Datum, Uhrzeit und Pose einsortiert', async ({ page }) => {
    const errors = await start(page);
    const fo = page.locator('#host-fo');
    await fo.locator('#file').setInputFiles([
      { name: '2026-11-07_0830_vorne.jpg', mimeType: 'image/png', buffer: PNG },
      { name: '2026-11-07_0830_vorne_2.jpg', mimeType: 'image/png', buffer: PNG },
      { name: '2026-11-07_0830_hinten-angespannt.jpg', mimeType: 'image/png', buffer: PNG }
    ]);
    await expect.poll(async () => page.evaluate(async () => { const s = await BL.store('fo_'); return (await s.collection('meta').get()).docs.length; }), { timeout: 20000 }).toBe(3);
    const metas = await page.evaluate(async () => { const s = await BL.store('fo_'); return (await s.collection('meta').get()).docs.map((d) => { const x = d.data(); return { id: d.id, date: x.date, time: x.time, pose: x.pose, shot: x.shot }; }); });
    metas.sort((a, b) => a.id.localeCompare(b.id));
    expect(metas).toEqual([
      { id: '2026-11-07_0830_hinten-angespannt', date: '2026-11-07', time: '0830', pose: 'hinten-angespannt', shot: 1 },
      { id: '2026-11-07_0830_vorne', date: '2026-11-07', time: '0830', pose: 'vorne', shot: 1 },
      { id: '2026-11-07_0830_vorne_2', date: '2026-11-07', time: '0830', pose: 'vorne', shot: 2 }
    ]);
    expect(errors).toEqual([]);
  });

  test('ohne Adresse (camUrl) gibt es keinen Link zur Aufnahme-Seite', async ({ page }) => {
    const errors = await start(page);
    const fo = page.locator('#host-fo');
    await expect(fo.locator('#foCamPage')).toBeHidden();
    await expect(fo.locator('#foCamTip')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('mit Adresse erscheint der Link und öffnet die Aufnahme-Seite', async ({ page }) => {
    const errors = await start(page, 'https://progress-cam.example');
    const fo = page.locator('#host-fo');
    const b = fo.locator('#foCamPage');
    await expect(b).toBeVisible();
    await expect(b).toHaveText('Aufnahme-Seite (Kamera mit Countdown)');
    const box = await b.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(40);
    await page.evaluate(() => { window.__opened = []; BL.files.openUrl = (u) => { window.__opened.push(u); return Promise.resolve(); }; });
    await b.click();
    expect(await page.evaluate(() => window.__opened)).toEqual(['https://progress-cam.example']);
    expect(errors).toEqual([]);
  });
});
