/* Abrechnungsschicht (PLAN-STUFE2 F10, Abnahme): src/core/81-billing.js läuft ohne Browser in einem vm-Kontext mit einem Mock für Cap.NativePurchases.
   Geprüft: ohne Plugin nichts verfügbar und nichts verändert, buy setzt die Berechtigung (quelle play), Abbruch/Fehler setzen nichts,
   restore ohne Käufe lässt pro auf false, abgelaufene Käufe zählen nicht, Nebenprofil und Nicht-App sind nicht verfügbar. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = fs.readFileSync(path.join(ROOT, 'src/core/81-billing.js'), 'utf8');

/** Kern laden. opts: plugin (Mock oder null), native, main (Hauptprofil) */
function load({ plugin = null, native = true, main = true } = {}) {
  const calls = [];
  let pro = false;
  const BL = {
    premium: { setEntitlements: async (o) => { calls.push(o); pro = !!o.pro; return { ok: true }; }, state: () => ({ pro }) },
    profiles: { isMain: () => main }
  };
  const sandbox = { BL, console, Promise, JSON, Math, Date, Object, Array, String, Number, Error };
  sandbox.window = sandbox;
  sandbox.Cap = { isNative: native, NativePurchases: plugin || undefined };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(SRC, ctx, { filename: '81-billing.js' });
  return { B: BL.billing, calls, state: () => BL.premium.state() };
}

const MONAT = 'app.baselinehealth.premium.monat';
const JAHR = 'app.baselinehealth.premium.jahr';
const inFuture = (days) => new Date(Date.now() + days * 86400000).toISOString();

/** Mock mit Aufzeichnung der Aufrufe */
function mockPlugin(over = {}) {
  const log = [];
  const p = {
    getProducts: async (o) => { log.push(['getProducts', o]); return { products: [{ identifier: MONAT, title: 'Monat', priceString: '1,99 EUR', currencyCode: 'EUR' }, { identifier: JAHR, title: 'Jahr', price: 19.99, currencyCode: 'EUR' }, { identifier: 'fremd', title: 'x' }] }; },
    purchaseProduct: async (o) => { log.push(['purchaseProduct', o]); return { productIdentifier: o.productIdentifier, expirationDate: inFuture(30), isActive: true }; },
    restorePurchases: async () => { log.push(['restorePurchases']); },
    getPurchases: async () => { log.push(['getPurchases']); return { purchases: [] }; },
    ...over
  };
  return { p, log };
}

