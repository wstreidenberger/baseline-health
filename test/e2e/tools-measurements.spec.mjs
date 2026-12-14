/* PLAN-CONNECTOR-WERTE P3/P4: get_measurements ohne Abschneiden (format 2, gültiges JSON, Kürzung nur der ältesten Zeilen) und get_body mit SpO2, Atemfrequenz, Energie.
   Synthetische Daten über BL.storeAdmin.bulkSet. */
import { test, expect } from '@playwright/test';
import { grantConsent } from '../helpers/c-helpers.mjs';

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.tools && BL.healthMap);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
  await grantConsent(page, true);
  return errors;
}
const run = (page, name, input, ctx) => page.evaluate(async ([n, i, c]) => { const t = BL.tools.list().find((x) => x.name === n); return t.execute(i, c || undefined); }, [name, input, ctx || null]);

/** 3 Blutdruckmessungen je Tag über 90 Tage (270), Quellen health-connect / manuell / Drive-Datei-ID */
async function seedBp(page) {
  await page.evaluate(async () => {
    const day = (i) => { const d = new Date(); d.setDate(d.getDate() - i); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const bp = {}, Q = ['health-connect', 'manuell', '1AbCdEfGhIjKlMnOpQrStUvWxYz012345'];
    for (let i = 0; i < 90; i++) for (let k = 0; k < 3; k++) {
      const hh = [7, 12, 19][k], t = new Date(); t.setDate(t.getDate() - i); t.setHours(hh, 10 + k, 14 + k * 10, 0);
      const id = day(i) + 'T' + String(hh).padStart(2, '0') + String(10 + k) + String(14 + k * 10);
      bp[id] = { id, datum: day(i), zeit: String(hh).padStart(2, '0') + ':' + (10 + k), t: t.getTime(), sys: 110 + k, dia: 70 + k, puls: k === 0 ? null : 60 + k, quelle: Q[k] };
    }
    await BL.storeAdmin.bulkSet('hc_blutdruck', bp);
  });
}

test.describe('get_measurements: kompaktes format 2, immer gültiges JSON', () => {
  test('Cloud-Kontext: alle 270 Blutdruckzeilen in höchstens 20 KB, Sekunden und Kurzquellen', async ({ page }) => {
    const errors = await open(page);
    await seedBp(page);
    const out = await run(page, 'get_measurements', { art: 'blutdruck' }, { cloud: true });
    const s = JSON.stringify(out);
    expect(s.length).toBeLessThanOrEqual(20000);
    expect(out).toMatchObject({ art: 'blutdruck', tage: 90, anzahl: 270, gezeigt: 270, format: 2, felder: ['zeit', 'sys', 'dia', 'puls', 'quelle'] });
    expect(out.hinweis_gekuerzt).toBeUndefined();
    expect(out.werte).toHaveLength(270);
    expect(out.gekuerzt).toBeUndefined();
    expect(out.werte[0][0] >= out.werte[1][0]).toBe(true);   // neueste zuerst
    const today = out.werte[0][0].slice(0, 10);
    expect(out.werte.filter((r) => r[0].startsWith(today))).toHaveLength(3);
    for (const r of out.werte) expect(r[0]).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    const q = new Set(out.werte.map((r) => r[4]));
    expect([...q].sort()).toEqual(['drive', 'hc', 'man']);
    expect(Object.keys(out.quellen).sort()).toEqual(['drive', 'hc', 'man']);
    const r19 = out.werte.find((r) => r[0].slice(11) === '19:12:34');
    expect(r19.slice(1, 4)).toEqual([112, 72, 62]);
    const r7 = out.werte.find((r) => r[0].slice(11) === '07:10:14');
    expect(r7[3]).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Coach-Kontext (6 KB): gültiges JSON, die ältesten Zeilen fehlen, gezeigt und hinweis_gekuerzt sagen es', async ({ page }) => {
    const errors = await open(page);
    await seedBp(page);
    const out = await run(page, 'get_measurements', { art: 'blutdruck' });
    const s = JSON.stringify(out);
    expect(s.length).toBeLessThanOrEqual(6000);
    expect(JSON.parse(s)).toEqual(out);
    expect(out.gekuerzt).toBeUndefined();
    expect(out.anzahl).toBe(270);
    expect(out.gezeigt).toBe(out.werte.length);
    expect(out.gezeigt).toBeGreaterThan(80);
    expect(out.gezeigt).toBeLessThan(270);
    expect(out.hinweis_gekuerzt).toBe(`nur die neuesten ${out.gezeigt} von 270`);
    const all = await run(page, 'get_measurements', { art: 'blutdruck' }, { cloud: true });
    expect(out.werte).toEqual(all.werte.slice(0, out.gezeigt));
    expect(errors).toEqual([]);
  });

  test('zeit kommt aus der Dokument-ID (Sekunden wie im Artifact), auch wenn t abweicht; ohne ID-Sekunden aus t, sonst Minute', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(async () => {
      const d = new Date(); d.setDate(d.getDate() - 1);
      const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9, 28, 0, 0).getTime();   // t ohne Sekunden (wie beim Import), ID mit Sekunden
      await BL.storeAdmin.bulkSet('hc_blutdruck', {
        [day + 'T092817']: { id: day + 'T092817', datum: day, zeit: '09:28', t, sys: 113, dia: 66, puls: null, quelle: 'health-connect' },
        x1: { id: 'x1', datum: day, zeit: '10:00', t: t + 32 * 60e3 + 9000, sys: 118, dia: 60, puls: null, quelle: 'manuell' },
        x2: { id: 'x2', datum: day, zeit: '11:15', sys: 120, dia: 62, puls: null, quelle: 'import' }
      });
    });
    const out = await run(page, 'get_measurements', { art: 'blutdruck' }, { cloud: true });
    expect(out.werte.map((r) => r[0].slice(11))).toEqual(['11:15:00', '10:00:09', '09:28:17']);
    expect(errors).toEqual([]);
  });

  test('Gewicht: 90 Tage kompakt, alle Zeilen im Coach-Limit', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(async () => {
      const day = (i) => { const d = new Date(); d.setDate(d.getDate() - i); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
      const m = {};
      for (let i = 0; i < 90; i++) { const id = 'Gewicht__' + day(i); m[id] = { id, typ: 'Gewicht', datum: day(i), felder: { Gewicht: { n: 1, sum: 78 + i / 100, avg: 78 + i / 100, min: 78, max: 79 } }, quelle: i % 2 ? 'health-connect' : 'google-health' }; }
      await BL.storeAdmin.bulkSet('hc_tage', m);
    });
    const out = await run(page, 'get_measurements', { art: 'gewicht' });
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(6000);
    expect(out).toMatchObject({ format: 2, felder: ['datum', 'wert', 'quelle'], anzahl: 90, gezeigt: 90 });
    expect(out.werte).toHaveLength(90);
    expect(out.werte[0][1]).toBe(78);
    expect(new Set(out.werte.map((r) => r[2]))).toEqual(new Set(['hc', 'gh']));
    expect(errors).toEqual([]);
  });

  test('griffkraft, vo2max, taille bleiben Objekte (werte), mit gezeigt', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(async () => {
      const d = new Date(); d.setDate(d.getDate() - 2);
      const day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      await BL.storeAdmin.bulkSet('dd_tests', { g1: { id: 'g1', datum: day, grip_l_kg: 40, grip_r_kg: 44 } });
      await BL.storeAdmin.bulkSet('hc_tage', { v1: { id: 'v1', typ: 'VO2max', datum: day, felder: { 'VO2max (ml/min/kg)': { n: 1, sum: 46, avg: 46, min: 46, max: 46 } }, quelle: 'health-connect' } });
      await BL.storeAdmin.bulkSet('koerper_messungen', { k1: { id: 'k1', datum: day, taille_cm: 86 } });
    });
    const g = await run(page, 'get_measurements', { art: 'griffkraft' });
    expect(g).toMatchObject({ art: 'griffkraft', anzahl: 1, gezeigt: 1 });
    expect(g.werte[0]).toMatchObject({ links_kg: 40, rechts_kg: 44 });
    expect(g.format).toBeUndefined();
    const v = await run(page, 'get_measurements', { art: 'vo2max' });
    expect(v.werte[0]).toMatchObject({ wert: 46, quelle: 'health-connect' });
    const t = await run(page, 'get_measurements', { art: 'taille' });
    expect(t.werte[0]).toMatchObject({ taille_cm: 86 });
    expect(errors).toEqual([]);
  });
});

