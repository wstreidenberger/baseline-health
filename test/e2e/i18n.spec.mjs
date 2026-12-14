/* Mehrsprachigkeit, Einheiten und Einstellungs-Verdrahtung (PLAN-STUFE2 F8, Abnahme; Besitzer C2).
   Geprüft: Systemsprache als Standard (de-DE und en-US), Sprachwahl in Einstellungen -> Sprache & Einheiten (Liste mit Review-Status, Neuladen, bleibt erhalten,
   „Systemsprache (automatisch)“), vollständige englische Hülle (Dock, App-Bar, Heute, Profil & Mehr, alle Einstellungs-Unterseiten, Import-Erststart), lang-Attribut,
   Schriften latin-ext und cyrillic, Einheiten (Gewicht lb), Schalter „Einfache Einträge direkt speichern“, Export-Passwort und Billing-Knöpfe (nur mit Unterbau),
   Erweiterungspunkt settings:sections, Heute-Abschnitt Longevity, Coach-Sprachzeile. Alles mit leerer Datenbank oder dem synthetischen Beispiel-Export. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { loadFixture } from '../fixtures/load-fixture.mjs';
import { mergeI18n } from '../../build/i18n-merge.mjs';
import { setMock, openCoach, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/c2');
fs.mkdirSync(OUT, { recursive: true });

/** App öffnen: leere Datenbank, Erststart beendet, Heute sichtbar. opts.lang setzt eine feste Sprache (bl.lang) vor dem Neuladen. */
async function openApp(page, opts = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.i18n);
  if (opts.fixture) await loadFixture(page, { reload: false });
  else await page.evaluate(() => BL.storeAdmin.clearAll());
  await page.evaluate(async (lang) => { await BL.backup.markStarted(); try { localStorage.removeItem('bl.lang'); if (lang) localStorage.setItem('bl.lang', lang); } catch (e) { /* egal */ } }, opts.lang || null);
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup && BL.config);
  await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('uebersicht'); });
  await page.waitForFunction(() => { const r = BL.nav.root('ov'); const s = r && r.getElementById('stand'); return s && s.textContent && !/lädt|loading/.test(s.textContent) && (r.querySelector('#dialBox .h3-kopf') || {}).textContent; }, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  return errors;
}
const go = (page, tok, opts) => page.evaluate(([t, o]) => BL.nav.go(t, o || undefined), [tok, opts || null]);
const dockLabels = (page) => page.evaluate(() => Array.from(document.querySelectorAll('#tabs .dk span')).map((s) => s.textContent.trim()));
const htmlLang = (page) => page.evaluate(() => document.documentElement.getAttribute('lang'));
const appTitle = (page) => page.evaluate(() => document.querySelector('#brand .mark, #brand')?.textContent.trim());

/** Alle sichtbaren Textknoten und Attributtexte der Hülle und der gestarteten Module (Shadow-Roots) */
const visibleTexts = (page) => page.evaluate(() => {
  const out = new Set();
  const roots = [document];
  document.querySelectorAll('.host').forEach((h) => { if (h.shadowRoot && !h.hidden) roots.push(h.shadowRoot); });
  for (const root of roots) {
    const w = document.createTreeWalker(root, 4); let n;
    while ((n = w.nextNode())) { const p = n.parentElement; if (!p || p.closest('script,style,svg,textarea,[data-no-i18n]')) continue; const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t) out.add(t); }
    root.querySelectorAll('[placeholder],[aria-label],[title]').forEach((e) => ['placeholder', 'aria-label', 'title'].forEach((a) => { const v = e.getAttribute(a); if (v) out.add('@' + a + ': ' + v); }));
  }
  return [...out];
});
/** Deutsche Wörter in sonst englischem Text (starke Hinweise; Eigennamen und Technikbegriffe kommen darin nicht vor) */
const GERMAN = /[äöüß]|\b(und|nicht|oder|noch|wird|deine|deinen|deinem|werden|kann|für|bitte|keine|dein|diese|dieser|diesem|Sie|bei|auch|wenn|zum|zur)\b/;
/** Deutsche Rückfalltexte fremder Namensräume, die noch keine englische Entsprechung haben (t("ns.key", params, "deutscher Text") in src/**).
 *  Das sind Lücken der jeweiligen Besitzer (parts/<ns>.en.json), nicht der Hülle; sie stehen im Bericht build/i18n-report.mjs und fallen hier
 *  von selbst weg, sobald die Datei geliefert ist. */
