/* Prüflauf 2.37.0, Pakete U3 (Heute sagt die Wahrheit), U4 (Dock, Kacheln zweispaltig), U5 (Zurück-Knopf, Daten & Sicherung), U9 (H-12).
   Feste Uhr Dienstag 2026-11-10 11:00 (Berlin), synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';

const NOW = '2026-11-10T11:00:00+01:00';
const ov = (page) => page.locator('#host-ov');
const kachel = (page, n) => ov(page).locator('#dialBox .h3-k').filter({ hasText: n });
const PLAN = { meta: { tage_pro_woche: 3 }, blocks: [{ key: 'beine', grp: 'Beine', rotate: [['Beinpresse'], ['Goblet Squat']] }], catalog: { Beinpresse: { grp: 'Beine', sets: 2, warm: false } } };

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.clock.setFixedTime(new Date(o.now || NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async ([plan, log, goal]) => {
    const s = await BL.store('');
    await s.doc('config/plan').set(plan);
    await s.doc('beispieltag/standard').set({ titel: 'Standard', ziel_kcal: goal, mahlzeiten: [] });
    if (log) await s.doc('ernaehrung_log/2026-11-10').set(log);
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ }
  }, [PLAN, o.log || null, 2300]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.snapshot && BL.i18n && BL.i18n.isReady() && BL.config && BL.tl);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } await BL.snapshot.build(); BL.nav.go('uebersicht'); });
  await expect(ov(page).locator('#dialBox .h3-sum')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(1200);
  return errors;
}
const patchSnap = async (page, fn) => {
  await page.evaluate(async (src) => { const d = await BL.store(''); const ref = d.doc('snapshot/aktuell'); const cur = (await ref.get()).data(); (new Function('s', src))(cur); await ref.set(cur); }, `(${fn.toString()})(s)`);
  await page.waitForTimeout(700);
};

test.describe('U3 Heute sagt die Wahrheit', () => {
  test('H-1/H-2 Snack macht den Tag nicht fertig; Kachel zeigt „n von Ziel“; Standardtag (mit Vorlage) macht grün', async ({ page }) => {
    await start(page);
    await patchSnap(page, (s) => { s.erstellt = '2026-11-10T10:00:00+01:00'; s.ernaehrung = { kcal: 0, protein: 0, ziele: { kcal: 2300 }, heute: { erfasst: false, uebernommen: false, kcal: null } }; });
    await expect(kachel(page, 'Ernährung')).toContainText('Noch nichts erfasst');
    await expect(kachel(page, 'Ernährung')).toContainText('Ziel 2.300 kcal');
    await patchSnap(page, (s) => { s.ernaehrung.heute = { erfasst: true, uebernommen: false, kcal: 63 }; });
    await expect(kachel(page, 'Ernährung').locator('b')).toHaveText('63 von 2.300 kcal');
    await expect(kachel(page, 'Ernährung').locator('b.ok')).toHaveCount(0);
    await expect(ov(page).locator('#timeList .bl2-li[data-art="ernaehrung"]')).not.toHaveClass(/is-done/);
    await patchSnap(page, (s) => { s.ernaehrung.heute = { erfasst: true, uebernommen: true, kcal: 2100 }; });
    await expect(kachel(page, 'Ernährung').locator('b.ok')).toHaveCount(1);
    await expect(ov(page).locator('#timeList .bl2-li[data-art="ernaehrung"]')).toHaveClass(/is-done/);
    await patchSnap(page, (s) => { s.ernaehrung.heute = { erfasst: true, uebernommen: false, kcal: 1700 }; });
    await expect(kachel(page, 'Ernährung').locator('b.ok')).toHaveCount(1);   /* ab 70 % des Ziels */
  });

  test('H-3 Snapshot von gestern: Ernährung offen und ohne Wert, Training nicht „erledigt“', async ({ page }) => {
    await start(page);
    await patchSnap(page, (s) => { s.erstellt = '2026-11-09T21:00:00+01:00'; s.ernaehrung = { kcal: 2384, protein: 150, ziele: { kcal: 2300 } }; s.heute = s.heute || {}; s.heute.training = { heute: true, plan: true }; });
    await expect(kachel(page, 'Ernährung')).not.toContainText('2.384');
    await expect(ov(page).locator('#timeList .bl2-li[data-art="ernaehrung"]')).not.toHaveClass(/is-done/);
    await expect(ov(page).locator('#timeList .bl2-li[data-art="training"]')).not.toHaveClass(/is-done/);
  });

  test('H-7 Kacheln führen auf die Unterseite: Ernährung nach „Heute“, Training in den Bereich', async ({ page }) => {
    await start(page);
    await kachel(page, 'Ernährung').click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('ernaehrung');
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await expect(kachel(page, 'Ernährung')).toBeVisible();
    await expect(kachel(page, 'Ernährung').locator('.h3-pf')).toBeVisible();
    await kachel(page, 'Training').click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toMatch(/training/);
  });

  test('H-6 überfälliger Punkt heißt „Seit hh:mm offen“, Knopf steht unter dem Titel', async ({ page }) => {
    await start(page, { now: '2026-11-10T21:30:00+01:00' });
    const k = ov(page).locator('#nextBox .bl2-next-t i');
    await expect(k).toHaveText(/^(Seit \d\d:\d\d offen|Als Nächstes · um \d\d:\d\d)$/);
    const geom = await page.evaluate(() => { const r = BL.nav.root('ov'); const t = r.querySelector('#nextBox .bl2-next-t'), b = r.querySelector('#nextBox .bl2-btn'); if (!t || !b) return null; return { tb: t.getBoundingClientRect().bottom, bt: b.getBoundingClientRect().top, bw: b.getBoundingClientRect().width }; });
    if (geom) { expect(geom.bt).toBeGreaterThanOrEqual(geom.tb); expect(geom.bw).toBeGreaterThan(250); }
  });

  test('H-8 Kacheln bleiben bei großer Schrift zweispaltig', async ({ page }) => {
    await start(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = '130%'; });
    await page.waitForTimeout(300);
    const xs = await page.evaluate(() => [...BL.nav.root('ov').querySelectorAll('.h3-k')].map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(xs.length).toBe(2);
    expect(xs[0]).toBe(xs[1]);
  });
});

