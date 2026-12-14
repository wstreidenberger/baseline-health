/* 2.42.0 (Nutzer 26.11.): Partials (Teilwiederholungen nach dem Versagen). Vier Wege zum Eintragen: Knopf +P, Leiste nach dem Haken (Plan-Vorgabe),
   „8+3“ ins Wdh-Feld, Coach. Partials zählen nicht für Bestwert und Ziel. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus, rootEval, tl, goTl, dbPlan } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';
import { openApp, grantConsent, getDoc, ask, today } from '../helpers/c-helpers.mjs';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const BS = 'Beinstrecker', PL = 'Plank', SH = 'Kurzhantel Seitheben';
/* Sätze der laufenden Einheit aus dem Speicher der Seite (Cache der offenen Einheit) */
const liveSets = (page, name) => page.evaluate(async (n) => { const s = await BL.store(''); const q = await s.collection('sessions').get();
  const open = q.docs.map((x) => x.data()).filter((x) => !x.finished).sort((a, b) => b.n - a.n)[0]; const e = open && open.ex.find((x) => x.name === n); return e ? e.sets : null; }, name);
const partBtns = (page) => rootEval(page, (r) => [...r.querySelectorAll('.focus .set')].map((row) => { const b = row.querySelector(':scope > [data-part]'); return b ? b.textContent : null; }));

test('Weg A: +P zählt hoch, setzt den Haken, lang drücken = 0; kein +P beim Aufwärmen', async ({ page }) => {
  const plan = mkPlan([BS], { [BS]: { warm: 1 } });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const f = await readFocus(page);
  expect(f.sets[0].tag).toBe('W');
  const btn0 = await partBtns(page);
  expect(btn0[0]).toBeNull();                                         /* Aufwärmsatz: kein +P */
  expect(btn0.slice(1).every((x) => x === '+P')).toBe(true);
  await tl(page).locator('.focus .set').nth(0).locator('[data-chk]').click(); await page.waitForTimeout(200);     /* Aufwärmen abhaken: Satz 1 ist aktiv */
  const row = tl(page).locator('.focus .set').nth(1);
  await row.locator('[data-f="kg"]').fill('50'); await row.locator('[data-f="reps"]').fill('8');
  const b = row.locator('[data-part]');
  await b.click(); await page.waitForTimeout(150);
  expect(await row.evaluate((x) => x.classList.contains('on'))).toBe(true);     /* erster Tipp hakt den Satz ab */
  await b.click(); await b.click(); await page.waitForTimeout(150);
  await expect(b).toHaveText('+3');
  await page.waitForTimeout(1500);
  let ss = await liveSets(page, BS);
  expect(ss[1]).toMatchObject({ kg: 50, reps: 8, part: 3, done: true });
  /* lang drücken setzt auf 0 */
  const bb = await b.boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up(); await page.waitForTimeout(200);
  await expect(b).toHaveText('+P');
  await page.waitForTimeout(1500);
  ss = await liveSets(page, BS);
  expect(ss[1].part).toBeUndefined();
  expect(ss[1].reps).toBe(8);
  expect(errors).toEqual([]);
});

