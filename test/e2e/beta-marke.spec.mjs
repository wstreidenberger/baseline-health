/* Beta-Marke (docs/PLAN-BETA-MARKE.md, 2.6.2): kleines Symbol β an wenig bearbeiteten Bereichen (Haut & Pflege, Schlaf-EEG, DEXA).
   Je Ort aus M6: Marke da und mit dem Namen „Beta“; Zeilen ohne Marke bleiben ohne; App-Bar-Knopf öffnet das Hinweis-Blatt (Tipp, Enter, Leertaste), schreibt nichts, Fokus zurück;
   Titel auf 320 und 375 px nicht abgeschnitten; Kontrast aus berechneten Farben (hell und dunkel); Trefferfläche 44 px; Bereich Haut aus; Englisch. Feste Uhr, synthetischer Beispiel-Export. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-10T11:00:00+01:00';
const TEXT_DE = 'Dieser Bereich ist noch in Arbeit. Funktionen können fehlen oder sich ändern. Deine Daten bleiben erhalten.';
const LEGENDE_DE = 'β Beta: noch in Arbeit. Funktionen können fehlen oder sich ändern. Deine Daten bleiben erhalten.';
const settle = (page, ms = 600) => page.waitForTimeout(ms);
const go = (page, t, o) => page.evaluate(([x, y]) => BL.nav.go(x, y || undefined), [t, o || null]);

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n && BL.i18n.isReady());
  await loadFixture(page, { reload: false });
  await page.evaluate(async ([theme, lang]) => {
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.setItem('bl.theme', theme); if (lang) localStorage.setItem('bl.lang', lang); else localStorage.removeItem('bl.lang'); } catch (e) { /* egal */ }
  }, [o.theme || 'dark', o.lang || null]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.snapshot && BL.i18n && BL.i18n.isReady() && BL.config && BL.bereiche && BL.beta);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } await BL.snapshot.build(); BL.nav.go('uebersicht'); });
  await settle(page, 1200);
  return errors;
}
/* Stand der Daten: Zahl der Dokumente je Sammlung und Inhalt der Konfiguration (nur lesen) */
const stand = (page) => page.evaluate(async () => {
  const out = {};
  for (const c of await BL.storeAdmin.listCollections()) out[c] = await BL.storeAdmin.count(c);
  out.__config = JSON.stringify(await BL.storeAdmin.dump('config'));
  return out;
});
/* Kontrast aus den berechneten Farben: Schrift und Rand der Marke gegen die wirkliche Fläche dahinter (über Shadow-Grenzen) */
const kontrast = (loc) => loc.evaluate((el) => {
  const num = (c) => { const x = c.match(/[\d.]+/g).map(Number); return { r: x[0], g: x[1], b: x[2], a: x.length > 3 ? x[3] : 1 }; };
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const up = (n) => n.parentElement || (n.getRootNode() && n.getRootNode().host) || null;
  const flaeche = (n) => { const st = []; for (let e = n; e; e = up(e)) st.push(num(getComputedStyle(e).backgroundColor)); let c = { r: 255, g: 255, b: 255, a: 1 }; for (let i = st.length - 1; i >= 0; i--) c = over(st[i], c); return c; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const cs = getComputedStyle(el), bg = flaeche(el), pseudo = getComputedStyle(el, '::before');
  return { schrift: ratio(over(num(pseudo.color), bg), bg), rand: ratio(over(num(cs.borderTopColor), bg), bg), zeichen: pseudo.content, text: el.textContent };
});
/* Treffer: die vier Ecken eines 44 x 44 Felds um die Mitte führen auf den Knopf */
const trefferflaeche = (loc) => loc.evaluate((el) => {
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, root = el.getRootNode();
  return [[-21, -21], [21, -21], [-21, 21], [21, 21], [0, 0]].map(([dx, dy]) => { const h = root.elementFromPoint(cx + dx, cy + dy); return !!h && (h === el || el.contains(h)); });
});
const blatt = (page, pane) => page.locator(`#host-${pane} [role="dialog"][aria-modal="true"]`);
const fokusId = (page) => page.evaluate(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a ? (a.id || a.tagName) : null; });
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Beta-Marke: App-Bar', () => {
  test('Marke auf Pflege (alle Reiter) und EEG, nicht auf Heute, Training, Körper, Ernährung, Mehr; Name „Beta“, #brand unverändert', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    for (const t of ['pflege', 'pflege:routinen', 'pflege:produkte', 'pflege:verlauf', 'eeg']) {
      await go(page, t); await settle(page, 700);
      const k = page.locator('#brand-beta');
      await expect(k, t).toHaveCount(1);
      await expect(k).toBeVisible();
      await expect(k).toHaveAttribute('aria-label', 'Beta. Was heißt das?');
      expect((await k.textContent()).trim(), 'Knopf ist leer, das Zeichen kommt aus dem Stil').toBe('');
      const brand = (await page.locator('#brand').textContent()).trim();
      expect(brand, t + ': #brand trägt nur den Titel').toBe(t.startsWith('pflege') ? 'Haut & Pflege' : 'EEG (Muse)');
      expect(await page.locator('#brand .bl2-beta').count(), 'nicht in der Überschrift').toBe(0);
      expect(await page.evaluate(() => document.getElementById('brand').nextElementSibling.id), 'direkt nach #brand').toBe('brand-beta');
    }
    for (const t of ['uebersicht', 'training', 'koerper', 'ernaehrung', 'supplements', 'blutwerte', 'profil', 'koerpermasse', 'einstellungen', 'coach']) {
      await go(page, t); await settle(page, 500);
      await expect(page.locator('#brand-beta'), t).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  /* BM-1: Vergleich gegen den echten Zustand ohne Marke (#brand-beta aus dem Layout genommen, fitTitle läuft neu über resize), nicht gegen das neue Layout */
  for (const lang of ['de', 'en']) for (const w of [320, 360, 375]) {
    test(`Titel auf Pflege und EEG: gleiche Zeilenzahl wie ohne Marke, nichts abgeschnitten, Marke sichtbar und frei (${lang}, ${w} px)`, async ({ page }) => {
      test.setTimeout(90000);
      const errors = await start(page, { size: w, lang });
      for (const t of ['pflege', 'eeg']) {
        await go(page, t); await settle(page, 800);
        const treffer = await trefferflaeche(page.locator('#brand-beta'));
        const m = await page.evaluate(() => {
          const h = document.getElementById('brand'), b = document.getElementById('brand-beta'), r = document.querySelector('.appbar .ab-r'), bar = document.getElementById('appbar');
          const st = () => {
            const cs = getComputedStyle(h), lh = parseFloat(cs.lineHeight), hr = h.getBoundingClientRect();
            return { clip: h.classList.contains('fit-clip'), fs: parseFloat(cs.fontSize), w: h.clientWidth, sw: h.scrollWidth, lines: Math.round(hr.height / lh), bar: bar.getBoundingClientRect().height, txt: h.textContent };
          };
          const mit = st(), br = b.getBoundingClientRect(), hr = h.getBoundingClientRect(), rr = r.getBoundingClientRect();
          const sicht = br.width > 0 && br.height > 0 && getComputedStyle(b).visibility !== 'hidden';
          /* echter Zustand ohne Marke: Element aus dem Layout, fitTitle neu */
          b.style.display = 'none'; window.dispatchEvent(new Event('resize'));
          const ohne = st();
          return { mit, ohne, sicht, brLeft: br.left, brRight: br.right, brW: br.width, hrRight: hr.right, rrLeft: rr.left, vw: document.documentElement.clientWidth };
        });
        expect(m.ohne.lines, `${t}: Zeilenzahl ohne Marke (Ausgangslage 2.6.1) ist 1`).toBe(1);
        expect(m.mit.lines, `${t}: gleiche Zeilenzahl mit und ohne Marke`).toBe(m.ohne.lines);
        expect(m.mit.bar, `${t}: App-Bar gleich hoch`).toBe(m.ohne.bar);
        expect(m.mit.bar, `${t}: App-Bar 52 px`).toBe(52);
        expect(m.mit.txt, `${t}: Text von #brand unverändert`).toBe(m.ohne.txt);
        expect(m.mit.clip, `${t}: nicht abgeschnitten (fit-clip)`).toBe(false);
        expect(m.ohne.clip, `${t}: ohne Marke auch nicht`).toBe(false);
        expect(m.mit.sw, `${t}: Titel passt in sein Feld (scrollWidth <= clientWidth)`).toBeLessThanOrEqual(m.mit.w);
        expect(m.mit.fs, `${t}: Schrift nicht unter der Untergrenze von fitTitle`).toBeGreaterThanOrEqual(Math.max(13, m.ohne.fs * 0.62) - 0.01);
        expect(m.mit.fs, `${t}: Schrift nicht größer als ohne Marke`).toBeLessThanOrEqual(m.ohne.fs + 0.01);
        expect(m.sicht, `${t}: Marke sichtbar`).toBe(true);
        expect(m.brW, `${t}: Marke 16 bis 20 px`).toBeGreaterThanOrEqual(16);
        expect(m.brLeft, `${t}: Marke liegt rechts vom Titel`).toBeGreaterThanOrEqual(m.hrRight - 1);
        expect(m.brRight, `${t}: Marke liegt links von den Knöpfen`).toBeLessThanOrEqual(m.rrLeft + 1);
        expect(m.brRight, `${t}: Marke im Bild`).toBeLessThanOrEqual(m.vw);
        expect(treffer, `${t}: Trefferfläche 44 x 44 px`).toEqual([true, true, true, true, true]);
        expect(await noHScroll(page), `${t}: kein waagrechtes Scrollen`).toBe(true);
        await go(page, 'uebersicht'); await settle(page, 400);
      }
      expect(errors).toEqual([]);
    });
  }

  /* NB-1: der resize-Weg (Drehen, Fensterwechsel). Start in 375 px, dann 320 px, dann zurück: fitAll muss im resize-Handler laufen */
  test('Pflege (de): resize 375 -> 320 -> 375 px, Titel bleibt 1 Zeile, Bar 52 px, kein fit-clip; zurück 22 px ohne Inline-Schrift', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { size: 375, lang: 'de' });
    await go(page, 'pflege'); await settle(page, 900);
    const messe = () => page.evaluate(() => {
      const h = document.getElementById('brand'), cs = getComputedStyle(h);
      return { lines: Math.round(h.getBoundingClientRect().height / parseFloat(cs.lineHeight)), bar: document.getElementById('appbar').getBoundingClientRect().height, clip: h.classList.contains('fit-clip'), fs: parseFloat(cs.fontSize), inline: h.style.fontSize, vw: document.documentElement.clientWidth, marke: !!document.getElementById('brand-beta') };
    });
    const a = await messe();
    expect(a.marke, 'Marke da').toBe(true);
    expect(a.fs, 'Ausgang 375 px: 22 px').toBe(22);
    await page.setViewportSize({ width: 320, height: 812 }); await settle(page, 700);
    const b = await messe();
    expect(b.vw).toBe(320);
    expect(b.lines, '320 px nach resize: 1 Zeile').toBe(1);
    expect(b.bar, '320 px: App-Bar 52 px').toBe(52);
    expect(b.clip, '320 px: kein fit-clip').toBe(false);
    expect(b.fs, '320 px: Schrift kleiner geworden').toBeLessThan(22);
    await page.setViewportSize({ width: 375, height: 812 }); await settle(page, 700);
    const c = await messe();
    expect(c.vw).toBe(375);
    expect(c.fs, 'zurück auf 375 px: 22 px').toBe(22);
    expect(c.inline, 'keine Inline-Schrift am Titel').toBe('');
    expect(c.lines).toBe(1); expect(c.bar).toBe(52); expect(c.clip).toBe(false);
    expect(errors).toEqual([]);
  });

  for (const theme of ['dark', 'light']) {
    test(`Kontrast und Trefferfläche der Knopf-Form in der App-Bar (${theme})`, async ({ page }) => {
      test.setTimeout(90000);
      await start(page, { theme });
      await go(page, 'pflege'); await settle(page, 800);
      const k = page.locator('#brand-beta');
      const c = await kontrast(k);
      console.log(`Beta App-Bar ${theme}: Schrift ${c.schrift.toFixed(2)} : 1, Rand ${c.rand.toFixed(2)} : 1`);
      expect(c.zeichen).toMatch(/β|β/);
      expect(c.schrift, 'Schrift mindestens 4,5 : 1').toBeGreaterThanOrEqual(4.5);
      expect(c.rand, 'Rand mindestens 3 : 1').toBeGreaterThanOrEqual(3);
      expect(await trefferflaeche(k), 'Trefferfläche 44 x 44 px').toEqual([true, true, true, true, true]);
      const r = await k.boundingBox();
      expect(r.width).toBeGreaterThanOrEqual(16); expect(r.width).toBeLessThanOrEqual(20);
    });
  }
});

