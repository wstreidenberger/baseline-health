/* Ernährung A (Paket P2, docs/PLAN-1.6-ANTWORTEN.md Abschnitt 5): Datum im Dialog „Tag bearbeiten“ ändern (Tag verschieben),
   Blatt „Ersetzen / Abbrechen“ bei belegtem Zieldatum, Tombstone für den Ausgangstag, Auto-Füllen legt ihn nicht neu an.
   Feste Uhr 2026-11-04 12:00 (page.clock.setFixedTime). Synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { getDoc, putDoc } from '../helpers/c-helpers.mjs';

const NOW = '2026-11-04T12:00:00+01:00';
const FOODS = {
  skyr: { name: 'Skyr', kategorie: 'Protein', portion: '150 g', kcal: 60, protein_g: 10, fett_g: 0.2, kh_g: 4, ballaststoffe_g: 0 },
  brot: { name: 'Vollkornbrot', kategorie: 'Getreide', portion: '1 Scheibe', kcal: 250, protein_g: 8, fett_g: 2, kh_g: 45, ballaststoffe_g: 7 },
  nuss: { name: 'Walnüsse', kategorie: 'Nüsse', portion: '30 g', kcal: 600, protein_g: 15, fett_g: 60, kh_g: 7, ballaststoffe_g: 7 }
};
const REF = { name: 'Standard', titel: 'Standard', version: 2, ziel_kcal: 2000, ziel_protein: 100, ziel_ballaststoffe: 30, mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] },
  { slot: 'abend', name: 'Abendessen', zeit: '19:00', items: [{ ref: 'brot', f: 2 }] }] };
const er = (page) => page.locator('#host-er');
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const ids = (page) => page.evaluate(async () => { const s = await BL.store(''); return (await s.collection('ernaehrung_log').get()).docs.map((d) => d.id).sort(); });

async function start(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.autofill && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } await BL.autofill.load(); BL.autofill.quiet = true; });
  await page.evaluate(async ([f, r]) => { const s = await BL.store(''); for (const [id, d] of Object.entries(f)) await s.doc('lebensmittel/' + id).set(d); await s.doc('beispieltag/standard').set(r); }, [FOODS, REF]);
  return errors;
}
/** ein Tag wie vom Dialog gespeichert (alle Mahlzeiten der Vorlage) */
const dayDoc = (datum, patch = {}) => Object.assign({
  datum, referenz: 'standard', referenz_version: 2, ausgelassen: [], extra: [], notiz: '', quelle: 'app', erfasst: '2026-11-02T20:00:00.000Z',
  mahlzeiten: REF.mahlzeiten.map((m) => ({ ...m })), summe: { kcal: 870 }
}, patch);
async function openEdit(page, iso) {
  await go(page, 'ernaehrung');
  await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
  await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
  const card = er(page).locator('.vl-day[data-d="' + iso + '"]');
  await expect(card).toHaveCount(1);
  if (!(await card.evaluate((c) => c.classList.contains('open')))) await card.locator('.head').click();
  await card.locator('[data-edit]').click();
  await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
}
const setDate = (page, iso) => er(page).locator('#vlDatum').fill(iso);
const save = (page) => er(page).locator('#vlSaveBtn').click();
const toastText = (page) => er(page).locator('#toast');

