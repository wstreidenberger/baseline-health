/* Haut & Pflege, Oberfläche (Plan 1.8, P2): Leerzustände der vier Reiter, Produkt-Blatt (ohne und mit Foto, INCI, Filter, Löschen, Archiv), KI-Knopf, Barrierefreiheit (44 px, 320/375 px, Tastatur, Fokus-Rückgabe).
   Nur synthetische Daten. Bilder: docs/integration-1.8/img/ (nur mit BL_P2_SHOTS=1). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const SAMPLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/care-sample.json'), 'utf8'));
const IMGDIR = path.join(ROOT, 'docs/integration-1.8/img');
const SHOTS = process.env.BL_P2_SHOTS === '1';
const NOW = '2026-11-04T10:00:00+01:00';   /* Mittwoch */

async function open(page, { seed = false, size = null } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (size) await page.setViewportSize({ width: size, height: 812 });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.backup && BL.care && BL.nav);
  await page.evaluate(async (cols) => {
    await BL.storeAdmin.clearAll(); await BL.backup.markStarted();
    if (cols) { const db = await BL.store(''); for (const c of Object.keys(cols)) for (const id of Object.keys(cols[c])) await db.doc(c + '/' + id).set(cols[c][id]); }
  }, seed ? SAMPLE.collections : null);
  await page.evaluate(() => BL.nav.go('pflege'));
  await page.waitForFunction(() => { const r = BL.nav.root('pf'); return r && r.querySelector('[data-panel]'); });
  return errors;
}
const root = (page) => page.locator('#host-pf');
const tab = (page, name) => page.evaluate((n) => BL.nav.go('pflege', { sub: n }), name).then(() => page.waitForFunction((n) => { const p = BL.nav.root('pf').querySelector('[data-panel="' + n + '"]'); return p && !p.hidden; }, name));
const sheet = (page) => root(page).locator('.sheet');
const doc = (page, p) => page.evaluate(async (x) => { const s = await (await BL.store('')).doc(x).get(); return s.exists ? s.data() : null; }, p);
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(IMGDIR, name + '.png') }); } };

/** zu große Testbilddatei (1600 x 1200, Rauschen, damit JPEG nicht winzig bleibt) */
async function bigJpeg(page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d');
    const id = x.createImageData(1600, 1200); let s = 12345;
    for (let i = 0; i < id.data.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; id.data[i] = (s >> 8) & 255; id.data[i + 1] = (s >> 12) & 255; id.data[i + 2] = (s >> 4) & 255; id.data[i + 3] = 255; }
    x.putImageData(id, 0, 0); return c.toDataURL('image/jpeg', 0.92).split(',')[1];
  });
  return Buffer.from(b64, 'base64');
}
/** sichtbare Tippziele < 44 px (Raster-Zellen .gx sind Kürzel ohne Tabulatorstopp und ausgenommen) */
const smallTargets = (page, selRoot) => page.evaluate((s) => {
  const bad = [], r = s === 'pf' ? BL.nav.root('pf') : document;
  r.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button]').forEach((el) => {
    if (el.classList.contains('gx')) return;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const b = el.getBoundingClientRect(); if (!b.width || !b.height) return;
    if (el.closest('[hidden]') || el.closest('[data-off]')) return;
    let w = b.width, h = b.height; const ps = getComputedStyle(el, '::after');
    if (ps.content !== 'none' && ps.position === 'absolute') { w = Math.max(w, parseFloat(ps.width) || 0); h = Math.max(h, parseFloat(ps.height) || 0); }
    /* Kontrollkästchen: die Beschriftung (label) ist die Tippfläche */
    const lab = el.closest('label'); if (lab && (el.type === 'checkbox' || el.type === 'radio')) { const lb = lab.getBoundingClientRect(); w = Math.max(w, lb.width); h = Math.max(h, lb.height); }
    if (w < 43.5 || h < 43.5) bad.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(w)}x${Math.round(h)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
  });
  return bad.slice(0, 20);
}, selRoot || 'pf');
const noHScroll = (page) => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, sheet: (() => { const s = BL.nav.root('pf').querySelector('.sheet'); return s ? s.scrollWidth - s.clientWidth : 0; })() }));
/** Kontrast Text/Hintergrund; halbtransparente Hintergründe werden über die Vorfahren gemischt (bis zur Flächenfarbe der Seite) */
const contrast = (page, sels) => page.evaluate((ss) => {
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const bgOf = (e) => {
    const layers = [];
    for (let n = e; n; n = n.parentElement || (n.getRootNode && n.getRootNode().host) || null) { const c = parse(getComputedStyle(n).backgroundColor); if (c.a > 0) layers.push(c); if (c.a >= 1) break; }
    let base = { r: 11, g: 15, b: 20, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) { const c = layers[i]; base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a), a: 1 }; }
    return base;
  };
  const out = [];
  ss.forEach((s) => BL.nav.root('pf').querySelectorAll(s).forEach((e) => {
    if (e.closest('[hidden]') || !e.getClientRects().length) return;
    const a = L(parse(getComputedStyle(e).color)), b = L(bgOf(e)); const [h, l] = a > b ? [a, b] : [b, a]; out.push({ s, r: (h + 0.05) / (l + 0.05) });
  }));
  return out;
}, sels);

