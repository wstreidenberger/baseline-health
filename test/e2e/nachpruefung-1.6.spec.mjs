/* Nachprüfung der Abnahme 1.6.0 (07.11.2026, Stand 43a3572): eigene Belegtests, unabhängig von den Tests der Behebung.
   B1-Randfälle (ohne Änderung speichern, Vorlagenmenge geändert, Vorlage hin und zurück, nur Extras, Auto-Tag, Coach-Tag, Verschieben),
   W1 ohne Auto-Füllen, Sammelkarte bei 375/320 px mit 1, 3 und 7 offenen Tagen (Screenshots, Maße, Tastatur, Deutsch/Englisch), K7–K9.
   Feste Uhr 2026-11-08, synthetische Daten. Screenshots nach test-results/nachpruefung-1.6/ (nicht versioniert). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { getDoc, putDoc } from '../helpers/c-helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/nachpruefung-1.6');
fs.mkdirSync(OUT, { recursive: true });
const note = (name, data) => fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(data, null, 1));

const FOODS = {
  skyr: { name: 'Skyr', kategorie: 'Protein', portion: '150 g', kcal: 60, protein_g: 10, fett_g: 0.2, kh_g: 4, ballaststoffe_g: 0 },
  brot: { name: 'Vollkornbrot', kategorie: 'Getreide', portion: '1 Scheibe', kcal: 250, protein_g: 8, fett_g: 2, kh_g: 45, ballaststoffe_g: 7 },
  nuss: { name: 'Walnüsse', kategorie: 'Nüsse', portion: '30 g', kcal: 600, protein_g: 15, fett_g: 60, kh_g: 7, ballaststoffe_g: 7 }
};
const REF = { name: 'Standard', titel: 'Standard', version: 2, ziel_kcal: 2000, ziel_protein: 100, ziel_ballaststoffe: 30, mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] },
  { slot: 'abend', name: 'Abendessen', zeit: '19:00', items: [{ ref: 'brot', f: 2 }] }] };   // 870 kcal
const CUT = { name: 'Cut', titel: 'Cut', version: 1, ziel_kcal: 1800, ziel_protein: 120, ziel_ballaststoffe: 30, mahlzeiten: [
  { slot: 'mittag', name: 'Mittagessen', zeit: '12:30', items: [{ ref: 'nuss', f: 1 }] }] };   // 600 kcal
const ov = (page) => page.locator('#host-ov');
const er = (page) => page.locator('#host-er');
/* D3 E: die Sammelkarte liegt im Reiter Verlauf der Ernährung (#host-er), nicht mehr auf Heute */
const card = (page) => er(page).locator('[data-ext="er-check"] .erchk');
const goVerlauf = (page) => page.evaluate(() => BL.nav.go('ernaehrung', { sub: 'verlauf' }));
const go = (page, tok, opts) => page.evaluate(([t, o]) => { BL.nav.go(t, o || undefined); if (t === 'uebersicht') { (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); } }, [tok, opts || null]);   /* D2: Karten der Erweiterungen liegen im Abschnitt „Werte“ (zu): nach dem Wechsel öffnen */
const plain = (x) => JSON.parse(JSON.stringify(x));
const norm = (x) => Array.isArray(x) ? x.map(norm) : x && typeof x === 'object' ? Object.keys(x).sort().reduce((o, k) => { o[k] = norm(x[k]); return o; }, {}) : x;
const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
const diffKeys = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !same(a[k], b[k])).sort();

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size, height: 812 });
  await page.clock.setFixedTime(new Date(o.now || '2026-11-08T12:00:00+01:00'));
  await page.addInitScript((l) => { try { localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, o.lang || 'de');
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.autofill && BL.erCheck && BL.i18n && BL.i18n.isReady() && BL.toolsWrite);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } await BL.autofill.load(); BL.autofill.quiet = true; });
  await page.evaluate(async ([f, r, c]) => {
    const s = await BL.store(''); for (const [id, d] of Object.entries(f)) await s.doc('lebensmittel/' + id).set(d);
    await s.doc('beispieltag/standard').set(r); await s.doc('beispieltag/cut').set(c);
  }, [FOODS, REF, CUT]);
  return errors;
}
async function verlauf(page) {
  await go(page, 'ernaehrung');
  await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
  await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
}
async function openEdit(page, iso) {
  const c = er(page).locator('.vl-day[data-d="' + iso + '"]');
  await expect(c).toHaveCount(1);
  if (!(await c.evaluate((x) => x.classList.contains('open')))) await c.locator('.head').click();
  await c.locator('[data-edit]').click();
  await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
}
async function saveAndRead(page, iso) {
  await er(page).locator('#vlSaveBtn').click();
  await expect(er(page).locator('#vlModalBackdrop.open')).toHaveCount(0);   // saveVlLog schließt den Dialog erst nach dem Schreiben
  return plain(await getDoc(page, 'ernaehrung_log/' + iso));
}
const tool = (page, name, inp) => page.evaluate(async ([n, i]) => BL.toolsWrite.list().find((t) => t.name === n).execute(i), [name, inp]);
/** Summe wie die App sie rechnet (Werkzeug-Variante, gleiche Formel) */
const summeOf = (page, doc) => page.evaluate(async (d) => { const s = await BL.store(''); const foods = (await s.collection('lebensmittel').get()).docs.map((x) => Object.assign({ id: x.id }, x.data())); const E = BL.toolsWrite.er; const r = E.macroSum(E.itemsOf(d), foods); return { summe: r.sum, summe_hinweis: E.summeHinweis(r) }; }, doc);

