/* Übungsdarstellung 2, Paket X6c-2 (Beinpresse, Umschalter Im Sitzen / Schräg 45 Grad): Stichprobe im Blatt „Ablauf“ (mit Vorschau-Schalter, solange die zweite Bauart nicht freigeschaltet ist). Bilder nur, wenn EXVIS2_SHOTS auf einen Ordner außerhalb des Repos zeigt. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const name = 'Beinpresse';
const PHASE = ['Wegdrücken', 'Zurück'];   /* fest erwartet: Phasenname bei steigendem u und bei fallendem u (de) */
const FREI2 = true;                      /* zweite Bauart freigegeben mit der Abnahme 09cf0e7 (22.11.2026): der Umschalter erscheint ohne Vorschau-Schalter */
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
    plan.catalog[n] = plan.catalog[n] || { grp: 'Beine', sets: 3, rest: 90, warm: 0, type: 'C', step: 2 };
    await db.doc('config/plan').set(plan);
    const d = new Date(); const p = (x) => String(x).padStart(2, '0');
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    await db.doc('sessions/x6c-offen').set({ id: 'x6c-offen', n: 99995, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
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
if (SHOTS) test.use({ deviceScaleFactor: 3 });
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); await page.locator('.xv2-stage').first().screenshot({ path: path.join(SHOTS, name + '-bild.png') }).catch(() => {}); } };
const slug = (n) => n.toLowerCase().replace(/[^a-z]+/g, '-');


const ERRS = (sheet) => sheet.locator('.xv2-err svg');
const snap = async (sheet) => ({ fig: await sheet.locator('[data-x2="fig"]').innerHTML(), errs: await ERRS(sheet).evaluateAll((a) => a.map((e) => e.innerHTML)), cap: await sheet.locator('[data-x2="cap"]').textContent(), vb: await sheet.locator('[data-x2="fig"]').getAttribute('viewBox') });

