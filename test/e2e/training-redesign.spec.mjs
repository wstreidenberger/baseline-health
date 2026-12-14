/* Training-Redesign (Welle B2, WP-R2-tl, PLAN-REDESIGN 5.2/6.2/6.4): schlanker Kopf, Hero mit einer Hauptaktion, Live-Ablauf mit Rückmelde-Sheet,
   Mini-Leiste (Sender), Suchliste im Plan, „+“-Sheet (Schnellsatz, Erweiterungspunkt), Tippfolgen <= 2, Seitenhöhe, Querscroll, Tippziele, Kontrast.
   Alle Daten synthetisch (test/fixtures/export-sample.json bzw. leere Datenbank). Bilder in test-results/b2/. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const OUT = path.resolve(import.meta.dirname, '../../test-results/b2');
fs.mkdirSync(OUT, { recursive: true });
const tl = (page) => page.locator('#host-tl');
const settle = (page, ms = 700) => page.waitForTimeout(ms);
/** Faltzeile des Plans/Verlaufs offen halten: öffnet nur, wenn sie noch zu ist (D3 S: „Übungen“ ist beim Öffnen offen) */
const openFold = async (page, key) => { const d = tl(page).locator(`details[data-pd="${key}"]`); if (!(await d.evaluate((e) => e.open))) await d.locator('> summary').click(); };

/** App öffnen (Fixture oder leer), Erststart beenden, Konsolenfehler sammeln */
async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  if (o.fixture) await loadFixture(page, { reload: false }); else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  /* die Einnahme-Frage beim Start (training-einnahme.spec.mjs) würde die Startwege hier verlängern */
  await page.evaluate(() => BL.config.save({ tl: { vorfrage: false } }));
  return errors;
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const where = (page) => page.evaluate(() => BL.nav.current() + (BL.nav.currentSub() ? '/' + BL.nav.currentSub() : ''));
async function openTraining(page, sub) {
  await go(page, 'training', sub ? { sub } : null);
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt/.test(r.getElementById('view').textContent); }, null, { timeout: 15000 });
  await settle(page, 500);
}
const shot = async (page, name, full = true) => { await settle(page, 400); await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full }); };
const height = (page) => page.evaluate(() => document.documentElement.scrollHeight);
const noScroll = async (page, name) => { const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); expect.soft(r.sw, `Querscroll in ${name}`).toBeLessThanOrEqual(r.iw); };
const dbDoc = (page, p) => page.evaluate(async (p) => { const s = await BL.store(''); const d = await s.doc(p).get(); return d.exists ? JSON.parse(JSON.stringify(d.data())) : null; }, p);
const dbList = (page, c) => page.evaluate(async (c) => { const s = await BL.store(''); const q = await s.collection(c).get(); return q.docs.map((d) => JSON.parse(JSON.stringify(d.data()))); }, c);

/* Hauptaktionen im ersten Viewport (wie redesign.spec): .btn.primary bzw. .btn ohne ghost/sm */
const primaries = (page) => page.evaluate(() => {
  const root = BL.nav.root('tl'), dockTop = document.getElementById('dock').getBoundingClientRect().top;
  return [...root.querySelectorAll('.btn.primary,.btn:not(.ghost):not(.sm):not(.danger):not(.warn)')].filter((el) => {
    if (el.closest('[hidden]') || el.closest('[data-off]') || getComputedStyle(el).display === 'none') return false;
    const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < dockTop && r.bottom > 0;
  }).length;
});

/* Tippziele < 44 px in einem Root (mit ::after-Fläche); Sheets liegen im selben Root */
const scanTouch = (page) => page.evaluate(() => {
  const root = BL.nav.root('tl'), bad = [];
  root.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button]').forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) return;
    if (el.closest('[hidden]') || el.closest('.hidden')) return;
    if (cs.clipPath === 'inset(50%)' && parseFloat(cs.opacity) === 0) return;      /* nur für Vorleser (Satz löschen per Wischen, 2.41.2) */
    { const host = el.tagName === 'SUMMARY' ? el.parentElement.parentElement : el; if (host && host.closest('details:not([open])')) return; }          /* Inhalt eines geschlossenen Abschnitts */
    if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')) return;
    let w = r.width, h = r.height; const ps = getComputedStyle(el, '::after');
    if (ps.content !== 'none' && ps.position === 'absolute') { const ext = (v) => Math.max(0, -(parseFloat(v) || 0)); w += ext(ps.left) + ext(ps.right); h += ext(ps.top) + ext(ps.bottom); }
    if (el.closest('.segs') && h >= 43.5 && w >= 28) return;                         /* Fortschrittsleiste der Einheit: Abschnitte teilen die Breite (WCAG 2.5.8: 24 px) */
    if (w < 43.5 || h < 43.5) bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ')[0]} ${Math.round(w)}x${Math.round(h)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
  });
  return bad.slice(0, 30);
});

