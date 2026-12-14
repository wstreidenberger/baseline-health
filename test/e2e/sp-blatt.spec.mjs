/* Paket 3 (Bedienung 23.11.): Supps & Meds. Eintrag anlegen/bearbeiten als Blatt (PB-3), Einnahmezeit per Chip (PB-3 b),
   Heute mit Paketen im ersten Bild (PB-7), Stellen-Chips der Injektion als Knöpfe (PB-12), Tagesblatt mit {ausHeute:true} (Schnittstelle zu Paket 5),
   Hinweis zum A/B-Wechsel in der Pflege (PB-5). Finger per CDP Input.dispatchTouchEvent in mobiler Emulation; jeder Fall auch mit Schrift x1,6.
   Feste Uhr 2026-11-10 11:00 (Berlin), synthetische Daten. */
import { test, expect } from '@playwright/test';
import { getDoc } from '../helpers/c-helpers.mjs';

const NOW = '2026-11-10T11:00:00+01:00';
const sp = (page) => page.locator('#host-sp');
test.use({ isMobile: true, hasTouch: true, viewport: { width: 375, height: 812 }, deviceScaleFactor: 2 });

const ITEMS = [
  { id: 'mag', name: 'Magnesium-Kombi', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'], dosierung: '2 Kapseln' },
  { id: 'd3', name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Tropfen' },
  { id: 'zn', name: 'Zink', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '15 mg' },
  { id: 'om', name: 'Omega 3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Mittags'], dosierung: '2 Kapseln' },
  { id: 'rx', name: 'Testmittel', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Sleep'] },
  { id: 'kre', name: 'Kreatin', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Post Workout'], dosierung: '5 g' },
  { id: 'pre', name: 'Citrullin', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Pre-Workout'], dosierung: '6 g' },
  { id: 'wt', name: 'Nur Montag', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], wochentage: [1] }
];

/* Nachbildung der Android-Systemschrift (Verfahren aus plan-2311/werkzeug/schrift-shots.spec.mjs) */
const SC = (f) => `(() => { const F=${f};
  const fix = (css) => css.replace(/(font-size\\s*:\\s*)([\\d.]+)(px|rem)/g, (m,a,n,u)=>a+(+n*(u==='rem'?16:1)*F).toFixed(2)+'px')
    .replace(/(font\\s*:[^;}]*?)(\\b[\\d.]+)(px|rem)(\\s*\\/|\\s+[a-zA-Z"'])/g, (m,a,n,u,b)=>a+(+n*(u==='rem'?16:1)*F).toFixed(2)+'px'+b);
  const doStyle = (s) => { if (s.__fx) return; s.__fx=1; s.textContent = fix(s.textContent); };
  const walk = (root) => { root.querySelectorAll('style').forEach(doStyle); (root.adoptedStyleSheets||[]).forEach((sh)=>{ if(sh.__fx) return; sh.__fx=1; const t=[...sh.cssRules].map(r=>r.cssText).join('\\n'); sh.replaceSync(fix(t)); });
    root.querySelectorAll('[style*="font"]').forEach((e)=>{ if(e.__fx) return; e.__fx=1; e.setAttribute('style', fix(e.getAttribute('style'))); });
    root.querySelectorAll('*').forEach((e)=>{ if(e.shadowRoot) walk(e.shadowRoot); }); };
  walk(document); new MutationObserver(()=>walk(document)).observe(document,{subtree:true,childList:true});
  document.querySelectorAll('*').forEach((e)=>{ if(e.shadowRoot) new MutationObserver(()=>walk(e.shadowRoot)).observe(e.shadowRoot,{subtree:true,childList:true}); });
})()`;

async function start(page, f = 1) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.supps);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ } });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.supps && BL.storeAdmin);
  await page.evaluate(async (items) => {
    const s = await BL.store('');
    for (const it of items) { const { id, ...r } = it; await s.doc('sp_items/' + id).set(r); }
    await s.doc('config/injektion').set({ praeparate: [{ name: 'Testdepot', intervall_tage: 7, dosis_standard_text: '250 mg' }] });
    await s.doc('injektionen/i1').set({ datum: '2026-11-07', zeit: '09:00', praeparat: 'Testdepot', dosis_text: '250 mg', stelle: 'Bauch links', t: 1 });
  }, ITEMS);
  if (f !== 1) await page.evaluate(SC(f));
  return errors;
}
const go = async (page, sub, f = 1) => {
  await page.evaluate((s) => BL.nav.go('supplements', { sub: s }), sub);
  await page.waitForTimeout(700);
  if (f !== 1) await page.waitForTimeout(300);
};
/* echter Fingertipp über CDP in die Mitte des Elements (scrollt es vorher in Sicht) */
async function tap(page, loc) {
  await loc.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const b = await loc.boundingBox();
  expect(b, 'Element hat eine Fläche').toBeTruthy();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(250);
}
const sheet = (page) => sp(page).locator('.sheet');
const toast = (page) => page.locator('#toasts .toast');
const doc = (page, id) => getDoc(page, 'sp_items/' + id);
const items = (page) => page.evaluate(async () => { const s = await BL.store(''); const r = await s.collection('sp_items').get(); return r.docs.map((d) => ({ id: d.id, ...d.data() })); });
const hscroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const f of [1, 1.6]) {
  test.describe('Supps Blatt, Schrift x' + f, () => {
    test('PB-3 Anlegen: Blatt, kein Autofokus, Fehler beim Feld, Gespeichert mit Rückgängig', async ({ page }) => {
      const errors = await start(page, f);
      await go(page, 'verwalten', f);
      await tap(page, sp(page).locator('#verwaltenAktion [data-pgo=neu]'));
      await expect(sheet(page)).toBeVisible();
      await expect(sheet(page).locator('h2')).toHaveText('Eintrag anlegen');
      /* die Tastatur springt nicht von selbst auf */
      expect(await page.evaluate(() => { const a = BL.nav.root('sp').activeElement; return a ? a.id : ''; })).not.toBe('fname');
      expect(await sp(page).locator('#fdet').count()).toBe(0);
      expect(await sp(page).locator('#fsel').count()).toBe(0);
      /* Fehler steht im Blatt beim Namensfeld */
      await tap(page, sheet(page).locator('button[type=submit]'));
      await expect(sheet(page)).toBeVisible();
      await expect(sheet(page).locator('#fnameErr')).toBeVisible();
      await expect(sheet(page).locator('#fnameErr')).toHaveText('Name fehlt.');
      await sheet(page).locator('#fname').fill('Testkraut');
      await sheet(page).locator('#fdos').fill('2 Kapseln');
      await sheet(page).locator('#fz_Mittags').check();
      expect(await hscroll(page)).toBe(true);
      await tap(page, sheet(page).locator('button[type=submit]'));
      await expect(sheet(page)).toHaveCount(0);
      await expect(toast(page).first()).toContainText('Gespeichert');
      await expect(toast(page).first().locator('button')).toHaveText('Rückgängig');
      const all = await items(page);
      const neu = all.find((x) => x.name === 'Testkraut');
      expect(neu).toBeTruthy();
      expect(neu.einnahmezeit).toEqual(['Mittags']);
      await expect(sp(page).locator('#list')).toContainText('Testkraut');
      /* Rückgängig entfernt den neuen Eintrag wieder */
      await tap(page, toast(page).first().locator('button'));
      await expect.poll(async () => (await items(page)).some((x) => x.name === 'Testkraut')).toBe(false);
      expect(errors).toEqual([]);
    });

    test('PB-3 Bearbeiten: Blatt mit Namen, Speichern, Rückgängig stellt den Stand davor her', async ({ page }) => {
      const errors = await start(page, f);
      await go(page, 'verwalten', f);
      await tap(page, sp(page).locator('.mk', { hasText: 'Vitamin D3' }).first());
      await tap(page, sp(page).locator('[data-pact=edit]'));
      await expect(sheet(page)).toBeVisible();
      await expect(sheet(page).locator('h2')).toHaveText('Vitamin D3');
      await expect(sheet(page).locator('#fdos')).toHaveValue('1 Tropfen');
      await sheet(page).locator('#fdos').fill('2 Tropfen');
      await tap(page, sheet(page).locator('button[type=submit]'));
      await expect(sheet(page)).toHaveCount(0);
      await expect.poll(async () => (await doc(page, 'd3')).dosierung).toBe('2 Tropfen');
      await tap(page, toast(page).first().locator('button'));
      await expect.poll(async () => (await doc(page, 'd3')).dosierung).toBe('1 Tropfen');
      /* ein zweites Öffnen zeigt wieder den Ausgangsstand, das Formular ging nicht verloren */
      await tap(page, sp(page).locator('[data-pact=edit]'));
      await expect(sheet(page).locator('#fdos')).toHaveValue('1 Tropfen');
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test('PB-3 Einnahmezeit per Chip: ein Tipp speichert, Rückgängig setzt zurück, Tippfläche >= 44 px', async ({ page }) => {
      const errors = await start(page, f);
      await go(page, 'verwalten', f);
      await tap(page, sp(page).locator('.mk', { hasText: 'Vitamin D3' }).first());
      const chip = sp(page).locator('#dzeit [data-zt="Mittags"]');
      await expect(chip).toHaveAttribute('aria-pressed', 'false');
      expect((await chip.boundingBox()).height).toBeGreaterThanOrEqual(43.5);
      await tap(page, chip);
      await expect.poll(async () => (await doc(page, 'd3')).einnahmezeit).toEqual(['Morgens', 'Mittags']);
      await expect(sp(page).locator('#dzeit [data-zt="Mittags"]')).toHaveAttribute('aria-pressed', 'true');
      await expect(toast(page).first()).toContainText('Gespeichert');
      await tap(page, toast(page).first().locator('button'));
      await expect.poll(async () => (await doc(page, 'd3')).einnahmezeit).toEqual(['Morgens']);
      await expect(sp(page).locator('#dzeit [data-zt="Mittags"]')).toHaveAttribute('aria-pressed', 'false');
      /* feste Wochentage brauchen eine Zeit: die letzte Zeit lässt sich nicht abwählen */
      await go(page, 'verwalten', f);
      await tap(page, sp(page).locator('.mk', { hasText: 'Nur Montag' }).first());
      await expect(sp(page).locator('#detail h2')).toContainText('Nur Montag');
      await page.waitForTimeout(800); /* Liste scrollt weich zum Detail; Tipp erst danach, sonst trifft er daneben */
      await tap(page, sp(page).locator('#dzeit [data-zt="Morgens"]'));
      await expect(sp(page).locator('#dzeitErr')).toBeVisible();
      expect((await doc(page, 'wt')).einnahmezeit).toEqual(['Morgens']);
      expect(errors).toEqual([]);
    });

    test('PB-7 Heute: Pakete beginnen im ersten Bild, Trainingspakete zugeklappt „nur an Trainingstagen“', async ({ page }) => {
      const errors = await start(page, f);
      await go(page, 'heute', f);
      const rows = sp(page).locator('.paket[data-zeit="Morgens"] .pk-cb');
      await expect(rows.first()).toBeVisible();
      const dockTop = await page.evaluate(() => document.getElementById('dock').getBoundingClientRect().top);
      let sichtbar = 0;
      for (const b of await rows.all()) { const r = await b.boundingBox(); if (r && r.y + r.height <= dockTop) sichtbar++; }
      expect(sichtbar, 'Einträge des offenen Pakets über dem Dock').toBeGreaterThanOrEqual(f === 1 ? 3 : 1);
      await expect(sp(page).locator('.paket[data-zeit="Pre-Workout"] .pk-k')).toHaveText('nur an Trainingstagen');
      await expect(sp(page).locator('.paket[data-zeit="Post Workout"] .pk-k')).toHaveText('nur an Trainingstagen');
      /* die Uhr ist klein und steht unter den Paketen */
      const uhr = sp(page).locator('#heuteUhr .bl2-dial');
      const ub = await uhr.boundingBox(), pb = await sp(page).locator('#heutePakete').boundingBox();
      expect(ub.width).toBeLessThanOrEqual(150);
      expect(ub.y).toBeGreaterThan(pb.y);
      expect(await hscroll(page)).toBe(true);
      expect(errors).toEqual([]);
    });

    test('PB-12 Injektion: Stellen-Chips sehen wie Knöpfe aus (Rahmen, Fläche, gewählt in Violett)', async ({ page }) => {
      const errors = await start(page, f);
      await go(page, 'injektionen', f);
      await tap(page, sp(page).locator('[data-inj-neu]'));
      await expect(sheet(page)).toBeVisible();
      const chips = sheet(page).locator('[data-site]');
      await expect(chips.first()).toBeVisible();
      const st = await chips.evaluateAll((els) => els.map((e) => { const c = getComputedStyle(e); return { b: parseFloat(c.borderTopWidth), bg: c.backgroundColor, h: e.getBoundingClientRect().height, on: e.getAttribute('aria-pressed') }; }));
      const sheetBg = await sheet(page).evaluate((e) => getComputedStyle(e).backgroundColor);
      for (const c of st) { expect(c.b).toBeGreaterThanOrEqual(1); expect(c.h).toBeGreaterThanOrEqual(43.5); }
      const off = st.find((c) => c.on === 'false'), on = st.find((c) => c.on === 'true');
      expect(off.bg).not.toBe(sheetBg);
      expect(on.bg).not.toBe(off.bg);
      /* Wählen funktioniert wie zuvor */
      await tap(page, chips.nth(2));
      await expect(sheet(page).locator('[data-site][aria-pressed="true"]')).toHaveCount(1);
      await expect(chips.nth(2)).toHaveAttribute('aria-pressed', 'true');
      expect(errors).toEqual([]);
    });

    test('Tagesblatt mit {ausHeute:true}: kein Datumsfeld, keine Aufzählungspunkte, Titel „Morgens · 4 Stück“; ohne Option wie bisher', async ({ page }) => {
      const errors = await start(page, f);
      await go(page, 'heute', f);
      await page.evaluate(() => BL.intake.openDaySheet(BL.nav.root('sp'), '2026-11-10', { zeit: 'Morgens', ausHeute: true }));
      await expect(sheet(page).locator('h2')).toHaveText('Morgens · 4 Stück');
      await expect(sheet(page).locator('input[type=date]')).toHaveCount(0);
      const li = await sheet(page).locator('.pk-list').first().evaluate((e) => { const c = getComputedStyle(e), l = getComputedStyle(e.firstElementChild); return [c.listStyleType, l.listStyleType, c.paddingLeft]; });
      expect(li[0]).toBe('none');
      expect(li[2]).toBe('0px');
      await expect(sheet(page).locator('.pakete > .paket').first().locator('.pk-cb')).toHaveCount(4);
      /* Abhaken wirkt */
      await tap(page, sheet(page).locator('.pk-cb').first());
      await expect.poll(async () => page.evaluate(async () => { const s = await BL.store(''); const r = await s.collection('sp_log').get(); return r.docs.length; })).toBe(1);
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toHaveCount(0);
      /* ohne Option: Datumsfeld und alter Titel */
      await page.evaluate(() => BL.intake.openDaySheet(BL.nav.root('sp'), '2026-11-10', { zeit: 'Morgens' }));
      await expect(sheet(page).locator('input[type=date]')).toHaveCount(1);
      await expect(sheet(page).locator('h2')).toContainText('Morgens');
      await expect(sheet(page).locator('h2')).not.toContainText('Stück');
      await page.keyboard.press('Escape');
      await page.evaluate(() => BL.intake.openDaySheet(BL.nav.root('sp'), null));
      await expect(sheet(page).locator('input[type=date]')).toHaveCount(1);
      expect(errors).toEqual([]);
    });
  });
}

test('PB-5 Pflege: Hinweis zum A/B-Wechsel steht bei den Routinen', async ({ page }) => {
  const errors = await start(page, 1);
  await page.evaluate(async () => {
    const s = await BL.store('');
    await s.doc('pf_routinen/r1').set({ name: 'Haut Morgens', aktiv: true, rhythmus: { art: 'taeglich' }, schritte: [{ text: 'Reinigen' }], reihenfolge: 1 });
  });
  await page.evaluate(() => BL.nav.go('pflege', { sub: 'routinen' }));
  await page.waitForTimeout(800);
  const pf = page.locator('#host-pf');
  await expect(pf.locator('#routinenHinweis')).toBeVisible();
  await expect(pf.locator('#routinenHinweis')).toContainText('A/B-Wechsel');
  expect(errors).toEqual([]);
});
