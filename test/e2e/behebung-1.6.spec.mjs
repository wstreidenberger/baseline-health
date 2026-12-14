/* Behebung der Abnahme 1.6.0 (07.11.2026): B1 Bearbeiten/Verschieben/Nachtragen behalten die Mahlzeiten des Tages, W2 Sperren vor Schreiben und Löschen,
   W3/W4 kompakte Sammelkarte (Höhe, Tippflächen, „⋯“, „Alle zeigen“). Feste Uhr 2026-11-08 12:00. Synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { getDoc, putDoc } from '../helpers/c-helpers.mjs';

const NOW = '2026-11-08T12:00:00+01:00';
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
const card = (page) => page.locator('#host-er').locator('[data-ext="er-check"] .erchk');
const go = (page, tok, opts) => page.evaluate(([t, o]) => { BL.nav.go(t, o || undefined); if (t === 'uebersicht') { (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); } }, [tok, opts || null]);   /* D2: Karten der Erweiterungen liegen im Abschnitt „Werte“ (zu): nach dem Wechsel öffnen */
/* D3 E: die Sammelkarte „n Tage prüfen“ liegt im Reiter Verlauf der Ernährung (Slot ernaehrung:verlauf:rows), nicht mehr auf Heute */
const goVerlauf = (page) => page.evaluate(() => BL.nav.go('ernaehrung', { sub: 'verlauf' }));
const plain = (x) => JSON.parse(JSON.stringify(x));

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size, height: 812 });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.autofill && BL.erCheck && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } await BL.autofill.load(); BL.autofill.quiet = true; });
  await page.evaluate(async ([f, r, c, ohneStd]) => {
    const s = await BL.store(''); for (const [id, d] of Object.entries(f)) await s.doc('lebensmittel/' + id).set(d);
    if (!ohneStd) await s.doc('beispieltag/standard').set(r);
    await s.doc('beispieltag/cut').set(c);
  }, [FOODS, REF, CUT, !!o.ohneStandard]);
  return errors;
}
async function openEdit(page, iso) {
  await go(page, 'ernaehrung');
  await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
  await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
  const c = er(page).locator('.vl-day[data-d="' + iso + '"]');
  await expect(c).toHaveCount(1);
  if (!(await c.evaluate((x) => x.classList.contains('open')))) await c.locator('.head').click();
  await c.locator('[data-edit]').click();
  await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
}
const mealRows = (page) => er(page).locator('#vlMeals .vl-meal');
const save = (page) => er(page).locator('#vlSaveBtn').click();

/** Tag wie aus echten Daten: eigene Mengen (Frühstück nur 1 Skyr), Abendessen ausgelassen, Extra, Notiz, Merker */
const EIGEN = (datum, patch = {}) => Object.assign({
  datum, referenz: 'standard', referenz_version: 2, ausgelassen: ['abend'], extra: [{ ref: 'nuss', f: 0.5, label: '15 g' }], notiz: 'eigene Mengen', quelle: 'chat',
  erfasst: datum + 'T20:00:00.000Z', mahlzeiten: [{ slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 1, label: '100 g' }] }], summe: { kcal: 360, protein_g: 17.5 }
}, patch);

