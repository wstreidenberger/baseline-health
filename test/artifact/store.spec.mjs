/* Artifact-Ziel: der Wrapper um die db-Capability verhält sich wie der lokale Store (PLAN-ARTIFACT 3.1). */
import { test, expect } from '@playwright/test';
import { openArtifact, violations } from './helpers.mjs';

const open = (page) => openArtifact(page, { seed: null, wait: true });

test.describe('Artifact: Store-Wrapper', () => {
  test('Abfragen: forEach, Operator-Kurzformen, limit(0) und limit über 1000, Kopien statt eingefrorener Objekte', async ({ page }) => {
    const errors = await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      for (let i = 0; i < 12; i++) await db.doc('t/d' + String(i).padStart(2, '0')).set({ n: i, g: i % 2 ? 'u' : 'g', tags: ['a'], tief: { a: 1 } });
      const out = {};
      const q = await db.collection('t').where('n', 'gte', 3).where('g', 'eq', 'g').orderBy('n', 'DESC').get();
      out.ids = q.docs.map((d) => d.id); out.size = q.size; out.empty = q.empty;
      const seen = []; q.forEach((d) => seen.push(d.id)); out.forEach = seen.length;
      out.neq = (await db.collection('t').where('g', 'neq', 'g').get()).size;
      out.lt = (await db.collection('t').where('n', 'lt', 2).get()).size;
      out.lte = (await db.collection('t').where('n', 'lte', 2).get()).size;
      out.gt = (await db.collection('t').where('n', 'gt', 10).get()).size;
      out.limit0 = (await db.collection('t').limit(0).get()).size;
      out.limit5 = (await db.collection('t').limit(5).get()).size;
      out.limitBig = (await db.collection('t').limit(5000).get()).size;
      const d = (await db.doc('t/d01').get()).data();
      d.n = 99; d.tief.a = 5;   // eingefrorene Objekte würden hier werfen oder still scheitern
      out.clone = (await db.doc('t/d01').get()).data().n;
      out.missing = (await db.doc('t/nix').get()).exists;
      return out;
    });
    expect(r.ids).toEqual(['d10', 'd08', 'd06', 'd04']);
    expect(r).toMatchObject({ size: 4, empty: false, forEach: 4, neq: 6, lt: 2, lte: 3, gt: 1, limit0: 12, limit5: 5, limitBig: 12, clone: 1, missing: false });
    expect(errors).toEqual([]);
  });

  test('update ist flach und verlangt ein vorhandenes Dokument', async ({ page }) => {
    const errors = await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      await db.doc('t/a').set({ x: 1, o: { p: 1, q: 2 } });
      await db.doc('t/a').update({ o: { p: 9 }, y: 2 });
      const a = (await db.doc('t/a').get()).data();
      let code = null; try { await db.doc('t/fehlt').update({ x: 1 }); } catch (e) { code = e.code; }
      return { a, code };
    });
    expect(r.a).toEqual({ x: 1, o: { p: 9 }, y: 2 });   // wie im lokalen Store: o wird ersetzt, nicht verschmolzen
    expect(r.code).toBe('not_found');
    expect(errors).toEqual([]);
  });

  test('Fehlerbehandlung: ungültiger Pfad, zu großes Dokument, Wiederholung bei unavailable und resource_exhausted', async ({ page }) => {
    test.setTimeout(60000);
    const errors = await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store(), out = {};
      try { db.doc('nurein'); out.pfad = 'kein Fehler'; } catch (e) { out.pfad = e.code; }
      try { await db.doc('t/' + 'x'.repeat(10)).set({ s: 'y'.repeat(270000) }); out.gross = 'kein Fehler'; } catch (e) { out.gross = e.code; }
      try { await db.doc('t/arr').set([1, 2]); out.arr = 'kein Fehler'; } catch (e) { out.arr = e.code; }
      window.__dbFail = { code: 'unavailable', times: 1 };
      await db.doc('t/retry1').set({ ok: 1 }); out.retry1 = (await db.doc('t/retry1').get()).exists;
      window.__dbFail = { code: 'resource_exhausted', times: 1 };
      await db.doc('t/retry2').set({ ok: 1 }); out.retry2 = (await db.doc('t/retry2').get()).exists;
      window.__dbFail = { code: 'quota_exceeded', times: 1 };
      try { await db.doc('t/retry3').set({ ok: 1 }); out.quota = 'kein Fehler'; } catch (e) { out.quota = e.code; }
      window.__dbFail = null;
      return out;
    });
    expect(r).toEqual({ pfad: 'invalid_argument', gross: 'invalid_argument', arr: 'invalid_argument', retry1: true, retry2: true, quota: 'quota_exceeded' });
    expect(errors).toEqual([]);
  });

  test('Schreibvorgänge je Dokument laufen nacheinander, insgesamt höchstens 8 Aufrufe gleichzeitig', async ({ page }) => {
    const errors = await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      await db.doc('t/z').set({ n: 0 });
      await Promise.all(Array.from({ length: 25 }, (_, i) => db.doc('t/z').update({ ['k' + i]: i })));
      await Promise.all(Array.from({ length: 60 }, (_, i) => db.doc('t/m' + i).set({ i })));
      return { keys: Object.keys((await db.doc('t/z').get()).data()).length, max: window.__claudeStats.maxActive };
    });
    expect(r.keys).toBe(26);
    expect(r.max).toBeLessThanOrEqual(8);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('bulkSet überspringt unzulässige Dokumente und meldet sie, alle anderen werden geschrieben', async ({ page }) => {
    const errors = await open(page);
    const r = await page.evaluate(async () => {
      const n = await BL.storeAdmin.bulkSet('t', { ok1: { a: 1 }, 'schlecht id': { a: 2 }, riesig: { s: 'z'.repeat(270000) }, ok2: { a: 3 } });
      return { n, count: await BL.storeAdmin.count('t'), skipped: BL.storeAdmin.skipped.map((s) => s.id).sort() };
    });
    expect(r.n).toBe(2);
    expect(r.count).toBe(2);
    expect(r.skipped).toEqual(['riesig', 'schlecht id']);
    expect(errors).toEqual([]);
  });

  test('onSnapshot liefert Erststand und Änderungen mit forEach', async ({ page }) => {
    const errors = await open(page);
    const r = await page.evaluate(async () => {
      const db = await BL.store(), got = [];
      await db.doc('t/s1').set({ v: 1 });
      const off = db.collection('t').onSnapshot((s) => { const ids = []; s.forEach((d) => ids.push(d.id)); got.push(ids.join(',')); });
      await new Promise((res) => setTimeout(res, 100));
      await db.doc('t/s2').set({ v: 2 });
      await new Promise((res) => setTimeout(res, 100));
      off();
      await db.doc('t/s3').set({ v: 3 });
      await new Promise((res) => setTimeout(res, 100));
      return got;
    });
    expect(r[0]).toBe('s1');
    expect(r[r.length - 1]).toBe('s1,s2');
    expect(r.every((x) => !x.includes('s3'))).toBe(true);
    expect(errors).toEqual([]);
  });
});
