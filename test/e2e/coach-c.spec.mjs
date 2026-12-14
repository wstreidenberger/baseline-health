/* Paket C Stufe 1 (Agent B): C1 Knopf „Mit Claude verbinden“, C5 Einwilligungstext, C2 „In Claude weiterfragen“ und Prompt im Guthaben.
   Alles gegen einen gemockten Cloud-Server (page.route auf https://cloud.test) und BL.ai.setMock; synthetische Daten, nie gegen echte Dienste. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openApp, openCoach, setMock, sendText, idle, co, grantConsent } from '../helpers/c-helpers.mjs';

const BASE = 'https://cloud.test';
const INSTALL = 'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Baseline&connectorUrl=https%3A%2F%2Fcloud.test%2Fmcp';
const SATZ = 'Fragen an den Coach über das Baseline-Guthaben verarbeitet Anthropic in den USA (Workspace „Baseline Coach“).';
const STATUS_ON = { enabled: true, model: 'claude-sonnet-5-5', limits: { daily_requests: 60, monthly_points: 1000000, max_tokens: 4096, max_images: 4, pdf: false, max_body_kb: 1024 }, today: { requests: 1, remaining: 59, resets_in: 3600 }, month: { points: 10, remaining: 999990 } };
/* BLOCKED_TOOLS aus dem Server lesen (nur lesen), damit der Test nicht an einer Abschrift hängt */
const BLOCKED = (() => {
  const src = fs.readFileSync(new URL('../../server/src/coach/policy.ts', import.meta.url), 'utf8');
  const blk = /BLOCKED_TOOLS[^=]*=\s*\[([\s\S]*?)\];/.exec(src)[1];
  return [...blk.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
})();
/* SHA-256 des Coach-Prompts mit eigenem Schlüssel (Anthropic, alle Bereiche an, leeres Profil, feste Uhr 2026-11-14 10:00 Berlin), gemessen am Stand 7876ec9 vor Paket C2 */
const PROMPT_SHA_EIGENER_SCHLUESSEL = '78fc5ffcf314988b10e911e3dd1597077f200277b84b0aef6d8b1db5762a5fb9';

function mockCloud(page) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, accept', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS', 'access-control-expose-headers': 'Retry-After' };
  const st = { access: 'AT0', refresh: 'RT0', n: 0, calls: [] };
  page.route(BASE + '/**', async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    let body = null; const raw = req.postData();
    if (raw) { try { body = JSON.parse(raw); } catch { body = Object.fromEntries(new URLSearchParams(raw)); } }
    st.calls.push({ method: m, path: u.pathname });
    if (u.pathname === '/oauth/token') { st.n += 1; st.access = 'AT' + (st.n + 100); st.refresh = 'RT' + st.n; return json(200, { access_token: st.access, refresh_token: st.refresh, token_type: 'Bearer', expires_in: 3600, scope: 'baseline.sync offline_access' }); }
    if (u.pathname === '/api/state') return json(200, { user: { id: 'u1', email: 'test@example.test', created: '2026-01-01T00:00:00.000Z' }, proposals: {} });
    if (u.pathname === '/api/coach/status') return json(200, STATUS_ON);
    if (u.pathname === '/api/proposals') return json(200, { proposals: [] });
    if (m === 'PUT' && u.pathname === '/api/cache') return json(200, { ok: true, stored: 0, removed: 0, dropped: 0, proposals_open: 0 });
    return json(404, { error: 'not_found' });
  });
  return st;
}
async function login(page, { provider = 'baseline' } = {}) {
  await page.evaluate(async (u) => { await BL.cloud.setBaseUrl(u); }, BASE);
  await page.evaluate(async () => {
    await BL.cloud.optIn({ koerperdaten: false });
    await BL.secure.set('bl.cloud.access', 'AT0'); await BL.secure.set('bl.cloud.refresh', 'RT0');
    await BL.secure.set('bl.cloud.client', JSON.stringify({ id: 'cid-test', base: 'https://cloud.test', redirect: location.origin + location.pathname, t: Date.now() }));
    const s = await BL.store(''); await s.doc('config/cloud').update({ lastSync: { t: Date.now(), ok: true, items: 0, error: '' }, user: { email: 'test@example.test' } });
  });
  await page.reload();
  await page.waitForFunction(() => window.BL && BL.cloud && BL.cloud.state().loggedIn && BL.cloud.state().loaded);
  await page.evaluate(async (p) => { await BL.config.save({ ai: { provider: p } }); }, provider);
}
const trackOpen = (page) => page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
const opened = (page) => page.evaluate(() => window.__opened);
const goClaude = (page) => page.evaluate(() => BL.nav.go('cloud', { sub: 'claude' }));
const cl = (page) => page.locator('#host-cl');
/** sichtbare Knöpfe mit gefüllter Fläche (Akzent, nicht ghost/danger) im Teilbaum: Klasse und berechneter Hintergrund (C-E9a) */
const gefuellt = (loc) => loc.evaluate((root) => {
  const probe = document.createElement('i'); probe.style.background = 'var(--accent)'; root.appendChild(probe);
  const accent = getComputedStyle(probe).backgroundColor; probe.remove();
  return [...root.querySelectorAll('.btn')].filter((el) => el.getClientRects().length && !el.closest('[hidden]') && getComputedStyle(el).backgroundColor === accent).map((el) => el.textContent.trim());
});
const installBtn = (page) => cl(page).locator('#clClaude [data-url*="modal=add-custom-connector"]');

