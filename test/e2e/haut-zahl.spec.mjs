/* Haut & Pflege: Zahlen-Schritt (RM-1211 R1): Eingabe mit Minus/Plus, Ampel als Text, Tages-Blatt, Editor, Verlauf mit Diagramm. Nur synthetische Daten ("Testroutine"). */
import { test, expect } from '@playwright/test';

const SO = '2026-11-08T10:00:00+01:00';
const ZAHL = { label: 'Testpunkte diese Woche', min: 0, max: 200, richtung: 'runter', ampel: [3, 10] };
const ROUTINE = { id: 'r_zahltest', name: 'Testroutine', schritte: [{ id: 'a1', text: 'Haken setzen' }, { id: 'z1', text: 'Zählen', zahl: ZAHL }], rhythmus: { art: 'taeglich', slots: [] }, seit: '2026-11-01' };

async function open(page, { size = null, routinen = [ROUTINE], logs = [], scheme = null } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (size) await page.setViewportSize({ width: size, height: 812 });
  await page.clock.setFixedTime(new Date(SO));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.backup && BL.care && BL.nav);
  await page.evaluate(async (d) => {
    await BL.storeAdmin.clearAll(); await BL.backup.markStarted();
    for (const r of d.routinen) await BL.care.saveRoutine(r);
    const db = await BL.store('');
    for (const l of d.logs) await db.doc('pf_log/' + l.datum + '_' + l.routine + (l.slot ? '_' + l.slot : '')).set(l);
  }, { routinen, logs });
  if (scheme) await page.evaluate((m) => BL.theme.set(m), scheme);
  await page.evaluate(() => BL.nav.go('pflege'));
  await page.waitForFunction(() => { const r = BL.nav.root('pf'); return r && r.querySelector('[data-panel]'); });
  return errors;
}
const root = (page) => page.locator('#host-pf');
const tab = (page, name) => page.evaluate((n) => BL.nav.go('pflege', { sub: n }), name).then(() => page.waitForFunction((n) => { const p = BL.nav.root('pf').querySelector('[data-panel="' + n + '"]'); return p && !p.hidden; }, name));
const doc = (page, p) => page.evaluate(async (x) => { const s = await (await BL.store('')).doc(x).get(); return s.exists ? s.data() : null; }, p);
const LOG = '/pf_log/2026-11-08_r_zahltest'.slice(1);
const card = (page) => root(page).locator('#heuteKarten .pf-card').first();

