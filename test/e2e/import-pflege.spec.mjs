/* Pflege-Etikett per Foto (Plan 1.8, P4): BL.importer.startPf, Coach mit Anhang und Art pf_produkte, Vorschau, Übernehmen, Toast „Öffnen“.
   Alles gegen BL.ai.setMock, nur synthetische Bilder und Daten, kein Netzwerk.
   Der Weg aus dem Produkt-Blatt (Knopf „Inhaltsstoffe per Foto lesen“, P2) läuft seit dem Merge mit P2; fehlt tpl-pf, schlägt er fehl (kein Überspringen). */
import { test, expect } from '@playwright/test';
import { openApp, setMock, co, openCoach, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const ROW = { name: 'Testserum Nacht', marke: 'Beispielmarke', typ: 'serum', stellen: ['gesicht'], inci: ['Aqua', 'Glycerin', 'Niacinamide', 'Parfum'] };

/** synthetisches Etikettenbild (Canvas, ein paar Textzeilen), JPEG als Base64 */
async function foto(page, name = 'etikett.jpg') {
  return page.evaluate((name) => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 420;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 420); g.fillStyle = '#000'; g.font = '28px sans-serif';
    ['INGREDIENTS:', 'Aqua, Glycerin,', 'Niacinamide, Parfum'].forEach((t, i) => g.fillText(t, 30, 80 + i * 60));
    return { name, mime: 'image/jpeg', base64: c.toDataURL('image/jpeg', 0.8).split(',')[1] };
  }, name);
}
const start = (page, f) => page.evaluate((f) => BL.importer.startPf(document.body, { foto: f }), f);
const card = (page) => co(page).locator('.prop[data-tool="propose_import"]');
const produkte = (page) => page.evaluate(async () => {
  const s = await (await BL.store('')).collection('pf_produkte').get(); const o = {}; s.forEach((d) => { o[d.id] = d.data(); }); return o;
});
const seedProdukt = (page, id, doc) => page.evaluate(async ([id, doc]) => { await (await BL.store('')).doc('pf_produkte/' + id).set(doc); }, [id, doc]);
const toast = (page) => page.locator('#toasts .toast');

async function vorschau(page, rows = [ROW], hinweise = ['Rückseite unscharf']) {
  await setMock(page, [{ toolCalls: [{ name: 'propose_import', input: { kind: 'pf_produkte', quelle: 'Etikett', rows, hinweise } }] }, 'Ich habe das Etikett gelesen. Bitte prüfe die Vorschau.']);
  await grantConsent(page);
  await start(page, await foto(page));
  await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
  await sendText(page, 'Bitte lies das Etikett ein.');
  await expect(card(page)).toBeVisible({ timeout: 20000 });
  await idle(page);
}

