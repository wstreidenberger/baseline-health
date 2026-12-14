/* Rechenprüfung 05.12.2026: Backoff live nach Satz 1. Die Wdh kommen aus dem e1RM von Satz 1 minus 10 % (Median Satz 2 zu Satz 1 in echten Daten),
   das Gewicht wie bisher aus dem vollen e1RM. Vorher kam nach einer groben Stufe abwärts ×15 (Curl 28,3×6 -> 21,5×15). Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus, fillSet } from '../helpers/tl-seed.mjs';
import { mkPlan } from '../helpers/tl-seed-daten.mjs';

const N = 'Bizeps Curl Kabel';
const CAB = [2.3, 4.5, 6.8, 9.1, 11.3, 14.7, 18.1, 21.5, 24.9, 28.3, 31.8];
test('Backoff live nach starkem Satz 1: Wdh aus e1RM −10 %, nicht ×15', async ({ page }) => {
  const plan = mkPlan([N], { [N]: { sets: 2, warm: 0, rest: 40, stack: CAB, step: 3.4, drop: 0, myo: false } });
  const t0 = Date.parse('2026-11-30T18:00:00+01:00');
  const h = { id: '2026-11-30-' + t0, n: 40, date: '2026-11-30', finished: true, variants: {}, idx: 0, mode: 'focus', t: t0,
    ex: [{ grp: plan.catalog[N].grp, name: N, warmup: false, sets: [{ tag: '1', kg: 24.9, reps: 6, done: true, at: t0 }, { tag: '2', kg: 18.1, reps: 10, done: true, at: t0 + 60000 }] }] };
  const errors = await startTl(page, { plan, sessions: [h], now: '2026-12-02T18:00:00+01:00', configTl: { vorfrage: false, show: { erklaer: true, zielzeile: true } } });
  await beginSession(page);
  await fillSet(page, 0, '28,3', 6);
  const s2 = (await readFocus(page)).sets[1];
  expect(s2.kg[1]).toBe('21,5');
  expect(Number(s2.reps[1])).toBe(10);                 /* e1RM 33,96 × 0,9 = 30,6 -> bei 21,5 kg 12 Wdh bis Versagen, 2 Reserve -> 10 (vorher 15) */
  expect(errors).toEqual([]);
});
