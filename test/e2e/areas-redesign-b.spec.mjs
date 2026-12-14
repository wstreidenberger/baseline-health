/* Redesign B4 (PLAN-REDESIGN 6.4, Besitzer: B4 Körper pz+hc, Ernährung er, Blutwerte bw):
   Körper in vier Segmenten (Erholung, Schlaf, Zonen, Daten = hc), Ernährung mit Heute-Start und „Heute wie Standard“, Blutwerte mit „Auffällig“ vor den Kategorien,
   Marker-Detail als Sheet und die Erweiterungspunkte koerper:plus, koerper:erholung:rows, ernaehrung:plus, blutwerte:plus, blutwerte:overflow, blutwerte:detail.
   Abnahme je Start- und Segmentansicht bei 375 px: Seitenhöhe <= 2.000 px, genau eine Primäraktion, höchstens ein .empty, kein Querscroll bei 320/360/375,
   Tippziele >= 44 px, Kontrast >= 4,5:1, Tippweg <= 2. Bilder 375x812 (leer und Beispiel-Export) in test-results/b4/.
   Daten: nur das synthetische Beispiel (test/fixtures/export-sample.json) oder eine leere Datenbank. Optional mit BL_REAL_EXPORT=<Pfad>: nur Seitenhöhen und Zählungen,
   nie Werte. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/b4');
fs.mkdirSync(OUT, { recursive: true });

const settle = (page, ms = 900) => page.waitForTimeout(ms);
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const height = (page) => page.evaluate(() => document.documentElement.scrollHeight);
const dump = (page, coll) => page.evaluate((c) => BL.storeAdmin.dump(c), coll);

/** App öffnen: Fixture oder leere Datenbank, Erststart beendet. Sammelt Konsolenfehler. */
async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  if (o.fixture) await loadFixture(page, { reload: false });
  else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await settle(page, 700);
  return errors;
}

/** Bereich öffnen und warten, bis sein Inhalt gezeichnet ist */
async function openArea(page, tok, ready) {
  await go(page, tok);
  await page.waitForSelector(ready, { state: 'attached' });
  await settle(page, 1500);
}
const KOERPER = '#host-pz #scoreBox';
const ERNAEHRUNG = '#host-er #hdToday';
const BLUTWERTE = '#host-bw #bwHead';

const noScroll = async (page, name) => {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect.soft(r.sw, `Querscroll in ${name} (scrollWidth ${r.sw} > ${r.iw})`).toBeLessThanOrEqual(r.iw);
};

/* Tippziele der sichtbaren Ansicht (auch im Shadow-Root): Liste der Ziele unter 44 px */
async function scanTouch(page) {
  return page.evaluate(() => {
    const bad = [];
    const sel = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab]';
    const roots = [document];
    document.querySelectorAll('.host').forEach((h) => { if (h.shadowRoot && !h.hidden) roots.push(h.shadowRoot); });
    roots.forEach((root) => root.querySelectorAll(sel).forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (el.closest('[hidden]') || el.closest('[data-off]')) return;
      if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')) return;
      if (el.tagName === 'A' && cs.display === 'inline' && el.parentElement && el.parentElement.textContent.trim() !== el.textContent.trim()) return;
      let w = r.width, h = r.height;
      const ps = getComputedStyle(el, '::after');
      if (ps.content !== 'none' && ps.position === 'absolute') { w = Math.max(w, parseFloat(ps.width) || 0); h = Math.max(h, parseFloat(ps.height) || 0); }
      if (w < 43.5 || h < 43.5) bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ')[0]} ${Math.round(w)}x${Math.round(h)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
    }));
    return bad.slice(0, 40);
  });
}

/* Hauptaktionen im ersten Viewport (über dem Dock): .btn.primary bzw. .btn ohne ghost/sm (wie redesign.spec.mjs, 2b) */
async function primaries(page, pane) {
  return page.evaluate((p) => {
    const root = BL.nav.root(p); if (!root) return -1;
    const dockTop = document.getElementById('dock').getBoundingClientRect().top;
    return [...root.querySelectorAll('.btn.primary,.btn:not(.ghost):not(.sm):not(.danger):not(.warn),.bl2-btn.main,.bl2-btn.big')].filter((el) => {
      if (el.closest('[hidden]') || el.closest('[data-off]') || getComputedStyle(el).display === 'none') return false;
      const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < dockTop && r.bottom > 0;
    }).length;
  }, pane);
}
const emptyCount = (page, pane) => page.evaluate((x) => [...BL.nav.root(x).querySelectorAll('.empty')].filter((e) => !e.closest('[hidden]') && e.getClientRects().length).length, pane);

/* Kontrast aller sichtbaren Texte (Vordergrund gegen den ersten deckenden Hintergrund); Liste der Verstöße */
const contrastSweep = (page) => page.evaluate(() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const L = (c) => { const k = [c.r, c.g, c.b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
  const paper = { r: 15, g: 20, b: 27, a: 1 };
  const parentOf = (el) => el.parentElement || (el.getRootNode() && el.getRootNode().host) || null;
  const bgOf = (el) => { const stack = []; let n = el; while (n) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } n = parentOf(n); } let acc = paper; for (let i = stack.length - 1; i >= 0; i--) acc = over(stack[i], acc); return acc; };
  const out = [], seen = new Set();
  const scan = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let t; const els = new Set();
    while ((t = w.nextNode())) { if (t.nodeValue.trim() && t.parentElement && !['SCRIPT', 'STYLE', 'OPTION'].includes(t.parentElement.tagName)) els.add(t.parentElement); }
    root.querySelectorAll('*').forEach((el) => { if (el.shadowRoot) scan(el.shadowRoot); });
    els.forEach((el) => {
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
      if (el.closest('[hidden]') || el.closest('[data-off]') || el.closest('.sprite') || el.closest('.host[hidden]')) return;
      if (el.closest('svg')) return;   /* Diagrammbeschriftung wird in den Modul-Tests über die Tokens geprüft */
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
      if (el.disabled || el.closest(':disabled')) return;
      const bg = bgOf(el); let fg = parse(cs.color); if (!fg) return; fg = over(fg, bg);
      const l1 = L(fg), l2 = L(bg), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      const px = parseFloat(cs.fontSize), big = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
      if (ratio < (big ? 3 : 4.5)) { const key = `${el.tagName}.${String(el.className).split(' ')[0]}|${cs.color}`; if (!seen.has(key)) { seen.add(key); out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${el.textContent.trim().slice(0, 26)}" ${ratio.toFixed(2)}`); } }
    });
  };
  scan(document.body); return out;
});

