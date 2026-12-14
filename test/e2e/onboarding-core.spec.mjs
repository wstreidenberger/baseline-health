/* Einrichtung, Kern (P0, docs/ONBOARDING-PLAN.md D.4 bis D.8, G.6): BL.onboarding (Zustand, derive, start, progress), Banner #onb-banner,
   Bestandsnutzer-Migration, Registrierung der Bereiche, Erststart-Rückfall auf den Import-Screen (solange das Modul ob fehlt).
   Daten: synthetisches Fixture (test/fixtures/export-sample.json) oder leere Datenbank. Die Uhr steht fest auf 2026-11-01 12:00 (Europe/Berlin). */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-01T12:00:00+01:00';
const PROFIL = { geburtsdatum: '1990-05-05', geschlecht: 'm', groesse_cm: 180 };
const ready = (page) => page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.onboarding && BL.config && BL.nav.current());

/** App öffnen, Fehler sammeln. fixture: Beispiel-Export laden (ohne Neuladen, also ohne Migration), sonst leere Datenbank. Der Erststart wird per markStarted() beendet. */
async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await ready(page);
  if (o.fixture) await loadFixture(page, { reload: false });
  else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await page.evaluate(() => { try { sessionStorage.removeItem('bl.onb.bannerAus'); } catch (e) { /* egal */ } });
  return errors;
}
const banner = (page) => page.locator('#onb-banner');
const setDoc = (page, data) => page.evaluate(async (d) => { await (await BL.store()).doc('config/onboarding').set(d); }, data);
const getDoc = (page) => page.evaluate(async () => { const x = await (await BL.store()).doc('config/onboarding').get(); return x.exists ? x.data() : null; });
const profilSetzen = (page) => page.evaluate(async (p) => { await BL.config.save({ profile: p, pz: { ruhepuls: 55 } }); }, PROFIL);
/** Prüfsummen aller Dokumente außer config/onboarding (Zählung je Collection und JSON-Hash) */
const stand = (page) => page.evaluate(async () => {
  const out = {};
  for (const c of await BL.storeAdmin.listCollections()) {
    const docs = await BL.storeAdmin.dump(c); if (c === 'config') delete docs.onboarding;
    const s = JSON.stringify(Object.keys(docs).sort().map((k) => [k, docs[k]]));
    let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    out[c] = Object.keys(docs).length + ':' + h;
  }
  return out;
});

