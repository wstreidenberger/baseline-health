/* Stufen-Auto (docs/PLAN-STUFEN-AUTO.md 9.4): Ziele aus den selbst getippten Gewichten, Vorgabe wird überstimmt, übernommene Vorschläge machen keine Stufe,
   während der Einheit erscheint zu Stufen nichts (auch nicht im selbst geöffneten Blatt), eingetragene Stufen gehen vor. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus, fillSet, rootEval, tl } from '../helpers/tl-seed.mjs';

const D = ['2026-10-27', '2026-10-30', '2026-11-03'];
const HIST = [[[40.5, 12], [40.5, 11]], [[45, 11], [40.5, 12]], [[49.5, 9], [45, 10]]];
const mk = (cat = {}, extra = {}) => ({ goal: 'maingaining', homeInit: 2, t: 1000, supersets: [], supersetsNo: [],
  catalog: { Butterfly: { grp: 'Brust', sets: 2, warm: 0, rest: 60, type: 'I', ...cat } }, blocks: [{ grp: 'Brust', rotate: [['Butterfly']] }], ...extra });
const sess = (date, k, sets) => { let t = Date.parse(date + 'T17:00:00+01:00');
  const ss = sets.map(([kg, reps, tg], i) => { t += 120000; return { tag: String(i + 1), kg, reps, done: true, at: t, ...(tg ? { tg: { kg: tg, reps, why: 'back' } } : {}) }; });
  return { id: `${date}-${t}`, n: k + 1, date, finished: true, variants: {}, idx: 0, mode: 'focus', ex: [{ grp: 'Brust', name: 'Butterfly', warmup: false, sets: ss }], t }; };
const base = () => D.map((d, k) => sess(d, k, HIST[k]));
const RASTER = [36, 40.5, 45, 49.5, 54, 58.5, 63];

async function ziele(page, plan, sessions) {
  const errors = await startTl(page, { plan, sessions });
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(600);
  await beginSession(page);
  const f = await readFocus(page);
  const kg = f.sets.filter((z) => z.tag !== 'W' && z.kg).map((z) => Number(String(z.kg[0] || z.kg[1]).replace(',', '.')));
  return { errors, kg, f };
}

test('(a) Plan des Assistenten (step 2,5 ohne Herkunft) mit getippten 40,5 · 45 · 49,5: Ziele im 4,5-kg-Raster, die Vorgabe wird überstimmt', async ({ page }) => {
  const { errors, kg } = await ziele(page, mk({ step: 2.5 }), base());
  expect(kg.length).toBeGreaterThan(0);
  for (const x of kg) expect(RASTER).toContain(x);
  expect(kg).not.toContain(47.5); expect(kg).not.toContain(42.5);
  expect(errors).toEqual([]);
});

test('(b) übernommene Vorschläge (37,5 und 41 mit Ziel gleich Wert) in drei Einheiten machen keine Stufe und kein Ziel', async ({ page }) => {
  /* die übernommenen Vorschläge liegen vor den getippten Einheiten (das Ziel „letztes Gewicht halten“ ist eine eigene Regel und gehört nicht hierher) */
  const ueb = ['2026-10-20', '2026-10-22', '2026-10-24'].map((d, k) => sess(d, k, [[37.5, 12, 37.5], [41, 11, 41]]));
  const sessions = [...ueb, ...D.map((d, k) => sess(d, 3 + k, HIST[k]))];
  const { errors, kg } = await ziele(page, mk({}), sessions);
  expect(kg.length).toBeGreaterThan(0);
  for (const x of kg) expect(RASTER).toContain(x);
  expect(kg).not.toContain(37.5); expect(kg).not.toContain(41);
  expect(errors).toEqual([]);
});

