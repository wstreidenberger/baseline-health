/* Snapshot, Übersicht, Aniva-Karte, Downloads (WP-D, Abnahme D5–D7).
   Alle Daten sind synthetisch (Fixture test/fixtures/export-sample.json bzw. im Test erzeugt). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const FX = JSON.parse(fs.readFileSync(new URL('../fixtures/health-mock.json', import.meta.url), 'utf8'));
const FIX_NOW = '2026-11-02T11:00:00Z';         /* Montag, 12:00 Uhr in Berlin */
const THU_NOW = '2026-11-05T11:00:00Z';         /* Donnerstag */
const TODAY_THU = '2026-11-05';

const pad = (n) => String(n).padStart(2, '0');
const day = (base, off) => { const d = new Date(Date.UTC(+base.slice(0, 4), +base.slice(5, 7) - 1, +base.slice(8, 10) + off, 12)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };

function errorsOf(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}
/* Seite mit fester Zeit öffnen. Bei leerer Datenbank startet die App im Import-Assistenten, darum danach gezielt zur Ansicht wechseln. */
const go = (page, view) => page.evaluate(([v, op]) => { BL.nav.go(v); if (v === 'uebersicht') (new Function(op))(); }, [view, "(function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0);"]);
async function openEmpty(page, now, view = 'uebersicht') {
  await page.clock.setFixedTime(new Date(now));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.snapshot && BL.storeAdmin && BL.nav);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
  await go(page, view);
}
async function openFixture(page, now, view = 'uebersicht') {
  await page.clock.setFixedTime(new Date(now));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.snapshot && BL.storeAdmin);
  await loadFixture(page);
  await page.waitForFunction(() => window.BL && BL.snapshot && BL.storeAdmin && BL.nav);
  await go(page, view);
}
const put = (page, coll, map) => page.evaluate(([c, m]) => BL.storeAdmin.bulkSet(c, m), [coll, map]);
const build = (page) => page.evaluate(() => BL.snapshot.build());
const titles = (snap) => snap.signale.map((s) => s.titel);

/* ---------- Bausteine für gezielte Szenarien ---------- */
const tage = (typ, feld, base, from, to, f, over = {}) => {
  const o = {};
  for (let i = from; i <= to; i++) { const d = day(base, i), v = f(i); o[`${typ}__${d}`] = { typ, datum: d, felder: { [feld]: { n: 1, sum: v, min: v, max: v, avg: v } }, n: 1, prio: 4, quelle: 'mock', ...over }; }
  return o;
};
const schlaf = (base, from, to, min) => {
  const o = {};
  for (let i = from; i <= to; i++) { const d = day(base, i); o[`${d}_2300_google`] = { datum: d, start: 0, ende: 0, src: 'google', tief: 60, rem: 60, leicht: 200, wach: 5, sonst: 0, schlaf: min, quelle: 'mock' }; }
  return o;
};
const bp = (d, zeit, sys, dia) => ({ [`${d}T${zeit.replace(':', '')}00`]: { datum: d, zeit, t: 0, sys, dia, puls: null, quelle: 'manuell' } });
const sess = (d, id) => ({ [id]: { n: 1, date: d, finished: true, ex: [{ grp: 'Beine', name: 'Beinpresse', warmup: false, sets: [{ tag: 'W', kg: 40, reps: 10, done: true }, { tag: '1', kg: 100, reps: 8, done: true }, { tag: '2', kg: 100, reps: 7, done: true }] }] } });

/* auffälliger Zustand am Donnerstag 2026-11-05 */
async function seedAuffaellig(page) {
  const B = TODAY_THU;
  await put(page, 'hc_tage', {
    ...tage('Ruhepuls', 'Ruheherzfrequenz', B, -13, -7, () => 54), ...tage('Ruhepuls', 'Ruheherzfrequenz', B, -6, 0, () => 60),
    ...tage('HRV', 'HRV (Nacht, RMSSD)', B, -13, -7, () => 60), ...tage('HRV', 'HRV (Nacht, RMSSD)', B, -6, 0, () => 45),
    ...tage('Gewicht', 'Gewicht', B, -13, -7, () => 82.0), ...tage('Gewicht', 'Gewicht', B, -6, 0, () => 82.6),
    ...tage('Schritte', 'Schritte', B, -14, -1, () => 7000)
  });
  await put(page, 'hc_schlaf', schlaf(B, -13, 0, 330));
  await put(page, 'hc_blutdruck', { ...bp(day(B, -1), '07:30', 142, 91), ...bp(day(B, -2), '07:35', 138, 88) });
  await put(page, 'hc_status', { letzter_abruf: { t: Date.parse(THU_NOW) - 3 * 864e5, via: 'mock', fehler: [] } });
  await put(page, 'ziele', { 'g-gewicht': { titel: 'Gewicht', typ: 'gewicht', metrik: 'gewicht', richtung: 'runter', start: 83, ziel: 78, einheit: 'kg', status: 'aktiv', deadline: '2027-01-31' } });
  await put(page, 'werte', {
    w1: { marker: 'hk', datum: '2026-10-20', wert: 51, q: '' }, w2: { marker: 'ldl', datum: '2026-10-20', wert: 130, q: '' },
    w3: { marker: 'tg', datum: '2026-10-20', wert: 200, q: '' }, w4: { marker: 'chol', datum: '2026-10-20', wert: 250, q: '' },
    w5: { marker: 'ggt', datum: '2026-10-20', wert: 90, q: '' }, w6: { marker: 'tsh', datum: '2026-10-20', wert: 2, q: '' }
  });
  await put(page, 'pz_tage', {
    [day(B, -3)]: { datum: day(B, -3), z: [10, 20, 0, 0, 0], grenzen: [103, 115, 139, 157, 174] },
    [day(B, -2)]: { datum: day(B, -2), z: [10, 20, 0, 0, 0], grenzen: [103, 115, 139, 157, 174] },
    [day(B, -6)]: { datum: day(B, -6), z: [10, 90, 0, 0, 0], grenzen: [103, 115, 139, 157, 174] }       /* Vorwoche: zählt nicht zur Woche */
  });
  await put(page, 'sessions', sess(day(B, -16), 's-alt'));
}
/* ruhiger Zustand */
async function seedRuhig(page) {
  const B = TODAY_THU;
  await put(page, 'hc_tage', {
    ...tage('Ruhepuls', 'Ruheherzfrequenz', B, -13, -7, () => 55), ...tage('Ruhepuls', 'Ruheherzfrequenz', B, -6, 0, () => 56),
    ...tage('HRV', 'HRV (Nacht, RMSSD)', B, -13, -7, () => 50), ...tage('HRV', 'HRV (Nacht, RMSSD)', B, -6, 0, () => 52),
    ...tage('Gewicht', 'Gewicht', B, -13, -7, () => 82.0), ...tage('Gewicht', 'Gewicht', B, -6, 0, () => 81.6)
  });
  await put(page, 'hc_schlaf', schlaf(B, -13, 0, 450));
  await put(page, 'hc_blutdruck', { ...bp(day(B, -1), '07:30', 118, 76) });
  await put(page, 'hc_status', { letzter_abruf: { t: Date.parse(THU_NOW) - 3600e3, via: 'mock', fehler: [] } });
  await put(page, 'ziele', { 'g-gewicht': { titel: 'Gewicht', typ: 'gewicht', metrik: 'gewicht', richtung: 'runter', start: 83, ziel: 78, einheit: 'kg', status: 'aktiv', deadline: '2027-01-31' } });
  await put(page, 'werte', { w1: { marker: 'hk', datum: '2026-10-20', wert: 45, q: '' }, w2: { marker: 'tsh', datum: '2026-10-20', wert: 2, q: '' } });
  await put(page, 'pz_tage', {
    [day(B, -3)]: { datum: day(B, -3), z: [10, 60, 0, 0, 0], grenzen: [103, 115, 139, 157, 174] },
    [day(B, -2)]: { datum: day(B, -2), z: [10, 60, 0, 0, 0], grenzen: [103, 115, 139, 157, 174] }
  });
  await put(page, 'sessions', sess(day(B, -1), 's-neu'));
}

