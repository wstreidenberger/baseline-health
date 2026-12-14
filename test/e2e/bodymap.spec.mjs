/* WP-E: Körperkarte BL.bodymap (Muskel-Spiegel im Trainingsmodul, Übungs-Sheet).
   Geprüft werden: alle 13 Gruppen sind auf der Karte vertreten und antippbar, Mann und Frau rendern (und unterscheiden sich),
   der Umschalter erscheint nur ohne Geschlechtsangabe im Profil, Tippen wählt den Muskel, Kontrast der Legende, keine Konsolenfehler.
   Bilder und die Vorschau für die Abnahme landen in test-results/bodymap/ (je Figur, Ansicht und Größe; dazu vorschau.html/.png).
   Besitzer: WP-E. Alle Daten sind synthetisch (test/fixtures/export-sample.json). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/bodymap');
fs.mkdirSync(OUT, { recursive: true });

const GROUPS = ['Brust', 'Schultern', 'Hintere Schulter', 'Bizeps', 'Trizeps', 'Latissimus', 'Oberer Rücken', 'Unterer Rücken', 'Bauch', 'Quadrizeps', 'Adduktoren', 'Gesäß', 'Beinbeuger'];
/* Beispielwerte in Einheiten des Muskel-Spiegels; mit den Schwellen des Trainingsmoduls (lvlS) kommen alle fünf Stufen vor */
const SAMPLE = { 'Brust': 4.6, 'Schultern': 2.7, 'Hintere Schulter': 1.5, 'Bizeps': 0.7, 'Trizeps': 3.0, 'Latissimus': 5.2, 'Oberer Rücken': 1.1, 'Unterer Rücken': 0.6,
  'Bauch': 0.45, 'Quadrizeps': 2.3, 'Adduktoren': 0.1, 'Gesäß': 1.8, 'Beinbeuger': 0.2 };
const LVL_TXT = { '': 'kaum', l1: 'niedrig', l2: 'mittel', l3: 'hoch', l4: 'sehr hoch' };
const lvlS = (x) => (x < 0.3 ? '' : x < 1 ? 'l1' : x < 2 ? 'l2' : x < 3.5 ? 'l3' : 'l4');
const TOKENS = ['--paper', '--surface', '--surface2', '--line', '--line2', '--ink', '--ink2', '--g1', '--g2', '--g3', '--accent', '--accent-l', '--mint', '--amber', '--coral', '--violet', '--teal'];

function lum(hex) {
  const m = hex.trim().replace('#', '');
  const v = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a, b) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }
/* rgb(r, g, b) aus getComputedStyle -> #rrggbb */
function hex(c) {
  const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return String(c).trim();
  const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return '#' + p.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
}

async function openApp(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && window.BL.bodymap && window.BL.config && window.BL.storeAdmin && window.BL.nav);
  return errors;
}

/* Profil-Geschlecht setzen und gemerkte Figurwahl löschen */
async function setSex(page, g) {
  await page.evaluate(async (v) => {
    await BL.config.save({ profile: { geschlecht: v } });
    try { localStorage.removeItem('bl.bodymap.figur'); } catch (e) { /* egal */ }
  }, g);
}

/* Fixture laden, Trainingsansicht öffnen, bis die Karte des Muskel-Spiegels steht */
async function openSpiegel(page, g) {
  const errors = await openApp(page);
  await loadFixture(page, { reload: false });
  await setSex(page, g);
  await page.goto('/index.html#training');
  await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
  await expect(page.locator('#host-tl .bm-wrap')).toHaveCount(1, { timeout: 15000 });
  await openSpiegelFold(page);
  await page.waitForTimeout(900);   /* Einblend-Animation der Ansicht abwarten */
  return errors;
}
/* D3 T: Der Muskel-Spiegel liegt auf Start in der Faltzeile „Muskel-Spiegel“ (Startzustand zu); nach jedem Laden öffnen */
async function openSpiegelFold(page) {
  const sum = page.locator('#host-tl details[data-pd="mus"]:not([open]) > summary');
  if (await sum.count()) await sum.click();
  await expect(page.locator('#host-tl details[data-pd="mus"]')).toHaveAttribute('open', '');
}

