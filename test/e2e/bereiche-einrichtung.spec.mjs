/* Paket A, Einrichtung (docs/PLAN-2.0-PAKET-A.md, E8, A-1, A-2, A-8): Karte „Was willst du nutzen?“ im Modul ob.
   Neue Einrichtung (leere Datenbank, Quelle erststart): nichts vorgewählt, Weiter erst mit Datenbereich, „Alles einschalten“, Sperre 1,5 s, Dock aus der Wahl,
   Schritte ausgeblendeter Bereiche gelten als nv (abgeleitet, nicht gespeichert). Bestehende Profile sehen die Karte nie. Feste Uhr 2026-11-01 12:00 (Berlin). */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-01T12:00:00+01:00';
const ready = (page) => page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.onboarding && BL.backup && BL.ui && BL.bereiche && BL.nav.current());

async function open(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  if (o.theme) await page.addInitScript((t) => { try { localStorage.setItem('bl.theme', t); } catch (e) { /* egal */ } }, o.theme);
  await page.goto('/index.html');
  await ready(page);
  await expect(page.locator('#host-ob .ob-card')).toBeVisible();
  return errors;
}
const ob = (page) => page.locator('#host-ob');
const card = (page, key) => ob(page).locator(`.ob-card${key ? `[data-card="${key}"]` : ''}:not(.out)`);
const act = (page, a) => ob(page).locator(`.ob-card:not(.out) [data-a="${a}"]`);
const doc = (page) => page.evaluate(async () => { const x = await (await BL.store()).doc('config/onboarding').get(); return x.exists ? JSON.parse(JSON.stringify(x.data())) : null; });
const cfg = (page) => page.evaluate(async () => { await BL.config.load(); return JSON.parse(JSON.stringify(BL.config.get())); });
const zuBereichen = async (page) => {
  await act(page, 'next').click();
  await expect(card(page, 'start')).toBeVisible();
  await act(page, 'neu').click();
  await expect(card(page, 'fokus')).toBeVisible();
};
const wahl = async (page, bs) => { for (const b of bs) await card(page).locator(`[data-b="${b}"]`).click(); };

