/* Baseline Cloud und KI-Connector (App-Seite, src/core/92-cloud.js, src/modules/cl, Einstellungen/st).
   Alles gegen einen gemockten Cloud-Server (page.route auf https://cloud.test), synthetische Daten, nie gegen den echten Server.
   Optional: BL_CLOUD_E2E=1 mit `npm --prefix server run dev` (lokal, Dev-Code-Anmeldung), siehe unten. */
import { test, expect } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openApp, getDoc, putDoc, countDocs, grantConsent } from '../helpers/c-helpers.mjs';

const FIX = JSON.parse(fs.readFileSync(new URL('../fixtures/cloud-cache-sample.json', import.meta.url), 'utf8'));
const BASE = 'https://cloud.test';
const sha = (s) => crypto.createHash('sha256').update(s).digest('base64url');

/* ---- erlaubte Paare: aus server/src/tools/variants.ts gelesen (Drift-Test gegen die Tabelle der App) ---- */
function serverSpecs() {
  const src = fs.readFileSync(new URL('../../server/src/tools/variants.ts', import.meta.url), 'utf8');
  const specs = {};
  for (const m of src.matchAll(/^\s{2}(get_\w+):\s*\{\s*variants:\s*\[([^\]]*)\][^}]*\}/gm)) {
    specs[m[1]] = { variants: [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]), koerper: /koerper:\s*true/.test(m[0]) };
  }
  return specs;
}
const SPECS = serverSpecs();
const pairKey = (t, v) => t + '|' + v;
const ALL = Object.entries(SPECS).flatMap(([t, s]) => s.variants.map((v) => pairKey(t, v))).sort();
const NO_BODY = Object.entries(SPECS).filter(([, s]) => !s.koerper).flatMap(([t, s]) => s.variants.map((v) => pairKey(t, v))).sort();
const isKoerper = (tool) => !!(SPECS[tool] && SPECS[tool].koerper);

/* ---- gemockter Cloud-Server (Verhalten laut server/README.md, "Schnittstelle für die App") ---- */
function mockCloud(page, o = {}) {
  const st = { access: null, refresh: null, n: 0, challenge: null, authorize: null, calls: [], proposals: [], email: FIX.user.email, putQueue: [], refreshFail: false, deleted: false, ...o };
  const issue = () => { st.n += 1; st.access = 'AT' + st.n; st.refresh = 'RT' + st.n; return { access_token: st.access, refresh_token: st.refresh, token_type: 'Bearer', expires_in: 3600, scope: 'baseline.sync offline_access' }; };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS', 'access-control-expose-headers': 'Retry-After, WWW-Authenticate', 'cache-control': 'no-store' };
  page.route(BASE + '/**', async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, body, extra) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...(extra || {}) }, body: JSON.stringify(body) });
    const rec = { method: m, path: u.pathname, query: Object.fromEntries(u.searchParams), auth: req.headers()['authorization'] || '', type: req.headers()['content-type'] || '', body: null };
    const raw = req.postData();
    if (raw) { try { rec.body = JSON.parse(raw); } catch { rec.body = Object.fromEntries(new URLSearchParams(raw)); } }
    st.calls.push(rec);
    if (u.pathname === '/oauth/register') return json(201, { client_id: 'cid-test', client_id_issued_at: 1, redirect_uris: rec.body.redirect_uris, token_endpoint_auth_method: 'none' });
    if (u.pathname === '/authorize') {
      const q = rec.query; st.authorize = q; st.challenge = q.code_challenge;
      return route.fulfill({ status: 302, headers: { location: q.redirect_uri + '?code=CODE1&state=' + encodeURIComponent(q.state) + '&iss=' + encodeURIComponent(BASE) } });
    }
    if (u.pathname === '/oauth/token') {
      const b = rec.body || {};
      if (b.grant_type === 'authorization_code') {
        if (b.code !== 'CODE1' || sha(b.code_verifier || '') !== st.challenge) return json(400, { error: 'invalid_grant' });
        return json(200, issue());
      }
      if (b.grant_type === 'refresh_token') {
        if (st.refreshFail || b.refresh_token !== st.refresh || b.client_id !== 'cid-test') return json(400, { error: 'invalid_grant' });
        return json(200, issue());
      }
      return json(400, { error: 'unsupported_grant_type' });
    }
    if (u.pathname.startsWith('/api/')) {
      if (rec.auth !== 'Bearer ' + st.access) return json(401, { error: 'invalid_token' });
      if (m === 'GET' && u.pathname === '/api/state') return json(200, { user: { id: FIX.user.id, email: st.email, created: '2026-01-01T00:00:00.000Z' }, proposals: {} });
      if (m === 'PUT' && u.pathname === '/api/cache') {
        const next = st.putQueue.shift();
        if (next) return json(next.status, next.body, next.headers);
        const body = rec.body || {};
        for (const it of body.items || []) {
          const spec = SPECS[it.tool];
          if (!spec || !spec.variants.includes(it.variant)) return json(400, { error: 'invalid_cache', detail: 'Variante nicht erlaubt: ' + it.tool + ':' + it.variant });
          if (it.data === undefined || it.data === null) return json(400, { error: 'invalid_cache', detail: 'data fehlt' });
        }
        const keep = (body.items || []).filter((it) => body.koerperdaten || !isKoerper(it.tool));
        st.cache = { ...body, items: keep };
        return json(200, { ok: true, stored: keep.length, removed: 0, dropped: (body.items || []).length - keep.length, stand: body.stand, proposals_open: st.proposals.filter((p) => p.status === 'offen').length });
      }
      if (m === 'GET' && u.pathname === '/api/proposals') {
        const want = u.searchParams.get('status') || 'offen';
        return json(200, { proposals: st.proposals.filter((p) => want === 'alle' || p.status === want) });
      }
      const ps = u.pathname.match(/^\/api\/proposals\/([0-9a-z]{8})\/status$/);
      if (m === 'POST' && ps) {
        const p = st.proposals.find((x) => x.id === ps[1]);
        if (!p) return json(404, { error: 'not_found' });
        if (['uebernommen', 'verworfen'].includes(p.status) && p.status !== rec.body.status) return json(409, { error: 'conflict', detail: 'endgueltig' });
        p.status = rec.body.status; p.note = rec.body.note;
        return json(200, { ok: true });
      }
      if (m === 'GET' && u.pathname === '/api/export') return json(200, { format: 'baseline-cloud-export', version: 1, items: [], proposals: st.proposals });
      if (m === 'DELETE' && u.pathname === '/api/account') { st.deleted = true; st.access = null; st.refresh = null; return json(200, { ok: true }); }
      return json(404, { error: 'not_found' });
    }
    return route.fulfill({ status: 404, headers: cors, body: 'nicht gemockt: ' + u.pathname });
  });
  st.puts = () => st.calls.filter((c) => c.method === 'PUT' && c.path === '/api/cache');
  st.statusPosts = () => st.calls.filter((c) => c.method === 'POST' && /\/status$/.test(c.path)).map((c) => ({ id: c.path.split('/')[3], status: c.body.status, note: c.body.note }));
  return st;
}

/** Vorschläge aus der Fixture, mit created = 23:30 UTC vor drei Tagen (Berlin: schon am Folgetag, 0:30 bzw. 1:30 Uhr) */
function fixtureProposals() {
  const d = new Date(); d.setUTCDate(d.getUTCDate() - 3);
  const day = d.toISOString().slice(0, 10);
  const next = new Date(day + 'T12:00:00Z'); next.setUTCDate(next.getUTCDate() + 1);
  return { list: FIX.proposals.map((p) => ({ ...JSON.parse(JSON.stringify(p)), created: day + 'T23:30:00.000Z' })), localDay: next.toISOString().slice(0, 10) };
}

