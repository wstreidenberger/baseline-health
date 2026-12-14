/* Paket A, Behebung nach der Abnahme (docs/PLAN-2.0-PAKET-A.md, B-1, A-1, A-2, H-1): Auto-Füllen ruht mit Gesundheit, Suche ohne Coach,
   Coach-Chips nach Bereich, Rückmeldung für Werkzeuge ausgeblendeter Bereiche. Feste Uhr 2026-11-04 12:00 (Berlin), synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { getDoc, setMock, openCoach, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const NOW = '2026-11-04T12:00:00+01:00';
const SEIT = '2026-10-30';
const ITEMS = [
  { id: 'mag', name: 'Magnesium-Kombi', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'], dosierung: '2 Kapseln' },
  { id: 'd3', name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Tropfen' }
];
const FOODS = {
  skyr: { name: 'Skyr', kategorie: 'Protein', portion: '150 g', kcal: 60, protein_g: 10, fett_g: 0.2, kh_g: 4, ballaststoffe_g: 0 },
  brot: { name: 'Vollkornbrot', kategorie: 'Getreide', portion: '1 Scheibe', kcal: 250, protein_g: 8, fett_g: 2, kh_g: 45, ballaststoffe_g: 7 }
};
const REF = { name: 'Standard', titel: 'Standard', version: 2, ziel_kcal: 2000, ziel_protein: 100, ziel_ballaststoffe: 30, mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] },
  { slot: 'abend', name: 'Abendessen', zeit: '19:00', items: [{ ref: 'brot', f: 2 }] }] };
const ALLE = { training: true, health: true, skin: true, coach: true };
const NUR_TRAINING = { training: true, health: false, skin: false, coach: false };

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.autofill && BL.bereiche && BL.snapshot && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } await BL.autofill.load(); BL.autofill.quiet = false; });
  return errors;
}
async function seed(page) {
  await page.evaluate(async ([items, foods, ref]) => {
    const s = await BL.store('');
    for (const it of items) { const { id, ...rest } = it; await s.doc('sp_items/' + id).set(rest); }
    for (const [id, d] of Object.entries(foods)) await s.doc('lebensmittel/' + id).set(d);
    await s.doc('beispieltag/standard').set(ref);
  }, [ITEMS, FOODS, REF]);
}
const areas = async (page, b) => { const r = await page.evaluate((x) => BL.bereiche.setzeAlle(x), b); expect(r.ok).toBe(true); };
const docs = (page, coll) => page.evaluate(async (c) => { const s = await BL.store(''); return (await s.collection(c).get()).docs.map((d) => ({ id: d.id, data: d.data() })).sort((a, b) => (a.id < b.id ? -1 : 1)); }, coll);
const run = (page) => page.evaluate(() => BL.autofill.run('test'));
const toasts = (page) => page.locator('#toasts .toast');

test.describe('Auto-Füllen ruht mit Gesundheit (B-1)', () => {
  test('nur Training: kein Schreiben, keine Meldung, Grund „bereich“, config/autofill unberührt; Gesundheit an: Lauf holt nach', async ({ page }) => {
    const errors = await start(page);
    await seed(page);
    await page.evaluate((seit) => BL.autofill.set('sp', { an: true, seit }), SEIT);
    await page.evaluate((seit) => BL.autofill.set('er', { an: true, seit }), SEIT);
    await page.waitForTimeout(400);
    await page.evaluate(async () => { await BL.autofill.run('warten'); });   /* die Läufe nach set() ablaufen lassen, dann neu zählen */
    const cfgVor = await getDoc(page, 'config/autofill');
    expect(cfgVor.sp).toMatchObject({ an: true, seit: SEIT });
    expect(cfgVor.er).toMatchObject({ an: true, seit: SEIT });
    /* Ausgangslage: Lauf mit Gesundheit schrieb die Tage 30.10. bis 03.11. (5 Tage) */
    expect((await docs(page, 'ernaehrung_log')).length).toBe(5);
    /* Tage löschen, die Lauf-Marke zurücksetzen: ein neuer Lauf würde sie wieder anlegen */
    await page.evaluate(async () => { const s = await BL.store(''); for (const c of ['sp_log', 'ernaehrung_log']) for (const d of (await s.collection(c).get()).docs) await s.doc(c + '/' + d.id).delete(); });
    await areas(page, NUR_TRAINING);
    const spVor = await docs(page, 'sp_log'), erVor = await docs(page, 'ernaehrung_log');
    expect(spVor.length + erVor.length).toBe(0);
    await page.evaluate(() => { document.querySelectorAll('#toasts .toast').forEach((n) => n.remove()); });
    const r = await run(page);
    expect(r).toMatchObject({ sp: 0, er: 0, spTage: 0, erTage: 0, grund: 'bereich' });
    await page.evaluate(() => BL.emit('app:resume'));
    await page.evaluate(() => BL.emit('data:imported'));
    await page.waitForTimeout(2600);
    expect(await docs(page, 'sp_log')).toEqual(spVor);
    expect(await docs(page, 'ernaehrung_log')).toEqual(erVor);
    await expect(toasts(page)).toHaveCount(0);
    expect(await getDoc(page, 'config/autofill')).toEqual(cfgVor);
    /* Schalter und Hinweise des Auto-Füllens sind nirgends zu sehen: keine angenommenen Pakete, Slot ohne Eintrag */
    expect(await page.evaluate(() => BL.autofill.spAutoSlugs([{ id: 'x', name: 'X', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'] }]))).toEqual([]);
    expect(await page.evaluate(() => BL.ui.ext.list('supplements:heute').map((e) => e.id))).not.toContain('autofill');
    /* Gesundheit wieder an: ein Lauf trägt die offenen Tage nach */
    await areas(page, ALLE);
    await expect.poll(async () => (await docs(page, 'ernaehrung_log')).length, { timeout: 10000 }).toBe(5);
    expect((await docs(page, 'sp_log')).length).toBeGreaterThan(0);
    expect(await getDoc(page, 'config/autofill')).toEqual(cfgVor);
    expect(errors).toEqual([]);
  });

  test('Einstellungs-Liste und Suche nennen „Auto-Füllen“ nur mit Gesundheit', async ({ page }) => {
    const errors = await start(page);
    await page.evaluate(() => BL.nav.go('einstellungen'));
    const liste = page.locator('#host-st #stList');
    await expect(liste).toContainText('Auto-Füllen', { timeout: 10000 });
    const suche = () => page.evaluate(async () => { const idx = await BL.search.index(); return BL.search.query('Auto-Füllen', idx).flatMap((g) => g.items.map((e) => e.id + '|' + e.title)); });
    expect((await suche()).some((x) => /Auto-Füllen/.test(x) && /^s:/.test(x))).toBe(true);
    await areas(page, NUR_TRAINING);
    await expect(liste).not.toContainText('Auto-Füllen');
    expect((await suche()).some((x) => /^s:/.test(x) && /Auto-Füllen/.test(x))).toBe(false);
    await areas(page, { training: false, health: false, skin: true, coach: false });
    await expect(liste).not.toContainText('Auto-Füllen');
    await areas(page, ALLE);
    await expect(liste).toContainText('Auto-Füllen');
    expect(errors).toEqual([]);
  });
});

test.describe('Suche und Coach nach Bereich (A-1, A-2, H-1)', () => {
  const coachZeile = (page) => page.evaluate(async () => { BL.search.open(); const el = document.querySelector('.bls-in'); el.value = 'Plan'; el.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 300)); const t = Array.from(document.querySelectorAll('.bls-row')).map((n) => n.textContent); BL.search.close(); return t.filter((x) => /Frag den Coach/.test(x)).length; });

  test('A-1: „Frag den Coach“ nur mit Coach', async ({ page }) => {
    const errors = await start(page);
    expect(await coachZeile(page)).toBe(1);
    await areas(page, NUR_TRAINING);
    expect(await coachZeile(page)).toBe(0);
    await areas(page, { training: true, health: false, skin: false, coach: true });
    expect(await coachZeile(page)).toBe(1);
    expect(errors).toEqual([]);
  });

  const SIGNALE = [
    { key: 'a', quelle: 'Training', sev: 'warn', titel: 'Keine Einheit seit 7 Tagen' },
    { key: 'b', quelle: 'Körper & Schlaf', sev: 'warn', titel: 'Gesundheitsdaten nicht aktuell' }
  ];
  const chipTexte = async (page, b) => {
    await areas(page, b);
    await page.evaluate(() => BL.nav.go('coach'));
    await expect(page.locator('#host-co .hello')).toBeVisible({ timeout: 10000 });
    /* 23.11.: Chips können unter Last später erscheinen oder von einem echten Snapshot überschrieben werden: Signale erneut senden, bis Chips da sind */
    for (let i = 0; i < 10; i++) {
      await page.evaluate((sg) => BL.emit('snapshot', { signale: sg, heute: {} }), SIGNALE);
      await page.waitForTimeout(150);
      const tx = await page.locator('#host-co .hello .cq').allTextContents();
      if (SIGNALE.some((x) => tx.join('|').includes(String(x.text || x.titel || '').slice(0, 12))) || i === 9) return tx;
    }
  };
  test('A-2: Chips nur aus Hinweisen eingeschalteter Bereiche', async ({ page }) => {
    const errors = await start(page);
    const alle = await chipTexte(page, ALLE);
    expect(alle.join('|')).toContain('Keine Einheit seit 7 Tagen');
    expect(alle.join('|')).toContain('Gesundheitsdaten nicht aktuell');
    const trCo = await chipTexte(page, { training: true, health: false, skin: false, coach: true });
    expect(trCo.join('|')).toContain('Keine Einheit seit 7 Tagen');
    expect(trCo.join('|')).not.toContain('Gesundheitsdaten');
    const hautCo = await chipTexte(page, { training: false, health: false, skin: true, coach: true });
    expect(hautCo.join('|')).not.toContain('Einheit');
    expect(hautCo.join('|')).not.toContain('Gesundheitsdaten');
    const gesCo = await chipTexte(page, { training: false, health: true, skin: false, coach: true });
    expect(gesCo.join('|')).toContain('Gesundheitsdaten nicht aktuell');
    expect(gesCo.join('|')).not.toContain('Einheit');
    expect(errors).toEqual([]);
  });

  test('H-1: Werkzeug eines ausgeblendeten Bereichs meldet den Grund, Unbekanntes behält die alte Meldung; Prompt nennt get_training nur mit Training', async ({ page }) => {
    const errors = await start(page);
    await grantConsent(page);
    await areas(page, { training: false, health: true, skin: false, coach: true });
    await setMock(page, [{ toolCalls: [{ name: 'get_training', input: {} }, { name: 'gibt_es_nicht', input: {} }] }, 'Okay.']);
    await openCoach(page);
    await sendText(page, 'Was ist mit meinem Training?');
    await page.waitForFunction(() => window.__reqs.length >= 2, null, { timeout: 20000 });
    await idle(page);
    const rueck = await page.evaluate(() => window.__reqs[1].last);
    expect(rueck).toContain('Werkzeug nicht verfügbar: Der Bereich Training ist ausgeblendet. Der Nutzer kann ihn unter Einstellungen, Bereiche einschalten.');
    expect(rueck).toContain('Unbekanntes Werkzeug: gibt_es_nicht');
    expect(rueck).not.toContain('Unbekanntes Werkzeug: get_training');
    const sys = await page.evaluate(() => window.__reqs[0].system);
    expect(sys).not.toContain('(get_training)');   /* get_training in den Hinweisen der Sicherheitsregeln (V-3) bleibt wörtlich */
    expect(sys).not.toContain('Trainingspläne: halte dich');
    expect(errors).toEqual([]);
  });
});