test.describe('Behebung B1: Bearbeiten behält die Mahlzeiten des Tages', () => {
  test('B1a Bearbeiten ohne Änderung: Mahlzeiten, Extras, Notiz, Merker, Summe gleich; Vorlage bleibt', async ({ page }) => {
    const errors = await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', EIGEN('2026-11-02', { auswerten: false }));
    await openEdit(page, '2026-11-02');
    await expect(mealRows(page)).toHaveCount(2);   // Tagesmahlzeit (angehakt) und Abendessen der Vorlage (nicht angehakt, zum Nachtragen)
    await expect(mealRows(page).nth(0).locator('input')).toBeChecked();
    await expect(mealRows(page).nth(1).locator('input')).not.toBeChecked();
    await expect(er(page).locator('#vlMeals')).toContainText('60 kcal');
    await save(page);
    await expect(er(page).locator('#vlModalBackdrop.open')).toHaveCount(0);
    const neu = plain(await getDoc(page, 'ernaehrung_log/2026-11-02')), alt = EIGEN('2026-11-02');
    expect(neu.mahlzeiten).toEqual(alt.mahlzeiten);
    expect(neu.extra).toEqual(alt.extra);
    expect(neu.notiz).toBe('eigene Mengen');
    expect(neu.ausgelassen).toEqual(['abend']);
    expect(neu.referenz).toBe('standard');
    expect(neu.referenz_version).toBe(2);
    expect(neu.auswerten).toBe(false);
    expect(neu.geprueft).toBeTruthy();
    expect(neu.quelle).toBe(alt.quelle);   // 1.7 (A6, N-1): Speichern ohne Änderung lässt die Quelle (hier „chat“) stehen; bis 1.6.0 wurde sie auf „app“ gesetzt
    expect(neu.summe.kcal).toBe(alt.summe.kcal);
    expect(neu.summe.protein_g).toBeCloseTo(alt.summe.protein_g, 5);
    expect(errors).toEqual([]);
  });

  test('B1b Vorlage des Tages gelöscht: Dialog zeigt die Mahlzeiten des Tages, keine einer anderen Vorlage; Speichern und Verschieben ändern nichts', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', EIGEN('2026-11-02', { referenz: 'alt_geloescht', ausgelassen: [] }));
    await openEdit(page, '2026-11-02');
    await expect(mealRows(page)).toHaveCount(1);
    await expect(mealRows(page).first()).toContainText('Frühstück');
    await expect(er(page).locator('#vlMeals')).not.toContainText('Mittagessen');
    await expect(er(page).locator('#vlRef')).toHaveValue('');
    await expect(er(page).locator('#vlOverwrite')).toContainText('alt_geloescht');
    await er(page).locator('#vlDatum').fill('2026-11-03');
    await save(page);
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-03')).toBeTruthy();
    const neu = plain(await getDoc(page, 'ernaehrung_log/2026-11-03')), alt = EIGEN('2026-11-02');
    expect(neu.mahlzeiten).toEqual(alt.mahlzeiten);
    expect(neu.referenz).toBe('alt_geloescht');
    expect(neu.summe.kcal).toBe(360);
    expect(await getDoc(page, 'ernaehrung_log/2026-11-02')).toBeNull();
  });

  test('B1c Standard-Vorlage fehlt ganz, der Tag verweist auf „standard“: kein Wechsel auf „Cut“', async ({ page }) => {
    await start(page, { ohneStandard: true });
    await putDoc(page, 'ernaehrung_log/2026-11-03', EIGEN('2026-11-03', { ausgelassen: [] }));
    await openEdit(page, '2026-11-03');
    await expect(mealRows(page)).toHaveCount(1);
    await save(page);
    const neu = plain(await getDoc(page, 'ernaehrung_log/2026-11-03'));
    expect(neu.mahlzeiten).toEqual(EIGEN('2026-11-03').mahlzeiten);
    expect(neu.referenz).toBe('standard');
  });

  test('B1d „Nachtragen“ aus der Karte: eigene Mengen bleiben, die angehakte Vorlagenmahlzeit kommt dazu, geprueft gesetzt', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-03', EIGEN('2026-11-03', { extra: [], summe: { kcal: 60, protein_g: 10 } }));
    await goVerlauf(page);
    await page.evaluate(() => BL.erCheck.pruefen('test'));
    await expect(card(page)).toBeVisible();
    await card(page).locator('[data-act="alle"]').click();   // der 03.11. liegt hinter den 3 neuesten Zeilen
    await page.locator('#host-er').locator('.erchk-sheet .erchk-row[data-d="2026-11-03"] [data-act="nachtragen"]').click();
    await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
    await expect(mealRows(page)).toHaveCount(2);
    await mealRows(page).nth(1).locator('input').check();   // Abendessen der Vorlage nachtragen
    await save(page);
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-03')).mahlzeiten.length).toBe(2);
    const neu = plain(await getDoc(page, 'ernaehrung_log/2026-11-03'));
    expect(neu.mahlzeiten[0]).toEqual(EIGEN('2026-11-03').mahlzeiten[0]);   // 1 Skyr, eigene Menge
    expect(neu.mahlzeiten[1]).toMatchObject({ slot: 'abend', items: [{ ref: 'brot', f: 2 }] });
    expect(neu.summe.kcal).toBe(560);
    expect(neu.ausgelassen).toEqual([]);
    expect(neu.geprueft).toBeTruthy();
  });

  test('B1e Abwählen einer Tagesmahlzeit und ausdrücklich andere Vorlage', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', EIGEN('2026-11-02'));
    await openEdit(page, '2026-11-02');
    await mealRows(page).nth(0).locator('input').uncheck();
    await save(page);
    let neu = plain(await getDoc(page, 'ernaehrung_log/2026-11-02'));
    expect(neu.mahlzeiten).toEqual([]);
    expect(neu.ausgelassen).toEqual(expect.arrayContaining(['abend', 'fruehstueck']));
    expect(neu.extra).toEqual(EIGEN('2026-11-02').extra);
    /* ausdrücklich andere Vorlage: Mahlzeiten der neuen Vorlage, Tagesmahlzeiten nur dort, wo der Schlüssel passt */
    await openEdit(page, '2026-11-02');
    await er(page).locator('#vlRef').selectOption('cut');
    await expect(er(page).locator('#vlOverwrite')).toContainText('Referenztag geändert');
    await expect(mealRows(page)).toHaveCount(1);
    await expect(mealRows(page).first()).toContainText('Mittagessen');
    await mealRows(page).first().locator('input').check();
    await save(page);
    neu = plain(await getDoc(page, 'ernaehrung_log/2026-11-02'));
    expect(neu.referenz).toBe('cut');
    expect(neu.mahlzeiten).toMatchObject([{ slot: 'mittag', items: [{ ref: 'nuss', f: 1 }] }]);
  });

  test('B1f Neuer Tag nutzt die Vorlage wie bisher', async ({ page }) => {
    await start(page);
    await go(page, 'ernaehrung');
    await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
    await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
    await er(page).locator('#vlAddBtn').dispatchEvent('click');   // Knopf ist im Verlauf ausgeblendet, der Dialog öffnet sich sonst über Heute
    await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
    await expect(mealRows(page)).toHaveCount(2);
    await expect(mealRows(page).nth(0).locator('input')).toBeChecked();
    await expect(mealRows(page).nth(1).locator('input')).toBeChecked();
  });
});

