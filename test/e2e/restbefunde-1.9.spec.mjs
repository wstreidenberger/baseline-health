/* Restbefunde, die mit 1.9.0 behoben sind (Paket B6):
   W4 (behebung-1.6): Karten, die Erweiterungen spät einfügen, laufen nicht mehr durch die Eintrittsanimation (Tippflächen maßen 42–43 statt 44 px).
   N-1 (Nachprüfung 1.8.0): Das Ziel-Produkt eines Pflege-Imports gilt nur für den einen Coach-Lauf aus dem Blatt.
   (N-2 steht in snapshot.spec.mjs und f2-fixes.spec.mjs, N-3 in postfach.spec.mjs.) Synthetische Daten, kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { openApp, setMock, grantConsent } from '../helpers/c-helpers.mjs';

const PID = 'creme_abend_ab12';
const SONNE = { name: 'Sonnencreme LSF 50', marke: 'Sun', typ: 'creme', stellen: ['gesicht'], inci: ['Aqua', 'Zinc Oxide'] };
const foto = { name: 'etikett.png', mime: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' };

test.describe('Restbefunde 1.9.0', () => {
  test('W4: Erweiterungs-Karten in Heute haben keine Eintrittsanimation (Knöpfe messen sofort 44 px)', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
    await page.evaluate(async () => {
      /* Erweiterung, die nach dem Öffnen von Heute eine Karte einfügt (wie Sammelkarte Ernährung, Supps & Meds, Pflege) */
      BL.ui.ext.add('heute:rows', { id: 'zz-w4', order: 99, html: () => '<section class="card sm" id="zz-w4-karte"><button type="button" class="btn ghost sm" style="min-height:44px">Test</button></section>' });
      BL.emit('ext:heute:rows', null);
    });
    const karte = page.locator('#host-ov #zz-w4-karte');
    await expect(karte).toBeVisible();
    /* Alles in einem Zug messen: Die Erweiterungszeilen werden kurz nach dem Öffnen von Heute neu gezeichnet (z. B. vom Ernährungs-Check); ein zuvor gefundenes Element kann dann schon ersetzt sein */
    const m = await page.evaluate(() => { const el = BL.nav.root('ov').getElementById('zz-w4-karte'); const host = document.getElementById('host-ov'); return el ? { enter: host.hasAttribute('data-enter'), anim: getComputedStyle(el).animationName, h: el.querySelector('button').getBoundingClientRect().height } : null; });
    expect(m).not.toBeNull();
    expect(m.enter).toBe(true);   /* Fenster der Eintrittsanimation noch offen */
    expect(m.anim).toBe('none');
    expect(m.h).toBeGreaterThanOrEqual(43.9);
    expect(errors).toEqual([]);
  });

  test('N-1: Ziel-Produkt gilt nur im Coach-Lauf aus dem Blatt; verfällt beim Verlassen des Coach und nach einem Import', async ({ page }) => {
    const errors = await openApp(page);
    await setMock(page, []);
    await grantConsent(page);
    await page.evaluate(async (pid) => { await BL.care.saveProdukt({ id: pid, name: 'Creme Abend', marke: '', typ: 'creme', stellen: ['gesicht'], inci: [] }); }, PID);
    const vorschau = () => page.evaluate(async (row) => (await BL.importer.preview({ kind: 'pf_produkte', rows: [row] })).import.rows[0], SONNE);
    const entwurf = () => page.evaluate((pid) => sessionStorage.setItem('bl.pf.entwurf', JSON.stringify({ t: Date.now(), id: pid, f: null, b: null })), PID);
    const start = () => page.evaluate(async ([f]) => { const r = await BL.importer.startPf(document.body, { foto: f, vorCoach: () => {} }); return r && r.ok; }, [foto]);

    /* 1. Entwurf allein (liegengeblieben) lenkt nichts um */
    await entwurf();
    let r = await vorschau();
    expect(r._status).toBe('neu');
    expect(r.id).not.toBe(PID);
    /* 2. Coach-Lauf aus dem Blatt: genau dieses Produkt */
    expect(await start()).toBe(true);
    expect(await page.evaluate(() => BL.nav.current().split(':')[0])).toBe('coach');
    r = await vorschau();
    expect(r._status).toBe('dublette');
    expect(r.id).toBe(PID);
    /* 3. Coach verlassen: fremdes Etikett legt ein neues Produkt an, obwohl der Entwurf noch in der Sitzung liegt */
    await page.evaluate(() => { BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
    expect(await page.evaluate(() => sessionStorage.getItem('bl.pf.entwurf'))).not.toBeNull();   /* Rückkehr ins Blatt bleibt möglich */
    r = await vorschau();
    expect(r._status).toBe('neu');
    expect(r.id).not.toBe(PID);
    /* 4. Erneuter Coach-Lauf, danach Import: Ziel verfällt auch ohne Wechsel der Ansicht */
    await entwurf();
    expect(await start()).toBe(true);
    expect((await vorschau()).id).toBe(PID);
    await page.evaluate(() => BL.emit('import', { kind: 'pf_produkte', n: 1, ids: [] }));
    r = await vorschau();
    expect(r._status).toBe('neu');
    expect(r.id).not.toBe(PID);
    expect(errors).toEqual([]);
  });
});
