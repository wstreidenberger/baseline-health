/* Design 2.0, Stufe D1 (docs/PLAN-2.0-DESIGN-D1.md): Thema-Umschaltung ohne Aufblitzen und über Neustart hinweg, Einstellung Darstellung -> Thema,
   Musterseite lädt (beide Themen, alle sechzehn Bauteile, kein Querscroll bei 320 und 375), Tagesuhr rechnet die Winkel richtig (00:00, 06:00, 22:27 bis 05:35 über Mitternacht),
   Marken sind per Tastatur erreichbar und mindestens 44 px groß. Synthetische Daten (Beispiel-Export). */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const settle = (page, ms = 500) => page.waitForTimeout(ms);

async function openApp(page, { size = [375, 812] } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.setViewportSize({ width: size[0], height: size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.theme);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await settle(page, 700);
  return errors;
}
const go = (page, tok) => page.evaluate((t) => BL.nav.go(t), tok);
const theme = (page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
const rgb = (page, expr) => page.evaluate((e) => getComputedStyle(document.body).getPropertyValue(e).trim() || getComputedStyle(document.body).backgroundColor, expr);

test.describe('Thema (Design 2.0)', () => {
  test('Vorgabe Dunkel: data-theme, Grundfarbe, color-scheme, kein Punktraster', async ({ page }) => {
    await openApp(page);
    expect(await theme(page)).toBe('dark');
    const v = await page.evaluate(() => {
      const cs = getComputedStyle(document.body), root = getComputedStyle(document.documentElement);
      return { bg: cs.backgroundColor, img: cs.backgroundImage, scheme: root.colorScheme, gr: root.getPropertyValue('--gr').trim(), font: cs.fontFamily };
    });
    expect(v.gr).toBe('#0B0C14');
    expect(v.bg).toBe('rgb(11, 12, 20)');
    expect(v.img).toBe('none');
    expect(v.scheme).toBe('dark');
    expect(v.font).toMatch(/Instrument Sans/);
  });

  test('Einstellungen: Darstellung -> Thema (Dunkel, Hell als Vorschau, System) wirkt sofort und bleibt nach Neustart', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'einstellungen');
    await settle(page, 700);
    await page.locator('#host-st [data-page="darstellung"]').click();
    const rows = page.locator('#host-st #themeList [data-theme-mode]');
    await expect(rows).toHaveCount(3);
    await expect(page.locator('#host-st #themeList [data-theme-mode="dark"]')).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('#host-st #themeList [data-theme-mode="light"]')).toContainText(/Vorschau/);
    await page.locator('#host-st #themeList [data-theme-mode="light"]').click();
    await expect.poll(() => theme(page)).toBe('light');
    expect(await page.evaluate(() => localStorage.getItem('bl.theme'))).toBe('light');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(233, 236, 242)');
    await expect(page.locator('#host-st #themeList [data-theme-mode="light"]')).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => page.evaluate(() => BL.config.get().theme)).toBe('light');
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.theme);
    expect(await theme(page)).toBe('light');
    /* zurück auf Dunkel und System */
    await go(page, 'einstellungen'); await settle(page, 700);
    await page.locator('#host-st [data-page="darstellung"]').click();
    await page.locator('#host-st #themeList [data-theme-mode="dark"]').click();
    await expect.poll(() => theme(page)).toBe('dark');
    await page.locator('#host-st #themeList [data-theme-mode="system"]').click();
    expect(await page.evaluate(() => localStorage.getItem('bl.theme'))).toBe('system');
    expect(errors, 'Seiten- und Konsolenfehler').toEqual([]);
  });

  test('System folgt dem Gerät (prefers-color-scheme), auch während die App läuft', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await openApp(page);
    await page.evaluate(() => BL.theme.set('system'));
    expect(await theme(page)).toBe('light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => theme(page)).toBe('dark');
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.theme);
    expect(await theme(page)).toBe('dark');
  });

  test('Kein Aufblitzen: data-theme steht vor dem ersten Zeichnen, nie das falsche Thema dazwischen', async ({ page }) => {
    await page.addInitScript(() => {
      try { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('bl.theme', 'light'); } } catch (e) { /* egal */ }
      window.__themeLog = [];
      /* am document beobachten: das Wurzelelement existiert beim Start des Init-Skripts noch nicht */
      new MutationObserver((list) => list.forEach((m) => window.__themeLog.push(m.target.getAttribute('data-theme')))).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-theme'] });
      const frames = []; window.__frames = frames;
      const tick = () => { if (document.documentElement) frames.push(document.documentElement.getAttribute('data-theme')); if (frames.length < 12) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.theme && window.__frames.length >= 6);
    const log = await page.evaluate(() => ({ log: window.__themeLog, frames: window.__frames }));
    expect(log.log.length).toBeGreaterThan(0);
    expect(new Set(log.log)).toEqual(new Set(['light']));
    expect(new Set(log.frames)).toEqual(new Set(['light']));
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(233, 236, 242)');
  });

  test('Die Wahl ist geräteweit (bl.theme) und überlebt das Zurücksetzen der Konfiguration', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => BL.theme.set('light'));
    await page.evaluate(() => BL.config.reset());
    expect(await page.evaluate(() => BL.config.get().theme)).toBe('light');
    expect(await theme(page)).toBe('light');
  });
});

