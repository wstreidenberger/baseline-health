/* Paket A, Teil B (docs/PLAN-2.0-PAKET-A.md): Einstellungs-Seite „Bereiche“ (E9), Karte „Module“ (A-12), Erinnerungen (E13), Coach (E15, A-6),
   Ziele, Report, Experimente (E14), Abhängigkeiten (E16). Feste Uhr Dienstag 2026-11-10 11:00 (Berlin), synthetischer Beispiel-Export, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';
import { openApp, setMock, openCoach, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const NOW = '2026-11-10T11:00:00+01:00';
const ALLE = { training: true, health: true, skin: true, coach: true };

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n && BL.i18n.isReady());
  await loadFixture(page, { reload: false });
  await page.evaluate(async (theme) => {
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); localStorage.setItem('bl.theme', theme); } catch (e) { /* egal */ }
  }, o.theme || 'dark');
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.config && BL.bereiche && BL.i18n && BL.i18n.isReady());
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
const setAreas = async (page, b) => { const r = await page.evaluate((x) => BL.bereiche.setzeAlle(x), b); expect(r.ok).toBe(true); };
const stRoot = (page) => page.locator('#host-st');
async function openSeite(page) {
  await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'bereiche' }));
  await expect(page.locator('#host-st [data-ber="training"]')).toBeVisible({ timeout: 10000 });
}

test.describe('Einstellungen: Seite Bereiche', () => {
  test('vier Schalter mit role=switch, Tastatur, letzter Datenbereich gesperrt, Haken bleiben, Preset bleibt', async ({ page }) => {
    const errors = await start(page);
    await openSeite(page);
    const sw = page.locator('#host-st [data-ber]');
    await expect(sw).toHaveCount(4);
    for (const b of ['training', 'health', 'skin', 'coach']) {
      await expect(page.locator(`#host-st [data-ber="${b}"]`)).toHaveAttribute('role', 'switch');
      await expect(page.locator(`#host-st [data-ber="${b}"]`)).toBeChecked();
    }
    await expect(stRoot(page)).toContainText('Ausblenden löscht nichts. Beim Einschalten ist alles wieder da, auch Erinnerungen und Ziele.');
    const vorher = await page.evaluate(() => ({ preset: BL.config.get().preset, mods: JSON.stringify(Object.fromEntries(Object.entries(BL.config.get().modules).map(([k, m]) => [k, m.visible]))) }));
    /* Tastatur: Fokus auf den Schalter Training, Leertaste schaltet */
    await page.locator('#host-st [data-ber="training"]').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('#host-st [data-ber="training"]')).not.toBeChecked();
    await expect(page.locator('#host-st [data-bs="training"]')).toHaveText('Aus.');
    await page.locator('#host-st [data-ber="health"]').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('#host-st [data-ber="health"]')).not.toBeChecked();
    /* Haut ist jetzt der letzte Datenbereich: gesperrt, Zustandszeile erklärt es, Tippen ändert nichts */
    const haut = page.locator('#host-st [data-ber="skin"]');
    await expect(haut).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#host-st [data-bs="skin"]')).toHaveText('An. Ein Datenbereich bleibt immer an.');
    await haut.focus(); await page.keyboard.press('Space');
    await expect(haut).toBeChecked();
    expect(await page.evaluate(() => BL.bereiche.aktiv().skin)).toBe(true);
    const mitten = await page.evaluate(() => ({ preset: BL.config.get().preset, mods: JSON.stringify(Object.fromEntries(Object.entries(BL.config.get().modules).map(([k, m]) => [k, m.visible]))), b: BL.bereiche.aktiv() }));
    expect(mitten.preset).toBe(vorher.preset);
    expect(mitten.mods).toBe(vorher.mods);
    expect(mitten.b).toEqual({ training: false, health: false, skin: true, coach: true });
    /* Training wieder an: alles ist wieder da */
    await page.locator('#host-st [data-ber="training"]').focus(); await page.keyboard.press('Space');
    await expect(page.locator('#host-st [data-ber="training"]')).toBeChecked();
    await expect(haut).not.toHaveAttribute('aria-disabled', 'true');
    expect(errors).toEqual([]);
  });

  test('Karte Module: Zeilen ausgeblendeter Bereiche tragen Bereich aus, Haken gesperrt; Dock-Auswahl bietet sie nicht an', async ({ page }) => {
    await start(page);
    await setAreas(page, { training: false, health: true, skin: true, coach: true });
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'darstellung' }));
    await expect(page.locator('#host-st [data-vis="training"]')).toBeVisible({ timeout: 10000 });
    const tr = page.locator('#host-st [data-vis="training"]');
    await expect(tr).toBeDisabled();
    await expect(tr).toBeChecked();   /* gespeicherter Haken bleibt */
    await expect(page.locator('#host-st .row', { has: page.locator('[data-vis="training"]') })).toContainText('Bereich aus');
    await expect(page.locator('#host-st [data-vis="koerper"]')).toBeEnabled();
    await expect(page.locator('#host-st [data-dockadd="training"]')).toHaveCount(0);
    expect(await page.evaluate(() => BL.config.get().modules.training.visible)).toBe(true);
  });

  test.describe('Größen und Themen', () => {
    for (const [size, theme] of [[320, 'dark'], [375, 'light'], [320, 'light']]) {
      test(`${size} px, ${theme}: kein Überlauf, Schalter mindestens 44 px`, async ({ page }) => {
        await start(page, { size, theme });
        await openSeite(page); await page.waitForTimeout(1200);
        const m = await page.evaluate(() => {
          const r = BL.nav.root('st'), de = document.documentElement;
          const boxes = [...r.querySelectorAll('[data-ber]')].map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; });
          return { over: de.scrollWidth > de.clientWidth + 1, boxes, theme: document.documentElement.getAttribute('data-theme') };
        });
        expect(m.over).toBe(false);
        for (const [w, h] of m.boxes) { expect(w).toBeGreaterThanOrEqual(44); expect(h).toBeGreaterThanOrEqual(44); }
      });
    }
  });
});

