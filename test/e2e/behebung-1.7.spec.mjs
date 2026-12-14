/* Behebung 1.7.0 (docs/TESTREPORT.md „Abnahme 1.7.0“ -> „Behebung 1.7.0“): je Befund ein Test.
   F-1 Name Supps & Meds (Heute, Datenstand), F-2 Suche und Sperre, F-5/F-6/F-7 Suche, F-8 Tages-Blatt (Fokus, Escape), F-9 Rahmen der Chip-Karte,
   F-10 Fingerabdruck und kein spätes Neuzeichnen, F-11 Speichern ohne Änderung, F-13 Reihenfolge und Symbole, F-14 Namen, F-15 Hinweistext, Dock bei 320 px.
   Synthetische Daten (Beispiel-Export bzw. wenige Einträge), feste Uhr wo nötig, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-04T12:00:00+01:00';
const ITEMS = [
  { id: 'mag', name: 'Magnesium-Kombi', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'], dosierung: '2 Kapseln' },
  { id: 'd3', name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Tropfen' },
  { id: 'rx', name: 'Testmittel', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Sleep'] }
];
const settle = (page, ms = 400) => page.waitForTimeout(ms);
const S = (page) => page.locator('#bl-search');
const rows = (page) => S(page).locator('.bls-row');
const titles = (page) => rows(page).evaluateAll((n) => n.map((b) => b.querySelector('b').textContent));
const ov = (page) => page.locator('#host-ov');
const card = (page) => ov(page).locator('[data-ext="einnahme"]');
const chip = (page, z) => card(page).locator('.pk-chip[data-zeit="' + z + '"]');
const sheet = (page) => ov(page).locator('.sheet[role="dialog"]');

function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  return errors;
}
async function openFixture(page, o = {}) {
  const errors = watch(page);
  if (o.size) await page.setViewportSize({ width: o.size, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.search);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await page.waitForFunction(() => { const r = BL.nav.root('ov'); const s = r && r.getElementById('stand'); return s && s.textContent && !/lädt/.test(s.textContent); }, null, { timeout: 15000 });
  await settle(page, 600);
  return errors;
}
async function openItems(page, size) {
  const errors = watch(page);
  await page.clock.setFixedTime(new Date(NOW));
  if (size) await page.setViewportSize({ width: size, height: 800 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.autofill && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async (items) => {
    const s = await BL.store('');
    for (const it of items) { const { id, ...rest } = it; await s.doc('sp_items/' + id).set(rest); }
    await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } await BL.autofill.load(); BL.autofill.quiet = false;
  }, ITEMS);
  await page.evaluate(() => { BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
  await expect(card(page)).toBeVisible({ timeout: 10000 });
  return errors;
}

test.describe('Behebung 1.7.0: Name, Sperre, Fingerabdruck', () => {
  test('F-1 Kachel und Datenstand auf Heute zeigen den Modulnamen (eigener Name hat Vorrang)', async ({ page }) => {
    const errors = await openFixture(page);
    const r = ov(page);
    await expect(r.locator('#h-supp')).toHaveText('Supps & Meds');
    await expect(r.locator('#sources')).toContainText('Supps & Meds');
    expect(await r.locator('#sources').innerText()).not.toMatch(/Supplements/i);
    await page.evaluate(() => BL.config.save({ modules: { supplements: { label: 'Pillen' } } }));
    await settle(page, 500);
    await expect(r.locator('#h-supp')).toHaveText('Pillen');
    await expect(r.locator('#sources')).toContainText('Pillen');
    expect(errors).toEqual([]);
  });

  test('F-1 Auto-Füllen-Meldung nennt „Supps & Meds“ (Namensräume aller Sprachen)', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.i18n && BL.i18n.isReady());
    expect(await page.evaluate(() => BL.t('auto.bereich.sp'))).toBe('Supps & Meds');
    expect(await page.evaluate(() => BL.nav.labelOf('supplements'))).toBe('Supps & Meds');
  });

  test('F-2 Suche offen, dann sperren: App, Dock und Mini-Leiste bleiben inert und aria-hidden; entsperren stellt den Zustand wie vorher her', async ({ page }) => {
    const errors = await openFixture(page);
    await page.evaluate(async () => {
      const r = await BL.lock.setPin('4821'); if (!r.ok) throw new Error('setPin');
      const e = await BL.lock.enable({ methode: 'pin' }); if (!e.ok) throw new Error('enable');
    });
    const state = () => page.evaluate(() => ['app', 'dock', 'minibar'].filter((id) => document.getElementById(id)).map((id) => { const n = document.getElementById(id); return [id, n.inert, n.getAttribute('aria-hidden')]; }));
    const before = await state();
    expect(before.length).toBeGreaterThanOrEqual(2);
    expect(before.every((x) => x[1] === false && x[2] === null)).toBe(true);
    await page.evaluate(() => BL.search.open());
    await expect(S(page)).toBeVisible();
    expect((await state()).every((x) => x[1] === true && x[2] === 'true')).toBe(true);
    await page.evaluate(() => { BL.lock.lock({ noPrompt: true }); });
    await expect(page.locator('#bl-lock')).toBeVisible();
    await expect(S(page)).toHaveCount(0);
    expect(await state(), 'hinter der Sperre').toEqual(before.map((x) => [x[0], true, 'true']));
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
    await page.evaluate(() => BL.lock.unlock());
    await expect(page.locator('#bl-lock')).toHaveCount(0);
    expect(await state(), 'nach dem Entsperren').toEqual(before);
    /* ohne Sperre setzt und löscht die Suche weiterhin ihre eigenen Attribute */
    await page.evaluate(() => BL.search.open());
    expect((await state()).every((x) => x[1] === true)).toBe(true);
    await page.keyboard.press('Escape');
    expect(await state()).toEqual(before);
    expect(errors).toEqual([]);
  });

  test('F-10 fingerprint: gleich bei anderer Schlüsselreihenfolge (rekursiv), erstellt zählt nicht, Reihenfolge von Listen schon', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.snapshot && BL.snapshot.fingerprint);
    const r = await page.evaluate(() => {
      const f = BL.snapshot.fingerprint;
      const a = { erstellt: '2026-11-08T10:00:00Z', supplements: { x: 1, y: [{ p: 1, q: 2 }] }, blut: { a: 1 }, heute: { h: 1 }, training: { t: 1 } };
      const b = { training: { t: 1 }, heute: { h: 1 }, erstellt: '2026-11-08T11:00:00Z', blut: { a: 1 }, supplements: { y: [{ q: 2, p: 1 }], x: 1 } };
      const c = { training: { t: 1 }, heute: { h: 1 }, blut: { a: 1 }, supplements: { y: [{ q: 3, p: 1 }], x: 1 } };
      const d1 = { l: [1, 2] }, d2 = { l: [2, 1] };
      return { same: f(a) === f(b), diffContent: f(a) !== f(c), diffList: f(d1) !== f(d2), empty: f(null) };
    });
    expect(r).toEqual({ same: true, diffContent: true, diffList: true, empty: '' });
  });

  test('F-10/F-16 nach dem Start kein Neuzeichnen von Heute und kein Snapshot-Schreiben zwischen 2 und 4 s, wenn sich nichts geändert hat', async ({ page }) => {
    test.setTimeout(120000);
    await openFixture(page);
    await settle(page, 3500);
    /* typischer Start: Snapshot älter als 10 min (Ansicht Heute baut neu), Inhalt unverändert */
    await page.evaluate(async () => {
      const db = await BL.store(''); const d = await db.doc('snapshot/aktuell').get(); const x = d.data();
      x.erstellt = new Date(Date.now() - 30 * 60e3).toISOString(); await db.doc('snapshot/aktuell').set(x);
    });
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.nav.root && BL.nav.root('ov') && BL.nav.root('ov').getElementById('extRows') && BL.snapshot);
    await page.evaluate(() => {
      window.__w = { snap: [], dom: [] };
      BL.on('snapshot', () => window.__w.snap.push(Math.round(performance.now())));
      const r = BL.nav.root('ov');
      for (const id of ['extRows', 'doors', 'signals']) {
        const n = r.getElementById(id); if (!n) continue;
        new MutationObserver(() => window.__w.dom.push([id, Math.round(performance.now())])).observe(n, { childList: true, subtree: true });
      }
    });
    await settle(page, 5200);
    const w = await page.evaluate(() => window.__w);
    const inWin = (t) => t >= 2000 && t <= 4000;
    expect(w.snap.filter(inWin), 'Snapshot geschrieben zwischen 2 und 4 s (' + JSON.stringify(w.snap) + ')').toEqual([]);
    expect(w.dom.filter((x) => inWin(x[1])), 'Heute neu gezeichnet zwischen 2 und 4 s (' + JSON.stringify(w.dom) + ')').toEqual([]);
  });
});

