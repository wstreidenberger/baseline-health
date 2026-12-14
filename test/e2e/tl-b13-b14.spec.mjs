/* 2.36.0 (Bug-Liste B13, B14, B16; Coach-Sitzung Nutzer 22.11.): Wiederholungsbereich je Übung, schwerer Satz vor Myo (zählt als Arbeitssatz),
   längere Pause aus dem Plan. Synthetische Daten (test/helpers/tl-seed-daten.mjs). */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, readFocus, fillSet, rootEval, dbPlan, dbSessions, finishSession, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const PB = 'Pulldown breit', SH = 'Kurzhantel Seitheben', AR = 'Aufrechtes Rudern Kabel';
const CFG = { vorfrage: false, show: { erklaer: true, pause: true, zielzeile: true } };

test.describe('B13 Wiederholungsbereich je Übung', () => {
  test('wdh [5, 8] ändert das Ziel: Bereich oben erreicht -> nächste Stufe mit 5 Wdh; ohne Feld gilt der Bereich des Ziels', async ({ page }) => {
    const ohne = mkPlan([PB]);
    await startTl(page, { plan: ohne, sessions: mkSessions(ohne), configTl: CFG });
    await beginSession(page);
    let f = await readFocus(page);
    const w0 = f.sets.findIndex((s) => s.tag !== 'W');
    expect(f.sets[w0].kg[1]).toBe('55'); expect(f.sets[w0].reps[1]).toBe('11');      /* 55×10 im Bereich 6–12: +1 Wdh */
    const mit = mkPlan([PB], { [PB]: { wdh: [5, 8] } });
    const errors = await startTl(page, { plan: mit, sessions: mkSessions(mit), configTl: CFG });
    await beginSession(page);
    f = await readFocus(page);
    expect(f.sets[w0].kg[1]).toBe('57,5'); expect(f.sets[w0].reps[1]).toBe('7');     /* 55×10 über 8: nächste Stufe; 2.42.0 (F1): Wdh aus dem e1RM von 55×10 (1 Reserve), im Bereich 5–8 */
    expect(errors).toEqual([]);
  });

  test('2.41.2: nächste Stufe schon versucht und unter dem Bereich geblieben -> erst Bestwert am oberen Ende wiederholen', async ({ page }) => {
    const mit = mkPlan([PB], { [PB]: { wdh: [5, 8] } }), t = Date.parse('2026-11-11T17:00:00+01:00');
    const fail = { id: '2026-11-11-' + t, n: 9, date: '2026-11-11', finished: true, variants: {}, idx: 0, mode: 'focus', t, ex: [{ grp: 'Rücken', name: PB, warmup: false, sets: [
      { tag: '1', kg: 57.5, reps: 2, done: true, at: t + 1 }, { tag: '2', kg: 55, reps: 6, done: true, at: t + 2 }] }] };
    const errors = await startTl(page, { plan: mit, sessions: [...mkSessions(mit), fail], configTl: CFG, now: '2026-11-12T11:00:00+01:00' });
    await beginSession(page);
    const f = await readFocus(page), w0 = f.sets.findIndex((s) => s.tag !== 'W');
    expect(f.sets[w0].kg[1]).toBe('55'); expect(f.sets[w0].reps[1]).toBe('8');
    expect(errors).toEqual([]);
  });

  test('Plan-Editor: Feld „Wdh-Bereich“ speichert „5–8“, leer entfernt es; Coach-Plan übernimmt nur gültige Bereiche', async ({ page }) => {
    const plan = mkPlan([PB]);
    await startTl(page, { plan, sessions: mkSessions(plan), configTl: CFG });
    await goTl(page);
    await page.evaluate(() => BL.nav.go('training', { sub: 'plan' })); await page.waitForTimeout(400);
    await rootEval(page, (r) => { const b = r.querySelector('[data-catopen="Pulldown breit"]'); if (b) b.click(); }); await page.waitForTimeout(200);
    const inp = tl(page).locator('[data-cwdh="Pulldown breit"]');
    await inp.fill('5-8'); await inp.dispatchEvent('change'); await page.waitForTimeout(1500);
    expect((await dbPlan(page)).catalog[PB].wdh).toEqual([5, 8]);
    await expect(tl(page).locator('.cmode').first()).toContainText('5–8 Wdh');
    await tl(page).locator('[data-cwdh="Pulldown breit"]').fill(''); await tl(page).locator('[data-cwdh="Pulldown breit"]').dispatchEvent('change'); await page.waitForTimeout(1500);
    expect((await dbPlan(page)).catalog[PB].wdh).toBeUndefined();
    const r = await page.evaluate(async () => {
      const p = { blocks: [{ grp: 'Rücken', rotate: [['Pulldown breit']] }], catalog: { 'Pulldown breit': { wdh: '5–8', schwer: 'ja' }, 'Neu A': { grp: 'Rücken', wdh: [9, 3] } } };
      await BL.tools.savePlan(p); const s = await BL.store(''); return (await s.doc('config/plan').get()).data().catalog;
    });
    expect(r[PB].wdh).toEqual([5, 8]); expect(r[PB].schwer).toBeUndefined(); expect(r['Neu A'].wdh).toBeUndefined();
  });
});

