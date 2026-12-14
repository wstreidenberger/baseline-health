/* F9 Baseline-Check (C5): fünf Schritte mit Status, Formulare schreiben in dd_tests / hc_tage / koerper_messungen, Erinnerung „Bluttest in 6 Monaten" (BL.notify-Mock),
   Aniva-Empfehlungslink mit Kennzeichnung, Trainings-Schnellstart. Die Uhr steht fest auf 2026-11-01 12:00 (Europe/Berlin, MEZ). */
import { test, expect } from '@playwright/test';
import { getDoc, putDoc, countDocs } from '../helpers/c-helpers.mjs';

const NOW = '2026-11-01T12:00:00+01:00';
const HEUTE = '2026-11-01';
const bc = (page) => page.locator('#host-bc');
const sheet = (page) => bc(page).locator('.sheet');
const PROFIL = { name: 'Max Beispiel', geburtsdatum: '1981-03-10', geschlecht: 'm', groesse_cm: 180 };

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.baselinecheck && BL.measure && BL.notify);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); BL.notify.setMock({ perm: 'granted' }); });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  if (o.profil) await page.evaluate(async (p) => { await BL.config.patch({ profile: p }); }, PROFIL);
  return errors;
}
const open = async (page, schritt) => {
  await page.evaluate(() => BL.nav.go('baselinecheck'));
  await expect(bc(page).locator('[data-step]')).toHaveCount(5);
  if (schritt) { await bc(page).locator(`[data-step="${schritt}"]`).click(); await expect(sheet(page)).toBeVisible(); }
};
const status = (page, k) => bc(page).locator(`[data-step="${k}"]`).getAttribute('data-status');

test.describe('Baseline-Check: Liste', () => {
  test('Fünf Schritte erscheinen offen mit Fortschritt 0 von 5; Profil-Zeile zählt mit; Start wird gespeichert', async ({ page }) => {
    const errors = await start(page);
    await open(page);
    const titel = await bc(page).locator('[data-step] b').allInnerTexts();
    expect(titel).toEqual(['1. Profil', '2. Blutwerte', '3. Fitnesstests', '4. Körpermaße', '5. Training']);
    for (const k of ['profil', 'blut', 'fitness', 'koerper', 'training']) expect(await status(page, k)).toBe('offen');
    await expect(bc(page).locator('#bcProg')).toHaveText('0 von 5 Schritten erledigt');
    await expect(bc(page).locator('#bcFuss')).toContainText('keine ärztliche Bewertung');
    await expect.poll(async () => (await getDoc(page, 'config/baselinecheck') || {}).gestartet).toBe(HEUTE);
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(page.locator('#host-pr [data-ext="baselinecheck"]')).toContainText('0 von 5 Schritten');
    expect(await bc(page).innerText()).not.toMatch(/Diagnose|krank|Therapie/i);
    expect(errors).toEqual([]);
  });

  test('Profil-Schritt ist erledigt, sobald Geburtsdatum, Geschlecht und Größe stehen; „Profil öffnen“ führt in die Einstellungen', async ({ page }) => {
    const errors = await start(page, { profil: true });
    await open(page, 'profil');
    await expect(sheet(page).locator('#bcPl li')).toHaveCount(4);
    await expect(sheet(page).locator('#bcPl li').nth(0)).toContainText('gesetzt');
    await expect(sheet(page).locator('#bcPl li').nth(3)).toContainText('fehlt');         /* HFmax ist freiwillig */
    await page.evaluate(() => { window.__views = []; BL.on('view', (t, o) => window.__views.push([t, o && o.sub])); });
    await sheet(page).locator('#bcGo').click();
    await expect.poll(() => page.evaluate(() => window.__views.some((v) => v[0] === 'einstellungen' && v[1] === 'profil'))).toBe(true);
    await page.evaluate(() => BL.nav.go('baselinecheck'));
    await expect.poll(() => status(page, 'profil')).toBe('erledigt');
    await expect(bc(page).locator('#bcProg')).toHaveText('1 von 5 Schritten erledigt');
    expect(errors).toEqual([]);
  });
});

