/* Nachprüfung 1.6.0 (07.11.2026): echte Ernährungstage gegen den Dialog „Tag bearbeiten“ und die Sammelkarte.
   Läuft nur mit BL_REAL_ER_DIR = Ordner AUSSERHALB des Repos mit logs.json, refs.json, foods.json, autofill.json (Kopie, nur gelesen).
   Ohne die Variable wird der Test übersprungen. Ausgabe: nur Tage und Ja/Nein bzw. Feldnamen, keine Werte. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { getDoc, putDoc } from '../helpers/c-helpers.mjs';

const DIR = process.env.BL_REAL_ER_DIR || '';
const rd = (n) => JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8'));
const er = (page) => page.locator('#host-er');
const ov = (page) => page.locator('#host-ov');
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const plain = (x) => JSON.parse(JSON.stringify(x));
/** Vergleich ohne Rücksicht auf die Reihenfolge der Schlüssel (Arrays mit Reihenfolge) */
const norm = (x) => Array.isArray(x) ? x.map(norm) : x && typeof x === 'object' ? Object.keys(x).sort().reduce((o, k) => { o[k] = norm(x[k]); return o; }, {}) : x;
const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

function daten() {
  const logs = rd('logs.json'), refs = rd('refs.json'), foods = rd('foods.json'), autofill = rd('autofill.json');
  const STD = logs['2026-11-03'].mahlzeiten;   // Platzhalter "STD" = dieselben Mahlzeiten wie am 03.11.
  for (const l of Object.values(logs)) if (l.mahlzeiten === 'STD') l.mahlzeiten = plain(STD);
  for (const r of Object.values(refs)) if (r.mahlzeiten === 'STD') r.mahlzeiten = plain(STD);
  return { logs, refs, foods, autofill };
}

async function start(page, d, now) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(now));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.autofill && BL.erCheck && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  await page.evaluate(async ([f, r, l]) => {
    const s = await BL.store('');
    for (const [id, x] of Object.entries(f)) await s.doc('lebensmittel/' + id).set(x);
    for (const [id, x] of Object.entries(r)) await s.doc('beispieltag/' + id).set(x);
    for (const [id, x] of Object.entries(l)) await s.doc('ernaehrung_log/' + id).set(x);
  }, [d.foods, d.refs, d.logs]);
  return errors;
}

