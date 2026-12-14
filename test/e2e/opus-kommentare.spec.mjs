/* Unabhängige Abnahme (Opus) der Kommentare vom 06.11. (PLAN-KOMMENTARE-0611, Wünsche 1–9) aus Nutzersicht.
   Nur synthetische Daten (test/fixtures/export-sample.json plus erfundene Einheiten/Messwerte). Bilder nach test-results/opus/ (390 px und 320 px).
   Prüft vor allem, was die Umsetzer-Specs nicht abdecken: echter Ablauf Heute vs. Training, Heute-Hero, „Noch offen“-Karte, fremd an allen Stellen
   (Snapshot, Ziele, Coach-Werkzeug, Kachel), Umsortieren mit vielen Einheiten, Sicherung/Import mit neuen Feldern und eeg_sitzungen, Körpermaße/DEXA, EEG. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const OUT = path.resolve(import.meta.dirname, '../../test-results/opus');
fs.mkdirSync(OUT, { recursive: true });
const tl = (page) => page.locator('#host-tl');
const settle = (page, ms = 500) => page.waitForTimeout(ms);
const pad = (n) => String(n).padStart(2, '0');
const isoOff = (k) => { const d = new Date(); d.setDate(d.getDate() + k); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

async function openApp(page, { fixture = true } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  if (fixture) await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  await page.evaluate(() => BL.config.save({ tl: { vorfrage: false } }));
  return errors;
}
async function reload(page) { await page.reload(); await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.ui && BL.tl); await settle(page, 600); }
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
async function openTraining(page, sub) {
  await go(page, 'training', sub ? { sub } : null);
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt/.test(r.getElementById('view').textContent); }, null, { timeout: 15000 });
  await settle(page, 400);
}
const sessions = (page) => page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.map((d) => JSON.parse(JSON.stringify(d.data()))).filter((x) => x && x.ex).sort((a, b) => a.n - b.n); });
const dbDoc = (page, p) => page.evaluate(async (p) => { const s = await BL.store(''); const d = await s.doc(p).get(); return d.exists ? JSON.parse(JSON.stringify(d.data())) : null; }, p);
const setDoc = (page, p, data) => page.evaluate(async ([p, d]) => { const s = await BL.store(''); await s.doc(p).set(d); }, [p, data]);
const flushed = (page) => page.waitForFunction(() => /gespeichert/.test(BL.nav.root('tl').getElementById('status').textContent), null, { timeout: 8000 });
const noScroll = async (page, name) => { const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); expect.soft(r.sw, `Querscroll in ${name}`).toBeLessThanOrEqual(r.iw); };
/* Tippziele < 44 px in einem Modul-Root (sichtbare Bedienelemente, Checkboxen in Labels und Segmentleisten ausgenommen) */
const scanTouch = (page, pane) => page.evaluate((pane) => {
  const root = BL.nav.root(pane), bad = [];
  root.querySelectorAll('button,input:not([type=hidden]),select,textarea,summary,label.cb').forEach((el) => {
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) return;
    if (el.closest('[hidden]') || el.closest('.hidden')) return;
    { const host = el.tagName === 'SUMMARY' ? el.parentElement.parentElement : el; if (host && host.closest('details:not([open])')) return; }
    if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')) return;
    if (el.closest('.segs')) return;
    let w = r.width, h = r.height; const ps = getComputedStyle(el, '::after');
    if (ps.content !== 'none' && ps.position === 'absolute') { const ext = (v) => Math.max(0, -(parseFloat(v) || 0)); w += ext(ps.left) + ext(ps.right); h += ext(ps.top) + ext(ps.bottom); }
    if (w < 43.5 || h < 43.5) bad.push(`${el.tagName.toLowerCase()}#${el.id}.${String(el.className).split(' ')[0]} ${Math.round(r.width)}x${Math.round(r.height)} "${(el.textContent || el.value || '').trim().slice(0, 24)}"`);
  });
  return bad.slice(0, 20);
}, pane);
async function shots(page, name) {
  for (const w of [390, 320]) {
    await page.setViewportSize({ width: w, height: 800 }); await settle(page, 350);
    await page.screenshot({ path: path.join(OUT, `${name}-${w}.png`), fullPage: false });
    await noScroll(page, `${name} ${w}`);
  }
  await page.setViewportSize({ width: 375, height: 812 }); await settle(page, 200);
}
async function startFromMask(page) {
  await settle(page, 1600);
  await tl(page).locator('#b-start').click();
  await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
}
async function fillSet(page, row, kg, reps = 8) {
  const r = tl(page).locator('.focus .set:not(.w)').nth(row);
  if (kg != null) await r.locator('[data-f="kg"]').fill(String(kg));
  await r.locator('[data-f="reps"]').fill(String(reps));
  await r.locator('[data-chk]').click();
  return r;
}
/* D3 T: die Start-Kachel mit Ring ist der Vergleichsbalken „Einheiten, letzte 7 Tage“ (Zahl, „Ziel n“) */
const ringTl = (page) => page.evaluate(() => { const c = BL.nav.root('tl').querySelector('.tl-cmp .bl2-cmp'); if (!c) return null; const sp = c.querySelector('span'), z = sp.querySelector('small'); const n = sp.firstChild.textContent.replace(/\s+/g, ''); return { text: z ? n + '/' + z.textContent.replace(/[^\d,.]/g, '') : n, aria: c.getAttribute('aria-label'), name: c.querySelector('b').textContent }; });
/* D2: das Training steht auf Heute als dritte Vergleichszeile in „Werte“ (Zahl, „Ziel n“, Untertitel) statt als Ring */
const ringOv = (page) => page.evaluate(() => { const row = BL.nav.root('ov').querySelectorAll('#cmpBox .cmp-row')[2]; const sp = row && row.querySelector('.bl2-cmp > span'); if (!sp) return null; const z = sp.querySelector('small'); const n = sp.firstChild.textContent.replace(/\s+/g, ''); return { text: z ? n + '/' + z.textContent.replace(/[^\d,.]/g, '') : n, sub: row.querySelector('.cmp-sub').textContent }; });

