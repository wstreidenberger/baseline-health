/* Rechenprüfung 03.12.: Myo-Stufe nach 20 Wdh (T1), Backoff an der Obergrenze eine Stufe höher (T2),
   gerader Backoff nie mit mehr Wdh als der Top-Satz (T3). Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const CFG = { vorfrage: false, show: { erklaer: true, pause: true, zielzeile: true } };
const sess = (plan, name, day, sets, extra = {}) => { const t = Date.parse(`2026-11-${day}T17:00:00+01:00`);
  return { id: `2026-11-${day}-${t}`, n: 20 + Number(day), date: `2026-11-${day}`, finished: true, variants: {}, idx: 0, mode: 'focus', t,
    ex: [{ grp: plan.catalog[name].grp, name, warmup: false, ...extra, sets: sets.map((z, i) => ({ done: true, at: t + i + 1, ...z })) }] }; };
const num = (s) => Number(String(s).replace(',', '.'));

test('T1: Myo-Aktivierung mit 20 Wdh: nächste Stufe, Wdh aus dem e1RM (nicht 12)', async ({ page }) => {
  const SH = 'Kurzhantel Seitheben';
  const plan = mkPlan([SH], { [SH]: { myo: true } });
  const last = sess(plan, SH, '11', [{ tag: '1', kg: 9, reps: 20 }, { tag: '2', mini: true, kg: 9, reps: 5 }], { myo: true });
  const errors = await startTl(page, { plan, sessions: [...mkSessions(plan), last], configTl: CFG, now: '2026-11-12T11:00:00+01:00' });
  await beginSession(page);
  const a = (await readFocus(page)).sets.find((s) => s.tag !== 'W');
  expect(num(a.kg[1])).toBe(10);
  expect(num(a.reps[1])).toBe(14);      /* 9×20 -> e1RM 15 -> bei 10 kg 15 Wdh, 1 Reserve */
  expect(errors).toEqual([]);
});

test('T2: Backoff an der Obergrenze mit eigenem leichterem Gewicht: eine Gerätestufe höher, nicht zwei', async ({ page }) => {
  const FP = 'Facepull';
  const plan = mkPlan([FP], { [FP]: { wdh: [5, 8], stack: [40, 50, 55, 60, 65, 70, 75, 80] } });
  const last = sess(plan, FP, '11', [{ tag: '1', kg: 80, reps: 7 }, { tag: '2', kg: 60, reps: 8 }]);
  const errors = await startTl(page, { plan, sessions: [...mkSessions(plan), last], configTl: CFG, now: '2026-11-12T11:00:00+01:00' });
  await beginSession(page);
  const ws = (await readFocus(page)).sets.filter((s) => s.tag !== 'W');
  expect(num(ws[0].kg[1])).toBe(80);
  expect(num(ws[1].kg[1])).toBe(65);
  expect(ws[1].sub).toContain('eine Gerätestufe mehr');
  expect(errors).toEqual([]);
});

test('T3: geplanter gerader Backoff hat nie mehr Wdh als der Top-Satz', async ({ page }) => {
  const HC = 'Hammer Curl';
  const plan = mkPlan([HC], { [HC]: { wdh: [10, 15] } });
  const alt = sess(plan, HC, '05', [{ tag: '1', kg: 20, reps: 12 }, { tag: '2', kg: 20, reps: 10 }]);
  const last = sess(plan, HC, '11', [{ tag: '1', kg: 20, reps: 7 }, { tag: '2', kg: 20, reps: 6 }]);
  const errors = await startTl(page, { plan, sessions: [...mkSessions(plan), alt, last], configTl: CFG, now: '2026-11-12T11:00:00+01:00' });
  await beginSession(page);
  const ws = (await readFocus(page)).sets.filter((s) => s.tag !== 'W');
  if (num(ws[1].kg[1]) === num(ws[0].kg[1])) expect(num(ws[1].reps[1])).toBeLessThanOrEqual(num(ws[0].reps[1]));
  expect(errors).toEqual([]);
});
