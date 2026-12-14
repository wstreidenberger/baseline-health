/* Übungsdarstellung 2, Paket X6a (Beinstrecker): Stichprobe im Blatt „Ablauf“ (mit Vorschau-Schalter). Bilder nur, wenn EXVIS2_SHOTS auf einen Ordner außerhalb des Repos zeigt. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const name = 'Beinstrecker';
const PHASE = ['Strecken', 'Senken'];   /* fest erwartet: Phasenname bei steigendem u und bei fallendem u (de) */
const FREI = true;                       /* freigegeben mit der Abnahme a4f0fd5 (19.11.2026, X6a-E16) */
const SHOTS = process.env.EXVIS2_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
/* Wortlaut fest nach Bauplan H6 (nicht aus dem Code gelesen) */
const HW_TITEL = 'Hinweis zum Knie';
const HW_START = 'Zwei Fachorganisationen sehen den Beinstrecker unterschiedlich. ACE (American Council on Exercise) schreibt 2015 in einem Fachartikel für Trainer:';
const HW_ENDE = 'Zum Knorpel sagt der NSCA-Artikel nichts.';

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
    plan.catalog[n] = plan.catalog[n] || { grp: 'Beine', sets: 3, rest: 90, warm: 0, type: 'C', step: 2 };
    await db.doc('config/plan').set(plan);
    const d = new Date(); const p = (x) => String(x).padStart(2, '0');
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    await db.doc('sessions/x6a-offen').set({ id: 'x6a-offen', n: 99996, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
      ex: [{ grp: 'Beine', name: n, warmup: false, sets: [{ tag: '1', kg: 30, reps: 12 }] }], t: Date.now() });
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

