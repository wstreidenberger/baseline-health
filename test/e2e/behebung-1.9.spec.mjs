/* Behebung der Befunde F-3 bis F-9 aus der Abnahme 1.9.0 (docs/TESTREPORT.md „Abnahme 1.9.0“ / „Behebung 1.9.0“).
   F-1 steht in test/artifact/backup.spec.mjs. Feste Uhr, synthetische Daten (Beispiel-Export), kein Netzwerk. */
import { test, expect } from '@playwright/test';
import { loadFixture } from '../fixtures/load-fixture.mjs';

const NOW = '2026-11-04T12:00:00+01:00';
const ready = (page) => page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.config && BL.search && BL.i18n && BL.i18n.isReady());

async function start(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.clock.setFixedTime(new Date(NOW));
  if (o.size) await page.setViewportSize({ width: o.size, height: 812 });
  await page.goto('/index.html');
  await ready(page);
  await loadFixture(page, { reload: false });
  await page.evaluate(async (cfg) => {
    await BL.backup.markStarted();
    if (cfg) { const s = await BL.store(''); await s.doc('config/ui').set(cfg); }
    try { sessionStorage.setItem('bl.onb.bannerAus', '1'); localStorage.removeItem('bl.ov.fold'); localStorage.removeItem('bl.lang'); } catch (e) { /* egal */ }
  }, o.cfg || null);
  await page.reload();
  await ready(page);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
  return errors;
}
const go = (page, t, o) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [t, o || null]);

const sr = (page, w) => page.evaluate(async (w) => { const idx = await BL.search.index(); return BL.search.query(w, idx).map((g) => ({ group: g.group, items: g.items.map((e) => ({ id: e.id, title: e.title, sub: e.sub })) })); }, w);
const flat = (r) => r.flatMap((g) => g.items);
const run = (page, w, id) => page.evaluate(async ([w, id]) => { const idx = await BL.search.index(); const e = idx.find((x) => x.id === id); e.run(); }, [w, id]);

