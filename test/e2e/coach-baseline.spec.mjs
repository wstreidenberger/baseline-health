/* Baseline-Guthaben (Anbieter "baseline"): Coach über den Cloud-Server ohne eigenen Schlüssel.
   Alles gegen einen gemockten Cloud-Server (page.route auf https://cloud.test), synthetische Daten, nie gegen api.anthropic.com. */
import { test, expect } from '@playwright/test';
import { openApp, openCoach, co } from '../helpers/c-helpers.mjs';

const BASE = 'https://cloud.test';
const anth = (events) => events.map(([e, d]) => 'event: ' + e + '\ndata: ' + JSON.stringify(d) + '\n\n').join('');
const textTurn = (text, usage = { input_tokens: 20, output_tokens: 1 }) => anth([
  ['message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', content: [], usage } }],
  ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
  ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }],
  ['content_block_stop', { type: 'content_block_stop', index: 0 }],
  ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 7 } }],
  ['message_stop', { type: 'message_stop' }]
]);
const toolTurn = () => anth([
  ['message_start', { type: 'message_start', message: { id: 'msg_0', role: 'assistant', content: [], usage: { input_tokens: 30, output_tokens: 1 } } }],
  ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
  ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Ich schaue nach. ' } }],
  ['content_block_stop', { type: 'content_block_stop', index: 0 }],
  ['content_block_start', { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'toolu_01A', name: 'get_training', input: {} } }],
  ['content_block_delta', { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"days": 14}' } }],
  ['content_block_stop', { type: 'content_block_stop', index: 1 }],
  ['message_delta', { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 20 } }],
  ['message_stop', { type: 'message_stop' }]
]);
const STATUS_ON = { enabled: true, model: 'claude-sonnet-5-5', limits: { daily_requests: 60, monthly_points: 1000000, max_tokens: 4096, max_images: 4, pdf: false, max_body_kb: 1024 }, today: { requests: 1, remaining: 59, resets_in: 3600 }, month: { points: 10, remaining: 999990 }, global_today: { remaining: 1000 } };

/** gemockter Cloud-Server: Anmeldung (Refresh), Status, Coach-Nachrichten (Warteschlange von Antworten) */
function mockCloud(page, o = {}) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, accept', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS', 'access-control-expose-headers': 'Retry-After, WWW-Authenticate', 'cache-control': 'no-store' };
  const st = { access: 'AT0', refresh: 'RT0', n: 0, status: STATUS_ON, statusHttp: 200, msgs: [], calls: [], ...o };
  page.route(BASE + '/**', async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, body, extra) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...(extra || {}) }, body: JSON.stringify(body) });
    const raw = req.postData();
    let body = null;
    if (raw) { try { body = JSON.parse(raw); } catch { body = Object.fromEntries(new URLSearchParams(raw)); } }
    const rec = { method: m, path: u.pathname, headers: req.headers(), body };
    st.calls.push(rec);
    if (u.pathname === '/oauth/token' && body && body.grant_type === 'refresh_token') {
      if (body.refresh_token !== st.refresh) return json(400, { error: 'invalid_grant' });
      st.n += 1; st.access = 'AT' + (st.n + 100); st.refresh = 'RT' + st.n;
      return json(200, { access_token: st.access, refresh_token: st.refresh, token_type: 'Bearer', expires_in: 3600, scope: 'baseline.sync offline_access' });
    }
    if (u.pathname.startsWith('/api/')) {
      if (req.headers()['authorization'] !== 'Bearer ' + st.access) return json(401, { error: 'invalid_token' });
      if (u.pathname === '/api/state') return json(200, { user: { id: 'u1', email: 'test@example.test', created: '2026-01-01T00:00:00.000Z' }, proposals: {} });
      if (u.pathname === '/api/coach/status') return json(st.statusHttp, st.status);
      if (u.pathname === '/api/coach/messages' && m === 'POST') {
        const r = st.msgs.shift();
        if (!r) return json(500, { error: 'keine Antwort vorbereitet' });
        if (r.sse !== undefined) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: r.sse });
        return json(r.status, r.body, r.headers);
      }
      if (u.pathname === '/api/proposals') return json(200, { proposals: [] });
      if (m === 'PUT' && u.pathname === '/api/cache') return json(200, { ok: true, stored: 0, removed: 0, dropped: 0, proposals_open: 0 });
      return json(404, { error: 'not_found' });
    }
    return route.fulfill({ status: 404, headers: cors, body: 'nicht gemockt' });
  });
  st.messages = () => st.calls.filter((c) => c.path === '/api/coach/messages' && c.method === 'POST');
  st.refreshes = () => st.calls.filter((c) => c.path === '/oauth/token');
  return st;
}

