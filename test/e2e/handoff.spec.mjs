/* Claude-Sitzung als Standard (BL.handoff), Schlüssel-Assistent unter „Erweitert“ (Einstellungen, KI & Cloud).
   Kein Netz, keine echten Schlüssel: Schlüssel entstehen zur Laufzeit (fakeKey), window.open ist ersetzt, die Zwischenablage kommt von Chromium (Erlaubnis gesetzt). */
import { test, expect } from '@playwright/test';
import { openApp, setMock, st, co, goTo, openCoach, grantConsent, fakeKey } from '../helpers/c-helpers.mjs';

const KEYS_URL = 'https://platform.claude.com/settings/keys';

/** App öffnen, Fenster-Öffnen und Zwischenablage vorbereiten */
async function start(page, context) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const errors = await openApp(page);
  await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
  return errors;
}
const opened = (page) => page.evaluate(() => window.__opened.slice());
const clip = (page) => page.evaluate(() => navigator.clipboard.readText());
const ask = (u) => decodeURIComponent(u.split('?q=')[1] || '');

/* Einstellungen sind Unterseiten; die Schlüsselfelder liegen unter „Erweitert“ */
const openSettings = async (page, { adv = true } = {}) => {
  await goTo(page, 'einstellungen');
  await expect(st(page).locator('#kiState')).not.toHaveText('…', { timeout: 10000 });
  await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'kicloud' }));
  if (adv) await page.evaluate(() => { BL.nav.root('st').getElementById('kiAdv').open = true; });
};
const hasKey = (page) => page.evaluate(() => BL.ai.hasKey('anthropic'));

