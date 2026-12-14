/* Paket A, Teil A6 (docs/PLAN-2.0-PAKET-A.md, E18): Leiste „Diese Woche“ auf Heute unter „Als Nächstes“, nur mit Training und ohne Gesundheit, nur mit einem Plan mit festen Wochentagen.
   Der Plan kennt keine festen Wochentage, nur plan.meta.tage_pro_woche (Form des Plan-Assistenten, src/core/45-plangen.js).
   Feste Uhr Fr 2026-11-13 12:00 (Berlin). Einheiten: Mo 09.11. und Mi 11.11. abgeschlossen; Plan: 4 Tage pro Woche. Synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';

const NOW = '2026-11-13T12:00:00+01:00';
const NUR_TRAINING = { training: true, health: false, skin: false, coach: false };
const PLAN = { blocks: [], catalog: [], goal: 'kraft', homeInit: 2, meta: { generator: 'plangen', split: 'ul4', tage_pro_woche: 4 }, t: 1 };
const sess = (id, date, extra = {}) => ({ id, n: +id.slice(1), date, ex: [], finished: true, t: 1, ...extra });
const ov = (page) => page.locator('#host-ov');
const bar = (page) => ov(page).locator('#weekBox .hdw');

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  if (o.scheme) await page.emulateMedia({ colorScheme: o.scheme });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.bereiche && BL.ui && BL.i18n && BL.i18n.isReady());
  await page.evaluate(async ([plan, sessions, theme]) => {
    await BL.storeAdmin.clearAll();
    const s = await BL.store('');
    if (plan) await s.doc('config/plan').set(plan);
    for (const x of sessions) await s.doc('sessions/' + x.id).set(x);
    await BL.backup.markStarted();
    try { if (theme) localStorage.setItem('bl.theme', theme); } catch (e) { /* egal */ }
  }, [o.plan === undefined ? PLAN : o.plan, o.sessions || [sess('s1', '2026-11-09'), sess('s2', '2026-11-11')], o.scheme || null]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.config && BL.bereiche && BL.i18n && BL.i18n.isReady());
  await page.evaluate(async (b) => { try { await BL.config.load(); } catch (e) { /* egal */ } await BL.bereiche.setzeAlle(b); BL.nav.go('uebersicht'); }, o.b || NUR_TRAINING);
  await expect(ov(page).locator('#dialBox .h3-sum')).toBeVisible({ timeout: 15000 });
  return errors;
}

test('nur Training mit Plan: sieben Tage mit den richtigen Zuständen, Summe, Namen für Screenreader', async ({ page }) => {
  const errors = await start(page);
  await expect(bar(page)).toBeVisible({ timeout: 10000 });
  await expect(bar(page).locator('.hdw-h span').first()).toHaveText('Diese Woche');
  await expect(bar(page).locator('.hdw-h span').last()).toHaveText('2 von 4 Einheiten');
  const days = bar(page).locator('li.hdw-t');
  await expect(days).toHaveCount(7);
  await expect(days).toHaveClass([/is-erledigt/, /is-frei/, /is-erledigt/, /is-frei/, /is-heute/, /is-frei/, /is-frei/]);
  await expect(days.locator('.sr-only')).toHaveText(['Montag, erledigt', 'Dienstag, frei', 'Mittwoch, erledigt', 'Donnerstag, frei', 'Freitag, heute', 'Samstag, frei', 'Sonntag, frei']);
  await expect(days.locator('> span:not(.hdw-p):not(.sr-only)')).toHaveText(['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']);
  await expect(bar(page)).toHaveAttribute('aria-label', 'Diese Woche: 2 von 4 Einheiten');
  expect(errors).toEqual([]);
});