test.describe('Musterseite „Design-Muster“', () => {
  for (const w of [320, 375]) {
    test(`lädt in beiden Themen, zeigt alle sechzehn Bauteile, kein Querscroll, keine Fehler (${w} px)`, async ({ page }) => {
      const errors = await openApp(page, { size: [w, 812] });
      await go(page, 'design-muster');
      await page.waitForFunction(() => BL.nav.current() === 'design-muster');
      await settle(page, 900);
      expect(await page.evaluate(() => document.querySelector('.appbar h1').textContent.trim())).toBe('Design-Muster');
      const panels = page.locator('#host-dm .dm-th');
      await expect(panels).toHaveCount(2);
      for (const th of ['dark', 'light']) {
        const p = page.locator(`#host-dm .dm-th[data-th="${th}"]`);
        for (const sel of ['.bl2-dial .bl2-mark', '.bl2-dial.is-old', '.bl2-next', '.bl2-li', '.bl2-cmp', '.bl2-hint', '.bl2-tabs', '.bl2-dock', '.bl2-btn.main', '.bl2-btn.side', '.bl2-btn.big', '.bl2-act', '.bl2-rings', '.bl2-fold', '.bl2-old', '.bl2-rng', '.bl2-chart .bl2-avgl', '.bl2-chart .bar.is-last', '.bl2-week .bl2-wd.is-heute', '.bl2-rt .bl2-rt-arc']) {
          expect(await p.locator(sel).count(), `${th}: ${sel}`).toBeGreaterThan(0);
        }
      }
      /* die beiden Flächen tragen wirklich verschiedene Farben */
      const cols = await page.evaluate(() => ['dark', 'light'].map((t) => getComputedStyle(BL.nav.root('dm').querySelector(`.dm-th[data-th="${t}"]`)).backgroundColor));
      expect(cols).toEqual(['rgb(11, 12, 20)', 'rgb(233, 236, 242)']);
      const sw = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      expect(sw.sw, 'Querscroll').toBeLessThanOrEqual(sw.iw);
      /* kein Text läuft aus seinem Kasten (Dock-Name, Kacheln, Knöpfe) */
      const clipped = await page.evaluate(() => {
        const out = [];
        BL.nav.root('dm').querySelectorAll('.bl2-dk span,.bl2-act span,.bl2-btn,.bl2-tab,.bl2-hint span,.bl2-li b,.bl2-next b').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) out.push(e.className + ' ' + e.textContent.trim().slice(0, 24)); });
        return out;
      });
      expect(clipped, 'abgeschnittene Texte').toEqual([]);
      expect(errors, 'Seiten- und Konsolenfehler').toEqual([]);
    });
  }

  test('erreichbar über Einstellungen -> Über Baseline und über die Suche, nicht in „Mehr“, nicht im Dock', async ({ page }) => {
    await openApp(page);
    await go(page, 'einstellungen'); await settle(page, 700);
    await page.locator('#host-st [data-page="ueber"]').click();
    await page.locator('#host-st #abMuster').click();
    await page.waitForFunction(() => BL.nav.current() === 'design-muster');
    expect(await page.locator('#host-dm .dm-th').count()).toBe(2);
    await go(page, 'uebersicht'); await settle(page, 500);
    await page.evaluate(() => BL.search.open());
    await page.locator('#bl-search .bls-in').fill('Design-Muster');
    await settle(page, 400);
    await expect(page.locator('#bl-search .bls-row').first()).toContainText('Design-Muster');
    await page.locator('#bl-search .bls-row').first().click();
    await page.waitForFunction(() => BL.nav.current() === 'design-muster');
    /* nicht in „Mehr“, nicht im Dock */
    await go(page, 'profil'); await settle(page, 900);
    expect(await page.locator('#host-pr').getByText('Design-Muster').count()).toBe(0);
    expect(await page.evaluate(() => BL.nav.dockKeys().join(','))).not.toMatch(/design/);
    expect(await page.locator('#dock button, #dock [role=tab]').filter({ hasText: 'Design' }).count()).toBe(0);
  });

  test('Reiter-Pillen und Marken der Musterseite reagieren', async ({ page }) => {
    await openApp(page);
    await go(page, 'design-muster'); await settle(page, 900);
    const p = page.locator('#host-dm .dm-th[data-th="dark"]');
    await p.locator('.bl2-tab', { hasText: 'Maße' }).click();
    await expect(p.locator('.bl2-tab[aria-pressed="true"]')).toHaveText('Maße');
    await p.locator('.bl2-dial .bl2-mark').first().click();
    await expect(page.locator('#toasts .toast').last()).toContainText('Uhr');
    await p.locator('.bl2-fold').first().locator('summary').click();
    expect(await p.locator('.bl2-fold').first().evaluate((d) => d.open)).toBe(true);
  });
});

