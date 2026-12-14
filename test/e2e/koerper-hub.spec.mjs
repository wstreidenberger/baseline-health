/* Körper-Hub 1.9 (PLAN-1.9-MENUE-B2, Paket B1): Reiter Erholung · Schlaf · Maße · Daten, Pulszonen als Karte in Erholung, Maße als Host km,
   Gerät/Puls im Schlaf-Reiter, „+“ mit fünf Einträgen, EEG-Zeile ohne Nacht, Dosisänderung über die Suche, Tastatur, kein Querscroll bei 320 px.
   Daten: nur das synthetische Beispiel (test/fixtures/export-sample.json) oder eine leere Datenbank. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const settle = (page, ms = 700) => page.waitForTimeout(ms);
const go = (page, tok, opts) => page.evaluate(([t, o]) => { BL.nav.go(t, o || undefined); if (t === 'uebersicht') { (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); } }, [tok, opts || null]);   /* D2: Karten der Erweiterungen liegen im Abschnitt „Werte“ (zu): nach dem Wechsel öffnen */

async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  if (o.fixture) await loadFixture(page, { reload: false });
  else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await settle(page, 700);
  return errors;
}
const SEG = '#host-pz .seg.full';
const noScroll = async (page, name) => {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect.soft(r.sw, `Querscroll in ${name} (${r.sw} > ${r.iw})`).toBeLessThanOrEqual(r.iw);
};
const plusItems = async (page) => {
  await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
  const menu = page.locator('#host-pz .sheet .menu');
  await expect(menu).toBeVisible();
  const t = await menu.locator('button').allInnerTexts();
  await page.keyboard.press('Escape'); await settle(page, 350);
  return t.map((x) => x.trim());
};

