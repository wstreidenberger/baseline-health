/* Tiefschlaf-Oberfläche (Paket T2), Ende zu Ende: config/schlaf, Einstellungen mit Methodenwahl und sieben „i“-Sheets, Zeile im Schlaf-Panel (Slot koerper:schlaf:rows),
   Snapshot „Heute“ ohne Puls-Index als Minuten, Heute-Ring. Daten: die drei echten Nächte (test/fixtures/sleep-nights.json, um 300 Tage zurück: Aufwachtage 07., 08., 09.01.2026)
   als hc_schlaf-Dokumente, dazu pz_naechte aus test/fixtures/pz-naechte-sample.json (09.01.: idx.tief 116, das darf nie als „Tief 116 min“ auf Heute erscheinen).
   Die Uhr steht fest auf 10.01.2026 12:00 (Europe/Berlin). Standard ist M2: 05.11. (Original) = Withings 47 min Tief bei 596 min Schlaf = 7,9 %. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const GH = JSON.parse(fs.readFileSync(new URL('../fixtures/sleep-nights.json', import.meta.url), 'utf8'));
const PZ = JSON.parse(fs.readFileSync(new URL('../fixtures/pz-naechte-sample.json', import.meta.url), 'utf8'));
const NOW = '2026-01-10T12:00:00+01:00';
const DOI = /10\.\d{4,}\/[^\s;]+/;

/* Zusätzliche Puls-Nächte vor dem Beispiel (deterministisch, idx.tief 100; alg 11 wie das Beispiel, damit das pz-Panel sie nicht zeichnet – ihm fehlen Kurven und Segmente): damit M7 die geforderten 10 Nächte Basis hat. Median der Basis = 100, Heute-Nacht 116 -> +16 %. */
function extraPz() {
  const o = {};
  for (let i = 0; i < 14; i++) {
    const d = new Date(Date.UTC(2025, 11, 19 + i, 12)).toISOString().slice(0, 10);
    o[d] = { datum: d, start: Date.UTC(2025, 11, 19 + i, 21), ende: Date.UTC(2025, 11, 20 + i, 6), alg: 11, quelle: 'fitbit', eingeschraenkt: false, kalibriert: true, min: { fenster: 500, ohneDaten: 0, schlaf: 480, wach: 20, waso: 10 }, idx: { erholsam: 180, leicht: 250, rem: 130, tief: 100, tief35: 80, tiefMoeglich: 110, tiefSicher: 90 }, basis: { med: 70, n: 28, sd: 4 } };
  }
  return o;
}

async function open(page, { lang = null, profil = { geburtsdatum: '1995-05-05', geschlecht: 'm' } } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.store && BL.storeAdmin && BL.healthMap && BL.snapshot && BL.nav && BL.backup && BL.sleepUi && BL.sleepDeep);
  await page.evaluate(async ({ gh, pz, kal, extra, lang, profil }) => {
    await BL.storeAdmin.clearAll();
    await BL.backup.markStarted();
    const hc = {}; BL.healthMap.sleepDocs(gh, { quelle: 'health-connect' }).forEach((d) => { hc[d.id] = d; });
    await BL.storeAdmin.bulkSet('hc_schlaf', hc);
    const nights = Object.assign({}, extra); pz.forEach((n) => { nights[n.datum] = Object.assign({ start: n.fitbit.start, ende: n.fitbit.ende }, n); });
    await BL.storeAdmin.bulkSet('pz_naechte', nights);
    await BL.storeAdmin.bulkSet('pz_kalibrierung', { aktuell: kal });
    await BL.config.load();
    await BL.config.save({ profile: profil });
    try { localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); } catch (e) { /* egal */ }
  }, { gh: GH, pz: PZ.naechte, kal: PZ.kalibrierung, extra: extraPz(), lang, profil });
  if (lang) {
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.sleepUi && BL.snapshot);
  }
  return errors;
}
/* D2: die Vergleichszeilen (Erholung, Schlaf, Training) liegen im Abschnitt „Werte“ auf Heute; er wird nach dem Wechsel geöffnet */
const go = (page, tok, o) => page.evaluate(async ([t, x]) => { BL.nav.go(t, x || undefined); if (t === 'uebersicht') { for (let i = 0; i < 40; i++) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) { r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); break; } await new Promise((r) => setTimeout(r, 50)); } } }, [tok, o || null]);
const snap = (page) => page.evaluate(async () => { await BL.snapshot.build(); return (await BL.snapshot.get()).heute.schlaf; });
const cfgDoc = (page) => page.evaluate(async () => { const s = await (await BL.store('')).doc('config/schlaf').get(); return s.exists ? s.data() : null; });
const heute = (page) => page.locator('#host-ov');
const schlafScore = (page) => heute(page).locator('#cmpBox .cmp-row', { hasText: /Schlaf|Sleep/ });