const cl = (page) => page.locator('#host-cl');
const goCloud = (page, sub) => page.evaluate((s) => BL.nav.go('cloud', s ? { sub: s } : undefined), sub || null);
async function setup(page, o = {}) {
  const errors = await openApp(page);
  const mock = mockCloud(page, o.mock || {});
  await page.evaluate(async (u) => { await BL.cloud.setBaseUrl(u); }, BASE);
  return { errors, mock };
}
/** Opt-in und Anmeldung über die Oberfläche (Web: Weiterleitung über /authorize und zurück) */
async function loginViaUi(page, { koerper = false } = {}) {
  await goCloud(page);
  await cl(page).locator('[data-act="setup"]').click();
  const sheet = cl(page).locator('.sheet');
  await expect(sheet).toBeVisible();
  await sheet.locator('#clConsent').check();
  if (koerper) await sheet.locator('#clKoerperOpt').check();
  await sheet.locator('[data-act="optGo"]').click();
  await page.waitForFunction(() => window.BL && BL.cloud && BL.cloud.state().loggedIn, null, { timeout: 20000 });
}
/** schneller Weg für Tests, die die Anmeldung nicht prüfen: Einwilligung + Token direkt setzen */
async function loginDirect(page, mock, { koerper = false } = {}) {
  mock.access = 'AT0'; mock.refresh = 'RT0'; mock.n = 0;
  await page.evaluate(async ({ koerper, email }) => {
    await BL.cloud.optIn({ koerperdaten: koerper });
    await BL.secure.set('bl.cloud.access', 'AT0'); await BL.secure.set('bl.cloud.refresh', 'RT0');
    await BL.secure.set('bl.cloud.client', JSON.stringify({ id: 'cid-test', base: 'https://cloud.test', redirect: location.origin + location.pathname, t: Date.now() }));
    /* jüngster erfolgreicher Sync: verhindert den Sync beim Start (3 s nach dem Laden), der die Zählungen der Tests stören würde */
    const s = await BL.store(''); await s.doc('config/cloud').update({ lastSync: { t: Date.now(), ok: true, items: 18, error: '' }, user: { email } });
  }, { koerper, email: FIX.user.email });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.cloud && BL.cloud.state().loggedIn && BL.cloud.state().loaded);
}

test.describe('Baseline Cloud: Verfügbarkeit und Einwilligung', () => {
  test('ohne Server-Adresse ist der Bereich verborgen; mit Adresse erscheint die Zeile in Profil & Mehr mit der Statuszeile', async ({ page }) => {
    const errors = await openApp(page);
    expect(await page.evaluate(() => BL.cloud.available())).toBe(false);
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(page.locator('#host-pr [data-ext="cloud"]')).toHaveCount(0);
    await goCloud(page);
    await expect(cl(page).locator('#clStatus')).toContainText('nicht eingerichtet');
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'kicloud' }));
    await expect(page.locator('#host-st #cloudSec')).toBeHidden();

    await page.evaluate((u) => BL.cloud.setBaseUrl(u), BASE);
    await page.evaluate(() => BL.nav.go('profil'));
    const row = page.locator('#host-pr [data-ext="cloud"]');
    await expect(row).toContainText('Cloud & KI-Connector');
    await expect(row).toContainText('Aus. Nichts verlässt dein Gerät.');
    await row.locator('button').click();
    await expect(cl(page).locator('[data-act="setup"]')).toBeVisible();
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'kicloud' }));
    await expect(page.locator('#host-st #cloudSec')).toBeVisible();
    await expect(page.locator('#host-st #cloudSec')).toContainText('Baseline Cloud & KI-Connector');
    await expect(page.locator('#host-st #clOpen')).toHaveText('Einrichten');
    expect(errors).toEqual([]);
  });

  test('Nebenprofil: Cloud ist aus (Bereich und Zeile verborgen)', async ({ page }) => {
    const { errors } = await setup(page);
    expect(await page.evaluate(() => BL.cloud.available())).toBe(true);
    await page.evaluate(() => { BL.profiles.isMain = () => false; BL.emit('ext:profil:rows', null); });
    expect(await page.evaluate(() => BL.cloud.available())).toBe(false);
    await page.evaluate(() => BL.nav.go('profil'));
    await expect(page.locator('#host-pr [data-ext="cloud"]')).toHaveCount(0);
    const r = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r.ok).toBe(false);
    expect(errors).toEqual([]);
  });

  test('Einwilligungs-Sheet: Wortlaut, Pflicht-Kontrollkästchen, Körperwerte nur mit KI-Einwilligung, Abbrechen speichert nichts und sendet nichts', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await goCloud(page);
    await cl(page).locator('[data-act="setup"]').click();
    const sheet = cl(page).locator('.sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('h2').first()).toHaveText('Baseline Cloud einrichten');
    for (const t of ['Fertige Zusammenfassungen, keine Rohdaten:', 'Keine Ende-zu-Ende-Verschlüsselung', 'Im Hintergrund läuft nichts.', 'https://cloud.test/account/delete', 'nichts wird ohne deine Bestätigung in der App übernommen', 'Cloudflare, Inc.']) {
      await expect(sheet).toContainText(t);
    }
    await expect(sheet.locator('[data-act="optGo"]')).toBeDisabled();
    await expect(sheet.locator('#clKoerperOpt')).toBeDisabled();
    await sheet.locator('#clConsent').check();
    await expect(sheet.locator('[data-act="optGo"]')).toBeEnabled();
    await expect(sheet.locator('[data-act="optGo"]')).toHaveText('Einschalten und anmelden');
    await sheet.locator('[data-act="optCancel"]').click();
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => BL.cloud.state().enabled)).toBe(false);
    const doc = await getDoc(page, 'config/cloud');
    expect(!doc || doc.enabled !== true).toBe(true);
    expect(mock.calls).toEqual([]);

    /* mit KI-Einwilligung (Körperdaten) ist das Kontrollkästchen aktiv */
    await grantConsent(page, true);
    await cl(page).locator('[data-act="setup"]').click();
    await expect(cl(page).locator('.sheet #clKoerperOpt')).toBeEnabled();
    expect(errors).toEqual([]);
  });
});

