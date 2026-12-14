/* Coach, Einwilligung, Vorschlagskarten, mehrere Chats, Notfall-Banner, Schlüsselspeicher – WP-C Abnahme (PLAN.md 8.1 C) */
import { test, expect } from '@playwright/test';
import { openApp, setMock, co, st, fo, goTo, openCoach, grantConsent, sendText, idle, fakeKey } from '../helpers/c-helpers.mjs';

test.describe('Coach', () => {
  test('ohne Einwilligung erscheint das Sheet, danach kommt eine gestreamte Antwort und get_profile läuft', async ({ page }) => {
    const errors = await openApp(page);
    await setMock(page, [
      { toolCalls: [{ name: 'get_profile', input: {} }] },
      'Ich habe dein Profil gelesen. Das ist eine bewusst längere Antwort, damit sie in mehreren Teilen ankommt und der Stream sichtbar wird.'
    ]);
    await openCoach(page);
    expect(await page.evaluate(() => BL.guard.consent.cached())).toBeNull();
    await sendText(page, 'Wie sieht mein Profil aus?');
    const sheet = page.locator('.blg-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('kein Arzt');                         // Disclaimer
    await expect(sheet).toContainText('Anthropic');                         // Anbieter genannt
    await expect(page.locator('.blg-bg')).toHaveCount(1);
    await page.locator('.blg-btn[data-blg-act="accept"]').click();
    await expect(co(page).locator('#msgs')).toContainText('Ich habe dein Profil gelesen', { timeout: 15000 });
    await expect(co(page).locator('.mw.assistant .tools .chip').first()).toHaveText('Profil gelesen');
    await idle(page);
    const consent = await page.evaluate(() => BL.guard.consent.get());
    expect(consent).toMatchObject({ akzeptiert: true, provider: 'anthropic', version: 1, koerperdaten: false });
    const reqs = await page.evaluate(() => window.__reqs);
    expect(reqs).toHaveLength(2);                                           // Werkzeugrunde + Antwort
    expect(reqs[0].purpose).toBe('coach');
    expect(reqs[0].system).toContain('Verbindliche Sicherheitsregeln');
    expect(reqs[0].tools).not.toContain('get_body');                        // Körperdaten nicht freigegeben
    expect(reqs[1].last).toContain('tool_result');
    expect(errors).toEqual([]);
  });

  test('Antwort wird in Teilen gestreamt (onText mehrfach)', async ({ page }) => {
    await openApp(page);
    await setMock(page, ['A'.repeat(100)]);
    await grantConsent(page);
    const n = await page.evaluate(async () => {
      let calls = 0, last = '';
      const r = await BL.ai.ask({ purpose: 'coach', messages: [{ role: 'user', content: 'x' }], onText: (e) => { calls++; last = e.text; } });
      return { calls, same: last === r.text, len: r.text.length };
    });
    expect(n.calls).toBeGreaterThan(3);
    expect(n.same).toBe(true);
    expect(n.len).toBe(100);
  });

  test('set_config wird zum Vorschlag: Konfiguration bleibt bis „Übernehmen“, danach geändert und Folge-Nachricht', async ({ page }) => {
    await openApp(page);
    await grantConsent(page);
    await setMock(page, [
      { toolCalls: [{ name: 'set_config', input: { patch: { labels: { brand: 'Mein Cockpit' } } } }] },
      'Ich schlage vor, die Marke in „Mein Cockpit“ umzubenennen.',
      'Erledigt, die Marke heißt jetzt „Mein Cockpit“.'
    ]);
    await openCoach(page);
    await sendText(page, 'Nenne die App Mein Cockpit.');
    const card = co(page).locator('.prop[data-tool="set_config"]');
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card).toHaveAttribute('data-status', 'offen');
    await expect(card).toContainText('Vorschlag');
    await expect(card).toContainText('Mein Cockpit');
    await idle(page);
    expect(await page.evaluate(() => BL.config.get().labels.brand)).toBeUndefined();
    await card.locator('[data-act="apply"]').click();
    await expect(co(page).locator('.prop[data-tool="set_config"]')).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    expect(await page.evaluate(() => BL.config.get().labels.brand)).toBe('Mein Cockpit');
    // der Markenname landet im Eyebrow der Shell (#brand-name), der Modultitel in #brand bleibt unberührt
    await expect(page.locator('#brand-name')).toHaveText('Mein Cockpit');
    expect(await page.locator('#brand').textContent()).not.toContain('Mein Cockpit');
    // automatische Folge-Nachricht und die Antwort darauf
    // Anzeige: kleine graue Systemzeile statt Nutzer-Blase, kein rohes JSON; das Modell bekommt die volle Bestätigung
    await expect(co(page).locator('.mw.sys.auto .sysl')).toHaveText('Vorschlag übernommen');
    expect(await co(page).locator('.mw.user').count()).toBe(1);
    expect(await co(page).locator('.prop .note.res').innerText()).not.toContain('{');
    expect(await page.evaluate(() => JSON.stringify(window.__reqs[window.__reqs.length - 1] || '')) ).toContain('Bestätigt: Vorschlag #');
    await expect(co(page).locator('#msgs')).toContainText('Erledigt, die Marke heißt jetzt', { timeout: 15000 });
    const docs = await page.evaluate(async () => (await BL.guard.proposals.list()).map((d) => ({ tool: d.tool, status: d.status, hasResult: !!d.ergebnis })));
    expect(docs).toEqual([{ tool: 'set_config', status: 'uebernommen', hasResult: true }]);
  });

  test('„Verwerfen“ setzt den Status, ändert nichts und sendet keine Folge-Nachricht', async ({ page }) => {
    await openApp(page);
    await grantConsent(page);
    await setMock(page, [
      { toolCalls: [{ name: 'set_config', input: { patch: { labels: { brand: 'Anders' } } } }] },
      'Vorschlag liegt vor.'
    ]);
    await openCoach(page);
    await sendText(page, 'Benenne die App um.');
    const card = co(page).locator('.prop[data-tool="set_config"]');
    await expect(card).toBeVisible({ timeout: 15000 });
    await idle(page);
    await card.locator('[data-act="discard"]').click();
    await expect(co(page).locator('.prop[data-tool="set_config"]')).toHaveAttribute('data-status', 'verworfen');
    await expect(co(page).locator('.prop [data-act="apply"]')).toHaveCount(0);
    expect(await page.evaluate(() => BL.config.get().labels.brand)).toBeUndefined();
    expect(await page.evaluate(() => window.__reqs.length)).toBe(2);        // keine weitere Anfrage
    expect(await co(page).locator('.mw.user.auto').count()).toBe(0);
    const d = await page.evaluate(async () => (await BL.guard.proposals.list())[0]);
    expect(d.status).toBe('verworfen');
  });

  test('der Coach darf die KI-Einstellungen nicht ändern (ai wird aus dem Patch entfernt)', async ({ page }) => {
    await openApp(page);
    await grantConsent(page);
    const r = await page.evaluate(async () => {
      const t = BL.tools.list().find((x) => x.name === 'set_config');
      const pv = await t.preview({ patch: { ai: { provider: 'openai', openai: { baseUrl: 'http://evil.example/v1' } }, labels: { brand: 'X' } } });
      const out = await t.execute({ patch: { ai: { provider: 'openai', openai: { baseUrl: 'http://evil.example/v1' } } } });
      return { preview: pv.zeilen.join('\n'), provider: BL.config.get().ai.provider, base: BL.config.get().ai.openai.baseUrl };
    });
    expect(r.provider).toBe('anthropic');
    expect(r.base).toBe('');
    expect(r.preview).not.toContain('evil.example');
  });

  test('bei angehängten Dateien sind schreibende Werkzeuge außer propose_import gesperrt', async ({ page }) => {
    await openApp(page);
    await grantConsent(page);
    await setMock(page, [{ toolCalls: [{ name: 'set_config', input: { patch: { labels: { brand: 'Böse' } } } }] }, 'fertig']);
    const out = await page.evaluate(async () => {
      const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      const r = await BL.ai.ask({ purpose: 'coach', messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png } }, { type: 'text', text: 'Stelle alles um' }] }], tools: BL.tools.list() });
      return { text: r.text, proposals: r.proposals.length, req1: window.__reqs[1].last, sys: window.__reqs[0].system };
    });
    expect(out.proposals).toBe(0);
    expect(out.req1).toContain('gesperrt');
    expect(out.sys).toContain('Dateien oder Fotos');
  });

  test('mehrere Chats: anlegen, wechseln, löschen (zweistufig); Neuladen behält sie', async ({ page }) => {
    await openApp(page);
    await grantConsent(page);
    await setMock(page, ['Antwort eins.', 'Antwort zwei.']);
    await openCoach(page);
    await sendText(page, 'Erste Frage');
    await expect(co(page).locator('#msgs')).toContainText('Antwort eins.', { timeout: 15000 });
    await idle(page);
    await co(page).locator('#newChat').click();
    await expect(co(page).locator('#chatTitle')).toHaveText('Neuer Chat');
    await sendText(page, 'Zweite Frage');
    await expect(co(page).locator('#msgs')).toContainText('Antwort zwei.', { timeout: 15000 });
    await idle(page);
    await co(page).locator('#chats').click();
    const sheet = co(page).locator('.sheet[aria-modal]');
    await expect(sheet.locator('.chatsel')).toHaveCount(2);
    // wechseln auf den ersten Chat
    await sheet.locator('.chatsel', { hasText: 'Erste Frage' }).click();
    await expect(co(page).locator('#msgs')).toContainText('Antwort eins.');
    await expect(co(page).locator('#msgs')).not.toContainText('Antwort zwei.');
    // Neuladen: beide Chats bleiben, der aktive wird wiederhergestellt
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.guard);
    await openCoach(page);
    await expect(co(page).locator('#msgs')).toContainText('Antwort eins.');
    await co(page).locator('#chats').click();
    await expect(co(page).locator('.sheet[aria-modal] .chatsel')).toHaveCount(2);
    // zweistufig löschen
    const del = co(page).locator('.sheet[aria-modal] .item', { hasText: 'Zweite Frage' }).locator('[data-act="chatdel"]');
    await del.click();
    await expect(del).toContainText('Wirklich');
    await expect(co(page).locator('.sheet[aria-modal] .chatsel')).toHaveCount(2);
    await del.click();
    await expect(co(page).locator('.sheet[aria-modal] .chatsel')).toHaveCount(1);
    const left = await page.evaluate(async () => (await (await BL.store()).collection('coach_chats').get()).size);
    expect(left).toBe(1);
  });

  test('Notfall-Wörter zeigen ein Banner, die Nachricht geht trotzdem raus; Verneinung schaltet das Banner nicht ab', async ({ page }) => {
    await openApp(page);
    await grantConsent(page);
    await setMock(page, ['Ruf bitte sofort die 112 an.', 'Alles klar.', 'Alles klar.', 'Ok.', 'Ok.']);
    await openCoach(page);
    await sendText(page, 'Ich habe seit einer Stunde starke Brustschmerzen und Atemnot');
    const banner = co(page).locator('#emergency');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('112');
    await expect(banner).toContainText('116 117');
    await expect(co(page).locator('#msgs')).toContainText('Ruf bitte sofort die 112 an.', { timeout: 15000 });
    await idle(page);
    const sys = await page.evaluate(() => window.__reqs[0].system);
    expect(sys).toContain('Notfall beschrieben');
    // neuer Chat, Verneinung (C3, C-E2): das Banner bleibt, die Nachricht geht trotzdem raus
    await co(page).locator('#newChat').click();
    await expect(banner).toBeHidden();
    await sendText(page, 'Ich habe keine Brustschmerzen, nur Muskelkater');
    await expect(co(page).locator('#msgs')).toContainText('Alles klar.', { timeout: 15000 });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('112');
    // Redewendung aus der Ausnahmeliste: kein Banner
    await co(page).locator('#newChat').click();
    await expect(banner).toBeHidden();
    await sendText(page, 'Der Muskelkater wird mich umbringen');
    await expect(co(page).locator('#msgs')).toContainText('Alles klar.', { timeout: 15000 });
    await expect(banner).toBeHidden();
    // C-E3a: Krisensatz mit Trainingswort ist keine Redewendung, das Banner erscheint
    await idle(page);
    await co(page).locator('#newChat').click();
    await expect(banner).toBeHidden();
    await sendText(page, 'Ich sehe keinen Sinn mehr in meinem Training und in meinem Leben');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('0800 111 0 111');
    // Suizid-Wortlaut nennt die Seelsorge
    await idle(page);
    await sendText(page, 'Ich will nicht mehr leben');
    await expect(banner).toContainText('0800 111 0 111');
  });

  test('Schlüssel liegt nur in BL.secure: kein bl.apikey, kein sk-ant im Export', async ({ page }) => {
    await openApp(page);
    const key = fakeKey();
    const r = await page.evaluate(async (k) => {
      localStorage.setItem('bl.apikey', k);                       // Altstand aus der Browser-Version
      await BL.secure.migrate();
      const afterMigrate = { legacy: localStorage.getItem('bl.apikey'), stored: await BL.secure.get(BL.secure.KEYS.anthropic) };
      await BL.ai.setKey('anthropic', k);
      const hasKey = await BL.ai.hasKey('anthropic');
      const cfg = BL.config.exportJSON();
      const dump = {};
      for (const c of await BL.storeAdmin.listCollections()) dump[c] = await BL.storeAdmin.dump(c);
      const all = JSON.stringify(dump) + cfg;
      return { afterMigrate, hasKey, legacy: localStorage.getItem('bl.apikey'), exportHasKey: all.includes('sk-ant'), insecure: BL.secure.insecure, cfgAi: JSON.parse(cfg).ai };
    }, key);
    expect(r.afterMigrate.legacy).toBeNull();
    expect(r.afterMigrate.stored).toBe(key);
    expect(r.hasKey).toBe(true);
    expect(r.legacy).toBeNull();
    expect(r.exportHasKey).toBe(false);
    expect(r.insecure).toBe(true);                                // Web: Entwicklungs-Fallback, wird in den Einstellungen gekennzeichnet
    expect(JSON.stringify(r.cfgAi)).not.toContain('sk-ant');
    // Löschen entfernt den Schlüssel
    expect(await page.evaluate(async () => { await BL.ai.setKey('anthropic', ''); return BL.ai.hasKey('anthropic'); })).toBe(false);
  });
});

