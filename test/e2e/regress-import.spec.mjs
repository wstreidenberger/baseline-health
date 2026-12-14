/* W3: robuste Marker-Erkennung beim Befund-Import.
   Stufen: Normalisierung (klein, Umlaute, Zusätze wie „nüchtern“, „gesamt“, „im Serum“, „(berechnet)“ entfernt) -> exakter Alias -> Klammerinhalt
   -> Ähnlichkeit (nur als VORSCHLAG, Status „vorgeschlagen“, Auswahl vorbelegt, nie stillschweigend übernommen). Synthetische Werte, Mock statt KI. */
import { test, expect } from '@playwright/test';
import { openApp, setMock, co, openCoach, grantConsent, sendText, idle } from '../helpers/c-helpers.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/** Name -> erwartete Marker-ID (Katalog: src/data/bw-catalog.js); jede Zeile ein anderer Marker, damit keine Dublette entsteht */
const SICHER = [
  ['Estradiol (E2)', 'e2'], ['fT4 (freies Thyroxin)', 'ft4'], ['Glucose nüchtern', 'glu'], ['GPT (ALT)', 'alt'], ['GOT (AST)', 'ast'],
  ['Gamma-GT', 'ggt'], ['HbA1c', 'hba1c'], ['Ferritin', 'fer'], ['Vitamin D (25-OH)', 'vitd'], ['Testosteron gesamt', 'tt'], ['SHBG', 'shbg'],
  ['TSH basal', 'tsh'], ['LDL-Cholesterin', 'ldl'], ['hs-CRP', 'hsc'], ['Kreatinin', 'krea'], ['Hämatokrit', 'hk']
];

/** Prüft die Zeilen mit der Katalogeinheit des Zielmarkers (erste Runde ermittelt die Marker, zweite setzt die Einheit) */
async function check(page, names, extra) {
  return page.evaluate(async ({ names, extra }) => {
    const cat = {}; (BL.data.bwCatalog || []).forEach((m) => { cat[m.id] = m; });
    const mk = (n, i, unit) => Object.assign({ marker_name: n, wert: 5, einheit: unit || '', datum: '2025-04-02', labor: 'Testlabor' }, (extra && extra[n]) || {});
    const first = await BL.importer.validate('werte', names.map((n, i) => mk(n, i)));
    const second = await BL.importer.validate('werte', names.map((n, i) => { const id = first.rows[i].marker; return mk(n, i, id && cat[id] ? cat[id].unit : ''); }));
    return second.rows.map((r, i) => ({ name: names[i], status: r._status, marker: r.marker || '', match: r._match || '', vorschlag: r._vorschlag ? { id: r._vorschlag.id, name: r._vorschlag.name, score: r._vorschlag.score } : null }));
  }, { names, extra });
}