test.describe('Baseline-Check: Fitnesstests', () => {
  test('Griffkraft-Formular schreibt dd_tests/<heute>, der Schritt wechselt auf erledigt und die Zeile nennt die nächste Messung', async ({ page }) => {
    const errors = await start(page, { profil: true });
    await open(page, 'fitness');
    /* Anleitungen je Test als <details> */
    await expect(sheet(page).locator('details')).toHaveCount(6);
    await expect(sheet(page).locator('details summary').first()).toHaveText('Griffkraft');
    await sheet(page).locator('details', { hasText: 'Griffkraft' }).first().locator('summary').click();
    await expect(sheet(page).locator('#bcGl')).toBeVisible();
    await sheet(page).locator('#bcGl').fill('41,5');
    await sheet(page).locator('#bcGr').fill('39');
    await sheet(page).locator('#bcSave').click();
    await expect(sheet(page)).toHaveCount(0);
    const dd = await getDoc(page, 'dd_tests/' + HEUTE);
    expect(dd).toMatchObject({ datum: HEUTE, grip_l_kg: 41.5, grip_r_kg: 39 });
    await expect.poll(() => status(page, 'fitness')).toBe('erledigt');
    expect((await getDoc(page, 'config/baselinecheck')).schritte.fitness).toEqual({ status: 'erledigt', datum: HEUTE });
    await expect(bc(page).locator('[data-step="fitness"] small')).toContainText('nächste Messung ab');
    await expect(bc(page).locator('#bcProg')).toContainText('2 von 5');           /* Profil (aus dem Profil abgeleitet) und Fitness */
    expect(errors).toEqual([]);
  });

  test('Mehrere Tests in einem Zug: Sit-Rise, Einbeinstand, Liegestütze und Cooper-Schätzung (42,4) landen in dd_tests und hc_tage/VO2max; ungültige Werte schreiben nichts', async ({ page }) => {
    const errors = await start(page, { profil: true });
    await open(page, 'fitness');
    const q = (id) => sheet(page).locator('#' + id);
    for (const t of ['Sit-Rise-Test', 'Einbeinstand', 'Liegestütze', 'VO2max-Schätzung']) await sheet(page).locator('details', { hasText: t }).first().locator('summary').click();
    await q('bcSr').fill('11');
    await q('bcPu').fill('25');
    await q('bcSave').click();
    await expect(q('bcM')).toContainText('0 bis 10');
    expect(await countDocs(page, 'dd_tests')).toBe(0);                             /* nichts geschrieben */
    await q('bcSr').fill('8,5');
    await q('bcEl').fill('12,5');
    await q('bcEr').fill('10');
    await q('bcMeth').selectOption('cooper');
    await expect(q('bcEst')).toContainText('Noch nicht genug');
    await q('bcMeter').fill('2400');
    await expect(q('bcEst')).toContainText('42,4');
    await q('bcSave').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await getDoc(page, 'dd_tests/' + HEUTE)).toMatchObject({ pushups: 25, sitrise: 8.5, oneleg_l: 12.5, oneleg_r: 10 });
    const v = await getDoc(page, 'hc_tage/VO2max__' + HEUTE);
    expect(v.felder['VO2max (ml/min/kg)'].avg).toBe(42.4);
    expect(v).toMatchObject({ quelle: 'manuell', methode: expect.stringContaining('Cooper') });
    expect(errors).toEqual([]);
  });
});

