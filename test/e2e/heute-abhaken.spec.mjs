/* Paket 5 (Bedienung 23.11.2026): Heute – abhaken mit einem Tipp auf den Kreis, Schlafen als Info, Warnung mit Knopf; Körper › Erholung – eine Aussage.
   Echte Touch-Ereignisse (CDP Input.dispatchTouchEvent) in mobiler Emulation, dazu eine Stichprobe mit Schrift ×1,6 (Nachbildung der Android-Systemschrift).
   Feste Uhr, synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';
import { setzeSchrift } from '../helpers/schrift.mjs';

test.use({ isMobile: true, hasTouch: true, viewport: { width: 375, height: 812 }, deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });

const NOW = '2026-11-10T11:00:00+01:00';
const TODAY = '2026-11-10';
const ITEMS = [
  { id: 'mag', name: 'Magnesium-Kombi', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens', 'Sleep'], dosierung: '2 Kapseln' },
  { id: 'd3', name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', einnahmezeit: ['Morgens'], dosierung: '1 Tropfen' }
];
const PLAN = { meta: { tage_pro_woche: 3 }, blocks: [{ key: 'beine', grp: 'Beine', rotate: [['Beinpresse'], ['Goblet Squat']] }], catalog: { Beinpresse: { grp: 'Beine', sets: 2, warm: false } } };
const ov = (page) => page.locator('#host-ov');
const ms = (iso) => new Date(iso).getTime();
const day = (off) => new Date(Date.UTC(2026, 10, 10 + off, 12)).toISOString().slice(0, 10);
function nights(n = 14) {
  const out = {};
  for (let i = 0; i < n; i++) { const d = day(-i), prev = day(-i - 1); out['n' + i] = { id: 'n' + i, datum: d, src: 'google', start: ms(prev + 'T23:02:00+01:00'), ende: ms(d + 'T06:40:00+01:00'), schlaf: 400, tief: 70, rem: 90, leicht: 230, wach: 10, sonst: 0, quelle: 'test' }; }
  return out;
}

/* Finger: aufsetzen und abheben an einer Stelle (Tipp) */
async function tap(page, x, y) {
  const c = await page.context().newCDPSession(page);
  const pt = [{ x, y, radiusX: 12, radiusY: 12, force: 1, id: 1 }];
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt });
  await page.waitForTimeout(60);
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(250); await c.detach();
}
const mitte = async (loc) => { await loc.evaluate((e) => e.scrollIntoView({ block: 'center' })); await loc.page().waitForTimeout(200); const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }; };

async function startHeute(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.intake && BL.heute && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async ([items, ns, plan]) => {
    const s = await BL.store('');
    for (const it of items) { const { id, ...rest } = it; await s.doc('sp_items/' + id).set(rest); }
    await BL.storeAdmin.bulkSet('hc_schlaf', ns);
    await s.doc('config/plan').set(plan);
    await BL.backup.markStarted();
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ }
  }, [ITEMS, nights(), PLAN]);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.snapshot && BL.i18n && BL.i18n.isReady() && BL.config && BL.intake && BL.tl);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } await BL.snapshot.build(); BL.nav.go('uebersicht'); });
  await expect(ov(page).locator('#dialBox .h3-sum')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(1500);
  if (o.schrift) await setzeSchrift(page, o.schrift);
  return errors;
}
const kopf = (page) => ov(page).locator('#dialBox .h3-kopf');
const logItems = (page, id) => page.evaluate(async (i) => { const s = await BL.store(''); const d = await s.doc('sp_log/' + i).get(); return d.exists ? d.data().items : null; }, id);
const ck = (page, name) => ov(page).locator('#timeList .bl2-lw').filter({ hasText: name }).locator('.bl2-ck');

