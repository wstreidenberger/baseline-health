/* F2 Experimente und Zusammenhänge (C5): Anlegen, Auswertung mit Beispieldaten, zu wenig Daten, Störfaktoren, Beenden, Explorer mit Mehrfachtest-Hinweis,
   Coach-Vorschlag. Synthetische Daten aus test/fixtures/export-sample.json (Gerätedaten 2026-07-06 bis 2026-11-02), Uhr fest auf den 2. November 2026. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';
import { grantConsent, ask, co, getDoc, countDocs, setMock } from '../helpers/c-helpers.mjs';

const ex = (page) => page.locator('#host-ex');
const sheet = (page) => ex(page).locator('.sheet');

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date('2026-11-02T10:00:00+01:00'));
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.experiments && BL.stats);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  if (o.fixture) await loadFixture(page);
  await page.waitForFunction(() => window.BL && BL.experiments && BL.store);
  return errors;
}
const open = async (page, opts) => {
  await page.evaluate((o) => BL.nav.go('experimente', o || undefined), opts || null);
  await expect(ex(page).locator('#exTabE')).toBeVisible();
};

/** Experiment über das Formular anlegen */
async function create(page, o) {
  await ex(page).locator('#exNeu').click();
  await expect(sheet(page)).toBeVisible();
  if (o.titel != null) await sheet(page).locator('#exfT').fill(o.titel);
  if (o.intervention != null) await sheet(page).locator('#exfI').fill(o.intervention);
  if (o.start) await sheet(page).locator('#exfS').fill(o.start);
  if (o.ende) await sheet(page).locator('#exfE').fill(o.ende);
  for (const z of o.ziele || []) await sheet(page).locator('[data-z="' + z + '"]').click();
  await sheet(page).locator('#exfSave').click();
}

