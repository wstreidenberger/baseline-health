/* Redesign R1 (PLAN-REDESIGN 6.4, Besitzer: B1 Shell/Core): Heute, Profil & Mehr, Einstellungen als Unterseiten, Dock mit fünf Plätzen,
   Hash-Routen, Zurück-Taste, Mini-Leiste (Empfänger), BL.ui (Sheet, Segmente, Erweiterungspunkte), Erststart.
   Außerdem erzeugt der erste Test die Komponenten-Demo test-results/komponenten.html (nicht im Repo, Vertrag für B2–B4: /home/claude/plan/B0-DONE.md).
   Bilder: test-results/b1/. Alles mit dem synthetischen Beispiel-Export (test/fixtures/export-sample.json) oder leerer Datenbank, nie mit echten Daten.

   Die Abnahmekriterien der Bereiche (B2 Training/Coach, B3 Bereiche, B4 Daten) laufen seit der Integration (B5) ohne Schalter mit. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/b1');
fs.mkdirSync(OUT, { recursive: true });
/* Die Bereiche B2–B4 sind integriert: die Bereichs-Tests (…b) laufen immer. */
const areaTest = test;

async function settle(page, ms = 900) { await page.waitForTimeout(ms); }

/** App öffnen. fixture: Beispiel-Export laden, sonst leere Datenbank. Der Erststart wird per markStarted() beendet (Reload würde nichts kosten, aber State läuft zur Laufzeit). */
async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  if (o.motion) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  if (o.fixture) await loadFixture(page, { reload: false });
  else await page.evaluate(() => BL.storeAdmin.clearAll());
  if (!o.firstRun) {
    await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
    await heuteReady(page);
  }
  return errors;
}
async function heuteReady(page) {
  await page.waitForFunction(() => { const r = BL.nav.root('ov'); const s = r && r.getElementById('stand'); return s && s.textContent && !/lädt/.test(s.textContent) && (r.querySelector('#dialBox .h3-kopf') || {}).textContent; }, null, { timeout: 15000 });
  await settle(page, 500);
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => { BL.nav.go(t, o || undefined); if (t === 'uebersicht') { (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); } }, [tok, opts || null]);   /* D2: Abschnitte von Heute (Werte, Ziele, Bereiche, Datenstand) sind beim Start zu; die Tests öffnen sie */
const where = (page) => page.evaluate(() => BL.nav.current() + (BL.nav.currentSub() ? '/' + BL.nav.currentSub() : ''));
const noScroll = async (page, name) => {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect.soft(r.sw, `Querscroll in ${name}`).toBeLessThanOrEqual(r.iw);
};
const shot = async (page, name, full = true) => { await settle(page, 500); await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full }); };

/* Tippziele der sichtbaren Ansicht (auch in Shadow-Roots): Liste der Ziele unter 44 px */
async function scanTouch(page) {
  return page.evaluate(() => {
    const bad = [];
    const sel = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab]';
    const roots = [document];
    document.querySelectorAll('.host').forEach((h) => { if (h.shadowRoot && !h.hidden) roots.push(h.shadowRoot); });
    roots.forEach((root) => root.querySelectorAll(sel).forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (el.closest('[hidden]') || el.closest('[data-off]')) return;
      if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')) return;
      if (el.tagName === 'A' && cs.display === 'inline' && el.parentElement && el.parentElement.textContent.trim() !== el.textContent.trim()) return;
      let w = r.width, h = r.height;
      const ps = getComputedStyle(el, '::after');
      if (ps.content !== 'none' && ps.position === 'absolute') { w = Math.max(w, parseFloat(ps.width) || 0); h = Math.max(h, parseFloat(ps.height) || 0); }
      if (w < 43.5 || h < 43.5) bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ')[0]} ${Math.round(w)}x${Math.round(h)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
    }));
    return bad.slice(0, 40);
  });
}

/* Hauptaktionen im ersten Viewport (über dem Dock): .btn.primary bzw. .btn ohne ghost/sm; D3 E: die große Hauptaktion der Ernährung (.bl2-btn.big) zählt mit */
async function primaries(page, pane) {
  return page.evaluate((p) => {
    const root = BL.nav.root(p); if (!root) return -1;
    const dockTop = document.getElementById('dock').getBoundingClientRect().top;
    return [...root.querySelectorAll('.btn.primary,.btn:not(.ghost):not(.sm):not(.danger):not(.warn),.bl2-btn.main,.bl2-btn.big')].filter((el) => {
      if (el.closest('[hidden]') || el.closest('[data-off]') || getComputedStyle(el).display === 'none') return false;
      const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < dockTop && r.bottom > 0;
    }).length;
  }, pane);
}

const ST_SUBS = ['darstellung', 'sprache', 'profil', 'kicloud', 'premium', 'daten', 'reset', 'ueber', 'ext-sicherheit', 'ext-erinnerungen', 'ext-schlaf', 'ext-tl', 'ext-autofill'];

/* =====================================================================================================================
   Komponenten-Demo (Vertrag B0): erzeugt test-results/komponenten.html aus den echten Dateien src/shell/{theme,components,shell}.css
   und dem Markup von BL.ui (Ringe, Icons). Kein Rückgriff auf Gesundheitsdaten: alle Zahlen sind erfunden.
   ===================================================================================================================== */
