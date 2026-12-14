/* F5 Check-in (C3): Befinden, Symptome, Morgen-Check (pz_morgen im alten Format), Verlauf, Anpassen, Heute-Zeile, Snapshot, Coach log_wellbeing.
   Synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { getDoc, putDoc, countDocs, setMock, openCoach, grantConsent, sendText, idle, co, today } from '../helpers/c-helpers.mjs';

const TODAY = today();
const shiftDay = (n) => { const d = new Date(TODAY + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.wellbeing && BL.snapshot);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
const ci = (page) => page.locator('#host-ci');
const go = (page, tok, opts) => page.evaluate(([t, o]) => { BL.nav.go(t, o || undefined); if (t === 'uebersicht') { (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); } }, [tok, opts || null]);   /* D2: Karten der Erweiterungen liegen im Abschnitt „Werte“ (zu): nach dem Wechsel öffnen */
const scale = (page, dim, n) => ci(page).locator('.ci-scale[data-dim="' + dim + '"] .ci-s[data-v="' + n + '"]');
async function openCheckin(page) {
  await go(page, 'checkin');
  await expect(ci(page).locator('#ciWerte .ci-dim').first()).toBeVisible();
}
const save = (page, w, s, n) => page.evaluate(([a, b, c]) => BL.wellbeing.save({ werte: a, symptome: b, notiz: c }), [w || {}, s || [], n || '']);

