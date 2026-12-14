/* Health-Sync (WP-D, Abnahme D1–D4, D7): BL.health mit Mock-Fixture, Fassade, Mapping nach hc_*, pz/hc-Oberfläche.
   Die Zeit steht fest auf 2026-11-01 12:00 (Europe/Berlin, MEZ), damit IDs und Fenster deterministisch sind. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const FX = JSON.parse(fs.readFileSync(new URL('../fixtures/health-mock.json', import.meta.url), 'utf8'));

async function open(page, hash = '', auto = false) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.setFixedTime(new Date(FX.now));
  await page.goto('/index.html' + hash);
  await page.waitForFunction(() => window.BL && window.BL.store && window.BL.storeAdmin && window.BL.health && window.BL.healthMap);
  await page.evaluate(async (auto) => { await BL.storeAdmin.clearAll(); BL.health.setMock(null); if (!auto) await BL.health.setSettings({ autoSync: false }); }, auto);   /* Auto-Sync nur dort, wo er getestet wird */
  return errors;
}
const useMock = (page, over = {}) => page.evaluate((fx) => { BL.health.setMock(fx); }, { ...FX, ...over });
const dump = (page, coll) => page.evaluate((c) => BL.storeAdmin.dump(c), coll);

test.describe('BL.health: Sync, Mapping, Fassade', () => {
  test('ohne Gerät und ohne Mock: nicht verfügbar, Sync meldet das ohne Fehler', async ({ page }) => {
    const errors = await open(page);
    const r = await page.evaluate(async () => ({ av: await BL.health.available(), st: await BL.health.status(), sync: await BL.health.sync({}), src: BL.health.SRC }));
    expect(r.av.ok).toBe(false);
    expect(r.av.platform).toBe('web');
    expect(r.st.verbunden).toBe(false);
    expect(r.sync.nichtVerfuegbar).toBe(true);
    expect(r.sync.fehler.length).toBe(1);
    expect(r.src).toBe('health-connect');
    expect(errors).toEqual([]);
  });

  test('D1: Sync erzeugt hc_tage, hc_schlaf, hc_blutdruck, hc_status; zweiter Sync schreibt nichts', async ({ page }) => {
    const errors = await open(page);
    await useMock(page);
    const r1 = await page.evaluate(() => BL.health.sync({ full: false }));
    expect(r1.fehler).toEqual([]);
    expect(r1.ok).toEqual(['Ruhepuls', 'HRV', 'Schritte', 'Verbrannte Energie', 'Gewicht', 'Atmung', 'SpO2', 'Schlaf', 'Blutdruck']);
    expect(r1.erst).toBe(true);
    expect(r1.bis).toBe('2026-11-01');

    const tage = await dump(page, 'hc_tage');
    const ids = Object.keys(tage).sort();
    expect(ids).toEqual([
      'Atmung__2026-10-31', 'Gewicht__2026-10-30', 'Gewicht__2026-10-31', 'HRV__2026-10-30', 'HRV__2026-10-31',
      'Ruhepuls__2026-10-29', 'Ruhepuls__2026-10-30', 'Ruhepuls__2026-10-31', 'Ruhepuls__2026-11-01',
      'Schritte__2026-10-30', 'Schritte__2026-10-31', 'Schritte__2026-11-01', 'SpO2__2026-10-31',
      'Verbrannte_Energie__2026-10-30', 'Verbrannte_Energie__2026-10-31', 'Verbrannte_Energie__2026-11-01'
    ]);
    expect(tage['Ruhepuls__2026-10-30']).toEqual({
      id: 'Ruhepuls__2026-10-30', typ: 'Ruhepuls', datum: '2026-10-30', n: 1, prio: 4, datenquelle: 'Health Connect', quelle: 'mock',
      felder: { Ruheherzfrequenz: { n: 1, sum: 57, min: 57, max: 57, avg: 57 } }   /* Handy-Wert 62 wird nicht gemittelt: Fitbit gewinnt */
    });
    expect(tage['HRV__2026-10-31'].felder['HRV (Nacht, RMSSD)']).toEqual({ n: 1, sum: 42.1, min: 42.1, max: 42.1, avg: 42.1 });   /* Median 4 Nachtwerte; Tageswert und Withings fallen weg */
    expect(tage['HRV__2026-10-30'].felder['HRV (Nacht, RMSSD)'].avg).toBe(42);
    expect(tage['HRV__2026-10-31'].felder['Tiefschlaf-RMSSD']).toBeUndefined();
    expect(tage['Schritte__2026-10-31'].felder.Schritte.sum).toBe(9200);
    expect(tage['Verbrannte_Energie__2026-10-30'].felder.Gesamtkalorien.sum).toBe(2450);
    expect(tage['Verbrannte_Energie__2026-10-31'].felder.Gesamtkalorien.sum).toBe(1200);   /* Intervall über Mitternacht anteilig */
    expect(tage['Verbrannte_Energie__2026-11-01'].felder.Gesamtkalorien.sum).toBe(1200);
    expect(tage['Gewicht__2026-10-30'].felder.Gewicht).toEqual({ n: 1, sum: 82.3, min: 82.3, max: 82.3, avg: 82.3 });   /* Doppelwert zum selben Zeitpunkt zählt einmal */
    expect(tage['Gewicht__2026-10-30'].felder['Körperfettanteil'].avg).toBe(18.2);
    expect(tage['Atmung__2026-10-31'].felder['Atemfrequenz pro Minute'].avg).toBe(14.5);
    expect(tage['SpO2__2026-10-31'].felder['SpO2 (%)']).toEqual({ n: 1, sum: 96.4, avg: 96.4, min: 94, max: 98 });
    for (const d of Object.values(tage)) { expect(d.prio).toBe(4); expect(d.quelle).toBe('mock'); expect(d.id).toBe(d.typ.replace(/ /g, '_') + '__' + d.datum); }

    const schlaf = await dump(page, 'hc_schlaf');
    expect(Object.keys(schlaf).sort()).toEqual(['2026-10-30_2230_withings', '2026-10-31_1330_google', '2026-10-31_2312_google', '2026-10-31_2320_withings']);   /* seit 1.4 bleibt auch die Withings-Kopie der Fitbit-Nacht gespeichert (Gerätevergleich, Rückfall) */
    const n = schlaf['2026-10-31_2312_google'];
    expect(n).toMatchObject({ datum: '2026-10-31', src: 'google', geraet: 'fitbit', tief: 80, rem: 110, leicht: 278, wach: 10, sonst: 0, schlaf: 468, effizienz: null, quelle: 'mock' });
    expect(n.start).toBe(Date.parse('2026-10-30T22:12:00Z'));
    expect(n.ende).toBe(Date.parse('2026-10-31T06:10:00Z'));
    expect(schlaf['2026-10-31_1330_google']).toMatchObject({ tief: 10, leicht: 25, rem: 0, wach: 0, schlaf: 35 });
    expect(schlaf['2026-10-30_2230_withings']).toMatchObject({ src: 'withings', geraet: 'withings', tief: 90, rem: 80, leicht: 300, wach: 10, schlaf: 470 });
    expect(schlaf['2026-10-31_2320_withings']).toMatchObject({ datum: '2026-10-31', src: 'withings', geraet: 'withings', schlaf: 450, quelle_id: 'com.withings.wiscale2' });
    expect(n).toMatchObject({ quelle_id: 'com.fitbit.FitbitMobile', bett_min: 478, ohneDaten_min: 0 });
    expect(n.teile).toBeUndefined();
    expect(n.phasen).toMatch(/^[LDRWAN0-9,]+$/);
    /* die Nacht bleibt die Fitbit-Nacht (vollständig, Verhältnis 468 / 450) */
    const pk = await page.evaluate(async () => { const db = await BL.store('hc_'); const rows = (await db.collection('schlaf').get()).docs.map((d) => d.data()); const p = BL.healthMap.pickSleep(rows); return { n: p['2026-10-31'].nacht.id, grund: p['2026-10-31'].grund, w: p['2026-10-31'].alt.withings.id }; });
    expect(pk).toEqual({ n: '2026-10-31_2312_google', grund: 'fitbit', w: '2026-10-31_2320_withings' });

    const bp = await dump(page, 'hc_blutdruck');
    expect(Object.keys(bp).sort()).toEqual(['2026-10-31T073000', '2026-10-31T184530']);
    expect(bp['2026-10-31T073000']).toEqual({ id: '2026-10-31T073000', datum: '2026-10-31', zeit: '07:30', t: Date.parse('2026-10-31T06:30:00Z'), sys: 128, dia: 82, puls: null, quelle: 'mock' });

    const st = (await dump(page, 'hc_status'))['letzter_abruf'];
    expect(st).toMatchObject({ via: 'app', quelle: 'mock', gh_tage: 16, gh_schlaf: 4, bp: 2, gh_entfernt: 0, dateien: 0, neu: 0, drive_t: null, fehler: [] });
    expect(st.gh_typen).toContain('Schlaf');
    expect((await page.evaluate(() => BL.health.status())).letzterSync).toBe(st.t);

    /* zweiter Sync: nichts zu schreiben */
    const r2 = await page.evaluate(() => BL.health.sync({ full: false }));
    expect({ tage: r2.tage, schlaf: r2.schlaf, bp: r2.bp, entfernt: r2.entfernt, fehler: r2.fehler, erst: r2.erst }).toEqual({ tage: 0, schlaf: 0, bp: 0, entfernt: 0, fehler: [], erst: false });
    expect(r2.von).toBe('2026-10-19');   /* inkrementell: 14 Tage */
    expect(errors).toEqual([]);
  });

  test('Fenster: Erstimport 120 Tage, ohne Verlaufsrecht 29 Tage mit Hinweis, „Alles neu einlesen“ räumt Fremd-Docs', async ({ page }) => {
    await open(page);
    await useMock(page, { history: false });
    const a = await page.evaluate(() => BL.health.sync({}));
    expect(a.von).toBe('2026-10-04');
    expect(a.hinweise.length).toBe(1);
    expect(a.hinweise[0]).toMatch(/30 Tage/);
    expect((await page.evaluate(() => BL.health.status())).history).toBe(false);

    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); await BL.health.setSettings({ autoSync: false }); });
    await useMock(page);
    const b = await page.evaluate(() => BL.health.sync({}));
    expect(b.von).toBe('2026-07-05');   /* 120 Tage inklusive heute */
    expect(b.hinweise).toEqual([]);

    /* Fremd-Docs: Datei-Import-Herkunft wird bei „Alles neu einlesen“ entfernt, Geräte-Herkunft (auch alte google-health) bleibt */
    await page.evaluate(async () => {
      const db = await BL.store('hc_');
      await db.collection('tage').doc('Ruhepuls__2026-10-20').set({ id: 'Ruhepuls__2026-10-20', typ: 'Ruhepuls', datum: '2026-10-20', felder: { Ruheherzfrequenz: { n: 1, sum: 60, min: 60, max: 60, avg: 60 } }, n: 1, prio: 3, quelle: 'datei-xyz' });
      await db.collection('tage').doc('Ruhepuls__2026-10-21').set({ id: 'Ruhepuls__2026-10-21', typ: 'Ruhepuls', datum: '2026-10-21', felder: { Ruheherzfrequenz: { n: 1, sum: 61, min: 61, max: 61, avg: 61 } }, n: 1, prio: 4, quelle: 'google-health' });
    });
    const c = await page.evaluate(() => BL.health.sync({ full: true }));
    expect(c.voll).toBe(true);
    expect(c.entfernt).toBe(1);
    const tage = await dump(page, 'hc_tage');
    expect(tage['Ruhepuls__2026-10-20']).toBeUndefined();
    expect(tage['Ruhepuls__2026-10-21'].quelle).toBe('google-health');
  });

  test('Teilfehler: fehlende Berechtigung für ein Merkmal stoppt den Rest nicht; nicht verbunden -> verbinden', async ({ page }) => {
    await open(page);
    await useMock(page, { connected: false });
    const r0 = await page.evaluate(() => BL.health.sync({}));
    expect(r0.nichtVerbunden).toBe(true);
    expect(await dump(page, 'hc_tage')).toEqual({});
    const st = await page.evaluate(async () => { const s = await BL.health.connect(); return s; });
    expect(st.verbunden).toBe(true);
    expect(st.gewaehrt).toContain('sleep');
    expect(st.history).toBe(true);

    await useMock(page, { denied: ['oxygenSaturation'] });
    const r = await page.evaluate(() => BL.health.sync({}));
    expect(r.ok).not.toContain('SpO2');
    expect(r.ok).toContain('Schlaf');
    expect(r.fehler.length).toBe(1);
    expect(r.fehler[0]).toMatch(/^SpO2: .*Berechtigung/);
    const tage = await dump(page, 'hc_tage');
    expect(Object.keys(tage).some((k) => k.startsWith('SpO2'))).toBe(false);
    expect(tage['Ruhepuls__2026-10-30']).toBeTruthy();
    const status = (await dump(page, 'hc_status')).letzter_abruf;
    expect(status.fehler.length).toBe(1);
  });

  test('D2: Fassade call() liefert die Google-Health-Formen (4.2)', async ({ page }) => {
    await open(page);
    await useMock(page);
    const r = await page.evaluate(async () => {
      const c = (t, i) => BL.health.call(t, i);
      const out = {};
      out.hr = await c('get_heart_rate_range', { start: '2026-10-29', end: '2026-11-01' });
      out.hrv = await c('get_hrv', { start: '2026-10-29', end: '2026-11-01' });
      out.steps = await c('get_activity_timeseries', { resource: 'steps', start: '2026-10-29', end: '2026-11-01' });
      out.cal = await c('get_activity_timeseries', { resource: 'calories', start: '2026-10-29', end: '2026-11-01' });
      out.body = await c('get_body_log', { start: '2026-10-29', end: '2026-11-01' });
      out.resp = await c('get_respiratory_rate', { start: '2026-10-29', end: '2026-11-01' });
      out.spo2 = await c('get_spo2', { start: '2026-10-29', end: '2026-11-01' });
      out.sleep = await c('get_sleep_range', { start: '2026-10-31', end: '2026-10-31' });
      out.intra = await c('get_heart_rate_intraday', { date: '2026-10-31', detailLevel: '1min' });
      out.bp = await c('get_blood_pressure', { start: '2026-10-31', end: '2026-10-31' });
      try { await c('get_skin_temperature', { start: '2026-10-29', end: '2026-11-01' }); out.skin = 'kein Fehler'; } catch (e) { out.skin = { code: e.code, message: e.message }; }
      return out;
    });
    expect(r.hr).toEqual({ days: [29, 30, 31].map((d, i) => ({ dateTime: '2026-10-' + d, value: { restingHeartRate: [58, 57, 59][i] } })).concat([{ dateTime: '2026-11-01', value: { restingHeartRate: 56 } }]) });
    expect(r.hrv).toEqual({ days: [{ dateTime: '2026-10-30', value: { dailyRmssd: 42, deepRmssd: 0 } }, { dateTime: '2026-10-31', value: { dailyRmssd: 42.1, deepRmssd: 0 } }] });
    expect(r.steps).toEqual({ points: [{ dateTime: '2026-10-30', value: 7000 }, { dateTime: '2026-10-31', value: 9200 }, { dateTime: '2026-11-01', value: 1200 }] });
    expect(r.cal.points).toEqual([{ dateTime: '2026-10-30', value: 2450 }, { dateTime: '2026-10-31', value: 1200 }, { dateTime: '2026-11-01', value: 1200 }]);
    expect(r.body).toEqual({ weight: [{ date: '2026-10-30', time: '07:00', weight: 82.3 }, { date: '2026-10-31', time: '07:05', weight: 82 }], fat: [{ date: '2026-10-30', time: '07:00', fat: 18.2 }] });
    expect(r.resp).toEqual({ days: [{ dateTime: '2026-10-31', value: { breathingRate: 14.5 } }] });
    expect(r.spo2).toEqual({ days: [{ dateTime: '2026-10-31', value: { avg: 96.4, min: 94, max: 98 } }] });
    expect(r.skin).toEqual({ code: 'unsupported', message: 'Hauttemperatur: vom Gerät nicht verfügbar' });

    /* Schlaf: Fitbit-Nacht und -Nickerchen vollständig in der Form 4.2 (Zusatzfelder src/geraet für die Quellenregel) */
    const sl = r.sleep.sleep;
    expect(sl.map((s) => s.source.id)).toEqual(['com.fitbit.FitbitMobile', 'com.withings.wiscale2', 'com.fitbit.FitbitMobile']);
    const night = sl.find((s) => s.startTime === '2026-10-30T22:12:00.000Z');
    expect(night).toEqual({
      startTime: '2026-10-30T22:12:00.000Z', endTime: '2026-10-31T06:10:00.000Z', dateOfSleep: '2026-10-31', minutesAsleep: 468, efficiency: null,
      source: { id: 'com.fitbit.FitbitMobile', name: 'com.fitbit.FitbitMobile' }, src: 'google', geraet: 'fitbit',
      levels: {
        summary: { deep: { minutes: 80, count: 2 }, rem: { minutes: 110, count: 3 }, light: { minutes: 278, count: 5 }, wake: { minutes: 10, count: 2 } },
        data: night.levels.data
      }
    });
    expect(night.levels.data.length).toBe(12);
    expect(night.levels.data[0]).toEqual({ dateTime: '2026-10-30T22:12:00.000Z', level: 'light', seconds: 2400 });
    expect(night.levels.data[4]).toEqual({ dateTime: '2026-10-31T01:12:00.000Z', level: 'wake', seconds: 300 });
    expect(sl.find((s) => s.source.id === 'com.withings.wiscale2')).toMatchObject({ src: 'withings', geraet: 'withings', minutesAsleep: 455 - 5 });

    /* Minutenpuls: eine Quelle, min/max nur bei >= 2 Samples */
    expect(r.intra.points).toEqual([
      { ts: Date.parse('2026-10-31T11:00:00Z'), time: '12:00', value: 72, min: 70, max: 74 },
      { ts: Date.parse('2026-10-31T11:01:00Z'), time: '12:01', value: 80, min: null, max: null }
    ]);
    expect(r.bp).toEqual([
      { t: Date.parse('2026-10-31T06:30:00Z'), sys: 128, dia: 82, puls: null, source: 'Omron connect' },
      { t: Date.parse('2026-10-31T17:45:30Z'), sys: 124, dia: 80, puls: null, source: 'Omron connect' }
    ]);
  });

  test('iOS-Mock: SDNN statt RMSSD (kein Mischen), Sleep-Segmente werden zu Sitzungen, Prozentwerte 0-1', async ({ page }) => {
    await open(page);
    const seg = (a, b, st) => ({ dataType: 'sleep', value: (Date.parse(b) - Date.parse(a)) / 60000, unit: 'minute', startDate: a, endDate: b, sleepState: st, sourceId: 'com.apple.health.watch', sourceName: 'Apple Watch' });
    await page.evaluate(({ segs }) => BL.health.setMock({
      platform: 'ios',
      samples: {
        heartRateVariability: [{ dataType: 'heartRateVariability', value: 52.3, unit: 'millisecond', startDate: '2026-10-31T01:00:00Z', endDate: '2026-10-31T01:00:00Z', sourceId: 'com.apple.health.watch', sourceName: 'Apple Watch' }],
        oxygenSaturation: [{ dataType: 'oxygenSaturation', value: 0.97, unit: 'percent', startDate: '2026-10-31T02:00:00Z', endDate: '2026-10-31T02:00:00Z', sourceId: 'com.apple.health.watch', sourceName: 'Apple Watch' }],
        bodyFat: [{ dataType: 'bodyFat', value: 0.185, unit: 'percent', startDate: '2026-10-31T06:00:00Z', endDate: '2026-10-31T06:00:00Z', sourceId: 'x', sourceName: 'x' }],
        weight: [{ dataType: 'weight', value: 80.4, unit: 'kilogram', startDate: '2026-10-31T06:00:00Z', endDate: '2026-10-31T06:00:00Z', sourceId: 'x', sourceName: 'x' }],
        sleep: segs
      }
    }), { segs: [
      seg('2026-10-30T22:00:00Z', '2026-10-30T22:30:00Z', 'inBed'), seg('2026-10-30T22:30:00Z', '2026-10-31T00:00:00Z', 'light'), seg('2026-10-31T00:00:00Z', '2026-10-31T01:00:00Z', 'deep'),
      seg('2026-10-31T01:00:00Z', '2026-10-31T01:10:00Z', 'awake'), seg('2026-10-31T01:10:00Z', '2026-10-31T02:00:00Z', 'rem'), seg('2026-10-31T02:00:00Z', '2026-10-31T05:30:00Z', 'asleep'),
      seg('2026-10-31T13:00:00Z', '2026-10-31T13:40:00Z', 'asleep')
    ] });
    const r = await page.evaluate(async () => ({
      hrv: await BL.health.call('get_hrv', { start: '2026-10-31', end: '2026-10-31' }),
      spo2: await BL.health.call('get_spo2', { start: '2026-10-31', end: '2026-10-31' }),
      body: await BL.health.call('get_body_log', { start: '2026-10-31', end: '2026-10-31' }),
      sleep: await BL.health.call('get_sleep_range', { start: '2026-10-31', end: '2026-10-31' }),
      src: BL.health.SRC, q: BL.health.datenquelle()
    }));
    expect(r.hrv.days).toEqual([{ dateTime: '2026-10-31', value: { sdnn: 52.3 } }]);
    expect(r.spo2.days[0].value).toEqual({ avg: 97, min: 97, max: 97 });
    expect(r.body.fat[0].fat).toBe(18.5);
    expect(r.sleep.sleep.length).toBe(2);
    expect(r.sleep.sleep[0]).toMatchObject({ startTime: '2026-10-30T22:30:00.000Z', endTime: '2026-10-31T05:30:00.000Z', minutesAsleep: 420 - 10 });
    expect(r.sleep.sleep[0].levels.summary).toEqual({ deep: { minutes: 60, count: 1 }, rem: { minutes: 50, count: 1 }, light: { minutes: 90, count: 1 }, wake: { minutes: 10, count: 1 }, asleep: { minutes: 210, count: 1 } });
    expect(r.sleep.sleep[1].levels.summary).toEqual({ asleep: { minutes: 40, count: 1 } });
    expect(r.src).toBe('mock');
    expect(r.q).toBe('Apple Health');
    await page.evaluate(() => BL.health.sync({}));
    const tage = await dump(page, 'hc_tage');
    expect(tage['HRV__2026-10-31'].felder).toEqual({ 'HRV (SDNN)': { n: 1, sum: 52.3, min: 52.3, max: 52.3, avg: 52.3 } });
    expect(tage['HRV__2026-10-31'].datenquelle).toBe('Apple Health');
  });

  test('Einstellungen: Auto-Sync und Zeitraum werden in config/health gespeichert', async ({ page }) => {
    await open(page, '', true);
    const r = await page.evaluate(async () => {
      const a = await BL.health.getSettings();
      const b = await BL.health.setSettings({ autoSync: false, tage: 60 });
      const c = await BL.health.setSettings({ tage: 9999 });
      const db = await BL.store();
      return { a, b, c, doc: (await db.doc('config/health').get()).data() };
    });
    expect(r.a).toEqual({ autoSync: true, tage: 120 });
    expect(r.b).toEqual({ autoSync: false, tage: 60 });
    expect(r.c).toEqual({ autoSync: false, tage: 365 });
    expect(r.doc).toEqual({ autoSync: false, tage: 365 });
  });

  test('Auto-Sync: nur verbunden und älter als 1 h; ausgeschaltet läuft nichts', async ({ page }) => {
    await open(page, '', true);
    await useMock(page);
    const a = await page.evaluate(async () => { const r = await BL.health.autoSync('test'); return r && { ok: r.ok.length }; });
    expect(a.ok).toBe(9);
    const b = await page.evaluate(() => BL.health.autoSync('test'));
    expect(b).toBeNull();   /* gerade erst synchronisiert */
    await page.evaluate(async () => { await BL.health.setSettings({ autoSync: false }); const db = await BL.store(); await db.doc('config/health').update({ letzterSync: 1 }); });
    expect(await page.evaluate(() => BL.health.autoSync('test'))).toBeNull();
    await page.evaluate(() => BL.health.setSettings({ autoSync: true }));
    expect((await page.evaluate(() => BL.health.autoSync('test'))).ok.length).toBe(9);
  });
});

