/* Artifact-Ziel: Auto-Füllen (PLAN-AUTOFUELLEN 7.3, A1 und A2; A3 deckt build.spec.mjs mit der Größengrenze ab). */
import { test, expect } from '@playwright/test';
import { openArtifact, FIXTURE, dump, violations } from './helpers.mjs';

const seed = (seit) => {
  const s = JSON.parse(JSON.stringify(FIXTURE));
  s.collections.config.autofill = { v: 1, sp: { an: true, seit, pakete: null, tomb: [] }, er: { an: false, seit, vorlage: null, tomb: [] } };
  return s;
};
const datesOf = async (page) => {
  const d = await dump(page, 'sp_log');
  return [...new Set(Object.values(d).filter((x) => x.quelle === 'auto').map((x) => x.datum))].sort();
};

test.describe('Artifact: Auto-Füllen', () => {
  test('A1: Start füllt die drei abgeschlossenen Tage, nie heute; zweiter Lauf schreibt nichts', async ({ page }) => {
    const errors = await openArtifact(page, { seed: seed('2026-10-29'), clock: '2026-11-01T12:00:00+01:00' });
    await expect.poll(() => datesOf(page), { timeout: 15000 }).toEqual(['2026-10-29', '2026-10-30', '2026-10-31']);
    /* D3 K: erst warten, bis das Auto-Füllen fertig geschrieben hat (der Lauf hängt sich an einen laufenden an; der Zähler wird erst danach gelesen) */
    await page.evaluate(() => BL.autofill.run('warten'));
    await expect.poll(() => page.evaluate(() => BL.autofill.status().laeuft), { timeout: 15000 }).toBe(false);
    const n = Object.keys(await dump(page, 'sp_log')).length;
    await page.evaluate(() => BL.autofill.run('test'));
    expect(Object.keys(await dump(page, 'sp_log')).length).toBe(n);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('A2: Tageswechsel (zweites setFixedTime + app:resume) ergänzt den neuen Tag', async ({ page }) => {
    const errors = await openArtifact(page, { seed: seed('2026-10-30'), clock: '2026-11-01T12:00:00+01:00' });
    await expect.poll(() => datesOf(page), { timeout: 15000 }).toEqual(['2026-10-30', '2026-10-31']);
    await page.clock.setFixedTime(new Date('2026-11-02T08:00:00+01:00'));
    await page.evaluate(() => BL.emit('app:resume'));
    await expect.poll(() => datesOf(page), { timeout: 15000 }).toEqual(['2026-10-30', '2026-10-31', '2026-11-01']);
    expect(errors).toEqual([]);
  });
});
