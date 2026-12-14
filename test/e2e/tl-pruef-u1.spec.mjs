/* 2.37.0 (Prüflauf 22.11., U1 U2 U4 U9, Training): T-1, T-2 Auswertung Myo + schwerer Satz, T-5 Skip springt zur offenen Übung,
   T-8 Kombinieren und Myo-Schalter mit Rückfrage und Rückgängig, T-19 Löschen im Verlauf, T-17 keine Protokoll-Karte in der Einheit,
   T-3 kg nie abgeschnitten, T-14 „heute 52 s“. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, readFocus, fillSet, rootEval, dbPlan, dbSessions, finishSession, jumpTo, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const SH = 'Kurzhantel Seitheben', PL = 'Plank', FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel', BR = 'Brustmaschine eng';
const CFG = { vorfrage: false, show: { erklaer: true, pause: true, zielzeile: true } };

async function maske(page) {
  await goTl(page);
  { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click();
  await page.waitForTimeout(300);
}

test.describe('T-1/T-2 Auswertung Myo + schwerer Satz', () => {
  test('12×8 schwer, 9×15 Aktivierung, Minis 9×5: Volumen nie negativ, nichts „zu leicht“', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([SH], { [SH]: { schwer: true } });
    const errors = await startTl(page, { plan, sessions: mkSessions(plan), configTl: CFG });
    await beginSession(page);
    await fillSet(page, 0, 12, 8); await fillSet(page, 1, 9, 15); await fillSet(page, 2, 9, 5); await fillSet(page, 3, 9, 5); await fillSet(page, 4, 9, 5);
    await finishSession(page);
    const txt = await rootEval(page, (rt) => rt.getElementById('view').textContent.replace(/\s+/g, ' '));
    expect(txt).not.toMatch(/zu leicht/);
    expect(txt).not.toMatch(/-\d,\d/);
    expect(errors).toEqual([]);
  });
});

test.describe('T-5 Skip', () => {
  test('Skip auf der letzten Übung führt zur offenen, nicht zur erledigten', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([BR, FP, PL]);
    const errors = await startTl(page, { plan, sessions: mkSessions(plan), configTl: CFG });
    await beginSession(page);
    const n0 = await rootEval(page, (r) => r.querySelectorAll('.focus .set').length);
    for (let i = 0; i < n0; i++) await fillSet(page, i, 20, 10);
    await jumpTo(page, 2);
    await tl(page).locator('[data-skipend]').click(); await page.waitForTimeout(300);
    const f = await readFocus(page);
    expect(f.name).toContain('Facepull');
    expect(errors).toEqual([]);
  });
});

test.describe('T-8 Plan-Änderungen mit Rückgängig', () => {
  test('Kettensymbol: Toast „Kombiniert, im Plan gespeichert“ mit Rückgängig; Rückgängig stellt den Plan her', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP, AR, BR]);
    const errors = await startTl(page, { plan, sessions: mkSessions(plan), configTl: CFG });
    await maske(page);
    const vorher = JSON.stringify((await dbPlan(page)).supersets || []);
    await tl(page).locator('[data-pexlink]').first().click(); await page.waitForTimeout(200);
    await expect(tl(page).locator('#toast .toast')).toContainText('Kombiniert, im Plan gespeichert');
    await tl(page).locator('#toast [data-undo]').click(); await page.waitForTimeout(1500);
    expect(JSON.stringify((await dbPlan(page)).supersets || [])).toBe(vorher);
    expect(errors).toEqual([]);
  });
  test('Myo-Schalter fragt nach, ändert dann den Plan und lässt sich zurücknehmen', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([SH]);
    await startTl(page, { plan, sessions: mkSessions(plan), configTl: CFG });
    await beginSession(page);
    const myo0 = !!(await dbPlan(page)).catalog[SH].myo;
    await tl(page).locator('[data-myo]').click(); await page.waitForTimeout(1200);
    await expect(tl(page).locator('[data-myo]')).toContainText('für immer');
    expect(!!(await dbPlan(page)).catalog[SH].myo).toBe(myo0);
    await tl(page).locator('[data-myo]').click(); await page.waitForTimeout(1500);
    expect(!!(await dbPlan(page)).catalog[SH].myo).toBe(!myo0);
    await expect(tl(page).locator('#toast .toast')).toContainText('im Plan gespeichert');
    await tl(page).locator('#toast [data-undo]').click(); await page.waitForTimeout(1500);
    expect(!!(await dbPlan(page)).catalog[SH].myo).toBe(myo0);
  });
});

test.describe('T-19 Löschen im Verlauf', () => {
  test('Doppeltipp auf „Löschen“ löscht nichts; erst „Endgültig löschen“ in der Rückfrage löscht', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([FP]);
    await startTl(page, { plan, sessions: mkSessions(plan), configTl: CFG });
    await goTl(page);
    await page.evaluate(() => BL.nav.go('training', { sub: 'hist' })); await page.waitForTimeout(600);
    const n0 = (await dbSessions(page)).length;
    const b = tl(page).locator('[data-dels]').first();
    await b.dblclick(); await page.waitForTimeout(500);
    expect((await dbSessions(page)).length).toBe(n0);
    await b.click(); await page.waitForTimeout(300);
    await expect(tl(page).locator('.srow-del')).toBeVisible();
    await tl(page).locator('[data-delsok]').click(); await page.waitForTimeout(1200);
    expect((await dbSessions(page)).length).toBe(n0 - 1);
  });
});

test.describe('T-14 Zeitübung in der Start-Liste', () => {
  test('„heute 52 s“ statt „0×52“', async ({ page }) => {
    const plan = mkPlan([PL]);
    await startTl(page, { plan, sessions: mkSessions(plan), configTl: CFG });
    await maske(page);
    const t = await rootEval(page, (r) => r.querySelector('.pex small').textContent);
    expect(t).toMatch(/heute \d+ s/); expect(t).not.toMatch(/0×/);
  });
});

test.describe('T-3 / T-17 Satzzeile und Protokoll-Karte', () => {
  for (const [w, fs] of [[375, 1], [290, 1], [375, 1.3]]) {
    test(`kg „37,5“ nie abgeschnitten (${w} px, Schrift ${fs * 100} %)`, async ({ page }) => {
      test.setTimeout(120000);
      const plan = mkPlan([BR]);
      await startTl(page, { plan, sessions: mkSessions(plan), configTl: CFG });
      await page.setViewportSize({ width: w, height: 812 });
      await beginSession(page);
      if (fs !== 1) await page.evaluate((k) => { document.documentElement.style.fontSize = (16 * k) + 'px'; }, fs);
      await tl(page).locator('.focus .set').first().locator('[data-f="kg"]').fill('37,5');
      const m = await rootEval(page, (r) => [...r.querySelectorAll('.focus .set')].map((row) => { const i = row.querySelector('[data-f="kg"]'); return { sw: i.scrollWidth, cw: i.clientWidth, rowSw: row.scrollWidth, rowCw: row.clientWidth }; }));
      m.forEach((x) => { expect(x.sw).toBeLessThanOrEqual(x.cw); expect(x.rowSw).toBeLessThanOrEqual(x.rowCw + 1); });
      expect(await rootEval(page, (r) => { const box = r.querySelector('[data-ptbox]'); return box ? getComputedStyle(box).display : 'none'; })).toBe('none');
    });
  }
});

test.describe('T-6 Satz 2 nach erfülltem Satz 1', () => {
  test('Satz 1 genau wie Ziel: Ziel von Satz 2 sinkt nicht', async ({ page }) => {
    test.setTimeout(120000);
    const plan = mkPlan([BR]);
    /* Bestwert mit Wdh über dem Bereich (60 × 15): das Ziel für Satz 1 liegt im e1RM darunter (Fall Beinstrecker 22.11.) */
    const sessions = mkSessions(plan).map((x) => ({ ...x, ex: x.ex.map((e) => ({ ...e, sets: e.sets.map((z) => (z.tag === 'W' ? z : { ...z, kg: 60, reps: 15 })) })) }));
    const errors = await startTl(page, { plan, sessions, configTl: CFG });
    await beginSession(page);
    const ziel = (sub) => { const m = /Ziel ([\d,]+) × (\d+)/.exec(sub || ''); return m ? { kg: parseFloat(m[1].replace(',', '.')), reps: +m[2] } : null; };
    const vor = await readFocus(page);
    const i1 = vor.sets.findIndex((s) => s.tag === '1'), i2 = vor.sets.findIndex((s) => s.tag === '2');
    const z1 = ziel(vor.sets[i1].sub), z2 = ziel(vor.sets[i2].sub);
    expect(z1 && z2).toBeTruthy();
    await fillSet(page, i1, z1.kg, z1.reps, { tick: false });
    const nach = await readFocus(page), z2n = ziel(nach.sets[i2].sub);
    expect(z2n.kg).toBeGreaterThanOrEqual(z2.kg);
    if (z2n.kg === z2.kg) expect(z2n.reps).toBeGreaterThanOrEqual(z2.reps);
    expect(errors).toEqual([]);
  });
});