test.describe('Einrichtung: Karte „Was willst du nutzen?“', () => {
  for (const theme of ['light', 'dark']) {
    test(`H-3: Rand des nicht gewählten Kreises mindestens 3 : 1 gegen die Kartenfläche (${theme})`, async ({ page }) => {
      const errors = await open(page, { theme });
      await zuBereichen(page);
      await page.waitForTimeout(600);
      const m = await card(page).locator('[data-a="tog"]').first().evaluate((el) => {
        const num = (c) => { const x = c.match(/[\d.]+/g).map(Number); return { r: x[0], g: x[1], b: x[2], a: x.length > 3 ? x[3] : 1 }; };
        const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
        const flaeche = (n) => { const st = []; for (let e = n; e; e = e.parentElement) st.push(num(getComputedStyle(e).backgroundColor)); let c = { r: 255, g: 255, b: 255, a: 1 }; for (let i = st.length - 1; i >= 0; i--) c = over(st[i], c); return c; };
        const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
        const k = el.querySelector('.ob-ck'), rand = over(num(getComputedStyle(k).borderTopColor), flaeche(el));
        const a = lum(rand), b = lum(flaeche(el));
        return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), an: el.getAttribute('aria-pressed') };
      });
      expect(m.an).toBe('false');
      console.log(`H-3 ${theme}: Rand ${m.ratio.toFixed(2)} : 1`);
      expect(m.ratio).toBeGreaterThanOrEqual(3);
      expect(errors).toEqual([]);
    });
  }

  test('jede Wahl hat links ein Symbol und rechts einen Kreis; gewählt = gefüllt mit Haken, Rand und Fläche in Akzent (nicht nur Farbe)', async ({ page }) => {
    const errors = await open(page);
    await zuBereichen(page);
    const opts = card(page).locator('[data-a="tog"]');
    await expect(opts).toHaveCount(4);
    await expect(opts.locator('.ob-ic svg')).toHaveCount(4);
    await expect(opts.locator('.ob-ck')).toHaveCount(4);
    const lies = () => opts.evaluateAll((els) => els.map((e) => { const k = e.querySelector('.ob-ck'), cs = getComputedStyle(k), os = getComputedStyle(e); return { an: e.getAttribute('aria-pressed'), haken: getComputedStyle(k).color !== 'rgba(0, 0, 0, 0)' && getComputedStyle(k).color !== 'transparent', kreis: cs.backgroundColor, rand: os.borderTopColor, flaeche: os.backgroundColor, w: cs.width, r: cs.borderTopLeftRadius }; }));
    const vor = await lies();
    expect(vor.every((x) => x.an === 'false')).toBe(true);
    await wahl(page, ['training']);
    await page.waitForTimeout(500);   /* Übergang 0,18 s */
    const nach = await lies();
    expect(nach[0].an).toBe('true');
    expect(nach[0].kreis).not.toBe(vor[0].kreis);
    expect(nach[0].rand).not.toBe(vor[0].rand);
    expect(nach[0].flaeche).not.toBe(vor[0].flaeche);
    expect(nach[1]).toMatchObject({ kreis: vor[1].kreis, rand: vor[1].rand, flaeche: vor[1].flaeche });
    expect(nach[0].haken).toBe(true);
    expect(vor[0].haken).toBe(false);   /* ungewählt: Haken unsichtbar (transparent) */
    expect(errors).toEqual([]);
  });

  test('erste Karte nach Datenschutz und Sicherungs-Frage, nichts vorgewählt, Weiter erst mit Datenbereich, Coach allein reicht nicht', async ({ page }) => {
    const errors = await open(page);
    await expect(card(page, 'priv')).toBeVisible();
    await zuBereichen(page);
    await expect(card(page).locator('.ob-h')).toHaveText('Was willst du nutzen?');
    await expect(card(page).locator('[data-a="tog"]')).toHaveCount(4);
    await expect(card(page).locator('[data-a="tog"][aria-pressed="true"]')).toHaveCount(0);
    await expect(act(page, 'next')).toBeDisabled();
    await expect(act(page, 'alle')).toHaveText('Alles einschalten');
    /* kein Fokus auf einer schreibenden Antwort: der Fokus liegt auf der Überschrift */
    expect(await page.evaluate(() => BL.nav.root('ob').activeElement && BL.nav.root('ob').activeElement.className)).toContain('ob-h');
    await wahl(page, ['coach']);
    await expect(act(page, 'next')).toBeDisabled();
    await expect(card(page)).toContainText('Der Coach allein reicht nicht.');
    await wahl(page, ['skin']);
    await expect(act(page, 'next')).toBeEnabled();
    await expect(act(page, 'next')).toHaveText('Weiter mit Haut und Coach');
    await wahl(page, ['skin']);   /* wieder ab */
    await expect(act(page, 'next')).toBeDisabled();
    expect((await cfg(page)).bereiche).toEqual({ training: true, health: true, skin: true, coach: true });   /* bis zum Weiter nichts geschrieben */
    expect(errors).toEqual([]);
  });

  test('nur Training: Bereiche und Dock gesetzt, Gesundheits-Schritte nv (abgeleitet), nächste Karte ist das Profil, im Dokument bleiben sie offen', async ({ page }) => {
    const errors = await open(page);
    await zuBereichen(page);
    await wahl(page, ['training']);
    await act(page, 'next').click();
    await expect(card(page, 'geb')).toBeVisible();
    const c = await cfg(page);
    expect(c.bereiche).toEqual({ training: true, health: false, skin: false, coach: false });
    expect(c.dock).toEqual(['training']);
    expect(c.preset).toBe('custom');   /* Teilwahl: „Eigene“ */
    const d = await doc(page);
    expect(d.schritte.fokus.status).toBe('erledigt');
    for (const k of ['ernaehrung', 'extras']) expect(d.schritte[k].status, k).toBe('offen');   /* A-2: nichts gespeichert (health ist im Web wegen fehlendem Plugin schon immer nv) */
    const eff = await page.evaluate(async () => { const doc = await BL.onboarding.load(); const e = BL.onboarding.effective(doc, await BL.onboarding.derive()); return { st: Object.fromEntries(Object.entries(e.schritte).map(([k, v]) => [k, v.status])), p: BL.onboarding.progress(doc, await BL.onboarding.derive()) }; });
    expect(eff.st.health).toBe('nv'); expect(eff.st.ernaehrung).toBe('nv'); expect(eff.st.extras).toBe('nv');
    expect(eff.st.training).toBe('offen'); expect(eff.st.profil).toBe('offen');
    /* die Mehr-Zeile Einrichtung bleibt (der Baseline-Check ist ohne Gesundheit ausgeblendet) */
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(page.locator('#host-pr [data-goto="einrichtung"]')).toBeVisible({ timeout: 10000 });
    expect(errors).toEqual([]);
  });

  test('nur Haut: Training, Gesundheit, Profil, Ernährung, Extras sind nv, die Einrichtung endet auf der Fertig-Karte; Dock zeigt Pflege', async ({ page }) => {
    const errors = await open(page);
    await zuBereichen(page);
    await wahl(page, ['skin']);
    await act(page, 'next').click();
    await expect(card(page, 'fertig')).toBeVisible();
    const c = await cfg(page);
    expect(c.bereiche).toEqual({ training: false, health: false, skin: true, coach: false });
    expect(c.dock).toEqual(['pflege']);
    const d = await doc(page);
    expect(d.status).toBe('fertig');
    /* Fertig-Karte nennt keine ausgeblendeten Bereiche */
    await expect(card(page, 'fertig')).not.toContainText('Plan');
    expect(errors).toEqual([]);
  });

  test('„Alles einschalten“: alle vier an, Dock wie in 2.4.0, erst Gesundheit; 1,5 s Sperre: zweiter Tipp und Enter auf der nächsten Karte zählen nicht', async ({ page }) => {
    const errors = await open(page);
    await zuBereichen(page);
    await act(page, 'alle').click();
    await expect(card(page, 'health')).toBeVisible();
    /* sofort nach dem Wechsel: Enter und Tipp auf dem Knopf der neuen Karte sind gesperrt */
    await page.keyboard.press('Enter');
    await act(page, 'next').click({ force: true });
    await page.waitForTimeout(300);
    await expect(card(page, 'health')).toBeVisible();   /* beide Eingaben wurden ignoriert */
    await page.waitForTimeout(1500);
    await page.keyboard.press('Enter');
    await expect(card(page, 'geb')).toBeVisible();
    const c = await cfg(page);
    expect(c.bereiche).toEqual({ training: true, health: true, skin: true, coach: true });
    expect(c.dock).toEqual(['training', 'koerper', 'ernaehrung']);
    /* V-4: die Karte schreibt kein Dock, die Voreinstellung bleibt die Standard-Voreinstellung (Schlüssel „alles“, in der App „Alles“), nicht „Eigene“ */
    expect(c.preset).toBe('alles');
    expect(c.dock).toEqual(await page.evaluate(() => BL.config.dockDefault.slice()));
    await expect.poll(() => page.evaluate(() => BL.config.get().preset)).toBe('alles');
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'darstellung' }));
    const pre = page.locator('#host-st [data-preset="alles"]');
    await expect(pre).toHaveAttribute('aria-pressed', 'true', { timeout: 10000 });
    await expect(pre).toHaveText('Alles');   /* so heißt die Standard-Voreinstellung in der App */
    await expect(page.locator('#host-st [data-preset][aria-pressed="true"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('alle vier einzeln gewählt: wie „Alles einschalten“, Dock und Voreinstellung bleiben Standard', async ({ page }) => {
    const errors = await open(page);
    await zuBereichen(page);
    await wahl(page, ['training', 'health', 'skin', 'coach']);
    await act(page, 'next').click();
    await expect(card(page, 'health')).toBeVisible();
    const c = await cfg(page);
    expect(c.bereiche).toEqual({ training: true, health: true, skin: true, coach: true });
    expect(c.preset).toBe('alles');
    expect(c.dock).toEqual(['training', 'koerper', 'ernaehrung']);
    expect(errors).toEqual([]);
  });

  test('zwei Tipps in Folge auf Weiter: ein Wechsel, ein Schreibvorgang', async ({ page }) => {
    const errors = await open(page);
    await zuBereichen(page);
    await wahl(page, ['training', 'health']);
    await page.evaluate(() => { window.__n = 0; const o = BL.bereiche.setzeAlle; BL.bereiche.setzeAlle = async (x) => { window.__n++; return o(x); }; });
    const b = act(page, 'next');
    await b.dblclick();
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.__n)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Bereich später einschalten: seine Schritte sind wieder offen, im Dokument hat sich nichts geändert', async ({ page }) => {
    const errors = await open(page);
    await zuBereichen(page);
    await wahl(page, ['skin']);
    await act(page, 'next').click();
    await expect(card(page, 'fertig')).toBeVisible();
    const vorher = await doc(page);
    const nv = () => page.evaluate(async () => { const d = await BL.onboarding.load(); const e = BL.onboarding.effective(d, await BL.onboarding.derive()); return Object.entries(e.schritte).filter(([, v]) => v.status === 'nv').map(([k]) => k).sort(); });
    expect(await nv()).toEqual(['ernaehrung', 'extras', 'health', 'profil', 'training']);
    await page.evaluate(() => BL.bereiche.setze('training', true));
    expect(await nv()).toEqual(['ernaehrung', 'extras', 'health']);
    await page.evaluate(() => BL.bereiche.setze('health', true));
    expect(await nv()).toEqual(['health']);   /* health bleibt nv: Web ohne Plugin, unabhängig vom Bereich */
    expect((await page.evaluate(async () => { const d = await BL.onboarding.load(); return BL.onboarding.progress(d, await BL.onboarding.derive()).next; }))).toBe('profil');
    const nachher = await doc(page);
    expect(nachher.schritte).toEqual(vorher.schritte);
    expect(errors).toEqual([]);
  });

  for (const [size, theme] of [[320, 'dark'], [375, 'light'], [320, 'light'], [375, 'dark']]) {
    test(`${size} px, ${theme}: Karte ohne Überlauf, Trefferflächen mindestens 44 px`, async ({ page }) => {
      await open(page, { size, theme });
      await zuBereichen(page);
      await page.waitForTimeout(1000);
      const m = await page.evaluate(() => {
        const de = document.documentElement, r = BL.nav.root('ob');
        return { over: de.scrollWidth > de.clientWidth + 1, boxes: [...r.querySelectorAll('.ob-card:not(.out) button')].map((b) => { const x = b.getBoundingClientRect(); return [b.getAttribute('data-a'), Math.round(x.height)]; }) };
      });
      expect(m.over).toBe(false);
      for (const [a, h] of m.boxes) if (a !== 'alle') expect(h, a).toBeGreaterThanOrEqual(44);
    });
  }
});

