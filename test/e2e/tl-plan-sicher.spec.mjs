/* 23.11.2026 (Paket 1 „Plan und Einheit ändern sich nie still“): Abbruch verwirft, jede Änderung hat „Rückgängig“, Autoscroll läuft auch bei ruhendem Finger.
   Echte Touch-Ereignisse (CDP Input.dispatchTouchEvent) im mobilen Kontext 412×915; jeder Fall zusätzlich mit nachgebildeter Schrift ×1,6.
   Vorlage: tl-touch-ziehen.spec.mjs. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, goTl, beginSession, rootEval, dbPlan, dbSessions, fillSet, readFocus, finishSession, tl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

test.use({ isMobile: true, hasTouch: true, viewport: { width: 412, height: 915 }, deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });

const FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel', SC_ = 'Scaption Kabel', BR = 'Brustmaschine eng';
const VIELE = ['Beinstrecker', 'Beinbeuger liegend', 'Beinpresse', 'Pulldown breit', 'Rudern vertikal eng', FP, AR, SC_, BR, 'Bizeps Curl Kabel', 'Trizeps Pushdown Seil', 'Rückenstrecker'];

/* Nachbildung der Systemschrift ×F (wie /mnt/project-files/plan-2311/werkzeug/schrift-shots.spec.mjs) */
const SCRIPT = (f) => `(() => { const F=${f};
  const fix = (css) => css.replace(/(font-size\\s*:\\s*)([\\d.]+)(px|rem)/g, (m,a,n,u)=>a+(+n*(u==='rem'?16:1)*F).toFixed(2)+'px')
    .replace(/(font\\s*:[^;}]*?)(\\b[\\d.]+)(px|rem)(\\s*\\/|\\s+[a-zA-Z"'])/g, (m,a,n,u,b)=>a+(+n*(u==='rem'?16:1)*F).toFixed(2)+'px'+b);
  const doStyle = (s) => { if (s.__fx) return; s.__fx=1; s.textContent = fix(s.textContent); };
  const walk = (root) => { root.querySelectorAll('style').forEach(doStyle); (root.adoptedStyleSheets||[]).forEach((sh)=>{ if(sh.__fx) return; sh.__fx=1; const t=[...sh.cssRules].map(r=>r.cssText).join('\\n'); sh.replaceSync(fix(t)); });
    root.querySelectorAll('[style*="font"]').forEach((e)=>{ if(e.__fx) return; e.__fx=1; e.setAttribute('style', fix(e.getAttribute('style'))); });
    root.querySelectorAll('*').forEach((e)=>{ if(e.shadowRoot) walk(e.shadowRoot); }); };
  walk(document); new MutationObserver(()=>walk(document)).observe(document,{subtree:true,childList:true});
  document.querySelectorAll('*').forEach((e)=>{ if(e.shadowRoot) new MutationObserver(()=>walk(e.shadowRoot)).observe(e.shadowRoot,{subtree:true,childList:true}); });
})()`;

/* Finger-Sitzung: aufsetzen, bewegen, ruhen, abheben oder abbrechen */
async function touch(page) {
  const c = await page.context().newCDPSession(page);
  const pt = (x, y) => [{ x, y, radiusX: 18, radiusY: 18, force: 1, id: 1 }];
  return {
    down: (x, y) => c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x, y) }),
    move: (x, y) => c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x, y) }),
    up: () => c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
    cancel: () => c.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }),
    async to(from, to, steps = 14) { await this.down(from.x, from.y); await page.waitForTimeout(60); for (let i = 1; i <= steps; i++) { await this.move(from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps); await page.waitForTimeout(16); } },
    async close() { await c.detach(); },
  };
}

async function planTab(page) {
  await goTl(page);
  await tl(page).locator('[data-nav="plan"]').click(); await page.waitForTimeout(300);
  await rootEval(page, (r) => { const d = r.querySelector('details[data-pd="blocks"]'); if (d && !d.open) d.querySelector('summary').click(); });
  await page.waitForTimeout(300);
}
/* Griff und Zeile der i-ten Übung in Variante v des Ablaufs „Schulter“ */
const itemBox = (page, vi, ni, scrollen = false) => rootEval(page, (r, [v, n, scrollen]) => {
  const box = r.querySelectorAll('[data-sort^="var|Schulter|"]')[v]; const it = box.querySelectorAll('.dr')[n]; if (n === 1 || scrollen) it.scrollIntoView({ block: 'center' });
  const g = it.querySelector('.dh').getBoundingClientRect(), b = it.getBoundingClientRect();
  return { gx: g.x + g.width / 2, gy: g.y + g.height / 2, gw: g.width, gh: g.height, top: b.top, h: b.height, name: it.querySelector('.pl-nm').textContent };
}, [vi, ni, scrollen]);
const schulter = async (page) => ((await dbPlan(page)).blocks.find((b) => b.grp === 'Schulter')).rotate;
const planNamen = (page) => rootEval(page, (r) => [...r.querySelectorAll('[data-sort^="var|Schulter|"]')].map((b) => [...b.querySelectorAll('.pl-nm')].map((x) => x.textContent)));

