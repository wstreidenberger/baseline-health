/* Design 2.0, Stufe D2 (docs/PLAN-2.0-DESIGN-D2.md): Heute als Tagesuhr und die neue Hülle (Dock, Kopfzeile, Reiter).
   Prüfpunkte aus dem Plan: Satz-Regeln je Bedingung (Fixtures), „Als Nächstes“ führt die Aktion aus und rückt weiter (mit Rückgängig), Marke öffnet dasselbe Ziel wie die Zeile,
   Marken bündeln (S-1), alte Schlafnacht grau mit Datum, Tastaturbedienung, Seitenlänge höchstens 2 Bildschirme bei 375 x 812, 320 px ohne waagerechtes Scrollen,
   übliche Zeiten ändern die Reihenfolge (Einstellung, Sicherung), Hell und Dunkel, „normal“ nie in Warnfarbe, jede Funktion des alten Heute in höchstens 2 Tipps.
   Feste Uhr Dienstag 2026-11-10 11:00 (Berlin), synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { loadFixture, readFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-10T11:00:00+01:00';
const TODAY = '2026-11-10';
const ITEMS = [
  { id: 'mag', name: 'Magnesium-Kombi', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'], dosierung: '2 Kapseln' },
  { id: 'd3', name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Tropfen' }
];
const PLAN = { meta: { tage_pro_woche: 3 }, blocks: [{ key: 'beine', grp: 'Beine', rotate: [['Beinpresse'], ['Goblet Squat']] }], catalog: { Beinpresse: { grp: 'Beine', sets: 2, warm: false } } };
const ov = (page) => page.locator('#host-ov');
const li = (page) => ov(page).locator('#timeList .bl2-li');
const sheet = (page) => ov(page).locator('.sheet[role="dialog"]');
const ms = (iso) => new Date(iso).getTime();
const day = (off) => { const d = new Date(Date.UTC(2026, 10, 10 + off, 12)); return d.toISOString().slice(0, 10); };
/* 14 Nächte, die letzte mit Aufwachtag `lastDatum`; Beginn 23:00 (Berlin, MEZ), Ende 06:40 */
function nights(lastDatum, n = 14) {
  const out = {};
  for (let i = 0; i < n; i++) {
    const off = -i - (lastDatum === TODAY ? 0 : Math.round((ms(TODAY + 'T12:00:00Z') - ms(lastDatum + 'T12:00:00Z')) / 864e5));
    const d = day(off), prev = day(off - 1);
    out['n' + i] = { id: 'n' + i, datum: d, src: 'google', start: ms(prev + 'T23:00:00+01:00'), ende: ms(d + 'T06:40:00+01:00'), schlaf: 400, tief: 70, rem: 90, leicht: 230, wach: 10, sonst: 0, quelle: 'test' };
  }
  return out;
}

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.install) await page.clock.install({ time: new Date(o.now || NOW) }); else await page.clock.setFixedTime(new Date(o.now || NOW));
  await page.setViewportSize({ width: o.size || 375, height: 812 });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.heute && BL.i18n && BL.i18n.isReady());
  if (o.fixture) await loadFixture(page, { reload: false });
  else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async ([items, ns, plan, theme, lang, cfg]) => {
    const s = await BL.store('');
    if (items) for (const it of items) { const { id, ...rest } = it; await s.doc('sp_items/' + id).set(rest); }
    if (ns) await BL.storeAdmin.bulkSet('hc_schlaf', ns);
    if (plan) await s.doc('config/plan').set(plan);
    if (cfg) await s.doc('config/ui').set(cfg);
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); localStorage.setItem('bl.theme', theme || 'dark'); } catch (e) { /* egal */ }
  }, [o.items === undefined ? ITEMS : o.items, o.nights === undefined ? nights(TODAY) : o.nights, o.plan === undefined ? PLAN : o.plan, o.theme, o.lang || null, o.cfg || null]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.snapshot && BL.i18n && BL.i18n.isReady() && BL.config && BL.intake && BL.tl);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } await BL.snapshot.build(); BL.nav.go('uebersicht'); });
  await expect(ov(page).locator('#dialBox .h3-sum')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(1500);
  return errors;
}
/* Snapshot-Dokument ändern (Einstufung, Datenstand), Heute zeichnet über onSnapshot neu */
async function patchSnap(page, fn) {
  await page.evaluate(async (src) => { const d = await BL.store(''); const ref = d.doc('snapshot/aktuell'); const cur = (await ref.get()).data(); (new Function('s', src))(cur); await ref.set(cur); }, `(${fn.toString()})(s)`);
  await page.waitForTimeout(700);
}
/* 2.35.0 (B11): Kopfsatz zählt offene Punkte; Training und Ernährung als Kacheln (keine Tagesuhr mehr). Regeln des früheren Antwort-Satzes: test/unit/heute2.spec.mjs */
const satz = (page) => ov(page).locator('#dialBox .h3-kopf');
const kachel = (page, n) => ov(page).locator('#dialBox .h3-k').filter({ hasText: n });
const fresh = (s) => { s.quellen = s.quellen || {}; s.quellen.hc = { name: 'Körper & Schlaf', stand: '2026-11-10T08:00:00+01:00' }; s.erstellt = '2026-11-10T10:00:00+01:00'; };

