/* Entscheidungen 27.11.: Rückenstrecker ab 15 Wdh mit Zusatzgewicht, Bestwert-Anzeige nach geschätztem Maximum */
import { test, expect } from '@playwright/test';
import { openGym, beginSession, segNames, jumpTo, readFocus, rootEval, goTl } from '../gym.mjs';

test('Rückenstrecker: Ziel mit Zusatzgewicht statt 22 Wdh', async ({ page }) => {
  await openGym(page);
  await beginSession(page);
  const names = await segNames(page);
  const i = names.findIndex((n) => /Rückenstrecker/.test(n));
  test.skip(i < 0, 'Rückenstrecker heute nicht im Plan');
  const idx = await rootEval(page, (r, k) => +(r.querySelectorAll('.segs [data-jump]')[k].dataset.jump), i);
  await jumpTo(page, idx);
  const f = await readFocus(page);
  console.log(JSON.stringify(f));
  const reps = f.sets.filter((s) => s.tag !== 'W').map((s) => +(s.reps[0] || s.reps[1]));
  for (const r of reps) expect(r).toBeLessThanOrEqual(15);
  expect(f.aim || '').not.toMatch(/22/);
});

test('Verlauf: Bestwert-Chip nach geschätztem Maximum', async ({ page }) => {
  await openGym(page);
  await goTl(page);
  await rootEval(page, (r) => { const b = r.querySelector('[data-go="hist"]') || r.querySelector('[data-nav="hist"]'); if (b) b.click(); });
  await page.waitForTimeout(400);
  const n = await rootEval(page, (r) => r.querySelectorAll('[data-hex]').length);
  test.skip(!n, 'keine Übungsliste');
  await rootEval(page, (r) => r.querySelector('[data-hex]').click());
  await page.waitForTimeout(300);
  const t = await rootEval(page, (r) => (r.querySelector('.lastrow') || {}).textContent || '');
  console.log(t);
  expect(t).toMatch(/geschätztem Maximum/);
});