test.describe('Nachprüfung B1: Randfälle', () => {
  const VOLL = (page) => (async () => {
    const base = { datum: '2026-11-04', referenz: 'standard', referenz_version: 2, ausgelassen: ['abend'], notiz: 'eigene Mengen', quelle: 'coach', erfasst: '2026-11-04T20:00:00.000Z',
      extra: [{ ref: 'nuss', f: 0.5, label: '15 g' }, { name: 'Pizza vom Italiener' }], mahlzeiten: [{ slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 1, label: '100 g' }] }],
      auswerten: false, geprueft: '2026-11-05T10:00:00.000Z', extras_manuell: true, zusatz: 'Feld eines anderen Schreibers' };
    Object.assign(base, await summeOf(page, base));   // Summe und Hinweis so, wie das Coach-Werkzeug sie schreibt
    await putDoc(page, 'ernaehrung_log/2026-11-04', base);
    await verlauf(page); await openEdit(page, '2026-11-04');
    return { base, neu: await saveAndRead(page, '2026-11-04') };
  })();

  test('N1 Ohne Änderung speichern: Mahlzeiten, Mengen, Extras, Summe, Merker bleiben (voller Tag, Coach-Herkunft)', async ({ page }) => {
    const errors = await start(page);
    const { base, neu } = await VOLL(page);
    note('N1-diff', { geaendert: diffKeys(base, neu), quelleNeu: neu.quelle });
    expect(neu.mahlzeiten).toEqual(base.mahlzeiten);
    expect(neu.extra).toEqual(base.extra);
    expect(neu.summe).toEqual(base.summe);
    expect(neu.ausgelassen).toEqual(base.ausgelassen);
    expect(neu.notiz).toBe(base.notiz);
    expect(neu.referenz).toBe(base.referenz);
    expect(neu.referenz_version).toBe(base.referenz_version);
    expect(neu.auswerten).toBe(false);
    expect(neu.extras_manuell).toBe(true);
    expect(neu.geprueft).toBeTruthy();
    expect(errors).toEqual([]);
  });

  /* Befund N-1 (Nachprüfung): Speichern ohne Änderung ändert quelle („coach“/„chat“ → „app“), rechnet summe_hinweis neu (eigener Text und
     Hinweis auf Name-Einträge gehen verloren) und verwirft unbekannte Felder. Auftrag: nur erfasst und geprueft dürfen sich ändern.
     Behoben in 1.7 (A6): test.fail entfernt. */
  test('N1b Befund: Speichern ohne Änderung ändert nur erfasst und geprueft', async ({ page }) => {
    await start(page);
    const { base, neu } = await VOLL(page);
    expect(diffKeys(base, neu).filter((k) => k !== 'erfasst' && k !== 'geprueft')).toEqual([]);
  });

  test('N2 Menge in der Vorlage nach dem Erfassen geändert: Bearbeiten und Verschieben behalten die Mengen des Tages', async ({ page }) => {
    await start(page);
    await page.evaluate(() => BL.autofill.set('er', { an: true, seit: '2026-11-05', vorlage: 'standard' }));
    await page.evaluate(() => BL.autofill.run('test'));
    const auto = plain(await getDoc(page, 'ernaehrung_log/2026-11-06'));
    expect(auto.quelle).toBe('auto');
    /* Vorlage ändern: Frühstück jetzt 3 Skyr statt 2 */
    await putDoc(page, 'beispieltag/standard', Object.assign(plain(REF), { version: 3, mahlzeiten: [{ ...REF.mahlzeiten[0], items: [{ ref: 'skyr', f: 3 }, { ref: 'brot', f: 1 }] }, REF.mahlzeiten[1]] }));
    await verlauf(page);
    await expect.poll(() => page.evaluate(() => { const r = BL.nav.root('er'); return !!r; })).toBe(true);
    await openEdit(page, '2026-11-06');
    await expect(er(page).locator('#vlMeals')).toContainText('370 kcal');   // Frühstück des Tages (2 Skyr + Brot), nicht 430 aus der neuen Vorlage
    await expect(er(page).locator('#vlOverwrite')).toContainText(/automatisch/);
    const neu = await saveAndRead(page, '2026-11-06');
    expect(neu.mahlzeiten).toEqual(auto.mahlzeiten);
    expect(neu.summe).toEqual(auto.summe);
    expect(neu.referenz_version).toBe(auto.referenz_version);
    note('N2-auto-diff', { geaendert: diffKeys(auto, neu) });
    /* Verschieben desselben Tages auf den 04.11. */
    await openEdit(page, '2026-11-06');
    await er(page).locator('#vlDatum').fill('2026-11-04');
    await er(page).locator('#vlSaveBtn').click();
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-04')).toBeTruthy();
    const umz = plain(await getDoc(page, 'ernaehrung_log/2026-11-04'));
    expect(umz.mahlzeiten).toEqual(auto.mahlzeiten);
    expect(await getDoc(page, 'ernaehrung_log/2026-11-06')).toBeNull();
    const cfg = plain(await getDoc(page, 'config/autofill'));
    expect(cfg.er.tomb).toContain('2026-11-06');
    note('N2-umzug-diff', { geaendert: diffKeys(neu, umz) });
  });

  test('N3 Vorlage im Dialog wechseln und zurückwechseln (vorhandene und gelöschte Vorlage)', async ({ page }) => {
    await start(page);
    const eigen = (datum, ref) => ({ datum, referenz: ref, referenz_version: 2, ausgelassen: ['abend'], extra: [], notiz: '', quelle: 'chat', erfasst: datum + 'T20:00:00.000Z',
      mahlzeiten: [{ slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 1, label: '100 g' }] }], summe: { kcal: 60, protein_g: 10, fett_g: 0.2, ges_fett_g: 0, kh_g: 4, zucker_g: 0, ballaststoffe_g: 0, salz_g: 0 } });
    const a = eigen('2026-11-03', 'standard'), b = eigen('2026-11-02', 'weg');
    await putDoc(page, 'ernaehrung_log/2026-11-03', a); await putDoc(page, 'ernaehrung_log/2026-11-02', b);
    await verlauf(page);
    for (const [iso, alt, orig] of [['2026-11-03', a, 'standard'], ['2026-11-02', b, '']]) {
      await openEdit(page, iso);
      await expect(er(page).locator('#vlRef')).toHaveValue(orig);
      await er(page).locator('#vlRef').selectOption('cut');
      await expect(er(page).locator('#vlMeals')).toContainText('Mittagessen');
      await expect(er(page).locator('#vlOverwrite')).toContainText('Referenztag geändert');
      await er(page).locator('#vlRef').selectOption(orig);
      await expect(er(page).locator('#vlMeals')).not.toContainText('Mittagessen');
      await expect(er(page).locator('#vlMeals')).toContainText('60 kcal');
      const neu = await saveAndRead(page, iso);
      expect(neu.mahlzeiten, iso).toEqual(alt.mahlzeiten);
      expect(neu.referenz, iso).toBe(alt.referenz);
      expect(neu.ausgelassen, iso).toEqual(alt.ausgelassen);
      expect(neu.summe.kcal, iso).toBe(60);
    }
    /* ausdrücklich andere Vorlage: Mahlzeiten der Vorlage, Referenz wechselt */
    await openEdit(page, '2026-11-03');
    await er(page).locator('#vlRef').selectOption('cut');
    await expect(er(page).locator('#vlMeals input:checked')).toHaveCount(0);   // bisheriges Verhalten: Mahlzeiten der neuen Vorlage stehen abgewählt zur Wahl
    await er(page).locator('#vlMeals .vl-meal').filter({ hasText: 'Mittagessen' }).locator('input').check();
    const neu = await saveAndRead(page, '2026-11-03');
    expect(neu.referenz).toBe('cut');
    expect(neu.mahlzeiten.map((m) => m.slot)).toEqual(['mittag']);
  });

  test('N4 Tag mit nur Extras (basis „offen“, wie log_meal ihn anlegt): ohne Änderung und mit Nachtragen', async ({ page }) => {
    const errors = await start(page);
    await tool(page, 'log_meal', { datum: '2026-11-05', items: [{ ref: 'nuss', f: 0.5, menge_text: '15 g' }], mahlzeit: 'Snack' });
    const alt = plain(await getDoc(page, 'ernaehrung_log/2026-11-05'));
    expect(alt.basis).toBe('offen'); expect(alt.quelle).toBe('coach');
    await verlauf(page); await openEdit(page, '2026-11-05');
    await expect(er(page).locator('#vlMeals input:checked')).toHaveCount(0);
    const neu = await saveAndRead(page, '2026-11-05');
    note('N4-diff', { geaendert: diffKeys(alt, neu) });
    expect(neu.basis).toBe('offen');
    expect(neu.mahlzeiten).toEqual([]);
    expect(neu.extra).toEqual(alt.extra);
    expect(neu.ausgelassen).toEqual(alt.ausgelassen);
    expect(neu.summe).toEqual(alt.summe);
    /* Nachtragen: Frühstück der Vorlage anhaken */
    await openEdit(page, '2026-11-05');
    await er(page).locator('#vlMeals .vl-meal').filter({ hasText: 'Frühstück' }).locator('input').check();
    const n2 = await saveAndRead(page, '2026-11-05');
    expect(n2.basis).toBeUndefined();
    expect(n2.mahlzeiten.map((m) => m.slot)).toEqual(['fruehstueck']);
    expect(n2.ausgelassen).toEqual(['abend']);
    expect(n2.extra).toEqual(alt.extra);
    expect(errors).toEqual([]);
  });

  /* Befund N-2 (Nachprüfung): Ein Tag ohne Vorlage (referenz leer; log_meal ohne Referenztag, fremde Schreiber) lässt sich nicht speichern,
     verschieben oder über „Nachtragen“ ergänzen: Toast „Referenztag fehlt.“, der Dialog bleibt offen. Behoben in 1.7 (A6). */
  test('N5 Befund: Tag ohne Vorlage (referenz leer) lässt sich ohne Änderung speichern', async ({ page }) => {
    await start(page);
    const alt = { datum: '2026-11-05', referenz: '', ausgelassen: [], extra: [{ ref: 'nuss', f: 0.5, label: 'Snack · 15 g' }], mahlzeiten: [], notiz: '', quelle: 'coach', erfasst: '2026-11-05T18:00:00.000Z', basis: 'offen',
      summe: { kcal: 300, protein_g: 7.5, fett_g: 30, ges_fett_g: 0, kh_g: 3.5, zucker_g: 0, ballaststoffe_g: 3.5, salz_g: 0 } };
    await putDoc(page, 'ernaehrung_log/2026-11-05', alt);
    await verlauf(page); await openEdit(page, '2026-11-05');
    await expect(er(page).locator('#vlRef')).toHaveValue('');
    await er(page).locator('#vlSaveBtn').click();
    await page.waitForTimeout(500);
    const toastTxt = await page.evaluate(() => { const t = BL.nav.root('er').querySelector('#toast'); return t && t.classList.contains('show') ? t.textContent : ''; });
    const doc = plain(await getDoc(page, 'ernaehrung_log/2026-11-05'));
    const offen = await er(page).locator('#vlModalBackdrop.open').count();
    note('N5', { dialogOffen: offen, toast: toastTxt, unveraendert: same(doc, alt) });
    expect(offen, 'Dialog schließt nach dem Speichern').toBe(0);
  });

  test('N6 Coach-Tag (log_day mit Name-Eintrag): ohne Änderung speichern', async ({ page }) => {
    await start(page);
    await tool(page, 'log_day', { datum: '2026-11-03', ausgelassen: ['abend'], extra: [{ name: 'Pizza vom Italiener' }, { ref: 'nuss', f: 0.5, menge_text: '15 g' }], notiz: 'vom Coach' });
    const alt = plain(await getDoc(page, 'ernaehrung_log/2026-11-03'));
    expect(alt.quelle).toBe('coach');
    await verlauf(page); await openEdit(page, '2026-11-03');
    const neu = await saveAndRead(page, '2026-11-03');
    note('N6-diff', { geaendert: diffKeys(alt, neu), quelleNeu: neu.quelle, hinweisGleich: alt.summe_hinweis === neu.summe_hinweis });
    expect(neu.mahlzeiten).toEqual(alt.mahlzeiten);
    expect(neu.extra).toEqual(alt.extra);
    expect(neu.summe).toEqual(alt.summe);
    expect(neu.notiz).toBe('vom Coach');
  });
});

