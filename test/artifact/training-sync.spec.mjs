/* Artifact-Ziel: Training sicher speichern (01.12.2026, Nutzer: Einheit 28.11. verschwand, Sätze kamen nie an).
   Flugmodus = window.__dbFail {code:'unavailable'} im simulierten window.claude; „Gerätespeicher ohne Serverbestätigung“ = window.__dbUnbestaetigt. */
import { test, expect } from '@playwright/test';
import { openArtifact, go, dump, violations, FIXTURE } from './helpers.mjs';

const CLOCK = '2026-11-04T12:00:00+01:00';
const T0 = Date.parse(CLOCK);
const SID = '2026-11-04-' + (T0 - 40 * 60e3);          /* angelegt vor 40 min: der Knopf „neu starten“ erscheint */
const leer = (n) => Array.from({ length: n }, (_, i) => ({ tag: String(i + 1), kg: null, reps: null }));
const offen = () => ({ id: SID, n: 99, date: '2026-11-04', finished: false, idx: 0, mode: 'focus', t: T0 - 40 * 60e3, variants: {},
  ex: [{ name: 'Beinstrecker', sets: leer(3) }, { name: 'Beinbeuger liegend', sets: leer(3) }] });
function seed() {
  const c = JSON.parse(JSON.stringify(FIXTURE.collections));
  c.sessions = { ...(c.sessions || {}), [SID]: offen() };
  return { ...FIXTURE, collections: c };
}
const tl = (page) => page.locator('#host-tl');
const status = (page) => tl(page).locator('#status');
const dbSess = async (page) => (await dump(page, 'sessions'))[SID];
async function oeffnen(page) {
  const errors = await openArtifact(page, { clock: CLOCK, seed: seed() });
  await go(page, 'training');
  await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 15000 });
  return errors;
}
async function satz(page, i, kg, reps) {
  const row = tl(page).locator('.focus .set').nth(i);
  await row.locator('[data-f="kg"]').fill(String(kg)); await row.locator('[data-f="reps"]').fill(String(reps));
  await row.locator('[data-chk]').click();
}
const gefuellt = (s) => (s ? s.ex.reduce((n, e) => n + e.sets.filter((z) => z.reps > 0 && z.kg > 0).length, 0) : 0);

