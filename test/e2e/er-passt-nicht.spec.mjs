/* Ernährung: Marke „passt nicht“ zeigt den wirklichen Grund (Übernahme der Direkt-Änderung aus Artifact-Version 38).
   Vorschläge-Liste (.vx-nofit) und Nährstoff-Check (.fix .nofit-mark): Grund statt festem Text, title nennt alle Gründe,
   bei 320 px nichts abgeschnitten, Namen mit HTML werden als Text ausgegeben. Daten: synthetisches Beispiel + eigene Vorschläge. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ER = '#host-er';
const settle = (page, ms = 500) => page.waitForTimeout(ms);
const putDoc = (page, path, data) => page.evaluate(async ([p, d]) => { const s = await BL.store(''); await s.doc(p).set(d); }, [path, data]);
const setProfil = (page, doc) => page.evaluate(async (d) => { await BL.nutri.profil.save(d, { ziele: false }); }, doc);

async function openApp(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { localStorage.removeItem('bl.lang'); localStorage.removeItem('ernaehrung_activeTag'); localStorage.setItem('bl.lang', 'de'); } catch (e) { /* egal */ } });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config && BL.nutri);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
async function openEr(page) {
  await page.evaluate((t) => BL.nav.go(t), 'ernaehrung');
  await page.waitForSelector(`${ER} #hdToday`, { state: 'attached' });
  await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
  await settle(page, 600);
}
const noClip = (loc) => loc.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const LANG = 'Superlangerzusammengesetztervorschlagsnamenohnejedeleerstelleundohnejedentrennstrich';
const XSS = '<img src=x onerror="window.__xss=1">Skyr mit Hähnchen und sehr langem Namen und noch mehr Wörtern damit der Umbruch gebraucht wird';

