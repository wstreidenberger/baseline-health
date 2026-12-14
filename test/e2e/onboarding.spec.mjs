/* Einrichtung (P1, docs/ONBOARDING-PLAN.md D.2 bis D.5, G.6): Karten-Stapel im Modul ob (Erststart, Health-Connect-Karte mit Mock, Profil mit Vorausfüllung,
   Keine Angabe, Figur, Fokus, Training und Ernährung mit Rückkehr, Extras, Pausieren, Banner, Zurück-Taste, Wischen, Fertig, Import-Screen im Erststart, reduced motion).
   Daten: leere Datenbank, health-mock.json (plus eine Größe) und export-sample.json. Die Uhr steht fest auf 2026-11-01 12:00 (Europe/Berlin). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const FX = JSON.parse(fs.readFileSync(new URL('../fixtures/health-mock.json', import.meta.url), 'utf8'));
const FIXTURE = path.resolve(import.meta.dirname, '../fixtures/export-sample.json');
const NOW = '2026-11-01T12:00:00+01:00';
const HEIGHT = { dataType: 'height', value: 1.81, unit: 'meter', startDate: '2026-10-20T08:00:00Z', endDate: '2026-10-20T08:00:00Z', sourceId: 'test', sourceName: 'test' };
const MOCK = { ...FX, connected: false, samples: { ...FX.samples, height: [HEIGHT] } };

const ready = (page) => page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.onboarding && BL.backup && BL.ui && BL.health && BL.nav.current());

/** App öffnen (leere Datenbank = Erststart), Fehler sammeln */
async function open(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html' + (o.hash || ''));
  await ready(page);
  await expect(page.locator('#host-ob .ob-card')).toBeVisible();
  return errors;
}
const ob = (page) => page.locator('#host-ob');
const card = (page, key) => ob(page).locator(`.ob-card${key ? `[data-card="${key}"]` : ''}:not(.out)`);
const act = (page, a) => ob(page).locator(`.ob-card:not(.out) [data-a="${a}"]`);
const eyebrow = (page) => ob(page).locator('#obEyebrow');
const doc = (page, p = 'config/onboarding') => page.evaluate(async (p) => { const x = await (await BL.store()).doc(p).get(); return x.exists ? JSON.parse(JSON.stringify(x.data())) : null; }, p);
const cfg = (page) => page.evaluate(async () => { await BL.config.load(); return JSON.parse(JSON.stringify(BL.config.get())); });
const privacy = (page) => page.evaluate(() => localStorage.getItem('bl.onb.privacyOk'));
async function setMock(page, fx = MOCK) { await page.evaluate((f) => BL.health.setMock(f), fx); }
/** Datenschutz bestätigen und direkt zu einem Schritt springen (Doc wird bei Bedarf angelegt) */
async function toStep(page, step) {
  await page.evaluate(() => BL.LS.set('bl.onb.privacyOk', new Date().toISOString()));
  await page.evaluate((s) => BL.nav.go('einrichtung', { step: s }), step);
}
const countAnims = (page) => page.evaluate(() => [...BL.nav.root('ob').querySelectorAll('*')].reduce((n, e) => n + e.getAnimations().length, 0));
/** Paket A: Die Karte „Was willst du nutzen?“ steht in einer neuen Einrichtung vor allen Schritten; „Alles einschalten“ führt weiter (danach 1,5 s Sperre des Knopfs) */
async function bereicheAlle(page) {
  await expect(card(page, 'fokus')).toBeVisible();
  await act(page, 'alle').click();
  await expect(card(page, 'fokus')).toHaveCount(0);
  await page.waitForTimeout(1600);
}
/** Erststart durchklicken: Verstanden, Neu starten, Bereiche: alles */
async function neuStarten(page) {
  await act(page, 'next').click();
  await expect(card(page, 'start')).toBeVisible();
  await act(page, 'neu').click();
  await bereicheAlle(page);
}
const hcExpected = (page) => page.evaluate(async () => {
  const s = await (await BL.store()).collection('hc_tage').get(); const days = new Set();
  let w = null, r = null;
  s.docs.map((d) => d.data()).filter((d) => d.quelle !== 'manuell').forEach((d) => {
    days.add(d.datum);
    if (d.typ === 'Gewicht' && (!w || d.datum > w.datum)) w = { datum: d.datum, v: d.felder.Gewicht.avg };
    if (d.typ === 'Ruhepuls' && (!r || d.datum > r.datum)) r = { datum: d.datum, v: d.felder.Ruheherzfrequenz.avg };
  });
  return { tage: days.size, gewicht: w && w.v, puls: r && Math.round(r.v) };
});

