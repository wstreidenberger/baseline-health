/* Artifact-Ziel: Tiefschlaf-Oberfläche (Paket T2, docs/SCHLAF-BONS-PLAN.md Abschnitt 5). Einstellungen -> Tiefschlaf ist vorhanden, config/schlaf lässt sich über die
   db-Capability schreiben, der Snapshot trägt die gewählte Methode und Heute zeigt denselben Text wie im Web. Daten: die drei echten Nächte (um 300 Tage zurück),
   Uhr fest auf 10.01.2026 12:00; 09.01.: Withings 47 min Tief bei 596 min Schlaf = 7,9 %. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openArtifact, go, dump, violations } from './helpers.mjs';

const GH = JSON.parse(fs.readFileSync(new URL('../fixtures/sleep-nights.json', import.meta.url), 'utf8'));

async function seed(page) {
  await page.evaluate(async (gh) => {
    await BL.backup.markStarted();
    const hc = {}; BL.healthMap.sleepDocs(gh, { quelle: 'health-connect' }).forEach((d) => { hc[d.id] = d; });
    await BL.storeAdmin.bulkSet('hc_schlaf', hc);
  }, GH);
}
const snap = (page) => page.evaluate(async () => { await BL.snapshot.build(); return (await BL.snapshot.get()).heute.schlaf; });

test.describe('Artifact: Tiefschlaf-Oberfläche', () => {
  test('Abschnitt in den Einstellungen, config/schlaf schreibbar, Snapshot und Heute folgen der Methode, „i“-Sheet mit Quellen', async ({ page }) => {
    const errors = await openArtifact(page, { seed: null, clock: '2026-01-10T12:00:00+01:00' });
    await seed(page);
    expect(await page.evaluate(() => typeof BL.sleepUi + '/' + typeof BL.sleepDeep + '/' + typeof BL.data.sleepNorms)).toBe('object/object/object');
    const s0 = await snap(page);
    expect(s0).toMatchObject({ datum: '2026-01-09', tief_min: 47, quelle: 'withings' });
    expect(s0.tief).toMatchObject({ methode: 'm2', wert: 7.9, einheit: '%' });
    await go(page, 'uebersicht');
    await expect(page.locator('#host-ov #cmpBox .cmp-row', { hasText: 'Schlaf' })).toContainText('Tief 7,9 %');

    await go(page, 'einstellungen', 'ext-schlaf');
    const st = page.locator('#host-st');
    await expect(st.locator('input[name="sd-methode"]')).toHaveCount(7);
    await expect(st.locator('input[name="sd-methode"][value="m2"]')).toBeChecked();
    await st.locator('[data-sd-opt="m1"] label').click();
    await expect.poll(async () => (await dump(page, 'config')).schlaf).toEqual({ v: 2, tief_methode: 'm1', eeg_kalibrierung: true, dauer_quelle: 'geraet' });
    await expect.poll(async () => page.evaluate(async () => { const d = await BL.snapshot.get(); return d && d.heute.schlaf.tief && d.heute.schlaf.tief.methode; })).toBe('m1');
    await go(page, 'uebersicht');
    await expect(page.locator('#host-ov #cmpBox .cmp-row', { hasText: 'Schlaf' })).toContainText('Tief 47 min');

    await go(page, 'einstellungen', 'ext-schlaf');
    await st.locator('[data-sd-opt="m5"] [data-sd-i]').click();
    const body = st.locator('[data-sd-info-body="m5"]');
    await expect(body).toBeVisible();
    await expect(body.locator('[data-sd-widerspruch]')).toContainText('Van Cauter 2000');
    expect(await body.innerText()).toMatch(/10\.1093\/sleep\/27\.7\.1255/);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Zeile „Tiefschlaf“ im Schlaf-Panel (Slot koerper:schlaf:rows) und Tabelle aller Methoden', async ({ page }) => {
    const errors = await openArtifact(page, { seed: null, clock: '2026-01-10T12:00:00+01:00' });
    await seed(page);
    await go(page, 'koerper', 'schlaf');
    const pz = page.locator('#host-pz');
    const row = pz.locator('#schlafExt [data-ext="tiefschlaf"]');
    await expect(row).toContainText('Tiefschlaf · Anteil am Schlaf %');
    await expect(row).toContainText('Tief 7,9 %');
    await row.locator('button').click();
    await expect(pz.locator('.sheet [data-sd-row]')).toHaveCount(7);
    await expect(pz.locator('.sheet [data-sd-row="m6"]')).toContainText('Fitbit');
    expect(errors).toEqual([]);
  });

  /* EEG-Kalibrierung (Paket E4): erfundene Nächte, drei Fitbit-Paare (EEG / Gerät: 60/40, 50/35, 55/38 am 05., 06., 08.01.), Fitbit-Nacht 09.01. mit 30 min */
  test('EEG-Kalibrierung: Schalter, Status, Textzusatz auf Heute und im Schlaf-Panel, Neubau nach „eeg“', async ({ page }) => {
    const errors = await openArtifact(page, { seed: null, clock: '2026-01-10T12:00:00+01:00' });
    await page.evaluate(async () => {
      await BL.backup.markStarted();
      const prev = (w) => new Date(Date.parse(w + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10);
      const hc = {}, ee = {};
      const dev = { '2026-01-05': 40, '2026-01-06': 35, '2026-01-08': 38, '2026-01-09': 30 }, eeg = { '2026-01-05': 60, '2026-01-06': 50, '2026-01-08': 55 };
      Object.keys(dev).forEach((w) => {
        const t = dev[w], start = Date.parse(prev(w) + 'T23:00:00+01:00'), ende = start + 480 * 60000;
        hc[w + '_2300_google'] = { id: w + '_2300_google', datum: w, start, ende, src: 'google', tief: t, rem: 100, leicht: 300, wach: 28, sonst: 0, schlaf: t + 400, quelle: 'health-connect', geraet: 'fitbit', bett_min: 480, daten_min: t + 428, ohneDaten_min: 0, phasen: '' };
      });
      Object.keys(eeg).forEach((w) => {
        const t = eeg[w], start = Date.parse(prev(w) + 'T23:05:00+01:00'), id = prev(w) + 'T2305';
        ee[id] = { id, datum: prev(w), zeit: '23:05', t: start, dauer_min: 470, art: 'schlaf', quelle: 'manuell', geraet: 'muse_s', schlaf: { aufwachtag: w, start, ende: start + 470 * 60000, bett_min: 470, schlaf_min: t + 400, tief: t, rem: 100, leicht: 300, wach: 30 } };
      });
      await BL.storeAdmin.bulkSet('hc_schlaf', hc);
      await BL.storeAdmin.bulkSet('eeg_sitzungen', ee);
    });
    const s = await snap(page);
    expect(s).toMatchObject({ datum: '2026-01-09', tief_min: 30, tief_quelle: 'kal' });
    expect(s.tief_eff_min).toBeGreaterThan(30);
    expect(s.tief).toMatchObject({ methode: 'm2', unsicher: true, params: { tief_quelle: 'kal', kal_n: 3 } });
    await go(page, 'uebersicht');
    await expect(page.locator('#host-ov #cmpBox .cmp-row', { hasText: 'Schlaf' })).toContainText('· EEG-kal. (n = 3)');
    await go(page, 'einstellungen', 'ext-schlaf');
    const st = page.locator('#host-st');
    await expect(st.locator('[data-sd-eeg-switch]')).toBeChecked();
    await expect(st.locator('[data-sd-eeg-dev="fitbit"]')).toContainText('Fitbit: Faktor');
    await expect(st.locator('[data-sd-eeg-dev="fitbit"]')).toContainText('n = 3 Nächte), unsicher');
    await expect(st.locator('[data-sd-eeg-dev="withings"]')).toHaveText('Withings: noch 0 von 3 Nächten mit EEG und Gerät');
    await st.locator('[data-sd-eeg-i]').click();
    const body = st.locator('[data-sd-eeg-info]');
    await expect(body).toContainText('kein Konfidenzintervall');
    await expect(body.locator('[data-sd-pairs="fitbit"] li')).toHaveCount(3);
    expect(await body.innerText()).toMatch(/10\.1093\/sleepadvances\/zpaf089/);
    await page.evaluate(() => BL.ui.closeAll());
    await st.locator('[data-sd-eeg-switch]').click();
    await expect.poll(async () => (await dump(page, 'config')).schlaf).toEqual({ v: 2, tief_methode: 'm2', eeg_kalibrierung: false, dauer_quelle: 'geraet' });
    await expect.poll(async () => page.evaluate(async () => (await BL.snapshot.get()).heute.schlaf.tief_quelle)).toBe('geraet');
    await go(page, 'koerper', 'schlaf');
    const row = page.locator('#host-pz #schlafExt [data-ext="tiefschlaf"]');
    await expect(row).toContainText('Tief');
    await expect(row).not.toContainText('EEG');
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe('Artifact: Schlafdauer auf Heute (P3)', () => {
  test('A1 Chip vorhanden, Umschalten schreibt config/schlaf über die db-Capability', async ({ page }) => {
    const errors = await openArtifact(page, { seed: null, clock: '2026-01-10T12:00:00+01:00' });
    await seed(page);
    await page.evaluate(async () => {
      await (await BL.store('')).doc('pz_naechte/2026-01-09').set({ datum: '2026-01-09', alg: 11, quelle: 'fitbit', eingeschraenkt: false, min: { schlaf: 359, wach: 20 } });
    });
    await snap(page);
    await go(page, 'uebersicht');
    const sc = page.locator('#host-ov #cmpBox .cmp-row', { hasText: 'Schlaf' });
    await expect(sc).toContainText('9:56');
    await expect(sc.locator('[data-sleep-src]')).toHaveText('Gerät');
    await sc.locator('[data-sleep-src]').click();
    await expect.poll(async () => (await dump(page, 'config')).schlaf).toMatchObject({ v: 2, dauer_quelle: 'puls' });
    await expect(sc).toContainText('5:59');
    await expect(sc.locator('[data-sleep-src]')).toHaveText('Puls');
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