test.describe('Pflege-Etikett per Foto (P4)', () => {
  test('startPf öffnet den Coach mit Foto und vorgewählter Art; gesendet wird erst auf Senden', async ({ page }) => {
    const errors = await openApp(page);
    await setMock(page, []);
    await grantConsent(page);
    const f = await foto(page);
    const r = await start(page, f);
    expect(r.ok).toBe(true);
    await openCoach(page);
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
    await expect(co(page).locator('#atts .chip')).toContainText('etikett.jpg');
    await expect(co(page).locator('#kinds')).toBeVisible();
    const k = co(page).locator('#kinds [data-kind="pf_produkte"]');
    await expect(k).toHaveText('Pflege-Etikett');
    await expect(k).toHaveAttribute('aria-pressed', 'true');
    await expect(co(page).locator('#kinds [data-kind=""]')).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => window.__reqs.length)).toBe(0);   // nichts an die KI gegangen
    expect(Object.keys(await produkte(page))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Vorschau: Spalten, aufklappbare INCI-Liste, Hinweis ohne Bewertung; Foto und nur propose_import gehen an das Modell; Schreiben erst nach Übernehmen', async ({ page }) => {
    const errors = await openApp(page);
    await vorschau(page);
    await expect(card(page).locator('.impc')).toHaveCount(0);   // eine Zeile: kein Zähler, der Status steht in der Zeile
    await expect(card(page).locator('tr[data-row="0"] .pill')).toContainText('neu');
    await expect(card(page).locator('thead th')).toHaveText(['Name', 'Marke', 'Typ', 'Körperstelle', 'Inhaltsstoffe', 'Status', '']);
    const r0 = card(page).locator('tr[data-row="0"]');
    await expect(r0).toHaveClass(/st-neu/);
    await expect(r0.locator('input[data-edit="name"]')).toHaveValue('Testserum Nacht');
    await expect(r0).toContainText('Serum');
    await expect(r0).toContainText('Gesicht');
    const sum = r0.locator('details.inci summary');
    await expect(sum).toHaveText('4 Inhaltsstoffe');
    expect((await sum.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expect(r0.locator('details.inci p')).toBeHidden();
    await sum.click();
    await expect(r0.locator('details.inci p')).toHaveText('Aqua, Glycerin, Niacinamide, Parfum');
    await expect(card(page)).toContainText('Liste wie auf dem Etikett erkannt, bitte prüfen. Keine Bewertung durch die App.');
    await expect(card(page)).toContainText('Rückseite unscharf');
    // Anfrage an das Modell
    const reqs = await page.evaluate(() => window.__reqs);
    expect(reqs[0].tools).toEqual(['propose_import']);
    expect(reqs[0].images).toBe(1);
    expect(reqs[0].system).toContain("kind 'pf_produkte'");
    expect(reqs[0].system).toMatch(/keine Bewertung, keine Empfehlung/);
    expect(reqs[0].purpose).toBe('import');
    // bis hierhin nichts geschrieben
    expect(Object.keys(await produkte(page))).toEqual([]);
    expect(await page.evaluate(async () => (await (await BL.store('')).collection('importe').get()).size)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Übernehmen schreibt das Produkt (import, foto_ki, aktiv); Toast „Produkt übernommen“ mit „Öffnen“ führt nach Haut & Pflege', async ({ page }) => {
    const errors = await openApp(page);
    await vorschau(page);
    await card(page).locator('[data-act="apply"]').click();
    await expect(card(page)).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    const p = await produkte(page);
    expect(Object.keys(p)).toEqual(['testserum_nacht']);
    expect(p.testserum_nacht).toMatchObject({ name: 'Testserum Nacht', marke: 'Beispielmarke', typ: 'serum', stellen: ['gesicht'], inci: ROW.inci, quelle: 'import', inci_quelle: 'foto_ki', status: 'aktiv', rx: false, hat_bild: false });
    expect(p.testserum_nacht).not.toHaveProperty('sp_item');
    const imp = await page.evaluate(async () => { const s = await (await BL.store('')).collection('importe').get(); const a = []; s.forEach((d) => a.push(d.data())); return a; });
    expect(imp).toHaveLength(1);
    expect(imp[0]).toMatchObject({ kind: 'pf_produkte', n: 1, ids: ['testserum_nacht'] });
    // kein Bild im Produkt, keine Verknüpfung mit Supps & Meds
    expect(await page.evaluate(async () => (await (await BL.store('')).collection('pf_img').get()).size)).toBe(0);
    expect(await page.evaluate(async () => (await (await BL.store('sp_')).collection('items').get()).size)).toBe(0);
    await expect(toast(page).filter({ hasText: 'Produkt übernommen' })).toBeVisible();
    await toast(page).filter({ hasText: 'Produkt übernommen' }).getByRole('button', { name: 'Öffnen' }).click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('pflege');
    expect(errors).toEqual([]);
  });

  test('Zelle bearbeiten: geänderter Name bestimmt die ID', async ({ page }) => {
    await openApp(page);
    await vorschau(page);
    const inp = card(page).locator('tr[data-row="0"] input[data-edit="name"]');
    await inp.fill('Testserum Tag');
    await inp.blur();
    await expect(card(page).locator('tr[data-row="0"] input[data-edit="name"]')).toHaveValue('Testserum Tag');
    await card(page).locator('[data-act="apply"]').click();
    await expect(card(page)).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    expect(Object.keys(await produkte(page))).toEqual(['testserum_tag']);
  });

  test('Dublette: Zeile markiert, Diff sichtbar; ohne „Aktualisieren“ wird nichts geschrieben, mit „Aktualisieren“ ersetzt die INCI und der Rest bleibt', async ({ page }) => {
    await openApp(page);
    await seedProdukt(page, 'serum_ab12', { name: 'Testserum Nacht', marke: '', typ: 'sonstiges', stellen: ['haare'], inci: ['Aqua'], inci_quelle: 'manuell', rx: true, status: 'pausiert', thumb: null, hat_bild: false, notiz: 'meine Notiz', erstellt: '2026-11-01T08:00:00.000Z', t: 1, quelle: 'app' });
    await vorschau(page);
    const r0 = card(page).locator('tr[data-row="0"]');
    await expect(r0).toHaveClass(/st-dublette/);
    await expect(card(page).locator('tr[data-row="0"] .pill')).toContainText('Dublette');
    await expect(r0).toContainText('Inhaltsstoffe: 1 → 4 (werden ersetzt)');
    await expect(r0).toContainText('Marke: Beispielmarke ergänzen');
    await expect(card(page).locator('[data-act="apply"]')).toBeDisabled();
    await r0.locator('[data-act="rowmode"]').click();
    await expect(card(page).locator('tr[data-row="0"]')).toHaveClass(/st-neu/);
    await card(page).locator('[data-act="apply"]').click();
    await expect(card(page)).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    const p = await produkte(page);
    expect(Object.keys(p)).toEqual(['serum_ab12']);
    expect(p.serum_ab12).toMatchObject({ inci: ROW.inci, inci_quelle: 'foto_ki', marke: 'Beispielmarke', typ: 'serum', rx: true, status: 'pausiert', notiz: 'meine Notiz', quelle: 'app' });
    expect(p.serum_ab12.stellen.slice().sort()).toEqual(['gesicht', 'haare']);
  });

  test('unbekannter Typ, leere Stellen, INCI als Text: Vorschau zeigt „Sonstiges“, Übernehmen schreibt gültige Daten', async ({ page }) => {
    await openApp(page);
    await vorschau(page, [{ name: 'Rätselcreme', typ: 'Zauberstab', stellen: [], inci: 'Aqua, Glycerin;\nParfum' }], []);
    const r0 = card(page).locator('tr[data-row="0"]');
    await expect(r0).toContainText('Sonstiges');
    await expect(r0.locator('details.inci summary')).toHaveText('3 Inhaltsstoffe');
    await expect(card(page)).toContainText('Typ „Zauberstab“ unbekannt');
    await card(page).locator('[data-act="apply"]').click();
    await expect(card(page)).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    const p = (await produkte(page)).raetselcreme;
    expect(p).toMatchObject({ typ: 'sonstiges', stellen: ['sonstiges'], inci: ['Aqua', 'Glycerin', 'Parfum'] });
  });

  test('Premium-Schranke: gesperrt -> kein Coach-Anhang, kein Aufruf', async ({ page }) => {
    await openApp(page);
    await setMock(page, []);
    await page.evaluate(() => BL.premium.setTiers({ coach_import: 'premium' }));
    const r = await start(page, await foto(page));
    expect(r).toEqual({ ok: false, reason: 'premium' });
    await expect.poll(() => page.evaluate(() => BL.nav.current())).not.toBe('coach');
    expect(await page.evaluate(() => window.__reqs.length)).toBe(0);
  });

  test('ohne eigene KI: Coach-Anhang-Knopf nennt „Pflege-Etikett“; Auswahl führt zur Claude-Übergabe (Verbindungsblatt); Handoff-Text', async ({ page }) => {
    await openApp(page);
    await openCoach(page);
    const launcher = await page.evaluate(async () => { const s = await BL.ai.status(); return !s.configured && !!(BL.handoff && BL.handoff.available()); });
    expect(launcher).toBe(true);
    await co(page).locator('#attach').click();
    const item = page.locator('.sheet[role="dialog"] button, #host-co .sheet[role="dialog"] button').filter({ hasText: 'Pflege-Etikett' }).first();
    await expect(item).toBeVisible();
    await item.click();
    await expect(page.getByText('Claude mit Baseline verbinden').first()).toBeVisible({ timeout: 5000 });
    const prompt = await page.evaluate(() => BL.handoff.importPrompt('pf_produkte'));
    expect(prompt).toContain('das Etikett eines Pflegeprodukts');
    expect(prompt).toContain('kind "pf_produkte"');
  });

  test('startPf ohne eigene KI: keine Navigation in den Coach (Übergabe statt Anhang)', async ({ page }) => {
    await openApp(page);
    const r = await start(page, await foto(page));
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('connector');
    expect(await page.evaluate(() => BL.nav.current())).not.toBe('coach');
  });

  test('Importer-Aufzählung enthält pf_produkte; Coach-Werkzeug propose_import nennt die Art', async ({ page }) => {
    await openApp(page);
    const kinds = await page.evaluate(() => ({ k: BL.importer.kinds, t: BL.tools.list().find((t) => t.name === 'propose_import').inputSchema.properties.kind.enum }));
    expect(kinds.k).toContain('pf_produkte');
    expect(kinds.t).toContain('pf_produkte');
  });
});

test.describe('Aus dem Produkt-Blatt (nach Merge mit P2)', () => {
  test('„Inhaltsstoffe per Foto lesen“ im Produkt-Blatt -> Coach -> Vorschau -> Übernehmen -> „Öffnen“ zeigt INCI und behält den eingetippten Namen', async ({ page }) => {
    await openApp(page);
    expect(await page.evaluate(() => !!document.getElementById('tpl-pf')), 'Modul Haut & Pflege (tpl-pf) fehlt').toBe(true);
    await setMock(page, [{ toolCalls: [{ name: 'propose_import', input: { kind: 'pf_produkte', rows: [{ ...ROW, name: 'Serum aus Etikett' }] } }] }, 'Vorschau bereit.']);
    await grantConsent(page);
    await page.evaluate(() => BL.nav.go('pflege:produkte'));
    await page.waitForFunction(() => window.BL && BL.pflegeUi && BL.pflegeUi.openProdukt);
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    const sheet = page.locator('#host-pf .sheet[role="dialog"]');
    await sheet.locator('[data-f="name"]').fill('Mein Serum');
    const ki = sheet.locator('[data-ki-btn]');
    await expect(ki).toBeVisible();
    await expect(ki).toContainText('Inhaltsstoffe per Foto lesen');
    await ki.click();
    const chooser = page.waitForEvent('filechooser');
    await page.locator('button[data-menu]').filter({ hasText: 'Aus Galerie' }).click();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await (await chooser).setFiles({ name: 'etikett.png', mimeType: 'image/png', buffer: png });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 15000 });
    await expect(co(page).locator('#kinds [data-kind="pf_produkte"]')).toHaveAttribute('aria-pressed', 'true');
    await sendText(page, 'Bitte lies das Etikett ein.');
    await expect(card(page)).toBeVisible({ timeout: 20000 });
    await idle(page);
    await card(page).locator('[data-act="apply"]').click();
    await expect(card(page)).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    await toast(page).filter({ hasText: 'Produkt übernommen' }).getByRole('button', { name: 'Öffnen' }).click();
    const blatt = page.locator('#host-pf .sheet[role="dialog"]');
    await expect(blatt.locator('[data-f="name"]')).toHaveValue('Mein Serum');
    await expect(blatt.locator('[data-f="inci"]')).toHaveValue(ROW.inci.join('\n'));
  });

  test('ohne Bildunterstützung fehlt der Knopf im Produkt-Blatt', async ({ page }) => {
    await openApp(page);
    expect(await page.evaluate(() => !!document.getElementById('tpl-pf')), 'Modul Haut & Pflege (tpl-pf) fehlt').toBe(true);
    await page.evaluate(() => { BL.ai.supports = async () => false; });
    await page.evaluate(() => BL.nav.go('pflege:produkte'));
    await page.waitForFunction(() => window.BL && BL.pflegeUi && BL.pflegeUi.openProdukt);
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    const sheet = page.locator('#host-pf .sheet[role="dialog"]');
    await expect(sheet.locator('[data-f="name"]')).toBeVisible();
    await expect(sheet.locator('[data-ki-btn]')).toBeHidden();
  });
});