function ausstehendFremd() {
  const en = mergeI18n(ROOT).maps.en;
  const re = /\b[tT]\(\s*"([a-z][a-z0-9]*(?:\.[A-Za-z0-9_\-]+)+)"\s*,\s*(?:null|\{[^{}]*\}|[A-Za-z_.]+)\s*,\s*"((?:[^"\\]|\\.)+)"\s*\)/g;
  const out = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.(js|html)$/.test(f.name)) { const src = fs.readFileSync(p, 'utf8'); let m; while ((m = re.exec(src))) if (!(m[1] in en)) out.push(m[2].replace(/\\(.)/g, '$1')); }
  } };
  walk(path.join(ROOT, 'src'));
  return out.map((x) => new RegExp('^' + x.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[A-Za-z_]\w*\}/g, '.+').replace(/\s+/g, '\\s+') + '$'));
}
const PENDING = ausstehendFremd();
const germanIn = (texts) => texts.filter((t) => GERMAN.test(t) && !/^@?[a-z-]*:? ?(http|baseline-export)/.test(t) && !PENDING.some((r) => r.test(t)));

test.describe('Systemsprache Deutsch (Standard)', () => {
  test('Deutsch ohne Eingriff: lang=de, Dock deutsch, Einstellungsliste mit „Sprache & Einheiten“', async ({ page }) => {
    const errors = await openApp(page);
    expect(await htmlLang(page)).toBe('de');
    expect(await dockLabels(page)).toEqual(['Heute', 'Training', 'Körper', 'Ernährung', 'Coach']);
    expect(await page.evaluate(() => BL.i18n.lang())).toBe('de');
    expect(await page.evaluate(() => BL.i18n.pref())).toBe('auto');
    await go(page, 'einstellungen');
    const rows = await page.evaluate(() => Array.from(BL.nav.root('st').querySelectorAll('#stList .row b, .st-list .row b, [data-page] b')).map((b) => b.textContent.trim()));
    expect(rows).toContain('Sprache & Einheiten');
    expect(errors).toEqual([]);
  });
});

test.describe('Systemsprache Englisch (en-US)', () => {
  test.use({ locale: 'en-US' });

  test('auto folgt navigator.language: Dock, App-Bar, Heute und Einstellungen englisch', async ({ page }) => {
    const errors = await openApp(page);
    expect(await page.evaluate(() => navigator.languages[0])).toBe('en-US');
    expect(await htmlLang(page)).toBe('en');
    expect(await dockLabels(page)).toEqual(['Today', 'Training', 'Body', 'Nutrition', 'Coach']);
    /* D2: auf Heute zeigt die Kopfzeile das Datum (Wochentag, Monat); der Name „Today“ steht im aktiven Dock-Platz */
    expect(await appTitle(page)).toMatch(/^[A-Z][a-z]+day, [A-Z][a-z]+ \d+$/);
    expect(await page.evaluate(() => document.querySelector('#tabs .dk[aria-selected="true"] span').textContent.trim())).toBe('Today');
    const heute = await visibleTexts(page);
    expect(heute).toEqual(expect.arrayContaining(['Your day in order', 'Values', 'Goals', 'Modules', 'Data status'])   /* D2: Titel der Zeitliste und der vier Abschnitte */);
    await go(page, 'einstellungen');
    const t = await visibleTexts(page);
    expect(t).toEqual(expect.arrayContaining(['Home & dock', 'Language & units', 'AI & Cloud', 'About Baseline']));
    expect(errors).toEqual([]);
  });

  test('Hülle vollständig englisch: Heute, Profil & Mehr, jede Einstellungs-Unterseite', async ({ page }) => {
    const errors = await openApp(page);
    const pages = [['uebersicht', null], ['profil', null], ['einstellungen', null]];
    for (const s of ['darstellung', 'sprache', 'profil', 'kicloud', 'gesund', 'premium', 'daten', 'reset', 'ueber']) pages.push(['einstellungen', s]);
    const bad = {};
    for (const [tok, sub] of pages) {
      await go(page, tok, sub ? { sub } : null);
      await page.waitForTimeout(500);
      const g = germanIn(await visibleTexts(page));
      if (g.length) bad[tok + (sub ? '/' + sub : '')] = g.map((x) => x.slice(0, 90));
    }
    expect(bad, 'deutsche Texte in der englischen Oberfläche').toEqual({});
    expect(errors).toEqual([]);
  });

  test('Erststart (Einrichtung) englisch', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.i18n && BL.i18n.isReady());
    await page.evaluate(() => BL.storeAdmin.clearAll());
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.backup);
    await page.waitForTimeout(1500);
    const t = await visibleTexts(page);
    const g = germanIn(t);
    expect(g, 'Erststart deutsch: ' + g.join(' | ').slice(0, 300)).toEqual([]);
    expect(t.some((x) => /Your data stays here/.test(x))).toBe(true);
  });
});