test.describe('Haut & Pflege: Reiter und Leerzustände', () => {
  test('Titel „Haut & Pflege“ ungekürzt, vier Reiter, Leerzustand je Reiter, höchstens ein .empty sichtbar', async ({ page }) => {
    const errors = await open(page);
    /* Seit P4 gibt es startPf; der Fall "ohne startPf" wird hier nachgestellt */
    await page.evaluate(() => { delete BL.importer.startPf; BL.nav.go('pflege'); });
    await expect(page.locator('#brand')).toContainText('Haut & Pflege');
    const labels = await root(page).locator('.seg button').allInnerTexts();
    expect(labels).toEqual(['Heute', 'Routinen', 'Produkte', 'Verlauf']);
    /* Heute */
    await expect(root(page).locator('#heuteLeer')).toBeVisible();
    await expect(root(page).locator('#heuteLeerT')).toHaveText('Noch keine Routine fällig. Lege unter „Routinen“ deine erste Routine an.');
    await expect(root(page).locator('#heuteLeerH')).toHaveText('Produkte kannst du vorher oder im Schritt anlegen.');
    await expect(root(page).locator('#heuteLeerBtn')).toHaveText('Routine anlegen');
    expect(await page.evaluate(() => [...BL.nav.root('pf').querySelectorAll('.empty')].filter((e) => !e.closest('[hidden]') && e.getClientRects().length).length)).toBe(1);
    await shot(page, 'ist-pflege-heute-leer');
    await tab(page, 'routinen');
    await expect(root(page).locator('#routinenLeer')).toBeVisible();
    await expect(root(page).locator('#routinenLeerBtn')).toHaveText('Routine anlegen');
    await tab(page, 'produkte');
    await expect(root(page).locator('#produkteLeer')).toBeVisible();
    await expect(root(page).locator('#produkteLeerBtn')).toHaveText('Produkt anlegen');
    await expect(root(page).locator('#produkteLeerFoto')).toBeHidden();   /* ohne BL.importer.startPf (P4) */
    await tab(page, 'verlauf');
    await expect(root(page).locator('#verlaufLeer')).toBeVisible();
    await expect(root(page).locator('#verlaufLeerT')).toHaveText('Der Verlauf füllt sich, sobald du Routinen abhakst.');
    expect(errors).toEqual([]);
  });

  test('„+“ in der App-Bar öffnet das Blatt mit „Produkt anlegen“ und „Routine anlegen“ (Slot pflege:plus)', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => BL.ui.ext.add('pflege:plus', { id: 'test-slot', label: 'Testeintrag', icon: 'plus', onTap() { window.__slot = 1; } }));
    await page.locator('#appbar-action button').first().click();
    const rows = sheet(page).locator('.menu button');
    await expect(rows).toHaveText(['Produkt anlegen', 'Routine anlegen', 'Testeintrag']);
    await rows.nth(0).click();
    await expect(sheet(page).locator('h2')).toHaveText('Produkt anlegen');
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe('Haut & Pflege: Produkte', () => {
  test('Produkt ohne Foto anlegen: Pflichtfelder, INCI-Text wird Liste, Zeile mit Marke und Typ', async ({ page }) => {
    const errors = await open(page);
    await tab(page, 'produkte');
    await root(page).locator('#produkteLeerBtn').click();
    const s = sheet(page);
    await expect(s.locator('h2')).toHaveText('Produkt anlegen');
    await s.locator('button[type=submit]').click();
    await expect(s.locator('[data-err]')).toHaveText('Gib dem Produkt einen Namen.');
    await expect(s.locator('[data-f=name]')).toBeFocused();
    await s.locator('[data-f=name]').fill('Testserum Neu');
    await s.locator('button[type=submit]').click();
    await expect(s.locator('[data-err]')).toHaveText('Wähle mindestens eine Körperstelle.');
    await s.locator('[data-f=marke]').fill('Testmarke');
    await s.locator('[data-f=typ]').selectOption('serum');
    await s.locator('[data-st=gesicht]').click();
    await expect(s.locator('[data-st=gesicht]')).toHaveAttribute('aria-pressed', 'true');
    await s.locator('[data-f=inci]').fill('Aqua, Glycerin\nTestwirkstoff; Parfum');
    await s.locator('[data-f=rx]').check();
    await s.locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    const rows = root(page).locator('#produkteListe .row');
    await expect(rows).toHaveCount(1);
    await expect(rows.first().locator('b')).toContainText('Testserum Neu');
    await expect(rows.first().locator('.pf-rx')).toHaveText('Rx');
    await expect(rows.first().locator('small')).toHaveText('Testmarke · Serum');
    const all = await page.evaluate(() => BL.care.loadAll());
    const p = all.produkte[0];
    expect(p).toMatchObject({ name: 'Testserum Neu', marke: 'Testmarke', typ: 'serum', stellen: ['gesicht'], inci: ['Aqua', 'Glycerin', 'Testwirkstoff', 'Parfum'], inci_quelle: 'manuell', rx: true, status: 'aktiv', hat_bild: false, thumb: null });
    expect('sp_item' in p).toBe(false);
    expect(await doc(page, 'pf_img/' + p.id)).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Produkt mit Foto: Testbild 1600 px wird verkleinert (pf_img ≤ 240 KB, Vorschaubild ≤ 12 KB); Entfernen löscht pf_img', async ({ page }) => {
    const errors = await open(page);
    await tab(page, 'produkte');
    const buf = await bigJpeg(page);
    expect(buf.length).toBeGreaterThan(300 * 1024);
    await root(page).locator('#produkteLeerBtn').click();
    const s = sheet(page);
    await s.locator('[data-f=name]').fill('Fotocreme');
    await s.locator('[data-st=koerper]').click();
    const fc = page.waitForEvent('filechooser');
    await s.locator('[data-foto=galerie]').click();
    await (await fc).setFiles({ name: 'test.jpg', mimeType: 'image/jpeg', buffer: buf });
    await expect(s.locator('[data-bild] img')).toBeVisible({ timeout: 15000 });
    await s.locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    const p = (await page.evaluate(() => BL.care.loadAll())).produkte[0];
    const img = await doc(page, 'pf_img/' + p.id);
    expect(p.hat_bild).toBe(true);
    expect(img.img.length).toBeLessThanOrEqual(240 * 1024);
    expect(Math.max(img.w, img.h)).toBeLessThanOrEqual(960);
    expect(p.thumb.length).toBeLessThanOrEqual(12 * 1024);
    expect(p.thumb).toMatch(/^data:image\/jpeg;base64,/);
    await expect(root(page).locator('#produkteListe .pf-th img')).toBeVisible();
    /* erneut öffnen: Foto kommt aus pf_img; entfernen */
    await root(page).locator('#produkteListe .row').first().click();
    await expect(sheet(page).locator('[data-bild] img')).toBeVisible();
    await sheet(page).locator('[data-foto=weg]').click();
    await expect(sheet(page).locator('[data-bild] img')).toHaveCount(0);
    await expect(sheet(page).locator('[data-foto=kamera]')).toBeFocused();
    await sheet(page).locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await doc(page, 'pf_img/' + p.id)).toBeNull();
    const p2 = (await page.evaluate(() => BL.care.loadAll())).produkte[0];
    expect(p2.hat_bild).toBe(false); expect(p2.thumb).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Filter nach Körperstelle und Status, Archiv ausgegraut', async ({ page }) => {
    const errors = await open(page, { seed: true });
    await tab(page, 'produkte');
    const names = () => root(page).locator('#produkteListe .row b').allInnerTexts().then((l) => l.map((x) => x.replace(/\s*Rx$/, '')));
    expect((await names()).length).toBe(5);
    await root(page).locator('[data-fs=zaehne]').click();
    expect(await names()).toEqual(['Testzahnpasta']);
    await expect(root(page).locator('[data-fs=zaehne]')).toHaveAttribute('aria-pressed', 'true');
    await root(page).locator('[data-fs=alle]').click();
    await root(page).locator('[data-ft=archiviert]').click();
    const arch = await page.evaluate(() => BL.care.loadAll().then((a) => a.produkte.filter((p) => p.status === 'archiviert').length));
    expect((await names()).length).toBe(arch);
    await root(page).locator('[data-fs=haare]').click();
    await expect(root(page).locator('#produkteListe')).toContainText('Keine Produkte für diesen Filter.');
    expect(errors).toEqual([]);
  });

  test('Produkt löschen: zweistufig, Hinweis auf Routinen, Schritt wird Freitext, Foto weg', async ({ page }) => {
    const errors = await open(page, { seed: true });
    await page.evaluate(async () => { await (await BL.store('')).doc('pf_img/creme_test_c3d4').set({ img: 'data:image/jpeg;base64,AAAA', w: 1, h: 1, t: 1 }); });
    await tab(page, 'produkte');
    await root(page).locator('#produkteListe .row', { hasText: 'Testcreme leicht' }).click();
    const del = sheet(page).locator('[data-del]');
    await del.click();
    await expect(del).toHaveText('Wirklich löschen?');
    await expect(sheet(page).locator('[data-err]')).toContainText('steht in 3 Routinen');
    expect(await doc(page, 'pf_produkte/creme_test_c3d4')).not.toBeNull();
    await del.click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await doc(page, 'pf_produkte/creme_test_c3d4')).toBeNull();
    expect(await doc(page, 'pf_img/creme_test_c3d4')).toBeNull();
    const r = await doc(page, 'pf_routinen/gesicht_test_k1l2');
    expect(r.schritte[1]).toMatchObject({ produkt: null, text: 'Testcreme leicht' });
    expect(errors).toEqual([]);
  });

  test('Archiviertes Produkt fehlt in der Auswahl neuer Schritte, pausiertes steht da', async ({ page }) => {
    const errors = await open(page, { seed: true });
    await page.evaluate(async () => {
      const db = await BL.store(''); const a = (await db.doc('pf_produkte/sonne_test_e5f6').get()).data(); await db.doc('pf_produkte/sonne_test_e5f6').set({ ...a, status: 'archiviert' });
      const b = (await db.doc('pf_produkte/zahn_test_i9j0').get()).data(); await db.doc('pf_produkte/zahn_test_i9j0').set({ ...b, status: 'pausiert' });
    });
    await tab(page, 'routinen');
    await root(page).locator('#routinenLeerBtn, #routinenListe').first().waitFor({ state: 'attached' });
    await page.evaluate(() => BL.pflegeUi.openRoutine(null));
    const opts = await sheet(page).locator('[data-steps] select option').allInnerTexts();
    expect(opts.join('|')).not.toContain('Testsonnenschutz');
    expect(opts.join('|')).toContain('Testzahnpasta');
    expect(opts[0]).toBe('Freitext statt Produkt');
    expect(errors).toEqual([]);
  });
});