async function guthabenFrage(page, frage, { provider = 'baseline', turns = ['Antwort des Coaches.'] } = {}) {
  await openApp(page);
  mockCloud(page);
  await login(page, { provider });
  await trackOpen(page);
  await setMock(page, turns);
  await grantConsent(page);
  await openCoach(page);
  await sendText(page, frage);
  await expect(co(page).locator('#msgs')).toContainText('Antwort des Coaches.', { timeout: 15000 });
  await idle(page);
}

test.describe('C1: Knopf „Mit Claude verbinden“', () => {
  test('angemeldet: Knopf trägt genau den Link mit der prozentkodierten Adresse und öffnet ihn; drei Schritte', async ({ page }) => {
    const errors = await openApp(page);
    mockCloud(page);
    await login(page, { provider: 'anthropic' });
    await trackOpen(page);
    await goClaude(page);
    const b = installBtn(page);
    await expect(b).toHaveCount(1);
    await expect(b).toHaveText('Mit Claude verbinden');
    await expect(b).toHaveAttribute('data-url', INSTALL);
    await expect(b).not.toHaveClass(/primary/);
    await expect(b).toHaveClass(/ghost/);
    const f = await gefuellt(cl(page).locator('#clClaude'));
    expect(f.length, 'gefüllte Knöpfe in der Claude-Ansicht: ' + f.join(', ')).toBeLessThanOrEqual(1);
    expect(f).toEqual(['In Claude öffnen']);
    expect(await page.evaluate(() => BL.cloud.links.claudeInstall())).toBe(INSTALL);
    await expect(cl(page).locator('#clClaude ol.cl-steps li')).toHaveCount(3);
    await expect(cl(page).locator('#clClaude')).toContainText('Der Knopf füllt Name und Adresse in Claude vor. Du bestätigst dort selbst.');
    await expect(cl(page).locator('#clClaude')).not.toContainText('Melde dich zuerst unter „Cloud“ an.');
    await b.click();
    expect(await opened(page)).toEqual([INSTALL]);
    /* Rückfall bleibt: Adresse kopieren und Link zur Connector-Seite */
    await expect(cl(page).locator('#clA-claude')).toHaveValue(BASE + '/mcp');
    await expect(cl(page).locator('#clClaude [data-act="link"][data-url="https://claude.ai/customize/connectors"]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('ohne Anmeldung fehlt der Knopf, dafür steht eine Zeile; ohne Adresse liefert claudeInstall nichts', async ({ page }) => {
    await openApp(page);
    await page.evaluate(async (u) => { await BL.cloud.setBaseUrl(u); }, BASE);
    await goClaude(page);
    await expect(installBtn(page)).toHaveCount(0);
    await expect(cl(page).locator('#clClaude')).toContainText('Melde dich zuerst unter „Cloud“ an.');
    await expect(cl(page).locator('#clClaude ol.cl-steps li')).toHaveCount(3);
    await page.evaluate(async () => { await BL.cloud.setBaseUrl(''); });
    expect(await page.evaluate(() => BL.cloud.links.claudeInstall())).toBe('');
  });

  test('320 px: Knopf mindestens 44 px hoch, kein Überlauf', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openApp(page);
    mockCloud(page);
    await login(page, { provider: 'anthropic' });
    await goClaude(page);
    const b = installBtn(page);
    await expect(b).toBeVisible();
    expect(await b.evaluate((e) => e.offsetHeight)).toBeGreaterThanOrEqual(44);   /* Layouthöhe, unabhängig von Eingangsanimationen */
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(o.sw).toBeLessThanOrEqual(o.cw);
    const r = await b.boundingBox();
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(320);
  });
});

test.describe('C5: Einwilligungstext zum Baseline-Guthaben', () => {
  test('Satz im Cloud-Blatt (Einwilligung) und in der Einwilligung zum Guthaben', async ({ page }) => {
    await openApp(page);
    await page.evaluate(async (u) => { await BL.cloud.setBaseUrl(u); }, BASE);
    await page.evaluate(() => BL.nav.go('cloud'));
    await cl(page).locator('[data-act="setup"]').click();
    await expect(cl(page).locator('.sheet')).toContainText(SATZ);
    await cl(page).locator('[data-act="optCancel"]').click();
    expect(await page.evaluate(() => BL.guard.data().einwilligung.keinVersandJe.baseline)).toContain(SATZ);
    expect(await page.evaluate(() => BL.guard.data().einwilligung.version)).toBe(1);
    await page.evaluate(() => { BL.guard.consent.ensure('baseline'); });
    await expect(page.locator('[data-blg="consent"]')).toContainText(SATZ);
  });

  test('Satz am Schalter „Baseline-Guthaben nutzen“ in den Einstellungen', async ({ page }) => {
    await openApp(page);
    mockCloud(page);
    await login(page, { provider: 'anthropic' });
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'kicloud' }));
    await page.evaluate(() => BL.cloud.coachStatus({ force: true }));
    await page.evaluate(() => { BL.nav.root('st').getElementById('kiAdv').open = true; });
    await expect(page.locator('#host-st #kiBl')).toBeVisible();
    await expect(page.locator('#host-st #kiBl')).toContainText(SATZ);
  });
});