test.describe('Beta-Marke: Hinweis-Blatt', () => {
  for (const art of ['Tipp', 'Enter', 'Leertaste']) {
    test(`${art} öffnet das Blatt mit dem Text, „Verstanden“ schließt, Fokus zurück, nichts geschrieben`, async ({ page }) => {
      test.setTimeout(90000);
      const errors = await start(page);
      await go(page, 'pflege'); await settle(page, 900);
      const vorher = await stand(page);
      const k = page.locator('#brand-beta');
      if (art === 'Tipp') await k.click();
      else { await k.focus(); await page.keyboard.press(art === 'Enter' ? 'Enter' : 'Space'); }
      const b = blatt(page, 'pf');
      await expect(b).toBeVisible();
      await expect(b.locator('h2')).toHaveText('Beta');
      await expect(b).toContainText(TEXT_DE);
      expect(await b.locator('input, textarea, select').count(), 'keine schreibende Antwort im Blatt').toBe(0);
      expect(await fokusId(page), 'Fokus liegt nicht auf einer Antwort').not.toMatch(/INPUT|TEXTAREA|SELECT/);
      await b.getByRole('button', { name: 'Verstanden' }).click();
      await expect(b).toHaveCount(0);
      expect(await fokusId(page), 'Fokus zurück auf der Marke').toBe('brand-beta');
      await settle(page, 400);
      expect(await stand(page), 'das Blatt schreibt nichts').toEqual(vorher);
      expect(errors).toEqual([]);
    });
  }

  test('Escape schließt das Blatt, Fokus zurück; Blatt auf EEG öffnet im EEG-Bereich', async ({ page }) => {
    test.setTimeout(90000);
    await start(page);
    await go(page, 'eeg'); await settle(page, 900);
    await page.locator('#brand-beta').click();
    const b = blatt(page, 'eg');
    await expect(b).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(b).toHaveCount(0);
    expect(await fokusId(page)).toBe('brand-beta');
  });
});