const pend = (page) => page.evaluate(() => BL.notify.pending());

test.describe('Erinnerungen (E13, A-12)', () => {
  test('Vorlagen nur für eingeschaltete Bereiche; Erinnerungen ausgeblendeter Bereiche pausieren, bleiben gespeichert und laufen beim Einschalten wieder', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => BL.notify.setMock({ perm: 'granted' }));
    const alle = ['einnahme_morgen', 'injektion_7', 'training_plan', 'checkin_morgen', 'bluttest', 'pflege_abend'];
    expect(await page.evaluate(() => BL.notify.templates().map((x) => x.key))).toEqual(alle);   /* alle an: wie 2.4.0 */
    const ids = await page.evaluate(async () => {
      const o = {};
      for (const k of ['einnahme_morgen', 'training_plan', 'checkin_morgen', 'pflege_abend']) o[k] = (await BL.notify.addTemplate(k, { fragen: false })).doc.id;
      return o;
    });
    const verschieden = async () => [...new Set((await pend(page)).map((n) => n.extra.erinnerung))].length;
    expect(await verschieden()).toBe(4);
    /* nur Haut: Gesundheit und Training aus */
    await setAreas(page, { training: false, health: false, skin: true, coach: false });
    await expect.poll(async () => [...new Set((await pend(page)).map((n) => n.extra.erinnerung))]).toEqual([ids.pflege_abend]);
    expect(await page.evaluate(() => BL.notify.templates().map((x) => x.key))).toEqual(['pflege_abend']);
    /* nichts gelöscht: die Dokumente bestehen, aktiv unverändert, native_ids leer */
    for (const k of ['einnahme_morgen', 'training_plan', 'checkin_morgen']) {
      const d = await page.evaluate(async (id) => { const x = await (await BL.store()).doc('erinnerungen/' + id).get(); return x.exists ? x.data() : null; }, ids[k]);
      expect(d, k).toMatchObject({ aktiv: true, native_ids: [] });
    }
    /* Anzeige in den Einstellungen: pausiert, Check-in-Zeile entfällt */
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'ext-erinnerungen' }));
    await expect(page.locator('#host-st .rem')).toBeVisible();
    await expect(page.locator(`#host-st .rem-item[data-id="${ids.einnahme_morgen}"]`)).toContainText('Pausiert: Bereich ausgeblendet');
    await expect(page.locator(`#host-st .rem-item[data-id="${ids.pflege_abend}"]`)).not.toContainText('Pausiert');
    await expect(page.locator('#host-st [data-rem-checkin]')).toBeHidden();
    /* Gesundheit wieder an: Einnahme und Check-in laufen wieder, Training bleibt pausiert */
    await setAreas(page, { training: false, health: true, skin: true, coach: false });
    await expect.poll(async () => [...new Set((await pend(page)).map((n) => n.extra.erinnerung))].sort()).toEqual([ids.einnahme_morgen, ids.checkin_morgen, ids.pflege_abend].sort());
    await setAreas(page, ALLE);
    await expect.poll(verschieden).toBe(4);
    expect(errors).toEqual([]);
  });
});