/* ---------- Sammelkarte ---------- */
const dayDoc = (datum, kcal) => ({ datum, referenz: 'standard', referenz_version: 2, ausgelassen: kcal >= 870 ? [] : ['abend'], extra: [], notiz: '', quelle: 'app', erfasst: datum + 'T20:00:00.000Z',
  mahlzeiten: kcal >= 870 ? plain(REF.mahlzeiten) : [{ slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 1 }] }], summe: { kcal, protein_g: 10 } });
const TAGE = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'];
/** n offene Tage (neueste zuerst offen): abwechselnd „nicht erfasst“ und „wenig“; die übrigen voll; dazu ein erfasster Tag vor dem Fenster */
async function seedOffen(page, n) {
  await putDoc(page, 'ernaehrung_log/2026-10-30', dayDoc('2026-10-30', 870));
  const offen = TAGE.slice(7 - n);
  for (const [i, d] of TAGE.entries()) {
    if (!offen.includes(d)) { await putDoc(page, 'ernaehrung_log/' + d, dayDoc(d, 870)); continue; }
    if (i % 2 === 0) await putDoc(page, 'ernaehrung_log/' + d, dayDoc(d, 60));   // sonst leer (kein Dokument)
  }
  return offen;
}
async function heuteMitKarte(page, n) {
  const offen = await seedOffen(page, n);
  await goVerlauf(page);
  await page.evaluate(() => BL.erCheck.pruefen('test'));
  await expect(card(page)).toBeVisible();
  await page.addStyleTag({ content: '#dock{visibility:hidden!important}#toasts{display:none!important}' });
  return offen;
}
async function masse(page) {
  return page.evaluate(() => {
    const r = BL.nav.root('er'), c = r.querySelector('[data-ext="er-check"] .erchk'), cr = c.getBoundingClientRect();
    const btns = Array.from(c.querySelectorAll('button')).map((b) => { const x = b.getBoundingClientRect(); return { t: b.textContent.trim(), h: Math.round(x.height), w: Math.round(x.width), rechts: Math.round(x.right) }; });
    return { hoehe: Math.round(cr.height), breite: Math.round(cr.width), rechts: Math.round(cr.right), zeilen: c.querySelectorAll('.erchk-row').length, rest: (c.querySelector('.erchk-rest') || {}).textContent || '',
      kopf: (c.querySelector('p.small') || {}).textContent || '', fuss: (c.querySelector('.fuss') || {}).textContent || '', btns, quer: document.documentElement.scrollWidth > window.innerWidth,
      clip: Array.from(c.querySelectorAll('.erchk-d b, .erchk-d .small, button')).some((e) => e.scrollWidth > e.offsetWidth + 1),
      clipWo: Array.from(c.querySelectorAll('.erchk-d b, .erchk-d .small, button')).filter((e) => e.scrollWidth > e.offsetWidth + 1).map((e) => e.className + ':' + e.textContent.trim() + ':' + e.scrollWidth + '>' + e.offsetWidth) };
  });
}

