/* Paket 4 (Bedienung 23.11.2026): Ernährung › Heute nach dem ersten Schnell-Eintrag (PB-2), ein Name für die Vorlage (PB-8),
   Plan: Griff 44 px, Abbruch verwirft, Tastatur (DND-8, Z-2). Echte Touch-Ereignisse (CDP Input.dispatchTouchEvent) in mobiler Emulation.
   Feste Uhr 23.11.2026 08:30. Synthetische Daten. Bilder (nur mit P4_BILD=vorher|nachher): /mnt/project-files/bedienung-2311/p4-ernaehrung/ */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test.use({ isMobile: true, hasTouch: true, viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, colorScheme: 'dark',
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });

const NOW = '2026-11-23T08:30:00+01:00', ISO = '2026-11-23';
const BILD = process.env.P4_BILD || '', OUT = '/mnt/project-files/bedienung-2311/p4-ernaehrung/';
const FOODS = {
  haferflocken: { name: 'Haferflocken', kategorie: 'Getreide', portion: '100 g', kcal: 370, protein_g: 13, fett_g: 7, kh_g: 60, ballaststoffe_g: 10 },
  skyr: { name: 'Skyr', kategorie: 'Protein', portion: '150 g', kcal: 90, protein_g: 16, fett_g: 0.2, kh_g: 6, ballaststoffe_g: 0 },
  brot: { name: 'Vollkornbrot', kategorie: 'Getreide', portion: '1 Scheibe', kcal: 250, protein_g: 8, fett_g: 2, kh_g: 45, ballaststoffe_g: 7 },
  nuss: { name: 'Walnüsse', kategorie: 'Nüsse', portion: '30 g', kcal: 200, protein_g: 5, fett_g: 20, kh_g: 3, ballaststoffe_g: 2 },
  lachs: { name: 'Lachs', kategorie: 'Protein', portion: '150 g', kcal: 300, protein_g: 30, fett_g: 18, kh_g: 0, ballaststoffe_g: 0 }
};
const REF = { name: 'Standard', titel: 'Standard', version: 2, ziel_kcal: 2300, ziel_protein: 160, ziel_ballaststoffe: 35, mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', zeit: '07:30', items: [{ ref: 'skyr', f: 2 }, { ref: 'haferflocken', f: 1 }, { ref: 'nuss', f: 1 }] },
  { slot: 'mittag', name: 'Mittagessen', zeit: '12:30', items: [{ ref: 'lachs', f: 1 }, { ref: 'brot', f: 2 }] },
  { slot: 'abend', name: 'Abendessen', zeit: '19:00', items: [{ ref: 'brot', f: 2 }, { ref: 'skyr', f: 1 }] },
  { slot: 'snack_mittag', name: 'Snack', zeit: '15:30', items: [{ ref: 'nuss', f: 2 }] }] };
const er = (page) => page.locator('#host-er');
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const getLog = (page, id = ISO) => page.evaluate(async (i) => { const s = await BL.store(''); const d = await s.doc('ernaehrung_log/' + i).get(); return d.exists ? d.data() : null; }, id);
const bild = async (page, name) => { if (!BILD) return; fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: OUT + BILD + '-' + name + '.png' }); };

