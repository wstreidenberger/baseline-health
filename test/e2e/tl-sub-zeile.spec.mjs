/* 2.39.1 (Nutzer 24.11., Handy): Bei großer Schrift rückt × in eine zweite Zeile. Die Hinweiszeile („zuletzt … / Ziel …“, „Aufwärmen“)
   muss direkt unter ihren eigenen Feldern stehen, nicht unter dem × und damit näher am nächsten Satz. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, fillSet } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';
test.use({ isMobile: true, hasTouch: true, viewport: { width: 412, height: 915 } });
const SC = (f) => `(() => { const F=${f}; document.documentElement.style.fontSize=(16*F)+'px';
  const fix = (css) => css.replace(/(font-size\\s*:\\s*)([\\d.]+)(px)/g, (m,a,n,u)=>a+(+n*F).toFixed(2)+'px');
  const walk = (root) => { root.querySelectorAll('style').forEach((s)=>{ if(s.__fx) return; s.__fx=1; s.textContent=fix(s.textContent); });
    root.querySelectorAll('*').forEach((e)=>{ if(e.shadowRoot) walk(e.shadowRoot); }); };
  walk(document); })()`;
for (const f of [1, 1.3, 1.6]) {
  test('Hinweiszeile unter dem eigenen Satz, Schrift ' + f, async ({ page }) => {
    test.setTimeout(90000);
    const plan = mkPlan(['Beinstrecker', 'Beinbeuger liegend'], { Beinstrecker: { myo: true, schwer: true, sets: 2, warm: 1 } });
    await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    await page.evaluate(SC(f)); await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const rows = [...BL.nav.root('tl').querySelectorAll('.focus .set')];
      return rows.map((row) => { const sub = row.querySelector('.sub'), inp = row.querySelector('input');
        if (!sub || !inp) return null;
        const s = sub.getBoundingClientRect(), i = inp.getBoundingClientRect(), b = row.getBoundingClientRect();
        return { gapOben: Math.round(s.top - i.bottom), gapUnten: Math.round(b.bottom - s.bottom), drin: s.top >= b.top && s.bottom <= b.bottom + 1 }; }).filter(Boolean);
    });
    expect(r.length).toBeGreaterThan(1);
    for (const x of r) { expect(x.drin).toBe(true); expect(x.gapOben).toBeLessThanOrEqual(24); }
  });
}
/* 2.39.2 (Nutzer 24.11.): Angefangene Übung im Fortschrittsbalken orange, grün erst mit allen Arbeitssätzen */
test('Fortschrittsbalken: angefangen orange, fertig grün', async ({ page }) => {
  test.setTimeout(90000);
  const plan = mkPlan(['Beinstrecker', 'Beinbeuger liegend']);
  await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const r = BL_root => page.evaluate(() => [...BL.nav.root('tl').querySelectorAll('.segs button')].map((b) => b.className));
  const rows = () => page.evaluate(() => [...BL.nav.root('tl').querySelectorAll('.focus .set')].map((x) => x.classList.contains('w')));
  const w = await rows(); const erste = w.indexOf(false);
  await fillSet(page, erste, 41, 9); await page.waitForTimeout(300);
  await page.evaluate(() => BL.nav.root('tl').querySelectorAll('.segs button')[1].click()); await page.waitForTimeout(400);
  expect((await r())[0]).toMatch(/\bp\b/);
  expect((await r())[0]).not.toMatch(/\bf\b/);
  await page.evaluate(() => BL.nav.root('tl').querySelectorAll('.segs button')[0].click()); await page.waitForTimeout(400);
  const w2 = await rows();
  for (let i = erste + 1; i < w2.length; i++) { if (w2[i]) continue; await fillSet(page, i, 41, 9); await page.waitForTimeout(250); }
  await page.evaluate(() => BL.nav.root('tl').querySelectorAll('.segs button')[1].click()); await page.waitForTimeout(400);
  expect((await r())[0]).toMatch(/\bf\b/);
});
/* 2.39.3 (Nutzer 24.11.): „✓ Ziel“ verdeckt nicht das Minus im Wdh-Feld */
for (const f of [1, 1.3]) {
  test('Ziel-Marke verdeckt kein Minus, Schrift ' + f, async ({ page }) => {
    test.setTimeout(90000);
    const plan = mkPlan(['Beinstrecker', 'Beinbeuger liegend'], { Beinstrecker: { warm: 0 } });
    await startTl(page, { plan, sessions: mkSessions(plan) });
    await beginSession(page);
    await page.evaluate(SC(f)); await page.waitForTimeout(300);
    const w = await page.evaluate(() => [...BL.nav.root('tl').querySelectorAll('.focus .set')].map((x) => x.classList.contains('w')));
    await fillSet(page, w.indexOf(false), 100, 30); await page.waitForTimeout(400);
    const r = await page.evaluate(() => { const root = BL.nav.root('tl'); const gm = root.querySelector('.focus .gm'); if (!gm) return null;
      const g = gm.getBoundingClientRect(); const rf = gm.parentNode; const hit = [...rf.querySelectorAll('.rpm')].filter((b) => getComputedStyle(b).display !== 'none').map((b) => b.getBoundingClientRect());
      return { g: [g.left, g.right, g.top, g.bottom].map(Math.round), b: hit.map((b) => [b.left, b.right, b.top, b.bottom].map(Math.round)), n: hit.length, overlap: hit.some((b) => g.left < b.right && g.right > b.left && g.top < b.bottom && g.bottom > b.top + 1) }; });
    expect(r).not.toBeNull();
    expect(r.n).toBeGreaterThan(0);
    expect(r.overlap).toBe(false);
  });
}
/* 2.39.4 (Nutzer 24.11.): Segment eines Übungspaars im Balken war nach oben verschoben und nicht antippbar (Klasse pr = Bestwert-Marke) */
test('Paar-Segment liegt in der Reihe und ist antippbar', async ({ page }) => {
  test.setTimeout(90000);
  const FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel';
  const plan = mkPlan(['Beinstrecker', FP, AR], {}, { supersets: [[FP, AR]] });
  await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const r = await page.evaluate(() => { const bs = [...BL.nav.root('tl').querySelectorAll('.segs button')]; const p = bs.find((b) => b.classList.contains('pr'));
    return p && { pe: getComputedStyle(p).pointerEvents, dy: Math.round(p.getBoundingClientRect().top - bs[0].getBoundingClientRect().top) }; });
  expect(r).toBeTruthy(); expect(r.pe).not.toBe('none'); expect(Math.abs(r.dy)).toBeLessThanOrEqual(1);
  await page.evaluate(() => [...BL.nav.root('tl').querySelectorAll('.segs button')].find((b) => b.classList.contains('pr')).click());
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => BL.nav.root('tl').querySelector('.exname').textContent)).toMatch(/Facepull|Rudern/);
});
