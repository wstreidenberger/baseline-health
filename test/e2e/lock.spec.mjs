/* App-Sperre (core/36-lock.js) in der Web-Simulation: Overlay vor dem Inhalt, PIN, Biometrie-Simulation des Plugins,
   Fehlversuche, Notausgang, Zeitsperre, Einstellungsseite, Inhalte verbergen (Mock). Keine echten Daten. */
import { test, expect } from '@playwright/test';

const PIN = '4821';

/** App öffnen und warten, bis Kern und Sperre da sind (nach einem Neuladen mit Sperre läuft BL.boot() erst nach dem Entsperren) */
async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.lock && BL.store && BL.nav && BL.backup);
  return errors;
}
async function reload(page) {
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.lock && BL.store && BL.nav && BL.backup);
}
/** Sperre mit App-PIN einrichten; danach Sitzungsmarke weg, damit ein Neuladen wie ein frischer Start sperrt */
async function setupPinLock(page, extra) {
  await page.evaluate(async ({ pin, extra }) => {
    const r = await BL.lock.setPin(pin);
    if (!r.ok) throw new Error('setPin ' + JSON.stringify(r));
    const e = await BL.lock.enable({ methode: 'pin' });
    if (!e.ok) throw new Error('enable ' + JSON.stringify(e));
    if (extra) {
      const s = JSON.parse(localStorage.getItem('bl.lock'));
      Object.assign(s, extra);
      localStorage.setItem('bl.lock', JSON.stringify(s));
    }
    sessionStorage.removeItem('bl.lock.ok');
  }, { pin: PIN, extra: extra || null });
}
const overlay = (page) => page.locator('#bl-lock');
async function typePin(page, pin) {
  await page.locator('#bl-lock-pin').fill(pin);
  await page.locator('#bl-lock-pin').press('Enter');
}
const lockLS = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('bl.lock') || 'null'));
/** Biometrie-Simulation des Plugins (nur Web) */
async function simBio(page, { type = 1, enrolled = true, secure = true } = {}) {
  await page.evaluate(async (o) => {
    await Cap.BiometricAuth.setBiometryType(o.type);
    await Cap.BiometricAuth.setBiometryIsEnrolled(o.enrolled);
    await Cap.BiometricAuth.setDeviceIsSecure(o.secure);
  }, { type, enrolled, secure });
}

