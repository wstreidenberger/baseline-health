/* Design 2.0, Stufe D3 Paket E (docs/PLAN-2.0-DESIGN-D3.md): Ernährung mit Heute, Verlauf, Plan, Lebensmittel im Tagesuhr-Aufbau.
   Geprüft: Satz und Hauptaktion je Zustand, Erfassen mit „Rückgängig“, Tageswechsel, Verlauf (Satz, Wochenleiste, Check-Karte), Plan, Lebensmittel,
   Regeln (keine Großbuchstaben, kein Mono), 320 und 375 px, Hell und Dunkel, Tastatur, Trefferflächen. Feste Uhr 2026-11-10 11:00 (Berlin), synthetische Daten. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-10T11:00:00+01:00';
const ER = '#host-er';
const TODAY = '2026-11-10';

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(o.now || NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.i18n && BL.i18n.isReady());
  await loadFixture(page, { reload: false });
  await page.evaluate(async ([theme, lang]) => {
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); localStorage.setItem('bl.theme', theme || 'dark'); localStorage.removeItem('ernaehrung_activeTag'); } catch (e) { /* egal */ }
  }, [o.theme, o.lang || null]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
  return errors;
}
const go = async (page, sub) => {
  await page.evaluate((s) => BL.nav.go('ernaehrung', { sub: s }), sub);
  await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
};
const seed = (page, tage) => page.evaluate(async (tage) => {
  const d = await BL.store('');
  const snap = await d.collection('ernaehrung_log').get();
  const src = snap.docs.map((x) => x.data()).sort((a, b) => b.datum.localeCompare(a.datum))[0];
  for (const [datum, opt] of Object.entries(tage)) {
    const o = JSON.parse(JSON.stringify(src)); o.datum = datum; o.erfasst = datum + 'T20:00:00.000Z'; o.quelle = 'app'; delete o.summe;
    if (opt && opt.mahlzeiten) o.mahlzeiten = o.mahlzeiten.slice(0, opt.mahlzeiten);
    await d.doc('ernaehrung_log/' + datum).set(o);
  }
}, tage);
const logDoc = (page, iso) => page.evaluate(async (i) => { const d = await BL.store(''); const s = await d.doc('ernaehrung_log/' + i).get(); return s && s.exists !== false ? s.data() : null; }, iso);
const clearLogs = (page) => page.evaluate(async () => { const d = await BL.store(''); const sn = await d.collection('ernaehrung_log').get(); for (const x of sn.docs) await d.doc('ernaehrung_log/' + x.id).delete(); });
const onlyLogs = (page, ids) => page.evaluate(async (ids) => { const d = await BL.store(''); const sn = await d.collection('ernaehrung_log').get(); for (const x of sn.docs) if (!ids.includes(x.id)) await d.doc('ernaehrung_log/' + x.id).delete(); }, ids);
/* Ziele des Standardtags ändern (kcal, Protein, Ballaststoffe) */
const setZiele = (page, z) => page.evaluate(async (z) => { const d = await BL.store(''); const s = await d.doc('beispieltag/standard').get(); const o = s.data(); Object.assign(o, z); await d.doc('beispieltag/standard').set(o); }, z);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const REGELN = () => {
  const out = [];
  const walk = (root) => {
    root.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) walk(e.shadowRoot); });
    root.querySelectorAll('*').forEach((e) => {
      if (!e.offsetParent && e.tagName !== 'BODY') return;
      const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
      if (!own) return;
      const cs = getComputedStyle(e);
      if (/mono/i.test(cs.fontFamily) || cs.textTransform === 'uppercase') out.push(e.tagName.toLowerCase() + '.' + String(e.className).slice(0, 24) + ' "' + own.slice(0, 30) + '"');
    });
  };
  walk(document);
  return out;
};