test.describe('Snapshot (BL.snapshot)', () => {
  test('D5: build() schreibt alle Felder aus Plan 4.5 (Fixture)', async ({ page }) => {
    const errors = errorsOf(page);
    await openFixture(page, FIX_NOW);
    const s = await build(page);
    const stored = await page.evaluate(() => BL.storeAdmin.dump('snapshot'));
    const doc = stored.aktuell;
    expect(doc).toBeTruthy();
    expect(doc.erstellt).toBe(new Date(FIX_NOW).toISOString());
    expect(doc.version).toBe(4);
    expect(doc.quelle).toBe('app');
    expect(Object.keys(doc.quellen)).toEqual(['hc', 'tl', 'er', 'sp', 'bw']);
    expect(doc.quellen.hc).toMatchObject({ name: 'Körper & Schlaf', stand: '2026-11-02' });
    expect(doc.quellen.tl).toMatchObject({ name: 'Training', stand: '2026-10-31' });
    expect(doc.quellen.bw).toMatchObject({ name: 'Blutwerte', stand: '2026-10-24' });
    for (const k of ['hc', 'tl', 'er', 'sp', 'bw']) expect(doc.quellen[k].fehler).toBeUndefined();
    /* Signale */
    expect(Array.isArray(doc.signale)).toBe(true);
    expect(doc.signale.length).toBeGreaterThan(0);
    for (const sg of doc.signale) {
      expect(typeof sg.titel).toBe('string'); expect(typeof sg.text).toBe('string');
      expect(['bad', 'warn', 'ok']).toContain(sg.sev); expect(typeof sg.quelle).toBe('string');
    }
    /* Körper-Kacheln in fester Reihenfolge, Verlauf 14 Tage */
    expect(doc.koerper.map((t) => t.k)).toEqual(['Ruhepuls', 'HRV', 'Schlaf', 'Gewicht', 'Blutdruck', 'Schritte']);
    for (const t of doc.koerper) {
      expect(typeof t.v).toBe('string'); expect(typeof t.u).toBe('string'); expect(typeof t.d).toBe('string');
      expect(['up', 'down', '']).toContain(t.dir);
      expect(t.s).toHaveLength(14);
      expect(t.s.some((x) => typeof x === 'number')).toBe(true);
    }
    const hrv = doc.koerper.find((t) => t.k === 'HRV');
    expect(hrv.d).toMatch(/ggü\. Vorwoche$/);
    expect(hrv.u).toBe('ms');
    /* Training */
    expect(doc.training).toMatchObject({ einheiten7: 3, saetze7: 63, zhart7: 16, zhart_n: 3, z2: 287, z2ziel: 150, letzte: { datum: '2026-10-31' }, z2bereich: '115–138' });
    expect(Array.isArray(doc.training.prs)).toBe(true);
    expect(doc.training.prs.length).toBeLessThanOrEqual(3);
    /* Ernährung */
    expect(doc.ernaehrung).toMatchObject({ kcal: 2384, protein: 138, ballast: 53 });
    expect(doc.ernaehrung.ziele).toEqual({ kcal: 2300, protein: 150, ballast: 30 });
    expect(doc.ernaehrung.check.length).toBe(16);
    for (const c of doc.ernaehrung.check) { expect(typeof c.k).toBe('string'); expect(typeof c.pct).toBe('number'); expect(['ok', 'lo', 'gap']).toContain(c.st); }
    for (let i = 1; i < doc.ernaehrung.check.length; i++) expect(doc.ernaehrung.check[i].pct).toBeGreaterThanOrEqual(doc.ernaehrung.check[i - 1].pct);
    expect(Array.isArray(doc.ernaehrung.supplements_inaktiv)).toBe(true);
    expect(doc.ernaehrung.offen).toBe(1);
    /* Blutwerte: letzter Wert je Marker, Referenz nach Laborregel */
    expect(doc.blut.letzte_abnahme).toBe('2026-10-24');
    const hk = doc.blut.rows.find((r) => r.name === 'Hämatokrit');
    expect(hk).toEqual({ name: 'Hämatokrit', wert: '50,6', unit: '%', ref: '40–50', refq: 'Labor', st: 'hi', datum: '2026-10-24' });
    const hb = doc.blut.rows.find((r) => r.name === 'Hämoglobin');
    expect(hb.refq).toBe('Richtwert'); expect(hb.st).toBe('ok');
    expect(doc.blut.rows[0].st).toBe('hi');                               /* auffällige zuerst */
    /* Supplements: aktive nach Einnahmezeit, Medikamente markiert */
    expect(doc.supplements.gruppen.map((g) => g.zeit)).toEqual(['Morgens', 'Pre-Workout', 'Post Workout', 'Sleep']);
    const morgens = doc.supplements.gruppen[0].items;
    expect(morgens.find((i) => i.name === 'Beispielmedikament A 10 mg').med).toBe(true);
    expect(morgens.find((i) => i.name === 'Vitamin D3 2000 IE').med).toBe(false);
    expect(doc.supplements.unregelmaessig).toBe(1);
    expect(s.erstellt).toBe(doc.erstellt);
    expect(errors).toEqual([]);
  });

  test('Nachprüfung 1.8.0 N-2: Hinweis „Gesundheitsdaten nicht aktuell“ nennt den Bereichsnamen aus der Konfiguration (englischer Text: f2-fixes)', async ({ page }) => {
    const errors = errorsOf(page);
    await openEmpty(page, THU_NOW);
    await seedAuffaellig(page);
    const stale = async () => (await build(page)).signale.find((s) => s.titel === 'Gesundheitsdaten nicht aktuell' && s.key === 'signal.stale.days');
    let a = await stale();
    expect(a.text).toBe('Letzter Abruf vor 3 Tagen. Öffne „Körper“ und tippe auf „Jetzt abrufen“.');
    expect(a.text).not.toContain('Körper & Schlaf');
    await page.evaluate(() => BL.config.save({ modules: { koerper: { label: 'Mein Körper' } } }));
    a = await stale();
    expect(a.text).toBe('Letzter Abruf vor 3 Tagen. Öffne „Mein Körper“ und tippe auf „Jetzt abrufen“.');
    expect(a.p.b).toBe('Mein Körper');
    expect(errors).toEqual([]);
  });

  test('D5: Signalregeln sind deterministisch (auffälliger und ruhiger Zustand)', async ({ page }) => {
    const errors = errorsOf(page);
    await openEmpty(page, THU_NOW);
    await seedAuffaellig(page);
    const a = await build(page);
    const bad = a.signale.filter((s) => s.sev === 'bad').map((s) => s.titel);
    const warn = a.signale.filter((s) => s.sev === 'warn').map((s) => s.titel);
    expect(bad).toEqual(['Blutdruck erhöht']);
    expect(warn).toEqual(expect.arrayContaining(['Ruhepuls erhöht', 'HRV gesunken', 'Wenig Schlaf', 'Gewicht', 'Zone 2 unter der Hälfte', 'Keine Einheit seit 7 Tagen', 'Gesundheitsdaten nicht aktuell']));
    /* Marker außerhalb des Bereichs: höchstens 3, größte Abweichung zuerst */
    const marker = a.signale.filter((s) => s.quelle === 'Blutwerte').map((s) => s.titel);
    expect(marker).toHaveLength(3);
    expect(marker).toEqual(['GGT', 'Triglyzeride', 'Gesamtcholesterin']);  /* größte relative Abweichung zuerst: 90/60, 200/150, 250/200 */
    expect(a.signale[0].sev).toBe('bad');                                  /* bad vor warn */
    expect(a.signale.find((s) => s.titel === 'Ruhepuls erhöht').text).toContain('6 mehr');
    expect(a.signale.find((s) => s.titel === 'Zone 2 unter der Hälfte').text).toContain('40 von 150');
    const gew = a.koerper.find((t) => t.k === 'Gewicht');
    expect(gew).toMatchObject({ v: '82,6', dir: 'up', tone: 'bad' });      /* Ziel ist abnehmen: Zunahme ist schlecht */
    const rhr = a.koerper.find((t) => t.k === 'Ruhepuls');
    expect(rhr).toMatchObject({ v: '60', dir: 'up', tone: 'bad' });
    expect(a.koerper.find((t) => t.k === 'Blutdruck').v).toBe('140/90');
    /* zweiter Lauf ergibt denselben Inhalt */
    const a2 = await build(page);
    expect(a2.signale).toEqual(a.signale);
    expect(a2.koerper).toEqual(a.koerper);

    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
    await seedRuhig(page);
    const r = await build(page);
    expect(r.signale.filter((s) => s.sev !== 'ok')).toEqual([]);
    expect(r.signale.map((s) => s.titel).sort()).toEqual(['Gewicht', 'Schlaf']);
    expect(r.signale.find((s) => s.titel === 'Gewicht').sev).toBe('ok');
    expect(r.koerper.find((t) => t.k === 'Gewicht')).toMatchObject({ dir: 'down', tone: 'good' });
    expect(r.training).toMatchObject({ einheiten7: 1, saetze7: 2, z2: 120 });
    expect(errors).toEqual([]);
  });

  test('Zählregel Training: Körpergewicht-Sätze ohne kg und ohne bw zählen in Satzzahl und Heute-Training wie im Trainingsmodul', async ({ page }) => {
    await openEmpty(page, THU_NOW);
    const B = TODAY_THU;
    await page.evaluate(() => BL.storeAdmin.clearAll());
    await put(page, 'config', { plan: { catalog: { 'Klimmzüge': { kind: 'bw', grp: 'Rücken', sets: 3 }, 'Bankdrücken': { kind: 'kg', grp: 'Brust', sets: 3 } }, blocks: [] } });
    await put(page, 'sessions', { k1: { n: 1, date: day(B, -1), finished: true, ex: [
      { name: 'Klimmzüge', sets: [{ reps: 8, done: true }, { reps: 7, done: true }, { reps: 5, done: false }] },
      { name: 'Rückenstrecker', sets: [{ reps: 12, done: true }] },
      { name: 'Bankdrücken', sets: [{ reps: 10, done: true }, { reps: 8, kg: 60, done: true }] }] } });
    const r = await build(page);
    expect(r.training).toMatchObject({ einheiten7: 1, saetze7: 4 });
    /* Heute-Block: eine Einheit nur mit Körpergewicht-Sätzen ohne kg ist eine echte Einheit (vorher: 0) */
    await page.evaluate(() => BL.storeAdmin.clearAll());
    await put(page, 'config', { plan: { catalog: { 'Klimmzüge': { kind: 'bw' } }, blocks: [] } });
    await put(page, 'sessions', { k2: { n: 2, date: day(B, -1), finished: true, ex: [{ name: 'Klimmzüge', sets: [{ reps: 8, done: true }] }] } });
    const h = (await build(page)).heute;
    expect(h.training.tage7).toBe(1);
  });

  test('D5: Zone-2-Regel gilt erst ab Donnerstag, kein Sync-Signal ohne Körperdaten', async ({ page }) => {
    const errors = errorsOf(page);
    await openEmpty(page, FIX_NOW);                                         /* Montag */
    await seedAuffaellig(page);
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
    await put(page, 'pz_tage', { '2026-11-02': { datum: '2026-11-02', z: [10, 5, 0, 0, 0], grenzen: [103, 115, 139, 157, 174] } });
    const mo = await build(page);
    expect(titles(mo)).not.toContain('Zone 2 unter der Hälfte');
    await page.clock.setFixedTime(new Date(THU_NOW));
    const th = await build(page);
    expect(titles(th)).toContain('Zone 2 unter der Hälfte');
    expect(titles(th)).not.toContain('Gesundheitsdaten nicht aktuell');
    expect(th.koerper).toEqual([]);
    expect(th.leer).toBe(false);
    expect(errors).toEqual([]);
  });

  test('leere Datenbank: Snapshot mit leer:true, Heute zeigt graue Ringe, Hauptaktion und Leerzustände statt Fehler', async ({ page }) => {
    const errors = errorsOf(page);
    await openEmpty(page, FIX_NOW);
    const d = await build(page);
    expect(d.leer).toBe(true);
    expect(d.koerper).toEqual([]);
    expect(d.signale).toEqual([]);
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav);
    await go(page, 'uebersicht');
    const ov = page.locator('#host-ov');
    /* Heute (Redesign): drei graue Ringe, genau eine Hauptaktion, ein ruhiger Hinweis, die Türen nennen den Leerzustand */
    /* D2: drei Vergleichszeilen ohne Wert, Zeile „Training“ in der Zeitliste, keine Hinweiszeile */
    await expect(ov.locator('#cmpBox .bl2-cmp > span')).toHaveText(['–', '–', '–']);
    await expect(ov.locator('#timeList [data-art="training"]')).toHaveCount(1);
    await expect(ov.locator('#hintBox .bl2-hint')).toHaveCount(1);   /* leere Datenbank: keine Signale; nur der Weg „Gesundheitsdaten verbinden“ (S-3) */
    await expect(ov.locator('#hintBox [data-act="connect"]')).toContainText('Gesundheitsdaten verbinden');
    for (const k of ['food', 'blood', 'supp', 'body']) await expect(ov.locator(`#doors .door #dv-${k}`)).toHaveText('–');
    await expect(ov.locator('#doors .door #dc-blood')).toHaveText('Noch keine Abnahme');
    await expect(ov.locator('#doors .door #dc-supp')).toHaveText('Keine aktiven Einträge');
    await expect(ov.locator('#doors .door #dc-body')).toHaveText('Keine Körperdaten');
    expect(await ov.innerText()).not.toMatch(/claude\.ai|Connector|geplante Aufgabe/i);
    expect(errors).toEqual([]);
  });

  test('Erststart: ohne Nutzerdaten legt die App keinen Snapshot an, isFirstRun bleibt wahr', async ({ page }) => {
    const errors = errorsOf(page);
    await page.clock.setFixedTime(new Date(FIX_NOW));
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.snapshot && BL.backup);
    await page.waitForTimeout(3500);                                         /* Start-Auslöser (1,2 s) und Entprellung abwarten */
    await page.evaluate(() => BL.snapshot.schedule('test'));
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => BL.snapshot.ensure('test'))).toBeNull();
    expect(await page.evaluate(() => BL.storeAdmin.count('snapshot'))).toBe(0);
    expect(await page.evaluate(() => BL.backup.isFirstRun())).toBe(true);
    expect(errors).toEqual([]);
  });

  test('D5: unabhängige Bereiche, ein Fehler reißt die anderen nicht mit', async ({ page }) => {
    await openFixture(page, FIX_NOW);
    const d = await page.evaluate(async () => {
      const db = await BL.store('');
      const orig = db.collection.bind(db);
      /* Blutwerte-Collection kaputt machen: nur der Bereich bw darf ausfallen */
      const spy = { ...db, collection: (n) => { if (n === 'werte') throw new Error('Testfehler werte'); return orig(n); }, doc: db.doc.bind(db) };
      const real = BL.store;
      BL.store = async () => spy;
      try { return await BL.snapshot.compute(); } finally { BL.store = real; }
    });
    expect(d.quellen.bw.fehler).toContain('Testfehler werte');
    expect(d.blut).toBeUndefined();
    expect(d.training).toBeTruthy(); expect(d.koerper.length).toBe(6); expect(d.supplements.gruppen.length).toBeGreaterThan(0);
  });

  test('D5: Leistung unter 300 ms bei 3000 hc_tage', async ({ page }) => {
    await openEmpty(page, FIX_NOW);
    const B = '2026-11-02';
    const types = [['Ruhepuls', 'Ruheherzfrequenz'], ['HRV', 'HRV (Nacht, RMSSD)'], ['Schritte', 'Schritte'], ['Gewicht', 'Gewicht'], ['Atmung', 'Atemfrequenz'], ['SpO2', 'SpO2'], ['Hauttemperatur', 'Hauttemperatur'], ['Verbrannte_Energie', 'Kalorien'], ['Puls', 'Puls']];
    const all = {};
    for (const [typ, feld] of types) Object.assign(all, tage(typ, feld, B, -333, 0, (i) => 50 + (i % 7)));
    expect(Object.keys(all).length).toBeGreaterThanOrEqual(3000);
    await put(page, 'hc_tage', all);
    await put(page, 'hc_schlaf', schlaf(B, -200, 0, 420));
    const sessions = {}; for (let i = 0; i < 120; i++) Object.assign(sessions, sess(day(B, -i * 2), `s${i}`));
    await put(page, 'sessions', sessions);
    const pz = {}; for (let i = 0; i < 60; i++) pz[day(B, -i)] = { datum: day(B, -i), z: [10, 30, 5, 2, 0], grenzen: [103, 115, 139, 157, 174] };
    await put(page, 'pz_tage', pz);
    const ms = await page.evaluate(async () => {
      const t = [];
      for (let i = 0; i < 5; i++) { const t0 = performance.now(); await BL.snapshot.build(); t.push(performance.now() - t0); }
      return t;
    });
    const sorted = ms.slice().sort((a, b) => a - b), median = sorted[2];
    console.log('Snapshot-Laufzeiten (ms):', ms.map((x) => Math.round(x)).join(', '));
    expect(median).toBeLessThan(300);
    expect(sorted[0]).toBeLessThan(300);
  });

  test('Auslöser: nach Gesundheitsabruf wird der Snapshot automatisch neu berechnet; unverändert schreibt nichts', async ({ page }) => {
    const errors = errorsOf(page);
    await openEmpty(page, THU_NOW);
    await seedRuhig(page);
    const first = await build(page);
    await put(page, 'hc_tage', tage('Ruhepuls', 'Ruheherzfrequenz', TODAY_THU, -6, 0, () => 62));
    await page.evaluate(() => BL.emit('health', { ok: ['Ruhepuls'], fehler: [], hinweise: [] }));
    await expect.poll(async () => (await page.evaluate(() => BL.storeAdmin.dump('snapshot'))).aktuell.koerper.find((t) => t.k === 'Ruhepuls').v, { timeout: 8000 }).toBe('62');
    /* nochmal ohne Datenänderung: Ereignis löst Berechnung aus, aber nichts wird geschrieben (erstellt bleibt) */
    const before = (await page.evaluate(() => BL.storeAdmin.dump('snapshot'))).aktuell.erstellt;
    await page.clock.setFixedTime(new Date(Date.parse(THU_NOW) + 60000));
    await page.evaluate(() => BL.emit('health', {}));
    await page.waitForTimeout(2500);
    const after = (await page.evaluate(() => BL.storeAdmin.dump('snapshot'))).aktuell.erstellt;
    expect(after).toBe(before);
    expect(first.version).toBe(4);
    expect(errors).toEqual([]);
  });
});