test.describe('Behebung 1.7.0: Suche', () => {
  test('F-5 Umschreibungen und Begriffe finden (koerper, ernaehrung, ueber, autofill, profile); echte Wörter mit „ue“ treffen weiter', async ({ page }) => {
    await openFixture(page);
    await page.evaluate(() => BL.search.open());
    const q = async (t) => { await S(page).locator('.bls-in').fill(t); await settle(page, 350); return titles(page); };
    expect(await q('koerper')).toEqual(expect.arrayContaining(['Körper']));
    expect(await q('ernaehrung')).toEqual(expect.arrayContaining(['Ernährung']));
    expect(await q('ueber')).toEqual(expect.arrayContaining(['Über Baseline']));
    expect((await q('autofill')).join('|')).toMatch(/Auto-Füllen/);
    expect((await q('profile')).length).toBeGreaterThan(0);
    expect((await q('körper')).length).toBeGreaterThan(0);
    expect((await q('korper')).length).toBeGreaterThan(0);
    const fold = await page.evaluate(() => [BL.search.fold(BL.search.norm('Koerper Ernaehrung Ueber')), BL.search.fold(BL.search.norm('neu'))]);
    expect(fold).toEqual(['korper ernahrung uber', 'neu']);
  });

  test('F-6 Englisch: Reiter „Maße“ heißt „Measures“', async ({ browser }) => {
    const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 375, height: 812 }, timezoneId: 'Europe/Berlin' });
    const page = await ctx.newPage();
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.search);
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); await BL.backup.markStarted(); BL.nav.go('uebersicht'); });
    await settle(page, 900);
    await page.evaluate(() => BL.search.open());
    await S(page).locator('.bls-in').fill('measures');
    await settle(page, 400);
    const t = await titles(page);
    expect(t).toContain('Measures');
    expect(t).not.toContain('Maße');
    await ctx.close();
  });

  for (const w of [375, 320]) {
    test(`F-7 ${w} px: Platzhalter nicht abgeschnitten, ARIA-Aufbau (Listbox nur mit Gruppen und Optionen), Fokus nach Enter`, async ({ page }) => {
      await openFixture(page, { size: w });
      await page.evaluate(() => BL.search.open());
      const ph = await S(page).locator('.bls-in').evaluate((i) => {
        const cs = getComputedStyle(i), c = document.createElement('canvas').getContext('2d');
        c.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        const inner = i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        return { text: i.placeholder, width: c.measureText(i.placeholder).width, inner, label: i.getAttribute('aria-label'), controls: i.getAttribute('aria-controls') };
      });
      expect(ph.width, 'Platzhalter „' + ph.text + '“ breiter als das Feld').toBeLessThanOrEqual(ph.inner);
      expect(ph.label).toBe('Bereich, Einstellung oder Aktion suchen');
      await S(page).locator('.bls-in').fill('schlaf');
      await settle(page, 400);
      const aria = await S(page).evaluate((el, controls) => {
        const lb = el.querySelector('#' + controls);
        const bad = [...lb.querySelectorAll('*')].filter((n) => /^h[1-6]$/i.test(n.tagName) || n.getAttribute('role') === 'heading').length;
        const opts = [...lb.querySelectorAll('[role=option]')], all = [...el.querySelectorAll('.bls-row')];
        const groups = [...lb.querySelectorAll('[role=group]')].map((g) => [g.getAttribute('aria-labelledby') && el.querySelector('#' + g.getAttribute('aria-labelledby')).textContent, g.querySelectorAll('[role=option]').length]);
        return { role: lb.getAttribute('role'), bad, opts: opts.length, all: all.length, groups, hints: lb.querySelectorAll('.bls-hint').length };
      }, ph.controls);
      expect(aria.role).toBe('listbox');
      expect(aria.bad, 'Überschriften in der Listbox').toBe(0);
      expect(aria.opts).toBe(aria.all);
      expect(aria.groups.length).toBeGreaterThan(0);
      expect(aria.groups.every((g) => g[0] && g[1] > 0)).toBe(true);
      expect(aria.hints).toBe(0);
      /* Enter auf dem ersten Treffer: Fokus liegt danach auf dem Titel des neuen Bildschirms, nicht auf body */
      await S(page).locator('.bls-in').press('ArrowDown');
      await S(page).locator('.bls-in').press('Enter');
      await expect(S(page)).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id), { timeout: 3000 }).toBe('brand');
    });
  }
});

