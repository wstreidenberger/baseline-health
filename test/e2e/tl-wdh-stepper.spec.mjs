/* Training 2.18.2: Wdh mit − und + (Nutzer, 21.11.). Knöpfe nur in der aktiven Zeile (erster nicht abgehakter Satz), Ausgangswert = Eingabe oder Vorgabe,
   Wert wird wie eine Eingabe gespeichert. Tippziele >= 44 px, kein Querscroll bei 320 px. Daten synthetisch (test/fixtures/export-sample.json). */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const tl = (page) => page.locator('#host-tl');
const settle = (page, ms = 500) => page.waitForTimeout(ms);

async function openApp(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  await page.evaluate(() => BL.config.save({ tl: { vorfrage: false } }));
  return errors;
}
async function startLive(page) {
  await page.evaluate(() => BL.nav.go('training', { sub: 'home' }));
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt/.test(r.getElementById('view').textContent); }, null, { timeout: 15000 });
  await settle(page, 400);
  await tl(page).locator('.hero-action [data-go="train"]').click();
  await expect(tl(page).locator('#b-start')).toBeVisible();
  await settle(page, 1600);
  await tl(page).locator('#b-start').click();
  await expect(tl(page).locator('.focus')).toBeVisible({ timeout: 10000 });
}
const liveSets = (page) => page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get();
  const l = q.docs.map((d) => d.data()).filter((x) => x && x.ex && !x.finished); return l.length ? JSON.parse(JSON.stringify(l[l.length - 1].ex[0].sets)) : null; });
const visibleRpm = (page) => tl(page).locator('.focus .set').evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('.rpm')].filter((b) => getComputedStyle(b).display !== 'none').length));