test.describe('Tiefschlaf-Oberfläche (T2)', () => {
  test('Standard M2: Snapshot und Heute zeigen den Anteil, nie den Puls-Index als Minuten', async ({ page }) => {
    const errors = await open(page);
    const s = await snap(page);
    expect(s).toMatchObject({ datum: '2026-01-09', dauer_min: 596, tief_min: 47, quelle: 'withings', grund: 'fitbit_unvollstaendig_luecke' });
    expect(s.tief).toMatchObject({ methode: 'm2', wert: 7.9, einheit: '%', key: 'sd.m2', unsicher: false, experimentell: false });
    expect(s.tief.details).toBeUndefined();
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('Tief 7,9 %');
    await expect(schlafScore(page)).toContainText('passiv');
    await expect(heute(page)).not.toContainText('Tief 116');
    await expect(heute(page)).not.toContainText('116 min');
    expect(errors).toEqual([]);
  });

  test('Einstellungen: sieben Radios, Wechsel auf M7 schreibt config/schlaf, Ereignis, Snapshot neu, Heute ohne Minuten', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => { window.__ev = []; BL.on('schlaf:config', (d) => window.__ev.push(d.tief_methode)); });
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    await expect(st.locator('input[name="sd-methode"]')).toHaveCount(7);
    await expect(st.locator('input[name="sd-methode"][value="m2"]')).toBeChecked();
    await expect(st.locator('[data-sd-opt="m2"]')).toContainText('Standard');
    await expect(st.locator('[data-sd-opt="m4"]')).toContainText('experimentell');
    await expect(st.locator('[data-sd-opt="m7"]')).toContainText('nur relativ');
    await st.locator('[data-sd-opt="m7"] label').click();
    await expect.poll(() => cfgDoc(page)).toEqual({ v: 2, tief_methode: 'm7', eeg_kalibrierung: true, dauer_quelle: 'geraet' });
    expect(await page.evaluate(() => window.__ev)).toEqual(['m7']);
    await expect.poll(async () => page.evaluate(async () => { const d = await BL.snapshot.get(); return d && d.heute.schlaf.tief && d.heute.schlaf.tief.methode; })).toBe('m7');
    const s = await page.evaluate(async () => (await BL.snapshot.get()).heute.schlaf);
    expect(s.tief).toMatchObject({ methode: 'm7', wert: 16, einheit: '%', key: 'sd.m7', relativ: true });
    expect(s.tief.params.zielTief).toBe(75);
    expect(s.tief_min).toBe(47);   // Gerätewert (M1), nie der Index
    await expect(st.locator('[data-page="ext-schlaf"] small')).toContainText('Puls-Index');
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('Puls-Index +16 %');
    await expect(schlafScore(page)).not.toContainText('min');
    await expect(heute(page)).not.toContainText('116');
    // ungültige Methode wird abgelehnt, das Dokument bleibt
    expect(await page.evaluate(() => BL.sleepUi.config.save({ tief_methode: 'm9' }).then(() => 'ok', () => 'fehler'))).toBe('fehler');
    expect(await cfgDoc(page)).toEqual({ v: 2, tief_methode: 'm7', eeg_kalibrierung: true, dauer_quelle: 'geraet' });
    // fehlendes Dokument = M2
    await page.evaluate(async () => { await (await BL.store('')).doc('config/schlaf').delete(); });
    expect(await page.evaluate(() => BL.sleepUi.config.load())).toEqual({ v: 2, tief_methode: 'm2', eeg_kalibrierung: true, dauer_quelle: 'geraet' });
    expect(errors).toEqual([]);
  });

  test('alle sieben Methoden: Ergebnis im Snapshot und Text auf Heute', async ({ page }) => {
    const errors = await open(page, { profil: { geburtsdatum: '2004-06-01', geschlecht: 'm' } });   // 21 Jahre: Tabellenzeile 16–25
    const erwartet = {
      m1: { wert: 47, text: 'Tief 47 min' },
      m2: { wert: 7.9, text: 'Tief 7,9 %' },
      m3: { wert: null, key: 'sd.zuwenig' },
      m4: { key: 'sd.m4' },
      m5: { wert: 7.9, key: 'sd.m5.nur_mittel', text: 'Tief 7,9 %, Tabelle: nur Mittelwert', unsicher: true },
      m6: { wert: -26, text: 'Fitbit −26 min vs. Withings', unsicher: true },
      m7: { wert: 16, text: 'Puls-Index +16 % vs. Basis' }
    };
    for (const m of Object.keys(erwartet)) {
      await page.evaluate((x) => BL.sleepUi.config.save({ tief_methode: x }), m);
      const s = await snap(page);
      expect(s.tief.methode).toBe(m);
      const e = erwartet[m];
      if ('wert' in e) expect(s.tief.wert).toBe(e.wert);
      if (e.key) expect(s.tief.key).toBe(e.key);
      if (e.unsicher) expect(s.tief.unsicher).toBe(true);
      await go(page, 'uebersicht');
      if (e.text) await expect(schlafScore(page)).toContainText(e.text);
      if (m === 'm4') await expect(schlafScore(page)).toContainText('(exp.)');
      if (m === 'm5') await expect(schlafScore(page)).toContainText('~');
      await expect(heute(page)).not.toContainText('Tief 116');
    }
    // M5 ohne Tabellenzeile (30 Jahre) und ohne Alter: ehrlich, kein erfundener Bereich
    for (const [profil, key] of [[{ geburtsdatum: '1995-05-05', geschlecht: 'm' }, 'sd.m5.kein_band'], [{ geburtsdatum: '', geschlecht: 'm' }, 'sd.m5.kein_alter']]) {
      await page.evaluate(async (p) => { await BL.config.save({ profile: p }); await BL.sleepUi.config.save({ tief_methode: 'm5' }); }, profil);
      const s = await snap(page);
      expect(s.tief).toMatchObject({ methode: 'm5', key, unsicher: true });
      expect(s.tief.params.lo).toBeNull();
      expect(s.tief.params.hi).toBeNull();
      expect(s.tief.params.lage).toBeNull();
    }
    expect(errors).toEqual([]);
  });

  test('jedes „i“ öffnet ein Sheet mit Berechnung, Zielgruppe, Evidenz, Gerätegrenzen, Quellen und einer DOI; M5 mit Widerspruch, ehrlich ohne Bereich', async ({ page }) => {
    const errors = await open(page);
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    const heads = ['Berechnung', 'Für wen', 'Evidenz', 'Gerätegrenzen', 'Quellen'];
    for (const m of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']) {
      await st.locator(`[data-sd-opt="${m}"] [data-sd-i]`).click();
      const body = st.locator(`[data-sd-info-body="${m}"]`);
      await expect(body).toBeVisible();
      const txt = await body.innerText();
      for (const h of heads) expect(txt).toContain(h);
      expect(txt).toMatch(DOI);
      expect(txt.toLowerCase()).toContain('letzte nacht');   // „Letzte Nacht: …“ oder „Für die letzte Nacht gibt es keinen Wert“ (M3)
      expect(txt).toContain('keine Diagnose');
      expect(txt).not.toMatch(/\b(du solltest|empfehle|Diagnose lautet)\b/i);
      if (m === 'm5') {
        const w = body.locator('[data-sd-widerspruch]');
        await expect(w).toBeVisible();
        await expect(w).toContainText('Van Cauter 2000');
        await expect(w).toContainText('Boulos 2019');
        await expect(w).toContainText('Ohayon 2004');
        // 30 Jahre, männlich: keine Tabellenzeile, keine Spanne
        expect(txt).toContain('enthält die Normtabelle keine Zeile');
        expect(txt).not.toMatch(/\d\s*bis\s*\d+\s*%/);
        for (const d of ['10.1093/sleep/27.7.1255', '10.1016/S2213-2600(19)30057-8', '10.1001/jama.284.7.861']) expect(txt).toContain(d);
      }
      if (m === 'm4') expect(txt).toContain('experimentell');
      if (m === 'm7') expect(txt).toContain('75 min');
      if (m === 'm3') expect(txt).toContain('zu wenige Nächte');
      for (const d of ['10.1161/HYPERTENSIONAHA.111.174409', '10.1001/jamaneurol.2023.3889']) expect(txt).toContain(d);
      expect(txt).toContain('keine Ursache');
      await st.locator('.sheet-x').last().click();
      await expect(body).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test('Schlaf-Panel: Zeile „Tiefschlaf · …“ im Slot, Tipp öffnet die Tabelle aller Methoden, Methodenwechsel aktualisiert die Zeile', async ({ page }) => {
    const errors = await open(page);
    await go(page, 'koerper', { sub: 'schlaf' });
    const pz = page.locator('#host-pz');
    const row = pz.locator('#schlafExt [data-ext="tiefschlaf"]');
    await expect(row).toContainText('Tiefschlaf · Anteil am Schlaf %');
    await expect(row).toContainText('Tief 7,9 %');
    await row.locator('button').click();
    const sheet = pz.locator('.sheet');
    await expect(sheet).toContainText('Alle Methoden für diese Nacht');
    await expect(sheet.locator('[data-sd-row]')).toHaveCount(7);
    await expect(sheet.locator('[data-sd-row="m1"]')).toContainText('Tief 47 min');
    await expect(sheet.locator('[data-sd-row="m4"]')).toContainText('experimentell');
    await expect(sheet.locator('[data-sd-row="m7"]')).toContainText('Puls-Index +16 %');
    await expect(sheet.locator('[data-sd-row="m7"]')).toContainText('nur relativ');
    await expect(sheet.locator('[data-sd-row="m5"]')).toContainText('~');
    await sheet.locator('[data-sd-i="m3"]').click();
    await expect(pz.locator('[data-sd-info-body="m3"]')).toBeVisible();
    await page.evaluate(() => BL.ui.closeAll());
    await page.evaluate(() => BL.sleepUi.config.save({ tief_methode: 'm1' }));
    await expect(row).toContainText('Tiefschlaf · Minuten (Gerät)');
    await expect(row).toContainText('Tief 47 min');
    expect(errors).toEqual([]);
  });

  test('Sprache: Englisch zeigt englische Texte, Spanisch fällt auf Englisch zurück (keine Schlüssel sichtbar)', async ({ page }) => {
    const errors = await open(page, { lang: 'en' });
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('Deep 7.9 %');
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    await expect(st.locator('[data-sd-opt="m2"]')).toContainText('Share of sleep %');
    await expect(st.locator('[data-sd-opt="m2"]')).toContainText('Default');
    await expect(st.locator('.sd')).not.toContainText(/\bsd\.[a-z]/);
    await page.evaluate(() => { try { localStorage.setItem('bl.lang', 'es'); } catch (e) { /* egal */ } });
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.sleepUi);
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    await expect(page.locator('#host-st [data-sd-opt="m2"]')).toContainText('Share of sleep %');
    await expect(page.locator('#host-st .sd')).not.toContainText(/\bsd\.[a-z]/);
    expect(errors).toEqual([]);
  });

  test('ohne Gerätenächte: Snapshot fällt für die Dauer auf pz_naechte zurück, ohne Tiefschlaf-Minuten; Heute zeigt keinen Puls-Index als Minuten', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(async () => { const c = (await BL.store('')).collection('hc_schlaf'); for (const d of (await c.get()).docs) await c.doc(d.id).delete(); });
    const s = await snap(page);
    expect(s.dauer_min).toBe(PZ.naechte.find((n) => n.datum === '2026-01-10').min.schlaf);
    expect(s.tief_min).toBeNull();
    expect(s.tief).toBeUndefined();
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).not.toContainText('Tief');
    await expect(heute(page)).not.toContainText('Tief 98');
    expect(errors).toEqual([]);
  });
});

