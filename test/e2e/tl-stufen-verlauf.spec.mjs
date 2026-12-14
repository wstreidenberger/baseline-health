/* 2.18.1: Geräte ohne Stufen im Plan (kein stack, kein step) bekommen Ziele aus den bisher eingetragenen Gewichten, nicht im 2,5-kg-Raster.
   Anlass: echte Nutzung (Butterfly, Bauchmuskelmaschine): Ziele wie 37,5, 47,5 oder 55 kg gab es am Gerät nicht. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus } from '../helpers/tl-seed.mjs';

const D = ['2026-10-27', '2026-10-30', '2026-11-03'];
const HIST = [[[40.5, 12], [40.5, 11]], [[45, 11], [40.5, 12]], [[49.5, 9], [45, 10]]];
const mk = (cat) => ({ goal: 'maingaining', homeInit: 2, t: 1000, supersets: [], supersetsNo: [],
  catalog: { Butterfly: { grp: 'Brust', sets: 2, warm: 0, rest: 60, type: 'I', ...cat } }, blocks: [{ grp: 'Brust', rotate: [['Butterfly']] }] });
const sessions = D.map((date, k) => { let t = Date.parse(date + 'T17:00:00+01:00');
  const sets = HIST[k].map(([kg, reps], i) => { t += 120000; return { tag: String(i + 1), kg, reps, done: true, at: t }; });
  return { id: `${date}-${t}`, n: k + 1, date, finished: true, variants: {}, idx: 0, mode: 'focus', ex: [{ grp: 'Brust', name: 'Butterfly', warmup: false, sets }], t }; });

async function ziele(page, plan) {
  const errors = await startTl(page, { plan, sessions });
  await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(600);
  await beginSession(page);
  const f = await readFocus(page);
  const kg = f.sets.filter((z) => z.tag !== 'W' && z.kg).map((z) => Number(String(z.kg[0] || z.kg[1]).replace(',', '.')));
  return { errors, kg, f };
}

test('ohne Stufen: Ziele liegen im Raster der eingetragenen Gewichte (4,5 kg); vor 2.18.1 kam 42,5 kg', async ({ page }) => {
  const { errors, kg } = await ziele(page, mk({}));
  expect(kg.length).toBeGreaterThan(0);
  const raster = [36, 40.5, 45, 49.5, 54, 58.5, 63];
  for (const x of kg) expect(raster).toContain(x);
  expect(errors).toEqual([]);
});

test('mit eingetragenem step (stufenQ) im Plan bleibt das Raster des Plans', async ({ page }) => {
  /* Stufen-Auto: ein step ohne Herkunft ist nur eine Vorgabe und wird von der Schätzung überstimmt (GL-4, siehe tl-stufen-auto.spec.mjs); mit Herkunft gilt er wie vor 2.18.1 */
  const { errors, kg } = await ziele(page, mk({ step: 2.5, stufenQ: 'hand' }));
  expect(kg).toEqual([49.5, 45]);       /* Back-off im 2,5-kg-Raster des Plans; 2.42.0: eigenes Gewicht an dieser Stelle vom letzten Mal (45×10) */
  expect(errors).toEqual([]);
});