test.describe('Haut & Pflege: KI-Knopf (Inhaltsstoffe per Foto)', () => {
  test('ohne BL.importer.startPf ausgeblendet; mit startPf und Bild-KI sichtbar, Foto geht an startPf, Entwurf liegt in sessionStorage', async ({ page }) => {
    const errors = await open(page);
    const echtPf = await page.evaluate(() => { const f = BL.importer.startPf; delete BL.importer.startPf; BL.nav.go('pflege'); window.__echtPf = f; return typeof f; });
    expect(echtPf).toBe('function');   // P4 liefert startPf wirklich
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await expect(sheet(page).locator('[data-f=name]')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(sheet(page).locator('[data-ki]')).toBeHidden();
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      window.__pfCalls = [];
      /* wie das echte startPf: der Entwurf entsteht über vorCoach, erst wenn der Weg in den Coach führt (F-2) */
      BL.importer.startPf = async (root, o) => { window.__pfCalls.push({ hasRoot: !!root, mime: o.foto.mime, n: o.foto.base64.length, name: o.foto.name }); o.vorCoach(); return { ok: true, mode: 'key' }; };
      BL.ai.supports = () => Promise.resolve(true);
      BL.ai.status = async () => ({ configured: true, selected: 'anthropic' });   /* F-3: der Knopf braucht eine eingerichtete KI */
    });
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    const s = sheet(page);
    await expect(s.locator('[data-ki-btn]')).toBeVisible();
    await expect(s.locator('[data-ki-btn]')).toHaveText('Inhaltsstoffe per Foto lesen');
    await expect(s.locator('[data-ki-sub]')).toContainText('Foto der Inhaltsstoffliste · ein KI-Aufruf');
    await s.locator('[data-f=name]').fill('Entwurfscreme');
    const buf = await bigJpeg(page);
    await s.locator('[data-ki-btn]').click();
    await expect(sheet(page).last().locator('h2')).toHaveText('Foto der Inhaltsstoffliste');
    const fc = page.waitForEvent('filechooser');
    await sheet(page).last().locator('.menu button', { hasText: 'Aus Galerie' }).click();
    await (await fc).setFiles({ name: 'etikett.jpg', mimeType: 'image/jpeg', buffer: buf });
    await expect.poll(() => page.evaluate(() => window.__pfCalls.length)).toBe(1);
    const call = await page.evaluate(() => window.__pfCalls[0]);
    expect(call).toMatchObject({ hasRoot: true, mime: 'image/jpeg' });
    expect(call.n).toBeLessThan(2 * 1024 * 1024);
    const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem('bl.pf.entwurf')));
    expect(draft.f.name).toBe('Entwurfscreme');
    expect(errors).toEqual([]);
  });

  test('Rückkehr mit Entwurf: Produkt-Blatt öffnet mit den eingetippten Feldern und der KI-Liste', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(async () => {
      const t = Date.now();
      await BL.care.saveProdukt({ id: 'etikett_test_ab12', name: 'etikett test', typ: 'creme', stellen: ['gesicht'], inci: ['Aqua', 'Glycerin'], inci_quelle: 'foto_ki', quelle: 'import' });
      sessionStorage.setItem('bl.pf.entwurf', JSON.stringify({ t: t - 5000, id: null, f: { name: 'Mein Name', marke: 'Meine Marke', typ: 'creme', stellen: ['koerper'], inci: '', rx: false, status: 'aktiv', notiz: '' } }));
      sessionStorage.setItem('bl.pf.oeffnen', '1');   /* gesetzt vom Toast „Öffnen“ der Übernahme: nur dann öffnet sich das Blatt selbst */
    });
    await page.evaluate(() => BL.nav.go('uebersicht')); await page.evaluate(() => BL.nav.go('pflege'));
    const s = sheet(page);
    await expect(s.locator('h2')).toHaveText('Produkt bearbeiten', { timeout: 10000 });
    await expect(s.locator('[data-f=name]')).toHaveValue('Mein Name');
    await expect(s.locator('[data-f=marke]')).toHaveValue('Meine Marke');
    await expect(s.locator('[data-f=inci]')).toHaveValue('Aqua\nGlycerin');
    await expect(s.locator('[data-st=koerper]')).toHaveAttribute('aria-pressed', 'true');
    await expect(s.locator('[data-inci-hint]')).toContainText('bitte prüfen. Keine Bewertung durch die App.');
    expect(await page.evaluate(() => sessionStorage.getItem('bl.pf.entwurf'))).toBeNull();
    expect(errors).toEqual([]);
  });
});

