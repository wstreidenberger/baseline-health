/* Oberfläche (WP-B, Abnahme 8.1 B): Bildschirmfotos aller Ansichten, Kontrast der Textfarben, reduzierte Bewegung,
   Dock mit fünf Plätzen, Profil-Knopf und Hash-Navigation, Schriften nur lokal, keine Hellmodus-Paletten in Modul-CSS, keine Querscrolls.
   Bilder landen in test-results/screens/ (Ordner wird nicht geleert, nur überschrieben). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';
import { openApp, setMock, co, goTo, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const OUT = path.resolve(import.meta.dirname, '../../test-results/screens');
fs.mkdirSync(OUT, { recursive: true });

/* Hash-Token aller Ansichten; "mein" = Module, die WP-B gestaltet (Phase 1 und 2) */
const VIEWS = [
  ['uebersicht', true], ['ziele', true], ['koerper', true], ['training', true], ['ernaehrung', true],
  ['supplements', true], ['blutwerte', true], ['fotos', true], ['einstellungen', true],
  ['abruf', true], ['coach', true], ['import', true], ['profil', true]
];
const MY_PANES = ['ov', 'zl', 'pz', 'tl', 'er', 'sp', 'bw', 'st', 'fo', 'co', 'hc', 'im', 'pr'];

async function open(page, { fixture = true, hash = '' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/index.html' + hash);
  await page.waitForFunction(() => window.BL && window.BL.storeAdmin && window.BL.nav);
  if (fixture) await loadFixture(page);
  await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
  return errors;
}

async function settle(page, ms = 1400) { await page.waitForTimeout(ms); }

/* WCAG-Kontrast aus Hex-Farben */
function lum(hex) {
  const m = hex.trim().replace('#', '');
  const v = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }


/* Tippziele der gerade sichtbaren Ansicht (auch in Shadow-Roots): Liste der Ziele unter 44 px */
async function scanTouch(page) {
  return page.evaluate(() => {
        const bad = [];
        const sel = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab]';
        const scan = (root) => root.querySelectorAll('*').forEach((el) => { if (el.shadowRoot) scan(el.shadowRoot); });
        const roots = [document];
        document.querySelectorAll('.host').forEach((h) => { if (h.shadowRoot && !h.hidden) roots.push(h.shadowRoot); });
        roots.forEach((root) => root.querySelectorAll(sel).forEach((el) => {
          const cs = getComputedStyle(el);
          if (cs.visibility === 'hidden' || cs.display === 'none') return;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return;
          if (el.closest('[hidden]')) return;
          if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')) return; /* Beschriftung ist das Ziel */
          if (el.tagName === 'A' && cs.display === 'inline' && el.parentElement && el.parentElement.textContent.trim() !== el.textContent.trim()) return; /* Link im Fließtext (WCAG 2.5.8, Ausnahme Inline) */
          let w = r.width, h = r.height;
          const ps = getComputedStyle(el, '::after');
          if (ps.content !== 'none' && ps.position === 'absolute') { w = Math.max(w, parseFloat(ps.width) || 0); h = Math.max(h, parseFloat(ps.height) || 0); }
          if (el.closest('.segs') && h >= 43.5 && w >= 28) return; /* Fortschrittsleiste der Einheit: bis zu 12 Abschnitte teilen die Breite, Höhe 44 px, Breite mindestens 28 px (WCAG 2.5.8: 24 px) */
          if (w < 43.5 || h < 43.5) bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ')[0]} ${Math.round(w)}x${Math.round(h)} "${(el.textContent || el.getAttribute('aria-label') || el.placeholder || '').trim().slice(0, 24)}"`);
        }));
        return bad.slice(0, 40);
  });
}