test.describe('Schlüssel prüfen und einfügen (Erweitert)', () => {
  test('keyFormat: Leerraum wird entfernt, Admin-Schlüssel, Anmelde-Token und Fremdes werden mit Grund abgelehnt', async ({ page, context }) => {
    await start(page, context);
    const key = fakeKey();
    const messy = key.slice(0, 20) + ' \n\t' + key.slice(20) + '  ';
    const mk = (kind) => ['sk', 'ant', kind].join('-') + '-' + 'x'.repeat(30);
    const r = await page.evaluate(({ messy, admin, oat }) => ({
      ok: BL.ai.keyFormat('anthropic', messy), admin: BL.ai.keyFormat('anthropic', admin), oat: BL.ai.keyFormat('anthropic', oat),
      junk: BL.ai.keyFormat('anthropic', 'abc'), empty: BL.ai.keyFormat('anthropic', null), oai: BL.ai.keyFormat('openai', ' irgendwas ')
    }), { messy, admin: mk('admin01'), oat: mk('oat01') });
    expect(r.ok).toEqual({ ok: true, key, reason: '' });
    expect(r.admin.ok).toBe(false); expect(r.admin.reason).toContain('Admin-Schlüssel');
    expect(r.oat.ok).toBe(false); expect(r.oat.reason).toContain('Anmelde-Token');
    expect(r.junk.ok).toBe(false); expect(r.junk.reason).toContain('sk-');
    expect(r.empty.ok).toBe(false);
    expect(r.oai).toMatchObject({ ok: true, key: 'irgendwas' });
  });

  test('Admin-Schlüssel im Feld: Hinweis im Statusfeld, nichts wird gespeichert', async ({ page, context }) => {
    await start(page, context);
    await setMock(page, []);
    await openSettings(page);
    await st(page).locator('#kiKey').fill(['sk', 'ant', 'admin01'].join('-') + '-' + 'x'.repeat(30));
    await expect(st(page).locator('#kiNote')).toContainText('Admin-Schlüssel');
    expect(await hasKey(page)).toBe(false);
  });

  test('Schlüssel einfügen im Feld: wird nach kurzer Pause geprüft, gespeichert und getestet (Feld leer, Schlüssel nur in BL.secure)', async ({ page, context }) => {
    const errors = await start(page, context);
    await setMock(page, []);
    await openSettings(page);
    const key = fakeKey();
    await st(page).locator('#kiKey').fill(key);
    await expect(st(page).locator('#kiNote')).toContainText('Gespeichert, Verbindung steht.');
    await expect(st(page).locator('#kiKey')).toHaveValue('');
    expect(await hasKey(page)).toBe(true);
    expect(await page.evaluate(async () => BL.secure.get(BL.secure.KEYS.anthropic))).toBe(key);
    expect(await page.evaluate(() => BL.config.exportJSON())).not.toContain('sk-ant');
    expect(errors).toEqual([]);
  });

  test('„Aus Zwischenablage einfügen“ übernimmt einen Schlüssel; ist die Zwischenablage nicht lesbar, steht ein Hinweis da und das Feld hat den Fokus', async ({ page, context }) => {
    await start(page, context);
    await setMock(page, []);
    await openSettings(page);
    await page.evaluate((k) => navigator.clipboard.writeText('  ' + k + '\n'), fakeKey());
    await st(page).locator('#kiPaste').click();
    await expect(st(page).locator('#kiNote')).toContainText('Gespeichert, Verbindung steht.');
    expect(await hasKey(page)).toBe(true);
    await st(page).locator('#kiDel').click();
    expect(await hasKey(page)).toBe(false);
    await page.evaluate(() => { Object.defineProperty(navigator.clipboard, 'readText', { configurable: true, value: () => Promise.reject(new Error('gesperrt')) }); });
    await st(page).locator('#kiPaste').click();
    await expect(st(page).locator('#kiNote')).toContainText('Einfügen');
    await expect(st(page).locator('#kiKey')).toBeFocused();
    expect(await hasKey(page)).toBe(false);
  });

  test('„Schlüssel bei Anthropic erstellen“ öffnet die Schlüsselseite; die Hilfe gibt es nur beim Anthropic-Pfad', async ({ page, context }) => {
    await start(page, context);
    await setMock(page, []);
    await openSettings(page);
    await expect(st(page).locator('#kiHelp')).toBeVisible();
    await st(page).locator('#kiKeyOpen').click();
    expect(await opened(page)).toEqual([KEYS_URL]);
    await st(page).locator('#kiSteps summary').click();
    await expect(st(page).locator('#kiSteps li')).toHaveCount(3);
    await st(page).locator('#kiProvO').click();
    await expect(st(page).locator('#kiHelp')).toBeHidden();
    await st(page).locator('#kiProvA').click();
    await expect(st(page).locator('#kiHelp')).toBeVisible();
  });

  test('„Erweitert“ ist zu, solange nichts eingerichtet ist, und klappt mit Schlüssel auf; „Claude mit deinem Konto“ steht darüber', async ({ page, context }) => {
    await start(page, context);
    await openSettings(page, { adv: false });
    await expect(st(page).locator('#kiAcct')).toBeVisible();
    await expect(st(page).locator('#kiOpenClaude')).toBeVisible();
    await expect(st(page).locator('#kiConnect'), 'ohne Cloud-Server im Build kein Einrichten-Knopf').toBeHidden();
    expect(await page.evaluate(() => BL.nav.root('st').getElementById('kiAdv').open)).toBe(false);
    await expect(st(page).locator('#kiState')).toContainText('Standard: Claude mit deinem Konto');
    await page.evaluate(async (k) => { await BL.ai.setKey('anthropic', k); await BL.config.save({ ai: { tone: 'locker' } }); }, fakeKey());
    await expect.poll(() => page.evaluate(() => BL.nav.root('st').getElementById('kiAdv').open)).toBe(true);
    await expect(st(page).locator('#kiKey')).toBeVisible();
    /* Reihenfolge: Claude mit Konto vor „Erweitert“ */
    const order = await page.evaluate(() => { const r = BL.nav.root('st'); return !!(r.getElementById('kiAcct').compareDocumentPosition(r.getElementById('kiAdv')) & Node.DOCUMENT_POSITION_FOLLOWING); });
    expect(order).toBe(true);
  });
});

