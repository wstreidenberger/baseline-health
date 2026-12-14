/* F3 Erinnerungen (C3): BL.notify gegen den Mock (Speicher statt @capacitor/local-notifications), Einstellungen -> Erinnerungen, Coach propose_reminder.
   Das Plugin kommt erst mit C4; geprüft wird die Planung (Kennungen, Wochentage, Bluttest-Termin, Berechtigung, Aufräumen), nicht die Zustellung am Gerät.
   Synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { getDoc, putDoc, setMock, openCoach, grantConsent, sendText, idle, co, today } from '../helpers/c-helpers.mjs';

const TODAY = today();
const shiftDay = (n) => { const d = new Date(TODAY + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.notify);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
const mock = (page, o) => page.evaluate((x) => { BL.notify.setMock(x); return true; }, o === undefined ? { perm: 'granted' } : o);
const pend = (page) => page.evaluate(() => BL.notify.pending());
const st = (page) => page.locator('#host-st');
async function openSettings(page) {
  await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'ext-erinnerungen' }));
  await expect(st(page).locator('.rem')).toBeVisible();
}
const byWeekday = (p) => p.map((n) => n.schedule.on.weekday).sort((a, b) => a - b);

test.describe('Erinnerungen: Planung (Mock)', () => {
  test('ohne Plugin ist nichts verfügbar; plan() meldet unavailable und ändert keine Daten', async ({ page }) => {
    const errors = await start(page);
    const r = await page.evaluate(async () => {
      const a = BL.notify.available();
      const saved = await BL.notify.save({ typ: 'frei', titel: 'Test', zeit: '09:00' });
      return { a, plan: saved.plan, perm: await BL.notify.permission(), pending: await BL.notify.pending(), tpl: BL.notify.templates().map((x) => x.key) };
    });
    expect(r.a).toBe(false);
    expect(r.plan).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(r.perm).toBe('unavailable');
    expect(r.pending).toEqual([]);
    expect(r.tpl).toEqual(['einnahme_morgen', 'injektion_7', 'training_plan', 'checkin_morgen', 'bluttest', 'pflege_abend']);   /* ab 1.8 mit Vorlage „Pflege abends“ */
    expect(errors).toEqual([]);
  });

  test('Vorlage „Einnahme Morgen“: eine tägliche Benachrichtigung, Kanal, Symbol, inexakt, Ziel; Planstand im Dokument', async ({ page }) => {
    const errors = await start(page);
    await mock(page);
    const r = await page.evaluate(() => BL.notify.addTemplate('einnahme_morgen', { fragen: false }));
    expect(r.plan.ok).toBe(true);
    const p = await pend(page);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ title: 'Einnahme Morgen', channelId: 'baseline', smallIcon: 'ic_stat_baseline', iconColor: '#FFB81F', isExactNotification: false,
      extra: { ziel: 'supplements:heute', erinnerung: r.doc.id, profil: 'main' } });
    expect(p[0].schedule.on).toEqual({ hour: 8, minute: 0 });
    expect(p[0].body.length).toBeGreaterThan(5);
    expect(await page.evaluate(() => BL.notify.mock().channels.map((c) => c.id))).toEqual(['baseline']);
    const d = await getDoc(page, 'erinnerungen/' + r.doc.id);
    expect(d).toMatchObject({ typ: 'einnahme', zeit: '08:00', tage: null, aktiv: true, quelle: 'app' });
    expect(d.native_ids).toEqual([p[0].id]);
    expect(typeof d.geplant_t).toBe('number');
    expect(errors).toEqual([]);
  });

  test('Wochentage: eine Benachrichtigung je Tag (Montag = 2 … Sonntag = 1), stabile 31-Bit-Kennungen, Änderung ersetzt die alten', async ({ page }) => {
    await start(page);
    await mock(page);
    const s = await page.evaluate(() => BL.notify.save({ typ: 'frei', titel: 'Hantel', zeit: '07:30', tage: [1, 3, 7] }));
    let p = await pend(page);
    expect(p).toHaveLength(3);
    expect(byWeekday(p)).toEqual([1, 2, 4]);
    p.forEach((n) => { expect(n.schedule.on.hour).toBe(7); expect(n.schedule.on.minute).toBe(30); expect(n.id).toBeGreaterThan(0); expect(n.id).toBeLessThanOrEqual(2147483647); });
    const ids = p.map((n) => n.id).sort((a, b) => a - b);
    expect(new Set(ids).size).toBe(3);
    /* Neuplanung ändert nichts an den Kennungen */
    await page.evaluate(() => BL.notify.replan());
    expect((await pend(page)).map((n) => n.id).sort((a, b) => a - b)).toEqual(ids);
    /* andere Tage: alte Kennungen sind weg */
    await page.evaluate((id) => BL.notify.save({ id, tage: [5] }), s.doc.id);
    p = await pend(page);
    expect(p).toHaveLength(1);
    expect(p[0].schedule.on.weekday).toBe(6);
    expect(ids.includes(p[0].id)).toBe(false);
    /* alle sieben Tage = täglich */
    await page.evaluate((id) => BL.notify.save({ id, tage: [1, 2, 3, 4, 5, 6, 7] }), s.doc.id);
    p = await pend(page);
    expect(p).toHaveLength(1);
    expect(p[0].schedule.on).toEqual({ hour: 7, minute: 30 });
    expect((await getDoc(page, 'erinnerungen/' + s.doc.id)).tage).toBeNull();
    /* Ausschalten und Löschen */
    await page.evaluate((id) => BL.notify.save({ id, aktiv: false }), s.doc.id);
    expect(await pend(page)).toEqual([]);
    expect((await getDoc(page, 'erinnerungen/' + s.doc.id)).native_ids).toEqual([]);
    await page.evaluate((id) => BL.notify.save({ id, aktiv: true }), s.doc.id);
    expect(await pend(page)).toHaveLength(1);
    await page.evaluate((id) => BL.notify.remove(id), s.doc.id);
    expect(await pend(page)).toEqual([]);
    expect(await getDoc(page, 'erinnerungen/' + s.doc.id)).toBeNull();
  });

  test('ungültige Uhrzeit wird abgelehnt; Vorlagen „Training“ und „Injektion“ setzen Wochentage', async ({ page }) => {
    await start(page);
    await mock(page);
    const err = await page.evaluate(async () => { try { await BL.notify.save({ typ: 'frei', titel: 'x', zeit: '25:61' }); return 'kein Fehler'; } catch (e) { return e.message; } });
    expect(err).toContain('HH:MM');
    await putDoc(page, 'config/plan', { meta: { tage_pro_woche: 4 }, days: [] });
    const tr = await page.evaluate(() => BL.notify.addTemplate('training_plan', { fragen: false }));
    expect(tr.doc.tage).toEqual([1, 2, 4, 5]);
    expect(tr.hinweis).toBeTruthy();
    /* Injektion: Wochentag der letzten Injektion (hier der Tag, der 3 Tage zurückliegt) */
    await page.evaluate(async (d) => { await BL.injections.log({ praeparat: 'Test-Präparat', dosis_text: '1 ml', datum: d, zeit: '08:00', stelle: 'Bauch links' }); }, shiftDay(-3));
    const ij = await page.evaluate(() => BL.notify.addTemplate('injektion_7', { fragen: false }));
    const wd = new Date(shiftDay(-3) + 'T12:00:00').getDay();
    expect(ij.doc.tage).toEqual([wd === 0 ? 7 : wd]);
    expect(ij.doc.ziel).toBe('supplements:injektionen');
  });

  test('Bluttest: Termin aus letzter Messung und Planungsintervall, überfällig erinnert einmal, ohne Werte kein Termin', async ({ page }) => {
    await start(page);
    await mock(page);
    const none = await page.evaluate(() => BL.notify.addTemplate('bluttest', { fragen: false }));
    expect(none.plan.reason).toBe('keine_werte');
    expect(await pend(page)).toEqual([]);
    /* Testosteron gehört im Katalog zur Kategorie „Hormone“ (Standardintervall 90 Tage) */
    await putDoc(page, 'werte/w1', { marker: 'tt', datum: shiftDay(-30), wert: 15, q: '', labor: 'Test' });
    const fmt = (iso) => page.evaluate((s) => { const d = new Date(s); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }, iso);
    await page.evaluate((id) => BL.notify.plan(id), none.doc.id);
    let p = await pend(page);
    expect(p).toHaveLength(1);
    expect(p[0].schedule.at).toBeTruthy();
    expect(await fmt(p[0].schedule.at)).toBe(shiftDay(60) + ' 09:00');
    expect((await getDoc(page, 'erinnerungen/' + none.doc.id)).faellig).toBe(shiftDay(60));
    /* eigenes Intervall aus config/bluttest */
    await putDoc(page, 'config/bluttest', { intervalle: { Hormone: 40 } });
    await page.evaluate(() => BL.notify.replan());
    p = await pend(page);
    expect(await fmt(p[0].schedule.at)).toBe(shiftDay(10) + ' 09:00');
    /* überfällig (Intervall 14, letzte Messung vor 30 Tagen): einmal in der Zukunft, danach nicht erneut */
    await putDoc(page, 'config/bluttest', { intervalle: { Hormone: 14 } });
    await page.evaluate(() => BL.notify.replan());
    p = await pend(page);
    expect(p).toHaveLength(1);
    const at = await page.evaluate((s) => new Date(s).getTime(), p[0].schedule.at);
    expect(at).toBeGreaterThan(Date.now());
    expect(at).toBeLessThan(Date.now() + 36 * 3600 * 1000);
    await page.evaluate(() => { BL.notify.mock().pending = []; });   /* Benachrichtigung wurde zugestellt */
    await page.evaluate(() => BL.notify.replan());
    expect(await pend(page)).toEqual([]);
    /* neue Messung: neuer Termin */
    await putDoc(page, 'werte/w2', { marker: 'tt', datum: TODAY, wert: 16, q: '', labor: 'Test' });
    await page.evaluate(() => BL.notify.replan());
    p = await pend(page);
    expect(p).toHaveLength(1);
    expect(await fmt(p[0].schedule.at)).toBe(shiftDay(14) + ' 09:00');
  });

  test('Berechtigung: verweigert ergibt reason permission und merkt es in config; Erlaubnis plant beim nächsten replan', async ({ page }) => {
    await start(page);
    await mock(page, { perm: 'prompt', grant: false });
    const s = await page.evaluate(() => BL.notify.save({ typ: 'frei', titel: 'X', zeit: '09:00' }, { fragen: true }));
    expect(s.plan).toMatchObject({ ok: false, reason: 'permission' });
    expect(await pend(page)).toEqual([]);
    expect((await getDoc(page, 'config/erinnerungen')).berechtigung).toBe('denied');
    await page.evaluate(() => { BL.notify.mock().perm = 'granted'; });
    const rp = await page.evaluate(() => BL.notify.replan());
    expect(rp).toMatchObject({ ok: true, erinnerungen: 1, benachrichtigungen: 1 });
    expect(await pend(page)).toHaveLength(1);
    expect((await getDoc(page, 'config/erinnerungen')).berechtigung).toBe('granted');
    /* Anfrage mit Zustimmung */
    await mock(page, { perm: 'prompt', grant: true });
    await page.evaluate(() => BL.notify.save({ typ: 'frei', titel: 'Y', zeit: '10:00' }, { fragen: true }));
    expect(await page.evaluate(() => BL.notify.permission())).toBe('granted');
    expect(await pend(page)).toHaveLength(1);                       /* neuer Mock: nur die eben gespeicherte */
    await page.evaluate(() => BL.notify.replan());
    expect(await pend(page)).toHaveLength(2);
  });

  test('replan entfernt verwaiste Benachrichtigungen des eigenen Profils und lässt fremde unberührt; Antippen öffnet das Ziel', async ({ page }) => {
    await start(page);
    await mock(page);
    await page.evaluate(() => BL.notify.addTemplate('checkin_morgen', { fragen: false }));
    await page.evaluate(() => BL.notify.mock().plugin.schedule({ notifications: [
      { id: 111, title: 'a', body: 'b', extra: { erinnerung: 'weg', profil: 'main' } },
      { id: 222, title: 'a', body: 'b', extra: { erinnerung: 'weg', profil: 'anderes' } }] }));
    expect(await pend(page)).toHaveLength(3);
    await page.evaluate(() => BL.notify.replan());
    const ids = (await pend(page)).map((n) => n.id);
    expect(ids).toHaveLength(2);
    expect(ids).toContain(222);
    expect(ids).not.toContain(111);
    /* Antippen */
    await page.evaluate(() => BL.nav.go('uebersicht'));
    await page.evaluate(() => BL.notify.mock().tap({ ziel: 'checkin' }));
    await expect.poll(() => page.evaluate(() => BL.nav.current())).toBe('checkin');
    await page.evaluate(() => BL.notify.mock().tap({ ziel: 'supplements:injektionen' }));
    await expect.poll(() => page.evaluate(() => BL.nav.current() + ':' + BL.nav.currentSub())).toBe('supplements:injektionen');
  });

  test('Coach: „Übernehmen“ einer Erinnerung plant sie sofort (BL.notify.plan)', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await mock(page);
    await grantConsent(page);
    await setMock(page, [{ toolCalls: [{ name: 'propose_reminder', input: { typ: 'checkin', titel: 'Abend-Check', zeit: '21:15', tage: [2, 4] } }] }, 'Vorschlag.']);
    await openCoach(page);
    await sendText(page, 'Erinnere mich abends an den Check-in.');
    await idle(page);
    await setMock(page, ['Danke.']);
    await co(page).locator('.prop [data-act="apply"]').click();
    await idle(page);
    await expect.poll(async () => (await pend(page)).length).toBe(2);
    const p = await pend(page);
    expect(byWeekday(p)).toEqual([3, 5]);
    expect(p[0].schedule.on).toMatchObject({ hour: 21, minute: 15 });
    expect(p[0].extra.ziel).toBe('checkin');
    expect(errors).toEqual([]);
  });
});

