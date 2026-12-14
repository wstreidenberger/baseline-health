/* Blutdruck-Warnung auf Heute (1.8.1): ist der Drive-Import die Quelle (hc_status bp_via "drive") und die neueste Messung älter als 3 Tage,
   erscheint das ruhige Signal „Blutdruck nicht aktuell“; es verschwindet mit dem nächsten Wert. Ohne Drive-Import (Web/APK) nie. Synthetische Daten. */
import { test, expect } from '@playwright/test';

const NOW = '2026-11-09T11:00:00Z';   /* Montag, 12:00 Uhr in Berlin */
const T = 'Blutdruck nicht aktuell';
const put = (page, coll, map) => page.evaluate(([c, m]) => BL.storeAdmin.bulkSet(c, m), [coll, map]);
const bp = (d, t = 0) => ({ [`${d}T080000`]: { id: `${d}T080000`, datum: d, zeit: '08:00', t, sys: 120, dia: 75, puls: null, quelle: 'drive' } });
const status = (via) => ({ letzter_abruf: { t: Date.parse(NOW) - 3600e3, via: 'app', quelle: 'google-health', bp_via: via, bp: 0, gh_typen: [], fehler: [], hinweise: [] } });
const titles = (page) => page.evaluate(async () => (await BL.snapshot.build()).signale.map((s) => s.titel));

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.snapshot && BL.storeAdmin && BL.nav);
  await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
  return errors;
}

test.describe('Blutdruck-Warnung (Drive-Import ausgefallen)', () => {
  test('älter als 3 Tage: Signal mit Datum; genau 3 Tage: keins; neuer Wert: Signal weg', async ({ page }) => {
    const errors = await open(page);
    await put(page, 'hc_status', status('drive'));
    await put(page, 'hc_blutdruck', bp('2026-11-05'));   /* 4 Tage alt */
    expect(await titles(page)).toContain(T);
    const sig = await page.evaluate(async () => (await BL.snapshot.build()).signale.find((s) => s.key === 'signal.bp.stale'));
    expect(sig).toMatchObject({ sev: 'warn', quelle: 'Körper & Schlaf' });
    expect(sig.text).toContain('05.11.');
    expect(sig.text).toContain('Google Drive');
    await put(page, 'hc_blutdruck', bp('2026-11-06'));   /* 3 Tage alt, das neueste ist jetzt 06.11. */
    expect(await titles(page)).not.toContain(T);
    await put(page, 'hc_blutdruck', bp('2026-11-09'));
    expect(await titles(page)).not.toContain(T);
    expect(errors).toEqual([]);
  });

  test('ohne Drive-Import (Web/APK, bp_via null) oder ohne Messungen kein Signal', async ({ page }) => {
    const errors = await open(page);
    await put(page, 'hc_status', status(null));
    await put(page, 'hc_blutdruck', bp('2026-10-20'));
    expect(await titles(page)).not.toContain(T);
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
    await put(page, 'hc_status', status('drive'));
    expect(await titles(page)).not.toContain(T);
    expect(errors).toEqual([]);
  });

  test('Heute zeigt den Hinweis ruhig', async ({ page }) => {
    const errors = await open(page);
    await put(page, 'hc_status', status('drive'));
    await put(page, 'hc_blutdruck', bp('2026-11-01'));
    await page.evaluate(() => { BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
    const host = page.locator('#host-ov');
    /* D2: Heute zeigt den wichtigsten Hinweis als Zeile; das Blatt „Alle Hinweise“ listet alle */
    await host.locator('#hintBox .bl2-hint').click();
    await expect(host.locator('.sig-sheet .signal', { hasText: T })).toBeVisible();
    await expect(host.locator('.sig-sheet .signal', { hasText: T })).toContainText('Prüfe, ob Health Sync noch läuft');
    expect(errors).toEqual([]);
  });
});
