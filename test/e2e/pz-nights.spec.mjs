/* pz-Fenster (Paket S2): Nachtrahmen aus zusammengeführten Fitbit-Teilen, Wach aus allen Teilen, Lücken als „ohne Daten“, Withings-Rahmen nach der
   Vollständigkeitsregel, alg 12, Slot koerper:schlaf:rows. Mock: die drei echten Nächte (test/fixtures/sleep-nights-hc.json, 300 Tage zurückverschoben,
   Aufwachtage 07., 08., 09.01.2026) plus synthetischer Minutenpuls (60 ± 5 bpm, mit Min/Max je Minute) und zwölf synthetische Fitbit-Nächte davor,
   damit die Kalibrierung (ab 10 Nächten) läuft. Die Uhr steht fest auf 10.01.2026 12:00 (Europe/Berlin). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const FX = JSON.parse(fs.readFileSync(new URL('../fixtures/sleep-nights-hc.json', import.meta.url), 'utf8'));
const EEG = JSON.parse(fs.readFileSync(new URL('../fixtures/eeg-nights-sample.json', import.meta.url), 'utf8'));

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(FX.now));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.store && BL.storeAdmin && BL.health && BL.healthMap && BL.nav);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); BL.health.setMock(null); await BL.health.setSettings({ autoSync: false }); });
  await page.evaluate(() => BL.nav.go('koerper'));
  await page.waitForSelector('#host-pz #btnRun');
  return errors;
}
const dump = (page, coll) => page.evaluate((c) => BL.storeAdmin.dump(c), coll);

/* Mock setzen: ohneWithings entfernt die Withings-Sitzungen (nur Fitbit) */
async function installMock(page, ohneWithings) {
  await page.evaluate(({ fx, ohneWithings }) => {
    const FIT = 'com.fitbit.FitbitMobile';
    let seed = 4711; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const iso = (t) => new Date(t).toISOString();
    const hr = [];
    const push = (t, v) => hr.push({ dataType: 'heartRate', value: Math.round(v), unit: 'bpm', startDate: iso(t), endDate: iso(t), sourceId: FIT, sourceName: FIT });
    for (let d = 20; d <= 40; d++) {   /* 20.12.2025 bis 09.01.2026 (Dezember hat 31 Tage) */
      for (let m = 0; m < 1440; m++) {
        const t = new Date(2025, 11, d, 0, m).getTime(), v = 60 + 5 * Math.sin(m / 41) + 2 * (rnd() - 0.5);
        push(t + 10000, v - 1); push(t + 40000, v + 1);
      }
    }
    const sleep = fx.samples.sleep.filter((s) => !(ohneWithings && /withings/.test(s.sourceId)));
    const plan = [['light', 50], ['deep', 40], ['light', 60], ['rem', 30], ['light', 60], ['deep', 30], ['light', 60], ['rem', 40], ['awake', 5], ['light', 105]];
    for (let w = 26; w <= 37; w++) {   /* Aufwachtage 26.12.2025 bis 06.01.2026, acht Stunden ab 23:00 */
      let t = new Date(2025, 11, w - 1, 23, 0).getTime();
      const start = t, stages = plan.map(([stage, min]) => { const a = iso(t); t += min * 60000; return { startDate: a, endDate: iso(t), stage, durationMinutes: min }; });
      sleep.push({ dataType: 'sleep', value: 480, unit: 'minute', startDate: iso(start), endDate: iso(t), sourceId: FIT, sourceName: FIT, stages, hasStageData: true });
    }
    BL.health.setMock({ platform: 'android', samples: { heartRate: hr, sleep } });
  }, { fx: FX, ohneWithings: !!ohneWithings });
}
async function run(page) {
  await page.locator('#host-pz #btnRun').click();
  await expect.poll(() => page.evaluate(async () => (await (await BL.store('pz_')).doc('status/letzter_lauf').get()).exists), { timeout: 120000 }).toBe(true);
  const st = (await dump(page, 'pz_status')).letzter_lauf;
  expect(st.fehler).toEqual([]);
}

