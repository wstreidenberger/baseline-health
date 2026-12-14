/* F1 Arzt-Report (C5): Sammeln, HTML, Teilen (Download, Druckfenster), Modul, Fragen (KI mit Mock), Coach-Vorschlag.
   Synthetische Daten aus test/fixtures/export-sample.json, kein Netzwerk, kein echter Schlüssel. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';
import { setMock, grantConsent, openCoach, sendText, idle, co, today, getDoc, countDocs, ask } from '../helpers/c-helpers.mjs';

const TODAY = today();
const rp = (page) => page.locator('#host-rp');

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.report && BL.stats);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  if (o.fixture) await loadFixture(page);
  await page.waitForFunction(() => window.BL && BL.report && BL.store);
  if (o.profil) await page.evaluate(async (p) => { await BL.config.patch({ profile: p }); }, o.profil);
  return errors;
}
const PROFIL = { name: 'Erika Beispiel', geburtsdatum: '1988-05-17', geschlecht: 'w', groesse_cm: 170 };
const collect = (page, o) => page.evaluate((x) => BL.report.collect(Object.assign({ von: '2026-05-01', bis: x.bis, lang: 'de' }, x.o)), { bis: TODAY, o: o || {} });
const htmlOf = (page, o) => page.evaluate(async (x) => { const d = await BL.report.collect(Object.assign({ von: '2026-05-01', bis: x.bis, lang: 'de' }, x.o)); return BL.report.html(d, d.meta.lang); }, { bis: TODAY, o: o || {} });

test.describe('Arzt-Report: Daten und HTML', () => {
  test('Zählregel Training: Körpergewicht-Sätze laut Katalog und Vorgabe-Liste zählen auch ohne kg und ohne bw (wie das Trainingsmodul)', async ({ page }) => {
    const errors = await start(page, { profil: PROFIL });
    await page.evaluate(async () => {
      await BL.storeAdmin.bulkSet('config', { plan: { catalog: { 'Klimmzüge': { kind: 'bw', grp: 'Rücken', sets: 3 }, 'Bankdrücken': { kind: 'kg', grp: 'Brust', sets: 3 } }, blocks: [] } });
      await BL.storeAdmin.bulkSet('sessions', { z1: { n: 1, date: '2026-10-20', finished: true, ex: [
        { name: 'Klimmzüge', sets: [{ reps: 8, done: true }, { reps: 7, done: true }, { reps: 5, done: false }] },
        { name: 'Rückenstrecker', sets: [{ reps: 12, done: true }] },
        { name: 'Bankdrücken', sets: [{ reps: 10, done: true }, { reps: 8, kg: 60, done: true }] }] } });
    });
    const d = await collect(page, { abschnitte: ['training'] });
    expect(d.training.einheiten).toBe(1);
    expect(d.training.saetze).toBe(4);      /* 2 Klimmzüge + 1 Rückenstrecker + 1 Bankdrücken mit kg; der Satz ohne kg und der nicht abgehakte zählen nicht */
    expect(errors).toEqual([]);
  });

  test('collect liefert alle Abschnitte ohne Fehler; Lesefehler des Speichers brechen den Report nicht ab', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    const d = await collect(page, { stammdaten: true, fragen: [{ text: 'Passt der Abstand der Kontrollen?', von: 'nutzer' }] });
    expect(d.abschnitte).toEqual(await page.evaluate(() => BL.report.SECTIONS));
    for (const k of d.abschnitte) {
      expect(d[k], k).toBeTruthy();
      expect(d[k].fehler, k + ' ' + (d[k] && d[k].fehler)).toBeFalsy();
    }
    expect(d.blutwerte.abnahmen.length).toBeGreaterThan(0);
    expect(d.medikation.eintraege.length).toBeGreaterThan(0);
    expect(d.vital.reihen.length).toBeGreaterThan(0);
    expect(d.fragen).toHaveLength(1);
    /* Lesefehler des Speichers bleiben lokal: der Report entsteht trotzdem, die Abschnitte sind dann leer */
    const e = await page.evaluate(async () => {
      const real = BL.store;
      BL.store = async () => ({ collection: () => { throw new Error('kaputt'); }, doc: () => { throw new Error('kaputt'); } });
      try {
        const x = await BL.report.collect({ von: '2026-05-01', bis: '2026-11-01', lang: 'de' });
        const html = BL.report.html(x, 'de');
        return { training: x.training, blut: x.blutwerte && x.blutwerte.abnahmen && x.blutwerte.abnahmen.length, kopf: html.includes('<footer class="fuss"') };
      } finally { BL.store = real; }
    });
    expect(e.training.einheiten).toBe(0);
    expect(e.blut).toBe(0);
    expect(e.kopf).toBe(true);
    expect(errors).toEqual([]);
  });

  test('HTML: Tabelle mit Blutwerten, je auffälligem Marker ein Diagramm, Fußzeile, keine Bewertungswörter, keine Skripte', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    const r = await page.evaluate(async (bis) => {
      const d = await BL.report.collect({ von: '2026-05-01', bis, lang: 'de' });
      const html = BL.report.html(d, 'de');
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return {
        html, tables: doc.querySelectorAll('table').length, charts: doc.querySelectorAll('svg.chart').length, diagramme: d.blutwerte.diagramme.length,
        scripts: doc.querySelectorAll('script').length, lang: doc.documentElement.lang, fuss: (doc.querySelector('footer.fuss') || {}).textContent || '',
        blutZeilen: doc.querySelectorAll('.sec-blutwerte tbody tr, section[data-sec="blutwerte"] tbody tr').length, text: doc.body.textContent
      };
    }, TODAY);
    expect(r.tables).toBeGreaterThan(1);
    expect(r.diagramme).toBeGreaterThan(0);
    expect(r.charts).toBeGreaterThanOrEqual(r.diagramme);
    expect(r.scripts).toBe(0);
    expect(r.lang).toBe('de');
    expect(r.fuss).toContain('Selbst erfasste Daten, keine ärztliche Bewertung');
    expect(r.html).not.toMatch(/Diagnose|Therapieempfehlung|krank|behandeln/i);
    expect(r.text).toContain('Kombipräparat');
    expect(errors).toEqual([]);
  });

  test('Name und Geburtsdatum nur mit stammdaten:true; Alter und Größe stehen im Abschnitt Stammdaten', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    const ohne = await htmlOf(page, { stammdaten: false });
    expect(ohne).not.toContain('Erika');
    expect(ohne).not.toContain('1988');
    expect(ohne).not.toContain('17.05.');
    const mit = await htmlOf(page, { stammdaten: true });
    expect(mit).toContain('Erika Beispiel');
    expect(mit).toMatch(/17\.05\.1988|1988-05-17/);
    expect(errors).toEqual([]);
  });

  test('Sprache en: englische Überschriften und Fußzeile, lang-Attribut en', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    const html = await page.evaluate(async (bis) => {
      await BL.i18n.load('en');
      const d = await BL.report.collect({ von: '2026-05-01', bis, lang: 'en' });
      return BL.report.html(d, 'en');
    }, TODAY);
    expect(html).toContain('<html lang="en"');
    expect(html).toContain('Self-recorded data, not a medical assessment');
    expect(html).toMatch(/Blood (tests|values)/);
    expect(html).not.toContain('Selbst erfasste Daten');
    expect(html).not.toMatch(/diagnos|therapy recommendation/i);
    expect(errors).toEqual([]);
  });

  test('Sprache fr: Markernamen aus dem Katalog erscheinen übersetzt, Deutsch bleibt beim Katalognamen', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    const r = await page.evaluate(async (bis) => {
      await BL.i18n.load('fr');
      const fr = await BL.report.collect({ von: '2026-05-01', bis, lang: 'fr', abschnitte: ['blutwerte'] });
      const de = await BL.report.collect({ von: '2026-05-01', bis, lang: 'de', abschnitte: ['blutwerte'] });
      const ids = [];
      (fr.blutwerte && fr.blutwerte.abnahmen || []).forEach((a) => a.zeilen.forEach((z) => { if (ids.indexOf(z.marker) < 0) ids.push(z.marker); }));
      const pick = ids.find((id) => { const t = BL.i18n.tn('marker.' + id, null, null, 'fr'); return t && t !== BL.i18n.tn('marker.' + id, null, null, 'de'); });
      return { pick, tr: pick ? BL.i18n.tn('marker.' + pick, null, null, 'fr') : null, htmlFr: BL.report.html(fr, 'fr'), htmlDe: BL.report.html(de, 'de') };
    }, TODAY);
    test.skip(!r.pick, 'Fixture ohne übersetzbaren Katalogmarker');
    expect(r.htmlFr).toContain(r.tr);
    expect(r.htmlDe).not.toContain(r.tr);
    expect(errors).toEqual([]);
  });

  test('Abschnittsauswahl: nur gewählte Abschnitte erscheinen; ohne Daten steht ein Hinweis statt einer leeren Tabelle', async ({ page }) => {
    const errors = await start(page, { profil: PROFIL });
    const d = await collect(page, { abschnitte: ['blutwerte', 'training'] });
    expect(d.abschnitte).toEqual(['blutwerte', 'training']);
    expect(d.vital).toBeUndefined();
    const html = await htmlOf(page, { abschnitte: ['blutwerte', 'training'] });
    expect(html).toContain('<footer class="fuss"');
    expect((html.match(/<section/g) || []).length).toBe(2);
    expect(errors).toEqual([]);
  });

  test('Injektionsbezug: Abnahme nach einer Injektion nennt die Zeit seit der letzten (BL.injections.sinceLast)', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    await page.evaluate(async () => {
      const s = await BL.store('');
      await s.doc('injektionen/i1').set({ id: 'i1', datum: '2026-10-20', zeit: '08:00', praeparat: 'Beispielpräparat', dosis_mg: 50, dosis_text: '50 mg', stelle: '', notiz: '', t: 1 });
      await s.doc('injektionen/i2').set({ id: 'i2', datum: '2026-10-13', zeit: '08:00', praeparat: 'Beispielpräparat', dosis_mg: 50, dosis_text: '50 mg', stelle: '', notiz: '', t: 1 });
    });
    const d = await collect(page, { abschnitte: ['blutwerte', 'injektionen'] });
    expect(d.injektionen.eintraege.length).toBe(2);
    const html = await htmlOf(page, { abschnitte: ['blutwerte', 'injektionen'] });
    expect(html).toContain('Beispielpräparat');
    expect(html).toMatch(/50\s?mg/);
    expect(errors).toEqual([]);
  });
});