test.describe('Übersicht (ov)', () => {
  test('D5: Heute rendert aus dem Snapshot (Ringe, Hauptaktion, Hinweise, Türen), Datenstand im Sheet, Aktualisieren rechnet lokal neu', async ({ page }) => {
    const errors = errorsOf(page);
    await openFixture(page, FIX_NOW);
    const ov = page.locator('#host-ov');
    const snap = async () => (await page.evaluate(() => BL.storeAdmin.dump('snapshot'))).aktuell;
    /* D2: Vergleichszeilen in „Werte“: Erholung und Schlaf aus dem Heute-Block, Training ohne Plan ohne Ziel */
    await expect(ov.locator('#cmpBox .cmp-row')).toHaveCount(3);
    const h = (await snap()).heute;
    await expect(ov.locator('#cmpBox .cmp-row').nth(0).locator('.bl2-cmp > span')).toHaveText(String(h.erholung.score));
    await expect(ov.locator('#cmpBox .cmp-row').nth(1).locator('.bl2-cmp > span')).toHaveText(/^\d+:\d{2}/);
    /* Training: derselbe Ring wie die Start-Kachel im Training, „n/Ziel“ der letzten 7 Tage (W-OV); ohne Plan grau mit Zahl */
    const tr = h.training, fm = (n) => String(Math.round(n * 10) / 10).replace('.', ',');
    expect(typeof tr.tage7).toBe('number');
    if (tr.plan) {
      await expect(ov.locator('#cmpBox .cmp-row').nth(2).locator('.bl2-cmp > span')).toHaveText(new RegExp(`^${fm(tr.tage7)}\\s*Ziel ${fm(tr.ziel)}`));
      await expect(ov.locator('#cmpBox .cmp-row').nth(2).locator('.cmp-sub')).toHaveText('Einheiten pro Woche');
    } else {
      await expect(ov.locator('#cmpBox .cmp-row').nth(2).locator('.bl2-cmp small')).toHaveCount(0);
    }
    /* genau eine Hauptaktion */
    /* D2: genau ein Satz auf der Uhr und eine Zeile „Training“; die Hinweiszeile öffnet das Blatt mit allen Hinweisen (Pille zur Quelle) */
    await expect(ov.locator('.h3-kopf')).not.toHaveText('');
    await expect(ov.locator('#timeList [data-art="training"]')).toHaveCount(1);
    await ov.locator('#hintBox .bl2-hint').click();
    await expect(ov.locator('.sig-sheet .signal')).toHaveCount(3);
    await expect(ov.locator('.sig-sheet .signal .pill').first()).toBeVisible();
    await page.evaluate(() => BL.ui.closeAll());
    /* Türen: Ernährung, Blutwerte, Supplements (Einnahme heute), Körper */
    await expect(ov.locator('#doors .door #dv-food')).toHaveText('2.384 kcal');
    await expect(ov.locator('#doors .door #dc-food')).toContainText('Protein 138 von 150 g');
    await expect(ov.locator('#doors .door #dc-food')).toContainText('1 offen');
    await expect(ov.locator('#doors .door #dv-blood')).toHaveText('2 außerhalb');
    await expect(ov.locator('#doors .door #dc-blood')).toContainText('29 Marker');
    await expect(ov.locator('#doors .door #dv-supp')).toHaveText('Morgen – · Abend –');          /* Pakete Morgens und Sleep, noch nichts genommen */
    await expect(ov.locator('#doors .door #dc-supp')).toHaveText('8 aktiv');
    await expect(ov.locator('#doors .door #dv-body')).toHaveText('80,8 kg');
    await expect(ov.locator('#doors .door #dc-body')).toContainText('Gewicht');
    /* Datenstand je Quelle liegt im Sheet hinter dem i-Knopf */
    await expect(ov.locator('#sources')).toBeHidden();
    await ov.locator('#infoBtn').click();
    await expect(ov.locator('.sheet #sources .src')).toHaveCount(5);
    await expect(ov.locator('.sheet #sources')).toContainText('letzte Abnahme 24.10.');
    await page.keyboard.press('Escape');
    await expect(ov.locator('.sheet')).toHaveCount(0);
    /* kein Artifact-/Connector-Text */
    const text = await ov.innerText();
    expect(text).not.toMatch(/claude\.ai|Connector|geplante Aufgabe|Snapshot/i);
    /* Aktualisieren */
    const btn = ov.locator('#refresh');
    await expect(btn).toBeVisible();
    await page.clock.setFixedTime(new Date('2026-11-02T14:30:00Z'));
    await btn.click();
    await expect.poll(async () => (await snap()).erstellt).toBe('2026-11-02T14:30:00.000Z');
    await expect(ov.locator('#stand')).toContainText('15:30');
    /* Einnahme heute: Morgen-Paket genommen -> Haken (Symbol), Abend bleibt offen; Texte kommen aus dem Snapshot */
    await page.evaluate(() => BL.intake.log({ zeit: 'Morgens' }));
    await btn.click();
    await expect(ov.locator('#doors .door #dv-supp')).toHaveText('Morgen · Abend –');
    await expect(ov.locator('#doors .door #dv-supp [aria-label="Paket genommen"] svg')).toHaveCount(1);
    await expect(ov.locator('#doors .door #dv-supp [aria-label="Paket offen"]')).toHaveCount(1);
    expect((await snap()).supplements.heute).toMatchObject({ Morgens: true, Sleep: false });
    /* ohne Pakete (alter Snapshot ohne supplements.heute): wie bisher „n aktiv“ mit den Einnahmezeiten */
    await page.evaluate(async () => { const db = await BL.store(''); const d = (await db.doc('snapshot/aktuell').get()).data(); delete d.supplements.heute; await db.doc('snapshot/aktuell').set(d); });
    await expect(ov.locator('#doors .door #dv-supp')).toHaveText('8 aktiv');
    await expect(ov.locator('#doors .door #dc-supp')).toContainText('Morgens');
    expect(errors).toEqual([]);
  });

  test('Aktualisieren: die Bestätigung „Die Daten sind aktualisiert.“ bleibt sichtbar', async ({ page }) => {
    await openFixture(page, FIX_NOW);
    const ov = page.locator('#host-ov');
    await page.clock.setFixedTime(new Date('2026-11-02T14:30:00Z'));
    await ov.locator('#refresh').click();
    await expect(ov.locator('#msg')).toContainText('aktualisiert');
  });

  test.describe('englische Systemsprache', () => {
    test.use({ locale: 'en-US' });
    test('Supplements-Tür: Pakete „Morning“ und „Evening“ aus BL.t, Haken als Symbol mit englischer Textalternative', async ({ page }) => {
      await openFixture(page, FIX_NOW);
      const ov = page.locator('#host-ov');
      await expect(ov.locator('#doors .door #dv-supp')).toHaveText('Morning – · Evening –');
      await page.evaluate(() => BL.intake.log({ zeit: 'Morgens' }));
      await ov.locator('#refresh').click();
      await expect(ov.locator('#doors .door #dv-supp')).toHaveText('Morning · Evening –');
      await expect(ov.locator('#doors .door #dv-supp [aria-label="Package taken"] svg')).toHaveCount(1);
      await expect(ov.locator('#doors .door #dv-supp [aria-label="Package open"]')).toHaveCount(1);
    });
  });

  test('alter Snapshot (> 6 h) wird beim Start neu berechnet', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-02T20:00:00Z'));
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.snapshot && BL.storeAdmin);
    await loadFixture(page);                                                /* Fixture-Snapshot ist von 10:35 */
    await expect.poll(async () => (await page.evaluate(() => BL.storeAdmin.dump('snapshot'))).aktuell.erstellt, { timeout: 10000 }).toBe('2026-11-02T20:00:00.000Z');
  });
});