/* ---------- Behebung 1.8.0 (Abnahme-Befunde F-1 bis F-11) ---------- */
const kiAn = (page) => page.evaluate(() => { BL.ai.supports = () => Promise.resolve(true); BL.ai.status = async () => ({ configured: true, selected: 'anthropic' }); });
const draftOf = (page) => page.evaluate(() => sessionStorage.getItem('bl.pf.entwurf'));
const toasts = (page) => page.locator('#toasts .toast');
const R1 = (extra = {}) => ({ name: 'Gesicht', stellen: [], schritte: [{ id: 's1', produkt: null, text: 'Reiniger', produkt_name: '', hinweis: '' }], rhythmus: { art: 'taeglich', slots: ['abends'] }, seit: '2026-10-01', aktiv: true, reihenfolge: 1, erinnerung: null, erstellt: '2026-10-01T08:00:00.000Z', t: 1, ...extra });
const putRoutine = (page, id, r) => page.evaluate(async ([id, r]) => { await (await BL.store('')).doc('pf_routinen/' + id).set(r); }, [id, r]);
const quelleAbbrechen = async (page) => { await expect(page.locator('button[data-menu]').filter({ hasText: 'Aus Galerie' })).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('button[data-menu]').filter({ hasText: 'Aus Galerie' })).toHaveCount(0); };