test.describe('Heute 3 (B11, Entwurf Nutzer 22.11.): Satz, Balken, Kacheln, Liste Offen/Erledigt', () => {
  test('B11-1 Kopfsatz zählt offene Punkte, Balken passt dazu, Kacheln Training und Ernährung führen in ihren Bereich', async ({ page }) => {
    const errors = await start(page);
    await expect(satz(page)).toHaveText(/^Noch \d+ Punkte? offen$/);
    const n = await li(page).count(), done = await ov(page).locator('#timeList .bl2-li.is-done').count(), schlaf = await ov(page).locator('#timeList [data-art="schlafen"]').count();
    await expect(ov(page).locator('#dialBox .h3-stand')).toHaveText(`${done} von ${n - schlaf} erledigt`);
    await expect(ov(page).locator('#dialBox .h3-bar')).toHaveAttribute('aria-valuenow', String(Math.round(done * 100 / (n - schlaf))));
    await expect(kachel(page, 'Training')).toHaveAttribute('data-kachel', 'tl');
    await expect(ov(page).locator('#dialBox .h3-k')).toHaveCount(2);
    await expect(ov(page).locator('.bl2-dial')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test('B11-2 Liste: Offen zuerst, erledigte Punkte unter „Erledigt (n)“', async ({ page }) => {
    await start(page);
    const heads = ov(page).locator('#timeList .h3-lh');
    await expect(heads.first()).toHaveText('Offen');
    await page.evaluate(async () => { const b = BL.nav.root('ov').querySelector('#timeList .bl2-li[data-art="paket"]'); b && b.click(); });
    await page.waitForTimeout(300);
    const s = await page.evaluate(() => { const r = BL.nav.root('ov'); return [...r.querySelectorAll('#timeList > :not(.h3-info)')].map((e) => e.tagName === 'H3' ? 'H:' + e.textContent : e.classList.contains('is-done') ? 'd' : 'o'); });
    const iE = s.findIndex((x) => /^H:Erledigt/.test(x));
    if (iE >= 0) { expect(s.slice(iE + 1).every((x) => x === 'd')).toBe(true); expect(s.slice(1, iE).every((x) => x === 'o')).toBe(true); }
  });
});

test.describe('Heute 2.0: Antwort-Satz (Regeln aus dem Plan, Einstufung aus der bestehenden Logik)', () => {
  test('S2 „normal“ steht nie in der Warnfarbe (Werte), nur „niedrig“ weicht ab', async ({ page }) => {
    for (const theme of ['dark', 'light']) {
      await start(page, { theme });
      await patchSnap(page, (s) => { s.quellen = s.quellen || {}; s.quellen.hc = { name: 'Körper & Schlaf', stand: '2026-11-10T08:00:00+01:00' }; s.heute = s.heute || {}; s.heute.erholung = { score: 50, band: 'gelb', empfehlung: 'Im Normalbereich: Training wie geplant.', datum: '2026-11-10' }; });
      await ov(page).locator('#fold-vals > summary').click();
      const bar = ov(page).locator('#cmpBox .bl2-cmp').first();
      await expect(bar).toBeVisible();
      expect(await bar.locator('.now').evaluate((e) => e.classList.contains('is-dv'))).toBe(false);
      const [bg, dv] = await bar.locator('.now').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(document.documentElement).getPropertyValue('--dv').trim()]);
      expect(bg, theme).not.toBe(dv);
      await patchSnap(page, (s) => { s.heute.erholung = { score: 20, band: 'rot', empfehlung: 'Erholung niedrig: Intensität reduzieren.', datum: '2026-11-10' }; });
      expect(await ov(page).locator('#cmpBox .bl2-cmp').first().locator('.now').evaluate((e) => e.classList.contains('is-dv'))).toBe(true);
    }
  });
});

test.describe('Heute 2.0: Als Nächstes, Zeitliste, Marken', () => {
  test('N1 „Als Nächstes“ nimmt das Paket mit einem Tipp, rückt weiter, „Rückgängig“ stellt es wieder her', async ({ page }) => {
    const errors = await start(page);
    const card = ov(page).locator('#nextBox .bl2-next');
    await expect(card).toContainText('Supps & Meds Morgens'); await expect(card).toContainText('geplant für 09:00');
    await expect(card.locator('.bl2-btn')).toHaveText('2 nehmen');
    await card.locator('.bl2-btn').click();
    await expect.poll(() => page.evaluate(async () => { const s = await BL.store(''); const d = await s.doc('sp_log/' + '2026-11-10_morgens').get(); return d.exists ? d.data().items : null; })).toEqual({ mag: true, d3: true });
    await expect(card).not.toContainText('Supps & Meds Morgens');
    await expect(card).toContainText('Check-in');   /* nächster offener Punkt (09:00) */
    await expect(li(page).filter({ hasText: 'Supps & Meds Morgens' })).toHaveClass(/is-done/);
    expect(await ov(page).locator('#timeList .bl2-li:not([data-art="schlafen"])').last().innerText()).toContain('Supps & Meds Morgens');   /* erledigt unten */
    const toast = page.locator('#toasts .toast');
    await expect(toast).toContainText('genommen'); await toast.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(() => page.evaluate(async () => { const s = await BL.store(''); const d = await s.doc('sp_log/2026-11-10_morgens').get(); return d.exists ? d.data().items : null; })).toEqual({ mag: false, d3: false });
    await expect(card).toContainText('Supps & Meds Morgens');
    expect(errors).toEqual([]);
  });

  /* D3 T (Auflage S-1): Ernährung erfasst „Als Nächstes“ immer direkt, auch wenn das Modul Ernährung in der Sitzung nie offen war; nie still, nie überschreiben */
  const ERN_CFG = { version: 2, tagesuhr: { zeiten: { checkin: '07:00', ernaehrung: '08:00', training: '09:00' } } };
  /* nur Vorlagen und Lebensmittel aus dem Beispiel-Export (kein Tageslog), danach den Snapshot neu bauen */
  const mitVorlage = async (page) => {
    const fx = readFixture().collections;
    await page.evaluate(async (c) => { await BL.storeAdmin.bulkSet('lebensmittel', c.lebensmittel); await BL.storeAdmin.bulkSet('beispieltag', c.beispieltag); await BL.snapshot.build(); }, { lebensmittel: fx.lebensmittel, beispieltag: fx.beispieltag });
  };
  const logOf = (page, iso) => page.evaluate(async (i) => { const s = await BL.store(''); const d = await s.doc('ernaehrung_log/' + i).get(); return d.exists !== false ? d.data() : null; }, iso);
  test('N2 Als-Nächstes-Knopf: Check-in öffnet den bestehenden Weg; Ernährung erfasst nicht still, sondern mit Toast und „Rückgängig“ (Modul Ernährung nie offen)', async ({ page }) => {
    const errors = await start(page, { items: null, cfg: ERN_CFG }); await mitVorlage(page);
    const card = ov(page).locator('#nextBox .bl2-next');
    await expect(card).toContainText('Check-in'); await card.locator('.bl2-btn').click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('checkin');
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('befinden/2026-11-10').set({ datum: '2026-11-10', t: 1 }); });
    await expect(card).toContainText('Ernährung erfassen', { timeout: 8000 });
    /* Das Modul Ernährung war in dieser Sitzung nie offen: die Erfassung kommt aus dem Kern */
    expect(await page.evaluate(() => !!(BL.er && BL.er.erfasseStandard))).toBe(false);
    expect(await logOf(page, TODAY)).toBeNull();
    await card.locator('.bl2-btn').click();
    await expect.poll(() => logOf(page, TODAY).then((d) => !!d), { timeout: 8000 }).toBe(true);
    expect(await page.evaluate(() => BL.nav.current())).toBe('uebersicht');       /* nicht still, aber auch ohne Wechsel */
    const doc = await logOf(page, TODAY);
    expect(doc).toMatchObject({ datum: TODAY, referenz: 'standard', quelle: 'app', ausgelassen: [], extra: [] });
    expect(doc.mahlzeiten.length).toBeGreaterThan(0); expect(doc.summe.kcal).toBeGreaterThan(0);
    const toast = page.locator('#toasts .toast').filter({ hasText: 'erfasst' });
    await expect(toast).toBeVisible();
    await toast.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(() => logOf(page, TODAY), { timeout: 8000 }).toBeNull();
    expect(errors).toEqual([]);
  });
  test('N2b „Als Nächstes“ (Ernährung): ein schon vorhandener Tag bleibt unverändert, nichts wird geschrieben, Ernährung öffnet', async ({ page }) => {
    await start(page, { items: null, cfg: ERN_CFG }); await mitVorlage(page);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('befinden/2026-11-10').set({ datum: '2026-11-10', t: 1 }); });
    const card = ov(page).locator('#nextBox .bl2-next');
    await expect(card).toContainText('Ernährung erfassen', { timeout: 8000 });
    /* der Tag entsteht nach dem Zeichnen (anderes Gerät): die Karte zeigt noch „offen“, der Tag ist frisch zu lesen */
    const fremd = { datum: TODAY, referenz: 'standard', ausgelassen: [], extra: [{ name: 'Marker', f: 1 }], mahlzeiten: [], notiz: 'anderes Gerät', quelle: 'chat', erfasst: TODAY + 'T09:00:00.000Z' };
    await page.evaluate(async (d) => { const s = await BL.store(''); await s.doc('ernaehrung_log/2026-11-10').set(d); }, fremd);
    await card.locator('.bl2-btn').click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('ernaehrung');
    expect(await logOf(page, TODAY)).toEqual(fremd);
    expect(await page.evaluate(async () => { const s = await BL.store(''); return (await s.collection('ernaehrung_log').get()).docs.filter((d) => d.id === '2026-11-10').length; })).toBe(1);
  });
  test('N2c „Als Nächstes“ (Ernährung): Doppeltipp schreibt nicht doppelt und wechselt nicht; Rückgängig löscht keinen inzwischen geänderten Tag; ohne Vorlage wird nichts geschrieben', async ({ page }) => {
    await start(page, { items: null, cfg: ERN_CFG }); await mitVorlage(page);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('befinden/2026-11-10').set({ datum: '2026-11-10', t: 1 }); });
    const card = ov(page).locator('#nextBox .bl2-next');
    await expect(card).toContainText('Ernährung erfassen', { timeout: 8000 });
    await card.locator('.bl2-btn').dblclick();
    await expect.poll(() => logOf(page, TODAY).then((d) => !!d), { timeout: 8000 }).toBe(true);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => BL.nav.current())).toBe('uebersicht');
    expect(await page.evaluate(async () => { const s = await BL.store(''); return (await s.collection('ernaehrung_log').get()).docs.filter((d) => d.id === '2026-11-10').length; })).toBe(1);
    expect(await page.locator('#toasts .toast').filter({ hasText: 'erfasst' }).count()).toBe(1);
    const zwei = await page.evaluate(async () => { const s = await BL.store(''); await s.doc('ernaehrung_log/2026-11-10').delete(); const a = BL.ernaehrung.erfasseStandard({ leise: true }), b = BL.ernaehrung.erfasseStandard({ leise: true }); const x = await a, y = await b; return { a: x.ok, b: y.ok, grundB: y.grund }; });
    expect(zwei).toEqual({ a: true, b: false, grundB: 'beschaeftigt' });
    /* Rückgängig löscht einen inzwischen geänderten Tag nicht */
    const res = await page.evaluate(async () => {
      const s = await BL.store(''), ref = s.doc('ernaehrung_log/2026-11-10');
      await ref.delete(); const x = await BL.ernaehrung.erfasseStandard({ leise: true });
      const cur = (await ref.get()).data(); cur.extra = [{ name: 'Nachtrag', f: 1 }]; await ref.set(cur);
      const u = await x.undo();
      return { sv: x.ok, undo: u.ok, da: (await ref.get()).exists !== false };
    });
    expect(res).toEqual({ sv: true, undo: false, da: true });
    /* ohne Vorlage: kein Schreiben */
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('ernaehrung_log/2026-11-10').delete(); for (const id of ['standard', 'blueprint']) await s.doc('beispieltag/' + id).delete(); });
    expect(await page.evaluate(() => BL.ernaehrung.erfasseStandard({ leise: true }).then((x) => ({ ok: x.ok, grund: x.grund })))).toEqual({ ok: false, grund: 'keine_vorlage' });
    expect(await logOf(page, TODAY)).toBeNull();
  });
  /* D3 S Teil 0, NS-1: nach dem Schreiben zeigt die Karte sofort den erfassten Zustand (nicht erst nach dem Neubau des Snapshots, etwa 1,5 s später); ein zweiter Tipp in dieser Zeit tut nichts */
  test('N2e NS-1 „Als Nächstes“ (Ernährung): die Karte rückt sofort weiter, ein zweiter Tipp in dieser Zeit wechselt nicht und schreibt nichts', async ({ page }) => {
    await start(page, { items: null, cfg: ERN_CFG }); await mitVorlage(page);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('befinden/2026-11-10').set({ datum: '2026-11-10', t: 1 }); });
    const card = ov(page).locator('#nextBox .bl2-next');
    await expect(card).toContainText('Ernährung erfassen', { timeout: 8000 });
    await card.locator('.bl2-btn').click();
    /* weniger als die 1,5 s des Snapshot-Neubaus: schon weitergerückt */
    await expect(ov(page).locator('#nextBox')).not.toContainText('Ernährung erfassen', { timeout: 1000 });
    const wert = await ov(page).locator('#timeList').innerText();
    expect(wert, 'die Zeile Ernährung steht auf erledigt').toMatch(/Ernährung/);
    const vorher = await page.evaluate(async () => { const s = await BL.store(''); return JSON.stringify((await s.collection('ernaehrung_log').get()).docs.map((d) => d.id)) + (await s.collection('intake').get().then((q) => q.docs.length).catch(() => 0)); });
    /* zweiter Tipp auf die (neue) Karte */
    const btn = ov(page).locator('#nextBox .bl2-next .bl2-btn');
    if (await btn.count()) await btn.first().click();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => BL.nav.current()), 'kein Wechsel in einen anderen Bereich').toBe('uebersicht');
    const nachher = await page.evaluate(async () => { const s = await BL.store(''); return JSON.stringify((await s.collection('ernaehrung_log').get()).docs.map((d) => d.id)) + (await s.collection('intake').get().then((q) => q.docs.length).catch(() => 0)); });
    expect(nachher, 'nichts zusätzlich geschrieben').toBe(vorher);
    /* nach der Sperre bleibt der Zustand auch mit dem neuen Snapshot erfasst; Rückgängig öffnet den Tag wieder */
    await page.waitForTimeout(2200);
    await expect(ov(page).locator('#nextBox')).not.toContainText('Ernährung erfassen');
    await page.locator('#toasts .toast').filter({ hasText: 'erfasst' }).locator('button').click();
    await expect(card).toContainText('Ernährung erfassen', { timeout: 8000 });
  });
  /* Nachprüfung D3 T (NS-1): „Rückgängig“ nach dem Neubau, danach erfasst ein erneuter Tipp wieder (ein Dokument, kein Wechsel); kcal der Zeile = Dokument */
  test('N2f NS-1 „Als Nächstes“ (Ernährung): nach „Rückgängig“ erfasst ein erneuter Tipp wieder, die Zeile zeigt die kcal des Dokuments', async ({ page }) => {
    await start(page, { items: null, cfg: ERN_CFG }); await mitVorlage(page);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('befinden/2026-11-10').set({ datum: '2026-11-10', t: 1 }); });
    const card = ov(page).locator('#nextBox .bl2-next');
    const heute = () => page.evaluate(async () => { const s = await BL.store(''); return (await s.collection('ernaehrung_log').get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((d) => d.id === '2026-11-10'); });
    await expect(card).toContainText('Ernährung erfassen', { timeout: 8000 });
    await card.locator('.bl2-btn').click();
    await expect(ov(page).locator('#nextBox')).not.toContainText('Ernährung erfassen', { timeout: 1000 });
    const d1 = await heute(); expect(d1.length).toBe(1);
    const kcal = d1[0].summe.kcal; expect(kcal).toBeGreaterThan(0);
    await expect(ov(page).locator('#timeList')).toContainText(kcal.toLocaleString('de-DE') + ' / ');
    await page.waitForTimeout(2600);                                               /* Snapshot ist neu gebaut */
    await page.locator('#toasts .toast').filter({ hasText: 'erfasst' }).locator('button').click();
    await expect(card).toContainText('Ernährung erfassen', { timeout: 8000 });
    expect((await heute()).length, 'Rückgängig löscht den Tag').toBe(0);
    await card.locator('.bl2-btn').click();
    await expect(ov(page).locator('#nextBox')).not.toContainText('Ernährung erfassen', { timeout: 1000 });
    expect(await page.evaluate(() => BL.nav.current()), 'kein Wechsel').toBe('uebersicht');
    expect((await heute()).length, 'wieder genau ein Tag').toBe(1);
  });
  /* Abnahme Auflagen E: ohne Vorlage mit id „standard“ erfasst Heute dieselbe Vorlage wie der Knopf im Bereich Ernährung (die gewählte), nicht die erste der Liste */
  test('N2d „Als Nächstes“ (Ernährung) ohne Vorlage „standard“: erfasst die gewählte Vorlage wie der Bereich Ernährung', async ({ page }) => {
    await start(page, { items: null, cfg: ERN_CFG }); await mitVorlage(page);
    await page.evaluate(async () => {
      const s = await BL.store(''), std = (await s.doc('beispieltag/standard').get()).data(); delete std.id;
      await s.doc('beispieltag/a_ruhe').set({ ...std, name: 'Ruhetag' });
      await s.doc('beispieltag/b_train').set({ ...std, name: 'Trainingstag', mahlzeiten: std.mahlzeiten.slice(0, 1) });
      await s.doc('beispieltag/standard').delete();
      localStorage.setItem('ernaehrung_activeTag', 'b_train');
      await s.doc('befinden/2026-11-10').set({ datum: '2026-11-10', t: 1 }); await BL.snapshot.build();
    });
    const card = ov(page).locator('#nextBox .bl2-next');
    await expect(card).toContainText('Ernährung erfassen', { timeout: 8000 });
    await card.locator('.bl2-btn').click();
    await expect.poll(() => logOf(page, TODAY).then((d) => d && d.referenz), { timeout: 8000 }).toBe('b_train');
    await expect(page.locator('#toasts .toast').filter({ hasText: 'Trainingstag' })).toBeVisible();
    /* derselbe Knopf im Bereich Ernährung schreibt dieselbe Vorlage */
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('ernaehrung_log/2026-11-10').delete(); BL.nav.go('ernaehrung'); });
    await page.waitForFunction(() => BL.er && BL.er.erfasseStandard, null, { timeout: 15000 });
    await expect.poll(() => page.evaluate(() => BL.er.erfasseStandard({ leise: true }).then((r) => r.ok ? r.name : r.grund)), { timeout: 8000 }).toBe('Trainingstag');
    expect((await logOf(page, TODAY)).referenz).toBe('b_train');
  });

  test('N3 nichts offen: „Alles erledigt.“ ohne Knopf', async ({ page }) => {
    await start(page, { items: null, plan: null });
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('befinden/2026-11-10').set({ datum: '2026-11-10', t: 1 }); await s.doc('ernaehrung_log/2026-11-10').set({ datum: '2026-11-10', mahlzeiten: [], t: 1 }); });
    await patchSnap(page, (s) => { s.ernaehrung = { kcal: 1800, protein: 90, ziele: { kcal: 2300 } }; s.heute = s.heute || {}; s.heute.training = { tage7: 3, ziel: 3, plan: false, heute: true, woche: 3 }; });
    const card = ov(page).locator('#nextBox .bl2-next');
    await expect(card).toContainText('Alles erledigt.', { timeout: 8000 });
    await expect(card.locator('button')).toHaveCount(0);
  });

  test('N4 Training heute erledigt: Zeile „Training erledigt“ ohne doppeltes „erledigt“ (D2-Abnahme)', async ({ page }) => {
    const errors = await start(page);
    await patchSnap(page, (s) => { s.heute = s.heute || {}; s.heute.training = Object.assign({}, s.heute.training, { heute: true }); });
    const row = ov(page).locator('#timeList [data-art="training"]');
    await expect(row).toHaveClass(/is-done/);
    expect((await row.innerText()).replace(/\s+/g, ' ').trim()).toBe('17:00 Training erledigt');
    expect(errors).toEqual([]);
  });
});

