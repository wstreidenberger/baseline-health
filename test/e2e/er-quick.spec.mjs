/* Ernährung P5: Schnell erfassen (Sheet über ernaehrung:plus und Heute), Allergen-Warnzeile, Favoriten, Etikett per KI-Sitzung,
   Nährstoff-Check mit Profil (ref_w, Hervorhebung, Ziele), Markierung unpassender Vorschläge, Slot ernaehrung:einkaeufe:actions.
   Daten: nur das synthetische Beispiel (test/fixtures/export-sample.json); das Ernährungsprofil wird je Test gesetzt. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const settle = (page, ms = 500) => page.waitForTimeout(ms);
const go = (page, tok) => page.evaluate((t) => BL.nav.go(t), tok);
const dump = (page, coll) => page.evaluate((c) => BL.storeAdmin.dump(c), coll);
const ER = '#host-er';
const today = (page) => page.evaluate(() => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); });

async function openApp(page, { lang = 'de' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (l) => { await BL.backup.markStarted(); try { localStorage.removeItem('bl.lang'); localStorage.removeItem('ernaehrung_activeTag'); localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config && BL.nutri);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
async function openEr(page) {
  await go(page, 'ernaehrung');
  await page.waitForSelector(`${ER} #hdToday`, { state: 'attached' });
  await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
  await settle(page, 600);
}
const putDoc = (page, path, data) => page.evaluate(async ([p, d]) => { const s = await BL.store(''); await s.doc(p).set(d); }, [path, data]);
const setProfil = (page, doc) => page.evaluate(async (d) => { await BL.nutri.profil.save(d, { ziele: false }); }, doc);
const sheet = (page) => page.locator(`${ER} .sheet.qk-sheet`);
async function openQuickPlus(page) {
  await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
  await page.locator(`${ER} .sheet .menu`).getByRole('button', { name: 'Schnell erfassen' }).click();
  await expect(sheet(page)).toBeVisible();
}

test.describe('Ernährung P5: Schnell erfassen', () => {
  test('Sheet über das Kopf-„+“: eigenes vor Basis, Standardportion als erster Chip, Basis-Zeile wird übernommen, Journal und Rückgängig', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await putDoc(page, 'lebensmittel/lachsaufstrich', { name: 'Lachsaufstrich', kategorie: 'Protein', portion: '100 g', kcal: 200, protein_g: 10, fett_g: 15, kh_g: 2, quelle_typ: 'Etikett' });
    await openEr(page);
    await openQuickPlus(page);
    const first = ER + ' .sheet.qk-sheet .qk-pick';
    await page.locator('#host-er #qkQ').fill('lachs');
    const names = await page.locator(first).evaluateAll((els) => els.map((e) => e.querySelector('b').textContent.trim()));
    expect(names[0]).toContain('Lachsaufstrich');
    expect(names.findIndex((n) => n.startsWith('Lachs, roh'))).toBeGreaterThan(0);
    await page.locator(first + '[data-id="lachs"]').click();
    const chips = sheet(page).locator('.qk-chip[data-qk="chip"]');
    await expect(chips.first()).toContainText('1 Filet 150 g');
    await expect(chips.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet(page).locator('#qkSum')).toContainText('kcal');
    await sheet(page).locator('#qkSave').click();
    await expect(sheet(page).locator('.qk-done')).toBeVisible();
    const iso = await today(page);
    const lm = (await dump(page, 'lebensmittel')).lachs;
    expect(lm).toBeTruthy();
    expect(lm.quelle_typ).toBe('Richtwert (BLS 4.0)');
    expect(lm.basis_id).toBe('lachs');
    const log = (await dump(page, 'ernaehrung_log'))[iso];
    expect(log.extra.length).toBe(1);
    expect(log.extra[0]).toMatchObject({ ref: 'lachs', f: 1.5 });
    expect(log.extra[0].label).toContain('1 Filet 150 g');
    expect(log.summe.kcal).toBe(Math.round(lm.kcal * 1.5));
    const journal = Object.values(await dump(page, 'coach_vorschlaege')).filter((d) => d.tool === 'log_meal');
    expect(journal.length).toBe(1);
    expect(journal[0].status).toBe('eingetragen');
    expect(journal[0].direkt).toBe(true);
    /* Heute zeigt den Eintrag */
    await expect(page.locator(`${ER} #hdToday`)).toContainText('Lachs, roh');
    /* Rückgängig aus dem Sheet */
    await sheet(page).getByRole('button', { name: 'Rückgängig' }).click();
    await expect(sheet(page).locator('#qkQ')).toBeVisible();
    await settle(page, 400);
    expect((await dump(page, 'ernaehrung_log'))[iso]).toBeUndefined();
    expect(Object.values(await dump(page, 'coach_vorschlaege')).find((d) => d.tool === 'log_meal').status).toBe('rueckgaengig');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Höchstens 3 Taps: Heute-Knopf, Favorit antippen, Speichern; Stern setzt favorit in lebensmittel', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await openEr(page);
    /* Stern: Suche nach Skyr, Stern an der Zeile */
    await page.locator(`${ER} #hdToday [data-act="quick"]`).click();
    await page.locator('#host-er #qkQ').fill('skyr');
    await sheet(page).locator('.qk-star').first().click();
    await expect.poll(async () => (await dump(page, 'lebensmittel')).skyr_natur.favorit).toBe(true);
    await page.locator('#host-er #qkQ').fill('');
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    /* Tap 1: Knopf in Heute, Tap 2: Favorit, Tap 3: Speichern */
    await page.locator(`${ER} #hdToday [data-act="quick"]`).click();
    await expect(sheet(page).locator('h3:has-text("Favoriten")')).toBeVisible();
    await sheet(page).locator('.qk-pick', { hasText: 'Skyr natur' }).first().click();
    await sheet(page).locator('#qkSave').click();
    await expect(sheet(page).locator('.qk-done')).toBeVisible();
    const iso = await today(page);
    const log = (await dump(page, 'ernaehrung_log'))[iso];
    expect(log.extra[0]).toMatchObject({ ref: 'skyr_natur', f: 1 });
    /* Tippflächen */
    await sheet(page).getByRole('button', { name: 'Noch eins' }).click();
    await sheet(page).locator('.qk-pick').first().click();
    const sizes = await sheet(page).locator('.qk-chip, #qkSave, .qk-star, .linkbtn').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Allergen-Warnzeile: „Enthält Fisch“ bei alg-Treffer, „vermutlich“ bei Namensheuristik; Einträge bleiben möglich', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await openEr(page);
    await setProfil(page, { form: 'omnivor', allergene: ['milch', 'fisch'] });
    await page.waitForFunction(() => true);
    await page.locator(`${ER} #hdToday [data-act="quick"]`).click();
    await page.locator('#host-er #qkQ').fill('lachs, roh');
    await sheet(page).locator('.qk-pick', { hasText: 'Lachs, roh' }).first().click();
    await expect(sheet(page).locator('.qk-warn.allergen').first()).toContainText('Enthält Fisch');
    await expect(sheet(page).locator('.qk-warn.vermutet')).toHaveCount(0);
    await sheet(page).getByRole('button', { name: /Zurück/ }).click();
    await page.locator('#host-er #qkQ').fill('skyr');
    await sheet(page).locator('.qk-pick', { hasText: 'Skyr natur' }).first().click();
    await expect(sheet(page).locator('.qk-warn.vermutet')).toContainText('Enthält vermutlich Milch');
    await expect(sheet(page).locator('#qkSave')).toBeEnabled();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Etikett per KI-Sitzung: Knopf ruft den Handoff-Weg für „lebensmittel“ und schließt das Sheet', async ({ page }) => {
    const errors = await openApp(page);
    await openEr(page);
    await page.evaluate(() => { window.__imp = []; BL.handoff.importOrCoach = (kind, fn, root) => { window.__imp.push([kind, !!root]); return Promise.resolve({ ok: true }); }; });
    await openQuickPlus(page);
    await sheet(page).locator('.qk-label').click();
    expect(await page.evaluate(() => window.__imp)).toEqual([['lebensmittel', true]]);
    await expect(sheet(page)).toHaveCount(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Bewegung: mit prefers-reduced-motion keine Animation im Sheet', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openApp(page);
    await openEr(page);
    await openQuickPlus(page);
    const anim = await sheet(page).locator('.qk-cont').evaluate((e) => getComputedStyle(e).animationName);
    expect(anim).toBe('none');
  });

  test('Englisch: Sheet und Warnzeile übersetzt', async ({ page }) => {
    const errors = await openApp(page, { lang: 'en' });
    await openEr(page);
    await setProfil(page, { form: 'omnivor', allergene: ['milch'] });
    await page.locator(`${ER} #hdToday [data-act="quick"]`).click();
    await expect(sheet(page).locator('.sheet-h h2')).toHaveText('Quick add');
    await page.locator('#host-er #qkQ').fill('skyr');
    await sheet(page).locator('.qk-pick', { hasText: 'Skyr natur' }).first().click();
    await expect(sheet(page).locator('.qk-warn')).toContainText('Probably contains milk');
    await expect(sheet(page).getByRole('button', { name: 'Dinner' })).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});