for (const lang of ['de', 'en']) {
  for (const size of [375, 320]) {
    for (const n of [1, 3, 7]) {
      test(`N7 Sammelkarte ${lang} ${size} px, ${n} offene Tage: Höhe, Tippflächen, kein Abschneiden`, async ({ page }) => {
        const errors = await start(page, { size, lang });
        const offen = await heuteMitKarte(page, n);
        await page.waitForTimeout(1200);   // Nachlauf der Prüfung (Snapshot-Auslöser 500 ms) abwarten, dann steht die Karte
        await expect.poll(async () => (await masse(page)).zeilen).toBe(Math.min(3, n));
        const m = await masse(page);
        await card(page).screenshot({ path: path.join(OUT, `karte-${lang}-${size}-${n}.png`) });
        note(`N7-${lang}-${size}-${n}`, m);
        expect(m.hoehe).toBeLessThanOrEqual(400);
        expect(m.quer).toBe(false);
        expect(m.clip, JSON.stringify(m.clipWo)).toBe(false);
        for (const b of m.btns) { expect(b.h, b.t).toBeGreaterThanOrEqual(43.9); expect(b.rechts, b.t).toBeLessThanOrEqual(size); }
        const reihen = await card(page).locator('.erchk-row').evaluateAll((x) => x.map((e) => e.getAttribute('data-d')));
        expect(reihen).toEqual(offen.slice().reverse().slice(0, 3));   // neueste zuerst
        if (n === 7) expect(m.rest).toMatch(lang === 'de' ? /4 weitere Tage/ : /4 more days/);
        expect(errors).toEqual([]);
      });
    }
  }
}

