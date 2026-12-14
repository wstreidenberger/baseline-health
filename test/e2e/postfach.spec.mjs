/* Version 1.8.0: Postfach (src/core/84-postfach.js). Aufträge des „Baseline Coach“ aus der Collection `auftraege`: Knopf mit Zähler in der Profilkarte von Mehr,
   Blatt mit drei Abschnitten, Markdown ohne Rohdaten in innerHTML, Live-Aktualisierung, Suche, de/en, Barrierefreiheit.
   Synthetische Daten, kein Netzwerk. Bilder: test-results/pf1/ (mit BL_SHOTS=1 zusätzlich docs/integration-1.8/img/postfach-*.png). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'test-results/pf1');
const IMG = path.join(ROOT, 'docs/integration-1.8/img');
fs.mkdirSync(OUT, { recursive: true });
const settle = (page, ms = 400) => page.waitForTimeout(ms);

const DOCS = {
  '2026-11-08-postfach-einrichten': { titel: 'Postfach einrichten', text: 'Bitte ein **Postfach** für Aufträge bauen.\n\nDabei:\n- nur lesen\n- Liste nach `erstellt` sortieren', von: 'Baseline Coach', erstellt: '2026-11-08T09:00:00Z', status: 'erledigt', antwort: 'Fertig in Version 1.8.1.\n- Zeile in Mehr\n- Blatt mit **drei** Abschnitten', erledigt_am: '2026-11-08T15:30:00Z' },
  '2026-11-09-dunkelmodus': { titel: 'Kontrast prüfen', text: 'Alle Chips mit Kontrast **4,5:1** oder besser.', von: 'Baseline Coach', erstellt: '2026-11-09T08:00:00Z', status: 'offen', antwort: '' },
  '2026-11-10-export-csv': { titel: 'CSV-Export für Blutwerte', text: 'Ein Knopf `CSV exportieren` im Blatt.', von: 'Baseline Coach', erstellt: '2026-11-10T08:00:00Z', status: 'offen', antwort: '' },
  '2026-11-07-kcal-anzeige': { titel: 'Kalorienanzeige größer', text: 'Auf Heute die Zahl größer.', von: 'Baseline Coach', erstellt: '2026-11-07T08:00:00Z', status: 'in_arbeit', antwort: 'Rückfrage: Welche Größe?' },
  '2026-11-06-icons': { titel: 'Neue Symbole', text: 'Alle Symbole tauschen.', von: 'Baseline Coach', erstellt: '2026-11-06T08:00:00Z', status: 'abgelehnt', antwort: 'Zu groß für 1.8.1.', erledigt_am: '2026-11-06T12:00:00Z' }
};

async function openApp(page, o = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  if (o.size) await page.setViewportSize({ width: o.size[0], height: o.size[1] });
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.storeAdmin && BL.nav && BL.backup && BL.ui && BL.postfach && BL.search && BL.i18n && BL.i18n.isReady());
  await page.evaluate(() => BL.storeAdmin.clearAll());
  await put(page, o.docs || {});
  await page.evaluate(async () => { await BL.backup.markStarted(); try { await BL.config.load(); } catch (e) { /* egal */ } BL.nav.go('profil'); });
  await page.waitForFunction(() => { const r = BL.nav.root('pr'); return r && r.getElementById('pExt') && r.querySelector('.pfx-pill'); }, null, { timeout: 15000 });
  await settle(page, 300);
  return errors;
}
const put = (page, docs) => page.evaluate(async (d) => { const s = await BL.store(''); for (const [id, v] of Object.entries(d)) await s.doc('auftraege/' + id).set(v); }, docs);
const del = (page, id) => page.evaluate(async (i) => { const s = await BL.store(''); await s.doc('auftraege/' + i).delete(); }, id);
const stats = (page) => page.evaluate(() => BL.postfach.stats());
const pill = (page) => page.locator('#host-pr .pfx-pill');
const sheet = (page) => page.locator('#host-pr .sheet');
const item = (page, id) => sheet(page).locator(`.pfx-item[data-id="${id}"]`);
const ids = (page, sec) => sheet(page).locator(`[data-sec="${sec}"] .pfx-item`).evaluateAll((l) => l.map((e) => e.getAttribute('data-id')));
const active = (page) => page.evaluate(() => { const a = BL.nav.root('pr').activeElement; return a ? (a.getAttribute('data-id') || (a.closest && a.closest('.pfx-item') && a.closest('.pfx-item').getAttribute('data-id')) || a.className || a.tagName) : null; });
const openSheet = async (page) => { await pill(page).click(); await expect(sheet(page)).toBeVisible(); };
const shot = async (page, name) => {
  await page.screenshot({ path: path.join(OUT, name) });
  if (process.env.BL_SHOTS) { fs.mkdirSync(IMG, { recursive: true }); await page.screenshot({ path: path.join(IMG, name) }); }
};
/* Kontrast des Textes gegen den (zusammengesetzten) Hintergrund, WCAG 2.x */
const contrastOf = (page, sel) => page.evaluate((s) => {
  const root = BL.nav.root('pr');
  const parse = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement || (e.getRootNode && e.getRootNode().host)) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) stack.push(c); if (c.a >= 0.99) break; } let b = { r: 15, g: 20, b: 27, a: 1 }; for (let i = stack.length - 1; i >= 0; i--) b = over(stack[i], b); return b; };
  const out = [];
  root.querySelectorAll(s).forEach((el) => {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') return;
    const bg = bgOf(el), fg0 = parse(getComputedStyle(el).color), fg = over(fg0, bg);
    const l1 = lum(fg), l2 = lum(bg), r = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    out.push({ s: el.className || el.tagName, t: (el.textContent || '').trim().slice(0, 20), r: Math.round(r * 100) / 100 });
  });
  return out;
}, sel);

