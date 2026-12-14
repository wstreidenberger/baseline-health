/* Schlaf-Zusammenführung (Paket S1, src/core/71-health-map.js): sleepDocs, mergeSleep, sleepCompleteness, pickSleep, dedupeSleep, quelleVon, Phasen-RLE.
   Läuft ohne Browser: die Datei wird in einem vm-Kontext mit einem BL-Stub geladen (Muster wie stats.spec.mjs). Grundlage sind drei echte Nächte
   (test/fixtures/sleep-nights.json, 300 Tage zurückverschoben: Aufwachtage 07.–09.01.2026, Zeitzone Europe/Berlin). Zeitzone wird für diese Datei fest gesetzt. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const NIGHTS = JSON.parse(read('test/fixtures/sleep-nights.json'));
const EXPORT = JSON.parse(read('test/fixtures/export-sample.json'));

let TZ_OLD;
test.beforeAll(() => { TZ_OLD = process.env.TZ; process.env.TZ = 'Europe/Berlin'; });
test.afterAll(() => { if (TZ_OLD === undefined) delete process.env.TZ; else process.env.TZ = TZ_OLD; });

function load() {
  const BL = {};
  const ctx = vm.createContext({ BL, console, Math, Date, JSON, Object, Array, isFinite, String, Number, Set });
  vm.runInContext(read('src/core/71-health-map.js'), ctx, { filename: '71-health-map.js' });
  return BL.healthMap;
}
const docs = (M, payload = NIGHTS) => M.sleepDocs(payload, { quelle: 'mock' });
const byId = (list, id) => list.find((d) => d.id === id);
const MIN = 60000;

/* Ids der Fixture-Nächte (Berlin: UTC+1) */
const ID = {
  w07: '2026-01-07_2314_withings', f07: '2026-01-07_2326_google',
  w08: '2026-01-08_2333_withings', f08: '2026-01-08_2353_google',
  w09: '2026-01-09_2319_withings', f09a: '2026-01-09_2336_google', f09b: '2026-01-09_0603_google'
};

test.describe('Schlaf: sleepDocs, Phasen', () => {
  test('sleepDocs: bett_min, daten_min, ohneDaten_min und Phasenfolge je Sitzung (Nacht auf den 09.01. = 05.11. im Original)', () => {
    const M = load(), d = docs(M);
    expect(d.length).toBe(7);
    const teil1 = byId(d, ID.f09a), teil2 = byId(d, ID.f09b), wi = byId(d, ID.w09);
    expect(teil1).toMatchObject({ geraet: 'fitbit', src: 'google', bett_min: 386, daten_min: 206, ohneDaten_min: 180, schlaf: 197, tief: 21, rem: 0, leicht: 176, wach: 9 });
    expect(teil2).toMatchObject({ geraet: 'fitbit', bett_min: 207, daten_min: 85, ohneDaten_min: 122, schlaf: 74, rem: 37, leicht: 37, wach: 11 });
    expect(wi).toMatchObject({ geraet: 'withings', src: 'withings', bett_min: 627, daten_min: 627, ohneDaten_min: 0, schlaf: 596, tief: 47 });
    // Phasen: beginnen mit dem ersten Segment, Summe der Minuten = daten_min (Lücken zwischen Segmenten als N)
    for (const x of d) {
      const p = M.phasenParse(x.phasen);
      expect(p.length).toBeGreaterThan(0);
      expect(p[0].level).not.toBe('N');
      expect(p.filter((r) => r.level !== 'N').reduce((a, r) => a + r.min, 0)).toBe(x.daten_min);
    }
    expect(teil1.phasen.startsWith('W5,L21,D5')).toBe(true);
    expect(M.phasenParse(wi.phasen).reduce((a, r) => a + r.min, 0)).toBe(627);
    // Withings 08.01.: drei Minuten ohne Messwert mitten in der Nacht -> N3
    const w08 = byId(d, ID.w08);
    expect(w08).toMatchObject({ bett_min: 618, daten_min: 615, ohneDaten_min: 3 });
    expect(M.phasenParse(w08.phasen).filter((r) => r.level === 'N')).toEqual([{ level: 'N', min: 3 }]);
  });

  test('phasenRle und phasenParse: Verbinden gleicher Phasen, Lücken als N, Beschneiden, ungültige Teile werden ignoriert', () => {
    const M = load();
    const t = Date.parse('2026-01-09T22:00:00Z');
    const seg = (min, level, sec) => ({ dateTime: new Date(t + min * MIN).toISOString(), level, seconds: sec });
    const data = [seg(0, 'light', 600), seg(10, 'light', 300), seg(15, 'deep', 1800), seg(50, 'wake', 300), seg(55, 'rem', 600)];
    expect(M.phasenRle(data, t, t + 70 * MIN)).toBe('L15,D30,N5,W5,R10');
    expect(M.phasenRle(data, t + 5 * MIN, t + 40 * MIN)).toBe('L10,D25');   // beschnitten auf [5, 40]
    expect(M.phasenRle([], t, t + MIN)).toBe('');
    expect(M.phasenParse('L40,D50,R30,W5,A3,N12')).toEqual([
      { level: 'L', min: 40 }, { level: 'D', min: 50 }, { level: 'R', min: 30 }, { level: 'W', min: 5 }, { level: 'A', min: 3 }, { level: 'N', min: 12 }]);
    expect(M.phasenParse('')).toEqual([]);
    expect(M.phasenParse('X5,L')).toEqual([]);
  });
});

