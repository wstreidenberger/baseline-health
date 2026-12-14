/* Abnahme 1.6.0 (07.11.2026, Opus): Belege ohne Browser für zwei Befunde in docs/TESTREPORT.md („Abnahme 1.6.0“).
   vm-Kontext wie test/unit/er-check.spec.mjs, Uhr fest auf 2026-11-08 12:00. Nur synthetische Daten.
   K1 und K2 liefen am Stand 58d35cf als test.fail(); nach der Behebung normale Tests. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const plain = (x) => JSON.parse(JSON.stringify(x));
const FIXED = Date.parse('2026-11-08T12:00:00');
class FixedDate extends Date {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
}
function load() {
  const BL = { emit() {}, on() { return () => {}; }, t: (k) => k, store: async () => null, ui: { esc: String, ext: { add() {} } }, intake: { zeitSlug: (z) => z } };
  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  const ctx = vm.createContext({
    BL, console, Math, Date: FixedDate, JSON, Object, Array, isFinite, String, Number, Promise, Set, Error, RegExp, setTimeout, clearTimeout,
    clone: (o) => JSON.parse(JSON.stringify(o)), isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x), pad2,
    isoDaysAgo: (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); },
    rows: (snap) => (snap && snap.docs ? snap.docs : []).map((d) => Object.assign({ id: d.id }, d.data())),
    need: async () => null, cap: (o) => o, window: {}
  });
  for (const f of ['41-tools-write.js', '78-autofill.js', '79-er-check.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core', f), 'utf8'), ctx, { filename: f });
  return BL;
}
const FOODS = [{ id: 'skyr', name: 'Skyr', kcal: 60 }, { id: 'brot', name: 'Brot', kcal: 250 }];
const CUT = { id: 'cut', name: 'Cut', mahlzeiten: [
  { slot: 'fruehstueck', name: 'Frühstück', items: [{ ref: 'skyr', f: 2 }, { ref: 'brot', f: 1 }] },
  { slot: 'abend', name: 'Abendessen', items: [{ ref: 'brot', f: 2 }] }] };   // 870 kcal

test.describe('Abnahme 1.6.0: Prüflogik (Befunde)', () => {
  test('K1 Tag mit gelöschter Vorlage und ohne „standard“: Rückfall auf die Vorlage des Auto-Füllens', () => {
    const BL = load();
    const logs = [{ datum: '2026-11-03', referenz: 'alt_geloescht', quelle: 'app', summe: { kcal: 300 } }];
    const r = plain(BL.erCheck.pure.bewerten({ logs, refs: { cut: CUT }, foods: FOODS, tomb: [], today: '2026-11-08', cfgVorlage: 'cut', jeErfasst: true }));
    expect(r.find((x) => x.datum === '2026-11-03')).toMatchObject({ art: 'wenig' });
  });

  test('K2 „Passt so“ auf einem Tag mit basis "offen": das Auto-Füllen ergänzt ihn danach nicht', () => {
    const BL = load();
    const A = BL.autofill.pure;
    const cfg = A.normalize({ v: 1, er: { an: true, seit: '2026-11-01', vorlage: 'cut', tomb: [] } });
    const logs = [{ datum: '2026-11-03', basis: 'offen', quelle: 'coach', geprueft: '2026-11-04T08:00:00.000Z', extra: [{ ref: 'skyr', f: 1 }], summe: { kcal: 60 } }];
    const plan = plain(A.planEr({ cfg, ref: CUT, logs, today: '2026-11-08' }));
    expect(plan.find((p) => p.datum === '2026-11-03')).toBeUndefined();
  });

  test('K1b Rückfall-Kette: Vorlage des Tages, Vorlage des Auto-Füllens, erste Vorlage mit Mahlzeiten, sonst nicht prüfbar', () => {
    const BL = load();
    const logs = [{ datum: '2026-11-03', referenz: 'weg', quelle: 'app', summe: { kcal: 300 } }];
    const args = (refs, cfgVorlage) => ({ logs, refs, foods: FOODS, tomb: [], today: '2026-11-08', cfgVorlage, jeErfasst: true });
    const LEER = { id: 'aaa_leer', name: 'Leer', mahlzeiten: [] };
    const tag = (r) => r.find((x) => x.datum === '2026-11-03');
    /* Vorlage des Auto-Füllens fehlt: erste Vorlage mit Mahlzeiten (nach Id), die leere "aaa_leer" zählt nicht */
    expect(tag(plain(BL.erCheck.pure.bewerten(args({ aaa_leer: LEER, cut: CUT }, 'gibt_es_nicht'))))).toMatchObject({ art: 'wenig', referenz: 'cut' });
    /* keine Vorlage mit Mahlzeiten: nicht prüfbar, keine Frage */
    expect(tag(plain(BL.erCheck.pure.bewerten(args({ aaa_leer: LEER }, 'aaa_leer'))))).toBeUndefined();
  });
});