test('(c) neues Gewicht 47 im Satz: Eingabe bleibt; während der Einheit keine Karte und kein Hinweis; das Blatt aus „Mehr“ zeigt keine Frage und keine Marke (GL-12)', async ({ page }) => {
  /* eine offene Frage liegt im Plan: ohne offene Einheit würde das Blatt sie zeigen */
  const plan = mk({}, { stufen: { g: { Butterfly: { gefragt: { t: 1, nach: 49.5, offen: true, sid: D[2] } } } } });
  const errors = await startTl(page, { plan, sessions: base() });
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(600);
  await beginSession(page);
  await fillSet(page, 0, 47, 10);
  const f = await readFocus(page);
  expect(f.sets[0].kg[0]).toBe('47'); expect(f.sets[0].on).toBe(true);        /* die Eingabe bleibt unverändert */
  expect(await tl(page).locator('#stf-karte, .stf-karte, .stf-frage').count()).toBe(0);
  /* Blatt aus „Mehr“ (Knopf Gerätestufen) */
  await rootEval(page, (r) => { const b = r.querySelector('[data-stufen="Butterfly"]'); if (b) b.click(); else { const m = r.querySelector('details.more > summary'); if (m) m.click(); const b2 = r.querySelector('[data-stufen="Butterfly"]'); if (b2) b2.click(); } });
  const sheet = tl(page).locator('.stf-sheet').last();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('.stf-ist')).toContainText('Jetzt:');
  expect(await sheet.locator('.stf-frage').count()).toBe(0);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  /* Liste aus dem „+“: keine Marke „Frage offen“ */
  await page.evaluate(() => BL.emit('tl:stufen'));
  const liste = tl(page).locator('.stf-sheet').last();
  await expect(liste.locator('.stf-li').first()).toBeVisible();
  expect(await liste.locator('.stf-offen').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('(c2) ohne offene Einheit zeigt dasselbe Blatt die Frage und die Marke', async ({ page }) => {
  const plan = mk({}, { stufen: { g: { Butterfly: { gefragt: { t: 1, nach: 49.5, offen: true, sid: D[2] } } } } });
  const errors = await startTl(page, { plan, sessions: base() });
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(600);
  await page.evaluate(() => BL.emit('tl:stufen'));
  const liste = tl(page).locator('.stf-sheet').last();
  await expect(liste.locator('.stf-offen')).toHaveText('Frage offen');
  await liste.locator('.stf-li').first().click();
  await expect(tl(page).locator('.stf-sheet').last().locator('.stf-frage')).toContainText('Welches Gewicht kommt am Gerät nach 49,5 kg?');
  expect(errors).toEqual([]);
});

test('(d) stack im Plan geht vor der Schätzung: der Back-off-Satz wird auf die eingetragenen Stufen gerundet, nicht auf die geschätzten', async ({ page }) => {
  /* getippt 40 · 47 · 52: die Schätzung hätte 47 als Stufe, die eingetragene Liste kennt nur 42 und 50. Das Ziel des ersten Satzes bleibt das zuletzt getippte Gewicht (eigene Regel) */
  const STACK = [30, 42, 50, 61];
  const H2 = [[[40, 12], [40, 11]], [[47, 12], [40, 12]], [[52, 12], [47, 12]]];
  const { errors, kg } = await ziele(page, mk({ stack: STACK }), D.map((d, k) => sess(d, k, H2[k])));
  expect(kg.length).toBe(2);
  expect(STACK).toContain(kg[1]); expect(kg[1]).not.toBe(47);
  expect(errors).toEqual([]);
});

test('(e) step mit Herkunft und stack: Ziele wie vorher (Back-off im 2,5-kg-Raster des Plans bzw. Ziel auf der Stufenliste)', async ({ page }) => {
  const a = await ziele(page, mk({ step: 2.5, stufenQ: 'hand' }), base());
  expect(a.kg).toEqual([49.5, 45]);                       /* identisch zu tl-stufen-verlauf; 2.42.0: Back-off = eigenes Gewicht vom letzten Mal */
  expect(a.errors).toEqual([]);
});
