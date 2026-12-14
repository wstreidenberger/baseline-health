/* Opus-Abnahme EEG-Schlaf (unabhängig): Lücken der Paket-Tests und Nutzersicht mit Bildschirmfotos (390 und 320 px) unter test-results/opus-eeg/.
   Ausschließlich erfundene Nächte (eigene Zahlen, keine echten Nächte, keine Fixture mit echten Nächten). Uhr fest auf 06.11.2026 12:00 (Europe/Berlin). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { setMock, co, openCoach, grantConsent, sendText, idle, getDoc, putDoc, countDocs } from '../helpers/c-helpers.mjs';

const SHOT = 'test-results/opus-eeg/';
fs.mkdirSync(SHOT, { recursive: true });
const NOW = '2026-11-06T12:00:00+01:00';
const MIN = 60000;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/* Erfundene Nächte (Aufwachtag: Fitbit-Tief), alle 23:00–07:00 MEZ, Schlaf 440 min */
const FIT = { '2026-10-27': 38, '2026-10-28': 41, '2026-10-29': 35, '2026-10-30': 44, '2026-10-31': 40, '2026-11-01': 37, '2026-11-02': 42, '2026-11-03': 39, '2026-11-04': 36, '2026-11-05': 43, '2026-11-06': 40 };
const WIT = { '2026-11-03': 88, '2026-11-04': 95 };
/* Muse-Nächte (Aufwachtag: EEG-Tief): ln((E+10)/(F+10)) = 0,3023 / 0,3015 / 0,3243 / 0,3277 / 0,3302 -> eng beieinander */
const EEG5 = { '2026-10-28': 59, '2026-10-30': 63, '2026-11-01': 55, '2026-11-03': 58, '2026-11-04': 54 };
const prevDay = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };
const at = (d, hm) => Date.parse(d + 'T' + hm + ':00+01:00');
function hcDoc(src, wake, tief) {
  const start = at(prevDay(wake), '23:00'), ende = at(wake, '07:00'), rem = 95, leicht = 440 - tief - rem;
  const w = src === 'withings';
  return [wake + '_2300_' + (w ? 'withings' : 'google'), { datum: wake, start, ende, src: w ? 'withings' : 'google', tief, rem, leicht, wach: 40, sonst: 0, schlaf: 440, effizienz: null,
    quelle: 'health-connect', geraet: w ? 'withings' : 'fitbit', bett_min: 480, daten_min: 480, ohneDaten_min: 0, phasen: 'L60,D' + Math.min(tief, 60) + ',L' + (420 - Math.min(tief, 60)) }];
}
function eegDoc(wake, tief, o = {}) {
  const sd = prevDay(wake), start = at(sd, o.start || '23:00'), ende = at(wake, o.ende || '07:00'), rem = 105, leicht = 250;
  const bett = Math.round((ende - start) / MIN);
  return [sd + 'T' + (o.start || '23:00').replace(':', ''), { datum: sd, zeit: o.start || '23:00', t: start, dauer_min: bett, art: 'schlaf', quelle: 'manuell', geraet: 'muse_s',
    schlaf: { aufwachtag: wake, start, ende, bett_min: bett, schlaf_min: rem + leicht + tief, tief, rem, leicht, wach: 30, score: 70 + (tief % 7), intensitaet: 40 + (tief % 11) } }];
}

