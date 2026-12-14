/* Erzeugt src/data/foods-base.js (Basis-Lebensmitteldatenbank, Paket P3) aus dem Bundeslebensmittelschlüssel 4.0.
   Aufruf: npm run foods   (oder: node build/foods-base.mjs [--raw <xlsx>] [--list <json>] [--out <js>] [--check])
   Läuft NICHT in `npm run build`: die Rohdatei liegt nicht im Repo (tools/raw/ steht in .gitignore). Die erzeugte Datei wird committet.

   Rohdatei holen (einmalig, Lizenz CC BY 4.0, siehe Kopf der erzeugten Datei):
     mkdir -p tools/raw/bls && cd tools/raw/bls
     curl -O https://blsdb.de/assets/uploads/BLS_4_0_2025_DE.zip && unzip BLS_4_0_2025_DE.zip
   Standardpfad: tools/raw/bls/BLS_4_0_2025_DE/BLS_4_0_Daten_2025_DE.xlsx

   Eingaben: die xlsx (Blatt 1: Zeile 1 Kopf, danach je Lebensmittel eine Zeile; Spalten BLS-Code, Name DE, Name EN, danach je Nährstoff
   drei Spalten Gehalt / Datenherkunft / Referenz, alle Werte je 100 g essbarer Anteil) und build/foods-base.list.json (Auswahl).
   Die xlsx ist fremde Eingabe: sie wird nur gelesen (exceljs, Streaming), nichts daraus ausgeführt.

   Spaltenzuordnung (Kopfzeile der 4.0-Datei, Nährstoffcode ist das erste Wort der Spaltenüberschrift; weicht von den Kürzeln im Plan ab):
     kcal ENERCC | protein_g PROT625 | fett_g FAT | ges_fett_g FASAT | kh_g CHO (verfügbare Kohlenhydrate) | zucker_g SUGAR (Mono- und Disaccharide)
     ballaststoffe_g FIBT | salz_g NACL (fehlt NACL: NA in mg x 2,5421 / 1000) | vitd_ug VITD | jod_ug ID (Iodid) | zink_mg ZN | vite_mg VITE (alpha-Tocopherol)
     eisen_mg FE | mg_mg MG | ca_mg CA | k_mg K | se_ug: BLS 4.0 enthält kein Selen -> immer null | folat_ug FOL (Folat-Äquivalent) | vita_ug VITA (Retinol-Äquivalent)
     b2_mg RIBF | b12_ug VITB12 | vitc_mg VITC | vitk_ug VITK | epa_dha_mg (F20:5CN3 + F22:6CN3) x 1000, nur wenn beide Werte vorliegen
   Nicht numerische Zellen ("-" = nicht bestimmt, "TR" = Spuren, "<LOD", "<LOQ") werden zu null. Es wird nie ein Wert erfunden oder auf 0 gesetzt;
   eine 0 steht nur dort, wo die Quelle selbst 0 angibt (z. B. "Logische Null"). Werte auf 3 Nachkommastellen gerundet (Salz, EPA+DHA ebenso).

   Abgeleitete Werte (aus den BLS-Zahlen, nicht von Hand):
     alg laktose        wenn LACS (Laktose) > 0,1 g/100 g (dann zusätzlich alg milch; ein solcher Eintrag darf nicht das Tag vegan tragen)
     alg fruktose_hoch  wenn FRUS (Fruktose) >= 3 g/100 g und FRUS > GLUS (Fruktose-Überschuss gegenüber Glukose)
     tags lowcarb       wenn kh_g <= 5 g/100 g (nicht bei Getränken)
     tags keto          wenn lowcarb und Fett liefert >= 60 % der Energie (fett_g x 9 >= 0,6 x kcal)
   Von Hand in der Liste: Gruppen-Tags, übrige Tags, übrige Allergen-Schlüssel, Standardportion, englischer Name.
*/
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const arg = (name, def) => { const i = process.argv.indexOf(name); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def; };
const RAW = path.resolve(ROOT, arg('--raw', 'tools/raw/bls/BLS_4_0_2025_DE/BLS_4_0_Daten_2025_DE.xlsx'));
const LIST = path.resolve(ROOT, arg('--list', 'build/foods-base.list.json'));
const OUT = path.resolve(ROOT, arg('--out', 'src/data/foods-base.js'));
const CHECK_ONLY = process.argv.includes('--check');

