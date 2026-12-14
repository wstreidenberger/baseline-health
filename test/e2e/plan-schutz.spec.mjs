/* P3 (24.11.2026): des Nutzers Regel „Releases überschreiben den Trainingsplan nicht“. Start der App inkl. aller Migrationen,
   Besuch aller Hauptseiten und Öffnen der Vorbereitung dürfen config/plan nicht verändern. */
import { test, expect } from '@playwright/test';
import { startTl, goTl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';
const BS = 'Beinstrecker', BB = 'Beinbeuger liegend', FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel';
test('Plan bleibt beim Start und Rundgang unverändert', async ({ page }) => {
  test.setTimeout(90000);
  const plan = mkPlan([BS, BB, 'Pulldown breit', FP, AR], { [BS]: { myo: true, schwer: true }, ['Pulldown breit']: { wdh: [5, 8] } }, { supersets: [[FP, AR]] });
  plan.mig = ['ss-wechsel-fp-1', 'tp-split-1', 'multipresse-1', 'heimplan-2'];   /* Stand wie des Nutzers Live-Plan: einmalige Migrationen schon gelaufen */
  const errs = await startTl(page, { plan, sessions: mkSessions(plan) });
  const lies = () => page.evaluate(async () => { const s = await BL.store(''); return (await s.doc('config/plan').get()).data(); });
  const vorher = await lies();
  for (const z of ['heute', 'training', 'koerper', 'protokolle', 'mehr']) { await page.evaluate((x) => { try { BL.nav.go(x); } catch (e) { /* Seite fehlt */ } }, z); await page.waitForTimeout(700); }
  await goTl(page);
  const v = page.locator('#host-tl').getByText('Vorbereitung').first(); if (await v.isVisible()) { await v.click(); await page.waitForTimeout(600); }
  await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.config); await page.waitForTimeout(1500);
  const nachher = await lies();
  const ohne = (p) => { const c = JSON.parse(JSON.stringify(p)); delete c.updatedAt; delete c._v; return c; };
  expect(ohne(nachher)).toEqual(ohne(vorher));
  expect(errs.filter((e) => !/favicon/.test(e))).toEqual([]);
});

/* 08.12.2026: Multipresse-Migration ergänzt nur fehlende Katalog-Einträge. Blöcke, Sätze und eine schon selbst angelegte Übung gleichen Namens bleiben */
test('Multipresse kommt einmalig in den Katalog, sonst bleibt der Plan', async ({ page }) => {
  test.setTimeout(90000);
  const plan = mkPlan([BS, BB, 'Pulldown breit', FP, AR], { [BS]: { myo: true } }, { supersets: [[FP, AR]] });
  plan.mig = ['ss-wechsel-fp-1', 'tp-split-1'];
  plan.catalog['Multipresse Bankdrücken'] = { grp: 'Brust', sets: 4, rest: 90, warm: 2 };   /* im Gym selbst angelegt */
  const errs = await startTl(page, { plan, sessions: mkSessions(plan) });
  await goTl(page); await page.waitForTimeout(1500);
  const p = await page.evaluate(async () => { const s = await BL.store(''); return (await s.doc('config/plan').get()).data(); });
  expect(p.mig).toContain('multipresse-1');
  expect(p.catalog['Multipresse Bankdrücken']).toEqual({ grp: 'Brust', sets: 4, rest: 90, warm: 2 });
  for (const n of ['Multipresse Schrägbankdrücken', 'Multipresse Schulterdrücken', 'Multipresse Kniebeuge']) expect(p.catalog[n]).toBeTruthy();
  expect(p.blocks).toEqual(plan.blocks);
  for (const n of Object.keys(plan.catalog)) expect(p.catalog[n]).toEqual(plan.catalog[n]);
  expect(errs.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('Multipresse: des Nutzers „Multipress“ verhindert ein zweites Bankdrücken an der Multipresse', async ({ page }) => {
  test.setTimeout(90000);
  const plan = mkPlan([BS, BB], {}, {});
  plan.mig = ['ss-wechsel-fp-1', 'tp-split-1'];
  plan.catalog.Multipress = { grp: 'Brust', rest: 40, sets: 3, warm: false };
  const errs = await startTl(page, { plan, sessions: mkSessions(plan) });
  await goTl(page); await page.waitForTimeout(1500);
  const p = await page.evaluate(async () => { const s = await BL.store(''); return (await s.doc('config/plan').get()).data(); });
  expect(p.mig).toContain('multipresse-1');
  expect(p.catalog['Multipresse Bankdrücken']).toBeUndefined();
  expect(p.catalog['Multipresse Kniebeuge']).toBeTruthy();
  expect(errs.filter((e) => !/favicon/.test(e))).toEqual([]);
});