/* Ein Punkt im Inneren der Fläche, an dem tatsächlich diese Fläche getroffen wird (nicht von einer anderen verdeckt), in Fensterkoordinaten */
async function hitPoint(loc) {
  return loc.evaluate(async (el) => {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const bb = el.getBBox(), ctm = el.getScreenCTM(), root = el.getRootNode();
    const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2, N = 24;
    let best = null;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = bb.x + bb.width * i / N, y = bb.y + bb.height * j / N;
      if (!el.isPointInFill(new DOMPoint(x, y))) continue;
      const p = new DOMPoint(x, y).matrixTransform(ctm);
      if (root.elementFromPoint(p.x, p.y) !== el) continue;
      const d = (x - cx) ** 2 + (y - cy) ** 2;
      if (!best || d < best.d) best = { d, x: p.x, y: p.y };
    }
    return best && { x: best.x, y: best.y, d: best.d };
  });
}

/* Gesamtbreite einer Menge von Flächen (Vorderansicht) in SVG-Einheiten */
function widthOf(page, fig, view, group) {
  return page.evaluate(({ fig, view, group }) => {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:0;top:0;width:400px';
    host.innerHTML = BL.bodymap.svg(view, {}, { figur: fig });
    document.body.appendChild(host);
    let x0 = Infinity, x1 = -Infinity;
    host.querySelectorAll('[data-m="' + group + '"]').forEach((p) => { const b = p.getBBox(); x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x + b.width); });
    host.remove();
    return x1 - x0;
  }, { fig, view, group });
}