/* Erlaubte Schlüssel (Plan B.3, E.2, E.3). Die Liste wird dagegen geprüft; foods-base.spec.mjs prüft die erzeugte Datei erneut. */
export const KATEGORIEN = ['Gemüse', 'Obst', 'Protein', 'Milchprodukt', 'Getreide', 'Nüsse/Samen', 'Fett/Öl', 'Getränk', 'Süßes/Snack', 'Sonstiges'];
export const TAGS = ['vegan', 'vegetarisch', 'pescetarisch', 'tierisch', 'fleisch', 'fisch', 'lowcarb', 'keto', 'roh', 'basisch', 'vollkorn', 'fermentiert', 'verarbeitet'];
export const ALLERGENE = ['gluten', 'krebstiere', 'eier', 'fisch', 'erdnuesse', 'soja', 'milch', 'schalenfruechte', 'sellerie', 'senf', 'sesam', 'sulfite', 'lupinen', 'weichtiere', 'laktose', 'fruktose_hoch', 'histamin_hoch'];

/* Ausgabespalten: [Feld, Quelle]. Quelle = BLS-Nährstoffcode, oder eine Funktion (Zeile -> Zahl|null). */
const NUTR_COLS = [
  ['kcal', 'ENERCC'], ['protein_g', 'PROT625'], ['fett_g', 'FAT'], ['ges_fett_g', 'FASAT'], ['kh_g', 'CHO'], ['zucker_g', 'SUGAR'], ['ballaststoffe_g', 'FIBT'],
  ['salz_g', (v) => (v('NACL') !== null ? v('NACL') : v('NA') !== null ? v('NA') * 2.5421 / 1000 : null)],
  ['vitd_ug', 'VITD'], ['jod_ug', 'ID'], ['zink_mg', 'ZN'], ['vite_mg', 'VITE'], ['eisen_mg', 'FE'], ['mg_mg', 'MG'], ['ca_mg', 'CA'], ['k_mg', 'K'],
  ['se_ug', () => null],
  ['folat_ug', 'FOL'], ['vita_ug', 'VITA'], ['b2_mg', 'RIBF'], ['b12_ug', 'VITB12'], ['vitc_mg', 'VITC'], ['vitk_ug', 'VITK'],
  ['epa_dha_mg', (v) => (v('F20:5CN3') !== null && v('F22:6CN3') !== null ? (v('F20:5CN3') + v('F22:6CN3')) * 1000 : null)],
];
const NEEDED = ['ENERCC', 'PROT625', 'FAT', 'FASAT', 'CHO', 'SUGAR', 'FIBT', 'NACL', 'NA', 'VITD', 'ID', 'ZN', 'VITE', 'FE', 'MG', 'CA', 'K', 'FOL', 'VITA', 'RIBF', 'VITB12', 'VITC', 'VITK', 'F20:5CN3', 'F22:6CN3', 'LACS', 'FRUS', 'GLUS'];
const COLS = ['id', 'de', 'en', 'kat', 'tags', 'alg', 'portion', 'src', 'bn', ...NUTR_COLS.map((c) => c[0])];

const round3 = (x) => Math.round(x * 1000) / 1000;
const cellValue = (c) => (c && typeof c === 'object' ? (c.result !== undefined ? c.result : c.richText ? c.richText.map((t) => t.text).join('') : null) : c);

async function readRaw(file, wanted) {
  if (!fs.existsSync(file)) throw new Error(`Rohdatei fehlt: ${file}\nAnleitung im Kopf von build/foods-base.mjs (Download von blsdb.de, Lizenz CC BY 4.0).`);
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.stream.xlsx.WorkbookReader(file, { sharedStrings: 'cache', worksheets: 'emit', styles: 'ignore', hyperlinks: 'ignore' });
  let header = null; const colOf = {}; const found = new Map();
  for await (const ws of wb) {
    for await (const row of ws) {
      const vals = row.values.slice(1).map(cellValue);
      if (!header) {
        header = vals;
        if (header[0] !== 'BLS Code') throw new Error('Unerwartete Kopfzeile (erste Spalte: ' + header[0] + ')');
        for (let i = 3; i < header.length; i += 3) { const code = String(header[i]).split(' ')[0]; colOf[code] = i; }
        for (const c of NEEDED) if (!(c in colOf)) throw new Error('Nährstoffspalte fehlt in der xlsx: ' + c);
        continue;
      }
      const code = vals[0];
      if (wanted.has(code)) found.set(code, vals);
    }
    break; // nur das erste Blatt
  }
  return { colOf, found, header };
}