test.describe('Ernährung 2.0', () => {
  test('E1 Heute: leerer Tag, Satz, Hauptaktion, Erfassen und Rückgängig', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await go(page, 'heute');
    await expect(page.locator(`${ER} #hdToday .bl2-say`)).toHaveText('Noch nichts erfasst.');
    await expect(page.locator(`${ER} #hdToday .bl2-btn.big`)).toContainText('Wie 2300 kcal erfassen'); /* 2.29.0: Name des Ernährungsprotokolls statt „Standardtag“ */
    expect(await logDoc(page, TODAY)).toBeNull();
    await page.locator(`${ER} #hdToday .bl2-btn.big`).click();
    await expect.poll(() => logDoc(page, TODAY).then((d) => !!d), { timeout: 8000 }).toBe(true);
    await expect(page.locator(`${ER} #hdToday .bl2-say`)).not.toHaveText('Noch nichts erfasst.');
    await expect(page.locator(`${ER} #hdToday .bl2-btn.big`)).toContainText('Mahlzeit hinzufügen');
    await expect(page.locator('.toast').filter({ hasText: 'erfasst' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Rückgängig' }).first().click();
    await expect.poll(() => logDoc(page, TODAY), { timeout: 8000 }).toBeNull();
    await expect(page.locator(`${ER} #hdToday .bl2-say`)).toHaveText('Noch nichts erfasst.');
    expect(errors).toEqual([]);
  });

  test('E2 Rückgängig löscht keinen inzwischen geänderten Tag', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await go(page, 'heute');
    const res = await page.evaluate(async () => {
      const r = await BL.er.erfasseStandard({ leise: true });
      const d = await BL.store(''); const s = await d.doc('ernaehrung_log/2026-11-10').get(); const doc = s.data();
      doc.erfasst = '2026-11-10T09:09:09.000Z'; doc.geprueft = true; await d.doc('ernaehrung_log/2026-11-10').set(doc);
      await new Promise((x) => setTimeout(x, 500));
      const u = await r.undo();
      return { ok: r.ok, undo: u && u.ok };
    });
    expect(res).toEqual({ ok: true, undo: false });
    expect(await logDoc(page, TODAY)).not.toBeNull();
    expect(errors).toEqual([]);
  });

  test('E2b Abnahme: Rückgängig löscht keinen Tag, dem inzwischen eine Mahlzeit hinzugefügt wurde (log_meal behält „erfasst“)', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await go(page, 'heute');
    const res = await page.evaluate(async () => {
      const r = await BL.er.erfasseStandard({ leise: true });
      /* wie log_meal (core/41-tools-write.js): vorhandenen Tag klonen, Extra anhängen, erfasst und geprueft unverändert */
      const d = await BL.store(''); const s = await d.doc('ernaehrung_log/2026-11-10').get(); const doc = s.data();
      doc.extra = (doc.extra || []).concat([{ text: 'Apfel', kcal: 80 }]); await d.doc('ernaehrung_log/2026-11-10').set(doc);
      const u = await r.undo();   /* sofort, ohne auf den Zwischenspeicher zu warten */
      return { ok: r.ok, undo: u && u.ok };
    });
    expect(res).toEqual({ ok: true, undo: false });
    const doc = await logDoc(page, TODAY);
    expect(doc).not.toBeNull();
    expect(JSON.stringify(doc.extra)).toContain('Apfel');
    expect(errors).toEqual([]);
  });

  test('E2c Abnahme: Erfassen von Heute („Als Nächstes“) lässt einen offenen Tagesdialog unberührt', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await go(page, 'verlauf');
    await page.locator(`${ER} #vlWeek .bl2-wd`).nth(2).click();   // 06.11. offen: Dialog für einen neuen Tag
    await expect(page.locator(`${ER} #vlModalBackdrop.open`)).toBeVisible();
    await page.locator(`${ER} #vlNotiz`).fill('angefangen');
    const r = await page.evaluate(async () => { const x = await BL.er.erfasseStandard({ leise: true }); return { ok: x.ok, grund: x.grund }; });
    expect(r).toEqual({ ok: false, grund: 'dialog' });
    await expect(page.locator(`${ER} #vlModalBackdrop.open`)).toBeVisible();
    await expect(page.locator(`${ER} #vlDatum`)).toHaveValue('2026-11-06');
    await expect(page.locator(`${ER} #vlNotiz`)).toHaveValue('angefangen');
    expect(await logDoc(page, TODAY)).toBeNull();
    expect(errors).toEqual([]);
  });

  test('E2d Abnahme: „Als Nächstes“ auf Heute erfasst den Standardtag mit Rückgängig; Rückgängig lässt den Tag wieder offen', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page, { now: '2026-11-10T19:00:00+01:00' });
    await page.evaluate(async () => {
      const s = await BL.store(''); await s.doc('befinden/2026-11-10').set({ datum: '2026-11-10', t: 1 });
      const c = await s.doc('config/ui').get(); const o = c && c.exists !== false ? c.data() : { version: 2 };
      o.tagesuhr = o.tagesuhr || {}; o.tagesuhr.zeiten = Object.assign({}, o.tagesuhr.zeiten, { checkin: '05:00', ernaehrung: '06:00', morgens: '23:00', mittags: '23:10', training: '23:20' });
      await s.doc('config/ui').set(o);
    });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
    await go(page, 'heute');   /* Modul Ernährung gestartet: nur dann erfasst „Als Nächstes“ direkt (sonst öffnet es Ernährung) */
    await page.evaluate(() => BL.nav.go('uebersicht'));
    const card = page.locator('#host-ov #nextBox .bl2-next');
    await expect(card).toContainText('Ernährung', { timeout: 10000 });
    await card.locator('.bl2-btn').click();
    await expect.poll(() => logDoc(page, TODAY).then((d) => !!d), { timeout: 8000 }).toBe(true);
    expect(await page.evaluate(() => BL.nav.current())).toBe('uebersicht');
    const t = page.locator('.toast').filter({ hasText: 'erfasst' }).first();
    await expect(t).toBeVisible();
    await t.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(() => logDoc(page, TODAY), { timeout: 8000 }).toBeNull();
    expect(errors).toEqual([]);
  });

  test('E2f S-1 Erfassen aus dem Kern (BL.ernaehrung): offener Tagesdialog bleibt unberührt, vorhandener Tag wird nicht überschrieben', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    /* Dialog im Modul öffnen, danach über den Kern erfassen */
    await go(page, 'verlauf');
    await page.locator(`${ER} #vlWeek .bl2-wd`).nth(2).click();
    await expect(page.locator(`${ER} #vlModalBackdrop.open`)).toBeVisible();
    await page.locator(`${ER} #vlNotiz`).fill('angefangen');
    const r = await page.evaluate(async () => { const x = await BL.ernaehrung.erfasseStandard({ leise: true }); return { ok: x.ok, grund: x.grund }; });
    expect(r).toEqual({ ok: false, grund: 'dialog' });
    await expect(page.locator(`${ER} #vlNotiz`)).toHaveValue('angefangen');
    expect(await logDoc(page, TODAY)).toBeNull();
    await page.locator(`${ER} #vlCancelBtn`).click();
    /* vorhandener Tag: nichts schreiben */
    await seed(page, { [TODAY]: { mahlzeiten: 1 } });
    const vor = await logDoc(page, TODAY);
    const r2 = await page.evaluate(async () => { const x = await BL.ernaehrung.erfasseStandard({ leise: true }); return { ok: x.ok, grund: x.grund }; });
    expect(r2).toEqual({ ok: false, grund: 'vorhanden' });
    expect(await logDoc(page, TODAY)).toEqual(vor);
    expect(errors).toEqual([]);
  });

  /* S-6 (Auflage aus der Abnahme E): je Zustand genau der erwartete Satz (Standardtag 2.384 kcal, 138,3 g Protein, 52,7 g Ballaststoffe; Ziele 2.300 / 150 / 30) */
  test('E3 Heute: je Zustand genau der erwartete Satz (Protein, zwei Mahlzeiten, Ballaststoffe, im Ziel, über Ziel, nicht ausgewertet, Rundung)', async ({ page }) => {
    test.setTimeout(240000);
    const errors = await start(page);
    const say = page.locator(`${ER} #hdToday .bl2-say`);
    const neu = async () => { await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady()); await go(page, 'heute'); };
    await seed(page, { [TODAY]: {} });
    await neu();
    await expect(say).toHaveText('Noch 12 g Protein offen.');                       // 150 − 138,3 = 11,7 → 12
    await expect(page.locator(`${ER} #hdToday .hd-kopf .bl2-sm`)).toHaveText('2.384 von 2.300 kcal.');
    const voll = await logDoc(page, TODAY);
    await seed(page, { [TODAY]: { mahlzeiten: 2 } });
    await neu();
    await expect(say).toHaveText('Noch 82 g Protein offen.');                       // 67,5 g erscheinen als 68 („68 von 150 g“): 150 − 68 = 82 (S-5; vorher 83 aus 82,5 aufgerundet)
    await expect(page.locator(`${ER} #hdToday`)).toContainText('68 von 150 g Protein');
    await page.evaluate(async (d) => { const db = await BL.store(''); await db.doc('ernaehrung_log/2026-11-10').set(d); }, voll);   // ganzer Standardtag zurück
    await setZiele(page, { ziel_protein: 100, ziel_ballaststoffe: 60 });
    await neu();
    await expect(say).toHaveText('Noch 7 g Ballaststoffe offen.');                  // 60 − 52,7 = 7,3 → 7 (Protein im Ziel)
    await setZiele(page, { ziel_protein: 100, ziel_ballaststoffe: 30 });
    await neu();
    await expect(say).toHaveText('Im Ziel.');
    await setZiele(page, { ziel_kcal: 2000, ziel_protein: 100, ziel_ballaststoffe: 30 });
    await neu();
    await expect(say).toHaveText('Über dem Kalorienziel.');                         // 2.384 von 2.000 kcal = 119 %
    await setZiele(page, { ziel_kcal: 2300, ziel_protein: 150, ziel_ballaststoffe: 30 });
    await page.evaluate(async () => { const d = await BL.store(''); const s = await d.doc('ernaehrung_log/2026-11-10').get(); const o = s.data(); o.auswerten = false; await d.doc('ernaehrung_log/2026-11-10').set(o); });
    await neu();
    await expect(say).toHaveText('Heute nicht ausgewertet.');
    expect(errors).toEqual([]);
  });

  test('E3c S-5 Rundung: gerundeter Stand gleich Ziel gilt als erreicht, Satz und Legende zeigen dieselbe Zahl', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await seed(page, { [TODAY]: {} });
    /* Protein 138,3 g gegen Ziel 138,4 g: beide erscheinen als 138 (vorher: „Noch 1 g Protein offen.“ neben „138 von 138 g“) */
    await setZiele(page, { ziel_protein: 138.4, ziel_ballaststoffe: 30 });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
    await go(page, 'heute');
    await expect(page.locator(`${ER} #hdToday .bl2-say`)).toHaveText('Im Ziel.');
    await expect(page.locator(`${ER} #hdToday`)).toContainText('138 von 138 g Protein');
    /* knapp darunter, aber gerundet verschieden: Ziel 139,0 g → Rest 1 g, Legende „138 von 139 g“ */
    await setZiele(page, { ziel_protein: 139, ziel_ballaststoffe: 30 });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
    await go(page, 'heute');
    await expect(page.locator(`${ER} #hdToday .bl2-say`)).toHaveText('Noch 1 g Protein offen.');
    await expect(page.locator(`${ER} #hdToday`)).toContainText('138 von 139 g Protein');
    expect(errors).toEqual([]);
  });

  test('E3b Abnahme: über dem Kalorienziel ist der Kalorienring in der Abweichungsfarbe (wie vor D3 E), Satz und Ring stimmen überein', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await seed(page, { [TODAY]: {} });
    /* Ziel des Standardtags unter die Tagessumme (2.384 kcal) senken: über 105 % */
    await page.evaluate(async () => { const d = await BL.store(''); const s = await d.doc('beispieltag/standard').get(); const o = s.data(); o.ziel_kcal = 2000; await d.doc('beispieltag/standard').set(o); });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
    await go(page, 'heute');
    await expect(page.locator(`${ER} #hdToday .bl2-say`)).toHaveText('Über dem Kalorienziel.');
    await expect(page.locator(`${ER} #hdToday .bl2-arc.is-dv`)).toHaveCount(1);
    await expect(page.locator(`${ER} #hdToday .bl2-key i.is-dv`)).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('E4 Tageswechsel: Heute zeigt nach Mitternacht den neuen Tag', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await seed(page, { [TODAY]: {} });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
    await go(page, 'heute');
    await expect(page.locator(`${ER} #hdToday .bl2-say`)).not.toHaveText('Noch nichts erfasst.');
    await page.clock.setFixedTime(new Date('2026-11-11T08:00:00+01:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator(`${ER} #hdToday .bl2-say`)).toHaveText('Noch nichts erfasst.');
    expect(errors).toEqual([]);
  });

  for (const size of [320, 375]) {
    test(`E5 Verlauf ${size} px: Satz, Wochenleiste (Trefferfläche 44 px), Vergleichsbalken, Check-Karte`, async ({ page }) => {
      test.setTimeout(120000);
      const errors = await start(page, { size });
      await seed(page, { '2026-11-04': {}, '2026-11-05': {}, '2026-11-07': { mahlzeiten: 3 }, '2026-11-08': {}, [TODAY]: {} });
      await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
      await go(page, 'verlauf');
      await expect(page.locator(`${ER} #vlSay`)).toHaveText('5 von 7 Tagen erfasst.');
      const zellen = page.locator(`${ER} #vlWeek .bl2-wd`);
      await expect(zellen).toHaveCount(7);
      for (let i = 0; i < 7; i++) {
        const b = await zellen.nth(i).boundingBox();
        expect(b.width, 'Zelle ' + i).toBeGreaterThanOrEqual(44);
        expect(b.height).toBeGreaterThanOrEqual(44);
      }
      await expect(page.locator(`${ER} #vlCmp .bl2-cmp`)).toHaveCount(3);
      expect(await noHScroll(page)).toBe(true);
      await expect(page.locator(`${ER} #vlExt [data-ext="er-check"]`)).toBeVisible();
      expect(await page.locator('#host-ov [data-ext="er-check"]').count()).toBe(0);
      // Tipp auf einen erfassten Tag öffnet die Zeile, auf einen offenen den Dialog
      await zellen.nth(1).click();   // 05.11. erfasst
      await expect(page.locator(`${ER} #vlList .vl-day.open`)).toHaveCount(1);
      await zellen.nth(2).click();   // 06.11. offen
      await expect(page.locator(`${ER} #vlModalBackdrop.open`)).toBeVisible();
      expect(errors).toEqual([]);
    });
  }

  test('E5b Abnahme: Verlauf zählt überall gleich (Satz, Liste) und formatiert Ø wie die Balken', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await seed(page, { '2026-11-05': {}, '2026-11-07': {}, [TODAY]: {} });
    await page.evaluate(async () => { const d = await BL.store(''); const s = await d.doc('ernaehrung_log/2026-11-07').get(); const o = s.data(); o.auswerten = false; await d.doc('ernaehrung_log/2026-11-07').set(o); });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
    await go(page, 'verlauf');
    await expect(page.locator(`${ER} #vlSay`)).toHaveText('2 von 7 Tagen erfasst, 1 nicht ausgewertet.');      /* Rechenprüfung 03.12.: nicht ausgewertete Tage stehen im Satz */
    await expect(page.locator(`${ER} #vlListHeading`)).toHaveText('Erfasste Tage · 2 von 7 · 1 nicht ausgewertet');
    await expect(page.locator(`${ER} #vlSub`)).toHaveText(/^Ø \d\.\d{3} kcal, Ø \d+ g Protein\.$/);
    expect(errors).toEqual([]);
  });

  test('E6 Heute führt mit „n Tage zu prüfen“ zum Verlauf (Einzahl und Mehrzahl)', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await seed(page, { '2026-11-04': {}, '2026-11-05': {}, '2026-11-08': {} });
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
    await go(page, 'heute');
    const hint = page.locator(`${ER} #hdHint button, ${ER} #hdHint .bl2-hint`).first();
    await expect(hint).toContainText(/^\d+ Tage zu prüfen/);
    const n = await page.evaluate(() => BL.erCheck.state().eintraege.length);
    await expect(hint).toContainText(`${n} ${n === 1 ? 'Tag' : 'Tage'} zu prüfen`);
    await hint.click();
    await expect(page.locator(`${ER} #panel-verlauf`)).toHaveClass(/active/);
    expect(errors).toEqual([]);
  });

  test('E6b S-2 Hinweis-Zeile in der Einzahl: „1 Tag zu prüfen“ (de), „1 day to check“ (en)', async ({ page }) => {
    test.setTimeout(180000);
    for (const lang of [null, 'en']) {
      const errors = await start(page, lang ? { lang } : {});
      await seed(page, { '2026-11-03': {}, '2026-11-04': {}, '2026-11-05': {}, '2026-11-06': {}, '2026-11-07': {}, '2026-11-09': {} });
      await page.evaluate((l) => { try { if (l) localStorage.setItem('bl.lang', l); else localStorage.removeItem('bl.lang'); } catch (e) { /* egal */ } }, lang);
      await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
      await go(page, 'heute');
      const n = await page.evaluate(() => BL.erCheck.state().eintraege.length);
      const hint = page.locator(`${ER} #hdHint button, ${ER} #hdHint .bl2-hint`).first();
      if (n === 1) await expect(hint).toContainText(lang ? '1 day to check' : '1 Tag zu prüfen');
      else await expect(hint).toContainText(lang ? `${n} days to check` : `${n} Tage zu prüfen`);
      expect(n, 'Einzahl-Fall erreicht').toBe(1);
      expect(errors).toEqual([]);
    }
  });

  test('E7 Plan und Lebensmittel: Hauptaktionen, Vorlagen-Pillen, Kacheln', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page, { size: 320 });
    await go(page, 'tag');
    await expect(page.locator(`${ER} #tagEditBtn`)).toContainText('Standardtag bearbeiten');
    await expect(page.locator(`${ER} #tagHeading`)).toHaveText('Vorlage Standardtag: 2.384 kcal (Ziel 2.300)');       // S-4: Antwort-Satz, Unterzeile mit dem Ziel bleibt
    await expect(page.locator(`${ER} #tagSub`)).toHaveText('2.384 kcal bei Ziel 2.300 kcal, Ziel 150 g Protein.');
    const pillen = page.locator(`${ER} #tagChips .chip`);
    expect(await pillen.count()).toBeGreaterThan(1);
    for (let i = 0; i < await pillen.count(); i++) {
      const b = await pillen.nth(i).boundingBox(); expect(b.height).toBeGreaterThanOrEqual(44);
      expect(await pillen.nth(i).evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e.firstChild); const t = r.getBoundingClientRect(), b = e.getBoundingClientRect(); return t.left >= b.left - 1 && t.right <= b.right + 1; }), 'Name der Vorlage vollständig sichtbar').toBe(true);   /* Trefferflächen-Pseudoelement zählt nicht zu scrollWidth, daher der Textbereich */
    }
    await page.locator(`${ER} #tagEditBtn`).click();
    await expect(page.locator(`${ER} #tagModalBackdrop.open`)).toBeVisible();
    await page.keyboard.press('Escape');
    await go(page, 'lebensmittel');
    const nLm = (await page.locator(`${ER} #lmStats b`).first().textContent()).trim();           // Zahl der bisherigen Zählzeile
    await expect(page.locator(`${ER} #lmSay`)).toHaveText(`${nLm} Lebensmittel.`);                 // S-4: Satz und Zählzeile nennen dieselbe Zahl
    await expect(page.locator(`${ER} #lmStats`)).toContainText('Lebensmittel für dich');           // bisherige Zählzeile ist die Unterzeile
    const erst = await page.evaluate(() => { const r = document.querySelector('#host-er').shadowRoot || document; const i = r.querySelector('#lmSearch'); const b = r.querySelector('#lmAddBtn'); return !!(i.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); });
    expect(erst).toBe(true);   // Suche steht über der Hauptaktion
    await expect(page.locator(`${ER} #lmAddBtn`)).toContainText('Lebensmittel anlegen');
    expect(await page.locator(`${ER} #lmActs .bl2-act`).count()).toBeGreaterThanOrEqual(2);
    await page.locator(`${ER} #lmAddBtn`).click();
    await expect(page.locator(`${ER} #lmModalBackdrop.open`)).toBeVisible();
    expect(errors).toEqual([]);
  });

  for (const [theme, size] of [['dark', 320], ['light', 375]]) {
    test(`E8 vier Reiter ${theme} ${size} px: keine Großbuchstaben, kein Mono, kein waagerechtes Scrollen, Namen ohne „undefined“`, async ({ page }) => {
      test.setTimeout(180000);
      const errors = await start(page, { theme, size });
      await seed(page, { '2026-11-05': {}, '2026-11-08': {}, [TODAY]: {} });
      await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
      for (const sub of ['heute', 'verlauf', 'tag', 'lebensmittel']) {
        await go(page, sub);
        await page.evaluate(() => { const w = (r) => { r.querySelectorAll('details').forEach((d) => { d.open = true; }); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document); });
        await page.waitForTimeout(400);
        expect(await page.evaluate(REGELN), sub).toEqual([]);
        expect(await noHScroll(page), sub).toBe(true);
        const namen = await page.evaluate(() => { const o = []; const w = (r) => { r.querySelectorAll('[aria-label]').forEach((e) => { if (/undefined|null|NaN/.test(e.getAttribute('aria-label'))) o.push(e.getAttribute('aria-label')); }); r.querySelectorAll('*').forEach((e) => { if (e.shadowRoot) w(e.shadowRoot); }); }; w(document); return o; });
        expect(namen, sub).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
  }

  test('E9 Tastatur: Hauptaktion und Kacheln auf Heute sind erreichbar, Trefferflächen 44 px', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await go(page, 'heute');
    const ziele = page.locator(`${ER} #hdToday .bl2-btn, ${ER} #hdToday .bl2-act`);
    const n = await ziele.count(); expect(n).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < n; i++) { const b = await ziele.nth(i).boundingBox(); expect(b.height).toBeGreaterThanOrEqual(44); expect(b.width).toBeGreaterThanOrEqual(44); }
    await page.locator(`${ER} #hdToday .bl2-btn.big`).focus();
    await expect(page.locator(`${ER} #hdToday .bl2-btn.big`)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator(`${ER} #hdToday .bl2-act`).first()).toBeFocused();
    expect(errors).toEqual([]);
  });

  /* S-6: Englisch wörtlich, leer und erfasst, auf Heute, Verlauf, Plan, Lebensmittel (Standardtag 2.384 kcal, 138,3 g Protein; Ziele 2.300 / 150 / 30) */
  test('E10 Englisch: Sätze wörtlich, leer und erfasst, auf Heute, Verlauf, Plan und Lebensmittel', async ({ page }) => {
    test.setTimeout(240000);
    const errors = await start(page, { lang: 'en' });
    const neuEn = async () => { await page.evaluate(() => { try { localStorage.setItem('bl.lang', 'en'); } catch (e) { /* egal */ } }); await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady()); };
    /* leer: im Beispiel-Export liegt kein Tag in den letzten 7 Tagen, aber ältere */
    await go(page, 'heute');
    await expect(page.locator(`${ER} #hdToday .bl2-say`)).toHaveText('Nothing logged yet.');
    await expect(page.locator(`${ER} #hdToday .hd-kopf .bl2-sm`)).toHaveText('Template standard day: 2,384 kcal (target 2,300)');
    await expect(page.locator(`${ER} #hdToday .bl2-btn.big`)).toContainText('Log as 2300 kcal');
    await go(page, 'verlauf');
    await expect(page.locator(`${ER} #vlSay`)).toHaveText('0 of 7 days logged.');
    await go(page, 'tag');
    await expect(page.locator(`${ER} #tagHeading`)).toHaveText('Template standard day: 2,384 kcal (target 2,300)');
    await expect(page.locator(`${ER} #tagSub`)).toHaveText('2,384 kcal against a target of 2,300 kcal, target 150 g protein.');
    await go(page, 'lebensmittel');
    const nLm = (await page.locator(`${ER} #lmStats b`).first().textContent()).trim();
    await expect(page.locator(`${ER} #lmSay`)).toHaveText(`${nLm} foods.`);
    /* erfasst */
    await seed(page, { [TODAY]: {} });
    await neuEn();
    await go(page, 'heute');
    await expect(page.locator(`${ER} #hdToday .bl2-say`)).toHaveText('12 g protein to go.');
    await expect(page.locator(`${ER} #hdToday .hd-kopf .bl2-sm`)).toHaveText('2,384 of 2,300 kcal.');
    await expect(page.locator(`${ER} #hdToday .bl2-btn.big`)).toContainText('Add meal');
    await go(page, 'verlauf');
    await expect(page.locator(`${ER} #vlSay`)).toHaveText('1 of 7 days logged.');
    await expect(page.locator(`${ER} #vlSub`)).toHaveText('Avg 2,384 kcal, avg 138 g protein.');
    await expect(page.locator(`${ER} #vlCmp .vl-cmp-zeitraum`)).toHaveText('Avg 7 days');
    await go(page, 'tag');
    await expect(page.locator(`${ER} #tagHeading`)).toHaveText('Template standard day: 2,384 kcal (target 2,300)');
    await go(page, 'lebensmittel');
    await expect(page.locator(`${ER} #lmSay`)).toHaveText(`${nLm} foods.`);
    /* ganz leerer Verlauf */
    await clearLogs(page);
    await neuEn();
    await go(page, 'verlauf');
    await expect(page.locator(`${ER} #vlSay`)).toHaveText('No day logged yet.');
    await expect(page.locator(`${ER} #vlAddBtn`)).toHaveText('Log a day');
    expect(errors).toEqual([]);
  });

  test('E5c S-2 Satz und Ø-Unterzeile gelten fest für 7 Tage, die Pillen 7/14/30 wirken auf Balken, Diagramm und Tagesliste', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    /* heute 10.11.: zwei Tage in der Woche, vier weitere davor (bis 30 Tage zurück) */
    const ids = [TODAY, '2026-11-08', '2026-11-02', '2026-10-30', '2026-10-25', '2026-10-15'];
    await seed(page, { [TODAY]: {}, '2026-11-08': { mahlzeiten: 2 }, '2026-11-02': {}, '2026-10-30': {}, '2026-10-25': {}, '2026-10-15': {} });
    await onlyLogs(page, ids);
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
    await go(page, 'verlauf');
    const say = page.locator(`${ER} #vlSay`), sub = page.locator(`${ER} #vlSub`), cap = page.locator(`${ER} #vlCmp .vl-cmp-zeitraum`), kopf = page.locator(`${ER} #vlListHeading`);
    await expect(say).toHaveText('2 von 7 Tagen erfasst.');
    await expect(cap).toHaveText('Ø 7 Tage');
    const sub7 = await sub.textContent(), balken7 = await page.locator(`${ER} #vlCmp .bl2-cmp`).first().getAttribute('aria-label');
    await expect(kopf).toContainText('2 von 7');
    for (const [tage, liste] of [[14, '4 von 14'], [30, '6 von 30']]) {
      await page.locator(`${ER} #vlRange [data-days="${tage}"]`).click();
      await expect(cap).toHaveText(`Ø ${tage} Tage`);                                                        // die Balken nennen ihren Zeitraum
      await expect(kopf).toContainText(liste);                                                               // Tagesliste folgt der Wahl
      await expect(say).toHaveText('2 von 7 Tagen erfasst.');                                                // Satz bleibt bei 7 Tagen
      await expect(sub).toHaveText(sub7 || '');                                                              // Ø-Unterzeile ebenso
    }
    expect(await page.locator(`${ER} #vlCmp .bl2-cmp`).first().getAttribute('aria-label')).not.toBe(balken7);   // Balken rechnen über 30 Tage (anderer Ø)
    expect(errors).toEqual([]);
  });

  test('E5d S-3 leerer Verlauf: ein Satz, ein Knopf „Tag erfassen“ (sichtbar, bedienbar), keine alte Zeile mit „+ Tag erfassen“', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page);
    await clearLogs(page);
    await page.reload(); await page.waitForFunction(() => window.BL && BL.nav && BL.i18n.isReady());
    await go(page, 'verlauf');
    await expect(page.locator(`${ER} #vlSay`)).toHaveText('Noch kein Tag erfasst.');
    const btn = page.locator(`${ER} #vlAddBtn`);
    await expect(btn).toBeVisible(); await expect(btn).toHaveText('Tag erfassen'); await expect(btn).toBeEnabled();
    const b = await btn.boundingBox(); expect(b.height).toBeGreaterThanOrEqual(44);
    const text = await page.locator(`${ER} #panel-verlauf`).innerText();
    expect(text).not.toMatch(/\+ Tag erfassen|legt den ersten Eintrag an/);
    expect(text.match(/Noch kein Tag erfasst\./g)).toHaveLength(1);                                         // Satz nicht doppelt
    for (const q of ['#vlWeek', '#vlSteuer', '#vlCmp', '#vlChartFold', '#vlList']) await expect(page.locator(`${ER} ${q}`), q).toBeHidden();
    expect(await noHScroll(page)).toBe(true);
    await btn.click();                                                                                      // öffnet den bestehenden Dialog für heute
    await expect(page.locator(`${ER} #vlModalBackdrop.open`)).toBeVisible();
    await expect(page.locator(`${ER} #vlDatum`)).toHaveValue(TODAY);
    expect(errors).toEqual([]);
  });
});
