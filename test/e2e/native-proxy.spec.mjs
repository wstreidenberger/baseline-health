/* Echte Capacitor-Plugins sind Proxys, die für jede Eigenschaft – auch "then" – eine Methode liefern.
   Wer ein Plugin-Objekt als Promise-Ergebnis zurückgibt, bleibt auf dem Gerät für immer hängen (gefunden im Emulator, 03.11.2026:
   Import blieb bei "Vorhandene Daten werden vorsichtshalber gesichert" stehen). Dieser Test baut so einen Proxy nach. */
import { test, expect } from '@playwright/test';

function proxyScript() {
  window.__secStore = {};
  const impl = {
    setKeyPrefix: async () => {},
    get: async (k) => window.__secStore[k] ?? null,
    set: async (k, v) => { window.__secStore[k] = v; },
    remove: async (k) => { delete window.__secStore[k]; },
  };
  /* wie @capacitor/core registerPlugin: unbekannte Methoden (z. B. then) liefern ein abgelehntes Promise und rufen ihre Argumente nie auf */
  return new Proxy({}, { get(_, prop) { if (prop in impl) return impl[prop]; return () => Promise.reject(new Error('"SecureStorage.' + String(prop) + '()" is not implemented')); } });
}

test('BL.secure mit Capacitor-artigem Plugin-Proxy: get/set/del lösen auf (kein Hängen über plugin.then)', async ({ page }) => {
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && BL.secure && BL.backup);
  const r = await page.evaluate(async (src) => {
    const mk = new Function('return (' + src + ')()');
    window.Cap.SecureStorage = mk();
    window.Cap.isNative = true;
    const t = (p) => Promise.race([p, new Promise((res) => setTimeout(() => res('TIMEOUT'), 3000))]);
    const a = await t(BL.secure.set('testkey', 'wert-123'));
    const b = await t(BL.secure.get('testkey'));
    const c = await t(BL.secure.del('testkey'));
    const d = await t(BL.secure.get('testkey'));
    window.Cap.isNative = false;
    return { a, b, c, d, store: Object.keys(window.__secStore) };
  }, proxyScript.toString());
  expect(r).toEqual({ a: true, b: 'wert-123', c: true, d: null, store: [] });
});
