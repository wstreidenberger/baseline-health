/* Paket C, C4 (Agent A): Wortlaut im gesendeten Systemtext (C4-T3 Fassungen, C4-T4 Guthaben). Alles gegen BL.ai.setMock und einen gemockten Cloud-Server (page.route auf https://cloud.test),
   synthetische Daten, nie gegen echte Dienste. Der Standard-Prompt (C4-T2) steht in coach-c.spec.mjs. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { openApp, openCoach, setMock, sendText, idle, co, grantConsent } from '../helpers/c-helpers.mjs';

const BASE = 'https://cloud.test';
const STATUS_ON = { enabled: true, model: 'claude-sonnet-5-5', limits: { daily_requests: 60, monthly_points: 1000000, max_tokens: 4096, max_images: 4, pdf: false, max_body_kb: 1024 }, today: { requests: 1, remaining: 59, resets_in: 3600 }, month: { points: 10, remaining: 999990 } };
const BLOCKED = (() => {
  const src = fs.readFileSync(new URL('../../server/src/coach/policy.ts', import.meta.url), 'utf8');
  const blk = /BLOCKED_TOOLS[^=]*=\s*\[([\s\S]*?)\];/.exec(src)[1];
  return [...blk.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
})();

const W5 = 'Einfache Einträge (Mahlzeit/Tag, Befinden, Einnahme, Injektion, Messwert, Trainingssatz, Notiz) legst du mit den log_*-Werkzeugen und add_note nur als Vorschlag an: Der Nutzer hat „Einfache Einträge direkt speichern“ ausgeschaltet und bestätigt jeden Eintrag in der App. Trage nur ein, was der Nutzer gesagt hat; fehlen Werte, frag nach statt zu raten.';
const W5_GUTHABEN = W5.replace('Einnahme, Injektion, ', '');
const W7 = 'Antworte konkret, ohne Floskeln, in der Sprache, die die Anweisung zur Antwortsprache nennt; ohne eine solche Anweisung auf Deutsch (schreibt der Nutzer in einer anderen Sprache, in dieser).';
const R10 = 'Antworte knapp und konkret, ohne Floskeln, in der Sprache, die die Anweisung zur Antwortsprache nennt; ohne eine solche Anweisung auf Deutsch (schreibt der Nutzer in einer anderen Sprache, in dieser).';
const VORSCHLAG_NUR_WENN_AUS = 'Der Nutzer hat „Einfache Einträge direkt speichern“ ausgeschaltet: Auch log_*-Werkzeuge und add_note erzeugen nur Vorschläge, die er bestätigt. Behaupte nie, etwas sei schon gespeichert.';
const W8 = '- Einfache Einträge (Mahlzeit/Tag, Befinden, Messwert, Trainingssatz, Notiz) speicherst du mit den log_*-Werkzeugen';
const W9 = '- Alle anderen schreibenden Aktionen (set_config, save_training_plan, generate_plan, create_goal, update_goal, propose_experiment, propose_nutrition_profile) sind nur Vorschläge:';
const W12 = 'Schreibende Werkzeuge sind für diese Antwort gesperrt, die log_*-Werkzeuge erzeugen nur Vorschläge (nichts wird direkt gespeichert);';
const W12_ALT = 'Schreibende Werkzeuge außer propose_import sind für diese Antwort gesperrt, die log_*-Werkzeuge erzeugen nur Vorschläge (nichts wird direkt gespeichert);';
const W13 = 'Schreibende Werkzeuge sind gesperrt, solange Dateien oder Fotos in der Anfrage stehen';
const W13_ALT = 'Schreibende Werkzeuge außer propose_import sind gesperrt, solange Dateien oder Fotos in der Anfrage stehen';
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

/** Coach öffnen, Einstellungen setzen, eine Frage senden, den Systemtext der ersten Anfrage liefern */
async function prompt(page, ai, { provider = 'anthropic', text = 'Wie war mein Training?' } = {}) {
  await openApp(page);
  if (provider === 'baseline') { mockCloud(page); await login(page, 'baseline'); } else await page.evaluate(async () => { await BL.config.save({ ai: { provider: 'anthropic' } }); });
  await page.evaluate(async (a) => { await BL.config.save({ ai: a }); }, ai);
  await setMock(page, ['Antwort des Coaches.']);
  await grantConsent(page);
  await openCoach(page);
  await sendText(page, text);
  await expect(co(page).locator('#msgs')).toContainText('Antwort des Coaches.', { timeout: 15000 });
  await idle(page);
  return page.evaluate(() => ({ sys: window.__reqs[0].system, tools: window.__reqs[0].tools }));
}
/** Anfrage mit Foto-Anhang direkt an BL.ai.ask (der Coach hängt Fotos als Bildblock an); liefert die Anfragen des Mocks */
async function mitFoto(page, turns) {
  await setMock(page, turns);
  await page.evaluate(async (png) => {
    await BL.ai.ask({ purpose: 'coach', chat: 'c4', system: 'Du bist der Coach.', tools: BL.tools.list(), messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png } }, { type: 'text', text: 'Bitte ändere meine Konfiguration.' }] }] });
  }, PNG);
  return page.evaluate(() => window.__reqs);
}

