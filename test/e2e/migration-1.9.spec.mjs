/* Abnahme A1 (Plan 1.9, Abschnitt 8.2): Migration mit des Nutzers Konfiguration (Fixture config-ui-sample.json).
   Schema 1 → 2 → erneut laden (Schema 2 bleibt gleich); Rundgang durch alle Bereiche und alle neuen Reiter ändert keine Daten außer config/plan und snapshot/aktuell;
   localStorage "bl.ov.fold" entsteht erst durch einen Tap. Synthetische Daten (Beispiel-Export), kein Netzwerk. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const CFG = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../fixtures/config-ui-sample.json'), 'utf8'));
const dump = (page) => page.evaluate(async () => {
  const out = {};
  for (const c of await BL.storeAdmin.listCollections()) out[c] = await BL.storeAdmin.dump(c);
  return out;
});
const wait = (page, ms = 350) => page.waitForTimeout(ms);

test('A1: Schema 1 → 2, zweites Laden gleich, Rundgang ohne Datenänderung, Fold erst nach Tap', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.backup);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (cfg) => { await BL.backup.markStarted(); const db = await BL.store(); await db.doc('config/ui').set(cfg); localStorage.removeItem('bl.config.cache'); localStorage.removeItem('bl.ov.fold'); sessionStorage.setItem('bl.onb.bannerAus', '1'); }, CFG);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.config && BL.nav && BL.nav.current() && BL.config.get().version === 2);
  const c1 = await page.evaluate(() => BL.config.get());
  expect(c1.preset).toBe('alles');
  expect(c1.dock).toEqual(['training', 'koerper', 'ernaehrung']);
  expect(await page.evaluate(() => BL.config.dockKeys())).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach']);
  const keys = Object.keys(c1.modules).sort((a, b) => c1.modules[a].order - c1.modules[b].order);
  expect(keys.length).toBe(Object.keys(CFG.modules).filter((k) => k !== 'roadmap').length + 1);   /* 2.35.0: Roadmap entfernt */   /* zwölf Module inkl. pflege */
  expect(keys.indexOf('pflege')).toBe(keys.indexOf('supplements') + 1);
  expect(c1.modules.supplements.label).toBe('Supps & Meds');
  expect(c1.modules.pflege.label).toBe('Haut & Pflege');
  for (const k of Object.keys(CFG.modules).filter((k) => k !== 'roadmap')) expect(c1.modules[k].visible, 'sichtbar ' + k).toBe(CFG.modules[k].visible);
  /* gespeichert (Schema 2) und beim nächsten Laden unverändert */
  await page.evaluate(async () => { await BL.config.save({}); });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.config && BL.nav && BL.nav.current() && BL.config.get().version === 2);
  expect(await page.evaluate(() => BL.config.get())).toEqual(c1);

  /* Rundgang */
  await wait(page, 1500);
  const vorher = await dump(page);
  const wege = [['uebersicht'], ['training'], ['koerper', { sub: 'erholung' }], ['koerper', { sub: 'schlaf' }], ['koerper', { sub: 'masse' }], ['koerper', { sub: 'daten' }], ['koerper:zonen'],
    ['ernaehrung'], ['supplements'], ['pflege'], ['blutwerte', { sub: 'werte' }], ['blutwerte', { sub: 'altersuhren' }], ['blutwerte', { sub: 'report' }], ['ziele'], ['fotos'], ['coach'],
    ['profil'], ['einstellungen'], ['abruf'], ['import'], ['checkin'], ['eeg'], ['koerpermasse'], ['report'], ['baselinecheck'], ['einrichtung'], ['uebersicht']];
  for (const [tok, opts] of wege) {
    await page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
    await wait(page);
  }
  expect(await page.evaluate(() => localStorage.getItem('bl.ov.fold')), 'Fold entsteht erst durch einen Tap').toBeNull();
  const nachher = await dump(page);
  const diff = [];
  for (const coll of new Set([...Object.keys(vorher), ...Object.keys(nachher)])) {
    if (coll === 'snapshot' || coll === 'config') {
      const a = vorher[coll] || {}, b = nachher[coll] || {};
      for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if ((coll === 'snapshot' && id === 'aktuell') || (coll === 'config' && (id === 'plan' || id === 'baselinecheck'))) continue;   /* baselinecheck: der Stand wird beim Öffnen des Bereichs berechnet und gespeichert (wie 1.8) */
        if (JSON.stringify(a[id]) !== JSON.stringify(b[id])) diff.push(coll + '/' + id);
      }
    } else if (coll === 'sp_plan' || coll.startsWith('pr_')) {   /* 2.22.0: beim ersten Start baut die App den Supplement-Plan einmalig aus sp_log nach (gewollte Migration, wie baselinecheck); 2.29.0: ebenso einmal die Protokolle (pr_*) */
    } else if (JSON.stringify(vorher[coll]) !== JSON.stringify(nachher[coll])) diff.push(coll);
  }
  expect(diff, 'geänderte Daten nach dem Rundgang').toEqual([]);
  /* Ein Tap legt den Fold-Zustand an, sonst nichts */
  await page.locator('#host-ov #fold-vals > summary').click();   /* D2: die Karten mit Kopfknopf liegen im Abschnitt „Werte“ */
  await page.locator('#host-ov .fold-t').first().click();
  expect(await page.evaluate(() => localStorage.getItem('bl.ov.fold'))).not.toBeNull();
  expect(await page.evaluate(() => BL.config.get())).toEqual(c1);
  expect(errors).toEqual([]);
});