/* ---------- pz: Pulszonen, Schlafphasen, Erholung aus Mock-Minutenpuls (D3) ---------- */
/* Minutenpuls 22.10.–01.11. (lokal), acht Stunden Schlaf je Nacht; die Nacht auf den 1.11. hat nur ein Sample je Minute (keine Feinwerte). */
function installPzMock(page) {
  return page.evaluate(() => {
    let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const FIT = 'com.fitbit.FitbitMobile', hr = [], sleep = [];
    const iso = (t) => new Date(t).toISOString();
    const push = (t, v) => hr.push({ dataType: 'heartRate', value: Math.round(v), unit: 'bpm', startDate: iso(t), endDate: iso(t), sourceId: FIT, sourceName: FIT });
    const single0 = new Date(2026, 9, 31, 23, 0).getTime(), single1 = new Date(2026, 10, 1, 7, 0).getTime();
    for (let d = 22; d <= 32; d++) {   /* 22.10. bis 1.11. (Oktober hat 31 Tage) */
      for (let m = 0; m < 1440; m++) {
        const t = new Date(2026, 9, d, 0, m).getTime(), h = m / 60;
        const night = h >= 23 || h < 7;
        let v = night ? 52 + 4 * Math.sin(m / 37) + 2 * rnd() : 68 + 8 * Math.sin(m / 90) + 4 * rnd();
        if (m >= 1020 && m < 1070) v = 135 + 10 * Math.sin(m / 5);
        if (t >= single0 && t < single1) push(t + 20000, v);
        else { push(t + 10000, v - 1); push(t + 40000, v + 1); }
      }
    }
    const plan = [['light', 50], ['deep', 40], ['light', 60], ['rem', 30], ['light', 60], ['deep', 30], ['light', 60], ['rem', 40], ['awake', 5], ['light', 105]];
    for (let w = 23; w <= 32; w++) {   /* Aufwachtage 23.10. bis 1.11. */
      let t = new Date(2026, 9, w - 1, 23, 0).getTime();
      const start = t, stages = plan.map(([stage, min]) => { const a = iso(t); t += min * 60000; return { startDate: a, endDate: iso(t), stage, durationMinutes: min }; });
      sleep.push({ dataType: 'sleep', value: 480, unit: 'minute', startDate: iso(start), endDate: iso(t), sourceId: FIT, sourceName: FIT, stages, hasStageData: true });
    }
    BL.health.setMock({ platform: 'android', samples: { heartRate: hr, sleep } });
    return { hr: hr.length, sleep: sleep.length };
  });
}

