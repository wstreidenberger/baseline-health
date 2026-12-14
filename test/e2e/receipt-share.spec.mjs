/* Teilen-Ziel (Paket P8): PDF aus einer anderen App (REWE-App -> Teilen -> Baseline). Die native Hälfte (Intent-Filter, Plugin @capgo/capacitor-share-target)
   ist hier nicht prüfbar (Liste in docs/TESTPLAN.md, Abschnitt 16.3, Punkt 8); geprüft wird die Web-Seite: Ereignis shareReceived -> BL.receipt.onShared ->
   Kopie im App-Cache lesen und sofort löschen -> Vorschau-Blatt. Mocks: Cap.Filesystem, Cap.ShareTarget. Kein Netz, nur erfundene Fixtures. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const settle = (page, ms = 500) => page.waitForTimeout(ms);
const go = (page, tok) => page.evaluate((t) => BL.nav.go(t), tok);
const dump = (page, coll) => page.evaluate((c) => BL.storeAdmin.dump(c), coll);
const ER = '#host-er';
const fix = (name) => fs.readFileSync(path.join(import.meta.dirname, '..', 'fixtures', 'receipts', name), 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n');
const EBON = fix('rewe-ebon-1.txt');
const sheet = (page) => page.locator(`${ER} .sheet`).last();

async function openApp(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { localStorage.setItem('bl.lang', 'de'); } catch (e) { /* egal */ } });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config && BL.nutri && BL.receipt);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}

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


const CACHE = '/data/user/0/app.baselinehealth/cache/shared_files/share-123.tmp';

/* Mock des nativen Teilens: Cap.ShareTarget.addListener merkt sich den Empfänger, Cap.Filesystem liefert die PDF und merkt sich Löschungen */
async function installMocks(page, pdf) {
  await page.evaluate((b64) => {
    window.__reads = []; window.__deleted = []; window.__listeners = [];
    Cap.isNative = true;   /* nur für initShare; die Seite benutzt Cap.isNative sonst nicht in diesem Test */
    Cap.ShareTarget = { addListener: async (name, fn) => { window.__listeners.push({ name, fn }); return { remove() {} }; } };
    Cap.Filesystem = { readFile: async ({ path }) => { window.__reads.push(path); return { data: b64 }; }, deleteFile: async ({ path }) => { window.__deleted.push(path); } };
  }, pdf.toString('base64'));
}

test.describe('Teilen-Ziel: PDF aus anderer App', () => {
  test('shareReceived mit PDF: Ernährung öffnet, Kopie wird gelesen und gelöscht, Vorschau zeigt den eBon; nichts gespeichert', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await page.evaluate(async () => { const s = await BL.store(''); for (const c of ['lebensmittel', 'einkaeufe']) { const q = await s.collection(c).get(); for (const d of q.docs) await s.doc(c + '/' + d.id).delete(); } });
    await installMocks(page, makePdf(EBON.split('\n')));
    await page.evaluate(() => BL.receipt.initShare());
    expect(await page.evaluate(() => window.__listeners.map((l) => l.name))).toEqual(['shareReceived']);
    await page.evaluate((uri) => window.__listeners[0].fn({ title: '', texts: [], files: [{ name: 'eBon.pdf', mimeType: 'application/pdf', uri }] }), CACHE);
    await expect(sheet(page)).toContainText('Einkauf prüfen', { timeout: 30000 });
    await expect(sheet(page)).toContainText('REWE eBon (PDF)');
    await expect(sheet(page).locator('.rc-row')).toHaveCount(7);
    await expect(page.locator(ER)).toBeVisible();
    expect(await page.evaluate(() => window.__reads)).toEqual([CACHE]);
    expect(await page.evaluate(() => window.__deleted)).toEqual([CACHE]);   /* Kopie im Cache sofort wieder gelöscht */
    expect(Object.keys(await dump(page, 'einkaeufe'))).toHaveLength(0);
    const stored = await page.evaluate(async () => JSON.stringify(await Promise.all(['einkaeufe', 'lebensmittel', 'importe'].map((c) => BL.storeAdmin.dump(c)))) + JSON.stringify(Object.assign({}, localStorage)));
    expect(stored).not.toContain('%PDF');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('file://-Adresse wird auf den Pfad gekürzt; Löschen auch, wenn das Lesen scheitert', async ({ page }) => {
    await openApp(page);
    await installMocks(page, Buffer.from('x'));
    await page.evaluate(() => { Cap.Filesystem.readFile = async ({ path }) => { window.__reads.push(path); throw new Error('weg'); }; });
    const r = await page.evaluate(async (uri) => { try { await BL.receipt.fromShared({ uri, name: 'a.pdf', mimeType: 'application/pdf' }, { root: BL.nav.root('er') }); return 'ok'; } catch (e) { return String(e.message); } }, 'file://' + CACHE);
    expect(r).toBe('weg');
    expect(await page.evaluate(() => window.__reads)).toEqual([CACHE]);
    expect(await page.evaluate(() => window.__deleted)).toEqual([CACHE]);
  });

  test('keine PDF im Ereignis: Hinweis, nichts wird gelesen; mehrere PDF: nur die erste', async ({ page }) => {
    test.setTimeout(90000);
    await openApp(page);
    await installMocks(page, makePdf(EBON.split('\n')));
    const r = await page.evaluate(async () => BL.receipt.onShared({ files: [{ name: 'foto.jpg', mimeType: 'image/jpeg', uri: '/x/y.tmp' }], texts: ['hallo'] }));
    expect(r).toMatchObject({ ok: false, reason: 'keine_pdf' });
    await expect(page.locator('.toast, [role="status"]').filter({ hasText: 'nur PDF-Dateien' }).first()).toBeVisible();
    expect(await page.evaluate(() => window.__reads)).toEqual([]);
    await page.evaluate(() => window.__listeners.splice(0));
    page.evaluate((uri) => BL.receipt.onShared({ files: [{ name: 'a.pdf', mimeType: 'application/pdf', uri }, { name: 'b.pdf', mimeType: 'application/pdf', uri: uri + '2' }] }), CACHE);
    await expect(sheet(page)).toContainText('Einkauf prüfen', { timeout: 30000 });
    expect(await page.evaluate(() => window.__reads)).toEqual([CACHE]);
    await settle(page, 200);
  });

  test('im Browser: kein natives Plugin, fromShared ist vorhanden und es gibt keine Konsolenfehler', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(() => ({ native: !!Cap.isNative, hasTarget: !!(Cap.ShareTarget && Cap.ShareTarget.addListener), fn: typeof BL.receipt.fromShared }));
    expect(r).toEqual({ native: false, hasTarget: true, fn: 'function' });
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});