test.describe('Tagesuhr (BL.ui.dial)', () => {
  /* die Uhr wird im Shadow-Root der Musterseite gezeichnet, weil nur dort die Bauteil-CSS gilt */
  async function mount(page, opts) {
    await go(page, 'design-muster'); await settle(page, 800);
    return page.evaluate((o) => {
      const r = BL.nav.root('dm'), box = document.createElement('div');
      box.id = 'probe'; box.style.cssText = 'width:300px;margin:0 auto';
      const el = BL.ui.dial(Object.assign({}, o, { onMark: (m) => { window.__marked = (window.__marked || []).concat([m.name]); } }));
      box.appendChild(el); r.querySelector('.wrap').prepend(box);
      return true;
    }, opts);
  }

  test('Winkel im SVG und in der Lage der Marken: 00:00 oben, 06:00 rechts, 12:00 unten, 18:00 links', async ({ page }) => {
    await openApp(page);
    await mount(page, { marken: [{ zeit: '00:00', name: 'A' }, { zeit: '06:00', name: 'B' }, { zeit: '12:00', name: 'C' }, { zeit: '18:00', name: 'D' }] });
    const pos = await page.evaluate(() => {
      const box = BL.nav.root('dm').querySelector('#probe .bl2-dial').getBoundingClientRect();
      return [...BL.nav.root('dm').querySelectorAll('#probe .bl2-mark')].map((b) => {
        const r = b.getBoundingClientRect();
        return { n: b.getAttribute('aria-label'), x: Math.round(((r.left + r.width / 2 - box.left) / box.width) * 1000) / 10, y: Math.round(((r.top + r.height / 2 - box.top) / box.height) * 1000) / 10 };
      });
    });
    const by = Object.fromEntries(pos.map((p) => [p.n.split(', ')[1], p]));
    expect(by.A.x).toBeCloseTo(50, 0); expect(by.A.y).toBeCloseTo(11.3, 0);     /* 00:00: oben */
    expect(by.B.x).toBeCloseTo(88.7, 0); expect(by.B.y).toBeCloseTo(50, 0);     /* 06:00: rechts */
    expect(by.C.x).toBeCloseTo(50, 0); expect(by.C.y).toBeCloseTo(88.7, 0);     /* 12:00: unten */
    expect(by.D.x).toBeCloseTo(11.3, 0); expect(by.D.y).toBeCloseTo(50, 0);     /* 18:00: links */
  });

  test('Bogen 22:27 bis 05:35 läuft über Mitternacht: Anfang und Ende laut SVG-Geometrie, Länge 224,1', async ({ page }) => {
    await openApp(page);
    await mount(page, { boegen: [{ von: '22:27', bis: '05:35', art: 'schlaf', name: 'Schlaf' }], jetzt: '11:00' });
    const g = await page.evaluate(() => {
      const p = BL.nav.root('dm').querySelector('#probe path.bl2-arc'), len = p.getTotalLength(), a = p.getPointAtLength(0), b = p.getPointAtLength(len);
      const M = BL.dialMath;
      return { len, a: [a.x, a.y], b: [b.x, b.y], pa: M.point('22:27', 120), pb: M.point('05:35', 120), svg: BL.nav.root('dm').querySelector('#probe svg').getAttribute('aria-label'),
        now: (() => { const c = BL.nav.root('dm').querySelector('#probe .bl2-now circle'); return [+c.getAttribute('cx'), +c.getAttribute('cy')]; })() };
    });
    expect(g.len).toBeCloseTo(224.1, 0);
    expect(g.a[0]).toBeCloseTo(g.pa.x, 0); expect(g.a[1]).toBeCloseTo(g.pa.y, 0);
    expect(g.b[0]).toBeCloseTo(g.pb.x, 0); expect(g.b[1]).toBeCloseTo(g.pb.y, 0);
    expect(g.pa.x).toBeLessThan(155);   /* 22:27 liegt links von oben (337 Grad) */
    expect(g.pb.x).toBeGreaterThan(155); /* 05:35 liegt rechts von oben (84 Grad) */
    expect(g.now).toEqual([186.1, 270.9]);   /* Jetzt-Punkt 11:00 wie im Entwurf */
    expect(g.svg).toMatch(/24-Stunden-Uhr/);
    expect(g.svg).toMatch(/Schlaf von 22:27 bis 05:35/);
    expect(g.svg).toMatch(/jetzt 11:00 Uhr/);
  });

  test('Marken sind Tasten: per Tab erreichbar, nach Uhrzeit sortiert, aria-label mit Uhrzeit, Name und Zustand, mindestens 44 x 44 px, Enter löst aus', async ({ page }) => {
    await openApp(page);
    await mount(page, { marken: [{ zeit: '19:30', zustand: 'offen', name: 'Abends' }, { zeit: '08:00', zustand: 'erledigt', name: 'Morgens' }, { zeit: '13:00', zustand: 'verpasst', name: 'Mittags' }] });
    const info = await page.evaluate(() => [...BL.nav.root('dm').querySelectorAll('#probe .bl2-mark')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.tagName, label: b.getAttribute('aria-label'), w: r.width, h: r.height, tab: b.tabIndex }; }));
    expect(info.map((i) => i.label)).toEqual(['08:00 Uhr, Morgens, erledigt', '13:00 Uhr, Mittags, verpasst', '19:30 Uhr, Abends, offen']);
    for (const i of info) { expect(i.t).toBe('BUTTON'); expect(i.w).toBeGreaterThanOrEqual(44); expect(i.h).toBeGreaterThanOrEqual(44); expect(i.tab).toBeGreaterThanOrEqual(0); }
    /* Fokus auf das Element vor der Uhr, dann Tab */
    await page.evaluate(() => { const r = BL.nav.root('dm'); const b = document.createElement('button'); b.id = 'before'; b.textContent = 'x'; r.querySelector('#probe').before(b); b.focus(); });
    const seen = [];
    for (let i = 0; i < 3; i++) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => { const a = BL.nav.root('dm').activeElement; return a && a.getAttribute('aria-label'); })); }
    expect(seen).toEqual(['08:00 Uhr, Morgens, erledigt', '13:00 Uhr, Mittags, verpasst', '19:30 Uhr, Abends, offen']);
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.__marked)).toEqual(['Abends']);
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Space');
    expect(await page.evaluate(() => window.__marked)).toEqual(['Abends', 'Mittags']);
  });

  test('Zustand „Daten alt“: graue Bögen mit Rand, Datum sichtbar, Mitte grau', async ({ page }) => {
    await openApp(page);
    await mount(page, { boegen: [{ von: '22:27', bis: '05:35', art: 'schlaf', name: 'Schlaf' }], alt: '2026-11-02', mitte: { zahl: '6:53', unter: 'Stunden' } });
    const v = await page.evaluate(() => {
      const r = BL.nav.root('dm'), d = r.querySelector('#probe .bl2-dial'), arc = getComputedStyle(r.querySelector('#probe path.bl2-arc')).stroke, big = getComputedStyle(r.querySelector('#probe .bl2-big')).color;
      return { old: d.classList.contains('is-old'), arc, big, hole: !!r.querySelector('#probe .bl2-hole'), text: r.querySelector('#probe .bl2-dial-mid').textContent, tok: getComputedStyle(d).getPropertyValue('--old-t') };
    });
    expect(v.old).toBe(true); expect(v.hole).toBe(true);
    expect(v.arc).toBe('rgb(127, 135, 153)');   /* --old (Dunkel) */
    expect(v.big).toBe('rgb(145, 153, 171)');   /* --old-t (Dunkel) */
    expect(v.text).toMatch(/Stand 0?2\.11\./);
  });

  test('Mitte: Antwort-Satz in Bricolage Grotesque 800, Großzahl 800; Maße der Skala', async ({ page }) => {
    await openApp(page, { size: [375, 812] });
    await mount(page, { mitte: { satz: 'Locker trainieren.' } });
    await page.evaluate(() => document.fonts.ready);
    const v = await page.evaluate(() => { const s = getComputedStyle(BL.nav.root('dm').querySelector('#probe .bl2-say')); return { fam: s.fontFamily, w: s.fontWeight, size: parseFloat(s.fontSize) }; });
    expect(v.fam).toMatch(/Bricolage Grotesque/); expect(v.w).toBe('800');
    expect(v.size).toBeGreaterThanOrEqual(22); expect(v.size).toBeLessThanOrEqual(31);
    expect(await page.evaluate(() => document.fonts.check('800 31px "Bricolage Grotesque"') && document.fonts.check('500 15px "Instrument Sans"'))).toBe(true);
  });
});
