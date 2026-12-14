/* Einnahme-Frage beim Trainingsstart (docs/PLAN-TRAINING-EINNAHME.md 7.2, E1 bis E14 plus E15 Heute-Zeile und Snapshot):
   Sheet „Vor dem Training“ auf allen Startwegen, Chips, Speichern/Nichts genommen/Ohne Eintrag, Schalter, Bluttest-Reihenfolge, Adhärenz und Raster.
   Fixture + eigene Einträge Booster und Koffein (Kapsel), feste Uhr 2026-11-04 12:00 (+01:00). Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const tl = (page) => page.locator('#host-tl');
const sheet = (page) => tl(page).locator('#sheet .sheet[role="dialog"]');
const settle = (page, ms = 600) => page.waitForTimeout(ms);
const TODAY = '2026-11-04';

const BOOSTER = { name: 'Booster-Eimer (Pre-Workout-Mix)', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Training morgens', 'Training abends'], dosierung: '1 Messlöffel', zutaten: 'Pro Portion:\nCitrullin, 6000 mg\nBeta-Alanin, 3200 mg\nHilfsstoffe, nicht deklariert' };
const KOFFEIN = { name: 'Koffein (Kapsel)', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Training morgens'], dosierung: '1 Kapsel', zutaten: 'Pro Kapsel:\nKoffein, 200 mg' };

async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(o.clock || '2026-11-04T12:00:00+01:00'));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (seed) => {
    const s = await BL.store('');
    if (seed) { await s.doc('sp_items/booster').set(seed.booster); await s.doc('sp_items/koffein_kapsel').set(seed.koffein); }
    await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ }
  }, o.seed === false ? null : { booster: BOOSTER, koffein: KOFFEIN });
  return errors;
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
async function openTraining(page, sub) {
  await go(page, 'training', sub ? { sub } : null);
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt/.test(r.getElementById('view').textContent); }, null, { timeout: 15000 });
  await settle(page, 400);
}
const dbDoc = (page, p) => page.evaluate(async (p) => { const s = await BL.store(''); const d = await s.doc(p).get(); return d.exists ? JSON.parse(JSON.stringify(d.data())) : null; }, p);
const putDoc = (page, p, v) => page.evaluate(async ([p, v]) => { const s = await BL.store(''); await s.doc(p).set(v); }, [p, v]);
const openSessions = (page) => page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.map((d) => d.data()).filter((x) => x && !x.finished && !x.quick).length; });
const log = (datum, zeit, items, quelle = 'app') => ({ datum, zeit, items, t: 1, quelle });
/* „Starten“ im Hero öffnet die Maske (Punkt 4); die Einheit beginnt mit „Training starten“ (#b-start). Hülle mit click/dblclick wie ein Knopf. */
const quick = (page) => {
  const heroGo = async () => { const h = tl(page).locator('.hero-action [data-go="train"]'); if (await h.count()) await h.first().click(); };
  return {
    click: async (o) => { await heroGo(); await tl(page).locator('#b-start').click(o); },
    dblclick: async (o) => { await heroGo(); await tl(page).locator('#b-start').dblclick(o); },
  };
};
const checks = (page) => sheet(page).locator('input[data-pre-it]');

/** Einheit über die Oberfläche verwerfen (Listenansicht, zweimal „Verwerfen“) */
async function discard(page) {
  await tl(page).locator('[data-mode]').click();
  await tl(page).locator('[data-discard]').click();
  await tl(page).locator('[data-discard]').click();
  await expect.poll(() => openSessions(page)).toBe(0);
}

