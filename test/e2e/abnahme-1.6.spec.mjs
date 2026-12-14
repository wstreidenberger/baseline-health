/* Abnahme 1.6.0 (07.11.2026, Opus): Belege für die Befunde in docs/TESTREPORT.md, Abschnitt „Abnahme 1.6.0“, und Screenshots bei 375 und 320 px.
   Nur synthetische Daten, kein Netzwerk. Screenshots und Messwerte nach test-results/abnahme-1.6/ (nicht versioniert).
   Befund-Tests (A-1 bis A-6) liefen am Stand 58d35cf als test.fail(); nach der Behebung (Abschnitt „Behebung Abnahme 1.6.0“ in docs/TESTREPORT.md) sind sie normale Tests. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { getDoc, putDoc } from '../helpers/c-helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/abnahme-1.6');
fs.mkdirSync(OUT, { recursive: true });
const GH = JSON.parse(fs.readFileSync(new URL('../fixtures/sleep-nights.json', import.meta.url), 'utf8'));
const PZ = JSON.parse(fs.readFileSync(new URL('../fixtures/pz-naechte-sample.json', import.meta.url), 'utf8'));

const FOODS = {
  skyr: { name: 'Skyr', kategorie: 'Protein', portion: '150 g', kcal: 60, protein_g: 10, fett_g: 0.2, kh_g: 4, ballaststoffe_g: 0 },
  brot: { name: 'Vollkornbrot', kategorie: 'Getreide', portion: '1 Scheibe', kcal: 250, protein_g: 8, fett_g: 2, kh_g: 45, ballaststoffe_g: 7 }
};
const REF = { name: 'Standard', titel: 'Standard', version: 2, ziel_kcal: 2000, ziel_protein: 100, ziel_ballaststoffe: 30, mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] },
  { slot: 'abend', name: 'Abendessen', zeit: '19:00', items: [{ ref: 'brot', f: 2 }] }] };   // 870 kcal
const dayDoc = (datum, kcal, patch = {}) => Object.assign({
  datum, referenz: 'standard', referenz_version: 2, ausgelassen: [], extra: [], notiz: '', quelle: 'app', erfasst: datum + 'T20:00:00.000Z',
  mahlzeiten: kcal >= 870 ? REF.mahlzeiten.map((m) => ({ ...m })) : [], summe: { kcal, protein_g: 30 }
}, patch);

const ov = (page) => page.locator('#host-ov');
const er = (page) => page.locator('#host-er');
const card = (page) => page.locator('#host-er').locator('[data-ext="er-check"] .erchk');
const go = (page, tok, opts) => page.evaluate(([t, o]) => { BL.nav.go(t, o || undefined); if (t === 'uebersicht') { (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); } }, [tok, opts || null]);   /* D2: Karten der Erweiterungen liegen im Abschnitt „Werte“ (zu): nach dem Wechsel öffnen */
/* D3 E: die Sammelkarte „n Tage prüfen“ liegt im Reiter Verlauf der Ernährung (Slot ernaehrung:verlauf:rows), nicht mehr auf Heute */
const goVerlauf = (page) => page.evaluate(() => BL.nav.go('ernaehrung', { sub: 'verlauf' }));
const shot = (page, name, o = {}) => page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: !!o.full });
/** Dock für Element-Screenshots ausblenden (er liegt fest über dem unteren Rand) */
const ohneDock = (page) => page.addStyleTag({ content: '#dock{visibility:hidden!important}' });
const note = (name, data) => fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(data, null, 1));

