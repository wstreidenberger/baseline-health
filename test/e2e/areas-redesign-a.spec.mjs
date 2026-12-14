/* Redesign R2/R3, Bereichs-Paket B3 (Coach, Supplements, Ziele, Fotos): PLAN-REDESIGN 5.5, 6.4 und B3-Auftrag.
   Geprüft: Coach Zustand A und B, Kontext-Chips füllen die Eingabe (senden nie), Vorbelegung über BL.nav.go("coach", {prompt}),
   „Einlesen als“ nur mit Anhang, Chat-Liste als Sheet, Hinweiskarte ohne KI (eine Primäraktion), Slot coach:chips, #connectorCard;
   Supplements-Segmente Heute · Aktuell · Verwalten · Injektionen mit Slot-Containern und „+“-Menü (Slot supplements:plus);
   Ziele: Aktions-Sheet statt fünf Knöpfen je Karte; Fotos: Hauptaktion oben. (Roadmap entfällt ab 2.35.0.)
   Querschnitt: eine Primäraktion je Startansicht, Coach-Seitenhöhe <= 2.000 px, Tippziele >= 44 px, kein Querscroll bei 320/360/375, höchstens ein .empty,
   Tap-Tiefe <= 2. Alles mit synthetischen Daten (Beispiel-Export oder leere Datenbank), Bilder nach test-results/b3/. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';
import { setMock, co, openCoach, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/b3');
fs.mkdirSync(OUT, { recursive: true });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const settle = (page, ms = 700) => page.waitForTimeout(ms);
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const shot = async (page, name, full = true) => { await settle(page, 400); await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full }); };

/** App öffnen: Beispiel-Export (fixture) oder leere Datenbank; Erststart beenden, damit Dock und App-Bar da sind */
async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.ai && BL.guard);
  if (o.fixture) await loadFixture(page, { reload: false }); else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
/** KI mit Mock bereit (Einwilligung erteilt, simulierte Antworten) */
async function ready(page, turns) { await grantConsent(page); await setMock(page, turns || ['Das ist die Antwort.', 'Noch eine Antwort.']); }

/** sichtbare Hauptaktionen im ersten Viewport (wie redesign.spec.mjs, Kriterium 2) */
async function primaries(page, pane) {
  return page.evaluate((p) => {
    const root = BL.nav.root(p); if (!root) return -1;
    const dockTop = document.getElementById('dock').getBoundingClientRect().top;
    return [...root.querySelectorAll('.btn.primary,.btn:not(.ghost):not(.sm):not(.danger):not(.warn)')].filter((el) => {
      if (el.closest('[hidden]') || el.closest('[data-off]') || getComputedStyle(el).display === 'none') return false;
      const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < dockTop && r.bottom > 0;
    }).length;
  }, pane);
}
/** sichtbare .empty einer Ansicht */
const empties = (page, pane) => page.evaluate((p) => [...BL.nav.root(p).querySelectorAll('.empty')].filter((e) => !e.closest('[hidden]') && e.getClientRects().length).length, pane);
/** Tippziele < 44 px in der sichtbaren Ansicht (Pseudo-Element ::after mit absoluter Position zählt als Tippfläche) */
async function smallTargets(page, pane) {
  return page.evaluate((p) => {
    const bad = [], root = BL.nav.root(p);
    root.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button]').forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if (el.closest('[hidden]') || el.closest('[data-off]')) return;
      let w = r.width, h = r.height;
      const ps = getComputedStyle(el, '::after');
      if (ps.content !== 'none' && ps.position === 'absolute') { w = Math.max(w, parseFloat(ps.width) || 0); h = Math.max(h, parseFloat(ps.height) || 0); }
      if (w < 43.5 || h < 43.5) bad.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ')[0]} ${Math.round(w)}x${Math.round(h)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`);
    });
    return bad.slice(0, 20);
  }, pane);
}
const noHScroll = async (page, name) => {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect.soft(r.sw, `Querscroll in ${name}`).toBeLessThanOrEqual(r.iw);
};

/* =============================================================================================================================
   Coach
   ============================================================================================================================= */
