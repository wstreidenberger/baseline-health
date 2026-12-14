/* F0: Coach trägt direkt ein (+ Rückgängig), Coach-Werkzeuge (F11, App-Seite).
   Alles gegen den Mock (BL.ai.setMock), synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { openApp, setMock, co, openCoach, grantConsent, sendText, idle, getDoc, putDoc, countDocs, ask, toolReply, journal, today } from '../helpers/c-helpers.mjs';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const TODAY = today();

/** Falls C3 (BL.wellbeing) in diesem Build fehlt, ein Ersatz mit demselben Vertrag (paths/save), damit F0 getestet bleibt */
async function ensureWellbeing(page) {
  await page.evaluate(() => {
    if (BL.wellbeing && BL.wellbeing.save && BL.wellbeing.paths) return;
    BL.wellbeing = {
      paths: (i) => ['befinden/' + (i.datum || new Date().toLocaleDateString('sv-SE'))],
      save: async (i) => { const s = await BL.store(''); const d = i.datum || new Date().toLocaleDateString('sv-SE'); const doc = { datum: d, t: Date.now(), werte: i.werte || {}, symptome: i.symptome || [], notiz: i.notiz || '', quelle: i.quelle || 'app' }; await s.doc('befinden/' + d).set(doc); return { pfad: 'befinden/' + d, doc }; }
    };
  });
}
const WB = { name: 'log_wellbeing', input: { werte: { energie: 4, stress: 2 }, symptome: [{ tag: 'Kopfschmerz', staerke: 1 }] } };
const card = (page) => co(page).locator('.prop');

