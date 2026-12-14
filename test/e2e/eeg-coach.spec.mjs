/* E3: Muse-Schlafnacht über den Coach (log_eeg_night) und get_body (tief_eeg_min, tief_kal_min). PLAN-EEG-SCHLAF 3.4 und 3.5.
   Alles gegen BL.ai.setMock, ausschließlich erfundene Zahlen, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { openApp, setMock, co, openCoach, grantConsent, sendText, idle, getDoc, putDoc, countDocs, ask, toolReply, journal } from '../helpers/c-helpers.mjs';

const MIN = 60000;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const card = (page) => co(page).locator('.prop');

/** Datum relativ zu heute (lokal) als JJJJ-MM-TT */
function dayOffset(n) {
  const d = new Date(); d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const WAKE = dayOffset(-1), START_DAY = dayOffset(-2);
const NIGHT = { datum: WAKE, start: '22:30', ende: '06:45', tief_min: 55.5, rem_min: 95, leicht_min: 300, wach_min: 44.5, score: 71, intensitaet: 52, hf_mittel: 58, position: { links: 100, ruecken: 210 }, geraet: 'muse_s' };
const ID = START_DAY + 'T2230';
const call = (input) => ({ toolCalls: [{ name: 'log_eeg_night', input }] });

test.describe('E3: log_eeg_night im In-App-Coach', () => {
  test('ohne Anhang: Dokument nach Plan 1.2, Journal, Karte „Eingetragen“, Rückgängig entfernt es', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await page.evaluate(() => { window.__eeg = 0; BL.on('eeg', () => { window.__eeg++; }); });
    await ask(page, [call(NIGHT), 'Nacht eingetragen.']);
    const d = await getDoc(page, 'eeg_sitzungen/' + ID);
    expect(d).toBeTruthy();
    expect(d.art).toBe('schlaf');
    expect(d.quelle).toBe('coach');
    expect(d.geraet).toBe('muse_s');
    expect(d.datum).toBe(START_DAY);
    expect(d.zeit).toBe('22:30');
    expect(d.dauer_min).toBe(495);
    const s = d.schlaf;
    expect(s.aufwachtag).toBe(WAKE);
    expect(s.ende - s.start).toBe(495 * MIN);
    expect(d.t).toBe(s.start);
    expect(new Date(s.start).getHours()).toBe(22);
    expect(new Date(s.ende).getHours()).toBe(6);
    expect(new Date(s.ende).getMinutes()).toBe(45);
    expect(s.bett_min).toBe(495);
    expect(s.tief).toBe(55.5); expect(s.rem).toBe(95); expect(s.leicht).toBe(300); expect(s.wach).toBe(44.5);
    expect(s.schlaf_min).toBe(450.5);          /* rem + leicht + tief, nicht eingegeben */
    expect(s.score).toBe(71); expect(s.intensitaet).toBe(52); expect(s.hf_mittel).toBe(58);
    expect(s.position).toEqual({ links: 100, ruecken: 210 });
    expect(s.hilfe_min).toBeUndefined();
    expect(await page.evaluate(() => window.__eeg)).toBeGreaterThan(0);   /* Ereignis eeg für Snapshot und Zeilen */
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toHaveAttribute('data-status', 'eingetragen');
    await expect(card(page).locator('[data-act="undo"]')).toBeVisible();
    await expect(card(page)).toContainText('Tief 55,5');
    expect(await toolReply(page, 1)).toContain('eingetragen');
    const j = await journal(page, 'log_eeg_night');
    expect(j.status).toBe('eingetragen');
    expect(j.pfade).toEqual(['eeg_sitzungen/' + ID]);
    expect(j.bis - j.t).toBe(86400000);
    expect(j.vorher[0].data).toBeNull();
    await setMock(page, ['Okay, zurückgenommen.']);
    await card(page).locator('[data-act="undo"]').click();
    await expect(card(page).locator('.stamp')).toHaveText('Rückgängig gemacht', { timeout: 10000 });
    expect(await getDoc(page, 'eeg_sitzungen/' + ID)).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Start nach Mitternacht: Start-Tag = Aufwachtag, Id aus dem Startzeitpunkt; Dezimalkomma als Text wird gelesen', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ask(page, [call({ datum: WAKE, start: '01:10', ende: '08:00', tief_min: '57,5', rem_min: 70, leicht_min: 250, wach_min: 20, schlafhilfe_min: 4 }), 'Okay.']);
    const d = await getDoc(page, 'eeg_sitzungen/' + WAKE + 'T0110');
    expect(d).toBeTruthy();
    expect(d.datum).toBe(WAKE);
    expect(d.schlaf.aufwachtag).toBe(WAKE);
    expect(d.schlaf.bett_min).toBe(410);
    expect(d.schlaf.tief).toBe(57.5);
    expect(d.schlaf.hilfe_min).toBe(4);
    expect(d.geraet).toBe('');
    expect(errors).toEqual([]);
  });

  test('mit Bildanhang: nur eine Vorschlagskarte mit den Werten, erst „Übernehmen“ schreibt', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await setMock(page, [call(NIGHT), 'Vorschlag liegt vor.']);
    await openCoach(page);
    await co(page).locator('#fileIn').setInputFiles({ name: 'muse.png', mimeType: 'image/png', buffer: PNG });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
    await sendText(page, 'Das ist meine Muse-Nacht, bitte eintragen.');
    await idle(page);
    expect(await getDoc(page, 'eeg_sitzungen/' + ID)).toBeNull();
    await expect(card(page)).toHaveAttribute('data-status', 'offen');
    await expect(card(page)).toContainText('EEG-Schlafnacht');
    await expect(card(page)).toContainText('Tief 55,5');
    await expect(card(page)).toContainText('Bett 8 h 15 min');
    expect(await toolReply(page, 1)).toContain('wartet_auf_bestaetigung');
    await card(page).locator('[data-act="apply"]').click();
    await expect.poll(() => getDoc(page, 'eeg_sitzungen/' + ID), { timeout: 10000 }).toBeTruthy();
    const d = await getDoc(page, 'eeg_sitzungen/' + ID);
    expect(d.quelle).toBe('coach');
    expect(d.schlaf.tief).toBe(55.5);
    expect(d.schlaf.schlaf_min).toBe(450.5);
    expect(errors).toEqual([]);
  });

  test('belegte Startzeit: nichts_geschrieben mit Hinweis, vorhandenes Dokument bleibt', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await putDoc(page, 'eeg_sitzungen/' + ID, { datum: START_DAY, zeit: '22:30', t: 1, dauer_min: 480, art: 'schlaf', quelle: 'manuell', geraet: 'muse2', notiz: 'bleibt' });
    await ask(page, [call(NIGHT), 'Okay.']);
    const d = await getDoc(page, 'eeg_sitzungen/' + ID);
    expect(d.notiz).toBe('bleibt');
    expect(d.quelle).toBe('manuell');
    expect(await countDocs(page, 'eeg_sitzungen')).toBe(1);
    const reply = await toolReply(page, 1);
    expect(reply).toMatch(/nichts_geschrieben|schon eine EEG-Sitzung/);
    expect(errors).toEqual([]);
  });

  test('Vorabprüfung: fehlende Phase, Score 101, Summe unter 60 min, Ende vor Start, Zukunft gehen als Werkzeugfehler ans Modell, keine Karte, kein Dokument', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    const cases = [
      [{ ...NIGHT, rem_min: undefined }, /rem_min fehlt/],
      [{ ...NIGHT, score: 101 }, /score muss eine Zahl zwischen 0 und 100/],
      [{ ...NIGHT, tief_min: 10, rem_min: 10, leicht_min: 10, wach_min: 5 }, /weniger als 60 Minuten/],
      [{ ...NIGHT, start: '01:00', ende: '00:30' }, /ende muss nach start liegen/],
      [{ ...NIGHT, start: '22:30', ende: '22:30' }, /Zeit im Bett muss zwischen 1 und 16 Stunden/],
      [{ ...NIGHT, start: '25:00' }, /start muss HH:MM sein/],
      [{ ...NIGHT, datum: dayOffset(1) }, /Zukunft/],
      [{ ...NIGHT, position: { oben: 5 } }, /position muss/],
      [{ ...NIGHT, hf_mittel: 20 }, /hf_mittel muss eine Zahl zwischen 30 und 200/]
    ];
    for (const [input, re] of cases) {
      await ask(page, [call(input), 'Fehler gesehen.']);
      expect(await toolReply(page, 1), String(re)).toMatch(re);
    }
    await expect(card(page)).toHaveCount(0);
    expect(await countDocs(page, 'coach_vorschlaege')).toBe(0);
    expect(await countDocs(page, 'eeg_sitzungen')).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Abweichung Bettzeit/Phasen über 15 min: Hinweis in der Karte, Eintrag erfolgt trotzdem', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ask(page, [call({ ...NIGHT, wach_min: 10 }), 'Okay.']);
    expect(await getDoc(page, 'eeg_sitzungen/' + ID)).toBeTruthy();
    await expect(card(page)).toContainText('weichen um');
    expect(errors).toEqual([]);
  });

  test('Werkzeug steht in der Liste, Beschreibung nennt Aufwachtag und Sekunden-Umrechnung, ohne Beispielwerte', async ({ page }) => {
    await openApp(page);
    const t = await page.evaluate(() => { const x = BL.toolsWrite.tool('log_eeg_night'); return { direct: x.direct, mutates: x.mutates, req: x.inputSchema.required, desc: x.description, inDirect: BL.toolsWrite.DIRECT.includes('log_eeg_night') }; });
    expect(t.direct && t.mutates && t.inDirect).toBe(true);
    expect(t.req).toEqual(['start', 'ende', 'tief_min', 'rem_min', 'leicht_min', 'wach_min']);
    expect(t.desc).toContain('Aufwachtag');
    expect(t.desc).toContain('57 min 32 s sind 57,5 min');
    expect(t.desc).toMatch(/nichts schätzen/);
  });
});

