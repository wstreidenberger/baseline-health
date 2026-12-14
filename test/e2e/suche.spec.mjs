/* Plan 1.7, Paket A2: Suche (BL.search, src/core/63-search.js). Die Lupe in der App-Bar kommt aus Paket A1; hier wird das Overlay über BL.search.open() geöffnet.
   Synthetische Daten (Beispiel-Export), nie echte. Bilder: test-results/a2/. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const OUT = path.join(path.resolve(import.meta.dirname, '../..'), 'test-results/a2');
fs.mkdirSync(OUT, { recursive: true });
const settle = (page, ms = 400) => page.waitForTimeout(ms);
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const S = (page) => page.locator('#bl-search');
const rows = (page) => S(page).locator('.bls-row');

async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.search);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await settle(page, 900);
  return errors;
}
async function search(page, q) {
  if (!(await S(page).count())) await page.evaluate(() => BL.search.open());
  await expect(S(page)).toBeVisible();
  await S(page).locator('.bls-in').fill(q);
  await settle(page, 350);
}
const texts = (page) => rows(page).evaluateAll((n) => n.map((b) => [b.querySelector('b').textContent, (b.querySelector('small') || {}).textContent || '']));
const groupsOf = (page) => S(page).locator('.bls-g').allInnerTexts();

test.describe('Suche (A2)', () => {
  test('Öffnen per API und „/“, Escape, Abbrechen, Zurück-Taste, Fokusrückgabe, inert, ohne Eingabe: Hinweis und Coach-Zeile', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { const b = document.createElement('button'); b.id = 'opener'; b.textContent = 'o'; document.body.appendChild(b); b.focus(); });
    await page.evaluate(() => BL.search.open());
    await expect(S(page)).toBeVisible();
    await expect(S(page)).toHaveAttribute('role', 'dialog');
    await expect(S(page)).toHaveAttribute('aria-modal', 'true');
    await expect(S(page).locator('h2')).toHaveText('Suche');
    await expect(S(page).locator('.bls-in')).toBeFocused();
    await expect(S(page).locator('.bls-in')).toHaveAttribute('aria-label', /suchen/);
    await expect(S(page).locator('.bls-in')).toHaveAttribute('placeholder', 'Suchen …');
    await expect(S(page).locator('.bls-hint')).toContainText('nicht in deinen Daten');
    expect(await texts(page)).toEqual([['Frag den Coach', 'Öffnet den Chat mit deiner Frage']]);
    expect(await page.evaluate(() => ['app', 'dock'].every((id) => document.getElementById(id).inert))).toBe(true);
    await page.screenshot({ path: path.join(OUT, 'suche-leer-375.png') });
    await page.keyboard.press('Escape');
    await expect(S(page)).toHaveCount(0);
    await expect(page.locator('#opener')).toBeFocused();
    expect(await page.evaluate(() => ['app', 'dock'].some((id) => document.getElementById(id).inert))).toBe(false);
    /* „/“ öffnet, im Eingabefeld nicht */
    await page.keyboard.press('/');
    await expect(S(page)).toBeVisible();
    await S(page).locator('.bls-x').click();
    await expect(S(page)).toHaveCount(0);
    await page.evaluate(() => { const i = document.createElement('input'); i.id = 'tin'; document.body.appendChild(i); i.focus(); });
    await page.keyboard.press('/');
    await expect(S(page)).toHaveCount(0);
    await expect(page.locator('#tin')).toHaveValue('/');
    /* Zurück-Taste (BL.emit("back")) schließt und gilt als behandelt */
    await page.evaluate(() => BL.search.open());
    const handled = await page.evaluate(() => { const ev = { handled: false }; BL.emit('back', ev); return ev.handled; });
    expect(handled).toBe(true);
    await expect(S(page)).toHaveCount(0);
    /* Hintergrund-Tipp schließt */
    await page.evaluate(() => BL.search.open());
    await S(page).click({ position: { x: 3, y: 600 } });
    await expect(S(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Szenario „tief“: Reiter Schlaf, Einstellungen Schlaf & Erholung, Aktion Schlafnacht (Muse), Coach-Zeile zuletzt', async ({ page }) => {
    const errors = await openApp(page);
    await search(page, 'tief');
    const t = await texts(page);
    const titles = t.map((x) => x[0]);
    expect(t).toContainEqual(['Schlaf', 'Körper']);
    expect(titles).toContain('Schlaf & Erholung');
    expect(titles.some((x) => /Schlafnacht \(Muse\)/.test(x))).toBe(true);
    expect(titles[titles.length - 1]).toMatch(/^Frag den Coach: „tief“$/);
    const gs = (await groupsOf(page)).map((x) => x.toLowerCase());
    expect(gs).toEqual(['bereiche', 'einstellungen', 'aktionen', 'coach']);
    await expect(S(page).locator('.bls-live')).toContainText('Treffer');
    await page.screenshot({ path: path.join(OUT, 'suche-tief-375.png') });
    expect(errors).toEqual([]);
  });

  test('Szenarien export, version, puls, einnahme, Umlaute', async ({ page }) => {
    await openApp(page);
    await search(page, 'export');
    let t = (await texts(page)).map((x) => x[0]);
    expect(t).toContain('Sicherung & Import'); expect(t).not.toContain('Daten & Sicherung');   /* 1.9 (F-4): Export gehört nur noch zu „Sicherung & Import“ */
    await search(page, 'version');
    t = (await texts(page)).map((x) => x[0]);
    expect(t).toContain('Über Baseline');
    await search(page, 'puls');
    t = (await texts(page)).map((x) => x[0]);
    expect(t).toContain('Pulszonen'); expect(t).toContain('Schlaf & Erholung');
    for (const q of ['einnahme', 'medikamente', 'supplements', 'supps']) {
      await search(page, q);
      t = (await texts(page)).map((x) => x[0]);
      expect(t.some((x) => /Supplements|Supps & Meds/.test(x)), q).toBe(true);
    }
    await search(page, 'einnahme');
    expect((await texts(page)).map((x) => x[0])).toContain('Auto-Füllen');
    await search(page, 'ernahrung');   /* ohne Umlaut */
    expect((await texts(page)).map((x) => x[0])).toContain('Ernährung');
  });

  test('Navigation per Enter und Pfeiltasten, Klick auf Treffer, Fokus und aria-activedescendant', async ({ page }) => {
    await openApp(page);
    await search(page, 'sicherung');
    const inp = S(page).locator('.bls-in');
    await expect(inp).not.toHaveAttribute('aria-activedescendant', /./);
    await page.keyboard.press('ArrowDown');
    const first = await inp.getAttribute('aria-activedescendant');
    expect(first).toBe('bls-o0');
    await expect(S(page).locator('#bls-o0')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    expect(await inp.getAttribute('aria-activedescendant')).toBe('bls-o1');
    await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp');
    await expect(inp).not.toHaveAttribute('aria-activedescendant', /./);
    /* Enter ohne Markierung: erster Treffer */
    const firstTitle = (await texts(page))[0][0];
    await page.keyboard.press('Enter');
    await expect(S(page)).toHaveCount(0);
    await settle(page, 400);
    expect(await page.evaluate(() => BL.nav.current())).not.toBe('uebersicht');
    expect(firstTitle.length).toBeGreaterThan(0);
    /* Klick auf Einstellungsseite */
    await go(page, 'uebersicht'); await settle(page, 300);
    await search(page, 'daten sicherung');
    await rows(page).filter({ hasText: 'Daten & Sicherung' }).first().click();
    await page.waitForFunction(() => BL.nav.current() === 'einstellungen' && BL.nav.currentSub() === 'daten');
    await expect(page.locator('#host-st #stTitle')).toHaveText('Daten & Sicherung');
    /* Zuletzt benutzt */
    await page.evaluate(() => BL.search.open());
    expect((await texts(page))[0][0]).toBe('Daten & Sicherung');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('bl.suche.zuletzt')))).toContain('s:daten');
  });

  test('Reiter-Treffer wechselt in den Reiter; Aktion öffnet das „+“-Blatt (fest) bzw. führt den Eintrag aus (Erweiterung)', async ({ page }) => {
    const errors = await openApp(page);
    await search(page, 'zonen');
    await rows(page).filter({ hasText: 'Pulszonen' }).first().click();
    await page.waitForFunction(() => BL.nav.current() === 'koerper');
    await settle(page, 500);
    /* 1.9: Zonen sind eine Karte im Reiter Erholung; der Treffer „Pulszonen · Körper“ öffnet Erholung mit offener Karte */
    expect(await page.evaluate(() => { const r = BL.nav.root('pz'); const b = r.querySelector('[data-panel-for="erholung"]'); return b && b.getAttribute('aria-pressed'); })).toBe('true');
    expect(await page.evaluate(() => BL.nav.root('pz').getElementById('zonenCard').open)).toBe(true);
    /* feste Aktion: Dosisänderung -> Körper, Dosis-Blatt im Reiter Erholung (1.9) */
    await go(page, 'uebersicht'); await settle(page, 300);
    await search(page, 'dosisänderung');
    await rows(page).filter({ hasText: 'Dosisänderung' }).first().click();
    await page.waitForFunction(() => BL.nav.current() === 'koerper');
    await expect(page.locator('#host-pz .sheet #dDate')).toBeVisible();
    await page.keyboard.press('Escape');
    /* Erweiterung: Check-in -> Bereich checkin */
    await go(page, 'uebersicht'); await settle(page, 300);
    await search(page, 'check-in');
    await rows(page).filter({ hasText: 'Check-in' }).first().click();
    await page.waitForFunction(() => BL.nav.current() === 'checkin');
    expect(errors).toEqual([]);
  });

  test('Coach-Zeile: Frage geht als prompt an den Coach; Anfrage wird nie als HTML eingefügt', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => { window.__views = []; BL.on('view', (t, o) => window.__views.push([t, o && o.prompt])); });
    await search(page, '<img src=x onerror=window.__x=1> schlaf besser');
    await expect(S(page).locator('img')).toHaveCount(0);
    expect(await page.evaluate(() => window.__x)).toBeUndefined();
    await rows(page).last().click();
    await page.waitForFunction(() => BL.nav.current() === 'coach');
    expect(await page.evaluate(() => window.__views.filter((v) => v[0] === 'coach').pop()[1])).toBe('<img src=x onerror=window.__x=1> schlaf besser');
  });

  test('ausgeblendete Module fehlen im Index; keine zweite Bereichs-Aktion in irgendeinem Bereich', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(async () => { await BL.config.save({ modules: { blutwerte: { visible: false } } }); });
    await search(page, 'blutwerte');
    const t = (await texts(page)).map((x) => x[0]);
    expect(t.filter((x) => /^Blutwerte$|Wert eintragen|Befund per Coach/.test(x))).toEqual([]);
    await page.keyboard.press('Escape');
    await page.evaluate(async () => { await BL.config.save({ modules: { blutwerte: { visible: true } } }); });
    const toks = ['uebersicht', 'ziele', 'koerper', 'abruf', 'training', 'ernaehrung', 'supplements', 'blutwerte', 'coach', 'fotos', 'einstellungen', 'import', 'profil', 'checkin',
      'eeg', 'koerpermasse', 'longevity', 'report', 'experimente', 'baselinecheck', 'einrichtung', 'ernaehrungsprofil'];
    const bad = [];
    for (const tk of toks) {
      await go(page, tk); await settle(page, 250);
      const n = await page.evaluate(() => { const p = BL.nav.currentPane(); return [p, BL.ui.barState(p).actions.length]; });
      if (n[1] > 1) bad.push(`${tk}/${n[0]}: ${n[1]}`);
    }
    expect(bad, 'Bereiche mit mehr als einer Aktion').toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Sperre: Suche öffnet nicht bei gesperrter App und schließt beim Sperren', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => BL.search.open());
    await expect(S(page)).toBeVisible();
    await page.evaluate(() => BL.emit('lock', { locked: true }));
    await expect(S(page)).toHaveCount(0);
    await page.evaluate(() => { BL.lock = Object.assign({}, BL.lock, { isLocked: () => true }); BL.search.open(); });
    await expect(S(page)).toHaveCount(0);
  });

  for (const w of [375, 320]) {
    test(`Barrierefreiheit ${w} px: Zeilen und Knopf >= 44 px, kein Querscroll, Kontrast >= 4,5:1, Tab-Zyklus Feld > Abbrechen`, async ({ page }) => {
      await openApp(page, { size: [w, 800] });
      await search(page, 'schlaf');
      const m = await page.evaluate(() => {
        const el = document.getElementById('bl-search'), bad = [];
        el.querySelectorAll('.bls-row,.bls-x,.bls-in').forEach((b) => { const r = b.getBoundingClientRect(); if (r.height < 43.5 || r.width < 43.5) bad.push(b.className + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); });
        const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
        const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const bg = rgb(getComputedStyle(el.querySelector('.bls-box')).backgroundColor);
        const low = [];
        el.querySelectorAll('.bls-t b,.bls-t small,.bls-g,.bls-hint,.bls-x,h2').forEach((n) => {
          const c = rgb(getComputedStyle(n).color), a = [lum(c), lum(bg)].sort((x, y) => y - x), ratio = (a[0] + 0.05) / (a[1] + 0.05);
          if (ratio < 4.5) low.push(n.className + ' ' + ratio.toFixed(2));
        });
        return { bad, low, sw: document.documentElement.scrollWidth, iw: window.innerWidth, boxW: el.querySelector('.bls-box').getBoundingClientRect().width };
      });
      expect(m.bad, 'Tippflächen').toEqual([]);
      expect(m.low, 'Kontrast').toEqual([]);
      expect(m.sw).toBeLessThanOrEqual(m.iw);
      expect(m.boxW).toBeLessThanOrEqual(w);
      await page.screenshot({ path: path.join(OUT, `suche-schlaf-${w}.png`) });
      /* Tab-Reihenfolge (F-7b): Feld, Abbrechen, dann zurück zum Feld. Treffer sind Optionen der Listbox (tabindex -1) und kommen per Pfeiltasten (aria-activedescendant). */
      await S(page).locator('.bls-in').focus();
      const order = [];
      for (let i = 0; i < 3; i++) { await page.keyboard.press('Tab'); order.push(await page.evaluate(() => document.activeElement.className.split(' ')[0])); }
      expect(order).toEqual(['bls-x', 'bls-in', 'bls-x']);
      expect(await rows(page).evaluateAll((n) => n.every((b) => b.getAttribute('tabindex') === '-1' && b.getAttribute('role') === 'option'))).toBe(true);
    });
  }

  test('Englisch: Titel, Platzhalter, Gruppen und Synonyme', async ({ browser }) => {
    const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 375, height: 812 }, timezoneId: 'Europe/Berlin' });
    const page = await ctx.newPage();
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.search);
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); await BL.backup.markStarted(); BL.nav.go('uebersicht'); });
    await settle(page, 900);
    await page.evaluate(() => BL.search.open());
    await expect(S(page).locator('h2')).toHaveText('Search');
    await expect(S(page).locator('.bls-in')).toHaveAttribute('placeholder', 'Search …');
    await expect(S(page).locator('.bls-in')).toHaveAttribute('aria-label', /Search an area/);
    await S(page).locator('.bls-in').fill('deep');
    await settle(page, 400);
    const t = await texts(page);
    expect(t.map((x) => x[0])).toEqual(expect.arrayContaining(['Sleep & recovery']));
    expect((await groupsOf(page)).map((x) => x.toLowerCase())).toContain('settings');
    await ctx.close();
  });
});