test.describe('F0: direkt eintragen und rückgängig machen', () => {
  test('log_wellbeing: Eintrag steht in der DB, Karte „Eingetragen“ mit „Rückgängig“, Modell bekommt status eingetragen', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ensureWellbeing(page);
    await ask(page, [{ toolCalls: [WB] }, 'Befinden eingetragen.']);
    const d = await getDoc(page, 'befinden/' + TODAY);
    expect(d).toBeTruthy();
    expect(d.werte.energie).toBe(4);
    expect(d.quelle).toBe('coach');
    await expect(card(page)).toHaveCount(1);
    await expect(card(page)).toHaveAttribute('data-status', 'eingetragen');
    await expect(card(page).locator('.stamp')).toHaveText('Eingetragen');
    await expect(card(page).locator('[data-act="undo"]')).toBeVisible();
    await expect(card(page).locator('[data-act="apply"]')).toHaveCount(0);
    expect(await toolReply(page, 1)).toContain('eingetragen');
    const j = await journal(page, 'log_wellbeing');
    expect(j.status).toBe('eingetragen');
    expect(j.bis - j.t).toBe(86400000);
    expect(j.vorher[0].data).toBeNull();
    expect(j.nachher[0].hash).toMatch(/^[0-9a-f]{16}$/);
    expect(errors).toEqual([]);
  });

  test('Rückgängig: Dokument gelöscht, Stempel „Rückgängig gemacht“, Folgenachricht an das Modell', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ensureWellbeing(page);
    await ask(page, [{ toolCalls: [WB] }, 'Befinden eingetragen.']);
    expect(await getDoc(page, 'befinden/' + TODAY)).toBeTruthy();
    await setMock(page, ['Okay, zurückgenommen.']);
    await card(page).locator('[data-act="undo"]').click();
    await expect(card(page).locator('.stamp')).toHaveText('Rückgängig gemacht', { timeout: 10000 });
    expect(await getDoc(page, 'befinden/' + TODAY)).toBeNull();
    await idle(page);
    await expect.poll(() => page.evaluate(() => window.__reqs.length)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__reqs[0].last)).toContain('rückgängig gemacht');
    await expect(card(page).locator('[data-act="undo"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('nach Reload sind Karte und Knopf noch da; nach Ablauf von „bis“ kein Knopf mehr', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ensureWellbeing(page);
    await ask(page, [{ toolCalls: [WB] }, 'Fertig.']);
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.guard && BL.nav);
    await openCoach(page);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page).locator('[data-act="undo"]')).toBeVisible();
    const j = await journal(page, 'log_wellbeing');
    await page.evaluate(async (id) => { const s = await BL.store(''); await s.doc('coach_vorschlaege/' + id).update({ bis: Date.now() - 1000 }); }, j.id);
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.guard && BL.nav);
    await openCoach(page);
    await expect(card(page)).toHaveCount(1);
    await expect(card(page).locator('[data-act="undo"]')).toHaveCount(0);
    const r = await page.evaluate((id) => BL.guard.proposals.undo(id), j.id);
    expect(r.ok).toBe(false);
    expect(r.abgelaufen).toBe(true);
    expect(await getDoc(page, 'befinden/' + TODAY)).toBeTruthy();
    expect(errors).toEqual([]);
  });

  test('Schalter „direkt speichern“ aus: derselbe Aufruf erzeugt eine Vorschlagskarte, erst „Übernehmen“ schreibt', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ensureWellbeing(page);
    await page.evaluate(async () => { await BL.config.save({ ai: { direktEintraege: false } }); });
    expect(await page.evaluate(() => BL.guard.directOn())).toBe(false);
    await ask(page, [{ toolCalls: [WB] }, 'Ich habe es vorgeschlagen.']);
    expect(await getDoc(page, 'befinden/' + TODAY)).toBeNull();
    expect(await toolReply(page, 1)).toContain('wartet_auf_bestaetigung');
    await expect(card(page)).toHaveAttribute('data-status', 'offen');
    await setMock(page, ['Danke.']);
    await card(page).locator('[data-act="apply"]').click();
    await expect(card(page)).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    const d = await getDoc(page, 'befinden/' + TODAY);
    expect(d && d.werte.energie).toBe(4);
    expect(errors).toEqual([]);
  });

  test('Anhang in der Anfrage: log_*-Werkzeuge erzeugen nur einen Vorschlag', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ensureWellbeing(page);
    await setMock(page, [{ toolCalls: [WB] }, 'Vorschlag liegt vor.']);
    await openCoach(page);
    await co(page).locator('#fileIn').setInputFiles({ name: 'notiz.txt', mimeType: 'text/plain', buffer: Buffer.from('Heute Energie 4.', 'utf8') });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
    await sendText(page, 'Trage das ein.');
    await idle(page);
    expect(await getDoc(page, 'befinden/' + TODAY)).toBeNull();
    await expect(card(page)).toHaveAttribute('data-status', 'offen');
    expect(await toolReply(page, 1)).toContain('wartet_auf_bestaetigung');
    expect(errors).toEqual([]);
  });

  test('Vorabprüfung (check): ungültiger log_set mit Anhang erzeugt keine Vorschlagskarte, der Fehler geht ans Modell', async ({ page }) => {
    const errors = await openApp(page);
    await loadFixture(page, { collections: ['config'] });
    await page.waitForFunction(() => window.BL && BL.guard);
    await grantConsent(page);
    await setMock(page, [{ toolCalls: [{ name: 'log_set', input: { uebung: 'Zauberübung', kg: 5, wdh: 5 } }] }, 'Die Übung kenne ich nicht.']);
    await openCoach(page);
    await co(page).locator('#fileIn').setInputFiles({ name: 'plan.txt', mimeType: 'text/plain', buffer: Buffer.from('Zauberübung 5x5.', 'utf8') });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
    await sendText(page, 'Trage das ein.');
    await idle(page);
    expect(await toolReply(page, 1)).toContain('Übungskatalog');
    await expect(card(page)).toHaveCount(0);
    expect(await countDocs(page, 'coach_vorschlaege')).toBe(0);
    expect(errors).toEqual([]);
  });

  test('log_set: Schnellsatz-Einheit angelegt, coach:eintrag gemeldet, Rückgängig entfernt sie wieder', async ({ page }) => {
    const errors = await openApp(page);
    await loadFixture(page, { collections: ['config'] });
    await page.waitForFunction(() => window.BL && BL.guard);
    await grantConsent(page);
    await page.evaluate(() => { window.__ev = []; BL.on('coach:eintrag', (e) => window.__ev.push(e)); });
    await ask(page, [{ toolCalls: [{ name: 'log_set', input: { uebung: 'Kurzhantel Seitheben', kg: 8, wdh: 12 } }] }, 'Satz eingetragen.']);
    const s = await getDoc(page, 'sessions/' + TODAY + '-quick');
    expect(s).toBeTruthy();
    expect(s.quick).toBe(true);
    expect(s.n).toBe(0);
    expect(s.finished).toBe(true);
    expect(s.ex[0].name).toBe('Kurzhantel Seitheben');
    expect(s.ex[0].sets[0]).toMatchObject({ tag: '1', kg: 8, reps: 12, done: true });
    const ev = await page.evaluate(() => window.__ev);
    expect(ev.length).toBe(1);
    expect(ev[0].paths).toContain('sessions/' + TODAY + '-quick');
    // zweiter Satz in derselben Einheit
    await ask(page, [{ toolCalls: [{ name: 'log_set', input: { uebung: 'seitheben', kg: 8, wdh: 10 } }] }, 'Noch ein Satz.']);
    const s2 = await getDoc(page, 'sessions/' + TODAY + '-quick');
    expect(s2.ex[0].sets.length).toBe(2);
    expect(s2.ex.length).toBe(1);
    // Rückgängig des zweiten Satzes: der erste bleibt
    await setMock(page, ['Okay.']);
    await card(page).last().locator('[data-act="undo"]').click();
    await expect(card(page).last().locator('.stamp')).toHaveText('Rückgängig gemacht', { timeout: 10000 });
    const s3 = await getDoc(page, 'sessions/' + TODAY + '-quick');
    expect(s3.ex[0].sets.length).toBe(1);
    expect(errors).toEqual([]);
  });

  test('log_set: unbekannte Übung und fehlendes Gewicht gehen als Werkzeugfehler ans Modell, nichts wird geschrieben', async ({ page }) => {
    const errors = await openApp(page);
    await loadFixture(page, { collections: ['config'] });
    await page.waitForFunction(() => window.BL && BL.guard);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'log_set', input: { uebung: 'Zauberübung', kg: 5, wdh: 5 } }] }, 'Die Übung kenne ich nicht.']);
    expect(await toolReply(page, 1)).toContain('Übungskatalog');
    expect(await getDoc(page, 'sessions/' + TODAY + '-quick')).toBeNull();
    await ask(page, [{ toolCalls: [{ name: 'log_set', input: { uebung: 'Beinpresse', wdh: 8 } }] }, 'Gewicht fehlt.']);
    expect(await toolReply(page, 1)).toContain('kg');
    expect(await countDocs(page, 'coach_vorschlaege')).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Konflikt: nach manueller Änderung meldet Rückgängig einen Konflikt, „trotzdem“ (force) setzt zurück', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'add_note', input: { text: 'Testnotiz eins' } }] }, 'Notiz gespeichert.']);
    const j = await journal(page, 'add_note');
    const path = j.vorher[0].path;
    expect(path).toMatch(/^notizen\//);
    expect((await getDoc(page, path)).text).toBe('Testnotiz eins');
    expect((await getDoc(page, path)).quelle).toBe('coach');
    await page.evaluate(async (p) => { const s = await BL.store(''); await s.doc(p).update({ text: 'Vom Nutzer geändert' }); }, path);
    // über die Karte: erster Tipp meldet den Konflikt und wechselt in die Bestätigung
    await card(page).locator('[data-act="undo"]').click();
    await expect(card(page).locator('.err')).toContainText('Seit dem Eintrag geändert');
    await expect(card(page).locator('[data-act="undo"].arm')).toBeVisible();
    expect((await getDoc(page, path)).text).toBe('Vom Nutzer geändert');
    await setMock(page, ['Okay.']);
    await card(page).locator('[data-act="undo"]').click();
    await expect(card(page).locator('.stamp')).toHaveText('Rückgängig gemacht', { timeout: 10000 });
    expect(await getDoc(page, path)).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Konflikt per API und jüngerer Eintrag auf demselben Dokument', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await loadFixture(page, { collections: ['lebensmittel', 'beispieltag'] });
    await page.waitForFunction(() => window.BL && BL.guard);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'log_meal', input: { items: [{ name: 'Banane' }], mahlzeit: 'Snack' } }] }, 'Banane eingetragen.']);
    const a = await journal(page, 'log_meal');
    await ask(page, [{ toolCalls: [{ name: 'log_meal', input: { items: [{ name: 'Apfel' }] } }] }, 'Apfel eingetragen.']);
    const b = await journal(page, 'log_meal');
    expect(a.id).not.toBe(b.id);
    const day = await getDoc(page, 'ernaehrung_log/' + TODAY);
    expect(day.extra.length).toBe(2);
    expect(day.quelle).toBe('coach');
    expect(day.summe.kcal).toBeGreaterThan(100);
    // der ältere Eintrag lässt sich nicht vor dem jüngeren zurücknehmen
    const r1 = await page.evaluate((id) => BL.guard.proposals.undo(id), a.id);
    expect(r1.ok).toBe(false);
    expect(r1.fehler).toContain('#' + b.id);
    // jüngeren zurücknehmen -> ein Eintrag bleibt; danach den älteren -> Dokument weg
    expect((await page.evaluate((id) => BL.guard.proposals.undo(id), b.id)).ok).toBe(true);
    expect((await getDoc(page, 'ernaehrung_log/' + TODAY)).extra.length).toBe(1);
    expect((await page.evaluate((id) => BL.guard.proposals.undo(id), a.id)).ok).toBe(true);
    expect(await getDoc(page, 'ernaehrung_log/' + TODAY)).toBeNull();
    expect((await page.evaluate((id) => BL.guard.proposals.undo(id), a.id)).ok).toBe(false);
    // Konflikt: Dokument nach dem Eintrag verändert
    await ask(page, [{ toolCalls: [{ name: 'log_meal', input: { items: [{ name: 'Banane' }] } }] }, 'Ok.']);
    const c = await journal(page, 'log_meal');
    await page.evaluate(async (d) => { const s = await BL.store(''); await s.doc('ernaehrung_log/' + d).update({ notiz: 'von Hand' }); }, TODAY);
    const r2 = await page.evaluate((id) => BL.guard.proposals.undo(id), c.id);
    expect(r2).toMatchObject({ ok: false, konflikt: true });
    const r3 = await page.evaluate((id) => BL.guard.proposals.undo(id, { force: true }), c.id);
    expect(r3.ok).toBe(true);
    expect(await getDoc(page, 'ernaehrung_log/' + TODAY)).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Journal wird nach 30 Tagen bereinigt (vorher/nachher weg, Metadaten bleiben)', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'add_note', input: { text: 'alt' } }] }, 'ok']);
    const j = await journal(page, 'add_note');
    await page.evaluate(async (id) => { const s = await BL.store(''); await s.doc('coach_vorschlaege/' + id).update({ t: Date.now() - 40 * 86400000, bis: Date.now() - 39 * 86400000 }); }, j.id);
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.guard);
    await page.evaluate(() => BL.guard.proposals.list());
    await expect.poll(async () => (await getDoc(page, 'coach_vorschlaege/' + j.id)).vorher).toBeNull();
    const after = await getDoc(page, 'coach_vorschlaege/' + j.id);
    expect(after.tool).toBe('add_note');
    expect(after.status).toBe('eingetragen');
    expect(errors).toEqual([]);
  });
});