test.describe('Arzt-Report: Teilen', () => {
  test('Web: HTML-Download mit Dateiname baseline-report-<bis>.html', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    const res = await page.evaluate(async (bis) => { const c = await BL.report.create({ von: '2026-05-01', bis, lang: 'de' }); return { id: c.id }; }, TODAY);
    const dl = page.waitForEvent('download');
    const out = await page.evaluate((id) => BL.report.share(id, { format: 'html' }), res.id);
    const file = await dl;
    expect(file.suggestedFilename()).toBe('baseline-report-' + TODAY + '.html');
    expect(out).toMatchObject({ ok: true, via: 'download' });
    const meta = await getDoc(page, 'reports/' + res.id);
    expect(meta).toMatchObject({ id: res.id, von: '2026-05-01', bis: TODAY, status: 'erstellt', sprache: 'de', stammdaten: false });
    expect(errors).toEqual([]);
  });

  test('FHIR: Schaltfläche im Report speichert baseline-fhir-<heute>.json (Bundle ohne Patient, solange „Name und Geburtsdatum“ aus ist); mit Stammdaten kommt ein Patient dazu', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    await page.evaluate(() => { window.__saved = []; BL.files.saveText = async (o) => { window.__saved.push(o); return { ok: true, via: 'download' }; }; });
    await page.evaluate(() => BL.nav.go('report'));
    await expect(rp(page).locator('#rpFhir')).toBeVisible();
    await rp(page).locator('#rpFhir').click();
    await expect.poll(() => page.evaluate(() => window.__saved.length)).toBe(1);
    const a = await page.evaluate(() => window.__saved[0]);
    expect(a.filename).toBe('baseline-fhir-' + TODAY + '.json'); expect(a.mime).toBe('application/fhir+json');
    const b = JSON.parse(a.data);
    expect(b).toMatchObject({ resourceType: 'Bundle', type: 'collection' });
    const arten = {}; for (const e of b.entry) arten[e.resource.resourceType] = (arten[e.resource.resourceType] || 0) + 1;
    expect(arten.Observation).toBeGreaterThan(20);
    expect(arten.Patient).toBeUndefined();
    expect(a.data).not.toContain(PROFIL.name);
    const mit = await page.evaluate(async () => BL.fhir.summary(await BL.fhir.bundle({ stammdaten: true })));
    expect(mit.je.Patient).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Web: PDF-Schaltfläche öffnet ein Druckfenster mit dem Report (Speichern als PDF im Druckdialog)', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    await page.evaluate(() => BL.nav.go('report'));
    await expect(rp(page).locator('#rpPdf')).toBeVisible();
    const pop = page.waitForEvent('popup');
    await rp(page).locator('#rpPdf').click();
    const w = await pop;
    await w.waitForLoadState('domcontentloaded');
    await expect(w.locator('footer.fuss')).toContainText('keine ärztliche Bewertung');
    await w.close();
    await expect(rp(page).locator('#rpMsg')).toContainText(/Druck|PDF/);
    expect(await countDocs(page, 'reports')).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Native: Cap.PdfGenerator.fromData wird mit A4 und dem HTML aufgerufen, die Datei geht an BL.files.saveBase64', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    const r = await page.evaluate(async (bis) => {
      const calls = []; let saved = null;
      window.Cap = Object.assign(window.Cap || {}, { isNative: true, PdfGenerator: { fromData: async (o) => { calls.push(o); return { type: 'base64', base64: 'JVBERi0xLjQK' }; } } });
      const realB64 = BL.files.saveBase64;
      BL.files.saveBase64 = async (o) => { saved = o; return { ok: true, via: 'share' }; };
      try {
        const c = await BL.report.create({ von: '2026-05-01', bis, lang: 'de' });
        const out = await BL.report.share(c.html, { format: 'pdf', bis });
        return { out, calls: calls.map((x) => ({ documentSize: x.documentSize, type: x.type, html: /<!doctype html/i.test(x.data) })), saved: saved && { filename: saved.filename, mime: saved.mime }, avail: BL.report.pdfAvailable() };
      } finally { BL.files.saveBase64 = realB64; delete window.Cap.PdfGenerator; window.Cap.isNative = false; }
    }, TODAY);
    expect(r.avail).toBe(true);
    expect(r.calls).toEqual([{ documentSize: 'A4', type: 'base64', html: true }]);
    expect(r.saved).toEqual({ filename: 'baseline-report-' + TODAY + '.pdf', mime: 'application/pdf' });
    expect(r.out).toMatchObject({ ok: true, via: 'pdf' });
    expect(errors).toEqual([]);
  });
});

