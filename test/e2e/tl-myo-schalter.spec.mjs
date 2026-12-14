/* Myo-Reps an/aus im Training (Thread 05.12.2026): Schalter mehrfach in allen Lagen. Synthetische Daten nach dem Muster von des Nutzers Plan
   (Beinstrecker mit schwerem Satz und Gerätestapel, Beinbeuger Myo + schwer, Bizeps Curl Kabel mit Drop am letzten Satz). */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, readFocus, tl, jumpTo, fillSet, dbSessions, dbPlan } from '../helpers/tl-seed.mjs';
import { mkPlan } from '../helpers/tl-seed-daten.mjs';

const BS = 'Beinstrecker', BB = 'Beinbeuger liegend', BC = 'Bizeps Curl Kabel';
const STACK = [4.5, 9, 14, 18, 23, 27, 32, 36, 41, 45, 50, 54, 59, 63, 68, 72, 77, 81, 86, 90, 95, 99, 104, 108];
const CAB = [2.3, 4.5, 6.8, 9.1, 11.3, 14.7, 18.1, 21.5, 24.9, 28.3, 31.8];
const CFG = { vorfrage: false, show: { erklaer: true, pause: true, zielzeile: true } };
const planMit = (myoBS) => mkPlan([BS, BB, BC], {
  [BS]: { myo: myoBS, schwer: true, sets: 2, warm: 1, rest: 40, stack: STACK, step: 4.5, addon: [0, 1.1] },
  [BB]: { myo: true, schwer: true, sets: 3, warm: 1, rest: 40, stack: STACK, step: 4.5 },
  [BC]: { myo: false, drop: 1, dropAuf: 'letzter', sets: 2, warm: 0, rest: 40, stack: CAB, step: 3.4 } });
const t0 = (d) => Date.parse(`2026-11-${d}T18:00:00+01:00`);
const S = (tag, kg, reps, x = {}) => ({ tag, kg, reps, done: true, ...x });
function sess(d, n, ex) { const t = t0(d); return { id: `2026-11-${d}-${t}`, n, date: `2026-11-${d}`, finished: true, variants: {}, idx: 0, mode: 'focus', t,
  ex: ex.map((e) => ({ warmup: false, ...e, sets: e.sets.map((z, i) => ({ at: t + i * 30000, ...z })) })) }; }
/* Historie wie bei Nutzer: Beinstrecker S + Myo, Beinbeuger S + Myo, Curl 2 Sätze + Drop */
const HIST = [
  sess('26', 30, [
    { grp: 'Beine', name: BS, myo: true, sets: [S('W', 36, 8), S('S', 77, 6, { schwer: true }), S('1', 59, 16), S('2', 59, 5, { mini: true }), S('3', 59, 5, { mini: true }), S('4', 59, 4, { mini: true })] },
    { grp: 'Beine', name: BB, myo: true, sets: [S('W', 27, 8), S('S', 63, 7, { schwer: true }), S('1', 41, 18), S('2', 41, 5, { mini: true }), S('3', 41, 4, { mini: true }), S('4', 41, 4, { mini: true })] },
    { grp: 'Arme', name: BC, sets: [S('1', 18.1, 9), S('2', 18.1, 8, { drops: [{ kg: 14.7, reps: 5 }] })] }]),
  sess('30', 31, [
    { grp: 'Beine', name: BS, myo: true, sets: [S('W', 36, 8), S('S', 81, 5, { schwer: true }), S('1', 59, 17), S('2', 59, 5, { mini: true }), S('3', 59, 5, { mini: true }), S('4', 59, 5, { mini: true })] },
    { grp: 'Beine', name: BB, myo: true, sets: [S('W', 27, 8), S('S', 63, 8, { schwer: true }), S('1', 41, 20), S('2', 41, 5, { mini: true }), S('3', 41, 4, { mini: true }), S('4', 41, 3, { mini: true })] },
    { grp: 'Arme', name: BC, sets: [S('1', 21.5, 6), S('2', 18.1, 8, { drops: [{ kg: 14.7, reps: 5 }] })] }])];

const NOW = '2026-12-04T18:00:00+01:00';
const view = async (page) => { const f = await readFocus(page); return f.sets.map((s) => [s.tag, s.mini ? 'M' : '', s.on ? 'x' : '', s.kg && (s.kg[0] || s.kg[1]), s.reps && (s.reps[0] || s.reps[1]), s.drops.length ? 'D' + s.drops.length : ''].join(' ').replace(/\s+/g, ' ').trim()); };
const btn = (page) => tl(page).locator('.focus [data-myo]');
async function toggle(page) { await btn(page).click(); await page.waitForTimeout(100); await btn(page).click(); await page.waitForTimeout(400); }
const exOf = async (page, name) => { await page.waitForTimeout(700); const s = (await dbSessions(page))[0]; return s.ex.find((e) => e.name === name); };
const idx = async (page, name) => { const s = (await dbSessions(page))[0]; return s.ex.findIndex((e) => e.name === name); };
async function open(page, myoBS) { const errors = await startTl(page, { plan: planMit(myoBS), sessions: HIST, configTl: CFG, now: NOW }); await beginSession(page); return errors; }


