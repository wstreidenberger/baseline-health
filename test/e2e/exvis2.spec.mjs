/* Übungsdarstellung 2 (BL.exvis2, Paket X1): Blatt „Ablauf“ im Trainingsmodul. Bilder nur, wenn EXVIS2_SHOTS auf einen Ordner außerhalb des Repos zeigt. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const RDL = 'Rumänisches Kreuzheben Kurzhantel';
const SHOTS = process.env.EXVIS2_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

async function prepare(page, { theme = 'dark', width = 390, preview = true, lang = '' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript((th) => { try { localStorage.setItem('bl.theme', th); } catch (e) { /* egal */ } }, theme);
  if (lang) await page.addInitScript((l) => { try { localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && window.BL.exvis2 && window.BL.premium && window.BL.storeAdmin);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (name) => {
    const db = await BL.store();
    const snap = await db.doc('config/plan').get(); const plan = snap.data();
    plan.catalog[name] = plan.catalog[name] || { grp: 'Beine', sets: 3, rest: 90, warm: 0, type: 'C', step: 2 };
    await db.doc('config/plan').set(plan);
    const d = new Date(); const p = (x) => String(x).padStart(2, '0');
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    await db.doc('sessions/x2-offen').set({ id: 'x2-offen', n: 99998, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
      ex: [{ grp: 'Beine', name, warmup: false, sets: [{ tag: '1', kg: 10, reps: 10 }] }, { grp: 'Brust', name: 'Kurzhantel Bankdrücken', warmup: false, sets: [{ tag: '1', kg: 20, reps: 10 }] }], t: Date.now() });
    try { localStorage.removeItem('tl-cache'); localStorage.removeItem('tl-pend'); } catch (e) { /* egal */ }
  }, RDL);
  await page.goto('/index.html#training');
  await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
  if (preview) await page.evaluate(() => { BL.exvis2.preview = true; });
  return errors;
}
async function openSheet(page) {
  const btn = page.locator('.focus [data-exvis]').first();
  await expect(btn).toBeVisible({ timeout: 15000 });
  await btn.click();
  const sheet = page.locator('#sheet .sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}
const shot = async (page, name) => { if (SHOTS) await page.waitForTimeout(700); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };

test.describe('Übungsdarstellung 2: Blatt Ablauf', () => {
  test('abgenommen: neue Darstellung ohne Vorschau-Schalter; ohne Freigabe bleibt die alte', async ({ page }) => {
    const errors = await prepare(page, { preview: false });
    expect(await page.evaluate((n) => BL.exvis2.has(n), RDL)).toBe(true);
    let sheet = await openSheet(page);
    await expect(sheet.locator('.xv2')).toHaveCount(1);
    await sheet.locator('[data-close]').last().click();
    await page.evaluate((n) => { BL.exvis2.data[n].abgenommen = false; }, RDL);
    expect(await page.evaluate((n) => BL.exvis2.has(n), RDL)).toBe(false);
    sheet = await openSheet(page);
    await expect(sheet.locator('svg.xv-svg').first()).toBeAttached();
    await expect(sheet.locator('.xv2')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('nicht umgestellte Übung: alte Darstellung unverändert, auch mit Vorschau', async ({ page }) => {
    const errors = await prepare(page);
    const b = page.locator('.focus [data-exvis]').first();
    await b.waitFor();
    await b.evaluate((e) => e.setAttribute('data-exvis', 'Beinpresse einbeinig'));
    await b.click();
    const sheet = page.locator('#sheet .sheet');
    await expect(sheet.locator('svg.xv-svg .xv-m').first()).toBeAttached();
    await expect(sheet.locator('svg.bm')).toHaveCount(2);
    await expect(sheet.locator('.xv2')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Vorschau: Aufbau, kein Autostart, Regler, Phasenknöpfe, Abspielen und Anhalten', async ({ page }) => {
    const errors = await prepare(page);
    const sheet = await openSheet(page);
    const x = sheet.locator('.xv2');
    await expect(x).toHaveCount(1);
    await expect(sheet.locator('[data-x2="fig"]')).toHaveAttribute('role', 'img');
    expect(await sheet.locator('[data-x2="fig"]').getAttribute('aria-label')).toContain('64');
    await expect(sheet.locator('.xv2-pts li')).toHaveCount(5);
    await expect(sheet.locator('.xv2-steps li')).toHaveCount(4);
    await expect(sheet.locator('.xv2-err')).toHaveCount(4);
    await expect(sheet.locator('.xv2-box.warn li')).toHaveCount(4);
    await expect(sheet.locator('details.xv2-src a')).toHaveCount(4);
    await expect(sheet.locator('.xv2-hint')).toContainText('Schema mit Durchschnittsmaßen');
    await expect(sheet.locator('svg.bm')).toHaveCount(2);
    // kein Autostart
    await page.waitForTimeout(900);
    await expect(x).toHaveAttribute('data-u', '0');
    await expect(sheet.locator('[data-x2="play"]')).toHaveText('Abspielen');
    // Regler bewegt die Figur
    const before = await sheet.locator('[data-x2="fig"]').innerHTML();
    await sheet.locator('[data-x2="scrub"]').fill('100');
    await expect(x).toHaveAttribute('data-u', '1');
    expect(await sheet.locator('[data-x2="fig"]').innerHTML()).not.toBe(before);
    await expect(sheet.locator('[data-x2="v1"]')).toHaveText('64°');
    await expect(sheet.locator('[data-x2="phn"]')).toHaveText('Tief');
    await expect(sheet.locator('[data-x2="scrub"]')).toHaveAttribute('aria-valuetext', 'Tief');
    // Phasenknöpfe
    const btns = sheet.locator('[data-x2="ph"]');
    await expect(btns).toHaveCount(3);
    await btns.nth(1).click();
    await expect(x).toHaveAttribute('data-u', '0.5');
    await expect(btns.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(btns.nth(0)).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet.locator('[data-x2="phn"]')).toHaveText('Unterwegs');
    await btns.nth(0).click();
    await expect(x).toHaveAttribute('data-u', '0');
    await expect(sheet.locator('[data-x2="v1"]')).toHaveText('0°');
    // Abspielen und Anhalten
    await sheet.locator('[data-x2="play"]').click();
    await expect(sheet.locator('[data-x2="play"]')).toHaveText('Anhalten');
    await expect.poll(async () => +(await x.getAttribute('data-u')), { timeout: 5000 }).toBeGreaterThan(0.15);
    await sheet.locator('[data-x2="play"]').click();
    await expect(sheet.locator('[data-x2="play"]')).toHaveText('Abspielen');
    const u1 = await x.getAttribute('data-u'); await page.waitForTimeout(600);
    expect(await x.getAttribute('data-u')).toBe(u1);
    // Regler und Phasenknopf halten das Abspielen an
    await sheet.locator('[data-x2="play"]').click();
    await page.waitForTimeout(300);
    await btns.nth(2).click();
    await expect(sheet.locator('[data-x2="play"]')).toHaveText('Abspielen');
    await expect(x).toHaveAttribute('data-u', '1');
    // Schließen während des Abspielens
    await sheet.locator('[data-x2="play"]').click();
    await sheet.locator('[data-close]').last().click();
    await expect(page.locator('#sheet .sheet')).toHaveCount(0);
    await page.waitForTimeout(400);
    expect(errors).toEqual([]);
  });

  test('Tippflächen, Namen für Screenreader, Tastatur', async ({ page }) => {
    await prepare(page);
    const sheet = await openSheet(page);
    for (const sel of ['[data-x2="play"]', '[data-x2="scrub"]', '[data-x2="ph"]']) {
      for (const h of await sheet.locator(sel).evaluateAll((a) => a.map((e) => e.getBoundingClientRect().height))) expect(h, sel).toBeGreaterThanOrEqual(44);
    }
    await expect(sheet.locator('[data-x2="scrub"]')).toHaveAttribute('aria-label', /Start bis tiefster Punkt/);
    await expect(sheet.locator('.xv2-seg')).toHaveAttribute('role', 'group');
    await expect(sheet.locator('.xv2-err svg[role="img"]')).toHaveCount(4);
    for (const l of await sheet.locator('.xv2-err svg').evaluateAll((a) => a.map((e) => e.getAttribute('aria-label')))) expect(l).toMatch(/^Fehlbild: /);
    await sheet.locator('[data-x2="scrub"]').focus();
    await page.keyboard.press('End');
    await expect(sheet.locator('.xv2')).toHaveAttribute('data-u', '1');
  });

  test('Englisch: Texte aus exvis2.en, keine deutschen Reste in der Darstellung', async ({ page }) => {
    const errors = await prepare(page, { lang: 'en' });
    const sheet = await openSheet(page);
    await expect(sheet.locator('.xv2')).toBeVisible();
    await expect(sheet.locator('.xv2-h').first()).toHaveText('What to watch');
    await expect(sheet.locator('[data-x2="play"]')).toHaveText('Play');
    await expect(sheet.locator('.xv2-hint')).toContainText('Diagram with average proportions');
    await expect(sheet.locator('.xv2-box.warn h6')).toHaveText('Stop immediately if you feel');
    await sheet.locator('[data-x2="scrub"]').fill('100');
    await expect(sheet.locator('[data-x2="phn"]')).toHaveText('Low point');
    const txt = await sheet.locator('.xv2').innerText();
    expect(txt).not.toMatch(/Darauf achten|Häufige Fehler|Abspielen|Kniehöhe|Oberkörper/);
    expect(errors).toEqual([]);
  });

  for (const theme of ['dark', 'light']) for (const width of [360, 390]) {
    test(`${theme}, ${width} px: kein Überlauf, Bilder`, async ({ page }) => {
      const errors = await prepare(page, { theme, width });
      const sheet = await openSheet(page);
      const ov = await sheet.evaluate((sh) => {
        const out = { sheet: sh.scrollWidth - sh.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [] };
        const r = sh.getBoundingClientRect();
        sh.querySelectorAll('.xv2 *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) out.wide.push(e.tagName + '.' + (e.getAttribute('class') || '')); });
        return out;
      });
      expect(ov.sheet).toBeLessThanOrEqual(0); expect(ov.doc).toBeLessThanOrEqual(0); expect(ov.wide).toEqual([]);
      expect(await sheet.locator('.xv2').evaluate((e) => e.classList.contains('is-light'))).toBe(theme === 'light');
      await shot(page, `${theme}-${width}-start`);
      for (const [n, v] of [['mitte', 50], ['tief', 100]]) {
        await sheet.locator('[data-x2="scrub"]').fill(String(v)); await shot(page, `${theme}-${width}-${n}`);
      }
      if (SHOTS) {
        await sheet.evaluate((e) => { e.scrollTop = 0; });
        for (const [n, sel] of [['punkte', '.xv2-pts'], ['ablauf', '.xv2-steps'], ['fehler', '.xv2-errs'], ['abbruch', '.xv2-box.warn'], ['karte', '.xv2-hint']]) {
          await sheet.locator(sel).first().scrollIntoViewIfNeeded(); await shot(page, `${theme}-${width}-${n}`);
        }
      }
      expect(errors).toEqual([]);
    });
  }
});