const sheetOpen = (page, host) => page.locator(`#host-${host} .sheet`);
const closeSheet = async (page) => { await page.keyboard.press('Escape'); await settle(page, 350); };
const shot = async (page, name, full = true) => { await settle(page, 500); await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full }); };

/* ===================================================================================================================== */
test.describe('B4 Körper (pz + hc)', () => {
  test('Vier Segmente Erholung, Schlaf, Maße, Daten; Maße zeigt km, Daten zeigt hc, Token „abruf“ nur hc, Zonen sind eine Karte in Erholung', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'koerper', KOERPER);
    const seg = page.locator('#host-pz .seg.full').first();
    await expect(seg.locator('button')).toHaveText(['Erholung', 'Schlaf', 'Maße', 'Daten']);
    await expect(seg.locator('button[aria-pressed="true"]')).toHaveText('Erholung');
    await expect(page.locator('#host-pz #erholung')).toBeVisible();
    await expect(page.locator('#host-hc')).toBeHidden();
    await seg.locator('button[data-panel-for="schlaf"]').click();
    await expect(page.locator('#host-pz #schlaf')).toBeVisible();
    await expect(page.locator('#host-pz #erholung')).toBeHidden();
    await expect(page.locator('#host-hc')).toBeHidden();
    await expect(page.locator('#host-km')).toBeHidden();
    await seg.locator('button[data-panel-for="masse"]').click();
    await expect(page.locator('#host-km #kmAddM')).toBeVisible();
    await expect(page.locator('#host-pz #schlaf')).toBeHidden();
    await expect(page.locator('#host-hc')).toBeHidden();
    await seg.locator('button[data-panel-for="daten"]').click();
    await expect(page.locator('#host-hc')).toBeVisible();
    await expect(page.locator('#host-hc #btnFetch')).toBeVisible();
    await expect(page.locator('#host-km')).toBeHidden();
    for (const p of ['erholung', 'schlaf']) await expect(page.locator(`#host-pz #${p}`)).toBeHidden();
    await seg.locator('button[data-panel-for="erholung"]').click();
    await expect(page.locator('#host-hc')).toBeHidden();
    /* Token „abruf“ (Datenabruf): nur hc, kein pz-Inhalt */
    await go(page, 'abruf'); await settle(page, 700);
    await expect(page.locator('#host-hc #btnFetch')).toBeVisible();
    await expect(page.locator('#host-pz')).toBeHidden();
    /* Sprung in ein Segment per Token */
    await go(page, 'koerper', { sub: 'zonen' }); await settle(page, 500);
    await expect(page.locator('#host-pz #erholung')).toBeVisible();
    await expect(page.locator('#host-pz #zonenCard')).toHaveJSProperty('open', true);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Erholung: Score-Ring mit --p, eine Primäraktion, Check-in (öffnet den Check-in-Bereich) und Dosis (Sheet) als Zeilen, Methode über „i“', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'koerper', KOERPER);
    /* D3 K: der Score-Ring ist der Großzahl mit Satz gewichen; geprüft wird, dass die Zahl des Scores und ihr Aria-Name stehen */
    const sc = await page.evaluate(() => { const v = BL.nav.root('pz').getElementById('scoreVal'); return { val: v.textContent.trim(), aria: v.getAttribute('aria-label') || '' }; });
    expect(Number(sc.val), 'Score als Zahl').toBeGreaterThanOrEqual(0);
    expect(sc.aria, 'Score hat einen Aria-Namen mit der Zahl').toContain(sc.val);
    expect(await primaries(page, 'pz'), 'Primäraktionen Körper').toBeLessThanOrEqual(1);   /* 2.38.0 (PA-13): „Aktualisieren“ ist ein ruhiger Knopf */
    /* Zeilen unter dem Hero (Erweiterungspunkt koerper:erholung:rows): erste Zeile ist seit Welle C3 „Check-in“ (der Morgen-Check ist Teil des Check-ins und öffnet keinen Sheet mehr) */
    const rows = page.locator('#host-pz #extRows [data-ext]');
    await expect(rows.first()).toContainText('Check-in');
    await rows.first().locator('.row').click();   /* Tipp 1 */
    await page.waitForFunction(() => BL.nav.current() === 'checkin');
    await expect(page.locator('#host-ci #ciSave')).toBeVisible();
    await openArea(page, 'koerper', KOERPER);
    await expect(sheetOpen(page, 'pz')).toHaveCount(0);
    await expect(page.locator('#host-pz #morgen')).toBeHidden();
    /* Medikation im Sheet */
    await page.locator('#host-pz #extRows [data-ext="dosis"] .row').click();
    await expect(page.locator('#host-pz .sheet #dDate')).toBeVisible();
    await closeSheet(page);
    /* Methode über BL.ui.info */
    await page.locator('#host-pz #erholung button.info').first().click();
    await expect(sheetOpen(page, 'pz')).toBeVisible();
    expect((await sheetOpen(page, 'pz').innerText()).length, 'Methodentext im Sheet').toBeGreaterThan(80);
    await closeSheet(page);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Erweiterungspunkte koerper:erholung:rows und koerper:plus; „Blutdruck eintragen“ öffnet das Formular in zwei Tipps', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'koerper', KOERPER);
    await page.evaluate(() => {
      window.__rm = [
        BL.ui.ext.add('koerper:erholung:rows', { id: 'b4-test-zeile', order: 15, label: 'Testzeile B4', sub: 'aus einem Erweiterungspunkt', icon: 'check' }),
        BL.ui.ext.add('koerper:plus', { id: 'b4-test-plus', label: 'Test-Eintrag Körper', icon: 'plus', onTap: () => { window.__plusTap = 1; } })
      ];
    });
    await expect(page.locator('#host-pz #extRows [data-ext="b4-test-zeile"]')).toContainText('Testzeile B4');
    /* Reihenfolge: Check-in (10), Testzeile (15), Dosis (20); „morgen-abgleich“ (15) erscheint nur mit vorhandenen Morgen-Checks */
    expect(await page.locator('#host-pz #extRows [data-ext]').evaluateAll((els) => els.map((e) => e.dataset.ext))).toEqual(['checkin', 'b4-test-zeile', 'dosis']);
    /* Kopf-„+“ */
    const plus = page.locator('#appbar-action [aria-label="Hinzufügen"]');
    await plus.click();   /* Tipp 1 */
    const menu = page.locator('#host-pz .sheet .menu');
    await expect(menu).toContainText('Blutdruck eintragen');
    await expect(menu).toContainText('Check-in');
    await expect(menu).not.toContainText('Injektion protokollieren');   /* 1.9: Injektion nur noch über Supps & Meds */
    await expect(menu).not.toContainText('Dosisänderung');              /* 1.9: Dosisänderung über die Erholung-Zeile und die Suche */
    await expect(menu).toContainText('Messwert eintragen');          /* Longevity (Welle C5) */
    await expect(menu).toContainText('Test-Eintrag Körper');
    await menu.getByRole('button', { name: 'Test-Eintrag Körper' }).click();
    expect(await page.evaluate(() => window.__plusTap)).toBe(1);
    await plus.click();
    await menu.getByRole('button', { name: 'Blutdruck eintragen' }).click();   /* Tipp 2 */
    await expect(page.locator('#host-hc')).toBeVisible();
    await expect(page.locator('#host-hc .sheet #bpForm')).toBeVisible();
    await expect(page.locator('#host-hc .sheet #bpSave')).toBeVisible();
    await closeSheet(page);
    await page.evaluate(() => window.__rm.forEach((f) => f()));
    await expect(page.locator('#host-pz #extRows [data-ext="b4-test-zeile"]')).toHaveCount(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Daten (hc): ein Primärknopf, vier frühere Knöpfe als „Mehr“-Sheet, Blutdruck-Formular im Sheet', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'koerper', KOERPER);
    await page.locator('#host-pz .seg.full button[data-panel-for="daten"]').click();
    await expect(page.locator('#host-hc #btnFetch')).toBeVisible();
    expect(await primaries(page, 'hc'), 'Primärknöpfe Daten').toBe(1);
    for (const id of ['btnFull', 'btnSettings', 'btnCsv']) await expect(page.locator(`#host-hc #${id}`), `#${id} liegt im Sheet`).toBeHidden();
    await page.locator('#host-hc #btnMore').click();
    /* „Health-Connect-Einstellungen“ erscheint nur, wo Health Connect vorhanden ist (hier im Browser ohne Gerät: verborgen) */
    for (const id of ['btnFull', 'btnCsv']) await expect(page.locator(`#host-hc .sheet #${id}`)).toBeVisible();
    await closeSheet(page);
    await page.locator('#host-hc #btnBp').click();
    await expect(page.locator('#host-hc .sheet #bpDate')).toBeVisible();
    await closeSheet(page);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});

/* ===================================================================================================================== */
test.describe('B4 Ernährung (er)', () => {
  test('Segment .seg.full mit unveränderten data-tab-Werten; Heute ist Start; eine Primäraktion', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'ernaehrung', ERNAEHRUNG);
    const tabs = page.locator('#host-er nav.seg.full button[data-tab]');
    expect(await tabs.evaluateAll((els) => els.map((e) => e.dataset.tab))).toEqual(['heute', 'verlauf', 'tag', 'lebensmittel']);
    await expect(tabs.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#host-er #panel-heute')).toBeVisible();
    await expect(page.locator('#host-er #vlAddBtn')).toBeHidden();   /* wanderte in das Kopf-„+“ */
    expect(await primaries(page, 'er'), 'Primäraktionen Ernährung').toBe(1);
    for (const [tab, panel] of [['verlauf', 'panel-verlauf'], ['tag', 'panel-tag'], ['lebensmittel', 'panel-lebensmittel'], ['heute', 'panel-heute']]) {
      await page.locator(`#host-er button[data-tab="${tab}"]`).click();
      await expect(page.locator(`#host-er #${panel}`), `Tab ${tab}`).toBeVisible();
    }
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('„Heute wie Standard“ legt ernaehrung_log/{heute} im bisherigen Format an (ein Tipp), danach „Bearbeiten“', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'ernaehrung', ERNAEHRUNG);
    const today = await page.evaluate(() => BL.er.today().datum);
    const before = await dump(page, 'ernaehrung_log');
    expect(before[today], 'für heute gibt es im Beispiel noch keinen Eintrag').toBeUndefined();
    await page.locator('#host-er #hdToday [data-act="std"]').click();   /* Tipp 1 */
    await expect.poll(async () => !!(await dump(page, 'ernaehrung_log'))[today], { timeout: 10000 }).toBe(true);
    const after = await dump(page, 'ernaehrung_log');
    expect(Object.keys(after).length).toBe(Object.keys(before).length + 1);
    const d = after[today];
    expect(Object.keys(d)).toEqual(expect.arrayContaining(['datum', 'referenz', 'ausgelassen', 'extra', 'mahlzeiten', 'summe', 'notiz', 'quelle', 'erfasst']));
    expect(d.datum).toBe(today);
    expect(d.referenz).toBe('standard');
    expect(d.ausgelassen, 'alle Mahlzeiten gehakt').toEqual([]);
    expect(d.extra).toEqual([]);
    expect(d.quelle).toBe('app');
    expect(Array.isArray(d.mahlzeiten) && d.mahlzeiten.length > 0).toBe(true);
    for (const m of d.mahlzeiten) { expect(m).toHaveProperty('name'); expect(m).toHaveProperty('slot'); expect(Array.isArray(m.items) && m.items.length > 0).toBe(true); for (const it of m.items) expect(it).toEqual(expect.objectContaining({ ref: expect.any(String), f: expect.any(Number) })); }
    expect(d.summe.kcal, 'Summe in kcal').toBeGreaterThan(0);
    /* Format wie die vorhandenen Einträge: gleiche Schlüsselmenge der Mahlzeiten */
    const old = Object.values(before).find((x) => x.mahlzeiten && x.mahlzeiten.length);
    expect(Object.keys(d.mahlzeiten[0]).sort()).toEqual(expect.arrayContaining(Object.keys(old.mahlzeiten[0]).filter((k) => k !== 'zeit' || 'zeit' in d.mahlzeiten[0])));
    /* Ansicht: Primäraktion wechselt auf „Bearbeiten“, Ring zeigt den Stand */
    await expect(page.locator('#host-er #hdToday [data-act="edit"]')).toBeVisible();
    await expect(page.locator('#host-er #hdToday [data-act="std"]')).toHaveCount(0);
    expect(await page.evaluate(() => BL.er.today().erfasst)).toBe(true);
    expect(await primaries(page, 'er')).toBe(1);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Kopf-„+“ mit Erweiterungspunkt ernaehrung:plus; Tag erfassen öffnet den Dialog', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'ernaehrung', ERNAEHRUNG);
    await page.evaluate(() => { window.__rm = BL.ui.ext.add('ernaehrung:plus', { id: 'b4-test-plus', label: 'Test-Eintrag Ernährung', icon: 'plus', onTap: () => { window.__plusTap = 1; } }); });
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    const menu = page.locator('#host-er .sheet .menu');
    await expect(menu).toContainText('Tag erfassen');
    await expect(menu).toContainText('Lebensmittel anlegen');
    await expect(menu).toContainText('Test-Eintrag Ernährung');
    await menu.getByRole('button', { name: 'Test-Eintrag Ernährung' }).click();
    expect(await page.evaluate(() => window.__plusTap)).toBe(1);
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await menu.getByRole('button', { name: 'Tag erfassen' }).click();   /* Tipp 2 */
    await expect(page.locator('#host-er #vlModalBackdrop')).toBeVisible();
    await expect(page.locator('#host-er #vlSaveBtn')).toBeVisible();
    await page.evaluate(() => window.__rm());
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Leer: „Noch kein Standard-Tag“ mit genau einer Primäraktion (Zum Plan), höchstens ein .empty', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: false });
    await openArea(page, 'ernaehrung', ERNAEHRUNG);
    await expect(page.locator('#host-er #hdToday .bl2-empty')).toContainText('Standardtag');   /* D3 E: Leerzustand ist ein Satz und ein Knopf (.bl2-empty) */
    expect(await primaries(page, 'er')).toBe(1);
    expect(await emptyCount(page, 'er')).toBeLessThanOrEqual(1);
    await page.locator('#host-er #hdToday [data-act="plan"]').click();
    await expect(page.locator('#host-er #panel-tag')).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});

/* ===================================================================================================================== */
test.describe('B4 Blutwerte (bw)', () => {
  test('Kopfkarte mit Zählern, „Auffällig“ vor den Kategorien, Kategorien zugeklappt, eine Primäraktion', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'blutwerte', BLUTWERTE);
    await expect(page.locator('#host-bw #bwHeadT')).toHaveText(/^\d+ von \d+ im Referenzbereich$/);
    await expect(page.locator('#host-bw #bwHeadS')).toContainText('Letzte Abnahme');
    const order = await page.evaluate(() => {
      const r = BL.nav.root('bw'), a = r.getElementById('grpAuff'), cats = [...r.querySelectorAll('#list details.grp.cat')];
      return { hasAuff: !!a, nCats: cats.length, before: !!a && cats.every((c) => !!(a.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)), catsOpen: cats.filter((c) => c.open).length, auffOpen: a ? a.open : null, auffRows: a ? a.querySelectorAll('.mk').length : 0, auffCount: a ? a.querySelector('.gc').textContent : '' };
    });
    expect(order.hasAuff, 'Gruppe „Auffällig“ vorhanden').toBe(true);
    expect(order.before, '„Auffällig“ steht vor allen Kategorien').toBe(true);
    expect(order.nCats).toBeGreaterThan(3);
    expect(order.catsOpen, 'Kategorien zugeklappt').toBe(0);
    expect(order.auffRows).toBeGreaterThan(0);
    expect(order.auffCount).toBe(String(order.auffRows));
    /* Pfeil mit Screenreader-Text, kein Farb-allein-Signal */
    await expect(page.locator('#host-bw #grpAuff .mk').first().locator('.sr-only')).toHaveText(/zu (hoch|niedrig)/);
    expect(await primaries(page, 'bw'), 'Primäraktionen Blutwerte').toBe(1);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Filter „nicht gemessene“: ausgeblendet, auf Wunsch sichtbar und gedämpft', async ({ page }) => {
    test.setTimeout(90000);
    await openApp(page, { fixture: true });
    await openArea(page, 'blutwerte', BLUTWERTE);
    const chip = page.locator('#host-bw #bwShowEmpty');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => BL.nav.root('bw').querySelectorAll('#list .mk.leer').length)).toBe(0);
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => BL.nav.root('bw').querySelectorAll('#list .mk.leer').length)).toBeGreaterThan(0);
    await chip.click();
    expect(await page.evaluate(() => BL.nav.root('bw').querySelectorAll('#list .mk.leer').length)).toBe(0);
  });

  test('Marker-Detail als Sheet: Verlauf, Erweiterungspunkt blutwerte:detail unter dem Verlauf, ein Tipp aus „Auffällig“', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'blutwerte', BLUTWERTE);
    await page.evaluate(() => { window.__rm = BL.ui.ext.add('blutwerte:detail', { id: 'b4-test-detail', html: (ctx) => `<p id="b4-detail-test">Zusatz zu ${ctx.marker.name}, ${ctx.werte.length} Werte</p>` }); });
    const row = page.locator('#host-bw #grpAuff .mk').first();
    const name = (await row.locator('.n').textContent()).trim();
    await row.click();   /* Tipp 1 */
    const sheet = sheetOpen(page, 'bw');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('h2')).toHaveText(name);
    await expect(sheet.locator('#detail .chart svg')).toBeVisible();
    await expect(sheet.locator('#detail #b4-detail-test')).toContainText('Zusatz zu ' + name);
    const pos = await page.evaluate(() => {
      const r = BL.nav.root('bw'), c = r.querySelector('#detail .chart').getBoundingClientRect(), e = r.getElementById('b4-detail-test').getBoundingClientRect(), t = r.querySelector('#detail .tbl');
      return { extBelowChart: e.top >= c.bottom - 1, tableBelowExt: !t || t.getBoundingClientRect().top >= e.bottom - 1 };
    });
    expect(pos.extBelowChart, 'Slot unter dem Verlaufsdiagramm').toBe(true);
    expect(pos.tableBelowExt, 'Tabelle unter dem Slot').toBe(true);
    await closeSheet(page);
    await expect(sheetOpen(page, 'bw')).toHaveCount(0);
    await expect(page.locator('#host-bw #detail')).toBeHidden();
    /* aus einer Kategorie: Kategorie öffnen, Marker tippen = 2 Tipps */
    await page.locator('#host-bw details.grp.cat summary').first().click();   /* Tipp 1 */
    await page.locator('#host-bw details.grp.cat[open] .mk').first().click();   /* Tipp 2 */
    await expect(sheetOpen(page, 'bw')).toBeVisible();
    await page.evaluate(() => window.__rm());
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Wert eintragen im Sheet (Kopfkarte): speichert, schließt, Liste und Zähler aktualisieren sich', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'blutwerte', BLUTWERTE);
    const before = Object.keys(await dump(page, 'werte')).length;
    await page.locator('#host-bw #bwAdd').click();   /* Tipp 1 */
    const sheet = sheetOpen(page, 'bw');
    await expect(sheet.locator('#f')).toBeVisible();
    await sheet.locator('#fm').selectOption('tt');
    await sheet.locator('#fd').fill('2026-11-02');
    await sheet.locator('#fv').fill('18,4');
    await sheet.locator('#f button[type="submit"]').click();   /* Tipp 2: Speichern */
    await expect.poll(async () => Object.keys(await dump(page, 'werte')).length, { timeout: 10000 }).toBe(before + 1);
    await expect(sheetOpen(page, 'bw')).toHaveCount(0);
    await expect(page.locator('#host-bw #formBox')).toBeHidden();
    const neu = Object.values(await dump(page, 'werte')).filter((w) => w.marker === 'tt' && w.datum === '2026-11-02');
    expect(neu.length).toBe(1);
    expect(neu[0]).toEqual(expect.objectContaining({ wert: 18.4, q: '', labor: '', trt: '', notiz: '' }));
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Kopf-„+“ (blutwerte:plus) und Overflow (blutwerte:overflow mit CSV); Erweiterungspunkte rendern registrierte Einträge', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'blutwerte', BLUTWERTE);
    await page.evaluate(() => {
      window.__rm = [
        BL.ui.ext.add('blutwerte:plus', { id: 'b4-test-plus', label: 'Test-Eintrag Blutwerte', icon: 'plus', onTap: () => { window.__plusTap = 1; } }),
        BL.ui.ext.add('blutwerte:overflow', { id: 'b4-test-over', label: 'Test-Overflow Blutwerte', icon: 'info', onTap: () => { window.__overTap = 1; } })
      ];
    });
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    const menu = page.locator('#host-bw .sheet .menu');
    await expect(menu).toContainText('Wert eintragen');
    await expect(menu).toContainText('Befund per Coach einlesen');
    await menu.getByRole('button', { name: 'Test-Eintrag Blutwerte' }).click();
    expect(await page.evaluate(() => window.__plusTap)).toBe(1);
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();   /* 1.7: Overflow-Einträge und CSV liegen im „+“-Blatt (Tipp 1) */
    await expect(menu).toContainText('CSV exportieren');
    await menu.getByRole('button', { name: 'Test-Overflow Blutwerte' }).click();
    expect(await page.evaluate(() => window.__overTap)).toBe(1);
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    const [dl] = await Promise.all([page.waitForEvent('download'), menu.getByRole('button', { name: 'CSV exportieren' }).click()]);   /* Tipp 2 */
    expect(dl.suggestedFilename()).toBe('blutwerte.csv');
    await page.evaluate(() => window.__rm.forEach((f) => f()));
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Aniva als Sheet (Zeile „Nächster Test“): Empfehlungslink gekennzeichnet, Vorbereitung aufklappbar; Altersuhren bleiben erreichbar', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openArea(page, 'blutwerte', BLUTWERTE);
    await expect(page.locator('#host-bw #aniva-go')).toBeHidden();
    await page.locator('#host-bw #bwRows [data-sheet="aniva"]').click();   /* Tipp 1 */
    const sheet = sheetOpen(page, 'bw');
    await expect(sheet.locator('#aniva-go')).toBeVisible();   /* Buchen = Tipp 2 */
    await expect(sheet.locator('.aniva-ref')).toContainText('Empfehlungslink');
    await expect(sheet.locator('.aniva-ref')).toContainText('keine Mehrkosten');
    await sheet.locator('.aniva-prep summary').first().click();
    await expect(sheet.locator('.aniva-prep').first()).toContainText('Nüchtern');
    await closeSheet(page);
    /* Altersuhren: seit 1.9.0 ein Reiter (B2) mit offener Karte; Tipp auf den Reiter und Sprung per Token */
    const card = page.locator('#host-bw #clocksCard');
    await expect(card).toBeHidden();
    await page.locator('#host-bw .seg[data-panels] [data-panel-for="altersuhren"]').click();
    await expect(card.locator('#clocksSum')).toBeVisible();
    await expect(card.locator('#clocks')).toBeVisible();
    expect((await card.locator('#clocks').innerText()).trim().length).toBeGreaterThan(5);
    await page.locator('#host-bw .seg[data-panels] [data-panel-for="werte"]').click();
    await expect(card).toBeHidden();
    await go(page, 'blutwerte', { sub: 'altersuhren' }); await settle(page, 500);
    await expect(card).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});