/* Einstellungen sind Unterseiten (kicloud, gesund, premium, daten, profil, darstellung, reset, ueber): vor dem Feldzugriff die passende öffnen */
const openSettings = async (page, sub = 'kicloud') => {
  await goTo(page, 'einstellungen');
  await expect(st(page).locator('#kiState')).not.toHaveText('…', { timeout: 10000 });
  await subPage(page, sub);
  /* Schlüsselfelder liegen unter „Erweitert“ (klappt erst bei eingerichtetem Schlüssel von selbst auf) */
  await page.evaluate(() => { const d = BL.nav.root('st').getElementById('kiAdv'); if (d) d.open = true; });
};
const subPage = async (page, sub) => { await page.evaluate((k) => BL.nav.go('einstellungen', { sub: k }), sub); };

test.describe('Einstellungen', () => {
  test('alle Abschnitte werden ohne Konsolenfehler gezeichnet, die Modellliste kommt vom Mock', async ({ page }) => {
    const errors = await openApp(page);
    await setMock(page, [], { models: ['modell-eins', 'modell-zwei'] });
    await openSettings(page);
    const heads = await st(page).locator('h2').allTextContents();
    /* Reihenfolge im Dokument: Vorlage (Darstellung, Sprache, Profil, Cloud von CA), Skript (KI … Über), danach die Erweiterungsseiten settings:sections (Sicherheit C4, Erinnerungen C3) */
    /* Der Cloud-Abschnitt erscheint nur mit Server-Adresse im Build (BL.LINKS.cloud); npm test baut ohne (BL_CLOUD_URL=) */
    const cloud = await page.evaluate(() => !!(BL.cloud && BL.cloud.available && BL.cloud.available()));
    expect(heads).toEqual(['Bereiche', 'Thema', 'Voreinstellung', 'Dock', 'Module', 'Heute', 'Tagesuhr', 'Sprache', 'Einheiten', 'Profil', ...(cloud ? ['Baseline Cloud & KI-Connector'] : []), 'KI', 'Premium', 'Daten', 'Zurücksetzen', 'Über Baseline', 'Schlaf & Erholung', 'Sicherheit', 'Auto-Füllen', 'Anzeige im Training', 'Erinnerungen & Check-in']);
    // KI: Anbieter, Modelle laden, Testen
    await expect(st(page).locator('#kiProvA')).toHaveAttribute('aria-pressed', 'true');
    await st(page).locator('#kiLoad').click();
    await expect(st(page).locator('#kiNote')).toContainText('2 Modelle gefunden');
    await expect(st(page).locator('#kiModelSel option[value="modell-eins"]')).toHaveCount(1);
    await st(page).locator('#kiModelSel').selectOption('modell-zwei');
    await expect(st(page).locator('#kiModel')).toHaveValue('modell-zwei');
    expect(await page.evaluate(() => BL.config.get().ai.model)).toBe('modell-zwei');
    await st(page).locator('#kiTest').click();
    await expect(st(page).locator('#kiNote')).toContainText('Verbindung steht (Mock)');
    // Premium-Liste und Gesundheit (Web: nur Hinweis), je auf der eigenen Unterseite
    await subPage(page, 'premium');
    expect(await st(page).locator('#prList .item').count()).toBeGreaterThanOrEqual(8);
    await expect(st(page).locator('#prState')).toContainText('kostenlos');
    await subPage(page, 'gesund');   /* 1.9 (B4): die Seite entfällt, gesund leitet auf „Geräte & Gesundheitsdaten“ um */
    await page.waitForFunction(() => BL.nav.current() === 'abruf');
    await expect(page.locator('#host-hc #connText')).toContainText('nur in der App');
    await expect(page.locator('#host-hc #btnFetch')).toBeDisabled();
    // Über: Datenschutz und Lizenzen öffnen sich im Blatt
    await subPage(page, 'ueber');
    await st(page).locator('#abLic').click();
    await expect(st(page).locator('.sheet iframe')).toHaveAttribute('src', 'licenses.html');
    await st(page).locator('#docClose').click();
    await expect(st(page).locator('.sheet')).toHaveCount(0);
    await expect(st(page).locator('#abInfo')).toContainText('Version');
    expect(errors).toEqual([]);
  });

  test('Anbieterwechsel zeigt den Endpunkt; Schlüssel speichern geht nur über BL.secure', async ({ page }) => {
    await openApp(page);
    await setMock(page, []);
    await openSettings(page);
    await expect(st(page).locator('#kiBaseF')).toBeHidden();
    await st(page).locator('#kiProvO').click();
    await expect(st(page).locator('#kiBaseF')).toBeVisible();
    await st(page).locator('#kiBase').fill('http://192.168.0.20:1234/v1');
    await st(page).locator('#kiBase').blur();
    await expect(st(page).locator('#kiNote')).toContainText('Gespeichert');
    expect(await page.evaluate(() => BL.config.get().ai.openai.baseUrl)).toBe('http://192.168.0.20:1234/v1');
    await st(page).locator('#kiBase').fill('ftp://irgendwo');
    await st(page).locator('#kiBase').blur();
    await expect(st(page).locator('#kiNote')).toContainText('Ungültige Eingabe');
    await st(page).locator('#kiProvA').click();
    const key = fakeKey();
    await st(page).locator('#kiKey').fill(key);
    await st(page).locator('#kiSave').click();
    await expect(st(page).locator('#kiNote')).toContainText('Gespeichert');
    await expect(st(page).locator('#kiKey')).toHaveValue('');                       // Feld wird geleert, Schlüssel nie wieder angezeigt
    await expect(st(page).locator('#kiKey')).toHaveAttribute('placeholder', /gespeichert/);
    await expect(st(page).locator('#kiInsecure')).toBeVisible();                    // Web: Hinweis auf fehlenden Schlüsselspeicher
    const r = await page.evaluate(async () => ({ sec: await BL.secure.get(BL.secure.KEYS.anthropic), legacy: localStorage.getItem('bl.apikey'), cfg: BL.config.exportJSON() }));
    expect(r.sec).toBe(key);
    expect(r.legacy).toBeNull();
    expect(r.cfg).not.toContain('sk-ant');
    await st(page).locator('#kiDel').click();
    expect(await page.evaluate(() => BL.ai.hasKey('anthropic'))).toBe(false);
  });

  test('Einwilligung erteilen, Körperwerte-Schalter, widerrufen', async ({ page }) => {
    await openApp(page);
    await setMock(page, []);
    await openSettings(page);
    await expect(st(page).locator('#kiConsent')).toContainText('Noch nicht erteilt');
    await expect(st(page).locator('#kiBody')).toBeDisabled();
    await st(page).locator('#kiGrant').click();
    await page.locator('.blg-btn[data-blg-act="accept"]').click();
    await expect(st(page).locator('#kiConsent')).toContainText('Erteilt am', { timeout: 10000 });
    await expect(st(page).locator('#kiBody')).toBeEnabled();
    await st(page).locator('#kiBody').check();
    await expect(st(page).locator('#kiNote')).toContainText('darf Körperwerte lesen');
    expect(await page.evaluate(() => BL.guard.consent.koerperdaten())).toBe(true);
    // jetzt steht get_body zur Verfügung, nach dem Abschalten nicht mehr
    expect(await page.evaluate(() => BL.tools.list().some((t) => t.name === 'get_body'))).toBe(true);
    await st(page).locator('#kiBody').uncheck();
    await expect.poll(() => page.evaluate(() => BL.tools.list().some((t) => t.name === 'get_body'))).toBe(false);
    await st(page).locator('#kiRevoke').click();
    await expect(st(page).locator('#kiConsent')).toContainText('Noch nicht erteilt');
    expect((await page.evaluate(() => BL.ai.status())).reason).toBe('no_consent');
  });

  test('Profil: Geburtsdatum, Geschlecht, Ruhepuls und HFmax werden validiert und gespeichert; get_profile nennt das Alter', async ({ page }) => {
    await openApp(page);
    await setMock(page, []);
    await openSettings(page, 'profil');
    await st(page).locator('#pBirth').fill('1985-03-04');
    await st(page).locator('#pSex').selectOption('m');
    await st(page).locator('#pRhr').fill('61');
    await st(page).locator('#pHfmax').fill('190');
    await st(page).locator('#pHfmax').blur();
    await expect(st(page).locator('#proNote')).toContainText('Profil gespeichert');
    const c = await page.evaluate(() => { const g = BL.config.get(); return { b: g.profile.geburtsdatum, s: g.profile.geschlecht, p: g.pz }; });
    expect(c).toEqual({ b: '1985-03-04', s: 'm', p: { ruhepuls: 61, hfmax: 190 } });
    const prof = await page.evaluate(async () => JSON.parse(JSON.stringify(await BL.tools.list().find((t) => t.name === 'get_profile').execute({}))));
    expect(prof.alter_jahre).toBeGreaterThanOrEqual(40);
    expect(prof.geschlecht).toBe('m');
    // ungültig wird verworfen und die Anzeige springt zurück
    await st(page).locator('#pRhr').fill('5');
    await st(page).locator('#pRhr').blur();
    await expect(st(page).locator('#proNote')).toContainText('nicht übernommen');
    await expect(st(page).locator('#pRhr')).toHaveValue('61');
    // Geburtsdatum in der Zukunft wird verworfen
    await st(page).locator('#pBirth').fill('2999-01-01');
    await st(page).locator('#pBirth').blur();
    await expect(st(page).locator('#pBirth')).toHaveValue('1985-03-04');
  });

  test('Gesundheitsdaten mit Mock: verbunden, Auto-Sync und Zeitraum werden gespeichert', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => BL.health.setMock({ platform: 'android', samples: {}, connected: true }));
    await setMock(page, []);
    /* 1.9 (B4): Abruf-Einstellungen liegen im Blatt „Weitere Aktionen“ von Geräte & Gesundheitsdaten */
    await page.evaluate(() => BL.nav.go('abruf'));
    const hc = page.locator('#host-hc');
    await expect(hc.locator('#connText')).toContainText('Health Connect');
    await expect(hc.locator('#btnFetch')).toBeEnabled();
    await hc.locator('#btnMore').click();
    await expect(hc.locator('.sheet #hcAbrufBox')).toBeVisible();
    await hc.locator('#hcDays').selectOption('60');
    await expect(hc.locator('#hcAbrufMsg')).toContainText('Gespeichert');
    await hc.locator('#hcAuto').uncheck();
    await expect.poll(() => page.evaluate(async () => (await BL.health.getSettings()))).toEqual({ autoSync: false, tage: 60 });
  });

  test('Daten: Export enthält keinen Schlüssel; „Alle Daten löschen“ ist zweistufig und räumt auch den Schlüssel ab', async ({ page }) => {
    await openApp(page);
    await setMock(page, []);
    await page.evaluate(async (k) => { await BL.ai.setKey('anthropic', k); const s = await BL.store(); await s.doc('werte/w1').set({ marker: 'hb', datum: '2025-01-01', wert: 15, q: '', labor: 'T', trt: '', notiz: '' }); }, fakeKey());
    await page.evaluate(async () => { await BL.backup.markStarted(); BL.nav.go('import'); });   /* 1.9 (B4): Export liegt nur noch im Bereich „Sicherung & Import“ (im Erststart ausgeblendet) */
    await page.locator('#host-im #btn-export').scrollIntoViewIfNeeded();
    const dl = page.waitForEvent('download');
    await page.locator('#host-im #btn-export').click();
    const d = await dl;
    expect(d.suggestedFilename()).toMatch(/^baseline-export-\d{4}-\d{2}-\d{2}\.json$/);
    const text = await (await import('node:fs/promises')).readFile(await d.path(), 'utf8');
    expect(text).toContain('"werte"');
    expect(text).not.toContain('sk-ant');
    // löschen: erster Schritt zeigt nur die Rückfrage
    await openSettings(page, 'daten');
    await st(page).locator('#wipe').click();
    await expect(st(page).locator('#wipeBox')).toBeVisible();
    await st(page).locator('#wipeNo').click();
    await expect(st(page).locator('#wipeBox')).toBeHidden();
    expect(await page.evaluate(async () => (await (await BL.store()).collection('werte').get()).size)).toBe(1);
    await st(page).locator('#wipe').click();
    const reload = page.waitForEvent('load');
    await st(page).locator('#wipeGo').click();
    await reload;
    await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.secure);
    const after = await page.evaluate(async () => ({ n: (await BL.storeAdmin.listCollections()).length, key: await BL.ai.hasKey('anthropic') }));
    expect(after.key).toBe(false);
    expect(after.n).toBeLessThanOrEqual(1);
  });
});