test.describe('Zahlen-Schritt in der Heute-Karte', () => {
  test('Z1 Plus/Minus, Eingabe, Ampel-Text an den Grenzen, 0 zählt, Löschen macht den Schritt offen', async ({ page }) => {
    const errors = await open(page);
    const c = card(page), n = c.locator('.cz-n'), pill = c.locator('.pill').first();
    await expect(c.locator('.cz-st')).toHaveText('noch nicht gezählt');
    await expect(c.locator('.pill').first()).toHaveText('0/2');
    /* leer + Minus = 0 (Null zählen) */
    await c.locator('[data-zact="-1"]').click();
    await expect(n).toHaveValue('0');
    await expect(c.locator('.cz .pill')).toHaveText('im grünen Bereich');
    expect((await doc(page, LOG)).werte).toEqual({ z1: 0 });
    await expect(pill).toHaveText('1/2');
    /* Plus bis 4 (gelb), Eingabe 3 / 10 / 11 an den Rändern */
    await n.fill('3'); await n.press('Enter');
    await expect(c.locator('.cz .pill')).toHaveText('im grünen Bereich');
    await n.fill('4'); await n.press('Enter');
    await expect(c.locator('.cz .pill')).toHaveText('im gelben Bereich');
    await n.fill('10'); await n.press('Enter');
    await expect(c.locator('.cz .pill')).toHaveText('im gelben Bereich');
    await c.locator('[data-zact="1"]').click();
    await expect(n).toHaveValue('11');
    await expect(c.locator('.cz .pill')).toHaveText('im roten Bereich');
    expect((await doc(page, LOG)).werte).toEqual({ z1: 11 });
    /* mehrere schnelle Taps */
    await c.locator('[data-zact="-1"]').click(); await c.locator('[data-zact="-1"]').click();
    await expect.poll(async () => (await doc(page, LOG)).werte.z1).toBe(9);
    /* Haken und Zahl sind unabhängig */
    await c.locator('.pf-cb').check();
    await expect(pill).toHaveText(/^2\/2/);
    /* Löschen: Schritt wieder offen, werte-Feld weg */
    await c.locator('[data-zact="clear"]').click();
    await expect(n).toHaveValue('');
    await expect(pill).toHaveText('1/2');
    expect((await doc(page, LOG)).werte).toBeUndefined();
    expect((await doc(page, LOG)).schritte).toEqual({ a1: true, z1: false });
    expect(errors).toEqual([]);
  });

  test('Z2 ungültige Eingabe (zu groß, Text, Bruch) wird gemeldet und nicht gespeichert; „Alles erledigt“ setzt keine Zahl', async ({ page }) => {
    const errors = await open(page);
    const c = card(page), n = c.locator('.cz-n');
    for (const bad of ['500', 'abc', '2.5']) {
      await n.fill(bad); await n.press('Enter');
      await expect(root(page).locator('#status')).toContainText('ganze Zahl von 0 bis 200');
      await expect(n).toHaveValue('');
    }
    expect(await doc(page, LOG)).toBeNull();
    await c.locator('.pf-menu > summary').click();
    await c.locator('[data-act="all"]').click();
    await expect.poll(async () => (await doc(page, LOG)) && (await doc(page, LOG)).schritte).toEqual({ a1: true, z1: false });
    expect((await doc(page, LOG)).werte).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('Z3 Auslassen sperrt die Zahl; Zurücksetzen gibt sie frei', async ({ page }) => {
    await open(page, { logs: [{ datum: '2026-11-08', routine: 'r_zahltest', routine_name: 'Testroutine', slot: null, schritte: { a1: false, z1: true }, werte: { z1: 5 }, uebersprungen: false, t: 1, quelle: 'app' }] });
    const c = card(page);
    await expect(c.locator('.cz-n')).toHaveValue('5');
    await c.locator('.pf-menu > summary').click();
    await c.locator('[data-act="skip"]').click();
    await expect(c.locator('.cz-n')).toBeDisabled();
    await expect(c.locator('.cz-n')).toHaveValue('');
    await c.locator('.pf-menu > summary').click();
    await c.locator('[data-act="reset"]').click();
    await expect(c.locator('.cz-n')).toBeEnabled();
    await expect(c.locator('.cz-n')).toHaveValue('');
  });
});

test.describe('Auslassen und Rückgängig (S-3)', () => {
  test('Z10 Zahl und Haken überstehen „Heute auslassen“ + „Rückgängig“; ausgelassen zählt nichts', async ({ page }) => {
    const errors = await open(page, { logs: [{ datum: '2026-11-08', routine: 'r_zahltest', routine_name: 'Testroutine', slot: null, schritte: { a1: true, z1: true }, werte: { z1: 5 }, uebersprungen: false, t: 1, quelle: 'app' }] });
    const c = card(page);
    await expect(c.locator('.cz-n')).toHaveValue('5');
    await c.locator('.pf-menu > summary').click();
    await c.locator('[data-act="skip"]').click();
    await expect(c.locator('.cz-n')).toBeDisabled();
    const sk = await doc(page, LOG);
    expect(sk.uebersprungen).toBe(true); expect(sk.werte).toEqual({ z1: 5 });
    await page.locator('#toasts .toast button', { hasText: 'Rückgängig' }).click();
    await expect(c.locator('.cz-n')).toHaveValue('5');
    await expect(c.locator('.cz-n')).toBeEnabled();
    await expect(c.locator('.pf-cb')).toBeChecked();
    const d = await doc(page, LOG);
    expect(d).toMatchObject({ uebersprungen: false, schritte: { a1: true, z1: true }, werte: { z1: 5 } });
    expect(errors).toEqual([]);
  });

  test('Z11 ohne Zahl: Haken überstehen auslassen + rückgängig; ohne vorigen Eintrag löscht Rückgängig das Auslass-Dokument', async ({ page }) => {
    await open(page, { routinen: [{ id: 'r_zahltest', name: 'Testroutine', schritte: [{ id: 'a1', text: 'Haken setzen' }, { id: 'a2', text: 'Zweiter' }], rhythmus: { art: 'taeglich', slots: [] }, seit: '2026-11-01' }] });
    const c = card(page);
    await c.locator('.pf-cb').first().check();
    await expect.poll(async () => (await doc(page, LOG) || {}).schritte).toEqual({ a1: true, a2: false });
    await c.locator('.pf-menu > summary').click();
    await c.locator('[data-act="skip"]').click();
    await page.locator('#toasts .toast button', { hasText: 'Rückgängig' }).click();
    await expect(c.locator('.pf-cb').first()).toBeChecked();
    expect(await doc(page, LOG)).toMatchObject({ uebersprungen: false, schritte: { a1: true, a2: false } });
    /* Zurücksetzen, dann auslassen ohne Vorlauf */
    await c.locator('.pf-menu > summary').click();
    await c.locator('[data-act="skip"]').click();
    await expect(c.locator('[data-act="reset"]')).toBeAttached();
    await c.locator('.pf-menu > summary').click();
    await c.locator('[data-act="reset"]').click();
    await expect(c.locator('[data-act="skip"]')).toBeAttached();
    await expect.poll(async () => await doc(page, LOG)).toBeNull();
    await c.locator('.pf-menu > summary').click();
    await c.locator('[data-act="skip"]').click();
    await expect.poll(async () => (await doc(page, LOG) || {}).uebersprungen).toBe(true);
    await page.locator('#toasts .toast button', { hasText: 'Rückgängig' }).last().click();
    await expect.poll(async () => await doc(page, LOG)).toBeNull();
  });

  test('Z12 H-5: Routine nur mit Zahl zeigt keinen Knopf „Alles erledigt“', async ({ page }) => {
    await open(page, { routinen: [{ id: 'r_zahltest', name: 'Testroutine', schritte: [{ id: 'z1', text: 'Zählen', zahl: ZAHL }], rhythmus: { art: 'taeglich', slots: [] }, seit: '2026-11-01' }] });
    await expect(card(page).locator('[data-act="skip"]')).toBeAttached();
    await expect(card(page).locator('[data-act="all"]')).toHaveCount(0);
  });
});

test.describe('Zahlen-Schritt im Tages-Blatt', () => {
  test('Z4 das Blatt zeigt dieselbe Eingabe; Wert für einen früheren Tag', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => BL.care.openDaySheet(BL.nav.root('pf'), '2026-11-06'));
    const s = root(page).locator('.sheet');
    await expect(s.locator('.cz-lab')).toHaveText('Testpunkte diese Woche');
    await s.locator('[data-zact="1"]').click();
    await expect(s.locator('.cz-n')).toHaveValue('1');
    await expect(s.locator('.cz .pill')).toHaveText('im grünen Bereich');
    await s.locator('.cz-n').fill('12'); await s.locator('.cz-n').press('Enter');
    await expect(s.locator('.cz .pill')).toHaveText('im roten Bereich');
    expect((await doc(page, 'pf_log/2026-11-06_r_zahltest')).werte).toEqual({ z1: 12 });
    expect(await doc(page, LOG)).toBeNull();
    await s.locator('.cz-n').fill('999'); await s.locator('.cz-n').press('Enter');
    await expect(s.locator('[role=alert]')).toContainText('ganze Zahl von 0 bis 200');
    expect(errors).toEqual([]);
  });
});

