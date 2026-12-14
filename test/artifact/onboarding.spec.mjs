/* Artifact-Ziel: Einrichtung (P7, docs/ONBOARDING-PLAN.md D und G.6). Google Health über den simulierten Connector (window.claude.use("mcp")),
   Datenschutz-Satz für das Claude-Konto, kein Link auf die Datenschutzerklärung, kein PDF-Knopf. */
import { test, expect } from '@playwright/test';
import { openArtifact, violations, dump } from './helpers.mjs';

const CLOCK = '2026-11-01T12:00:00+01:00';
const open = (page, o = {}) => openArtifact(page, { seed: null, mcp: {}, clock: CLOCK, ...o });
const cur = '#host-ob .ob-card:not(.out)';
const card = (page, k) => page.locator(`#host-ob .ob-card[data-card="${k}"]:not(.out)`);
const act = (page, a) => page.locator(`${cur} [data-a="${a}"]`);
const doc = (page) => page.evaluate(async () => { const x = await (await BL.store()).doc('config/onboarding').get(); return x.exists ? JSON.parse(JSON.stringify(x.data())) : null; });

/** Paket A: Karte „Was willst du nutzen?“ mit „Alles einschalten“ beantworten (danach 1,5 s Sperre des nächsten Knopfs) */
async function bereicheAlle(page) {
  await expect(card(page, 'fokus')).toBeVisible();
  await act(page, 'alle').click();
  await expect(card(page, 'fokus')).toHaveCount(0);
  await page.waitForTimeout(1600);
}

test.describe('Artifact: Einrichtung', () => {
  test('Erststart: Datenschutz-Karte mit dem Artifact-Satz, „Mehr dazu“ ohne Link; kein PDF-Knopf', async ({ page }) => {
    const errors = await open(page);
    expect(await page.evaluate(() => [BL.firstRun, BL.nav.current()])).toEqual([true, 'einrichtung']);
    await expect(card(page, 'priv')).toBeVisible();
    await expect(card(page, 'priv').locator('.ob-h')).toHaveText('Deine Daten bleiben bei dir.');
    const lines = card(page, 'priv').locator('.ob-lines li');
    await expect(lines).toHaveCount(1);
    await expect(lines.first()).toHaveText('Diese Seite läuft in deinem Claude-Konto; Daten liegen in der Datenbank dieses Artifacts.');
    await act(page, 'mehr').click();
    const sheet = page.locator('#host-ob .sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('a, iframe')).toHaveCount(0);
    await expect(page.locator('#host-ob [data-a="pdf"], #host-ob :text("PDF")')).toHaveCount(0);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Google Health: verbinden, lesen, Ergebnis mit Tageszahl, Schritt erledigt; Schreibzugriffe nur auf die Daten der App', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await open(page);
    await act(page, 'next').click();
    await act(page, 'neu').click();
    await bereicheAlle(page);   // Paket A: erst „Was willst du nutzen?“
    await expect(card(page, 'health')).toBeVisible();
    await expect(act(page, 'connect')).toHaveText('Google Health verbinden');
    await expect(card(page, 'health')).toContainText('Google Health');
    await act(page, 'connect').click();
    await expect(card(page, 'health').locator('.ob-count')).toBeVisible({ timeout: 90000 });
    const tage = new Set(Object.values(await dump(page, 'hc_tage')).map((d) => d.datum)).size;      // Tage, nicht Dokumente (ein Dokument je Tag und Typ)
    expect(tage).toBeGreaterThan(100);
    await expect(card(page, 'health').locator('.ob-count')).toHaveText(tage.toLocaleString('de-DE'), { timeout: 5000 });
    expect((await doc(page)).schritte.health.status).toBe('erledigt');
    await act(page, 'next').click();
    await expect(card(page, 'geb')).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Connector nicht verbunden: Hinweis statt Sackgasse, „Ohne weiter“ führt zum Profil (Status übersprungen)', async ({ page }) => {
    const errors = await open(page, { mcp: { disconnected: true } });
    await act(page, 'next').click();
    await act(page, 'neu').click();
    await bereicheAlle(page);   // Paket A: erst „Was willst du nutzen?“
    await expect(card(page, 'health')).toBeVisible();
    await act(page, 'connect').click();
    await expect(card(page, 'health')).not.toContainText('Verbunden', { timeout: 15000 });
    await expect(act(page, 'ohne')).toBeVisible();
    await act(page, 'ohne').click();
    await expect(card(page, 'geb')).toBeVisible();
    expect((await doc(page)).schritte.health.status).toBe('uebersprungen');
    expect(errors).toEqual([]);
  });

  test('ohne Connector (mcp fehlt): Karte „Nur in der App“ entfällt nicht still, es gibt „Weiter“; Später weitermachen pausiert', async ({ page }) => {
    const errors = await openArtifact(page, { seed: null, mcp: null, clock: CLOCK });
    await act(page, 'next').click();
    await act(page, 'neu').click();
    await bereicheAlle(page);   // Paket A: erst „Was willst du nutzen?“
    await expect(page.locator(cur)).toBeVisible();
    await expect(page.locator(`${cur} .btn.primary`)).toHaveCount(1);
    await page.locator('#host-ob #obLater').click();
    await page.waitForFunction(() => BL.nav.current() === 'uebersicht');
    expect((await doc(page)).status).toBe('pausiert');
    expect(errors).toEqual([]);
  });
});
