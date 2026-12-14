/* Backup, Import, Import-Screen, Dateifunktionen – PLAN.md 6, Abnahme A(4) und A(5).
   Zusätzlich (nur wenn BL_REAL_EXPORT gesetzt ist): Import des echten Exports, es werden ausschließlich Zahlen ausgegeben. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { readFixture, fixturePath } from '../fixtures/load-fixture.mjs';

const IGNORIERT = ['config/entitlements'];
const VERWORFEN = ['config/aktualisierung'];

async function open(page, hash = '') {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/index.html' + hash);
  await page.waitForFunction(() => window.BL && window.BL.backup && window.BL.storeAdmin && window.BL.firstRun !== undefined);
  return errors;
}

/** Erststart (neue Einrichtung): Datenschutz bestätigen, „Sicherung einlesen“ öffnet den Import-Screen */
async function toImport(page) {
  await page.locator('#host-ob .ob-card:not(.out) [data-a="next"]').click();
  await page.locator('#host-ob .ob-card:not(.out) [data-a="import"]').click();
  await expect(page.locator('#host-im')).toBeVisible();
}
/** Auf der Einrichtung „Neu starten“ (nach Datenschutz) */
async function toSetupFresh(page) {
  await page.locator('#host-ob .ob-card:not(.out) [data-a="next"]').click();
  await page.locator('#host-ob .ob-card:not(.out) [data-a="neu"]').click();
}

/** erwartete Zählung je Collection nach dem Import (ohne ignorierte/verworfene Docs) */
function expectedCounts(fx) {
  const out = {};
  for (const [c, docs] of Object.entries(fx.collections)) {
    const n = Object.keys(docs).filter((id) => !IGNORIERT.includes(`${c}/${id}`) && !VERWORFEN.includes(`${c}/${id}`)).length;
    if (n) out[c] = n;
  }
  return out;
}
/* wie dbCounts: ohne snapshot (die App berechnet snapshot/aktuell selbst) */
function expectedDb(fx) { const o = expectedCounts(fx); delete o.snapshot; return o; }

async function dbCounts(page) {
  return page.evaluate(async () => {
    const out = {};
    /* snapshot/aktuell berechnet die App selbst (Start, nach Import), zählt hier nicht mit */
    for (const c of await BL.storeAdmin.listCollections()) { if (c === 'snapshot') continue; const n = await BL.storeAdmin.count(c); if (n) out[c] = n; }
    /* config/onboarding legt die App beim ersten Start für Bestandsnutzer selbst an (core/94-onboarding.js), zählt hier nicht mit */
    if ((await (await BL.store()).doc('config/onboarding').get()).exists && out.config) { out.config -= 1; if (!out.config) delete out.config; }
    /* config/plan „Founders Training“ legt die App beim Erststart selbst an (core/44-founders.js, 2.30.0), zählt hier nicht mit */
    const fp = await (await BL.store()).doc('config/plan').get();
    if (fp.exists && fp.data().meta && fp.data().meta.vorlage === 'founders' && out.config) { out.config -= 1; if (!out.config) delete out.config; }
    return out;
  });
}