test('Aus → an → aus → an: schwerer Satz, Aktivierung, 3 Minis; aus = Plan-Sätze ohne leeren S', async ({ page }) => {
  const errors = await open(page, false);
  await jumpTo(page, await idx(page, BS));
  expect(await view(page)).toEqual(['W 36 8', '1 60,1 14', '2 60,1 14']);
  await expect(btn(page)).toHaveAttribute('aria-pressed', 'false');
  const an = ['W 36 8', 'S 81 6', 'A 59 18', 'M M 59 5', 'M M 59 5', 'M M 59 5'];
  for (let r = 0; r < 2; r++) {
    await toggle(page); expect(await view(page)).toEqual(an); await expect(btn(page)).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(1500); expect((await dbPlan(page)).catalog[BS].myo).toBe(true);
    await toggle(page); expect(await view(page)).toEqual(['W 36 8', '1 60,1 14', '2 60,1 14']);
    await page.waitForTimeout(1500); expect((await dbPlan(page)).catalog[BS].myo).toBe(false);
  }
  await expect(btn(page).locator('.sw')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('Aus nach abgehaktem S + Aktivierung: beide bleiben, Plan-Satzzahl normaler Sätze, wieder an = gleicher Stand', async ({ page }) => {
  const errors = await open(page, false);
  await jumpTo(page, await idx(page, BB));
  const f = await readFocus(page); const si = f.sets.findIndex((s) => s.tag === 'S');
  await fillSet(page, si, 63, 8); await fillSet(page, si + 1, 41, 19);
  const vorher = await view(page);
  await toggle(page);
  const aus = await view(page);
  expect(aus.slice(0, 3)).toEqual(['W 27 8', 'S x 63 8', '1 x 41 19']);
  expect(aus.length).toBe(5);                                    /* Plan: 3 Sätze -> 1 abgehakt + 2 offen (vorher blieben 1 offen) */
  const db = await exOf(page, BB);
  expect(db.sets.filter((z) => z.done).map((z) => [z.kg, z.reps, !!z.schwer])).toEqual([[63, 8, true], [41, 19, false]]);
  await toggle(page); expect(await view(page)).toEqual(vorher);
  expect(errors).toEqual([]);
});

test('Drop aus dem Plan: Myo an nimmt die leere Drop-Zeile weg, aus bringt sie zurück', async ({ page }) => {
  const errors = await open(page, false);
  await jumpTo(page, await idx(page, BC));
  const vorher = await view(page); expect(vorher[1]).toMatch(/D1$/);
  await toggle(page); expect((await view(page)).some((x) => /D\d/.test(x))).toBe(false);
  await toggle(page); expect(await view(page)).toEqual(vorher);
  expect(errors).toEqual([]);
});

test('Rückgängig stellt Plan und Sätze her; Neuladen behält Myo; eingetragener Mini bleibt Mini nach aus', async ({ page }) => {
  const errors = await open(page, false);
  await jumpTo(page, await idx(page, BS));
  await toggle(page);
  await tl(page).locator('[data-undo]').first().click(); await page.waitForTimeout(2500);
  expect(await view(page)).toEqual(['W 36 8', '1 60,1 14', '2 60,1 14']);
  expect((await dbPlan(page)).catalog[BS].myo).toBe(false);
  await toggle(page);
  const f = await readFocus(page); const si = f.sets.findIndex((s) => s.tag === 'S');
  await fillSet(page, si, 81, 6); await fillSet(page, si + 1, 59, 18); await fillSet(page, si + 2, 59, 5);
  await page.waitForTimeout(800); await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady());
  await goTl(page); await jumpTo(page, await idx(page, BS));
  expect((await view(page)).slice(0, 4)).toEqual(['W 36 8', 'S x 81 6', 'A x 59 18', 'M M x 59 5']);
  await toggle(page);
  const db = await exOf(page, BS);
  expect(db.sets.filter((z) => z.done).map((z) => [z.kg, z.reps, !!z.mini, !!z.schwer])).toEqual([[81, 6, false, true], [59, 18, false, false], [59, 5, true, false]]);
  expect(db.sets.filter((z) => !z.done && z.tag !== 'W' && !z.mini).length).toBe(1);   /* Plan 2 Sätze: Aktivierung zählt als Satz 1, Satz 2 offen */
  expect(errors).toEqual([]);
});

test('An bei abgehakten normalen Sätzen: die bleiben normal (kein stiller Mini), offene werden Minis', async ({ page }) => {
  const errors = await open(page, false);
  await jumpTo(page, await idx(page, BS));
  const f = await readFocus(page); const i1 = f.sets.findIndex((s) => s.tag === '1');
  await fillSet(page, i1, 59, 15); await fillSet(page, i1 + 1, 59, 12);
  await toggle(page);
  const db = await exOf(page, BS);
  const ws = db.sets.filter((z) => z.tag !== 'W');
  expect(ws.some((z) => z.schwer)).toBe(false);                   /* schon abgehakt: kein schwerer Satz davor */
  expect(ws.filter((z) => z.done).map((z) => [z.kg, z.reps, !!z.mini])).toEqual([[59, 15, false], [59, 12, false]]);
  expect(ws.filter((z) => !z.done).every((z) => z.mini)).toBe(true);
  expect(errors).toEqual([]);
});