test.describe('Aniva-Karte und Downloads (bw, sp)', () => {
  test('D6: Karte mit Kennzeichnung, Pillen nach Fälligkeit, Link über BL.files.openUrl', async ({ page }) => {
    const errors = errorsOf(page);
    await openFixture(page, '2027-03-30T10:00:00Z', 'blutwerte');         /* letzte Abnahme 24.10.: 157 Tage her */
    const bw = page.locator('#host-bw');
    await bw.locator('[data-sheet="aniva"]').click();                       /* Aniva liegt im Sheet */
    await expect(bw.locator('#aniva-due .pill').first()).toBeVisible();
    await expect(bw.locator('.aniva-ref')).toContainText('Empfehlungslink');
    await expect(bw.locator('.aniva-ref')).toContainText('keine Mehrkosten');
    const horm = bw.locator('#aniva-due .pill', { hasText: 'Hormone' });
    await expect(horm).toHaveClass(/bad/);                                  /* Intervall 90 Tage + 60 */
    await expect(horm).toContainText('überfällig');
    const blut = bw.locator('#aniva-due .pill', { hasText: 'Blutbild' });
    await expect(blut).toHaveClass(/ok/);
    /* eigenes Intervall: Blutbild alle 150 Tage -> fällig */
    await page.evaluate(() => BL.store('').then((db) => db.doc('config/bluttest').set({ intervalle: { Blutbild: 150 } })));
    await expect(bw.locator('#aniva-due .pill', { hasText: 'Blutbild' })).toHaveClass(/warn/);
    await expect(bw.locator('#aniva-due .pill', { hasText: 'Blutbild' })).toContainText('fällig');
    /* Link: genau der Empfehlungslink, geöffnet über BL.files.openUrl */
    await page.evaluate(() => {
      window.__opened = []; const orig = BL.files.openUrl;
      window.open = (u, t, f) => { window.__opened.push([u, t, f]); return null; };
      window.__viaFiles = 0; BL.files.openUrl = function () { window.__viaFiles++; return orig.apply(this, arguments); };
    });
    await bw.locator('#aniva-go').click();
    await expect.poll(() => page.evaluate(() => window.__opened.length)).toBe(1);
    const call = await page.evaluate(() => ({ opened: window.__opened[0], via: window.__viaFiles, link: BL.LINKS.aniva }));
    expect(call.via).toBe(1);
    expect(call.opened[0]).toBe('https://anivahealth.com');
    expect(call.link).toBe('https://anivahealth.com');
    expect(call.opened[2]).toContain('noopener');
    /* Hinweise vor der Abnahme aufklappbar */
    await bw.locator('.aniva-prep summary').first().click();
    await expect(bw.locator('.aniva-prep').first()).toContainText('Nüchtern');
    expect(errors).toEqual([]);
  });

  test('Aniva-Karte ohne Werte: ein Hinweis statt vieler Pillen', async ({ page }) => {
    await openEmpty(page, FIX_NOW, 'blutwerte');
    const bw = page.locator('#host-bw');
    await bw.locator('[data-sheet="aniva"]').click();
    await expect(bw.locator('#aniva-due .pill')).toHaveCount(1);
    await expect(bw.locator('#aniva-due')).toContainText('Noch keine Werte');
    await expect(bw.locator('#aniva-go')).toBeVisible();
  });

  test('D7: Altersuhren ohne Geburtsdatum nennen das fehlende Datum, mit Datum rechnen sie', async ({ page }) => {
    await openFixture(page, FIX_NOW, 'blutwerte');
    const bw = page.locator('#host-bw');
    await expect(bw.locator('#clkDobNote')).toContainText('Geburtsdatum');
    await bw.locator('.seg[data-panels] [data-panel-for="altersuhren"]').click();   /* Altersuhren sind seit 1.9.0 ein Reiter (B2) */
    const noDob = await bw.locator('#clocks').innerText();
    expect(noDob).toContain('Geburtsdatum (Einstellungen)');
    expect(await page.evaluate(() => BL.clocks.chronoAt('2026-10-24'))).toBeNull();
    await page.evaluate(() => BL.config.save({ profile: { geburtsdatum: '1990-06-15' } }));
    expect(await page.evaluate(() => Math.floor(BL.clocks.chronoAt('2026-10-24')))).toBe(36);
  });

  test('D7: CSV-Export in bw und sp läuft über BL.files.saveText (Download-Attribut)', async ({ page }) => {
    const errors = errorsOf(page);
    await page.addInitScript(() => {
      window.__dlAttr = []; window.__saveText = [];
      const click = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { if (this.hasAttribute('download')) window.__dlAttr.push(this.getAttribute('download')); return click.apply(this, arguments); };
    });
    await openFixture(page, FIX_NOW, 'blutwerte');
    await page.evaluate(() => { const o = BL.files.saveText; BL.files.saveText = function (x) { window.__saveText.push(x.filename); return o.apply(this, arguments); }; });
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();      /* 1.7: CSV liegt im „+“-Blatt (eine Bereichs-Aktion neben Lupe und Profil) */
    let [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#host-bw').getByRole('button', { name: 'CSV exportieren' }).click()]);
    expect(dl.suggestedFilename()).toBe('blutwerte.csv');
    let csv = fs.readFileSync(await dl.path(), 'utf8');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"Datum";"Marker";"Wert"');
    expect(csv).toContain('Hämatokrit');
    await page.evaluate(() => BL.nav.go('supplements', { sub: 'aktuell' }));         /* Standardsegment ist „Heute“, der Export liegt in „Aktuell“ */
    await page.locator('#host-sp #exportFold > summary').click();                   /* D3 S: der Export liegt in der Faltzeile „Export“ */
    await page.waitForSelector('#host-sp #csv', { state: 'visible' });
    [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#host-sp #csv').click()]);
    expect(dl.suggestedFilename()).toBe('supplements_medikamente.csv');
    csv = fs.readFileSync(await dl.path(), 'utf8');
    expect(csv).toContain('"Name";"Kategorie";"Status"');
    expect(csv).toContain('Vitamin D3 2000 IE');
    const seen = await page.evaluate(() => ({ attr: window.__dlAttr, save: window.__saveText }));
    expect(seen.attr).toEqual(['blutwerte.csv', 'supplements_medikamente.csv']);
    expect(seen.save).toEqual(['blutwerte.csv', 'supplements_medikamente.csv']);
    expect(errors).toEqual([]);
  });
});

test.describe('Premium-Gates (Feature-Schalter aus WP-E, aktuell alles kostenlos)', () => {
  test('gesperrt: Altersuhren zeigen die Sperrkarte, Aniva-Link öffnet nicht, Auto-Abruf bleibt still; frei: alles wie gehabt', async ({ page }) => {
    const errors = errorsOf(page);
    await openEmpty(page, FX.now, 'uebersicht');
    await put(page, 'werte', { w1: { marker: 'hk', datum: '2026-10-20', wert: 45, q: '' } });
    await page.evaluate(() => { BL.premium.setTiers({ bioage: 'premium', aniva_link: 'premium', health_sync: 'premium' }); });
    expect(await page.evaluate(() => [BL.premium.has('bioage'), BL.premium.has('aniva_link'), BL.premium.has('health_sync')])).toEqual([false, false, false]);
    await go(page, 'blutwerte');
    const bw = page.locator('#host-bw');
    await bw.locator('.seg[data-panels] [data-panel-for="altersuhren"]').click();
    await expect(bw.locator('#clocks [data-premium-lock="bioage"]')).toBeVisible();
    /* Aniva-Karte (im Sheet) bleibt sichtbar und gekennzeichnet, das Öffnen ist gesperrt; die Zeile liegt im Reiter „Werte“ */
    await bw.locator('.seg[data-panels] [data-panel-for="werte"]').click();
    await bw.locator('[data-sheet="aniva"]').click();
    await expect(bw.locator('.aniva-ref')).toContainText('Empfehlungslink');
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
    await bw.locator('#aniva-go').click();
    await expect(page.locator('[data-premium-sheet="aniva_link"]')).toBeVisible();
    expect(await page.evaluate(() => window.__opened)).toEqual([]);
    /* Auto-Abruf: gesperrt = still übersprungen, frei = läuft */
    await page.evaluate((fx) => { BL.health.setMock(fx); window.__sync = 0; const o = BL.health.sync; BL.health.sync = function () { window.__sync++; return o.apply(this, arguments); }; }, { ...FX, connected: true });
    await page.evaluate(() => BL.health.setSettings({ autoSync: true }));
    expect(await page.evaluate(() => BL.health.autoSync('test'))).toBeNull();
    expect(await page.evaluate(() => window.__sync)).toBe(0);
    await page.evaluate(() => { BL.premium.setTiers({ bioage: 'free', aniva_link: 'free', health_sync: 'free' }); });
    await page.evaluate(() => BL.health.autoSync('test'));
    expect(await page.evaluate(() => window.__sync)).toBe(1);
    expect(errors).toEqual([]);
  });
});

test.describe('Snapshot: EEG-Schicht im Heute-Block (Paket E4)', () => {
  /* erfundene Zahlen: drei Paare Fitbit (EEG / Gerät: 60/40, 50/35, 55/38), Nacht 04.11. nur Gerät 30 min; 05.11. Muse-Nacht 62 min bei Gerät 41 min */
  const NIGHT = (w, tief, withEeg) => {
    const start = Date.parse(day(w, -1) + 'T23:00:00+01:00'), ende = start + 480 * 60000;
    return { id: `${w}_2300_google`, datum: w, start, ende, src: 'google', geraet: 'fitbit', tief, rem: 100, leicht: 300, wach: 28, sonst: 0, schlaf: tief + 400, quelle: 'health-connect', bett_min: 480, daten_min: tief + 428, ohneDaten_min: Math.max(0, 52 - tief), phasen: '' };
  };
  const eeg = (w, tief) => {
    const start = Date.parse(day(w, -1) + 'T23:05:00+01:00');
    return { id: `${day(w, -1)}T2305`, datum: day(w, -1), zeit: '23:05', t: start, dauer_min: 470, art: 'schlaf', quelle: 'manuell', geraet: 'muse_s',
      schlaf: { aufwachtag: w, start, ende: start + 470 * 60000, bett_min: 470, schlaf_min: tief + 400, tief, rem: 100, leicht: 300, wach: 30 } };
  };
  const hc = (o) => { const m = {}; Object.entries(o).forEach(([w, t]) => { const d = NIGHT(w, t); m[d.id] = d; }); return m; };
  const ee = (o) => { const m = {}; Object.entries(o).forEach(([w, t]) => { const d = eeg(w, t); m[d.id] = d; }); return m; };

  test('tief_min bleibt der Gerätewert, neu tief_eff_min und tief_quelle; Neubau nach „eeg“; Schalter aus', async ({ page }) => {
    const errors = errorsOf(page);
    await openEmpty(page, THU_NOW);
    await put(page, 'hc_schlaf', hc({ '2026-10-29': 40, '2026-10-30': 35, '2026-11-01': 38, '2026-11-04': 30 }));
    await put(page, 'eeg_sitzungen', ee({ '2026-10-29': 60, '2026-10-30': 50, '2026-11-01': 55 }));
    let s = (await build(page)).heute.schlaf;
    expect(s).toMatchObject({ datum: '2026-11-04', tief_min: 30, tief_quelle: 'kal' });
    expect(s.tief_eff_min).toBeGreaterThan(30);
    expect(s.tief.params).toMatchObject({ tief_quelle: 'kal', tief_geraet: 30, kal_n: 3 });
    expect(s.tief.unsicher).toBe(true);   // n = 3 < 5
    // Muse-Nacht für die letzte Nacht kommt dazu: Ereignis „eeg“ baut neu
    await put(page, 'hc_schlaf', hc({ '2026-11-05': 41 }));
    await put(page, 'eeg_sitzungen', ee({ '2026-11-05': 62 }));
    await page.evaluate(() => BL.emit('eeg', {}));
    await expect.poll(async () => (await page.evaluate(() => BL.storeAdmin.dump('snapshot'))).aktuell.heute.schlaf.tief_quelle, { timeout: 15000 }).toBe('eeg');
    s = (await page.evaluate(() => BL.storeAdmin.dump('snapshot'))).aktuell.heute.schlaf;
    expect(s).toMatchObject({ datum: '2026-11-05', tief_min: 41, tief_eff_min: 62, tief_quelle: 'eeg' });
    // Schalter aus (config/schlaf v2): nur Gerätewerte
    await page.evaluate(() => BL.sleepUi.config.save({ eeg_kalibrierung: false }));
    await expect.poll(async () => (await page.evaluate(() => BL.storeAdmin.dump('snapshot'))).aktuell.heute.schlaf.tief_quelle, { timeout: 15000 }).toBe('geraet');
    s = (await page.evaluate(() => BL.storeAdmin.dump('snapshot'))).aktuell.heute.schlaf;
    expect(s).toMatchObject({ tief_min: 41, tief_eff_min: 41 });
    expect(errors).toEqual([]);
  });
});
