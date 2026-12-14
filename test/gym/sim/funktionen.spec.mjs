/* Einzelne Gym-Funktionen mit Kopie der echten Daten (03.12.2026): Myo + schwerer Satz, Drops, Partials, Rückgängig, Zusatzsatz im Zirkel,
   Neuladen mit offenem Blatt, Speicherfehler. Nach jedem Schritt Layout-Prüfung, Werte gegen die simulierte Datenbank. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openGym, beginSession, tl, reloadGym, goTl, jumpTo, openSession, readFocus, swipeLeft, closeFeedback, rootEval } from '../gym.mjs';
import { audit, live, fingerTap } from './sim.mjs';

const NOW = process.env.BL_SIM_NOW || '2026-12-04T18:00:00+01:00';
const FONT = +(process.env.BL_SIM_FONT || 1.6);
const dir = 'test-results/gym-shots/fkt'; fs.mkdirSync(dir, { recursive: true });
const shot = (page, n) => page.screenshot({ path: `${dir}/${n}.png` });
const idxOf = async (page, name) => { const s = await openSession(page); return s.ex.findIndex((e) => e.name === name); };
const exDb = async (page, name) => { await page.waitForTimeout(900); const s = await openSession(page); return s.ex.find((e) => e.name === name); };
const sets = (e) => e.sets.map((x) => [x.tag, x.done ? 1 : 0, x.kg, x.reps].concat(x.mini ? ['mini'] : [], x.schwer ? ['S'] : [], x.drops ? ['d:' + JSON.stringify(x.drops.map((d) => [d.kg, d.reps]))] : [], x.part ? ['part' + x.part] : []).join(' '));
async function auditLog(page, label, bag) { const a = await audit(page); a.forEach((x) => bag.add(label + ': ' + x)); }
const report = (name, bag, extra) => { console.log('### ' + name + '\n' + [...bag].join('\n') + (extra ? '\n' + JSON.stringify(extra, null, 1) : '')); };

async function start(page) { await page.setViewportSize({ width: 375, height: 800 }); const err = await openGym(page, { now: NOW, font: FONT }); await beginSession(page); return err; }

test('Myo an: schwerer Satz, Aktivierung, Mini-Sätze, + Mini-Satz', async ({ page }) => {
  const bag = new Set(); const err = await start(page);
  const i = await idxOf(page, 'Beinstrecker'); await jumpTo(page, i);
  const before = await readFocus(page); await shot(page, 'myo-1-vorher');
  const m = tl(page).locator('.focus [data-myo]'); await fingerTap(page, m, 'Myo'); await page.waitForTimeout(200); await shot(page, 'myo-2-frage');
  await fingerTap(page, m, 'Myo bestätigen'); await page.waitForTimeout(500); await shot(page, 'myo-3-an');
  const after = await readFocus(page); await auditLog(page, 'Myo an', bag);
  /* alles abhaken */
  for (let k = 0; k < 10; k++) { const st = await live(page); if (st.fb) { await closeFeedback(page); continue; } if (st.part) { await tl(page).locator('.focus [data-partn="0"]').click(); await page.waitForTimeout(200); continue; } if (st.open < 0) break; await fingerTap(page, tl(page).locator('.focus .set').nth(st.open).locator('[data-chk]'), 'Haken'); await page.waitForTimeout(300); }
  await closeFeedback(page);
  const add = tl(page).locator('.focus [data-addmini]'); if (await add.count()) { await fingerTap(page, add, '+ Mini'); await page.waitForTimeout(300); }
  await shot(page, 'myo-4-fertig'); await auditLog(page, 'Myo fertig', bag);
  const e = await exDb(page, 'Beinstrecker');
  report('Myo', bag, { vorher: before.sets.map((s) => [s.tag, s.kg, s.reps, s.sub]), nachher: after.sets.map((s) => [s.tag, s.kg, s.reps, s.sub]), db: sets(e), err });
  expect.soft(after.sets.some((s) => s.tag === 'S'), 'schwerer Satz nach Myo an').toBeTruthy();
  /* Plan wieder aus (Kopie), keine Auswirkung auf echte Daten */
});