test.describe('Ernährung: Tag verschieben (P2)', () => {
  test('V1 Umzug auf freies Datum: Inhalt wandert, Ausgangstag weg, Tombstone, Toast', async ({ page }) => {
    const errors = await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', dayDoc('2026-11-02'));
    await openEdit(page, '2026-11-02');
    await expect(er(page).locator('#vlDatum')).not.toHaveJSProperty('readOnly', true);
    await setDate(page, '2026-11-03');
    await expect(er(page).locator('#vlOverwrite')).toContainText('Das Datum wird von 02.11.2026 auf 03.11.2026 geändert');
    await save(page);
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-03')).toBeTruthy();
    const d = await getDoc(page, 'ernaehrung_log/2026-11-03');
    expect(d).toMatchObject({ datum: '2026-11-03', quelle: 'app', referenz: 'standard', ausgelassen: [] });
    expect(d.mahlzeiten.map((m) => m.slot)).toEqual(['fruehstueck', 'abend']);
    expect(typeof d.geprueft).toBe('string');
    expect(await getDoc(page, 'ernaehrung_log/2026-11-02')).toBeNull();
    expect((await getDoc(page, 'config/autofill')).er.tomb).toEqual(['2026-11-02']);
    await expect(toastText(page)).toContainText('Tag auf 03.11.2026 verschoben.');
    expect(errors).toEqual([]);
  });

  test('V2 Auto-Füllen legt den verschobenen Tag nicht neu an, füllt andere Lücken', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', dayDoc('2026-11-02'));
    await page.evaluate(() => BL.autofill.set('er', { an: true, seit: '2026-11-01' }));
    await page.evaluate(() => BL.autofill.run('test'));
    expect(await ids(page)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03']);
    await openEdit(page, '2026-11-02');
    await setDate(page, '2026-11-04');
    await save(page);
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-02')).toBeNull();
    await page.evaluate(() => BL.autofill.run('test'));
    expect(await getDoc(page, 'ernaehrung_log/2026-11-02')).toBeNull();
    expect(await ids(page)).toEqual(['2026-11-01', '2026-11-03', '2026-11-04']);
  });

  test('V3 Umzug auf belegtes Datum: Blatt, Abbrechen ändert nichts, Ersetzen überschreibt', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', dayDoc('2026-11-02', { notiz: 'vom Zweiten' }));
    await putDoc(page, 'ernaehrung_log/2026-11-03', dayDoc('2026-11-03', { notiz: 'vom Dritten', quelle: 'chat' }));
    await openEdit(page, '2026-11-02');
    await setDate(page, '2026-11-03');
    await expect(er(page).locator('#vlOverwrite')).toContainText('Überschreibt den Eintrag vom 03.11.2026');
    await save(page);
    const sheet = er(page).locator('.erchk-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Tag 03.11.2026 ersetzen?');
    await expect(sheet).toContainText('Quelle Chat');
    await sheet.locator('[data-vl="abbrechen"]').click();
    await expect(sheet).toHaveCount(0);
    await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();   // Dialog bleibt offen
    expect((await getDoc(page, 'ernaehrung_log/2026-11-03')).notiz).toBe('vom Dritten');
    expect((await getDoc(page, 'ernaehrung_log/2026-11-02')).notiz).toBe('vom Zweiten');
    expect(await getDoc(page, 'config/autofill')).toBeNull();
    await save(page);
    await er(page).locator('.erchk-sheet [data-vl="ersetzen"]').click();
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-02')).toBeNull();
    const d = await getDoc(page, 'ernaehrung_log/2026-11-03');
    expect(d).toMatchObject({ notiz: 'vom Zweiten', quelle: 'app' });   // Notiz kommt aus dem Dialogfeld (vom bearbeiteten Tag)
    expect(d.mahlzeiten.length).toBe(2);
    expect((await getDoc(page, 'config/autofill')).er.tomb).toEqual(['2026-11-02']);
  });

  test('V4 Datum in der Zukunft: max-Attribut, Toast, nichts geschrieben', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', dayDoc('2026-11-02'));
    await openEdit(page, '2026-11-02');
    await expect(er(page).locator('#vlDatum')).toHaveAttribute('max', '2026-11-04');
    await setDate(page, '2026-11-09');
    await save(page);
    await expect(toastText(page)).toContainText('liegt in der Zukunft');
    expect(await ids(page)).toEqual(['2026-11-02']);
  });

  test('V5 Extras und Vorgaben kommen vom bearbeiteten Tag, nicht vom alten Zieltag', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', dayDoc('2026-11-02', { extra: [{ ref: 'nuss', f: 1 }] }));
    await putDoc(page, 'ernaehrung_log/2026-11-03', dayDoc('2026-11-03', { extra: [{ ref: 'skyr', f: 3 }] }));
    await openEdit(page, '2026-11-02');
    await expect(er(page).locator('#vlExtras')).toContainText('Walnüsse');
    await setDate(page, '2026-11-03');
    await expect(er(page).locator('#vlExtras')).toContainText('Walnüsse');
    await expect(er(page).locator('#vlExtras')).not.toContainText('Skyr');
    await save(page);
    await er(page).locator('.erchk-sheet [data-vl="ersetzen"]').click();
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-02')).toBeNull();
    expect((await getDoc(page, 'ernaehrung_log/2026-11-03')).extra).toEqual([{ ref: 'nuss', f: 1 }]);
  });

  test('V6 Bearbeiten ohne Datumsänderung: kein Löschen, kein Tombstone, geprueft gesetzt', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', dayDoc('2026-11-02'));
    await openEdit(page, '2026-11-02');
    await save(page);
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-02')).geprueft).toBeTruthy();
    await expect(toastText(page)).toContainText('Eintrag aktualisiert.');
    expect(await ids(page)).toEqual(['2026-11-02']);
    expect(await getDoc(page, 'config/autofill')).toBeNull();
  });

  test('V7 Tag mit auswerten:false bleibt beim Bearbeiten und beim Verschieben ausgeschlossen', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', dayDoc('2026-11-02', { auswerten: false }));
    await openEdit(page, '2026-11-02');
    await save(page);
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-02')).geprueft).toBeTruthy();
    expect((await getDoc(page, 'ernaehrung_log/2026-11-02')).auswerten).toBe(false);
    await openEdit(page, '2026-11-02');
    await setDate(page, '2026-11-01');
    await save(page);
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-01')).toBeTruthy();
    expect((await getDoc(page, 'ernaehrung_log/2026-11-01')).auswerten).toBe(false);
  });

  /* A6 N-1: Speichern ohne Änderung ändert nur geprueft; Herkunft, eigener Hinweis, Summe und fremde Felder bleiben. */
  const summeOf = (page, doc) => page.evaluate(async (d) => { const s = await BL.store(''); const foods = (await s.collection('lebensmittel').get()).docs.map((x) => Object.assign({ id: x.id }, x.data())); const E = BL.toolsWrite.er; const r = E.macroSum(E.itemsOf(d), foods); return { summe: r.sum, summe_hinweis: E.summeHinweis(r) }; }, doc);
  const plain = (x) => JSON.parse(JSON.stringify(x));
  const chatDay = async (page, patch = {}) => {
    const base = dayDoc('2026-11-02', Object.assign({ quelle: 'chat', x_test: 'Feld eines anderen Schreibers', notiz: 'eigene Notiz', extras_manuell: true }, patch));
    const calc = await summeOf(page, base);
    base.summe = calc.summe; base.summe_hinweis = calc.summe_hinweis + ' · eigener Zusatz';
    await putDoc(page, 'ernaehrung_log/2026-11-02', base);
    return base;
  };

  test('N-1a Ohne Änderung speichern: quelle, erfasst, summe, eigener Hinweis und fremde Felder bleiben; nur geprueft kommt dazu', async ({ page }) => {
    const errors = await start(page);
    const base = await chatDay(page);
    await openEdit(page, '2026-11-02');
    await save(page);
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-02')).geprueft).toBeTruthy();
    const neu = plain(await getDoc(page, 'ernaehrung_log/2026-11-02')), rest = Object.assign({}, neu); delete rest.geprueft;
    expect(rest).toEqual(base);
    expect(errors).toEqual([]);
  });

  test('F-11 Minimaler Coach-Tag ohne ausgelassen, extra, notiz und referenz_version: Speichern ohne Änderung ergänzt nichts (nur geprueft)', async ({ page }) => {
    const errors = await start(page);
    const base = plain(await chatDay(page));
    for (const k of ['ausgelassen', 'extra', 'notiz', 'referenz_version']) delete base[k];
    await putDoc(page, 'ernaehrung_log/2026-11-02', base);
    expect(Object.keys(plain(await getDoc(page, 'ernaehrung_log/2026-11-02')))).not.toEqual(expect.arrayContaining(['extra']));
    await openEdit(page, '2026-11-02');
    await save(page);
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-02')).geprueft).toBeTruthy();
    const neu = plain(await getDoc(page, 'ernaehrung_log/2026-11-02')), rest = Object.assign({}, neu); delete rest.geprueft;
    expect(rest).toEqual(base);
    for (const k of ['ausgelassen', 'extra', 'notiz', 'referenz_version']) expect(k in neu, k).toBe(false);
    /* eine Notiz ändert den Inhalt: Feld erscheint, referenz_version weiterhin nicht ergänzt, solange Mahlzeiten und Vorlage gleich bleiben */
    await openEdit(page, '2026-11-02');
    await er(page).locator('#vlNotiz').fill('Notiz neu');
    await save(page);
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-02')).notiz).toBe('Notiz neu');
    expect(errors).toEqual([]);
  });

  test('N-1b Auto-Tag ohne Änderung bleibt quelle auto; mit Änderung der Mahlzeiten wird er app', async ({ page }) => {
    await start(page);
    const base = await chatDay(page, { quelle: 'auto' });
    await openEdit(page, '2026-11-02');
    await save(page);
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-02')).geprueft).toBeTruthy();
    expect((await getDoc(page, 'ernaehrung_log/2026-11-02')).quelle).toBe('auto');
    /* Mahlzeit abwählen: Inhalt ändert sich, quelle wird app, Summe neu, Zusatz im Hinweis bleibt, fremdes Feld bleibt */
    await openEdit(page, '2026-11-02');
    await er(page).locator('#vlMeals input[data-key]').first().uncheck();
    await save(page);
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-02')).quelle).toBe('app');
    const neu = await getDoc(page, 'ernaehrung_log/2026-11-02');
    expect(neu.summe.kcal).toBeLessThan(base.summe.kcal);
    expect(neu.summe_hinweis).toMatch(/^Aus Lebensmittel-DB berechnet\./);
    expect(neu.summe_hinweis).toMatch(/ · eigener Zusatz$/);
    expect(neu.summe_hinweis.match(/eigener Zusatz/g)).toHaveLength(1);
    expect(neu.x_test).toBe('Feld eines anderen Schreibers');
    expect(neu.notiz).toBe('eigene Notiz');
  });

  /* A6 N-4: Dialog „Tag bearbeiten“ bei 320 px ohne abgeschnittene Knöpfe */
  for (const w of [320, 340, 375]) {
    test('N-4 Dialog „Tag bearbeiten“ bei ' + w + ' px: alle Knöpfe im Fenster, ≥ 44 px, kein Querscroll', async ({ page }) => {
      await page.setViewportSize({ width: w, height: 812 });
      await start(page);
      await putDoc(page, 'ernaehrung_log/2026-11-02', dayDoc('2026-11-02'));
      await openEdit(page, '2026-11-02');
      await page.waitForTimeout(500);
      const boxes = await er(page).locator('#vlModalBackdrop.open .modal-actions button:visible').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { id: b.id, x: r.x, right: r.right, h: r.height }; }));
      expect(boxes.map((b) => b.id)).toEqual(['vlDeleteBtn', 'vlCancelBtn', 'vlSaveBtn']);
      for (const b of boxes) { expect(b.x, b.id).toBeGreaterThanOrEqual(0); expect(b.right, b.id).toBeLessThanOrEqual(w + 0.5); expect(b.h, b.id).toBeGreaterThanOrEqual(43.9); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
});
