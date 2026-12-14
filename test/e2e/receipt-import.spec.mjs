/* Einkaufs-Import (Paket P6, docs/ONBOARDING-PLAN.md F.3, G.6): Weg (a) Bon-PDF einlesen (Textweg ohne pdf.js über den Testhaken BL.receipt.importText,
   ein Lauf mit echter PDF und pdf.js), Vorschau-Blatt, Basis-DB-Abgleich, Übernehmen, Dublettenwarnung; Weg (b) Einkauf per KI-Sitzung ohne und mit Cloud.
   Daten: nur das synthetische Beispiel (test/fixtures/export-sample.json) und die erfundenen Fixtures in test/fixtures/receipts. Kein Netz.
   Hinweis: Die Basis-Zeile „Skyr natur“ hat die Id `skyr` (nicht `skyr_natur`, wie im Plan angenommen); das eigene Lebensmittel der Fixture heißt `skyr_natur`. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';
import { openApp as coOpenApp, setMock, co, openCoach, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const settle = (page, ms = 500) => page.waitForTimeout(ms);
const go = (page, tok) => page.evaluate((t) => BL.nav.go(t), tok);
const dump = (page, coll) => page.evaluate((c) => BL.storeAdmin.dump(c), coll);
const ER = '#host-er';
const fix = (name) => fs.readFileSync(path.join(import.meta.dirname, '..', 'fixtures', 'receipts', name), 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n');
const EBON = fix('rewe-ebon-1.txt');

async function openApp(page, { lang = 'de' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (l) => { await BL.backup.markStarted(); try { localStorage.removeItem('bl.lang'); localStorage.removeItem('ernaehrung_activeTag'); localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config && BL.nutri && BL.receipt);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
async function openEr(page) {
  await go(page, 'ernaehrung');
  await page.waitForSelector(`${ER} #hdToday`, { state: 'attached' });
  await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
  await settle(page, 600);
}
const wipe = (page, colls) => page.evaluate(async (cs) => {
  const s = await BL.store('');
  for (const c of cs) { const q = await s.collection(c).get(); for (const d of q.docs) await s.doc(c + '/' + d.id).delete(); }
}, colls);
const sheet = (page) => page.locator(`${ER} .sheet`).last();
const rowsOf = (page) => sheet(page).locator('.rc-row');
const importText = (page, text) => page.evaluate((t) => BL.receipt.importText(t).then((r) => ({ ok: r.ok, codes: r.res.codes })), text);

/* kleine PDF aus Textzeilen (Helvetica, nur ASCII): Segmente mit Lücken von zwei oder mehr Leerzeichen werden an ihrer Spalte gesetzt */
function makePdf(textLines) {
  const esc = (s) => s.replace(/[\\()]/g, (m) => '\\' + m);
  const ops = [];
  textLines.filter((l) => /^[\x20-\x7e]+$/.test(l)).forEach((line, i) => {
    const y = 790 - i * 11, re = /\S+(?: \S+)*/g;
    let m;
    while ((m = re.exec(line))) ops.push(`BT /F1 9 Tf ${(20 + m.index * 4.6).toFixed(1)} ${y} Td (${esc(m[0])}) Tj ET`);
  });
  const content = ops.join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 800] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

