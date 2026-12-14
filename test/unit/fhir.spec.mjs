/* FHIR-Export (src/core/87-fhir.js, src/data/fhir-codes.js, C5). Läuft ohne Browser: die Dateien werden in einem vm-Kontext mit einem kleinen BL-Stub geladen,
   die Datenbank ist ein Speicher im Arbeitsspeicher. Es gibt keinen FHIR-Validator im Projekt; geprüft wird eine kleine Struktur (Pflichtfelder von R4 je Ressource,
   Referenzen, Einheiten, Codes aus der Tabelle). Nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const PARTS = { de: JSON.parse(read('src/i18n/parts/fhir.de.json')), en: JSON.parse(read('src/i18n/parts/fhir.en.json')) };

/* Speicher mit collection(c).get(), .where(feld, '>=', x).get() und doc(path).get() */
function makeStore(init) {
  const db = JSON.parse(JSON.stringify(init || {}));
  const snap = (c, id) => ({ id, exists: db[c] && db[c][id] !== undefined, data: () => JSON.parse(JSON.stringify(db[c][id])) });
  const q = (c, f) => ({
    get: async () => ({ docs: Object.keys(db[c] || {}).filter((id) => f(db[c][id])).map((id) => snap(c, id)) }),
    where: (field, op, val) => q(c, (d) => f(d) && (op === '>=' ? String(d[field] || '') >= val : op === '==' ? d[field] === val : true))
  });
  return { db, collection: (c) => q(c, () => true), doc: (p) => { const [c, id] = p.split('/'); return { get: async () => snap(c, id) }; } };
}
const fmt = (s, p) => s.replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? p[k] : m));

function load(store, profile) {
  const saved = [];
  const BL = {
    data: {}, store: async () => store, profileId: 'main', config: { get: () => ({ profile: profile || {} }) },
    t: (k, p, lang) => { const s = (PARTS[lang || 'de'] || PARTS.de)[k]; if (s == null) throw new Error('Schlüssel fehlt: ' + k); return fmt(s, p); },
    i18n: { lang: () => 'de' }, files: { saveText: async (o) => { saved.push(o); return { ok: true }; } }
  };
  const ctx = vm.createContext({ BL, window: {}, console, Math, Date, JSON, Object, Array, isFinite, String, Number, Promise, Set });
  for (const f of ['src/data/bw-catalog.js', 'src/data/fhir-codes.js', 'src/core/87-fhir.js']) vm.runInContext(read(f), ctx, { filename: f });
  return { BL, saved };
}

