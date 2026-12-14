/* Tempo-Messung der ganzen App (05.12.2026): Artifact-Build, 375 px, Touch, CPU gedrosselt (BL_CPU, Standard 4 = Mittelklasse-Handy),
   großer synthetischer Datenbestand (daten-gross.mjs). Kein echter Export, keine echte Datenbank.
   Gemessen wird je Aktion: Zeit vom Auslösen bis zur letzten Bildschirmänderung (DOM, auch in Shadow-Roots), danach 400 ms Ruhe.
   Lauf: BL_GYM_DIR=test/perf BL_CHROME=/opt/pw-browsers/chromium_headless_shell npx playwright test -c playwright.gym.config.mjs
   Ergebnis: test-results/perf/<BL_PERF_NAME|lauf>.json */
import { test } from '@playwright/test';
import fs from 'node:fs';
import { tl, closeFeedback } from '../gym/gym.mjs';
import { openArtifact } from '../artifact/helpers.mjs';
import { grosseDaten, verschiebe } from './daten-gross.mjs';

const CPU = Number(process.env.BL_CPU || 4);
const RUNDEN = Number(process.env.BL_PERF_RUNDEN || 3);
const DATEN_HEUTE = '2026-11-02';   /* letzter Tag der Fixture-Daten; wird auf den echten heutigen Tag geschoben */

/* Beobachter: letzte DOM-Änderung (auch in Shadow-Roots), lange Aufgaben, Schreibzugriffe */
function beobachter() {
  const now = performance.now.bind(performance);
  const rTO = window.setTimeout.bind(window);
  const IGN = new Set(['data-enter']);
  /* Test-Attrappe der Datenbank sichert sonst nach jedem Schreiben alles in sessionStorage (kostet am echten Handy nichts) */
  const ssSet = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === '__fakeDb') return; return ssSet.call(this, k, v); };
  const pm = (window.__pm = { last: 0, lt: [], quelle: '', now, rTO, t0: now(), dcl: 0 });
  document.addEventListener('DOMContentLoaded', () => { pm.dcl = now(); });
  const cb = (recs) => {
    for (const m of recs) {
      if (m.type === 'attributes' && IGN.has(m.attributeName)) continue;
      const t = m.target && (m.target.nodeType === 1 ? m.target : m.target.parentNode);
      if (t && t.closest && t.closest('[data-tick],.rtimer,.rt,#minibar,.clock,.status-banner,.bl2-rt-t,.bl2-rt-arc,.bl2-rt,#status')) continue;
      /* nur sichtbarer Bereich zählt: Änderungen in ausgeblendeten Modulen (Hintergrund) nicht */
      const rn = t && t.getRootNode ? t.getRootNode() : null;
      if (rn && rn.host && (rn.host.hidden || rn.host.closest('[hidden]'))) { pm.bg = now(); continue; }
      pm.last = now();
      const cn = t && t.getAttribute ? (t.getAttribute('class') || '') : '';
      pm.quelle = t ? (t.nodeName + '#' + (t.id || '') + '.' + cn.slice(0, 30) + (m.type === 'attributes' ? ' @' + m.attributeName : '')) : '';
      if (pm.log) pm.log.push([Math.round(pm.last - pm.logT0), pm.quelle]);
    }
  };
  const obs = new MutationObserver(cb);
  const opt = { subtree: true, childList: true, attributes: true, characterData: true };
  const start = () => obs.observe(document, opt);
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
  const orig = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (o) { const r = orig.call(this, o); obs.observe(r, opt); return r; };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) pm.lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch (e) { /* egal */ }
}

