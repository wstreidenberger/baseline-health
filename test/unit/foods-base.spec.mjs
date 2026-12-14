/* Basis-Lebensmitteldatenbank (src/data/foods-base.js, erzeugt aus dem BLS 4.0 durch build/foods-base.mjs; Plan B.5 Punkt 6).
   Läuft ohne Browser: die Datei wird in einem vm-Kontext mit leerem BL-Stub geladen. Die Rohdatei (tools/raw/) ist nicht im Repo;
   die Stichproben unten stehen deshalb als Zahlen im Test, ein Abgleich mit der xlsx läuft nur, wenn sie lokal vorhanden ist. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = path.join(ROOT, 'src/data/foods-base.js');
const RAW = path.join(ROOT, 'tools/raw/bls/BLS_4_0_2025_DE/BLS_4_0_Daten_2025_DE.xlsx');

const KATEGORIEN = ['Gemüse', 'Obst', 'Protein', 'Milchprodukt', 'Getreide', 'Nüsse/Samen', 'Fett/Öl', 'Getränk', 'Süßes/Snack', 'Sonstiges'];
const TAGS = ['vegan', 'vegetarisch', 'pescetarisch', 'tierisch', 'fleisch', 'fisch', 'lowcarb', 'keto', 'roh', 'basisch', 'vollkorn', 'fermentiert', 'verarbeitet'];
const ALLERGENE = ['gluten', 'krebstiere', 'eier', 'fisch', 'erdnuesse', 'soja', 'milch', 'schalenfruechte', 'sellerie', 'senf', 'sesam', 'sulfite', 'lupinen', 'weichtiere', 'laktose', 'fruktose_hoch', 'histamin_hoch'];
const NUTR = ['kcal', 'protein_g', 'fett_g', 'ges_fett_g', 'kh_g', 'zucker_g', 'ballaststoffe_g', 'salz_g', 'vitd_ug', 'jod_ug', 'zink_mg', 'vite_mg', 'eisen_mg', 'mg_mg', 'ca_mg', 'k_mg', 'se_ug', 'folat_ug', 'vita_ug', 'b2_mg', 'b12_ug', 'vitc_mg', 'vitk_ug', 'epa_dha_mg'];

function load() {
  const ctx = { BL: { data: {} } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(FILE, 'utf8'), ctx, { filename: 'foods-base.js' });
  const fb = ctx.BL.data.foodsBase;
  const rows = fb.rows.map((r) => Object.fromEntries(fb.cols.map((c, i) => [c, r[i]])));
  return { fb, rows, byId: new Map(rows.map((r) => [r.id, r])) };
}

test.describe('Basis-Lebensmitteldatenbank (BLS 4.0)', () => {
  test('Umfang, eindeutige Schlüssel, Quell-ID und Dateigröße', () => {
    const { fb, rows } = load();
    expect(rows.length).toBeGreaterThanOrEqual(250);
    expect(rows.length).toBeLessThanOrEqual(400);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    expect(new Set(rows.map((r) => r.de)).size).toBe(rows.length);
    expect(new Set(rows.map((r) => r.en)).size).toBe(rows.length);
    for (const r of rows) {
      expect(r.src, r.id).toMatch(/^bls:[A-Z0-9]{7}$/);
      expect(r.bn, r.id).toBeTruthy();
      expect(r.id, r.id).toMatch(/^[a-z0-9_]+$/);
      expect(r.de.length, r.id).toBeGreaterThan(1);
      expect(r.en.length, r.id).toBeGreaterThan(1);
    }
    expect(fb.cols.slice(0, 9)).toEqual(['id', 'de', 'en', 'kat', 'tags', 'alg', 'portion', 'src', 'bn']);
    expect(fb.cols.slice(9)).toEqual(NUTR);
    for (const r of fb.rows) expect(r.length).toBe(fb.cols.length);
    expect(fs.statSync(FILE).size).toBeLessThan(120 * 1024);
    expect(fb.meta.lizenz).toBe('CC BY 4.0');
    expect(fb.meta.herausgeber).toBe('Max Rubner-Institut');
    expect(fb.meta.zitat).toContain('10.25826/Data20251217-134202-0');
    const head = fs.readFileSync(FILE, 'utf8').slice(0, 3000);
    expect(head).toContain('CC BY 4.0');
    expect(head).toContain('Max Rubner-Institut');
  });

  test('Kategorien, Tags und Allergen-Schlüssel nur aus den erlaubten Listen; Portion mit Gramm- oder Milliliterangabe', () => {
    const { rows } = load();
    for (const r of rows) {
      expect(KATEGORIEN, r.id).toContain(r.kat);
      for (const t of r.tags) expect(TAGS, r.id + ' ' + t).toContain(t);
      for (const a of r.alg) expect(ALLERGENE, r.id + ' ' + a).toContain(a);
      expect(new Set(r.tags).size, r.id).toBe(r.tags.length);
      expect(new Set(r.alg).size, r.id).toBe(r.alg.length);
      expect(r.portion, r.id).toMatch(/\d+(,\d+)?\s*(g|ml)$/);
    }
  });

  test('Zahlen: nie negativ, kcal 0 bis 900, Protein+Fett+KH höchstens 100 g, fehlende Werte sind null (Selen immer)', () => {
    const { rows } = load();
    for (const r of rows) {
      for (const k of NUTR) {
        const v = r[k];
        expect(v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0), `${r.id}.${k}=${v}`).toBe(true);
      }
      expect(r.kcal, r.id).not.toBeNull();
      expect(r.kcal).toBeGreaterThanOrEqual(0);
      expect(r.kcal).toBeLessThanOrEqual(900);
      expect((r.protein_g || 0) + (r.fett_g || 0) + (r.kh_g || 0), r.id).toBeLessThanOrEqual(100.5);
      expect(r.ges_fett_g === null || r.fett_g === null || r.ges_fett_g <= r.fett_g + 0.01, r.id + ' ges. Fett > Fett').toBe(true);
      expect(r.zucker_g === null || r.kh_g === null || r.zucker_g <= r.kh_g + 0.01, r.id + ' Zucker > KH').toBe(true);
      expect(r.se_ug, r.id + ' Selen steht nicht im BLS 4.0').toBeNull();
    }
    expect(rows.filter((r) => r.protein_g === null).length).toBeLessThan(10);
  });

  test('Plausibilität: Energie ungefähr 4 x Protein + 4 x KH + 9 x Fett + 2 x Ballaststoffe', () => {
    const { rows } = load();
    /* Zitronensaft/Zitrone und Essig: der BLS rechnet Energie aus organischen Säuren (Zitronen-, Essigsäure) mit, die hier nicht als Spalte stehen */
    const SAEURE = new Set(['zitrone', 'apfelessig', 'balsamico']);
    for (const r of rows) {
      const e = 4 * (r.protein_g || 0) + 4 * (r.kh_g || 0) + 9 * (r.fett_g || 0) + 2 * (r.ballaststoffe_g || 0);
      const tol = SAEURE.has(r.id) ? 25 : Math.max(15, 0.15 * r.kcal);
      expect(Math.abs(e - r.kcal), `${r.id}: kcal ${r.kcal}, gerechnet ${e.toFixed(0)}`).toBeLessThanOrEqual(tol);
    }
  });

  test('Verteilung: mindestens 60 vegane Zeilen, mindestens 20 Milch-Alternativen/Hülsenfrüchte, alle Kategorien belegt', () => {
    const { rows } = load();
    expect(rows.filter((r) => r.tags.includes('vegan')).length).toBeGreaterThanOrEqual(60);
    const alt = rows.filter((r) => /drink|joghurt \(|Sojajoghurt|Kokosmilch/i.test(r.de) && r.tags.includes('vegan')
      || /Linsen|Kichererbsen|Bohnen|Erbsen|Sojabohnen|Mungbohnen|Tofu|Seitan/.test(r.de) && r.tags.includes('vegan'));
    expect(alt.length).toBeGreaterThanOrEqual(20);
    for (const k of KATEGORIEN) expect(rows.filter((r) => r.kat === k).length, k).toBeGreaterThan(0);
  });

  test('Tags und Allergene sind in sich stimmig (Ernährungsformen E.2, Allergene E.3)', () => {
    const { rows } = load();
    for (const r of rows) {
      const t = new Set(r.tags);
      if (t.has('vegan')) {
        for (const x of ['tierisch', 'fleisch', 'fisch']) expect(t.has(x), `${r.id} vegan und ${x}`).toBe(false);
        for (const a of ['milch', 'laktose', 'eier', 'fisch', 'krebstiere', 'weichtiere']) expect(r.alg, `${r.id} vegan mit Allergen ${a}`).not.toContain(a);
        expect(t.has('vegetarisch') && t.has('pescetarisch'), r.id).toBe(true);
      }
      if (t.has('fleisch')) { expect(t.has('tierisch'), r.id).toBe(true); expect(t.has('vegetarisch') || t.has('pescetarisch'), r.id).toBe(false); }
      if (t.has('fisch')) { expect(t.has('tierisch') && t.has('pescetarisch'), r.id).toBe(true); expect(t.has('vegetarisch'), r.id).toBe(false); }
      if (t.has('tierisch') && !t.has('fleisch') && !t.has('fisch')) expect(t.has('vegetarisch'), r.id).toBe(true);
      if (t.has('keto')) expect(t.has('lowcarb'), r.id).toBe(true);
      if (t.has('lowcarb')) expect(r.kh_g, r.id).toBeLessThanOrEqual(5);
      if (r.alg.includes('laktose')) expect(r.alg, r.id).toContain('milch');
      if (r.tags.includes('fisch')) expect(r.alg.includes('fisch') || r.alg.includes('krebstiere') || r.alg.includes('weichtiere'), r.id).toBe(true);
    }
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get('skyr').alg).toEqual(expect.arrayContaining(['milch', 'laktose']));
    expect(byId.get('haferflocken').alg).toContain('gluten');
    expect(byId.get('tofu').alg).toContain('soja');
    expect(byId.get('ei').alg).toContain('eier');
    expect(byId.get('mandeln').alg).toContain('schalenfruechte');
    expect(byId.get('walnussoel').alg).toContain('schalenfruechte');   // Abnahme: Nussöl wie Sesamöl (sesam) kennzeichnen
    expect(byId.get('erdnuesse').alg).toContain('erdnuesse');
    expect(byId.get('lachs').tags).toEqual(expect.arrayContaining(['tierisch', 'fisch', 'pescetarisch']));
    expect(byId.get('haehnchenbrust').tags).toEqual(expect.arrayContaining(['tierisch', 'fleisch']));
  });

  test('Stichproben gegen die BLS-Rohdaten: Haferflocken, Linsen, Tofu, Skyr, Ei, Lachs', () => {
    const { byId } = load();
    const S = {
      haferflocken: { src: 'bls:C133000', bn: 'Hafer Flocken', kcal: 348, protein_g: 13.22, fett_g: 6.65, kh_g: 53.3, ballaststoffe_g: 10.983 },
      linsen_trocken: { src: 'bls:H725100', bn: 'Linse reif', kcal: 323, protein_g: 23.357, fett_g: 1.7, kh_g: 44.8, ballaststoffe_g: 17.6 },
      tofu: { src: 'bls:H861000', bn: 'Tofu', kcal: 115, protein_g: 15.51, fett_g: 5.63, kh_g: 0, ballaststoffe_g: 1.3 },
      skyr: { src: 'bls:M710100', bn: 'Skyr, Frischkäse < 10 % Fett i. Tr.', kcal: 64, protein_g: 10.35, fett_g: 0.84, kh_g: 3.19 },
      ei: { src: 'bls:E111100', bn: 'Hühnerei roh', kcal: 135, protein_g: 13.175, fett_g: 9, kh_g: 0.34, b12_ug: 2.7 },
      lachs: { src: 'bls:T410100', bn: 'Lachs roh', kcal: 180, protein_g: 19.9, fett_g: 11.2, epa_dha_mg: 1812 }
    };
    for (const [id, exp] of Object.entries(S)) {
      const r = byId.get(id);
      expect(r, id).toBeTruthy();
      for (const [k, v] of Object.entries(exp)) expect(r[k], `${id}.${k}`).toBe(v);
    }
  });

  test('Abgleich mit der xlsx (nur wenn tools/raw/ lokal vorhanden): alle Quell-IDs und Namen, Kernwerte unverändert', async () => {
    test.skip(!fs.existsSync(RAW), 'Rohdatei nicht vorhanden (tools/raw/ ist nicht im Repo)');
    const { default: ExcelJS } = await import('exceljs');
    const { rows } = load();
    const want = new Map(rows.map((r) => [r.src.slice(4), r]));
    const wb = new ExcelJS.stream.xlsx.WorkbookReader(RAW, { sharedStrings: 'cache', worksheets: 'emit', styles: 'ignore', hyperlinks: 'ignore' });
    let header = null, seen = 0;
    for await (const ws of wb) {
      for await (const row of ws) {
        const v = row.values.slice(1);
        if (!header) { header = v.map((x) => String(x)); continue; }
        const r = want.get(v[0]);
        if (!r) continue;
        seen++;
        expect(v[1], r.id).toBe(r.bn);
        const col = (code) => header.findIndex((h) => h.split(' ')[0] === code);
        for (const [code, field] of [['ENERCC', 'kcal'], ['PROT625', 'protein_g'], ['FAT', 'fett_g'], ['CHO', 'kh_g']]) {
          const x = v[col(code)];
          if (typeof x === 'number') expect(r[field], `${r.id}.${field}`).toBeCloseTo(x, 2); else expect(r[field], `${r.id}.${field}`).toBeNull();
        }
      }
      break;
    }
    expect(seen).toBe(rows.length);
  });
});
