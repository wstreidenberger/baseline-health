/* Import-Bildschirm (Modul im) mit Systemsprache Englisch: Datei bis zur Vorschau und bis „fertig“ durchspielen, Zahlen im Format der Sprache,
   keine deutschen Restwörter in sichtbaren Texten (Datenwerte wie Kennungen der Sammlungen ausgenommen). */
import { test, expect } from '@playwright/test';
import { readFixture, fixturePath } from '../fixtures/load-fixture.mjs';

const GERMAN = /[äöüß]|\b(und|nicht|oder|noch|wird|werden|wurde|deine|deinen|kann|für|bitte|keine|dein|diese|dieser|bei|auch|wenn|zum|zur|Einträge|Eintrag|Bereich|Bereichen|Datei|Daten|Sicherung|Vorschau|Fehler|Erstellt|Quelle|Gesamt|Weiter|Zurück|Abbrechen|Übersicht|übernommen|zusammengeführt|Fertig|Fortschritt|Blutwerte|Schlafnächte|Gesundheitswerte|Einkäufe|Ziele|Befunde|Lebensmittel|Einstellungen|Trainingseinheiten|von)\b/;

async function openFirstRun(page, lang) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.backup);
  await page.evaluate(async (l) => { await BL.storeAdmin.clearAll(); try { localStorage.clear(); localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.i18n && BL.i18n.isReady() && BL.firstRun === true);
  await page.locator('#host-ob .ob-card:not(.out) [data-a="next"]').click();
  await page.locator('#host-ob .ob-card:not(.out) [data-a="import"]').click();
  await expect(page.locator('#host-im')).toBeVisible();
  return errors;
}

/** Sichtbare Texte des Import-Bildschirms (Textknoten, Attribute, Optionen) ohne Datenwerte (.tag, Dateiname) */
const visible = (page) => page.evaluate(() => {
  const host = document.getElementById('host-im'); const root = host.shadowRoot || host; const out = [];
  const vis = (e) => { for (let x = e; x && x !== host; x = x.parentElement) { if (x.hidden) return false; const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden') return false; } return true; };
  const w = document.createTreeWalker(root, 4); let n;
  while ((n = w.nextNode())) {
    const p = n.parentElement; if (!p || p.closest('script,style,svg,.tag,#v-titel,[data-no-i18n]') || !vis(p)) continue;
    const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t) out.push(t);
  }
  root.querySelectorAll('[placeholder],[aria-label],[title]').forEach((e) => { if (!vis(e)) return; ['placeholder', 'aria-label', 'title'].forEach((a) => { const v = e.getAttribute(a); if (v) out.push(v); }); });
  return out;
});
const restwoerter = async (page) => (await visible(page)).filter((t) => GERMAN.test(t));

test('Import-Bildschirm auf Englisch: Vorschau, Fortschritt und Fertig-Seite ohne deutsche Texte, Zahlen im englischen Format', async ({ page }) => {
  const errors = await openFirstRun(page, 'en');
  expect(await restwoerter(page)).toEqual([]);

  const chooser = page.waitForEvent('filechooser');
  await page.locator('#btn-datei').click();
  await (await chooser).setFiles(fixturePath());
  await expect(page.locator('#s-vorschau')).toBeVisible();
  const fx = readFixture();
  const info = await page.evaluate(() => { const r = document.getElementById('host-im').shadowRoot || document.getElementById('host-im'); const q = (x) => r.querySelector(x), Q = (x) => r.querySelectorAll(x); return ({ total: q('#v-total').textContent, meta: q('#v-meta').textContent, rows: [...Q('#v-rows tr')].map((r) => r.firstElementChild.firstChild.textContent) }); });
  expect(info.meta).toMatch(/^Created .+ · Source: .+ · Format \d+$/);
  expect(info.total).toBe(await page.evaluate((n) => BL.i18n.num(n, { d: 0 }), Number(info.total.replace(/\D/g, ''))));
  expect(info.rows.length).toBe(Object.keys(fx.collections).length);
  expect(await restwoerter(page)).toEqual([]);

  await page.locator('#btn-import').click();
  await expect(page.locator('#s-fertig')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#f-titel')).toHaveText('Import complete');
  await expect(page.locator('#f-text')).toHaveText(/^[\d,]+ entries in \d+ areas imported \(\d+\.\d s\)\.$/);
  expect(await restwoerter(page)).toEqual([]);

  await page.locator('#btn-weiter').click();
  await page.waitForFunction(() => BL.firstRun === false && BL.nav.current() === 'einrichtung');
  await expect(page.locator('#host-ob .ob-card:not(.out)')).toBeVisible();
  await expect(page.locator('#host-ob #obEyebrow')).toHaveText(/2.+6/);
  expect(errors.filter((e) => /backup|import|store|Datenbank/i.test(e))).toEqual([]);
});

test('Import-Bildschirm auf Englisch: Fehlermeldungen der Prüfung, Datenverwaltung mit Export und Sicherung', async ({ page }) => {
  await openFirstRun(page, 'en');
  /* kaputte Datei -> übersetzte Meldung aus core/90-backup.js */
  await page.evaluate(() => { BL.files.pickFiles = async () => [{ name: 'kaputt.json', text: '{nicht json' }]; });
  await page.locator('#btn-datei').click();
  await expect(page.locator('#host-im #msg')).toHaveText('The file is not valid JSON.');
  await page.evaluate(() => { BL.files.pickFiles = async () => [{ name: 'leer.json', text: '  ' }]; });
  await page.locator('#btn-datei').click();
  await expect(page.locator('#host-im #msg')).toHaveText('The file is empty.');

  /* Datenverwaltung (kein Erststart): Export-Karte und automatische Sicherung */
  await page.evaluate(async () => { await BL.backup.markStarted(); await BL.i18n.setLang('en', { noReload: true }); });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.i18n && BL.i18n.isReady() && BL.nav && BL.files);
  await page.evaluate(() => {
    BL.files.isNative = () => true;
    BL.backup.status = async () => ({ letztes: { ok: true, t: Date.now(), bytes: 3 * 1048576 + 200000 }, aufbewahrt: 5, passwortGesetzt: false, dateien: [{ name: 'baseline-auto.json', size: 2048, mtime: Date.now() }] });
    BL.backup.share = async () => ({ ok: true, via: 'download', filename: 'baseline-export.json', counts: { a: 1500, b: 3 }, bytes: 3 * 1048576 + 200000 });
    BL.nav.go('uebersicht');
  });
  await page.evaluate(() => BL.nav.go('import'));
  await expect(page.locator('#c-export')).toBeVisible();
  await expect(page.locator('#auto-text')).toContainText('Last backup:');
  await expect(page.locator('#auto-text')).toContainText('the last 5 are kept');
  await expect(page.locator('#auto-text')).toContainText('3.2 MB');
  await page.locator('#btn-export').click();
  await expect(page.locator('#export-info')).toHaveText('baseline-export.json: 1,503 entries in 2 areas, 3.2 MB. The file is in your Downloads.');
  await page.locator('#auto-list .btn').click();
  await expect(page.locator('#auto-list .btn')).toHaveText('Really replace?');
  expect(await restwoerter(page)).toEqual([]);
});