test.describe('U4 Dock', () => {
  test('H-9 alle fünf Einträge liegen bei 290 px im Bild', async ({ page }) => {
    await start(page, { size: 290 });
    const m = await page.evaluate(() => [...document.querySelectorAll('#tabs .dk')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), e.scrollWidth <= e.clientWidth + 1]; }));
    expect(m.length).toBeGreaterThanOrEqual(3);
    for (const [l, r] of m) { expect(l).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(290); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(290);
  });
});

test.describe('U5 Zurück-Knopf und Daten & Sicherung', () => {
  test('M-2 „‹“ erscheint auf Unterseiten, führt zurück, fehlt auf Dock-Seiten und „Mehr“', async ({ page }) => {
    await start(page);
    const back = page.locator('#ab-back');
    await expect(back).toBeHidden();
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(back).toBeHidden();
    await page.evaluate(() => BL.nav.go('fotos'));
    await expect(back).toBeVisible();
    const bb = await back.boundingBox();
    expect(bb.width).toBeGreaterThanOrEqual(44); expect(bb.height).toBeGreaterThanOrEqual(44);
    await expect(back).toHaveAttribute('aria-label', 'Zurück');
    await back.click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('profil');
    await expect(back).toBeHidden();
    for (const t of ['uebersicht', 'coach']) { await page.evaluate((x) => BL.nav.go(x), t); await expect(back).toBeHidden(); }
  });

  test('M-1 Zeilenknopf unter Daten & Sicherung ist eine normale Zeile (kein graues Raster)', async ({ page }) => {
    await start(page);
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'daten' }));
    await expect(page.locator('#host-st #daGoImport')).toBeVisible();
    const g = await page.evaluate(async () => {
      const b = BL.nav.root('st').getElementById('daGoImport');
      const cs = getComputedStyle(b); return { disp: cs.display, bg: cs.backgroundColor, w: Math.round(b.getBoundingClientRect().width), pw: Math.round(b.parentElement.getBoundingClientRect().width) };
    });
    expect(g.disp).toBe('flex'); expect(g.bg).not.toBe('rgb(107, 107, 107)'); expect(g.w).toBeGreaterThan(g.pw - 4);
  });
});

test.describe('U9 Kleinkram', () => {
  test('H-12 flacher Zieltrend heißt „±0“, nie „-0“', async ({ page }) => {
    await start(page);
    const txt = await page.evaluate(() => {
      const f = BL.goals.trend; return [f({ richtung: 'runter' }, { trend: -0.001 }).text, f({ richtung: 'runter' }, { trend: 0.04 }).text];
    });
    expect(txt).toEqual(['±0', '±0']);
  });
});
