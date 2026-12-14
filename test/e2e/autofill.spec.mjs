/* Auto-Füllen (docs/PLAN-AUTOFUELLEN.md 7.2): Schalter und Füllen von Supplement-Einnahmen (S) und Ernährungstagen (E), Idempotenz, Aus, Erststart, Export und Import (G).
   Feste Uhr 2026-11-04 12:00 (page.clock.setFixedTime); ein Tageswechsel ist eine zweite setFixedTime plus BL.emit("app:resume").
   Der Mitternachts-Timer (G5) ist durch Unit-Test U11 (msToMidnight) und S2 (Tageswechsel über app:resume) abgedeckt; page.clock.install würde Timer der App stören.
   Alles mit synthetischen Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { getDoc, putDoc, setMock, grantConsent, ask, co } from '../helpers/c-helpers.mjs';

const D0 = '2026-11-04', NOW1 = '2026-11-04T12:00:00+01:00', NOW2 = '2026-11-05T09:00:00+01:00', NOW3 = '2026-11-06T09:00:00+01:00';
const ITEMS = [
  { id: 'mag', name: 'Magnesium-Kombi', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'], dosierung: '2 Kapseln' },
  { id: 'd3', name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Tropfen' },
  { id: 'rx', name: 'Testmittel', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Sleep'] },
  { id: 'boo', name: 'Booster', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Training morgens'] }
];
const FOODS = {
  skyr: { name: 'Skyr', kategorie: 'Protein', portion: '150 g', kcal: 60, protein_g: 10, fett_g: 0.2, kh_g: 4, ballaststoffe_g: 0 },
  brot: { name: 'Vollkornbrot', kategorie: 'Getreide', portion: '1 Scheibe', kcal: 250, protein_g: 8, fett_g: 2, kh_g: 45, ballaststoffe_g: 7 },
  nuss: { name: 'Walnüsse', kategorie: 'Nüsse', portion: '30 g', kcal: 600, protein_g: 15, fett_g: 60, kh_g: 7, ballaststoffe_g: 7 }
};
const REF = { name: 'Standard', titel: 'Standard', version: 2, ziel_kcal: 2000, ziel_protein: 100, ziel_ballaststoffe: 30, mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] },
  { slot: 'abend', name: 'Abendessen', zeit: '19:00', items: [{ ref: 'brot', f: 2 }] }] };
const REF_KCAL = 60 * 2 + 250 + 250 * 2;

const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const sp = (page) => page.locator('#host-sp');
const er = (page) => page.locator('#host-er');
const ids = (page, coll) => page.evaluate(async (c) => { const s = await BL.store(''); return (await s.collection(c).get()).docs.map((d) => d.id).sort(); }, coll);
const run = (page) => page.evaluate(() => BL.autofill.run('test'));
const resume = (page) => page.evaluate(() => BL.emit('app:resume'));
const pause = (page, ms = 150) => page.waitForTimeout(ms);

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(o.now || NOW1));
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.autofill && BL.snapshot && BL.i18n && BL.i18n.isReady());
  if (!o.keep) await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } await BL.autofill.load(); BL.autofill.quiet = false; });
  return errors;
}
async function seedSp(page, extra = []) {
  await page.evaluate(async (items) => { const s = await BL.store(''); for (const it of items) { const { id, ...rest } = it; await s.doc('sp_items/' + id).set(rest); } }, ITEMS.concat(extra));
}
async function seedEr(page, ref = REF) {
  await page.evaluate(async ([f, r]) => { const s = await BL.store(''); for (const [id, d] of Object.entries(f)) await s.doc('lebensmittel/' + id).set(d); await s.doc('beispieltag/standard').set(r); }, [FOODS, ref]);
}
const toast = (page) => page.locator('#toasts .toast');
async function openHeute(page) { await go(page, 'supplements'); await expect(sp(page).locator('.paket').first()).toBeVisible(); }
async function openErHeute(page) {
  await go(page, 'ernaehrung');
  await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
  await expect(er(page).locator('#hdAuto')).toBeVisible();
}
async function dayTo(page, now) { await page.clock.setFixedTime(new Date(now)); await resume(page); }

test.describe('Auto-Füllen: Supplements', () => {
  test('S1 Schalter sichtbar und dezent; Einschalten schreibt seit heute, Toast, Lauf schreibt nichts', async ({ page }) => {
    const errors = await start(page);
    await seedSp(page);
    await openHeute(page);
    /* D3 S: der Schalter liegt in der Faltzeile „Automatisch eintragen“ (zu, Kurzwert „aus“) */
    const fold = sp(page).locator('#heuteAutoFold');
    await expect(fold.locator('summary')).toContainText('aus');
    await fold.locator('summary').click();
    const card = sp(page).locator('[data-ext="autofill"]');
    await expect(card).toBeVisible();
    const sw = card.locator('#afSp');
    await expect(sw).not.toBeChecked();
    await expect(card).toContainText('Automatisch eintragen');
    await expect(card).toContainText('Trainingspakete nicht');
    expect(await page.evaluate(() => [...BL.nav.root('sp').querySelectorAll('.btn.primary')].filter((b) => b.offsetWidth > 0).length)).toBe(0);
    await sw.check();
    await expect.poll(async () => (await getDoc(page, 'config/autofill') || {}).sp).toMatchObject({ an: true, seit: D0 });
    await expect(toast(page).filter({ hasText: 'Ab morgen werden abgeschlossene Tage automatisch eingetragen.' })).toBeVisible();
    await expect(sw).toBeChecked();
    await expect(card).toContainText('Seit 04.11.2026');
    await expect(card.locator('[data-af-pakete]')).toBeVisible();
    const before = await ids(page, 'sp_log');
    await run(page);
    expect(await ids(page, 'sp_log')).toEqual(before);
    expect(errors).toEqual([]);
  });

  test('S2 Füllen beim Tageswechsel: Pakete von gestern, kein Trainingspaket, nichts für heute; Toast', async ({ page }) => {
    const errors = await start(page);
    await seedSp(page);
    await page.evaluate(() => BL.autofill.set('sp', { an: true }));
    await dayTo(page, NOW2);
    await expect.poll(() => ids(page, 'sp_log')).toEqual(['2026-11-04_morgens', '2026-11-04_sleep']);
    const m = await getDoc(page, 'sp_log/2026-11-04_morgens'), s = await getDoc(page, 'sp_log/2026-11-04_sleep');
    expect(m).toMatchObject({ datum: D0, zeit: 'Morgens', items: { mag: true, d3: true }, quelle: 'auto' });
    expect(s).toMatchObject({ zeit: 'Sleep', items: { mag: true, rx: true }, quelle: 'auto' });
    await expect(toast(page).filter({ hasText: '1 Tag automatisch eingetragen (Supps & Meds).' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('S3 Lücke: höchstens 30 abgeschlossene Tage, keiner für heute', async ({ page }) => {
    await start(page);
    await seedSp(page);
    await page.evaluate(() => BL.autofill.set('sp', { an: true, seit: '2026-09-01' }));
    await run(page);
    const all = await ids(page, 'sp_log');
    expect(all.length).toBe(60);
    expect(all[0]).toBe('2026-10-05_morgens');
    expect(all.some((x) => x.startsWith(D0))).toBe(false);
    expect(all.some((x) => x.includes('training'))).toBe(false);
  });

  test('S4 Nie überschreiben: vorhandenes Dokument bleibt', async ({ page }) => {
    await start(page);
    await seedSp(page);
    const own = { datum: '2026-11-03', zeit: 'Morgens', items: { mag: false, d3: false }, t: 1, quelle: 'app' };
    await putDoc(page, 'sp_log/2026-11-03_morgens', own);
    await page.evaluate(() => BL.autofill.set('sp', { an: true, seit: '2026-11-01' }));
    await run(page);
    expect(await getDoc(page, 'sp_log/2026-11-03_morgens')).toEqual(own);
    expect((await getDoc(page, 'sp_log/2026-11-03_sleep')).quelle).toBe('auto');
  });

  test('S5 Ausnahme heute: Vorauswahl, Pill, Abwählen speichert, nächster Lauf überschreibt nicht', async ({ page }) => {
    await start(page);
    await seedSp(page);
    await page.evaluate(() => BL.autofill.set('sp', { an: true }));
    await dayTo(page, NOW2);
    await expect.poll(() => getDoc(page, 'sp_log/2026-11-04_morgens')).toBeTruthy();
    await openHeute(page);
    const mo = sp(page).locator('.paket[data-zeit="Morgens"]');
    await expect(mo.locator('summary .pk-k')).toContainText('wird morgen automatisch eingetragen');   /* D3 S: Kurzwert der Faltzeile statt Pill */
    await mo.locator('summary').click();   /* angenommene Pakete sind nicht „nächstes“: Faltzeile erst öffnen */
    await expect(mo.locator('.pk-cb[data-it="mag"]')).toBeChecked();
    await expect(mo.locator('.pk-cb[data-it="d3"]')).toBeChecked();
    await expect(sp(page).locator('.paket[data-zeit="Training morgens"] summary .pk-k')).not.toContainText('automatisch');
    expect(await getDoc(page, 'sp_log/2026-11-05_morgens')).toBeNull();
    await mo.locator('.pk-cb[data-it="mag"]').uncheck();
    await expect.poll(() => getDoc(page, 'sp_log/2026-11-05_morgens')).toBeTruthy();
    const d = await getDoc(page, 'sp_log/2026-11-05_morgens');
    expect(d.items).toEqual({ mag: false, d3: true }); expect(d.quelle).toBe('app');
    await expect(mo.locator('summary .pk-k')).toContainText('1/2');
    await dayTo(page, NOW3);
    await expect.poll(() => getDoc(page, 'sp_log/2026-11-05_sleep')).toBeTruthy();
    expect((await getDoc(page, 'sp_log/2026-11-05_morgens')).items).toEqual({ mag: false, d3: true });
  });

  test('S6 Korrektur eines vergangenen Tags: Knopf und Rasterzelle öffnen dasselbe Sheet', async ({ page }) => {
    await start(page);
    await seedSp(page);
    await page.evaluate(() => BL.autofill.set('sp', { an: true }));
    await dayTo(page, NOW2);
    await expect.poll(() => getDoc(page, 'sp_log/2026-11-04_sleep')).toBeTruthy();
    await openHeute(page);
    await sp(page).locator('#heuteVerlaufT').click();
    await sp(page).locator('[data-af-day]').click();
    const sheet = sp(page).locator('.sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('input[type="date"]')).toHaveValue('2026-11-04');
    await expect(sheet.locator('input[type="date"]')).toHaveAttribute('max', '2026-11-05');
    await expect(sheet.locator('input[type="date"]')).toHaveAttribute('min', '2026-10-07');
    const sl = sheet.locator('.paket[data-zeit="Sleep"]');
    await expect(sl.locator('.pk-cb[data-it="rx"]')).toBeChecked();
    await sl.locator('.pk-cb[data-it="rx"]').uncheck();
    await expect.poll(async () => (await getDoc(page, 'sp_log/2026-11-04_sleep')).items.rx).toBe(false);
    const d = await getDoc(page, 'sp_log/2026-11-04_sleep');
    expect(d.items).toEqual({ mag: true, rx: false }); expect(d.quelle).toBe('app');
    await sheet.getByRole('button', { name: /Schließen/ }).first().click();
    await expect(sheet).toHaveCount(0);
    /* Tipp auf eine Rasterzelle */
    await sp(page).locator('button.gx[data-d="2026-11-04"]').first().click({ force: true });
    await expect(sp(page).locator('.sheet input[type="date"]')).toHaveValue('2026-11-04');
  });

  test('S7 Heute-Zeile, Snapshot, Adhärenz-Zeile, Raster und Legende', async ({ page }) => {
    await start(page);
    await seedSp(page);
    await page.evaluate(() => BL.autofill.set('sp', { an: true, seit: '2026-11-02' }));
    await run(page);
    await expect.poll(() => ids(page, 'sp_log')).toEqual(['2026-11-02_morgens', '2026-11-02_sleep', '2026-11-03_morgens', '2026-11-03_sleep']);
    /* heute ohne Dokument: Morgens/Sleep gelten als angenommen */
    await go(page, 'uebersicht');
    await pause(page, 400);
    /* Karte mit Chips: Morgens/Sleep gelten als angenommen (gestrichelt, „automatisch“), Hinweis sichtbar; Training morgens ist bedingt und ohne Eintrag heute kein Chip */
    const kard = page.locator('#host-ov [data-ext="einnahme"]');
    await expect(kard.locator('.pk-chip.auto')).toHaveCount(2);
    await expect(kard.locator('.pk-chip[data-zeit="Morgens"]')).toContainText('automatisch');
    await expect(kard.locator('.pk-note')).toContainText('morgen automatisch');
    await expect(kard).not.toContainText('Training morgens');
    const snap = await page.evaluate(() => BL.snapshot.compute().then((d) => d.supplements));
    expect(snap.heute.Morgens).toBe(true); expect(snap.heute.Sleep).toBe(true);
    await openHeute(page);
    await expect(sp(page).locator('.adh-auto')).toContainText('automatisch angenommen');
    await sp(page).locator('#heuteVerlaufT').click();
    await expect(sp(page).locator('#heuteGrid button.gx.auto').first()).toBeAttached();
    await expect(sp(page).locator('#heuteGrid .gleg')).toContainText('automatisch');
    /* mit Eintrag heute (Booster nicht genommen) ist das Paket offen und der Chip erscheint */
    await putDoc(page, 'sp_log/2026-11-04_training_morgens', { datum: '2026-11-04', zeit: 'Training morgens', items: { boo: false }, t: 1, quelle: 'training' });
    await go(page, 'uebersicht'); await pause(page, 500);
    await expect(page.locator('#host-ov [data-ext="einnahme"]')).toContainText('Training morgens');
    /* ohne Training-Paket kein Chip „Training morgens“ */
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('sp_items/boo').delete(); });
    await go(page, 'uebersicht'); await pause(page, 500);
    await expect(page.locator('#host-ov [data-ext="einnahme"]')).not.toContainText('Training morgens');
  });

  test('S8 get_intake und get_supplements kennzeichnen Auto-Einnahmen', async ({ page }) => {
    await start(page);
    await seedSp(page);
    await putDoc(page, 'sp_log/2026-11-02_morgens', { datum: '2026-11-02', zeit: 'Morgens', items: { mag: true, d3: false }, t: 1, quelle: 'app' });
    const plain = await page.evaluate(() => BL.toolsWrite.tool('get_intake').execute({ days: 7 }));
    expect('hinweis' in plain).toBe(false); expect(JSON.stringify(plain)).not.toContain('"auto"');
    await page.evaluate(() => BL.autofill.set('sp', { an: true, seit: '2026-11-03' }));
    await run(page);
    const r = await page.evaluate(() => BL.toolsWrite.tool('get_intake').execute({ days: 7 }));
    const day = r.tage.find((t) => t.datum === '2026-11-03');
    expect(day.pakete.every((p) => p.auto === true)).toBe(true);
    expect(typeof r.automatisch_anteil_7t).toBe('number'); expect(r.hinweis).toContain('automatisch');
    const sup = await page.evaluate(async () => { const t = BL.tools.list().find((x) => x.name === 'get_supplements'); return t.execute({}); });
    expect(typeof sup.adhaerenz_7t).toBe('number');
    /* Abnahme 04.11.: auch get_supplements nennt den automatischen Anteil (sonst wirkt adhaerenz_7t bestätigt) */
    expect(typeof sup.automatisch_anteil_7t).toBe('number'); expect(sup.hinweis_auto).toContain('nicht vom Nutzer bestätigt');
  });

  test('S10 Coach log_intake auf ein angenommenes Paket: nicht genannte Einträge bleiben genommen (Abnahme 04.11.)', async ({ page }) => {
    await start(page);
    await seedSp(page);
    await page.evaluate(() => BL.autofill.set('sp', { an: true, seit: '2026-11-02' }));
    await page.evaluate(() => BL.toolsWrite.tool('log_intake').execute({ zeit: 'Sleep', items: ['Magnesium-Kombi'], genommen: false }));
    const d = await getDoc(page, 'sp_log/2026-11-04_sleep');
    expect(d.items).toEqual({ mag: false, rx: true }); expect(d.quelle).toBe('coach');
    await page.evaluate(() => BL.toolsWrite.tool('log_intake').execute({ zeit: 'Training morgens', items: ['Booster'], genommen: false }));
    expect((await getDoc(page, 'sp_log/2026-11-04_training_morgens')).items).toEqual({ boo: false });
  });

  test('S11 Heute-Tür: Einschalten aktualisiert den gespeicherten Snapshot (Abnahme 04.11.)', async ({ page }) => {
    await start(page);
    await seedSp(page);
    await page.evaluate(() => BL.snapshot.build({}));
    expect((await page.evaluate(() => BL.snapshot.get())).supplements.heute.Morgens).toBe(false);
    await page.evaluate(() => BL.autofill.set('sp', { an: true }));
    await expect.poll(async () => (await page.evaluate(() => BL.snapshot.get())).supplements.heute, { timeout: 8000 }).toMatchObject({ Morgens: true, Sleep: true, 'Training morgens': null });
  });

  test('S9 Tombstone: ein per Coach gelöschtes Auto-Dokument entsteht nicht wieder', async ({ page }) => {
    await start(page);
    await seedSp(page);
    await page.evaluate(() => BL.autofill.set('sp', { an: true }));
    await dayTo(page, NOW2);
    await expect.poll(() => getDoc(page, 'sp_log/2026-11-04_morgens')).toBeTruthy();
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'propose_delete', input: { path: 'sp_log/2026-11-04_morgens' } }] }, 'Löschung vorgeschlagen.']);
    await setMock(page, ['Okay.']);
    await co(page).locator('[data-act="apply"]').first().click();
    await expect.poll(() => getDoc(page, 'sp_log/2026-11-04_morgens')).toBeNull();
    await expect.poll(async () => ((await getDoc(page, 'config/autofill')).sp.tomb || [])).toContain('2026-11-04_morgens');
    await run(page);
    expect(await getDoc(page, 'sp_log/2026-11-04_morgens')).toBeNull();
    expect(await getDoc(page, 'sp_log/2026-11-04_sleep')).toBeTruthy();
  });
});