test.describe('Nachprüfung 1.6.0 mit echten Tagen (nur lokal, Kopie)', () => {
  test.skip(!DIR, 'BL_REAL_ER_DIR nicht gesetzt');

  test('E1 Bearbeiten → ohne Änderung speichern, je echtem Tag', async ({ page }) => {
    test.setTimeout(180000);
    const d = daten();
    const errors = await start(page, d, '2026-11-08T12:00:00+01:00');
    await putDoc(page, 'config/autofill', d.autofill);
    await page.evaluate(async () => { await BL.autofill.load(); BL.autofill.quiet = true; });
    await go(page, 'ernaehrung');
    await page.waitForFunction(() => { const t = BL.er && BL.er.today && BL.er.today(); return !!t; }, null, { timeout: 15000 });
    await er(page).locator('nav.tabs [data-tab="verlauf"]').click();
    const out = [];
    for (const [iso, alt] of Object.entries(d.logs)) {
      let c = er(page).locator('.vl-day[data-d="' + iso + '"]');
      if (!(await c.count())) { await er(page).locator('#vlMore [data-more="1"]').click(); c = er(page).locator('.vl-day[data-d="' + iso + '"]'); }
      await expect(c).toHaveCount(1);
      if (!(await c.evaluate((x) => x.classList.contains('open')))) await c.locator('.head').click();
      await c.locator('[data-edit]').click();
      await expect(er(page).locator('#vlModalBackdrop.open')).toBeVisible();
      const dlg = await page.evaluate(() => {
        const r = BL.nav.root('er');
        return { ref: r.querySelector('#vlRef').value, n: r.querySelectorAll('#vlMeals .vl-meal').length, an: r.querySelectorAll('#vlMeals input:checked').length };
      });
      await er(page).locator('#vlSaveBtn').click();
      await expect(er(page).locator('#vlModalBackdrop.open')).toHaveCount(0);
      await expect.poll(async () => (await getDoc(page, 'ernaehrung_log/' + iso) || {}).erfasst !== alt.erfasst).toBe(true);
      const neu = plain(await getDoc(page, 'ernaehrung_log/' + iso));
      const keys = [...new Set([...Object.keys(alt), ...Object.keys(neu)])].sort();
      const geaendert = keys.filter((k) => !same(alt[k], neu[k]));
      const summeKeys = Object.keys(Object.assign({}, alt.summe, neu.summe)).filter((k) => !same((alt.summe || {})[k], (neu.summe || {})[k]));
      out.push({ tag: iso, vorlageDialog: dlg.ref === alt.referenz ? 'Vorlage des Tages' : dlg.ref === '' ? 'eigener Eintrag (Vorlage fehlt)' : 'ANDERE', mahlzeitenAngehakt: dlg.an + '/' + alt.mahlzeiten.length,
        mahlzeitenGleich: same(alt.mahlzeiten, neu.mahlzeiten), extraGleich: same(alt.extra, neu.extra), summeGleich: same(alt.summe, neu.summe), summeFelderAnders: summeKeys,
        geaenderteFelder: geaendert });
    }
    console.log('E1 ' + JSON.stringify(out, null, 1));
    for (const o of out) { expect(o.mahlzeitenGleich, o.tag).toBe(true); expect(o.extraGleich, o.tag).toBe(true); }
    expect(errors).toEqual([]);
  });

  test('E2 Sammelkarte mit „heute“ = 08.11.2026 nach dem Auto-Füllen (App-Start morgens)', async ({ page }) => {
    const d = daten();
    await start(page, d, '2026-11-08T08:00:00+01:00');
    await putDoc(page, 'config/autofill', d.autofill);
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.erCheck && BL.autofill && BL.nav && BL.i18n && BL.i18n.isReady());
    await page.evaluate(() => BL.nav.go('ernaehrung', { sub: 'verlauf' }));   /* D3 E: die Karte liegt im Verlauf der Ernährung */
    const verlauf = await page.evaluate(() => new Promise((res) => {
      const out = []; let fertig = false; BL.on('autofill:fertig', () => { fertig = true; });
      const iv = setInterval(() => {
        const r = BL.nav.root('er'), c = r && r.querySelector('[data-ext="er-check"] .erchk');
        out.push({ karte: !!c, offen: BL.erCheck.state().eintraege.map((x) => x.datum).join(','), fertig });
        if (out.length > 100) { clearInterval(iv); res(out); }
      }, 50);
    }));
    const tage = await page.evaluate(async () => (await BL.erCheck.pruefen('test')).map((x) => x.datum + ':' + x.art));
    const auto = await page.evaluate(async () => { const s = await BL.store(''); const q = await s.collection('ernaehrung_log').get(); return q.docs.filter((x) => x.data().quelle === 'auto').map((x) => x.id); });
    console.log('E2 ' + JSON.stringify({ autofillFertig: verlauf.some((x) => x.fertig), karteJeSichtbar: verlauf.some((x) => x.karte), offeneTageImVerlauf: [...new Set(verlauf.map((x) => x.offen))], tageNachPruefung: tage, autoTage: auto }));
  });

  test('E3 K1 mit echten Vorlagen: jeder Tag ist prüfbar, Tage mit gelöschter Vorlage nutzen die Vorlage des Auto-Füllens', async ({ page }) => {
    const d = daten();
    await start(page, d, '2026-11-08T12:00:00+01:00');
    const res = await page.evaluate(async ([logs, cfgVorlage]) => {
      const s = await BL.store(''), refs = {}, foods = (await s.collection('lebensmittel').get()).docs.map((x) => Object.assign({ id: x.id }, x.data()));
      (await s.collection('beispieltag').get()).docs.forEach((x) => { refs[x.id] = Object.assign({ id: x.id }, x.data()); });
      const P = BL.erCheck.pure;
      const echt = P.bewerten({ logs: Object.values(logs), refs, foods, tomb: [], today: '2026-11-08', cfgVorlage, jeErfasst: true }).map((x) => x.datum);
      /* Kopie mit 1 kcal je Tag: jeder prüfbare Tag erscheint, mit der Vorlage, gegen die er geprüft wird */
      const tief = Object.values(logs).map((l) => Object.assign({}, l, { summe: Object.assign({}, l.summe, { kcal: 1 }) }));
      const alle = P.bewerten({ logs: tief, refs, foods, tomb: [], today: '2026-11-08', cfgVorlage, jeErfasst: true }).map((x) => x.datum + ' -> ' + x.referenz);
      return { echt, alle };
    }, [d.logs, d.autofill.er.vorlage]);
    console.log('E3 ' + JSON.stringify(res));
    expect(res.echt).toEqual([]);
    expect(res.alle.length).toBe(7);
  });
});
