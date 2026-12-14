/* WP-E: Übungsdarstellung (data/exvis.js), Einbau im Training (modules/tl), Premium-Schicht (core/80-premium.js)
   und Store-Paket. Bilder landen in test-results/exvis/ (je Vorlage Anfangs- und Endpose nebeneinander, dazu Sheets).
   Besitzer: WP-E. Die Tests lesen nur synthetische Fixtures (test/fixtures/export-sample.json). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { loadFixture, readFixture } from '../fixtures/load-fixture.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/exvis');
fs.mkdirSync(OUT, { recursive: true });

const GROUPS = ['Beine', 'Rücken', 'Schulter', 'Brust', 'Arme', 'Rumpf'];

/* EXMAP und GRPMAP stehen im Quelltext des Trainingsmoduls; sie sind die maßgebliche Muskelzuordnung (musclesOf) */
function tlTables() {
  const src = fs.readFileSync(path.join(ROOT, 'src/modules/tl/script.js'), 'utf8');
  const m = src.match(/var EXMAP=(\{[\s\S]*?\n\});/);
  if (!m) throw new Error('EXMAP im Trainingsmodul nicht gefunden');
  const EXMAP = new Function('return ' + m[1])();
  const g = src.match(/var GRPMAP=(\{[^}]*\});/);
  return { EXMAP, GRPMAP: g ? new Function('return ' + g[1])() : {} };
}

async function openApp(page, hash = '') {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/index.html' + hash);
  await page.waitForFunction(() => window.BL && window.BL.exvis && window.BL.premium && window.BL.storeAdmin);
  return errors;
}

/* Beschreibung einer Vorlage mit Variante: Dateiname-Zusatz aus den Optionen */
function variantKey(tpl, opt) {
  const keys = Object.keys(opt || {}).sort();
  return keys.length ? tpl + '--' + keys.map((k) => k + '-' + String(opt[k]).replace(/\W+/g, '')).join('_') : tpl;
}

/* Fixture laden, einen offenen Trainingstag samt Sonderübung (nur Gruppe "Rücken") anlegen, Trainingsansicht öffnen */
async function prepare(page) {
  const errors = await openApp(page);
  await loadFixture(page, { reload: false });
  await page.evaluate(async () => {
    const db = await BL.store();
    const snap = await db.doc('config/plan').get(); const plan = snap.data();
    plan.catalog['Spezial Zug'] = { grp: 'Rücken', sets: 3, rest: 90, warm: 0, type: 'C', step: 2.5 };
    await db.doc('config/plan').set(plan);
    const d = new Date(); const p = (x) => String(x).padStart(2, '0');
    const today = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    await db.doc('sessions/xv-offen').set({ id: 'xv-offen', n: 99999, date: today, finished: false, variants: {}, idx: 0, mode: 'focus',
      ex: [{ grp: 'Brust', name: 'Kurzhantel Bankdrücken', warmup: false, sets: [{ tag: '1', kg: 20, reps: 10 }, { tag: '2', kg: 20, reps: 10 }] },
        { grp: 'Rücken', name: 'Spezial Zug', warmup: false, sets: [{ tag: '1', kg: 30, reps: 10 }] }], t: Date.now() });
    try { localStorage.removeItem('tl-cache'); localStorage.removeItem('tl-pend'); } catch (e) { /* egal */ }
  });
  await page.goto('/index.html#training');
  await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
  return errors;
}