/* ---------- Behebung 1.8.0, F-1: Inhaltsstoffe per Foto für ein bestehendes Produkt ---------- */
test.describe('Bestehendes Produkt: Import aus dem Produkt-Blatt (F-1)', () => {
  const PID = 'creme_abend_ab12';
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const sheet = (page) => page.locator('#host-pf .sheet[role="dialog"]');
  const doc = (page, p) => page.evaluate(async (x) => { const s = await (await BL.store('')).doc(x).get(); return s.exists ? s.data() : null; }, p);

  async function seed(page) {
    await page.evaluate(async (pid) => {
      await BL.care.saveProdukt({ id: pid, name: 'Creme Abend', marke: '', typ: 'creme', stellen: ['gesicht'], inci: [] });
      await BL.care.saveRoutine({ id: 'gesicht_r1', name: 'Gesicht', schritte: [{ produkt: pid, text: '', produkt_name: 'Creme Abend', hinweis: '' }], rhythmus: { art: 'taeglich', slots: ['abends'] }, seit: '2026-10-01' });
    }, PID);
  }
  /** Blatt des Produkts öffnen, Foto wählen, im Coach senden, Vorschau abwarten */
  async function bisVorschau(page, rows) {
    await setMock(page, [{ toolCalls: [{ name: 'propose_import', input: { kind: 'pf_produkte', rows } }] }, 'Vorschau bereit.']);
    await grantConsent(page);
    await page.evaluate(() => BL.nav.go('pflege:produkte'));
    await page.waitForFunction(() => window.BL && BL.pflegeUi && BL.pflegeUi.openProdukt);
    await seed(page);
    await page.evaluate((pid) => BL.pflegeUi.openProdukt(pid), PID);
    await expect(sheet(page).locator('[data-f="name"]')).toHaveValue('Creme Abend');
    await sheet(page).locator('[data-ki-btn]').click();
    const chooser = page.waitForEvent('filechooser');
    await page.locator('button[data-menu]').filter({ hasText: 'Aus Galerie' }).click();
    await (await chooser).setFiles({ name: 'etikett.png', mimeType: 'image/png', buffer: png });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 15000 });
    await sendText(page, 'Bitte lies das Etikett ein.');
    await expect(card(page)).toBeVisible({ timeout: 20000 });
    await idle(page);
  }
  async function aktualisieren(page) {
    const r0 = card(page).locator('tr[data-row="0"]');
    await expect(r0).toHaveClass(/st-dublette/);
    await r0.locator('[data-act="rowmode"]').click();
    await expect(card(page).locator('tr[data-row="0"]')).toHaveClass(/st-neu/);
    await card(page).locator('[data-act="apply"]').click();
    await expect(card(page)).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
  }
  const alle = (page) => produkte(page).then((p) => Object.entries(p));

  test('Dublette (gleicher Name) aktualisieren: Blatt nach „Öffnen“ zeigt die INCI, Speichern behält sie, Routine zeigt weiter auf das Produkt', async ({ page }) => {
    const errors = await openApp(page);
    await bisVorschau(page, [{ name: 'Creme Abend', typ: 'creme', stellen: ['gesicht'], inci: ['Aqua', 'Shea Butter', 'Tocopherol'] }]);
    await aktualisieren(page);
    expect((await produkte(page))[PID].inci).toEqual(['Aqua', 'Shea Butter', 'Tocopherol']);
    await toast(page).filter({ hasText: 'Produkt übernommen' }).getByRole('button', { name: 'Öffnen' }).click();
    await expect(sheet(page).locator('h2')).toHaveText('Produkt bearbeiten');
    await expect(sheet(page).locator('[data-f="name"]')).toHaveValue('Creme Abend');
    await expect(sheet(page).locator('[data-f="inci"]')).toHaveValue('Aqua\nShea Butter\nTocopherol');
    await sheet(page).locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    await page.waitForTimeout(800);
    await expect(sheet(page)).toHaveCount(0);
    const p = await alle(page);
    expect(p.map(([k]) => k)).toEqual([PID]);
    expect(p[0][1]).toMatchObject({ name: 'Creme Abend', inci: ['Aqua', 'Shea Butter', 'Tocopherol'], inci_quelle: 'foto_ki' });
    expect((await doc(page, 'pf_routinen/gesicht_r1')).schritte[0].produkt).toBe(PID);
    expect(errors).toEqual([]);
  });

  test('Etikett mit anderem Namen: aktualisiert genau dieses Produkt (gleiche ID), legt kein zweites an; Blatt trägt den eigenen Namen und die INCI', async ({ page }) => {
    const errors = await openApp(page);
    await bisVorschau(page, [{ name: 'Feuchtigkeitscreme Nacht', marke: 'Hersteller', typ: 'creme', stellen: ['gesicht'], inci: ['Aqua', 'Glycerin', 'Ceramide NP'] }]);
    await expect(card(page).locator('tr[data-row="0"]')).toContainText('Geht in das Produkt „Creme Abend“');
    await aktualisieren(page);
    await toast(page).filter({ hasText: 'Produkt übernommen' }).getByRole('button', { name: 'Öffnen' }).click();
    await expect(sheet(page).locator('h2')).toHaveText('Produkt bearbeiten');
    await expect(sheet(page).locator('[data-f="name"]')).toHaveValue('Creme Abend');
    await expect(sheet(page).locator('[data-f="inci"]')).toHaveValue('Aqua\nGlycerin\nCeramide NP');
    await sheet(page).locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    await page.waitForTimeout(800);
    const p = await alle(page);
    expect(p.map(([k]) => k)).toEqual([PID]);   // kein zweites Produkt
    expect(p[0][1]).toMatchObject({ name: 'Creme Abend', marke: 'Hersteller', inci: ['Aqua', 'Glycerin', 'Ceramide NP'], inci_quelle: 'foto_ki' });
    expect((await doc(page, 'pf_routinen/gesicht_r1')).schritte[0].produkt).toBe(PID);
    expect(await page.evaluate(() => sessionStorage.getItem('bl.pf.entwurf'))).toBeNull();
    expect(errors).toEqual([]);
  });

  test('ohne „Aktualisieren“ wird nichts geschrieben (auch bei anderem Etikettnamen)', async ({ page }) => {
    await openApp(page);
    await bisVorschau(page, [{ name: 'Feuchtigkeitscreme Nacht', typ: 'creme', stellen: ['gesicht'], inci: ['Aqua', 'Glycerin'] }]);
    await expect(card(page).locator('[data-act="apply"]')).toBeDisabled();
    const p = await alle(page);
    expect(p.map(([k]) => k)).toEqual([PID]);
    expect(p[0][1].inci).toEqual([]);
  });
});