test.describe('Coach (co)', () => {
  test('Zustand A: Begrüßung, Kontext-Chips, leerer #connectorCard, „Einlesen als“ verborgen, eine Primäraktion, Seite <= 2.000 px', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: false });
    await ready(page);
    await openCoach(page);
    const r = await page.evaluate(() => {
      const root = BL.nav.root('co');
      return {
        hello: !!root.querySelector('#msgs .hello'), h2: (root.querySelector('#msgs .hello h2') || {}).textContent,
        chips: [...root.querySelectorAll('#msgs .cq')].map((b) => b.textContent.trim()),
        connector: root.getElementById('connectorCard') ? root.getElementById('connectorCard').children.length : -1,
        kinds: root.getElementById('kinds').hidden, unavail: root.getElementById('unavail').hidden,
        title: root.getElementById('chatTitle').textContent, mw: root.querySelectorAll('.mw').length
      };
    });
    expect(r.hello, 'Begrüßung im Verlauf').toBe(true);
    expect(r.h2).toMatch(/^Guten (Morgen|Tag|Abend)/);
    expect(r.chips.length, 'Kontext-Chips: ' + r.chips.join(' | ')).toBeGreaterThanOrEqual(3);
    expect(r.chips).toContain('Blutbefund einlesen');
    expect(r.connector, '#connectorCard ist ein leerer Platzhalter').toBe(0);
    expect(r.kinds, '„Einlesen als“ ohne Anhang verborgen').toBe(true);
    expect(r.unavail, 'Hinweiskarte aus, wenn die KI bereit ist').toBe(true);
    expect(r.title).toBe('Neuer Chat');
    expect(r.mw).toBe(0);
    await expect(co(page).locator('#msgs')).toBeVisible();
    expect(await primaries(page, 'co'), 'sichtbare Primäraktionen').toBe(1);
    expect(await empties(page, 'co')).toBeLessThanOrEqual(1);
    expect(await smallTargets(page, 'co'), 'Tippziele').toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollHeight), 'Seitenhöhe').toBeLessThanOrEqual(2000);
    await noHScroll(page, 'Coach Zustand A');
    await shot(page, 'coach-zustand-a');
    expect(errors).toEqual([]);
  });

  test('Zustand A mit Beispieldaten: Chips nennen auffällige Hinweise aus BL.snapshot; Seite <= 2.000 px bei 320, 360, 375', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: true });
    await ready(page);
    await page.evaluate(async () => { await BL.snapshot.build(); });
    await openCoach(page);
    await expect(co(page).locator('#msgs .cq').first()).toBeVisible();
    const sig = await page.evaluate(async () => { const d = await BL.snapshot.get(); return (d.signale || []).filter((s) => s.sev === 'warn' || s.sev === 'bad').map((s) => s.titel); });
    const chips = await co(page).locator('#msgs .cq').allTextContents();
    if (sig.length) expect(chips.some((c) => c.includes(sig[0])), `Chip zum Hinweis „${sig[0]}“ in: ${chips.join(' | ')}`).toBe(true);
    for (const w of [320, 360, 375]) {
      await page.setViewportSize({ width: w, height: 812 }); await settle(page, 400);
      await noHScroll(page, `Coach bei ${w}`);
      expect(await page.evaluate(() => document.documentElement.scrollHeight), `Seitenhöhe bei ${w}`).toBeLessThanOrEqual(2000);
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await shot(page, 'coach-zustand-a-beispieldaten');
    expect(errors).toEqual([]);
  });

  test('Zustand B (läuft): Chips verschwinden, Verlauf mit Antwort und „Antwort melden“; Titel aus der ersten Frage', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: false });
    await ready(page);
    await openCoach(page);
    await sendText(page, 'Wie schlafe ich besser?');
    await expect(co(page).locator('#msgs')).toContainText('Das ist die Antwort.', { timeout: 15000 });
    await idle(page);
    await expect(co(page).locator('#msgs .hello')).toHaveCount(0);
    await expect(co(page).locator('#msgs .mw')).toHaveCount(2);
    await expect(co(page).locator('#chatTitle')).toHaveText('Wie schlafe ich besser?');
    await expect(co(page).locator('[data-act="report"]').first()).toBeVisible();
    expect(await primaries(page, 'co')).toBe(1);
    await noHScroll(page, 'Coach Zustand B');
    await shot(page, 'coach-zustand-b');
    /* Neu: zurück in Zustand A */
    await co(page).locator('#newChat').click();
    await expect(co(page).locator('#msgs .hello')).toBeVisible();
    await expect(co(page).locator('#chatTitle')).toHaveText('Neuer Chat');
    expect(errors).toEqual([]);
  });

  test('Chips füllen die Eingabe und senden nie; „Blutbefund einlesen“ öffnet den Anhang und wählt „Blutbefund“ vor', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: false });
    await ready(page);
    await openCoach(page);
    const first = co(page).locator('#msgs .cq').filter({ hasNotText: 'Blutbefund einlesen' }).first();
    const label = (await first.textContent()).trim();
    await first.click();
    const v = await co(page).locator('#inp').inputValue();
    expect(v.length, `Eingabe nach Chip „${label}“`).toBeGreaterThan(10);
    expect(await page.evaluate(() => window.__reqs.length), 'es ging nichts an das Modell').toBe(0);
    await expect(co(page).locator('.mw')).toHaveCount(0);
    /* Blutbefund einlesen: Anhangsauswahl, danach „Einlesen als“ mit Blutbefund gewählt */
    await co(page).locator('#inp').fill('');
    await co(page).locator('#msgs .cq', { hasText: 'Blutbefund einlesen' }).click();
    const sheet = co(page).locator('.sheet[aria-modal]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('h2')).toHaveText('Anhang');
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(co(page).locator('#kinds')).toBeHidden();
    await co(page).locator('#fileIn').setInputFiles({ name: 'befund.png', mimeType: 'image/png', buffer: PNG });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
    await expect(co(page).locator('#kinds')).toBeVisible();
    await expect(co(page).locator('#kinds [data-kind="werte"]')).toHaveAttribute('aria-pressed', 'true');
    await shot(page, 'coach-anhang');
    expect(errors).toEqual([]);
  });

  test('„Einlesen als“ nur mit Anhang: sichtbar nach dem Anhängen, weg nach „Entfernen“', async ({ page }) => {
    test.setTimeout(90000);
    await start(page, { fixture: false });
    await ready(page);
    await openCoach(page);
    await expect(co(page).locator('#kinds')).toBeHidden();
    await co(page).locator('#fileIn').setInputFiles({ name: 'bon.png', mimeType: 'image/png', buffer: PNG });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
    await expect(co(page).locator('#kinds')).toBeVisible();
    await expect(co(page).locator('#kinds [data-kind=""]')).toHaveAttribute('aria-pressed', 'true');
    await co(page).locator('#kinds [data-kind="einkaeufe"]').click();
    await expect(co(page).locator('#kinds [data-kind="einkaeufe"]')).toHaveAttribute('aria-pressed', 'true');
    await co(page).locator('[data-act="attdel"]').click();
    await expect(co(page).locator('#kinds')).toBeHidden();
    await expect(co(page).locator('#kinds [data-kind="einkaeufe"]')).toHaveAttribute('aria-pressed', 'false');
  });

  test('Vorbelegung: BL.nav.go("coach", {prompt}) füllt die Eingabe, sendet nicht; ein getippter Entwurf bleibt erhalten', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: false });
    await ready(page);
    await go(page, 'uebersicht'); await settle(page, 500);
    await go(page, 'coach', { prompt: 'Erkläre mir meinen Ruhepuls der letzten Woche.' });
    await expect(co(page).locator('#inp')).toHaveValue('Erkläre mir meinen Ruhepuls der letzten Woche.');
    expect(await page.evaluate(() => window.__reqs.length)).toBe(0);
    await expect(co(page).locator('.mw')).toHaveCount(0);
    /* zweiter Einstieg mit anderem Text: der erste Entwurf bleibt, der neue Text hängt dahinter */
    await go(page, 'uebersicht'); await settle(page, 300);
    await go(page, 'coach', { prompt: 'Und der Schlaf?' });
    const v = await co(page).locator('#inp').inputValue();
    expect(v).toContain('Erkläre mir meinen Ruhepuls');
    expect(v).toContain('Und der Schlaf?');
    /* senden geht dann normal */
    await co(page).locator('#send').click();
    await expect(co(page).locator('#msgs')).toContainText('Das ist die Antwort.', { timeout: 15000 });
    expect(errors).toEqual([]);
  });

  test('Chat-Liste als Sheet: Titel „Chats“, wechseln, umbenennen, Escape schließt; Tap-Tiefe 1', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: false });
    await ready(page);
    await openCoach(page);
    await sendText(page, 'Erste Frage zum Training');
    await expect(co(page).locator('#msgs')).toContainText('Das ist die Antwort.', { timeout: 15000 });
    await idle(page);
    await co(page).locator('#newChat').click();
    await sendText(page, 'Zweite Frage zum Schlaf');
    await expect(co(page).locator('#msgs')).toContainText('Noch eine Antwort.', { timeout: 15000 });
    await idle(page);
    await co(page).locator('#chats').click();
    const sheet = co(page).locator('.sheet[aria-modal]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('h2')).toHaveText('Chats');
    await expect(sheet.locator('.chatsel')).toHaveCount(2);
    await shot(page, 'coach-chats-sheet', false);
    await sheet.locator('.chatsel', { hasText: 'Erste Frage' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(co(page).locator('#chatTitle')).toHaveText('Erste Frage zum Training');
    /* Umbenennen bleibt im selben Sheet, Escape im Feld bricht nur das Umbenennen ab */
    await co(page).locator('#chats').click();
    await sheet.locator('[data-act="chatren"]').first().click();
    await expect(sheet.locator('#renIn')).toBeVisible();
    await sheet.locator('#renIn').press('Escape');
    await expect(sheet.locator('#renIn')).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('ohne KI: eine Hinweiskarte mit einer Aktion (kein Warnkasten), „Senden“ zurückgenommen, keine Chips, Verweis auf KI & Cloud', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: false });
    await go(page, 'coach'); await settle(page, 1200);
    const r = await page.evaluate(() => {
      const root = BL.nav.root('co');
      return {
        unavail: !root.getElementById('unavail').hidden, head: root.getElementById('unavailH').textContent,
        btn: root.getElementById('unavailBtn').getAttribute('data-act'), warn: root.querySelectorAll('.msg.warn').length,
        sendPrimary: root.getElementById('send').classList.contains('primary'), chips: [...root.querySelectorAll('.cqs')].filter((e) => e.getClientRects().length).length
      };
    });
    expect(r.unavail).toBe(true);
    expect(r.head).toBe('Mit Claude fragen');
    expect(r.btn, 'Standard ohne eigene KI: Übergabe an eine Claude-Sitzung statt Sprung in die Einstellungen').toBe('claude');
    expect(r.warn, 'kein gelber Warnkasten').toBe(0);
    expect(r.sendPrimary, '„Senden“ ist nicht primär, solange die Karte ihren Knopf zeigt').toBe(false);
    expect(r.chips).toBe(0);
    expect(await primaries(page, 'co')).toBe(1);
    expect(await smallTargets(page, 'co')).toEqual([]);
    await shot(page, 'coach-ohne-ki');
    await expect(co(page).locator('#unavailAlt')).toBeVisible();
    await expect(co(page).locator('#unavailBtn')).toHaveText('In Claude fragen');
    await co(page).locator('#unavailKey').click();   // Weg zum eigenen Schlüssel bleibt, nur nachgeordnet
    await page.waitForFunction(() => BL.nav.current() === 'einstellungen');
    expect(await page.evaluate(() => BL.nav.currentSub())).toBe('kicloud');
    expect(errors).toEqual([]);
  });

  test('Premium-Schranke coach_import: der Chip „Blutbefund einlesen“ und die Auswahl „Einlesen als“ öffnen bei gesperrtem Feature das Premium-Blatt', async ({ page }) => {
    test.setTimeout(90000);
    await start(page, { fixture: false });
    await ready(page, ['Ergebnis.']);
    await page.evaluate(() => BL.premium.setTiers({ coach_import: 'premium' }));
    await openCoach(page);
    const blp = page.locator('.blp-bg[data-premium-sheet="coach_import"]');
    /* Zustand A: Chip */
    await co(page).locator('#msgs .cq', { hasText: 'Blutbefund einlesen' }).click();
    await expect(blp).toBeVisible();
    await expect(co(page).locator('.sheet[aria-modal]')).toHaveCount(0);   /* kein Anhangsblatt dahinter */
    await blp.locator('[data-blp="close"]').click();
    /* mit Anhang: Einlesen-als-Auswahl */
    await co(page).locator('#fileIn').setInputFiles({ name: 'befund.png', mimeType: 'image/png', buffer: PNG });
    await expect(co(page).locator('#kinds')).toBeVisible({ timeout: 10000 });
    await co(page).locator('#kinds [data-kind="werte"]').click();
    await expect(blp).toBeVisible();
    await expect(co(page).locator('#kinds [data-kind="werte"]')).toHaveAttribute('aria-pressed', 'false');
    await blp.locator('[data-blp="close"]').click();
    expect(await page.evaluate(() => window.__reqs.length)).toBe(0);
    /* mit Pro entsperrt: Auswahl greift */
    await page.evaluate(() => BL.premium.setEntitlements({ pro: true, quelle: 'manual' }));
    await co(page).locator('#kinds [data-kind="werte"]').click();
    await expect(co(page).locator('#kinds [data-kind="werte"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('Erweiterungspunkt coach:chips: eigener Chip erscheint und füllt die Eingabe', async ({ page }) => {
    test.setTimeout(90000);
    await start(page, { fixture: false });
    await ready(page);
    await openCoach(page);
    /* C5 registriert selbst den Chip „Arzt-Report vorbereiten“ (89-ext-longevity.js); der Testchip trägt deshalb eine eigene Beschriftung */
    await page.evaluate(() => BL.ui.ext.add('coach:chips', { id: 'test', label: 'Testchip Bericht vorbereiten', prompt: 'Bereite den Arzt-Report für die nächsten 6 Monate vor.' }));
    const chip = co(page).locator('#msgs .cq', { hasText: 'Testchip Bericht vorbereiten' });
    await expect(chip).toBeVisible();
    await chip.click();
    await expect(co(page).locator('#inp')).toHaveValue('Bereite den Arzt-Report für die nächsten 6 Monate vor.');
  });
});