test('Wdh − / +: aktive und zuletzt abgehakte Zeile, Vorgabe als Ausgangswert, gespeichert, Tippziele, 320 px ohne Querscroll', async ({ page }) => {
  test.setTimeout(90000);
  const errors = await openApp(page);
  await startLive(page);
  const rows = tl(page).locator('.focus .set');
  const n = await rows.count();
  expect(n).toBeGreaterThan(1);
  /* nur die erste Zeile zeigt die Knöpfe */
  let vis = await visibleRpm(page);
  expect(vis[0]).toBe(2); expect(vis.slice(1).every((x) => x === 0)).toBe(true);

  const r0 = rows.nth(0), ir = r0.locator('[data-f="reps"]');
  const ph = Number(await ir.getAttribute('placeholder')) || 0;
  await r0.locator('[data-rpm="1"]').click();
  await expect(ir).toHaveValue(String(ph ? ph + 1 : 1));
  await r0.locator('[data-rpm="-1"]').click();
  await r0.locator('[data-rpm="-1"]').click();
  const want = ph ? Math.max(1, ph - 1) : 1;
  await expect(ir).toHaveValue(String(want));
  await expect(ir).not.toBeFocused();                                              /* keine Tastatur */
  await page.screenshot({ path: 'test-results/wdh-stepper-375.png' });
  await settle(page, 1200);
  expect((await liveSets(page))[0].reps).toBe(want);

  /* Untergrenze 1 */
  for (let i = 0; i < want + 2; i++) await r0.locator('[data-rpm="-1"]').click();
  await expect(ir).toHaveValue('1');
  await r0.locator('[data-rpm="1"]').click();

  /* abhaken: der abgehakte Satz behält die Knöpfe (2.30.1: Haken startet die Pause, danach korrigieren), die nächste Zeile bekommt sie dazu */
  const kg = r0.locator('[data-f="kg"]');
  if (await kg.count() && !(await kg.inputValue()) && !(await kg.getAttribute('placeholder'))) await kg.fill('20');
  await r0.locator('[data-chk]').click();
  for (const sel of ['.fb-sheet [data-close]', '.sheet-bg [data-close]']) { const b = tl(page).locator(sel).first(); if (await b.count()) { await page.keyboard.press('Escape'); await settle(page, 300); } }
  vis = await visibleRpm(page);
  expect(vis[0]).toBe(2); expect(vis[1]).toBe(2); expect(vis.slice(2).every((x) => x === 0)).toBe(true);
  await page.screenshot({ path: 'test-results/wdh-stepper-nach-haken.png' });
  /* Korrektur nach dem Haken: Wert und Speicher folgen, Haken bleibt */
  const before = Number(await ir.inputValue());
  await r0.locator('[data-rpm="1"]').click();
  await expect(ir).toHaveValue(String(before + 1));
  await expect(r0).toHaveClass(/\bon\b/);
  await settle(page, 1200);
  expect((await liveSets(page))[0].reps).toBe(before + 1);
  expect((await liveSets(page))[0].done).toBe(true);
  /* zweiten Satz abhaken: nur noch dieser (zuletzt abgehakt) und der nächste offene zeigen die Knöpfe */
  const r1x = rows.nth(1), kg1 = r1x.locator('[data-f="kg"]');
  if (await kg1.count() && !(await kg1.inputValue()) && !(await kg1.getAttribute('placeholder'))) await kg1.fill('20');
  if (!(await r1x.locator('[data-f="reps"]').inputValue()) && !(await r1x.locator('[data-f="reps"]').getAttribute('placeholder'))) await r1x.locator('[data-f="reps"]').fill('10');
  await r1x.locator('[data-chk]').click();
  await settle(page, 300);
  if (await tl(page).locator('.sheet-bg').count()) { await page.keyboard.press('Escape'); await settle(page, 300); }
  vis = await visibleRpm(page);
  expect(vis[0]).toBe(0); expect(vis[1]).toBe(2);
  if (vis.length > 2) expect(vis[2]).toBe(2);
  /* Haken zurücknehmen: der davor abgehakte Satz bekommt die Knöpfe wieder (Doppeltipp-Schutz: Zurücknehmen erst 450 ms nach dem Haken) */
  await settle(page, 500);
  await r1x.locator('[data-chk]').click();
  await settle(page, 300);
  vis = await visibleRpm(page);
  expect(vis[0]).toBe(2); expect(vis[1]).toBe(2);

  /* Tippziele der sichtbaren Knöpfe >= 44 px (Tippfläche per ::after) */
  const sizes = await tl(page).locator('.focus .set .rpm').evaluateAll((bs) => bs.filter((b) => getComputedStyle(b).display !== 'none').map((b) => {
    const r = b.getBoundingClientRect(), ps = getComputedStyle(b, '::after'), ext = (v) => Math.max(0, -(parseFloat(v) || 0));
    return [r.width + ext(ps.left) + ext(ps.right), r.height]; }));
  expect(sizes.length).toBe(4);
  sizes.forEach(([w, h]) => { expect(w).toBeGreaterThanOrEqual(43.5); expect(h).toBeGreaterThanOrEqual(43.5); });

  /* Zahl zwischen den Knöpfen: mindestens 2 Ziffern Platz ab 360 px; unter 350 px keine Knöpfe; nie Querscroll */
  const r1 = rows.nth(1);
  await r1.locator('[data-rpm="1"]').click();
  await r1.locator('[data-f="reps"]').fill('12');
  for (const w of [412, 375, 360, 320]) {
    await page.setViewportSize({ width: w, height: 760 });
    await settle(page, 300);
    const sc = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(sc.sw, `Querscroll bei ${w}`).toBeLessThanOrEqual(sc.iw);
    const room = await r1.locator('[data-f="reps"]').evaluate((i) => { const cs = getComputedStyle(i); return i.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth); });
    const shown = (await visibleRpm(page))[1];
    if (w >= 360) { expect(shown, `Knöpfe bei ${w}`).toBe(2); expect(room, `Platz für die Zahl bei ${w}`).toBeGreaterThanOrEqual(28); }
    else expect(shown, `keine Knöpfe bei ${w}`).toBe(0);
    await page.screenshot({ path: `test-results/wdh-stepper-${w}.png` });
  }
  expect(errors, 'Konsolenfehler').toEqual([]);
});
