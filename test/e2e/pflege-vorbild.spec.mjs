/* Haut & Pflege im Stil-Vorbild (U6) und Protokolle ohne Sackgasse (U8): Karten mit Symbol, nummerierte Schritte, Varianten A/B mit Chip,
   Wochenleiste „Nächste 7 Tage“, Abend-Karte abends oben; neuer Tag öffnet das Reihen-Blatt; ein einziges Protokoll; keine Leiste ohne Routinen.
   Synthetische Daten, feste Uhr (So 2026-11-22). */
import { test, expect } from '@playwright/test';

async function open(page, { now, routinen = [] } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(now));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.backup && BL.care && BL.nav && BL.protokolle);
  await page.evaluate(async (rs) => {
    await BL.storeAdmin.clearAll(); await BL.backup.markStarted();
    for (const r of rs) await BL.care.saveRoutine(r);
  }, routinen);
  await page.evaluate(() => BL.nav.go('pflege'));
  await page.waitForFunction(() => { const r = BL.nav.root('pf'); return r && r.querySelector('[data-panel]'); });
  return errors;
}
const root = (page) => page.locator('#host-pf');
const S = (text, hinweis) => ({ text, hinweis });
const PLAN = [
  { name: 'Morgens · jeden Tag', stellen: ['gesicht'], rhythmus: { art: 'taeglich', slots: ['morgens'] }, seit: '2026-11-15', schritte: [S('Reinigung', 'lauwarm'), S('Azelaic Acid 10 %', 'Erbsengroß')] },
  { name: 'Abends A · BPO', stellen: ['gesicht'], rhythmus: { art: 'intervall', alle_tage: 2, anker: 'start', slots: ['abends'] }, seit: '2026-11-22', schritte: [S('Lotion'), S('Cordes BPO 5 %', 'dünn')] },
  { name: 'Abends B · Azelain', stellen: ['gesicht'], rhythmus: { art: 'intervall', alle_tage: 2, anker: 'start', slots: ['abends'] }, seit: '2026-11-21', schritte: [S('Lotion'), S('Azelaic Acid 10 %')] }
];

test.describe('Haut & Pflege: Stil-Vorbild', () => {
  test('Symbol, Nummern, Variantenrahmen und Datums-Chip; Wochenleiste mit Legende; kein „Morgens morgens“', async ({ page }) => {
    const errors = await open(page, { now: '2026-11-22T08:00:00+01:00', routinen: PLAN });
    const karten = root(page).locator('#heuteKarten .pf-card');
    await expect(karten).toHaveCount(3);                 /* Morgens, Abends A, „Nächste 7 Tage“ */
    const m = karten.nth(0);
    await expect(m.locator('h3')).toHaveText('Morgens · jeden Tag');
    await expect(m.locator('.pf-h > .ic')).toHaveCount(1);
    await expect(m.locator('.pf-cb').first()).toHaveAttribute('data-n', '1');
    await expect(m.locator('.pf-cb').nth(1)).toHaveAttribute('data-n', '2');
    const a = karten.nth(1);
    await expect(a).toHaveClass(/v-a/);
    await expect(a.locator('.pf-chip-d')).toHaveText('A: 22. · 24. · 26. · 28.');
    const w = karten.nth(2);
    await expect(w.locator('h3')).toHaveText('Nächste 7 Tage');
    await expect(w.locator('.pf-wd')).toHaveCount(7);
    await expect(w.locator('.pf-wd').nth(0)).toContainText('23.');
    await expect(w.locator('.pf-wd').nth(0).locator('em')).toHaveText('B');
    await expect(w.locator('.pf-wd').nth(1).locator('em')).toHaveText('A');
    await expect(w.locator('.pf-leg')).toHaveText('A = BPO · B = Azelain');
    expect(await root(page).locator('#heuteKarten').innerText()).not.toMatch(/morgens morgens/i);
    expect(errors).toEqual([]);
  });

  test('Abends steht die Abend-Karte oben; Haken und „Alles erledigt“ im Menü funktionieren wie vorher', async ({ page }) => {
    await open(page, { now: '2026-11-22T20:00:00+01:00', routinen: PLAN });
    const karten = root(page).locator('#heuteKarten .pf-card');
    await expect(karten.nth(0).locator('h3')).toHaveText('Abends A · BPO');
    await expect(karten.nth(1).locator('h3')).toHaveText('Morgens · jeden Tag');
    const cb = karten.nth(0).locator('.pf-cb').first();
    await cb.check();
    await expect(karten.nth(0).locator('.pill')).toHaveText('1/2');
    await cb.uncheck();
    await expect(karten.nth(0).locator('.pill')).toHaveText('0/2');
    await karten.nth(0).locator('.pf-menu > summary').click();
    await karten.nth(0).locator('[data-act=all]').click();
    await expect(karten.nth(0).locator('.pill')).toContainText('2/2');
    await expect(karten.nth(0)).toHaveClass(/fertig/);
  });

  test('Ohne Routinen steht keine Protokoll-Leiste über dem Leerzustand (P-23)', async ({ page }) => {
    await open(page, { now: '2026-11-22T08:00:00+01:00', routinen: [] });
    await expect(root(page).locator('#heuteLeer')).toBeVisible();
    await expect(root(page).locator('[data-ptbox]')).toBeHidden();
  });
});

test.describe('Protokolle: zweiter Tag ohne Sackgasse', () => {
  test('Neuer Tag in der Reihe öffnet das Reihen-Blatt mit der Frage; Regel bleibt „Fest“ bis zur Wahl (P-1)', async ({ page }) => {
    await open(page, { now: '2026-11-22T08:00:00+01:00', routinen: PLAN });
    await page.waitForFunction(() => BL.protokolle.eins('pflege', BL.util.day.ymd()));
    await page.evaluate(() => BL.protokolle.ui.neuBlatt(BL.nav.root('pf'), 'pflege'));
    const sheet = root(page).locator('.sheet');
    await sheet.locator('[data-art="tag"]').click();
    await sheet.locator('[data-ok]').click();
    await expect(root(page).locator('.sheet h3', { hasText: 'Wie wird gewechselt?' })).toBeVisible();
    const regel = await page.evaluate(() => BL.protokolle.reihenVon('pflege').map((r) => [r.protokolle.length, r.regel.art]));
    expect(regel[0]).toEqual([2, 'fest']);
  });

  test('Mit nur einem Protokoll ist „Neues Protokoll“ der Hauptknopf, ohne „Wechseln“ (P-15)', async ({ page }) => {
    await open(page, { now: '2026-11-22T08:00:00+01:00', routinen: PLAN });
    await page.waitForFunction(() => BL.protokolle.eins('pflege', BL.util.day.ymd()));
    await page.evaluate(() => BL.protokolle.ui.wechselBlatt(BL.nav.root('pf'), 'pflege'));
    const sheet = root(page).locator('.sheet');
    await expect(sheet.locator('[data-neu]')).toHaveText('Neues Protokoll');
    await expect(sheet.locator('[data-neu]')).not.toHaveClass(/ghost/);
    await expect(sheet.locator('[data-go]')).toHaveCount(0);
  });
});
