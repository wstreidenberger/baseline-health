/* O7 (24.11.2026): Die Suche findet auch Inhalte: Supplements nach Name, Übungen aus dem Trainingsplan. */
import { test, expect } from '@playwright/test';
import { startTl } from '../helpers/tl-seed.mjs';
import { mkPlan } from '../helpers/tl-seed-daten.mjs';
test('Suche findet Kreatin und Beinstrecker', async ({ page }) => {
  await startTl(page, { plan: mkPlan(['Beinstrecker', 'Pulldown breit']), extra: { 'sp_items/kre': { name: 'Kreatin Monohydrat', kategorie: 'Supplement', aktiv: true } } });
  const treffer = (q) => page.evaluate(async (x) => { const e = await BL.search.index(); return BL.search.query(x, e).flatMap((g) => g.items.map((i) => i.title + ' | ' + i.sub)); }, q);
  expect((await treffer('krea')).join('\n')).toMatch(/Kreatin Monohydrat \| .*Supp/);
  expect((await treffer('beinstr')).join('\n')).toMatch(/Beinstrecker \| Training/);
});