test.describe('F11: Eintragswerkzeuge im Detail', () => {
  test('log_day übernimmt den Referenztag, lässt Mahlzeiten aus und rechnet die Summe; zweiter Aufruf überschreibt nicht', async ({ page }) => {
    const errors = await openApp(page);
    await loadFixture(page, { collections: ['lebensmittel', 'beispieltag'] });
    await page.waitForFunction(() => window.BL && BL.guard);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'log_day', input: { ausgelassen: ['snack_abend'], extra: [{ name: 'Banane', f: 1 }, { name: 'Unbekannter Riegel', menge_text: '1 Stück' }] } }] }, 'Tag eingetragen.']);
    const d = await getDoc(page, 'ernaehrung_log/' + TODAY);
    expect(d.referenz).toBe('standard');
    expect(d.quelle).toBe('coach');
    expect(d.ausgelassen).toEqual(['snack_abend']);
    expect(d.mahlzeiten.length).toBe(4);
    expect(d.extra[0].ref).toBeTruthy();
    expect(d.extra[1]).toMatchObject({ name: 'Unbekannter Riegel', label: '1 Stück' });
    expect(d.summe.kcal).toBeGreaterThan(300);
    expect(d.summe_hinweis).toContain('Aus Lebensmittel-DB berechnet.');
    expect(d.summe_hinweis).toContain('ohne Nährwerte');
    await ask(page, [{ toolCalls: [{ name: 'log_day', input: {} }] }, 'Schon vorhanden.']);
    expect(await toolReply(page, 1)).toContain('schon einen Tageseintrag');
    expect((await getDoc(page, 'ernaehrung_log/' + TODAY)).extra.length).toBe(2);
    expect(errors).toEqual([]);
  });

  test('log_session und add_note schreiben im Format der App; Rückgängig entfernt sie', async ({ page }) => {
    const errors = await openApp(page);
    await loadFixture(page, { collections: ['config', 'sessions'] });
    await page.waitForFunction(() => window.BL && BL.guard);
    await grantConsent(page);
    const maxN = await page.evaluate(async () => { const s = await BL.store(''); return Math.max(...(await s.collection('sessions').get()).docs.map((d) => d.data().n || 0)); });
    await ask(page, [{ toolCalls: [{ name: 'log_session', input: { uebungen: [{ name: 'Beinpresse', saetze: [{ kg: 100, wdh: 10 }, { kg: 100, wdh: 9 }] }, { name: 'Facepull', saetze: [{ kg: 20, wdh: 15 }] }], loc: 'gym' } }] }, 'Einheit eingetragen.']);
    const j = await journal(page, 'log_session');
    const path = j.vorher[0].path;
    const s = await getDoc(page, path);
    expect(path).toMatch(new RegExp('^sessions/' + TODAY + '-\\d+$'));
    expect(s).toMatchObject({ n: maxN + 1, finished: true, mode: 'focus', idx: 0, loc: 'gym', quelle: 'coach' });
    expect(s.ex.map((e) => e.name)).toEqual(['Beinpresse', 'Facepull']);
    expect(s.ex[0].grp).toBe('Beine');
    expect(s.ex[0].sets.map((z) => z.tag)).toEqual(['1', '2']);
    await ask(page, [{ toolCalls: [{ name: 'add_note', input: { text: 'Schulter links leicht gezogen', bezug: 'Training' } }] }, 'Notiz gespeichert.']);
    const jn = await journal(page, 'add_note');
    expect((await getDoc(page, jn.vorher[0].path))).toMatchObject({ text: 'Schulter links leicht gezogen', bezug: 'Training', quelle: 'coach', datum: TODAY });
    expect((await page.evaluate((id) => BL.guard.proposals.undo(id), j.id)).ok).toBe(true);
    expect(await getDoc(page, path)).toBeNull();
    expect(errors).toEqual([]);
  });

  test('log_measurement: Blutdruck als hc_blutdruck (manuell), Gerätewert für Gewicht wird nicht überschrieben, Größe verweist auf set_config', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'log_measurement', input: { art: 'blutdruck', sys: 124, dia: 79, puls: 61, zeit: '07:30' } }] }, 'Blutdruck eingetragen.']);
    const bp = await getDoc(page, 'hc_blutdruck/' + TODAY + 'T073000');
    expect(bp).toMatchObject({ sys: 124, dia: 79, puls: 61, zeit: '07:30', quelle: 'manuell', datum: TODAY });
    await putDoc(page, 'hc_tage/Gewicht__' + TODAY, { id: 'Gewicht__' + TODAY, typ: 'Gewicht', datum: TODAY, felder: { Gewicht: { n: 1, sum: 80, min: 80, max: 80, avg: 80 } }, n: 1, prio: 4, datenquelle: 'Health Connect', quelle: 'health-connect' });
    const before = await countDocs(page, 'coach_vorschlaege');
    await ask(page, [{ toolCalls: [{ name: 'log_measurement', input: { art: 'gewicht', wert: 81.5 } }] }, 'Gerätewert vorhanden.']);
    expect((await getDoc(page, 'hc_tage/Gewicht__' + TODAY)).felder.Gewicht.avg).toBe(80);
    expect(await countDocs(page, 'coach_vorschlaege')).toBe(before);
    await ask(page, [{ toolCalls: [{ name: 'log_measurement', input: { art: 'groesse', wert: 180 } }] }, 'Das läuft über einen Vorschlag.']);
    expect(await toolReply(page, 1)).toContain('set_config');
    await ask(page, [{ toolCalls: [{ name: 'log_measurement', input: { art: 'blutdruck', sys: 70, dia: 90 } }] }, 'Ungültig.']);
    expect(await toolReply(page, 1)).toContain('sys');
    expect(errors).toEqual([]);
  });

  test('log_intake: ganzes Paket und einzelne Einträge über BL.intake, Rückgängig stellt den Stand davor wieder her', async ({ page }) => {
    const errors = await openApp(page);
    await loadFixture(page, { collections: ['sp_items'] });
    await page.waitForFunction(() => window.BL && BL.guard && BL.intake);
    await grantConsent(page);
    const items = await page.evaluate(async () => { const s = await BL.store(''); return (await s.collection('sp_items').get()).docs.map((d) => Object.assign({ id: d.id }, d.data())); });
    const morgens = items.filter((i) => i.status === 'aktiv' && (i.einnahmezeit || []).includes('Morgens'));
    expect(morgens.length).toBeGreaterThan(1);
    // ein einzelner Eintrag
    await ask(page, [{ toolCalls: [{ name: 'log_intake', input: { zeit: 'Morgens', items: [morgens[0].name] } }] }, 'Eingetragen.']);
    const j1 = await journal(page, 'log_intake');
    const path = j1.vorher[0].path;
    expect(path).toMatch(new RegExp('^sp_log/' + TODAY));
    const d1 = await getDoc(page, path);
    expect(d1.quelle).toBe('coach');
    expect(d1.items[morgens[0].id]).toBe(true);
    // ganzes Paket als nicht genommen markieren (zweites Journal auf demselben Dokument)
    await ask(page, [{ toolCalls: [{ name: 'log_intake', input: { zeit: 'Morgens', genommen: false } }] }, 'Markiert.']);
    const d2 = await getDoc(page, path);
    expect(Object.values(d2.items).every((v) => v === false)).toBe(true);
    const j2 = await journal(page, 'log_intake');
    expect(j2.id).not.toBe(j1.id);
    expect((await page.evaluate((id) => BL.guard.proposals.undo(id), j1.id)).ok).toBe(false);       // zuerst den neueren
    expect((await page.evaluate((id) => BL.guard.proposals.undo(id), j2.id)).ok).toBe(true);
    expect((await getDoc(page, path)).items[morgens[0].id]).toBe(true);
    expect((await page.evaluate((id) => BL.guard.proposals.undo(id), j1.id)).ok).toBe(true);
    expect(await getDoc(page, path)).toBeNull();
    // ungültige Zeit: Fehler ans Modell, kein Journal
    const before = await countDocs(page, 'coach_vorschlaege');
    await ask(page, [{ toolCalls: [{ name: 'log_intake', input: { zeit: 'Nachmittags' } }] }, 'Ungültig.']);
    expect(await countDocs(page, 'coach_vorschlaege')).toBe(before);
    expect(errors).toEqual([]);
  });

  test('log_injection: Eintrag mit Rotationsvorschlag, Dosisänderung legt pz_dosis an, Rückgängig entfernt beide Dokumente', async ({ page }) => {
    const errors = await openApp(page);
    await page.waitForFunction(() => window.BL && BL.guard && BL.injections);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'log_injection', input: { praeparat: 'Beispielmittel', dosis_text: '5 mg', stelle: 'Bauch links', zeit: '07:30' } }] }, 'Injektion eingetragen.']);
    const j1 = await journal(page, 'log_injection');
    const p1 = j1.vorher.map((v) => v.path);
    expect(p1.length).toBe(1);
    expect(p1[0]).toMatch(/^injektionen\//);
    const i1 = await getDoc(page, p1[0]);
    expect(i1).toMatchObject({ praeparat: 'Beispielmittel', dosis_text: '5 mg', stelle: 'Bauch links', zeit: '07:30', quelle: 'coach', datum: TODAY });
    // zweite Injektion mit anderer Dosis ohne Stelle: Rotationsvorschlag + pz_dosis
    await ask(page, [{ toolCalls: [{ name: 'log_injection', input: { praeparat: 'Beispielmittel', dosis_text: '7,5 mg', zeit: '19:30' } }] }, 'Noch eine.']);
    const j2 = await journal(page, 'log_injection');
    const p2 = j2.vorher.map((v) => v.path).sort();
    expect(p2.length).toBe(2);
    expect(p2.some((p) => p.startsWith('pz_dosis/'))).toBe(true);
    const inj2 = p2.filter((p) => p.startsWith('injektionen/'))[0];
    const i2 = await getDoc(page, inj2);
    expect(i2.stelle).toBeTruthy();
    expect(i2.stelle).not.toBe('Bauch links');
    expect(await toolReply(page, 1)).toContain('dosis_geaendert');
    expect((await page.evaluate((id) => BL.guard.proposals.undo(id), j2.id)).ok).toBe(true);
    for (const p of p2) expect(await getDoc(page, p)).toBeNull();
    expect(await getDoc(page, p1[0])).toBeTruthy();
    expect(errors).toEqual([]);
  });

  test('propose_report legt einen Entwurf an (reports) und meldet ihn; ungültiger Zeitraum geht als Fehler ans Modell', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [{ name: 'propose_report', input: { von: '2026-10-01', bis: '2026-10-31', abschnitte: ['blutwerte', 'vital'], fragen: ['Soll ich die Dosis anpassen lassen?'] } }] }, 'Report vorgeschlagen.']);
    await expect(card(page)).toHaveAttribute('data-status', 'offen');
    await expect(card(page)).toContainText('2026-10-01');
    expect(await countDocs(page, 'reports')).toBe(0);
    await setMock(page, ['Danke.']);
    await card(page).locator('[data-act="apply"]').click();
    await expect(card(page)).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    const r = await page.evaluate(async () => { const s = await BL.store(''); return (await s.collection('reports').get()).docs[0].data(); });
    expect(r).toMatchObject({ von: '2026-10-01', bis: '2026-10-31', abschnitte: ['blutwerte', 'vital'], status: 'entwurf', quelle: 'coach', stammdaten: false });
    expect(r.fragen[0]).toMatchObject({ von: 'nutzer' });
    await ask(page, [{ toolCalls: [{ name: 'propose_report', input: { von: '2026-10-31', bis: '2026-10-01' } }] }, 'Ungültig.']);
    expect(await toolReply(page, 1)).toContain('bis liegt vor von');
    expect(errors).toEqual([]);
  });

  test('propose_change und propose_delete: Vorschlagskarte mit Diff, Allowlist, Übernehmen ändert bzw. löscht', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await putDoc(page, 'notizen/abc123', { id: 'abc123', datum: TODAY, t: 1, text: 'alt', bezug: '', quelle: 'coach' });
    await putDoc(page, 'hc_blutdruck/' + TODAY + 'T080000', { id: TODAY + 'T080000', datum: TODAY, zeit: '08:00', t: 1, sys: 130, dia: 85, puls: null, quelle: 'health-connect' });
    // Änderung als Vorschlag
    await ask(page, [{ toolCalls: [{ name: 'propose_change', input: { path: 'notizen/abc123', patch: { text: 'neu' } } }] }, 'Änderung vorgeschlagen.']);
    await expect(card(page)).toHaveAttribute('data-status', 'offen');
    await expect(card(page)).toContainText('text:');
    expect((await getDoc(page, 'notizen/abc123')).text).toBe('alt');
    await setMock(page, ['Danke.']);
    await card(page).locator('[data-act="apply"]').click();
    await expect(card(page)).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    expect((await getDoc(page, 'notizen/abc123')).text).toBe('neu');
    // Gerätedaten und unbekannte Sammlungen sind tabu: Fehler ans Modell, keine Karte
    await ask(page, [{ toolCalls: [{ name: 'propose_change', input: { path: 'hc_blutdruck/' + TODAY + 'T080000', patch: { sys: 100 } } }] }, 'Geht nicht.']);
    expect(await toolReply(page, 1)).toContain('von Hand eingetragen');
    await ask(page, [{ toolCalls: [{ name: 'propose_delete', input: { path: 'config/ui' } }] }, 'Geht nicht.']);
    expect(await toolReply(page, 1)).toContain('darf der Coach nicht');
    expect(await page.evaluate(async () => (await BL.guard.proposals.list()).length)).toBe(1);
    // Löschen als Vorschlag
    await ask(page, [{ toolCalls: [{ name: 'propose_delete', input: { path: 'notizen/abc123' } }] }, 'Löschung vorgeschlagen.']);
    const open = card(page).filter({ has: page.locator('[data-act="apply"]') });
    await expect(open).toHaveCount(1);
    await setMock(page, ['Okay.']);
    await open.locator('[data-act="apply"]').click();
    await expect(card(page).last()).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    expect(await getDoc(page, 'notizen/abc123')).toBeNull();
    expect(errors).toEqual([]);
  });

  test('propose_experiment, propose_reminder und propose_report: Karten, Übernehmen legt die Dokumente an', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ask(page, [{ toolCalls: [
      { name: 'propose_experiment', input: { titel: 'Magnesium abends', intervention: 'Magnesium vor dem Schlafen', start: TODAY, zielgroessen: [{ quelle: 'hc_tage', key: 'Ruhepuls', richtung: 'runter' }] } },
      { name: 'propose_reminder', input: { typ: 'checkin', titel: 'Check-in', zeit: '07:30' } }] }, 'Zwei Vorschläge.']);
    await expect(card(page)).toHaveCount(2);
    await setMock(page, ['Danke.']);
    for (let i = 0; i < 2; i++) { await card(page).filter({ has: page.locator('[data-act="apply"]') }).first().locator('[data-act="apply"]').click(); await idle(page); }
    await expect.poll(() => countDocs(page, 'experimente')).toBe(1);
    await expect.poll(() => countDocs(page, 'erinnerungen')).toBe(1);
    const e = await page.evaluate(async () => { const s = await BL.store(''); return (await s.collection('experimente').get()).docs[0].data(); });
    expect(e).toMatchObject({ titel: 'Magnesium abends', status: 'laeuft', baseline_tage: 14, quelle: 'coach' });
    const r = await page.evaluate(async () => { const s = await BL.store(''); return (await s.collection('erinnerungen').get()).docs[0].data(); });
    expect(r).toMatchObject({ typ: 'checkin', zeit: '07:30', tage: null, aktiv: true });
    // ungültige Eingaben: Fehler ans Modell
    await ask(page, [{ toolCalls: [{ name: 'propose_reminder', input: { typ: 'checkin', titel: 'x', zeit: '25:00' } }] }, 'Ungültig.']);
    expect(await toolReply(page, 1)).toContain('HH:MM');
    expect(errors).toEqual([]);
  });

  test('lesende Werkzeuge antworten ohne Fehler (leere und befüllte Daten)', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page, true);
    await putDoc(page, 'notizen/n1', { id: 'n1', datum: TODAY, t: 5, text: 'Reise', bezug: '', quelle: 'coach' });
    const names = ['get_wellbeing', 'get_injections', 'get_experiments', 'get_longevity', 'get_reminders', 'get_notes'];
    for (const n of names) {
      await ask(page, [{ toolCalls: [{ name: n, input: {} }] }, 'Gelesen.']);
      const rep = await toolReply(page, 1);
      expect(rep, n).not.toContain('fehler');
    }
    await ask(page, [{ toolCalls: [{ name: 'get_notes', input: { days: 7 } }] }, 'Gelesen.']);
    expect(await toolReply(page, 1)).toContain('Reise');
    await ask(page, [{ toolCalls: [{ name: 'get_measurements', input: { art: 'blutdruck' } }] }, 'Gelesen.']);
    expect(await toolReply(page, 1)).not.toContain('fehler');
    expect(errors).toEqual([]);
  });

  test('Systemprompt: Direkteintrags-Hinweis bei Schalter an, Vorschlags-Hinweis bei aus; Antwortsprache angehängt', async ({ page }) => {
    const errors = await openApp(page);
    await grantConsent(page);
    await ask(page, ['Hallo.']);
    const on = await page.evaluate(() => window.__reqs[0].system);
    expect(on).toContain('Direkt eintragen: log_day');
    expect(on).toContain('Antworte auf Deutsch');
    expect(await page.evaluate(() => window.__reqs[0].tools)).toEqual(expect.arrayContaining(['log_day', 'log_set', 'propose_change', 'get_notes']));
    await page.evaluate(async () => { await BL.config.save({ ai: { direktEintraege: false } }); });
    await ask(page, ['Hallo.']);
    const off = await page.evaluate(() => window.__reqs[0].system);
    expect(off).not.toContain('Direkt eintragen: log_day');
    expect(off).toContain('ausgeschaltet');
    expect(errors).toEqual([]);
  });
});