test.describe('Einrichtung: bestehende Profile', () => {
  test('Update-Profil mit Beispieldaten: die Karte erscheint nie, Schritt fokus ist erledigt, Bereiche bleiben alle an', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto('/index.html');
    await ready(page);
    await loadFixture(page, { reload: false });
    await page.evaluate(async () => { await BL.backup.markStarted(); BL.LS.set('bl.onb.privacyOk', new Date().toISOString()); await BL.onboarding.start({ quelle: 'update' }); });
    await page.evaluate(() => BL.nav.go('einrichtung'));
    await expect(card(page)).toBeVisible();
    await page.waitForTimeout(800);
    await expect(card(page, 'fokus')).toHaveCount(0);
    expect((await doc(page)).schritte.fokus.status).toBe('erledigt');
    expect((await cfg(page)).bereiche).toEqual({ training: true, health: true, skin: true, coach: true });
    expect(errors).toEqual([]);
  });

  test('altes, halb eingerichtetes Profil (Quelle erststart, kein Erststart mehr): Schritt fokus zeigt die Karte mit dem aktuellen Stand vorgewählt', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto('/index.html');
    await ready(page);
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); await BL.backup.markStarted(); BL.LS.set('bl.onb.privacyOk', new Date().toISOString()); await BL.onboarding.start({ quelle: 'erststart' }); await BL.bereiche.setze('coach', false); });
    expect(await page.evaluate(() => BL.firstRun)).toBe(false);
    await page.evaluate(() => BL.nav.go('einrichtung', { step: 'fokus' }));
    await expect(card(page, 'fokus')).toBeVisible();
    await expect(card(page).locator('[data-b="training"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(card(page).locator('[data-b="coach"]')).toHaveAttribute('aria-pressed', 'false');
    await act(page, 'next').click();
    await expect(card(page, 'fokus')).toHaveCount(0);
    const c = await cfg(page);
    expect(c.bereiche).toEqual({ training: true, health: true, skin: true, coach: false });
    expect(errors).toEqual([]);
  });
});
