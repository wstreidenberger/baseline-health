/* Artifact: volle Einheiten aus der Handy-App (APK) über den Baseline-Connector übernehmen (05.12.2026).
   Simuliert: Server "Baseline", Werkzeug get_training_sessions (window.__apkSessions), Antwort als Text-Inhalt. */
import { test, expect } from '@playwright/test';
import { openArtifact, go, dump, violations, FIXTURE } from './helpers.mjs';

const CLOCK = '2026-11-04T12:00:00+01:00';
const T0 = Date.parse(CLOCK);
const satz = (kg, reps, extra = {}) => ({ tag: '1', kg, reps, done: true, ...extra });
const apk = (date, id, ex, extra = {}) => ({ id, n: 40, date, title: 'Handy', finished: true, t: T0 - 864e5, ex, ...extra });
const NEU = apk('2026-11-03', '2026-11-03-1793700000000', [
  { name: 'Beinstrecker', sets: [satz(40, 12, { part: 3 }), satz(40, 10), satz(40, 5, { mini: true })] },
  { name: 'Hammer Curl', sets: [satz(14, 10, { drops: [{ kg: 10, reps: 6 }] })] }],
  { feedback: { sessionId: '2026-11-03-1793700000000', date: '2026-11-03', t: T0 - 864e5, ki: 'Gut gemacht.' } });
const DAZWISCHEN = apk('2026-10-29', '2026-10-29-1793290000000', [{ name: 'Facepull', sets: [satz(20, 15)] }]);
/* gleicher Tag und dieselben Übungen wie die vorhandene Einheit 31.10. (andere id): Doppel */
const DOPPEL = apk('2026-10-31', '2026-10-31-1793462899999', [
  { name: 'Beinpresse', sets: [satz(100, 10)] }, { name: 'Beinbeuger liegend', sets: [satz(40, 10)] }, { name: 'Hammer Curl', sets: [satz(12, 10)] }]);
const KORB = apk('2026-11-02', '2026-11-02-1793600000000', [{ name: 'Facepull', sets: [satz(20, 15)] }]);

function seed() {
  const c = JSON.parse(JSON.stringify(FIXTURE.collections));
  c.tl_papierkorb = { [KORB.id]: { sid: KORB.id, t: T0 - 3600e3, grund: 'test', date: KORB.date, saetze: 1, session: KORB } };
  return { ...FIXTURE, collections: c };
}
async function oeffnen(page, list) {
  await page.addInitScript((l) => { window.__apkSessions = l; }, list);
  const errors = await openArtifact(page, { clock: CLOCK, seed: seed(), mcp: {} });
  await go(page, 'training');
  return errors;
}
/* Trainingslog geladen, Connector liefert erst danach Daten: der Lauf von Hand ist der erste mit Inhalt */
async function bereit(page, list) {
  const errors = await oeffnen(page, []);
  await expect.poll(() => page.evaluate(() => BL.tl.apkAbgleich(false).then((r) => !!r)), { timeout: 15000 }).toBe(true);
  await page.evaluate((l) => { window.__apkSessions = l; }, list);
  return errors;
}

