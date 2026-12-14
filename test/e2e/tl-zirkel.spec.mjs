/* 2.37 (Nutzer 22.11.): Zirkel = Kombinieren mit 3 bis 4 Übungen im Wechsel (Giant Set). Paare bleiben unverändert.
   Synthetische Daten (test/helpers/tl-seed-daten.mjs). */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, readFocus, fillSet, rootEval, dbPlan, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel', BR = 'Brustmaschine eng';
const livepos = (page) => rootEval(page, (r) => r.getElementById('livepos').textContent);

async function maske(page) {
  await goTl(page);
  { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click();
  await page.waitForTimeout(300);
}

test.describe('Zirkel (2.37)', () => {
  test('Zirkel aus 3 Übungen ohne Pause: ein Punkt, Runde A -> B -> C, danach zurück zu A; Lösen trennt', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR], { [FP]: { warm: 0 }, [AR]: { warm: 0 }, [BR]: { warm: 0 } }, { zirkel: [{ ex: [BR, FP, AR], pause: false }] });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    expect(await rootEval(page, (r) => r.querySelectorAll('.segs button').length)).toBe(1);
    expect(await livepos(page)).toBe('Übung 1 von 1');
    expect(await rootEval(page, (r) => r.querySelectorAll('.zkhead .sstabs button').length)).toBe(3);
    let f = await readFocus(page);
    expect(f.name).toBe(BR);
    await fillSet(page, 0, 20, 10);
    f = await readFocus(page); expect(f.name).toBe(FP);
    await fillSet(page, 0, 20, 10);
    f = await readFocus(page); expect(f.name).toBe(AR);
    await fillSet(page, 0, 20, 10);
    f = await readFocus(page); expect(f.name).toBe(BR);                      /* Runde zu Ende: zurück zum ersten Glied */
    expect(await rootEval(page, (r) => r.querySelector('.focus .set.on') ? 1 : 0)).toBe(1);
    /* Lösen: drei einzelne Punkte, Zirkel aus dem Plan */
    await tl(page).locator('.zkhead [data-zkun]').click(); await page.waitForTimeout(200);
    expect(await rootEval(page, (r) => r.querySelectorAll('.segs button').length)).toBe(3);
    await expect.poll(async () => ((await dbPlan(page)).zirkel || []).length, { timeout: 5000 }).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Zirkel mit Pause: nach jedem Satz läuft die Pause; Schalter speichert im Plan', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR], { [FP]: { warm: 0 }, [AR]: { warm: 0 }, [BR]: { warm: 0 } }, { zirkel: [{ ex: [FP, AR, BR], pause: true }] });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan), configTl: { vorfrage: false, show: { erklaer: true, pause: true } } });
    await beginSession(page);
    await fillSet(page, 0, 20, 10);
    const f = await readFocus(page); expect(f.name).toBe(AR);
    await tl(page).locator('.zkhead [data-zkw]').click(); await page.waitForTimeout(200);
    await expect.poll(async () => (await dbPlan(page)).zirkel[0].pause, { timeout: 5000 }).toBe(false);
    await tl(page).locator('.zkhead [data-ssgo]').first().click(); await page.waitForTimeout(150);
    expect(await rootEval(page, (r) => r.querySelector('.focus .rmeta').textContent)).toBe('direkt zum Partner');
    expect(errors).toEqual([]);
  });

  test('Start-Liste: Paar + Übung kombinieren = Zirkel; Paar geht im Zirkel auf; Lösen entfernt ihn', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR], {}, { supersets: [[FP, AR]], supersetsWechsel: [[FP, AR]] });
    plan.blocks = [{ grp: 'Schultern', rotate: [[FP, AR, BR]] }];
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await maske(page);
    await expect(tl(page).locator('.pexpair')).toHaveCount(1);
    const link = tl(page).locator('[data-pexlink]');
    await expect(link).toHaveCount(1);
    await link.click(); await page.waitForTimeout(300);
    await expect.poll(async () => ((await dbPlan(page)).zirkel || []).length, { timeout: 5000 }).toBe(1);
    const p = await dbPlan(page);
    expect(p.zirkel[0].ex.slice().sort()).toEqual([FP, AR, BR].sort());
    expect(p.zirkel[0].pause).toBe(true);                                     /* übernimmt „im Wechsel mit Pause“ des Paars */
    expect(p.supersets || []).toEqual([]);
    await expect(tl(page).locator('.pexzk')).toHaveCount(1);
    await expect(tl(page).locator('.pexzk .pexr')).toHaveCount(3);
    await tl(page).locator('.pexzk [data-pexzkun]').click();
    await expect.poll(async () => ((await dbPlan(page)).zirkel || []).length, { timeout: 5000 }).toBe(0);
    expect(errors).toEqual([]);
  });
});

/* 2.40.0 (Nutzer 24.11.): „Kürzere zuletzt“: Curl mit 2 Sätzen steigt in der letzten Runde ein */
test('Zirkel „Kürzere zuletzt“: Facepull, Rudern, Facepull, Rudern, Facepull, Curl, Rudern, Curl', async ({ page }) => {
  test.setTimeout(120000);
  const BC = 'Beinstrecker';
  const plan = mkPlan([FP, BC, AR], { [FP]: { warm: 0, sets: 3 }, [AR]: { warm: 0, sets: 3 }, [BC]: { warm: 0, sets: 2 } }, { zirkel: [{ ex: [FP, BC, AR], pause: true, spaet: true }] });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const folge = [];
  for (let k = 0; k < 8; k++) {
    const f = await readFocus(page); folge.push(f.name);
    const i = await rootEval(page, (r) => [...r.querySelectorAll('.focus .set')].findIndex((x) => !x.classList.contains('on')));
    await fillSet(page, i, 20, 10); await page.waitForTimeout(150);
  }
  expect(folge).toEqual([FP, AR, FP, AR, FP, BC, AR, BC]);
  expect(await rootEval(page, (r) => r.querySelector('.zkhead [data-zks]')?.getAttribute('aria-pressed'))).toBe('true');
  expect(errors).toEqual([]);
});