test('Drops: Drop-Zeile ausfüllen, abhaken, Neuladen', async ({ page }) => {
  const bag = new Set(); const err = await start(page);
  const s = await openSession(page); const i = s.ex.findIndex((e) => e.sets.some((x) => x.drops && x.drops.length)); expect(i, 'Übung mit Drop im Plan').toBeGreaterThanOrEqual(0);
  const name = s.ex[i].name; await jumpTo(page, i); await page.waitForTimeout(300);
  const j = await rootEval(page, (r) => [...r.querySelectorAll('.focus .set')].findIndex((x) => x.querySelector('[data-d]')));
  const row = tl(page).locator('.focus .set').nth(j); await row.scrollIntoViewIfNeeded(); await shot(page, 'drop-1');
  const k = row.locator('[data-f="kg"]'); const kv = await k.getAttribute('placeholder'); await k.click(); await k.fill(kv);
  const rp = row.locator('[data-f="reps"]'); await rp.click(); await rp.fill('8');
  const d = row.locator('[data-d]').first(); const dk = d.locator('[data-df="kg"]'), dr = d.locator('[data-df="reps"]');
  const dkv = await dk.getAttribute('placeholder'); await dk.click(); await dk.fill(dkv || '11,3'); await dr.click(); await dr.fill('6');
  await shot(page, 'drop-2-ausgefuellt'); await auditLog(page, 'Drop', bag);
  console.log('Tipp', await fingerTap(page, row.locator('[data-chk]'), 'Haken Drop')); await page.waitForTimeout(900);
  for (let q = 0; q < 4; q++) { await page.waitForTimeout(500); await closeFeedback(page); }
  await shot(page, 'drop-3');
  const e1 = await exDb(page, name);
  await reloadGym(page, { font: FONT }); await goTl(page); await jumpTo(page, i); await page.waitForTimeout(300);
  const e2 = await exDb(page, name); await shot(page, 'drop-4-neuladen');
  report('Drops ' + name, bag, { zeile: j, dropPlatzhalter: dkv, db: sets(e1), dbNachNeuladen: sets(e2), err });
  expect.soft(sets(e1).some((x) => /d:\[\[\d/.test(x)), 'Drop gespeichert').toBeTruthy();
  expect.soft(sets(e2)).toEqual(sets(e1));
});

test('Partials über +P: zählen, Neuladen, Haken', async ({ page }) => {
  const bag = new Set(); const err = await start(page);
  const i = await idxOf(page, 'Pulldown eng'); await jumpTo(page, i); await page.waitForTimeout(300);
  const st = await live(page); const pi = await rootEval(page, (r) => [...r.querySelectorAll('.focus .set')].findIndex((x) => !x.classList.contains('on') && x.querySelector('[data-part]')));
  st.open = pi; const row = tl(page).locator('.focus .set').nth(pi);
  const pb = row.locator('[data-part]'); await shot(page, 'part-1');
  for (let k = 0; k < 3; k++) { const p = await fingerTap(page, pb, '+P'); if (p) bag.add(p); await page.waitForTimeout(250); }
  await page.waitForTimeout(400); await shot(page, 'part-2-drei'); await auditLog(page, '+P', bag);
  const lab = await pb.textContent();
  await page.waitForTimeout(3000); await closeFeedback(page);
  const e1 = await exDb(page, 'Pulldown eng');
  await reloadGym(page, { font: FONT }); await goTl(page); await jumpTo(page, i); await page.waitForTimeout(300);
  const e2 = await exDb(page, 'Pulldown eng'); await shot(page, 'part-3-neuladen');
  const lab2 = await tl(page).locator('.focus .set').nth(st.open).locator('[data-part]').textContent();
  report('Partials', bag, { knopf: lab, knopfNachNeuladen: lab2, db: sets(e1), db2: sets(e2), err });
  expect.soft(lab.trim()).toBe('+3'); expect.soft(lab2.trim()).toBe('+3');
  expect.soft(sets(e1).join('|')).toContain('part3');
});

test('Rückgängig: Satz löschen per Wischen, Übung überspringen', async ({ page }) => {
  const bag = new Set(); const err = await start(page);
  const i = await idxOf(page, 'Facepull'); await jumpTo(page, i); await page.waitForTimeout(300);
  const st = await live(page); const row = tl(page).locator('.focus .set').nth(st.open);
  await fingerTap(page, row.locator('[data-chk]'), 'Haken'); await page.waitForTimeout(500); await closeFeedback(page);
  const a = await exDb(page, 'Facepull'); const n0 = (await readFocus(page)).sets.length;
  await swipeLeft(page, st.open); await page.waitForTimeout(300); await shot(page, 'undo-1-gewischt'); await auditLog(page, 'gewischt', bag);
  const n1 = (await readFocus(page)).sets.length;
  const u = tl(page).locator('[data-undo]'); const hasU = await u.count();
  if (hasU) { const p = await fingerTap(page, u, 'Rückgängig'); if (p) bag.add(p); }
  await page.waitForTimeout(500); const b = await exDb(page, 'Facepull'); const n2 = (await readFocus(page)).sets.length; await shot(page, 'undo-2-zurueck');
  /* Überspringen + Rückgängig */
  const sk = tl(page).locator('.focus [data-skip]'); if (await sk.count()) { await fingerTap(page, sk, 'Skip'); await page.waitForTimeout(400); await shot(page, 'undo-3-skip'); await auditLog(page, 'skip', bag); const u2 = tl(page).locator('[data-undo]'); if (await u2.count()) await fingerTap(page, u2, 'Rückgängig Skip'); await page.waitForTimeout(500); }
  const c = await exDb(page, 'Facepull'); const fl = await live(page);
  report('Rückgängig', bag, { zeilen: [n0, n1, n2], undoKnopf: hasU, vorher: sets(a), nachUndo: sets(b), nachSkipUndo: sets(c), skipped: c.skipped, title: fl.title, err });
  expect.soft(sets(b)).toEqual(sets(a)); expect.soft(n2).toBe(n0); expect.soft(!!c.skipped).toBe(false);
});

test('Zirkel: Zusatzsatz wählen (einzeln und ganze Runde), Reihenfolge, Neuladen', async ({ page }) => {
  const bag = new Set(); const err = await start(page);
  const s = await openSession(page); const i = s.ex.findIndex((e) => e.zk && e.zk.split('|').length >= 3); test.skip(i < 0, 'kein 3er-Zirkel');
  await jumpTo(page, i); await page.waitForTimeout(300);
  /* ganzen Zirkel abhaken */
  for (let k = 0; k < 60; k++) { await page.waitForTimeout(150); const st = await live(page); if (st.fb) { await closeFeedback(page); continue; } if (st.part) { await tl(page).locator('.focus [data-partn="0"]').click(); continue; } const c = st.cur >= 0 ? st.cur : st.open; if (c < 0) break; await fingerTap(page, tl(page).locator('.focus .set').nth(c).locator('[data-chk]'), 'Haken'); await page.waitForTimeout(350); }
  for (let q = 0; q < 6; q++) { await page.waitForTimeout(700); await closeFeedback(page); }
  await page.waitForTimeout(900); console.log('DB nach Zirkel', JSON.stringify((await openSession(page)).ex.filter((e) => e.zk === s.ex[i].zk).map((e) => [e.name, sets(e)])));
  const zk = tl(page).locator('.focus [data-zkadd]'); expect(await zk.count(), 'Knopf Zusatzsatz').toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo(0, 1e6)); await page.waitForTimeout(300);
  const zr = await rootEval(page, (r) => { const b = r.querySelector('.focus [data-zkadd]').getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), bar: Math.round(r.getElementById('bar').getBoundingClientRect().top), y: scrollY, max: document.scrollingElement.scrollHeight - innerHeight }; });
  console.log('Zusatzsatz-Knopf ganz unten', JSON.stringify(zr)); await shot(page, 'zk-0-ganz-unten');
  console.log('Tipp', await fingerTap(page, zk, 'Zusatzsatz')); await page.waitForTimeout(400); await shot(page, 'zk-1-blatt'); await auditLog(page, 'Zusatzsatz-Blatt', bag);
  const opts = await rootEval(page, (r) => [...r.querySelectorAll('[data-zka]')].map((b) => [b.dataset.zka, b.textContent.trim()])); console.log('Zusatz-Optionen', JSON.stringify(opts));
  /* zweite Übung: + Satz */
  const k2 = opts.filter((o) => /\|set$/.test(o[0]) && !/^all/.test(o[0]))[1];
  await fingerTap(page, tl(page).locator(`[data-zka="${k2[0]}"]`), 'zka'); await page.waitForTimeout(500); await shot(page, 'zk-2-neu'); await auditLog(page, 'nach Zusatzsatz', bag);
  const st = await live(page); const f = await readFocus(page);
  const zdb0 = (await openSession(page)).ex.filter((e) => e.zk === s.ex[i].zk).map((e) => [e.name, sets(e)]);
  console.log('Tipp Haken Zusatz', st.cur, st.open, await fingerTap(page, tl(page).locator('.focus .set').nth(st.cur >= 0 ? st.cur : st.open).locator('[data-chk]'), 'Haken Zusatz')); await page.waitForTimeout(900);
  const zdb1 = (await openSession(page)).ex.filter((e) => e.zk === s.ex[i].zk).map((e) => [e.name, sets(e)]);
  console.log('DB vor/nach Haken', JSON.stringify(zdb0), JSON.stringify(zdb1)); await shot(page, 'zk-2b-haken');
  for (let q = 0; q < 4; q++) { await page.waitForTimeout(700); await closeFeedback(page); }
  /* ganze Runde */
  await fingerTap(page, tl(page).locator('.focus [data-zkadd]'), 'Zusatzsatz 2'); await page.waitForTimeout(300);
  await fingerTap(page, tl(page).locator('[data-zka="all|set"]'), 'Ganze Runde'); await page.waitForTimeout(500); await shot(page, 'zk-3-runde'); await auditLog(page, 'ganze Runde', bag);
  const st3 = await live(page); const f3 = await readFocus(page);
  await reloadGym(page, { font: FONT }); await goTl(page); await jumpTo(page, i); await page.waitForTimeout(300);
  const st4 = await live(page); const f4 = await readFocus(page); await shot(page, 'zk-4-neuladen');
  const s2 = await openSession(page); const zkEx = s2.ex.filter((e) => e.zk === s.ex[i].zk);
  report('Zirkel-Zusatz', bag, { optionen: opts, gewaehlt: k2, nachWahl: { cur: st.cur, title: st.title, sets: f.sets.map((x) => [x.tag, x.on]) }, runde: { cur: st3.cur, title: st3.title, n: f3.sets.length }, neuladen: { cur: st4.cur, title: st4.title, n: f4.sets.length }, db: zkEx.map((e) => [e.name, sets(e)]), err });
  expect.soft(f4.sets.length).toBe(f3.sets.length); expect.soft(st4.cur).toBe(st3.cur);
});

