/* BL.ui.fold, Speicher (src/core/66-fold.js, docs/PLAN-1.9-MENUE-B2.md Abschnitt 7.3): lesen, schreiben, kaputtes JSON, unbekannte Schlüssel, Standard offen.
   Läuft ohne Browser: 66-fold.js in einem vm-Kontext mit BL-Stub (LS wie in 00-head.js: roher String in einem Speicher im Arbeitsspeicher). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'src/core/66-fold.js'), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

function load(raw) {
  const mem = new Map(); if (raw !== undefined) mem.set('bl.ov.fold', raw);
  const events = [];
  const BL = {
    ui: {},
    emit: (n, d) => events.push([n, d]),
    LS: {
      getJSON: (k, d) => { try { const v = mem.get(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
      setJSON: (k, v) => { mem.set(k, JSON.stringify(v)); return true; }
    }
  };
  vm.runInNewContext(SRC, { BL, console, setTimeout, Date, document: {} });
  return { fold: BL.ui.fold, mem, events };
}

test.describe('BL.ui.fold: Speicher', () => {
  test('ohne Eintrag: leerer Zustand, alles offen, nichts geschrieben', () => {
    const { fold, mem } = load();
    expect(plain(fold.state())).toEqual({});
    expect(mem.has('bl.ov.fold')).toBe(false);
  });

  test('set schreibt unter „bl.ov.fold“ und sendet ov:fold', () => {
    const { fold, mem, events } = load();
    expect(fold.set('ziele', false)).toBe(true);
    expect(JSON.parse(mem.get('bl.ov.fold'))).toEqual({ ziele: false });
    expect(plain(fold.state())).toEqual({ ziele: false });
    fold.set('doors', false); fold.set('ziele', true);
    expect(plain(fold.state())).toEqual({ ziele: true, doors: false });
    expect(events.map((e) => e[0])).toEqual(['ov:fold', 'ov:fold', 'ov:fold']);
    expect(plain(events[0][1])).toEqual({ key: 'ziele', open: false });
  });

  test('kaputtes JSON: alles offen, set überschreibt es sauber', () => {
    const { fold, mem } = load('{kaputt');
    expect(plain(fold.state())).toEqual({});
    fold.set('signals', false);
    expect(JSON.parse(mem.get('bl.ov.fold'))).toEqual({ signals: false });
  });

  test('falscher Typ (Zahl, Liste, Text, null): alles offen', () => {
    for (const raw of ['5', '[1,2]', '"zu"', 'null', 'true']) expect(plain(load(raw).fold.state()), raw).toEqual({});
  });

  test('nur Wahrheitswerte zählen, unbekannte Schlüssel bleiben unschädlich', () => {
    const { fold } = load(JSON.stringify({ ziele: false, doors: 'nein', signals: 0, fremd: false, x: null }));
    expect(plain(fold.state())).toEqual({ ziele: false, fremd: false });
  });

  test('ungültige Schlüssel werden nicht geschrieben', () => {
    const { fold, mem, events } = load();
    for (const k of ['', 'A b', '__proto__', null, undefined, 5, '../x']) expect(fold.set(k, false), String(k)).toBe(false);
    expect(mem.has('bl.ov.fold')).toBe(false);
    expect(events).toEqual([]);
  });

  test('fold ohne Element, Kopf oder Inhalt ergibt null (kein Fehler)', () => {
    const { fold } = load();
    expect(fold(null, { key: 'a' })).toBeNull();
    expect(fold({}, { key: 'a' })).toBeNull();
    expect(fold({}, { key: 'a', head: {}, body: null })).toBeNull();
    expect(fold({}, { key: 'A b', head: {}, body: {} })).toBeNull();
  });
});
