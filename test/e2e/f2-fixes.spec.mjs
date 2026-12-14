/* F2-Befunde aus dem Emulator-Test: Hinweise in der Sprache der Oberfläche (F2), Einnahmezeiten (F3), Report-PDF-Breite (F4), Datum/Dateiname (F5), App-Sperre erkennt nachträglich eingerichtete Biometrie (F6).
   Synthetische Daten (test/fixtures/export-sample.json), kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';
import { today } from '../helpers/c-helpers.mjs';

const TODAY = today();
/* Zeitraum unter 190 Tagen (sonst Monatsmittel statt Wochenmittel): fester Start 2026-05-01 wurde am 07.11.2026 zu lang */
const VON = (() => { const d = new Date(TODAY + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 180); return d.toISOString().slice(0, 10); })();

async function start(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.report && BL.snapshot);
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}

test.describe('F4: Report-PDF passt in die Seitenbreite', () => {
  for (const lang of ['de', 'en']) {
    test('A4-PDF (' + lang + '): Tabelle Wochenmittel zeigt die letzte Spalte vollständig', async ({ page }) => {
      await start(page);
      await loadFixture(page);
      await page.waitForFunction(() => window.BL && BL.report && BL.store);
      const html = await page.evaluate(async ([von, bis, lg]) => { return (await BL.report.create({ von, bis, lang: lg })).html; }, [VON, TODAY, lang]);
      const head = await page.evaluate(async ([lg]) => { await BL.i18n.load(lg); return BL.t('report.vital.wochenmittel', null, lg); }, [lang]);
      expect(html).toContain(head);
      const p2 = await page.context().newPage();
      await p2.setContent(html, { waitUntil: 'load' });
      await p2.emulateMedia({ media: 'print' });
      await p2.setViewportSize({ width: 794, height: 1123 });
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blpdf-'));
      const file = path.join(dir, 'r.pdf');
      await p2.pdf({ path: file, format: 'A4', printBackground: true });
      if (process.env.F2_KEEP) fs.copyFileSync(file, process.env.F2_KEEP + '-' + lang + '.pdf');
      const txt = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
      /* kein Wort darf rechts über den Satzspiegel (Seite minus Rand) hinausragen; nichts wird abgeschnitten */
      const bbox = execFileSync('pdftotext', ['-bbox', file, '-'], { encoding: 'utf8' });
      const pw = Number(/<page width="([\d.]+)"/.exec(bbox)[1]);
      const xs = Array.from(bbox.matchAll(/xMax="([\d.]+)"/g)).map((m) => Number(m[1]));
      expect(Math.max(...xs)).toBeLessThanOrEqual(pw - 25);
      /* letzte Spalte der Wochenmittel-Tabelle (Blutdruck) steht im Text */
      const bpHead = await page.evaluate(([lg]) => BL.t('report.vital.bp', null, lg), [lang]);
      const flat = txt.replace(/\s+/g, ' ');
      const i = flat.indexOf(head);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(flat.slice(i, i + 700)).toContain(bpHead.split(' ')[bpHead.split(' ').length - 1]);
      await p2.close();
    });
  }
});

