/* Zusammenführung 1.9.0 (B6): Prüfungen, die erst nach dem Merge von 1.8.1, B1+B4, B5+B2 und B3 sinnvoll sind.
   Suche: „Einkauf“ genau einmal (Slot aus B3), „Werte“/„Report“ führen in die Blutwerte-Reiter (bw.tab.*), „Pulszonen“ öffnet Körper → Erholung mit offener Karte.
   Heute: einklappbare Karten zusammen mit allen Karten aus 1.8 (Haut & Pflege, Supps & Meds) und dem Blutdruck-Hinweis aus 1.8.1. Synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-09T11:00:00Z';   /* Montag, 12:00 Uhr in Berlin */
const S = (page) => page.locator('#bl-search');
const rows = (page) => S(page).locator('.bls-row');
const texts = (page) => rows(page).evaluateAll((n) => n.map((b) => [b.querySelector('b').textContent, (b.querySelector('small') || {}).textContent || '']));
const step = (id, text) => ({ id, produkt: null, text, produkt_name: '', hinweis: '' });
const ROUTINE = { name: 'Gesicht', stellen: [], schritte: [step('a1', 'Reiniger'), step('a2', 'Creme')], rhythmus: { art: 'taeglich', slots: ['morgens', 'abends'] }, seit: '2026-10-20', aktiv: true, reihenfolge: 1, erinnerung: null, erstellt: '2026-10-20T08:00:00.000Z', t: 1 };

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.search && BL.care && BL.intake && BL.i18n && BL.i18n.isReady());
  await loadFixture(page, { reload: false });
  await page.evaluate(async ([r, bpAlt]) => {
    const s = await BL.store('');
    await s.doc('pf_routinen/gesicht').set(r);
    if (bpAlt) {
      await s.doc('hc_status/letzter_abruf').set({ t: Date.now() - 3600e3, via: 'app', quelle: 'google-health', bp_via: 'drive', bp: 0, gh_typen: [], fehler: [], hinweise: [] });
      await s.doc('hc_blutdruck/2026-11-02T080000').set({ id: '2026-11-02T080000', datum: '2026-11-02', zeit: '08:00', t: 1, sys: 120, dia: 75, puls: null, quelle: 'drive' });
    }
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.ov.fold'); } catch (e) { /* egal */ }
  }, [ROUTINE, !!o.bp]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.search && BL.i18n && BL.i18n.isReady() && BL.config && BL.care && BL.intake);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
  await page.waitForTimeout(1500);
  return errors;
}
async function search(page, q) {
  if (!(await S(page).count())) await page.evaluate(() => BL.search.open());
  await expect(S(page)).toBeVisible();
  await S(page).locator('.bls-in').fill(q);
  await page.waitForTimeout(350);
}
const closeSearch = (page) => page.keyboard.press('Escape');

test.describe('Zusammenführung 1.9.0', () => {
  test('Suche: „Einkauf“ genau ein Treffer (Aktion aus dem Slot von B3), er öffnet das Quellen-Blatt oder den Coach-Weg', async ({ page }) => {
    const errors = await start(page);
    await search(page, 'Einkauf');
    const t = await texts(page);
    const akt = t.filter(([a]) => /Einkauf oder Bon einlesen/.test(a));
    expect(akt, JSON.stringify(t)).toHaveLength(1);
    expect(t.filter(([a]) => /Einkauf per Coach einlesen/.test(a))).toHaveLength(0);   /* alter fester Eintrag ist weg */
    await closeSearch(page);
    expect(errors).toEqual([]);
  });

  test('Suche: „Werte“ und „Report“ führen in die Blutwerte-Reiter', async ({ page }) => {
    const errors = await start(page);
    for (const [q, sub, label] of [['Werte', 'werte', 'Werte'], ['Altersuhren', 'altersuhren', 'Altersuhren'], ['Report', 'report', 'Report']]) {
      await search(page, q);
      const t = await texts(page);
      const hit = t.find(([a, b]) => a === label && /Blutwerte/.test(b));
      expect(hit, q + ' ' + JSON.stringify(t)).toBeTruthy();
      await rows(page).filter({ hasText: 'Blutwerte' }).filter({ has: page.locator('b', { hasText: new RegExp('^' + label + '$') }) }).first().click();
      await expect(S(page)).toHaveCount(0);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => BL.nav.current()), q).toMatch(/^blutwerte/);
      await expect(page.locator('#host-bw [data-panel-for="' + sub + '"]'), q).toHaveAttribute('aria-pressed', 'true');
      await page.evaluate(() => { BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
    }
    expect(errors).toEqual([]);
  });

  test('Suche: „Pulszonen“ öffnet Körper → Erholung mit offener Zonen-Karte', async ({ page }) => {
    const errors = await start(page);
    await search(page, 'Pulszonen');
    const t = await texts(page);
    expect(t.some(([a, b]) => /Pulszonen/.test(a) && /Körper/.test(b)), JSON.stringify(t)).toBe(true);
    await rows(page).filter({ hasText: 'Körper' }).filter({ has: page.locator('b', { hasText: /Pulszonen/ }) }).first().click();
    await expect(S(page)).toHaveCount(0);
    await page.waitForTimeout(700);
    await expect(page.locator('#host-pz [data-panel-for="erholung"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => BL.nav.root('pz').getElementById('zonenCard').open)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Heute: einklappbar zusammen mit Haut & Pflege, Supps & Meds und dem Blutdruck-Hinweis aus 1.8.1', async ({ page }) => {
    const errors = await start(page, { bp: true });
    const ov = page.locator('#host-ov');
    await expect(ov.locator('#timeList .bl2-li[data-art="pflege"]').first()).toBeVisible({ timeout: 15000 });   /* A5: die Pflege-Routinen sind Punkte der Uhr, nicht mehr eine Karte */
    await expect(ov.locator('[data-ext="einnahme"] > section')).toBeVisible();
    /* D2: der Blutdruck-Hinweis steht als Hinweiszeile; die Karten der Erweiterungen liegen im (hier geöffneten) Abschnitt „Werte“ und klappen einzeln */
    await expect(ov.locator('#hintBox .bl2-hint')).toContainText('Blutdruck nicht aktuell');
    const kopf = ov.locator('[data-ext="einnahme"] > section > .fold-h > .fold-t, [data-ext="einnahme"] > section > header > .fold-t').first();
    await expect(kopf).toHaveAttribute('aria-expanded', 'true');
    await kopf.click();
    await expect(kopf).toHaveAttribute('aria-expanded', 'false');
    await expect(ov.locator('[data-ext="einnahme"] > section .pk-chip').first()).toBeHidden();
    await expect(ov.locator('#timeList .bl2-li[data-art="pflege"]').first()).toBeVisible();   /* andere Einträge unberührt */
    await kopf.click();
    await expect(ov.locator('[data-ext="einnahme"] > section .pk-chip').first()).toBeVisible();
    const n = await ov.locator('.fold-t').count();
    expect(n, 'A5: nur noch die Karte Supps & Meds hat einen Kopfknopf (früher zwei mit Haut & Pflege)').toBe(1);
    expect(errors).toEqual([]);
  });
});
