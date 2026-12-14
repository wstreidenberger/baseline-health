/* Behebung 1.8.0, Reste aus der Nachprüfung 1.7.0 (NP-1 bis NP-4). Synthetische Daten (Beispiel-Export), kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const settle = (page, ms = 300) => page.waitForTimeout(ms);
const go = (page, tok) => page.evaluate((t) => BL.nav.go(t), tok);

async function openApp(page, { size = 375, lang = 'de' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.setViewportSize({ width: size, height: 812 });
  await page.addInitScript((l) => { try { localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.search && BL.i18n && BL.i18n.isReady());
  await loadFixture(page, { reload: false });
  await page.evaluate(async (lang) => {
    await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ }
    await (await BL.store('')).doc('sp_items/mag').set({ name: 'Magnesium', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1' });
    const mods = Object.keys(BL.config.get().modules), patch = {};
    mods.forEach((k) => { patch[k] = { visible: true }; });
    await BL.config.save({ modules: patch });
  }, lang);
  await settle(page, 600);
  return errors;
}

/** Titel der App-Bar: kein Wort über mehrere Zeilen, kein Querscroll, Lupe und Mehr-Knopf 44 x 44 px im Fenster */
const titleCheck = (page) => page.evaluate(() => {
  const h = document.getElementById('brand'), out = { text: h.textContent, broken: [], clip: h.classList.contains('fit-clip') };
  const walker = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const re = /\S+/g; let m;
    while ((m = re.exec(n.data))) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const tops = new Set([...r.getClientRects()].map((q) => Math.round(q.top)));
      if (tops.size > 1) out.broken.push(m[0]);
    }
  }
  out.sw = document.documentElement.scrollWidth; out.iw = window.innerWidth;
  out.hOver = h.scrollWidth - h.clientWidth;
  const btn = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right) }; };
  out.btns = [...document.querySelectorAll('.appbar .ab-btn, .appbar .ab-profil')].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), l: Math.round(b.left) }; });
  return out;
});