test.describe('Baseline Cloud: Anmeldung und Sync', () => {
  test('Opt-in, OAuth (PKCE S256, Ressource /api, Rückkehr), erster Sync mit genau den erlaubten Paaren; Tokens nur im sicheren Speicher', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await loginViaUi(page);
    await expect.poll(() => mock.puts().length).toBeGreaterThan(0);

    const reg = mock.calls.find((c) => c.path === '/oauth/register').body;
    expect(reg.redirect_uris).toEqual([await page.evaluate(() => location.origin + location.pathname)]);
    expect(reg.token_endpoint_auth_method).toBe('none');
    expect(reg.grant_types).toEqual(expect.arrayContaining(['authorization_code', 'refresh_token']));
    const a = mock.authorize;
    expect(a.response_type).toBe('code');
    expect(a.client_id).toBe('cid-test');
    expect(a.code_challenge_method).toBe('S256');
    expect(a.scope).toBe('baseline.sync offline_access');
    expect(a.resource).toBe(BASE + '/api');
    expect(a.state.length).toBeGreaterThan(20);
    const tok = mock.calls.find((c) => c.path === '/oauth/token' && c.body.grant_type === 'authorization_code').body;
    expect(tok.client_id).toBe('cid-test');
    expect(tok.resource).toBe(BASE + '/api');
    expect(sha(tok.code_verifier)).toBe(a.code_challenge);
    expect(tok.code_verifier.length).toBeGreaterThanOrEqual(43);
    expect(tok.redirect_uri).toBe(a.redirect_uri);

    /* Adresszeile ohne code und state, Bereich "Cloud" geöffnet, Status mit E-Mail */
    expect(page.url()).not.toMatch(/code=|state=/);
    await expect(cl(page).locator('#clStatus')).toContainText('Eingerichtet, angemeldet als ' + FIX.user.email + '. Letzter Sync:');
    await expect(cl(page).locator('[data-act="sync"]')).toBeVisible();

    /* PUT /api/cache: Form des Körpers, Bearer, nur erlaubte Paare, keine Körperwerte ohne Freigabe */
    const put = mock.puts()[0];
    expect(put.auth).toBe('Bearer ' + mock.access);
    expect(put.type).toContain('application/json');
    expect(Date.parse(put.body.stand)).toBeGreaterThan(0);
    expect(put.body.koerperdaten).toBe(false);
    expect(typeof put.body.app.version).toBe('string');
    const pairs = put.body.items.map((i) => pairKey(i.tool, i.variant)).sort();
    expect(pairs).toEqual(NO_BODY);
    for (const it of put.body.items) {
      expect(it.hash).toMatch(/^[A-Za-z0-9+/_=-]{8,128}$/);
      expect(it.data).toBeDefined();
      expect(JSON.stringify(it.data).length).toBeLessThanOrEqual(24 * 1024);
    }
    /* kein Werkzeug darf beim Bauen scheitern (get_bio_age meldet ohne Geburtsdatum selbst „nicht gesetzt“) */
    expect(put.body.items.filter((i) => i.data && i.data.fehler && i.tool !== 'get_bio_age').map((i) => i.tool + ':' + i.data.fehler)).toEqual([]);
    expect(JSON.stringify(put.body).length).toBeLessThan(512 * 1024);
    expect(JSON.stringify(put.body)).not.toMatch(/sk-ant|apikey|"consent"/i);

    /* Tokens und Client nur im sicheren Speicher, nie in der Datenbank */
    const sec = await page.evaluate(async () => ({ a: await BL.secure.get('bl.cloud.access'), r: await BL.secure.get('bl.cloud.refresh'), c: await BL.secure.get('bl.cloud.client') }));
    expect(sec.a).toBe(mock.access); expect(sec.r).toBe(mock.refresh); expect(sec.c).toContain('cid-test');
    const cfg = JSON.stringify(await getDoc(page, 'config/cloud'));
    expect(cfg).not.toContain(mock.access); expect(cfg).not.toContain(mock.refresh); expect(cfg).not.toContain('cid-test');
    const doc = await getDoc(page, 'config/cloud');
    expect(doc.enabled).toBe(true);
    expect(doc.consent.version).toBe(1); expect(doc.consent.koerperdaten).toBe(false);
    expect(doc.user.email).toBe(FIX.user.email);
    expect(doc.lastSync.ok).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Drift: die Paare der App sind genau die Paare in server/src/tools/variants.ts (32, davon 13 mit Körperwerten)', async ({ page }) => {
    await setup(page);
    const all = (await page.evaluate(() => BL.cloud.pairs(true))).map((p) => pairKey(p[0], p[1])).sort();
    const noBody = (await page.evaluate(() => BL.cloud.pairs(false))).map((p) => pairKey(p[0], p[1])).sort();
    expect(all).toEqual(ALL);
    expect(noBody).toEqual(NO_BODY);
    expect(ALL.length).toBe(32);
    expect(ALL.length - NO_BODY.length).toBe(13);
  });

  test('Cache: Körperwerte nur, wenn Cloud-Schalter UND Körperdaten-Schalter der KI-Einwilligung an sind', async ({ page }) => {
    await setup(page);
    const tools = (c) => c.items.map((i) => pairKey(i.tool, i.variant)).sort();
    const run = async (ki, cloudBody) => page.evaluate(async ({ ki, cloudBody }) => {
      await BL.guard.consent.accept({ provider: BL.ai.provider(), koerperdaten: ki });
      await BL.guard.consent.setKoerperdaten(ki); await BL.guard.consent.load();
      await BL.cloud.optIn({ koerperdaten: cloudBody });
      if (cloudBody) await BL.cloud.setKoerperdaten(true).catch(() => {});
      const c = await BL.cloud.buildCache();
      return { koerperdaten: c.koerperdaten, items: c.items.map((i) => i.tool + '|' + i.variant).sort(), n: c.items.length };
    }, { ki, cloudBody });
    const both = await run(true, true);
    expect(both.koerperdaten).toBe(true); expect(both.items).toEqual(ALL);
    const kiOnly = await run(true, false);
    expect(kiOnly.koerperdaten).toBe(false); expect(kiOnly.items).toEqual(NO_BODY);
    const cloudOnly = await run(false, true);
    expect(cloudOnly.koerperdaten).toBe(false); expect(cloudOnly.items).toEqual(NO_BODY);
    const none = await run(false, false);
    expect(none.koerperdaten).toBe(false); expect(none.items).toEqual(NO_BODY);
    void tools;
  });

  test('Mit beiden Schaltern enthält der Sync Körperwerte (13 Paare mehr), Abschalten des Schalters entfernt sie wieder', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await grantConsent(page, true);
    await loginDirect(page, mock, { koerper: true });
    await page.evaluate(() => BL.wellbeing.save({ werte: { energie: 4 } }));
    const r = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r.ok).toBe(true);
    let put = mock.puts().at(-1).body;
    expect(put.koerperdaten).toBe(true);
    expect(put.items.map((i) => pairKey(i.tool, i.variant)).sort()).toEqual(ALL);
    expect(JSON.stringify(put.items.find((i) => i.tool === 'get_wellbeing' && i.variant === 'days=14').data)).toContain('4');

    /* Schalter in der Oberfläche ausschalten -> sofortiger Sync ohne Körperwerte */
    await goCloud(page);
    await expect(cl(page).locator('#clKoerper')).toBeChecked();
    const before = mock.puts().length;
    await cl(page).locator('#clKoerper').uncheck();
    await expect.poll(() => mock.puts().length).toBeGreaterThan(before);
    put = mock.puts().at(-1).body;
    expect(put.koerperdaten).toBe(false);
    expect(put.items.map((i) => pairKey(i.tool, i.variant)).sort()).toEqual(NO_BODY);
    await expect(cl(page).locator('#clKoerperMsg')).toContainText('Körperwerte werden nicht hochgeladen');
    expect(errors).toEqual([]);
  });

  test('Der Körperwerte-Schalter ist gesperrt, solange die KI-Einwilligung keine Körperdaten erlaubt', async ({ page }) => {
    const { mock } = await setup(page);
    await loginDirect(page, mock, { koerper: false });
    await goCloud(page);
    await expect(cl(page).locator('#clKoerper')).toBeDisabled();
    await expect(cl(page).locator('#clCloud')).toContainText('Körperdaten-Schalter der KI-Einwilligung ist aus');
  });

  test('Sync: Mutex (gleichzeitige Aufrufe teilen einen Lauf) und Entprellen nach Änderungen', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await loginDirect(page, mock);
    await page.waitForTimeout(300);
    const before = mock.puts().length;
    const rs = await page.evaluate(() => Promise.all([BL.cloud.sync({ force: true }), BL.cloud.sync({ force: true }), BL.cloud.sync({ force: true })]).then((a) => a.map((r) => r.ok)));
    expect(rs).toEqual([true, true, true]);
    expect(mock.puts().length - before).toBe(1);

    /* Entprellen: viele Änderungen, ein Lauf */
    await page.waitForTimeout(2300);   /* der Nachlauf des Mutex (2 s) ist durch */
    const b2 = mock.puts().length;
    await page.evaluate(() => { BL.cloud.setDebounce(250); for (let i = 0; i < 6; i++) BL.emit('snapshot', {}); });
    await page.waitForTimeout(150);
    expect(mock.puts().length).toBe(b2);
    await expect.poll(() => mock.puts().length).toBe(b2 + 1);
    await page.waitForTimeout(500);
    expect(mock.puts().length).toBe(b2 + 1);
    expect(errors).toEqual([]);
  });

  test('401: Token wird erneuert (Refresh-Token rotiert), die Anfrage wiederholt; ungültiger Refresh-Token verlangt neue Anmeldung', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await loginDirect(page, mock);
    await page.waitForTimeout(300);
    mock.putQueue.push({ status: 401, body: { error: 'invalid_token' } });
    const n0 = mock.calls.length;
    const r = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r.ok).toBe(true);
    const seq = mock.calls.slice(n0).filter((c) => c.path === '/api/cache' || c.path === '/oauth/token').map((c) => c.method + ' ' + c.path + (c.body && c.body.grant_type ? ' ' + c.body.grant_type : ''));
    expect(seq).toEqual(['PUT /api/cache', 'POST /oauth/token refresh_token', 'PUT /api/cache']);
    const rt = mock.calls.slice(n0).find((c) => c.path === '/oauth/token').body;
    expect(rt.refresh_token).toBe('RT0'); expect(rt.client_id).toBe('cid-test');
    expect(mock.puts().at(-1).auth).toBe('Bearer ' + mock.access);
    expect(mock.access).toBe('AT1');
    const sec = await page.evaluate(async () => ({ a: await BL.secure.get('bl.cloud.access'), r: await BL.secure.get('bl.cloud.refresh') }));
    expect(sec).toEqual({ a: 'AT1', r: 'RT1' });

    /* zweite Erneuerung nutzt das rotierte Token */
    mock.putQueue.push({ status: 401, body: { error: 'invalid_token' } });
    const r2 = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r2.ok).toBe(true);
    expect(mock.calls.filter((c) => c.path === '/oauth/token').at(-1).body.refresh_token).toBe('RT1');

    /* Refresh-Token ungültig -> abgemeldet, Statuszeile verlangt Anmeldung */
    mock.refreshFail = true;
    mock.putQueue.push({ status: 401, body: { error: 'invalid_token' } });
    const r3 = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r3.ok).toBe(false);
    expect(await page.evaluate(() => BL.cloud.state().loggedIn)).toBe(false);
    await goCloud(page);
    await expect(cl(page).locator('#clStatus')).toContainText('Anmeldung nötig. Tippe auf Anmelden.');
    await expect(cl(page).locator('[data-act="login"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Älterer Server: Paare, die er nicht kennt (400 Variante nicht erlaubt), werden weggelassen und der Sync wird wiederholt', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await grantConsent(page, true);
    await loginDirect(page, mock, { koerper: true });
    await page.waitForTimeout(300);
    const n0 = mock.puts().length;
    mock.putQueue.push({ status: 400, body: { error: 'invalid_cache', detail: 'Variante nicht erlaubt: get_measurements:art=kz' } });
    mock.putQueue.push({ status: 400, body: { error: 'invalid_cache', detail: 'Variante nicht erlaubt: get_measurements:art=taille' } });
    const r = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r.ok).toBe(true);
    expect(r.error).toBeUndefined();
    const puts = mock.puts().slice(n0);
    expect(puts).toHaveLength(3);
    const keys = (b) => b.items.map((i) => pairKey(i.tool, i.variant));
    expect(keys(puts[0].body)).toContain('get_measurements|art=kz');
    expect(keys(puts[1].body)).not.toContain('get_measurements|art=kz');
    expect(keys(puts[1].body)).toContain('get_measurements|art=taille');
    expect(keys(puts[2].body)).not.toContain('get_measurements|art=taille');
    expect(keys(puts[2].body)).toHaveLength(ALL.length - 2);
    expect(keys(puts[2].body)).toContain('get_measurements|art=blutdruck');
    /* der nächste Sync lässt die unbekannten Paare gleich weg */
    const r2 = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r2.ok).toBe(true);
    expect(keys(mock.puts().at(-1).body)).toHaveLength(ALL.length - 2);
    expect(mock.puts()).toHaveLength(n0 + 4);
    expect(errors).toEqual([]);
  });

  test('Cache: get_measurements blutdruck ist vollständig (format 2, nicht gekürzt); koerperzusammensetzung und taille sind im Cache', async ({ page }) => {
    await setup(page);
    await grantConsent(page, true);
    const out = await page.evaluate(async () => {
      const day = (i) => { const d = new Date(); d.setDate(d.getDate() - i); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
      const bp = {};
      for (let i = 0; i < 90; i++) for (let k = 0; k < 3; k++) { const id = day(i) + 'T0' + (7 + k * 4).toString().padStart(2, '0') + '1' + k + '00'; bp[id] = { id, datum: day(i), zeit: (7 + k * 4).toString().padStart(2, '0') + ':1' + k, t: Date.now() - i * 864e5, sys: 120 + k, dia: 80, puls: 60, quelle: 'health-connect' }; }
      await BL.storeAdmin.bulkSet('hc_blutdruck', bp);
      await BL.storeAdmin.bulkSet('koerper_messungen', { a: { id: 'a', datum: day(3), taille_cm: 88, fett_pct: 18 } });
      await BL.guard.consent.accept({ provider: BL.ai.provider(), koerperdaten: true });
      await BL.guard.consent.setKoerperdaten(true); await BL.guard.consent.load();
      await BL.cloud.optIn({ koerperdaten: true });
      await BL.cloud.setKoerperdaten(true).catch(() => {});
      const c = await BL.cloud.buildCache();
      const get = (v) => c.items.find((i) => i.tool === 'get_measurements' && i.variant === v);
      return { bp: get('art=blutdruck'), kz: get('art=kz'), taille: get('art=taille'), len: JSON.stringify(get('art=blutdruck').data).length };
    });
    expect(out.bp.data.gekuerzt).toBeUndefined();
    expect(out.bp.data).toMatchObject({ format: 2, anzahl: 270, gezeigt: 270 });
    expect(out.len).toBeLessThanOrEqual(20000);
    expect(out.bp.data.werte[0]).toHaveLength(5);
    expect(out.taille.data.werte[0]).toMatchObject({ taille_cm: 88 });
    expect(out.kz.data.anzahl).toBe(1);
  });

  test('Fehlermeldungen: 400 invalid_cache, 429 mit Wartezeit, Netzfehler werden verständlich angezeigt und im Status gemerkt', async ({ page }) => {
    const { mock } = await setup(page);
    await loginDirect(page, mock);
    await page.waitForTimeout(300);
    mock.putQueue.push({ status: 400, body: { error: 'invalid_cache', detail: 'Variante nicht erlaubt: get_x:y' } });
    let r = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r.ok).toBe(false);
    expect(r.error).toContain('Variante nicht erlaubt: get_x:y');
    expect(r.error).toContain('Server');
    mock.putQueue.push({ status: 429, body: { error: 'rate_limited' }, headers: { 'retry-after': '120' } });
    r = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r.error).toContain('Zu viele Anfragen');
    expect(r.error).toContain('2 Minuten');
    await goCloud(page);
    await expect(cl(page).locator('#clStatus')).toContainText('Sync fehlgeschlagen: Zu viele Anfragen');
    /* Netzfehler */
    await page.route(BASE + '/api/cache', (route) => route.abort('failed'));
    r = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r.ok).toBe(false);
    expect(r.error).toContain('Keine Verbindung');
  });
});

