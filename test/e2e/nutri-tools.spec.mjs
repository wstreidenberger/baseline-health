/* P2: Ernährungsprofil im Coach – get_nutrition.profil und propose_nutrition_profile (nur Vorschlag).
   Gegen den Mock (BL.ai.setMock), synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { openApp, setMock, co, grantConsent, idle, getDoc, putDoc, ask, toolReply } from '../helpers/c-helpers.mjs';

const card = (page) => co(page).locator('.prop');
const INP = { form: 'vegetarisch', konzepte: ['mediterran', 'highprotein'], allergene: ['erdnuesse'], unvertraeglichkeiten: ['laktose'], ziel: 'abnehmen', aktivitaet: 'aktiv' };

test.describe('P2: Ernährungsprofil-Werkzeuge', () => {
  test('Werkzeugliste enthält propose_nutrition_profile, mit Enums aus BL.nutri', async ({ page }) => {
    const errors = await openApp(page);
    const t = await page.evaluate(() => {
      const x = BL.tools.list().find((q) => q.name === 'propose_nutrition_profile');
      return x ? { n: x.name, konz: (x.inputSchema || x.input_schema).properties.konzepte.items.enum, forms: (x.inputSchema || x.input_schema).properties.form.enum } : null;
    });
    expect(t).toBeTruthy();
    expect(t.konz).toContain('dge');
    expect(t.forms).toContain('vegan');
    expect(errors).toEqual([]);
  });

  test('propose_nutrition_profile: Karte statt Direktschreiben, Übernehmen speichert Profil mit berechneten Zielen', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await putDoc(page, 'config/trainingsprofil', { tage: 3 });
    await ask(page, [{ toolCalls: [{ name: 'propose_nutrition_profile', input: INP }] }, 'Vorschlag liegt vor.']);
    await expect(card(page)).toHaveCount(1);
    expect(await getDoc(page, 'config/ernaehrungsprofil')).toBeNull();
    await setMock(page, ['Danke.']);
    await card(page).locator('[data-act="apply"]').click();
    await idle(page);
    await expect.poll(() => getDoc(page, 'config/ernaehrungsprofil')).not.toBeNull();
    const p = await getDoc(page, 'config/ernaehrungsprofil');
    expect(p).toMatchObject({ form: 'vegetarisch', ziel: 'abnehmen', aktivitaet: 'aktiv' });
    expect(p.konzepte).toEqual(['mediterran', 'highprotein']);
    expect(p.allergene).toEqual(['erdnuesse']);
    expect(errors).toEqual([]);
  });

  test('ungültige Eingaben gehen als Fehler ans Modell, nichts wird geschrieben', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'propose_nutrition_profile', input: { form: 'steinzeit' } }] }, 'Ungültig.']);
    expect(await toolReply(page, 1)).toContain('form');
    await ask(page, [{ toolCalls: [{ name: 'propose_nutrition_profile', input: {} }] }, 'Leer.']);
    expect(await toolReply(page, 1)).toContain('Mindestens');
    expect(await getDoc(page, 'config/ernaehrungsprofil')).toBeNull();
    expect(errors).toEqual([]);
  });

  test('get_nutrition liefert profil aus config/ernaehrungsprofil; ohne Profil kein Feld', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page, true);
    await ask(page, [{ toolCalls: [{ name: 'get_nutrition', input: {} }] }, 'Gelesen.']);
    expect(await toolReply(page, 1)).not.toContain('"profil"');
    await putDoc(page, 'config/ernaehrungsprofil', { form: 'vegan', konzepte: ['wfpb'], allergene: ['soja'], unvertraeglichkeiten: [], ziel: 'halten', aktivitaet: 'leicht' });
    await ask(page, [{ toolCalls: [{ name: 'get_nutrition', input: {} }] }, 'Gelesen.']);
    const rep = await toolReply(page, 1);
    expect(rep).toContain('profil');
    expect(rep).toContain('vegan');
    expect(rep).toContain('soja');
    expect(errors).toEqual([]);
  });
});

test.describe('P4: get_nutrition und nicht ausgewertete Tage', () => {
  test('nicht_ausgewertet getrennt von tage_14, Kürzung; propose_change prüft die Marker', async ({ page }) => {
    const errors = await openApp(page);
    const day = (d, extra = {}) => ({ datum: d, referenz: 'standard', mahlzeiten: [], extra: [], summe: { kcal: 1500, protein_g: 80 }, quelle: 'app', ...extra });
    const today = await page.evaluate(() => { const d = new Date(); return d.toISOString().slice(0, 10); });
    const ds = await page.evaluate(() => [1, 2, 3].map((n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }));
    await putDoc(page, 'ernaehrung_log/' + ds[0], day(ds[0]));
    await putDoc(page, 'ernaehrung_log/' + ds[1], day(ds[1], { auswerten: false }));
    await putDoc(page, 'ernaehrung_log/' + ds[2], day(ds[2], { geprueft: '2026-11-01T10:00:00.000Z' }));
    const r = await page.evaluate(async () => BL.tools.list().find((x) => x.name === 'get_nutrition').execute({}, {}));
    expect(r.tage_14.map((x) => x.datum)).toEqual([ds[0], ds[2]]);
    expect(r.tage_14[1].geprueft).toBe(true);
    expect(r.nicht_ausgewertet).toEqual([ds[1]]);
    expect(r.hinweis_ausgewertet).toContain('nicht_ausgewertet');
    const bad = await page.evaluate(async (p) => { try { await BL.tools.list().find((x) => x.name === 'propose_change').check({ path: p, patch: { auswerten: 'nein' } }); return 'ok'; } catch (e) { return String(e.message || e); } }, 'ernaehrung_log/' + ds[0]);
    expect(bad).toContain('auswerten muss true oder false sein');
    const good = await page.evaluate(async (p) => { try { await BL.tools.list().find((x) => x.name === 'propose_change').check({ path: p, patch: { auswerten: false } }); return 'ok'; } catch (e) { return String(e.message || e); } }, 'ernaehrung_log/' + ds[0]);
    expect(good).toBe('ok');
    expect(today).toBeTruthy();
    expect(errors).toEqual([]);
  });
});