/* WCAG-Kontrast des Textes ausgewählter Elemente gegen den ersten deckenden Hintergrund darüber */
const contrastOf = (page, sels) => page.evaluate((sels) => {
  const root = BL.nav.root('tl');
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] == null ? 1 : p[3] }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement || (e.getRootNode() && e.getRootNode().host)) { const b = parse(getComputedStyle(e).backgroundColor); if (b && b.a > 0.9) return b; } return { r: 12, g: 16, b: 22, a: 1 }; };
  const out = [];
  sels.forEach((sel) => {
    const el = [...root.querySelectorAll(sel)].find((x) => x.getClientRects().length && !x.closest('[hidden]'));
    if (!el) { out.push({ sel, missing: true }); return; }
    const fg = parse(getComputedStyle(el).color), bg = bgOf(el), L1 = lum(fg), L2 = lum(bg);
    out.push({ sel, ratio: Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100 });
  });
  return out;
}, sels);

/* Satz der ersten Übung ausfüllen und abhaken: alle Arbeitssätze, damit sich das Rückmelde-Sheet öffnet */
async function tickAllSets(page) {
  const rows = tl(page).locator('.focus .set');
  const n = await rows.count();
  for (let i = 0; i < n; i++) {
    const row = rows.nth(i);
    if (await row.evaluate((r) => r.classList.contains('on'))) continue;
    const kg = row.locator('[data-f="kg"]'), reps = row.locator('[data-f="reps"]');
    if (await kg.count()) { if (!(await kg.inputValue())) await kg.fill('20'); }
    if (!(await reps.inputValue())) await reps.fill('10');
    await row.locator('[data-chk]').click();
    const no = tl(page).locator('.fremd-sheet [data-fremdno]');                      /* 20 kg weicht stark vom letzten Mal ab: Home-Gym-Nachfrage (Kommentare 06.11.) */
    if (await no.count()) await no.click();
  }
}

