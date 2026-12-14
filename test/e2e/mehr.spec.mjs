/* „Mehr“ in vier Gruppen (docs/PLAN-1.7-MENUE.md Abschnitt 7 und 19; Paket A4): Suchzeile, Profilkarte, Gruppen mit Überschriften, Zeilen je Voreinstellung,
   verdrängte Bereiche, „Über Baseline“ mit Version, Höhe, Tippflächen, 320 px. Bilder: test-results/a4/. Synthetische Daten (Beispiel-Export). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/a4');
fs.mkdirSync(OUT, { recursive: true });
const settle = (page, ms = 500) => page.waitForTimeout(ms);
async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  if (o.fixture) await loadFixture(page, { reload: false }); else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await page.waitForFunction(() => { const r = BL.nav.root('ov'); const s = r && r.getElementById('stand'); return s && s.textContent && !/lädt/.test(s.textContent); }, null, { timeout: 15000 });
  return errors;
}
const goMehr = async (page) => { await page.evaluate(() => BL.nav.go('profil')); await settle(page, 1100); };
/* Zeilenkennungen je Gruppe: data-row (feste Zeilen) bzw. data-ext (Erweiterungen) */
const groupIds = (page) => page.evaluate(() => {
  const r = BL.nav.root('pr'), out = {};
  for (const [g, id] of [['bereiche', 'grpBereiche'], ['auswertung', 'grpAuswertung'], ['daten', 'grpDaten'], ['app', 'grpApp']]) {
    out[g] = [...r.getElementById(id).querySelectorAll('[data-row],[data-ext]')].map((e) => e.getAttribute('data-row') || ('ext:' + e.getAttribute('data-ext')));
  }
  return out;
});