const one = (v, n = 1) => ({ n, sum: v * n, min: v, max: v, avg: v });
const T_BP = new Date(2026, 9, 31, 7, 30, 0).getTime();
const T_BP2 = new Date(2026, 9, 29, 21, 5, 0).getTime();
const FIXTURE = {
  hc_tage: {
    'Ruhepuls__2026-10-30': { id: 'Ruhepuls__2026-10-30', typ: 'Ruhepuls', datum: '2026-10-30', felder: { Ruheherzfrequenz: one(54) }, datenquelle: 'Health Connect', quelle: 'health-connect' },
    'Gewicht__2026-10-30': { id: 'Gewicht__2026-10-30', typ: 'Gewicht', datum: '2026-10-30', felder: { Gewicht: one(82.3, 2), 'Körperfettanteil': one(18.2) }, datenquelle: 'Health Connect', quelle: 'health-connect' },
    'Schritte__2026-10-30': { id: 'Schritte__2026-10-30', typ: 'Schritte', datum: '2026-10-30', felder: { Schritte: { n: 1, sum: 9000, min: 9000, max: 9000, avg: 9000 } } },
    'HRV__2026-10-30': { id: 'HRV__2026-10-30', typ: 'HRV', datum: '2026-10-30', felder: { 'HRV (Nacht, RMSSD)': one(48) } },
    'VO2max__2026-10-29': { id: 'VO2max__2026-10-29', typ: 'VO2max', datum: '2026-10-29', felder: { 'VO2max (ml/min/kg)': one(45.1) }, methode: 'Cooper', quelle: 'manuell', datenquelle: 'manuell' },
    'Puls__2026-10-30': { id: 'Puls__2026-10-30', typ: 'Puls', datum: '2026-10-30', felder: { Puls: one(70) } },
    'Gewicht__2026-08-01': { id: 'Gewicht__2026-08-01', typ: 'Gewicht', datum: '2026-08-01', felder: { Gewicht: one(84) } }
  },
  hc_blutdruck: {
    '2026-10-31T073000': { id: '2026-10-31T073000', datum: '2026-10-31', zeit: '07:30', t: T_BP, sys: 122, dia: 78, puls: 61, quelle: 'manuell' },
    '2026-10-29T210500': { id: '2026-10-29T210500', datum: '2026-10-29', zeit: '21:05', t: T_BP2, sys: 130, dia: 84, puls: null, quelle: 'health-connect' }
  },
  hc_schlaf: {
    s1: { id: 's1', datum: '2026-10-31', src: 'google', quelle: 'health-connect', start: new Date(2026, 9, 30, 23, 10).getTime(), ende: new Date(2026, 9, 31, 6, 58).getTime(), schlaf: 428, tief: 70, rem: 95, leicht: 263, wach: 40, datenquelle: 'Health Connect' }
  },
  hc_glukose: { '2026-10-30': { id: '2026-10-30', datum: '2026-10-30', n: 20, punkte: [[480, 100]], kennzahlen: { mittel: 123.5, sd: 42.7, cv: 34.6 } } },
  koerper_messungen: { '2026-10-29': { datum: '2026-10-29', koerperfett_pct: 16.4, taille_cm: 88, fettfreie_masse_kg: 62, viszeralfett_wert: 420, viszeralfett_einheit: 'g', quelle: 'dexa' } },
  dd_tests: { '2026-10-20': { datum: '2026-10-20', grip_l_kg: 41.5, grip_r_kg: 39, pushups: 25 } },
  werte: {
    'hb__2026-10-30': { id: 'hb__2026-10-30', marker: 'hb', datum: '2026-10-30', wert: 15.1 },
    'ldl__2026-10-30': { id: 'ldl__2026-10-30', marker: 'ldl', datum: '2026-10-30', wert: 70, q: '<', ref_lo: 0, ref_hi: 115, einheit: 'mg/dl', ref_quelle: 'Labor X', labor: 'Labor X', notiz: 'nüchtern' },
    'eigen__2026-10-30': { id: 'eigen__2026-10-30', marker: 'eigen', datum: '2026-10-30', wert: 3.2 },
    'hb__2026-01-01': { id: 'hb__2026-01-01', marker: 'hb', datum: '2026-01-01', wert: 14.8 }
  },
  marker: { eigen: { id: 'eigen', name: 'Eigener Marker', unit: 'mmol/l', cat: 'Sonstige' } },
  sp_items: {
    a: { id: 'a', name: 'Vitamin D3', kategorie: 'Supplement', status: 'aktiv', dosierung: '2000 IE täglich', seit: '03.2024', zweck: 'Ergänzung' },
    b: { id: 'b', name: 'Magnesium', kategorie: 'Supplement', status: 'unregelmaessig', dosierung: '300 mg' },
    c: { id: 'c', name: 'Zink', kategorie: 'Supplement', status: 'pausiert' },
    d: { id: 'd', name: 'Alt', kategorie: 'Supplement', status: 'gestrichen', seit: '2023-05-02' },
    e: { id: 'e', name: 'Neu', kategorie: 'Supplement', status: 'geplant' }
  },
  sp_kaeufe: { k1: { id: 'k1', item: 'a', datum: '2026-09-01', marke: 'Marke X' } },
  injektionen: {
    i1: { id: 'i1', datum: '2026-10-27', zeit: '08:15', praeparat: 'Präparat A', dosis_mg: 100, dosis_text: '100 mg', stelle: 'Gesäß links', notiz: 'ohne Besonderheiten' },
    i2: { id: 'i2', datum: '2026-10-20', praeparat: 'Präparat A', dosis_text: 'eine halbe Ampulle', stelle: 'Oberschenkel' },
    i3: { id: 'i3', datum: '2026-02-01', praeparat: 'Präparat B', dosis_mg: 50 }
  }
};
const RANGE = { von: '2026-10-01', bis: '2026-10-31' };
const PROFIL = { name: 'Max Beispiel', geburtsdatum: '1981-03-10', geschlecht: 'm', groesse_cm: 180 };
const LOINC_ERLAUBT = ['29463-7', '8302-2', '85354-9', '8480-6', '8462-4', '8867-4', '40443-4', '2708-6', '9279-1', '41982-0', '2339-0', '94122-9', '80404-7'];
const UCUM_ERLAUBT = new Set(['kg', 'cm', 'mm[Hg]', '/min', '%', 'mg/dL', 'mL/min/kg', 'ms', 'min', 's', 'kcal', 'Cel', 'g/cm2', 'g', 'cm2', '{steps}', '{repetitions}', '{score}', '{level}', 'mg',
  'mmol/L', 'ug/L', 'ng/L', '10*6/uL', 'g/dL', 'fL', 'pg', '10*3/uL', 'nmol/L', 'ng/mL', 'pmol/L', '[IU]/L', 'ug/dL', 'm[IU]/L', 'ng/dL', 'mmol/mol', 'u[IU]/mL', 'mg/L', 'mL/min', 'U/L', 'pg/mL', 'umol/L']);
