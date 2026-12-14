/* W-KM: Körpermaße und DEXA (Bereich km, Token koerpermasse). Synthetische Daten, Uhr fest auf 2026-11-01 12:00 (Europe/Berlin). */
import { test, expect } from '@playwright/test';
import { getDoc, putDoc, setMock, grantConsent } from '../helpers/c-helpers.mjs';

const NOW = '2026-11-01T12:00:00+01:00';
const HEUTE = '2026-11-01';
const km = (page) => page.locator('#host-km');
const sheet = (page) => km(page).locator('.sheet');

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.measure && BL.i18n);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
  await page.evaluate(async (l) => { await BL.backup.markStarted(); try { localStorage.removeItem('bl.lang'); if (l) localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, o.lang || null);
  if (o.lang) {
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config);
  }
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  if (o.profil) await page.evaluate(async (p) => { await BL.config.patch({ profile: p }); }, o.profil);
  return errors;
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const seed = (page, id, data) => putDoc(page, 'koerper_messungen/' + id, Object.assign({ datum: id }, data));

async function scanTouch(page) {
  return page.evaluate(() => {
    const bad = [];
    const sel = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button]';
    const h = document.getElementById('host-km');
    const roots = [h && h.shadowRoot].filter(Boolean);
    roots.forEach((root) => root.querySelectorAll(sel).forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (el.closest('[hidden]') || el.closest('[data-off]')) return;
      let w = r.width, h2 = r.height;
      const ps = getComputedStyle(el, '::after');
      if (ps.content !== 'none' && ps.position === 'absolute') { w = Math.max(w, parseFloat(ps.width) || 0); h2 = Math.max(h2, parseFloat(ps.height) || 0); }
      if (w < 43.5 || h2 < 43.5) bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} ${Math.round(r.width)}x${Math.round(r.height)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
    }));
    return bad;
  });
}