test('Zustände unterscheiden sich in der Form, nicht nur in der Farbe; keine Aktion in der Leiste', async ({ page }) => {
  const errors = await start(page);
  await expect(bar(page)).toBeVisible({ timeout: 10000 });
  const f = await bar(page).locator('li.hdw-t').evaluateAll((els) => els.map((li) => {
    const d = li.querySelector('.hdw-p'), cs = getComputedStyle(d), af = getComputedStyle(d, '::after');
    return { z: li.className.replace('hdw-t is-', ''), haken: !!d.querySelector('svg'), rand: cs.borderTopStyle, breite: cs.width, innen: af.content !== 'none' && af.content !== 'normal' };
  }));
  const by = Object.fromEntries(f.map((x) => [x.z, x]));
  expect(by.erledigt).toMatchObject({ haken: true, rand: 'none' });
  expect(by.heute).toMatchObject({ haken: false, rand: 'solid', innen: true });
  expect(by.geplant).toBeUndefined();   /* „geplant“ gibt es nicht mehr */
  expect(by.frei).toMatchObject({ haken: false, rand: 'none', innen: false });
  expect(parseFloat(by.frei.breite)).toBeLessThanOrEqual(10);   /* kleiner Punkt */
  await expect(bar(page).locator('button, a, input, [tabindex], [role="button"]')).toHaveCount(0);
  /* steht unter „Als Nächstes“ und über der Zeitliste */
  const y = async (sel) => (await ov(page).locator(sel).first().boundingBox()).y;
  expect(await y('#nextSec')).toBeLessThan(await y('#weekBox .hdw'));
  expect(await y('#weekBox .hdw')).toBeLessThan(await y('#timeSec'));
  expect(errors).toEqual([]);
});

test('schreibt nichts: Einheiten und Plan bleiben unverändert', async ({ page }) => {
  const errors = await start(page);
  await expect(bar(page)).toBeVisible({ timeout: 10000 });
  const vor = await page.evaluate(async () => JSON.stringify([await BL.storeAdmin.dump('sessions'), await BL.storeAdmin.dump('config')]));
  await bar(page).locator('li').nth(4).click({ force: true });
  await page.waitForTimeout(800);
  expect(await page.evaluate(async () => JSON.stringify([await BL.storeAdmin.dump('sessions'), await BL.storeAdmin.dump('config')]))).toBe(vor);
  expect(errors).toEqual([]);
});

test('heute abgeschlossene Einheit: der Tag steht auf „erledigt“, die Summe zählt mit; Schnelleinheiten und unfertige zählen nicht', async ({ page }) => {
  const errors = await start(page, { sessions: [sess('s1', '2026-11-09'), sess('s2', '2026-11-13'), sess('s3', '2026-11-10', { quick: true }), sess('s4', '2026-11-12', { finished: false }), sess('s5', '2026-11-06')] });
  await expect(bar(page)).toBeVisible({ timeout: 10000 });
  await expect(bar(page).locator('li.hdw-t')).toHaveClass([/is-erledigt/, /is-frei/, /is-frei/, /is-frei/, /is-erledigt/, /is-frei/, /is-frei/]);   /* 06.11. liegt in der Vorwoche */
  await expect(bar(page).locator('.hdw-h span').last()).toHaveText('2 von 4 Einheiten');
  expect(errors).toEqual([]);
});