/* =============================================================================================================================
   Supplements
   ============================================================================================================================= */
test.describe('Supplements (sp)', () => {
  test('Segmente Heute · Aktuell · Verwalten · Injektionen mit Slot-Containern; Standard „Heute“ (Einnahme-Pakete), #csv in „Aktuell“; Rx, Kombi und Marke bleiben', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: true });
    await go(page, 'supplements'); await settle(page, 1500);
    const sp = page.locator('#host-sp');
    const labels = await sp.locator('.seg button[data-panel-for]').allTextContents();
    expect(labels.map((t) => t.trim())).toEqual(['Heute', 'Aktuell', 'Verwalten', 'Injektionen']);
    /* Heute (Standard seit Welle C): Einnahme-Pakete zum Abhaken, Slot-Container, kein Leerzustand mit Beispieldaten */
    await expect(sp.locator('.seg button[data-panel-for="heute"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(sp.locator('[data-panel="heute"]')).toBeVisible();
    await expect(sp.locator('[data-panel="aktuell"]')).toBeHidden();
    await expect(sp.locator('#csv')).toBeHidden();
    await expect(sp.locator('#heutePakete .pk-lab').first()).toBeVisible();   /* D3 S: das nächste Paket steht offen */
    await expect(sp.locator('[data-ext-host="supplements:heute"]')).toHaveCount(1);
    await expect(sp.locator('#heuteSay')).not.toHaveText('Noch keine Einträge.');   /* D3 S: Antwort-Satz statt des Leerzustands #heuteLeer */
    expect(await empties(page, 'sp'), '.empty in Heute').toBe(0);
    expect(await primaries(page, 'sp')).toBeLessThanOrEqual(1);
    await shot(page, 'supplements-heute');
    /* Slot-Eintrag erscheint im Container */
    await page.evaluate(() => BL.ui.ext.add('supplements:heute', { id: 'paket', html: () => '<div class="card" id="paketTest">Morgenpaket</div>' }));
    await sp.locator('#heuteAutoFold > summary').click();   /* D3 S: der Erweiterungspunkt liegt in der Faltzeile „Automatisch eintragen“ */
    await expect(sp.locator('[data-ext-host="supplements:heute"] #paketTest')).toBeVisible();
    /* Aktuell: Zeilen nach Einnahmezeit, Medikament mit (Rx), Kombipräparat und Marke aus dem letzten Kauf; #csv liegt hier */
    await sp.locator('.seg button[data-panel-for="aktuell"]').click();
    await expect(sp.locator('[data-panel="aktuell"]')).toBeVisible();
    await expect(sp.locator('[data-panel="heute"]')).toBeHidden();
    await expect(sp.locator('#csv')).toBeHidden();   /* D3 S: Export in einer Faltzeile (zu) */
    await sp.locator('#exportFold > summary').click();
    await expect(sp.locator('#csv')).toBeVisible();
    await expect(sp.locator('#plan .plan-block h3').first()).toContainText('Morgens');
    await expect(sp.locator('#plan .row.pr').filter({ hasText: '(Rx)' }).first()).toBeVisible();
    await expect(sp.locator('#plan .kombi').first()).toBeVisible();
    await expect(sp.locator('#plan')).toContainText('Marke X');
    expect(await primaries(page, 'sp')).toBeLessThanOrEqual(1);
    expect(await smallTargets(page, 'sp'), 'Tippziele Aktuell').toEqual([]);
    await shot(page, 'supplements-aktuell');
    /* Injektionen */
    await sp.locator('.seg button[data-panel-for="injektionen"]').click();
    await expect(sp.locator('[data-panel="injektionen"]')).toBeVisible();
    await expect(sp.locator('[data-ext-host="supplements:injektionen"]')).toHaveCount(1);
    expect(await empties(page, 'sp'), '.empty in Injektionen').toBe(0);   /* D3 S: Satz und Knopf statt Leerkasten (Regel 9) */
    await expect(sp.locator('#injSay')).toHaveText('Noch keine Injektion erfasst.');
    await shot(page, 'supplements-injektionen');
    /* Verwalten: Liste nach Einnahmezeit, Formulare aufklappbar (Tap-Tiefe: Segment + Aufklappen = 2) */
    await sp.locator('.seg button[data-panel-for="verwalten"]').click();
    await expect(sp.locator('#list .cat').first()).toContainText('Morgens');
    await expect(sp.locator('#list .mk').first()).toBeVisible();
    await sp.locator('#verwaltenAktion [data-pgo="neu"]').click();   /* 2.38: Blatt statt Faltzeile */
    await expect(sp.locator('.sheet #fname')).toBeVisible();
    await sp.locator('.sheet [data-sheet-close]').click();
    await sp.locator('#kdet > summary').click();
    await expect(sp.locator('#kitem')).toBeVisible();
    await shot(page, 'supplements-verwalten');
    expect(errors).toEqual([]);
  });

  test('Kopf-„+“: Menü mit Anlegen und Kauf erfassen plus Einträgen aus supplements:plus; „Anlegen“ öffnet das Formular in Verwalten', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: true });
    await page.evaluate(() => { window.__plus = 0; BL.ui.ext.add('supplements:plus', { id: 'test', label: 'Injektion erfassen', icon: 'plus', onTap() { window.__plus++; } }); });
    await go(page, 'supplements'); await settle(page, 1200);
    const plus = page.locator('#appbar-action button[aria-label="Hinzufügen"]');
    await expect(plus).toBeVisible();
    await plus.click();
    const sheet = page.locator('#host-sp .sheet[aria-modal]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.menu button')).toHaveText(['Supplement oder Medikament anlegen', 'Kauf erfassen', 'Injektion eintragen', 'Injektion erfassen']);   /* 2.29.0: „Injektion eintragen“ (vorher „protokollieren“) bringt der Einnahme-/Injektions-Log (Welle C3) über den Slot */
    await sheet.locator('.menu button', { hasText: 'Injektion erfassen' }).click();
    expect(await page.evaluate(() => window.__plus)).toBe(1);
    await plus.click();
    await sheet.locator('.menu button', { hasText: 'Supplement oder Medikament anlegen' }).click();
    await expect(page.locator('#host-sp [data-panel="verwalten"]')).toBeVisible();
    await expect(page.locator('#host-sp #fname')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('leere Datenbank: Heute und Aktuell zeigen je genau einen Leerzustand mit Knopf; „Eintrag anlegen“ führt in das Formular', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: false });
    await go(page, 'supplements'); await settle(page, 1200);
    const sp = page.locator('#host-sp');
    await expect(sp.locator('.seg button[data-panel-for="heute"]')).toHaveAttribute('aria-pressed', 'true');
    /* D3 S (Regel 9): leer = ein Satz und ein Knopf statt des gestrichelten Leerkastens; der alte Weg „Zu Aktuell“ entfällt */
    expect(await empties(page, 'sp'), '.empty in Heute').toBe(0);
    await expect(sp.locator('#heuteSay')).toHaveText('Noch keine Einträge.');
    await expect(sp.locator('#heuteAktion .bl2-btn')).toHaveCount(1);
    expect(await primaries(page, 'sp')).toBeLessThanOrEqual(1);
    await sp.locator('.seg button[data-panel-for="aktuell"]').click();
    await expect(sp.locator('[data-panel="aktuell"]')).toBeVisible();
    expect(await empties(page, 'sp'), '.empty in Aktuell').toBe(0);
    await expect(sp.locator('#aktuellSay')).toHaveText('Noch kein aktiver Eintrag.');
    await expect(sp.locator('#aktuellAktion .bl2-btn')).toHaveCount(1);
    expect(await primaries(page, 'sp')).toBeLessThanOrEqual(1);
    await sp.locator('#aktuellAktion [data-pgo="neu"]').click();
    await expect(sp.locator('.sheet #fname')).toBeVisible();
    await sp.locator('#fname').fill('Testpräparat');
    await sp.locator('#f button[type=submit]').click();
    await sp.locator('.seg button[data-panel-for="aktuell"]').click();
    await expect(sp.locator('#list .mk, #plan .row.pr, #sub')).not.toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('#csv bleibt direkt bedienbar (Download supplements_medikamente.csv)', async ({ page }) => {
    test.setTimeout(90000);
    await start(page, { fixture: true });
    await go(page, 'supplements', { sub: 'aktuell' }); await settle(page, 1200);      /* #csv liegt im Segment „Aktuell“, in der Faltzeile „Export“ (D3 S) */
    await page.locator('#host-sp #exportFold > summary').click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#host-sp #csv').click()]);
    expect(dl.suggestedFilename()).toBe('supplements_medikamente.csv');
  });
});