test('Neuladen mit offenem Wie-war’s und mitten in Satzfolge', async ({ page }) => {
  const bag = new Set(); const err = await start(page);
  const s = await openSession(page); const i = s.ex.findIndex((e) => e.zk && e.zk.split('|').length === 2);
  await jumpTo(page, i); await page.waitForTimeout(300);
  /* 3 Haken in der Satzfolge, dann neu laden */
  for (let k = 0; k < 3; k++) { const st = await live(page); if (st.fb) { await closeFeedback(page); continue; } const c = st.cur >= 0 ? st.cur : st.open; await fingerTap(page, tl(page).locator('.focus .set').nth(c).locator('[data-chk]'), 'Haken'); await page.waitForTimeout(350); }
  const a = await live(page); const fa = await readFocus(page);
  await reloadGym(page, { font: FONT }); await goTl(page); await page.waitForTimeout(400);
  const b = await live(page); const fb = await readFocus(page); await shot(page, 'reload-1-satzfolge'); await auditLog(page, 'nach Neuladen', bag);
  report('Neuladen Satzfolge', bag, { vorher: { title: a.title, cur: a.cur, sets: fa.sets.map((x) => [x.tag, x.on]) }, nachher: { title: b.title, cur: b.cur, sets: fb.sets.map((x) => [x.tag, x.on]) }, err });
  expect.soft(b.title).toBe(a.title); expect.soft(b.cur).toBe(a.cur);
});