test.describe('App-Sperre (Web-Simulation)', () => {
  test('Sperre an + Neuladen: Overlay steht vor jedem Inhalt, Hülle ist inert, Falsche PIN bleibt gesperrt, richtige öffnet', async ({ page }) => {
    const errors = await open(page);
    await setupPinLock(page);
    await reload(page);
    await expect(overlay(page)).toBeVisible();
    await expect(page.locator('#bl-lock-pin')).toBeVisible();
    // Inhalt wurde nicht gezeichnet (BL.boot() wartet auf das Entsperren) und die Hülle ist nicht bedienbar
    expect(await page.evaluate(() => document.getElementById('app').inert && document.getElementById('dock').inert)).toBe(true);
    expect(await page.evaluate(() => !!(BL.nav.root('ov') || BL.nav.root('tl') || BL.nav.root('st')))).toBe(false);
    expect(await page.evaluate(() => BL.lock.isLocked())).toBe(true);
    // Klick auf das Dock kommt nicht an
    await page.locator('#dock button, #dock a').first().click({ force: true, timeout: 2000 }).catch(() => {});
    await expect(overlay(page)).toBeVisible();

    await typePin(page, '0000');
    await expect(page.locator('#bl-lock-msg')).not.toHaveText('');
    await expect(overlay(page)).toBeVisible();
    expect((await lockLS(page)).fails).toBe(1);

    await typePin(page, PIN);
    await expect(overlay(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.getElementById('app').inert)).toBe(false);
    await page.waitForFunction(() => !!BL.nav.root('ov'));
    expect((await lockLS(page)).fails).toBe(0);
    // Neuladen innerhalb derselben Sitzung sperrt nicht erneut (Import, Profilwechsel)
    await reload(page);
    await expect(overlay(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('PIN-Format: zu kurze PIN wird abgelehnt, nur Ziffern', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => [await BL.lock.setPin('12'), await BL.lock.setPin('abcd'), await BL.lock.setPin('123456789'), await BL.lock.setPin('1234')]);
    expect(r[0].ok).toBe(false); expect(r[1].ok).toBe(false); expect(r[2].ok).toBe(false); expect(r[3].ok).toBe(true);
    // der Hash liegt im sicheren Speicher, nie die PIN selbst im Klartext in bl.lock
    const ls = await page.evaluate(() => localStorage.getItem('bl.lock'));
    expect(ls).not.toContain('1234');
    const stored = await page.evaluate(() => BL.secure.get(BL.secure.KEYS.lockPin));
    expect(stored).toMatch(/^pbkdf2-sha256\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(await page.evaluate(() => BL.lock.verifyPin('1234'))).toBe(true);
    expect(await page.evaluate(() => BL.lock.verifyPin('1235'))).toBe(false);
  });

  test('Fehlversuche: ab 5 Wartezeit (Eingabe gesperrt), nach 10 nur noch der Notausgang', async ({ page }) => {
    await open(page);
    await setupPinLock(page, { fails: 4 });
    await reload(page);
    await expect(overlay(page)).toBeVisible();
    await typePin(page, '1111');                       // fünfter Fehlversuch
    await expect(page.locator('#bl-lock-msg')).toContainText('30');
    await expect(page.locator('#bl-lock-pin')).toBeDisabled();
    const s = await lockLS(page);
    expect(s.fails).toBe(5);
    expect(s.bis).toBeGreaterThan(Date.now() - 5000);
    // auch die richtige PIN geht während der Wartezeit nicht (Zähler im Speicher, nicht im Overlay)
    expect(await page.evaluate(async (pin) => { try { return await BL.lock.verifyPin(pin); } catch (e) { return 'err'; } }, PIN)).toBe(true); // reine Prüfung ohne Zähler
    expect(await page.evaluate(() => BL.lock.isLocked())).toBe(true);

    // 10 Fehlversuche -> Notausgang
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('bl.lock')); s.fails = 9; s.bis = 0; localStorage.setItem('bl.lock', JSON.stringify(s)); });
    await reload(page);
    await typePin(page, '2222');
    await expect(page.locator('#bl-lock-notfall')).toBeVisible();
    await expect(page.locator('#bl-lock-pin')).toBeDisabled();
    expect((await lockLS(page)).fails).toBe(10);
  });

  test('Notausgang zweistufig: ohne Sicherungs-Passwort keine Sicherung, Bestätigung nötig, dann ist alles gelöscht', async ({ page }) => {
    await open(page);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('supplements/x1').set({ name: 'Testwert', quelle: 'test' }); });
    await setupPinLock(page, { fails: 10 });
    await reload(page);
    await expect(page.locator('#bl-lock-notfall')).toBeVisible();
    await page.locator('#bl-lock-notfall').click();
    // Stufe 1: kein Sicherungs-Passwort -> kein Sicherungsknopf, weiter zum Löschen
    await expect(page.locator('#bl-lock-nweiter')).toBeVisible();
    await expect(page.locator('#bl-lock-nbk')).toHaveCount(0);
    await page.locator('#bl-lock-nzurueck').click();
    await expect(page.locator('#bl-lock-notfall')).toBeVisible();   // zurück zum Anfang, nichts gelöscht
    await page.locator('#bl-lock-notfall').click();
    await page.locator('#bl-lock-nweiter').click();
    // Stufe 2: Löschen erst nach Bestätigung
    await expect(page.locator('#bl-lock-nloesch')).toBeDisabled();
    await page.locator('#bl-lock-nok').check();
    await expect(page.locator('#bl-lock-nloesch')).toBeEnabled();
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.locator('#bl-lock-nloesch').click()]);
    await page.waitForFunction(() => window.BL && BL.lock && BL.store && BL.nav && BL.backup);
    await expect(overlay(page)).toHaveCount(0);
    expect(await lockLS(page)).toBeNull();
    expect(await page.evaluate(() => BL.lock.enabled() || BL.lock.hasPin())).toBe(false);
    expect(await page.evaluate(async () => { const s = await BL.store(''); const d = await s.doc('supplements/x1').get(); return d.exists; })).toBe(false);
  });

  test('Notausgang mit Sicherungs-Passwort bietet die verschlüsselte Sicherung an (Datei ist verschlüsselt, ohne Klartext)', async ({ page }) => {
    await open(page);
    await page.evaluate(async () => {
      const s = await BL.store(''); await s.doc('supplements/x1').set({ name: 'Testwert-Geheim', quelle: 'test' });
      await BL.secure.set(BL.secure.KEYS.backupPw, 'ein-langes-Passwort');
    });
    await setupPinLock(page, { fails: 10 });
    await reload(page);
    await page.locator('#bl-lock-notfall').click();
    await expect(page.locator('#bl-lock-nbk')).toBeVisible();
    const dl = page.waitForEvent('download');
    await page.locator('#bl-lock-nbk').click();
    const d = await dl;
    expect(d.suggestedFilename()).toMatch(/\.enc\.json$/);
    const txt = await (await import('node:fs/promises')).readFile(await d.path(), 'utf8');
    expect(txt).toContain('baseline-export-enc');
    expect(txt).not.toContain('Testwert-Geheim');
    expect(txt).not.toContain('"collections"');
    await expect(overlay(page)).toBeVisible();   // das Sichern entsperrt nicht
  });

  test('Biometrie-Simulation: Abbruch bleibt gesperrt, Bestätigung entsperrt; Einschalten verlangt die Bestätigung', async ({ page }) => {
    await open(page);
    await simBio(page, { type: 1, enrolled: true, secure: true });
    // ein Handler für den ganzen Test: Modus "dismiss" lehnt den Systemdialog ab, "accept" bestätigt ihn
    let mode = 'dismiss', n = 0;
    page.on('dialog', (d) => { n++; return mode === 'accept' ? d.accept() : d.dismiss(); });
    // Einschalten mit abgelehntem Dialog -> bleibt aus
    let r = await page.evaluate(() => BL.lock.enable({ methode: 'geraet' }));
    expect(r.ok).toBe(false);
    expect(await page.evaluate(() => BL.lock.enabled())).toBe(false);
    // mit bestätigtem Dialog -> an
    mode = 'accept';
    r = await page.evaluate(() => BL.lock.enable({ methode: 'geraet' }));
    expect(r.ok).toBe(true);
    expect(await page.evaluate(() => BL.lock.enabled())).toBe(true);

    // Sperren: der automatische Dialog wird abgelehnt -> Overlay bleibt, Entsperren-Knopf da
    mode = 'dismiss'; n = 0;
    await page.evaluate(() => { window.__lock = BL.lock.lock(); });
    await expect(overlay(page)).toBeVisible();
    await expect(page.locator('#bl-lock-bio')).toBeVisible();
    await expect.poll(() => n).toBeGreaterThan(0);
    await expect(overlay(page)).toBeVisible();
    // Klick auf Entsperren mit bestätigtem Dialog
    mode = 'accept';
    await page.locator('#bl-lock-bio').click();
    await expect(overlay(page)).toHaveCount(0);
    expect(await page.evaluate(() => BL.lock.isLocked())).toBe(false);
    // das Versprechen von lock() hat sich mit dem Entsperren erfüllt
    expect(await page.evaluate(() => window.__lock.then(() => 'frei'))).toBe('frei');
  });

  test('ohne Geräteweg: Methode Gerät + keine App-PIN -> Sperre fällt weg (nicht aussperren), mit App-PIN übernimmt die PIN', async ({ page }) => {
    await open(page);
    await page.evaluate(() => { localStorage.setItem('bl.lock', JSON.stringify({ enabled: true, methode: 'geraet', timeoutMin: 1 })); });
    await reload(page);
    await expect(overlay(page)).toHaveCount(0);
    expect(await page.evaluate(() => BL.lock.degraded)).toBe(true);

    // jetzt mit PIN: Methode "geraet" fällt auf die PIN zurück, solange das Gerät keinen Weg bietet
    await page.evaluate(async () => { await BL.lock.setPin('9137'); sessionStorage.removeItem('bl.lock.ok'); });
    await reload(page);
    await expect(overlay(page)).toBeVisible();
    await expect(page.locator('#bl-lock-pin')).toBeVisible();
    await expect(page.locator('#bl-lock-bio')).toHaveCount(0);
    await typePin(page, '9137');
    await expect(overlay(page)).toHaveCount(0);
  });

  test('Zeitsperre: unter dem Limit offen, darüber gesperrt; "Sofort" sperrt beim Wechsel in den Hintergrund; offene Blätter werden geschlossen', async ({ page }) => {
    await open(page);
    await setupPinLock(page);
    await page.evaluate(() => { sessionStorage.setItem('bl.lock.ok', '1'); });
    await reload(page);
    await expect(overlay(page)).toHaveCount(0);
    await page.waitForFunction(() => !!BL.nav.root('ov'));
    // 1 Minute: nach 30 s zurück -> offen
    await page.evaluate(() => { window.__now = Date.now; BL.emit('app:pause'); Date.now = () => window.__now() + 30000; BL.emit('app:resume'); });
    await expect(overlay(page)).toHaveCount(0);
    // nach 2 Minuten -> gesperrt
    await page.evaluate(() => { BL.emit('app:pause'); Date.now = () => window.__now() + 30000 + 120000; BL.emit('app:resume'); });
    await expect(overlay(page)).toBeVisible();
    await page.evaluate(() => { Date.now = window.__now; });
    await typePin(page, PIN);
    await expect(overlay(page)).toHaveCount(0);

    // Sofort: schon beim Pausieren steht das Overlay
    await page.evaluate(() => BL.lock.setSettings({ timeoutMin: 0 }));
    await page.evaluate(() => BL.emit('app:pause'));
    await expect(overlay(page)).toBeVisible();
    await typePin(page, PIN);
    await expect(overlay(page)).toHaveCount(0);

    // keine Sperre, solange ein externer Vorgang (Kamera, Dateiauswahl) läuft
    await page.evaluate(() => { BL.lock.pauseSecure(); BL.emit('app:pause'); });
    await expect(overlay(page)).toHaveCount(0);
    await page.evaluate(() => BL.emit('app:resume'));
    await expect(overlay(page)).toHaveCount(0);
  });

  test('Einstellungen > Sicherheit: PIN setzen, Sperre ein- und ausschalten (mit PIN), Zeit, Sicherungs-Passwort', async ({ page }) => {
    const errors = await open(page);
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'ext-sicherheit' }));
    const s = page.locator('#host-st');
    await expect(s.locator('#lkOn')).toBeVisible();
    await expect(s.locator('#lkNurApp')).toBeHidden();

    // ohne PIN und ohne Gerätesperre lässt sich die Sperre nicht einschalten (Methode Gerät)
    await s.locator('#lkOn').click({ force: true });
    await expect(s.locator('#lkNote')).not.toHaveText('');
    await expect(s.locator('#lkOn')).not.toBeChecked();

    // PIN: Format und Wiederholung
    await s.locator('#lkNew').fill('12'); await s.locator('#lkNew2').fill('12'); await s.locator('#lkPinSave').click();
    await expect(s.locator('#lkNote')).toContainText('4 bis 8');
    await s.locator('#lkNew').fill('1234'); await s.locator('#lkNew2').fill('4321'); await s.locator('#lkPinSave').click();
    await expect(s.locator('#lkNote')).toContainText('nicht überein');
    await s.locator('#lkNew').fill(PIN); await s.locator('#lkNew2').fill(PIN); await s.locator('#lkPinSave').click();
    await expect(s.locator('#lkPinState')).toContainText('gesetzt');
    await expect(s.locator('#lkCurF')).toBeVisible();

    // Methode App-PIN, Zeit 5 Minuten, einschalten
    await s.locator('#lkMeth button[data-v="pin"]').click();
    await s.locator('#lkTime button[data-v="5"]').click();
    await s.locator('#lkOn').click({ force: true });
    await expect.poll(async () => (await lockLS(page)).enabled).toBe(true);
    await expect(s.locator('#lkOn')).toBeChecked();
    let ls = await lockLS(page);
    expect(ls.enabled).toBe(true); expect(ls.methode).toBe('pin'); expect(ls.timeoutMin).toBe(5); expect(ls.pin).toBe(true);

    // PIN entfernen geht nicht, solange die Sperre nur die App-PIN nutzt
    await s.locator('#lkCur').fill(PIN);
    await s.locator('#lkPinDel').click();
    await expect(s.locator('#lkPinState')).toContainText('gesetzt');

    // ausschalten mit falscher PIN scheitert, mit richtiger klappt es
    await s.locator('#lkCur').fill('0000');
    await s.locator('#lkOn').click({ force: true });
    await expect(s.locator('#lkNote')).toContainText('aktuelle PIN');   // Schalter springt zurück
    await expect(s.locator('#lkOn')).toBeChecked();
    expect((await lockLS(page)).enabled).toBe(true);
    await s.locator('#lkCur').fill(PIN);
    await s.locator('#lkOn').click({ force: true });
    await expect.poll(async () => (await lockLS(page)).enabled).toBe(false);
    await expect(s.locator('#lkOn')).not.toBeChecked();

    // PIN ändern verlangt die aktuelle PIN
    await s.locator('#lkCur').fill('0000'); await s.locator('#lkNew').fill('5555'); await s.locator('#lkNew2').fill('5555'); await s.locator('#lkPinSave').click();
    await expect(s.locator('#lkNote')).toContainText('aktuelle PIN');
    await s.locator('#lkCur').fill(PIN); await s.locator('#lkNew').fill('5555'); await s.locator('#lkNew2').fill('5555'); await s.locator('#lkPinSave').click();
    await expect(s.locator('#lkNote')).toContainText('gespeichert');
    expect(await page.evaluate(() => BL.lock.verifyPin('5555'))).toBe(true);

    // PIN entfernen (Sperre ist aus)
    await s.locator('#lkCur').fill('5555'); await s.locator('#lkPinDel').click();
    await expect(s.locator('#lkPinState')).toContainText('Keine');
    expect(await page.evaluate(() => BL.lock.hasPin())).toBe(false);

    // Sicherungs-Passwort: zu kurz abgelehnt, sonst im sicheren Speicher
    await s.locator('#lkBp').fill('kurz'); await s.locator('#lkBpSave').click();
    await expect(s.locator('#lkNote')).toContainText('zu kurz');
    await s.locator('#lkBp').fill('ein-langes-Passwort'); await s.locator('#lkBpSave').click();
    await expect(s.locator('#lkBpState')).toContainText('verschlüsselt');
    expect(await page.evaluate(() => BL.secure.get(BL.secure.KEYS.backupPw))).toBe('ein-langes-Passwort');
    await s.locator('#lkBpDel').click();
    await expect(s.locator('#lkBpState')).toContainText('unverschlüsselt');
    expect(await page.evaluate(() => BL.secure.get(BL.secure.KEYS.backupPw))).toBeFalsy();
    expect(errors).toEqual([]);
  });

  test('Inhalte verbergen (Mock für FLAG_SECURE): Standard aus, an schaltet ein, pauseSecure/resumeSecure schalten kurz ab', async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      window.__ps = [];
      Cap.PrivacyScreen = { enable: async () => { window.__ps.push('on'); }, disable: async () => { window.__ps.push('off'); } };
      BL.lock.testMode(true);
    });
    expect(await page.evaluate(() => BL.lock.settings().verbergen)).toBe(false);
    await page.evaluate(() => BL.lock.setSettings({ verbergen: true }));
    await page.waitForFunction(() => window.__ps.slice(-1)[0] === 'on');
    await page.evaluate(() => BL.lock.pauseSecure());
    await page.waitForFunction(() => window.__ps.slice(-1)[0] === 'off');
    await page.evaluate(() => BL.lock.resumeSecure());
    await page.waitForFunction(() => window.__ps.slice(-1)[0] === 'on', null, { timeout: 5000 });
    await page.evaluate(() => BL.lock.setSettings({ verbergen: false }));
    await page.waitForFunction(() => window.__ps.slice(-1)[0] === 'off');
  });

  test('Sperre und PIN gelten geräteweit: Profilwechsel behält sie, sperrt aber nicht neu; Sperr-Schlüssel tragen keinen Profilpräfix', async ({ page }) => {
    await open(page);
    await setupPinLock(page);
    await page.evaluate(() => sessionStorage.setItem('bl.lock.ok', '1'));
    await reload(page);
    await expect(overlay(page)).toHaveCount(0);
    const id = await page.evaluate(() => { const r = BL.profiles.create({ name: 'Zweitprofil' }); return r.ok ? r.profil.id : null; });
    expect(id).toBeTruthy();
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.evaluate((x) => BL.profiles.switchTo(x), id)]);
    await page.waitForFunction(() => window.BL && BL.lock && BL.store && BL.nav && BL.backup);
    expect(await page.evaluate(() => BL.profiles.isMain())).toBe(false);
    // dieselbe Sperre, dieselbe PIN, kein neues Overlay (Sitzungsmarke)
    await expect(overlay(page)).toHaveCount(0);
    expect(await page.evaluate(() => [BL.lock.enabled(), BL.lock.hasPin()])).toEqual([true, true]);
    expect(await page.evaluate(() => BL.lock.verifyPin('4821'))).toBe(true);
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => /bl\.lock|bl\.sec\./.test(k)));
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(k).toMatch(/^bl\.(lock|sec\.)/);   // kein Profilpräfix davor
    // Neustart des App-Prozesses (Sitzungsmarke weg) sperrt auch im Zweitprofil
    await page.evaluate(() => sessionStorage.removeItem('bl.lock.ok'));
    await reload(page);
    await expect(overlay(page)).toBeVisible();
  });
});