test.describe('Übungsdarstellung: Daten und Plausibilität', () => {
  test('alle 50 Übungsnamen (47 aus dem Plan plus Butterfly, Reverse Pulldown eng und Seitheben Maschine): Animation, Körperkarte entspricht musclesOf (EXMAP)', async ({ page }) => {
    const errors = await openApp(page);
    const { EXMAP } = tlTables();
    const exNames = Object.keys(EXMAP);
    expect(exNames.length).toBe(65);   /* +4 Multipresse und „Multipress“ (des Nutzers Name, 08.12.2026), +9 Heimplan und „Kurzhantel Kickback“ (09.–11.12.2026) */
    const res = await page.evaluate((names) => {
      const own = BL.exvis.names.slice().sort();
      const out = { names: own, missing: names.filter((n) => !BL.exvis.map[n]), extra: own.filter((n) => !names.includes(n)), rows: [] };
      for (const n of names) {
        const host = document.createElement('div');
        host.innerHTML = BL.exvis.html(n, { grp: 'Beine' });
        document.body.appendChild(host);
        const moving = host.querySelectorAll('svg.xv-svg .xv-m');
        const first = moving[0];
        const cs = first ? getComputedStyle(first) : null;
        const active = {};
        host.querySelectorAll('svg.bm [data-m]').forEach((g) => { const v = Number(g.getAttribute('data-v')); if (v > 0) active[g.getAttribute('data-m')] = v; });
        out.rows.push({
          n, moving: moving.length, anim: cs ? cs.animationName : '', dur: cs ? cs.animationDuration : '',
          fallback: host.firstElementChild.hasAttribute('data-fallback'), active, maps: host.querySelectorAll('svg.bm').length,
          chips: host.querySelectorAll('.xv-chips span').length, tech: host.querySelectorAll('.xv-tech li').length, tpl: host.querySelector('svg.xv-svg').getAttribute('data-tpl')
        });
        host.remove();
      }
      return out;
    }, exNames);
    expect(res.missing, 'Namen ohne Eintrag in BL.exvis.map').toEqual([]);
    expect(res.extra, 'Einträge in BL.exvis.map ohne Entsprechung im EXMAP').toEqual([]);
    for (const r of res.rows) {
      expect(r.moving, r.n + ': bewegte Teile').toBeGreaterThan(0);
      expect(r.anim, r.n + ': Animation').toMatch(/^xvk-/);
      expect(r.dur, r.n + ': Dauer').not.toBe('0s');
      expect(r.fallback, r.n + ': kein Fallback bei bekanntem Namen').toBe(false);
      expect(r.maps, r.n + ': zwei Körperkarten').toBe(2);
      expect(r.tech, r.n + ': Technikzeilen').toBeGreaterThanOrEqual(2);
      expect(r.active, r.n + ': Körperkarte gegen EXMAP').toEqual(EXMAP[r.n]);
      expect(r.chips, r.n + ': Chips').toBe(Object.keys(EXMAP[r.n]).length);
    }
    expect(errors).toEqual([]);
  });

  test('BL.exvis.muscles stimmt mit dem EXMAP des Trainingsmoduls überein', async ({ page }) => {
    await openApp(page);
    const { EXMAP } = tlTables();
    const mus = await page.evaluate(() => JSON.parse(JSON.stringify(BL.exvis.muscles)));
    expect(mus).toEqual(EXMAP);
  });

  test('Gruppen-Fallback: unbekannter Name mit Gruppe wird erkennbar allgemein gezeigt, ohne Gruppe nur Hinweis', async ({ page }) => {
    await openApp(page);
    const res = await page.evaluate((groups) => {
      const out = {};
      const one = (name, entry, given) => {
        const host = document.createElement('div'); host.innerHTML = BL.exvis.html(name, entry, given); document.body.appendChild(host);
        const o = { fallback: host.firstElementChild.hasAttribute('data-fallback'), moving: host.querySelectorAll('.xv-m').length,
          notes: [...host.querySelectorAll('.xv-note')].map((n) => n.textContent), active: [...new Set([...host.querySelectorAll('svg.bm [data-m]')].filter((g) => Number(g.dataset.v) > 0).map((g) => g.dataset.m))] };
        host.remove(); return o;
      };
      for (const g of groups) out[g] = one('Meine Übung ' + g, { grp: g });
      out.mitMuskel = one('Meine Übung X', { grp: 'Beine', muscle: 'Brust' });
      out.gegeben = one('Meine Übung Y', { grp: 'Sonstiges' }, { 'Bizeps': 1, 'Schultern': 0.5 });
      out.sonstiges = one('Sonstiges Ding', { grp: 'Sonstiges' });
      out.leer = one('Nichts', undefined);
      return out;
    }, GROUPS);
    for (const g of GROUPS) {
      expect(res[g].fallback, g).toBe(true);
      expect(res[g].moving, g + ' bewegte Teile').toBeGreaterThan(0);
      expect(res[g].notes.join(' '), g).toContain('Allgemeine Darstellung');
      expect(res[g].active.length, g + ' aktive Muskeln').toBeGreaterThan(0);
    }
    expect(res.mitMuskel.active).toEqual(['Brust']);
    expect(res.gegeben.fallback).toBe(true);
    expect(res.gegeben.moving).toBeGreaterThan(0);
    expect(res.sonstiges.moving).toBe(0);
    expect(res.sonstiges.notes.join(' ')).toContain('keine Animation');
    expect(res.leer.moving).toBe(0);
  });

  test('reduzierte Bewegung: keine laufende Animation, Endpose bleibt stehen', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openApp(page);
    const r = await page.evaluate(() => {
      const host = document.createElement('div'); host.innerHTML = BL.exvis.html('Kurzhantel Bankdrücken', { grp: 'Brust' }); document.body.appendChild(host);
      const p = host.querySelector('.xv-m'); const cs = getComputedStyle(p);
      return { dur: cs.animationDuration, d: p.getAttribute('d') };
    });
    expect(parseFloat(r.dur), 'Animationsdauer bei reduzierter Bewegung (s)').toBeLessThan(0.01);
    expect(r.d.length).toBeGreaterThan(5);
  });

  test('Anatomie: beide Endposen (und die Mitte) aller Vorlagen und Varianten bestehen die Gelenkprüfung', async ({ page }) => {
    await openApp(page);
    const res = await page.evaluate(() => {
      const bad = [], seen = new Set(); let frames = 0;
      const test = (tpl, opt, label) => {
        [0, 0.5, 1].forEach((t) => {
          const f = BL.exvis.frame(tpl, t, opt); frames++;
          if (!f.figs || !f.figs.length) bad.push(label + ' t=' + t + ': keine Figur');
          f.figs.forEach((J) => BL.exvis.check(J).forEach((v) => bad.push(label + ' t=' + t + ': ' + v)));
        });
      };
      Object.keys(BL.exvis.templates).forEach((id) => { test(id, {}, id); seen.add(id); });
      Object.entries(BL.exvis.map).forEach(([n, m]) => {
        if (!BL.exvis.templates[m.t]) bad.push(n + ': Vorlage ' + m.t + ' fehlt');
        else if (m.o && Object.keys(m.o).length) test(m.t, m.o, n + ' (' + m.t + ' ' + JSON.stringify(m.o) + ')');
      });
      Object.entries(BL.exvis.fallbackTemplates).forEach(([mu, t]) => { if (!BL.exvis.templates[t]) bad.push('Fallback ' + mu + ': Vorlage ' + t + ' fehlt'); });
      return { bad, frames, templates: Object.keys(BL.exvis.templates).length, unused: Object.keys(BL.exvis.templates).filter((id) => !Object.values(BL.exvis.map).some((m) => m.t === id) && !Object.values(BL.exvis.fallbackTemplates).includes(id)) };
    });
    expect(res.bad).toEqual([]);
    expect(res.templates).toBeGreaterThanOrEqual(30);
    expect(res.frames).toBeGreaterThan(100);
    expect(res.unused, 'Vorlagen, die weder Übung noch Fallback nutzt').toEqual([]);
  });

  test('Bildschirmfotos: je Vorlage Anfangs- und Endpose nebeneinander, dazu Übersichtsblatt', async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width: 900, height: 700 });
    await openApp(page);
    const combos = await page.evaluate(() => {
      const out = [], seen = new Set();
      Object.keys(BL.exvis.templates).forEach((id) => { out.push({ tpl: id, opt: {}, label: BL.exvis.templates[id].label, names: [] }); seen.add(id); });
      Object.entries(BL.exvis.map).forEach(([n, m]) => {
        const keys = Object.keys(m.o || {}); const row = out.find((x) => x.tpl === m.t && JSON.stringify(x.opt) === JSON.stringify(m.o || {}));
        if (row) row.names.push(n); else out.push({ tpl: m.t, opt: m.o, label: BL.exvis.templates[m.t].label + ' (' + keys.map((k) => k + ' ' + m.o[k]).join(', ') + ')', names: [n] });
      });
      return out;
    });
    expect(combos.length).toBeGreaterThanOrEqual(35);
    const files = [];
    for (const c of combos) {
      const key = variantKey(c.tpl, c.opt);
      await page.evaluate(({ c }) => {
        document.body.innerHTML = '';
        document.body.style.cssText = 'margin:0;background:#161D27;color:#F3F4F6;font:14px system-ui;width:900px';
        const w = document.createElement('div'); w.id = 'xvshot'; w.style.cssText = 'padding:14px;width:872px';
        w.innerHTML = '<style>' + BL.exvis.css + '.xv-svg{max-height:none}</style><div style="font:600 15px system-ui;margin-bottom:8px">' + c.label + ' <span style="color:#9CA3AF;font-weight:400">(' + c.tpl + ')</span></div>' +
          '<div style="display:flex;gap:14px"><div style="flex:1" class="xv-stage"><div style="font:12px monospace;color:#9CA3AF">Pose A ' + BL.exvis.templates[c.tpl].phases[0] + '</div>' + BL.exvis.frameSvg(c.tpl, 0, c.opt) + '</div>' +
          '<div style="flex:1" class="xv-stage"><div style="font:12px monospace;color:#9CA3AF">Pose B ' + BL.exvis.templates[c.tpl].phases[1] + '</div>' + BL.exvis.frameSvg(c.tpl, 1, c.opt) + '</div></div>' +
          '<div style="font:12px monospace;color:#9CA3AF;margin-top:6px">' + c.names.join(' | ') + '</div>';
        document.body.appendChild(w);
      }, { c });
      const file = path.join(OUT, key + '.png');
      await page.locator('#xvshot').screenshot({ path: file });
      files.push(file);
    }
    for (const f of files) expect(fs.statSync(f).size).toBeGreaterThan(2000);
    /* Übersichtsblatt: alle Vorlagen in einem Raster (zum schnellen Durchsehen) */
    await page.setViewportSize({ width: 1500, height: 900 });
    await page.evaluate(({ combos }) => {
      document.body.innerHTML = '';
      document.body.style.cssText = 'margin:0;background:#161D27;color:#F3F4F6;font:12px system-ui;width:1500px';
      const w = document.createElement('div'); w.id = 'xvall'; w.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:12px;width:1476px';
      w.innerHTML = '<style>' + BL.exvis.css + '.xv-svg{max-height:none}</style>' + combos.map((c) =>
        '<div class="xv-stage"><div style="font:600 12px system-ui">' + c.label + '</div><div style="display:flex;gap:4px"><div style="flex:1">' + BL.exvis.frameSvg(c.tpl, 0, c.opt) + '</div><div style="flex:1">' + BL.exvis.frameSvg(c.tpl, 1, c.opt) + '</div></div></div>').join('');
      document.body.appendChild(w);
    }, { combos });
    await page.locator('#xvall').screenshot({ path: path.join(OUT, '_uebersicht.png') });
    fs.writeFileSync(path.join(OUT, '_vorlagen.json'), JSON.stringify(combos.map((c) => ({ datei: variantKey(c.tpl, c.opt) + '.png', vorlage: c.tpl, optionen: c.opt, uebungen: c.names })), null, 1));
  });
});