test.describe('Backup und Import', () => {
  test('Fixture importieren (ersetzen): Zählung je Collection stimmt, Filter greifen, fake-Einheiten bleiben', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    const res = await page.evaluate((text) => BL.backup.importJSON(text, { modus: 'ersetzen' }), JSON.stringify(fx));
    expect(res.ok).toBe(true);
    expect(res.ignoriert).toEqual(IGNORIERT);
    expect(res.verworfen).toEqual(VERWORFEN);
    expect(await dbCounts(page)).toEqual(expectedDb(fx));
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      const sess = await db.collection('sessions').get();
      return {
        ent: (await db.doc('config/entitlements').get()).exists,
        akt: (await db.doc('config/aktualisierung').get()).exists,
        ui: (await db.doc('config/ui').get()).exists,
        fake: sess.docs.filter((d) => d.data().fake === true).length,
        cfgCache: localStorage.getItem('bl.config.cache') !== null
      };
    });
    expect(r.ent).toBe(false);
    expect(r.akt).toBe(false);
    expect(r.ui).toBe(true);
    expect(r.fake).toBe(2);
    expect(r.cfgCache).toBe(true);   /* BL.config.load() hat den Cache neu aus den importierten Daten gefüllt */
  });

  test('ersetzen behält den lokalen Kaufstatus, löscht aber sonst alles', async ({ page }) => {
    await open(page);
    await page.evaluate(async () => {
      const db = await BL.store();
      await db.doc('config/entitlements').set({ pro: true, bis: null, quelle: 'manual' });
      await db.doc('ziele/alt').set({ titel: 'wird gelöscht' });
    });
    const fx = readFixture();
    const res = await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
    expect(res.ok).toBe(true);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      return { ent: (await db.doc('config/entitlements').get()).data(), alt: (await db.doc('ziele/alt').get()).exists };
    });
    expect(r.ent).toEqual({ pro: true, bis: null, quelle: 'manual' });
    expect(r.alt).toBe(false);
  });

  test('Daten überleben Reload', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
    await page.reload();
    await page.waitForFunction(() => window.BL && window.BL.storeAdmin && window.BL.firstRun !== undefined);
    expect(await dbCounts(page)).toEqual(expectedDb(fx));
    expect(await page.evaluate(() => BL.firstRun)).toBe(false);
  });

  test('Export -> parse liefert dieselbe Zählung, ohne Kaufstatus und Schlüssel', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
    await page.evaluate(async () => { const db = await BL.store(); await db.doc('config/entitlements').set({ pro: true }); const u = (await db.doc('config/ui').get()).data(); await db.doc('config/ui').set({ ...u, ai: { ...u.ai, apiKey: 'sk-' + 'ant-' + 'a'.repeat(32), anderes: 'sk-' + 'ant-' + 'b'.repeat(32) } }); });
    const r = await page.evaluate(async () => {
      const e = await BL.backup.exportAll({});
      const p = BL.backup.parse(e.json);
      return { counts: e.counts, bytes: e.bytes, ok: p.ok, pcounts: p.info.counts, format: p.data.format, version: p.data.version, source: p.data.source, hasEnt: !!(p.data.collections.config || {}).entitlements, key: e.json.includes('sk-ant-'), app: p.data.app };
    });
    expect(r.ok).toBe(true);
    expect(r.pcounts).toEqual(r.counts);
    expect(r.counts).toEqual(expectedCounts(fx));
    expect(r.format).toBe('baseline-export');
    expect(r.version).toBe(1);
    expect(r.source).toMatch(/^baseline-app\/\d+\.\d+\.\d+/);
    expect(r.app.platform).toBe('web');
    expect(r.hasEnt).toBe(false);
    expect(r.key).toBe(false);
    expect(r.bytes).toBeGreaterThan(100000);
  });

  test('Export -> Import in leere Datenbank ergibt identische Daten', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
    const r = await page.evaluate(async () => {
      const e = await BL.backup.exportAll({});
      const before = {};
      /* snapshot/aktuell wird nach jedem Import von BL.snapshot neu berechnet (neuer Zeitstempel), gehört nicht zum Vergleich */
      for (const c of await BL.storeAdmin.listCollections()) if (c !== 'snapshot') before[c] = await BL.storeAdmin.dump(c);
      await BL.storeAdmin.clearAll();
      const res = await BL.backup.importJSON(e.json, { modus: 'ersetzen' });
      const after = {};
      for (const c of await BL.storeAdmin.listCollections()) if (c !== 'snapshot') after[c] = await BL.storeAdmin.dump(c);
      return { ok: res.ok, same: JSON.stringify(before) === JSON.stringify(after) };
    });
    expect(r.ok).toBe(true);
    expect(r.same).toBe(true);
  });

  test('Zusammenführen überschreibt nur gleiche IDs', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
    await page.evaluate(async () => {
      const db = await BL.store();
      await db.doc('ziele/g-gewicht').update({ titel: 'lokal geändert' });
      await db.doc('ziele/extra').set({ titel: 'nur lokal' });
      await db.doc('sessions/lokal-1').set({ id: 'lokal-1', date: '2020-01-01', finished: true, ex: [] });
    });
    const res = await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'zusammenfuehren' }), JSON.stringify(fx));
    expect(res.ok).toBe(true);
    const r = await page.evaluate(async () => {
      const db = await BL.store();
      return { titel: (await db.doc('ziele/g-gewicht').get()).data().titel, extra: (await db.doc('ziele/extra').get()).exists, lokal: (await db.doc('sessions/lokal-1').get()).exists };
    });
    expect(r.titel).toBe(fx.collections.ziele['g-gewicht'].titel);
    expect(r.extra).toBe(true);
    expect(r.lokal).toBe(true);
    const counts = await dbCounts(page);
    expect(counts.ziele).toBe(Object.keys(fx.collections.ziele).length + 1);
    expect(counts.sessions).toBe(Object.keys(fx.collections.sessions).length + 1);
  });

  test('Zusammenführen stellt config/entitlements nicht her und lässt lokale unberührt', async ({ page }) => {
    await open(page);
    await page.evaluate(async () => { const db = await BL.store(); await db.doc('config/entitlements').set({ pro: false, quelle: 'lokal' }); });
    const fx = readFixture();
    await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'zusammenfuehren' }), JSON.stringify(fx));
    const ent = await page.evaluate(async () => (await (await BL.store()).doc('config/entitlements').get()).data());
    expect(ent).toEqual({ pro: false, quelle: 'lokal' });
  });

  test('Fehler beim Schreiben: vorheriger Stand wird wiederhergestellt', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
    const before = await dbCounts(page);
    const r = await page.evaluate(async (t) => {
      const orig = BL.storeAdmin.bulkSet; let n = 0;
      BL.storeAdmin.bulkSet = function (c, d, o) { n++; if (n === 3) return Promise.reject(new Error('Testfehler')); return orig.call(BL.storeAdmin, c, d, o); };
      const small = JSON.stringify({ format: 'baseline-export', version: 1, collections: { a: { x: { v: 1 } }, b: { x: { v: 2 } }, c: { x: { v: 3 } } } });
      const res = await BL.backup.importJSON(small, { modus: 'ersetzen' });
      BL.storeAdmin.bulkSet = orig;
      return res;
    }, null);
    expect(r.ok).toBe(false);
    expect(r.zurueckgesetzt).toBe(true);
    expect(r.fehler).toContain('Testfehler');
    expect(await dbCounts(page)).toEqual(before);
  });

  test('parse lehnt ungültige Dateien mit verständlicher Meldung ab', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(() => {
      const p = (x) => BL.backup.parse(x);
      return {
        leer: p('   '), kaputt: p('{nicht json'), fremd: p(JSON.stringify({ hallo: 1 })), neu: p(JSON.stringify({ format: 'baseline-export', version: 99, collections: {} })),
        ohneColl: p(JSON.stringify({ format: 'baseline-export', version: 1 })), nurLeer: p(JSON.stringify({ format: 'baseline-export', version: 1, collections: { a: {} } })),
        bom: p('﻿' + JSON.stringify({ format: 'baseline-export', version: 1, collections: { a: { x: { v: 1 } } } })),
        warn: p(JSON.stringify({ format: 'baseline-export', version: 1, collections: { a: { x: { v: 1 }, 'y/z': { v: 2 }, k: 5 } } }))
      };
    });
    for (const k of ['leer', 'kaputt', 'fremd', 'neu', 'ohneColl', 'nurLeer']) { expect(r[k].ok, k).toBe(false); expect(r[k].fehler.length, k).toBeGreaterThan(10); }
    expect(r.neu.fehler).toContain('neueren');
    expect(r.bom.ok).toBe(true);
    expect(r.warn.ok).toBe(true);
    expect(r.warn.info.counts).toEqual({ a: 1 });
    expect(r.warn.warnungen.length).toBe(1);
  });

  test('Import ohne gültigen Export ändert nichts', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
    const before = await dbCounts(page);
    const res = await page.evaluate(() => BL.backup.importJSON('{"format":"x"}', { modus: 'ersetzen' }));
    expect(res.ok).toBe(false);
    const onlyEnt = await page.evaluate(() => BL.backup.importJSON(JSON.stringify({ format: 'baseline-export', version: 1, collections: { config: { entitlements: { pro: true } } } }), { modus: 'ersetzen' }));
    expect(onlyEnt.ok).toBe(false);
    expect(await dbCounts(page)).toEqual(before);
  });

  test('Fortschritt wird je Collection gemeldet und ist monoton', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    const r = await page.evaluate(async (t) => {
      const ev = [];
      const res = await BL.backup.importJSON(t, { modus: 'ersetzen', onProgress: (o) => ev.push([o.phase, o.coll, o.collIndex, o.gesamtDone, o.gesamtTotal]) });
      return { ok: res.ok, ev };
    }, JSON.stringify(fx));
    expect(r.ok).toBe(true);
    const w = r.ev.filter((e) => e[0] === 'schreiben');
    expect(w.length).toBeGreaterThan(20);
    for (let i = 1; i < w.length; i++) expect(w[i][3]).toBeGreaterThanOrEqual(w[i - 1][3]);
    expect(w[w.length - 1][3]).toBe(w[w.length - 1][4]);
    expect(w[w.length - 1][1]).toBe('config');   /* config zuletzt */
  });

  test('BL.backup.share lädt baseline-export-<Datum>.json herunter', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
    const dl = page.waitForEvent('download');
    const res = await page.evaluate(() => BL.backup.share({}));
    const d = await dl;
    expect(res.ok).toBe(true);
    expect(res.via).toBe('download');
    expect(d.suggestedFilename()).toMatch(/^baseline-export-\d{4}-\d{2}-\d{2}\.json$/);
    const text = fs.readFileSync(await d.path(), 'utf8');
    const j = JSON.parse(text);
    expect(j.format).toBe('baseline-export');
    expect(Object.keys(j.collections.hc_tage).length).toBe(Object.keys(fx.collections.hc_tage).length);
  });

  test('Auto-Backup im Browser: kein Dateispeicher, keine Fehler', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => ({ a: await BL.backup.autoBackup(), s: await BL.backup.status() }));
    expect(r.a).toEqual({ ok: false, grund: 'web' });
    expect(r.s.nativ).toBe(false);
    expect(r.s.dateien).toEqual([]);
  });

  test('Coach-Collections (Gespräche mit Unter-Sammlung, Dateien, Vorschläge, Meldungen, Importe) werden importiert und exportiert', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const data = { format: 'baseline-export', version: 1, exportedAt: '2026-11-02T10:00:00Z', source: 'test', collections: {
        coach_chats: { c1: { titel: 'Testgespräch', ts: 1 } },
        'coach_chats/c1/msgs': { m1: { rolle: 'user', text: 'hallo' }, m2: { rolle: 'assistant', text: 'welt' } },
        coach_files: { f1: { name: 'a.txt', mime: 'text/plain', b64: 'aGFsbG8=' } },
        coach_vorschlaege: { v1: { tool: 'set_config', status: 'offen', chat: 'c1' } },
        coach_meldungen: { x1: { chat: 'c1', geteilt: null } },
        importe: { i1: { art: 'werte', n: 3 } }
      } };
      const p = BL.backup.parse(data);
      const res = await BL.backup.importJSON(data, { modus: 'ersetzen' });
      const ohne = JSON.parse((await BL.backup.exportAll({})).json).collections;
      const mit = JSON.parse((await BL.backup.exportAll({ mitDateien: true })).json).collections;
      return { parseOk: p.ok, counts: p.info && p.info.counts, ok: res.ok, ohne: Object.keys(ohne).filter((c) => c !== 'snapshot').sort(), mit: Object.keys(mit).filter((c) => c !== 'snapshot').sort(), msgs: Object.keys(mit['coach_chats/c1/msgs'] || {}) };
    });
    expect(r.parseOk).toBe(true);
    expect(r.ok).toBe(true);
    expect(r.counts['coach_chats/c1/msgs']).toBe(2);
    expect(r.ohne).toEqual(['coach_chats', 'coach_chats/c1/msgs', 'coach_meldungen', 'coach_vorschlaege', 'importe']);
    expect(r.mit).toEqual(['coach_chats', 'coach_chats/c1/msgs', 'coach_files', 'coach_meldungen', 'coach_vorschlaege', 'importe']);
    expect(r.msgs).toEqual(['m1', 'm2']);
  });

  test('markStarted legt config/ui an und meldet firstrun:done', async ({ page }) => {
    await open(page);
    expect(await page.evaluate(() => BL.backup.isFirstRun())).toBe(true);
    const r = await page.evaluate(async () => {
      let n = 0; BL.on('firstrun:done', () => { n++; });
      await BL.backup.markStarted();
      return { n, first: BL.firstRun, nochErststart: await BL.backup.isFirstRun() };
    });
    expect(r).toEqual({ n: 1, first: false, nochErststart: false });
  });

  test('eraseAll leert alles und die Zwischenspeicher', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
    await page.evaluate(async () => { localStorage.setItem('tl-pend', '{}'); await BL.secure.set(BL.secure.KEYS.openai, 'testschluessel-ohne-wert'); await BL.backup.eraseAll(); });
    expect(await page.evaluate(() => BL.secure.get(BL.secure.KEYS.openai))).toBeNull();
    expect(await dbCounts(page)).toEqual({});
    expect(await page.evaluate(() => [localStorage.getItem('bl.config.cache'), localStorage.getItem('tl-pend')])).toEqual([null, null]);
  });
});

