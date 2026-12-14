import { test } from '@playwright/test';
import fs from 'node:fs';
import { startTl, goTl } from '../helpers/tl-seed.mjs';
const X = process.env.REAL ? JSON.parse(fs.readFileSync(process.env.REAL, 'utf8')).collections : null;      /* nur lokal mit echtem Export (REAL=…), sonst übersprungen */
test('Zielprobe', async ({ page }) => {
  test.skip(!X, 'REAL nicht gesetzt');
  test.setTimeout(300000);
  const ss = Object.values(X.sessions).filter((s) => s.finished);
  const errors = await startTl(page, { plan: X.config.plan, sessions: ss, extra: { 'config/fatigue': X.config.fatigue }, now: process.env.NOW || '2026-11-28T17:00:00+01:00' });
  await goTl(page);
  const out = await page.evaluate(() => BL.tl.zielProbe());
  fs.writeFileSync(process.env.OUT, JSON.stringify({ errors, out }, null, 1));
});
