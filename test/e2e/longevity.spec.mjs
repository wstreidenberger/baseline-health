/* F6 Longevity (C5): Health-Connect-Typen vo2Max, bloodGlucose, height (Mock), Schutz manueller Werte, BL.measure, BL.vo2, Modul lg, Coach log_measurement.
   Synthetische Daten: test/fixtures/health-mock-longevity.json. Die Uhr steht fest auf 2026-11-01 12:00 (Europe/Berlin, MEZ). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { grantConsent, ask, getDoc, putDoc, countDocs, journal, toolReply } from '../helpers/c-helpers.mjs';

const FX = JSON.parse(fs.readFileSync(new URL('../fixtures/health-mock-longevity.json', import.meta.url), 'utf8'));
const lg = (page) => page.locator('#host-lg');
const sheet = (page) => lg(page).locator('.sheet');
const PROFIL = { name: 'Max Beispiel', geburtsdatum: '1981-03-10', geschlecht: 'm', groesse_cm: 180 };

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(FX.now));
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.health && BL.measure && BL.vo2);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); BL.health.setMock(null); await BL.health.setSettings({ autoSync: false }); });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  if (o.profil) await page.evaluate(async (p) => { await BL.config.patch({ profile: p }); }, PROFIL);
  return errors;
}
const sync = (page, o) => page.evaluate(async ({ fx, o }) => { BL.health.setMock(fx); return BL.health.sync(o || { full: false }); }, { fx: FX, o });
const save = (page, inp) => page.evaluate(async (i) => { try { const r = await BL.measure.save(i); return { ok: true, pfad: r.pfad, doc: r.doc }; } catch (e) { return { ok: false, code: e.code, message: e.message }; } }, inp);
const device = (datum, typ, feld, avg) => ({ id: typ + '__' + datum, typ, datum, felder: { [feld]: { n: 1, sum: avg, min: avg, max: avg, avg } }, n: 1, prio: 4, datenquelle: 'Health Connect', quelle: 'health-connect' });

test.describe('Schätzer und Normtabelle (BL.vo2)', () => {
  test('Cooper 2400 m ergibt 42,4; Uth und Rockport rechnen nach Formel; ungültige Eingaben liefern null', async ({ page }) => {
    const errors = await start(page);
    const r = await page.evaluate(() => ({
      cooper: BL.vo2.cooper(2400), cooperKomma: BL.vo2.cooper('2400'), zuKurz: BL.vo2.cooper(100), uth: BL.vo2.uth(190, 55), uthFalsch: BL.vo2.uth(50, 55),
      rock: BL.vo2.rockport({ gewicht_kg: 80, alter: 40, geschlecht: 'm', minuten: 14.5, puls: 140 }), rockOhne: BL.vo2.rockport({ gewicht_kg: 80, alter: 40, geschlecht: 'x', minuten: 14.5, puls: 140 })
    }));
    expect(r.cooper).toBe(42.4); expect(r.cooperKomma).toBe(42.4); expect(r.zuKurz).toBeNull();
    expect(r.uth).toBe(52.9); expect(r.uthFalsch).toBeNull();
    /* 132,853 - 0,0769 x 176,3696 - 0,3877 x 40 + 6,315 - 3,2649 x 14,5 - 0,1565 x 140 */
    expect(r.rock).toBeCloseTo(132.853 - 0.0769 * 80 * 2.20462 - 0.3877 * 40 + 6.315 - 3.2649 * 14.5 - 0.1565 * 140, 0);
    expect(r.rockOhne).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Perzentil steigt mit dem Wert, hat Tabellenrand („unter“ und „über“), fehlt außerhalb der Tabelle und ohne Geschlecht; die Quelle steht im Code', async ({ page }) => {
    const errors = await start(page);
    const r = await page.evaluate(() => {
      const ps = []; for (let v = 15; v <= 70; v += 1) { const x = BL.vo2.perzentil(v, 45, 'm'); ps.push(x && x.p); }
      return { ps, tief: BL.vo2.perzentil(10, 45, 'm'), hoch: BL.vo2.perzentil(80, 45, 'w'), alt: BL.vo2.perzentil(40, 85, 'm'), jung: BL.vo2.perzentil(40, 15, 'm'), ohne: BL.vo2.perzentil(40, 45, ''), mitte: BL.vo2.perzentil(37.8, 45, 'm'), quelle: BL.vo2.QUELLE };
    });
    for (let i = 1; i < r.ps.length; i++) expect(r.ps[i]).toBeGreaterThanOrEqual(r.ps[i - 1]);
    expect(r.tief).toMatchObject({ p: 10, grenze: 'unter' });
    expect(r.hoch).toMatchObject({ p: 95, grenze: 'ueber' });
    expect(r.mitte.p).toBe(50);
    expect(r.alt).toBeNull(); expect(r.jung).toBeNull(); expect(r.ohne).toBeNull();
    expect(r.quelle).toContain('Kaminsky'); expect(r.quelle).toContain('Laufband');
    const src = fs.readFileSync(new URL('../../src/data/vo2max.js', import.meta.url), 'utf8');
    expect(src).toContain('PMC4919021'); expect(src).toContain('10.1016/j.mayocp.2015.07.026'); expect(src).toContain('Cooper KH');
    expect(errors).toEqual([]);
  });
});