test.describe('Oberfläche', () => {
  test('Bildschirmfotos aller Ansichten (375x812 und 1024x768, mit Beispieldaten)', async ({ page }) => {
    test.setTimeout(240000);
    const errors = await open(page);
    const report = {};
    for (const [w, h] of [[375, 812], [1024, 768]]) {
      await page.setViewportSize({ width: w, height: h });
      for (const [tok] of VIEWS) {
        await page.goto('/index.html#' + tok);
        await settle(page, tok === 'koerper' || tok === 'abruf' ? 3600 : 1500);
        const sw = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
        report[`${tok}-${w}`] = sw;
        await page.screenshot({ path: path.join(OUT, `${tok}-${w}.png`), fullPage: true });
        if (w === 375) expect.soft(sw.sw, `Querscroll in ${tok}`).toBeLessThanOrEqual(sw.iw);
      }
    }
    fs.writeFileSync(path.join(OUT, 'scrollbreite.json'), JSON.stringify(report, null, 1));
    fs.writeFileSync(path.join(OUT, 'konsole.txt'), [...new Set(errors)].join('\n') || 'keine Konsolenfehler');
  });

  test('Zustände: Training (Einheit, Verlauf, Plan), Ernährung (Reiter, Dialog), Ziele, Blutwerte, Supplements, Coach', async ({ page }) => {
    test.setTimeout(180000);
    const errors = await open(page);
    await page.setViewportSize({ width: 375, height: 812 });
    const shot = async (name) => { await settle(page, 700); await page.screenshot({ path: path.join(OUT, `zustand-${name}-375.png`), fullPage: true }); };
    const sw = async (name) => { const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); expect.soft(r.sw, `Querscroll in Zustand ${name}`).toBeLessThanOrEqual(r.iw); };
    const click = async (sel, name) => { const l = page.locator(sel).first(); if (await l.count()) { await l.click({ timeout: 4000 }).catch(() => {}); } else console.log('fehlt: ' + name); };

    await page.goto('/index.html#training'); await settle(page, 1500);
    await click('#host-tl button:has-text("Starten")', 'Starten'); await shot('training-einheit'); await sw('training-einheit');
    expect.soft(await scanTouch(page), 'Tippziele < 44 px in der Trainingseinheit').toEqual([]);
    await click('#host-tl button[data-nav="hist"]', 'Verlauf'); await shot('training-verlauf'); await sw('training-verlauf');
    await click('#host-tl button[data-nav="plan"]', 'Plan'); await shot('training-plan'); await sw('training-plan');

    await page.goto('/index.html#ernaehrung'); await settle(page, 1500);
    for (const [t, n] of [['verlauf', 'verlauf'], ['vorschlaege', 'vorschlaege'], ['lebensmittel', 'lebensmittel'], ['einkaeufe', 'einkaeufe']]) {
      await click(`#host-er nav.tabs button[data-tab="${t}"]`, t); await shot('ernaehrung-' + n); await sw('ernaehrung-' + n);
    }
    await click('#host-er #lmAddBtn', 'Neu'); await shot('ernaehrung-dialog'); await page.keyboard.press('Escape');
    await click('#host-er #lmCancelBtn', 'Abbrechen');

    await page.goto('/index.html#ziele'); await settle(page, 1200);
    await click('#host-zl #newGoal', 'Neues Ziel'); await shot('ziele-neu'); await sw('ziele-neu');
    await page.goto('/index.html#blutwerte'); await settle(page, 1200);
    await click('#host-bw details.aniva-prep summary', 'Aniva'); await shot('blutwerte-aniva');
    await page.goto('/index.html#supplements'); await settle(page, 1200);
    await click('#host-sp button:has-text("Verwalten")', 'Verwalten'); await shot('supplements-verwalten'); await sw('supplements-verwalten');
    await page.goto('/index.html#einstellungen'); await settle(page, 1200); await sw('einstellungen');
    fs.writeFileSync(path.join(OUT, 'konsole-zustaende.txt'), [...new Set(errors)].join('\n') || 'keine Konsolenfehler');
  });

  test('Bildschirmfotos mit leerer Datenbank (375x812)', async ({ page }) => {
    test.setTimeout(180000);
    await open(page, { fixture: false });
    await page.evaluate(() => BL.storeAdmin.clearAll());
    await page.evaluate(() => BL.backup.markStarted());   /* „Leer starten“ ist getippt: Erststart vorbei, Dock wieder da */
    await page.setViewportSize({ width: 375, height: 812 });
    for (const [tok, mine] of VIEWS) {
      if (!mine) continue;
      await page.goto('/index.html#' + tok);
      await settle(page, 1100);
      await page.screenshot({ path: path.join(OUT, `leer-${tok}-375.png`), fullPage: true });
      const sw = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      expect.soft(sw.sw, `Querscroll (leer) in ${tok}`).toBeLessThanOrEqual(sw.iw);
    }
  });

  test('Kontrast der Textfarben auf den Flächen >= 4,5:1', async ({ page }) => {
    await open(page, { fixture: false });
    const t = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      const out = {};
      ['--ink', '--ink2', '--g1', '--g3', '--accent-t', '--mint', '--coral', '--amber', '--violet', '--teal', '--surface', '--surface2', '--paper', '--wash', '--accent', '--accent-ink', '--mint-ink', '--coral-ink', '--amber-ink', '--violet-ink', '--teal-ink']
        .forEach((k) => { out[k] = cs.getPropertyValue(k).trim(); });
      return out;
    });
    const rows = [];
    const need = (fg, bg, min = 4.5) => { const r = ratio(t[fg], t[bg]); rows.push(`${fg} auf ${bg}: ${r.toFixed(2)}`); expect.soft(r, `${fg} auf ${bg}`).toBeGreaterThanOrEqual(min); };
    for (const bg of ['--surface', '--surface2', '--paper', '--wash']) { need('--ink', bg); need('--ink2', bg); need('--g1', bg); }
    for (const bg of ['--surface', '--paper']) { need('--accent-t', bg); need('--mint', bg); need('--coral', bg); need('--amber', bg); need('--violet', bg); need('--teal', bg); need('--g3', bg, 3); }
    need('--accent-ink', '--accent'); need('--mint-ink', '--mint'); need('--coral-ink', '--coral'); need('--amber-ink', '--amber'); need('--violet-ink', '--violet'); need('--teal-ink', '--teal');
    fs.writeFileSync(path.join(OUT, 'kontrast.txt'), rows.join('\n'));
  });

  test('Textkontrast aller sichtbaren Texte >= 4,5:1 (berechnet aus den dargestellten Farben, Bericht in kontrast-seiten.json)', async ({ page }) => {
    test.setTimeout(240000);
    await open(page);
    await page.setViewportSize({ width: 375, height: 812 });
    const result = {};
    const sweep = () => page.evaluate(() => {
      const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
      const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
      const L = (c) => { const k = [c.r, c.g, c.b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
      const paper = parse(getComputedStyle(document.documentElement).getPropertyValue('--paper').trim().startsWith('#') ? (() => { const h = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim().slice(1); return `rgb(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)})`; })() : 'rgb(15,20,27)');
      const parentOf = (el) => el.parentElement || (el.getRootNode() && el.getRootNode().host) || null;
      const bgOf = (el) => { const stack = []; let n = el; while (n) { const cs = getComputedStyle(n); const c = parse(cs.backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } n = parentOf(n); } let acc = paper; for (let i = stack.length - 1; i >= 0; i--) acc = over(stack[i], acc); return acc; };
      const opacityOf = (el) => { let o = 1, n = el; while (n) { o *= parseFloat(getComputedStyle(n).opacity); n = parentOf(n); } return o; };
      const out = []; const seen = new Set();
      const scan = (root) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let t; const els = new Set();
        while ((t = walker.nextNode())) { if (t.nodeValue.trim() && t.parentElement && !['SCRIPT', 'STYLE', 'OPTION'].includes(t.parentElement.tagName)) els.add(t.parentElement); }
        root.querySelectorAll('*').forEach((el) => { if (el.shadowRoot) scan(el.shadowRoot); });
        els.forEach((el) => {
          const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
          if (el.closest('[hidden]') || el.closest('.sprite') || el.closest('.host[hidden]')) return;
          const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
          if (el.disabled || el.closest(':disabled')) return;
          const op = opacityOf(el); const bg = bgOf(el); let fg = parse(cs.color); if (!fg) return;
          fg = over({ ...fg, a: fg.a * op }, bg);
          const l1 = L(fg), l2 = L(bg); const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          const px = parseFloat(cs.fontSize); const big = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
          const need = big ? 3 : 4.5;
          if (ratio < need) { const key = `${el.tagName}.${String(el.className).split(' ')[0]}|${cs.color}|${Math.round(ratio * 10)}`; if (!seen.has(key)) { seen.add(key); out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${el.textContent.trim().slice(0, 26)}" ${ratio.toFixed(2)} (${cs.color} auf rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)}))`); } }
        });
      };
      scan(document.body);
      return out;
    });
    for (const [tok, mine] of VIEWS) {
      if (!mine) continue;
      await page.goto('/index.html#' + tok);
      await settle(page, tok === 'koerper' ? 2500 : 1300);
      result[tok] = await sweep();
    }
    fs.writeFileSync(path.join(OUT, 'kontrast-seiten.json'), JSON.stringify(result, null, 1));
    const total = Object.values(result).reduce((n, a) => n + a.length, 0);
    expect(total, 'Texte unter 4,5:1: ' + JSON.stringify(result)).toBe(0);
  });

  test('Schriften lokal, keine Google-Fonts, keine Hellmodus-Palette in Modul-CSS', async ({ page }) => {
    const external = [];
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
    await open(page, { fixture: false });
    await settle(page, 800);
    expect(external, 'externe Anfragen').toEqual([]);
    const fonts = await page.evaluate(async () => {
      await Promise.all(['700 16px Inter', '500 12px "JetBrains Mono"', 'italic 400 20px "Instrument Serif"'].map((f) => document.fonts.load(f)));
      await document.fonts.ready;
      return { inter: document.fonts.check('700 16px Inter'), mono: document.fonts.check('500 12px "JetBrains Mono"'), serif: document.fonts.check('italic 400 20px "Instrument Serif"') };
    });
    expect(fonts).toEqual({ inter: true, mono: true, serif: true });
    const html = await page.evaluate(() => document.documentElement.outerHTML);
    expect(html).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
    for (const id of MY_PANES) {
      const css = await page.evaluate((i) => { const t = document.getElementById('tpl-' + i); return t ? t.innerHTML : ''; }, id);
      expect(css, `Vorlage tpl-${id} fehlt`).not.toBe('');
      expect(css, `${id}: prefers-color-scheme`).not.toMatch(/prefers-color-scheme/);
      expect(css, `${id}: Palette in :host`).not.toMatch(/:host\s*\{[^}]*--(bg|surface|ink|line|panel)\s*:/);
      expect(css, `${id}: data-theme`).not.toMatch(/data-theme/);
    }
  });

  test('Reduzierte Bewegung schaltet Animationen ab', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const bad = [];
    for (const tok of ['uebersicht', 'ziele', 'training', 'ernaehrung', 'blutwerte']) {
      await page.goto('/index.html#' + tok);
      await settle(page, 700);
      const found = await page.evaluate(() => {
        const out = [];
        const scan = (root) => root.querySelectorAll('*').forEach((el) => {
          if (el.shadowRoot) scan(el.shadowRoot);
          const cs = getComputedStyle(el);
          if (cs.animationName !== 'none') {
            const d = Math.max(...cs.animationDuration.split(',').map((x) => parseFloat(x) * (x.includes('ms') ? 0.001 : 1)));
            const n = cs.animationIterationCount.split(',').some((x) => x.trim() === 'infinite');
            if (d > 0.02 || n) out.push((el.id || el.className || el.tagName) + ' ' + cs.animationName + ' ' + cs.animationDuration + ' ' + cs.animationIterationCount);
          }
          const td = Math.max(...cs.transitionDuration.split(',').map((x) => parseFloat(x) * (x.includes('ms') ? 0.001 : 1)));
          if (td > 0.02) out.push((el.id || el.className || el.tagName) + ' transition ' + cs.transitionDuration);
        });
        scan(document);
        return out.slice(0, 12);
      });
      found.forEach((f) => bad.push(tok + ': ' + f));
    }
    expect(bad, 'Animationen trotz prefers-reduced-motion').toEqual([]);
  });

  test('Dock: fünf Plätze (Heute, drei Bereiche, Coach), Lupe und Mehr-Knopf in der App-Bar, Mehr mit Einstellungen, Hash-Navigation', async ({ page }) => {
    await open(page);
    const dock = page.locator('#tabs > *');
    await expect(dock).toHaveCount(5);
    const labels = (await dock.allInnerTexts()).map((t) => t.trim());
    expect(labels[0].toLowerCase()).toBe('heute');
    expect(labels[4].toLowerCase()).toBe('coach');
    const box = await page.locator('#dock').boundingBox();
    expect(box.y + box.height).toBeGreaterThan(780); expect(box.y + box.height).toBeLessThanOrEqual(812 - 8); /* sitzt unten; seit D2 schwebend mit Abstand zum Rand */
    for (const b of await dock.all()) { const r = await b.boundingBox(); expect(r.height, 'Dock-Ziel zu niedrig').toBeGreaterThanOrEqual(44); expect(r.width).toBeGreaterThanOrEqual(44); }
    /* Profil-Knopf oben rechts statt „Mehr“ im Dock */
    expect(await page.locator('#tab-mehr').count()).toBe(0);
    const pr = await page.locator('#ab-profil').boundingBox();
    expect(pr.width).toBeGreaterThanOrEqual(44); expect(pr.height).toBeGreaterThanOrEqual(44);
    expect(pr.x + pr.width, 'Profil-Knopf rechts').toBeGreaterThan(330); expect(pr.y).toBeLessThan(80);
    const su = await page.locator('#ab-suche').boundingBox();   /* 1.7: Lupe links neben dem Mehr-Knopf */
    expect(su.width).toBeGreaterThanOrEqual(44); expect(su.height).toBeGreaterThanOrEqual(44); expect(su.x + su.width).toBeLessThanOrEqual(pr.x);
    await page.locator('#ab-profil').click();
    await page.waitForFunction(() => { const h = document.getElementById('host-pr'); return h && !h.hidden; });
    const items = await page.locator('#host-pr .rows:not(#pSucheBox) .row b').allInnerTexts();
    expect(items.join(' ')).toMatch(/Einstell/);
    expect(items.length).toBeGreaterThanOrEqual(4);
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, 'profil-375.png') });
    /* Hash-Navigation */
    await page.goto('/index.html#training');
    await page.waitForFunction(() => { const h = document.getElementById('host-tl'); return h && !h.hidden; });
    await expect(page.locator('#host-ov')).toBeHidden();
    expect(await page.evaluate(() => location.hash)).toBe('#training');
    await page.goto('/index.html#blutwerte');
    await page.waitForFunction(() => { const h = document.getElementById('host-bw'); return h && !h.hidden; });
    /* Klick auf Dock-Eintrag ändert den Hash */
    const first = page.locator('#tabs > *').first();
    await first.click();
    await page.waitForFunction(() => location.hash.length > 1);
    /* Profil -> Einstellungen (Liste mit Unterseiten) */
    await page.locator('#ab-profil').click();
    await page.locator('#host-pr [data-row="einstellungen"]').click();   /* 1.7: Zeile in der Gruppe „App“ (die versteckte Suchzeile enthält ebenfalls „Einstell“) */
    await page.waitForFunction(() => { const h = document.getElementById('host-st'); return h && !h.hidden; });
    await expect(page.locator('#host-st #stList')).toBeVisible();
    /* Tastatur: Pfeiltasten wandern durch das Dock */
    await page.locator('#tabs .dk').first().focus();
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe((await dock.nth(1).getAttribute('id')) || '');
  });

  test('Keine Überlappung der Aktionsleiste mit dem Dock, Sicherheitsabstand unten', async ({ page }) => {
    await open(page);
    await page.goto('/index.html#training');
    await settle(page);
    const r = await page.evaluate(() => {
      const dock = document.getElementById('dock').getBoundingClientRect();
      const bar = document.getElementById('host-tl').shadowRoot.getElementById('bar');
      const b = bar && bar.getBoundingClientRect();
      return { dockTop: dock.top, barBottom: b ? b.bottom : null, dockh: getComputedStyle(document.documentElement).getPropertyValue('--dockh') };
    });
    if (r.barBottom !== null && r.barBottom > 0) expect(r.barBottom).toBeLessThanOrEqual(r.dockTop + 1);
    expect(parseFloat(r.dockh)).toBeGreaterThan(50);
  });

  test('Tippziele >= 44 px in den eigenen Ansichten (Bericht in touch-ziele.json)', async ({ page }) => {
    test.setTimeout(180000);
    await open(page);
    await page.setViewportSize({ width: 375, height: 812 });
    const all = {};
    for (const [tok, mine] of VIEWS) {
      if (!mine) continue;
      await page.goto('/index.html#' + tok);
      await settle(page, 1200);
      all[tok] = await scanTouch(page);
    }
    fs.writeFileSync(path.join(OUT, 'touch-ziele.json'), JSON.stringify(all, null, 1));
    const total = Object.values(all).reduce((n, a) => n + a.length, 0);
    expect(total, 'zu kleine Tippziele: ' + JSON.stringify(all)).toBe(0);
  });

  /* ---------- Phase 2: Coach, Blätter, Fotos, Import ---------- */
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const IMP_ROWS = [
    { marker_name: 'Testosteron gesamt', wert: 5.2, einheit: 'ng/ml', datum: '2025-04-02', labor: 'Testlabor', ref_lo: 2.5, ref_hi: 8.4 },
    { marker_name: 'ALT (GPT)', wert: 30, einheit: 'U/l', datum: '2025-03-10', labor: 'Testlabor' },
    { marker_name: 'Vitamin-D-Spiegel (Speichel)', wert: 40, einheit: 'nmol/l', datum: '2025-04-02', labor: 'Testlabor' }
  ];
  const noScroll = async (page, name) => {
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect.soft(r.sw, `Querscroll in ${name}`).toBeLessThanOrEqual(r.iw);
  };

  for (const [w, h] of [[375, 812], [1024, 768]]) {
    test(`Zustände Coach (${w}): Einwilligung, Chat mit Vorschlag und Import-Vorschau, Chats-, Melden- und Premium-Blatt`, async ({ page }) => {
      test.setTimeout(180000);
      await page.setViewportSize({ width: w, height: h });
      const errors = await openApp(page);
      await page.evaluate(() => BL.backup.markStarted());
      const shot = async (name) => { await page.waitForTimeout(600); await page.screenshot({ path: path.join(OUT, `zustand-${name}-${w}.png`) }); };
      const touch = async (name) => { if (w === 375) expect.soft(await scanTouch(page), `Tippziele < 44 px: ${name}`).toEqual([]); };
      await goTo(page, 'coach');
      await expect(co(page).locator('#msgs')).toBeVisible();
      await page.waitForFunction(() => BL.nav.root('co') && BL.nav.root('co').getElementById('chatTitle'));
      await shot('coach-leer'); await touch('Coach leer'); await noScroll(page, 'Coach leer');

      /* Einwilligung: erste Frage ohne Zustimmung öffnet das Blatt */
      await setMock(page, ['Hallo, wie kann ich helfen?']);
      await sendText(page, 'Hallo Coach');
      await expect(page.locator('[data-blg="consent"]')).toBeVisible({ timeout: 10000 });
      await shot('einwilligung'); await touch('Einwilligungsblatt');
      const sheetBox = await page.locator('.blg-sheet').boundingBox();
      expect(sheetBox.y + sheetBox.height, 'Einwilligungsblatt sitzt unten').toBeGreaterThanOrEqual(h - 2);
      const cb = await page.locator('[data-blg-act="accept"]').boundingBox();
      expect(cb.y + cb.height, 'Knöpfe der Einwilligung im Bild').toBeLessThanOrEqual(h);
      await page.locator('[data-blg-act="accept"]').click();
      await expect(co(page).locator('#msgs')).toContainText('wie kann ich helfen', { timeout: 15000 });
      await idle(page);

      /* Vorschlag und Import-Vorschau */
      await setMock(page, [
        { toolCalls: [{ name: 'set_config', input: { patch: { labels: { brand: 'Mein Cockpit' } } } }] },
        'Ich schlage vor, den **Namen** der App zu ändern:\n\n- Titel: Mein Cockpit\n- Der Rest bleibt gleich\n\nPasst das für dich?'
      ]);
      await sendText(page, 'Nenn die App bitte Mein Cockpit.');
      await expect(co(page).locator('.prop[data-tool="set_config"]')).toBeVisible({ timeout: 20000 });
      await idle(page);
      await setMock(page, [
        { toolCalls: [{ name: 'propose_import', input: { kind: 'werte', quelle: 'Testlabor', rows: IMP_ROWS, hinweise: ['Seite 2 war unscharf'] } }] },
        'Ich habe drei Zeilen erkannt. Bitte prüfe die Vorschau.'
      ]);
      await co(page).locator('#fileIn').setInputFiles({ name: 'befund.png', mimeType: 'image/png', buffer: PNG });
      await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
      await co(page).locator('#kinds [data-kind="werte"]').click();
      await shot('coach-anhang'); await touch('Coach mit Anhang');
      await sendText(page, 'Bitte lies den Befund ein.');
      const imp = co(page).locator('.prop[data-tool="propose_import"]');
      await expect(imp).toBeVisible({ timeout: 20000 });
      await idle(page);
      await shot('coach-chat'); await touch('Coach mit Vorschlägen'); await noScroll(page, 'Coach mit Vorschlägen');
      /* Die Eingabe überdeckt das Dock nicht */
      const cmp = await page.evaluate(() => {
        const c = BL.nav.root('co').querySelector('.compose').getBoundingClientRect(), d = document.getElementById('dock').getBoundingClientRect();
        return { composeBottom: c.bottom, dockTop: d.top };
      });
      expect(cmp.composeBottom, 'Eingabe liegt über dem Dock').toBeLessThanOrEqual(cmp.dockTop + 1);
      await imp.scrollIntoViewIfNeeded();
      await imp.screenshot({ path: path.join(OUT, `zustand-coach-import-${w}.png`) });

      /* Chats-Blatt, Melden-Blatt */
      await co(page).locator('#chats').click();
      await expect(co(page).locator('.sheet')).toBeVisible();
      await shot('coach-chats'); await touch('Chats-Blatt');
      await co(page).locator('[data-act="close"]').first().click();
      const rep = co(page).locator('[data-act="report"]').first();
      await rep.scrollIntoViewIfNeeded(); await rep.click();
      await expect(co(page).locator('#repReason')).toBeVisible();
      await shot('coach-melden'); await touch('Melden-Blatt');
      await co(page).locator('[data-act="close"]').first().click();

      /* Premium-Blatt und Sperrkarte */
      await page.evaluate(() => BL.premium.setTiers({ coach_import: 'premium' }));
      /* „Einlesen als“ erscheint nur mit Anhang (der vorige ist mit dem Senden weg) */
      await co(page).locator('#fileIn').setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: PNG });
      await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
      await co(page).locator('#kinds [data-kind="trainingsplan"]').click();
      await expect(page.locator('[data-premium-sheet]')).toBeVisible();
      await shot('premium'); await touch('Premium-Blatt');
      await page.locator('[data-blp="close"]').click();
      await page.evaluate(() => { BL.nav.root('co').getElementById('msgs').innerHTML = BL.premium.lockHtml('coach_import'); });
      await shot('sperrkarte'); await touch('Sperrkarte');
      await page.evaluate(() => BL.premium.setTiers({}));
      expect(errors.filter((e) => !/Failed to load resource/.test(e)), 'Konsolenfehler').toEqual([]);
    });
  }

  for (const [w, h] of [[375, 812], [1024, 768]]) {
    test(`Zustände Fotos, Datenabruf, Einstellungen (${w}): Fotos mit Vergleich, Auswertung und Großansicht`, async ({ page }) => {
      test.setTimeout(180000);
      await page.setViewportSize({ width: w, height: h });
      const errors = await open(page);
      const shot = async (name, full) => { await settle(page, 700); await page.screenshot({ path: path.join(OUT, `zustand-${name}-${w}.png`), fullPage: !!full }); };
      const mk = (a, b) => page.evaluate(([a, b]) => { const c = document.createElement('canvas'); c.width = 120; c.height = 160; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 160); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 120, 160); x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.arc(60, 40, 18, 0, 7); x.fill(); x.fillRect(38, 62, 44, 70); return c.toDataURL('image/jpeg', 0.7); }, [a, b]);
      const u1 = await mk('#456', '#234'), u2 = await mk('#567', '#345');
      await page.evaluate(async ([u1, u2]) => {
        const s = await BL.store('fo_');
        for (const [date, time, pose, u] of [['2025-05-01', '0800', 'vorne', u1], ['2025-05-01', '0801', 'links', u1], ['2025-05-01', '0802', 'hinten', u1], ['2025-06-01', '0800', 'vorne', u2], ['2025-06-01', '0801', 'links', u2], ['2025-06-01', '0802', 'hinten', u2]]) {
          const id = date + '_' + time + '_' + pose;
          await s.collection('img').doc(id).set({ img: u, w: 120, h: 160 });
          await s.collection('meta').doc(id).set({ date, time, pose, shot: 1, thumb: u, w: 120, h: 160, at: Date.now() });
        }
      }, [u1, u2]);
      await grantConsent(page);
      await setMock(page, ['**Vorne:** kaum Veränderung.\n\n**Links:** etwas mehr Definition im Schulterbereich.\n\nDas ist eine Einschätzung, keine Diagnose.']);
      await goTo(page, 'fotos');
      await expect(page.locator('#host-fo #days .day')).toHaveCount(2, { timeout: 10000 });
      await shot('fotos', true); await noScroll(page, 'Fotos');
      if (w === 375) expect.soft(await scanTouch(page), 'Tippziele < 44 px in Fotos').toEqual([]);
      /* Vergleich nebeneinander statt untereinander */
      const figs = await page.evaluate(() => [...document.getElementById('host-fo').shadowRoot.querySelectorAll('#cmp figure')].map((f) => { const r = f.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y) }; }));
      expect(figs.length).toBe(2);
      expect(figs[1].y, 'Start und Neueste stehen nebeneinander').toBe(figs[0].y);
      await page.locator('#host-fo #eval').click();
      await expect(page.locator('#host-fo #evout')).toContainText('etwas mehr Definition', { timeout: 15000 });
      await shot('fotos-auswertung', true);
      await page.locator('#host-fo .thumbs button').first().click();
      await expect(page.locator('#host-fo #lb')).toBeVisible();
      await shot('fotos-grossansicht');
      if (w === 375) expect.soft(await scanTouch(page), 'Tippziele < 44 px in der Großansicht').toEqual([]);
      await page.keyboard.press('Escape');
      expect(errors.filter((e) => !/Failed to load resource/.test(e)), 'Konsolenfehler').toEqual([]);
    });
  }

  test('Erststart: Einrichtung allein (Dock verborgen), Datenabruf und Pulszonen starten erst nach „firstrun:done“; danach Übersicht', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await open(page, { fixture: false });
    const shot = async (name, w) => { await settle(page, 600); await page.screenshot({ path: path.join(OUT, `zustand-${name}-${w}.png`), fullPage: true }); };
    for (const [w, h] of [[375, 812], [1024, 768]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForFunction(() => BL.firstRun === true);
      await expect(page.locator('#dock')).toBeHidden();
      await expect(page.locator('#host-ob .ob-card[data-card="priv"]')).toBeVisible();
      await shot('einrichtung-erststart', w);
      await noScroll(page, `Erststart ${w}`);
      if (w === 375) expect.soft(await scanTouch(page), 'Tippziele < 44 px im Erststart').toEqual([]);
    }
    await page.setViewportSize({ width: 375, height: 812 });
    /* Verzögerte Starts: nach 4,5 s hätte hc seine Quelle schon eingetragen, wenn es gestartet wäre */
    await settle(page, 4500);
    const before = await page.evaluate(() => BL.nav.root('hc').getElementById('srcName').textContent);
    expect(before, 'hc darf im Erststart nicht starten').toBe('Health Connect');
    await page.locator('#host-ob .ob-card:not(.out) [data-a="next"]').click();
    await page.locator('#host-ob .ob-card:not(.out) [data-a="neu"]').click();
    /* Paket A: erst die Karte „Was willst du nutzen?“ (Alles einschalten, Sperre 1,5 s), dann wie bisher */
    await expect(page.locator('#host-ob .ob-card:not(.out)')).toHaveAttribute('data-card', 'fokus');
    await page.locator('#host-ob .ob-card:not(.out) [data-a="alle"]').click();
    await page.waitForTimeout(1600);
    await expect(page.locator('#host-ob .ob-card:not(.out)')).toHaveAttribute('data-card', 'health');
    expect(await page.evaluate(() => BL.nav.root('hc').getElementById('srcName').textContent), 'hc startet auch in der Einrichtung noch nicht').toBe('Health Connect');
    await page.locator('#host-ob #obLater').click();
    await expect(page.locator('#dock')).toBeVisible({ timeout: 10000 });
    await shot('einrichtung-pausiert', 375);
    await page.waitForFunction(() => BL.nav.root('hc').getElementById('srcName').textContent !== 'Health Connect', null, { timeout: 8000 });
    expect(errors.filter((e) => !/Failed to load resource/.test(e)), 'Konsolenfehler').toEqual([]);
  });

  for (const [w, h] of [[375, 812], [1024, 768]]) {
    test(`Import-Vorschau einer Sicherungsdatei (${w})`, async ({ page }) => {
      test.setTimeout(120000);
      await page.setViewportSize({ width: w, height: h });
      const errors = await open(page);
      await page.evaluate(async () => {
        const e = await BL.backup.exportAll({});
        BL.files.pickFiles = async () => [{ name: 'baseline-export-test.json', text: e.json }];
      });
      await page.goto('/index.html#import'); await settle(page, 1200);
      await expect(page.locator('#host-im #c-export')).toBeVisible();
      await settle(page, 400); await page.screenshot({ path: path.join(OUT, `zustand-import-${w}.png`), fullPage: true });
      if (w === 375) expect.soft(await scanTouch(page), 'Tippziele < 44 px im Import').toEqual([]);
      await page.locator('#host-im #btn-datei').click();
      await expect(page.locator('#host-im #s-vorschau')).toBeVisible({ timeout: 10000 });
      await page.locator('#host-im input[value="ersetzen"]').check({ force: true });
      await expect(page.locator('#host-im #l-bestaetigt')).toBeVisible();
      await settle(page, 400); await page.screenshot({ path: path.join(OUT, `zustand-import-vorschau-${w}.png`), fullPage: true });
      await noScroll(page, `Import-Vorschau ${w}`);
      if (w === 375) expect.soft(await scanTouch(page), 'Tippziele < 44 px in der Vorschau').toEqual([]);
      expect(errors.filter((e) => !/Failed to load resource/.test(e)), 'Konsolenfehler').toEqual([]);
    });
  }

  test('Blutwerte: kein Querscroll bei 320, 360 und 375 px, auch mit geöffnetem Hinweis, Marker und Formular', async ({ page }) => {
    test.setTimeout(120000);
    await open(page);
    const out = {};
    for (const w of [320, 360, 375]) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.goto('/index.html#blutwerte'); await settle(page, 1400);
      const probe = async (name) => { const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); out[`${w}-${name}`] = r.sw; expect.soft(r.sw, `Querscroll Blutwerte ${w} ${name}`).toBeLessThanOrEqual(r.iw); };
      await probe('start');
      const click = async (sel) => { const l = page.locator('#host-bw ' + sel).first(); if (await l.count()) await l.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(400); };
      await click('details.aniva-prep summary'); await probe('hinweis');
      await click('#aniva-go'); await probe('aniva');
      await click('#list button'); await probe('marker');
      await click('button:has-text("Marker")'); await probe('neuer-marker');
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await probe('unten');
    }
    fs.writeFileSync(path.join(OUT, 'blutwerte-scrollbreite.json'), JSON.stringify(out, null, 1));
  });
});
