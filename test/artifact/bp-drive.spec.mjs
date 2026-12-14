/* Artifact-Ziel: Blutdruck aus Google Drive (1.8.1). window.claude.use("mcp") ist simuliert (fake-claude.mjs, Server "Google Drive": search_files, download_file_content;
   Dateien über window.__driveFiles). Alle Werte synthetisch bzw. aus dem Befund (Beispielzeile, doppelter Zeitstempel). */
import { test, expect } from '@playwright/test';
import { openArtifact, dump, writes, clearWrites, violations } from './helpers.mjs';

const CLOCK = '2026-11-09T12:00:00+01:00';
const FOLDER = '1WrZvtjfUO1iqGMZehuqgr9P1r-rqW6Xx';
const HEAD = 'Datum,Zeit,Systolisch,Diastolisch\n';
const line = (d, t, s, di) => `${d} ${t},${t},${s}.0,${di}.0\n`;
const RANGE = HEAD + line('2026.10.25', '09:40:26', 112, 63) + line('2026.10.25', '09:40:26', 122, 74) + line('2026.10.28', '07:15:00', 118, 72) + line('2026.11.05', '21:30:10', 125, 80) + line('2026.11.07', '09:56:34', 122, 68);
const DAY07 = HEAD + line('2026.11.07', '09:56:34', 122, 68);
const DAY08 = HEAD + line('2026.11.08', '08:02:11', 119, 71);
const FILES = [
  { id: 'range-1', name: 'Blutdruck 2026.10.09-2026.11.07 Health Connect.csv', content: RANGE },
  { id: 'day-07', name: 'Blutdruck 2026.11.07 Health Connect.csv', content: DAY07 },
  { id: 'day-08', name: 'Blutdruck 2026.11.08 Health Connect.csv', content: DAY08 },
  { id: 'old-range', name: 'Blutdruck 2026.09.09-2026.10.08 Health Connect.csv', content: HEAD + line('2026.09.20', '07:00:00', 140, 90) }
];

const open = async (page, o = {}) => {
  const errors = await openArtifact(page, { mcp: {}, clock: CLOCK, seed: null, ...o });
  await page.evaluate(async () => { await BL.config.reset(); await BL.health.setSettings({ autoSync: false }); });
  return errors;
};
const setFiles = (page, files) => page.evaluate((f) => { window.__driveFiles = f; }, files);
const sync = (page, o = {}) => page.evaluate((x) => BL.health.sync(x), o);
const drv = (page) => page.evaluate(() => window.__mcpCalls.filter((c) => c.server === 'Google Drive'));
const bp = (page) => dump(page, 'hc_blutdruck');
const seedBp = (page, d) => page.evaluate(async (x) => { const db = await BL.store('hc_'); await db.collection('blutdruck').doc(x.id).set(x); }, d);
const status = async (page) => (await dump(page, 'hc_status')).letzter_abruf;