test.describe('Editor', () => {
  test('Z5 Schalter „Zahl erfassen“, Beschriftung, Grenzen; speichern, wieder öffnen, andere Änderung behält die Zahl', async ({ page }) => {
    const errors = await open(page, { routinen: [{ id: 'r_alt', name: 'Altroutine', schritte: [{ id: 's1', text: 'Eins' }, { id: 's2', text: 'Zwei' }], rhythmus: { art: 'taeglich', slots: [] }, seit: '2026-11-01' }] });
    await tab(page, 'routinen');
    await root(page).locator('#routinenListe .row[data-rid="r_alt"]').click();
    const s = root(page).locator('.sheet');
    const li = s.locator('[data-steps] li').nth(1);
    await expect(li.locator('[data-z="an"]')).not.toBeChecked();
    await li.locator('[data-z="an"]').check();
    await expect(li.locator('[data-z="label"]')).toHaveValue('Zwei');
    await li.locator('[data-z="label"]').fill('Zähler Test');
    await li.locator('summary').click();
    await li.locator('[data-z="g"]').fill('3');
    await s.locator('button[type=submit]').click();
    await expect(s.locator('[data-err]')).toContainText('zwei ganze Zahlen');
    await li.locator('[data-z="y"]').fill('10');
    await li.locator('[data-z="max"]').fill('50');
    await s.locator('button[type=submit]').click();
    await expect(root(page).locator('.sheet')).toHaveCount(0);
    let r = await doc(page, 'pf_routinen/r_alt');
    expect(r.schritte[1].zahl).toEqual({ label: 'Zähler Test', min: 0, max: 50, richtung: 'runter', ampel: [3, 10] });
    expect(r.schritte[0].zahl).toBeUndefined();
    /* wieder öffnen, Name ändern: Zahl bleibt */
    await root(page).locator('#routinenListe .row[data-rid="r_alt"]').click();
    const s2 = root(page).locator('.sheet');
    await expect(s2.locator('[data-steps] li').nth(1).locator('[data-z="an"]')).toBeChecked();
    await expect(s2.locator('[data-steps] li').nth(1).locator('[data-z="label"]')).toHaveValue('Zähler Test');
    await s2.locator('[data-f=name]').fill('Altroutine neu');
    await s2.locator('button[type=submit]').click();
    await expect(root(page).locator('.sheet')).toHaveCount(0);
    r = await doc(page, 'pf_routinen/r_alt');
    expect(r.name).toBe('Altroutine neu');
    expect(r.schritte[1].zahl.ampel).toEqual([3, 10]);
    /* Schalter aus entfernt die Zahl */
    await root(page).locator('#routinenListe .row[data-rid="r_alt"]').click();
    const s3 = root(page).locator('.sheet');
    await s3.locator('[data-steps] li').nth(1).locator('[data-z="an"]').uncheck();
    await s3.locator('button[type=submit]').click();
    await expect(root(page).locator('.sheet')).toHaveCount(0);
    expect((await doc(page, 'pf_routinen/r_alt')).schritte[1].zahl).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('Z6 Routine ohne Zahl bleibt unverändert: kein zahl-Feld, keine Zahleneingabe auf der Karte', async ({ page }) => {
    await open(page, { routinen: [{ id: 'r_alt', name: 'Altroutine', schritte: [{ id: 's1', text: 'Eins' }], rhythmus: { art: 'taeglich', slots: [] }, seit: '2026-11-01' }] });
    await expect(card(page).locator('.cz')).toHaveCount(0);
    await expect(card(page).locator('.pf-cb')).toHaveCount(1);
    await card(page).locator('.pf-cb').check();
    expect(Object.keys(await doc(page, 'pf_log/2026-11-08_r_alt')).sort()).toEqual(['datum', 'quelle', 'routine', 'routine_name', 'schritte', 'slot', 't', 'uebersprungen']);
    await tab(page, 'verlauf');
    await expect(root(page).locator('.pf-zv')).toHaveCount(0);
  });
});

const lgs = (werte) => werte.map(([d, w]) => ({ datum: d, routine: 'r_zahltest', routine_name: 'Testroutine', slot: null, schritte: { a1: false, z1: true }, werte: { z1: w }, uebersprungen: false, t: 1, quelle: 'app' }));
const WOCHEN = [['2026-08-16', 14], ['2026-08-23', 12], ['2026-08-30', 9], ['2026-09-06', 7], ['2026-09-13', 6], ['2026-09-20', 4], ['2026-09-27', 3], ['2026-10-04', 3], ['2026-10-11', 2], ['2026-10-18', 0], ['2026-10-25', 1], ['2026-11-01', 2], ['2026-11-08', 0]];

test.describe('Verlauf', () => {
  test('Z7 Leer-Zustand „Noch keine Zählung.“, dann Diagramm, letzte 12 Werte mit Einstufung, Mittel der letzten 4', async ({ page }) => {
    const errors = await open(page, { logs: [] });
    await tab(page, 'verlauf');
    await expect(root(page).locator('#verlaufZahlen .pf-zv')).toContainText('Noch keine Zählung.');
    await page.evaluate(async (l) => { const db = await BL.store(''); for (const x of l) await db.doc('pf_log/' + x.datum + '_r_zahltest').set(x); }, lgs(WOCHEN));
    await expect(root(page).locator('#verlaufZahlen .pf-zv')).toHaveCount(1);
    const v = root(page).locator('#verlaufZahlen .pf-zv');
    await expect(v.locator('svg.bl2-chart')).toBeVisible();
    await expect(v.locator('.pf-zl li')).toHaveCount(12);
    await expect(v.locator('.pf-zl li').first()).toContainText('0');
    await expect(v.locator('.pf-zl li').first().locator('.pill')).toHaveText('im grünen Bereich');
    await expect(v.locator('.pf-zl li').nth(11).locator('.pill')).toHaveText('im roten Bereich');
    await expect(v.locator('.pf-zm')).toContainText('Mittel der letzten 4 Einträge: 0,8');
    expect(errors).toEqual([]);
  });

  test('Z8 Routine ohne Werte: „Noch keine Zählung.“ im Editor-Blatt', async ({ page }) => {
    await open(page);
    await tab(page, 'routinen');
    await root(page).locator('#routinenListe .row[data-rid="r_zahltest"]').click();
    await expect(root(page).locator('.sheet .pf-zv')).toContainText('Noch keine Zählung.');
  });
});

for (const [w, scheme] of [[390, 'light'], [360, 'dark']]) {
  test(`Z9 ${w} px ${scheme}: kein Querscroll, Tippflächen ≥ 44 px, Karte/Verlauf/Editor`, async ({ page }) => {
    await open(page, { size: w, scheme, logs: lgs(WOCHEN) });
    const c = card(page);
    await c.locator('[data-zact="1"]').click();
    await expect(c.locator('[data-zact="clear"]')).toBeVisible();
    await page.waitForTimeout(500);   /* Einblend-Animation der Karte abwarten, sonst misst die Höhe mitten im Skalieren */
    for (const sel of ['[data-zact="-1"]', '[data-zact="1"]', '.cz-n', '[data-zact="clear"]']) {
      const b = await c.locator(sel).first().boundingBox();
      expect(b, sel).not.toBeNull();
      expect(b.height, sel).toBeGreaterThanOrEqual(44);
      expect(b.width, sel).toBeGreaterThanOrEqual(44);
    }
    const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const shot = (n) => (process.env.BL_SHOTS ? page.waitForTimeout(500).then(() => page.screenshot({ path: `${process.env.BL_SHOTS}/${n}-${w}-${scheme}.png`, fullPage: true })) : null);
    expect(await over()).toBeLessThanOrEqual(0);
    await shot('karte');
    await tab(page, 'verlauf');
    expect(await over()).toBeLessThanOrEqual(0);
    await shot('verlauf');
    await tab(page, 'routinen');
    await root(page).locator('#routinenListe .row[data-rid="r_zahltest"]').click();
    await root(page).locator('.sheet [data-steps] li').nth(1).locator('summary').click();
    expect(await over()).toBeLessThanOrEqual(0);
    const sw = await root(page).locator('.sheet').evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(sw).toBeLessThanOrEqual(0);
    await shot('editor');
  });
}