test.describe('Behebung 1.7.0: Heute und Tages-Blatt', () => {
  test('F-8 Abhaken im Tages-Blatt: Fokus bleibt auf demselben Haken, Escape schließt; bei verlorenem Fokus schließt Escape ebenfalls', async ({ page }) => {
    const errors = await openItems(page);
    await chip(page, 'Morgens').click();
    await expect(sheet(page)).toBeVisible();
    const cb = sheet(page).locator('.pk-cb[data-it="d3"]');
    await cb.focus();
    await page.keyboard.press('Space');
    await expect.poll(() => page.evaluate(async () => { const s = await BL.store(''); const d = await s.doc('sp_log/2026-11-04_morgens').get(); return d.exists ? d.data().items : null; })).toEqual({ mag: false, d3: true });
    await expect(cb).toBeChecked();
    await expect(cb).toBeFocused();
    /* alle Haken: „Alles genommen“ verschwindet, der Fokus bleibt im Paket */
    const mag = sheet(page).locator('.pk-cb[data-z="Morgens"][data-it="mag"]');
    await mag.focus();
    await page.keyboard.press('Space');
    await expect(sheet(page).locator('.paket[data-zeit="Morgens"] .pill')).toHaveText('2/2');
    await expect(mag).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    /* „Alles genommen“ per Tastatur */
    await chip(page, 'Sleep').click();
    const alle = sheet(page).locator('[data-alles-z="Sleep"]');
    await alle.focus();
    await page.keyboard.press('Enter');
    await expect(sheet(page).locator('.paket[data-zeit="Sleep"] .pill')).toHaveText('2/2');
    await expect.poll(() => page.evaluate(() => { const r = BL.nav.root('ov'); const a = r.activeElement; return a ? a.className + '|' + a.getAttribute('data-z') : null; })).toMatch(/pk-cb\|Sleep/);
    /* Fokus verloren (body): Escape schließt trotzdem */
    await page.evaluate(() => { const r = BL.nav.root('ov'); if (r.activeElement) r.activeElement.blur(); });
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('F-16 Chip bleibt beim Schreiben anderer Tage unverändert (kein Neuzeichnen ohne Änderung der Anzeige)', async ({ page }) => {
    await openItems(page);
    await settle(page, 3500);   /* Start-Neuzeichnungen (Snapshot) abwarten */
    await page.evaluate(() => {
      const r = BL.nav.root('ov'); window.__chip = r.querySelector('[data-ext="einnahme"] .pk-chip[data-zeit="Morgens"]');
    });
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('sp_log/2026-10-30_morgens').set({ datum: '2026-10-30', zeit: 'Morgens', items: { mag: true }, t: Date.now(), quelle: 'app' }); });
    await settle(page, 800);
    expect(await page.evaluate(() => { const r = BL.nav.root('ov'); return window.__chip.isConnected && r.querySelector('[data-ext="einnahme"] .pk-chip[data-zeit="Morgens"]') === window.__chip; })).toBe(true);
    /* eine echte Änderung (heute) zeichnet dagegen neu */
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('sp_log/2026-11-04_morgens').set({ datum: '2026-11-04', zeit: 'Morgens', items: { mag: true, d3: true }, t: Date.now(), quelle: 'app' }); });
    await expect(chip(page, 'Morgens')).toHaveText('Morgens 2/2');
  });

  test('F-9 Die Chip-Karte hat genau einen Rahmen (Zeilenliste ohne eigenen Rand)', async ({ page }) => {
    await openItems(page);
    const m = await ov(page).locator('#extRows').evaluate((n) => {
      const cs = getComputedStyle(n), c = n.querySelector('.pk-card'), cc = getComputedStyle(c);
      return { listBorder: parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth), cardBorder: parseFloat(cc.borderTopWidth), overflow: cs.overflow };
    });
    expect(m.listBorder).toBe(0);
    expect(m.cardBorder).toBeGreaterThan(0);
    expect(m.overflow).toBe('visible');
  });
});

