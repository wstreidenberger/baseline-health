/* Plan-Assistent im Trainingsmodul (Welle B2, PLAN-TRAINING 9.2, E1 bis E6): Erststart mit „Mit Training starten“, Bestandsnutzer mit Fixture,
   Zyklus-Rotation, Leerzustand, Coach-Mock generate_plan, Bilder aller Schritte (375x812) nach test-results/b2/ und test-results/screens/.
   Nur synthetische Daten (leere Datenbank bzw. test/fixtures/export-sample.json), keine Gesundheitsdaten. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture, readFixture } from '../fixtures/load-fixture.mjs';
import { setMock, co, goTo, openCoach, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/b2');
const OUT2 = path.join(ROOT, 'test-results/screens');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(OUT2, { recursive: true });
const tl = (page) => page.locator('#host-tl');
const settle = (page, ms = 500) => page.waitForTimeout(ms);
const shot = async (page, name, full = true) => {
  await settle(page, 450);
  await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full });
  if (name.startsWith('plangen-')) fs.copyFileSync(path.join(OUT, name + '.png'), path.join(OUT2, name + '.png'));
};

function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  return errors;
}
async function ready(page) { await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.plangen && BL.tools); }
/** Leere Datenbank, Erststart abgeschlossen, danach Training öffnen (Seite neu laden, damit alle Module frisch starten) */
async function leerStarten(page, hash = '#training') {
  await page.goto('/index.html'); await ready(page);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); await BL.backup.markStarted(); });
  await page.evaluate((h) => { location.hash = h; location.reload(); }, hash);
  await ready(page);
}
async function fixtureLaden(page, hash = '#training') {
  await page.goto('/index.html'); await ready(page);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => { await BL.backup.markStarted(); });
  await page.evaluate((h) => { location.hash = h; location.reload(); }, hash);
  await ready(page);
}
async function viewReady(page) {
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); const v = r && r.getElementById('view'); return v && v.children.length > 0 && !/Lädt/.test(v.textContent); }, null, { timeout: 15000 });
  await settle(page, 300);
}
const dbDoc = (page, p) => page.evaluate(async (p) => { const s = await BL.store(''); const d = await s.doc(p).get(); return d.exists ? JSON.parse(JSON.stringify(d.data())) : null; }, p);
const dbList = (page, c) => page.evaluate(async (c) => { const s = await BL.store(''); const q = await s.collection(c).get(); return q.docs.map((d) => JSON.parse(JSON.stringify(d.data()))); }, c);

/* Tippziele < 44 px im Trainingsmodul (inkl. ::after-Fläche) und Querscroll */
const scanTouch = (page) => page.evaluate(() => {
  const root = BL.nav.root('tl'), bad = [];
  root.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button]').forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) return;
    if (el.closest('[hidden]') || el.closest('.hidden')) return;
    { const host = el.tagName === 'SUMMARY' ? el.parentElement.parentElement : el; if (host && host.closest('details:not([open])')) return; }          /* Inhalt eines geschlossenen Abschnitts */
    let w = r.width, h = r.height; const ps = getComputedStyle(el, '::after');
    if (ps.content !== 'none' && ps.position === 'absolute') { const ext = (v) => Math.max(0, -(parseFloat(v) || 0)); w += ext(ps.left) + ext(ps.right); h += ext(ps.top) + ext(ps.bottom); }
    if (el.closest('.segs') && h >= 43.5 && w >= 28) return;                         /* Fortschrittsleiste der Einheit: Abschnitte teilen die Breite (WCAG 2.5.8: 24 px) */
    if (w < 43.5 || h < 43.5) bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ')[0]} ${Math.round(w)}x${Math.round(h)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
  });
  return bad.slice(0, 30);
});
const noScroll = async (page, name) => { const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); expect.soft(r.sw, `Querscroll in ${name}`).toBeLessThanOrEqual(r.iw); };

/* Antworten des Assistenten, jeweils mit Abbildung der Schritte */
const prog = (page) => tl(page).locator('.wz-prog');
async function frage(page, n) { await expect(prog(page)).toHaveText(`Frage ${n} von 6`); }