test.describe('Import-Screen', () => {
  test('leere Datenbank: Einrichtung erscheint, „Sicherung einlesen“ öffnet den Import-Screen, Import über Dateiauswahl, „Weiter“ lädt die Einrichtung', async ({ page }) => {
    const errors = await open(page);
    expect(await page.evaluate(() => BL.firstRun)).toBe(true);
    await expect(page.locator('#host-ob')).toBeVisible();
    await toImport(page);
    await expect(page.locator('#s-wahl')).toBeVisible();
    await expect(page.locator('#c-start')).toHaveCount(0);                    /* der Schnellstart gehört jetzt in die Einrichtung */
    await expect(page.locator('#c-export')).toBeHidden();

    const chooser = page.waitForEvent('filechooser');
    await page.locator('#btn-datei').click();
    await (await chooser).setFiles(fixturePath());
    await expect(page.locator('#s-vorschau')).toBeVisible();
    const fx = readFixture();
    const total = Object.values(expectedCounts(fx)).reduce((a, b) => a + b, 0) + IGNORIERT.length + VERWORFEN.length;   /* die Vorschau zählt die Datei, nicht den Filter */
    await expect(page.locator('#v-total')).toHaveText(total.toLocaleString('de-DE'));
    await expect(page.locator('#c-modus')).toBeHidden();                      /* Erststart: immer ersetzen */
    await expect(page.locator('#v-rows tr')).toHaveCount(Object.keys(fx.collections).length);

    await page.locator('#btn-import').click();
    await expect(page.locator('#s-fertig')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('#f-titel')).toHaveText('Import abgeschlossen');
    expect(await dbCounts(page)).toEqual(expectedDb(fx));

    await page.locator('#btn-weiter').click();
    /* Die App lädt neu (Hash #einrichtung), der Import-Screen ist weg, die Einrichtung fragt das Profil */
    await page.waitForFunction(() => window.BL && window.BL.firstRun === false && location.hash === '#einrichtung' && BL.nav.current() === 'einrichtung');
    await expect(page.locator('#host-im')).toBeHidden();
    const card = page.locator('#host-ob .ob-card:not(.out)');
    await expect(card).toHaveAttribute('data-card', 'geb');
    await page.locator('#host-ob .ob-card:not(.out) [data-a="next"]').click();     /* Jahr 1990 */
    await page.locator('#host-ob .ob-card:not(.out) [data-v="w"]').click();
    await page.locator('#host-ob .ob-card:not(.out) [data-a="next"]').click();
    const prof = await page.evaluate(async () => { await BL.config.load(); const c = BL.config.get(); return { geb: c.profile.geburtsdatum, ges: c.profile.geschlecht }; });
    expect(prof).toEqual({ geb: '1990-07-01', ges: 'w' });
    expect(errors.filter((e) => /backup|import|store|Datenbank/i.test(e))).toEqual([]);
  });

  test('Leer starten führt zur Einrichtung; „Später weitermachen“ beendet den Erststart', async ({ page }) => {
    await open(page);
    await toImport(page);
    await page.locator('#btn-leer').click();
    await page.waitForFunction(() => window.BL && window.BL.firstRun === false && BL.nav.current() === 'einrichtung');
    await expect(page.locator('#host-im')).toBeHidden();
    await page.locator('#host-ob #obLater').click();
    await page.waitForFunction(() => BL.nav.current() === 'uebersicht');
    expect(await page.evaluate(async () => (await (await BL.store()).doc('config/ui').get()).exists)).toBe(true);
  });

  test('Einrichtung prüft Eingaben (Profil nach „Leer starten“)', async ({ page }) => {
    await open(page);
    await toSetupFresh(page);
    const cur = '#host-ob .ob-card:not(.out)';
    await page.locator(cur + '[data-card="fokus"] [data-a="alle"]').click();   /* Paket A: erst die Karte „Was willst du nutzen?“, „Alles einschalten“ */
    await expect(page.locator(cur + '[data-card="health"]')).toBeVisible();
    await page.waitForTimeout(1600);                                           /* 1,5 s Sperre des Weiter-Knopfs */
    await page.locator(cur + ' [data-a="next"]').click();                     /* Gesundheitsdaten im Web: Weiter */
    await page.locator(cur + ' [data-a="gebmode"][data-v="datum"]').click();
    await page.locator(cur + ' [data-f="datum"]').fill('2999-01-01');
    await page.locator(cur + ' [data-a="next"]').click();
    await expect(page.locator(cur + ' .ob-msg')).toContainText('Datum in der Vergangenheit');
    await page.evaluate(() => BL.nav.go('einrichtung', { step: 'profil' }));
    await page.evaluate(() => BL.onboarding.save({ schritte: { profil: { status: 'offen' } } }));
    await page.evaluate(() => BL.nav.go('einrichtung'));
    const k = await page.locator(cur).getAttribute('data-card');
    expect(['geb', 'sex', 'gr', 'puls']).toContain(k);
  });

  test('ungültige Datei zeigt Fehlermeldung statt Vorschau', async ({ page }) => {
    await open(page);
    await toImport(page);
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#btn-datei').click();
    await (await chooser).setFiles({ name: 'kaputt.json', mimeType: 'application/json', buffer: Buffer.from('{"das ist":"kein export"}') });
    await expect(page.locator('#host-im #msg')).toContainText('kein Baseline-Export');
    await expect(page.locator('#s-vorschau')).toBeHidden();
  });

  test('mit vorhandenen Daten: kein Erststart; Import-Screen über #import mit Export und Modus-Auswahl', async ({ page }) => {
    await open(page);
    const fx = readFixture();
    await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
    await page.goto('/index.html?neu=1#import');
    await page.waitForFunction(() => window.BL && window.BL.firstRun === false);
    await expect(page.locator('#host-im')).toBeVisible();
    await expect(page.locator('#s-intro')).toBeHidden();
    await expect(page.locator('#c-leer')).toBeHidden();
    await expect(page.locator('#c-export')).toBeVisible();

    /* Zusammenführen ist Standard, Ersetzen verlangt Bestätigung */
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#btn-datei').click();
    await (await chooser).setFiles(fixturePath());
    await expect(page.locator('#c-modus')).toBeVisible();
    await expect(page.locator('input[name=modus][value=zusammenfuehren]')).toBeChecked();
    await page.locator('input[name=modus][value=ersetzen]').check();
    await expect(page.locator('#l-bestaetigt')).toBeVisible();
    await page.locator('#btn-import').click();
    await expect(page.locator('#host-im #msg')).toContainText('bestätige');
    await expect(page.locator('#s-fertig')).toBeHidden();
    await page.locator('#opt-bestaetigt').check();
    await page.locator('#btn-import').click();
    await expect(page.locator('#s-fertig')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('#btn-weiter')).toHaveText('Zur Übersicht');
  });
});

