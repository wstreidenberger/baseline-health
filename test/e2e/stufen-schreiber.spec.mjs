/* Stufen-Auto (docs/PLAN-STUFEN-AUTO.md 9.2/6.3): ein Schreiber für den Plan. Import des Coach-Werkzeugs vor dem Öffnen des Trainingsmoduls,
   bei laufendem Modul, und ein offener Stand in tl-pend neben einer Stufen-Änderung aus der Datenbank. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, goTl, dbPlan } from '../helpers/tl-seed.mjs';

const PLAN = (extra = {}) => ({ goal: 'maingaining', homeInit: 2, t: 1000, supersets: [], supersetsNo: [], blocks: [{ grp: 'Rücken', rotate: [['Latzug', 'Rudern Kabel']] }],
  catalog: { Latzug: { grp: 'Rücken', sets: 2, rest: 60, warm: 0, type: 'C' }, 'Rudern Kabel': { grp: 'Rücken', sets: 2, rest: 60, warm: 0, type: 'C' } }, ...extra });
const IMPORT = { geraete: [{ uebungen: ['Latzug', 'Rudern Kabel'], stufen: [5, 10, 15, 20, 25, 30], geraet: 'Kabelzug' }], quelle: 'Foto' };
const importiere = (page) => page.evaluate(async (inp) => { const t = BL.tools.list().find((x) => x.name === 'propose_geraetestufen'); return await t.execute(inp); }, IMPORT);
/* gleichmäßige Stufen speichert der Kern als Raster (step/max), eine Liste als stack: beides als Gewichtsliste vergleichen */
const stapel = (pl) => ['Latzug', 'Rudern Kabel'].map((n) => { const c = pl.catalog[n]; if (c.stack && c.stack.length) return c.stack.join(','); if (c.step && c.max != null) { const o = []; for (let v = c.base || c.step; v <= c.max + 1e-6; v += c.step) o.push(Math.round(v * 100) / 100); return o.join(','); } return ''; });

test('Import vor dem Öffnen des Moduls: die Stufen stehen im Plan und bleiben, wenn das Modul danach den Plan schreibt', async ({ page }) => {
  const errors = await startTl(page, { plan: PLAN(), sessions: [] });
  expect(await page.evaluate(() => !!(BL.tl && BL.tl.stufenSetzen))).toBe(false);
  await importiere(page);
  let pl = await dbPlan(page);
  expect(stapel(pl)).toEqual(['5,10,15,20,25,30', '5,10,15,20,25,30']);
  expect(pl.catalog.Latzug.stufenQ).toBe('coach');
  await page.evaluate(() => BL.nav.go('training', { sub: 'plan' })); await page.waitForTimeout(800);
  await page.locator('#host-tl [data-catopen="Latzug"]').click();
  await page.locator('#host-tl [data-cfolge="Latzug"]').selectOption('auf'); await page.waitForTimeout(1500);
  pl = await dbPlan(page); expect(pl.catalog.Latzug.folge).toBe('auf');
  expect(stapel(pl)).toEqual(['5,10,15,20,25,30', '5,10,15,20,25,30']);
  expect(errors).toEqual([]);
});

test('Import bei laufendem Modul geht über BL.tl.stufenSetzen und überlebt eine spätere Planänderung des Moduls', async ({ page }) => {
  const errors = await startTl(page, { plan: PLAN(), sessions: [] });
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(800);
  expect(await page.evaluate(() => typeof BL.tl.stufenSetzen)).toBe('function');
  await importiere(page); await page.waitForTimeout(1500);
  let pl = await dbPlan(page);
  expect(stapel(pl)).toEqual(['5,10,15,20,25,30', '5,10,15,20,25,30']);
  /* eine spätere Planänderung des Moduls (Satzfolge von Latzug) schreibt den ganzen Plan, die Stufen bleiben */
  await page.evaluate(() => BL.nav.go('training', { sub: 'plan' })); await page.waitForTimeout(800);
  await page.locator('#host-tl [data-catopen="Latzug"]').click();
  await page.locator('#host-tl [data-cfolge="Latzug"]').selectOption('auf'); await page.waitForTimeout(1500);
  pl = await dbPlan(page); expect(pl.catalog.Latzug.folge).toBe('auf');
  expect(stapel(pl)).toEqual(['5,10,15,20,25,30', '5,10,15,20,25,30']);
  expect(errors).toEqual([]);
});