test.describe('Suche: Einstiege aus App-Bar und Mehr (A1/A4 + A2 zusammen)', () => {
  test('Lupe und Mehr-Suchzeile öffnen leer, „/“ öffnet einmal, Escape gibt den Fokus an die Lupe zurück', async ({ page }) => {
    const errors = await openApp(page);
    await page.locator('#ab-suche').click();
    await expect(S(page)).toBeVisible();
    await expect(S(page).locator('.bls-in')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(S(page)).toBeHidden();
    await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('ab-suche');
    /* „/“: beide Tastenkürzel (App-Bar und Suche) dürfen das Feld nicht verfälschen */
    await page.evaluate(() => document.body.focus());
    await page.keyboard.press('/');
    await expect(S(page)).toBeVisible();
    await expect(S(page).locator('.bls-in')).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(S(page)).toBeHidden();
    /* Mehr: Suchzeile */
    await go(page, 'profil');
    await settle(page, 500);
    const zeile = page.locator('#host-pr').locator('#pSuche');
    await expect(zeile).toBeVisible();
    await zeile.click();
    await expect(S(page)).toBeVisible();
    await expect(S(page).locator('.bls-in')).toHaveValue('');
    await S(page).locator('.bls-in').fill('schlaf');
    await settle(page, 350);
    expect(await rows(page).count()).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });

  /* 1.8, P3: Haut & Pflege in der Suche */
  for (const w of [375, 320]) {
    test(`Haut & Pflege ${w} px: „eincremen“ findet den Bereich ungekürzt; „routine“ führt in den Reiter; Aktionen vorhanden`, async ({ page }) => {
      const errors = await openApp(page, { size: [w, 812] });
      await search(page, 'eincremen');
      const t = await texts(page);
      expect(t.map((x) => x[0])).toContain('Haut & Pflege');
      const row = rows(page).filter({ hasText: 'Haut & Pflege' }).first();
      const m = await row.evaluate((el) => { const b = el.querySelector('b'); const r = el.getBoundingClientRect(); return { cut: b.scrollWidth > b.clientWidth + 1, right: r.right, iw: innerWidth, sc: document.documentElement.scrollWidth, h: r.height }; });
      expect(m.cut, 'Titel abgeschnitten').toBe(false); expect(m.right).toBeLessThanOrEqual(m.iw + 0.5); expect(m.sc).toBeLessThanOrEqual(m.iw); expect(m.h).toBeGreaterThanOrEqual(43.5);
      if (process.env.BL_SHOTS) { const dir = path.join(path.resolve(import.meta.dirname, '../..'), 'docs/integration-1.8/img'); fs.mkdirSync(dir, { recursive: true }); await page.screenshot({ path: path.join(dir, `p3-suche-${w}.png`) }); }
      await search(page, 'routine');
      const t2 = await texts(page);
      expect(t2).toContainEqual(['Routinen', 'Haut & Pflege']);
      await search(page, 'pflegeprodukt');
      expect((await texts(page)).map((x) => x[0])).toContain('Pflegeprodukt anlegen');
      await search(page, 'routine');
      await rows(page).filter({ hasText: 'Haut & Pflege' }).filter({ hasText: 'Routinen' }).first().click();
      await expect(S(page)).toHaveCount(0);
      await page.waitForFunction(() => BL.nav.current() === 'pflege' && BL.nav.currentSub() === 'routinen');
      expect(errors).toEqual([]);
    });
  }
});