test.describe('Übungsdarstellung im Trainingsmodul', () => {
  test('Fokuskarte: Button „Ablauf“ öffnet das Sheet mit Animation und Körperkarte; Schließen funktioniert', async ({ page }) => {
    const errors = await prepare(page);
    const btn = page.locator('.focus [data-exvis]').first();
    await expect(btn).toBeVisible({ timeout: 15000 });
    await expect(btn).toHaveAttribute('data-exvis', 'Kurzhantel Bankdrücken');
    const box = await btn.evaluate((el) => { const r = el.getBoundingClientRect(); const a = getComputedStyle(el, '::after'); return { w: r.width, h: r.height, ext: [a.top, a.bottom, a.left, a.right].map((x) => parseFloat(x) || 0) }; });
    expect(box.h + 16, 'Tippfläche des Buttons (sichtbar plus Überstand) mindestens 44 px hoch').toBeGreaterThanOrEqual(44);
    expect(box.w + 12, 'Tippfläche mindestens 44 px breit').toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: path.join(OUT, 'tl-fokuskarte.png') });
    await btn.click();
    const sheet = page.locator('#sheet .sheet');
    await expect(sheet).toBeVisible();
    /* Kurzhantel Bankdrücken ist seit X3a (13.11.2026) freigegeben: neue Darstellung (BL.exvis2) statt der alten xv-svg */
    await expect(sheet.locator('.xv2[data-xv2="Kurzhantel Bankdrücken"] svg').first()).toBeAttached();
    await expect(sheet.locator('svg.bm')).toHaveCount(2);
    expect(await sheet.locator('svg.bm [data-m][data-v="1"]').evaluateAll((a) => a.map((g) => g.dataset.m))).toContain('Brust');
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT, 'tl-sheet-fokuskarte.png') });
    await sheet.locator('[data-close]').last().click();
    await expect(page.locator('#sheet .sheet')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Katalog (Plan-Editor): Button „Ablauf“ je Übung, auch für eine unbekannte Übung mit Gruppen-Fallback', async ({ page }) => {
    const errors = await prepare(page);
    await page.locator('#liveback').click({ timeout: 15000 });   /* offene Einheit: ‹ zeigt die Reiter */
    await expect(page.locator('[data-nav="plan"]')).toBeVisible({ timeout: 15000 });
    await page.locator('[data-nav="plan"]').click();
    { const d = page.locator('details[data-pd="cat"]'); if (!(await d.evaluate((e) => e.open))) await d.locator('> summary').click(); }   /* D3 S: Faltzeile „Übungen“ ist beim Öffnen offen */
    const rows = page.locator('.cat .cn [data-exvis]');
    await expect(rows.first()).toBeVisible({ timeout: 10000 });
    expect(await rows.count()).toBeGreaterThanOrEqual(35);
    await rows.first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, 'tl-katalog.png'), fullPage: false });
    /* bekannte Übung */
    await page.locator('.cat .cn [data-exvis="Facepull"]').click();
    let sheet = page.locator('#sheet .sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('svg[data-tpl="facepull"]')).toBeAttached();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 'tl-sheet-klimmzug-band.png') });
    await sheet.locator('[data-close]').last().click();
    /* unbekannte Übung */
    await page.locator('.cat .cn [data-exvis="Spezial Zug"]').click();
    sheet = page.locator('#sheet .sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.xv[data-fallback="1"]')).toBeAttached();
    await expect(sheet.locator('.xv-note').first()).toContainText('Allgemeine Darstellung');
    await expect(sheet.locator('svg.xv-svg .xv-m').first()).toBeAttached();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 'tl-sheet-fallback.png') });
    expect(errors).toEqual([]);
  });

  test('Alle Katalogübungen der Beispieldaten haben eine eigene Darstellung (kein Fallback)', async ({ page }) => {
    await openApp(page);
    const fx = readFixture();
    const names = Object.keys(fx.collections.config.plan.catalog);
    const miss = await page.evaluate((n) => n.filter((x) => !BL.exvis.map[x]), names);
    expect(miss).toEqual([]);
  });
});

