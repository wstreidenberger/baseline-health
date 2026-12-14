/* Hilfsfunktionen für Playwright-Tests: lädt den synthetischen Beispiel-Export (test/fixtures/export-sample.json)
   in die lokale Datenbank der Seite. Besitzer: WP-A. Echte Daten nie hier laden (nur über BL_REAL_EXPORT in backup.spec.mjs). */
import fs from 'node:fs';
import path from 'node:path';

const HERE = import.meta.dirname;

export function fixturePath() { return path.join(HERE, 'export-sample.json'); }
export function readFixture() { return JSON.parse(fs.readFileSync(fixturePath(), 'utf8')); }

/**
 * Schreibt das Fixture in IndexedDB der geöffneten Seite und lädt sie danach neu.
 * Aufruf: await loadFixture(page);   (page muss schon auf die App zeigen, z. B. nach page.goto('/'))
 * opts.collections: nur diese Collections laden (Array); opts.reload: false = kein Neuladen (Standard true)
 * Nutzt BL.backup.importJSON, sobald vorhanden (gleiche Filter wie der echte Import), sonst direkt BL.storeAdmin.
 */
export async function loadFixture(page, opts = {}) {
  const fx = readFixture();
  if (opts.collections) fx.collections = Object.fromEntries(Object.entries(fx.collections).filter(([k]) => opts.collections.includes(k)));
  await page.evaluate(async (data) => {
    await BL.storeAdmin.ready();
    if (BL.backup && BL.backup.importJSON) { await BL.backup.importJSON(data, { modus: 'ersetzen' }); return; }
    await BL.storeAdmin.clearAll();
    for (const [coll, docs] of Object.entries(data.collections)) await BL.storeAdmin.bulkSet(coll, docs);
    ['bl.config.cache', 'tl-cache', 'tl-pend'].forEach((k) => { try { localStorage.removeItem(k); } catch (e) { /* egal */ } });
  }, fx);
  if (opts.reload !== false) await page.reload();
  return fx;
}
