/* RM-1211 R2 (docs/PLAN-RM-1211.md): Einnahme an festen Wochentagen in Supps & Meds und auf Heute.
   Geprüft: Eintrag mit Mo + Do erscheint am Donnerstag im Paket (mit „Mo, Do“) und in Heute, am Dienstag nicht; Abhaken; Zähler auf Heute; Einnahmetreue an nicht fälligen Tagen;
   Editor (Täglich / Wochentage, Mehrfachwahl, Namen für Screenreader, Wochenbeginn nach Sprache, Speichern und Zurück auf täglich); Liste, Aktuell und Detail mit Text und „Nächste Einnahme“;
   alte Einträge ohne Feld unverändert; 360 px, Hell und Dunkel, Deutsch und Englisch. Feste Uhr, synthetische Daten (Testmittel A bis C), keine Fotos. */
import { test, expect } from '@playwright/test';
import { getDoc } from '../helpers/c-helpers.mjs';

const DO = { now: '2026-11-12T11:00:00+01:00', today: '2026-11-12' };   /* Donnerstag */
const DI = { now: '2026-11-10T11:00:00+01:00', today: '2026-11-10' };   /* Dienstag */
const A = { id: 'ta', name: 'Testmittel A', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Kapsel' };
const B = { id: 'tb', name: 'Testmittel B', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Morgens'], wochentage: [1, 4], dosierung: '1 Tablette' };
const C = { id: 'tc', name: 'Testmittel C', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Sleep'], wochentage: [7] };
const sp = (page) => page.locator('#host-sp');
const ov = (page) => page.locator('#host-ov');

async function start(page, tag, items, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(tag.now));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.supps);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async ([theme, lang]) => {
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); localStorage.setItem('bl.theme', theme || 'dark'); } catch (e) { /* egal */ }
  }, [o.theme, o.lang || null]);
  if (o.lang || o.theme) { await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.supps && BL.storeAdmin); await page.evaluate(() => BL.storeAdmin.clearAll()); }
  await seed(page, items, o.extra);
  return errors;
}
const seed = (page, items, extra) => page.evaluate(async ({ items, extra }) => {
  const s = await BL.store('');
  for (const it of items) { const { id, ...r } = it; await s.doc('sp_items/' + id).set(r); }
  for (const [p, d] of Object.entries(extra || {})) await s.doc(p).set(d);
}, { items, extra });
const go = async (page, sub) => { await page.evaluate((s) => BL.nav.go('supplements', { sub: s }), sub || 'heute'); await page.waitForTimeout(700); };
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const itemsOf = (page, z) => sp(page).locator(`.paket[data-zeit="${z}"] .pk-cb`);