test.describe('Dateifunktionen (Browser-Weg)', () => {
  test('saveText löst einen Download mit dem Dateinamen aus', async ({ page }) => {
    await open(page);
    const dl = page.waitForEvent('download');
    const res = await page.evaluate(() => BL.files.saveText({ filename: 'test:datei?.csv', data: 'a;b\n1;ä', mime: 'text/csv' }));
    const d = await dl;
    expect(res).toEqual({ ok: true, via: 'download' });
    expect(d.suggestedFilename()).toBe('test_datei_.csv');
    expect(fs.readFileSync(await d.path(), 'utf8')).toBe('a;b\n1;ä');
  });

  test('pickFiles liest Text und Base64; Abbruch liefert leere Liste', async ({ page }) => {
    await open(page);
    let chooser = page.waitForEvent('filechooser');
    let p = page.evaluate(() => BL.files.pickFiles({ types: ['text/csv'], as: 'text' }));
    await (await chooser).setFiles({ name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('h1;h2\nä;ö') });
    let r = await p;
    expect(r.length).toBe(1);
    expect(r[0]).toMatchObject({ name: 'x.csv', mime: 'text/csv', size: 11, text: 'h1;h2\nä;ö' });
    chooser = page.waitForEvent('filechooser');
    p = page.evaluate(() => BL.files.pickFiles({ types: ['text/csv'] }).then((l) => l.map((f) => ({ n: f.name, b: f.base64 }))));
    await (await chooser).setFiles({ name: 'y.csv', mimeType: 'text/csv', buffer: Buffer.from('abc') });
    r = await p;
    expect(r).toEqual([{ n: 'y.csv', b: 'YWJj' }]);
    chooser = page.waitForEvent('filechooser');
    p = page.evaluate(() => BL.files.pickFiles({ types: ['text/csv'] }));
    await (await chooser).setFiles([]);
    expect(await p).toEqual([]);
  });

  test('downscale verkleinert auf die längste Kante', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const cv = document.createElement('canvas'); cv.width = 3000; cv.height = 2000;
      const cx = cv.getContext('2d'); cx.fillStyle = '#3B82F6'; cx.fillRect(0, 0, 3000, 2000);
      const b64 = cv.toDataURL('image/png').split(',')[1];
      const a = await BL.files.downscale(b64, 'image/png');
      const b = await BL.files.downscale(b64, 'image/png', 800, 0.7);
      return { a: [a.width, a.height, a.mime], b: [b.width, b.height], small: b64.length > a.base64.length };
    });
    expect(r.a).toEqual([1568, 1045, 'image/jpeg']);
    expect(r.b).toEqual([800, 533]);
    expect(r.small).toBe(true);
  });

  test('openUrl erlaubt nur http, https, mailto', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const out = {};
      for (const u of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x']) { try { await BL.files.openUrl(u); out[u] = 'offen'; } catch (e) { out[u] = 'abgelehnt'; } }
      return out;
    });
    expect(Object.values(r)).toEqual(['abgelehnt', 'abgelehnt', 'abgelehnt']);
  });
});