/* ---------------- F2: Hinweise in der Sprache der Oberfläche ---------------- */
const GERMAN = /Vorwoche|Referenzbereich|Letzter Wert|Abnahme am|Messung|Nächten|Letzter Abruf|Körperdaten|gesunken|erhöht|Einheit war|Minuten Zone/;
test.describe('F2: Hinweise (Signale) mit Schlüssel und Parametern', () => {
  test('Deutsch: aus den signal.*-Teilen gebauter Text entspricht dem gespeicherten deutschen Text; Snapshot behält titel/text/sev/quelle', async ({ page }) => {
    const errors = await start(page);
    await loadFixture(page);
    await page.waitForFunction(() => window.BL && BL.snapshot && BL.store);
    const r = await page.evaluate(async () => {
      const d = await BL.snapshot.build();
      return { lang: BL.i18n.lang(), sig: d.signale.map((s) => ({ s, v: BL.snapshot.sigView(s, 'de', true) })) };
    });
    expect(r.lang).toBe('de');
    expect(r.sig.length).toBeGreaterThan(2);
    for (const { s, v } of r.sig) {
      expect(typeof s.titel).toBe('string'); expect(typeof s.text).toBe('string'); expect(['bad', 'warn', 'ok']).toContain(s.sev); expect(typeof s.quelle).toBe('string');
      if (!s.key) continue;
      expect(s.key).toMatch(/^signal\./);
      expect(v.text.replace(/\u2212/g, '-'), s.key).toBe(s.text.replace(/\u2212/g, '-'));
      expect(v.titel, s.key).toBe(s.titel);
    }
    expect(errors).toEqual([]);
  });

  test.describe('Englisch (Systemsprache)', () => {
    test.use({ locale: 'en-US' });
    test('Heute zeigt die Hinweise englisch, Zahlen nach Sprache; alle Schlüssel in en vorhanden', async ({ page }) => {
      /* feste Uhr: Beispieldaten enden Anfang November 2026; mit späterer echter Uhr käme ein zweiter Hinweis („Gesundheitsdaten verbinden“) und die Hinweiszeile wäre nicht eindeutig */
      await page.clock.setFixedTime(new Date('2026-11-04T12:00:00+01:00'));
      const errors = await start(page);
      await loadFixture(page);
      await page.waitForFunction(() => window.BL && BL.snapshot && BL.i18n && BL.i18n.lang() === 'en');
      const r = await page.evaluate(async () => {
        await BL.i18n.ready;
        const d = await BL.snapshot.build();
        // synthetische Signale für jeden Schlüssel (Zahlen mit Dezimalstellen, Datum, Bereich, Plural)
        const N = (v, d, s) => ({ v, d: d || 0, ...(s ? { s: 1 } : {}) });
        const syn = [
          { key: 'signal.rhr.up', p: { m: N(61), diff: N(5), prev: N(56) } },
          { key: 'signal.hrv.down', p: { m: N(44), pct: N(19), prev: N(54) } },
          { key: 'signal.sleep.low', p: { m: N(5.5, 1), n: 6 } }, { key: 'signal.sleep.ok', p: { m: N(7.4, 1), n: 7 } },
          { key: 'signal.bp.high', p: { sys: N(141), dia: N(88), n: 1 } }, { key: 'signal.bp.high', p: { sys: N(141), dia: N(88), n: 4 } },
          { key: 'signal.weight.toward', p: { m: N(80.2, 1), dw: N(-0.3, 1, true) } }, { key: 'signal.weight.toward.z', p: { m: N(80.2, 1), dw: N(-0.3, 1, true), z: N(75, 1) } },
          { key: 'signal.weight.against', p: { m: N(80.2, 1), dw: N(0.4, 1, true) } }, { key: 'signal.weight.against.z', p: { m: N(80.2, 1), dw: N(0.4, 1, true), z: N(75, 1) } },
          { key: 'signal.weight.holdwarn', p: { m: N(80.2, 1), dw: N(0.7, 1, true) } }, { key: 'signal.weight.hold', p: { m: N(80.2, 1) } },
          { key: 'signal.stale.days', p: { n: 3, b: 'Body' } }, { key: 'signal.stale.date', p: { dt: { dt: '2026-10-30' } } },
          { key: 'signal.z2.low', p: { n: 40, goal: 150 } }, { key: 'signal.nosession', p: { dt: { dt: '2026-10-24' } } },
          { key: 'signal.bw.hi', p: { wert: { v: 124.5, d: 1, q: '' }, unit: 'mg/dl', ref: { lo: 70, hi: 116 }, src: 'Labor', dt: { dt: '2026-10-24' } } },
          { key: 'signal.bw.lo', p: { wert: { v: 3.2, d: 1, q: '<' }, unit: 'ng/ml', ref: { lo: null, hi: 5 }, src: 'Richtwert', dt: { dt: '2026-10-24' } }, mid: 'xyz' }
        ].map((s) => ({ ...s, titel: 'DE-TITEL', text: 'DE-TEXT', sev: 'warn', quelle: 'Training' }));
        return { real: d.signale.filter((s) => s.key).map((s) => ({ key: s.key, v: BL.snapshot.sigView(s) })), syn: syn.map((s) => ({ key: s.key, v: BL.snapshot.sigView(s) })) };
      });
      expect(r.real.length).toBeGreaterThan(1);
      for (const x of [...r.real, ...r.syn]) {
        expect(x.v.text, x.key).not.toMatch(GERMAN);
        expect(x.v.text, x.key).not.toContain('DE-TEXT');
        expect(x.v.text, x.key).not.toMatch(/[{}]/);
        if (!x.key.startsWith('signal.bw.')) { expect(x.v.titel, x.key).not.toContain('DE-TITEL'); }
      }
      const byKey = Object.fromEntries(r.syn.map((x) => [x.key + ':' + x.v.text.length, x.v]));
      const text = (k, i = 0) => r.syn.filter((x) => x.key === k)[i].v.text;
      expect(text('signal.hrv.down')).toBe('Avg 44 ms, 19 % lower than the week before (avg 54 ms).');
      expect(text('signal.bp.high', 0)).toContain('from 1 reading');
      expect(text('signal.bp.high', 1)).toContain('from 4 readings');
      expect(text('signal.weight.toward')).toContain('-0.3 kg'.replace('-', '-'));   // Intl-Minuszeichen kann abweichen
      expect(text('signal.weight.against')).toContain('+0.4 kg');
      expect(text('signal.bw.hi')).toBe('Latest value 124.5 mg/dl is above the reference range (70–116, lab), drawn on 10/24');
      expect(text('signal.bw.lo')).toContain('<3.2 ng/ml'.replace('<3.2', '<3.2'));
      expect(text('signal.bw.lo')).toContain('(< 5, guideline value)');
      expect(text('signal.stale.days')).toBe('Last sync 3 days ago. Open "Body" and tap "Sync now".');   // Nachprüfung 1.8.0 N-2: Bereichsname als Platzhalter
      expect(text('signal.stale.date')).toBe('The latest body data is from 10/30.');
      // Anzeige in Heute
      await page.evaluate(() => { BL.nav.go('uebersicht'); (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); else if (n < 100) setTimeout(() => o(n + 1), 50); })(0); });
      /* D2: Hinweiszeile auf Heute, alle Hinweise im Blatt */
      await page.locator('#host-ov #hintBox .bl2-hint').click({ timeout: 15000 });
      await expect(page.locator('#host-ov .sig-sheet .signal').first()).toBeVisible({ timeout: 15000 });
      const shown = await page.locator('#host-ov .sig-sheet').innerText();
      expect(shown).not.toMatch(GERMAN);
      expect(errors).toEqual([]);
    });

    test('Hauttemperatur-Hinweis und Einnahmezeiten in Profil & Mehr sind englisch, Datum nach Sprache, Dateiname sprachneutral', async ({ page }) => {
      const errors = await start(page);
      await loadFixture(page);
      await page.waitForFunction(() => window.BL && BL.i18n && BL.i18n.lang() === 'en' && BL.report && BL.intake);
      const r = await page.evaluate(async () => {
        await BL.i18n.ready;
        return { skin: BL.t('Hauttemperatur: vom Gerät nicht verfügbar'), zeiten: ['Morgens', 'Mittags', 'Pre-Workout', 'Post Workout', 'Sleep', 'Eigene Zeit'].map((z) => BL.intake.zeitLabel(z)), file: BL.report.filename({ bis: '2026-11-03' }, 'pdf') };
      });
      expect(r.skin).toBe('Skin temperature: not available from the device');
      expect(r.zeiten.slice(0, 2)).toEqual(['Morning', 'Midday']);
      expect(r.zeiten[5]).toBe('Eigene Zeit');
      expect(r.file).toBe('baseline-report-2026-11-03.pdf');
      // Profil & Mehr: Untertitel der Supplements-Zeile und des Arzt-Reports
      await page.evaluate(() => BL.nav.go('profil'));
      const row = page.locator('#host-pr [data-row="supplements"]').first();
      await expect(row).toBeVisible({ timeout: 15000 });
      await expect.poll(async () => (await row.innerText()), { timeout: 15000 }).toMatch(/active/);
      const txt = await row.innerText();
      expect(txt).not.toMatch(/Morgens|Mittags|Pre-Workout|Post Workout|Sleep\b(?!ing)/);
      expect(errors).toEqual([]);
    });
  });
});

