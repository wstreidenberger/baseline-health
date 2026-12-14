/* Haut & Pflege, Routinen (Plan 1.8, P2): Routine anlegen und bearbeiten (alle vier Rhythmen), Heute-Karten (Abhaken, Alles erledigt, Auslassen), Fälligkeit im Browser mit fester Uhr
   (Mi 2026-11-04 / Do 2026-11-05), Training als Ereignis, „Bei Bedarf“, Raster, Erinnerung, Löschen. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';

const MI = '2026-11-04T10:00:00+01:00', DO = '2026-11-05T10:00:00+01:00';

async function open(page, { now = MI, size = null, routinen = [], produkte = [], logs = [], sessions = [] } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (size) await page.setViewportSize({ width: size, height: 812 });
  await page.clock.setFixedTime(new Date(now));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.backup && BL.care && BL.nav);
  await page.evaluate(async (d) => {
    await BL.storeAdmin.clearAll(); await BL.backup.markStarted();
    for (const p of d.produkte) await BL.care.saveProdukt(p);
    for (const r of d.routinen) await BL.care.saveRoutine(r);
    const db = await BL.store('');
    for (const l of d.logs) await db.doc('pf_log/' + l.datum + '_' + l.routine + (l.slot ? '_' + l.slot : '')).set(l);
    for (const s of d.sessions) await db.doc('sessions/' + s.id).set(s);
  }, { routinen, produkte, logs, sessions });
  await page.evaluate(() => BL.nav.go('pflege'));
  await page.waitForFunction(() => { const r = BL.nav.root('pf'); return r && r.querySelector('[data-panel]'); });
  return errors;
}
const root = (page) => page.locator('#host-pf');
const tab = (page, name) => page.evaluate((n) => BL.nav.go('pflege', { sub: n }), name).then(() => page.waitForFunction((n) => { const p = BL.nav.root('pf').querySelector('[data-panel="' + n + '"]'); return p && !p.hidden; }, name));
const sheet = (page) => root(page).locator('.sheet');
const doc = (page, p) => page.evaluate(async (x) => { const s = await (await BL.store('')).doc(x).get(); return s.exists ? s.data() : null; }, p);
const cards = (page) => root(page).locator('#heuteKarten .pf-card');
const R = (name, rhythmus, extra = {}) => ({ id: 'r_' + name.toLowerCase().replace(/\W+/g, ''), name, schritte: [{ id: 'a1', text: 'Schritt eins' }, { id: 'a2', text: 'Schritt zwei', hinweis: 'dünn' }], rhythmus, seit: '2026-11-01', ...extra });

test.describe('Routine anlegen und bearbeiten (Blatt)', () => {
  test('täglich morgens und abends mit Produkt- und Freitext-Schritt; Reihenfolge ändern, entfernen; Dokument stimmt', async ({ page }) => {
    const errors = await open(page, { produkte: [{ id: 'p_reiniger', name: 'Testreiniger', typ: 'reiniger', stellen: ['gesicht'] }] });
    await tab(page, 'routinen');
    await root(page).locator('#routinenLeerBtn').click();
    const s = sheet(page);
    await expect(s.locator('h2')).toHaveText('Routine anlegen');
    /* Pflichtfelder */
    await s.locator('button[type=submit]').click();
    await expect(s.locator('[data-err]')).toHaveText('Gib der Routine einen Namen.');
    await expect(s.locator('[data-f=name]')).toBeFocused();
    await s.locator('[data-f=name]').fill('Gesicht Test');
    await s.locator('button[type=submit]').click();
    await expect(s.locator('[data-err]')).toHaveText('Wähle für den Schritt ein Produkt oder gib einen Text ein.');
    /* Schritte */
    await s.locator('[data-steps] [data-s=produkt]').first().selectOption('p_reiniger');
    await expect(s.locator('[data-steps] [data-s=text]')).toHaveCount(0);
    await s.locator('[data-add]').click();
    await s.locator('[data-steps] li').nth(1).locator('[data-s=text]').fill('Creme');
    await s.locator('[data-steps] li').nth(1).locator('[data-s=hinweis]').fill('dünn');
    await s.locator('[data-add]').click();
    await s.locator('[data-steps] li').nth(2).locator('[data-s=text]').fill('Weg damit');
    await s.locator('[data-steps] li').nth(2).locator('[data-a=weg]').click();
    await expect(s.locator('[data-steps] li')).toHaveCount(2);
    await s.locator('[data-steps] li').nth(0).locator('[data-a=down]').click();
    await expect(s.locator('[data-steps] li').nth(0).locator('[data-s=text]')).toHaveValue('Creme');
    await expect(s.locator('[data-steps] li').nth(0).locator('[data-a=up]')).toBeDisabled();
    await expect(s.locator('[data-steps] li').nth(1).locator('[data-a=down]')).toBeDisabled();
    /* Rhythmus: täglich, beide Tageszeiten */
    await expect(s.locator('[data-art=taeglich]')).toHaveAttribute('aria-pressed', 'true');
    await s.locator('[data-slot=morgens]').check();
    await s.locator('[data-slot=abends]').check();
    await s.locator('[data-f=aktiv]').check();
    await s.locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    const r = (await page.evaluate(() => BL.care.loadAll())).routinen[0];
    expect(r.name).toBe('Gesicht Test');
    expect(r.rhythmus).toEqual({ art: 'taeglich', slots: ['morgens', 'abends'] });
    expect(r.seit).toBe('2026-11-04'); expect(r.aktiv).toBe(true); expect(r.erinnerung).toBeNull();
    expect(r.schritte.map((x) => [x.text, x.produkt, x.produkt_name, x.hinweis])).toEqual([['Creme', null, '', 'dünn'], ['', 'p_reiniger', 'Testreiniger', '']]);
    await expect(root(page).locator('#routinenListe .row small')).toHaveText('täglich morgens und abends · 2 Schritte');
    /* Heute: zwei Karten, morgens vor abends */
    await tab(page, 'heute');
    await expect(cards(page)).toHaveCount(2);
    await expect(cards(page).locator('h3')).toHaveText(['Gesicht Test · Morgens', 'Gesicht Test · Abends']);
    expect(errors).toEqual([]);
  });

  test('Rhythmus Wochentage, alle X Tage (Zählung wählbar, Vorgabe „ab letzter Erledigung“), nach Ereignis: Felder und Fehlermeldungen', async ({ page }) => {
    const errors = await open(page, { routinen: [R('Basis', { art: 'taeglich', slots: [] })] });
    await tab(page, 'routinen');
    await root(page).locator('#routinenListe .row').first().click();
    const s = sheet(page);
    await expect(s.locator('h2')).toHaveText('Routine bearbeiten');
    await s.locator('[data-art=wochentage]').click();
    await expect(s.locator('[data-rh] [data-tag]')).toHaveCount(7);
    expect(await s.locator('[data-rh] [data-tag]').first().getAttribute('aria-label')).toBe('Montag');
    await expect(s.locator('[data-tag="3"]')).toHaveAttribute('aria-pressed', 'true');   /* Mittwoch (Uhr: Mi) als Vorgabe */
    await s.locator('[data-tag="3"]').click();
    await s.locator('button[type=submit]').click();
    await expect(s.locator('[data-err]')).toHaveText('Wähle mindestens einen Wochentag.');
    await s.locator('[data-tag="1"]').click(); await s.locator('[data-tag="5"]').click();
    await s.locator('[data-slot=abends]').check();
    await s.locator('[data-art=intervall]').click();
    await expect(s.locator('input[type=radio][value=letzte]')).toBeChecked();
    await s.locator('[data-f=alle]').fill('1');
    await s.locator('button[type=submit]').click();
    await expect(s.locator('[data-err]')).toHaveText('Der Abstand liegt zwischen 2 und 365 Tagen.');
    await s.locator('[data-f=alle]').fill('3');
    await s.locator('input[type=radio][value=start]').check();
    await s.locator('[data-f=seit]').fill('2026-11-01');
    await s.locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    let r = (await page.evaluate(() => BL.care.loadAll())).routinen[0];
    expect(r.rhythmus).toEqual({ art: 'intervall', alle_tage: 3, anker: 'start', slots: ['abends'] });
    expect(r.seit).toBe('2026-11-01');
    await expect(root(page).locator('#routinenListe .row small')).toHaveText('alle 3 Tage ab 01.11. abends · 2 Schritte');
    /* Ereignis: Training, dann Bedarf */
    await root(page).locator('#routinenListe .row').first().click();
    await sheet(page).locator('[data-art=ereignis]').click();
    await expect(sheet(page).locator('[data-ereignis-hint]')).toHaveText('Fällig an Tagen mit einer Trainingseinheit. Der Chip erscheint schon, solange die Einheit läuft.');
    await sheet(page).locator('[data-f=ereignis]').selectOption('bedarf');
    await expect(sheet(page).locator('[data-ereignis-hint]')).toContainText('Nie automatisch fällig');
    await expect(sheet(page).locator('[data-seit]')).toBeHidden();
    await sheet(page).locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    r = (await page.evaluate(() => BL.care.loadAll())).routinen[0];
    expect(r.rhythmus).toEqual({ art: 'ereignis', ereignis: 'bedarf', slots: [] });
    expect(errors).toEqual([]);
  });

  test('Erinnerung: im Web „nur in der App“, bei Intervall und Ereignis ein Hinweis; in der App Schalter, Uhrzeit, Tage aus der Routine; Aus löscht sie', async ({ page }) => {
    const errors = await open(page, { routinen: [R('Abend', { art: 'wochentage', tage: [1, 3, 5], slots: ['abends'] })] });
    await tab(page, 'routinen');
    await root(page).locator('#routinenListe .row').first().click();
    const s = sheet(page);
    await expect(s.locator('[data-rem]')).toContainText('Erinnerungen gibt es nur in der App.');
    await expect(s.locator('[data-rem-an]')).toHaveCount(0);
    await s.locator('[data-art=intervall]').click();
    await expect(s.locator('[data-rem]')).toContainText('Für diesen Rhythmus gibt es keine Erinnerung.');
    await s.locator('[data-art=ereignis]').click();
    await expect(s.locator('[data-rem]')).toContainText('Für diesen Rhythmus gibt es keine Erinnerung.');
    await page.keyboard.press('Escape');
    /* App-Modus mit Mock */
    await page.evaluate(() => BL.notify.setMock({ perm: 'granted' }));
    await root(page).locator('#routinenListe .row').first().click();
    await expect(sheet(page).locator('[data-rem-an]')).toBeVisible();
    expect(await sheet(page).locator('[data-rem-an]').getAttribute('role')).toBe('switch');
    await sheet(page).locator('[data-rem-an]').check();
    await sheet(page).locator('[data-f=remzeit]').fill('20:30');
    await sheet(page).locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    const rem = (await page.evaluate(() => BL.notify.list())).find((x) => x.typ === 'pflege');
    expect(rem).toMatchObject({ typ: 'pflege', titel: 'Abend', zeit: '20:30', tage: [1, 3, 5], ziel: 'pflege:heute', aktiv: true });
    const r = (await page.evaluate(() => BL.care.loadAll())).routinen[0];
    expect(r.erinnerung).toBe(rem.id);
    expect((await page.evaluate(() => BL.notify.pending())).length).toBeGreaterThan(0);
    /* erneut öffnen: Zustand kommt aus der Erinnerung; ausschalten entfernt sie */
    await root(page).locator('#routinenListe .row').first().click();
    await expect(sheet(page).locator('[data-rem-an]')).toBeChecked();
    await expect(sheet(page).locator('[data-f=remzeit]')).toHaveValue('20:30');
    await sheet(page).locator('[data-rem-an]').uncheck();
    await sheet(page).locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect((await page.evaluate(() => BL.notify.list())).filter((x) => x.typ === 'pflege')).toEqual([]);
    expect((await page.evaluate(() => BL.care.loadAll())).routinen[0].erinnerung).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Routine löschen: zweistufig, Verlauf bleibt; „Verlauf dieser Routine löschen“ entfernt nur das Log', async ({ page }) => {
    const r = R('Löschtest', { art: 'taeglich', slots: [] });
    const errors = await open(page, { routinen: [r], logs: [{ datum: '2026-11-03', routine: r.id, routine_name: 'Löschtest', slot: null, schritte: { a1: true, a2: true }, uebersprungen: false, t: 1, quelle: 'app' }, { datum: '2026-11-02', routine: r.id, routine_name: 'Löschtest', slot: null, schritte: { a1: true, a2: false }, uebersprungen: false, t: 1, quelle: 'app' }] });
    await tab(page, 'routinen');
    await root(page).locator('#routinenListe .row').first().click();
    const vl = sheet(page).locator('[data-verlauf]');
    await vl.click(); await expect(vl).toHaveText('Wirklich löschen?');
    await vl.click();
    await expect.poll(() => page.evaluate(async () => (await BL.care.loadAll()).logs.length)).toBe(0);
    expect((await page.evaluate(() => BL.care.loadAll())).routinen.length).toBe(1);
    await page.keyboard.press('Escape');
    /* Log neu anlegen, Routine löschen, Log bleibt */
    await page.evaluate(async (id) => { await BL.care.log({ datum: '2026-11-03', routine: id }); }, r.id);
    await root(page).locator('#routinenListe .row').first().click();
    const del = sheet(page).locator('[data-del]');
    await del.click(); await expect(del).toHaveText('Wirklich löschen?');
    expect((await page.evaluate(() => BL.care.loadAll())).routinen.length).toBe(1);
    await del.click();
    await expect(sheet(page)).toHaveCount(0);
    const all = await page.evaluate(() => BL.care.loadAll());
    expect(all.routinen.length).toBe(0); expect(all.logs.length).toBe(1);
    await tab(page, 'verlauf');
    await expect(root(page).locator('#verlaufListe .row b')).toHaveText('Löschtest');
    expect(errors).toEqual([]);
  });
});

