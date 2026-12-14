/* 2.41.3 (Nutzer 26.11.): Nach einem Update waren erledigte Sätze wieder offen (beim Neuladen kam eine ältere Fassung der Einheit).
   Die lokale Live-Kopie gewinnt gegen eine ältere Fassung; eine anderswo gelöschte Einheit kommt nicht zurück. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, readFocus, fillSet, goTl } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const PB = 'Pulldown breit';
test('ältere Fassung in der Datenbank: erledigte Sätze bleiben nach dem Neuladen', async ({ page }) => {
  const plan = mkPlan([PB]);
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  const alt = await page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.map((x) => x.data()).find((x) => !x.finished); });
  await fillSet(page, 0, 50, 10); await fillSet(page, 1, 50, 9);
  await page.waitForTimeout(1500);
  /* Datenbank fällt auf die alte Fassung zurück (wie heute: Einheit ohne die Sätze) */
  await page.evaluate(async (a) => { const s = await BL.store(''); await s.doc('sessions/' + a.id).set({ ...a, t: (a.t || 0) - 60000 }); localStorage.removeItem('tl-pend'); }, alt);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady());
  await goTl(page);
  const f = await readFocus(page);
  expect(f.sets.filter((x) => x.on).length).toBe(2);
  const db = await page.evaluate(async (id) => { await new Promise((r) => setTimeout(r, 1500)); const s = await BL.store(''); return (await s.doc('sessions/' + id).get()).data(); }, alt.id);
  expect(db.ex[0].sets.filter((x) => x.done).length).toBe(2);
  expect(errors).toEqual([]);
});
test('anderswo über die App gelöschte Einheit (Kopie im Papierkorb) kommt nicht zurück', async ({ page }) => {
  const plan = mkPlan([PB]);
  await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  await fillSet(page, 0, 50, 10); await page.waitForTimeout(1500);
  const id = await page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); const o = q.docs.map((x) => x.data()).find((x) => !x.finished); await s.doc('tl_papierkorb/' + o.id).set({ sid: o.id, t: Date.now(), session: o }); await s.doc('sessions/' + o.id).delete(); localStorage.removeItem('tl-pend'); return o.id; });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady());
  await goTl(page); await page.waitForTimeout(1500);
  const ex = await page.evaluate(async (i) => { const s = await BL.store(''); return (await s.doc('sessions/' + i).get()).exists; }, id);
  expect(ex).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('tl-live'))).toBeNull();
});

/* 01.12.2026 (Nutzer 28.11.: Einheit verschwand ohne sein Zutun): ohne Papierkorb-Kopie gelöscht = nicht bewusst gelöscht, die Sätze auf dem Gerät kommen zurück */
test('ohne Papierkorb gelöschte Einheit mit Sätzen wird wiederhergestellt', async ({ page }) => {
  const plan = mkPlan([PB]);
  await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  await fillSet(page, 0, 50, 10); await page.waitForTimeout(1500);
  const id = await page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); const o = q.docs.map((x) => x.data()).find((x) => !x.finished); await s.doc('sessions/' + o.id).delete(); localStorage.removeItem('tl-pend'); return o.id; });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady());
  await goTl(page);
  await expect.poll(() => page.evaluate(async (i) => { const s = await BL.store(''); const d = await s.doc('sessions/' + i).get(); return d.exists ? d.data().ex[0].sets.filter((x) => x.done).length : -1; }, id), { timeout: 8000 }).toBe(1);
});
