/* Haut & Pflege, Datenebene (Plan 1.8, P1; Abnahme A8 soweit ohne Oberfläche prüfbar): Collections pf_* im Speicher, Export mit und ohne Fotos, Import (ersetzen),
   Alles löschen, Bild-Read-Through, Log über BL.care im echten Browser, Erinnerungsvorlage „Pflege abends“, Netzwerk bleibt lokal.
   Nur synthetische Daten (test/fixtures/care-sample.json). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SAMPLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/care-sample.json'), 'utf8'));
const IMG = 'data:image/jpeg;base64,' + Buffer.from('synthetisches-testbild').toString('base64');

async function open(page) {
  const net = [];
  page.on('request', (r) => { const u = r.url(); if (!/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(u)) net.push(u); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.backup && BL.care && BL.nav);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); await BL.backup.markStarted(); });
  return net;
}
const seed = (page) => page.evaluate(async ({ cols, img }) => {
  const db = await BL.store('');
  for (const c of Object.keys(cols)) for (const id of Object.keys(cols[c])) await db.doc(c + '/' + id).set(cols[c][id]);
  await db.doc('pf_img/creme_test_c3d4').set({ img, w: 10, h: 10, t: 1 });
}, { cols: SAMPLE.collections, img: IMG });

test('Export enthält alle vier pf_*-Sammlungen; Auto-Sicherung ohne Fotos lässt pf_img weg', async ({ page }) => {
  const net = await open(page);
  await seed(page);
  const full = await page.evaluate(async () => (await BL.backup.exportAll({})).counts);
  expect(full.pf_produkte).toBe(5); expect(full.pf_routinen).toBe(6); expect(full.pf_log).toBe(7); expect(full.pf_img).toBe(1);
  const ohne = await page.evaluate(async () => (await BL.backup.exportAll({ ohneFotos: true })).counts);
  expect(ohne.pf_img).toBeUndefined();
  expect(ohne.pf_produkte).toBe(5);
  expect(net).toEqual([]);
});

test('Bild-Read-Through: Dokument lesen, ersetzen, löschen; Produkt löschen entfernt das Foto und ersetzt Schritte durch Text', async ({ page }) => {
  await open(page); await seed(page);
  const r = await page.evaluate(async (img) => {
    const db = await BL.store('');
    const s = await db.doc('pf_img/creme_test_c3d4').get();
    await BL.care.removeProdukt('creme_test_c3d4');
    const after = await db.doc('pf_img/creme_test_c3d4').get();
    const routine = (await db.doc('pf_routinen/gesicht_test_k1l2').get()).data();
    const reg = (await db.doc('pf_routinen/rasur_test_u1v2').get()).data();
    return { had: s.exists && s.data().img === img, gone: !after.exists, produkt: (await db.doc('pf_produkte/creme_test_c3d4').get()).exists, s2: routine.schritte[1], r2: reg.schritte[1] };
  }, IMG);
  expect(r.had).toBe(true); expect(r.gone).toBe(true); expect(r.produkt).toBe(false);
  expect(r.s2).toMatchObject({ produkt: null, text: 'Testcreme leicht' });
  expect(r.r2).toMatchObject({ produkt: null, text: 'Testcreme leicht' });
});

test('Import ersetzen bringt pf_* zurück; Alles löschen leert pf_*', async ({ page }) => {
  await open(page);
  const exp = { format: 'baseline-export', version: 1, exportedAt: '2026-11-07T12:00:00.000Z', source: 'test-care', collections: Object.assign({}, SAMPLE.collections, { pf_img: { creme_test_c3d4: { img: IMG, w: 10, h: 10, t: 1 } } }) };
  const imp = await page.evaluate(async (e) => { const r = await BL.backup.importJSON(e, { modus: 'ersetzen' }); return { ok: r.ok, g: r.geschrieben }; }, exp);
  expect(imp.ok).toBe(true);
  expect(imp.g).toMatchObject({ pf_produkte: 5, pf_routinen: 6, pf_log: 7, pf_img: 1 });
  const all = await page.evaluate(async () => BL.care.loadAll());
  expect(all.produkte.length).toBe(5); expect(all.routinen.length).toBe(6); expect(all.logs.length).toBe(7);
  const left = await page.evaluate(async () => { await BL.storeAdmin.clearAll(); const o = {}; for (const c of ['pf_produkte', 'pf_img', 'pf_routinen', 'pf_log']) o[c] = await BL.storeAdmin.count(c); return o; });
  expect(left).toEqual({ pf_produkte: 0, pf_img: 0, pf_routinen: 0, pf_log: 0 });
});

test('BL.care im Browser (feste Uhr Sa 2026-11-07): Beispiel-Routinen, Tagesstand, Raster, Log mit Trainings-Einheit', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-07T12:00:00+01:00'));
  await open(page); await seed(page);
  const r = await page.evaluate(async () => {
    const { routinen, logs } = await BL.care.loadAll();
    const ctx = await BL.care.trainingCtx();
    const heute = BL.care.dayStatus(routinen, logs, '2026-11-07', ctx).map((s) => [s.key, s.erledigt + '/' + s.gesamt]);
    const m = BL.care.calcCells(routinen, logs, 7, '2026-11-07', ctx);
    const g = m.zeilen.filter((z) => z.routine.id === 'gesicht_test_k1l2')[0];
    return { heute, tage: m.tage.length, gesicht: g.cells.map((c) => c.state) };
  });
  /* Sa: Gesicht beide Slots und Zähne abends fällig; Haare (Mo, Mi, Fr) nicht; Peeling ab letzter Erledigung (02.11.) überfällig; Training ohne Einheit nicht; Rasur ohne Log nicht */
  expect(r.heute).toEqual([['gesicht_test_k1l2:morgens', '0/3'], ['peeling_test_q7r8', '0/1'], ['gesicht_test_k1l2:abends', '0/3'], ['zaehne_test_m3n4:abends', '0/2']]);
  expect(r.tage).toBe(7);
  expect(r.gesicht).toEqual(['nichts', 'teil', 'voll', 'teil', 'nichts', 'nichts', 'offen']);   /* 02.: abends 2/3; 03.: abends ausgelassen, morgens voll */
  /* Training-Einheit heute beendet -> Training-Routine fällig, Log schreiben, Ereignis care */
  const t = await page.evaluate(async () => {
    const db = await BL.store('');
    await db.doc('sessions/2026-11-07-test').set({ date: '2026-11-07', finished: true });
    const ev = []; BL.on('care', (e) => ev.push(e));
    const ctx = await BL.care.trainingCtx();
    const { routinen, logs } = await BL.care.loadAll();
    const vor = BL.care.dayStatus(routinen, logs, '2026-11-07', ctx).map((s) => s.key);
    await BL.care.log({ routine: 'training_test_s9t0', schritte: ['t001'] });
    const l2 = (await BL.care.loadAll()).logs;
    const st = BL.care.dayStatus(routinen, l2, '2026-11-07', ctx).filter((s) => s.key === 'training_test_s9t0')[0];
    return { vor, st: [st.erledigt, st.gesamt, BL.care.chipState(st)], ev };
  });
  expect(t.vor).toContain('training_test_s9t0');
  expect(t.st).toEqual([1, 2, 'teil']);
  expect(t.ev).toEqual([{ datum: '2026-11-07', routine: 'training_test_s9t0', slot: null, id: '2026-11-07_training_test_s9t0' }]);
});

