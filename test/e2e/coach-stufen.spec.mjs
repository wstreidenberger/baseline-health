/* Stufen-Auto (docs/PLAN-STUFEN-AUTO.md 9.3): der Coach liest Gerätestufen aus Text oder Foto (propose_geraetestufen), im Baseline-Guthaben ohne Serveränderung.
   Gegen BL.ai.setMock und einen gemockten Cloud-Server (page.route auf https://cloud.test); nur synthetische Daten. */
import { test, expect } from '@playwright/test';
import { openApp, openCoach, setMock, sendText, idle, co, grantConsent, ask, getDoc, putDoc } from '../helpers/c-helpers.mjs';

const BASE = 'https://cloud.test';
const STATUS_ON = { enabled: true, model: 'claude-sonnet-5-5', limits: { daily_requests: 60, monthly_points: 1000000, max_tokens: 4096, max_images: 4, pdf: false, max_body_kb: 1024 }, today: { requests: 1, remaining: 59, resets_in: 3600 }, month: { points: 10, remaining: 999990 } };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==';
function mockCloud(page) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, accept', 'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS', 'access-control-expose-headers': 'Retry-After' };
  const st = { access: 'AT0', refresh: 'RT0', n: 0 };
  page.route(BASE + '/**', async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (u.pathname === '/oauth/token') { st.n += 1; st.access = 'AT' + (st.n + 100); st.refresh = 'RT' + st.n; return json(200, { access_token: st.access, refresh_token: st.refresh, token_type: 'Bearer', expires_in: 3600, scope: 'baseline.sync offline_access' }); }
    if (u.pathname === '/api/state') return json(200, { user: { id: 'u1', email: 'test@example.test', created: '2026-01-01T00:00:00.000Z' }, proposals: {} });
    if (u.pathname === '/api/coach/status') return json(200, STATUS_ON);
    if (u.pathname === '/api/proposals') return json(200, { proposals: [] });
    if (m === 'PUT' && u.pathname === '/api/cache') return json(200, { ok: true, stored: 0, removed: 0, dropped: 0, proposals_open: 0 });
    return json(404, { error: 'not_found' });
  });
}
async function login(page, provider) {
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



const PLAN = () => ({ goal: 'maingaining', homeInit: 2, t: 1000, blocks: [{ grp: 'Brust', rotate: [['Butterfly']] }, { grp: 'Rücken', rotate: [['Latzug', 'Rudern Kabel']] }],
  catalog: { Butterfly: { grp: 'Brust', sets: 2, rest: 60, warm: false, step: 2.5 }, Latzug: { grp: 'Rücken', sets: 2, rest: 60, warm: false }, 'Rudern Kabel': { grp: 'Rücken', sets: 2, rest: 60, warm: false } } });
const STUFEN = { geraete: [{ uebungen: ['Latzug', 'Rudern Kabel'], stufen: [5, 10, 15, 20, 25, 30], geraet: 'Kabelzug' }], quelle: 'Foto vom 22.11.' };
const card = (page) => co(page).locator('.prop');
const mitFoto = async (page, turns) => {
  await setMock(page, turns);
  await page.evaluate(async (png) => {
    await BL.ai.ask({ purpose: 'coach', chat: 'stf', system: 'Du bist der Coach.', tools: BL.tools.list(), messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png } }, { type: 'text', text: 'Lies die Stufen.' }] }] });
  }, PNG);
  return page.evaluate(() => window.__reqs);
};