test.describe('Baseline Cloud: Vorschläge aus der Cloud', () => {
  test('set_config und log_wellbeing aus der Cloud: Karten mit Herkunft, Datum aus created in Gerätezeit, Übernehmen führt aus und meldet den Status; Verwerfen meldet verworfen; unbekanntes Werkzeug wird ignoriert', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await loginDirect(page, mock);
    await page.waitForTimeout(300);
    const { list, localDay } = fixtureProposals();
    mock.proposals = list;
    const r = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r.ok).toBe(true);
    expect(r.proposalsNew).toBe(3);

    const idCfg = 'cl-a1b2c3d4', idWb = 'cl-e5f6a7b8', idNote = 'cl-c9d0e1f2';
    const dCfg = await getDoc(page, 'coach_vorschlaege/' + idCfg), dWb = await getDoc(page, 'coach_vorschlaege/' + idWb);
    expect(dCfg).toMatchObject({ tool: 'set_config', status: 'offen', herkunft: 'cloud', quelle: 'Claude', cloud_id: 'a1b2c3d4' });
    expect(dWb).toMatchObject({ tool: 'log_wellbeing', status: 'offen', herkunft: 'cloud', quelle: 'ChatGPT', cloud_id: 'e5f6a7b8' });
    expect(dWb.input.datum).toBe(localDay);   /* created 23:30 UTC = nächster Tag in Berlin */
    expect(dWb.input.werte).toEqual({ energie: 4, stress: 2 });
    expect((await getDoc(page, 'coach_vorschlaege/' + idNote)).input.datum).toBe(localDay);
    expect(await getDoc(page, 'coach_vorschlaege/cl-a3b4c5d6')).toBeNull();   /* get_profile ist kein Vorschlagswerkzeug */
    expect(mock.statusPosts().filter((p) => p.status === 'abgeholt').map((p) => p.id).sort()).toEqual(['a1b2c3d4', 'c9d0e1f2', 'e5f6a7b8']);

    /* Karten im Bereich Cloud */
    await goCloud(page);
    const cards = cl(page).locator('.cl-prop[data-prop]');
    await expect(cards).toHaveCount(3);
    await expect(cl(page).locator('.cl-prop[data-prop="' + idCfg + '"]')).toContainText('Von Claude');
    await expect(cl(page).locator('.cl-prop[data-prop="' + idWb + '"]')).toContainText('Von ChatGPT');
    await expect(cl(page).locator('.cl-prop[data-prop="' + idCfg + '"]')).toContainText('Mein Training');

    /* Übernehmen: set_config wirkt, Status wird gemeldet */
    await cl(page).locator('.cl-prop[data-prop="' + idCfg + '"] [data-act="apply"]').click();
    await expect.poll(() => page.evaluate(() => BL.config.get().modules.training.label)).toBe('Mein Training');
    /* Status wird nach der Wirkung geschrieben (eigener Speichervorgang): darauf warten statt sofort lesen (Test-Race, sporadisch rot) */
    await expect.poll(async () => (await getDoc(page, 'coach_vorschlaege/' + idCfg)).status).toBe('uebernommen');
    /* Übernehmen: log_wellbeing schreibt befinden/<Tag> */
    await cl(page).locator('.cl-prop[data-prop="' + idWb + '"] [data-act="apply"]').click();
    await expect.poll(async () => (await getDoc(page, 'befinden/' + localDay)) !== null).toBe(true);
    const wb = await getDoc(page, 'befinden/' + localDay);
    expect(JSON.stringify(wb)).toContain('Vorschlag aus der Cloud (Test)');
    expect((await getDoc(page, 'coach_vorschlaege/' + idWb)).status).toBe('uebernommen');
    /* Verwerfen */
    await cl(page).locator('.cl-prop[data-prop="' + idNote + '"] [data-act="discard"]').click();
    await expect.poll(async () => (await getDoc(page, 'coach_vorschlaege/' + idNote)).status).toBe('verworfen');

    await expect.poll(() => mock.statusPosts().filter((p) => p.status !== 'abgeholt').length).toBe(3);
    const posts = mock.statusPosts().filter((p) => p.status !== 'abgeholt');
    expect(posts).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'a1b2c3d4', status: 'uebernommen' }), expect.objectContaining({ id: 'e5f6a7b8', status: 'uebernommen' }), expect.objectContaining({ id: 'c9d0e1f2', status: 'verworfen' })]));
    expect(mock.proposals.find((p) => p.id === 'a1b2c3d4').status).toBe('uebernommen');
    await expect(cl(page).locator('.cl-prop[data-prop]')).toHaveCount(0);
    await expect(cl(page).locator('#clProps')).toContainText('Zuletzt erledigt');
    /* ein zweiter Sync legt keine Doppelkarten an */
    const r2 = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r2.proposalsNew).toBe(0);
    expect(await countDocs(page, 'coach_vorschlaege')).toBe(3);
    expect(errors).toEqual([]);
  });

  test('set_config aus der Cloud kann die KI-Einstellungen nicht verändern (patch.ai wird verworfen)', async ({ page }) => {
    const { mock } = await setup(page);
    await loginDirect(page, mock);
    await page.waitForTimeout(300);
    mock.proposals = [{ id: 'f1f1f1f1', tool: 'set_config', source: 'Claude', status: 'offen', created: new Date().toISOString(), input: { patch: { ai: { provider: 'openai', baseUrl: 'https://evil.test' }, labels: { brand: 'Testname' } } } }];
    await page.evaluate(() => BL.cloud.sync({ force: true }));
    const d = await getDoc(page, 'coach_vorschlaege/cl-f1f1f1f1');
    expect(d.input.patch.ai).toBeUndefined();
    expect(d.input.patch.labels.brand).toBe('Testname');
  });
});

