/* Schlaf-Zusammenführung (Paket S1), Ende zu Ende: Sync mit den drei echten Nächten (test/fixtures/sleep-nights-hc.json, 300 Tage zurückverschoben),
   beide Quellen werden gespeichert, Teile einer Fitbit-Nacht zusammengeführt, Migration, einmaliger Neuabruf, get_body, hc-Anzeige.
   Die Uhr steht fest auf 10.01.2026 12:00 (Europe/Berlin, MEZ). Aufwachtage: 07., 08., 09.01.2026 (im Original 03.–05.11.2026). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { grantConsent } from '../helpers/c-helpers.mjs';

const FX = JSON.parse(fs.readFileSync(new URL('../fixtures/sleep-nights-hc.json', import.meta.url), 'utf8'));
const GH = JSON.parse(fs.readFileSync(new URL('../fixtures/sleep-nights.json', import.meta.url), 'utf8'));

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(FX.now));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.store && BL.storeAdmin && BL.health && BL.healthMap && BL.tools);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); BL.health.setMock(null); await BL.health.setSettings({ autoSync: false }); });
  return errors;
}
const useMock = (page) => page.evaluate((fx) => { BL.health.setMock(fx); }, FX);
const dump = (page, coll) => page.evaluate((c) => BL.storeAdmin.dump(c), coll);
const sync = (page, o = {}) => page.evaluate((x) => BL.health.sync(x), o);
const run = (page, name, input) => page.evaluate(async ([n, i]) => { const t = BL.tools.list().find((x) => x.name === n); return t.execute(i); }, [name, input]);

const ID = {
  w07: '2026-01-07_2314_withings', f07: '2026-01-07_2326_google',
  w08: '2026-01-08_2333_withings', f08: '2026-01-08_2353_google',
  w09: '2026-01-09_2319_withings', f09: '2026-01-09_2336_google', f09b: '2026-01-09_0603_google'
};

test.describe('Schlaf 1.4: Sync, Migration, Neuabruf', () => {
  test('Sync schreibt 6 Dokumente (3 Fitbit, davon eine aus 2 Teilen; 3 Withings), Quellen-Diagnose; zweiter Sync schreibt nichts', async ({ page }) => {
    const errors = await open(page);
    await useMock(page);
    const r1 = await sync(page);
    expect(r1.fehler).toEqual([]);
    expect(r1.ok).toContain('Schlaf');
    expect(r1.schlaf).toBe(6);
    expect(r1.entfernt).toBe(0);
    expect(r1.schlaf_quellen.map((q) => [q.id, q.n]).sort()).toEqual([['com.fitbit.FitbitMobile', 4], ['com.withings.wiscale2', 3]]);

    const schlaf = await dump(page, 'hc_schlaf');
    expect(Object.keys(schlaf).sort()).toEqual([ID.f07, ID.f08, ID.f09, ID.w07, ID.w08, ID.w09].sort());
    expect(schlaf[ID.f09b]).toBeUndefined();   // Teil 2 steckt in der zusammengeführten Nacht
    expect(schlaf[ID.f09]).toMatchObject({ geraet: 'fitbit', src: 'google', teile: 2, luecke_min: 1, bett_min: 594, daten_min: 291, ohneDaten_min: 303, schlaf: 271, tief: 21, rem: 37, leicht: 213, wach: 20, quelle_id: 'com.fitbit.FitbitMobile' });
    expect(schlaf[ID.f09].fragmente.map((f) => f.id)).toEqual([ID.f09, ID.f09b]);
    expect(schlaf[ID.w09]).toMatchObject({ geraet: 'withings', src: 'withings', bett_min: 627, ohneDaten_min: 0, schlaf: 596, tief: 47, quelle_id: 'com.withings.wiscale2' });
    expect(schlaf[ID.w09].geraet_vermutet).toBeUndefined();
    expect(schlaf[ID.f08]).toMatchObject({ schlaf: 558, tief: 30, ohneDaten_min: 0 });
    expect(schlaf[ID.w08]).toMatchObject({ schlaf: 569, tief: 28, ohneDaten_min: 3 });
    for (const s of Object.values(schlaf)) expect(s.phasen).toMatch(/^[LDRWAN0-9,]+$/);

    const st = (await dump(page, 'hc_status')).letzter_abruf;
    expect(st.gh_schlaf).toBe(6);
    expect(st.schlaf_quellen.map((q) => q.id).sort()).toEqual(['com.fitbit.FitbitMobile', 'com.withings.wiscale2']);
    expect((await dump(page, 'config')).health).toMatchObject({ schlafV2: 2, schlafNeuabruf: 2 });

    const r2 = await sync(page);
    expect({ schlaf: r2.schlaf, entfernt: r2.entfernt, fehler: r2.fehler }).toEqual({ schlaf: 0, entfernt: 0, fehler: [] });
    expect(r2.hinweise).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Migration: Fragmente werden zusammengeführt, Withings bleibt, keine Nacht geht verloren, schlafV2 = 2; ein zweiter Lauf ändert nichts', async ({ page }) => {
    const errors = await open(page);
    // Bestand vor 1.4: Teile einzeln, Withings fehlt für die Nacht auf den 09.01. (Fitbit-Kopie war überlappend gelöscht)
    const seeded = await page.evaluate(async (gh) => {
      const docs = BL.healthMap.sleepDocs(gh, { quelle: 'health-connect' });
      const own = docs.filter((d) => d.geraet === 'fitbit' || d.id === '2026-01-07_2314_withings');
      const db = await BL.store('hc_');
      for (const d of own) await db.collection('schlaf').doc(d.id).set(d);
      const rows = (await db.collection('schlaf').get()).docs.map((d) => d.data());
      return { n: rows.length, nights: Object.keys(BL.healthMap.pickSleep(rows)).sort() };
    }, GH);
    expect(seeded.n).toBe(5);   // 3 Fitbit-Teile + Teil 2 der Nacht auf den 09.01. + 1 Withings
    expect(seeded.nights).toEqual(['2026-01-07', '2026-01-08', '2026-01-09']);
    expect((await dump(page, 'hc_schlaf'))[ID.f09b]).toBeTruthy();
    expect((await dump(page, 'config')).health.schlafV2).toBeUndefined();

    const m = await page.evaluate(() => BL.health.migrateSleep());
    expect(m).toEqual({ gruppen: 1, geschrieben: 1, geloescht: 1 });
    const schlaf = await dump(page, 'hc_schlaf');
    expect(Object.keys(schlaf).sort()).toEqual([ID.f07, ID.f08, ID.f09, ID.w07].sort());   // ein Dokument weniger, Withings bleibt
    expect(schlaf[ID.f09]).toMatchObject({ teile: 2, schlaf: 271, bett_min: 594, ohneDaten_min: 303 });
    expect(schlaf[ID.w07]).toBeTruthy();
    const nights = await page.evaluate(async () => { const db = await BL.store('hc_'); return Object.keys(BL.healthMap.pickSleep((await db.collection('schlaf').get()).docs.map((d) => d.data()))).sort(); });
    expect(nights).toEqual(seeded.nights);   // Nächte vorher = nachher
    expect((await dump(page, 'config')).health.schlafV2).toBe(2);
    expect(await page.evaluate(() => BL.health.migrateSleep())).toEqual({ gruppen: 1, geschrieben: 0, geloescht: 0 });
    expect(Object.keys(await dump(page, 'hc_schlaf')).length).toBe(4);
    expect(errors).toEqual([]);
  });

  test('Migration: Datei-Importe bleiben unberührt; ohne zusammengeführte Teile setzt sie kein Kennzeichen', async ({ page }) => {
    const errors = await open(page);
    expect(await page.evaluate(() => BL.health.migrateSleep())).toEqual({ gruppen: 0, geschrieben: 0, geloescht: 0 });
    expect((await dump(page, 'config')).health.schlafV2).toBeUndefined();
    await page.evaluate(async (gh) => {
      const docs = BL.healthMap.sleepDocs(gh, { quelle: 'datei-xyz' }).filter((d) => d.datum === '2026-01-09' && d.geraet === 'fitbit');
      const db = await BL.store('hc_');
      for (const d of docs) await db.collection('schlaf').doc(d.id).set(d);
    }, GH);
    const m = await page.evaluate(() => BL.health.migrateSleep());
    expect(m.gruppen).toBe(0);
    expect(Object.keys(await dump(page, 'hc_schlaf')).sort()).toEqual([ID.f09b, ID.f09].sort());
    expect(errors).toEqual([]);
  });

  test('ohne schlafV2 liest der nächste Sync den Schlaf über das ganze Fenster neu (Hinweis), danach wieder 28 Tage', async ({ page }) => {
    const errors = await open(page);
    await useMock(page);
    await sync(page);
    // Kennzeichen entfernen, so als wäre der Bestand aus Version 1.3
    await page.evaluate(async () => { const db = await BL.store(); const ref = db.doc('config/health'); const c = (await ref.get()).data(); delete c.schlafV2; delete c.schlafNeuabruf; await ref.set(c); });
    const r = await sync(page);
    expect(r.erst).toBe(false);
    expect(r.von).toBe('2025-12-28');   // Tageswerte: 14 Tage
    expect(r.schlaf_von).toBe('2025-09-13');   // Schlaf: volle 120 Tage
    expect(r.hinweise.join(' ')).toContain('Schlaf einmalig neu eingelesen');
    expect(r.schlaf).toBe(0);   // alles schon aktuell
    expect((await dump(page, 'config')).health).toMatchObject({ schlafV2: 2, schlafNeuabruf: 2 });
    const r2 = await sync(page);
    expect(r2.schlaf_von).toBe('2025-12-14');   // 28 Tage
    expect(r2.hinweise).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Sync räumt nur ersetzte Teile derselben Quelle ab: alte Teil-Dokumente weg, Withings-Kopie bleibt', async ({ page }) => {
    const errors = await open(page);
    await useMock(page);
    await page.evaluate(async (gh) => {
      const docs = BL.healthMap.sleepDocs(gh, { quelle: 'mock' });
      const db = await BL.store('hc_');
      for (const d of docs) await db.collection('schlaf').doc(d.id).set(d);   // Fragmente einzeln (wie vor 1.4), Withings dabei
      // ein Handeintrag überlappt die Nacht auf den 09.01.: bleibt
      const f = docs.find((d) => d.id === '2026-01-09_2336_google');
      await db.collection('schlaf').doc('hand').set({ ...f, id: 'hand', quelle: 'manuell', start: f.start + 600000 });
    }, GH);
    expect(Object.keys(await dump(page, 'hc_schlaf')).length).toBe(8);
    const r = await sync(page);
    expect(r.fehler).toEqual([]);
    const schlaf = await dump(page, 'hc_schlaf');
    expect(Object.keys(schlaf).sort()).toEqual([ID.f07, ID.f08, ID.f09, ID.w07, ID.w08, ID.w09, 'hand'].sort());
    expect(schlaf[ID.f09]).toMatchObject({ teile: 2, schlaf: 271 });
    expect(r.entfernt).toBe(1);   // nur Teil 2
    expect(errors).toEqual([]);
  });
});

test.describe('Schlaf 1.4: Anzeige und Werkzeuge', () => {
  test('get_body: Nacht auf den 09.01. = Withings mit Begründung, 08. und 07. = Fitbit', async ({ page }) => {
    const errors = await open(page);
    await useMock(page);
    await sync(page);
    await grantConsent(page, true);
    const r = await run(page, 'get_body', { days: 14 });
    const tag = (d) => r.werte.find((w) => w.datum === d);
    expect(tag('2026-01-09')).toMatchObject({ schlaf_min: 596, tief_min: 47, schlaf_ohne_daten_min: 303 });
    expect(tag('2026-01-09').schlaf_quelle).toBe('withings (Fitbit-Nacht unvollständig: 303 min ohne Daten)');
    expect(tag('2026-01-08')).toMatchObject({ schlaf_min: 558, tief_min: 30, schlaf_quelle: 'fitbit' });
    expect(tag('2026-01-08').schlaf_ohne_daten_min).toBeUndefined();
    expect(tag('2026-01-07')).toMatchObject({ schlaf_min: 614, tief_min: 23, schlaf_quelle: 'fitbit' });
    expect(tag('2026-01-09').nickerchen_min).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('get_body: eine Fitbit-Nacht aus zwei Teilen mit kleiner Lücke heißt „fitbit (2 Teile)“', async ({ page }) => {
    const errors = await open(page);
    await grantConsent(page, true);
    await page.evaluate(async (gh) => {
      const docs = BL.healthMap.sleepDocs(gh, { quelle: 'mock' }).filter((d) => d.geraet === 'fitbit' && d.datum === '2026-01-09');
      // zwei Teile mit kleiner Lücke und vollen Phasen (synthetisch), ohne Withings
      const [a, b] = docs.sort((x, y) => x.start - y.start);
      const db = await BL.store('hc_');
      await db.collection('schlaf').doc(a.id).set({ ...a, ende: a.start + 300 * 60000, bett_min: 300, daten_min: 300, ohneDaten_min: 0 });
      await db.collection('schlaf').doc(b.id).set({ ...b, start: a.start + 305 * 60000, ende: a.start + 305 * 60000 + 200 * 60000, bett_min: 200, daten_min: 200, ohneDaten_min: 0 });
    }, GH);
    const r = await run(page, 'get_body', { days: 14 });
    const t = r.werte.find((w) => w.datum === '2026-01-09');
    expect(t.schlaf_quelle).toBe('fitbit (2 Teile)');
    expect(t.schlaf_min).toBe(271);
    expect(t.schlaf_ohne_daten_min).toBe(5);   // die Lücke von 5 min zwischen den Teilen zählt als ohne Daten, nie als Schlaf; 5 min bleiben unter der Grenze von 60
    expect(errors).toEqual([]);
  });

  test('hc-Tabelle: drei Nächte, Quelle mit Grund; Status-Zeile nennt die Schlafquellen; Snapshot, Statistik und Ziele ohne Fehler', async ({ page }) => {
    const errors = await open(page);
    await useMock(page);
    await sync(page);
    await page.evaluate(() => BL.nav.go('abruf'));
    await page.waitForSelector('#host-hc #sleep tbody tr', { state: 'attached' });
    const rows = page.locator('#host-hc #sleep tbody tr');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Withings – Fitbit-Nacht unvollständig (303 min ohne Daten)');
    await expect(rows.nth(0)).toContainText('9 h 56 min');
    await expect(rows.nth(1)).toContainText('Fitbit');
    await expect(rows.nth(1)).not.toContainText('Withings');
    await expect(rows.nth(1)).toContainText('9 h 18 min');
    await expect(page.locator('#host-hc #last')).toContainText('Schlafquellen im letzten Abruf: com.fitbit.FitbitMobile (4), com.withings.wiscale2 (3)');
    // weitere Verbraucher der Nachtwahl
    const snap = await page.evaluate(async () => { const s = await BL.snapshot.build(); return !!s; });
    expect(snap).toBe(true);
    const ser = await page.evaluate(async () => BL.stats.series('hc_schlaf', 'dauer', '2026-01-01', '2026-01-10'));
    expect(ser).toEqual({ '2026-01-07': 614, '2026-01-08': 558, '2026-01-09': 596 });
    await page.evaluate(() => BL.nav.go('ziele'));
    await page.waitForTimeout(400);
    expect(errors).toEqual([]);
  });
});
