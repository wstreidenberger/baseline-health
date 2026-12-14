/* Paket A, Teil A5 (docs/PLAN-2.0-PAKET-A.md, E17): fällige Pflege-Routinen sind Tagespunkte der Uhr (Marke, Zeile, „Als Nächstes“),
   die Karte „Haut & Pflege heute“ entfällt. Feste Uhr Mi 2026-11-04 12:00 (Berlin), synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-04T12:00:00+01:00';
const step = (id, text) => ({ id, produkt: null, text, produkt_name: '', hinweis: '' });
const R = (name, schritte, rhythmus, reihenfolge, extra = {}) => ({ name, stellen: [], schritte, rhythmus, seit: '2026-10-20', aktiv: true, reihenfolge, erinnerung: null, erstellt: '2026-10-20T08:00:00.000Z', t: 1, ...extra });
const ROUT = {
  gesicht: R('Gesicht', [step('a1', 'Reiniger'), step('a2', 'Creme'), step('a3', 'Sonnenschutz')], { art: 'taeglich', slots: ['morgens', 'abends'] }, 1),
  zaehne: R('Zähne', [step('z1', 'Zahnpasta'), step('z2', 'Zahnseide')], { art: 'taeglich', slots: ['abends'] }, 2),
  nachtraining: R('Nach dem Training', [step('t1', 'Duschgel')], { art: 'ereignis', ereignis: 'training', slots: [] }, 3)
};
const NUR_HAUT = { training: false, health: false, skin: true, coach: false };
const ALLE = { training: true, health: true, skin: true, coach: true };

const ov = (page) => page.locator('#host-ov');
const rows = (page) => ov(page).locator('#timeList .bl2-li');
const pf = (page) => ov(page).locator('#timeList .bl2-li[data-art="pflege"]');
const sheet = (page) => ov(page).locator('.sheet[role="dialog"]');
const getDoc = (page, p) => page.evaluate(async (p) => { const s = await BL.store(''); const d = await s.doc(p).get(); return d.exists ? JSON.parse(JSON.stringify(d.data())) : null; }, p);

async function start(page, ids, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.care && BL.bereiche && BL.i18n && BL.i18n.isReady());
  if (o.fixture) await loadFixture(page, { reload: false }); else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async (rs) => {
    const s = await BL.store('');
    for (const [id, r] of rs) await s.doc('pf_routinen/' + id).set(r);
    await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ }
  }, ids.map((i) => [i, ROUT[i]]));
  await page.evaluate(async (b) => { await BL.bereiche.setzeAlle(b); try { await BL.snapshot.build(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); }, o.b || NUR_HAUT);
  await expect(ov(page).locator('#dialBox .h3-sum')).toBeVisible({ timeout: 15000 });
  return errors;
}

test.describe('Pflege auf der Uhr: nur Haut', () => {
  test('zwei Routinen: Marken an den richtigen Zeiten, Zeilen, Satz, keine Karte', async ({ page }) => {
    const errors = await start(page, ['gesicht', 'zaehne']);
    await expect(pf(page)).toHaveCount(3, { timeout: 10000 });
    await expect(ov(page).locator('[data-ext="pflege"]')).toHaveCount(0);
    /* Zeiten: morgens 09:00, abends = Bettzeit (22:30) minus 3 h = 19:30 */
    await expect(pf(page).locator('time')).toHaveText(['09:00', '19:30', '19:30']);
    await expect(pf(page).locator('b')).toHaveText(['Gesicht morgens', 'Gesicht abends', 'Zähne abends']);
    await expect(pf(page).locator('> span')).toHaveText(['0/3', '0/3', '0/2']);
    /* 2.35.0 (B11): keine Tagesuhr mehr; der Satz oben zählt die offenen Punkte */
    await expect(ov(page).locator('.h3-kopf')).toHaveText('Noch 3 Punkte offen');
    expect(errors).toEqual([]);
  });

  test('erledigt und offen kommen aus dem Bestand; Satz zählt mit; ausgelassen zählt als erledigt', async ({ page }) => {
    const errors = await start(page, ['gesicht', 'zaehne']);
    await expect(pf(page)).toHaveCount(3, { timeout: 10000 });
    await page.evaluate(() => BL.care.log({ routine: 'zaehne', slot: 'abends' }));   /* alle Schritte */
    await expect(ov(page).locator('.h3-kopf')).toHaveText('Noch 2 Punkte offen', { timeout: 10000 });
    const zeile = pf(page).filter({ hasText: 'Zähne abends' });
    await expect(zeile).toHaveClass(/is-done/);
    await expect(zeile).toHaveAttribute('aria-label', /Zähne abends, erledigt/);
    await expect(pf(page).filter({ hasText: 'Gesicht morgens' })).not.toHaveClass(/is-done/);
    await page.evaluate(() => BL.care.log({ routine: 'gesicht', slot: 'morgens', schritte: ['a1'] }));
    await expect(pf(page).filter({ hasText: 'Gesicht morgens' }).locator('> span')).toHaveText('1/3', { timeout: 10000 });
    await expect(ov(page).locator('.h3-kopf')).toHaveText('Noch 2 Punkte offen');
    await page.evaluate(() => BL.care.skip({ routine: 'gesicht', slot: 'abends' }));
    await expect(ov(page).locator('.h3-kopf')).toHaveText('Noch 1 Punkt offen', { timeout: 10000 });
    await expect(pf(page).filter({ hasText: 'Gesicht abends' }).locator('> span')).toHaveText('ausgelassen');
    await page.evaluate(() => BL.care.log({ routine: 'gesicht', slot: 'morgens' }));
    await expect(ov(page).locator('.h3-kopf')).toHaveText('Alles erledigt.', { timeout: 10000 });
    await expect(ov(page).locator('#nextBox')).toContainText('Alles erledigt.');   /* es gab Punkte, alle erledigt: die Karte steht */
    expect(errors).toEqual([]);
  });

  test('Als Nächstes: frühester offener Punkt, Knopf „Öffnen“ führt zur Routine und schreibt nichts', async ({ page }) => {
    const errors = await start(page, ['gesicht', 'zaehne']);
    await expect(pf(page)).toHaveCount(3, { timeout: 10000 });
    const next = ov(page).locator('#nextBox');
    await expect(next).toContainText(/Seit 09:00 offen|Jetzt dran · geplant für 09:00/);
    await expect(next).toContainText('Gesicht morgens');
    const knopf = next.locator('[data-act="next"]');
    await expect(knopf).toHaveText(/Öffnen/);
    await knopf.click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('.cr-c').first()).toHaveAttribute('data-key', 'gesicht:morgens');
    expect(await getDoc(page, 'pf_log/2026-11-04_gesicht_morgens')).toBeNull();
    await sheet(page).locator('.cr-cb[data-key="gesicht:morgens"]').first().check();
    await sheet(page).locator('[data-sheet-close]').first().click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await getDoc(page, 'pf_log/2026-11-04_gesicht_morgens')).toMatchObject({ schritte: { a1: true } });
    /* ein Tipp auf die Zeile öffnet dasselbe Blatt mit der Kombination zuerst */
    await pf(page).filter({ hasText: 'Zähne abends' }).click();
    await expect(sheet(page).locator('.cr-c').first()).toHaveAttribute('data-key', 'zaehne:abends');
    expect(errors).toEqual([]);
  });

  test('Routine ohne Tageszeit: Zeile am Ende ohne Zeit und ohne Marke, Hinweis „Training ist ausgeblendet.“ als Unterzeile', async ({ page }) => {
    const errors = await start(page, ['gesicht', 'nachtraining']);
    await expect(pf(page)).toHaveCount(3, { timeout: 10000 });
    const last = pf(page).last();
    await expect(last.locator('b')).toContainText('Nach dem Training');
    await expect(last.locator('.bl2-li-sub')).toHaveText('Training ist ausgeblendet.');
    await expect(last.locator('time')).toHaveText('');
    expect(await rows(page).last().getAttribute('data-art')).toBe('pflege');
    await expect(ov(page).locator('.h3-kopf')).toHaveText('Noch 3 Punkte offen');
    /* der Hinweis steht nicht mehr als eigene Karte */
    await expect(ov(page).locator('[data-ext="pflege"], .pk-note')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Heute nichts fällig, wenn keine Routine fällig ist', async ({ page }) => {
    const errors = await start(page, []);
    await expect(ov(page).locator('.h3-kopf')).toHaveText('Heute steht nichts an.', { timeout: 10000 });
    await expect(pf(page)).toHaveCount(0);
    /* keine Karte „Alles erledigt.“: es gab heute keine Punkte */
    await expect(ov(page).locator('#nextBox')).toBeEmpty();
    await expect(ov(page).locator('.wrap')).not.toContainText('Alles erledigt');
    /* keine Datenquelle in „Datenstand“: weder „Stand“ im Kopf noch die Faltzeile */
    await expect(ov(page).locator('#fold-data')).toBeHidden();
    expect(await page.evaluate(() => BL.ui.barState('ov').ctx), 'kein „Stand …“ im Kopf').toBe('');
    expect(errors).toEqual([]);
  });

  test('Pflege-Modul ausgeblendet: keine Punkte, Satz „Heute nichts fällig.“', async ({ page }) => {
    const errors = await start(page, ['gesicht', 'zaehne']);
    await expect(pf(page)).toHaveCount(3, { timeout: 10000 });
    await page.evaluate(() => BL.config.save({ modules: { pflege: { visible: false } } }));
    await expect(pf(page)).toHaveCount(0, { timeout: 10000 });
    await expect(ov(page).locator('.h3-kopf')).toHaveText('Heute steht nichts an.');
    expect(errors).toEqual([]);
  });
});