test.describe('Auto-Füllen: Ernährung', () => {
  test('E1 Schalter im Reiter Heute; Einschalten schreibt er, Hinweis auf der Heute-Karte', async ({ page }) => {
    const errors = await start(page);
    await seedEr(page);
    await openErHeute(page);
    const box = er(page).locator('#hdAuto');
    await expect(box).toContainText('Automatisch wie Vorlage erfassen');
    await expect(box.locator('#afEr')).not.toBeChecked();
    await box.locator('#afEr').check();
    await expect.poll(async () => (await getDoc(page, 'config/autofill') || {}).er).toEqual({ an: true, seit: D0, vorlage: 'standard', tomb: [] });
    await expect(er(page).locator('#hdToday')).toContainText('Morgen wird dieser Tag automatisch wie „Standard“ eingetragen, wenn du nichts erfasst.');
    expect(errors).toEqual([]);
  });

  test('E2 Füllen beim Tageswechsel: Tag wie Vorlage, Summen, Chip „automatisch“ im Verlauf', async ({ page }) => {
    const errors = await start(page);
    await seedEr(page);
    await page.evaluate(() => BL.autofill.set('er', { an: true }));
    await dayTo(page, NOW2);
    await expect.poll(() => getDoc(page, 'ernaehrung_log/' + D0)).toBeTruthy();
    const d = await getDoc(page, 'ernaehrung_log/' + D0);
    expect(d).toMatchObject({ datum: D0, referenz: 'standard', quelle: 'auto', ausgelassen: [], extra: [], referenz_version: 2 });
    expect(d.mahlzeiten.map((m) => m.slot)).toEqual(['fruehstueck', 'abend']);
    expect(d.summe.kcal).toBe(REF_KCAL);
    const sum = await page.evaluate(({ f, r }) => { const E = BL.toolsWrite.er; return E.macroSum(r.mahlzeiten.flatMap((m) => m.items), Object.entries(f).map(([id, x]) => ({ id, ...x }))).sum; }, { f: FOODS, r: REF });
    expect(d.summe).toEqual(sum);
    expect(await getDoc(page, 'ernaehrung_log/2026-11-05')).toBeNull();
    await go(page, 'ernaehrung');
    await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
    const card = er(page).locator('.vl-day[data-d="' + D0 + '"]');
    await expect(card.locator('.vl-chip.auto')).toContainText('automatisch');
    await expect(card.locator('.ref')).toContainText('automatisch');
    expect(errors).toEqual([]);
  });

  test('E3 Vorlage ohne Mahlzeiten: nichts gefüllt, Hinweis im Schalter', async ({ page }) => {
    await start(page);
    await seedEr(page, { name: 'Standard', titel: 'Standard', mahlzeiten: [] });
    await page.evaluate(() => BL.autofill.set('er', { an: true }));
    await dayTo(page, NOW2);
    await pause(page, 600);
    expect(await ids(page, 'ernaehrung_log')).toEqual([]);
    await go(page, 'ernaehrung');
    await expect(er(page).locator('#hdAuto')).toContainText('hat keine Mahlzeiten mit Lebensmitteln, es wird nichts gefüllt');
  });

  test('E4 Schnell erfassen + Auto: Basis wird ergänzt, Extras bleiben, extras_manuell', async ({ page }) => {
    await start(page);
    await seedEr(page);
    await page.evaluate(() => BL.toolsWrite.tool('log_meal').execute({ datum: '2026-11-03', items: [{ ref: 'nuss' }] }));
    let d = await getDoc(page, 'ernaehrung_log/2026-11-03');
    expect(d.basis).toBe('offen'); expect(d.mahlzeiten).toEqual([]);
    await page.evaluate(() => BL.autofill.set('er', { an: true, seit: '2026-11-03' }));
    await run(page);
    await dayTo(page, NOW2);
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-03')).quelle).toBe('auto');
    d = await getDoc(page, 'ernaehrung_log/2026-11-03');
    expect('basis' in d).toBe(false); expect(d.extras_manuell).toBe(true);
    expect(d.extra).toEqual([{ ref: 'nuss', f: 1 }]); expect(d.mahlzeiten.length).toBe(2);
    expect(d.summe.kcal).toBe(REF_KCAL + 600);
    await go(page, 'ernaehrung');
    await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
    await expect(er(page).locator('.vl-day[data-d="2026-11-03"] .vl-chip', { hasText: 'Extras manuell' })).toBeVisible();
  });

  test('E5 Dialog-Tag bleibt: alle Mahlzeiten abgewählt wird nicht aufgefüllt', async ({ page }) => {
    await start(page);
    await seedEr(page);
    const own = { datum: '2026-11-03', referenz: 'standard', ausgelassen: ['fruehstueck', 'abend'], extra: [], mahlzeiten: [], summe: { kcal: 0 }, notiz: '', quelle: 'app', erfasst: '2026-11-03T20:00:00.000Z' };
    await putDoc(page, 'ernaehrung_log/2026-11-03', own);
    await page.evaluate(() => BL.autofill.set('er', { an: true, seit: '2026-11-02' }));
    await run(page);
    expect(await getDoc(page, 'ernaehrung_log/2026-11-03')).toEqual(own);
    expect((await getDoc(page, 'ernaehrung_log/2026-11-02')).quelle).toBe('auto');
  });

  test('E6 Löschen eines Auto-Tags: Tombstone, Toast, kein Wiederauffüllen; andere Lücken werden gefüllt', async ({ page }) => {
    await start(page);
    await seedEr(page);
    await page.evaluate(() => BL.autofill.set('er', { an: true, seit: '2026-11-02' }));
    await dayTo(page, NOW2);
    await expect.poll(() => ids(page, 'ernaehrung_log')).toEqual(['2026-11-02', '2026-11-03', '2026-11-04']);
    await go(page, 'ernaehrung');
    await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
    const card = er(page).locator('.vl-day[data-d="2026-11-03"]');
    await card.locator('.head').click();
    const del = card.locator('[data-del]');
    await del.click(); await del.click();
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-03')).toBeNull();
    await expect(er(page).locator('#toast')).toContainText('Dieser Tag wird nicht wieder automatisch eingetragen.');
    expect((await getDoc(page, 'config/autofill')).er.tomb).toEqual(['2026-11-03']);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('ernaehrung_log/2026-11-02').delete(); });
    await run(page);
    expect(await getDoc(page, 'ernaehrung_log/2026-11-03')).toBeNull();
    expect((await getDoc(page, 'ernaehrung_log/2026-11-02')).quelle).toBe('auto');
  });

  test('E7 get_nutrition: tage_14 mit Quelle, hinweis_auto nur mit Auto-Tagen', async ({ page }) => {
    await start(page);
    await seedEr(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', { datum: '2026-11-02', referenz: 'standard', ausgelassen: [], extra: [], mahlzeiten: [], summe: { kcal: 1500, protein_g: 80 }, quelle: 'app' });
    const call = () => page.evaluate(async () => { const t = BL.tools.list().find((x) => x.name === 'get_nutrition'); return t.execute({}, {}); });
    let r = await call();
    expect(r.tage_14).toEqual([{ datum: '2026-11-02', kcal: 1500, protein_g: 80, quelle: 'app' }]);
    expect('hinweis_auto' in r).toBe(false);
    await page.evaluate(() => BL.autofill.set('er', { an: true, seit: '2026-11-03' }));
    await dayTo(page, NOW2);
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-03')).toBeTruthy();
    r = await call();
    expect(r.tage_14[0]).toMatchObject({ datum: '2026-11-04', quelle: 'auto', kcal: REF_KCAL });
    expect(r.hinweis_auto).toContain('quelle auto');
  });
});