test.describe('Auto-Füllen: Gesundheit während des Laufs ausgeschaltet (NA-1)', () => {
  test('an und sofort wieder aus: nach dem Ausschalten kommt kein Dokument mehr dazu, keine Meldung; Gesundheit an: der Lauf trägt den Rest nach', async ({ page }) => {
    const errors = await start(page);
    await seed(page);
    const SEIT_LANG = '2026-10-01';   /* mehr als 30 Tage zurück: das Fenster (30 Tage) füllt sich ganz */
    await areas(page, NUR_TRAINING);
    await page.evaluate((seit) => BL.autofill.set('sp', { an: true, seit }), SEIT_LANG);
    await page.evaluate((seit) => BL.autofill.set('er', { an: true, seit }), SEIT_LANG);
    await page.waitForTimeout(800);
    expect((await docs(page, 'sp_log')).length + (await docs(page, 'ernaehrung_log')).length).toBe(0);
    await page.evaluate(() => { document.querySelectorAll('#toasts .toast').forEach((n) => n.remove()); });
    /* Gesundheit an und im selben Takt wieder aus; die Zahl direkt nach dem Ausschalten merken */
    const direkt = await page.evaluate(async () => {
      const s = await BL.store('');
      const n = async () => (await s.collection('sp_log').get()).docs.length + (await s.collection('ernaehrung_log').get()).docs.length;
      await BL.bereiche.setzeAlle({ training: true, health: true, skin: true, coach: true });
      const r = await BL.bereiche.setzeAlle({ training: true, health: false, skin: false, coach: false });
      return { ok: r.ok, n: await n() };
    });
    expect(direkt.ok).toBe(true);
    await expect.poll(() => page.evaluate(() => BL.autofill.status().laeuft), { timeout: 15000 }).toBe(false);
    await page.waitForTimeout(500);
    const nachher = (await docs(page, 'sp_log')).length + (await docs(page, 'ernaehrung_log')).length;
    /* erlaubt: höchstens das eine Dokument, das beim Ausschalten gerade geschrieben wurde; bei ungestörtem Lauf wären es 90 */
    expect(nachher - direkt.n).toBeLessThanOrEqual(1);
    expect(nachher).toBeLessThan(90);
    await expect(toasts(page)).toHaveCount(0);
    expect(await page.evaluate(() => BL.autofill.status().zuletzt)).toBeFalsy();
    /* Gesundheit an: der Lauf trägt den Rest nach (30 Tage Ernährung, 2 Pakete Supps je Tag) */
    await areas(page, ALLE);
    await expect.poll(async () => (await docs(page, 'ernaehrung_log')).length, { timeout: 20000 }).toBe(30);
    await expect.poll(async () => (await docs(page, 'sp_log')).length, { timeout: 20000 }).toBe(60);
    expect(errors).toEqual([]);
  });
});