test('Weg A am letzten Satz: dreimal +P ohne dass „Wie war’s?“ dazwischen kommt; das Blatt folgt danach', async ({ page }) => {
  const plan = mkPlan([BS], { [BS]: { warm: 0, sets: 1 } });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const rows = tl(page).locator('.focus .set'); const n = await rows.count();
  for (let k = 0; k < n - 1; k++) { await rows.nth(k).locator('[data-chk]').click(); await page.waitForTimeout(100); }
  const b = rows.nth(n - 1).locator('[data-part]');
  await b.click(); await page.waitForTimeout(300); await b.click(); await page.waitForTimeout(300); await b.click();
  await expect(b).toHaveText('+3');
  await page.waitForTimeout(3000);
  await expect(tl(page).locator('[data-fbdone]')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('Weg C: „8+3“ im Wdh-Feld = 8 Wdh und 3 Partials; Zeit-Übung ohne Partials', async ({ page }) => {
  const plan = mkPlan([BS, PL], { [BS]: { warm: 0 } });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const row = tl(page).locator('.focus .set').nth(0);
  await row.locator('[data-f="kg"]').fill('50');
  await row.locator('[data-f="reps"]').fill('8+3');
  await expect(row.locator('[data-part]')).toHaveText('+3');
  await row.locator('[data-chk]').click(); await page.waitForTimeout(1500);
  const ss = await liveSets(page, BS);
  expect(ss[0]).toMatchObject({ kg: 50, reps: 8, part: 3, done: true });
  await rootEval(page, (r) => [...r.querySelectorAll('.segs button')].find((x) => /Plank/.test(x.getAttribute('aria-label'))).click()); await page.waitForTimeout(200);
  expect((await partBtns(page)).every((x) => x === null)).toBe(true);
  expect(errors).toEqual([]);
});

test('Weg B: Plan „letzter Satz“ zeigt nach dem letzten Haken die Leiste, Hinweis in der Übung', async ({ page }) => {
  const plan = mkPlan([BS], { [BS]: { warm: 0, sets: 2, part: { auf: 'letzter', pos: 'unten', n: 'max' } } });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  expect(await rootEval(page, (r) => r.querySelector('.note.tech') ? r.querySelector('.note.tech').textContent : '')).toMatch(/Partials: letzter Satz bis Versagen, dann Partials unten \(gedehnt\)/);
  const rows = tl(page).locator('.focus .set');
  expect(await rows.nth(1).locator('[data-part]').evaluate((x) => x.classList.contains('plan'))).toBe(true);
  expect(await rows.nth(0).locator('[data-part]').evaluate((x) => x.classList.contains('plan'))).toBe(false);
  await rows.nth(0).locator('[data-f="kg"]').fill('50'); await rows.nth(0).locator('[data-f="reps"]').fill('10'); await rows.nth(0).locator('[data-chk]').click(); await page.waitForTimeout(200);
  expect(await tl(page).locator('.partq').count()).toBe(0);           /* Satz 1: keine Leiste */
  await rows.nth(1).locator('[data-f="kg"]').fill('50'); await rows.nth(1).locator('[data-f="reps"]').fill('8'); await rows.nth(1).locator('[data-chk]').click(); await page.waitForTimeout(200);
  /* „Wie war’s?“ kann sich öffnen; die Leiste steht in der Zeile */
  await expect(tl(page).locator('.partq')).toHaveCount(1);
  await tl(page).locator('.partq [data-partn="4"]').click(); await page.waitForTimeout(200);
  await expect(tl(page).locator('.partq')).toHaveCount(0);
  await expect(rows.nth(1).locator('[data-part]')).toHaveText('+4');
  await expect(tl(page).locator('[data-fbdone]')).toHaveCount(1);          /* „Wie war’s?“ kommt nach der Wahl */
  await page.waitForTimeout(1500);
  expect((await liveSets(page, BS))[1]).toMatchObject({ reps: 8, part: 4 });
  expect(errors).toEqual([]);
});

test('Myo: +P an jedem Myo-Satz (Aktivierung und alle Mini-Sätze), „8+3“ auch im Mini-Satz', async ({ page }) => {
  const plan = mkPlan([SH]);
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const f = await readFocus(page), b = await partBtns(page);
  expect(f.sets.filter((x) => x.mini).length).toBeGreaterThan(1);
  f.sets.forEach((x, i) => { if (x.tag === 'W') expect(b[i]).toBeNull(); else expect(b[i]).toBe('+P'); });
  const rows = tl(page).locator('.focus .set');
  const a0 = f.sets.findIndex((x) => x.tag !== 'W' && !x.mini), m1 = f.sets.findIndex((x) => x.mini);
  await rows.nth(a0).locator('[data-f="kg"]').fill('8'); await rows.nth(a0).locator('[data-f="reps"]').fill('15');
  await rows.nth(a0).locator('[data-part]').click(); await page.waitForTimeout(250); await rows.nth(a0).locator('[data-part]').click();
  await expect(rows.nth(a0).locator('[data-part]')).toHaveText('+2');
  await rows.nth(m1).locator('[data-f="kg"]').fill('8'); await rows.nth(m1).locator('[data-f="reps"]').fill('4+3');
  await expect(rows.nth(m1).locator('[data-part]')).toHaveText('+3');
  await rows.nth(m1).locator('[data-chk]').click(); await page.waitForTimeout(1500);
  const ss = await liveSets(page, SH);
  expect(ss[a0]).toMatchObject({ reps: 15, part: 2, done: true });
  expect(ss[m1]).toMatchObject({ reps: 4, part: 3, done: true, mini: true });
  expect(errors).toEqual([]);
});

test('Verlauf und Bestwert: „+3P“ sichtbar, ↑ Partials bei Gleichstand, Partials zählen nicht für Bestwert und Ziel', async ({ page }) => {
  const plan = mkPlan([BS], { [BS]: { warm: 0 } });
  const ss = mkSessions(plan);
  /* die letzten zwei Einheiten: gleiche Sätze, zuletzt mehr Partials; dazu ein Satz mit vielen Partials, der als Wdh gerechnet Bestwert wäre */
  const a = ss[ss.length - 2].ex.find((e) => e.name === BS), z = ss[ss.length - 1].ex.find((e) => e.name === BS);
  z.sets = a.sets.map((x) => ({ ...x, at: x.at + 86400000 * 3 }));
  a.sets[a.sets.length - 1].part = 1; z.sets[z.sets.length - 1].part = 25;
  const errors = await startTl(page, { plan, sessions: ss });
  await goTl(page);
  await page.evaluate(() => BL.nav.go('training', { sub: 'hist' })); await page.waitForTimeout(800);
  await rootEval(page, (r) => { const d = r.querySelector('[data-pd="ex"]'); if (d && !d.open) d.querySelector('summary').click(); }); await page.waitForTimeout(300);
  await rootEval(page, (r, n) => { const b = [...r.querySelectorAll('[data-hex]')].find((x) => x.dataset.hex === n); if (b) b.click(); }, BS); await page.waitForTimeout(300);
  const txt = await rootEval(page, (r) => r.getElementById('view').textContent);
  expect(txt).toContain('+25P');
  expect(txt).toContain('+1P');
  expect(txt).toContain('↑ Partials');
  expect(txt).toMatch(/Partials in den letzten 28 Tagen/);
  /* Bestwert-Chip: nur volle Wdh */
  const chip = await rootEval(page, (r) => { const c = r.querySelector('.chip.prc'); return c ? c.textContent : ''; });
  expect(chip).not.toMatch(/P/);
  expect(errors).toEqual([]);
});

test('Plan: Partials je Übung einstellen (aus, letzter Satz, Stelle, Anzahl)', async ({ page }) => {
  const plan = mkPlan([BS]);
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await goTl(page);
  await page.evaluate(() => BL.nav.go('training', { sub: 'plan' })); await page.waitForTimeout(800);
  await rootEval(page, (r) => { const d = r.querySelector('[data-pd="cat"]'); if (d && !d.open) d.open = true; });
  await tl(page).locator(`[data-catopen="${BS}"]`).click(); await page.waitForTimeout(300);
  const sel = tl(page).locator(`select[data-cpart="${BS}|auf"]`);
  await expect(sel).toHaveCount(1);
  await sel.selectOption('alle'); await page.waitForTimeout(300);
  await tl(page).locator(`select[data-cpart="${BS}|pos"]`).selectOption('oben'); await page.waitForTimeout(300);
  await tl(page).locator(`select[data-cpart="${BS}|n"]`).selectOption('3-5'); await page.waitForTimeout(2000);
  expect((await dbPlan(page)).catalog[BS].part).toEqual({ auf: 'alle', pos: 'oben', n: '3-5' });
  await tl(page).locator(`select[data-cpart="${BS}|auf"]`).selectOption(''); await page.waitForTimeout(2000);
  expect((await dbPlan(page)).catalog[BS].part).toBeUndefined();
  expect(errors).toEqual([]);
});

test('Weg D: Coach trägt Partials getrennt ein (log_set partials)', async ({ page }) => {
  const errors = await openApp(page);
  await loadFixture(page, { collections: ['config'] });
  await page.waitForFunction(() => window.BL && BL.guard);
  await grantConsent(page);
  await ask(page, [{ toolCalls: [{ name: 'log_set', input: { uebung: 'Kurzhantel Seitheben', kg: 8, wdh: 9, partials: 4 } }] }, 'Satz eingetragen.']);
  const s = await getDoc(page, 'sessions/' + today() + '-quick');
  expect(s.ex[0].sets[0]).toMatchObject({ kg: 8, reps: 9, part: 4, done: true });
  expect(errors).toEqual([]);
});

test('Paar: dreimal +P an der A-Zeile zählt 3, der Sprung zum Partner kommt erst danach; leeres Wdh-Feld löscht Partials', async ({ page }) => {
  const AR = 'Aufrechtes Rudern Kabel', BR = 'Brustmaschine eng';
  const plan = mkPlan([AR, BR], { [AR]: { warm: 0 }, [BR]: { warm: 0 } }, { supersets: [[AR, BR]] });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const b = tl(page).locator(`.focus .set[data-en="${AR}"][data-s="0"] > [data-part]`);
  await b.click(); await page.waitForTimeout(250); await b.click(); await page.waitForTimeout(250); await b.click();
  await expect(b).toHaveText('+3');
  await page.waitForTimeout(3200);
  expect((await liveSets(page, AR))[0]).toMatchObject({ part: 3, done: true });
  const ir = tl(page).locator(`.focus .set[data-en="${BR}"][data-s="0"] [data-f="reps"]`);
  await ir.fill('8+2'); await page.waitForTimeout(200); await ir.fill(''); await page.waitForTimeout(1500);
  const bs = await liveSets(page, BR);
  expect(bs[0].part).toBeUndefined();
  expect(errors).toEqual([]);
});

test('Partials in jedem Satz: abgehakter Satz zählt weiter, späterer Satz bekommt Partials ohne Haken', async ({ page }) => {
  const plan = mkPlan([BS], { [BS]: { warm: 0, sets: 3 } });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const rows = tl(page).locator('.focus .set');
  await rows.nth(0).locator('[data-chk]').click(); await page.waitForTimeout(200);
  await rows.nth(2).locator('[data-part]').click(); await page.waitForTimeout(200);     /* späterer Satz: kein Haken */
  expect(await rows.nth(2).evaluate((x) => x.classList.contains('on'))).toBe(false);
  await rows.nth(0).locator('[data-part]').click(); await page.waitForTimeout(200); await rows.nth(0).locator('[data-part]').click();   /* abgehakter Satz */
  await expect(rows.nth(0).locator('[data-part]')).toHaveText('+2');
  await expect(rows.nth(2).locator('[data-part]')).toHaveText('+1');
  await page.waitForTimeout(1500);
  const ss = await liveSets(page, BS);
  expect(ss[0]).toMatchObject({ part: 2, done: true });
  expect(ss[1].done).toBe(false);
  expect(ss[2]).toMatchObject({ part: 1, done: false });
  expect(errors).toEqual([]);
});
