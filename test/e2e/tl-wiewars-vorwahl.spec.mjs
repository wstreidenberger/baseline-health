/* 2.42.0: Blatt „Wie war’s?“ mit Vorwahl (Energie wie die Übung davor, Gelenke ok) und Selbstschließen, wenn alle drei Fragen beantwortet sind.
   Nutzer beantwortet das Blatt nach jeder Übung (14× je Einheit); die Energie bleibt fast immer gleich, Gelenke fast immer ok. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, tl, readFocus, rootEval } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const A = 'Pulldown breit', B = 'Beinstrecker';
/* alle Sätze der angezeigten Übung abhaken, ohne das Blatt zu schließen */
async function alleSaetze(page) {
  const n = (await readFocus(page)).sets.length;
  for (let i = 0; i < n; i++) {
    const row = tl(page).locator('.focus .set').nth(i);
    if (await row.evaluate((r) => r.classList.contains('on'))) continue;
    await row.locator('[data-f="kg"]').fill('40'); await row.locator('[data-f="reps"]').fill('10');
    await row.locator('[data-chk]').click(); await page.waitForTimeout(120);
  }
}
const offen = (page) => tl(page).locator('[data-fbdone]').count();
const ex = (page, name) => page.evaluate(async (nm) => { await new Promise((r) => setTimeout(r, 900)); const s = await BL.store(''); const q = await s.collection('sessions').get(); const o = q.docs.map((x) => x.data()).find((x) => !x.finished); return o.ex.find((e) => e.name === nm); }, name);

test('erste Übung: drei Antworten schließen das Blatt von selbst; zweite Übung: Vorwahl, ein Tipp auf RIR genügt', async ({ page }) => {
  const plan = mkPlan([A, B]);
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const erste = (await readFocus(page)).name;
  await alleSaetze(page);
  expect(await offen(page)).toBe(1);
  /* keine Vorwahl in der ersten Übung */
  expect(await rootEval(page, (r) => r.querySelectorAll('[data-energy][aria-pressed="true"],[data-joint][aria-pressed="true"]').length)).toBe(0);
  await tl(page).locator('[data-rir="1"]').click();
  await page.waitForTimeout(1200);
  expect(await offen(page), 'nur RIR: bleibt offen').toBe(1);
  await tl(page).locator('[data-energy="2"]').click(); await tl(page).locator('[data-joint="0"]').click();
  await page.waitForTimeout(1300);
  expect(await offen(page), 'alle drei: schließt').toBe(0);
  const zweite = (await readFocus(page)).name;
  expect(zweite).not.toBe(erste);
  const e1 = await ex(page, erste);
  expect([e1.rir, e1.energy, e1.joint, e1.jointSet]).toEqual([1, 2, 0, true]);

  await alleSaetze(page);
  expect(await offen(page)).toBe(1);
  expect(await rootEval(page, (r) => [r.querySelector('[data-energy="2"]').getAttribute('aria-pressed'), r.querySelector('[data-joint="0"]').getAttribute('aria-pressed')])).toEqual(['true', 'true']);
  /* Vorwahl wird erst mit der eigenen Antwort gespeichert */
  const vor = await ex(page, zweite);
  expect(vor.energy == null && vor.jointSet !== true).toBe(true);
  await tl(page).locator('[data-rir="2"]').click();
  await page.waitForTimeout(1300);
  expect(await offen(page)).toBe(0);
  const e2 = await ex(page, zweite);
  expect([e2.rir, e2.energy, e2.joint, e2.jointSet]).toEqual([2, 2, 0, true]);
  expect(errors).toEqual([]);
});

test('Vorwahl ändern: Tipp auf eine andere Energie gilt, Notiz verhindert das Selbstschließen', async ({ page }) => {
  const plan = mkPlan([A, B]);
  await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const erste = (await readFocus(page)).name;
  await alleSaetze(page);
  await tl(page).locator('[data-energy="3"]').click(); await tl(page).locator('[data-joint="0"]').click(); await tl(page).locator('[data-rir="0"]').click();
  await page.waitForTimeout(1300);
  expect(await offen(page)).toBe(0);
  const zweite = (await readFocus(page)).name;
  await alleSaetze(page);
  await tl(page).locator('[data-exnext]').last().fill('Sitz höher');
  await tl(page).locator('[data-energy="1"]').click(); await tl(page).locator('[data-rir="1"]').click();
  await page.waitForTimeout(1300);
  expect(await offen(page), 'Notiz: bleibt offen').toBe(1);
  await tl(page).locator('[data-fbdone]').click();
  const e2 = await ex(page, zweite);
  expect([e2.rir, e2.energy, e2.joint, e2.jointSet]).toEqual([1, 1, 0, true]);
  expect((await ex(page, erste)).energy).toBe(3);
});

test('Tester-Befund HG-01: nach RIR ein Tipp auf die vorgewählte Energie/Gelenke bestätigt sie (kein Abwählen) und das Blatt schließt', async ({ page }) => {
  const plan = mkPlan([A, B]);
  await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  await alleSaetze(page);
  await tl(page).locator('[data-rir="1"]').click(); await tl(page).locator('[data-energy="2"]').click(); await tl(page).locator('[data-joint="0"]').click();
  await page.waitForTimeout(1300);
  const zweite = (await readFocus(page)).name;
  await alleSaetze(page);
  await tl(page).locator('[data-rir="2"]').click(); await tl(page).locator('[data-joint="0"]').click(); await tl(page).locator('[data-energy="2"]').click();
  expect(await rootEval(page, (r) => [r.querySelector('[data-energy="2"]').getAttribute('aria-pressed'), r.querySelector('[data-joint="0"]').getAttribute('aria-pressed')])).toEqual(['true', 'true']);
  await page.waitForTimeout(1300);
  expect(await offen(page)).toBe(0);
  const e2 = await ex(page, zweite);
  expect([e2.rir, e2.energy, e2.joint, e2.jointSet]).toEqual([2, 2, 0, true]);
});
