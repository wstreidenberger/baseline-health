/* 2.31.0 (Nutzer 22.11.): Zwei Übungen im Wechsel. Synthetische Daten (test/helpers/tl-seed-daten.mjs).
   Ablauf laut Nutzer: Facepull Aufwärmen, Rudern Aufwärmen, Pause, Facepull Myo, Pause, Rudern Satz 1, Pause … */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, segNames, jumpTo, readFocus, fillSet, rootEval, finishSession, dbSessions, dbPlan, tl, NOW } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel', BR = 'Brustmaschine eng';
const timerRun = (page) => rootEval(page, (r) => r.getElementById('b-timer').classList.contains('run'));
const mehr = (page) => tl(page).locator('details.more summary').click();
const name = async (page) => (await readFocus(page)).name;

test.describe('Im Wechsel', () => {
  test('Facepull (Myo) + Aufrechtes Rudern: Paar kommt einmalig in den Plan, Ablauf mit Aufwärmen, Myo-Block und Pausen', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR], { [FP]: { myo: true, warm: 1 }, [AR]: { sets: 2, warm: 1 } });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    const p = await dbPlan(page);
    expect(p.supersets).toEqual([[FP, AR]]);
    expect(p.supersetsWechsel).toEqual([[FP, AR]]);
    expect(p.mig).toContain('ss-wechsel-fp-1');
    let f = await readFocus(page);
    expect(f.name).toContain(FP);
    expect(f.sstag).toBe(`Im Wechsel A mit ${AR}`);
    expect(f.rmeta).toMatch(/^Pause/);
    expect(f.sets.map((s) => s.tag)).toEqual(['W', 'A', 'M', 'M', 'M']);
    /* Facepull Aufwärmen → sofort Rudern Aufwärmen (ohne Pause) */
    await fillSet(page, 0, 15, 10);
    expect(await timerRun(page)).toBe(false);
    f = await readFocus(page);
    expect(f.name).toContain(AR); expect(f.sstag).toBe(`Im Wechsel B mit ${FP}`);
    /* Rudern Aufwärmen → Pause, zurück zu Facepull */
    await fillSet(page, 0, 10, 10);
    expect(await timerRun(page)).toBe(true);
    expect(await name(page)).toContain(FP);
    /* Myo: Aktivierung und Minis bleiben bei Facepull */
    await fillSet(page, 1, 25, 15);
    expect(await name(page)).toContain(FP);
    await fillSet(page, 2, 25, 5);
    await fillSet(page, 3, 25, 4);
    expect(await name(page)).toContain(FP);
    /* letzter Mini → Pause, weiter zu Rudern Satz 1 */
    await fillSet(page, 4, 25, 4);
    expect(await timerRun(page)).toBe(true);
    expect(await name(page)).toContain(AR);
    /* Rudern Satz 1 → Facepull fertig: bleibt bei Rudern, Pause */
    f = await readFocus(page);
    const r1 = f.sets.findIndex((s) => s.tag === '1');
    await fillSet(page, r1, 20, 12);
    expect(await timerRun(page)).toBe(true);
    expect(await name(page)).toContain(AR);
    await fillSet(page, r1 + 1, 20, 11);
    await finishSession(page);
    const ss = await dbSessions(page);
    const e = ss[0].ex.filter((x) => x.name === FP || x.name === AR);
    expect(e.map((x) => [x.name, x.ss, x.ssw])).toEqual([[FP, AR, true], [AR, FP, true]]);
    expect(errors).toEqual([]);
  });

  test('Facepull ohne Myo: keine Startpaarung; Paar von Hand, „Pause auch zwischen A und B“ an: A-Satz startet die Pause', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR], {}, {});
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    expect((await dbPlan(page)).supersets).toEqual([]);
    expect(await name(page)).toContain(FP);
    await mehr(page);
    await tl(page).locator('[data-sspairsel]').selectOption({ label: AR });
    await page.waitForTimeout(200);
    expect((await readFocus(page)).sstag).toBe(`Superset A mit ${AR}`);
    expect((await readFocus(page)).rmeta).toBe('direkt zum Partner');
    await mehr(page);
    await tl(page).locator('[data-ssw]').click();
    await page.waitForTimeout(200);
    let f = await readFocus(page);
    expect(f.sstag).toBe(`Im Wechsel A mit ${AR}`);
    expect(f.rmeta).toMatch(/^Pause/);
    const a1 = f.sets.findIndex((s) => s.tag === '1');
    await fillSet(page, a1, 25, 12);
    expect(await timerRun(page)).toBe(true);
    expect(await name(page)).toContain(AR);
    expect(errors).toEqual([]);
  });

  test('ohne Paar selbst gewechselt: nach dem Abschließen erkennt die App das Paar an den Uhrzeiten und schlägt es vor; Übernehmen trägt es in den Plan', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, BR, AR], {}, {});
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    const t0 = new Date(NOW).getTime();
    const at = async (sec) => page.clock.setFixedTime(new Date(t0 + sec * 1000));
    const idx = async (n) => rootEval(page, (r, nm) => [...r.querySelectorAll('.segs [data-jump]')].findIndex((b) => (b.getAttribute('aria-label') || '').startsWith(nm)), n);
    const jump = async (n) => { const i = await idx(n); await jumpTo(page, i); await page.waitForTimeout(100); };
    const tick = async (n, sec, kg, reps) => { await jump(n); await at(sec); const f = await readFocus(page); const j = f.sets.findIndex((s) => !s.on && s.tag !== 'W'); await fillSet(page, j, kg, reps); };
    await tick(FP, 60, 25, 12);
    await tick(AR, 140, 17.5, 12);
    await tick(FP, 220, 25, 11);
    await tick(AR, 300, 17.5, 11);
    await tick(AR, 380, 15, 12);
    for (const n of [BR]) { await jump(n); const f = await readFocus(page); let s = 500; for (let j = 0; j < f.sets.length; j++) { await at(s += 120); await fillSet(page, j, 40, 8); } }
    await finishSession(page);
    /* Vorschlag am Ende des Trainings, der Plan ändert sich erst mit „Übernehmen“ */
    const karte = tl(page).locator('#lv-karte');
    await expect(karte).toContainText(`${FP} und ${AR} im Wechsel mit Pause`);
    await expect(karte).toContainText('an den Uhrzeiten der Sätze erkannt');
    expect((await dbPlan(page)).supersets).toEqual([]);
    await karte.locator('[data-lvja]').first().click();
    await page.waitForTimeout(1200);
    await expect(tl(page).locator('#lv-karte')).toHaveCount(0);
    const p = await dbPlan(page);
    expect(p.supersets).toEqual([[FP, AR]]);
    expect(p.supersetsWechsel).toEqual([[FP, AR]]);
    expect(errors).toEqual([]);
  });
});