/* ---------- get_body ---------- */
const NOW = '2026-11-02T11:00:00Z';
function fitbit(datum, startIso, min, tief) {
  const start = Date.parse(startIso);
  return [`${datum}_fb`, { datum, start, ende: start + min * MIN, src: 'google', schlaf: min, tief, rem: 80, leicht: min - tief - 85, wach: 5, sonst: 0, quelle: 'google-health' }];
}
function muse(datum, startIso, min, tief) {
  const start = Date.parse(startIso), rem = 80, leicht = min - tief - rem - 10;
  return [`m_${datum}`, { datum: startIso.slice(0, 10), zeit: '23:00', t: start, dauer_min: min, art: 'schlaf', quelle: 'coach', geraet: 'muse_s',
    schlaf: { aufwachtag: datum, start, ende: start + min * MIN, bett_min: min, schlaf_min: min - 10, tief, rem, leicht, wach: 10 } }];
}
const FB = [['2026-10-28', 'T', 60], ['2026-10-29', 'T', 60], ['2026-10-30', 'T', 60], ['2026-10-31', 'T', 60], ['2026-11-01', 'T', 60], ['2026-11-02', 'T', 60]];
const prev = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };
const startIso = (wake) => prev(wake) + 'T22:00:00Z';
const EEG_TIEF = { '2026-10-28': 90, '2026-10-29': 84, '2026-10-30': 96, '2026-10-31': 78 };   /* erfunden; 11-01 und 11-02 ohne Muse-Nacht */