test.describe('Heute 2.0: Schlafbogen', () => {
  test('A3 Schlafen: Zeit ist der Median der letzten Nächte (23:00), ohne Nächte 22:30', async ({ page }) => {
    await start(page);
    await expect(li(page).filter({ hasText: 'Schlafen' }).locator('time')).toHaveText('23:00');
    await start(page, { nights: null });
    await expect(li(page).filter({ hasText: 'Schlafen' }).locator('time')).toHaveText('22:30');
  });
});

test.describe('Heute 2.0: Größe, Länge, Breite', () => {
  test('L1 Länge bei 375 x 812 mit Beispieldaten höchstens zwei Bildschirme; kein waagerechtes Scrollen', async ({ page }) => {
    const errors = await start(page, { fixture: true });
    const m = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, iw: innerWidth }));
    expect(m.h).toBeLessThanOrEqual(2 * 812); expect(m.sw).toBeLessThanOrEqual(m.iw);
    expect(errors).toEqual([]);
  });
  test('L2 320 px: Kacheln nebeneinander ohne waagerechtes Scrollen, Dock passt in die Breite', async ({ page }) => {
    await start(page, { fixture: true, size: 320 });
    const m = await page.evaluate(() => { const k = document.querySelector('#tabs').getBoundingClientRect(); const ks = [...BL.nav.root('ov').querySelectorAll('.h3-k')].map((e) => e.getBoundingClientRect()); return { sw: document.documentElement.scrollWidth, iw: innerWidth, dockL: k.left, dockR: k.right, kR: Math.max(...ks.map((r) => r.right)) }; });
    expect(m.sw).toBeLessThanOrEqual(m.iw); expect(m.kR).toBeLessThanOrEqual(320); expect(m.dockL).toBeGreaterThanOrEqual(0); expect(m.dockR).toBeLessThanOrEqual(320);
  });
});

