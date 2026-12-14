/* F3 Injektions-Log (C3): Rotationsvorschlag, Dosisabweichung -> pz_dosis, Bezug Blutabnahme (sinceLast), Supplements-Segment „Injektionen“, Coach log_injection.
   Synthetische Daten (erfundene Präparate), kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { getDoc, putDoc, countDocs, setMock, openCoach, grantConsent, sendText, idle, co, today } from '../helpers/c-helpers.mjs';

const TODAY = today();
const shiftDay = (n) => { const d = new Date(TODAY + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const SITES = ['Bauch links', 'Bauch rechts', 'Oberschenkel links', 'Oberschenkel rechts', 'Gesäß links', 'Gesäß rechts'];

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.injections);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
const inj = (page, o) => page.evaluate((x) => BL.injections.log(x), o);
const sp = (page) => page.locator('#host-sp');

test.describe('Injektions-Log: Funktionen', () => {
  test('Rotationsvorschlag: nächste Stelle der Standardliste nach der zuletzt benutzten, mit Umlauf; Präparate rotieren getrennt', async ({ page }) => {
    const errors = await start(page);
    const sites = [];
    for (let i = 0; i < 7; i++) {
      const r = await inj(page, { praeparat: 'Depot A', dosis_text: '1 ml', datum: shiftDay(-20 + i), zeit: '08:00' });
      sites.push(r.stelle);
      expect(r.stelle_vorgeschlagen).toBe(true);
    }
    expect(sites).toEqual([...SITES, SITES[0]]);
    expect(await page.evaluate(() => BL.injections.suggestSite('Depot A'))).toBe(SITES[1]);
    /* anderes Präparat beginnt von vorn */
    const b = await inj(page, { praeparat: 'Depot B', dosis_text: '2 ml', datum: shiftDay(-5), zeit: '09:00' });
    expect(b.stelle).toBe(SITES[0]);
    /* eigene Wahl überschreibt den Vorschlag; danach geht die Rotation von dort weiter */
    const c = await inj(page, { praeparat: 'Depot B', dosis_text: '2 ml', datum: shiftDay(-4), zeit: '09:00', stelle: 'Gesäß rechts' });
    expect(c).toMatchObject({ stelle: 'Gesäß rechts', stelle_vorgeschlagen: false });
    expect(await page.evaluate(() => BL.injections.suggestSite('Depot B'))).toBe(SITES[0]);
    /* Dokumentformat */
    const doc = await getDoc(page, c.pfad);
    expect(doc).toMatchObject({ datum: shiftDay(-4), zeit: '09:00', praeparat: 'Depot B', dosis_text: '2 ml', dosis_mg: null, stelle: 'Gesäß rechts', quelle: 'app' });
    expect(typeof doc.t).toBe('number');
    expect(c.pfad).toBe('injektionen/' + shiftDay(-4) + '_0900_depot_b');
    expect(errors).toEqual([]);
  });

  test('Rotation mit eigener Stellenliste des Präparats (config/injektion); dosis_mg wird zu Text', async ({ page }) => {
    await start(page);
    await page.evaluate(() => BL.injections.saveConfig({ praeparate: [{ name: 'Depot C', dosis_standard_text: '0,5 ml', intervall_tage: 7, stellen: ['Links', 'Rechts'], relevant_fuer_blut: true }] }));
    const a = await inj(page, { praeparat: 'depot c', datum: shiftDay(-10), zeit: '07:00', dosis_mg: 125.5 });
    expect(a.doc).toMatchObject({ praeparat: 'Depot C', dosis_mg: 125.5, dosis_text: '125.5 mg', stelle: 'Links' });
    const b = await inj(page, { praeparat: 'Depot C', datum: shiftDay(-3), zeit: '07:00' });
    expect(b.doc.stelle).toBe('Rechts');
    expect(b.doc.dosis_text).toBe('0,5 ml');   /* Standarddosis aus der Konfiguration */
    expect((await inj(page, { praeparat: 'Depot C', datum: shiftDay(-1), zeit: '07:00' })).doc.stelle).toBe('Links');
    const err = async (o) => page.evaluate(async (x) => { try { await BL.injections.log(x); return 'kein Fehler'; } catch (e) { return e.code + ':' + e.message; } }, o);
    expect(await err({ praeparat: '' })).toMatch(/^invalid_argument:/);
    expect(await err({ praeparat: 'X', zeit: '25:00' })).toMatch(/^invalid_argument:/);
    expect(await err({ praeparat: 'X', datum: '2099-01-01' })).toMatch(/^invalid_argument:/);
    expect(await err({ praeparat: 'X', dosis_mg: -4 })).toMatch(/^invalid_argument:/);
  });

  test('Dosisabweichung zur letzten Injektion desselben Präparats legt pz_dosis im Format des Körper-Bereichs an; gleiche Dosis nicht', async ({ page }) => {
    await start(page);
    const a = await inj(page, { praeparat: 'TestMittel', dosis_text: '250 mg', datum: shiftDay(-14), zeit: '08:00' });
    expect(a.dosis_geaendert).toBe(false);
    expect(a.pfade).toEqual(['injektionen/' + shiftDay(-14) + '_0800_testmittel']);
    const b = await inj(page, { praeparat: 'TestMittel', dosis_text: '250 mg', datum: shiftDay(-7), zeit: '08:00' });
    expect(b.dosis_geaendert).toBe(false);
    expect(await countDocs(page, 'pz_dosis')).toBe(0);
    /* paths() nennt vorab, was geschrieben wird (für „Rückgängig“ des Coach-Eintrags) */
    const pre = await page.evaluate((d) => BL.injections.paths({ praeparat: 'TestMittel', dosis_text: '300 mg', datum: d, zeit: '08:00' }), shiftDay(-1));
    expect(pre).toEqual(['injektionen/' + shiftDay(-1) + '_0800_testmittel', 'pz_dosis/' + shiftDay(-1) + '_TestMittel']);
    const c = await inj(page, { praeparat: 'TestMittel', dosis_text: '300 mg', datum: shiftDay(-1), zeit: '08:00' });
    expect(c.dosis_geaendert).toBe(true);
    expect(c.pfade).toEqual(pre);
    const d = await getDoc(page, 'pz_dosis/' + shiftDay(-1) + '_TestMittel');
    expect(d).toMatchObject({ id: shiftDay(-1) + '_TestMittel', datum: shiftDay(-1), mittel: 'TestMittel', dosis: '300 mg', notiz: 'aus Injektions-Log' });
    expect(typeof d.t).toBe('number');
    /* ein anderes Präparat gilt nicht als Abweichung */
    const e = await inj(page, { praeparat: 'AndererStoff', dosis_text: '5 ml', datum: shiftDay(-1), zeit: '09:00' });
    expect(e.dosis_geaendert).toBe(false);
    expect(await countDocs(page, 'pz_dosis')).toBe(1);
  });

  test('sinceLast: Spitze bis 24 Std., Tal ab 75 % des eingestellten Abstands, sonst Mitte; ohne Injektion davor null; nicht markierte Präparate zählen nicht', async ({ page }) => {
    await start(page);
    await page.evaluate(() => BL.injections.saveConfig({ praeparate: [
      { name: 'Depot', dosis_standard_text: '1 ml', intervall_tage: 7, stellen: [], relevant_fuer_blut: true },
      { name: 'Anderes', dosis_standard_text: '1 ml', intervall_tage: 7, stellen: [], relevant_fuer_blut: false }] }));
    await inj(page, { praeparat: 'Depot', datum: '2026-10-01', zeit: '08:00' });
    await inj(page, { praeparat: 'Anderes', datum: '2026-10-05', zeit: '08:00' });
    const s = (datum, zeit) => page.evaluate(([d, z]) => BL.injections.sinceLast(d, z), [datum, zeit]);
    const r1 = await s('2026-10-01', '20:00');
    expect(r1).toMatchObject({ praeparat: 'Depot', stunden: 12, lage: 'spitze', intervall_tage: 7, ca: false });
    expect((await s('2026-10-02', '07:00')).lage).toBe('spitze');          /* 23 Std. */
    expect((await s('2026-10-02', '08:00')).lage).toBe('spitze');          /* genau 24 Std. */
    expect((await s('2026-10-02', '09:00')).lage).toBe('mitte');           /* 25 Std. */
    expect((await s('2026-10-06', '08:00')).lage).toBe('mitte');           /* 120 Std. < 126 Std. (75 % von 7 Tagen) */
    expect((await s('2026-10-06', '14:00')).lage).toBe('tal');             /* 126 Std. */
    const tal = await s('2026-10-08', '07:00');
    expect(tal).toMatchObject({ lage: 'tal', stunden: 167, datum: '2026-10-01' });
    /* ohne Uhrzeit: 12:00 angenommen, als ungefähr gekennzeichnet */
    expect(await s('2026-10-03', undefined)).toMatchObject({ ca: true, stunden: 52 });
    /* vor der ersten Injektion */
    expect(await s('2026-09-30', '10:00')).toBeNull();
    expect(await s('kein-datum', '10:00')).toBeNull();
    /* die Einordnung nennt die Grundlage, keine Bewertung */
    const txt = await page.evaluate(async () => BL.injections.lageText(await BL.injections.sinceLast('2026-10-08', '07:00')));
    expect(txt).toContain('Depot');
    expect(txt).toContain('Tal');
  });

  test('Fälligkeit nach eigenem Abstand (letzte Injektion plus Abstand)', async ({ page }) => {
    await start(page);
    await page.evaluate(() => BL.injections.saveConfig({ praeparate: [{ name: 'Depot', dosis_standard_text: '1 ml', intervall_tage: 7, stellen: [], relevant_fuer_blut: true }] }));
    await inj(page, { praeparat: 'Depot', datum: shiftDay(-3), zeit: '08:00' });
    const due = await page.evaluate(() => BL.injections.nextDue());
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ praeparat: 'Depot', datum: shiftDay(4), in_tagen: 4, ueberfaellig: false });
    await inj(page, { praeparat: 'Depot', datum: shiftDay(-10), zeit: '08:00' });   /* ältere ändert die Fälligkeit nicht */
    expect((await page.evaluate(() => BL.injections.nextDue()))[0].in_tagen).toBe(4);
  });
});