test.describe('Training: Start, Live, Verlauf, Plan (Redesign)', () => {
  test('1 Start: schlanker Kopf Start · Verlauf · Plan, Hero „Nächstes Training“ mit genau einer Hauptaktion, Höhe <= 2000 px, kein Querscroll, Tippziele, Kontrast', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openTraining(page);
    expect(await tl(page).locator('.bnav > button').allTextContents()).toEqual(['Start', 'Verlauf', 'Plan']);   /* 2.37.0: Reiter heißt wieder „Plan“ (Protokoll-Leiste steht oben) */
    await expect(tl(page).locator('.bnav')).toHaveClass(/\bseg\b.*\bfull\b|\bfull\b.*\bseg\b/);
    const hero = tl(page).locator('.hero-action').first();
    await expect(hero).toBeVisible();
    await expect(hero.locator('.bl2-say')).toContainText('Als Nächstes');                 /* D3 T: Antwort-Satz statt Eyebrow „Nächstes Training“ */
    await expect(hero.locator('.bl2-btn.big')).toHaveCount(1);
    await expect(hero.locator('.bl2-btn.big')).toContainText('Training starten');
    await expect(hero.locator('[data-go="train"]')).toHaveCount(1);          /* Punkt 4: kein „Anpassen“, kein data-quickstart */
    await expect(hero.locator('[data-quickstart]')).toHaveCount(0);
    await expect(hero.locator('.bl2-btn, .btn')).toHaveCount(1);
    expect(await tl(page).locator('.bl2-btn.big:visible').count(), 'sichtbare Hauptknöpfe').toBe(1);
    const h = await height(page); expect(h, `Seitenhöhe Start ${h}`).toBeLessThanOrEqual(2000);
    /* Kopfhöhe: schlank (Segment, Zahnrad, Status), nicht mehr die alte Titelzeile mit Datum */
    const headH = await tl(page).locator('header').evaluate((el) => el.getBoundingClientRect().height);
    expect(headH, `Kopf ${headH}`).toBeLessThanOrEqual(90);
    expect(await scanTouch(page), 'Tippziele < 44 px auf Start').toEqual([]);
    const c = await contrastOf(page, ['.hero-action .bl2-sm', '.tl-last small', '.bl2-hint span', '.seg.full > button:not([aria-pressed="true"])', '#status', '.note']);
    for (const r of c) if (!r.missing) expect.soft(r.ratio, `Kontrast ${r.sel}`).toBeGreaterThanOrEqual(4.5);
    for (const w of [320, 360, 375]) { await page.setViewportSize({ width: w, height: 812 }); await settle(page, 300); await noScroll(page, `Start ${w}`); }
    await page.setViewportSize({ width: 375, height: 812 });
    await shot(page, 'start-fixture');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('2 Verlauf und Plan: Höhe <= 2000 px, kein Querscroll, Tippziele, Statistik zuerst, Export sichtbar', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openTraining(page);
    await tl(page).locator('[data-nav="hist"]').click(); await settle(page, 500);
    await expect(tl(page).locator('[data-nav="hist"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await tl(page).locator('#view section.st').count(), 'Statistik im Verlauf').toBe(1);
    expect(await tl(page).locator('#view').evaluate((v) => v.children[0].classList.contains('st')), 'Statistik steht ganz oben').toBe(true);
    await tl(page).locator('details[data-pd="sich"] > summary').click();          /* D3 T: Sicherung ist eine Faltzeile (zu) */
    await expect(tl(page).locator('[data-export="json"]')).toBeVisible();
    await expect(tl(page).locator('[data-export="csv"]')).toBeVisible();
    const hh = await height(page); expect(hh, `Verlauf ${hh}`).toBeLessThanOrEqual(2000);
    expect(await scanTouch(page), 'Tippziele im Verlauf').toEqual([]);
    for (const w of [320, 360, 375]) { await page.setViewportSize({ width: w, height: 812 }); await settle(page, 250); await noScroll(page, `Verlauf ${w}`); }
    await page.setViewportSize({ width: 375, height: 812 });
    await shot(page, 'verlauf-fixture');
    await tl(page).locator('[data-nav="plan"]').click(); await settle(page, 500);
    const hp = await height(page); expect(hp, `Plan ${hp}`).toBeLessThanOrEqual(2000);
    await expect(tl(page).locator('.hero-action h2.bl2-say')).toHaveText(/^(\d+ Abläufe, \d+ Übungen|Zyklus mit \d+ Einheiten)\.$/);   /* D3 T: Plan-Kopf als Satz */
    await expect(tl(page).locator('[data-wizard]')).toHaveText('Neuen Plan erstellen');
    expect(await scanTouch(page), 'Tippziele im Plan').toEqual([]);
    for (const w of [320, 360, 375]) { await page.setViewportSize({ width: w, height: 812 }); await settle(page, 250); await noScroll(page, `Plan ${w}`); }
    await page.setViewportSize({ width: 375, height: 812 });
    await shot(page, 'plan-fixture');
    /* Abschnitte aufgeklappt: auch dort Tippziele ab 44 px */
    for (const d of await tl(page).locator('details.pd > summary').all()) await d.click();
    expect(await scanTouch(page), 'Tippziele im Plan mit offenen Abschnitten').toEqual([]);
    await noScroll(page, 'Plan offen');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('3 Live-Ablauf: Starten, Satz eintragen und abhaken, Rückmelde-Sheet nach dem letzten Haken, Abschließen; tl:session in jeder Phase', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page, { fixture: true });
    await page.evaluate(() => { window.__sess = []; BL.on('tl:session', (s) => window.__sess.push(JSON.parse(JSON.stringify(s)))); });
    await openTraining(page);
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await tl(page).locator('#b-start').click();
    await expect(tl(page).locator('#liveh')).toBeVisible();
    await expect(tl(page).locator('#hnav')).toBeHidden();
    await expect(tl(page).locator('.focus')).toBeVisible();
    await expect(tl(page).locator('#livepos')).toContainText('Übung 1 von');
    await page.waitForFunction(() => window.__sess.some((s) => s && s.open && s.title), null, { timeout: 8000 });
    await shot(page, 'live-einheit', false);
    expect(await scanTouch(page), 'Tippziele in der Live-Ansicht').toEqual([]);
    /* alle Sätze der ersten Übung: nach dem letzten Haken öffnet sich das Sheet „Wie war’s?“ */
    await tickAllSets(page);
    const sheet = tl(page).locator('.sheet.fb-sheet');
    await expect(sheet).toBeVisible({ timeout: 8000 });
    await expect(sheet.locator('h2')).toContainText('Wie war');
    expect(await page.evaluate(() => window.__sess.some((s) => s && s.open && typeof s.rest === 'number' && s.rest > 0)), 'Pause meldet rest in Sekunden').toBe(true);
    await shot(page, 'live-rueckmeldung', false);
    await sheet.locator('[data-rir="2"]').click();
    await sheet.locator('[data-energy="3"]').click();
    await sheet.locator('[data-joint="0"]').click();
    await expect(sheet.locator('[data-rir="2"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await scanTouch(page), 'Tippziele im Rückmelde-Sheet').toEqual([]);
    await sheet.locator('[data-fbdone]').click();
    await expect(tl(page).locator('.sheet.fb-sheet')).toHaveCount(0);
    await expect(tl(page).locator('#livepos')).toContainText('Übung 2 von');       /* „Weiter“ springt zur nächsten Übung */
    /* gespeichert: Satz, Rückmeldung (Zeile „Wie war’s?“ führt zurück) */
    await page.waitForFunction(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.some((d) => { const x = d.data(); return !x.finished && (x.ex || []).some((e) => e.rir === 2 && e.energy === 3 && e.jointSet === true && e.sets.some((z) => z.done)); }); }, null, { timeout: 8000 });
    await tl(page).locator('.segs [data-jump="0"]').click();                         /* zurück zur ersten Übung */
    await expect(tl(page).locator('#livepos')).toContainText('Übung 1 von');
    await expect(tl(page).locator('.fbrow')).toContainText('RIR 2');
    /* Tippziele: Zurück-Taste der Live-Kopfzeile und Rückmelde-Zeile je mindestens 44 px (das Zahnrad entfällt seit 1.9, B3) */
    const boxes = await page.evaluate(() => { const root = BL.nav.root('tl'); return ['#liveback', '.fbrow'].map((s) => { const el = root.querySelector(s), r = el.getBoundingClientRect(); return { s, w: Math.round(r.width), h: Math.round(r.height), vis: r.width > 0 && r.height > 0 }; }); });
    for (const b of boxes) { expect(b.vis, b.s + ' sichtbar').toBe(true); expect(b.w, b.s + ' Breite').toBeGreaterThanOrEqual(44); expect(b.h, b.s + ' Höhe').toBeGreaterThanOrEqual(44); }
    expect(await scanTouch(page), 'Tippziele mit Rückmelde-Zeile').toEqual([]);
    await tl(page).locator('.fbrow').click();
    await expect(tl(page).locator('.sheet.fb-sheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(tl(page).locator('.sheet.fb-sheet')).toHaveCount(0);
    /* Abschließen */
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('#b-finish').click();
    await tl(page).locator('[data-fin="go"]').click();                               /* übrige Übungen offen: „Trotzdem abschließen“ (Kommentare 06.11.) */
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    await page.waitForFunction(() => window.__sess.length && window.__sess[window.__sess.length - 1].open === false, null, { timeout: 8000 });
    const fin = (await dbList(page, 'sessions')).filter((s) => s.finished && !s.quick);
    expect(fin.some((s) => (s.ex || []).some((e) => e.rir === 2 && e.energy === 3 && e.jointSet === true)), 'abgeschlossene Einheit mit Rückmeldung gespeichert').toBe(true);
    await shot(page, 'live-abgeschlossen');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('4 Mini-Leiste (Sender): offene Einheit meldet tl:session, Wechsel zu Heute zeigt „Training läuft“ mit Pause, Tipp führt in die Live-Ansicht, Ende blendet aus', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openTraining(page);
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await tl(page).locator('#b-start').click();
    await expect(tl(page).locator('.focus')).toBeVisible();
    await tickAllSets(page);                                                         /* startet die Pause */
    await page.keyboard.press('Escape');
    await go(page, 'uebersicht'); await settle(page, 800);
    const mini = page.locator('#minibar');
    await expect(mini).toBeVisible();
    await expect(mini).toContainText('Training läuft');
    await expect(mini).toContainText('Pause');
    await shot(page, 'minileiste', false);
    await mini.click();
    await page.waitForFunction(() => BL.nav.current() === 'training' && BL.nav.currentSub() === 'train');
    await expect(tl(page).locator('.focus')).toBeVisible();
    /* auf Heute: „Heute dran“ bietet Fortsetzen */
    await go(page, 'uebersicht'); await settle(page, 800);
    await expect(page.locator('#host-ov #timeList [data-art="training"]')).toContainText('Training läuft');   /* D2: Zeile der Zeitliste statt Hero-Knopf */
    await go(page, 'training', { sub: 'train' }); await settle(page, 500);
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('#b-finish').click();
    await tl(page).locator('[data-fin="go"]').click();                               /* übrige Übungen offen: „Trotzdem abschließen“ (Kommentare 06.11.) */
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    await go(page, 'uebersicht'); await settle(page, 600);
    await expect(mini).toBeHidden();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('5 Plan: Katalog als Suchliste (Suche, Gruppenfilter, Einstellungen aufklappen, Ablauf-Sheet), Abläufe in Abschnitt', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openTraining(page, 'plan');
    await expect(tl(page).locator('[data-nav="plan"]')).toHaveAttribute('aria-pressed', 'true');
    await openFold(page, 'cat');                                                      /* D3 S: Faltzeile „Übungen“ ist beim Öffnen offen */
    const total = await tl(page).locator('#catlist .cat').count();
    expect(total).toBeGreaterThanOrEqual(30);
    const vis = () => tl(page).locator('#catlist .cat:not([hidden])').count();
    expect(await vis()).toBe(total);
    await tl(page).locator('#cat-q').fill('bein');
    const some = await vis(); expect(some).toBeGreaterThan(0); expect(some).toBeLessThan(total);
    expect(await tl(page).locator('#catlist .cat:not([hidden]) .cname b').allTextContents()).toEqual(expect.arrayContaining([expect.stringMatching(/bein/i)]));
    await tl(page).locator('#cat-q').fill('zzzzzz');
    expect(await vis()).toBe(0); await expect(tl(page).locator('#catnone')).toBeVisible();
    await tl(page).locator('#cat-q').fill('');
    expect(await vis()).toBe(total);
    await tl(page).locator('[data-catg="Brust"]').click();
    expect(await vis()).toBeGreaterThan(0); expect(await vis()).toBeLessThan(total);
    await tl(page).locator('[data-catg=""]').click();
    expect(await vis()).toBe(total);
    /* Einstellungen einer Übung aufklappen (Tipp auf den Namen) */
    const row = tl(page).locator('#catlist .cat').first();
    await expect(row.locator('.cc')).toBeHidden();
    await row.locator('.cname').click();
    await expect(row.locator('.cc')).toBeVisible();
    await expect(row.locator('[data-cat$="|sets"]')).toBeVisible();
    await shot(page, 'plan-katalog-offen', false);
    /* Ablauf-Sheet der Übung (BL.exvis) */
    await row.locator('[data-exvis]').click();
    await expect(tl(page).locator('#sheet .sheet')).toBeVisible();
    await tl(page).locator('#sheet .sheet [data-close]').last().click();
    await expect(tl(page).locator('#sheet .sheet')).toHaveCount(0);
    /* Abläufe und Varianten: aufklappen, Variante nach Rotation entfernen ist ohne Zyklus unverändert */
    await tl(page).locator('details[data-pd="blocks"] > summary').click();
    await expect(tl(page).locator('[data-sort="blocks"]')).toBeVisible();
    expect(await tl(page).locator('[data-rmvar]').count()).toBeGreaterThan(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('6 Tippfolgen: alle Trainingsfunktionen in höchstens zwei Tipps (Starten, Fortsetzen, Schnellsatz, Homegym, Plan bearbeiten, Katalog-Ablauf, Statistik 30 Tage, Einheit bearbeiten, Export)', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await page.evaluate(() => { window.__saved = []; });
    await openTraining(page);
    const home = () => tl(page).locator('[data-nav="home"]');
    /* Einheit bearbeiten: Start-Kachel „Letztes Training“ (1) */
    await tl(page).locator('[data-edit-last]').click();
    await expect(tl(page).locator('#liveh')).toBeVisible();
    await expect(tl(page).locator('#liveback span')).toHaveText('Zurück');
    await tl(page).locator('#liveback').click();
    await expect(home()).toBeVisible();
    /* Statistik 30 Tage: Verlauf (1), Chip (2) */
    await tl(page).locator('[data-nav="hist"]').click();
    await tl(page).locator('[data-stp="m"]').click();
    await expect(tl(page).locator('[data-stp="m"]')).toHaveAttribute('aria-pressed', 'true');
    /* Einheit bearbeiten: Verlauf (1), Öffnen (2) */
    await tl(page).locator('[data-edit]').first().click();
    await expect(tl(page).locator('#liveh')).toBeVisible();
    await tl(page).locator('#liveback').click();
    await expect(tl(page).locator('[data-nav="hist"]')).toHaveAttribute('aria-pressed', 'true');
    /* Export JSON und CSV: ab Reiter Verlauf: Faltzeile „Sicherung“ (1), Knopf (2) liefert die Datei (D3 T: Sicherung ist eine Faltzeile) */
    await tl(page).locator('details[data-pd="sich"] > summary').click();
    for (const [kind, ext] of [['json', /^trainingslog-.*\.json$/], ['csv', /^trainingslog-saetze-.*\.csv$/]]) {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), tl(page).locator(`[data-export="${kind}"]`).click()]);
      expect(dl.suggestedFilename()).toMatch(ext);
    }
    /* Plan bearbeiten: Plan (1), Abschnitt (2) */
    await tl(page).locator('[data-nav="plan"]').click();
    await tl(page).locator('details[data-pd="blocks"] > summary').click();
    await expect(tl(page).locator('[data-sort="blocks"]')).toBeVisible();
    /* Katalog-Ablauf ansehen: Plan (1), Faltzeile Katalog (2), „Ablauf“ (3) (D3 T: Katalog liegt in einer Faltzeile, Bauplan Teil 2, Plan) */
    await openFold(page, 'cat');                                                      /* D3 S (S-2): Faltzeile „Übungen“ ist beim Öffnen schon offen: kein eigener Tipp */
    await tl(page).locator('#catlist .cat').first().locator('[data-exvis]').click();
    await expect(tl(page).locator('#sheet .sheet')).toBeVisible();
    await tl(page).locator('#sheet .sheet [data-close]').last().click();
    /* Schnellsatz: „+“ (1), Speichern (2) */
    await home().click();
    await page.locator('#appbar-action .ab-btn').first().click();
    await expect(tl(page).locator('.sheet.plus-sheet #qk')).toBeVisible();
    await tl(page).locator('.sheet.plus-sheet #q-reps').fill('8');
    if (await tl(page).locator('.sheet.plus-sheet #q-kg').count()) await tl(page).locator('.sheet.plus-sheet #q-kg').fill('12');
    await tl(page).locator('.sheet.plus-sheet [data-qsave]').click();
    await expect(tl(page).locator('.sheet.plus-sheet .qk .note b')).toHaveText('Heute:');
    await page.keyboard.press('Escape');
    await page.waitForFunction(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.some((d) => d.data().quick && d.data().ex.some((e) => e.sets.some((z) => z.done))); }, null, { timeout: 8000 });
    /* Homegym: „+“ (1), Zeile (2) */
    await page.locator('#appbar-action .ab-btn').first().click();
    await tl(page).locator('.sheet.plus-sheet [data-menu]', { hasText: 'Zuhause starten · A' }).click();   /* 09.12.2026: Heimplan A–D (Zirkel) statt leerer Homegym-Einheit */
    await expect(tl(page).locator('#liveh')).toBeVisible();
    await expect(tl(page).locator('.hmtag')).toHaveText('Zuhause A');
    /* Fortsetzen: aus der Live-Ansicht Start (1), Fortsetzen (2) */
    await tl(page).locator('#liveback').click();
    await expect(tl(page).locator('.hero-action .bl2-say')).toHaveText('Einheit läuft.');
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await expect(tl(page).locator('#liveh')).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('6b Tippfolgen ab Start des Bereichs (D3 S, S-2): Ablauf, Übung einstellen und Deload in 2 Tipps; Modus wählen, „Anzeige im Training“ und Export dürfen 3 brauchen', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page, { fixture: true });
    let n = 0;
    const tap = async (loc) => { await loc.click(); n++; };
    /* Ablauf einer Übung: Reiter Plan (1), „Ablauf“ (2): die Faltzeile „Übungen“ ist beim Öffnen offen */
    await openTraining(page); n = 0;
    await tap(tl(page).locator('[data-nav="plan"]'));
    await expect(tl(page).locator('details[data-pd="cat"]')).toHaveJSProperty('open', true);
    await tap(tl(page).locator('#catlist .cat').first().locator('[data-exvis]'));
    await expect(tl(page).locator('#sheet .sheet')).toBeVisible();
    expect(n, 'Ablauf einer Übung').toBe(2);
    await tl(page).locator('#sheet .sheet [data-close]').last().click();
    /* Übung einstellen: Reiter Plan (1), Name der Übung (2) */
    await openTraining(page); await tl(page).locator('[data-nav="home"]').click(); n = 0;
    await tap(tl(page).locator('[data-nav="plan"]'));
    const row = tl(page).locator('#catlist .cat').first();
    await tap(row.locator('.cname'));
    await expect(row.locator('[data-cat$="|sets"]')).toBeVisible();
    expect(n, 'Übung einstellen').toBe(2);
    /* Ausnahmen mit 3 Tipps (einmal eingerichtet bzw. gelegentlich): Modus wählen, „Anzeige im Training“, Export */
    await tl(page).locator('[data-nav="home"]').click(); n = 0;
    await tap(tl(page).locator('[data-nav="plan"]'));
    await tap(tl(page).locator('details[data-pd="mode"] > summary'));
    await tap(tl(page).locator('[data-goal]:not([aria-pressed="true"])').first());
    expect(n, 'Modus wählen (Ausnahme)').toBe(3);
    await tl(page).locator('[data-nav="home"]').click(); n = 0;
    await tap(tl(page).locator('[data-nav="plan"]'));
    await tap(tl(page).locator('details[data-pd="anz"] > summary'));
    await expect(tl(page).locator('[data-tlref]')).toBeVisible();
    await tap(tl(page).locator('[data-tlref]'));
    expect(n, 'Verweis „Anzeige im Training“ (Ausnahme)').toBe(3);
    await go(page, 'training', { sub: 'home' }); await settle(page, 500); n = 0;
    await tap(tl(page).locator('[data-nav="hist"]'));
    await tap(tl(page).locator('details[data-pd="sich"] > summary'));
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), tap(tl(page).locator('[data-export="json"]'))]);
    expect(dl.suggestedFilename()).toMatch(/^trainingslog-.*\.json$/);
    expect(n, 'Export (Ausnahme)').toBe(3);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('6c Deload starten in 2 Tipps ab Start: Hinweis-Zeile (1), Knopf im Blatt (2)', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page, { fixture: true });
    /* Empfehlung herstellen: die letzten drei Einheiten mit Analyse, in zwei Übungen jeweils „Rückschritt“ */
    await page.evaluate(async () => {
      const d = await BL.store(''); const q = await d.collection('sessions').get();
      const fin = q.docs.map((x) => x.data()).filter((x) => x.finished && !x.fake && !x.quick).sort((a, b) => b.n - a.n).slice(0, 3);
      for (const s of fin) await d.doc('feedback/' + s.id).set({ sessionId: s.id, date: s.date, t: Date.now(), analysis: { uebungen: [{ name: 'Kniebeuge', urteil: 'Rückschritt' }, { name: 'Bankdrücken', urteil: 'Rückschritt' }] } });
    });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady());
    await openTraining(page);
    let n = 0;
    const row = tl(page).locator('[data-sig="deload"]');
    await expect(row).toBeVisible();
    await row.click(); n++;
    await tl(page).locator('[data-dlstart]').click(); n++;
    /* Der Knopf im Blatt startet den Deload-Weg (2 Tipps); die Wahl „Gleiches Gewicht“ / „−10 %“ im folgenden Blatt ist die Angabe dazu, wie vorher */
    await expect(tl(page).locator('[data-dlgo="0"]')).toBeVisible();
    expect(n, 'Deload starten bis zum Knopf im Blatt').toBe(2);
    await tl(page).locator('[data-dlgo="0"]').click();
    await expect(tl(page).locator('[data-sig="deload"]')).toContainText('Deload bis');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('7 BL.tl und Unter-Tabs: nextSession/start für Heute, view:sub setzt Start · Verlauf · Plan, „+“-Sheet nimmt Einträge des Erweiterungspunkts training:plus', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await openTraining(page);
    const ns = await page.evaluate(() => BL.tl.nextSession());
    expect(ns.kind).toBe('plan'); expect(ns.titel).toBeTruthy(); expect(ns.knopf).toBe('Training starten');
    for (const [sub, tab] of [['hist', 'hist'], ['plan', 'plan'], ['home', 'home']]) {
      await go(page, 'training', { sub });
      await expect(tl(page).locator(`[data-nav="${tab}"]`)).toHaveAttribute('aria-pressed', 'true');
    }
    /* Erweiterungspunkt */
    await page.evaluate(() => { window.__plus = 0; BL.ui.ext.add('training:plus', { id: 'b2test', label: 'Testeintrag Training', icon: 'plus', onTap: () => { window.__plus++; } }); });
    await page.locator('#appbar-action .ab-btn').first().click();
    const item = tl(page).locator('.sheet.plus-sheet [data-menu]', { hasText: 'Testeintrag Training' });
    await expect(item).toBeVisible();
    await shot(page, 'plus-sheet', false);
    await item.click();
    expect(await page.evaluate(() => window.__plus)).toBe(1);
    await expect(tl(page).locator('.sheet.plus-sheet')).toHaveCount(0);
    /* start() öffnet die Maske (keine Einheit, kein Direktstart); „Training starten“ legt die Einheit an, danach meldet nextSession „offen“ */
    await go(page, 'training', { sub: 'home' });
    await page.evaluate(() => BL.tl.start());
    await expect(tl(page).locator('#b-start')).toBeVisible();
    await expect(tl(page).locator('#liveh')).toBeHidden();
    expect((await page.evaluate(() => BL.tl.nextSession())).kind).toBe('plan');
    await tl(page).locator('#b-start').click();
    await expect(tl(page).locator('#liveh')).toBeVisible();
    const ns2 = await page.evaluate(() => BL.tl.nextSession());
    expect(ns2.kind).toBe('offen'); expect(ns2.knopf).toBe('Fortsetzen');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('8 Leere Datenbank: Start zeigt „Noch kein Trainingsplan“ mit einer Hauptaktion, Tippziele, Höhe', async ({ page }) => {
    const errors = await openApp(page, { fixture: false });
    await openTraining(page);
    await expect(tl(page).locator('.wz')).toBeVisible();                              /* Neue Nutzer starten im Plan-Assistenten */
    await tl(page).locator('[data-wz-cancel]').first().click();
    await expect(tl(page).locator('.hero-action h2')).toHaveText('Noch kein Trainingsplan.');
    await expect(tl(page).locator('#view')).not.toContainText('Kein Plan gefunden');
    await expect(tl(page).locator('.bl2-btn.big')).toHaveCount(1);
    expect(await scanTouch(page), 'Tippziele im Leerzustand').toEqual([]);
    const h = await height(page); expect(h).toBeLessThanOrEqual(2000);
    await shot(page, 'start-leer');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
  test('9 Hintergrundstart schreibt nichts: die Plan-Migration (MIG_TP) wird erst beim Öffnen des Trainingsbereichs gesichert', async ({ page }) => {
    test.setTimeout(60000);
    const errors = await openApp(page, { fixture: true });
    expect((await dbDoc(page, 'config/plan')).mig, 'Fixture ohne Migrationsmarke').toBeUndefined();
    await page.evaluate(() => { location.hash = '#uebersicht'; location.reload(); });
    await page.waitForFunction(() => window.BL && BL.nav && BL.nav.current() === 'uebersicht');
    await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('status') && /bereit|gespeichert/.test(r.getElementById('status').textContent); }, null, { timeout: 15000 });
    await settle(page, 2500);
    expect((await dbDoc(page, 'config/plan')).mig, 'im Hintergrund unverändert').toBeUndefined();
    await go(page, 'training');
    await page.waitForFunction(async () => { const s = await BL.store(''); const d = await s.doc('config/plan').get(); return d.exists && Array.isArray(d.data().mig) && d.data().mig.indexOf('tp-split-1') >= 0; }, null, { timeout: 8000 });
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});