async function seed(page, { schalter } = {}) {
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.tools && BL.healthMap && BL.storeAdmin && BL.sleepEeg);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
  await grantConsent(page, true);
  const hc = Object.fromEntries(FB.map(([d, , tief]) => fitbit(d, startIso(d), 400, tief)));
  const eeg = Object.fromEntries(Object.entries(EEG_TIEF).map(([d, t]) => muse(d, startIso(d), 400, t)));
  await page.evaluate(async ({ hc, eeg, schalter }) => {
    await BL.storeAdmin.bulkSet('hc_schlaf', hc);
    await BL.storeAdmin.bulkSet('eeg_sitzungen', eeg);
    if (schalter === false) { const s = await BL.store(''); await s.doc('config/schlaf').set({ v: 2, eeg_kalibrierung: false }); }
  }, { hc, eeg, schalter });
}
const body = (page) => page.evaluate(async () => { const t = BL.tools.list().find((x) => x.name === 'get_body'); return t.execute({ days: 14 }); });

test.describe('E3: get_body mit EEG-Feldern', () => {
  test('tief_eeg_min an Muse-Nächten, tief_kal_min (n = Paare) an Gerätenächten ohne Muse-Nacht, tief_min bleibt der Gerätewert', async ({ page }) => {
    await seed(page);
    const out = await body(page);
    const by = Object.fromEntries(out.werte.map((d) => [d.datum, d]));
    for (const [d, t] of Object.entries(EEG_TIEF)) {
      expect(by[d].tief_eeg_min, d).toBe(t);
      expect(by[d].tief_min, d).toBe(60);
      expect(by[d].tief_kal_min, d).toBeUndefined();
    }
    for (const d of ['2026-11-01', '2026-11-02']) {
      expect(by[d].tief_eeg_min, d).toBeUndefined();
      expect(by[d].tief_min, d).toBe(60);
      expect(by[d].tief_kal_n, d).toBe(4);
      expect(by[d].tief_kal_min, d).toBeGreaterThan(60);     /* Muse-Werte liegen über den Gerätewerten */
      expect(by[d].tief_kal_min, d).toBeLessThan(120);
    }
    const t = await page.evaluate(() => BL.tools.list().find((x) => x.name === 'get_body').description);
    expect(t).toContain('tief_eeg_min'); expect(t).toContain('tief_kal_min');
  });

  test('Schalter „EEG-Kalibrierung“ aus: tief_eeg_min bleibt, tief_kal_min entfällt', async ({ page }) => {
    await seed(page, { schalter: false });
    const by = Object.fromEntries((await body(page)).werte.map((d) => [d.datum, d]));
    expect(by['2026-10-28'].tief_eeg_min).toBe(90);
    expect(by['2026-11-02'].tief_kal_min).toBeUndefined();
    expect(by['2026-11-02'].tief_kal_n).toBeUndefined();
  });

  test('ohne BL.sleepEeg und ohne Muse-Nächte: keine EEG-Felder, kein Fehler', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => { BL.sleepEeg = undefined; });
    let by = Object.fromEntries((await body(page)).werte.map((d) => [d.datum, d]));
    expect(by['2026-11-02'].tief_min).toBe(60);
    expect(by['2026-11-02'].tief_kal_min).toBeUndefined();
    expect(by['2026-10-28'].tief_eeg_min).toBeUndefined();
    await seed(page);
    await page.evaluate(async () => { const c = (await BL.store('')).collection('eeg_sitzungen'); for (const d of (await c.get()).docs) await c.doc(d.id).delete(); });
    by = Object.fromEntries((await body(page)).werte.map((d) => [d.datum, d]));
    expect(by['2026-11-02'].tief_kal_min).toBeUndefined();
    expect(by['2026-11-02'].tief_min).toBe(60);
  });
});
