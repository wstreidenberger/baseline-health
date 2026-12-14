/* Training: Kommentare vom 06.11. (W-TL, PLAN-KOMMENTARE-0611 Punkte 2 bis 6): „Starten“ öffnet die Maske, „Nicht im Home-Gym“ (fremd) mit Abweichungs-Nachfrage,
   Nachfrage beim Abschließen, Split wechseln, „Fürs nächste Mal“, Zyklustage umbenennen und umsortieren. Alle Daten synthetisch (test/fixtures/export-sample.json). */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const tl = (page) => page.locator('#host-tl');
const settle = (page, ms = 500) => page.waitForTimeout(ms);

async function openApp(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  await page.evaluate(() => BL.config.save({ tl: { vorfrage: false } }));      /* keine Einnahme-Frage beim Start */
  return errors;
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
async function openTraining(page, sub) {
  await go(page, 'training', sub ? { sub } : null);
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt/.test(r.getElementById('view').textContent); }, null, { timeout: 15000 });
  await settle(page, 400);
}
const sessions = (page) => page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.map((d) => JSON.parse(JSON.stringify(d.data()))).filter((x) => x && x.ex).sort((a, b) => a.n - b.n); });
const dbDoc = (page, p) => page.evaluate(async (p) => { const s = await BL.store(''); const d = await s.doc(p).get(); return d.exists ? JSON.parse(JSON.stringify(d.data())) : null; }, p);
const lastSess = async (page) => { const l = await sessions(page); return l[l.length - 1]; };
const flushed = (page) => page.waitForFunction(() => /gespeichert/.test(BL.nav.root('tl').getElementById('status').textContent), null, { timeout: 8000 });
const noScroll = async (page, name) => { const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); expect.soft(r.sw, `Querscroll in ${name}`).toBeLessThanOrEqual(r.iw); };