test.describe('Sprachwahl in den Einstellungen', () => {
  test('Liste: Systemsprache (automatisch) + zehn Sprachen mit Review-Status, Wahl wirkt nach dem Neuladen und bleibt', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'einstellungen', { sub: 'sprache' });
    const st = page.locator('#host-st');
    const radios = st.locator('#langList [role="radio"]');
    await expect(radios).toHaveCount(11);
    await expect(radios.first()).toContainText('Systemsprache (automatisch)');
    await expect(radios.first()).toHaveAttribute('aria-checked', 'true');
    // Review-Status je Sprache
    await expect(st.locator('#langList [data-lang="en"] small')).toHaveText('geprüft');
    await expect(st.locator('#langList [data-lang="de"] small')).toHaveText('Originalsprache');
    for (const c of ['es', 'fr', 'it', 'pt-BR', 'nl', 'pl', 'ru', 'tr']) await expect(st.locator(`#langList [data-lang="${c}"] small`)).toHaveText('maschinell übersetzt');
    await expect(st.locator('#langNote')).toContainText('maschinell übersetzt');
    await page.screenshot({ path: path.join(OUT, 'sprache-de.png'), fullPage: true });
    // Englisch wählen: speichert config/ui.lang + bl.lang, lädt neu
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), st.locator('#langList [data-lang="en"]').click()]);
    await page.waitForFunction(() => window.BL && BL.nav && BL.i18n && BL.i18n.isReady() && BL.config);
    await page.evaluate(async () => { try { await BL.config.load(); } catch (e) { /* egal */ } });
    expect(await htmlLang(page)).toBe('en');
    expect(await page.evaluate(() => localStorage.getItem('bl.lang'))).toBe('en');
    expect(await page.evaluate(() => BL.config.get().lang)).toBe('en');
    expect(await dockLabels(page)).toEqual(['Today', 'Training', 'Body', 'Nutrition', 'Coach']);
    // Nach einem weiteren Neuladen unverändert
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.i18n && BL.i18n.isReady());
    expect(await htmlLang(page)).toBe('en');
    expect(await dockLabels(page)).toEqual(['Today', 'Training', 'Body', 'Nutrition', 'Coach']);
    // Liste englisch, Wahl markiert
    await go(page, 'einstellungen', { sub: 'sprache' });
    await expect(st.locator('#langList [data-lang="en"]')).toHaveAttribute('aria-checked', 'true');
    await expect(st.locator('#langList [role="radio"]').first()).toContainText('System language (automatic)');
    await expect(st.locator('#langList [data-lang="de"] small')).toHaveText('Original language');
    await page.screenshot({ path: path.join(OUT, 'sprache-en.png'), fullPage: true });
    // Zurück auf automatisch: Systemsprache des Browsers (de-DE)
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), st.locator('#langList [data-lang="auto"]').click()]);
    await page.waitForFunction(() => window.BL && BL.i18n && BL.i18n.isReady());
    expect(await htmlLang(page)).toBe('de');
    expect(await page.evaluate(() => BL.i18n.pref())).toBe('auto');
    expect(errors.filter((e) => !/navigat|Execution context/.test(e))).toEqual([]);
  });

  test('Weitere Sprachen laden ihre Datei, Fallback bleibt lesbar (pl, ru, tr)', async ({ page }) => {
    for (const [lang, htmlL] of [['pl', 'pl'], ['ru', 'ru'], ['tr', 'tr'], ['pt-BR', 'pt-BR']]) {
      const errors = await openApp(page, { lang });
      expect(await htmlLang(page)).toBe(htmlL);
      expect(await page.evaluate(() => BL.i18n.lang())).toBe(lang);
      const labels = await dockLabels(page);
      expect(labels).toHaveLength(5);
      expect(labels.every((l) => l.length > 0 && !/^module\./.test(l))).toBe(true);
      await go(page, 'einstellungen');
      const t = await visibleTexts(page);
      expect(t.some((x) => /^module\.|^lang\.|undefined|\[object/.test(x)), 'Platzhaltertext sichtbar in ' + lang).toBe(false);
      expect(errors, lang).toEqual([]);
    }
  });

  test('Schriften: latin-ext (Polnisch, Türkisch) und cyrillic (Russisch) werden nachgeladen', async ({ page }) => {
    await openApp(page, { lang: 'pl' });
    const css = await page.evaluate(() => fetch('fonts/fonts.css').then((r) => r.text()));
    expect(css).toMatch(/inter-latin-ext-400-normal\.woff2[^}]*unicode-range:U\+0100/);
    expect(css).toMatch(/inter-cyrillic-400-normal\.woff2[^}]*unicode-range:U\+0301,U\+0400/);
    const r = await page.evaluate(async () => {
      const a = await document.fonts.load('16px Inter', 'łęŻ');
      const b = await document.fonts.load('16px Inter', 'Привет');
      const c = await document.fonts.load('600 16px "JetBrains Mono"', 'ğİş');
      return { pl: document.fonts.check('16px Inter', 'ł'), ru: document.fonts.check('16px Inter', 'ж'), tr: document.fonts.check('600 16px "JetBrains Mono"', 'ğ'), n: [a.length, b.length, c.length] };
    });
    expect(r.pl).toBe(true); expect(r.ru).toBe(true); expect(r.tr).toBe(true);
    expect(r.n.every((x) => x >= 1)).toBe(true);
    const files = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name.split('/').pop()).filter((n) => /woff2/.test(n)));
    expect(files.some((f) => /inter-latin-ext/.test(f))).toBe(true);
    expect(files.some((f) => /inter-cyrillic/.test(f))).toBe(true);
  });
});

