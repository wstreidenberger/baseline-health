/* Progress Cam (cam/index.html, Paket P7): statische Seite mit Fake-Kamera (Chromium-Flags in playwright.cam.config.mjs).
   Sprachausgabe wird gestubbt; echte Kamera, Ansage und Teilen sind nur am Gerät prüfbar. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
/* Kopie von parseName() in src/modules/fo/script.js (Gegenstück zum Dateinamen der Cam); bei Änderung dort hier nachziehen */
const FO_NAME = /^(\d{4}-\d{2}-\d{2})_(\d{4})_([a-z-]+?)(?:_(\d))?\.[A-Za-z0-9]+$/;
const FO_POSEN = ['vorne', 'links', 'hinten', 'rechts', 'vorne-angespannt', 'hinten-angespannt', 'gesicht'];

const STUBS = () => {
  /* Sprachausgabe: sofort fertig; Kamera-Streams merken, damit der Test die Tracks prüfen kann */
  const synth = { speak(u) { setTimeout(() => { try { u.onend && u.onend(); } catch (e) {} }, 0); }, cancel() {}, getVoices() { return []; }, onvoiceschanged: null };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.__streams = [];
  const md = navigator.mediaDevices;
  if (md && md.getUserMedia) {
    const orig = md.getUserMedia.bind(md);
    md.getUserMedia = async (c) => { const s = await orig(c); window.__streams.push(s); return s; };
  }
};

async function open(page, settings) {
  await page.addInitScript(STUBS);
  if (settings) await page.addInitScript((s) => { if (!localStorage.getItem('pc_settings')) localStorage.setItem('pc_settings', JSON.stringify(s)); }, settings);
  await page.goto('/index.html');
}
const SMALL = { cam: 'environment', lead: 3, pause: 3, shots: 2, voice: true, nums: true, poses: { vorne: true, links: true, hinten: false, rechts: false, 'vorne-angespannt': false, 'hinten-angespannt': false, gesicht: false } };
const shots = (page) => page.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('progresscam', 1);
  r.onsuccess = () => {
    const q = r.result.transaction('shots').objectStore('shots').getAll();
    q.onsuccess = () => res(q.result.map((s) => ({ id: s.id, session: s.session, pose: s.pose, name: s.name, type: s.blob.type, size: s.blob.size })));
    q.onerror = () => rej(q.error);
  };
  r.onerror = () => rej(r.error);
}));
async function run(page) {
  await page.locator('#btn-start').click();
  await expect(page.locator('#banner')).toContainText('4 Fotos gespeichert', { timeout: 40000 });
}

test('M1 Seite lädt ohne Fehler und ohne Netzaufruf', async ({ page }) => {
  const errors = [], reqs = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => reqs.push(r.url()));
  await open(page);
  await expect(page).toHaveTitle('Progress Cam');
  await expect(page.locator('#privacy')).toContainText('Nichts wird hochgeladen');
  expect(reqs.filter((u) => !u.endsWith('/index.html') && !u.endsWith('/favicon.ico')), 'Netzaufrufe').toEqual([]);
  const src = fs.readFileSync(path.join(ROOT, 'cam/index.html'), 'utf8');
  expect(/<script[^>]*\ssrc=/i.test(src)).toBe(false);
  expect(/<link\b/i.test(src)).toBe(false);
  expect(/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/.test(src)).toBe(false);
  expect(errors).toEqual([]);
});

test('M2 Einstellungen bleiben nach dem Neuladen erhalten', async ({ page }) => {
  await open(page);
  await page.locator('#s-lead').fill('3');
  await page.locator('#s-pause').fill('3');
  await page.locator('#s-shots').selectOption('2');
  for (const k of ['hinten', 'rechts']) await page.locator('#p-' + k).uncheck();
  await page.locator('#p-vorne').check();
  await page.locator('#p-links').check();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('pc_settings')));
  expect(saved).toMatchObject({ lead: 3, pause: 3, shots: 2 });
  expect(Object.keys(saved.poses).filter((k) => saved.poses[k])).toEqual(['vorne', 'links']);
  await page.reload();
  await expect(page.locator('#s-lead')).toHaveValue('3');
  await expect(page.locator('#s-pause')).toHaveValue('3');
  await expect(page.locator('#s-shots')).toHaveValue('2');
  await expect(page.locator('#p-vorne')).toBeChecked();
  await expect(page.locator('#p-hinten')).not.toBeChecked();
});