/** App mit fester Uhr öffnen, Datenbank leeren, Lebensmittel und Vorlage „standard“ anlegen; optional die Schlaf-Beispielnächte (Aufwachtage 07.–09.01.2026) */
async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size, height: 812 });
  await page.clock.setFixedTime(new Date(o.now || '2026-01-10T12:00:00+01:00'));
  await page.addInitScript((l) => { try { localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, o.lang || 'de');
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.autofill && BL.erCheck && BL.i18n && BL.i18n.isReady() && BL.sleepUi && BL.snapshot);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } await BL.autofill.load(); BL.autofill.quiet = true; });
  await page.evaluate(async ([f, r]) => { const s = await BL.store(''); for (const [id, d] of Object.entries(f)) await s.doc('lebensmittel/' + id).set(d); await s.doc('beispieltag/standard').set(r); }, [FOODS, REF]);
  if (o.sleep) {
    await page.evaluate(async ({ gh, pz, kal }) => {
      const hc = {}; BL.healthMap.sleepDocs(gh, { quelle: 'health-connect' }).forEach((d) => { hc[d.id] = d; });
      await BL.storeAdmin.bulkSet('hc_schlaf', hc);
      const nights = {}; pz.forEach((n) => { nights[n.datum] = Object.assign({ start: n.fitbit.start, ende: n.fitbit.ende }, n); });
      await BL.storeAdmin.bulkSet('pz_naechte', nights);
      await BL.storeAdmin.bulkSet('pz_kalibrierung', { aktuell: kal });
      await BL.config.save({ profile: { geburtsdatum: '1995-05-05', geschlecht: 'm' } });
    }, { gh: GH, pz: PZ.naechte, kal: PZ.kalibrierung });
  }
  return errors;
}
/** Fünf offene Tage im Fenster 03.–09.01.2026: zwei unter 70 % (einer nur Extras), drei leer */
async function seedFuenf(page) {
  await putDoc(page, 'ernaehrung_log/2026-01-03', dayDoc('2026-01-03', 400));
  await putDoc(page, 'ernaehrung_log/2026-01-05', dayDoc('2026-01-05', 870));
  await putDoc(page, 'ernaehrung_log/2026-01-06', dayDoc('2026-01-06', 300, { basis: 'offen' }));
  await putDoc(page, 'ernaehrung_log/2026-01-09', dayDoc('2026-01-09', 870));
}
async function heuteMitKarte(page, n) {
  await page.evaluate(async () => { await BL.snapshot.build(); });
  await goVerlauf(page);
  await page.evaluate(() => BL.erCheck.pruefen('abnahme'));
  await expect(card(page)).toBeVisible();
  await expect(card(page).locator('.erchk-row')).toHaveCount(Math.min(n, 3));   /* Sammelkarte zeigt höchstens 3 Zeilen */
  await page.waitForTimeout(400);
}
const cardHeight = (page) => card(page).evaluate((el) => Math.round(el.getBoundingClientRect().height));
const pageHeight = (page) => page.evaluate(() => document.documentElement.scrollHeight);