test.describe('Baseline-Check: Körpermaße und Training', () => {
  test('Körpermaße schreiben hc_tage/Gewicht__<heute>, koerper_messungen (Taille, KFA mit Quelle) und die Größe ins Profil', async ({ page }) => {
    const errors = await start(page);
    await open(page, 'koerper');
    const q = (id) => sheet(page).locator('#' + id);
    await q('bcGew').fill('82,3');
    await q('bcTa').fill('88');
    await q('bcGr').fill('181');
    await q('bcKfa').fill('17,5');
    await q('bcQ').selectOption('dexa');
    await q('bcSave').click();
    await expect(sheet(page)).toHaveCount(0);
    expect((await getDoc(page, 'hc_tage/Gewicht__' + HEUTE)).felder.Gewicht.avg).toBe(82.3);
    expect(await getDoc(page, 'koerper_messungen/' + HEUTE)).toMatchObject({ taille_cm: 88, koerperfett_pct: 17.5, quelle: 'dexa' });
    expect(await page.evaluate(() => BL.config.get().profile.groesse_cm)).toBe(181);
    await expect.poll(() => status(page, 'koerper')).toBe('erledigt');
    expect(errors).toEqual([]);
  });

  test('Trainings-Schnellstart öffnet den Plan-Assistenten und merkt den Schritt als geplant; „Als erledigt markieren“ setzt ihn', async ({ page }) => {
    const errors = await start(page);
    await open(page, 'training');
    await page.evaluate(() => { window.__views = []; BL.on('view', (t, o) => window.__views.push([t, o && o.sub])); });
    await sheet(page).locator('#bcGo').click();
    await expect.poll(() => page.evaluate(() => window.__views.some((v) => v[0] === 'training' && v[1] === 'wizard'))).toBe(true);
    expect((await getDoc(page, 'config/baselinecheck')).schritte.training.status).toBe('geplant');
    await page.evaluate(() => BL.nav.go('baselinecheck'));
    await expect.poll(() => status(page, 'training')).toBe('geplant');
    await bc(page).locator('[data-step="training"]').click();
    await sheet(page).locator('#bcDone').click();
    await expect.poll(() => status(page, 'training')).toBe('erledigt');
    expect(errors).toEqual([]);
  });
});

