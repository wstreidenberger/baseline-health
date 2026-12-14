/* Stufen-Auto (docs/PLAN-STUFEN-AUTO.md 9.5): Karte nach der Einheit, Antwort per Knopf mit Rückgängig, anderes Gewicht mit Prüfung,
   „Später“ zweimal, Ausschalter, GL-9 (nachträglich „anderes Studio“). Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, fillSet, finishSession, dbPlan, tl } from '../helpers/tl-seed.mjs';

const D = ['2026-10-27', '2026-11-03'];
const sess = (date, k, sets) => { let t = Date.parse(date + 'T17:00:00+01:00');
  const ss = sets.map(([kg, reps], i) => { t += 120000; return { tag: String(i + 1), kg, reps, done: true, at: t }; });
  return { id: `${date}-${t}`, n: k + 1, date, finished: true, variants: {}, idx: 0, mode: 'focus', ex: [{ grp: 'Brust', name: 'Butterfly', warmup: false, sets: ss }], t }; };
const HIST = [[[40, 12], [45, 11]], [[45, 12], [50, 10]]];
const mk = (extra = {}) => ({ goal: 'maingaining', homeInit: 2, t: 1000, supersets: [], supersetsNo: [],
  catalog: { Butterfly: { grp: 'Brust', sets: 2, warm: 0, rest: 60, type: 'I' } }, blocks: [{ grp: 'Brust', rotate: [['Butterfly']] }], ...extra });
const hist = () => D.map((d, k) => sess(d, k, HIST[k]));

async function einheit(page, plan, kg = 50) {
  const errors = await startTl(page, { plan, sessions: hist() });
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(600);
  await beginSession(page);
  await fillSet(page, 0, kg, 10); await fillSet(page, 1, kg, 10);
  await finishSession(page);
  return errors;
}
const karte = (page) => tl(page).locator('#stf-karte');
const gruppe = async (page) => ((await dbPlan(page)).stufen || { g: {} }).g.Butterfly || {};

test('Karte nach der Einheit: Frage mit Vorschlag; Antwort per Knopf speichert die Stufe, „Rückgängig“ nimmt sie zurück', async ({ page }) => {
  const errors = await einheit(page, mk());
  await expect(karte(page)).toBeVisible();
  await expect(karte(page).locator('.stf-q')).toContainText('50');
  const vor = Number(await karte(page).locator('[data-stfa]').getAttribute('data-stfa'));
  expect(vor).toBeGreaterThan(50);
  await karte(page).locator('[data-stfa]').click();
  await expect(karte(page).locator('.stf-ok')).toBeVisible();
  await expect(karte(page).locator('.stf-frage')).toHaveCount(0);
  await page.waitForTimeout(800);
  expect((await gruppe(page)).fest).toContain(vor);
  await karte(page).locator('[data-stfundoa]').click();
  await page.waitForTimeout(800);
  expect((await gruppe(page)).fest || []).not.toContain(vor);
  expect(errors).toEqual([]);
});

test('„Anderes Gewicht“: Wert unter oder gleich 50 wird abgelehnt, 55 gespeichert', async ({ page }) => {
  const errors = await einheit(page, mk());
  const in_ = karte(page).locator('.stf-in');
  await in_.fill('48'); await karte(page).locator('[data-stfok]').click();
  await expect(karte(page).locator('.stf-err')).toBeVisible();
  expect((await gruppe(page)).fest || []).toEqual([]);
  await in_.fill('55'); await karte(page).locator('[data-stfok]').click();
  await page.waitForTimeout(800);
  expect((await gruppe(page)).fest).toContain(55);
  expect(errors).toEqual([]);
});

test('„Später“ zweimal: nach der ersten Frage bleibt eine spätere Einheit mit Frage, nach der zweiten Antwort „Später“ ist das Gerät still', async ({ page }) => {
  const errors = await einheit(page, mk());
  await karte(page).locator('[data-stfspaeter]').click(); await page.waitForTimeout(600);
  expect((await gruppe(page)).spaeter).toBe(1);
  expect((await gruppe(page)).gefragt.offen).toBe(false);
  /* zweite Frage im Plan, zweimal „Später“ ergibt zwei: danach fragt nach() nicht mehr */
  const n = await page.evaluate(async () => { const s = await BL.store(''); const pl = (await s.doc('config/plan').get()).data(); const q = JSON.parse(JSON.stringify(pl));
    q.stufen.g.Butterfly.spaeter = 2; const sess = (await s.collection('sessions').get()).docs.map((x) => x.data()).sort((a, b) => b.n - a.n);
    return BL.tlStufen.offen(q, sess).length; });
  expect(n).toBe(0);
  expect(errors).toEqual([]);
});

test('Ausschalter: fragen=false im Plan, danach keine Karte nach der Einheit', async ({ page }) => {
  const errors = await einheit(page, mk({ stufen: { fragen: false, g: {} } }));
  await expect(karte(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('GL-9: wird die Einheit nachträglich als „anderes Studio“ markiert, ist die offene Frage dieser Einheit zurückgenommen', async ({ page }) => {
  const errors = await einheit(page, mk());
  expect((await gruppe(page)).gefragt.offen).toBe(true);
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(600);
  await tl(page).locator('[data-reopen-last]').first().click(); await page.waitForTimeout(400);
  const sd = tl(page).locator('[data-showdate]'); if (await sd.count()) await sd.first().click();
  await tl(page).locator('[data-fremd]').first().check(); await page.waitForTimeout(800);
  expect((await gruppe(page)).gefragt.offen).toBe(false);
  expect(errors).toEqual([]);
});

test('ST-6 (geändert O3, 24.11.2026): Ergebnis zuerst, dann Analyse und KI-Kommentar, danach die Gerätefrage (vor der nächsten Vorbereitung)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await einheit(page, mk());
  const ord = await page.evaluate(() => { const v = BL.nav.root('tl').querySelector('#view'); return Array.from(v.children).slice(0, 4).map((e) => e.id || e.className.split(' ')[0]); });
  expect(ord[0]).toBe('okbox');
  expect(ord.indexOf('stf-karte')).toBe(ord.indexOf('fbcard') + 1);
  expect(errors).toEqual([]);
});

test('ST-7 (M6): eine offene Frage aus der Vor-Einheit erscheint nicht, solange eine Einheit läuft, auch nicht auf der Startseite des Moduls', async ({ page }) => {
  const plan = mk({ stufen: { g: { Butterfly: { gefragt: { t: 1, nach: 50, offen: true, sid: D[1] } } } } });
  const errors = await startTl(page, { plan, sessions: hist() });
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(600);
  await expect(karte(page)).toHaveCount(1);                           /* vor der Einheit: Frage sichtbar */
  await beginSession(page);
  await expect(karte(page)).toHaveCount(0);
  await tl(page).locator('#liveback').click(); await page.waitForTimeout(500);           /* ‹ in der Live-Kopfzeile: Einheit bleibt offen, Startseite des Moduls mit „Fortsetzen“ */
  await expect(tl(page).locator('.hero-action').first()).toBeVisible();
  await expect(karte(page)).toHaveCount(0);
  await page.evaluate(() => BL.emit('plan')); await page.waitForTimeout(500);
  await expect(karte(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});