/* ======================= EEG-Kalibrierung (Paket E4, PLAN-EEG-SCHLAF 2.2, 2.3, 3.2) =======================
   Daten ausschließlich erfunden: Muse-Nächte aus test/fixtures/eeg-nights-sample.json (Aufwachtage 28.12., 31.12., 02.01., 06.01., 07.01. mit Gerätenacht, 10.01. und 22.12. ohne),
   dazu eine eigene Muse-Nacht am 05.01. (EEG 70 min) mit Fitbit 2 min (Ausreißer) und synthetische Fitbit-/Withings-Nächte (23:00–07:00 MEZ, hc_schlaf-Form).
   Fitbit-Paare (Aufwachtag: EEG / Gerät): 28.12. 61/39, 31.12. 44/28, 02.01. 58,5/41, 06.01. 49/36, 07.01. 63/50 -> fünf gültige Paare, 05.01. Ausreißer.
   Von Hand gerechnet (C = 10, Halbwertszeit 45 Tage, heute 10.01.): ln-Verhältnisse 0,371 / 0,351 / 0,295 / 0,249 / 0,196, gewichteter Median 0,295 -> Faktor 1,34,
   Quartile 1,28 und 1,42, n = 5 (nicht unsicher). Fitbit 09.01. 38 min -> (38 + 10) × 1,34 − 10 = 54 min (Spanne 51–58). Withings: zwei Paare (28.12., 31.12.) -> „noch 2 von 3“. */
