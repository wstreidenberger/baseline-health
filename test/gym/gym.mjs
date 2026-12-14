/* Gym-Simulation: Hilfen, um die Trainings-App wie Nutzer im Gym zu bedienen (375 px, Touch, große Schrift, echte Trainingsdaten-Kopie).
   Daten: BL_REAL_EXPORT (Pfad außerhalb des Repos) oder synthetisches Fixture. Alles läuft gegen das simulierte window.claude (fake-claude.mjs):
   Schreibvorgänge landen nur in sessionStorage des Test-Browsers, nie in der echten Datenbank.
   Neuladen (page.reload) behält die simulierte Datenbank (sessionStorage) und localStorage, wie am Handy. */
import { expect } from '@playwright/test';
import { openArtifact, seedData, dump } from '../artifact/helpers.mjs';
import { setzeSchrift } from '../helpers/schrift.mjs';

export const TL = '#host-tl';
export const tl = (page) => page.locator(TL);
/** Uhrzeit des Gym-Besuchs: Samstag 28.11.2026 18:00 Berlin (nach des Nutzers letzter Einheit am 26.11.) */
export const GYM_NOW = '2026-11-28T18:00:00+01:00';

/** Seite öffnen. opts: now (ISO), font (Schriftfaktor, Standard 1.6 = große Systemschrift), seed (Export), plan (ersetzt config/plan), sessions (ersetzt sessions) */
export async function openGym(page, opts = {}) {
  const base = opts.seed || seedData();
  const seed = JSON.parse(JSON.stringify(base));
  if (opts.plan) seed.collections.config.plan = opts.plan;
  if (opts.sessions) seed.collections.sessions = Object.fromEntries(opts.sessions.map((s) => [s.id, s]));
  await page.clock.install({ time: new Date(opts.now || GYM_NOW) });
  await page.addInitScript(() => { try { sessionStorage.setItem('bl.onb.bannerAus', '1'); if (!localStorage.getItem('bl.theme')) localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ } });
  const errors = await openArtifact(page, { seed });
  const f = opts.font == null ? 1.6 : opts.font;
  if (f && f !== 1) await setzeSchrift(page, f);
  return errors;
}

/** Erneut laden wie am Handy (Tab neu, Update): Datenbank-Kopie und localStorage bleiben */
export async function reloadGym(page, { font = 1.6 } = {}) {
  await page.evaluate(() => window.__fakeDbSave && window.__fakeDbSave());
  await page.reload();
  await page.waitForFunction(() => window.BL && window.BL.ready);
  await page.evaluate(() => BL.ready);
  if (font && font !== 1) await setzeSchrift(page, font);
}

export const rootEval = (page, fn, arg) => page.evaluate(([f, a]) => { const r = BL.nav.root('tl'); return (new Function('r', 'a', 'return (' + f + ')(r,a)'))(r, a); }, [fn.toString(), arg]);

export async function goTl(page) {
  await page.evaluate(() => BL.nav.go('training'));
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt|Loading/.test(r.getElementById('view').textContent); }, null, { timeout: 20000 });
  await page.waitForTimeout(400);
}

/** Einheit starten: Training → „Training starten“ (Vorbereitung) → Start. Gibt true zurück, wenn die Live-Ansicht steht. Eine offene Einheit wird fortgesetzt. */
export async function beginSession(page) {
  await goTl(page);
  if (await tl(page).locator('#liveh').isVisible()) return true;
  const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click();
  await page.waitForTimeout(300);
  const st = tl(page).locator('#b-start');
  if (await st.count()) await st.click();
  /* Frage vor dem Training (Supplements) wegklicken, falls sie kommt */
  /* Einnahme-Frage erscheint verzögert (Speicher lesen): bis 5 s auf Live-Ansicht oder Frage warten */
  for (let i = 0; i < 25 && !(await tl(page).locator('#liveh').isVisible()); i++) {
    for (const sel of ['[data-pre-skip]', '[data-vf="skip"]', '[data-vorfrage="nein"]', '[data-vf="nein"]']) { const b = tl(page).locator(sel); if (await b.count() && await b.first().isVisible()) { await b.first().click(); await page.waitForTimeout(200); } }
    await page.waitForTimeout(200);
  }
  await expect(tl(page).locator('#liveh')).toBeVisible({ timeout: 10000 });
  return true;
}

/** Wie ein Finger: Element mittig antippen (Touch). loc = Playwright-Locator */
export async function tap(page, loc) {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  if (!b) throw new Error('tap: Element nicht sichtbar');
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForTimeout(120);
}