/** Kleinste Tippfläche und Querscroll in einem Shadow-Root */
function scan(page, host, sel) {
  return page.evaluate(([h, s]) => {
    const root = document.getElementById(h).shadowRoot, out = { klein: [], querscroll: document.documentElement.scrollWidth > window.innerWidth };
    root.querySelectorAll(s).forEach((el) => {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
      if (r.width < 43.5 || r.height < 43.5) out.klein.push(`${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    });
    return out;
  }, [host, sel]);
}

test.describe('Abnahme 1.6.0: Screenshots und Maße', () => {
  for (const size of [375, 320]) {
    test(`Heute mit Sammelkarte (5 offene Tage, 3 Zeilen) und Schlaf-Chip, ${size} px, de`, async ({ page }) => {
      const errors = await start(page, { size, sleep: true });
      await seedFuenf(page);
      await heuteMitKarte(page, 5);
      const m = { size, karte: await cardHeight(page), seite: await pageHeight(page), tipp: await scan(page, 'host-er', '.erchk button') };
      await shot(page, `heute-karte-${size}`, { full: true });
      await ohneDock(page);
      await card(page).screenshot({ path: path.join(OUT, `karte-ist-${size}.png`) });
      await go(page, 'uebersicht');   /* der Schlaf-Chip bleibt auf Heute, die Karte liegt seit D3 E im Verlauf */
      m.tipp.chip = await scan(page, 'host-ov', '[data-sleep-src]');
      await ov(page).locator('#cmpBox').screenshot({ path: path.join(OUT, `chip-${size}.png`) });
      note(`heute-karte-${size}`, m);
      expect(m.tipp.querscroll).toBe(false);   /* Tippflächen: Befund A-5 */
      expect(errors).toEqual([]);
    });
  }

  test('Heute mit Sammelkarte, 320 px, en', async ({ page }) => {
    const errors = await start(page, { size: 320, sleep: true, lang: 'en' });
    await seedFuenf(page);
    await heuteMitKarte(page, 5);
    await ohneDock(page);
    await card(page).screenshot({ path: path.join(OUT, 'karte-ist-320-en.png') });
    const kartenText = await card(page).innerText(), kartenHoehe = await cardHeight(page);
    await go(page, 'uebersicht');
    await ov(page).locator('#cmpBox').screenshot({ path: path.join(OUT, 'chip-320-en.png') });
    note('heute-karte-320-en', { karte: kartenHoehe, text: kartenText });
    expect(errors).toEqual([]);
  });

  for (const size of [375, 320]) {
    test(`Ernährung: Tag bearbeiten mit Datum, Ersetzen-Blatt, Verlauf „nicht ausgewertet“, ${size} px`, async ({ page }) => {
      const errors = await start(page, { size });
      await seedFuenf(page);
      await putDoc(page, 'ernaehrung_log/2026-01-08', dayDoc('2026-01-08', 870, { auswerten: false }));
      await go(page, 'ernaehrung');
      await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
      await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
      const aus = er(page).locator('.vl-day[data-d="2026-01-08"]');
      if (!(await aus.evaluate((c) => c.classList.contains('open')))) await aus.locator('.head').click();
      await page.waitForTimeout(300);
      await aus.screenshot({ path: path.join(OUT, `verlauf-aus-${size}.png`) });
      const acts = await scan(page, 'host-er', '.vl-day[data-d="2026-01-08"] .acts button');
      /* Kontrast des Chips „nicht ausgewertet“ in der gedimmten Kopfzeile (opacity .6): Textfarbe gegen den ersten deckenden Hintergrund, mit Deckkraft gemischt */
      const kontrast = await aus.locator('.vl-chip.skip').evaluate((el) => {
        const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
        let op = 1, n = el; while (n && n.nodeType === 1) { op *= Number(getComputedStyle(n).opacity); n = n.parentElement || (n.getRootNode() && n.getRootNode().host); }
        let b = el, bg = null; while (b && b.nodeType === 1) { const c = rgb(getComputedStyle(b).backgroundColor); if (c.length >= 3 && (c.length < 4 || c[3] > 0.9)) { bg = c; break; } b = b.parentElement || (b.getRootNode() && b.getRootNode().host); }
        bg = bg || [0, 0, 0];
        const fg = rgb(getComputedStyle(el).color), a = (fg[3] == null ? 1 : fg[3]) * op;
        const mix = fg.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a));
        const L = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
        const l1 = L(mix), l2 = L(bg); return { opacity: op, ratio: Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100 };
      });
      await aus.locator('[data-edit]').click();
      await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
      await er(page).locator('#vlDatum').fill('2026-01-09');
      await page.waitForTimeout(200);
      const datumFeld = await er(page).locator('#vlDatum').evaluate((el) => { const r = el.getBoundingClientRect(), m = el.closest('.modal').getBoundingClientRect(); return { breite: Math.round(r.width), ragtHinaus: r.right > m.right + 0.5 || r.right > window.innerWidth + 0.5 || el.scrollWidth > el.clientWidth + 1 }; });
      await shot(page, `tag-bearbeiten-${size}`);
      await er(page).locator('#vlSaveBtn').click();
      await expect(er(page).locator('[data-vl="ersetzen"]')).toBeVisible();
      await page.waitForTimeout(300);
      await shot(page, `ersetzen-blatt-${size}`);
      const blatt = await scan(page, 'host-er', '[data-vl]');
      await er(page).locator('[data-vl="abbrechen"]').click();
      await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
      note(`ernaehrung-${size}`, { acts, blatt, kontrast, datumFeld });
      expect(kontrast.ratio).toBeGreaterThanOrEqual(4.5);   /* K7: Chip „nicht ausgewertet“ */
      expect(datumFeld.ragtHinaus).toBe(false);          /* K8: Datumsfeld vollständig sichtbar */
      expect(blatt.klein).toEqual([]);
      expect(blatt.querscroll).toBe(false);
      expect(errors).toEqual([]);
    });

    test(`Körpermaße löschen (Doppeltipp), Einstellungen Tiefschlaf, Foto-Tab, Profil-Fußzeile, ${size} px`, async ({ page }) => {
      const errors = await start(page, { size, sleep: true });
      for (const [d, v] of [['2026-01-02', [58.5, 59.1]], ['2026-01-09', [58.9, 59.4]]]) await putDoc(page, 'koerper_messungen/' + d, { datum: d, oberarm_l_cm: v[0], oberarm_r_cm: v[1], quelle: 'manuell' });
      await go(page, 'koerpermasse');
      const km = page.locator('#host-km');
      await expect(km.locator('#kmSegM')).toBeVisible();
      const zeile = km.locator('#kmMRows [data-g="oberarm"]');
      await zeile.click();
      const del = km.locator('.sheet [data-del-m]').first();
      await expect(del).toBeVisible();
      await del.click();
      await expect(del).toHaveText('Wirklich löschen?');
      await page.waitForTimeout(200);
      await shot(page, `km-loeschen-${size}`);
      const kmScan = await scan(page, 'host-km', '.sheet button');
      const delAria = await del.getAttribute('aria-label');
      await go(page, 'einstellungen', { sub: 'ext-schlaf' });
      const st = page.locator('#host-st');
      await expect(st.locator('[data-sd-dauer]')).toBeVisible();
      await st.locator('[data-sd-dauer]').scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await st.locator('[data-sd-dauer]').screenshot({ path: path.join(OUT, `einstellungen-dauer-${size}.png`) });
      await page.evaluate(() => { BL.LINKS.cam = 'https://progress-cam.example'; });
      await go(page, 'fotos');
      await page.waitForSelector('#host-fo #foCam', { timeout: 15000 });
      await page.waitForTimeout(400);
      await shot(page, `fotos-${size}`, { full: true });
      await go(page, 'profil');
      await page.waitForTimeout(600);
      const pv = page.locator('#host-pr [data-row="ueber"] small');   /* 1.7: Version im Untertitel von „Über Baseline“ (Mehr) */
      await pv.scrollIntoViewIfNeeded();
      await shot(page, `profil-version-${size}`);
      expect(delAria).toContain('Wirklich löschen?');   /* K11: Bestätigung im aria-label */
      note(`km-st-fo-pr-${size}`, { kmScan, delAria, version: await pv.innerText() });
      expect(await pv.innerText()).toMatch(/^Version \d+\.\d+\.\d+ · /);
      expect(errors).toEqual([]);
    });
  }
});

test.describe('Abnahme 1.6.0: Befunde (behoben)', () => {
  test('A-1 Start: Sammelkarte erscheint nicht für Tage, die das Auto-Füllen gleich füllt (Flackern beim ersten Start am Tag)', async ({ page }) => {
    await start(page, { now: '2026-11-08T08:00:00+01:00' });
    for (const d of ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']) await putDoc(page, 'ernaehrung_log/' + d, dayDoc(d, 870));
    await putDoc(page, 'config/autofill', { v: 1, er: { an: true, seit: '2026-11-01', vorlage: 'standard', tomb: [] }, sp: { an: false, pakete: {}, tomb: [] } });
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.erCheck && BL.autofill && BL.nav);
    await goVerlauf(page);   /* D3 E: die Karte liegt im Verlauf der Ernährung */
    const verlauf = await page.evaluate(() => new Promise((res) => {
      const out = [], t0 = performance.now();
      const iv = setInterval(() => {
        const r = BL.nav.root('er'), c = r && r.querySelector('[data-ext="er-check"] .erchk');
        out.push({ ms: Math.round(performance.now() - t0), view: BL.nav.current(), karte: !!c, offen: BL.erCheck.state().eintraege.map((x) => x.datum).join(','), autofill: !!BL.autofill.status().zuletzt });
        if (out.length > 80) { clearInterval(iv); res(out); }
      }, 50);
    }));
    note('A-1-start', verlauf.filter((x, i, a) => i === 0 || x.karte !== a[i - 1].karte || x.autofill !== a[i - 1].autofill || x.offen !== a[i - 1].offen || x.view !== a[i - 1].view));
    expect(await getDoc(page, 'ernaehrung_log/2026-11-07')).toMatchObject({ quelle: 'auto' });
    expect(verlauf.some((x) => x.karte)).toBe(false);
  });

  test('A-2 Tag verschieben: ein Auto-Füllen-Lauf zwischen Löschen und Tombstone legt den alten Tag nicht neu an', async ({ page }) => {
    await start(page, { now: '2026-11-08T12:00:00+01:00' });
    for (const d of ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']) await putDoc(page, 'ernaehrung_log/' + d, dayDoc(d, 870));
    await page.evaluate(() => BL.autofill.set('er', { an: true, seit: '2026-11-01' }));
    await page.evaluate(() => BL.autofill.run('vorher'));
    /* block() künstlich verzögern (im Artifact sind es zwei Speicher-Rundreisen über das Netz) */
    await page.evaluate(() => { const orig = BL.autofill.block; BL.autofill.block = (b, id) => new Promise((r) => setTimeout(() => orig(b, id).then(r), 1500)); });
    await go(page, 'ernaehrung');
    await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
    await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
    const c = er(page).locator('.vl-day[data-d="2026-11-05"]');
    if (!(await c.evaluate((x) => x.classList.contains('open')))) await c.locator('.head').click();
    await c.locator('[data-edit]').click();
    await er(page).locator('#vlDatum').fill('2026-11-08');
    await er(page).locator('#vlSaveBtn').click();
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-05')).toBeNull();
    await page.evaluate(() => BL.autofill.run('gleichzeitig'));   /* z. B. app:resume oder Mitternacht im selben Moment */
    await page.waitForTimeout(2000);
    expect(await getDoc(page, 'ernaehrung_log/2026-11-05')).toBeNull();
  });

  test('A-3 Schlaf-Chip im Rückfall (Puls gewählt, kein Puls-Wert): zeigt „Puls“, Tippen ändert sichtbar etwas', async ({ page }) => {
    await start(page, { sleep: true });
    await page.evaluate(async () => { await BL.sleepUi.config.save({ dauer_quelle: 'puls' }); await (await BL.store('')).doc('pz_naechte/2026-01-09').delete(); await BL.snapshot.build(); });
    await go(page, 'uebersicht');
    const chip = ov(page).locator('[data-sleep-src]');
    await expect(chip).toHaveText('Puls');   /* gewählte Quelle, gestrichelt; der Untertitel nennt den Gerätewert */
    const vorher = await chip.evaluate((b) => b.textContent + '|' + b.className);
    await chip.click();
    await page.waitForTimeout(600);
    const nachher = await chip.evaluate((b) => b.textContent + '|' + b.className);
    note('A-3-chip', { vorher, nachher });
    expect(nachher.split('|')[0]).not.toBe(vorher.split('|')[0]);
  });

  test('A-5 Sammelkarte: alle Knöpfe mindestens 44 px hoch (Regel der App, redesign.spec Test 6)', async ({ page }) => {
    await start(page, { size: 375 });
    await seedFuenf(page);
    await heuteMitKarte(page, 5);
    expect((await scan(page, 'host-er', '.erchk button')).klein).toEqual([]);
  });

  test('A-6 Tag verschieben: Mahlzeiten und Summe des Tages bleiben gleich (nicht die der Vorlage)', async ({ page }) => {
    await start(page, { now: '2026-11-08T12:00:00+01:00' });
    /* Tag mit eigenen Mengen (z. B. vom Coach oder aus dem Chat eingetragen): Frühstück nur 1 Skyr statt 2 Skyr + 1 Brot, Abendessen ausgelassen */
    const eigen = { datum: '2026-11-02', referenz: 'standard', referenz_version: 2, ausgelassen: ['abend'], extra: [], notiz: 'eigene Mengen', quelle: 'chat', erfasst: '2026-11-02T20:00:00.000Z',
      mahlzeiten: [{ slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 1, label: '100 g' }] }], summe: { kcal: 60, protein_g: 10 } };
    await putDoc(page, 'ernaehrung_log/2026-11-02', eigen);
    await go(page, 'ernaehrung');
    await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
    await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
    const c = er(page).locator('.vl-day[data-d="2026-11-02"]');
    if (!(await c.evaluate((x) => x.classList.contains('open')))) await c.locator('.head').click();
    await c.locator('[data-edit]').click();
    await er(page).locator('#vlDatum').fill('2026-11-03');
    await er(page).locator('#vlSaveBtn').click();
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-03')).toBeTruthy();
    const neu = await getDoc(page, 'ernaehrung_log/2026-11-03');
    note('A-6-verschieben', { vorher: { mahlzeiten: eigen.mahlzeiten, kcal: eigen.summe.kcal }, nachher: { mahlzeiten: neu.mahlzeiten, kcal: neu.summe.kcal } });
    expect(neu.mahlzeiten).toEqual(eigen.mahlzeiten);
    expect(neu.summe.kcal).toBe(60);
  });

  test('A-4 Sammelkarte erscheint nicht, wenn der Bereich Ernährung ausgeblendet ist', async ({ page }) => {
    await start(page, { now: '2026-11-08T12:00:00+01:00' });
    await putDoc(page, 'ernaehrung_log/2026-11-03', dayDoc('2026-11-03', 400));
    await page.evaluate(() => BL.config.patch({ modules: { ernaehrung: { visible: false } } }));
    await go(page, 'uebersicht');
    await page.evaluate(() => BL.erCheck.pruefen('abnahme'));
    await page.waitForTimeout(500);
    await expect(card(page)).toHaveCount(0);
  });
});
