/* Übungsdarstellung 2, Paket X5c (Trizeps Überkopf Kurzhantel): Stichprobe im Blatt „Ablauf“ (mit Vorschau-Schalter). Bilder nur, wenn EXVIS2_SHOTS auf einen Ordner außerhalb des Repos zeigt. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const name = 'Trizeps Überkopf Kurzhantel';
/* fest erwartet (nicht aus dem Datensatz gelesen): Phasenname bei steigendem u und bei fallendem u (de) */
const PHASE = ['Hochdrücken', 'Senken'];
const FREI = true;   /* freigegeben mit der Abnahme X5c (16.11.2026) */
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
    plan.catalog[n] = plan.catalog[n] || { grp: 'Arme', sets: 2, rest: 60, warm: 0, type: 'I', step: 2 };
    await db.doc('config/plan').set(plan);
    const d = new Date(); const p = (x) => String(x).padStart(2, '0');
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    await db.doc('sessions/x3-offen').set({ id: 'x3-offen', n: 99998, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
      ex: [{ grp: 'Arme', name: n, warmup: false, sets: [{ tag: '1', kg: 10, reps: 10 }] }], t: Date.now() });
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

test.describe('X5c Trizeps Überkopf Kurzhantel', () => {
  test('Blatt öffnet, Untertitel, Regler bewegt die Figur, Phasenknöpfe, Abspielen und Anhalten, zwei Fehlbilder, Überschrift Bewegungsumfang', async ({ page }) => {
    const errors = await prepare(page, name);
    const sheet = await openSheet(page);
    const x = sheet.locator('.xv2');
    await expect(x).toHaveCount(1);
    await expect(x).toHaveAttribute('data-xv2', name);
    await expect(sheet.locator('[data-x2="fig"]')).toHaveAttribute('role', 'img');
    await expect(sheet.locator('.xv2-hint')).toContainText('Schema mit Durchschnittsmaßen');
    await expect(x).toContainText('Diese Anleitung zeigt die Trizeps-Streckung über Kopf im Stehen mit einer Kurzhantel, die du mit beiden Händen hältst');
    await expect(x).toContainText('NFPT beschreibt sie im Sitzen mit Rückenlehne.');
    await expect(sheet.locator('[data-x2="fig"]')).toHaveAttribute('aria-label', /Seitenansicht Trizeps-Streckung über Kopf.*Schrittstellung.*Endposition: Arme senkrecht nach oben, Ellbogen nicht ganz durchgedrückt, die Hantel hängt senkrecht direkt über dem Kopf/);
    await expect(sheet.locator('[data-x2="scrub"]')).toHaveAttribute('aria-label', /Bewegung von 90 Grad gebeugten Ellbogen mit der Hantel hinter dem Kopf bis zu senkrechten Armen/);
    await expect(x.locator('h6', { hasText: 'Bewegungsumfang' })).toHaveCount(1);
    await expect(x).not.toContainText('Wie tief?');
    await expect(x).not.toContainText('Einstellung');
    await expect(sheet.locator('[data-x2="fig"] rect.x2-dbh')).toHaveCount(1);   /* eine Hantel: ein Griff, zwei Köpfe */
    await expect(sheet.locator('[data-x2="fig"] rect.x2-db')).toHaveCount(2);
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
    expect(n).toBe(2);
    await expect(sheet.locator('.xv2-err svg[role="img"]')).toHaveCount(n);
    await sheet.locator('[data-close]').last().click();
    await expect(page.locator('#sheet .sheet')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test('Englisch: Untertitel, Phasenknopf, Name des Fehlbilds, Überschrift', async ({ page }) => {
    const errors = await prepare(page, name, { lang: 'en' });
    const sheet = await openSheet(page);
    const x = sheet.locator('.xv2');
    await expect(x).toContainText('This guide shows the standing overhead triceps extension with one dumbbell held in both hands');
    await expect(x).toContainText('Upper arms move backwards');
    await expect(x).toContainText('Head tilted forward');
    await expect(x.locator('h6', { hasText: 'Range of motion' })).toHaveCount(1);
    await expect(sheet.locator('[data-x2="ph"]').nth(1)).toHaveText('Middle');
    expect(errors).toEqual([]);
  });
  test('Abspielen: Phasenname passt zur Richtung (steigendes u: Hochdrücken, fallendes u: Senken, fest erwartet)', async ({ page }) => {
    const errors = await prepare(page, name);
    const sheet = await openSheet(page);
    const x = sheet.locator('.xv2');
    await sheet.locator('[data-x2="play"]').click();
    const samples = await x.evaluate(async (el) => {
      const out = []; let prev = null;
      const t0 = performance.now();
      while (performance.now() - t0 < 6500) {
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
    await expect(sheet.locator('.xv svg.xv-svg[data-tpl="tri_over"]')).toHaveCount(FREI ? 0 : 1);   /* Merkmal der alten Darstellung: Vorlage "tri_over" aus src/data/exvis.js */
    expect(await page.evaluate((n) => BL.exvis2.data[BL.exvis2.canon(n)].abgenommen, name)).toBe(FREI);
    expect(errors).toEqual([]);
  });
  for (const theme of ['dark', 'light']) test(`${theme}: eine Hantel vor der Figur, senkrecht, Farben aus den Tokens, folgt der Hand`, async ({ page }) => {
    const errors = await prepare(page, name, { theme });
    const sheet = await openSheet(page);
    const fig = sheet.locator('[data-x2="fig"]');
    const order = await fig.evaluate((svg) => { const k = [...svg.querySelectorAll('path,circle,ellipse,rect')], idx = (f) => k.findIndex(f); return { tor: idx((e) => (e.getAttribute('class') || '').includes('x2-tor')), db: idx((e) => e.getAttribute('class') === 'x2-dbh'), hand: idx((e) => e.tagName === 'circle' && e.getAttribute('r') === '4.3') }; });
    expect(order.db, 'Hantel nach dem Rumpf (davor)').toBeGreaterThan(order.tor); expect(order.hand, 'Hand über der Hantel').toBeGreaterThan(order.db);
    const cols = await fig.evaluate((svg) => { const g = (sel) => getComputedStyle(svg.querySelector(sel)).fill; return { kopf: g('rect.x2-db'), griff: g('rect.x2-dbh') }; });
    expect(cols.kopf).not.toBe('none'); expect(cols.griff).not.toBe('none'); expect(cols.kopf).not.toBe('rgb(0, 0, 0)');
    const y0 = await fig.locator('rect.x2-dbh').getAttribute('y'), v = await fig.locator('rect.x2-db').first().evaluate((e) => [e.getAttribute('width'), e.getAttribute('height')]);
    await sheet.locator('[data-x2="scrub"]').fill('100');
    expect(await fig.locator('rect.x2-dbh').getAttribute('y')).not.toBe(y0);
    expect(await fig.locator('rect.x2-db').first().evaluate((e) => [e.getAttribute('width'), e.getAttribute('height')])).toEqual(v);   /* die Hantel bleibt gleich groß und hängt (Achse senkrecht) */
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
    expect(n).toBe(2);   /* zwei Fehlbilder (X5a-E8) */
    for (let i = 0; i < n; i++) { await errs.nth(i).scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-fehler${i + 1}`); }
    expect(errors).toEqual([]);
  });
});
