/* 2.0.1 Zusatz: Körpergewicht-Übungen. „Rückenstrecker“ gilt ohne Katalogeintrag als Körpergewicht (bw); jede kg-Übung lässt sich unter „Mehr“
   auf Körpergewicht umschalten (kg-Feld freiwillig = Zusatzgewicht). Ein abgehakter Satz mit Wdh und ohne kg zählt – über die Art der Übung, auch
   ohne bw:true am Satz. Alte kg-Sätze vor dem Wechsel sind keine Referenz. Synthetische Daten; de/en, hell/dunkel, 320 px. */
import { test, expect } from '@playwright/test';

const NOW = '2026-11-11T19:30:00Z';
const TODAY = '2026-11-11';
const tl = (page) => page.locator('#host-tl');
const settle = (page, ms = 500) => page.waitForTimeout(ms);

const CAT = {
  'Rückenstrecker': { grp: 'Rücken', sets: 2, warm: false, rest: 40 },              /* selbst angelegt: ohne kind */
  Butterfly: { grp: 'Brust', sets: 2, warm: false, rest: 40 }
};
const plan = (names) => ({ blocks: [{ grp: 'Sonstiges', rotate: [names] }], catalog: CAT, t: 1 });

async function open(page, { names, sessions, lang = 'de', themeMode = 'dark', width = 375 }) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.setViewportSize({ width, height: 760 });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async ([p, s, l]) => {
    await BL.storeAdmin.bulkSet('config', { plan: p }); if (s) await BL.storeAdmin.bulkSet('sessions', s); await BL.backup.markStarted();
    try { localStorage.removeItem('bl.lang'); if (l) localStorage.setItem('bl.lang', l); } catch (e) { /* egal */ }
  }, [plan(names), sessions || null, lang]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.tl && BL.config && BL.i18n && BL.i18n.isReady());
  await page.evaluate(async (m) => { try { await BL.config.load(); } catch (e) { /* egal */ } await BL.config.save({ tl: { vorfrage: false } }); BL.theme.set(m); }, themeMode);
  return errors;
}
async function openTraining(page, sub) {
  await page.evaluate((s) => BL.nav.go('training', { sub: s }), sub);
  await page.waitForFunction(() => { const r = BL.nav.root('tl'); return r && r.getElementById('view') && r.getElementById('view').children.length > 0 && !/Lädt|Loading/.test(r.getElementById('view').textContent); }, null, { timeout: 15000 });
  await settle(page, 400);
}
async function startSession(page) {
  await openTraining(page, 'home');
  await tl(page).locator('.hero-action [data-go="train"]').click();
  await expect(tl(page).locator('#b-start')).toBeVisible();
  await settle(page, 300);
  await tl(page).locator('#b-start').click();
  await expect(tl(page).locator('.focus')).toBeVisible({ timeout: 10000 });
}
async function closeSheets(page) { for (let i = 0; i < 4; i++) { if (await tl(page).locator('.sheet-bg').count()) { await page.keyboard.press('Escape'); await settle(page, 250); } } }
async function finish(page) {
  await closeSheets(page);
  await tl(page).locator('#b-finish').click({ timeout: 8000 });
  const sh = tl(page).locator('.finish-sheet [data-fin="go"]');
  if (await sh.isVisible().catch(() => false)) await sh.click();
  else { await settle(page, 400); if (await sh.isVisible().catch(() => false)) await sh.click(); }
  await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
}
const sessions = (page) => page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('sessions').get(); return q.docs.map((d) => JSON.parse(JSON.stringify(d.data()))).filter((x) => x && x.ex).sort((a, b) => a.n - b.n); });
const noHScroll = async (page) => { const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); expect(r.sw).toBeLessThanOrEqual(r.iw); };
const row = (page, n) => tl(page).locator('.focus .set:not(.w)').nth(n);