test.describe('Claude und ChatGPT: Links und Anleitung', () => {
  test('Claude: Adresse mit /mcp, drei Schritte, Link zu den Connector-Einstellungen, Link öffnet einen Chat mit der Frage (änderbar)', async ({ page }) => {
    const { errors } = await setup(page);
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
    await goCloud(page, 'claude');
    const p = cl(page).locator('#clClaude');
    await expect(p).toBeVisible();
    await expect(p.locator('#clA-claude')).toHaveValue(BASE + '/mcp');
    await expect(p.locator('ol.cl-steps li')).toHaveCount(3);
    await expect(p.locator('ol.cl-steps')).toContainText('Mit Claude verbinden');
    await expect(p).toContainText('Der Knopf füllt Name und Adresse in Claude vor. Du bestätigst dort selbst.');
    await expect(p).toContainText('Klappt das nicht: Connector-Seite öffnen, „Add custom connector“ wählen, Name „Baseline“ und die Adresse oben eintragen.');
    await expect(p).toContainText('Melde dich zuerst unter „Cloud“ an.');   /* ohne Anmeldung kein Knopf (C1) */
    await expect(p).toContainText('Im kostenlosen Tarif ist ein eigener Connector möglich.');

    await p.locator('[data-act="link"]').first().click();
    await p.locator('[data-act="chat"]').click();
    const prompt1 = 'Nutze meinen Baseline-Connector und fasse meine letzte Trainingswoche zusammen.';
    expect(await page.evaluate(() => window.__opened)).toEqual(['https://claude.ai/customize/connectors', 'https://claude.ai/new?q=' + encodeURIComponent(prompt1)]);

    /* Vorschlags-Chip ersetzt die Frage, eigener Text wird übernommen */
    await p.locator('.chip[data-i="2"]').click();
    await expect(p.locator('#clQ-claude')).toHaveValue(/Blutwerte/);
    await p.locator('#clQ-claude').fill('Was fällt in meinem Schlaf auf & warum?');
    await p.locator('[data-act="chat"]').click();
    expect((await page.evaluate(() => window.__opened)).at(-1)).toBe('https://claude.ai/new?q=' + encodeURIComponent('Was fällt in meinem Schlaf auf & warum?'));
    expect((await page.evaluate(() => window.__opened)).at(-1)).toContain('%26');
    expect(errors).toEqual([]);
  });

  test('ChatGPT: fünf Schritte, Link zur Einrichtung, Chat-Link mit @Baseline-Frage', async ({ page }) => {
    const { errors } = await setup(page);
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
    await goCloud(page, 'chatgpt');
    const p = cl(page).locator('#clChatgpt');
    await expect(p).toBeVisible();
    await expect(p.locator('#clA-chatgpt')).toHaveValue(BASE + '/mcp');
    await expect(p.locator('ol.cl-steps li')).toHaveCount(5);
    await expect(p.locator('ol.cl-steps')).toContainText('Developer mode');
    await expect(p).toContainText('Der kostenlose Tarif unterstützt benutzerdefinierte Connectoren nicht.');
    await p.locator('[data-act="link"]').first().click();
    await p.locator('[data-act="chat"]').click();
    expect(await page.evaluate(() => window.__opened)).toEqual(['https://chatgpt.com/plugins', 'https://chatgpt.com/?q=' + encodeURIComponent('@Baseline fasse meine letzte Trainingswoche zusammen')]);
    expect(errors).toEqual([]);
  });

  test('Adresse kopieren; die Anleitung ist auch ohne Anmeldung sichtbar', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await setup(page);
    await goCloud(page, 'claude');
    await cl(page).locator('#clClaude [data-act="copy"]').click();
    await expect(cl(page).locator('#clCopy-claude')).toContainText('Kopiert.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(BASE + '/mcp');
  });

  test('Fire-and-forget: Der Chat-Link löst bei angemeldeter Cloud nebenbei einen Sync aus', async ({ page }) => {
    const { mock } = await setup(page);
    await loginDirect(page, mock);
    await page.waitForTimeout(300);
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
    await goCloud(page, 'claude');
    const n = mock.puts().length;
    await cl(page).locator('#clClaude [data-act="chat"]').click();
    expect((await page.evaluate(() => window.__opened)).length).toBe(1);
    await expect.poll(() => mock.puts().length).toBe(n + 1);
  });
});