test.describe('Behebung W2: Tag verschieben sperrt zuerst', () => {
  test('W2a Scheitert das Sperren: kein neuer Tag, der alte bleibt, Hinweis, Dialog offen', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', EIGEN('2026-11-02'));
    await page.evaluate(() => { BL.autofill.block = () => Promise.reject(new Error('Speicher weg')); });
    await openEdit(page, '2026-11-02');
    await er(page).locator('#vlDatum').fill('2026-11-03');
    await save(page);
    await expect(er(page).locator('#toast')).toContainText('Verschieben fehlgeschlagen');
    expect(await getDoc(page, 'ernaehrung_log/2026-11-03')).toBeNull();
    expect(await getDoc(page, 'ernaehrung_log/2026-11-02')).toBeTruthy();
    await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
    await expect(er(page).locator('#vlSaveBtn')).toBeEnabled();
  });

  test('W2b Reihenfolge: der Tombstone steht, bevor der alte Tag gelöscht wird', async ({ page }) => {
    await start(page);
    await putDoc(page, 'ernaehrung_log/2026-11-02', EIGEN('2026-11-02'));
    await page.evaluate(() => {
      window.__ablauf = []; const orig = BL.autofill.block;
      BL.autofill.block = async (b, id) => { const r = await orig(b, id); const s = await BL.store(''); window.__ablauf.push('block:' + id + ':alt-da=' + (await s.doc('ernaehrung_log/' + id).get()).exists); return r; };
    });
    await openEdit(page, '2026-11-02');
    await er(page).locator('#vlDatum').fill('2026-11-03');
    await save(page);
    await expect.poll(() => getDoc(page, 'ernaehrung_log/2026-11-02')).toBeNull();
    expect(await page.evaluate(() => window.__ablauf)).toEqual(['block:2026-11-02:alt-da=true']);
    expect(await page.evaluate(() => BL.autofill.get().er.tomb)).toContain('2026-11-02');
  });
});