test.describe('Behebung 1.8.0: F-2 abgebrochener Weg (Entwurf)', () => {
  test('Fotowahl abgebrochen: kein Entwurf, Speichern ergibt genau ein Produkt und kein zweites Blatt', async ({ page }) => {
    const errors = await open(page);
    await kiAn(page);
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await sheet(page).locator('[data-f=name]').fill('Abbruchcreme');
    await sheet(page).locator('[data-st=koerper]').click();
    await sheet(page).locator('[data-ki-btn]').click();
    await quelleAbbrechen(page);
    expect(await draftOf(page)).toBeNull();
    await sheet(page).locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0);
    await page.waitForTimeout(1200);   /* früher öffnete sich hier ein zweites Blatt */
    await expect(sheet(page)).toHaveCount(0);
    const n = await page.evaluate(async () => { const s = await (await BL.store('')).collection('pf_produkte').get(); const o = []; s.forEach((d) => o.push(d.data().name)); return o; });
    expect(n).toEqual(['Abbruchcreme']);
    expect(errors).toEqual([]);
  });

  test('Fotowahl abgebrochen, Blatt geschlossen, Bereich gewechselt und zurück: kein Blatt von selbst', async ({ page }) => {
    const errors = await open(page);
    await kiAn(page);
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await sheet(page).locator('[data-f=name]').fill('Nie speichern');
    await sheet(page).locator('[data-ki-btn]').click();
    await quelleAbbrechen(page);
    await page.keyboard.press('Escape');   /* Blatt schließen */
    await expect(sheet(page)).toHaveCount(0);
    await page.evaluate(() => BL.nav.go('training')); await page.waitForTimeout(400);
    await page.evaluate(() => BL.nav.go('pflege')); await page.waitForTimeout(1200);
    await expect(sheet(page)).toHaveCount(0);
    await expect(toasts(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Weg in den Coach ohne Übernahme: Rückfrage per Toast, nichts öffnet sich ungefragt; „Wiederherstellen“ öffnet das Blatt', async ({ page }) => {
    const errors = await open(page);
    await kiAn(page);
    await page.evaluate(() => { BL.importer.startPf = async (root, o) => { o.vorCoach(); BL.nav.go('uebersicht'); return { ok: true, mode: 'key' }; }; });
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await sheet(page).locator('[data-f=name]').fill('Entwurfscreme');
    await sheet(page).locator('[data-ki-btn]').click();
    const fc = page.waitForEvent('filechooser');
    await page.locator('button[data-menu]').filter({ hasText: 'Aus Galerie' }).click();
    await (await fc).setFiles({ name: 'etikett.jpg', mimeType: 'image/jpeg', buffer: await bigJpeg(page) });
    await expect.poll(() => draftOf(page)).not.toBeNull();
    await page.evaluate(() => BL.nav.go('pflege'));
    await expect(toasts(page).filter({ hasText: 'Blatt von vorhin wiederherstellen?' })).toBeVisible();
    await page.waitForTimeout(500);
    await expect(sheet(page)).toHaveCount(0);   /* nicht ungefragt */
    expect(await draftOf(page)).toBeNull();
    await toasts(page).getByRole('button', { name: 'Wiederherstellen' }).click();
    await expect(sheet(page).locator('[data-f=name]')).toHaveValue('Entwurfscreme');
    expect(errors).toEqual([]);
  });

  test('Entwurf älter als zwei Stunden wird verworfen; spätere Datenänderung öffnet nichts', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => sessionStorage.setItem('bl.pf.entwurf', JSON.stringify({ t: Date.now() - 3 * 3600e3, id: null, f: { name: 'Alt' } })));
    await page.evaluate(() => BL.nav.go('training')); await page.evaluate(() => BL.nav.go('pflege'));
    await page.waitForTimeout(800);
    await expect(sheet(page)).toHaveCount(0);
    await expect(toasts(page)).toHaveCount(0);
    expect(await draftOf(page)).toBeNull();
    /* Entwurf ohne Rückkehr in den Bereich: eine Datenänderung öffnet kein Blatt */
    await page.evaluate(async () => { sessionStorage.setItem('bl.pf.entwurf', JSON.stringify({ t: Date.now(), id: null, f: { name: 'Neu' } })); await BL.care.saveProdukt({ id: 'x_test_ab12', name: 'X', typ: 'creme', stellen: ['gesicht'] }); });
    await page.waitForTimeout(800);
    await expect(sheet(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe('Behebung 1.8.0: F-3 KI-Knopf und Premium-Schranke', () => {
  test('KI nicht eingerichtet: kein Knopf (auch nicht im Leerzustand), Hinweis statt Knopf', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => { BL.ai.supports = () => Promise.resolve(true); BL.ai.status = async () => ({ configured: false, selected: 'anthropic' }); });
    await page.evaluate(() => BL.nav.go('uebersicht')); await page.evaluate(() => BL.nav.go('pflege')); await tab(page, 'produkte');
    await expect(root(page).locator('#produkteLeer')).toBeVisible();
    await expect(root(page).locator('#produkteLeerFoto')).toBeHidden();
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await expect(sheet(page).locator('[data-ki-sub]')).toContainText('ohne Bild-KI');
    await expect(sheet(page).locator('[data-ki-btn]')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('KI eingerichtet, Bilder gehen nicht: kein Knopf', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => { BL.ai.supports = () => Promise.resolve(false); BL.ai.status = async () => ({ configured: true, selected: 'openai' }); });
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await expect(sheet(page).locator('[data-f=name]')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(sheet(page).locator('[data-ki-btn]')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('Premium gesperrt: die Sperre kommt vor der Fotowahl, keine Quellenwahl, kein Entwurf', async ({ page }) => {
    const errors = await open(page);
    await kiAn(page);
    await page.evaluate(() => BL.premium.setTiers({ coach_import: 'premium' }));
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await sheet(page).locator('[data-f=name]').fill('Gesperrt');
    await sheet(page).locator('[data-ki-btn]').click();
    await expect(page.locator('[data-blp], .blp').first()).toBeVisible();
    await expect(page.locator('button[data-menu]').filter({ hasText: 'Aus Galerie' })).toHaveCount(0);
    expect(await draftOf(page)).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Foto gewählt, aber nicht eingelesen (Übergabe statt Coach): Foto wird als Produktfoto angeboten und lässt sich speichern', async ({ page }) => {
    const errors = await open(page);
    await kiAn(page);
    await page.evaluate(() => { BL.importer.startPf = async () => ({ ok: false, reason: 'connector' }); });
    await page.evaluate(() => BL.pflegeUi.openProdukt(null));
    await sheet(page).locator('[data-f=name]').fill('Fotocreme');
    await sheet(page).locator('[data-st=gesicht]').click();
    await sheet(page).locator('[data-ki-btn]').click();
    const fc = page.waitForEvent('filechooser');
    await page.locator('button[data-menu]').filter({ hasText: 'Aus Galerie' }).click();
    await (await fc).setFiles({ name: 'etikett.jpg', mimeType: 'image/jpeg', buffer: await bigJpeg(page) });
    await expect(toasts(page).filter({ hasText: 'Das Foto wurde nicht eingelesen.' })).toBeVisible();
    expect(await draftOf(page)).toBeNull();
    await toasts(page).getByRole('button', { name: 'Als Produktfoto' }).click();
    await expect(sheet(page).locator('.pf-foto-img img')).toBeVisible();
    await sheet(page).locator('button[type=submit]').click();
    await expect(sheet(page)).toHaveCount(0, { timeout: 8000 });
    const d = await page.evaluate(async () => { const s = await (await BL.store('')).collection('pf_produkte').get(); const o = []; s.forEach((x) => o.push(x.data())); return o; });
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ name: 'Fotocreme', hat_bild: true });
    expect(errors).toEqual([]);
  });
});

test.describe('Behebung 1.8.0: F-4 Mitternacht im Bereich', () => {
  test('Bereich offen über Mitternacht: Karte, Kennzahl und Raster wechseln auf den neuen Tag', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.backup && BL.care && BL.nav);
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); await BL.backup.markStarted(); });
    await page.clock.install({ time: new Date('2026-11-04T23:59:40+01:00') });
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.care && BL.nav && BL.i18n && BL.i18n.isReady());
    await putRoutine(page, 'tag_a', R1({ name: 'Tag', schritte: [{ id: 'x1', produkt: null, text: 'A', produkt_name: '', hinweis: '' }], rhythmus: { art: 'taeglich', slots: [] } }));
    await page.evaluate(async () => { await BL.care.log({ routine: 'tag_a' }); BL.nav.go('pflege'); });
    await page.waitForFunction(() => { const r = BL.nav.root('pf'); return r && r.querySelector('#heuteKarten .pf-card'); });
    const pill = () => page.evaluate(() => BL.nav.root('pf').querySelector('#heuteKarten .pf-card .pill').textContent.trim().split(' ')[0]);
    expect(await pill()).toBe('1/1');
    await page.clock.runFor(30000);
    await expect.poll(pill).toBe('0/1');
    expect(await page.evaluate(() => BL.util.day.ymd())).toBe('2026-11-05');
    expect(errors).toEqual([]);
  });
});