test.describe('Coach als Claude-Starter (ohne eigene KI)', () => {
  test('erste Übergabe: Infoblatt mit Abschnitten und Körperdaten-Hinweis; „Weiter“ kopiert Frage und Daten und öffnet Claude, danach ohne Blatt, auch mit Enter', async ({ page, context }) => {
    const errors = await start(page, context);
    await openCoach(page);
    const btn = co(page).locator('#unavailBtn');
    await expect(btn).toHaveText('In Claude fragen');
    await expect(co(page).locator('#unavailH')).toHaveText('Mit Claude fragen');
    await expect(co(page).locator('#inp')).toHaveAttribute('placeholder', 'Frag Claude …');
    await co(page).locator('#inp').fill('Wie war mein Schlaf diese Woche?');
    await btn.click();
    const sheet = co(page).locator('.sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('h2')).toHaveText('Daten an Claude übergeben');
    await expect(sheet).toContainText('Enthalten sind:');
    await expect(sheet).toContainText('nie im Link');
    await expect(sheet).toContainText('nein');   // Körperwerte ohne Freigabe
    expect(await opened(page)).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('bl.handoff.ok'))).toBeNull();
    await sheet.locator('[data-handoff="go"]').click();
    await expect(sheet).toHaveCount(0);
    const o = await opened(page);
    expect(o).toHaveLength(1);
    expect(o[0].startsWith('https://claude.ai/new?q=')).toBe(true);
    expect(ask(o[0])).toContain('Wie war mein Schlaf diese Woche?');
    expect(ask(o[0])).toContain('Zwischenablage');
    expect(ask(o[0]), 'keine Daten im Link').not.toContain('# Baseline: Zusammenfassung meiner Daten');
    expect(ask(o[0])).not.toContain('## ');
    await expect.poll(() => clip(page)).toContain('# Baseline: Zusammenfassung meiner Daten');
    const text = await clip(page);
    expect(text).toContain('Meine Frage: Wie war mein Schlaf diese Woche?');
    expect(text).toContain('keine ärztlichen Befunde');
    expect(await page.evaluate(() => localStorage.getItem('bl.handoff.ok'))).toBe('1');
    /* zweites Mal: kein Blatt */
    await btn.click();
    await expect.poll(() => opened(page).then((a) => a.length)).toBe(2);
    await expect(co(page).locator('.sheet')).toHaveCount(0);
    /* Enter im Feld startet ebenfalls */
    await co(page).locator('#inp').press('Enter');
    await expect.poll(() => opened(page).then((a) => a.length)).toBe(3);
    /* der Chat bleibt leer: nichts wurde an ein Modell geschickt */
    expect(await page.evaluate(async () => { const s = await BL.store(''); const x = await s.collection('coach_chats').get(); return x.docs.length; })).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Abbrechen im Infoblatt: nichts geöffnet, Merker nicht gesetzt', async ({ page, context }) => {
    await start(page, context);
    await openCoach(page);
    await co(page).locator('#unavailBtn').click();
    await co(page).locator('[data-handoff="cancel"]').click();
    await expect(co(page).locator('.sheet')).toHaveCount(0);
    expect(await opened(page)).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('bl.handoff.ok'))).toBeNull();
  });

  test('Körperwerte nur mit Freigabe: ohne Opt-in steht „nein“ im Blatt und keine Körpersektion in der Zusammenfassung, mit Freigabe „ja“', async ({ page, context }) => {
    await start(page, context);
    const a = await page.evaluate(async () => { const c = await BL.handoff.prepare(); return { koerper: c.koerper, md: c.markdown }; });
    expect(a.koerper).toBe(false);
    await grantConsent(page, true);
    const b = await page.evaluate(async () => { const c = await BL.handoff.prepare(); return { koerper: c.koerper, sec: c.sections }; });
    expect(b.koerper).toBe(true);
    expect(b.sec.length).toBeGreaterThan(0);
    await openCoach(page);
    await page.evaluate(async () => { await BL.handoff.prepare(); });
    await co(page).locator('#unavailBtn').click();
    await expect(co(page).locator('.sheet')).toContainText('Körperwerte (Schlaf, Puls, Gewicht, Blutdruck): ja');
  });

  test('Der Link trägt immer nur die Kurzfassung: nie die Zusammenfassung, auch bei kurzen Daten', async ({ page, context }) => {
    await start(page, context);
    const r = await page.evaluate(() => {
      const H = BL.handoff, md = '## Training\nBankdrücken 100 kg', shortP = H.buildPrompt('Kurz?', md), longP = H.buildPrompt('Kurz?', 'x'.repeat(30000));
      return { s: H.urlFor(shortP, 'Kurz?'), l: H.urlFor(longP, 'Kurz?') };
    });
    for (const u of [r.s, r.l]) {
      expect(ask(u)).toContain('Zwischenablage');
      expect(ask(u)).toContain('Kurz?');
      expect(ask(u)).not.toContain('## Training');
      expect(ask(u)).not.toContain('Bankdrücken');
      expect(ask(u)).not.toContain('xxxx');
      expect(ask(u).length).toBeLessThan(1500);
    }
  });

  test('Lange Frage (3000 Zeichen): der Link trägt die ganze Frage, keine Daten', async ({ page, context }) => {
    await start(page, context);
    const q = 'Warum? ' + 'frage '.repeat(500);
    const u = await page.evaluate((fr) => BL.handoff.urlFor(BL.handoff.buildPrompt(fr, '## Training\nDaten'), fr), q);
    expect(q.length).toBeGreaterThan(2999);
    expect(ask(u)).toContain(q.trim());
    expect(ask(u)).not.toContain('## Training');
  });

  test('Notfallwörter: Banner mit 112 erscheint, die Übergabe läuft trotzdem', async ({ page, context }) => {
    await start(page, context);
    await page.evaluate(() => localStorage.setItem('bl.handoff.ok', '1'));
    await openCoach(page);
    await co(page).locator('#inp').fill('Ich habe starke Brustschmerzen und Atemnot.');
    await co(page).locator('#unavailBtn').click();
    await expect(co(page).locator('#emergency')).toBeVisible();
    await expect(co(page).locator('#emergency')).toContainText('112');
    await expect.poll(() => opened(page).then((a) => a.length)).toBe(1);
  });

  test('„An andere App teilen“ gibt es nur, wo der Browser teilen kann; es öffnet kein Claude', async ({ page, context }) => {
    await start(page, context);
    await page.evaluate(() => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d); }; });
    await page.evaluate(() => localStorage.setItem('bl.handoff.ok', '1'));
    await openCoach(page);
    await expect(co(page).locator('#unavailShare')).toBeVisible();
    await co(page).locator('#inp').fill('Teilen bitte');
    await co(page).locator('#unavailShare').click();
    await expect.poll(() => page.evaluate(() => window.__shared.length)).toBe(1);
    expect(await page.evaluate(() => window.__shared[0].text)).toContain('Teilen bitte');
    expect(await opened(page)).toEqual([]);
  });

  test('mit eigener KI (Mock) bleibt alles wie bisher: keine Hinweiskarte, Senden geht an das Modell', async ({ page, context }) => {
    await start(page, context);
    await setMock(page, ['Antwort vom Modell.']);
    await grantConsent(page);
    await openCoach(page);
    await expect(co(page).locator('#unavail')).toBeHidden();
    await co(page).locator('#inp').fill('Hallo');
    await co(page).locator('#send').click();
    await expect(co(page).locator('#msgs')).toContainText('Antwort vom Modell.');
    expect(await opened(page)).toEqual([]);
    expect(await page.evaluate(() => BL.handoff.mode())).toBe('key');
  });
});