test.describe('Health Connect: vo2Max, bloodGlucose, height', () => {
  test('Sync schreibt VO2max (höchster Wert je Tag, Methode), Größe und Glukose mit Kennzahlen (Rechenbeispiel); zweiter Sync ändert nichts', async ({ page }) => {
    const errors = await start(page);
    const r = await sync(page);
    expect(r.fehler).toEqual([]);
    expect(r.ok).toEqual(expect.arrayContaining(['VO2max', 'Größe', 'Glukose']));
    const v = await getDoc(page, 'hc_tage/VO2max__2026-10-30');
    expect(v).toMatchObject({ id: 'VO2max__2026-10-30', typ: 'VO2max', datum: '2026-10-30', n: 1, prio: 4, datenquelle: 'Health Connect', quelle: 'mock', methode: 'herzfrequenz' });
    expect(v.felder['VO2max (ml/min/kg)']).toEqual({ n: 1, sum: 45.1, min: 45.1, max: 45.1, avg: 45.1 });
    expect((await getDoc(page, 'hc_tage/VO2max__2026-10-28')).felder['VO2max (ml/min/kg)'].avg).toBe(44.2);
    /* Umlaute und ß werden in Dokument-IDs zu „_“ (M.safeId) */
    const h = await getDoc(page, 'hc_tage/Gr__e__2026-10-30');
    expect(h.felder['Größe (cm)'].avg).toBe(180);
    /* Glukose 30.10.: 10 x 100, 5 x 150, 3 x 200, 2 x 60 mg/dL */
    const g = await getDoc(page, 'hc_glukose/2026-10-30');
    expect(g).toMatchObject({ id: '2026-10-30', datum: '2026-10-30', n: 20, quelle: 'mock' });
    expect(g.punkte).toHaveLength(20);
    expect(g.punkte[0]).toEqual([480, 100]);          /* 08:00 lokal = 480 Minuten */
    expect(g.kennzahlen).toMatchObject({ mittel: 123.5, min: 60, max: 200, tir_70_180: 75, tir_70_140: 50, gmi: 6.26 });
    expect(g.kennzahlen.sd).toBeCloseTo(42.7, 1);
    expect(g.kennzahlen.cv).toBeCloseTo(34.6, 1);
    /* 31.10.: 8 Werte in mmol/L, umgerechnet (5,5 x 18,016 = 99,1); unter 12 Werten kein GMI */
    const g2 = await getDoc(page, 'hc_glukose/2026-10-31');
    expect(g2.kennzahlen.mittel).toBe(99.1); expect(g2.kennzahlen.gmi).toBeNull(); expect(g2.n).toBe(8);
    const counts = [await countDocs(page, 'hc_tage'), await countDocs(page, 'hc_glukose')];
    const r2 = await sync(page);
    expect(r2.fehler).toEqual([]);
    expect([await countDocs(page, 'hc_tage'), await countDocs(page, 'hc_glukose')]).toEqual(counts);
    expect(errors).toEqual([]);
  });

  test('Abruf-Seite: Karten für VO2max und Größe in „Weitere Daten“, Glukose-Karte mit Tageskurve und Kennzahlen des neuesten Tages (ohne GMI unter 7 Tagen)', async ({ page }) => {
    const errors = await start(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await sync(page);
    await page.evaluate(() => BL.nav.go('abruf'));
    const hc = page.locator('#host-hc');
    await expect(hc.locator('#gluSec')).toBeVisible();
    await hc.locator('#gluSec > summary').click();   /* D3 K: Glukose und Weitere Daten sind Faltzeilen (1 Tipp je Zeile) */
    await hc.locator('#fOther > summary').click();
    await expect(hc.locator('#glu svg.glu-ch path.gline')).toHaveCount(1);
    const kpi = await hc.locator('#glu .gkpi').innerText();
    expect(kpi).toContain('99');                      /* Mittel vom 31.10.: 99,1 mg/dl */
    await expect(hc.locator('#gluGmi')).toBeHidden();
    const typen = await hc.locator('#other summary .typ').allInnerTexts();
    expect(typen).toEqual(expect.arrayContaining(['VO2max', 'Größe']));
    const vo2 = hc.locator('#other details', { hasText: 'VO2max' }).first();
    await expect(vo2.locator('.latest')).toHaveText(/45,1|44/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Fehlen die Typen im Gerät, bleibt der Sync still: keine Fehlermeldung, keine zusätzlichen Einträge in der Erfolgsliste', async ({ page }) => {
    const errors = await start(page);
    const r = await page.evaluate(async (fx) => { BL.health.setMock({ ...fx, samples: { restingHeartRate: fx.samples.vo2Max.slice(0, 0) } }); return BL.health.sync({ full: false }); }, FX);
    expect(r.fehler).toEqual([]);
    expect(r.ok).not.toContain('VO2max'); expect(r.ok).not.toContain('Glukose'); expect(r.ok).not.toContain('Größe');
    expect(await countDocs(page, 'hc_glukose')).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Manuelle Werte sind geschützt: Gerätewert überschreibt sie nicht (Hinweis), „Alles neu einlesen“ löscht sie nicht; Gerätedokumente bleiben unangetastet', async ({ page }) => {
    const errors = await start(page);
    const m = await save(page, { art: 'vo2max', datum: '2026-10-20', wert: '38,5', methode: 'Cooper-12-Minuten-Lauf' });
    expect(m).toMatchObject({ ok: true, pfad: 'hc_tage/VO2max__2026-10-20' });
    expect(m.doc).toMatchObject({ id: 'VO2max__2026-10-20', typ: 'VO2max', datum: '2026-10-20', quelle: 'manuell', datenquelle: 'manuell', methode: 'Cooper-12-Minuten-Lauf', prio: 4, n: 1 });
    expect(m.doc.felder['VO2max (ml/min/kg)'].avg).toBe(38.5);
    const r = await sync(page);
    expect(r.hinweise.join(' ')).toMatch(/Von Hand/);
    const man = await getDoc(page, 'hc_tage/VO2max__2026-10-20');
    expect(man.quelle).toBe('manuell'); expect(man.felder['VO2max (ml/min/kg)'].avg).toBe(38.5);
    const full = await sync(page, { full: true });
    expect(full.fehler).toEqual([]);
    expect((await getDoc(page, 'hc_tage/VO2max__2026-10-20')).quelle).toBe('manuell');
    expect((await getDoc(page, 'hc_tage/VO2max__2026-10-30')).quelle).toBe('mock');
    /* ein weiteres manuelles Dokument ohne passenden Gerätewert bleibt beim vollen Einlesen ebenfalls */
    await save(page, { art: 'vo2max', datum: '2026-10-25', wert: 41 });
    await sync(page, { full: true });
    expect((await getDoc(page, 'hc_tage/VO2max__2026-10-25')).quelle).toBe('manuell');
    /* umgekehrt: auf einen Tag mit Gerätewert schreibt die App nichts */
    const dev = await save(page, { art: 'vo2max', datum: '2026-10-30', wert: 50 });
    expect(dev).toMatchObject({ ok: false, code: 'geraetewert' });
    expect(dev.message).toContain('2026-10-30');
    expect((await getDoc(page, 'hc_tage/VO2max__2026-10-30')).felder['VO2max (ml/min/kg)'].avg).toBe(45.1);
    expect(errors).toEqual([]);
  });

  test('Im Nebenprofil gibt es keinen Abruf: sync meldet es, autoSync tut nichts', async ({ page }) => {
    const errors = await start(page);
    const r = await page.evaluate(async (fx) => {
      BL.health.setMock(fx);
      const real = BL.profiles && BL.profiles.isMain; if (!BL.profiles) return null;
      BL.profiles.isMain = () => false;
      try { return { sync: await BL.health.sync({ full: false }), auto: await BL.health.autoSync() }; } finally { BL.profiles.isMain = real; }
    }, FX);
    if (r) { expect(r.sync.fehler[0]).toContain('Hauptprofil'); expect(r.sync.ok).toEqual([]); expect(r.auto).toBeNull(); }
    expect(await countDocs(page, 'hc_glukose')).toBe(0);
    expect(errors).toEqual([]);
  });
});

test.describe('BL.measure: Eintragen, Prüfen, Formate', () => {
  test('paths nennt die Pfade vorab; save schreibt die vereinbarten Formate (Gewicht, Blutdruck, Griffkraft-Merge, Körperzusammensetzung mit FFMI)', async ({ page }) => {
    const errors = await start(page, { profil: true });
    const p = await page.evaluate(() => ({
      gewicht: BL.measure.paths({ art: 'gewicht', wert: 81, datum: '2026-10-31' }), bp: BL.measure.paths({ art: 'blutdruck', sys: 120, dia: 80, zeit: '07:30', datum: '2026-10-31' }),
      groesse: BL.measure.paths({ art: 'groesse', wert: 180 }), kz: BL.measure.paths({ art: 'koerperfett', wert: 15, datum: '2026-10-31' }), griff: BL.measure.paths({ art: 'griffkraft', links_kg: 40, datum: '2026-10-31' })
    }));
    expect(p).toEqual({ gewicht: ['hc_tage/Gewicht__2026-10-31'], bp: ['hc_blutdruck/2026-10-31T073000'], groesse: [], kz: ['koerper_messungen/2026-10-31'], griff: ['dd_tests/2026-10-31'] });
    const g = await save(page, { art: 'gewicht', wert: '81,25', datum: '2026-10-31' });
    expect(g.doc).toMatchObject({ id: 'Gewicht__2026-10-31', typ: 'Gewicht', quelle: 'manuell', datenquelle: 'manuell', prio: 4 });
    expect(g.doc.felder.Gewicht.avg).toBe(81.3);
    const bp = await save(page, { art: 'blutdruck', sys: 124, dia: 79, puls: 61, zeit: '07:30', datum: '2026-10-31' });
    expect(await getDoc(page, 'hc_blutdruck/2026-10-31T073000')).toMatchObject({ id: '2026-10-31T073000', datum: '2026-10-31', zeit: '07:30', sys: 124, dia: 79, puls: 61, quelle: 'manuell' });
    expect(bp.doc.t).toBe(Date.parse('2026-10-31T07:30:00+01:00'));
    /* Griffkraft verschmilzt mit einem vorhandenen Test desselben Tages */
    await putDoc(page, 'dd_tests/2026-10-31', { datum: '2026-10-31', pushups: 30, erfasst: 'x' });
    await save(page, { art: 'griffkraft', links_kg: 41.5, rechts_kg: '43,0', datum: '2026-10-31' });
    expect(await getDoc(page, 'dd_tests/2026-10-31')).toMatchObject({ pushups: 30, grip_l_kg: 41.5, grip_r_kg: 43, datum: '2026-10-31' });
    /* Körperzusammensetzung: Merge, Quelle, abgeleitete Kennzahlen aus Größe 180 cm */
    await save(page, { art: 'koerperfett', wert: 15.5, datum: '2026-10-31' });
    const kz = await save(page, { art: 'koerperzusammensetzung', datum: '2026-10-31', quelle: 'dexa', felder: { fettfreie_masse_kg: 62, appendikulaere_magermasse_kg: 28, viszeralfett_wert: 420, viszeralfett_einheit: 'g', bmd_gcm2: 1.25, taille_cm: 84 } });
    expect(kz.doc).toMatchObject({ datum: '2026-10-31', koerperfett_pct: 15.5, fettfreie_masse_kg: 62, quelle: 'dexa', viszeralfett_einheit: 'g' });
    const dv = await page.evaluate(() => BL.measure.derive({ fettfreie_masse_kg: 62, appendikulaere_magermasse_kg: 28, taille_cm: 84 }, 180));
    expect(dv).toEqual({ ffmi: 19.1, almi: 8.6, whtr: 0.47 });
    expect(await page.evaluate(() => BL.measure.derive({ koerperfett_pct: 15 }, 180))).toEqual({ ffmi: null, almi: null, whtr: null });
    const l = await page.evaluate(async () => BL.measure.latest());
    expect(l.koerper).toMatchObject({ datum: '2026-10-31', koerperfett_pct: 15.5, ffmi: 19.1, almi: 8.6, whtr: 0.47, quelle: 'dexa' });
    expect(l.griff).toMatchObject({ datum: '2026-10-31', links: 41.5, rechts: 43 });
    expect(errors).toEqual([]);
  });

  test('Prüfungen: Bereiche, Datum, Art, Blutdruck-Reihenfolge, Größe nur als Vorschlag, Gerätewert bleibt; Fehlercodes für den Coach', async ({ page }) => {
    const errors = await start(page);
    await putDoc(page, 'hc_tage/Gewicht__2026-10-30', device('2026-10-30', 'Gewicht', 'Gewicht', 80));
    const cases = [
      [{ art: 'gewicht', wert: 5 }, 'invalid_argument', /wert \(kg\)/], [{ art: 'vo2max', wert: 'abc' }, 'invalid_argument', /ml\/min\/kg/], [{ art: 'blutdruck', sys: 70, dia: 90 }, 'invalid_argument', /sys muss größer/],
      [{ art: 'blutdruck', sys: 120, dia: 80, zeit: '25:00' }, 'invalid_argument', /HH:MM/], [{ art: 'gewicht', wert: 80, datum: '2026-13-01' }, 'invalid_argument', /JJJJ-MM-TT/], [{ art: 'gewicht', wert: 80, datum: '2027-01-01' }, 'invalid_argument', /Zukunft/],
      [{ art: 'unbekannt', wert: 1 }, 'invalid_argument', /art muss/], [{ art: 'griffkraft' }, 'invalid_argument', /links_kg/], [{ art: 'koerperzusammensetzung', felder: { gibtsnicht: 1 } }, 'invalid_argument', /Unbekanntes Feld/],
      [{ art: 'koerperzusammensetzung', felder: {} }, 'invalid_argument', /kein Wert/], [{ art: 'groesse', wert: 180 }, 'vorschlag_noetig', /set_config/], [{ art: 'gewicht', wert: 81, datum: '2026-10-30' }, 'geraetewert', /Gerätewert/]
    ];
    for (const [inp, code, re] of cases) {
      const r = await save(page, inp);
      expect(r.ok, JSON.stringify(inp)).toBe(false);
      expect(r.code, JSON.stringify(inp)).toBe(code);
      expect(r.message, JSON.stringify(inp)).toMatch(re);
    }
    expect((await getDoc(page, 'hc_tage/Gewicht__2026-10-30')).felder.Gewicht.avg).toBe(80);
    expect(await countDocs(page, 'hc_blutdruck')).toBe(0);
    expect(errors).toEqual([]);
  });
});

test.describe('Modul Longevity', () => {
  async function seed(page) {
    await sync(page);
    await save(page, { art: 'griffkraft', links_kg: 40.5, rechts_kg: 38, datum: '2026-10-28' });
    await save(page, { art: 'koerperzusammensetzung', datum: '2026-10-29', quelle: 'dexa', felder: { koerperfett_pct: 16.4, fettfreie_masse_kg: 62, appendikulaere_magermasse_kg: 28, viszeralfett_wert: 420, viszeralfett_einheit: 'g', bmd_gcm2: 1.25, taille_cm: 84 } });
  }

  test('Vier Kacheln mit den letzten Werten: VO2max mit Perzentil und Quelle, Griffkraft links/rechts, Körperzusammensetzung mit FFMI, Glukose mit Kennzahlen', async ({ page }) => {
    const errors = await start(page, { profil: true });
    await seed(page);
    await page.evaluate(() => BL.nav.go('longevity'));
    await expect(lg(page).locator('[data-tile]')).toHaveCount(4);
    await expect(lg(page).locator('[data-v="vo2max"]')).toContainText('45,1');
    const pz = await page.evaluate(() => BL.vo2.perzentil(45.1, 45, 'm').p);
    await expect(lg(page).locator('[data-tile="vo2max"] [data-perz]')).toContainText(String(pz) + '. Perzentil');
    await expect(lg(page).locator('[data-tile="vo2max"] [data-perz]')).toContainText('FRIEND-Register (Laufband)');
    await expect(lg(page).locator('[data-tile="vo2max"] [data-perz]')).toContainText('Männer, 40-49 Jahre');
    await expect(lg(page).locator('[data-tile="vo2max"] svg.lg-ch')).toBeVisible();
    await expect(lg(page).locator('[data-v="griff"]')).toContainText('40,5 / 38,0');
    await expect(lg(page).locator('[data-tile="griff"]')).toContainText('Seitenunterschied 6 %');
    await expect(lg(page).locator('[data-tile="griff"] [data-ein]')).toContainText('Normtabelle');
    await expect(lg(page).locator('[data-v="kfa"]')).toContainText('16,4');
    await expect(lg(page).locator('[data-tile="koerper"]')).toContainText('FFMI');
    await expect(lg(page).locator('[data-tile="koerper"]')).toContainText('19,1');
    await expect(lg(page).locator('[data-tile="koerper"]')).toContainText('ALMI');
    await expect(lg(page).locator('[data-tile="koerper"]')).toContainText('420 g');
    await expect(lg(page).locator('[data-tile="koerper"]')).toContainText('DEXA');
    await expect(lg(page).locator('[data-v="glukose"]')).toContainText('111');
    await expect(lg(page).locator('[data-tile="glukose"]')).toContainText('88 %');
    await expect(lg(page).locator('[data-tile="glukose"]')).toContainText('mindestens 7 Tage');
    await expect(lg(page).locator('#lgQuelle')).toContainText('Kaminsky');
    expect(await lg(page).innerText()).not.toMatch(/Diagnose|krank|gesund\b|normal range/i);
    expect(errors).toEqual([]);
  });

  test('Leere Daten: vier Kacheln mit Erklärung statt Zahlen; ohne Geburtsdatum und Geschlecht fehlt das Perzentil mit Hinweis', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => BL.nav.go('longevity'));
    await expect(lg(page).locator('[data-tile]')).toHaveCount(4);
    await expect(lg(page).locator('.lg-leer')).toHaveCount(4);
    await expect(lg(page).locator('[data-tile="vo2max"]')).toContainText('Noch keine VO2max');
    await sync(page);
    await page.evaluate(() => { BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
    await page.evaluate(() => BL.nav.go('longevity'));
    await expect(lg(page).locator('[data-tile="vo2max"] [data-perz]')).toContainText('Geburtsdatum und Geschlecht');
    await expect(lg(page).locator('[data-v="vo2max"]')).toContainText('45,1');
    expect(errors).toEqual([]);
  });

  test('VO2max über den Cooper-Test eintragen: Schätzung erscheint live (42,4), gespeichert wird hc_tage/VO2max__<heute> manuell mit Methode; Fehler im Formular werden gemeldet', async ({ page }) => {
    const errors = await start(page, { profil: true });
    await page.evaluate(() => BL.nav.go('longevity'));
    await lg(page).locator('[data-add="vo2max"]').click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('#lgEst')).toContainText('nicht genug');
    await sheet(page).locator('#lgSave').click();
    await expect(sheet(page).locator('#lgM')).toContainText('nicht genug');
    await sheet(page).locator('#lgMeth').selectOption('cooper');
    await sheet(page).locator('#lgMeter').fill('2400');
    await expect(sheet(page).locator('#lgEst')).toContainText('42,4 ml/min/kg');
    await expect(sheet(page).locator('#lgEst')).toContainText('Perzentil');
    await sheet(page).locator('#lgSave').click();
    await expect(sheet(page)).toHaveCount(0);
    const d = await getDoc(page, 'hc_tage/VO2max__2026-11-01');
    expect(d).toMatchObject({ quelle: 'manuell', methode: 'Cooper-12-Minuten-Lauf', typ: 'VO2max' });
    expect(d.felder['VO2max (ml/min/kg)'].avg).toBe(42.4);
    await expect(lg(page).locator('[data-v="vo2max"]')).toContainText('42,4');
    await expect(lg(page).locator('[data-tile="vo2max"]')).toContainText('Cooper');
    /* direkte Eingabe mit Komma */
    await lg(page).locator('[data-add="vo2max"]').click();
    await sheet(page).locator('#lgD').fill('2026-10-30');
    await sheet(page).locator('#lgW').fill('44,5');
    await sheet(page).locator('#lgSave').click();
    expect(await getDoc(page, 'hc_tage/VO2max__2026-10-30')).toMatchObject({ quelle: 'manuell' });
    expect(errors).toEqual([]);
  });

  test('Griffkraft, Körperzusammensetzung (mit Größe im Profil) und Blutdruck über die Formulare', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => BL.nav.go('longevity'));
    await lg(page).locator('[data-add="griff"]').click();
    await sheet(page).locator('#lgL').fill('41,5');
    await sheet(page).locator('#lgR').fill('39');
    await sheet(page).locator('#lgSave').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await getDoc(page, 'dd_tests/2026-11-01')).toMatchObject({ grip_l_kg: 41.5, grip_r_kg: 39, datum: '2026-11-01' });
    await expect(lg(page).locator('[data-v="griff"]')).toContainText('41,5 / 39,0');
    await lg(page).locator('[data-add="koerper"]').click();
    await sheet(page).locator('#lgQ').selectOption('bia');
    await sheet(page).locator('#lgKfa').fill('17,2');
    await sheet(page).locator('#lgGr').fill('181');
    await sheet(page).locator('summary').click();
    await sheet(page).locator('#lgFfm').fill('60');
    await sheet(page).locator('#lgSave').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await getDoc(page, 'koerper_messungen/2026-11-01')).toMatchObject({ koerperfett_pct: 17.2, fettfreie_masse_kg: 60, quelle: 'bia', datum: '2026-11-01' });
    expect(await page.evaluate(() => BL.config.get().profile.groesse_cm)).toBe(181);
    await expect(lg(page).locator('[data-tile="koerper"]')).toContainText('18,3');    /* 60 / 1,81² */
    /* Blutdruck über den Auswahlsheet aus „Messwert eintragen“ */
    await page.evaluate(() => BL.nav.go('longevity', { sub: 'messen' }));
    await page.locator('#host-lg .menu-sheet button', { hasText: 'Blutdruck eintragen' }).click();
    await sheet(page).locator('#lgS').fill('70');
    await sheet(page).locator('#lgDi').fill('90');
    await sheet(page).locator('#lgSave').click();
    await expect(sheet(page).locator('#lgM')).toContainText('sys muss größer');
    await sheet(page).locator('#lgS').fill('122');
    await sheet(page).locator('#lgDi').fill('78');
    await sheet(page).locator('#lgZ').fill('07:45');
    await sheet(page).locator('#lgSave').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await getDoc(page, 'hc_blutdruck/2026-11-01T074500')).toMatchObject({ sys: 122, dia: 78, quelle: 'manuell', zeit: '07:45' });
    expect(errors).toEqual([]);
  });

  test('Einstiege: Profil-Zeile, Heute-Tür mit der letzten VO2max (abschaltbar), Eintrag im „+“-Menü des Körper-Bereichs', async ({ page }) => {
    const errors = await start(page, { profil: true });
    await seed(page);
    await page.evaluate(async () => { await BL.snapshot.build(); });
    await page.evaluate(() => { BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
    const door = page.locator('#host-ov [data-ext="longevity"]');
    await expect(door).toContainText('45,1');
    await expect(door).toContainText('VO2max');
    await door.locator('[data-ext-tap]').click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('longevity');
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(page.locator('#host-pr [data-ext="longevity"]')).toContainText('Longevity');
    expect((await page.evaluate(() => BL.ui.ext.list('koerper:plus').map((e) => e.id))).includes('messwert')).toBe(true);
    /* Abschnitt „Longevity“ der Heute-Ansicht abschalten */
    await page.evaluate(async () => { const c = BL.config.get(); await BL.config.patch({ overview: Object.assign({}, c.overview, { sections: Object.assign({}, c.overview && c.overview.sections, { longevity: false }) }) }); });
    await page.evaluate(() => { BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
    await expect(page.locator('#host-ov [data-ext="longevity"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Bedienbarkeit bei 320 px: kein Querscroll, Knöpfe und Felder mindestens 44 px', async ({ page }) => {
    const errors = await start(page, { profil: true, size: [320, 700] });
    await seed(page);
    await page.evaluate(() => BL.nav.go('longevity'));
    await expect(lg(page).locator('[data-tile]')).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await lg(page).locator('[data-add="koerper"]').click();
    await expect(sheet(page).locator('#lgKfa')).toBeVisible();
    const small = await page.evaluate(() => [...BL.nav.root('lg').querySelectorAll('.btn, select, input:not([type=checkbox]), summary')].filter((e) => e.offsetWidth > 0 && e.offsetHeight < 44).map((e) => (e.id || e.className) + ' ' + e.offsetHeight));
    expect(small).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe('Coach: log_measurement', () => {
  test('Blutdruck wird als hc_blutdruck (manuell) eingetragen und Rückgängig entfernt das Dokument; VO2max auf einen Gerätetag schreibt nichts und meldet den Grund', async ({ page }) => {
    const errors = await start(page);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'log_measurement', input: { art: 'blutdruck', sys: 124, dia: 79, puls: 61, zeit: '07:30', datum: '2026-10-31' } }] }, 'Blutdruck eingetragen.']);
    const path = 'hc_blutdruck/2026-10-31T073000';
    expect(await getDoc(page, path)).toMatchObject({ sys: 124, dia: 79, puls: 61, zeit: '07:30', quelle: 'manuell' });
    const j = await journal(page, 'log_measurement');
    expect(j.pfade).toEqual([path]);
    expect((await page.evaluate((id) => BL.guard.proposals.undo(id), j.id)).ok).toBe(true);
    expect(await getDoc(page, path)).toBeNull();
    /* Gerätewert: keine Änderung, Grund geht ans Modell */
    await putDoc(page, 'hc_tage/VO2max__2026-10-30', { ...device('2026-10-30', 'VO2max', 'VO2max (ml/min/kg)', 45.1), methode: 'herzfrequenz' });
    const before = await countDocs(page, 'coach_vorschlaege');
    await ask(page, [{ toolCalls: [{ name: 'log_measurement', input: { art: 'vo2max', wert: 50, datum: '2026-10-30' } }] }, 'Gerätewert vorhanden.']);
    expect((await getDoc(page, 'hc_tage/VO2max__2026-10-30')).felder['VO2max (ml/min/kg)'].avg).toBe(45.1);
    expect(await countDocs(page, 'coach_vorschlaege')).toBe(before);
    expect(await toolReply(page, 1)).toContain('Gerätewert');
    /* Körperzusammensetzung mit Quelle „coach“ */
    await ask(page, [{ toolCalls: [{ name: 'log_measurement', input: { art: 'koerperzusammensetzung', datum: '2026-10-29', felder: { koerperfett_pct: 16.4, fettfreie_masse_kg: 62 } } }] }, 'Eingetragen.']);
    expect(await getDoc(page, 'koerper_messungen/2026-10-29')).toMatchObject({ koerperfett_pct: 16.4, fettfreie_masse_kg: 62, quelle: 'coach' });
    expect(errors).toEqual([]);
  });
});
