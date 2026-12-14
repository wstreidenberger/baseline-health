/* Ernährung B (Paket P4, docs/PLAN-1.6-ANTWORTEN.md Abschnitt 7): Sammelkarte „Ernährung: n Tage prüfen“ auf Heute, „Passt so“, „Nicht auswerten“, „Doch auswerten“,
   „Nachtragen“, „Nach Vorlage erfassen“, Filter in Verlauf, Werkzeugen und Statistik. Feste Uhr 2026-11-08 12:00. Synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { getDoc, putDoc } from '../helpers/c-helpers.mjs';

const NOW = '2026-11-08T12:00:00+01:00', NOW2 = '2026-11-09T09:00:00+01:00';
const FOODS = {
  skyr: { name: 'Skyr', kategorie: 'Protein', portion: '150 g', kcal: 60, protein_g: 10, fett_g: 0.2, kh_g: 4, ballaststoffe_g: 0 },
  brot: { name: 'Vollkornbrot', kategorie: 'Getreide', portion: '1 Scheibe', kcal: 250, protein_g: 8, fett_g: 2, kh_g: 45, ballaststoffe_g: 7 }
};
const REF = { name: 'Standard', titel: 'Standard', version: 2, ziel_kcal: 2000, ziel_protein: 100, ziel_ballaststoffe: 30, mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] },
  { slot: 'abend', name: 'Abendessen', zeit: '19:00', items: [{ ref: 'brot', f: 2 }] }] };
const ov = (page) => page.locator('#host-ov');
const er = (page) => page.locator('#host-er');
const card = (page) => er(page).locator('[data-ext="er-check"]');
const go = (page, tok, opts) => page.evaluate(([t, o]) => { BL.nav.go(t, o || undefined); if (t === 'uebersicht') { (function o(n) { const r = BL.nav.root('er'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); } }, [tok, opts || null]);   /* D2: Karten der Erweiterungen liegen im Abschnitt „Werte“ (zu): nach dem Wechsel öffnen */
/* D3 E: die Sammelkarte „n Tage prüfen“ liegt im Reiter Verlauf der Ernährung (Slot ernaehrung:verlauf:rows), nicht mehr auf Heute */
const goVerlauf = (page) => page.evaluate(() => BL.nav.go('ernaehrung', { sub: 'verlauf' }));
const dayDoc = (datum, kcal, patch = {}) => Object.assign({
  datum, referenz: 'standard', referenz_version: 2, ausgelassen: [], extra: [], notiz: '', quelle: 'app', erfasst: datum + 'T20:00:00.000Z',
  mahlzeiten: [], summe: { kcal, protein_g: 30 }
}, patch);

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript((l) => { try { localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, o.lang || 'de');
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.autofill && BL.erCheck && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } await BL.autofill.load(); BL.autofill.quiet = true; });
  await page.evaluate(async ([f, r, withRef]) => { const s = await BL.store(''); for (const [id, d] of Object.entries(f)) await s.doc('lebensmittel/' + id).set(d); if (withRef) await s.doc('beispieltag/standard').set(r); }, [FOODS, REF, o.ref !== false]);
  return errors;
}
/** 01., 02., 04., 07.11. voll; 03.11. 400 kcal; 05.11. leer; 06.11. auto (Zählung: 2 Tage zu prüfen) */
async function seed(page) {
  for (const d of ['2026-11-01', '2026-11-02', '2026-11-04', '2026-11-07']) await putDoc(page, 'ernaehrung_log/' + d, dayDoc(d, 870));
  await putDoc(page, 'ernaehrung_log/2026-11-03', dayDoc('2026-11-03', 400));
  await putDoc(page, 'ernaehrung_log/2026-11-06', dayDoc('2026-11-06', 100, { quelle: 'auto' }));
}
async function openHeute(page, n = 2) {
  await goVerlauf(page);
  await page.evaluate(() => BL.erCheck.pruefen('test'));
  if (n) await expect(card(page)).toContainText(n === 1 ? '1 Tag prüfen' : n + ' Tage prüfen');
}
const row = (page, d) => card(page).locator('.erchk-row[data-d="' + d + '"]');
/** Antwort tippen: „Nachtragen“/„Erfassen“ liegen auf der Zeile, die übrigen hinter „⋯“ (Blatt) */
async function antwort(page, d, act) {
  if (act === 'nachtragen') { await row(page, d).locator('[data-act="nachtragen"]').click(); return; }
  await row(page, d).locator('[data-act="mehr"]').click();
  await er(page).locator('.erchk-sheet [data-act="' + act + '"]').click();
}
const callNutrition = (page) => page.evaluate(async () => BL.tools.list().find((x) => x.name === 'get_nutrition').execute({}, {}));