/** Einwilligung für die Cloud + Token direkt setzen (wie loginDirect in cloud.spec.mjs); Provider baseline wählen */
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
  if (provider) await page.evaluate(async (p) => { await BL.config.save({ ai: { provider: p } }); }, provider);
}
const withConsent = (page) => page.evaluate(async () => { await BL.guard.consent.accept({ provider: 'baseline' }); });
const ask = (page, extra) => page.evaluate(async (x) => {
  const seen = [];
  try {
    const out = await BL.ai.ask({ purpose: 'test', messages: [{ role: 'user', content: 'Hallo' }], tools: BL.tools.list(), onText: (e) => seen.push(e.delta), ...(x || {}) });
    return { ok: true, text: out.text, tools: out.tools, rounds: out.rounds, deltas: seen };
  } catch (e) { return { ok: false, code: e.code, type: e.type, scope: e.scope, partial: e.partial || '', human: BL.ai.humanError(e), deltas: seen }; }
}, extra || null);

test.describe('Baseline-Guthaben (Anbieter baseline)', () => {
  test('Sichtbarkeit: Schalter unter "Erweitert" nur mit Anmeldung und aktivem Server; ohne Anmeldung fällt der Anbieter auf Anthropic zurück', async ({ page }) => {
    const errors = await openApp(page);
    /* nicht angemeldet: baseline gewählt, aber nicht nutzbar */
    await page.evaluate(async () => { await BL.config.save({ ai: { provider: 'baseline' } }); });
    expect(await page.evaluate(() => BL.ai.provider())).toBe('anthropic');
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'kicloud' }));
    /* der gewählte Anbieter bleibt abwählbar: Schalter im (einzigen) Bereich „Erweitert“ sichtbar und an */
    expect(await page.locator('#host-st details#kiAdv').count()).toBe(1);
    await expect(page.locator('#host-st #kiBl')).toBeVisible();
    await expect(page.locator('#host-st #kiBaseline')).toBeChecked();
    await page.evaluate(async () => { await BL.config.save({ ai: { provider: 'anthropic' } }); });
    await expect(page.locator('#host-st #kiBl')).toBeHidden();
    /* der Standardweg von main (Claude mit deinem Konto) ist wieder da */
    await expect(page.locator('#host-st #kiAcct')).toBeVisible();

    /* angemeldet, Server meldet "aus" */
    const mock = mockCloud(page, { status: { enabled: false, reason: 'disabled', model: '' } });
    await login(page, { provider: 'anthropic' });
    await page.evaluate(() => BL.nav.go('einstellungen', { sub: 'kicloud' }));
    await page.evaluate(() => BL.cloud.coachStatus({ force: true }));
    await page.evaluate(() => { BL.nav.root('st').getElementById('kiAdv').open = true; });
    await expect(page.locator('#host-st #kiBl')).toBeHidden();
    expect(await page.evaluate(() => BL.ai.provider())).toBe('anthropic');

    /* Server meldet "an": Abschnitt erscheint, Schalter setzt den Anbieter */
    mock.status = STATUS_ON;
    await page.evaluate(() => BL.cloud.coachStatus({ force: true }));
    await expect(page.locator('#host-st #kiBl')).toBeVisible();
    await page.locator('#host-st #kiBaseline').check();
    await expect.poll(() => page.evaluate(() => BL.ai.provider())).toBe('baseline');
    await expect(page.locator('#host-st #kiBaselineInfo')).not.toBeEmpty();
    await page.locator('#host-st #kiBaseline').uncheck();
    await expect.poll(() => page.evaluate(() => BL.ai.provider())).toBe('anthropic');
    expect(errors).toEqual([]);
  });

  test('Gewählt, aber nicht angemeldet: Coach zeigt „Anmeldung nötig“ und übergibt nichts an Claude (kein Starter-Modus)', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
    await page.evaluate(async () => { await BL.config.save({ ai: { provider: 'baseline' } }); });
    await openCoach(page);
    await expect(co(page).locator('#unavailH')).toHaveText('Anmeldung nötig');
    await expect(co(page).locator('#unavailBtn')).toHaveText('Zur Cloud');
    await expect(co(page).locator('#unavailAlt')).toBeHidden();
    await expect(co(page).locator('#inp')).not.toHaveAttribute('placeholder', 'Frag Claude …');
    await co(page).locator('#inp').fill('Wie war mein Schlaf?');
    await co(page).locator('#send').click();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__opened)).toEqual([]);
    await expect(co(page).locator('.sheet')).toHaveCount(0);
    /* zurück zu Anthropic ohne Schlüssel: der Standardweg von main (Claude-Starter) ist wieder da */
    await page.evaluate(async () => { await BL.config.save({ ai: { provider: 'anthropic' } }); });
    await expect(co(page).locator('#inp')).toHaveAttribute('placeholder', 'Frag Claude …');
    await expect(co(page).locator('#unavailBtn')).toHaveText('In Claude fragen');
    expect(errors).toEqual([]);
  });

  test('Einwilligung: Sheet nennt den Cloud-Server und Anthropic, keinen Schlüssel', async ({ page }) => {
    const errors = await openApp(page);
    mockCloud(page);
    await login(page);
    const p = page.evaluate(() => BL.guard.consent.ensure('baseline'));
    const sheet = page.locator('[data-blg="consent"]');
    await expect(sheet).toBeVisible();
    const txt = await sheet.innerText();
    expect(txt).toContain('cloud.test');
    expect(txt).toContain('Anthropic');
    expect(txt).not.toMatch(/sk-ant/i);
    await sheet.locator('[data-blg-act="cancel"]').click();
    expect(await p).toBe(false);
    expect(errors).toEqual([]);
  });

  test('Streaming mit Werkzeugrunde: Authorization statt x-api-key, Anzeige "Baseline-Guthaben", Kontingent wird neu geholt', async ({ page }) => {
    const errors = await openApp(page);
    const mock = mockCloud(page);
    await login(page);
    await withConsent(page);
    mock.msgs = [{ sse: toolTurn() }, { sse: textTurn('Fertig.') }];
    const r = await ask(page);
    expect(r.ok).toBe(true);
    expect(r.text).toContain('Ich schaue nach.');
    expect(r.text).toContain('Fertig.');
    expect(r.tools).toEqual([{ name: 'get_training', ok: true }]);
    const msgs = mock.messages();
    expect(msgs.length).toBe(2);
    for (const c of msgs) {
      expect(c.headers['authorization']).toBe('Bearer AT0');
      expect(c.headers['x-api-key']).toBeUndefined();
      expect(c.headers['anthropic-version']).toBeUndefined();
      expect(JSON.stringify(c.body)).not.toMatch(/sk-ant/i);
      expect(c.body.stream).toBe(true);
    }
    /* zweite Runde enthält das Werkzeugergebnis */
    expect(JSON.stringify(msgs[1].body.messages)).toContain('tool_result');
    /* nach den Zügen ist der Status veraltet und wird beim nächsten Abruf neu geholt */
    const before = mock.calls.filter((c) => c.path === '/api/coach/status').length;
    await page.evaluate(() => BL.cloud.coachStatus());
    expect(mock.calls.filter((c) => c.path === '/api/coach/status').length).toBeGreaterThan(before);

    await openCoach(page);
    await expect(co(page).locator('#provT')).toContainText('Baseline-Guthaben');
    expect(errors).toEqual([]);
  });

  test('401: genau eine Token-Erneuerung, dann läuft der Zug durch', async ({ page }) => {
    const errors = await openApp(page);
    const mock = mockCloud(page);
    await login(page);
    await withConsent(page);
    mock.access = 'AT-neu';   /* das gespeicherte Token AT0 ist beim Server abgelaufen */
    mock.refresh = 'RT0';
    mock.msgs = [{ sse: textTurn('Hallo zurück.') }];
    const r = await ask(page);
    expect(r.ok).toBe(true);
    expect(r.text).toBe('Hallo zurück.');
    expect(mock.refreshes().length).toBe(1);
    const msgs = mock.messages();
    expect(msgs.length).toBe(1);
    expect(msgs[0].headers['authorization']).toBe('Bearer ' + mock.access);
    expect(errors).toEqual([]);
  });

  test('Fehlertexte: Tageskontingent, Server aus, nicht freigeschaltet, Konfigurationsfehler, Stream-Fehler mit Teiltext', async ({ page }) => {
    const errors = await openApp(page);
    const mock = mockCloud(page);
    await login(page);
    await withConsent(page);

    mock.msgs = [{ status: 429, body: { error: 'quota_exceeded', scope: 'day', detail: 'Tageskontingent' }, headers: { 'Retry-After': '7200' } }];
    let r = await ask(page);
    expect(r.ok).toBe(false);
    expect(r.type).toBe('quota_exceeded');
    expect(r.scope).toBe('day');
    expect(r.human).toContain('Tageskontingent');
    expect(r.human).toContain('2');
    expect(mock.messages().length).toBe(1);   /* keine automatische Wiederholung */

    mock.msgs = [{ status: 429, body: { error: 'quota_exceeded', scope: 'month' } }];
    r = await ask(page);
    expect(r.human).toContain('Monatskontingent');

    mock.msgs = [{ status: 503, body: { error: 'coach_disabled' } }];
    r = await ask(page);
    expect(r.type).toBe('coach_disabled');
    expect(r.human).toContain('nicht aktiviert');

    mock.msgs = [{ status: 403, body: { error: 'coach_not_allowed' } }];
    r = await ask(page);
    expect(r.type).toBe('coach_not_allowed');
    expect(r.human).toContain('nicht freigeschaltet');

    mock.msgs = [{ status: 502, body: { error: 'upstream_config' } }];
    r = await ask(page);
    expect(r.type).toBe('upstream_config');
    expect(r.human).toContain('Konfigurationsfehler');

    /* Fehler mitten im Stream: der bis dahin empfangene Text bleibt sichtbar */
    const broken = anth([
      ['message_start', { type: 'message_start', message: { id: 'm', role: 'assistant', content: [], usage: { input_tokens: 5, output_tokens: 1 } } }],
      ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Halber Satz' } }],
      ['error', { type: 'error', error: { type: 'api_error', message: 'Upstream abgebrochen' } }]
    ]);
    mock.msgs = [{ sse: broken }];
    r = await ask(page);
    expect(r.ok).toBe(false);
    expect(r.deltas.join('')).toContain('Halber Satz');
    expect(errors).toEqual([]);
  });

  test('PDF-Anhang wird ohne Netzwerkaufruf abgelehnt; Report-Fragen brauchen einen eigenen Schlüssel', async ({ page }) => {
    const errors = await openApp(page);
    const mock = mockCloud(page);
    await login(page);
    await withConsent(page);
    const pdf = { role: 'user', content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'JVBERi0=' } }, { type: 'text', text: 'Lies das.' }] };
    let r = await ask(page, { messages: [pdf] });
    expect(r.ok).toBe(false);
    expect(r.code).toBe('pdf_unsupported');
    r = await ask(page, { purpose: 'report' });
    expect(r.ok).toBe(false);
    expect(r.code).toBe('report_own_key');
    expect(mock.messages().length).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Abbruch: Signal bricht den Zug ab, nichts wird als Fehler gemeldet', async ({ page }) => {
    const errors = await openApp(page);
    const mock = mockCloud(page);
    await login(page);
    await withConsent(page);
    mock.msgs = [{ sse: textTurn('Zu spät.') }];
    const r = await page.evaluate(async () => {
      const ac = new AbortController(); ac.abort();
      try { await BL.ai.ask({ purpose: 'test', messages: [{ role: 'user', content: 'Hallo' }], signal: ac.signal }); return { ok: true }; }
      catch (e) { return { ok: false, code: e.code, human: BL.ai.humanError(e) }; }
    });
    expect(r.ok).toBe(false);
    expect(r.code).toBe('cancelled');
    expect(r.human).toBe('');
    expect(errors).toEqual([]);
  });
});

