/* Store-Backend "local" (IndexedDB) – PLAN.md 3, Abnahme A(3) */
import { test, expect } from '@playwright/test';
import { readFixture } from '../fixtures/load-fixture.mjs';

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.BL && window.BL.store && window.BL.storeAdmin);
  await page.evaluate(async () => { await window.BL.storeAdmin.clearAll(); });
  return errors;
}

test.describe('Store local', () => {
  test('Backend ist IndexedDB und Name local', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      return { name: BL.storeBackend(), kind: await BL.storeAdmin.ready(), hasDb: !!db, volatile: !!BL.storeVolatile };
    });
    expect(r).toEqual({ name: 'local', kind: 'indexeddb', hasDb: true, volatile: false });
  });

  test('set / get / update / delete', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      const ref = db.doc('config/x');
      const out = {};
      out.before = (await ref.get()).exists;
      await ref.set({ a: 1, b: { c: 2 }, u: undefined });
      let s = await ref.get();
      out.afterSet = { exists: s.exists, id: s.id, data: s.data() };
      await ref.update({ a: 5, n: 'neu' });
      out.afterUpdate = (await ref.get()).data();
      /* data() liefert eine Kopie */
      const d = (await ref.get()).data(); d.a = 999;
      out.copyIsolated = (await ref.get()).data().a === 5;
      await ref.delete();
      out.afterDelete = (await ref.get()).exists;
      out.dataOfMissing = (await ref.get()).data();
      try { await db.doc('config/fehlt').update({ a: 1 }); out.updateMissing = 'kein Fehler'; } catch (e) { out.updateMissing = e.code; }
      try { await ref.set('kein objekt'); out.badSet = 'kein Fehler'; } catch (e) { out.badSet = e.code; }
      try { db.doc('nurcoll'); out.badPath = 'kein Fehler'; } catch (e) { out.badPath = e.code; }
      return out;
    });
    expect(r.before).toBe(false);
    expect(r.afterSet).toEqual({ exists: true, id: 'x', data: { a: 1, b: { c: 2 } } });
    expect(r.afterUpdate).toEqual({ a: 5, b: { c: 2 }, n: 'neu' });
    expect(r.copyIsolated).toBe(true);
    expect(r.afterDelete).toBe(false);
    expect(r.dataOfMissing).toBeUndefined();
    expect(r.updateMissing).toBe('not_found');
    expect(r.badSet).toBe('invalid_argument');
    expect(r.badPath).toBe('invalid_argument');
  });

  test('where + limit, orderBy desc, mehrere where, Operatoren', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      const c = db.collection('hc_tage');
      for (let i = 1; i <= 20; i++) {
        const d = '2026-10-' + String(i).padStart(2, '0');
        await c.doc('Ruhepuls__' + d).set({ typ: i % 2 ? 'Ruhepuls' : 'HRV', datum: d, n: i, tags: i % 5 === 0 ? ['x'] : [] });
      }
      const out = {};
      let q = await c.where('datum', '>=', '2026-10-15').get();
      out.ge = q.docs.map((d) => d.id).length;
      q = await c.where('datum', '>=', '2026-10-10').limit(3).get();
      out.lim = q.size;
      q = await c.orderBy('datum', 'desc').limit(2).get();
      out.desc = q.docs.map((d) => d.data().datum);
      q = await c.where('typ', '==', 'HRV').where('n', '>', 10).get();
      out.and = q.docs.map((d) => d.data().n);
      q = await c.where('n', 'in', [1, 2, 99]).get(); out.in = q.size;
      q = await c.where('n', 'not-in', [1, 2]).get(); out.notin = q.size;
      q = await c.where('n', '!=', 3).get(); out.ne = q.size;
      q = await c.where('tags', 'array-contains', 'x').get(); out.ac = q.size;
      q = await c.where('n', '<', 3).get(); out.lt = q.docs.map((d) => d.data().n);
      q = await c.where('n', '<=', 3).orderBy('n', 'asc').get(); out.lte = q.docs.map((d) => d.data().n);
      /* Zahlen numerisch: 9 < 10 */
      q = await c.where('n', '>', 9).get(); out.numeric = q.size;
      q = await c.where('datum', '==', 'gibt es nicht').get(); out.empty = q.empty;
      try { c.orderBy('a').orderBy('b'); out.twoOrder = 'kein Fehler'; } catch (e) { out.twoOrder = e.code; }
      return out;
    });
    expect(r).toEqual({ ge: 6, lim: 3, desc: ['2026-10-20', '2026-10-19'], and: [12, 14, 16, 18, 20], in: 2, notin: 18, ne: 19, ac: 4, lt: [1, 2], lte: [1, 2, 3], numeric: 11, empty: true, twoOrder: 'invalid_argument' });
  });

  test('orderBy mit Datum-Feld "date" und fehlenden Feldern', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      const c = db.collection('sessions');
      await c.doc('s1').set({ date: '2026-10-01' });
      await c.doc('s2').set({ date: '2026-10-03' });
      await c.doc('s3').set({ x: 1 });
      await c.doc('s4').set({ date: '2026-10-02' });
      const q = await c.orderBy('date', 'desc').get();
      return q.docs.map((d) => d.id);
    });
    expect(r).toEqual(['s2', 's4', 's1', 's3']);
  });

  test('add() liefert 20-stellige ID, Sub-Collections', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      const ref = await db.collection('feedback').add({ a: 1 });
      const s = await ref.get();
      const sub = db.doc('coach_chats/c1').collection('msgs');
      await sub.doc('m1').set({ t: 'hallo' });
      await db.doc('coach_chats/c1/msgs/m2').set({ t: 'welt' });
      const q = await sub.get();
      const top = await db.collection('coach_chats').get();
      return { id: ref.id, idOk: /^[A-Za-z0-9]{20}$/.test(ref.id), exists: s.exists, subIds: q.docs.map((d) => d.id), top: top.size, colls: (await BL.storeAdmin.listCollections()).filter((c) => c !== 'snapshot') };
    });
    expect(r.idOk).toBe(true);
    expect(r.exists).toBe(true);
    expect(r.subIds).toEqual(['m1', 'm2']);
    expect(r.top).toBe(0);
    expect(r.colls).toEqual(['coach_chats/c1/msgs', 'feedback']);
  });

  test('Präfix-Store (pz_) schreibt in pz_-Collections', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const pz = await BL.store('pz_');
      await pz.collection('tage').doc('2026-10-01').set({ trimp: 1 });
      await pz.doc('status/aktuell').set({ ok: true });
      const root = await BL.store();
      return { colls: (await BL.storeAdmin.listCollections()).filter((c) => c !== 'snapshot'), viaRoot: (await root.doc('pz_tage/2026-10-01').get()).data() };
    });
    expect(r.colls).toEqual(['pz_status', 'pz_tage']);
    expect(r.viaRoot).toEqual({ trimp: 1 });
  });

  test('onSnapshot: Erstaufruf, danach genau ein Aufruf je set', async ({ page }) => {
    await open(page);   /* eigene Collections: die App schreibt beim Start selbst config/ui und snapshot */
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      const log = [];
      const unsubDoc = db.doc('tmp_snap/doc').onSnapshot((s) => log.push(['doc', s.exists, s.exists ? s.data().v : null]));
      const unsubColl = db.collection('tmp_snapc').onSnapshot((s) => log.push(['coll', s.size]));
      await new Promise((r) => setTimeout(r, 50));
      const initial = log.slice();
      log.length = 0;
      await db.doc('tmp_snap/doc').set({ v: 1 });
      await new Promise((r) => setTimeout(r, 50));
      const afterSet = log.slice();
      log.length = 0;
      await db.doc('tmp_snapc/z1').set({ a: 1 });
      await new Promise((r) => setTimeout(r, 50));
      const afterZiel = log.slice();
      log.length = 0;
      /* mehrere Schreibvorgänge im selben Tick -> höchstens ein Aufruf */
      await Promise.all([db.doc('tmp_snapc/z2').set({}), db.doc('tmp_snapc/z3').set({}), db.doc('tmp_snapc/z4').set({})]);
      await new Promise((r) => setTimeout(r, 50));
      const burst = log.slice();
      log.length = 0;
      unsubDoc(); unsubColl();
      await db.doc('tmp_snap/doc').set({ v: 2 });
      await db.doc('tmp_snapc/z9').set({});
      await new Promise((r) => setTimeout(r, 50));
      return { initial, afterSet, afterZiel, burst, afterUnsub: log.slice() };
    });
    expect(r.initial).toEqual([['doc', false, null], ['coll', 0]]);
    expect(r.afterSet).toEqual([['doc', true, 1]]);
    expect(r.afterZiel).toEqual([['coll', 1]]);
    expect(r.burst).toEqual([['coll', 4]]);
    expect(r.afterUnsub).toEqual([]);
  });

  test('gleichzeitige update-Aufrufe gehen nicht verloren', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      const ref = db.doc('config/z');
      await ref.set({ n: 0 });
      await Promise.all([ref.update({ a: 1 }), ref.update({ b: 2 }), ref.update({ c: 3 })]);
      return (await ref.get()).data();
    });
    expect(r).toEqual({ n: 0, a: 1, b: 2, c: 3 });
  });

  test('Daten überleben Reload', async ({ page }) => {
    await open(page);
    await page.evaluate(async () => {
      const db = await BL.store();
      await db.doc('config/ui').set({ preset: 'alles' });
      await db.doc('werte/w1').set({ marker: 'tt', wert: 20.1 });
      await BL.store('hc_').then((s) => s.collection('tage').doc('Ruhepuls__2026-10-01').set({ n: 1 }));
    });
    await page.reload();
    await page.waitForFunction(() => window.BL && window.BL.storeAdmin);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      return {
        ui: (await db.doc('config/ui').get()).data(),
        w: (await db.doc('werte/w1').get()).data(),
        colls: (await BL.storeAdmin.listCollections()).filter((c) => c !== 'snapshot'),
        hc: await BL.storeAdmin.count('hc_tage')
      };
    });
    expect(r.ui).toEqual({ preset: 'alles' });
    expect(r.w).toEqual({ marker: 'tt', wert: 20.1 });
    expect(r.colls).toEqual(['config', 'hc_tage', 'werte']);
    expect(r.hc).toBe(1);
  });

  test('Read-Through-Collections (fo_img, coach_files) funktionieren ohne Vollcache', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const fo = await BL.store('fo_');
      const big = 'A'.repeat(150000);
      await fo.collection('img').doc('a').set({ id: 'a', data: big });
      await fo.collection('img').doc('b').set({ id: 'b', data: 'x' });
      await fo.doc('img/b').update({ extra: 1 });
      const a = (await fo.doc('img/a').get()).data();
      const all = await fo.collection('img').get();
      const b = (await fo.doc('img/b').get()).data();
      await fo.doc('img/a').delete();
      return { len: a.data.length, n: all.size, b, after: (await fo.collection('img').get()).size, count: await BL.storeAdmin.count('fo_img') };
    });
    expect(r).toEqual({ len: 150000, n: 2, b: { id: 'b', data: 'x', extra: 1 }, after: 1, count: 1 });
  });

  test('bulkSet, dump, count, clearAll', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const docs = {};
      for (let i = 0; i < 1200; i++) docs['d' + i] = { i, datum: '2026-01-01' };
      const prog = [];
      await BL.storeAdmin.bulkSet('hc_tage', docs, { onProgress: (a, b) => prog.push([a, b]) });
      const dump = await BL.storeAdmin.dump('hc_tage');
      const out = { n: Object.keys(dump).length, d5: dump.d5, count: await BL.storeAdmin.count('hc_tage'), prog };
      await BL.storeAdmin.clearAll();
      out.afterClear = { colls: (await BL.storeAdmin.listCollections()).filter((c) => c !== 'snapshot'), count: await BL.storeAdmin.count('hc_tage') };
      return out;
    });
    expect(r.n).toBe(1200);
    expect(r.d5).toEqual({ i: 5, datum: '2026-01-01' });
    expect(r.count).toBe(1200);
    expect(r.prog).toEqual([[500, 1200], [1000, 1200], [1200, 1200]]);
    expect(r.afterClear).toEqual({ colls: [], count: 0 });
  });

  test('Abfrage über 3.000 hc_tage unter 50 ms (warm)', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const docs = {};
      for (let i = 0; i < 3000; i++) {
        const d = new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
        docs['Ruhepuls__' + d] = { typ: 'Ruhepuls', datum: d, felder: { Ruheherzfrequenz: { n: 1, sum: 60, min: 60, max: 60, avg: 60 } }, n: 1, prio: 4 };
      }
      await BL.storeAdmin.bulkSet('hc_tage', docs);
      const db = await BL.store('hc_');
      const c = db.collection('tage');
      await c.limit(1).get();   // Collection geladen
      const t0 = performance.now();
      const q = await c.where('datum', '>=', '2026-01-01').orderBy('datum', 'desc').limit(200).get();
      const warm = performance.now() - t0;
      const t1 = performance.now();
      const all = await c.where('typ', '==', 'Ruhepuls').get();
      const warmAll = performance.now() - t1;
      return { n: q.size, all: all.size, warm, warmAll };
    });
    expect(r.n).toBe(200);
    expect(r.all).toBe(3000);
    console.log(`Abfrage 3000 hc_tage (warm): gefiltert+sortiert ${r.warm.toFixed(1)} ms, Vollscan ${r.warmAll.toFixed(1)} ms`);
    expect(r.warm).toBeLessThan(50);
    expect(r.warmAll).toBeLessThan(50);
  });

  test('kalte Abfrage inklusive Laden aus IndexedDB nach Reload', async ({ page }) => {
    await open(page);
    await page.evaluate(async () => {
      const docs = {};
      for (let i = 0; i < 3000; i++) {
        const d = new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
        docs['Ruhepuls__' + d] = { typ: 'Ruhepuls', datum: d, n: 1 };
      }
      await BL.storeAdmin.bulkSet('hc_tage', docs);
    });
    await page.reload();
    await page.waitForFunction(() => window.BL && window.BL.storeAdmin);
    const r = await page.evaluate(async () => {
      await BL.storeAdmin.ready();
      const db = await BL.store('hc_');
      const t0 = performance.now();
      const q = await db.collection('tage').where('datum', '>=', '2026-01-01').get();
      return { n: q.size, ms: performance.now() - t0 };
    });
    console.log(`Kalte Abfrage 3000 hc_tage inkl. IndexedDB-Laden: ${r.ms.toFixed(1)} ms`);
    expect(r.n).toBeGreaterThan(0);
    expect(r.ms).toBeLessThan(500);
  });

  test('Beispiel-Export (Fixture) wird vollständig geschrieben und ist abfragbar', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    const counts = await page.evaluate(async (data) => {
      for (const [coll, docs] of Object.entries(data.collections)) await BL.storeAdmin.bulkSet(coll, docs);
      const out = {};
      for (const c of await BL.storeAdmin.listCollections()) out[c] = await BL.storeAdmin.count(c);
      const db = await BL.store('hc_');
      const q = await db.collection('tage').where('typ', '==', 'Ruhepuls').orderBy('datum', 'desc').limit(7).get();
      out.__ruhepuls7 = q.size;
      out.__ruhepulsErsterTag = q.docs[0].data().datum;
      return out;
    }, fx);
    for (const [coll, docs] of Object.entries(fx.collections)) expect(counts[coll], coll).toBe(Object.keys(docs).length);
    expect(counts.__ruhepuls7).toBe(7);
    expect(counts.__ruhepulsErsterTag).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    /* Reload: alles bleibt */
    await page.reload();
    await page.waitForFunction(() => window.BL && window.BL.storeAdmin);
    const n = await page.evaluate(async () => { await BL.storeAdmin.ready(); return BL.storeAdmin.count('werte'); });
    expect(n).toBe(Object.keys(fx.collections.werte).length);
  });

  test('keine Seitenfehler beim Laden', async ({ page }) => {
    const errors = await open(page);
    await page.waitForTimeout(500);
    /* Fehler anderer Agenten (z. B. passClaude) sind hier nicht Gegenstand; nur Store-bezogene prüfen */
    expect(errors.filter((e) => /store|IndexedDB|Datenbank/i.test(e))).toEqual([]);
  });
});