test.describe('Ernährung P5: Check, Vorschläge, Slot', () => {
  test('Nährstoff-Check: ref_w bei Geschlecht w, Hervorhebung nach Form, Ziele aus dem Profil, wenn der Tag keine eigenen hat', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await openEr(page);
    const checkRows = () => page.locator(`${ER} #vsCheck .nc`).evaluateAll((els) => els.map((e) => ({ nm: e.querySelector('.nm2').dataset.nut || e.querySelector('.nm2').textContent, val: e.querySelector('.val').textContent, hv: e.classList.contains('hv') })));
    const val = (rows, nm) => rows.find((r) => r.nm === nm).val;
    await page.locator(`${ER} #hdCheck > summary`).click();
    let rows = await checkRows();
    expect(val(rows, 'Eisen')).toContain('/ 11 mg');
    expect(rows.some((r) => r.hv)).toBe(false);
    /* Frau, vegan: Eisen-Referenz 16 mg, B12 und Eisen im Fokus */
    await page.evaluate(async () => { await BL.config.save({ profile: { geschlecht: 'w' } }); });
    await setProfil(page, { form: 'vegan', konzepte: ['wfpb'] });
    await expect.poll(async () => (await checkRows()).some((r) => r.hv)).toBe(true);
    rows = await checkRows();
    expect(val(rows, 'Eisen')).toContain('/ 16 mg');
    expect(val(rows, 'Magnesium')).toContain('/ 300 mg');
    expect(val(rows, 'Zink')).toContain('/ 8 mg');
    expect(rows.filter((r) => r.hv).map((r) => r.nm)).toEqual(expect.arrayContaining(['Vitamin B12', 'Eisen']));
    await expect(page.locator(`${ER} #vsCheck .prof-note`)).toContainText('Vegan');
    /* Ziele: Tag mit Standardwerten (keine eigenen) übernimmt die Profil-Ziele; mit eigenen Zielen bleibt er unverändert */
    expect((await page.evaluate(() => BL.er.today())).ziel_kcal).toBe(2300);
    await putDoc(page, 'beispieltag/standard', { ...(await dump(page, 'beispieltag')).standard, ziel_kcal: 1840, ziel_protein: 150, ziel_ballaststoffe: 30, ziel_ges_fett: 20 });
    await page.evaluate(async () => { const d = await BL.nutri.profil.load(); d.ziele = { kcal: 2222, protein_g: 111, ballaststoffe_g: 33, ges_fett_g: 22 }; await BL.nutri.profil.save(d, { ziele: false }); });
    await expect.poll(async () => (await page.evaluate(() => BL.er.today())).ziel_kcal).toBe(2222);
    expect((await page.evaluate(() => BL.er.today())).ziel_protein).toBe(111);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Vorschläge: Tag „fleisch“ bei vegan ist markiert, passende nicht', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page);
    await putDoc(page, 'vorschlaege/p5_fleisch', { typ: 'vorschlag', titel: 'Hähnchenbrust zum Abend', tags: ['fleisch', 'tierisch'], status: 'offen', luecke: 'Eisen', prioritaet: 1, grund: 'Test' });
    await putDoc(page, 'vorschlaege/p5_linsen', { typ: 'vorschlag', titel: 'Rote Linsen', tags: ['vegan'], status: 'offen', luecke: 'Eisen', prioritaet: 2, grund: 'Test' });
    await openEr(page);
    await setProfil(page, { form: 'vegan' });
    await page.evaluate(() => BL.nav.go('ernaehrung:vorschlaege'));
    await expect(page.locator(`${ER} #panel-vorschlaege`)).toBeVisible();
    const row = (id) => page.locator(`${ER} #vsList .vx[data-vsid="${id}"]`);
    await expect(row('p5_fleisch')).toHaveClass(/nofit/);
    await expect(row('p5_fleisch').locator('.vx-nofit')).toContainText('Ernährungsform (Vegan)');   // seit Übernahme aus Artifact-Version 38: die Marke nennt den Grund, nicht mehr den festen Text
    await expect(row('p5_fleisch').locator('.vx-nofit')).not.toContainText('Passt nicht zu deinem Profil');
    await expect(row('p5_linsen')).not.toHaveClass(/nofit/);
    expect(await page.locator(`${ER} #vsList .vx.nofit`).count()).toBeGreaterThanOrEqual(1);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Slot ernaehrung:einkaeufe:actions: Einträge anderer Pakete erscheinen (P6: zwei), ein hinzugefügter Eintrag kommt dazu, Entfernen nimmt nur ihn weg', async ({ page }) => {
    const errors = await openApp(page);
    await openEr(page);
    await page.evaluate(() => BL.nav.go('ernaehrung:einkaeufe'));
    await expect(page.locator(`${ER} #panel-einkaeufe`)).toBeVisible();
    const acts = page.locator(`${ER} #ekActions`);
    await expect(acts).toBeVisible();   // P6 registriert „Einkauf per KI-Sitzung erfassen“ und „Bon-PDF einlesen“; ohne Einträge bliebe der Container unsichtbar
    await expect(acts.getByRole('button')).toHaveCount(2);
    await page.evaluate(() => { window.__tap = 0; window.__rm = BL.ui.ext.add('ernaehrung:einkaeufe:actions', { id: 'p5-test', label: 'Test-Aktion Einkauf', icon: 'plus', onTap: () => { window.__tap++; } }); });
    await expect(acts.getByRole('button')).toHaveCount(3);
    await acts.getByRole('button', { name: 'Test-Aktion Einkauf' }).click();
    expect(await page.evaluate(() => window.__tap)).toBe(1);
    await page.evaluate(() => window.__rm());
    await expect(acts.getByRole('button')).toHaveCount(2);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});