test('Speicherfehler: Sätze bei hängender Verbindung, danach wieder Netz', async ({ page }) => {
  const bag = new Set(); const err = await start(page);
  const i = await idxOf(page, 'Beinbeuger liegend'); await jumpTo(page, i); await page.waitForTimeout(300);
  await page.evaluate(() => { window.__dbHang = true; });
  for (let k = 0; k < 3; k++) { const st = await live(page); if (st.fb) { await closeFeedback(page); continue; } if (st.part) { await tl(page).locator('.focus [data-partn="0"]').click(); continue; } if (st.open < 0) break; await fingerTap(page, tl(page).locator('.focus .set').nth(st.open).locator('[data-chk]'), 'Haken'); await page.waitForTimeout(400); }
  await page.clock.runFor(15000); await page.waitForTimeout(500);
  const status1 = await rootEval(page, (r) => { const e = r.getElementById('status'); return e ? e.textContent.trim() : null; });
  await shot(page, 'netz-1-haengt'); await auditLog(page, 'hängt', bag);
  await page.evaluate(() => { window.__dbHang = false; });
  for (let k = 0; k < 8; k++) { await page.clock.runFor(5000); await page.waitForTimeout(300); console.log('nach', (k + 1) * 5, 's', await rootEval(page, (r) => r.getElementById('status').textContent.trim()), JSON.stringify(await page.evaluate(() => [window.__claudeStats, window.__claudeWrites.length]))); }
  const status2 = await rootEval(page, (r) => { const e = r.getElementById('status'); return e ? e.textContent.trim() : null; });
  /* hängende Aufrufe belegen im Simulator dauerhaft Plätze: App neu öffnen wie am Handy (neue Verbindung) */
  await reloadGym(page, { font: FONT }); await goTl(page); await page.waitForTimeout(2500);
  const status3 = await rootEval(page, (r) => r.getElementById('status').textContent.trim()); console.log('nach Neuöffnen', status3);
  await shot(page, 'netz-2-wieder');
  const e = await exDb(page, 'Beinbeuger liegend'); const f = await readFocus(page);
  report('Speicherfehler', bag, { status1, status2, ui: f.sets.map((x) => [x.tag, x.on]), db: sets(e), err });
  expect.soft(e.sets.filter((x) => x.done).length).toBe(f.sets.filter((x) => x.on).length);
});
