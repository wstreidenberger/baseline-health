/* W-EEG: EEG (Muse) – Import von Mind-Monitor-CSV (synthetische Datei test/fixtures/mindmonitor-sample.csv), manuelle Sitzung, Liste, Verlauf, Detail, Löschen,
   Sprache en, Tippziele und Querscroll bei 320 px, Einträge in Profil & Mehr und im „+“ von Körper. Erwartungswerte werden im Test unabhängig aus der CSV nachgerechnet.
   Paket E2: Schlafnacht (Muse) – Formular, Prüfungen, Liste, Vergleich mit Fitbit/Withings derselben Nacht (alle Zahlen erfunden), Verlauf, Zeile im Schlaf-Panel, Körper-„+“, en, 320 px. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const CSV = fs.readFileSync(new URL('../fixtures/mindmonitor-sample.csv', import.meta.url), 'utf8');
const DE = JSON.parse(fs.readFileSync(new URL('../../src/i18n/parts/eeg.de.json', import.meta.url), 'utf8'));
const EN = JSON.parse(fs.readFileSync(new URL('../../src/i18n/parts/eeg.en.json', import.meta.url), 'utf8'));
const eg = (page) => page.locator('#host-eg');
const sheet = (page) => eg(page).locator('.sheet');
const BANDS = ['delta', 'theta', 'alpha', 'beta', 'gamma'], SENS = ['TP9', 'AF7', 'AF8', 'TP10'];

/** Unabhängige Nachrechnung: Sitzungen nach Lücke > 10 min, nur HeadBandOn=1 und HSI <= 2, Mittel über Sensoren und Zeit */
function expected(csv) {
  const lines = csv.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const head = lines[0].split(',');
  const ix = (n) => head.indexOf(n);
  const sessions = [];
  let cur = null;
  for (const l of lines.slice(1)) {
    const f = l.split(',');
    const m = f[0].match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
    const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    if (!cur || t - cur.last > 600000) { cur = { first: t, last: t, band: 0, good: 0, sum: Object.fromEntries(BANDS.map((b) => [b, 0])) }; sessions.push(cur); }
    cur.last = Math.max(cur.last, t);
    const vals = Object.fromEntries(BANDS.map((b) => [b, SENS.map((s) => f[ix(b[0].toUpperCase() + b.slice(1) + '_' + s)]).filter((v) => v !== '').map(Number)]));
    if (!vals.delta.length) continue;
    cur.band++;
    const hsiOk = SENS.every((s) => Number(f[ix('HSI_' + s)]) <= 2);
    if (f[ix('HeadBandOn')] !== '1' || !hsiOk) continue;
    cur.good++;
    for (const b of BANDS) cur.sum[b] += vals[b].reduce((a, c) => a + c, 0) / vals[b].length;
  }
  return sessions.map((s) => {
    const d = new Date(s.first), p = (n) => String(n).padStart(2, '0');
    return {
      id: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}`, dauer: Math.max(1, Math.round((s.last - s.first) / 60000)),
      kontakt: Math.round((s.good / s.band) * 100), good: s.good, band: s.band, baender: Object.fromEntries(BANDS.map((b) => [b, s.sum[b] / s.good]))
    };
  });
}
const EXP = expected(CSV);

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  await page.evaluate(async (lang) => { await BL.storeAdmin.clearAll(); await BL.backup.markStarted(); try { localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); } catch (e) { /* egal */ } }, o.lang || null);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
const goEeg = async (page, o) => { await page.evaluate((x) => BL.nav.go('eeg', x || undefined), o || null); await expect(eg(page)).toBeVisible(); await page.waitForFunction(() => BL.nav.root('eg') && BL.nav.root('eg').getElementById('eeList')); };
const docs = (page) => page.evaluate(async () => { const d = await BL.store(''); const r = {}; (await d.collection('eeg_sitzungen').get()).docs.forEach((x) => { r[x.id] = x.data(); }); return r; });
const seed = (page, list) => page.evaluate(async (l) => { const d = await BL.store(''); for (const [id, doc] of l) await d.collection('eeg_sitzungen').doc(id).set(doc); }, list);
const doc = (id, o = {}) => [id, { datum: id.slice(0, 10), zeit: id.slice(11, 13) + ':' + id.slice(13, 15), t: Date.parse(id.slice(0, 10) + 'T12:00:00'), dauer_min: 10, art: 'meditation', quelle: 'manuell', geraet: 'muse_s', ...o }];

/** Import-Weg: „+“ -> CSV importieren, Datei über den echten Dateidialog */
async function pickCsv(page, name, body, L = DE) {
  await goEeg(page, { add: true });
  const chooser = page.waitForEvent('filechooser');
  await sheet(page).getByRole('button', { name: L['eeg.menu.csv'] }).click();
  await (await chooser).setFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(body) });
}

test.describe('EEG (Muse)', () => {
  test('Kontrolle der Fixture: zwei Sitzungen, schlechter Kontakt und abgesetztes Band kommen vor', async () => {
    expect(EXP.length).toBe(2);
    expect(EXP[0].good).toBeLessThan(EXP[0].band); expect(EXP[1].good).toBeLessThan(EXP[1].band);
    expect(CSV.split('\n').length).toBeGreaterThanOrEqual(60); expect(CSV.split('\n').length).toBeLessThanOrEqual(200);
    expect(CSV).toMatch(/,0,4,4,4,4,/); expect(CSV).toMatch(/,1,[1-2],[1-2],[1-2],[3-4],/);
  });

  test('Import: Vorschau mit zwei Sitzungen, Mittel stimmen mit der Nachrechnung, schlechte Kontakte fallen heraus, Sitzungstrennung nach Lücke', async ({ page }) => {
    const errors = await start(page);
    await pickCsv(page, 'mindmonitor_2026-10-20.csv', CSV);
    const sh = sheet(page);
    await expect(sh.locator('[data-ee=vorschau]')).toBeVisible();
    await expect(sh.locator('.ee-pick')).toHaveCount(2);
    await expect(sh.locator('.ee-pick input:checked')).toHaveCount(2);
    await expect(sh.locator('.ee-pick').first()).toContainText('07:30');
    await expect(sh.locator('.ee-pick').nth(1)).toContainText('21:10');
    await expect(sh.getByText(DE['eeg.hinweis'])).toBeVisible();
    await sh.locator('#eeCArt').selectOption('neurofeedback');
    await sh.locator('#eeCGer').selectOption('muse2');
    await expect(sh.locator('#eeCGo')).toHaveText('Übernehmen (2)');
    expect(Object.keys(await docs(page))).toEqual([]);   /* vor dem Übernehmen nichts gespeichert */
    await sh.locator('#eeCGo').click();
    await expect(sheet(page)).toHaveCount(0);
    const d = await docs(page);
    expect(Object.keys(d).sort()).toEqual(EXP.map((e) => e.id).sort());
    EXP.forEach((e) => {
      const x = d[e.id];
      expect(x.quelle).toBe('mindmonitor'); expect(x.art).toBe('neurofeedback'); expect(x.geraet).toBe('muse2');
      expect(x.dauer_min).toBe(e.dauer); expect(x.kontakt_pct).toBe(e.kontakt);
      BANDS.forEach((b) => expect(Math.abs(x.baender[b] - e.baender[b])).toBeLessThan(0.0006));
      expect(Math.abs(x.kennzahlen.alpha_theta - (e.baender.alpha - e.baender.theta))).toBeLessThan(0.0015);
      expect(Math.abs(x.kennzahlen.beta_alpha - (e.baender.beta - e.baender.alpha))).toBeLessThan(0.0015);
      expect(Math.abs(x.baender.delta - 0.85)).toBeLessThan(0.2);          /* Ausreißer 9,9 bzw. +2,5 sind nicht eingeflossen */
      expect(JSON.stringify(x)).not.toMatch(/RAW|Accelerometer/i);          /* keine Rohdaten */
      expect(Object.keys(x).sort()).toEqual(['art', 'baender', 'datum', 'dauer_min', 'geraet', 'kennzahlen', 'kontakt_pct', 'quelle', 't', 'zeit']);
    });
    expect(d[EXP[0].id].zeit).toBe('07:30'); expect(d[EXP[1].id].datum).toBe('2026-10-20');
    /* Liste */
    await expect(eg(page).locator('#eeList .row')).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test('Import: Semikolon, Dezimalkomma, CRLF, BOM, Leerzeilen und gleiche Datei erneut (wird ersetzt)', async ({ page }) => {
    const errors = await start(page);
    const alt = '﻿' + CSV.split('\n').map((l) => (l.startsWith('TimeStamp') ? l.split(',').join(';') : l.split(',').map((v, i) => (i === 0 ? v.replace('.000', ',000') : v.replace('.', ','))).join(';'))).join('\r\n\r\n');
    await pickCsv(page, 'komma.csv', alt);
    const sh = sheet(page);
    await expect(sh.locator('.ee-pick')).toHaveCount(2);
    await sh.locator('#eeCGo').click();
    await expect(sheet(page)).toHaveCount(0);
    let d = await docs(page);
    EXP.forEach((e) => { BANDS.forEach((b) => expect(Math.abs(d[e.id].baender[b] - e.baender[b])).toBeLessThan(0.0006)); expect(d[e.id].dauer_min).toBe(e.dauer); });
    /* erneut: Vorschau meldet „wird ersetzt“, ein Dokument je Sitzung bleibt */
    await pickCsv(page, 'komma.csv', alt);
    await expect(sheet(page).locator('.ee-pick').first()).toContainText(DE['eeg.csv.ersetzt']);
    await sheet(page).locator('#eeCGo').click();
    await expect(sheet(page)).toHaveCount(0);
    d = await docs(page);
    expect(Object.keys(d).length).toBe(2);
    expect(errors).toEqual([]);
  });

  test('Import: fehlende Spalten, belegter Zeitpunkt, Sitzung ohne guten Kontakt, unlesbare Datei', async ({ page }) => {
    const errors = await start(page);
    /* nur Alpha und Theta eines Sensors, keine HSI- und HeadBandOn-Spalten: alle Zeilen zählen */
    const mini = 'TimeStamp,Alpha_TP9,Theta_TP9\n2026-10-21 08:00:00.000,0.5,0.3\n2026-10-21 08:01:00.000,0.7,0.1\n\n2026-10-21 08:02:00.000,0.6,0.2\n';
    await pickCsv(page, 'mini.csv', mini);
    await sheet(page).locator('#eeCGo').click();
    await expect(sheet(page)).toHaveCount(0);
    let d = await docs(page);
    const x = d['2026-10-21T0800'];
    expect(x.baender).toEqual({ theta: 0.2, alpha: 0.6 });
    expect(x.kennzahlen).toEqual({ alpha_theta: 0.4 }); expect(x.dauer_min).toBe(2); expect(x.kontakt_pct).toBe(100);
    /* Sitzung nur mit schlechtem Kontakt: nicht importierbar */
    const schlecht = 'TimeStamp,Alpha_TP9,Theta_TP9,HeadBandOn,HSI_TP9\n2026-10-22 08:00:00.000,0.5,0.3,1,4\n2026-10-22 08:00:10.000,0.5,0.3,1,3\n';
    await pickCsv(page, 'schlecht.csv', schlecht);
    await expect(sheet(page).locator('.ee-pick input')).toBeDisabled();
    await expect(sheet(page).locator('.ee-pick')).toContainText(DE['eeg.csv.kein']);
    await sheet(page).locator('#eeCGo').click();
    await expect(sheet(page).locator('#eeCMsg')).toHaveText(DE['eeg.csv.nichts']);
    await page.keyboard.press('Escape');
    /* manuelle Sitzung am selben Zeitpunkt wird nicht überschrieben */
    await seed(page, [doc('2026-10-23T0900')]);
    await pickCsv(page, 'belegt.csv', 'TimeStamp,Alpha_TP9,Theta_TP9\n2026-10-23 09:00:00.000,0.5,0.3\n2026-10-23 09:01:00.000,0.5,0.3\n');
    await expect(sheet(page).locator('.ee-pick')).toContainText(DE['eeg.csv.belegt']);
    await expect(sheet(page).locator('.ee-pick input')).toBeDisabled();
    await page.keyboard.press('Escape');
    expect((await docs(page))['2026-10-23T0900'].quelle).toBe('manuell');
    /* keine Mind-Monitor-Spalten */
    await pickCsv(page, 'x.csv', 'a,b\n1,2\n');
    await expect(eg(page).locator('#eeStatus')).toContainText(DE['eeg.err.format']);
    expect(Object.keys(await docs(page)).sort()).toEqual(['2026-10-21T0800', '2026-10-23T0900']);
    expect(errors).toEqual([]);
  });

  test('Manuelle Sitzung: Pflichtfelder und Grenzen, Speichern mit Muse-Werten und Bandmitteln, doppelter Zeitpunkt', async ({ page }) => {
    const errors = await start(page);
    await goEeg(page, { add: true });
    await sheet(page).getByRole('button', { name: DE['eeg.menu.manuell'] }).click();
    const sh = sheet(page);
    await expect(sh.locator('[data-ee=manuell]')).toBeVisible();
    await sh.locator('#eeD').fill('2026-10-24'); await sh.locator('#eeZ').fill('06:45');
    await sh.locator('#eeSave').click();
    await expect(sh.locator('#eeMsg')).toHaveText(DE['eeg.err.dauer']);
    await sh.locator('#eeDur').fill('15');
    await sh.locator('#eeRuhe').fill('140'); await sh.locator('#eeSave').click();
    await expect(sh.locator('#eeMsg')).toHaveText(DE['eeg.err.pct'].replace('{f}', DE['eeg.f.ruhe']));
    await sh.locator('#eeRuhe').fill('62');
    await sh.locator('#eeD').fill('2999-01-01'); await sh.locator('#eeSave').click();
    await expect(sh.locator('#eeMsg')).toHaveText(DE['eeg.err.zukunft']);
    await sh.locator('#eeD').fill('2026-10-24');
    await sh.locator('#eeNeu').fill('30'); await sh.locator('#eeAkt').fill('8'); await sh.locator('#eeErh').fill('4'); await sh.locator('#eeVoe').fill('11');
    await sh.locator('summary').click();
    await sh.locator('#eeB_theta').fill('0.40'); await sh.locator('#eeB_alpha').fill('0.55'); await sh.locator('#eeB_beta').fill('-0.1');
    await sh.locator('#eeArt').selectOption('schlaf'); await sh.locator('#eeGer').selectOption('muse_s'); await sh.locator('#eeNote').fill('Testnotiz');
    await sh.locator('#eeSave').click();
    await expect(sheet(page)).toHaveCount(0);
    const d = await docs(page);
    expect(d['2026-10-24T0645']).toEqual({
      datum: '2026-10-24', zeit: '06:45', t: new Date(2026, 9, 24, 6, 45).getTime(), dauer_min: 15, art: 'schlaf', quelle: 'manuell', geraet: 'muse_s',
      muse: { ruhe_pct: 62, neutral_pct: 30, aktiv_pct: 8, erholungen: 4, voegel: 11 }, baender: { theta: 0.4, alpha: 0.55, beta: -0.1 },
      kennzahlen: { alpha_theta: 0.15, beta_alpha: -0.65 }, notiz: 'Testnotiz'
    });
    await expect(eg(page).locator('#eeList .row')).toHaveCount(1);
    await expect(eg(page).locator('#eeList .row').first()).toContainText('Ruhe 62 %');
    /* gleicher Zeitpunkt noch einmal */
    await goEeg(page, { add: true });
    await sheet(page).getByRole('button', { name: DE['eeg.menu.manuell'] }).click();
    await sheet(page).locator('#eeD').fill('2026-10-24'); await sheet(page).locator('#eeZ').fill('06:45'); await sheet(page).locator('#eeDur').fill('5');
    await sheet(page).locator('#eeSave').click();
    await expect(sheet(page).locator('#eeMsg')).toHaveText(DE['eeg.err.belegt']);
    expect(Object.keys(await docs(page)).length).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Liste, Verlaufslinie (letzte 30), Detail-Sheet und Löschen mit Nachfrage', async ({ page }) => {
    const errors = await start(page);
    const l = [];
    for (let i = 0; i < 35; i++) { const dd = String(1 + (i % 28)).padStart(2, '0'), mo = i < 28 ? '09' : '10'; l.push(doc(`2026-${mo}-${dd}T0700`, { muse: { ruhe_pct: 40 + i }, dauer_min: 10 + i })); }
    await seed(page, l);
    await goEeg(page);
    const rows = eg(page).locator('#eeList .row');
    await expect(rows).toHaveCount(35);
    await expect(rows.first()).toContainText('Ruhe 74 %');           /* neueste zuerst: 2026-10-07 */
    await expect(eg(page).locator('.ee-ch polyline')).toHaveCount(1);
    expect(await eg(page).locator('.ee-ch circle').count()).toBe(30);
    expect(await eg(page).locator('.ee-ch polyline').getAttribute('points').then((p) => p.trim().split(' ').length)).toBe(30);
    await expect(eg(page).locator('#eeHint')).toHaveText(DE['eeg.hinweis']);
    /* Detail */
    await rows.first().click();
    const sh = sheet(page);
    await expect(sh.locator('[data-ee=detail]')).toBeVisible();
    await expect(sh).toContainText('44 min');
    await expect(sh).toContainText(DE['eeg.hinweis']);
    await sh.locator('#eeDel').click();
    await expect(sh).toContainText(DE['eeg.del.frage']);
    await sh.locator('#eeDelNo').click();
    expect(Object.keys(await docs(page)).length).toBe(35);
    await sh.locator('#eeDel').click(); await sh.locator('#eeDelYes').click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(rows).toHaveCount(34);
    expect(Object.keys(await docs(page)).length).toBe(34);
    /* nur Alpha/Theta: Verlauf aus den Kennzahlen */
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
    await seed(page, [doc('2026-10-01T0700', { kennzahlen: { alpha_theta: 0.1 }, baender: { alpha: 0.4, theta: 0.3 } }), doc('2026-10-02T0700', { kennzahlen: { alpha_theta: 0.3 }, baender: { alpha: 0.5, theta: 0.2 } })]);
    await page.evaluate(() => { BL.nav.go('uebersicht'); BL.nav.go('eeg'); });
    await expect(eg(page).locator('#eeList .row')).toHaveCount(2);
    await expect(eg(page).locator('#eeList .row').first()).toContainText('Alpha/Theta 0,30');
    await expect(eg(page).locator('#eeChartCard')).toContainText('Alpha/Theta');
    /* leer */
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); BL.nav.go('uebersicht'); BL.nav.go('eeg'); });
    await expect(eg(page).locator('#eeEmpty')).toBeVisible();
    await eg(page).locator('#eeEmptyBtn').click();
    await expect(sheet(page).getByRole('button', { name: DE['eeg.menu.csv'] })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Einträge: Profil & Mehr („letzte Sitzung“) und „+“ von Körper', async ({ page }) => {
    const errors = await start(page);
    await seed(page, [doc('2026-10-05T0700'), doc('2026-10-19T0700')]);
    await page.evaluate(() => { BL.nav.go('uebersicht'); BL.nav.go('profil'); });
    /* 1.9: Die Zeile steht nicht mehr in „Mehr“ (hub koerper), der Bereich bleibt über das Token erreichbar; die Zeile liegt im Schlaf-Reiter */
    await expect(page.locator('#host-pr').getByRole('button', { name: /EEG \(Muse\)/ })).toHaveCount(0);
    expect(await page.evaluate(() => BL.nav.meta('eeg').hub)).toBe('koerper');
    const plus = await page.evaluate(() => BL.ui.ext.list('koerper:plus').map((e) => e.id));
    expect(plus).not.toContain('eeg');
    expect(plus).toContain('eeg-schlaf');
    await page.evaluate(() => BL.nav.go('eeg'));
    await expect(eg(page)).toBeVisible();
    expect(await page.evaluate(() => BL.nav.current())).toBe('eeg');
    await page.evaluate(() => BL.nav.go('eeg', { add: true }));
    await expect(sheet(page).getByRole('button', { name: DE['eeg.menu.manuell'] })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Sprache en: Oberfläche, Sheets und Hinweis englisch, keine deutschen Texte', async ({ page }) => {
    const errors = await start(page, { lang: 'en' });
    expect(await page.evaluate(() => BL.i18n.lang())).toBe('en');
    await seed(page, [doc('2026-10-05T0700', { muse: { ruhe_pct: 55 } }), doc('2026-10-06T0700', { muse: { ruhe_pct: 60 } })]);
    await goEeg(page);
    const texts = () => page.evaluate(() => {
      const root = document.getElementById('host-eg').shadowRoot, out = new Set(); const w = document.createTreeWalker(root, 4); let n;
      while ((n = w.nextNode())) { const p = n.parentElement; if (p && !p.closest('script,style,svg,textarea')) { const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t) out.add(t); } }
      root.querySelectorAll('[aria-label],[placeholder],option').forEach((e) => { const v = e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.textContent; if (v) out.add(v.trim()); });
      return [...out];
    });
    const check = async (label) => {
      const all = await texts();
      const deutsch = all.filter((t) => Object.keys(DE).some((k) => DE[k] === t && EN[k] !== t));
      expect(deutsch, label + ': deutsche Texte').toEqual([]);
      return all.join(' | ');
    };
    let all = await check('Liste');
    expect(all).toContain(EN['eeg.hinweis']); expect(all).toContain('Sessions'); expect(all).toContain('Calm 60 %');
    await page.evaluate(() => BL.nav.go('eeg', { add: true }));
    all = await check('Plus'); expect(all).toContain(EN['eeg.menu.csv']);
    await sheet(page).getByRole('button', { name: EN['eeg.menu.manuell'] }).click();
    all = await check('Formular'); expect(all).toContain(EN['eeg.f.muse']); expect(all).toContain('Meditation'); expect(all).toContain(EN['eeg.f.baender']);
    await sheet(page).locator('#eeSave').click();
    await expect(sheet(page).locator('#eeMsg')).toHaveText(EN['eeg.err.dauer']);
    await page.keyboard.press('Escape');
    await pickCsv(page, 'm.csv', CSV, EN);
    await expect(sheet(page).locator('.ee-pick')).toHaveCount(2);
    all = await check('Vorschau'); expect(all).toContain('Import (2)'); expect(all).toContain(EN['eeg.csv.info']);
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });

  test('320 px: kein Querscroll, Tippziele >= 44 px in Liste, Menü, Formular, Vorschau und Detail', async ({ page }) => {
    const errors = await start(page, { size: [320, 640] });
    await seed(page, [doc('2026-10-05T0700', { muse: { ruhe_pct: 55 }, dauer_min: 125 }), doc('2026-10-06T0700', { kennzahlen: { alpha_theta: -0.12 }, baender: { alpha: 0.3, theta: 0.42 }, kontakt_pct: 80, quelle: 'mindmonitor' })]);
    await goEeg(page);
    const scan = async (label) => {
      const r = await page.evaluate(() => {
        const host = document.getElementById('host-eg'), root = host.shadowRoot, small = [];
        const vis = (e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden'; };
        root.querySelectorAll('button, a, select, textarea, input:not([type=checkbox]), summary, label.ee-pick').forEach((e) => {
          if (!vis(e) || e.closest('[hidden]')) return;
          const b = e.getBoundingClientRect(); if (b.height < 43.5 || b.width < 43.5) small.push((e.id || e.className || e.tagName) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
        });
        const over = [];
        root.querySelectorAll('.sheet, .wrap, .row, .ee-form, .ee-2, .ee-kv').forEach((e) => { if (vis(e) && e.scrollWidth > e.clientWidth + 1) over.push(e.className + ' ' + e.scrollWidth + '>' + e.clientWidth); });
        return { small, over, doc: document.documentElement.scrollWidth <= document.documentElement.clientWidth };
      });
      expect(r.small, label + ' Tippziele').toEqual([]); expect(r.over, label + ' Überlauf').toEqual([]); expect(r.doc, label + ' Querscroll').toBe(true);
    };
    await scan('Liste');
    await page.evaluate(() => BL.nav.go('eeg', { add: true }));
    await scan('Menü');
    await sheet(page).getByRole('button', { name: DE['eeg.menu.manuell'] }).click();
    await sheet(page).locator('summary').click();
    await scan('Formular');
    await page.keyboard.press('Escape');
    await pickCsv(page, 'm.csv', CSV);
    await expect(sheet(page).locator('.ee-pick')).toHaveCount(2);
    await scan('Vorschau');
    await page.keyboard.press('Escape');
    await eg(page).locator('#eeList .row').first().click();
    await scan('Detail');
    await sheet(page).locator('#eeDel').click();
    await scan('Löschen-Nachfrage');
    expect(errors).toEqual([]);
  });

  /* ===================================================================
     Schlafnacht (Muse) – Paket E2 (alle Werte erfunden)
     =================================================================== */
  const rel = (page, n) => page.evaluate((k) => { const d = new Date(); d.setDate(d.getDate() - k); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }, n);
  /** Muse-Nacht als Dokument (Start-Tag = Aufwachtag - 1 bei Startstunde >= 12), Zeiten in Ortszeit des Browsers */
  const night = (page, tag, start, ende, ph, extra = {}) => page.evaluate(([t, s, e, p, x]) => {
    const pd = (n) => String(n).padStart(2, '0'), ymd = (d) => d.getFullYear() + '-' + pd(d.getMonth() + 1) + '-' + pd(d.getDate());
    const [y, m, d] = t.split('-').map(Number), sh = +s.slice(0, 2), sd = new Date(y, m - 1, d - (sh >= 12 ? 1 : 0));
    const st = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate(), sh, +s.slice(3), 0).getTime(), en = new Date(y, m - 1, d, +e.slice(0, 2), +e.slice(3), 0).getTime();
    const bett = Math.round((en - st) / 60000), sl = Math.round((p.rem + p.leicht + p.tief) * 10) / 10;
    const id = ymd(sd) + 'T' + s.replace(':', '');
    return [id, { datum: ymd(sd), zeit: s, t: st, dauer_min: bett, art: 'schlaf', quelle: 'manuell', geraet: 'muse_s', schlaf: { aufwachtag: t, start: st, ende: en, bett_min: bett, schlaf_min: sl, tief: p.tief, rem: p.rem, leicht: p.leicht, wach: p.wach, ...x } }];
  }, [tag, start, ende, ph, extra]);
  /** Gerätenacht als hc_schlaf-Dokument (Fitbit: src google; Withings: src withings) */
  const device = (page, tag, dev, start, ende, ph) => page.evaluate(([t, d, s, e, p]) => {
    const pd = (n) => String(n).padStart(2, '0'), [y, m, dd] = t.split('-').map(Number), sh = +s.slice(0, 2);
    const st = new Date(y, m - 1, dd - (sh >= 12 ? 1 : 0), sh, +s.slice(3), 0).getTime(), en = new Date(y, m - 1, dd, +e.slice(0, 2), +e.slice(3), 0).getTime();
    const bett = Math.round((en - st) / 60000), schlaf = p.rem + p.leicht + p.tief, daten = schlaf + p.wach;
    return [t + '_' + s.replace(':', '') + '_' + (d === 'fitbit' ? 'google' : 'withings'), { datum: t, start: st, ende: en, src: d === 'fitbit' ? 'google' : 'withings', tief: p.tief, rem: p.rem, leicht: p.leicht, wach: p.wach, sonst: 0, schlaf, effizienz: null,
      quelle: 'health-connect', geraet: d, bett_min: bett, daten_min: daten, ohneDaten_min: Math.max(0, bett - daten) }];
  }, [tag, dev, start, ende, ph]);
  const seedHc = (page, list) => page.evaluate(async (l) => { const o = {}; l.forEach(([id, d]) => { o[id] = d; }); await BL.storeAdmin.bulkSet('hc_schlaf', o); }, list);
  const PH = { wach: 40.5, rem: 95, leicht: 250, tief: 72.3 };
  const hasEeg = (page) => page.evaluate(() => typeof BL.sleepEeg !== 'undefined');

  test('Schlafnacht: Formular mit Vorschau, Hinweis, Prüfungen (Phasen, Summe, Bett, Zukunft, Bereich) und Speichern mit Dezimalkomma', async ({ page }) => {
    const errors = await start(page);
    const tag = await rel(page, 1);
    await goEeg(page, { add: 'schlaf' });
    const sh = sheet(page);
    await expect(sh.locator('[data-ee=nacht]')).toBeVisible();
    await expect(sh.locator('#eeNStart')).toHaveValue('23:00'); await expect(sh.locator('#eeNEnde')).toHaveValue('07:00');
    await expect(sh.locator('#eeNBett')).toContainText('8 h 0 min');
    await sh.locator('#eeNTag').fill(tag); await sh.locator('#eeNStart').fill('23:10'); await sh.locator('#eeNEnde').fill('06:55');
    await expect(sh.locator('#eeNBett')).toHaveText(DE['eeg.n.bett'] + ': 7 h 45 min');
    /* Phasen fehlen */
    await sh.locator('#eeNSave').click();
    await expect(sh.locator('#eeNMsg')).toHaveText(DE['eeg.n.err.phasen']);
    /* Summe REM + Leicht + Tief unter 60 min */
    await sh.locator('#eeNWach').fill('30'); await sh.locator('#eeNRem').fill('20'); await sh.locator('#eeNLeicht').fill('10'); await sh.locator('#eeNTief').fill('20');
    await sh.locator('#eeNSave').click();
    await expect(sh.locator('#eeNMsg')).toHaveText(DE['eeg.n.err.summe']);
    /* Phase außerhalb 0-900 und kein Zahlformat */
    await sh.locator('#eeNTief').fill('950'); await sh.locator('#eeNSave').click();
    await expect(sh.locator('#eeNMsg')).toHaveText(DE['eeg.n.err.phasen']);
    await sh.locator('#eeNTief').fill('abc'); await sh.locator('#eeNSave').click();
    await expect(sh.locator('#eeNMsg')).toHaveText(DE['eeg.n.err.phasen']);
    /* Dezimalkomma wie in der Muse-App (57 min 32 s = 57,5) */
    await sh.locator('#eeNWach').fill('40,5'); await sh.locator('#eeNRem').fill('95'); await sh.locator('#eeNLeicht').fill('250'); await sh.locator('#eeNTief').fill('72,3');
    await expect(sh.locator('#eeNSchlaf')).toHaveText(DE['eeg.n.schlaf'] + ': 6 h 57 min');
    await expect(sh.locator('#eeNHint')).toBeHidden();
    /* Abweichung Bett gegen Wach + Schlaf: Hinweis, kein Abbruch */
    await sh.locator('#eeNWach').fill('200');
    await expect(sh.locator('#eeNHint')).toBeVisible();
    await expect(sh.locator('#eeNHint')).toContainText('10 h 17 min');
    await sh.locator('#eeNWach').fill('40,5');
    await expect(sh.locator('#eeNHint')).toBeHidden();
    /* Bett außerhalb 1-16 h (24 h) */
    await sh.locator('#eeNEnde').fill('23:10'); await sh.locator('#eeNSave').click();
    await expect(sh.locator('#eeNMsg')).toHaveText(DE['eeg.n.err.bett']);
    await sh.locator('#eeNEnde').fill('06:55');
    /* Zukunft */
    await sh.locator('#eeNTag').fill('2999-01-01'); await sh.locator('#eeNSave').click();
    await expect(sh.locator('#eeNMsg')).toHaveText(DE['eeg.err.zukunft']);
    await sh.locator('#eeNTag').fill(tag);
    /* optionale Werte außerhalb des Bereichs; die Klappe „Weitere Muse-Werte“ ist zu und öffnet sich per Tipp */
    expect(await sh.locator('#eeNMehr').evaluate((e) => e.open)).toBe(false);
    await sh.locator('#eeNMehr summary').click();
    await sh.locator('#eeNScore').fill('101'); await sh.locator('#eeNSave').click();
    await expect(sh.locator('#eeNMsg')).toHaveText(DE['eeg.n.err.bereich'].replace('{f}', DE['eeg.n.score']).replace('{min}', '0').replace('{max}', '100'));
    await sh.locator('#eeNScore').fill('75');
    await sh.locator('#eeNHfM').fill('20'); await sh.locator('#eeNSave').click();
    await expect(sh.locator('#eeNMsg')).toContainText(DE['eeg.n.hf_mittel']);
    await sh.locator('#eeNHfM').fill('55');
    expect(Object.keys(await docs(page))).toEqual([]);
    await sh.locator('#eeNHilfe').fill('12'); await sh.locator('#eeNInt').fill('58'); await sh.locator('#eeNStille').fill('88'); await sh.locator('#eeNHfMin').fill('47');
    await sh.locator('#eeNPos_links').fill('120'); await sh.locator('#eeNPos_ruecken').fill('200,5');
    await sh.locator('#eeNGer').selectOption('muse_s'); await sh.locator('#eeNNote').fill('Testnacht');
    await sh.locator('#eeNSave').click();
    await expect(sheet(page)).toHaveCount(0);
    const d = await docs(page), id = Object.keys(d)[0];
    const [eid, exp] = await night(page, tag, '23:10', '06:55', PH, { hilfe_min: 12, score: 75, intensitaet: 58, stille_pct: 88, hf_mittel: 55, hf_min: 47, position: { links: 120, ruecken: 200.5 } });
    expect(Object.keys(d)).toEqual([eid]); expect(id).toBe(eid);
    exp.notiz = 'Testnacht';
    expect(d[eid]).toEqual(exp);
    expect(d[eid].schlaf.schlaf_min).toBe(417.3); expect(d[eid].schlaf.bett_min).toBe(465); expect(d[eid].dauer_min).toBe(465);
    expect(await page.evaluate(() => localStorage.getItem('bl.eeg.geraet'))).toBe('muse_s');
    /* Liste: Aufwachtag als Titel, Untertitel mit Tief und Score, Wert */
    const row = eg(page).locator('#eeList .row').first();
    await expect(row).toContainText('Schlafnacht · Tief 72,3 min · Score 75');
    await expect(row.locator('.row-v')).toHaveText('Tief 72,3');
    /* gleiche Startzeit noch einmal: belegt */
    await goEeg(page, { add: 'schlaf' });
    const s2 = sheet(page);
    await s2.locator('#eeNTag').fill(tag); await s2.locator('#eeNStart').fill('23:10'); await s2.locator('#eeNEnde').fill('06:55');
    await s2.locator('#eeNWach').fill('40'); await s2.locator('#eeNRem').fill('95'); await s2.locator('#eeNLeicht').fill('250'); await s2.locator('#eeNTief').fill('72');
    await s2.locator('#eeNSave').click();
    await expect(s2.locator('#eeNMsg')).toHaveText(DE['eeg.err.belegt']);
    expect(Object.keys(await docs(page)).length).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Schlafnacht: Menüeintrag, Start nach Mitternacht gehört zum Aufwachtag, Pflicht nur Phasen/Zeiten, ohne Score keine Score-Angabe', async ({ page }) => {
    const errors = await start(page);
    const tag = await rel(page, 2);
    await goEeg(page, { add: true });
    await sheet(page).getByRole('button', { name: DE['eeg.menu.schlaf'] }).click();
    const sh = sheet(page);
    await sh.locator('#eeNTag').fill(tag); await sh.locator('#eeNStart').fill('00:20'); await sh.locator('#eeNEnde').fill('07:05');
    await sh.locator('#eeNWach').fill('35'); await sh.locator('#eeNRem').fill('80'); await sh.locator('#eeNLeicht').fill('240'); await sh.locator('#eeNTief').fill('48');
    await sh.locator('#eeNGer').selectOption('');
    await sh.locator('#eeNSave').click();
    await expect(sheet(page)).toHaveCount(0);
    const d = await docs(page);
    expect(Object.keys(d)).toEqual([tag + 'T0020']);
    const x = d[tag + 'T0020'];
    expect(x.datum).toBe(tag); expect(x.schlaf.aufwachtag).toBe(tag); expect(x.schlaf.bett_min).toBe(405); expect(x.geraet).toBe('');
    expect(Object.keys(x.schlaf).sort()).toEqual(['aufwachtag', 'bett_min', 'ende', 'leicht', 'rem', 'schlaf_min', 'start', 'tief', 'wach']);
    await expect(eg(page).locator('#eeList .row').first()).toContainText('Schlafnacht · Tief 48 min');
    await expect(eg(page).locator('#eeList .row').first()).not.toContainText('Score');
    /* nur ein Eintrag: kein Verlauf der Nächte, kein Meditationsverlauf */
    await expect(eg(page).locator('#eeNightCard')).toBeHidden(); await expect(eg(page).locator('#eeChartCard')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('Schlafnacht: Detail mit Vergleichstabelle gegen Fitbit und Withings, Differenz und Faktor, Eignung für die Kalibrierung, Löschen', async ({ page }) => {
    const errors = await start(page);
    const tag = await rel(page, 1);
    await seed(page, [await night(page, tag, '23:10', '06:55', PH, { score: 75, intensitaet: 58, position: { links: 120, rechts: 80 }, hf_mittel: 55 })]);
    await seedHc(page, [await device(page, tag, 'fitbit', '23:12', '06:52', { wach: 45, rem: 100, leicht: 260, tief: 55 }), await device(page, tag, 'withings', '23:05', '06:55', { wach: 52, rem: 70, leicht: 230, tief: 118 })]);
    await goEeg(page);
    await eg(page).locator('#eeList .row').first().click();
    const sh = sheet(page), ok = await hasEeg(page);
    await expect(sh.locator('[data-ee-nacht]')).toBeVisible();
    await expect(sh).toContainText('23:10–06:55'); await expect(sh).toContainText('7 h 45 min'); await expect(sh).toContainText('6 h 57 min');
    await expect(sh).toContainText(DE['eeg.n.hinweis']);
    const cell = (r, c) => sh.locator(`tr[data-r=${r}] td[data-c=${c}]`);
    const exp = { tief: ['72,3', '55', '118'], rem: ['95', '100', '70'], leicht: ['250', '260', '230'], wach: ['40,5', '45', '52'], schlaf: ['417,3', '415', '418'], bett: ['465', '460', '470'] };
    for (const [r, v] of Object.entries(exp)) { await expect(cell(r, 'muse')).toHaveText(v[0]); await expect(cell(r, 'fitbit')).toHaveText(v[1]); await expect(cell(r, 'withings')).toHaveText(v[2]); }
    /* Differenz Gerät minus Muse und Faktor (Muse + 10) / (Gerät + 10): 82,3/65 = 1,27; 82,3/128 = 0,64 */
    const vg = sh.locator('[data-ee=vergleich]');
    await expect(vg).toContainText(/Fitbit[^\n]*[-−]17,3 min · Faktor 1,27/);
    await expect(vg).toContainText(/Withings[^\n]*\+45,7 min · Faktor 0,64/);
    await expect(vg).toContainText(DE['eeg.n.v.ref']);
    if (ok) {
      const kal = vg.locator('[data-ee=kal]');
      await expect(kal).toContainText(DE['eeg.n.v.ein']);
      expect(await kal.locator('dd').allTextContents()).toEqual([DE['eeg.n.v.ein'], DE['eeg.n.v.ein']]);
    } else await expect(vg.locator('[data-ee=kal]')).toHaveCount(0);   /* ohne BL.sleepEeg: Vergleich ohne Kalibrierung */
    /* Löschen mit Nachfrage (Nachttext) */
    await sh.locator('#eeDel').click();
    await expect(sh).toContainText(DE['eeg.n.del.frage']);
    await sh.locator('#eeDelYes').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(Object.keys(await docs(page)).length).toBe(0);
    await expect(eg(page).locator('#eeEmpty')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Schlafnacht: Vergleich ohne Gerätedaten, nicht überlappende Gerätenacht und kurze Muse-Nacht (Gründe), Werte bleiben unverändert in hc_schlaf', async ({ page }) => {
    const errors = await start(page);
    const t1 = await rel(page, 1), t2 = await rel(page, 2), t3 = await rel(page, 3);
    await seed(page, [await night(page, t1, '23:10', '06:55', PH), await night(page, t2, '23:30', '06:30', PH), await night(page, t3, '02:00', '04:00', { wach: 5, rem: 20, leicht: 70, tief: 25 })]);
    /* t2: Fitbit-Nacht am Nachmittag (keine Überlappung); t1: nichts */
    await seedHc(page, [await device(page, t2, 'fitbit', '10:00', '18:00', { wach: 30, rem: 90, leicht: 300, tief: 60 }), await device(page, t3, 'fitbit', '02:00', '04:00', { wach: 5, rem: 20, leicht: 70, tief: 25 })]);
    const before = await page.evaluate(async () => JSON.stringify((await (await BL.store('')).collection('hc_schlaf').get()).docs.map((d) => [d.id, d.data()])));
    await goEeg(page);
    const rows = eg(page).locator('#eeList .row'), ok = await hasEeg(page);
    await rows.nth(0).click();                 /* neueste: t1 ohne Gerätedaten */
    await expect(sheet(page).locator('[data-ee=v-keine]')).toHaveText(DE['eeg.n.v.keine']);
    await page.keyboard.press('Escape');
    await rows.nth(1).click();                 /* t2: Fitbit ohne Überlappung */
    await expect(sheet(page).locator('tr[data-r=tief] td[data-c=fitbit]')).toHaveText('60');
    await expect(sheet(page).locator('tr[data-r=tief] td[data-c=withings]')).toHaveCount(0);
    if (ok) await expect(sheet(page).locator('[data-ee=kal] dd')).toHaveText(DE['eeg.n.v.aus.ueberlappung']);
    await page.keyboard.press('Escape');
    await rows.nth(2).click();                 /* t3: Muse-Nacht 2 h, unter der Mindestlänge der Kalibrierung */
    if (ok) await expect(sheet(page).locator('[data-ee=kal] dd')).toHaveText(DE['eeg.n.v.aus.zukurz']);
    await page.keyboard.press('Escape');
    const after = await page.evaluate(async () => JSON.stringify((await (await BL.store('')).collection('hc_schlaf').get()).docs.map((d) => [d.id, d.data()])));
    expect(after).toBe(before);
    expect(errors).toEqual([]);
  });

  test('Schlafnacht: Verlauf Tiefschlaf und Intensität (umschaltbar), Meditationsverlauf bleibt getrennt', async ({ page }) => {
    const errors = await start(page);
    const l = [];
    for (let i = 1; i <= 4; i++) l.push(await night(page, await rel(page, i), '23:00', '07:00', { wach: 30, rem: 100, leicht: 250, tief: 40 + i * 5 }, i === 2 ? {} : { intensitaet: 50 + i }));
    await seed(page, l);
    await goEeg(page);
    const card = eg(page).locator('#eeNightCard');
    await expect(card).toBeVisible();
    await expect(card.locator('h3')).toHaveText('Tiefschlaf (Muse) in min, letzte 4 Nächte');
    expect(await card.locator('circle').count()).toBe(4);
    await expect(eg(page).locator('#eeChartCard')).toBeHidden();         /* nur Nächte: kein Meditationsverlauf */
    await card.locator('[data-nv=int]').click();
    await expect(card.locator('h3')).toHaveText('Tiefschlafintensität (Muse), letzte 3 Nächte');
    expect(await card.locator('circle').count()).toBe(3);
    await card.locator('[data-nv=tief]').click();
    expect(await card.locator('circle').count()).toBe(4);
    /* zusätzlich zwei Meditationen: eigener Verlauf */
    await seed(page, [doc('2026-10-05T0700', { muse: { ruhe_pct: 55 } }), doc('2026-10-06T0700', { muse: { ruhe_pct: 60 } })]);
    await page.evaluate(() => { BL.nav.go('uebersicht'); BL.nav.go('eeg'); });
    await expect(eg(page).locator('#eeChartCard')).toBeVisible();
    await expect(eg(page).locator('#eeChartCard h3')).toContainText('Ruhe');
    expect(errors).toEqual([]);
  });

  test('Schlafnacht: Zeile im Schlaf-Panel (Tief neben Fitbit), Tipp öffnet das Detail, ohne Nacht der letzten 14 Tage keine Zeile', async ({ page }) => {
    const errors = await start(page);
    const tag = await rel(page, 1);
    await seed(page, [await night(page, tag, '23:10', '06:55', PH)]);
    await seedHc(page, [await device(page, tag, 'fitbit', '23:12', '06:52', { wach: 45, rem: 100, leicht: 260, tief: 55 })]);
    await page.evaluate(() => BL.nav.go('koerper', { sub: 'schlaf' }));
    const row = page.locator('#host-pz #schlafExt [data-ext="eeg-nacht"]');
    await expect(row).toContainText(DE['eeg.row.nacht']);
    await expect(row).toContainText('Tief 72,3 min');
    await expect(row).toContainText('Fitbit 55 min');
    await row.getByRole('button').click();
    await expect(eg(page)).toBeVisible();
    await expect(sheet(page).locator('[data-ee-nacht]')).toBeVisible();
    await page.keyboard.press('Escape');
    /* Nacht älter als 14 Tage: 1.9 (B1): die Zeile bleibt als Einstieg stehen (ohne Nacht, Tap öffnet die Erfassung) */
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
    await seed(page, [await night(page, await rel(page, 40), '23:10', '06:55', PH)]);
    await page.evaluate(() => { BL.nav.go('uebersicht'); BL.nav.go('koerper', { sub: 'schlaf' }); });
    await expect(page.locator('#host-pz #schlafExt')).toBeAttached();
    await page.waitForTimeout(400);
    await expect(page.locator('#host-pz #schlafExt [data-ext="eeg-nacht"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('Schlafnacht: Eintrag im „+“ von Körper öffnet das Formular direkt', async ({ page }) => {
    const errors = await start(page);
    const plus = await page.evaluate(() => BL.ui.ext.list('koerper:plus').map((e) => e.id));
    expect(plus).toEqual(expect.arrayContaining(['eeg-schlaf']));
    expect(plus, '1.9 (B1): die Zeile „EEG“ entfällt im „+“').not.toContain('eeg');
    await page.evaluate(() => BL.nav.go('koerper'));
    await page.evaluate(() => BL.ui.ext.list('koerper:plus').filter((e) => e.id === 'eeg-schlaf')[0].onTap());
    await expect(eg(page)).toBeVisible();
    await expect(sheet(page).locator('[data-ee=nacht]')).toBeVisible();
    await expect(sheet(page).locator('#eeNSave')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Schlafnacht, Sprache en: Formular, Prüfmeldung, Liste und Detail englisch', async ({ page }) => {
    // Feste Uhr (12:00 Ortszeit): Die Vorgabe „Aufwachtag = heute, Ende 07:00“ liegt vor 07:00 Uhr sonst in der Zukunft und löst „That time is in the future“ statt der Phasen-Meldung aus (TESTREPORT NP-5).
    await page.clock.setFixedTime(new Date(new Date().toLocaleDateString('en-CA') + 'T12:00:00'));
    const errors = await start(page, { lang: 'en' });
    const tag = await rel(page, 1);
    await seed(page, [await night(page, tag, '23:10', '06:55', PH, { score: 75 })]);
    await seedHc(page, [await device(page, tag, 'fitbit', '23:12', '06:52', { wach: 45, rem: 100, leicht: 260, tief: 55 })]);
    await goEeg(page);
    const texts = () => page.evaluate(() => {
      const root = document.getElementById('host-eg').shadowRoot, out = new Set(); const w = document.createTreeWalker(root, 4); let n;
      while ((n = w.nextNode())) { const p = n.parentElement; if (p && !p.closest('script,style,svg,textarea')) { const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t) out.add(t); } }
      root.querySelectorAll('[aria-label],[placeholder],option').forEach((e) => { const v = e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.textContent; if (v) out.add(v.trim()); });
      return [...out];
    });
    const check = async (label) => {
      const all = await texts();
      const deutsch = all.filter((t) => Object.keys(DE).some((k) => DE[k] === t && EN[k] !== t));
      expect(deutsch, label + ': deutsche Texte').toEqual([]);
      return all.join(' | ');
    };
    let all = await check('Liste');
    expect(all).toContain('Sleep night · Deep 72.3 min · Score 75'); expect(all).toContain('Deep 72.3');
    await eg(page).locator('#eeList .row').first().click();
    all = await check('Detail');
    for (const k of ['eeg.n.v.titel', 'eeg.n.v.ref', 'eeg.n.hinweis', 'eeg.n.v.diff']) expect(all).toContain(EN[k]);
    expect(all).toMatch(/-17\.3 min · factor 1\.27/);
    await page.keyboard.press('Escape');
    await page.evaluate(() => BL.nav.go('eeg', { add: 'schlaf' }));
    all = await check('Formular');
    for (const k of ['eeg.n.titel', 'eeg.n.phasen', 'eeg.n.mehr', 'eeg.n.phasen.info']) expect(all).toContain(EN[k]);
    await sheet(page).locator('#eeNSave').click();
    await expect(sheet(page).locator('#eeNMsg')).toHaveText(EN['eeg.n.err.phasen']);
    expect(errors).toEqual([]);
  });

  test('Schlafnacht, 320 px: kein Querscroll, Tippziele >= 44 px in Formular (Klappe offen), Detail mit Vergleich und Verlauf', async ({ page }) => {
    const errors = await start(page, { size: [320, 640] });
    const tag = await rel(page, 1);
    await seed(page, [await night(page, tag, '23:10', '06:55', PH, { score: 75, intensitaet: 58, stille_pct: 80, hf_mittel: 55, hf_min: 47, hilfe_min: 10, position: { aufrecht: 5, links: 120, ruecken: 200, rechts: 80, bauch: 10 } }),
      await night(page, await rel(page, 2), '23:00', '07:00', { wach: 30, rem: 100, leicht: 250, tief: 50 }, { intensitaet: 58 })]);
    await seedHc(page, [await device(page, tag, 'fitbit', '23:12', '06:52', { wach: 45, rem: 100, leicht: 260, tief: 55 }), await device(page, tag, 'withings', '23:05', '06:55', { wach: 52, rem: 70, leicht: 230, tief: 118 })]);
    await goEeg(page);
    const scan = async (label) => {
      const r = await page.evaluate(() => {
        const host = document.getElementById('host-eg'), root = host.shadowRoot, small = [];
        const vis = (e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden'; };
        root.querySelectorAll('button, a, select, textarea, input:not([type=checkbox]), summary, label.ee-pick').forEach((e) => {
          if (!vis(e) || e.closest('[hidden]')) return;
          const b = e.getBoundingClientRect(); if (b.height < 43.5 || b.width < 43.5) small.push((e.id || e.className || e.tagName) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
        });
        const over = [];
        root.querySelectorAll('.sheet, .wrap, .row, .ee-form, .ee-2, .ee-kv, .ee-tabwrap, .ee-chartcard').forEach((e) => { if (vis(e) && e.scrollWidth > e.clientWidth + 1) over.push(e.className + ' ' + e.scrollWidth + '>' + e.clientWidth); });
        return { small, over, doc: document.documentElement.scrollWidth <= document.documentElement.clientWidth };
      });
      expect(r.small, label + ' Tippziele').toEqual([]); expect(r.over, label + ' Überlauf').toEqual([]); expect(r.doc, label + ' Querscroll').toBe(true);
    };
    await page.waitForTimeout(500);
    await scan('Liste mit Verlauf');
    await eg(page).locator('#eeNightCard [data-nv=int]').click();
    await scan('Verlauf Intensität');
    await eg(page).locator('#eeList .row').first().click();
    await expect(sheet(page).locator('tr[data-r=tief]')).toBeVisible();
    await scan('Detail');
    await sheet(page).locator('#eeDel').click();
    await scan('Löschen-Nachfrage');
    await page.keyboard.press('Escape');
    await page.evaluate(() => BL.nav.go('eeg', { add: 'schlaf' }));
    await sheet(page).locator('summary').click();
    await sheet(page).locator('#eeNWach').fill('300'); await sheet(page).locator('#eeNRem').fill('100');
    await scan('Formular');
    expect(errors).toEqual([]);
  });
});