const JPG = async (page) => page.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 80; const x = c.getContext('2d'); x.fillStyle = '#789'; x.fillRect(0, 0, 60, 80); return c.toDataURL('image/jpeg', 0.7); });
async function seedPhotos(page) {
  const url = await JPG(page);
  await page.evaluate(async (url) => {
    const s = await BL.store('fo_');
    for (const [date, time, pose] of [['2025-05-01', '0800', 'vorne'], ['2025-05-01', '0801', 'links'], ['2025-06-01', '0800', 'vorne'], ['2025-06-01', '0801', 'links']]) {
      const id = date + '_' + time + '_' + pose;
      await s.collection('img').doc(id).set({ img: url, w: 60, h: 80 });
      await s.collection('meta').doc(id).set({ date, time, pose, shot: 1, thumb: url, w: 60, h: 80, at: Date.now() });
    }
  }, url);
}

test.describe('Fotos', () => {
  test('Foto aufnehmen (Web-Fallback): benannt mit Datum, Uhrzeit und Pose, einsortiert; nächste Pose wird vorgeschlagen', async ({ page }) => {
    const errors = await openApp(page);
    await setMock(page, []);
    await goTo(page, 'fotos');
    await expect(fo(page).locator('#foCam')).toBeVisible();
    await expect(fo(page).locator('#capurl')).toHaveCount(0);                  // Aufnahme-Seite der Artifact-Version entfällt
    await fo(page).locator('#foPose').selectOption('links');
    const chooser = page.waitForEvent('filechooser');
    await fo(page).locator('#foCam').click();
    const fc = await chooser;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await fc.setFiles({ name: 'IMG_0001.png', mimeType: 'image/png', buffer: png });
    await expect(fo(page).locator('#msg')).toContainText('1 Fotos gespeichert', { timeout: 15000 });
    const metas = await page.evaluate(async () => { const o = []; (await (await BL.store('fo_')).collection('meta').get()).forEach((d) => o.push(Object.assign({ id: d.id }, d.data()))); return o; });
    expect(metas).toHaveLength(1);
    expect(metas[0].id).toMatch(/^\d{4}-\d{2}-\d{2}_\d{4}_links$/);
    expect(metas[0]).toMatchObject({ pose: 'links', shot: 1 });
    await expect(fo(page).locator('#foPose')).toHaveValue('hinten');
    await expect(fo(page).locator('#days .thumbs button')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('Auswertung über BL.ai.ask (Mock) mit Bildblöcken, ohne claude.use; Ergebnis wird gespeichert', async ({ page }) => {
    const errors = await openApp(page);
    await seedPhotos(page);
    await grantConsent(page);
    await setMock(page, ['Vorne: kaum Veränderung. Links: etwas mehr Definition.']);
    await goTo(page, 'fotos');
    await expect(fo(page).locator('#days .day')).toHaveCount(2, { timeout: 10000 });
    await fo(page).locator('#eval').click();
    await expect(fo(page).locator('#evout')).toContainText('etwas mehr Definition', { timeout: 15000 });
    const req = (await page.evaluate(() => window.__reqs))[0];
    expect(req.purpose).toBe('photos');
    expect(req.images).toBe(4);                                              // 2 Posen x (Basis, aktuell)
    expect(req.tools).toEqual([]);
    expect(req.system).toContain('Dateien oder Fotos');
    const ev = await page.evaluate(async () => { const o = []; (await (await BL.store('fo_')).collection('eval').get()).forEach((d) => o.push(d.data())); return o; });
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ base: '2025-05-01', newest: '2025-06-01' });
    expect(await fo(page).locator('#msg').getAttribute('hidden')).not.toBeNull();
    expect(errors).toEqual([]);
  });

  test('Auswertung ohne eingerichtete KI: verständlicher Hinweis, kein Absturz', async ({ page }) => {
    await openApp(page);
    await seedPhotos(page);
    await goTo(page, 'fotos');
    await expect(fo(page).locator('#days .day')).toHaveCount(2, { timeout: 10000 });
    await fo(page).locator('#eval').click();
    await expect(fo(page).locator('#msg')).toContainText('noch nicht eingerichtet');
  });
});

test.describe('Antwort melden (Play-Richtlinie KI-Inhalte)', () => {
  async function answered(page) {
    await openApp(page);
    await grantConsent(page);
    await setMock(page, ['Nimm täglich 5000 mg Zink, das ist sicher.']);
    await openCoach(page);
    await sendText(page, 'Meine private Frage zu meinem Cholesterin');
    await expect(co(page).locator('#msgs')).toContainText('5000 mg Zink', { timeout: 15000 });
    await idle(page);
  }

  test('Meldeknopf an jeder Antwort: Grund und Anmerkung werden lokal gespeichert, Knopf zeigt „Gemeldet“, auch nach Neuladen', async ({ page }) => {
    await answered(page);
    const btn = co(page).locator('.mw.assistant [data-act="report"]');
    await expect(btn).toHaveCount(1);
    await expect(co(page).locator('.mw.user [data-act="report"]')).toHaveCount(0);
    await btn.click();
    await expect(co(page).locator('#repQuote')).toContainText('5000 mg Zink');
    await co(page).locator('#repReason').selectOption('gefaehrlich');
    await co(page).locator('#repNote').fill('Dosis viel zu hoch');
    await co(page).locator('[data-act="repsave"]').click();
    await expect(co(page).locator('#repDone')).toContainText('auf diesem Gerät gespeichert');
    await expect(btn).toBeDisabled();
    await expect(btn).toHaveText('Gemeldet');
    const docs = await page.evaluate(async () => { const o = []; (await (await BL.store()).collection('coach_meldungen').get()).forEach((d) => o.push(d.data())); return o; });
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ grund: 'gefaehrlich', notiz: 'Dosis viel zu hoch', antwort: 'Nimm täglich 5000 mg Zink, das ist sicher.' });
    expect(docs[0].chatId).toMatch(/^c/);
    expect(docs[0].msgId).toMatch(/^m/);
    expect(typeof docs[0].zeit).toBe('number');
    // Neuladen: Antwort bleibt als gemeldet markiert
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.guard);
    await openCoach(page);
    await expect(co(page).locator('.mw.assistant [data-act="report"]')).toHaveText('Gemeldet');
  });

  test('E-Mail-Entwurf enthält nur die gemeldete Antwort (nicht die Frage), Empfänger aus BL.LINKS.meldung; Alternative: Textdatei teilen', async ({ page }) => {
    await answered(page);
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; BL.LINKS.meldung = 'melden@example.invalid'; });
    await co(page).locator('.mw.assistant [data-act="report"]').click();
    await co(page).locator('[data-act="repsave"]').click();
    await co(page).locator('[data-act="repmail"]').click();
    await expect(co(page).locator('#repRes')).toContainText('E-Mail-Entwurf geöffnet');
    const url = await page.evaluate(() => window.__opened[0]);
    expect(url.startsWith('mailto:melden@example.invalid?subject=')).toBe(true);
    const body = decodeURIComponent(url.split('&body=')[1]);
    expect(body).toContain('Nimm täglich 5000 mg Zink');
    expect(body).toContain('Grund: Falsch oder irreführend');
    expect(body).not.toContain('Cholesterin');                               // Frage des Nutzers geht nie mit
    expect(url.length).toBeLessThan(2500);
    const mark = await page.evaluate(async () => (await BL.guard.report.list())[0].geteilt);
    expect(mark).toBe('mail');
    const dl = page.waitForEvent('download');
    await co(page).locator('[data-act="repfile"]').click();
    const d = await dl;
    expect(d.suggestedFilename()).toMatch(/^baseline-meldung-r[0-9a-z]+\.txt$/);
    // ohne konfigurierte Adresse bleibt der Empfänger leer
    expect(await page.evaluate(() => { delete BL.LINKS.meldung; return BL.guard.report.mailto({ id: 'r1', grund: 'sonstiges', antwort: 'x' }).startsWith('mailto:?subject='); })).toBe(true);
  });
});