test.describe('Beta-Marke: Orte', () => {
  test('DEXA: feste Form im Segment, Knopf-Form oben im Panel (Körpermaße und eingebettet unter Körper), Maße ohne Marke', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    for (const ziel of [['koerpermasse', null], ['koerper', { sub: 'masse' }]]) {
      await go(page, ziel[0], ziel[1]); await settle(page, 1000);
      const seg = page.locator('#host-km #kmSegD');
      await expect(seg, ziel[0]).toBeVisible();
      expect((await seg.textContent()).trim(), 'Name des Segments unverändert').toBe('DEXA');
      const m = seg.locator('.bl2-beta');
      await expect(m).toHaveCount(1);
      await expect(m).toHaveAttribute('role', 'img');
      await expect(m).toHaveAttribute('aria-label', 'Beta');
      expect(await m.evaluate((e) => e.tagName.toLowerCase()), 'fest, kein Knopf').toBe('span');
      await expect(page.locator('#host-km #kmSegM .bl2-beta')).toHaveCount(0);
      await seg.click(); await settle(page, 500);
      const zeile = page.locator('#host-km #kmPanD [data-beta]');
      await expect(zeile).toHaveCount(1);
      await expect(page.locator('#host-km #kmBetaD')).toContainText('Beta: noch in Arbeit');
      expect(await trefferflaeche(zeile), 'Trefferfläche 44 px').toEqual([true, true, true, true, true]);
      await zeile.click();
      await expect(blatt(page, 'km')).toContainText(TEXT_DE);
      await blatt(page, 'km').getByRole('button', { name: 'Verstanden' }).click();
      await expect(blatt(page, 'km')).toHaveCount(0);
      expect(await page.locator('#host-km #kmPanM .bl2-beta, #host-km #kmPanM [data-beta]').count(), 'Panel Maße ohne Marke').toBe(0);
    }
    expect(errors).toEqual([]);
  });

  test('Mehr: Marke hinter „Haut & Pflege“; sonst keine (Ziele, Blutwerte, Supps, Fotos, Einstellungen); EEG mit Marke, wenn Körper ausgeblendet ist; Körpermaße ohne', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await go(page, 'profil'); await settle(page, 1200);
    const pr = page.locator('#host-pr');
    const pf = pr.locator('[data-ext="pflege"]');
    await expect(pf).toHaveCount(1);
    await expect(pf.locator('b .bl2-beta')).toHaveCount(1);
    await expect(pf.locator('.bl2-beta')).toHaveAttribute('aria-label', 'Beta');
    expect((await pf.locator('b').textContent()).trim(), 'Name unverändert').toBe('Haut & Pflege');
    expect(await pf.locator('button.row').count(), 'Zeile ist ein Knopf').toBe(1);
    expect(await pf.locator('.bl2-beta[data-beta], button .bl2-beta.is-btn').count(), 'feste Form, nie ein Knopf im Knopf').toBe(0);
    /* BM-4: die Marke dehnt die Zeile nicht: gleich hoch wie eine Nachbarzeile ohne Marke mit gleich vielen Textzeilen (Toleranz 0,5 px; 2.6.1: 59 px, mit Marke vorher 60,7 px) */
    const hoehe = await pr.evaluate((host) => {
      const r = host.shadowRoot || host;
      const zl = (x) => [...x.querySelectorAll('.row-t > *')].map((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))).join('+');
      const mit = r.querySelector('[data-ext="pflege"] button.row'), nb = [...r.querySelectorAll('.row')].filter((x) => x !== mit && !x.querySelector('.bl2-beta') && x.querySelector('.row-t') && zl(x) === zl(mit) && x.getBoundingClientRect().height > 0);
      return { mit: mit.getBoundingClientRect().height, zeilen: zl(mit), nb: nb.map((x) => x.getBoundingClientRect().height) };
    });
    expect(hoehe.nb.length, 'es gibt Nachbarzeilen ohne Marke mit gleich vielen Textzeilen').toBeGreaterThan(0);
    for (const h of hoehe.nb) expect(Math.abs(hoehe.mit - h), `Zeile mit Marke ${hoehe.mit} px, Nachbar ${h} px`).toBeLessThanOrEqual(0.5);
    /* NB-2: im Shadow-Root lesen (wie bei hoehe); mindestens 10 Zeilen, sonst ist die Aussage leer */
    const ohneR = await pr.evaluate((host) => { const r = host.shadowRoot || host; const rows = [...r.querySelectorAll('.row')]; return { n: rows.length, mit: rows.filter((x) => !x.closest('[data-ext="pflege"]')).filter((x) => x.querySelector('.bl2-beta')).map((x) => x.getAttribute('data-row') || x.getAttribute('data-ext')) }; });
    expect(ohneR.n, 'Zeilen in Mehr gelesen (heute 16)').toBeGreaterThanOrEqual(10);
    expect(ohneR.mit, 'keine Marke an anderen Zeilen').toEqual([]);
    /* Körper ausgeblendet: EEG und Körpermaße erscheinen in Mehr (Ziele in einem Hub sonst nicht) */
    await page.evaluate(() => BL.config.save({ dock: ['training', 'ernaehrung'], modules: { koerper: { visible: false } } }));
    await go(page, 'uebersicht'); await settle(page, 500); await go(page, 'profil'); await settle(page, 1200);
    const eeg = pr.locator('[data-ext="eeg"]');
    await expect(eeg).toHaveCount(1);
    await expect(eeg.locator('b .bl2-beta')).toHaveCount(1);
    expect((await eeg.locator('b').textContent()).trim()).toBe('EEG (Muse)');
    const km = pr.locator('[data-ext="koerpermasse"]');
    if (await km.count()) await expect(km.locator('.bl2-beta'), 'Körpermaße & DEXA ohne Marke').toHaveCount(0);
    const ohne2 = await pr.evaluate((host) => { const r = host.shadowRoot || host; const rows = [...r.querySelectorAll('.row')]; return { n: rows.length, mit: rows.filter((x) => !x.closest('[data-ext="pflege"],[data-ext="eeg"]')).filter((x) => x.querySelector('.bl2-beta')).length }; });
    expect(ohne2.n, 'Zeilen in Mehr gelesen (Körper aus: heute 19)').toBeGreaterThanOrEqual(10);
    expect(ohne2.mit, 'keine Marke an anderen Zeilen (Körper aus)').toBe(0);
    expect(errors).toEqual([]);
  });

  for (const theme of ['dark', 'light']) {
    test(`Kontrast der festen Form in Mehr, im Segment (aktiv) und im DEXA-Panel (${theme})`, async ({ page }) => {
      test.setTimeout(120000);
      await start(page, { theme });
      await go(page, 'profil'); await settle(page, 1200);
      const z = await kontrast(page.locator('#host-pr [data-ext="pflege"] .bl2-beta'));
      console.log(`Beta Mehr ${theme}: Schrift ${z.schrift.toFixed(2)} : 1, Rand ${z.rand.toFixed(2)} : 1`);
      await go(page, 'koerpermasse'); await settle(page, 1000);
      await page.locator('#host-km #kmSegD').click(); await settle(page, 500);
      const s = await kontrast(page.locator('#host-km #kmSegD .bl2-beta'));
      const p = await kontrast(page.locator('#host-km #kmPanD [data-beta]'));
      console.log(`Beta Segment aktiv ${theme}: Schrift ${s.schrift.toFixed(2)} : 1, Rand ${s.rand.toFixed(2)} : 1; Panel ${p.schrift.toFixed(2)} / ${p.rand.toFixed(2)}`);
      for (const [n, c] of [['Mehr', z], ['Segment', s], ['Panel', p]]) {
        expect(c.schrift, `${n}: Schrift`).toBeGreaterThanOrEqual(4.5);
        expect(c.rand, `${n}: Rand`).toBeGreaterThanOrEqual(3);
      }
    });
  }

  test('Heute: keine Marke an Tagespunkten, Zeitliste, Türen; eine Tür mit Ziel pflege bekommt sie, mit Bereich Haut aus ist die Tür samt Marke weg', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await expect(page.locator('#host-ov .bl2-beta'), 'Heute ohne Marke').toHaveCount(0);
    await page.evaluate(() => { window.__tuer = BL.ui.ext.add('heute:doors', { id: 'beta-probe', bereich: 'skin', order: 90, goto: 'pflege', label: 'Haut Probe', value: '1', sub: 'Probe' }); window.__tuer2 = BL.ui.ext.add('heute:doors', { id: 'beta-probe2', order: 91, goto: 'koerpermasse', label: 'Maße Probe', value: '2', sub: 'Probe' }); });
    await settle(page, 800);
    const t1 = page.locator('#host-ov #doorsExt .door', { hasText: 'Haut Probe' });
    await expect(t1).toHaveCount(1);
    await expect(t1.locator('.bl2-beta')).toHaveCount(1);
    expect((await t1.locator('.eyebrow').textContent()).trim(), 'Name der Tür unverändert').toBe('Haut Probe');
    await expect(page.locator('#host-ov #doorsExt .door', { hasText: 'Maße Probe' }).locator('.bl2-beta')).toHaveCount(0);
    expect(await page.locator('#host-ov .door').evaluateAll((l) => l.filter((d) => d.querySelector('.bl2-beta')).length), 'genau eine Tür mit Marke').toBe(1);
    await page.evaluate(async () => { await BL.bereiche.setzeAlle({ training: true, health: true, skin: false, coach: true }); await BL.snapshot.build(); BL.nav.go('uebersicht'); });
    await settle(page, 1200);
    await expect(page.locator('#host-ov .bl2-beta'), 'Haut aus: keine Marke auf Heute').toHaveCount(0);
    await page.evaluate(() => { window.__tuer(); window.__tuer2(); });
    expect(errors).toEqual([]);
  });

  test('Schlaf-Panel unter Körper: Marke an der Zeile zur Muse-Nacht, am Namen', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await go(page, 'koerper', { sub: 'schlaf' }); await settle(page, 1500);
    const z = page.locator('[data-eeg-row]');
    await expect(z).toHaveCount(1);
    await expect(z.locator('b .bl2-beta')).toHaveCount(1);
    await expect(z.locator('.bl2-beta')).toHaveAttribute('aria-label', 'Beta');
    expect((await z.locator('b').textContent()).trim().length, 'Name nicht leer').toBeGreaterThan(3);
    expect(await z.locator('b').textContent()).not.toMatch(/undefined|β/);
    expect(errors).toEqual([]);
  });

  test('Einstellungen: Karte „Module“ nur bei pflege, Seite „Bereiche“ hinter „Haut“ mit Legende, bleibt nach Ausschalten von Haut', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await go(page, 'einstellungen', { sub: 'darstellung' }); await settle(page, 1000);
    const mods = page.locator('#host-st #mods .row');
    expect(await mods.count()).toBeGreaterThan(5);
    const mitMarke = await mods.evaluateAll((l) => l.filter((r) => r.querySelector('.bl2-beta')).map((r) => r.querySelector('[data-vis]').getAttribute('data-vis')));
    expect(mitMarke).toEqual(['pflege']);
    expect((await page.locator('#host-st #mods [data-vis="pflege"]').locator('xpath=..').locator('.key').textContent()).trim(), 'Kennung unverändert').toBe('pflege');
    await go(page, 'einstellungen', { sub: 'bereiche' }); await settle(page, 1000);
    const haut = page.locator('#host-st [data-bn="skin"]');
    await expect(haut).toBeVisible();
    expect((await haut.textContent()).trim()).toBe('Haut');
    await expect(haut.locator('.bl2-beta')).toHaveCount(1);
    for (const b of ['training', 'health', 'coach']) await expect(page.locator(`#host-st [data-bn="${b}"] .bl2-beta`), b).toHaveCount(0);
    const leg = page.locator('#host-st #berBeta');
    await expect(leg).toBeVisible();
    await expect(leg).toHaveText(LEGENDE_DE);
    /* Haut ausschalten: Neuzeichnen, Marke und Legende bleiben */
    await page.evaluate(async () => { await BL.bereiche.setze('skin', false); });
    await settle(page, 800);
    await expect(haut.locator('.bl2-beta'), 'Marke bleibt beim Neuzeichnen').toHaveCount(1);
    await expect(leg).toBeVisible();
    await expect(page.locator('#host-st [data-ber="skin"]')).not.toBeChecked();
    expect(errors).toEqual([]);
  });

  test('Bereich Haut aus: keine Marke in Mehr, auf Pflege-Sprung und in der App-Bar; Legende auf „Bereiche“ bleibt', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await page.evaluate(async () => { await BL.bereiche.setzeAlle({ training: true, health: true, skin: false, coach: true }); await BL.snapshot.build(); BL.nav.go('uebersicht'); });
    await settle(page, 1500);
    await go(page, 'profil'); await settle(page, 1200);
    await expect(page.locator('#host-pr [data-ext="pflege"]')).toHaveCount(0);
    expect(await page.locator('#host-pr .bl2-beta').count(), 'Mehr ohne Marke').toBe(0);
    await go(page, 'pflege'); await settle(page, 800);
    await expect(page.locator('#brand-beta'), 'Sprung auf den ausgeblendeten Bereich landet auf Heute, ohne Marke').toHaveCount(0);
    await go(page, 'einstellungen', { sub: 'bereiche' }); await settle(page, 1000);
    await expect(page.locator('#host-st #berBeta')).toBeVisible();
    await expect(page.locator('#host-st [data-bn="skin"] .bl2-beta')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('Design-Muster: der Baustein in beiden Formen, in beiden Themen', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await go(page, 'design-muster'); await settle(page, 1200);
    for (const th of ['dark', 'light']) {
      const p = page.locator(`#host-dm .dm-th[data-th="${th}"] [data-beta-muster]`);
      await expect(p).toHaveCount(1);
      await expect(p.locator('span.bl2-beta[role="img"]')).toHaveCount(1);
      await expect(p.locator('button.bl2-beta.is-btn')).toHaveCount(1);
      const c = await kontrast(p.locator('span.bl2-beta'));
      expect(c.schrift).toBeGreaterThanOrEqual(4.5); expect(c.rand).toBeGreaterThanOrEqual(3);
    }
    await page.locator('#host-dm .dm-th[data-th="light"] [data-beta-muster] button.bl2-beta').click();
    await expect(blatt(page, 'dm')).toContainText(TEXT_DE);
    expect(errors).toEqual([]);
  });
});