test.describe('Behebung 1.8.0: F-7 Fokus nach „Alles erledigt“', () => {
  test('Enter auf „Alles erledigt“ im Reiter Heute: der Fokus bleibt in der Karte', async ({ page }) => {
    const errors = await open(page);
    await putRoutine(page, 'gesicht_a', R1({ schritte: [{ id: 's1', produkt: null, text: 'Reiniger', produkt_name: '', hinweis: '' }, { id: 's2', produkt: null, text: 'Creme', produkt_name: '', hinweis: '' }] }));
    await expect(root(page).locator('#heuteKarten .pf-card')).toBeVisible();
    await root(page).locator('#heuteKarten .pf-menu > summary').click();
    const btn = root(page).locator('#heuteKarten [data-act="all"]');
    await btn.focus();
    await page.keyboard.press('Enter');
    await expect(root(page).locator('#heuteKarten .pf-card .pill')).toContainText('2/2');
    const inCard = await page.evaluate(() => { const a = BL.nav.root('pf').activeElement; return !!a && !!a.closest('#heuteKarten .pf-card') ? a.tagName + ' ' + (a.getAttribute('data-act') || a.className) : 'außerhalb: ' + (a ? a.tagName : 'null'); });
    expect(inCard).not.toMatch(/^außerhalb/);
    expect(errors).toEqual([]);
  });
});