test.describe('Injektions-Log: Supplements -> Injektionen', () => {
  test('leer: Hinweis und Knopf; Formular legt Präparat an, Stelle ist vorgeschlagen, Liste, Rotation im Kopf, Löschen; Tippziele und 320 px', async ({ page }) => {
    const errors = await start(page, { size: [320, 760] });
    await page.evaluate(() => BL.nav.go('supplements', { sub: 'injektionen' }));
    const panel = sp(page).locator('[data-panel="injektionen"]');
    await expect(panel.locator('#injHero')).toContainText('Noch keine Injektion erfasst');
    await expect(panel.locator('[data-inj-neu]')).toBeVisible();
    /* Formular: neues Präparat */
    await panel.locator('[data-inj-neu]').click();
    const sheet = sp(page).locator('.sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel('Name des neuen Präparats')).toBeVisible();
    await sheet.getByLabel('Name des neuen Präparats').fill('Testdepot');
    await sheet.getByLabel('Dosis', { exact: true }).fill('1 ml');
    await sheet.getByLabel('Abstand in Tagen').fill('7');
    await expect(sheet.locator('[data-site][aria-pressed="true"]')).toHaveText(/Bauch links/);
    await sheet.getByLabel('Datum').fill(shiftDay(-2));
    await sheet.getByLabel('Uhrzeit').fill('08:30');
    await sheet.getByRole('button', { name: 'Speichern' }).click();
    await expect(sheet).toHaveCount(0);
    await expect.poll(() => getDoc(page, 'injektionen/' + shiftDay(-2) + '_0830_testdepot')).toBeTruthy();
    const d = await getDoc(page, 'injektionen/' + shiftDay(-2) + '_0830_testdepot');
    expect(d).toMatchObject({ praeparat: 'Testdepot', dosis_text: '1 ml', stelle: 'Bauch links', zeit: '08:30', quelle: 'app' });
    const cfg = await getDoc(page, 'config/injektion');
    expect(cfg.praeparate[0]).toMatchObject({ name: 'Testdepot', intervall_tage: 7, relevant_fuer_blut: true });
    /* Kopf: letzte Injektion, nächste Stelle laut Rotation, Fälligkeit */
    const hero = panel.locator('#injHero');
    await expect(hero).toContainText('Testdepot');
    await expect(hero).toContainText('Bauch links');
    await expect(hero.locator('.inj-next b')).toHaveText('Bauch rechts');
    await expect(hero).toContainText('Dein eingestellter Abstand');
    await expect(panel.locator('#injSay')).toHaveText(/^Zuletzt vor /);   /* D3 S: Satz statt des Leertexts #injLeer */
    await expect(panel.locator('#injPrep')).toContainText('Testdepot');
    await expect(panel.locator('#injPrep')).toContainText('alle 7 Tage');
    await expect(panel.locator('#injListe [data-inj]')).toHaveCount(1);
    await panel.locator('#injListe > summary').click();   /* D3 S: „Verlauf“ ist eine Faltzeile, erst öffnen */
    /* zweite Injektion: Vorschlag vorbelegt, Dosis aus Standard */
    await panel.locator('[data-inj-neu]').click();
    await expect(sheet.locator('[data-site][aria-pressed="true"]')).toHaveText(/Bauch rechts/);
    await expect(sheet.getByLabel('Dosis', { exact: true })).toHaveValue('1 ml');
    /* anderes Chip wählen: Gesäß links */
    await sheet.locator('[data-site]', { hasText: 'Gesäß links' }).click();
    await sheet.getByRole('button', { name: 'Speichern' }).click();
    await expect(panel.locator('#injListe [data-inj]')).toHaveCount(2);
    const rows = await panel.locator('#injListe [data-inj]').allInnerTexts();
    expect(rows[0]).toContain('Gesäß links');
    await expect(hero.locator('.inj-next b')).toHaveText('Gesäß rechts');
    /* Tippziele und Querscroll */
    const small = await page.evaluate(() => [...BL.nav.root('sp').querySelectorAll('[data-panel="injektionen"] button')].filter((e) => e.offsetWidth > 0 && e.getBoundingClientRect().height < 44).map((e) => e.className + ' ' + e.getBoundingClientRect().height));
    expect(small).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    /* Löschen (zweistufig) */
    await panel.locator('#injListe [data-inj]').first().click();
    const del = sp(page).locator('.sheet [data-del]');
    await del.click();
    await expect(del).toContainText('Wirklich');
    await del.click();
    await expect(panel.locator('#injListe [data-inj]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('Präparat einrichten (Abstand, Stellen, Blutbezug) und „+“-Einträge in Supplements und Körper', async ({ page }) => {
    const errors = await start(page);
    await inj(page, { praeparat: 'Depot', dosis_text: '1 ml', datum: shiftDay(-1), zeit: '08:00' });
    await page.evaluate(() => BL.nav.go('supplements', { sub: 'injektionen' }));
    const panel = sp(page).locator('[data-panel="injektionen"]');
    await panel.locator('#injPrep > summary').click();   /* D3 S: „Präparate“ ist eine Faltzeile, erst öffnen */
    await panel.locator('[data-prep="Depot"]').click();
    const sheet = sp(page).locator('.sheet');
    await sheet.getByLabel('Abstand in Tagen (eigene Angabe)').fill('10');
    await sheet.getByLabel('Stellen (eine pro Zeile, in Rotationsreihenfolge)').fill('Links\nRechts');
    await sheet.getByLabel('Bei Blutabnahmen den Abstand zur letzten Injektion anzeigen').check();
    await sheet.getByRole('button', { name: 'Speichern' }).click();
    await expect.poll(async () => (await getDoc(page, 'config/injektion') || { praeparate: [] }).praeparate[0]).toMatchObject({ name: 'Depot', intervall_tage: 10, stellen: ['Links', 'Rechts'], relevant_fuer_blut: true });
    /* Rotation nutzt jetzt die eigene Liste: letzte Stelle war „Bauch links“ (nicht in der Liste) -> erste */
    expect(await page.evaluate(() => BL.injections.suggestSite('Depot'))).toBe('Links');
    const slots = await page.evaluate(() => ({ sp: BL.ui.ext.list('supplements:plus').map((e) => e.id), kp: BL.ui.ext.list('koerper:plus').map((e) => e.id) }));
    expect(slots.sp).toContain('injektion');
    expect(slots.kp).not.toContain('injektion');   /* 1.9: Körper-„+“ führt keine Injektion mehr */
    expect(errors).toEqual([]);
  });
});

test.describe('Injektions-Log: Coach', () => {
  test('log_injection: trägt mit Rotationsvorschlag ein (quelle coach), Karte „Eingetragen“; Rückgängig entfernt Injektion und pz_dosis', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await inj(page, { praeparat: 'Depot', dosis_text: '250 mg', datum: shiftDay(-7), zeit: '08:00', stelle: 'Bauch rechts' });
    await grantConsent(page);
    await setMock(page, [{ toolCalls: [{ name: 'log_injection', input: { praeparat: 'Depot', dosis_text: '300 mg', zeit: '08:15' } }] }, 'Eingetragen.']);
    await openCoach(page);
    await sendText(page, 'Heute 300 mg gespritzt.');
    await idle(page);
    const id = 'injektionen/' + TODAY + '_0815_depot';
    const d = await getDoc(page, id);
    expect(d).toMatchObject({ praeparat: 'Depot', dosis_text: '300 mg', stelle: 'Oberschenkel links', quelle: 'coach', zeit: '08:15' });
    expect(await getDoc(page, 'pz_dosis/' + TODAY + '_Depot')).toBeTruthy();
    const card = co(page).locator('.prop');
    await expect(card).toHaveAttribute('data-status', 'eingetragen');
    expect(await page.evaluate(() => window.__reqs[1].last)).toContain('Rotationsvorschlag');
    await card.locator('[data-act="undo"]').click();
    await expect.poll(() => getDoc(page, id)).toBeNull();
    await expect.poll(() => getDoc(page, 'pz_dosis/' + TODAY + '_Depot')).toBeNull();
    expect(await getDoc(page, 'injektionen/' + shiftDay(-7) + '_0800_depot')).toBeTruthy();
    expect(errors).toEqual([]);
  });
});