test.describe('Ernährung: Marke „passt nicht“ zeigt den Grund', () => {
  test('Vorschläge-Liste: Grund statt festem Text, alle Gründe im title, 320 px ohne Abschneiden, Namen als Text', async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 320, height: 700 });
    const errors = await openApp(page);
    await putDoc(page, 'vorschlaege/pn_a', { typ: 'vorschlag', titel: XSS, tags: ['fleisch', 'tierisch', 'milch'], status: 'offen', luecke: 'Eisen', prioritaet: 1, grund: 'Test' });
    await putDoc(page, 'vorschlaege/pn_b', { typ: 'vorschlag', titel: 'Rote Linsen', tags: ['vegan'], status: 'offen', luecke: 'Eisen', prioritaet: 2, grund: 'Test' });
    await openEr(page);
    await setProfil(page, { form: 'vegan', allergene: ['milch'] });
    await page.evaluate(() => BL.nav.go('ernaehrung:vorschlaege'));
    await expect(page.locator(`${ER} #panel-vorschlaege`)).toBeVisible();
    const row = page.locator(`${ER} #vsList .vx[data-vsid="pn_a"]`);
    const mark = row.locator('.vx-nofit');
    await expect(mark).toHaveCount(1);
    const txt = (await mark.textContent()).trim();
    const title = await mark.getAttribute('title');
    expect(txt).not.toBe('Passt nicht zu deinem Profil');
    expect(title).not.toBe('Passt nicht zu deinem Profil');
    expect(txt, 'zweiter Grund als „+n“').toMatch(/ \+1$/);
    const reasons = title.split('; ');
    expect(reasons.length).toBe(2);
    expect(txt.startsWith(reasons[0])).toBe(true);
    expect(await noClip(mark), 'Marke nicht abgeschnitten').toBe(true);
    expect(await noClip(row.locator('.vx-t')), 'Titel nicht abgeschnitten').toBe(true);
    expect(await noHScroll(page), 'kein waagrechter Überlauf').toBe(true);
    // Name mit HTML: als Text, kein Element, kein Skript
    await expect(row.locator('.vx-t img')).toHaveCount(0);
    await expect(row.locator('.vx-t')).toContainText('<img src=x onerror=');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    await expect(page.locator(`${ER} #vsList .vx[data-vsid="pn_b"] .vx-nofit`)).toHaveCount(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Nährstoff-Check: .nofit-mark zeigt den Grund, title ebenso, 320 px ohne Abschneiden, Namen als Text', async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 320, height: 700 });
    const errors = await openApp(page);
    await putDoc(page, 'vorschlaege/pn_c', { typ: 'vorschlag', titel: XSS, tags: ['fleisch', 'tierisch', 'milch'], status: 'offen', luecke: 'Eisen', prioritaet: 1, grund: 'Test' });
    await putDoc(page, 'vorschlaege/pn_d', { typ: 'vorschlag', titel: LANG, tags: ['fleisch', 'tierisch', 'milch'], status: 'offen', luecke: 'Eisen', prioritaet: 2, grund: 'Test' });
    await openEr(page);
    await setProfil(page, { form: 'vegan', allergene: ['milch'] });
    await page.evaluate(() => BL.nav.go('ernaehrung'));
    await settle(page, 800);
    const fix = page.locator(`${ER} .nc .fix.nofit[data-vid="pn_c"]`);
    await expect(fix).toHaveCount(1);
    // Der Nährstoff-Check liegt in einem <details> (zu). Erst öffnen und prüfen, dass der Knopf sichtbar ist, sonst messen die Layout-Aussagen ein Rechteck von 0 x 0.
    const check = page.locator(`${ER} #hdCheck`);
    if (!(await check.evaluate((d) => d.open))) await check.locator('> summary').click();
    await expect(fix).toBeVisible();
    await fix.scrollIntoViewIfNeeded();
    const box = await fix.boundingBox();
    expect(box && box.width > 20 && box.height > 20, 'Knopf hat eine Größe').toBe(true);
    const mark = fix.locator('.nofit-mark');
    const txt = (await mark.textContent()).trim();
    const title = await fix.getAttribute('title');
    expect(txt).not.toBe('Passt nicht zu deinem Profil');
    expect(title).not.toBe('Passt nicht zu deinem Profil');
    expect(txt).toMatch(/ \+1$/);
    expect(title.split('; ').length).toBe(2);
    expect(txt.startsWith(title.split('; ')[0])).toBe(true);
    expect(await noClip(mark), 'Marke nicht abgeschnitten').toBe(true);
    // Der Knopf hat overflow: visible; scrollWidth/-Height weichen durch Polster um einige Pixel ab. Maßgeblich: nichts ragt aus dem Knopf, nichts ist verborgen.
    expect(await fix.evaluate((e) => {
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      return cs.overflow === 'visible' && [...e.children].every((c) => { const q = c.getBoundingClientRect(); return q.left >= r.left - 1 && q.right <= r.right + 1 && q.bottom <= r.bottom + 1; });
    }), 'Inhalt liegt im Knopf, nichts verborgen').toBe(true);
    expect(await noHScroll(page), 'kein waagrechter Überlauf').toBe(true);
    // Ein Name ohne Leerstelle muss im Knopf umbrechen (Regel overflow-wrap) und darf den Knopf nicht über den Bildschirm hinaus dehnen.
    const lang = page.locator(`${ER} .nc .fix.nofit[data-vid="pn_d"]`);
    await expect(lang).toBeVisible();
    await lang.scrollIntoViewIfNeeded();
    const lb = await lang.boundingBox();
    expect(lb.width, 'Knopf mit langem Namen passt in die Breite (320 px)').toBeLessThanOrEqual(320);
    expect(lb.x + lb.width, 'Knopf endet im Bild').toBeLessThanOrEqual(320);
    expect(await noHScroll(page), 'auch mit langem Namen kein waagrechter Überlauf').toBe(true);
    await expect(fix.locator('img')).toHaveCount(0);
    await expect(fix).toContainText('<img src=x onerror=');
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
  test('Heute: „Oder wie“-Knopf mit langem Namen hat oben und unten Polster (320 px, Trefferhöhe mindestens 44 px)', async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 320, height: 700 });
    const errors = await openApp(page);
    await openEr(page);
    const chips = page.locator(`${ER} .hd-alt .chip`);
    expect(await chips.count(), 'Beispieldatensatz hat Vorlagen zum Umschalten').toBeGreaterThan(0);
    const first = chips.first();
    await expect(first).toBeVisible();
    const messen = (txt) => first.evaluate((e, t) => {
      e.textContent = t;
      const b = e.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(e); const q = rg.getBoundingClientRect();
      return { h: b.height, oben: q.top - b.top, unten: b.bottom - q.bottom };
    }, txt);
    const kurz = await messen('Kurz');
    expect(kurz.h, 'kurzer Name: Trefferhöhe').toBeGreaterThanOrEqual(44);
    const lang = await messen('Hähnchenbrust mit Reis und Brokkoli und sehr langem Namen damit drei Zeilen entstehen und mehr');
    expect(lang.h, 'langer Name: mehr als 44 px hoch (mehrere Zeilen)').toBeGreaterThan(50);
    expect(lang.oben, 'Polster oben (Rand 1,5 px zählt nicht)').toBeGreaterThanOrEqual(5);
    expect(lang.unten, 'Polster unten').toBeGreaterThanOrEqual(5);
    expect(await noHScroll(page), 'kein waagrechter Überlauf').toBe(true);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});