test.describe('Artifact: Blutdruck aus Google Drive', () => {
  test('Import: neueste Bereichsdatei ganz plus Tagesdateien danach, Lücke ab 28.10. gefüllt, Dublette 25.10. bleibt als -2, Status gefüllt', async ({ page }) => {
    const errors = await open(page);
    await setFiles(page, FILES);
    const r = await sync(page);
    expect(r.fehler).toEqual([]);
    expect(r.ok).toContain('Blutdruck');
    const docs = await bp(page);
    expect(Object.keys(docs).sort()).toEqual(['2026-10-25T094026', '2026-10-25T094026-2', '2026-10-28T071500', '2026-11-05T213010', '2026-11-07T095634', '2026-11-08T080211']);
    expect(r.bp).toBe(6);
    expect(docs['2026-11-07T095634']).toMatchObject({ datum: '2026-11-07', zeit: '09:56', sys: 122, dia: 68, puls: null, quelle: 'drive' });
    expect(docs['2026-10-25T094026']).toMatchObject({ sys: 112, dia: 63 });
    expect(docs['2026-10-25T094026-2']).toMatchObject({ sys: 122, dia: 74, quelle: 'drive' });
    for (const d of Object.values(docs)) { expect(d.dupOk).toBeUndefined(); expect(typeof d.t).toBe('number'); }
    expect(docs['2026-09-20T070000']).toBeUndefined();   // ältere Bereichsdatei wird nicht gelesen
    const calls = await drv(page);
    const search = calls.filter((c) => c.tool === 'search_files');
    expect(search).toHaveLength(1);
    expect(search[0].input.query).toContain(FOLDER);
    expect(calls.filter((c) => c.tool === 'download_file_content').map((c) => c.input.fileId).sort()).toEqual(['day-08', 'range-1']);   // Tag 07. ist vom Bereich gedeckt
    expect(await page.evaluate(() => window.__mcpCalls.filter((c) => c.server === 'Baseline'))).toEqual([]);
    const s = await status(page);
    expect(s).toMatchObject({ bp: 6, bp_via: 'drive', dateien: 2, bp_hinweis: null, bp_letzter: '2026-11-08T080211' });
    expect(typeof s.drive_t).toBe('number');
    expect(s.bp_letzter_t).toBe(docs['2026-11-08T080211'].t);
    // zweiter Lauf: nichts zu tun
    await clearWrites(page);
    const r2 = await sync(page);
    expect(r2.bp).toBe(0);
    expect(r2.entfernt).toBe(0);
    expect((await writes(page)).filter((x) => /hc_blutdruck/.test(x))).toEqual([]);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('veraltete Datei-IDs: Health Sync legt Dateien neu an, der nächste Lauf sucht neu und liest nur die neuen IDs', async ({ page }) => {
    const errors = await open(page);
    await setFiles(page, FILES);
    await sync(page);
    const neu = FILES.map((f) => ({ ...f, id: 'neu-' + f.id })).concat([{ id: 'neu-day-09', name: 'Blutdruck 2026.11.09 Health Connect.csv', content: HEAD + line('2026.11.09', '07:30:00', 121, 77) }]);
    await setFiles(page, neu);
    await page.evaluate(() => { window.__mcpCalls.length = 0; });
    const r = await sync(page);
    expect(r.fehler).toEqual([]);
    expect(r.bp).toBe(1);
    expect(r.entfernt).toBe(0);
    const dl = (await drv(page)).filter((c) => c.tool === 'download_file_content').map((c) => c.input.fileId).sort();
    expect(dl).toEqual(['neu-day-08', 'neu-day-09', 'neu-range-1']);
    expect(Object.keys(await bp(page))).toContain('2026-11-09T073000');
    expect(errors).toEqual([]);
  });

  test('Bestand bleibt: ältere Einträge mit gleicher ID, anderer Quelle oder von Hand werden nicht verändert; die zweite Messung derselben Sekunde geht auf -2', async ({ page }) => {
    const errors = await open(page);
    // alter Import „letzter gewinnt“: unter der Haupt-ID liegt 122/74
    await seedBp(page, { id: '2026-10-25T094026', datum: '2026-10-25', zeit: '09:40', t: new Date(2026, 9, 25, 9, 40, 26).getTime(), sys: 122, dia: 74, puls: null, quelle: 'drive' });
    await seedBp(page, { id: '2026-10-28T071500', datum: '2026-10-28', zeit: '07:15', t: new Date(2026, 9, 28, 7, 15, 0).getTime(), sys: 118, dia: 72, puls: 66, quelle: 'baseline-app' });
    await seedBp(page, { id: '2026-11-05T213010', datum: '2026-11-05', zeit: '21:30', t: new Date(2026, 10, 5, 21, 30, 10).getTime(), sys: 125, dia: 80, puls: null, quelle: 'manuell' });
    await seedBp(page, { id: '2026-09-01T080000', datum: '2026-09-01', zeit: '08:00', t: 1, sys: 111, dia: 66, puls: 60, quelle: 'health-connect' });
    const before = JSON.stringify(await bp(page));
    await setFiles(page, FILES);
    const r = await sync(page);
    expect(r.fehler).toEqual([]);
    expect(r.entfernt).toBe(0);
    expect(r.bp).toBe(3);   // 25.10. 112/63 als -2, 07.11., 08.11.
    const docs = await bp(page);
    const old = JSON.parse(before);
    for (const id of Object.keys(old)) expect(docs[id]).toEqual(old[id]);   // nichts Bestehendes verändert
    expect(docs['2026-10-25T094026']).toMatchObject({ sys: 122, dia: 74 });
    expect(docs['2026-10-25T094026-2']).toMatchObject({ sys: 112, dia: 63, quelle: 'drive' });
    expect(Object.keys(docs)).toHaveLength(7);
    await clearWrites(page);
    expect((await sync(page)).bp).toBe(0);
    expect((await writes(page)).filter((x) => /hc_blutdruck/.test(x))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('fehlende Capability / Connector: kein Fehler im Google-Health-Sync, Status nennt den Grund, kein Blutdruck', async ({ page }) => {
    const errors = await open(page, { mcp: { drive: false } });
    await setFiles(page, FILES);
    const r = await sync(page);
    expect(r.fehler).toEqual([]);
    expect(r.tage).toBeGreaterThan(50);
    expect(r.bp).toBe(0);
    expect(Object.keys(await bp(page))).toEqual([]);
    const s = await status(page);
    expect(s.bp_via).toBe('drive');
    expect(s.dateien).toBe(0);
    expect(s.drive_t).toBeNull();
    expect(s.bp_hinweis).toContain('Google Drive ist nicht verbunden');
    expect(s.bp_hinweis).not.toContain('Baseline');
    expect(errors).toEqual([]);
  });

  test('Drive verbunden, aber leerer Ordner: ruhiger Hinweis, bp_via bleibt drive, nichts kaputt', async ({ page }) => {
    const errors = await open(page);
    await setFiles(page, []);
    const r = await sync(page);
    expect(r.fehler).toEqual([]);
    const s = await status(page);
    expect(s).toMatchObject({ bp_via: 'drive', dateien: 0 });
    expect(s.bp_hinweis).toContain('keine Datei');
    expect(errors).toEqual([]);
  });

  test('ganz ohne mcp-Capability: Sync meldet „nicht verfügbar“, wirft nicht, schreibt keinen Blutdruck', async ({ page }) => {
    const errors = await openArtifact(page, { mcp: null, clock: CLOCK, seed: null });
    await page.evaluate(async () => { await BL.config.reset(); });
    const r = await sync(page);
    expect(r.nichtVerfuegbar).toBe(true);
    expect(r.bp).toBe(0);
    expect(Object.keys(await bp(page))).toEqual([]);
    expect(await page.evaluate(async () => BL.health.bpDrive.text(await BL.health.bpDrive.status()))).toContain('Google Drive');
    expect(errors).toEqual([]);
  });

  test('eine nicht lesbare Datei (ID gelöscht) wird übersprungen, die übrigen kommen an; Hinweis im Status', async ({ page }) => {
    const errors = await open(page);
    await setFiles(page, FILES.map((f) => (f.id === 'day-08' ? { ...f, fail: { code: 'tool_error', message: 'File not found' } } : f)));
    const r = await sync(page);
    expect(r.fehler).toEqual([]);
    const docs = await bp(page);
    expect(docs['2026-11-07T095634']).toBeTruthy();
    expect(docs['2026-11-08T080211']).toBeUndefined();
    const s = await status(page);
    expect(s).toMatchObject({ bp_via: 'drive', dateien: 1 });
    expect(s.bp_hinweis).toContain('1 Datei(en)');
    expect(errors).toEqual([]);
  });

  test('Freigabe „prompt“: der automatische Lauf ruft Drive nicht, der manuelle schon', async ({ page }) => {
    const errors = await open(page);
    await setFiles(page, FILES);
    await page.evaluate(() => { window.__permState = 'prompt'; });
    await sync(page, { auto: 'start' });
    expect(await drv(page)).toEqual([]);
    expect((await status(page)).bp_hinweis).toContain('Freigabe für Google Drive steht aus');
    await sync(page);
    expect((await drv(page)).length).toBeGreaterThan(0);
    expect(Object.keys(await bp(page))).toHaveLength(6);
    expect(errors).toEqual([]);
  });

  /* Freigabe „prompt“ trotz funktionierender Aufrufe (echte Laufzeit): früherer Erfolg = drive_t in hc_status/letzter_abruf */
  const PROMPT_WARN = 'Freigabe für Google Drive steht aus';
  const seedStatus = (page, d) => page.evaluate(async (x) => { const db = await BL.store('hc_'); await db.doc('status/letzter_abruf').set(x); }, d);
  const bpCount = async (page) => Object.keys(await bp(page)).length;

  test('Freigabe „prompt“ mit früherem Erfolg: der automatische Lauf lädt den Blutdruck', async ({ page }) => {
    const errors = await open(page);
    await setFiles(page, FILES);
    await seedStatus(page, { t: 1, via: 'app', bp_via: 'drive', drive_t: new Date(CLOCK).getTime() - 86400000 });
    await page.evaluate(() => { window.__permState = 'prompt'; });
    await sync(page, { auto: 'start' });
    await expect.poll(async () => (await drv(page)).length, { timeout: 20000 }).toBeGreaterThan(0);
    await expect.poll(() => bpCount(page), { timeout: 20000 }).toBe(6);
    expect((await status(page)).bp_hinweis).toBeNull();
    expect(errors).toEqual([]);
  });

  test('Freigabe „prompt“ ohne früheren Erfolg (Status mit drive_t null): Hinweis, kein Drive-Aufruf', async ({ page }) => {
    const errors = await open(page);
    await setFiles(page, FILES);
    await seedStatus(page, { t: 1, via: 'app', bp_via: 'drive', drive_t: null });
    await page.evaluate(() => { window.__permState = 'prompt'; });
    await sync(page, { auto: 'start' });
    expect(await drv(page)).toEqual([]);
    expect((await status(page)).bp_hinweis).toContain(PROMPT_WARN);
    expect(await bpCount(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Freigabe „prompt“, früherer Erfolg, Drive meldet Freigabe-Fehler: Hinweis, kein zweiter automatischer Versuch; manuell lädt, danach läuft der automatische wieder', async ({ page }) => {
    const errors = await open(page);
    await setFiles(page, FILES);
    await seedStatus(page, { t: 1, via: 'app', bp_via: 'drive', drive_t: new Date(CLOCK).getTime() - 86400000 });
    await page.evaluate(() => { window.__permState = 'prompt'; window.__driveFail = { code: 'consent_required' }; });
    await sync(page, { auto: 'start' });
    await expect.poll(async () => (await drv(page)).length, { timeout: 20000 }).toBeGreaterThan(0);
    expect((await status(page)).bp_hinweis).toContain(PROMPT_WARN);
    expect((await status(page)).drive_t).toBeGreaterThan(0);   // der frühere Erfolg bleibt im Status erhalten
    await page.evaluate(() => { window.__mcpCalls.length = 0; });
    await sync(page, { auto: 'resume' });
    expect(await drv(page)).toEqual([]);   // gesperrt
    expect((await status(page)).bp_hinweis).toContain(PROMPT_WARN);
    // Freigabe erteilt, manueller Abruf lädt
    await page.evaluate(() => { window.__driveFail = null; });
    await sync(page);
    await expect.poll(() => bpCount(page), { timeout: 20000 }).toBe(6);
    // danach darf der automatische Lauf wieder abrufen
    await setFiles(page, FILES.concat([{ id: 'day-09', name: 'Blutdruck 2026.11.09 Health Connect.csv', content: HEAD + line('2026.11.09', '07:30:00', 121, 77) }]));
    await page.evaluate(() => { window.__mcpCalls.length = 0; });
    await sync(page, { auto: 'resume' });
    await expect.poll(async () => (await drv(page)).length, { timeout: 20000 }).toBeGreaterThan(0);
    await expect.poll(() => bpCount(page), { timeout: 20000 }).toBe(7);
    expect(errors).toEqual([]);
  });

  test('Freigabe „prompt“, Status nicht lesbar oder nicht vorhanden: wie ohne früheren Erfolg, kein Fehler', async ({ page }) => {
    const errors = await open(page);
    await setFiles(page, FILES);
    await page.evaluate(() => { window.__permState = 'prompt'; });
    // a) kein Status-Dokument
    await sync(page, { auto: 'start' });
    expect(await drv(page)).toEqual([]);
    expect((await status(page)).bp_hinweis).toContain(PROMPT_WARN);
    // b) Lesen des Status-Dokuments wirft (Schreiben geht weiter), obwohl ein früherer Erfolg gespeichert ist
    await seedStatus(page, { t: 1, via: 'app', bp_via: 'drive', drive_t: new Date(CLOCK).getTime() - 86400000 });
    await page.evaluate(() => {
      const orig = BL.store;
      BL.store = async (...a) => {
        const db = await orig(...a);
        if (!db || a[0] !== 'hc_') return db;
        const wrap = (o, f) => new Proxy(o, { get(t, k) { const v = f(t, k); if (v !== undefined) return v; const x = t[k]; return typeof x === 'function' ? x.bind(t) : x; } });
        return wrap(db, (t, k) => (k !== 'doc' ? undefined : (p) => { const d = t.doc(p); return p === 'status/letzter_abruf' ? wrap(d, (t2, k2) => (k2 === 'get' ? () => Promise.reject(new Error('Lesefehler')) : undefined)) : d; }));
      };
    });
    await page.evaluate(() => { window.__mcpCalls.length = 0; });
    const r = await sync(page, { auto: 'resume' });
    expect(r.fehler).toEqual([]);
    expect(await drv(page)).toEqual([]);
    expect(await bpCount(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('automatisch beim Öffnen: der Auto-Sync (3 s nach dem Start) holt den Blutdruck ohne Klick', async ({ page }) => {
    await page.addInitScript((f) => { window.__driveFiles = f; }, FILES);
    const errors = await openArtifact(page, { mcp: {}, clock: CLOCK, seed: null });
    await expect.poll(async () => Object.keys(await bp(page)).length, { timeout: 20000 }).toBe(6);
    await expect.poll(async () => (await status(page))?.bp_via, { timeout: 10000 }).toBe('drive');
    expect(errors).toEqual([]);
  });
});