test.describe('Einheiten', () => {
  test('Einstellungen: Auswahl wirkt auf BL.units, speichert in config/ui und lässt die Speicherung unberührt', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'einstellungen', { sub: 'sprache' });
    const st = page.locator('#host-st');
    expect(await page.evaluate(() => BL.units.pref('gewicht'))).toBe('kg');
    await st.locator('#unSys').selectOption('imperial');
    await expect(st.locator('#unNote')).toHaveText('Gespeichert.');
    expect(await page.evaluate(() => BL.config.get().units.system)).toBe('imperial');
    expect(await page.evaluate(() => [BL.units.pref('gewicht'), BL.units.pref('laenge'), BL.units.pref('temp'), BL.units.pref('distanz')])).toEqual(['lb', 'in', 'f', 'mi']);
    await st.locator('#unGewicht').selectOption('kg');
    expect(await page.evaluate(() => BL.units.pref('gewicht'))).toBe('kg');
    // einzelne Blutwerte
    await st.locator('details > summary', { hasText: 'Einheiten einzelner Blutwerte' }).click();
    const sel = st.locator('select[data-unit-marker="chol"]');
    await expect(sel).toHaveCount(1);
    await sel.selectOption('mmol/l');
    expect(await page.evaluate(() => BL.config.get().units.marker.chol)).toBe('mmol/l');
    expect(await page.evaluate(() => BL.units.marker.unit('chol', 'mg/dl'))).toBe('mmol/l');
    await page.screenshot({ path: path.join(OUT, 'einheiten.png'), fullPage: true });
    expect(errors).toEqual([]);
  });

  test('Imperial: Gewichtskachel auf Heute zeigt lb statt kg (Beispiel-Export)', async ({ page }) => {
    const errors = await openApp(page, { fixture: true });
    await page.evaluate(async () => { await BL.snapshot.build(); BL.nav.go('uebersicht'); });
    await page.waitForTimeout(800);
    const body = () => page.evaluate(() => { const r = BL.nav.root('ov'); return { v: r.getElementById('dv-body').textContent, c: r.getElementById('dc-body').textContent }; });
    const metric = await body();
    // Der Beispiel-Export liefert Körperwerte; die Kachel mit Priorität zeigt das Gewicht (kg). Ohne Gewicht im Beispiel prüft der Test den Umrechnungspfad direkt.
    await page.evaluate(async () => { await BL.config.save({ units: { system: 'imperial' } }); });
    await page.evaluate(async () => { await BL.snapshot.build(); BL.nav.go('uebersicht'); });
    await page.waitForTimeout(800);
    const imperial = await body();
    if (/\bkg\b/.test(metric.v)) { expect(imperial.v).toMatch(/\blb\b/); expect(imperial.v).not.toMatch(/\bkg\b/); }
    const tile = await page.evaluate(() => BL.units.tile({ k: 'Gewicht', v: '80,0', u: 'kg' }));
    expect(tile.u).toBe('lb');
    expect(Number(tile.v.replace(',', '.'))).toBeCloseTo(176.4, 1);
    // Speicherung unverändert: die Gewichtsdokumente tragen weiter kg
    const stored = await page.evaluate(async () => { const db = await BL.store(); const s = await db.collection('hc_tage').get(); let u = new Set(); s.forEach((d) => { const x = d.data(); if (x && x.typ === 'Gewicht') u.add(x.einheit || x.unit || 'kg'); }); return [...u]; });
    expect(stored.every((u) => /kg/i.test(u))).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe('Einstellungen: Schalter und Verdrahtung', () => {
  test('„Einfache Einträge direkt speichern“: Standard an, ausschalten speichert ai.direktEintraege und bleibt nach dem Neuladen', async ({ page }) => {
    const errors = await openApp(page);
    expect(await page.evaluate(() => BL.config.get().ai.direktEintraege)).toBe(true);
    await go(page, 'einstellungen', { sub: 'kicloud' });
    const sw = page.locator('#host-st #kiDirekt');
    await expect(sw).toBeChecked();
    await sw.uncheck();
    await expect.poll(() => page.evaluate(() => BL.config.get().ai.direktEintraege)).toBe(false);
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.config && BL.nav);
    await page.evaluate(async () => { await BL.config.load(); BL.nav.go('einstellungen', { sub: 'kicloud' }); });
    await expect(page.locator('#host-st #kiDirekt')).not.toBeChecked();
    await page.locator('#host-st #kiDirekt').check();
    await expect.poll(() => page.evaluate(() => BL.config.get().ai.direktEintraege)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Konfigurationsfelder der Stufe 2 werden validiert (lang, units, groesse_cm, longevity)', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(async () => {
      const ok = await BL.config.save({ lang: 'pl', units: { system: 'imperial', marker: { chol: 'mmol/l' } }, profile: { groesse_cm: 181.5 }, overview: { sections: { longevity: false } }, ai: { direktEintraege: false } });
      const bad = await BL.config.save({ lang: 'klingonisch', units: { gewicht: 'stone', marker: { 'a b': 'x' } }, profile: { groesse_cm: 20 } });
      const c = BL.config.get();
      return { ok: ok.dropped, bad: bad.dropped, lang: c.lang, units: c.units, h: c.profile.groesse_cm, lg: c.overview.sections.longevity, de: c.ai.direktEintraege };
    });
    expect(r.ok).toEqual([]);
    expect(r.bad.sort()).toEqual(['lang', 'profile.groesse_cm', 'units.gewicht', 'units.marker.a b'].sort());
    expect(r.lang).toBe('pl'); expect(r.units.system).toBe('imperial'); expect(r.units.marker.chol).toBe('mmol/l');
    expect(r.h).toBe(181.5); expect(r.lg).toBe(false); expect(r.de).toBe(false);
    await page.evaluate(() => BL.config.save({ lang: 'auto', units: { system: 'auto', marker: { chol: '' } }, ai: { direktEintraege: true }, overview: { sections: { longevity: true } } }));
  });

  test('Heute-Abschnitt Longevity ist in der Übersichts-Konfiguration schaltbar', async ({ page }) => {
    await openApp(page);
    await go(page, 'einstellungen', { sub: 'darstellung' });
    const cb = page.locator('#host-st input[data-sec="longevity"]');
    await expect(cb).toHaveCount(1);
    await expect(cb).toBeChecked();
    await cb.uncheck();
    await expect.poll(() => page.evaluate(() => BL.config.get().overview.sections.longevity)).toBe(false);
    await cb.check();
    await expect.poll(() => page.evaluate(() => BL.config.get().overview.sections.longevity)).toBe(true);
    // Ein Erweiterungs-Eintrag mit sec:"longevity" verschwindet, wenn der Abschnitt aus ist
    await page.evaluate(() => { BL.ui.ext.add('heute:rows', { id: 'zz-lg', sec: 'longevity', label: 'Longevity-Testzeile', goto: 'profil' }); });
    await go(page, 'uebersicht');
    await expect(page.locator('#host-ov').getByText('Longevity-Testzeile')).toHaveCount(1);
    await page.evaluate(() => BL.config.save({ overview: { sections: { longevity: false } } }));
    await go(page, 'profil'); await go(page, 'uebersicht');
    await expect(page.locator('#host-ov').getByText('Longevity-Testzeile')).toHaveCount(0);
    await page.evaluate(() => BL.config.save({ overview: { sections: { longevity: true } } }));
  });

  test('Billing-Knöpfe erscheinen nur, wenn BL.billing vorhanden ist; Export mit Passwort liegt nur noch in „Sicherung & Import“', async ({ page }) => {
    const errors = await openApp(page);
    await go(page, 'einstellungen', { sub: 'daten' });
    const st = page.locator('#host-st');
    /* 1.9 (B4): Einstellungen → Daten & Sicherung hat keinen Export mehr, nur die Verweiszeile */
    await expect(st.locator('#daExport')).toHaveCount(0);
    await expect(st.locator('#daPwBox')).toHaveCount(0);
    await expect(st.locator('#daGoImport')).toBeVisible();
    await go(page, 'import');
    await expect(page.locator('#host-im #opt-pw')).toBeAttached();
    await expect(page.locator('#host-im #pw-box')).toBeHidden();
    await page.locator('#host-im #opt-pw').check();
    await expect(page.locator('#host-im #pw-box')).toBeVisible();
    // Ohne Passwort kein Export
    await page.locator('#host-im #btn-export').click();
    await expect(page.locator('#host-im #msg')).toContainText(/Passwort/);
    const hasBilling = await page.evaluate(() => !!(BL.billing && typeof BL.billing.available === 'function' && BL.billing.available()));
    void hasBilling;
    // Unterbau von C4 nachstellen
    await page.evaluate(() => {
      BL.crypto = BL.crypto || { encrypt: async () => ({}), decrypt: async () => ({}) };
      window.__bill = [];
      BL.billing = { available: () => true, buy: async (id) => { window.__bill.push('buy:' + id); return { ok: true }; }, restore: async () => { window.__bill.push('restore'); return { ok: true }; } };
      BL.emit('config', BL.config.get());
    });
    await go(page, 'einstellungen', { sub: 'premium' });
    await expect(st.locator('#prBuy')).toBeVisible();
    await st.locator('#prBuyM').click();
    await expect(st.locator('#prNote')).toHaveText('Pro ist freigeschaltet.');
    await st.locator('#prRestore').click();
    await expect(st.locator('#prNote')).toHaveText('Käufe wiederhergestellt.');
    expect(await page.evaluate(() => window.__bill)).toEqual(['buy:premium_monat', 'restore']);
    // Wieder ohne Billing: Knöpfe weg
    await page.evaluate(() => { BL.billing = { available: () => false }; BL.emit('config', BL.config.get()); });
    await expect(st.locator('#prBuy')).toBeHidden();
    void hasBilling;
    expect(errors).toEqual([]);
  });

  test('Erweiterungspunkt settings:sections: Eintrag erscheint als Zeile und Unterseite', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { BL.ui.ext.add('settings:sections', { id: 'c2test', titel: 'Testabschnitt', untertitel: () => 'Ein Untertitel', icon: 'info', html: () => '<p id="c2p">Inhalt des Testabschnitts</p>' }); });
    await go(page, 'einstellungen');
    const row = page.locator('#host-st [data-page="ext-c2test"]');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Ein Untertitel');
    await row.click();
    await expect(page.locator('#host-st #c2p')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('Coach in der gewählten Sprache', () => {
  test('Systemprompt trägt die Sprachzeile (Englisch: „Antworte auf Englisch“, Deutsch: „Antworte auf Deutsch.“)', async ({ page }) => {
    await openApp(page, { lang: 'en' });
    await page.evaluate(async () => { await BL.storeAdmin.clearAll(); });
    await setMock(page, ['Okay.']);
    await grantConsent(page, false);
    await openCoach(page);
    await sendText(page, 'Hello');
    await idle(page);
    const sys = await page.evaluate(() => window.__reqs[0] && window.__reqs[0].system);
    expect(sys).toContain('Antworte auf Englisch');
    expect(await page.evaluate(() => BL.i18n.coachLine())).toContain('English');
  });
});
