/* 2.41.0 (Nutzer 26.11.): Satzfolge im Zirkel. Jeder Satz einzeln festgelegt, eine Liste von oben nach unten, eigene Pause je Satz. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus, fillSet, rootEval, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const CS = 'Bizeps Curl Kabel', TS = 'Trizeps Pushdown Seil', AR = 'Aufrechtes Rudern Kabel', TZ = 'Facepull', BR = 'Brustmaschine eng';

test('Zwei Satzfolgen: Reihenfolge 1–10, keine Aufwärmsätze, Liste von oben nach unten', async ({ page }) => {
  test.setTimeout(180000);
  const plan = mkPlan([BR, CS, TS, AR, TZ], { [CS]: { warm: 1 }, [AR]: { warm: 1 } }, {
    zirkel: [
      { ex: [CS, TS], seq: [{ n: CS, p: 15 }, { n: TS, p: 15 }, { n: CS, p: 15 }, { n: TS, p: 90 }] },
      { ex: [AR, TZ], seq: [{ n: AR, p: 15 }, { n: TZ, p: 15 }, { n: AR, p: 15 }, { n: TZ, p: 15 }, { n: AR, p: 90 }] },
    ],
  });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const segs = await rootEval(page, (r) => r.querySelectorAll('.segs button').length);
  expect(segs).toBe(3);                                          /* Brust + 2 Folgen */
  /* zur ersten Folge springen */
  await rootEval(page, (r) => { const b = [...r.querySelectorAll('.segs button')].find((x) => /Curl/.test(x.getAttribute('aria-label'))); b.click(); });
  await page.waitForTimeout(200);
  expect(await rootEval(page, (r) => r.querySelectorAll('.zqhead').length)).toBe(1);
  expect(await rootEval(page, (r) => r.querySelectorAll('.zkhead .sstabs').length)).toBe(0);     /* keine Reiter */
  const liste = await rootEval(page, (r) => [...r.querySelectorAll('.zqh')].map((x) => x.textContent));
  expect(liste.length).toBe(4);
  expect(liste[0]).toMatch(/^1\. .*Curl.*Satz 1/);
  expect(liste[1]).toMatch(/^2\. .*Trizeps.*Satz 1/);
  expect(liste[2]).toMatch(/^3\. .*Curl.*Satz 2/);
  expect(liste[3]).toMatch(/^4\. .*Trizeps.*Satz 2/);
  expect(await rootEval(page, (r) => r.querySelectorAll('.focus .set.w').length)).toBe(0);
  expect(await rootEval(page, (r) => r.querySelectorAll('.focus .set').length)).toBe(4);              /* alle Sätze offen */
  expect(await rootEval(page, (r) => r.querySelectorAll('.focus .set.zqcur').length)).toBe(1);         /* keine Aufwärmsätze */
  const folge = [];
  for (let i = 0; i < 4; i++) { const f = await readFocus(page); folge.push(f.name); const k = await rootEval(page, (r) => [...r.querySelectorAll('.focus .set')].findIndex((x) => !x.classList.contains('on'))); await fillSet(page, k, 20, 10); }
  expect(folge).toEqual([CS, TS, CS, TS]);
  await rootEval(page, (r) => { const b = [...r.querySelectorAll('.segs button')].find((x) => /Rudern/.test(x.getAttribute('aria-label'))); b.click(); });
  await page.waitForTimeout(200);
  await fillSet(page, 3, 33, null, { tick: false });                       /* Zeile 4 (nicht aktuell) direkt eintragen */
  await page.keyboard.press('Tab'); await page.waitForTimeout(150);
  expect(await rootEval(page, (r) => r.querySelector('.focus .set.zqcur') === r.querySelectorAll('.focus .set')[0])).toBe(true);
  const f2 = [];
  for (let i = 0; i < 5; i++) { const f = await readFocus(page); f2.push(f.name); const k = await rootEval(page, (r) => [...r.querySelectorAll('.focus .set')].findIndex((x) => !x.classList.contains('on'))); await fillSet(page, k, 20, 10);
    if (i === 0) expect(await rootEval(page, (r) => [...r.querySelectorAll('.focus .set [data-f="kg"]')].map((x) => x.value)[3])).toBe('33'); }
  expect(f2).toEqual([AR, TZ, AR, TZ, AR]);
  expect(errors).toEqual([]);
});

test('2.41.3: Haken in einer anderen Zeile der Satzfolge trifft genau diese Zeile, kein Sprung nach oben', async ({ page }) => {
  const plan = mkPlan([CS, TS], {}, { zirkel: [{ ex: [CS, TS], seq: [{ n: CS, p: 15 }, { n: TS, p: 15 }, { n: CS, p: 15 }, { n: TS, p: 90 }] }] });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const rows = tl(page).locator('.focus .set');
  await rows.nth(1).locator('[data-f="kg"]').fill('20'); await rows.nth(1).locator('[data-f="reps"]').fill('10');
  await rows.nth(1).locator('[data-chk]').click(); await page.waitForTimeout(300);
  const on = await rootEval(page, (r) => [...r.querySelectorAll('.focus .set')].map((x) => x.classList.contains('on')));
  expect(on).toEqual([false, true, false, false]);
  /* aktuellen Satz (Zeile 1) weiter unten abhaken: die Ansicht bleibt unten */
  await rows.nth(0).scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, 150)); const y0 = await page.evaluate(() => window.scrollY);
  await rows.nth(0).locator('[data-f="kg"]').fill('20'); await rows.nth(0).locator('[data-f="reps"]').fill('10');
  await rows.nth(0).locator('[data-chk]').click(); await page.waitForTimeout(300);
  if (y0 > 0) expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const s = await page.evaluate(async () => { await new Promise((r) => setTimeout(r, 1200)); const st = await BL.store(''); const q = await st.collection('sessions').get(); return q.docs.map((x) => x.data()).find((x) => !x.finished); });
  const ex = (n) => s.ex.find((x) => x.name === n);
  expect(ex(CS).sets.filter((z) => z.done).length).toBe(1);
  expect(ex(TS).sets[0]).toMatchObject({ done: true, kg: 20, reps: 10 });
  expect(errors).toEqual([]);
});