test.describe('Behebung 1.7.0: Mehr, Einstellungen, Namen, Hinweis, Dock', () => {
  test('F-13 Mehr: Auswertung & Berichte wie im Mockup; Einstellungen: Symbole Sonne, Regler, Haken', async ({ page }) => {
    await openFixture(page);
    await page.evaluate(() => BL.nav.go('profil'));
    await settle(page, 1100);
    const ids = await page.evaluate(() => [...BL.nav.root('pr').getElementById('grpAuswertung').querySelectorAll('[data-row],[data-ext]')].map((e) => e.getAttribute('data-row') || e.getAttribute('data-ext')));
    expect(ids.slice(0, 4)).toEqual(['longevity', 'experimente', 'report', 'baselinecheck']);
    expect(ids, '1.9 (B4): die Einrichtung steckt in der kombinierten Zeile').not.toContain('einrichtung');
    await page.evaluate(() => BL.nav.go('einstellungen'));
    await settle(page, 900);
    const ic = await page.evaluate(() => {
      const r = BL.nav.root('st'), sym = (n) => document.getElementById('i-' + n).innerHTML;
      const of = (p) => { const row = r.querySelector('#stList .row[data-page="' + p + '"] svg'); return row ? row.innerHTML : null; };
      return { dock: of('darstellung') === sym('heute'), sprache: of('sprache') === sym('einstellungen'), erinnerungen: (() => { const row = r.querySelector('#stList .row[data-page="ext-erinnerungen"] svg'); return row ? row.innerHTML === sym('check') : null; })() };
    });
    expect(ic).toEqual({ dock: true, sprache: true, erinnerungen: true });
  });

  test('F-14 Titel und Zeilenname stimmen überein (Mehr-Zeile gilt)', async ({ page }) => {
    await openFixture(page);
    await page.evaluate(() => BL.nav.go('profil'));
    await settle(page, 1100);
    const rowName = (id) => page.evaluate((i) => (BL.nav.root('pr').querySelector('[data-row="' + i + '"] b, [data-ext="' + i + '"] b') || {}).textContent, id);
    const titleOf = (t) => page.evaluate((x) => BL.nav.tokens().find((o) => o.token === x).title, t);
    expect(await rowName('abruf')).toBe('Geräte & Gesundheitsdaten');
    expect(await titleOf('abruf')).toBe('Geräte & Gesundheitsdaten');
    expect(await rowName('koerpermasse'), '1.9 (B4): Körpermaße stehen im Körper-Hub, nicht mehr in Mehr').toBeUndefined();
    expect(await titleOf('koerpermasse')).toBe('Körpermaße & DEXA');
    await page.evaluate(() => BL.nav.go('abruf'));
    await settle(page, 600);
    await expect(page.locator('#brand')).toContainText('Geräte & Gesundheitsdaten');
  });

  test('F-15 Hinweistext nennt Einstellungen → Anzeige im Training', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.i18n && BL.i18n.isReady());
    const t = await page.evaluate(() => BL.t('intake.pre.offHinweis'));
    expect(t).toContain('Einstellungen, Anzeige im Training');
    expect(t).not.toContain('Plan, Anzeige');
  });

  test('Dock bei 320 px: alle Standard-Beschriftungen ungekürzt', async ({ page }) => {
    await openFixture(page, { size: 320 });
    const check = async (label) => {
      const r = await page.locator('#tabs .dk span').evaluateAll((els) => els.map((e) => [e.textContent.trim(), e.closest('.dk').getAttribute('aria-selected') !== 'true' || e.scrollWidth <= e.clientWidth]));   /* D2: nur der aktive Platz zeigt sein Etikett */
      expect(r.filter((x) => !x[1]), label + ': gekürzt ' + JSON.stringify(r)).toEqual([]);
      return r.map((x) => x[0]);
    };
    expect(await check('Standard')).toEqual(['Heute', 'Training', 'Körper', 'Ernährung', 'Coach']);
    await page.evaluate(() => BL.config.save({ dock: ['ernaehrung', 'supplements', 'blutwerte'] }));
    await settle(page, 400);
    expect(await check('Ernährung · Supps · Blutwerte')).toEqual(['Heute', 'Ernährung', 'Supps', 'Blutwerte', 'Coach']);
    await page.evaluate(() => BL.config.save({ dock: ['training', 'koerper', 'blutwerte'] }));
    await settle(page, 400);
    await check('Training · Körper · Blutwerte');
  });
});