function buildRows(items, raw) {
  const rows = []; const stats = { nullByCol: {}, derived: { laktose: 0, fruktose_hoch: 0, lowcarb: 0, keto: 0 } };
  for (const it of items) {
    const r = raw.found.get(it.bls);
    if (!r) throw new Error(`BLS-Code ${it.bls} (${it.id}) nicht in der xlsx`);
    if (r[1] !== it.blsName) throw new Error(`BLS-Name weicht ab bei ${it.id} (${it.bls}): Liste "${it.blsName}", xlsx "${r[1]}"`);
    const v = (code) => { const x = r[raw.colOf[code]]; return typeof x === 'number' ? x : null; };
    const vals = NUTR_COLS.map(([field, src]) => {
      const x = typeof src === 'function' ? src(v) : v(src);
      if (x === null) return null;
      if (x < 0) throw new Error(`Negativer Wert ${field} bei ${it.id}`);
      return round3(x);
    });
    const byField = Object.fromEntries(NUTR_COLS.map((c, i) => [c[0], vals[i]]));
    const tags = [...it.tags], alg = [...it.alg];
    const lacs = v('LACS'), frus = v('FRUS'), glus = v('GLUS');
    if (lacs !== null && lacs > 0.1 && !alg.includes('laktose')) { alg.push('laktose'); stats.derived.laktose++; if (!alg.includes('milch')) alg.push('milch'); }
    if (tags.includes('vegan') && (alg.includes('milch') || alg.includes('eier') || alg.includes('fisch') || alg.includes('krebstiere'))) throw new Error(`Widerspruch bei ${it.id}: Tag vegan, aber Allergen ${alg.join(',')}`);
    if (frus !== null && frus >= 3 && frus > (glus || 0) && !alg.includes('fruktose_hoch')) { alg.push('fruktose_hoch'); stats.derived.fruktose_hoch++; }
    if (it.kat !== 'Getränk' && byField.kh_g !== null && byField.kh_g <= 5 && !tags.includes('lowcarb')) {
      tags.push('lowcarb'); stats.derived.lowcarb++;
      if (byField.fett_g !== null && byField.kcal !== null && byField.fett_g * 9 >= 0.6 * byField.kcal) { tags.push('keto'); stats.derived.keto++; }
    }
    NUTR_COLS.forEach((c, i) => { if (vals[i] === null) stats.nullByCol[c[0]] = (stats.nullByCol[c[0]] || 0) + 1; });
    rows.push([it.id, it.de, it.en, it.kat, tags, ALLERGENE.filter((a) => alg.includes(a)), it.portion, 'bls:' + it.bls, it.blsName, ...vals]);
  }
  return { rows, stats };
}

function validateList(list) {
  const ids = new Set(), de = new Set(); const err = [];
  for (const it of list.items) {
    if (ids.has(it.id)) err.push('doppelte id ' + it.id); ids.add(it.id);
    if (de.has(it.de)) err.push('doppelter Name ' + it.de); de.add(it.de);
    if (!/^[a-z0-9_]+$/.test(it.id)) err.push('id ungültig: ' + it.id);
    if (!KATEGORIEN.includes(it.kat)) err.push(`Kategorie ungültig bei ${it.id}: ${it.kat}`);
    for (const t of it.tags) if (!TAGS.includes(t)) err.push(`Tag ungültig bei ${it.id}: ${t}`);
    for (const a of it.alg) if (!ALLERGENE.includes(a)) err.push(`Allergen ungültig bei ${it.id}: ${a}`);
    if (!/\d+\s*(g|ml)$/.test(it.portion)) err.push(`Portion ohne Gramm/Milliliter bei ${it.id}: ${it.portion}`);
    if (!/^[A-Z0-9]{7}$/.test(it.bls)) err.push(`BLS-Code ungültig bei ${it.id}: ${it.bls}`);
  }
  if (err.length) throw new Error('Auswahlliste fehlerhaft:\n  ' + err.join('\n  '));
}

