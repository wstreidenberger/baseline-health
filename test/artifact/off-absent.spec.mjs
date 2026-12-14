/* Open Food Facts (Paket B2): im Artifact-Ziel gibt es weder den Code noch den Eintrag noch einen Hinweis auf die Adresse. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openArtifact, go } from './helpers.mjs';

/* Build-Ordner wie in build.spec.mjs über BL_WWW (Standard www-artifact); index.html ist die Vorschauseite, artifact.html das Fragment */
const WWW = new URL('../../' + (process.env.BL_WWW || 'www-artifact') + '/', import.meta.url);
const HTML = fs.readFileSync(new URL('index.html', WWW), 'utf8');

test.describe('Artifact: Open Food Facts fehlt', () => {
  test('die gebaute Seite enthält keine Open-Food-Facts-Adresse und keinen Abfragecode', () => {
    expect(HTML).not.toMatch(/openfoodfacts/i);
    expect(HTML).not.toContain('BL.off');
    expect(HTML).not.toContain('bl.off.dev');
  });

  test('BL.off fehlt und das Plus-Blatt der Ernährung hat keinen Eintrag, auch nicht mit Testhaken', async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem('bl.off.dev', '1'); } catch (e) { /* egal */ } });
    const errors = await openArtifact(page);
    expect(await page.evaluate(() => typeof BL.off)).toBe('undefined');
    await go(page, 'ernaehrung');
    const ids = await page.evaluate(() => BL.ui.ext.list('ernaehrung:plus').map((e) => e.id));
    expect(ids).not.toContain('off-barcode');
    const txt = await page.evaluate(async () => {
      const c = document.createElement('div'); document.body.appendChild(c);
      await BL.ui.ext.render('ernaehrung:plus', c, { root: BL.nav.root('er') });
      const t = c.textContent; c.remove(); return t;
    });
    expect(txt).not.toContain('Open Food Facts');
    expect(errors).toEqual([]);
  });
});
