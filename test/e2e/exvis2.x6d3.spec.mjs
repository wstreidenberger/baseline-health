/* Übungsdarstellung 2, Paket X6d (Glute Kickback): Stichprobe im Blatt „Ablauf“ (mit Vorschau-Schalter; seit X6d-3 zeigt das Blatt dann den Umschalter und zwei Wurzeln, alle Locator greifen auf das sichtbare Blatt: .xv2:not([hidden]), GL-8). Bilder nur, wenn EXVIS2_SHOTS auf einen Ordner außerhalb des Repos zeigt. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const name = 'Glute Kickback';
const V = '.xv2:not([hidden])';
const PHASE = ['Nach hinten', 'Zurück'];   /* fest erwartet: Phasenname bei steigendem u und bei fallendem u (de) */
const FREI = true;                       /* freigeschaltet mit der Abnahme X6d-3 */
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
    await db.doc('sessions/x6d-offen').set({ id: 'x6d-offen', n: 99994, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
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


async function wahl(sheet, i) { await sheet.locator(V + ' [data-x2="blatt"]').nth(i).click(); }
const maschine = (sheet) => sheet.locator('.xv2[data-xv2="Glute Kickback|maschine"]'), kabel = (sheet) => sheet.locator('.xv2[data-xv2="Glute Kickback"]');

test.describe('X6d-3 Umschalter Kabelzug / Maschine', () => {
  test('Blatt öffnet mit „Kabelzug“ gedrückt; Klick auf „Maschine“ zeigt das andere Blatt, Fokus bleibt auf dem gedrückten Knopf; zurück stellt das Kabel-Blatt zeichengleich her', async ({ page }) => {
    const errors = await prepare(page, name);
    const sheet = await openSheet(page);
    const hull = sheet.locator('.xv2-bl'); await expect(hull).toHaveCount(1); await expect(hull).toHaveAttribute('data-blatt', 'kabel');
    await expect(sheet.locator('.xv2')).toHaveCount(2); await expect(sheet.locator(V)).toHaveCount(1);
    const seg = sheet.locator(V + ' .xv2-seg[role="group"][aria-label="Gerät"]'); await expect(seg).toHaveCount(1);
    const b = seg.locator('button'); await expect(b).toHaveCount(2); await expect(b.nth(0)).toHaveText('Kabelzug'); await expect(b.nth(1)).toHaveText('Maschine');
    await expect(b.nth(0)).toHaveAttribute('aria-pressed', 'true'); await expect(b.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet.locator(V + ' [data-x2="fig"]')).toHaveAttribute('aria-label', /Seitenansicht Glute Kickback am Kabelzug/);
    await expect(maschine(sheet)).toBeHidden(); await expect(maschine(sheet)).toHaveAttribute('hidden', '');
    expect(await maschine(sheet).evaluate((e) => e.getBoundingClientRect().height)).toBe(0);   /* hidden wirkt: keine sichtbare Höhe */
    await sheet.locator(V + ' [data-x2="scrub"]').fill('60'); await expect(sheet.locator(V)).toHaveAttribute('data-u', '0.6');
    const vorher = await kabel(sheet).evaluate((e) => e.outerHTML);
    await wahl(sheet, 1);
    await expect(hull).toHaveAttribute('data-blatt', 'maschine'); await expect(kabel(sheet)).toBeHidden(); await expect(maschine(sheet)).toBeVisible(); await expect(sheet.locator(V)).toHaveCount(1);
    const x = sheet.locator(V);
    await expect(sheet.locator(V + ' [data-x2="blatt"][aria-pressed="true"]')).toHaveText('Maschine'); await expect(sheet.locator(V + ' [data-x2="blatt"][aria-pressed="true"]')).toBeFocused();
    await expect(sheet.locator(V + ' [data-x2="fig"]')).toHaveAttribute('aria-label', /^Seitenansicht Glute Kickback an der Maschine/);
    await expect(x).toContainText('Diese Anleitung zeigt den Glute Kickback im Stehen an einer Maschine mit Fußplatte');
    for (const t of ['Oberkörper am Polster', 'Hände an den Griffen', 'Standbein leicht gebeugt', 'Fuß bleibt an der Platte', 'Hüfte und Knie strecken, langsam zurück', 'Bewegungsumfang', 'Einstellung', 'Oberkörper löst sich vom Polster', 'Fuß löst sich von der Platte', 'Der Oberkörper löst sich vom Polster, der Fuß verliert die Platte']) await expect(x).toContainText(t);
    await expect(x.locator('.xv2-pts li')).toHaveCount(5); await expect(x.locator('.xv2-steps li')).toHaveCount(4); await expect(x.locator('.xv2-err')).toHaveCount(2);
    await expect(x.locator('details.xv2-src a')).toHaveCount(3); await expect(x.locator('details.xv2-src a').first()).toHaveAttribute('href', 'https://csun.edu/src/accessibility/bgm');
    await expect(x.locator('[data-x2="v0"]')).toContainText('°');
    await wahl(sheet, 0);
    await expect(hull).toHaveAttribute('data-blatt', 'kabel'); await expect(maschine(sheet)).toBeHidden(); await expect(kabel(sheet)).toBeVisible(); await expect(sheet.locator(V + ' [data-x2="blatt"][aria-pressed="true"]')).toHaveText('Kabelzug');
    await expect(kabel(sheet)).toHaveAttribute('data-u', '0.6');   /* Stelle bleibt */
    expect(await kabel(sheet).evaluate((e) => e.outerHTML)).toBe(vorher.replace(/ hidden(?=[ >])/, '').replace(/data-u="[^"]*"/, 'data-u="0.6"'));
    expect(errors).toEqual([]);
  });
  test('Tastatur: per Tab zum Umschalter, Enter und Leertaste schalten; der gedrückte Knopf des neuen Blatts hat den Fokus', async ({ page }) => {
    const errors = await prepare(page, name);
    const sheet = await openSheet(page);
    const b1 = sheet.locator(V + ' [data-x2="blatt"]').nth(1);
    await sheet.locator(V + ' [data-x2="blatt"]').nth(0).focus(); await page.keyboard.press('Tab'); await expect(b1).toBeFocused();
    await page.keyboard.press('Enter'); await expect(sheet.locator('.xv2-bl')).toHaveAttribute('data-blatt', 'maschine');
    await expect(sheet.locator(V + ' [data-x2="blatt"][aria-pressed="true"]')).toBeFocused();
    await page.keyboard.press('Shift+Tab'); await expect(sheet.locator(V + ' [data-x2="blatt"]').nth(0)).toBeFocused();
    await page.keyboard.press('Space'); await expect(sheet.locator('.xv2-bl')).toHaveAttribute('data-blatt', 'kabel'); await expect(sheet.locator(V + ' [data-x2="blatt"][aria-pressed="true"]')).toHaveText('Kabelzug');
    expect(errors).toEqual([]);
  });
  test('Beide Blätter: Regler, Phasenknöpfe und Abspielen arbeiten (Phasenname „Nach hinten“ bei steigendem, „Zurück“ bei fallendem u); Umschalten während des Abspielens hält an; Knöpfe mindestens 44 px', async ({ page }) => {
    const errors = await prepare(page, name);
    const sheet = await openSheet(page);
    for (const i of [0, 1]) {
      if (i) await wahl(sheet, 1);
      const x = sheet.locator(V), fig = sheet.locator(V + ' [data-x2="fig"]'); await expect(x).toHaveAttribute('data-xv2', i ? 'Glute Kickback|maschine' : 'Glute Kickback');
      const before = await fig.innerHTML(); await sheet.locator(V + ' [data-x2="scrub"]').fill('100'); await expect(x).toHaveAttribute('data-u', '1'); expect(await fig.innerHTML()).not.toBe(before);
      const btns = sheet.locator(V + ' [data-x2="ph"]'); await expect(btns).toHaveCount(3); await btns.nth(1).click(); await expect(x).toHaveAttribute('data-u', '0.5');
      await btns.nth(0).click(); await expect(x).toHaveAttribute('data-u', '0');
      for (const sel of ['[data-x2="play"]', '[data-x2="scrub"]', '[data-x2="ph"]', '[data-x2="blatt"]']) for (const h of await sheet.locator(V + ' ' + sel).evaluateAll((a) => a.map((e) => e.getBoundingClientRect().height))) expect(h, sel).toBeGreaterThanOrEqual(44);
      const samples = await x.evaluate(async (el) => {
        el.querySelector('[data-x2="play"]').click(); const out = []; let prev = null; const t0 = performance.now();
        while (performance.now() - t0 < 8500) { await new Promise((r) => setTimeout(r, 60)); const u = +el.getAttribute('data-u'), n = el.querySelector('[data-x2="phn"]').textContent;
          if (prev !== null && u > prev + 0.004 && u < 0.99) out.push(['up', n]); if (prev !== null && u < prev - 0.004 && u > 0.01) out.push(['down', n]); prev = u; }
        return out;
      });
      const up = samples.filter((q) => q[0] === 'up'), down = samples.filter((q) => q[0] === 'down'); expect(up.length).toBeGreaterThan(5); expect(down.length).toBeGreaterThan(5);
      for (const q of up) expect(q[1]).toBe(PHASE[0]); for (const q of down) expect(q[1]).toBe(PHASE[1]);
      await expect(sheet.locator(V + ' [data-x2="play"]')).toHaveText('Anhalten');
      await wahl(sheet, i ? 0 : 1);   /* Umschalten während des Abspielens hält an */
      for (const b of [kabel(sheet), maschine(sheet)]) await expect(b.locator('[data-x2="play"]')).toHaveText('Abspielen');
      if (!i) await wahl(sheet, 0);
    }
    expect(errors).toEqual([]);
  });
  test('Erneutes Öffnen beginnt mit „Kabelzug“; vier Fehlbilder (zwei je Blatt) als Bild vorhanden; ohne Vorschau: altes Blatt ohne Umschalter', async ({ page }) => {
    const errors = await prepare(page, name);
    let sheet = await openSheet(page); await wahl(sheet, 1); await expect(sheet.locator('.xv2-bl')).toHaveAttribute('data-blatt', 'maschine');
    await sheet.locator('[data-close]').last().click(); await expect(page.locator('#sheet .sheet')).toHaveCount(0);
    sheet = await openSheet(page); await expect(sheet.locator('.xv2-bl')).toHaveAttribute('data-blatt', 'kabel'); await expect(sheet.locator(V + ' [data-x2="blatt"][aria-pressed="true"]')).toHaveText('Kabelzug');
    await expect(sheet.locator('.xv2-err svg[role="img"]')).toHaveCount(4);
    for (const b of [kabel(sheet), maschine(sheet)]) await expect(b.locator('.xv2-err')).toHaveCount(2);
    await expect(kabel(sheet)).toContainText('Oberkörper weit vorgebeugt'); await expect(maschine(sheet)).toContainText('Oberkörper löst sich vom Polster');
    expect(errors).toEqual([]);
  });
  test('Ohne Vorschau-Schalter (so ausgeliefert): beide Blätter freigegeben, Umschalter da, Kabelzug zuerst, keine alte Darstellung', async ({ page }) => {
    const errors = await prepare(page, name, { preview: false });
    const sheet = await openSheet(page);
    await expect(sheet.locator('.xv2')).toHaveCount(2); await expect(sheet.locator('.xv2-bl')).toHaveAttribute('data-blatt', 'kabel'); await expect(sheet.locator('.xv svg.xv-svg[data-tpl="kickback"]')).toHaveCount(0);
    await expect(sheet.locator(V + ' [data-x2="blatt"][aria-pressed="true"]')).toHaveText('Kabelzug'); await wahl(sheet, 1); await expect(sheet.locator(V)).toContainText('an einer Maschine mit Fußplatte');
    expect(errors).toEqual([]);
  });
  test('Englisch: „Cable“ und „Machine“, Name der Gruppe, Fehlbilder beider Blätter', async ({ page }) => {
    const errors = await prepare(page, name, { lang: 'en' });
    const sheet = await openSheet(page);
    await expect(sheet.locator(V + ' .xv2-seg[aria-label="Equipment"]')).toHaveCount(1); await expect(sheet.locator(V + ' [data-x2="blatt"]').nth(0)).toHaveText('Cable'); await expect(sheet.locator(V + ' [data-x2="blatt"]').nth(1)).toHaveText('Machine');
    await expect(sheet.locator(V)).toContainText('Torso bent far forward');
    await wahl(sheet, 1); await expect(sheet.locator(V)).toContainText('This guide shows the standing glute kickback on a machine with a foot plate');
    for (const t of ['Torso comes off the pad', 'Foot comes off the plate']) await expect(sheet.locator(V)).toContainText(t);
    await expect(sheet.locator(V + ' [data-x2="fig"]')).toHaveAttribute('aria-label', /^Side view of a glute kickback on the machine/);
    expect(errors).toEqual([]);
  });
  for (const lang of ['', 'en']) for (const theme of ['dark', 'light']) test(`${theme} ${lang || 'de'}, 360 px: kein Überlauf in beiden Blättern`, async ({ page }) => {
    const errors = await prepare(page, name, { theme, width: 360, lang });
    const sheet = await openSheet(page);
    for (const i of [0, 1]) {
      if (i) await wahl(sheet, 1);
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
  test('Die Beinpresse schaltet weiter mit ihrem eigenen Umschalter, das Beinstrecker-Blatt hat keinen Umschalter, keines trägt den Umschalter der Blätter', async ({ page }) => {
    const errors = await prepare(page, 'Beinpresse');
    let sheet = await openSheet(page);
    await expect(sheet.locator('.xv2-bl')).toHaveCount(0); await expect(sheet.locator('[data-x2="blatt"]')).toHaveCount(0); await expect(sheet.locator('.xv2')).toHaveCount(1);
    const bau = sheet.locator('.xv2 [data-x2="bau"]'); const n = await bau.count(); expect(n).toBeGreaterThanOrEqual(2);
    await bau.nth(1).click(); await expect(sheet.locator('.xv2')).toHaveAttribute('data-bau', /schraeg/); await expect(bau.nth(1)).toHaveAttribute('aria-pressed', 'true');
    expect(errors).toEqual([]);
  });
  test('Beinstrecker: kein Umschalter', async ({ page }) => {
    const errors = await prepare(page, 'Beinstrecker');
    const sheet = await openSheet(page);
    await expect(sheet.locator('.xv2-bl')).toHaveCount(0); await expect(sheet.locator('.xv2-seg [data-x2="blatt"], .xv2-seg [data-x2="bau"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  for (const theme of ['dark', 'light']) test(`${theme}, 390 px: Bilder beider Blätter für die Sichtprüfung (nur mit EXVIS2_SHOTS)`, async ({ page }) => {
    test.skip(!SHOTS, 'EXVIS2_SHOTS nicht gesetzt');
    const errors = await prepare(page, name, { theme, width: 390 });
    const sheet = await openSheet(page);
    for (const [i, bl] of [[0, 'kabel'], [1, 'maschine']]) {
      if (i) await wahl(sheet, 1);
      const fig = sheet.locator(V + ' [data-x2="fig"]');
      for (const [k, ph] of [[0, 'start'], [1, 'mitte'], [2, 'ende']]) { await sheet.locator(V + ' [data-x2="ph"]').nth(k).click(); await fig.scrollIntoViewIfNeeded(); await shot(page, `${bl}-${theme}-390-${ph}`); }
      const errs = sheet.locator(V + ' .xv2-err'), n = await errs.count(); expect(n).toBe(2);
      for (let j = 0; j < n; j++) { await errs.nth(j).scrollIntoViewIfNeeded(); await shot(page, `${bl}-${theme}-390-fehler${j + 1}`); }
    }
    expect(errors).toEqual([]);
  });
});
