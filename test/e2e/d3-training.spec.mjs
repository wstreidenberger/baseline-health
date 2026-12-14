/* Design 2.0, Stufe D3 Paket T (docs/PLAN-2.0-DESIGN-D3.md, „Bauplan Paket T“): Training im Tagesuhr-Aufbau.
   Geprüft: Absicherung gegen Schreiben in der falschen Zeile, Myo-Reps-Knopf, Kopf der Übung, Dock aus in der Einheit.
   Feste Uhr, synthetische Daten (Fixture des Repos). */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const TL = '#host-tl';
const NOW = '2026-11-10T11:00:00+01:00';

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(o.now || NOW));
  await page.setViewportSize({ width: o.size || 375, height: o.h || 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.i18n && BL.i18n.isReady());
  if (o.empty) await page.evaluate(() => BL.storeAdmin.clearAll()); else await loadFixture(page, { reload: false });
  await page.evaluate(async ([theme, lang]) => {
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); localStorage.setItem('bl.theme', theme || 'dark'); } catch (e) { /* egal */ }
    await BL.config.load(); await BL.config.save({ tl: { vorfrage: false }, lang: lang || 'auto' });
  }, [o.theme, o.lang || null]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
  return errors;
}
const go = async (page, sub) => {
  await page.evaluate((s) => BL.nav.go('training', s ? { sub: s } : undefined), sub || null);
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt|Loading/.test(r.getElementById('view').textContent); }, null, { timeout: 15000 });
  await page.waitForTimeout(500);
};
const tl = (page) => page.locator(TL);
const goHome = async (page) => { await go(page); if (await tl(page).locator('[data-wz-cancel]').isVisible()) { await tl(page).locator('[data-wz-cancel]').click(); await page.waitForTimeout(400); } if (await tl(page).locator('#liveback').isVisible()) { await tl(page).locator('#liveback').click(); await page.waitForTimeout(400); } };
/** Einheit starten: Vorbereitung öffnen, dann „Training starten“ in der Leiste */
async function beginSession(page) {
  await go(page);
  { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click();
  await tl(page).locator('#b-start').click();
  await expect(tl(page).locator('#liveh')).toBeVisible();
}
const rootEval = (page, fn, arg) => page.evaluate(([f, a]) => { const r = BL.nav.root('tl'); return (new Function('r', 'a', 'return (' + f + ')(r,a)'))(r, a); }, [fn.toString(), arg]);

test.describe('Training 2.0', () => {
  test('T1 Falsche Zeile: Haken, Feld, Löschen und Drop einer Zeile aus der vorigen Übung schreiben nichts', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await beginSession(page);
    /* Zeile der ersten Übung festhalten (Kopie mit data-e/data-en), dann zur zweiten Übung wechseln */
    const info = await rootEval(page, (r) => {
      const row = r.querySelector('.focus .set'); window.__stale = row.outerHTML;
      return { e: row.dataset.e, en: row.dataset.en, s: row.dataset.s, n: r.querySelectorAll('.focus .set').length };
    });
    expect(info.e).toBe('0'); expect(info.en).toBeTruthy();
    await tl(page).locator('#b-next').click();
    await expect(tl(page).locator('#livepos')).toContainText('Übung 2 von');
    const before = await rootEval(page, (r) => ({ n: r.querySelectorAll('.focus .set:not(.stale)').length, on: r.querySelectorAll('.focus .set.on').length, e: r.querySelector('.focus .set').dataset.e }));
    expect(before.e).toBe('1'); expect(before.on).toBe(0);
    /* veraltete Zeile in die Ansicht der zweiten Übung hängen und bedienen */
    let hit = true;
    for (const act of ['[data-chk]', '[data-del]', '[data-drop]', '[data-tag]', 'input:input']) {
      await rootEval(page, (r) => { r.querySelectorAll('.stale').forEach((x) => x.remove()); const host = r.querySelector('.focus .sets'); host.insertAdjacentHTML('afterbegin', window.__stale.replace('class="set', 'class="stale set')); });
      if (act === 'input:input') {
        await rootEval(page, (r) => { const i = r.querySelector('.stale [data-f="reps"]'); i.value = '77'; i.dispatchEvent(new Event('input', { bubbles: true })); });
      } else {
        hit = await rootEval(page, (r, a) => { const b = r.querySelector('.stale ' + a); if (b) b.click(); return !!b; }, act);
        if (!hit) { expect(act, 'Knopf fehlt in der Zeile der ersten Übung').toBe('[data-drop]'); continue; }
      }
      await page.waitForTimeout(150);
      const after = await rootEval(page, (r) => ({ n: r.querySelectorAll('.focus .set:not(.stale)').length, on: r.querySelectorAll('.focus .set.on').length, stale: r.querySelectorAll('.stale').length, vals: [...r.querySelectorAll('.focus .set:not(.stale) [data-f="reps"]')].map((i) => i.value), drops: r.querySelectorAll('.focus .set [data-d]').length }));
      expect(after.n, act + ': Satzzahl').toBe(before.n);
      expect(after.on, act + ': nichts abgehakt').toBe(0);
      expect(after.vals.includes('77'), act + ': keine Wiederholungen geschrieben').toBe(false);
      expect(after.drops, act + ': kein Drop').toBe(0);
      expect(after.stale, act + ': neu gezeichnet (veraltete Zeile weg)').toBe(0);
    }
    /* gespeichert wird nichts Falsches: nach dem Speichern hat keine Übung abgehakte Sätze */
    await page.waitForTimeout(1200);
    const saved = await page.evaluate(async () => { const d = await BL.store(''); const q = await d.collection('sessions').get(); return q.docs.map((x) => x.data()).filter((s) => !s.finished).map((s) => s.ex.map((e) => e.sets.filter((z) => z.done).length)); });
    for (const s of saved) expect(s.every((n) => n === 0)).toBe(true);
    /* und die richtige Zeile funktioniert weiter */
    await tl(page).locator('.focus .set').first().locator('[data-f="reps"]').fill('8');
    await tl(page).locator('.focus .set').first().locator('[data-f="kg"]').fill('20');
    await tl(page).locator('.focus .set').first().locator('[data-chk]').click();
    await expect(tl(page).locator('.focus .set.on')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('T2 Myo-Reps-Knopf mit ganzen Schlüsseln (de, en) und keine abgeschnittenen Texte im Kopf der Übung (320, 375)', async ({ page }) => {
    test.setTimeout(120000);
    for (const size of [320, 375]) {
      const errors = await start(page, { size });
      await beginSession(page);
      /* Myo-Knopf: de */
      await expect(tl(page).locator('[data-myo]')).toHaveText(/^Myo-Reps (aus|an)$/);
      for (let i = 0; i < 4; i++) {
        const cut = await rootEval(page, (r) => {
          const out = [];
          r.querySelectorAll('.focus *, #liveh *, .pos *').forEach((el) => {
            const cs = getComputedStyle(el);
            if (!el.getClientRects().length) return;
            if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) out.push('ellipsis ' + el.tagName + '.' + el.className + ' "' + el.textContent.slice(0, 30) + '"');
            /* Zieltext: höchstens drei Zeilen, der vollständige Text steht hinter dem Info-Knopf (bleibt) */
            if ((cs.webkitLineClamp && cs.webkitLineClamp !== 'none') && el.scrollHeight > el.clientHeight + 1 && !(el.classList.contains('aimt') && cs.webkitLineClamp === '3' && r.querySelector('[data-aiminfo]'))) out.push('clamp ' + el.tagName + '.' + el.className + ' "' + el.textContent.slice(0, 30) + '"');
          });
          return out;
        });
        expect(cut, `abgeschnitten bei ${size} px, Übung ${i + 1}`).toEqual([]);
        const sw = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
        expect(sw, 'Querscroll').toBe(true);
        const nx = tl(page).locator('#b-next'); if (!(await nx.count())) break;
        await nx.click();
      }
      expect(errors).toEqual([]);
    }
  });

  test('T2b Myo-Reps-Knopf englisch: „Myo-reps on/off“', async ({ page }) => {
    test.setTimeout(120000);
    await start(page, { lang: 'en' });
    await beginSession(page);
    const t = await tl(page).locator('[data-myo]').textContent();
    expect(t).toMatch(/^Myo-reps (on|off)$/);
    await tl(page).locator('[data-myo]').click();      /* 2.37.0 (T-8): erster Tipp fragt nach, zweiter ändert */
    await tl(page).locator('[data-myo]').click();
    const t2 = await tl(page).locator('[data-myo]').textContent();
    expect(t2).toMatch(/^Myo-reps (on|off)$/); expect(t2).not.toBe(t);
  });

  test('T3 Dock aus in der Einheit, an in der Vorbereitung, sofort wieder an beim Bereichswechsel', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    const dockOn = () => page.evaluate(() => { const d = document.getElementById('dock'); const r = d.getBoundingClientRect(); return { show: getComputedStyle(d).display !== 'none' && r.height > 0, inert: !!d.inert, aria: d.getAttribute('aria-hidden'), dockh: document.documentElement.style.getPropertyValue('--dockh') }; });
    await go(page);
    await tl(page).locator('[data-go="train"]').first().click();
    await expect(tl(page).locator('#b-start')).toBeVisible();
    expect((await dockOn()).show, 'Vorbereitung: Dock an').toBe(true);
    await tl(page).locator('#b-start').click();
    await expect(tl(page).locator('#liveh')).toBeVisible();
    await expect.poll(async () => (await dockOn()).show).toBe(false);
    const off = await dockOn();
    expect(off.inert).toBe(true); expect(off.aria).toBe('true'); expect(off.dockh).toBe('0px');
    /* nicht per Tab erreichbar */
    const reach = await page.evaluate(() => { document.activeElement && document.activeElement.blur(); const tabs = [...document.querySelectorAll('#dock button')]; return tabs.some((b) => b.offsetParent !== null); });
    expect(reach, 'Dock-Knöpfe nicht sichtbar/fokussierbar').toBe(false);
    /* Leiste der Einheit sitzt am unteren Rand */
    const bar = await page.evaluate(() => { const b = BL.nav.root('tl').getElementById('bar').getBoundingClientRect(); return { bottom: Math.round(b.bottom), ih: innerHeight }; });
    expect(bar.bottom).toBe(bar.ih);
    /* „‹ Start“: Dock wieder an */
    await tl(page).locator('#liveback').click();
    await expect.poll(async () => (await dockOn()).show).toBe(true);
    expect((await dockOn()).inert).toBe(false);
    /* Einheit wieder öffnen (offene Einheit, Fortsetzen über Minileiste-Weg), dann Hash-Navigation in einen anderen Bereich */
    await page.evaluate(() => BL.nav.go('training', { sub: 'train' }));
    await expect.poll(async () => (await dockOn()).show).toBe(false);
    await page.evaluate(() => { location.hash = '#koerper'; });
    await expect.poll(async () => (await dockOn()).show).toBe(true);
    await expect(page.locator('#minibar')).toBeVisible();
    expect((await dockOn()).dockh).not.toBe('0px');
    /* Zurück über die Minileiste: Einheit, Dock aus */
    await page.locator('#minibar').click();
    await expect.poll(async () => (await dockOn()).show).toBe(false);
    /* Suche/Link auf Heute: Dock an */
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await expect.poll(async () => (await dockOn()).show).toBe(true);
    expect(errors).toEqual([]);
  });

  const HERO = `${TL} .hero-action`;
  const say = (page) => page.locator(`${HERO} .bl2-say`);
  const sm = (page) => page.locator(`${HERO} .bl2-sm`);
  const emptyApp = (page, lang) => start(page, { lang, empty: true });
  const SATZ = {
    de: { keinplan: 'Noch kein Trainingsplan.', laeuft: 'Einheit läuft.', offen: 'Einheit noch offen.', heute: 'Heute trainiert.', naechste: /^Als Nächstes: .+\.$/, plan: 'Plan erstellen', fort: 'Fortsetzen', start: 'Training starten', abschl: 'Abschließen', woche: 'Einheiten pro Woche' },
    en: { keinplan: 'No training plan yet.', laeuft: 'Session in progress.', offen: 'Session still open.', heute: 'Trained today.', naechste: /^Up next: .+\.$/, plan: 'Create plan', fort: 'Resume', start: 'Start workout', abschl: 'Close', woche: 'Sessions per week' }
  };
  for (const lang of ['de', 'en']) {
    test(`T4 Start (${lang}): Satz, Hauptaktion und Balken je Zustand`, async ({ page }) => {
      test.setTimeout(150000);
      const L = SATZ[lang];
      let errors = await start(page, { lang });
      /* 5 Fixture: nächste Einheit */
      await go(page);
      await expect(say(page)).toHaveText(L.naechste);
      expect(((await say(page).textContent()).replace(/^[^:]+:/, '').trim().split(/\s+/).length + 2), 'höchstens sechs Wörter').toBeLessThanOrEqual(6);
      await expect(page.locator(`${HERO} .bl2-btn.big`)).toContainText(L.start);
      await expect(page.locator(`${TL} .tl-cmp .bl2-cmp b`)).toHaveText(L.woche);
      await expect(page.locator(`${TL} details.pd summary`).first()).toBeVisible();
      for (const d of await page.locator(`${TL} details.pd`).all()) expect(await d.evaluate((e) => e.open), 'Faltzeilen starten zu').toBe(false);
      /* 2 läuft */
      await page.locator(`${HERO} .bl2-btn.big`).click();
      await tl(page).locator('#b-start').click();
      await expect(tl(page).locator('#liveh')).toBeVisible();
      await tl(page).locator('#liveback').click();
      await expect(say(page)).toHaveText(L.laeuft);
      await expect(sm(page)).toContainText(lang === 'de' ? /^0 von \d+ Übungen erledigt\.$/ : /^0 of \d+ exercises done\.$/);
      await expect(page.locator(`${HERO} .bl2-btn.big`)).toContainText(L.fort);
      await expect(page.locator(`${HERO} [data-closeold]`)).toHaveCount(0);
      /* 3 von früher offen: nächster Tag */
      await page.waitForTimeout(1500);
      await page.clock.setFixedTime(new Date('2026-11-11T11:00:00+01:00'));
      await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
      await goHome(page);
      await expect(say(page)).toHaveText(L.offen);
      await expect(page.locator(`${HERO} .bl2-btn.big`)).toContainText(L.fort);
      await expect(page.locator(`${HERO} [data-closeold]`)).toHaveText(L.abschl);
      expect(errors).toEqual([]);
      /* 4 heute trainiert: abgeschlossene Einheit von heute, keine offene */
      errors = await start(page, { lang, now: '2026-11-10T11:00:00+01:00' });
      await page.evaluate(async () => { const d = await BL.store(''); const q = await d.collection('sessions').get(); const src = q.docs.map((x) => x.data()).filter((x) => x.finished && !x.quick && !x.fake).sort((a, b) => b.n - a.n)[0]; const o = JSON.parse(JSON.stringify(src)); o.id = '2026-11-10-' + Date.now(); o.date = '2026-11-10'; o.n = src.n + 1; await d.doc('sessions/' + o.id).set(o); });
      await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
      await goHome(page);
      await expect(say(page)).toHaveText(L.heute);
      await expect(sm(page)).toHaveText(lang === 'de' ? /^Als Nächstes: .+\.$/ : /^Up next: .+\.$/);
      await expect(page.locator(`${HERO} .bl2-btn.big`)).toContainText(L.start);
      expect(errors).toEqual([]);
      /* 1 kein Plan */
      errors = await emptyApp(page, lang);
      await goHome(page);
      await expect(say(page)).toHaveText(L.keinplan);
      await expect(page.locator(`${HERO} .bl2-btn.big`)).toHaveText(L.plan);
      await expect(page.locator(`${HERO} [data-homestart]`)).toBeVisible();
      expect(errors).toEqual([]);
    });
  }

  const openSession = (page) => page.evaluate(async () => { await new Promise((r) => setTimeout(r, 1300)); const d = await BL.store(''); const q = await d.collection('sessions').get(); const o = q.docs.map((x) => x.data()).filter((x) => !x.finished).sort((a, b) => b.n - a.n)[0]; return JSON.parse(JSON.stringify(o)); });
  const setsOf = (sess, i = 0) => sess.ex[i].sets.map((z) => { const c = { ...z }; delete c.at; return c; });

  test('T5 Leiste: „Satz fertig“ speichert denselben Satz wie der Haken (Werte, Zeitstempel, Pause, Rückmelde-Blatt); Doppeltipp = ein Satz', async ({ page }) => {
    test.setTimeout(150000);
    const errors = await start(page);
    /* Weg A: Haken in der ersten Zeile */
    await beginSession(page);
    await expect(tl(page).locator('#b-set')).toHaveText('Satz fertig');
    await expect(tl(page).locator('#b-next')).toBeVisible();
    const rowA = tl(page).locator('.focus .set').first();
    await rowA.locator('[data-chk]').click();
    { const no = tl(page).locator('.fremd-sheet [data-fremdno]'); if (await no.count()) await no.click(); }
    await expect(tl(page).locator('#b-timer .bl2-rt.is-run')).toBeVisible();
    await expect(rowA).toHaveClass(/\bon\b/);
    const A = await openSession(page);
    expect(A.ex[0].sets[0].done).toBe(true); expect(A.ex[0].sets[0].at).toBeGreaterThan(0);
    const textA = await tl(page).locator('#b-timer').textContent();
    expect(textA).toMatch(/^\d:\d\d$/);
    /* Weg B: neue Einheit, „Satz fertig“ */
    await page.evaluate(async () => { const d = await BL.store(''); const q = await d.collection('sessions').get(); for (const x of q.docs) if (!x.data().finished) await d.doc('sessions/' + x.id).delete(); try { localStorage.removeItem('tl-open'); localStorage.removeItem('tl-pend'); localStorage.removeItem('tl-cache'); localStorage.removeItem('tl-live'); } catch (e) { /* egal */ } });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
    await beginSession(page);
    await tl(page).locator('#b-set').click();
    await expect(tl(page).locator('.focus .set.on')).toHaveCount(1);
    { const no = tl(page).locator('.fremd-sheet [data-fremdno]'); if (await no.count()) await no.click(); }
    await expect(tl(page).locator('#b-timer .bl2-rt.is-run')).toBeVisible();
    const B = await openSession(page);
    expect(B.ex[0].sets[0].at).toBeGreaterThan(0);
    expect(setsOf(B), 'gleicher gespeicherter Satz wie der Haken').toEqual(setsOf(A));
    /* Doppeltipp: zweiter Tipp innerhalb von 400 ms hakt keinen zweiten Satz ab */
    await tl(page).locator('#b-set').dblclick();
    await page.waitForTimeout(300);
    await expect(tl(page).locator('.focus .set.on')).toHaveCount(2);
    /* nach dem letzten Satz: „Weiter“; bei der letzten Übung „Einheit abschließen“ */
    while (await tl(page).locator('#b-set').count()) {
      await page.waitForTimeout(450);
      await tl(page).locator('#b-set').click();
      const no = tl(page).locator('.fremd-sheet [data-fremdno]'); if (await no.count()) await no.click();
      const fb = tl(page).locator('.fb-sheet'); if (await fb.count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
    }
    await expect(tl(page).locator('#b-next')).toHaveText('Weiter');
    expect(errors).toEqual([]);
  });

  test('T5b Leiste: Nebenknopf „Ende“ bei der letzten Übung, Listenmodus ohne „Satz fertig“', async ({ page }) => {
    test.setTimeout(150000);
    const errors = await start(page);
    await beginSession(page);
    await tl(page).locator('[data-mode]').click();
    await expect(tl(page).locator('#b-set')).toHaveCount(0);
    await expect(tl(page).locator('#b-finish')).toBeVisible();
    await tl(page).locator('[data-mode]').click();
    const n = await tl(page).locator('.segs button').count();
    await tl(page).locator('.segs button').nth(n - 1).click();
    await expect(tl(page).locator('#b-set')).toBeVisible();
    await expect(tl(page).locator('#b-finish')).toHaveText('Ende');
    await expect(tl(page).locator('#b-finish')).toHaveAttribute('aria-label', 'Einheit abschließen');
    await expect(tl(page).locator('#b-next')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  /* ---- Schritt 10: Verlauf, Vorbereitung, Plan (Sätze de/en, Faltzeilen zu), alle Ansichten, Tastatur ---- */
  const scanAll = (page) => page.evaluate(() => {
    const root = BL.nav.root('tl'), bad = [], wb = [];
    root.querySelectorAll('button,input:not([type=hidden]),select,textarea,summary').forEach((el) => {
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
      const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) return;
      if (el.closest('[hidden]') || el.closest('.hidden') || el.closest('.segs')) return;
      if (cs.clipPath === 'inset(50%)' && parseFloat(cs.opacity) === 0) return;      /* nur für Vorleser (Satz löschen per Wischen, 2.41.2) */
      const host = el.tagName === 'SUMMARY' ? el.parentElement.parentElement : el; if (host && host.closest('details:not([open])')) return;
      if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')) return;
      let w = r.width, h = r.height; const ps = getComputedStyle(el, '::after');
      if (ps.content !== 'none' && ps.position === 'absolute') { const ext = (v) => Math.max(0, -(parseFloat(v) || 0)); w += ext(ps.left) + ext(ps.right); h += ext(ps.top) + ext(ps.bottom); }
      if (w < 43.5 || h < 43.5) bad.push(el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0] + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' "' + (el.textContent || '').trim().slice(0, 24) + '"');
    });
    /* Wortbruch: Satz, Unterzeile, Knöpfe und Faltzeilen laufen nicht über ihren Block und brechen nicht mitten im Wort */
    root.querySelectorAll('.bl2-say,.bl2-sm,.bl2-btn,summary,h2').forEach((el) => {
      if (!el.getClientRects().length) return;
      const cs = getComputedStyle(el);
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') wb.push('wide ' + el.className + ' "' + el.textContent.slice(0, 24) + '"');
      if (cs.wordBreak === 'break-all') wb.push('break-all ' + el.className);
    });
    return { bad: bad.slice(0, 20), wb: wb.slice(0, 20), sw: document.documentElement.scrollWidth <= innerWidth };
  });
  const VL = {
    de: { einheiten: /^\d+ Einheiten? in \d+ Tagen?\.$/, keiner: 'Noch keine Einheit eingetragen.' },
    en: { einheiten: /^\d+ sessions? in \d+ days?\.$/, keiner: 'No session logged yet.' },
  };
  const PL = {
    de: { satz: /^(\d+ Abläufe?, \d+ Übungen?|Zyklus mit \d+ Einheiten?)\.$/, folds: ['mode', 'cat', 'blocks'] },
    en: { satz: /^(\d+ routines?, \d+ exercises?|Cycle with \d+ sessions?)\.$/, folds: ['mode', 'cat', 'blocks'] },
  };
  for (const lang of ['de', 'en']) {
    test(`T6 Verlauf, Vorbereitung und Plan (${lang}): Satz, Faltzeilen zu, Hauptaktion`, async ({ page }) => {
      test.setTimeout(150000);
      const errors = await start(page, { lang });
      await go(page);
      await tl(page).locator('[data-nav="hist"]').click(); await page.waitForTimeout(500);
      await expect(page.locator(`${TL} #view .bl2-say`).first()).toHaveText(VL[lang].einheiten);
      for (const d of await page.locator(`${TL} details.pd`).all()) expect(await d.evaluate((e) => e.open), 'Faltzeilen im Verlauf starten zu').toBe(false);
      expect(await page.locator(`${TL} #view .st`).count()).toBe(1);
      await tl(page).locator('[data-nav="home"]').click(); await page.waitForTimeout(300);
      await tl(page).locator('.hero-action [data-go="train"]').first().click();
      await expect(tl(page).locator('#b-start')).toBeVisible();
      await expect(tl(page).locator('.start h2.bl2-say')).toBeVisible();
      await expect(page.locator(`${TL} #view`)).toContainText(lang === 'de' ? /\d+ Übungen? ausgewählt\./ : /\d+ exercises? selected\./);
      await expect(page.locator(`${TL} details[data-pd="howto"] summary`)).toContainText(lang === 'de' ? 'So wählst du aus' : 'How to choose');
      expect(await page.locator(`${TL} details[data-pd="howto"]`).evaluate((e) => e.open)).toBe(false);
      await go(page, 'plan');
      await expect(page.locator(`${TL} .hero-action h2.bl2-say`)).toHaveText(PL[lang].satz);
      for (const k of PL[lang].folds) { const d = page.locator(`${TL} details[data-pd="${k}"]`); await expect(d).toHaveCount(1); expect(await d.evaluate((e) => e.open), k === 'cat' ? 'Faltzeile cat offen (D3 S, S-2: Katalog ist der Hauptinhalt des Reiters)' : `Faltzeile ${k} zu`).toBe(k === 'cat'); }
      const e2 = await start(page, { lang, empty: true });
      await goHome(page);
      await tl(page).locator('[data-nav="hist"]').click(); await page.waitForTimeout(400);
      await expect(page.locator(`${TL} #view .bl2-say`).first()).toHaveText(VL[lang].keiner);
      await expect(page.locator(`${TL} #view [data-go="train"], ${TL} #view .bl2-btn`).first()).toBeVisible();
      expect(errors).toEqual([]); expect(e2).toEqual([]);
    });
  }

  for (const [size, theme] of [[320, 'dark'], [375, 'dark'], [375, 'light'], [320, 'light']]) {
    test(`T7 Alle Ansichten bei ${size} px (${theme}): kein Querscroll, Tippziele ab 44 px, kein Wortbruch`, async ({ page }) => {
      test.setTimeout(180000);
      const errors = await start(page, { size, theme });
      const chk = async (name) => {
        await page.waitForTimeout(250);
        const r = await scanAll(page);
        expect(r.sw, name + ': Querscroll').toBe(true);
        expect(r.bad, name + ': Tippziele').toEqual([]);
        expect(r.wb, name + ': Wortbruch').toEqual([]);
      };
      await go(page); await chk('Start');
      await tl(page).locator('[data-nav="hist"]').click(); await chk('Verlauf');
      await tl(page).locator('details[data-pd="sich"] > summary').click(); await chk('Verlauf offen');
      await tl(page).locator('[data-nav="plan"]').click(); await chk('Plan');
      for (const d of await tl(page).locator('details.pd > summary').all()) await d.click();
      await chk('Plan offen');
      await tl(page).locator('[data-nav="home"]').click(); await page.waitForTimeout(300);
      await tl(page).locator('.hero-action [data-go="train"]').first().click(); await chk('Vorbereitung');
      await tl(page).locator('#b-start').click();
      await expect(tl(page).locator('#liveh')).toBeVisible(); await chk('Einheit Fokus');
      await tl(page).locator('[data-mode]').click(); await chk('Einheit Liste');
      expect(errors).toEqual([]);
    });
  }

  test('T8 Tastatur, Fokus und Minileiste: Faltzeile mit Enter und Leertaste, sichtbarer Fokus, Ring in der Minileiste, reduzierte Bewegung', async ({ page }) => {
    test.setTimeout(150000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = await start(page);
    await go(page, 'plan');
    const sum = tl(page).locator('details[data-pd="mode"] > summary');
    await sum.focus();
    const outline = await sum.evaluate((e) => { const cs = getComputedStyle(e); return cs.outlineStyle !== 'none' || cs.boxShadow !== 'none'; });
    expect(outline, 'sichtbarer Fokus an der Faltzeile').toBe(true);
    await page.keyboard.press('Enter');
    expect(await tl(page).locator('details[data-pd="mode"]').evaluate((e) => e.open)).toBe(true);
    await page.keyboard.press('Space');
    expect(await tl(page).locator('details[data-pd="mode"]').evaluate((e) => e.open)).toBe(false);
    await beginSession(page);
    await tl(page).locator('.focus .set').first().locator('[data-chk]').click();
    { const no = tl(page).locator('.fremd-sheet [data-fremdno]'); if (await no.count()) await no.click(); }
    await expect(tl(page).locator('#b-timer .bl2-rt')).toBeVisible();
    await page.evaluate(() => { location.hash = '#koerper'; });
    await expect(page.locator('#minibar')).toBeVisible();
    await expect(page.locator('#minibar .bl2-rt')).toBeVisible();
    const box = await page.locator('#minibar').boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(errors).toEqual([]);
  });

  /* Abnahme D3 T: Wochenvolumen im Verlauf (Faltzeile offen): Balken sichtbar über die Zeile, Muskelname ohne Bruch im Wort */
  for (const size of [320, 375]) {
    test(`T9 Verlauf, Wochenvolumen offen (${size} px): Balken sichtbar, Namen ohne Wortbruch`, async ({ page }) => {
      test.setTimeout(120000);
      const errors = await start(page, { size });
      await go(page, 'hist');
      await tl(page).locator('details[data-pd="vol"] > summary').click();
      const r = await page.evaluate(() => {
        const out = { rows: 0, schmal: [], bruch: [] };
        BL.nav.root('tl').querySelectorAll('.vol').forEach((v) => {
          out.rows++;
          const bar = v.querySelector('.bl2-cmp .bl2-bar'), w = v.getBoundingClientRect().width;
          if (!bar || bar.getBoundingClientRect().width < w * 0.3) out.schmal.push((v.querySelector('.bl2-cmp > b') || v).textContent + ' ' + Math.round(bar ? bar.getBoundingClientRect().width : 0) + '/' + Math.round(w));
          const b = v.querySelector('.bl2-cmp > b'); if (!b) return;
          const t = b.firstChild; if (!t) return; const re = /\S+/g; let m;
          while ((m = re.exec(t.textContent))) { const rg = document.createRange(); rg.setStart(t, m.index); rg.setEnd(t, m.index + m[0].length); const rs = [...rg.getClientRects()].filter((x) => x.width > 0); if (rs.length > 1 && Math.abs(rs[0].top - rs[rs.length - 1].top) > 4) out.bruch.push(m[0]); }
        });
        return out;
      });
      expect(r.rows, 'Zeilen im Wochenvolumen').toBeGreaterThan(5);
      expect(r.schmal, 'Balken zu schmal').toEqual([]);
      expect(r.bruch, 'Wortbruch im Muskelnamen').toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  /* D3 S Teil 0, S-1: Fokus bleibt nach „Satz fertig“ auf dem Hauptknopf der Leiste (Tastatur: Enter, Enter, Enter) */
  test('T10 Tastatur: Enter, Enter, Enter auf „Satz fertig“ hakt drei Sätze ab, der Fokus bleibt auf dem Hauptknopf', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await beginSession(page);
    await tl(page).locator('#b-set').focus();
    const foc = () => rootEval(page, (r) => { const a = r.activeElement; return a ? { id: a.id, main: a.classList.contains('main'), inBar: !!a.closest('#barin') } : null; });
    let geprueft = 0;
    for (let i = 1; i <= 3; i++) {
      await page.waitForTimeout(450);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      if (await tl(page).locator('.fremd-sheet, .fb-sheet').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }   /* Blatt („Wie war’s?“): schließen, danach steht der Fokus wieder auf dem Hauptknopf */
      await expect(tl(page).locator('.focus .set.on')).toHaveCount(i);
      const f = await foc();
      expect(f && f.inBar && f.main, 'Fokus auf dem Hauptknopf nach Satz ' + i + ': ' + JSON.stringify(f)).toBe(true);
      geprueft++;
    }
    expect(geprueft, 'drei Sätze ohne Blatt abgehakt').toBe(3);
    expect(errors).toEqual([]);
  });

  /* D3 S Teil 0, S-3 und S-6: Diagramme nach den bl2-chart-Regeln; Übungs-Detail ohne „undefined“ */
  test('T11 Diagramme (Übungs-Detail, Sparklines, Spiegel-Kurve) nach bl2-chart: Tokens, letzter Wert betont, Schnittlinie nur im Detail; Energie ohne „undefined“', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await go(page, 'hist');
    await tl(page).locator('details[data-pd="ex"] > summary').click();
    /* Sparklines: je Zeile genau ein betonter Punkt (der letzte), Linie aus dem Token */
    const sp = await rootEval(page, (r) => {
      const l = [...r.querySelectorAll('svg.spark')].filter((x) => x.querySelector('polyline'));
      return { n: l.length, ends: l.map((x) => x.querySelectorAll('.bl2-end').length), fixed: l.filter((x) => [...x.querySelectorAll('*')].some((e) => e.hasAttribute('fill') || e.hasAttribute('stroke'))).length };
    });
    expect(sp.n, 'Sparklines in der Liste').toBeGreaterThan(3);
    expect(sp.ends.every((c) => c === 1), 'nur der letzte Punkt betont: ' + JSON.stringify(sp.ends)).toBe(true);
    expect(sp.fixed, 'keine festen Farben im SVG').toBe(0);
    /* Übungs-Detail */
    await tl(page).locator('[data-hex]').first().click();
    await expect(tl(page).locator('[data-hback]')).toBeVisible();
    const d = await rootEval(page, (r) => {
      const svg = r.querySelector('svg.bl2-chart:not(.spark)'); if (!svg) return null;
      const avg = svg.querySelector('.bl2-avgl'), ends = svg.querySelectorAll('.bl2-end');
      const probe = document.createElement('span'); probe.style.color = 'var(--ok)'; r.appendChild(probe); const ok = getComputedStyle(probe).color; probe.style.color = 'var(--mu)'; const mu = getComputedStyle(probe).color; probe.remove();
      const txt = [...svg.querySelectorAll('text:not(.bl2-avgt):not(.bl2-endt)')].map((t) => getComputedStyle(t).fill);
      const tbl = (r.querySelector('table') || {}).textContent || '';
      return { avgDash: avg ? getComputedStyle(avg).strokeDasharray : null, avgStroke: avg ? getComputedStyle(avg).stroke : null, ok, mu, ends: ends.length, endText: svg.querySelectorAll('.bl2-endt').length, txtOk: txt.length > 0 && txt.every((c) => c === mu), fixed: [...svg.querySelectorAll('*')].filter((e) => e.hasAttribute('fill') || e.hasAttribute('stroke')).length, undef: /undefined|NaN/.test(r.getElementById('view').textContent), tbl: tbl.length };
    });
    expect(d, 'Diagramm im Übungs-Detail gefunden').not.toBeNull();
    expect(d.avgDash, 'Schnittlinie gestrichelt').not.toBe('none');
    expect(d.avgStroke, 'Schnittlinie in --ok').toBe(d.ok);
    expect(d.ends, 'ein betonter letzter Wert').toBe(1); expect(d.endText).toBe(1);
    expect(d.txtOk, 'Achsentext in --mu').toBe(true);
    expect(d.fixed, 'keine festen Farben').toBe(0);
    expect(d.undef, 'S-6: weder „undefined“ noch „NaN“ in der Ansicht').toBe(false);
    /* Spiegel-Kurve (Start, Faltzeile): betonter Punkt „jetzt“, keine Schnittlinie */
    await tl(page).locator('[data-nav="home"]').click();
    await tl(page).locator('details[data-pd="mus"] > summary').click();
    const sc = await rootEval(page, (r) => { const svg = r.querySelector('svg.spc'); return svg ? { cls: svg.getAttribute('class'), ends: svg.querySelectorAll('.bl2-end').length, avg: svg.querySelectorAll('.bl2-avgl').length, fixed: [...svg.querySelectorAll('*')].filter((e) => e.hasAttribute('fill') || e.hasAttribute('stroke')).length } : null; });
    expect(sc, 'Spiegel-Kurve gefunden').not.toBeNull();
    expect(sc.cls).toContain('bl2-chart'); expect(sc.ends, 'betonter Punkt „jetzt“').toBe(1); expect(sc.avg, 'keine Schnittlinie').toBe(0); expect(sc.fixed).toBe(0);
    expect(errors).toEqual([]);
  });

  test('T11b Übungs-Detail: Spalte „Energie“ zeigt „–“, wenn nichts oder kein bekannter Wert angegeben ist (de, en)', async ({ page }) => {
    test.setTimeout(120000);
    for (const lang of ['de', 'en']) {
      const errors = await start(page, { lang });
      await go(page, 'hist');
      await tl(page).locator('details[data-pd="ex"] > summary').click();
      await tl(page).locator('[data-hex]').first().click();
      await expect(tl(page).locator('[data-hback]')).toBeVisible();
      const col = await rootEval(page, (r) => [...r.querySelectorAll('table tr')].slice(1).map((tr) => tr.children[2].textContent.trim()));
      expect(col.length).toBeGreaterThan(1);
      expect(col.filter((c) => /undefined|NaN/.test(c)), 'Energie (' + lang + ')').toEqual([]);
      expect(col.every((c) => c === '–' || c.length > 0)).toBe(true);
      expect(col.some((c) => c === '–'), 'die Fixture hat Werte ohne bekannte Stufe: „–“').toBe(true);
      expect(errors).toEqual([]);
      await page.evaluate(() => { try { localStorage.removeItem('bl.lang'); } catch (e) { /* egal */ } });
    }
  });

  /* D3 S Teil 0, S-4: Verlauf, Erklärtext in einer Faltzeile, „Serie“ als Zeile der Statistik */
  for (const lang of ['de', 'en']) {
    test(`T12 Verlauf (${lang}): „So wird gerechnet“ ist eine Faltzeile (zu), „Serie“ ist eine Zeile der Statistik`, async ({ page }) => {
      test.setTimeout(90000);
      const errors = await start(page, { lang });
      await go(page, 'hist');
      await tl(page).locator('[data-stp="m"]').click();
      const w = lang === 'de' ? { fold: 'So wird gerechnet', serie: 'Serie', aus: 'unterbrochen', erkl: 'Gewicht bewegt = kg × Wdh' } : { fold: 'How it is calculated', serie: 'Streak', aus: 'broken', erkl: 'Weight moved = kg × reps' };
      const fold = tl(page).locator('details[data-pd="rechnen"]');
      await expect(fold.locator('> summary')).toContainText(w.fold);
      expect(await fold.evaluate((e) => e.open), 'Faltzeile zu').toBe(false);
      const st = await rootEval(page, (r) => { const sec = r.querySelector('section.st'); const rows = [...sec.querySelectorAll('.tl-kz')].map((x) => x.textContent); return { rows, frei: [...sec.querySelectorAll('p')].filter((p) => !p.closest('details')).map((p) => p.textContent) }; });
      expect(st.rows.some((t) => t.startsWith(w.serie)), 'Zeile „' + w.serie + '“ in der Statistik: ' + JSON.stringify(st.rows)).toBe(true);
      expect(st.frei.join(' ')).not.toContain(w.erkl);
      expect(st.frei.join(' ')).not.toMatch(/Serie unterbrochen|Streak broken/);
      await expect(fold.locator('p').first(), 'zu: der Text ist nicht sichtbar').toBeHidden();
      await fold.locator('> summary').click();
      await expect(fold.locator('p').first()).toBeVisible();
      await expect(fold).toContainText(w.erkl);
      expect(errors).toEqual([]);
    });
  }

  /* D3 S Teil 0, S-5: Plan bei 320 px ohne Wortbruch im Übungsnamen, englische Trefferflächen mindestens 44 px */
  for (const lang of ['de', 'en']) {
    test(`T13 Plan (${lang}, 320 px): Übungsnamen brechen nicht im Wort, Filter und Verweiszeile mindestens 44 px`, async ({ page }) => {
      test.setTimeout(90000);
      const errors = await start(page, { lang, size: 320 });
      await go(page, 'plan');
      await rootEval(page, (r) => r.querySelectorAll('details.pd').forEach((d) => { d.open = true; }));
      await page.waitForTimeout(300);
      const r = await rootEval(page, (root) => {
        const out = { bruch: [], klein: [], n: 0 };
        root.querySelectorAll('.pl-nm, .cname b, .cname small').forEach((b) => { out.n++; const t = b.firstChild; if (!t || t.nodeType !== 3) return; const re = /\S+/g; let m; while ((m = re.exec(t.textContent))) { const rg = document.createRange(); rg.setStart(t, m.index); rg.setEnd(t, m.index + m[0].length); const rs = [...rg.getClientRects()].filter((x) => x.width > 0); if (rs.length > 1 && Math.abs(rs[0].top - rs[rs.length - 1].top) > 4 && !/-$/.test(m[0])) out.bruch.push(m[0]); } });
        root.querySelectorAll('[data-catg], #tlcard, details.pd > summary').forEach((e) => { const q = e.getBoundingClientRect(); if (q.width && (q.width < 44 || q.height < 44)) out.klein.push((e.textContent || '').trim().slice(0, 20) + ' ' + Math.round(q.width) + 'x' + Math.round(q.height)); });
        out.sw = document.documentElement.scrollWidth; out.iw = window.innerWidth;
        return out;
      });
      expect(r.n).toBeGreaterThan(10);
      expect(r.bruch, 'Wortbruch im Übungsnamen').toEqual([]);
      expect(r.klein, 'Trefferflächen unter 44 px').toEqual([]);
      expect(r.sw, 'kein Querscroll').toBeLessThanOrEqual(r.iw);
      expect(errors).toEqual([]);
    });
  }

  /* Fotos D3 S: Kennzahlen im Verlauf (30 Tage, Vergleichsbalken) – kein Wortbruch („Wiederholungen“), Balken sichtbar */
  for (const lang of ['de', 'en']) for (const size of [320, 375]) {
    test(`T14 Verlauf 30 Tage (${lang}, ${size} px): Kennzahlen ohne Wortbruch, Balken sichtbar`, async ({ page }) => {
      test.setTimeout(90000);
      const errors = await start(page, { lang, size });
      await go(page, 'hist');
      await tl(page).locator('[data-stp="m"]').click(); await page.waitForTimeout(400);
      const r = await rootEval(page, (root) => {
        const out = { bruch: [], bars: [] };
        root.querySelectorAll('section.st .tl-kzs *').forEach((b) => { for (const t of b.childNodes) { if (t.nodeType !== 3 || !t.textContent.trim()) continue; const re = /\S+/g; let m; while ((m = re.exec(t.textContent))) { if (/-/.test(m[0])) continue; const rg = document.createRange(); rg.setStart(t, m.index); rg.setEnd(t, m.index + m[0].length); const rs = [...rg.getClientRects()].filter((x) => x.width > 0); if (rs.length > 1 && Math.abs(rs[0].top - rs[rs.length - 1].top) > 4) out.bruch.push(m[0]); } } });
        root.querySelectorAll('.tl-kzs .bl2-bar').forEach((b) => out.bars.push(Math.round(b.getBoundingClientRect().width)));
        return out;
      });
      expect(r.bars.length, 'Vergleichsbalken').toBeGreaterThanOrEqual(4);
      expect(Math.min(...r.bars), 'Balken nicht zu schmal').toBeGreaterThan(30);
      expect(r.bruch, 'Wortbruch in den Kennzahlen').toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  /* D3 T Behebung, B-1 und S-7: Tastatur in der laufenden Einheit */
  const unfinished = (page) => page.evaluate(async () => { await new Promise((r) => setTimeout(r, 1300)); const d = await BL.store(''); const q = await d.collection('sessions').get(); const s = q.docs.map((x) => x.data()).filter((x) => !x.finished)[0]; return s ? { done: s.ex.map((e) => e.sets.filter((z) => z.done).length), rir: s.ex.map((e) => (e.rir == null ? null : e.rir)), fremd: !!s.fremd, fremdNo: !!s.fremdNo, finished: !!s.finished } : null; });
  const fokus = (page) => rootEval(page, (r) => { const a = r.activeElement; return a ? { tag: a.tagName, id: a.id, main: a.classList.contains('main'), inBar: !!a.closest('#barin'), inSheet: !!a.closest('.sheet'), inTitle: a.tagName === 'H2', rir: a.hasAttribute('data-rir'), confirm: a.hasAttribute('data-fin') || a.hasAttribute('data-fremdyes') || a.hasAttribute('data-fremdno') || a.hasAttribute('data-fbdone') } : null; });
  const sheetOpen = (page, sel) => tl(page).locator(sel || '.fb-sheet, .fremd-sheet, .finish-sheet').count();

  test('T15 Enter-Takt: viermal Enter im Abstand 0,5 s hakt drei Sätze ab, das Blatt „Wie war’s?“ ist offen (Fokus auf dem Titel), keine Rückmeldung gespeichert', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await beginSession(page);
    await tl(page).locator('#b-set').focus();
    for (let i = 1; i <= 4; i++) { await page.waitForTimeout(500); await page.keyboard.press('Enter'); await page.waitForTimeout(100); if (i === 3) { await expect(tl(page).locator('.fb-sheet')).toHaveCount(1); const f = await fokus(page); expect(f && f.inSheet && !f.rir && !f.confirm && f.inTitle, 'Fokus beim Öffnen auf dem Titel: ' + JSON.stringify(f)).toBe(true); } }
    await expect(tl(page).locator('.fb-sheet')).toHaveCount(1);
    const d = await unfinished(page);
    expect(d.done[0], 'drei Sätze abgehakt').toBe(3);
    expect(d.rir[0], 'keine Rückmeldung (rir) gespeichert').toBe(null);
    expect(errors).toEqual([]);
  });

  for (const key of ['Enter', ' ']) {
    test('T16 Gehaltene Taste (' + (key === ' ' ? 'Leertaste' : 'Enter') + ', 2 s, Wiederholung) auf „Satz fertig“ hakt genau einen Satz ab', async ({ page }) => {
      test.setTimeout(120000);
      const errors = await start(page);
      await beginSession(page);
      await tl(page).locator('#b-set').focus();
      await page.waitForTimeout(500);
      for (let i = 0; i < 20; i++) { await page.keyboard.down(key); await page.waitForTimeout(100); }
      await page.keyboard.up(key);
      await page.waitForTimeout(300);
      const d = await unfinished(page);
      expect(d.done[0], 'genau ein Satz').toBe(1);
      expect(await sheetOpen(page), 'kein Blatt').toBe(0);
      expect(d.rir[0]).toBe(null);
      expect(errors).toEqual([]);
    });
  }

  /* Einheit mit Tastatur zur letzten Übung: Satz 1 voll, weitere Übungen über „›“ übersprungen (bleiben offen) */
  async function bisEnde(page) {
    await tl(page).locator('#b-set').focus();
    for (let i = 0; i < 3; i++) { await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(100); }
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    for (let i = 0; i < 30; i++) {
      if (await tl(page).locator('#b-finish').count()) break;
      await tl(page).locator('#b-next').focus(); await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
    }
  }

  test('T17 Enter-Takt bis zum Abschließen: die Nachfrage „Übungen noch offen“ öffnet auf dem Titel, weiteres Enter bestätigt nichts', async ({ page }) => {
    test.setTimeout(180000);
    const errors = await start(page);
    await beginSession(page);
    await bisEnde(page);
    await tl(page).locator('#b-finish').focus();
    await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    await expect(tl(page).locator('.finish-sheet')).toHaveCount(1);
    const f = await fokus(page);
    expect(f && f.inTitle && !f.confirm, 'Fokus auf dem Titel: ' + JSON.stringify(f)).toBe(true);
    for (let i = 0; i < 3; i++) { await page.waitForTimeout(500); await page.keyboard.press('Enter'); }
    await page.waitForTimeout(500);
    await expect(tl(page).locator('.finish-sheet'), 'Nachfrage bleibt offen').toHaveCount(1);
    const d = await unfinished(page);
    expect(d && !d.finished, 'Einheit nicht abgeschlossen').toBe(true);
    expect(errors).toEqual([]);
  });

  /* Aufwärmsatz abhaken, Satz 2 mit 400 kg: seit 2.18.2 ohne Nachfrage „Anderes Studio?“ */
  async function bisZweiterSatz(page) {
    await tl(page).locator('#b-set').focus();
    await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
    await tl(page).locator('.focus .set [data-f="kg"]').nth(1).fill('400'); await tl(page).locator('.focus .set [data-f="reps"]').nth(1).fill('10'); await page.waitForTimeout(200);
    await tl(page).locator('#b-set').focus();
    await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    await expect(tl(page).locator('.fremd-sheet')).toHaveCount(0);
  }
  test('T18 2.18.2: großer Gewichtssprung mitten im Training öffnet kein Blatt „Anderes Studio?“ mehr (nur noch die Startmaske)', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await beginSession(page);
    await bisZweiterSatz(page);
    const d = await unfinished(page);
    expect(d.done[0], 'Aufwärmsatz und Satz 2 abgehakt').toBe(2);
    expect(!!(d.fremd || d.fremdNo), 'nichts entschieden').toBe(false);
    expect(errors).toEqual([]);
  });

  for (const art of ['Weiter', 'Fertig', 'Escape']) {
    test('T19 Fokus nach „Wie war’s?“ (' + art + ') steht auf dem Hauptknopf der Leiste', async ({ page }) => {
      test.setTimeout(180000);
      const errors = await start(page);
      await beginSession(page);
      if (art === 'Fertig') {
        await tl(page).locator('#b-set').focus();
        for (let i = 0; i < 3; i++) { await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(100); }
        await page.keyboard.press('Escape'); await page.waitForTimeout(300);
        for (let i = 0; i < 30; i++) { if (await tl(page).locator('#b-finish').count()) break; await tl(page).locator('#b-next').focus(); await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(250); }
        /* letzte Übung: Sätze mit Enter */
        await tl(page).locator('#b-set').focus();
      } else await tl(page).locator('#b-set').focus();
      for (let i = 0; i < 3; i++) { await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(100); }
      await expect(tl(page).locator('.fb-sheet')).toHaveCount(1);
      await expect(tl(page).locator('[data-fbdone]')).toHaveText(art === 'Fertig' ? 'Fertig' : 'Weiter');
      if (art === 'Escape') await page.keyboard.press('Escape');
      else { for (let i = 0; i < 25; i++) { const f = await rootEval(page, (r) => !!(r.activeElement && r.activeElement.hasAttribute('data-fbdone'))); if (f) break; await page.keyboard.press('Tab'); } await page.keyboard.press('Enter'); }
      await page.waitForTimeout(500);
      await expect(tl(page).locator('.fb-sheet')).toHaveCount(0);
      const f = await fokus(page);
      expect(f && f.inBar && f.main, 'Fokus auf dem Hauptknopf: ' + JSON.stringify(f)).toBe(true);
      expect(errors).toEqual([]);
    });
  }

  /* D3 T zweite Behebung, B-2 und S-8: Sperre der Tastatur-Auslösung (1,5 s) nach dem Schließen eines Blatts der Leiste */
  const dreiSaetze = async (page) => {
    await tl(page).locator('#b-set').focus();
    for (let i = 0; i < 3; i++) { await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(100); }
    await expect(tl(page).locator('.fb-sheet')).toHaveCount(1);
  };
  const tabZu = async (page, attr) => { for (let i = 0; i < 25; i++) { if (await rootEval(page, (r, a) => !!(r.activeElement && r.activeElement.hasAttribute(a)), attr)) return; await page.keyboard.press('Tab'); } throw new Error('Fokus nicht auf [' + attr + ']'); };
  const ueberspringen = (page) => rootEval(page, (r) => { const b = r.querySelector('[data-skipend]'); if (b) b.click(); return !!b; });
  const titelUebung = (page) => rootEval(page, (r) => { const n = r.querySelector('.focus .exname'); return (n || r.getElementById('view')).textContent.slice(0, 60); });   /* 2.36.0: Name statt Anfang der Karte (Sätze stehen jetzt direkt darunter) */

  for (const gap of [80, 700]) {
    test('T20 Doppel-Enter auf „Weiter“ in „Wie war’s?“ (Abstand ' + gap + ' ms) hakt in der nächsten Übung nichts ab', async ({ page }) => {
      test.setTimeout(120000);
      const errors = await start(page);
      await beginSession(page);
      await dreiSaetze(page);
      await tabZu(page, 'data-fbdone'); await page.waitForTimeout(500);   /* Takt-Sperre (400 ms) ist vorbei: nur die neue Sperre schützt */
      await page.keyboard.press('Enter'); await page.waitForTimeout(gap); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
      await expect(tl(page).locator('.fb-sheet')).toHaveCount(0);
      const d = await unfinished(page);
      expect(d.done[0], 'erste Übung unverändert').toBe(3);
      expect(d.done[1], 'kein Satz der nächsten Übung abgehakt (und damit keine Pause gestartet)').toBe(0);
      expect(errors).toEqual([]);
    });
  }

  test('T22 Escape in „Wie war’s?“, danach sofort Enter: nichts geschrieben, keine andere Übung', async ({ page }) => {
    test.setTimeout(180000);
    const errors = await start(page);
    await beginSession(page);
    await bisZweiterSatz(page);
    let d = await unfinished(page);
    expect(d.done[0]).toBe(2);
    /* dritter Satz per Maus, dann „Wie war’s?“ mit Escape */
    await page.waitForTimeout(1700);
    await tl(page).locator('#b-set').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    await expect(tl(page).locator('.fb-sheet')).toHaveCount(1);
    const vorher = await titelUebung(page); await page.waitForTimeout(500);
    await page.keyboard.press('Escape'); await page.waitForTimeout(60); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    d = await unfinished(page);
    expect(d.done[0]).toBe(3);
    expect(d.done[1], 'in der nächsten Übung nichts').toBe(0);
    expect(await titelUebung(page), 'Enter wechselt nicht die Übung').toBe(vorher);
    expect(errors).toEqual([]);
  });

  test('T23 Doppel-Enter auf „Fertig“ in der letzten Übung, wenn nichts mehr offen ist: die Einheit wird nicht abgeschlossen', async ({ page }) => {
    test.setTimeout(240000);
    const errors = await start(page);
    await beginSession(page);
    await dreiSaetze(page);
    await tabZu(page, 'data-fbdone'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    for (let i = 0; i < 30; i++) { if (await tl(page).locator('#b-finish').count()) break; await ueberspringen(page); await page.waitForTimeout(250); }
    await page.waitForTimeout(1700);
    await tl(page).locator('#b-set').focus();
    for (let i = 0; i < 12; i++) { if (await tl(page).locator('.fb-sheet').count()) break; await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(100); }
    await expect(tl(page).locator('.fb-sheet')).toHaveCount(1);
    await expect(tl(page).locator('[data-fbdone]')).toHaveText('Fertig');
    await tabZu(page, 'data-fbdone'); await page.waitForTimeout(500);
    await page.keyboard.press('Enter'); await page.waitForTimeout(80); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
    await expect(tl(page).locator('.finish-sheet')).toHaveCount(0);
    const d = await unfinished(page);
    expect(d && !d.finished, 'Einheit nicht abgeschlossen').toBe(true);
    expect(errors).toEqual([]);
  });

  test('T24 Nach Ablauf der Sperre wirkt Enter wieder: ein Enter 2 s nach „Weiter“ hakt den Satz ab', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await beginSession(page);
    await dreiSaetze(page);
    await tabZu(page, 'data-fbdone');
    await page.keyboard.press('Enter'); await page.waitForTimeout(2000); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const d = await unfinished(page);
    expect(d.done[1], 'genau ein Satz der nächsten Übung').toBe(1);
    expect(errors).toEqual([]);
  });

  test('T25 Zeiger bleibt frei: ein Mausklick auf „Satz fertig“ 200 ms nach „Weiter“ hakt ab, der Knopf sieht wie sonst aus', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await beginSession(page);
    await dreiSaetze(page);
    await tabZu(page, 'data-fbdone');
    await page.keyboard.press('Enter'); await page.waitForTimeout(200);
    const b = tl(page).locator('#b-set');
    expect(await b.getAttribute('aria-disabled')).toBe(null);
    expect(await b.isDisabled()).toBe(false);
    await b.click(); await page.waitForTimeout(300);
    const d = await unfinished(page);
    expect(d.done[1], 'Mausklick hakt ab').toBe(1);
    expect(errors).toEqual([]);
  });

  test('T26 Supersatz (S-8): Fokus nach „Weiter“ im Blatt des Partners steht auf dem Hauptknopf, Doppel-Enter schreibt nichts', async ({ page }) => {
    test.setTimeout(240000);
    const errors = await start(page);
    await beginSession(page);
    await dreiSaetze(page);
    await tabZu(page, 'data-fbdone'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    for (let i = 0; i < 30; i++) { if (/Bizeps Curl Kabel/.test(await titelUebung(page))) break; await ueberspringen(page); await page.waitForTimeout(250); }
    expect(await titelUebung(page)).toContain('Bizeps Curl Kabel');
    await page.waitForTimeout(1700);
    await tl(page).locator('#b-set').focus();
    for (let i = 0; i < 12; i++) { if (await tl(page).locator('.fb-sheet').count()) break; await page.waitForTimeout(450); await page.keyboard.press('Enter'); await page.waitForTimeout(150); }
    await expect(tl(page).locator('.fb-sheet')).toHaveCount(1);
    const vorher = (await unfinished(page)).done.join();
    await tabZu(page, 'data-fbdone'); await page.waitForTimeout(500);
    await page.keyboard.press('Enter'); await page.waitForTimeout(80); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    await expect(tl(page).locator('.fb-sheet')).toHaveCount(0);
    const f = await fokus(page);
    expect(f && f.inBar && f.main, 'Fokus auf dem Hauptknopf: ' + JSON.stringify(f)).toBe(true);
    expect((await unfinished(page)).done.join(), 'Doppel-Enter schreibt nichts').toBe(vorher);
    expect(errors).toEqual([]);
  });
});
