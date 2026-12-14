/* Hülle und Konfiguration 1.7 (docs/PLAN-1.7-MENUE.md Abschnitt 3, 4, 19; Paket A1): Dock-Auswahl in „Startseite & Dock“, Presets, Name „Supps & Meds“,
   Umlaute im Dock, Lupe in der App-Bar auf jedem Bildschirm (44 px, 320 px ohne Querscroll), eine Bereichs-Aktion, Migration einer gespeicherten
   Konfiguration (Fixture test/fixtures/config-ui-sample.json), Link „Startseite bearbeiten“, set_config mit dock.
   Bilder: test-results/a1/. Synthetische Daten bzw. leere Datenbank. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/a1');
fs.mkdirSync(OUT, { recursive: true });
const FIXTURE_CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/config-ui-sample.json'), 'utf8'));

const settle = (page, ms = 500) => page.waitForTimeout(ms);
async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  if (o.fixture) await loadFixture(page, { reload: false }); else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await page.waitForFunction(() => { const r = BL.nav.root('ov'); const s = r && r.getElementById('stand'); return s && s.textContent && !/lädt/.test(s.textContent); }, null, { timeout: 15000 });
  return errors;
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const dockLabels = (page) => page.locator('#tabs .dk').evaluateAll((els) => els.map((e) => e.querySelector('span').textContent.trim()));
const dockKeys = (page) => page.evaluate(() => BL.config.dockKeys());

test.describe('Dock-Auswahl (Schema 2)', () => {
  test('Standard: Heute · Training · Körper · Ernährung · Coach, Umlaute vollständig (Zeilenhöhe trägt die Punkte)', async ({ page }) => {
    const errors = await openApp(page);
    expect(await dockLabels(page)).toEqual(['Heute', 'Training', 'Körper', 'Ernährung', 'Coach']);
    expect(await page.locator('#tabs .dk').evaluateAll((els) => els.map((e) => e.getAttribute('data-tab')))).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach']);
    /* Messung: Der Kopf eines Großbuchstabens mit Punkten (Ä) liegt innerhalb der Zeilenbox des Etiketts (overflow:hidden würde sonst schneiden) */
    const m = await page.evaluate(() => {
      const out = [];
      /* D2: nur der aktive Platz zeigt sein Etikett; die übrigen haben es nur als Text für Screenreader (1 px, abgeschnitten) */
      document.querySelectorAll('#tabs .dk[aria-selected="true"] span').forEach((sp) => {
        const cs = getComputedStyle(sp), fs = parseFloat(cs.fontSize);
        const lh = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight);
        const c = document.createElement('canvas').getContext('2d'); c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const t = c.measureText('ÄÖÜ'), f = c.measureText('H');
        const fa = t.fontBoundingBoxAscent, fd = t.fontBoundingBoxDescent;
        const avail = (lh - (fa + fd)) / 2 + fa + parseFloat(cs.paddingTop);   /* Platz über der Grundlinie in der Zeilenbox */
        out.push({ text: sp.textContent, lh: +lh.toFixed(2), fs: +fs.toFixed(2), padTop: cs.paddingTop, need: +t.actualBoundingBoxAscent.toFixed(2), avail: +avail.toFixed(2), clip: sp.scrollHeight > sp.clientHeight });
      });
      return out;
    });
    for (const x of m) {
      expect(x.lh / x.fs, `Zeilenhöhe ${x.text}`).toBeGreaterThanOrEqual(1.2);
      expect(x.need, `Umlautpunkte passen in die Zeilenbox: ${JSON.stringify(x)}`).toBeLessThanOrEqual(x.avail + 0.01);
      expect(x.clip, `Etikett ${x.text} wird nicht beschnitten`).toBe(false);
    }
    await page.locator('#dock').screenshot({ path: path.join(OUT, 'dock-standard-375.png') });
    expect(errors).toEqual([]);
  });

  test('Einstellungen: Dock-Karte mit drei Plätzen, Reihenfolge, Entfernen, Ins Dock, Grenze von drei Bereichen', async ({ page }) => {
    const errors = await openApp(page, { fixture: true });
    await go(page, 'einstellungen', { sub: 'darstellung' }); await settle(page);
    const card = page.locator('#host-st [aria-labelledby="h-dock"]');
    await expect(card).toBeVisible();
    await expect(card.locator('#h-dock')).toHaveText('Dock');
    await expect(card.locator('#dockHint')).toContainText('Das Dock zeigt Heute, bis zu drei Bereiche deiner Wahl und den Coach.');
    const names = () => card.locator('[data-dockrow] .dlab').allInnerTexts();
    expect(await names()).toEqual(['Training', 'Körper', 'Ernährung']);
    /* drei Plätze belegt: „Ins Dock“ bleibt tippbar (fragt, welchen Platz es ersetzt), der Hinweis sagt das (PB-11) */
    await expect(card.locator('#dockNote')).toHaveText('Dock voll. „Ins Dock“ ersetzt einen Platz.');
    const addBtns = card.locator('[data-dockadd]');
    expect(await addBtns.count()).toBe(5);   /* Supps & Meds, Haut & Pflege, Blutwerte, Ziele, Protokolle (2.32.0) */
    for (const b of await addBtns.all()) await expect(b).toBeEnabled();
    await expect(card.locator('[data-dockadd="supplements"]')).toHaveAttribute('aria-label', 'Supps & Meds ins Dock');
    /* Tippflächen und Beschriftungen */
    for (const b of await card.locator('button').all()) {
      const r = await b.boundingBox(); expect(r.height, 'Höhe ' + await b.textContent()).toBeGreaterThanOrEqual(43.5); expect(r.width).toBeGreaterThanOrEqual(43.5);
      expect((await b.getAttribute('aria-label')) || (await b.textContent()).trim().length > 0).toBeTruthy();
    }
    await expect(card.locator('[data-dockup="koerper"]')).toHaveAttribute('aria-label', 'Körper im Dock nach oben');
    /* nach unten: Training rückt auf Platz 3, Fokus bleibt am Knopf */
    await card.locator('[data-dockdn="training"]').click();
    await expect.poll(names).toEqual(['Körper', 'Training', 'Ernährung']);
    expect(await dockKeys(page)).toEqual(['uebersicht', 'koerper', 'training', 'ernaehrung', 'coach']);
    expect(await dockLabels(page)).toEqual(['Heute', 'Körper', 'Training', 'Ernährung', 'Coach']);
    expect(await page.evaluate(() => BL.config.get().preset)).toBe('custom');
    /* Ernährung entfernen, Supps & Meds hinzufügen */
    await card.locator('[data-dockrm="ernaehrung"]').click();
    await expect.poll(names).toEqual(['Körper', 'Training']);
    await expect(card.locator('#dockNote')).toHaveText('');
    await expect(card.locator('[data-dockadd="ernaehrung"]')).toBeEnabled();
    await card.locator('[data-dockadd="supplements"]').click();
    await expect.poll(names).toEqual(['Körper', 'Training', 'Supps & Meds']);
    expect(await dockLabels(page)).toEqual(['Heute', 'Körper', 'Training', 'Supps', 'Coach']);
    await expect(page.locator('#tab-supplements')).toHaveAttribute('aria-label', 'Supps & Meds');
    /* Ziele ins Dock: ein freier Platz wird gebraucht (hier per Entfernen) */
    for (const b of await card.locator('[data-dockadd]').all()) await expect(b).toBeEnabled();
    await card.locator('[data-dockrm="training"]').click();
    await card.locator('[data-dockadd="ziele"]').click();
    expect(await dockKeys(page)).toEqual(['uebersicht', 'koerper', 'supplements', 'ziele', 'coach']);
    expect(await dockLabels(page)).toEqual(['Heute', 'Körper', 'Supps', 'Ziele', 'Coach']);
    /* Dock-Platz navigiert */
    await page.locator('#tab-supplements').click();
    await page.waitForFunction(() => BL.nav.current() === 'supplements');
    await expect(page.locator('#brand')).toContainText('Supps & Meds');
    await page.locator('#tab-ziele').click();
    await page.waitForFunction(() => BL.nav.current() === 'ziele');
    /* Auswahl überlebt Neuladen */
    await page.reload(); await page.waitForFunction(() => window.BL && BL.config && BL.nav);
    await page.evaluate(async () => { await BL.config.load(); });
    expect(await dockKeys(page)).toEqual(['uebersicht', 'koerper', 'supplements', 'ziele', 'coach']);
    expect(errors).toEqual([]);
  });

  test('Dock-Karte: Bilder (375 und 320 px), kein Querscroll, Liste der Module heißt „Module“ (seit Paket A, damit sie nicht wie die Seite „Bereiche“ heißt)', async ({ page }) => {
    for (const w of [375, 320]) {
      await openApp(page, { fixture: true, size: [w, 812] });
      await go(page, 'einstellungen', { sub: 'darstellung' }); await settle(page, 700);
      const sw = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: window.innerWidth }));
      expect(sw.s, 'Querscroll ' + w).toBeLessThanOrEqual(sw.i);
      await expect(page.locator('#host-st #h-mod')).toHaveText('Module');
      await page.locator('#host-st [aria-labelledby="h-dock"]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(OUT, `einstellungen-dock-${w}.png`) });
    }
  });

  test('Presets: Longevity legt Körper · Blutwerte · Supps & Meds ins Dock, Alles stellt es zurück', async ({ page }) => {
    await openApp(page, { fixture: true });
    await go(page, 'einstellungen', { sub: 'darstellung' }); await settle(page);
    await page.locator('#host-st [data-preset="longevity"]').click();
    await page.waitForFunction(() => BL.config.get().preset === 'longevity');
    expect(await dockLabels(page)).toEqual(['Heute', 'Körper', 'Blutwerte', 'Supps', 'Coach']);
    await expect(page.locator('#host-st [aria-labelledby="h-dock"] [data-dockrow] .dlab')).toHaveText(['Körper', 'Blutwerte', 'Supps & Meds']);
    await page.locator('#host-st [data-preset="alles"]').click();
    await page.waitForFunction(() => BL.config.get().preset === 'alles');
    expect(await dockLabels(page)).toEqual(['Heute', 'Training', 'Körper', 'Ernährung', 'Coach']);
  });

  test('Ein ausgeblendeter Bereich fällt aus dem Dock und kommt zurück, wenn er wieder sichtbar ist', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => BL.config.save({ dock: ['supplements', 'training', 'koerper'] }));
    expect(await dockLabels(page)).toEqual(['Heute', 'Supps', 'Training', 'Körper', 'Coach']);
    await page.evaluate(() => BL.config.save({ modules: { supplements: { visible: false } } }));
    expect(await dockLabels(page)).toEqual(['Heute', 'Training', 'Körper', 'Coach']);
    await page.evaluate(() => BL.config.save({ modules: { supplements: { visible: true } } }));
    expect(await dockLabels(page)).toEqual(['Heute', 'Supps', 'Training', 'Körper', 'Coach']);
  });

  test('Dock-Kurzname „Supps“ bei 320, 360 und 375 px: ohne Abschneiden, aria-label voll; eigenes Label hat Vorrang', async ({ page }) => {
    for (const w of [375, 360, 320]) {
      await openApp(page, { size: [w, 812] });
      await page.evaluate(() => BL.config.save({ dock: ['training', 'supplements', 'ernaehrung'] }));
      await settle(page, 300);
      await go(page, 'supplements');   /* D2: nur der aktive Platz zeigt das Etikett */
      await settle(page, 300);
      const r = await page.locator('#tab-supplements span').evaluate((sp) => ({ text: sp.textContent, sw: sp.scrollWidth, cw: sp.clientWidth, ell: getComputedStyle(sp).textOverflow }));
      expect(r.text, `Dock ${w}px`).toBe('Supps');
      expect(r.sw, `scrollWidth ${w}px`).toBeLessThanOrEqual(r.cw);
      await expect(page.locator('#tab-supplements')).toHaveAttribute('aria-label', 'Supps & Meds');
      await page.locator('#dock').screenshot({ path: path.join(OUT, `dock-supps-${w}.png`) });
    }
    await page.evaluate(() => BL.config.save({ modules: { supplements: { label: 'Mein Zeug' } } }));
    await settle(page, 300);
    await expect(page.locator('#tab-supplements span')).toHaveText('Mein Zeug');
    await expect(page.locator('#tab-supplements')).toHaveAttribute('aria-label', 'Mein Zeug');
  });

  test('Haut & Pflege im Dock bei 375, 360 und 320 px: „PFLEGE“ ungekürzt, aria-label voll, eigenes Label hat Vorrang, ausblenden nimmt es aus dem Dock', async ({ page }) => {
    for (const w of [375, 360, 320]) {
      await openApp(page, { size: [w, 812] });
      await page.evaluate(() => BL.config.save({ dock: ['training', 'pflege', 'ernaehrung'] }));
      await settle(page, 300);
      expect(await dockLabels(page)).toEqual(['Heute', 'Training', 'Pflege', 'Ernährung', 'Coach']);
      await go(page, 'pflege');   /* D2: nur der aktive Platz zeigt das Etikett */
      await settle(page, 300);
      const r = await page.locator('#tab-pflege span').evaluate((sp) => ({ text: sp.textContent, shown: sp.innerText, sw: sp.scrollWidth, cw: sp.clientWidth }));
      expect(r.text, `Dock ${w}px`).toBe('Pflege');
      expect(r.shown, `sichtbarer Text ${w}px`).toBe('Pflege');
      expect(r.sw, `scrollWidth ${w}px`).toBeLessThanOrEqual(r.cw);
      await expect(page.locator('#tab-pflege')).toHaveAttribute('aria-label', 'Haut & Pflege');
      const sw = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: window.innerWidth }));
      expect(sw.s, `Querscroll ${w}`).toBeLessThanOrEqual(sw.i);
      await page.locator('#dock').screenshot({ path: path.join(OUT, `dock-pflege-${w}.png`) });
    }
    /* Dock-Platz navigiert; Titel zeigt den vollen Namen */
    await page.locator('#tab-pflege').click();
    await page.waitForFunction(() => BL.nav.current() === 'pflege');
    await expect(page.locator('#brand')).toContainText('Haut & Pflege');
    await expect(page.locator('#tab-pflege')).toHaveAttribute('aria-selected', 'true');
    /* eigenes Label hat Vorrang und wird auch zum aria-label */
    await page.evaluate(() => BL.config.save({ modules: { pflege: { label: 'Mein Bad' } } }));
    await settle(page, 300);
    await expect(page.locator('#tab-pflege span')).toHaveText('Mein Bad');
    await expect(page.locator('#tab-pflege')).toHaveAttribute('aria-label', 'Mein Bad');
    await page.evaluate(() => BL.config.save({ modules: { pflege: { label: 'Haut & Pflege' } } }));
    await settle(page, 300);
    await expect(page.locator('#tab-pflege span')).toHaveText('Pflege');
    /* ausblenden: weg aus dem Dock, bleibt in cfg.dock */
    await page.evaluate(() => BL.config.save({ modules: { pflege: false } }));
    await settle(page, 300);
    expect(await dockLabels(page)).toEqual(['Heute', 'Training', 'Ernährung', 'Coach']);
    expect(await page.evaluate(() => BL.config.get().dock)).toEqual(['training', 'pflege', 'ernaehrung']);
    await expect(page.locator('#tab-pflege')).toHaveCount(0);
  });

  test('Haut & Pflege: Einstellungen listen den Bereich, Dock-Auswahl nimmt ihn auf, Umbenennen wirkt, Englisch „Skin & Care“ / „CARE“', async ({ page }) => {
    await openApp(page, { fixture: true });
    await go(page, 'einstellungen', { sub: 'darstellung' }); await settle(page);
    await expect(page.locator('#host-st [data-lab="pflege"]')).toHaveValue('Haut & Pflege');
    const card = page.locator('#host-st [aria-labelledby="h-dock"]');
    await card.locator('[data-dockrm="ernaehrung"]').click();
    await expect(card.locator('[data-dockadd="pflege"]')).toBeEnabled();
    await expect(card.locator('[data-dockadd="pflege"]')).toHaveAttribute('aria-label', 'Haut & Pflege ins Dock');
    await card.locator('[data-dockadd="pflege"]').click();
    expect(await dockKeys(page)).toEqual(['uebersicht', 'training', 'koerper', 'pflege', 'coach']);
    expect(await dockLabels(page)).toEqual(['Heute', 'Training', 'Körper', 'Pflege', 'Coach']);
    await page.evaluate(() => BL.config.save({ modules: { pflege: { label: 'Skin' } } }));
    await settle(page, 300);
    await expect(page.locator('#tab-pflege span')).toHaveText('Skin');
    /* zurück auf den Standardnamen, dann Englisch */
    await page.evaluate(() => BL.config.save({ modules: { pflege: { label: 'Haut & Pflege' } } }));
    await page.evaluate(() => { localStorage.setItem('bl.lang', 'en'); });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.config && BL.nav && BL.i18n);
    await page.evaluate(async () => { await BL.config.load(); });
    await page.waitForFunction(() => BL.i18n.isReady && BL.i18n.isReady());
    await settle(page, 400);
    await expect(page.locator('#tab-pflege span')).toHaveText('Care');
    await expect(page.locator('#tab-pflege')).toHaveAttribute('aria-label', 'Skin & Care');
  });
});