test.describe('Claude-Übergabe mit Cloud-Verbindung (BL.handoff)', () => {
  const stubOpen = (page) => page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
  const q = (u) => decodeURIComponent(u.split('?q=')[1] || '');

  test('Connector und Cloud sind kostenlos: optIn ohne Premium-Sperre, keine Premium-Einträge', async ({ page }) => {
    await setup(page);
    const r = await page.evaluate(async () => ({ cs: BL.premium.FEATURES.cloud_sync, kc: BL.premium.FEATURES.ki_connector, opt: await BL.cloud.optIn({ koerperdaten: false }) }));
    expect(r.cs).toBeUndefined();
    expect(r.kc).toBeUndefined();
    expect(r.opt).toEqual({ ok: true });
  });

  test('verbunden: der Coach öffnet Claude mit kurzer Frage zum Connector, stößt einen Sync an; in der Zwischenablage liegt nur der kurze Auftrag (Rückfall, falls die Claude-App den Linktext nicht übernimmt)', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const { mock } = await setup(page);
    await loginDirect(page, mock);
    await page.waitForTimeout(300);
    await stubOpen(page);
    await page.evaluate(() => navigator.clipboard.writeText('VORHER'));
    await page.evaluate(() => BL.nav.go('coach'));
    await page.waitForFunction(() => BL.nav.root('co') && BL.nav.root('co').getElementById('unavailBtn'));
    const co = page.locator('#host-co');
    await expect(co.locator('#unavailT')).toContainText('Baseline-Connector');
    await expect(co.locator('#unavailConnect')).toBeHidden();
    await expect(co.locator('#unavailShare')).toBeHidden();
    await co.locator('#inp').fill('Wie war meine Trainingswoche?');
    const n = mock.puts().length;
    await co.locator('#unavailBtn').click();
    await expect(co.locator('.sheet')).toHaveCount(0);   // kein Infoblatt, es geht keine Zusammenfassung mit
    const o = await page.evaluate(() => window.__opened);
    expect(o).toHaveLength(1);
    expect(o[0].startsWith('https://claude.ai/new?q=')).toBe(true);
    expect(q(o[0])).toContain('Baseline-Connector');
    expect(q(o[0])).toContain('Wie war meine Trainingswoche?');
    expect(q(o[0])).not.toContain('# Baseline');
    await expect.poll(() => mock.puts().length).toBe(n + 1);
    const cb = await page.evaluate(() => navigator.clipboard.readText());
    expect(cb).toBe(q(o[0]));   // genau der Linktext, keine Datenzusammenfassung
    expect(cb).not.toContain('# Baseline');
  });

  test('verbunden: importLaunch nennt propose_import und die Art; das Blatt „Claude mit Baseline verbinden“ erscheint dann nicht', async ({ page }) => {
    const { mock } = await setup(page);
    await loginDirect(page, mock);
    await page.waitForTimeout(300);
    await stubOpen(page);
    const r = await page.evaluate(async () => ({ launch: BL.handoff.importLaunch('werte'), via: await BL.handoff.importOrCoach('einkaeufe', () => { window.__ran = true; }, BL.nav.root('co')), mode: await BL.handoff.mode() }));
    expect(r.launch).toMatchObject({ ok: true, mode: 'connector' });
    expect(r.via).toMatchObject({ ok: true, mode: 'connector' });
    expect(r.mode).toBe('connector');
    const o = await page.evaluate(() => window.__opened);
    expect(o).toHaveLength(2);
    expect(q(o[0])).toContain('propose_import');
    expect(q(o[0])).toContain('kind "werte"');
    expect(q(o[0])).toContain('meinen Blutbefund');
    expect(q(o[1])).toContain('kind "einkaeufe"');
    expect(await page.evaluate(() => window.__ran)).toBeUndefined();
    await expect(page.locator('#host-co .sheet')).toHaveCount(0);
  });

  test('Importvorschlag aus der Cloud: „Im Coach prüfen und bearbeiten“ öffnet die Karte im Coach; Übernehmen meldet den Status an den Server', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await loginDirect(page, mock);
    await page.waitForTimeout(300);
    mock.proposals = [{ id: 'ab12cd34', tool: 'propose_import', source: 'Claude', status: 'offen', created: new Date().toISOString(),
      input: { kind: 'einkaeufe', rows: [{ datum: '2026-10-01', shop: 'Testmarkt', artikel: 'Haferflocken', menge: 1, einheit: 'Stk', gesamtpreis: 2.5 }] } }];
    const r = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r.proposalsNew).toBe(1);
    await goCloud(page);
    const card = cl(page).locator('.cl-prop[data-prop="cl-ab12cd34"]');
    await expect(card).toBeVisible();
    await card.locator('[data-act="imcoach"]').click();
    await page.waitForFunction(() => BL.nav.current() === 'coach');
    const holder = page.locator('#host-co [data-pholder="cl-ab12cd34"] .prop');
    await expect(holder).toBeVisible();
    await expect(holder).toContainText('Import: Einkäufe');   /* 2.37.0 (C-3): Zähler im Titel nur bei mehr als einer Zeile */
    await holder.locator('[data-act="apply"]').click();
    await expect.poll(() => mock.statusPosts().filter((p) => p.id === 'ab12cd34').map((p) => p.status)).toContain('uebernommen');
    expect(errors).toEqual([]);
  });
});