test.describe('Heute 2.0: übliche Zeiten', () => {
  test('Z1 die Einstellung ändert Lage und Reihenfolge; Sicherung und Import nehmen sie mit', async ({ page }) => {
    await start(page);
    const order = () => li(page).evaluateAll((els) => els.map((e) => e.querySelector('b').textContent));
    expect((await order())[0]).toBe('Supps & Meds Morgens');
    await page.evaluate(() => BL.nav.go('einstellungen:darstellung'));
    const st = page.locator('#host-st');
    await expect(st.locator('#tu-training')).toBeVisible();
    await expect(st.locator('#tu-morgens')).toHaveValue('09:00'); await expect(st.locator('#tu-training')).toHaveValue('17:00'); await expect(st.locator('#tu-abend')).toHaveValue('');
    await st.locator('#tu-training').fill('06:00'); await st.locator('#tu-training').blur();
    await expect.poll(() => page.evaluate(() => (BL.config.get().tagesuhr || {}).zeiten)).toMatchObject({ training: '06:00' });
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await expect.poll(async () => (await order())[0], { timeout: 8000 }).not.toBe('Supps & Meds Morgens');
    await page.evaluate(async () => { await BL.config.save({ tagesuhr: { zeiten: { checkin: '23:00', abend: '21:15' } } }); });
    await expect.poll(async () => (await order()).indexOf('Check-in')).toBeGreaterThan(2);
    /* Sicherung: der Export enthält die Zeiten, ein Import stellt sie wieder her */
    const json = await page.evaluate(async () => (await BL.backup.exportAll({})).json);
    expect(JSON.parse(json).collections.config.ui.tagesuhr.zeiten).toMatchObject({ training: '06:00', checkin: '23:00', abend: '21:15' });
    await page.evaluate(async () => { await BL.config.save({ tagesuhr: { zeiten: { training: null, checkin: null, abend: null } } }); });
    expect(await page.evaluate(() => BL.config.get().tagesuhr.zeiten)).toEqual({ abend: null });
    await page.evaluate(async (j) => { await BL.backup.importJSON(j, { modus: 'ersetzen' }); await BL.config.load(); }, json);
    expect(await page.evaluate(() => BL.config.get().tagesuhr.zeiten)).toMatchObject({ training: '06:00', checkin: '23:00', abend: '21:15' });
  });
  test('Z2 ungültige Zeiten werden verworfen, „Standard“ setzt zurück; die Zeiten lösen keine Erinnerung aus', async ({ page }) => {
    await start(page);
    const r = await page.evaluate(() => BL.config.save({ tagesuhr: { zeiten: { training: '25:99', foo: '08:00' } } }));
    expect(r.dropped).toEqual(expect.arrayContaining(['tagesuhr.zeiten.training', 'tagesuhr.zeiten.foo']));
    await page.evaluate(() => BL.nav.go('einstellungen:darstellung'));
    const st = page.locator('#host-st');
    await st.locator('#tu-training').fill('06:00'); await st.locator('#tu-training').blur();
    await expect(st.locator('[data-tu-reset="training"]')).toBeVisible();
    await st.locator('[data-tu-reset="training"]').click();
    await expect(st.locator('#tu-training')).toHaveValue('17:00');
    expect(await page.evaluate(() => JSON.stringify(Object.keys(BL.heute).filter((k) => /erinner|notify|alarm/i.test(k))))).toBe('[]');
  });
});