test.describe('Schlaf: mergeSleep', () => {
  test('zwei Fitbit-Teile derselben Nacht werden eine Nacht (Werte aus dem Plan), Withings bleibt eigene Sitzung', () => {
    const M = load(), m = M.mergeSleep(docs(M));
    expect(m.length).toBe(6);
    const n = byId(m, ID.f09a);
    expect(n).toMatchObject({ geraet: 'fitbit', datum: '2026-01-09', bett_min: 594, daten_min: 291, ohneDaten_min: 303, schlaf: 271, tief: 21, rem: 37, leicht: 213, wach: 20, teile: 2, luecke_min: 1, effizienz: null });
    expect(n.start).toBe(Date.parse('2026-01-08T22:36:00Z'));
    expect(n.ende).toBe(Date.parse('2026-01-09T08:30:00Z'));
    expect(n.fragmente.map((f) => f.id)).toEqual([ID.f09a, ID.f09b]);
    expect(n.fragmente.map((f) => f.schlaf)).toEqual([197, 74]);
    // Lücke zwischen den Teilen steht als N1 in der Phasenfolge; die Summe der Nicht-N-Minuten bleibt daten_min
    expect(M.phasenParse(n.phasen).filter((r) => r.level === 'N')).toEqual([{ level: 'N', min: 1 }]);
    expect(M.phasenParse(n.phasen).filter((r) => r.level !== 'N').reduce((a, r) => a + r.min, 0)).toBe(291);
    expect(byId(m, ID.f09b)).toBeUndefined();
    expect(byId(m, ID.w09).teile).toBeUndefined();
    // die anderen Nächte sind unverändert (gleiches Objekt)
    const d = docs(M);
    expect(byId(m, ID.f08)).toEqual(byId(d, ID.f08));
  });

  test('Abstand 90 min verbindet, 91 min nicht; Teile in verschiedenen Nachtfenstern (Nickerchen 14 Uhr) werden nie verbunden', () => {
    const M = load(), d = docs(M);
    const t1 = byId(d, ID.f09a), t2 = byId(d, ID.f09b);
    const shifted = (min) => ({ ...t2, id: 'x', start: t1.ende + min * MIN, ende: t1.ende + min * MIN + (t2.ende - t2.start) });
    expect(M.mergeSleep([t1, shifted(90)]).length).toBe(1);
    expect(M.mergeSleep([t1, shifted(91)]).length).toBe(2);
    // Nickerchen um 14 Uhr (lokal) direkt nach der Nacht: Abstand egal, anderes Fenster
    const nacht = { ...byId(d, ID.f08), ende: Date.parse('2026-01-08T10:40:00Z') };   // Nacht endet 11:40 Uhr lokal
    const nap = { ...t2, id: 'nap', start: Date.parse('2026-01-08T11:10:00Z'), ende: Date.parse('2026-01-08T11:50:00Z'), datum: '2026-01-08' };   // 12:10 Uhr, Abstand 30 min
    expect(M.nachtTag(nap.start)).toBeNull();
    expect(M.mergeSleep([nacht, nap]).length).toBe(2);
    // Beginn zwischen 12 und 20 Uhr (nachtTag null) verbindet nie, auch nicht mit einem Teil kurz nach 20 Uhr
    const vor20 = { ...nap, id: 'vor20', start: Date.parse('2026-01-08T18:30:00Z'), ende: Date.parse('2026-01-08T19:05:00Z') };   // 19:30–20:05 Uhr
    const nach20 = { ...nap, id: 'nach20', start: Date.parse('2026-01-08T19:20:00Z'), ende: Date.parse('2026-01-08T21:00:00Z') };   // 20:20 Uhr, Abstand 15 min
    expect(M.nachtTag(vor20.start)).toBeNull();
    expect(M.nachtTag(nach20.start)).toBe('2026-01-09');
    expect(M.mergeSleep([vor20, nach20]).length).toBe(2);
    // Teile verschiedener Quellen werden nie verbunden
    expect(M.mergeSleep([t1, { ...shifted(1), geraet: 'withings', src: 'withings', id: 'w' }]).length).toBe(2);
  });

  test('Idempotenz; zusammengeführte Nacht plus weiterer Teil; Kopie einer Sitzung wird nicht addiert', () => {
    const M = load(), d = docs(M);
    const once = M.mergeSleep(d), twice = M.mergeSleep(once);
    expect(twice).toEqual(once);
    // spätere Ergänzung: ein dritter Teil hängt an die schon zusammengeführte Nacht an, Fragmente werden fortgeschrieben
    const m = byId(once, ID.f09a), t2 = byId(d, ID.f09b);
    const t3 = { ...t2, id: 'dritter', start: m.ende + 20 * MIN, ende: m.ende + 40 * MIN, schlaf: 10, tief: 0, rem: 0, leicht: 10, wach: 0, bett_min: 20, daten_min: 10, ohneDaten_min: 10, phasen: 'L10' };
    const m3 = M.mergeSleep([m, t3]);
    expect(m3.length).toBe(1);
    expect(m3[0]).toMatchObject({ teile: 3, schlaf: 281, luecke_min: 21, bett_min: 594 + 40 });
    expect(m3[0].fragmente.map((f) => f.id)).toEqual([ID.f09a, ID.f09b, 'dritter']);
    // Kopie derselben Sitzung (z. B. Datei-Import): wird nicht addiert, schlaf bleibt 271; dedupeSleep räumt sie danach ab
    const kopie = { ...byId(d, ID.f09a), id: 'kopie', quelle: 'datei' };
    const mk = M.mergeSleep([...d.filter((x) => x.geraet === 'fitbit' && x.datum === '2026-01-09'), kopie]);
    expect(mk.map((x) => x.schlaf).sort()).toEqual([197, 271]);
    const dd = M.dedupeSleep(mk);
    expect(dd.filter((x) => x.geraet === 'fitbit').map((x) => x.schlaf)).toEqual([271]);
  });
});