test('N8 „⋯“-Blatt und „Alle zeigen“ (375 und 320 px, de/en): Inhalt, Tippflächen, Tastatur und Fokus', async ({ page }) => {
  const errors = await start(page, { size: 375 });
  await heuteMitKarte(page, 7);
  await page.waitForTimeout(1500);   // Nachläufe der Prüfung und das Neuzeichnen von Heute abwarten
  /* ⋯ eines leeren Tages (07.11. ist „wenig“, 06.11. leer) */
  const row06 = card(page).locator('.erchk-row[data-d="2026-11-06"]');
  await expect(row06).toContainText('nicht erfasst');
  await expect(row06.locator('.erchk-main')).toHaveText('Erfassen');
  const more06 = row06.locator('[data-act="mehr"]');
  await expect(more06).toHaveAttribute('aria-label', 'Weitere Antworten');
  /* Tastatur: Fokus auf ⋯, Enter öffnet das Blatt */
  await more06.focus(); await page.keyboard.press('Enter');
  const sh = er(page).locator('.sheet.erchk-sheet');
  await expect(sh).toBeVisible();
  await expect(sh.locator('button[data-act]')).toHaveText(['Nach Vorlage erfassen', 'Nicht auswerten']);
  await expect(sh).not.toContainText('Passt so');
  const fokusImBlatt = await page.evaluate(() => { const r = BL.nav.root('er'); const a = r.activeElement || document.activeElement; return !!(a && a.closest && a.closest('.sheet')); });
  await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, 'blatt-mehr-leer-375.png') });
  await page.keyboard.press('Escape');
  await expect(sh).toHaveCount(0);
  const fokusZurueck = await page.evaluate(() => { const r = BL.nav.root('er'); const a = r.activeElement; return a ? (a.getAttribute('data-act') || a.tagName) + '@' + ((a.closest('[data-d]') || {}).getAttribute ? a.closest('[data-d]').getAttribute('data-d') : '') : 'keiner'; });
  /* ⋯ eines „wenig“-Tages: Passt so, Nicht auswerten */
  const row07 = card(page).locator('.erchk-row[data-d="2026-11-07"]');
  await expect(row07.locator('.erchk-main')).toHaveText('Nachtragen');
  await row07.locator('[data-act="mehr"]').click();
  await expect(sh.locator('button[data-act]')).toHaveText(['Passt so', 'Nicht auswerten']);
  for (const h of await sh.locator('button').evaluateAll((x) => x.map((b) => b.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(43.9);
  await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, 'blatt-mehr-wenig-375.png') });
  /* „Passt so“ über die Tastatur: Fokus danach */
  await sh.locator('[data-act="ok"]').focus(); await page.keyboard.press('Enter');
  await expect.poll(async () => !!(await getDoc(page, 'ernaehrung_log/2026-11-07')).geprueft).toBe(true);
  await expect(card(page).locator('.erchk-row[data-d="2026-11-07"]')).toHaveCount(0);
  const fokusNachAntwort = await page.evaluate(() => { const r = BL.nav.root('er'); const a = r.activeElement || document.activeElement; return a ? a.tagName + (a.className ? '.' + String(a.className).split(' ').join('.') : '') : 'keiner'; });
  /* Alle zeigen: 6 Tage, je Zeile alle Antworten */
  await card(page).locator('[data-act="alle"]').click();
  await expect(sh.locator('.erchk-row')).toHaveCount(6);
  await expect(sh).toContainText('Nicht erfasst heißt nicht, dass du nichts gegessen hast');
  const shM = await sh.evaluate((s) => ({ h: Math.round(s.getBoundingClientRect().height), scroll: s.scrollHeight > s.clientHeight, minBtn: Math.min(...Array.from(s.querySelectorAll('button')).map((b) => b.getBoundingClientRect().height)), quer: s.scrollWidth > s.clientWidth }));
  await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, 'blatt-alle-375.png') });
  expect(shM.minBtn).toBeGreaterThanOrEqual(43.9);
  expect(shM.quer).toBe(false);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 320, height: 812 });
  await card(page).locator('[data-act="alle"]').click();
  const sh320 = await sh.evaluate((s) => ({ quer: s.scrollWidth > s.clientWidth, minBtn: Math.min(...Array.from(s.querySelectorAll('button')).map((b) => b.getBoundingClientRect().height)) }));
  await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, 'blatt-alle-320.png') });
  expect(sh320.quer).toBe(false);
  expect(sh320.minBtn).toBeGreaterThanOrEqual(43.9);   // Unterpixel-Rundung (43,9999)
  await page.keyboard.press('Escape');
  note('N8', { fokusImBlatt, fokusZurueck, fokusNachAntwort, alle375: shM, alle320: sh320 });
  expect(fokusImBlatt).toBe(true);
  expect(fokusZurueck).toBe('mehr@2026-11-06');
  expect(fokusNachAntwort, 'N-3: Fokus nach der Antwort nicht auf body').not.toMatch(/^BODY|^null|keiner/);
  expect(errors).toEqual([]);
});