test.describe('pz mit Mock-Minutenpuls', () => {
  test('D3: berechnet Tage, Nächte und Erholung ohne Fehler; Nacht ohne Min/Max ist eingeschränkt; Profil aus der Konfiguration', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => BL.nav.go('koerper'));
    await page.waitForSelector('#host-pz #btnRun');
    const info = await installPzMock(page);
    expect(info.sleep).toBe(10);
    /* nicht verbunden bringt eine Meldung statt eines Laufs */
    await page.evaluate(() => { BL.health.setMock({ platform: 'android', connected: false, samples: {} }); });
    await page.locator('#host-pz #btnRun').click();
    await expect(page.locator('#host-pz #msg')).toContainText('Noch nicht verbunden');
    await installPzMock(page);

    await page.locator('#host-pz #btnRun').click();
    await expect.poll(() => page.evaluate(async () => (await (await BL.store('pz_')).doc('status/letzter_lauf').get()).exists), { timeout: 60000 }).toBe(true);
    const st = (await dump(page, 'pz_status')).letzter_lauf;
    expect(st.fehler).toEqual([]);
    expect(st.hinweise).toEqual(['Hauttemperatur: vom Gerät nicht verfügbar']);   /* Teil-Hinweis, kein Fehler */
    expect(st.tage).toBeGreaterThanOrEqual(11);
    expect(st.naechte).toBeGreaterThanOrEqual(9);

    const tage = await dump(page, 'pz_tage'), naechte = await dump(page, 'pz_naechte'), erholung = await dump(page, 'pz_erholung'), roh = await dump(page, 'pz_roh');
    expect(Object.keys(tage).sort()[0]).toBe('2026-10-22');
    expect(Object.keys(tage).length).toBe(11);
    const t30 = tage['2026-10-30'];
    expect(t30).toMatchObject({ ruhepuls: 68, hfmax: 186, getragen: 1440 });
    expect(t30.z.length).toBe(5);
    expect(t30.z[1] + t30.z[2] + t30.z[3] + t30.z[4]).toBeGreaterThan(0);   /* Training 17:00 */
    expect(Object.keys(naechte).length).toBe(10);
    expect(naechte['2026-10-30'].eingeschraenkt).toBe(false);
    expect(naechte['2026-10-30'].quelle).toBe('fitbit');
    expect(naechte['2026-11-01'].eingeschraenkt).toBe(true);   /* nur ein Sample je Minute */
    expect(roh['2026-11-01'].mn.every((x) => x === null)).toBe(true);
    expect(roh['2026-10-30'].mn.filter((x) => x != null).length).toBeGreaterThan(400);
    expect(Object.keys(erholung).length).toBeGreaterThanOrEqual(30);
    expect(await page.locator('#host-pz #msg').isHidden()).toBe(true);

    /* Profil aus config.pz (Ruhepuls-Basis, HFmax): Tage werden mit den neuen Werten neu gerechnet */
    await page.evaluate(() => { const g = BL.config.get; BL.config.get = () => ({ ...g(), pz: { ruhepuls: 60, hfmax: 190 } }); });
    await page.locator('#host-pz #btnRun').click();
    await expect.poll(() => page.evaluate(async () => (await (await BL.store('pz_')).doc('tage/2026-10-30').get()).data().ruhepuls), { timeout: 60000 }).toBe(60);
    const t2 = (await dump(page, 'pz_tage'))['2026-10-30'];
    expect(t2).toMatchObject({ ruhepuls: 60, hfmax: 190 });
    expect(t2.grenzen).toEqual([60, 65, 78, 90, 99].map((_, i) => Math.round(60 + [0.30, 0.40, 0.60, 0.75, 0.90][i] * 130)));
    await page.evaluate(() => { const d = BL.nav.root('pz').getElementById('zonenCard'); if (d) d.open = true; });   /* 1.9 (B1): Pulszonen sind eine zugeklappte Karte */
    expect(await page.locator('#host-pz #zchips').innerText()).toContain('HFmax 190');
    expect(errors).toEqual([]);
  });

  test('pz ohne Gerät: Klick erklärt, was fehlt; keine claude.ai-Texte', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => BL.nav.go('koerper'));
    await page.waitForSelector('#host-pz #btnRun');
    await page.locator('#host-pz #btnRun').click();
    await expect(page.locator('#host-pz #msg')).toContainText('nur in der App');
    const text = await page.evaluate(() => BL.nav.root('pz').textContent);
    expect(text).not.toMatch(/claude\.ai|Connector/i);
    expect(errors).toEqual([]);
  });
});