test.describe('C2: „In Claude weiterfragen“ und Prompt im Guthaben', () => {
  test('Guthaben, Frage zu Blutwerten: Karte mit zwei Knöpfen, Links stimmen, Doppelklick öffnet einmal, kein Fokus', async ({ page }) => {
    await guthabenFrage(page, 'Wie ist mein Ferritin?');
    const card = co(page).locator('.gcard');
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('Das Baseline-Guthaben hat keinen Zugriff auf: Blutwerte. In Claude geht es mit deinem Connector.');
    await expect(card.locator('.btn')).toHaveCount(2);
    const ask = card.locator('[data-gact="ask"]'), con = card.locator('[data-gact="connect"]');
    await expect(ask).toHaveText('In Claude weiterfragen');
    await expect(con).toHaveText('Mit Claude verbinden');
    await expect(con).toHaveClass(/ghost/);
    await expect(ask).toHaveClass(/ghost/);
    const gf = await gefuellt(co(page));
    expect(gf.length, 'gefüllte Knöpfe im Coach mit Karte: ' + gf.join(', ')).toBeLessThanOrEqual(1);
    expect(gf).not.toContain('In Claude weiterfragen');
    expect(gf).not.toContain('Mit Claude verbinden');
    expect(await page.evaluate(() => { const a = BL.nav.root('co').activeElement;   /* der Coach liegt im Shadow-Root */
      return !!(a && a.closest && a.closest('.gcard')); })).toBe(false);
    for (const b of [ask, con]) expect(await b.evaluate((e) => e.offsetHeight)).toBeGreaterThanOrEqual(44);   /* Layouthöhe, unabhängig von Eingangsanimationen */
    await ask.dblclick();
    let o = await opened(page);
    expect(o.length).toBe(1);
    expect(o[0].startsWith('https://claude.ai/new?q=')).toBe(true);
    const dec = decodeURIComponent(o[0]);
    expect(dec).toContain('Nutze meinen Baseline-Connector');
    expect(dec).toContain('Wie ist mein Ferritin?');
    expect(dec).not.toContain('Zwischenablage');
    await con.dblclick();
    o = await opened(page);
    expect(o.length).toBe(2);
    expect(o[1]).toBe(INSTALL);
    /* nicht gespeichert: Chat-Dokument enthält keine Karte */
    const saved = await page.evaluate(async () => { const s = await BL.store(''); const l = await s.collection('coach_chats').get(); return JSON.stringify(l.docs.map((d) => d.data())); });
    expect(saved).toContain('Wie ist mein Ferritin?');
    expect(saved).not.toContain('gcard');
    expect(saved).not.toContain('In Claude weiterfragen');
  });

  test('Guthaben, Frage zum Training: keine Karte', async ({ page }) => {
    await guthabenFrage(page, 'Wie war mein Training?');
    await expect(co(page).locator('.gcard')).toHaveCount(0);
  });

  test('eigener Schlüssel: auch bei Blutwerten keine Karte', async ({ page }) => {
    await guthabenFrage(page, 'Wie ist mein Ferritin?', { provider: 'anthropic' });
    await expect(co(page).locator('.gcard')).toHaveCount(0);
  });

  test('320 px: Karte ohne Überlauf, Knöpfe mindestens 44 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await guthabenFrage(page, 'Wann ist meine nächste Spritze?');
    const card = co(page).locator('.gcard');
    await expect(card).toHaveCount(1);
    const cb = await card.boundingBox();
    expect(cb.x).toBeGreaterThanOrEqual(0);
    expect(cb.x + cb.width).toBeLessThanOrEqual(320);
    for (const b of await card.locator('.btn').all()) {
      const r = await b.boundingBox();
      expect(await b.evaluate((e) => e.offsetHeight)).toBeGreaterThanOrEqual(44);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(320);
    }
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(o.sw).toBeLessThanOrEqual(o.cw);
  });

  test('App-Prompt im Guthaben nennt keinen der 12 gesperrten Namen; die Werkzeugliste der App bleibt unverändert (C-E7)', async ({ page }) => {
    expect(BLOCKED.length).toBe(12);
    await guthabenFrage(page, 'Wie war mein Training?');
    const r = await page.evaluate(() => ({ sys: window.__reqs[0].system, tools: window.__reqs[0].tools }));
    /* C4: auch der Regelblock davor nennt im Guthaben keinen der 12 Namen mehr (eigene Fassung, FUNDE 92); der ganze Systemtext der App wird in coach-c4.spec.mjs geprüft */
    const app = r.sys.slice(r.sys.indexOf('Du bist der Coach'));
    expect(app.length).toBeGreaterThan(500);
    for (const n of BLOCKED) expect(r.sys, n).not.toContain(n);
    expect(app).not.toContain('Importe:');
    expect(app).not.toContain('Zielwerte für Blutmarker');
    expect(app).toContain('get_training');
    expect(app).toContain('Direkt eintragen: log_day');
    for (const n of BLOCKED.filter((x) => x.startsWith('get_'))) expect(r.tools, n).toContain(n);
  });

  test('Prompt mit eigenem Schlüssel: Zeichen für Zeichen wie vor Paket C2 und mit allen 12 Namen', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-14T10:00:00+01:00'));
    await guthabenFrage(page, 'Wie war mein Training?', { provider: 'anthropic' });
    const sys0 = await page.evaluate(() => window.__reqs[0].system);
    for (const n of BLOCKED) expect(sys0, n).toContain(n);
    /* C4-E3 (W2): genau ein Satz ist neu. Er wird für den Vergleich zurückgesetzt; die Prüfsumme bleibt die von vor Paket C2. */
    const W2_NEU = 'die Entscheidung trifft die behandelnde Ärztin bzw. der behandelnde Arzt.', W2_ALT = 'die Entscheidung gehört zum Arzt.';
    expect(sys0.split(W2_NEU).length - 1).toBe(1);
    /* Stufen-Auto: eine Zeile und ein Werkzeugname sind neu (Gerätestufen); beides wird wie W2 für den Vergleich zurückgesetzt */
    const STF_ZEILE = '- Gerätestufen: Aus einem Foto der Gerätebeschriftung oder einem Text rufst du propose_geraetestufen auf (Übungen aus get_training, bei Unsicherheit die wahrscheinlichste, ohne Rückfrage; die Karte zeigt die Zuordnung). Du schätzt keine Stufen und rechnest keine Pfund um.\n', STF_NAME = ', propose_geraetestufen';
    expect(sys0.split(STF_ZEILE).length - 1).toBe(1); expect(sys0.split(STF_NAME).length - 1).toBe(1);
    /* 2.35.0 (B12): eine Zeile „Darstellung“ (Markdown, Diagramme) ist neu; wird für den Vergleich ebenfalls entfernt */
    const DAR = sys0.split('\n').filter((l) => l.startsWith('- Darstellung: '));
    expect(DAR).toHaveLength(1);
    const sys = sys0.replace(W2_NEU, W2_ALT).replace(STF_ZEILE, '').replace(STF_NAME, '').replace(DAR[0] + '\n', '')
      /* 2.35.0: Roadmap entfernt (Bereichsliste), neues Werkzeug propose_lebensmittel (B3) – für den Vergleich zurückgesetzt */
      .replace(', propose_lebensmittel', '').replace(/(„Baseline“ \([^)]*)\)/, '$1, Roadmap)');
    const sha = await page.evaluate(async (s) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map((x) => x.toString(16).padStart(2, '0')).join(''), sys);
    expect(sha).toBe(PROMPT_SHA_EIGENER_SCHLUESSEL);
  });
});