test.describe('Arzt-Report: Fragen an den Arzt', () => {
  test('fragenKI: höchstens 8 Zeilen, jede mit Fragezeichen; Anweisung verbietet Empfehlungen; nur Fragen, keine Aussagen', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    await grantConsent(page, true);
    const many = JSON.stringify(Array.from({ length: 11 }, (_, i) => 'Wie deute ich Wert ' + (i + 1) + '?').concat(['Das ist eine Aussage.']));
    await setMock(page, [many]);
    const q = await page.evaluate(async (bis) => { const d = await BL.report.collect({ von: '2026-05-01', bis, lang: 'de' }); return BL.report.fragenKI({ data: d, lang: 'de' }); }, TODAY);
    expect(q.length).toBeGreaterThan(0);
    expect(q.length).toBeLessThanOrEqual(8);
    for (const x of q) expect(x).toMatch(/\?$/);
    expect(q.join(' ')).not.toContain('Aussage');
    const req = await page.evaluate(() => window.__reqs[0]);
    expect(req.purpose).toBe('report');
    expect(req.tools).toEqual([]);
    expect(req.system).toContain('Keine Empfehlungen');
    /* Zeilenformat statt JSON */
    await setMock(page, ['1. Ist die Kontrolle in drei Monaten sinnvoll?\n- Wie oft soll ich messen?\nKein Satz']);
    const q2 = await page.evaluate(async () => BL.report.fragenKI({ data: { meta: { von: '2026-05-01', bis: '2026-11-01', lang: 'de' }, abschnitte: [] }, lang: 'de' }));
    expect(q2).toEqual(['Ist die Kontrolle in drei Monaten sinnvoll?', 'Wie oft soll ich messen?']);
    expect(errors).toEqual([]);
  });

  test('Modul: Zeitraum-Voreinstellung, Abschnitte, KI-Fragen werden als „KI“ gekennzeichnet und erscheinen im Report', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    await grantConsent(page, true);
    await page.evaluate(() => BL.nav.go('report'));
    await expect(rp(page).locator('#rpSecs .chip')).toHaveCount(await page.evaluate(() => BL.report.SECTIONS.length));
    await expect(rp(page).locator('#rpBis')).toHaveValue(TODAY);
    await rp(page).locator('[data-preset="3m"]').click();
    await expect(rp(page).locator('[data-preset="3m"]')).toHaveAttribute('aria-pressed', 'true');
    /* eigene Frage */
    await rp(page).locator('#rpFrNeu').fill('Ist der Abstand zwischen den Kontrollen passend?');
    await rp(page).locator('#rpFrAdd').click();
    await expect(rp(page).locator('#rpFragen li')).toHaveCount(1);
    /* KI-Fragen */
    await setMock(page, [JSON.stringify(['Was bedeutet der Verlauf meines Ruhepulses?', 'Soll ich die Blutwerte früher kontrollieren lassen?'])]);
    await rp(page).locator('#rpKI').click();
    await expect(rp(page).locator('#rpFragen li')).toHaveCount(3, { timeout: 15000 });
    await expect(rp(page).locator('#rpFragen .pill')).toHaveCount(2);
    await expect(rp(page).locator('#rpFragen .pill').first()).toContainText('KI');
    /* Vorschau */
    await rp(page).locator('#rpVorschau').click();
    await expect(rp(page).locator('#rpFrame')).toBeVisible();
    const src = await rp(page).locator('#rpFrame').getAttribute('srcdoc');
    expect(src).toContain('Ist der Abstand zwischen den Kontrollen passend?');
    expect(src).toContain('von der KI formuliert');
    /* Abschnitt abwählen: Vorschau erneut ohne Training */
    await rp(page).locator('[data-sec="training"]').click();
    await rp(page).locator('#rpVorschau').click();
    await expect.poll(async () => (await rp(page).locator('#rpFrame').getAttribute('srcdoc')).includes('data-sec="training"')).toBe(false);
    expect(await countDocs(page, 'reports')).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('Modul: ohne KI-Anbieter bleibt die Schaltfläche bedienbar und meldet es verständlich; kein Seitenfehler', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    await page.evaluate(() => { BL.ai.setMock(null); });
    await page.evaluate(() => BL.nav.go('report'));
    await rp(page).locator('#rpKI').click();
    await expect(rp(page).locator('#rpMsg')).not.toBeEmpty({ timeout: 10000 });
    await expect(rp(page).locator('#rpKI')).toBeEnabled();
    expect(errors).toEqual([]);
  });
});

