/* Experimente: Quelle „Haut & Pflege“ (pf_werte, RM-1211 R1): Auswahl im Formular, Auswertung mit 2 Wochenwerten je Zeitraum, „zu wenig Daten“ mit Anzahl. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';

const ex = (page) => page.locator('#host-ex');
const sheet = (page) => ex(page).locator('.sheet');
const ROUTINE = { id: 'r_zahltest', name: 'Testroutine', schritte: [{ id: 'a1', text: 'Haken' }, { id: 'z1', text: 'Zählen', zahl: { label: 'Testpunkte', min: 0, max: 200, richtung: 'runter', ampel: [3, 10] } }], rhythmus: { art: 'taeglich', slots: [] }, seit: '2026-09-01' };
const lg = (datum, w) => ({ datum, routine: 'r_zahltest', routine_name: 'Testroutine', slot: null, schritte: { a1: false, z1: true }, werte: { z1: w }, uebersprungen: false, t: 1, quelle: 'app' });

async function start(page, logs, size = null) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (size) await page.setViewportSize({ width: size, height: 800 });
  await page.clock.setFixedTime(new Date('2026-11-02T10:00:00+01:00'));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.care && BL.experiments);
  await page.evaluate(async (d) => {
    await BL.storeAdmin.clearAll(); await BL.backup.markStarted();
    await BL.care.saveRoutine(d.r);
    const db = await BL.store('');
    for (const l of d.logs) await db.doc('pf_log/' + l.datum + '_r_zahltest').set(l);
  }, { r: ROUTINE, logs });
  await page.evaluate(() => BL.nav.go('experimente'));
  await expect(ex(page).locator('#exTabE')).toBeVisible();
  return errors;
}
async function create(page) {
  await ex(page).locator('#exNeu').click();
  await sheet(page).locator('#exfT').fill('Testlauf A');
  await sheet(page).locator('#exfI').fill('Testmittel A');
  await sheet(page).locator('#exfS').fill('2026-10-15');
  await expect(sheet(page).locator('[data-z="pf_werte:r_zahltest.z1"]')).toHaveText('Testroutine: Testpunkte');
  await sheet(page).locator('[data-z="pf_werte:r_zahltest.z1"]').click();
  await sheet(page).locator('#exfSave').click();
}

test.describe('Experiment-Quelle Haut & Pflege', () => {
  test('X1 je 2 Wochenwerte: Mittel und Differenz ohne Intervall und ohne Effektstärke; Dokument speichert die Quelle', async ({ page }) => {
    const errors = await start(page, [lg('2026-10-04', 12), lg('2026-10-11', 10), lg('2026-10-18', 6), lg('2026-10-25', 4), lg('2026-11-01', 2)]);
    await create(page);
    const res = sheet(page).locator('.ex-res[data-ziel="pf_werte:r_zahltest.z1"]');
    await expect(res.locator('.ex-line')).toContainText('-7');
    await expect(res.locator('.ex-line')).toContainText('Werte 2/3');
    await expect(res.locator('.ex-line')).toContainText('Zu wenige Werte für ein Intervall');
    await expect(res.locator('.ex-line')).not.toContainText('95-%-Intervall');
    await expect(res).toContainText('Mittelwert vorher 11');
    await expect(res).not.toContainText('Hedges');
    await expect(res.locator('.ex-zw')).toHaveCount(0);
    const docs = await page.evaluate(async () => { const s = await (await BL.store('')).collection('experimente').get(); return s.docs.map((d) => d.data()); });
    expect(docs[0].zielgroessen[0]).toMatchObject({ quelle: 'pf_werte', key: 'r_zahltest.z1' });
    expect(errors).toEqual([]);
  });

  test('X2 nur 1 Wert vor dem Start: „zu wenig Daten“ mit Anzahl 1/3 und Grenze 2, kein Ergebnis', async ({ page }) => {
    const errors = await start(page, [lg('2026-10-11', 10), lg('2026-10-18', 6), lg('2026-10-25', 4), lg('2026-11-01', 2)]);
    await create(page);
    const res = sheet(page).locator('.ex-res[data-ziel="pf_werte:r_zahltest.z1"]');
    await expect(res.locator('.ex-zw')).toContainText('1/3');
    await expect(res.locator('.ex-zw')).toContainText('mindestens 2');
    await expect(res.locator('.ex-line')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('X3 Coach-Werkzeug propose_experiment kennt pf_werte; Auswertung über get_experiment liefert n und min_n', async ({ page }) => {
    await start(page, [lg('2026-10-04', 12), lg('2026-10-11', 10), lg('2026-10-18', 6), lg('2026-10-25', 4)]);
    const r = await page.evaluate(async () => {
      const t = BL.toolsWrite.tool('propose_experiment');
      const doc = { titel: 'Testlauf B', intervention: 'Testmittel A', start: '2026-10-15', zielgroessen: [{ quelle: 'pf_werte', key: 'r_zahltest.z1', richtung: 'runter' }] };
      const ev = await BL.experiments.evaluate(Object.assign({ baseline_tage: 14, stoerfaktoren: [] }, doc), { heute: '2026-11-02' });
      return { enumHat: JSON.stringify(t && t.inputSchema).includes('pf_werte'), erg: ev.ergebnisse[0] };
    });
    expect(r.enumHat).toBe(true);
    expect(r.erg).toMatchObject({ quelle: 'pf_werte', n_vor: 2, n_nach: 2, min_n: 2, hinweis: 'wenige_werte' });
  });

  test('X5 S-4: Mittelwerte mit einer Nachkommastelle (5,5), Differenz −5,5, kein Leerzeichen vor dem Punkt, Name statt Schlüssel', async ({ page }) => {
    const errors = await start(page, [lg('2026-10-04', 12), lg('2026-10-11', 10), lg('2026-10-18', 6), lg('2026-10-25', 5)]);
    await page.evaluate(async () => {
      const db = await BL.store('');
      await db.doc('experimente/x1').set({ id: 'x1', titel: 'Testlauf C', hypothese: '', intervention: 'Testmittel A', start: '2026-10-15', ende: null, baseline_tage: 14, zielgroessen: [{ quelle: 'pf_werte', key: 'r_zahltest.z1', label: 'r_zahltest.z1', richtung: 'runter' }], stoerfaktoren: [], status: 'laeuft', notiz: '', erstellt: 1, geaendert: 1, auswertung: null, quelle: 'coach' });
      BL.emit('experiment', { id: 'x1' });
    });
    await page.evaluate(() => BL.nav.go('experimente', { id: 'x1' }));
    const res = sheet(page).locator('.ex-res[data-ziel="pf_werte:r_zahltest.z1"]');
    await expect(res.locator('b')).toHaveText('Testroutine: Testpunkte');
    await expect(res.locator('.ex-line')).toContainText('-5,5');
    await expect(res).toContainText('Mittelwert vorher 11, währenddessen 5,5.');
    expect(errors).toEqual([]);
  });

  test('X4 320 px: Ergebnis und Hinweis ohne Querscroll', async ({ page }) => {
    await start(page, [lg('2026-10-04', 12), lg('2026-10-11', 10), lg('2026-10-18', 6), lg('2026-10-25', 4), lg('2026-11-01', 2)], 320);
    await create(page);
    await expect(sheet(page).locator('.ex-line')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(await sheet(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  });
});