test('Erinnerung: Typ „pflege“ zielt auf pflege:heute, Vorlage „Pflege abends“ 21:00', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(async () => {
    const tpl = BL.notify.templates().filter((x) => x.key === 'pflege_abend')[0];
    const saved = await BL.notify.save({ typ: 'pflege', titel: 'Gesicht', zeit: '21:00', tage: [1, 3, 5], ziel: 'pflege:heute', quelle: 'app' }, { fragen: false });
    return { tpl, types: BL.notify.TYPES.includes('pflege'), typ: saved && saved.doc && saved.doc.typ, ziel: saved && saved.doc && saved.doc.ziel };
  });
  expect(r.tpl).toMatchObject({ typ: 'pflege', zeit: '21:00' });
  expect(r.tpl.label).toContain('Pflege');
  expect(r.types).toBe(true);
  expect(r.typ).toBe('pflege');
  expect(r.ziel).toBe('pflege:heute');
});

test('Tages-Blatt: Kombination mit key zuerst, Abhaken schreibt das Log, Alles erledigt, Auslassen, Zurücksetzen, Datum, 44 px, 320 px ohne Querscroll, Escape und Fokus', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-07T12:00:00+01:00'));
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page); await seed(page);
  await page.evaluate(() => { window.__closed = 0; BL.nav.go('uebersicht'); });
  await page.waitForFunction(() => { const r = BL.nav.root('ov'); return r && r.getElementById('stand'); });
  const sheet = page.locator('#host-ov .sheet');
  const doc = (id) => page.evaluate(async (i) => { const s = await (await BL.store('')).doc('pf_log/' + i).get(); return s.exists ? s.data() : null; }, id);
  await page.evaluate(() => { const r = BL.nav.root('ov'); BL.care.openDaySheet(r, '2026-11-07', { key: 'gesicht_test_k1l2:abends', onClose: () => { window.__closed++; } }); });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('h2')).toHaveText(/Pflege am/);
  await expect(sheet.locator('.cr-c').first().locator('h3')).toHaveText('Gesicht abends');
  await expect(sheet.locator('details.pk-fold > summary')).toHaveText('Weitere Routinen');
  /* Schritt abhaken: Log entsteht, Pille zählt, Fokus bleibt am Kontrollkästchen */
  const cb = sheet.locator('.cr-c').first().locator('.cr-cb').nth(1);
  await cb.check();
  await expect.poll(async () => (await doc('2026-11-07_gesicht_test_k1l2_abends') || {}).schritte).toEqual({ s001: false, s002: true, s003: false });
  await expect(sheet.locator('.cr-c').first().locator('.pill')).toHaveText('1/3');
  await expect(sheet.locator('.cr-c').first().locator('.cr-cb').nth(1)).toBeFocused();
  await sheet.locator('.cr-c').first().getByRole('button', { name: 'Alles erledigt' }).click();
  await expect.poll(async () => (await doc('2026-11-07_gesicht_test_k1l2_abends') || {}).schritte).toEqual({ s001: true, s002: true, s003: true });
  await expect(sheet.locator('.cr-c').first().locator('.pill')).toHaveText('3/3');
  await expect(sheet.locator('.cr-c').first().getByRole('button', { name: 'Alles erledigt' })).toHaveCount(0);
  await sheet.locator('.cr-c').first().getByRole('button', { name: 'Auslassen' }).click();
  await expect.poll(async () => (await doc('2026-11-07_gesicht_test_k1l2_abends') || {}).uebersprungen).toBe(true);
  await expect(sheet.locator('.cr-c').first().locator('.pill')).toHaveText('ausgelassen');
  await sheet.locator('.cr-c').first().getByRole('button', { name: 'Zurücksetzen' }).click();
  await expect.poll(async () => await doc('2026-11-07_gesicht_test_k1l2_abends')).toBeNull();
  /* Tippflächen und Querscroll */
  /* nur sichtbare Ziele: Zeilen in der zugeklappten Gruppe „Weitere Routinen“ haben Höhe 0 und sind nicht tippbar */
  for (const b of await sheet.locator('button.btn, .cr-lab').all()) { if (!(await b.isVisible())) continue; const r = await b.boundingBox(); expect(r.height, await b.textContent()).toBeGreaterThanOrEqual(43.5); }
  const sw = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: window.innerWidth, sh: (() => { const e = BL.nav.root('ov').querySelector('.sheet'); return [e.scrollWidth, e.clientWidth]; })() }));
  expect(sw.s).toBeLessThanOrEqual(sw.i); expect(sw.sh[0]).toBeLessThanOrEqual(sw.sh[1]);
  /* anderes Datum: Verlauf des 02.11. (abends 2/3 laut Beispieldaten) */
  await sheet.locator('input[type=date]').fill('2026-11-02'); await sheet.locator('input[type=date]').dispatchEvent('change');
  await expect(sheet.locator('h2')).toHaveText(/02\.11\.2026/);
  await expect(sheet.locator('.cr-c').first().locator('h3')).toHaveText('Gesicht abends');   /* der verlangte key bleibt vorn */
  await expect(sheet.locator('.cr-c').first().locator('.pill')).toHaveText('2/3');
  await expect(sheet.locator('details.pk-fold .cr-c h3')).toContainText(['Gesicht morgens']);
  /* Datum außerhalb der 29 Tage wird zurückgesetzt */
  await sheet.locator('input[type=date]').fill('2026-09-01'); await sheet.locator('input[type=date]').dispatchEvent('change');
  await expect(sheet.locator('input[type=date]')).toHaveValue('2026-11-02');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  expect(await page.evaluate(() => window.__closed)).toBe(1);
  /* Bedarf: Kombination ohne Fälligkeit erscheint, wenn sie als key verlangt wird */
  await page.evaluate(() => { BL.care.openDaySheet(BL.nav.root('ov'), '2026-11-07', { key: 'rasur_test_u1v2' }); });
  await expect(sheet.locator('.cr-c').first().locator('h3')).toHaveText('Rasur');
  await expect(sheet.locator('.cr-c').first().locator('.pill')).toHaveText('0/2');
});