/* Schrift ×F wie in den Prüfläufen (Quelltext der Stile und Wurzelschrift) */
const SC = (f) => `(() => { const F=${f}; if(F===1) return;
  const fix = (css) => css.replace(/(font-size\\s*:\\s*)([\\d.]+)(px|rem)/g, (m,a,n,u)=>a+(+n*(u==='rem'?16:1)*F).toFixed(2)+'px')
    .replace(/(font\\s*:[^;}]*?)(\\b[\\d.]+)(px|rem)(\\s*\\/|\\s+[a-zA-Z"'])/g, (m,a,n,u,b)=>a+(+n*(u==='rem'?16:1)*F).toFixed(2)+'px'+b);
  const doStyle = (s) => { if (s.__fx) return; s.__fx=1; s.textContent = fix(s.textContent); };
  const walk = (root) => { root.querySelectorAll('style').forEach(doStyle); (root.adoptedStyleSheets||[]).forEach((sh)=>{ if(sh.__fx) return; sh.__fx=1; const t=[...sh.cssRules].map(r=>r.cssText).join('\\n'); sh.replaceSync(fix(t)); });
    root.querySelectorAll('[style*="font"]').forEach((e)=>{ if(e.__fx) return; e.__fx=1; e.setAttribute('style', fix(e.getAttribute('style'))); });
    root.querySelectorAll('*').forEach((e)=>{ if(e.shadowRoot) walk(e.shadowRoot); }); };
  walk(document); new MutationObserver(()=>walk(document)).observe(document,{subtree:true,childList:true});
  document.querySelectorAll('*').forEach((e)=>{ if(e.shadowRoot) new MutationObserver(()=>walk(e.shadowRoot)).observe(e.shadowRoot,{subtree:true,childList:true}); });
  document.documentElement.style.fontSize = (16*F)+'px';
})()`;

async function start(page, { log = null, F = 1 } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.autofill && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } await BL.autofill.load(); BL.autofill.quiet = true; });
  await page.evaluate(async ([f, r, l, iso]) => {
    const s = await BL.store('');
    for (const [id, d] of Object.entries(f)) await s.doc('lebensmittel/' + id).set(d);
    await s.doc('beispieltag/standard').set(r);
    await s.doc('beispieltag/blueprint').set({ ...r, name: 'blueprint', titel: 'blueprint', ziel_kcal: 2000, mahlzeiten: r.mahlzeiten.slice(0, 2) });
    if (l) await s.doc('ernaehrung_log/' + iso).set(l);
  }, [FOODS, REF, log, ISO]);
  await page.evaluate(SC(F));
  return errors;
}
/* so legt log_meal (Schnell, Coach) den Tag an: alle Mahlzeiten der Vorlage als ausgelassen, ein Extra, basis offen */
const SCHNELL = { datum: ISO, referenz: 'standard', referenz_version: 2, ausgelassen: ['fruehstueck', 'mittag', 'abend', 'snack_mittag'], extra: [{ ref: 'haferflocken', f: 1, label: '100 g' }],
  mahlzeiten: [], notiz: '', quelle: 'coach', erfasst: '2026-11-23T07:30:00.000Z', basis: 'offen', summe: { kcal: 370 } };
async function openHeute(page) {
  await go(page, 'ernaehrung');
  await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
  await page.waitForTimeout(400);
}