test.describe('Auto-Füllen: allgemein', () => {
  test('G1 Idempotenz: zwei gleichzeitige Läufe schreiben jedes Dokument einmal', async ({ page }) => {
    await start(page);
    await seedSp(page); await seedEr(page);
    await page.evaluate(() => { BL.autofill.quiet = true; return Promise.all([BL.autofill.set('sp', { an: true, seit: '2026-11-01' }), BL.autofill.set('er', { an: true, seit: '2026-11-01' })]); });
    const res = await page.evaluate(async () => { const a = BL.autofill.run('a'), b = BL.autofill.run('b'); const r = await Promise.all([a, b]); return { same: a === b, r: r[0] }; });
    expect(res.same).toBe(true);
    expect((await ids(page, 'sp_log')).length).toBe(6);                 // 3 Tage x 2 Pakete
    expect(await ids(page, 'ernaehrung_log')).toEqual(['2026-11-01', '2026-11-02', '2026-11-03']);
    const n = await page.evaluate(() => { window.__w = 0; return BL.autofill.run('c').then((r) => r.sp + r.er); });
    expect(n).toBe(0);
  });

  test('G2 Ausschalten: Dokumente bleiben, kein Füllen mehr; erneut Einschalten setzt seit heute', async ({ page }) => {
    await start(page);
    await seedSp(page);
    await page.evaluate(() => BL.autofill.set('sp', { an: true, seit: '2026-11-02' }));
    await run(page);
    const n = (await ids(page, 'sp_log')).length;
    expect(n).toBe(4);
    await page.evaluate(() => BL.autofill.set('sp', { an: false }));
    await dayTo(page, NOW3);
    await pause(page, 400);
    await run(page);
    expect((await ids(page, 'sp_log')).length).toBe(n);
    await page.evaluate(() => BL.autofill.set('sp', { an: true }));
    expect((await getDoc(page, 'config/autofill')).sp.seit).toBe('2026-11-06');
  });

  test('G3 Erststart und leere Datenbank: kein Dokument, kein Lauf', async ({ page }) => {
    await start(page, { keep: true });
    const r = await page.evaluate(async () => { BL.firstRun = true; const x = await BL.autofill.run('start'); BL.firstRun = false; return x; });
    expect(r.sp + r.er).toBe(0);
    expect(await getDoc(page, 'config/autofill')).toBeNull();
  });

  test('G4 Export enthält config/autofill, Import „ersetzen“ übernimmt es', async ({ page }) => {
    await start(page);
    await seedSp(page);
    await page.evaluate(() => BL.autofill.set('sp', { an: true, seit: '2026-11-02', pakete: { training_morgens: true } }));
    const data = JSON.parse((await page.evaluate(() => BL.backup.exportAll({}))).json);
    expect(data.collections.config.autofill.sp).toMatchObject({ an: true, seit: '2026-11-02' });
    await page.evaluate(() => BL.storeAdmin.clearAll());
    await page.evaluate(async (d) => { await BL.backup.importJSON(d, { modus: 'ersetzen' }); await BL.autofill.load(); }, data);
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.autofill && BL.i18n && BL.i18n.isReady());
    await page.evaluate(() => BL.autofill.load());
    const c = await page.evaluate(() => BL.autofill.get());
    expect(c.sp).toMatchObject({ an: true, seit: '2026-11-02', pakete: { training_morgens: true } });
  });
});