async function boot(page, { fit = FIT, wit = WIT, eeg = EEG5, cfg = null, lang = null, width = 390, extraEeg = [] } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.setViewportSize({ width, height: 844 });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.store && BL.storeAdmin && BL.healthMap && BL.snapshot && BL.nav && BL.backup && BL.sleepUi && BL.sleepEeg && BL.eegNight);
  const hc = Object.fromEntries([...Object.entries(fit).map(([d, t]) => hcDoc('google', d, t)), ...Object.entries(wit).map(([d, t]) => hcDoc('withings', d, t))]);
  const ee = Object.fromEntries([...Object.entries(eeg).map(([d, t]) => eegDoc(d, t)), ...extraEeg]);
  await page.evaluate(async ({ hc, ee, cfg, lang }) => {
    await BL.storeAdmin.clearAll();
    await BL.backup.markStarted();
    await BL.storeAdmin.bulkSet('hc_schlaf', hc);
    if (Object.keys(ee).length) await BL.storeAdmin.bulkSet('eeg_sitzungen', ee);
    if (cfg) { const s = await BL.store(''); await s.doc('config/schlaf').set(cfg); }
    await BL.config.load(); await BL.config.save({ profile: { geburtsdatum: '1994-06-01', geschlecht: 'm' } });
    try { localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); } catch (e) { /* egal */ }
  }, { hc, ee, cfg, lang });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.sleepUi && BL.snapshot && BL.eegNight);
  return errors;
}
/* D2: die Vergleichszeilen (Erholung, Schlaf, Training) liegen im Abschnitt „Werte“ auf Heute; er wird nach dem Wechsel geöffnet */
const go = (page, tok, o) => page.evaluate(async ([t, x]) => { BL.nav.go(t, x || undefined); if (t === 'uebersicht') { for (let i = 0; i < 40; i++) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) { r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); break; } await new Promise((r) => setTimeout(r, 50)); } } }, [tok, o || null]);
const snapHeute = (page) => page.evaluate(async () => { await BL.snapshot.build(); return (await BL.snapshot.get()).heute.schlaf; });
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test.describe('Opus EEG: Rechnung in der App und Kennzeichnung', () => {
  test('5 Paare: Faktor im Status, Heute/Snapshot mit EEG-kal., Withings 2 Paare, M2-Nenner Gerät; 390 und 320 px, Schalter aus', async ({ page }) => {
    const errors = await boot(page);
    /* Erwartung von Hand: ln sortiert 0,3015 (7 d, w 0,898) 0,3023 (9 d, 0,871) 0,3242 (5 d, 0,926) 0,3277 (3 d, 0,955) 0,3302 (2 d, 0,970); Summe 4,619, Hälfte 2,309
       -> kumuliert 0,898 / 1,768 / 2,694 -> 0,3242 -> Faktor 1,38; q1 0,3023 -> 1,35; q3 0,3277 -> 1,39; MAD-Grenze 0,0267 > größte Abweichung 0,0228 */
    const r = await page.evaluate(async () => { const x = await BL.sleepUi.load(); return { f: x.eegKal.fitbit, w: x.eegKal.withings, last: x.last.nacht, tief: x.tief }; });
    expect(r.f).toMatchObject({ ok: true, n: 5, faktor: 1.38, unsicher: false });
    expect(r.w).toMatchObject({ ok: false, n: 2, grund: 'zuwenig' });
    /* Heute 06.11.: Fitbit 40 -> (50 · 1,38) − 10 = 59 */
    expect(r.last).toMatchObject({ tief: 59, tief_geraet: 40, tief_quelle: 'kal' });
    expect(r.tief).toMatchObject({ methode: 'm2', wert: Math.round(59 / 440 * 1000) / 10 });
    const s = await snapHeute(page);
    expect(s).toMatchObject({ datum: '2026-11-06', tief_min: 40, tief_eff_min: 59, tief_quelle: 'kal', quelle: 'fitbit' });

    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    await expect(st.locator('[data-sd-eeg-dev="fitbit"]')).toHaveText("Fitbit: Faktor 1,38 (Spanne 1,35–1,39, n = 5 Nächte)");
    await expect(st.locator('[data-sd-eeg-dev="withings"]')).toHaveText('Withings: noch 2 von 3 Nächten mit EEG und Gerät');
    await st.locator('[data-sd-eeg]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: SHOT + 'settings-5paare-390.png', fullPage: false });
    await st.locator('[data-sd-eeg-i]').click();
    await expect(st.locator('[data-sd-eeg-info]')).toContainText('kein Konfidenzintervall');
    await page.waitForTimeout(800);   /* Sheet-Animation abwarten (nur für das Bild) */
    await page.screenshot({ path: SHOT + 'settings-i-sheet-390.png' });
    await st.locator('[data-sd-pairs="fitbit"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: SHOT + 'settings-i-sheet-paare-390.png' });
    await page.evaluate(() => BL.ui.closeAll());

    await go(page, 'uebersicht');
    const ring = page.locator('#host-ov #cmpBox .cmp-row', { hasText: /Schlaf/ });
    await expect(ring).toContainText('Tief 13,4 % · EEG-kal. (n = 5)');
    await page.screenshot({ path: SHOT + 'heute-kal-390.png' });
    await page.setViewportSize({ width: 320, height: 700 });
    await expect(ring).toBeVisible();
    expect(await noHScroll(page)).toBe(true);
    const fit = await ring.evaluate((el) => { const sub = [...el.querySelectorAll('*')].find((x) => /EEG-kal/.test(x.textContent) && x.children.length === 0); if (!sub) return null; const cs = getComputedStyle(sub); return { sw: sub.scrollWidth, cw: sub.clientWidth, ell: cs.textOverflow, ws: cs.whiteSpace, lines: Math.round(sub.getBoundingClientRect().height / parseFloat(cs.lineHeight || '16')), text: sub.textContent }; });
    await page.screenshot({ path: SHOT + 'heute-kal-320.png' });
    test.info().annotations.push({ type: 'heute-320', description: JSON.stringify(fit) });
    expect(fit).not.toBeNull();
    expect(fit.sw).toBeLessThanOrEqual(fit.cw + 1);   // nicht abgeschnitten

    /* Schalter aus: Gerätewert, kein Zusatz */
    await page.evaluate(() => BL.sleepUi.config.save({ eeg_kalibrierung: false }));
    const s2 = await snapHeute(page);
    expect(s2).toMatchObject({ tief_min: 40, tief_eff_min: 40, tief_quelle: 'geraet' });
    expect(errors).toEqual([]);
  });

  test('Status 0 und 2 Paare (Fitbit), Schlaf-Panel-Zeile und Muse-Nacht als Referenz der letzten Nacht; 320 px', async ({ page }) => {
    let errors = await boot(page, { eeg: {}, width: 320 });
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    await expect(st.locator('[data-sd-eeg-dev="fitbit"]')).toHaveText('Fitbit: keine EEG-Nacht');
    await st.locator('[data-sd-eeg]').scrollIntoViewIfNeeded();
    expect(await noHScroll(page)).toBe(true);
    await page.screenshot({ path: SHOT + 'settings-0paare-320.png' });
    expect(errors).toEqual([]);

    errors = await boot(page, { eeg: { '2026-10-28': 59, '2026-10-30': 63 }, wit: {}, width: 320 });
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    await expect(page.locator('#host-st [data-sd-eeg-dev="fitbit"]')).toHaveText('Fitbit: noch 2 von 3 Nächten mit EEG und Gerät');
    await page.locator('#host-st [data-sd-eeg]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: SHOT + 'settings-2paare-320.png' });
    expect(errors).toEqual([]);

    /* Muse-Nacht auch für den 06.11. -> Heute „· EEG“, Zeile im Schlaf-Panel mit Fitbit daneben */
    errors = await boot(page, { eeg: { ...EEG5, '2026-11-06': 64 }, width: 320, cfg: { v: 2, tief_methode: 'm1', eeg_kalibrierung: true } });
    const s = await snapHeute(page);
    expect(s).toMatchObject({ tief_min: 40, tief_eff_min: 64, tief_quelle: 'eeg' });
    await go(page, 'uebersicht');
    await expect(page.locator('#host-ov #cmpBox .cmp-row', { hasText: /Schlaf/ })).toContainText('Tief 64 min · EEG');
    await page.screenshot({ path: SHOT + 'heute-eeg-320.png' });
    await go(page, 'koerper', { sub: 'schlaf' });
    const pz = page.locator('#host-pz');
    const eegRow = pz.locator('#schlafExt [data-ext="eeg-nacht"]');
    await expect(eegRow).toContainText('Tief 64');
    await expect(eegRow).toContainText('Fitbit 40');
    await expect(pz.locator('#schlafExt [data-ext="tiefschlaf"]')).toContainText('Tief 64 min · EEG');
    /* der Slot wird nach Ereignissen mehrfach neu gezeichnet (Zeile kurz abgehängt): Rendern zählen, dann über das DOM scrollen */
    const renders = await page.evaluate(() => new Promise((res) => { let n = 0; const el = BL.nav.root('pz').querySelector('#schlafExt'); const mo = new MutationObserver(() => n++); mo.observe(el, { childList: true, subtree: true }); setTimeout(() => { mo.disconnect(); res(n); }, 1500); }));
    test.info().annotations.push({ type: 'slot-mutationen-1,5s', description: String(renders) });
    await page.evaluate(() => { const r = BL.nav.root('pz').querySelector('#schlafExt [data-ext="eeg-nacht"]'); if (r) r.scrollIntoView({ block: 'center' }); });
    expect(await noHScroll(page)).toBe(true);
    await page.screenshot({ path: SHOT + 'schlafpanel-320.png' });
    expect(errors).toEqual([]);
  });

  test('Withings passiv + kalibriert + unsicher + M2: längster Heute-Text bei 320 px', async ({ page }) => {
    /* nur Withings-Nächte, drei Paare (unsicher), Heute Withings */
    const wit = { '2026-11-02': 90, '2026-11-03': 88, '2026-11-04': 95, '2026-11-05': 92, '2026-11-06': 89 };
    const errors = await boot(page, { fit: {}, wit, eeg: { '2026-11-02': 52, '2026-11-03': 49, '2026-11-04': 55 }, width: 320 });
    const s = await snapHeute(page);
    expect(s.tief_quelle).toBe('kal');
    await go(page, 'uebersicht');
    const ring = page.locator('#host-ov #cmpBox .cmp-row', { hasText: /Schlaf/ });
    const txt = (await ring.innerText()).replace(/\s+/g, ' ');
    test.info().annotations.push({ type: 'heute-text', description: txt });
    expect(txt).toMatch(/~ Tief [\d,]+ % · EEG-kal\. \(n = 3\) · passiv/);
    expect(await noHScroll(page)).toBe(true);
    const box = await ring.evaluate((el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, sw: el.scrollWidth, cw: el.clientWidth }; });
    test.info().annotations.push({ type: 'ring-box', description: JSON.stringify(box) });
    await page.screenshot({ path: SHOT + 'heute-withings-lang-320.png' });
    expect(errors).toEqual([]);
  });

  test('Sprache en: Einstellungen, Status, i-Sheet, Heute-Zusatz englisch', async ({ page }) => {
    const errors = await boot(page, { lang: 'en' });
    await go(page, 'einstellungen', { sub: 'ext-schlaf' });
    const st = page.locator('#host-st');
    await expect(st.locator('[data-sd-eeg-dev="fitbit"]')).toContainText(/factor|Factor/);
    await st.locator('[data-sd-eeg]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: SHOT + 'settings-en-390.png' });
    const blockText = await st.locator('[data-sd-eeg]').innerText();
    expect(blockText).not.toMatch(/Nächte|Faktor|Spanne|kalibrieren/);
    await st.locator('[data-sd-eeg-i]').click();
    const info = await st.locator('[data-sd-eeg-info]').innerText();
    expect(info).not.toMatch(/\bsd\.eeg\./);
    expect(info).not.toMatch(/Nächte|Überlappung|Ausreißer/);
    await page.waitForTimeout(800);
    await page.screenshot({ path: SHOT + 'settings-i-en-390.png' });
    await page.evaluate(() => BL.ui.closeAll());
    await go(page, 'uebersicht');
    const ring = page.locator('#host-ov #cmpBox .cmp-row', { hasText: /Sleep/ });
    await expect(ring).toContainText('EEG-cal');
    expect(errors).toEqual([]);
  });
});

test.describe('Opus EEG: Eingabe Formular und Werkzeug', () => {
  test('Formular über die Oberfläche: „57,5“, Start nach Mitternacht, Liste, Detail mit Vergleich, Verlauf; 390 und 320 px', async ({ page }) => {
    const errors = await boot(page, { eeg: { '2026-11-03': 58 } });
    await go(page, 'eeg', { add: 'schlaf' });
    const eg = page.locator('#host-eg');
    const f = eg.locator('[data-ee="nacht"]');
    await expect(f).toBeVisible();
    await f.locator('#eeNTag').fill('2026-11-05');
    await f.locator('#eeNStart').fill('00:20');
    await f.locator('#eeNEnde').fill('07:00');
    await f.locator('#eeNWach').fill('21');
    await f.locator('#eeNRem').fill('88');
    await f.locator('#eeNLeicht').fill('233,5');
    await f.locator('#eeNTief').fill('57,5');
    await expect(f.locator('#eeNBett')).toContainText('6 h 40 min');
    await expect(f.locator('#eeNSchlaf')).toContainText('6 h 19 min');
    await page.screenshot({ path: SHOT + 'formular-390.png' });
    await f.locator('#eeNSave').click();
    await expect(eg.locator('.row[data-id="2026-11-05T0020"]')).toBeVisible();
    const d = await getDoc(page, 'eeg_sitzungen/2026-11-05T0020');
    expect(d).toMatchObject({ datum: '2026-11-05', zeit: '00:20', art: 'schlaf', quelle: 'manuell', dauer_min: 400 });
    expect(d.schlaf).toMatchObject({ aufwachtag: '2026-11-05', bett_min: 400, tief: 57.5, rem: 88, leicht: 233.5, wach: 21, schlaf_min: 379 });
    expect(new Date(d.schlaf.start).toISOString()).toBe('2026-11-04T23:20:00.000Z');
    await page.screenshot({ path: SHOT + 'liste-390.png' });
    await eg.locator('.row[data-id="2026-11-05T0020"]').click();
    const det = eg.locator('[data-ee-nacht="1"]');
    await expect(det.locator('tr[data-r="tief"] td[data-c="muse"]')).toHaveText('57,5');
    await expect(det.locator('tr[data-r="tief"] td[data-c="fitbit"]')).toHaveText('43');
    /* Überlappung 00:20–07:00 gegen 23:00–07:00: 400/400 der kürzeren -> geht ein */
    await expect(det.locator('[data-ee="kal"]')).toContainText(/geeignet/);
    await page.waitForTimeout(800);
    await page.screenshot({ path: SHOT + 'detail-390.png', fullPage: true });
    await page.setViewportSize({ width: 320, height: 700 });
    expect(await noHScroll(page)).toBe(true);
    await page.screenshot({ path: SHOT + 'detail-320.png', fullPage: true });
    await page.evaluate(() => BL.ui.closeAll());
    await expect(eg.locator('#eeNightCard')).toBeVisible();
    await page.screenshot({ path: SHOT + 'verlauf-320.png', fullPage: true });
    expect(errors).toEqual([]);
  });

  test('Formular (BL.eegNight.build) und Coach-Werkzeug (log_eeg_night) erzeugen dasselbe Dokument; Grenzfälle Zeitumstellung, Start 12:00, Zukunft', async ({ page }) => {
    const errors = await boot(page, { eeg: {}, fit: {}, wit: {} });
    const res = await page.evaluate(async () => {
      const tool = BL.toolsWrite.tool('log_eeg_night'), s = await BL.store('');
      const cases = [
        { name: 'normal 57,5', f: { tag: '2026-11-04', start: '22:15', ende: '06:40', wach: '30', rem: '101', leicht: '260,5', tief: '57,5', score: '77', intensitaet: '48' } },
        { name: 'nach Mitternacht', f: { tag: '2026-11-03', start: '00:20', ende: '07:10', wach: '12', rem: '90', leicht: '250', tief: '58' } },
        { name: 'Herbst-Zeitumstellung', f: { tag: '2026-10-25', start: '22:00', ende: '06:00', wach: '20', rem: '110', leicht: '330', tief: '80' } },
        { name: 'Frühjahr-Zeitumstellung', f: { tag: '2026-03-29', start: '23:00', ende: '07:00', wach: '20', rem: '90', leicht: '250', tief: '60' } },
        { name: 'Start 12:00 = Vortag', f: { tag: '2026-11-02', start: '12:00', ende: '07:00', wach: '20', rem: '90', leicht: '250', tief: '60' } },
        { name: 'Abweichung 15,4', f: { tag: '2026-11-01', start: '23:00', ende: '07:00', wach: '14,6', rem: '100', leicht: '290', tief: '60' } },
        { name: 'Ende in der Zukunft (heute 12:00, Ende 13:30)', f: { tag: '2026-11-06', start: '05:30', ende: '13:30', wach: '20', rem: '90', leicht: '300', tief: '60' } }
      ];
      const out = [];
      for (const c of cases) {
        const f = c.f, fb = BL.eegNight.build(f);
        const inp = { datum: f.tag, start: f.start, ende: f.ende, wach_min: f.wach, rem_min: f.rem, leicht_min: f.leicht, tief_min: f.tief };
        if (f.score) inp.score = f.score; if (f.intensitaet) inp.intensitaet = f.intensitaet;
        let tb = null, terr = null, hinweis = null;
        try {
          const prev = tool.preview(inp);
          const r = await tool.execute(inp);
          if (r && r.pfad) { const sn = await s.doc(r.pfad).get(); tb = { id: r.pfad.split('/')[1], doc: sn.data() }; await s.doc(r.pfad).delete(); }
          hinweis = !!(r && r.hinweis) || prev.zeilen.some((z) => /weichen/.test(z));
        } catch (e) { terr = String(e.message || e); }
        out.push({ name: c.name, form: fb.ok ? { id: fb.id, doc: fb.doc, hinweis: !!fb.hinweis } : { err: fb.err }, tool: tb ? { ...tb, hinweis } : { err: terr } });
      }
      return out;
    });
    const strip = (d) => { const x = JSON.parse(JSON.stringify(d)); delete x.quelle; delete x.notiz; return x; };
    const diffs = [];
    for (const r of res) {
      if (r.form.err || r.tool.err) { if (!!r.form.err !== !!r.tool.err) diffs.push(r.name + ': Formular ' + (r.form.err || 'ok') + ' / Werkzeug ' + (r.tool.err || 'ok')); continue; }
      if (r.form.id !== r.tool.id) diffs.push(r.name + ': Id ' + r.form.id + ' / ' + r.tool.id);
      if (JSON.stringify(strip(r.form.doc)) !== JSON.stringify(strip(r.tool.doc))) diffs.push(r.name + ': Dokument ' + JSON.stringify(strip(r.form.doc)) + ' / ' + JSON.stringify(strip(r.tool.doc)));
      if (r.form.hinweis !== r.tool.hinweis) diffs.push(r.name + ': Hinweis Formular ' + r.form.hinweis + ' / Werkzeug ' + r.tool.hinweis);
    }
    test.info().annotations.push({ type: 'ergebnisse', description: JSON.stringify(res.map((r) => ({ n: r.name, f: r.form.err || r.form.id, t: r.tool.err ? r.tool.err.slice(0, 60) : r.tool.id, bett: r.form.doc ? r.form.doc.dauer_min : null }))) });
    test.info().annotations.push({ type: 'unterschiede', description: JSON.stringify(diffs) });
    const by = Object.fromEntries(res.map((r) => [r.name, r]));
    expect(by['Herbst-Zeitumstellung'].form.doc.dauer_min).toBe(540);
    expect(by['Frühjahr-Zeitumstellung'].form.doc.dauer_min).toBe(420);
    expect(by['normal 57,5'].form.doc.schlaf.tief).toBe(57.5);
    expect(by['nach Mitternacht'].form.id).toBe('2026-11-03T0020');
    /* Nur die Abweichungen, die der Bericht als Befund nennt, sind zugelassen: */
    expect(diffs.filter((x) => !/^Ende in der Zukunft|^Abweichung 15,4/.test(x))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Coach mit Bildanhang: Startzeit beim Übernehmen inzwischen belegt -> Karte sagt ehrlich „nichts geschrieben“', async ({ page }) => {
    /* behoben 07.11.: 'Befund Opus-EEG W1 (07.11.2026): BL.guard.proposals.apply (33-guardrails.js) setzt bei {status:"nichts_geschrieben"} den Status „uebernommen“; Annotation entfernen, sobald behoben' */
    const errors = await boot(page, { eeg: {}, fit: {}, wit: {} });
    await grantConsent(page);
    const NIGHT = { datum: '2026-11-05', start: '22:40', ende: '06:50', tief_min: 63.5, rem_min: 97, leicht_min: 288, wach_min: 43.5 };
    await setMock(page, [{ toolCalls: [{ name: 'log_eeg_night', input: NIGHT }] }, 'Vorschlag liegt vor.', 'Verstanden.']);
    await openCoach(page);
    await co(page).locator('#fileIn').setInputFiles({ name: 'muse.png', mimeType: 'image/png', buffer: PNG });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
    await sendText(page, 'Bitte meine Muse-Nacht eintragen.');
    await idle(page);
    const card = co(page).locator('.prop');
    await expect(card).toHaveAttribute('data-status', 'offen');
    /* inzwischen per Formular dieselbe Startzeit eingetragen */
    await putDoc(page, 'eeg_sitzungen/2026-11-04T2240', { datum: '2026-11-04', zeit: '22:40', t: 1, dauer_min: 490, art: 'schlaf', quelle: 'manuell', geraet: 'muse_s', notiz: 'Formular' });
    await card.locator('[data-act="apply"]').click();
    await idle(page);
    const doc = await getDoc(page, 'eeg_sitzungen/2026-11-04T2240');
    expect(doc.notiz).toBe('Formular');
    expect(await countDocs(page, 'eeg_sitzungen')).toBe(1);
    const status = await card.getAttribute('data-status');
    const text = (await card.innerText()).replace(/\s+/g, ' ');
    test.info().annotations.push({ type: 'karte', description: status + ' | ' + text });
    await page.screenshot({ path: SHOT + 'coach-belegt-uebernehmen-390.png' });
    /* Erwartung: kein grüner „Übernommen“-Stempel, wenn nichts geschrieben wurde (die Karte zeigt nur das rohe JSON darunter) */
    expect(status).not.toBe('uebernommen');
    expect(errors).toEqual([]);
  });
});

test.describe('Opus EEG: Connector, Sicherung, Altbestand', () => {
  test('Connector-Vorschlag eeg_night (Werkzeug log_eeg_night) wird von der App abgeholt', async ({ page }) => {
    /* behoben 07.11.: 'Befund Opus-EEG B1 (07.11.2026): CLOUD_TOOLS in src/core/92-cloud.js fehlt log_eeg_night; Annotation entfernen, sobald behoben' */
    await boot(page, { eeg: {}, fit: {}, wit: {} });
    const tools = await page.evaluate(() => BL.cloud && BL.cloud.proposals && BL.cloud.proposals.tools);
    test.info().annotations.push({ type: 'CLOUD_TOOLS', description: JSON.stringify(tools) });
    expect(tools).toContain('log_eeg_night');
  });

  test('Connector-Weg ab der lokalen Vorschlagskarte (wie nach dem Abholen): Übernehmen schreibt das Dokument nach Plan 1.2', async ({ page }) => {
    const errors = await boot(page, { eeg: {}, fit: {}, wit: {} });
    const r = await page.evaluate(async () => {
      const s = await BL.store(''), tool = BL.toolsWrite.tool('log_eeg_night');
      const input = { datum: '2026-11-05', start: '23:05', ende: '06:55', tief_min: 62, rem_min: 99.5, leicht_min: 281, wach_min: 28, score: 74, intensitaet: 55 };
      const prev = tool.preview(input);
      await s.doc('coach_vorschlaege/cl-abcd1234').set({ id: 'cl-abcd1234', chat: '', tool: 'log_eeg_night', input, preview: { titel: prev.titel, zeilen: prev.zeilen }, status: 'offen', t: Date.now(), herkunft: 'cloud', quelle: 'Claude', cloud_id: 'abcd1234' });
      const a = await BL.cloud.proposals.apply('cl-abcd1234');
      const d = (await s.doc('eeg_sitzungen/2026-11-04T2305').get()).data();
      return { ok: a.ok, d };
    });
    expect(r.ok).toBe(true);
    expect(r.d).toMatchObject({ datum: '2026-11-04', zeit: '23:05', art: 'schlaf', quelle: 'coach', dauer_min: 470 });
    expect(r.d.schlaf).toMatchObject({ aufwachtag: '2026-11-05', bett_min: 470, tief: 62, rem: 99.5, leicht: 281, wach: 28, schlaf_min: 442.5, score: 74, intensitaet: 55 });
    expect(errors).toEqual([]);
  });

  test('Export/Import: eeg_sitzungen mit Unterobjekt schlaf und config/schlaf v2 kommen unverändert zurück; v1-Dokument liest Schalter an', async ({ page }) => {
    const errors = await boot(page, { cfg: { v: 2, tief_methode: 'm3', eeg_kalibrierung: false } });
    const r = await page.evaluate(async () => {
      const s = await BL.store('');
      const before = { e: (await s.collection('eeg_sitzungen').get()).docs.map((d) => [d.id, d.data()]).sort(), c: (await s.doc('config/schlaf').get()).data() };
      const ex = await BL.backup.exportAll({});
      await BL.storeAdmin.clearAll();
      const imp = await BL.backup.importJSON(ex.json, { modus: 'ersetzen' });
      const after = { e: (await s.collection('eeg_sitzungen').get()).docs.map((d) => [d.id, d.data()]).sort(), c: (await s.doc('config/schlaf').get()).data() };
      await s.doc('config/schlaf').set({ v: 1, tief_methode: 'm4' });
      const v1 = await BL.sleepUi.config.load();
      return { before, after, ok: imp.ok, counts: ex.counts && ex.counts.eeg_sitzungen, v1 };
    });
    expect(r.ok).toBe(true);
    expect(r.counts).toBe(5);
    expect(r.after).toEqual(r.before);
    expect(r.after.c).toEqual({ v: 2, tief_methode: 'm3', eeg_kalibrierung: false });
    expect(r.v1).toEqual({ v: 2, tief_methode: 'm4', eeg_kalibrierung: true, dauer_quelle: 'geraet' });
    expect(errors).toEqual([]);
  });

  test('Abfragegrenze: viele EEG-Sitzungen (Meditationen) in 100 Tagen verdrängen die jüngste Muse-Nacht nicht', async ({ page }) => {
    /* behoben 07.11.: 'Befund Opus-EEG W2 (07.11.2026): recent(..., "eeg_sitzungen", ..., 200) ohne orderBy liefert die ältesten 200 (Sortierung nach Id); Annotation entfernen, sobald behoben' */
    const med = [];
    for (let i = 1; i <= 99; i++) for (const hm of ['07:10', '12:30', '18:45']) {
      const d = new Date(Date.UTC(2026, 10, 6, 12) - i * 86400000).toISOString().slice(0, 10);
      med.push([d + 'T' + hm.replace(':', ''), { datum: d, zeit: hm, t: Date.parse(d + 'T' + hm + ':00+01:00'), dauer_min: 15, art: 'meditation', quelle: 'mindmonitor', geraet: 'muse_s' }]);
    }
    const errors = await boot(page, { eeg: { ...EEG5, '2026-11-06': 64 }, extraEeg: med, cfg: { v: 2, tief_methode: 'm1', eeg_kalibrierung: true } });
    const r = await page.evaluate(async () => { const x = await BL.sleepUi.load(); return { q: x.last.nacht.tief_quelle, t: x.last.nacht.tief, n: Object.keys(x.eegNights).length }; });
    test.info().annotations.push({ type: 'ergebnis', description: JSON.stringify(r) });
    expect(r).toEqual({ q: 'eeg', t: 64, n: 6 });
    expect(errors).toEqual([]);
  });

  test('ohne EEG-Nächte: Ergebnis von fromData identisch zu Schalter aus und zu Rechnung ohne BL.sleepEeg (keine Regression)', async ({ page }) => {
    const errors = await boot(page, { eeg: {} });
    const r = await page.evaluate(async () => {
      const a = await BL.sleepUi.load();
      await BL.sleepUi.config.save({ eeg_kalibrierung: false });
      const b = await BL.sleepUi.load();
      const keep = BL.sleepEeg; BL.sleepEeg = undefined;
      const c = await BL.sleepUi.load();
      BL.sleepEeg = keep;
      const pick = (x) => x.alle().map((m) => ({ m: m.methode, w: m.wert, k: m.key, u: m.unsicher }));
      return { a: pick(a), b: pick(b), c: pick(c), qa: a.last.nacht.tief_quelle, qc: a.last.nacht.tief };
    });
    expect(r.a).toEqual(r.c);
    expect(r.b).toEqual(r.c);
    expect(r.qa).toBe('geraet');
    expect(errors).toEqual([]);
  });
});