test.describe('Check-in: Formular', () => {
  test('Bereich ist angemeldet; Standardwerte (acht Dimensionen), Symptom-Chips, Hinweis „keine ärztliche Bewertung“, Tippziele, kein Querscroll bei 320 px', async ({ page }) => {
    const errors = await start(page, { size: [320, 760] });
    await openCheckin(page);
    expect(await page.evaluate(() => BL.nav.current())).toBe('checkin');
    await expect(ci(page).locator('#ciWerte .ci-dim')).toHaveCount(8);
    await expect(ci(page).locator('#ciWerte')).toContainText('Energie');
    await expect(ci(page).locator('#ciWerte')).toContainText('Schlafgefühl');
    await expect(ci(page).locator('#ciSym [data-tag]')).toHaveCount(8);
    await expect(ci(page).locator('#ciHint')).toContainText('keine ärztliche Bewertung');
    /* Stress und Schmerzen sind invers beschriftet */
    await expect(ci(page).locator('.ci-dim', { hasText: 'Stress' })).toContainText('1 = kaum');
    await expect(ci(page).locator('.ci-dim', { hasText: 'Energie' })).toContainText('1 = schlecht');
    await ci(page).locator('#ciMorgen').evaluate((el) => { el.open = true; });
    /* Layouthöhe (offsetHeight): unabhängig von Einblend-Animationen; Chips haben ihre Tippfläche über ::after (components.css) */
    const small = await page.evaluate(() => [...BL.nav.root('ci').querySelectorAll('.ci-s, .btn, #ciSave, summary, select, input:not([type=checkbox])')].filter((e) => e.offsetWidth > 0 && e.offsetHeight < 44).map((e) => e.className + ' ' + e.offsetHeight));
    expect(small).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    /* nur ein Primärknopf */
    expect(await page.evaluate(() => [...BL.nav.root('ci').querySelectorAll('.btn.primary')].filter((b) => b.offsetWidth > 0).length)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Speichern: befinden/<heute> mit Werten, Symptom (Stärke, Detail) und Notiz; Neuladen des Formulars zeigt dieselben Angaben; erneutes Tippen entfernt eine Auswahl', async ({ page }) => {
    const errors = await start(page);
    await openCheckin(page);
    await scale(page, 'energie', 4).click();
    await scale(page, 'stress', 2).click();
    await scale(page, 'haut', 5).click();
    await expect(scale(page, 'energie', 4)).toHaveAttribute('aria-checked', 'true');
    await ci(page).locator('#ciSym [data-tag="Kopfschmerz"]').click();
    await ci(page).locator('#ciSym [data-sy="0"] [data-st="2"]').click();
    await ci(page).locator('#ciSym [data-sytext]').fill('links');
    await ci(page).locator('#ciSymNeu').fill('Kribbeln');
    await ci(page).locator('#ciSymNeu').press('Enter');
    await expect(ci(page).locator('#ciSym [data-sy]')).toHaveCount(2);
    await ci(page).locator('#ciNotiz').fill('Wenig geschlafen');
    /* Auswahl zurücknehmen: zweites Tippen auf dieselbe Zahl */
    await scale(page, 'haut', 5).click();
    await expect(scale(page, 'haut', 5)).toHaveAttribute('aria-checked', 'false');
    await ci(page).locator('#ciSave').click();
    await expect.poll(() => getDoc(page, 'befinden/' + TODAY)).toBeTruthy();
    const d = await getDoc(page, 'befinden/' + TODAY);
    expect(d.datum).toBe(TODAY);
    expect(d.werte).toEqual({ energie: 4, stress: 2 });
    expect(d.symptome).toEqual([{ tag: 'Kopfschmerz', staerke: 2, text: 'links' }, { tag: 'Kribbeln' }]);
    expect(d.notiz).toBe('Wenig geschlafen');
    expect(d.quelle).toBe('app');
    expect(typeof d.t).toBe('number');
    /* ohne Morgen-Check kein pz_morgen */
    expect(await getDoc(page, 'pz_morgen/' + TODAY)).toBeNull();
    /* Formular nach erneutem Öffnen */
    await go(page, 'uebersicht');
    await openCheckin(page);
    await expect(scale(page, 'energie', 4)).toHaveAttribute('aria-checked', 'true');
    await expect(ci(page).locator('#ciSym [data-sy]')).toHaveCount(2);
    await expect(ci(page).locator('#ciNotiz')).toHaveValue('Wenig geschlafen');
    /* leerer Wert löscht ihn im Dokument (Ersetzen-Semantik des Formulars) */
    await scale(page, 'energie', 4).click();
    await ci(page).locator('#ciSave').click();
    await expect.poll(async () => (await getDoc(page, 'befinden/' + TODAY)).werte).toEqual({ stress: 2 });
    expect(errors).toEqual([]);
  });

  test('leeres Formular wird nicht gespeichert und meldet das', async ({ page }) => {
    await start(page);
    await openCheckin(page);
    await ci(page).locator('#ciSave').click();
    await expect(ci(page).locator('#ciMsg')).toBeVisible();
    await expect(ci(page).locator('#ciMsg')).toContainText('mindestens eine Angabe');
    expect(await countDocs(page, 'befinden')).toBe(0);
  });

  test('Morgen-Check im Check-in schreibt pz_morgen im alten Format (kss, erholt, qualitaet); Schlafqualität füllt das Schlafgefühl vor; Körper-Bereich zeigt „heute gespeichert“', async ({ page }) => {
    const errors = await start(page);
    await putDoc(page, 'pz_morgen/' + shiftDay(-1), { datum: shiftDay(-1), kss: 5, erholt: 3, qualitaet: 3, t: 1 });
    await openCheckin(page);
    await ci(page).locator('#ciMorgen').evaluate((el) => { el.open = true; });
    await ci(page).locator('#ciKss').selectOption('3');
    await ci(page).locator('.ci-scale[data-mk="erholt"] .ci-s[data-v="4"]').click();
    await ci(page).locator('.ci-scale[data-mk="qualitaet"] .ci-s[data-v="5"]').click();
    await expect(scale(page, 'schlafgefuehl', 5)).toHaveAttribute('aria-checked', 'true');   /* vorbelegt */
    await ci(page).locator('#ciSave').click();
    await expect.poll(() => getDoc(page, 'pz_morgen/' + TODAY)).toBeTruthy();
    const m = await getDoc(page, 'pz_morgen/' + TODAY);
    expect(m).toMatchObject({ datum: TODAY, kss: 3, erholt: 4, qualitaet: 5 });
    expect(Object.keys(m).sort()).toEqual(['datum', 'erholt', 'kss', 'qualitaet', 't']);
    const b = await getDoc(page, 'befinden/' + TODAY);
    expect(b.werte.schlafgefuehl).toBe(5);
    /* Körper-Bereich: Zeile Check-in (Erholung) und Abgleich */
    await go(page, 'koerper', { sub: 'erholung' });
    const pz = page.locator('#host-pz');
    const row = pz.locator('[data-ext="checkin"]');
    await expect(row).toBeVisible();
    await expect(row).toContainText('eingetragen');
    await expect(pz.locator('[data-ext="morgen-abgleich"]')).toBeVisible();
    await pz.locator('[data-ext="morgen-abgleich"] [data-ext-tap]').click();
    await expect(pz.locator('#mInfo')).toContainText('heute gespeichert');
    /* der alte Morgen-Check-Eintrag im Körper-Bereich ist weg (nicht doppelt) */
    await expect(pz.locator('[data-ext="morgen-check"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Datum wechseln: „Gestern“ speichert in das Dokument von gestern; Zukunft ist gesperrt', async ({ page }) => {
    const errors = await start(page);
    await openCheckin(page);
    await ci(page).locator('#ciDatum [data-d="' + shiftDay(-1) + '"]').click();
    await expect(ci(page).locator('#ciDatum [data-d="' + shiftDay(-1) + '"]')).toHaveAttribute('aria-pressed', 'true');
    await scale(page, 'stimmung', 3).click();
    await ci(page).locator('#ciSave').click();
    await expect.poll(() => getDoc(page, 'befinden/' + shiftDay(-1))).toBeTruthy();
    expect((await getDoc(page, 'befinden/' + shiftDay(-1))).werte).toEqual({ stimmung: 3 });
    expect(await getDoc(page, 'befinden/' + TODAY)).toBeNull();
    expect(await ci(page).locator('#ciDate').getAttribute('max')).toBe(TODAY);
    expect(errors).toEqual([]);
  });

  test('Heute-Ansicht: Zeile „Check-in“ ohne und mit Eintrag (grüner Punkt nur bei Eintrag)', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'uebersicht');
    const row = page.locator('#host-ov [data-ext="checkin"]');
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row).toContainText('Check-in');
    await expect(row.locator('.row-v i')).toHaveCount(0);
    await row.locator('[data-ext-tap]').click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('checkin');
    await save(page, { energie: 3 });
    await go(page, 'uebersicht');
    await expect(page.locator('#host-ov [data-ext="checkin"] .row-v i')).toHaveCount(1);
    await expect(page.locator('#host-ov [data-ext="checkin"]')).toContainText('Heute eingetragen');
    expect(errors).toEqual([]);
  });
});

test.describe('Check-in: Anpassen und Verlauf', () => {
  test('eigene Dimension über „Check-in anpassen“: erscheint im Formular, Libido ausblenden, Symptom-Auswahl ändern, Zurücksetzen', async ({ page }) => {
    const errors = await start(page);
    await openCheckin(page);
    await ci(page).locator('#ciAnpassen').click();
    const sheet = ci(page).locator('.sheet');
    await expect(sheet).toBeVisible();
    await sheet.locator('input[data-dim="libido"]').uncheck();
    await sheet.getByLabel('Eigene Angabe hinzufügen').fill('Fokus');
    await sheet.getByLabel(/Skala umgekehrt/).check();
    await sheet.getByLabel('Symptom-Auswahl').fill('Kopfschmerz\nFokusprobleme');
    await sheet.getByRole('button', { name: 'Speichern' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(ci(page).locator('#ciWerte .ci-dim')).toHaveCount(8);          /* 8 - Libido + Fokus */
    await expect(ci(page).locator('#ciWerte')).toContainText('Fokus');
    await expect(ci(page).locator('#ciWerte')).not.toContainText('Libido');
    await expect(ci(page).locator('.ci-dim', { hasText: 'Fokus' })).toContainText('1 = kaum');
    await expect(ci(page).locator('#ciSym [data-tag]')).toHaveCount(2);
    const cfg = await getDoc(page, 'config/befinden');
    expect(cfg.dimensionen.find((x) => x.key === 'libido').aktiv).toBe(false);
    expect(cfg.dimensionen.find((x) => x.key === 'fokus')).toMatchObject({ label: 'Fokus', aktiv: true, invers: true });
    expect(cfg.tags).toEqual(['Kopfschmerz', 'Fokusprobleme']);
    /* eigene Dimension speichert */
    await scale(page, 'fokus', 4).click();
    await ci(page).locator('#ciSave').click();
    await expect.poll(async () => ((await getDoc(page, 'befinden/' + TODAY)) || {}).werte).toEqual({ fokus: 4 });
    /* Zurücksetzen: alle Dimensionen wieder an, Standard-Tags */
    await ci(page).locator('#ciAnpassen').click();
    await sheet.getByRole('button', { name: 'Auf Standard zurücksetzen' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(ci(page).locator('#ciWerte')).toContainText('Libido');
    await expect(ci(page).locator('#ciSym [data-tag]')).toHaveCount(8);
    expect(errors).toEqual([]);
  });

  test('Verlauf: Leerzustand, dann 14-Tage-Raster je Dimension (14 Spalten), 30 Tage, Mittelwerte gegen Vorwoche, Symptom-Häufigkeit', async ({ page }) => {
    const errors = await start(page, { size: [320, 760] });
    await go(page, 'checkin', { sub: 'verlauf' });
    await expect(ci(page).locator('#vlLeer')).toBeVisible();
    await expect(ci(page).locator('#vlMittel')).toBeHidden();
    /* acht Tage mit Werten: Energie 4 in den letzten 7 Tagen, 2 in der Woche davor */
    for (let i = 0; i < 4; i++) await putDoc(page, 'befinden/' + shiftDay(-i), { datum: shiftDay(-i), t: 1, werte: { energie: 4, stress: 3 }, symptome: i < 3 ? [{ tag: 'Kopfschmerz', staerke: 2 }] : [], notiz: '', quelle: 'app' });
    for (let i = 8; i < 11; i++) await putDoc(page, 'befinden/' + shiftDay(-i), { datum: shiftDay(-i), t: 1, werte: { energie: 2 }, symptome: [{ tag: 'Unruhe' }], notiz: '', quelle: 'app' });
    await expect(ci(page).locator('#vlMittel')).toBeVisible();
    await expect(ci(page).locator('#vlLeer')).toBeHidden();
    const energie = ci(page).locator('#vlSpark .vl-row', { hasText: 'Energie' });
    await expect(energie.locator('.vl-bars i')).toHaveCount(14);
    await expect(energie.locator('.vl-bars i:not(.n)')).toHaveCount(7);          /* 4 + 3 Tage mit Wert im Fenster */
    await ci(page).locator('#vlRange [data-range="30"]').click();
    await expect(energie.locator('.vl-bars i')).toHaveCount(30);
    await ci(page).locator('#vlRange [data-range="14"]').click();
    /* Mittelwerte: Energie 4,0 (4 Tage) gegen 2,0 (Woche davor: nur Tage -8 bis -10 liegen im Fenster -13 bis -7) */
    const row = ci(page).locator('#vlMittel tbody tr', { hasText: 'Energie' });
    await expect(row.locator('td').nth(1)).toContainText('4,0');
    await expect(row.locator('td').nth(2)).toContainText('2,0');
    await expect(row.locator('td').nth(3)).toContainText('+2,0');
    /* Symptome: Kopfschmerz an 3 Tagen, Unruhe an 3 Tagen */
    await expect(ci(page).locator('#vlSym')).toContainText('Kopfschmerz');
    await expect(ci(page).locator('#vlSym .vl-sym', { hasText: 'Kopfschmerz' })).toContainText('3 Tage');
    /* Eintrag öffnen springt ins Formular dieses Tages */
    await ci(page).locator('#vlTage [data-open="' + shiftDay(-1) + '"]').click();
    await expect(ci(page).locator('#ciDatum [data-d="' + shiftDay(-1) + '"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(scale(page, 'energie', 4)).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe('Check-in: Funktionen (Coach-Vertrag) und Snapshot', () => {
  test('save() mergt in das Tagesdokument (vorhandene Werte und Symptome bleiben), null löscht, Fehler mit Code', async ({ page }) => {
    await start(page);
    await save(page, { energie: 3, stress: 4 }, [{ tag: 'Kopfschmerz', staerke: 1 }], 'Morgens');
    const r = await page.evaluate(() => BL.wellbeing.save({ werte: { energie: 5, haut: 2 }, symptome: [{ tag: 'kopfschmerz', staerke: 3 }, { tag: 'Müdigkeit' }], notiz: 'Abends', quelle: 'coach' }));
    expect(r.pfad).toBe('befinden/' + TODAY);
    const d = await getDoc(page, 'befinden/' + TODAY);
    expect(d.werte).toEqual({ energie: 5, stress: 4, haut: 2 });
    expect(d.symptome).toEqual([{ tag: 'Kopfschmerz', staerke: 3 }, { tag: 'Müdigkeit' }]);
    expect(d.notiz).toBe('Morgens · Abends');
    await page.evaluate(() => BL.wellbeing.save({ werte: { stress: null } }));
    expect((await getDoc(page, 'befinden/' + TODAY)).werte).toEqual({ energie: 5, haut: 2 });
    /* Morgen-Check über save(): schreibt pz_morgen, mergt dort ebenfalls */
    await page.evaluate(() => BL.wellbeing.save({ morgen: { kss: 4 } }));
    await page.evaluate(() => BL.wellbeing.save({ morgen: { erholt: 3 } }));
    expect(await getDoc(page, 'pz_morgen/' + TODAY)).toMatchObject({ datum: TODAY, kss: 4, erholt: 3 });
    expect(await page.evaluate(() => BL.wellbeing.paths({ morgen: { kss: 2 } }))).toEqual(['befinden/' + TODAY, 'pz_morgen/' + TODAY]);
    const err = (o) => page.evaluate(async (x) => { try { await BL.wellbeing.save(x); return 'kein Fehler'; } catch (e) { return e.code + ':' + e.message; } }, o);
    expect(await err({ werte: { energie: 6 } })).toMatch(/^invalid_argument:/);
    expect(await err({ werte: { energie: 2.5 } })).toMatch(/^invalid_argument:/);
    expect(await err({ werte: { gibtesnicht: 3 } })).toMatch(/^invalid_argument:.*energie/);
    expect(await err({ symptome: [{ tag: 'x', staerke: 4 }] })).toMatch(/^invalid_argument:/);
    expect(await err({ morgen: { kss: 10 } })).toMatch(/^invalid_argument:/);
    expect(await err({ datum: shiftDay(1), werte: { energie: 3 } })).toMatch(/^invalid_argument:/);
    expect(await err({ datum: '2026-13-40' })).toMatch(/^invalid_argument:/);
  });

  test('Snapshot: befinden {heute, n7, mittel7}; Energie-Mittel <= 2,5 aus mindestens 4 Einträgen erzeugt ein Signal', async ({ page }) => {
    await start(page);
    let s = await page.evaluate(() => BL.snapshot.compute());
    expect(s.befinden).toMatchObject({ heute: false, n7: 0, mittel7: {} });
    expect(s.quellen.bf).toBeUndefined();
    for (let i = 0; i < 3; i++) await putDoc(page, 'befinden/' + shiftDay(-i), { datum: shiftDay(-i), t: 1, werte: { energie: 2 }, symptome: [], notiz: '', quelle: 'app' });
    s = await page.evaluate(() => BL.snapshot.compute());
    expect(s.befinden).toMatchObject({ heute: true, n7: 3, mittel7: { energie: 2 } });
    expect(s.quellen.bf).toBeTruthy();
    expect(s.signale.filter((x) => /Energie/.test(x.titel + x.text))).toHaveLength(0);     /* erst ab vier Einträgen */
    await putDoc(page, 'befinden/' + shiftDay(-3), { datum: shiftDay(-3), t: 1, werte: { energie: 3 }, symptome: [], notiz: '', quelle: 'app' });
    s = await page.evaluate(() => BL.snapshot.compute());
    expect(s.befinden.mittel7.energie).toBe(2.3);
    const sig = s.signale.filter((x) => /Energie/.test(x.titel + x.text));
    expect(sig).toHaveLength(1);
    expect(sig[0].sev).toBe('warn');
    expect(sig[0].quelle).toBeTruthy();
    expect(JSON.stringify(sig[0])).not.toMatch(/Diagnose|Depression|krank/i);
  });

  test('Coach log_wellbeing: mergt in das Tagesdokument (vorhandene Werte bleiben), quelle coach, Rückgängig stellt den Stand davor her', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await save(page, { energie: 3, stress: 4 });
    await grantConsent(page);
    await setMock(page, [{ toolCalls: [{ name: 'log_wellbeing', input: { werte: { energie: 5, haut: 2 }, symptome: [{ tag: 'Kopfschmerz', staerke: 1 }], morgen: { kss: 4, qualitaet: 4 } } }] }, 'Eingetragen.']);
    await openCoach(page);
    await sendText(page, 'Heute: Energie 5, Haut 2, leichter Kopfschmerz, Schlaf 4, KSS 4.');
    await idle(page);
    let d = await getDoc(page, 'befinden/' + TODAY);
    expect(d.werte).toEqual({ energie: 5, stress: 4, haut: 2, schlafgefuehl: 4 });
    expect(d.symptome).toEqual([{ tag: 'Kopfschmerz', staerke: 1 }]);
    expect(d.quelle).toBe('coach');          /* letzter Schreiber */
    expect(await getDoc(page, 'pz_morgen/' + TODAY)).toMatchObject({ kss: 4, qualitaet: 4 });
    const card = co(page).locator('.prop');
    await expect(card).toHaveAttribute('data-status', 'eingetragen');
    await card.locator('[data-act="undo"]').click();
    await expect.poll(async () => (await getDoc(page, 'befinden/' + TODAY)).werte).toEqual({ energie: 3, stress: 4 });
    await expect.poll(() => getDoc(page, 'pz_morgen/' + TODAY)).toBeNull();
    expect(errors).toEqual([]);
  });
});