/* ===================================================================================================================== */
const AREAS = [
  ['koerper', 'pz', KOERPER, ['erholung', 'schlaf', 'masse', 'daten']],
  ['ernaehrung', 'er', ERNAEHRUNG, ['heute', 'verlauf', 'tag', 'lebensmittel']],
  ['blutwerte', 'bw', BLUTWERTE, [null]]
];
/** Segment bzw. Tab einer Ansicht schalten */
async function pick(page, tok, seg) {
  if (!seg) return;
  if (tok === 'koerper') await page.locator(`#host-pz .seg.full button[data-panel-for="${seg}"]`).click();
  if (tok === 'ernaehrung') await page.locator(`#host-er button[data-tab="${seg}"]`).click();
  await settle(page, 700);
}

test.describe('B4 Abnahme (PLAN-REDESIGN 6.4)', () => {
  for (const fixture of [false, true]) {
    const tag = fixture ? 'Beispieldaten' : 'leer';
    test(`Seitenhöhe <= 2.000 px, eine Primäraktion, höchstens ein .empty, Bilder 375x812 (${tag})`, async ({ page }) => {
      test.setTimeout(150000);
      const errors = await openApp(page, { fixture });
      const hs = {};
      for (const [tok, pane, ready, segs] of AREAS) {
        await openArea(page, tok, ready);
        for (const seg of segs) {
          await pick(page, tok, seg);
          const name = `${tok}${seg ? '-' + seg : ''}`;
          hs[name] = await height(page);
          /* Grenze gilt für die Startansichten und alle Segmente von Körper und Blutwerte sowie Heute und Verlauf; Plan (Referenztag-Editor) und Lebensmittel (Nachschlageliste)
             wachsen mit dem Datenbestand und werden nur gemessen (Bericht), nicht begrenzt */
          if (tok !== 'ernaehrung' || ['heute', 'verlauf'].includes(seg)) expect.soft(hs[name], `Seitenhöhe ${name} (${tag}): ${hs[name]} px`).toBeLessThanOrEqual(2000);
          if (!seg || seg === segs[0]) {
            const np = await primaries(page, pane);   /* 2.38.0 (PA-13): Körper ohne gelben Hauptknopf („Aktualisieren“ ist ruhig) */
            if (tok === 'koerper') expect(np, `Primäraktionen ${name} (${tag})`).toBeLessThanOrEqual(1); else expect(np, `Primäraktionen ${name} (${tag})`).toBe(1);
            expect(await emptyCount(page, pane), `.empty in ${name} (${tag})`).toBeLessThanOrEqual(1);
          }
          await shot(page, `${fixture ? 'beispiel' : 'leer'}-${name}`);
        }
        if (tok === 'koerper') await page.locator('#host-pz .seg.full button[data-panel-for="erholung"]').click();
        if (tok === 'ernaehrung') await page.locator('#host-er button[data-tab="heute"]').click();
      }
      fs.writeFileSync(path.join(OUT, `seitenhoehen-${fixture ? 'beispiel' : 'leer'}.json`), JSON.stringify(hs, null, 1));
      expect(errors, 'Konsolenfehler').toEqual([]);
    });

    test(`Kein Querscroll bei 320, 360, 375 in allen Segmenten und bei geöffneten Gruppen (${tag})`, async ({ page }) => {
      test.setTimeout(240000);
      await openApp(page, { fixture });
      for (const w of [320, 360, 375]) {
        await page.setViewportSize({ width: w, height: 800 });
        for (const [tok, , ready, segs] of AREAS) {
          await openArea(page, tok, ready);
          for (const seg of segs) { await pick(page, tok, seg); await noScroll(page, `${tok}${seg ? '/' + seg : ''} ${w} ${tag}`); }
        }
        /* Blutwerte: alle Gruppen geöffnet und nicht gemessene eingeblendet; Altersuhren offen */
        await openArea(page, 'blutwerte', BLUTWERTE);
        await page.evaluate(() => { const r = BL.nav.root('bw'); const c = r.getElementById('bwShowEmpty'); if (c && !c.hidden) c.click(); r.querySelectorAll('#list details.grp').forEach((d) => { d.open = true; }); });   /* Altersuhren sind seit 1.9.0 ein Reiter (blutwerte-hub.spec) */
        await settle(page, 500); await noScroll(page, `blutwerte alles offen ${w} ${tag}`);
        /* Körper: Tabellen und Kontext aufgeklappt, Ernährung: Nährstoff-Check offen */
        await openArea(page, 'koerper', KOERPER);
        for (const seg of ['erholung', 'schlaf', 'masse']) { await pick(page, 'koerper', seg); await page.evaluate(() => BL.nav.root('pz').querySelectorAll('#main details, details').forEach((d) => { d.open = true; })); await settle(page, 300); await noScroll(page, `koerper/${seg} offen ${w} ${tag}`); }
        await openArea(page, 'ernaehrung', ERNAEHRUNG);
        await page.evaluate(() => { const d = BL.nav.root('er').getElementById('hdCheck'); if (d) d.open = true; });
        await settle(page, 300); await noScroll(page, `ernaehrung Check offen ${w} ${tag}`);
      }
    });

    test(`Tippziele >= 44 px und Kontrast >= 4,5:1 in Start-, Segmentansichten und Sheets (${tag})`, async ({ page }) => {
      test.setTimeout(240000);
      await openApp(page, { fixture });
      const touch = {}, contrast = {};
      const check = async (name) => { touch[name] = await scanTouch(page); contrast[name] = await contrastSweep(page); };
      for (const [tok, , ready, segs] of AREAS) {
        await openArea(page, tok, ready);
        for (const seg of segs) { await pick(page, tok, seg); await check(`${tok}${seg ? '/' + seg : ''}`); }
        if (tok === 'koerper') await page.locator('#host-pz .seg.full button[data-panel-for="erholung"]').click();
        if (tok === 'ernaehrung') await page.locator('#host-er button[data-tab="heute"]').click();
      }
      /* Sheets */
      await openArea(page, 'koerper', KOERPER);
      await go(page, 'koerper', { sub: 'masse', add: 'masse' }); await settle(page, 1200); await check('sheet Körpermaße (Hub Maße)'); await page.keyboard.press('Escape'); await settle(page, 350); await openArea(page, 'koerper', KOERPER); await page.locator('#host-pz .seg.full button[data-panel-for="erholung"]').click(); await settle(page, 400);
      await page.locator('#host-pz #extRows [data-ext="dosis"] .row').click(); await settle(page, 400); await check('sheet Dosis'); await closeSheet(page);
      await page.locator('#host-pz #erholung button.info').first().click(); await settle(page, 400); await check('sheet Methode'); await closeSheet(page);
      await page.locator('#appbar-action [aria-label="Hinzufügen"]').click(); await settle(page, 400); await check('sheet Körper-Plus'); await closeSheet(page);
      await page.locator('#host-pz .seg.full button[data-panel-for="daten"]').click(); await settle(page, 400);
      await page.locator('#host-hc #btnMore').click(); await settle(page, 400); await check('sheet Mehr'); await closeSheet(page);
      await page.locator('#host-hc #btnBp').click(); await settle(page, 400); await check('sheet Blutdruck'); await closeSheet(page);
      await openArea(page, 'ernaehrung', ERNAEHRUNG);
      await page.locator('#appbar-action [aria-label="Hinzufügen"]').click(); await settle(page, 400); await check('sheet Ernährung-Plus'); await closeSheet(page);
      await openArea(page, 'blutwerte', BLUTWERTE);
      await page.locator('#host-bw #bwAdd').click(); await settle(page, 400); await check('sheet Wert eintragen'); await closeSheet(page);
      await page.locator('#host-bw #bwRows [data-sheet="aniva"]').click(); await settle(page, 400); await check('sheet Aniva'); await closeSheet(page);
      await page.locator('#appbar-action [aria-label="Hinzufügen"]').click(); await settle(page, 400); await check('sheet Blutwerte-Plus'); await closeSheet(page);
      if (fixture) {
        await page.locator('#host-bw #grpAuff .mk').first().click(); await settle(page, 500); await check('sheet Marker-Detail'); await closeSheet(page);
        await page.locator('#host-bw #bwShowEmpty').click(); await settle(page, 300); await check('Blutwerte nicht gemessene');
      }
      const badTouch = Object.entries(touch).filter(([, v]) => v.length);
      const badContrast = Object.entries(contrast).filter(([, v]) => v.length);
      expect(badTouch, 'Tippziele unter 44 px: ' + JSON.stringify(badTouch)).toEqual([]);
      expect(badContrast, 'Kontrast unter 4,5:1: ' + JSON.stringify(badContrast)).toEqual([]);
    });
  }

  test('Tippweg <= 2 für die häufigen Aktionen (gezählte Tipps ab Ankunft im Bereich)', async ({ page }) => {
    test.setTimeout(150000);
    await openApp(page, { fixture: true });
    const taps = {};
    /* Körper: Check-in öffnen (1), Blutdruck eintragen (+ → Eintrag = 2), Methode (1) */
    await openArea(page, 'koerper', KOERPER);
    await page.locator('#host-pz #extRows [data-ext="checkin"] .row').click(); taps['Check-in'] = 1;
    await expect(page.locator('#host-ci #ciSave')).toBeVisible(); await openArea(page, 'koerper', KOERPER);
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await page.locator('#host-pz .sheet .menu').getByRole('button', { name: 'Blutdruck eintragen' }).click(); taps['Blutdruck eintragen'] = 2;
    await expect(page.locator('#host-hc .sheet #bpSave')).toBeVisible(); await closeSheet(page);
    /* Ernährung: Tag erfassen (1) */
    await openArea(page, 'ernaehrung', ERNAEHRUNG);
    await page.locator('#host-er #hdToday [data-act="std"]').click(); taps['Heute wie Standard'] = 1;
    await expect(page.locator('#host-er #hdToday [data-act="edit"]')).toBeVisible();
    /* Blutwerte: Wert eintragen (1), Marker-Detail aus Auffällig (1), CSV (2), Aniva buchen (2) */
    await openArea(page, 'blutwerte', BLUTWERTE);
    await page.locator('#host-bw #bwAdd').click(); taps['Wert eintragen'] = 1;
    await expect(page.locator('#host-bw .sheet #f')).toBeVisible(); await closeSheet(page);
    await page.locator('#host-bw #grpAuff .mk').first().click(); taps['Marker-Detail (Auffällig)'] = 1;
    await expect(page.locator('#host-bw .sheet #detail')).toBeVisible(); await closeSheet(page);
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click();
    await expect(page.locator('#host-bw .sheet .menu').getByRole('button', { name: 'CSV exportieren' })).toBeVisible(); taps['CSV exportieren'] = 2; await closeSheet(page);
    await page.locator('#host-bw #bwRows [data-sheet="aniva"]').click();
    await expect(page.locator('#host-bw .sheet #aniva-go')).toBeVisible(); taps['Aniva buchen'] = 2; await closeSheet(page);
    for (const [k, n] of Object.entries(taps)) expect(n, `Tippweg ${k}`).toBeLessThanOrEqual(2);
  });

  test('Bilder: Sheets und Segmente bei 375x812 (Beispieldaten)', async ({ page }) => {
    test.setTimeout(120000);
    await openApp(page, { fixture: true, size: [375, 812] });
    await openArea(page, 'koerper', KOERPER);
    await page.locator('#host-pz #extRows [data-ext="checkin"] .row').click(); await page.waitForFunction(() => BL.nav.current() === 'checkin'); await shot(page, 'ansicht-checkin', false); await openArea(page, 'koerper', KOERPER);
    await page.locator('#appbar-action [aria-label="Hinzufügen"]').click(); await shot(page, 'sheet-koerper-plus', false); await closeSheet(page);
    await openArea(page, 'blutwerte', BLUTWERTE);
    await page.locator('#host-bw #grpAuff .mk').first().click(); await shot(page, 'sheet-marker-detail', false); await closeSheet(page);
    await page.locator('#host-bw #bwAdd').click(); await shot(page, 'sheet-wert-eintragen', false); await closeSheet(page);
    await page.locator('#host-bw #bwRows [data-sheet="aniva"]').click(); await shot(page, 'sheet-aniva', false); await closeSheet(page);
    await page.locator('#host-bw details.grp.cat summary').first().click(); await shot(page, 'blutwerte-kategorie-offen', false);
  });

  /* Echter Export: nur mit BL_REAL_EXPORT=<Pfad>. Ausgabe sind ausschließlich Seitenhöhen und Zählungen, nie Werte oder Namen. */
  test('Echter Export (nur mit BL_REAL_EXPORT): Seitenhöhen <= 2.000 px, Zählungen; Ausgabe nur Zahlen', async ({ page }) => {
    test.setTimeout(240000);
    const REAL = process.env.BL_REAL_EXPORT;
    test.skip(!REAL, 'BL_REAL_EXPORT nicht gesetzt');
    const raw = JSON.parse(fs.readFileSync(REAL, 'utf8'));
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror'));
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
    await page.evaluate(async (data) => { await BL.storeAdmin.ready(); await BL.backup.importJSON(data, { modus: 'ersetzen' }); await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } }, raw);
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && document.getElementById('dock'));
    await settle(page, 1500);
    const out = {};
    for (const [tok, pane, ready, segs] of AREAS) {
      await openArea(page, tok, ready); await settle(page, 1500);
      for (const seg of segs) { await pick(page, tok, seg); out[`${tok}${seg ? '-' + seg : ''}`] = await height(page); }
      if (tok === 'koerper') await page.locator('#host-pz .seg.full button[data-panel-for="erholung"]').click();
      if (tok === 'ernaehrung') await page.locator('#host-er button[data-tab="heute"]').click();
      out[`primaer-${pane}`] = await primaries(page, pane);
    }
    await openArea(page, 'blutwerte', BLUTWERTE);
    out.bw_auffaellig = await page.evaluate(() => { const a = BL.nav.root('bw').getElementById('grpAuff'); return a ? a.querySelectorAll('.mk').length : 0; });
    out.bw_kategorien = await page.evaluate(() => BL.nav.root('bw').querySelectorAll('#list details.grp.cat').length);
    out.bw_querscroll = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    out.er_heute_erfasst = await page.evaluate(() => { const t = BL.er && BL.er.today && BL.er.today(); return t ? (t.erfasst ? 1 : 0) : -1; });
    console.log('B4 echter Export (nur Zahlen): ' + JSON.stringify(out));
    /* begrenzt: Startansichten und alle Körper-Segmente; Verlauf, Plan und Lebensmittel von Ernährung wachsen mit dem Datenbestand und werden nur gemeldet */
    for (const [k, v] of Object.entries(out)) if (/^(koerper|blutwerte|ernaehrung-heute)/.test(k)) expect.soft(v, `Seitenhöhe ${k}: ${v} px`).toBeLessThanOrEqual(2000);
    expect(out.bw_querscroll).toBeLessThanOrEqual(0);
    expect(errors, 'Seitenfehler').toEqual([]);
  });
});