/* Echter Export: nur mit BL_REAL_EXPORT=<Pfad>. Ausgabe sind ausschließlich Zahlen (Collection, erwartet, vorhanden), nie Inhalte. */
const REAL = process.env.BL_REAL_EXPORT;
test.describe('Echter Export (nur Zählung)', () => {
  test.skip(!REAL, 'BL_REAL_EXPORT nicht gesetzt');
  test('Import des echten Exports: Zählung je Collection stimmt', async ({ page }) => {
    test.setTimeout(600000);
    const raw = JSON.parse(fs.readFileSync(REAL, 'utf8'));
    const exp = expectedDb(raw);
    const gesamt = Object.values(exp).reduce((a, b) => a + b, 0);
    const fakeErwartet = Object.values((raw.collections.sessions) || {}).filter((d) => d && d.fake === true).length;
    const hatAkt = !!(raw.collections.config && raw.collections.config.aktualisierung);
    delete raw.collections;   /* Inhalte sofort freigeben */

    await open(page);
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#btn-datei').click();
    await (await chooser).setFiles(REAL);
    await expect(page.locator('#s-vorschau')).toBeVisible({ timeout: 120000 });
    await page.locator('#btn-import').click();
    await expect(page.locator('#s-fertig')).toBeVisible({ timeout: 540000 });
    const got = await dbCounts(page);
    const extra = await page.evaluate(async () => {
      const db = await BL.store();
      const s = await db.collection('sessions').get();
      return { fake: s.docs.filter((d) => d.data().fake === true).length, akt: (await db.doc('config/aktualisierung').get()).exists };
    });
    const rows = Object.keys({ ...exp, ...got }).sort().map((c) => `${c.padEnd(18)} erwartet ${String(exp[c] || 0).padStart(6)}  vorhanden ${String(got[c] || 0).padStart(6)}  ${(exp[c] || 0) === (got[c] || 0) ? 'ok' : 'ABWEICHUNG'}`);
    console.log('Echter Export, Zählung je Collection:\n' + rows.join('\n') + `\nGesamt erwartet ${gesamt}, vorhanden ${Object.values(got).reduce((a, b) => a + b, 0)}`);
    console.log(`Einheiten mit fake:true erwartet ${fakeErwartet}, vorhanden ${extra.fake}; config/aktualisierung ${hatAkt ? 'in Datei vorhanden' : 'nicht in Datei'}, nach Import ${extra.akt ? 'VORHANDEN (Fehler)' : 'verworfen'}`);
    expect(got).toEqual(exp);
    expect(extra.fake).toBe(fakeErwartet);
    expect(extra.akt).toBe(false);
  });
});

/* =====================================================================
   Verschlüsselung (WP-C4): BL.crypto im Export, Import, Import-Screen und Auto-Backup
   ===================================================================== */
const PW = 'ein-langes-Test-Passwort';