test('N9 Englisch: Karte, ⋯-Blatt und „Alle zeigen“ vollständig übersetzt', async ({ page }) => {
  await start(page, { size: 375, lang: 'en' });
  await heuteMitKarte(page, 7);
  const txt = await card(page).innerText();
  await card(page).locator('.erchk-row[data-d="2026-11-07"] [data-act="mehr"]').click();
  const sh = er(page).locator('.sheet.erchk-sheet');
  const shTxt = await sh.innerText();
  await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, 'blatt-mehr-en-375.png') });
  await page.keyboard.press('Escape');
  await card(page).locator('[data-act="alle"]').click();
  const alleTxt = await sh.innerText();
  await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, 'blatt-alle-en-375.png') });
  note('N9', { txt, shTxt, alleTxt });
  const all = txt + '\n' + shTxt + '\n' + alleTxt;
  expect(all).not.toMatch(/erchk\.|Nachtragen|Erfassen|Passt so|Nicht auswerten|nicht erfasst|Vorlage|weitere|Alle zeigen|Gilt nur/);
  expect(txt).toMatch(/Show all/); expect(shTxt).toMatch(/Fine as is/); expect(shTxt).toMatch(/Exclude day/); expect(alleTxt).toMatch(/does not mean you ate nothing/);
});

