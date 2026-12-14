/* Blutdruck aus Google Drive (1.8.1): CSV-Parser, Dateiwahl, Dublettenregel und Dokument-IDs (src/core/71-health-map.js: driveFileInfo, drivePick, driveParseCsv, driveMerge, bpDocs).
   Läuft ohne Browser in einem vm-Kontext mit BL-Stub; Zeitzone fest Europe/Berlin. Alle Werte synthetisch. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let TZ_OLD;
test.beforeAll(() => { TZ_OLD = process.env.TZ; process.env.TZ = 'Europe/Berlin'; });
test.afterAll(() => { if (TZ_OLD === undefined) delete process.env.TZ; else process.env.TZ = TZ_OLD; });

function load() {
  const BL = {};
  const ctx = vm.createContext({ BL, console, Math, Date, JSON, Object, Array, isFinite, String, Number, Set, parseFloat });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/71-health-map.js'), 'utf8'), ctx, { filename: '71-health-map.js' });
  return BL.healthMap;
}
const CSV = 'Datum,Zeit,Systolisch,Diastolisch\n2026.11.07 09:56:34,09:56:34,122.0,68.0\n2026.11.06 08:01:02,08:01:02,118.0,70.0\n';

test.describe('Blutdruck aus Drive: Parser', () => {
  test('Echte Tagesdatei vom 08.11.2026: Diastolisch vor Systolisch, Puls 0, Kommentar leer', () => {
    const M = load();
    const r = M.driveParseCsv('Datum,Zeit,Diastolisch,Systolisch,Puls,Kommentar\n2026.11.08 09:54:52,09:54:52,65.0,119.0,0,\n2026.11.08 09:55:41,09:55:41,63.0,117.0,0,\n');
    expect(r).toMatchObject({ zeilen: 2, verworfen: 0 });
    expect(r.rows[0]).toEqual({ t: new Date(2026, 10, 8, 9, 54, 52).getTime(), sys: 119, dia: 65, puls: null });
    const p = M.driveParseCsv('Datum,Zeit,Diastolisch,Systolisch,Puls,Kommentar\n2026.11.08 09:54:52,09:54:52,65.0,119.0,58,\n');
    expect(p.rows[0].puls).toBe(58);
  });
  test('Beispielzeile: Ortszeit, Werte gerundet, keine Pulsspalte', () => {
    const M = load(), r = M.driveParseCsv(CSV);
    expect(r).toMatchObject({ zeilen: 2, verworfen: 0 });
    expect(r.rows[0]).toEqual({ t: new Date(2026, 10, 7, 9, 56, 34).getTime(), sys: 122, dia: 68, puls: null });
    expect(M.ymd(r.rows[1].t)).toBe('2026-11-06');
  });
  test('BOM, CRLF, Semikolon, Dezimalkomma, Leerzeilen, Zeit ohne Sekunden', () => {
    const M = load();
    const r = M.driveParseCsv('﻿Datum;Zeit;Systolisch;Diastolisch\r\n2026.10.25 09:40;09:40;112,0;63,0\r\n\r\n');
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ sys: 112, dia: 63, t: new Date(2026, 9, 25, 9, 40, 0).getTime() });
  });
  test('Unbrauchbares wird verworfen und gezählt: Text, 0-Werte, sys <= dia, Unsinn', () => {
    const M = load();
    const r = M.driveParseCsv('Datum,Zeit,Systolisch,Diastolisch\nkaputt,x,1,2\n2026.11.01 07:00:00,07:00:00,0.0,0.0\n2026.11.01 07:01:00,07:01:00,80.0,120.0\n2026.11.01 07:02:00,07:02:00,500.0,70.0\n2026.11.01 07:03:00,07:03:00,120.0,80.0\n');
    expect(r.rows).toHaveLength(1);
    expect(r.zeilen).toBe(5);
    expect(r.verworfen).toBe(4);
    expect(M.driveParseCsv('').rows).toEqual([]);
    expect(M.driveParseCsv(null).rows).toEqual([]);
  });
});

test.describe('Blutdruck aus Drive: Dateiwahl', () => {
  test('Dateinamen: Tag, rollierender Bereich, Fremdes', () => {
    const M = load();
    expect(M.driveFileInfo('Blutdruck 2026.11.07 Health Connect.csv')).toEqual({ kind: 'tag', von: '2026-11-07', bis: '2026-11-07' });
    expect(M.driveFileInfo('Blutdruck 2026.10.09-2026.11.07 Health Connect.csv')).toEqual({ kind: 'bereich', von: '2026-10-09', bis: '2026-11-07' });
    expect(M.driveFileInfo('Puls 2026.11.07 Health Connect.csv')).toBeNull();
    expect(M.driveFileInfo('Blutdruck 2026.11.07 Health Connect.csv.bak')).toBeNull();
    expect(M.driveFileInfo(undefined)).toBeNull();
  });
  test('neueste Bereichsdatei plus Tagesdateien danach; ältere Bereiche, gedeckte Tage und Fremdes entfallen', () => {
    const M = load();
    const f = (id, name) => ({ id, name });
    const pick = M.drivePick([
      f('r1', 'Blutdruck 2026.09.09-2026.10.08 Health Connect.csv'), f('r2', 'Blutdruck 2026.10.09-2026.11.07 Health Connect.csv'),
      f('d1', 'Blutdruck 2026.11.07 Health Connect.csv'), f('d2', 'Blutdruck 2026.11.08 Health Connect.csv'), f('d3', 'Blutdruck 2026.11.09 Health Connect.csv'),
      f('d3b', 'Blutdruck 2026.11.09 Health Connect.csv'), f('x', 'Notizen.csv'), { id: '', name: 'Blutdruck 2026.11.10 Health Connect.csv' }]);
    expect(pick.map((p) => p.id)).toEqual(['r2', 'd2', 'd3']);
  });
  test('ohne Bereichsdatei: alle Tagesdateien in Reihenfolge', () => {
    const M = load();
    expect(M.drivePick([{ id: 'b', name: 'Blutdruck 2026.11.08 Health Connect.csv' }, { id: 'a', name: 'Blutdruck 2026.11.07 Health Connect.csv' }]).map((p) => p.id)).toEqual(['a', 'b']);
    expect(M.drivePick([])).toEqual([]);
  });
});

test.describe('Blutdruck aus Drive: Dublettenregel', () => {
  const T = new Date(2026, 9, 25, 9, 40, 26).getTime();
  test('gleicher Zeitstempel und gleiche Werte (Tagesdatei und Bereichsdatei) = eine Messung', () => {
    const M = load();
    const m = M.driveMerge([{ t: T, sys: 122, dia: 74 }, { t: T, sys: 122, dia: 74 }]);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ t: T, sys: 122, dia: 74, quelle: 'drive', puls: null, nr: 1 });
  });
  test('gleicher Zeitstempel, andere Werte (25.10.2026 09:40:26: 112/63 und 122/74): beide bleiben; Reihenfolge der Dateien egal; erste ohne Suffix, zweite -2', () => {
    const M = load();
    const a = M.driveMerge([{ t: T, sys: 122, dia: 74 }, { t: T, sys: 112, dia: 63 }]), b = M.driveMerge([{ t: T, sys: 112, dia: 63 }, { t: T, sys: 122, dia: 74 }]);
    expect(a).toEqual(b);
    const docs = M.bpDocs(a, { quelle: 'x' });
    expect(docs.map((d) => d.id)).toEqual(['2026-10-25T094026', '2026-10-25T094026-2']);
    expect(docs[0]).toMatchObject({ sys: 112, dia: 63, zeit: '09:40', quelle: 'drive' });
    expect(docs[1]).toMatchObject({ sys: 122, dia: 74, quelle: 'drive' });
  });
  test('drei Messungen derselben Sekunde: -2 und -3; Wiederholung eines Wertepaars zählt nicht doppelt', () => {
    const M = load();
    const docs = M.bpDocs(M.driveMerge([{ t: T, sys: 130, dia: 80 }, { t: T, sys: 110, dia: 60 }, { t: T, sys: 120, dia: 70 }, { t: T, sys: 110, dia: 60 }]), {});
    expect(docs.map((d) => d.id + ':' + d.sys)).toEqual(['2026-10-25T094026:110', '2026-10-25T094026-2:120', '2026-10-25T094026-3:130']);
  });
  test('ohne dupOk (Health Connect, Baseline-Weg) bleibt bpDocs bei „letzter gewinnt“ je ID', () => {
    const M = load();
    const docs = M.bpDocs([{ t: T, sys: 110, dia: 60, quelle: 'x' }, { t: T, sys: 120, dia: 70, quelle: 'x' }], {});
    expect(docs).toHaveLength(1);
    expect(docs[0].sys).toBe(120);
  });
});

test.describe('Blutdruck aus Drive: Wochendatei von Health Sync', () => {
  const WOCHE = 'Blutdruck 45-2026 Health Connect.csv';
  test('„Blutdruck 45-2026 Health Connect.csv“ ist keine passende Datei (driveFileInfo null)', () => {
    const M = load();
    expect(M.driveFileInfo(WOCHE)).toBeNull();
  });
  test('drivePick ignoriert die Wochendatei und wählt die übrigen Dateien wie ohne sie', () => {
    const M = load();
    const base = [
      { id: 'r', name: 'Blutdruck 2026.10.09-2026.11.07 Health Connect.csv' }, { id: 'd8', name: 'Blutdruck 2026.11.08 Health Connect.csv' },
      { id: 'd7', name: 'Blutdruck 2026.11.07 Health Connect.csv' }, { id: 'old', name: 'Blutdruck 2026.09.09-2026.10.08 Health Connect.csv' }
    ];
    const ohne = M.drivePick(base).map((f) => f.id);
    expect(ohne).toEqual(['r', 'd8']);
    const w = { id: 'w45', name: WOCHE };
    expect(M.drivePick([w].concat(base)).map((f) => f.id)).toEqual(ohne);
    expect(M.drivePick(base.concat([w])).map((f) => f.id)).toEqual(ohne);
    expect(M.drivePick([w])).toEqual([]);   // allein: nichts zu lesen, kein Fehler
  });
});
