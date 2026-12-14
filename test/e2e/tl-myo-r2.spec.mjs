/* 2.42.1 (Haiku-Test R2, F1/F2): Myo-Einheit ohne ausgefüllten Mini-Satz zählt als Myo-Einheit (Merker e.myo beim Abschluss);
   fehlt die Aktivierung, sind die Wdh eines kurzen Mini-Satzes kein Aktivierungsziel. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const SH = 'Kurzhantel Seitheben';
const CFG = { vorfrage: false, show: { erklaer: true, pause: true, zielzeile: true } };
const sess = (plan, day, sets, extra = {}) => { const t = Date.parse(`2026-11-${day}T17:00:00+01:00`);
  return { id: `2026-11-${day}-${t}`, n: 20 + Number(day), date: `2026-11-${day}`, finished: true, variants: {}, idx: 0, mode: 'focus', t,
    ex: [{ grp: plan.catalog[SH].grp, name: SH, warmup: false, ...extra, sets: sets.map((z, i) => ({ done: true, at: t + i + 1, ...z })) }] }; };

test('F1: letzte Einheit nur Aktivierung (ohne Mini-Sätze) ist die Basis: Ziel +1 Wdh, nicht die ältere Einheit', async ({ page }) => {
  const plan = mkPlan([SH], { [SH]: { myo: true } });
  const alt = sess(plan, '09', [{ tag: '1', kg: 9, reps: 14 }, { tag: '2', mini: true, kg: 9, reps: 5 }]);
  const neu = sess(plan, '11', [{ tag: '1', kg: 9, reps: 17 }], { myo: true });
  const errors = await startTl(page, { plan, sessions: [...mkSessions(plan), alt, neu], configTl: CFG, now: '2026-11-12T11:00:00+01:00' });
  await beginSession(page);
  const f = await readFocus(page);
  const a = f.sets.find((s) => s.tag !== 'W');
  expect(a.kg[1]).toBe('9'); expect(a.reps[1]).toBe('18');
  expect(errors).toEqual([]);
});

test('F2: Aktivierung fehlt, nur kurze Mini-Sätze: Aktivierung 12 Wdh auf dem Mini-Gewicht, nicht Mini-Wdh + 1', async ({ page }) => {
  const plan = mkPlan([SH], { [SH]: { myo: true } });
  const last = sess(plan, '11', [{ tag: 'W', kg: 5, reps: 10 }, { tag: '2', mini: true, kg: 9, reps: 5 }, { tag: '3', mini: true, kg: 9, reps: 4 }]);
  const errors = await startTl(page, { plan, sessions: [...mkSessions(plan), last], configTl: CFG, now: '2026-11-12T11:00:00+01:00' });
  await beginSession(page);
  const f = await readFocus(page);
  const ws = f.sets.filter((s) => s.tag !== 'W');
  expect(ws[0].kg[1]).toBe('9'); expect(ws[0].reps[1]).toBe('12');
  expect(ws[1].reps[1]).toBe('5');
  expect(errors).toEqual([]);
});