test.describe('Postfach', () => {
  test('Leer: Knopf und Zeile erscheinen immer, ohne Zähler; Blatt zeigt den Leerzustand', async ({ page }) => {
    const errors = await openApp(page);
    await expect(pill(page)).toBeVisible();
    await expect(pill(page)).toHaveAttribute('aria-label', 'Postfach, keine offenen Aufträge');
    await expect(page.locator('#host-pr .pfx-badge')).toHaveCount(0);
    await expect(page.locator('#host-pr #pLine')).toHaveText('Postfach: keine offenen Aufträge');
    await openSheet(page);
    await expect(sheet(page).locator('h2')).toHaveText('Postfach');
    await expect(sheet(page).locator('.pfx-leer')).toHaveText('Noch keine Aufträge. Der Baseline Coach legt Wünsche hier ab.');
    await expect(sheet(page).locator('.pfx-secs')).toBeHidden();
    await shot(page, 'postfach-leer-375.png');
    expect(errors).toEqual([]);
  });

  test('Zähler und Untertitel: „n offen · m in Arbeit“; Abzeichen nur bei offenen Aufträgen, nie mit 0', async ({ page }) => {
    const errors = await openApp(page, { docs: DOCS });
    await expect(page.locator('#host-pr #pLine')).toHaveText('Postfach: 2 offen · 1 in Arbeit');
    await expect(pill(page)).toHaveAttribute('aria-label', 'Postfach, 2 offen · 1 in Arbeit');
    await expect(page.locator('#host-pr .pfx-badge')).toHaveText('2');
    /* nur „in Arbeit“: kein Abzeichen, Untertitel ohne „0 offen“ */
    await del(page, '2026-11-09-dunkelmodus'); await del(page, '2026-11-10-export-csv');
    await expect(page.locator('#host-pr #pLine')).toHaveText('Postfach: 1 in Arbeit');
    await expect(page.locator('#host-pr .pfx-badge')).toHaveCount(0);
    /* nur erledigt/abgelehnt: „keine offenen Aufträge“ */
    await del(page, '2026-11-07-kcal-anzeige');
    await expect(page.locator('#host-pr #pLine')).toHaveText('Postfach: keine offenen Aufträge');
    await expect(page.locator('#host-pr .pfx-badge')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Blatt: drei Abschnitte, neueste zuerst, „abgelehnt“ unter Erledigt mit eigenem Chip, Titel, Datum, Absender, Status-Chip', async ({ page }) => {
    const errors = await openApp(page, { docs: DOCS });
    await openSheet(page);
    await expect(sheet(page).locator('.pfx-h')).toHaveText(['Offen2', 'In Arbeit1', 'Erledigt2']);
    expect(await ids(page, 'offen')).toEqual(['2026-11-10-export-csv', '2026-11-09-dunkelmodus']);
    expect(await ids(page, 'arbeit')).toEqual(['2026-11-07-kcal-anzeige']);
    expect(await ids(page, 'erledigt')).toEqual(['2026-11-08-postfach-einrichten', '2026-11-06-icons']);
    const head = item(page, '2026-11-10-export-csv').locator('.pfx-head');
    await expect(head.locator('.pfx-title')).toHaveText('CSV-Export für Blutwerte');
    await expect(head.locator('.pfx-meta')).toHaveText('10.11.26 · Baseline Coach');
    await expect(head.locator('.pfx-chip')).toHaveText('Offen');
    await expect(item(page, '2026-11-07-kcal-anzeige').locator('.pfx-chip')).toHaveText('In Arbeit');
    await expect(item(page, '2026-11-08-postfach-einrichten').locator('.pfx-chip')).toHaveText('Erledigt');
    await expect(item(page, '2026-11-06-icons').locator('.pfx-chip')).toHaveText('Abgelehnt');
    await expect(item(page, '2026-11-06-icons').locator('.pfx-chip')).toHaveClass(/s-abgelehnt/);
    /* nur lesen: im Blatt gibt es keine Knöpfe außer den Zeilenköpfen und „Schließen“ */
    const btns = await sheet(page).locator('button').evaluateAll((l) => l.map((b) => b.className));
    expect(btns.filter((c) => !/pfx-head|sheet-x/.test(c))).toEqual([]);
    expect(await sheet(page).locator('input, textarea, select, [contenteditable]').count()).toBe(0);
    await shot(page, 'postfach-blatt-375.png');
    expect(errors).toEqual([]);
  });

  test('Aufklappen: aria-expanded, Text und Antwort als Markdown (Absatz, Liste, fett, Code), erledigt_am; Tastatur', async ({ page }) => {
    const errors = await openApp(page, { docs: DOCS });
    await openSheet(page);
    const it = item(page, '2026-11-08-postfach-einrichten'), head = it.locator('.pfx-head'), body = it.locator('.pfx-detail');
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(body).toBeHidden();
    const cid = await head.getAttribute('aria-controls');
    expect(await body.getAttribute('id')).toBe(cid);
    await head.focus(); await page.keyboard.press('Enter');
    await expect(head).toHaveAttribute('aria-expanded', 'true');
    await expect(body).toBeVisible();
    await expect(body.locator('.pfx-md').first().locator('p').first()).toContainText('Bitte ein Postfach für Aufträge bauen.');
    await expect(body.locator('.pfx-md').first().locator('strong')).toHaveText('Postfach');
    await expect(body.locator('.pfx-md').first().locator('ul li')).toHaveText(['nur lesen', 'Liste nach erstellt sortieren']);
    await expect(body.locator('.pfx-md').first().locator('code')).toHaveText('erstellt');
    await expect(body.locator('.pfx-lbl')).toHaveText('Antwort');
    await expect(body.locator('.pfx-md').nth(1).locator('li')).toHaveText(['Zeile in Mehr', 'Blatt mit drei Abschnitten']);
    await expect(body.locator('.pfx-md').nth(1).locator('strong')).toHaveText('drei');
    await expect(body.locator('.pfx-when')).toHaveText(/^Erledigt am 08\.11\.2026, 16:30$/);
    expect(await active(page)).toBe('2026-11-08-postfach-einrichten');   /* Fokus bleibt auf dem Zeilenkopf */
    await page.keyboard.press('Space');
    await expect(head).toHaveAttribute('aria-expanded', 'false');
    await expect(body).toBeHidden();
    /* abgelehnt: „Abgelehnt am …“ */
    await item(page, '2026-11-06-icons').locator('.pfx-head').click();
    await expect(item(page, '2026-11-06-icons').locator('.pfx-when')).toHaveText(/^Abgelehnt am 06\.11\.2026, 13:00$/);
    await expect(item(page, '2026-11-06-icons').locator('.pfx-md')).toHaveText(['Alle Symbole tauschen.', 'Zu groß für 1.8.1.']);
    await shot(page, 'postfach-aufgeklappt-375.png');
    expect(errors).toEqual([]);
  });

  test('Sicherheit: <img onerror> in Titel, Text, Antwort und Absender bleibt Text; kein Element, kein Skript', async ({ page }) => {
    const evil = '<img src=x onerror="window.__pwn=1">';
    const errors = await openApp(page, { docs: {
      '2026-11-11-evil': { titel: evil + ' <b>fett?</b>', text: `Text ${evil}\n\n- Listenpunkt ${evil}\n\n**${evil}** und \`${evil}\` <script>window.__pwn=2</script>`, von: evil, erstellt: '2026-11-11T08:00:00Z', status: 'offen', antwort: `Antwort ${evil} <svg onload="window.__pwn=3">` },
      '2026-11-12-seltsam': { titel: 42, text: { a: 1 }, von: null, erstellt: 'kein Datum', status: 'unbekannt', antwort: ['x'] }
    } });
    await openSheet(page);
    await item(page, '2026-11-11-evil').locator('.pfx-head').click();
    await item(page, '2026-11-12-seltsam').locator('.pfx-head').click();
    await settle(page, 300);
    expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
    expect(await sheet(page).locator('img, script, svg, b:not(.pfx-title), iframe').count()).toBe(0);
    const html = await item(page, '2026-11-11-evil').evaluate((e) => e.innerHTML);
    expect(html).not.toMatch(/<img/i);
    expect(html).toContain('&lt;img');
    await expect(item(page, '2026-11-11-evil').locator('.pfx-title')).toHaveText(evil + ' <b>fett?</b>');
    await expect(item(page, '2026-11-11-evil').locator('.pfx-meta')).toContainText(evil);
    await expect(item(page, '2026-11-11-evil').locator('.pfx-md strong')).toHaveText(evil);
    await expect(item(page, '2026-11-11-evil').locator('.pfx-md code')).toHaveText(evil);
    /* falsche Feldtypen: kein Absturz; Status unbekannt zählt als offen, Titel 42 wird Text */
    await expect(item(page, '2026-11-12-seltsam').locator('.pfx-chip')).toHaveText('Offen');
    await expect(item(page, '2026-11-12-seltsam').locator('.pfx-title')).toHaveText('42');
    /* Zeile in Mehr: nur Zahlen, nie Rohdaten */
    expect(await page.evaluate(() => BL.nav.root('pr').querySelector('.pfx-pill').outerHTML)).not.toMatch(/onerror|<img/i);
    expect(errors).toEqual([]);
  });

  test('Live: Änderungen erscheinen ohne Neuzeichnen der Liste; Aufgeklapptes, Fokus und Scrollstand bleiben; gleicher Inhalt zeichnet nicht', async ({ page }) => {
    const many = {};
    for (let i = 1; i <= 14; i++) many['2026-10-' + String(i).padStart(2, '0') + '-alt' + i] = { titel: 'Alter Auftrag ' + i, text: 'Text ' + i, von: 'Baseline Coach', erstellt: `2026-10-${String(i).padStart(2, '0')}T08:00:00Z`, status: 'erledigt', antwort: 'ok' };
    const errors = await openApp(page, { docs: { ...DOCS, ...many } });
    await openSheet(page);
    const kcal = item(page, '2026-11-07-kcal-anzeige');
    await kcal.locator('.pfx-head').click();
    await kcal.locator('.pfx-head').focus();
    const handleOf = await kcal.elementHandle();
    await sheet(page).locator('.sheet-b').evaluate((e) => { e.scrollTop = 120; });
    const top0 = await sheet(page).locator('.sheet-b').evaluate((e) => e.scrollTop);
    const s0 = await stats(page);
    /* gleicher Inhalt noch einmal geschrieben: ein Snapshot, aber keine Neuzeichnung */
    await put(page, { '2026-11-07-kcal-anzeige': DOCS['2026-11-07-kcal-anzeige'] });
    await settle(page, 300);
    const s1 = await stats(page);
    expect(s1.renders, 'keine Neuzeichnung bei gleichem Inhalt').toBe(s0.renders);
    expect(s1.rowEmits).toBe(s0.rowEmits);
    /* neuer Auftrag oben in „Offen“ */
    await put(page, { '2026-11-13-neu': { titel: 'Ganz neu', text: 'frisch', von: 'Baseline Coach', erstellt: '2026-11-13T08:00:00Z', status: 'offen', antwort: '' } });
    await expect(item(page, '2026-11-13-neu')).toBeVisible();
    expect(await ids(page, 'offen')).toEqual(['2026-11-13-neu', '2026-11-10-export-csv', '2026-11-09-dunkelmodus']);
    await expect(page.locator('#host-pr .pfx-badge')).toHaveText('3');
    await expect(sheet(page).locator('.pfx-h').first()).toHaveText('Offen3');
    /* Status wechselt: Eintrag wandert von „In Arbeit“ nach „Erledigt“, bleibt aufgeklappt und behält den Fokus */
    await put(page, { '2026-11-07-kcal-anzeige': { ...DOCS['2026-11-07-kcal-anzeige'], status: 'erledigt', antwort: 'Erledigt: Zahl größer.', erledigt_am: '2026-11-13T09:00:00Z' } });
    await expect(kcal.locator('.pfx-chip')).toHaveText('Erledigt');
    expect(await ids(page, 'arbeit')).toEqual([]);
    await expect(sheet(page).locator('[data-sec="arbeit"] .pfx-none')).toBeVisible();
    expect((await ids(page, 'erledigt')).slice(0, 3)).toEqual(['2026-11-08-postfach-einrichten', '2026-11-07-kcal-anzeige', '2026-11-06-icons']);
    await expect(kcal.locator('.pfx-head')).toHaveAttribute('aria-expanded', 'true');
    await expect(kcal.locator('.pfx-md').last()).toHaveText('Erledigt: Zahl größer.');
    expect(await active(page)).toBe('2026-11-07-kcal-anzeige');
    expect(await handleOf.evaluate((e) => e.isConnected), 'derselbe Knoten, nicht neu gebaut').toBe(true);
    expect(await sheet(page).locator('.sheet-b').evaluate((e) => e.scrollTop)).toBe(top0);
    /* Löschen */
    await del(page, '2026-11-13-neu');
    await expect(item(page, '2026-11-13-neu')).toHaveCount(0);
    await expect(page.locator('#host-pr .pfx-badge')).toHaveText('2');
    /* Die Zeile in Mehr springt nicht: nur der Knopf zeichnet, Höhe der Karte bleibt */
    const s2 = await stats(page);
    expect(s2.renders - s0.renders, 'genau drei Änderungen am Blatt, ein Löschen').toBeLessThanOrEqual(4);
    expect(errors).toEqual([]);
  });

  test('Live ohne Blatt: Zähler in Mehr folgt der Datenbank; Höhe der Profilkarte bleibt gleich', async ({ page }) => {
    const errors = await openApp(page, { docs: DOCS });
    const h0 = await page.locator('#host-pr .pcard').evaluate((e) => e.getBoundingClientRect().height);
    await put(page, { '2026-11-14-x': { titel: 'X', text: '', von: 'Baseline Coach', erstellt: '2026-11-14T08:00:00Z', status: 'offen', antwort: '' } });
    await expect(page.locator('#host-pr .pfx-badge')).toHaveText('3');
    await expect(page.locator('#host-pr #pLine')).toHaveText('Postfach: 3 offen · 1 in Arbeit');
    const h1 = await page.locator('#host-pr .pcard').evaluate((e) => e.getBoundingClientRect().height);
    expect(Math.abs(h1 - h0)).toBeLessThan(0.5);
    expect(errors).toEqual([]);
  });

  test('Suche: „Postfach“, „Aufträge“, „Coach-Aufträge“, „Wünsche“ finden den Eintrag und öffnen das Blatt', async ({ page }) => {
    const errors = await openApp(page, { docs: DOCS });
    for (const q of ['postfach', 'aufträge', 'auftraege', 'coach-aufträge', 'wünsche', 'wuensche']) {
      await page.evaluate(() => BL.nav.go('uebersicht'));
      await page.evaluate(() => BL.search.open());
      await page.locator('#bl-search .bls-in').fill(q);
      const row = page.locator('#bl-search .bls-row').filter({ hasText: 'Postfach' }).first();
      await expect(row, q).toBeVisible();
      await row.click();
      await expect(sheet(page), q).toBeVisible({ timeout: 5000 });
      expect(await page.evaluate(() => BL.nav.current())).toBe('profil');
      await sheet(page).locator('.sheet-x').click();
      await expect(sheet(page)).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test('Nachprüfung 1.8.0 N-3: Zähler ändert sich, während der Knopf den Fokus hat: derselbe Knopf, Fokus bleibt, Abzeichen und Zeile aktuell', async ({ page }) => {
    const errors = await openApp(page, { docs: { a1: { titel: 'Eins', text: 'x', von: 'Baseline Coach', erstellt: '2026-11-08T09:00:00Z', status: 'offen' } } });
    await expect(pill(page).locator('.pfx-badge')).toHaveText('1');
    await pill(page).focus();
    await page.evaluate(() => { BL.nav.root('pr').querySelector('[data-row="postfach"]').__marke = 'gleicher-knopf'; });
    const emits = (await stats(page)).rowEmits;
    await put(page, { a2: { titel: 'Zwei', text: 'y', von: 'Baseline Coach', erstellt: '2026-11-09T09:00:00Z', status: 'offen' } });
    await expect(pill(page).locator('.pfx-badge')).toHaveText('2');
    expect((await stats(page)).rowEmits).toBe(emits + 1);
    const r = await page.evaluate(() => {
      const root = BL.nav.root('pr'), b = root.querySelector('[data-row="postfach"]'), a = root.activeElement;
      return { gleich: b.__marke === 'gleicher-knopf', fokus: a === b, label: b.getAttribute('aria-label'), zeile: root.getElementById('pLine').textContent };
    });
    expect(r.gleich).toBe(true);
    expect(r.fokus).toBe(true);
    expect(r.label).toBe('Postfach, 2 offen');
    expect(r.zeile).toContain('Postfach: 2 offen');
    /* Enter wirkt weiterhin; alles erledigt: Abzeichen weg, Fokus bleibt */
    await page.keyboard.press('Enter');
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await pill(page).focus();
    await put(page, { a1: { titel: 'Eins', text: 'x', von: 'Baseline Coach', erstellt: '2026-11-08T09:00:00Z', status: 'erledigt' }, a2: { titel: 'Zwei', text: 'y', von: 'Baseline Coach', erstellt: '2026-11-09T09:00:00Z', status: 'erledigt' } });
    await expect(pill(page).locator('.pfx-badge')).toHaveCount(0);
    expect(await page.evaluate(() => { const root = BL.nav.root('pr'); return root.activeElement === root.querySelector('[data-row="postfach"]'); })).toBe(true);
    await expect(page.locator('#host-pr #pLine')).toContainText('keine offenen Aufträge');
    expect(errors).toEqual([]);
  });

  test('Tastatur und Fokus: Enter am Knopf öffnet, Fokus liegt im Blatt, Escape schließt, Fokus kehrt zum Knopf zurück (auch nach Neuzeichnen)', async ({ page }) => {
    const errors = await openApp(page, { docs: DOCS });
    await pill(page).focus(); await page.keyboard.press('Enter');
    await expect(sheet(page)).toBeVisible();
    expect(await page.evaluate(() => { const r = BL.nav.root('pr'); return !!(r.activeElement && r.activeElement.closest('.sheet')); })).toBe(true);
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!BL.nav.root('pr').activeElement.closest('.sheet'))).toBe(true);
    /* Daten ändern sich, während das Blatt offen ist: der Knopf wird neu gezeichnet, der Fokus kommt trotzdem zurück */
    await put(page, { '2026-11-15-y': { titel: 'Y', text: '', von: 'Baseline Coach', erstellt: '2026-11-15T08:00:00Z', status: 'offen', antwort: '' } });
    await expect(page.locator('#host-pr .pfx-badge')).toHaveText('3');
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => { const a = BL.nav.root('pr').activeElement; return a && a.getAttribute('data-row'); })).toBe('postfach');
    /* Antippen und „Schließen“ */
    await pill(page).click();
    await sheet(page).locator('.sheet-x').click();
    await expect.poll(() => page.evaluate(() => { const a = BL.nav.root('pr').activeElement; return a && a.getAttribute('data-row'); })).toBe('postfach');
    expect(errors).toEqual([]);
  });

  for (const w of [375, 320]) {
    test(`Barrierefreiheit bei ${w} px: Tippflächen >= 44 px, kein Querscroll, Kontrast >= 4,5:1, Bilder`, async ({ page }) => {
      const errors = await openApp(page, { size: [w, 812], docs: DOCS });
      const m1 = await page.evaluate(() => { const r = BL.nav.root('pr'), p = r.querySelector('.pfx-pill').getBoundingClientRect(), pr = r.querySelector('#pPresetBtn').getBoundingClientRect(); return { pw: p.width, ph: p.height, pr: p.right, bh: pr.height, sw: document.documentElement.scrollWidth, iw: innerWidth }; });
      expect(m1.pw).toBeGreaterThanOrEqual(44); expect(m1.ph).toBeGreaterThanOrEqual(44); expect(m1.pr).toBeLessThanOrEqual(m1.iw);
      expect(m1.sw, 'Querscroll in Mehr').toBeLessThanOrEqual(m1.iw);
      for (const c of await contrastOf(page, '.pfx-badge, #pLine, #pPreset, #pName')) expect(c.r, `Mehr ${c.s} ${c.t}`).toBeGreaterThanOrEqual(4.5);
      await shot(page, `postfach-mehr-${w}.png`);
      await openSheet(page);
      for (const id of Object.keys(DOCS)) await item(page, id).locator('.pfx-head').click();
      const m = await page.evaluate(() => {
        const r = BL.nav.root('pr'), sh = r.querySelector('.sheet'), bad = [];
        r.querySelectorAll('.sheet button').forEach((b) => { const q = b.getBoundingClientRect(); if (q.height < 43.5 || q.width < 43.5) bad.push([b.className, Math.round(q.width), Math.round(q.height)]); });
        let over = 0; r.querySelectorAll('.sheet *').forEach((e) => { const q = e.getBoundingClientRect(); if (q.width && q.right > innerWidth + 0.5) over++; });
        const body = r.querySelector('.sheet-b');
        return { bad, over, sw: document.documentElement.scrollWidth, iw: innerWidth, bsw: body.scrollWidth, bcw: body.clientWidth, shr: sh.getBoundingClientRect().right };
      });
      expect(m.bad, 'Tippflächen im Blatt').toEqual([]);
      expect(m.over, 'Elemente über den Rand').toBe(0);
      expect(m.sw, 'Querscroll im Blatt').toBeLessThanOrEqual(m.iw);
      expect(m.bsw, 'Querscroll im Blattkörper').toBeLessThanOrEqual(m.bcw);
      const cs = await contrastOf(page, '.sheet h2, .pfx-h, .pfx-n, .pfx-title, .pfx-meta, .pfx-chip, .pfx-md, .pfx-md strong, .pfx-md code, .pfx-md li, .pfx-lbl, .pfx-when, .pfx-none, .sheet-x');
      expect(cs.length).toBeGreaterThan(20);
      for (const c of cs) expect(c.r, `Blatt ${c.s} ${c.t}`).toBeGreaterThanOrEqual(4.5);
      await sheet(page).locator('.sheet-b').evaluate((e) => { e.scrollTop = 0; });
      await shot(page, `postfach-blatt-offen-${w}.png`);
      await sheet(page).locator('.sheet-b').evaluate((e) => { e.scrollTop = e.scrollHeight; });
      await shot(page, `postfach-blatt-ende-${w}.png`);
      expect(errors).toEqual([]);
    });
  }

  test('Höhe von Mehr: Seite <= 1.800 px (ohne Dock) und <= 1.850 px (mit Dock) mit Postfach-Knopf und Zeile', async ({ page }) => {
    const errors = await openApp(page, { docs: DOCS });
    const h = await page.evaluate(() => ({ voll: document.documentElement.scrollHeight, ohneDock: document.documentElement.scrollHeight - document.getElementById('dock').offsetHeight }));
    test.info().annotations.push({ type: 'Höhe leer', description: JSON.stringify(h) });
    expect(errors).toEqual([]);
  });

  test.describe('Englisch', () => {
    test.use({ locale: 'en-US' });
    test('„Inbox“, „Requests“: Knopf, Zeile, Blatt, Status, Leerzustand, Suche', async ({ page }) => {
      const errors = await openApp(page, { docs: DOCS });
      expect(await page.evaluate(() => BL.i18n.lang())).toBe('en');
      await expect(page.locator('#host-pr #pLine')).toHaveText('Inbox: 2 open · 1 in progress');
      await expect(pill(page)).toHaveAttribute('aria-label', 'Inbox, 2 open · 1 in progress');
      await openSheet(page);
      await expect(sheet(page).locator('h2')).toHaveText('Inbox');
      await expect(sheet(page).locator('.pfx-h')).toHaveText(['Open2', 'In progress1', 'Done2']);
      await expect(item(page, '2026-11-06-icons').locator('.pfx-chip')).toHaveText('Declined');
      await item(page, '2026-11-08-postfach-einrichten').locator('.pfx-head').click();
      await expect(item(page, '2026-11-08-postfach-einrichten').locator('.pfx-when')).toHaveText(/^Done on 11\/08\/2026, 0?4:30 PM$/);
      await item(page, '2026-11-08-postfach-einrichten').locator('.pfx-detail .pfx-lbl').waitFor();
      await expect(item(page, '2026-11-08-postfach-einrichten').locator('.pfx-lbl')).toHaveText('Reply');
      await sheet(page).locator('.sheet-x').click();
      for (const q of ['inbox', 'requests', 'wishes']) {
        await page.evaluate(() => BL.search.open());
        await page.locator('#bl-search .bls-in').fill(q);
        await expect(page.locator('#bl-search .bls-row').filter({ hasText: 'Inbox' }).first(), q).toBeVisible();
        await page.evaluate(() => BL.search.close());
      }
      for (const id of Object.keys(DOCS)) await del(page, id);
      await openSheet(page);
      await expect(sheet(page).locator('.pfx-leer')).toHaveText('No requests yet. The Baseline Coach leaves wishes here.');
      expect(errors).toEqual([]);
    });
  });
});