test.describe('W3: Marker-Erkennung', () => {
  test('Katalogfälle: exakter Alias, Klammerinhalt und Zusätze führen zum richtigen Marker (kein Vorschlag nötig)', async ({ page }) => {
    await openApp(page);
    const res = await check(page, SICHER.map((x) => x[0]));
    res.forEach((r, i) => {
      expect(r.marker, `${r.name} -> ${SICHER[i][1]}`).toBe(SICHER[i][1]);
      expect(r.status, r.name).toBe('neu');
      expect(r.vorschlag, r.name).toBeNull();
      expect(['alias', 'klammer', 'id'], r.name + ' Stufe').toContain(r.match);
    });
    // Klammerinhalt als eigene Stufe: Name widerspricht dem Alias, die Klammer trifft
    expect(res.find((r) => r.name === 'Estradiol (E2)').match).toBeTruthy();
  });

  test('weitere Schreibweisen: Reihenfolge, Umlaute, Zusätze, Material im Serum, berechnet, Messart', async ({ page }) => {
    await openApp(page);
    const cases = [['Cholesterin LDL', 'ldl'], ['Haematokrit', 'hk'], ['Kreatinin (berechnet)', 'krea'], ['Estradiol im Serum', 'e2'], ['TSH-Wert', 'tsh'],
      ['Gesamtcholesterin', 'chol'], ['Triglyceride', 'tg'], ['Vitamin B12', 'b12'], ['Testosteron frei', 'ft'], ['Hämoglobin', 'hb'], ['GGT', 'ggt']];
    // je Zeile ein eigenes Datum, damit gleiche Marker nicht als Dublette erscheinen
    const res = await check(page, cases.map((x) => x[0]));
    res.forEach((r, i) => { expect(r.marker, r.name).toBe(cases[i][1]); expect(r.vorschlag, r.name).toBeNull(); });
  });

  test('Ähnlichkeit ist nur ein Vorschlag (Status „vorgeschlagen“, Auswahl vorbelegt) und wird nicht ohne Bestätigung geschrieben', async ({ page }) => {
    await openApp(page);
    const out = await page.evaluate(async () => {
      const rows = [
        { marker_name: 'Estradoil', wert: 100, einheit: 'pmol/l', datum: '2025-04-02', labor: 'Testlabor' },
        { marker_name: 'Trigylceride', wert: 1.2, einheit: 'mmol/l', datum: '2025-04-02', labor: 'Testlabor' }
      ];
      const v = await BL.importer.validate('werte', rows);
      const before = (await (await BL.store()).collection('werte').get()).size;
      const c = await BL.importer.commit('werte', v, { quelle: 'Test' });
      const after = (await (await BL.store()).collection('werte').get()).size;
      // Bestätigung = die vorbelegte Marker-ID fest in die Zeile schreiben (so tut es die Oberfläche) und neu prüfen
      const rows2 = rows.map((r, i) => Object.assign({}, r, { marker: v.rows[i].marker }));
      const v2 = await BL.importer.validate('werte', rows2);
      const c2 = await BL.importer.commit('werte', v2, { quelle: 'Test' });
      const docs = []; (await (await BL.store()).collection('werte').get()).forEach((d) => docs.push(d.data()));
      return { z: v.zaehler, st: v.rows.map((r) => [r._status, r.marker, r._vorschlag && r._vorschlag.id, r._vorschlag && r._vorschlag.original, r.markerName]), written: c.geschrieben, before, after,
        st2: v2.rows.map((r) => r._status), written2: c2.geschrieben, marker: docs.map((d) => d.marker).sort(), text: BL.importer.countText(v.zaehler) };
    });
    expect(out.z.vorgeschlagen).toBe(2);
    expect(out.st).toEqual([['vorgeschlagen', 'e2', 'e2', 'Estradoil', 'Estradoil'], ['vorgeschlagen', 'tg', 'tg', 'Trigylceride', 'Trigylceride']]);
    expect(out.text).toContain('2 vorgeschlagen');
    expect(out.written).toBe(0);                      // ohne Bestätigung nichts geschrieben
    expect(out.before).toBe(out.after);
    expect(out.st2).toEqual(['neu', 'neu']);
    expect(out.written2).toBe(2);
    expect(out.marker).toEqual(['e2', 'tg']);
  });

  test('Schutz vor falschen Zuordnungen: Zahlen, anderes Material, unbekannte Namen und Mehrdeutigkeit liefern keinen stillen Treffer', async ({ page }) => {
    await openApp(page);
    const res = await check(page, ['Vitamin B6', 'Testosteron (Speichel)', 'Vitamin-D-Spiegel (Speichel)', 'Zufallswert XY', 'Cortisol (Urin)', 'Magnesium 2', 'xyz']);
    for (const r of res) {
      expect(r.status, r.name).toBe('unklar');
      expect(r.vorschlag, r.name).toBeNull();
      expect(r.marker, r.name).toBe('');
    }
    // fT3 und fT4 bleiben getrennt (Ziffer entscheidet), B12 wird nie zu B6 und umgekehrt
    const keep = await check(page, ['fT3', 'fT4', 'Vitamin B12']);
    expect(keep.map((r) => r.marker)).toEqual(['ft3', 'ft4', 'b12']);
    expect(keep.every((r) => r.vorschlag === null)).toBe(true);
  });

  test('Klammerinhalt: trifft die Klammer den Marker, gilt er; ist die Klammer nur ein Qualitätszusatz („rel.“), bleibt es ein Vorschlag', async ({ page }) => {
    await openApp(page);
    const res = await check(page, ['Thyroxin (fT4)', 'Ferritin (Speicher)', 'Hämatokrit (rel.)']);
    expect(res[0]).toMatchObject({ marker: 'ft4', status: 'neu', match: 'klammer' });
    expect(res[1]).toMatchObject({ marker: 'fer', status: 'neu', match: 'klammer' });
    expect(res[2]).toMatchObject({ status: 'vorgeschlagen', match: 'similar' });
    expect(res[2].vorschlag.id).toBe('hk');
  });

  test('KI-Import-Vorschau: Zeile „vorgeschlagen“ mit vorbelegter Auswahl, „Passt“ bestätigt, geschrieben wird erst nach „Übernehmen“', async ({ page }) => {
    await openApp(page);
    await grantConsent(page);
    const ROWS = [
      { marker_name: 'GPT (ALT)', wert: 30, einheit: 'U/l', datum: '2025-04-02', labor: 'Testlabor' },
      { marker_name: 'Trigylceride', wert: 1.2, einheit: 'mmol/l', datum: '2025-04-02', labor: 'Testlabor' }
    ];
    await setMock(page, [{ toolCalls: [{ name: 'propose_import', input: { kind: 'werte', quelle: 'Testlabor', rows: ROWS } }] }, 'Vorschau bereit.']);
    await openCoach(page);
    await co(page).locator('#fileIn').setInputFiles({ name: 'befund.png', mimeType: 'image/png', buffer: PNG });
    await expect(co(page).locator('#atts .chip')).toHaveCount(1, { timeout: 10000 });
    await co(page).locator('#kinds [data-kind="werte"]').click();
    await sendText(page, 'Bitte lies den Befund ein.');
    const card = co(page).locator('.prop[data-tool="propose_import"]');
    await expect(card).toBeVisible({ timeout: 20000 });
    await expect(card.locator('.impc')).toContainText('1 neu');
    await expect(card.locator('.impc')).toContainText('1 vorgeschlagen');
    const r0 = card.locator('tr[data-row="0"]'), r1 = card.locator('tr[data-row="1"]');
    await expect(r0).toHaveClass(/st-neu/);
    await expect(r1).toHaveClass(/st-vorgeschlagen/);
    await expect(r1.locator('.pill')).toHaveText('vorgeschlagen');
    await expect(r1).toContainText('Trigylceride');
    await expect(r1).toContainText('Vorschlag');
    const sel = r1.locator('select[data-edit="marker"]');
    await expect(sel).toBeVisible();
    await expect(sel).toHaveValue('tg');
    expect(await sel.locator('option').count()).toBeGreaterThan(30);
    await expect(sel.locator('option[value="__neu__"]')).toHaveCount(1);
    // der Knopf „Übernehmen“ zählt nur die sichere Zeile; nichts ist geschrieben
    await idle(page);
    const apply = card.locator('[data-act="apply"]');
    await expect(apply).toHaveText('1 übernehmen');
    expect(await page.evaluate(async () => (await (await BL.store()).collection('werte').get()).size)).toBe(0);
    // bestätigen
    await r1.locator('[data-act="rowaccept"]').click();
    await expect(card.locator('tr[data-row="1"]')).toHaveClass(/st-neu/, { timeout: 10000 });
    await expect(card.locator('[data-act="apply"]')).toHaveText('2 übernehmen');
    await card.locator('[data-act="apply"]').click();
    await expect(co(page).locator('.prop[data-tool="propose_import"]')).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    const docs = await page.evaluate(async () => { const o = []; (await (await BL.store()).collection('werte').get()).forEach((d) => o.push(d.data())); return o.map((d) => d.marker).sort(); });
    expect(docs).toEqual(['alt', 'tg']);
  });
});
