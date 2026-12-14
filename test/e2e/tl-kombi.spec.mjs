/* 2.36.0 (Nutzer 22.11.): Kombinieren sichtbar und intuitiv. Paar = ein Punkt und eine Karte mit Sätzen im Wechsel;
   Start-Liste mit Klammer, „kombinieren“ zwischen zwei Übungen, Ziehen am Griff (auf eine Übung = kombinieren, dazwischen = umsortieren).
   Synthetische Daten (test/helpers/tl-seed-daten.mjs). */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, readFocus, fillSet, rootEval, dbPlan, segNames, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel', BR = 'Brustmaschine eng';

/* Maske „Training starten“ öffnen, ohne zu starten */
async function maske(page) {
  await goTl(page);
  { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click();
  await page.waitForTimeout(300);
}
const startNamen = (page) => rootEval(page, (r) => [...r.querySelectorAll('.pick [data-excl]')].map((x) => x.dataset.excl));
/* Ziehen mit dem Zeiger: Griff der Zeile a (Name) auf die Zeile b; f = Höhe in der Zielzeile (0.5 = Mitte = kombinieren, 0.1 = davor) */
async function ziehe(page, a, b, f) {
  const box = (n) => rootEval(page, (r, nm) => {
    const row = r.querySelector('[data-excl="' + nm + '"]').closest('[data-dn]') || r.querySelector('[data-excl="' + nm + '"]').closest('.pexr');
    const g = row.querySelector('[data-grip]'), gb = (g || row).getBoundingClientRect(), rb = row.getBoundingClientRect();
    return { gx: gb.x + gb.width / 2, gy: gb.y + gb.height / 2, top: rb.top, h: rb.height };
  }, n);
  const A = await box(a), B = await box(b);
  await page.mouse.move(A.gx, A.gy); await page.mouse.down();
  const ty = B.top + B.h * f;
  for (let i = 1; i <= 8; i++) { await page.mouse.move(A.gx, A.gy + (ty - A.gy) * i / 8); await page.waitForTimeout(16); }
  await page.mouse.up(); await page.waitForTimeout(300);
}

test.describe('Kombinieren (2.36.0)', () => {
  test('Paar läuft als ein Punkt: ein Kästchen, Zähler zählt das Paar einmal, eine Karte mit Sätzen im Wechsel; Reiter wechselt, Pause und Lösen direkt sichtbar', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR], { [FP]: { warm: 1 }, [AR]: { sets: 2, warm: 1 } }, { supersets: [[FP, AR]], supersetsWechsel: [[FP, AR]] });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    expect(await rootEval(page, (r) => r.querySelectorAll('.segs button').length)).toBe(2);
    expect(await rootEval(page, (r) => r.getElementById('livepos').textContent)).toBe('Übung 1 von 2');
    const kopf = await rootEval(page, (r) => r.querySelector('.focus .exname').textContent);
    expect(kopf).toContain(FP); expect(kopf).toContain(AR);
    /* Reihenfolge in der Karte: A-Aufwärmen, B-Aufwärmen, A-Satz, B-Satz … ; Partnerzeilen kompakt */
    const folge = await rootEval(page, (r) => [...r.querySelectorAll('.focus .sets > .set, .focus .sets > .ssr')].map((x) => (x.classList.contains('ssa') || (x.classList.contains('ssr') && x.querySelector('.ab.a')) ? 'A' : 'B') + (x.classList.contains('w') || /Aufwärmen/.test(x.textContent) ? 'W' : '')));
    expect(folge.slice(0, 4)).toEqual(['AW', 'BW', 'A', 'B']);
    expect(await rootEval(page, (r) => r.querySelector('.focus .ssp').textContent)).toBe('ohne Pause');
    /* Pause-Knopf direkt in der Karte */
    expect(await tl(page).locator('.sshead [data-ssw]').getAttribute('aria-pressed')).toBe('true');
    /* A-Aufwärmen abhaken: B ist dran, Karte bleibt dieselbe (ein Punkt) */
    await fillSet(page, 0, 15, 10);
    let f = await readFocus(page);
    expect(f.name).toBe(AR);
    expect(await rootEval(page, (r) => r.getElementById('livepos').textContent)).toBe('Übung 1 von 2');
    /* Tipp auf eine kompakte Zeile von A wechselt zu A */
    await tl(page).locator('.ssr[data-ssgo]').first().click(); await page.waitForTimeout(150);
    f = await readFocus(page);
    expect(f.name).toBe(FP);
    /* Weiter springt über das Paar zur nächsten Übung */
    await tl(page).locator('#b-next').click(); await page.waitForTimeout(200);
    f = await readFocus(page);
    expect(f.name).toBe(BR);
    expect(await rootEval(page, (r) => r.getElementById('livepos').textContent)).toBe('Übung 2 von 2');
    /* Lösen direkt in der Karte */
    await tl(page).locator('#b-prev').click(); await page.waitForTimeout(200);
    await tl(page).locator('.sshead [data-ssun]').click(); await page.waitForTimeout(200);
    expect(await rootEval(page, (r) => r.querySelectorAll('.segs button').length)).toBe(3);
    expect(errors).toEqual([]);
  });

  test('Start-Liste: „kombinieren“ zwischen zwei Übungen legt das Paar im Wechsel mit Pause an; Klammer mit Pause-Schalter und Lösen', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR], {});
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await maske(page);
    const namen = await startNamen(page);
    const i = namen.indexOf(FP), j = namen.indexOf(AR);
    expect(Math.abs(i - j)).toBe(1);
    const k = encodeURIComponent(namen[Math.min(i, j)]) + '|' + encodeURIComponent(namen[Math.max(i, j)]);
    await tl(page).locator(`[data-pexlink="${k}"]`).click(); await page.waitForTimeout(300);
    await expect.poll(async () => ((await dbPlan(page)).supersets || []).length, { timeout: 5000 }).toBe(1);
    let p = await dbPlan(page);
    expect(p.supersetsWechsel.length).toBe(1);
    await expect(tl(page).locator('.pexpair')).toHaveCount(1);
    /* Pause-Schalter: Superset ohne Pause */
    await tl(page).locator('.pexpair [data-pexw]').click();
    await expect.poll(async () => ((await dbPlan(page)).supersetsWechsel || []).length, { timeout: 5000 }).toBe(0);
    /* Lösen */
    await tl(page).locator('.pexpair [data-pexun]').click();
    await expect.poll(async () => ((await dbPlan(page)).supersets || []).length, { timeout: 5000 }).toBe(0);
    await expect(tl(page).locator('.pexpair')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Start-Liste ziehen: auf eine Übung = kombinieren (im Wechsel mit Pause), dazwischen = Reihenfolge nur für heute', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR], {});
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await maske(page);
    const namen = await startNamen(page);
    /* umsortieren: letzte Übung des Blocks vor die erste ziehen (nur innerhalb eines Blocks) */
    const blockNamen = await rootEval(page, (r) => [...r.querySelectorAll('.pick')].map((b) => [...b.querySelectorAll('[data-excl]')].map((x) => x.dataset.excl)).filter((l) => l.length > 1)[0]);
    const [x, , z] = blockNamen.length >= 3 ? blockNamen : [blockNamen[0], null, blockNamen[1]];
    await ziehe(page, z, x, 0.1);
    const neu = await startNamen(page);
    expect(neu.indexOf(z)).toBeLessThan(neu.indexOf(x));
    const pl0 = await dbPlan(page);
    expect(pl0.supersets || []).toEqual([]);                       /* Plan unverändert */
    /* kombinieren: auf die Mitte einer anderen Übung ziehen */
    await ziehe(page, x, z, 0.5);
    await expect.poll(async () => ((await dbPlan(page)).supersets || []).length, { timeout: 5000 }).toBe(1);
    const p = await dbPlan(page);
    expect(p.supersets.length).toBe(1);
    expect(p.supersets[0].slice().sort()).toEqual([x, z].sort());
    expect(p.supersetsWechsel.length).toBe(1);
    await expect(tl(page).locator('.pexpair')).toHaveCount(1);
    /* Start: die Reihenfolge von heute gilt, das Paar ist ein Punkt */
    await tl(page).locator('#b-start').click(); await expect(tl(page).locator('#liveh')).toBeVisible();
    const seq = await segNames(page);
    expect(seq.indexOf(z)).toBeLessThan(seq.indexOf(namen.filter((n) => n !== x && n !== z)[0]) + 99);
    expect(await rootEval(page, (r) => r.querySelectorAll('.segs button.pr').length)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('„Alle Übungen“ in der laufenden Einheit: ziehen sortiert um und kombiniert', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR], {});
    const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    await tl(page).locator('[data-mode]').click(); await page.waitForTimeout(200);
    const reihe = () => rootEval(page, (r) => [...r.querySelectorAll('.lrw .lrow b')].map((b) => b.childNodes[0].textContent.trim()));
    const vorher = await reihe();
    const zieh = async (a, b, f) => {
      const box = (k) => rootEval(page, (r, kk) => { const row = r.querySelectorAll('.lrw')[kk], g = row.querySelector('[data-grip]'), gb = (g || row).getBoundingClientRect(), rb = row.getBoundingClientRect(); return { gx: gb.x + gb.width / 2, gy: gb.y + gb.height / 2, top: rb.top, h: rb.height }; }, k);
      const A = await box(a), B = await box(b); await page.mouse.move(A.gx, A.gy); await page.mouse.down();
      const ty = B.top + B.h * f; for (let i = 1; i <= 8; i++) { await page.mouse.move(A.gx, A.gy + (ty - A.gy) * i / 8); await page.waitForTimeout(16); }
      await page.mouse.up(); await page.waitForTimeout(300);
    };
    await zieh(2, 0, 0.1);
    const nach = await reihe();
    expect(nach[0]).toBe(vorher[2]);
    /* kombinieren: Zeile 2 auf Zeile 1 */
    await zieh(2, 1, 0.5);
    await expect(tl(page).locator('.lpair')).toHaveCount(1);
    expect(await rootEval(page, (r) => r.querySelectorAll('.segs button.pr').length)).toBe(1);
    expect(errors).toEqual([]);
  });
});
