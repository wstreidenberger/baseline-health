/* Plan 1.7, Paket A3: Einstellungen in vier Gruppen, Aliase, Seiten „Anzeige im Training“, „Auto-Füllen“, „Schlaf & Erholung“,
   Zurücksetzen als Karte in „Daten & Sicherung“, BL.ui.settingsIndex(). Synthetische Daten (Beispiel-Export), nie echte. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const OUT = path.join(path.resolve(import.meta.dirname, '../..'), 'test-results/a3');
fs.mkdirSync(OUT, { recursive: true });
const settle = (page, ms = 500) => page.waitForTimeout(ms);
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const st = (page) => page.locator('#host-st');

async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await settle(page, 900);
  return errors;
}
const noScroll = async (page, name) => {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect.soft(r.sw, `Querscroll in ${name}`).toBeLessThanOrEqual(r.iw);
};
const small = (page) => page.evaluate(() => {
  const root = BL.nav.root('st'), bad = [];
  root.querySelectorAll('button,input,select,summary').forEach((el) => {
    if (el.closest('[hidden]') || el.closest('[data-off]')) return;
    if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')) return;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    if (r.width < 43.5 || r.height < 43.5) bad.push(`${el.tagName}.${String(el.className).split(' ')[0]} ${Math.round(r.width)}x${Math.round(r.height)}`);
  });
  return bad;
});

test.describe('Einstellungen in Gruppen (A3)', () => {
  test('Liste: vier Gruppen, 12 Zeilen, Reihenfolge, Höhe, kein Zurücksetzen als Zeile, Über mit Versionslabel', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'einstellungen'); await settle(page);
    const groups = await st(page).locator('#stList .grp-t').allInnerTexts();
    expect(groups).toEqual(['ANZEIGE', 'ERFASSUNG', 'KONTO & DIENSTE', 'SICHERHEIT & DATEN'].map((g) => expect.stringMatching(new RegExp('^' + g.replace('&', '&'), 'i'))));
    /* Paket A: „Bereiche“ ist die erste Zeile der Gruppe Anzeige (13 Zeilen statt 12) */
    const keys = await st(page).locator('#stList .row').evaluateAll((n) => n.map((b) => b.getAttribute('data-page')));
    expect(keys).toEqual(['bereiche', 'darstellung', 'ext-tl', 'sprache', 'ext-schlaf', 'ext-autofill', 'ext-erinnerungen', 'profil', 'kicloud', 'premium', 'ext-sicherheit', 'daten', 'ueber']);
    expect(keys).not.toContain('reset');
    const titles = await st(page).locator('#stList .row b').allInnerTexts();
    expect(titles).toEqual(expect.arrayContaining(['Startseite & Dock', 'Anzeige im Training', 'Schlaf & Erholung', 'Auto-Füllen', 'Profil für den Coach', 'Daten & Sicherung']));
    const ueber = await st(page).locator('[data-page="ueber"] small').innerText();
    expect(ueber).toContain(await page.evaluate(() => BL.versionLabel()));
    const h = await st(page).locator('#stList').evaluate((n) => n.getBoundingClientRect().height);
    expect(h, 'Listenhöhe').toBeLessThanOrEqual(1200);
    expect(await small(page), 'Tippflächen').toEqual([]);
    await page.screenshot({ path: path.join(OUT, 'einstellungen-375.png'), fullPage: true });
    for (const w of [375, 320]) { await page.setViewportSize({ width: w, height: 800 }); await settle(page, 300); await noScroll(page, `Liste ${w}`); }
    await page.setViewportSize({ width: 320, height: 800 }); await settle(page, 300);
    await page.screenshot({ path: path.join(OUT, 'einstellungen-320.png'), fullPage: true });
    expect(errors).toEqual([]);
  });

  test('Aliase und alte Sprungziele landen auf der richtigen Seite', async ({ page }) => {
    await openApp(page);
    const cases = { kicloud: 'KI & Cloud', ki: 'KI & Cloud', cloud: 'KI & Cloud', profil: 'Profil für den Coach', ueber: 'Über Baseline',
      reset: 'Daten & Sicherung', tiefschlaf: 'Schlaf & Erholung', 'ext-schlaf': 'Schlaf & Erholung', 'ext-erinnerungen': 'Erinnerungen & Check-in', erinnerungen: 'Erinnerungen & Check-in',
      startseite: 'Startseite & Dock', dock: 'Startseite & Dock', autofill: 'Auto-Füllen', training: 'Anzeige im Training', sicherheit: 'Sicherheit', 'ext-sicherheit': 'Sicherheit' };
    for (const [sub, title] of Object.entries(cases)) {
      await go(page, 'einstellungen', { sub }); await settle(page, 200);
      await expect(st(page).locator('#stTitle'), `Alias ${sub}`).toHaveText(title);
    }
    /* 1.9 (B4): Die Seite „Gesundheitsdaten“ entfällt; gesund und gesundheit leiten auf „Geräte & Gesundheitsdaten“ (Token abruf) um */
    for (const sub of ['gesund', 'gesundheit']) {
      await go(page, 'einstellungen', { sub }); await settle(page, 400);
      expect(await page.evaluate(() => BL.nav.current()), `Umleitung ${sub}`).toBe('abruf');
      await expect(page.locator('#host-hc #btnFetch')).toBeVisible();
    }
    await go(page, 'einstellungen', { sub: 'reset' }); await settle(page, 300);
    await expect(st(page).locator('[aria-labelledby="h-rs"]')).toBeVisible();
    await expect(st(page).locator('[aria-labelledby="h-da"]')).toBeVisible();
  });

  test('settingsIndex liefert alle Seiten mit Gruppe und Suchbegriffen', async ({ page }) => {
    await openApp(page);
    const idx = await page.evaluate(() => BL.ui.settingsIndex());
    expect(idx.map((x) => x.k)).toEqual(['bereiche', 'darstellung', 'ext-tl', 'sprache', 'ext-schlaf', 'ext-autofill', 'ext-erinnerungen', 'profil', 'kicloud', 'premium', 'ext-sicherheit', 'daten', 'ueber']);
    const daten = idx.find((x) => x.k === 'daten');
    expect(daten.terms).toEqual(expect.arrayContaining(['Konfiguration', 'Zurücksetzen']));
    expect(daten.terms.join(' ')).not.toMatch(/Export|Import|Backup/);   /* 1.9 (F-4): Export, Import, Auto-Backup liegen unter „Sicherung & Import“ */
    expect(daten.gruppe).toBe('Sicherheit & Daten');
    expect(idx.find((x) => x.k === 'ext-schlaf').terms).toEqual(expect.arrayContaining(['Puls']));
  });

  test('Anzeige im Training: Preset, Schalter, Vorfrage wirken auf config/ui.tl; Plan-Reiter zeigt nur die Verweiszeile', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'einstellungen', { sub: 'ext-tl' }); await settle(page, 500);
    await expect(st(page).locator('[data-tlx-p]')).toHaveCount(4);
    await expect(st(page).locator('[data-tlx-s]')).toHaveCount(16);
    await st(page).locator('[data-tlx-p="minimal"]').click(); await settle(page, 400);
    expect(await page.evaluate(() => BL.config.get().tl.preset)).toBe('minimal');
    await expect(st(page).locator('[data-tlx-p="minimal"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(st(page).locator('[data-tlx-s="ziel"]')).not.toBeChecked();
    await st(page).locator('[data-tlx-s="hints"]').evaluate((n) => n.click()); await settle(page, 400);
    expect(await page.evaluate(() => BL.config.get().tl.preset)).toBe('eigene');
    expect(await page.evaluate(() => BL.config.get().tl.show.hints)).toBe(true);
    await st(page).locator('[data-tlx-v]').evaluate((n) => n.click()); await settle(page, 300);
    expect(await page.evaluate(() => BL.config.get().tl.vorfrage)).toBe(false);
    await st(page).locator('[data-tlx-p="standard"]').click(); await settle(page, 300);
    expect(await page.evaluate(() => BL.config.get().tl.preset)).toBe('standard');
    expect(await small(page), 'Tippflächen').toEqual([]);
    await page.screenshot({ path: path.join(OUT, 'anzeige-training.png'), fullPage: true });
    /* Plan-Reiter: Verweiszeile */
    await go(page, 'training', { sub: 'plan' }); await settle(page, 1200);
    const ref = page.locator('#host-tl [data-tlref]');
    await expect(ref).toHaveCount(1);
    await expect(page.locator('#host-tl [data-tlp], #host-tl [data-tlv]')).toHaveCount(0);
    await page.locator('#host-tl details[data-pd="anz"] > summary').click();   /* D3 T: Verweiszeile liegt im Plan in der Faltzeile „Anzeige im Training“ (Startzustand zu) */
    await ref.click();
    await page.waitForFunction(() => BL.nav.current() === 'einstellungen');
    await expect(st(page).locator('#stTitle')).toHaveText('Anzeige im Training');
    expect(errors).toEqual([]);
  });

  test('Auto-Füllen: Schalter Supplements und Ernährung, Pakete-Blatt, Vorlage; Stand identisch zu BL.autofill', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'einstellungen', { sub: 'ext-autofill' }); await settle(page, 700);
    await expect(st(page).locator('[data-afx="sp"]')).not.toBeChecked();
    await expect(st(page).locator('[data-afx-pk]')).toHaveCount(0);
    await st(page).locator('[data-afx="sp"]').evaluate((n) => n.click());
    await expect.poll(() => page.evaluate(() => BL.autofill.get().sp.an)).toBe(true);
    await expect(st(page).locator('[data-afx-pk]')).toBeVisible();
    await st(page).locator('[data-afx-pk]').click();
    await expect(st(page).locator('.sheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await st(page).locator('[data-afx="er"]').evaluate((n) => n.click());
    await expect.poll(() => page.evaluate(() => BL.autofill.get().er.an)).toBe(true);
    await expect(st(page).locator('[data-afx-vl]')).toBeVisible();
    /* Umschalten an anderer Stelle (API) aktualisiert die Seite */
    await page.evaluate(() => BL.autofill.set('sp', { an: false }));
    await expect(st(page).locator('[data-afx="sp"]')).not.toBeChecked();
    expect(await page.evaluate(() => BL.settingsExt.afSub())).toMatch(/aus/);
    expect(await small(page), 'Tippflächen').toEqual([]);
    await page.screenshot({ path: path.join(OUT, 'auto-fuellen.png'), fullPage: true });
    expect(errors).toEqual([]);
  });

  test('Schlaf & Erholung: Gerät/Puls oben, synchron mit dem Chip auf Heute (toggleDauer), Untertitel folgt', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'einstellungen', { sub: 'ext-schlaf' }); await settle(page, 700);
    await expect(st(page).locator('#stTitle')).toHaveText('Schlaf & Erholung');
    const first = await st(page).locator('.sd').first().evaluate((n) => n.firstElementChild && n.firstElementChild.hasAttribute('data-sd-dauer'));
    expect(first, 'Gerät/Puls steht oben').toBe(true);
    await expect(st(page).locator('input[name="sd-dauer"]')).toHaveCount(2);
    const before = await page.evaluate(() => BL.sleepUi.dauerQuelle());
    const other = before === 'puls' ? 'geraet' : 'puls';
    await st(page).locator(`input[name="sd-dauer"][value="${other}"]`).evaluate((n) => n.click());
    await expect.poll(() => page.evaluate(() => BL.sleepUi.dauerQuelle())).toBe(other);
    await page.evaluate(() => BL.sleepUi.toggleDauer());   /* wie der Chip auf Heute */
    await expect(st(page).locator(`input[name="sd-dauer"][value="${before}"]`)).toBeChecked();
    expect(errors).toEqual([]);
  });

  test('alle Unterseiten: 44 px, kein Querscroll bei 375 und 320', async ({ page }) => {
    await openApp(page);
    const subs = await page.evaluate(() => BL.ui.settingsIndex().map((x) => x.k));
    for (const w of [375, 320]) {
      await page.setViewportSize({ width: w, height: 800 });
      for (const sub of subs) {
        await go(page, 'einstellungen', { sub }); await settle(page, 350);
        await noScroll(page, `Einstellungen/${sub} ${w}`);
        expect(await small(page), `Tippflächen ${sub} ${w}`).toEqual([]);
      }
    }
  });

  test('Englisch: Gruppen und neue Seiten übersetzt', async ({ browser }) => {
    const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 375, height: 812 }, timezoneId: 'Europe/Berlin' });
    const page = await ctx.newPage();
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); await BL.backup.markStarted(); BL.nav.go('einstellungen'); });
    await settle(page, 900);
    const t = await st(page).locator('#stList .grp-t, #stList .row b').allInnerTexts();
    expect(t.join('|')).toMatch(/Display/i);
    expect(t).toEqual(expect.arrayContaining(['Home & dock', 'Training display', 'Sleep & recovery', 'Auto-fill', 'Profile for the coach', 'Data & backup']));
    await ctx.close();
  });
});
