/* Übungsdarstellung 2, Paket X4c-2 (Klimmzug mit Band): Stichprobe im Blatt „Ablauf“ (mit Vorschau-Schalter). Bilder nur, wenn EXVIS2_SHOTS auf einen Ordner außerhalb des Repos zeigt. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const name = 'Klimmzug mit Band';
/* fest erwartet (nicht aus dem Datensatz gelesen): Phasenname bei steigendem u und bei fallendem u (de) */
const PHASE = ['Hochziehen', 'Ablassen'];
const FREI = true;   /* freigegeben mit der Abnahme X4c-2 (16.11.2026): ohne Vorschau-Schalter die neue Darstellung */
const SHOTS = process.env.EXVIS2_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

async function prepare(page, name, { theme = 'dark', width = 390, preview = true, lang = '' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript((th) => { try { localStorage.setItem('bl.theme', th); } catch (e) { /* egal */ } }, theme);
  if (lang) await page.addInitScript((l) => { try { localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && window.BL.exvis2 && window.BL.premium && window.BL.storeAdmin);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (n) => {
    const db = await BL.store();
    const snap = await db.doc('config/plan').get(); const plan = snap.data();
    plan.catalog[n] = plan.catalog[n] || { grp: 'Rücken', sets: 3, rest: 90, warm: 0, type: 'C', step: 2 };
    await db.doc('config/plan').set(plan);
    const d = new Date(); const p = (x) => String(x).padStart(2, '0');
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    await db.doc('sessions/x3-offen').set({ id: 'x3-offen', n: 99998, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
      ex: [{ grp: 'Rücken', name: n, warmup: false, sets: [{ tag: '1', kg: 10, reps: 10 }] }], t: Date.now() });
    try { localStorage.removeItem('tl-cache'); localStorage.removeItem('tl-pend'); } catch (e) { /* egal */ }
  }, name);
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
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const slug = (n) => n.toLowerCase().replace(/[^a-z]+/g, '-');

test.describe('X4c-2 Klimmzug mit Band', () => {
  test('Blatt öffnet, Untertitel, Regler bewegt die Figur, Phasenknöpfe, Abspielen und Anhalten, drei Fehlbilder', async ({ page }) => {
    const errors = await prepare(page, name);
    const sheet = await openSheet(page);
    const x = sheet.locator('.xv2');
    await expect(x).toHaveCount(1);
    await expect(x).toHaveAttribute('data-xv2', name);
    await expect(sheet.locator('[data-x2="fig"]')).toHaveAttribute('role', 'img');
    await expect(sheet.locator('.xv2-hint')).toContainText('Schema mit Durchschnittsmaßen');
    await expect(x).toContainText('Diese Anleitung zeigt den Klimmzug mit Band: Ein Band hängt als Schlaufe an der Stange, dein Fuß oder Knie ist in der Schlaufe, und das Band trägt einen Teil deines Körpergewichts.');
    await expect(x).toContainText('Die Griffbreite siehst du von der Seite nicht.');
    await expect(sheet.locator('[data-x2="fig"]')).toHaveAttribute('aria-label', /Klimmzug mit Band.*Ein Band läuft von der Stange zu deinem Fuß.*Endposition: Kinn auf Höhe der Stange/);
    await expect(sheet.locator('[data-x2="scrub"]')).toHaveAttribute('aria-label', /Hang mit gestreckten Armen/);
    await expect(x).toContainText('Einstellung');   /* einstellung:true (X4c-E35) */
    await expect(x).toContainText('Nimm zu Beginn dickere Bänder (mehr Hilfe).');
    await expect(sheet.locator('[data-x2="fig"] path[style*="var(--dv)"]')).toHaveCount(2);   /* Band: Linie und Schlaufe */
    await page.waitForTimeout(700);
    await expect(x).toHaveAttribute('data-u', '0');
    const before = await sheet.locator('[data-x2="fig"]').innerHTML();
    await sheet.locator('[data-x2="scrub"]').fill('100');
    await expect(x).toHaveAttribute('data-u', '1');
    expect(await sheet.locator('[data-x2="fig"]').innerHTML()).not.toBe(before);
    const btns = sheet.locator('[data-x2="ph"]');
    await expect(btns).toHaveCount(3);
    await btns.nth(1).click();
    await expect(x).toHaveAttribute('data-u', '0.5');
    await expect(btns.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await btns.nth(0).click();
    await sheet.locator('[data-x2="play"]').click();
    await expect(sheet.locator('[data-x2="play"]')).toHaveText('Anhalten');
    await expect.poll(async () => +(await x.getAttribute('data-u')), { timeout: 6000 }).toBeGreaterThan(0.1);
    await sheet.locator('[data-x2="play"]').click();
    await expect(sheet.locator('[data-x2="play"]')).toHaveText('Abspielen');
    for (const sel of ['[data-x2="play"]', '[data-x2="scrub"]', '[data-x2="ph"]']) for (const h of await sheet.locator(sel).evaluateAll((a) => a.map((e) => e.getBoundingClientRect().height))) expect(h, sel).toBeGreaterThanOrEqual(44);
    const n = await sheet.locator('.xv2-err').count();
    expect(n).toBe(3);
    await expect(sheet.locator('.xv2-err svg[role="img"]')).toHaveCount(n);
    await sheet.locator('[data-close]').last().click();
    await expect(page.locator('#sheet .sheet')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test('Englisch: Untertitel, Phasenknopf und Name des Fehlbilds', async ({ page }) => {
    const errors = await prepare(page, name, { lang: 'en' });
    const sheet = await openSheet(page);
    const x = sheet.locator('.xv2');
    await expect(x).toContainText('This guide shows the band-assisted pull-up');
    await expect(x).toContainText('Arms not fully extended at the bottom');
    await expect(sheet.locator('[data-x2="ph"]').nth(1)).toHaveText('Middle');
    expect(errors).toEqual([]);
  });
  test('Abspielen: Phasenname passt zur Richtung (steigendes u / fallendes u, fest erwartet)', async ({ page }) => {
    const errors = await prepare(page, name);
    const sheet = await openSheet(page);
    const x = sheet.locator('.xv2');
    await sheet.locator('[data-x2="play"]').click();
    const samples = await x.evaluate(async (el) => {
      const out = []; let prev = null;
      const t0 = performance.now();
      while (performance.now() - t0 < 10500) {
        await new Promise((r) => setTimeout(r, 60));
        const u = +el.getAttribute('data-u'), n = el.querySelector('[data-x2="phn"]').textContent;
        if (prev !== null && u > prev + 0.004 && u < 0.99) out.push(['up', n]);
        if (prev !== null && u < prev - 0.004 && u > 0.01) out.push(['down', n]);
        prev = u;
      }
      return out;
    });
    const up = samples.filter((q) => q[0] === 'up'), down = samples.filter((q) => q[0] === 'down');
    expect(up.length).toBeGreaterThan(5); expect(down.length).toBeGreaterThan(5);
    for (const q of up) expect(q[1]).toBe(PHASE[0]);
    for (const q of down) expect(q[1]).toBe(PHASE[1]);
    await expect(x).toHaveAttribute('data-xv2', name);
    expect(errors).toEqual([]);
  });
  test(`Sichtbarkeit ohne Vorschau-Schalter: ${FREI ? 'freigegeben, neue Darstellung' : 'noch nicht freigegeben, alte Darstellung'}`, async ({ page }) => {
    const errors = await prepare(page, name, { preview: false });
    const sheet = await openSheet(page);
    await expect(sheet.locator('.xv2')).toHaveCount(FREI ? 1 : 0);
    await expect(sheet.locator('.xv svg.xv-svg[data-tpl="pullup"] .bnd')).toHaveCount(FREI ? 0 : 1);   /* Merkmal der alten Darstellung: Vorlage "pullup" mit Band (.bnd) aus src/data/exvis.js */
    expect(await page.evaluate((n) => BL.exvis2.data[BL.exvis2.canon(n)].abgenommen, name)).toBe(FREI);
    expect(errors).toEqual([]);
  });
  for (const [theme, rgb] of [['dark', 'rgb(255, 154, 92)'], ['light', 'rgb(185, 58, 8)']]) test(`${theme}: Band in der Farbe des Tokens --dv, hinter der Figur, folgt dem Fuß`, async ({ page }) => {
    const errors = await prepare(page, name, { theme });
    const sheet = await openSheet(page);
    const fig = sheet.locator('[data-x2="fig"]');
    const col = await fig.locator('path[style*="var(--dv)"]').first().evaluate((e) => getComputedStyle(e).stroke);
    expect(col).toBe(rgb);
    const order = await fig.evaluate((svg) => { const k = [...svg.querySelectorAll('path,circle,ellipse')]; const b = k.findIndex((e) => (e.getAttribute('style') || '').includes('--dv')), t = k.findIndex((e) => (e.getAttribute('class') || '').includes('x2-tor')); return [b, t]; });
    expect(order[0], 'Band vor dem Rumpf gezeichnet (dahinter)').toBeGreaterThanOrEqual(0); expect(order[0]).toBeLessThan(order[1]);
    const y0 = await fig.locator('path[style*="var(--dv)"]').first().getAttribute('d');
    await sheet.locator('[data-x2="scrub"]').fill('100');
    expect(await fig.locator('path[style*="var(--dv)"]').first().getAttribute('d')).not.toBe(y0);
    expect(errors).toEqual([]);
  });
  for (const theme of ['dark', 'light']) test(`${theme}, 360 px: kein Überlauf`, async ({ page }) => {
    const errors = await prepare(page, name, { theme, width: 360 });
    const sheet = await openSheet(page);
    const ov = await sheet.evaluate((sh) => {
      const out = { sheet: sh.scrollWidth - sh.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [] };
      const r = sh.getBoundingClientRect();
      sh.querySelectorAll('.xv2 *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) out.wide.push(e.tagName + '.' + (e.getAttribute('class') || '')); });
      return out;
    });
    expect(ov.sheet).toBeLessThanOrEqual(0); expect(ov.doc).toBeLessThanOrEqual(0); expect(ov.wide).toEqual([]);
    expect(await sheet.locator('.xv2').evaluate((e) => e.classList.contains('is-light'))).toBe(theme === 'light');
    await shot(page, `${slug(name)}-${theme}-start`);
    await sheet.locator('[data-x2="scrub"]').fill('100'); await shot(page, `${slug(name)}-${theme}-tief`);
    if (SHOTS) { await sheet.locator('.xv2-errs').scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-fehler`); }
    expect(errors).toEqual([]);
  });
  for (const theme of ['dark', 'light']) test(`${theme}, 390 px: Bilder für die Sichtprüfung (nur mit EXVIS2_SHOTS)`, async ({ page }) => {
    test.skip(!SHOTS, 'EXVIS2_SHOTS nicht gesetzt');
    const errors = await prepare(page, name, { theme, width: 390 });
    const sheet = await openSheet(page);
    const fig = sheet.locator('[data-x2="fig"]');
    await fig.scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-start`);
    await sheet.locator('[data-x2="ph"]').nth(1).click(); await fig.scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-mitte`);
    await sheet.locator('[data-x2="ph"]').nth(2).click(); await fig.scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-ende`);
    const errs = sheet.locator('.xv2-err'), n = await errs.count();
    expect(n).toBe(3);   /* drei Fehlbilder (X4c-E33) */
    for (let i = 0; i < n; i++) { await errs.nth(i).scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-fehler${i + 1}`); }
    expect(errors).toEqual([]);
  });
});
/* geändert mit X4c-2 (X4c-E41): „Klimmzug mit Band“ hat jetzt einen Datensatz (seit der Abnahme am 16.11.2026 freigegeben: abgenommen:true, ohne Vorschau-Schalter die neue Darstellung); der frühere Test „kein Datensatz, kein Alias“ ist ersetzt durch die Sichtbarkeitsprüfung in test/e2e/exvis2.x4c2.spec.mjs */

/* „Klimmzug mit Band“ ohne Vorschau-Schalter: freigegeben (FREI): die neue Darstellung; war FREI false, die alte mit .bnd (ersetzt den früheren Test „kein Datensatz, kein Alias“ in exvis2.x4c.spec.mjs) */
test(`Klimmzug mit Band: Datensatz da, ohne Vorschau-Schalter ${FREI ? 'neue' : 'alte'} Darstellung`, async ({ page }) => {
  const errors = await prepare(page, name, { preview: false });
  const sheet = await openSheet(page);
  await expect(sheet.locator('.xv2')).toHaveCount(FREI ? 1 : 0);
  await expect(sheet.locator('.xv svg.xv-svg[data-tpl="pullup"]')).toHaveCount(FREI ? 0 : 1);
  if (!FREI) await expect(sheet.locator('.xv-tech li').last()).toContainText('Das Band unter dem Fuß oder Knie');
  expect(await page.evaluate((n) => { const X = BL.exvis2; return [X.data[n] !== undefined, X.canon(n), X.has(n), X.preview]; }, name)).toEqual([true, name, FREI, false]);
  expect(errors).toEqual([]);
});