test.describe('Körperkarte BL.bodymap', () => {
  test('Schnittstelle: Flächen, Gruppen, genau eine Gruppe je Fläche, gültige Pfade', async ({ page }) => {
    const errors = await openApp(page);
    const info = await page.evaluate(() => {
      const B = BL.bodymap, ids = B.REGIONS.map((r) => r.id);
      const out = { n: B.REGIONS.length, dupIds: ids.filter((x, i) => ids.indexOf(x) !== i), badGroup: B.REGIONS.filter((r) => r.group && B.GROUPS.indexOf(r.group) < 0).map((r) => r.id),
        badView: B.REGIONS.filter((r) => r.view !== 'f' && r.view !== 'b').map((r) => r.id), groups: B.GROUPS.slice(), neutral: B.REGIONS.filter((r) => !r.group).length,
        perGroup: {}, svg: {} };
      B.GROUPS.forEach((g) => { out.perGroup[g] = B.REGIONS.filter((r) => r.group === g).map((r) => r.view + ':' + r.id); });
      ['m', 'w'].forEach((fig) => ['f', 'b'].forEach((v) => {
        const host = document.createElement('div'); host.innerHTML = B.svg(v, {}, { figur: fig }); const s = host.firstChild;
        const ds = [...s.querySelectorAll('path')].map((p) => p.getAttribute('d'));
        out.svg[fig + v] = { paths: ds.length, bad: ds.filter((d) => !d || /NaN|undefined|Infinity/.test(d)).length, areas: s.querySelectorAll('[data-m]').length, neutral: s.querySelectorAll('.bm-n').length, viewBox: s.getAttribute('viewBox') };
      }));
      return out;
    });
    expect(info.groups).toEqual(GROUPS);
    expect(info.dupIds, 'doppelte Flächen-IDs').toEqual([]);
    expect(info.badGroup, 'Fläche mit unbekannter Gruppe').toEqual([]);
    expect(info.badView).toEqual([]);
    expect(info.neutral, 'neutrale Flächen (Unterarm, Wade, Schienbein …)').toBeGreaterThan(8);
    for (const g of GROUPS) expect(info.perGroup[g].length, `Gruppe ${g}: Flächen in Vorder- oder Rückansicht`).toBeGreaterThanOrEqual(1);
    for (const k of ['mf', 'mb', 'wf', 'wb']) {
      expect(info.svg[k].bad, `ungültige Pfade ${k}`).toBe(0);
      expect(info.svg[k].areas, `Flächen mit Gruppe ${k}`).toBeGreaterThan(10);
      expect(info.svg[k].neutral).toBeGreaterThan(2);
      expect(info.svg[k].viewBox).toBe('0 0 220 440');
    }
    fs.writeFileSync(path.join(OUT, 'zuordnung.json'), JSON.stringify({ gruppen: info.perGroup, neutral: info.neutral }, null, 1));
    expect(errors).toEqual([]);
  });

  test('Unterer Rücken: Rückenstrecker (erec) gehört zur Gruppe, Rumänisches Kreuzheben zählt ihn als Hilfsmuskel', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(() => ({
      mus: BL.exvis.muscles['Rumänisches Kreuzheben Kurzhantel'],
      grp: BL.exvis.MUSCLES.indexOf('Unterer Rücken') === BL.exvis.MUSCLES.indexOf('Oberer Rücken') + 1,
      svg: ['m', 'w'].map((f) => { const h = document.createElement('div'); h.innerHTML = BL.bodymap.svg('b', { 'Unterer Rücken': 2 }, { figur: f }); return h.querySelectorAll('[data-m="Unterer Rücken"]').length; }),
    }));
    expect(r.mus['Unterer Rücken']).toBe(0.5);
    expect(r.grp).toBe(true);
    expect(r.svg[0]).toBeGreaterThan(0);
    expect(r.svg[1]).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('alle 13 Gruppen sind in der Karte vorhanden (Vorder- oder Rückansicht, beide Figuren, links und rechts gespiegelt)', async ({ page }) => {
    const errors = await openApp(page);
    const res = await page.evaluate((groups) => {
      const out = {};
      ['m', 'w'].forEach((fig) => {
        const host = document.createElement('div');
        host.innerHTML = BL.bodymap.svg('f', {}, { figur: fig }) + BL.bodymap.svg('b', {}, { figur: fig });
        groups.forEach((g) => {
          const f = host.querySelectorAll('svg.bm-f [data-m="' + g + '"]').length, b = host.querySelectorAll('svg.bm-b [data-m="' + g + '"]').length;
          out[fig + ':' + g] = { f, b };
        });
      });
      return out;
    }, GROUPS);
    for (const fig of ['m', 'w']) for (const g of GROUPS) {
      const r = res[fig + ':' + g];
      expect(r.f + r.b, `${fig} ${g}: Flächen`).toBeGreaterThanOrEqual(1);
      expect(r.f % 2, `${fig} ${g}: Vorderansicht links/rechts paarig`).toBe(0);
      expect(r.b % 2, `${fig} ${g}: Rückansicht links/rechts paarig`).toBe(0);
    }
    expect(errors).toEqual([]);
  });

  test('beide Figuren rendern; die Frau hat schmalere Schultern und breitere Hüften', async ({ page }) => {
    const errors = await openApp(page);
    const wm = await widthOf(page, 'm', 'f', 'Schultern'), ww = await widthOf(page, 'w', 'f', 'Schultern');
    const gm = await widthOf(page, 'm', 'b', 'Gesäß'), gw = await widthOf(page, 'w', 'b', 'Gesäß');
    const qm = await widthOf(page, 'm', 'f', 'Quadrizeps'), qw = await widthOf(page, 'w', 'f', 'Quadrizeps');
    fs.writeFileSync(path.join(OUT, 'proportionen.json'), JSON.stringify({ schultern: { m: wm, w: ww, verhaeltnis: ww / wm }, gesaess: { m: gm, w: gw, verhaeltnis: gw / gm }, quadrizeps: { m: qm, w: qw, verhaeltnis: qw / qm } }, null, 1));
    expect(ww / wm, 'Schulterbreite Frau/Mann').toBeLessThan(0.95);
    expect(ww / wm).toBeGreaterThan(0.75);
    expect(gw / gm, 'Gesäßbreite Frau/Mann').toBeGreaterThan(1.0);
    const svgs = await page.evaluate(() => ({ m: BL.bodymap.svg('f', {}, { figur: 'm' }), w: BL.bodymap.svg('f', {}, { figur: 'w' }) }));
    expect(svgs.m).toContain('data-figur="m"'); expect(svgs.w).toContain('data-figur="w"');
    expect(svgs.m).not.toBe(svgs.w);
    expect(errors).toEqual([]);
  });

  test('Umschalter Mann/Frau: erscheint bei Geschlecht "d" und ohne Angabe, nicht bei "m"/"w"; Wahl wird gemerkt und überlebt das Neuladen', async ({ page }) => {
    const errors = await openSpiegel(page, 'd');
    const host = page.locator('#host-tl');
    await expect(host.locator('.bm-sw button')).toHaveCount(2);
    await expect(host.locator('.bm-sw button[data-bmfig="m"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(host.locator('svg.bm[data-figur="m"]')).toHaveCount(2);
    /* Tippziel mindestens 44 px */
    for (const f of ['m', 'w']) {
      /* Layoutmaß (nicht von Einblend-Animationen der Ansicht verzerrt) */
      const box = await host.locator(`.bm-sw button[data-bmfig="${f}"]`).evaluate((b) => ({ width: b.offsetWidth, height: b.offsetHeight }));
      expect(box.height, `Höhe ${f}`).toBeGreaterThanOrEqual(44); expect(box.width, `Breite ${f}`).toBeGreaterThanOrEqual(44);
    }
    await host.locator('.bm-sw button[data-bmfig="w"]').click();
    await expect(host.locator('svg.bm[data-figur="w"]')).toHaveCount(2);
    await expect(host.locator('.bm-sw button[data-bmfig="w"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('bl.bodymap.figur'))).toBe('w');
    /* Auswahl bleibt beim Umschalten erhalten */
    await host.locator('.spsel').scrollIntoViewIfNeeded();
    const p = await hitPoint(host.locator('svg.bm-f [data-m="Brust"]').first());
    expect(p, 'Brust antippbar').toBeTruthy();
    await page.mouse.click(p.x, p.y);
    await expect(host.locator('.spsel b')).toHaveText('Brust');
    await host.locator('.bm-sw button[data-bmfig="m"]').click();
    await expect(host.locator('svg.bm[data-figur="m"]')).toHaveCount(2);
    await expect(host.locator('svg.bm-f [data-m="Brust"].sel')).toHaveCount(await host.locator('svg.bm-f [data-m="Brust"]').count());
    expect(await host.locator('svg.bm-f [data-m="Brust"]').count(), 'Brust: Flächen in der Vorderansicht (links und rechts)').toBeGreaterThanOrEqual(2);
    await host.locator('.bm-sw button[data-bmfig="w"]').click();
    /* Neuladen: Wahl bleibt */
    await page.reload();
    await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
    await expect(host.locator('.bm-wrap')).toHaveCount(1, { timeout: 15000 });
    await openSpiegelFold(page);
    await expect(host.locator('svg.bm[data-figur="w"]')).toHaveCount(2);
    await expect(host.locator('.bm-sw button[data-bmfig="w"]')).toHaveAttribute('aria-pressed', 'true');

    /* ohne Angabe im Profil: ebenfalls Umschalter */
    await setSex(page, '');
    await page.reload();
    await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
    await expect(host.locator('.bm-wrap')).toHaveCount(1, { timeout: 15000 });
    await openSpiegelFold(page);
    await expect(host.locator('.bm-sw button')).toHaveCount(2);
    await expect(host.locator('svg.bm[data-figur="m"]')).toHaveCount(2);   /* Standard: Mann */

    /* festes Geschlecht: kein Umschalter, die Figur folgt dem Profil (auch gegen eine gemerkte andere Wahl) */
    for (const [g, other] of [['m', 'w'], ['w', 'm']]) {
      await page.evaluate(async ({ g, other }) => { await BL.config.save({ profile: { geschlecht: g } }); localStorage.setItem('bl.bodymap.figur', other); }, { g, other });
      await page.reload();
      await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
      await expect(host.locator('.bm-wrap')).toHaveCount(1, { timeout: 15000 });
      await openSpiegelFold(page);
    await openSpiegelFold(page);
      await expect(host.locator('.bm-sw'), `Umschalter bei ${g}`).toHaveCount(0);
      await expect(host.locator(`svg.bm[data-figur="${g}"]`)).toHaveCount(2);
    }
    expect(errors).toEqual([]);
  });

  test('Klick auf eine Fläche wählt den Muskel im Muskel-Spiegel (alle 13 Gruppen), zweiter Klick hebt die Wahl auf', async ({ page }) => {
    const errors = await openSpiegel(page, 'm');
    const host = page.locator('#host-tl');
    const notFound = [];
    /* erste Fläche der Gruppe (Vorder- oder Rückansicht), die an einem Punkt wirklich getroffen wird */
    const find = async (g) => {
      let best = null;   /* die Fläche, deren Mitte am besten zu treffen ist (dünne Streifen wie der innere Trizepskopf von vorn sind schlechte Tippziele) */
      for (const v of ['f', 'b']) {
        const loc = host.locator(`svg.bm-${v} [data-m="${g}"]`), n = await loc.count();
        for (let i = 0; i < n; i++) { const p = await hitPoint(loc.nth(i)); if (p && (!best || p.d < best.d)) best = { loc: loc.nth(i), view: v, d: p.d }; }
      }
      return best;
    };
    /* Punkt der gewählten Fläche neu bestimmen (jeder hitPoint scrollt) und tippen */
    const tap = async (hit) => { const p = await hitPoint(hit.loc); expect(p, 'Treffpunkt').toBeTruthy(); await page.mouse.click(p.x, p.y); };
    for (const g of GROUPS) {
      const hit = await find(g);
      if (!hit) { notFound.push(g); continue; }
      await tap(hit);
      await expect(host.locator('.spsel b'), `Wahl ${g}`).toHaveText(g);
      expect(await host.locator(`svg.bm-${hit.view} [data-m="${g}"].sel`).count(), `${g}: gewählte Flächen`).toBeGreaterThanOrEqual(2);
      expect(await host.locator('svg.bm [data-m].sel').evaluateAll((a) => [...new Set(a.map((x) => x.getAttribute('data-m')))]), 'nur die gewählte Gruppe ist markiert').toEqual([g]);
      /* noch einmal auf die Gruppe tippen: Wahl aufgehoben */
      const again = await find(g);
      await tap(again);
      await expect(host.locator('.spsel b')).toHaveText('Durchschnitt aller Muskeln');
      await expect(host.locator('svg.bm [data-m].sel')).toHaveCount(0);
    }
    expect(notFound, 'Gruppen ohne antippbare Fläche').toEqual([]);
    /* Fläche mit Beschriftung für Hilfstechnik */
    const t = await host.locator('svg.bm-f [data-m="Brust"] title').first().textContent();
    expect(t).toMatch(/Brustmuskel/);
    /* Bildschirmfoto der Karte in der Trainingsansicht */
    await host.locator('.bm-wrap').first().scrollIntoViewIfNeeded();
    await host.locator('.bm-wrap').first().screenshot({ path: path.join(OUT, 'app-spiegel-mann.png') });
    expect(errors).toEqual([]);
  });

  test('Legende: fünf Stufen, Farben mit Kontrast >= 3:1 zur Fläche und steigender Helligkeit, Beschriftung >= 4,5:1', async ({ page }) => {
    const errors = await openSpiegel(page, 'm');
    const host = page.locator('#host-tl');
    const t = await host.locator('.bm-lg').first().evaluate((ul) => {
      const cs = getComputedStyle(document.documentElement), out = { token: {}, sw: {}, text: [], fill: {}, ring: '' };
      ['--surface', '--surface2', '--paper', '--g1', '--g2'].forEach((k) => { out.token[k] = cs.getPropertyValue(k).trim(); });
      [...ul.querySelectorAll('li')].forEach((li) => {
        const i = li.querySelector('i'), c = i.className || 'l0';
        out.sw[c] = getComputedStyle(i).backgroundColor; out.text.push({ txt: li.textContent.trim(), col: getComputedStyle(li).color });
      });
      const wrap = ul.closest('.bm-wrap'), probe = (cls) => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('class', cls); wrap.querySelector('svg').appendChild(e); const f = getComputedStyle(e).fill; e.remove(); return f; };
      out.fill = { l0: probe('bm-a'), l1: probe('bm-a l1'), l2: probe('bm-a l2'), l3: probe('bm-a l3'), l4: probe('bm-a l4'), n: probe('bm-n') };
      const r = wrap.querySelector('.bm-ring path'); out.ring = getComputedStyle(r).stroke;
      return out;
    });
    expect(t.text.map((x) => x.txt)).toEqual(['kaum', 'niedrig', 'mittel', 'hoch', 'sehr hoch']);
    const surf = t.token['--surface'], keys = ['l0', 'l1', 'l2', 'l3', 'l4'];
    const rows = [];
    /* Legendenfeld und Fläche zeigen dieselbe Farbe */
    keys.forEach((k) => expect(hex(t.sw[k]), `Legende ${k} = Fläche`).toBe(hex(t.fill[k])));
    const surf2 = t.token['--surface2'];   /* Körper liegt auf --surface2 */
    for (const k of keys.slice(1)) {
      for (const [nm, bg] of [['--surface', surf], ['--surface2', surf2]]) { const r = ratio(hex(t.fill[k]), bg); rows.push(`${k} auf ${nm}: ${r.toFixed(2)}`); expect(r, `Kontrast ${k} zu ${nm}`).toBeGreaterThanOrEqual(3); }
    }
    const L = keys.map((k) => lum(hex(t.fill[k])));
    for (let i = 1; i < L.length; i++) expect(L[i], `Helligkeit ${keys[i]} > ${keys[i - 1]}`).toBeGreaterThan(L[i - 1]);
    /* auch ohne Farbe unterscheidbar: benachbarte Stufen mindestens 1,25:1 */
    for (let i = 1; i < keys.length; i++) { const r = ratio(hex(t.fill[keys[i]]), hex(t.fill[keys[i - 1]])); rows.push(`${keys[i]} gegen ${keys[i - 1]}: ${r.toFixed(2)}`); expect(r, `Stufe ${keys[i]} gegen ${keys[i - 1]}`).toBeGreaterThanOrEqual(1.25); }
    /* neutral (nicht erfasst) hebt sich von der Stufe "kaum" und von der Silhouette ab */
    expect(hex(t.fill.n)).not.toBe(hex(t.fill.l0));
    const rn = ratio(hex(t.fill.n), hex(t.fill.l0)); rows.push(`neutral gegen kaum: ${rn.toFixed(2)}`);
    const rr = ratio(hex(t.ring), surf); rows.push(`Umriss auf --surface: ${rr.toFixed(2)}`); expect(rr, 'Umriss der Silhouette').toBeGreaterThanOrEqual(3);
    for (const x of t.text) { const r = ratio(hex(x.col), surf); rows.push(`Text "${x.txt}": ${r.toFixed(2)}`); expect(r, `Legendentext ${x.txt}`).toBeGreaterThanOrEqual(4.5); }
    fs.writeFileSync(path.join(OUT, 'kontrast-legende.txt'), rows.join('\n'));
    expect(errors).toEqual([]);
  });

  test('Fläche trägt Stufe, Wert und Beschriftung; Übungs-Sheet nutzt dieselbe Karte', async ({ page }) => {
    const errors = await openApp(page);
    const res = await page.evaluate((sample) => {
      const lv = (x) => (x < 0.3 ? '' : x < 1 ? 'l1' : x < 2 ? 'l2' : x < 3.5 ? 'l3' : 'l4');
      const host = document.createElement('div');
      host.innerHTML = BL.bodymap.html(sample, { levels: lv, figur: 'm', interactive: true, valueText: (g, x) => x + ' Spiegel' });
      const get = (g) => { const p = host.querySelector('svg.bm [data-m="' + g + '"]'); return p && { cls: p.getAttribute('class'), v: p.getAttribute('data-v'), t: p.querySelector('title').textContent }; };
      const ex = document.createElement('div'); ex.innerHTML = BL.exvis.html('Kurzhantel Bankdrücken', { grp: 'Brust' });
      return { brust: get('Brust'), bauch: get('Bauch'), add: get('Adduktoren'), svgs: host.querySelectorAll('svg.bm').length, sw: host.querySelectorAll('[data-bmfig]').length, lg: host.querySelectorAll('.bm-lg li').length,
        exSvgs: ex.querySelectorAll('svg.bm').length, exHaupt: [...ex.querySelectorAll('svg.bm [data-m][data-v="1"]')].map((p) => p.getAttribute('data-m')) };
    }, SAMPLE);
    expect(res.svgs).toBe(2); expect(res.lg).toBe(5);
    expect(res.brust.cls).toContain('l4'); expect(res.brust.cls).toContain('bm-i'); expect(res.brust.v).toBe('4.6'); expect(res.brust.t).toContain('4.6 Spiegel');
    expect(res.bauch.cls).toContain('l1');
    expect(res.add.cls).not.toMatch(/\sl[1-4]/);
    expect(res.exSvgs, 'Übungs-Sheet: Vorder- und Rückansicht').toBe(2);
    expect(res.exHaupt).toContain('Brust');
    expect(errors).toEqual([]);
  });

  test('mini (zweimal ca. 90 px) und groß (zweimal ca. 170 px): Größen, kein Überlauf', async ({ page }) => {
    const errors = await openApp(page);
    await page.setViewportSize({ width: 375, height: 812 });
    const r = await page.evaluate((sample) => {
      const lv = (x) => (x < 0.3 ? '' : x < 1 ? 'l1' : x < 2 ? 'l2' : x < 3.5 ? 'l3' : 'l4');
      const mk = (o, w) => { const h = document.createElement('div'); h.style.cssText = 'position:absolute;left:0;top:0;width:' + w + 'px'; h.innerHTML = BL.bodymap.html(sample, Object.assign({ levels: lv, figur: 'm' }, o)); document.body.appendChild(h);
        const s = [...h.querySelectorAll('svg.bm')].map((x) => { const b = x.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; }); const ov = h.scrollWidth > w + 1; h.remove(); return { s, ov }; };
      return { mini: mk({ mini: true }, 200), big: mk({}, 375), big2: mk({}, 360) };
    }, SAMPLE);
    expect(r.mini.s[0][0]).toBeLessThanOrEqual(92); expect(r.mini.s[0][0]).toBeGreaterThanOrEqual(80);
    expect(r.big.s[0][0]).toBeLessThanOrEqual(171); expect(r.big.s[0][0]).toBeGreaterThanOrEqual(150);
    for (const k of ['mini', 'big', 'big2']) { expect(r[k].ov, `Überlauf ${k}`).toBe(false); expect(r[k].s.length).toBe(2); expect(r[k].s[0][1]).toBeGreaterThan(r[k].s[0][0] * 1.9); }
    expect(errors).toEqual([]);
  });

  test('Bildschirmfotos (Mann/Frau, vorn/hinten, mini/groß) und Vorschau fuer die Abnahme', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    const tokens = await page.evaluate((keys) => { const cs = getComputedStyle(document.documentElement), o = {}; keys.forEach((k) => { o[k] = cs.getPropertyValue(k).trim(); }); return o; }, TOKENS);
    const build = await page.evaluate(({ sample }) => {
      const lv = (x) => (x < 0.3 ? '' : x < 1 ? 'l1' : x < 2 ? 'l2' : x < 3.5 ? 'l3' : 'l4');
      const o = { css: BL.bodymap.css, svg: {}, legend: '' };
      ['m', 'w'].forEach((fig) => ['f', 'b'].forEach((v) => { o.svg[fig + v] = BL.bodymap.svg(v, sample, { figur: fig, levels: lv }); }));
      const h = document.createElement('div'); h.innerHTML = BL.bodymap.html({}, { figur: 'm' }); o.legend = h.querySelector('.bm-lg').outerHTML;
      return o;
    }, { sample: SAMPLE });
    const rootCss = ':root{' + TOKENS.map((k) => k + ':' + tokens[k]).join(';') + '}';
    const base = rootCss + build.css + 'html,body{margin:0;background:var(--paper);color:var(--ink);font:500 14px/1.4 "Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}';
    const page2 = (title, css, body) => '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + '</title><style>' + base + css + '</style></head><body>' + body + '</body></html>';
    const fig = (k, cls) => '<figure class="bm-fig ' + (cls || '') + '">' + build.svg[k] + '</figure>';

    /* Einzelbilder: je Figur und Ansicht in Größe "groß" (170 px) und "mini" (90 px) */
    const sizes = { gross: 170, mini: 90 };
    const scale = { gross: 4, mini: 5 };
    const files = [];
    for (const [sz, w] of Object.entries(sizes)) {
      const ctx = await page.context().browser().newContext({ viewport: { width: 420, height: 520 }, deviceScaleFactor: scale[sz], locale: 'de-DE' });
      const pg = await ctx.newPage();
      for (const f of ['m', 'w']) for (const v of ['f', 'b']) {
        await pg.setContent(page2('Körperkarte', '.cell{width:' + w + 'px;margin:16px}.cell svg{display:block;width:100%;height:auto}', '<div class="cell">' + build.svg[f + v] + '</div>'));
        const name = (f === 'm' ? 'mann' : 'frau') + '-' + (v === 'f' ? 'vorn' : 'hinten') + '-' + sz + '.png';
        await pg.locator('.cell').screenshot({ path: path.join(OUT, name) }); files.push(name);
      }
      /* beide Ansichten nebeneinander mit Legende, wie in der App */
      for (const f of ['m', 'w']) {
        const body = '<div style="width:' + (w * 2 + 32) + 'px;padding:14px 16px;box-sizing:content-box"><div class="bm-wrap' + (sz === 'mini' ? ' bm-mini' : '') + '"><div class="bm-figs">' + fig(f + 'f') + fig(f + 'b') + '</div>' + (sz === 'mini' ? '' : build.legend) + '</div></div>';
        await pg.setViewportSize({ width: w * 2 + 80, height: 560 });
        await pg.setContent(page2('Körperkarte', '', body));
        const name = (f === 'm' ? 'mann' : 'frau') + '-paar-' + sz + '.png';
        await pg.locator('body > div').screenshot({ path: path.join(OUT, name) }); files.push(name);
      }
      await ctx.close();
    }

    /* Vorschau: selbstenthaltende Seite, nur Inline-SVG, ohne Skripte und externe Ressourcen */
    const rows = GROUPS.map((g) => { const l = lvlS(SAMPLE[g]); return '<li><i class="' + (l || 'l0') + '"></i><span>' + g + '</span><em>' + LVL_TXT[l] + '</em></li>'; }).join('');
    const card = (f, title, sub) => '<section class="card"><h2>' + title + '</h2><p>' + sub + '</p><div class="bm-wrap"><div class="bm-figs"><figure class="bm-fig">' + build.svg[f + 'f'] + '<figcaption>Vorne</figcaption></figure><figure class="bm-fig">' + build.svg[f + 'b'] + '<figcaption>Hinten</figcaption></figure></div></div></section>';
    const prevCss = 'main{max-width:1180px;margin:0 auto;padding:28px 24px 30px}' +
      'header h1{margin:0 0 4px;font:700 26px/1.15 "Inter",system-ui,sans-serif;letter-spacing:-.01em}header p{margin:0;color:var(--g1);max-width:64ch}' +
      '.row{display:grid;grid-template-columns:1fr 1fr 250px;gap:18px;margin-top:22px;align-items:start}' +
      '.card,.side{background:var(--surface);border:1.5px solid var(--line);border-radius:16px;padding:16px 16px 12px}' +
      '.card h2,.side h2{margin:0;font:650 17px/1.2 "Inter",system-ui,sans-serif}.card p{margin:3px 0 8px;color:var(--g1);font-size:13px}' +
      '.card .bm-fig{max-width:250px}.side h2{margin-bottom:10px}' +
      '.side{' + ((build.css.match(/\.bm-lg\{([^}]*)\}/) || [])[1] || '') + '}' +
      '.side ul{list-style:none;margin:0;padding:0;display:grid;gap:7px}.side li{display:grid;grid-template-columns:16px 1fr auto;align-items:center;gap:9px;font-size:13.5px}' +
      '.side li i{width:14px;height:14px;border-radius:4px;border:1px solid rgba(243,244,246,.22);background:var(--bm0)}.side li i.l1{background:var(--bm1)}.side li i.l2{background:var(--bm2)}.side li i.l3{background:var(--bm3)}.side li i.l4{background:var(--bm4)}' +
      '.side li em{font-style:normal;color:var(--g1);font-size:12.5px}' +
      '.side .bm-lg{justify-content:flex-start;margin:14px 0 0;flex-direction:column;gap:6px}' +
      'footer{margin-top:16px;color:var(--g1);font-size:12.5px}';
    const body = '<main><header><h1>Muskel-Spiegel: Körperkarte</h1><p>Entwurf mit Beispielwerten. Jede Fläche ist ein einzelner Muskel und gehört zu einer der zwölf Gruppen der App; graue Flächen (Unterarm, Wade, Schienbein, unterer Rücken) werden nicht erfasst. Tippen wählt die Gruppe.</p></header>' +
      '<div class="row">' + card('m', 'Mann', 'Vorder- und Rückansicht') + card('w', 'Frau', 'Vorder- und Rückansicht') +
      '<aside class="side"><h2>Beispielwerte</h2><ul>' + rows + '</ul>' + build.legend + '</aside></div>' +
      '<footer>Stufen nach den Schwellen des Muskel-Spiegels. Alle Werte sind erfunden.</footer></main>';
    const html = page2('Muskel-Spiegel Vorschau', prevCss, body);
    fs.writeFileSync(path.join(OUT, 'vorschau.html'), html);
    /* Selbstenthalten: keine Skripte, keine externen Verweise, keine Bild-/Schriftdateien */
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/(src|href)\s*=\s*["'](?!#)/i);
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).not.toMatch(/@import|url\(/i);
    expect((html.match(/<svg/g) || []).length).toBe(4);
    const ctx = await page.context().browser().newContext({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2, locale: 'de-DE' });
    const pg = await ctx.newPage();
    const perrs = [];
    pg.on('pageerror', (e) => perrs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') perrs.push(m.text()); });
    await pg.goto('file://' + path.join(OUT, 'vorschau.html'));
    const h = await pg.evaluate(() => Math.ceil(document.querySelector('main').getBoundingClientRect().bottom) + 8);
    await pg.setViewportSize({ width: 1180, height: h });
    await pg.screenshot({ path: path.join(OUT, 'vorschau.png') });
    await ctx.close();
    expect(perrs).toEqual([]);
    for (const f of [...files, 'vorschau.png', 'vorschau.html']) expect(fs.statSync(path.join(OUT, f)).size, f).toBeGreaterThan(1000);
    expect(errors).toEqual([]);
  });
});