test.describe('X6c-2 Beinpresse: Umschalter', () => {
  test('Umschalter sichtbar, „Im Sitzen“ gedrückt; Klick auf „Schräg 45 Grad“ ändert Bild, Beschriftung, Bildnote und alle vier Fehlbilder; zurück stellt das erste Bild zeichengleich wieder her; Knöpfe mindestens 44 px', async ({ page }) => {
    const errors = await prepare(page, name, { preview: !FREI2 });
    const sheet = await openSheet(page); const x = sheet.locator('.xv2'); const grp = sheet.locator('.xv2-stage [role="group"][aria-label="Bauart der Maschine"]');
    await expect(grp).toHaveCount(1); const bt = grp.locator('[data-x2="bau"]'); await expect(bt).toHaveCount(2);
    await expect(bt.nth(0)).toHaveText('Im Sitzen'); await expect(bt.nth(1)).toHaveText('Schräg 45 Grad');
    await expect(bt.nth(0)).toHaveAttribute('aria-pressed', 'true'); await expect(bt.nth(1)).toHaveAttribute('aria-pressed', 'false'); await expect(x).toHaveAttribute('data-bau', 'sitz');
    await page.waitForTimeout(600);   /* BS2-5: die Öffnungsanimation des Blatts (Skalierung) muss abgeklungen sein, sonst misst der Knopf 43,99997 px */
    for (const h of await bt.evaluateAll((a) => a.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(43.99);
    await expect(sheet.locator('[data-x2="fig"]')).toHaveAttribute('aria-label', /Seitenansicht Beinpresse im Sitzen/);
    await expect(sheet.locator('[data-x2="cap"]')).toContainText('Die Maschine ist eine einfache Grundform: ein Sitz mit schräger Lehne');
    await expect(sheet.locator('.xv2-small')).toContainText('Das zweite Bild zeigt die schräge 45-Grad-Beinpresse');
    await page.waitForTimeout(300);
    const s0 = await snap(sheet);
    await bt.nth(1).click();
    await expect(bt.nth(1)).toHaveAttribute('aria-pressed', 'true'); await expect(bt.nth(0)).toHaveAttribute('aria-pressed', 'false'); await expect(x).toHaveAttribute('data-bau', 'schraeg');
    await expect(sheet.locator('[data-x2="fig"]')).toHaveAttribute('aria-label', /^Seitenansicht schräge 45-Grad-Beinpresse/);
    await expect(sheet.locator('[data-x2="cap"]')).toContainText('Das Bild zeigt dich und die schräge 45-Grad-Beinpresse von der Seite');
    const s1 = await snap(sheet);
    expect(s1.fig).not.toBe(s0.fig); expect(s1.cap).not.toBe(s0.cap); expect(s1.vb).not.toBe(s0.vb); expect(s1.errs).toHaveLength(4);
    s1.errs.forEach((e, i) => expect(e, 'Fehlbild ' + (i + 1)).not.toBe(s0.errs[i]));
    expect(await sheet.locator('.xv2-err h6').allTextContents()).toEqual(['Knie durchgedrückt', 'Zu tief', 'Gesäß hebt ab', 'Fersen heben ab']);   /* Überschriften und Texte bleiben stehen */
    await expect(sheet.locator('.xv2-sub')).toContainText('Beide Bilder zeigen dich von der Seite');
    await bt.nth(0).click();
    await expect(x).toHaveAttribute('data-bau', 'sitz');
    const s2 = await snap(sheet); expect(s2).toEqual(s0);
    expect(errors).toEqual([]);
  });
  test('GL-4: Klick auf den schon gedrückten Knopf ändert nichts (aria-pressed bleibt, kein Neuzeichnen)', async ({ page }) => {
    const errors = await prepare(page, name, { preview: !FREI2 });
    const sheet = await openSheet(page); const bt = sheet.locator('[data-x2="bau"]'); const fig = sheet.locator('[data-x2="fig"]');
    await fig.evaluate((e) => { e.firstElementChild.setAttribute('data-marker', 'bleibt'); });
    await bt.nth(0).click(); await expect(bt.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(fig.locator('[data-marker="bleibt"]')).toHaveCount(1);
    await bt.nth(1).click(); await expect(fig.locator('[data-marker="bleibt"]')).toHaveCount(0);
    await fig.evaluate((e) => { e.firstElementChild.setAttribute('data-marker', 'bleibt2'); });
    await bt.nth(1).click(); await bt.nth(1).focus(); await page.keyboard.press('Enter');
    await expect(bt.nth(1)).toHaveAttribute('aria-pressed', 'true'); await expect(fig.locator('[data-marker="bleibt2"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
  test('Tastatur: Tab erreicht die Knöpfe vor „Abspielen“, Enter und Leertaste schalten, der Fokus bleibt auf dem Knopf', async ({ page }) => {
    const errors = await prepare(page, name, { preview: !FREI2 });
    const sheet = await openSheet(page); const x = sheet.locator('.xv2'); const bt = sheet.locator('[data-x2="bau"]');
    expect(await sheet.evaluate((sh) => { const b = sh.querySelector('[data-x2="bau"]'), p = sh.querySelector('[data-x2="play"]'); return !!(b.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING); })).toBe(true);
    await bt.nth(0).focus(); await expect(bt.nth(0)).toBeFocused();
    await page.keyboard.press('Tab'); await expect(bt.nth(1)).toBeFocused();
    await page.keyboard.press('Enter'); await expect(x).toHaveAttribute('data-bau', 'schraeg'); await expect(bt.nth(1)).toBeFocused(); await expect(bt.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Shift+Tab'); await expect(bt.nth(0)).toBeFocused();
    await page.keyboard.press('Space'); await expect(x).toHaveAttribute('data-bau', 'sitz'); await expect(bt.nth(0)).toBeFocused(); await expect(bt.nth(0)).toHaveAttribute('aria-pressed', 'true'); await expect(bt.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Tab'); await page.keyboard.press('Space'); await expect(x).toHaveAttribute('data-bau', 'schraeg'); await expect(bt.nth(1)).toBeFocused();
    await page.keyboard.press('Tab'); await expect(sheet.locator('[data-x2="play"]')).toBeFocused();
    expect(errors).toEqual([]);
  });
  test('Regler, Phasenknöpfe und Abspielen arbeiten in der schrägen Bauart; Knöchel läuft auf 45 Grad; Hüfte bleibt; Umschalten beim Abspielen hält an und behält u; erneutes Öffnen beginnt mit „Im Sitzen“', async ({ page }) => {
    const errors = await prepare(page, name, { preview: !FREI2 });
    let sheet = await openSheet(page); const x = sheet.locator('.xv2'); const bt = sheet.locator('[data-x2="bau"]'); const fig = sheet.locator('[data-x2="fig"]');
    await bt.nth(1).click();
    const shoe = () => fig.locator('path.x2-shoe.x2-near').evaluate((e) => { const b = e.getBBox(); return [b.x + b.width / 2, b.y + b.height / 2]; });
    await page.waitForTimeout(300); const a0 = await shoe(); await sheet.locator('[data-x2="scrub"]').fill('100'); await expect(x).toHaveAttribute('data-u', '1'); const a1 = await shoe();
    const ang = Math.atan2(a0[1] - a1[1], a1[0] - a0[0]) * 180 / Math.PI; expect(ang).toBeGreaterThan(40); expect(ang).toBeLessThan(50);
    const ph = sheet.locator('[data-x2="ph"]'); await expect(ph).toHaveCount(3); await ph.nth(1).click(); await expect(x).toHaveAttribute('data-u', '0.5');
    await expect(sheet.locator('[data-x2="v0"]')).toBeVisible();
    await sheet.locator('[data-x2="play"]').click(); await expect(sheet.locator('[data-x2="play"]')).toHaveText('Anhalten');
    const samples = await x.evaluate(async (el) => { const out = []; let prev = null; const t0 = performance.now();
      while (performance.now() - t0 < 7500) { await new Promise((r) => setTimeout(r, 60)); const u = +el.getAttribute('data-u'), n = el.querySelector('[data-x2="phn"]').textContent;
        if (prev !== null && u > prev + 0.004 && u < 0.99) out.push(['up', n]); if (prev !== null && u < prev - 0.004 && u > 0.01) out.push(['down', n]); prev = u; } return out; });
    const up = samples.filter((q) => q[0] === 'up'), down = samples.filter((q) => q[0] === 'down');
    expect(up.length).toBeGreaterThan(5); expect(down.length).toBeGreaterThan(5); for (const q of up) expect(q[1]).toBe(PHASE[0]); for (const q of down) expect(q[1]).toBe(PHASE[1]);
    await expect(x).toHaveAttribute('data-bau', 'schraeg');
    /* Umschalten beim Abspielen: hält an, u bleibt */
    await expect(sheet.locator('[data-x2="play"]')).toHaveText('Anhalten');
    await bt.nth(0).click(); await expect(sheet.locator('[data-x2="play"]')).toHaveText('Abspielen'); await expect(x).toHaveAttribute('data-bau', 'sitz');
    const u1 = await x.getAttribute('data-u'); await page.waitForTimeout(400); expect(await x.getAttribute('data-u')).toBe(u1);
    /* Sitz: dieselben Knöpfe arbeiten */
    await ph.nth(2).click(); await expect(x).toHaveAttribute('data-u', '1');
    await bt.nth(1).click(); await expect(x).toHaveAttribute('data-u', '1');   /* u bleibt */
    await sheet.locator('[data-close]').last().click(); await expect(page.locator('#sheet .sheet')).toHaveCount(0);
    sheet = await openSheet(page); await expect(sheet.locator('.xv2')).toHaveAttribute('data-bau', 'sitz'); await expect(sheet.locator('[data-x2="bau"]').nth(0)).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });
  test('Englisch: Umschalter und Namen', async ({ page }) => {
    const errors = await prepare(page, name, { lang: 'en', preview: !FREI2 });
    const sheet = await openSheet(page); const bt = sheet.locator('[data-x2="bau"]');
    await expect(sheet.locator('.xv2-stage [role="group"]').first()).toHaveAttribute('aria-label', 'Machine type');
    await expect(bt.nth(0)).toHaveText('Seated'); await expect(bt.nth(1)).toHaveText('Inclined 45 degrees');
    await bt.nth(1).click(); await expect(sheet.locator('[data-x2="fig"]')).toHaveAttribute('aria-label', /^Side view of an inclined 45-degree leg press/);
    await expect(sheet.locator('[data-x2="cap"]')).toContainText('The picture shows you and the inclined 45-degree leg press from the side');
    await expect(sheet.locator('.xv2-small')).toContainText('No source says how to lock the weight on this machine.');
    expect(errors).toEqual([]);
  });
  test('Ein anderes Blatt (Beinstrecker) hat keinen Umschalter', async ({ page }) => {
    const errors = await prepare(page, 'Beinstrecker'); const sheet = await openSheet(page);
    await expect(sheet.locator('.xv2')).toHaveCount(1); await expect(sheet.locator('[data-x2="bau"]')).toHaveCount(0); await expect(sheet.locator('.xv2')).not.toHaveAttribute('data-bau', /.*/);
    expect(errors).toEqual([]);
  });
  if (FREI2) test('Ohne Vorschau-Schalter: Umschalter sichtbar (zweite Bauart freigegeben), „Im Sitzen“ gedrückt', async ({ page }) => {
    const errors = await prepare(page, name, { preview: false }); const sheet = await openSheet(page);
    await expect(sheet.locator('[data-x2="bau"]')).toHaveCount(2); await expect(sheet.locator('[data-x2="bau"]').nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.locator('.xv2')).toContainText('Das zweite Bild zeigt die schräge 45-Grad-Beinpresse');
    expect(await page.evaluate((n) => BL.exvis2.data[n].bauarten[1].abgenommen, name)).toBe(true);
    expect(errors).toEqual([]);
  });
  if (!FREI2) test('Ohne Vorschau-Schalter: kein Umschalter, altes Blatt von X6c (zweite Bauart nicht freigegeben)', async ({ page }) => {
    const errors = await prepare(page, name, { preview: false }); const sheet = await openSheet(page);
    await expect(sheet.locator('.xv2')).toHaveCount(1); await expect(sheet.locator('[data-x2="bau"]')).toHaveCount(0);
    await expect(sheet.locator('.xv2')).toContainText('Diese Anleitung zeigt die Beinpresse im Sitzen');
    expect(errors).toEqual([]);
  });
  for (const theme of ['dark', 'light']) for (const lang of ['', 'en']) test(`${theme}${lang ? ', ' + lang : ''}, 360 px: kein Überlauf in beiden Bauarten`, async ({ page }) => {
    const errors = await prepare(page, name, { theme, width: 360, lang, preview: !FREI2 });
    const sheet = await openSheet(page); const bt = sheet.locator('[data-x2="bau"]');
    for (const i of [0, 1]) {
      await bt.nth(i).click(); await expect(bt.nth(i)).toHaveAttribute('aria-pressed', 'true');
      const ov = await sheet.evaluate((sh) => {
        const out = { sheet: sh.scrollWidth - sh.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [], err: [] };
        const r = sh.getBoundingClientRect();
        sh.querySelectorAll('.xv2 *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) out.wide.push(e.tagName + '.' + (e.getAttribute('class') || '')); });
        sh.querySelectorAll('.xv2-err').forEach((c) => { const cb = c.getBoundingClientRect(); c.querySelectorAll('svg *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && (b.right > cb.right + 1 || b.left < cb.left - 1)) out.err.push(e.tagName); }); });
        return out; });
      expect(ov.sheet).toBeLessThanOrEqual(0); expect(ov.doc).toBeLessThanOrEqual(0); expect(ov.wide).toEqual([]); expect(ov.err).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
  for (const theme of ['dark', 'light']) test(`${theme}, 390 px: Bilder für die Sichtprüfung (nur mit EXVIS2_SHOTS)`, async ({ page }) => {
    test.skip(!SHOTS, 'EXVIS2_SHOTS nicht gesetzt');
    const errors = await prepare(page, name, { theme, width: 390, preview: !FREI2 });
    const sheet = await openSheet(page); const fig = sheet.locator('[data-x2="fig"]'); const bt = sheet.locator('[data-x2="bau"]');
    await fig.scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-umschalter-sitz`);
    await bt.nth(1).click(); await fig.scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-${theme}-390-umschalter-schraeg`);
    await shot(page, `${slug(name)}-schraeg-${theme}-390-start`);
    await sheet.locator('[data-x2="ph"]').nth(1).click(); await fig.scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-schraeg-${theme}-390-mitte`);
    await sheet.locator('[data-x2="ph"]').nth(2).click(); await fig.scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-schraeg-${theme}-390-ende`);
    const errs = sheet.locator('.xv2-err'), n = await errs.count(); expect(n).toBe(4);
    for (let i = 0; i < n; i++) { await errs.nth(i).scrollIntoViewIfNeeded(); await shot(page, `${slug(name)}-schraeg-${theme}-390-fehler${i + 1}`); const sv = errs.nth(i).locator('svg').first(); await sv.screenshot({ path: path.join(SHOTS, `${slug(name)}-schraeg-${theme}-390-fehler${i + 1}-bild.png`) }); }
    expect(errors).toEqual([]);
  });
});