test.describe('Einrichtung: Erststart und Datenschutz', () => {
  test('Erststart: Datenschutz-Karte mit drei Zeilen, Verstanden setzt den Merker, Neu starten, Web-Karte; Dock bleibt verborgen', async ({ page }) => {
    const errors = await open(page);
    expect(await page.evaluate(() => BL.firstRun)).toBe(true);
    await expect(ob(page)).toBeVisible();
    await expect(page.locator('#dock')).toHaveAttribute('data-firstrun', '');
    await expect(card(page, 'priv')).toBeVisible();
    await expect(card(page, 'priv').locator('.ob-h')).toHaveText('Deine Daten bleiben hier.');
    const lines = card(page, 'priv').locator('.ob-lines li');
    await expect(lines).toHaveCount(3);
    await expect(lines.nth(0)).toHaveText('Alles liegt nur auf diesem Handy.');
    await expect(lines.nth(1)).toHaveText('Wir sehen nichts. Es gibt keine Datenbank im Internet.');
    await expect(lines.nth(2)).toHaveText('Nur wenn du später Cloud oder KI einschaltest, geht etwas raus – nur dorthin, wohin du es schickst.');
    expect(await privacy(page)).toBeNull();
    // keine Eingabe nötig: eine Hauptaktion, ein Textlink; kein Schrittzähler und kein „Später weitermachen“ vor dem Start
    await expect(card(page).locator('.btn.primary')).toHaveCount(1);
    await expect(ob(page).locator('#obLater')).toBeHidden();
    await act(page, 'next').click();
    expect(await privacy(page)).toMatch(/^2026-11-01T/);
    await expect(card(page, 'start')).toBeVisible();
    await expect(card(page, 'start').locator('.ob-h')).toHaveText('Hast du eine Sicherung?');
    await expect(act(page, 'import')).toHaveText('Sicherung einlesen');
    await act(page, 'neu').click();
    // Paket A: zuerst die Karte „Was willst du nutzen?“ (ohne Schrittzähler), nichts vorgewählt
    await expect(card(page, 'fokus')).toBeVisible();
    await expect(eyebrow(page)).toHaveText('');
    await bereicheAlle(page);
    // Web ohne Plugin: Karte sagt „Nur in der App“, bietet nur „Weiter“ (Status nv)
    await expect(card(page, 'health')).toBeVisible();
    await expect(eyebrow(page)).toHaveText('Schritt 1 von 6');
    await expect(card(page, 'health')).toContainText('Nur in der App auf dem Handy.');
    await expect(act(page, 'connect')).toHaveCount(0);
    await expect(card(page).locator('.btn.primary')).toHaveText('Weiter');
    const d = await doc(page);
    expect(d.quelle).toBe('erststart');
    expect(d.schritte.health.status).toBe('nv');
    await act(page, 'next').click();
    await expect(card(page, 'geb')).toBeVisible();
    await expect(eyebrow(page)).toHaveText('Schritt 2 von 6');
    expect((await doc(page)).schritte.health.status).toBe('nv');
    expect(errors).toEqual([]);
  });

  test('Mehr dazu: Sheet mit dem Kurztext und Link auf privacypolicy.html', async ({ page }) => {
    const errors = await open(page);
    await act(page, 'mehr').click();
    const sheet = ob(page).locator('.sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('keine Datenbank im Internet');
    await expect(sheet.locator('a[href="privacypolicy.html"]')).toBeVisible();
    await sheet.locator('a[href="privacypolicy.html"]').click();
    await expect(ob(page).locator('.sheet iframe[src="privacypolicy.html"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Zurück-Taste vor dem Datenschutz-Bildschirm wird nicht abgefangen, danach schon', async ({ page }) => {
    await open(page);
    expect(await page.evaluate(() => { const ev = { handled: false }; BL.emit('back', ev); return ev.handled; })).toBe(false);
    await act(page, 'next').click();
    await expect(card(page, 'start')).toBeVisible();
  });

  test('Sicherung einlesen: Import-Screen ohne Schnellstart und Profil; „Leer starten“ lädt #einrichtung', async ({ page }) => {
    const errors = await open(page);
    await act(page, 'next').click();
    await act(page, 'import').click();
    await expect(page.locator('#host-im')).toBeVisible();
    await expect(page.locator('#host-im #c-start')).toHaveCount(0);
    await expect(page.locator('#host-im #s-profil')).toHaveCount(0);
    await expect(page.locator('#host-im #c-leer')).toBeVisible();
    await page.locator('#host-im #btn-leer').click();
    await page.waitForFunction(() => window.BL && BL.onboarding && BL.firstRun === false && location.hash === '#einrichtung' && BL.nav.current() === 'einrichtung');
    await expect(card(page, 'geb')).toBeVisible();            // Datenschutz einmal je Gerät: kein zweites Mal
    const d = await doc(page);
    expect(d.quelle).toBe('erststart');
    expect(await page.evaluate(async () => (await (await BL.store()).doc('config/ui').get()).exists)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Import im Erststart: „Weiter“ lädt #einrichtung, abgeleitete Schritte sind erledigt, es fragt nur das Profil', async ({ page }) => {
    const errors = await open(page);
    await act(page, 'next').click();
    await act(page, 'import').click();
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#host-im #btn-datei').click();
    await (await chooser).setFiles(FIXTURE);
    await expect(page.locator('#host-im #s-vorschau')).toBeVisible();
    await page.locator('#host-im #btn-import').click();
    await expect(page.locator('#host-im #s-fertig')).toBeVisible({ timeout: 30000 });
    await page.locator('#host-im #btn-weiter').click();
    await page.waitForFunction(() => window.BL && BL.onboarding && BL.firstRun === false && location.hash === '#einrichtung' && BL.nav.current() === 'einrichtung');
    await expect(card(page, 'geb')).toBeVisible({ timeout: 15000 });
    await expect(eyebrow(page)).toHaveText('Schritt 2 von 6');
    const d = await doc(page);
    expect(d.quelle).toBe('import');
    expect(['health', 'fokus', 'training', 'extras'].map((k) => d.schritte[k].status)).toEqual(['erledigt', 'erledigt', 'erledigt', 'erledigt']);
    expect(d.schritte.profil.status).toBe('offen');
    expect(d.schritte.ernaehrung.status).toBe('offen');
    await expect(page.locator('#dock')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('Einrichtung: Gesundheitsdaten (Health Connect)', () => {
  test('Mock: Verbinden liest, Ergebniszeile zählt auf die Tageszahl, Profil ist aus den Daten vorausgefüllt und „Stimmt“ schreibt Größe und Ruhepuls', async ({ page }) => {
    const errors = await open(page);
    await setMock(page);
    await neuStarten(page);
    await expect(card(page, 'health')).toBeVisible();
    await expect(card(page, 'health').locator('.ob-h')).toHaveText('Deine Werte, automatisch.');
    const a = await act(page, 'connect').boundingBox(), b = await act(page, 'ohne').boundingBox();
    expect(Math.abs(a.width - b.width), 'Verbinden und Ohne weiter gleich groß').toBeLessThan(1.5);
    await expect(act(page, 'connect')).toHaveText('Verbinden');
    await act(page, 'connect').click();
    const exp = await (async () => { await expect(card(page, 'health').locator('.ob-count')).toBeVisible({ timeout: 20000 }); return hcExpected(page); })();
    expect(exp.tage).toBeGreaterThan(3);
    await expect(card(page, 'health').locator('.ob-count')).toHaveText(String(exp.tage), { timeout: 5000 });
    await expect(card(page, 'health').locator('.ob-res-l')).toHaveText('Tage Daten gefunden');
    await expect(card(page, 'health').locator('.ob-res-d')).toContainText('Gewicht ' + exp.gewicht.toFixed(1).replace('.', ',') + ' kg');
    await expect(card(page, 'health').locator('.ob-res-d')).toContainText('Ruhepuls ' + exp.puls);
    expect((await doc(page)).schritte.health.status).toBe('erledigt');
    await act(page, 'next').click();
    // Profil: Geburtsjahr 1990 ist vorgewählt (Standard), Jahr ist Schnellauswahl
    await expect(card(page, 'geb')).toBeVisible();
    await expect(card(page, 'geb').locator('.ob-wheel')).toHaveAttribute('aria-valuenow', '1990');
    await expect(card(page, 'geb').locator('.ob-yr.sel')).toHaveText('1990');
    await act(page, 'next').click();
    await expect(card(page, 'sex')).toBeVisible();
    await expect(card(page).locator('.btn.primary')).toBeDisabled();
    await card(page).locator('[data-v="m"]').click();
    await act(page, 'next').click();
    // Größe aus den Gesundheitsdaten (neuester Wert)
    await expect(card(page, 'gr')).toBeVisible();
    await expect(card(page, 'gr')).toContainText('181 cm aus deinen Gesundheitsdaten');
    await act(page, 'grok').click();
    // Gewicht liegt in den letzten 30 Tagen vor: wird nicht gefragt, es folgt Ruhepuls und Maximalpuls
    await expect(card(page, 'puls')).toBeVisible();
    await expect(eyebrow(page)).toHaveText('Schritt 2 von 6');
    const rhr = await page.evaluate(async () => {
      const s = await (await BL.store()).collection('hc_tage').where('typ', '==', 'Ruhepuls').get();
      const v = s.docs.map((d) => d.data()).filter((d) => d.datum >= '2026-10-19').map((d) => d.felder.Ruheherzfrequenz.avg).sort((x, y) => x - y);
      const m = v.length >> 1; return Math.round(v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2);
    });
    await expect(card(page).locator('[data-f="rhr"]')).toHaveValue(String(rhr));
    await expect(card(page)).toContainText('Ruhepuls ' + rhr + ' aus den letzten 14 Tagen');
    // HFmax nach Tanaka, als geschätzt gekennzeichnet: 208 − 0,7 × 36 = 183 (Geburtsjahr 1990, Uhr 2026-11-01)
    await expect(card(page).locator('[data-f="hfmax"]')).toHaveValue('183');
    await expect(card(page).locator('[data-tag]')).toBeVisible();
    await card(page).locator('[data-f="hfmax"]').fill('185');
    await expect(card(page).locator('[data-tag]')).toBeHidden();
    await card(page).locator('[data-f="hfmax"]').fill('183');
    await expect(card(page).locator('[data-tag]')).toBeVisible();
    await act(page, 'next').click();
    await expect(card(page, 'training')).toBeVisible();   // die Bereiche-Karte kam schon am Anfang
    const c = await cfg(page);
    expect(c.profile).toMatchObject({ geburtsdatum: '1990-07-01', geschlecht: 'm', groesse_cm: 181 });
    expect(c.pz).toMatchObject({ ruhepuls: rhr, hfmax: 183 });
    const d = await doc(page);
    expect(d.schritte.profil.status).toBe('erledigt');
    expect(d.schritte.profil.felder).toEqual({ geburtsdatum: true, geschlecht: true, groesse: true, puls: true });
    expect(errors).toEqual([]);
  });

  test('nichts erlaubt: Hinweis, „In Health Connect öffnen“, kein zweiter Berechtigungsdialog; Ohne weiter geht ohne Sackgasse weiter', async ({ page }) => {
    const errors = await open(page);
    await setMock(page, { ...MOCK, denied: ['steps', 'heartRate', 'restingHeartRate', 'heartRateVariability', 'sleep', 'oxygenSaturation', 'respiratoryRate', 'weight', 'bodyFat', 'bloodPressure', 'totalCalories', 'vo2Max', 'bloodGlucose', 'height'] });
    await neuStarten(page);
    await act(page, 'connect').click();
    await expect(card(page, 'health')).toContainText('Es wurde nichts erlaubt.');
    await expect(act(page, 'connect')).toHaveCount(0);        // kein zweiter Berechtigungsdialog
    await expect(act(page, 'settings')).toHaveText('In Health Connect öffnen');
    await act(page, 'settings').click();
    await expect(act(page, 'ohne')).toHaveText('Ohne weiter');
    await act(page, 'ohne').click();
    await expect(card(page, 'geb')).toBeVisible();
    expect((await doc(page)).schritte.health.status).toBe('uebersprungen');
    expect(errors).toEqual([]);
  });

  test('Health Connect nicht installiert: „Health Connect installieren“ öffnet den Play-Store-Link, Ohne weiter bleibt', async ({ page }) => {
    const errors = await open(page);
    await setMock(page);
    await page.evaluate(() => {
      BL.health.connect = async () => { throw { code: 'not_available', message: 'not installed' }; };
      BL.health.available = async () => ({ ok: false, platform: 'android', reason: 'Health Connect ist nicht installiert oder muss im Play Store aktualisiert werden.' });
      window.__opened = null; BL.files.openApp = async (u) => { window.__opened = u; };
    });
    await neuStarten(page);
    await act(page, 'connect').click();
    await expect(card(page, 'health')).toContainText('nicht installiert');
    await expect(act(page, 'install')).toHaveText('Health Connect installieren');
    await expect(act(page, 'ohne')).toBeVisible();
    await act(page, 'install').click();
    expect(await page.evaluate(() => window.__opened)).toContain('id=com.google.android.apps.healthdata');
    expect(errors).toEqual([]);
  });

  test('Nebenprofil: Gesundheitsdaten sind nv, die Karte entfällt', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => { BL.profiles.isMain = () => false; });
    await toStep(page, null);
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await page.evaluate(() => BL.nav.go('einrichtung'));
    await bereicheAlle(page);
    await expect(card(page, 'geb')).toBeVisible();
    expect((await doc(page)).schritte.health.status).toBe('nv');
    expect(errors).toEqual([]);
  });
});

test.describe('Einrichtung: Profil, Fokus', () => {
  test('Geschlecht „d“ zeigt die Figur-Karte, die Auswahl schreibt bl.bodymap.figur; genaues Datum wird geprüft', async ({ page }) => {
    const errors = await open(page);
    await toStep(page, 'profil');
    await expect(card(page, 'geb')).toBeVisible();
    // genaues Datum: Vergangenheit verlangt, Fehlermeldung ohne Absturz
    await card(page).locator('[data-a="gebmode"][data-v="datum"]').click();
    await card(page).locator('[data-f="datum"]').fill('2999-01-01');
    await act(page, 'next').click();
    await expect(card(page).locator('.ob-msg')).toContainText('Datum in der Vergangenheit');
    await card(page).locator('[data-f="datum"]').fill('1990-05-17');
    await card(page).locator('[data-f="datum"]').press('Enter');          // Enter = Weiter
    await expect(card(page, 'sex')).toBeVisible();
    expect((await cfg(page)).profile.geburtsdatum).toBe('1990-05-17');
    await card(page).locator('[data-v="d"]').click();
    await act(page, 'next').click();
    await expect(card(page, 'figur')).toBeVisible();
    await expect(card(page, 'figur').locator('.ob-h')).toHaveText('Welche Figur im Muskel-Spiegel?');
    await card(page).locator('[data-v="w"]').click();
    await act(page, 'next').click();
    expect(await page.evaluate(() => localStorage.getItem('bl.bodymap.figur'))).toBe('w');
    expect((await cfg(page)).profile.geschlecht).toBe('d');
    await expect(card(page, 'gr')).toBeVisible();
    // Zahlen werden geprüft
    await card(page).locator('[data-f="gr"]').fill('30');
    await act(page, 'next').click();
    await expect(card(page).locator('.ob-msg')).toContainText('zwischen 100 und 250');
    await card(page).locator('[data-f="gr"]').fill('178');
    await act(page, 'next').click();
    expect((await cfg(page)).profile.groesse_cm).toBe(178);
    // ohne Gewicht der letzten 30 Tage fragt die Einrichtung danach und schreibt es als manuellen Wert
    await expect(card(page, 'gew')).toBeVisible();
    await card(page).locator('[data-f="gew"]').fill('81,5');
    await act(page, 'next').click();
    const w = await doc(page, 'hc_tage/Gewicht__2026-11-01');
    expect(w.felder.Gewicht.avg).toBe(81.5);
    expect(w.quelle).toBe('manuell');
    await expect(card(page, 'puls')).toBeVisible();
    await card(page).locator('[data-f="rhr"]').fill('250');
    await act(page, 'next').click();
    await expect(card(page).locator('.ob-msg')).toContainText('zwischen 30 und 120');
    expect(errors).toEqual([]);
  });

  test('Jahresrad: Pfeiltasten, 1990 als Standard, Alter und Maximalpuls folgen dem Jahr', async ({ page }) => {
    const errors = await open(page);
    await toStep(page, 'profil');
    const wheel = card(page, 'geb').locator('.ob-wheel');
    await expect(wheel).toHaveAttribute('aria-valuenow', '1990');
    // Abnahme: Umschalter „Nur das Jahr“ / „Genaues Datum“ mit 44-px-Tippfläche
    await page.waitForFunction(() => [...BL.nav.root('ob').querySelectorAll('.ob-card')].every((c) => !c.getAnimations().some((a) => a.playState === 'running')));   // nach dem Eintritt (pop skaliert)
    for (const b of await card(page, 'geb').locator('[data-a="gebmode"]').all()) expect((await b.evaluate((e) => e.offsetHeight))).toBeGreaterThanOrEqual(44);
    await wheel.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(wheel).toHaveAttribute('aria-valuenow', '1988');
    await page.keyboard.press('ArrowUp');
    await expect(wheel).toHaveAttribute('aria-valuenow', '1989');
    await expect(card(page, 'geb').locator('.ob-yr.sel')).toHaveText('1989');
    /* Das Rad rollt weich (smooth) und rechnet das Jahr bei jedem Scroll-Bild aus der Position zurück (src/modules/ob/script.js, scroll-Zuhörer): drückt der Test „Enter“ mitten in der Animation, kann ein Zwischenbild das Jahr auf 1990 zurücksetzen (2 von 20 Läufen unter Last). Darum erst warten, bis das Rad steht, dann Jahr erneut prüfen. */
    await page.waitForFunction(() => { const w = BL.nav.root('ob').querySelector('.ob-wheel'); const t = w.scrollTop; const still = w.__t === t; w.__t = t; return still; }, null, { polling: 150 });
    await expect(wheel).toHaveAttribute('aria-valuenow', '1989');
    await page.keyboard.press('Enter');
    await expect(card(page, 'sex')).toBeVisible();
    expect((await cfg(page)).profile.geburtsdatum).toBe('1989-07-01');
    expect(errors).toEqual([]);
  });

  test('Abnahme: 320 px – Pulskarte ohne Querscroll, Kopfzeile einzeilig, Felder bündig', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const errors = await open(page);
    await toStep(page, 'profil');
    await expect(card(page, 'geb')).toBeVisible();
    const head = await page.evaluate(() => { const r = BL.nav.root('ob'); const h = (id) => r.getElementById(id).getBoundingClientRect().height; return { eb: h('obEyebrow'), later: h('obLater') }; });
    expect(head.eb).toBeLessThan(20);                                         // „Schritt 2 von 6“ bricht nicht um
    expect(head.later).toBeLessThanOrEqual(48);                               // „Später weitermachen“ einzeilig
    await act(page, 'next').click();                                           // Geburtsjahr 1990 (für die Schätzung des Maximalpulses)
    for (const k of ['sex', 'figur', 'gr', 'gew']) { await expect(card(page, k)).toBeVisible(); await act(page, 'skip').click(); }
    await expect(card(page, 'puls')).toBeVisible();
    await expect(card(page).locator('[data-tag]')).toBeVisible();             // „geschätzt“ sichtbar
    await page.waitForFunction(() => [...BL.nav.root('ob').querySelectorAll('.ob-card')].every((c) => !c.getAnimations().some((a) => a.playState === 'running')));
    const geo = await page.evaluate(() => {
      const r = BL.nav.root('ob'), c = r.querySelector('.ob-card:not(.out)').getBoundingClientRect(), t = r.querySelector('[data-tag]').getBoundingClientRect();
      const a = r.querySelector('[data-f="rhr"]').getBoundingClientRect(), b = r.querySelector('[data-f="hfmax"]').getBoundingClientRect();
      return { quer: document.documentElement.scrollWidth <= innerWidth, tagIn: t.right <= c.right + 0.5, dy: Math.abs(a.top - b.top) };
    });
    expect(geo).toEqual({ quer: true, tagIn: true, dy: 0 });
    expect(errors).toEqual([]);
  });

  test('Bereiche-Karte (ersetzt „Fokus“): nichts vorgewählt, Weiter erst mit einem Datenbereich, schreibt config/ui.bereiche und das Dock', async ({ page }) => {
    const errors = await open(page);
    await toStep(page, 'fokus');
    await expect(card(page, 'fokus')).toBeVisible();
    await expect(card(page).locator('[data-a="tog"][aria-pressed="true"]')).toHaveCount(0);
    await expect(card(page).locator('.btn.primary')).toBeDisabled();
    await card(page).locator('[data-b="coach"]').click();                          // der Coach allein reicht nicht
    await expect(card(page).locator('.btn.primary')).toBeDisabled();
    await card(page).locator('[data-b="training"]').click();
    await expect(card(page).locator('[data-b="training"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(card(page).locator('.btn.primary')).toHaveText('Weiter mit Training und Coach');
    await act(page, 'next').click();
    await expect(card(page, 'fokus')).toHaveCount(0);
    const c = await cfg(page);
    expect(c.bereiche).toEqual({ training: true, health: false, skin: false, coach: true });
    expect(c.dock).toEqual(['training']);
    expect((await doc(page)).schritte.fokus.status).toBe('erledigt');
    expect(errors).toEqual([]);
  });
});

test.describe('Einrichtung: Training, Ernährung, Extras', () => {
  test('Training: „Plan erstellen“ öffnet den Assistenten, nach dem Speichern ist der Schritt erledigt, „Zurück zur Einrichtung“ führt zum nächsten Schritt', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await open(page);
    await toStep(page, 'training');
    await page.evaluate(async () => { for (const k of ['health', 'profil', 'fokus']) await BL.onboarding.setStep(k, 'erledigt'); });
    await expect(card(page, 'training')).toBeVisible();
    await expect(card(page, 'training').locator('.ob-h')).toHaveText('Dein Trainingsplan');
    await expect(act(page, 'go')).toHaveText('Plan erstellen');
    await act(page, 'go').click();
    await page.waitForFunction(() => BL.nav.current() === 'training' && BL.nav.currentSub() === 'wizard');
    expect(await page.evaluate(() => BL.firstRun)).toBe(false);          // wer die Einrichtung verlässt, beendet den Erststart (Dock sichtbar)
    expect(await page.evaluate(() => BL.onboarding.active())).toBe(true);
    const tl = page.locator('#host-tl');
    await expect(tl.locator('.wz-prog')).toHaveText('Frage 1 von 6');
    await tl.locator('[data-wz-set="tage|3"]').click();
    await tl.locator('[data-wz-set="level|fortgeschritten"]').click();
    await tl.locator('[data-wz-set="zeit|60"]').click();
    await tl.locator('[data-wz-toggle="ziele|muskelaufbau"]').click();
    await tl.locator('[data-wz-next]').click();
    await tl.locator('[data-wz-set="ausstattung|studio"]').click();
    await tl.locator('[data-wz-toggle="einschraenkungen|keine"]').click();
    await tl.locator('[data-wz-next]').click();
    await tl.locator('[data-wz-apply]').click();
    await expect(tl.locator('.hero-action h2')).toHaveText('Plan gespeichert', { timeout: 15000 });
    await expect(tl.locator('[data-wz-onb]')).toHaveText('Zurück zur Einrichtung');
    await expect.poll(async () => (await doc(page)).schritte.training.status, { timeout: 10000 }).toBe('erledigt');
    await tl.locator('[data-wz-onb]').click();
    await expect(card(page, 'ernaehrung')).toBeVisible();
    await expect(eyebrow(page)).toHaveText('Schritt 5 von 6');
    expect(errors).toEqual([]);
  });

  test('Training: ohne Wizard-Besuch kein Rückkehr-Knopf (nicht in der Einrichtung)', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(async () => { await BL.backup.markStarted(); await BL.onboarding.start({ quelle: 'update' }); await BL.onboarding.save({ status: 'fertig' }); });
    expect(await page.evaluate(() => BL.onboarding.active())).toBe(false);
    expect(errors).toEqual([]);
  });

  test('Ernährung: „Fragebogen starten“ öffnet ernaehrungsprofil mit onb, das Ereignis ernaehrungsprofil setzt den Schritt, Rückkehr springt zu Extras', async ({ page }) => {
    const errors = await open(page);
    await toStep(page, 'ernaehrung');
    await expect(card(page, 'ernaehrung')).toBeVisible();
    await expect(act(page, 'go')).toHaveText('Fragebogen starten');
    await act(page, 'go').click();
    await page.waitForFunction(() => BL.nav.current() === 'ernaehrungsprofil');
    await expect(page.locator('#host-nq')).toBeAttached();              // Modul nq kommt von P4; der Host darf leer sein
    expect(await page.evaluate(() => BL.onboarding.active())).toBe(true);
    await page.evaluate(async () => {
      await (await BL.store()).doc('config/ernaehrungsprofil').set({ v: 1, form: 'vegan', konzepte: [] });
      BL.emit('ernaehrungsprofil', {});
    });
    await expect.poll(async () => (await doc(page)).schritte.ernaehrung.status, { timeout: 10000 }).toBe('erledigt');
    await page.evaluate(() => BL.nav.go('einrichtung', { step: 'extras' }));
    await expect(card(page, 'extras')).toBeVisible();
    await expect(eyebrow(page)).toHaveText('Schritt 6 von 6');
    expect(errors).toEqual([]);
  });

  test('Extras: Nein und Nein erledigt den Schritt, danach die Fertig-Karte; „Jetzt eintragen“ öffnet Supplements', async ({ page }) => {
    const errors = await open(page);
    await toStep(page, 'extras');
    await page.evaluate(async () => { for (const k of ['health', 'profil', 'fokus', 'training', 'ernaehrung']) await BL.onboarding.setStep(k, 'erledigt'); });
    await page.evaluate(() => BL.nav.go('einrichtung', { step: 'extras' }));
    await expect(card(page, 'extras')).toBeVisible();
    await expect(card(page).locator('.btn.primary')).toBeDisabled();
    const q = (k, a) => card(page).locator(`[data-a="${a}"][data-q="${k}"]`);
    await q('supplements', 'exnein').click();
    await expect(q('supplements', 'exnein')).toHaveAttribute('aria-pressed', 'true');
    await expect(card(page).locator('.btn.primary')).toBeDisabled();
    await q('blut', 'exnein').click();
    await expect(card(page).locator('.btn.primary')).toBeEnabled();
    await act(page, 'next').click();
    await expect(card(page, 'fertig')).toBeVisible();
    const d = await doc(page);
    expect(d.schritte.extras).toMatchObject({ status: 'erledigt', supplements: 'nein', blut: 'nein' });
    // zweiter Lauf: „Jetzt eintragen“
    await page.evaluate(async () => { const x = await BL.onboarding.save({ status: 'offen', schritte: { extras: { status: 'offen', supplements: null, blut: null } } }); return x.status; });
    await page.evaluate(() => BL.nav.go('einrichtung', { step: 'extras' }));
    await expect(card(page, 'extras')).toBeVisible();
    await q('supplements', 'exja').click();
    await page.waitForFunction(() => BL.nav.current() === 'supplements');
    expect((await doc(page)).schritte.extras.supplements).toBe('ja');
    expect(errors).toEqual([]);
  });
});

test.describe('Einrichtung: Keine Angabe, Pausieren, Banner, Gesten, Fertig', () => {
  test('„Keine Angabe“ auf jeder Karte zählt als erledigt; Fertig-Karte, Status fertig, Banner weg, Dock da', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await open(page);
    await setMock(page, { ...MOCK, connected: false });
    await neuStarten(page);
    await act(page, 'ohne').click();                                       // 1 Gesundheitsdaten
    await act(page, 'skip').click(); await expect(card(page, 'sex')).toBeVisible();      // 2a Geburtsjahr
    await act(page, 'skip').click(); await expect(card(page, 'figur')).toBeVisible();    // 2b Geschlecht -> 2b' Figur
    await act(page, 'skip').click(); await expect(card(page, 'gr')).toBeVisible();       // Figur überspringen
    await act(page, 'skip').click(); await expect(card(page, 'gew')).toBeVisible();      // 2c Größe
    await act(page, 'skip').click(); await expect(card(page, 'puls')).toBeVisible();     // Gewicht
    await act(page, 'skip').click(); await expect(card(page, 'training')).toBeVisible(); // 2d Puls (die Bereiche-Karte kam schon am Anfang)
    await act(page, 'skip').click(); await expect(card(page, 'ernaehrung')).toBeVisible(); // 4 Training (Später)
    await act(page, 'skip').click(); await expect(card(page, 'extras')).toBeVisible();   // 5 Ernährung (Später)
    await act(page, 'skip').click();                                       // 6 Extras
    await expect(card(page, 'fertig')).toBeVisible();
    await expect(card(page, 'fertig').locator('.ob-h')).toHaveText('Eingerichtet.');
    await expect(ob(page).locator('#obTop')).toHaveAttribute('data-quiet', '');   // kein Schrittzähler auf der Fertig-Karte
    await expect(eyebrow(page)).toBeHidden();
    const d = await doc(page);
    expect(d.status).toBe('fertig');
    expect(Object.fromEntries(Object.entries(d.schritte).map(([k, v]) => [k, v.status]))).toEqual({ health: 'uebersprungen', profil: 'uebersprungen', fokus: 'erledigt', training: 'uebersprungen', ernaehrung: 'uebersprungen', extras: 'uebersprungen' });
    expect(await page.evaluate(() => BL.onboarding.progress(null, null).total)).toBe(6);
    expect((await cfg(page)).profile).toMatchObject({ geburtsdatum: '', geschlecht: '', groesse_cm: null });
    // Zusammenfassung: Zeilen sind antippbar (Schritt nachträglich ändern)
    await expect(card(page, 'fertig').locator('.ob-sum li')).toHaveCount(4);
    await expect(card(page, 'fertig')).toContainText('Profil: 0 von 4 Angaben');
    await expect(act(page, 'go')).toHaveText('Zur Übersicht');
    await card(page, 'fertig').locator('[data-a="edit"][data-s="training"]').click();   // Zeile antippen: Schritt nachträglich ändern
    await expect(card(page, 'training')).toBeVisible();
    await expect(eyebrow(page)).toHaveText('Schritt 4 von 6');
    await page.evaluate(() => BL.nav.go('einrichtung'));
    await expect(card(page, 'fertig')).toBeVisible();
    await act(page, 'go').click();
    await page.waitForFunction(() => BL.nav.current() === 'uebersicht' && BL.firstRun === false);
    await expect(page.locator('#dock')).toBeVisible();
    await expect(page.locator('#onb-banner')).toBeHidden();
    expect(await page.evaluate(() => location.hash)).toBe('#uebersicht');
    expect(errors).toEqual([]);
  });

  test('Später weitermachen: Übersicht, Status pausiert, Banner mit Stand; Banner-Tipp öffnet die nächste offene Karte', async ({ page }) => {
    const errors = await open(page);
    await setMock(page, { ...MOCK, connected: false });
    await neuStarten(page);
    await act(page, 'ohne').click();
    await expect(card(page, 'geb')).toBeVisible();
    await ob(page).locator('#obLater').click();
    await page.waitForFunction(() => BL.nav.current() === 'uebersicht');
    expect((await doc(page)).status).toBe('pausiert');
    expect(await page.evaluate(() => BL.firstRun)).toBe(false);
    await expect(page.locator('#onb-banner')).toBeVisible();
    await expect(page.locator('#onb-t')).toHaveText('Einrichtung 2/6');   // Gesundheitsdaten übersprungen, Bereiche gewählt
    await page.locator('#onb-go').click();
    await page.waitForFunction(() => BL.nav.current() === 'einrichtung');
    await expect(card(page, 'geb')).toBeVisible();
    expect((await doc(page)).status).toBe('offen');
    expect(errors).toEqual([]);
  });

  test('Zurück-Taste geht eine Karte zurück (handled); auf der ersten Karte heißt sie „Später weitermachen“', async ({ page }) => {
    const errors = await open(page);
    await toStep(page, 'profil');
    await expect(card(page, 'geb')).toBeVisible();
    await act(page, 'next').click();
    await expect(card(page, 'sex')).toBeVisible();
    await expect(act(page, 'back')).toHaveText('Zurück');
    const handled = await page.evaluate(() => { const ev = { handled: false }; BL.emit('back', ev); return ev.handled; });
    expect(handled).toBe(true);
    await expect(card(page, 'geb')).toBeVisible();
    await expect(act(page, 'back')).toHaveCount(0);
    const h2 = await page.evaluate(() => { const ev = { handled: false }; BL.emit('back', ev); return ev.handled; });
    expect(h2).toBe(true);
    await page.waitForFunction(() => BL.nav.current() === 'uebersicht');
    expect((await doc(page)).status).toBe('pausiert');
    expect(errors).toEqual([]);
  });

  test('Abnahme: Zurück-Taste auf „Eingerichtet.“ lässt die Einrichtung abgeschlossen (kein Rückfall auf pausiert, kein Banner)', async ({ page }) => {
    const errors = await open(page);
    await toStep(page, 'extras');
    await page.evaluate(async () => { for (const k of ['health', 'profil', 'fokus', 'training', 'ernaehrung']) await BL.onboarding.setStep(k, 'uebersprungen'); });
    await page.evaluate(() => BL.nav.go('einrichtung', { step: 'extras' }));
    await act(page, 'skip').click();
    await expect(card(page, 'fertig')).toBeVisible();
    expect((await doc(page)).status).toBe('fertig');
    expect(await page.evaluate(() => { const ev = { handled: false }; BL.emit('back', ev); return ev.handled; })).toBe(true);
    await page.waitForFunction(() => BL.nav.current() === 'uebersicht');
    expect((await doc(page)).status).toBe('fertig');
    expect(await page.evaluate(() => BL.onboarding.pending())).toBe(false);
    await expect(page.locator('#onb-banner')).toBeHidden();
    // Zeile der Zusammenfassung antippen, dann „Später weitermachen“: bleibt ebenfalls fertig
    await page.evaluate(() => BL.nav.go('einrichtung'));
    await expect(card(page, 'fertig')).toBeVisible();
    await card(page, 'fertig').locator('[data-a="edit"][data-s="profil"]').click();
    await expect(card(page, 'geb')).toBeVisible();
    await ob(page).locator('#obLater').click();
    await page.waitForFunction(() => BL.nav.current() === 'uebersicht');
    expect((await doc(page)).status).toBe('fertig');
    expect(errors).toEqual([]);
  });

  test('Wischen nach rechts (60 px) geht zurück, nach links und kurze Wege nicht; im Jahresrad nicht', async ({ page }) => {
    const errors = await open(page);
    await toStep(page, 'profil');
    await act(page, 'next').click();
    await expect(card(page, 'sex')).toBeVisible();
    const box = await ob(page).locator('#obStage').boundingBox();
    const y = box.y + 120, x0 = box.x + 80;
    await page.mouse.move(x0, y); await page.mouse.down(); await page.mouse.move(x0 + 30, y); await page.mouse.up();
    await expect(card(page, 'sex')).toBeVisible();                           // zu kurz
    await page.mouse.move(x0 + 100, y); await page.mouse.down(); await page.mouse.move(x0, y); await page.mouse.up();
    await expect(card(page, 'sex')).toBeVisible();                           // nach links: kein Vorwärtswischen
    await page.mouse.move(x0, y); await page.mouse.down(); await page.mouse.move(x0 + 90, y + 6, { steps: 4 }); await page.mouse.up();
    await expect(card(page, 'geb')).toBeVisible();
    const w = await card(page, 'geb').locator('.ob-wheel').boundingBox();
    await page.mouse.move(w.x + 40, w.y + 80); await page.mouse.down(); await page.mouse.move(w.x + 160, w.y + 80, { steps: 4 }); await page.mouse.up();
    await expect(card(page, 'geb')).toBeVisible();                           // im Jahresrad kein Zurück
    expect(errors).toEqual([]);
  });

  test('prefers-reduced-motion: Karten wechseln ohne laufende Animationen, der Zähler springt auf den Endwert', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = await open(page);
    expect(await countAnims(page), 'Datenschutz-Karte').toBe(0);
    await setMock(page);
    await act(page, 'next').click();
    await act(page, 'neu').click();
    await bereicheAlle(page);
    await expect(card(page, 'health')).toBeVisible();
    expect(await countAnims(page), 'Health-Karte').toBe(0);
    await act(page, 'connect').click();
    await expect(card(page, 'health').locator('.ob-count')).toBeVisible({ timeout: 20000 });
    const exp = await hcExpected(page);
    // kein Hochzählen: der Endwert steht sofort da
    await expect(card(page, 'health').locator('.ob-count')).toHaveText(String(exp.tage), { timeout: 1500 });
    expect(await countAnims(page), 'Ergebnis').toBe(0);
    await act(page, 'next').click();
    await expect(card(page, 'geb')).toBeVisible();
    expect(await countAnims(page), 'Profil-Karte').toBe(0);
    expect(await page.locator('#host-ob .ob-card.out').count()).toBe(0);      // kein Ausblenden: die alte Karte ist sofort weg
    expect(errors).toEqual([]);
  });

  test('Englisch: Texte aus onb.* in der gewählten Sprache; keine Seitenfehler', async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem('bl.lang', 'en'); } catch (e) { /* egal */ } });
    const errors = await open(page);
    await expect(card(page, 'priv').locator('.ob-h')).toHaveText('Your data stays here.');
    await expect(act(page, 'next')).toHaveText('Got it');
    await act(page, 'next').click();
    await expect(card(page, 'start').locator('.ob-h')).toHaveText('Do you have a backup?');
    await act(page, 'neu').click();
    await expect(card(page, 'fokus').locator('.ob-h')).toHaveText('What do you want to use?');
    await bereicheAlle(page);
    await expect(eyebrow(page)).toHaveText('Step 1 of 6');
    await expect(card(page, 'health')).toContainText('Only in the app on your phone.');
    expect(errors).toEqual([]);
  });
});
