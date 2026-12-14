/* Ganze Einheit wie im Gym (03.12.2026): alle Übungen, alle Sätze, Wie-war's, Partials, Neuladen zwischendurch; Layout-Prüfung nach jedem Schritt,
   am Ende Abgleich der eingetragenen Werte mit der (simulierten) Datenbank. Läuft nur mit BL_REAL_EXPORT sinnvoll. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openGym, beginSession, tl, reloadGym, goTl, jumpTo, finishSession, dbSessions, openSession } from '../gym.mjs';
import { audit, live, fingerTap } from './sim.mjs';
import { hangWatch } from './hang.mjs';

const NOW = process.env.BL_SIM_NOW || '2026-12-04T18:00:00+01:00';
const VAR = [
  { id: 'a-375-f16', w: 375, font: 1.6, reload: 0, seed: 1 },
  { id: 'b-360-f20-neuladen', w: 360, font: 2.0, reload: 0.15, seed: 2 },
  { id: 'c-412-f10', w: 412, font: 1.0, reload: 0, seed: 3 },
  { id: 'd-375-f16-neuladen', w: 375, font: 1.6, reload: 0.25, seed: 4 },
  { id: 'e-360-f20', w: 360, font: 2.0, reload: 0, seed: 2 },
  { id: 'f-375-f20-neuladen', w: 375, font: 2.0, reload: 0.15, seed: 2 }
];
const only = process.env.BL_SIM_VAR;

for (const v of VAR.filter((x) => !only || only.split(',').includes(x.id))) test('Ganze Einheit ' + v.id, async ({ page }) => {
  test.setTimeout(600000);
  let rnd = v.seed * 9301 + 49297; const R = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
  await page.setViewportSize({ width: v.w, height: 800 });
  const errors = await openGym(page, { now: NOW, font: v.font });
  await beginSession(page);
  if (process.env.BL_SIM_DEBUG) { page.on('framenavigated', (f) => console.log('  NAV', f.url().slice(0, 120))); page.on('dialog', (d) => console.log('  DIALOG', d.type(), d.message())); page.on('popup', (p) => console.log('  POPUP', p.url())); }
  const getStack = process.env.BL_SIM_STACK ? await hangWatch(page) : null;
  if (getStack) setTimeout(async () => { console.log('STACK', JSON.stringify(await getStack().catch((e) => String(e)), null, 1)); }, 120000);
  const dir = 'test-results/gym-shots/sim-' + v.id; fs.mkdirSync(dir, { recursive: true });
  const found = new Map(); const note = (k, ctx) => { if (!found.has(k)) found.set(k, ctx); };
  const done = []; let lastTitle = null, shotN = 0, reloads = 0, lastSig = '', same = 0;
  for (let step = 0; step < 260; step++) {
    const st = await live(page);
    const sig = JSON.stringify([st.title, st.cur, st.open, st.part, st.fb]); if (sig === lastSig) { if (++same >= 8) { note('Hängt fest (8× gleicher Zustand)', sig); await page.screenshot({ path: `${dir}/haengt.png` }); break; } } else { same = 0; lastSig = sig; }
    if (process.env.BL_SIM_DEBUG) console.log('step', step, sig);
    for (const a of await audit(page)) note(a, st.title);
    if (st.title !== lastTitle) { lastTitle = st.title; await page.screenshot({ path: `${dir}/${String(++shotN).padStart(2, '0')}-${(st.title || 'x').replace(/[^\wäöüÄÖÜß]+/g, '_').slice(0, 30)}.png` }); }
    if (st.fb) {
      await page.screenshot({ path: `${dir}/${String(shotN).padStart(2, '0')}-fb.png` });
      const rir = tl(page).locator('[data-rir="' + Math.floor(R() * 4) + '"]'); if (await rir.count()) { const p = await fingerTap(page, rir.first(), 'Wie war’s RIR'); if (p) note(p, st.title); }
      const b = tl(page).locator('[data-fbdone]').first(); const p = await fingerTap(page, b, 'Wie war’s Fertig'); if (p) note(p, st.title);
      await page.waitForTimeout(250); continue;
    }
    if (st.part) {
      await page.screenshot({ path: `${dir}/${String(shotN).padStart(2, '0')}-partials.png` });
      const n = R() < 0.6 ? 0 : 1 + Math.floor(R() * 4); if (process.env.BL_SIM_DEBUG) console.log('  Partials', n);
      const p = await fingerTap(page, tl(page).locator('.focus [data-partn="' + n + '"]').first(), 'Partials ' + n); if (p) note(p, st.title);
      await page.waitForTimeout(300); continue;
    }
    const i = st.cur >= 0 ? st.cur : st.open;
    if (i >= 0) {
      const row = tl(page).locator('.focus .set').nth(i);
      const kgF = row.locator('[data-f="kg"]'), rpF = row.locator('[data-f="reps"]');
      const kg = (await kgF.count()) ? await kgF.evaluate((e) => e.value || e.placeholder) : null;
      let reps = (await rpF.count()) ? await rpF.evaluate((e) => e.value || e.placeholder) : null;
      if (reps && R() < 0.35) { reps = String(Math.max(1, +reps + Math.floor(R() * 5) - 2)); const okc = await rpF.click({ timeout: 4000 }).then(() => true, () => false);
        if (!okc) { note('Wdh-Feld nicht antippbar (verdeckt)', st.title + ' Zeile ' + i); await page.screenshot({ path: `${dir}/verdeckt-${step}.png` }); const info = await rpF.evaluate((e) => { const b = e.getBoundingClientRect(); const h = e.getRootNode().elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { top: Math.round(b.top), bottom: Math.round(b.bottom), y: scrollY, max: document.scrollingElement.scrollHeight - innerHeight, hit: h && (h.id || h.className) }; }); console.log('verdeckt', JSON.stringify(info)); }
        else await rpF.fill(reps); }
      const tag = await row.locator('[data-tag]').first().textContent().catch(() => '?');
      if (process.env.BL_SIM_DEBUG) console.log('  Haken', i, tag, kg, reps);
      if (process.env.BL_SIM_SHOT) await page.screenshot({ path: `${dir}/vor-tipp.png`, timeout: 5000 }).catch(() => {});
      const p = await fingerTap(page, row.locator('[data-chk]').first(), 'Haken ' + (st.title || '') + ' ' + tag); if (p) note(p, st.title); if (p && process.env.BL_SIM_DEBUG) console.log('  TIPP', p);
      await page.waitForTimeout(350);
      const on = await row.evaluate((e) => e.classList.contains('on')).catch(() => null);
      if (on === false && !(await live(page)).part) note('Haken ohne Wirkung', st.title + ' ' + tag);
      done.push({ ex: (st.title || '').trim(), tag: (tag || '').trim(), kg: kg === '' ? null : kg, reps });
      if (v.reload && R() < v.reload) { reloads++; if (process.env.BL_SIM_DEBUG) console.log('  Neuladen'); await reloadGym(page, { font: v.font }); await goTl(page); }
      continue;
    }
    /* Übung fertig: nächste offene Übung aus der Datenbank */
    await page.waitForTimeout(600);
    const s = await openSession(page);
    const nx = s ? s.ex.findIndex((e) => !e.skipped && e.sets.some((x) => !x.done)) : -1;
    if (nx < 0) break;
    await jumpTo(page, nx); await page.waitForTimeout(300);
    const st2 = await live(page); if (st2.open < 0 && st2.cur < 0) { note('Sprung zu offener Übung zeigt keine offenen Sätze', String(nx) + ' ' + s.ex[nx].name); break; }
  }
  await page.screenshot({ path: `${dir}/99-ende.png` });
  /* Abgleich mit der Datenbank vor dem Beenden */
  await page.waitForTimeout(1500);
  const s = await openSession(page);
  const miss = [];
  const dbDone = s ? s.ex.flatMap((e) => e.sets.filter((x) => x.done).map((x) => ({ ex: e.name, kg: x.kg, reps: x.reps, tag: x.tag }))) : [];
  const openLeft = s ? s.ex.filter((e) => !e.skipped && e.sets.some((x) => !x.done)).map((e) => e.name) : ['keine offene Einheit'];
  await finishSession(page);
  const fin = (await dbSessions(page))[0];
  console.log(JSON.stringify({ var: v.id, steps: done.length, reloads, dbDone: dbDone.length, openLeft, finished: fin && fin.finished, fehler: errors, befunde: [...found.entries()] }, null, 1));
  fs.writeFileSync(`${dir}/befunde.json`, JSON.stringify({ found: [...found.entries()], done, dbDone, openLeft, errors }, null, 1));
  expect.soft(errors, 'Konsolenfehler').toEqual([]);
  expect.soft(openLeft, 'offene Sätze nach Durchlauf').toEqual([]);
  expect.soft(dbDone.length, 'DB-Sätze vs. abgehakt').toBe(done.length);
  expect.soft(fin && fin.finished, 'Einheit beendet').toBeTruthy();
});