/** Satz i der angezeigten Übung: kg und Wdh eintragen (tippen + Tastatur), dann Haken antippen. Schließt „Wie war’s?“ wenn es kommt. */
export async function fillSet(page, i, kg, reps, { tick = true, closeFb = true } = {}) {
  const row = tl(page).locator('.focus .set').nth(i);
  if (kg != null) { const f = row.locator('[data-f="kg"]'); await f.click(); await f.fill(String(kg)); }
  if (reps != null) { const f = row.locator('[data-f="reps"]'); await f.click(); await f.fill(String(reps)); }
  if (tick) { await tap(page, row.locator('[data-chk]')); if (closeFb) await closeFeedback(page); }
}
/** Blatt „Wie war’s?“ mit „Fertig“ schließen, falls offen */
export async function closeFeedback(page) {
  await page.waitForTimeout(200);
  const b = tl(page).locator('[data-fbdone]');
  if (await b.count() && await b.first().isVisible()) { await b.first().click(); await page.waitForTimeout(200); }
}
/** Satzzeile i nach links wischen (Löschen). Die App wertet Pointer-Ereignisse aus (nicht Touch) */
export async function swipeLeft(page, i, { frac = 0.8 } = {}) {
  await rootEval(page, (r, a) => {
    const row = r.querySelectorAll('.focus .set')[a.i]; row.scrollIntoView({ block: 'center' });
    const b = row.getBoundingClientRect(); const y = b.top + b.height / 2; const x0 = b.left + b.width * 0.85, x1 = x0 - b.width * a.frac;
    const t = r.elementFromPoint(x0, y) || row;
    const fire = (type, x) => t.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, composed: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    fire('pointerdown', x0); for (let k = 1; k <= 10; k++) fire('pointermove', x0 + (x1 - x0) * k / 10); fire('pointerup', x1);
  }, { i, frac });
  await page.waitForTimeout(400);
}

/** Zu Übung i springen. i = Index in der Einheit (session.ex), nicht Position in der Leiste: Paare/Satzfolgen belegen mehrere Indizes */
export async function jumpTo(page, i) {
  await rootEval(page, (r, k) => (r.querySelector('.segs [data-ex~="' + k + '"]') || r.querySelector('.segs [data-jump="' + k + '"]')).click(), i); await page.waitForTimeout(120);
  await rootEval(page, (r, k) => { const t = r.querySelector('.sstabs [data-ssgo="' + k + '"][aria-pressed="false"]'); if (t) t.click(); }, i); await page.waitForTimeout(120);
}
/** Reihenfolge der Einheit (Namen) aus der Leiste */
export const segNames = (page) => rootEval(page, (r) => [...r.querySelectorAll('.segs [data-jump]')].map((b) => (b.getAttribute('aria-label') || '').split(',')[0]));

/** Zustand der angezeigten Übung (Name, Ziel, Sätze mit Marke/kg/Wdh/erledigt, Drops) */
export const readFocus = (page) => rootEval(page, (r) => {
  const q = (el, s) => el.querySelector(s);
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : null);
  const f = r.querySelector('.focus'); if (!f) return null;
  return {
    name: (q(f, '.sstabs [aria-pressed="true"] span') ? txt(q(f, '.sstabs [aria-pressed="true"] span')) : (txt(q(f, '.exname')) || '').replace(/Ablauf$/, '').trim()),
    aim: txt(q(f, '#aim-txt')), rmeta: txt(q(f, '.rmeta')),
    sets: [...f.querySelectorAll('.set')].map((row) => ({
      tag: txt(q(row, '[data-tag]')), mini: row.classList.contains('mini'), on: row.classList.contains('on'), cur: row.classList.contains('nx') || row.classList.contains('cur'),
      kg: q(row, '[data-f="kg"]') ? [q(row, '[data-f="kg"]').value, q(row, '[data-f="kg"]').placeholder] : null,
      reps: q(row, '[data-f="reps"]') ? [q(row, '[data-f="reps"]').value, q(row, '[data-f="reps"]').placeholder] : null,
      sub: txt(q(row, '.sub')), dropBtn: !!q(row, '[data-drop]'),
      drops: [...row.querySelectorAll('[data-d]')].map((d) => ({ kg: [q(d, '[data-df="kg"]').value, q(d, '[data-df="kg"]').placeholder], reps: [q(d, '[data-df="reps"]').value, q(d, '[data-df="reps"]').placeholder] }))
    }))
  };
});

/** Scroll-Position des Trainingsbereichs (zum Prüfen von Sprüngen) */
export const scrollPos = (page) => page.evaluate(() => { const r = BL.nav.root('tl'); const sc = [document.scrollingElement, r && r.host, r && r.getElementById('view')].filter(Boolean); return sc.map((e) => e.scrollTop); });

/** Einheit beenden (Liste → Ende → bestätigen) */
export async function finishSession(page) {
  await closeFeedback(page);
  if (!(await tl(page).locator('#b-finish').count())) { await rootEval(page, (r) => { const m = r.querySelector('[data-mode]'); if (m) m.click(); }); await page.waitForTimeout(150); }
  await tl(page).locator('#b-finish').click();
  await page.waitForTimeout(300);
  const go = tl(page).locator('[data-fin="go"]'); if (await go.count()) await go.click();
  await page.waitForTimeout(800);
}

/** Einheiten aus der simulierten Datenbank (neueste zuerst) */
export const dbSessions = async (page) => Object.values(await dump(page, 'sessions')).sort((a, b) => (b.n || 0) - (a.n || 0));
export const openSession = async (page) => (await dbSessions(page)).find((s) => !s.finished) || null;
/** Bildschirmfoto (nur für dich, Pfad unter test-results) */
export const shot = (page, name) => page.screenshot({ path: 'test-results/gym-shots/' + name + '.png' });