test.describe('Artifact: Training aus der Handy-App', () => {
  test('A1 übernimmt neue Einheiten vollständig, ordnet sie ein, keine Doppel, nichts aus dem Papierkorb', async ({ page }) => {
    const errors = await bereit(page, [NEU, DAZWISCHEN, DOPPEL, KORB]);
    const r = await page.evaluate(() => BL.tl.apkAbgleich(false));
    expect(r).toMatchObject({ neu: 2, doppelt: 1, papierkorb: 1, grund: '' });
    const s = await dump(page, 'sessions');
    expect(s[NEU.id].ex[0].sets).toEqual(NEU.ex[0].sets);                 /* alle Sätze mit Partials und Mini-Sätzen */
    expect(s[NEU.id].ex[1].sets[0].drops).toEqual([{ kg: 10, reps: 6 }]);
    expect(s[NEU.id]).toMatchObject({ quelle: 'apk', finished: true, n: 27 });   /* nach der letzten Einheit (Nr. 26) */
    expect(s[DAZWISCHEN.id].n).toBeGreaterThan(24); expect(s[DAZWISCHEN.id].n).toBeLessThan(25);   /* zwischen 28.10. und 30.10. */
    expect(s[DOPPEL.id]).toBeUndefined();
    expect(s[KORB.id]).toBeUndefined();
    expect((await dump(page, 'feedback'))[NEU.id]).toMatchObject({ ki: 'Gut gemacht.' });
    await expect(page.locator('#host-tl #toast')).toContainText('2 Einheit(en) aus der Handy-App übernommen');
    /* zweiter Lauf: nichts doppelt */
    const r2 = await page.evaluate(() => BL.tl.apkAbgleich(false));
    expect(r2.neu).toBe(0);
    expect(Object.keys(await dump(page, 'sessions')).filter((k) => k.startsWith('2026-11-03')).length).toBe(1);
    expect(errors).toEqual([]);
    expect(await violations(page)).toEqual([]);
  });

  test('A2 ergänzt eine übernommene Einheit nur (nie überschreiben), lässt eigene Einheiten in Ruhe', async ({ page }) => {
    await bereit(page, [NEU]);
    await page.evaluate(() => BL.tl.apkAbgleich(false));
    const mehr = JSON.parse(JSON.stringify(NEU));
    mehr.ex[0].sets.push(satz(40, 4, { tag: '4' }));
    mehr.ex[1].sets[0].reps = 99;                                            /* geänderter Satz: der hiesige Stand bleibt */
    const eigen = JSON.parse(JSON.stringify(Object.values(FIXTURE.collections.sessions).find((x) => x.date === '2026-10-30')));
    eigen.ex[0].sets.push(satz(200, 1));
    await page.evaluate((l) => { window.__apkSessions = l; }, [mehr, eigen]);
    const r = await page.evaluate(() => BL.tl.apkAbgleich(false));
    expect(r).toMatchObject({ neu: 0, ergaenzt: 1, doppelt: 1 });
    const s = await dump(page, 'sessions');
    expect(s[NEU.id].ex[0].sets).toHaveLength(4);
    expect(s[NEU.id].ex[1].sets[0].reps).toBe(10);
    expect(s[eigen.id].ex[0].sets.some((z) => z.kg === 200)).toBe(false);
  });

  test('A3 ohne Connector oder mit Fehler: nichts geschrieben, Grund sichtbar', async ({ page }) => {
    await bereit(page, [NEU]);
    await page.evaluate(() => { window.__apkFail = { code: 'needs_reauth' }; });
    const r = await page.evaluate(() => BL.tl.apkAbgleich(false));
    expect(r.neu).toBe(0);
    expect(r.grund).toMatch(/abgelaufen/);
    expect((await dump(page, 'sessions'))[NEU.id]).toBeUndefined();
  });

  test('A4 automatisch beim Öffnen, aber nie während einer offenen Einheit', async ({ page }) => {
    const c = JSON.parse(JSON.stringify(FIXTURE.collections));
    const SID = '2026-11-04-' + (T0 - 10 * 60e3);
    c.sessions[SID] = { id: SID, n: 99, date: '2026-11-04', finished: false, idx: 0, mode: 'focus', t: T0 - 10 * 60e3, variants: {}, ex: [{ name: 'Beinstrecker', sets: [{ tag: '1', kg: null, reps: null }] }] };
    await page.addInitScript((l) => { window.__apkSessions = l; }, [NEU]);
    await openArtifact(page, { clock: CLOCK, seed: { ...FIXTURE, collections: c }, mcp: {} });
    await go(page, 'training');
    await page.waitForTimeout(4000);
    expect(await page.evaluate(() => (window.__mcpCalls || []).filter((x) => x.server === 'Baseline').length)).toBe(0);
    expect((await dump(page, 'sessions'))[NEU.id]).toBeUndefined();
  });

  test('A5 automatisch beim Öffnen ohne offene Einheit', async ({ page }) => {
    await page.addInitScript(() => { localStorage.setItem('bl.apk.ok', '1'); });
    await oeffnen(page, [NEU]);
    await page.waitForTimeout(4000);
    await expect.poll(async () => !!(await dump(page, 'sessions'))[NEU.id], { timeout: 8000 }).toBe(true);
  });
});