for (const F of [1, 1.6]) {
  const tag = 'f' + Math.round(F * 100);
  test.describe('Ernährung Paket 4 ' + tag, () => {
    test(`PB-2: Schnell-Eintrag um 08:30 → „Vorlage noch offen“, keine „ohne …“-Chips, Kachel „Wie … erfassen“ ergänzt, Rückgängig ${tag}`, async ({ page }) => {
      test.setTimeout(90000);
      const errors = await start(page, { log: SCHNELL, F });
      await openHeute(page);
      const card = er(page).locator('#hdToday');
      await expect(card.locator('.vl-chip.skip')).toHaveCount(0);
      await expect(card).not.toContainText('ohne ');
      const chip = card.locator('button.vl-chip.offen');
      await expect(chip).toHaveText('Vorlage noch offen');
      expect((await chip.boundingBox()).height).toBeGreaterThanOrEqual(43.5);
      const cta = card.locator('[data-act="ergaenzen"].bl2-btn, .bl2-btn[data-act="ergaenzen"]').first();
      await expect(cta).toContainText('Wie 2300 kcal erfassen');
      await expect(card.locator('[data-act="foods"]')).toContainText('Suchen');
      await expect(card.locator('[data-act="foods"]')).not.toContainText('Lebensmittel');
      await bild(page, 'heute-' + tag);
      await cta.tap();
      await expect.poll(async () => (await getLog(page)).mahlzeiten.length, { timeout: 8000 }).toBe(4);
      const nach = await getLog(page);
      expect(nach.basis).toBeUndefined();
      expect(nach.ausgelassen).toEqual([]);
      expect(nach.extra.map((e) => e.ref)).toEqual(['haferflocken']);
      await expect(card.locator('button.vl-chip.offen')).toHaveCount(0);
      /* Rückgängig stellt den Tag mit offener Vorlage her */
      await page.locator('#toasts .toast button', { hasText: 'Rückgängig' }).first().tap();
      await expect.poll(async () => (await getLog(page)).basis, { timeout: 8000 }).toBe('offen');
      const zurueck = await getLog(page);
      expect(zurueck.mahlzeiten).toEqual([]);
      expect(zurueck.ausgelassen).toEqual(SCHNELL.ausgelassen);
      expect(errors).toEqual([]);
    });

    test(`PB-2: Auswertung bleibt – ausgelassen und basis unverändert, solange nichts getippt wird ${tag}`, async ({ page }) => {
      const errors = await start(page, { log: SCHNELL, F });
      await openHeute(page);
      await page.waitForTimeout(500);
      const l = await getLog(page);
      expect(l.basis).toBe('offen'); expect(l.ausgelassen).toEqual(SCHNELL.ausgelassen);
      expect(errors).toEqual([]);
    });

    test(`PB-8: ein Name – Chips, Satz im Plan, Kachel ${tag}`, async ({ page }) => {
      const errors = await start(page, { F });
      await go(page, 'ernaehrung', { sub: 'plan' });
      await er(page).locator('#tagChips .chip').first().waitFor();
      await expect(er(page).locator('#tagChips .chip')).toHaveText(['blueprint', '2300 kcal']);
      await expect(er(page).locator('#tagHeading')).toHaveText(/^Vorlage Standardtag: [\d.]+ kcal \(Ziel 2\.300\)$/);
      await bild(page, 'plan-satz-' + tag);
      await openHeute(page).catch(() => {});
      await go(page, 'ernaehrung');
      await page.waitForTimeout(400);
      await expect(er(page).locator('#hdToday .hd-kopf .bl2-sm')).toHaveText(/^Vorlage Standardtag: [\d.]+ kcal \(Ziel 2\.300\)$/);
      await expect(er(page).locator('#hdToday [data-act="foods"]')).toContainText('Suchen');
      await bild(page, 'heute-leer-' + tag);
      expect(errors).toEqual([]);
    });
  });
}

/* ---- Plan: Ziehen per Finger ---- */
async function finger(page, from, to, { steps = 14, cancel = false, shot = null } = {}) {
  const c = await page.context().newCDPSession(page);
  const t = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, radiusX: 18, radiusY: 18, force: 1, id: 1 }] });
  await t('touchStart', from.x, from.y); await page.waitForTimeout(60);
  for (let i = 1; i <= steps; i++) { await t('touchMove', from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps); await page.waitForTimeout(16); }
  if (shot) await page.screenshot({ path: shot });
  await t(cancel ? 'touchCancel' : 'touchEnd'); await page.waitForTimeout(400); await c.detach();
}
const planNames = (page, slot) => er(page).locator(`.drop[data-slot="${slot}"] .it`).evaluateAll((els) => els.map((e) => e.querySelector('.grip').getAttribute('aria-label')));
const gripBox = (page, slot, i) => er(page).locator(`.drop[data-slot="${slot}"] .it`).nth(i).locator('.grip').evaluate((g) => {
  g.scrollIntoView({ block: 'center' }); const b = g.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }; });