test.describe('Heute: Karten, Abhaken, Fälligkeit', () => {
  test('Abhaken schreibt pf_log/{datum}_{id}_{slot}, Fokus bleibt auf dem Kontrollkästchen; Alles erledigt, Rückgängig; Auslassen und Zurücksetzen', async ({ page }) => {
    const r = R('Gesicht', { art: 'taeglich', slots: ['morgens', 'abends'] });
    const errors = await open(page, { routinen: [r] });
    await expect(cards(page)).toHaveCount(2);
    const morgens = cards(page).nth(0);
    await expect(morgens.locator('h3')).toHaveText('Gesicht · Morgens');
    await expect(morgens.locator('.pill')).toHaveText('0/2');
    await morgens.locator('.pf-cb').first().check();
    await expect(cards(page).nth(0).locator('.pill')).toHaveText('1/2');
    expect(await doc(page, 'pf_log/2026-11-04_' + r.id + '_morgens')).toMatchObject({ datum: '2026-11-04', routine: r.id, slot: 'morgens', schritte: { a1: true, a2: false }, uebersprungen: false });
    expect(await page.evaluate(() => { const a = BL.nav.root('pf').activeElement; return a && a.classList.contains('pf-cb') && a.getAttribute('data-st'); })).toBe('a1');
    await page.keyboard.press('Tab'); await page.keyboard.press('Space');
    await expect(cards(page).nth(0).locator('.pill')).toContainText('2/2');
    await expect(cards(page).nth(0).locator('[data-act=all]')).toHaveCount(0);
    /* Abend: Alles erledigt mit Rückgängig */
    await cards(page).nth(1).locator('.pf-menu > summary').click();
    await cards(page).nth(1).locator('[data-act=all]').click();
    await expect(cards(page).nth(1).locator('.pill')).toContainText('2/2');
    expect((await doc(page, 'pf_log/2026-11-04_' + r.id + '_abends')).schritte).toEqual({ a1: true, a2: true });
    await expect(page.locator('#toasts .toast', { hasText: 'Gesicht abends erledigt' })).toBeVisible();
    await page.locator('#toasts .toast button', { hasText: 'Rückgängig' }).click();
    await expect(cards(page).nth(1).locator('.pill')).toHaveText('0/2');
    expect(await doc(page, 'pf_log/2026-11-04_' + r.id + '_abends')).toBeNull();
    /* Auslassen */
    await expect(cards(page).nth(1).locator('.pill')).toHaveText('0/2');
    await cards(page).nth(1).locator('.pf-menu > summary').click();
    await cards(page).nth(1).locator('[data-act=skip]').click();
    await expect(cards(page).nth(1).locator('.pill')).toHaveText('ausgelassen');
    expect(await doc(page, 'pf_log/2026-11-04_' + r.id + '_abends')).toMatchObject({ uebersprungen: true, schritte: {} });
    await cards(page).nth(1).locator('.pf-menu > summary').click();
    await cards(page).nth(1).locator('[data-act=reset]').click();
    await expect(cards(page).nth(1).locator('.pill')).toHaveText('0/2');
    expect(await doc(page, 'pf_log/2026-11-04_' + r.id + '_abends')).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Wochentage (Mi): am Mittwoch fällig, am Donnerstag keine Karte', async ({ page }) => {
    const r = R('Peeling', { art: 'wochentage', tage: [1, 3, 5], slots: ['abends'] });
    const e1 = await open(page, { now: MI, routinen: [r] });
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).locator('h3')).toHaveText('Peeling');
    expect(e1).toEqual([]);
    const e2 = await open(page, { now: DO, routinen: [r] });
    await expect(cards(page)).toHaveCount(0);
    await expect(root(page).locator('#heuteLeerT')).toHaveText('Heute ist keine Routine fällig.');
    await expect(root(page).locator('#heuteLeerBtn')).toBeHidden();
    expect(e2).toEqual([]);
  });

  test('Intervall alle 3 Tage ab 2026-11-01 (fester Takt): fällig am 04., nicht am 05.; ab letzter Erledigung: erst nach 3 Tagen', async ({ page }) => {
    const fest = R('Takt', { art: 'intervall', alle_tage: 3, anker: 'start', slots: [] });
    await open(page, { now: MI, routinen: [fest] });
    await expect(cards(page)).toHaveCount(1);
    await open(page, { now: DO, routinen: [fest] });
    await expect(cards(page)).toHaveCount(0);
    const letzte = R('Letzte', { art: 'intervall', alle_tage: 3, anker: 'letzte', slots: [] });
    const lg = (d) => ({ datum: d, routine: letzte.id, routine_name: 'Letzte', slot: null, schritte: { a1: true, a2: true }, uebersprungen: false, t: 1, quelle: 'app' });
    await open(page, { now: MI, routinen: [letzte], logs: [lg('2026-11-02')] });
    await expect(cards(page)).toHaveCount(0);   /* erst ab 05.11. */
    await open(page, { now: DO, routinen: [letzte], logs: [lg('2026-11-02')] });
    await expect(cards(page)).toHaveCount(1);
  });

  test('Training als Ereignis: ohne beendete Einheit nicht fällig, mit Einheit heute fällig', async ({ page }) => {
    const r = R('Nach Training', { art: 'ereignis', ereignis: 'training', slots: [] });
    const errors = await open(page, { routinen: [r] });
    await expect(cards(page)).toHaveCount(0);
    await page.evaluate(async () => { await (await BL.store('')).doc('sessions/s1').set({ id: 's1', n: 1, date: '2026-11-04', finished: true, ex: [] }); });
    await expect(cards(page)).toHaveCount(1, { timeout: 10000 });
    await expect(cards(page).locator('h3')).toHaveText('Nach Training');
    expect(errors).toEqual([]);
  });

  test('Bei Bedarf: eigener Abschnitt mit „Jetzt erledigt“ und „Öffnen“, keine Karte oben; Log für heute, alle Schritte', async ({ page }) => {
    const r = R('Rasur', { art: 'ereignis', ereignis: 'bedarf', slots: [] });
    const errors = await open(page, { routinen: [r] });
    await expect(cards(page)).toHaveCount(0);
    await expect(root(page).locator('#heuteLeer')).toBeHidden();
    await expect(root(page).locator('#bedarfT')).toHaveText('Bei Bedarf');
    const b = root(page).locator('#bedarfListe .pf-bed');
    await expect(b).toHaveCount(1);
    await expect(b.locator('b')).toContainText('Heute noch nicht');
    await b.locator('[data-act=jetzt]').click();
    await expect(b.locator('b small')).toHaveText('Heute erledigt');
    expect(await doc(page, 'pf_log/2026-11-04_' + r.id)).toMatchObject({ datum: '2026-11-04', schritte: { a1: true, a2: true }, uebersprungen: false });
    await expect(b.locator('[data-act=jetzt]')).toHaveCount(0);
    await b.locator('[data-act=oeffnen]').click();
    await expect(sheet(page).locator('h2')).toContainText('Pflege am');
    await expect(sheet(page).locator('.cr-c h3')).toHaveText('Rasur');
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => { const a = BL.nav.root('pf').activeElement; return a && a.getAttribute('data-act'); })).toBe('oeffnen');
    expect(errors).toEqual([]);
  });

  test('Raster: voll, teil, skip, leer; Zelle öffnet das Tages-Blatt; Verlauf: Kennzahl und letzte Einträge', async ({ page }) => {
    const r = R('Raster', { art: 'taeglich', slots: [] });
    const lg = (d, sch, skip) => ({ datum: d, routine: r.id, routine_name: 'Raster', slot: null, schritte: sch, uebersprungen: !!skip, t: 1, quelle: 'app' });
    const errors = await open(page, { routinen: [r], logs: [lg('2026-11-03', { a1: true, a2: true }), lg('2026-11-02', { a1: true, a2: false }), lg('2026-11-01', {}, true)] });
    await tab(page, 'verlauf');
    const row = root(page).locator('#verlaufGrid .gr').first();
    const st = (d) => row.locator('.gx[data-d="' + d + '"]').getAttribute('class');
    expect(await st('2026-11-03')).toContain('voll');
    expect(await st('2026-11-02')).toContain('teil');
    expect(await st('2026-11-01')).toContain('skip');
    expect(await st('2026-11-04')).toContain('offen');
    expect(await st('2026-10-20')).toContain('leer');
    await expect(row.locator('.gx')).toHaveCount(30);
    await expect(root(page).locator('#verlaufStats')).toContainText('an 1 von 2 fälligen Tagen erledigt (30 Tage)');
    await expect(root(page).locator('#verlaufListe .row').first().locator('small')).toContainText('2 von 2 Schritten');
    await row.locator('.gx[data-d="2026-11-02"]').click();
    await expect(sheet(page).locator('h2')).toHaveText('Haut & Pflege am 02.11.2026');
    await page.keyboard.press('Escape');
    await root(page).locator('#verlaufListe .row', { hasText: 'ausgelassen' }).click();
    await expect(sheet(page).locator('h2')).toContainText('01.11.2026');
    await page.keyboard.press('Escape');
    await tab(page, 'heute');
    await root(page).locator('#heuteVerlauf summary').click();
    await expect(root(page).locator('#heuteGrid .gr')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('inaktive Routine: unter „Pausiert“, keine Karte; Verlauf nach dem Pausieren bleibt', async ({ page }) => {
    const r = R('Pause', { art: 'taeglich', slots: [] }, { aktiv: false });
    const errors = await open(page, { routinen: [r] });
    await expect(cards(page)).toHaveCount(0);
    await tab(page, 'routinen');
    await expect(root(page).locator('#routinenListe .row')).toHaveCount(0);
    await expect(root(page).locator('#routinenPaus')).toBeVisible();
    await expect(root(page).locator('#routinenPausT')).toHaveText('Pausiert (1)');
    await root(page).locator('#routinenPaus summary').click();
    await expect(root(page).locator('#routinenPausListe .row')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  for (const w of [375, 320]) {
    test(w + ' px: Heute mit Karten, Bei Bedarf und Raster ohne Querscroll, Tippziele ≥ 44 px', async ({ page }) => {
      const a = R('Gesicht', { art: 'taeglich', slots: ['morgens', 'abends'] }), b = R('Rasur', { art: 'ereignis', ereignis: 'bedarf', slots: [] });
      const errors = await open(page, { size: w, routinen: [a, b] });
      await page.waitForTimeout(900);
      await root(page).locator('#heuteVerlauf summary').click().catch(() => {});
      const r = await page.evaluate(() => {
        const bad = [];
        BL.nav.root('pf').querySelectorAll('button,input,select,summary,textarea').forEach((el) => {
          if (el.classList.contains('gx') || el.closest('[hidden]')) return;
          const bb = el.getBoundingClientRect(); if (!bb.width) return;
          let h = bb.height, wd = bb.width; const lab = el.closest('label'); if (lab && el.type === 'checkbox') { const lb = lab.getBoundingClientRect(); h = lb.height; wd = lb.width; }
          const ps = getComputedStyle(el, '::after'); if (ps.content !== 'none' && ps.position === 'absolute') { h = Math.max(h, parseFloat(ps.height) || 0); wd = Math.max(wd, parseFloat(ps.width) || 0); }
          if (h < 43.5 || wd < 43.5) bad.push(el.tagName + '.' + el.className + ' ' + Math.round(wd) + 'x' + Math.round(h));
        });
        return { bad, sw: document.documentElement.scrollWidth, iw: innerWidth };
      });
      expect(r.bad).toEqual([]); expect(r.sw).toBeLessThanOrEqual(r.iw);
      expect(errors).toEqual([]);
    });
  }
});