/* =============================================================================================================================
   Ziele
   ============================================================================================================================= */
test.describe('Ziele (zl)', () => {
  test('Karten ohne Aktionsleiste: Tipp auf die Karte öffnet das Aktions-Sheet, Pausieren verschiebt das Ziel; zweistufiges Löschen', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: true });
    await go(page, 'ziele'); await settle(page, 1500);
    const zl = page.locator('#host-zl');
    const cards = zl.locator('#active .gcard');
    await expect(cards.first()).toBeVisible();
    const n = await cards.count();
    expect(n).toBeGreaterThan(1);
    /* keine fünf Knöpfe mehr an der Karte */
    expect(await zl.locator('#active .gcard [data-act="pause"], #active .gcard [data-act="drop"], #active .gcard [data-act="edit"], #active .gcard [data-act="del"]').count()).toBe(0);
    expect(await primaries(page, 'zl')).toBe(1);
    expect(await smallTargets(page, 'zl'), 'Tippziele').toEqual([]);
    await noHScroll(page, 'Ziele');
    await shot(page, 'ziele');
    /* Tipp auf die Karte */
    const title = (await cards.first().locator('h3').textContent()).trim();
    await cards.first().click({ position: { x: 24, y: 24 } });
    const sheet = zl.locator('.sheet[aria-modal]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('h2')).toHaveText(title);
    await expect(sheet.locator('[data-act]')).toHaveText(['Bearbeiten', 'Pausieren', 'Als erreicht abschließen', 'Verwerfen', 'Löschen']);
    expect(await smallTargets(page, 'zl'), 'Tippziele im Sheet').toEqual([]);
    await shot(page, 'ziele-sheet', false);
    /* Pausieren: Sheet zu, Karte wandert nach „Abgeschlossen & pausiert“ */
    await sheet.locator('[data-act="pause"]').click();
    await expect(sheet).toHaveCount(0);
    await expect(zl.locator('#active .gcard')).toHaveCount(n - 1);
    await expect(zl.locator('#closedBox')).toBeVisible();
    await zl.locator('#closedBox > summary').click();
    await expect(zl.locator('#closed .gcard', { hasText: title })).toBeVisible();
    await expect(zl.locator('#closed .gcard', { hasText: title })).toContainText('Pausiert');
    /* Wieder aktivieren über „Aktionen“ */
    await zl.locator('#closed .gcard', { hasText: title }).locator('[data-act="menu"]').click();
    await expect(sheet.locator('[data-act]')).toHaveText(['Bearbeiten', 'Wieder aktivieren', 'Löschen']);
    await sheet.locator('[data-act="activate"]').click();
    await expect(zl.locator('#active .gcard')).toHaveCount(n);
    /* Löschen: erster Tipp schärft, Escape schließt ohne zu löschen */
    await zl.locator('#active .gcard').last().click({ position: { x: 24, y: 24 } });
    await sheet.locator('[data-act="del"]').click();
    await expect(sheet.locator('[data-act="del"]')).toContainText('Wirklich löschen');
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(zl.locator('#active .gcard')).toHaveCount(n);
    /* Bearbeiten öffnet das Formular (Tap-Tiefe 2: Karte, Bearbeiten) */
    await zl.locator('#active .gcard').first().click({ position: { x: 24, y: 24 } });
    await sheet.locator('[data-act="edit"]').click();
    await expect(zl.locator('#form')).toBeVisible();
    await expect(zl.locator('#formTitle')).toHaveText('Ziel bearbeiten');
    expect(errors).toEqual([]);
  });

  test('leere Datenbank: ein Leerzustand mit der Primäraktion, „Neues Ziel“ in der Kopfzeile ist dann zurückgenommen', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: false });
    await go(page, 'ziele'); await settle(page, 1200);
    const zl = page.locator('#host-zl');
    expect(await empties(page, 'zl')).toBe(1);
    expect(await primaries(page, 'zl')).toBe(1);
    await expect(zl.locator('#newGoal')).toHaveClass(/ghost/);
    await zl.locator('#newGoal').click();     /* Kopfzeile bleibt bedienbar (design.spec) */
    await expect(zl.locator('#form')).toBeVisible();
    await shot(page, 'ziele-leer');
    expect(errors).toEqual([]);
  });
});