test('Training und Gesundheit an: keine Leiste', async ({ page }) => {
  const errors = await start(page, { b: { training: true, health: true, skin: false, coach: false } });
  await page.waitForTimeout(2000);
  await expect(ov(page).locator('#weekSec')).toBeHidden();
  await expect(bar(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Training aus (nur Haut): keine Leiste', async ({ page }) => {
  const errors = await start(page, { b: { training: false, health: false, skin: true, coach: false } });
  await page.waitForTimeout(2000);
  await expect(bar(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('ohne Plan keine Leiste; Plan ohne tage_pro_woche keine Leiste', async ({ page }) => {
  let errors = await start(page, { plan: null });
  await page.waitForTimeout(2000);
  await expect(ov(page).locator('#weekSec')).toBeHidden();
  await expect(bar(page)).toHaveCount(0);
  expect(errors).toEqual([]);
  await page.evaluate(async () => { const s = await BL.store(''); await s.doc('config/plan').set({ blocks: [], catalog: [], goal: 'kraft', homeInit: 2, meta: { generator: 'plangen' }, t: 2 }); BL.nav.go('profil'); });
  await page.waitForTimeout(400);
  await page.evaluate(() => BL.nav.go('uebersicht'));
  await page.waitForTimeout(1500);
  await expect(bar(page)).toHaveCount(0);
});

test('Plan mit anderer Zahl: die Summe folgt tage_pro_woche, die Tage bleiben erledigt, heute oder frei', async ({ page }) => {
  const errors = await start(page, { plan: { ...PLAN, meta: { generator: 'plangen', tage_pro_woche: 3 } } });
  await expect(bar(page)).toBeVisible({ timeout: 10000 });
  await expect(bar(page).locator('.hdw-h span').last()).toHaveText('2 von 3 Einheiten');
  await expect(bar(page).locator('li.hdw-t.is-geplant')).toHaveCount(0);
  await expect(bar(page).locator('li.hdw-t.is-frei')).toHaveCount(4);
  expect(errors).toEqual([]);
});

test('Plan kommt später dazu: die Leiste erscheint beim nächsten Zeichnen', async ({ page }) => {
  const errors = await start(page, { plan: null });
  await page.waitForTimeout(1500);
  await expect(bar(page)).toHaveCount(0);
  await page.evaluate(async (p) => { const s = await BL.store(''); await s.doc('config/plan').set(p); BL.nav.go('profil'); }, PLAN);
  await page.waitForTimeout(400);
  await page.evaluate(() => BL.nav.go('uebersicht'));
  await expect(bar(page)).toBeVisible({ timeout: 10000 });
  expect(errors).toEqual([]);
});

test('Englisch: Titel, Summe und Namen übersetzt', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('bl.lang', 'en'); } catch (e) { /* egal */ } });
  await start(page);
  await expect(bar(page)).toBeVisible({ timeout: 10000 });
  await expect(bar(page).locator('.hdw-h span').first()).toHaveText('This week');
  await expect(bar(page).locator('.hdw-h span').last()).toHaveText('2 of 4 sessions');
  await expect(bar(page).locator('li.hdw-t .sr-only').first()).toHaveText('Monday, done');
  expect(errors).toEqual([]);
});

for (const w of [375, 320]) {
  for (const scheme of ['light', 'dark']) {
    test(`${w} px, ${scheme}: kein Querscroll, Tage mindestens 44 px hoch, Text ≥ 4,5:1, alle sieben im Bild`, async ({ page }) => {
      const errors = await start(page, { size: w, scheme });
      await expect(bar(page)).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
      expect(m.sw).toBeLessThanOrEqual(m.iw);
      const days = bar(page).locator('li.hdw-t');
      for (let i = 0; i < 7; i++) {
        const b = await days.nth(i).boundingBox();
        expect(b.height).toBeGreaterThanOrEqual(43.5);
        expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(w + 0.5);
      }
      const c = await bar(page).evaluate((el) => {
        const lum = (s) => { const m = s.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
        const bgOf = (e) => { for (let n = e; n; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) { const b = getComputedStyle(n).backgroundColor; if (b && !/, 0\)$/.test(b) && b !== 'transparent') return b; } return 'rgb(255,255,255)'; };
        return [...el.querySelectorAll('.hdw-h span, .hdw-t > span:not(.hdw-p):not(.sr-only)')].filter((e) => e.textContent.trim()).map((e) => { const a = lum(getComputedStyle(e).color), b = lum(bgOf(e)); const [h, l] = a > b ? [a, b] : [b, a]; return (h + 0.05) / (l + 0.05); });
      });
      expect(c.length).toBeGreaterThanOrEqual(9);
      for (const r of c) expect(r).toBeGreaterThanOrEqual(4.5);
      expect(await bar(page).locator('.hdw-h').evaluate((e) => [e.scrollWidth, e.clientWidth])).toEqual(expect.arrayContaining([expect.any(Number)]));
      const hw = await bar(page).locator('.hdw-h').evaluate((e) => [e.scrollWidth, e.clientWidth]);
      expect(hw[0], 'Kopf der Leiste ohne Überlauf ' + hw).toBeLessThanOrEqual(hw[1] + 1);
      expect(errors).toEqual([]);
    });
  }
}
