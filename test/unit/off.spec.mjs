/* Open Food Facts (Paket B2, docs/SCHLAF-BONS-PLAN.md Abschnitt 7): BL.off ohne Browser, ohne fetch (vm-Kontext). Das Netz ist ein Testhaken, die Antworten stammen aus
   test/fixtures/off-sample.json (erfunden). */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SAMPLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/off-sample.json'), 'utf8'));
const plain = (x) => JSON.parse(JSON.stringify(x));
const SRC = fs.readFileSync(path.join(ROOT, 'src/core/48-off.js'), 'utf8');

function load(target = 'web') {
  const docs = {};
  const store = { doc: (p) => ({ get: async () => (docs[p] ? { exists: true, data: () => docs[p] } : { exists: false }), set: async (d) => { docs[p] = plain(d); } }) };
  const BL = { target, version: '1.4.0', on: () => () => {}, emit: () => {}, store: async () => store, t: (k) => k };
  const ctx = vm.createContext({ BL, console, Math, Date, JSON, Object, Array, isFinite, String, Number, Promise, setTimeout, clearTimeout });
  vm.runInContext(SRC.replace('"use strict";', '"use strict";'), ctx, { filename: '48-off.js' });
  return { BL, docs };
}

test.describe('BL.off: EAN-Prüfziffer', () => {
  const { BL } = load();
  test('gültige und ungültige Nummern', () => {
    expect(BL.off.validEan('4000417025005')).toBe('4000417025005');
    expect(BL.off.validEan('4009990001239')).toBe('4009990001239');
    expect(BL.off.validEan('99900014')).toBe('99900014');
    expect(BL.off.validEan(' 4000 4170 25005 ')).toBe('4000417025005');
    expect(BL.off.validEan('4000417025006')).toBeNull();
    expect(BL.off.validEan('12345')).toBeNull();
    expect(BL.off.validEan('40004170250AB')).toBeNull();
    expect(BL.off.validEan('')).toBeNull();
    expect(BL.off.validEan(null)).toBeNull();
  });
});

test.describe('BL.off: Abbildung auf das Lebensmittel-Schema', () => {
  const { BL } = load();
  test('Salz, deutscher Name, erste Marke, Allergene abgebildet', () => {
    const p = plain(BL.off.map(SAMPLE['4009990001239']));
    expect(p.name).toBe('Haferdrink ungesüßt');
    expect(p.marke).toBe('Testmarke');
    expect(p.menge).toBe('1 l');
    expect(p.werte).toEqual({ kcal: 45, protein_g: 1, fett_g: 1.5, ges_fett_g: 0.2, kh_g: 7.1, zucker_g: 4, ballaststoffe_g: 0.8, salz_g: 0.1 });
    expect(p.allergene).toEqual(['gluten', 'sulfite']);
  });
  test('Natrium wird mit 2,5 zu Salz, fehlend ist null (nie 0), 0 bleibt 0, kJ werden zu kcal', () => {
    const p = plain(BL.off.map(SAMPLE['4000417025005']));
    expect(p.name).toBe('Test-Riegel');
    expect(p.werte.salz_g).toBe(0.5);
    expect(p.werte.zucker_g).toBeNull();
    expect(p.werte.ges_fett_g).toBeNull();
    expect(p.werte.ballaststoffe_g).toBe(0);
    expect(p.werte.protein_g).toBe(8.5);
    expect(p.werte.kcal).toBe(500);
    expect(p.allergene).toEqual(['milch', 'schalenfruechte']);
  });
  test('unbekanntes Produkt ergibt null; Dokument trägt Quelle, EAN und kein basis_id', () => {
    expect(BL.off.map(SAMPLE['99900014'])).toBeNull();
    const d = plain(BL.off.foodDoc(BL.off.map(SAMPLE['4009990001239']), '2026-11-06T10:00:00.000Z'));
    expect(d.quelle_typ).toBe('Open Food Facts (ODbL)');
    expect(d.off_ean).toBe('4009990001239');
    expect(d.off_t).toBe('2026-11-06T10:00:00.000Z');
    expect(d.marke).toBe('Testmarke');
    expect(d.packung_text).toBe('1 l');
    expect(d.portion).toBe('100 g');
    expect(d.tags).toEqual([]);
    expect('basis_id' in d).toBe(false);
    expect(d.salz_g).toBe(0.1);
  });
});