test.describe('Bereich Körpermaße & DEXA', () => {
  test('öffnet mit Segmenten Maße und DEXA, Zeile in Profil & Mehr, Einstieg im Körper-Plus', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'koerpermasse');
    await expect(km(page).locator('#kmSegM')).toHaveText('Maße');
    await expect(km(page).locator('#kmSegD')).toHaveText('DEXA');
    await expect(km(page).locator('#kmAddM')).toBeVisible();
    await expect(km(page).locator('#kmAddM')).toHaveText('Körpermaße eintragen');
    await expect(km(page).locator('#kmLeerM')).toBeVisible();
    await km(page).locator('#kmSegD').click();
    await expect(km(page).locator('#kmAddD')).toBeVisible();
    await expect(km(page).locator('#kmAddM')).toBeHidden();
    await expect(km(page).locator('#kmLeerD')).toBeVisible();
    await expect(km(page).locator('#kmFuss')).toHaveText('Selbst erfasste Daten, keine ärztliche Bewertung.');
    /* Profil & Mehr */
    await seed(page, '2026-10-20', { hals_cm: 38, quelle: 'manuell' });
    /* 1.9: Die Zeile steht nicht mehr in „Mehr“ (hub koerper); der Bereich liegt als Reiter Maße unter Körper, das Token koerpermasse bleibt */
    await go(page, 'profil');
    await expect(page.locator('#host-pr').locator('[data-ext="koerpermasse"]')).toHaveCount(0);
    expect(await page.evaluate(() => BL.nav.meta('koerpermasse').hub)).toBe('koerper');
    await go(page, 'koerper', { sub: 'masse' });
    await page.locator('#host-km #kmSegM').click();   /* km merkt sich den zuletzt gewählten Reiter (DEXA) */
    await expect(page.locator('#host-km #kmAddM')).toBeVisible();
    /* Körper: Plus-Eintrag öffnet das Formular im Reiter Maße */
    const r = await page.evaluate(async () => {
      const e = BL.ui.ext.list('koerper:plus').find((x) => x.id === 'koerpermasse');
      if (!e) return null;
      BL.nav.go('uebersicht');
      await e.onTap(BL.nav.root('km'));
      return { cur: BL.nav.current(), sub: BL.nav.currentSub() };
    });
    expect(r).toEqual({ cur: 'koerper', sub: 'masse' });
    await expect(sheet(page).first()).toContainText('Körpermaße eintragen');
    expect(errors).toEqual([]);
  });

  test('Umfänge speichern: ergänzt den vorhandenen Taillenwert desselben Tages, Quelle manuell, Reihenfolge der Felder', async ({ page }) => {
    const errors = await start(page);
    await seed(page, HEUTE, { taille_cm: 86, quelle: 'manuell' });
    await go(page, 'koerpermasse', { add: 'masse' });
    await expect(sheet(page)).toBeVisible();
    const labels = await sheet(page).locator('.field > label').allTextContents();
    expect(labels.map((l) => l.replace(/ \(cm\)$/, ''))).toEqual(['Datum', 'Hals', 'Schultern', 'Brust', 'Taille', 'Bauch (Nabelhöhe)', 'Hüfte', 'Oberarm links', 'Oberarm rechts',
      'Unterarm links', 'Unterarm rechts', 'Oberschenkel links', 'Oberschenkel rechts', 'Wade links', 'Wade rechts', 'Körpergröße']);   /* Größe nur, solange sie im Profil fehlt */
    await expect(sheet(page).locator('#kmF_taille_cm')).toHaveAttribute('placeholder', '86,0');
    await sheet(page).getByLabel('Hals (cm)').fill('38,5');
    await sheet(page).getByLabel('Bauch (Nabelhöhe) (cm)').fill('84');
    await sheet(page).getByLabel('Oberarm links (cm)').fill('35,5');
    await sheet(page).getByLabel('Oberarm rechts (cm)').fill('36');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page)).toHaveCount(0);
    const d = await getDoc(page, 'koerper_messungen/' + HEUTE);
    expect(d).toMatchObject({ datum: HEUTE, taille_cm: 86, hals_cm: 38.5, bauch_cm: 84, oberarm_l_cm: 35.5, oberarm_r_cm: 36, quelle: 'manuell' });
    await expect(km(page).locator('[data-g="oberarm"]')).toContainText(/L 35,5\s*R 36,0 cm/);   /* Paarwerte zweizeilig mit L/R (320 px) */
    await expect(km(page).locator('[data-g="hals"]')).toContainText('38,5');
    expect(errors).toEqual([]);
  });

  test('Umfänge am Tag eines DEXA-Scans lassen die Quelle dexa stehen', async ({ page }) => {
    const errors = await start(page);
    await seed(page, HEUTE, { koerperfett_pct: 17.1, quelle: 'dexa', anbieter: 'Praxis A' });
    await go(page, 'koerpermasse', { add: 'masse' });
    await sheet(page).getByLabel('Wade links (cm)').fill('38');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await getDoc(page, 'koerper_messungen/' + HEUTE)).toMatchObject({ koerperfett_pct: 17.1, quelle: 'dexa', anbieter: 'Praxis A', wade_l_cm: 38 });
    expect(errors).toEqual([]);
  });

  test('Liste zeigt Delta zur vorigen Messung; Rechenwerte Taille/Hüfte und Taille/Größe nur als Zahl; Detail mit Verlauf', async ({ page }) => {
    const errors = await start(page, { profil: { geburtsdatum: '1990-01-01', geschlecht: 'm', groesse_cm: 180 } });
    await seed(page, '2026-10-01', { taille_cm: 88, hueften_cm: 100, oberarm_l_cm: 35, oberarm_r_cm: 36, quelle: 'manuell' });
    await seed(page, '2026-10-20', { taille_cm: 86.5, hueften_cm: 100, oberarm_l_cm: 35.5, oberarm_r_cm: 35.8, quelle: 'manuell' });
    await go(page, 'koerpermasse');
    const tr = km(page).locator('[data-g="taille"]');
    await expect(tr).toContainText('86,5 cm');
    await expect(tr).toContainText('−1,5 cm zur vorigen Messung');
    const oa = km(page).locator('[data-g="oberarm"]');
    await expect(oa).toContainText('L +0,5');
    await expect(oa).toContainText('R −0,2');
    const calc = km(page).locator('#kmCalc');
    await expect(calc).toBeVisible();
    await expect(calc.locator('[data-calc]').nth(0)).toContainText('0,87');
    await expect(calc.locator('[data-calc]').nth(1)).toContainText('0,48');
    await expect(calc).not.toContainText(/normal|gesund|Risiko|Übergewicht/i);
    await oa.click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).toContainText('Unterschied links/rechts: 0,3 cm');
    await expect(sheet(page).locator('svg.km-ch')).toBeVisible();
    await expect(sheet(page).locator('.km-hist li')).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test('DEXA speichern: quelle dexa, Anbieter, Gesamt/Regional/Knochen; Liste mit Delta, Detail mit Delta zum vorigen Scan', async ({ page }) => {
    const errors = await start(page);
    await seed(page, '2026-08-01', { koerperfett_pct: 19, fettfreie_masse_kg: 61.5, bmd_gcm2: 1.24, quelle: 'dexa', anbieter: 'Praxis A' });
    await go(page, 'koerpermasse', { add: 'dexa' });
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).toContainText('Gesamt');
    await expect(sheet(page)).toContainText('Regional');
    await expect(sheet(page)).toContainText('Knochen');
    await sheet(page).locator('#kmAnb').fill('Praxis Test');
    await sheet(page).getByLabel('Körperfett (%)').fill('18,2');
    await sheet(page).getByLabel('Fettfreie Masse (kg)').fill('62');
    await sheet(page).getByLabel('Fettmasse Arme (kg)').fill('3,1');
    await sheet(page).getByLabel('Knochendichte (BMD) (g/cm²)').fill('1,25');
    await sheet(page).getByLabel('T-Score').fill('-0,4');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page)).toHaveCount(0);
    const d = await getDoc(page, 'koerper_messungen/' + HEUTE);
    expect(d).toMatchObject({ datum: HEUTE, quelle: 'dexa', anbieter: 'Praxis Test', koerperfett_pct: 18.2, fettfreie_masse_kg: 62, fett_arme_kg: 3.1, bmd_gcm2: 1.25, t_score: -0.4 });
    const rows = km(page).locator('#kmDRows .row');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('Praxis Test');
    await expect(rows.nth(0)).toContainText('−0,8 % zum vorigen Scan');
    await expect(rows.nth(0)).toContainText('18,2 %');
    await rows.nth(0).click();
    const sh = sheet(page);
    await expect(sh.locator('[data-k="koerperfett_pct"]')).toContainText('18,2 %');
    await expect(sh.locator('[data-k="koerperfett_pct"]')).toContainText('−0,8 % zum vorigen Scan');
    await expect(sh.locator('[data-k="fettfreie_masse_kg"]')).toContainText('+0,5 kg zum vorigen Scan');
    await expect(sh.locator('[data-k="bmd_gcm2"]')).toContainText('1,25 g/cm²');
    await expect(sh.locator('[data-k="t_score"]')).toContainText(/[-−]0,4/);
    await expect(sh.locator('[data-k="t_score"] small')).toHaveCount(0);
    await expect(sh).toContainText('Vorheriger Scan');
    await expect(sh).toContainText('Selbst erfasste Daten, keine ärztliche Bewertung.');
    const text = await sh.innerText();
    expect(text).not.toMatch(/osteo|diagnos|normal|auffällig/i);
    expect(errors).toEqual([]);
  });

  test('Fehlertexte: Bereichsverletzung, leeres Formular, kein Datum; es wird nichts geschrieben', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'koerpermasse', { add: 'masse' });
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page).locator('#kmM')).toContainText('mindestens einen Wert');
    await sheet(page).getByLabel('Hals (cm)').fill('300');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page).locator('#kmM')).toContainText('Hals (cm)'.replace(' (cm)', ''));
    await expect(sheet(page).locator('#kmM')).toContainText('von 10 bis 250');
    expect(await getDoc(page, 'koerper_messungen/' + HEUTE)).toBeNull();
    await sheet(page).getByLabel('Hals (cm)').fill('abc');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page).locator('#kmM')).toContainText('von 10 bis 250');
    await sheet(page).getByLabel('Hals (cm)').fill('38');
    await sheet(page).locator('#kmD').fill('');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page).locator('#kmM')).toContainText('Datum');
    expect(await getDoc(page, 'koerper_messungen/' + HEUTE)).toBeNull();
    /* DEXA: Score außerhalb -6 bis 6, Anteil über 70 */
    await page.evaluate(() => BL.ui.closeAll());
    await go(page, 'koerpermasse', { add: 'dexa' });
    await sheet(page).getByLabel('T-Score').fill('9');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page).locator('#kmM')).toContainText('von -6 bis 6');
    await sheet(page).getByLabel('T-Score').fill('');
    await sheet(page).getByLabel('Fett Android-Region (%)').fill('80');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page).locator('#kmM')).toContainText('von 0 bis 70');
    expect(await getDoc(page, 'koerper_messungen/' + HEUTE)).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Kern prüft die Bereiche ebenfalls (BL.measure.save) und merkt sich Anbieter, Notiz', async ({ page }) => {
    const errors = await start(page);
    const save = (inp) => page.evaluate(async (i) => { try { const r = await BL.measure.save(i); return { ok: true, doc: r.doc }; } catch (e) { return { ok: false, code: e.code, message: e.message }; } }, inp);
    const bad = await save({ art: 'koerperzusammensetzung', datum: HEUTE, felder: { hals_cm: 5 } });
    expect(bad).toMatchObject({ ok: false, code: 'invalid_argument' });
    expect((await save({ art: 'koerperzusammensetzung', datum: HEUTE, felder: { fett_gynoid_pct: 71 } })).ok).toBe(false);
    expect((await save({ art: 'koerperzusammensetzung', datum: HEUTE, felder: { mager_beine_kg: 201 } })).ok).toBe(false);
    expect((await save({ art: 'koerperzusammensetzung', datum: HEUTE, felder: { z_score: -7 } })).ok).toBe(false);
    const ok = await save({ art: 'koerperzusammensetzung', datum: HEUTE, quelle: 'dexa', anbieter: 'A'.repeat(80), notiz: 'Test', felder: { viszeralfett_kg: 0.4, mager_rumpf_kg: 30.2, z_score: 0.3 } });
    expect(ok.ok).toBe(true);
    expect(ok.doc.anbieter).toHaveLength(60);
    expect(ok.doc).toMatchObject({ quelle: 'dexa', viszeralfett_kg: 0.4, mager_rumpf_kg: 30.2, z_score: 0.3, notiz: 'Test' });
    expect(await page.evaluate(() => BL.measure.ratios({ taille_cm: 90, hueften_cm: 100 }, 180))).toEqual({ whr: 0.9, whtr: 0.5 });
    expect(await page.evaluate(() => BL.measure.ratios({ taille_cm: 90 }, null))).toEqual({ whr: null, whtr: null });
    expect(errors).toEqual([]);
  });

  test('Longevity-Kachel Körperzusammensetzung verweist mit „Alle DEXA-Werte“ auf das DEXA-Segment', async ({ page }) => {
    const errors = await start(page);
    await seed(page, HEUTE, { koerperfett_pct: 17.1, quelle: 'dexa' });
    await go(page, 'longevity');
    const link = page.locator('#host-lg').getByRole('button', { name: 'Alle DEXA-Werte' });
    await expect(link).toBeVisible();
    await link.click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('koerpermasse');
    await expect(km(page).locator('#kmSegD')).toHaveAttribute('aria-pressed', 'true');
    await expect(km(page).locator('#kmDRows .row')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('Sprache Englisch: Segmente, Schaltflächen, Formular, Fußzeile', async ({ page }) => {
    const errors = await start(page, { lang: 'en' });
    await go(page, 'koerpermasse');
    await expect(km(page).locator('#kmSegM')).toHaveText('Measures');
    await expect(km(page).locator('#kmAddM')).toHaveText('Add body measurements');
    await expect(km(page).locator('#kmFuss')).toHaveText('Self-recorded data, not a medical assessment.');
    await km(page).locator('#kmAddM').click();
    await expect(sheet(page).getByLabel('Waist (cm)')).toBeVisible();
    await expect(sheet(page).getByLabel('Upper arm left (cm)')).toBeVisible();
    await sheet(page).getByLabel('Neck (cm)').fill('999');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page).locator('#kmM')).toContainText('must be a number from 10 to 250');
    await page.evaluate(() => BL.ui.closeAll());
    await km(page).locator('#kmSegD').click();
    await km(page).locator('#kmAddD').click();
    await expect(sheet(page).getByLabel('Body fat (%)')).toBeVisible();
    await expect(sheet(page)).toContainText('Bone');
    expect(errors).toEqual([]);
  });

  test('Tippziele >= 44 px und kein Querscroll bei 320 px (beide Segmente und beide Formulare)', async ({ page }) => {
    const errors = await start(page, { size: [320, 700] });
    await seed(page, '2026-10-01', { taille_cm: 88, hueften_cm: 100, oberarm_l_cm: 35, oberarm_r_cm: 36, quelle: 'manuell' });
    await seed(page, '2026-10-20', { koerperfett_pct: 18, fettfreie_masse_kg: 62, bmd_gcm2: 1.25, quelle: 'dexa', anbieter: 'Eine Praxis mit besonders langem Namen für den Test' });
    const overflow = () => page.evaluate(() => {
      const h = document.getElementById('host-km'), r = h.shadowRoot;
      const els = [document.documentElement, h, ...r.querySelectorAll('.wrap, .sheet, .sheet-b, .km-form')];
      return els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.tagName + '.' + e.className + ' ' + e.scrollWidth + '>' + e.clientWidth);
    });
    await go(page, 'koerpermasse');
    expect(await scanTouch(page), 'Maße').toEqual([]);
    expect(await overflow(), 'Querscroll Maße').toEqual([]);
    await km(page).locator('#kmAddM').click();
    await page.waitForTimeout(500);
    expect(await scanTouch(page), 'Formular Maße').toEqual([]);
    expect(await overflow(), 'Querscroll Formular Maße').toEqual([]);
    await page.evaluate(() => BL.ui.closeAll());
    await km(page).locator('#kmSegD').click();
    await page.waitForTimeout(500);   // Einblend-Animation des Panels abwarten
    expect(await scanTouch(page), 'DEXA').toEqual([]);
    expect(await overflow(), 'Querscroll DEXA').toEqual([]);
    await km(page).locator('#kmDRows .row').first().click();
    await page.waitForTimeout(500);
    expect(await scanTouch(page), 'Detail DEXA').toEqual([]);
    expect(await overflow(), 'Querscroll Detail').toEqual([]);
    await page.evaluate(() => BL.ui.closeAll());
    await km(page).locator('#kmAddD').click();
    await page.waitForTimeout(500);
    expect(await scanTouch(page), 'Formular DEXA').toEqual([]);
    expect(await overflow(), 'Querscroll Formular DEXA').toEqual([]);
    await page.screenshot({ path: 'test-results/wkm/dexa-form-320.png' });
    expect(errors).toEqual([]);
  });
  /* ---------- 1.6 P1: einzelne Messung löschen ---------- */
  const delDoc = (page, id) => page.evaluate(async (i) => { const s = await (await BL.store('')).doc('koerper_messungen/' + i).get(); return s && s.exists ? s.data() : null; }, id);

  test('K1: Messung einer Gruppe löschen (erst fragen, dann löschen); einziger Wert → Dokument weg', async ({ page }) => {
    const errors = await start(page);
    await seed(page, '2026-10-01', { taille_cm: 88, hueften_cm: 100, quelle: 'manuell' });
    await seed(page, '2026-10-20', { taille_cm: 86.5, quelle: 'manuell' });
    await go(page, 'koerpermasse');
    await km(page).locator('[data-g="taille"]').click();
    const del = sheet(page).locator('[data-del-m="2026-10-20"]');
    await expect(del).toHaveText('Löschen');
    await del.click();
    await expect(del).toHaveText('Wirklich löschen?');
    expect(await delDoc(page, '2026-10-20')).not.toBeNull();
    await del.click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await delDoc(page, '2026-10-20')).toBeNull();
    expect(await delDoc(page, '2026-10-01')).toMatchObject({ taille_cm: 88, hueften_cm: 100 });
    await expect(km(page).locator('[data-g="taille"]')).toContainText('88,0');
    await km(page).locator('[data-g="taille"]').click();
    await sheet(page).locator('[data-del-m="2026-10-01"]').click();
    await sheet(page).locator('[data-del-m="2026-10-01"]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await delDoc(page, '2026-10-01')).toMatchObject({ hueften_cm: 100 });
    await expect(km(page).locator('[data-g="taille"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('K2: Paar (Oberarm links und rechts) löschen entfernt beide Schlüssel', async ({ page }) => {
    const errors = await start(page);
    await seed(page, '2026-10-20', { oberarm_l_cm: 35, oberarm_r_cm: 36, taille_cm: 86, quelle: 'manuell' });
    await go(page, 'koerpermasse');
    await km(page).locator('[data-g="oberarm"]').click();
    const del = sheet(page).locator('[data-del-m="2026-10-20"]');
    await del.click(); await del.click();
    await expect(sheet(page)).toHaveCount(0);
    const d = await delDoc(page, '2026-10-20');
    expect(d.taille_cm).toBe(86);
    expect(d.oberarm_l_cm).toBeUndefined();
    expect(d.oberarm_r_cm).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('K3: Scan löschen entfernt nur DEXA-Werte; Umfänge bleiben, Quelle manuell', async ({ page }) => {
    const errors = await start(page);
    await seed(page, '2026-10-20', { koerperfett_pct: 18, fettfreie_masse_kg: 62, bmd_gcm2: 1.25, anbieter: 'Praxis A', notiz: 'Test', taille_cm: 86, quelle: 'dexa' });
    await go(page, 'koerpermasse', { sub: 'dexa' });
    await km(page).locator('#kmDRows .row').first().click();
    const del = sheet(page).locator('#kmDelScan');
    await del.click();
    await expect(del).toHaveText('Wirklich löschen?');
    await del.click();
    await expect(sheet(page)).toHaveCount(0);
    const d = await delDoc(page, '2026-10-20');
    expect(d).toMatchObject({ taille_cm: 86, quelle: 'manuell' });
    for (const k of ['koerperfett_pct', 'fettfreie_masse_kg', 'bmd_gcm2', 'anbieter', 'notiz']) expect(d[k], k).toBeUndefined();
    await expect(km(page).locator('#kmDRows .row')).toHaveCount(0);
    await expect(km(page).locator('#kmLeerD')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('K4: Scan ohne weitere Werte löschen entfernt das Dokument', async ({ page }) => {
    const errors = await start(page);
    await seed(page, '2026-10-20', { koerperfett_pct: 18, quelle: 'dexa', anbieter: 'Praxis A' });
    await go(page, 'koerpermasse', { sub: 'dexa' });
    await km(page).locator('#kmDRows .row').first().click();
    await sheet(page).locator('#kmDelScan').click();
    await sheet(page).locator('#kmDelScan').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await delDoc(page, '2026-10-20')).toBeNull();
    await expect(km(page).locator('#kmLeerD')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('K5: erster Tipp ohne zweiten: nach 4,5 s steht wieder „Löschen“, nichts gelöscht', async ({ page }) => {
    const errors = await start(page);
    await seed(page, '2026-10-20', { taille_cm: 86, quelle: 'manuell' });
    await go(page, 'koerpermasse');
    await km(page).locator('[data-g="taille"]').click();
    const del = sheet(page).locator('[data-del-m="2026-10-20"]');
    await del.click();
    await expect(del).toHaveText('Wirklich löschen?');
    await page.waitForTimeout(4500);
    await expect(del).toHaveText('Löschen');
    expect(await delDoc(page, '2026-10-20')).toMatchObject({ taille_cm: 86 });
    expect(errors).toEqual([]);
  });

  test('K6: BL.measure.remove prüft das Datum; fehlendes Dokument ist kein Fehler', async ({ page }) => {
    const errors = await start(page);
    const r = await page.evaluate(async () => {
      const out = {};
      try { await BL.measure.remove({ datum: 'gestern', keys: ['taille_cm'] }); out.code = 'kein Fehler'; } catch (e) { out.code = e.code; }
      out.fehlt = await BL.measure.remove({ datum: '2026-10-20', keys: ['taille_cm'] });
      return out;
    });
    expect(r.code).toBe('invalid_argument');
    expect(r.fehlt).toMatchObject({ geloescht: false, doc: null });
    expect(errors).toEqual([]);
  });

  test('K7: nach dem Löschen zeigt die Longevity-Kachel den vorigen Wert (Snapshot)', async ({ page }) => {
    const errors = await start(page);
    await seed(page, '2026-10-01', { taille_cm: 88, quelle: 'manuell' });
    await seed(page, '2026-10-20', { taille_cm: 86.5, quelle: 'manuell' });
    await page.evaluate(() => BL.measure.remove({ datum: '2026-10-20', keys: ['taille_cm'] }));
    const l = await page.evaluate(() => BL.measure.latest());
    expect(l.koerper).toMatchObject({ datum: '2026-10-01', taille_cm: 88 });
    expect(errors).toEqual([]);
  });
});

/* Figur-Übersicht und Import aus Text oder Screenshot (Arboleaf-Vorbild, 21.11.2026). Werte stammen aus einem erfundenen Beispiel im Arboleaf-Layout. */
const ARBO = 'Grundumfang bearbeiten\nHals\n36,2cm\nSchulter\n110,7cm\nLinker Arm\n35,8cm\nRechter Arm\n35,8cm\nBrust\n99,4cm\nTaille\n87,8cm\nBauch\n98,9cm\n' +
  'Hüfte\n97,9cm\nLinker Obersc...\n55cm\nLinke Wade\n39,2cm\nRechter Obers…\n57,3cm\nRechte Wade\n38,9cm\nBenutzerdefinierte Messungen';
test.describe('Körpermaße: Figur und Import', () => {
  test('F1: BL.measure.parseUmfaenge liest Arboleaf-Text, Zoll, Seiten und lässt Unsicheres weg', async ({ page }) => {
    const errors = await start(page);
    const r = await page.evaluate((t) => ({
      arbo: BL.measure.parseUmfaenge(t),
      zoll: BL.measure.parseUmfaenge('Left thigh 21.6 in\nWaist 34.5"'),
      mix: BL.measure.parseUmfaenge('Bauch (Nabelhöhe) 98,9 cm; Oberschenkel rechts 57,3; Unterarm L 30; Oberarm 36; warm 40'),
      spalten: BL.measure.parseUmfaenge('Hals Schulter\n36,2cm 110,7cm'),
      leer: BL.measure.parseUmfaenge('Gewicht 80 kg'),
      bereich: BL.measure.parseUmfaenge('Taille 8 cm'),
    }), ARBO);
    expect(r.arbo.n).toBe(12);
    expect(r.arbo.felder).toEqual({ hals_cm: 36.2, schulter_cm: 110.7, oberarm_l_cm: 35.8, oberarm_r_cm: 35.8, brust_cm: 99.4, taille_cm: 87.8, bauch_cm: 98.9,
      hueften_cm: 97.9, oberschenkel_l_cm: 55, wade_l_cm: 39.2, oberschenkel_r_cm: 57.3, wade_r_cm: 38.9 });
    expect(r.zoll).toEqual({ felder: { oberschenkel_l_cm: 54.9, taille_cm: 87.6 }, n: 2, zoll: true });
    expect(r.mix.felder).toEqual({ bauch_cm: 98.9, oberschenkel_r_cm: 57.3, unterarm_l_cm: 30 });   /* Oberarm ohne Seite fällt weg */
    expect(r.spalten.n).toBe(0);
    expect(r.leer.n).toBe(0);
    expect(r.bereich.n).toBe(0);
    expect(errors).toEqual([]);
  });

  test('F2: Figur zeigt die letzten Werte links und rechts; Tippen öffnet Verlauf oder Formular; „Wo messen?“ mit 10 Linien', async ({ page }) => {
    const errors = await start(page, { size: [320, 700] });
    await seed(page, '2026-10-20', { taille_cm: 86.5, oberarm_l_cm: 35.5, quelle: 'manuell' });
    await go(page, 'koerpermasse');
    await expect(km(page).locator('#kmFigT')).toHaveText('Übersicht');
    await expect(km(page).locator('.km-fc')).toHaveCount(14);
    await expect(km(page).locator('[data-fg="taille_cm"]')).toContainText('86,5 cm');
    await expect(km(page).locator('[data-fg="oberarm_l_cm"]')).toContainText('Oberarm L');
    await expect(km(page).locator('[data-fg="hals_cm"]')).toContainText('–');
    expect(await scanTouch(page)).toEqual([]);
    const breit = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(breit).toBeLessThanOrEqual(320);
    await km(page).locator('[data-fg="taille_cm"]').click();
    await expect(sheet(page).locator('.km-val')).toContainText('86,5');
    await sheet(page).locator('.sheet-x, [data-close], .close').first().click().catch(() => {});
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await km(page).locator('[data-fg="hals_cm"]').click();
    await expect(sheet(page).locator('#kmF_hals_cm')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await km(page).locator('#kmWo').click();
    await expect(sheet(page).locator('.km-ml line')).toHaveCount(10);
    await expect(sheet(page).locator('.km-wo-l li')).toHaveCount(10);
    await expect(sheet(page).locator('.km-wo-l li').nth(3)).toContainText('Mitte zwischen unterster Rippe und Beckenkamm');
    expect(errors).toEqual([]);
  });

  test('F3: Text-Import füllt das Formular vor, gespeichert wird erst mit „Speichern“', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'koerpermasse');
    await km(page).locator('#kmImpM').click();
    await sheet(page).locator('#kmImpTx').fill('Gewicht 80 kg');
    await sheet(page).locator('#kmImpGo').click();
    await expect(sheet(page).locator('#kmImpM')).toContainText('Keine Maße erkannt');
    await sheet(page).locator('#kmImpTx').fill(ARBO);
    await sheet(page).locator('#kmImpGo').click();
    await expect(sheet(page).locator('#kmPre')).toContainText('12 Maße übernommen');
    await expect(sheet(page).locator('#kmF_hals_cm')).toHaveValue('36,2');
    await expect(sheet(page).locator('#kmF_oberschenkel_r_cm')).toHaveValue('57,3');
    await expect(sheet(page).locator('#kmF_unterarm_l_cm')).toHaveValue('');
    expect(await getDoc(page, 'koerper_messungen/' + HEUTE)).toBeFalsy();
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page)).toHaveCount(0);
    const d = await getDoc(page, 'koerper_messungen/' + HEUTE);
    expect(d).toMatchObject({ hals_cm: 36.2, schulter_cm: 110.7, oberarm_l_cm: 35.8, taille_cm: 87.8, hueften_cm: 97.9, wade_r_cm: 38.9, quelle: 'manuell' });
    await expect(km(page).locator('[data-fg="schulter_cm"]')).toContainText('110,7 cm');
    expect(errors).toEqual([]);
  });

  test('F4: Screenshot-Import: KI liest ab (Mock), Formular vorbelegt; ohne KI ein klarer Hinweis', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'koerpermasse');
    await km(page).locator('#kmImpM').click();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    /* ohne eingerichtete KI */
    const ohne = await page.evaluate(async () => (await BL.ai.status()).configured);
    if (!ohne) {
      await sheet(page).locator('#kmImpF').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png });
      await expect(sheet(page).locator('#kmImpM')).toContainText('braucht es die KI');
    }
    /* mit KI (Mock): Bild kommt als Bild-Block an, Antwort ist Text je Zeile */
    await setMock(page, ['Hals 36,2 cm\nLinker Arm 35,8 cm\nTaille 87,8 cm']);
    await grantConsent(page);
    await sheet(page).locator('#kmImpF').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png });
    await expect(sheet(page).locator('#kmPre')).toContainText('3 Maße übernommen', { timeout: 8000 });
    await expect(sheet(page).locator('#kmF_oberarm_l_cm')).toHaveValue('35,8');
    const req = await page.evaluate(() => window.__reqs[0]);
    expect(req.purpose).toBe('masse_import');
    expect(req.images).toBe(1);
    await page.evaluate(() => BL.ai.setMock(null));
    expect(errors).toEqual([]);
  });

  test('F5: Körpergröße fehlt: Feld im Formular, speichert ins Profil, danach Taille/Größe und kein Feld mehr', async ({ page }) => {
    const errors = await start(page);
    await seed(page, '2026-10-20', { taille_cm: 88, hueften_cm: 98, quelle: 'manuell' });
    await go(page, 'koerpermasse');
    await expect(km(page).locator('#kmOhneGr')).toContainText('Körpergröße fehlt');
    await km(page).locator('#kmAddM').click();
    await sheet(page).locator('#kmGr').fill('90');
    await sheet(page).locator('#kmF_taille_cm').fill('87');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page).locator('#kmM')).toContainText('Körpergröße muss eine Zahl von 100 bis 250 sein');
    await sheet(page).locator('#kmGr').fill('180');
    await sheet(page).locator('#kmSave').click();
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => (BL.config.get().profile || {}).groesse_cm)).toBe(180);
    await expect(km(page).locator('#kmOhneGr')).toHaveCount(0);
    await expect(km(page).locator('#kmCalc')).toContainText('0,48');
    await km(page).locator('#kmAddM').click();
    await expect(sheet(page).locator('#kmGr')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