test.describe('2.0.1: Körpergewicht-Übungen', () => {
  test('Rückenstrecker-Fall: offene Einheit, Satz 1 mit 15 Wdh und leerem kg (ohne bw am Satz) zählt und bleibt beim Abschließen erhalten', async ({ page }) => {
    const open1 = { o1: { id: 'o1', n: 1, date: TODAY, idx: 0, mode: 'focus', ex: [{ grp: 'Rücken', name: 'Rückenstrecker', warmup: false, sets: [
      { tag: '1', kg: null, reps: 15, done: true, at: Date.parse(NOW) - 60000 }, { tag: '2', kg: null, reps: null, done: false }] }] } };
    const errors = await open(page, { names: ['Rückenstrecker'], sessions: open1 });
    await openTraining(page, 'train');
    await expect(tl(page).locator('.focus .exname')).toContainText('Rückenstrecker');
    await expect(row(page, 0).locator('.field span').first()).toHaveText('+kg');          /* kg-Feld = Zusatzgewicht */
    await expect(tl(page).locator('.segs button').first()).toHaveClass(/cur/);
    await tl(page).locator('details.more summary').click();
    await expect(tl(page).locator('[data-bwk]')).toHaveAttribute('aria-pressed', 'true');
    await row(page, 1).locator('[data-f="reps"]').fill('13');
    await row(page, 1).locator('[data-chk]').click();                                      /* Satz 2 ohne kg abhaken */
    await settle(page, 300);
    await finish(page);
    await expect(tl(page).locator('.okbox')).toContainText('2 Arbeitssätze');
    const fs = (await sessions(page)).find((x) => x.id === 'o1');
    const sets = fs.ex[0].sets;
    expect(sets.map((z) => z.reps)).toEqual([15, 13]);
    expect(sets[0].bw).toBeUndefined();                                                     /* Satz 1 nicht umgeschrieben */
    expect(JSON.stringify(fs)).not.toContain('_bw');                                       /* Marke nie gespeichert */
    /* Verlauf: zählt, ohne NaN, Anzeige in Wdh */
    await openTraining(page, 'hist');
    const hrow = await tl(page).locator('[data-hex="Rückenstrecker"]').textContent();
    expect(hrow).toContain('15 Wdh');
    expect(hrow).not.toMatch(/NaN|null|undefined/);
    expect(await tl(page).locator('.srow small').first().textContent()).toContain('2 Sätze');
    expect(errors).toEqual([]);
  });

  test('Nachgetragene Form {kg:0, bw:true, reps:15}: Anzeige „15 Wdh“ ohne „+0 kg“, kein NaN, ab 15 Wdh Ziel mit Zusatzgewicht (Entscheidung 27.11.)', async ({ page }) => {
    const at = Date.parse('2026-11-11T19:20:00Z');
    const prev = { r1: { id: 'r1', n: 1, date: TODAY, finished: true, ex: [{ grp: 'Rumpf', name: 'Rückenstrecker', sets: ['1', '2', '3'].map((t, i) => ({ done: true, kg: 0, bw: true, reps: 15, tag: t, at: at + i * 90000 })) }] } };
    const errors = await open(page, { names: ['Rückenstrecker'], sessions: prev });
    await page.clock.setFixedTime(new Date('2026-11-13T17:00:00Z'));
    await startSession(page);
    await expect(tl(page).locator('.focus .exname')).toContainText('Rückenstrecker');
    expect(await row(page, 0).locator('[data-f="kg"]').getAttribute('placeholder')).toBe('2,5');
    expect(await row(page, 0).locator('[data-f="reps"]').getAttribute('placeholder')).toBe('12');
    const subs = (await tl(page).locator('.focus .set:not(.w) .sub').allInnerTexts()).join(' | ');
    expect(subs).toContain('zuletzt 15 Wdh');
    expect(subs).toContain('Ziel 12 Wdh, +2,5 kg');
    const aim = await tl(page).locator('#aim-txt').innerText();
    expect(aim).toContain('Zusatzgewicht');
    const view = await tl(page).locator('#view').innerText();
    expect(view).not.toMatch(/\+0 kg|NaN|undefined|null/);
    await openTraining(page, 'hist');
    const hrow = await tl(page).locator('[data-hex="Rückenstrecker"]').textContent();
    expect(hrow).toContain('PR 15 Wdh');
    expect(hrow).not.toMatch(/\+0 kg|NaN|undefined|null/);
    expect((await tl(page).locator('.srow small').allTextContents()).join(' | ')).toContain('3 Sätze');   /* erste Zeile = die neue offene Einheit */
    expect(errors).toEqual([]);
  });

  test('kg-Übung: abgehakter Satz mit Wdh, aber ohne kg wird beim Abschließen nicht mehr gelöscht (Nachfrage „noch offen“, Satz bleibt gespeichert)', async ({ page }) => {
    const errors = await open(page, { names: ['Butterfly'], sessions: null });
    await startSession(page);
    await row(page, 0).locator('[data-f="reps"]').fill('12');
    await row(page, 0).locator('[data-chk]').click();
    await settle(page, 300);
    await closeSheets(page);
    await tl(page).locator('#b-finish').click();
    await expect(tl(page).locator('.finish-sheet')).toBeVisible();
    await expect(tl(page).locator('.finish-sheet')).toContainText('0 von 2');
    await tl(page).locator('.finish-sheet [data-fin="go"]').click();
    await expect(tl(page).locator('.okbox')).toBeVisible({ timeout: 10000 });
    const fs = (await sessions(page)).filter((x) => x.finished);
    expect(fs.length).toBe(1);
    expect(fs[0].ex[0].sets).toEqual([expect.objectContaining({ reps: 12, done: true })]);
    expect(errors).toEqual([]);
  });

  for (const v of [{ lang: 'de', themeMode: 'dark', width: 375 }, { lang: 'en', themeMode: 'light', width: 320 }]) {
    test(`Umschalten bei einer kg-Übung mit Verlauf (${v.lang}, ${v.themeMode}, ${v.width} px): alte kg-Sätze keine Referenz, Zusatzgewicht angezeigt und fortgeschrieben`, async ({ page }) => {
      const de = v.lang === 'de';
      const hist = { h1: { id: 'h1', n: 1, date: '2026-11-07', finished: true, ex: [{ grp: 'Brust', name: 'Butterfly', sets: [{ tag: '1', kg: 41, reps: 10, done: true }, { tag: '2', kg: 41, reps: 9, done: true }] }] } };
      const errors = await open(page, { names: ['Butterfly'], sessions: hist, ...v });
      await startSession(page);
      expect(await row(page, 0).locator('[data-f="kg"]').getAttribute('placeholder')).toBe('41');
      await tl(page).locator('details.more summary').click();
      const pill = tl(page).locator('[data-bwk]');
      await expect(pill).toHaveAttribute('aria-pressed', 'false');
      await expect(pill).toHaveText(de ? 'Als Körpergewicht-Übung führen' : 'Track as bodyweight exercise');
      const box = await pill.boundingBox(); expect(box.height).toBeGreaterThanOrEqual(43.5);
      await pill.click();
      await expect(tl(page).locator('.toast')).toContainText(de ? 'Körpergewicht an' : 'Bodyweight on');
      await expect(tl(page).locator('[data-bwk]')).toHaveAttribute('aria-pressed', 'true');
      await expect(tl(page).locator('[data-bwk]')).toContainText(de ? 'Körpergewicht, + kg freiwillig' : 'Bodyweight, + kg optional');
      expect(await row(page, 0).locator('[data-f="kg"]').getAttribute('placeholder')).toBe('0');   /* 41 kg ist kein Zusatzgewicht */
      await expect(tl(page).locator('#aim-txt')).toContainText(de ? 'Erstes Mal' : 'irst');
      await noHScroll(page);
      await page.screenshot({ path: `test-results/bw-${v.lang}-${v.themeMode}-${v.width}.png` });
      /* Satz 1 mit Zusatzgewicht, Satz 2 nur Wdh */
      await row(page, 0).locator('[data-f="kg"]').fill('10');
      await row(page, 0).locator('[data-f="reps"]').fill('12');
      await row(page, 0).locator('[data-chk]').click();
      await settle(page, 300);
      await closeSheets(page);
      await row(page, 1).locator('[data-f="reps"]').fill('11');
      await row(page, 1).locator('[data-chk]').click();
      await settle(page, 300);
      await finish(page);
      const cat = await page.evaluate(async () => { const s = await BL.store(''); return (await s.doc('config/plan').get()).data().catalog.Butterfly; });
      expect(cat.kind).toBe('bw'); expect(cat.kindAb).toBe('2026-11-11');
      /* Verlauf: Zusatzgewicht als „12 Wdh, +10 kg“, PR ohne die alten 41 kg */
      await openTraining(page, 'hist');
      const hrow = await tl(page).locator('[data-hex="Butterfly"]').textContent();
      expect(hrow).toContain(de ? '12 Wdh, +10 kg' : '+10 kg');
      expect(hrow).not.toContain('41');
      expect(hrow).not.toMatch(/NaN|null|undefined/);
      /* nächste Einheit: Ziel schreibt Zusatzgewicht fort (1 Wdh mehr) */
      await page.clock.setFixedTime(new Date('2026-11-13T17:00:00Z'));
      await startSession(page);
      expect(await row(page, 0).locator('[data-f="kg"]').getAttribute('placeholder')).toBe('10');
      expect(await row(page, 0).locator('[data-f="reps"]').getAttribute('placeholder')).toBe('13');
      expect(await row(page, 1).locator('[data-f="reps"]').getAttribute('placeholder')).toBe('12');
      await noHScroll(page);
      expect(errors).toEqual([]);
    });
  }
});
