/* Plan 1.8, P3: Pflege auf Heute (src/core/83-care-ext.js) und Zeile in Mehr. Ab Paket A, Teil A5 (E17): keine Karte mehr; die fälligen Routinen sind Punkte der Tagesuhr (Zeitliste, Marke, Als Nächstes).
   Jede Aussage der früheren Karten-Tests gilt jetzt für die Zeile (data-pk) des Punkts.
   Feste Uhr Mi 2026-11-04 12:00, synthetische Daten, kein Netzwerk. Bilder: docs/integration-1.8/img/ (nur mit BL_SHOTS=1). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const IMG = path.join(ROOT, 'docs/integration-1.8/img');
/* Heute mit Beispieldaten (ohne die bedingte Sammelkarte erchk) und zwei Routinen mit drei Chips: Baseline 2.032 px (redesign.spec 4) + Karte; Messwerte im Bericht docs/INTEGRATION.md (Haut & Pflege 1.8) */
const HEUTE_MAX = 2300;
const NOW = '2026-11-04T12:00:00+01:00';
const step = (id, text, hinweis = '') => ({ id, produkt: null, text, produkt_name: '', hinweis });
const R = (id, name, schritte, rhythmus, reihenfolge = 1, extra = {}) => ({ name, stellen: [], schritte, rhythmus, seit: '2026-10-20', aktiv: true, reihenfolge, erinnerung: null, erstellt: '2026-10-20T08:00:00.000Z', t: 1, ...extra });
const GESICHT = R('gesicht', 'Gesicht', [step('a1', 'Reiniger'), step('a2', 'Creme', 'dünn'), step('a3', 'Sonnenschutz')], { art: 'taeglich', slots: ['morgens', 'abends'] }, 1);
const ZAEHNE = R('zaehne', 'Zähne', [step('z1', 'Zahnpasta'), step('z2', 'Zahnseide')], { art: 'taeglich', slots: ['abends'] }, 2);
const TRAINING = R('nachtraining', 'Nach dem Training', [step('t1', 'Duschgel'), step('t2', 'Lotion')], { art: 'ereignis', ereignis: 'training', slots: [] }, 3);
const BEDARF = R('sauna', 'Sauna', [step('b1', 'Eincremen')], { art: 'ereignis', ereignis: 'bedarf', slots: [] }, 4);
const DONNERSTAG = R('do', 'Donnerstagsmaske', [step('d1', 'Maske')], { art: 'wochentage', tage: [4], slots: [] }, 5);

const ov = (page) => page.locator('#host-ov');
const card = (page) => ov(page).locator('[data-ext="pflege"]');   /* A5: die Karte entfällt; der Zähler prüft das */
const rows = (page) => ov(page).locator('#timeList .bl2-li[data-art="pflege"]');
const chip = (page, key) => ov(page).locator('#timeList .bl2-li[data-pk="' + key + '"]');   /* früher: Chip der Karte; jetzt die Zeile des Tagespunkts */
const sheet = (page) => ov(page).locator('.sheet[role="dialog"]');
const getDoc = (page, p) => page.evaluate(async (p) => { const s = await BL.store(''); const d = await s.doc(p).get(); return d.exists ? JSON.parse(JSON.stringify(d.data())) : null; }, p);

async function start(page, routines = [], o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.clock) await page.clock.install({ time: new Date(o.clock) }); else await page.clock.setFixedTime(new Date(NOW));
  if (o.size) await page.setViewportSize({ width: o.size, height: 800 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.care && BL.i18n && BL.i18n.isReady());
  if (o.fixture) await loadFixture(page, { reload: false }); else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async (rs) => {
    const s = await BL.store('');
    for (const [id, r] of rs) await s.doc('pf_routinen/' + id).set(r);
    await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ }
  }, routines.map((r) => [r.__id || ({ [GESICHT.name]: 'gesicht', [ZAEHNE.name]: 'zaehne', [TRAINING.name]: 'nachtraining', [BEDARF.name]: 'sauna', [DONNERSTAG.name]: 'do' })[r.name], r]));
  await page.evaluate(() => BL.nav.go('uebersicht'));
  /* D2: die Zusatzkarten liegen im Abschnitt „Werte“ (zugeklappt); die Tests öffnen die Abschnitte */
  await page.evaluate(() => { const r = BL.nav.root('ov'); const d = r && r.getElementById('fold-vals'); if (d) d.open = true; });
  return errors;
}

