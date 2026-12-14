/* 2.43.3 (Nutzer 03.12.): Im Zirkel beim zusätzlichen Satz wählen, was genau gemacht wird. Synthetische Daten. */
import { test, expect } from '@playwright/test';
import { startTl, beginSession, rootEval, dbSessions } from '../helpers/tl-seed.mjs';
import { mkPlan, mkSessions } from '../helpers/tl-seed-daten.mjs';

const FP = 'Facepull', AR = 'Aufrechtes Rudern Kabel', BR = 'Brustmaschine eng', CS = 'Bizeps Curl Kabel', TS = 'Trizeps Pushdown Seil';
const cnt = (page) => page.evaluate(async () => { await new Promise((r) => setTimeout(r, 900)); const s = await BL.store(''); const q = await s.collection('sessions').get();
  const d = q.docs.map((x) => x.data()).filter((x) => !x.finished)[0]; const o = {}; d.ex.forEach((e) => { o[e.name] = { w: e.sets.filter((z) => z.tag === 'W').length, k: e.sets.filter((z) => z.tag !== 'W').length }; }); return o; });
const sheetBtn = (page, sel) => page.evaluate((s) => { const b = document.querySelector('#sheet ' + s) || BL.nav.root('tl').querySelector('#sheet ' + s); b.click(); }, sel);

test('Zirkel: „+ Zusätzlicher Satz …“ fragt Übung und Satzart; ganze Runde gibt jeder Übung einen Satz', async ({ page }) => {
  const plan = mkPlan([FP, AR, BR], { [FP]: { warm: 0 }, [AR]: { warm: 0 }, [BR]: { warm: 0 } }, { zirkel: [{ ex: [BR, FP, AR], pause: false }] });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  expect(await rootEval(page, (r) => r.querySelectorAll('.focus [data-addset]').length)).toBe(0);
  expect(await rootEval(page, (r) => r.querySelectorAll('.focus [data-zkadd]').length)).toBe(1);
  const vor = await cnt(page);
  await rootEval(page, (r) => r.querySelector('[data-zkadd]').click()); await page.waitForTimeout(200);
  const opts = await rootEval(page, (r) => [...(r.querySelector('#sheet') || document).querySelectorAll('#sheet [data-zka]')].map((b) => b.dataset.zka));
  expect(opts.length).toBe(3 * 2 + 1);                                   /* je Übung Satz + Aufwärmsatz, dazu ganze Runde */
  /* Satz für die dritte Übung (nicht die aktuelle) */
  const k3 = opts.find((v) => v.endsWith('|set') && !v.startsWith('all') && v !== opts[0] && v !== opts[2]);
  await rootEval(page, (r, v) => (r.querySelector('#sheet') || document.querySelector('#sheet')).querySelector('[data-zka="' + v + '"]').click(), k3); await page.waitForTimeout(200);
  let n = await cnt(page);
  expect(n[AR].k).toBe(vor[AR].k + 1); expect(n[BR].k).toBe(vor[BR].k); expect(n[FP].k).toBe(vor[FP].k);
  /* ganze Runde */
  await rootEval(page, (r) => r.querySelector('[data-zkadd]').click()); await page.waitForTimeout(200);
  await rootEval(page, (r) => (r.querySelector('#sheet') || document.querySelector('#sheet')).querySelector('[data-zka="all|set"]').click()); await page.waitForTimeout(200);
  n = await cnt(page);
  expect([n[AR].k, n[BR].k, n[FP].k]).toEqual([vor[AR].k + 2, vor[BR].k + 1, vor[FP].k + 1]);
  expect(errors).toEqual([]);
});

test('Satzfolge: kein Aufwärmsatz im Auswahlblatt, Zusatzsatz hängt am Ende der Liste', async ({ page }) => {
  const plan = mkPlan([CS, TS], {}, { zirkel: [{ ex: [CS, TS], seq: [{ n: CS, p: 15 }, { n: TS, p: 15 }, { n: CS, p: 15 }, { n: TS, p: 90 }] }] });
  const errors = await startTl(page, { plan, sessions: mkSessions(plan) });
  await beginSession(page);
  await rootEval(page, (r) => r.querySelector('[data-zkadd]').click()); await page.waitForTimeout(200);
  const opts = await rootEval(page, (r) => [...(r.querySelector('#sheet') || document.querySelector('#sheet')).querySelectorAll('[data-zka]')].map((b) => b.dataset.zka));
  expect(opts.some((v) => v.endsWith('|warm'))).toBe(false);
  const ts = opts.find((v) => v !== 'all|set' && v.endsWith('|set') && v !== opts[0]);
  await rootEval(page, (r, v) => (r.querySelector('#sheet') || document.querySelector('#sheet')).querySelector('[data-zka="' + v + '"]').click(), ts); await page.waitForTimeout(300);
  const liste = await rootEval(page, (r) => [...r.querySelectorAll('.zqh')].map((x) => x.textContent));
  expect(liste.length).toBe(5);
  expect(liste[4]).toMatch(/^5\. .*Trizeps.*Satz 3/);
  expect(errors).toEqual([]);
});