test.describe('B14 schwerer Satz vor Myo', () => {
  test('Satz „S“ vor der Aktivierung, Ziel aus dem Bestwert, 2 min Pause danach, zählt als Arbeitssatz; nächstes Mal Ziel aus dem schweren Satz', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([SH], { [SH]: { schwer: true } });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan), configTl: CFG });
    await beginSession(page);
    let f = await readFocus(page);
    expect(f.sets.map((s) => s.tag)).toEqual(['S', 'A', 'M', 'M', 'M']);
    expect(f.sets[0].kg[1]).toBe('10'); expect(f.sets[0].reps[1]).toBe('5');          /* Bestwert 8×19 (e1RM 13,1) bei 7 Wdh: 10,6 -> 10 kg */
    expect(f.sets[1].kg[1]).toBe('8'); expect(f.sets[1].reps[1]).toBe('20');          /* Aktivierung wie ohne schweren Satz */
    await fillSet(page, 0, 11, 8);
    expect(await rootEval(page, (r) => (r.getElementById('timer') || r.querySelector('.timer') || { textContent: '' }).textContent)).toMatch(/2:00|1:59/);
    await fillSet(page, 1, 8, 20); await fillSet(page, 2, 8, 5); await fillSet(page, 3, 8, 4); await fillSet(page, 4, 8, 3);
    await finishSession(page);
    const s = (await dbSessions(page))[0], e = s.ex.find((x) => x.name === SH);
    expect(e.sets[0]).toMatchObject({ tag: 'S', schwer: true, kg: 11, reps: 8, done: true });
    /* nächste Einheit (zwei Tage später): 11×8 = oberes Ende -> nächste Stufe, 5 Wdh */
    await startTl(page, { plan, sessions: [...mkSessions(plan), s], configTl: CFG, now: '2026-11-12T11:00:00+01:00' });
    await beginSession(page);
    f = await readFocus(page);
    expect(f.sets[0].tag).toBe('S'); expect(f.sets[0].kg[1]).toBe('12'); expect(f.sets[0].reps[1]).toBe('5');
    expect(errors).toEqual([]);
  });
});

test.describe('2.41.2 Myo ohne Aktivierung in der letzten Einheit', () => {
  test('letzte Einheit S, dann nur Mini-Sätze (Nutzer 24.11.): Aktivierung aus dem ersten Mini, nicht aus dem schweren Satz; nächster Satz umrandet', async ({ page }) => {
    const plan = mkPlan([SH], { [SH]: { schwer: true } });
    const base = mkSessions(plan), t = Date.parse('2026-11-11T17:00:00+01:00');
    const last = { id: '2026-11-11-' + t, n: 9, date: '2026-11-11', finished: true, variants: {}, idx: 0, mode: 'focus', t, ex: [{ grp: plan.catalog[SH].grp, name: SH, warmup: false, sets: [
      { tag: 'S', schwer: true, kg: 12, reps: 7, done: true, at: t + 1 },
      { tag: '2', mini: true, kg: 9, reps: 15, done: true, at: t + 2 },
      { tag: '3', mini: true, kg: 10, reps: 5, done: true, at: t + 3 },
      { tag: '4', mini: true, kg: 9, reps: 4, done: true, at: t + 4 }] }] };
    const errors = await startTl(page, { plan, sessions: [...base, last], configTl: CFG, now: '2026-11-12T11:00:00+01:00' });
    await beginSession(page);
    const f = await readFocus(page);
    expect(f.sets.map((s) => s.tag)).toEqual(['S', 'A', 'M', 'M', 'M']);
    expect(f.sets[0].kg[1]).toBe('12'); expect(f.sets[0].reps[1]).toBe('8');
    expect(f.sets[1].kg[1]).toBe('10'); expect(f.sets[1].reps[1]).toBe('16');      /* schwerstes Mini-Gewicht */
    expect(f.sets[2].kg[1]).toBe('10'); expect(f.sets[2].reps[1]).toBe('5');
    expect(await rootEval(page, (r) => r.querySelectorAll('.focus .set.nx').length)).toBe(1);
    expect(errors).toEqual([]);
  });
});

test.describe('B16 Pause aus dem Plan', () => {
  test('rest 150 s gilt (länger als 75 s des Ziels); rest 40 s bleibt ohne Wirkung', async ({ page }) => {
    const plan = mkPlan([AR], { [AR]: { rest: 150 } });
    await startTl(page, { plan, sessions: mkSessions(plan), configTl: CFG });
    await beginSession(page);
    expect((await readFocus(page)).rmeta).toBe('Pause 2:30');
    const p2 = mkPlan([AR], { [AR]: { rest: 40 } });
    await startTl(page, { plan: p2, sessions: mkSessions(p2), configTl: CFG });
    await beginSession(page);
    expect((await readFocus(page)).rmeta).toBe('Pause 1:15');
  });
});