test.describe('Belegt und Skip', () => {
  test('Belegt schiebt die Übung (mit Partner) hinter die nächste offene; Skip ans Ende mit X, „Doch machen“ holt sie zurück; Rückgängig', async ({ page }) => {
    test.setTimeout(120000);
    const A = 'Bizeps Curl Kabel', B = 'Trizeps Pushdown Seil', C = 'Hammer Curl';
    const plan = mkPlan(['Beinpresse', BR, A, B], {}, { supersets: [[A, B]] });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    const order = () => segNames(page);
    expect(await order(page)).toEqual(['Beinpresse', BR, A, B]);
    expect(await tl(page).locator('[data-belegt]').count()).toBe(1);
    /* Belegt: Beinpresse hinter Brustmaschine; angezeigt wird jetzt Brustmaschine */
    await tl(page).locator('[data-belegt]').click(); await page.waitForTimeout(200);
    expect(await order(page)).toEqual([BR, 'Beinpresse', A, B]);
    expect(await name(page)).toContain(BR);
    /* Belegt bei Brustmaschine: springt hinter Beinpresse */
    await tl(page).locator('[data-belegt]').click(); await page.waitForTimeout(200);
    expect(await order(page)).toEqual(['Beinpresse', BR, A, B]);
    /* Rückgängig */
    await tl(page).locator('[data-undo]').click(); await page.waitForTimeout(200);
    expect(await order(page)).toEqual([BR, 'Beinpresse', A, B]);
    /* Paar: Belegt nimmt den Partner mit */
    const ia = (await order(page)).indexOf(A);
    await jumpTo(page, ia); await page.waitForTimeout(100);
    await tl(page).locator('[data-belegt]').click(); await page.waitForTimeout(200);
    expect(await tl(page).locator('.toast')).toBeTruthy();
    /* Skip (2.33.2): Beinpresse bleibt an ihrer Stelle, X in der Leiste, übersprungen */
    await jumpTo(page, 1); await page.waitForTimeout(100);
    expect(await name(page)).toContain('Beinpresse');
    await tl(page).locator('[data-skipend]').click(); await page.waitForTimeout(200);
    const o2 = await order(page);
    expect(o2[1]).toBe('Beinpresse');
    expect(await rootEval(page, (r) => r.querySelectorAll('.segs button.sk .skico').length)).toBe(1);
    /* reaktivieren */
    await jumpTo(page, 1); await page.waitForTimeout(100);
    await tl(page).locator('[data-unskip]').click(); await page.waitForTimeout(200);
    expect(await rootEval(page, (r) => r.querySelectorAll('.segs button.sk').length)).toBe(0);
    expect(await tl(page).locator('[data-belegt]').count()).toBe(1);
    expect(errors).toEqual([]);
  });
});