test.describe('Beta-Marke: Einrichtung', () => {
  test('Karte „Was willst du nutzen?“: Marke hinter „Haut“, Legende darunter, sonst keine', async ({ page }) => {
    test.setTimeout(90000);
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.clock.setFixedTime(new Date('2026-11-01T12:00:00+01:00'));
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.onboarding && BL.backup && BL.ui && BL.bereiche && BL.nav.current());
    const ob = page.locator('#host-ob');
    await expect(ob.locator('.ob-card')).toBeVisible();
    await ob.locator('.ob-card:not(.out) [data-a="next"]').click();
    await expect(ob.locator('.ob-card[data-card="start"]:not(.out)')).toBeVisible();
    await ob.locator('.ob-card:not(.out) [data-a="neu"]').click();
    const card = ob.locator('.ob-card[data-card="fokus"]:not(.out)');
    await expect(card).toBeVisible();
    const skin = card.locator('[data-b="skin"]');
    await expect(skin.locator('.ob-nm .bl2-beta')).toHaveCount(1);
    expect((await skin.locator('.ob-nm').textContent()).trim(), 'Name unverändert').toBe('Haut');
    for (const b of ['training', 'health', 'coach']) await expect(card.locator(`[data-b="${b}"] .bl2-beta`), b).toHaveCount(0);
    await expect(card.locator('[data-beta-legende]')).toHaveText(LEGENDE_DE);
    expect(await card.locator('button .bl2-beta.is-btn, [data-beta]').count(), 'im Knopf nur die feste Form').toBe(0);
    await skin.click();   /* Wahl schaltet, Marke bleibt */
    await expect(skin).toHaveAttribute('aria-pressed', 'true');
    await expect(skin.locator('.bl2-beta')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
});

test.describe('Beta-Marke: Englisch', () => {
  test('en: Name, Hinweis-Blatt, Legende, kein „undefined“', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page, { lang: 'en' });
    await go(page, 'pflege'); await settle(page, 900);
    const k = page.locator('#brand-beta');
    await expect(k).toHaveAttribute('aria-label', 'Beta. What does that mean?');
    await k.click();
    const b = blatt(page, 'pf');
    await expect(b.locator('h2')).toHaveText('Beta');
    await expect(b).toContainText('This area is still in progress.');
    await expect(b).toContainText('Your data is kept.');
    await b.getByRole('button', { name: 'Got it' }).click();
    await expect(b).toHaveCount(0);
    await go(page, 'einstellungen', { sub: 'bereiche' }); await settle(page, 1000);
    await expect(page.locator('#host-st #berBeta')).toContainText('β Beta: still in progress.');
    await go(page, 'profil'); await settle(page, 1000);
    await expect(page.locator('#host-pr [data-ext="pflege"] .bl2-beta')).toHaveAttribute('aria-label', 'Beta');
    const alle = await page.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('[id^=host-]')].map((h) => h.shadowRoot ? h.shadowRoot.textContent : '').join(' '));
    expect(alle).not.toMatch(/undefined/);
    expect(errors).toEqual([]);
  });
});
