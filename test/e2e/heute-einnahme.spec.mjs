/* A5 (PLAN-1.7 Abschnitt 8): Karte „Supps & Meds heute“ auf Heute mit Chips je Paket.
   Szenarien: manuell, Auto-Füllen, Trainingspaket, alles genommen; Blatt mit {zeit}; Tastatur, 44 px, 320 px.
   Feste Uhr 2026-11-04 12:00, synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';

const NOW = '2026-11-04T12:00:00+01:00';
const ITEMS = [
  { id: 'mag', name: 'Magnesium-Kombi', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'], dosierung: '2 Kapseln' },
  { id: 'd3', name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Tropfen' },
  { id: 'rx', name: 'Testmittel', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Sleep'] }
];
const PRE = { id: 'pre', name: 'Booster', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Pre-Workout'] };

const ov = (page) => page.locator('#host-ov');
const card = (page) => ov(page).locator('[data-ext="einnahme"]');
const chip = (page, z) => card(page).locator('.pk-chip[data-zeit="' + z + '"]');
const sheet = (page) => ov(page).locator('.sheet[role="dialog"]');
const go = (page, tok) => page.evaluate((t) => BL.nav.go(t), tok);
const getDoc = (page, p) => page.evaluate(async (p) => { const s = await BL.store(''); const d = await s.doc(p).get(); return d.exists ? JSON.parse(JSON.stringify(d.data())) : null; }, p);

async function start(page, items = ITEMS, size) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  if (size) await page.setViewportSize({ width: size, height: 800 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.autofill && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async (items) => {
    const s = await BL.store('');
    for (const it of items) { const { id, ...rest } = it; await s.doc('sp_items/' + id).set(rest); }
    await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } await BL.autofill.load(); BL.autofill.quiet = false;
  }, items);
  await go(page, 'uebersicht');
  /* D2: die Zusatzkarten liegen im Abschnitt „Werte“ (zugeklappt); die Tests öffnen die Abschnitte */
  await page.evaluate(() => { const r = BL.nav.root('ov'); const d = r && r.getElementById('fold-vals'); if (d) d.open = true; });
  return errors;
}