test.describe('Behebung 1.8.0: F-8 Produkt löschen, F-9 Texte, F-10 eigener Name, F-11 Auswahl Zählung', () => {
  test('F-8: nach Umbenennen und Löschen trägt der Schritt den aktuellen Namen', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(async () => {
      await BL.care.saveProdukt({ id: 'creme_abend_ab12', name: 'Creme Abend', typ: 'creme', stellen: ['gesicht'] });
      await BL.care.saveRoutine({ id: 'gesicht_r1', name: 'Gesicht', schritte: [{ produkt: 'creme_abend_ab12', text: '', produkt_name: 'Creme Abend', hinweis: '' }], rhythmus: { art: 'taeglich', slots: ['abends'] }, seit: '2026-10-01' });
      await BL.care.saveProdukt({ id: 'creme_abend_ab12', name: 'Creme Nacht' });
      await BL.care.removeProdukt('creme_abend_ab12');
    });
    const r = await doc(page, 'pf_routinen/gesicht_r1');
    expect(r.schritte[0]).toMatchObject({ produkt: null, text: 'Creme Nacht', produkt_name: 'Creme Nacht' });
    expect(errors).toEqual([]);
  });

  test('F-9: Einzahl „1 Schritt“ und „in 1 Routine“; Tages-Blatt „Haut & Pflege am …“', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(async () => {
      await BL.care.saveProdukt({ id: 'creme_abend_ab12', name: 'Creme Abend', typ: 'creme', stellen: ['gesicht'] });
      await BL.care.saveRoutine({ id: 'gesicht_r1', name: 'Gesicht', schritte: [{ produkt: 'creme_abend_ab12', text: '', produkt_name: 'Creme Abend', hinweis: '' }], rhythmus: { art: 'taeglich', slots: ['abends'] }, seit: '2026-10-01' });
    });
    await tab(page, 'routinen');
    await expect(root(page).locator('#routinenListe .row small')).toContainText('1 Schritt');
    await expect(root(page).locator('#routinenListe .row small')).not.toContainText('1 Schritte');
    await tab(page, 'produkte');
    await root(page).locator('#produkteListe .row', { hasText: 'Creme Abend' }).click();
    await sheet(page).locator('[data-del]').click();
    await expect(sheet(page).locator('[data-err]')).toContainText('in 1 Routine.');
    await page.keyboard.press('Escape');
    await page.evaluate(() => BL.care.openDaySheet(BL.nav.root('pf'), BL.util.day.ymd(), {}));
    await expect(sheet(page).locator('h2')).toContainText('Haut & Pflege am ');
    expect(errors).toEqual([]);
  });

  test('F-9: Training-Hinweis nennt das tatsächliche Verhalten (Chip schon bei laufender Einheit)', async ({ page }) => {
    const errors = await open(page);
    await tab(page, 'routinen');
    await page.evaluate(() => BL.pflegeUi.openRoutine(null));
    await sheet(page).locator('[data-art="ereignis"]').click();
    await expect(sheet(page).locator('[data-ereignis-hint]')).toContainText('Der Chip erscheint schon, solange die Einheit läuft.');
    await expect(sheet(page).locator('[data-ereignis-hint]')).not.toContainText('beendeten');
    expect(errors).toEqual([]);
  });

  test('F-10: eigener Name gilt in aria-label der Reiter-Gruppe und im Tages-Blatt', async ({ page }) => {
    const errors = await open(page);
    await putRoutine(page, 'gesicht_a', R1());
    await page.evaluate(async () => { await BL.config.save({ modules: { pflege: { label: 'Skincare' } } }); });
    await page.evaluate(() => BL.nav.go('uebersicht')); await page.evaluate(() => BL.nav.go('pflege'));
    await expect(root(page).locator('.seg')).toHaveAttribute('aria-label', 'Skincare');
    await page.evaluate(() => BL.care.openDaySheet(BL.nav.root('pf'), BL.util.day.ymd(), {}));
    await expect(sheet(page).locator('h2')).toContainText('Skincare am ');
    expect(errors).toEqual([]);
  });

  test('F-11: die Auswahl „Zählung“ sieht nicht wie eine Feldbeschriftung aus', async ({ page }) => {
    const errors = await open(page);
    await tab(page, 'routinen');
    await page.evaluate(() => BL.pflegeUi.openRoutine(null));
    await sheet(page).locator('[data-art="intervall"]').click();
    const st = await sheet(page).locator('label.pf-rad').first().evaluate((el) => { const c = getComputedStyle(el); return { tt: c.textTransform, ff: c.fontFamily, ls: c.letterSpacing }; });
    expect(st.tt).toBe('none');
    expect(st.ff).not.toMatch(/mono/i);
    const lbl = await sheet(page).locator('.field > label[for]').first().evaluate((el) => getComputedStyle(el).textTransform);
    expect(lbl).toBe('uppercase');   /* echte Feldbeschriftungen bleiben unverändert */
    expect(errors).toEqual([]);
  });
});