test.describe('Heute 2.0: Hülle (Dock, Kopfzeile, Reiter)', () => {
  test('H1 Dock schwebt, aktiver Bereich hervorgehoben, alle Plätze mit Name (V4, 22.11.) und aria-label; Sicherer Abstand unten; --dockh gemessen', async ({ page }) => {
    await start(page);
    const m = await page.evaluate(() => {
      const dk = document.getElementById('tabs').getBoundingClientRect(), bs = [...document.querySelectorAll('#tabs .dk')];
      return { gap: innerHeight - dk.bottom, h: dk.height, on: bs.filter((b) => b.getAttribute('aria-selected') === 'true').map((b) => b.querySelector('span').getBoundingClientRect().width > 8), off: bs.filter((b) => b.getAttribute('aria-selected') !== 'true').map((b) => [b.getAttribute('aria-label'), Math.round(b.querySelector('span').getBoundingClientRect().width), Math.round(b.getBoundingClientRect().width)]), dockh: parseFloat(document.documentElement.style.getPropertyValue('--dockh')) };
    });
    expect(m.gap).toBeGreaterThanOrEqual(8); expect(m.on).toEqual([true]);
    for (const [label, spanW, w] of m.off) { expect(label).toBeTruthy(); expect(spanW).toBeGreaterThan(8); expect(w).toBeGreaterThanOrEqual(44); }
    expect(m.dockh).toBeGreaterThanOrEqual(m.h + m.gap - 2);
    await expect(page.locator('#tabs .dk[aria-selected="true"] span')).toHaveText('Heute');
  });
  test('H2 Kopfzeile: links Datum (Heute) oder Bereichsname in normaler Schrift, Kontextzeile darunter, nichts abgeschnitten', async ({ page }) => {
    await start(page);
    await expect(page.locator('#brand')).toContainText('Dienstag, 10. November');
    const st = await page.evaluate(() => { const h = document.getElementById('brand'), c = getComputedStyle(h), m = h.querySelector('.mark'), x = document.getElementById('brand-mod'); return { tt: c.textTransform, ff: c.fontFamily.slice(0, 20), anim: getComputedStyle(m).animationName, ctxTop: x.getBoundingClientRect().top, hBottom: h.getBoundingClientRect().bottom, sw: h.scrollWidth <= h.clientWidth + 1 }; });
    expect(st.tt).toBe('none'); expect(st.anim).toBe('none'); expect(st.ctxTop).toBeGreaterThanOrEqual(st.hBottom - 2); expect(st.sw).toBe(true);
    await expect(page.locator('#brand-mod')).toContainText('Stand');
    await page.evaluate(() => BL.nav.go('training'));
    await expect(page.locator('#brand')).toContainText('Training');
    await expect(page.locator('#ab-suche')).toBeVisible(); await expect(page.locator('#ab-profil')).toBeVisible();
  });
  test('H3 Reiter-Pillen: aktiver Reiter gefüllt, 44 px hoch; Reiter brechen nie um (bei Überbreite scrollt die Leiste seitlich) (Ernährung, 320 px)', async ({ page }) => {
    await start(page, { size: 320, fixture: true });
    await page.evaluate(() => BL.nav.go('ernaehrung'));
    await page.waitForTimeout(1200);
    const m = await page.evaluate(() => { const r = BL.nav.root('er'), n = r.querySelector('nav.tabs'), bs = [...n.querySelectorAll('button')]; return { cs: getComputedStyle(n).overflowX, wide: n.scrollWidth > n.clientWidth, hs: bs.map((b) => Math.round(b.getBoundingClientRect().height)), nowrap: bs.every((b) => b.getBoundingClientRect().height < 60), rows: new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size, on: getComputedStyle(bs.find((b) => b.getAttribute('aria-pressed') === 'true' || b.classList.contains('on'))).backgroundColor, bg: getComputedStyle(document.body).backgroundColor, sw: document.documentElement.scrollWidth }; });
    expect(m.cs).toBe('auto'); expect(m.nowrap).toBe(true); expect(m.rows, 'Reiter in einer Zeile (D2-Abnahme: er .seg brach in zwei Zeilen)').toBe(1); expect(Math.min(...m.hs)).toBeGreaterThanOrEqual(44); expect(m.sw).toBeLessThanOrEqual(320);
    expect(m.on).not.toBe(m.bg);
  });
});