test.describe('Baseline-Check: Blutwerte', () => {
  test('Markerliste nach Kategorien (mit Altersuhren-Set); Aniva-Link exakt mit Kennzeichnung, Schritt wird „geplant“', async ({ page }) => {
    const errors = await start(page);
    await open(page, 'blut');
    const kat = await sheet(page).locator('details summary').allInnerTexts();
    expect(kat.length).toBe(9);
    expect(kat.join('|')).toContain('Lipide (mit ApoB und Lp(a))');
    expect(kat.join('|')).toContain('Altersuhren-Set');
    expect(kat.join('|')).toContain('Niere und Leber (mit Cystatin C)');
    await sheet(page).locator('details', { hasText: 'Lipide' }).first().locator('summary').click();
    await expect(sheet(page).locator('details[open] .bc-marker li').filter({ hasText: 'ApoB' })).toHaveCount(1);
    await expect(sheet(page).locator('#bcRef')).toContainText('Empfehlungslink');
    await expect(sheet(page).locator('#bcRef')).toContainText('keine Mehrkosten');
    await expect(sheet(page).locator('#bcAn')).toContainText('Empfehlungslink');
    await page.evaluate(() => { window.__opened = []; BL.files.openUrl = async (u) => { window.__opened.push(u); }; });
    await sheet(page).locator('#bcAn').click();
    await expect.poll(() => page.evaluate(() => window.__opened)).toEqual(['https://anivahealth.com']);
    await expect.poll(async () => ((await getDoc(page, 'config/baselinecheck')) || { schritte: {} }).schritte.blut).toMatchObject({ status: 'geplant' });
    expect(errors).toEqual([]);
  });

  test('„Befund später per Coach einlesen“ öffnet den Coach mit vorbereitetem Text (sendet nichts)', async ({ page }) => {
    const errors = await start(page);
    await open(page, 'blut');
    await page.evaluate(() => { window.__views = []; BL.on('view', (t, o) => window.__views.push([t, o && o.prompt])); });
    await sheet(page).locator('#bcCo').click();
    await expect.poll(() => page.evaluate(() => window.__views.some((v) => v[0] === 'coach' && /Blutbefund einlesen/.test(v[1] || '')))).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Bluttest erledigt: Datum wird gespeichert, die Erinnerung „Bluttest in 6 Monaten“ entsteht (Mock) und plant sich, sobald Blutwerte da sind', async ({ page }) => {
    const errors = await start(page);
    /* Ein Blutwert vom Abnahmetag, damit die Planung von BL.notify (Typ bluttest) einen Termin berechnen kann */
    await putDoc(page, 'werte/hb__2026-10-30', { id: 'hb__2026-10-30', marker: 'hb', datum: '2026-10-30', wert: 15.1 });
    await open(page, 'blut');
    await sheet(page).locator('#bcD').fill('2026-10-30');
    await expect(sheet(page).locator('label.bc-chk')).toContainText('In 6 Monaten erinnern');
    await sheet(page).locator('#bcDone').click();
    await expect(sheet(page)).toHaveCount(0);
    expect((await getDoc(page, 'config/baselinecheck')).schritte.blut).toEqual({ status: 'erledigt', datum: '2026-10-30' });
    const r = await getDoc(page, 'erinnerungen/baselinecheck_blut');
    /* Bei vorhandenen Blutwerten schreibt BL.notify den berechneten Termin zurück: letzter Wert (30.10.) plus 180 Tage Planungsintervall der Kategorie Blutbild */
    expect(r).toMatchObject({ id: 'baselinecheck_blut', typ: 'bluttest', titel: 'Bluttest in 6 Monaten', faellig: '2027-04-28', aktiv: true, quelle: 'baselinecheck', ziel: 'baselinecheck' });
    const pend = await page.evaluate(() => BL.notify.mock().pending);
    expect(pend.filter((n) => n.extra && n.extra.erinnerung === 'baselinecheck_blut')).toHaveLength(1);
    await expect.poll(() => status(page, 'blut')).toBe('erledigt');
    await expect(bc(page).locator('[data-step="blut"] small')).toContainText('nächste Messung ab 30.04.2027');   /* 6 Monate nach dem Abnahmedatum */
    /* erneut öffnen: Hinweis auf die vorhandene Erinnerung, kein zweites Dokument */
    await bc(page).locator('[data-step="blut"]').click();
    await expect(sheet(page).locator('#bcRi')).toContainText('Erinnerung vorhanden');
    await sheet(page).locator('#bcDone').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await countDocs(page, 'erinnerungen')).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Ohne Blutwerte und ohne abgewählte Erinnerung: Dokument ohne geplante Benachrichtigung; abgewählt legt gar nichts an', async ({ page }) => {
    const errors = await start(page);
    await open(page, 'blut');
    await sheet(page).locator('#bcRe').uncheck();
    await sheet(page).locator('#bcDone').click();
    await expect.poll(() => status(page, 'blut')).toBe('erledigt');
    expect(await countDocs(page, 'erinnerungen')).toBe(0);
    await bc(page).locator('[data-step="blut"]').click();
    await sheet(page).locator('#bcRe').check();
    await sheet(page).locator('#bcDone').click();
    await expect(sheet(page)).toHaveCount(0);
    expect((await getDoc(page, 'erinnerungen/baselinecheck_blut')).faellig).toBe('2027-05-01');
    expect(await page.evaluate(() => BL.notify.mock().pending.length)).toBe(0);   /* BL.notify plant den Typ bluttest nach den Blutwerten: ohne Werte kein Termin */
    expect(errors).toEqual([]);
  });

  test('Daten aus anderen Bereichen zählen mit: Blutwert, Fitnesswert, Körpermaß und Einheit machen die Schritte erledigt (ohne zu speichern)', async ({ page }) => {
    const errors = await start(page, { profil: true });
    await putDoc(page, 'werte/hb__2026-10-30', { id: 'hb__2026-10-30', marker: 'hb', datum: '2026-10-30', wert: 15.1 });
    await putDoc(page, 'dd_tests/2026-10-20', { datum: '2026-10-20', pushups: 30 });
    await putDoc(page, 'koerper_messungen/2026-10-25', { datum: '2026-10-25', taille_cm: 90 });
    await putDoc(page, 'sessions/s1', { id: 's1', date: '2026-10-28', ex: [] });
    await open(page);
    await expect(bc(page).locator('#bcProg')).toHaveText('5 von 5 Schritten erledigt');
    await expect(bc(page).locator('[data-step="fitness"] small')).toContainText('erledigt am');
    const gespeichert = await getDoc(page, 'config/baselinecheck');           /* gespeichert ist nur der Start; erledigt kommt aus den Daten */
    expect(Object.values(gespeichert.schritte).map((x) => x.status)).toEqual(['offen', 'offen', 'offen', 'offen', 'offen']);
    expect(errors).toEqual([]);
  });
});