test.describe('Import ohne eigene KI', () => {
  test('ohne Cloud-Verbindung: importLaunch lehnt ab, importOrCoach zeigt „Claude mit Baseline verbinden“ und startet nichts', async ({ page, context }) => {
    await start(page, context);
    await openCoach(page);
    const r = await page.evaluate(async () => {
      window.__ran = false;
      const a = BL.handoff.importLaunch('einkaeufe');
      const b = await BL.handoff.importOrCoach('einkaeufe', () => { window.__ran = true; }, BL.nav.root('co'));
      return { a, b, ran: window.__ran, mode: await BL.handoff.mode() };
    });
    expect(r.a).toEqual({ ok: false, reason: 'connector' });
    expect(r.b).toEqual({ ok: false, reason: 'connector' });
    expect(r.ran).toBe(false);
    expect(r.mode).toBe('clipboard');
    const sheet = co(page).locator('.sheet');
    await expect(sheet.locator('h2')).toHaveText('Dafür Claude mit Baseline verbinden');
    await expect(sheet).toContainText('kein Cloud-Server');
    await expect(sheet.locator('[data-handoff="connect"]')).toHaveCount(0);
    expect(await opened(page)).toEqual([]);
  });

  test('Chip „Blutbefund einlesen“ und „Einlesen als“ führen ohne KI zum Verbinden-Blatt; mit Mock-KI läuft der bisherige Weg', async ({ page, context }) => {
    await start(page, context);
    await openCoach(page);
    /* ohne KI zeigt der leere Chat keine Chips; „Einlesen als“ erscheint mit Anhang */
    await page.evaluate(() => { const r = BL.nav.root('co'); r.getElementById('kinds').hidden = false; });
    await co(page).locator('#kinds [data-kind="einkaeufe"]').click();
    await expect(co(page).locator('.sheet h2')).toHaveText('Dafür Claude mit Baseline verbinden');
    await page.keyboard.press('Escape');
    await setMock(page, []);
    await co(page).locator('#kinds [data-kind="einkaeufe"]').click();
    await expect(co(page).locator('#kinds [data-kind="einkaeufe"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(co(page).locator('.sheet')).toHaveCount(0);
  });

  test('Büroklammer ohne KI: statt der Dateiwahl kommt die Auswahl „In Claude einlesen“; ohne Verbindung danach das Verbinden-Blatt', async ({ page, context }) => {
    await start(page, context);
    await openCoach(page);
    await co(page).locator('#attach').click();
    const menu = co(page).locator('.menu-sheet');
    await expect(menu).toContainText('Was willst du in Claude einlesen?');
    await menu.getByText('Kassenbon').click();
    await expect(co(page).locator('.sheet h2')).toHaveText('Dafür Claude mit Baseline verbinden');
    expect(await opened(page)).toEqual([]);
  });

  test('„Einkauf oder Bon einlesen“ → „Foto über den Coach“ im Plus-Menü der Ernährung: ohne KI und ohne Verbindung erscheint das Verbinden-Blatt, der Coach öffnet sich nicht', async ({ page, context }) => {
    await start(page, context);
    await goTo(page, 'ernaehrung');
    await page.waitForFunction(() => BL.nav.root('er') && BL.ui.barState('er').actions.length);
    await page.evaluate(() => BL.ui.barState('er').actions[0].onTap());
    await page.locator('#host-er .menu-sheet').getByText('Einkauf oder Bon einlesen').click();
    await page.locator('#host-er .menu-sheet').getByText('Foto über den Coach').click();   /* Web-Build: zweites Blatt „Quelle wählen“ */
    await expect(page.locator('#host-er .sheet h2')).toHaveText('Dafür Claude mit Baseline verbinden');
    expect(await page.evaluate(() => BL.nav.current())).toBe('ernaehrung');
  });
});

test.describe('Connector kostenlos', () => {
  test('keine Premium-Einträge mehr für Cloud und Connector', async ({ page, context }) => {
    await start(page, context);
    const r = await page.evaluate(() => ({ cs: BL.premium.FEATURES.cloud_sync, kc: BL.premium.FEATURES.ki_connector, has: BL.premium.has('cloud_sync') }));
    expect(r.cs).toBeUndefined();
    expect(r.kc).toBeUndefined();
  });
});