test.describe('Haut & Pflege: Barrierefreiheit', () => {
  for (const w of [375, 320]) {
    test(w + ' px: vier Reiter ohne Querscroll, Tippziele ≥ 44 px, Titel ungekürzt, Kontrast ≥ 4,5:1', async ({ page }) => {
      const errors = await open(page, { seed: true, size: w });
      await page.waitForTimeout(900);
      for (const t of ['heute', 'routinen', 'produkte', 'verlauf']) {
        await tab(page, t); await page.waitForTimeout(250);
        const h = await noHScroll(page);
        expect(h.sw, 'Querscroll ' + t).toBeLessThanOrEqual(h.iw);
        expect(await smallTargets(page), 'kleine Ziele in ' + t).toEqual([]);
        await shot(page, 'ist-pflege-' + t + '-' + w);
      }
      const title = await page.evaluate(() => { const b = document.getElementById('brand'), m = b.querySelector('.mark') || b; return { text: m.textContent, sw: m.scrollWidth, cw: m.clientWidth, bw: b.scrollWidth, bcw: b.clientWidth, over: getComputedStyle(m).textOverflow }; });
      expect(title.text).toBe('Haut & Pflege');
      expect(title.sw, 'Titel gekürzt: ' + JSON.stringify(title)).toBeLessThanOrEqual(title.cw + 1);
      await tab(page, 'heute');
      for (const c of await contrast(page, ['.pf-t b', '.pf-t small', '.pill', '.pf-h h3', '.gl', '.gleg', '.btn'])) expect(c.r, c.s).toBeGreaterThanOrEqual(4.5);
      await tab(page, 'verlauf');
      for (const c of await contrast(page, ['.pf-stats p', '.row-t b', '.row-t small', '.sec-t'])) expect(c.r, c.s).toBeGreaterThanOrEqual(4.5);
      await tab(page, 'produkte');
      for (const c of await contrast(page, ['.pf-chip', '.row-t b', '.row-t small', '.pf-rx'])) expect(c.r, c.s).toBeGreaterThanOrEqual(4.5);
      expect(errors).toEqual([]);
    });

    test(w + ' px: Produkt-Blatt und Routinen-Blatt ohne Querscroll, Tippziele ≥ 44 px', async ({ page }) => {
      const errors = await open(page, { seed: true, size: w });
      await tab(page, 'produkte');
      await root(page).locator('#produkteListe .row', { hasText: 'Testwirkstoff Rezept' }).click();
      await expect(sheet(page).locator('[data-f=name]')).toHaveValue('Testwirkstoff Rezept');
      await page.waitForTimeout(400);
      let h = await noHScroll(page);
      expect(h.sw).toBeLessThanOrEqual(h.iw); expect(h.sheet).toBeLessThanOrEqual(1);
      expect(await smallTargets(page), 'Produkt-Blatt').toEqual([]);
      await shot(page, 'ist-pflege-produkt-' + w);
      for (const c of await contrast(page, ['.sheet .field>label', '.sheet .hint', '.sheet .pf-chip', '.sheet .pf-t small'])) expect(c.r, c.s).toBeGreaterThanOrEqual(4.5);
      await page.keyboard.press('Escape');
      await tab(page, 'routinen');
      await root(page).locator('#routinenListe .row', { hasText: 'Gesicht' }).click();
      await expect(sheet(page).locator('[data-f=name]')).toHaveValue('Gesicht');
      await page.waitForTimeout(400);
      h = await noHScroll(page);
      expect(h.sw).toBeLessThanOrEqual(h.iw); expect(h.sheet).toBeLessThanOrEqual(1);
      expect(await smallTargets(page), 'Routinen-Blatt').toEqual([]);
      await shot(page, 'ist-pflege-routine-' + w);
      /* alle Rhythmusarten ohne Querscroll */
      for (const a of ['wochentage', 'intervall', 'ereignis']) {
        await sheet(page).locator('[data-art=' + a + ']').click();
        h = await noHScroll(page); expect(h.sw, a).toBeLessThanOrEqual(h.iw); expect(h.sheet, a).toBeLessThanOrEqual(1);
        expect(await smallTargets(page), 'Rhythmus ' + a).toEqual([]);
      }
      for (const c of await contrast(page, ['.sheet .field>label', '.sheet .hint', '.sheet .pf-chip', '.sheet .pf-note'])) expect(c.r, c.s).toBeGreaterThanOrEqual(4.5);
      expect(errors).toEqual([]);
    });
  }

  test('Tastatur: Zeile mit Enter öffnen, Tab bleibt im Blatt, Escape schließt, Fokus kehrt zur Zeile zurück (Produkt und Routine)', async ({ page }) => {
    const errors = await open(page, { seed: true });
    await tab(page, 'produkte');
    const row = root(page).locator('#produkteListe .row').first();
    await row.focus(); await page.keyboard.press('Enter');
    await expect(sheet(page)).toBeVisible();
    for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!BL.nav.root('pf').querySelector('.sheet').contains(BL.nav.root('pf').activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => { const a = BL.nav.root('pf').activeElement; return a && a.getAttribute('data-pid'); })).toBeTruthy();
    await tab(page, 'routinen');
    const rr = root(page).locator('#routinenListe .row').first();
    await rr.focus(); await page.keyboard.press('Enter');
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => { const a = BL.nav.root('pf').activeElement; return a && a.getAttribute('data-rid'); })).toBeTruthy();
    expect(errors).toEqual([]);
  });

  test('Chips und Schalter tragen aria-pressed bzw. role=switch; Raster-Zeilen role=group mit Beschriftung', async ({ page }) => {
    const errors = await open(page, { seed: true });
    await tab(page, 'verlauf');
    const groups = await root(page).locator('#verlaufGrid .gc').evaluateAll((els) => els.map((e) => [e.getAttribute('role'), e.getAttribute('aria-label')]));
    expect(groups.length).toBeGreaterThan(0);
    for (const [r, l] of groups) { expect(r).toBe('group'); expect(l).toMatch(/fälligen Tagen erledigt|Tagen erledigt/); }
    await tab(page, 'produkte');
    for (const b of await root(page).locator('#produktFilter button').all()) expect(await b.getAttribute('aria-pressed')).toMatch(/true|false/);
    await root(page).locator('#produkteListe .row').first().click();
    expect(await sheet(page).locator('[data-f=rx]').getAttribute('role')).toBe('switch');
    expect(errors).toEqual([]);
  });
});

test.describe('Behebung 1.8.0: F-5 Coach sieht keine Pflege-Erinnerungen', () => {
  test('get_reminders lässt Erinnerungen vom Typ „pflege“ aus, andere bleiben', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(async () => {
      const db = await BL.store('');
      await db.doc('erinnerungen/p1').set({ id: 'p1', typ: 'pflege', titel: 'Gesicht abends', zeit: '21:00', tage: null, aktiv: true, ziel: 'pflege:heute' });
      await db.doc('erinnerungen/c1').set({ id: 'c1', typ: 'checkin', titel: 'Check-in', zeit: '08:00', tage: null, aktiv: true });
    });
    const out = await page.evaluate(async () => JSON.stringify(await BL.tools.list().find((x) => x.name === 'get_reminders').execute({}, {})));
    expect(out).toContain('Check-in');
    expect(out).not.toContain('pflege');
    expect(out).not.toContain('Gesicht abends');
    expect(JSON.parse(out).anzahl).toBe(1);
    expect(errors).toEqual([]);
  });
});