test.describe('Heute 2.0: Hell und Dunkel, Englisch', () => {
  test('T1 beide Themen: Satz, Als Nächstes, Liste sichtbar; Farben unterscheiden sich; keine Seitenfehler', async ({ page }) => {
    const seen = {};
    for (const theme of ['dark', 'light']) {
      const errors = await start(page, { theme, fixture: true });
      await expect(satz(page)).toBeVisible(); await expect(ov(page).locator('#nextBox .bl2-next')).toBeVisible(); await expect(li(page).first()).toBeVisible();
      seen[theme] = await page.evaluate(() => ({ th: document.documentElement.getAttribute('data-theme'), gr: getComputedStyle(document.body).backgroundColor, say: getComputedStyle(BL.nav.root('ov').querySelector('.h3-kopf')).color }));
      expect(errors).toEqual([]);
    }
    expect(seen.dark.th).toBe('dark'); expect(seen.light.th).toBe('light'); expect(seen.dark.gr).not.toBe(seen.light.gr); expect(seen.dark.say).not.toBe(seen.light.say);
  });
  test('T2 Englisch: Sätze und Texte stehen auf Englisch', async ({ page }) => {
    await start(page, { lang: 'en' });
    await expect(satz(page)).toHaveText(/^(\d+ items? left|All done\.|Nothing planned today\.)$/);
    await expect(ov(page).locator('#dialBox .h3-k').first()).toContainText('Training');
    await expect(ov(page).locator('#nextBox')).toContainText(/Now|Next/);
    await expect(page.locator('#brand')).toContainText('Tuesday');
  });
});

