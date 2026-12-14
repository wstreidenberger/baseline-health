/* V3 (22.11.2026): Gerätestufen von Hand eintragen. Einstiege: Liste über „+“/Suche (BL.emit("tl:stufen")), Faltzeile „Mehr“ in der Einheit, Katalog.
   Gespeichert wird stack (Liste) bzw. base/step/max (gleichmäßig) im Plan-Katalog; die Ziele folgen den Stufen. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus, rootEval, dbPlan } from '../helpers/tl-seed.mjs';

const D = ['2026-10-27', '2026-10-30', '2026-11-03'];
const HIST = [[[40.5, 12], [40.5, 11]], [[45, 11], [40.5, 12]], [[49.5, 9], [45, 10]]];
const plan = (cat = {}) => ({ goal: 'maingaining', homeInit: 2, t: 1000, supersets: [], supersetsNo: [],
  catalog: { Butterfly: { grp: 'Brust', sets: 2, warm: 0, rest: 60, type: 'I', ...cat }, Beinstrecker: { grp: 'Beine', sets: 2, warm: 0, rest: 60, type: 'I', step: 5 } },
  blocks: [{ grp: 'Brust', rotate: [['Butterfly']] }, { grp: 'Beine', rotate: [['Beinstrecker']] }] });
const sessions = D.map((date, k) => { let t = Date.parse(date + 'T17:00:00+01:00');
  const sets = HIST[k].map(([kg, reps], i) => { t += 120000; return { tag: String(i + 1), kg, reps, done: true, at: t }; });
  return { id: `${date}-${t}`, n: k + 1, date, finished: true, variants: {}, idx: 0, mode: 'focus', ex: [{ grp: 'Brust', name: 'Butterfly', warmup: false, sets }], t }; });

const sheet = (page) => page.locator('#host-tl .stf-sheet').last();
async function openListe(page) {
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(500);
  await page.evaluate(() => BL.emit('tl:stufen')); await expect(sheet(page)).toBeVisible();
}
async function planWait(page, fn) { await expect.poll(async () => fn((await dbPlan(page)).catalog.Butterfly), { timeout: 8000 }).toBe(true); }

test('Liste: Gerät ohne Stufen steht oben, Liste speichern setzt stack, Ziele folgen den Stufen', async ({ page }) => {
  const errors = await startTl(page, { plan: plan(), sessions });
  await openListe(page);
  /* Stufen-Auto: Beinstrecker hat nur eine Vorgabe (step ohne Herkunft), Butterfly wird aus den getippten Gewichten geschätzt; beide gelten nicht als eingetragen */
  await expect(sheet(page).locator('.stf-sum')).toContainText('2 Geräte in deinem Plan haben noch keine Stufen.');
  const rows = await sheet(page).locator('.stf-li b').allTextContents();
  expect(rows).toEqual(['Beinstrecker', 'Butterfly']);
  await expect(sheet(page).locator('.stf-li').nth(0)).toContainText('noch zu wenig Einträge, Ziele in 5-kg-Schritten');
  await expect(sheet(page).locator('.stf-li').nth(1)).toContainText('geschätzt, 3 Stufen, 40,5–49,5 kg');
  await sheet(page).locator('.stf-li').nth(1).click();
  await expect(sheet(page).locator('.stf-schaetz')).toContainText('Geschätzt aus deinen Einträgen: 40,5 · 45 · 49,5');
  expect(((await sheet(page).locator('.stf-ist').textContent()).match(/:/g) || []).length).toBe(1);   /* ST-9: „Jetzt: geschätzt, …“, kein zweiter Doppelpunkt */
  await sheet(page).locator('#stf-liste').fill('37 49,5 52; 60,5');
  await sheet(page).locator('[data-stfsave]').click();
  await planWait(page, (c) => JSON.stringify(c.stack) === JSON.stringify([37, 49.5, 52, 60.5]) && c.step === undefined && c.stufenQ === 'hand');
  /* zurück in der Liste: Butterfly hat jetzt Stufen (von Hand), Beinstrecker nur die Vorgabe */
  await expect(sheet(page).locator('.stf-sum')).toContainText('1 Gerät in deinem Plan hat noch keine Stufen.');
  await page.keyboard.press('Escape');
  await beginSession(page);
  const f = await readFocus(page);
  const kg = f.sets.filter((z) => z.tag !== 'W' && z.kg).map((z) => Number(String(z.kg[0] || z.kg[1]).replace(',', '.')));
  expect(kg.length).toBeGreaterThan(0);
  for (const x of kg) expect([37, 49.5, 52, 60.5]).toContain(x);   /* ohne Stufen lägen die Ziele im Raster 40,5 / 45 / 49,5 (2.18.1) */
  expect(errors).toEqual([]);
});

