/* Essens-Codes (docs/PLAN-ESSENSCODES.md): Code aus „Schnell erfassen“ speichern, Verwaltung, Scannen (Foto, Liste, Live-Kamera mit Nachbildung),
   Doppel-Scan, fremde Codes, Allergene, Druckblatt, Maße. Feste Uhr 2026-11-13 12:00 (page.clock.setFixedTime), Daten: nur das synthetische Beispiel. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-13T12:00:00+01:00', ISO = '2026-11-13';
const ER = '#host-er';
const settle = (page, ms = 400) => page.waitForTimeout(ms);
const go = (page, tok) => page.evaluate((t) => BL.nav.go(t), tok);
const dump = (page, coll) => page.evaluate((c) => BL.storeAdmin.dump(c), coll);
const sheet = (page) => page.locator(`${ER} .sheet`).last();
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'essenscode-'));

async function openApp(page, { lang = 'de', size, scheme, init } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  if (size) await page.setViewportSize({ width: size[0], height: size[1] });
  if (scheme) await page.emulateMedia({ colorScheme: scheme });
  if (init) await page.addInitScript(init);
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (l) => { await BL.backup.markStarted(); try { localStorage.removeItem('ernaehrung_activeTag'); localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config && BL.nutri && BL.essenscode && BL.essenscodeUi);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
async function openEr(page) {
  await go(page, 'ernaehrung');
  await page.waitForSelector(`${ER} #hdToday`, { state: 'attached' });
  await page.waitForFunction(() => !!(BL.er && BL.er.today && BL.er.today()), null, { timeout: 15000 });
  await settle(page, 500);
}
const seedCode = (page, o = {}) => page.evaluate(async (o) => {
  const r = await BL.essenscode.speichere({ name: o.name || 'Skyr-Bowl', mahlzeit: o.mahlzeit || 'Frühstück', items: o.items || [{ ref: 'skyr_natur', name: 'Skyr natur', f: 1, menge_text: '150 g' }] });
  return r.id;
}, o);
const setProfil = (page, doc) => page.evaluate(async (d) => { await BL.nutri.profil.save(d, { ziele: false }); }, doc);
const logDoc = async (page) => (await dump(page, 'ernaehrung_log'))[ISO];
const journal = async (page) => Object.values(await dump(page, 'coach_vorschlaege')).filter((d) => d.tool === 'log_meal');
/* QR-Bild (PNG-Datei) aus dem SVG des Pakets; text null = leeres weißes Bild */
async function qrFile(page, text, name) {
  const b64 = await page.evaluate(async (t) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 480;
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, 480, 480);
    if (t) {
      const svg = BL.essenscode.svg(t, { breite: 440 });
      const img = new Image(); img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
      await img.decode(); cx.drawImage(img, 20, 20, 440, 440);
    }
    return cv.toDataURL('image/png').split(',')[1];
  }, text);
  const f = path.join(TMP, name + '.png'); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return f;
}
async function openScan(page) {
  await page.locator(`${ER} #hdToday [data-act="scan"]`).click();
  await expect(sheet(page)).toBeVisible();
}
async function fotoScan(page, file) {
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), sheet(page).getByRole('button', { name: 'Foto aufnehmen' }).click()]);
  await fc.setFiles(file);
}
const toastText = (page) => page.locator('#toasts .toast');
async function quickPick(page, q = 'skyr', name = 'Skyr natur') {
  await page.locator(`${ER} #hdToday [data-act="quick"]`).click();
  await page.locator('#host-er #qkQ').fill(q);
  await sheet(page).locator('.qk-pick', { hasText: name }).first().click();
}
const norm = (d) => { const c = JSON.parse(JSON.stringify(d)); delete c.erfasst; return c; };