test.describe('Bon-PDF einlesen: Textweg (ohne pdf.js)', () => {
  test('Vorschau mit Zeilen, Basis-Abgleich „ja! Skyr Natur 500g“, Übernehmen schreibt einkaeufe und legt das Basis-Lebensmittel an, zweiter Import warnt vor Dubletten', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await wipe(page, ['lebensmittel', 'einkaeufe']);
    await openEr(page);
    const r = await importText(page, EBON);
    expect(r.ok).toBe(true);
    await expect(sheet(page)).toContainText('Einkauf prüfen');
    await expect(sheet(page)).toContainText('REWE eBon (PDF)');
    await expect(sheet(page)).toContainText('Summe 19,28 EUR');
    await expect(rowsOf(page)).toHaveCount(7);
    await expect(sheet(page).locator('[data-rc="date"]')).toHaveValue('2026-11-02');
    const skyr = rowsOf(page).filter({ hasText: 'Ja! Skyr Natur 500g' });
    await expect(skyr).toContainText('4 Stück · 5,16 EUR');
    await expect(skyr).toContainText('Nährwerte aus der Basis übernehmen: Skyr natur');
    await expect(rowsOf(page).filter({ hasText: 'Bio Bananen' })).toContainText('0,732 kg · 2,19 EUR');
    await expect(sheet(page).locator('[data-rc="aus"]')).toContainText('3 Positionen ausgelassen');
    await expect(sheet(page).locator('[data-rc="notes"] .msg')).toHaveCount(0);
    await expect(sheet(page).locator('[data-rc="apply"]')).toHaveText('7 Zeilen übernehmen');
    expect(Object.keys(await dump(page, 'einkaeufe'))).toHaveLength(0);   // vor „Übernehmen“ ist nichts gespeichert

    await sheet(page).locator('[data-rc="apply"]').click();
    await expect(page.locator('#toasts, .toast').filter({ hasText: '7 Einkäufe gespeichert' }).first()).toBeVisible();
    const ek = Object.values(await dump(page, 'einkaeufe'));
    expect(ek).toHaveLength(7);
    expect(ek.every((e) => e.shop === 'REWE' && e.datum === '2026-11-02')).toBe(true);
    const sk = ek.find((e) => /Skyr/.test(e.artikel));
    expect(sk).toMatchObject({ artikel: 'Ja! Skyr Natur 500g', menge: 4, einheit: 'Stück', gesamtpreis: 5.16, lebensmittel_ref: 'skyr' });
    const lm = await dump(page, 'lebensmittel');
    expect(lm.skyr).toMatchObject({ name: 'Skyr natur', basis_id: 'skyr', quelle_typ: 'Richtwert (BLS 4.0)' });
    expect(Object.keys(lm)).toEqual(['skyr']);   // nur die ausgewählte Zeile bekam Nährwerte; „Haferflocken“ & Co. liegen nicht in der Basis-Schwelle
    const imp = Object.values(await dump(page, 'importe'));
    expect(imp).toHaveLength(1);
    expect(Object.keys(imp[0]).sort()).toEqual(['id', 'ids', 'kind', 'n', 'quelle', 't']);   // keine Adresse, keine Bon-Nummer, kein Text des Belegs
    expect(imp[0]).toMatchObject({ kind: 'einkaeufe', n: 7, quelle: 'REWE eBon (PDF)' });
    await expect(sheet(page)).toHaveCount(0);

    // zweiter Import desselben Bons
    await importText(page, EBON);
    await expect(sheet(page).locator('[data-rc="notes"] .msg.warn')).toContainText('schon importiert');
    await expect(sheet(page).locator('[data-rc="notes"] .msg.warn')).toContainText('7 von 7');
    await expect(sheet(page).locator('[data-rc="apply"]')).toHaveText('Nichts ausgewählt');
    await expect(sheet(page).locator('[data-rc="apply"]')).toBeDisabled();
    await expect(rowsOf(page).first()).toContainText('Schon vorhanden');
    // trotzdem übernehmen: Haken setzen
    await rowsOf(page).first().locator('input[data-rc-on]').check();
    await expect(sheet(page).locator('[data-rc="apply"]')).toHaveText('1 Zeilen übernehmen');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Basis-Häkchen aus: die Zeile wird gespeichert, aber kein Lebensmittel angelegt', async ({ page }) => {
    const errors = await openApp(page);
    await wipe(page, ['lebensmittel', 'einkaeufe']);
    await openEr(page);
    await importText(page, EBON);
    const skyr = rowsOf(page).filter({ hasText: 'Skyr' });
    await skyr.locator('input[data-rc-basis]').uncheck();
    await sheet(page).locator('[data-rc="apply"]').click();
    await expect.poll(async () => Object.keys(await dump(page, 'einkaeufe')).length).toBe(7);
    expect(Object.keys(await dump(page, 'lebensmittel'))).toHaveLength(0);
    expect(Object.values(await dump(page, 'einkaeufe')).find((e) => /Skyr/.test(e.artikel)).lebensmittel_ref).toBe('');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('abgewählte Zeilen werden nicht gespeichert', async ({ page }) => {
    const errors = await openApp(page);
    await wipe(page, ['lebensmittel', 'einkaeufe']);
    await openEr(page);
    await importText(page, EBON);
    await rowsOf(page).filter({ hasText: 'Coca-Cola' }).locator('input[data-rc-on]').uncheck();
    await expect(sheet(page).locator('[data-rc="apply"]')).toHaveText('6 Zeilen übernehmen');
    await sheet(page).locator('[data-rc="apply"]').click();
    await expect.poll(async () => Object.keys(await dump(page, 'einkaeufe')).length).toBe(6);
    expect(Object.values(await dump(page, 'einkaeufe')).some((e) => /Cola/.test(e.artikel))).toBe(false);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('ein eigenes Lebensmittel hat Vorrang: Verknüpfung statt Basis-Vorschlag, nichts Neues angelegt', async ({ page }) => {
    const errors = await openApp(page);
    await wipe(page, ['einkaeufe']);
    await openEr(page);
    const before = Object.keys(await dump(page, 'lebensmittel')).length;
    await importText(page, EBON);
    const skyr = rowsOf(page).filter({ hasText: 'Skyr' });
    await expect(skyr).toContainText('Verknüpft mit Skyr natur');
    await expect(skyr.locator('input[data-rc-basis]')).toHaveCount(0);
    await sheet(page).locator('[data-rc="apply"]').click();
    await expect.poll(async () => Object.keys(await dump(page, 'einkaeufe')).length).toBe(7);
    expect(Object.values(await dump(page, 'einkaeufe')).find((e) => /Skyr/.test(e.artikel)).lebensmittel_ref).toBe('skyr_natur');
    expect(Object.keys(await dump(page, 'lebensmittel'))).toHaveLength(before);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Rechnung (Layout geschätzt) und Lidl-Bon öffnen dieselbe Vorschau mit Hinweis; fehlendes Datum sperrt „Übernehmen“ bis zur Eingabe', async ({ page }) => {
    const errors = await openApp(page);
    await wipe(page, ['lebensmittel', 'einkaeufe']);
    await openEr(page);
    await importText(page, fix('rewe-rechnung-1.txt'));
    await expect(rowsOf(page)).toHaveCount(4);
    await expect(sheet(page).locator('[data-rc="notes"]')).toContainText('nicht an einem echten Beleg geprüft');
    await expect(sheet(page).locator('[data-rc="meta"]')).toContainText('REWE Rechnung (PDF)');
    await sheet(page).locator('[data-rc="cancel"]').click();
    await expect(sheet(page)).toHaveCount(0);

    await importText(page, fix('echt/lidl-papier-2026-11-02.txt'));
    await expect(sheet(page).locator('[data-rc="notes"]')).toContainText('Papierbon (11/2026) geprüft');
    await expect(rowsOf(page)).toHaveCount(22);
    await sheet(page).locator('[data-rc="cancel"]').click();

    const ohneDatum = 'REWE eBon\nSKYR NATUR 500G      1,29 B\nSUMME EUR 1,29';
    await importText(page, ohneDatum);
    await expect(sheet(page).locator('[data-rc="notes"]')).toContainText('kein Datum');
    await expect(sheet(page).locator('[data-rc="apply"]')).toBeDisabled();
    await sheet(page).locator('[data-rc="date"]').fill('2026-10-30');
    await expect(sheet(page).locator('[data-rc="apply"]')).toBeEnabled();
    await sheet(page).locator('[data-rc="apply"]').click();
    await expect.poll(async () => Object.keys(await dump(page, 'einkaeufe')).length).toBe(1);
    expect(Object.values(await dump(page, 'einkaeufe'))[0]).toMatchObject({ datum: '2026-10-30', shop: 'REWE', gesamtpreis: 1.29 });
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('unbekannter Text: Hinweisblatt statt Vorschau, es wird nichts gespeichert', async ({ page }) => {
    const errors = await openApp(page);
    await wipe(page, ['einkaeufe']);
    await openEr(page);
    const r = await importText(page, 'Hallo Welt\nkein Beleg 12,50');
    expect(r.ok).toBe(false);
    await expect(sheet(page)).toContainText('Bon nicht erkannt');
    await expect(sheet(page)).toContainText('nicht nach einem REWE-eBon');
    await expect(sheet(page)).toContainText('Einkauf per KI-Sitzung erfassen');
    await expect(sheet(page).locator('[data-rc="apply"]')).toHaveCount(0);
    expect(Object.keys(await dump(page, 'einkaeufe'))).toHaveLength(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});

test.describe('Bon-PDF einlesen: echte PDF mit pdf.js', () => {
  test('Dateiwahl im Tab Einkäufe, Text wird lokal gelesen, Vorschau zeigt die Zeilen; kein Netzwerkzugriff nach außen, nichts gespeichert', async ({ page }) => {
    test.setTimeout(90000);
    const external = [];
    page.on('request', (rq) => { const u = rq.url(); if (!/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(u)) external.push(u); });
    const errors = await openApp(page);
    await wipe(page, ['lebensmittel', 'einkaeufe']);
    await openEr(page);
    await go(page, 'ernaehrung:einkaeufe');
    await expect(page.locator(`${ER} #ekActions`)).toBeVisible();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator(`${ER} #ekActions`).getByRole('button', { name: 'Bon-PDF einlesen' }).click()]);
    expect(chooser.isMultiple()).toBe(false);
    await chooser.setFiles({ name: 'ebon.pdf', mimeType: 'application/pdf', buffer: makePdf(EBON.split('\n')) });
    await expect(sheet(page)).toContainText('Einkauf prüfen', { timeout: 30000 });
    await expect(sheet(page)).toContainText('REWE eBon (PDF)');
    await expect(rowsOf(page)).toHaveCount(7);
    await expect(rowsOf(page).filter({ hasText: 'Bio Bananen' })).toContainText('0,732 kg');
    await expect(sheet(page).locator('[data-rc="meta"]')).toContainText('Summe 19,28 EUR');
    await expect(sheet(page).locator('[data-rc="notes"]')).not.toContainText('weicht');
    expect(Object.keys(await dump(page, 'einkaeufe'))).toHaveLength(0);
    expect(external, 'Netzwerk nach außen').toEqual([]);
    const stored = await page.evaluate(async () => JSON.stringify(await Promise.all(['einkaeufe', 'lebensmittel', 'importe'].map((c) => BL.storeAdmin.dump(c)))) + JSON.stringify(Object.assign({}, localStorage)));
    expect(stored).not.toContain('%PDF');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('keine lesbare PDF: Hinweisblatt', async ({ page }) => {
    const errors = await openApp(page);
    await openEr(page);
    const r = await page.evaluate(async () => { const f = new Blob(['das ist keine pdf'], { type: 'application/pdf' }); const x = await BL.receipt.fromFile({ blob: f, name: 'x.pdf' }); return { ok: x.ok, codes: x.res.codes }; });
    expect(r.ok).toBe(false);
    expect(r.codes).toEqual(['pdf_fehler']);
    await expect(sheet(page)).toContainText('Bon nicht erkannt');
    await expect(sheet(page)).toContainText('konnte nicht gelesen werden');
    expect(errors.filter((e) => !/Invalid PDF|pdf/i.test(e)), 'Konsolenfehler').toEqual([]);
  });
});

test.describe('Einkauf per KI-Sitzung und Einträge in Ernährung', () => {
  test('Tab Einkäufe und Plus-Blatt zeigen beide Einträge', async ({ page }) => {
    const errors = await openApp(page);
    await openEr(page);
    await go(page, 'ernaehrung:einkaeufe');
    const acts = page.locator(`${ER} #ekActions`);
    await expect(acts).toBeVisible();
    await expect(acts.getByRole('button', { name: 'Einkauf per KI-Sitzung erfassen' })).toBeVisible();
    await expect(acts.getByRole('button', { name: 'Bon-PDF einlesen' })).toBeVisible();
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await page.locator(`${ER} .sheet .menu`).getByRole('button', { name: 'Einkauf oder Bon einlesen' }).click();   /* B3: zweites Blatt „Quelle wählen“ */
    const menu = page.locator(`${ER} .sheet .menu`);
    await expect(menu.getByRole('button', { name: 'Einkauf per KI-Sitzung erfassen' })).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Bon-PDF einlesen' })).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('ohne Cloud: Tippen kopiert den Prompt (Zwischenablage-Mock) und zeigt den Hinweis', async ({ page }) => {
    const errors = await openApp(page);
    await openEr(page);
    await go(page, 'ernaehrung:einkaeufe');
    await page.evaluate(() => { window.__clip = []; window.__opened = []; BL.files.copyText = async (t) => { window.__clip.push(t); return true; }; window.open = (u) => { window.__opened.push(u); return null; }; });
    await page.locator(`${ER} #ekActions`).getByRole('button', { name: 'Einkauf per KI-Sitzung erfassen' }).click();
    await expect.poll(() => page.evaluate(() => window.__clip.length)).toBe(1);
    const p = await page.evaluate(() => window.__clip[0]);
    for (const part of ['propose_import', 'kind "einkaeufe"', 'Claude in Chrome', 'https://www.rewe.de/shop/mydata/meine-einkaeufe', 'orderdetail/<Bestellnummer>', 'jede Zeile nur einmal',
      '/api/receipts', 'Pfand', 'Lieferadresse', 'gesamtpreis', 'einheit ("Stück", "kg" oder "g")']) expect(p).toContain(part);
    expect(p).toBe(await page.evaluate(() => BL.receipt.kiPrompt()));
    await expect(page.locator('.toast').filter({ hasText: 'Kopiert. Füge das in deine Claude- oder ChatGPT-Sitzung ein' }).first()).toBeVisible();
    expect(await page.evaluate(() => window.__opened)).toEqual([]);   // ohne Verbindung wird nichts geöffnet
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('mit Cloud-Verbindung: Claude öffnet mit dem Prompt (Plus-Blatt), nichts wird kopiert', async ({ page }) => {
    const errors = await openApp(page);
    await openEr(page);
    await page.evaluate(() => { window.__clip = []; window.__opened = []; BL.handoff.connected = () => true; BL.files.copyText = async (t) => { window.__clip.push(t); return true; }; window.open = (u) => { window.__opened.push(u); return null; }; });
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await page.locator(`${ER} .sheet .menu`).getByRole('button', { name: 'Einkauf oder Bon einlesen' }).click();
    await page.locator(`${ER} .sheet .menu`).getByRole('button', { name: 'Einkauf per KI-Sitzung erfassen' }).click();
    await expect.poll(() => page.evaluate(() => window.__opened.length)).toBe(1);
    const url = await page.evaluate(() => window.__opened[0]);
    expect(url.startsWith('https://claude.ai/new?q=')).toBe(true);
    expect(decodeURIComponent(url.split('?q=')[1])).toBe(await page.evaluate(() => BL.receipt.kiPrompt()));
    expect(await page.evaluate(() => window.__clip)).toEqual([]);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('englische Oberfläche: Einträge und Prompt auf Englisch', async ({ page }) => {
    const errors = await openApp(page, { lang: 'en' });
    await openEr(page);
    await go(page, 'ernaehrung:einkaeufe');
    await expect(page.locator(`${ER} #ekActions`).getByRole('button', { name: 'Capture a purchase via AI session' })).toBeVisible();
    await expect(page.locator(`${ER} #ekActions`).getByRole('button', { name: 'Read a receipt PDF' })).toBeVisible();
    expect(await page.evaluate(() => BL.receipt.kiPrompt())).toContain('Read my REWE purchases');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});

test.describe('Importer: Basis-Abgleich (Zeilenfeld _basisVorschlag)', () => {
  test('propose_import-Zeilen bekommen einen Vorschlag; Nährwerte aus der Basis nur mit basis_uebernehmen', async ({ page }) => {
    const errors = await openApp(page);
    await wipe(page, ['lebensmittel', 'einkaeufe']);
    const rows = [{ datum: '2026-11-02', shop: 'REWE', artikel: 'ja! Skyr Natur 500g', menge: 4, einheit: 'Stück', gesamtpreis: 5.16 },
      { datum: '2026-11-02', shop: 'REWE', artikel: 'Frühlingsquark Spezial', menge: 1, einheit: 'Stück', gesamtpreis: 1.1 }];
    const v = await page.evaluate((r) => BL.importer.validate('einkaeufe', r, {}).then((x) => x.rows.map((y) => ({ s: y._status, b: y._basisVorschlag || null, u: y._basisUebernehmen }))), rows);
    expect(v[0].s).toBe('neu');
    expect(v[0].b).toMatchObject({ id: 'skyr', name: 'Skyr natur' });
    expect(v[0].b.score).toBeGreaterThanOrEqual(0.72);
    expect(v[0].u).toBe(false);
    expect(v[1].b).toBeNull();
    // ohne Freigabe der Zeile: Vorschlag bleibt Vorschlag
    const a = await page.evaluate((r) => BL.importer.applyInput({ kind: 'einkaeufe', rows: r, quelle: 'Test' }), rows);
    expect(a.ok).toBe(true);
    expect(Object.keys(await dump(page, 'lebensmittel'))).toHaveLength(0);
    await wipe(page, ['einkaeufe']);
    const rows2 = rows.map((r, i) => (i === 0 ? { ...r, basis_uebernehmen: true } : r));
    const b = await page.evaluate((r) => BL.importer.applyInput({ kind: 'einkaeufe', rows: r, quelle: 'Test' }), rows2);
    expect(b.ok).toBe(true);
    expect(Object.keys(await dump(page, 'lebensmittel'))).toEqual(['skyr']);
    expect(Object.values(await dump(page, 'einkaeufe')).find((e) => /Skyr/.test(e.artikel)).lebensmittel_ref).toBe('skyr');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});

/* Paket B1: Zuordnungsgedächtnis, manuelle Wahl im Vorschau-Blatt, „Zuordnen“ im Tab Einkäufe, Coach-Karte (docs/SCHLAF-BONS-PLAN.md Abschnitt 6) */
const bonText = (datum, zeilen) => ['REWE eBon', datum, ...zeilen, 'SUMME EUR 9,99'].join('\n');
const alias = async (page) => { const d = (await dump(page, 'config')).bon_zuordnung; return d ? d.map : null; };

test.describe('Bon-Zuordnung (B1)', () => {
  test('Vorschlag wird gemerkt, der zweite Import zeigt „gemerkt“ ohne Häkchen, manuelle Wahl „Feta“ legt die Basis an und wird gemerkt', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    await wipe(page, ['lebensmittel', 'einkaeufe', 'config']);
    await openEr(page);

    // 1. Import: Basis-Vorschlag, Übernehmen schreibt Einkauf und Gedächtnis
    await importText(page, bonText('02.11.2026', ['ja! Skyr Natur 500g      1,29 B']));
    const skyr = rowsOf(page).filter({ hasText: 'Skyr' });
    await expect(skyr).toContainText('Nährwerte aus der Basis übernehmen: Skyr natur');
    await expect(skyr.locator('[data-rc-pick]')).toHaveText('Ändern');
    expect(await alias(page)).toBeNull();   // vor „Übernehmen“ nichts gemerkt
    await sheet(page).locator('[data-rc="apply"]').click();
    await expect.poll(async () => Object.keys(await dump(page, 'einkaeufe')).length).toBe(1);
    await expect.poll(async () => (await alias(page)) && Object.keys(await alias(page))).toEqual(['rewe|ja skyr natur 500g']);
    expect((await alias(page))['rewe|ja skyr natur 500g']).toMatchObject({ ref: 'skyr', n: 1 });

    // 2. Import: dieselbe Zeile, anderes Datum -> gemerkt, kein Häkchen, schreibt lebensmittel_ref direkt
    await importText(page, bonText('09.11.2026', ['ja! Skyr Natur 500g      1,29 B']));
    const skyr2 = rowsOf(page).filter({ hasText: 'Skyr' });
    await expect(skyr2).toContainText('Gemerkt: Skyr natur');
    await expect(skyr2.locator('input[data-rc-basis]')).toHaveCount(0);
    await sheet(page).locator('[data-rc="apply"]').click();
    await expect.poll(async () => Object.keys(await dump(page, 'einkaeufe')).length).toBe(2);
    const ek = Object.values(await dump(page, 'einkaeufe')).find((e) => e.datum === '2026-11-09');
    expect(ek.lebensmittel_ref).toBe('skyr');
    expect((await alias(page))['rewe|ja skyr natur 500g'].n).toBe(2);

    // 3. Import: Zeile ohne Treffer -> „Wählen …“ -> Suche „Feta“ -> Basis -> Übernehmen legt feta an und merkt
    await importText(page, bonText('10.11.2026', ['Mibell Hirtenkäse 200g      1,99 B']));
    const hk = rowsOf(page).filter({ hasText: 'Hirtenk' });
    await expect(hk.locator('input[data-rc-basis]')).toHaveCount(0);
    await expect(hk.locator('[data-rc-pick]')).toHaveText('Wählen …');
    await hk.locator('[data-rc-pick]').click();
    const pk = sheet(page);
    await expect(pk).toContainText('Lebensmittel zuordnen');
    await pk.locator('[data-rc="q"]').fill('Feta');
    const first = pk.locator('[data-rc="res"] button').first();
    await expect(first).toContainText('Feta');
    await first.click();
    await expect(sheet(page)).toContainText('Einkauf prüfen');
    await expect(rowsOf(page).filter({ hasText: 'Hirtenk' })).toContainText('Nährwerte aus der Basis übernehmen: Feta');
    await sheet(page).locator('[data-rc="apply"]').click();
    await expect.poll(async () => Object.keys(await dump(page, 'einkaeufe')).length).toBe(3);
    const hk3 = Object.values(await dump(page, 'einkaeufe')).find((e) => /Hirten/.test(e.artikel));
    expect(hk3.lebensmittel_ref).toBe('feta');
    expect((await dump(page, 'lebensmittel')).feta).toMatchObject({ basis_id: 'feta' });
    expect((await alias(page))['rewe|mibell hirtenkaese 200g']).toMatchObject({ ref: 'feta', n: 1 });
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('gemerkte Zuordnung schlägt den Fuzzy-Treffer; „Keine Zuordnung“ im Blatt vergisst sie; Abbrechen speichert nichts', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await wipe(page, ['einkaeufe', 'config']);
    await openEr(page);
    // Gedächtnis: dieser Artikel zeigt auf „Haferflocken“ (obwohl der Name nach Skyr klingt)
    const lm = await dump(page, 'lebensmittel');
    const eigen = Object.keys(lm)[0];
    await page.evaluate(async (id) => { await BL.nutri.alias.remember('REWE', 'ja! Skyr Natur 500g', id); }, eigen);
    await importText(page, bonText('03.11.2026', ['ja! Skyr Natur 500g      1,29 B']));
    const row = rowsOf(page).first();
    await expect(row).toContainText('Gemerkt: ' + lm[eigen].name);
    await expect(row.locator('input[data-rc-basis]')).toHaveCount(0);
    // „Keine Zuordnung“ -> Zeile ohne Zuordnung und ohne Basis-Vorschlag, beim Übernehmen wird der Eintrag vergessen
    await row.locator('[data-rc-pick]').click();
    await sheet(page).locator('[data-rc="keine"]').click();
    await expect(rowsOf(page).first()).not.toContainText('Gemerkt');
    await expect(rowsOf(page).first().locator('input[data-rc-basis]')).toHaveCount(0);
    await expect(rowsOf(page).first().locator('[data-rc-pick]')).toHaveText('Wählen …');
    await sheet(page).locator('[data-rc="apply"]').click();
    await expect.poll(async () => Object.keys(await dump(page, 'einkaeufe')).length).toBe(1);
    expect(Object.values(await dump(page, 'einkaeufe'))[0].lebensmittel_ref).toBe('');
    await expect.poll(async () => await alias(page)).toEqual({});

    // Abbrechen im Suchblatt ändert nichts
    await importText(page, bonText('04.11.2026', ['Mibell Hirtenkäse 200g      1,99 B']));
    await rowsOf(page).first().locator('[data-rc-pick]').click();
    await sheet(page).locator('.sheet-x').click();
    await expect(rowsOf(page).first().locator('[data-rc-pick]')).toHaveText('Wählen …');
    await sheet(page).locator('[data-rc="cancel"]').click();
    expect(await alias(page)).toEqual({});
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Tab Einkäufe: „Zuordnen“ bei einer Zeile ohne Verknüpfung schreibt lebensmittel_ref und merkt die Zuordnung', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await wipe(page, ['lebensmittel', 'einkaeufe', 'config']);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('einkaeufe/2026-10-01_rewe_1').set({ datum: '2026-10-01', shop: 'REWE', artikel: 'Mibell Hirtenkäse 200g', menge: 1, einheit: 'Stück', gesamtpreis: 1.99, lebensmittel_ref: '', notiz: '' }); });
    await openEr(page);
    await go(page, 'ernaehrung:einkaeufe');
    const btn = page.locator(`${ER} #ekList button[data-zuo]`);
    await expect(btn).toHaveCount(1);
    await expect(btn).toHaveText('Zuordnen');
    await btn.click();
    await sheet(page).locator('[data-rc="q"]').fill('Feta');
    await sheet(page).locator('[data-rc="res"] button').first().click();
    await expect.poll(async () => (await dump(page, 'einkaeufe'))['2026-10-01_rewe_1'].lebensmittel_ref).toBe('feta');
    expect((await dump(page, 'lebensmittel')).feta).toMatchObject({ basis_id: 'feta' });
    expect((await alias(page))['rewe|mibell hirtenkaese 200g']).toMatchObject({ ref: 'feta' });
    await expect(page.locator(`${ER} #ekList button[data-zuo]`)).toHaveCount(0);
    await expect(page.locator(`${ER} #ekList`)).toContainText('Feta');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Importer: Alias-Reihenfolge und Kandidaten (propose_import-Zeilen), Rückgabe gemerkt beim Schreiben', async ({ page }) => {
    const errors = await openApp(page);
    await wipe(page, ['einkaeufe', 'config']);
    const out = await page.evaluate(async () => {
      const rows = [{ datum: '2026-11-05', shop: 'REWE', artikel: 'ja! Skyr Natur 500g', menge: 1, einheit: 'Stück', gesamtpreis: 1.29 },
        { datum: '2026-11-05', shop: 'REWE', artikel: 'Mibell Hirtenkäse 200g', menge: 1, einheit: 'Stück', gesamtpreis: 1.99 }];
      const v1 = await BL.importer.validate('einkaeufe', rows, {});
      const r = await BL.importer.commit('einkaeufe', v1.rows.map((r, i) => (i === 0 ? Object.assign(r, { lebensmittel_ref: 'skyr_natur' }) : r)), {});
      const v2 = await BL.importer.validate('einkaeufe', rows.map((x) => Object.assign({}, x, { datum: '2026-11-06' })), {});
      return { v1: v1.rows.map((x) => ({ k: x._basisKandidaten || null, a: !!x._aliasTreffer, b: x._basisVorschlag ? x._basisVorschlag.id : null })), gemerkt: r.gemerkt, v2: v2.rows.map((x) => ({ ref: x.lebensmittel_ref, a: !!x._aliasTreffer })) };
    });
    expect(out.gemerkt).toBe(1);
    expect(out.v2[0]).toEqual({ ref: 'skyr_natur', a: true });
    expect(out.v2[1]).toEqual({ ref: '', a: false });
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});


/* Paket B1: Coach-Karte für Einkäufe zeigt Basis-Vorschlag mit Häkchen und gemerkte Zuordnungen (docs/SCHLAF-BONS-PLAN.md Abschnitt 6) */
test.describe('KI-Import: Einkäufe mit Basis-Vorschlag', () => {
  test('Karte zeigt „Basis: Skyr natur“, „Nährwerte übernehmen“ schaltet basis_uebernehmen, Übernehmen legt das Lebensmittel an und merkt die Zuordnung', async ({ page }) => {
    const errors = await coOpenApp(page);
    await grantConsent(page);
    await page.evaluate(async () => { const s = await BL.store(); for (const c of ['lebensmittel', 'einkaeufe', 'config']) { const q = await s.collection(c).get(); for (const d of q.docs) if (c !== 'config' || d.id === 'bon_zuordnung') await s.doc(c + '/' + d.id).delete(); } });
    const rows = [{ datum: '2026-11-02', shop: 'REWE', artikel: 'ja! Skyr Natur 500g', menge: 4, einheit: 'Stück', gesamtpreis: 5.16 },
      { datum: '2026-11-02', shop: 'REWE', artikel: 'Frühlingsquark Spezial', menge: 1, einheit: 'Stück', gesamtpreis: 1.1 }];
    await setMock(page, [{ toolCalls: [{ name: 'propose_import', input: { kind: 'einkaeufe', quelle: 'Test', rows } }] }, 'Vorschau bereit.']);
    await openCoach(page);
    await sendText(page, 'Bitte lies meinen Einkauf ein.');
    const card = co(page).locator('.prop[data-tool="propose_import"]');
    await expect(card).toBeVisible({ timeout: 20000 });
    await idle(page);
    const r0 = card.locator('tr[data-row="0"]');
    await expect(r0).toContainText('Basis: Skyr natur');
    await expect(r0.locator('[data-act="rowbasis"]')).toHaveAttribute('aria-pressed', 'false');
    await r0.locator('[data-act="rowbasis"]').click();
    await expect(co(page).locator('.prop[data-tool="propose_import"] tr[data-row="0"]')).toContainText('Nährwerte werden übernommen');
    await expect(co(page).locator('.prop[data-tool="propose_import"] tr[data-row="1"] [data-act="rowbasis"]')).toHaveCount(0);
    expect(await page.evaluate(async () => (await (await BL.store()).collection('einkaeufe').get()).size)).toBe(0);
    await co(page).locator('.prop[data-tool="propose_import"] [data-act="apply"]').click();
    await expect(co(page).locator('.prop[data-tool="propose_import"]')).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    const out = await page.evaluate(async () => ({ lm: Object.keys(await BL.storeAdmin.dump('lebensmittel')), cfg: (await BL.storeAdmin.dump('config')).bon_zuordnung }));
    expect(out.lm).toEqual(['skyr']);
    expect(Object.keys(out.cfg.map)).toEqual(['rewe|ja skyr natur 500g']);
    expect(out.cfg.map['rewe|ja skyr natur 500g'].ref).toBe('skyr');
    expect(errors).toEqual([]);
  });
});