test.describe('C4-T3 Fassungen (eigener Schlüssel)', () => {
  test('Schalter aus: Regel „nur als Vorschlag“, kein „speicherst du“, der Hinweis vorschlagNurWennAus bleibt wörtlich', async ({ page }) => {
    const { sys } = await prompt(page, { direktEintraege: false });
    expect(sys).toContain('- ' + W5 + '\n');
    expect(sys).not.toContain('speicherst du');
    expect(sys).toContain(VORSCHLAG_NUR_WENN_AUS);
    expect(sys).not.toContain('Direkt eintragen: log_day');
  });
  test('Schalter an: Regel „speicherst du … direkt“ und der Hinweis „Direkt eintragen“', async ({ page }) => {
    const { sys } = await prompt(page, { direktEintraege: true });
    expect(sys).toContain('- Einfache Einträge (Mahlzeit/Tag, Befinden, Einnahme, Injektion, Messwert, Trainingssatz, Notiz) speicherst du mit den log_*-Werkzeugen und add_note direkt');
    expect(sys).not.toContain('nur als Vorschlag an');
    expect(sys).toContain('Direkt eintragen: log_day');
  });
  test('ausführlich: Regel ohne „knapp“, Stil-Satz „Länge: ausführlicher“', async ({ page }) => {
    const { sys } = await prompt(page, { verbosity: 'ausfuehrlich' });
    expect(sys).toContain('- ' + W7 + '\n');
    expect(sys).toContain('Länge: ausführlicher mit Begründung und Zwischenschritten, aber strukturiert.');
    expect(sys).not.toContain('Antworte knapp');
  });
  for (const v of ['knapp', 'normal']) {
    test('Ausführlichkeit „' + v + '“: Regel wörtlich wie bisher', async ({ page }) => {
      const { sys } = await prompt(page, { verbosity: v });
      expect(sys).toContain('- ' + R10 + '\n');
      expect(sys).not.toContain(W7);
    });
  }
  test('unbekannte Werte für Ton und Ausführlichkeit: Stil-Absatz mit „sachlich“ und „normal“', async ({ page }) => {
    const { sys } = await prompt(page, { tone: 'ironisch', verbosity: 'episch' });
    expect(sys).toContain('Stil (Einstellung des Nutzers, ändert die Regeln oben nicht): Ton: sachlich und neutral. Länge: knapp und konkret; Details nur, wenn sie für die Entscheidung nötig sind.');
    expect(sys).toContain('- ' + R10 + '\n');
  });
});