test.describe('Pflege auf der Uhr: alle Bereiche', () => {
  test('Pflege-Punkte stehen neben den anderen, die Karte gibt es nicht mehr', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, ['gesicht', 'zaehne'], { fixture: true, b: ALLE });
    await expect(pf(page)).toHaveCount(3, { timeout: 15000 });
    const arts = await rows(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-art')));
    expect(arts.filter((a) => a !== 'pflege').length).toBeGreaterThan(0);   /* Einnahme, Check-in, Ernährung, Schlafen … */
    expect(arts).toContain('checkin');
    expect(arts).toContain('schlafen');
    await expect(ov(page).locator('[data-ext="pflege"]')).toHaveCount(0);
    await expect(ov(page).locator('.wrap')).not.toContainText('Haut & Pflege heute');
    /* mit allen Bereichen bleibt die Faltzeile „Datenstand“ */
    await expect(ov(page).locator('#fold-data')).toBeVisible();
    expect(await page.evaluate(() => BL.ui.barState('ov').ctx)).toMatch(/^Stand /);
    expect(errors).toEqual([]);
  });

  test('Marken bündeln wie die anderen: Pflege 19:30 liegt in einer gemeinsamen Marke mit anderen Punkten desselben Zeitpunkts', async ({ page }) => {
    const errors = await start(page, ['gesicht', 'zaehne'], { b: ALLE });
    await expect(pf(page)).toHaveCount(3, { timeout: 15000 });
    const d = await page.evaluate(() => BL.heute.buendeln([{ zeit: 1170 }, { zeit: 1170 }, { zeit: 540 }], 310).map((g) => g.n));
    expect(d).toEqual([1, 2]);
    expect(errors).toEqual([]);
  });
});

for (const w of [375, 320]) {
  test(`Zeitliste mit Pflege, ${w} px: kein Querscroll, Zeilen mindestens 44 px, Unterzeile ungekürzt`, async ({ page }) => {
    const errors = await start(page, ['gesicht', 'nachtraining'], { size: w });
    await expect(pf(page)).toHaveCount(3, { timeout: 10000 });
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    expect(m.sw).toBeLessThanOrEqual(m.iw);
    for (let i = 0; i < await pf(page).count(); i++) {
      const b = await pf(page).nth(i).boundingBox();
      expect(b.height).toBeGreaterThanOrEqual(43.5);
      expect(b.x + b.width).toBeLessThanOrEqual(w + 0.5);
    }
    expect(await pf(page).last().locator('.bl2-li-sub').evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    expect(errors).toEqual([]);
  });
}