test.describe('NP-1: Titel der App-Bar bricht nur an Wortgrenzen', () => {
  for (const lang of ['de', 'en']) {
    for (const size of [320, 360, 375]) {
      test(`${lang} ${size} px: alle Bereiche`, async ({ page }) => {
        test.setTimeout(150000);
        const errors = await openApp(page, { size, lang });
        const toks = await page.evaluate(() => Object.keys(BL.config.get().modules).concat(['profil', 'abruf']));
        const bad = [];
        for (const t of toks) {
          await go(page, t); await settle(page, 250);
          const r = await titleCheck(page);
          if (r.broken.length) bad.push(t + ' Wortbruch: ' + r.broken.join(','));
          if (r.sw > r.iw) bad.push(t + ' Querscroll ' + r.sw + '>' + r.iw);
          /* Toleranz 6 px: der Marker (.mark) hat 0,12 em Innenabstand mit gleichem negativem Außenabstand und ragt dadurch bis 0,24 em über die Box, ohne Text zu verdecken */
          if (r.hOver > 6 && !r.clip) bad.push(t + ' Titel läuft über ohne Ellipse');
          if (r.btns.length < 2) bad.push(t + ' Lupe/Mehr fehlt');
          r.btns.forEach((b) => { if (b.w < 44 || b.h < 44 || b.r > size || b.l < 0) bad.push(t + ' Knopf ' + JSON.stringify(b)); });
        }
        expect(bad, bad.join('\n')).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  }
  test('Beispiele aus der Nachprüfung: „Geräte & Gesundheitsdaten“ (de 320), „Ernährung“ (de 375 mit Kontextzeile), „Haut & Pflege“', async ({ page }) => {
    const errors = await openApp(page, { size: 320 });
    for (const t of ['abruf', 'pflege', 'ernaehrung']) {
      await go(page, t); await settle(page, 300);
      const r = await titleCheck(page);
      expect(r.broken, t + ' ' + r.text).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
});

test.describe('NP-2: Suche entfernt aria-activedescendant beim Weitertippen', () => {
  test('„schlaf“, Pfeil runter, weitertippen: Attribut weg, kein Verweis ins Leere', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => BL.search.open());
    const inp = page.locator('#bl-search .bls-in');
    await inp.fill('schlaf'); await settle(page, 350);
    await inp.press('ArrowDown'); await inp.press('ArrowDown');
    expect(await inp.getAttribute('aria-activedescendant')).toMatch(/^bls-o\d+$/);
    await inp.pressSequentially(' z'); await settle(page, 350);
    const ad = await inp.getAttribute('aria-activedescendant');
    expect(ad).toBeNull();
    expect(errors).toEqual([]);
  });
});

test.describe('NP-3: Englisches Dock kürzt „Blood work“ nicht', () => {
  for (const size of [320, 360]) {
    test(`en ${size} px: Blutwerte im Dock heißt „Labs“, aria-label voll; de bleibt „Blutwerte“`, async ({ page }) => {
      const errors = await openApp(page, { size, lang: 'en' });
      await page.evaluate(async () => { await BL.config.save({ dock: ['ernaehrung', 'supplements', 'blutwerte'] }); });
      await settle(page, 500);
      const dock = await page.evaluate(() => [...document.querySelectorAll('nav [role=tab], nav .tab, #dock button')].filter((e) => e.getClientRects().length).map((e) => ({ t: e.textContent.trim(), a: e.getAttribute('aria-label'), over: e.scrollWidth - e.clientWidth })));
      const labs = dock.find((d) => /labs/i.test(d.t));
      expect(labs, JSON.stringify(dock)).toBeTruthy();
      expect(labs.a).toBe('Blood work');
      dock.forEach((d) => expect(d.over, JSON.stringify(d)).toBeLessThanOrEqual(1));
      expect(errors).toEqual([]);
    });
  }
  test('de 320 px: Blutwerte im Dock passt ungekürzt', async ({ page }) => {
    const errors = await openApp(page, { size: 320 });
    await page.evaluate(async () => { await BL.config.save({ dock: ['ernaehrung', 'supplements', 'blutwerte'] }); });
    await settle(page, 500);
    const dock = await page.evaluate(() => [...document.querySelectorAll('nav [role=tab], nav .tab, #dock button')].filter((e) => e.getClientRects().length).map((e) => ({ t: e.textContent.trim(), over: e.scrollWidth - e.clientWidth })));
    expect(dock.some((d) => d.t === 'Blutwerte'), JSON.stringify(dock)).toBe(true);
    dock.forEach((d) => expect(d.over, JSON.stringify(d)).toBeLessThanOrEqual(1));
    expect(errors).toEqual([]);
  });
});

test.describe('NP-4: Reste des alten Bereichsnamens', () => {
  test('aria-label der Reiter-Gruppe in Supps & Meds, Standardname und eigener Name (de)', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'supplements'); await settle(page, 500);
    const lab = () => page.evaluate(() => BL.nav.root('sp').querySelector('.seg').getAttribute('aria-label'));
    expect(await lab()).toBe('Supps & Meds');
    await page.evaluate(async () => { await BL.config.save({ modules: { supplements: { label: 'Pillen' } } }); });
    await settle(page, 300);
    expect(await lab()).toBe('Pillen');
    expect(errors).toEqual([]);
  });

  test('Werkzeugfehler an den Coach nennt den Bereichsnamen (de)', async ({ page }) => {
    const errors = await openApp(page);
    const err = () => page.evaluate(async () => { try { await BL.intake.log({ zeit: 'Morgens', items: ['GibtEsNichtXYZ'] }); return 'kein Fehler'; } catch (e) { return String((e && e.message) || e); } });
    expect(await err()).toContain('nicht in Supps & Meds gefunden');
    await page.evaluate(async () => { await BL.config.save({ modules: { supplements: { label: 'Pillen' } } }); });
    expect(await err()).toContain('nicht in Pillen gefunden');
    expect(errors).toEqual([]);
  });

  test('Werkzeugfehler an den Coach nennt den Bereichsnamen (en)', async ({ page }) => {
    const errors = await openApp(page, { lang: 'en' });
    const m = await page.evaluate(async () => { try { await BL.intake.log({ zeit: 'Morgens', items: ['GibtEsNichtXYZ'] }); return 'kein Fehler'; } catch (e) { return String((e && e.message) || e); } });
    expect(m).toContain('not found in Supps & Meds');
    expect(m).not.toMatch(/your supplements/i);
    expect(errors).toEqual([]);
  });

  test('Ernährung: Nährstoff-Check-Text und Coach-Systemprompt ohne alte Namen', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(async () => {
      await BL.config.save({ modules: { supplements: { label: 'Pillen' }, blutwerte: { label: 'Labor' } } });
      return { fehlt: BL.t('er.supp.fehlt', { name: BL.nav.labelOf('supplements') }), areas: ['training', 'ernaehrung', 'supplements', 'blutwerte', 'koerper'].map((k) => BL.nav.labelOf(k)) };
    });
    expect(r.fehlt).toBe('nicht in Pillen gefunden');
    expect(r.areas).toContain('Labor');
    expect(r.areas).toContain('Pillen');
    const src = await page.evaluate(() => fetch('/index.html').then((x) => x.text()));
    expect(src).not.toContain('(Training, Ernährung, Supplements, Blutwerte, Körper & Schlaf, Roadmap)');
    expect(src).not.toContain('"nicht in Supplements gefunden"');
    expect(errors).toEqual([]);
  });

  test('Datenstand auf Heute nennt „Körper“ statt „Körper & Schlaf“; eigener Name gilt', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'uebersicht');
    const src = page.locator('#host-ov #sources');
    await expect(src).toContainText('Supps & Meds', { timeout: 15000 });
    const t1 = await src.innerText();
    expect(t1).not.toContain('Körper & Schlaf');
    expect(t1).toContain('Körper');
    await page.evaluate(async () => { await BL.config.save({ modules: { blutwerte: { label: 'Labor' } } }); });
    await expect(src).toContainText('Labor', { timeout: 15000 });
    expect(errors).toEqual([]);
  });
});