const EEG_FX = JSON.parse(fs.readFileSync(new URL('../fixtures/eeg-nights-sample.json', import.meta.url), 'utf8'));
const EEG_MIT_GERAET = ['2025-12-28', '2025-12-31', '2026-01-02', '2026-01-06', '2026-01-07'];
const FIT = { '2025-12-28': 39, '2025-12-31': 28, '2026-01-02': 41, '2026-01-05': 2, '2026-01-06': 36, '2026-01-07': 50, '2026-01-08': 35, '2026-01-09': 38 };
const WIT = { '2025-12-28': 50, '2025-12-31': 55 };
const eegAusFixture = (tage) => EEG_FX.docs.filter((d) => d.art === 'schlaf' && tage.includes(d.schlaf.aufwachtag));
const eegNacht05 = () => {
  const start = Date.parse('2026-01-04T22:58:00+01:00');
  return { id: '2026-01-04T2258', datum: '2026-01-04', zeit: '22:58', t: start, dauer_min: 460, art: 'schlaf', quelle: 'manuell', geraet: 'muse_s',
    schlaf: { aufwachtag: '2026-01-05', start, ende: start + 460 * 60000, bett_min: 460, schlaf_min: 440, tief: 70, rem: 90, leicht: 280, wach: 20, score: 66, intensitaet: 45 } };
};
const vortag = (d) => new Date(Date.parse(d + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10);
/* hc_schlaf-Dokument im Format von BL.healthMap.sleepDocs; src google = Fitbit, withings = Withings */
function devDoc(w, tief, wit) {
  const start = Date.parse(vortag(w) + 'T23:' + (wit ? '10' : '00') + ':00+01:00'), ende = start + (wit ? 470 : 480) * 60000;
  const rem = 100, leicht = 300, wach = 28, schlaf = tief + rem + leicht, bett = Math.round((ende - start) / 60000), daten = schlaf + wach;
  const src = wit ? 'withings' : 'google';
  return { id: w + '_23' + (wit ? '10' : '00') + '_' + src, datum: w, start, ende, src, tief, rem, leicht, wach, sonst: 0, schlaf, effizienz: null, quelle: 'health-connect', geraet: wit ? 'withings' : 'fitbit',
    bett_min: bett, daten_min: daten, ohneDaten_min: Math.max(0, bett - daten), phasen: '' };
}
const mapById = (arr) => { const o = {}; arr.forEach((d) => { o[d.id] = d; }); return o; };

async function openEeg(page, { lang = null, eegTage = EEG_MIT_GERAET, mit05 = true, fit = FIT, wit = WIT, extraEeg = [], cfg = null, profil = { geburtsdatum: '1995-05-05', geschlecht: 'm' } } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.store && BL.storeAdmin && BL.healthMap && BL.snapshot && BL.nav && BL.backup && BL.sleepUi && BL.sleepEeg);
  const eeg = eegAusFixture(eegTage).concat(mit05 && eegTage.length ? [eegNacht05()] : []).concat(extraEeg);
  const hc = [];
  Object.keys(fit).forEach((w) => hc.push(devDoc(w, fit[w], false)));
  Object.keys(wit).forEach((w) => hc.push(devDoc(w, wit[w], true)));
  await page.evaluate(async ({ hc, eeg, cfg, lang, profil }) => {
    await BL.storeAdmin.clearAll();
    await BL.backup.markStarted();
    const m = (a) => { const o = {}; a.forEach((d) => { o[d.id] = d; }); return o; };
    await BL.storeAdmin.bulkSet('hc_schlaf', m(hc));
    if (eeg.length) await BL.storeAdmin.bulkSet('eeg_sitzungen', m(eeg));
    if (cfg) await BL.storeAdmin.bulkSet('config', { schlaf: cfg });
    await BL.config.load();
    await BL.config.save({ profile: profil });
    try { localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); } catch (e) { /* egal */ }
  }, { hc, eeg, cfg, lang, profil });
  if (lang) {
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.sleepUi && BL.snapshot);
  }
  return errors;
}
const eegSt = (page) => page.locator('#host-st [data-sd-eeg-status]');
const keineQuerscroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