test.describe('Behebung W3/W4: kompakte Sammelkarte', () => {
  /** 7 offene Tage (01.–07.11.): zwei unter 70 % (einer nur Extras), fünf leer */
  async function seed7(page) {
    await putDoc(page, 'ernaehrung_log/2026-11-03', { datum: '2026-11-03', referenz: 'standard', referenz_version: 2, ausgelassen: [], extra: [], notiz: '', quelle: 'app', erfasst: '2026-11-03T20:00:00.000Z', mahlzeiten: [], summe: { kcal: 400, protein_g: 30 } });
    await putDoc(page, 'ernaehrung_log/2026-11-06', { datum: '2026-11-06', referenz: 'standard', referenz_version: 2, ausgelassen: [], extra: [], notiz: '', quelle: 'app', basis: 'offen', erfasst: '2026-11-06T20:00:00.000Z', mahlzeiten: [], summe: { kcal: 300, protein_g: 30 } });
  }
  for (const size of [375, 320]) {
    test(`W4 7 offene Tage: Karte höchstens 400 px, 3 Zeilen, neueste zuerst, alle Knöpfe ≥ 44 px, kein Abschneiden, ${size} px`, async ({ page }) => {
      const errors = await start(page, { size });
      await seed7(page);
      await goVerlauf(page);
      await page.evaluate(() => BL.erCheck.pruefen('test'));
      await expect(card(page)).toBeVisible();
      await expect(card(page).locator('.erchk-main').first()).toBeVisible();
      await page.waitForTimeout(300);
      expect((await page.evaluate(() => BL.erCheck.state().eintraege.length))).toBe(7);
      await expect(card(page).locator('.erchk-row')).toHaveCount(3);
      expect(await card(page).locator('.erchk-row').evaluateAll((r) => r.map((x) => x.dataset.d))).toEqual(['2026-11-07', '2026-11-06', '2026-11-05']);
      await expect(card(page)).toContainText('+ 4 weitere Tage');
      await expect(card(page)).toContainText('Vorlage „Standard“');
      /* D3 K Abnahme: Heute zeichnet die Erweiterungszeilen nach dem Snapshot neu (etwa 300 ms nach dem Wechsel) und ersetzt dabei die Karte.
         Ein Messen am gerade ersetzten Knoten ergab 0x0 für alle Knöpfe (Wackler im Volllauf, auch auf f1decc7). Gemessen wird deshalb nur am eingehängten Knoten. */
      let m = null;
      await expect.poll(async () => { m = await card(page).evaluate((el) => {
        if (!el.isConnected || !el.getBoundingClientRect().height) return null;
        const r = el.getBoundingClientRect(), klein = [];
        el.querySelectorAll('button').forEach((b) => { const x = b.getBoundingClientRect(); if (x.height < 43.5 || x.width < 43.5) klein.push((b.textContent || '').trim() + ' ' + Math.round(x.width) + 'x' + Math.round(x.height)); });
        const clip = [...el.querySelectorAll('*')].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflow !== 'visible').map((n) => n.className);
        return { h: Math.round(r.height), klein, clip, quer: document.documentElement.scrollWidth > window.innerWidth, rechts: Math.round(r.right), breite: window.innerWidth };
      }); return m !== null; }, { timeout: 5000 }).toBe(true);
      expect(m.h).toBeLessThanOrEqual(400);
      expect(m.klein).toEqual([]);
      expect(m.clip).toEqual([]);
      expect(m.quer).toBe(false);
      expect(m.rechts).toBeLessThanOrEqual(m.breite);
      expect(errors).toEqual([]);
    });
  }

  test('W3 „⋯“ öffnet die übrigen Antworten, „Passt so“ wirkt; „Alle zeigen“ listet alle 7 Tage', async ({ page }) => {
    await start(page);
    await seed7(page);
    await goVerlauf(page);
    await page.evaluate(() => BL.erCheck.pruefen('test'));
    await expect(card(page)).toBeVisible();
    /* leerer Tag: Hauptknopf „Erfassen“, „⋯“ bietet „Nach Vorlage erfassen“ und „Nicht auswerten“, kein „Passt so“ */
    const leer = card(page).locator('.erchk-row[data-d="2026-11-07"]');
    await expect(leer.locator('[data-act="nachtragen"]')).toHaveText('Erfassen');
    await leer.locator('[data-act="mehr"]').click();
    const sheet = page.locator('#host-er').locator('.erchk-sheet');
    await expect(sheet).toContainText('Nach Vorlage erfassen');
    await expect(sheet).toContainText('Nicht auswerten');
    await expect(sheet).not.toContainText('Passt so');
    await page.locator('#host-er').locator('.erchk-sheet [data-sheet-close]').click();
    /* Tag unter 70 %: „⋯“ bietet „Passt so“ */
    const wenig = card(page).locator('.erchk-row[data-d="2026-11-06"]');
    await expect(wenig).toContainText('300 kcal · 34 %');
    await expect(wenig.locator('[data-act="nachtragen"]')).toHaveText('Nachtragen');
    await wenig.locator('[data-act="mehr"]').click();
    await page.locator('#host-er').locator('.erchk-sheet [data-act="ok"]').click();
    await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/2026-11-06')).geprueft).toBeTruthy();
    /* Alle zeigen: jetzt 6 offene Tage */
    await expect(card(page)).toContainText('+ 3 weitere Tage');
    await card(page).locator('[data-act="alle"]').click();
    await expect(page.locator('#host-er').locator('.erchk-sheet .erchk-row')).toHaveCount(6);
    const klein = await page.locator('#host-er').locator('.erchk-sheet button').evaluateAll((bs) => bs.filter((b) => b.getBoundingClientRect().height < 43.5).map((b) => b.textContent.trim()));
    expect(klein).toEqual([]);
  });

  test('W3 Englisch: Karte ohne deutsche Reste, 320 px', async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem('bl.lang', 'en'); } catch (e) { /* egal */ } });
    await start(page, { size: 320 });
    await seed7(page);
    await goVerlauf(page);
    await page.evaluate(() => BL.erCheck.pruefen('test'));
    await expect(card(page)).toBeVisible();
    const t = await card(page).innerText();
    expect(t).toContain('more days');
    expect(t).toContain('Show all');
    expect(t).not.toMatch(/Tage|Nachtragen|Erfassen|Alle zeigen|weitere/);
    expect(await card(page).evaluate((el) => Math.round(el.getBoundingClientRect().height))).toBeLessThanOrEqual(400);
  });
});