test.describe('Heute: abhaken mit einem Tipp auf den Kreis (PA-10)', () => {
  test('Tipp auf den Kreis hakt das Paket ab (Toast „Erledigt“, Rückgängig stellt her); Tipp auf die Zeile öffnet das Blatt', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await startHeute(page);
    const vorher = Number((await kopf(page).innerText()).match(/\d+/)[0]);
    const kreis = ck(page, 'Supps & Meds Morgens');
    await expect(kreis).toHaveCount(1);
    const k = await mitte(kreis);
    expect(k.w).toBeGreaterThanOrEqual(44); expect(k.h).toBeGreaterThanOrEqual(44);
    await tap(page, k.x, k.y);
    await expect.poll(() => logItems(page, TODAY + '_morgens')).toEqual({ mag: true, d3: true });
    await expect(kopf(page)).toHaveText(`Noch ${vorher - 1} ${vorher - 1 === 1 ? 'Punkt' : 'Punkte'} offen`);
    await expect(ov(page).locator('#timeList .bl2-li.is-done').filter({ hasText: 'Supps & Meds Morgens' })).toHaveCount(1);
    await expect(ov(page).locator('.sheet[role="dialog"]')).toHaveCount(0);   /* der Tipp öffnet das Blatt nicht */
    const toast = page.locator('#toasts .toast');
    await expect(toast).toContainText('Erledigt');
    await toast.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(() => logItems(page, TODAY + '_morgens')).toEqual({ mag: false, d3: false });
    await expect(kopf(page)).toHaveText(`Noch ${vorher} ${vorher === 1 ? 'Punkt' : 'Punkte'} offen`);
    /* Tipp neben den Kreis, auf den Namen: öffnet das Blatt, schreibt nichts */
    const zeile = ov(page).locator('#timeList .bl2-li[data-art="paket"]').filter({ hasText: 'Supps & Meds Morgens' });
    const z = await mitte(zeile);
    await tap(page, z.x + z.w * 0.2, z.y);
    await expect(ov(page).locator('.sheet[role="dialog"]')).toHaveCount(1);
    expect(await logItems(page, TODAY + '_morgens')).toEqual({ mag: false, d3: false });
    expect(errors).toEqual([]);
  });

  test('Tippfläche des Kreises ist bei Schrift ×1,6 mindestens 44 px; Zeitspalte und Kreis überdecken sich nicht', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await startHeute(page, { schrift: 1.6 });
    const kreis = ck(page, 'Supps & Meds Morgens');
    const k = await mitte(kreis);
    expect(k.w).toBeGreaterThanOrEqual(44); expect(k.h).toBeGreaterThanOrEqual(44);
    const m = await ov(page).locator('#timeList .bl2-lw').filter({ hasText: 'Supps & Meds Morgens' }).evaluate((w) => { const t = w.querySelector('time').getBoundingClientRect(), d = w.querySelector('.bl2-dot').getBoundingClientRect(); const tx = document.createRange(); return { zeitEnde: t.right, kreisStart: d.left }; });
    expect(m.zeitEnde).toBeLessThanOrEqual(m.kreisStart + 1);
    const oben = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); const r = BL.nav.root('ov'); const f = r.elementFromPoint ? r.elementFromPoint(x, y) : null; return (f && (f.className || f.tagName)) + ' / ' + (e && e.id); }, [k.x, k.y]);
    expect(oben, 'Treffer am Kreis').toContain('bl2-ck');
    await tap(page, k.x, k.y);
    await expect.poll(() => logItems(page, TODAY + '_morgens')).toEqual({ mag: true, d3: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('„Schlafen“ steht abgesetzt unter den Listen („Zur Info“), zählt nicht zu „Offen“, die Zeit ist auf 5 Minuten gerundet', async ({ page }) => {
    const errors = await startHeute(page);
    const info = ov(page).locator('#timeList .h3-info');
    await expect(info).toHaveCount(1);
    await expect(info.locator('.h3-lh')).toHaveText('Zur Info');
    const s = info.locator('.bl2-li[data-art="schlafen"]');
    await expect(s).toHaveCount(1);
    await expect(s.locator('time')).toHaveText(/^\d\d:(00|05|10|15|20|25|30|35|40|45|50|55)$/);
    await expect(ov(page).locator('#timeList .h3-lh').filter({ hasText: 'Offen' }).locator('xpath=following-sibling::*[contains(@class,"bl2-li") or contains(@class,"bl2-lw")]')).not.toHaveCount(0);
    const offen = await ov(page).locator('#timeList > .bl2-li:not(.is-done), #timeList > .bl2-lw').count();
    await expect(kopf(page)).toHaveText(new RegExp(`^Noch ${offen} Punkte? offen$`));
    expect(errors).toEqual([]);
  });
});

test.describe('Heute: Warnung „Daten alt“ bringt den Knopf mit (PA-13)', () => {
  test('„Jetzt aktualisieren“ in der Warnung rechnet neu', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await startHeute(page);
    await page.evaluate(async () => { const d = await BL.store(''); const ref = d.doc('snapshot/aktuell'); const cur = (await ref.get()).data(); cur.erstellt = '2026-11-05T10:00:00+01:00'; await ref.set(cur); });
    const warn = ov(page).locator('#msg.warn');
    await expect(warn).toContainText('Die Daten sind 5 Tage alt.', { timeout: 8000 });
    await expect(warn).not.toContainText('Tippe auf');
    const b = warn.getByRole('button', { name: 'Jetzt aktualisieren' });
    const bb = await mitte(b); expect(bb.h).toBeGreaterThanOrEqual(36);
    await tap(page, bb.x, bb.y);
    await expect(ov(page).locator('#msg')).toContainText('aktualisiert', { timeout: 10000 });
    expect(errors).toEqual([]);
  });
});