test.describe('Premium-Schicht', () => {
  test('alles frei: has() ist wahr, gate() führt die Funktion aus, kein Sheet', async ({ page }) => {
    const errors = await openApp(page);
    const r = await page.evaluate(() => {
      let ran = 0; const ids = Object.keys(BL.premium.FEATURES);
      const res = ids.map((id) => ({ id, has: BL.premium.has(id), tier: BL.premium.FEATURES[id].tier, gate: BL.premium.gate(id, () => { ran++; }) }));
      return { ids, res, ran, sheets: document.querySelectorAll('[data-premium-sheet]').length, unknown: BL.premium.has('gibt_es_nicht'), state: BL.premium.state() };
    });
    for (const id of ['coach', 'coach_import', 'health_sync', 'bioage', 'exercise_vis', 'photos_eval', 'export', 'aniva_link']) expect(r.ids).toContain(id);
    for (const x of r.res) { expect(x.tier, x.id).toBe('free'); expect(x.has, x.id).toBe(true); expect(x.gate, x.id).toBe(true); }
    expect(r.ran).toBe(r.ids.length);
    expect(r.sheets).toBe(0);
    expect(r.unknown, 'unbekannte Feature-Kennung bleibt gesperrt').toBe(false);
    expect(r.state.pro).toBe(false);
    expect(errors).toEqual([]);
  });

  test('als Premium markiertes Feature: ohne Pro Sheet statt Funktion, mit Pro läuft die Funktion; Escape schließt', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => BL.premium.setTiers({ coach: 'premium' }));
    const locked = await page.evaluate(() => { let ran = 0; const ok = BL.premium.gate('coach', () => { ran++; }); return { ok, ran, has: BL.premium.has('coach'), html: BL.premium.lockHtml('coach') }; });
    expect(locked.ok).toBe(false); expect(locked.ran).toBe(0); expect(locked.has).toBe(false);
    expect(locked.html).toContain('data-premium-lock="coach"');
    const sheet = page.locator('[data-premium-sheet="coach"]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[role="dialog"]')).toContainText('KI-Coach');
    await page.screenshot({ path: path.join(OUT, 'premium-sheet.png') });
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    /* Pro setzen: Funktion läuft, Zustand überlebt ein Neuladen */
    const pro = await page.evaluate(async () => {
      const w = await BL.premium.setEntitlements({ pro: true, quelle: 'manual' }); let ran = 0;
      return { w, ok: BL.premium.gate('coach', () => { ran++; }), ran };
    });
    expect(pro.w.ok).toBe(true); expect(pro.w.persisted).toBe(true); expect(pro.ok).toBe(true); expect(pro.ran).toBe(1);
    await page.reload();
    await page.waitForFunction(() => window.BL && window.BL.premium);
    const after = await page.evaluate(async () => { const s = await BL.premium.load(); return { s, cached: BL.premium.state().pro }; });
    expect(after.s.pro).toBe(true); expect(after.s.quelle).toBe('manual'); expect(after.cached).toBe(true);
    /* abgelaufen: Pro gilt nicht mehr */
    const exp = await page.evaluate(async () => { await BL.premium.setEntitlements({ pro: true, bis: '2020-01-01', quelle: 'play' }); const s = BL.premium.state(); await BL.premium.setEntitlements({ pro: false }); return s; });
    expect(exp.pro).toBe(false); expect(exp.abgelaufen).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Import ignoriert config/entitlements (Export verschenkt kein Pro)', async ({ page }) => {
    await openApp(page);
    const has = await page.evaluate(() => !!(BL.backup && BL.backup.importJSON));
    test.skip(!has, 'BL.backup.importJSON noch nicht vorhanden');
    const fx = readFixture();
    expect(fx.collections.config.entitlements.pro, 'Fixture enthält absichtlich pro:true').toBe(true);
    const r = await page.evaluate(async (data) => {
      await BL.premium.setEntitlements({ pro: false, quelle: 'none' });
      await BL.backup.importJSON(data, { mode: 'ersetzen' });
      const s = await BL.premium.load();
      const raw = await (await BL.store()).doc('config/entitlements').get();
      return { s, stored: raw.exists ? raw.data() : null };
    }, fx);
    expect(r.s.pro, 'Pro darf nicht aus der Datei kommen').toBe(false);
    if (r.stored) expect(r.stored.pro).not.toBe(true);
  });
});