test.describe('Experimente: Anlegen und Auswerten', () => {
  test('Bereich ist angemeldet, leerer Zustand mit Hinweis; Pflichtangaben werden verständlich gemeldet', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await open(page);
    expect(await page.evaluate(() => BL.nav.current())).toBe('experimente');
    await expect(ex(page).locator('#exTabE')).toHaveAttribute('aria-pressed', 'true');
    await expect(ex(page).locator('#exLeer')).toContainText('Noch kein Experiment');
    await expect(ex(page).locator('#exHint')).toContainText('beweist keine Wirkung');
    /* ohne Titel */
    await create(page, { titel: '', start: '2026-09-20', ziele: ['hc_tage:Ruhepuls'] });
    await expect(sheet(page).locator('#exfM')).toContainText('Titel');
    /* ohne Zielgröße */
    await sheet(page).locator('#exfT').fill('Test');
    await sheet(page).locator('[data-z="hc_tage:Ruhepuls"]').click();
    await sheet(page).locator('#exfSave').click();
    await expect(sheet(page).locator('#exfM')).toContainText('Zielgröße');
    expect(await countDocs(page, 'experimente')).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Anlegen mit Ruhepuls: Detail zeigt Diagramm mit zwei Zeiträumen, Ergebniszeile mit Intervall und n 14/36, den Hinweis „keine Ursache“; gespeichertes Dokument stimmt', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await open(page);
    await create(page, { titel: 'Magnesium abends', intervention: 'Magnesium vor dem Schlafen', start: '2026-09-20', ende: '2026-10-25', ziele: ['hc_tage:Ruhepuls', 'hc_tage:HRV'] });
    await expect(sheet(page).locator('.ex-det')).toBeVisible();
    await expect(sheet(page).locator('.ex-res')).toHaveCount(2);
    const res = sheet(page).locator('.ex-res[data-ziel="hc_tage:Ruhepuls"]');
    await expect(res.locator('svg.ex-ch')).toBeVisible();
    expect(await res.locator('svg.ex-ch circle').count()).toBe(14 + 36);
    expect(await res.locator('svg.ex-ch circle.pb').count()).toBe(14);
    await expect(res.locator('.ex-line')).toContainText(/Ruhepuls [+-]?\d+(,\d+)? bpm \(95-%-Intervall [+-]?\d+(,\d+)? bis [+-]?\d+(,\d+)?\), Tage mit Werten 14\/36/);
    await expect(res.locator('.small')).toContainText('Effektgröße');
    await expect(sheet(page).locator('.note').first()).toContainText('keine Ursache');
    /* kein Bewertungswort in der Auswertung */
    expect(await sheet(page).innerText()).not.toMatch(/Diagnose|Therapie|krank|signifikant|bewiesen/i);
    const id = await page.evaluate(async () => (await BL.experiments.list())[0].id);
    const doc = await getDoc(page, 'experimente/' + id);
    expect(doc).toMatchObject({ titel: 'Magnesium abends', start: '2026-09-20', ende: '2026-10-25', baseline_tage: 14, status: 'laeuft', quelle: 'app', stoerfaktoren: [], auswertung: null });
    expect(doc.zielgroessen.map((z) => z.key)).toEqual(['Ruhepuls', 'HRV']);
    /* Liste */
    await sheet(page).locator('[data-sheet-close]').click();
    await expect(ex(page).locator('#exRows .row')).toHaveCount(1);
    await expect(ex(page).locator('#exRows .row')).toContainText('Magnesium abends');
    await expect(ex(page).locator('#exRows .row')).toContainText('2 Zielgrößen');
    expect(errors).toEqual([]);
  });

  test('Störfaktor: drei Tage (Tag, davor, danach) fallen aus der Auswertung; Entfernen stellt n wieder her', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await open(page);
    await create(page, { titel: 'Kaltdusche', intervention: 'Morgens kalt duschen', start: '2026-09-20', ende: '2026-10-25', ziele: ['hc_tage:Ruhepuls'] });
    const line = sheet(page).locator('.ex-res[data-ziel="hc_tage:Ruhepuls"] .ex-line');
    await expect(line).toContainText('14/36');
    await sheet(page).locator('#exsD').fill('2026-10-05');
    await sheet(page).locator('#exsA').selectOption('reise');
    await sheet(page).locator('#exsN').fill('Wochenende weg');
    await sheet(page).locator('#exsAdd').click();
    await expect(line).toContainText('14/33');
    await expect(sheet(page).locator('#exSf li')).toHaveCount(1);
    await expect(sheet(page).locator('#exSf li')).toContainText('Reise');
    await expect(sheet(page)).toContainText('Ausgeschlossene Tage in den beiden Zeiträumen: 3');
    const id = await page.evaluate(async () => (await BL.experiments.list())[0].id);
    expect((await getDoc(page, 'experimente/' + id)).stoerfaktoren).toEqual([{ datum: '2026-10-05', art: 'reise', notiz: 'Wochenende weg' }]);
    /* ohne Datum: Meldung statt Speichern */
    await sheet(page).locator('#exsD').fill('');
    await sheet(page).locator('#exsAdd').click();
    await expect(sheet(page).locator('#exdM')).toContainText('Datum');
    await sheet(page).locator('[data-sfdel="0"]').click();
    await expect(line).toContainText('14/36');
    expect(errors).toEqual([]);
  });

  test('Zu wenig Daten: weniger als 7 Werte im Vergleichszeitraum zeigt den Hinweis und kein Ergebnis', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await open(page);
    /* Gerätedaten beginnen am 6. Juli: vor dem 10. Juli liegen nur 4 Tage */
    await create(page, { titel: 'Früher Start', intervention: 'Test', start: '2026-07-10', ende: '2026-07-31', ziele: ['hc_tage:Ruhepuls'] });
    const res = sheet(page).locator('.ex-res[data-ziel="hc_tage:Ruhepuls"]');
    await expect(res.locator('.ex-zw')).toContainText('Zu wenig Daten');
    await expect(res.locator('.ex-zw')).toContainText('4/22');
    await expect(res.locator('.ex-line')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Beenden und auswerten: Status „Beendet“, Ende und gespeicherte Auswertung im Dokument; Bearbeiten behält Störfaktoren; Löschen braucht zwei Tipps', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await open(page);
    await create(page, { titel: 'Zone 2', intervention: 'Zwei Einheiten pro Woche', start: '2026-09-20', ziele: ['hc_tage:Ruhepuls'] });
    await sheet(page).locator('#exsD').fill('2026-10-05');
    await sheet(page).locator('#exsAdd').click();
    await expect(sheet(page).locator('#exSf li')).toHaveCount(1);
    await sheet(page).locator('#exFin').click();
    await expect(sheet(page).locator('.ex-meta .pill')).toContainText('Beendet');
    const id = await page.evaluate(async () => (await BL.experiments.list())[0].id);
    const doc = await getDoc(page, 'experimente/' + id);
    expect(doc.status).toBe('beendet');
    expect(doc.ende).toBe('2026-11-02');
    expect(doc.auswertung.ergebnisse[0]).toMatchObject({ key: 'Ruhepuls', n_vor: 14 });
    expect(doc.auswertung.ergebnisse[0].reihe).toBeUndefined();
    /* Bearbeiten */
    await sheet(page).locator('#exEdit').click();
    await expect(sheet(page).last().locator('#exfT')).toHaveValue('Zone 2');
    await sheet(page).last().locator('#exfT').fill('Zone 2 am Morgen');
    await sheet(page).last().locator('#exfSave').click();
    await expect.poll(async () => (await getDoc(page, 'experimente/' + id)).titel).toBe('Zone 2 am Morgen');
    const doc2 = await getDoc(page, 'experimente/' + id);
    expect(doc2.stoerfaktoren).toHaveLength(1);
    expect(doc2.status).toBe('beendet');
    expect(doc2.auswertung).toBeTruthy();
    /* Löschen */
    await expect(sheet(page).locator('#exDel')).toBeVisible();
    await sheet(page).locator('#exDel').click();
    expect(await getDoc(page, 'experimente/' + id)).not.toBeNull();
    await sheet(page).locator('#exDel').click();
    await expect.poll(() => getDoc(page, 'experimente/' + id)).toBeNull();
    await expect(ex(page).locator('#exLeer')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('Zusammenhänge', () => {
  test('Explorer: Rangkorrelation mit Streudiagramm; nach dem dritten verschiedenen Vergleich erscheint der Hinweis zum Mehrfachtest', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await open(page, { tab: 'zusammenhaenge' });
    await expect(ex(page).locator('#exTabZ')).toHaveAttribute('aria-pressed', 'true');
    await expect(ex(page).locator('#exHint')).toContainText('keine Ursache');
    await ex(page).locator('#exTage [data-tage="90"]').click();
    const paar = async (x, y) => {
      await ex(page).locator('#exX').selectOption(x);
      await ex(page).locator('#exY').selectOption(y);
      await ex(page).locator('#exVgl').click();
    };
    await paar('hc_tage:Ruhepuls', 'hc_tage:HRV');
    await expect(ex(page).locator('#exRho')).toContainText(/Rangkorrelation \(Spearman\) -?\d,\d\d/);
    await expect(ex(page).locator('#exErg')).toContainText(/Auf Basis von \d+ Tagen der letzten 90 Tage/);
    await expect(ex(page).locator('#exErg svg.ex-scatter circle').first()).toBeVisible();
    await expect(ex(page).locator('#exMehr')).toBeHidden();
    await paar('hc_tage:Ruhepuls', 'hc_tage:Schritte');
    await expect(ex(page).locator('#exMehr')).toBeHidden();
    /* derselbe Vergleich zählt nicht doppelt */
    await ex(page).locator('#exVgl').click();
    await expect(ex(page).locator('#exMehr')).toBeHidden();
    await paar('hc_tage:HRV', 'hc_tage:Gewicht');
    await expect(ex(page).locator('#exMehr')).toBeVisible();
    await expect(ex(page).locator('#exMehr')).toContainText('3 Vergleichen');
    await expect(ex(page).locator('#exMehr')).toContainText('Bonferroni');
    await expect(ex(page).locator('#exMehr')).toContainText('0,017');
    /* Zeitversatz */
    await ex(page).locator('#exLag').selectOption('1');
    await ex(page).locator('#exVgl').click();
    await expect(ex(page).locator('#exErg')).toContainText('einen Tag nach A');
    await expect(ex(page).locator('#exMehr')).toContainText('4 Vergleichen');
    expect(errors).toEqual([]);
  });

  test('Explorer: zu wenig gemeinsame Tage (weniger als 10) ergeben den Hinweis statt einer Zahl; zwei gleiche Größen werden abgewiesen', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await open(page, { tab: 'zusammenhaenge' });
    await ex(page).locator('#exTage [data-tage="30"]').click();
    await ex(page).locator('#exX').selectOption('hc_tage:Ruhepuls');
    await ex(page).locator('#exY').selectOption('hc_glukose:mittel');
    await ex(page).locator('#exVgl').click();
    await expect(ex(page).locator('#exZw')).toContainText('Zu wenig gemeinsame Tage');
    await expect(ex(page).locator('#exRho')).toHaveCount(0);
    await ex(page).locator('#exY').selectOption('hc_tage:Ruhepuls');
    await ex(page).locator('#exVgl').click();
    await expect(ex(page).locator('#exErg')).toContainText('zwei verschiedene');
    expect(errors).toEqual([]);
  });
});

test.describe('Experimente: Einstiege', () => {
  test('Coach: propose_experiment zeigt eine Karte; Übernehmen legt das Experiment an, es erscheint in der Liste und in der Profil-Zeile', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'propose_experiment', input: { titel: 'Magnesium abends', intervention: 'Magnesium vor dem Schlafen', start: '2026-10-20', zielgroessen: [{ quelle: 'hc_tage', key: 'Ruhepuls', richtung: 'runter' }] } }] }, 'Vorgeschlagen.']);
    const card = co(page).locator('.prop');
    await expect(card).toHaveAttribute('data-status', 'offen');
    await setMock(page, ['Danke.']);
    await card.locator('[data-act="apply"]').click();
    await expect(card).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    await expect.poll(() => countDocs(page, 'experimente')).toBe(1);
    await open(page);
    await expect(ex(page).locator('#exRows .row')).toHaveCount(1);
    await expect(ex(page).locator('#exRows .row')).toContainText('Magnesium abends');
    await ex(page).locator('#exRows .row').click();
    await expect(sheet(page).locator('.ex-res[data-ziel="hc_tage:Ruhepuls"] .ex-line')).toContainText(/Tage mit Werten 14\/\d+/);
    await page.evaluate(() => BL.ui.closeAll());
    await page.evaluate(() => BL.nav.go('profil'));
    const row = page.locator('#host-pr [data-ext="experimente"]');
    await expect(row).toContainText('Experimente');
    await expect(row).toContainText('1 Experiment läuft');
    await row.locator('[data-ext-tap]').click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('experimente');
    expect(errors).toEqual([]);
  });

  test('Öffnen mit {id} zeigt das Detail; Bedienbarkeit bei 320 px ohne Querscroll', async ({ page }) => {
    const errors = await start(page, { fixture: true, size: [320, 700] });
    const id = await page.evaluate(async () => (await BL.experiments.save({ titel: 'Test', intervention: 'x', start: '2026-09-20', ende: '2026-10-25', zielgroessen: [{ quelle: 'hc_tage', key: 'Ruhepuls' }] })).id);
    await page.evaluate((i) => BL.nav.go('experimente', { id: i }), id);
    await expect(sheet(page).locator('.ex-det')).toBeVisible();
    await expect(sheet(page).locator('.ex-res')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const small = await page.evaluate(() => [...BL.nav.root('ex').querySelectorAll('.btn, select, input:not([type=checkbox])')].filter((e) => e.offsetWidth > 0 && e.offsetHeight < 44).map((e) => (e.id || e.className) + ' ' + e.offsetHeight));
    expect(small).toEqual([]);
    expect(errors).toEqual([]);
  });
});