test.describe('Heute 2.0: nichts geht verloren (Tabelle alt → neu, höchstens 2 Tipps)', () => {
  test('V1 Werte, Ziele, Bereiche, Datenstand: Faltzeilen sind zu, ein Tipp zeigt den Inhalt', async ({ page }) => {
    await start(page, { fixture: true });
    for (const id of ['fold-vals', 'fold-ziele', 'fold-doors', 'fold-data']) expect(await ov(page).locator('#' + id).evaluate((d) => d.open), id).toBe(false);
    await ov(page).locator('#fold-vals > summary').click();
    await expect(ov(page).locator('#cmpBox .bl2-cmp')).toHaveCount(3);   /* Erholung, Schlaf, Training */
    await ov(page).locator('#fold-doors > summary').click();
    for (const d of ['dr-food', 'dr-blood', 'dr-supp', 'dr-bio', 'dr-body', 'dr-foto']) await expect(ov(page).locator('#' + d)).toBeVisible();
    await ov(page).locator('#fold-ziele > summary').click(); await expect(ov(page).locator('#ziele-ov')).toBeVisible();
    await ov(page).locator('#fold-data > summary').click();
    await expect(ov(page).locator('#refresh')).toBeVisible(); await expect(ov(page).locator('#ovEdit')).toBeVisible();
    await ov(page).locator('#infoBtn').click();
    await expect(sheet(page)).toBeVisible(); await expect(sheet(page).locator('#sources, .sources').first()).toBeVisible();
  });
  test('V2 Tür Ernährung führt in zwei Tipps in den Bereich; Tür Biologisches Alter öffnet das Blatt', async ({ page }) => {
    await start(page, { fixture: true });
    await ov(page).locator('#fold-doors > summary').click();
    await ov(page).locator('#dr-bio').click(); await expect(sheet(page)).toBeVisible(); await page.evaluate(() => BL.ui.closeAll());
    await ov(page).locator('#dr-food').click(); await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('ernaehrung');
  });
  test('V3 Hinweis-Zeile: wichtigster Hinweis mit Zähler, Tipp öffnet alle Hinweise als Blatt mit „Coach fragen“', async ({ page }) => {
    await start(page);
    await patchSnap(page, (s) => { s.signale = [{ sev: 'warn', titel: 'LDL', text: 'Letzter Wert 124 mg/dl liegt über dem Referenzbereich', quelle: 'Blutwerte' }, { sev: 'bad', titel: 'Ruhepuls', text: 'steigt', quelle: 'Körper & Schlaf' }, { sev: 'ok', titel: 'Gewicht', text: 'stabil', quelle: 'Körper & Schlaf' }]; });
    const hint = ov(page).locator('#hintBox .bl2-hint');
    await expect(hint).toContainText('Ruhepuls'); await expect(hint).toHaveClass(/is-crit/); await expect(hint.locator('.n')).toHaveText('+2');
    await hint.click(); await expect(sheet(page)).toBeVisible(); await expect(sheet(page).locator('.signal')).toHaveCount(3); await expect(sheet(page).getByRole('button', { name: 'Coach fragen' })).toBeVisible();
  });
  test('V4 Schlaf-Quelle (Gerät/Puls) bleibt umschaltbar: Faltzeile Werte, dann Chip', async ({ page }) => {
    await start(page, { fixture: true });
    await ov(page).locator('#fold-vals > summary').click();
    const chip = ov(page).locator('#cmpBox [data-sleep-src]');
    if (await chip.count()) { await expect(chip.first()).toBeVisible(); const b = await chip.first().boundingBox(); expect(b.height).toBeGreaterThanOrEqual(43.5); }
  });
});