test.describe('Baseline-Guthaben', () => {
  test('das Werkzeug steht in der gesendeten Liste (nicht auf der Sperrliste), Foto-Anhang sperrt es nicht', async ({ page }) => {
    const errors = await openApp(page); mockCloud(page); await login(page, 'baseline'); await grantConsent(page);
    await putDoc(page, 'config/plan', PLAN());
    await setMock(page, ['Antwort.']); await openCoach(page); await sendText(page, 'Hallo');
    await expect(co(page).locator('#msgs')).toContainText('Antwort.', { timeout: 15000 }); await idle(page);
    const tools = await page.evaluate(() => window.__reqs[0].tools);
    expect(tools).toContain('propose_geraetestufen');
    const reqs = await mitFoto(page, [{ toolCalls: [{ name: 'propose_geraetestufen', input: STUFEN }] }, 'Karte da.']);
    expect(reqs.length).toBe(2);
    expect(reqs[1].last).not.toContain('gesperrt');
    expect(await page.evaluate(async () => (await BL.guard.proposals.list()).filter((d) => d.tool === 'propose_geraetestufen').length)).toBe(1);
    expect(errors).toEqual([]);
  });
  test('Fremde Schreiber bleiben mit Foto gesperrt (set_config)', async ({ page }) => {
    await openApp(page); mockCloud(page); await login(page, 'baseline'); await grantConsent(page);
    const reqs = await mitFoto(page, [{ toolCalls: [{ name: 'set_config', input: { pfad: 'ai.tone', wert: 'locker' } }] }, 'Gesperrt.']);
    expect(reqs[1].last).toContain('gesperrt');
  });
});

test.describe('eigener Schlüssel: Karte, Übernehmen, Verwerfen', () => {
  test('Übernehmen schreibt die Stufen auf beide Übungen, Verwerfen ändert nichts', async ({ page }) => {
    const errors = await openApp(page); await grantConsent(page);
    await putDoc(page, 'config/plan', PLAN());
    await ask(page, [{ toolCalls: [{ name: 'propose_geraetestufen', input: STUFEN }] }, 'Vorgeschlagen.']);
    await expect(card(page)).toHaveAttribute('data-status', 'offen');
    await expect(card(page)).toContainText('Latzug');
    expect((await getDoc(page, 'config/plan')).catalog.Latzug.stack).toBeUndefined();
    await setMock(page, ['Danke.']);
    await card(page).locator('[data-act="apply"]').click();
    await expect(card(page)).toHaveAttribute('data-status', 'uebernommen', { timeout: 10000 });
    const pl = await getDoc(page, 'config/plan');
    for (const n of ['Latzug', 'Rudern Kabel']) { const c = pl.catalog[n]; expect(c.stufenQ, n).toBe('coach'); const L = c.stack || []; expect(L.length || c.step, n).toBeTruthy(); }
    expect(pl.catalog.Butterfly.step).toBe(2.5);
    /* Verwerfen: neuer Vorschlag mit anderen Stufen, nichts ändert sich */
    const vor = JSON.stringify((await getDoc(page, 'config/plan')).catalog);
    await ask(page, [{ toolCalls: [{ name: 'propose_geraetestufen', input: { geraete: [{ uebungen: ['Butterfly'], stufen: [4, 8, 12, 16] }] } }] }, 'Nochmal.']);
    const offen = card(page).filter({ has: page.locator('[data-act="apply"]') });
    await expect(offen).toHaveCount(1);
    await setMock(page, ['Okay.']);
    await offen.locator('[data-act="discard"]').click();
    await page.waitForTimeout(600);
    expect(JSON.stringify((await getDoc(page, 'config/plan')).catalog)).toBe(vor);
    expect(errors).toEqual([]);
  });
});

test('„Mit dem Coach einlesen“ im Blatt öffnet den Coach mit vorgefüllter Eingabe', async ({ page }) => {
  const errors = await openApp(page); await grantConsent(page);
  await page.evaluate(() => BL.nav.go('coach', { stufen: { namen: ['Latzug', 'Rudern Kabel'] } }));
  await page.waitForTimeout(800);
  const v = await co(page).locator('textarea, input[type=text]').first().inputValue().catch(() => '');
  expect(v).toContain('Latzug, Rudern Kabel');
  expect(errors).toEqual([]);
});