const seedPlan = () => {
  const p = mkPlan([FP, AR, SC_, BR]);
  const b = p.blocks.find((x) => x.grp === 'Schulter'); b.rotate = [[FP, AR, SC_]];
  return p;
};

for (const F of [1, 1.6]) {
  test.describe('Plan und Einheit ändern sich nie still, Schrift ×' + F, () => {
    async function start(page, plan, extra = {}) {
      const errors = await startTl(page, { plan, sessions: mkSessions(plan), ...extra });
      await page.setViewportSize({ width: 412, height: 915 });
      if (F !== 1) { await page.evaluate(SCRIPT(F)); await page.waitForTimeout(200); }
      return errors;
    }

    test('Plan: Abbruch (touchCancel) beim Ziehen verwirft, Loslassen speichert mit „Rückgängig“', async ({ page }) => {
      test.setTimeout(60000);
      const errors = await start(page, seedPlan());
      await planTab(page);
      await itemBox(page, 0, 1);
      const A = await itemBox(page, 0, 2); console.log('Griff', Math.round(A.gw), '×', Math.round(A.gh));
      expect(A.gw).toBeGreaterThanOrEqual(43.5); expect(A.gh).toBeGreaterThanOrEqual(43.5);
      const vorher = await schulter(page);
      const B = await itemBox(page, 0, 0);
      /* a) Abbruch */
      const f = await touch(page);
      await f.to({ x: A.gx, y: A.gy }, { x: A.gx, y: B.top + 4 });
      await f.cancel(); await page.waitForTimeout(600); await f.close();
      expect(await planNamen(page)).toEqual([vorher[0]]);
      expect(await schulter(page)).toEqual(vorher);
      /* b) Loslassen */
      await itemBox(page, 0, 1);
      const A2 = await itemBox(page, 0, 2), B2 = await itemBox(page, 0, 0);
      const g = await touch(page);
      await g.to({ x: A2.gx, y: A2.gy }, { x: A2.gx, y: B2.top + 4 }); await g.up(); await page.waitForTimeout(500); await g.close();
      await expect.poll(async () => (await schulter(page))[0][0], { timeout: 5000 }).toBe(vorher[0][2]);
      await expect(tl(page).locator('#toast [data-undo]')).toBeVisible();
      /* c) Rückgängig */
      await tl(page).locator('#toast [data-undo]').click();
      await expect.poll(async () => JSON.stringify(await schulter(page)), { timeout: 5000 }).toBe(JSON.stringify(vorher));
      expect(await planNamen(page)).toEqual([vorher[0]]);
      expect(errors).toEqual([]);
    });

    test('Plan: ↑↓ am Rand grau, Pfeiltaste am Griff verschiebt, „×“ und Variante entfernen mit Rückgängig bzw. Rückfrage', async ({ page }) => {
      test.setTimeout(60000);
      const plan = seedPlan(); plan.blocks.find((x) => x.grp === 'Schulter').rotate = [[FP, AR, SC_], [BR]];
      const errors = await start(page, plan);
      await planTab(page);
      const vorher = await schulter(page);
      expect(await rootEval(page, (r) => { const it = r.querySelectorAll('[data-sort^="var|Schulter|"]')[0].querySelectorAll('.dr'); return [it[0].querySelector('[data-up]').disabled, it[0].querySelector('[data-down]').disabled, it[2].querySelector('[data-down]').disabled, it[2].querySelector('[data-up]').disabled]; })).toEqual([true, false, true, false]);
      /* Pfeil runter am Griff: Facepull rückt eine Stelle nach unten, Fokus bleibt am Griff */
      const A = await itemBox(page, 0, 0);
      await rootEval(page, (r) => r.querySelectorAll('[data-sort^="var|Schulter|"]')[0].querySelectorAll('.dh')[0].focus());
      await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300);
      expect((await planNamen(page))[0]).toEqual([AR, FP, SC_]);
      expect(await rootEval(page, (r) => r.activeElement && r.activeElement.classList.contains('dh') && r.activeElement.closest('.dr').querySelector('.pl-nm').textContent)).toBe(FP);
      await tl(page).locator('#toast [data-undo]').click(); await page.waitForTimeout(300);
      expect(await planNamen(page)).toEqual([[FP, AR, SC_], [BR]]);
      /* „×“ an der Übung: sofort weg, Toast, Rückgängig stellt her */
      await tl(page).locator('[data-rmit^="Schulter|"]').nth(1).click(); await page.waitForTimeout(300);
      expect((await planNamen(page))[0]).toEqual([FP, SC_]);
      await tl(page).locator('#toast [data-undo]').click(); await page.waitForTimeout(300);
      expect(await planNamen(page)).toEqual([[FP, AR, SC_], [BR]]);
      /* Variante entfernen: erster Tipp fragt nur */
      await tl(page).locator('[data-rmvar^="Schulter|"]').nth(1).click(); await page.waitForTimeout(300);
      expect(await planNamen(page)).toEqual([[FP, AR, SC_], [BR]]);
      await expect(tl(page).locator('[data-rmvar^="Schulter|"]').nth(1)).toContainText('Wirklich');
      await tl(page).locator('[data-rmvar^="Schulter|"]').nth(1).click(); await page.waitForTimeout(300);
      expect(await planNamen(page)).toEqual([[FP, AR, SC_]]);
      await tl(page).locator('#toast [data-undo]').click(); await page.waitForTimeout(300);
      expect(await planNamen(page)).toEqual([[FP, AR, SC_], [BR]]);
      await expect.poll(async () => JSON.stringify(await schulter(page)), { timeout: 5000 }).toBe(JSON.stringify(vorher));
      expect(errors).toEqual([]);
    });

    test('Start-Liste: Kombinieren per Ziehen hat „Rückgängig“; Finger ruht am unteren Rand: die Liste scrollt von allein, Abbruch ändert nichts', async ({ page }) => {
      test.setTimeout(60000);
      const plan = mkPlan(VIELE, {});
      const errors = await start(page, plan);
      await goTl(page);
      { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
      await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click(); await page.waitForTimeout(300);
      const box = (nm) => rootEval(page, (r, n) => { const el = r.querySelector('[data-excl="' + n + '"]'), row = el.closest('[data-dn]') || el.closest('.pexr'), g = row.querySelector('[data-grip]').getBoundingClientRect(), rb = row.getBoundingClientRect(); return { gx: g.x + g.width / 2, gy: g.y + g.height / 2, top: rb.top, h: rb.height }; }, nm);
      const namen = () => rootEval(page, (r) => [...r.querySelectorAll('.pick [data-excl]')].map((x) => x.dataset.excl));
      /* Kombinieren (Schulter: FP auf AR) */
      await rootEval(page, (r, n) => r.querySelector('[data-excl="' + n + '"]').scrollIntoView({ block: 'center' }), AR);
      const A = await box(FP), B = await box(AR);
      const f = await touch(page);
      await f.to({ x: A.gx, y: A.gy }, { x: A.gx, y: B.top + B.h * 0.5 }, 10); await f.up(); await page.waitForTimeout(500); await f.close();
      await expect.poll(async () => ((await dbPlan(page)).supersets || []).length, { timeout: 5000 }).toBe(1);
      await tl(page).locator('#toast [data-undo]').click();
      await expect.poll(async () => ((await dbPlan(page)).supersets || []).length, { timeout: 5000 }).toBe(0);
      await expect(tl(page).locator('.pexpair')).toHaveCount(0);
      /* Autoscroll bei ruhendem Finger */
      const vor = await namen();
      await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
      const first = await box(vor[0]);
      const zone = await page.evaluate(() => { let dh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--dockh")); if (isNaN(dh)) dh = 76; const b = BL.nav.root('tl').querySelector('.bar'); return innerHeight - dh - (b && b.offsetHeight ? b.offsetHeight : 0); });
      console.log('untere Linie der Liste', Math.round(zone));
      const g = await touch(page);
      await g.to({ x: first.gx, y: first.gy }, { x: first.gx, y: zone - 8 }, 12);
      const s0 = await page.evaluate(() => scrollY);
      await page.waitForTimeout(2000);                                  /* Finger ruht: kein einziges Ereignis */
      const s1 = await page.evaluate(() => scrollY);
      console.log('Scroll bei ruhendem Finger', Math.round(s0), '→', Math.round(s1));
      expect(s1 - s0).toBeGreaterThan(150);
      await g.cancel(); await page.waitForTimeout(500); await g.close();
      expect(await namen()).toEqual(vor);
      expect(((await dbPlan(page)).supersets || []).length).toBe(0);
      expect(errors).toEqual([]);
    });

    test('Einheit: „Übung wechseln“ mit erledigten Sätzen fragt, beide Wege mit Rückgängig; nur noch „× Skip“', async ({ page }) => {
      test.setTimeout(60000);
      const plan = mkPlan([FP, AR, SC_]);
      const errors = await start(page, plan);
      await beginSession(page);
      const f0 = await readFocus(page); const alt = f0.name;
      await fillSet(page, 0, 20, 10);
      const swap = async (name) => { await rootEval(page, (r) => { const d = r.querySelector('details.more'); if (d) d.open = true; }); await tl(page).locator('[data-swap]').selectOption(name); await page.waitForTimeout(300); };
      const namenEx = () => page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.map((x) => x.data()).filter((x) => !x.finished)[0]; });
      /* Weg 1: Sätze bleiben bei der alten Übung */
      await swap(AR === alt ? SC_ : AR);
      const neu = AR === alt ? SC_ : AR;
      await expect(tl(page).locator('[data-swapmode]')).toHaveCount(2);
      await tl(page).locator('[data-swapmode="stay"]').click(); await page.waitForTimeout(400);
      let fo = await readFocus(page); expect(fo.name).toContain(neu);
      expect(fo.sets.every((s) => !s.on)).toBe(true);
      await expect(tl(page).locator('#toast [data-undo]')).toBeVisible();
      await tl(page).locator('#toast [data-undo]').click(); await page.waitForTimeout(400);
      fo = await readFocus(page); expect(fo.name).toContain(alt);
      expect(fo.sets.filter((s) => s.on).length).toBe(1);
      /* Weg 2: Sätze gehören zur neuen Übung */
      await swap(neu);
      await tl(page).locator('[data-swapmode="move"]').click(); await page.waitForTimeout(400);
      fo = await readFocus(page); expect(fo.name).toContain(neu);
      expect(fo.sets.filter((s) => s.on).length).toBe(1);
      await tl(page).locator('#toast [data-undo]').click(); await page.waitForTimeout(400);
      fo = await readFocus(page); expect(fo.name).toContain(alt);
      expect(fo.sets.filter((s) => s.on).length).toBe(1);
      /* Abbrechen: nichts ändert sich */
      await swap(neu); await tl(page).locator('.sheet [data-close]').last().click(); await page.waitForTimeout(300);
      fo = await readFocus(page); expect(fo.name).toContain(alt);
      /* „× Skip“: Toast mit Rückgängig, nächste offene Übung. Der doppelte Knopf „Heute überspringen“ unter „Mehr“ ist in der laufenden Einheit weg. */
      await rootEval(page, (r) => { const d = r.querySelector('details.more'); if (d) d.open = true; });
      await expect(tl(page).locator('[data-skip]')).toHaveCount(0);
      await tl(page).locator('[data-skipend]').click(); await page.waitForTimeout(400);
      await expect(tl(page).locator('#toast [data-undo]')).toBeVisible();
      fo = await readFocus(page); expect(fo.name).not.toContain(alt);
      await tl(page).locator('#toast [data-undo]').click(); await page.waitForTimeout(400);
      fo = await readFocus(page); expect(fo.name).toContain(alt);
      expect(errors).toEqual([]);
    });

    test('Einheit abschließen: Ergebnis steht oben im Bild; Satz mit erreichtem Ziel ist nicht „zu leicht“', async ({ page }) => {
      test.setTimeout(60000);
      const plan = mkPlan(VIELE);
      const errors = await start(page, plan);
      await beginSession(page);
      const f0 = await readFocus(page);
      /* Satz 1: sehr schwer (großer Bestwert), Satz 2: genau das Ziel (Platzhalter) = viel Reserve zum Bestwert, aber Ziel getroffen */
      const kg = await tl(page).locator('.focus .set').nth(1).locator('[data-f="kg"]').getAttribute('placeholder');
      const wd = await tl(page).locator('.focus .set').nth(1).locator('[data-f="reps"]').getAttribute('placeholder');
      console.log('Ziel Satz 2:', kg, '×', wd, f0.name);
      await fillSet(page, 0, 300, 5);
      await fillSet(page, 1, String(kg).replace(',', '.'), wd);
      await rootEval(page, (r) => r.querySelector('[data-mode]').click()); await page.waitForTimeout(200);
      await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight)); await page.waitForTimeout(200);
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(300);
      await finishSession(page);
      expect(await page.evaluate(() => scrollY)).toBe(0);
      const oben = await rootEval(page, (r) => { const o = r.querySelector('.okbox'); const b = o && o.getBoundingClientRect(); return b && { top: b.top, bottom: b.bottom }; });
      console.log('Ergebnis-Kasten', JSON.stringify(oben));
      expect(oben && oben.top >= 0 && oben.bottom < 915).toBe(true);
      const ss = await dbSessions(page);
      const an = await page.evaluate(async (id) => (await (await BL.store('')).doc('feedback/' + id).get()).data().analysis.uebungen[0], ss[0].id);
      console.log('Analyse', JSON.stringify({ ziel: an.ziel_getroffen, zuLeicht: an.backoff_zu_leicht, saetze: an.saetze }));
      expect(an.backoff_zu_leicht).toEqual([]);
      expect(errors).toEqual([]);
    });
  });
}