/* ---------------- F5: Arzt-Report-Zeile in Mehr: Datum nach Sprache ---------------- */
test.describe('F5: Datum der Arzt-Report-Zeile', () => {
  test.use({ locale: 'en-US' });
  test('Profil & Mehr zeigt das Datum des letzten Reports lokalisiert', async ({ page }) => {
    const errors = await start(page);
    await loadFixture(page);
    await page.waitForFunction(() => window.BL && BL.i18n && BL.i18n.lang() === 'en' && BL.report);
    await page.evaluate(async () => { await BL.i18n.ready; await BL.report.create({ von: '2026-05-01', bis: '2026-11-03', lang: 'en' }); });
    await page.evaluate(() => BL.nav.go('profil'));
    const row = page.locator('#host-pr [data-ext="report"] .row', { hasText: /Doctor report/ }).first();
    await expect(row).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => (await row.innerText()), { timeout: 15000 }).toMatch(/last 11\/03\/2026/i);
    expect(await row.innerText()).not.toContain('2026-11-03');
    expect(errors).toEqual([]);
  });
});

/* ---------------- F6: App-Sperre prüft Biometrie beim Öffnen der Seite und bei resume neu ---------------- */
async function simBio(page, { type = 1, enrolled = true, secure = true } = {}) {
  await page.evaluate(async (o) => {
    await Cap.BiometricAuth.setBiometryType(o.type);
    await Cap.BiometricAuth.setBiometryIsEnrolled(o.enrolled);
    await Cap.BiometricAuth.setDeviceIsSecure(o.secure);
  }, { type, enrolled, secure });
}
test.describe('F6: Sicherheit erkennt nachträglich eingerichtete Biometrie', () => {
  test('resume und erneutes Öffnen der Seite aktualisieren den Hinweis', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.lock && BL.store && BL.nav && BL.backup);
    await simBio(page, { enrolled: false, secure: false });
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'ext-sicherheit' }));
    const info = page.locator('#host-st #lkBioInfo');
    await expect(info).toContainText('weder Biometrie noch eine Bildschirmsperre');
    // im System Fingerabdruck einrichten, zurück in die App (resume): Hinweis ändert sich ohne Neustart
    await simBio(page, { enrolled: true, secure: true });
    await page.evaluate(() => BL.emit('app:resume'));
    await expect(info).toContainText('Biometrie ist eingerichtet');
    // nur Geräte-PIN: Seite verlassen, im System ändern, Seite wieder öffnen
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'sprache' }));
    await simBio(page, { enrolled: false, secure: true });
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'ext-sicherheit' }));
    await expect(info).toContainText('Geräte-PIN wird verwendet');
    expect(errors).toEqual([]);
  });
});