test.describe('Plan-Assistent: Erststart und Bestandsnutzer', () => {
  test('E1 Erststart: „Mit Training starten“, sechs Fragen, Vorschau, Ablauf-Sheet, Plan übernehmen, erstes Training starten, Satz speichern', async ({ page }) => {
    test.setTimeout(150000);
    const errors = watch(page);
    await page.goto('/index.html'); await ready(page);
    await page.waitForFunction(() => BL.firstRun === true);
    await expect(page.locator('#host-ob')).toBeVisible();
    await expect(page.locator('#dock')).toHaveAttribute('data-firstrun', '');
    const cur = '#host-ob .ob-card:not(.out)';
    await page.locator(cur + ' [data-a="next"]').click();                 /* Datenschutz: Verstanden */
    await page.locator(cur + ' [data-a="neu"]').click();                  /* Sicherung? Neu starten */
    /* Paket A: erst die Karte „Was willst du nutzen?“ (Alles einschalten, Sperre 1,5 s), dann wie bisher */
    await expect(page.locator(cur)).toHaveAttribute('data-card', 'fokus');
    await page.locator(cur + ' [data-a="alle"]').click();
    await page.waitForTimeout(1600);
    for (let i = 0; i < 12 && (await page.locator(cur).getAttribute('data-card')) !== 'training'; i++) {
      const c = page.locator(cur);
      const k = await c.getAttribute('data-card');
      await (await c.locator('[data-a="skip"]').count() ? c.locator('[data-a="skip"]') : c.locator('[data-a="next"]')).click();
      await expect(page.locator(cur)).not.toHaveAttribute('data-card', k);
    }
    const start = page.locator(cur);
    await expect(start).toHaveAttribute('data-card', 'training');
    await expect(start.locator('.ob-h')).toHaveText('Dein Trainingsplan');
    const prim = await page.evaluate(() => [...BL.nav.root('ob').querySelectorAll('.ob-card:not(.out) .btn.primary')].filter((b) => b.getClientRects().length).map((b) => b.dataset.a));
    expect(prim, 'eine Hauptaktion im Erststart').toEqual(['go']);
    await shot(page, 'plangen-01-erststart');
    let taps = 0;
    await page.locator(cur + ' [data-a="go"]').click(); taps++;
    await page.waitForURL(/#training/);
    await ready(page);
    await expect(page.locator('#dock')).not.toHaveAttribute('data-firstrun', /.*/);
    await expect(page.locator('#dock')).toBeVisible();
    await frage(page, 1);
    await shot(page, 'plangen-02-frage1-tage');
    /* Frage 1: Tage (springt weiter), Zurück funktioniert */
    await tl(page).locator('[data-wz-set="tage|3"]').click(); taps++;
    await frage(page, 2);
    await tl(page).locator('[data-wz-set="level|fortgeschritten"]').click(); taps++;
    await frage(page, 3);
    await tl(page).locator('[data-wz-back]').click();
    await frage(page, 2);
    await expect(tl(page).locator('[data-wz-set="level|fortgeschritten"]')).toHaveAttribute('aria-pressed', 'true');
    await shot(page, 'plangen-03-frage2-level');
    await tl(page).locator('[data-wz-set="level|fortgeschritten"]').click();
    await frage(page, 3);
    await shot(page, 'plangen-04-frage3-zeit');
    await tl(page).locator('[data-wz-set="zeit|60"]').click(); taps++;
    await frage(page, 4);
    await expect(tl(page).locator('[data-wz-next]')).toBeDisabled();                 /* Mehrfachauswahl braucht mindestens ein Ziel */
    await tl(page).locator('[data-wz-toggle="ziele|muskelaufbau"]').click(); taps++;
    await shot(page, 'plangen-05-frage4-ziele');
    await tl(page).locator('[data-wz-next]').click(); taps++;
    await frage(page, 5);
    await shot(page, 'plangen-06-frage5-ort');
    await tl(page).locator('[data-wz-set="ausstattung|studio"]').click(); taps++;
    await frage(page, 6);
    await expect(tl(page).locator('.wz-p')).toContainText('ärztlich');                /* Hinweis zu Einschränkungen */
    await tl(page).locator('[data-wz-toggle="einschraenkungen|keine"]').click(); taps++;
    await shot(page, 'plangen-07-frage6-einschraenkungen');
    await tl(page).locator('[data-wz-next]').click(); taps++;
    /* Vorschau */
    await expect(prog(page)).toHaveText('Vorschau');
    expect(await tl(page).locator('.wz-day').count(), 'Tage in der Vorschau').toBeGreaterThanOrEqual(3);
    expect(await tl(page).locator('.wz-ex').count()).toBeGreaterThan(8);
    expect(await tl(page).locator('.wz-ex .wz-sr').first().textContent()).toMatch(/^\d+ × /);
    expect(await tl(page).locator('.wz-vol span').count(), 'Volumen-Chips').toBeGreaterThanOrEqual(3);
    expect(await tl(page).locator('.wz-hint').count(), 'Hinweise').toBeGreaterThanOrEqual(1);
    await expect(tl(page).locator('.wz-foot .btn.primary')).toHaveCount(1);
    await shot(page, 'plangen-08-vorschau');
    const day0 = await tl(page).locator('.wz-day').first().locator('.wz-ex b').allTextContents();
    const day0name = await tl(page).locator('.wz-day').first().locator('summary > span').textContent();
    /* Ablauf-Sheet je Übung */
    expect(await tl(page).locator('.wz-day').first().locator('button.ibtn').count()).toBeGreaterThanOrEqual(1);
    await tl(page).locator('.wz-day').first().locator('button.ibtn').first().click();
    await expect(tl(page).locator('#sheet .sheet')).toBeVisible();
    await expect(tl(page).locator('#sheet .sheet [role=img]').first()).toBeAttached();
    await tl(page).locator('#sheet .sheet [data-close]').last().click();
    await expect(tl(page).locator('#sheet .sheet')).toHaveCount(0);
    /* 2.30.0: beim Erststart liegt der vorinstallierte Plan „Founders Training“ (core/44-founders.js); der Assistent ändert ihn vor „Plan übernehmen“ nicht */
    expect((await dbDoc(page, 'config/plan')).meta.vorlage, 'vor „Plan übernehmen“ ist nichts gespeichert').toBe('founders');
    /* Übernehmen */
    await tl(page).locator('[data-wz-apply]').click(); taps++;
    await expect(tl(page).locator('.hero-action h2')).toHaveText('Plan gespeichert', { timeout: 15000 });
    await shot(page, 'plangen-09-gespeichert');
    const plan = await dbDoc(page, 'config/plan'), prof = await dbDoc(page, 'config/trainingsprofil');
    expect(plan.cycle.days).toHaveLength(3);
    expect(plan.meta.generator).toBe('plangen');
    expect(prof).toMatchObject({ tage: 3, level: 'fortgeschritten', zeit: 60, ziele: ['muskelaufbau'], ausstattung: 'studio', einschraenkungen: [] });
    expect((await dbDoc(page, 'config/plan_backup')).plan.meta.vorlage, 'Founders Training liegt als Sicherung bereit').toBe('founders');
    expect(await dbList(page, 'sessions')).toHaveLength(0);
    /* Erstes Training */
    await page.evaluate(() => { window.__sess = []; BL.on('tl:session', (s) => window.__sess.push(JSON.parse(JSON.stringify(s)))); });
    await tl(page).locator('[data-wz-start]').click(); taps++;
    await expect(tl(page).locator('.focus')).toBeVisible();
    await expect(tl(page).locator('#liveh')).toBeVisible();
    await page.waitForFunction(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.length === 1; }, null, { timeout: 8000 });
    const sess = (await dbList(page, 'sessions'))[0];
    expect(sess.cycleIdx).toBe(0);
    expect(sess.title).toBe(day0name);
    expect(sess.ex.map((e) => e.name).sort(), 'Übungen = Picks von Tag 1').toEqual(day0.slice().sort());
    expect(await page.evaluate(() => window.__sess.some((s) => s.open === true && !!s.title)), 'tl:session meldet die offene Einheit').toBe(true);
    await shot(page, 'plangen-10-erste-einheit', false);
    /* Satz eintragen und abhaken */
    const row = tl(page).locator('.focus .set').first();
    await row.locator('input[data-f="kg"]').fill('40');
    await row.locator('input[data-f="reps"]').fill('10');
    await row.locator('button[data-chk]').click(); taps++;
    await expect(row).toHaveClass(/\bon\b/);
    await expect(tl(page).locator('#status')).toContainText('gespeichert', { timeout: 10000 });
    await page.waitForFunction(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.some((d) => { const x = d.data(); return x.ex[0].sets.some((z) => z.done === true && z.kg === 40 && z.reps === 10); }); }, null, { timeout: 8000 });
    expect(taps, 'Tipps vom Erststart bis zum ersten Satz (ohne Mehrfachauswahl-Zusatz)').toBeLessThanOrEqual(14);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('E2 Bestandsnutzer mit Fixture: vier Tage, Erfahren, 75 min, Muskelaufbau und Kraft mit Schwerpunkt, Beides, Rücken: Sicherung, Verlauf und Gerätedaten bleiben', async ({ page }) => {
    test.setTimeout(150000);
    const errors = watch(page);
    await fixtureLaden(page); await viewReady(page);
    const fx = readFixture();
    const vorher = (await dbList(page, 'sessions')).length;
    expect(vorher).toBe(Object.keys(fx.collections.sessions).length || vorher);
    const alt = await dbDoc(page, 'config/plan');
    expect(alt.catalog.Beinpresse.device).toBeTruthy();
    await tl(page).locator('[data-nav="plan"]').click();
    await expect(tl(page).locator('.hero-action h2.bl2-say')).toHaveText(/^(\d+ Abläufe, \d+ Übungen|Zyklus mit \d+ Einheiten)\.$/);   /* D3 T: Plan-Kopf als Satz */
    await tl(page).locator('[data-wizard]').click();
    await frage(page, 1);
    await tl(page).locator('[data-wz-set="tage|4"]').click();
    await tl(page).locator('[data-wz-set="level|erfahren"]').click();
    await tl(page).locator('[data-wz-set="zeit|75"]').click();
    await tl(page).locator('[data-wz-toggle="ziele|muskelaufbau"]').click();
    await tl(page).locator('[data-wz-toggle="ziele|kraft"]').click();
    await expect(tl(page).locator('[data-wz-focus]')).toHaveCount(2);                /* Schwerpunkt erst ab zwei Zielen */
    await tl(page).locator('[data-wz-focus="muskelaufbau"]').click();
    await expect(tl(page).locator('[data-wz-focus="muskelaufbau"]')).toHaveAttribute('aria-pressed', 'true');
    await shot(page, 'plangen-11-schwerpunkt');
    await tl(page).locator('[data-wz-next]').click();
    await tl(page).locator('[data-wz-set="ausstattung|beides"]').click();
    await tl(page).locator('[data-wz-toggle="einschraenkungen|ruecken"]').click();
    await tl(page).locator('[data-wz-next]').click();
    await expect(prog(page)).toHaveText('Vorschau');
    const txt = await tl(page).locator('.wz').textContent();
    expect(txt).not.toContain('Rumänisches Kreuzheben Kurzhantel');
    expect(txt).not.toContain('Beinheben liegend');
    expect(txt).toMatch(/ärztlich/);
    await expect(tl(page).locator('.wz-head')).toContainText('4 Tage');
    await expect(tl(page).locator('p.note', { hasText: 'als Sicherung abgelegt' })).toBeVisible();
    await shot(page, 'plangen-12-vorschau-bestand');
    await tl(page).locator('[data-wz-apply]').click();
    await expect(tl(page).locator('.hero-action h2')).toHaveText('Plan gespeichert', { timeout: 15000 });
    const plan = await dbDoc(page, 'config/plan'), bk = await dbDoc(page, 'config/plan_backup'), prof = await dbDoc(page, 'config/trainingsprofil');
    expect(bk.plan.blocks).toHaveLength(6);
    expect(bk.plan.blocks.length).toBe(alt.blocks.length);
    expect((await dbList(page, 'sessions')).length, 'Einheiten unverändert').toBe(vorher);
    expect(plan.catalog.Beinpresse.device, 'Gerätedaten bleiben').toBe(alt.catalog.Beinpresse.device);
    expect(plan.goal).toBe('aufbau');
    expect(plan.cycle.days).toHaveLength(4);
    expect(prof).toMatchObject({ tage: 4, level: 'erfahren', zeit: 75, ziele: ['muskelaufbau', 'kraft'], schwerpunkt: 'muskelaufbau', ausstattung: 'beides', einschraenkungen: ['ruecken'] });
    /* Plan ansehen: Zyklus und „Vorherigen Plan wiederherstellen“ */
    await tl(page).locator('[data-wz-plan]').click();
    await expect(tl(page).locator('.hero-action h2.bl2-say')).toHaveText(/^(\d+ Abläufe, \d+ Übungen|Zyklus mit \d+ Einheiten)\.$/);   /* D3 T: Plan-Kopf als Satz */
    await expect(tl(page).locator('.hero-action')).toContainText('Zyklus');
    await tl(page).locator('[data-restore]').click();
    await page.waitForFunction(async () => { const s = await BL.store(''); const d = await s.doc('config/plan').get(); return d.exists && !d.data().cycle; }, null, { timeout: 8000 });
    expect((await dbDoc(page, 'config/plan')).blocks).toHaveLength(6);
    expect((await dbList(page, 'sessions')).length).toBe(vorher);
    /* erneut: Antworten sind aus dem Trainingsprofil vorbelegt */
    await tl(page).locator('[data-wizard]').click();
    await frage(page, 1);
    await expect(tl(page).locator('[data-wz-set="tage|4"]')).toHaveAttribute('aria-pressed', 'true');
    await tl(page).locator('[data-wz-cancel]').click();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('E3 Zyklus-Rotation: nach der ersten Einheit steht Tag 2 an, die Tag-Chips wechseln die Picks; ein Plan ohne Zyklus (Fixture) verhält sich wie bisher', async ({ page }) => {
    test.setTimeout(150000);
    const errors = watch(page);
    await leerStarten(page);
    await page.evaluate(async () => { const g = BL.plangen.generate({ tage: 3, level: 'fortgeschritten', zeit: 60, ziele: ['muskelaufbau'], ausstattung: 'studio', einschraenkungen: [] }); await BL.tools.savePlan(g.plan); });
    await page.reload(); await ready(page); await viewReady(page);
    const days = (await dbDoc(page, 'config/plan')).cycle.days.map((d) => d.name);
    expect(days).toHaveLength(3);
    await expect(tl(page).locator('.hero-action .bl2-say')).toHaveText(/^(Als Nächstes: .+|Nächstes Training bereit)\.$/);
    await expect(tl(page).locator('.hero-action')).toContainText(days[0]);
    await expect(tl(page).locator('.hero-action .bl2-sm')).toContainText('Einheit 1 von 3');
    await shot(page, 'start-zyklus-tag1');
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await tl(page).locator('#b-start').click();
    await expect(tl(page).locator('.focus')).toBeVisible();
    const row = tl(page).locator('.focus .set').first();
    await row.locator('input[data-f="kg"]').fill('30');
    await row.locator('input[data-f="reps"]').fill('10');
    await row.locator('button[data-chk]').click();
    await expect(row).toHaveClass(/\bon\b/);
    await page.keyboard.press('Escape');
    await tl(page).locator('[data-mode]').click();                                   /* Alle Übungen */
    await tl(page).locator('#b-finish').click();
    await tl(page).locator('[data-fin="go"]').click();                                 /* andere Übungen offen: „Trotzdem abschließen“ */
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    /* Nach dem Abschluss steht Tag 2 an: in der Vorbereitung gewählt, auf Start als nächstes Training */
    await expect(tl(page).locator('[data-cday="1"]')).toHaveAttribute('aria-pressed', 'true');
    await tl(page).locator('[data-nav="home"]').click();
    await expect(tl(page).locator('.hero-action')).toContainText(days[1]);
    await expect(tl(page).locator('.hero-action .bl2-sm')).toContainText('Als Nächstes');   /* D3 T: heute schon trainiert, Unterzeile nennt das nächste Training */
    await shot(page, 'start-zyklus-tag2');
    await tl(page).locator('.hero-action [data-go="train"]').click();               /* „Starten“ öffnet die Maske */
    await expect(tl(page).locator('[data-cday="1"]')).toHaveAttribute('aria-pressed', 'true');
    const pressed = () => tl(page).locator('[data-pick]').evaluateAll((a) => a.map((b) => b.getAttribute('data-pick') + '=' + b.getAttribute('aria-pressed')).join('|'));
    const picks2 = await pressed();
    await tl(page).locator('[data-cday="0"]').click();
    await expect(tl(page).locator('[data-cday="0"]')).toHaveAttribute('aria-pressed', 'true');
    const picks1 = await pressed();
    expect(picks1, 'Picks wechseln mit dem Tag').not.toBe(picks2);
    await shot(page, 'start-zyklus-anpassen');
    /* Plan ohne Zyklus (Fixture): keine Tag-Chips, Varianten wie bisher */
    await fixtureLaden(page); await viewReady(page);
    await expect(tl(page).locator('.hero-action .bl2-say')).toHaveText(/^(Als Nächstes: .+|Nächstes Training bereit)\.$/);
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await expect(tl(page).locator('[data-cday]')).toHaveCount(0);
    expect(await tl(page).locator('[data-pick]').count()).toBeGreaterThan(0);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('E4 Leerzustand: ohne Plan öffnet der Assistent von selbst, nach „Abbrechen“ steht „Noch kein Trainingsplan“ auf Start, Plan und in Heute', async ({ page }) => {
    test.setTimeout(90000);
    const errors = watch(page);
    await leerStarten(page); await viewReady(page);
    await frage(page, 1);
    await expect(tl(page).locator('#hnav')).toBeHidden();
    await tl(page).locator('[data-wz-cancel]').first().click();
    await expect(tl(page).locator('.hero-action h2')).toHaveText('Noch kein Trainingsplan.');
    await expect(tl(page).locator('[data-wizard]')).toHaveText('Plan erstellen');
    await expect(tl(page).locator('#view')).not.toContainText('Kein Plan gefunden');
    await expect(tl(page).locator('#view .bl2-btn.big:visible')).toHaveCount(1);   /* D3 T: Hauptaktion ist bl2-btn */
    expect(await scanTouch(page), 'Tippziele im Leerzustand').toEqual([]);
    await shot(page, 'plangen-13-leerzustand');
    /* Unter-Ansicht „train“ ohne Plan führt auf Start */
    await page.evaluate(() => BL.nav.go('training', { sub: 'train' }));
    await expect(tl(page).locator('.hero-action h2')).toHaveText('Noch kein Trainingsplan.');
    await tl(page).locator('[data-nav="plan"]').click();
    await expect(tl(page).locator('#view')).not.toContainText('Kein Plan gefunden');
    await expect(tl(page).locator('[data-wizard]')).toBeVisible();
    await shot(page, 'plangen-14-plan-ohne-plan');
    /* Heute: „Plan erstellen“ führt zur Karte „Noch kein Trainingsplan“ mit dem Assistenten als Hauptaktion */
    await goTo(page, 'uebersicht'); await settle(page, 900);
    /* D2: die Zeile „Training“ der Zeitliste ersetzt den Hero-Knopf „Plan erstellen“ */
    await expect(page.locator('#host-ov #timeList [data-art="training"]')).toHaveCount(1);
    await shot(page, 'heute-ohne-plan', false);
    await page.locator('#host-ov #timeList [data-art="training"]').click();
    await page.waitForFunction(() => BL.nav.current() === 'training');
    await expect(tl(page).locator('.hero-action h2')).toHaveText('Noch kein Trainingsplan.');
    await tl(page).locator('[data-wizard]').click();
    await frage(page, 1);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('E5 Coach-Mock: generate_plan als Vorschlagskarte, bis „Übernehmen“ wird nichts gespeichert, danach Plan, Zyklus, Trainingsprofil und „Nächstes Training“', async ({ page }) => {
    test.setTimeout(120000);
    const errors = watch(page);
    await page.goto('/index.html'); await ready(page);
    await page.waitForFunction(() => BL.ai && BL.guard && BL.importer);
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); await BL.backup.markStarted(); });
    await grantConsent(page);
    const IN = { tage: 3, level: 'fortgeschritten', zeit: 60, ziele: ['muskelaufbau'], ausstattung: 'studio', einschraenkungen: [] };
    await setMock(page, [{ toolCalls: [{ name: 'generate_plan', input: IN }] }, 'Ich schlage einen Ganzkörperplan mit drei Einheiten vor.', 'Der Plan ist gespeichert.']);
    await openCoach(page);
    await sendText(page, 'Erstelle mir einen Trainingsplan.');
    const card = co(page).locator('.prop[data-tool="generate_plan"]');
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card).toHaveAttribute('data-status', 'offen');
    await expect(card).toContainText('Trainingsplan erzeugen');
    await idle(page);
    expect(await dbDoc(page, 'config/plan'), 'vor „Übernehmen“ nichts gespeichert').toBeNull();
    expect(await dbDoc(page, 'config/trainingsprofil')).toBeNull();
    await card.locator('[data-act="apply"]').click();
    await expect(co(page).locator('.prop[data-tool="generate_plan"]')).toHaveAttribute('data-status', 'uebernommen', { timeout: 15000 });
    const plan = await dbDoc(page, 'config/plan');
    expect(plan.cycle.days).toHaveLength(3);
    expect((await dbDoc(page, 'config/trainingsprofil')).tage).toBe(3);
    await goTo(page, 'training');
    await viewReady(page);
    await expect(tl(page).locator('.hero-action .bl2-say')).toHaveText(/^(Als Nächstes: .+|Nächstes Training bereit)\.$/);
    await expect(tl(page).locator('.hero-action')).toContainText(plan.cycle.days[0].name);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('E7 Plan-Editor: Modus „Einstieg“ in den Chips und in der Vergleichstabelle, Variante entfernen und Ablauf löschen ziehen die Zyklus-Picks nach (S2-8)', async ({ page }) => {
    test.setTimeout(120000);
    const errors = watch(page);
    await leerStarten(page);
    await page.evaluate(async () => { const g = BL.plangen.generate({ tage: 4, level: 'erfahren', zeit: 75, ziele: ['muskelaufbau'], ausstattung: 'studio', einschraenkungen: [] }); await BL.tools.savePlan(g.plan); });
    await page.reload(); await ready(page); await viewReady(page);
    await tl(page).locator('[data-nav="plan"]').click();
    await expect(tl(page).locator('.hero-action h2.bl2-say')).toHaveText(/^(\d+ Abläufe, \d+ Übungen|Zyklus mit \d+ Einheiten)\.$/);   /* D3 T: Plan-Kopf als Satz */
    await expect(tl(page).locator('.hero-action')).toContainText('Zyklus');
    /* Modus-Chips: „Einstieg“ steht vorn, ein Tipp setzt plan.goal */
    await tl(page).locator('details[data-pd="mode"] > summary').click();            /* D3 T: Modus ist eine Faltzeile (zu) */
    const chips = await tl(page).locator('[data-goal]').allTextContents();
    expect(chips[0]).toBe('Einstieg');
    expect(chips).toHaveLength(6);
    await tl(page).locator('[data-goal="einstieg"]').click();
    await expect(tl(page).locator('[data-goal="einstieg"]')).toHaveAttribute('aria-pressed', 'true');
    await tl(page).locator('details.mdoc summary', { hasText: 'Alle Modi im Vergleich' }).click();
    const heads = await tl(page).locator('details.mdoc table th').allTextContents();
    expect(heads.filter(Boolean)).toEqual(['Einstieg', 'Muskelerhalt', 'Aufbau im Defizit', 'Maingaining', 'Aufbau', 'Kraft']);
    await expect(tl(page).locator('details.mdoc table')).toContainText('8–12');
    await page.waitForFunction(async () => { const s = await BL.store(''); const d = await s.doc('config/plan').get(); return d.exists && d.data().goal === 'einstieg'; }, null, { timeout: 8000 });
    /* Abläufe und Varianten öffnen, eine Variante entfernen: alle Picks zeigen danach auf vorhandene Varianten */
    const gueltig = (pl) => pl.cycle && pl.cycle.days.every((d) => Object.keys(d.pick).length > 0 && Object.keys(d.pick).every((k) => { const b = pl.blocks.find((x) => (x.key || x.grp) === k); return b && d.pick[k] >= 0 && d.pick[k] < b.rotate.length; }));
    const vorher = await dbDoc(page, 'config/plan');
    expect(gueltig(vorher)).toBe(true);
    await tl(page).locator('details.pd[data-pd="blocks"] summary').click();
    const rm = tl(page).locator('[data-rmvar]').first();
    await expect(rm).toBeVisible();
    const rk = (await rm.getAttribute('data-rmvar')).split('|')[0];
    const lenVorher = vorher.blocks.find((x) => (x.key || x.grp) === rk).rotate.length;
    await rm.click();
    await page.waitForFunction(async ([k, n]) => { const s = await BL.store(''); const d = await s.doc('config/plan').get(); const b = d.exists && d.data().blocks.find((x) => (x.key || x.grp) === k); return b && b.rotate.length === n; }, [rk, lenVorher - 1], { timeout: 8000 });
    const nach = await dbDoc(page, 'config/plan');
    expect(gueltig(nach), 'Picks zeigen auf vorhandene Varianten').toBe(true);
    /* Ablauf löschen (zwei Tipps): der Block verschwindet auch aus allen Zyklustagen */
    const rb = tl(page).locator('[data-rmblk]').first();
    const bk = await rb.getAttribute('data-rmblk');
    await rb.click(); await tl(page).locator(`[data-rmblk="${bk}"]`).click();
    await page.waitForFunction(async (k) => { const s = await BL.store(''); const d = await s.doc('config/plan').get(); return d.exists && !d.data().blocks.some((x) => (x.key || x.grp) === k); }, bk, { timeout: 8000 });
    const ende = await dbDoc(page, 'config/plan');
    expect(ende.cycle ? ende.cycle.days.every((d) => !(bk in d.pick)) : true).toBe(true);
    expect(gueltig(ende) || !ende.cycle).toBe(true);
    /* Start- und Trainingsansicht bleiben bedienbar (keine Ausnahme durch einen verwaisten Pick) */
    await tl(page).locator('[data-nav="home"]').click();
    await expect(tl(page).locator('.hero-action .bl2-btn.big')).toHaveCount(1);
    await tl(page).locator('.hero-action [data-go="train"]').click();
    await expect(tl(page).locator('#view')).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('E6 Wizard-Schritte und Vorschau bei 320, 360 und 375 px: kein Querscroll, Tippziele ab 44 px, genau eine Hauptaktion je Schritt; Bilder bei 375x812', async ({ page }) => {
    test.setTimeout(150000);
    const errors = watch(page);
    await leerStarten(page); await viewReady(page);
    for (const w of [320, 360, 375]) {
      await page.setViewportSize({ width: w, height: w === 375 ? 812 : 760 });
      await tl(page).locator('[data-wz-cancel]').first().click().catch(() => {});
      await tl(page).locator('[data-wizard]').first().click();
      const stepName = ['tage', 'level', 'zeit', 'ziele', 'ort', 'einschraenkungen'];
      const answers = ['[data-wz-set="tage|5"]', '[data-wz-set="level|einsteiger"]', '[data-wz-set="zeit|45"]', '[data-wz-toggle="ziele|gesundheit"]', '[data-wz-set="ausstattung|homegym"]', '[data-wz-toggle="einschraenkungen|knie"]'];
      for (let i = 0; i < 6; i++) {
        await frage(page, i + 1);
        expect(await scanTouch(page), `Tippziele Frage ${i + 1} bei ${w}`).toEqual([]);
        await noScroll(page, `Frage ${i + 1} bei ${w}`);
        if (w === 375) await shot(page, `wizard-${w}-${i + 1}-${stepName[i]}`, false);
        const opt = tl(page).locator(answers[i]);
        if (i === 3 || i === 5) {                                                      /* Mehrfachauswahl: Antworten bleiben im Assistenten erhalten */
          if ((await opt.getAttribute('aria-pressed')) !== 'true') await opt.click();
          await tl(page).locator('[data-wz-next]').click();
        } else await opt.click();
      }
      await expect(prog(page)).toHaveText('Vorschau');
      expect(await scanTouch(page), `Tippziele Vorschau bei ${w}`).toEqual([]);
      await noScroll(page, `Vorschau bei ${w}`);
      await expect(tl(page).locator('.wz-foot .btn.primary')).toHaveCount(1);
      if (w === 375) await shot(page, `wizard-${w}-7-vorschau`, true);
    }
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});
