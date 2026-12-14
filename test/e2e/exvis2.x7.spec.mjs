/* Übungsdarstellung 2, Paket X7 (Seitheben Maschine, drei Blätter, mit Vorschau-Schalter; nach der Freischaltung ohne): Stichprobe im Blatt „Ablauf“. Bilder nur, wenn EXVIS2_SHOTS auf einen Ordner außerhalb des Repos zeigt.
   Muster exvis2.x6d3.spec.mjs. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const name = 'Seitheben Maschine';
const V = '.xv2:not([hidden])';
const PHASE = ['Heben', 'Senken'];   /* fest erwartet: Phasenname bei steigendem u und bei fallendem u (de) */
const FREI = true;                       /* freigeschaltet mit der Abnahme X7 (Opus, 22.11.2026) */
const SHOTS = process.env.EXVIS2_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const BL = [['brust', 'Seitheben Maschine'], ['lehne', 'Seitheben Maschine|lehne'], ['stehend', 'Seitheben Maschine|stehend']];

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
  await page.evaluate(async (n) => {
    const db = await BL.store();
    const snap = await db.doc('config/plan').get(); const plan = snap.data();
    plan.catalog[n] = plan.catalog[n] || { grp: 'Schulter', sets: 3, rest: 90, warm: 0, type: 'I', step: 2.5 };
    await db.doc('config/plan').set(plan);
    const d = new Date(); const p = (x) => String(x).padStart(2, '0');
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    await db.doc('sessions/x7-offen').set({ id: 'x7-offen', n: 99993, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
      ex: [{ grp: 'Schulter', name: n, warmup: false, sets: [{ tag: '1', kg: 30, reps: 12 }] }], t: Date.now() });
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
const shot = async (page, n) => { if (SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
async function wahl(sheet, i) { await sheet.locator(V + ' [data-x2="blatt"]').nth(i).click(); }
const blatt = (sheet, i) => sheet.locator('.xv2[data-xv2="' + BL[i][1] + '"]');

test.describe('X7 Seitheben Maschine', () => {
  test('mit Vorschau: Blatt öffnet mit „Gesicht zum Gerät“ gedrückt; Regler bewegt die Figur; Überschriften, Live-Werte „Arme gehoben“ und „Ellbogen angehoben“', async ({ page }) => {
    const errors = await prepare(page);
    const sheet = await openSheet(page);
    const hull = sheet.locator('.xv2-bl'); await expect(hull).toHaveCount(1); await expect(hull).toHaveAttribute('data-blatt', 'brust');
    await expect(sheet.locator('.xv2')).toHaveCount(3); await expect(sheet.locator(V)).toHaveCount(1);
    const seg = sheet.locator(V + ' .xv2-seg[role="group"][aria-label="Bauart"]'); await expect(seg).toHaveCount(1);
    const b = seg.locator('button'); await expect(b).toHaveCount(3);
    await expect(b.nth(0)).toHaveText('Gesicht zum Gerät'); await expect(b.nth(1)).toHaveText('Mit Lehne'); await expect(b.nth(2)).toHaveText('Stehend');
    await expect(b.nth(0)).toHaveAttribute('aria-pressed', 'true');
    const x = sheet.locator(V), fig = sheet.locator(V + ' [data-x2="fig"]'); const before = await fig.innerHTML();
    await sheet.locator(V + ' [data-x2="scrub"]').fill('100'); await expect(x).toHaveAttribute('data-u', '1'); expect(await fig.innerHTML()).not.toBe(before);
    await expect(x.locator('.xv2-vals')).toContainText('Arme gehoben'); await expect(x.locator('.xv2-vals')).toContainText('Ellbogen angehoben');
    await expect(x.locator('[data-x2="v0"]')).toHaveText('90°'); await expect(x.locator('[data-x2="v1"]')).toHaveText('31 cm');
    for (const t of ['Bewegungsumfang', 'Einstellung', 'Sitz zu tief: Schultern unter den Drehpunkten', 'Sitz zu hoch: Schultern über den Drehpunkten']) await expect(x).toContainText(t);
    await expect(x.locator('.xv2-err')).toHaveCount(2); await expect(x.locator('.xv2-pts li')).toHaveCount(4); await expect(x.locator('details.xv2-src a')).toHaveCount(5);
    expect(errors).toEqual([]);
  });
  test('Umschalten: jeweils nur dieses Blatt sichtbar, data-blatt, Fokus auf dem gedrückten Knopf, eigene Quellenzeile; zurück stellt Blatt 1 zeichengleich her', async ({ page }) => {
    const errors = await prepare(page);
    const sheet = await openSheet(page); const hull = sheet.locator('.xv2-bl');
    await sheet.locator(V + ' [data-x2="scrub"]').fill('60'); const vorher = await blatt(sheet, 0).evaluate((e) => e.outerHTML);
    const urls = [5, 4, 4], first = ['https://www.acefitness.org/resources/everyone/exercise-library/295/lateral-shoulder-raise/', 'https://hrs.byu.edu/strength-training/machines', 'https://www.acefitness.org/resources/everyone/exercise-library/26/lateral-raise/'];
    for (const i of [1, 2]) {
      await wahl(sheet, i);
      await expect(hull).toHaveAttribute('data-blatt', BL[i][0]); await expect(sheet.locator(V)).toHaveCount(1); await expect(blatt(sheet, i)).toBeVisible(); await expect(blatt(sheet, 0)).toBeHidden();
      await expect(sheet.locator(V + ' [data-x2="blatt"][aria-pressed="true"]')).toBeFocused(); await expect(sheet.locator(V + ' [data-x2="blatt"][aria-pressed="true"]')).toHaveText(['', 'Mit Lehne', 'Stehend'][i]);
      await expect(sheet.locator(V + ' details.xv2-src a')).toHaveCount(urls[i]); await expect(sheet.locator(V + ' details.xv2-src a').first()).toHaveAttribute('href', first[i]);
    }
    await expect(sheet.locator(V)).toContainText('keine Anleitung einer Fachorganisation gefunden');
    await wahl(sheet, 0); await expect(hull).toHaveAttribute('data-blatt', 'brust'); await expect(sheet.locator(V + ' [data-x2="blatt"][aria-pressed="true"]')).toHaveText('Gesicht zum Gerät');
    expect(await blatt(sheet, 0).evaluate((e) => e.outerHTML)).toBe(vorher.replace(/ hidden(?=[ >])/, '').replace(/data-u="[^"]*"/, 'data-u="0.6"'));
    expect(errors).toEqual([]);
  });
  test('Alle Blätter: Regler, Phasenknöpfe und Abspielen („Heben“ bei steigendem, „Senken“ bei fallendem u); Umschalten während des Abspielens hält an; Knöpfe mindestens 44 px', async ({ page }) => {
    const errors = await prepare(page);
    const sheet = await openSheet(page);
    for (const i of [0, 1, 2]) {
      if (i) await wahl(sheet, i);
      const x = sheet.locator(V); await expect(x).toHaveAttribute('data-xv2', BL[i][1]);
      const btns = sheet.locator(V + ' [data-x2="ph"]'); await expect(btns).toHaveCount(3); await btns.nth(1).click(); await expect(x).toHaveAttribute('data-u', '0.5'); await btns.nth(0).click(); await expect(x).toHaveAttribute('data-u', '0');
      for (const sel of ['[data-x2="play"]', '[data-x2="scrub"]', '[data-x2="ph"]', '[data-x2="blatt"]']) for (const h of await sheet.locator(V + ' ' + sel).evaluateAll((a) => a.map((e) => e.getBoundingClientRect().height))) expect(h, sel).toBeGreaterThanOrEqual(44);
      const samples = await x.evaluate(async (el) => {
        el.querySelector('[data-x2="play"]').click(); const out = []; let prev = null; const t0 = performance.now();
        while (performance.now() - t0 < 6500) { await new Promise((r) => setTimeout(r, 60)); const u = +el.getAttribute('data-u'), n = el.querySelector('[data-x2="phn"]').textContent;
          if (prev !== null && u > prev + 0.004 && u < 0.99) out.push(['up', n]); if (prev !== null && u < prev - 0.004 && u > 0.01) out.push(['down', n]); prev = u; }
        return out;
      });
      const up = samples.filter((q) => q[0] === 'up'), down = samples.filter((q) => q[0] === 'down'); expect(up.length).toBeGreaterThan(5); expect(down.length).toBeGreaterThan(5);
      for (const q of up) expect(q[1]).toBe(PHASE[0]); for (const q of down) expect(q[1]).toBe(PHASE[1]);
      await wahl(sheet, i === 2 ? 0 : i + 1);
      for (const k of [0, 1, 2]) await expect(blatt(sheet, k).locator('[data-x2="play"]')).toHaveText('Abspielen');
      if (i === 2) continue; await wahl(sheet, 0);
    }
    expect(errors).toEqual([]);
  });
  test('Ohne Vorschau und ohne Freischaltung: die alte Darstellung mit der Notiz zur Maschine, kein Umschalter, kein neues Blatt', async ({ page }) => {
    test.skip(FREI, 'nach der Freischaltung zeigt das Blatt die neue Darstellung');
    const errors = await prepare(page, { preview: false });
    const sheet = await openSheet(page);
    await expect(sheet.locator('.xv2')).toHaveCount(0); await expect(sheet.locator('[data-x2="blatt"]')).toHaveCount(0);
    await expect(sheet).toContainText('An der Maschine führen Polster oder Griffe die Arme; stell den Sitz so ein, dass die Schultern auf Höhe der Drehpunkte sind.');
    expect(errors).toEqual([]);
  });
  test('Ohne Vorschau nach der Freischaltung: drei Blätter mit Umschalter, keine alte Darstellung', async ({ page }) => {
    test.skip(!FREI, 'erst nach der Freischaltung');
    const errors = await prepare(page, { preview: false });
    const sheet = await openSheet(page);
    await expect(sheet.locator('.xv2')).toHaveCount(3); await expect(sheet.locator('[data-x2="blatt"]')).toHaveCount(9);   /* je Blatt drei Knöpfe */
    await expect(sheet.locator('.xv svg.xv-svg')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test('Englisch: „Machine type“, „Facing the machine“, „Backrest“, „Standing“, Fehlbilder', async ({ page }) => {
    const errors = await prepare(page, { lang: 'en' });
    const sheet = await openSheet(page);
    await expect(sheet.locator(V + ' .xv2-seg[aria-label="Machine type"]')).toHaveCount(1);
    for (const [i, t] of ['Facing the machine', 'Backrest', 'Standing'].entries()) await expect(sheet.locator(V + ' [data-x2="blatt"]').nth(i)).toHaveText(t);
    await expect(sheet.locator(V)).toContainText('Seat too low: shoulders below the pivots'); await expect(sheet.locator(V)).toContainText('Elbows raised');
    await wahl(sheet, 2); await expect(sheet.locator(V)).toContainText('No professional body describes this machine type'); await expect(sheet.locator(V)).toContainText('Shrugged shoulders');
    expect(errors).toEqual([]);
  });
  for (const lang of ['', 'en']) for (const theme of ['dark', 'light']) test(`${theme} ${lang || 'de'}, 360 px: kein Überlauf in allen Blättern`, async ({ page }) => {
    const errors = await prepare(page, { theme, width: 360, lang });
    const sheet = await openSheet(page);
    for (const i of [0, 1, 2]) {
      if (i) await wahl(sheet, i);
      const ov = await sheet.evaluate((sh) => {
        const out = { sheet: sh.scrollWidth - sh.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [], err: [] };
        const r = sh.getBoundingClientRect();
        sh.querySelectorAll('.xv2:not([hidden]) *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) out.wide.push(e.tagName + '.' + (e.getAttribute('class') || '')); });
        sh.querySelectorAll('.xv2:not([hidden]) .xv2-err').forEach((c) => { const cb = c.getBoundingClientRect(); c.querySelectorAll('svg *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > cb.right + 1 || b.left < cb.left - 1)) out.err.push(e.tagName); }); });
        return out;
      });
      expect(ov.sheet).toBeLessThanOrEqual(0); expect(ov.doc).toBeLessThanOrEqual(0); expect(ov.wide).toEqual([]); expect(ov.err).toEqual([]);
      expect(await sheet.locator(V).evaluate((e) => e.classList.contains('is-light'))).toBe(theme === 'light');
    }
    expect(errors).toEqual([]);
  });
  for (const theme of ['dark', 'light']) test(`${theme}, 390 px: Bilder aller Blätter für die Sichtprüfung (nur mit EXVIS2_SHOTS)`, async ({ page }) => {
    test.skip(!SHOTS, 'EXVIS2_SHOTS nicht gesetzt');
    const errors = await prepare(page, { theme, width: 390 });
    const sheet = await openSheet(page);
    for (const [i, [bl]] of BL.entries()) {
      if (i) await wahl(sheet, i);
      const fig = sheet.locator(V + ' [data-x2="fig"]');
      for (const [k, ph] of [[0, 'start'], [1, 'mitte'], [2, 'ende']]) { await sheet.locator(V + ' [data-x2="ph"]').nth(k).click(); await fig.scrollIntoViewIfNeeded(); await shot(page, `${bl}-${theme}-390-${ph}`); }
      const errs = sheet.locator(V + ' .xv2-err'), n = await errs.count(); expect(n).toBe(2);
      for (let j = 0; j < n; j++) { await errs.nth(j).scrollIntoViewIfNeeded(); await shot(page, `${bl}-${theme}-390-fehler${j + 1}`); }
    }
    expect(errors).toEqual([]);
  });
});