test.describe('Baseline-Check: Kern und Bedienbarkeit', () => {
  test('progress, due und addMonths rechnen (Monatsende, Intervalle) und normalize verwirft Ungültiges', async ({ page }) => {
    const errors = await start(page);
    const r = await page.evaluate(() => {
      const B = BL.baselinecheck;
      const doc = { gestartet: '2026-11-01', schritte: { profil: { status: 'erledigt' }, blut: { status: 'erledigt', datum: '2026-08-31' }, fitness: { status: 'geplant' }, koerper: { status: 'quatsch' }, training: { status: 'erledigt', datum: 'kein-datum' } }, intervalle: { blut_monate: 6, fitness_monate: 0, koerper_monate: 99 } };
      return { p: B.progress(doc), leer: B.progress(null), due: B.due(doc, '2027-03-01'), n: B.normalize(doc), m1: B.addMonths('2026-08-31', 6), m2: B.addMonths('2026-01-31', 1), m3: B.addMonths('2026-11-15', 3) };
    });
    expect(r.p).toEqual({ done: 3, total: 5, next: 'fitness' });
    expect(r.leer).toEqual({ done: 0, total: 5, next: 'profil' });
    expect(r.due.blut).toEqual({ datum: '2027-02-28', faellig: true });
    expect(r.due.fitness).toEqual({ datum: null, faellig: false });
    expect(r.n.schritte.koerper).toEqual({ status: 'offen' });
    expect(r.n.schritte.training).toEqual({ status: 'erledigt' });
    expect(r.n.intervalle).toEqual({ blut_monate: 6, fitness_monate: 3, koerper_monate: 3 });
    expect(r.m1).toBe('2027-02-28'); expect(r.m2).toBe('2026-02-28'); expect(r.m3).toBe('2027-02-15');
    expect(errors).toEqual([]);
  });

  test('Bei 320 px: kein Querscroll, Knöpfe und Felder in den Sheets mindestens 44 px hoch', async ({ page }) => {
    const errors = await start(page, { size: [320, 640], profil: true });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    /* in einem Schritt messen: der Bereich zeichnet nach dem config-Ereignis aus start() entprellt neu, einzelne Zeilen-Handles können dabei kurz fehlen */
    const hs = await bc(page).locator('[data-step]').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height));
    expect(hs).toHaveLength(5);
    for (const h of hs) expect(h).toBeGreaterThanOrEqual(44);
    for (const k of ['fitness', 'koerper', 'blut']) {
      await bc(page).locator(`[data-step="${k}"]`).click();
      await expect(sheet(page)).toBeVisible();
      for (const el of await sheet(page).locator('button.btn, input.input, select.input').all()) {
        if (!(await el.isVisible())) continue;
        expect(Math.round((await el.boundingBox()).height * 10) / 10, k).toBeGreaterThanOrEqual(44);   /* auf 0,1 px gerundet: unter Last liefert die Animation des Blatts 43,99997 */
      }
      await sheet(page).getByRole('button', { name: /schlie/i }).first().click().catch(() => page.keyboard.press('Escape'));
      await expect(sheet(page)).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
});