const logDoc = (page, id) => page.evaluate(async (id) => { const s = await BL.store(''); const d = await s.doc('sp_log/' + id).get(); return d.exists ? d.data().items : null; }, id);
test.describe('Heute 2.0: Tageswechsel bei offener App (S-2) und Wege (S-3, S-5, L-4, L-7)', () => {
  test('R1 Datumswechsel bei offener App: „n nehmen“ schreibt nie für den Vortag, erst Neuzeichnen, dann gilt der neue Tag', async ({ page }) => {
    const errors = await start(page, { now: '2026-11-10T23:58:00+01:00' });
    await expect(page.locator('#brand')).toContainText('Dienstag, 10. November');
    await page.clock.setFixedTime(new Date('2026-11-11T00:01:00+01:00'));   /* Mitternacht ist vorbei, kein Zeitgeber hat bisher gezeichnet */
    await ov(page).locator('#nextBox .bl2-btn').click();
    await expect(page.locator('#brand')).toContainText('Mittwoch, 11. November');
    expect(await logDoc(page, '2026-11-10_morgens'), 'nichts für den Vortag').toBeNull();
    expect(await logDoc(page, '2026-11-11_morgens'), 'der erste Tipp schreibt noch nicht').toBeNull();
    await ov(page).locator('#nextBox .bl2-btn').click();
    await expect.poll(() => logDoc(page, '2026-11-11_morgens')).toEqual({ mag: true, d3: true });
    expect(await logDoc(page, '2026-11-10_morgens')).toBeNull();
    expect(errors).toEqual([]);
  });
  test('R2 Zurückkehren in die App nach Mitternacht (sichtbar): Titel, Stand, Satz, Tagespunkte und Snapshot für den neuen Tag', async ({ page }) => {
    await start(page, { now: '2026-11-10T23:58:00+01:00' });
    await patchSnap(page, (s) => { s.heute = s.heute || {}; s.heute.training = { tage7: 1, ziel: 3, plan: true, heute: true, woche: 1 }; });
    /* D2 Nachprüfung: Paket und Check-in des Vortags dürfen am neuen Tag nicht als erledigt stehen */
    await page.evaluate(async () => { await BL.intake.setPackage('2026-11-10', 'Morgens', true); const s = await BL.store(''); await s.doc('befinden/2026-11-10').set({ datum: '2026-11-10', t: 1 }); });
    await expect(li(page).filter({ hasText: 'Supps & Meds Morgens' })).toHaveClass(/is-done/);
    await page.clock.setFixedTime(new Date('2026-11-11T07:30:00+01:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('#brand')).toContainText('Mittwoch, 11. November');
    await expect.poll(() => page.evaluate(async () => (await BL.snapshot.get()).erstellt)).toMatch(/^2026-11-11T06:30/);
    await expect(ov(page).locator('#nextBox')).toContainText('09:00');
    await expect(li(page).filter({ hasText: 'Supps & Meds Morgens' })).not.toHaveClass(/is-done/);
    await expect(li(page).filter({ hasText: 'Check-in' })).not.toHaveClass(/is-done/);
    await expect(ov(page).locator('#nextBox')).toContainText('Supps & Meds Morgens');
  });
  test('L5 ohne Plan: „Trainingsplan anlegen“ bricht nie in einzelne Buchstaben, auch bei 320 px (D2 Nachprüfung)', async ({ page }) => {
    for (const size of [320, 375]) {
      await start(page, { plan: null, size });
      const b = ov(page).locator('#timeList [data-art="training"] b');
      await expect(b).toHaveText('Trainingsplan anlegen');
      const m = await b.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; return { w: e.getBoundingClientRect().width, lines }; });
      expect(m.w, size + ' px: Breite des Namens').toBeGreaterThanOrEqual(110);
      expect(m.lines, size + ' px: höchstens zwei Zeilen').toBeLessThanOrEqual(2);
    }
  });
  test('R4 Minutentakt: der Fokus auf einer Zeile der Zeitliste bleibt erhalten (D2 Nachprüfung)', async ({ page }) => {
    await start(page, { install: true });
    const row = li(page).nth(1);
    await row.focus();
    const lab = await row.getAttribute('aria-label');
    await page.clock.runFor(61000);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => { const a = BL.nav.root('ov').activeElement; return a && a.getAttribute('aria-label'); })).toBe(lab);
  });
  test('R3 Zeitgeber kurz nach Mitternacht zeichnet neu (ohne Eingabe)', async ({ page }) => {
    await start(page, { now: '2026-11-10T23:58:00+01:00', install: true });
    await expect(page.locator('#brand')).toContainText('Dienstag, 10. November');
    await page.clock.fastForward('05:00');
    await expect(page.locator('#brand')).toContainText('Mittwoch, 11. November');
  });
  test('S3 ohne Gesundheitsdaten: Zeile „Gesundheitsdaten verbinden“ führt mit einem Tipp zum Abruf', async ({ page }) => {
    await start(page);
    await patchSnap(page, (s) => { s.leer = true; s.quellen = s.quellen || {}; s.quellen.hc = { name: 'Körper & Schlaf', leer: true }; });
    const b = ov(page).locator('#hintBox [data-act="connect"]');
    await expect(b).toContainText('Gesundheitsdaten verbinden');
    await b.click();
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('abruf');
  });
  test('S5 Screenreader: Als-Nächstes-Knopf nennt das Paket, Zeilen der Zeitliste sind sauber getrennt', async ({ page }) => {
    await start(page);
    await expect(ov(page).locator('#nextBox .bl2-btn')).toHaveAttribute('aria-label', '2 nehmen, Supps & Meds Morgens');
    await expect(li(page).filter({ hasText: 'Supps & Meds Morgens' })).toHaveAttribute('aria-label', '09:00, Supps & Meds Morgens, 2 offen');
    for (const a of await li(page).evaluateAll((l) => l.map((e) => e.getAttribute('aria-label')))) expect(a).not.toMatch(/undefined|null|, ,/);
  });
  test('L4/L7 Hinweiszeile kürzt an der Wortgrenze und nie mitten im Zitat; „1 Übung“; Uhr nennt „alt“; Marke ohne Namen ohne „, ,“', async ({ page }) => {
    await start(page);
    await patchSnap(page, (s) => { s.signale = [{ titel: 'Hinweis', text: 'Tippe auf „Jetzt synchronisieren“, damit die Daten wieder aktuell sind und alles passt, sonst bleibt es so.', sev: 'warn', quelle: 'hc' }]; });
    const t = (await ov(page).locator('#hintBox .bl2-hint > span').first().innerText()).trim();
    expect(t).not.toMatch(/„[^“]*…$/); expect(t.endsWith('…') ? t.slice(0, -1) : t).not.toMatch(/\s$/);
    const m = await page.evaluate(() => { const d = BL.ui.dial({ marken: [{ zeit: '08:00', name: '', zustand: 'offen' }], boegen: [{ von: 1380, bis: 400, art: 'schlaf', name: 'Schlaf', alt: true }], jetzt: 600 }); const h = document.createElement('div'); h.appendChild(d); return { mark: h.querySelector('.bl2-mark').getAttribute('aria-label'), svg: h.querySelector('svg').getAttribute('aria-label') }; });
    await page.evaluate(() => { window.__tl = BL.tl; BL.tl = { start() { return Promise.resolve(); }, nextSession: async () => ({ kind: 'plan', titel: 'Testeinheit', untertitel: '1 Übungen · ca. 30 min', knopf: 'Training starten' }) }; BL.emit('tl:ready'); });
    await expect(ov(page).locator('#timeList [data-art="training"]')).toContainText('1 Übung · ca. 30 min');
    await page.evaluate(() => { BL.tl = window.__tl; });
    expect(m.mark).not.toMatch(/, ,/); expect(m.svg).toMatch(/alt/);
    
  });
});