test.describe('R2 Heute und Pakete', () => {
  test('E1 Donnerstag: Eintrag mit Mo + Do steht im Paket mit „Mo, Do“; Dienstag: nicht', async ({ page }) => {
    const errors = await start(page, DO, [A, B]);
    await go(page);
    await expect(itemsOf(page, 'Morgens')).toHaveCount(2);
    const rowB = sp(page).locator('.paket[data-zeit="Morgens"] .pk-cb[data-it="tb"]').locator('xpath=ancestor::label');
    await expect(rowB).toContainText('Testmittel B');
    await expect(rowB.locator('small')).toContainText('Mo, Do');
    await expect(sp(page).locator('#heuteAktion [data-alles="Morgens"]')).toContainText('2 nehmen');
    await page.close();
    expect(errors).toEqual([]);
  });

  test('E2 Dienstag: Paket enthält nur den täglichen Eintrag; „Alles genommen“ schreibt nur diesen', async ({ page }) => {
    const errors = await start(page, DI, [A, B]);
    await go(page);
    await expect(itemsOf(page, 'Morgens')).toHaveCount(1);
    await expect(sp(page).locator('.paket[data-zeit="Morgens"] .pk-cb[data-it="tb"]')).toHaveCount(0);
    await expect(sp(page).locator('#heuteAktion [data-alles="Morgens"]')).toContainText('1 nehmen');
    await sp(page).locator('#heuteAktion [data-alles="Morgens"]').click();
    await expect.poll(async () => (await getDoc(page, `sp_log/${DI.today}_morgens`) || {}).items).toEqual({ ta: true });
    expect(errors).toEqual([]);
  });

  test('E3 Dienstag: nur nicht fällige Einträge -> kein Paket, Heute sagt „kein Paket fällig“', async ({ page }) => {
    const errors = await start(page, DI, [B, C]);
    await go(page);
    await expect(sp(page).locator('#heuteSay')).toHaveText('Heute kein Paket fällig.');
    await expect(sp(page).locator('.paket')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('E4 Donnerstag: Abhaken, Zähler auf Heute (nur fällige Einträge), Sonntag-Eintrag fehlt', async ({ page }) => {
    const errors = await start(page, DO, [A, B, C]);
    await go(page);
    await expect(sp(page).locator('.paket[data-zeit="Sleep"]')).toHaveCount(0);
    await itemsOf(page, 'Morgens').nth(0).check();
    await itemsOf(page, 'Morgens').nth(1).check();
    await expect.poll(async () => (await getDoc(page, `sp_log/${DO.today}_morgens`) || {}).items).toEqual({ ta: true, tb: true });
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await page.evaluate(() => { const r = BL.nav.root('ov'); const d = r && r.getElementById('fold-vals'); if (d) d.open = true; });
    const card = ov(page).locator('[data-ext="einnahme"]');
    await expect(card).toBeVisible({ timeout: 10000 });
    await expect(card.locator('.pk-sum')).toHaveText('2/2');
    await expect(card.locator('.pk-chip')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('E5 Einnahmetreue: nicht fällige Tage zählen nicht als versäumt', async ({ page }) => {
    const items = [A, B];
    const log = (d, items) => ({ datum: d, zeit: 'Morgens', items, t: 1, quelle: 'app' });
    const errors = await start(page, DO, items, { extra: {
      'sp_log/2026-11-09_morgens': log('2026-11-09', { ta: true, tb: true }),
      'sp_log/2026-11-10_morgens': log('2026-11-10', { ta: true }),
      'sp_log/2026-11-12_morgens': log('2026-11-12', { ta: true, tb: true })
    } });
    const r = await page.evaluate(async () => { const s = await BL.store(''); const it = (await s.collection('sp_items').get()).docs.map((d) => Object.assign({ id: d.id }, d.data())); const lg = (await s.collection('sp_log').get()).docs.map((d) => d.data()); return BL.intake.calcAdherence(it, lg, 7); });
    /* Mi (11.11.) ohne Dokument: nur der tägliche Eintrag ist geplant */
    expect(r.geplant).toBe(6);
    expect(r.genommen).toBe(5);
    await go(page);
    await expect(sp(page).locator('#heuteAdh')).toContainText('83 %');
    expect(errors).toEqual([]);
  });

  test('E6 Alte Profile: Eintrag ohne Feld wie bisher, kein Zusatz', async ({ page }) => {
    const errors = await start(page, DI, [A]);
    await go(page);
    await expect(itemsOf(page, 'Morgens')).toHaveCount(1);
    await expect(sp(page).locator('.paket[data-zeit="Morgens"] small')).toContainText('1 Kapsel');
    await expect(sp(page).locator('.paket[data-zeit="Morgens"] small')).not.toContainText('Mo');
    await go(page, 'verwalten');
    await expect(sp(page).locator('#list .wt-k')).toHaveCount(0);
    await sp(page).locator('#list .mk').first().click();
    await expect(sp(page).locator('#dwt')).toBeHidden();
    expect(errors).toEqual([]);
  });
});

test.describe('R2 Verwalten und Editor', () => {
  test('E7 Liste, Aktuell und Detail zeigen Tage und nächste Einnahme', async ({ page }) => {
    const errors = await start(page, DO, [A, B]);
    await go(page, 'verwalten');
    await expect(sp(page).locator('#list .mk', { hasText: 'Testmittel B' }).locator('.wt-k')).toHaveText('Mo, Do');
    await sp(page).locator('#list .mk', { hasText: 'Testmittel B' }).click();
    await expect(sp(page).locator('#dwt')).toContainText('Montag und Donnerstag, morgens');
    await expect(sp(page).locator('#dwt')).toContainText('Nächste Einnahme: heute');
    await go(page, 'aktuell');
    await expect(sp(page).locator('#plan .row', { hasText: 'Testmittel B' }).locator('.pd')).toContainText('Mo, Do');
    expect(errors).toEqual([]);
  });

  test('E8 Nächste Einnahme nach heutiger Einnahme: Mo 16.11.', async ({ page }) => {
    const errors = await start(page, DO, [B], { extra: { 'sp_log/2026-11-12_morgens': { datum: '2026-11-12', zeit: 'Morgens', items: { tb: true }, t: 1, quelle: 'app' } } });
    await go(page, 'verwalten');
    await sp(page).locator('#list .mk', { hasText: 'Testmittel B' }).click();
    await expect(sp(page).locator('#dwt')).toContainText(/Nächste Einnahme: Mo,? 16\.11\./);
    expect(errors).toEqual([]);
  });

  test('E9 Editor: Wochentage wählen, speichern, wieder auf Täglich', async ({ page }) => {
    const errors = await start(page, DO, [A]);
    await go(page, 'verwalten');
    await sp(page).locator('#list .mk').first().click();
    await sp(page).locator('[data-pact="edit"]').click();
    const wt = sp(page).locator('#fwt');
    await expect(wt.locator('[data-wtm="taeglich"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(wt.locator('.wt-tage')).toHaveCount(0);
    await wt.locator('[data-wtm="tage"]').click();
    await expect(wt.locator('.wt-tage .wt-d')).toHaveCount(7);
    /* der heutige Tag (Donnerstag) ist vorgewählt */
    await expect(wt.locator('[data-wtd="4"]')).toHaveAttribute('aria-pressed', 'true');
    await wt.locator('[data-wtd="1"]').click();
    await expect(wt.locator('[data-wtd="1"]')).toHaveAttribute('aria-pressed', 'true');
    /* Reihenfolge Deutsch: Montag zuerst; Screenreader-Name = voller Tag; Trefferfläche 44 px */
    await expect(wt.locator('.wt-d').first()).toHaveAttribute('aria-label', 'Montag');
    const box = await wt.locator('[data-wtd="1"]').boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
    await sp(page).locator('#f button[type="submit"]').click();
    await expect.poll(async () => (await getDoc(page, 'sp_items/ta') || {}).wochentage).toEqual([1, 4]);
    /* zurück auf täglich: Feld verschwindet */
    await expect(sp(page).locator('.sheet')).toHaveCount(0);
    await sp(page).locator('[data-pact="edit"]').click();
    await wt.locator('[data-wtm="taeglich"]').click();
    await sp(page).locator('#f button[type="submit"]').click();
    await expect.poll(async () => 'wochentage' in ((await getDoc(page, 'sp_items/ta')) || {})).toBe(false);
    expect(errors).toEqual([]);
  });

  test('E13 S-1: pausierter Eintrag zeigt im Detail die Tage, aber keine „Nächste Einnahme“', async ({ page }) => {
    const errors = await start(page, DO, [A, { ...B, status: 'pausiert' }]);
    await go(page, 'verwalten');
    await sp(page).locator('#filters .chip', { hasText: /^Alle$/ }).click();
    await sp(page).locator('#list .mk', { hasText: 'Testmittel B' }).click();
    await expect(sp(page).locator('#dwt')).toContainText('Montag und Donnerstag, morgens');
    await expect(sp(page).locator('#dwt')).not.toContainText('Nächste Einnahme');
    expect(errors).toEqual([]);
  });

  test('E14 S-2: Wochentage ohne Einnahmezeit: Hinweis am Feld, Speichern erst mit Zeit oder auf „Täglich“; Altdaten zeigen Hinweis statt „Nächste Einnahme“', async ({ page }) => {
    const OZ = { id: 'to', name: 'Testmittel O', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: [], wochentage: [3] };
    const errors = await start(page, DO, [A, OZ]);
    await go(page, 'verwalten');
    /* Altdaten: Detail */
    await sp(page).locator('#list .mk', { hasText: 'Testmittel O' }).click();
    await expect(sp(page).locator('#dwt')).toContainText('Mittwoch');
    await expect(sp(page).locator('#dwt')).toContainText('Wähle eine Einnahmezeit, sonst erscheint der Eintrag in keinem Paket.');
    await expect(sp(page).locator('#dwt')).not.toContainText('Nächste Einnahme');
    /* Editor: Hinweis sichtbar, Speichern abgelehnt */
    await sp(page).locator('[data-pact="edit"]').click();
    const wt = sp(page).locator('#fwt');
    await expect(wt.locator('#fwtH')).toContainText('Wähle eine Einnahmezeit');
    await sp(page).locator('#f button[type="submit"]').click();
    expect(await getDoc(page, 'sp_items/to')).toMatchObject({ einnahmezeit: [], wochentage: [3] });
    await expect(sp(page).locator('#fmsg')).toContainText('Wähle eine Einnahmezeit');
    /* Zeit wählen: Hinweis weg, Speichern geht */
    await sp(page).locator('#fz_Morgens').check();
    await expect(wt.locator('#fwtH')).toHaveCount(0);
    await sp(page).locator('#f button[type="submit"]').click();
    await expect.poll(async () => (await getDoc(page, 'sp_items/to') || {}).einnahmezeit).toEqual(['Morgens']);
    /* ohne Zeit, aber auf Täglich: Speichern geht */
    await expect(sp(page).locator('.sheet')).toHaveCount(0);
    await sp(page).locator('[data-pact="edit"]').click();
    await sp(page).locator('#fz_Morgens').uncheck();
    await expect(wt.locator('#fwtH')).toHaveCount(1);
    await wt.locator('[data-wtm="taeglich"]').click();
    await expect(wt.locator('#fwtH')).toHaveCount(0);
    await sp(page).locator('#f button[type="submit"]').click();
    await expect.poll(async () => 'wochentage' in ((await getDoc(page, 'sp_items/to')) || {})).toBe(false);
    expect(errors).toEqual([]);
  });

  test('E10 Editor: „bestimmte Wochentage“ ohne Auswahl wird nicht gespeichert', async ({ page }) => {
    const errors = await start(page, DO, [A]);
    await go(page, 'verwalten');
    await sp(page).locator('#list .mk').first().click();
    await sp(page).locator('[data-pact="edit"]').click();
    const wt = sp(page).locator('#fwt');
    await wt.locator('[data-wtm="tage"]').click();
    await wt.locator('[data-wtd="4"]').click();   /* Vorwahl wieder abwählen */
    await sp(page).locator('#f button[type="submit"]').click();
    await expect(sp(page).locator('#fmsg')).toContainText('Wähle mindestens einen Wochentag');
    expect('wochentage' in ((await getDoc(page, 'sp_items/ta')) || {})).toBe(false);
    expect(errors).toEqual([]);
  });

  test('E11 Englisch: Wochenbeginn Sonntag, englische Namen', async ({ page }) => {
    const errors = await start(page, DO, [B], { lang: 'en' });
    await go(page, 'verwalten');
    await sp(page).locator('#list .mk').first().click();
    await sp(page).locator('[data-pact="edit"]').click();
    const wt = sp(page).locator('#fwt');
    await expect(wt.locator('[data-wtm="tage"]')).toHaveText('On certain weekdays');
    await expect(wt.locator('.wt-d').first()).toHaveAttribute('aria-label', 'Sunday');
    await expect(wt.locator('.wt-d').first()).toHaveText(/Sun/);
    await expect(sp(page).locator('#dwt')).toContainText('Monday and Thursday');
    expect(errors).toEqual([]);
  });

  for (const theme of ['light', 'dark']) {
    test(`E12 360 px ${theme}: Editor und Detail ohne Überlauf`, async ({ page }) => {
      const errors = await start(page, DO, [A, B], { size: 360, theme });
      await go(page, 'verwalten');
      await sp(page).locator('#list .mk', { hasText: 'Testmittel B' }).click();
      await sp(page).locator('[data-pact="edit"]').click();
      await expect(sp(page).locator('#fwt .wt-d')).toHaveCount(7);
      expect(await noHScroll(page)).toBe(true);
      for (const el of await sp(page).locator('#fwt button').all()) {
        const b = await el.boundingBox();
        expect(b.x + b.width).toBeLessThanOrEqual(360);
        expect(b.height).toBeGreaterThanOrEqual(44);
      }
      if (process.env.BL_SHOTS) await page.screenshot({ path: `${process.env.BL_SHOTS}/r2-editor-360-${theme}.png`, fullPage: false });
      expect(errors).toEqual([]);
    });
  }
});
