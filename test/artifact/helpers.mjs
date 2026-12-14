/* Hilfen für die Tests des Artifact-Ziels (PLAN-ARTIFACT 9.1). Alles gegen das simulierte window.claude aus fake-claude.mjs, kein Netzwerk.
   Echte Daten nur über die Umgebungsvariable BL_REAL_EXPORT (Pfad zur Exportdatei): sie werden zur Laufzeit gelesen, nie kopiert, und in der
   Ausgabe erscheinen nur Zählungen. */
import fs from 'node:fs';
import { expect } from '@playwright/test';
import { fakeClaudeInit } from './fake-claude.mjs';

export const FIXTURE = JSON.parse(fs.readFileSync(new URL('../fixtures/export-sample.json', import.meta.url), 'utf8'));
export const REAL = !!process.env.BL_REAL_EXPORT;
let realCache = null;
export function realExport() {
  if (!REAL) return null;
  if (!realCache) realCache = JSON.parse(fs.readFileSync(process.env.BL_REAL_EXPORT, 'utf8'));
  return realCache;
}
/** Die Datenbasis des Laufs: echter Export (BL_REAL_EXPORT) oder das synthetische Fixture */
export const seedData = () => realExport() || FIXTURE;
/** Zählung je Collection eines Exports */
export const countsOf = (exp) => Object.fromEntries(Object.entries(exp.collections).map(([k, v]) => [k, Object.keys(v).length]));

export const MOD = { uebersicht: 'ov', ziele: 'zl', koerper: 'pz', abruf: 'hc', training: 'tl', ernaehrung: 'er', supplements: 'sp', blutwerte: 'bw', coach: 'co', fotos: 'fo', einstellungen: 'st', import: 'im', koerpermasse: 'km', eeg: 'eg' };

/**
 * Seite mit simuliertem window.claude öffnen. Fehler (pageerror, console.error ohne Ressourcen-404) landen im zurückgegebenen Feld.
 * opts: seed (Standard: seedData(); null = leere Datenbank), sample, images, tools, mcp (null | {auth, disconnected}), db, downloads, clock (ISO), hash, wait (false = nicht auf BL.ready warten)
 */
export async function openArtifact(page, opts = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  const o = { seed: 'seed' in opts ? opts.seed : seedData(), sample: true, images: false, tools: true, mcp: null, ...opts };
  delete o.clock; delete o.hash; delete o.wait;
  await page.addInitScript(fakeClaudeInit, o);
  if (opts.clock) await page.clock.setFixedTime(new Date(opts.clock));
  await page.goto('/index.html' + (opts.hash || ''));
  await page.waitForFunction(() => window.BL && window.BL.ready);
  if (opts.wait !== false) await page.evaluate(() => BL.ready);
  return errors;
}

/** Schreibvorgänge des simulierten Servers als „op pfad“ */
export const writes = (page) => page.evaluate(() => window.__claudeWrites.map((w) => w.op + ' ' + w.path));
export const writePaths = async (page) => [...new Set((await page.evaluate(() => window.__claudeWrites.map((w) => w.path))))].sort();
export const clearWrites = (page) => page.evaluate(() => { window.__claudeWrites.length = 0; });
export const violations = (page) => page.evaluate(() => window.__claudeViolations);
export const dump = (page, coll) => page.evaluate((c) => (window.__fakeDbDump()[c] || {}), coll);
export const countDb = (page, coll) => page.evaluate((c) => window.__fakeDbCount(c), coll);

/** Zu einer Ansicht wechseln und warten, bis der Host sichtbar ist. sub: Unterseite bzw. Reiter (Einstellungen: kicloud, gesund, premium, daten, profil, darstellung, reset, ueber) */
export async function go(page, token, sub) {
  await page.evaluate(([t, s]) => (s ? BL.nav.go(t, { sub: s }) : BL.nav.go(t)), [token, sub || null]);
  await expect(page.locator('#host-' + MOD[token])).toBeVisible();
  /* D2: die Abschnitte von Heute (Werte, Ziele, Bereiche, Datenstand) sind beim Start zu; die Tests öffnen sie */
  if (token === 'uebersicht') await page.evaluate(() => new Promise((res) => { (function o(n) { const r = BL.nav.root('ov'), d = r && r.getElementById('fold-vals'); if (d) { r.querySelectorAll('details.bl2-fold').forEach((x) => { x.open = true; }); res(); } else if (n < 100) setTimeout(() => o(n + 1), 50); else res(); })(0); }));
}

export const st = (page) => page.locator('#host-st');
export const co = (page) => page.locator('#host-co');
export const hc = (page) => page.locator('#host-hc');

/** Einwilligung für den aktuellen Anbieter ohne Sheet erteilen (für Tests, die das Sheet nicht prüfen) */
export async function grantConsent(page, koerper) {
  await page.evaluate(async (k) => { await BL.guard.consent.accept({ provider: BL.ai.provider(), koerperdaten: !!k }); }, !!koerper);
}
/** Coach öffnen */
export async function openCoach(page) {
  await go(page, 'coach');
  await page.waitForFunction(() => BL.nav.root('co') && BL.nav.root('co').getElementById('chatTitle'));
}
export async function sendText(page, text) {
  await co(page).locator('#inp').fill(text);
  await co(page).locator('#send').click();
}
export async function idle(page) {
  await expect(co(page).locator('#send')).toBeEnabled({ timeout: 15000 });
}
