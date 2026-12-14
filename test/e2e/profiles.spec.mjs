/* F7: mehrere Profile (BL.profiles, 05-profiles.js): eigene IndexedDB je Profil, localStorage-Präfix, Wechsel per Neuladen,
   Anlegen/Umbenennen/Löschen, Oberfläche in „Profil & Mehr“. Synthetische Daten (Fixture), kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { openApp, countDocs } from '../helpers/c-helpers.mjs';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ready = (page) => page.waitForFunction(() => window.BL && BL.store && BL.storeAdmin && BL.nav && BL.profiles && BL.guard && BL.config);
/** Profil wechseln: das Neuladen startet erst nach der Rückkehr des evaluate-Aufrufs; danach auf das neue Profil warten */
async function switchTo(page, id) {
  await page.evaluate((x) => { setTimeout(() => BL.profiles.switchTo(x), 0); return true; }, id);
  await page.waitForFunction((x) => window.BL && BL.profileId === x && BL.storeAdmin && BL.nav && BL.profiles && BL.config, id, { timeout: 20000 });
  await settled(page);
}
/** Start abgeschlossen (Erststart-Prüfung gelaufen, Import-Screen ggf. geöffnet), damit ein späteres nav.go nicht überstimmt wird */
const settled = (page) => page.waitForFunction(() => window.BL && BL.firstRun !== undefined && BL.nav && BL.nav.current(), null, { timeout: 20000 });
const dbNames = (page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort());