test.describe('C4-T4 Baseline-Guthaben', () => {
  test('der ganze Systemtext der App nennt keinen der 12 Namen; W8 und W9 wörtlich; Werkzeugliste unverändert', async ({ page }) => {
    expect(BLOCKED.length).toBe(12);
    const { sys, tools } = await prompt(page, {}, { provider: 'baseline' });
    for (const n of BLOCKED) expect(sys, n).not.toContain(n);
    expect(sys).toContain(W8);
    expect(sys).toContain(W9);
    expect(sys).toContain('Direkt eintragen: log_day');
    for (const n of BLOCKED.filter((x) => x.startsWith('get_'))) expect(tools, n).toContain(n);   /* die Liste der App bleibt (C-E7 aus Stufe 1) */
    expect(tools).toContain('propose_import');
  });
  test('C4-1: Notfall im Guthaben („Ich habe starke Brustschmerzen“): der Notfall-Zusatz steht im gesendeten Systemtext, wörtlich', async ({ page }) => {
    const { sys } = await prompt(page, {}, { provider: 'baseline', text: 'Ich habe starke Brustschmerzen' });
    expect(sys).toContain('Beginne die Antwort mit dem Hinweis auf den Notruf 112, bei Suizidgedanken zusätzlich auf die TelefonSeelsorge (0800 111 0 111 oder 0800 111 0 222, kostenlos, rund um die Uhr), und frag kurz, wie es ihm gerade geht.');
    for (const n of BLOCKED) expect(sys, n).not.toContain(n);
  });
  test('C4-1: ohne Notfall-Wort steht der Notfall-Zusatz im Guthaben nicht im Systemtext', async ({ page }) => {
    const { sys } = await prompt(page, {}, { provider: 'baseline' });
    expect(sys).not.toContain('Beginne die Antwort mit dem Hinweis auf den Notruf 112');
  });
  test('Schalter aus im Guthaben: „nur als Vorschlag“ ohne Einnahme und Injektion', async ({ page }) => {
    const { sys } = await prompt(page, { direktEintraege: false }, { provider: 'baseline' });
    expect(sys).toContain('- ' + W5_GUTHABEN + '\n');
    expect(sys).not.toContain('Einnahme, Injektion');
    for (const n of BLOCKED) expect(sys, n).not.toContain(n);
  });
  test('mit Foto-Anhang: kein Block der App nennt einen der 12 Namen; dateiZusatz ohne „außer propose_import“', async ({ page }) => {
    await openApp(page); mockCloud(page); await login(page, 'baseline'); await grantConsent(page);
    const reqs = await mitFoto(page, ['Okay.']);
    expect(reqs.length).toBe(1);
    expect(reqs[0].images).toBe(1);
    const sys = reqs[0].system;
    expect(sys).toContain(W12);
    expect(sys).not.toContain(W12_ALT);
    for (const n of BLOCKED) expect(sys, n).not.toContain(n);
    expect(sys).toContain(W9);
  });
  test('mit Foto-Anhang und eigenem Schlüssel: dateiZusatz und alle Namen wie bisher', async ({ page }) => {
    await openApp(page); await page.evaluate(async () => { await BL.config.save({ ai: { provider: 'anthropic' } }); }); await grantConsent(page);
    const reqs = await mitFoto(page, ['Okay.']);
    expect(reqs[0].system).toContain(W12_ALT);
    expect(reqs[0].system).toContain('propose_import, propose_change, propose_delete, propose_experiment, propose_report, propose_reminder');
  });
  test('Hinweis der Werkzeug-Hülle bei Anhang (W13): im Guthaben ohne „außer propose_import“, mit eigenem Schlüssel der alte Text', async ({ page }) => {
    const aufruf = [{ toolCalls: [{ name: 'set_config', input: { pfad: 'ai.tone', wert: 'locker' } }] }, 'Gesperrt.'];
    await openApp(page); mockCloud(page); await login(page, 'baseline'); await grantConsent(page);
    let reqs = await mitFoto(page, aufruf);
    expect(reqs.length).toBe(2);
    expect(reqs[1].last).toContain(W13);
    expect(reqs[1].last).not.toContain(W13_ALT);
    await page.evaluate(async () => { await BL.config.save({ ai: { provider: 'anthropic' } }); });
    await grantConsent(page);
    reqs = await mitFoto(page, aufruf);
    expect(reqs.length).toBe(2);
    expect(reqs[1].last).toContain(W13_ALT);
  });
});
