/* Artifact-Ziel: Google-Health-Connector als Health-Unterbau (PLAN-ARTIFACT 9.5). window.claude.use("mcp") ist simuliert. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openArtifact, go, st, hc, dump, writes, clearWrites, violations } from './helpers.mjs';

const NIGHTS = JSON.parse(fs.readFileSync(new URL('../fixtures/sleep-nights.json', import.meta.url), 'utf8')).sleep;

const CLOCK = '2026-11-01T12:00:00+01:00';
const open = (page, o = {}) => openArtifact(page, { mcp: {}, clock: CLOCK, ...o });
const mcpCalls = (page) => page.evaluate(() => window.__mcpCalls);
const sync = (page, o = {}) => page.evaluate((x) => BL.health.sync(x), o);

test.describe('Artifact: Google Health per Connector', () => {
  test('Datenabruf-Ansicht: Quelle Google Health, Abruf möglich, kein Einstellungen-Knopf', async ({ page }) => {
    const errors = await open(page);
    await go(page, 'abruf');
    const h = hc(page);
    await expect(h.locator('#srcName')).toHaveText('Google Health');
    await expect(h.locator('#connText')).toContainText('Google Health: Schlaf, Puls, HRV');
    await expect(h.locator('#connText')).toContainText('(nur lesen)');
    await expect(h.locator('#connText')).toContainText('Blutdruck kommt aus Google Drive');
    await expect(h.locator('#btnFetch')).toBeEnabled();
    await expect(h.locator('#btnFull')).toBeEnabled();
    await expect(h.locator('#btnSettings')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('1.9 (B4): Einstellungen → Gesundheitsdaten leitet auf den Abruf um; Abruf-Box (Auto-Sync, Zeitraum) im Menü, Knopf Einstellungen versteckt', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'gesund' }));
    await expect(hc(page).locator('#connText')).toContainText('Google Health: Schlaf, Puls, HRV');
    expect(await page.evaluate(() => BL.nav.current())).toBe('abruf');
    const h = hc(page);
    await expect(h.locator('#btnFetch')).toBeEnabled();
    await expect(h.locator('#btnSettings')).toBeHidden();
    await h.locator('#btnMore').click();
    await expect(h.locator('#hcAbrufBox')).toBeVisible();
    await expect(h.locator('#hcAuto')).toBeChecked();
    expect(errors).toEqual([]);
  });

  test('Sync: Dokumente im Format des Cloud-Jobs, Hauttemperatur, Schlaf google, zweiter Sync schreibt nichts', async ({ page }) => {
    const errors = await open(page, { seed: null });
    await page.evaluate(async () => { await BL.config.reset(); });
    const r1 = await sync(page);
    expect(r1.fehler).toEqual([]);
    expect(r1.ok).toEqual(['Ruhepuls', 'HRV', 'Schritte', 'Verbrannte Energie', 'Gewicht', 'Atmung', 'SpO2', 'Hauttemperatur', 'Schlaf', 'Blutdruck']);
    expect(r1.bp).toBe(0);   // Blutdruck kommt aus Google Drive (leerer Ordner im Test), siehe bp-drive.spec.mjs
    expect(r1.tage).toBeGreaterThan(100);
    expect(r1.schlaf).toBeGreaterThan(10);
    const tage = Object.values(await dump(page, 'hc_tage'));
    expect(tage.length).toBe(r1.tage);
    for (const d of tage) {
      expect(d.quelle).toBe('google-health');
      expect(d.prio).toBe(4);
      expect(d.datenquelle).toBe('Google Health');
    }
    const typen = [...new Set(tage.map((d) => d.typ))].sort();
    expect(typen).toEqual(['Atmung', 'Gewicht', 'HRV', 'Hauttemperatur', 'Ruhepuls', 'Schritte', 'SpO2', 'Verbrannte Energie']);
    const haut = tage.find((d) => d.typ === 'Hauttemperatur');
    expect(Object.keys(haut.felder)).toEqual(['Abweichung (°C)']);
    expect(haut.id).toBe('Hauttemperatur__' + haut.datum);
    const schlaf = Object.values(await dump(page, 'hc_schlaf'));
    expect(schlaf.length).toBe(r1.schlaf);
    for (const s of schlaf) { expect(s.id).toMatch(/_google$/); expect(s.src).toBe('google'); expect(s.quelle).toBe('google-health'); }
    const status = (await dump(page, 'hc_status')).letzter_abruf;
    expect(status).toMatchObject({ quelle: 'google-health', via: 'app', bp: 0, bp_via: 'drive', dateien: 0 });
    const calls = await mcpCalls(page);
    expect(calls.every((c) => c.server === 'Google Health' || c.server === 'Google Drive')).toBe(true);
    expect(calls.filter((c) => c.server === 'Google Drive' && c.tool === 'search_files').length).toBe(1);   // vier Blöcke teilen eine Suche
    expect(calls.map((c) => c.tool)).not.toContain('get_blood_pressure');
    expect(calls.map((c) => c.tool)).toContain('get_skin_temperature');
    expect(await violations(page)).toEqual([]);
    // zweiter Lauf: keine Schreibvorgänge auf Tages- und Schlafdokumente
    await clearWrites(page);
    const r2 = await sync(page);
    expect(r2.fehler).toEqual([]);
    expect(r2.tage).toBe(0);
    expect(r2.schlaf).toBe(0);
    const w = (await writes(page)).filter((x) => /hc_tage|hc_schlaf/.test(x));
    expect(w).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Schlaf 1.4: drei echte Nächte (Fitbit und Withings) -> 6 Dokumente, Withings über das Minutenraster erkannt, Nacht 09.01. = Withings', async ({ page }) => {
    const errors = await open(page, { seed: null, clock: '2026-01-10T12:00:00+01:00' });
    await page.evaluate(async (n) => { await BL.config.reset(); window.__ghSleep = n; }, NIGHTS);
    const r1 = await sync(page);
    expect(r1.fehler).toEqual([]);
    expect(r1.schlaf).toBe(6);
    const schlaf = Object.values(await dump(page, 'hc_schlaf'));
    expect(schlaf.length).toBe(6);
    // im Artifact bleibt src „google“ (Id endet auf _google); das Gerät ergibt sich aus dem Minutenraster
    for (const s of schlaf) { expect(s.id).toMatch(/_google$/); expect(s.src).toBe('google'); expect(s.quelle).toBe('google-health'); }
    const w = schlaf.filter((s) => s.geraet === 'withings');
    expect(w.length).toBe(3);
    expect(w.map((s) => s.schlaf).sort()).toEqual([569, 596, 631]);
    const f = schlaf.filter((s) => s.geraet === 'fitbit');
    expect(f.length).toBe(3);
    expect(f.find((s) => s.teile === 2)).toMatchObject({ datum: '2026-01-09', schlaf: 271, ohneDaten_min: 303, bett_min: 594 });
    const p = await page.evaluate(async () => { const db = await BL.store('hc_'); const rows = (await db.collection('schlaf').get()).docs.map((d) => d.data()); const x = BL.healthMap.pickSleep(rows); return Object.fromEntries(Object.keys(x).map((k) => [k, { q: x[k].quelle, g: x[k].grund, s: x[k].nacht.schlaf, t: x[k].nacht.tief }])); });
    expect(p).toEqual({
      '2026-01-07': { q: 'fitbit', g: 'fitbit', s: 614, t: 23 },
      '2026-01-08': { q: 'fitbit', g: 'fitbit', s: 558, t: 30 },
      '2026-01-09': { q: 'withings', g: 'fitbit_unvollstaendig_luecke', s: 596, t: 47 }
    });
    // zweiter Lauf: nichts mehr zu schreiben
    const r2 = await sync(page);
    expect({ schlaf: r2.schlaf, entfernt: r2.entfernt }).toEqual({ schlaf: 0, entfernt: 0 });
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('ein vom Cloud-Job geschriebenes, gleiches Dokument wird nicht überschrieben', async ({ page }) => {
    const errors = await open(page, { seed: null });
    await page.evaluate(async () => { await BL.config.reset(); });
    await sync(page);
    const pick = Object.values(await dump(page, 'hc_tage')).find((d) => d.typ === 'Ruhepuls');
    // so, als hätte der Job das Dokument geschrieben (gleiche Felder, zusätzliche Kennzeichnung)
    await page.evaluate(async (d) => { const db = await BL.store('hc_'); await db.collection('tage').doc(d.id).set(Object.assign({}, d, { job: true })); }, pick);
    await clearWrites(page);
    const r = await sync(page);
    expect(r.fehler).toEqual([]);
    const after = (await dump(page, 'hc_tage'))[pick.id];
    expect(after.job).toBe(true);
    expect((await writes(page)).filter((x) => x.endsWith('hc_tage/' + pick.id))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Verbindung abgelaufen: verständliche Meldung, Sync meldet nicht verfügbar', async ({ page }) => {
    const errors = await open(page, { mcp: { auth: 'needs_reauth' } });
    const r = await page.evaluate(async () => ({ av: await BL.health.available(), st: await BL.health.status(), sync: await BL.health.sync({}) }));
    expect(r.av.ok).toBe(false);
    expect(r.av.reason).toContain('abgelaufen');
    expect(r.av.reason).toContain('neu');
    expect(r.st.verbunden).toBe(false);
    expect(r.sync.nichtVerfuegbar).toBe(true);
    expect(r.sync.fehler[0]).toContain('abgelaufen');
    await go(page, 'abruf');
    await expect(hc(page).locator('#connText')).toContainText('abgelaufen');
    await expect(hc(page).locator('#btnFetch')).toBeDisabled();
    expect(await mcpCalls(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Fehler beim Aufruf (needs_reauth zur Laufzeit): Abbruch mit Meldung, keine Dokumente', async ({ page }) => {
    const errors = await open(page, { seed: null });
    await page.evaluate(async () => { await BL.config.reset(); });
    const first = await page.evaluate(() => BL.health.available());
    expect(first.ok).toBe(true);
    await page.evaluate(() => { window.__mcpFail = { code: 'needs_reauth' }; });
    // listTools schlägt nun fehl, der Zwischenspeicher hält 5 s: erst nach dem ersten Aufruf greift der Fehler
    const r = await sync(page);
    expect(r.nichtVerfuegbar).toBe(true);
    expect(r.fehler.length).toBe(1);
    expect(r.fehler[0]).toMatch(/neu|abgelaufen/);
    expect(Object.keys(await dump(page, 'hc_tage')).length).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Connector nicht verbunden: Hinweis mit Einstellungen -> Connectors', async ({ page }) => {
    const errors = await open(page, { mcp: { disconnected: true } });
    const av = await page.evaluate(() => BL.health.available());
    expect(av.ok).toBe(false);
    expect(av.reason).toContain('nicht verbunden');
    expect(av.reason).toContain('Connectors');
    expect(errors).toEqual([]);
  });

  test('mcp nicht verfügbar: Knöpfe inaktiv, Hinweis „in claude.ai öffnen“', async ({ page }) => {
    const errors = await openArtifact(page, { mcp: null, clock: CLOCK });
    await go(page, 'abruf');
    const h = hc(page);
    await expect(h.locator('#connText')).toContainText('claude.ai');
    await expect(h.locator('#btnFetch')).toBeDisabled();
    await expect(h.locator('#btnConnect')).toBeHidden();
    const s = await sync(page);
    expect(s.nichtVerfuegbar).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Auto-Sync ist standardmäßig an: ohne letzten Stand läuft er nach dem Start, ohne Freigabe-Dialog', async ({ page }) => {
    const errors = await open(page, { seed: null });
    await page.evaluate(async () => { await BL.config.reset(); });
    expect(await page.evaluate(() => BL.health.getSettings())).toMatchObject({ autoSync: true });
    await expect.poll(async () => (await mcpCalls(page)).length, { timeout: 15000 }).toBeGreaterThan(5);
    await expect.poll(async () => Object.keys(await dump(page, 'hc_tage')).length, { timeout: 15000 }).toBeGreaterThan(50);
    expect(errors).toEqual([]);
  });

  test('Auto-Sync: nicht, wenn der letzte Stand jünger als eine Stunde ist', async ({ page }) => {
    const errors = await open(page, { seed: { collections: { config: { health: { letzterSync: Date.parse(CLOCK) - 10 * 60e3 } } } } });
    await page.waitForTimeout(3600);   // der Start-Auslöser feuert nach 3 s
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(800);
    expect(await mcpCalls(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Auto-Sync: ausdrücklich ausgeschaltet läuft nichts, Rückkehr in die Seite startet bei eingeschaltetem Schalter', async ({ page }) => {
    const errors = await open(page, { seed: null });
    await page.evaluate(async () => { await BL.config.reset(); await BL.health.setSettings({ autoSync: false }); });
    await page.waitForTimeout(3600);
    expect(await mcpCalls(page)).toEqual([]);
    await go(page, 'abruf');
    await hc(page).locator('#btnMore').click();
    await expect(hc(page).locator('#hcAuto')).not.toBeChecked();
    await page.evaluate(() => BL.health.setSettings({ autoSync: true }));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(async () => (await mcpCalls(page)).length, { timeout: 15000 }).toBeGreaterThan(5);
    expect(errors).toEqual([]);
  });

  test('Pulszonen: Berechnung aus Minutenpuls erzeugt pz_tage und pz_naechte', async ({ page }) => {
    const errors = await open(page, { seed: null });
    await page.evaluate(async () => { await BL.config.reset(); });
    await sync(page);
    await go(page, 'koerper');
    await page.waitForTimeout(1500);
    const run = page.locator('#host-pz').getByRole('button', { name: /berechnen|aktualisieren|neu rechnen|Zonen/i }).first();
    if (await run.count()) await run.click().catch(() => {});
    await expect.poll(async () => Object.keys(await dump(page, 'pz_tage')).length, { timeout: 30000 }).toBeGreaterThan(0);
    await expect.poll(async () => Object.keys(await dump(page, 'pz_naechte')).length, { timeout: 30000 }).toBeGreaterThan(0);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