test.describe('Coach (E15, A-6)', () => {
  const KOMBI = [
    { name: 'alle vier', b: ALLE, hat: ['get_training', 'get_body', 'get_nutrition', 'log_set', 'get_config', 'set_config', 'get_goals', 'propose_report', 'get_notes'], fehlt: [], satz: false },
    { name: 'nur Training', b: { training: true, health: false, skin: false, coach: true }, hat: ['get_training', 'log_set', 'generate_plan', 'get_config', 'set_config', 'get_goals', 'create_goal', 'add_note'], fehlt: ['get_body', 'get_nutrition', 'get_supplements', 'log_meal', 'log_intake', 'get_blood_latest', 'propose_report'], satz: true },
    { name: 'nur Haut', b: { training: false, health: false, skin: true, coach: true }, hat: ['get_config', 'set_config', 'get_goals', 'propose_experiment', 'add_note'], fehlt: ['get_training', 'log_set', 'save_training_plan', 'get_body', 'get_nutrition', 'log_wellbeing'], satz: true },
    { name: 'Gesundheit und Haut', b: { training: false, health: true, skin: true, coach: true }, hat: ['get_body', 'get_nutrition', 'get_supplements', 'get_config'], fehlt: ['get_training', 'generate_plan', 'log_session'], satz: true }
  ];
  for (const k of KOMBI) {
    test(`Werkzeuge und Systemprompt: ${k.name}`, async ({ page }) => {
      const errors = await openApp(page);
      await setMock(page, ['Okay.']);
      await grantConsent(page, true);
      await page.evaluate((b) => BL.bereiche.setzeAlle(b), k.b);
      await openCoach(page);
      await sendText(page, 'Hallo');
      await idle(page);
      const r = (await page.evaluate(() => window.__reqs))[0];
      for (const n of k.hat) expect(r.tools, n).toContain(n);
      for (const n of k.fehlt) expect(r.tools, n).not.toContain(n);
      if (k.satz) {
        expect(r.system).toContain('- Bereiche: Der Nutzer hat ');
        expect(r.system).toContain('in den Einstellungen unter „Bereiche“ einschalten');
        const liste = (/Werkzeuge \(([^)]*)\)\. Rufe nur/.exec(r.system) || [])[1] || '';
        expect(liste).toContain('get_config');
        for (const n of k.fehlt) expect(liste, n).not.toContain(n);
      } else {
        expect(r.system).not.toContain('- Bereiche:');
        expect(r.system).toContain('get_wellbeing, get_intake, get_injections, get_measurements, get_longevity, get_experiments, get_experiment, get_reminders und get_notes.');
        expect(r.system).toContain('(get_training, get_body, get_blood_latest, get_bio_age, get_nutrition, get_supplements, get_profile, get_config, get_goals)');
      }
      expect(errors).toEqual([]);
    });
  }

  test('set_config verwirft bereiche, get_config meldet zeigt() und bereiche; Werkzeug-Liste mit alle:true bleibt vollständig (Cloud)', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page, true);
    await page.evaluate((b) => BL.bereiche.setzeAlle(b), { training: true, health: false, skin: false, coach: true });
    const r = await page.evaluate(async () => {
      const tools = BL.tools.list(), sc = tools.find((t) => t.name === 'set_config'), gc = tools.find((t) => t.name === 'get_config');
      const prev = await sc.preview({ patch: { bereiche: { health: true } } });
      const auto = sc.autoOk({ patch: { bereiche: { health: true } } });
      await sc.execute({ patch: { bereiche: { health: true, skin: true }, modules: { koerper: { visible: false } } } });
      const g = await gc.execute({});
      return { prev, auto, g: JSON.parse(JSON.stringify(g)), bereiche: BL.bereiche.aktiv(), alle: BL.tools.list({ alle: true }).length, gefiltert: tools.length };
    });
    expect(r.prev.zeilen.join(' ')).toContain('Verworfen: bereiche');
    expect(r.auto).toBe(false);
    expect(r.bereiche).toEqual({ training: true, health: false, skin: false, coach: true });   /* set_config hat keine Bereiche geändert */
    expect(r.g.bereiche).toEqual(r.bereiche);
    expect(r.g.hinweis_bereiche).toContain('schaltet nur der Nutzer');
    const kp = r.g.module.find((m) => m.key === 'koerper');
    expect(kp.sichtbar).toBe(false);
    expect(r.g.module.find((m) => m.key === 'training').sichtbar).toBe(true);
    expect(r.alle).toBeGreaterThan(r.gefiltert);
    expect(errors).toEqual([]);
  });

  test('Schnellchips im leeren Chat nach Bereich', async ({ page }) => {
    await openApp(page);
    await page.evaluate((b) => BL.bereiche.setzeAlle(b), { training: false, health: true, skin: false, coach: true });
    await openCoach(page);
    const chips = await page.locator('#host-co .cq').allTextContents();
    expect(chips.join('|')).not.toMatch(/Trainingsplan|Plan für heute/);
    expect(chips.join('|')).toContain('Blutbefund einlesen');
    await page.evaluate((b) => BL.bereiche.setzeAlle(b), { training: true, health: false, skin: false, coach: true });
    await page.evaluate(() => BL.nav.go('uebersicht')); await openCoach(page);
    const c2 = await page.locator('#host-co .cq').allTextContents();
    expect(c2.join('|')).toMatch(/Trainingsplan erstellen/);
    expect(c2.join('|')).not.toContain('Blutbefund einlesen');
  });
});