test.describe('Artifact: Training sicher speichern', () => {
  test('S1 Flugmodus: Satz bleibt lokal, Status zeigt es, beim nächsten Öffnen wird hochgeladen', async ({ page }) => {
    const errors = await oeffnen(page);
    await page.evaluate(() => { window.__dbFail = { code: 'unavailable' }; });
    await satz(page, 0, 50, 10);
    await expect(status(page)).toContainText('nicht hochgeladen', { timeout: 8000 });
    await expect(status(page)).toHaveClass(/err/);
    expect(gefuellt(await dbSess(page))).toBe(0);
    /* App schließen und wieder öffnen, Netz wieder da */
    await page.evaluate(() => window.__fakeDbSave());
    await page.reload();
    await page.waitForFunction(() => window.BL && window.BL.ready);
    await go(page, 'training');
    await expect.poll(async () => gefuellt(await dbSess(page)), { timeout: 15000 }).toBe(1);
    await expect(status(page)).toContainText('gespeichert', { timeout: 15000 });
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('S2 Flugmodus: Netz kommt zurück, ausstehende Sätze gehen ohne Neuladen hoch', async ({ page }) => {
    const errors = await oeffnen(page);
    await page.evaluate(() => { window.__dbFail = { code: 'unavailable' }; });
    await satz(page, 0, 50, 10);
    await expect(status(page)).toContainText('nicht hochgeladen', { timeout: 8000 });
    await page.evaluate(() => { window.__dbFail = null; });
    await status(page).click();                                   /* Tippen auf den Status lädt sofort hoch */
    await expect(status(page)).toContainText('gespeichert', { timeout: 10000 });
    expect(gefuellt(await dbSess(page))).toBe(1);
    expect(errors).toEqual([]);
  });

  test('S3 Server bestätigt nicht (Gerätespeicher): nie „gespeichert“ anzeigen', async ({ page }) => {
    const errors = await oeffnen(page);
    await page.evaluate(() => { window.__dbUnbestaetigt = true; });
    await satz(page, 0, 50, 10);
    await expect(status(page)).toContainText('nicht bestätigt', { timeout: 8000 });
    await page.evaluate(() => { window.__dbUnbestaetigt = false; });
    await status(page).click();
    await expect(status(page)).toContainText('gespeichert', { timeout: 10000 });
    expect(errors).toEqual([]);
  });

  test('S4 „Mit aktuellem Plan neu starten“ fragt nach und legt eine Kopie in den Papierkorb', async ({ page }) => {
    const errors = await oeffnen(page);
    await tl(page).locator('[data-mode]').click();               /* Listenansicht */
    const rb = tl(page).locator('[data-rebuild]');
    await expect(rb).toHaveText('Mit aktuellem Plan neu starten');
    await rb.click();
    await expect(rb).toContainText('Wirklich neu starten');
    expect(await dbSess(page)).toBeTruthy();                      /* erster Tipp löscht nichts */
    await rb.click();
    await expect.poll(async () => !!(await dbSess(page)), { timeout: 8000 }).toBe(false);
    const pk = (await dump(page, 'tl_papierkorb'))[SID];
    expect(pk && pk.session && pk.session.id).toBe(SID);
    expect(pk.grund).toBe('neu gestartet');
    expect(errors).toEqual([]);
  });

  test('S5 Verwerfen löscht nicht, wenn ein anderes Gerät Sätze hat; die Sätze erscheinen hier', async ({ page }) => {
    const errors = await oeffnen(page);
    await tl(page).locator('[data-mode]').click();
    await expect(status(page)).toContainText('gespeichert', { timeout: 8000 });
    /* anderes Gerät trägt danach in derselben Einheit zwei Sätze ein */
    await page.evaluate(async (sid) => {
      const db = await window.claude.use('db'); const cur = JSON.parse(JSON.stringify((await db.doc('sessions/' + sid).get()).data()));
      cur.ex[0].sets[0] = { tag: '1', kg: 60, reps: 9, done: true }; cur.ex[0].sets[1] = { tag: '2', kg: 60, reps: 8, done: true }; cur.t = Date.now() + 1000;
      await db.doc('sessions/' + sid).set(cur);
    }, SID);
    const rb = tl(page).locator('[data-rebuild]');
    await rb.click(); await rb.click();
    await expect(tl(page).locator('#toast')).toContainText('Nicht verworfen', { timeout: 8000 });
    expect(gefuellt(await dbSess(page))).toBe(2);
    expect(Object.keys(await dump(page, 'tl_papierkorb'))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('S6 Abgleich: veralteter Stand dieses Geräts überschreibt Sätze eines anderen Geräts nicht', async ({ page }) => {
    const errors = await oeffnen(page);
    /* erst warten, bis dieses Gerät nichts mehr schreibt: ein Schreibvorgang genau zwischen Lesen und Schreiben bleibt ohne Transaktionen ein (sehr kleines) Restrisiko */
    await page.waitForTimeout(1500);
    await page.evaluate(async (sid) => {
      const db = await window.claude.use('db'); const cur = JSON.parse(JSON.stringify((await db.doc('sessions/' + sid).get()).data()));
      cur.ex[1].sets[0] = { tag: '1', kg: 40, reps: 12, done: true }; cur.t = Date.now() + 1000;
      await db.doc('sessions/' + sid).set(cur);
    }, SID);
    await satz(page, 0, 50, 10);                                   /* dieses Gerät kennt den Satz des anderen nicht */
    await expect.poll(async () => gefuellt(await dbSess(page)), { timeout: 10000 }).toBe(2);
    const s = await dbSess(page);
    expect(s.ex[0].sets[0]).toMatchObject({ kg: 50, reps: 10 });
    expect(s.ex[1].sets[0]).toMatchObject({ kg: 40, reps: 12 });
    expect(errors).toEqual([]);
  });

  test('S7 „Fertig“ im Flugmodus: Meldung, Einheit bleibt lokal und steht nach dem Neuladen beendet in der Datenbank', async ({ page }) => {
    const errors = await oeffnen(page);
    await satz(page, 0, 50, 10);
    await expect(status(page)).toContainText('gespeichert', { timeout: 8000 });
    await page.evaluate(() => { window.__dbFail = { code: 'unavailable' }; });
    await tl(page).locator('#b-next').click();
    await tl(page).locator('#b-finish').click();
    await page.locator('[data-fin="go"]').click();
    await expect(tl(page).locator('#toast')).toContainText('Noch nicht hochgeladen', { timeout: 10000 });
    expect((await dbSess(page)).finished).toBe(false);
    await page.evaluate(() => window.__fakeDbSave());
    await page.reload();
    await page.waitForFunction(() => window.BL && window.BL.ready);
    await go(page, 'training');
    await expect.poll(async () => (await dbSess(page)).finished, { timeout: 15000 }).toBe(true);
    expect(gefuellt(await dbSess(page))).toBe(1);
    expect(errors.filter((e) => !/unavailable|simuliert/.test(e))).toEqual([]);
  });

  test('S8 Hängender Speicher (Gym-Netz 02.12.): nach Ablauf der Frist Meldung statt „speichert …“, danach lädt Tippen hoch', async ({ page }) => {
    await page.addInitScript(() => { window.__blCallMs = 2000; });
    const errors = await oeffnen(page);
    await page.waitForTimeout(1500);
    await page.evaluate(() => { window.__dbHang = true; });
    await satz(page, 0, 50, 10);
    await expect(status(page)).toContainText('speichert', { timeout: 5000 });
    await expect(status(page)).toContainText('nicht hochgeladen', { timeout: 15000 });
    await page.evaluate(() => { window.__dbHang = false; });
    await status(page).click();
    await expect(status(page)).toContainText('gespeichert', { timeout: 10000 });
    expect(gefuellt(await dbSess(page))).toBe(1);
    expect(errors.filter((e) => !/Zeitüberschreitung|deadline/.test(e))).toEqual([]);
  });
});