test('F1 (ST-2): tl-pend mit älterem Stand neben einem neueren Datenbankstand (Stufen-Import plus neue Übung und Block): die Datenbank gewinnt vollständig', async ({ page }) => {
  const dbp = PLAN({ t: 2000, stufen: { g: { Latzug: { fest: [12], log: [{ t: 1900, q: 'coach', vorher: {} }] } } } });
  dbp.catalog.Latzug = { ...dbp.catalog.Latzug, stack: [5, 10, 15, 20], stufenQ: 'coach' };
  dbp.catalog['Neue Übung'] = { grp: 'Rücken', sets: 2, rest: 60, warm: 0, type: 'I' };
  dbp.blocks = [{ grp: 'Rücken', rotate: [['Latzug', 'Neue Übung']] }];
  const errors = await startTl(page, { plan: dbp, sessions: [] });
  const alt = PLAN({ t: 1500 }); alt.catalog['Rudern Kabel'].sets = 5;
  await page.evaluate((a) => { localStorage.setItem('tl-pend', JSON.stringify({ 'config/plan': a })); }, alt);
  await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.config);
  await goTl(page); await page.waitForTimeout(2500);
  const pl = await dbPlan(page);
  expect(pl.catalog.Latzug.stack).toEqual([5, 10, 15, 20]);
  expect(pl.catalog['Neue Übung']).toBeTruthy();
  expect(pl.blocks[0].rotate[0]).toEqual(['Latzug', 'Neue Übung']);
  expect(pl.catalog['Rudern Kabel'].sets).toBe(2);
  expect(await page.evaluate(() => { try { const p = JSON.parse(localStorage.getItem('tl-pend') || '{}'); return !!p['config/plan']; } catch (e) { return false; } })).toBe(false);
  expect(errors).toEqual([]);
});

test('tl-pend neuer als die Datenbank: der offene Stand gewinnt wie bisher', async ({ page }) => {
  const errors = await startTl(page, { plan: PLAN({ t: 1000 }), sessions: [] });
  const neu = PLAN({ t: 3000 }); neu.catalog['Rudern Kabel'].sets = 5;
  await page.evaluate((a) => { localStorage.setItem('tl-pend', JSON.stringify({ 'config/plan': a })); }, neu);
  await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.config);
  await goTl(page); await expect.poll(async () => (await dbPlan(page)).catalog['Rudern Kabel'].sets, { timeout: 8000 }).toBe(5);
  expect(errors).toEqual([]);
});

test('ST-7 (M5): „Vorherigen Plan wiederherstellen“ behält die Stufen des aktuellen Plans (stack, stufenQ, plan.stufen), der Rest kommt aus der Sicherung', async ({ page }) => {
  const akt = PLAN({ t: 5000, stufen: { g: { Latzug: { fest: [12], log: [{ t: 4000, q: 'coach', vorher: {} }] } } } });
  akt.catalog.Latzug = { ...akt.catalog.Latzug, stack: [5, 10, 15, 20], stufenQ: 'coach' };
  akt.catalog['Rudern Kabel'].sets = 4;
  const alt = PLAN({ t: 1000 }); alt.catalog['Rudern Kabel'].sets = 2;
  const errors = await startTl(page, { plan: akt, sessions: [], extra: { 'config/plan_backup': { plan: alt, gesichert: '2026-11-01T10:00:00.000Z' } } });
  await page.evaluate(() => BL.nav.go('training', { sub: 'plan' })); await page.waitForTimeout(800);
  await page.locator('#host-tl [data-restore]').click();
  await expect.poll(async () => (await dbPlan(page)).catalog['Rudern Kabel'].sets, { timeout: 8000 }).toBe(2);   /* Sicherung eingespielt */
  const pl = await dbPlan(page);
  expect(pl.catalog.Latzug.stack).toEqual([5, 10, 15, 20]); expect(pl.catalog.Latzug.stufenQ).toBe('coach');
  expect(pl.stufen.g.Latzug.fest).toEqual([12]);
  expect(errors).toEqual([]);
});