/* =============================================================================================================================
   Fotos
   ============================================================================================================================= */
test.describe('Fotos (fo)', () => {
  test('Fotos: Hauptaktion „Foto aufnehmen“ steht oben (Tap-Tiefe 0), Anleitung in <details>, eine Primäraktion, Tippziele', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, { fixture: false });
    await go(page, 'fotos'); await settle(page, 1200);
    const fo = page.locator('#host-fo');
    await expect(fo.locator('#foCam')).toBeVisible();
    const box = await fo.locator('#foCam').boundingBox();
    expect(box.y + box.height, 'Foto aufnehmen im ersten Viewport').toBeLessThan(700);
    await expect(fo.locator('#capurl')).toHaveCount(0);
    await expect(fo.locator('.tips').first()).not.toHaveAttribute('open', '');
    expect(await primaries(page, 'fo')).toBe(1);
    expect(await empties(page, 'fo')).toBeLessThanOrEqual(1);
    expect(await smallTargets(page, 'fo'), 'Tippziele').toEqual([]);
    await fo.locator('.tips > summary').first().click();
    await expect(fo.locator('.tips').first()).toHaveAttribute('open', '');
    await noHScroll(page, 'Fotos');
    await shot(page, 'fotos');
    expect(errors).toEqual([]);
  });
});