test('gleichmäßig: von, bis, Schritt setzen base/step/max; Fehler bei falscher Eingabe; Entfernen stellt die Schätzung wieder her', async ({ page }) => {
  const errors = await startTl(page, { plan: plan(), sessions });
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(500);
  await rootEval(page, (r) => { const b = document.createElement('button'); b.setAttribute('data-stufen', 'Butterfly'); r.querySelector('#view').appendChild(b); b.click(); b.remove(); });
  await expect(sheet(page)).toBeVisible();
  await sheet(page).locator('#stf-liste').fill('40');
  await sheet(page).locator('[data-stfsave]').click();
  await expect(sheet(page).locator('#stf-err')).toHaveText('Bitte mindestens zwei Gewichte eintragen, getrennt durch Leerzeichen.');
  await sheet(page).locator('#stf-liste').fill('');
  await sheet(page).locator('#stf-von').fill('10'); await sheet(page).locator('#stf-bis').fill('5'); await sheet(page).locator('#stf-schritt').fill('4,5');
  await sheet(page).locator('[data-stfsave]').click();
  await expect(sheet(page).locator('#stf-err')).toHaveText('„bis“ muss größer sein als „von“.');
  await sheet(page).locator('#stf-bis').fill('100');
  await sheet(page).locator('[data-stfsave]').click();
  await planWait(page, (c) => c.base === 10 && c.step === 4.5 && c.max === 100 && !c.stack && c.stufenQ === 'hand');
  await rootEval(page, (r) => { const b = document.createElement('button'); b.setAttribute('data-stufen', 'Butterfly'); r.querySelector('#view').appendChild(b); b.click(); b.remove(); });
  await expect(sheet(page).locator('.stf-ist')).toContainText('10–100 kg in 4,5-kg-Schritten');
  await sheet(page).locator('[data-stfdel]').click();
  await planWait(page, (c) => c.base === undefined && c.step === undefined && c.max === undefined && !c.stack && c.stufenQ === undefined);
  expect(errors).toEqual([]);
});

test('Einstiege: Knopf in der Faltzeile „Mehr“ der Übung, Eintrag im „+“-Blatt und in der Suche', async ({ page }) => {
  const errors = await startTl(page, { plan: plan(), sessions });
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(500);
  const plus = await page.evaluate(() => { const b = [...document.querySelectorAll('#appbar button')].find((x) => /Schnellsatz|Hinzuf/.test(x.getAttribute('aria-label') || '')); b.click(); return true; });
  expect(plus).toBe(true);
  await expect(page.locator('#host-tl .plus-sheet')).toContainText('Gerätestufen eintragen');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const such = await page.evaluate(async () => { const idx = await BL.search.index(); return BL.search.query('gerätestufen', idx).flatMap((g) => g.items.map((i) => i.title)); });
  expect(such).toContain('Gerätestufen eintragen');
  const such2 = await page.evaluate(async () => { const idx = await BL.search.index(); return BL.search.query('stapel', idx).flatMap((g) => g.items.map((i) => i.title)); });
  expect(such2).toContain('Gerätestufen eintragen');
  await beginSession(page);
  const pill = await rootEval(page, (r) => { const b = r.querySelector('[data-stufen="Butterfly"]'); return b ? b.textContent : null; });
  expect(pill).toBe('Gerätestufen eintragen (Ziele geschätzt)');
  expect(errors).toEqual([]);
});

test('„So übernehmen“ speichert die Schätzung als Liste (Herkunft hand), „Letzte Änderung zurücknehmen“ stellt den Stand davor wieder her', async ({ page }) => {
  const errors = await startTl(page, { plan: plan(), sessions });
  await openListe(page);
  await sheet(page).locator('.stf-li').nth(1).click();
  await sheet(page).locator('[data-stfuebernehmen]').click();
  await planWait(page, (c) => /* gleichmäßig geschätzt: die Liste setzt das 4,5-kg-Raster über die getippten Gewichte hinaus fort */ Array.isArray(c.stack) && [40.5, 45, 49.5].every((v) => c.stack.includes(v)) && c.stack.length > 3 && c.stufenQ === 'hand');
  /* Blatt erneut öffnen: Knopf zum Zurücknehmen nennt die Herkunft */
  await page.evaluate(() => BL.emit('tl:stufen')); await expect(sheet(page)).toBeVisible();
  await sheet(page).locator('.stf-li').filter({ hasText: 'Butterfly' }).click();
  await expect(sheet(page).locator('[data-stfzurueck]')).toContainText('Letzte Änderung zurücknehmen');
  await sheet(page).locator('[data-stfzurueck]').click();
  await planWait(page, (c) => c.stack === undefined && c.stufenQ === undefined);
  expect(errors).toEqual([]);
});

test('„Gleiches Gerät wie“: zwei Übungen teilen sich die gespeicherten Stufen', async ({ page }) => {
  const p = plan(); p.catalog.Beinstrecker = { grp: 'Beine', sets: 2, warm: 0, rest: 60, type: 'I' };
  const errors = await startTl(page, { plan: p, sessions });
  await openListe(page);
  await sheet(page).locator('.stf-li').filter({ hasText: 'Beinstrecker' }).click();
  await sheet(page).locator('#stf-gruppe').selectOption({ label: 'Butterfly' });
  /* das Blatt schließt mit der Gruppenwahl; Stufen dann über die Gruppe setzen */
  await page.waitForTimeout(500);
  await page.evaluate(() => BL.emit('tl:stufen')); await expect(sheet(page)).toBeVisible();
  await sheet(page).locator('.stf-li').first().click();
  await sheet(page).locator('#stf-liste').fill('10 20 30 40');
  await sheet(page).locator('[data-stfsave]').click();
  await expect.poll(async () => { const c = (await dbPlan(page)).catalog; return JSON.stringify([c.Butterfly.stack, c.Beinstrecker.stack]); }, { timeout: 8000 }).toBe(JSON.stringify([[10, 20, 30, 40], [10, 20, 30, 40]]));
  expect(errors).toEqual([]);
});