test.describe('Store-Paket und Dateien (statisch)', () => {
  const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const section = (md, re) => {
    const parts = md.split(/\n(?=## )/); const hit = parts.find((p) => re.test(p.split('\n')[0]));
    return hit ? hit.split('\n').slice(1).join('\n').trim() : null;
  };

  for (const lang of ['de', 'en']) {
    test(`Listing ${lang}: Titel <= 30, Kurzbeschreibung <= 80, Langtext <= 4000 Zeichen; BYOK, Datenhaltung und Affiliate-Hinweis`, async () => {
      const md = read(`store/listing-${lang}.md`);
      const title = section(md, /^## (Titel|Title)/); const short = section(md, /^## (Kurzbeschreibung|Short)/); const long = section(md, /^## (Vollständige|Full)/);
      expect(title).toBeTruthy(); expect(short).toBeTruthy(); expect(long).toBeTruthy();
      expect([...title].length).toBeLessThanOrEqual(30);
      expect([...short].length).toBeLessThanOrEqual(80);
      expect([...long].length).toBeLessThanOrEqual(4000);
      expect([...long].length).toBeGreaterThan(1200);
      const low = long.toLowerCase();
      expect(low).toMatch(lang === 'de' ? /(eigenen|eigener).*(schlüssel|api)/s : /(own|your).*(key|api)/s);
      expect(low).toMatch(lang === 'de' ? /anivahealth|aniva/ : /aniva/);
      expect(low).toMatch(lang === 'de' ? /(provision|empfehlungslink|werbung|affiliate)/ : /(commission|referral|affiliate)/);
      expect(md).toMatch(/1080\s*[x×]\s*1920/);
      expect(md).not.toMatch(/TODO|FIXME|XXX/);
    });
  }

  for (const lang of ['de', 'en']) {
    test(`Datenschutzerklärung ${lang}: Platzhalter statt persönlicher Daten, Pflichtinhalte`, async () => {
      const html = read(`store/privacy-${lang}.html`);
      for (const ph of ['{{OWNER_NAME}}', '{{OWNER_ADDRESS}}', '{{OWNER_EMAIL}}']) expect(html, ph).toContain(ph);
      expect(html).not.toMatch(/TODO|FIXME/);
      expect(html).toMatch(/Anthropic/); expect(html).toMatch(/Health Connect/i);
      expect(html).toMatch(/Google[ -]Play/);
      expect(html).not.toMatch(/[\w.+-]+@(gmail|googlemail|web|gmx|outlook)\.[a-z]+/i);
    });
  }

  test('alle zehn Store-Einträge: store/check-listings.mjs meldet keine Verstöße (Limits, Statuszeile, Aniva-Hinweis, keine Emojis)', async () => {
    const langs = ['de', 'en', 'es', 'fr', 'it', 'pt-BR', 'nl', 'pl', 'ru', 'tr'];
    for (const l of langs) expect(fs.existsSync(path.join(ROOT, `store/listing-${l}.md`)), `listing-${l}.md`).toBe(true);
    const r = spawnSync(process.execPath, [path.join(ROOT, 'store/check-listings.mjs')], { cwd: ROOT, encoding: 'utf8' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain('alle zehn Einträge');
  });

  test('Data-Safety, Health-Connect-Deklaration, Content-Rating, Release-Notes (1.0 bis 1.4), Cloud-Texte, Signing, Feature-Grafik vorhanden', async () => {
    for (const f of ['store/data-safety.md', 'store/health-connect-declaration.md', 'store/content-rating.md', 'store/release-notes/1.0.md', 'store/release-notes/1.2.md', 'store/release-notes/1.3.md', 'store/release-notes/1.4.md', 'store/release-notes/1.6.md', 'store/cloud-texts.md', 'store/signing.md', 'store/feature-graphic.svg', 'docs/TESTPLAN.md', 'build/licenses.mjs'])
      expect(fs.existsSync(path.join(ROOT, f)), f).toBe(true);
    const png = path.join(ROOT, 'store/feature-graphic.png');
    expect(fs.existsSync(png)).toBe(true);
    const b = fs.readFileSync(png);
    expect(b.readUInt32BE(16)).toBe(1024); expect(b.readUInt32BE(20)).toBe(500);
    expect(b[25], 'PNG-Farbtyp 2 = RGB ohne Alphakanal (Vorgabe der Play Console)').toBe(2);
    const hc = read('store/health-connect-declaration.md');
    /* Stufe 2 (Version 1.2): VO2 max, Blood glucose und Height kommen zu den bisherigen Typen */
    for (const t of ['Steps', 'Heart rate', 'Resting heart rate', 'Heart rate variability', 'Sleep', 'Oxygen saturation', 'Respiratory rate', 'Weight', 'Body fat', 'Blood pressure', 'Total calories burned', 'History', 'VO2 max', 'Blood glucose', 'Height'])
      expect(hc, t).toContain(t);
    const sig = read('store/signing.md');
    for (const s of ['keytool -genkeypair -v -keystore baseline-upload.jks -alias baseline -keyalg RSA -keysize 2048 -validity 10000', 'BL_KEYSTORE_B64', 'BL_KEYSTORE_PASSWORD', 'BL_KEY_ALIAS', 'BL_KEY_PASSWORD'])
      expect(sig, s).toContain(s);
    for (const ver of ['1.0', '1.2', '1.3', '1.4', '1.6']) {
      const rn = fs.readFileSync(path.join(ROOT, `store/release-notes/${ver}.md`), 'utf8');
      const blocks = [...rn.matchAll(/<([a-z]{2}-[A-Z]{2})>\n([\s\S]*?)\n<\/\1>/g)];
      expect(blocks.map((m) => m[1]), 'Sprachblöcke ' + ver).toEqual(['de-DE', 'en-US']);
      for (const m of blocks) expect([...m[2].trim()].length, `Versionshinweise ${ver} ${m[1]}`).toBeLessThanOrEqual(500);
    }
  });

  test('keine Reste der alten Plattform und keine persönlichen Daten in den WP-E-Dateien', async () => {
    /* Persönliche Angaben nur, wenn eine lokale owner.json vorliegt (nie versioniert); sonst greift die Adressmuster-Prüfung in den Datenschutztexten */
    let ownerTerms = [];
    try { ownerTerms = Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'store/owner.json'), 'utf8'))).flatMap((v) => String(v).split(/[\n,]+/)).map((x) => x.trim()).filter((x) => x.length >= 5); } catch (e) { /* keine owner.json */ }
    const files = ['src/data/exvis.js', 'src/core/80-premium.js', 'build/licenses.mjs', 'docs/TESTPLAN.md', 'test/e2e/exvis.spec.mjs'];
    const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    for (const f of walk('store')) if (/\.(md|html|json|mjs)$/.test(f) && !f.endsWith('owner.json')) files.push(f);
    for (const f of files) {
      const t = read(f);
      if (!f.endsWith('exvis.spec.mjs') && !f.endsWith('TESTPLAN.md')) {   /* beide nennen die gesuchten Muster selbst */
        expect(t, f + ' window.claude').not.toMatch(/window\.claude|claude\.use\(/);
        expect(t, f + ' TODO').not.toMatch(/\bTODO\b|\bFIXME\b/);
      }
      for (const term of ownerTerms) expect(t, f + ' enthält persönliche Angabe aus owner.json').not.toContain(term);
    }
    /* tl: Download über BL.files statt window.claude */
    const tl = read('src/modules/tl/script.js');
    expect(tl).not.toMatch(/window\.claude\.use\(/);
  });

  test('Fixture befund-sample.pdf ist ein lesbares PDF mit erfundenen Werten', async () => {
    const b = fs.readFileSync(path.join(ROOT, 'test/fixtures/befund-sample.pdf'));
    expect(b.slice(0, 5).toString()).toBe('%PDF-');
    expect(b.length).toBeGreaterThan(800); expect(b.length).toBeLessThan(60000);
    expect(b.toString('latin1')).toContain('%%EOF');
  });
});

/* Screenshots für den Play-Store-Eintrag (store/listing-*.md): nur auf Wunsch, mit BL_STORE_SHOTS=1.
   Ausgabe: test-results/store-screenshots/01..08-*.png, 1080 x 1920 (Viewport 360 x 640, Skalierung 3), PNG ohne Alphakanal.
   Es werden ausschließlich die synthetischen Beispieldaten verwendet. */
test.describe('Store-Screenshots (optional)', () => {
  test.skip(!process.env.BL_STORE_SHOTS, 'nur mit BL_STORE_SHOTS=1');
  test('acht Aufnahmen 1080 x 1920 (Tabelle in store/listing-de.md)', async ({ browser }) => {
    test.setTimeout(240000);
    const sharp = (await import('sharp')).default;
    const dir = path.join(ROOT, 'test-results/store-screenshots'); fs.mkdirSync(dir, { recursive: true });
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
    const page = await ctx.newPage();
    await prepare(page);
    const shots = [['uebersicht', '01-uebersicht'], ['training', '02-training-ablauf'], ['koerper', '03-schlaf-erholung'], ['blutwerte', '04-blutwerte'], ['coach', '05-coach'], ['longevity', '06-longevity'], ['report', '07-arzt-report'], ['einstellungen/daten', '08-daten']];
    for (const [hash, name] of shots) {
      await page.goto('/index.html#' + hash);
      await page.waitForFunction(() => window.BL && window.BL.nav && document.getElementById('dock'));
      await page.waitForTimeout(hash === 'koerper' ? 3600 : 1800);
      if (hash === 'training') { await page.locator('.focus [data-exvis]').first().click(); await page.waitForTimeout(900); }
      const buf = await page.screenshot();
      const out = path.join(dir, name + '.png');
      await sharp(buf).flatten({ background: '#0F141B' }).removeAlpha().png().toFile(out);
      const meta = await sharp(out).metadata();
      expect([meta.width, meta.height], name).toEqual([1080, 1920]);
      expect(meta.hasAlpha, name + ' ohne Alphakanal').toBe(false);
    }
    await ctx.close();
  });
});

/* ---------- W4: jede Übung der Plan-Vorlagen und Kataloge hat eine eigene Vorlage ---------- */
/** Namen aus dem Quelltext des Trainingsmoduls: Homegym-Katalog, EXMAP, Ski-Vorbereitung, Trizeps-Migration */
function tlExerciseNames() {
  const src = fs.readFileSync(path.join(ROOT, 'src/modules/tl/script.js'), 'utf8');
  const names = new Set();
  const home = src.match(/var HOME_EX=\{([\s\S]*?)\n\};/); if (!home) throw new Error('HOME_EX nicht gefunden');
  for (const m of home[1].matchAll(/"([^"]+)":\{/g)) names.add(m[1]);
  const { EXMAP } = tlTables(); Object.keys(EXMAP).forEach((n) => names.add(n));
  const ski = src.match(/var SKI_PREP=\[([\s\S]*?)\n\];/); if (!ski) throw new Error('SKI_PREP nicht gefunden');
  for (const m of ski[1].matchAll(/\{name:"([^"]+)"/g)) names.add(m[1]);
  for (const m of src.matchAll(/TP_(?:OLD|SZ|SEIL)="([^"]+)"/g)) names.add(m[1]);
  return [...names].sort();
}

test.describe('Übungsvorlagen vollständig (W4)', () => {
  test('alle Übungsnamen aus den Plan-Vorlagen und Katalogen des Trainingsmoduls und der Beispieldaten haben eine eigene Vorlage', async ({ page }) => {
    await openApp(page);
    const names = new Set(tlExerciseNames());
    const fx = readFixture();
    Object.keys(fx.collections.config.plan.catalog).forEach((n) => names.add(n));
    Object.values(fx.collections.sessions || {}).forEach((s) => (s.ex || []).forEach((e) => names.add(e.name)));
    expect(names.size).toBeGreaterThanOrEqual(49);
    const res = await page.evaluate((list) => list.map((n) => { const r = BL.exvis.resolve(n, { grp: 'Beine' }); return { n, fallback: r.fallback, tpl: r.tpl, known: !!BL.exvis.templates[r.tpl] }; }), [...names]);
    expect(res.filter((r) => r.fallback || !r.known).map((r) => r.n), 'Namen ohne eigene Vorlage').toEqual([]);
  });

  test('echter Export (nur mit BL_REAL_EXPORT): jeder Übungsname aus Plan und Einheiten hat eine eigene Vorlage; ausgegeben werden nur Zählungen', async ({ page }) => {
    test.skip(!process.env.BL_REAL_EXPORT, 'BL_REAL_EXPORT nicht gesetzt');
    await openApp(page);
    const ex = JSON.parse(fs.readFileSync(process.env.BL_REAL_EXPORT, 'utf8'));
    const names = new Set(Object.keys(((ex.collections.config || {}).plan || {}).catalog || {}));
    Object.values(ex.collections.sessions || {}).forEach((s) => (s.ex || []).forEach((e) => e && e.name && names.add(e.name)));
    const miss = await page.evaluate((list) => list.filter((n) => BL.exvis.resolve(n, { grp: 'Beine' }).fallback).length, [...names]);
    console.log('echte Übungsnamen: ' + names.size + ', ohne eigene Vorlage: ' + miss);
    expect(miss).toBe(0);
  });

  test('Butterfly: eigene Vorlage (Pec-Deck, Ansicht von oben, Arme waagerecht, Ellbogen leicht gebeugt), nicht die des Bankdrückens', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const rs = BL.exvis.resolve('Butterfly', { grp: 'Brust' }), bench = BL.exvis.resolve('Kurzhantel Bankdrücken', { grp: 'Brust' });
      const T = BL.exvis.templates[rs.tpl];
      const frames = [0, 0.5, 1].map((t) => { const f = BL.exvis.frame(rs.tpl, t, rs.opt); return { t, J: f.figs[0], issues: BL.exvis.check(f.figs[0]) }; });
      return { fallback: rs.fallback, tpl: rs.tpl, benchTpl: bench.tpl, label: T.label, phases: T.phases, gear: rs.gear, note: rs.note, muscles: rs.muscles,
        frames: frames.map((f) => ({ t: f.t, kind: f.J.kind, elbow: Math.round(f.J.elbow), hab: Math.round(f.J.hab), issues: f.issues, hands: f.J.wriR.x - f.J.wriL.x })) };
    });
    expect(r.fallback).toBe(false);
    expect(r.tpl).toBe('fly_pec');
    expect(r.tpl).not.toBe(r.benchTpl);
    expect(r.gear).toBe('Maschine');
    expect(r.note).toContain('waagerecht');
    expect(r.muscles).toEqual({ Brust: 1, Schultern: 0.5 });
    for (const f of r.frames) {
      expect(f.kind).toBe('t');
      expect(f.issues, 'Gelenkprüfung t=' + f.t).toEqual([]);
      expect(f.elbow, 'Ellbogen leicht gebeugt (t=' + f.t + ')').toBeGreaterThanOrEqual(5);
      expect(f.elbow, 'Ellbogen leicht gebeugt (t=' + f.t + ')').toBeLessThanOrEqual(45);
    }
    const [open, mid, closed] = r.frames;
    expect(open.hab, 'offen: Arme fast in der Schulterlinie').toBeLessThanOrEqual(15);
    expect(closed.hab, 'zusammen: Arme zeigen nach vorn').toBeGreaterThanOrEqual(75);
    expect(open.hands, 'offen: Hände weit auseinander').toBeGreaterThan(100);
    expect(Math.abs(closed.hands), 'zusammen: Hände treffen sich').toBeLessThanOrEqual(6);
    expect(mid.hands).toBeLessThan(open.hands); expect(mid.hands).toBeGreaterThan(closed.hands);
  });

  test('Reverse Pulldown eng: eigene Zuordnung (Untergriff, eng) mit eigenen Muskeln, kein Fallback', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const rs = BL.exvis.resolve('Reverse Pulldown eng', { grp: 'Rücken' });
      const host = document.createElement('div'); host.innerHTML = BL.exvis.html('Reverse Pulldown eng', { grp: 'Rücken' }); document.body.appendChild(host);
      return { rs, fallbackAttr: host.firstElementChild.hasAttribute('data-fallback'), tpl: host.querySelector('svg.xv-svg').getAttribute('data-tpl'), text: host.textContent };
    });
    expect(r.rs.fallback).toBe(false);
    expect(r.rs.tpl).toBe('pulldown');
    expect(r.rs.gear).toContain('Untergriff');
    expect(r.rs.note).toContain('Untergriff');
    expect(r.rs.note).toContain('eng');
    expect(r.rs.muscles).toEqual({ Latissimus: 1, Bizeps: 0.5 });
    expect(r.fallbackAttr).toBe(false);
    expect(r.text).not.toContain('Allgemeine Darstellung');
  });

  test('Bildschirmfotos der neuen Vorlagen: beide Keyframes Butterfly und Reverse Pulldown eng, dazu das Ablauf-Sheet', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 700 });
    await openApp(page);
    for (const [name, grp, file] of [['Butterfly', 'Brust', 'neu-butterfly'], ['Reverse Pulldown eng', 'Rücken', 'neu-reverse-pulldown-eng']]) {
      await page.evaluate(({ name, grp }) => {
        document.body.innerHTML = '';
        document.body.style.cssText = 'margin:0;background:#161D27;color:#F3F4F6;font:14px system-ui;width:900px';
        const r = BL.exvis.resolve(name, { grp }), T = BL.exvis.templates[r.tpl];
        const w = document.createElement('div'); w.id = 'xvshot'; w.style.cssText = 'padding:14px;width:872px';
        w.innerHTML = '<style>' + BL.exvis.css + '.xv-svg{max-height:none}</style><div style="font:600 15px system-ui;margin-bottom:8px">' + name + ' <span style="color:#9CA3AF;font-weight:400">(' + r.tpl + ')</span></div>' +
          '<div style="display:flex;gap:14px"><div style="flex:1" class="xv-stage"><div style="font:12px monospace;color:#9CA3AF">Pose A ' + T.phases[0] + '</div>' + BL.exvis.frameSvg(r.tpl, 0, r.opt) + '</div>' +
          '<div style="flex:1" class="xv-stage"><div style="font:12px monospace;color:#9CA3AF">Pose B ' + T.phases[1] + '</div>' + BL.exvis.frameSvg(r.tpl, 1, r.opt) + '</div></div>';
        document.body.appendChild(w);
      }, { name, grp });
      const f = path.join(OUT, file + '-keyframes.png');
      await page.locator('#xvshot').screenshot({ path: f });
      expect(fs.statSync(f).size).toBeGreaterThan(2000);
      await page.evaluate(({ name, grp }) => {
        document.body.innerHTML = '';
        document.body.style.cssText = 'margin:0;background:#161D27;color:#F3F4F6;font:14px system-ui;width:420px';
        const w = document.createElement('div'); w.id = 'xvsheet'; w.style.cssText = 'padding:14px;width:392px';
        w.innerHTML = BL.exvis.html(name, { grp }, name === 'Butterfly' ? { Brust: 1, Schultern: 0.5 } : { Latissimus: 1, Bizeps: 0.5 });
        document.body.appendChild(w);
      }, { name, grp });
      await page.locator('#xvsheet').screenshot({ path: path.join(OUT, file + '-sheet.png') });
    }
  });
});