test('M3 + M4 Durchlauf mit Fake-Kamera: 4 JPEGs, ein Stempel, Namen passen zum Foto-Tab', async ({ page }) => {
  await open(page, SMALL);
  await page.locator('#btn-start').click();
  await expect(page.locator('#stage')).toBeVisible();
  await expect(page.locator('#phase')).toHaveText(/Position einnehmen|Vorne/, { timeout: 10000 });
  await expect(page.locator('#phase')).toHaveText('Vorne', { timeout: 20000 });
  await expect(page.locator('#prog')).toContainText('Pose 1 von 2');
  await expect(page.locator('#banner')).toContainText('4 Fotos gespeichert', { timeout: 40000 });
  await expect(page.locator('#stage')).toBeHidden();
  const list = await shots(page);
  expect(list).toHaveLength(4);
  const names = list.map((s) => s.name).sort();
  for (const n of names) expect(n).toMatch(/^\d{4}-\d{2}-\d{2}_\d{4}_(vorne|links)(_2)?\.jpg$/);
  expect(names.map((n) => n.replace(/^(\d{4}-\d{2}-\d{2}_\d{4})_.*/, '$1')).filter((v, i, a) => a.indexOf(v) === i)).toHaveLength(1);
  expect(names.map((n) => n.replace(/^[\d-]+_\d{4}_/, ''))).toEqual(['links.jpg', 'links_2.jpg', 'vorne.jpg', 'vorne_2.jpg']);
  expect(list.every((s) => s.type === 'image/jpeg' && s.size > 500)).toBe(true);
  /* M4 */
  for (const n of names) {
    const m = FO_NAME.exec(n);
    expect(m, n).not.toBeNull();
    expect(FO_POSEN).toContain(m[3]);
  }
  await expect(page.locator('#list .sess')).toHaveCount(1);
  await expect(page.locator('#btn-start')).toBeFocused();
});

test('M5 Abbrechen: keine weiteren Fotos, Kamera aus, Fokus auf Start', async ({ page }) => {
  await open(page, SMALL);
  await page.locator('#btn-start').click();
  await expect(page.locator('#stage')).toBeVisible();
  await expect(page.locator('#phase')).toHaveText('Vorne', { timeout: 20000 });
  await page.locator('#abort').click();
  await expect(page.locator('#stage')).toBeHidden({ timeout: 10000 });
  await expect(page.locator('#btn-start')).toBeFocused();
  const n = (await shots(page)).length;
  await page.waitForTimeout(4000);
  expect((await shots(page)).length).toBe(n);
  const states = await page.evaluate(() => window.__streams.flatMap((s) => s.getTracks().map((t) => t.readyState)));
  expect(states.length).toBeGreaterThan(0);
  expect(states.every((x) => x === 'ended')).toBe(true);
});

test('M6 Export: Teilen mit 4 Dateien; ohne canShare 4 Einzeldownloads', async ({ page }) => {
  await open(page, SMALL);
  await run(page);
  await page.evaluate(() => {
    window.__shared = null;
    navigator.canShare = () => true;
    navigator.share = async (d) => { window.__shared = { n: d.files.length, names: d.files.map((f) => f.name), type: d.files[0].type }; };
  });
  await page.locator('#banner [data-share]').click();
  await expect.poll(() => page.evaluate(() => window.__shared)).not.toBeNull();
  const sh = await page.evaluate(() => window.__shared);
  expect(sh.n).toBe(4);
  expect(sh.type).toBe('image/jpeg');
  /* Rückfall */
  await page.evaluate(() => { navigator.canShare = undefined; });
  const downloads = [];
  page.on('download', (d) => downloads.push(d.suggestedFilename()));
  await page.locator('#list [data-share]').click();
  await expect.poll(() => downloads.length, { timeout: 15000 }).toBe(4);
  for (const n of downloads) expect(FO_NAME.test(n)).toBe(true);
});

test('M7 Alle löschen: zweimal tippen, danach ist der Speicher leer', async ({ page }) => {
  await open(page, SMALL);
  await run(page);
  const del = page.locator('#list [data-del]');
  await del.click();
  await expect(del).toHaveText('Wirklich löschen?');
  expect((await shots(page)).length).toBe(4);
  await del.click();
  await expect(page.locator('#list')).toContainText('Noch nichts gespeichert.');
  expect(await shots(page)).toEqual([]);
});

test('M8 Kamera abgelehnt: Hinweis mit Schritten, kein Absturz', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')); });
  await open(page, SMALL);
  await page.locator('#btn-start').click();
  await expect(page.locator('#msg')).toBeVisible();
  await expect(page.locator('#msg')).toContainText('Schloss-Symbol');
  await expect(page.locator('#msg li')).toHaveCount(3);
  await expect(page.locator('#stage')).toBeHidden();
  await page.locator('#btn-test').click();
  await expect(page.locator('#msg')).toContainText('Kein Zugriff auf die Kamera');
  expect(errors).toEqual([]);
});

test('M9 _headers: Content-Security-Policy ohne Netz, Kamera nur für die Seite selbst', () => {
  const h = fs.readFileSync(path.join(ROOT, 'cam/_headers'), 'utf8');
  expect(h).toContain("connect-src 'none'");
  expect(h).toContain("default-src 'self'");
  expect(h).toContain('Permissions-Policy: camera=(self)');
  expect(h).toContain('Referrer-Policy: no-referrer');
  expect(fs.readFileSync(path.join(ROOT, 'cam/robots.txt'), 'utf8')).toContain('Disallow: /');
  expect(fs.existsSync(path.join(ROOT, 'cam/vorlage-2026-10-28.html'))).toBe(false);
});

test('M10 build/check.mjs: keine harten oder weichen Treffer in cam/', () => {
  let out = '';
  try { out = execFileSync('node', ['build/check.mjs'], { cwd: ROOT, encoding: 'utf8' }); } catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); throw new Error('check.mjs fehlgeschlagen:\n' + out); }
  expect(out).toMatch(/hart: 0, weich: 0/);
  expect(out).not.toMatch(/\bcam\//);
});