test.describe('Schlaf: sleepCompleteness und pickSleep', () => {
  test('sleepCompleteness: Lücke geht vor Verhältnis; kurz; vollständig; ohne Withings kein Rückfall', () => {
    const M = load(), m = M.mergeSleep(docs(M));
    const f09 = byId(m, ID.f09a), w09 = byId(m, ID.w09), f08 = byId(m, ID.f08), w08 = byId(m, ID.w08);
    const c9 = M.sleepCompleteness(f09, w09);
    expect(c9.ok).toBe(false);
    expect(c9.grund).toBe('fitbit_unvollstaendig_luecke');
    expect(c9.ohneDaten_min).toBe(303);
    expect(c9.ratio).toBeCloseTo(271 / 596, 6);
    const c8 = M.sleepCompleteness(f08, w08);
    expect(c8).toMatchObject({ ok: true, grund: 'fitbit', ohneDaten_min: 0 });
    expect(c8.ratio).toBeCloseTo(558 / 569, 6);
    // synthetisch: keine Lücke, aber nur 350 min Schlaf gegen 596 -> zu kurz
    const kurz = M.sleepCompleteness({ ...f08, schlaf: 350, ohneDaten_min: 0 }, w09);
    expect(kurz).toMatchObject({ ok: false, grund: 'fitbit_unvollstaendig_kurz', ohneDaten_min: 0 });
    // Grenzen: genau 60 min ohne Daten und genau 70 % sind noch vollständig
    expect(M.sleepCompleteness({ ...f08, ohneDaten_min: 60, schlaf: 420 }, { ...w08, schlaf: 600 }).ok).toBe(true);
    expect(M.sleepCompleteness({ ...f08, ohneDaten_min: 61 }, w08).ok).toBe(false);
    // ohne Withings: kein Rückfall möglich, die Lücke macht die Nacht trotzdem unvollständig
    expect(M.sleepCompleteness(f09, null)).toMatchObject({ ok: false, grund: 'fitbit_unvollstaendig_luecke', ratio: null });
    expect(M.sleepCompleteness(f08, null).ok).toBe(true);
    // Altdokument ohne die neuen Felder: Lücke aus Bett minus Phasensumme
    const alt = { ...f09, ohneDaten_min: undefined, daten_min: undefined, bett_min: undefined };
    expect(M.sleepCompleteness(alt, w09).ohneDaten_min).toBe(303);
    // Sitzung ganz ohne Phasen: 0
    expect(M.sleepCompleteness({ start: 0, ende: 480 * MIN, schlaf: 470, tief: 0, rem: 0, leicht: 0, wach: 0, sonst: 0 }, null).ohneDaten_min).toBe(0);
  });

  test('pickSleep: Entscheidungen der drei echten Nächte, alt beidseitig gefüllt, keine Mittelung', () => {
    const M = load(), p = M.pickSleep(docs(M));
    expect(Object.keys(p).sort()).toEqual(['2026-01-07', '2026-01-08', '2026-01-09']);
    // 09.01. (05.11.): Fitbit unvollständig (303 min ohne Daten) -> Withings
    const n9 = p['2026-01-09'];
    expect(n9).toMatchObject({ quelle: 'withings', passiv: true, grund: 'fitbit_unvollstaendig_luecke', unsicher: false });
    expect(n9.nacht.id).toBe(ID.w09);
    expect(n9.nacht).toMatchObject({ schlaf: 596, tief: 47 });
    expect(n9.alt.fitbit).toMatchObject({ id: ID.f09a, teile: 2, bett_min: 594, daten_min: 291, ohneDaten_min: 303, schlaf: 271, tief: 21 });
    expect(n9.alt.withings.id).toBe(ID.w09);
    expect(n9.naps).toEqual([]);
    // 08.01. (04.11.): Fitbit vollständig
    const n8 = p['2026-01-08'];
    expect(n8).toMatchObject({ quelle: 'fitbit', passiv: false, grund: 'fitbit', unsicher: false });
    expect(n8.nacht).toMatchObject({ id: ID.f08, schlaf: 558, tief: 30 });
    expect(n8.alt.withings).toMatchObject({ id: ID.w08, schlaf: 569, tief: 28 });
    expect(n8.alt.fitbit.tief - n8.alt.withings.tief).toBe(2);   // Gerätevergleich (M6): Fitbit minus Withings = +2 min
    // 07.01. (03.11.)
    const n7 = p['2026-01-07'];
    expect(n7).toMatchObject({ quelle: 'fitbit', grund: 'fitbit' });
    expect(n7.nacht).toMatchObject({ id: ID.f07, schlaf: 614, tief: 23 });
    expect(n7.alt.withings).toMatchObject({ schlaf: 631, tief: 54 });
    // nie gemittelt: die Nacht ist genau eines der beiden Dokumente
    for (const x of Object.values(p)) expect([x.alt.fitbit, x.alt.withings]).toContain(x.nacht);
  });

  test('pickSleep: Nickerchen kommen aus derselben Quelle wie die Nacht; Withings-Nickerchen zählt nicht zu einer Fitbit-Nacht', () => {
    const M = load(), d = docs(M);
    const f8 = byId(d, ID.f08), w8 = byId(d, ID.w08);
    const fnap = { ...f8, id: 'fnap', start: Date.parse('2026-01-08T13:00:00Z'), ende: Date.parse('2026-01-08T13:30:00Z'), schlaf: 30, tief: 5, rem: 0, leicht: 25, wach: 0, bett_min: 30, daten_min: 30, ohneDaten_min: 0, phasen: 'L30' };
    const wnap = { ...w8, id: 'wnap', start: Date.parse('2026-01-08T14:00:00Z'), ende: Date.parse('2026-01-08T14:45:00Z'), schlaf: 45, tief: 8, rem: 0, leicht: 37, wach: 0, bett_min: 45, daten_min: 45, ohneDaten_min: 0, phasen: 'L45' };
    const p = M.pickSleep([...d, fnap, wnap])['2026-01-08'];
    expect(p.nacht.id).toBe(ID.f08);
    expect(p.naps.map((x) => x.id)).toEqual(['fnap']);
    expect(p.napMin).toBe(30);
    // Withings-Wahl (09.01.): Nickerchen aus Withings; das Fitbit-Teil 2 ist Teil der Fitbit-Nacht und kein Nickerchen
    const wnap9 = { ...byId(d, ID.w09), id: 'wnap9', start: Date.parse('2026-01-09T13:00:00Z'), ende: Date.parse('2026-01-09T13:40:00Z'), schlaf: 40, bett_min: 40, daten_min: 40, ohneDaten_min: 0, phasen: 'L40', datum: '2026-01-09' };
    const p9 = M.pickSleep([...d, wnap9])['2026-01-09'];
    expect(p9.quelle).toBe('withings');
    expect(p9.naps.map((x) => x.id)).toEqual(['wnap9']);
  });

  test('pickSleep: nur eine Quelle (nur Fitbit mit/ohne Lücke, nur Withings); Altlasten ohne src werden ignoriert', () => {
    const M = load(), d = docs(M);
    const nurF = M.pickSleep(d.filter((x) => x.geraet === 'fitbit'));
    expect(nurF['2026-01-08']).toMatchObject({ quelle: 'fitbit', grund: 'nur_fitbit', unsicher: false });
    expect(nurF['2026-01-09']).toMatchObject({ quelle: 'fitbit', grund: 'nur_fitbit', unsicher: true });
    expect(nurF['2026-01-09'].nacht.schlaf).toBe(271);
    expect(nurF['2026-01-09'].alt.withings).toBeNull();
    const nurW = M.pickSleep(d.filter((x) => x.geraet === 'withings'));
    expect(nurW['2026-01-09']).toMatchObject({ quelle: 'withings', passiv: true, grund: 'nur_withings', unsicher: false });
    expect(nurW['2026-01-09'].alt.fitbit).toBeNull();
    expect(M.pickSleep([{ ...d[0], src: undefined, geraet: 'fitbit' }])).toEqual({});
    expect(M.pickSleep(null)).toEqual({});
  });

  test('Altdaten ohne die neuen Felder (export-sample hc_schlaf): je Aufwachtag genau eine Nacht, wie vor der Änderung', () => {
    const M = load(), rows = Object.values(EXPORT.collections.hc_schlaf);
    expect(rows.length).toBeGreaterThan(50);
    expect(rows.every((r) => r.bett_min === undefined && r.phasen === undefined)).toBe(true);
    const p = M.pickSleep(rows);
    const tage = new Set(rows.filter((r) => r.src === 'google' || r.src === 'withings').map((r) => r.datum));
    expect(Object.keys(p).sort()).toEqual([...tage].sort());
    for (const [datum, x] of Object.entries(p)) {
      const tagesrows = rows.filter((r) => r.datum === datum && (r.src === 'google' || r.src === 'withings'));
      expect(x.nacht.datum).toBe(datum);
      expect(tagesrows.some((r) => r.id === x.nacht.id)).toBe(true);
      // Fitbit gewinnt, solange es eine Fitbit-Sitzung gibt und keine Withings-Messung dagegen steht (im Beispiel: nie eine Lücke)
      if (tagesrows.some((r) => r.src === 'google')) expect(x.nacht.src).toBe('google');
      expect(x.unsicher).toBe(false);
    }
  });
});