test.describe('Erinnerungen: Einstellungen', () => {
  test('im Web: Hinweis „nur in der App“, Liste und Vorlagen bleiben bedienbar, kein Test-Knopf; Startliste nennt die Seite', async ({ page }) => {
    const errors = await start(page, { size: [320, 700] });
    await page.evaluate(() => BL.nav.go('einstellungen'));
    const row = st(page).locator('[data-page="ext-erinnerungen"]');
    await expect(row).toBeVisible();
    await expect(row).toContainText('Erinnerungen');
    await row.click();
    const rem = st(page).locator('.rem');
    await expect(rem).toBeVisible();
    await expect(rem.locator('[data-rem="web"]')).toBeVisible();
    await expect(rem.locator('[data-rem="web"]')).toContainText('nur in der installierten App');
    await expect(rem.locator('[data-rem-test]')).toBeHidden();
    await expect(rem).toContainText('bis zu 10 Minuten Abweichung');
    await expect(rem.locator('[data-tpl]')).toHaveCount(6);   /* fünf Vorlagen bis 1.7, ab 1.8 plus „Pflege abends“ */
    await rem.locator('[data-tpl="checkin_morgen"]').click();
    await expect(rem.locator('.rem-item')).toHaveCount(1);
    expect((await page.evaluate(async () => (await BL.store('')).collection('erinnerungen').get().then((s) => s.docs.length)))).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('mit Plugin (Mock): Vorlage, Schalter, Wochentage, Uhrzeit, Löschen; Tippziele >= 44 px; Untertitel zählt aktive', async ({ page }) => {
    const errors = await start(page, { size: [320, 700] });
    await mock(page);
    await openSettings(page);
    const rem = st(page).locator('.rem');
    await expect(rem.locator('[data-rem="web"]')).toBeHidden();
    await expect(rem.locator('[data-rem-test]')).toBeVisible();
    await expect(rem.locator('.rem-item')).toHaveCount(0);
    await rem.locator('[data-tpl="checkin_morgen"]').click();
    const item = rem.locator('.rem-item').first();
    await expect(item).toBeVisible();
    await expect(item).toContainText('07:30');
    expect((await pend(page))[0].schedule.on).toEqual({ hour: 7, minute: 30 });
    /* ausschalten und einschalten */
    await item.locator('input[data-f="aktiv"]').uncheck();
    await expect.poll(async () => (await pend(page)).length).toBe(0);
    await item.locator('input[data-f="aktiv"]').check();
    await expect.poll(async () => (await pend(page)).length).toBe(1);
    /* Wochentage: Mo und Mi */
    await item.locator('[data-day="1"]').click();
    await expect.poll(async () => byWeekday(await pend(page))).toEqual([2]);
    await item.locator('[data-day="3"]').click();
    await expect.poll(async () => byWeekday(await pend(page))).toEqual([2, 4]);
    await expect(item.locator('[data-day="all"]')).toHaveAttribute('aria-pressed', 'false');
    await expect(item.locator('[data-day="1"]')).toHaveAttribute('aria-pressed', 'true');
    /* Uhrzeit */
    await item.locator('input[data-f="zeit"]').fill('06:15');
    await expect.poll(async () => (await pend(page))[0] && (await pend(page))[0].schedule.on.hour).toBe(6);
    expect((await pend(page))[0].schedule.on.minute).toBe(15);
    /* Titel (wirkt beim Verlassen des Feldes) */
    await item.locator('input[data-f="titel"]').fill('Mein Check');
    await item.locator('input[data-f="titel"]').blur();
    await expect.poll(async () => (await pend(page))[0] && (await pend(page))[0].title).toBe('Mein Check');
    /* Tippziele und kein Querscroll */
    const small = await page.evaluate(() => [...BL.nav.root('st').querySelectorAll('.rem button, .rem input:not([type=checkbox]), .rem label.rem-h')].filter((e) => e.offsetWidth > 0 && e.getBoundingClientRect().height < 44).map((e) => e.tagName + '.' + e.className + ' ' + e.getBoundingClientRect().height));
    expect(small).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    /* Untertitel der Startliste */
    await page.evaluate(() => BL.nav.go('einstellungen'));
    await expect(st(page).locator('[data-page="ext-erinnerungen"] small')).toContainText('1 aktiv');
    /* Löschen (zweistufig) */
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'ext-erinnerungen' }));
    await rem.locator('[data-del]').first().click();
    await expect(rem.locator('[data-del]').first()).toContainText('Wirklich');
    await rem.locator('[data-del]').first().click();
    await expect(rem.locator('.rem-item')).toHaveCount(0);
    expect(await pend(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Berechtigung: verweigert zeigt Hinweis ohne Knopf, offen zeigt Knopf; Erteilen plant die Erinnerungen; Test-Benachrichtigung', async ({ page }) => {
    const errors = await start(page);
    await mock(page, { perm: 'denied' });
    await openSettings(page);
    const rem = st(page).locator('.rem');
    await expect(rem.locator('[data-rem="perm"]')).toBeVisible();
    await expect(rem.locator('[data-rem="perm"]')).toContainText('blockiert');
    await expect(rem.locator('[data-rem-perm]')).toBeHidden();
    await mock(page, { perm: 'prompt', grant: true });
    await page.evaluate(() => BL.nav.go('einstellungen'));
    await openSettings(page);
    await expect(rem.locator('[data-rem-perm]')).toBeVisible();
    await expect(rem.locator('[data-rem-test]')).toBeVisible();
    await page.evaluate(() => BL.notify.save({ typ: 'frei', titel: 'Z', zeit: '12:00' }));
    expect(await pend(page)).toEqual([]);    /* ohne Erlaubnis nichts geplant */
    await rem.locator('[data-rem-perm]').click();
    await expect(rem.locator('[data-rem="perm"]')).toBeHidden();
    await expect.poll(async () => (await pend(page)).length).toBe(1);
    await rem.locator('[data-rem-test]').click();
    await expect.poll(async () => (await pend(page)).length).toBe(2);
    const t = (await pend(page)).filter((n) => n.extra && n.extra.erinnerung === 'test')[0];
    expect(t).toBeTruthy();
    expect(t.isExactNotification).toBe(false);
    expect(errors).toEqual([]);
  });
});