test.describe('BL.onboarding: Zustand', () => {
  test('load() normalisiert leere und kaputte Dokumente; exists() unterscheidet; setStep prüft Eingaben', async ({ page }) => {
    const errors = await start(page);
    const leer = await page.evaluate(() => BL.onboarding.load());
    expect(leer.v).toBe(1);
    expect(leer.status).toBe('offen');
    expect(leer.quelle).toBe('erststart');
    expect(Object.keys(leer.schritte)).toEqual(['health', 'profil', 'fokus', 'training', 'ernaehrung', 'extras']);
    expect(Object.values(leer.schritte).every((s) => s.status === 'offen')).toBe(true);
    expect(leer.schritte.profil.felder).toEqual({ geburtsdatum: false, geschlecht: false, groesse: false, puls: false });
    expect(leer.schritte.extras.supplements).toBeNull();
    expect(await page.evaluate(() => BL.onboarding.exists())).toBe(false);

    await setDoc(page, { v: 7, status: 'kaputt', quelle: 5, schritte: { health: { status: 'egal' }, profil: { status: 'erledigt', felder: { geburtsdatum: true, puls: 'ja' } }, extras: { status: 'uebersprungen', supplements: 'ja', blut: 'vielleicht' }, fremd: { status: 'erledigt' } }, letzterSchritt: 'nix' });
    const n = await page.evaluate(() => BL.onboarding.load());
    expect(await page.evaluate(() => BL.onboarding.exists())).toBe(true);
    expect([n.v, n.status, n.quelle, n.letzterSchritt]).toEqual([1, 'offen', 'erststart', null]);
    expect(n.schritte.health.status).toBe('offen');
    expect(n.schritte.profil.status).toBe('erledigt');
    expect(n.schritte.profil.felder).toEqual({ geburtsdatum: true, geschlecht: false, groesse: false, puls: false });
    expect(n.schritte.extras).toMatchObject({ status: 'uebersprungen', supplements: 'ja', blut: null });
    expect(n.schritte.fremd).toBeUndefined();
    await setDoc(page, { schritte: [], status: 'pausiert' });
    expect((await page.evaluate(() => BL.onboarding.load())).status).toBe('pausiert');

    // setStep schreibt, setzt letzterSchritt und das Ereignis "onboarding"
    await page.evaluate(() => { window.__ev = 0; BL.on('onboarding', () => { window.__ev++; }); });
    const d = await page.evaluate(() => BL.onboarding.setStep('profil', 'erledigt', { felder: { groesse: true } }));
    expect(d.letzterSchritt).toBe('profil');
    expect(d.schritte.profil.status).toBe('erledigt');
    expect(d.schritte.profil.felder.groesse).toBe(true);
    expect(d.schritte.profil.t).toMatch(/^2026-11-01T/);
    expect(await page.evaluate(() => window.__ev)).toBe(1);
    expect((await getDoc(page)).schritte.profil.status).toBe('erledigt');
    expect(await page.evaluate(() => BL.onboarding.setStep('nix', 'erledigt').then(() => 'ok', (e) => e.message))).toMatch(/Schritt unbekannt/);
    expect(await page.evaluate(() => BL.onboarding.setStep('profil', 'halb').then(() => 'ok', (e) => e.message))).toMatch(/Status unbekannt/);
    const e1 = await page.evaluate(() => BL.onboarding.setStep('extras', 'erledigt', { supplements: 'nein', blut: 'ja' }));
    expect(e1.schritte.extras).toMatchObject({ supplements: 'nein', blut: 'ja' });

    // Fortschritt: erledigt, uebersprungen und nv zählen, next = erster offener Schritt
    const p = await page.evaluate(() => BL.onboarding.progress({ schritte: { health: { status: 'nv' }, profil: { status: 'uebersprungen' }, fokus: { status: 'erledigt' } } }));
    expect(p).toEqual({ done: 3, total: 6, next: 'training' });
    expect(errors).toEqual([]);
  });

  test('derive() gegen das Fixture: Gesundheitsdaten, Training und Extras erledigt, Profil und Ernährung offen; Profil und Ernährungsprofil verändern das Ergebnis', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    const dv = await page.evaluate(() => BL.onboarding.derive());
    // Abweichung vom Plan (D.5/G.6): das Fixture hat weder Geburtsdatum noch Geschlecht, Größe oder Ruhepuls im Profil, also ist "profil" offen
    expect(dv).toEqual({ health: 'erledigt', profil: 'offen', fokus: 'offen', training: 'erledigt', ernaehrung: 'offen', extras: 'erledigt' });
    expect(await page.evaluate(() => BL.onboarding.exists())).toBe(false);   // derive schreibt nichts
    await profilSetzen(page);
    expect((await page.evaluate(() => BL.onboarding.derive())).profil).toBe('erledigt');
    // fokus: ein anderes Preset zählt als Entscheidung
    await page.evaluate(() => BL.config.save({ preset: 'kraftsport' }));
    expect((await page.evaluate(() => BL.onboarding.derive())).fokus).toBe('erledigt');
    await page.evaluate(() => BL.config.save({ preset: 'alles' }));
    expect((await page.evaluate(() => BL.onboarding.derive())).fokus).toBe('offen');
    expect((await page.evaluate(() => BL.onboarding.derive({ quelle: 'import' }))).fokus).toBe('erledigt');
    await page.evaluate(async () => { await (await BL.store()).doc('config/ernaehrungsprofil').set({ v: 1, form: 'omnivor' }); });
    expect((await page.evaluate(() => BL.onboarding.derive())).ernaehrung).toBe('erledigt');
    await page.evaluate(async () => { await (await BL.store()).doc('config/ernaehrungsprofil').delete(); });
    expect(errors).toEqual([]);
  });

  test('start({quelle:"update"}) auf dem Fixture: 5 von 6 mit Profil (Fokus gilt als erledigt), status offen, ändert kein anderes Dokument; alles erledigt ergibt "fertig"', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await profilSetzen(page);
    const vorher = await stand(page);
    expect(Object.keys(vorher)).toEqual(expect.arrayContaining(['sessions', 'sp_items', 'werte', 'hc_tage']));
    const doc = await page.evaluate(() => { localStorage.removeItem('bl.onb.privacyOk'); return BL.onboarding.start({ quelle: 'update' }); });
    expect(doc.status).toBe('offen');
    expect(doc.quelle).toBe('update');
    const p = await page.evaluate(() => BL.onboarding.load().then((d) => BL.onboarding.progress(d)));
    expect(p).toEqual({ done: 5, total: 6, next: 'ernaehrung' });
    expect(doc.schritte.fokus.status).toBe('erledigt');                       // Bestandsnutzer: Layout schon gewählt, Banner führt direkt zur Ernährung
    expect(doc.schritte.health.status).toBe('erledigt');
    expect(doc.schritte.profil.felder).toEqual({ geburtsdatum: true, geschlecht: true, groesse: true, puls: true });
    expect((await getDoc(page)).quelle).toBe('update');
    expect(await stand(page)).toEqual(vorher);                                  // Zählung und Prüfsummen aller anderen Dokumente gleich
    expect(await page.evaluate(() => localStorage.getItem('bl.onb.privacyOk'))).toMatch(/^2026-11-01T/);   // Bestandsnutzer: Datenschutz-Merker still gesetzt

    // alles erledigt: Fokus-Entscheidung und Ernährungsprofil dazu
    await page.evaluate(async () => { await BL.config.save({ preset: 'longevity' }); await (await BL.store()).doc('config/ernaehrungsprofil').set({ v: 1 }); });
    const fertig = await page.evaluate(() => BL.onboarding.start({ quelle: 'import' }));
    expect(fertig.status).toBe('fertig');
    expect(fertig.quelle).toBe('import');
    expect(await page.evaluate(() => BL.onboarding.pending())).toBe(false);
    expect(errors).toEqual([]);
  });
});

