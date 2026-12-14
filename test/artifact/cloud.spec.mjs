/* Baseline Cloud im Artifact-Ziel: es gibt keinen Cloud-Bereich (kein Server, keine Anmeldung, kein Sync). Synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { openArtifact } from './helpers.mjs';

test('Artifact-Ziel: BL.cloud ist ohne Funktion, der Bereich "Cloud" ist nicht erreichbar und nirgends verlinkt', async ({ page }) => {
  const requests = [];
  page.on('request', (r) => { if (/cloud|oauth|\/api\/cache/i.test(r.url()) && !/^data:/.test(r.url())) requests.push(r.url()); });
  const errors = await openArtifact(page, { seed: null });
  expect(await page.evaluate(() => BL.target)).toBe('artifact');
  expect(await page.evaluate(() => BL.cloud.available())).toBe(false);
  expect(await page.evaluate(() => BL.cloud.state().available)).toBe(false);
  expect(await page.evaluate(() => BL.LINKS.cloud)).toBe('');

  /* Sprung auf das Token "cloud" fällt auf die Startansicht zurück */
  await page.evaluate(() => BL.nav.go('cloud'));
  expect(await page.evaluate(() => BL.nav.current())).not.toBe('cloud');
  await expect(page.locator('#host-cl')).toBeHidden();

  /* keine Zeile in Profil & Mehr, kein Abschnitt in den Einstellungen */
  await page.evaluate(() => BL.nav.go('profil'));
  await expect(page.locator('#host-pr')).toBeVisible();
  await expect(page.locator('#host-pr [data-ext="cloud"]')).toHaveCount(0);
  await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'kicloud' }));
  await expect(page.locator('#host-st #cloudSec')).toBeHidden();

  /* Einschalten und Sync lehnt BL.cloud ab, ohne Netzwerk */
  const optIn = await page.evaluate(() => BL.cloud.optIn({ koerperdaten: true }).then(() => 'ok', (e) => e.code));
  expect(optIn).toBe('na');
  const sync = await page.evaluate(() => BL.cloud.sync({ force: true }));
  expect(sync.ok).toBe(false);
  expect(await page.evaluate(() => BL.cloud.state().enabled)).toBe(false);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test('Artifact-Ziel: der Anbieter "baseline" ist nicht nutzbar und "Erweitert" erscheint in den Einstellungen nicht', async ({ page }) => {
  const errors = await openArtifact(page, { seed: null });
  expect(await page.evaluate(() => BL.target)).toBe('artifact');
  await page.evaluate(async () => { await BL.config.save({ ai: { provider: 'baseline' } }); });
  expect(await page.evaluate(() => BL.ai.provider())).not.toBe('baseline');
  expect(await page.evaluate(() => BL.ai.provider())).toBe('sample');
  expect(await page.evaluate(() => BL.cloud.coachStatusCached ? BL.cloud.coachStatusCached() : null)).toBeNull();
  await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'kicloud' }));
  await expect(page.locator('#host-st #kiAdv')).toBeHidden();
  await expect(page.locator('#host-st #kiBl')).toBeHidden();
  expect(errors).toEqual([]);
});
