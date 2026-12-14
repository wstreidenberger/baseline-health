/* Hilfen für Trainings-Tests mit eigenem Plan und eigener Historie (Paket TF): Seite starten, Plan und Einheiten schreiben, Einheit beginnen, Zustand der Ansicht lesen.
   Nur synthetische Daten. Feste Uhr 10.11.2026 11:00 (Dienstag), Datenbank wird geleert. */
import { expect } from '@playwright/test';

export const TL = '#host-tl';
export const NOW = '2026-11-10T11:00:00+01:00';

export async function startTl(page, { plan, sessions = [], extra = {}, now = NOW, lang = null, configTl = { vorfrage: false, show: { erklaer: true } } } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(now));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.i18n && BL.i18n.isReady());
  await page.evaluate(async ([pl, ss, ex, cfg, lg]) => {
    await BL.storeAdmin.clearAll();
    const s = await BL.store('');
    await s.doc('config/plan').set(pl);
    for (const x of ss) await s.doc('sessions/' + x.id).set(x);
    for (const [path, doc] of Object.entries(ex)) await s.doc(path).set(doc);
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); if (lg) localStorage.setItem('bl.lang', lg); localStorage.setItem('bl.theme', 'dark'); ['tl-cache', 'tl-pend', 'tl-live', 'tl-base', 'tl-weg'].forEach((k) => localStorage.removeItem(k)); } catch (e) { /* egal */ }
    await BL.config.load(); await BL.config.save({ tl: cfg, lang: lg || 'auto' });
  }, [plan, sessions, extra, configTl, lang]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
  return errors;
}
export const tl = (page) => page.locator(TL);
export const goTl = async (page) => {
  await page.evaluate(() => BL.nav.go('training'));
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt|Loading/.test(r.getElementById('view').textContent); }, null, { timeout: 15000 });
  await page.waitForTimeout(400);
};
/** Einheit starten (Vorbereitung öffnen, „Training starten“) */
export async function beginSession(page) {
  await goTl(page);
  { const h = tl(page).locator('[data-nav="home"]'); if (await h.isVisible()) { await h.click(); await page.waitForTimeout(300); } }
  await tl(page).locator('.hero-action [data-go="train"], [data-go="train"]').first().click();
  await tl(page).locator('#b-start').click();
  await expect(tl(page).locator('#liveh')).toBeVisible();
}
export const rootEval = (page, fn, arg) => page.evaluate(([f, a]) => { const r = BL.nav.root('tl'); return (new Function('r', 'a', 'return (' + f + ')(r,a)'))(r, a); }, [fn.toString(), arg]);

/** Satz der angezeigten Übung eintragen (kg, Wdh) und abhaken; i = Zeilenindex in .focus .set */
export async function fillSet(page, i, kg, reps, { tick = true } = {}) {
  const row = tl(page).locator('.focus .set').nth(i);
  if (kg != null) await row.locator('[data-f="kg"]').fill(String(kg));
  if (reps != null) await row.locator('[data-f="reps"]').fill(String(reps));
  if (tick) { await row.locator('[data-chk]').click(); await schliesseRueckmeldung(page); }
}
/** Blatt „Wie war’s?“ (nach dem letzten Satz einer Übung) mit „Fertig“ schließen */
export async function schliesseRueckmeldung(page) {
  await page.waitForTimeout(150);
  const b = tl(page).locator('[data-fbdone]');
  if (await b.count()) { await b.first().click(); await page.waitForTimeout(150);
    /* Gym-Test 27.11.: nach einer Satzfolge kommt das Blatt je Übung nacheinander (fbChain, 250 ms nach dem Schließen) */
    for (let k = 0; k < 3; k++) { await page.waitForTimeout(350); if (!(await b.count())) break; await b.first().click(); await page.waitForTimeout(150); } }
}
/** Zu Übung i springen (Leiste) */
/* 2.36.0: ein Paar ist ein Kästchen (data-ex = beide Stellen); danach in der Karte auf die gewünschte Übung (Reiter A/B) */
export async function jumpTo(page, i) {
  await rootEval(page, (r, k) => (r.querySelector('.segs [data-ex~="' + k + '"]') || r.querySelector('.segs [data-jump="' + k + '"]')).click(), i); await page.waitForTimeout(80);
  await rootEval(page, (r, k) => { const t = r.querySelector('.sstabs [data-ssgo="' + k + '"][aria-pressed="false"]'); if (t) t.click(); }, i); await page.waitForTimeout(80);
}
/** Reihenfolge der Einheit aus der Leiste: ein Paar-Kästchen trägt beide Namen („A + B“) */
export const segNames = (page) => rootEval(page, (r) => [...r.querySelectorAll('.segs [data-jump]')].flatMap((b) => b.getAttribute('aria-label').split(',')[0].split(' + ')));