test.describe('Schlaf: dedupeSleep und Quellen', () => {
  test('dedupeSleep lässt Withings neben Fitbit stehen und räumt nur Kopien derselben Quelle ab (Gerät vor Datei, dann die längste)', () => {
    const M = load(), d = docs(M);
    expect(M.dedupeSleep(d).length).toBe(7);
    const f = byId(d, ID.f08);
    const kopieDatei = { ...f, id: 'datei', quelle: 'datei-xyz', schlaf: 570 };   // länger, aber Datei-Import
    const out = M.dedupeSleep([...d, kopieDatei]);
    expect(out.length).toBe(7);
    expect(byId(out, ID.f08)).toBeTruthy();
    expect(byId(out, 'datei')).toBeUndefined();
    const kopieGeraet = { ...f, id: 'geraet2', schlaf: 560 };   // beides Gerät: die längste
    const out2 = M.dedupeSleep([...d, kopieGeraet]);
    expect(byId(out2, 'geraet2')).toBeTruthy();
    expect(byId(out2, ID.f08)).toBeUndefined();
    // gleiche Id in zwei Quellen (Artifact: beide „_google“) ist keine Kopie
    const gleich = { ...byId(d, ID.w08), id: ID.f08, src: 'google', geraet: 'withings' };
    expect(M.dedupeSleep([f, gleich]).length).toBe(2);
  });

  test('quelleVon: Fitbit-Kennungen, Withings, unbekannt', () => {
    const M = load();
    expect(M.quelleVon({ sourceId: 'com.fitbit.FitbitMobile' })).toEqual({ src: 'google', geraet: 'fitbit' });
    expect(M.quelleVon({ sourceId: 'com.google.android.apps.fitbit' })).toEqual({ src: 'google', geraet: 'fitbit' });
    expect(M.quelleVon({ sourceId: 'com.withings.wiscale2' })).toEqual({ src: 'withings', geraet: 'withings' });
    expect(M.quelleVon({ sourceId: 'x', sourceName: 'Withings Sleep Analyzer' })).toEqual({ src: 'withings', geraet: 'withings' });
    expect(M.quelleVon({ sourceId: 'com.example.sleep' })).toEqual({ src: 'google', geraet: 'unbekannt' });
    expect(M.quelleVon({})).toEqual({ src: 'google', geraet: 'unbekannt' });
  });

  test('sleepRange: unbekannte Kennung im Minutenraster wird als Withings vermutet, ohne Raster bleibt sie google/unbekannt; quelle_id wird übernommen', () => {
    const M = load();
    const hc = JSON.parse(read('test/fixtures/sleep-nights-hc.json')).samples.sleep;
    const w = hc.find((s) => s.sourceId === 'com.withings.wiscale2' && s.startDate.startsWith('2026-01-08T22:19'));
    const f = hc.find((s) => s.sourceId === 'com.fitbit.FitbitMobile' && s.startDate.startsWith('2026-01-08T22:36'));
    const anon = (s) => ({ ...s, sourceId: 'com.example.unbekannt', sourceName: 'Unbekannt' });
    const pay = M.payload.sleepRange([anon(w), anon(f), f, w], '2026-01-01', '2026-01-31');
    const by = (id, gerat) => pay.sleep.filter((s) => s.source.id === id && s.geraet === gerat);
    expect(by('com.example.unbekannt', 'withings').length).toBe(1);
    expect(by('com.example.unbekannt', 'withings')[0]).toMatchObject({ src: 'withings', geraet_vermutet: true });
    expect(by('com.example.unbekannt', 'unbekannt').length).toBe(1);
    expect(by('com.example.unbekannt', 'unbekannt')[0]).toMatchObject({ src: 'google' });
    expect(by('com.example.unbekannt', 'unbekannt')[0].geraet_vermutet).toBeUndefined();
    const d = M.sleepDocs(pay, { quelle: 'mock' });
    const v = d.find((x) => x.geraet_vermutet);
    expect(v).toMatchObject({ geraet: 'withings', src: 'withings', quelle_id: 'com.example.unbekannt' });
    expect(d.find((x) => x.quelle_id === 'com.fitbit.FitbitMobile')).toMatchObject({ geraet: 'fitbit' });
    expect(d.filter((x) => x.geraet === 'unbekannt').length).toBe(1);
  });

  test('sameSleep erkennt fehlende neue Felder: ein Altdokument wird einmal ergänzt, danach nicht mehr', () => {
    const M = load(), d = docs(M);
    const neu = byId(d, ID.f08);
    expect(M.sameSleep({ ...neu }, neu)).toBe(true);
    const alt = { ...neu }; delete alt.phasen; delete alt.bett_min; delete alt.daten_min; delete alt.ohneDaten_min;
    expect(M.sameSleep(alt, neu)).toBe(false);
  });
});