test.describe('Lupe in der App-Bar', () => {
  test('auf jedem Bildschirm: 44 × 44 px, Beschriftung „Suchen“, vor dem Mehr-Knopf, kein Querscroll bei 320/360/375, höchstens eine Bereichs-Aktion (mit Suche im Build)', async ({ page }) => {
    test.setTimeout(180000);
    for (const w of [375, 360, 320]) {
      await openApp(page, { fixture: true, size: [w, 812] });
      await page.evaluate(() => { BL.search = { open() {} }; BL.nav.renderBar(); });   /* mit Suche im Build gilt: höchstens eine Bereichs-Aktion */
      const toks = await page.evaluate(() => BL.nav.tokens().filter((t) => t.allowed).map((t) => t.token));
      expect(toks).toEqual(expect.arrayContaining(['uebersicht', 'training', 'koerper', 'ernaehrung', 'blutwerte', 'einstellungen', 'profil', 'coach', 'supplements', 'ziele']));
      for (const tok of toks) {
        if (tok === 'import' || tok === 'abruf' && false) continue;
        await go(page, tok); await settle(page, 350);
        const r = await page.evaluate(() => {
          const s = document.getElementById('ab-suche'), p = document.getElementById('ab-profil'), bk = document.getElementById('ab-back');
          if (!s) return null;
          if (bk && getComputedStyle(bk).display !== 'none' && !bk.hidden) return { sub: true, vis: getComputedStyle(s).display !== 'none' };   /* 2.37.0 (M-2): Unterseite mit „‹“, die Lupe weicht dort */
          const a = s.getBoundingClientRect(), b = p.getBoundingClientRect();
          return { w: a.width, h: a.height, label: s.getAttribute('aria-label'), vis: getComputedStyle(s).display !== 'none', before: a.right <= b.left + 0.5, hasIcon: !!s.querySelector('svg'),
            acts: document.querySelectorAll('#appbar-action button').length, sw: document.documentElement.scrollWidth, iw: window.innerWidth,
            h1: document.getElementById('brand').getBoundingClientRect().width, profilLabel: p.getAttribute('aria-label') };
        });
        expect(r, `Lupe in ${tok}`).not.toBeNull();
        if (r.sub) { expect(r.vis, `Lupe weicht dem Zurück-Knopf in ${tok}`).toBe(false); continue; }
        expect(r.vis, tok).toBe(true);
        expect(r.w, `Breite ${tok}`).toBeGreaterThanOrEqual(43.5); expect(r.h, `Höhe ${tok}`).toBeGreaterThanOrEqual(43.5);
        expect(r.label).toBe('Suchen'); expect(r.hasIcon).toBe(true); expect(r.before).toBe(true);
        expect(r.profilLabel).toBe('Mehr');
        expect(r.acts, `Bereichs-Aktionen in ${tok}`).toBeLessThanOrEqual(1);
        expect(r.sw, `Querscroll in ${tok} bei ${w}`).toBeLessThanOrEqual(r.iw);
        expect(r.h1, `Titel in ${tok} behält Platz`).toBeGreaterThanOrEqual(72);
      }
    }
  });

  test('Ohne Suche bleiben bis zu zwei Bereichs-Aktionen, mit Suche nur die erste; bei 320 px kein Querscroll (Blutwerte hat seit A2 nur noch „+“, darum zwei nachgestellte Aktionen)', async ({ page }) => {
    await openApp(page, { fixture: true, size: [320, 812] });
    await go(page, 'blutwerte'); await settle(page, 600);
    /* Im Build 1.7 ist BL.search immer da; der Zustand „ohne Suche“ wird hier nachgestellt */
    await page.evaluate(() => {
      const real = BL.ui.barState;
      BL.ui.barState = (p) => { const st = real(p); return p === 'bw' ? { actions: [st.actions[0], { icon: 'mehr', label: 'Mehr Aktionen', onTap() {} }], ctx: st.ctx } : st; };
      BL.search = undefined; BL.nav.renderBar();
    });
    const n = () => page.locator('#appbar-action button').count();
    expect(await n()).toBe(2);
    const sw = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, i: window.innerWidth }));
    expect(sw.s).toBeLessThanOrEqual(sw.i);
    await page.evaluate(() => { BL.search = { open() {} }; BL.nav.renderBar(); });
    expect(await n()).toBe(1);
  });

  test('Bilder der App-Bar bei 375 und 320 px (Heute, Körper, Blutwerte, Einstellungen, Mehr)', async ({ page }) => {
    test.setTimeout(120000);
    for (const w of [375, 320]) {
      await openApp(page, { fixture: true, size: [w, 812] });
      for (const tok of ['uebersicht', 'koerper', 'blutwerte', 'einstellungen', 'profil']) {
        await go(page, tok); await settle(page, 600);
        await page.locator('#appbar').screenshot({ path: path.join(OUT, `appbar-${tok}-${w}.png`) });
      }
    }
  });

  test('Klick ruft BL.search.open (falls vorhanden), „/“ ebenso, aber nicht in Eingabefeldern; ohne Suche passiert nichts', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { BL.search = undefined; });   /* Zustand „ohne Suche“ nachstellen (im Build ist BL.search immer da) */
    await page.locator('#ab-suche').click();   /* ohne BL.search: kein Fehler */
    await page.evaluate(() => { window.__opens = []; BL.search = { open: (o) => { window.__opens.push(o && o.opener ? o.opener.id : '-'); } }; });
    await page.locator('#ab-suche').click();
    await page.keyboard.press('/');
    expect(await page.evaluate(() => window.__opens)).toEqual(['ab-suche', 'ab-suche']);
    await go(page, 'einstellungen', { sub: 'profil' }); await settle(page);
    await page.evaluate(() => BL.nav.root('st').getElementById('pName').focus());
    await page.keyboard.type('a/b');
    expect(await page.evaluate(() => window.__opens.length)).toBe(2);
    expect(errors).toEqual([]);
  });

  test('Mehr-Knopf und Titel: „Mehr“, aria-current in Mehr', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('#ab-profil')).toHaveAttribute('aria-label', 'Mehr');
    await page.locator('#ab-profil').click();
    await page.waitForFunction(() => BL.nav.current() === 'profil');
    await expect(page.locator('#brand')).toContainText('Mehr');
    await expect(page.locator('#ab-profil')).toHaveAttribute('aria-current', 'page');
  });

  test('Englisch: Lupe „Search“, Mehr-Knopf „More“, Supps & Meds', async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem('bl.lang', 'en'); } catch (e) { /* egal */ } });
    await openApp(page);
    await page.evaluate(() => BL.config.save({ dock: ['training', 'supplements', 'ernaehrung'] }));
    await settle(page, 400);
    await expect(page.locator('#ab-suche')).toHaveAttribute('aria-label', 'Search');
    await expect(page.locator('#ab-profil')).toHaveAttribute('aria-label', 'More');
    await expect(page.locator('#tab-supplements span')).toHaveText('Supps');   /* Kurzname im Dock, volle Beschriftung am Knopf */
    await expect(page.locator('#tab-supplements')).toHaveAttribute('aria-label', 'Supps & Meds');
  });
});