test.describe('BL.billing', () => {
  test('Produkt-IDs sind Konstanten', () => {
    const { B } = load();
    expect(B.PRODUCTS).toEqual({ premium_monat: MONAT, premium_jahr: JAHR });
  });

  test('ohne Plugin: nicht verfügbar, buy/restore/products liefern {ok:false, grund} und ändern nichts', async () => {
    const { B, calls } = load({ plugin: null });
    expect(B.available()).toBe(false);
    expect(B.reason()).toBe('plugin');
    expect(await B.buy('premium_monat')).toEqual({ ok: false, grund: 'nicht verfügbar' });
    expect(await B.restore()).toEqual({ ok: false, grund: 'nicht verfügbar' });
    const pr = await B.products();
    expect(pr.ok).toBe(false);
    expect(pr.produkte).toEqual([]);
    expect(calls).toEqual([]);
  });

  test('Plugin vorhanden, aber nicht nativ (Browser): nicht verfügbar', async () => {
    const { p, log } = mockPlugin();
    const { B, calls } = load({ plugin: p, native: false });
    expect(B.available()).toBe(false);
    expect((await B.buy('premium_monat')).ok).toBe(false);
    expect(log).toEqual([]);
    expect(calls).toEqual([]);
  });

  test('Nebenprofil: nicht verfügbar, auch mit Plugin (Käufe gehören zum Hauptprofil)', async () => {
    const { p, log } = mockPlugin();
    const { B, calls } = load({ plugin: p, main: false });
    expect(B.available()).toBe(false);
    expect(B.reason()).toBe('profil');
    const r = await B.buy('premium_jahr');
    expect(r.ok).toBe(false);
    expect(r.grund).toContain('Hauptprofil');
    expect((await B.restore()).ok).toBe(false);
    expect(log).toEqual([]);
    expect(calls).toEqual([]);
  });

  test('buy: setzt die Berechtigung (pro, quelle play, bis aus dem Beleg) und ruft das Plugin mit der Produkt-ID', async () => {
    const { p, log } = mockPlugin();
    const { B, calls, state } = load({ plugin: p });
    expect(B.available()).toBe(true);
    const r = await B.buy('premium_monat');
    expect(r.ok).toBe(true);
    expect(r.produkt).toBe('premium_monat');
    expect(log[0][0]).toBe('purchaseProduct');
    expect(log[0][1].productIdentifier).toBe(MONAT);
    expect(log[0][1].productType).toBe('subs');
    expect(calls).toHaveLength(1);
    expect(calls[0].pro).toBe(true);
    expect(calls[0].quelle).toBe('play');
    expect(Date.parse(calls[0].bis)).toBeGreaterThan(Date.now());
    expect(state().pro).toBe(true);
  });

  test('buy: unbekanntes Produkt wird abgelehnt, das Plugin wird nicht gerufen', async () => {
    const { p, log } = mockPlugin();
    const { B, calls } = load({ plugin: p });
    const r = await B.buy('premium_lebenslang');
    expect(r.ok).toBe(false);
    expect(log).toEqual([]);
    expect(calls).toEqual([]);
  });

  test('buy: Abbruch durch den Nutzer und Fehler setzen nichts', async () => {
    const cancel = mockPlugin({ purchaseProduct: async () => { const e = new Error('User cancelled'); e.code = 'USER_CANCELLED'; throw e; } });
    const a = load({ plugin: cancel.p });
    const r1 = await a.B.buy('premium_monat');
    expect(r1).toMatchObject({ ok: false, abgebrochen: true });
    expect(a.calls).toEqual([]);

    const fehler = mockPlugin({ purchaseProduct: async () => { throw new Error('Zahlung abgelehnt'); } });
    const b = load({ plugin: fehler.p });
    const r2 = await b.B.buy('premium_jahr');
    expect(r2.ok).toBe(false);
    expect(r2.abgebrochen).toBeUndefined();
    expect(r2.grund).toContain('Zahlung abgelehnt');
    expect(b.calls).toEqual([]);
  });

  test('buy: Beleg ohne Ablaufdatum (Android) setzt pro mit bis=null', async () => {
    const { p } = mockPlugin({ purchaseProduct: async (o) => ({ productIdentifier: o.productIdentifier }) });
    const { B, calls } = load({ plugin: p });
    const r = await B.buy(JAHR);   // auch die volle Produkt-ID ist erlaubt
    expect(r.ok).toBe(true);
    expect(r.produkt).toBe('premium_jahr');
    expect(calls[0]).toEqual({ pro: true, bis: null, quelle: 'play' });
  });

  test('restore ohne Käufe: ok:false, Berechtigung bleibt unverändert (pro:false)', async () => {
    const { p, log } = mockPlugin();
    const { B, calls, state } = load({ plugin: p });
    const r = await B.restore();
    expect(r.ok).toBe(false);
    expect(r.grund).toBe('keine Käufe gefunden');
    expect(log.map((x) => x[0])).toEqual(['restorePurchases', 'getPurchases']);
    expect(calls).toEqual([]);
    expect(state().pro).toBe(false);
  });

  test('restore mit aktivem Kauf setzt pro; abgelaufene oder fremde Käufe zählen nicht', async () => {
    const abgelaufen = { productIdentifier: MONAT, expirationDate: inFuture(-2) };
    const fremd = { productIdentifier: 'andere.app.produkt', expirationDate: inFuture(30) };
    const inaktiv = { productIdentifier: JAHR, expirationDate: inFuture(300), isActive: false };
    const nichts = load({ plugin: mockPlugin({ getPurchases: async () => ({ purchases: [abgelaufen, fremd, inaktiv] }) }).p });
    expect((await nichts.B.restore()).ok).toBe(false);
    expect(nichts.calls).toEqual([]);

    const bis = inFuture(200);
    const aktiv = load({ plugin: mockPlugin({ getPurchases: async () => ({ purchases: [abgelaufen, { productIdentifier: JAHR, expirationDate: bis, isActive: true }, { productIdentifier: MONAT, expirationDate: inFuture(10) }] }) }).p });
    const r = await aktiv.B.restore();
    expect(r.ok).toBe(true);
    expect(r.produkt).toBe('premium_jahr');
    expect(aktiv.calls).toEqual([{ pro: true, bis: new Date(bis).toISOString(), quelle: 'play' }]);
    expect(aktiv.state().pro).toBe(true);
  });

  test('products: Plugin-Produkte werden auf die eigenen Kürzel abgebildet, Fremdes fällt weg', async () => {
    const { p, log } = mockPlugin();
    const { B } = load({ plugin: p });
    const r = await B.products();
    expect(r.ok).toBe(true);
    expect(log[0][1].productIdentifiers).toEqual([MONAT, JAHR]);
    expect(r.produkte.map((x) => x.key)).toEqual(['premium_monat', 'premium_jahr']);
    expect(r.produkte[0]).toMatchObject({ id: MONAT, preis: '1,99 EUR', waehrung: 'EUR' });
    expect(r.produkte[1].preis).toBe('19.99');
  });
});