test.describe('Banner und Einstiege', () => {
  test('Banner "Einrichtung 5/6" auf Heute; fehlt auf #einrichtung und #import; "×" blendet für die Sitzung aus; Tippen öffnet die Einrichtung', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await profilSetzen(page);
    await expect(banner(page)).toBeHidden();                        // kein Dokument: kein Banner
    await page.evaluate(() => BL.onboarding.start({ quelle: 'update' }));
    await expect(banner(page)).toBeVisible();
    await expect(banner(page)).toContainText('Einrichtung 5/6');
    await expect(banner(page)).toContainText('Weiter');
    // Lage: zwischen App-Bar und Seite, im Fluss, Höhe ca. 44 px, kein Schatten
    const geo = await page.evaluate(() => {
      const b = document.getElementById('onb-banner'), a = document.getElementById('appbar'), p = document.getElementById('page'), cs = getComputedStyle(b);
      const rb = b.getBoundingClientRect();
      return { nach: a.getBoundingClientRect().bottom <= rb.top + 1, vor: rb.bottom <= p.getBoundingClientRect().top + 1, pos: cs.position, h: Math.round(rb.height), sh: cs.boxShadow, bg: cs.backgroundColor, quer: document.documentElement.scrollWidth <= window.innerWidth };
    });
    expect(geo).toMatchObject({ nach: true, vor: true, pos: 'static', sh: 'none', quer: true });
    expect(geo.h).toBeGreaterThanOrEqual(40);
    expect(geo.h).toBeLessThanOrEqual(48);
    // Tippflächen mindestens 44 px
    for (const id of ['onb-go', 'onb-x']) expect((await page.locator('#' + id).boundingBox()).height).toBeGreaterThanOrEqual(44);

    await page.evaluate(() => BL.nav.go('import'));
    await expect(banner(page)).toBeHidden();
    await page.evaluate(() => BL.nav.go('einrichtung'));
    await expect(banner(page)).toBeHidden();
    expect(await page.evaluate(() => [BL.nav.current(), BL.nav.titleOf('einrichtung'), BL.onboarding.active()])).toEqual(['einrichtung', 'Einrichtung', true]);
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(banner(page)).toBeVisible();
    expect(await page.evaluate(() => BL.onboarding.active())).toBe(false);

    // Tippen auf den Banner öffnet die Einrichtung
    await banner(page).locator('#onb-go').click();
    expect(await page.evaluate(() => BL.nav.current())).toBe('einrichtung');
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await expect(banner(page)).toBeVisible();

    // "×": für die Sitzung aus (sessionStorage), bleibt es auch nach dem Neuladen
    await banner(page).locator('#onb-x').click();
    await expect(banner(page)).toBeHidden();
    expect(await page.evaluate(() => sessionStorage.getItem('bl.onb.bannerAus'))).toBe('1');
    await page.evaluate(() => BL.nav.go('profil')); await page.evaluate(() => BL.nav.go('uebersicht'));
    await page.waitForTimeout(300);
    await expect(banner(page)).toBeHidden();
    await page.reload(); await ready(page); await page.waitForTimeout(500);
    await expect(banner(page)).toBeHidden();
    // Eintrag weg (neue Sitzung): wieder da
    await page.evaluate(() => { sessionStorage.removeItem('bl.onb.bannerAus'); BL.nav.go('profil'); });
    await expect(banner(page)).toBeVisible();
    await expect(banner(page)).toContainText('Einrichtung 5/6');

    // Profil & Mehr (1.9, B4): die Einrichtung steht in der kombinierten Zeile „Baseline-Check & Einrichtung“, die eigene Zeile entfällt
    await expect(page.locator('#host-pr [data-ext="einrichtung"]')).toHaveCount(0);
    await expect(page.locator('#host-pr [data-ext="baselinecheck"]')).toContainText('Einrichtung 5 von 6');
    await page.locator('#host-pr [data-ext="baselinecheck"] [data-ext-tap]').click();
    expect(await page.evaluate(() => BL.nav.current())).toBe('baselinecheck');
    await page.evaluate(() => BL.nav.go('einrichtung'));
    expect(await page.evaluate(() => BL.nav.current())).toBe('einrichtung');

    // fertig entfernt den Banner und setzt die Zeile auf "abgeschlossen"; pausiert zeigt ihn
    await page.evaluate(() => BL.nav.go('profil'));
    await page.evaluate(() => BL.onboarding.pause());
    await expect(banner(page)).toBeVisible();
    await page.evaluate(() => BL.onboarding.save({ status: 'fertig' }));
    await expect(banner(page)).toBeHidden();
    await expect(page.locator('#host-pr [data-ext="baselinecheck"]')).toContainText('Einrichtung abgeschlossen');
    await page.evaluate(() => BL.onboarding.resume());
    await expect(banner(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Banner folgt den Daten: neu erledigter Schritt zählt hoch, Text auch auf Englisch; nicht bei Erststart', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await profilSetzen(page);
    await page.evaluate(() => BL.onboarding.start({ quelle: 'update' }));
    await expect(banner(page)).toContainText('Einrichtung 5/6');           // Bestandsnutzer: nur die Ernährung ist offen
    // Englisch aus der Sprachdatei (Teil onb.en.json)
    await page.evaluate(() => BL.i18n.load('en'));
    const en = await page.evaluate(() => BL.t('onb.banner.text', { done: 5, total: 6 }, 'en'));
    expect(en).toBe('Setup 5/6');
    // Erststart: kein Banner, auch nicht mit Dokument
    await page.evaluate(() => { BL.firstRun = true; BL.onboarding.banner.render(); });
    await expect(banner(page)).toBeHidden();
    await page.evaluate(() => { BL.firstRun = false; BL.onboarding.banner.render(); });
    await expect(banner(page)).toBeVisible();
    // Ernährungsprofil vorhanden: Ereignis übernimmt es ins Dokument, 6/6 – der Banner verschwindet
    await page.evaluate(async () => { await (await BL.store()).doc('config/ernaehrungsprofil').set({ v: 1 }); BL.emit('ernaehrungsprofil', {}); });
    await expect.poll(async () => (await getDoc(page)).schritte.ernaehrung.status).toBe('erledigt');
    await expect(banner(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('Heute-Zeile "Baseline-Check fortsetzen" bei leerer Datenbank erst, wenn die Einrichtung fertig ist (ohne Dokument bleibt sie wie bisher)', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => BL.snapshot.build());                               // Snapshot mit leer:true, damit die Zeile überhaupt in Frage kommt
    const zeile = page.locator('#host-ov [data-ext="baselinecheck"]');
    await expect(zeile).toHaveCount(1);                                          // kein config/onboarding: Verhalten unverändert
    await page.evaluate(() => BL.onboarding.start({ quelle: 'erststart' }));
    expect(await page.evaluate(() => BL.onboarding.pending())).toBe(true);
    await expect(zeile).toHaveCount(0);
    await page.evaluate(() => BL.onboarding.save({ status: 'fertig' }));
    await expect(zeile).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});

test.describe('Abnahme: Kosten bei abgeschlossener Einrichtung', () => {
  test('Einrichtung fertig: ein Ansichtswechsel liest weder hc_tage noch sp_items/werte (derive läuft nicht mehr); Profilzeile „abgeschlossen“', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await page.evaluate(async () => { await BL.onboarding.start({ quelle: 'update' }); await BL.onboarding.save({ status: 'fertig' }); });
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      window.__d = 0; const d = BL.onboarding.derive; BL.onboarding.derive = function () { window.__d++; return d.apply(this, arguments); };
    });
    for (const v of ['training', 'ernaehrung', 'profil', 'uebersicht']) { await page.evaluate((v) => BL.nav.go(v), v); await page.waitForTimeout(250); }
    expect(await page.evaluate(() => window.__d)).toBe(0);
    await expect(banner(page)).toBeHidden();
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(page.locator('#host-pr [data-ext="baselinecheck"]')).toContainText('Einrichtung abgeschlossen');
    // wieder offen: Banner und Ableitung sind sofort zurück
    await page.evaluate(() => BL.onboarding.resume());
    await expect(banner(page)).toBeVisible();
    expect(await page.evaluate(() => window.__d)).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
});

test.describe('Migration, Registrierung, Erststart', () => {
  test('Bestandsnutzer: erstes app:ready ohne config/onboarding legt es an (quelle update, Datenschutz-Merker), ein zweiter Start überschreibt nichts', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    await profilSetzen(page);
    expect(await getDoc(page)).toBeNull();
    await page.evaluate(() => localStorage.removeItem('bl.onb.privacyOk'));
    await page.reload(); await ready(page);
    await expect.poll(() => getDoc(page)).not.toBeNull();
    const d1 = await getDoc(page);
    expect(d1.quelle).toBe('update');
    expect(d1.status).toBe('offen');
    expect(await page.evaluate(() => localStorage.getItem('bl.onb.privacyOk'))).toMatch(/^2026-11-01T/);
    await page.evaluate(() => BL.onboarding.setStep('fokus', 'uebersprungen'));
    await page.reload(); await ready(page); await page.waitForTimeout(800);
    const d2 = await getDoc(page);
    expect(d2.gestartet).toBe(d1.gestartet);
    expect(d2.schritte.fokus.status).toBe('uebersprungen');
    // bl.onb.privacyOk ist geräteweit: auch im Nebenprofil ohne Präfix
    const key = await page.evaluate(() => { BL.LS.set('bl.onb.privacyOk', 'x'); return Object.keys(localStorage).filter((k) => k.indexOf('privacyOk') >= 0); });
    expect(key).toEqual(['bl.onb.privacyOk']);
    expect(errors).toEqual([]);
  });

  test('Nebenprofil: Schritt "health" ist nv (und zählt als erledigt)', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.goto('/index.html'); await ready(page);
    const r = await page.evaluate(() => BL.profiles.create({ name: 'Test' }));
    expect(r.ok).toBe(true);
    await page.evaluate((x) => { setTimeout(() => BL.profiles.switchTo(x), 0); return true; }, r.profil.id);
    await page.waitForFunction((x) => window.BL && BL.profileId === x && BL.onboarding && BL.storeAdmin && BL.nav && BL.nav.current(), r.profil.id, { timeout: 20000 });
    expect(await page.evaluate(() => BL.profiles.isMain())).toBe(false);
    expect((await page.evaluate(() => BL.onboarding.derive())).health).toBe('nv');
    const doc = await page.evaluate(() => BL.onboarding.start({ quelle: 'erststart' }));
    expect(doc.schritte.health.status).toBe('nv');
    expect((await page.evaluate(() => BL.onboarding.load().then((d) => BL.onboarding.progress(d)))).done).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Bereiche einrichtung und ernaehrungsprofil sind registriert; Hosts stehen in der Hülle', async ({ page }) => {
    const errors = await start(page);
    expect(await page.evaluate(() => ['host-ob', 'host-nq', 'onb-banner'].map((id) => !!document.getElementById(id)))).toEqual([true, true, true]);
    for (const [tok, pane, titel] of [['einrichtung', 'ob', 'Einrichtung'], ['ernaehrungsprofil', 'nq', 'Ernährungsprofil']]) {
      await page.evaluate((t) => BL.nav.go(t), tok);
      expect(await page.evaluate(() => [BL.nav.current(), BL.nav.currentPane(), BL.nav.titleOf(BL.nav.current()), BL.nav.moduleOf(BL.nav.current())])).toEqual([tok, pane, titel, 'profil']);
      await expect(page.locator('#host-' + pane)).toHaveJSProperty('hidden', false);   // das Modul selbst (Vorlage) liefert P1 bzw. P4
    }
    expect(errors).toEqual([]);
  });

  test('Erststart (leere DB): öffnet den Import-Screen, solange das Modul ob fehlt; kein Banner, kein Dokument', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.goto('/index.html'); await ready(page);
    await page.evaluate(() => BL.storeAdmin.clearAll());
    await page.reload(); await ready(page);
    await page.waitForFunction(() => BL.firstRun === true);
    const hasOb = await page.evaluate(() => !!BL.nav.root('ob'));
    expect(await page.evaluate(() => BL.nav.current())).toBe(hasOb ? 'einrichtung' : 'import');
    await page.waitForTimeout(500);
    await expect(banner(page)).toBeHidden();
    expect(await getDoc(page)).toBeNull();
    expect(errors).toEqual([]);
  });
});