test.describe('Training: Einnahme-Frage beim Start', () => {
  test('E1 Start über die Leiste: Sheet mit drei Chips, zwei Häkchen, Kombi-Kennzeichen, keine Einheit', async ({ page }) => {
    const errors = await openApp(page);
    await openTraining(page, 'train');
    await tl(page).locator('#b-start').click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('h4')).toHaveText('Vor dem Training');
    const chips = sheet(page).locator('.chips button[data-pre-pkg]');
    await expect(chips).toHaveCount(3);
    expect(await chips.evaluateAll((els) => els.map((e) => e.getAttribute('data-pre-pkg')))).toEqual(['Training morgens', 'Pre-Workout', 'Training abends']);
    await expect(sheet(page).locator('.chips button[data-pre-pkg="Training morgens"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(checks(page)).toHaveCount(2);
    await expect(checks(page).nth(0)).toBeChecked(); await expect(checks(page).nth(1)).toBeChecked();
    await expect(sheet(page).locator('label.cb', { hasText: 'Booster' }).locator('.kombi')).toBeVisible();
    await expect(sheet(page).locator('label.cb', { hasText: 'Koffein' }).locator('.kombi')).toHaveCount(0);
    /* Tippziele >= 44 px, kein Querscroll bei 320 px */
    await page.setViewportSize({ width: 320, height: 700 });
    await settle(page, 300);
    const small = await sheet(page).evaluate((el) => [...el.querySelectorAll('button,label.cb')].map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0 && r.height < 43.5).length);
    expect(small).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await openSessions(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('E2 Heute-Karte: „Training starten“ öffnet die Maske, deren Start die Frage stellt (Sheet bleibt bei der Navigation stehen)', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'uebersicht');
    /* D2: die Zeile „Training“ der Zeitliste ersetzt den Hero-Knopf „Training starten“ */
    await expect(page.locator('#host-ov #timeList [data-art="training"]')).toHaveCount(1, { timeout: 15000 });
    await page.locator('#host-ov #timeList [data-art="training"]').click();
    await page.waitForFunction(() => BL.nav.current() === 'training');
    await expect(tl(page).locator('#b-start')).toBeVisible();                      /* BL.tl.start() öffnet die Maske, keine Einheit */
    expect(await openSessions(page)).toBe(0);
    await tl(page).locator('#b-start').click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('h4')).toHaveText('Vor dem Training');
    expect(await openSessions(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('E3 Schnellstart in der Trainingsansicht', async ({ page }) => {
    const errors = await openApp(page);
    await openTraining(page);
    await quick(page).click();
    await expect(sheet(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('E4 Chips: Paketwechsel, Abwahl bleibt je Paket erhalten', async ({ page }) => {
    const errors = await openApp(page);
    await openTraining(page);
    await quick(page).click();
    await expect(checks(page)).toHaveCount(2);
    await sheet(page).locator('label.cb', { hasText: 'Koffein' }).locator('input').uncheck();
    await sheet(page).locator('.chips button[data-pre-pkg="Training abends"]').click();
    await expect(sheet(page).locator('.chips button[data-pre-pkg="Training abends"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(checks(page)).toHaveCount(1);
    await expect(sheet(page).locator('label.cb', { hasText: 'Booster' })).toBeVisible();
    await sheet(page).locator('.chips button[data-pre-pkg="Training morgens"]').click();
    await expect(checks(page)).toHaveCount(2);
    await expect(sheet(page).locator('label.cb', { hasText: 'Koffein' }).locator('input')).not.toBeChecked();
    await expect(sheet(page).locator('label.cb', { hasText: 'Booster' }).locator('input')).toBeChecked();
    expect(errors).toEqual([]);
  });

  test('E5 Speichern mit Abwahl: Dokument mit quelle training, Einheit läuft', async ({ page }) => {
    const errors = await openApp(page);
    await openTraining(page);
    await quick(page).click();
    await sheet(page).locator('label.cb', { hasText: 'Koffein' }).locator('input').uncheck();
    await sheet(page).locator('[data-pre-save]').click();
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
    await expect(sheet(page)).toHaveCount(0);
    const d = await dbDoc(page, 'sp_log/' + TODAY + '_training_morgens');
    expect(d).toMatchObject({ zeit: 'Training morgens', items: { booster: true, koffein_kapsel: false }, quelle: 'training' });
    expect(await openSessions(page)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('E6 Nichts genommen: beide Einträge false, Einheit läuft', async ({ page }) => {
    const errors = await openApp(page);
    await openTraining(page);
    await quick(page).click();
    await sheet(page).locator('[data-pre-none]').click();
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
    const d = await dbDoc(page, 'sp_log/' + TODAY + '_training_morgens');
    expect(d).toMatchObject({ items: { booster: false, koffein_kapsel: false }, quelle: 'training' });
    expect(await openSessions(page)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('E7 Ohne Eintrag starten: kein Dokument, Einheit läuft', async ({ page }) => {
    const errors = await openApp(page);
    await openTraining(page);
    await quick(page).click();
    await sheet(page).locator('[data-pre-skip]').click();
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
    expect(await dbDoc(page, 'sp_log/' + TODAY + '_training_morgens')).toBeNull();
    expect(await openSessions(page)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('E8 Schon vollständig: kein Sheet; teilweise: Sheet mit gespeichertem Stand, erneutes Speichern schreibt quelle training', async ({ page }) => {
    const errors = await openApp(page);
    await putDoc(page, 'sp_log/' + TODAY + '_training_morgens', log(TODAY, 'Training morgens', { booster: true, koffein_kapsel: true }));
    await openTraining(page);
    await quick(page).click();
    await expect(tl(page).locator('.focus')).toBeVisible({ timeout: 10000 });
    await expect(sheet(page)).toHaveCount(0);
    await discard(page);
    await openTraining(page, 'home');
    await putDoc(page, 'sp_log/' + TODAY + '_training_morgens', log(TODAY, 'Training morgens', { booster: true, koffein_kapsel: false }));
    await quick(page).click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('label.cb', { hasText: 'Booster' }).locator('input')).toBeChecked();
    await expect(sheet(page).locator('label.cb', { hasText: 'Koffein' }).locator('input')).not.toBeChecked();
    await sheet(page).locator('[data-pre-save]').click();
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
    const d = await dbDoc(page, 'sp_log/' + TODAY + '_training_morgens');
    expect(d).toMatchObject({ items: { booster: true, koffein_kapsel: false }, quelle: 'training' });
    expect(errors).toEqual([]);
  });

  test('E9 Nicht mehr fragen: Konfiguration, Schalter im Plan schaltet die Frage wieder ein', async ({ page }) => {
    const errors = await openApp(page);
    await openTraining(page);
    await quick(page).click();
    await sheet(page).locator('input[data-pre-off]').check();
    await sheet(page).locator('[data-pre-skip]').click();
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
    await expect(tl(page).locator('#toast .toast')).toContainText('Die Frage ist aus');
    await expect.poll(async () => (await dbDoc(page, 'config/ui')).tl.vorfrage).toBe(false);
    await discard(page);
    await openTraining(page, 'home');
    await quick(page).click();
    await expect(tl(page).locator('.focus')).toBeVisible({ timeout: 10000 });
    await expect(sheet(page)).toHaveCount(0);
    await discard(page);
    await openTraining(page, 'plan');
    /* 1.7 (A3): Der Schalter liegt unter Einstellungen -> Anzeige im Training; im Plan-Reiter bleibt die Verweiszeile */
    await tl(page).locator('details[data-pd="anz"] > summary').click();   /* D3 T: Verweiszeile liegt in der Faltzeile „Anzeige im Training“ (Startzustand zu) */
    await tl(page).locator('[data-tlref]').click();
    await page.waitForFunction(() => BL.nav.current() === 'einstellungen' && BL.nav.currentSub() === 'ext-tl');
    const sw = page.locator('#host-st input[data-tlx-v]');
    await expect(sw).not.toBeChecked();
    await sw.check();
    await expect.poll(async () => (await dbDoc(page, 'config/ui')).tl.vorfrage).toBe(true);
    await openTraining(page, 'home');
    await quick(page).click();
    await expect(sheet(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('E10 Kein aktives Vorher-Paket: kein Sheet', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(async () => {
      const s = await BL.store('');
      for (const id of ['booster', 'koffein_kapsel', 'koffein_200']) await s.doc('sp_items/' + id).update({ status: 'pausiert' });
    });
    await openTraining(page);
    await quick(page).click();
    await expect(tl(page).locator('.focus')).toBeVisible({ timeout: 10000 });
    await expect(sheet(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('E11 Bluttest-Hinweis kommt zuerst, danach die Einnahme-Frage', async ({ page }) => {
    const errors = await openApp(page, { clock: '2027-06-14T12:00:00+02:00' });
    await openTraining(page);
    await quick(page).click();
    await expect(sheet(page).locator('[data-blutgo]')).toBeVisible();
    await sheet(page).locator('[data-blutgo]').click();
    await expect(sheet(page).locator('h4')).toHaveText('Vor dem Training');
    await sheet(page).locator('[data-pre-skip]').click();
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
    expect(await openSessions(page)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('E12 Abend: Training abends vorgewählt, nur der Booster', async ({ page }) => {
    const errors = await openApp(page, { clock: '2026-11-04T18:00:00+01:00' });
    await openTraining(page);
    await quick(page).click();
    await expect(sheet(page).locator('.chips button[data-pre-pkg="Training abends"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(checks(page)).toHaveCount(1);
    await expect(sheet(page).locator('label.cb', { hasText: 'Booster' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('E13 Adhärenz und Raster: Trainingspakete ohne Dokument zählen nicht', async ({ page }) => {
    const errors = await openApp(page);
    const items = await page.evaluate(async () => (await (await BL.store('')).collection('sp_items').get()).docs.map((d) => Object.assign({ id: d.id }, d.data())));
    const zeitIn = (i, z) => (i.einnahmezeit || []).includes(z);
    const aktiv = items.filter((i) => i.status === 'aktiv');
    const morgens = aktiv.filter((i) => zeitIn(i, 'Morgens'));
    const map = {}; morgens.forEach((i) => { map[i.id] = true; });
    await putDoc(page, 'sp_log/2026-11-03_morgens', log('2026-11-03', 'Morgens', map));
    const a = await page.evaluate(async () => {
      const s = await BL.store('');
      const it = (await s.collection('sp_items').get()).docs.map((d) => Object.assign({ id: d.id }, d.data()));
      const lg = (await s.collection('sp_log').get()).docs.map((d) => d.data());
      return BL.intake.calcAdherence(it, lg, 7);
    });
    /* geplant: Morgens (Dokument) plus Sleep (ohne Dokument, zählt als nicht genommen); Pre-/Post-Workout und Trainingszeiten ohne Dokument zählen nicht */
    const sleep = aktiv.filter((i) => zeitIn(i, 'Sleep')).length;
    expect(a).toMatchObject({ geplant: morgens.length + sleep, genommen: morgens.length });
    expect(aktiv.some((i) => zeitIn(i, 'Pre-Workout') || zeitIn(i, 'Training morgens'))).toBe(true);
    const g = await page.evaluate(() => BL.toolsWrite.tool('get_intake').execute({ days: 7 }));
    expect(g.adhaerenz_7t).toBe(a.prozent);
    await go(page, 'supplements');
    const root = page.locator('#host-sp');
    await expect(root.locator('.paket').first()).toBeVisible();
    await root.locator('#heuteVerlaufT').click();
    const rows = root.locator('#heuteGrid .gr');
    await expect.poll(() => rows.count()).toBeGreaterThan(1);
    const pre = rows.filter({ hasText: 'Pre-Workout' });
    await expect(pre.locator('.gx')).not.toHaveCount(0);
    await expect(pre.locator('.gx.nichts')).toHaveCount(0);
    await expect(pre.locator('.gx.leer').first()).toBeAttached();
    const sl = rows.filter({ hasText: 'Sleep' });
    await expect(sl.locator('.gx.nichts').first()).toBeAttached();        /* Standardpaket ohne Dokument: gestern rot, im Gegensatz zum Trainingspaket */
    await root.locator('[data-adh-info]').click();
    await expect(root.locator('.sheet')).toContainText('Trainingspakete (Pre-/Post-Workout');
    expect(errors).toEqual([]);
  });

  test('E14 Schließen startet nichts; bei offener Einheit kommt keine zweite Frage', async ({ page }) => {
    const errors = await openApp(page);
    await openTraining(page, 'train');
    await tl(page).locator('#b-start').click();
    await expect(sheet(page)).toBeVisible();
    await sheet(page).locator('button[data-close]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await openSessions(page)).toBe(0);
    expect(await dbDoc(page, 'sp_log/' + TODAY + '_training_morgens')).toBeNull();
    await tl(page).locator('#b-start').click();
    await sheet(page).locator('[data-pre-skip]').click();
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
    await expect(sheet(page)).toHaveCount(0);
    expect(await openSessions(page)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('E15 Heute-Zeile und Snapshot: Trainingspaket ohne Eintrag ist nicht offen, mit Eintrag schon', async ({ page }) => {
    const errors = await openApp(page);
    const snap = () => page.evaluate(() => BL.snapshot.compute().then((d) => d.supplements.heute));
    const h = await snap();
    expect(h['Training morgens']).toBeNull(); expect(h['Training abends']).toBeNull(); expect(h['Pre-Workout']).toBeNull();
    await go(page, 'uebersicht');
    const row = page.locator('#host-ov [data-ext="einnahme"]');
    await page.waitForTimeout(800);
    if (await row.count()) await expect(row).not.toContainText('Training');   /* kein Chip für das Trainingspaket ohne Eintrag */
    await putDoc(page, 'sp_log/' + TODAY + '_training_morgens', log(TODAY, 'Training morgens', { booster: true, koffein_kapsel: false }));
    expect((await snap())['Training morgens']).toBe(false);
    await expect(row).toContainText('Training morgens', { timeout: 10000 });
    await putDoc(page, 'sp_log/' + TODAY + '_training_morgens', log(TODAY, 'Training morgens', { booster: true, koffein_kapsel: true }));
    expect((await snap())['Training morgens']).toBe(true);
    expect(errors).toEqual([]);
  });

  test('E16 Doppeltipp (Abnahme): genau eine Einheit, auch wenn das Lesen dauert (Artifact: db-Aufrufe über das Netz)', async ({ page }) => {
    const errors = await openApp(page);
    await page.clock.setSystemTime(new Date('2026-11-04T12:00:00+01:00'));   /* Uhr läuft: jede Einheit bekommt eine eigene ID (feste Zeit würde Dubletten im Speicher zusammenlegen) */
    const open = async () => (await page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.map((d) => d.data()).filter((x) => x && !x.finished && !x.quick).length; }));
    /* schneller Speicher: das Sheet steht nach wenigen ms, der zweite Tipp landet auf seinem Hintergrund und schließt es nicht; „Schließen“ wirkt weiter */
    await openTraining(page);
    await quick(page).dblclick();
    await settle(page, 600);
    await expect(sheet(page)).toHaveCount(1);
    expect(await open()).toBe(0);
    await sheet(page).locator('button[data-close]').click();
    await expect(sheet(page)).toHaveCount(0);
    await quick(page).click();
    await expect(sheet(page)).toHaveCount(1);
    await settle(page, 700);
    await tl(page).locator('#sheet .sheet-bg').click({ position: { x: 10, y: 10 } });   /* Hintergrund später angetippt: schließt wie bisher */
    await expect(sheet(page)).toHaveCount(0);
    expect(await open()).toBe(0);
    /* langsamer Speicher: Lesen und Schreiben brauchen je 300 ms, der zweite Tipp fällt hinein */
    await page.evaluate(() => {
      const o = BL.intake.preTraining, w = BL.intake.log, slow = () => new Promise((r) => setTimeout(r, 300));
      BL.intake.preTraining = async (n) => { await slow(); return o(n); };
      BL.intake.log = async (x) => { await slow(); return w(x); };
    });
    /* Paket schon vollständig: kein Sheet, der zweite Tipp legt keine zweite Einheit an */
    await putDoc(page, 'sp_log/' + TODAY + '_training_morgens', log(TODAY, 'Training morgens', { booster: true, koffein_kapsel: true }));
    await openTraining(page, 'train');
    await tl(page).locator('#b-start').dblclick();
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
    await settle(page, 1000);
    expect(await open()).toBe(1);
    await discard(page);
    /* mit Sheet: Doppeltipp auf Schnellstart zeigt ein Sheet; „Speichern und starten“ startet einmal, danach kein zweites Sheet */
    await putDoc(page, 'sp_log/' + TODAY + '_training_morgens', log(TODAY, 'Training morgens', { booster: true, koffein_kapsel: false }));
    await openTraining(page, 'home');
    await quick(page).dblclick();
    await expect(sheet(page)).toHaveCount(1);
    await sheet(page).locator('[data-pre-save]').click();
    await quick(page).click({ timeout: 2000 }).catch(() => {});   /* zweiter Tipp auf „Starten“, während gespeichert wird */
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
    await settle(page, 1000);
    await expect(sheet(page)).toHaveCount(0);
    expect(await open()).toBe(1);
    expect(errors).toEqual([]);
  });

  test('E17 Speicher hängt: Lesen nach 2,5 s ohne Frage, Schreiben nach 3 s, die Einheit startet trotzdem genau einmal', async ({ page }) => {
    const errors = await openApp(page);
    await page.clock.setSystemTime(new Date('2026-11-04T12:00:00+01:00'));
    await openTraining(page, 'train');
    /* Lesen hängt: kein Sheet, Start nach höchstens ca. 2,5 s */
    await page.evaluate(() => { window.__o = BL.intake.preTraining; BL.intake.preTraining = () => new Promise(() => {}); });
    await tl(page).locator('#b-start').click();
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 6000 });
    await expect(sheet(page)).toHaveCount(0);
    expect(await openSessions(page)).toBe(1);
    await discard(page);
    /* Lesen normal, Schreiben hängt: Sheet, „Speichern und starten“, Start nach höchstens ca. 3 s */
    await page.evaluate(() => { BL.intake.preTraining = window.__o; BL.intake.log = () => new Promise(() => {}); });
    await tl(page).locator('#b-start').click();
    await expect(sheet(page)).toHaveCount(1);
    await sheet(page).locator('[data-pre-save]').click();
    await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 7000 });
    expect(await openSessions(page)).toBe(1);
    expect(errors).toEqual([]);
  });
});