function render(list, rows) {
  const m = list.meta;
  const head = `/* Basis-Lebensmitteldatenbank (Paket P3), ERZEUGT von build/foods-base.mjs (npm run foods). Nicht von Hand ändern: Auswahl in build/foods-base.list.json ändern, Skript neu laufen lassen.

   Quelle:    Bundeslebensmittelschlüssel (BLS), Version 4.0 (Datei ${m.datei}, Stand der Datenbank: Dezember 2025)
   Herausgeber: Max Rubner-Institut (MRI), Karlsruhe
   Zitierweise: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 - Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0
   Lizenz:    Creative Commons Namensnennung 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/ ; Nutzung ausdrücklich auch für App- und Softwareentwicklung (blsdb.de).
   Änderungen: Auswahl von ${rows.length} Lebensmitteln aus ${'7.140'} Datensätzen, Auswahl einzelner Nährstoffe, deutsche Anzeigenamen, englische Namen, Standardportionen, Tags und Allergene ergänzt,
               Salz aus Natrium berechnet wo NACL fehlt, EPA+DHA aus C20:5 n-3 und C22:6 n-3 summiert, Werte auf 3 Nachkommastellen gerundet. Die Zahlen selbst stammen unverändert aus dem BLS.
   Erzeugt:   ${m.erzeugt} (Version ${m.version} der Auswahlliste)

   Aufbau: BL.data.foodsBase = { meta, cols, rows }. rows[i] ist ein Array in der Reihenfolge von cols (kompakt statt ein Objekt je Zeile). Werte je 100 g essbarer Anteil
   (Getränke: je 100 g, nicht umgerechnet auf ml; Dichte 1,0 bis 1,03). Fehlt ein Wert in der Quelle, steht null (nie 0 erfunden). Selen (se_ug) ist im BLS 4.0 nicht enthalten, daher überall null.
   Spalten: id (Slug) | de, en (Anzeigename) | kat (Kategorie wie im Modul er) | tags | alg (Allergene/Unverträglichkeiten, Schlüssel nach Plan E.3) | portion (Standardportion, z. B. "1 Ei (M) 60 g")
            | src ("bls:<BLS-Code>", daraus src:{db:"BLS4", id:"<BLS-Code>"}) | bn (Bezeichnung im BLS, Zustand roh/gekocht steht dort) | kcal ... epa_dha_mg (Einheiten siehe meta.einheiten).
   Annahmen: Portionen sind übliche Haushaltsmaße (Annahme, keine BLS-Werte). Gruppen-Tags: vegan, vegetarisch, pescetarisch bedeuten "geeignet für"; tierisch, fleisch, fisch sind die Ausschluss-Tags der
             Ernährungsformen (Plan E.2). Allergene sind Hinweise nach typischer Rezeptur und ersetzen nicht die Zutatenliste; histamin_hoch ist eine Zuordnung nach gängigen Listen (reifer Käse, Wurst,
             Konserven, Tomate, Spinat, Essig, Sojasauce u. a.), laktose und fruktose_hoch sind aus den BLS-Zahlen abgeleitet (Regeln im Kopf von build/foods-base.mjs).
             Bezugszustand: Beilagen (Reis, Nudeln, Hülsenfrüchte, Getreide) als trocken und gekocht, Fleisch und Fisch roh (Einkaufsgewicht), Gemüse und Obst roh, Kartoffeln gekocht und roh. */
`;
  const meta = {
    quelle: 'BLS 4.0', herausgeber: 'Max Rubner-Institut', lizenz: 'CC BY 4.0', version: m.version, stand: m.erzeugt,
    zitat: 'Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 - Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0',
    url: 'https://blsdb.de', basis: 'je 100 g essbarer Anteil',
    einheiten: { kcal: 'kcal', protein_g: 'g', fett_g: 'g', ges_fett_g: 'g', kh_g: 'g', zucker_g: 'g', ballaststoffe_g: 'g', salz_g: 'g', vitd_ug: 'µg', jod_ug: 'µg', zink_mg: 'mg', vite_mg: 'mg', eisen_mg: 'mg', mg_mg: 'mg', ca_mg: 'mg', k_mg: 'mg', se_ug: 'µg', folat_ug: 'µg', vita_ug: 'µg', b2_mg: 'mg', b12_ug: 'µg', vitc_mg: 'mg', vitk_ug: 'µg', epa_dha_mg: 'mg' },
  };
  const body = rows.map((r) => JSON.stringify(r)).join(',\n');
  return `${head}BL.data = BL.data || {};\nBL.data.foodsBase = {\nmeta:${JSON.stringify(meta)},\ncols:${JSON.stringify(COLS)},\nrows:[\n${body}\n]};\n`;
}

const list = JSON.parse(fs.readFileSync(LIST, 'utf8'));
validateList(list);
if (CHECK_ONLY) { console.log(`Auswahlliste ok: ${list.items.length} Einträge`); process.exit(0); }
const raw = await readRaw(RAW, new Set(list.items.map((i) => i.bls)));
const { rows, stats } = buildRows(list.items, raw);
fs.writeFileSync(OUT, render(list, rows));
const size = fs.statSync(OUT).size;
console.log(`foods-base: ${rows.length} Zeilen -> ${path.relative(ROOT, OUT)} (${(size / 1024).toFixed(1)} KB)`);
console.log('null je Spalte:', JSON.stringify(stats.nullByCol));
console.log('abgeleitet:', JSON.stringify(stats.derived));
