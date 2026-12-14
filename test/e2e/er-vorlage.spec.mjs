/* Ernährung: „Als Vorlage speichern" (Verlauf-Karte und Heute-Karte) und die Schnellauswahl „Oder wie: [Vorlage]" auf Heute.
   Aus einem ernaehrung_log-Eintrag entsteht ein neues beispieltag-Dokument (gleiches Muster wie „Kopieren"): ausgelassene Mahlzeiten fallen weg, Extras ohne Bezug zu einem
   Lebensmittel werden nicht übernommen, Ziele und Supplements kommen aus der Referenzvorlage des Tages.
   Daten: nur das synthetische Beispiel (test/fixtures/export-sample.json). Fixture-Tage 2026-10-19 bis 2026-11-01; Referenz aller Tage ist „standard". */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const settle = (page, ms = 700) => page.waitForTimeout(ms);
const go = (page, tok) => page.evaluate((t) => BL.nav.go(t), tok);
const dump = (page, coll) => page.evaluate((c) => BL.storeAdmin.dump(c), coll);
const ER = '#host-er';

/** App öffnen (Fixture oder leer), Sprache fest einstellen, Konsolenfehler sammeln */
async function openApp(page, lang = 'de') {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (l) => { await BL.backup.markStarted(); try { localStorage.removeItem('bl.lang'); localStorage.removeItem('ernaehrung_activeTag'); localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  await go(page, 'ernaehrung');
  await page.waitForSelector(`${ER} #hdToday`, { state: 'attached' });
  await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
  await settle(page, 800);
  return errors;
}
const tab = (page, t) => page.locator(`${ER} button[data-tab="${t}"]`).click();
/** Verlauf öffnen und die Karte des Tages aufklappen (ältere Tage ggf. über „ältere anzeigen") */
async function showCard(page, iso) {
  await tab(page, 'verlauf');
  const card = page.locator(`${ER} #vlList [data-d="${iso}"]`);
  if (!(await card.count())) {
    const more = page.locator(`${ER} #vlMore [data-more="1"]`);
    if (await more.count()) await more.click();
  }
  await expect(card).toHaveCount(1);
  if (!(await card.evaluate((c) => c.classList.contains('open')))) await card.locator('.head').click();
  return card;
}
const putLog = (page, iso, patch) => page.evaluate(async ([id, p]) => {
  const s = await BL.store(''); const ref = s.doc('ernaehrung_log/' + id);
  const cur = await ref.get(); await ref.set({ ...(cur.exists ? cur.data() : { datum: id, referenz: 'standard', ausgelassen: [], notiz: '', quelle: 'app' }), ...p });
}, [iso, patch]);
/** ISO-Datum (lokale Zeit) von heute minus n Tagen; Monats- und Jahreswechsel über Date */
const isoVorTagen = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const toastText = (page) => page.locator(`${ER} #toast`).textContent();
/** Hauptaktionen im ersten Viewport (wie areas-redesign-b, B4) */
async function primaries(page, pane) {
  return page.evaluate((p) => {
    const root = BL.nav.root(p); if (!root) return -1;
    const dockTop = document.getElementById('dock').getBoundingClientRect().top;
    return [...root.querySelectorAll('.btn.primary,.bl2-btn.big,.btn:not(.ghost):not(.sm):not(.danger):not(.warn)')].filter((el) => {
      if (el.closest('[hidden]') || el.closest('[data-off]') || getComputedStyle(el).display === 'none') return false;
      const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < dockTop && r.bottom > 0;
    }).length;
  }, pane);
}
const tplDocs = (all) => Object.entries(all).filter(([id]) => id.startsWith('tag_vom_'));

test.describe('Ernährung: Tag als Vorlage speichern', () => {
  test('aus dem Verlauf speichern (Extra ohne Lebensmittel wird genannt, nicht übernommen); Plan zeigt die Vorlage', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    const card = await showCard(page, '2026-10-30');
    await card.locator('[data-tpl="2026-10-30"]').click();
    await expect(page.locator(`${ER} #tplModalBackdrop`)).toHaveClass(/open/);
    await expect(page.locator(`${ER} #tplNameInp`)).toHaveValue('Tag vom 30.10.2026');
    const std = (await dump(page, 'beispieltag')).standard;
    await expect(page.locator(`${ER} #tplZielKcal`)).toHaveValue(String(std.ziel_kcal));
    await expect(page.locator(`${ER} #tplZielProtein`)).toHaveValue(String(std.ziel_protein));
    await expect(page.locator(`${ER} #tplZielBallaststoffe`)).toHaveValue(String(std.ziel_ballaststoffe));
    await expect(page.locator(`${ER} #tplZielGesFett`)).toHaveValue(String(std.ziel_ges_fett));
    await expect(page.locator(`${ER} #tplExtraRow`)).toBeHidden();
    await expect(page.locator(`${ER} #tplInfo`)).toContainText('Nicht übernommen');
    await expect(page.locator(`${ER} #tplInfo`)).toContainText('Stück Kuchen');
    await page.locator(`${ER} #tplSaveBtn`).click();
    await expect.poll(async () => !!(await dump(page, 'beispieltag')).tag_vom_30_10_2026, { timeout: 10000 }).toBe(true);
    const all = await dump(page, 'beispieltag'), d = all.tag_vom_30_10_2026, log = (await dump(page, 'ernaehrung_log'))['2026-10-30'];
    expect(d.name).toBe('Tag vom 30.10.2026');
    expect(d.titel).toBe('Tag vom 30.10.2026');
    expect(d.quelle_datum).toBe('2026-10-30');
    expect(d.quelle_referenz).toBe('standard');
    expect(d.hinweis).toBe('');
    expect(d.mahlzeiten.map((m) => m.slot)).toEqual(log.mahlzeiten.map((m) => m.slot));
    d.mahlzeiten.forEach((m, i) => {
      expect(m.name).toBeTruthy();
      expect(m.items.map((it) => [it.ref, it.f])).toEqual(log.mahlzeiten[i].items.map((it) => [it.ref, it.f]));
    });
    expect(d.supplements).toEqual(std.supplements);
    for (const k of ['ziel_kcal', 'ziel_protein', 'ziel_ballaststoffe', 'ziel_ges_fett']) expect(d[k], k).toBe(std[k]);
    expect(d).not.toHaveProperty('ausgelassen');
    expect(d).not.toHaveProperty('extra');
    /* Plan ist offen, die neue Vorlage aktiv und ihre Herkunft genannt */
    await expect(page.locator(`${ER} #panel-tag`)).toBeVisible();
    await expect(page.locator(`${ER} #tagChips .chip.on`)).toHaveText('Tag vom 30.10.2026');
    await expect(page.locator(`${ER} #tagMeters`)).toContainText('Vorlage aus dem Tag vom 30.10.2026');
    /* als Referenz beim Erfassen wählbar */
    await tab(page, 'heute');
    await page.locator(`${ER} #hdToday [data-act="dev"]`).click();
    await expect(page.locator(`${ER} #vlRef option`).filter({ hasText: 'Tag vom 30.10.2026' })).toHaveCount(1);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Extras mit Lebensmittel, Mahlzeit ohne Slot, ausgelassene Mahlzeit: Zuordnung und Extras-Slot', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    const orig = (await dump(page, 'ernaehrung_log'))['2026-10-29'];
    expect(orig.ausgelassen).toEqual(['snack_abend']);
    const ms = orig.mahlzeiten.map((m) => {
      const c = JSON.parse(JSON.stringify(m));
      if (c.slot === 'fruehstueck') delete c.slot;
      if (c.slot === 'abend') { delete c.slot; c.name = 'Spätes Essen'; }
      return c;
    });
    await putLog(page, '2026-10-29', { mahlzeiten: ms, extra: [{ ref: 'apfel', f: 1.5, label: '150 g' }] });
    await settle(page, 500);
    const card = await showCard(page, '2026-10-29');
    await card.locator('[data-tpl="2026-10-29"]').click();
    await expect(page.locator(`${ER} #tplExtraRow`)).toBeVisible();
    await page.locator(`${ER} #tplExtraSlot`).selectOption('mittag');
    await expect(page.locator(`${ER} #tplInfo`)).toContainText('Ausgelassene Mahlzeiten');
    await page.locator(`${ER} #tplSaveBtn`).click();
    await expect.poll(async () => !!(await dump(page, 'beispieltag')).tag_vom_29_10_2026, { timeout: 10000 }).toBe(true);
    const d = (await dump(page, 'beispieltag')).tag_vom_29_10_2026;
    const slots = d.mahlzeiten.map((m) => m.slot);
    expect(slots).toContain('fruehstueck');   /* per Namensabgleich */
    expect(slots).not.toContain('abend');
    expect(slots).not.toContain('snack_abend');
    const fr = d.mahlzeiten.find((m) => m.slot === 'fruehstueck');
    expect(fr.items.map((i) => i.ref)).toEqual(orig.mahlzeiten.find((m) => m.slot === 'fruehstueck').items.map((i) => i.ref));
    const mi = d.mahlzeiten.find((m) => m.slot === 'mittag').items;
    const abendRefs = orig.mahlzeiten.find((m) => m.slot === 'abend').items.map((i) => i.ref);
    for (const r of abendRefs) expect(mi.map((i) => i.ref), 'Abend-Items im Extras-Slot').toContain(r);
    const ap = mi.find((i) => i.ref === 'apfel' && i.label === '150 g');
    expect(ap, 'Extra mit Lebensmittel im gewählten Slot').toBeTruthy();
    expect(ap.f).toBe(1.5);
    const miOrig = orig.mahlzeiten.find((m) => m.slot === 'mittag');
    expect(d.mahlzeiten.find((m) => m.slot === 'mittag').zeit, 'Uhrzeit des Extras-Slots stammt aus der eigenen Mahlzeit').toBe(String(miOrig.zeit || ''));
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Langer Name: kurze ID, Eingabe begrenzt, neue Vorlage aktiv und sichtbar', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    const card = await showCard(page, '2026-10-30');
    await card.locator('[data-tpl="2026-10-30"]').click();
    expect(await page.locator(`${ER} #tplNameInp`).getAttribute('maxlength')).toBe('80');
    const long = 'Sehr langer Vorlagenname mit vielen Woertern fuer den Test der ID Laenge abc';
    await page.locator(`${ER} #tplNameInp`).fill(long);
    await page.locator(`${ER} #tplSaveBtn`).click();
    const fromLog = (all) => Object.entries(all).filter(([, d]) => d && d.quelle_datum);
    await expect.poll(async () => fromLog(await dump(page, 'beispieltag')).length, { timeout: 10000 }).toBe(1);
    const [[id, doc]] = fromLog(await dump(page, 'beispieltag'));
    expect(id.length, 'ID höchstens 60 Zeichen').toBeLessThanOrEqual(60);
    expect(id.endsWith('_')).toBe(false);
    expect(doc.name).toBe(long);
    await expect(page.locator(`${ER} #panel-tag`)).toBeVisible();
    await expect(page.locator(`${ER} #tagChips .chip.on`)).toHaveText(long);
    await expect(page.locator(`${ER} #tagHeading`)).toContainText(long);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Namenskollision: Hinweis, zweites Dokument, die neue Vorlage ist aktiv', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    let card = await showCard(page, '2026-10-30');
    await card.locator('[data-tpl="2026-10-30"]').click();
    await expect(page.locator(`${ER} #tplNameHint`)).toBeHidden();
    await page.locator(`${ER} #tplSaveBtn`).click();
    await expect.poll(async () => tplDocs(await dump(page, 'beispieltag')).length, { timeout: 10000 }).toBe(1);
    card = await showCard(page, '2026-10-30');
    await card.locator('[data-tpl="2026-10-30"]').click();
    await expect(page.locator(`${ER} #tplNameHint`)).toBeVisible();
    await page.locator(`${ER} #tplSaveBtn`).click();
    await expect.poll(async () => tplDocs(await dump(page, 'beispieltag')).length, { timeout: 10000 }).toBe(2);
    const ids = tplDocs(await dump(page, 'beispieltag')).map(([id]) => id).sort();
    expect(ids[0]).toBe('tag_vom_30_10_2026');
    expect(ids[1]).toMatch(/^tag_vom_30_10_2026_[a-z0-9]+$/);
    await expect(page.locator(`${ER} #tagChips .chip.on`)).toHaveText('Tag vom 30.10.2026');
    expect(await page.evaluate(() => localStorage.getItem('ernaehrung_activeTag'))).toBe(ids[1]);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Heute: Schnellauswahl „Oder wie", danach Bearbeiten und Als Vorlage speichern', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    const today = await page.evaluate(() => BL.er.today().datum);
    expect((await dump(page, 'ernaehrung_log'))[today]).toBeUndefined();
    const box = page.locator(`${ER} #hdToday`);
    await expect(box.locator('[data-act="std"]')).toBeVisible();
    await expect(box.locator('[data-act="use"][data-tagid="blueprint"]')).toBeVisible();
    await expect(box.locator('[data-act="use"][data-tagid="standard"]')).toHaveCount(0);
    expect(await primaries(page, 'er'), 'Primäraktionen vor dem Erfassen').toBe(1);
    await box.locator('[data-act="use"][data-tagid="blueprint"]').click();
    await expect.poll(async () => !!(await dump(page, 'ernaehrung_log'))[today], { timeout: 10000 }).toBe(true);
    const d = (await dump(page, 'ernaehrung_log'))[today];
    expect(d.referenz).toBe('blueprint');
    expect(d.ausgelassen).toEqual([]);
    await expect(box.locator('[data-act="edit"]')).toBeVisible();
    await expect(box.locator('[data-act="tpl"]')).toBeVisible();
    await expect(box.locator('[data-act="use"]')).toHaveCount(0);
    expect(await primaries(page, 'er'), 'Primäraktionen nach dem Erfassen').toBe(1);
    await box.locator('[data-act="tpl"]').click();
    await expect(page.locator(`${ER} #tplModalBackdrop`)).toHaveClass(/open/);
    // gleiche Formatierung wie fmtDate im Modul (BL.i18n.locale(), TT.MM.JJJJ in de), im Browser gerechnet
    const dt = await page.evaluate((iso) => new Date(iso + 'T12:00:00').toLocaleDateString(BL.i18n ? BL.i18n.locale() : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }), today);
    await expect(page.locator(`${ER} #tplModalTitle`)).toHaveText(`Als Vorlage speichern (${dt})`);
    await page.keyboard.press('Escape');
    await expect(page.locator(`${ER} #tplModalBackdrop`)).not.toHaveClass(/open/);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Leere Vorlage wird verhindert', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    await putLog(page, '2026-10-28', { mahlzeiten: [], extra: [{ name: 'Nur Text' }], ausgelassen: [] });
    await settle(page, 500);
    const before = Object.keys(await dump(page, 'beispieltag')).length;
    const card = await showCard(page, '2026-10-28');
    await card.locator('[data-tpl="2026-10-28"]').click();
    await expect(page.locator(`${ER} #tplInfo`)).toContainText('Nur Text');
    await page.locator(`${ER} #tplSaveBtn`).click();
    await expect(page.locator(`${ER} #toast`)).toContainText('keine Mahlzeiten');
    await settle(page, 500);
    expect(Object.keys(await dump(page, 'beispieltag')).length).toBe(before);
    await expect(page.locator(`${ER} #tplModalBackdrop`)).toHaveClass(/open/);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Englisch: neue Texte übersetzt, keine deutschen Reste', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page, 'en');
    const card = await showCard(page, '2026-10-30');
    await expect(card.locator('[data-tpl]')).toHaveText('Save as template');
    await card.locator('[data-tpl]').click();
    await expect(page.locator(`${ER} #tplModalTitle`)).toContainText('Save as template (');
    expect(await page.locator(`${ER} #tplNameInp`).inputValue()).toMatch(/^Day of /);
    await expect(page.locator(`${ER} #tplInfo`)).toContainText('Not included');
    const txt = await page.evaluate(() => document.getElementById('host-er').shadowRoot.textContent.replace(/\s+/g, ' '));
    for (const de of ['Als Vorlage', 'Oder wie', 'Extras kommen', 'Nicht übernommen', 'Vorlage aus dem Tag', 'Ausgelassene Mahlzeiten']) expect(txt, de).not.toContain(de);
    await page.keyboard.press('Escape');
    await tab(page, 'heute');
    await expect(page.locator(`${ER} #hdToday .hd-alt`)).toContainText('Or like:');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  /* A6 N-2: Tag ohne Vorlage (referenz leer) lässt sich bearbeiten und speichern.
     Datum relativ (heute minus 3, lokale Zeit): get_nutrition liefert tage_14 nur ab heute minus 13 Tagen; ein festes Datum fällt irgendwann heraus.
     Heute minus 3 liegt im Fenster und kollidiert nicht mit den Fixture-Tagen (bis 2026-11-02) oder den festen Tagen der anderen Tests. */
  test('N-2 Tag ohne Vorlage: Bearbeiten und Speichern klappt, referenz bleibt leer, Verlauf und get_nutrition zeigen ihn', async ({ page }) => {
    const errors = await openApp(page);
    const tag = isoVorTagen(3);
    await putLog(page, tag, { referenz: '', referenz_version: null, mahlzeiten: [], ausgelassen: [], extra: [{ name: 'Pizza vom Italiener' }], basis: 'offen', quelle: 'coach', summe: { kcal: 0, protein_g: 0, fett_g: 0, ges_fett_g: 0, kh_g: 0, zucker_g: 0, ballaststoffe_g: 0, salz_g: 0 } });
    const card = await showCard(page, tag);
    await card.locator('[data-edit]').click();
    await expect(page.locator(`${ER} #vlModalBackdrop.open`)).toBeVisible();
    await expect(page.locator(`${ER} #vlRef`)).toHaveValue('');
    await page.locator(`${ER} #vlSaveBtn`).click();
    await expect(page.locator(`${ER} #vlModalBackdrop.open`)).toHaveCount(0);
    const doc = await page.evaluate(async (d) => { const s = await BL.store(''); return JSON.parse(JSON.stringify((await s.doc('ernaehrung_log/' + d).get()).data())); }, tag);
    expect(doc.referenz).toBe('');
    expect(doc.referenz_version).toBeUndefined();
    expect(doc.extra).toEqual([{ name: 'Pizza vom Italiener' }]);
    expect(doc.quelle).toBe('coach');
    expect(doc.geprueft).toBeTruthy();
    await showCard(page, tag);
    const n = await page.evaluate(async () => JSON.stringify(await BL.tools.list().find((x) => x.name === 'get_nutrition').execute({}, {})));
    expect(n).toContain(tag);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
  test('1.6.1 Nährstoff-Check wandert mit in den Reiter Plan (und zurück nach Heute)', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'ernaehrung:plan');
    const chk = page.locator('#panel-tag #hdCheck');
    await expect(chk).toBeVisible();
    await expect(page.locator('#panel-heute #hdCheck')).toHaveCount(0);
    expect(await chk.evaluate((el) => el.open)).toBe(false);
    await chk.locator('summary').click();
    expect(await chk.evaluate((el) => el.open)).toBe(true);
    await go(page, 'ernaehrung:heute');
    await expect(page.locator('#panel-heute #hdCheck')).toBeVisible();
    await expect(page.locator('#panel-tag #hdCheck')).toHaveCount(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});
