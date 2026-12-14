/* Plan 1.9, B5 „Heute kürzer“: einklappbare Karten auf Heute (BL.ui.fold, src/core/66-fold.js; docs/PLAN-1.9-MENUE-B2.md Abschnitt 7).
   D2 (Heute als Tagesuhr): Die drei Zusatzkarten (Ernährungs-Check, Supps & Meds heute, Haut & Pflege heute) behalten ihre Kopfknöpfe
   (BL.ui.fold, Zustand in localStorage) und liegen im Abschnitt „Werte“; Ziele, Bereiche und Datenstand sind jetzt vier Abschnitte
   aus <details> (zu beim Start, Zustand nicht gespeichert). „Worauf achten“ ist die Hinweiszeile (kein Kopfknopf mehr).
   A5 (Paket A, E17): Die Karte „Haut & Pflege heute“ entfällt, die fälligen Routinen sind Punkte der Uhr (Zeitliste). Ihre Aussagen hier gelten jetzt für die Zeitliste (F1, F8);
   Kopfknopf, Tastatur und Speicher prüfen die verbleibende Zusatzkarte „Supps & Meds heute“ (F2 bis F5).
   Feste Uhr Mi 2026-11-04 12:00, synthetische Daten (Beispiel-Export + zwei Pflege-Routinen + Supplements), kein Netzwerk.
   Bilder und Höhen: nur mit BL_SHOTS=1 nach docs/integration-1.9/img/ bzw. test-results/b5-hoehen.json. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const IMG = path.join(ROOT, 'docs/integration-1.9/img');
const OUT = path.join(ROOT, 'test-results');
const NOW = '2026-11-04T12:00:00+01:00';
const KEYS = ['einnahme', 'ziele', 'doors'];
const EXT = ['einnahme'];   /* D3 E: die Karte „Ernährungs-Check“ liegt im Verlauf der Ernährung, nicht mehr auf Heute */
const DET = { vals: 'fold-vals', ziele: 'fold-ziele', doors: 'fold-doors', data: 'fold-data' };
const step = (id, text) => ({ id, produkt: null, text, produkt_name: '', hinweis: '' });
const R = (name, schritte, rhythmus, reihenfolge) => ({ name, stellen: [], schritte, rhythmus, seit: '2026-10-20', aktiv: true, reihenfolge, erinnerung: null, erstellt: '2026-10-20T08:00:00.000Z', t: 1 });
const ROUTINEN = [
  ['gesicht', R('Gesicht', [step('a1', 'Reiniger'), step('a2', 'Creme')], { art: 'taeglich', slots: ['morgens', 'abends'] }, 1)],
  ['zaehne', R('Zähne', [step('z1', 'Zahnpasta')], { art: 'taeglich', slots: ['abends'] }, 2)]
];