test.describe('pz: Nächte aus zusammengeführten Teilen', () => {
  test('05.11.-Nacht (09.01.): Withings-Rahmen, Lücke zählt nie als Schlaf, 04.11. Fitbit, Kalibrierung alg 12, Slot, Spalte Teile', async ({ page }) => {
    const errors = await open(page);
    await installMock(page, false);
    await run(page);
    const roh = await dump(page, 'pz_roh'), naechte = await dump(page, 'pz_naechte'), kal = (await dump(page, 'pz_kalibrierung')).aktuell;

    const n9 = naechte['2026-01-09'];
    expect(n9).toMatchObject({ alg: 12, rahmen: 'withings', quelle: 'withings', grund: 'fitbit_unvollstaendig_luecke', eingeschraenkt: true });
    expect(n9.fitbit).toMatchObject({ teile: 2, ohneDaten: 303, luecke: 1, bett_min: 594, daten_min: 291, schlaf: 271, tief: 21, rem: 37, leicht: 213, wach: 20 });
    expect(n9.withings).toMatchObject({ teile: 1, schlaf: 596, tief: 47, bett_min: 627 });
    expect(n9.min.fenster).toBe(627);          // nicht mehr 386 (Teil 1 allein)
    expect(n9.min.fenster).not.toBe(386);
    expect(roh['2026-01-09']).toMatchObject({ quelle: 'withings' });
    expect(roh['2026-01-09'].hr.length).toBe(627);
    expect(roh['2026-01-09'].nd.length).toBe(627);

    const n8 = naechte['2026-01-08'];
    expect(n8).toMatchObject({ alg: 12, rahmen: 'fitbit', quelle: 'fitbit', grund: 'fitbit', eingeschraenkt: false });
    expect(n8.min.fenster).toBe(572);
    expect(naechte['2026-01-07']).toMatchObject({ rahmen: 'fitbit', eingeschraenkt: false });

    /* Kalibrierung ohne eingeschränkte Nächte: zwölf synthetische + 07. und 08.01. */
    expect(kal.alg).toBe(12);
    expect(kal.n).toBe(14);

    /* Anzeige: Titel nennt Rahmen und Grund, Spalte Teile zeigt 2, Slot-Host nimmt Einträge auf */
    await page.evaluate(() => BL.ui.ext.add('koerper:schlaf:rows', { id: 'test-zeile', order: 10, icon: 'check', label: 'Testzeile Schlaf', onTap: () => {} }));
    await expect(page.locator('#host-pz #schlafExt')).toContainText('Testzeile Schlaf');
    await page.locator('#host-pz #stable tbody tr:first-child').dispatchEvent('click');   // jüngste Nacht (09.01.) wählen
    await expect(page.locator('#host-pz #rahmenInfo')).toContainText('Rahmen Withings (Fitbit-Nacht unvollständig: 303 min ohne Daten)');
    await expect(page.locator('#host-pz #stable tbody tr:first-child td.teile')).toHaveText('2');
    await expect(page.locator('#host-pz #stable thead th', { hasText: 'Teile' })).toHaveCount(1);
    /* 1.6.2: eingeschränkte Nacht mit Withings -> Kopfkarte und Diagramm zeigen die Withings-Phasen statt des Puls-Index */
    await expect(page.locator('#host-pz #nLast .big')).toContainText('9:56');
    await expect(page.locator('#host-pz #nLast .idx')).toContainText('Phasen von Withings');
    await expect(page.locator('#host-pz #nLast .idx')).not.toContainText('sicher');
    await expect(page.locator('#host-pz #nLast .phaselegend')).toContainText('0:47');
    await expect(page.locator('#host-pz #slegend')).toContainText('Phasen von Withings');

    /* 1.6.3: Die Artifact-Datenbank liefert Schlüssel sortiert. Ein zweiter Lauf mit unveränderten Daten schreibt keine Nacht neu (vorher: alle, Seite sprang). */
    await page.evaluate(async () => {
      const db = await BL.store('pz_'), snap = await db.collection('naechte').get();
      const sortDeep = (v) => Array.isArray(v) ? v.map(sortDeep) : (v && typeof v === 'object') ? Object.keys(v).sort().reduce((o, k) => { o[k] = sortDeep(v[k]); return o; }, {}) : v;
      for (const d of snap.docs) await db.collection('naechte').doc(d.id).set(sortDeep(d.data()));
    });
    const t1 = (await dump(page, 'pz_status')).letzter_lauf.t;
    await page.clock.setFixedTime(new Date(new Date(FX.now).getTime() + 60000));
    await page.locator('#host-pz #btnRun').click();
    await expect.poll(async () => (await dump(page, 'pz_status')).letzter_lauf.t, { timeout: 120000 }).not.toBe(t1);
    expect((await dump(page, 'pz_status')).letzter_lauf.naechte).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Nur Fitbit (kein Withings): Rahmen = zusammengeführte Sitzung (594 min), Lücke und phasenlose Minuten in nd, nie Schlaf, Nacht eingeschränkt', async ({ page }) => {
    const errors = await open(page);
    await installMock(page, true);
    await run(page);
    const roh = await dump(page, 'pz_roh'), naechte = await dump(page, 'pz_naechte');
    const r = roh['2026-01-09'], n = naechte['2026-01-09'];
    expect(r.quelle).toBe('fitbit');
    expect((r.ende - r.start) / 60000).toBe(594);
    expect(r.hr.length).toBe(594);
    const nd = r.nd.reduce((a, b) => a + b, 0);
    expect(nd).toBeGreaterThanOrEqual(300);    // 303 Minuten ohne Daten, darunter die Lücke von 1 Minute zwischen den Teilen
    expect(nd).toBeLessThanOrEqual(306);
    const gap = Math.round((Date.parse('2026-01-09T05:03:00Z') - Date.parse('2026-01-09T05:02:00Z')) / 60000);
    expect(gap).toBe(1);
    const gi = Math.round((Date.parse('2026-01-09T05:02:00Z') - r.start) / 60000);   // erste Minute der Lücke
    expect(r.nd[gi]).toBe(1);
    expect(n).toMatchObject({ alg: 12, rahmen: 'fitbit', grund: 'nur_fitbit', eingeschraenkt: true });
    expect(n.fitbit).toMatchObject({ teile: 2, luecke: 1, ohneDaten: 303 });
    expect(n.min.ohneDaten).toBeGreaterThanOrEqual(nd);
    expect(n.min.schlaf).toBeLessThanOrEqual(n.min.fenster - n.min.ohneDaten);
    expect(n.ndSegs).toMatch(/N\d+/);
    await page.locator('#host-pz #stable tbody tr:first-child').dispatchEvent('click');
    await expect(page.locator('#host-pz #rahmenInfo')).toContainText('Rahmen Fitbit (2 Teile)');
    await expect(page.locator('#host-pz #nchart rect.nd').first()).toBeAttached();
    expect(errors).toEqual([]);
  });
});