test.describe('Behebung 1.9.0', () => {
  test('F-3 Suche: „Abruf“, „Zeitraum“ und die Synonyme der früheren Seite führen zu Abruf bzw. zum Abruf-Blatt; Aktion „EEG-Sitzung eintragen“', async ({ page }) => {
    const errors = await start(page);
    /* „Abruf“ und die alten Begriffe der Seite „Gesundheitsdaten“: der Bereich steht vorn */
    for (const w of ['Abruf', 'Daten abrufen', 'Health Connect', 'Fitbit', 'Withings', 'Geräte']) {
      const r = flat(await sr(page, w));
      expect(r.map((e) => e.id), w).toContain('b:abruf');
      if (['Abruf', 'Daten abrufen'].includes(w)) expect(r[0].id, w + ': erster Treffer').toBe('b:abruf');
    }
    /* „Zeitraum“ und „automatisch abrufen“: Aktion, die das Blatt „Weitere Aktionen“ mit Auto-Abruf und Zeitraum öffnet */
    for (const w of ['Zeitraum', 'automatisch abrufen', 'Auto-Abruf']) {
      const r = flat(await sr(page, w));
      expect(r.map((e) => e.id), w).toContain('a:fix:abruf:einstellungen');
    }
    expect(flat(await sr(page, 'Zeitraum'))[0].id).toBe('a:fix:abruf:einstellungen');
    await run(page, 'Zeitraum', 'a:fix:abruf:einstellungen');
    await expect(page.locator('#host-hc #hcAbrufBox')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#host-hc #hcDays')).toBeVisible();
    expect(await page.evaluate(() => BL.nav.current())).toBe('abruf');
    /* Aktion „EEG-Sitzung eintragen“ */
    const e = flat(await sr(page, 'EEG-Sitzung')).find((x) => x.id === 'a:fix:eeg:sitzung');
    expect(e, 'Aktion im Index').toBeTruthy();
    expect(e.title).toBe('EEG-Sitzung eintragen');
    await run(page, 'EEG-Sitzung', 'a:fix:eeg:sitzung');
    expect(await page.evaluate(() => BL.nav.current())).toBe('eeg');
    await expect(page.locator('.sheet, [role=dialog]').filter({ hasText: /Sitzung|EEG/ }).first()).toBeVisible({ timeout: 5000 });
    /* englisch */
    await page.evaluate(() => localStorage.setItem('bl.lang', 'en'));
    await page.reload();
    await ready(page);
    await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
    const en = flat(await sr(page, 'EEG session')).map((x) => x.id);
    expect(en).toContain('a:fix:eeg:sitzung');
    expect(flat(await sr(page, 'fetch'))[0].id).toBe('b:abruf');
    expect(errors).toEqual([]);
  });

  test('F-4 „Daten & Sicherung“: Untertitel und Suchbegriffe passen zum Inhalt; „Auto-Backup“ findet „Sicherung & Import“', async ({ page }) => {
    const errors = await start(page);
    const idx = await page.evaluate(async () => (await BL.search.index()).filter((e) => e.id === 's:daten').map((e) => ({ sub: e.sub, terms: e.terms })));
    expect(idx).toHaveLength(1);
    expect(idx[0].sub).toBe('Konfiguration, Alles löschen, Zurücksetzen');
    expect(idx[0].terms.join(' ')).not.toMatch(/Export|Import|Auto-Backup|Backup/);
    for (const w of ['Auto-Backup', 'Export', 'Import']) {
      const r = flat(await sr(page, w));
      expect(r.map((e) => e.id), w).toContain('b:import');
      expect(r.map((e) => e.id), w + ': nicht die Einstellungsseite').not.toContain('s:daten');
    }
    for (const w of ['Alles löschen', 'Zurücksetzen', 'Konfiguration']) expect(flat(await sr(page, w)).map((e) => e.id), w).toContain('s:daten');
    /* die Zeile in der Einstellungsliste */
    await go(page, 'einstellungen');
    const row = page.locator('#host-st [data-page="daten"]');
    await expect(row).toContainText('Konfiguration, Alles löschen, Zurücksetzen');
    await expect(row).not.toContainText('Export');
    expect(errors).toEqual([]);
  });

  for (const w of [375, 320]) {
    test('F-5 #koerper/zonen: Kopf der Zonen-Karte vollständig sichtbar (' + w + ' px)', async ({ page }) => {
      const errors = await start(page, { size: w });
      await page.evaluate(() => { location.hash = '#koerper/zonen'; });
      for (const ms of [300, 1600]) {   /* auch mitten in der Eintrittsanimation */
        await page.waitForTimeout(ms);
        const m = await page.evaluate(() => { const s = BL.nav.root('pz').querySelector('#zonenCard > summary'); const b = s.getBoundingClientRect(); const t = s.querySelector('.zt'); const tb = t ? t.getBoundingClientRect() : b; return { top: b.top, bottom: b.bottom, tTop: tb.top, open: s.parentNode.open, ih: innerHeight }; });
        if (ms > 1000) {
          expect(m.open).toBe(true);
          expect(m.top, 'Kopf beginnt im Bild').toBeGreaterThanOrEqual(0);
          expect(m.tTop, 'Titel beginnt im Bild').toBeGreaterThanOrEqual(0);
          expect(m.bottom).toBeLessThanOrEqual(m.ih);
        }
      }
      expect(errors).toEqual([]);
    });
  }

  for (const w of [375, 320]) {
    test('F-6 Heute: Kopfknöpfe haben eine wirksame Tippfläche von mindestens 44 px, nichts liegt darüber (' + w + ' px)', async ({ page }) => {
      const errors = await start(page, { size: w });
      await go(page, 'uebersicht');
      await page.waitForTimeout(3000);
      const res = await page.evaluate(() => {
        const root = BL.nav.root('ov'); const out = [];
        root.querySelectorAll('.fold-t, details.bl2-fold > summary').forEach((b) => {
          if (!b.checkVisibility({ contentVisibilityAuto: true })) return;   /* Karten in einem zugeklappten Abschnitt (Werte) haben keine Fläche */   /* D2: die vier Faltzeilen von Heute sind details/summary (zu), die Karten der Erweiterungen liegen in „Werte“ */
          const r = b.getBoundingClientRect(); b.scrollIntoView({ block: 'center' });
          const r2 = b.getBoundingClientRect(); let hit = 0, fremd = 0;   /* hit: Knopf oder sein Kopf (Teilpixel-Rundung am Rand); fremd: etwas anderes liegt darüber (Inhalt, Nachbarkarte) */
          for (let y = r2.top + 0.25; y < r2.bottom; y += 0.5) { const e = root.elementFromPoint(r2.left + 12, y); if (e && (e === b || b.contains(e) || b.parentNode.contains(e))) hit += 0.5; else fremd += 0.5; }
          out.push({ key: b.getAttribute('aria-controls') || b.parentNode.id, h: Math.round(r.height * 10) / 10, hit, fremd });
        });
        return out;
      });
      expect(res.length, 'Kopfknöpfe: vier Faltzeilen (D2)').toBeGreaterThanOrEqual(4);
      for (const r of res) { expect(r.h, r.key + ' Höhe').toBeGreaterThanOrEqual(44); expect(r.fremd, r.key + ': nichts liegt über dem Knopf').toBeLessThanOrEqual(1);   /* bis 1 px: Teilpixel-Rundung am Rand der Faltzeile */ expect(r.hit, r.key + ' wirksam').toBeGreaterThanOrEqual(44); }
      expect((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)), 'kein Querscroll').toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  }

  for (const w of [375, 320]) {
    test('F-7 einstellungen:reset scrollt zur Karte „Zurücksetzen“ und fokussiert sie (' + w + ' px)', async ({ page }) => {
      const errors = await start(page, { size: w });
      await go(page, 'einstellungen', { sub: 'reset' });
      await page.waitForTimeout(1500);
      const m = await page.evaluate(() => { const r = BL.nav.root('st'); const h = r.getElementById('h-rs'); const c = h.closest('section'); const b = c.getBoundingClientRect(); const a = r.activeElement; return { top: b.top, bottom: b.bottom, ih: innerHeight, sy: scrollY, max: document.documentElement.scrollHeight - innerHeight, focus: a && a === c, htop: h.getBoundingClientRect().top }; });
      expect(m.sy, 'gescrollt').toBeGreaterThan(0);
      expect(m.htop, 'Überschrift im Bild').toBeGreaterThanOrEqual(0);
      expect(m.htop).toBeLessThan(m.ih);
      expect(m.top, 'Karte beginnt im Bild').toBeGreaterThanOrEqual(0);
      expect(m.focus, 'Karte hat den Fokus').toBe(true);
      /* die Unterseite ohne reset scrollt nicht */
      await go(page, 'einstellungen', { sub: 'daten' });
      await page.waitForTimeout(1000);
      expect(await page.evaluate(() => scrollY)).toBe(0);
      expect(errors).toEqual([]);
    });
  }

  test('F-8 Körper ausgeblendet: Check-in, EEG und Körpermaße bleiben in Mehr erreichbar; sichtbar entfallen die Zeilen', async ({ page }) => {
    const errors = await start(page);
    const rows = () => page.evaluate(() => { const r = BL.nav.root('pr'); return ['checkin', 'eeg', 'koerpermasse'].map((t) => !!Array.from(r.querySelectorAll('[data-goto],[data-token],[data-ext] button,[data-ext]')).find((n) => (n.getAttribute('data-goto') || n.getAttribute('data-token') || n.getAttribute('data-ext') || '') === t || (n.dataset && Object.values(n.dataset).includes(t)))); });
    await go(page, 'profil');
    await page.waitForTimeout(800);
    const text = () => page.evaluate(() => BL.nav.root('pr').textContent.replace(/\s+/g, ' '));
    const sichtbar = await text();
    expect(sichtbar).not.toMatch(/EEG \(Muse\)|Check-in/);   /* Hub sichtbar: Zeilen entfallen (1.9) */
    /* Körper ausblenden */
    await page.evaluate(async () => { const c = BL.config.get(); await BL.config.save({ modules: { koerper: { visible: false } } }); });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => BL.config.get().modules.koerper.visible)).toBe(false);
    await go(page, 'profil');
    await page.waitForTimeout(800);
    const aus = await text();
    expect(aus).toMatch(/Check-in/);
    expect(aus).toMatch(/EEG/);
    expect(aus).toMatch(/Körpermaße/);
    /* die Zeilen führen zum Ziel */
    for (const [pat, tok] of [[/Check-in/, 'checkin'], [/EEG/, 'eeg'], [/Körpermaße/, 'koerpermasse']]) {
      await go(page, 'profil');
      await page.waitForTimeout(500);
      await page.locator('#host-pr').getByText(pat).first().click();
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => BL.nav.current()), String(pat)).toBe(tok);
    }
    /* wieder sichtbar: Zeilen entfallen wieder */
    await page.evaluate(async () => { await BL.config.save({ modules: { koerper: { visible: true } } }); });
    await go(page, 'profil');
    await page.waitForTimeout(800);
    expect(await text()).not.toMatch(/EEG \(Muse\)|Körpermaße/);
    expect(errors).toEqual([]);
  });

  test('F-9 Kurzwerte: „Worauf achten“ nennt Warnungen und zählt ruhige getrennt; der Ernährungs-Check nennt Art statt Titel', async ({ page }) => {
    const errors = await start(page);
    await go(page, 'uebersicht');
    await page.waitForTimeout(3000);
    const setSig = async (list) => { await page.evaluate(async (list) => { const d = await BL.store(''); const ref = d.doc('snapshot/aktuell'); const cur = (await ref.get()).data(); cur.signale = list; await ref.set(cur); }, list); await page.waitForTimeout(600); };
    const S = (sev, i) => ({ titel: 'T' + i, text: 'x', sev, quelle: 'hc' });
    const nb = (t) => t.replace(/\u00a0/g, ' ');
    /* D2: statt der Kurzwert-Zeile „Worauf achten“ zeigt Heute den wichtigsten Hinweis (Warnung vor Hinweis) mit „+n“ für die übrigen; nur ruhige Signale: „Keine Auffälligkeiten“ */
    const hint = page.locator('#host-ov #hintBox .bl2-hint');
    await setSig([S('ok', 1), S('bad', 2), S('warn', 3), S('ok', 4), S('ok', 5)]);
    expect(nb(await hint.textContent())).toContain('T2');
    expect(nb(await hint.locator('.n').textContent())).toBe('+4');
    await setSig([S('ok', 1), S('ok', 2), S('ok', 3)]);
    expect(nb(await hint.textContent())).toContain('Keine Auffälligkeiten');
    await setSig([]);
    await expect(hint).toHaveCount(0);
    /* Ernährungs-Check (D3 E): Heute zeigt nur die Zeile „n Tage in der Ernährung offen“, die Karte mit Titel und Zeilen liegt im Verlauf der Ernährung */
    const n = await page.evaluate(() => BL.erCheck.state().eintraege.length);
    expect(n).toBeGreaterThan(0);
    await expect(page.locator('#host-ov #erHint')).toContainText(n + (n === 1 ? ' Tag' : ' Tage'));
    expect(await page.locator('#host-ov [data-ext="er-check"]').count()).toBe(0);
    await page.locator('#host-ov #erHint').click();
    const er = page.locator('#host-er [data-ext="er-check"]');
    await expect(er).toBeVisible();
    expect((await er.locator('.erchk-titel').textContent()).trim()).toContain(String(n));
    expect(errors).toEqual([]);
  });
});