test.describe('Ohne Cloud, Serverdaten, Löschen', () => {
  test('Zusammenfassung als Markdown und JSON ohne Server: Datei wird erzeugt, nichts geht ins Netz', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await page.evaluate(() => BL.wellbeing.save({ werte: { energie: 3 } }));
    const ex = await page.evaluate(() => BL.cloud.exportForAI().then((e) => ({ md: e.markdown, json: e.json, files: e.files, items: e.items })));
    expect(ex.md.startsWith('# Baseline: Zusammenfassung meiner Daten')).toBe(true);
    expect(ex.md).toContain('## Profil');
    expect(ex.md).toContain('keine ärztlichen Befunde');
    const j = JSON.parse(ex.json);
    expect(j.format).toBe('baseline-fuer-ki');
    expect(j.items.map((i) => pairKey(i.tool, i.variant)).sort()).toEqual(NO_BODY);   /* ohne KI-Körperdaten-Einwilligung keine Körperwerte */
    expect(ex.files.markdown).toMatch(/^baseline-fuer-ki-\d{4}-\d{2}-\d{2}\.md$/);
    expect(ex.files.json).toMatch(/\.json$/);

    await goCloud(page, 'mehr');
    const [dl] = await Promise.all([page.waitForEvent('download'), cl(page).locator('[data-act="md"]').click()]);
    expect(dl.suggestedFilename()).toMatch(/^baseline-fuer-ki-\d{4}-\d{2}-\d{2}\.md$/);
    const [dl2] = await Promise.all([page.waitForEvent('download'), cl(page).locator('[data-act="json"]').click()]);
    expect(dl2.suggestedFilename()).toMatch(/\.json$/);
    await expect(cl(page).locator('#clMehrMsg')).toContainText('Datei bereitgestellt.');
    await expect(cl(page).locator('#clMehr')).toContainText('Fehlerbehebung');
    await expect(cl(page).locator('#clMehr')).toContainText('https://cloud.test/mcp');
    expect(mock.calls).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Mit KI-Körperdaten-Einwilligung nimmt die Datei Körperwerte auf, das Kontrollkästchen kann sie ausschließen', async ({ page }) => {
    await setup(page);
    await grantConsent(page, true);
    await goCloud(page, 'mehr');
    await expect(cl(page).locator('#clKoerperDatei')).toBeChecked();
    expect(await page.evaluate(() => BL.cloud.exportForAI({ koerper: true }).then((e) => JSON.parse(e.json).items.length))).toBe(ALL.length);
    expect(await page.evaluate(() => BL.cloud.exportForAI({ koerper: false }).then((e) => JSON.parse(e.json).items.length))).toBe(NO_BODY.length);
  });

  test('Sync beenden und Serverdaten löschen (zweistufig): DELETE /api/account, Anmeldung und Einwilligung entfernt, Daten auf dem Gerät bleiben', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await loginDirect(page, mock);
    await putDoc(page, 'koerper_notizen/lokal-1', { text: 'bleibt' });
    await goCloud(page);
    const stop = cl(page).locator('[data-act="stop"]');
    await stop.click();
    await expect(stop).toHaveText('Wirklich löschen? Nochmal tippen');
    expect(mock.deleted).toBe(false);
    await stop.click();
    await expect.poll(() => mock.deleted).toBe(true);
    await expect(cl(page).locator('[data-act="setup"]')).toBeVisible();
    const sec = await page.evaluate(async () => ({ a: await BL.secure.get('bl.cloud.access'), r: await BL.secure.get('bl.cloud.refresh'), c: await BL.secure.get('bl.cloud.client') }));
    expect(sec).toEqual({ a: null, r: null, c: null });
    const st = await page.evaluate(() => BL.cloud.state());
    expect(st.enabled).toBe(false); expect(st.loggedIn).toBe(false);
    expect(await getDoc(page, 'koerper_notizen/lokal-1')).toEqual({ text: 'bleibt' });
    expect(errors).toEqual([]);
  });

  test('Einstellungen: Löschdialog zeigt die Cloud-Zeile und das Kontrollkästchen; mit Haken werden auch die Serverdaten gelöscht, ohne Haken nicht', async ({ page }) => {
    const { mock } = await setup(page);
    await loginDirect(page, mock);
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'daten' }));
    const st = page.locator('#host-st');
    await st.locator('#wipe').click();
    await expect(st.locator('#wipeCloudInfo')).toContainText('Die Daten auf dem Server bleiben beim Löschen auf dem Gerät erhalten');
    await expect(st.locator('#wipeCloudL')).toHaveText('Auch meine Serverdaten löschen (Baseline Cloud)');
    await expect(st.locator('#wipeCloud')).not.toBeChecked();
    /* ohne Haken: nur lokal */
    await st.locator('#wipeGo').click();
    await expect(st.locator('#wipeNote')).toContainText('Alles gelöscht', { timeout: 15000 });
    expect(mock.deleted).toBe(false);
    await page.waitForLoadState('load');
  });

  test('Einstellungen: mit Haken wird zuerst das Konto auf dem Server gelöscht, scheitert das, bleibt lokal alles unverändert', async ({ page }) => {
    const { mock } = await setup(page);
    await loginDirect(page, mock);
    await putDoc(page, 'koerper_notizen/lokal-2', { text: 'bleibt' });
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'daten' }));
    const st = page.locator('#host-st');
    await st.locator('#wipe').click();
    await st.locator('#wipeCloud').check();
    /* Server nicht erreichbar -> nichts wird gelöscht */
    await page.route(BASE + '/api/account', (route) => route.abort('failed'));
    await st.locator('#wipeGo').click();
    await expect(st.locator('#wipeNote')).toContainText('Die Serverdaten konnten nicht gelöscht werden');
    expect(await getDoc(page, 'koerper_notizen/lokal-2')).toEqual({ text: 'bleibt' });
    /* Server erreichbar -> erst Server, dann Gerät */
    await page.unroute(BASE + '/api/account');
    await st.locator('#wipeGo').click();
    await expect.poll(() => mock.deleted).toBe(true);
    await expect(st.locator('#wipeNote')).toContainText('Alles gelöscht', { timeout: 15000 });
    await page.waitForLoadState('load');
    await page.waitForFunction(() => window.BL && BL.storeAdmin);
    expect(await getDoc(page, 'koerper_notizen/lokal-2')).toBeNull();
  });

  test('Einstellungen (KI & Cloud): Statuszeile, Körperwerte-Schalter, Sync-Knopf und Sprung in den Bereich', async ({ page }) => {
    const { errors, mock } = await setup(page);
    await grantConsent(page, true);
    await loginDirect(page, mock, { koerper: true });
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'kicloud' }));
    const box = page.locator('#host-st #cloudBox');
    await expect(box).toContainText('Eingerichtet, angemeldet als ' + FIX.user.email);
    await expect(box.locator('#clBody')).toBeChecked();
    const n = mock.puts().length;
    await box.locator('#clSync').click();
    await expect.poll(() => mock.puts().length).toBe(n + 1);
    await expect(box.locator('#clNote')).toContainText('Synchronisiert');
    await box.locator('#clGuide').click();
    await expect(cl(page).locator('#clClaude')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

/* ---- Optional: App gegen den echten Worker (lokal, `wrangler dev --local`, Entwicklungsmodus mit Code-Anzeige). Nie gegen den Live-Server. ---- */
test.describe('Optional: lokaler Server (BL_CLOUD_E2E=1)', () => {
  test.skip(!process.env.BL_CLOUD_E2E, 'BL_CLOUD_E2E=1 nötig: startet server/ lokal mit wrangler dev (Temp-Verzeichnis, wird danach entfernt)');
  test.describe.configure({ mode: 'serial' });
  let child = null, persist = '', base = '';
  const free = () => new Promise((res, rej) => { const sv = net.createServer(); sv.once('error', rej); sv.listen(0, '127.0.0.1', () => { const p = sv.address().port; sv.close(() => res(p)); }); });
  const stop = () => {
    if (child && child.pid) { for (const sig of ['SIGTERM', 'SIGKILL']) { try { process.kill(-child.pid, sig); } catch { /* schon beendet */ } } }
    child = null;
    if (persist) fs.rmSync(persist, { recursive: true, force: true });
    persist = '';
  };
  test.beforeAll(async () => {
    test.setTimeout(240000);
    const root = fileURLToPath(new URL('../../server/', import.meta.url));
    const wrangler = path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
    persist = fs.mkdtempSync(path.join(os.tmpdir(), 'baseline-e2e-ca-'));
    const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG: 'warn', CI: '1', NO_COLOR: '1' };
    const common = ['--local', '--persist-to', persist];
    try {
      execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'baseline-cloud', ...common], { cwd: root, env, stdio: 'ignore' });
      const port = await free();
      let out = '';
      child = spawn(process.execPath, [wrangler, 'dev', ...common, '--port', String(port), '--ip', '127.0.0.1', '--var', 'DEV_MODE:1', '--var', 'EMAIL_MODE:log',
        '--var', 'SESSION_SECRET:e2e-session-secret-0123456789abcdef0123456789', '--var', 'CODE_PEPPER:e2e-code-pepper-0123456789abcdef0123456789'],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
      child.stdout.on('data', (d) => { out = (out + d).slice(-8000); });
      child.stderr.on('data', (d) => { out = (out + d).slice(-8000); });
      let exited = null; child.once('exit', (c) => { exited = c; });
      base = 'http://127.0.0.1:' + port;
      const until = Date.now() + 180000;
      for (;;) {
        if (exited !== null) throw new Error('wrangler dev beendet (' + exited + '): ' + out);
        if (Date.now() > until) throw new Error('wrangler dev nicht bereit: ' + out);
        try { const r = await fetch(base + '/healthz'); if (r.ok) break; } catch { /* noch nicht bereit */ }
        await new Promise((r) => setTimeout(r, 500));
      }
    } catch (e) { stop(); throw e; }
  });
  test.afterAll(() => { stop(); });

  test('echter Worker: Anmeldung (Dev-Code), alle 32 Paare werden angenommen, Erneuerung des Tokens, Löschen des Kontos', async ({ page }) => {
    test.setTimeout(180000);
    const errors = await openApp(page);
    /* Bekannter Server-Befund (siehe Abschlussbericht): Die Code-Seite des Servers sendet form-action 'self'. Chrome prüft das auch für die
       Weiterleitung nach dem POST und blockiert den Sprung zur Rückkehr-Adresse der App. Nur für diesen Test wird die Kopfzeile der Code-Seite
       entfernt, damit der Rest der Kette gegen den echten Worker laufen kann. */
    await page.route(new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/login/email\\?'), async (route) => {
      const resp = await route.fetch();
      const headers = { ...resp.headers() };
      delete headers['content-security-policy'];
      await route.fulfill({ response: resp, headers });
    });
    await grantConsent(page, true);
    await page.evaluate((u) => BL.cloud.setBaseUrl(u), base);
    await goCloud(page);
    await cl(page).locator('[data-act="setup"]').click();
    await cl(page).locator('.sheet #clConsent').check();
    await cl(page).locator('.sheet #clKoerperOpt').check();
    await cl(page).locator('.sheet [data-act="optGo"]').click();
    /* Anmeldeseite des Servers (E-Mail-Code, Entwicklungsmodus zeigt den Code an); die Rückkehr zur App braucht im Dev-Modus keine Einwilligungsseite */
    await page.waitForURL(new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/'), { timeout: 30000 });
    await page.locator('#email').fill('e2e@example.test');
    await page.locator('button[type=submit]', { hasText: 'Code per E-Mail senden' }).click();
    await page.locator('#code').waitFor();
    /* Weiterleitungsziele laufen nicht durch page.route; erst das Neuladen holt die Code-Seite ohne form-action-Kopfzeile (der Code bleibt sichtbar) */
    await page.reload();
    const code = (await page.locator('.note code').textContent()).trim();
    await page.locator('#code').fill(code);
    await page.locator('button[type=submit]', { hasText: 'Anmelden' }).click();
    await page.waitForFunction(() => window.BL && BL.cloud && BL.cloud.state().loggedIn, null, { timeout: 40000 });
    await page.waitForFunction(() => BL.cloud.state().lastSync && BL.cloud.state().lastSync.ok, null, { timeout: 60000 });

    const info = await page.evaluate(() => BL.cloud.serverState());
    expect(info.user.email).toBe('e2e@example.test');
    expect(info.koerperdaten).toBe(true);
    expect(info.items.map((i) => i.tool + '|' + i.variant).sort()).toEqual(ALL);
    await expect(cl(page).locator('#clStatus')).toContainText('angemeldet als e2e@example.test');

    /* Access-Token ungültig machen (Neustart der App): 401 -> echte Erneuerung mit rotiertem Refresh-Token -> Wiederholung */
    const rt0 = await page.evaluate(() => BL.secure.get('bl.cloud.refresh'));
    await page.evaluate(() => BL.secure.set('bl.cloud.access', 'ungueltig'));
    await page.reload();
    await page.waitForFunction(() => window.BL && BL.cloud && BL.cloud.state().loaded && BL.cloud.state().loggedIn);
    const r = await page.evaluate(() => BL.cloud.sync({ force: true }));
    expect(r.ok).toBe(true);
    const rt1 = await page.evaluate(() => BL.secure.get('bl.cloud.refresh'));
    expect(rt1).not.toBe(rt0);

    /* Körperwerte aus: der Server entfernt sie */
    await page.evaluate(() => BL.cloud.setKoerperdaten(false));
    const info2 = await page.evaluate(() => BL.cloud.serverState());
    expect(info2.koerperdaten).toBe(false);
    expect(info2.items.map((i) => i.tool + '|' + i.variant).sort()).toEqual(NO_BODY);

    /* Konto löschen (App): danach ist das Token ungültig */
    const tok = await page.evaluate(() => BL.secure.get('bl.cloud.access'));
    await page.evaluate(() => BL.cloud.deleteAccount());
    expect((await fetch(base + '/api/state', { headers: { Authorization: 'Bearer ' + tok } })).status).toBe(401);
    expect(await page.evaluate(() => BL.cloud.state().enabled)).toBe(false);
    expect(errors).toEqual([]);
  });
});