/* =============================================================================================================================
   Querschnitt: kein Querscroll, Tippziele, Primäraktion in allen Startansichten dieses Pakets, leere Datenbank ohne Konsolenfehler
   ============================================================================================================================= */
test.describe('Querschnitt B3', () => {
  test('Startansichten Coach, Ziele, Supplements, Fotos: kein Querscroll bei 320/360/375, höchstens ein .empty, höchstens eine Primäraktion (leere Datenbank)', async ({ page }) => {
    test.setTimeout(150000);
    const errors = await start(page, { fixture: false });
    await ready(page);
    const pane = { coach: 'co', ziele: 'zl', supplements: 'sp', fotos: 'fo' };
    for (const [tok, p] of Object.entries(pane)) {
      await go(page, tok); await settle(page, 1300);
      for (const w of [320, 360, 375]) { await page.setViewportSize({ width: w, height: 812 }); await settle(page, 250); await noHScroll(page, `${tok} bei ${w}`); }
      await page.setViewportSize({ width: 375, height: 812 });
      expect(await empties(page, p), `.empty in ${tok}`).toBeLessThanOrEqual(1);
      expect(await primaries(page, p), `Primäraktionen in ${tok}`).toBeLessThanOrEqual(1);
      expect(await smallTargets(page, p), `Tippziele in ${tok}`).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
});