test.describe('X6a Beinstrecker', () => {
  test('Blatt öffnet, Untertitel, Regler bewegt das Bein (Knie und Hüfte bleiben), Phasenknöpfe, Abspielen, drei Fehlbilder, Überschriften', async ({ page }) => {
    const errors = await prepare(page, name);
    const sheet = await openSheet(page);
    const x = sheet.locator('.xv2');
    await expect(x).toHaveCount(1); await expect(x).toHaveAttribute('data-xv2', name);
    await expect(x).toContainText('Diese Anleitung zeigt den Beinstrecker an der Maschine im Sitzen');
    await expect(x.locator('h6', { hasText: 'Bewegungsumfang' })).toHaveCount(1); await expect(x.locator('h6', { hasText: 'Einstellung' })).toHaveCount(1);
    await expect(sheet.locator('[data-x2="fig"]')).toHaveAttribute('aria-label', /Seitenansicht Beinstrecker an der Maschine/);
    const fig = sheet.locator('[data-x2="fig"]');
    const knee = () => fig.locator('circle.x2-bench').first().evaluate((e) => [+e.getAttribute('cx'), +e.getAttribute('cy')]);
    await page.waitForTimeout(500);
    const before = await fig.innerHTML(), pad0 = await fig.locator('circle.x2-db').evaluate((e) => [+e.getAttribute('cx'), +e.getAttribute('cy')]);
    await sheet.locator('[data-x2="scrub"]').fill('100');
    await expect(x).toHaveAttribute('data-u', '1');
    const pad1 = await fig.locator('circle.x2-db').evaluate((e) => [+e.getAttribute('cx'), +e.getAttribute('cy')]);
    expect(await fig.innerHTML()).not.toBe(before); expect(pad1[0]).toBeGreaterThan(pad0[0] + 20); expect(pad1[1]).toBeLessThan(pad0[1] - 20);
    expect(knee).toBeTruthy();
    const btns = sheet.locator('[data-x2="ph"]'); await expect(btns).toHaveCount(3);
    await btns.nth(1).click(); await expect(x).toHaveAttribute('data-u', '0.5');
    await sheet.locator('[data-x2="play"]').click(); await expect(sheet.locator('[data-x2="play"]')).toHaveText('Anhalten');
    await expect.poll(async () => +(await x.getAttribute('data-u')), { timeout: 6000 }).toBeGreaterThan(0.1);
    await sheet.locator('[data-x2="play"]').click(); await expect(sheet.locator('[data-x2="play"]')).toHaveText('Abspielen');
    for (const sel of ['[data-x2="play"]', '[data-x2="scrub"]', '[data-x2="ph"]']) for (const h of await sheet.locator(sel).evaluateAll((a) => a.map((e) => e.getBoundingClientRect().height))) expect(h, sel).toBeGreaterThanOrEqual(44);
    const n = await sheet.locator('.xv2-err').count(); expect(n).toBe(3);
    await expect(sheet.locator('.xv2-err svg[role="img"]')).toHaveCount(n);
    await expect(x).toContainText('Knie durchgedrückt'); await expect(x).toContainText('Nicht ganz zurück'); await expect(x).toContainText('Knie nicht am Drehpunkt');
    await sheet.locator('[data-close]').last().click(); await expect(page.locator('#sheet .sheet')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test('Kasten „Hinweis zum Knie“ (X6a-E12): einmal, nach der Bühne und vor den Werten, Wortlaut fest, Quelle ACE und NSCA', async ({ page }) => {
    const errors = await prepare(page, name);
    const sheet = await openSheet(page);
    const hw = sheet.locator('.xv2 [data-xv-hinweis]'); await expect(hw).toHaveCount(1);
    await expect(hw.locator('b')).toHaveText(HW_TITEL);
    const t = await hw.locator('p').textContent(); expect(t.startsWith(HW_START)).toBe(true); expect(t.endsWith(HW_ENDE)).toBe(true);
    await expect(hw.locator('small')).toContainText('Quellen: ACE Expert Article, „Train This, Not That: The Leg Edition“ (Shana Verstegen, 2015), Abschnitt „Seated Leg Extension“; NSCA Personal Training Quarterly 4 (4)');
    const ord = await sheet.locator('.xv2').evaluate((r) => ['xv2-stage', 'xv2-hw', 'xv2-vals'].map((c) => [...r.querySelectorAll('*')].indexOf(r.querySelector('.' + c))));
    expect(ord[0]).toBeLessThan(ord[1]); expect(ord[1]).toBeLessThan(ord[2]);
    expect(errors).toEqual([]);
  });
  test('Englisch: Untertitel, Name der Fehlbilder, Kasten „Note on the knee“, Phasenknopf', async ({ page }) => {
    const errors = await prepare(page, name, { lang: 'en' });
    const sheet = await openSheet(page); const x = sheet.locator('.xv2');
    await expect(x).toContainText('This guide shows the seated leg extension on the machine');
    await expect(x).toContainText('Knees locked'); await expect(x).toContainText('Not all the way back'); await expect(x).toContainText('Knees not at the pivot');
    await expect(sheet.locator('[data-xv-hinweis] b')).toHaveText('Note on the knee');
    await expect(sheet.locator('[data-xv-hinweis] p')).toContainText('Two professional organizations see the leg extension differently.');
    await expect(sheet.locator('[data-x2="ph"]').nth(1)).toHaveText('Middle');
    expect(errors).toEqual([]);
  });
  test('Abspielen: Phasenname passt zur Richtung (steigendes u: Strecken, fallendes u: Senken, fest erwartet)', async ({ page }) => {
    const errors = await prepare(page, name);
    const sheet = await openSheet(page); const x = sheet.locator('.xv2');
    await sheet.locator('[data-x2="play"]').click();
    const samples = await x.evaluate(async (el) => {
      const out = []; let prev = null; const t0 = performance.now();
      while (performance.now() - t0 < 7500) {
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
    expect(errors).toEqual([]);
  });
  test(`Sichtbarkeit ohne Vorschau-Schalter: ${FREI ? 'freigegeben' : 'noch nicht freigegeben, alte Darstellung mit eigenem Hinweis'}`, async ({ page }) => {
    const errors = await prepare(page, name, { preview: false });
    const sheet = await openSheet(page);
    await expect(sheet.locator('.xv2')).toHaveCount(FREI ? 1 : 0);
    await expect(sheet.locator('.xv svg.xv-svg[data-tpl="leg_ext"]')).toHaveCount(FREI ? 0 : 1);
    await expect(sheet.locator('.xv-hw')).toHaveCount(FREI ? 0 : 1);
    expect(await page.evaluate((n) => BL.exvis2.data[BL.exvis2.canon(n)].abgenommen, name)).toBe(FREI);
    expect(errors).toEqual([]);
  });
  for (const theme of ['dark', 'light']) test(`${theme}: Gerät hinter der Figur, Polster und Hebel davor, Farben aus den Tokens`, async ({ page }) => {
    const errors = await prepare(page, name, { theme });
    const sheet = await openSheet(page); const fig = sheet.locator('[data-x2="fig"]');
    const order = await fig.evaluate((svg) => { const k = [...svg.querySelectorAll('path,circle,ellipse,rect')], idx = (f) => k.findIndex(f); return { tor: idx((e) => (e.getAttribute('class') || '').includes('x2-tor')), pad: idx((e) => e.tagName === 'circle' && e.getAttribute('class') === 'x2-db'), seat: idx((e) => e.tagName === 'rect' && e.getAttribute('class') === 'x2-bench') }; });
    expect(order.seat, 'Sitz hinter dem Rumpf').toBeLessThan(order.tor); expect(order.pad, 'Polster vor dem Rumpf').toBeGreaterThan(order.tor);
    const cols = await fig.evaluate((svg) => { const g = (sel) => getComputedStyle(svg.querySelector(sel)).fill; return { pad: g('circle.x2-db'), sitz: g('rect.x2-bench'), traeger: g('rect.x2-benchl') }; });
    for (const v of Object.values(cols)) { expect(v).not.toBe('none'); expect(v).not.toBe('rgb(0, 0, 0)'); }
    expect(await sheet.locator('.xv2').evaluate((e) => e.classList.contains('is-light'))).toBe(theme === 'light');
    expect(errors).toEqual([]);
  });
  for (const theme of ['dark', 'light']) test(`${theme}, 360 px: kein Überlauf (Blatt, Seite, Karten der Fehlbilder)`, async ({ page }) => {
    const errors = await prepare(page, name, { theme, width: 360 });
    const sheet = await openSheet(page);
    const ov = await sheet.evaluate((sh) => {
      const out = { sheet: sh.scrollWidth - sh.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [], err: [] };
      const r = sh.getBoundingClientRect();
      sh.querySelectorAll('.xv2 *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) out.wide.push(e.tagName + '.' + (e.getAttribute('class') || '')); });
      sh.querySelectorAll('.xv2-err').forEach((c) => { const cb = c.getBoundingClientRect(); c.querySelectorAll('svg *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > cb.right + 1 || b.left < cb.left - 1)) out.err.push(e.tagName); }); });
      return out;
    });
    expect(ov.sheet).toBeLessThanOrEqual(0); expect(ov.doc).toBeLessThanOrEqual(0); expect(ov.wide).toEqual([]); expect(ov.err).toEqual([]);
    expect(errors).toEqual([]);
  });
  for (const theme of ['dark', 'light']) test(`${theme}, 390 px: Bilder für die Sichtprüfung (nur mit EXVIS2_SHOTS)`, async ({ page }) => {
    test.skip(!SHOTS, 'EXVIS2_SHOTS nicht gesetzt');
    const errors = await prepare(page, name, { theme, width: 390 });
    const sheet = await openSheet(page); const fig = sheet.locator('[data-x2="fig"]');
    await fig.scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-start`);
    await sheet.locator('[data-x2="ph"]').nth(1).click(); await fig.scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-mitte`);
    await sheet.locator('[data-x2="ph"]').nth(2).click(); await fig.scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-ende`);
    await sheet.locator('[data-xv-hinweis]').scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-hinweis`);
    const errs = sheet.locator('.xv2-err'), n = await errs.count(); expect(n).toBe(3);
    for (let i = 0; i < n; i++) { await errs.nth(i).scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-fehler${i + 1}`); }
    expect(errors).toEqual([]);
  });
});