/** Daten aus dem Fixture laden und den Zustand (ohne snapshot) für Vergleiche festhalten */
async function loadAndDump(page) {
  const fx = readFixture();
  await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), JSON.stringify(fx));
  return fx;
}
const dumpAll = (page) => page.evaluate(async () => {
  const o = {};
  for (const c of await BL.storeAdmin.listCollections()) if (c !== 'snapshot') o[c] = await BL.storeAdmin.dump(c);
  return JSON.stringify(o);
});

test.describe('Verschlüsselung', () => {
  test('share mit Passwort: .enc.json, kein Klartext; parse meldet "verschlüsselt", parseAsync liefert dieselbe Zählung', async ({ page }) => {
    await open(page);
    const fx = await loadAndDump(page);
    const dl = page.waitForEvent('download');
    const res = await page.evaluate((pw) => BL.backup.share({ passwort: pw }), PW);
    const d = await dl;
    expect(res.ok).toBe(true);
    expect(res.verschluesselt).toBe(true);
    expect(d.suggestedFilename()).toMatch(/^baseline-export-\d{4}-\d{2}-\d{2}\.enc\.json$/);
    const txt = fs.readFileSync(await d.path(), 'utf8');
    expect(txt).toContain('"baseline-export-enc"');
    for (const verboten of ['"collections"', '"sessions"', ['"format"', '"baseline-export"'].join(':')]) expect(txt).not.toContain(verboten);
    expect(txt).not.toContain(PW);

    const r = await page.evaluate(async ({ txt, pw }) => {
      const slim = (p) => ({ ok: p.ok, enc: p.encrypted, code: p.code, hatFehler: !!p.fehler });
      const p0 = BL.backup.parse(txt);
      const keins = await BL.backup.parseAsync(txt, {});
      const falsch = await BL.backup.parseAsync(txt, { passwort: 'falsches-Passwort-123' });
      const ok = await BL.backup.parseAsync(txt, { passwort: pw });
      return { p0: slim(p0), p0info: p0.info, keins: slim(keins), falsch: slim(falsch), ok: { ok: ok.ok, counts: ok.info.counts, entschluesselt: ok.entschluesselt, textOk: typeof ok.text === 'string' && ok.text.includes('"collections"') } };
    }, { txt, pw: PW });
    expect(r.p0).toEqual({ ok: false, enc: true, code: 'need_password', hatFehler: true });
    expect(r.p0info.iterations).toBeGreaterThanOrEqual(600000);
    expect(r.keins.code).toBe('need_password');
    expect(r.falsch).toEqual({ ok: false, enc: true, code: 'bad_password', hatFehler: true });
    expect(r.ok.ok).toBe(true);
    expect(r.ok.entschluesselt).toBe(true);
    expect(r.ok.textOk).toBe(true);
    expect(r.ok.counts).toEqual(expectedCounts(fx));
  });

  test('Import verschlüsselt: ohne/falsches Passwort bleibt die Datenbank unberührt, mit Passwort sind die Daten identisch', async ({ page }) => {
    await open(page);
    await loadAndDump(page);
    const vorher = await dumpAll(page);
    const enc = await page.evaluate(async (pw) => { const e = await BL.backup.exportAll({}); return BL.crypto.encrypt(e.json, pw); }, PW);

    // Datenbank gefüllt: falsches Passwort ändert nichts
    const bad = await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen', passwort: 'falsches-Passwort-123' }), enc);
    expect(bad).toMatchObject({ ok: false, encrypted: true, code: 'bad_password' });
    expect(await dumpAll(page)).toBe(vorher);

    // leere Datenbank: kein Passwort / falsches Passwort schreiben nichts
    await page.evaluate(() => BL.storeAdmin.clearAll());
    const keins = await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), enc);
    expect(keins).toMatchObject({ ok: false, encrypted: true, code: 'need_password' });
    const falsch = await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen', passwort: 'falsches-Passwort-123' }), enc);
    expect(falsch).toMatchObject({ ok: false, encrypted: true, code: 'bad_password' });
    expect(await dbCounts(page)).toEqual({});

    // richtiges Passwort: identisch zum Ausgangszustand
    const ok = await page.evaluate(({ t, pw }) => BL.backup.importJSON(t, { modus: 'ersetzen', passwort: pw }), { t: enc, pw: PW });
    expect(ok.ok).toBe(true);
    expect(await dumpAll(page)).toBe(vorher);
  });

  test('manipulierte Datei (ein Zeichen im Chiffretext geändert) wird abgelehnt', async ({ page }) => {
    await open(page);
    await loadAndDump(page);
    const r = await page.evaluate(async (pw) => {
      const e = await BL.backup.exportAll({});
      const enc = await BL.crypto.encrypt(e.json, pw), o = JSON.parse(enc), c = o.data;
      const i = Math.floor(c.length / 2);
      o.data = c.slice(0, i) + (c[i] === 'A' ? 'B' : 'A') + c.slice(i + 1);
      const p = await BL.backup.parseAsync(JSON.stringify(o), { passwort: pw });
      return { ok: p.ok, code: p.code };
    }, PW);
    expect(r.ok).toBe(false);
    expect(['bad_password', 'bad_format', 'corrupt']).toContain(r.code);
  });

  test('share: zu kurzes Passwort wird abgelehnt (Code weak_password), ohne Passwort bleibt der Klartext-Export wie bisher', async ({ page }) => {
    await open(page);
    const code = await page.evaluate(async () => { try { await BL.backup.share({ passwort: 'kurz' }); return null; } catch (e) { return e.code || String(e); } });
    expect(code).toBe('weak_password');
    const dl = page.waitForEvent('download');
    const res = await page.evaluate(() => BL.backup.share({}));
    const d = await dl;
    expect(res.verschluesselt).toBe(false);
    expect(d.suggestedFilename()).toMatch(/^baseline-export-\d{4}-\d{2}-\d{2}\.json$/);
  });

  test('Dateiname trägt im Zweitprofil den Profil-Tag (fileTag), auch verschlüsselt', async ({ page }) => {
    await open(page);
    const id = await page.evaluate(() => { const r = BL.profiles.create({ name: 'Zweitprofil' }); return r.ok ? r.profil.id : null; });
    expect(id).toBeTruthy();
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.evaluate((x) => BL.profiles.switchTo(x), id)]);
    await page.waitForFunction(() => window.BL && window.BL.backup && window.BL.firstRun !== undefined);
    const tag = await page.evaluate(() => BL.profiles.fileTag());
    expect(tag).toMatch(/^[a-z0-9-]+$/);
    const dl = page.waitForEvent('download');
    await page.evaluate((pw) => BL.backup.share({ passwort: pw }), PW);
    const d = await dl;
    expect(d.suggestedFilename()).toBe(`baseline-export-${tag}-${new Date().toLocaleDateString('sv-SE')}.enc.json`);
  });

  test('Import-Screen, Export: Passwort-Feld nur nach Haken, kurzes/ungleiches Passwort wird abgelehnt, Datei ist verschlüsselt', async ({ page }) => {
    await open(page);
    await loadAndDump(page);
    await page.goto('/index.html?neu=1#import');
    await page.waitForFunction(() => window.BL && window.BL.firstRun === false);
    await expect(page.locator('#c-export')).toBeVisible();
    await expect(page.locator('#l-pw')).toBeVisible();
    await expect(page.locator('#pw-box')).toBeHidden();
    await page.locator('#opt-pw').check();
    await expect(page.locator('#pw-box')).toBeVisible();

    await page.locator('#pw-in').fill('kurz'); await page.locator('#pw-in2').fill('kurz');
    await page.locator('#btn-export').click();
    await expect(page.locator('#host-im #msg')).toContainText('zu kurz');
    await page.locator('#pw-in').fill(PW); await page.locator('#pw-in2').fill(PW + 'x');
    await page.locator('#btn-export').click();
    await expect(page.locator('#host-im #msg')).toContainText('nicht überein');

    await page.locator('#pw-in2').fill(PW);
    const dl = page.waitForEvent('download');
    await page.locator('#btn-export').click();
    const d = await dl;
    expect(d.suggestedFilename()).toMatch(/\.enc\.json$/);
    const txt = fs.readFileSync(await d.path(), 'utf8');
    expect(txt).toContain('baseline-export-enc');
    expect(txt).not.toContain('"collections"');
    await expect(page.locator('#export-info')).toContainText('Verschlüsselt');
    await expect(page.locator('#pw-in')).toHaveValue('');   // Passwort wird nach dem Export aus dem Feld entfernt
  });

  test('Import-Screen, Import: verschlüsselte Datei fragt nach dem Passwort; falsch bleibt auf der Passwortseite, richtig führt zur Vorschau und zum Import', async ({ page }) => {
    await open(page);
    const fx = await loadAndDump(page);
    const enc = await page.evaluate(async (pw) => { const e = await BL.backup.exportAll({}); return BL.crypto.encrypt(e.json, pw); }, PW);
    await page.evaluate(() => BL.storeAdmin.clearAll());
    await page.goto('/index.html?neu=1');
    await page.waitForFunction(() => window.BL && window.BL.firstRun === true);
    await toImport(page);

    const chooser = page.waitForEvent('filechooser');
    await page.locator('#btn-datei').click();
    await (await chooser).setFiles({ name: 'baseline-export.enc.json', mimeType: 'application/json', buffer: Buffer.from(enc, 'utf8') });
    await expect(page.locator('#s-passwort')).toBeVisible();
    await expect(page.locator('#s-vorschau')).toBeHidden();

    await page.locator('#pwi-in').fill('falsches-Passwort-123');
    await page.locator('#pwi-ok').click();
    await expect(page.locator('#host-im #msg')).toContainText('falsch');
    await expect(page.locator('#s-passwort')).toBeVisible();
    expect(await dbCounts(page)).toEqual({});

    await page.locator('#pwi-in').fill(PW);
    await page.locator('#pwi-ok').click();
    await expect(page.locator('#s-vorschau')).toBeVisible({ timeout: 30000 });
    await expect(page.locator('#v-rows tr')).toHaveCount(Object.keys(fx.collections).length);
    await page.locator('#btn-import').click();
    await expect(page.locator('#s-fertig')).toBeVisible({ timeout: 30000 });
    expect(await dbCounts(page)).toEqual(expectedDb(fx));
  });

  test('Auto-Backup (nativ simuliert): ohne Passwort Klartext, mit Passwort verschlüsselt und ohne ältere Klartext-Kopie; Wiederherstellen mit dem hinterlegten Passwort', async ({ page }) => {
    await open(page);
    await loadAndDump(page);
    await page.evaluate(() => {
      // Dateispeicher und Preferences der App im Speicher nachbauen (nur für diesen Test)
      window.__files = {}; window.__prefs = {}; window.__sec = {};
      Cap.SecureStorage = { setKeyPrefix: async () => {}, get: async (k) => window.__sec[k] || null, set: async (k, v) => { window.__sec[k] = v; }, remove: async (k) => { delete window.__sec[k]; } };
      Cap.isNative = true;
      Cap.Preferences = { get: async ({ key }) => ({ value: window.__prefs[key] || null }), set: async ({ key, value }) => { window.__prefs[key] = value; }, remove: async ({ key }) => { delete window.__prefs[key]; } };
      BL.files.listDir = async () => Object.keys(window.__files).map((n) => ({ name: n, size: window.__files[n].length, mtime: Date.now() }));
      BL.files.writeText = async (p, data) => { window.__files[p.split('/').pop()] = data; return { ok: true }; };
      BL.files.readText = async (p) => window.__files[p.split('/').pop()];
      BL.files.removeFile = async (p) => { delete window.__files[p.split('/').pop()]; };
    });
    // 1. ohne Passwort: Klartext
    const a = await page.evaluate(() => BL.backup.autoBackup({ force: true }));
    expect(a.ok).toBe(true);
    const names1 = await page.evaluate(() => Object.keys(window.__files));
    expect(names1).toHaveLength(1);
    expect(names1[0]).toMatch(/^auto-\d{4}-\d{2}-\d{2}\.json$/);
    expect(await page.evaluate((n) => window.__files[n].includes('"collections"'), names1[0])).toBe(true);
    expect((await page.evaluate(() => BL.backup.status())).passwortGesetzt).toBe(false);

    // 2. mit Passwort: verschlüsselt, die Klartext-Kopie verschwindet
    await page.evaluate((pw) => BL.secure.set(BL.secure.KEYS.backupPw, pw), PW);
    const b = await page.evaluate(() => BL.backup.autoBackup({ force: true }));
    expect(b.ok).toBe(true);
    expect(b.status.verschluesselt).toBe(true);
    const names2 = await page.evaluate(() => Object.keys(window.__files));
    expect(names2).toHaveLength(1);
    expect(names2[0]).toMatch(/^auto-\d{4}-\d{2}-\d{2}\.enc\.json$/);
    const inhalt = await page.evaluate((n) => window.__files[n], names2[0]);
    expect(inhalt).toContain('baseline-export-enc');
    expect(inhalt).not.toContain('"collections"');
    const st = await page.evaluate(() => BL.backup.status());
    expect(st.passwortGesetzt).toBe(true);
    expect(st.dateien.map((f) => f.verschluesselt)).toEqual([true]);

    // 3. Wiederherstellen: zuerst das hinterlegte Passwort, bei falschem Passwort Abbruch ohne Änderung
    const vorher = await dumpAll(page);
    await page.evaluate(() => BL.storeAdmin.clearAll());
    const r = await page.evaluate((n) => BL.backup.restoreBackup(n, { modus: 'ersetzen' }), names2[0]);
    expect(r.ok).toBe(true);
    const nachher = await dumpAll(page);
    expect(Object.keys(JSON.parse(nachher)).sort()).toEqual(Object.keys(JSON.parse(vorher)).filter((c) => c !== 'snapshot').sort());
    await page.evaluate(() => BL.secure.set(BL.secure.KEYS.backupPw, 'ein-ganz-anderes-Passwort'));
    await page.evaluate(() => BL.storeAdmin.clearAll());
    const falsch = await page.evaluate((n) => BL.backup.restoreBackup(n, { modus: 'ersetzen' }), names2[0]);
    expect(falsch).toMatchObject({ ok: false, encrypted: true, code: 'bad_password' });
    expect(await dbCounts(page)).toEqual({});
    const mitPw = await page.evaluate(({ n, pw }) => BL.backup.restoreBackup(n, { modus: 'ersetzen', passwort: pw }), { n: names2[0], pw: PW });
    expect(mitPw.ok).toBe(true);
  });
});

