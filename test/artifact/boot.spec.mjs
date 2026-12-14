/* Artifact-Ziel: Start (PLAN-ARTIFACT 9.2). Mit Fixture und, über BL_REAL_EXPORT, mit dem echten Export (nur Zählungen in der Ausgabe). */
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { openArtifact, writePaths, REAL, seedData, countsOf, violations } from './helpers.mjs';

test.describe('Artifact: Start', () => {
  test('volle Datenbank: kein Fehler, Backend artifact, Übersicht, nur der Snapshot wird geschrieben', async ({ page }) => {
    const errors = await openArtifact(page);
    const r = await page.evaluate(async () => ({
      target: BL.target, store: BL.storeBackend(), admin: BL.storeAdmin.backend(), first: BL.firstRun, volatile: !!BL.storeVolatile,
      imVisible: !document.getElementById('host-im').hidden, cur: BL.nav.current(), font: document.fonts.check('16px Inter')
    }));
    expect(r.target).toBe('artifact');
    expect(r.store).toBe('artifact');
    expect(r.admin).toBe('artifact');
    expect(r.first).toBe(false);
    expect(r.volatile).toBe(false);
    expect(r.imVisible).toBe(false);
    expect(r.cur).toBe('uebersicht');
    await page.waitForTimeout(6000);
    const paths = await writePaths(page);
    const fremd = paths.filter((p) => p !== 'snapshot/aktuell' && p !== 'config/onboarding' && !/^sp_plan\/v\d{4}$/.test(p) && !/^pr_[a-z]+\//.test(p));   /* Bestandsnutzer: Einrichtung legt config/onboarding an (Quelle update); Supplement-Plan legt beim ersten Start seine Versionen an (2.22.0); Protokolle (2.29.0) legen einmal pr_* aus dem Bestand an; sonst nichts */
    expect(fremd, 'unerwartete Schreibpfade: ' + fremd.length).toEqual([]);
    expect(await violations(page)).toEqual([]);
    const stats = await page.evaluate(() => window.__claudeStats);
    console.log('Datenbank-Aufrufe in den ersten 6 s: ' + stats.calls + ', gleichzeitig höchstens ' + stats.maxActive + ', Abos höchstens ' + stats.maxSubs);
    expect(stats.maxActive).toBeLessThanOrEqual(8);
    expect(errors).toEqual([]);
  });

  test('Zählung der Datenbank entspricht der Datenbasis', async ({ page }) => {
    await openArtifact(page);
    const want = countsOf(seedData());
    const got = await page.evaluate(async () => {
      const names = await BL.storeAdmin.listCollections(), o = {};
      for (const n of names) o[n] = await BL.storeAdmin.count(n);
      return o;
    });
    for (const [k, n] of Object.entries(want)) {
      if (k === 'snapshot') continue;   // wird beim Start ggf. neu gebaut, die Zählung bleibt 1
      if (k === 'config') { expect([n, n + 1], 'Collection config (plus config/onboarding)').toContain(got[k]); continue; }
      expect(got[k], 'Collection ' + k).toBe(n);
    }
    if (REAL) {
      // nur Zahlen
      expect(got.hc_tage).toBe(want.hc_tage);
      expect(got.sessions).toBe(want.sessions);
      expect(Object.keys(got).length).toBe(Object.keys(want).length);
      console.log('echter Export: hc_tage=' + got.hc_tage + ', sessions=' + got.sessions + ', Collections=' + Object.keys(got).length);
    }
  });

  test('leere Datenbank: Einrichtung (Erststart), der Import-Screen kommt erst über „Sicherung einlesen“', async ({ page }) => {
    const errors = await openArtifact(page, { seed: null });
    const r = await page.evaluate(() => ({ first: BL.firstRun, ob: !document.getElementById('host-ob').hidden, im: !document.getElementById('host-im').hidden, cur: BL.nav.current() }));
    expect(r.first).toBe(true);
    expect(r.ob).toBe(true);
    expect(r.im).toBe(false);
    expect(r.cur).toBe('einrichtung');
    expect(errors).toEqual([]);
  });

  test('db nicht verfügbar: keine Fehler, kein Import-Screen', async ({ page }) => {
    const errors = await openArtifact(page, { db: false });
    const r = await page.evaluate(async () => ({ first: BL.firstRun, im: !document.getElementById('host-im').hidden, db: await BL.store(), kind: await BL.storeAdmin.ready() }));
    expect(r.first).toBe(false);
    expect(r.im).toBe(false);
    expect(r.db).toBeNull();
    expect(r.kind).toBe('none');
    expect(errors).toEqual([]);
  });

  test('Einstellungen zeigen Speicher artifact, kein „flüchtig“, kein Datenschutz-Knopf', async ({ page }) => {
    const errors = await openArtifact(page);
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'ueber' }));          /* Einstellungen sind Unterseiten */
    const host = page.locator('#host-st');
    await expect(host.locator('#abInfo')).toContainText('Speicher: artifact');
    await expect(host.locator('#abInfo')).not.toContainText('flüchtig');
    /* Versionierung: Nummer aus package.json, Build-Zeit und Commit stehen in „Über“ (BL.versionLabel) */
    const pkgVersion = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
    const vb = await page.evaluate(() => ({ v: BL.version, b: BL.build, label: BL.versionLabel() }));
    expect(vb.v).toBe(pkgVersion);
    expect(vb.b.zeit).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(vb.label).toMatch(new RegExp('^' + pkgVersion.replace(/\./g, '\\.') + ' · \\d{2}\\.\\d{2}\\.\\d{4} \\d{2}:\\d{2}'));
    await expect(host.locator('#abInfo')).toContainText(vb.label);
    await expect(host.locator('#abPriv')).toBeHidden();
    await expect(host.locator('#abLic')).toBeHidden();
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'daten' }));
    await expect(host.locator('#daInfo')).toContainText('Datenbank dieses Artifacts');
    expect(errors).toEqual([]);
  });
});