const walk = (o, fn) => { if (Array.isArray(o)) o.forEach((x) => walk(x, fn)); else if (o && typeof o === 'object') { fn(o); Object.values(o).forEach((x) => walk(x, fn)); } };
const res = (b, t) => b.entry.map((e) => e.resource).filter((r) => r.resourceType === t);

test.describe('BL.fhir.bundle', () => {
  test('Struktur: Bundle collection mit Zeitstempel, fullUrl = urn:uuid:<id>, Pflichtfelder je Ressource, keine leeren Werte (undefined, NaN, null)', async () => {
    const { BL } = load(makeStore(FIXTURE), PROFIL);
    const b = await BL.fhir.bundle({ ...RANGE });
    expect(b.resourceType).toBe('Bundle'); expect(b.type).toBe('collection');
    expect(b.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const ids = new Set();
    for (const e of b.entry) {
      const r = e.resource;
      expect(r.id).toMatch(UUID); expect(e.fullUrl).toBe('urn:uuid:' + r.id); ids.add(r.id);
      if (r.resourceType === 'Observation') {
        expect(r.status).toBe('final'); expect(r.code && (r.code.coding || r.code.text)).toBeTruthy(); expect(r.category[0].coding[0].system).toBe('http://terminology.hl7.org/CodeSystem/observation-category');
        expect(Boolean(r.effectiveDateTime) !== Boolean(r.effectivePeriod)).toBe(true);
        expect(Boolean(r.valueQuantity) !== Boolean(r.component && !r.valueQuantity) || Boolean(r.component)).toBe(true);
      } else if (r.resourceType === 'MedicationStatement') {
        expect(r.status).toMatch(/^(active|on-hold|stopped|intended|unknown)$/); expect(r.medicationCodeableConcept.text).toBeTruthy(); expect(r.subject).toBeTruthy();
      } else if (r.resourceType === 'MedicationAdministration') {
        expect(r.status).toBe('completed'); expect(r.medicationCodeableConcept.text).toBeTruthy(); expect(r.subject).toBeTruthy(); expect(r.effectiveDateTime).toBeTruthy();
        if (r.dosage) expect(r.dosage.dose).toBeTruthy();                       /* R4 mad-1: Dosierung nur mit Dosis */
      } else throw new Error('unerwarteter Typ ' + r.resourceType);
    }
    expect(ids.size).toBe(b.entry.length);                                       /* IDs eindeutig */
    const json = JSON.stringify(b);
    expect(json).not.toMatch(/undefined|NaN|null|Infinity/);
    walk(b, (o) => { if ('value' in o && 'unit' in o) { expect(typeof o.value).toBe('number'); expect(typeof o.unit).toBe('string'); } });
  });

  test('Anzahl der Ressourcen entspricht der erwarteten Zählung je Quelle und Zeitraum (Dokumente außerhalb des Zeitraums fehlen)', async () => {
    const { BL } = load(makeStore(FIXTURE), PROFIL);
    const b = await BL.fhir.bundle({ ...RANGE });
    const s = BL.fhir.summary(b);
    /* Observation: Tageswerte 6 (Ruhepuls 1, Gewicht + Körperfett 2, Schritte 1, HRV RMSSD 1, VO2max 1; Typ "Puls" ohne Zuordnung bleibt draußen) + Blutdruck 2 + Puls aus Blutdruck 1
       + Schlaf 1 + Glukose 1 + Körpermessung 4 (KFA, Taille, FFM, Viszeralfett) + Tests 3 + Labor 3 = 21 */
    expect(s.je.Observation).toBe(21);
    expect(s.je.MedicationStatement).toBe(5);
    expect(s.je.MedicationAdministration).toBe(2);                              /* i3 liegt vor dem Zeitraum */
    expect(s.je.Patient).toBeUndefined();
    expect(s.gesamt).toBe(28);
    expect(s.beobachtungen).toEqual({ 'vital-signs': 8, laboratory: 4, activity: 3, exam: 6 });
    /* ohne Zeitraum: auch die älteren Dokumente (Gewicht August, Blutwert Januar, Injektion Februar) */
    const alle = BL.fhir.summary(await BL.fhir.bundle({}));
    expect(alle.je.Observation).toBe(23); expect(alle.je.MedicationAdministration).toBe(3);
    /* .rejects geht über Realm-Grenzen nicht */
    expect(await BL.fhir.bundle({ von: '2026-11-01', bis: '2026-10-01' }).then(() => null, (e) => e.message)).toBe('Der Beginn liegt nach dem Ende des Zeitraums.');
  });

  test('Patient nur mit stammdaten:true; ohne bleiben Name, Geburtsdatum und Geschlecht aus dem gesamten Bundle heraus', async () => {
    const { BL } = load(makeStore(FIXTURE), PROFIL);
    const ohne = await BL.fhir.bundle({ ...RANGE });
    expect(res(ohne, 'Patient')).toHaveLength(0);
    const jo = JSON.stringify(ohne);
    for (const s of ['Max Beispiel', '1981-03-10', 'birthDate', '"gender"', 'Patient']) expect(jo).not.toContain(s);
    expect(res(ohne, 'MedicationStatement')[0].subject.reference).toBeUndefined();
    expect(res(ohne, 'MedicationStatement')[0].subject.display).toBe('Person (ohne Namen)');
    const mit = await BL.fhir.bundle({ ...RANGE, stammdaten: true });
    const p = res(mit, 'Patient');
    expect(p).toHaveLength(1);
    expect(p[0].name).toEqual([{ text: 'Max Beispiel' }]); expect(p[0].birthDate).toBe('1981-03-10'); expect(p[0].gender).toBe('male');
    const refs = new Set(); walk(mit, (o) => { if (o.subject && o.subject.reference) refs.add(o.subject.reference); });
    expect([...refs]).toEqual(['urn:uuid:' + p[0].id]);                           /* alle Ressourcen zeigen auf den Patienten */
    expect(mit.entry.length).toBe(ohne.entry.length + 1);
  });

  test('LOINC-Codes stammen nur aus der Tabelle des Plans; Blutmarker und übrige Werte gehen mit lokalem Code und Text hinaus', async () => {
    const { BL } = load(makeStore(FIXTURE), PROFIL);
    const b = await BL.fhir.bundle({});
    const loinc = new Set(); const lokal = new Set();
    walk(b, (o) => { if (o.system === 'http://loinc.org') loinc.add(o.code); if (o.system === 'urn:baseline:marker' || o.system === 'urn:baseline:messwert') lokal.add(o.system + '|' + o.code); });
    expect(loinc.size).toBeGreaterThan(5);
    for (const c of loinc) expect(LOINC_ERLAUBT).toContain(c);
    expect([...loinc].sort()).toEqual(expect.arrayContaining(['29463-7', '40443-4', '41982-0', '85354-9', '8480-6', '8462-4', '8867-4', '94122-9', '2339-0']));
    expect(lokal.has('urn:baseline:marker|hb')).toBe(true); expect(lokal.has('urn:baseline:marker|ldl')).toBe(true); expect(lokal.has('urn:baseline:marker|eigen')).toBe(true);
    expect(lokal.has('urn:baseline:messwert|schritte')).toBe(true); expect(lokal.has('urn:baseline:messwert|hrv_rmssd')).toBe(true); expect(lokal.has('urn:baseline:messwert|schlafdauer')).toBe(true);
    /* RMSSD hat keinen LOINC-Code: SDNN-Code darf dafür nicht stehen */
    const rm = res(b, 'Observation').find((o) => o.code.coding[0].code === 'hrv_rmssd');
    expect(rm.code.text).toContain('RMSSD'); expect(rm.code.coding[0].system).toBe('urn:baseline:messwert');
    walk(b, (o) => { if (o.system === 'http://unitsofmeasure.org') expect(UCUM_ERLAUBT.has(o.code), o.code).toBe(true); });
    for (const o of res(b, 'Observation')) expect(o.code.text, JSON.stringify(o.code)).toBeTruthy();
  });

  test('Blutdruck als Panel mit Komponenten (mm[Hg]), Zeit mit Verschiebung; Puls als eigene Herzfrequenz; Schlaf mit Dauer, Phasen und Zeitraum', async () => {
    const { BL } = load(makeStore(FIXTURE), PROFIL);
    const b = await BL.fhir.bundle({ ...RANGE });
    const obs = res(b, 'Observation');
    const bp = obs.filter((o) => o.code.coding[0].code === '85354-9');
    expect(bp).toHaveLength(2);
    const a = bp.find((o) => o.component[0].valueQuantity.value === 122);
    expect(a.component.map((c) => c.code.coding[0].code)).toEqual(['8480-6', '8462-4']);
    expect(a.component[1].valueQuantity).toMatchObject({ value: 78, unit: 'mmHg', system: 'http://unitsofmeasure.org', code: 'mm[Hg]' });
    expect(a.effectiveDateTime).toMatch(/^2026-10-31T07:30:00[+-]\d{2}:\d{2}$/);
    expect(new Date(a.effectiveDateTime).getTime()).toBe(T_BP);                   /* die Verschiebung stimmt */
    expect(a.note).toEqual([{ text: 'von Hand eingetragen' }]);
    const hr = obs.filter((o) => o.code.coding[0].code === '8867-4');
    expect(hr).toHaveLength(1); expect(hr[0].valueQuantity.value).toBe(61);
    const sl = obs.find((o) => o.code.coding[0].code === 'schlafdauer');
    expect(sl.valueQuantity).toMatchObject({ value: 428, unit: 'min', code: 'min' });
    expect(sl.component.map((c) => [c.code.text, c.valueQuantity.value])).toEqual([['Tiefschlaf', 70], ['REM-Schlaf', 95], ['Leichtschlaf', 263], ['Wachzeit im Bett', 40]]);
    expect(new Date(sl.effectivePeriod.start).getTime()).toBe(new Date(2026, 9, 30, 23, 10).getTime());
    expect(new Date(sl.effectivePeriod.end).getTime()).toBe(new Date(2026, 9, 31, 6, 58).getTime());
  });

  test('Laborwert: Einheit nach UCUM, Vergleichszeichen, Referenzbereich mit Quelle; ohne Labor-Referenz der Richtwert der App; keine Interpretation', async () => {
    const { BL } = load(makeStore(FIXTURE), PROFIL);
    const b = await BL.fhir.bundle({ ...RANGE });
    const lab = (m) => res(b, 'Observation').find((o) => o.code.coding[0].system === 'urn:baseline:marker' && o.code.coding[0].code === m);
    const ldl = lab('ldl');
    expect(ldl.category[0].coding[0].code).toBe('laboratory');
    expect(ldl.valueQuantity).toEqual({ value: 70, unit: 'mg/dl', system: 'http://unitsofmeasure.org', code: 'mg/dL', comparator: '<' });
    expect(ldl.referenceRange[0]).toMatchObject({ low: { value: 0, code: 'mg/dL' }, high: { value: 115, code: 'mg/dL' }, text: 'Labor X' });
    expect(ldl.note.map((n) => n.text)).toEqual(['Labor: Labor X', 'nüchtern']);
    const hb = lab('hb');
    expect(hb.valueQuantity).toMatchObject({ value: 15.1, unit: 'g/dl', code: 'g/dL' });
    expect(hb.referenceRange[0].text).toBe('Richtwert der App');                     /* Katalog-Richtwert, nicht vom Labor */
    expect(hb.code.coding[0].display).toBe('Hämoglobin');
    const eigen = lab('eigen');
    expect(eigen.code.text).toBe('Eigener Marker'); expect(eigen.valueQuantity).toMatchObject({ value: 3.2, code: 'mmol/L' }); expect(eigen.referenceRange).toBeUndefined();
    expect(JSON.stringify(b)).not.toContain('interpretation');
  });

  test('Medikation: Status-Abbildung, Marke im Namen, Dosierung, Beginn aus „seit“ (nur wenn lesbar), Hinweis bei unregelmäßiger Einnahme', async () => {
    const { BL } = load(makeStore(FIXTURE), PROFIL);
    const m = res(await BL.fhir.bundle({ ...RANGE }), 'MedicationStatement');
    const by = (t) => m.find((x) => x.medicationCodeableConcept.text.startsWith(t));
    expect(m.map((x) => [x.medicationCodeableConcept.text, x.status]).sort()).toEqual([['Alt', 'stopped'], ['Magnesium', 'active'], ['Neu', 'intended'], ['Vitamin D3 (Marke X)', 'active'], ['Zink', 'on-hold']]);
    expect(by('Vitamin D3').dosage).toEqual([{ text: '2000 IE täglich' }]);
    expect(by('Vitamin D3').effectivePeriod).toEqual({ start: '2024-03' });
    expect(by('Alt').effectivePeriod).toEqual({ start: '2023-05-02' });
    expect(by('Zink').effectivePeriod).toBeUndefined();
    expect(by('Magnesium').note.map((n) => n.text)).toContain('Unregelmäßige Einnahme');
    expect(by('Vitamin D3').reasonCode).toEqual([{ text: 'Ergänzung' }]);
  });

  test('Injektionen als MedicationAdministration: Dosis in mg (UCUM) mit Stelle; ohne mg-Wert steht die Angabe in der Notiz und es gibt keine Dosierung', async () => {
    const { BL } = load(makeStore(FIXTURE), PROFIL);
    const a = res(await BL.fhir.bundle({ ...RANGE }), 'MedicationAdministration');
    const i1 = a.find((x) => x.dosage);
    expect(i1.dosage).toEqual({ text: '100 mg', site: { text: 'Gesäß links' }, dose: { value: 100, unit: 'mg', system: 'http://unitsofmeasure.org', code: 'mg' } });
    expect(i1.effectiveDateTime).toMatch(/^2026-10-27T08:15:00[+-]\d{2}:\d{2}$/);
    expect(i1.note).toEqual([{ text: 'ohne Besonderheiten' }]);
    const i2 = a.find((x) => !x.dosage);
    expect(i2.effectiveDateTime).toBe('2026-10-20');
    expect(i2.note.map((n) => n.text)).toEqual(['Dosis: eine halbe Ampulle', 'Injektionsstelle: Oberschenkel']);
  });

  test('Deterministisch: derselbe Bestand ergibt dieselben IDs und Einträge; Sprache der Beschriftungen wählbar (en), Codes bleiben gleich', async () => {
    const { BL } = load(makeStore(FIXTURE), PROFIL);
    const a = await BL.fhir.bundle({ ...RANGE, stammdaten: true });
    const b = await BL.fhir.bundle({ ...RANGE, stammdaten: true });
    expect(JSON.stringify(b.entry)).toBe(JSON.stringify(a.entry));
    expect(b.id).toBe(a.id);
    const en = await BL.fhir.bundle({ ...RANGE, lang: 'en' });
    const w = (bd) => res(bd, 'Observation').find((o) => o.code.coding[0].code === '29463-7');
    expect(w(en).code.text).toBe('Body weight'); expect(w(a).code.text).toBe('Körpergewicht');
    expect(w(en).code.coding).toEqual(w(a).code.coding);
    expect(res(en, 'MedicationStatement')[0].subject.display).toBe('Person (unnamed)');
    expect(w(a).note.map((n) => n.text)).toEqual(['Tagesmittel aus 2 Werten', 'Quelle: Health Connect']);
  });

  test('Leerer Speicher: Bundle ohne Einträge ist gültig; share speichert baseline-fhir-<datum>.json als application/fhir+json', async () => {
    const { BL, saved } = load(makeStore({}), {});
    const b = await BL.fhir.bundle({});
    expect(b.resourceType).toBe('Bundle'); expect(b.type).toBe('collection'); expect(b.entry).toBeUndefined();
    expect(BL.fhir.summary(b)).toEqual({ gesamt: 0, je: {}, beobachtungen: {} });
    await BL.fhir.share({});
    expect(saved).toHaveLength(1);
    expect(saved[0].filename).toMatch(/^baseline-fhir-\d{4}-\d{2}-\d{2}\.json$/); expect(saved[0].mime).toBe('application/fhir+json');
    expect(JSON.parse(saved[0].data).resourceType).toBe('Bundle');
  });
});

test.describe('Beschriftungen', () => {
  test('de und en haben dieselben Schlüssel; jeder im Code benutzte fhir.-Schlüssel ist vorhanden', () => {
    expect(Object.keys(PARTS.en).sort()).toEqual(Object.keys(PARTS.de).sort());
    const src = read('src/core/87-fhir.js');
    const keys = new Set([...src.matchAll(/"(fhir\.[a-z_.]+)"/g)].map((m) => m[1]).filter((k) => !k.endsWith('.')));   /* Präfixe wie "fhir.l." laufen über die Tabellen */
    for (const k of keys) expect(PARTS.de[k], k).toBeTruthy();
    const tab = src.slice(src.indexOf('var TAGE'), src.indexOf('/* ---------- Bausteine'));
    const tabellen = [...tab.matchAll(/key: "([a-z_0-9]+)"/g)].map((m) => m[1]).concat([...tab.matchAll(/\["[a-z_0-9]+", "([a-z_0-9]+)", "[^"]+"/g)].map((m) => m[1]));
    expect(tabellen.length).toBeGreaterThan(25);
    for (const t of new Set(tabellen)) expect(PARTS.de['fhir.l.' + t], t).toBeTruthy();
  });
});