for (const F of [1, 1.6]) {
  const tag = 'f' + Math.round(F * 100);
  test.describe('Plan Ziehen ' + tag, () => {
    test(`DND-8/Z-2: Griff ≥ 44 px, Ziehen in andere Mahlzeit, Abbruch (touchCancel) legt nichts ab ${tag}`, async ({ page }) => {
      test.setTimeout(90000);
      const errors = await start(page, { F });
      await page.setViewportSize({ width: 375, height: 1700 });   /* hoch genug, dass Frühstück und Mittagessen zugleich im Bild sind (Ablegen ohne Autoscroll) */
      await go(page, 'ernaehrung', { sub: 'plan' });
      await er(page).locator('.drop[data-slot="fruehstueck"] .it .grip').first().waitFor();
      await page.waitForTimeout(1500);
      const g = await gripBox(page, 'fruehstueck', 0);
      console.log(tag, 'Griff', Math.round(g.w), '×', Math.round(g.h));
      expect(g.w).toBeGreaterThanOrEqual(43.5); expect(g.h).toBeGreaterThanOrEqual(43.5);
      expect(await er(page).locator('.grip').first().evaluate((e) => e.tagName)).toBe('BUTTON');
      expect(await er(page).locator('.grip').first().evaluate((e) => getComputedStyle(e).touchAction)).toBe('none');
      await bild(page, 'plan-griff-' + tag);
      const vor = await planNames(page, 'fruehstueck'), vorM = await planNames(page, 'mittag');
      /* Abbruch: unverändert */
      const ziel = await er(page).locator('.drop[data-slot="mittag"]').evaluate((e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      const g2 = await gripBox(page, 'fruehstueck', 0);
      const ziel2 = await er(page).locator('.drop[data-slot="mittag"]').evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      await finger(page, g2, ziel2.y > 0 && ziel2.y < 1650 ? ziel2 : { x: g2.x, y: Math.min(1600, g2.y + 250) }, { cancel: true });
      expect(await planNames(page, 'fruehstueck')).toEqual(vor);
      expect(await planNames(page, 'mittag')).toEqual(vorM);
      await expect(er(page).locator('#tagUndoBtn')).toBeDisabled();
      /* Ablegen: das Lebensmittel wechselt die Mahlzeit, „Rückgängig“ ist da */
      await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
      const a = await gripBox(page, 'fruehstueck', 0);
      const zb = await er(page).locator('.drop[data-slot="mittag"]').boundingBox();
      console.log(tag, 'Ablegen-Ziel sichtbar:', zb.y > 0 && zb.y + zb.height < 1650, Math.round(zb.y), Math.round(zb.height));
      if (zb.y > 0 && zb.y + zb.height < 1650) {
        await finger(page, a, { x: a.x + 60, y: zb.y + zb.height - 6 }, { shot: BILD ? OUT + BILD + '-plan-ziehen-' + tag + '.png' : null });
        expect((await planNames(page, 'mittag')).length).toBe(vorM.length + 1);
        expect((await planNames(page, 'fruehstueck')).length).toBe(vor.length - 1);
        await expect(er(page).locator('#tagUndoBtn')).toBeEnabled();
        await er(page).locator('#tagUndoBtn').scrollIntoViewIfNeeded(); await page.waitForTimeout(900);
        await er(page).locator('#tagUndoBtn').tap();
        await expect.poll(() => planNames(page, 'fruehstueck')).toEqual(vor);
      }
      expect(errors).toEqual([]);
    });

    test(`DND-8: Griff per Tastatur ↑/↓, auch über die Mahlzeitengrenze ${tag}`, async ({ page }) => {
      const errors = await start(page, { F });
      await go(page, 'ernaehrung', { sub: 'plan' });
      await er(page).locator('.drop[data-slot="fruehstueck"] .it .grip').first().waitFor();
      const vor = await planNames(page, 'fruehstueck');
      const g = er(page).locator('.drop[data-slot="fruehstueck"] .it .grip').first();
      await g.focus(); await page.keyboard.press('ArrowDown');
      const nach = await planNames(page, 'fruehstueck');
      expect(nach[1]).toBe(vor[0]); expect(nach[0]).toBe(vor[1]);
      await expect(er(page).locator('.drop[data-slot="fruehstueck"] .it').nth(1).locator('.grip')).toBeFocused();
      await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
      expect((await planNames(page, 'fruehstueck')).length).toBe(vor.length - 1);
      expect((await planNames(page, 'mittag'))[0]).toBe(vor[0]);
      await page.keyboard.press('ArrowUp');
      expect((await planNames(page, 'fruehstueck')).length).toBe(vor.length);
      expect(errors).toEqual([]);
    });
  });
}
