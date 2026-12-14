/* Artifact-Ziel: Stufen-Auto. Antworten und Stufen liegen in der db-Capability (plan.stufen übersteht das Neuladen), der Coach per Text über sample
   (Werkzeug steht in der Liste), Fotos gehen ohne limits().images nicht an sample. Kein Netzwerk: window.claude ist simuliert. */
import { test, expect } from '@playwright/test';
import { openArtifact, go, co, openCoach, sendText, idle, grantConsent, dump } from './helpers.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const calls = (page) => page.evaluate(() => window.__sampleCalls);
const planDb = async (page) => { const c = await dump(page, 'config'); const d = c.plan; return d && (d.data || d); };

test.describe('Artifact: Gerätestufen automatisch', () => {
  test('plan.stufen und Stufen im Katalog bleiben über ein Neuladen erhalten (db-Capability)', async ({ page }) => {
    const errors = await openArtifact(page);
    await go(page, 'training');
    const ok = await page.evaluate(async () => BL.tl.stufenSetzen([{ namen: ['Beinstrecker'], stufen: { stack: [5, 10, 15, 22.5, 30] } }], 'hand'));
    expect(ok).toBe(true);
    /* Fragen ausschalten über das Blatt (das Modul bleibt der eine Schreiber des Plans) */
    await page.evaluate(() => BL.emit('tl:stufen'));
    await page.locator('.stf-sheet [data-stffragen]').last().uncheck();
    await page.waitForTimeout(1500);
    await page.reload(); await page.waitForFunction(() => window.BL && window.BL.ready); await page.evaluate(() => BL.ready);
    const p = await page.evaluate(async () => { const s = await BL.store(''); return (await s.doc('config/plan').get()).data(); });
    expect(p.catalog.Beinstrecker.stack).toEqual([5, 10, 15, 22.5, 30]);
    expect(p.catalog.Beinstrecker.stufenQ).toBe('hand');
    expect(p.stufen.fragen).toBe(false);
    expect(errors).toEqual([]);
  });

  test('Coach per Text über sample: propose_geraetestufen steht in der Werkzeugliste, der Aufruf legt eine Karte an und ändert noch nichts', async ({ page }) => {
    const errors = await openArtifact(page);
    await grantConsent(page);
    await page.evaluate(() => { window.__sampleScript = [{ tool: 'propose_geraetestufen', input: { geraete: [{ uebungen: ['Pulldown breit'], stufen: [5, 10, 15, 20, 25, 30] }] } }, 'Vorschlag liegt vor.']; });
    await openCoach(page);
    await sendText(page, 'Pulldown hat Stufen 5 10 15 20 25 30.');
    await expect(co(page).locator('#msgs')).toContainText('Vorschlag liegt vor.', { timeout: 15000 });
    await idle(page);
    const c = await calls(page);
    expect(c[0].tools).toContain('propose_geraetestufen');
    expect(c[0].images).toBe(0);
    const r = await page.evaluate(() => window.__sampleToolResults);
    expect(r[0].error, JSON.stringify(r[0])).toBeUndefined();
    expect((await planDb(page)).catalog['Pulldown breit'].stack).toBeUndefined();
    expect(await page.evaluate(async () => (await BL.guard.proposals.list()).filter((d) => d.tool === 'propose_geraetestufen').length)).toBe(1);
    expect(errors).toEqual([]);
  });

  test('Foto ohne limits().images: wird beim Anhängen abgewiesen, kein Aufruf an sample', async ({ page }) => {
    const errors = await openArtifact(page, { images: false });
    await grantConsent(page);
    await openCoach(page);
    await co(page).locator('#fileIn').setInputFiles({ name: 'geraet.png', mimeType: 'image/png', buffer: PNG });
    await expect(co(page).locator('#hint')).toContainText('Bilder können in dieser Ansicht nicht an Claude gesendet werden');
    expect((await calls(page)).length).toBe(0);
    expect(errors).toEqual([]);
  });
});