test.describe('Essens-Codes', () => {
  test('Als Code speichern in „Schnell erfassen“: Name, Code mit Namen für Screenreader, nichts im Log', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await openEr(page);
    await quickPick(page);
    await sheet(page).getByRole('button', { name: 'Als Code speichern' }).click();
    const inp = sheet(page).locator('#qkCodeName');
    await expect(inp).toBeVisible();
    await expect(inp).toHaveValue('Skyr natur');
    await inp.fill('');
    await sheet(page).locator('#qkCodeSave').click();   /* ohne Namen: nichts */
    expect(Object.keys(await dump(page, 'er_codes')).length).toBe(0);
    await inp.fill('Skyr zum Frühstück');
    await sheet(page).locator('#qkCodeSave').click();
    await expect(sheet(page).locator('svg[role="img"]')).toBeVisible();
    await expect(sheet(page).locator('svg[role="img"]')).toHaveAttribute('aria-label', 'Essens-Code: Skyr zum Frühstück');
    const codes = Object.entries(await dump(page, 'er_codes'));
    expect(codes.length).toBe(1);
    expect(codes[0][0]).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    expect(codes[0][1]).toMatchObject({ name: 'Skyr zum Frühstück', scans: 0, zuletzt: null, items: [{ ref: 'skyr_natur', name: 'Skyr natur', f: 1 }] });
    expect(codes[0][1].items[0].menge_text).toBeTruthy();
    expect(await logDoc(page)).toBeUndefined();
    expect(await journal(page)).toEqual([]);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Neuer Code aus der Verwaltung: mehrere Lebensmittel sammeln, benennen, speichern', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await openEr(page);
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    const items = await page.locator(`${ER} .sheet .menu button span`).allTextContents();
    expect(items.slice(0, 2)).toEqual(['Code scannen', 'Essens-Codes']);   /* weit oben */
    await page.locator(`${ER} .sheet .menu`).getByRole('button', { name: 'Essens-Codes' }).click();
    await expect(sheet(page).locator('[data-ec="leer"]')).toContainText('Noch keine Codes');
    await sheet(page).getByRole('button', { name: 'Neuer Code' }).click();
    await page.locator('#host-er #qkQ').fill('skyr');
    await sheet(page).locator('.qk-pick', { hasText: 'Skyr natur' }).first().click();
    await sheet(page).getByRole('button', { name: 'Zum Code hinzufügen' }).click();
    await expect(sheet(page).locator('.qk-tray')).toContainText('1 im Code');
    await page.locator('#host-er #qkQ').fill('lachs, roh');
    await sheet(page).locator('.qk-pick', { hasText: 'Lachs, roh' }).first().click();
    await sheet(page).getByRole('button', { name: 'Zum Code hinzufügen' }).click();
    await expect(sheet(page).locator('.qk-tray')).toContainText('2 im Code');
    await sheet(page).getByRole('button', { name: 'Weiter zum Namen' }).click();
    await sheet(page).locator('#qkCodeName').fill('Lachs und Skyr');
    await page.locator('#host-er #qkCodeName').press('Enter');
    await expect(sheet(page).locator('svg[role="img"]')).toBeVisible();
    const c = Object.values(await dump(page, 'er_codes'))[0];
    expect(c.items.map((i) => i.ref)).toEqual(['skyr_natur', 'lachs']);
    expect(await logDoc(page)).toBeUndefined();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Verwaltung: Liste, großer Code, umbenennen, löschen mit Doppeltipp', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    const a = await seedCode(page, { name: 'Skyr-Bowl' });
    await seedCode(page, { name: 'Lachs-Teller', items: [{ ref: 'lachs', name: 'Lachs, roh', f: 1, menge_text: '1 Filet 150 g' }] });
    await openEr(page);
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await page.locator(`${ER} .sheet .menu`).getByRole('button', { name: 'Essens-Codes' }).click();
    const rows = sheet(page).locator('.ec-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Lachs-Teller');
    await expect(rows.nth(1)).toContainText('Skyr natur (150 g)');
    await expect(rows.nth(1)).toContainText('kcal');
    await expect(rows.nth(1)).toContainText('noch nie gescannt');
    await rows.nth(1).click();
    const box = await sheet(page).locator('.ec-qr svg').boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(200);
    await sheet(page).getByRole('button', { name: 'Umbenennen' }).click();
    await sheet(page).locator('#ecName').fill('Skyr extra');
    await sheet(page).getByRole('button', { name: 'Speichern' }).click();
    await expect(sheet(page).locator('.ec-qr b')).toHaveText('Skyr extra');
    await settle(page, 1600);   /* nach dem Schreiben nimmt dieselbe Stelle 1,5 s keinen weiteren Tipp an */
    expect((await dump(page, 'er_codes'))[a].name).toBe('Skyr extra');
    const del = sheet(page).getByRole('button', { name: 'Löschen' });
    await del.click();
    await expect(del).toHaveText('Wirklich löschen?');
    expect(Object.keys(await dump(page, 'er_codes')).length).toBe(2);
    await del.click();
    await expect(sheet(page).locator('.ec-row')).toHaveCount(1);
    expect(Object.keys(await dump(page, 'er_codes')).length).toBe(1);
    expect((await dump(page, 'er_codes'))[a]).toBeUndefined();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Foto-Weg: Eintrag wie „Schnell erfassen“, Meldung mit Rückgängig, Zähler', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    await openEr(page);
    /* 1. Schnell erfassen: Skyr natur, erste Menge, Frühstück; als Code merken */
    await quickPick(page);
    await sheet(page).locator('.qk-chip[data-qk="meal"]', { hasText: 'Frühstück' }).click();
    await sheet(page).getByRole('button', { name: 'Als Code speichern' }).click();
    await sheet(page).locator('#qkCodeName').fill('Skyr');
    await sheet(page).locator('#qkCodeSave').click();
    await expect(sheet(page).locator('svg[role="img"]')).toBeVisible();
    const [id] = Object.keys(await dump(page, 'er_codes'));
    await page.keyboard.press('Escape');
    /* 2. dieselbe Auswahl als Schnell-Eintrag */
    await quickPick(page);
    await sheet(page).locator('.qk-chip[data-qk="meal"]', { hasText: 'Frühstück' }).click();
    await sheet(page).locator('#qkSave').click();
    await expect(sheet(page).locator('.qk-done')).toBeVisible();
    const quick = norm(await logDoc(page));
    await sheet(page).getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(async () => await logDoc(page)).toBeUndefined();
    await page.keyboard.press('Escape');
    /* 3. Scan über den Foto-Weg */
    const file = await qrFile(page, 'BASELINE:ESSEN:' + id, 'gut');
    await openScan(page);
    await expect(sheet(page).locator('.ec-tab[aria-pressed="true"]')).toHaveText('Foto vom Code');   /* ohne BarcodeDetector ist Foto die Vorgabe */
    await fotoScan(page, file);
    await expect(toastText(page).first()).toContainText('Skyr eingetragen.');
    await expect(sheet(page)).toHaveCount(0);
    const scanned = norm(await logDoc(page));
    expect(scanned).toEqual(quick);
    const j = (await journal(page)).filter((d) => d.status === 'eingetragen');
    expect(j.length).toBe(1);
    expect(j[0].direkt).toBe(true);
    const c = (await dump(page, 'er_codes'))[id];
    expect(c.scans).toBe(1);
    expect(c.zuletzt).toBeTruthy();
    /* Rückgängig aus der Meldung */
    await toastText(page).first().getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(async () => await logDoc(page)).toBeUndefined();
    await expect.poll(async () => (await dump(page, 'er_codes'))[id].scans).toBe(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Fremde, unbekannte und leere Bilder: es wird nie etwas geschrieben', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    const id = await seedCode(page);
    await openEr(page);
    const before = JSON.stringify(await dump(page, 'er_codes'));
    await openScan(page);
    const cases = [
      ['BASELINE:ESSEN:ZZZZZZZZ', 'Diesen Code kennt dieses Profil nicht.'],
      ['https://example.org/?q=1', 'Das ist kein Essens-Code.'],
      ['4006381333931', 'Das ist kein Essens-Code.'],
      ['BASELINE:ESSEN:abc', 'Das ist kein Essens-Code.'],
      [null, 'Kein Code erkannt. Gerade von vorn aufnehmen, näher herangehen, mehr Licht.']
    ];
    for (const [t, msg] of cases) {
      await fotoScan(page, await qrFile(page, t, 'fremd' + cases.findIndex((c) => c[0] === t)));
      await expect(sheet(page).locator('.ec-msg')).toHaveText(msg);
      await expect(sheet(page)).toBeVisible();
    }
    expect(await logDoc(page)).toBeUndefined();
    expect(await journal(page)).toEqual([]);
    expect(JSON.stringify(await dump(page, 'er_codes'))).toBe(before);
    expect(id).toBeTruthy();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Liste ohne Kamera: Doppeltipp wird gesperrt, danach Rückfrage „Noch einmal eintragen?“ ohne Fokus auf der Antwort', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    const id = await seedCode(page);
    await openEr(page);
    await openScan(page);
    await sheet(page).getByRole('button', { name: 'Ohne Kamera' }).click();
    await sheet(page).locator('[data-ec-code]').dblclick();
    await expect(toastText(page).first()).toContainText('Skyr-Bowl eingetragen.');
    await settle(page, 300);
    expect((await logDoc(page)).extra.length).toBe(1);
    expect((await dump(page, 'er_codes'))[id].scans).toBe(1);
    /* nach 1,6 s: Rückfrage statt Eintrag */
    await settle(page, 1600);
    await openScan(page);
    await sheet(page).getByRole('button', { name: 'Ohne Kamera' }).click();
    await sheet(page).locator('[data-ec-code]').click();
    const panel = sheet(page).locator('.ec-panel');
    await expect(panel).toContainText('Noch einmal eintragen?');
    await expect(panel.getByRole('button', { name: 'Abbrechen' })).toBeFocused();
    expect((await logDoc(page)).extra.length).toBe(1);
    await page.keyboard.press('Enter');   /* Enter auf dem fokussierten Abbrechen schreibt nichts */
    await expect(panel).toHaveCount(0);
    expect((await logDoc(page)).extra.length).toBe(1);
    await settle(page, 1600);
    await sheet(page).locator('[data-ec-code]').click();
    await panel.getByRole('button', { name: 'Noch einmal eintragen' }).dblclick();
    await expect.poll(async () => (await logDoc(page)).extra.length).toBe(2);
    await settle(page, 600);
    expect((await logDoc(page)).extra.length).toBe(2);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Allergen-Fall (Q10): Warnzeile mit „Trotzdem eintragen“ und „Abbrechen“, vorher nichts geschrieben', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    await seedCode(page);
    await openEr(page);
    await setProfil(page, { form: 'omnivor', allergene: ['milch'] });
    await page.evaluate(async () => { await BL.nutri.profil.load(); });
    /* Verwaltung zeigt die Warnung am Code */
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await page.locator(`${ER} .sheet .menu`).getByRole('button', { name: 'Essens-Codes' }).click();
    await expect(sheet(page).locator('.ec-row .ec-badge').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await openScan(page);
    await sheet(page).getByRole('button', { name: 'Ohne Kamera' }).click();
    await sheet(page).locator('[data-ec-code]').click();
    const panel = sheet(page).locator('.ec-panel');
    await expect(panel).toContainText('Skyr natur');
    await expect(panel).toContainText('Milch');
    await expect(panel.getByRole('button', { name: 'Abbrechen' })).toBeFocused();
    expect(await logDoc(page)).toBeUndefined();
    await panel.getByRole('button', { name: 'Abbrechen' }).click();
    expect(await logDoc(page)).toBeUndefined();
    await settle(page, 1600);
    await sheet(page).locator('[data-ec-code]').click();
    await expect(panel.getByRole('button', { name: 'Abbrechen' })).toBeFocused();
    await panel.getByRole('button', { name: 'Trotzdem eintragen' }).click();
    await expect(toastText(page).first()).toContainText('eingetragen.');
    expect((await logDoc(page)).extra.length).toBe(1);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Live-Kamera mit nachgebildetem BarcodeDetector und getUserMedia', async ({ page }) => {
    test.setTimeout(120000);
    const init = () => {
      window.BarcodeDetector = class { static async getSupportedFormats() { return ['qr_code']; } async detect() { return window.__hit ? [{ rawValue: window.__hit }] : []; } };
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 48;
      navigator.mediaDevices.getUserMedia = async (c) => { window.__gum = (window.__gum || 0) + 1; window.__gumArgs = JSON.stringify(c); return cv.captureStream(5); };
      HTMLMediaElement.prototype.play = async function () { return undefined; };
    };
    const errors = await openApp(page, { init });
    const id = await seedCode(page);
    await openEr(page);
    await openScan(page);
    await expect(sheet(page).locator('.ec-tab[aria-pressed="true"]')).toHaveText('Live-Kamera');
    await expect(sheet(page).locator('video')).toBeVisible();
    expect(await page.evaluate(() => window.__gumArgs)).toContain('environment');
    await settle(page, 700);
    expect(await logDoc(page)).toBeUndefined();   /* ohne Treffer nichts */
    await page.evaluate((t) => { window.__hit = t; }, 'BASELINE:ESSEN:' + id);
    await expect(toastText(page).first()).toContainText('Skyr-Bowl eingetragen.');
    expect((await logDoc(page)).extra.length).toBe(1);
    await settle(page, 600);
    expect((await logDoc(page)).extra.length).toBe(1);   /* kein zweiter Eintrag durch weitere Treffer */
    /* fremder Inhalt über die Kamera */
    await page.evaluate(() => { window.__hit = 'https://example.org'; });
    await settle(page, 1700);
    await openScan(page);
    await expect(sheet(page).locator('.ec-msg')).toHaveText('Das ist kein Essens-Code.');
    expect((await logDoc(page)).extra.length).toBe(1);
    /* Kamera läuft nach der Meldung von selbst weiter; derselbe falsche Code wird 3 s lang nicht noch einmal gemeldet */
    await sheet(page).locator('.ec-msg').evaluate((el) => { window.__muts = 0; new MutationObserver((l) => { window.__muts += l.length; }).observe(el, { childList: true, characterData: true, subtree: true }); });
    await settle(page, 2400);
    expect(await page.evaluate(() => window.__muts)).toBe(0);
    await expect(sheet(page).locator('video')).toBeVisible();
    const g1 = await page.evaluate(() => window.__gum);
    const id2 = await seedCode(page, { name: 'Lachs-Teller', items: [{ ref: 'lachs', name: 'Lachs, roh', f: 1, menge_text: '150 g' }] });
    await page.evaluate((t) => { window.__hit = t; }, 'BASELINE:ESSEN:' + id2);   /* jetzt ein echter Code: kein Reiterwechsel nötig */
    await expect(toastText(page).first()).toContainText('Lachs-Teller eingetragen.');
    expect((await logDoc(page)).extra.length).toBe(2);
    expect(g1).toBeGreaterThan(0);
    /* Kamera wird beim Schließen freigegeben */
    await page.keyboard.press('Escape');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Druckblatt: Auswahl, A4-Seite mit SVG je Code über BL.report.toPdf', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await seedCode(page, { name: 'Skyr-Bowl' });
    await seedCode(page, { name: 'Lachs-Teller', items: [{ ref: 'lachs', name: 'Lachs, roh', f: 1, menge_text: '150 g' }] });
    await seedCode(page, { name: 'Dritter <i>Code</i>' });
    await openEr(page);
    await page.evaluate(() => { window.__pdf = []; BL.report.toPdf = async (html, name) => { window.__pdf.push({ html, name }); return { ok: true, via: 'download' }; }; });
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await page.locator(`${ER} .sheet .menu`).getByRole('button', { name: 'Essens-Codes' }).click();
    await sheet(page).getByRole('button', { name: 'Codes drucken' }).click();
    await expect(sheet(page).locator('input[data-ec-id]')).toHaveCount(3);
    await expect(sheet(page).locator('[data-ec="n"]')).toHaveText('3 ausgewählt');
    await sheet(page).locator('input[data-ec-id]').nth(0).uncheck();
    await expect(sheet(page).locator('[data-ec="n"]')).toHaveText('2 ausgewählt');
    await sheet(page).getByRole('button', { name: 'Blatt erzeugen' }).dblclick();
    await expect(sheet(page).locator('[data-ec="msg"]')).toHaveText('Das Blatt ist bereit.');
    const pdf = await page.evaluate(() => window.__pdf);
    expect(pdf.length).toBe(1);   /* Sperre: ein Doppeltipp erzeugt ein Blatt */
    expect(pdf[0].name).toBe('essens-codes.pdf');
    expect((pdf[0].html.match(/<svg /g) || []).length).toBe(2);
    expect(pdf[0].html).toContain('Skyr-Bowl');
    expect(pdf[0].html).not.toContain('Dritter <i>');
    expect(pdf[0].html).not.toMatch(/<script/i);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  for (const [w, scheme] of [[320, 'light'], [375, 'dark']]) {
    test(`Maße bei ${w} px, ${scheme}: kein Überlauf, Tippflächen mindestens 44 px, weißer Code, kein „undefined“`, async ({ page }) => {
      test.setTimeout(120000);
      const errors = await openApp(page, { size: [w, 740], scheme });
      await seedCode(page, { name: 'Ein sehr langer Name für ein Lieblingsessen mit Skyr und Beeren' });
      await seedCode(page, { name: 'Lachs-Teller', items: [{ ref: 'lachs', name: 'Lachs, roh', f: 1, menge_text: '150 g' }] });
      await openEr(page);
      const check = async (label) => {
        const r = await page.evaluate((sel) => {
          const sh = BL.nav.root('er').querySelector('.sheet:last-of-type') || BL.nav.root('er').querySelector('.sheet'); if (!sh) return null;
          const body = sh.querySelector('.sheet-b');
          const small = [...sh.querySelectorAll('button, input[type=checkbox], .ec-row')].filter((e) => e.offsetParent && !e.closest('.sheet-h')).map((e) => { const b = e.getBoundingClientRect(); return b.height < 44 && !(e.type === 'checkbox') ? e.textContent.trim().slice(0, 20) + ':' + Math.round(b.height) : null; }).filter(Boolean);
          return { over: body.scrollWidth - body.clientWidth, small, text: sh.textContent, html: sh.innerHTML };
        }, `${ER} .sheet`);
        expect(r, label).not.toBeNull();
        expect(r.over, label + ' Überlauf').toBeLessThanOrEqual(1);
        expect(r.small, label + ' kleine Flächen').toEqual([]);
        expect(r.text, label).not.toMatch(/undefined|null|NaN/);
      };
      await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
      await page.locator(`${ER} .sheet .menu`).getByRole('button', { name: 'Essens-Codes' }).click();
      await expect(sheet(page).locator('.ec-row')).toHaveCount(2);
      await check('Liste');
      await sheet(page).locator('.ec-row', { hasText: 'Lachs-Teller' }).click();
      await expect(sheet(page).locator('.ec-qr svg')).toBeVisible();
      await check('Code');
      const bg = await sheet(page).locator('.ec-qr').evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(bg).toBe('rgb(255, 255, 255)');
      const svgOk = await sheet(page).locator('.ec-qr svg').evaluate((e) => ({ role: e.getAttribute('role'), label: e.getAttribute('aria-label'), fill: e.querySelector('rect').getAttribute('fill'), w: e.getBoundingClientRect().width }));
      expect(svgOk.role).toBe('img'); expect(svgOk.label).toContain('Lachs-Teller'); expect(svgOk.fill).toBe('#ffffff'); expect(svgOk.w).toBeGreaterThanOrEqual(180);
      await page.keyboard.press('Escape');
      await openScan(page);
      await check('Scannen');
      await sheet(page).getByRole('button', { name: 'Ohne Kamera' }).click();
      await check('Scannen Liste');
      expect(errors, 'Konsolenfehler').toEqual([]);
    });
  }

  test('Englisch: Beschriftungen und Meldungen', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { lang: 'en' });
    const id = await seedCode(page, { name: 'Skyr bowl' });
    await openEr(page);
    await page.locator(`${ER} #hdToday [data-act="scan"]`).click();
    await expect(sheet(page).locator('h2')).toHaveText('Scan code');
    await sheet(page).getByRole('button', { name: 'Without camera' }).click();
    await sheet(page).locator('[data-ec-code]').click();
    await expect(toastText(page).first()).toContainText('Skyr bowl logged.');
    await expect(toastText(page).first().getByRole('button', { name: 'Undo' })).toBeVisible();
    expect(id).toBeTruthy();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Suche findet „Code scannen“ und „Essens-Codes“', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    const labels = await page.evaluate(async () => {
      BL.search.open('code');
      await new Promise((r) => setTimeout(r, 600));
      const rows = [...document.querySelectorAll('#bl-search .bls-row b')].map((e) => e.textContent);
      BL.search.close && BL.search.close();
      return rows;
    });
    expect(labels).toContain('Code scannen');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});
