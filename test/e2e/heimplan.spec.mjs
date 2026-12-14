/* 09.12.2026 (Nutzer): Einheitstyp „Zuhause“ mit eigenem Heimplan A–D. Rotiert nur in Heim-Einheiten, ohne Myo/Drops, Reserve 2–3.
   Hantelstufen nicht vorgegeben, sondern aus den eigenen Heim-Einträgen gelernt.
   Studio-Plan (Blöcke, Katalog der Studio-Übungen) bleibt unverändert. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, goTl, tl, rootEval } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';
const BS = 'Beinstrecker', BB = 'Beinbeuger liegend', FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel';
const lies = (page) => page.evaluate(async () => { const s = await BL.store(''); return (await s.doc('config/plan').get()).data(); });
const basis = () => { const p = mkPlan([BS, BB, 'Pulldown breit', FP, AR], { [BS]: { myo: true } }, { supersets: [[FP, AR]] }); p.mig = ['ss-wechsel-fp-1', 'tp-split-1', 'multipresse-1']; return p; };

test('Migration: Heimplan A–D, Heim-Übungen ohne Myo/Drops, keine Stufen-Vorgabe, Studio-Plan bleibt', async ({ page }) => {
  test.setTimeout(90000);
  const plan = basis();
  plan.catalog['Hammer Curl'] = { grp: 'Arme', sets: 2, warm: 0, home: true, kind: 'db', step: 2, myo: true, drop: 1 };
  const errs = await startTl(page, { plan, sessions: mkSessions(plan) });
  await goTl(page); await page.waitForTimeout(1500);
  const p = await lies(page);
  expect(p.mig).toContain('heimplan-2');
  expect(p.heim.tage.map((d) => d.name)).toEqual(['A', 'B', 'C', 'D']);
  expect(p.heim.tage.map((d) => d.ex)).toEqual([['Incline Curl', 'Trizeps Überkopf Kurzhantel', 'Incline Hammer Curl'], ['Kurzhantel Skull Crusher', 'Hammer Curl', 'Enge Liegestütze'],
    ['Strict Curl Wand', 'Trizeps Kickback', 'Zottman Curl', 'Aufrechtes Rudern Kurzhantel'], ['Konzentrations-Curl', 'Bank-Dips', 'Enge Liegestütze']]);
  for (const n of ['Incline Curl', 'Trizeps Überkopf Kurzhantel', 'Incline Hammer Curl', 'Kurzhantel Skull Crusher', 'Strict Curl Wand', 'Trizeps Kickback', 'Zottman Curl', 'Aufrechtes Rudern Kurzhantel', 'Konzentrations-Curl']) {
    expect(p.catalog[n], n).toMatchObject({ home: true, kind: 'db', drop: 0 });
    expect(p.catalog[n].base, n).toBeUndefined(); expect(p.catalog[n].max, n).toBeUndefined();
    expect(p.catalog[n].myo, n).toBeFalsy();
  }
  expect(p.catalog['Enge Liegestütze']).toMatchObject({ home: true, kind: 'bw' });
  expect(p.catalog['Bank-Dips']).toMatchObject({ home: true, kind: 'bw' });
  expect(p.catalog['Hammer Curl']).toEqual({ grp: 'Arme', sets: 2, warm: 0, home: true, kind: 'db', step: 2, drop: 0 });
  expect(p.catalog['Hammer Curl'].myo).toBeFalsy();
  expect(p.blocks).toEqual(plan.blocks);
  for (const n of Object.keys(plan.catalog)) if (n !== 'Hammer Curl') expect(p.catalog[n], n).toEqual(plan.catalog[n]);
  expect(errs.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('Zuhause: nächster Tag nach der letzten Heim-Einheit als Zirkel (3 Runden, 20 s / 75 s), ohne Myo/Drops, Reserve 2–3', async ({ page }) => {
  test.setTimeout(90000);
  const plan = basis();
  const ss = mkSessions(plan);
  /* letzte Heim-Einheit war Tag A; danach eine Studio-Einheit (zählt für die Heim-Rotation nicht) */
  ss.push({ id: '2026-11-08-h', n: 90, date: '2026-11-08', finished: true, loc: 'home', heim: 0, title: 'Zuhause A', variants: {}, ex: [
    { grp: 'Arme', name: 'Incline Curl', sets: [{ tag: '1', kg: 10, reps: 12, done: true }] }] });
  const errs = await startTl(page, { plan, sessions: ss });
  await goTl(page); await page.waitForTimeout(800);
  const hs = tl(page).locator('[data-homestart]').first();
  await expect(hs).toHaveText(/Zuhause starten · B/);
  await hs.click(); await page.waitForTimeout(1200);
  const s = await page.evaluate(async () => { const st = await BL.store(''); const all = (await st.collection('sessions').get()).docs.map((d) => d.data()); return all.filter((x) => !x.finished)[0]; });
  expect(s.loc).toBe('home'); expect(s.heim).toBe(1); expect(s.title).toBe('Zuhause B');
  expect(s.ex.map((e) => e.name)).toEqual(['Kurzhantel Skull Crusher', 'Hammer Curl', 'Enge Liegestütze']);
  for (const e of s.ex) { expect(e.zq).toBe(true); expect(e.sets.length).toBe(3); for (const z of e.sets) { expect(z.drops).toBeUndefined(); expect(z.mini).toBeUndefined(); } }
  const pausen = await rootEval(page, (r) => [...r.querySelectorAll('.ssp')].map((x) => x.textContent.trim()));
  expect(pausen.length).toBe(8);
  expect(pausen.filter((x) => /0:20/.test(x)).length).toBe(6);
  expect(pausen.filter((x) => /1:15/.test(x)).length).toBe(2);
  const ui = await rootEval(page, (r) => ({ myo: r.querySelectorAll('[data-myo]').length, drop: r.querySelectorAll('[data-drop]').length, tag: (r.querySelector('.hmtag') || {}).textContent, aim: (r.querySelector('#aim-txt') || {}).textContent }));
  expect(ui.myo).toBe(0); expect(ui.drop).toBe(0);
  expect(ui.tag).toBe('Zuhause B');
  expect(ui.aim).toContain('2–3');
  expect((await lies(page)).blocks).toEqual(plan.blocks);
  expect(errs.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('Zuhause: Hantelstufen aus den eigenen Einträgen, Steigerung eine gelernte Stufe darüber', async ({ page }) => {
  test.setTimeout(90000);
  const plan = basis();
  const ss = mkSessions(plan);
  const set = (kg, reps) => ({ tag: '1', kg, reps, done: true });
  /* Hantelset bisher: 8, 10, 12 kg (kleinster Abstand 2). Skull Crusher zuletzt 12 kg × 25 = über dem Bereich -> nächste Stufe 14, nicht 14,5 (2,5-Raster) */
  ss.push({ id: '2026-11-07-h', n: 89, date: '2026-11-07', finished: true, loc: 'home', heim: 3, variants: {}, ex: [
    { grp: 'Arme', name: 'Konzentrations-Curl', sets: [set(8, 12), set(10, 10)] }] });
  ss.push({ id: '2026-11-08-h', n: 90, date: '2026-11-08', finished: true, loc: 'home', heim: 0, variants: {}, ex: [
    { grp: 'Arme', name: 'Kurzhantel Skull Crusher', sets: [set(12, 25), set(12, 25)] }] });
  const errs = await startTl(page, { plan, sessions: ss });
  await goTl(page); await page.waitForTimeout(800);
  await tl(page).locator('[data-homestart]').first().click(); await page.waitForTimeout(1200);
  const ph = await rootEval(page, (r) => [...r.querySelectorAll('.focus .set:not(.w) [data-f="kg"]')].map((i) => i.getAttribute('placeholder')));
  expect(ph[0]).toBe('14');
  /* freie Eingabe bleibt: 13 kg wird so gespeichert */
  await tl(page).locator('.focus .set:not(.w) [data-f="kg"]').first().fill('13');
  await tl(page).locator('.focus .set:not(.w) [data-f="reps"]').first().fill('10');
  await tl(page).locator('.focus .set:not(.w) [data-chk]').first().click(); await page.waitForTimeout(800);
  const s = await page.evaluate(async () => { const st = await BL.store(''); return (await st.collection('sessions').get()).docs.map((d) => d.data()).filter((x) => !x.finished)[0]; });
  expect(s.ex[0].sets.filter((z) => z.done)[0].kg).toBe(13);
  expect(errs.filter((e) => !/favicon/.test(e))).toEqual([]);
});

test('Migration nimmt eigene „Kurzhantel Kickback“ statt eines zweiten Kickbacks', async ({ page }) => {
  test.setTimeout(90000);
  const plan = basis();
  plan.catalog['Kurzhantel Kickback'] = { grp: 'Arme', home: true, kind: 'db', sets: 2, step: 2.5, warm: 1, wdh: [12, 15] };
  const errs = await startTl(page, { plan, sessions: mkSessions(plan) });
  await goTl(page); await page.waitForTimeout(1500);
  const p = await lies(page);
  expect(p.heim.tage[2].ex).toEqual(['Strict Curl Wand', 'Kurzhantel Kickback', 'Zottman Curl', 'Aufrechtes Rudern Kurzhantel']);
  expect(p.catalog['Trizeps Kickback']).toBeUndefined();
  expect(p.catalog['Kurzhantel Kickback']).toMatchObject({ sets: 2, step: 2.5, warm: 1, wdh: [12, 15], drop: 0 });
  expect(errs.filter((e) => !/favicon/.test(e))).toEqual([]);
});