/** Aktion im Browser ausführen und messen. code: Funktionsrumpf (async), Variablen: r(tl-Root), R(token) */
let PROF = null; /* {cdp, re, name} */
let MET = null; /* CDP-Sitzung für Performance.getMetrics */
async function metriken() { if (!MET) return null; const { metrics } = await MET.send('Performance.getMetrics'); const o = {}; for (const m of metrics) o[m.name] = m.value; return o; }
async function messe(page, code, opts) {
  const tr = process.env.BL_PERF_TRACE && PROF && PROF.next && new RegExp(process.env.BL_PERF_TRACE).test(PROF.next);
  if (tr) { const ev = []; PROF.cdp.on('Tracing.dataCollected', (d) => ev.push(...d.value)); const fertig = new Promise((r) => PROF.cdp.once('Tracing.tracingComplete', r)); await PROF.cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' }); const r = await messe2(page, code, opts); await PROF.cdp.send('Tracing.end'); await fertig; const sum = {}; for (const e of ev) if (e.ph === 'X' && e.dur) sum[e.name] = (sum[e.name] || 0) + e.dur / 1000; console.log('TRACE ' + PROF.next + ': ' + Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => k + ' ' + v.toFixed(0)).join(', ')); return r; }
  return messe2(page, code, opts);
}
async function messe2(page, code, opts) { const m0 = await metriken(); const r = await messe1(page, code, opts); const m1 = await metriken(); if (m0 && m1) { const d = (k) => Math.round((m1[k] - m0[k]) * 1000); r.skript = d('ScriptDuration'); r.layout = d('LayoutDuration'); r.stil = d('RecalcStyleDuration'); } return r; }
async function messe1(page, code, opts) { const name = PROF && PROF.next; if (PROF && name && PROF.re.test(name)) { await PROF.cdp.send('Profiler.enable'); await PROF.cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await PROF.cdp.send('Profiler.start'); const r = await messe0(page, code, opts); const { profile } = await PROF.cdp.send('Profiler.stop'); fs.mkdirSync('test-results/perf/prof', { recursive: true }); fs.writeFileSync('test-results/perf/prof/' + name.replace(/[^A-Za-z0-9]+/g, '_') + '.cpuprofile', JSON.stringify(profile)); return r; } return messe0(page, code, opts); }
async function messe0(page, code, { ruhe = 400, max = 10000 } = {}) {
  return page.evaluate(async ([c, ruhe, max]) => {
    const pm = window.__pm; const now = pm.now;
    const R = (k) => BL.nav.root(k);
    const w = window.__claudeWrites; let wT = null; const op = w.push; w.push = function (...x) { if (wT == null) wT = now(); return op.apply(this, x); };
    const t0 = now(); pm.last = t0; pm.lt = []; pm.log = []; pm.logT0 = t0;
    await (new Function('r', 'R', 'return (async()=>{' + c + '})()'))(R('tl'), R);
    const tSync = now();
    for (;;) { await new Promise((res) => pm.rTO(res, 25)); const n = now(); if (n - pm.last >= ruhe || n - t0 > max) break; }
    await new Promise((res) => requestAnimationFrame(() => res()));
    w.push = op;
    const lt = pm.lt.filter(([s]) => s >= t0 - 1).reduce((a, [, d]) => a + d, 0);
    const log = pm.log; pm.log = null; const spuren = []; let vor = -1; for (const [t, q] of log) { if (t - vor > 30 || spuren.length < 3) spuren.push(t + ' ' + q); vor = t; }
    return { spuren: spuren.slice(-12), ms: Math.round(Math.max(pm.last, tSync) - t0), sync: Math.round(tSync - t0), lang: Math.round(lt), speichern: wT == null ? null : Math.round(wT - t0), quelle: pm.quelle };
  }, [code, ruhe, max]);
}

test('Tempo ganze App', async ({ browser, baseURL }) => {
  test.setTimeout(900000);
  const daten = verschiebe(grosseDaten(), DATEN_HEUTE);
  const erg = {};
  const add = (k, v) => { (erg[k] = erg[k] || []).push(v); };
  const mm = async (k, ...a) => { if (PROF) PROF.next = k; add(k, await messe(...a)); };
  for (let runde = 0; runde < RUNDEN; runde++) {
    const ctx = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
    const page = await ctx.newPage();
    await page.addInitScript(beobachter);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' }); MET = cdp;
    if (process.env.BL_PERF_PROFIL) PROF = { cdp, re: new RegExp(process.env.BL_PERF_PROFIL) };
    const profStart = PROF && PROF.re.test('Start');
    if (profStart) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
    await page.addInitScript(() => { try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ } });
    await openArtifact(page, { seed: daten, persist: false });
    if (profStart) { await page.waitForTimeout(3000); const { profile } = await cdp.send('Profiler.stop'); fs.mkdirSync('test-results/perf/prof', { recursive: true }); fs.writeFileSync('test-results/perf/prof/Start.cpuprofile', JSON.stringify(profile)); }
    /* Start: Navigation bis letzte Änderung (ab Navigationsbeginn) */
    const start = await page.evaluate(async () => { const pm = window.__pm; for (;;) { await new Promise((r) => pm.rTO(r, 25)); if (pm.now() - pm.last >= 400) break; } return { ms: Math.round(pm.last - pm.t0), ready: Math.round(pm.dcl - pm.t0) }; });
    add('Start (bis Heute steht)', { ms: start.ms });
    add('Start: HTML geladen + Skripte', { ms: start.ready });

    const dock = await page.evaluate(() => [...document.querySelectorAll('#tabs [data-tab]')].map((b) => b.getAttribute('data-tab')));
    for (const durch of ['erstmals', 'wieder']) {
      for (const k of dock) await mm('Reiter ' + k + ' (' + durch + ')', page, `document.getElementById('tab-${k}').click();`);
    }
    for (const k of ['ziele', 'supplements', 'blutwerte', 'einstellungen', 'fotos', 'koerpermasse']) {
      await mm('Öffnen ' + k, page, `BL.nav.go('${k}');`);
    }
    /* Heute: Abschnitte aufklappen */
    await messe(page, `BL.nav.go('uebersicht');`);
    await mm('Heute: alle Abschnitte aufklappen', page, `R('ov').querySelectorAll('details').forEach((d) => { d.open = true; });`);

    /* Training */
    await mm('Training: Startseite', page, `BL.nav.go('training');`);
    await mm('Training: „Training starten“', page, `(r.querySelector('.hero-action [data-go="train"]') || r.querySelector('[data-go="train"]')).click();`);
    await mm('Training: Start (Einheit anlegen)', page, `const b = r.getElementById('b-start'); if (b) b.click();`);
    for (let i = 0; i < 25 && !(await tl(page).locator('#liveh').isVisible()); i++) {
      for (const sel of ['[data-pre-skip]', '[data-vf="skip"]', '[data-vorfrage="nein"]', '[data-vf="nein"]']) { const b = tl(page).locator(sel); if (await b.count() && await b.first().isVisible()) await b.first().click(); }
      await page.waitForTimeout(200);
    }
    for (let s = 0; s < 3; s++) {
      await mm('Satz: kg eintragen', page, `const f = r.querySelectorAll('.focus .set')[${s}].querySelector('[data-f="kg"]'); f.focus(); f.value = '42.5'; f.dispatchEvent(new Event('input', {bubbles: true, composed: true})); f.dispatchEvent(new Event('change', {bubbles: true, composed: true}));`);
      await mm('Satz: abhaken', page, `r.querySelectorAll('.focus .set')[${s}].querySelector('[data-chk]').click();`);
      const fb = await tl(page).locator('[data-fbdone]').count();
      if (fb && await tl(page).locator('[data-fbdone]').first().isVisible()) await mm('„Wie war’s?“ schließen', page, `r.querySelector('[data-fbdone]').click();`);
    }
    await closeFeedback(page);
    await mm('Training: nächste Übung', page, `const b = [...r.querySelectorAll('.segs [data-jump]')][1]; b && b.click();`);
    await mm('Training: Liste ↔ Fokus', page, `const m = r.querySelector('[data-mode]'); m && m.click();`);
    await mm('Training: zurück', page, `const m = r.querySelector('[data-mode]'); m && m.click();`);
    await mm('Reiter Heute mit offener Einheit', page, `BL.nav.go('uebersicht');`);
    await mm('Zurück ins Training', page, `BL.nav.go('training', {sub: 'train'});`);
    await cdp.detach();
    await ctx.close();
  }
  /* Median je Aktion */
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const zeilen = Object.entries(erg).map(([k, v]) => ({ aktion: k, ms: med(v.map((x) => x.ms)), max: Math.max(...v.map((x) => x.ms)), sync: v[0].sync == null ? null : med(v.map((x) => x.sync)), lang: v[0].lang == null ? null : med(v.map((x) => x.lang)), speichern: v.some((x) => x.speichern != null) ? med(v.filter((x) => x.speichern != null).map((x) => x.speichern)) : null, quelle: v[v.length - 1].quelle || '', skript: v[0].skript == null ? null : med(v.map((x) => x.skript)), layout: v[0].layout == null ? null : med(v.map((x) => x.layout)), stil: v[0].stil == null ? null : med(v.map((x) => x.stil)) }));
  fs.mkdirSync('test-results/perf', { recursive: true });
  fs.writeFileSync('test-results/perf/' + (process.env.BL_PERF_NAME || 'lauf') + '.json', JSON.stringify({ cpu: CPU, runden: RUNDEN, zeilen }, null, 1));
  if (process.env.BL_PERF_DEBUG) for (const [k, v] of Object.entries(erg)) if (v[0].spuren && v[0].ms > 150) console.log('## ' + k + '\n  ' + v[0].spuren.join('\n  '));
  for (const z of zeilen) console.log(String(z.ms).padStart(6), String(z.max).padStart(6), String(z.sync).padStart(6), String(z.lang).padStart(6), String(z.speichern).padStart(6), ' S' + String(z.skript).padStart(5), ' L' + String(z.layout).padStart(5), ' St' + String(z.stil).padStart(5), ' ', z.aktion, ' ', z.quelle.slice(0, 40));
});