test.describe('F7: Profile', () => {
  test('anlegen, wechseln (leere DB, Import-Screen), zurück: Daten getrennt; localStorage-Präfix; Löschen entfernt die Datenbank', async ({ page }) => {
    const errors = await openApp(page);
    await loadFixture(page, { collections: ['werte', 'marker'] });
    await ready(page);
    const nMain = await countDocs(page, 'werte');
    expect(nMain).toBeGreaterThan(10);
    expect(await page.evaluate(() => BL.profiles.available())).toBe(true);
    expect(await page.evaluate(() => [BL.profileId, BL.profiles.isMain(), BL.profiles.dbName(), BL.profiles.slug()])).toEqual(['main', true, 'baseline', '']);
    await page.evaluate(() => { BL.LS.set('probe', 'main'); });

    const r = await page.evaluate(() => BL.profiles.create({ name: 'Test' }));
    expect(r.ok).toBe(true);
    const id = r.profil.id;
    expect(id).toMatch(/^[a-z0-9]{6}$/);
    expect(await page.evaluate(() => BL.profiles.list().map((p) => p.name))).toHaveLength(2);
    // Anlegen wechselt nicht
    expect(await page.evaluate(() => BL.profileId)).toBe('main');

    await switchTo(page, id);
    await page.waitForFunction(() => BL.firstRun === true, null, { timeout: 15000 });
    expect(await page.evaluate(() => BL.nav.current())).toBe('einrichtung');
    expect(await page.evaluate(() => [BL.profiles.isMain(), BL.profiles.dbName(), BL.profiles.active().name, BL.profiles.slug()])).toEqual([false, 'baseline__p_' + id, 'Test', 'test']);
    expect(await countDocs(page, 'werte')).toBe(0);
    await expect(page.locator('#ab-profil')).toHaveText('T');
    // localStorage: Nebenprofil schreibt mit Präfix, das Hauptprofil bleibt unberührt
    const keys = await page.evaluate(() => { BL.LS.set('probe', 'neben'); return { raw: Object.keys(localStorage).filter((k) => k.indexOf('probe') >= 0).sort(), main: localStorage.getItem('probe'), pre: localStorage.getItem('p' + BL.profileId + ':probe'), reg: !!localStorage.getItem('bl.profiles') }; });
    expect(keys.raw).toEqual(['probe', 'p' + id + ':probe'].sort());
    expect(keys.main).toBe('main');
    expect(keys.pre).toBe('neben');
    expect(keys.reg).toBe(true);

    // Daten im Nebenprofil anlegen (ziele), das Hauptprofil darf sie nicht sehen
    await loadFixture(page, { collections: ['ziele'] });
    await ready(page);
    expect(await page.evaluate(() => BL.profileId)).toBe(id);
    const nZiele = await countDocs(page, 'ziele');
    expect(nZiele).toBeGreaterThan(3);
    expect(await countDocs(page, 'werte')).toBe(0);
    expect(await dbNames(page)).toEqual(expect.arrayContaining(['baseline', 'baseline__p_' + id]));

    // zurück ins Hauptprofil: Daten unverändert, keine Daten des Nebenprofils
    await switchTo(page, 'main');
    expect(await page.evaluate(() => [BL.profiles.isMain(), BL.profiles.dbName()])).toEqual([true, 'baseline']);
    expect(await countDocs(page, 'werte')).toBe(nMain);
    expect(await countDocs(page, 'ziele')).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem('probe'))).toBe('main');
    expect(await page.evaluate(() => BL.firstRun)).toBe(false);

    // Löschen: Datenbank und Schlüssel mit Präfix sind weg; Hauptprofil und aktives Profil sind geschützt
    expect((await page.evaluate(() => BL.profiles.remove('main'))).ok).toBe(false);
    const del = await page.evaluate((x) => BL.profiles.remove(x), id);
    expect(del.ok).toBe(true);
    expect(del.datenbank).toBe(true);
    expect(del.schluessel).toBeGreaterThan(0);
    expect(await dbNames(page)).not.toContain('baseline__p_' + id);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /^p[a-z0-9]{6}:/.test(k)))).toEqual([]);
    expect(await page.evaluate(() => BL.profiles.list().length)).toBe(1);
    expect(await countDocs(page, 'werte')).toBe(nMain);
    expect(errors).toEqual([]);
  });

  test('aktives Profil lässt sich nicht löschen; unbekannte Ids werden abgelehnt; Wechsel auf unbekannte Id ist ein No-op', async ({ page }) => {
    const errors = await openApp(page);
    const id = await page.evaluate(() => BL.profiles.create({ name: 'Zweit' }).profil.id);
    await switchTo(page, id);
    const rm = await page.evaluate((x) => BL.profiles.remove(x), id);
    expect(rm.ok).toBe(false);
    expect(rm.fehler).toContain('anderen Profil');
    expect((await page.evaluate(() => BL.profiles.remove('gibtsnicht'))).ok).toBe(false);
    expect(await page.evaluate(() => BL.profiles.switchTo('gibtsnicht'))).toBe(false);
    expect(await page.evaluate(() => BL.profileId)).toBe(id);
    expect(errors).toEqual([]);
  });

  test('Namen: leer, zu lang, doppelt, umbenennen, Höchstzahl', async ({ page }) => {
    const errors = await openApp(page);
    const P = (fn, ...a) => page.evaluate(([f, args]) => BL.profiles[f](...args), [fn, a]);
    expect((await P('create', { name: '   ' })).ok).toBe(false);
    expect((await P('create', { name: 'x'.repeat(41) })).ok).toBe(false);
    const a = await P('create', { name: 'Anna Beispiel' });
    expect(a.ok).toBe(true);
    expect((await P('create', { name: 'anna beispiel' })).ok).toBe(false);        // gleicher Name, andere Schreibweise
    expect((await P('create', { name: 'Anna-Beispiel' })).ok).toBe(false);        // gleicher Slug
    const rn = await P('rename', a.profil.id, 'Anna B.');
    expect(rn.ok).toBe(true);
    expect(rn.profil.name).toBe('Anna B.');
    expect((await P('rename', a.profil.id, '')).ok).toBe(false);
    expect((await P('rename', 'main', 'Max')).ok).toBe(true);
    expect(await page.evaluate(() => BL.profiles.list().map((p) => p.name))).toEqual(['Max', 'Anna B.']);
    // Dateiname-Teil: Slug ohne Umlaute und Sonderzeichen
    expect(await page.evaluate(() => BL.profiles._slugOf('Jörg Müller-Lü'))).toBe('joerg-mueller-lue');
    expect(await page.evaluate(() => BL.profiles._slugOf('  ***  '))).toBe('');
    expect(await page.evaluate(() => BL.profiles._slugOf('a'.repeat(40)).length)).toBe(24);
    for (let i = 0; i < 6; i++) expect((await P('create', { name: 'P' + i })).ok).toBe(true);
    const max = await P('create', { name: 'Zuviel' });
    expect(max.ok).toBe(false);
    expect(max.fehler).toContain('8');
    expect(errors).toEqual([]);
  });

  test('Artifact-Ziel: Profile sind nicht verfügbar', async ({ page }) => {
    const errors = await openApp(page);
    const res = await page.evaluate(() => {
      const old = BL.target; BL.target = 'artifact';
      try { return { av: BL.profiles.available(), c: BL.profiles.create({ name: 'Nein' }), sw: BL.profiles.switchTo('main'), db: BL.profiles.dbName() }; } finally { BL.target = old; }
    });
    expect(res.av).toBe(false);
    expect(res.c.ok).toBe(false);
    expect(res.c.fehler).toContain('installierten App');
    expect(res.sw).toBe(false);
    expect(res.db).toBe('baseline');
    expect(errors).toEqual([]);
  });

  test('Oberfläche: Zeile „Profile“ in Profil & Mehr, Sheet, Anlegen wechselt, Umbenennen, Löschen zweistufig', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => BL.nav.go('profil'));
    const host = page.locator('#host-pr');
    const row = host.locator('[data-ext="profile"] .row');
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row).toContainText('Profile');
    await expect(row).toContainText('1 · aktiv:');
    await row.click();
    const sheet = host.locator('.prof-sheet, .sheet').first();
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.prof-item')).toHaveCount(1);
    await expect(sheet.locator('[data-act="delete"]')).toHaveCount(0);            // Hauptprofil: kein Löschen
    // Anlegen: Fehlermeldung bei leerem Namen, dann Anna -> Wechsel per Neuladen
    await sheet.locator('[data-act="create"]').click();
    await expect(sheet.locator('.prof-msg')).toContainText('leer');
    await sheet.locator('#profNewName').fill('Anna');
    await sheet.locator('[data-act="create"]').click();
    await page.waitForFunction(() => window.BL && BL.profiles && BL.profiles.active && BL.profiles.active().name === 'Anna' && BL.nav, null, { timeout: 20000 });
    await settled(page);
    expect(await page.evaluate(() => BL.profiles.isMain())).toBe(false);
    await expect(page.locator('#ab-profil')).toHaveText('A');
    // im Nebenprofil: Liste mit zwei Profilen, Löschen des aktiven ist gesperrt, Löschen des Hauptprofils gibt es nicht
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(host.locator('[data-ext="profile"] .row')).toContainText('2 · aktiv: Anna', { timeout: 10000 });
    await host.locator('[data-ext="profile"] .row').click();
    const sh2 = host.locator('.prof-sheet, .sheet').first();
    await expect(sh2.locator('.prof-item')).toHaveCount(2);
    await expect(sh2.locator('[data-act="delete"]')).toBeDisabled();
    // Umbenennen
    await sh2.locator('.prof-item[data-pid="' + (await page.evaluate(() => BL.profileId)) + '"] [data-act="rename"]').click();
    await sh2.locator('#profRen').fill('Anna B.');
    await sh2.locator('[data-act="rensave"]').click();
    await expect(sh2.locator('.prof-item')).toHaveCount(2);
    await expect(sh2).toContainText('Anna B.');
    // zurück ins Hauptprofil über die Liste
    await sh2.locator('.prof-item[data-pid="main"] [data-act="switch"]').click();
    await page.waitForFunction(() => window.BL && BL.profileId === 'main' && BL.nav && BL.profiles, null, { timeout: 20000 });
    await settled(page);
    // Anna löschen: erster Tipp = Rückfrage, zweiter Tipp löscht
    await page.evaluate(() => BL.nav.go('profil'));
    await host.locator('[data-ext="profile"] .row').click();
    const sh3 = host.locator('.prof-sheet, .sheet').first();
    const del = sh3.locator('[data-act="delete"]');
    await expect(del).toHaveCount(1);
    await del.click();
    await expect(del).toHaveClass(/arm/);
    expect(await page.evaluate(() => BL.profiles.list().length)).toBe(2);
    await del.click();
    await expect(sh3.locator('.prof-item')).toHaveCount(1, { timeout: 10000 });
    expect(await page.evaluate(() => BL.profiles.list().length)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Coach arbeitet im aktiven Profil: get_profile nennt das Profil, Einträge landen in der Profil-DB', async ({ page }) => {
    const errors = await openApp(page);
    const id = await page.evaluate(() => BL.profiles.create({ name: 'Anna' }).profil.id);
    await switchTo(page, id);
    const out = await page.evaluate(async () => {
      const t = BL.tools.list().filter((x) => x.name === 'get_profile')[0];
      const r = await t.execute({});
      const w = BL.tools.list().filter((x) => x.name === 'add_note')[0];
      const wr = await BL.guard.wrapTools([w], {})[0].execute({ text: 'nur im Nebenprofil' });
      return { r, wr };
    });
    expect(out.r.profil).toEqual({ name: 'Anna', hauptprofil: false });
    expect(out.wr.status).toBe('eingetragen');
    expect(await countDocs(page, 'notizen')).toBe(1);
    await switchTo(page, 'main');
    expect(await countDocs(page, 'notizen')).toBe(0);
    expect(errors).toEqual([]);
  });
});