/* Einstieg 21.11.: Coach ohne eigenen Schlüssel führt mit Baseline Cloud im Build zur Anmeldung und wählt das Guthaben selbst */
test.describe('Coach-Einstieg mit Guthaben als Standard', () => {
  test('nicht angemeldet: Karte „Coach einschalten“ mit „Anmelden“; Senden öffnet kein Claude', async ({ page }) => {
    const errors = await openApp(page);
    await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
    await page.evaluate(async (u) => { await BL.cloud.setBaseUrl(u); }, BASE);
    await openCoach(page);
    await expect(co(page).locator('#unavailH')).toHaveText('Coach einschalten');
    await expect(co(page).locator('#unavailBtn')).toHaveText('Anmelden');
    await expect(co(page).locator('#unavailBtn')).toHaveAttribute('data-act', 'cloudlogin');
    await co(page).locator('#inp').fill('Wie war mein Schlaf?');
    await co(page).locator('#send').click();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__opened)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('angemeldet und freigeschaltet: Guthaben wird automatisch gewählt, danach Einwilligung, dann geht die Frage an den Server', async ({ page }) => {
    const errors = await openApp(page);
    const mock = mockCloud(page);
    await login(page, { provider: null });
    expect(await page.evaluate(() => BL.ai.provider())).toBe('anthropic');
    await openCoach(page);
    await expect.poll(() => page.evaluate(() => BL.ai.provider())).toBe('baseline');
    await expect(co(page).locator('#unavailH')).toHaveText('Fast fertig');
    await expect(co(page).locator('#unavailBtn')).toHaveText('Einverstanden, Coach starten');
    await withConsent(page);
    await expect(co(page).locator('#unavail')).toBeHidden();
    mock.msgs.push({ sse: textTurn('Gut geschlafen.') });
    await co(page).locator('#inp').fill('Wie war mein Schlaf?');
    await co(page).locator('#send').click();
    await expect.poll(() => mock.messages().length).toBe(1);
    expect(errors).toEqual([]);
  });

  test('angemeldet, nicht freigeschaltet: Karte „Noch nicht freigeschaltet“, Anbieter bleibt Anthropic', async ({ page }) => {
    const errors = await openApp(page);
    mockCloud(page, { status: { enabled: false, reason: 'not_allowed', model: '' } });
    await login(page, { provider: null });
    await openCoach(page);
    await expect(co(page).locator('#unavailH')).toHaveText('Noch nicht freigeschaltet');
    await expect(co(page).locator('#unavailBtn')).toHaveText('Eigenen Schlüssel eintragen');
    expect(await page.evaluate(() => BL.ai.provider())).toBe('anthropic');
    expect(errors).toEqual([]);
  });

  test('eigener Schlüssel bleibt Vorrang; in den Einstellungen abgeschaltetes Guthaben wird nicht wieder eingeschaltet', async ({ page }) => {
    const errors = await openApp(page);
    mockCloud(page);
    await page.evaluate(() => { localStorage.setItem('bl.coach.guthaben.aus', '1'); });
    await login(page, { provider: null });
    await openCoach(page);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => BL.ai.provider())).toBe('anthropic');
    await expect(co(page).locator('#unavailH')).not.toHaveText('Coach einschalten');
    expect(errors).toEqual([]);
  });
});