test.describe('Heute: Karte „Supps & Meds heute“ (A5)', () => {
  test('H1 manuell: Chips je Paket, Blatt mit diesem Paket zuerst, Abhaken aktualisiert den Chip', async ({ page }) => {
    const errors = await start(page);
    await expect(card(page)).toBeVisible({ timeout: 10000 });
    await expect(card(page).locator('.eyebrow')).toHaveText('Supps & Meds heute');
    await expect(chip(page, 'Morgens')).toHaveText('Morgens 0/2');
    await expect(chip(page, 'Sleep')).toHaveText('Sleep 0/2');
    await expect(chip(page, 'Morgens')).toHaveAttribute('aria-label', 'Morgens, 0 von 2 genommen');
    await expect(card(page).locator('.pk-sum')).toHaveText('0/4');
    await expect(card(page).locator('.pk-note')).toHaveCount(0);
    await chip(page, 'Sleep').click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('h2')).toContainText('Sleep');
    /* Sleep zuerst, Morgens eingeklappt unter „Alle Pakete anzeigen“ */
    await expect(sheet(page).locator('.paket').first()).toHaveAttribute('data-zeit', 'Sleep');
    await expect(sheet(page).locator('details.pk-fold')).toContainText('Alle Pakete anzeigen');
    await expect(sheet(page).locator('details.pk-fold .paket[data-zeit="Morgens"]')).toBeHidden();
    await sheet(page).locator('[data-alles-z="Sleep"]').click();
    await expect(sheet(page).locator('.paket[data-zeit="Sleep"] .pill')).toHaveText('2/2');
    await sheet(page).locator('[data-sheet-close]').first().click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(chip(page, 'Sleep')).toHaveText('Sleep 2/2');
    await expect(chip(page, 'Sleep')).toHaveClass(/voll/);
    await expect(chip(page, 'Morgens')).toHaveClass(/offen/);
    await expect(card(page).locator('.pk-sum')).toHaveText('2/4');
    expect(await getDoc(page, 'sp_log/2026-11-04_sleep')).toMatchObject({ items: { mag: true, rx: true } });
    expect(errors).toEqual([]);
  });

  test('H2 Auto-Füllen: Paket gilt als angenommen (gestrichelt, Hinweis); Abwahl schreibt ein Dokument mit den übrigen Einträgen als genommen', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => BL.autofill.set('sp', { an: true, seit: '2026-11-04' }));
    await expect(chip(page, 'Morgens')).toHaveText('Morgens 2/2 · automatisch', { timeout: 10000 });
    await expect(chip(page, 'Morgens')).toHaveClass(/auto/);
    await expect(chip(page, 'Morgens')).toHaveAttribute('aria-label', 'Morgens, 2 von 2 automatisch angenommen');
    await expect(chip(page, 'Morgens')).toHaveCSS('border-top-style', 'dashed');   /* wiederholt, falls Heute dazwischen neu zeichnet (F-16) */
    await expect(card(page).locator('.pk-note')).toHaveText('Angenommene Pakete trägt die App morgen automatisch ein.');
    expect(await getDoc(page, 'sp_log/2026-11-04_morgens')).toBeNull();   /* heute wird nie automatisch eingetragen */
    await chip(page, 'Morgens').click();
    await expect(sheet(page).locator('.pk-cb[data-it="d3"]')).toBeChecked();
    await sheet(page).locator('.pk-cb[data-it="d3"]').uncheck();
    await expect.poll(() => getDoc(page, 'sp_log/2026-11-04_morgens').then((d) => d && d.items)).toEqual({ mag: true, d3: false });
    expect((await getDoc(page, 'sp_log/2026-11-04_morgens')).quelle).toBe('app');   /* die Korrektur zählt als bestätigt */
    await sheet(page).locator('[data-sheet-close]').first().click();
    await expect(chip(page, 'Morgens')).toHaveText('Morgens 1/2');
    await expect(chip(page, 'Morgens')).toHaveClass(/teil/);
    await expect(chip(page, 'Sleep')).toHaveClass(/auto/);
    await expect(card(page).locator('.pk-note')).toBeVisible();
    /* Auto-Füllen aus: kein Paket mehr angenommen, Hinweis weg */
    await page.evaluate(() => BL.autofill.set('sp', { an: false }));
    await expect(chip(page, 'Sleep')).toHaveText('Sleep 0/2');
    await expect(card(page).locator('.pk-note')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('H3 Trainingspaket: kein Chip ohne Einheit; offene Einheit, Dokument oder Auto-Füllen zeigen ihn', async ({ page }) => {
    const errors = await start(page, ITEMS.concat([PRE]));
    await expect(chip(page, 'Morgens')).toBeVisible({ timeout: 10000 });
    await expect(chip(page, 'Pre-Workout')).toHaveCount(0);
    await expect(card(page).locator('.pk-sum')).toHaveText('0/4');
    /* offene Einheit */
    await page.evaluate(() => BL.emit('tl:session', { open: true, title: 'Test' }));
    await expect(chip(page, 'Pre-Workout')).toHaveText('Pre-Workout 0/1');
    await page.evaluate(() => BL.emit('tl:session', { open: false }));
    await expect(chip(page, 'Pre-Workout')).toHaveCount(0);
    /* Dokument heute (Sheet „Vor dem Training“ schreibt quelle "training") */
    await page.evaluate(() => BL.intake.log({ zeit: 'Pre-Workout', quelle: 'training' }));
    await expect(chip(page, 'Pre-Workout')).toHaveText('Pre-Workout 1/1');
    await expect(chip(page, 'Pre-Workout')).toHaveClass(/voll/);
    /* Dokument weg, Auto-Füllen für das Trainingspaket gewählt: Chip als angenommen */
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('sp_log/2026-11-04_pre_workout').delete(); });
    await expect(chip(page, 'Pre-Workout')).toHaveCount(0);
    await page.evaluate(() => { BL.autofill.set('sp', { an: true, seit: '2026-11-04' }); BL.autofill.setPkg('Pre-Workout', true); });
    await expect(chip(page, 'Pre-Workout')).toHaveText('Pre-Workout 1/1 · automatisch', { timeout: 10000 });
    expect(errors).toEqual([]);
  });

  test('H4 alles genommen: Karte bleibt, Summe 4/4, kein Hinweis', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(async () => { await BL.intake.log({ zeit: 'Morgens' }); await BL.intake.log({ zeit: 'Sleep' }); });
    await expect(card(page)).toBeVisible({ timeout: 10000 });
    await expect(card(page).locator('.pk-sum')).toHaveText('4/4');
    await expect(card(page).locator('.pk-chip.voll')).toHaveCount(2);
    await expect(card(page).locator('.pk-note')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('H5 Tastatur: Enter öffnet das Blatt, Escape schließt und gibt den Fokus an den Chip zurück', async ({ page }) => {
    const errors = await start(page);
    await expect(chip(page, 'Sleep')).toBeVisible({ timeout: 10000 });
    /* Heute zeichnet in den ersten ~2,5 s nach dem Start mehrfach neu (Laden, Auto-Füllen). Ein Enter auf einen gerade ersetzten Chip verpufft; darum nachfassen. */
    await expect(async () => {
      await chip(page, 'Sleep').press('Enter');
      await expect(sheet(page)).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10000 });
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => { const r = BL.nav.root('ov'); const a = r.activeElement; return a ? a.getAttribute('data-zeit') : null; })).toBe('Sleep');
    expect(errors).toEqual([]);
  });

  for (const w of [375, 320]) {
    test('H6 ' + w + ' px: Chips ≥ 44 px, kein Querscroll, Kontrast ≥ 4,5:1', async ({ page }) => {
      const errors = await start(page, ITEMS.concat([PRE]), w);
      await page.evaluate(() => { BL.autofill.set('sp', { an: true, seit: '2026-11-04' }); BL.autofill.setPkg('Pre-Workout', true); });
      await expect(chip(page, 'Pre-Workout')).toBeVisible({ timeout: 10000 });
      await page.waitForTimeout(800);   /* Eintrittsanimation der Karten abwarten */
      const chips = card(page).locator('.pk-chip');
      for (let i = 0; i < await chips.count(); i++) {
        const b = await chips.nth(i).boundingBox();
        expect(b.height).toBeGreaterThanOrEqual(43.5);
        expect(b.x + b.width).toBeLessThanOrEqual(w + 0.5);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const c = await card(page).evaluate((el) => {
        const lum = (s) => { const m = s.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
        const bgOf = (e) => { for (let n = e; n; n = n.parentElement) { const b = getComputedStyle(n).backgroundColor; if (b && !/rgba?\(0, 0, 0, 0\)/.test(b) && !/, 0\)$/.test(b)) return b; } return 'rgb(26,34,45)'; };
        return [...el.querySelectorAll('.pk-chip, .pk-sum, .pk-note, .eyebrow')].map((e) => { const a = lum(getComputedStyle(e).color), b = lum(bgOf(e)); const [h, l] = a > b ? [a, b] : [b, a]; return (h + 0.05) / (l + 0.05); });
      });
      for (const r of c) expect(r).toBeGreaterThanOrEqual(4.5);
      expect(errors).toEqual([]);
    });
  }
});