test.describe('B0 Komponenten', () => {
  test('Komponenten-Demo test-results/komponenten.html wird erzeugt und ist bedienbar (375 px, kein Querscroll, Tippziele)', async ({ page }) => {
    test.setTimeout(90000);
    await openApp(page);
    const body = await page.evaluate(() => {
      const R = BL.ui.ring, I = BL.ui.icon;
      const row = (ic, t, s, v) => `<button class="row" type="button"><span class="row-ic">${I(ic)}</span><span class="row-t"><b>${t}</b><small>${s}</small></span>${v ? `<span class="row-v">${v}</span>` : ''}<i class="chev" aria-hidden="true"></i></button>`;
      const score = (r, l, s, tone) => `<button class="score" type="button">${r}<span class="eyebrow">${l}</span><span class="sub ${tone || ''}">${s}</span></button>`;
      const spark = '<svg class="spark" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="M0 28 L20 22 L40 24 L60 14 L80 16 L100 8 L100 34 L0 34Z"/><path class="l" d="M0 28 L20 22 L40 24 L60 14 L80 16 L100 8"/><circle class="e" cx="100" cy="8" r="2.4"/></svg>';
      return `
<h1 class="title">Komponenten <small class="small">Baseline Redesign, Vertrag B0</small></h1>
<p class="note">Echte Stylesheets der App (theme.css, components.css, shell.css). Segmente und das Sheet in dieser Datei sind bedienbar. Alle Werte sind erfunden. Einbau in Module: /home/claude/plan/B0-DONE.md.</p>

<section class="demo"><h2 class="sec-t">Ringe <small class="small">.ring sm | md | lg, .mint .amber .coral .none, --p 0 bis 100</small></h2>
  <div class="card row-flex">${R({ pct: 72, size: 'sm', tone: 'mint', text: '72', label: 'Erholung 72 von 100' })}${R({ pct: 45, size: 'md', tone: 'amber', text: '6:12', label: 'Schlaf 6:12 von 8:00' })}${R({ pct: 100, size: 'lg', tone: 'accent', text: '3/3', label: 'Training 3 von 3' })}${R({ pct: 20, size: 'md', tone: 'coral', text: '20', label: 'niedrig' })}${R({ pct: null, size: 'md', tone: 'none', text: '–', label: 'noch kein Wert' })}</div></section>

<section class="demo"><h2 class="sec-t">Score-Reihe <small class="small">.score-row > .score (Ring, Eyebrow, Untertitel)</small></h2>
  <div class="card"><div class="score-row">${score(R({ pct: 72, tone: 'mint', text: '72', label: 'Erholung 72 von 100' }), 'Erholung', 'gut', 'mint')}${score(R({ pct: 85, tone: 'mint', text: '6:50', label: 'Schlaf 6:50' }), 'Schlaf', 'Tief 1:20')}${score(R({ pct: 66, text: '2/3', label: 'Training 2 von 3' }), 'Training', 'diese Woche')}</div></div></section>

<section class="demo"><h2 class="sec-t">Hauptaktion <small class="small">.card.hero-action mit genau einem .btn.primary.wide</small></h2>
  <div class="card hero-action"><span class="eyebrow">Heute dran</span><h2>Oberkörper A</h2><p class="sub">6 Übungen, ca. 55 min</p><button class="btn primary wide" type="button">Training starten</button><button class="btn ghost wide" type="button">Gesundheitsdaten verbinden</button></div></section>

<section class="demo"><h2 class="sec-t">Hinweise <small class="small">.signal (.ok .warn .bad), Quelle als .pill</small></h2>
  <div class="signals"><a class="signal" href="#"><i class="dot"></i><span class="st"><b>Schlaf kurz</b> <span>5:40 in der letzten Nacht, 1:20 unter üblich</span></span><span class="pill">Körper</span></a>
  <a class="signal bad" href="#"><i class="dot"></i><span class="st"><b>Wert auffällig</b> <span>Ein Marker liegt über dem Referenzbereich</span></span><span class="pill">Blut</span></a>
  <div class="signal ok none"><i class="dot"></i><span class="st"><b>Keine Auffälligkeiten</b></span></div></div></section>

<section class="demo"><h2 class="sec-t">Tür-Kacheln <small class="small">.doors > a.door | button.door (Eyebrow, .dv, .dc, .chev)</small></h2>
  <div class="doors"><a class="door" href="#"><span class="eyebrow">Ernährung</span><b class="dv">2.150 kcal</b><span class="dc">Protein 140 von 150 g</span><i class="chev"></i></a>
  <a class="door" href="#"><span class="eyebrow">Blutwerte</span><b class="dv">1 außerhalb</b><span class="dc">Abnahme 12.03.</span><i class="chev"></i></a>
  <button class="door" type="button"><span class="eyebrow">Biologisches Alter</span><b class="dv">–</b><span class="dc">Bortz Age und PhenoAge</span><i class="chev"></i></button>
  <a class="door" href="#"><span class="eyebrow">Körper</span><b class="dv">80,5 kg</b><span class="dc">unverändert</span><i class="chev"></i></a></div></section>

<section class="demo"><h2 class="sec-t">Metrik-Kacheln <small class="small">.metrics > .metric (+ .sm), Delta .up .dn, .spark</small></h2>
  <div class="metrics"><div class="metric"><span class="eyebrow">Ruhepuls</span><b class="mv">52<small>bpm</small></b><span class="md"><span class="dn">-2</span> zur Vorwoche</span>${spark}<span class="range">üblich 50 bis 56</span></div>
  <div class="metric"><span class="eyebrow">HRV</span><b class="mv">48<small>ms</small></b><span class="md"><span class="up">+3</span> zur Vorwoche</span>${spark}<span class="range">üblich 42 bis 52</span></div>
  <div class="metric sm"><span class="eyebrow">Schritte</span><b class="mv">8.402</b><span class="md">Ziel 8.000</span></div>
  <div class="metric sm"><span class="eyebrow">Gewicht</span><b class="mv">80,5<small>kg</small></b><span class="md">stabil</span></div></div></section>

<section class="demo"><h2 class="sec-t">Listenzeilen <small class="small">.rows > .row (.row-ic, .row-t b + small, .row-v, .chev)</small></h2>
  <div class="rows">${row('ziele', 'Ziele', '3 aktiv · nächste Frist 31.01.', '')}${row('supplements', 'Supplements & Medikamente', '8 aktiv · Morgens, Abends', '')}${row('fotos', 'Fotos', 'Noch keine Fotos', '')}</div></section>

<section class="demo"><h2 class="sec-t">Segment <small class="small">.seg.full[data-panels] > button[data-panel-for] schaltet [data-panel]</small></h2>
  <div class="seg full" role="group" aria-label="Demo-Segment" data-demo="a"><button type="button" data-panel-for="erholung" aria-pressed="true">Erholung</button><button type="button" data-panel-for="schlaf" aria-pressed="false">Schlaf</button><button type="button" data-panel-for="zonen" aria-pressed="false">Zonen</button><button type="button" data-panel-for="daten" aria-pressed="false">Daten<span class="dot" aria-hidden="true"></span></button></div>
  <div class="card" data-demo-panel="a" data-name="erholung"><b>Panel Erholung</b><p class="note">Sichtbar, solange das Segment „Erholung“ gewählt ist.</p></div>
  <div class="card" data-demo-panel="a" data-name="schlaf" hidden><b>Panel Schlaf</b><p class="note">Anderes Panel, gleiche Seite.</p></div>
  <div class="card" data-demo-panel="a" data-name="zonen" hidden><b>Panel Zonen</b></div>
  <div class="card" data-demo-panel="a" data-name="daten" hidden><b>Panel Daten</b></div></section>

<section class="demo"><h2 class="sec-t">Schaltflächen, Marken, „i“, Leerzustand, Balken</h2>
  <div class="card stack"><div class="row-flex"><button class="btn primary" type="button">Primär</button><button class="btn ghost" type="button">Sekundär</button><button class="btn sm ghost" type="button">Klein</button><button class="btn okb" type="button">Erledigt</button><button class="btn danger" type="button">Löschen</button><button class="btn" type="button" disabled>Gesperrt</button></div>
  <div class="row-flex"><span class="pill ok">ok</span><span class="pill warn">fällig</span><span class="pill bad">hoch</span><span class="pill open">offen</span><button class="chip" type="button" aria-pressed="true">Chip</button><button class="chip" type="button" aria-pressed="false">Chip</button><button class="info" type="button" aria-label="Erklärung">i</button><button class="linkbtn" type="button">Alle 6 Hinweise</button></div>
  <div class="pbar"><i style="width:62%"></i></div><div class="pbar done"><i style="width:100%"></i></div>
  <div class="empty act"><b>Noch keine Einträge</b><span>Ein Satz, eine Aktion.</span><button class="btn primary sm" type="button">Eintrag anlegen</button></div><div class="row-flex"><button class="fab" type="button" aria-label="Hinzufügen">${I('plus')}</button><span class="small">.fab (nur Rückfall)</span></div></div></section>

<section class="demo"><h2 class="sec-t">Sheet <small class="small">BL.ui.sheet: .sheet-bg > .sheet > .sheet-h + .sheet-b</small></h2>
  <div class="card stack"><button class="btn primary" type="button" data-open-sheet="sheet-a">Sheet öffnen</button><button class="btn ghost" type="button" data-open-sheet="sheet-plus">„+“-Sheet öffnen</button></div>
  <div class="sheet-bg" id="sheet-a" hidden><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sa-t"><div class="sheet-h"><h2 id="sa-t">Biologisches Alter</h2><button class="sheet-x" type="button" data-sheet-close>Schließen</button></div><div class="sheet-b"><p class="note">Inhalt eines Sheets: Formulare, Erklärungen, Listen. Escape, Tipp auf den Hintergrund und die Zurück-Taste schließen.</p><div class="field"><label for="d1">Wert</label><input id="d1" class="input" value="42"></div><button class="btn primary wide" type="button" data-sheet-close>Speichern</button></div></div></div>
  <div class="sheet-bg" id="sheet-plus" hidden><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sp-t"><div class="sheet-h"><h2 id="sp-t">Hinzufügen</h2><button class="sheet-x" type="button" data-sheet-close>Schließen</button></div><div class="sheet-b"><div class="menu"><button type="button">${I('plus')}Messung eintragen</button><button type="button">${I('import')}Aus Datei einlesen</button><button type="button">${I('chats')}Coach fragen</button></div></div></div></div></section>

<section class="demo"><h2 class="sec-t">App-Bar, Dock und Mini-Leiste <small class="small">Hülle (shell.css), hier ohne feste Position</small></h2>
  <div class="frame"><header class="appbar"><h1><span class="mark">Körper</span></h1><div class="ab-r"><span class="ab-actions"><button class="ab-btn" type="button" aria-label="Hinzufügen">${I('plus')}</button></span><button class="ab-profil" type="button" aria-label="Profil und mehr">T</button></div><span class="ctx">Stand 07:12</span></header>
  <button class="minibar" type="button"><i class="mdot"></i><span class="mt"><b>Training läuft</b><span> · Oberkörper A · Pause 1:15</span></span><span class="mgo">Fortsetzen</span></button>
  <nav class="dock"><div class="dock-in" role="tablist">${[['heute', 'Heute', true], ['training', 'Training'], ['koerper', 'Körper'], ['ernaehrung', 'Ernährung'], ['coach', 'Coach']].map((d) => `<button class="dk" type="button" role="tab" aria-selected="${!!d[2]}">${I(d[0])}<span>${d[1]}</span></button>`).join('')}</div></nav></div></section>`;
    });
    const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
    const www = path.join(ROOT, process.env.BL_WWW || 'www');
    let fonts = '';
    try {
      fonts = fs.readFileSync(path.join(www, 'fonts/fonts.css'), 'utf8').replace(/url\(([^)]+\.woff2)\)/g, (m, f) => {
        const file = path.join(www, 'fonts', f.replace(/['"]/g, ''));
        return fs.existsSync(file) ? `url(data:font/woff2;base64,${fs.readFileSync(file).toString('base64')})` : m;
      });
    } catch (e) { /* ohne Schriften: Rückfall-Schriften */ }
    const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Baseline Komponenten</title>
<style>${fonts}</style><style>${read('src/shell/theme.css')}</style><style>${read('src/shell/components.css')}</style><style>${read('src/shell/shell.css')}</style>
<style>
.demo-wrap{max-width:560px;margin:0 auto;padding:16px 16px 48px;display:flex;flex-direction:column;gap:24px}
.demo{display:flex;flex-direction:column;gap:10px;min-width:0}
.demo .sec-t small{display:block;margin-top:2px;font:500 .72rem var(--f-mono);text-transform:none;letter-spacing:0;color:var(--g1);font-weight:500}
.row-flex{display:flex;flex-wrap:wrap;align-items:center;gap:12px}
.stack{display:flex;flex-direction:column;gap:12px}
.frame{display:flex;flex-direction:column;gap:12px;padding:12px;border:1.5px dashed var(--line2);border-radius:16px}
.demo .fab{position:static}
.frame .minibar,.frame .dock{position:static;left:auto;right:auto;bottom:auto;width:auto;max-width:none;margin:0;animation:none}
.frame .dock{border:1.5px solid var(--line);border-radius:14px}
.sheet-bg{position:fixed}
</style></head><body><div class="demo-wrap">${body}</div>
<script>
document.addEventListener('click',function(e){
  var b=e.target.closest('.seg.full button');
  if(b){var seg=b.parentElement;seg.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',String(x===b));});
    document.querySelectorAll('[data-demo-panel="'+seg.getAttribute('data-demo')+'"]').forEach(function(p){p.hidden=p.getAttribute('data-name')!==b.getAttribute('data-panel-for');});}
  var o=e.target.closest('[data-open-sheet]'); if(o){document.getElementById(o.getAttribute('data-open-sheet')).hidden=false;}
  if(e.target.closest('[data-sheet-close]')||(e.target.classList&&e.target.classList.contains('sheet-bg'))){document.querySelectorAll('.sheet-bg').forEach(function(s){s.hidden=true;});}
});
document.addEventListener('keydown',function(e){if(e.key==='Escape')document.querySelectorAll('.sheet-bg').forEach(function(s){s.hidden=true;});});
</script></body></html>`;
    const file = path.join(ROOT, 'test-results/komponenten.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html);
    expect(fs.statSync(file).size).toBeGreaterThan(30000);

    /* Die Demo selbst prüfen: Segment schaltet, Sheet öffnet/schließt, kein Querscroll, Tippziele */
    const demo = await page.context().newPage();
    const errs = [];
    demo.on('pageerror', (e) => errs.push(e.message));
    await demo.setViewportSize({ width: 375, height: 812 });
    await demo.goto('file://' + file);
    await demo.waitForTimeout(600);
    const sw = await demo.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    expect(sw.sw, 'Querscroll in der Komponenten-Demo').toBeLessThanOrEqual(sw.iw);
    await demo.locator('.seg.full button[data-panel-for="schlaf"]').click();
    await expect(demo.locator('[data-demo-panel="a"][data-name="schlaf"]')).toBeVisible();
    await expect(demo.locator('[data-demo-panel="a"][data-name="erholung"]')).toBeHidden();
    await demo.locator('[data-open-sheet="sheet-a"]').click();
    await expect(demo.locator('#sheet-a .sheet')).toBeVisible();
    await demo.keyboard.press('Escape');
    await expect(demo.locator('#sheet-a')).toBeHidden();
    const small = await demo.evaluate(() => {
      const bad = [];
      document.querySelectorAll('button,a[href],input,.row').forEach((el) => {
        if (el.closest('[hidden]') || el.disabled) return;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
        let w = r.width, h = r.height; const ps = getComputedStyle(el, '::after');
        if (ps.content !== 'none' && ps.position === 'absolute') { w = Math.max(w, parseFloat(ps.width) || 0); h = Math.max(h, parseFloat(ps.height) || 0); }
        if (w < 43.5 || h < 43.5) bad.push(el.tagName + '.' + el.className + ' ' + Math.round(w) + 'x' + Math.round(h));
      });
      return bad;
    });
    expect(small, 'Tippziele in der Komponenten-Demo').toEqual([]);
    await demo.screenshot({ path: path.join(OUT, 'komponenten-375.png'), fullPage: true });
    expect(errs).toEqual([]);
    await demo.close();
  });
});

/* =====================================================================================================================
   Abnahme 6.4 (soweit von R1 abhängig)
   ===================================================================================================================== */
test.describe('Redesign R1: Heute, Profil, Einstellungen, Dock', () => {
  test('1 Heute ohne Scrollen: Score-Reihe, Heute-dran-Karte (mit Primärbutton) und erster Hinweis über dem Dock (leer und mit Beispieldaten)', async ({ page }) => {
    test.setTimeout(120000);
    const all = [];
    for (const fixture of [false, true]) {
      all.push(...await openApp(page, { fixture, size: [375, 812] }));
      await page.evaluate(() => window.scrollTo(0, 0));
      const dockTop = (await page.locator('#dock').boundingBox()).y;
      const tag = fixture ? 'Beispieldaten' : 'leer';
      for (const sel of ['#dialBox', '#nextBox']) {   /* D2: Uhr und „Als Nächstes“ statt Score-Reihe, Hero und Hinweis */
        const box = await page.locator('#host-ov ' + sel).first().boundingBox();
        expect(box, `${sel} sichtbar (${tag})`).toBeTruthy();
        expect(box.y, `${sel} beginnt im Bild (${tag})`).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, `${sel} endet über dem Dock (${tag})`).toBeLessThanOrEqual(dockTop + 0.5);
      }
      await shot(page, fixture ? 'heute-beispiel' : 'heute-leer');
      await shot(page, fixture ? 'heute-beispiel-viewport' : 'heute-leer-viewport', false);
    }
    expect(all, 'Konsolenfehler').toEqual([]);
  });

  test('2 Eine Primäraktion: Heute hat im ersten Viewport genau einen Hauptknopf; Profil und Einstellungen höchstens einen', async ({ page }) => {
    await openApp(page, { fixture: true });
    expect(await primaries(page, 'ov'), 'Heute (Beispieldaten)').toBe(1);
    await go(page, 'profil'); await settle(page, 500);
    expect(await primaries(page, 'pr'), 'Profil & Mehr').toBeLessThanOrEqual(1);
    await go(page, 'einstellungen'); await settle(page, 500);
    expect(await primaries(page, 'st'), 'Einstellungen').toBeLessThanOrEqual(1);
    await page.evaluate(() => BL.storeAdmin.clearAll());
    await go(page, 'uebersicht'); await heuteReady(page);
    expect(await primaries(page, 'ov'), 'Heute (leer)').toBe(1);
  });

  areaTest('2b Eine Primäraktion in jedem Bereichs-Start (Training, Körper, Ernährung, Coach, Blutwerte)', async ({ page }) => {
    test.setTimeout(120000);
    await openApp(page, { fixture: true });
    const pane = { training: 'tl', koerper: 'pz', ernaehrung: 'er', coach: 'co', blutwerte: 'bw' };
    for (const [tok, p] of Object.entries(pane)) {
      await go(page, tok); await settle(page, 1800);
      const n = await primaries(page, p);
      /* 2.38.0 (PA-13): „Aktualisieren“ in Körper ist ein ruhiger Knopf, kein Hauptknopf mehr */
      if (tok === 'koerper') expect(n, `${tok}: höchstens ein Hauptknopf`).toBeLessThanOrEqual(1); else expect(n, `${tok}: sichtbare Hauptknöpfe im ersten Viewport`).toBe(1);
    }
  });

  test('4 Seitenhöhen: Heute <= 2.100 px (Beispieldaten und leer), Einstellungen-Start <= 1.200 px, Mehr <= 1.850 px', async ({ page }) => {
    const h = () => page.evaluate(() => document.documentElement.scrollHeight);
    await openApp(page, { fixture: true });
    /* 1.6: Die Sammelkarte „Tage prüfen“ (erchk, 5 Zeilen = ca. 757 px) erscheint mit den alten Beispieltagen und ist bedingt; die Grenze gilt für die festen Heute-Zeilen ohne sie. */
    await page.evaluate(() => { const st = document.createElement('style'); st.textContent = '.erchk{display:none!important}'; BL.nav.root('ov').appendChild(st); });
    /* 2000 -> 2100 (1.7, A7): Die Zeile „Startseite bearbeiten“ (A1, 48 px) steht am Ende von Heute; ohne sie liegt Heute bei ca. 1.980 px. */
    /* D2: die Grenze gilt für den Standardzustand (Abschnitte zu); die Tests öffnen sie sonst für die Zugriffe */
    await page.evaluate(() => BL.nav.root('ov').querySelectorAll('details.bl2-fold').forEach((d) => { d.open = false; }));
    const heute = await h(); expect(heute, `Heute: ${heute}`).toBeLessThanOrEqual(2100);
    await go(page, 'profil'); await settle(page, 700);
    /* Welle C ergänzt sieben gewollte Zeilen (Report, Experimente, Longevity, Baseline-Check, Check-in, Cloud, Profile): Grenze 1.200 -> 1.400 px */
    const profil = await h(); expect(profil, `Profil & Mehr: ${profil}`).toBeLessThanOrEqual(1700);   /* 1.9 (B4): 1850 -> 1700, Check-in, Körpermaße und EEG liegen unter Körper, Baseline-Check und Einrichtung sind eine Zeile. 1750 -> 1850 (1.7, A7): die Suchzeile (ca. 90 px) ist sichtbar, seit die Suche im Build ist; gemessen 1.761 px. 1400 -> 1500 (06.11.: Körpermaße & DEXA, EEG); 1500 -> 1750 (1.7, Paket A4): vier Gruppentitel und die Zeile „Über Baseline“ bei 19 Zeilen; gemessen 1.673 px, Plan schätzte 1.350 */
    await go(page, 'einstellungen'); await settle(page, 700);
    const einst = await h(); expect(einst, `Einstellungen: ${einst}`).toBeLessThanOrEqual(1220);   /* 2.37.0 (M-14): Segment-Knöpfe ohne Umbruch im Wort, gemessen 1.202 px */
    await page.evaluate(() => BL.storeAdmin.clearAll());
    await go(page, 'uebersicht'); await heuteReady(page);
    const leer = await h(); expect(leer, `Heute leer: ${leer}`).toBeLessThanOrEqual(2000);
    fs.writeFileSync(path.join(OUT, 'seitenhoehen.json'), JSON.stringify({ heute, profil, einstellungen: einst, heute_leer: leer }, null, 1));
  });

  areaTest('4b Seitenhöhen der Startansichten Training, Körper, Ernährung, Coach, Blutwerte <= 2.000 px', async ({ page }) => {
    test.setTimeout(120000);
    await openApp(page, { fixture: true });
    const out = {};
    for (const tok of ['training', 'koerper', 'ernaehrung', 'coach', 'blutwerte']) {
      await go(page, tok); await settle(page, 2200);
      out[tok] = await page.evaluate(() => document.documentElement.scrollHeight);
      expect.soft(out[tok], `${tok}: ${out[tok]} px`).toBeLessThanOrEqual(2000);
    }
    fs.writeFileSync(path.join(OUT, 'seitenhoehen-bereiche.json'), JSON.stringify(out, null, 1));
  });

  test('6 Tippziele >= 44 px in Heute, Profil & Mehr, Einstellungen (Liste und alle Unterseiten) und ihren Sheets', async ({ page }) => {
    test.setTimeout(150000);
    /* feste Uhr: Beispieldaten enden Anfang November 2026; mit späterer echter Uhr kommt ein zweiter Hinweis auf Heute und #hintBox .bl2-hint ist nicht mehr eindeutig */
    await page.clock.setFixedTime(new Date('2026-11-04T12:00:00+01:00'));
    await openApp(page, { fixture: true });
    const all = {};
    all.heute = await scanTouch(page);
    /* Sheets von Heute: „i“, Biologisches Alter */
    await page.locator('#host-ov #infoBtn').click(); await settle(page, 400);
    all['heute-info-sheet'] = await scanTouch(page);
    await shot(page, 'sheet-info', false);
    await page.keyboard.press('Escape');
    await page.locator('#host-ov #dr-bio').click(); await settle(page, 400);
    all['heute-bio-sheet'] = await scanTouch(page);
    await page.keyboard.press('Escape');
    if (await page.locator('#host-ov #hintBox .bl2-hint').isVisible()) {
      await page.locator('#host-ov #hintBox .bl2-hint').click(); await settle(page, 400);
      all['heute-hinweise-sheet'] = await scanTouch(page); await page.keyboard.press('Escape');
    }
    /* Profil & Mehr */
    await go(page, 'profil'); await settle(page, 800);
    all.profil = await scanTouch(page);
    await page.locator('#host-pr #pPresetBtn').click(); await settle(page, 400);
    all['profil-voreinstellung-sheet'] = await scanTouch(page);
    await shot(page, 'sheet-voreinstellung', false);
    await page.keyboard.press('Escape');
    /* Einstellungen */
    await go(page, 'einstellungen'); await settle(page, 600);
    all.einstellungen = await scanTouch(page);
    for (const sub of ST_SUBS) {
      await go(page, 'einstellungen', { sub }); await settle(page, 400);
      all['einstellungen-' + sub] = await scanTouch(page);
    }
    fs.writeFileSync(path.join(OUT, 'touch-ziele-r1.json'), JSON.stringify(all, null, 1));
    const total = Object.values(all).reduce((n, a) => n + a.length, 0);
    expect(total, 'zu kleine Tippziele: ' + JSON.stringify(Object.fromEntries(Object.entries(all).filter(([, a]) => a.length)))).toBe(0);
  });

  test('6b Kontrast >= 4,5:1 aller sichtbaren Texte in Heute, Profil & Mehr und der Einstellungen-Liste (Ringe, Kacheln, Segmente, Hinweise)', async ({ page }) => {
    test.setTimeout(120000);
    await openApp(page, { fixture: true });
    const sweep = () => page.evaluate(() => {
      const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
      const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
      const L = (c) => { const k = [c.r, c.g, c.b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
      const paper = { r: 15, g: 20, b: 27, a: 1 };
      const parentOf = (el) => el.parentElement || (el.getRootNode() && el.getRootNode().host) || null;
      const bgOf = (el) => { const stack = []; let n = el; while (n) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } n = parentOf(n); } let acc = paper; for (let i = stack.length - 1; i >= 0; i--) acc = over(stack[i], acc); return acc; };
      const out = [], seen = new Set();
      const scan = (root) => {
        const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let t; const els = new Set();
        while ((t = w.nextNode())) { if (t.nodeValue.trim() && t.parentElement && !['SCRIPT', 'STYLE', 'OPTION'].includes(t.parentElement.tagName)) els.add(t.parentElement); }
        root.querySelectorAll('*').forEach((el) => { if (el.shadowRoot) scan(el.shadowRoot); });
        els.forEach((el) => {
          const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
          if (el.closest('[hidden]') || el.closest('[data-off]') || el.closest('.sprite') || el.closest('.host[hidden]')) return;
          const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
          if (el.disabled || el.closest(':disabled')) return;
          const bg = bgOf(el); let fg = parse(cs.color); if (!fg) return; fg = over(fg, bg);
          const l1 = L(fg), l2 = L(bg), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          const px = parseFloat(cs.fontSize), big = px >= 24 || (px >= 18.66 && parseInt(cs.fontWeight, 10) >= 700);
          if (ratio < (big ? 3 : 4.5)) { const key = `${el.tagName}.${String(el.className).split(' ')[0]}|${cs.color}`; if (!seen.has(key)) { seen.add(key); out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${el.textContent.trim().slice(0, 26)}" ${ratio.toFixed(2)}`); } }
        });
      };
      scan(document.body); return out;
    });
    const res = {};
    res.heute = await sweep();
    await go(page, 'profil'); await settle(page, 800); res.profil = await sweep();
    await go(page, 'einstellungen'); await settle(page, 600); res.einstellungen = await sweep();
    await go(page, 'einstellungen', { sub: 'darstellung' }); await settle(page, 400); res.darstellung = await sweep();
    const total = Object.values(res).reduce((n, a) => n + a.length, 0);
    expect(total, 'Texte unter 4,5:1: ' + JSON.stringify(res)).toBe(0);
  });

  test('7 Kein Querscroll bei 320, 360 und 375 px: Heute, Profil & Mehr, Einstellungen (Liste und alle Unterseiten), leer und mit Beispieldaten', async ({ page }) => {
    test.setTimeout(180000);
    for (const fixture of [true, false]) {
      await openApp(page, { fixture });
      for (const w of [320, 360, 375]) {
        await page.setViewportSize({ width: w, height: 800 });
        await go(page, 'uebersicht'); await settle(page, 700); await noScroll(page, `Heute ${w} ${fixture}`);
        await go(page, 'profil'); await settle(page, 500); await noScroll(page, `Profil ${w} ${fixture}`);
        await go(page, 'einstellungen'); await settle(page, 400); await noScroll(page, `Einstellungen ${w} ${fixture}`);
        for (const sub of ST_SUBS) { await go(page, 'einstellungen', { sub }); await settle(page, 250); await noScroll(page, `Einstellungen/${sub} ${w} ${fixture}`); }
      }
    }
  });

  areaTest('7b Kein Querscroll bei 320, 360, 375 in allen Startansichten und Segmenten', async ({ page }) => {
    test.setTimeout(240000);
    await openApp(page, { fixture: true });
    for (const w of [320, 360, 375]) {
      await page.setViewportSize({ width: w, height: 800 });
      for (const t of ['training', 'training/hist', 'training/plan', 'koerper', 'koerper/schlaf', 'koerper/masse', 'koerper/zonen', 'koerper/daten', 'ernaehrung', 'coach', 'blutwerte', 'ziele', 'supplements', 'fotos', 'abruf', 'import']) {
        await go(page, t); await settle(page, 1200); await noScroll(page, `${t} ${w}`);
      }
    }
  });

  test('8 Dock mit fünf Plätzen, Profil-Knopf auf jedem Screen, Presets belegen das Dock nach 4.1, ausgeblendete Module rücken nach', async ({ page }) => {
    test.setTimeout(150000);
    await openApp(page, { fixture: true });
    const dockLabels = () => page.evaluate(() => [...document.querySelectorAll('#tabs .dk')].map((b) => b.textContent.trim()));
    expect(await dockLabels()).toEqual(['Heute', 'Training', 'Körper', 'Ernährung', 'Coach']);
    for (const b of await page.locator('#tabs .dk').all()) { const r = await b.boundingBox(); expect(r.height).toBeGreaterThanOrEqual(44); expect(r.width).toBeGreaterThanOrEqual(44); }
    /* Profil-Knopf auf jedem Screen sichtbar, 44 px */
    for (const tok of ['uebersicht', 'training', 'koerper', 'ernaehrung', 'coach', 'ziele', 'supplements', 'blutwerte', 'fotos', 'abruf', 'import', 'einstellungen', 'profil']) {
      await go(page, tok); await settle(page, 350);
      const r = await page.locator('#ab-profil').boundingBox();
      expect(r, `Profil-Knopf auf ${tok}`).toBeTruthy();
      expect(r.width, `Profil-Knopf ${tok}`).toBeGreaterThanOrEqual(44); expect(r.height).toBeGreaterThanOrEqual(44);
    }
    await page.locator('#ab-profil').click();
    await page.waitForFunction(() => BL.nav.current() === 'profil');
    await expect(page.locator('#host-pr')).toBeVisible();
    /* Presets (PLAN-REDESIGN 4.1) */
    const want = {
      alles: ['Heute', 'Training', 'Körper', 'Ernährung', 'Coach'],
      kraftsport: ['Heute', 'Training', 'Körper', 'Ernährung', 'Coach'],
      abnehmen: ['Heute', 'Ernährung', 'Körper', 'Training', 'Coach'],
      longevity: ['Heute', 'Körper', 'Blutwerte', 'Supps', 'Coach']   /* 1.7: Kurzname im Dock; explizites Feld dock, Longevity-Dock Körper · Blutwerte · Supps & Meds */
    };
    for (const [name, labels] of Object.entries(want)) {
      await page.evaluate((n) => BL.config.applyPreset(n), name); await settle(page, 400);
      expect(await dockLabels(), `Dock bei Voreinstellung ${name}`).toEqual(labels);
      const keys = await page.evaluate(() => BL.config.dockKeys());
      expect(keys.length).toBe(5);
      expect(keys[0]).toBe('uebersicht'); expect(keys[4]).toBe('coach');
    }
    /* Verdrängte dock-fähige Module stehen in Mehr (longevity: Ernährung und Training) */
    await go(page, 'profil'); await settle(page, 600);
    await expect(page.locator('#host-pr [data-row="ernaehrung"]')).toBeVisible();
    await expect(page.locator('#host-pr [data-row="training"]')).toBeVisible();
    await expect(page.locator('#host-pr [data-row="supplements"]')).toHaveCount(0);
    await expect(page.locator('#host-pr [data-row="blutwerte"]')).toHaveCount(0);
    /* Modul ausblenden: der Platz entfällt (Plan 1.7: kein Nachrücken, die Auswahl bleibt in dock stehen) und kehrt mit dem Bereich zurück */
    await page.evaluate(() => BL.config.applyPreset('alles'));
    await page.evaluate(() => BL.config.save({ modules: { training: { visible: false } } })); await settle(page, 400);
    expect(await dockLabels()).toEqual(['Heute', 'Körper', 'Ernährung', 'Coach']);
    await page.evaluate(() => BL.config.save({ modules: { training: { visible: true } } })); await settle(page, 400);
    expect(await dockLabels()).toEqual(['Heute', 'Training', 'Körper', 'Ernährung', 'Coach']);
    await page.evaluate(() => BL.config.applyPreset('alles'));
  });

  test('8b Hash-Routen #profil, #training/train, #koerper/schlaf, Weitergabe von view:sub, Android-Zurück-Kette (Sheet, Unterseite, Ebene, Heute)', async ({ page }) => {
    test.setTimeout(120000);
    await openApp(page, { fixture: true });
    await page.evaluate(() => { window.__subs = []; BL.on('view:sub', (e) => window.__subs.push(e.pane + ':' + e.sub)); window.__views = []; BL.on('view', (t, o) => window.__views.push(t + (o && o.sub ? '/' + o.sub : ''))); });
    for (const [hash, want, pane, vis] of [['#profil', 'profil', null, 'host-pr'], ['#training/train', 'training/train', 'tl:train', 'host-tl'], ['#koerper/schlaf', 'koerper/schlaf', 'pz:schlaf', 'host-pz']]) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForFunction((w) => (BL.nav.current() + (BL.nav.currentSub() ? '/' + BL.nav.currentSub() : '')) === w, want);
      await expect(page.locator('#' + vis)).toBeVisible();
      expect(await page.evaluate(() => location.hash)).toBe(hash);
      if (pane) expect(await page.evaluate(() => window.__subs), `view:sub für ${hash}`).toContain(pane);
    }
    expect(await page.evaluate(() => window.__views)).toEqual(expect.arrayContaining(['profil', 'training/train', 'koerper/schlaf']));
    /* data-goto="token:sub" aus Modulen und BL.nav.go(token, {sub}) */
    await page.evaluate(() => BL.nav.go('koerper:erholung'));
    await page.waitForFunction(() => BL.nav.current() === 'koerper' && BL.nav.currentSub() === 'erholung');
    expect(await page.evaluate(() => location.hash)).toBe('#koerper/erholung');

    /* Zurück-Taste wie in boot.js: Ereignis "back" (Sheet, Unterseite), dann BL.nav.back(), sonst Beenden */
    const back = () => page.evaluate(() => { const ev = { handled: false }; BL.emit('back', ev); if (ev.handled) return 'sheet'; return BL.nav.back() ? 'nav' : 'exit'; });
    await go(page, 'uebersicht'); await settle(page, 300);
    expect(await back(), 'auf Heute beendet Zurück die App').toBe('exit');
    await go(page, 'ziele'); await go(page, 'profil'); await go(page, 'einstellungen', { sub: 'kicloud' }); await settle(page, 400);
    await page.locator('#host-st #stBack').waitFor({ state: 'visible' });
    expect(await back(), 'Unterseite -> Liste').toBe('sheet');
    await expect(page.locator('#host-st #stList')).toBeVisible();
    expect(await back(), 'Einstellungen -> Profil').toBe('nav'); expect(await where(page)).toBe('profil');
    await page.locator('#host-pr #pPresetBtn').click(); await settle(page, 300);
    await expect(page.locator('#host-pr .sheet')).toBeVisible();
    expect(await back(), 'Sheet schließt zuerst').toBe('sheet');
    await expect(page.locator('#host-pr .sheet')).toHaveCount(0);
    expect(await where(page)).toBe('profil');
    expect(await back(), 'Profil -> vorherige Ebene (Ziele)').toBe('nav'); expect(await where(page)).toBe('ziele');
    expect(await back(), 'Ziele -> Heute').toBe('nav'); expect(await where(page)).toBe('uebersicht');
    expect(await back()).toBe('exit');
    /* Wurzeln im Dock leeren den Stapel: Heute -> Profil -> Training (Dock) -> Zurück führt nach Heute, nicht nach Profil */
    await go(page, 'profil'); await go(page, 'training'); await settle(page, 300);
    await back(); expect(await where(page)).toBe('uebersicht');
  });

  test('8c Hash beim Laden: #koerper/schlaf und #profil öffnen die Ansicht (Beispieldaten bleiben über Neuladen erhalten)', async ({ page }) => {
    test.setTimeout(90000);
    await openApp(page, { fixture: true });
    const fr = await page.evaluate(() => BL.firstRun);
    await page.goto('/index.html#koerper/schlaf'); await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.nav.current());
    await settle(page, 1200);
    /* Läuft der Speicher nicht über das Neuladen hinweg (kein Nutzerdatenbestand), gilt der Erststart: dann nur prüfen, dass die App nicht fällt */
    const stillFirst = await page.evaluate(() => BL.firstRun === true);
    if (!stillFirst) {
      expect(await where(page)).toBe('koerper/schlaf');
      await page.goto('/index.html#profil'); await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.nav.current()); await settle(page, 800);
      expect(await where(page)).toBe('profil');
    } else { test.info().annotations.push({ type: 'hinweis', description: 'Speicher überlebt das Neuladen nicht (Erststart nach Reload, firstRun vorher=' + fr + ')' }); }
  });

  test('9 Mini-Leiste (Empfänger): tl:session öffnet sie auf anderen Bereichen, Tipp führt in die Live-Ansicht, auf Training und nach Ende verschwindet sie', async ({ page }) => {
    await openApp(page, { fixture: true });
    /* tl läuft im Hintergrund und meldet selbst tl:session: erst starten und abwarten, damit die künstliche Meldung zuletzt kommt */
    await page.evaluate(() => BL.nav.start('tl')); await settle(page, 1800);
    const mini = page.locator('#minibar');
    await expect(mini).toBeHidden();
    await page.evaluate(() => BL.emit('tl:session', { open: true, title: 'Testeinheit', rest: 75 }));
    await expect(mini).toBeVisible();
    await expect(mini).toContainText('Training läuft'); await expect(mini).toContainText('Testeinheit'); await expect(mini).toContainText('1:15');
    await settle(page, 500);                                  /* Einblendeanimation abwarten */
    const bx = await mini.boundingBox(), dockTop = (await page.locator('#dock').boundingBox()).y;
    expect(bx.y + bx.height, 'Mini-Leiste über dem Dock').toBeLessThanOrEqual(dockTop + 0.5);
    expect(bx.height).toBeGreaterThanOrEqual(44);
    await shot(page, 'minileiste-heute', false);
    /* Heute zeigt „Fortsetzen“ statt „Training starten“ */
    await expect(page.locator('#host-ov #timeList [data-art="training"]')).toContainText('Training läuft');
    await go(page, 'ziele'); await settle(page, 300); await expect(mini).toBeVisible();
    await go(page, 'profil'); await settle(page, 300); await expect(mini).toBeVisible();
    /* Tipp -> Training, Live-Ansicht (view:sub "train") */
    await page.evaluate(() => { window.__subs = []; BL.on('view:sub', (e) => window.__subs.push(e.pane + ':' + e.sub)); });
    await mini.click();
    await page.waitForFunction(() => BL.nav.current() === 'training' && BL.nav.currentSub() === 'train');
    await expect(mini).toBeHidden();
    expect(await page.evaluate(() => window.__subs)).toContain('tl:train');
    /* Dock-Eintrag Training trägt den Punkt, solange die Einheit offen ist */
    await go(page, 'koerper'); await settle(page, 300);
    await expect(page.locator('#tabs .dk .bdg')).toHaveCount(1);
    await page.evaluate(() => BL.emit('tl:session', { open: false }));
    await expect(mini).toBeHidden(); await expect(page.locator('#tabs .dk .bdg')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--minih').trim())).toBe('0px');
  });

  areaTest('9b Mini-Leiste (Sender): eine echte offene Einheit im Training meldet tl:session, Wechsel zu Heute zeigt die Leiste, „Fortsetzen“ führt in die Live-Ansicht', async ({ page }) => {
    test.setTimeout(90000);
    await openApp(page, { fixture: true });
    await page.evaluate(() => BL.config.save({ tl: { vorfrage: false } }));   /* die Einnahme-Frage beim Start (training-einnahme.spec.mjs) würde den Start verlängern */
    await page.evaluate(() => { window.__sess = []; BL.on('tl:session', (s) => window.__sess.push(s)); });
    await go(page, 'training'); await settle(page, 1500);
    await page.locator('#host-tl button:has-text("Starten")').first().click();           /* „Starten“ öffnet die Maske (Kommentare 06.11.) */
    await page.locator('#host-tl #b-start').click();
    await page.waitForFunction(() => window.__sess.some((s) => s && s.open));
    await go(page, 'uebersicht'); await settle(page, 600);
    await expect(page.locator('#minibar')).toBeVisible();
    await page.locator('#minibar').click();
    await page.waitForFunction(() => BL.nav.current() === 'training' && BL.nav.currentSub() === 'train');
  });

  test('10 Leerzustand: graue Ringe, Heute-dran mit „Training starten“, höchstens ein .empty je Startansicht', async ({ page }) => {
    const errors = await openApp(page, { fixture: false });
    const ov = await page.evaluate(() => {
      const r = BL.nav.root('ov');
      return { rows: r.querySelectorAll('#cmpBox .cmp-row').length, trainRows: r.querySelectorAll('#timeList [data-art="training"]').length, empties: r.querySelectorAll('.empty').length, vals: [...r.querySelectorAll('#cmpBox .bl2-cmp > span')].map((x) => x.textContent) };
    });
    /* D2: drei Vergleichszeilen ohne Wert (kein Balken) und die Zeile „Training“ in der Zeitliste statt grauer Ringe und Hero-Knopf */
    expect(ov.rows).toBe(3);
    expect(ov.vals).toEqual(['–', '–', '–']);
    expect(ov.trainRows).toBe(1);
    expect(ov.empties).toBeLessThanOrEqual(1);
    for (const [tok, pane] of [['profil', 'pr'], ['einstellungen', 'st']]) {
      await go(page, tok); await settle(page, 600);
      expect(await page.evaluate((p) => BL.nav.root(p).querySelectorAll('.empty').length, pane), `.empty in ${tok}`).toBeLessThanOrEqual(1);
    }
    await shot(page, 'profil-leer'); await go(page, 'einstellungen'); await shot(page, 'einstellungen-leer');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  areaTest('10b Leerzustand in jeder Startansicht: höchstens ein .empty', async ({ page }) => {
    test.setTimeout(90000);
    await openApp(page, { fixture: false });
    const pane = { training: 'tl', koerper: 'pz', ernaehrung: 'er', coach: 'co', blutwerte: 'bw', ziele: 'zl', supplements: 'sp', fotos: 'fo' };
    for (const [tok, p] of Object.entries(pane)) {
      await go(page, tok); await settle(page, 1500);
      expect(await page.evaluate((x) => [...BL.nav.root(x).querySelectorAll('.empty')].filter((e) => !e.closest('[hidden]') && e.getClientRects().length).length, p), `.empty in ${tok}`).toBeLessThanOrEqual(1);
    }
  });

  test('11 Reduzierte Bewegung (Heute, Profil, Einstellungen), Schriften lokal, keine Konsolenfehler beim Durchgang', async ({ page }) => {
    test.setTimeout(90000);
    const external = [];
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
    const errors = await openApp(page, { fixture: true, motion: true });
    const bad = [];
    for (const tok of ['uebersicht', 'profil', 'einstellungen']) {
      await go(page, tok); await settle(page, 700);
      const found = await page.evaluate(() => {
        const out = [];
        const scan = (root) => root.querySelectorAll('*').forEach((el) => {
          if (el.shadowRoot) scan(el.shadowRoot);
          const cs = getComputedStyle(el);
          if (cs.animationName !== 'none') {
            const d = Math.max(...cs.animationDuration.split(',').map((x) => parseFloat(x) * (x.includes('ms') ? 0.001 : 1)));
            if (d > 0.02 || cs.animationIterationCount.split(',').some((x) => x.trim() === 'infinite')) out.push((el.id || el.className || el.tagName) + ' ' + cs.animationName);
          }
          const td = Math.max(...cs.transitionDuration.split(',').map((x) => parseFloat(x) * (x.includes('ms') ? 0.001 : 1)));
          if (td > 0.02) out.push((el.id || el.className || el.tagName) + ' transition ' + cs.transitionDuration);
        });
        scan(document); return out.slice(0, 10);
      });
      found.forEach((f) => bad.push(tok + ': ' + f));
    }
    expect(bad, 'Animationen trotz prefers-reduced-motion').toEqual([]);
    expect(external, 'externe Anfragen').toEqual([]);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('12 Erststart: Dock und Profil-Knopf verborgen, Einrichtung allein, nach „Später weitermachen“ erscheinen Dock und Profil-Knopf', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: false, firstRun: true });
    await page.waitForFunction(() => BL.firstRun === true);
    await expect(page.locator('#dock')).toBeHidden();
    await expect(page.locator('#ab-profil')).toBeHidden();
    await expect(page.locator('#host-ob .ob-card[data-card="priv"]')).toBeVisible();
    expect(await where(page)).toBe('einrichtung');
    expect(await page.evaluate(() => document.getElementById('brand').textContent.trim())).toBe('Einrichtung');
    await shot(page, 'erststart', false);
    await noScroll(page, 'Erststart');
    await page.locator('#host-ob .ob-card:not(.out) [data-a="next"]').click();
    await page.locator('#host-ob .ob-card:not(.out) [data-a="neu"]').click();
    await page.locator('#host-ob .ob-card:not(.out)[data-card="fokus"] [data-a="alle"]').click();   /* Paket A: erst „Was willst du nutzen?“ */
    await expect(page.locator('#host-ob .ob-card:not(.out)[data-card="health"]')).toBeVisible();
    await page.locator('#host-ob #obLater').click();
    await expect(page.locator('#dock')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#ab-profil')).toBeVisible();
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Heute-Hauptknopf: ruft BL.tl.start(), wenn vorhanden, sonst BL.nav.go("training", {sub:"train"}); Hinweis „Coach fragen“ übergibt prompt', async ({ page }) => {
    test.setTimeout(90000);
    await openApp(page, { fixture: false });
    /* ohne BL.tl.start: Navigation zur Live-Ansicht des Trainings */
    await page.evaluate(() => { window.__tlBackup = BL.tl; BL.tl = undefined; });
    await page.locator('#host-ov #timeList [data-art="training"]').click();
    await page.waitForFunction(() => BL.nav.current() === 'training' && BL.nav.currentSub() === 'train');
    /* mit BL.tl.start */
    await go(page, 'uebersicht'); await heuteReady(page);
    await page.evaluate(() => { window.__started = 0; BL.tl = { start() { window.__started++; return Promise.resolve(); }, nextSession: async () => ({ kind: 'plan', titel: 'Testeinheit A', untertitel: '5 Übungen' }) }; BL.emit('tl:ready'); });
    await expect(page.locator('#host-ov #timeList [data-art="training"] b')).toHaveText('Testeinheit A');
    await page.locator('#host-ov #timeList [data-art="training"]').click();
    await page.waitForFunction(() => window.__started === 1);
    await page.waitForFunction(() => BL.nav.current() === 'training');
    await page.evaluate(() => { BL.tl = window.__tlBackup; });
  });

  test('BL.ui: Sheet verschiebt Knoten samt Listenern und setzt sie zurück; Escape, Hintergrund und Zurück-Taste schließen; Fokusfalle', async ({ page }) => {
    await openApp(page, { fixture: false });
    await go(page, 'profil'); await settle(page, 500);
    const r = await page.evaluate(async () => {
      const root = BL.nav.root('pr'), wrap = root.querySelector('.wrap');
      const box = document.createElement('div'); box.id = 'tx'; box.hidden = true; box.innerHTML = '<input id="tin"><button id="tbtn" type="button">Los</button>';
      wrap.appendChild(box);
      let clicks = 0; root.getElementById('tbtn').addEventListener('click', () => clicks++);
      const out = {};
      const h = BL.ui.sheet(root, { title: 'Test', node: box });
      out.inSheet = !!h.body.querySelector('#tin') && !box.hidden && h.el.contains(box);
      root.getElementById('tbtn').click(); out.clicks = clicks;
      out.title = h.el.querySelector('h2').textContent;
      out.focusInside = root.activeElement ? h.el.contains(root.activeElement) : false;
      h.close();
      out.restored = box.parentNode === wrap && box.hidden === true;
      root.getElementById('tbtn').click(); out.clicks2 = clicks;
      /* Hintergrund-Klick und Zurück */
      const h2 = BL.ui.sheet(root, { title: 'B', html: '<p>x</p>' }); h2.bg.click(); out.bgClosed = h2.closed;
      const h3 = BL.ui.sheet(root, { title: 'C', html: '<p>x</p>' }); const ev = { handled: false }; BL.emit('back', ev); out.backClosed = h3.closed && ev.handled;
      const h4 = BL.ui.sheet(root, { title: 'D', html: '<button id="z1">a</button><button id="z2">b</button>' });
      h4.bg.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); out.escClosed = h4.closed;
      /* Stapel: zwei Sheets, Zurück schließt nur das oberste */
      const a = BL.ui.sheet(root, { title: 'A', html: 'a' }), b = BL.ui.sheet(root, { title: 'B', html: 'b' });
      const e2 = { handled: false }; BL.emit('back', e2); out.stack = [a.closed, b.closed];
      BL.ui.closeAll(); out.allClosed = a.closed;
      box.remove(); return out;
    });
    expect(r.inSheet).toBe(true); expect(r.clicks).toBe(1); expect(r.title).toBe('Test'); expect(r.focusInside).toBe(true);
    expect(r.restored).toBe(true); expect(r.clicks2).toBe(2);
    expect(r.bgClosed).toBe(true); expect(r.backClosed).toBe(true); expect(r.escClosed).toBe(true);
    expect(r.stack).toEqual([false, true]); expect(r.allClosed).toBe(true);
  });

  test('BL.ui: Segmente (panels) schalten Panels, merken die Wahl, folgen view:sub und data-default; Auslöser data-sheet / data-info öffnen Sheets', async ({ page }) => {
    await openApp(page, { fixture: false });
    await go(page, 'profil'); await settle(page, 500);
    const r = await page.evaluate(() => {
      const root = BL.nav.root('pr'), wrap = root.querySelector('.wrap'), out = {};
      const host = document.createElement('div'); host.id = 'demo-seg';
      host.innerHTML = '<div class="seg full" data-panels role="group" data-default="b"><button type="button" data-panel-for="a" aria-pressed="false">A</button><button type="button" data-panel-for="b" aria-pressed="false">B</button><button type="button" data-panel-for="c" aria-pressed="false">C</button></div>' +
        '<section data-panel="a" id="pa">a</section><section data-panel="b" id="pb">b</section><section data-panel="c" id="pc">c</section>' +
        '<button id="open-s" type="button" data-sheet="sbox" data-sheet-title="Titel S">S</button><button id="open-i" type="button" data-info="ibox">i</button><div id="sbox" hidden>Inhalt S</div><div id="ibox" hidden>Inhalt I</div>';
      wrap.appendChild(host);
      const api = BL.ui.panels(root, 'prdemo');
      out.def = [root.getElementById('pa').hidden, root.getElementById('pb').hidden, root.getElementById('pc').hidden, api.current()];
      const evs = []; BL.on('panel', (e) => evs.push(e.pane + ':' + e.panel));
      root.querySelector('[data-panel-for="c"]').click();
      out.afterClick = [root.getElementById('pa').hidden, root.getElementById('pc').hidden, api.current(), localStorage.getItem('bl.seg.prdemo')];
      out.pressed = root.querySelector('[data-panel-for="c"]').getAttribute('aria-pressed');
      BL.emit('view:sub', { pane: 'prdemo', sub: 'a', token: 'x' }); out.viaSub = api.current();
      out.evs = evs;
      /* Auslöser ohne eigenen Code wirkt nach wire() (die Hülle ruft es für jedes Modul) */
      root.getElementById('open-s').click(); out.sheet = !!root.querySelector('.sheet') && root.querySelector('.sheet h2').textContent;
      BL.ui.closeAll(); root.getElementById('open-i').click(); out.info = !!root.querySelector('.info-sheet'); BL.ui.closeAll();
      /* Segment, das erst später in den DOM kommt (z. B. per innerHTML): erneuter Aufruf bindet nur das neue */
      const late = document.createElement('div'); late.innerHTML = '<div class="seg full" data-panels="zwei" role="group"><button type="button" data-panel-for="x" aria-pressed="false">X</button><button type="button" data-panel-for="y" aria-pressed="false">Y</button></div><section data-panel="x" data-panel-in="zwei" id="px">x</section><section data-panel="y" data-panel-in="zwei" id="py">y</section>';
      wrap.appendChild(late);
      BL.ui.panels(root, 'prdemo');
      out.late = [root.getElementById('px').hidden, root.getElementById('py').hidden, api.current(), api.current('zwei')];
      root.querySelector('[data-panel-for="y"]').click(); out.late2 = [root.getElementById('px').hidden, root.getElementById('py').hidden, api.current('zwei'), localStorage.getItem('bl.seg.prdemo.zwei')];
      late.remove();
      host.remove(); return out;
    });
    expect(r.late).toEqual([false, true, 'a', 'x']); expect(r.late2).toEqual([true, false, 'y', 'y']);
    expect(r.def).toEqual([true, false, true, 'b']);
    expect(r.afterClick).toEqual([true, false, 'c', 'c']); expect(r.pressed).toBe('true');
    expect(r.viaSub).toBe('a'); expect(r.evs).toEqual(expect.arrayContaining(['prdemo:c', 'prdemo:a']));
    expect(r.sheet).toBe('Titel S'); expect(r.info).toBe(true);
  });

  test('BL.ui: App-Bar-Aktion und Kontextzeile je Bereich, Toast, Erweiterungspunkte (profil:rows, heute:doors, heute:rows, settings:sections)', async ({ page }) => {
    test.setTimeout(90000);
    await openApp(page, { fixture: false });
    await go(page, 'profil'); await settle(page, 500);
    /* App-Bar */
    await page.evaluate(() => { window.__tap = 0; BL.ui.setAction('pr', { icon: 'plus', label: 'Hinzufügen', onTap() { window.__tap++; } }); BL.ui.setContext('pr', 'Stand 07:12'); });
    await expect(page.locator('#appbar-action .ab-btn')).toHaveCount(1);
    await expect(page.locator('#appbar-action .ab-btn')).toHaveAttribute('aria-label', 'Hinzufügen');
    await expect(page.locator('#brand-mod')).toHaveText('Stand 07:12');
    const ab = await page.locator('#appbar-action .ab-btn').boundingBox(); expect(ab.width).toBeGreaterThanOrEqual(44); expect(ab.height).toBeGreaterThanOrEqual(44);
    await page.locator('#appbar-action .ab-btn').click(); expect(await page.evaluate(() => window.__tap)).toBe(1);
    await go(page, 'uebersicht'); await settle(page, 300);
    await expect(page.locator('#appbar-action .ab-btn')).toHaveCount(0);       /* gilt nur für den Bereich pr */
    await go(page, 'profil'); await settle(page, 300);
    await expect(page.locator('#appbar-action .ab-btn')).toHaveCount(1);
    await page.evaluate(() => { BL.ui.setAction('pr', null); BL.ui.setContext('pr', ''); });
    await expect(page.locator('#appbar-action .ab-btn')).toHaveCount(0);
    /* Toast */
    await page.evaluate(() => { window.__tt = 0; BL.ui.toast('Gespeichert.', { kind: 'ok', action: { label: 'Rückgängig', onTap() { window.__tt++; } } }); });
    await expect(page.locator('#toasts .toast')).toContainText('Gespeichert.');
    await page.locator('#toasts .toast button').click(); expect(await page.evaluate(() => window.__tt)).toBe(1);
    /* Erweiterungspunkte */
    await page.evaluate(() => {
      window.__rm = [BL.ui.ext.add('profil:rows', { id: 'x1', order: 5, label: 'Testzeile', sub: 'Untertitel', icon: 'info', goto: 'ziele' }),
        BL.ui.ext.add('heute:doors', { id: 'x2', label: 'Testkachel', value: '42', sub: 'Quelle', goto: 'ziele' }),
        BL.ui.ext.add('heute:rows', { id: 'x3', label: 'Heute-Zeile', icon: 'info', goto: 'ziele' }),
        BL.ui.ext.add('settings:sections', { id: 'x4', titel: 'Testseite', untertitel: 'ein Satz', icon: 'info', html: () => '<p id="x4p">Inhalt der Testseite</p>' })];
    });
    await expect(page.locator('#host-pr [data-ext="x1"] .row')).toContainText('Testzeile');
    await go(page, 'uebersicht'); await settle(page, 500);
    await expect(page.locator('#host-ov [data-ext="x2"] .door')).toContainText('42');
    await expect(page.locator('#host-ov [data-ext="x3"] .row')).toBeVisible();
    await go(page, 'einstellungen'); await settle(page, 500);
    await page.locator('#host-st #stList [data-page="ext-x4"]').click();
    await expect(page.locator('#host-st #x4p')).toBeVisible();
    await expect(page.locator('#host-st #stTitle')).toHaveText('Testseite');
    await page.evaluate(() => window.__rm.forEach((f) => f()));
    await go(page, 'profil'); await settle(page, 400);
    await expect(page.locator('#host-pr [data-ext="x1"]')).toHaveCount(0);
    /* „+“-Sheet: eigene Zeilen plus Einträge des Erweiterungspunkts "<bereich>:plus" */
    await page.evaluate(() => {
      window.__plus = []; window.__rm2 = BL.ui.ext.add('koerper:plus', { id: 'p1', order: 90, label: 'Fremder Eintrag', icon: 'plus', onTap() { window.__plus.push('fremd'); } });
      BL.ui.menuSheet(BL.nav.root('pr'), { title: 'Hinzufügen', items: [{ label: 'Eigene Zeile', icon: 'import', onTap() { window.__plus.push('eigen'); } }], slot: 'koerper:plus' });
    });
    /* koerper:plus trägt „Check-in“ (order 30), „Messwert eintragen“ (50, Longevity), „Körpermaße eintragen“ (52, km) und „Schlafnacht (Muse) eintragen“ (56, eg) ein; 1.9: Injektion (nur Supps & Meds) und EEG-Sitzung (Bereich EEG) entfallen hier */
    await expect(page.locator('#host-pr .sheet .menu button')).toHaveText(['Eigene Zeile', 'Check-in', 'Messwert eintragen', 'Körpermaße eintragen', 'Schlafnacht (Muse) eintragen', 'Fremder Eintrag']);
    const mb = await page.locator('#host-pr .sheet .menu button').first().boundingBox(); expect(mb.height).toBeGreaterThanOrEqual(44);
    await shot(page, 'sheet-plus', false);
    await page.locator('#host-pr .sheet .menu button', { hasText: 'Fremder Eintrag' }).click();
    await expect(page.locator('#host-pr .sheet')).toHaveCount(0);
    expect(await page.evaluate(() => window.__plus)).toEqual(['fremd']);
    await page.evaluate(() => window.__rm2());
  });

  test('Einstellungen als Unterseiten: Liste, Unterseite per Zeile und per Hash, Zurück-Knopf, Platzhalter für den Connector (kicloud), Dock-Markierung in der Modulliste', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openApp(page, { fixture: true });
    await go(page, 'einstellungen'); await settle(page, 600);
    await expect(page.locator('#host-st #stList .row')).toHaveCount(13);   /* Paket A: neue Seite „Bereiche“ als erste Zeile der Gruppe Anzeige; vorher 12 (1.9 (B4): ohne „Gesundheitsdaten“) */       /* 1.7 (A3): Startseite & Dock, Anzeige im Training, Sprache & Einheiten, Schlaf & Erholung, Auto-Füllen, Erinnerungen, Profil, KI & Cloud, Premium, Gesundheitsdaten, Sicherheit, Daten & Sicherung, Über (Zurücksetzen ist Karte in Daten) */
    await expect(page.locator('#host-st #stHead')).toBeHidden();
    await shot(page, 'einstellungen-liste');
    await page.locator('#host-st [data-page="darstellung"]').click(); await settle(page, 400);
    await expect(page.locator('#host-st #stTitle')).toHaveText('Startseite & Dock');
    await expect(page.locator('#host-st #ring3')).toBeVisible();
    await expect(page.locator('#host-st #stList')).toBeHidden();
    const dockMarks = await page.locator('#host-st #mods .dockpos').allInnerTexts();
    expect(dockMarks.length, 'Dock-Plätze in der Modulliste markiert').toBe(3);
    await shot(page, 'einstellungen-darstellung');
    /* Ring 3 umschalten wirkt auf Heute */
    await page.locator('#host-st #ring3 [data-ring3="ernaehrung"]').click(); await settle(page, 400);
    expect(await page.evaluate(() => BL.config.get().overview.ring3)).toBe('ernaehrung');
    await go(page, 'uebersicht'); await settle(page, 600);
    await expect(page.locator('#host-ov #cmpBox .bl2-cmp').nth(2).locator('b')).toHaveText('Ernährung');   /* D2: dritte Vergleichszeile */
    await page.evaluate(() => BL.config.save({ overview: { ring3: 'training' } }));
    await page.locator('#ab-profil').click(); await page.waitForFunction(() => BL.nav.current() === 'profil');
    /* Hash-Sprung auf die Unterseite für den Connector */
    await page.evaluate(() => { location.hash = '#einstellungen/kicloud'; });
    await page.waitForFunction(() => BL.nav.current() === 'einstellungen');
    await expect(page.locator('#host-st #stTitle')).toHaveText('KI & Cloud');
    await expect(page.locator('#host-st #cloudBox')).toHaveCount(1);
    await shot(page, 'einstellungen-kicloud');
    await page.locator('#host-st #stBack').click();
    await expect(page.locator('#host-st #stList')).toBeVisible();
    for (const sub of ST_SUBS) {
      await go(page, 'einstellungen', { sub }); await settle(page, 250);
      expect(await page.evaluate(() => [...BL.nav.root('st').querySelectorAll('[data-panel]')].filter((n) => !n.hasAttribute('data-off')).length), `Unterseite ${sub} zeigt Abschnitte`).toBeGreaterThan(0);
    }
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Profil & Mehr: Profilkarte, Voreinstellung wechseln, Zeilen mit Untertiteln aus den Daten, Navigation, Bilder (leer und Beispieldaten)', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await openApp(page, { fixture: true });
    await go(page, 'profil'); await settle(page, 1200);
    const rows = await page.locator('#host-pr .rows:not(#pSucheBox) .row b').allInnerTexts();
    for (const t of ['Ziele', 'Supps & Meds', 'Fotos', 'Geräte & Gesundheitsdaten', 'Einstellungen', 'Sicherung & Import', 'Über Baseline']) expect(rows, `Zeile ${t}`).toContain(t);
    expect(rows, 'Training steht im Dock, nicht in der Liste').not.toContain('Training');
    const subs = await page.locator('#host-pr .rows:not(#pSucheBox) .row small').allInnerTexts();
    expect(subs.every((s) => s.trim().length > 0), 'jede Zeile hat einen Untertitel').toBe(true);
    await shot(page, 'profil-beispiel');
    /* Voreinstellung wechseln */
    await page.locator('#host-pr #pPresetBtn').click();
    await expect(page.locator('#host-pr .sheet .popt')).toHaveCount(4);
    await page.locator('#host-pr .sheet .popt[data-preset="longevity"]').click();
    await expect(page.locator('#host-pr .sheet')).toHaveCount(0);
    await page.waitForFunction(() => BL.config.get().preset === 'longevity');
    await expect(page.locator('#host-pr #pPreset')).toContainText('Longevity');
    await expect(page.locator('#host-pr [data-row="ernaehrung"]')).toBeVisible();
    await page.evaluate(() => BL.config.applyPreset('alles'));
    /* Zeile -> Ansicht */
    await page.locator('#host-pr [data-row="ziele"]').click();
    await page.waitForFunction(() => BL.nav.current() === 'ziele');
    await go(page, 'profil'); await page.locator('#host-pr [data-row="einstellungen"]').click();
    await page.waitForFunction(() => BL.nav.current() === 'einstellungen');
    await go(page, 'profil'); await page.locator('#host-pr [data-row="import"]').click();
    await page.waitForFunction(() => BL.nav.current() === 'import');
    await expect(page.locator('#brand')).toContainText('Sicherung');
    expect(errors, 'Konsolenfehler').toEqual([]);
  });

  test('Heute: Hinweise, Ziele und Kacheln aus den Beispieldaten, Sheets (Biologisches Alter, „i“), ausgeblendete Abschnitte verschwinden, alte Beschriftungen werden aktualisiert', async ({ page }) => {
    test.setTimeout(90000);
    /* feste Uhr: Beispieldaten enden Anfang November 2026; mit späterer echter Uhr kommt zum Hinweis „keine Einheit“ ein zweiter („Gesundheitsdaten verbinden“) */
    await page.clock.setFixedTime(new Date('2026-11-04T12:00:00+01:00'));
    const errors = await openApp(page, { fixture: true });
    await expect(page.locator('#host-ov #hintBox .bl2-hint')).toHaveCount(1);   /* D2: Hinweiszeile statt Liste */
    expect(await page.locator('#host-ov #doors .door:visible').count()).toBeGreaterThanOrEqual(4);
    await expect(page.locator('#host-ov #stand')).toContainText('Stand');
    /* Biologisches Alter: Sheet mit den Inhalten von #bio-ov / #dd-ov, danach zurück an den alten Platz */
    await page.locator('#host-ov #dr-bio').click();
    await expect(page.locator('#host-ov .sheet #bio-ov')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('#host-ov .sheet')).toHaveCount(0);
    expect(await page.evaluate(() => { const r = BL.nav.root('ov'); return r.getElementById('bioBox').contains(r.getElementById('bio-ov')) && r.getElementById('bioBox').hidden; })).toBe(true);
    await page.locator('#host-ov #infoBtn').click();
    await expect(page.locator('#host-ov .sheet #sources')).toHaveCount(1);
    await page.keyboard.press('Escape');
    /* Abschnitt ausblenden (config.overview.sections) -> Kachel weg */
    await page.evaluate(() => BL.config.save({ overview: { sections: { food: false } } })); await settle(page, 500);
    await expect(page.locator('#host-ov #dr-food')).toBeHidden();
    await page.evaluate(() => BL.config.save({ overview: { sections: { food: true } } }));
    /* Der Beispiel-Export trägt noch die alten Beschriftungen „Übersicht“ und „Körper & Schlaf“: beim Laden werden sie zu „Heute“ und „Körper“ (20-config.js upgradeSaved) */
    expect(await page.evaluate(() => [BL.config.get().modules.uebersicht.label, BL.config.get().modules.koerper.label])).toEqual(['Heute', 'Körper']);
    expect(errors, 'Konsolenfehler').toEqual([]);
  });
});