test.describe('Mehr', () => {
  test('Titel, Avatar-Beschriftung, vier Gruppen mit Überschriften, Zeilen in der Reihenfolge des Plans', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await goMehr(page);
    await expect(page.locator('#brand')).toContainText('Mehr');
    await expect(page.locator('#ab-profil')).toHaveAttribute('aria-label', 'Mehr');
    const r = page.locator('#host-pr');
    await expect(r.locator('[role=heading][aria-level="2"]:visible')).toHaveText(['Weitere Bereiche', 'Auswertung & Berichte', 'Daten & Verbindungen', 'App']);
    const g = await groupIds(page);
    expect(g.bereiche).toEqual(expect.arrayContaining(['ziele', 'blutwerte', 'supplements', 'ext:pflege', 'fotos']));
    expect(g.bereiche).not.toContain('roadmap');
    /* 1.9 (B4): Zeilen mit Ziel in einem Hub (Check-in, Körpermaße, EEG) stehen nicht mehr in Mehr */
    for (const id of ['ext:checkin', 'ext:koerpermasse', 'ext:eeg', 'koerpermasse', 'eeg', 'checkin']) {
      for (const k of Object.keys(g)) expect(g[k], `${id} nicht in ${k}`).not.toContain(id);
    }
    expect(g.auswertung).toEqual(expect.arrayContaining(['ext:report', 'ext:experimente', 'ext:longevity', 'ext:baselinecheck']));
    expect(g.daten).toEqual(expect.arrayContaining(['abruf', 'import']));
    expect(g.app).toEqual(expect.arrayContaining(['einstellungen', 'ueber']));
    /* Reihenfolge innerhalb der Gruppen (order): Ziele 10, Blutwerte 12, Supps & Meds 14, Fotos 16 (Roadmap entfällt ab 2.35.0), danach Check-in 30; 1.8: Haut & Pflege 15 zwischen Supps & Meds und Fotos */
    const idx = (id) => g.bereiche.indexOf(id);
    expect([idx('ziele'), idx('blutwerte'), idx('supplements'), idx('ext:pflege'), idx('fotos')]).toEqual([0, 1, 2, 3, 4]);
    await expect(r.locator('[data-ext="pflege"] b')).toHaveText('Haut & Pflege');
    await expect(r.locator('[data-ext="pflege"] small')).toHaveText('Noch keine Routinen');
    expect(g.daten.indexOf('abruf')).toBeLessThan(g.daten.indexOf('import'));
    expect(g.app.indexOf('einstellungen')).toBeLessThan(g.app.indexOf('ueber'));
    expect(g.app[g.app.length - 1], 'Über Baseline steht zuletzt').toBe('ueber');
    /* Namen */
    await expect(r.locator('[data-row="supplements"] b')).toHaveText('Supps & Meds');
    await expect(r.locator('[data-row="supplements"] small')).toContainText('Supplements & Medikamente');
    await expect(r.locator('[data-row="abruf"] b')).toHaveText('Geräte & Gesundheitsdaten');
    await expect(r.locator('[data-row="import"] b')).toHaveText('Sicherung & Import');
    /* Fußzeile entfällt */
    await expect(r.locator('#pFoot')).toHaveCount(0);
    await expect(r.locator('#pVersion')).toHaveCount(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('1.9 (B4): Zeile mit hub entfällt, kombinierte Zeile „Baseline-Check & Einrichtung“, gesund leitet um, 15 Zeilen', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await goMehr(page);
    const r = page.locator('#host-pr');
    /* eine Erweiterung mit hub-Ziel erscheint nicht, eine ohne schon */
    await page.evaluate(() => {
      BL.nav.register({ token: 'hubtest', pane: 'pz', title: 'Hubtest', hub: 'koerper' });
      BL.ui.ext.add('profil:rows', { id: 'hubzeile', title: 'Hubzeile', goto: 'hubtest', group: 'bereiche', order: 99 });
      BL.ui.ext.add('profil:rows', { id: 'freizeile', title: 'Freizeile', goto: 'ziele', group: 'bereiche', order: 99 });
    });
    await goMehr(page);
    await expect(r.locator('[data-ext="hubzeile"]')).toHaveCount(0);
    await expect(r.locator('[data-ext="freizeile"]')).toHaveCount(1);
    /* kombinierte Zeile */
    await expect(r.locator('[data-ext="baselinecheck"] b')).toHaveText('Baseline-Check & Einrichtung');
    /* ohne Einrichtungsstand: nur der Check-Fortschritt; mit Einrichtungsstand beide Zähler */
    await expect(r.locator('[data-ext="baselinecheck"] small')).toHaveText(/^\d+ von \d+ Schritten$/);
    await page.evaluate(() => { BL.onboarding.summary = () => ({ done: 2, total: 6 }); });
    await goMehr(page);
    await expect(r.locator('[data-ext="baselinecheck"] small')).toHaveText(/^Check \d+ von \d+ · Einrichtung 2 von 6$/);
    await expect(r.locator('[data-ext="einrichtung"]')).toHaveCount(0);
    /* Zeilenzahl der vier Gruppen ohne Testzeilen */
    const n = await page.evaluate(() => [...BL.nav.root('pr').querySelectorAll('[data-row],[data-ext]')].filter((e) => !/hubzeile|freizeile/.test(e.getAttribute('data-ext') || '') && e.offsetParent).length);
    test.info().annotations.push({ type: 'Zeilen Mehr', description: String(n) });
    expect(n).toBeLessThanOrEqual(16);
    /* gesund / gesundheit leiten auf den Abruf um */
    for (const sub of ['gesund', 'gesundheit']) {
      await page.evaluate((x) => BL.nav.go('einstellungen', { sub: x }), sub);
      await page.waitForFunction(() => BL.nav.current() === 'abruf');
    }
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('„Über Baseline“: Version im Untertitel, Tipp öffnet Einstellungen → Über', async ({ page }) => {
    await openApp(page, { fixture: true });
    await goMehr(page);
    const v = await page.evaluate(() => BL.versionLabel());
    const small = page.locator('#host-pr [data-row="ueber"] small');
    await expect(small).toContainText(v);
    await expect(small).toContainText('Datenschutz');
    await expect(page.locator('#host-pr [data-row="ueber"] b')).toHaveText('Über Baseline');
    await page.locator('#host-pr [data-row="ueber"]').click();
    await page.waitForFunction(() => BL.nav.current() === 'einstellungen' && BL.nav.currentSub() === 'ueber');
    await expect(page.locator('#host-st #stTitle')).toHaveText('Über Baseline');
  });

  test('Suchzeile: ohne Suche versteckt, mit Suche sichtbar, Tipp öffnet sie mit der Zeile als Öffner', async ({ page }) => {
    await openApp(page, { fixture: true });
    await page.evaluate(() => { BL.search = undefined; });   /* Zustand „ohne Suche“ nachstellen (im Build ist BL.search immer da) */
    await goMehr(page);
    await expect(page.locator('#host-pr #pSucheBox')).toBeHidden();
    await page.evaluate(() => { window.__opens = []; BL.search = { open: (o) => window.__opens.push(o && o.opener ? o.opener.id : '-') }; BL.nav.go('uebersicht'); });
    await goMehr(page);
    const row = page.locator('#host-pr #pSuche');
    await expect(row).toBeVisible();
    await expect(row).toContainText('Bereich, Einstellung oder Aktion suchen');
    const b = await row.boundingBox(); expect(b.height).toBeGreaterThanOrEqual(43.5);
    await row.click();
    expect(await page.evaluate(() => window.__opens)).toEqual(['pSuche']);
  });

  test('Voreinstellung Longevity: Dock Körper · Blutwerte · Supps & Meds; verdrängte Ernährung und Training stehen unter „Weitere Bereiche“, Blutwerte und Supps & Meds nicht', async ({ page }) => {
    await openApp(page, { fixture: true });
    await page.evaluate(() => BL.config.applyPreset('longevity'));
    await goMehr(page);
    const g = await groupIds(page);
    expect(g.bereiche).toEqual(expect.arrayContaining(['ernaehrung', 'training', 'ziele', 'fotos']));
    expect(g.bereiche).not.toContain('blutwerte'); expect(g.bereiche).not.toContain('supplements');
    await expect(page.locator('#host-pr #pPreset')).toContainText('Longevity');
    await expect(page.locator('#host-pr #pPreset')).toContainText('Dock: Körper, Blutwerte, Supps & Meds');
    await page.locator('#host-pr #pPresetBtn').click();
    await expect(page.locator('#host-pr .sheet .popt[data-preset="longevity"] small')).toContainText('Körper · Blutwerte · Supps & Meds');
    await expect(page.locator('#host-pr .sheet .popt[data-preset="abnehmen"] small')).toContainText('Ernährung · Körper · Training');
    await page.keyboard.press('Escape');
    await page.evaluate(() => BL.config.applyPreset('alles'));
  });

  test('Eigenes Dock mit Ziele und Supps & Meds: beide Zeilen entfallen; ausgeblendete Bereiche fehlen ganz; leere Gruppe verschwindet samt Titel', async ({ page }) => {
    await openApp(page, { fixture: true });
    await page.evaluate(() => BL.config.save({ dock: ['ziele', 'supplements', 'training'], modules: { fotos: { visible: false } } }));
    await goMehr(page);
    let g = await groupIds(page);
    expect(g.bereiche).not.toContain('ziele'); expect(g.bereiche).not.toContain('supplements'); expect(g.bereiche).not.toContain('fotos');
    expect(g.bereiche).toEqual(expect.arrayContaining(['blutwerte', 'ernaehrung', 'koerper']));
    await expect(page.locator('#host-pr [data-row="ziele"]')).toHaveCount(0);
    /* Auswertung leer (alle Erweiterungen aus) -> Titel versteckt */
    await page.evaluate(() => { for (const id of ['report', 'experimente', 'longevity', 'baselinecheck', 'einrichtung']) BL.ui.ext.add('profil:rows', { id, order: 60, when: () => false, label: id }); });
    await settle(page, 600);
    g = await groupIds(page);
    expect(g.auswertung).toEqual([]);
    await expect(page.locator('#host-pr #gtAuswertung')).toBeHidden();
    await expect(page.locator('#host-pr #grpAuswertung')).toBeHidden();
  });

  test('Erweiterung mit Feld group landet in ihrer Gruppe, ohne Feld unbekannter Zeilen in „Weitere Bereiche“', async ({ page }) => {
    await openApp(page, { fixture: true });
    await page.evaluate(() => {
      BL.ui.ext.add('profil:rows', { id: 'x1', order: 5, icon: 'info', label: 'Testzeile Daten', sub: 'a', goto: 'import', group: 'daten' });
      BL.ui.ext.add('profil:rows', { id: 'x2', order: 5, icon: 'info', label: 'Testzeile ohne Gruppe', sub: 'b', goto: 'import' });
    });
    await goMehr(page);
    const g = await groupIds(page);
    expect(g.daten[0]).toBe('ext:x1');
    expect(g.bereiche[0]).toBe('ext:x2');
  });

  test('Englisch: Gruppentitel, Über-Zeile und Suchzeile', async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem('bl.lang', 'en'); } catch (e) { /* egal */ } });
    await openApp(page, { fixture: true });
    await page.evaluate(() => { BL.search = { open() {} }; });
    await goMehr(page);
    await expect(page.locator('#host-pr [role=heading][aria-level="2"]:visible')).toHaveText(['More areas', 'Analysis & reports', 'Data & connections', 'App']);
    await expect(page.locator('#host-pr [data-row="ueber"] b')).toHaveText('About Baseline');
    await expect(page.locator('#host-pr [data-row="supplements"] b')).toHaveText('Supps & Meds');
    await expect(page.locator('#host-pr [data-row="abruf"] b')).toHaveText('Devices & health data');
    await expect(page.locator('#host-pr #pSuche')).toContainText('Search for an area');
    await expect(page.locator('#brand')).toContainText('More');
  });

  test('Seitenhöhe <= 1.800 px, Tippflächen >= 44 px, kein Querscroll bei 320/360/375 (Beispieldaten und leer), Bilder', async ({ page }) => {
    test.setTimeout(150000);
    for (const [fixture, name] of [[true, 'beispiel'], [false, 'leer']]) {
      for (const w of [375, 360, 320]) {
        await openApp(page, { fixture, size: [w, 812] });
        await page.evaluate(() => { BL.search = { open() {} }; });
        await goMehr(page);
        const m = await page.evaluate(() => {
          const r = BL.nav.root('pr'), bad = [];
          r.querySelectorAll('button,a[href]').forEach((el) => {
            if (el.closest('[hidden]')) return; const b = el.getBoundingClientRect(); if (!b.width) return;
            if (b.height < 43.5 || b.width < 43.5) bad.push(el.id || el.getAttribute('data-row') || el.textContent.trim().slice(0, 20));
          });
          return { h: document.documentElement.scrollHeight - document.getElementById('dock').offsetHeight, sw: document.documentElement.scrollWidth, iw: window.innerWidth, bad };
        });
        expect(m.bad, `Tippflächen ${name} ${w}`).toEqual([]);
        expect(m.sw, `Querscroll ${name} ${w}`).toBeLessThanOrEqual(m.iw);
        if (w === 375) expect(m.h, `Seitenhöhe ${name}`).toBeLessThanOrEqual(1650);   /* 1750 -> 1800 (1.8, P3): die Zeile „Haut & Pflege“ (ca. 77 px) steht in „Weitere Bereiche"; gemessen 1.750 px bei 375 px (vorher ca. 1.673), also ohne Spielraum */
        if (w !== 360) await page.screenshot({ path: path.join(OUT, `mehr-${name}-${w}.png`), fullPage: true });
        test.info().annotations.push({ type: `Höhe ${name} ${w}`, description: String(m.h) });
      }
    }
  });
});