test.describe('EEG-Kalibrierung (E4)', () => {
  test('config/schlaf v2: Schalter Standard an, v1-Dokument liest true, aus schreibt false, Ereignis, Snapshot neu', async ({ page }) => {
    const errors = await openEeg(page, { cfg: { v: 1, tief_methode: 'm1' } });
    expect(await page.evaluate(() => BL.sleepUi.config.load())).toEqual({ v: 2, tief_methode: 'm1', eeg_kalibrierung: true, dauer_quelle: 'geraet' });
    await page.evaluate(() => { window.__ev = []; BL.on('schlaf:config', (d) => window.__ev.push(d)); });
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    const sw = st.locator('[data-sd-eeg-switch]');
    await expect(st.locator('[data-sd-eeg] h3')).toContainText('EEG-Kalibrierung (Muse)');
    await expect(st.locator('[data-sd-eeg]')).toContainText('Tiefschlaf mit EEG-Nächten kalibrieren');
    await expect(sw).toBeChecked();
    // Kalibrierung wirkt: M1 54 min (Gerät 38)
    expect((await snap(page)).tief).toMatchObject({ methode: 'm1', wert: 54, params: { tief_quelle: 'kal', tief_geraet: 38, kal_n: 5 } });
    await sw.click();
    await expect.poll(() => cfgDoc(page)).toEqual({ v: 2, tief_methode: 'm1', eeg_kalibrierung: false, dauer_quelle: 'geraet' });
    expect((await page.evaluate(() => window.__ev)).pop()).toEqual({ v: 2, tief_methode: 'm1', eeg_kalibrierung: false, dauer_quelle: 'geraet' });
    await expect(st.locator('[data-sd-eeg-aus]')).toBeVisible();
    await expect.poll(async () => page.evaluate(async () => { const d = await BL.snapshot.get(); return d && d.heute.schlaf.tief_quelle; })).toBe('geraet');
    const s = await page.evaluate(async () => (await BL.snapshot.get()).heute.schlaf);
    expect(s.tief).toMatchObject({ methode: 'm1', wert: 38 });
    expect(s).toMatchObject({ tief_min: 38, tief_eff_min: 38, tief_quelle: 'geraet' });
    await sw.click();
    await expect.poll(() => cfgDoc(page)).toEqual({ v: 2, tief_methode: 'm1', eeg_kalibrierung: true, dauer_quelle: 'geraet' });
    // Methodenwechsel behält den Schalter
    await page.evaluate(() => BL.sleepUi.config.save({ eeg_kalibrierung: false }));
    await page.evaluate(() => BL.sleepUi.config.save({ tief_methode: 'm2' }));
    expect(await cfgDoc(page)).toEqual({ v: 2, tief_methode: 'm2', eeg_kalibrierung: false, dauer_quelle: 'geraet' });
    // ungültige Werte werden abgelehnt
    expect(await page.evaluate(() => BL.sleepUi.config.save({ eeg_kalibrierung: 'ja' }).then(() => 'ok', () => 'fehler'))).toBe('fehler');
    expect(await page.evaluate(() => BL.sleepUi.config.save({}).then(() => 'ok', () => 'fehler'))).toBe('fehler');
    expect(errors).toEqual([]);
  });

  test('Statuszeilen je Gerät: keine EEG-Nacht, noch 2 von 3, Faktor mit Spanne (n = 5); Untertitel nennt n', async ({ page }) => {
    // 1) keine EEG-Nacht
    let errors = await openEeg(page, { eegTage: [], mit05: false });
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    await expect(eegSt(page).locator('[data-sd-eeg-dev="fitbit"]')).toHaveText('Fitbit: keine EEG-Nacht');
    await expect(eegSt(page).locator('[data-sd-eeg-dev="withings"]')).toHaveText('Withings: keine EEG-Nacht');
    await expect(page.locator('#host-st [data-page="ext-schlaf"] small')).toHaveText('Methode: Anteil am Schlaf %');
    expect(errors).toEqual([]);
    // 2) zwei Paare je Gerät
    errors = await openEeg(page, { eegTage: ['2025-12-28', '2025-12-31'], mit05: false });
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    await expect(eegSt(page).locator('[data-sd-eeg-dev="fitbit"]')).toHaveText('Fitbit: noch 2 von 3 Nächten mit EEG und Gerät');
    await expect(eegSt(page).locator('[data-sd-eeg-dev="withings"]')).toHaveText('Withings: noch 2 von 3 Nächten mit EEG und Gerät');
    await expect(page.locator('#host-st [data-page="ext-schlaf"] small')).toHaveText('Methode: Anteil am Schlaf %');
    expect((await snap(page)).tief_quelle).toBe('geraet');
    expect(errors).toEqual([]);
    // 3) fünf Fitbit-Paare, zwei Withings-Paare
    errors = await openEeg(page);
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    await expect(eegSt(page).locator('[data-sd-eeg-dev="fitbit"]')).toHaveText('Fitbit: Faktor 1,34 (Spanne 1,28–1,42, n = 5 Nächte)');
    await expect(eegSt(page).locator('[data-sd-eeg-dev="withings"]')).toHaveText('Withings: noch 2 von 3 Nächten mit EEG und Gerät');
    await expect(page.locator('#host-st [data-page="ext-schlaf"] small')).toHaveText('Methode: Anteil am Schlaf % · EEG-kalibriert (n = 5)');
    expect(errors).toEqual([]);
  });

  test('„i“-Sheet: Berechnung, Grenzen, Quellen, Paarliste mit Ausschlussgrund; Spanne ausdrücklich kein Konfidenzintervall; M7 ändert sich kaum', async ({ page }) => {
    const errors = await openEeg(page);
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    await st.locator('[data-sd-eeg-i]').click();
    const body = st.locator('[data-sd-eeg-info]');
    await expect(body).toBeVisible();
    const txt = await body.innerText();
    for (const h of ['Berechnung', 'Wirkung auf die Methoden', 'Für wen', 'Gepaarte Nächte', 'Gerätegrenzen', 'Quellen']) expect(txt).toContain(h);
    expect(txt).toContain('kein Konfidenzintervall');
    expect(txt).toContain('kein Goldstandard');
    expect(txt).toContain('Selbst erfasste Daten, keine ärztliche Bewertung');
    expect(txt).toContain('keine Diagnose');
    expect(txt).toContain('Prozentwert von M7 ändert sich dadurch kaum');
    expect(txt).not.toMatch(/\b(du solltest|empfehle|Diagnose lautet)\b/i);
    expect(txt).not.toMatch(/wahrer Tiefschlaf/);
    // Quellen aus sleep-norms mit DOI
    const q = body.locator('[data-sd-eeg-quellen] li');
    expect(await q.count()).toBeGreaterThanOrEqual(5);
    const qt = await q.allInnerTexts();
    expect(qt.join('\n')).toContain('Lanthier 2025');
    expect(qt.join('\n')).toContain('10.1093/sleepadvances/zpaf089');
    expect(qt.join('\n')).toContain('de Zambotti 2018');
    expect(qt.join('\n')).toContain('Stefanos 2026');
    expect(qt.join('\n')).toContain('Searles 2026');
    expect(qt.join('\n')).toContain('Vorzeichen im Abstract widersprüchlich');
    // Paarliste Fitbit: sechs Zeilen, 05.01. ausgeschlossen
    const fit = body.locator('[data-sd-pairs="fitbit"] li');
    await expect(fit).toHaveCount(6);
    const ex = body.locator('[data-sd-pairs="fitbit"] li[data-sd-ex="ausreisser"]');
    await expect(ex).toHaveCount(1);
    await expect(ex).toContainText('05.01.');
    await expect(ex).toContainText('EEG 70 min');
    await expect(ex).toContainText('Fitbit 2 min');
    await expect(ex).toContainText('ausgeschlossen: Ausreißer');
    const reg = body.locator('[data-sd-pair="2026-01-06"]');
    await expect(reg).toContainText('EEG 49 min');
    await expect(reg).toContainText('Fitbit 36 min');
    await expect(reg).toContainText('Faktor 1,28');
    await expect(reg).toContainText('Gewicht 0,94');
    await expect(body.locator('[data-sd-pairs="fitbit"] li[data-sd-pair="2026-01-02"]')).toContainText('EEG 58,5 min');
    await expect(body.locator('[data-sd-eeg-status-i="fitbit"]')).toContainText('Faktor 1,34');
    // Withings: zwei Paare, noch zu wenig
    await expect(body.locator('[data-sd-pairs="withings"] li')).toHaveCount(2);
    await expect(body.locator('[data-sd-eeg-status-i="withings"]')).toContainText('noch 2 von 3');
    await st.locator('.sheet-x').last().click();
    await expect(body).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Ausschlussgründe Überlappung und Lücke werden im Sheet gezählt', async ({ page }) => {
    // 06.01.: Fitbit-Nacht um 4 h verschoben (Überlappung < 80 %); 07.01.: 90 min ohne Phasendaten (Lücke)
    const errors = await openEeg(page);
    await page.evaluate(async () => {
      const c = (await BL.store('')).collection('hc_schlaf');
      const a = (await c.doc('2026-01-06_2300_google').get()).data(); a.start += 240 * 60000; a.ende += 240 * 60000; await c.doc('2026-01-06_2300_google').set(a);
      const b = (await c.doc('2026-01-07_2300_google').get()).data(); b.ohneDaten_min = 90; b.daten_min = b.bett_min - 90; await c.doc('2026-01-07_2300_google').set(b);
    });
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    await st.locator('[data-sd-eeg-i]').click();
    const body = st.locator('[data-sd-eeg-info]');
    await expect(body.locator('[data-sd-ex-count="fitbit"]')).toContainText('Überlappung unter 80 %: 1');
    await expect(body.locator('[data-sd-ex-count="fitbit"]')).toContainText('Lücke ohne Phasendaten über 60 min: 1');
    await expect(body.locator('[data-sd-pairs="fitbit"] li')).toHaveCount(4);   // 28.12., 31.12., 02.01. und der Ausreißer 05.01.
    await expect(body.locator('[data-sd-eeg-status-i="fitbit"]')).toContainText('noch 3 von 3'.replace('noch 3 von 3', 'Faktor'));   // drei gültige Paare genügen (unsicher)
    await expect(body.locator('[data-sd-eeg-status-i="fitbit"]')).toContainText('unsicher');
    expect(errors).toEqual([]);
  });

  test('Textzusatz „· EEG-kal. (n = 5)“: Heute, Snapshot, Schlaf-Panel-Zeile und Tabelle „alle Methoden“', async ({ page }) => {
    const errors = await openEeg(page, { cfg: { v: 2, tief_methode: 'm1', eeg_kalibrierung: true } });
    const s = await snap(page);
    expect(s).toMatchObject({ datum: '2026-01-09', tief_min: 38, tief_eff_min: 54, tief_quelle: 'kal', quelle: 'fitbit' });
    expect(s.tief).toMatchObject({ methode: 'm1', wert: 54, einheit: 'min', unsicher: false, params: { tief_quelle: 'kal', tief_geraet: 38, kal_n: 5, tief_lo: 51, tief_hi: 58 } });
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('Tief 54 min · EEG-kal. (n = 5)');
    await go(page, 'koerper', { sub: 'schlaf' });
    const pz = page.locator('#host-pz');
    const row = pz.locator('#schlafExt [data-ext="tiefschlaf"]');
    await expect(row).toContainText('Tief 54 min · EEG-kal. (n = 5)');
    await row.locator('button').click();
    const sheet = pz.locator('.sheet');
    await expect(sheet.locator('[data-sd-quelle="kal"]')).toContainText('Gerät 38 min → EEG-kal. 54 min (Fitbit, n = 5, Spanne 51–58 min aus den Faktoren)');
    await expect(sheet.locator('[data-sd-row="m1"]')).toContainText('Tief 54 min · EEG-kal. (n = 5)');
    await expect(sheet.locator('[data-sd-row="m2"]')).toContainText('Tief 12,3 % · EEG-kal. (n = 5)');
    await expect(sheet.locator('[data-sd-row="m4"]')).not.toContainText('EEG');
    await expect(sheet.locator('[data-sd-row="m6"]')).not.toContainText('EEG');
    // „i“ zu M1 nennt die Herkunft der Nacht
    await sheet.locator('[data-sd-i="m1"]').click();
    await expect(pz.locator('[data-sd-info-body="m1"]')).toContainText('aus deinen EEG-Nächten kalibriert auf 54 min');
    await expect(pz.locator('[data-sd-info-body="m1"]')).toContainText('kein Konfidenzintervall');
    await page.evaluate(() => BL.ui.closeAll());
    // Schalter aus: Zusatz weg, Gerätewert, Tabelle sagt es
    await page.evaluate(() => BL.sleepUi.config.save({ eeg_kalibrierung: false }));
    await expect(row).toContainText('Tief 38 min');
    await expect(row).not.toContainText('EEG');
    await row.locator('button').click();
    await expect(pz.locator('.sheet [data-sd-quelle="geraet"]')).toContainText('EEG-Kalibrierung ausgeschaltet');
    expect(errors).toEqual([]);
  });

  test('Nacht mit Muse-Nacht: „· EEG“, Gerätewert bleibt tief_min, tief_eff_min ist der EEG-Wert', async ({ page }) => {
    const errors = await openEeg(page, { eegTage: EEG_MIT_GERAET.concat(['2026-01-10']), fit: Object.assign({}, FIT, { '2026-01-10': 44 }), cfg: { v: 2, tief_methode: 'm1', eeg_kalibrierung: true } });
    const s = await snap(page);
    expect(s).toMatchObject({ datum: '2026-01-10', tief_min: 44, tief_eff_min: 57, tief_quelle: 'eeg' });
    expect(s.tief).toMatchObject({ methode: 'm1', wert: 57, params: { tief_quelle: 'eeg', tief_geraet: 44 } });
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('Tief 57 min · EEG');
    await expect(schlafScore(page)).not.toContainText('EEG-kal.');
    await go(page, 'koerper', { sub: 'schlaf' });
    const pz = page.locator('#host-pz');
    const row = pz.locator('#schlafExt [data-ext="tiefschlaf"]');
    await expect(row).toContainText('Tief 57 min · EEG');
    await row.locator('button').click();
    await expect(pz.locator('.sheet [data-sd-quelle="eeg"]')).toContainText('Muse-EEG 57 min (Fitbit 44 min)');
    expect(errors).toEqual([]);
  });

  test('reine Muse-Nacht ohne Gerätenacht: tief_min null, tief_eff_min EEG, Quelle eeg', async ({ page }) => {
    const errors = await openEeg(page, { fit: {}, wit: {}, eegTage: ['2026-01-10'], mit05: false, cfg: { v: 2, tief_methode: 'm1', eeg_kalibrierung: true } });
    const s = await snap(page);
    expect(s).toMatchObject({ datum: '2026-01-10', quelle: 'eeg', grund: 'nur_eeg', tief_min: null, tief_eff_min: 57, tief_quelle: 'eeg', dauer_min: 432 });
    expect(s.tief).toMatchObject({ methode: 'm1', wert: 57 });
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('Tief 57 min · EEG');
    await go(page, 'koerper', { sub: 'schlaf' });
    const pz = page.locator('#host-pz');
    await pz.locator('#schlafExt [data-ext="tiefschlaf"] button').click();
    await expect(pz.locator('.sheet [data-sd-quelle="eeg_nur"]')).toContainText('Muse-EEG 57 min (keine Gerätenacht)');
    await expect(pz.locator('.sheet')).toContainText('Muse (EEG)');
    expect(errors).toEqual([]);
  });

  test('Snapshot und Zeile bauen nach dem Ereignis „eeg“ neu; gelöschte Muse-Nächte fallen heraus', async ({ page }) => {
    const errors = await openEeg(page, { eegTage: ['2025-12-28', '2025-12-31'], mit05: false, cfg: { v: 2, tief_methode: 'm1', eeg_kalibrierung: true } });
    expect((await snap(page)).tief_quelle).toBe('geraet');
    await go(page, 'koerper', { sub: 'schlaf' });
    const row = page.locator('#host-pz #schlafExt [data-ext="tiefschlaf"]');
    await expect(row).toContainText('Tief 38 min');
    await expect(row).not.toContainText('EEG');
    // dritte und vierte Nacht kommen dazu (wie das Formular des EEG-Moduls: Dokument schreiben, dann Ereignis)
    await page.evaluate(async (docs) => {
      const c = (await BL.store('')).collection('eeg_sitzungen');
      for (const d of docs) await c.doc(d.id).set(d);
      BL.emit('eeg', {});
    }, eegAusFixture(['2026-01-02', '2026-01-06']));
    await expect.poll(async () => page.evaluate(async () => { const d = await BL.snapshot.get(); return d && d.heute.schlaf.tief_quelle; }), { timeout: 15000 }).toBe('kal');
    expect(await page.evaluate(async () => (await BL.snapshot.get()).heute.schlaf.tief.params.kal_n)).toBe(4);
    await expect(row).toContainText('· EEG-kal. (n = 4)');
    // löschen: Faktor entfällt wieder
    await page.evaluate(async () => {
      const c = (await BL.store('')).collection('eeg_sitzungen');
      await c.doc('2026-01-01T2245').delete(); await c.doc('2026-01-05T2258').delete();
      BL.emit('eeg', {});
    });
    await expect.poll(async () => page.evaluate(async () => { const d = await BL.snapshot.get(); return d && d.heute.schlaf.tief_quelle; }), { timeout: 15000 }).toBe('geraet');
    await expect(row).not.toContainText('EEG');
    expect(errors).toEqual([]);
  });

  test('Englisch und 320 px: Texte übersetzt, kein Querscroll, Tippziele mindestens 44 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const errors = await openEeg(page, { lang: 'en', cfg: { v: 2, tief_methode: 'm2', eeg_kalibrierung: true } });
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('Deep 12.3 % · EEG-cal. (n = 5)');
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    await expect(st.locator('[data-sd-eeg] h3')).toHaveText('EEG calibration (Muse)');
    await expect(st.locator('[data-sd-eeg]')).toContainText('Calibrate deep sleep with EEG nights');
    await expect(eegSt(page).locator('[data-sd-eeg-dev="fitbit"]')).toHaveText('Fitbit: factor 1.34 (range 1.28–1.42, n = 5 nights)');
    await expect(eegSt(page).locator('[data-sd-eeg-dev="withings"]')).toHaveText('Withings: 2 of 3 nights with EEG and device so far');
    await expect(st.locator('.sd')).not.toContainText(/\bsd\.[a-z]/);
    expect(await keineQuerscroll(page)).toBe(true);
    for (const sel of ['[data-sd-eeg-i]', '.sd-eeg-sw']) {   // Layoutmaß (offsetHeight): unabhängig von laufenden Übergangs-Skalierungen
      const d = await st.locator(sel).first().evaluate((e) => ({ h: e.offsetHeight, w: e.offsetWidth }));
      expect(d.h, sel).toBeGreaterThanOrEqual(44);
      expect(d.w, sel).toBeGreaterThanOrEqual(44);
    }
    await st.locator('[data-sd-eeg-i]').click();
    const body = st.locator('[data-sd-eeg-info]');
    await expect(body).toBeVisible();
    await expect(body).toContainText('not a confidence interval');
    await expect(body).toContainText('Self-recorded data, not a medical assessment');
    await expect(body).not.toContainText(/\bsd\.[a-z]/);
    // kein Element im Sheet ragt über die Breite
    const breit = await body.evaluate((sh) => Array.from(sh.querySelectorAll('*')).filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length);
    expect(breit).toBe(0);
    expect(await keineQuerscroll(page)).toBe(true);
    expect(errors).toEqual([]);
  });
});

