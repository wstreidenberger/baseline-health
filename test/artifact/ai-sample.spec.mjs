/* Artifact-Ziel: KI über die Capability sample (PLAN-ARTIFACT 9.4). Kein Netzwerk, kein Schlüssel: window.claude.use("sample") ist simuliert. */
import { test, expect } from '@playwright/test';
import { openArtifact, go, st, co, openCoach, sendText, idle, grantConsent, writes } from './helpers.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const calls = (page) => page.evaluate(() => window.__sampleCalls);

test.describe('Artifact: KI über sample', () => {
  test('Anbieter sample, ohne Schlüsselfelder; Einstellungen zeigen das Konto', async ({ page }) => {
    const errors = await openArtifact(page);
    const s = await page.evaluate(async () => ({ prov: BL.ai.provider(), st: await BL.ai.status(), pdf: await BL.ai.supports('pdf'), img: await BL.ai.supports('images') }));
    expect(s.prov).toBe('sample');
    expect(s.st).toMatchObject({ configured: true, keyless: true, selected: 'sample' });
    expect(s.st.label).toContain('Claude über dein Claude-Konto');
    expect(s.pdf).toBe(false);
    expect(s.img).toBe(false);
    await go(page, 'einstellungen', 'kicloud');
    const h = st(page);
    await expect(h.locator('#kiState')).toContainText('Claude über dein Claude-Konto');
    for (const id of ['#kiAdv', '#kiAcct', '#kiHelp', '#kiKeyF', '#kiProvA', '#kiProvO', '#kiBaseF', '#kiModel', '#kiModelSel', '#kiSave', '#kiTest', '#kiLoad', '#kiDel', '#kiInsecure', '#kiSecure', '#kiMax']) await expect(h.locator(id), id).toBeHidden();
    for (const id of ['#kiTone', '#kiVerb', '#kiAuto', '#kiBody']) await expect(h.locator(id), id).toBeVisible();
    await expect(h.locator('#kiBody').locator('xpath=..')).toContainText('Körperwerte (Schlaf, Puls, Gewicht, Blutdruck)');
    await expect(h.locator('#kiConsent')).toContainText('Noch nicht erteilt');
    expect(errors).toEqual([]);
  });

  test('Coach: Einwilligung, gestreamte Antwort, Aufruf an sample', async ({ page }) => {
    const errors = await openArtifact(page);
    await page.evaluate(() => { window.__sampleScript = ['Das ist die gestreamte Antwort von Claude über das Konto.']; });
    await openCoach(page);
    await sendText(page, 'Wie war mein Training?');
    const sheet = page.locator('.blg-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('über dein Claude-Konto');
    await expect(sheet).toContainText('kein Arzt');
    await expect(sheet.locator('a[href*="anthropic.com"]')).toHaveCount(1);
    await page.locator('.blg-btn[data-blg-act="accept"]').click();
    await expect(co(page).locator('#msgs')).toContainText('gestreamte Antwort von Claude', { timeout: 15000 });
    await idle(page);
    const consent = await page.evaluate(() => BL.guard.consent.get());
    expect(consent).toMatchObject({ akzeptiert: true, provider: 'sample', endpoint: 'claude.ai', version: 1, koerperdaten: false });
    const c = await calls(page);
    expect(c).toHaveLength(1);
    expect(c[0].turns[0].role).toBe('user');
    expect(c[0].turns[0].content).toContain('Verbindliche Sicherheitsregeln');
    expect(c[0].turns[c[0].turns.length - 1].role).toBe('user');
    expect(c[0].turns[c[0].turns.length - 1].content).toContain('Wie war mein Training?');
    expect(c[0].cache).toBe(false);
    expect(c[0].hasSignal).toBe(true);
    expect(c[0].tools).toContain('get_training');
    expect(c[0].tools).not.toContain('get_body');
    expect(c[0].images).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Werkzeuge laufen innerhalb von sample: Ergebnis klein, Vorschlag statt Änderung', async ({ page }) => {
    const errors = await openArtifact(page);
    await grantConsent(page);
    await page.evaluate(() => { window.__sampleScript = [{ tool: 'get_training', input: {} }, { tool: 'set_config', input: { patch: { labels: { brand: 'Mein Cockpit' } } } }, 'Der Vorschlag liegt vor.']; });
    await openCoach(page);
    await sendText(page, 'Zeig mein Training und benenne die App um.');
    const card = co(page).locator('.prop[data-tool="set_config"]');
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card).toHaveAttribute('data-status', 'offen');
    await idle(page);
    await expect(co(page).locator('.mw.assistant .tools .chip').first()).toHaveText('Training gelesen');   /* 2.37.0 (C-3): Werkzeug-Chips in Klartext */
    const r = await page.evaluate(() => window.__sampleToolResults);
    expect(r.map((x) => x.name)).toEqual(['get_training', 'set_config']);
    expect(r[0].error).toBeUndefined();
    expect(r[0].bytes).toBeGreaterThan(10);
    expect(r[0].bytes).toBeLessThanOrEqual(8000);
    const w = await writes(page);
    expect(w.some((x) => x.startsWith('set coach_vorschlaege/') || x.startsWith('update coach_vorschlaege/'))).toBe(true);
    expect(w.filter((x) => x.endsWith(' config/ui'))).toEqual([]);
    expect(await page.evaluate(() => BL.config.get().labels.brand)).toBeUndefined();
    expect((await calls(page)).length).toBe(1);   // die ganze Werkzeugschleife in einem sample-Aufruf
    expect(errors).toEqual([]);
  });

  test('Anhänge: PDF und Bilder ohne Fähigkeit werden beim Anhängen abgewiesen', async ({ page }) => {
    const errors = await openArtifact(page, { images: false });
    await grantConsent(page);
    await openCoach(page);
    await co(page).locator('#fileIn').setInputFiles({ name: 'befund.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
    await expect(co(page).locator('#hint')).toContainText('PDF-Dateien gehen über das Claude-Konto nicht');
    await co(page).locator('#fileIn').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG });
    await expect(co(page).locator('#hint')).toContainText('Bilder können in dieser Ansicht nicht an Claude gesendet werden');
    await expect(co(page).locator('#atts .chip')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Bild bei vorhandener Fähigkeit: genau ein Bild an sample, kein Bildblock im Text', async ({ page }) => {
    const errors = await openArtifact(page, { images: true });
    await grantConsent(page);
    await page.evaluate(() => { window.__sampleScript = ['Ich sehe ein Foto.']; });
    await openCoach(page);
    await co(page).locator('#fileIn').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1);
    await sendText(page, 'Was siehst du?');
    await expect(co(page).locator('#msgs')).toContainText('Ich sehe ein Foto', { timeout: 15000 });
    await idle(page);
    const c = await calls(page);
    expect(c).toHaveLength(1);
    expect(c[0].images).toBe(1);
    const all = JSON.stringify(c[0].turns);
    expect(all).not.toContain('"type":"image"');
    expect(all).not.toContain('/9j/');
    expect(errors).toEqual([]);
  });

  test('großes Foto wird so verkleinert, dass der Anhang in ein Dokument (256 KiB) passt', async ({ page }) => {
    const errors = await openArtifact(page, { images: true });
    await grantConsent(page);
    await page.evaluate(() => { window.__sampleScript = ['Ich sehe ein detailreiches Bild.']; });
    await openCoach(page);
    // detailreiches Testbild (viele farbige Flächen) als Datei in das Auswahlfeld des Coachs legen
    await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 2400; c.height = 1800;
      const x = c.getContext('2d');
      let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
      for (let i = 0; i < 9000; i++) { x.fillStyle = 'rgb(' + Math.floor(rnd() * 255) + ',' + Math.floor(rnd() * 255) + ',' + Math.floor(rnd() * 255) + ')'; x.fillRect(rnd() * 2400, rnd() * 1800, 8 + rnd() * 60, 8 + rnd() * 60); }
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const dt = new DataTransfer(); dt.items.add(new File([blob], 'gross.png', { type: 'image/png' }));
      const input = BL.nav.root('co').getElementById('fileIn');
      input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 20000 });
    await sendText(page, 'Was ist das?');
    await expect(co(page).locator('#msgs')).toContainText('detailreiches Bild', { timeout: 20000 });
    await idle(page);
    expect(await page.evaluate(() => window.__fakeDbCount('coach_files'))).toBe(1);
    const len = await page.evaluate(() => JSON.stringify(Object.values(window.__fakeDbDump().coach_files)[0]).length);
    expect(len).toBeLessThan(262144);
    await expect(co(page).locator('#hint')).not.toHaveClass(/bad/);
    expect(errors).toEqual([]);
  });

  test('Fehler von sample: verständliche deutsche Meldungen', async ({ page }) => {
    const errors = await openArtifact(page);
    await grantConsent(page);
    await openCoach(page);
    await page.evaluate(() => { window.__sampleFail = { code: 'not_granted' }; });
    await sendText(page, 'Hallo');
    await expect(co(page).locator('#msgs')).toContainText('nicht erlaubt', { timeout: 15000 });
    await idle(page);
    await page.evaluate(() => { window.__sampleFail = { code: 'rate_limited' }; });
    await sendText(page, 'Noch mal');
    await expect(co(page).locator('#msgs')).toContainText('Zu viele Anfragen', { timeout: 15000 });
    await idle(page);
    expect(errors).toEqual([]);
  });

  test('Foto-Auswertung (purpose photos) nutzt die große Modellstufe', async ({ page }) => {
    const errors = await openArtifact(page, { images: true });
    await grantConsent(page);
    const r = await page.evaluate(async () => {
      const res = await BL.ai.ask({ purpose: 'photos', messages: [{ role: 'user', content: 'Beschreibe.' }] });
      return { text: res.text, tier: window.__sampleCalls[window.__sampleCalls.length - 1].modelTier };
    });
    expect(r.tier).toBe('complex');
    expect(r.text.length).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test('sample nicht verfügbar: Hinweis mit „Seite neu laden“ statt Einstellungen', async ({ page }) => {
    const errors = await openArtifact(page, { sample: false });
    const s = await page.evaluate(() => BL.ai.status());
    expect(s).toMatchObject({ configured: false, reason: 'unavailable', keyless: true });
    await openCoach(page);
    await expect(co(page).locator('#unavail')).toBeVisible();
    await expect(co(page).locator('#unavailBtn')).toHaveText('Seite neu laden');
    await expect(co(page).locator('#unavailBtn')).toHaveAttribute('data-act', 'reload');
    /* keine Claude-Übergabe im Artifact-Ziel: kein Zusatzweg, Übergabe nicht verfügbar */
    await expect(co(page).locator('#unavailAlt')).toBeHidden();
    expect(await page.evaluate(async () => ({ avail: BL.handoff.available(), mode: await BL.handoff.mode() }))).toEqual({ avail: false, mode: 'none' });
    expect(errors).toEqual([]);
  });
});