/** Zustand der angezeigten Übung: Name, Zieltext, je Satz Marke, kg/Wdh (Wert und Platzhalter), Zeile „zuletzt/Ziel“, Drop-Platzhalter, Drop-Knopf */
export const readFocus = (page) => rootEval(page, (r) => {
  const q = (el, s) => el.querySelector(s);
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : null);
  const f = r.querySelector('.focus'); if (!f) return null;
  return {
    /* 2.36.0: Paar = eine Karte (Name „A ⇄ B“, Reiter A/B). name = die Übung, die gerade eingetragen wird; sstag wie bisher „Im Wechsel A mit …“ */
    name: (q(f, '.sstabs [aria-pressed="true"] span') ? txt(q(f, '.sstabs [aria-pressed="true"] span')) : txt(q(f, '.exname')).replace(/Ablauf$/, '').trim()),
    sstag: (() => { const on = q(f, '.sstabs [aria-pressed="true"]'), off = q(f, '.sstabs [aria-pressed="false"] span'), pill = q(f, '.sshead [data-ssw]');
      if (!on) return txt(q(f, '.sstag'));
      return (pill && pill.getAttribute('aria-pressed') === 'true' ? 'Im Wechsel ' : 'Superset ') + txt(q(on, '.ab')) + ' mit ' + txt(off); })(),
    aim: txt(q(f, '#aim-txt')),
    rmeta: txt(q(f, '.rmeta')),
    sets: [...f.querySelectorAll('.set')].map((row) => ({
      tag: txt(q(row, '[data-tag]')), mini: row.classList.contains('mini'), on: row.classList.contains('on'),
      kg: q(row, '[data-f="kg"]') ? [q(row, '[data-f="kg"]').value, q(row, '[data-f="kg"]').placeholder] : null,
      reps: q(row, '[data-f="reps"]') ? [q(row, '[data-f="reps"]').value, q(row, '[data-f="reps"]').placeholder] : null,
      dropBtn: !!q(row, '[data-drop]'),
      sub: txt(q(row, '.sub')),
      drops: [...row.querySelectorAll('[data-d]')].map((d) => ({ kg: [q(d, '[data-df="kg"]').value, q(d, '[data-df="kg"]').placeholder], reps: [q(d, '[data-df="reps"]').value, q(d, '[data-df="reps"]').placeholder] }))
    }))
  };
});

/** Einheit abschließen: Listenansicht, Ende, Nachfrage bestätigen */
export async function finishSession(page) {
  await schliesseRueckmeldung(page);
  if (!(await tl(page).locator('#b-finish').count())) { await rootEval(page, (r) => r.querySelector('[data-mode]').click()); await page.waitForTimeout(100); }
  await tl(page).locator('#b-finish').click();
  await page.waitForTimeout(300);
  const go = tl(page).locator('[data-fin="go"]');
  if (await go.count()) await go.click();
  await page.waitForTimeout(800);
}
/** Gespeicherte Einheiten (neueste zuerst) und Plan aus der Datenbank */
export const dbSessions = (page) => page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.map((x) => x.data()).sort((a, b) => b.n - a.n); });
export const dbPlan = (page) => page.evaluate(async () => { const s = await BL.store(''); return (await s.doc('config/plan').get()).data(); });