test.describe('Heute: Pflege als Tagespunkte (P3, A5)', () => {
  test('ohne Routinen kein Punkt und keine Karte', async ({ page }) => {
    const errors = await start(page, []);
    await page.waitForTimeout(1500);
    await expect(ov(page).locator('[data-ext="einnahme"], [data-ext="checkin"]').first()).toBeAttached();
    await expect(rows(page)).toHaveCount(0);
    await expect(card(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('zwei fällige Routinen: Zeilen mit Name, Wert und aria-label, Blatt mit der Kombination zuerst, Abhaken aktualisiert die Zeile, Fokus kehrt zurück', async ({ page }) => {
    const errors = await start(page, [GESICHT, ZAEHNE]);
    await expect(rows(page)).toHaveCount(3, { timeout: 10000 });
    await expect(card(page)).toHaveCount(0);
    await expect(rows(page).locator('b')).toHaveText(['Gesicht morgens', 'Gesicht abends', 'Zähne abends']);
    await expect(rows(page).locator('> span')).toHaveText(['0/3', '0/3', '0/2']);
    await expect(chip(page, 'gesicht:abends')).toHaveAttribute('aria-label', '19:30, Gesicht abends, 0 von 3 Schritten erledigt');
    await chip(page, 'zaehne:abends').click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('.cr-c').first()).toHaveAttribute('data-key', 'zaehne:abends');
    await expect(sheet(page).locator('details.pk-fold')).toContainText('Weitere Routinen');
    await sheet(page).locator('.cr-cb[data-key="zaehne:abends"][data-st="z1"]').check();
    await expect(sheet(page).locator('.cr-c[data-key="zaehne:abends"] .pill')).toHaveText('1/2');
    expect(await getDoc(page, '2026-11-04_zaehne_abends'.replace(/^/, 'pf_log/'))).toMatchObject({ schritte: { z1: true } });
    await sheet(page).locator('[data-sheet-close]').first().click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(chip(page, 'zaehne:abends').locator('> span')).toHaveText('1/2');
    await expect(chip(page, 'zaehne:abends')).not.toHaveClass(/is-done/);   /* teilweise: offen (früher Chip „teil“) */
    await expect(chip(page, 'zaehne:abends')).toHaveAttribute('aria-label', /1 von 2 Schritten erledigt/);
    /* Fokus kehrt zur (neu gezeichneten) Zeile zurück */
    await expect.poll(() => page.evaluate(() => { const a = BL.nav.root('ov').activeElement; return a ? a.getAttribute('data-pk') : null; })).toBe('zaehne:abends');
    expect(errors).toEqual([]);
  });

  test('Tastatur: Enter öffnet das Blatt, Escape schließt, Fokus an der Zeile', async ({ page }) => {
    const errors = await start(page, [GESICHT]);
    await expect(chip(page, 'gesicht:morgens')).toBeVisible({ timeout: 10000 });
    await expect(async () => {
      await chip(page, 'gesicht:morgens').press('Enter');
      await expect(sheet(page)).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10000 });
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => { const a = BL.nav.root('ov').activeElement; return a ? a.getAttribute('data-pk') : null; })).toBe('gesicht:morgens');
    expect(errors).toEqual([]);
  });

  test('„Heute auslassen“ zeigt die Zeile als „ausgelassen“ und zählt nicht als offen', async ({ page }) => {
    const errors = await start(page, [GESICHT, ZAEHNE]);
    await expect(chip(page, 'zaehne:abends')).toBeVisible({ timeout: 10000 });
    await chip(page, 'zaehne:abends').click();
    await sheet(page).locator('.cr-c[data-key="zaehne:abends"] [data-act="skip"]').click();
    await sheet(page).locator('[data-sheet-close]').first().click();
    await expect(chip(page, 'zaehne:abends').locator('> span')).toHaveText('ausgelassen');
    await expect(chip(page, 'zaehne:abends')).toHaveAttribute('aria-label', /Zähne abends, heute ausgelassen/);
    await expect(chip(page, 'zaehne:abends')).toHaveClass(/is-done/);
    await expect(rows(page).filter({ hasNot: page.locator('> span', { hasText: 'ausgelassen' }) })).toHaveCount(2);   /* die anderen beiden bleiben offen */
    expect(errors).toEqual([]);
  });

  test('Training: kein Punkt ohne Einheit, offene Einheit mit Hinweis, Punkt nach beendeter Einheit ohne Hinweis', async ({ page }) => {
    const errors = await start(page, [GESICHT, TRAINING]);
    await expect(chip(page, 'gesicht:morgens')).toBeVisible({ timeout: 10000 });
    await expect(chip(page, 'nachtraining')).toHaveCount(0);
    await expect(rows(page).locator('.bl2-li-sub')).toHaveCount(0);
    await page.evaluate(() => BL.emit('tl:session', { open: true }));
    await expect(chip(page, 'nachtraining').locator('b')).toContainText('Nach dem Training');
    await expect(chip(page, 'nachtraining').locator('> span')).toHaveText('0/2');
    await expect(chip(page, 'nachtraining').locator('.bl2-li-sub')).toHaveText('Fällig nach dem Training.');
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('sessions/s1').set({ date: '2026-11-04', finished: true, quick: false }); BL.emit('tl:session', { open: false }); });
    await expect(chip(page, 'nachtraining')).toBeVisible();
    await expect(rows(page).locator('.bl2-li-sub')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Bei Bedarf: ohne Log kein Punkt, mit Log ein Punkt', async ({ page }) => {
    const errors = await start(page, [GESICHT, BEDARF]);
    await expect(chip(page, 'gesicht:morgens')).toBeVisible({ timeout: 10000 });
    await expect(chip(page, 'sauna')).toHaveCount(0);
    await page.evaluate(() => BL.care.log({ routine: 'sauna' }));
    await expect(chip(page, 'sauna').locator('b')).toHaveText('Sauna');
    await expect(chip(page, 'sauna')).toHaveClass(/is-done/);
    expect(errors).toEqual([]);
  });

  test('nur Bedarf ohne Log: gar kein Punkt', async ({ page }) => {
    const errors = await start(page, [BEDARF]);
    await page.waitForTimeout(2500);
    await expect(rows(page)).toHaveCount(0);
    await expect(card(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Mitternacht: Uhr 23:59:50, 20 s vor: Punkte des neuen Tages', async ({ page }) => {
    const errors = await start(page, [GESICHT, DONNERSTAG], { clock: '2026-11-04T23:59:50+01:00' });
    await expect(chip(page, 'gesicht:morgens')).toBeVisible({ timeout: 10000 });
    await expect(chip(page, 'do')).toHaveCount(0);
    await page.clock.fastForward(20000);
    await expect(chip(page, 'do').locator('b')).toHaveText('Donnerstagsmaske', { timeout: 10000 });
    await expect(chip(page, 'do').locator('> span')).toHaveText('0/1');
    await expect(chip(page, 'gesicht:morgens').locator('> span')).toHaveText('0/3');
    expect(errors).toEqual([]);
  });

  test('Mehr: Zeile „Haut & Pflege“ mit Untertitel; weg, wenn das Modul im Dock steht', async ({ page }) => {
    const errors = await start(page, [GESICHT, ZAEHNE, BEDARF]);
    await expect(chip(page, 'gesicht:morgens')).toBeVisible({ timeout: 10000 });
    await page.evaluate(() => BL.nav.go('profil'));
    const row = page.locator('#host-pr [data-ext="pflege"]');
    await expect(row).toBeVisible();
    await expect(row.locator('b')).toHaveText('Haut & Pflege');
    await expect(row.locator('small')).toHaveText('3 Routinen · heute 2 fällig');
    await page.evaluate(() => BL.config.save({ dock: ['pflege', 'training', 'koerper'] }));
    await expect(row).toHaveCount(0);
    await expect(page.locator('#dock')).toContainText('Pflege');
    expect(errors).toEqual([]);
  });

  for (const w of [375, 320]) {
    test('Mehr, ' + w + ' px: Zeile „Haut & Pflege“ ungekürzt, Tippfläche ≥ 44 px, kein Querscroll', async ({ page }) => {
      const errors = await start(page, [GESICHT, ZAEHNE], { size: w });
      await page.evaluate(() => BL.nav.go('profil'));
      const row = page.locator('#host-pr [data-ext="pflege"] .row');
      await expect(row).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(800);
      const m = await row.evaluate((el) => {
        const b = el.getBoundingClientRect(), t = el.querySelector('b'), sm = el.querySelector('small');
        return { h: b.height, r: b.right, tw: t.scrollWidth <= t.clientWidth + 1, sw: sm.scrollWidth <= sm.clientWidth + 1, th: t.getBoundingClientRect().height, text: t.textContent + '|' + sm.textContent, iw: innerWidth, sc: document.documentElement.scrollWidth };
      });
      expect(m.h).toBeGreaterThanOrEqual(43.5); expect(m.r).toBeLessThanOrEqual(m.iw + 0.5); expect(m.sc).toBeLessThanOrEqual(m.iw);
      expect(m.tw && m.sw, 'Text nicht abgeschnitten').toBe(true);
      expect(m.text).toBe('Haut & Pflege|2 Routinen · heute 2 fällig');
      if (process.env.BL_SHOTS) { fs.mkdirSync(IMG, { recursive: true }); await row.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(IMG, `p3-mehr-${w}.png`), fullPage: true }); }
      expect(errors).toEqual([]);
    });
  }

  for (const w of [375, 320]) {
    test('Höhe, ' + w + ' px: Beispieldaten + 2 Routinen, Zeilen ≥ 44 px, kein Querscroll, Kontrast ≥ 4,5:1', async ({ page }) => {
      test.setTimeout(90000);
      const errors = await start(page, [GESICHT, ZAEHNE], { fixture: true, size: w });
      await expect(rows(page)).toHaveCount(3, { timeout: 15000 });
      await page.waitForTimeout(1500);
      await page.evaluate(async () => { await BL.care.log({ routine: 'zaehne', slot: 'abends', schritte: ['z1'] }); await BL.care.skip({ routine: 'gesicht', slot: 'abends' }); });
      await expect(chip(page, 'gesicht:abends')).toHaveClass(/is-done/);
      await page.waitForTimeout(800);
      const chips = rows(page);
      for (let i = 0; i < await chips.count(); i++) {
        const b = await chips.nth(i).boundingBox();
        expect(b.height).toBeGreaterThanOrEqual(43.5);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(w + 0.5);
        expect(await chips.nth(i).evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);   /* Text ungekürzt */
      }
      /* wie redesign.spec 4: die bedingte Sammelkarte „Tage prüfen“ (erchk) bleibt außen vor */
      await page.evaluate(() => { const st = document.createElement('style'); st.textContent = '.erchk{display:none!important}'; BL.nav.root('ov').appendChild(st); });
      await page.waitForTimeout(200);
      const hOhne = await page.evaluate(() => { const st = document.createElement('style'); st.id = 'ohne'; st.textContent = '.bl2-li[data-art="pflege"]{display:none!important}'; BL.nav.root('ov').appendChild(st); const h = document.documentElement.scrollHeight; st.remove(); return h; });
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, h: document.documentElement.scrollHeight }));
      test.info().annotations.push({ type: 'Höhe Heute ohne Karte ' + w, description: String(hOhne) });
      expect(m.sw).toBeLessThanOrEqual(m.iw);
      test.info().annotations.push({ type: 'Höhe Heute ' + w, description: String(m.h) });
      if (w === 375) expect(m.h, 'Heute-Höhe').toBeLessThanOrEqual(HEUTE_MAX);   /* bei 320 px nur gemessen: die Seite ist dort schon ohne Karte länger */
      expect(m.h - hOhne, 'Höhe der drei Zeilen').toBeLessThanOrEqual(260);
      const c = await ov(page).locator('#timeList').evaluate((el) => {
        const lum = (s) => { const m = s.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
        const bgOf = (e) => { for (let n = e; n; n = n.parentElement) { const b = getComputedStyle(n).backgroundColor; if (b && !/rgba?\(0, 0, 0, 0\)/.test(b) && !/, 0\)$/.test(b)) return b; } return 'rgb(26,34,45)'; };
        return [...el.querySelectorAll('.bl2-li[data-art="pflege"], .bl2-li[data-art="pflege"] time, .bl2-li[data-art="pflege"] b, .bl2-li[data-art="pflege"] > span, .bl2-li-sub')].map((e) => { const a = lum(getComputedStyle(e).color), b = lum(bgOf(e)); const [h, l] = a > b ? [a, b] : [b, a]; return (h + 0.05) / (l + 0.05); });
      });
      for (const r of c) expect(r).toBeGreaterThanOrEqual(4.5);
      if (process.env.BL_SHOTS) { fs.mkdirSync(IMG, { recursive: true }); await rows(page).first().scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(IMG, `p3-heute-${w}.png`) }); }
      expect(errors).toEqual([]);
    });
  }
});
