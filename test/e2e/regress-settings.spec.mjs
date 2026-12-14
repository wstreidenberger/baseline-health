/* W6: Hilfetext und Platzhalter für den eigenen KI-Endpunkt. Im Heimnetz gilt der Gerätename (fritz.box, .local),
   reine IP-Adressen funktionieren in der Android-App nicht (Netzwerkkonfiguration erlaubt http nur zu Namen).
   Es wird nur angezeigt, nichts abgelehnt: die Sicherheitskonfiguration bleibt unverändert. */
import { test, expect } from '@playwright/test';
import { openApp, setMock, goTo, st } from '../helpers/c-helpers.mjs';

const openSettings = async (page) => {
  await goTo(page, 'einstellungen');
  await expect(st(page).locator('#kiState')).not.toHaveText('…', { timeout: 10000 });
  await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'kicloud' }));   // Einstellungen sind Unterseiten
  await page.evaluate(() => { BL.nav.root('st').getElementById('kiAdv').open = true; });   // Schlüsselfelder liegen unter „Erweitert“
  await st(page).locator('#kiProvO').click();
  await expect(st(page).locator('#kiBaseF')).toBeVisible();
};

test.describe('Eigener KI-Endpunkt: Adresse (W6)', () => {
  test('Platzhalter und Hilfetext nennen Gerätenamen, CORS und den Ausschluss reiner IP-Adressen', async ({ page }) => {
    const errors = await openApp(page);
    await setMock(page, []);
    await openSettings(page);
    const ph = await st(page).locator('#kiBase').getAttribute('placeholder');
    expect(ph).toBe('http://mein-pc.fritz.box:1234/v1');
    const help = (await st(page).locator('#kiBaseHelp').textContent()) || '';
    expect(help).toContain('http://mein-pc.fritz.box:1234/v1');
    expect(help).toContain('http://mein-pc.local:1234/v1');
    expect(help).toContain('CORS');
    expect(help).toContain('LM Studio');
    expect(help).toMatch(/Reine IP-Adressen[\s\S]*funktionieren in der Android-App nicht/);
    expect(help).not.toMatch(/\bTODO\b/);
    expect(errors).toEqual([]);
  });

  test('http mit reiner IP-Adresse zeigt den Hinweis, Gerätenamen und https nicht; Speichern bleibt möglich', async ({ page }) => {
    await openApp(page);
    await setMock(page, []);
    await openSettings(page);
    const hint = st(page).locator('#kiBaseHint');
    await expect(hint).toBeHidden();
    // Tippen aktualisiert den Hinweis sofort (ohne zu verlassen des Felds)
    await st(page).locator('#kiBase').fill('http://192.168.0.20:1234/v1');
    await expect(hint).toBeVisible();
    await expect(hint).toContainText('reine IP-Adresse');
    await expect(hint).toContainText('fritz.box');
    // Gerätename im Heimnetz: kein Hinweis
    for (const ok of ['http://mein-pc.fritz.box:1234/v1', 'http://mein-pc.local:1234/v1', 'http://pc.lan:11434/v1', 'https://192.168.0.20:1234/v1', 'http://localhost:1234/v1']) {
      await st(page).locator('#kiBase').fill(ok);
      await expect(hint, ok).toBeHidden();
    }
    // andere Namen über http: eigener Hinweis auf https bzw. die erlaubten Endungen
    await st(page).locator('#kiBase').fill('http://mein-server.example.org/v1');
    await expect(hint).toBeVisible();
    await expect(hint).toContainText('.fritz.box');
    // IPv6-Literal zählt als reine Adresse
    await st(page).locator('#kiBase').fill('http://[fd00::20]:1234/v1');
    await expect(hint).toContainText('reine IP-Adresse');
    // Speichern wird nicht blockiert (nur Anzeige): die Konfiguration übernimmt die Adresse unverändert
    await st(page).locator('#kiBase').fill('http://192.168.0.20:1234/v1');
    await st(page).locator('#kiBase').blur();
    await expect(st(page).locator('#kiNote')).toContainText('Gespeichert');
    expect(await page.evaluate(() => BL.config.get().ai.openai.baseUrl)).toBe('http://192.168.0.20:1234/v1');
    await expect(hint).toBeVisible();
    // Nach dem Neuzeichnen (Anbieterwechsel zurück) bleibt der Hinweis für Anthropic verborgen
    await st(page).locator('#kiProvA').click();
    await expect(hint).toBeHidden();
  });

  test('Netzwerkkonfiguration der App bleibt unverändert (nur diese Namen dürfen Klartext)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const url = await import('node:url');
    const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..', '..');
    const xml = fs.readFileSync(path.join(root, 'android/app/src/main/res/xml/network_security_config.xml'), 'utf8');
    const domains = [...xml.matchAll(/<domain[^>]*>([^<]+)<\/domain>/g)].map((m) => m[1]).sort();
    expect(domains).toEqual(['10.0.2.2', '127.0.0.1', 'fritz.box', 'home.arpa', 'lan', 'local', 'localhost']);
    expect(xml).toMatch(/<base-config cleartextTrafficPermitted="false">/);
  });
});