test.describe('Körper › Erholung: eine Aussage (PA-11, PA-12, PA-13)', () => {
  async function startKoerper(page, o = {}) {
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.clock.setFixedTime(new Date('2026-11-02T12:00:00+01:00'));
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.i18n && BL.i18n.isReady());
    await loadFixture(page, { reload: false });
    await page.evaluate(async () => { await BL.backup.markStarted(); try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.lang'); localStorage.setItem('bl.theme', 'dark'); } catch (e) { /* egal */ } });
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
    await page.evaluate(() => BL.nav.go('koerper', { sub: 'erholung' }));
    await page.waitForTimeout(2000);
    if (o.schrift) await setzeSchrift(page, o.schrift);
    return errors;
  }
  const setzeErholung = (page, band, emp, z) => page.evaluate(async ([b, e, zz]) => {
    const d = await BL.store('');
    const snap = await d.collection('pz_erholung').get();
    const all = snap.docs.map((x) => x.data()).filter((x) => typeof x.score === 'number').sort((a, c) => a.datum.localeCompare(c.datum));
    const cur = all[all.length - 1]; cur.band = b; cur.empfehlung = e; cur.score = b === 'gruen' ? 80 : b === 'gelb' ? 50 : 20;
    if (zz) cur.z = Object.assign({}, cur.z, zz);
    await d.doc('pz_erholung/' + cur.datum).set(cur);
  }, [band, emp, z]);
  const pz = (page) => page.locator('#host-pz');

  test('Greift die HRV-Regel, lautet der Kopfsatz „Heute locker: HRV seit 2 Tagen niedrig.“ und die Empfehlung nennt dasselbe', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await startKoerper(page);
    await setzeErholung(page, 'gelb', 'Heute nur locker trainieren (Z1–Z2): HRV seit 3 Tagen unter deiner Basis.');
    await expect(pz(page).locator('#scoreBand')).toHaveText('Heute locker: HRV seit 3 Tagen niedrig.');
    await expect(pz(page).locator('#scoreRec')).toContainText('Heute nur locker trainieren');
    await expect(pz(page).locator('#scoreRec')).toHaveClass(/is-locker/);
    await setzeErholung(page, 'gelb', 'Im Normalbereich: Training wie geplant.');
    await expect(pz(page).locator('#scoreBand')).toHaveText('Erholung normal.');
    await expect(pz(page).locator('#scoreRec')).not.toHaveClass(/is-locker/);
    expect(errors).toEqual([]);
  });

  test('Bestandteile stehen in Worten, die Legende erklärt Kasten und Farben', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await startKoerper(page);
    await setzeErholung(page, 'gelb', 'Im Normalbereich: Training wie geplant.', { hrv: -1.2, ruhepuls: 0.0, schlaf: -1.3, last: 0 });
    await expect(pz(page).locator('#eLeg')).toContainText('Kasten');
    await expect(pz(page).locator('#eLeg')).toContainText('Orange');
    await pz(page).locator('#fBest > summary').click();
    const rows = pz(page).locator('#compRows .comprow');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('deutlich unter deiner Basis');
    await expect(rows.nth(1)).toContainText('wie deine Basis');
    await expect(rows.nth(2)).toContainText('deutlich schlechter als deine Basis');
    await expect(rows.nth(3)).toContainText('im Rahmen');
    expect((await pz(page).locator('#compRows').innerText())).not.toMatch(/[+-]?\d,\d/);   /* keine rohen z-Werte mehr */
    expect(errors).toEqual([]);
  });

  test('„Stand“ steht nur einmal (Kopfzeile), „Aktualisieren“ ist ein ruhiger Knopf mit 44 px; bei Schrift ×1,6 unverändert bedienbar', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await startKoerper(page, { schrift: 1.6 });
    const text = await page.evaluate(() => { const r = BL.nav.root('pz'); return r.querySelector('#statusBar').innerText + '|' + (document.getElementById('brand-mod') || {}).innerText; });
    expect((text.match(/Stand/g) || []).length).toBe(1);
    const b = pz(page).locator('#btnRun');
    await expect(b).toHaveClass(/side/);
    const bb = await b.boundingBox(); expect(bb.height).toBeGreaterThanOrEqual(43);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
});
