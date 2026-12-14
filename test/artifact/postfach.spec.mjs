/* Artifact-Ziel: Postfach (Version 1.8.0). Aufträge kommen aus der Artifact-Datenbank, Collection `auftraege` (simuliertes window.claude, Fake-DB).
   Nur lesen: die App schreibt nie in die Collection. Live über onSnapshot. Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import { openArtifact, violations, dump, writes, clearWrites } from './helpers.mjs';

const seed = (docs) => ({ collections: { auftraege: docs } });
const D = {
  '2026-11-08-postfach-einrichten': { titel: 'Postfach einrichten', text: 'Bitte ein **Postfach** bauen.\n- nur lesen', von: 'Baseline Coach', erstellt: '2026-11-08T09:00:00Z', status: 'erledigt', antwort: 'Fertig.', erledigt_am: '2026-11-08T15:30:00Z' },
  '2026-11-09-offen': { titel: '<img src=x onerror="window.__pwn=1">', text: 'x', von: 'Baseline Coach', erstellt: '2026-11-09T09:00:00Z', status: 'offen', antwort: '' },
  '2026-11-10-arbeit': { titel: 'In Arbeit', text: 'y', von: 'Baseline Coach', erstellt: '2026-11-10T09:00:00Z', status: 'in_arbeit', antwort: 'Rückfrage?' }
};
const root = (page) => page.locator('#host-pr');
async function openMehr(page, docs) {
  const errors = await openArtifact(page, { seed: docs ? seed(docs) : null, clock: '2026-11-11T10:00:00+01:00' });
  await page.evaluate(() => BL.nav.go('profil'));
  await expect(root(page).locator('.pfx-pill')).toBeVisible();
  return errors;
}

test.describe('Artifact: Postfach', () => {
  test('Aufträge aus der Artifact-Datenbank: Zähler, Blatt, Sortierung, sicher ausgegeben, keine Schreibzugriffe', async ({ page }) => {
    const errors = await openMehr(page, D);
    expect(await page.evaluate(() => BL.target)).toBe('artifact');
    await expect(root(page).locator('#pLine')).toHaveText('Postfach: 1 offen · 1 in Arbeit');
    await expect(root(page).locator('.pfx-badge')).toHaveText('1');
    await clearWrites(page);
    await root(page).locator('.pfx-pill').click();
    const sh = root(page).locator('.sheet');
    await expect(sh).toBeVisible();
    await expect(sh.locator('.pfx-h')).toHaveText(['Offen1', 'In Arbeit1', 'Erledigt1']);
    await expect(sh.locator('[data-sec=offen] .pfx-title')).toHaveText('<img src=x onerror="window.__pwn=1">');
    expect(await sh.locator('img').count()).toBe(0);
    expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
    await sh.locator('.pfx-item[data-id="2026-11-08-postfach-einrichten"] .pfx-head').click();
    await expect(sh.locator('.pfx-item[data-id="2026-11-08-postfach-einrichten"] strong')).toHaveText('Postfach');
    expect(await writes(page)).toEqual([]);
    expect(await page.evaluate(() => BL.storeAdmin.listCollections())).not.toContain('auftraege');   /* nicht in KNOWN: Export und „Alles löschen“ lassen sie aus */
    expect(errors).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test('Live: neuer Auftrag in der Fake-DB erscheint im offenen Blatt und im Zähler', async ({ page }) => {
    const errors = await openMehr(page, D);
    await root(page).locator('.pfx-pill').click();
    const sh = root(page).locator('.sheet');
    await expect(sh.locator('.pfx-item')).toHaveCount(3);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('auftraege/2026-11-11-neu').set({ titel: 'Neu', text: '', von: 'Baseline Coach', erstellt: '2026-11-11T08:00:00Z', status: 'offen', antwort: '' }); });
    await expect(sh.locator('.pfx-item')).toHaveCount(4);
    await expect(sh.locator('[data-sec=offen] .pfx-item').first()).toHaveAttribute('data-id', '2026-11-11-neu');
    await expect(root(page).locator('.pfx-badge')).toHaveText('2');
    expect(Object.keys(await dump(page, 'auftraege')).length).toBe(4);
    expect(errors).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test('Leere Datenbank: Leerzustand, kein Zähler', async ({ page }) => {
    const errors = await openMehr(page, null);
    await expect(root(page).locator('#pLine')).toHaveText('Postfach: keine offenen Aufträge');
    await expect(root(page).locator('.pfx-badge')).toHaveCount(0);
    await root(page).locator('.pfx-pill').click();
    await expect(root(page).locator('.pfx-leer')).toHaveText('Noch keine Aufträge. Der Baseline Coach legt Wünsche hier ab.');
    expect(errors).toEqual([]);
  });
});