/* Einheit (synthetisch) */
const mkSess = (id, n, date, ex, extra = {}) => Object.assign({ id, n, date, finished: true, variants: {}, idx: 0, mode: 'focus', ex, t: Date.now() }, extra);
const exOf = (name, grp, kg, reps = 8, sets = 3) => ({ grp, name, warmup: false, sets: Array.from({ length: sets }, (_, i) => ({ tag: String(i + 1), kg, reps, done: true, at: Date.now() - (sets - i) * 120000 })) });

test.afterEach(async ({}, info) => { for (const a of info.annotations) console.log(`[${info.title.slice(0, 12)}] ${a.type}: ${a.description}`); });
test.describe('Opus-Abnahme Kommentare 06.11.', () => {
  test('W1/W4 echter Ablauf: Einheit abschließen -> Heute-Ring = Training-Kachel; Heute-Hero und Hero im Training öffnen die Maske', async ({ page }) => {
    test.setTimeout(150000);
    const errors = await openApp(page);
    await reload(page);
    /* Ablauf im Training: Starten -> Maske (kein zweiter Knopf) -> Training starten -> ein Satz -> Abschließen (mit Nachfrage) */
    await openTraining(page, 'home');
    await expect(tl(page).locator('.hero-action .bl2-btn')).toHaveCount(1);
    await expect(tl(page).locator('text=Anpassen')).toHaveCount(0);
    await expect(tl(page).locator('[data-quickstart]')).toHaveCount(0);
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await expect(tl(page).locator('#b-start')).toBeVisible();
    await startFromMask(page);
    await fillSet(page, 0, null, 8);
    await page.keyboard.press('Escape');
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('#b-finish').click();
    await tl(page).locator('[data-fin="go"]').click();
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    await tl(page).locator('[data-nav="home"]').click();
    await settle(page, 500);
    const tRing = await ringTl(page);
    const tSub = tRing.name.replace(/^Einheiten, /, '');
    /* Heute: Snapshot wird nach dem Abschluss neu gebaut (Entprellung 1,5 s) */
    await go(page, 'uebersicht');
    await expect.poll(async () => (await ringOv(page) || {}).text, { timeout: 12000 }).toBe(tRing.text);
    const oRing = await ringOv(page);
    test.info().annotations.push({ type: 'ring', description: JSON.stringify({ tRing, tSub, oRing }) });
    expect(oRing.sub).toBe(tSub);
    /* Heute-Hero: Unterzeile darf der Ring-Zahl nicht widersprechen (Wunsch 1: „letzte 7 Tage“) */
    const heroSub = await page.locator('#host-ov').locator('#timeList [data-art="training"]').textContent();   /* D2: Zeile „Training“ der Zeitliste */
    const heroBtn = '';
    test.info().annotations.push({ type: 'heute-hero', description: JSON.stringify({ heroSub, heroBtn }) });
    expect.soft(heroSub, 'Heute-Hero zählt noch „Diese Woche“ statt der letzten 7 Tage / Ziel mit Punkt').not.toMatch(/Diese Woche .* von \d+\.\d/);
    await shots(page, 'w1-heute');
    await go(page, 'training', { sub: 'home' }); await settle(page, 500);
    await shots(page, 'w1-training-start');
    /* Heute-Hero „Training starten“ -> Maske, keine neue Einheit */
    const n0 = (await sessions(page)).length;
    await go(page, 'uebersicht'); await settle(page, 600);
    const act = 'schon trainiert';   /* D2: die Zeile „Training“ der Zeitliste öffnet die Maske, solange heute noch nichts trainiert ist */
    if (await page.locator('#host-ov #timeList [data-art="training"]:not(.is-done)').count()) {
      await page.locator('#host-ov').locator('#timeList [data-art="training"]').click();
      await expect(tl(page).locator('#b-start')).toBeVisible({ timeout: 8000 });
      expect((await sessions(page)).length).toBe(n0);
      await shots(page, 'w4-maske-aus-heute');
    } else test.info().annotations.push({ type: 'hinweis', description: 'Heute-Hero zeigt heute „' + act + '“ (schon trainiert), Starten-Weg über BL.tl.start geprüft' });
    await go(page, 'uebersicht'); await settle(page, 400);
    await page.evaluate(async () => { await BL.tl.start(); BL.nav.go('training', { sub: 'train' }); });      /* Weg wie heroGo() in ov */
    await expect(tl(page).locator('#b-start')).toBeVisible({ timeout: 8000 });
    expect((await sessions(page)).length).toBe(n0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('W5 „Noch offen“-Karte (gestrige Einheit): Abschließen fragt nach; „Weiter trainieren“ führt in die Einheit', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    const y = isoOff(-1);
    await setDoc(page, 'sessions/opus-open', mkSess('opus-open', 99, y, [exOf('Beinpresse', 'Beine', 100, 8, 3), Object.assign(exOf('Pulldown breit', 'Rücken', 50, 8, 3), { sets: [{ tag: '1', kg: null, reps: null, done: false }, { tag: '2', kg: null, reps: null, done: false }] })], { finished: false }));
    await reload(page);
    await openTraining(page, 'home');
    await expect(tl(page).locator('.hero-action .bl2-say')).toHaveText('Einheit noch offen.');
    await tl(page).locator('[data-closeold]').click();
    const fin = tl(page).locator('.finish-sheet');
    await expect(fin).toBeVisible();
    await expect(fin).toContainText('Pulldown breit');
    await shots(page, 'w5-nachfrage-home');
    await fin.locator('[data-fin="more"]').click();
    await expect(fin).toHaveCount(0);
    const where = await page.evaluate(() => ({ cur: BL.nav.current(), live: !BL.nav.root('tl').getElementById('liveh').classList.contains('hidden'), focus: !!BL.nav.root('tl').querySelector('#view .focus'), hero: !!BL.nav.root('tl').querySelector('.hero-action') }));
    test.info().annotations.push({ type: 'weiter-trainieren', description: JSON.stringify(where) });
    expect.soft(where.live, '„Weiter trainieren“ auf der Startseite: Nutzer bleibt auf der Startseite statt in der Einheit').toBe(true);
    expect((await dbDoc(page, 'sessions/opus-open')).finished).toBe(false);
    /* Trotzdem abschließen von der Karte */
    await openTraining(page, 'home');
    await tl(page).locator('[data-closeold]').click();
    await tl(page).locator('.finish-sheet [data-fin="go"]').click();
    await expect.poll(async () => (await dbDoc(page, 'sessions/opus-open')).finished, { timeout: 8000 }).toBe(true);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('W1 Heute-Hero ohne Training heute: Unterzeile passt zur Ring-Zahl (letzte 7 Tage)', async ({ page }) => {
    const errors = await openApp(page);
    await reload(page);
    await page.evaluate(() => BL.snapshot.build());
    await go(page, 'uebersicht'); await settle(page, 900);
    const o = await ringOv(page);
    const heroT = await page.locator('#host-ov .h3-kopf').textContent(), heroSub = await page.locator('#host-ov #timeList [data-art="training"]').textContent(), heroBtn = '';
    test.info().annotations.push({ type: 'hero', description: JSON.stringify({ ring: o, heroT, heroSub, heroBtn }) });
    await shots(page, 'w1-heute-ohne-training-heute');
    expect.soft(heroSub, 'Hero-Unterzeile (Woche ab Montag, Ziel ohne Komma) widerspricht dem Ring').not.toMatch(/Diese Woche/);
    await page.locator('#host-ov #timeList [data-art="training"]').click();
    await expect(tl(page).locator('#b-start')).toBeVisible({ timeout: 8000 });
    expect((await sessions(page)).filter((x) => !x.finished).length).toBe(0);
    await shots(page, 'w4-maske-aus-heute');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('W3 fremd an allen Stellen: Snapshot-Bestwerte, Ziele, Coach, Start-Kachel, Verlauf; zählt im 7-Tage-Ring', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    const today = isoOff(0);
    await setDoc(page, 'sessions/opus-fremd', mkSess('opus-fremd', 98, today, [exOf('Beinpresse', 'Beine', 400, 8, 3)], { fremd: true, title: 'Gaststudio' }));
    await reload(page);
    /* Snapshot: kein Bestwert, aber Einheit zählt */
    const snap = await page.evaluate(async () => { const d = await BL.snapshot.compute(); return { tl: d.training, heute: d.heute && d.heute.training }; });
    test.info().annotations.push({ type: 'snapshot', description: JSON.stringify(snap) });
    expect(Array.isArray(snap.tl.prs)).toBe(true);
    expect(snap.tl.prs).not.toContain('Beinpresse');
    expect(snap.tl.einheiten7).toBeGreaterThanOrEqual(1);
    expect(snap.heute.heute).toBe(true);
    /* Ziele: aktueller Kraftwert ohne fremde Einheit */
    const cur = await page.evaluate(() => BL.goals.current('kraft', 'Beinpresse'));
    test.info().annotations.push({ type: 'ziel', description: JSON.stringify(cur) });
    expect(cur && cur.aktuell != null ? cur.aktuell : 0).toBeLessThan(400);
    /* Coach: get_training nennt Ort und Titel */
    const gt = await page.evaluate(async () => { const t = BL.tools.list().find((x) => x.name === 'get_training'); return JSON.stringify(await t.execute({ days: 30 })); });
    expect(gt).toContain('anderes Studio'); expect(gt).toContain('Gaststudio');
    /* Training: Kachel „Letztes Training“ ohne Krone, Verlauf mit Tag, Bestwert der Übung nicht 400 */
    await openTraining(page, 'home');
    const tile = tl(page).locator('[data-edit-last]');
    await expect(tile).toContainText('Gaststudio');
    expect(await tile.locator('svg, .crown, i:not(.bl2-chev)').count(), 'Krone in der Kachel „Letztes Training“ (fremd)').toBe(0);
    await tl(page).locator('[data-nav="hist"]').click();
    await expect(tl(page).locator('.srow .wtag', { hasText: 'anderes Studio' })).toHaveCount(1);
    await shots(page, 'w3-verlauf');
    const pr = await page.evaluate(() => { const r = BL.nav.root('tl'); return r.getElementById('view').textContent; });
    expect(pr).not.toContain('400×8');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('W2 Umsortieren/Umbenennen mit vielen Einheiten: alle Einheiten persistiert, Titel eigener Namen bleiben, Reload konsistent', async ({ page }) => {
    test.setTimeout(150000);
    const errors = await openApp(page);
    /* Plan mit Zyklus + 60 abgeschlossene Einheiten (20 je Tag), einige mit eigenem Namen */
    await page.evaluate(async () => {
      const s = await BL.store(''), p = (await s.doc('config/plan').get()).data();
      const keys = p.blocks.map((b) => b.key || b.grp), pick = (f) => Object.fromEntries(keys.map((k, i) => [k, f(i)]));
      p.cycle = { name: 'A/B/C', days: [{ name: 'A', pick: pick(() => 0) }, { name: 'B', pick: pick(() => 1) }, { name: 'C', pick: pick((i) => i % 2) }] };
      p.t = Date.now(); await s.doc('config/plan').set(p);
      const pad = (n) => String(n).padStart(2, '0');
      for (let i = 0; i < 60; i++) {
        const d = new Date(2026, 5, 1 + i), date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, ci = i % 3;
        const id = 'opus-c' + i;
        const doc = { id, n: 200 + i, date, finished: true, variants: {}, idx: 0, mode: 'focus', cycleIdx: ci, ex: [{ grp: 'Beine', name: 'Beinpresse', sets: [{ tag: '1', kg: 100, reps: 8, done: true }] }], t: Date.now() };
        if (i % 10 === 0) doc.title = 'Eigener Name ' + i; else if (i % 7 !== 0) doc.title = ['A', 'B', 'C'][ci];   /* i%7==0: alte Einheit ohne Titel */
        await s.doc('sessions/' + id).set(doc);
      }
    });
    await reload(page);
    await openTraining(page, 'plan');
    const card = tl(page).locator('details[data-pd="cyc"]');
    await card.locator('summary').click();
    await card.locator('[data-cyname="0"]').fill('Push');
    await card.locator('[data-cyname="0"]').blur();
    await expect(tl(page).locator('#toast')).toContainText('Name gespeichert');
    await tl(page).locator('details[data-pd="cyc"] [data-cymv="0|1"]').click();          /* B, Push, C */
    await flushed(page);
    await shots(page, 'w2-plan-zyklus');
    await reload(page);
    const all = (await sessions(page)).filter((x) => x.id.startsWith('opus-c'));
    expect(all.length).toBe(60);
    const plan = await dbDoc(page, 'config/plan');
    expect(plan.cycle.days.map((d) => d.name)).toEqual(['B', 'Push', 'C']);
    const bad = all.filter((x) => { const i = +x.id.slice(6), oldCi = i % 3; const expCi = oldCi === 0 ? 1 : oldCi === 1 ? 0 : 2; return x.cycleIdx !== expCi; });
    expect(bad.map((x) => x.id), 'cycleIdx nicht mitgewandert').toEqual([]);
    const own = all.filter((x) => +x.id.slice(6) % 10 === 0);
    expect(own.every((x) => /^Eigener Name/.test(x.title)), 'eigene Namen überschrieben').toBe(true);
    const pushNow = all.filter((x) => x.cycleIdx === 1 && !/^Eigener/.test(x.title || ''));
    expect(pushNow.every((x) => x.title === 'Push'), 'Titel der Push-Einheiten').toBe(true);
    /* Verlauf zeigt den neuen Namen */
    await openTraining(page, 'hist');
    await expect(tl(page).locator('.srow').first()).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Sicherung: Export/Import (ersetzen) behält neue Felder (fremd, next, title, cycleIdx), eeg_sitzungen und Körpermaße/DEXA', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    await setDoc(page, 'sessions/opus-x', mkSess('opus-x', 97, isoOff(-2), [Object.assign(exOf('Beinpresse', 'Beine', 100), { next: 'Sitz höher' })], { fremd: true, next: 'Beine zuerst', title: 'Tag X', cycleIdx: 1, fremdNo: true }));
    await setDoc(page, 'eeg_sitzungen/2026-11-01T0730', { datum: '2026-11-01', zeit: '07:30', t: 1, dauer_min: 12, art: 'meditation', quelle: 'manuell', geraet: 'muse2', muse: { ruhe_pct: 61, neutral_pct: 30, aktiv_pct: 9, erholungen: 3, voegel: 7 } });
    await page.evaluate(async () => {
      await BL.measure.save({ art: 'koerperzusammensetzung', datum: '2026-10-20', quelle: 'dexa', anbieter: 'Testpraxis', felder: { koerperfett_pct: 18.2, fett_arme_kg: 2.1, bmd_gcm2: 1.234, t_score: 0.4 } });
      await BL.measure.save({ art: 'koerperzusammensetzung', datum: '2026-10-20', felder: { hueften_cm: 99.5, taille_cm: 84, oberarm_l_cm: 34 } });
    });
    const before = await dbDoc(page, 'koerper_messungen/2026-10-20');
    expect(before.quelle).toBe('dexa'); expect(before.hueften_cm).toBe(99.5); expect(before.fett_arme_kg).toBe(2.1);
    const ex = await page.evaluate(async () => { const r = await BL.backup.exportAll({}); return r.json; });
    const data = typeof ex === 'string' ? JSON.parse(ex) : ex;
    expect(Object.keys(data.collections)).toContain('eeg_sitzungen');
    await page.evaluate(() => BL.storeAdmin.clearAll());
    const r = await page.evaluate((d) => BL.backup.importJSON(d, { modus: 'ersetzen' }), data);
    expect(r.ok).toBe(true);
    const s = await dbDoc(page, 'sessions/opus-x');
    expect(s).toMatchObject({ fremd: true, next: 'Beine zuerst', title: 'Tag X', cycleIdx: 1 });
    expect(s.ex[0].next).toBe('Sitz höher');
    expect(await dbDoc(page, 'eeg_sitzungen/2026-11-01T0730')).toMatchObject({ dauer_min: 12, muse: { ruhe_pct: 61 } });
    expect(await dbDoc(page, 'koerper_messungen/2026-10-20')).toMatchObject({ quelle: 'dexa', hueften_cm: 99.5, anbieter: 'Testpraxis', t_score: 0.4 });
    /* Coach/Cloud-Werkzeug liefert die neuen Schlüssel */
    const gm = await page.evaluate(async () => { const t = BL.toolsWrite.tool('get_measurements'); return t ? JSON.stringify(await t.execute({ art: 'koerperzusammensetzung', days: 400 })) : 'kein Werkzeug'; });
    expect(gm).toContain('hueften_cm'); expect(gm).toContain('fett_arme_kg');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('W7/W8 Körpermaße und DEXA in der UI: speichern, Verlauf, Rechenwerte, DEXA bleibt bei Umfängen am selben Tag; Einstieg aus Longevity; 320 px', async ({ page }) => {
    test.setTimeout(150000);
    const errors = await openApp(page);
    await reload(page);
    await go(page, 'koerpermasse');
    const km = page.locator('#host-km');
    await expect(km.locator('#kmAddM')).toBeVisible({ timeout: 8000 });
    await shots(page, 'w7-leer');
    /* zwei Messungen (vorgestern, heute) */
    for (const [d, v] of [[isoOff(-2), { taille_cm: '86', hueften_cm: '100', oberarm_l_cm: '33', oberarm_r_cm: '33,5', bauch_cm: '90' }], [isoOff(0), { taille_cm: '85', hueften_cm: '100', oberarm_l_cm: '33,5', oberarm_r_cm: '34', bauch_cm: '89' }]]) {
      await km.locator('#kmAddM').click();
      const sh = km.locator('.sheet');
      await expect(sh).toBeVisible();
      await sh.locator('#kmD').fill(d);
      for (const [k, val] of Object.entries(v)) await sh.locator('#kmF_' + k).fill(val);
      await sh.locator('#kmSave').click();
      await expect(sh).toHaveCount(0, { timeout: 8000 });
    }
    await expect.poll(async () => km.locator('#kmMRows .row').count(), { timeout: 8000 }).toBeGreaterThanOrEqual(4);
    await expect(km.locator('[data-g="taille"]')).toContainText('85');
    await expect(km.locator('[data-g="taille"]')).toContainText('−1');
    await expect(km.locator('#kmCalc')).toBeVisible();
    await expect(km.locator('#kmCalc')).toContainText('0,85');
    await shots(page, 'w7-masse');
    expect(await scanTouch(page, 'km'), 'Tippziele Körpermaße').toEqual([]);
    /* Formular bei 320 px */
    await page.setViewportSize({ width: 320, height: 700 }); await settle(page, 300);
    await km.locator('#kmAddM').click();
    await settle(page, 300);
    await page.screenshot({ path: path.join(OUT, 'w7-formular-320.png') });
    await noScroll(page, 'Körpermaße-Formular 320');
    expect(await scanTouch(page, 'km'), 'Tippziele im Formular').toEqual([]);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 375, height: 812 });
    /* Verlauf einer Gruppe */
    await km.locator('[data-g="oberarm"]').click();
    await expect(km.locator('.sheet svg.km-ch')).toBeVisible();
    await page.screenshot({ path: path.join(OUT, 'w7-verlauf-390.png') });
    await page.keyboard.press('Escape');
    /* DEXA */
    await km.locator('#kmSegD').click();
    await km.locator('#kmAddD').click();
    let sh = km.locator('.sheet');
    await sh.locator('#kmD').fill(isoOff(-1));
    await sh.locator('#kmAnb').fill('Testpraxis');
    await sh.locator('#kmF_koerperfett_pct').fill('19,5');
    await sh.locator('#kmF_bmd_gcm2').fill('1,180');
    await sh.locator('#kmF_t_score').fill('-0,6');
    await sh.locator('#kmF_fett_android_pct').fill('22');
    await page.setViewportSize({ width: 320, height: 700 }); await settle(page, 300);
    await page.screenshot({ path: path.join(OUT, 'w8-dexa-formular-320.png') });
    await noScroll(page, 'DEXA-Formular 320');
    await page.setViewportSize({ width: 375, height: 812 });
    await sh.locator('#kmSave').click();
    await expect(sh).toHaveCount(0, { timeout: 8000 });
    await expect.poll(async () => km.locator('#kmDRows .row').count(), { timeout: 8000 }).toBe(1);
    /* Umfänge am Scan-Tag */
    await km.locator('#kmSegM').click();
    await km.locator('#kmAddM').click();
    sh = km.locator('.sheet');
    await sh.locator('#kmD').fill(isoOff(-1));
    await sh.locator('#kmF_hals_cm').fill('39');
    await sh.locator('#kmSave').click();
    await expect(sh).toHaveCount(0, { timeout: 8000 });
    const doc = await dbDoc(page, 'koerper_messungen/' + isoOff(-1));
    expect(doc).toMatchObject({ quelle: 'dexa', hals_cm: 39, koerperfett_pct: 19.5, t_score: -0.6, anbieter: 'Testpraxis' });
    await km.locator('#kmSegD').click();
    await expect.poll(async () => km.locator('#kmDRows .row').count(), { timeout: 8000 }).toBe(1);
    await km.locator('#kmDRows .row').first().click();
    const det = km.locator('.sheet');
    await expect(det).toContainText('19,5');
    const detTxt = await det.innerText();
    expect(detTxt).not.toMatch(/Osteopenie|Osteoporose|normal|unauffällig|Risiko|erhöht|zu hoch|zu niedrig/i);
    await shots(page, 'w8-dexa-detail');
    await page.keyboard.press('Escape');
    /* Einstieg Longevity -> Alle DEXA-Werte */
    await go(page, 'longevity'); await settle(page, 800);
    const link = page.locator('#host-lg [data-goto="koerpermasse:dexa"]');
    await expect(link).toBeVisible();
    await link.click();
    await expect.poll(() => page.evaluate(() => BL.nav.current()), { timeout: 5000 }).toBe('koerpermasse');
    await expect(km.locator('#kmPanD')).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('W9 EEG: CSV-Import (synthetisch), manuelle Sitzung, Doppel-ID, Löschen; MDR-Texte; 320 px', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    await reload(page);
    await go(page, 'eeg');
    const eg = page.locator('#host-eg');
    await expect(eg.locator('#eeEmpty')).toBeVisible({ timeout: 8000 });
    await shots(page, 'w9-leer');
    /* CSV */
    await eg.locator('#eeEmptyBtn').click();
    const fc = page.waitForEvent('filechooser');
    await eg.locator('.sheet button', { hasText: /CSV/ }).click();
    await (await fc).setFiles(path.resolve(import.meta.dirname, '../fixtures/mindmonitor-sample.csv'));
    const pv = eg.locator('[data-ee="vorschau"]');
    await expect(pv).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(OUT, 'w9-vorschau-390.png') });
    await eg.locator('#eeCGo').click();
    await expect.poll(async () => eg.locator('#eeList .row').count(), { timeout: 8000 }).toBeGreaterThanOrEqual(1);
    const nCsv = await eg.locator('#eeList .row').count();
    /* manuell */
    await page.evaluate(() => BL.ui.selected && true);
    await page.evaluate(() => BL.nav.go('eeg', { add: true }));
    await eg.locator('.sheet button', { hasText: /eintragen|manuell|Sitzung/i }).first().click();
    const ms = eg.locator('[data-ee="manuell"]');
    await expect(ms).toBeVisible();
    await ms.locator('#eeD').fill(isoOff(-1)); await ms.locator('#eeZ').fill('06:15');
    await ms.locator('#eeDur').fill('10'); await ms.locator('#eeRuhe').fill('55');
    await page.setViewportSize({ width: 320, height: 700 }); await settle(page, 300);
    await page.screenshot({ path: path.join(OUT, 'w9-manuell-320.png') });
    await noScroll(page, 'EEG manuell 320');
    expect(await scanTouch(page, 'eg'), 'Tippziele EEG-Formular').toEqual([]);
    await page.setViewportSize({ width: 375, height: 812 });
    await ms.locator('#eeSave').click();
    await expect.poll(async () => eg.locator('#eeList .row').count(), { timeout: 8000 }).toBe(nCsv + 1);
    /* gleiche Zeit nochmals: abgelehnt */
    await page.evaluate(() => BL.nav.go('eeg', { add: true }));
    await eg.locator('.sheet button', { hasText: /eintragen|manuell|Sitzung/i }).first().click();
    await ms.locator('#eeD').fill(isoOff(-1)); await ms.locator('#eeZ').fill('06:15'); await ms.locator('#eeDur').fill('5');
    await ms.locator('#eeSave').click();
    await expect(ms.locator('#eeMsg')).toBeVisible();
    await page.keyboard.press('Escape');
    await shots(page, 'w9-liste');
    /* Detail + Löschen */
    const id = isoOff(-1) + 'T0615';
    await eg.locator(`[data-id="${id}"]`).click();
    const det = eg.locator('[data-ee="detail"]');
    const tx = await det.innerText();
    expect(tx).not.toMatch(/normal|unauffällig|Diagnose|Risiko|erhöht|zu hoch|zu niedrig|Norm/i);
    await det.locator('#eeDel').click(); await det.locator('#eeDelYes').click();
    await expect.poll(async () => eg.locator('#eeList .row').count(), { timeout: 8000 }).toBe(nCsv);
    expect(await dbDoc(page, 'eeg_sitzungen/' + id)).toBeNull();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Datenrisiko: Umsortieren, dann Neustart bevor gespeichert ist (Offline/zu schnell) – Einheiten wandern trotzdem mit', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    await page.evaluate(async () => {
      const s = await BL.store(''), p = (await s.doc('config/plan').get()).data();
      const keys = p.blocks.map((b) => b.key || b.grp), pick = (f) => Object.fromEntries(keys.map((k, i) => [k, f(i)]));
      p.cycle = { name: 'A/B/C', days: [{ name: 'A', pick: pick(() => 0) }, { name: 'B', pick: pick(() => 1) }, { name: 'C', pick: pick((i) => i % 2) }] };
      p.t = Date.now(); await s.doc('config/plan').set(p);
      for (let i = 0; i < 6; i++) await s.doc('sessions/opus-r' + i).set({ id: 'opus-r' + i, n: 300 + i, date: '2026-07-0' + (i + 1), finished: true, variants: {}, idx: 0, mode: 'focus', cycleIdx: i % 3, title: ['A', 'B', 'C'][i % 3], ex: [{ grp: 'Beine', name: 'Beinpresse', sets: [{ tag: '1', kg: 100, reps: 8, done: true }] }], t: 1000 + i });
    });
    await reload(page);
    await openTraining(page, 'plan');
    await tl(page).locator('details[data-pd="cyc"] summary').click();
    /* Speichern scheitert (z. B. offline / Artifact-Speicher nicht erreichbar): Schreiben der Datenbank blockieren, dann umsortieren */
    await page.evaluate(() => { const r = BL.nav.root('tl'); window.__opusBlock = true; });
    await page.context().setOffline(true);
    await page.evaluate(async () => { const s = await BL.store(''); const orig = s.doc.bind(s); s.doc = (p) => { const d = orig(p); if (/^sessions\/|^config\/plan/.test(p)) { d.set = () => Promise.reject(new Error('offline (Test)')); } return d; }; });
    await tl(page).locator('details[data-pd="cyc"] [data-cymv="0|1"]').click();             /* B, A, C */
    await settle(page, 1500);
    const pend = await page.evaluate(() => { try { return Object.keys(JSON.parse(localStorage.getItem('tl-pend') || '{}')); } catch (e) { return ['?']; } });
    test.info().annotations.push({ type: 'tl-pend vor Neustart', description: JSON.stringify(pend) });
    await page.context().setOffline(false);
    await reload(page);
    await settle(page, 2500);
    const plan = await dbDoc(page, 'config/plan');
    const ss = (await sessions(page)).filter((x) => x.id.startsWith('opus-r')).map((x) => [x.id, x.cycleIdx, x.title]);
    test.info().annotations.push({ type: 'nach Neustart', description: JSON.stringify({ tage: plan.cycle.days.map((d) => d.name), ss }) });
    const ok = ss.every(([id, ci, ti]) => plan.cycle.days[ci] && plan.cycle.days[ci].name === ti);
    expect.soft(ok, 'Plan umsortiert, aber cycleIdx der Einheiten nicht mitgewandert (Pending-Schreibvorgänge ohne neues t verworfen)').toBe(true);
    expect(errors.filter((e) => !/offline \(Test\)|Speichern|fehlgeschlagen/.test(e)), 'Konsolenfehler').toEqual([]);
  });

  test('Layout 320 px: Körpermaße-Zeilen mit Paarwerten brechen Bezeichnungen nicht mitten im Wort; Maske merkt „Nicht im Home-Gym“ nach Verlassen', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(async () => {
      await BL.measure.save({ art: 'koerperzusammensetzung', datum: '2026-10-01', felder: { oberarm_l_cm: 33.5, oberarm_r_cm: 34, oberschenkel_l_cm: 58.5, oberschenkel_r_cm: 59, unterarm_l_cm: 29, unterarm_r_cm: 29.5 } });
      await BL.measure.save({ art: 'koerperzusammensetzung', datum: '2026-10-08', felder: { oberarm_l_cm: 34, oberarm_r_cm: 34.5, oberschenkel_l_cm: 59, oberschenkel_r_cm: 59.5, unterarm_l_cm: 29.5, unterarm_r_cm: 30 } });
    });
    await reload(page);
    await page.setViewportSize({ width: 320, height: 760 });
    await go(page, 'koerpermasse'); await settle(page, 900);
    const lab = await page.evaluate(() => [...BL.nav.root('km').querySelectorAll('#kmMRows .row')].map((r) => { const b = r.querySelector('.row-t b'); const rc = b.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(b).lineHeight) || 20; return { t: b.textContent, lines: Math.round(rc.height / lh), w: Math.round(rc.width) }; }));
    test.info().annotations.push({ type: 'km-320', description: JSON.stringify(lab) });
    await page.screenshot({ path: path.join(OUT, 'w7-paare-320.png') });
    expect.soft(lab.filter((x) => !/\s/.test(x.t) && x.lines > 1).map((x) => x.t), 'einwortige Bezeichnung umbrochen (320 px)').toEqual([]);
    await page.setViewportSize({ width: 375, height: 812 });
    /* Maske: Haken setzen, Maske verlassen, wiederkommen */
    await openTraining(page, 'home');
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await tl(page).locator('[data-pfremd]').check();
    await tl(page).locator('[data-nav="hist"]').click(); await settle(page, 300);
    await tl(page).locator('[data-nav="home"]').click(); await settle(page, 300);
    await tl(page).locator('.hero-action [data-go="train"]').click();
    const still = await tl(page).locator('[data-pfremd]').isChecked();
    test.info().annotations.push({ type: 'prepFremd-nach-verlassen', description: String(still) });
    expect(still, 'Haken „Nicht im Home-Gym“ nach Verlassen der Maske zurückgesetzt').toBe(false);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('i18n: Maske, Ändern, Nachfrage, Körpermaße, EEG auf Englisch ohne deutsche Reste', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    await page.evaluate(() => BL.config.save({ ui: { lang: 'en' } }));
    await page.evaluate(() => { try { localStorage.setItem('bl.lang', 'en'); } catch (e) { /* egal */ } });
    await reload(page);
    await openTraining(page, 'home');
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await expect(tl(page).locator('#b-start')).toBeVisible();
    const mask = await tl(page).locator('#view').innerText();
    await page.screenshot({ path: path.join(OUT, 'i18n-en-maske-375.png') });
    const de = /Nicht im Home-Gym|Anderes Studio|Fürs nächste Mal|Vom letzten Mal|Einheit im Zyklus|anderes Studio|Trotzdem abschließen|Weiter trainieren|Großer Unterschied/;
    expect.soft(mask, 'Maske (en)').not.toMatch(de);
    await go(page, 'koerpermasse'); await settle(page, 800);
    const kmTx = await page.locator('#host-km').innerText();
    expect.soft(kmTx, 'Körpermaße (en)').not.toMatch(/Umfänge|Maßband|Körpermaße|Selbst erfasste/);
    await go(page, 'eeg'); await settle(page, 800);
    const egTx = await page.locator('#host-eg').innerText();
    expect.soft(egTx, 'EEG (en)').not.toMatch(/Sitzung|Selbst erfasste|Bandleistungen/);
    const miss = await page.evaluate(() => (BL.i18n && BL.i18n.missing ? BL.i18n.missing() : null));
    test.info().annotations.push({ type: 'i18n-missing', description: JSON.stringify(miss).slice(0, 2000) });
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});