/* Kalibrierziel des Puls-Index (Paket E1, PLAN-EEG-SCHLAF 3.7): EEG-Nächte aus test/fixtures/eeg-nights-sample.json (erfunden; sieben gültige Nächte, Aufwachtage 22.12.–10.01.).
   Gewichteter Median der Tiefschlafminuten (Halbwertszeit 45 Tage, Stand 10.01.): 44 49 52 57 58,5 61 63 mit Gewichten 0,857 0,941 0,747 1,0 0,884 0,818 0,955 -> Summe 6,202,
   Hälfte 3,101, kumuliert 0,857 / 1,798 / 2,545 / 3,545 -> Median 57 min. */
test.describe('pz: Kalibrierziel aus EEG-Nächten', () => {
  test('ohne EEG-Nächte Standard 75 (unverändert, alg 12); mit sieben Nächten Ziel 57 und Neukalibrierung; Schalter aus -> wieder 75', async ({ page }) => {
    const errors = await open(page);
    await installMock(page, false);
    await run(page);
    let kal = (await dump(page, 'pz_kalibrierung')).aktuell;
    expect(kal).toMatchObject({ alg: 12, n: 14, zielTief: 75, ziel_quelle: 'standard', ziel_n: 0 });
    await expect(page.locator('#host-pz #kalZiel')).toHaveText('Kalibrierziel 75 min (Standard)');
    const cD75 = kal.cD;

    /* sieben EEG-Nächte speichern, erneut berechnen: Ziel weicht um mehr als 5 min ab -> neu kalibriert (ALG bleibt 12) */
    await page.evaluate(async (docs) => { const db = await BL.store(''); for (const d of docs) await db.collection('eeg_sitzungen').doc(d.id).set(d); }, EEG.docs);
    await page.locator('#host-pz #btnRun').click();
    await expect.poll(async () => ((await dump(page, 'pz_kalibrierung')).aktuell || {}).zielTief, { timeout: 120000 }).toBe(57);
    kal = (await dump(page, 'pz_kalibrierung')).aktuell;
    expect(kal).toMatchObject({ alg: 12, n: 14, zielTief: 57, ziel_quelle: 'eeg', ziel_n: 7 });
    expect(kal.cD).toBeLessThan(cD75);
    await expect(page.locator('#host-pz #kalZiel')).toHaveText('Kalibrierziel 57 min (aus 7 EEG-Nächten)');
    await expect(page.locator('#host-pz #btnRun')).toBeEnabled({ timeout: 120000 });

    /* Schalter aus (config/schlaf.eeg_kalibrierung = false): Standardziel */
    await page.evaluate(async () => { const db = await BL.store(''); await db.doc('config/schlaf').set({ v: 2, tief_methode: 'm2', eeg_kalibrierung: false }); });
    await page.locator('#host-pz #btnRun').click();
    await expect.poll(async () => ((await dump(page, 'pz_kalibrierung')).aktuell || {}).zielTief, { timeout: 120000 }).toBe(75);
    kal = (await dump(page, 'pz_kalibrierung')).aktuell;
    expect(kal).toMatchObject({ alg: 12, ziel_quelle: 'standard', ziel_n: 0 });
    await expect(page.locator('#host-pz #kalZiel')).toHaveText('Kalibrierziel 75 min (Standard)');
    expect(errors).toEqual([]);
  });

  test('weniger als fünf EEG-Nächte: Standardziel 75, keine Neukalibrierung', async ({ page }) => {
    const errors = await open(page);
    await installMock(page, false);
    await page.evaluate(async (docs) => { const db = await BL.store(''); for (const d of docs.slice(0, 4)) await db.collection('eeg_sitzungen').doc(d.id).set(d); }, EEG.docs);
    await run(page);
    const kal = (await dump(page, 'pz_kalibrierung')).aktuell;
    expect(kal).toMatchObject({ alg: 12, zielTief: 75, ziel_quelle: 'standard' });
    await expect(page.locator('#host-pz #kalZiel')).toHaveText('Kalibrierziel 75 min (Standard)');
    expect(errors).toEqual([]);
  });
});
