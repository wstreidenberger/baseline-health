/* F114 (Kleinpatch): alte Technikzeilen ohne Quelle für die Wirkung sind gestrichen. Nur Streichungen, kein neuer fachlicher Satz.
   Alle acht Übungen bleiben bei der alten Darstellung (BL.exvis, src/data/exvis.js). Muster: exvis2.x4.spec.mjs, Test zu „Pulldown eng“. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

async function prepare(page, name, { theme = 'dark', width = 390, preview = true, lang = '' } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript((th) => { try { localStorage.setItem('bl.theme', th); } catch (e) { /* egal */ } }, theme);
  if (lang) await page.addInitScript((l) => { try { localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ } }, lang);
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && window.BL.exvis2 && window.BL.premium && window.BL.storeAdmin);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (n) => {
    const db = await BL.store();
    const snap = await db.doc('config/plan').get(); const plan = snap.data();
    plan.catalog[n] = plan.catalog[n] || { grp: 'Rücken', sets: 3, rest: 90, warm: 0, type: 'C', step: 2 };
    await db.doc('config/plan').set(plan);
    const d = new Date(); const p = (x) => String(x).padStart(2, '0');
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    await db.doc('sessions/x3-offen').set({ id: 'x3-offen', n: 99998, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
      ex: [{ grp: 'Rücken', name: n, warmup: false, sets: [{ tag: '1', kg: 10, reps: 10 }] }], t: Date.now() });
    try { localStorage.removeItem('tl-cache'); localStorage.removeItem('tl-pend'); } catch (e) { /* egal */ }
  }, name);
  await page.goto('/index.html#training');
  await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
  if (preview) await page.evaluate(() => { BL.exvis2.preview = true; });
  return errors;
}
async function openSheet(page) {
  const btn = page.locator('.focus [data-exvis]').first();
  await expect(btn).toBeVisible({ timeout: 15000 });
  await btn.click();
  const sheet = page.locator('#sheet .sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

const ACHT = ['Hip Thrust Bank', 'Dip-Maschine', 'Butterfly', 'Aufrechtes Rudern Kabel', 'Reverse Pulldown eng', 'Rudern vertikal breit', 'Rudern vertikal mittel', 'Pulldown eng'];
const ERSTE = 'Brust gegen das Polster, Schultern tief.';
const ERSTE_EN = 'Chest against the pad, shoulders down.';
/* genaue letzte Technikzeile (F114-E1 bis E3), de und en */
const LETZTE = {
  'Reverse Pulldown eng': ['Untergriff, eng: Handflächen zeigen zu dir; Ellbogen bleiben nah am Körper.', 'Underhand grip, narrow: palms face you; elbows stay close to your body.'],
  'Rudern vertikal breit': ['Breiter Griff: Ellbogen weit außen.', 'Wide grip: elbows far out.'],
  'Rudern vertikal mittel': ['Mittlerer Griff: Ellbogen seitlich.', 'Medium grip: elbows out to the sides.'],
  'Pulldown eng': ['Enger Griff.', 'Narrow grip.'],
};

for (const name of Object.keys(LETZTE)) for (const [i, lang] of ['', 'en'].entries()) test(`${name}${lang ? ', Englisch' : ''}: letzte Technikzeile genau (F114)`, async ({ page }) => {
  const errors = await prepare(page, name, { preview: false, lang });
  const sheet = await openSheet(page);
  await expect(sheet.locator('.xv2')).toHaveCount(0);
  await expect(sheet.locator('.xv[data-fallback="1"]')).toHaveCount(0);
  await expect(sheet.locator('.xv-tech li').last()).toHaveText(LETZTE[name][i]);
  expect(errors).toEqual([]);
});

for (const name of ['Rudern vertikal breit', 'Rudern vertikal mittel']) for (const [i, lang] of ['', 'en'].entries()) test(`${name}${lang ? ', Englisch' : ''}: erste Technikzeile ohne „Ellbogen nah am Körper“ (F114-E4)`, async ({ page }) => {
  const errors = await prepare(page, name, { preview: false, lang });
  const sheet = await openSheet(page);
  await expect(sheet.locator('.xv svg.xv-svg[data-tpl="row_h"]')).toBeAttached();
  await expect(sheet.locator('.xv-tech li').first()).toHaveText(i ? ERSTE_EN : ERSTE);
  expect(await sheet.locator('.xv-tech').innerText()).not.toMatch(/nah am Körper nach hinten|close to your body/);
  expect(errors).toEqual([]);
});

for (const name of ACHT) test(`${name}: keine Technikzeile mit „mehr “ oder „stärker“ (F114-E7)`, async ({ page }) => {
  const errors = await prepare(page, name, { preview: false });
  const sheet = await openSheet(page);
  await expect(sheet.locator('.xv')).toHaveCount(1);
  const n = await sheet.locator('.xv-tech li').count();
  expect(n, 'Technikzeilen vorhanden').toBeGreaterThan(0);
  const zeilen = await sheet.locator('.xv-tech li').allInnerTexts();
  for (const z of zeilen) { expect(z, name).not.toMatch(/mehr |stärker/); }
  expect(errors).toEqual([]);
});

/* F114-E5: die drei nicht sichtbaren Zeilen n (Rückfall auf die alte Darstellung zeigt keine Wirkung); Prüfung an den Daten */
test('F114-E5, F114-E9: Zeilen n von Pulldown breit, Pulldown mittel, Rudern vertikal eng und Brustmaschine eng ohne Wirkung', async ({ page }) => {
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && window.BL.exvis);
  expect(await page.evaluate(() => ['Pulldown breit', 'Pulldown mittel', 'Rudern vertikal eng', 'Brustmaschine eng'].map((n) => BL.exvis.map[n].n)))
    .toEqual(['Breiter Obergriff.', 'Mittlerer Griff.', 'Enger Griff: Ellbogen nah am Körper.', 'Enger Griff: Hände nah beieinander.']);
  /* alle vier Namen nutzen die neue Darstellung; die alte Zeile ist nur der Rückfall */
  expect(await page.evaluate(() => ['Pulldown breit', 'Pulldown mittel', 'Rudern vertikal eng', 'Brustmaschine eng'].map((n) => BL.exvis2.has(n)))).toEqual([true, true, true, true]);
});