test.describe('get_body: SpO2, Atemfrequenz, Energie; Kürzung entfernt die ältesten Tage', () => {
  async function seedDays(page, n) {
    await page.evaluate(async (n) => {
      const day = (i) => { const d = new Date(); d.setDate(d.getDate() - i); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
      const F = (v, n1) => ({ n: n1 || 1, sum: v * (n1 || 1), avg: v, min: v, max: v });
      const m = {}, e = {}, bp = {};
      for (let i = 0; i < n; i++) {
        const d = day(i), add = (typ, f) => { const id = typ + '__' + d; m[id] = { id, typ, datum: d, felder: f, quelle: 'health-connect' }; };
        add('Gewicht', { Gewicht: F(78.4), 'Körperfettanteil': F(18.2) }); add('Ruhepuls', { Ruheherzfrequenz: F(55) }); add('HRV', { 'HRV (Nacht, RMSSD)': F(42) });
        add('Schritte', { Schritte: { n: 1, sum: 8000, avg: 8000, min: 8000, max: 8000 } }); add('SpO2', { 'SpO2 (%)': F(96.4) }); add('Atmung', { 'Atemfrequenz pro Minute': F(14.6) });
        add('Verbrannte Energie', { Gesamtkalorien: { n: 1, sum: 2543.4, avg: 2543.4, min: 2543.4, max: 2543.4 } });
        e[d] = { id: d, datum: d, score: 70, band: 'gelb' };
        const bid = d + 'T071000'; bp[bid] = { id: bid, datum: d, zeit: '07:10', t: Date.now(), sys: 120, dia: 80, puls: 60, quelle: 'health-connect' };
      }
      await BL.storeAdmin.bulkSet('hc_tage', m); await BL.storeAdmin.bulkSet('pz_erholung', e); await BL.storeAdmin.bulkSet('hc_blutdruck', bp);
    }, n);
  }

  test('neue Felder spo2, atemfrequenz, energie_kcal', async ({ page }) => {
    const errors = await open(page);
    await seedDays(page, 3);
    const out = await run(page, 'get_body', { days: 14 });
    const d = out.werte.at(-1);
    expect(d).toMatchObject({ gewicht: 78.4, ruhepuls: 55, hrv: 42, schritte: 8000, spo2: 96.4, atemfrequenz: 14.6, energie_kcal: 2543, bp: ['120/80'] });
    expect(out.gezeigt_tage).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('60 Tage: Cloud-Kontext liefert alle Tage, Coach-Kontext nur die neuesten (gültiges JSON, ältere fehlen)', async ({ page }) => {
    const errors = await open(page);
    await seedDays(page, 61);
    const cloud = await run(page, 'get_body', { days: 60 }, { cloud: true });
    expect(JSON.stringify(cloud).length).toBeLessThanOrEqual(20000);
    expect(cloud.werte.length).toBeGreaterThanOrEqual(60);
    expect(cloud.gezeigt_tage).toBeUndefined();
    const coach = await run(page, 'get_body', { days: 60 });
    const s = JSON.stringify(coach);
    expect(s.length).toBeLessThanOrEqual(6000);
    expect(coach.gekuerzt).toBeUndefined();
    expect(coach.werte.length).toBeGreaterThan(7);
    expect(coach.werte.length).toBeLessThan(cloud.werte.length);
    expect(coach.gezeigt_tage).toBe(coach.werte.length);
    expect(coach.hinweis_gekuerzt).toBe(`nur die neuesten ${coach.werte.length} von ${cloud.werte.length} Tagen`);
    expect(coach.werte.at(-1).datum).toBe(cloud.werte.at(-1).datum);   // die neuesten bleiben
    expect(coach.werte[0]).toHaveProperty('erholung_band');           // keine Felder weggelassen
    expect(errors).toEqual([]);
  });
});

test.describe('log_measurement: Körpermaße und DEXA-Schlüssel (W-KM)', () => {
  const tool = (page) => page.evaluate(() => { const t = BL.tools.list().find((x) => x.name === 'log_measurement'); return { description: t.description, props: Object.keys(t.inputSchema.properties) }; });

  test('Beschreibung nennt die neuen Schlüssel, Schema kennt anbieter', async ({ page }) => {
    const errors = await open(page);
    const t = await tool(page);
    for (const k of ['hals_cm', 'schulter_cm', 'brust_cm', 'taille_cm', 'bauch_cm', 'hueften_cm', 'oberarm_l_cm', 'unterarm_r_cm', 'oberschenkel_l_cm', 'wade_r_cm',
      'fett_arme_kg', 'mager_rumpf_kg', 'fett_android_pct', 'fett_gynoid_pct', 'viszeralfett_kg', 'bmd_gcm2', 't_score', 'z_score', 'dexa']) expect(t.description).toContain(k);
    expect(t.props).toContain('anbieter');
    expect(errors).toEqual([]);
  });

  test('Umfänge und DEXA-Werte werden gemerged gespeichert, Bereiche geprüft, get_measurements liefert sie', async ({ page }) => {
    const errors = await open(page);
    const day = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    await page.evaluate(async (day) => { await BL.storeAdmin.bulkSet('koerper_messungen', { k1: { id: 'k1', datum: day, taille_cm: 86, quelle: 'manuell' } }); }, day);
    /* k1 ist ein Fremd-Dokument-ID-Fall; der Coach schreibt unter koerper_messungen/<datum> */
    const r = await run(page, 'log_measurement', { art: 'koerperzusammensetzung', datum: day, felder: { hals_cm: 38.5, bauch_cm: 84, hueften_cm: 99, wade_l_cm: 38 } });
    expect(r.ok).toBe(true);
    const r2 = await run(page, 'log_measurement', { art: 'koerperzusammensetzung', datum: day, anbieter: 'Praxis Test', notiz: 'Scan', felder: { fett_arme_kg: 3.1, mager_beine_kg: 18.2, fett_android_pct: 21.5, viszeralfett_kg: 0.4, t_score: -0.4, z_score: 0.2, bmd_gcm2: 1.25 } });
    expect(r2.ok).toBe(true);
    const doc = await page.evaluate(async (day) => { const s = await BL.store(''); const x = await s.doc('koerper_messungen/' + day).get(); return x.exists ? x.data() : null; }, day);
    expect(doc).toMatchObject({ datum: day, hals_cm: 38.5, bauch_cm: 84, hueften_cm: 99, wade_l_cm: 38, fett_arme_kg: 3.1, mager_beine_kg: 18.2, fett_android_pct: 21.5, viszeralfett_kg: 0.4, t_score: -0.4, z_score: 0.2, bmd_gcm2: 1.25, anbieter: 'Praxis Test', notiz: 'Scan' });
    const out = await run(page, 'get_measurements', { art: 'koerperzusammensetzung' });
    expect(out.werte.find((w) => w.datum === day)).toMatchObject({ hals_cm: 38.5, fett_arme_kg: 3.1, anbieter: 'Praxis Test' });
    for (const felder of [{ hals_cm: 9 }, { wade_r_cm: 251 }, { fett_gynoid_pct: 75 }, { fett_rumpf_kg: 201 }, { t_score: 7 }, { z_score: -6.5 }]) {
      await expect(run(page, 'log_measurement', { art: 'koerperzusammensetzung', datum: day, felder })).rejects.toThrow(/Zahl|number/i);
    }
    await expect(run(page, 'log_measurement', { art: 'koerperzusammensetzung', datum: day, felder: { nackenumfang: 40 } })).rejects.toThrow(/hals_cm/);
    expect(errors).toEqual([]);
  });
  test('DEXA-Scan behält quelle dexa, auch wenn danach am selben Tag Umfänge eingetragen werden (Coach und Fallback)', async ({ page }) => {
    const errors = await open(page);
    const day = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 3); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    const get = (d) => page.evaluate(async (d) => { const s = await BL.store(''); const x = await s.doc('koerper_messungen/' + d).get(); return x.exists ? x.data() : null; }, d);
    expect((await run(page, 'log_measurement', { art: 'koerperzusammensetzung', datum: day, quelle: 'dexa', anbieter: 'Praxis D', felder: { fett_rumpf_kg: 9.1, bmd_gcm2: 1.2 } })).ok).toBe(true);
    expect(await get(day)).toMatchObject({ quelle: 'dexa', fett_rumpf_kg: 9.1 });
    expect((await run(page, 'log_measurement', { art: 'koerperzusammensetzung', datum: day, felder: { hals_cm: 38 } })).ok).toBe(true);
    expect(await get(day)).toMatchObject({ quelle: 'dexa', fett_rumpf_kg: 9.1, hals_cm: 38 });
    await page.evaluate(() => { BL.measure = null; });
    const day2 = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 4); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    expect((await run(page, 'log_measurement', { art: 'koerperzusammensetzung', datum: day2, quelle: 'dexa', felder: { z_score: 0.3 } })).ok).toBe(true);
    expect((await run(page, 'log_measurement', { art: 'koerperzusammensetzung', datum: day2, felder: { brust_cm: 100 } })).ok).toBe(true);
    expect(await get(day2)).toMatchObject({ quelle: 'dexa', z_score: 0.3, brust_cm: 100 });
    expect(errors).toEqual([]);
  });
  test('Fallback ohne BL.measure (zweite KZ_KEYS-Kopie in 41-tools-write): neue Schlüssel, Bereiche, Anbieter', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => { BL.measure = null; });
    const day = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 2); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); });
    const r = await run(page, 'log_measurement', { art: 'koerperzusammensetzung', datum: day, anbieter: 'Praxis B', felder: { brust_cm: 101, oberschenkel_r_cm: 58, fett_beine_kg: 6.2, fett_gynoid_pct: 30, z_score: 0.1 } });
    expect(r.ok).toBe(true);
    const doc = await page.evaluate(async (day) => { const s = await BL.store(''); const x = await s.doc('koerper_messungen/' + day).get(); return x.exists ? x.data() : null; }, day);
    expect(doc).toMatchObject({ brust_cm: 101, oberschenkel_r_cm: 58, fett_beine_kg: 6.2, fett_gynoid_pct: 30, z_score: 0.1, anbieter: 'Praxis B', quelle: 'coach' });
    for (const felder of [{ brust_cm: 9 }, { fett_android_pct: 71 }, { mager_arme_kg: 250 }, { t_score: 8 }]) {
      await expect(run(page, 'log_measurement', { art: 'koerperzusammensetzung', datum: day, felder })).rejects.toThrow(/Zahl|number/i);
    }
    expect(errors).toEqual([]);
  });
});