test.describe('Körper-Hub 1.9 (B1)', () => {
  test('Vier Reiter; Maße zeigt den Host km mit Maße/DEXA und „Körpermaße eintragen“; Token koerpermasse zeigt nur km', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await go(page, 'koerper'); await settle(page, 1200);
    const seg = page.locator(SEG).first();
    await expect(seg.locator('button')).toHaveText(['Erholung', 'Schlaf', 'Maße', 'Daten']);
    await expect(page.locator('#host-km')).toBeHidden();
    await seg.locator('button[data-panel-for="masse"]').click(); await settle(page, 700);
    await expect(seg.locator('button[aria-pressed="true"]')).toHaveText('Maße');
    await expect(page.locator('#host-km #kmAddM')).toBeVisible();
    await expect(page.locator('#host-km .seg button').first()).toBeVisible();   /* eigenes Segment Maße/DEXA bleibt */
    await expect(page.locator('#host-pz #erholung')).toBeHidden();
    await expect(page.locator('#host-pz #statusBar')).toBeHidden();
    await expect(page.locator('#host-hc')).toBeHidden();
    await seg.locator('button[data-panel-for="erholung"]').click();
    await expect(page.locator('#host-km')).toBeHidden();
    /* Token koerpermasse bleibt eigenständig: nur km, kein pz-Inhalt (wie abruf) */
    await go(page, 'koerpermasse'); await settle(page, 700);
    await expect(page.locator('#host-km #kmAddM')).toBeVisible();
    await expect(page.locator('#host-pz')).toBeHidden();
    /* koerper:masse mit add öffnet das Formular, auch beim allerersten Start von km (Seite frisch geladen) */
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('koerper:masse mit add:"masse" öffnet das Formular im Hub, auch wenn km noch nie gestartet war', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await go(page, 'koerper', { sub: 'masse', add: 'masse' }); await settle(page, 1200);
    await expect(page.locator('#host-pz .seg.full button[aria-pressed="true"]')).toHaveText('Maße');
    await expect(page.locator('#host-km .sheet #kmD')).toBeVisible();
    await page.keyboard.press('Escape'); await settle(page, 400);
    await expect(page.locator('#host-km .sheet')).toHaveCount(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Pulszonen: Karte in Erholung, zu; Token koerper:zonen und #koerper/zonen öffnen sie; Diagramm hat Breite und Balken', async ({ page }) => {
    test.setTimeout(90000);
    /* feste Uhr: Beispieldaten enden Anfang November 2026; die Zonenwerte rechnen mit den letzten Tagen vor „heute“, mit späterer echter Uhr bleibt das Diagramm leer */
    await page.clock.setFixedTime(new Date('2026-11-04T12:00:00+01:00'));
    const errors = await openApp(page, { fixture: true });
    await go(page, 'koerper'); await settle(page, 1200);
    const card = page.locator('#host-pz #zonenCard');
    await expect(page.locator('#host-pz #zonen')).toHaveCount(0);   /* kein eigenes Panel mehr */
    await expect(card).toHaveJSProperty('open', false);
    await expect(card.locator('> summary')).toContainText('Pulszonen');
    expect((await card.locator('summary .zs').innerText()).length, 'Kurzwert in der Kopfzeile').toBeGreaterThan(0);
    const sm = await card.locator('> summary').boundingBox();
    expect(sm.height, 'Kopfzeile ≥ 44 px').toBeGreaterThanOrEqual(44);
    const info = await page.locator('#host-pz .zinfo').boundingBox();
    expect(info.width * 1 + 24, 'Info-Knopf mit Tippfläche').toBeGreaterThanOrEqual(44);
    /* Info ist kein Kind der summary */
    expect(await page.locator('#host-pz #zonenCard summary button').count()).toBe(0);
    await card.locator('> summary').click(); await settle(page, 500);
    await expect(card).toHaveJSProperty('open', true);
    const bars = async () => page.evaluate(() => { const c = BL.nav.root('pz').getElementById('zchart'); return { w: c.clientWidth, rects: c.querySelectorAll('svg rect.z1,svg rect.z2,svg rect.z3,svg rect.z4,svg rect.z5').length }; });
    let b = await bars(); expect(b.w).toBeGreaterThan(200); expect(b.rects).toBeGreaterThan(0);
    for (const via of ['token', 'hash']) {
      await go(page, 'koerper', { sub: 'schlaf' }); await settle(page, 400);
      await page.evaluate(() => { BL.nav.root('pz').getElementById('zonenCard').open = false; });
      if (via === 'token') await go(page, 'koerper:zonen'); else await page.evaluate(() => { BL.nav.go('koerper', { sub: 'zonen' }); });
      await settle(page, 700);
      await expect(page.locator('#host-pz #erholung')).toBeVisible();
      await expect(card).toHaveJSProperty('open', true);
      b = await bars(); expect(b.w, via).toBeGreaterThan(200); expect(b.rects, via).toBeGreaterThan(0);
    }
    /* Info-Knopf öffnet die Methode */
    await page.locator('#host-pz .zinfo').click();
    await expect(page.locator('#host-pz .sheet')).toBeVisible();
    expect(await page.locator('#host-pz .sheet').innerText()).toContain('Pulszonen');
    await page.keyboard.press('Escape'); await settle(page, 350);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Schlafdauer aus: Karte immer sichtbar (auch leer), schaltet config/schlaf und den Chip auf Heute, umgekehrt ebenso; Tastatur', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);   /* leere Datenbank: keine Nacht */
    await go(page, 'koerper', { sub: 'schlaf' }); await settle(page, 900);
    await page.locator('#host-pz #fQuelleS > summary').click();   /* D3 K: die Karte liegt in der Faltzeile „Quelle und Datenstand“ (1 Tipp) */
    const box = page.locator('#host-pz #sdQuelle');
    await expect(box).toBeVisible();
    const radios = box.locator('[role=radio]');
    await expect(radios).toHaveCount(2);
    await expect(box.locator('[role=radiogroup]')).toHaveAttribute('aria-labelledby', 'sdqT');
    await expect(radios.nth(0)).toHaveAttribute('aria-checked', 'true');
    for (let i = 0; i < 2; i++) expect((await radios.nth(i).boundingBox()).height, 'Radio ' + i).toBeGreaterThanOrEqual(44);
    await radios.nth(1).click(); await settle(page, 500);
    await expect(radios.nth(1)).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(async () => (await (await BL.store('')).doc('config/schlaf').get()).data().dauer_quelle)).toBe('puls');
    /* umgekehrt: Umschalten über BL.sleepUi (Chip auf Heute / Einstellungen) aktualisiert die Karte */
    await page.evaluate(() => BL.sleepUi.toggleDauer()); await settle(page, 400);
    await expect(radios.nth(0)).toHaveAttribute('aria-checked', 'true');
    /* Tastatur: Pfeil rechts wählt und fokussiert „Puls“ */
    await radios.nth(0).focus(); await page.keyboard.press('ArrowRight'); await settle(page, 400);
    await expect(radios.nth(1)).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => BL.nav.root('pz').activeElement && BL.nav.root('pz').activeElement.getAttribute('data-dq'))).toBe('puls');
    await page.keyboard.press('ArrowLeft'); await settle(page, 400);
    await expect(radios.nth(0)).toHaveAttribute('aria-checked', 'true');
    /* gleiche Auswahl nochmals: keine Änderung, kein Fehler */
    await radios.nth(0).click(); await settle(page, 300);
    await expect(radios.nth(0)).toHaveAttribute('aria-checked', 'true');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Schlafdauer aus mit Beispieldaten: Chip auf Heute folgt der Karte', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await go(page, 'uebersicht'); await settle(page, 2500);
    const chip = page.locator('#host-ov [data-sleep-src]').first();
    if (await chip.count() === 0) test.skip(true, 'Beispieldaten ohne Schlaf-Kachel');
    const before = (await chip.innerText()).trim();
    await go(page, 'koerper', { sub: 'schlaf' }); await settle(page, 900);
    await page.locator('#host-pz #fQuelleS > summary').click();   /* D3 K: Faltzeile öffnen */
    await page.locator('#host-pz #sdQuelle [data-dq="puls"]').click(); await settle(page, 500);
    await go(page, 'uebersicht'); await settle(page, 1500);
    const after = (await page.locator('#host-ov [data-sleep-src]').first().innerText()).trim();
    expect(after).not.toBe(before);
    expect(after).toMatch(/Puls/);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('„+“ Körper: genau fünf Einträge; Injektion nur noch in Supps & Meds', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await go(page, 'koerper'); await settle(page, 1200);
    const items = await plusItems(page);
    expect(items, items.join(' | ')).toHaveLength(5);
    expect(items[0]).toContain('Blutdruck');
    expect(items.some((t) => /Check-in/.test(t))).toBe(true);
    expect(items.some((t) => /Körpermaße/.test(t))).toBe(true);
    expect(items.some((t) => /Messwert/.test(t))).toBe(true);
    expect(items.some((t) => /Schlafnacht|EEG/.test(t))).toBe(true);
    expect(items.some((t) => /Dosis|Injektion|Muse-Sitzung/.test(t))).toBe(false);
    const inSp = await page.evaluate(() => ({ k: BL.ui.ext.list('koerper:plus').map((e) => e.id), s: BL.ui.ext.list('supplements:plus').map((e) => e.id) }));
    expect(inSp.k).not.toContain('injektion'); expect(inSp.k).not.toContain('eeg');
    expect(inSp.s).toContain('injektion');
    /* Körpermaße aus dem „+“ landen im Maße-Reiter mit Formular */
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await page.locator('#host-pz .sheet .menu').getByRole('button', { name: /Körpermaße/ }).click();
    await settle(page, 1200);
    expect(await page.evaluate(() => BL.nav.current())).toBe('koerper');
    await expect(page.locator('#host-km .sheet #kmD')).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Dosisänderung: Zeile in Erholung und Suche öffnen das Dosis-Blatt im Reiter Erholung', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await go(page, 'koerper', { sub: 'schlaf' }); await settle(page, 600);
    await go(page, 'koerper', { sub: 'erholung', open: 'dosis' }); await settle(page, 700);
    await expect(page.locator('#host-pz .sheet #dDate')).toBeVisible();
    await expect(page.locator(SEG).first().locator('button[aria-pressed="true"]')).toHaveText('Erholung');
    await page.keyboard.press('Escape'); await settle(page, 350);
    /* Suche: „Dosisänderung“ (fester Eintrag) und „Pulszonen“/„puls“ (Reiter) */
    await go(page, 'uebersicht'); await settle(page, 400);
    await page.evaluate(() => BL.search.open()); await settle(page, 400);
    await page.keyboard.type('dosisänderung', { delay: 20 }); await settle(page, 500);
    const hit = page.locator('#bl-search [data-id^="a:fix:koerper:dosis"], #bl-search').first();
    const hits = await page.evaluate(async () => { const idx = await BL.search.index(); return idx.filter((e) => /Dosis|Pulszonen|Maße/.test(e.title)).map((e) => e.id + '|' + e.title + '|' + e.sub); });
    expect(hits.some((h) => h.startsWith('a:fix:koerper:dosis'))).toBe(true);
    expect(hits.some((h) => h.startsWith('r:koerper:zonen|Pulszonen|'))).toBe(true);
    expect(hits.some((h) => h.startsWith('r:koerper:masse|Maße|'))).toBe(true);
    await page.evaluate(async () => { const idx = await BL.search.index(); BL.search.run(idx.find((e) => e.id.startsWith('a:fix:koerper:dosis'))); });
    await settle(page, 900);
    await expect(page.locator('#host-pz .sheet #dDate')).toBeVisible();
    expect(await page.evaluate(async () => { const idx = await BL.search.index(); return idx.filter((e) => /einkauf/i.test(e.title) && e.id.startsWith('a:fix:')).length; })).toBe(0);   /* „Einkauf“ kommt als Slot aus B3 */
    void hit;
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('EEG: Zeile im Schlaf-Reiter ohne Nacht sichtbar, Tap öffnet die Nachterfassung; Zeilen Check-in und EEG tragen hub koerper', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    expect(await page.evaluate(() => ({ c: BL.nav.meta('checkin').hub, e: BL.nav.meta('eeg').hub, m: BL.nav.meta('koerpermasse').hub }))).toMatchObject({ c: 'koerper', e: 'koerper' });
    await go(page, 'koerper', { sub: 'schlaf' }); await settle(page, 1200);
    const row = page.locator('#host-pz #schlafExt [data-eeg-row]');
    await expect(row).toBeVisible();
    await expect(row).toContainText('EEG-Nacht');
    expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await row.click(); await settle(page, 1200);
    await page.waitForFunction(() => BL.nav.current() === 'eeg');
    await expect(page.locator('#host-eg .sheet')).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  for (const w of [320, 375]) {
    test(`Kein Querscroll bei ${w} px in allen vier Reitern mit allen Karten offen; Tippziele ≥ 44 px`, async ({ page }) => {
      test.setTimeout(150000);
      const errors = await openApp(page, { fixture: true });
      await page.setViewportSize({ width: w, height: 800 });
      await go(page, 'koerper'); await settle(page, 1200);
      for (const p of ['erholung', 'schlaf', 'masse', 'daten']) {
        await page.locator(`${SEG} button[data-panel-for="${p}"]`).first().click(); await settle(page, 700);
        await page.evaluate(() => BL.nav.root('pz').querySelectorAll('details').forEach((d) => { d.open = true; }));
        await settle(page, 500); await noScroll(page, `koerper/${p} ${w}`);
        const bad = await page.evaluate(() => {
          const out = [];
          const r = BL.nav.root('pz');
          r.querySelectorAll('.seg.full button, summary, #sdQuelle button, .zinfo').forEach((el) => {
            if (!el.getClientRects().length) return;
            const b = el.getBoundingClientRect(); const ex = el.classList.contains('info') ? 24 : 0;
            if (b.height + ex < 43.5) out.push(el.tagName + '.' + el.className + ' ' + Math.round(b.height));
          });
          return out;
        });
        expect(bad, `Tippziele ${p} ${w}`).toEqual([]);
      }
      expect(errors, 'Konsolenfehler').toEqual([]);
    });
  }
});