/* ---------- hc: Oberfläche (D4) ---------- */
test.describe('hc: Datenabruf-Oberfläche', () => {
  const root = (page) => page.locator('#host-hc');

  test('D4: Verbinden, Abrufen, Blutdruck-Formular, CSV-Import; keine claude.ai-/Connector-Texte', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => BL.nav.go('abruf'));
    await page.waitForSelector('#host-hc #btnFetch');
    /* ohne Gerät */
    await expect(root(page).locator('#connText')).toContainText('nur in der App');
    await expect(root(page).locator('#btnFetch')).toBeDisabled();
    await expect(root(page).locator('#btnConnect')).toBeHidden();

    /* Gerät vorhanden, aber noch nicht verbunden */
    await page.evaluate((fx) => { BL.health.setMock({ ...fx, connected: false }); BL.emit('health', {}); }, FX);
    await expect(root(page).locator('#connText')).toContainText('Noch nicht verbunden');
    await expect(root(page).locator('#btnFetch')).toBeDisabled();
    await expect(root(page).locator('#mockNote')).toBeVisible();

    /* Verbinden fragt Rechte an und startet den ersten Abruf */
    await root(page).locator('#btnConnect').click();
    await expect(root(page).locator('#msg')).toContainText('Erstimport', { timeout: 20000 });
    await expect(root(page).locator('#msg')).toContainText('16 Tageswerte');
    await expect(root(page).locator('#connText')).toContainText('14 von 14 Datentypen erlaubt');   /* C5: 11 bisherige + vo2Max, bloodGlucose, height */
    await expect(root(page).locator('#last')).toContainText('Letzter Abruf:');
    await expect(root(page).locator('#last')).toContainText('9 Datentypen');
    await expect(root(page).locator('#sleep tbody tr')).toHaveCount(2);   /* Nacht auf den 31.10. (mit Nickerchen) und Nacht auf den 30.10. */
    await expect(root(page).locator('#sleep tbody tr').first()).toContainText('+ 0 h 35 min');
    await expect(root(page).locator('#sleep tbody tr').first()).toContainText('7 h 48 min');
    await expect(root(page).locator('#bp tbody tr')).toHaveCount(2);
    await expect(root(page).locator('#other .card')).toHaveCount(7);

    /* Erneut abrufen: nichts Neues */
    await root(page).locator('#btnFetch').click();
    await expect(root(page).locator('#msg')).toContainText('Aktualisiert');
    await expect(root(page).locator('#msg')).toContainText('0 Tageswerte, 0 Nächte, 0 Blutdruckmessungen');
    await root(page).locator('#btnMore').click();           /* „Mehr“ öffnet das Sheet mit „Alles neu einlesen“ und dem CSV-Import */
    await root(page).locator('#btnFull').click();
    await expect(root(page).locator('#msg')).toContainText('Neu eingelesen');

    /* Blutdruck eintragen (Formular im Sheet) */
    await root(page).locator('#btnBp').click();
    await root(page).locator('#bpDate').fill('2026-11-01');
    await root(page).locator('#bpTime').fill('08:05');
    await root(page).locator('#bpSys').fill('90');
    await root(page).locator('#bpDia').fill('100');   /* systolisch kleiner als diastolisch */
    await root(page).locator('#bpSave').click();
    await expect(root(page).locator('#msg')).toContainText('plausible Werte');
    await root(page).locator('#bpSys').fill('121');
    await root(page).locator('#bpDia').fill('79');
    await root(page).locator('#bpPuls').fill('61');
    await root(page).locator('#bpSave').click();
    await expect(root(page).locator('#msg')).toContainText('Blutdruck gespeichert: 121/79');
    await expect(root(page).locator('#bp tbody tr')).toHaveCount(3);
    const bp = await dump(page, 'hc_blutdruck');
    expect(bp['2026-11-01T080500']).toEqual({ id: '2026-11-01T080500', datum: '2026-11-01', zeit: '08:05', t: new Date(2026, 10, 1, 8, 5).getTime(), sys: 121, dia: 79, puls: 61, quelle: 'manuell' });
    /* Gerät überschreibt manuelle Einträge nicht, manuelle lassen sich löschen */
    await page.evaluate(() => BL.health.sync({ full: true }));
    expect((await dump(page, 'hc_blutdruck'))['2026-11-01T080500'].quelle).toBe('manuell');
    await root(page).locator('#bp tbody tr', { hasText: 'manuell' }).getByRole('button', { name: /löschen/i }).click();
    await expect(root(page).locator('#bp tbody tr')).toHaveCount(2);

    /* CSV-Import (Health Sync): Blutdruck und Tageswerte; Geräte-Tage bleiben unberührt */
    const csvBp = 'Zeit;Systolisch;Diastolisch;Puls\n2026.10.20 08:15;131;86;64\n2026.10.21 08:20;127;83;\n';
    const csvSteps = 'Zeit,Schritte\n2026.10.30 10:00,100\n2026.10.30 12:00,200\n2026.10.15 09:00,4000\n';
    const pick = async (name, content) => {
      if (!(await root(page).locator('#btnCsv').isVisible())) await root(page).locator('#btnMore').click();
      const [fc] = await Promise.all([page.waitForEvent('filechooser'), root(page).locator('#btnCsv').click()]);
      await fc.setFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(content, 'utf8') });
    };
    await pick('Blutdruck 2026.10.20.csv', csvBp);
    await expect(root(page).locator('#csvMsg')).toContainText('Blutdruck: 2 Einträge');
    await pick('Schritte 2026.10.30.csv', csvSteps);
    await expect(root(page).locator('#csvMsg')).toContainText('Schritte: 1 Einträge');
    const bp2 = await dump(page, 'hc_blutdruck');
    expect(bp2['2026-10-20T081500']).toMatchObject({ sys: 131, dia: 86, puls: 64, quelle: 'datei:Blutdruck_2026.10.20' });
    expect(bp2['2026-10-21T082000'].puls).toBeNull();
    const tage = await dump(page, 'hc_tage');
    expect(tage['Schritte__2026-10-30'].felder.Schritte.sum).toBe(7000);   /* Gerät (Prio 4) bleibt */
    expect(tage['Schritte__2026-10-15']).toMatchObject({ prio: 1, quelle: 'datei:Schritte_2026.10.30' });

    const text = await page.evaluate(() => BL.nav.root('hc').textContent);
    expect(text).not.toMatch(/claude\.ai|Connector|Google Drive|Drive/i);
    expect(errors).toEqual([]);
  });
});