/* Schlafdauer auf Heute: Gerät oder Puls (Plan 1.6, Paket P3). 09.01.: Gerät (Withings) 596 min = 9:56, Puls-Auswertung 359 min = 5:59. */
test.describe('Schlafdauer auf Heute: Gerät oder Puls (P3)', () => {
  const chip = (page) => schlafScore(page).locator('[data-sleep-src]');
  const ring = (page) => schlafScore(page).locator('.bl2-cmp');

  test('D1 Start: Gerätewert, Chip „Gerät“, Snapshot Version 4 mit dauer_puls_min', async ({ page }) => {
    const errors = await open(page);
    const s = await snap(page);
    expect(s).toMatchObject({ dauer_min: 596, dauer_puls_min: 359, puls_eingeschraenkt: false, puls_datum: '2026-01-09' });
    expect((await page.evaluate(() => BL.snapshot.get())).version).toBe(4);
    expect(await page.evaluate(() => BL.sleepUi.dauerQuelle())).toBe('geraet');
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('9:56');
    await expect(chip(page)).toHaveText('Gerät');
    await expect(chip(page)).not.toHaveClass(/fallback/);
    // Tippfläche mindestens 44 x 44 px (Layoutmaß, unabhängig von Übergangs-Skalierungen)
    const m = await chip(page).evaluate((e) => ({ h: e.offsetHeight, w: e.offsetWidth }));
    expect(m.h).toBeGreaterThanOrEqual(44);
    expect(m.w).toBeGreaterThanOrEqual(44);
    expect(errors).toEqual([]);
  });

  test('D2/D3 Chip tippen: Puls, bleibt auf Heute, Tiefschlaf-Untertitel unverändert, nach Neuladen weiter Puls', async ({ page }) => {
    const errors = await open(page);
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('Tief 7,9 %');
    await chip(page).click();
    await expect.poll(() => cfgDoc(page).then((d) => d && d.dauer_quelle)).toBe('puls');
    await expect(schlafScore(page)).toContainText('5:59');
    await expect(chip(page)).toHaveText('Puls');
    await expect(schlafScore(page)).toContainText('Tief 7,9 %');
    await expect(ring(page)).toHaveAttribute('aria-label', /5:59/);   /* D2: die Quelle „Puls“ steht im Chip der Zeile */
    await expect(chip(page)).toContainText('Puls');
    expect(await page.evaluate(() => BL.nav.current())).toBe('uebersicht');
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.sleepUi && BL.snapshot);
    await go(page, 'uebersicht');
    await expect(chip(page)).toHaveText('Puls');
    await expect(schlafScore(page)).toContainText('5:59');
    expect(errors).toEqual([]);
  });

  test('D4 Tipp auf die Zahl der Kachel öffnet weiter das Schlaf-Panel', async ({ page }) => {
    const errors = await open(page);
    await go(page, 'uebersicht');
    await schlafScore(page).locator('.bl2-cmp').click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toMatch(/koerper/);
    expect(errors).toEqual([]);
  });

  test('D5 Einstellungen und Chip zeigen denselben Stand', async ({ page }) => {
    const errors = await open(page);
    await go(page, 'uebersicht');
    await chip(page).click();
    await expect(chip(page)).toHaveText('Puls');
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    await expect(st.locator('input[name="sd-dauer"]')).toHaveCount(2);
    await expect(st.locator('input[name="sd-dauer"][value="puls"]')).toBeChecked();
    await st.locator('[data-sd-dauer-opt="geraet"] label').click();
    await expect.poll(() => cfgDoc(page).then((d) => d && d.dauer_quelle)).toBe('geraet');
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('9:56');
    await expect(chip(page)).toHaveText('Gerät');
    expect((await cfgDoc(page)).tief_methode).toBe('m2');
    expect(errors).toEqual([]);
  });

  test('D6 Quelle Puls ohne Puls-Nacht: Gerätewert mit Hinweis, Chip gestrichelt', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(async () => { await BL.sleepUi.config.save({ dauer_quelle: 'puls' }); await (await BL.store('')).doc('pz_naechte/2026-01-09').delete(); });
    const s = await snap(page);
    expect(s.dauer_puls_min).toBeNull();
    await go(page, 'uebersicht');
    await expect(schlafScore(page)).toContainText('9:56');
    await expect(schlafScore(page)).toContainText('Kein Puls-Wert für diese Nacht, Gerät gezeigt');
    await expect(chip(page)).toHaveText('Puls');
    await expect(chip(page)).toHaveClass(/fallback/);
    expect(errors).toEqual([]);
  });

  test('D7 Englisch: Chip „Device“/„Pulse“, Einstellungen englisch', async ({ page }) => {
    const errors = await open(page, { lang: 'en' });
    await go(page, 'uebersicht');
    await expect(chip(page)).toHaveText('Device');
    await chip(page).click();
    await expect(chip(page)).toHaveText('Pulse');
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    await expect(st.locator('[data-sd-dauer] h3')).toHaveText('Sleep duration on “Today”');
    await expect(st.locator('[data-sd-dauer]')).toContainText('Own pulse analysis');
    await expect(st.locator('.sd')).not.toContainText(/\bsd\.[a-z]/);
    expect(errors).toEqual([]);
  });
});
