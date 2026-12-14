/* F3 Einnahme-Log (C3): Pakete im Supplements-Segment „Heute“, Abhaken (sp_log), Adhärenz, 30-Tage-Raster, Heute-Zeile, Snapshot, Coach log_intake.
   Alles mit synthetischen Daten (kein Bezug zu echten Gesundheitsdaten), kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { getDoc, putDoc, setMock, openCoach, grantConsent, sendText, idle, co, today } from '../helpers/c-helpers.mjs';

const TODAY = today();
const ITEMS = [
  { id: 'mag', name: 'Magnesium-Kombi', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'], dosierung: '2 Kapseln', zutaten: 'Magnesiumbisglycinat, 400 mg\nL-Theanin, 200 mg' },
  { id: 'd3', name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Tropfen' },
  { id: 'rx', name: 'Testmittel', kategorie: 'Medikament', status: 'aktiv', einnahmezeit: ['Sleep'] },
  { id: 'alt', name: 'Pausiertes Mittel', kategorie: 'Supplement', status: 'pausiert', einnahmezeit: ['Morgens'] }
];

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.snapshot);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
async function seed(page, extra) {
  await page.evaluate(async ({ items }) => {
    const s = await BL.store('');
    for (const it of items) { const { id, ...rest } = it; await s.doc('sp_items/' + id).set(rest); }
    await s.doc('sp_kaeufe/k1').set({ item: 'd3', datum: '2026-10-01', marke: 'Marke X', produkt: 'D3 Tropfen' });
  }, { items: ITEMS.concat(extra || []) });
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => { BL.nav.go(t, o || undefined); if (t === 'uebersicht') { (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); } }, [tok, opts || null]);   /* D2: Karten der Erweiterungen liegen im Abschnitt „Werte“ (zu): nach dem Wechsel öffnen */
const sp = (page) => page.locator('#host-sp');
async function openHeute(page) {
  await go(page, 'supplements');
  await expect(sp(page).locator('.paket').first()).toBeVisible();
}
const slug = { Morgens: 'morgens', Sleep: 'sleep', Mittags: 'mittags' };
const logId = (z, d = TODAY) => 'sp_log/' + d + '_' + slug[z];
const shiftDay = (n) => { const d = new Date(TODAY + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };

test.describe('Einnahme-Log: Heute-Segment', () => {
  test('Standard-Segment „Heute“: Pakete je Einnahmezeit mit Marke, Kombi und Rx; Tippziele, kein Querscroll bei 320 px', async ({ page }) => {
    const errors = await start(page, { size: [320, 700] });
    await seed(page);
    await openHeute(page);
    await expect(sp(page).locator('.seg button[data-panel-for="heute"]')).toHaveAttribute('aria-pressed', 'true');
    const pk = sp(page).locator('.paket');
    await expect(pk).toHaveCount(2);
    expect(await pk.evaluateAll((els) => els.map((e) => e.getAttribute('data-zeit')))).toEqual(['Morgens', 'Sleep']);
    const mo = sp(page).locator('.paket[data-zeit="Morgens"]');
    await expect(mo).toContainText('Magnesium-Kombi');
    await expect(mo.locator('.kombi')).toHaveCount(1);
    await expect(mo).toContainText('Marke X – D3 Tropfen');
    await expect(mo).not.toContainText('Pausiertes Mittel');
    await expect(sp(page).locator('.paket[data-zeit="Sleep"]')).toContainText('(Rx)');
    await expect(sp(page).locator('#heuteSay')).toHaveText('Noch 2 Pakete offen.');   /* D3 S: Antwort-Satz statt des Leertexts #heuteLeer */
    /* eine Primäraktion je Startansicht: hier keine zweite im Inhalt (das „+“ steckt in der App-Bar) */
    const prim = await page.evaluate(() => [...BL.nav.root('sp').querySelectorAll('.btn.primary')].filter((b) => b.offsetWidth > 0).length);
    expect(prim).toBe(0);
    /* Tippziele >= 44 px */
    const small = await page.evaluate(() => [...BL.nav.root('sp').querySelectorAll('[data-panel="heute"] .pk-lab, [data-panel="heute"] [data-alles]')].filter((e) => e.offsetWidth > 0 && e.getBoundingClientRect().height < 44).map((e) => e.className + ' ' + e.getBoundingClientRect().height));
    expect(small).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Abhaken schreibt sp_log im neuen Format; „Alles genommen“ und Rückgängig', async ({ page }) => {
    const errors = await start(page);
    await seed(page);
    await openHeute(page);
    const mo = sp(page).locator('.paket[data-zeit="Morgens"]');
    await mo.locator('.pk-cb[data-it="d3"]').check();
    await expect.poll(() => getDoc(page, logId('Morgens'))).toBeTruthy();
    let d = await getDoc(page, logId('Morgens'));
    expect(d.datum).toBe(TODAY);
    expect(d.zeit).toBe('Morgens');
    expect(d.items).toEqual({ d3: true, mag: false });
    expect(d.quelle).toBe('app');
    expect(typeof d.t).toBe('number');
    await expect(mo.locator('summary .pk-k')).toContainText('1/2');   /* D3 S: Kurzwert der Faltzeile statt Pill */
    /* Alles genommen: Morgens ist das nächste offene Paket, der Knopf ist die Hauptaktion über der Liste (gleicher Code-Weg) */
    await sp(page).locator('#heuteAktion [data-alles="Morgens"]').click();
    await expect.poll(async () => (await getDoc(page, logId('Morgens'))).items.mag).toBe(true);
    await expect(mo.locator('summary .pk-k')).toContainText('2/2');
    await expect(mo.locator('[data-alles]')).toHaveCount(0);
    /* Rückgängig stellt nur die zuvor offenen Einträge zurück (D3 bleibt genommen) */
    await page.locator('#toasts button', { hasText: 'Rückgängig' }).click();
    await expect.poll(async () => (await getDoc(page, logId('Morgens'))).items.mag).toBe(false);
    d = await getDoc(page, logId('Morgens'));
    expect(d.items.d3).toBe(true);
    await expect(mo.locator('summary .pk-k')).toContainText('1/2');
    /* Haken wieder entfernen */
    await mo.locator('.pk-cb[data-it="d3"]').uncheck();
    await expect.poll(async () => (await getDoc(page, logId('Morgens'))).items.d3).toBe(false);
    expect(errors).toEqual([]);
  });

  test('schnelle Folgetipps gehen nicht verloren (kein Überschreiben des Tagesdokuments)', async ({ page }) => {
    const errors = await start(page);
    await seed(page);
    await openHeute(page);
    const mo = sp(page).locator('.paket[data-zeit="Morgens"]');
    await mo.locator('.pk-cb[data-it="d3"]').check();
    await mo.locator('.pk-cb[data-it="mag"]').check();
    await expect.poll(async () => { const d = await getDoc(page, logId('Morgens')); return d && d.items.d3 === true && d.items.mag === true; }).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Adhärenz: Berechnung (Zählung ab erstem Logtag, heute nur geöffnete Pakete) und Anzeige', async ({ page }) => {
    const errors = await start(page);
    const items = [{ id: 'a', status: 'aktiv', einnahmezeit: ['Morgens'] }, { id: 'b', status: 'aktiv', einnahmezeit: ['Morgens'] }];
    const r = await page.evaluate((items) => {
      const A = BL.intake.calcAdherence, T = '2026-11-03';
      const logs = [
        { datum: '2026-10-28', zeit: 'Morgens', items: { a: true, b: true } },
        { datum: '2026-10-29', zeit: 'Morgens', items: { a: true, b: false } },
        { datum: T, zeit: 'Morgens', items: { a: true, b: false } }
      ];
      return {
        voll: A(items, logs, 7, T),
        kurz: A(items, logs, 3, T),
        nurHeute: A(items, [logs[2]], 7, T),
        leer: A(items, [], 7, T),
        heuteOhneLog: A(items, [logs[0]], 7, '2026-10-28')
      };
    }, items);
    /* 28.10. bis 2.11. = 6 Tage x 2 + heute 2 = 14 geplant; genommen 2 + 1 + 1 */
    expect(r.voll).toMatchObject({ geplant: 14, genommen: 4, prozent: 29 });
    /* 1.11. und 2.11. ohne Log zählen als nicht genommen (je 2), heute 2: 6 geplant, 1 genommen */
    expect(r.kurz).toMatchObject({ geplant: 6, genommen: 1, prozent: 17 });
    expect(r.nurHeute).toMatchObject({ geplant: 2, genommen: 1, prozent: 50 });
    expect(r.leer.prozent).toBeNull();
    expect(r.heuteOhneLog).toMatchObject({ geplant: 2, genommen: 2, prozent: 100 });
    /* Anzeige in „Heute“ */
    await seed(page);
    await page.evaluate(async ({ d }) => {
      const s = await BL.store('');
      await s.doc('sp_log/' + d[0] + '_morgens').set({ datum: d[0], zeit: 'Morgens', items: { mag: true, d3: true }, t: 1, quelle: 'app' });
      await s.doc('sp_log/' + d[1] + '_morgens').set({ datum: d[1], zeit: 'Morgens', items: { mag: true, d3: false }, t: 1, quelle: 'app' });
    }, { d: [shiftDay(-2), shiftDay(-1)] });
    await openHeute(page);
    const exp = await page.evaluate(async () => { const a = await BL.intake.adherence(7); return a; });
    expect(exp.geplant).toBeGreaterThan(0);
    const cells = sp(page).locator('.adh .adh-c b');
    await expect(cells.first()).toHaveText(exp.prozent + ' %');
    await expect(sp(page).locator('#heuteAdh .bl2-cmp')).toBeVisible();   /* D3 S: Vergleichsbalken 7 gegen 30 Tage; die Zahlen und „So wird gerechnet“ stehen in der Faltzeile */
    await sp(page).locator('#heuteVerlauf > summary').click();
    await sp(page).locator('[data-adh-info]').click();
    await expect(page.locator('#host-sp .sheet, .sheet').first()).toContainText('keine ärztliche Bewertung');
    expect(errors).toEqual([]);
  });

  test('30-Tage-Raster: eine Zeile je Einnahmezeit, 30 Zellen, Zustände voll/teil', async ({ page }) => {
    const errors = await start(page);
    await seed(page);
    await page.evaluate(async ({ d }) => {
      const s = await BL.store('');
      await s.doc('sp_log/' + d[0] + '_morgens').set({ datum: d[0], zeit: 'Morgens', items: { mag: true, d3: true }, t: 1, quelle: 'app' });
      await s.doc('sp_log/' + d[1] + '_morgens').set({ datum: d[1], zeit: 'Morgens', items: { mag: true, d3: false }, t: 1, quelle: 'app' });
    }, { d: [shiftDay(-3), shiftDay(-2)] });
    await openHeute(page);
    const det = sp(page).locator('#heuteVerlauf');
    await expect(det).toBeVisible();
    await det.locator('summary').click();
    await expect(det.locator('.gr')).toHaveCount(2);
    await expect(det.locator('.gr').first().locator('.gx')).toHaveCount(30);
    await expect(det.locator('.gr').first().locator('.gx.voll')).toHaveCount(1);
    await expect(det.locator('.gr').first().locator('.gx.teil')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Heute-Ansicht: Karte „Supps & Meds heute“ zeigt Chips je Paket, öffnet das Tages-Blatt und bleibt sichtbar, wenn alles genommen ist', async ({ page }) => {
    const errors = await start(page);
    await seed(page);
    await go(page, 'uebersicht');
    const card = page.locator('#host-ov [data-ext="einnahme"]');
    await expect(card).toBeVisible({ timeout: 10000 });
    await expect(card.locator('.pk-chip')).toHaveCount(2);
    await expect(card.locator('.pk-chip[data-zeit="Morgens"]')).toHaveText('Morgens 0/2');
    await expect(card.locator('.pk-chip[data-zeit="Sleep"]')).toHaveText('Sleep 0/2');
    await expect(card.locator('.pk-sum')).toHaveText('0/4');
    await card.locator('.pk-chip[data-zeit="Morgens"]').click();
    await expect(page.locator('#host-ov .sheet')).toBeVisible();
    await page.locator('#host-ov .sheet').getByRole('button', { name: 'Alles genommen' }).first().click();
    await page.locator('#host-ov .sheet [data-sheet-close]').first().click();
    await expect(card.locator('.pk-chip[data-zeit="Morgens"]')).toHaveText('Morgens 2/2');
    await page.evaluate(async () => { await BL.intake.log({ zeit: 'Morgens' }); await BL.intake.log({ zeit: 'Sleep' }); });
    await go(page, 'uebersicht');
    await expect(card.locator('.pk-sum')).toHaveText('4/4');
    expect(errors).toEqual([]);
  });
});

test.describe('Einnahme-Log: Funktionen (Coach-Vertrag)', () => {
  test('log() mit Namen, Synonymen und Fehlern; paths() liefert den Dokumentpfad', async ({ page }) => {
    await start(page);
    await seed(page, [{ id: 'k2', name: 'Vitamin K2', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'] }]);
    const r = await page.evaluate(async () => {
      const out = {};
      out.syn = [BL.intake.normZeit('Abend'), BL.intake.normZeit('morgen'), BL.intake.normZeit('pre workout'), BL.intake.normZeit('Post-Workout'), BL.intake.normZeit('xyz')];
      out.paths = BL.intake.paths({ zeit: 'Sleep' });
      const a = await BL.intake.log({ zeit: 'Abend', items: ['Testmittel'], quelle: 'coach' });
      out.a = { pfad: a.pfad, namen: a.namen, zeit: a.zeit, genommen: a.genommen, items: a.doc.items, quelle: a.doc.quelle };
      const err = async (fn) => { try { await fn(); return 'kein Fehler'; } catch (e) { return e.code + ': ' + e.message; } };
      out.mehrdeutig = await err(() => BL.intake.log({ zeit: 'Morgens', items: ['Vitamin'] }));
      out.unbekannt = await err(() => BL.intake.log({ zeit: 'Morgens', items: ['Gibt es nicht'] }));
      out.zeit = await err(() => BL.intake.log({ zeit: 'Nachmittag um vier' }));
      out.leer = await err(() => BL.intake.log({ zeit: 'Mittags' }));
      out.zukunft = await err(() => BL.intake.log({ zeit: 'Morgens', datum: '2099-01-01' }));
      const n = await BL.intake.log({ zeit: 'Morgens', items: ['Vitamin D3'], genommen: false });
      out.n = n.doc.items;
      return out;
    });
    expect(r.syn).toEqual(['Sleep', 'Morgens', 'Pre-Workout', 'Post Workout', null]);
    expect(r.paths).toEqual(['sp_log/' + TODAY + '_sleep']);
    expect(r.a).toMatchObject({ pfad: 'sp_log/' + TODAY + '_sleep', namen: ['Testmittel'], zeit: 'Sleep', genommen: true, quelle: 'coach' });
    expect(r.a.items).toEqual({ mag: false, rx: true });
    expect(r.mehrdeutig).toMatch(/^ambiguous:/);
    expect(r.unbekannt).toMatch(/^not_found:/);
    expect(r.zeit).toMatch(/^invalid_argument:/);
    expect(r.leer).toMatch(/^empty:/);
    expect(r.zukunft).toMatch(/^invalid_argument:/);
    expect(r.n).toEqual({ d3: false, mag: false, k2: false });
  });

  test('Snapshot: supplements.heute je Einnahmezeit (true/false/null) und Adhärenz', async ({ page }) => {
    await start(page);
    await seed(page);
    let s = await page.evaluate(() => BL.snapshot.compute().then((d) => d.supplements));
    expect(s.heute).toEqual({ Morgens: false, Mittags: null, 'Pre-Workout': null, 'Post Workout': null, Sleep: false });
    await page.evaluate(() => BL.intake.log({ zeit: 'Morgens' }));
    s = await page.evaluate(() => BL.snapshot.compute().then((d) => d.supplements));
    expect(s.heute.Morgens).toBe(true);
    expect(s.heute.Sleep).toBe(false);
    expect(s.adhaerenz.t7).toBeGreaterThanOrEqual(0);
  });

  test('Coach log_intake: trägt ein (quelle coach), Rückgängig löscht das Dokument wieder', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await seed(page);
    await grantConsent(page);
    await setMock(page, [{ toolCalls: [{ name: 'log_intake', input: { zeit: 'Morgens', items: ['Vitamin D3'] } }] }, 'Eingetragen.']);
    await openCoach(page);
    await sendText(page, 'Vitamin D3 genommen.');
    await idle(page);
    const d = await getDoc(page, logId('Morgens'));
    expect(d).toBeTruthy();
    expect(d.items.d3).toBe(true);
    expect(d.quelle).toBe('coach');
    const card = co(page).locator('.prop');
    await expect(card).toHaveAttribute('data-status', 'eingetragen');
    await card.locator('[data-act="undo"]').click();
    await expect.poll(() => getDoc(page, logId('Morgens'))).toBeNull();
    expect(errors).toEqual([]);
  });
});

/* ---------- weitere Einnahmezeiten aus den Daten (S2-W1): „Training morgens“ / „Training abends“ ---------- */
const EXTRA = [
  { id: 'kre', name: 'Kreatin', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Training morgens'], dosierung: '5 g' },
  { id: 'prot', name: 'Protein-Pulver', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Training abends'] },
  { id: 'pau', name: 'Pausiert mit Sonderzeit', kategorie: 'Supplement', status: 'pausiert', einnahmezeit: ['Nur pausiert'] }
];
const xId = (slugText, d = TODAY) => 'sp_log/' + d + '_' + slugText;

test.describe('Einnahme-Log: weitere Einnahmezeiten', () => {
  test('Pakete entstehen aus den Zeiten der Daten, in sinnvoller Reihenfolge; pausierte Zeiten bilden kein Paket', async ({ page }) => {
    const errors = await start(page, { size: [320, 700] });
    await seed(page, EXTRA);
    await openHeute(page);
    const zeiten = () => sp(page).locator('.paket').evaluateAll((els) => els.map((e) => e.getAttribute('data-zeit')));
    await expect.poll(zeiten).toEqual(['Morgens', 'Training morgens', 'Training abends', 'Sleep']);
    const tm = sp(page).locator('.paket[data-zeit="Training morgens"]');
    await expect(tm.locator('summary b')).toHaveText('Training morgens');   /* D3 S: Name in der Faltzeile statt h3 */
    await expect(tm).toContainText('Kreatin');
    await expect(tm).toContainText('5 g');
    await expect(sp(page).locator('.paket[data-zeit="Training abends"]')).toContainText('Protein-Pulver');
    await expect(sp(page).locator('.paket[data-zeit="Nur pausiert"]')).toHaveCount(0);
    /* Standardpakete unverändert */
    await expect(sp(page).locator('.paket[data-zeit="Morgens"]')).toContainText('Magnesium-Kombi');
    await expect(sp(page).locator('.paket[data-zeit="Morgens"]')).not.toContainText('Kreatin');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Reihenfolge und Slugs: Standard exakt wie bisher, weitere Zeiten einsortiert, Slug stabil und ohne Kollision mit Standardzeiten', async ({ page }) => {
    await start(page);
    const r = await page.evaluate(() => {
      const I = BL.intake, mk = (z) => ({ id: z, status: 'aktiv', einnahmezeit: [z] });
      const zs = ['Sonstiges', 'Spät abends', 'Mittagsschlaf', 'Früh', 'Nachts', 'Größe & Zeit', 'pre workout'];
      return {
        std: I.ZEITEN.map((z) => I.docId('2026-11-03', z)),
        reihe: I.zeiten(zs.map(mk), []),
        ordnen: I.orderZeiten(['Sleep', 'Ohne Einnahmezeit', 'Training abends', 'Morgens', 'Training morgens', 'Zeit X', 'Training abends']),
        slugs: ['Training morgens', 'Größe & Zeit', 'Straße', 'pre workout', 'Pre-Workout', '  Training   abends ', 'ПОСЛЕ'].map((z) => I.zeitSlug(z)),
        id: I.docId('2026-11-03', 'Training abends', [mk('Training abends')]),
        idOhneDaten: I.docId('2026-11-03', 'Training abends'),
        label: [I.zeitLabel('Training abends'), I.zeitLabel('Pre-Workout')]
      };
    });
    expect(r.std).toEqual(['2026-11-03_morgens', '2026-11-03_mittags', '2026-11-03_pre_workout', '2026-11-03_post_workout', '2026-11-03_sleep']);
    /* Früh -> nach Morgens; Mittagsschlaf -> nach Mittags; Spät abends / Nachts -> vor Sleep; Rest am Ende */
    expect(r.reihe).toEqual(['Morgens', 'Früh', 'Mittags', 'Mittagsschlaf', 'Pre-Workout', 'Post Workout', 'Nachts', 'Spät abends', 'Sleep', 'Größe & Zeit', 'pre workout', 'Sonstiges']);
    expect(r.ordnen).toEqual(['Morgens', 'Training morgens', 'Training abends', 'Sleep', 'Zeit X', 'Ohne Einnahmezeit']);
    expect(r.slugs.slice(0, 6)).toEqual(['training_morgens', 'groesse_zeit', 'strasse', 'zeit_pre_workout', 'pre_workout', 'training_abends']);
    expect(r.slugs[6]).toMatch(/^z[a-z0-9]+$/);
    expect(r.id).toBe('2026-11-03_training_abends');
    expect(r.idOhneDaten).toBeNull();
    expect(r.label[0]).toBe('Training abends');
    expect(r.label[1]).toBe('Pre-Workout');
  });

  test('Abhaken schreibt sp_log/<datum>_training_morgens; „Alles genommen“; Standardpaket bleibt unberührt', async ({ page }) => {
    const errors = await start(page);
    await seed(page, EXTRA);
    await openHeute(page);
    const tm = sp(page).locator('.paket[data-zeit="Training morgens"]');
    await tm.locator('summary').click();   /* D3 S: bedingte Trainingspakete sind Faltzeilen (zu), erst öffnen */
    await tm.locator('.pk-cb[data-it="kre"]').check();
    await expect.poll(() => getDoc(page, xId('training_morgens'))).toBeTruthy();
    const d = await getDoc(page, xId('training_morgens'));
    expect(d).toMatchObject({ datum: TODAY, zeit: 'Training morgens', items: { kre: true }, quelle: 'app' });
    expect(typeof d.t).toBe('number');
    await expect(tm.locator('summary .pk-k')).toContainText('1/1');
    expect(await getDoc(page, logId('Morgens'))).toBeNull();
    /* Alles genommen im Abendpaket */
    const ta = sp(page).locator('.paket[data-zeit="Training abends"]');
    await ta.locator('summary').click();
    await ta.locator('[data-alles="Training abends"]').click();
    await expect.poll(() => getDoc(page, xId('training_abends'))).toBeTruthy();
    expect((await getDoc(page, xId('training_abends'))).items).toEqual({ prot: true });
    await expect(ta.locator('summary .pk-k')).toContainText('1/1');
    /* Haken entfernen */
    await tm.locator('.pk-cb[data-it="kre"]').uncheck();
    await expect.poll(async () => (await getDoc(page, xId('training_morgens'))).items.kre).toBe(false);
    expect(errors).toEqual([]);
  });

  test('Adhärenz, Tagesstatus, Raster und Snapshot zählen die weiteren Zeiten mit', async ({ page }) => {
    const errors = await start(page);
    await seed(page, EXTRA);
    const d1 = shiftDay(-1);
    await page.evaluate(async (d1) => {
      const s = await BL.store('');
      await s.doc('sp_log/' + d1 + '_training_morgens').set({ datum: d1, zeit: 'Training morgens', items: { kre: true }, t: 1, quelle: 'app' });
    }, d1);
    const r = await page.evaluate(async () => {
      const items = (await (await BL.store('')).collection('sp_items').get()).docs.map((x) => Object.assign({ id: x.id }, x.data()));
      const logs = (await (await BL.store('')).collection('sp_log').get()).docs.map((x) => x.data());
      const a = BL.intake.calcAdherence(items, logs, 7);
      const c = BL.intake.calcCells(items, logs, 3);
      return { a, zeilen: c.zeiten.map((z) => z.zeit), snap: (await BL.snapshot.compute()).supplements };
    });
    /* gestern (erster Logtag): Morgens 2 + Training morgens 1 (Dokument vorhanden) + Sleep 2 = 5 geplant, genommen nur Training morgens; Training abends ohne Dokument zählt nicht (bedingtes Paket),
       heute ohne Log-Dokument kein Beitrag. */
    expect(r.a).toMatchObject({ geplant: 5, genommen: 1, prozent: 20, tage: 1 });
    expect(r.zeilen).toEqual(['Morgens', 'Training morgens', 'Training abends', 'Sleep']);
    /* Snapshot: Standardzeiten wie bisher, weitere Zeiten mit Paket zusätzlich, in Anzeigereihenfolge */
    expect(Object.keys(r.snap.heute)).toEqual(['Morgens', 'Training morgens', 'Mittags', 'Pre-Workout', 'Post Workout', 'Training abends', 'Sleep']);
    /* bedingte Trainingspakete ohne Eintrag heute: null (nichts offen), die übrigen wie bisher */
    expect(r.snap.heute).toEqual({ Morgens: false, 'Training morgens': null, Mittags: null, 'Pre-Workout': null, 'Post Workout': null, 'Training abends': null, Sleep: false });
    expect(r.snap.gruppen.map((g) => g.zeit)).toEqual(['Morgens', 'Training morgens', 'Training abends', 'Sleep']);
    /* heute abhaken -> Snapshot und Tagesstatus */
    await page.evaluate(() => BL.intake.log({ zeit: 'Training morgens' }));
    const s2 = await page.evaluate(() => BL.snapshot.compute().then((d) => d.supplements.heute));
    expect(s2['Training morgens']).toBe(true);
    expect(s2['Training abends']).toBe(null);
    /* Heute-Anzeige: Adhärenz stimmt mit der Rechnung überein, Raster zeigt die Zeile */
    await openHeute(page);
    const exp = await page.evaluate(() => BL.intake.adherence(7));
    await expect(sp(page).locator('.adh .adh-c b').first()).toHaveText(exp.prozent + ' %');
    const det = sp(page).locator('#heuteVerlauf');
    await det.locator('summary').click();
    await expect(det.locator('.gr .gl')).toHaveText(['Morgens', 'Training morgens', 'Training abends', 'Sleep']);
    await expect(det.locator('.gr').nth(1).locator('.gx.voll')).toHaveCount(2);                     /* gestern und heute vollständig */
    await expect(det.locator('.gr').nth(2).locator('.gx.voll')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Heute-Karte „Supps & Meds heute“ zeigt Trainingspakete erst mit Eintrag heute (bedingte Pakete)', async ({ page }) => {
    const errors = await start(page);
    await seed(page, EXTRA);
    await go(page, 'uebersicht');
    const row = page.locator('#host-ov [data-ext="einnahme"]');
    await expect(row).toBeVisible({ timeout: 10000 });
    /* Trainingspakete ohne Eintrag heute sind bedingt: kein Chip, nicht in der Summe */
    await expect(row).toContainText('Morgens');
    await expect(row.locator('.pk-sum')).toHaveText('0/4');
    await expect(row).not.toContainText('Training');
    /* mit Eintrag heute (nichts genommen) erscheint das Paket mit Chip */
    await page.evaluate(() => BL.intake.log({ zeit: 'Training abends', genommen: false }));
    await expect(row.locator('.pk-chip[data-zeit="Training abends"]')).toBeVisible();
    await expect(row.locator('.pk-sum')).toHaveText('0/5');
    await expect(row).not.toContainText('Training morgens');
    expect(errors).toEqual([]);
  });

  test('Übersicht: Supplements-Tür zeigt nur Morgen und Abend, nie die weiteren Pakete', async ({ page }) => {
    const errors = await start(page);
    await seed(page, EXTRA);
    await page.evaluate(() => BL.intake.log({ zeit: 'Morgens' }));
    await go(page, 'uebersicht');
    const ov = page.locator('#host-ov');
    await expect(ov.locator('#doors .door #dc-supp')).toHaveText('5 aktiv', { timeout: 10000 });
    await expect(ov.locator('#doors .door #dv-supp')).toHaveText('Morgen · Abend –');        /* Morgens genommen, Sleep offen; keine weiteren Pakete in der Tür */
    await expect(ov.locator('#doors .door #dv-supp [aria-label="Paket genommen"] svg')).toHaveCount(1);
    await expect(ov.locator('#doors .door #dv-supp [aria-label="Paket offen"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('Bearbeiten: weitere Zeiten erscheinen als angehakte Chips und bleiben beim Speichern erhalten (nie stillschweigend verworfen)', async ({ page }) => {
    const errors = await start(page);
    await seed(page, EXTRA.concat([{ id: 'misch', name: 'Mischmittel', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Sleep', 'Training abends', 'Training morgens'] }]));
    await go(page, 'supplements', { sub: 'verwalten' });
    const root = sp(page);
    const NAMEN = { kre: 'Kreatin', misch: 'Mischmittel' };
    /* 2.38: Eintrag bearbeiten ist ein Blatt: Liste, Eintrag, „Bearbeiten“; ein offenes Blatt vorher schließen */
    const edit = async (id) => {
      if (await root.locator('.sheet').count()) { await page.keyboard.press('Escape'); await expect(root.locator('.sheet')).toHaveCount(0); }
      if (id === '__new') { await root.locator('#verwaltenAktion [data-pgo="neu"]').click(); return; }
      await root.locator('#list .mk', { hasText: NAMEN[id] }).first().click();
      await root.locator('[data-pact="edit"]').click();
    };
    await edit('kre');
    const chips = root.locator('#fzeit-group label.fz-extra');
    await expect(chips).toHaveText(['Training morgens']);
    await expect(chips.locator('input')).toBeChecked();
    for (const z of ['Morgens', 'Mittags', 'Pre-Workout', 'Post Workout', 'Sleep']) await expect(root.locator('#fzeit-group label', { hasText: new RegExp('^' + z + '$') }).locator('input')).not.toBeChecked();
    /* nur die Dosierung ändern und speichern: Zeit bleibt */
    await root.locator('#fdos').fill('6 g');
    await root.locator('#f button[type=submit]').click();
    await expect.poll(async () => (await getDoc(page, 'sp_items/kre')).dosierung).toBe('6 g');
    expect((await getDoc(page, 'sp_items/kre')).einnahmezeit).toEqual(['Training morgens']);
    /* Standardzeit dazunehmen: weitere Zeit bleibt, Standardzeit steht davor */
    await edit('kre');
    await root.locator('#fzeit-group label', { hasText: /^Morgens$/ }).locator('input').check();
    await root.locator('#f button[type=submit]').click();
    await expect.poll(async () => (await getDoc(page, 'sp_items/kre')).einnahmezeit).toEqual(['Morgens', 'Training morgens']);
    /* gemischter Eintrag: Standardzeit Sleep und beide weiteren Chips */
    await edit('misch');
    await expect(chips).toHaveText(['Training abends', 'Training morgens']);
    await expect(root.locator('#fzeit-group label', { hasText: /^Sleep$/ }).locator('input')).toBeChecked();
    await root.locator('#f button[type=submit]').click();
    await expect.poll(async () => (await getDoc(page, 'sp_items/misch')).einnahmezeit).toEqual(['Sleep', 'Training abends', 'Training morgens']);
    /* ausdrückliches Abwählen entfernt die Zeit (Entscheidung der Person), Chips eines anderen Eintrags verschwinden beim Wechsel */
    await edit('misch');
    await chips.filter({ hasText: 'Training abends' }).locator('input').uncheck();
    await root.locator('#f button[type=submit]').click();
    await expect.poll(async () => (await getDoc(page, 'sp_items/misch')).einnahmezeit).toEqual(['Sleep', 'Training morgens']);
    await edit('__new');
    await expect(chips).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Verwalten: weitere Zeiten haben eigene Filter-Chips und Gruppen in Reihenfolge; Aktuell zeigt sie als Blöcke', async ({ page }) => {
    const errors = await start(page);
    await seed(page, EXTRA);
    await go(page, 'supplements', { sub: 'verwalten' });
    const root = sp(page);
    const labels = await root.locator('#filters .chip').allTextContents();
    /* Statusfilter vorn, danach die Zeiten in Anzeigereihenfolge (auch „Nur pausiert“ als Zeit eines vorhandenen Eintrags, am Ende) */
    expect(labels.slice(-8)).toEqual(['Morgens', 'Training morgens', 'Mittags', 'Pre-Workout', 'Post Workout', 'Training abends', 'Sleep', 'Nur pausiert']);
    await root.locator('#filters .chip', { hasText: 'Training abends' }).click();
    await expect(root.locator('#list .mk')).toHaveCount(1);
    await expect(root.locator('#list .mk')).toContainText('Protein-Pulver');
    await root.locator('.seg button[data-panel-for="aktuell"]').click();
    const blocks = await root.locator('#plan .plan-block h3').allTextContents();
    expect(blocks.map((b) => b.replace(/\s*\(?\d+\)?\s*$/, '').trim())).toEqual(['Morgens', 'Training morgens', 'Training abends', 'Sleep']);
    expect(errors).toEqual([]);
  });
});

test.describe('Einnahme-Log: weitere Einnahmezeiten (Coach-Vertrag)', () => {
  test('log() und paths() akzeptieren Zeiten aus den Daten (Groß-/Kleinschreibung egal), Daten haben Vorrang vor Synonymen, Unbekanntes bleibt Fehler', async ({ page }) => {
    await start(page);
    await seed(page, EXTRA.concat([{ id: 'ab', name: 'Abendmittel', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Abends'] }]));
    const r = await page.evaluate(async () => {
      const out = {}, I = BL.intake;
      const err = async (fn) => { try { await fn(); return 'kein Fehler'; } catch (e) { return e.code + ': ' + e.message; } };
      const items = await I.loadItems();
      out.norm = [I.normZeit('Training abends', items), I.normZeit('training  ABENDS', items), I.normZeit('Training abends'), I.normZeit('abend'), I.normZeit('Abends', items), I.normZeit('Abends'), I.normZeit('Nur pausiert', items)];
      out.paths = I.paths({ zeit: 'Training abends' }, items);
      out.pathsOhne = await err(() => I.paths({ zeit: 'Training abends' }));
      const a = await I.log({ zeit: 'Training abends', quelle: 'coach' });
      out.a = { pfad: a.pfad, zeit: a.zeit, namen: a.namen, items: a.doc.items, quelle: a.doc.quelle };
      const b = await I.log({ zeit: 'training MORGENS', items: ['Kreatin'], genommen: false });
      out.b = { pfad: b.pfad, items: b.doc.items, zeit: b.doc.zeit };
      const c = await I.log({ zeit: 'Abends' });
      out.c = { pfad: c.pfad, namen: c.namen };
      out.pausiert = await err(() => I.log({ zeit: 'Nur pausiert' }));
      out.fehler = await err(() => I.log({ zeit: 'Nachmittag um vier' }));
      return out;
    });
    expect(r.norm).toEqual(['Training abends', 'Training abends', null, 'Sleep', 'Abends', 'Sleep', null]);
    expect(r.paths).toEqual(['sp_log/' + TODAY + '_training_abends']);
    expect(r.pathsOhne).toMatch(/^invalid_argument:/);
    expect(r.a).toEqual({ pfad: 'sp_log/' + TODAY + '_training_abends', zeit: 'Training abends', namen: ['Protein-Pulver'], items: { prot: true }, quelle: 'coach' });
    expect(r.b).toEqual({ pfad: 'sp_log/' + TODAY + '_training_morgens', items: { kre: false }, zeit: 'Training morgens' });
    expect(r.c).toEqual({ pfad: 'sp_log/' + TODAY + '_abends', namen: ['Abendmittel'] });
    expect(r.pausiert).toMatch(/^invalid_argument:.*Training abends/);
    expect(r.fehler).toMatch(/^invalid_argument:.*Morgens.*Training abends.*Sleep/);
  });

  test('Coach log_intake mit zeit „Training abends“: trägt ein (quelle coach), Rückgängig löscht das Dokument wieder', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await seed(page, EXTRA);
    await grantConsent(page);
    await setMock(page, [{ toolCalls: [{ name: 'log_intake', input: { zeit: 'Training abends', items: ['Protein-Pulver'] } }] }, 'Eingetragen.']);
    await openCoach(page);
    await sendText(page, 'Protein nach dem Training genommen.');
    await idle(page);
    const d = await getDoc(page, xId('training_abends'));
    expect(d).toBeTruthy();
    expect(d).toMatchObject({ datum: TODAY, zeit: 'Training abends', items: { prot: true }, quelle: 'coach' });
    const card = co(page).locator('.prop');
    await expect(card).toHaveAttribute('data-status', 'eingetragen');
    await card.locator('[data-act="undo"]').click();
    await expect.poll(() => getDoc(page, xId('training_abends'))).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Coach log_intake: unbekannte Zeit wird als Werkzeugfehler abgelehnt, ohne Dokument', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await seed(page, EXTRA);
    await grantConsent(page);
    await setMock(page, [{ toolCalls: [{ name: 'log_intake', input: { zeit: 'Nachmittag um vier' } }] }, 'Ungültig.']);
    await openCoach(page);
    await sendText(page, 'Nachmittag genommen.');
    await idle(page);
    expect(await page.evaluate(async () => (await (await BL.store('')).collection('sp_log').get()).docs.length)).toBe(0);
    expect(errors).toEqual([]);
  });
});