test.describe('BL.off: Einwilligung und Limiter', () => {
  test('ohne Einwilligung kein Netzaufruf', async () => {
    const { BL } = load();
    let calls = 0;
    BL.off._test.http(async () => { calls++; return { status: 200, data: SAMPLE['4009990001239'] }; });
    const r = plain(await BL.off.lookup('4009990001239'));
    expect(r).toEqual({ ok: false, grund: 'einwilligung' });
    expect(calls).toBe(0);
  });
  test('ungültige EAN: kein Netzaufruf', async () => {
    const { BL } = load();
    let calls = 0;
    BL.off._test.http(async () => { calls++; return { status: 200, data: {} }; });
    await BL.off.setConsent(true);
    expect((await BL.off.lookup('123')).grund).toBe('ean');
    expect(calls).toBe(0);
  });
  test('die ersten 15 Abfragen in 60 s gehen durch, die 16. wird ohne Netz abgelehnt, nach 60 s geht es wieder', async () => {
    const { BL, docs } = load();
    let calls = 0, t = 1_000_000;
    BL.off._test.now(() => t);
    BL.off._test.http(async (url, headers) => { calls++; expect(url).toContain('/api/v2/product/4009990001239?fields='); expect(headers['User-Agent']).toBe('Baseline/1.4.0 (app.baselinehealth)'); expect(JSON.stringify(headers)).not.toMatch(/@/); return { status: 200, data: SAMPLE['4009990001239'] }; });
    await BL.off.setConsent(true);
    expect(docs['config/off'].einwilligung).toBeTruthy();
    for (let i = 0; i < 15; i++) { t += 1000; expect((await BL.off.lookup('4009990001239')).ok).toBe(true); }
    t += 1000;
    const r = plain(await BL.off.lookup('4009990001239'));
    expect(r.ok).toBe(false); expect(r.grund).toBe('limit'); expect(r.wartenS).toBeGreaterThan(0); expect(r.wartenS).toBeLessThanOrEqual(60);
    expect(calls).toBe(15);
    t += 60_000;
    expect((await BL.off.lookup('4009990001239')).ok).toBe(true);
    expect(calls).toBe(16);
  });
  test('Statuscodes: 404, 429, Netzfehler, Produkt mit status 0', async () => {
    const { BL } = load();
    await BL.off.setConsent(true);
    BL.off._test.http(async () => ({ status: 404, data: { status: 0 } }));
    expect((await BL.off.lookup('99900014')).grund).toBe('nicht_gefunden');
    BL.off._test.http(async () => ({ status: 429, data: null }));
    expect((await BL.off.lookup('99900014')).grund).toBe('limit');
    BL.off._test.http(async () => { throw new Error('offline'); });
    expect((await BL.off.lookup('99900014')).grund).toBe('offline');
    BL.off._test.http(async () => ({ status: 200, data: SAMPLE['99900014'] }));
    expect((await BL.off.lookup('99900014')).grund).toBe('nicht_gefunden');
    BL.off._test.http(async () => ({ status: 500, data: null }));
    expect((await BL.off.lookup('99900014')).grund).toBe('fehler');
  });
  test('Übernehmen schreibt lebensmittel/off_<ean> einmal; Merkliste hat höchstens 20 Einträge', async () => {
    const { BL, docs } = load();
    await BL.off.setConsent(true);
    BL.off._test.http(async () => ({ status: 200, data: SAMPLE['4009990001239'] }));
    const r = await BL.off.lookup('4009990001239');
    expect(r.ok).toBe(true);
    const a = await BL.off.adopt(r.produkt);
    expect(plain(a)).toEqual({ ok: true, neu: true, id: 'off_4009990001239' });
    expect(docs['lebensmittel/off_4009990001239'].name).toBe('Haferdrink ungesüßt');
    expect((await BL.off.adopt(r.produkt)).neu).toBe(false);
    expect(BL.off.state().letzte.length).toBeLessThanOrEqual(20);
  });
});

test.describe('BL.off: Artifact-Ziel', () => {
  test('BL.target "artifact": BL.off bleibt undefiniert', () => {
    const { BL } = load('artifact');
    expect(BL.off).toBeUndefined();
  });
});