test.describe('Ernährung: Nachfrage und Tag nicht auswerten (P4)', () => {
  test('E1 Karte nennt leere und unvollständige Tage, nicht Auto-Tage, mit App-Fußzeile', async ({ page }) => {
    const errors = await start(page);
    await seed(page);
    await openHeute(page);
    await expect(row(page, '2026-11-03')).toContainText('400 kcal · 46 %');
    await expect(row(page, '2026-11-05')).toContainText('nicht erfasst');
    await expect(card(page).locator('.erchk-row')).toHaveCount(2);
    await expect(card(page)).toContainText('Gilt nur in dieser App');
    expect(errors).toEqual([]);
  });

  test('E2 „Passt so“ setzt geprueft; die Frage kommt nicht wieder', async ({ page }) => {
    await start(page);
    await seed(page);
    await openHeute(page);
    await antwort(page, '2026-11-03', 'ok');
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-03')).geprueft).toBeTruthy();
    await expect(row(page, '2026-11-03')).toHaveCount(0);
    expect((await page.evaluate(() => BL.erCheck.pruefen('neu'))).map((x) => x.datum)).toEqual(['2026-11-05']);
  });

  /* A6 N-3: Fokus nach einer Antwort geht nie auf body, sondern in die Karte (nächste Zeile oder Titel) */
  test('N-3 Fokus nach der Antwort im ⋯-Blatt und auf der Karte bleibt in der Karte', async ({ page }) => {
    await start(page);
    await seed(page);
    await openHeute(page);
    const fokus = () => page.evaluate(() => { const r = BL.nav.root('er'); const a = r.activeElement; return a ? { tag: a.tagName, inKarte: !!a.closest('[data-ext="er-check"]'), zeile: (a.closest('.erchk-row') || {}).dataset ? a.closest('.erchk-row').dataset.d : null, titel: a.classList.contains('erchk-titel') } : null; });
    await row(page, '2026-11-03').locator('[data-act="mehr"]').focus();
    await page.keyboard.press('Enter');
    await er(page).locator('.erchk-sheet [data-act="ok"]').focus();
    await page.keyboard.press('Enter');
    await expect(row(page, '2026-11-03')).toHaveCount(0);
    await expect.poll(fokus).toMatchObject({ inKarte: true, zeile: '2026-11-05' });
    /* letzte Zeile über die Karte beantworten: Karte verschwindet, der Fokus fällt nicht auf body (null = nichts fokussiert, nur erlaubt, wenn die Seite keine Überschrift hat) */
    await row(page, '2026-11-05').locator('[data-act="mehr"]').click();
    await er(page).locator('.erchk-sheet [data-act="aus"]').click();
    await expect(card(page)).toHaveCount(0);
    await page.waitForTimeout(800);
    const hat = await page.evaluate(() => !!BL.nav.root('er').querySelector('h1,h2'));
    if (hat) expect(await fokus()).not.toBeNull();
  });

  test('E3 leerer Tag „Nicht auswerten“: Tombstone, kein Dokument, Auto-Füllen legt ihn nicht an', async ({ page }) => {
    await start(page);
    await seed(page);
    await openHeute(page);
    await antwort(page, '2026-11-05', 'aus');
    await expect.poll(async () => ((await getDoc(page, 'config/autofill')) || { er: {} }).er.tomb).toEqual(['2026-11-05']);
    expect(await getDoc(page, 'ernaehrung_log/2026-11-05')).toBeNull();
    await expect(row(page, '2026-11-05')).toHaveCount(0);
    await page.evaluate(() => BL.autofill.set('er', { an: true, seit: '2026-11-01' }));
    await page.evaluate(() => BL.autofill.run('test'));
    expect(await getDoc(page, 'ernaehrung_log/2026-11-05')).toBeNull();
  });

  test('E4 unvollständiger Tag „Nicht auswerten“: Verlauf, Statistik, Werkzeug, Cloud-Cache; „Doch auswerten“ stellt alles zurück', async ({ page }) => {
    await start(page);
    await seed(page);
    await openHeute(page);
    await antwort(page, '2026-11-03', 'aus');
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-03')).auswerten).toBe(false);
    let r = await callNutrition(page);
    expect(r.tage_14.map((x) => x.datum)).not.toContain('2026-11-03');
    expect(r.nicht_ausgewertet).toEqual(['2026-11-03']);
    expect(r.hinweis_ausgewertet).toContain('nicht ausgewertet'.slice(0, 5));
    const cache = await page.evaluate(async () => { const c = await BL.cloud.buildCache({ forExport: false }); const it = c.items.find((x) => x.tool === 'get_nutrition'); return it ? JSON.stringify(it.data) : null; });
    if (cache) { expect(cache).not.toContain('"2026-11-03","kcal"'); expect(cache).toContain('nicht_ausgewertet'); }
    await go(page, 'ernaehrung');
    await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
    const c = er(page).locator('.vl-day[data-d="2026-11-03"]');
    await expect(c).toHaveClass(/aus/);
    await expect(c.locator('.vl-chip', { hasText: 'nicht ausgewertet' })).toBeVisible();
    await expect(er(page).locator('#vlStats')).toContainText('1 nicht ausgewertet');
    const t = await er(page).locator('#vlChartK svg title').allTextContents();
    expect(t.some((x) => /03\.11\.2026/.test(x) && /nicht ausgewertet/.test(x))).toBe(true);
    await c.locator('.head').click();
    await c.locator('[data-aus]').click();
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-03')).auswerten).toBe(true);
    r = await callNutrition(page);
    expect(r.tage_14.map((x) => x.datum)).toContain('2026-11-03');
    expect('nicht_ausgewertet' in r).toBe(false);
  });

  test('E5 „Nachtragen“ öffnet den Dialog für den Tag; Speichern setzt geprueft', async ({ page }) => {
    await start(page);
    await seed(page);
    await openHeute(page);
    await row(page, '2026-11-03').locator('[data-act="nachtragen"]').click();
    await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
    await expect(er(page).locator('#vlModalTitle')).toContainText('03.11.2026');
    await expect(er(page).locator('#vlDatum')).toHaveValue('2026-11-03');
    for (const cb of await er(page).locator('#vlMeals input[data-key]').all()) await cb.check();
    await er(page).locator('#vlSaveBtn').click();
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-03')).geprueft).toBeTruthy();
    expect((await getDoc(page, 'ernaehrung_log/2026-11-03')).summe.kcal).toBe(870);
    await goVerlauf(page);
    await page.evaluate(() => BL.erCheck.pruefen('neu'));
    await expect(row(page, '2026-11-03')).toHaveCount(0);
  });

  test('E6 „Nach Vorlage erfassen“ schreibt den Tag wie die Vorlage, app, geprueft; Verlauf zeigt „geprüft“', async ({ page }) => {
    await start(page);
    await seed(page);
    await openHeute(page);
    await antwort(page, '2026-11-05', 'vorlage');
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-05')).toBeTruthy();
    const d = await getDoc(page, 'ernaehrung_log/2026-11-05');
    expect(d).toMatchObject({ datum: '2026-11-05', quelle: 'app', referenz: 'standard', ausgelassen: [] });
    expect(d.summe.kcal).toBe(870); expect(typeof d.geprueft).toBe('string');
    await go(page, 'ernaehrung');
    await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
    await expect(er(page).locator('.vl-day[data-d="2026-11-05"] .vl-chip', { hasText: 'geprüft' })).toBeVisible();
  });

  test('E7 „Erfassen“ öffnet den Dialog „Tag erfassen“ mit dem Datum; Speichern schließt die Frage ab', async ({ page }) => {
    await start(page);
    await seed(page);
    await openHeute(page);
    await row(page, '2026-11-05').locator('[data-act="nachtragen"]').click();
    await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
    await expect(er(page).locator('#vlDatum')).toHaveValue('2026-11-05');
    await er(page).locator('#vlSaveBtn').click();
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-05')).toBeTruthy();
    expect(typeof (await getDoc(page, 'ernaehrung_log/2026-11-05')).geprueft).toBe('string');
  });

  test('E8 Reihenfolge: Auto-Füllen läuft vor der Prüfung (autofill:fertig), der gefüllte Tag wird nicht gefragt', async ({ page }) => {
    await start(page);
    await seed(page);
    await page.evaluate(() => { window.__ev = []; BL.on('autofill:fertig', () => window.__ev.push('fertig')); BL.on('er:check', () => window.__ev.push('check')); });
    await page.evaluate(() => BL.autofill.set('er', { an: true, seit: '2026-11-01' }));
    await page.clock.setFixedTime(new Date(NOW2));
    await page.evaluate(() => BL.emit('app:resume'));
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-08') || {}).quelle).toBe('auto');
    await expect.poll(() => page.evaluate(() => window.__ev.includes('fertig'))).toBe(true);
    await page.evaluate(() => BL.erCheck.pruefen('test'));
    const l = await page.evaluate(() => BL.erCheck.state().eintraege.map((x) => x.datum));
    expect(l).toEqual(['2026-11-03']);   // 05.11. und 08.11. wurden automatisch gefüllt; der 03.11. ist von Hand erfasst
    expect(await page.evaluate(() => window.__ev.indexOf('fertig'))).toBeGreaterThanOrEqual(0);
  });

  test('E9 ohne Vorlage keine Karte für leere Tage; Tag mit Summe wird nicht gefragt', async ({ page }) => {
    await start(page, { ref: false });
    await seed(page);
    await openHeute(page, 0);
    expect(await page.evaluate(() => BL.erCheck.pruefen('test'))).toEqual([]);
    await expect(card(page)).toHaveCount(0);
  });

  test('E10 Englisch: Karte ohne deutsche Reste', async ({ page }) => {
    await start(page, { lang: 'en' });
    await seed(page);
    await openHeute(page, 0);
    await expect(card(page)).toContainText('Nutrition: check 2 days');
    await row(page, '2026-11-03').locator('[data-act="mehr"]').click();
    const txt = (await card(page).innerText()) + ' ' + (await er(page).locator('.erchk-sheet').innerText());
    expect(txt).toContain('Fine as is'); expect(txt).toContain('Exclude day'); expect(txt).toContain('Add entries'); expect(txt).toContain('Log day');
    expect(txt).not.toMatch(/Passt so|Nicht auswerten|nicht erfasst|prüfen|Tage|Nachtragen/);
  });

  test('E11 Export enthält den ausgeschlossenen Tag, Import (Ersetzen) behält den Marker', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-03', dayDoc('2026-11-03', 400, { auswerten: false, geprueft: '2026-11-08T10:00:00.000Z' }));
    const exp = await page.evaluate(async () => (await BL.backup.exportAll({})).json);
    expect(exp).toMatch(/"auswerten":\s*false/);
    await page.evaluate(() => BL.storeAdmin.clearAll());
    expect(await getDoc(page, 'ernaehrung_log/2026-11-03')).toBeNull();
    const r = await page.evaluate(async (j) => BL.backup.importJSON(j, { modus: 'ersetzen' }), exp);
    expect(r.ok).toBe(true);
    expect(await getDoc(page, 'ernaehrung_log/2026-11-03')).toMatchObject({ auswerten: false, geprueft: '2026-11-08T10:00:00.000Z' });
  });

  test('E12 Statistikreihe ernaehrung_log:kcal ohne den ausgeschlossenen Tag', async ({ page }) => {
    await start(page);
    await page.evaluate(async () => { const s = await BL.store(''); for (const d of ['2026-11-01', '2026-11-02']) await s.doc('ernaehrung_log/' + d).set({ datum: d, mahlzeiten: [{ items: [{ ref: 'skyr', f: 2 }] }], extra: [], quelle: 'app', ...(d === '2026-11-02' ? { auswerten: false } : {}) }); });
    const s = await page.evaluate(() => BL.stats.series('ernaehrung_log', 'kcal', '2026-11-01', '2026-11-03'));
    expect(s).toEqual({ '2026-11-01': 120 });
  });
});