test('N10 W1 Gegenprobe: Auto-Füllen aus, leerer Vortag: Karte erscheint (W1-Sperre greift nur bei eingeschaltetem Auto-Füllen)', async ({ page }) => {
  await start(page, { now: '2026-11-08T08:00:00+01:00' });
  for (const d of TAGE.slice(0, 6)) await putDoc(page, 'ernaehrung_log/' + d, dayDoc(d, 870));
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.erCheck && BL.autofill && BL.nav && BL.i18n && BL.i18n.isReady());
  await goVerlauf(page);
  await expect(card(page)).toBeVisible({ timeout: 5000 });
  await expect(card(page).locator('.erchk-row[data-d="2026-11-07"]')).toHaveCount(1);
});

test('N11 K7 Kontrast „nicht ausgewertet“, K8 Datumsfeld bei 320 px, K9 keine Bedienelemente im Link', async ({ page }) => {
  await start(page, { size: 320 });
  await putDoc(page, 'ernaehrung_log/2026-11-05', Object.assign(dayDoc('2026-11-05', 870), { auswerten: false }));
  await verlauf(page);
  const k7 = await page.evaluate(() => {
    const r = BL.nav.root('er'), h = r.querySelector('.vl-day.aus .head');
    const rgb = (s) => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
    let el = h, bg = 'rgba(0, 0, 0, 0)'; while (el && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) { bg = getComputedStyle(el).backgroundColor; el = el.parentElement || (el.getRootNode() && el.getRootNode().host); }
    const ratio = (sel) => { const e = h.querySelector(sel); const f = rgb(getComputedStyle(e).color), b = rgb(bg); const L1 = lum(f), L2 = lum(b); return Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100; };
    return { op: getComputedStyle(h).opacity, dt: ratio('.dt'), kc: ratio('.kc'), chip: h.querySelector('.vl-chips') ? ratio('.vl-chips') : null };
  });
  const c = er(page).locator('.vl-day[data-d="2026-11-05"]');
  if (!(await c.evaluate((x) => x.classList.contains('open')))) await c.locator('.head').click();
  await c.locator('[data-edit]').click();
  const k8 = await page.evaluate(() => { const r = BL.nav.root('er'), d = r.querySelector('#vlDatum').getBoundingClientRect(), m = r.querySelector('#vlModalBackdrop .modal, #vlModalBackdrop [role=dialog], #vlModalBackdrop > div').getBoundingClientRect(); return { datumRechts: Math.round(d.right), dialogRechts: Math.round(m.right), breite: Math.round(d.width) }; });
  await page.screenshot({ path: path.join(OUT, 'dialog-320.png') });
  await er(page).locator('#vlCancelBtn').click();
  await go(page, 'uebersicht');
  const k9 = await page.evaluate(() => { const r = BL.nav.root('ov'); return { links: r.querySelectorAll('.score-link').length, verschachtelt: r.querySelectorAll('a button, a a, a [role=button]').length }; });
  note('N11', { k7, k8, k9 });
  expect(k7.op).toBe('1');
  expect(k7.dt).toBeGreaterThanOrEqual(4.5); expect(k7.kc).toBeGreaterThanOrEqual(4.5);
  expect(k8.datumRechts).toBeLessThanOrEqual(k8.dialogRechts);
  expect(k9.verschachtelt).toBe(0);
});