/* Cloud-Einrichtung (core/92-cloud.js) und Import: Tokens kommen nie aus einer Datei, die Einrichtung nie eingeschaltet */
test.describe('Cloud-Konfiguration beim Import', () => {
  const datei = (cloud) => JSON.stringify({ format: 'baseline-export', version: 1, exportedAt: '2026-01-01T00:00:00.000Z', source: 'baseline-app/1.0.0', collections: { config: { cloud }, supplements: { s1: { name: 'Testpräparat', quelle: 'test' } } } });
  const CLOUD = { v: 1, enabled: true, consent: { t: 1, version: 1, koerperdaten: true }, user: { email: 'test@example.invalid' }, lastSync: 5 };

  test('ersetzen: config/cloud kommt mit enabled=false und ohne consent an, der Rest bleibt', async ({ page }) => {
    await open(page);
    const res = await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), datei(CLOUD));
    expect(res.ok).toBe(true);
    const c = await page.evaluate(async () => { const s = await BL.store(''); const d = await s.doc('config/cloud').get(); return d.exists ? d.data() : null; });
    expect(c).not.toBeNull();
    expect(c.enabled).toBe(false);
    expect('consent' in c).toBe(false);
    expect(c.user).toEqual({ email: 'test@example.invalid' });
  });

  test('zusammenführen: die lokale Cloud-Einrichtung bleibt unberührt, die Datei-Einrichtung wird ignoriert', async ({ page }) => {
    await open(page);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('config/cloud').set({ v: 1, enabled: true, consent: { t: 9, version: 1, koerperdaten: false } }); });
    const res = await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'zusammenfuehren' }), datei(CLOUD));
    expect(res.ok).toBe(true);
    expect(res.ignoriert).toContain('config/cloud');
    const c = await page.evaluate(async () => (await (await BL.store('')).doc('config/cloud').get()).data());
    expect(c.enabled).toBe(true);
    expect(c.consent.t).toBe(9);
  });

  test('ersetzen: eine lokal eingeschaltete Cloud bleibt eingeschaltet (Sync endet nicht still)', async ({ page }) => {
    await open(page);
    await page.evaluate(async () => { const s = await BL.store(''); await s.doc('config/cloud').set({ v: 1, enabled: true, consent: { t: 9, version: 1, koerperdaten: true } }); });
    const res = await page.evaluate((t) => BL.backup.importJSON(t, { modus: 'ersetzen' }), datei(CLOUD));
    expect(res.ok).toBe(true);
    expect(res.ignoriert).toContain('config/cloud');
    const c = await page.evaluate(async () => (await (await BL.store('')).doc('config/cloud').get()).data());
    expect(c.enabled).toBe(true);
    expect(c.consent.t).toBe(9);
    const sp = await page.evaluate(async () => (await (await BL.store('')).collection('supplements').get()).docs.length);
    expect(sp).toBe(1);
  });

  test('Cloud-Schlüssel liegen in der Liste des sicheren Speichers; „Alle Daten löschen“ entfernt sie', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const K = BL.secure.KEYS, keys = [K.cloudAccess, K.cloudRefresh, K.cloudClient];
      for (const k of keys) await BL.secure.set(k, 'wert-' + k);
      const vorher = await Promise.all(keys.map((k) => BL.secure.get(k)));
      await BL.backup.eraseAll({});
      const nachher = await Promise.all(keys.map((k) => BL.secure.get(k)));
      return { keys, vorher, nachher };
    });
    expect(r.keys).toEqual(['bl.cloud.access', 'bl.cloud.refresh', 'bl.cloud.client']);
    expect(r.vorher.every(Boolean)).toBe(true);
    expect(r.nachher).toEqual([null, null, null]);
  });
});