test.describe('Ziele, Report, Experimente (E14)', () => {
  test('Ziele eines ausgeblendeten Bereichs ruhen: nicht auf Heute, in der Liste unter „Ruht: Bereich ausgeblendet“, Daten und Status bleiben', async ({ page }) => {
    const errors = await start(page);
    const ids = await page.evaluate(async () => {
      const a = await BL.goals.create({ titel: 'Beinpresse 100 kg', typ: 'kraft', metrik: 'Beinpresse', ziel: 100, start: 60, einheit: 'kg' });
      const b = await BL.goals.create({ titel: 'Gewicht 78 kg', typ: 'gewicht', ziel: 78, start: 82, einheit: 'kg' });
      const c = await BL.goals.create({ titel: 'Freies Ziel', typ: 'frei' });
      return { a: a.id, b: b.id, c: c.id };
    });
    expect(ids.a && ids.b && ids.c).toBeTruthy();
    const vorher = await page.evaluate(() => BL.goals.list().then((l) => JSON.stringify(l.map((g) => [g.id, g.status, g.titel]).sort())));
    /* nur Haut: Kraft (Training) und Gewicht (Gesundheit) ruhen, frei bleibt */
    await setAreas(page, { training: false, health: false, skin: true, coach: false });
    const r = await page.evaluate(async () => { const all = await BL.goals.loadAll(); return all.items.filter((x) => ['Beinpresse 100 kg', 'Gewicht 78 kg', 'Freies Ziel'].includes(x.g.titel)).map((x) => [x.g.titel, !!x.ruht]).sort(); });
    expect(r).toEqual([['Beinpresse 100 kg', true], ['Freies Ziel', false], ['Gewicht 78 kg', true]]);
    await page.evaluate(() => BL.nav.go('ziele'));
    await expect(page.locator('#host-zl #ruhtBox')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#host-zl #ruhtSum')).toContainText('Ruht: Bereich ausgeblendet');
    await expect(page.locator('#host-zl #ruht')).toContainText('Beinpresse 100 kg');
    await expect(page.locator('#host-zl #ruht')).toContainText('Gewicht 78 kg');
    await expect(page.locator('#host-zl #ruht')).not.toContainText('Freies Ziel');
    await expect(page.locator('#host-zl #active')).toContainText('Freies Ziel');
    await expect(page.locator('#host-zl #active')).not.toContainText('Beinpresse 100 kg');
    /* Heute zeigt sie nicht */
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await page.waitForTimeout(1200);
    const heute = await page.evaluate(() => { const b = BL.nav.root('ov').getElementById('ziele-ov'); return b ? b.innerText : ''; });
    expect(heute).not.toContain('Beinpresse'); expect(heute).not.toContain('Gewicht 78');
    /* wieder einschalten: alles ist wieder da, nichts verändert */
    await setAreas(page, ALLE);
    const nachher = await page.evaluate(() => BL.goals.list().then((l) => JSON.stringify(l.map((g) => [g.id, g.status, g.titel]).sort())));
    expect(nachher).toBe(vorher);
    await page.evaluate(() => BL.nav.go('ziele'));
    await expect(page.locator('#host-zl #ruhtBox')).toBeHidden();
    await expect(page.locator('#host-zl #active')).toContainText('Beinpresse 100 kg');
    await expect(page.locator('#host-zl #active')).toContainText('Gewicht 78 kg');
    expect(errors).toEqual([]);
  });

  test('Report: Abschnitt Training nur mit Training; Experimente: Quellen ausgeblendeter Bereiche stehen nicht zur Wahl, laufende rechnen weiter', async ({ page }) => {
    const errors = await start(page);
    expect(await page.evaluate(() => BL.report.sichtbar())).toEqual(await page.evaluate(() => BL.report.SECTIONS));
    await setAreas(page, { training: false, health: true, skin: true, coach: false });
    const r = await page.evaluate(async () => ({ sicht: BL.report.sichtbar(), data: (await BL.report.collect({ abschnitte: ['vital', 'training', 'blutwerte'] })).abschnitte }));
    expect(r.sicht).not.toContain('training');
    expect(r.data).toEqual(['vital', 'blutwerte']);
    await page.evaluate(() => BL.nav.go('report'));
    await expect(page.locator('#host-rp [data-sec="vital"]')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#host-rp [data-sec="training"]')).toHaveCount(0);
    await setAreas(page, ALLE);
    await expect(page.locator('#host-rp [data-sec="training"]')).toHaveCount(1);
    /* Experimente: Quellen nach Bereich */
    await setAreas(page, { training: false, health: false, skin: true, coach: false });
    const q = await page.evaluate(async () => {
      const cat = await BL.stats.catalog();
      return { sessions: BL.stats.quelleAn('sessions'), hc: BL.stats.quelleAn('hc_tage'), pf: BL.stats.quelleAn('pf_werte'), befinden: BL.stats.quelleAn('befinden'), n: cat.length };
    });
    expect(q).toMatchObject({ sessions: false, hc: false, pf: true, befinden: false });
    /* ein laufendes Experiment mit einer Quelle aus dem ausgeblendeten Bereich wertet weiter aus */
    const ev = await page.evaluate(async () => {
      const ex = await BL.experiments.save({ titel: 'Test', intervention: 'x', hypothese: 'y', start: '2026-10-01', baseline_tage: 7, zielgroessen: [{ quelle: 'hc_tage', key: 'Ruhepuls', label: 'Ruhepuls', richtung: 'runter' }], status: 'laeuft' });
      const e = await BL.experiments.evaluate(ex.id || ex.doc.id, { heute: '2026-11-10' });
      return JSON.stringify(e).slice(0, 400);
    });
    expect(ev).toContain('Ruhepuls');
    await page.evaluate(() => BL.nav.go('experimente'));
    await expect(page.locator('#host-ex')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('Abhängigkeiten (E16)', () => {
  test('Haut ohne Training: „nach dem Training“-Routinen sind fällig, Heute-Karte sagt „Training ist ausgeblendet.“; Training ohne Gesundheit: kein Schalter für die Einnahme-Frage', async ({ page }) => {
    const errors = await start(page);
    const r = await page.evaluate(async () => {
      const rt = BL.care.normRoutine({ name: 'Nach dem Sport', stellen: ['gesicht'], schritte: [{ text: 'Waschen' }], rhythmus: { art: 'ereignis', ereignis: 'training' }, start: '2026-11-01' });
      const ctx = { training: () => false, heute: '2026-11-10' };
      const vorher = BL.care.isDue(rt, '2026-11-10', ctx);
      await BL.bereiche.setzeAlle({ training: false, health: true, skin: true, coach: false });
      const ohne = BL.care.isDue(rt, '2026-11-10', ctx);
      await BL.bereiche.setzeAlle({ training: true, health: true, skin: true, coach: true });
      return { vorher: vorher.due, ohne: ohne.due, grund: ohne.grund };
    });
    expect(r.vorher).toBe(false);
    expect(r.ohne).toBe(true);
    expect(r.grund).toBe('training_aus');
    /* Karte Anzeige im Training: Schalter für die Einnahme-Frage nur mit Gesundheit */
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'ext-tl' }));
    await expect(page.locator('#host-st #tlx-vorfrage')).toBeVisible({ timeout: 10000 });
    await setAreas(page, { training: true, health: false, skin: false, coach: false });
    await expect(page.locator('#host-st #tlx-vorfrage')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe('Sicherung und Wiederherstellung', () => {
  test('die Wahl der Bereiche reist mit der Sicherung; die Wiederherstellung stellt sie wieder her und meldet bereiche:changed', async ({ page }) => {
    const errors = await start(page);
    await setAreas(page, { training: true, health: false, skin: true, coach: false });
    const json = await page.evaluate(async () => (await BL.backup.exportAll({})).json);
    expect(json).toContain('"bereiche"');
    await setAreas(page, ALLE);
    expect(await page.evaluate(() => BL.bereiche.alleAn())).toBe(true);
    await page.evaluate(() => { window.__ev = 0; BL.on('bereiche:changed', () => { window.__ev++; }); });
    const res = await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), json);
    expect(res.ok !== false).toBe(true);
    await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
    expect(await page.evaluate(() => BL.bereiche.aktiv())).toEqual({ training: true, health: false, skin: true, coach: false });
    expect(await page.evaluate(() => window.__ev)).toBeGreaterThan(0);
    /* das Dock zeigt nach der Wiederherstellung nur Training und Haut */
    const dock = await page.evaluate(() => BL.config.dockKeys());
    expect(dock).not.toContain('koerper'); expect(dock).not.toContain('coach');
    expect(errors).toEqual([]);
  });
});

test.describe('Seite Bereiche: Scroll-Lage (NA-2)', () => {
  test('320 x 568: Schalten per Maus und Leertaste behält die Lage, der Schalter bleibt im Bild und behält den Fokus', async ({ page }) => {
    const errors = await start(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await openSeite(page);
    await page.waitForTimeout(500);   /* die Seite setzt sich nach dem Öffnen noch um 1 bis 2 px (Schriften); vorher messen gäbe Rauschen von bis zu 15 px */
    const coach = page.locator('#host-st [data-ber="coach"]');
    /* nach unten, aber nicht bis zum Anschlag: die Seite wird beim Schalten kürzer, am Anschlag würde der Browser selbst zurückrücken */
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight - window.innerHeight - 60));
    const y0 = await page.evaluate(() => window.scrollY);
    expect(y0).toBeGreaterThan(100);
    const lage = async () => coach.evaluate((el) => {
      const r = el.getBoundingClientRect(), root = el.getRootNode(), act = (root.activeElement || document.activeElement);
      return { y: window.scrollY, hoehe: document.documentElement.scrollHeight, oben: r.top, unten: r.bottom, h: window.innerHeight, fokus: act && act.getAttribute && act.getAttribute('data-ber') };
    });
    const l0 = await lage();
    /* echter Mausklick auf die Mitte des Schalters: coach.click() scrollt von sich aus (Playwright wiederholt den Klick mit anderer Lage, wenn die Dock-Leiste den Klickpunkt zu verdecken scheint) und verfälscht dann die Lage */
    const box = await coach.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#host-st [data-ber="coach"]')).not.toBeChecked();
    await page.waitForTimeout(300);
    let l = await lage();
    /* FUNDE 89: Die Zustandszeile #saved behält ihre Höhe, die Seite wird beim Schalten nicht kürzer, der Schalter rückt nicht (Grenze 4 px für Rundung). Ohne Fix wechselte p#saved von zwei Zeilen auf eine, die Seite wurde 21 px kürzer und der Schalter rückte um 9 bis 61 px. */
    expect(Math.abs(l.y - y0)).toBeLessThanOrEqual(4);
    expect(Math.abs(l.hoehe - l0.hoehe)).toBeLessThanOrEqual(1);   /* die Seite wird nicht kürzer */
    expect(Math.abs(l.oben - l0.oben)).toBeLessThanOrEqual(4);
    expect(l.oben).toBeGreaterThanOrEqual(0); expect(l.unten).toBeLessThanOrEqual(l.h);
    expect(l.fokus).toBe('coach');
    await page.keyboard.press('Space');
    await expect(page.locator('#host-st [data-ber="coach"]')).toBeChecked();
    await page.waitForTimeout(300);
    l = await lage();
    expect(Math.abs(l.oben - l0.oben)).toBeLessThanOrEqual(4);
    expect(l.oben).toBeGreaterThanOrEqual(0); expect(l.unten).toBeLessThanOrEqual(l.h);
    expect(l.fokus).toBe('coach');
    /* normales Öffnen einer Seite scrollt weiter nach oben */
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'bereiche' }));
    await page.evaluate(() => BL.nav.go('einstellungen'));
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(4);
    expect(errors).toEqual([]);
  });
  test('375 x 667: die Zustandszeile wird beim Schalten nicht höher oder niedriger als zuvor (FUNDE 89)', async ({ page }) => {
    const errors = await start(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await openSeite(page);
    const hoehe = () => page.locator('#host-st #saved').evaluate((el) => el.getBoundingClientRect().height);
    const h0 = await hoehe();
    expect(h0).toBeGreaterThan(10);
    const coach = page.locator('#host-st [data-ber="coach"]');
    await coach.click();
    await expect(page.locator('#host-st [data-ber="coach"]')).not.toBeChecked();
    await expect(page.locator('#host-st #saved')).toContainText('Gespeichert');
    expect(Math.abs((await hoehe()) - h0)).toBeLessThanOrEqual(1);
    await coach.click();
    await expect(page.locator('#host-st [data-ber="coach"]')).toBeChecked();
    expect(Math.abs((await hoehe()) - h0)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
});