/* Tippziele < 44 px im Root des Trainings (Sheets liegen im selben Root) */
const scanTouch = (page) => page.evaluate(() => {
  const root = BL.nav.root('tl'), bad = [];
  root.querySelectorAll('button,input:not([type=hidden]),select,textarea,summary,label.cb').forEach((el) => {
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) return;
    if (el.closest('[hidden]') || el.closest('.hidden')) return;
    if (cs.clipPath === 'inset(50%)' && parseFloat(cs.opacity) === 0) return;      /* nur für Vorleser (Satz löschen per Wischen, 2.41.2) */
    { const host = el.tagName === 'SUMMARY' ? el.parentElement.parentElement : el; if (host && host.closest('details:not([open])')) return; }
    if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')) return;
    if (el.closest('.segs')) return;
    let w = r.width, h = r.height; const ps = getComputedStyle(el, '::after');
    if (ps.content !== 'none' && ps.position === 'absolute') { const ext = (v) => Math.max(0, -(parseFloat(v) || 0)); w += ext(ps.left) + ext(ps.right); h += ext(ps.top) + ext(ps.bottom); }
    if (w < 43.5 || h < 43.5) bad.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.width)}x${Math.round(r.height)} "${(el.textContent || '').trim().slice(0, 24)}"`);
  });
  return bad.slice(0, 20);
});

/* Plan mit Zyklus (3 Tage über die zwei Varianten der Fixture-Blöcke) speichern und neu laden */
async function cyclePlan(page) {
  await page.evaluate(async () => {
    const s = await BL.store(''), d = await s.doc('config/plan').get(), p = d.data();
    const keys = p.blocks.map((b) => b.key || b.grp), pick = (f) => Object.fromEntries(keys.map((k, i) => [k, f(i)]));
    p.cycle = { name: 'Dreier-Zyklus', days: [{ name: 'Tag A', pick: pick(() => 0) }, { name: 'Tag B', pick: pick(() => 1) }, { name: 'Tag C', pick: pick((i) => i % 2) }] };
    p.t = Date.now(); await s.doc('config/plan').set(p);
  });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.ui);
  await settle(page, 500);
}

/** Hero „Starten“ -> Maske (Punkt 4) */
async function toMask(page, day) {
  await openTraining(page, 'home');
  await tl(page).locator('.hero-action [data-go="train"]').click();
  await expect(tl(page).locator('#b-start')).toBeVisible();
  if (day != null) await tl(page).locator(`[data-cday="${day}"]`).click();
}
async function startFromMask(page) {
  await settle(page, 1600);                              /* „Training starten“ direkt nach dem Abschließen wird als Doppeltipp ignoriert (1,5 s) */
  await tl(page).locator('#b-start').click();
  await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
  await expect(tl(page).locator('.focus')).toBeVisible();
}
/** n-ten Arbeitssatz der angezeigten Übung eintragen (kg leer = Platzhalter) und abhaken */
async function fillSet(page, row, kg, reps = 8) {
  const r = tl(page).locator('.focus .set:not(.w)').nth(row);
  if (kg != null) await r.locator('[data-f="kg"]').fill(String(kg));
  await r.locator('[data-f="reps"]').fill(String(reps));
  await r.locator('[data-chk]').click();
  return r;
}
async function placeholderKg(page) { return tl(page).locator('.focus .set:not(.w)').first().locator('[data-f="kg"]').getAttribute('placeholder'); }
async function discardLive(page) {
  await tl(page).locator('[data-mode]').click();
  await tl(page).locator('[data-discard]').click();
  await tl(page).locator('[data-discard]').click();
  await expect(tl(page).locator('#liveh')).toBeHidden();
}

test.describe('Training: Kommentare 06.11.', () => {
  test('A Hero „Starten“ öffnet die Maske; „Nicht im Home-Gym“: kein Bestwert, keine Referenz; Startmaske statt Nachfrage', async ({ page }) => {
    test.setTimeout(150000);
    const errors = await openApp(page);
    await cyclePlan(page);                                                           /* gleiche Übungen über Tag A, unabhängig von der Rotation */
    await openTraining(page, 'home');
    const hero = tl(page).locator('.hero-action').first();
    await expect(hero.locator('.bl2-btn, .btn')).toHaveCount(1);
    await expect(hero.locator('[data-go="train"]')).toContainText('Training starten');
    await hero.locator('[data-go="train"]').click();
    await expect(tl(page).locator('#b-start')).toBeVisible();
    await expect(tl(page).locator('#liveh')).toBeHidden();
    await expect(tl(page).locator('[data-pfremd]')).not.toBeChecked();
    expect(await sessions(page).then((l) => l.filter((x) => !x.finished).length)).toBe(0);
    /* Referenz (normale Einheit): Platzhalter der ersten Übung */
    await startFromMask(page);
    const name0 = (await tl(page).locator('.focus .exname').first().innerText()).trim();
    const ph0 = await placeholderKg(page);
    expect(Number(String(ph0).replace(',', '.'))).toBeGreaterThan(0);
    await discardLive(page);

    /* fremde Einheit: 500 kg sind kein Bestwert */
    await tl(page).locator('[data-nav="home"]').click();
    await toMask(page, 0);
    await tl(page).locator('[data-pfremd]').check();
    await startFromMask(page);
    await expect(tl(page).locator('.pos .hmtag', { hasText: 'anderes Studio' })).toBeVisible();
    await fillSet(page, 0, 500, 8);
    await expect(tl(page).locator('.sheet-bg')).toHaveCount(0);                     /* fremd: keine Nachfrage */
    await expect(tl(page).locator('.focus .pr')).toHaveCount(0);                    /* keine Krone */
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('#b-finish').click();
    await expect(tl(page).locator('.finish-sheet')).toBeVisible();                  /* Punkt 5: übrige Übungen offen */
    await tl(page).locator('[data-fin="go"]').click();
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    await expect(tl(page).locator('.okbox')).not.toContainText('Bestwerte');
    const fs = await lastSess(page);
    expect(fs.fremd).toBe(true); expect(fs.finished).toBe(true);
    await expect(tl(page).locator('#fbcard')).toContainText('Anderes Studio: ohne Vergleich');       /* Analyse: kein Urteil gegen die normale Referenz */
    await expect(tl(page).locator('#fbcard')).not.toContainText('vs. Referenz');
    /* Kern: Ziele und Coach-Werkzeug kennen fremd (Bestwert ohne fremde/Deload-Einheiten; get_training nennt den Ort) */
    const bw = await page.evaluate((nm) => {
      const mk = (id, extra, kg) => Object.assign({ id, date: '2026-11-01', finished: true, ex: [{ name: nm, sets: [{ tag: '1', kg, reps: 8, done: true }] }] }, extra);
      return { normal: BL.goals.bestE1rm([mk('a', {}, 60), mk('b', { fremd: true }, 500), mk('c', { deload: true }, 400)], nm, '2026-10-01', '2026-11-30') };
    }, name0);
    expect(bw.normal.kg).toBe(60);
    const gt = await page.evaluate(async () => { const t = BL.tools.list().find((x) => x.name === 'get_training'); return t.execute({ days: 120 }); });
    expect(JSON.stringify(gt)).toContain('anderes Studio');
    /* Verlauf: Tag „anderes Studio“ */
    await tl(page).locator('[data-nav="hist"]').click();
    await expect(tl(page).locator('.srow .wtag', { hasText: 'anderes Studio' })).toHaveCount(1);
    /* nächste normale Einheit: gleiche Referenz wie vorher */
    await tl(page).locator('[data-nav="home"]').click();
    await toMask(page, 0);
    await startFromMask(page);
    expect(await tl(page).locator('.focus .exname').first().innerText()).toContain(name0);
    expect(await placeholderKg(page)).toBe(ph0);

    /* 2.18.2: keine Nachfrage „anderes Studio?“ mitten im Training, auch bei großer Abweichung (Nutzer, 21.11.) */
    const base = Number(String(ph0).replace(',', '.'));
    await fillSet(page, 0, Math.round(base * 2), 8);
    await settle(page, 400);
    await expect(tl(page).locator('.fremd-sheet')).toHaveCount(0);
    await tl(page).locator('[data-mode]').click(); await tl(page).locator('[data-mode]').click();
    await flushed(page);
    expect((await lastSess(page)).fremd).toBeUndefined();
    await discardLive(page);

    /* neue Einheit: „Anderes Studio“ in der Startmaske setzt fremd */
    await tl(page).locator('[data-nav="home"]').click();
    await toMask(page, 0);
    await tl(page).locator('[data-pfremd]').check();
    await startFromMask(page);
    await expect(tl(page).locator('.pos .hmtag', { hasText: 'anderes Studio' })).toBeVisible();
    await fillSet(page, 0, Math.round(base * 0.5 * 10) / 10, 8);
    await expect(tl(page).locator('.fremd-sheet')).toHaveCount(0);
    await flushed(page);
    expect((await lastSess(page)).fremd).toBe(true);
    /* in der Einheit unter „Ändern“ wieder abwählbar */
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('[data-showdate]').click();
    await expect(tl(page).locator('[data-fremd]')).toBeChecked();
    await tl(page).locator('[data-fremd]').uncheck();
    await flushed(page);
    expect((await lastSess(page)).fremd).toBeUndefined();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('B Abschluss-Nachfrage nur bei offenen Übungen; „Weiter trainieren“ lässt die Einheit offen; leere Einheit ohne Nachfrage', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    /* leere Einheit: Abschließen verwirft ohne Nachfrage */
    await toMask(page); await startFromMask(page);
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('#b-finish').click();
    await expect(tl(page).locator('.finish-sheet')).toHaveCount(0);
    await expect(tl(page).locator('#liveh')).toBeHidden({ timeout: 10000 });
    expect((await sessions(page)).filter((x) => !x.finished).length).toBe(0);

    /* eine Übung fertig, die übrigen offen */
    await toMask(page); await startFromMask(page);
    const nEx = (await tl(page).locator('.segs button').evaluateAll((bs) => bs.flatMap((b) => (b.getAttribute('aria-label') || '').split(' + ')))).length;   /* 2.36.0: ein Paar ist ein Kästchen */
    const rows = await tl(page).locator('.focus .set:not(.w)').count();
    for (let i = 0; i < rows; i++) await fillSet(page, i, null, 8);
    await page.keyboard.press('Escape');                                             /* Rückmelde-Sheet */
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('#b-finish').click();
    const fin = tl(page).locator('.finish-sheet');
    await expect(fin).toBeVisible();
    await expect(fin.locator('.sheet-h h2')).toContainText(new RegExp(`(${nEx - 1} Übungen noch offen|\\d+ Punkte? offen, ${nEx - 1} Übungen)`));      /* 2.37.0 (T-11): Paar und Zirkel zählen als ein Punkt */
    await expect(fin.locator('li')).toHaveCount(nEx - 1);
    await expect(fin.locator('li small').first()).toContainText('0 von');
    await expect(fin.locator('[data-fin="go"]')).toHaveText('Trotzdem abschließen');
    await expect(fin.locator('[data-fin="more"]')).toHaveText('Weiter trainieren');
    await fin.locator('[data-finnext]').fill('Mit Beinen anfangen');
    await page.setViewportSize({ width: 320, height: 700 }); await settle(page, 300);
    expect(await scanTouch(page), 'Tippziele im Abschluss-Sheet').toEqual([]);
    await noScroll(page, 'Abschluss-Sheet 320');
    await page.setViewportSize({ width: 375, height: 812 });
    await fin.locator('[data-fin="more"]').click();
    await expect(fin).toHaveCount(0);
    await expect(tl(page).locator('#liveh')).toBeVisible();
    await expect(tl(page).locator('.focus')).toBeVisible();                          /* zurück in die erste offene Übung */
    await flushed(page);
    const open = await lastSess(page);
    expect(open.finished).toBe(false); expect(open.next).toBe('Mit Beinen anfangen');
    /* Escape/Hintergrund zählt wie „Weiter trainieren“ */
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('#b-finish').click();
    await expect(tl(page).locator('.finish-sheet')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(tl(page).locator('.finish-sheet')).toHaveCount(0);
    expect((await lastSess(page)).finished).toBe(false);
    /* alle weiteren Übungen überspringen: keine Nachfrage mehr */
    const ids = await page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.map((d) => d.data()).filter((x) => !x.finished).map((x) => x.id); });
    await page.evaluate(async (id) => { const s = await BL.store(''); const d = (await s.doc('sessions/' + id).get()).data(); d.ex.forEach((e, i) => { if (i > 0) e.skipped = true; }); d.t = Date.now() + 5000; await s.doc('sessions/' + id).set(d); }, ids[0]);
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.ui);
    await openTraining(page, 'train');
    await expect(tl(page).locator('#liveh')).toBeVisible();
    await expect(tl(page).locator('[data-mode]')).toBeVisible();
    if ((await tl(page).locator('[data-mode]').innerText()).includes('Alle')) await tl(page).locator('[data-mode]').click();
    await tl(page).locator('#b-finish').click();
    await expect(tl(page).locator('.finish-sheet')).toHaveCount(0);
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    expect((await lastSess(page)).finished).toBe(true);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('C Split wechseln: ohne Sätze Übungen umstellen, mit Sätzen nur Titel; nextCycleIdx folgt', async ({ page }) => {
    test.setTimeout(150000);
    const errors = await openApp(page);
    await cyclePlan(page);
    await toMask(page);
    await expect(tl(page).locator('[data-cday]')).toHaveCount(3);
    await startFromMask(page);
    let s = await lastSess(page);
    expect(s.cycleIdx).toBe(0); expect(s.title).toBe('Tag A');
    const exA = s.ex.map((e) => e.name).join('|');
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('[data-showdate]').click();
    await expect(tl(page).locator('[data-sday]')).toHaveCount(3);
    await expect(tl(page).locator('[data-sday="0"]')).toHaveAttribute('aria-pressed', 'true');
    await tl(page).locator('[data-sday="1"]').click();
    const sheet = tl(page).locator('.split-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.sheet-h h2')).toContainText('Übungen auf Tag B umstellen?');
    await sheet.locator('[data-spl="ex"]').click();
    await flushed(page);
    s = await lastSess(page);
    expect(s.cycleIdx).toBe(1); expect(s.title).toBe('Tag B');
    expect(s.ex.map((e) => e.name).join('|')).not.toBe(exA);
    /* mit Satz: nur Titel und Tag */
    await tl(page).locator('.lrow').first().click();
    await fillSet(page, 0, null, 8);
    await page.keyboard.press('Escape');
    await tl(page).locator('[data-mode]').click();
    const exB = (await lastSess(page)).ex.map((e) => e.name).join('|');
    await tl(page).locator('[data-sday="2"]').click();
    await expect(tl(page).locator('.split-sheet')).toHaveCount(0);
    await flushed(page);
    s = await lastSess(page);
    expect(s.cycleIdx).toBe(2); expect(s.title).toBe('Tag C');
    expect(s.ex.map((e) => e.name).join('|')).toBe(exB);
    /* abschließen (Nachfrage bestätigen): Maske zeigt Tag A als nächsten */
    await tl(page).locator('#b-finish').click();
    await tl(page).locator('[data-fin="go"]').click();
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    await expect(tl(page).locator('[data-cday="0"]')).toHaveAttribute('aria-pressed', 'true');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('D „Fürs nächste Mal“: Notiz je Übung und je Einheit erscheint beim nächsten Start und ist danach verbraucht', async ({ page }) => {
    test.setTimeout(150000);
    const errors = await openApp(page);
    await cyclePlan(page);
    await toMask(page); await startFromMask(page);
    const name0 = await tl(page).locator('.focus .exname').first().evaluate((el) => el.firstChild.textContent.trim());
    /* Notiz über „Mehr“ der Übung */
    await tl(page).locator('.focus details.more summary').click();
    await tl(page).locator('.focus [data-exnext]').fill('Sitz höher stellen');
    const rows = await tl(page).locator('.focus .set:not(.w)').count();
    for (let i = 0; i < rows; i++) await fillSet(page, i, null, 8);
    /* Rückmelde-Sheet: Feld „Fürs nächste Mal“ ist da und zeigt die Notiz */
    const fb = tl(page).locator('.fb-sheet');
    await expect(fb).toBeVisible();
    await expect(fb.locator('[data-exnext]')).toHaveValue('Sitz höher stellen');
    await fb.locator('[data-exnext]').fill('Sitz höher stellen, 2,5 kg mehr');
    await fb.locator('[data-fbdone]').click();
    /* Notiz der Einheit unter „Ändern“ */
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('[data-showdate]').click();
    await tl(page).locator('[data-sessnext]').fill('Heute mit Beinen anfangen');
    await tl(page).locator('#b-finish').click();
    await tl(page).locator('[data-fin="go"]').click();
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    await flushed(page);
    let s = await lastSess(page);
    expect(s.next).toBe('Heute mit Beinen anfangen');
    expect(s.ex.find((e) => e.name === name0).next).toBe('Sitz höher stellen, 2,5 kg mehr');
    /* nächster Tag B: Einheiten-Notiz gehört zu Tag A, Übungs-Notiz nur, wenn die Übung dran ist */
    await tl(page).locator('[data-nav="home"]').click();
    await toMask(page);
    await tl(page).locator('[data-cday="0"]').click();
    await expect(tl(page).locator('.nextbox.sess')).toContainText('Heute mit Beinen anfangen');
    await expect(tl(page).locator('.nextbox.sess')).toContainText('Tag A');
    await expect(tl(page).locator('.pex .pnx').first()).toContainText('Sitz höher stellen, 2,5 kg mehr');
    await tl(page).locator('[data-cday="1"]').click();
    await expect(tl(page).locator('.nextbox.sess')).toHaveCount(0);
    await tl(page).locator('[data-cday="0"]').click();
    await startFromMask(page);
    await expect(tl(page).locator('.focus .nextbox')).toContainText('Vom letzten Mal');
    await expect(tl(page).locator('.focus .nextbox')).toContainText('Sitz höher stellen, 2,5 kg mehr');
    for (let i = 0; i < await tl(page).locator('.focus .set:not(.w)').count(); i++) await fillSet(page, i, null, 8);
    await tl(page).locator('.fb-sheet [data-fbdone]').click();
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('#b-finish').click();
    await tl(page).locator('[data-fin="go"]').click();
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    /* verbraucht: neuere Einheit mit der Übung ohne Notiz */
    await tl(page).locator('[data-nav="home"]').click();
    await toMask(page);
    await tl(page).locator('[data-cday="0"]').click();
    await expect(tl(page).locator('.pex .pnx')).toHaveCount(0);
    await expect(tl(page).locator('.nextbox.sess')).toHaveCount(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('E Plan: Zyklustage umbenennen und umsortieren; Tippziele und Querscroll in Maske, Ändern und Plan bei 320 px', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    await cyclePlan(page);
    await openTraining(page, 'plan');
    const card = tl(page).locator('details[data-pd="cyc"]');
    await expect(card).toBeVisible();
    await card.locator('summary').click();
    await expect(card.locator('[data-cyname]')).toHaveCount(3);
    await card.locator('[data-cyname="0"]').fill('Push');
    await card.locator('[data-cyname="0"]').blur();
    await expect(tl(page).locator('#toast')).toContainText('Name gespeichert');
    await flushed(page);
    expect((await dbDoc(page, 'config/plan')).cycle.days.map((d) => d.name)).toEqual(['Push', 'Tag B', 'Tag C']);
    await tl(page).locator('details[data-pd="cyc"] [data-cymv="0|1"]').click();
    await flushed(page);
    expect((await dbDoc(page, 'config/plan')).cycle.days.map((d) => d.name)).toEqual(['Tag B', 'Push', 'Tag C']);
    await expect(tl(page).locator('details[data-pd="cyc"] [data-cymv="0|-1"]')).toBeDisabled();
    /* Start: Tag B steht an (Index 0) */
    await tl(page).locator('[data-nav="home"]').click();
    await expect(tl(page).locator('.hero-action')).toContainText('Tag B');
    /* Einheit mit Tag „Push“ (Index 1) absolvieren, danach folgt Tag C */
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await tl(page).locator('[data-cday="1"]').click();
    await startFromMask(page);
    await fillSet(page, 0, null, 8);
    await page.keyboard.press('Escape');
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('#b-finish').click();
    await tl(page).locator('[data-fin="go"]').click();
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    await expect(tl(page).locator('[data-cday="2"]')).toHaveAttribute('aria-pressed', 'true');
    /* Umsortieren verschiebt den Tag der bisherigen Einheit mit: Push nach hinten -> C ist weiter nach der letzten Einheit dran */
    await openTraining(page, 'plan');
    await tl(page).locator('details[data-pd="cyc"] [data-cymv="1|1"]').click();             /* Reihenfolge: Tag B, Tag C, Push */
    await flushed(page);
    expect((await lastSess(page)).cycleIdx).toBe(2);
    await tl(page).locator('[data-nav="home"]').click();
    await expect(tl(page).locator('.hero-action')).toContainText('Tag B');                  /* nach Push (Index 2) beginnt der Zyklus von vorn */
    /* Tippziele und Querscroll bei 320 px */
    await page.setViewportSize({ width: 320, height: 700 }); await settle(page, 300);
    await tl(page).locator('.hero-action [data-go="train"]').click();
    expect(await scanTouch(page), 'Tippziele in der Maske').toEqual([]);
    await noScroll(page, 'Maske 320');
    await startFromMask(page);
    await tl(page).locator('[data-mode]').click();
    await tl(page).locator('[data-showdate]').click();
    expect(await scanTouch(page), 'Tippziele unter Ändern').toEqual([]);
    await noScroll(page, 'Ändern 320');
    await openTraining(page, 'plan');
    await tl(page).locator('details[data-pd="cyc"]').evaluate((d) => { d.open = true; });
    expect(await scanTouch(page), 'Tippziele im Plan-Editor').toEqual([]);
    await noScroll(page, 'Plan 320');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
  test('F Plan ohne Zyklus (Rotation je Ablauf): Split-Tage A/B/C anlegen, Tag A = nächste Varianten, danach in der Maske wählbar; 320 px', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page);
    const p0 = await dbDoc(page, 'config/plan');
    expect(p0.cycle, 'Fixture-Plan ohne Zyklus').toBeFalsy();
    await openTraining(page, 'plan');
    const blocks = tl(page).locator('details[data-pd="blocks"]');
    await blocks.evaluate((d) => { d.open = true; });
    await expect(blocks.locator('[data-cymk]')).toHaveCount(3);
    await page.setViewportSize({ width: 320, height: 700 }); await settle(page, 200);
    expect(await scanTouch(page), 'Tippziele Split-Knöpfe').toEqual([]);
    await noScroll(page, 'Plan ohne Zyklus 320');
    await page.setViewportSize({ width: 390, height: 844 }); await settle(page, 200);
    await blocks.locator('[data-cymk="3"]').click();
    await expect(tl(page).locator('#toast')).toContainText('Split-Tage angelegt');
    await flushed(page);
    const p1 = await dbDoc(page, 'config/plan');
    expect(p1.cycle.days.map((d) => d.name)).toEqual(['A', 'B', 'C']);
    expect(p1.cycle.name).toBe('Split A/B/C');
    /* Tag A liefert je Ablauf die Variante, die ohne Zyklus als Nächstes dran gewesen wäre; B und C die folgenden (Modulo Anzahl Varianten) */
    const due = await page.evaluate(async () => {
      const s = await BL.store(''), q = await s.collection('sessions').get(), ss = q.docs.map((d) => d.data()).sort((a, b) => b.n - a.n), plan = (await s.doc('config/plan').get()).data(), out = {};
      plan.blocks.forEach((b) => { const k = b.key || b.grp, len = (b.rotate || []).length; if (!len || out[k] != null) return;
        let lv = null; for (const x of ss) { const v = x.variants; if (!v || v[k] == null) continue; const a = [].concat(v[k]); if (a.length) { lv = Math.max(...a); break; } }
        out[k] = { off: lv == null ? 0 : (lv + 1) % len, len }; });
      return out;
    });
    for (const [k, o] of Object.entries(due)) p1.cycle.days.forEach((d, i) => expect(d.pick[k], k + ' Tag ' + d.name).toBe((o.off + i) % o.len));
    /* Plan-Karte „Einheiten im Zyklus“ erscheint, Start zeigt Tag A, Maske hat die Chips A/B/C */
    await expect(tl(page).locator('details[data-pd="cyc"]')).toBeVisible();
    await tl(page).locator('[data-nav="home"]').click();
    await expect(tl(page).locator('.hero-action .bl2-say')).toHaveText('Als Nächstes: A.');
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await expect(tl(page).locator('[data-cday]')).toHaveCount(3);
    await expect(tl(page).locator('[data-cday="0"]')).toHaveAttribute('aria-pressed', 'true');
    await tl(page).locator('[data-cday="2"]').click();
    await expect(tl(page).locator('[data-cday="2"]')).toHaveAttribute('aria-pressed', 'true');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});