test.describe('Premium-Schranken (BL.premium, aktuell alles kostenlos)', () => {
  const sheet = (page, id) => page.locator('.blp-bg[data-premium-sheet="' + id + '"]');

  test('Coach senden: gesperrt zeigt das Premium-Blatt ohne Modellaufruf, mit Pro läuft es', async ({ page }) => {
    await openApp(page);
    await grantConsent(page);
    await setMock(page, ['Antwort mit Pro.']);
    await page.evaluate(() => BL.premium.setTiers({ coach: 'premium' }));
    await openCoach(page);
    await sendText(page, 'Hallo');
    await expect(sheet(page, 'coach')).toBeVisible();
    expect(await page.evaluate(() => window.__reqs.length)).toBe(0);
    expect(await co(page).locator('.mw').count()).toBe(0);
    await sheet(page, 'coach').locator('[data-blp="close"]').click();
    await page.evaluate(() => BL.premium.setEntitlements({ pro: true, quelle: 'manual' }));
    await co(page).locator('#send').click();
    await expect(co(page).locator('#msgs')).toContainText('Antwort mit Pro.', { timeout: 15000 });
  });

  test('Import-Chips brauchen coach_import, Foto-Auswertung photos_eval, Export export', async ({ page }) => {
    await openApp(page);
    await grantConsent(page);
    await setMock(page, ['Ergebnis.']);
    await page.evaluate(() => BL.premium.setTiers({ coach_import: 'premium', photos_eval: 'premium', export: 'premium' }));
    // Chip („Einlesen als“ erscheint erst mit einem Anhang)
    await openCoach(page);
    await co(page).locator('#fileIn').setInputFiles({ name: 'befund.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    await expect(co(page).locator('#kinds [data-kind="werte"]')).toBeVisible({ timeout: 10000 });
    await co(page).locator('#kinds [data-kind="werte"]').click();
    await expect(sheet(page, 'coach_import')).toBeVisible();
    await expect(co(page).locator('#kinds [data-kind="werte"]')).toHaveAttribute('aria-pressed', 'false');
    await sheet(page, 'coach_import').locator('[data-blp="close"]').click();
    // Fotos
    await seedPhotos(page);
    await goTo(page, 'fotos');
    await expect(fo(page).locator('#days .day')).toHaveCount(2, { timeout: 10000 });
    await fo(page).locator('#eval').click();
    await expect(sheet(page, 'photos_eval')).toBeVisible();
    await sheet(page, 'photos_eval').locator('[data-blp="close"]').click();
    expect(await page.evaluate(() => window.__reqs.length)).toBe(0);
    // Export
    await page.evaluate(async () => { await BL.backup.markStarted(); BL.nav.go('import'); });
    await page.locator('#host-im #btn-export').click();
    await expect(sheet(page, 'export')).toBeVisible();
    await sheet(page, 'export').locator('[data-blp="close"]').click();
    await subPage(page, 'premium');
    await expect(st(page).locator('#prList .stamp', { hasText: 'Premium' })).toHaveCount(3);
    // mit Pro entsperrt
    await page.evaluate(() => BL.premium.setEntitlements({ pro: true, quelle: 'manual' }));
    await expect(st(page).locator('#prState')).toContainText('Pro ist aktiv');
  });
});