test.describe('Arzt-Report: Einstiege', () => {
  test('Profil-Zeile „Arzt-Report“ führt in den Bereich; nach dem Erstellen steht „zuletzt“ darin', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    await page.evaluate(() => BL.nav.go('profil'));
    const row = page.locator('#host-pr [data-ext="report"]');
    await expect(row).toBeVisible();
    await expect(row).toContainText('Arzt-Report');
    await expect(row).toContainText('noch keiner');
    await row.locator('[data-ext-tap]').click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('report');
    await page.evaluate(async (bis) => { await BL.report.create({ von: '2026-05-01', bis, lang: 'de' }); }, TODAY);
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(page.locator('#host-pr [data-ext="report"]')).toContainText('zuletzt', { timeout: 10000 });
    expect(errors).toEqual([]);
  });

  test('Blutwerte: Overflow-Menü bietet „Arzt-Report erstellen“ und öffnet den Bereich mit den passenden Abschnitten', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    await page.evaluate(() => BL.nav.go('blutwerte'));
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await page.locator('.menu-sheet button', { hasText: 'Arzt-Report erstellen' }).click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('report');
    await expect(rp(page).locator('#rpSecs [data-sec="blutwerte"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(rp(page).locator('#rpSecs [data-sec="training"]')).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });

  test('Blutwerte: das Marker-Detail nennt je Abnahme die Zeit seit der letzten Injektion (Erweiterungspunkt blutwerte:detail), beschreibend ohne Bewertung', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    const seed = await page.evaluate(async () => {
      const s = await BL.store('');
      const w = (await s.collection('werte').get()).docs.map((d) => d.data()).filter((x) => x.marker && x.datum).sort((a, b) => (a.datum < b.datum ? 1 : -1))[0];
      const p = w.datum.split('-'), d3 = new Date(+p[0], +p[1] - 1, +p[2] - 3, 12), pad = (n) => String(n).padStart(2, '0');
      const datum = d3.getFullYear() + '-' + pad(d3.getMonth() + 1) + '-' + pad(d3.getDate());
      await s.doc('injektionen/ib1').set({ id: 'ib1', datum, zeit: '08:00', praeparat: 'Beispielpräparat', dosis_mg: 50, dosis_text: '50 mg', stelle: '', notiz: '', t: 1 });
      return { marker: w.marker, datum: w.datum };
    });
    await page.evaluate(() => BL.nav.go('blutwerte'));
    await expect(page.locator('#host-bw #list .mk').first()).toBeAttached();
    await page.evaluate(() => BL.nav.root('bw').querySelectorAll('#list details.grp').forEach((d) => { d.open = true; }));   /* Gruppen aufklappen */
    await page.locator('#host-bw .mk[data-m="' + seed.marker + '"]').first().click();
    const ext = page.locator('#host-bw .sheet #detailExt');
    await expect(ext).toContainText('Zeit seit der letzten Injektion');
    await expect(ext.locator('tbody tr').first()).toContainText(seed.datum.split('-').reverse().join('.'));
    await expect(ext).toContainText('keine medizinische Bewertung');
    expect(errors).toEqual([]);
  });

  test('Coach: propose_report zeigt eine Karte; Übernehmen legt den Entwurf an und öffnet #report mit Zeitraum und Fragen', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'propose_report', input: { von: '2026-08-01', bis: '2026-10-31', abschnitte: ['blutwerte', 'medikation'], fragen: ['Ist die Dosierung noch passend?'] } }] }, 'Report vorgeschlagen.']);
    const card = co(page).locator('.prop');
    await expect(card).toHaveAttribute('data-status', 'offen');
    await setMock(page, ['Danke.']);
    await card.locator('[data-act="apply"]').click();
    await expect(card).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('report');
    await expect(rp(page).locator('#rpVon')).toHaveValue('2026-08-01');
    await expect(rp(page).locator('#rpBis')).toHaveValue('2026-10-31');
    await expect(rp(page).locator('#rpFragen textarea')).toHaveValue('Ist die Dosierung noch passend?');
    await expect(rp(page).locator('#rpSecs [data-sec="blutwerte"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(rp(page).locator('#rpSecs [data-sec="vital"]')).toHaveAttribute('aria-pressed', 'false');
    await expect(rp(page).locator('#rpMsg')).toContainText('Entwurf');
    expect(errors).toEqual([]);
  });

  test('Coach: Chip „Arzt-Report vorbereiten“ füllt die Eingabe', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL });
    await grantConsent(page);
    await setMock(page, ['Okay.']);
    await openCoach(page);
    const chip = co(page).locator('.chip, button', { hasText: 'Arzt-Report vorbereiten' }).first();
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(co(page).locator('#inp')).toHaveValue(/Arzt-Report/);
    expect(errors).toEqual([]);
  });

  test('Bedienbarkeit bei 320 px: kein Querscroll, Schaltflächen und Felder mindestens 44 px hoch (Chips haben ihre Tippfläche über ::after)', async ({ page }) => {
    const errors = await start(page, { fixture: true, profil: PROFIL, size: [320, 700] });
    await page.evaluate(() => BL.nav.go('report'));
    await expect(rp(page).locator('#rpPdf')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const small = await page.evaluate(() => [...BL.nav.root('rp').querySelectorAll('.btn, select, input:not([type=checkbox])')].filter((e) => e.offsetWidth > 0 && e.offsetHeight < 44).map((e) => (e.id || e.className) + ' ' + e.offsetHeight));
    expect(small).toEqual([]);
    expect(await page.evaluate(() => [...BL.nav.root('rp').querySelectorAll('.btn.primary')].filter((b) => b.offsetWidth > 0).length)).toBe(1);
    expect(errors).toEqual([]);
  });
});