test.describe('Migration und Werkzeuge', () => {
  test('Gespeicherte Konfiguration (Schema 1, Fixture Nutzer): Dock, Reihenfolge, Preset bleiben, Name wird „Supps & Meds“, Schema 2 wird gespeichert', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.backup);
    await page.evaluate(async (cfg) => {
      await BL.storeAdmin.clearAll(); await BL.backup.markStarted();
      const db = await BL.store(); await db.doc('config/ui').set(cfg);
      localStorage.removeItem('bl.config.cache');
    }, FIXTURE_CFG);
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.config && BL.nav && BL.nav.current());
    await page.waitForFunction(() => BL.config.get().version === 2);
    expect(await dockLabels(page)).toEqual(['Heute', 'Training', 'Körper', 'Ernährung', 'Coach']);
    const c = await page.evaluate(() => BL.config.get());
    expect(c.preset).toBe('alles'); expect(c.dock).toEqual(['training', 'koerper', 'ernaehrung']);
    /* ab 1.8 steht „Haut & Pflege“ direkt hinter Supps & Meds, alles dahinter rückt um einen Platz */
    for (const k of Object.keys(FIXTURE_CFG.modules).filter((k) => k !== 'roadmap')) { expect(c.modules[k].order, 'order ' + k).toBe(FIXTURE_CFG.modules[k].order + (FIXTURE_CFG.modules[k].order > FIXTURE_CFG.modules.supplements.order ? 1 : 0)); expect(c.modules[k].visible).toBe(FIXTURE_CFG.modules[k].visible); }
    expect(c.modules.pflege).toMatchObject({ visible: true, order: FIXTURE_CFG.modules.supplements.order + 1, label: 'Haut & Pflege' });
    expect(await dockKeys(page)).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach']);   /* Pflege liegt unter Mehr, nicht im Dock */
    expect(c.modules.supplements.label).toBe('Supps & Meds');
    /* Mehr-Liste und Bereichstitel nennen den neuen Namen */
    await go(page, 'supplements'); await settle(page, 400);
    await expect(page.locator('#brand')).toContainText('Supps & Meds');
    /* Einstellungen → Bereiche: Namensfeld zeigt den neuen Namen */
    await go(page, 'einstellungen', { sub: 'darstellung' }); await settle(page, 400);
    await expect(page.locator('#host-st [data-lab="supplements"]')).toHaveValue('Supps & Meds');
    /* eigener Name bleibt */
    await page.evaluate(() => BL.config.save({ modules: { supplements: { label: 'Mein Zeug' } } }));
    await page.reload(); await page.waitForFunction(() => window.BL && BL.config && BL.nav && BL.nav.current());
    await page.evaluate(async () => { await BL.config.load(); });
    expect(await page.evaluate(() => BL.config.get().modules.supplements.label)).toBe('Mein Zeug');
  });

  test('Heute: Link „Startseite bearbeiten“ öffnet Einstellungen → Darstellung (Dock-Karte)', async ({ page }) => {
    await openApp(page);
    const link = page.locator('#host-ov #ovEdit');
    await expect(link).toHaveText('Startseite bearbeiten');
    await link.evaluate((e) => { const d = e.closest('details'); if (d) d.open = true; });   /* D2: liegt im Abschnitt „Datenstand“ */
    const r = await link.boundingBox(); expect(r.height).toBeGreaterThanOrEqual(43.5);
    await link.scrollIntoViewIfNeeded(); await link.click();
    await page.waitForFunction(() => BL.nav.current() === 'einstellungen' && BL.nav.currentSub() === 'darstellung');
    await expect(page.locator('#host-st [aria-labelledby="h-dock"]')).toBeVisible();
  });

  test('Volles Dock (PB-11): „Ins Dock“ fragt „Welchen Platz ersetzen?“, zwei Tipps tauschen, Rückgängig stellt her; Suchtreffer „Dock“ springt auf die Dock-Karte', async ({ page }) => {
    const errors = await openApp(page, { fixture: true });
    await go(page, 'einstellungen', { sub: 'darstellung' }); await settle(page);
    const card = page.locator('#host-st [aria-labelledby="h-dock"]');
    const names = () => card.locator('[data-dockrow] .dlab').allInnerTexts();
    expect(await names()).toEqual(['Training', 'Körper', 'Ernährung']);
    await card.locator('[data-dockadd="supplements"]').click();                       /* Tipp 1 */
    const sheet = page.locator('.sheet', { hasText: 'Welchen Platz ersetzen?' });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-dockers]')).toHaveCount(3);
    for (const b of await sheet.locator('[data-dockers]').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(43.5);
    await sheet.locator('[data-dockers="1"]').click();                                /* Tipp 2: Körper */
    await expect.poll(names).toEqual(['Training', 'Supps & Meds', 'Ernährung']);
    expect(await dockKeys(page)).toEqual(['uebersicht', 'training', 'supplements', 'ernaehrung', 'coach']);
    const toast = page.locator('#toasts .toast', { hasText: 'Supps & Meds ersetzt Körper.' });
    await expect(toast).toBeVisible();
    await toast.locator('button', { hasText: 'Rückgängig' }).click();
    await expect.poll(names).toEqual(['Training', 'Körper', 'Ernährung']);
    expect(await dockKeys(page)).toEqual(['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach']);
    /* Schließen ohne Wahl ändert nichts */
    await card.locator('[data-dockadd="ziele"]').click();
    await page.locator('.sheet .sheet-x').click();
    expect(await names()).toEqual(['Training', 'Körper', 'Ernährung']);
    /* Suchtreffer „Dock“: Seite öffnet auf der Dock-Karte, nicht am Seitenanfang */
    await go(page, 'uebersicht'); await settle(page);
    await page.evaluate(() => BL.search.open('dock')); await settle(page, 700);
    await page.locator('#bl-search .bls-row').first().click();
    await page.waitForFunction(() => BL.nav.current() === 'einstellungen');
    await settle(page, 1200);
    const top = await card.evaluate((c) => c.getBoundingClientRect().top);
    expect(top, 'Dock-Karte oben im Bild').toBeLessThan(200);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
    expect(errors).toEqual([]);
  });

  test('set_config mit dock: Vorschlagskarte zeigt „dock: … → …“, Übernehmen setzt das Dock', async ({ page }) => {
    await openApp(page);
    const out = await page.evaluate(async () => {
      const tool = BL.tools.list().find((t) => t.name === 'set_config');
      const p = await tool.preview({ patch: { dock: ['supplements', 'ziele'] } });
      return { zeilen: p.zeilen || p.lines || null, raw: JSON.stringify(p).slice(0, 400) };
    });
    expect(JSON.stringify(out)).toMatch(/dock: \[\\"training\\",\\"koerper\\",\\"ernaehrung\\"\] → \[\\"supplements\\",\\"ziele\\"\]/);
    await page.evaluate(async () => { const tool = BL.tools.list().find((t) => t.name === 'set_config'); await tool.execute({ patch: { dock: ['supplements', 'ziele'] } }); });
    expect(await dockLabels(page)).toEqual(['Heute', 'Supps', 'Ziele', 'Coach']);
  });

  test('Token-Drift: alle Sprungziele aus dem Plan (Abschnitt 0) sind in BL.nav.tokens() vorhanden; Reiter der Kernbereiche für die Suche', async ({ page }) => {
    await openApp(page);
    const have = await page.evaluate(() => BL.nav.tokens().map((t) => t.token));
    for (const t of ['checkin', 'eeg', 'koerpermasse', 'longevity', 'report', 'experimente', 'baselinecheck', 'einrichtung', 'ernaehrungsprofil', 'cloud', 'abruf', 'import', 'einstellungen', 'coach', 'profil', 'supplements', 'ziele', 'blutwerte', 'fotos']) expect(have, 'Token ' + t).toContain(t);
    const subs = await page.evaluate(() => ({ k: BL.nav.subs('koerper'), t: BL.nav.subs('training'), e: BL.nav.subs('ernaehrung'), s: BL.nav.subs('supplements') }));
    expect(subs.k.map((x) => x.sub)).toEqual(['erholung', 'schlaf', 'masse', 'daten', 'zonen']);
    expect(subs.t.map((x) => x.sub)).toEqual(['train', 'hist', 'plan']);
    expect(subs.e.map((x) => x.sub)).toEqual(['heute', 'verlauf', 'plan', 'lebensmittel', 'einkaeufe', 'vorschlaege']);
    expect(subs.s.map((x) => x.sub)).toEqual(['heute', 'aktuell', 'verwalten', 'injektionen']);
    /* register nimmt group/subs/hub entgegen */
    const meta = await page.evaluate(() => { BL.nav.register({ pane: 'ov', token: 'testtoken', tab: 'profil', title: 'Test', group: 'bereiche', subs: [{ sub: 'a', label: 'A' }] }); return { m: BL.nav.meta('testtoken'), s: BL.nav.subs('testtoken') }; });
    expect(meta.m.group).toBe('bereiche'); expect(meta.s).toEqual([{ sub: 'a', label: 'A' }]);
  });
});