const ov = (page) => page.locator('#host-ov');
const sec = (page, key) => DET[key] ? ov(page).locator('#' + DET[key]) : ov(page).locator('[data-ext="' + key + '"] > section');
const btn = (page, key) => DET[key] ? sec(page, key).locator(':scope > summary') : sec(page, key).locator(':scope > .fold-h > .fold-t, :scope > header > .fold-t');
const body = (page, key) => DET[key] ? sec(page, key).locator('.bl2-fold-b') : sec(page, key).locator('.fold-b').first();
const openVals = (page) => page.evaluate(() => { const d = BL.nav.root('ov').getElementById('fold-vals'); if (d) d.open = true; });
const fold = (page) => page.evaluate(() => localStorage.getItem('bl.ov.fold'));
const getDoc = (page, p) => page.evaluate(async (p) => { const s = await BL.store(''); const d = await s.doc(p).get(); return d.exists ? JSON.parse(JSON.stringify(d.data())) : null; }, p);
const focusKey = (page) => page.evaluate(() => { const a = BL.nav.root('ov').activeElement; return a && a.classList.contains('fold-t') ? a.getAttribute('aria-controls') : (a ? a.tagName + '.' + a.className : null); });
const metrics = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, h: document.documentElement.scrollHeight }));

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  if (o.size) await page.setViewportSize({ width: o.size, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.care && BL.intake && BL.autofill && BL.i18n && BL.i18n.isReady());
  await loadFixture(page, { reload: false });
  await page.evaluate(async ([rs, lang]) => {
    const s = await BL.store('');
    for (const [id, r] of rs) await s.doc('pf_routinen/' + id).set(r);
        await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.ov.fold'); localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); } catch (e) { /* egal */ }
  }, [ROUTINEN, o.lang || null]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config && BL.care && BL.intake);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await openVals(page);
  await expect(ov(page).locator('#timeList .bl2-li[data-art="pflege"]').first()).toBeVisible({ timeout: 15000 });
  await expect(sec(page, 'einnahme')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(2600);   /* die ersten Zeichnungen (Snapshot, Erweiterungen) laufen aus */
  return errors;
}

test.describe('Heute: einklappbare Karten (B5)', () => {
  test('F1 drei Zusatzkarten mit Kopfknopf (offen, nichts im Speicher), vier Abschnitte zu; Titel und Kurzwerte stimmen', async ({ page }) => {
    const errors = await start(page);
    for (const k of EXT) {
      const b = btn(page, k);
      await expect(b, k).toHaveCount(1);
      await expect(b, k).toHaveAttribute('aria-expanded', 'true');
      await expect(body(page, k), k).toBeVisible();
      const ctl = await b.getAttribute('aria-controls');
      expect(await b.evaluate((e, id) => !!e.getRootNode().getElementById(id), ctl), k + ' aria-controls zeigt auf den Inhalt').toBe(true);
    }
    expect(await fold(page), 'localStorage entsteht erst durch einen Tap').toBeNull();
    for (const k of ['ziele', 'doors', 'data']) expect(await sec(page, k).evaluate((d) => d.open), k + ' ist beim Start zu').toBe(false);
    expect(await sec(page, 'vals').evaluate((d) => d.open)).toBe(true);
    await expect(ov(page).locator('#h-ziele')).toHaveText('Ziele');
    await expect(ov(page).locator('#h-door')).toHaveText('Module');
    await expect(sec(page, 'einnahme').locator('.eyebrow')).toHaveText('Supps & Meds heute');
    const sumOf = (k) => sec(page, k).locator('.fold-sum, .pk-sum').first();
    const nDoors = await ov(page).locator('#doors .door').evaluateAll((l) => l.filter((d) => { for (let e = d; e && e.id !== 'doors'; e = e.parentNode) if (e.hidden) return false; return true; }).length);
    await expect(ov(page).locator('#fs-doors')).toHaveText(nDoors === 1 ? '1 Modul' : nDoors + ' Module');
    const nGoals = await page.evaluate(async () => (await BL.goals.loadAll()).items.filter((x) => x.g.status === 'aktiv').length);
    await expect(ov(page).locator('#fs-ziele')).toHaveText(nGoals + ' aktiv');
    await expect(sumOf('einnahme')).toHaveText(/^\d+\/\d+$/);
    await expect(ov(page).locator('[data-ext="pflege"]'), 'die Karte „Haut & Pflege heute“ entfällt').toHaveCount(0);
    await expect(ov(page).locator('#timeList .bl2-li[data-art="pflege"] > span').first()).toHaveText(/^\d+\/\d+$/);   /* der frühere Kurzwert der Karte steht an der Zeile */
    expect(await ov(page).locator('[data-ext="er-check"]').count(), 'die Check-Karte liegt im Verlauf der Ernährung').toBe(0);
    expect(errors).toEqual([]);
  });

  test('F2 Tap schließt, zweiter Tap öffnet; Speicher nur für die Zusatzkarten; Fokus bleibt; kein config-Schreiben; Neuladen stellt her', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    const cfgVor = await getDoc(page, 'config/ui');
    await page.evaluate(() => { window.__cfgEv = 0; BL.on('config', () => { window.__cfgEv++; }); });
    for (const k of EXT) {
      await btn(page, k).click();
      await expect(btn(page, k), k).toHaveAttribute('aria-expanded', 'false');
      await expect(body(page, k), k).toBeHidden();
      expect(await focusKey(page), k + ': Fokus bleibt auf dem Knopf').toBe(await btn(page, k).getAttribute('aria-controls'));
    }
    expect(JSON.parse(await fold(page))).toEqual({ einnahme: false });
    for (const k of EXT) { await btn(page, k).click(); await expect(btn(page, k), k).toHaveAttribute('aria-expanded', 'true'); await expect(body(page, k), k).toBeVisible(); }
    expect(JSON.parse(await fold(page))).toEqual({ einnahme: true });
    /* Abschnitte: Tap öffnet und schließt, ohne Speicher */
    for (const k of ['ziele', 'doors', 'data']) {
      await btn(page, k).click(); await expect(body(page, k), k).toBeVisible();
      await btn(page, k).click(); await expect(body(page, k), k).toBeHidden();
    }
    expect(JSON.parse(await fold(page)), 'Abschnitte schreiben nichts in den Speicher').toEqual({ einnahme: true });
    expect(await page.evaluate(() => window.__cfgEv), 'kein config-Ereignis durch die Taps').toBe(0);
    expect(await getDoc(page, 'config/ui'), 'config/ui unverändert').toEqual(cfgVor);
    /* Zustand der Zusatzkarten überlebt das Neuladen */
    await btn(page, 'einnahme').click();
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config && BL.care && BL.intake);
    await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
    await openVals(page);
    await expect(sec(page, 'einnahme')).toBeVisible({ timeout: 15000 });
    await expect(btn(page, 'einnahme')).toHaveAttribute('aria-expanded', 'false');
    await expect(sec(page, 'einnahme').locator('.pk-chips')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('F3 Tastatur: Enter und Leertaste schalten, Tab-Reihenfolge Kopfknopf vor Inhalt', async ({ page }) => {
    const errors = await start(page);
    await btn(page, 'einnahme').focus();
    await page.keyboard.press('Enter');
    await expect(btn(page, 'einnahme')).toHaveAttribute('aria-expanded', 'false');
    expect(await focusKey(page)).toBe(await btn(page, 'einnahme').getAttribute('aria-controls'));
    await page.keyboard.press('Space');
    await expect(btn(page, 'einnahme')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => { const a = BL.nav.root('ov').activeElement; return a && a.classList.contains('pk-chip'); }), 'nach dem Kopfknopf kommt der erste Chip').toBe(true);
    /* zugeklappt: der Kopfknopf ist der einzige Tab-Stopp der Karte */
    await btn(page, 'einnahme').click();
    await btn(page, 'einnahme').focus();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => { const a = BL.nav.root('ov').activeElement; return !a || !a.closest('[data-ext="einnahme"]'); })).toBe(true);
    expect(errors).toEqual([]);
  });

  test('F4 Fokus bleibt auf dem Kopfknopf über Snapshot-Schreiben und Neuzeichnen von Heute', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await btn(page, 'ziele').click();
    for (const k of ['einnahme']) {
      await btn(page, k).click();
      const ctl = await btn(page, k).getAttribute('aria-controls');
      await page.evaluate(async () => { await BL.snapshot.build(); });
      await page.waitForTimeout(3000);   /* Heute zeichnet bis ca. 2,4 s nach einem Schreiben nach */
      expect(await focusKey(page), k + ': Fokus nach Snapshot').toBe(ctl);
      await expect(btn(page, k), k).toHaveAttribute('aria-expanded', 'false');
      await page.evaluate(() => BL.config.save({ overview: { ring3: BL.config.get().overview.ring3 } }));
      await page.waitForTimeout(800);
      expect(await focusKey(page), k + ': Fokus nach config').toBe(ctl);
      await expect(btn(page, k), k + ' bleibt zu nach Neuzeichnen').toHaveAttribute('aria-expanded', 'false');
    }
    expect(await sec(page, 'ziele').evaluate((d) => d.open), 'geöffneter Abschnitt bleibt offen').toBe(true);
    expect(errors).toEqual([]);
  });

  test('F5 Chip-Karte: zugeklappt sind die Chips weg, nach dem Aufklappen öffnet der Chip das Blatt und gibt den Fokus zurück', async ({ page }) => {
    const errors = await start(page);
    await btn(page, 'einnahme').click();
    await expect(sec(page, 'einnahme').locator('.pk-chip').first()).toBeHidden();
    await btn(page, 'einnahme').click();
    const chip = sec(page, 'einnahme').locator('.pk-chip[data-zeit="Morgens"]');
    await expect(chip).toBeVisible();
    await chip.click();
    const sheet = ov(page).locator('.sheet[role="dialog"]');
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(chip).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('F6 Abschnitt-Schalter blendet den Abschnitt aus; eigener Titel bleibt im Kopf', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => BL.config.patch({ labels: { ov_signals: 'Meine Hinweise' }, overview: { sections: { ziele: false } } }));
    await expect(ov(page).locator('section:has(#h-ziele)')).toBeHidden();
    await expect(ov(page).locator('#h-sig')).toHaveText('Meine Hinweise');
    await page.evaluate(() => BL.config.patch({ overview: { sections: { ziele: true } } }));
    await expect(ov(page).locator('section:has(#h-ziele)')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('F7 Englisch: Kurzwerte übersetzt, Knopfname = Titel + Kurzwert', async ({ page }) => {
    const errors = await start(page, { lang: 'en' });
    await expect(ov(page).locator('#h-door')).toHaveText('Modules');
    const nm = (k) => btn(page, k).evaluate((b) => { const r = b.getRootNode(); return b.getAttribute('aria-labelledby').split(' ').map((i) => r.getElementById(i).textContent.trim()).join(' | '); });
    const sm = (k) => btn(page, k).evaluate((b) => b.textContent.replace(/\s+/g, ' ').trim());
    expect(await sm('doors')).toMatch(/^Modules\s*\d+ modules?$/);
    expect(await sm('ziele')).toMatch(/^Goals\s*\d+ active$/);
    const txt = await ov(page).locator('.fold-sum, #fs-ziele, #fs-doors').allInnerTexts();
    for (const t of txt) expect(t, 'kein deutscher Kurzwert').not.toMatch(/Hinweis|Warnung|ruhig|leer|unvollständig|Bereich|Modul\b|Tage?\b|keine|aktiv/);
    expect(errors).toEqual([]);
  });

  for (const w of [375, 320]) {
    test('F8 ' + w + ' px: Kopfknöpfe ≥ 44 px über die ganze Breite, kein Querscroll, Kontrast ≥ 4,5:1, Höhen offen/zu', async ({ page }) => {
      test.setTimeout(120000);
      const errors = await start(page, { size: w });
      /* wie heute-pflege.spec (Höhe): Zähne abends erledigt, Gesicht abends ausgelassen */
      await page.evaluate(async () => { await BL.care.log({ routine: 'zaehne', slot: 'abends', schritte: ['z1'] }); await BL.care.skip({ routine: 'gesicht', slot: 'abends' }); });
      await expect(ov(page).locator('#timeList .bl2-li[data-art="pflege"].is-done > span').filter({ hasText: 'ausgelassen' })).toHaveCount(1);   /* früher: Chip „skip“ der Karte */
      await page.waitForTimeout(800);
      const shot = async (name) => { if (process.env.BL_SHOTS) { fs.mkdirSync(IMG, { recursive: true }); await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: path.join(IMG, 'b5-' + name + '-' + w + '.png'), fullPage: true }); } };
      /* alles offen */
      await page.evaluate(() => BL.nav.root('ov').querySelectorAll('details.bl2-fold').forEach((d) => { d.open = true; }));
      await page.waitForTimeout(200);
      for (const k of KEYS) {
        const b = await btn(page, k).boundingBox(), h = DET[k] ? b : await sec(page, k).locator(':scope > .fold-h, :scope > header').first().boundingBox();
        expect(b.height, k + ' Höhe').toBeGreaterThanOrEqual(43.5);
        expect(b.width, k + ' Breite = Kopf').toBeGreaterThanOrEqual(h.width - 1);
        expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(w + 0.5);
      }
      const c = await ov(page).locator('.fold-sum, .pk-sum, .fz-sum').evaluateAll((els) => {
        const lum = (s) => { const m = s.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
        const bgOf = (e) => { for (let n = e; n; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) { const b = getComputedStyle(n).backgroundColor; if (b && !/, 0\)$/.test(b) && b !== 'transparent') return b; } return 'rgb(14,18,24)'; };
        return els.map((e) => { const a = lum(getComputedStyle(e).color), b = lum(bgOf(e)); const [h, l] = a > b ? [a, b] : [b, a]; return (h + 0.05) / (l + 0.05); });
      });
      expect(c.length).toBeGreaterThanOrEqual(5);
      for (const r of c) expect(r, 'Kontrast Kurzwert').toBeGreaterThanOrEqual(4.5);
      const mAuf = await metrics(page);
      expect(mAuf.sw, 'Querscroll offen').toBeLessThanOrEqual(mAuf.iw);
      await shot('heute-offen');
      /* Höhe offen ohne die bedingte Sammelkarte: Grenze wie heute-pflege (2.300) */
      const hOhneEr = await page.evaluate(() => { const st = document.createElement('style'); st.id = 'ohne'; st.textContent = '[data-ext="er-check"]{display:none!important}'; BL.nav.root('ov').appendChild(st); const h = document.documentElement.scrollHeight; st.remove(); return h; });
      /* alles zu */
      for (const k of EXT) await btn(page, k).click();
      await page.evaluate(() => BL.nav.root('ov').querySelectorAll('details.bl2-fold').forEach((d) => { d.open = false; }));
      await page.waitForTimeout(300);
      for (const k of ['ziele', 'doors']) { await expect(body(page, k), k).toBeHidden(); const b = await btn(page, k).boundingBox(); expect(b.height, k + ' zu').toBeGreaterThanOrEqual(43.5); }
      const mZu = await metrics(page);
      expect(mZu.sw, 'Querscroll zu').toBeLessThanOrEqual(mZu.iw);
      await shot('heute-zu');
      if (w === 375) { expect(hOhneEr, 'Heute offen').toBeLessThanOrEqual(2800);   /* 2.38.0: +21 px für „Zur Info“ */   /* D2: alle vier Abschnitte und alle Karten offen; 2.29.0: +100 px für Protokoll-Karte und Protokoll-Punkte; zu (Standard) siehe heute2.spec */ expect(mZu.h, 'Heute zu').toBeLessThanOrEqual(1450);   /* 2.29.0: +50 px für die Karte Protokolle */ }
      test.info().annotations.push({ type: 'Höhe ' + w, description: 'offen mit erchk ' + mAuf.h + ', offen ohne erchk ' + hOhneEr + ', zu ' + mZu.h });
      fs.mkdirSync(OUT, { recursive: true });
      const f = path.join(OUT, 'b5-hoehen.json'); const j = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
      j[w] = { offen_mit_erchk: mAuf.h, offen_ohne_erchk: hOhneEr, zu: mZu.h }; fs.writeFileSync(f, JSON.stringify(j, null, 1));
      expect(errors).toEqual([]);
    });
  }
});
