/* Stream-Zusammenbau der KI-Anbieter ohne Netzwerk (PLAN.md 8.1 C, Kriterium 6): fetch wird in der Seite ersetzt,
   die SSE-Texte werden bewusst in kleine Byte-Stücke zerlegt (auch mitten in Umlauten). Läuft im Browser, weil der Kern eine IIFE ist. */
import { test, expect } from '@playwright/test';
import { openApp, fakeKey } from '../helpers/c-helpers.mjs';

/** Ersetzt window.fetch: je Aufruf wird ein Eintrag aus window.__queue verbraucht, die Anfrage landet in window.__calls. */
async function installFetch(page, queue, chunk) {
  await page.evaluate(({ queue, chunk }) => {
    window.__queue = queue.slice();
    window.__calls = [];
    window.fetch = async (url, init) => {
      const body = init && init.body ? JSON.parse(init.body) : null;
      window.__calls.push({ url: String(url), method: (init && init.method) || 'GET', headers: Object.assign({}, init && init.headers), body });
      const q = window.__queue.shift();
      if (!q) throw new TypeError('kein Eintrag in der Warteschlange');
      if (q.netError) throw new TypeError(q.netError);
      const status = q.status || 200;
      if (q.json !== undefined) return new Response(JSON.stringify(q.json), { status, headers: { 'content-type': 'application/json' } });
      const bytes = new TextEncoder().encode(q.sse);
      const n = chunk || 9;
      const stream = new ReadableStream({
        async start(c) {
          for (let i = 0; i < bytes.length; i += n) { c.enqueue(bytes.slice(i, i + n)); await new Promise((r) => setTimeout(r, 0)); }
          c.close();
        }
      });
      return new Response(stream, { status, headers: { 'content-type': 'text/event-stream' } });
    };
  }, { queue, chunk });
}
const calls = (page) => page.evaluate(() => window.__calls);

/** OpenAI-Zeilen: Liste von Objekten -> "data: {...}\n\n" … "data: [DONE]" */
const oai = (chunks, crlf) => chunks.map((c) => 'data: ' + JSON.stringify(c)).join(crlf ? '\r\n\r\n' : '\n\n') + (crlf ? '\r\n\r\n' : '\n\n') + 'data: [DONE]\n\n';
const delta = (d, finish, extra) => Object.assign({ choices: [{ index: 0, delta: d, finish_reason: finish || null }] }, extra || {});
/** Anthropic-Ereignisse: [[event, objekt], …] */
const anth = (events) => events.map(([e, d]) => 'event: ' + e + '\ndata: ' + JSON.stringify(d) + '\n\n').join('');

async function useOpenAI(page) {
  await page.evaluate(async () => {
    await BL.config.save({ ai: { provider: 'openai', openai: { baseUrl: 'http://127.0.0.1:1234/v1', model: 'test-modell' } } });
    await BL.guard.consent.accept({ provider: 'openai' });
  });
}
async function useAnthropic(page) {
  await page.evaluate(async (k) => {
    await BL.config.save({ ai: { provider: 'anthropic' } });
    await BL.ai.setKey('anthropic', k);
    await BL.guard.consent.accept({ provider: 'anthropic' });
  }, fakeKey());
}

test.describe('OpenAI-kompatibel (LM Studio)', () => {
  test('Text mit <think> über Chunk-Grenzen, tool_calls nach index zusammengesetzt, Ergebnis als role:tool zurück', async ({ page }) => {
    await openApp(page);
    await useOpenAI(page);
    const round1 = oai([
      delta({ role: 'assistant', content: '<thi' }),
      delta({ content: 'nk>Ich überlege kurz, ob ich das Profil brauche.</th' }),
      delta({ content: 'ink>Ich schaue ' }),
      delta({ content: 'nach.' }),
      delta({ tool_calls: [{ index: 0, id: 'call_a', type: 'function', function: { name: 'get_profile', arguments: '' } }] }),
      delta({ tool_calls: [{ index: 1, id: 'call_b', type: 'function', function: { name: 'get_training', arguments: '{"da' } }] }),
      delta({ tool_calls: [{ index: 0, function: { arguments: '{}' } }] }),
      delta({ tool_calls: [{ index: 1, function: { arguments: 'ys": 7}' } }] }),
      /* manche Server melden hier „stop“ statt „tool_calls“: entscheidend sind die zusammengesetzten Aufrufe */
      delta({}, 'stop', { usage: { prompt_tokens: 12, completion_tokens: 5 } })
    ]);
    const round2 = oai([delta({ role: 'assistant', content: 'Alles gelesen, ' }), delta({ content: 'fertig äöü.' }, 'stop', { usage: { prompt_tokens: 40, completion_tokens: 6 } })], true);
    await installFetch(page, [{ sse: round1 }, { sse: round2 }]);
    const r = await page.evaluate(async () => {
      const seen = [];
      const out = await BL.ai.ask({ purpose: 'test', messages: [{ role: 'user', content: 'Hallo' }], tools: BL.tools.list(), onText: (e) => seen.push(e.text) });
      return { text: out.text, rounds: out.rounds, tools: out.tools, usage: out.usage, seen, stop: out.stop };
    });
    expect(r.rounds).toBe(2);
    expect(r.tools).toEqual([{ name: 'get_profile', ok: true }, { name: 'get_training', ok: true }]);
    expect(r.text).toBe('Ich schaue nach.\n\nAlles gelesen, fertig äöü.');
    expect(r.seen.join('|')).not.toMatch(/think|überlege/);                // <think>-Inhalt wird nie angezeigt
    expect(r.seen.length).toBeGreaterThan(3);
    expect(r.usage).toMatchObject({ input: 52, output: 11 });
    expect(r.stop).toBe('end_turn');

    const c = await calls(page);
    expect(c).toHaveLength(2);
    expect(c[0].url).toBe('http://127.0.0.1:1234/v1/chat/completions');
    expect(c[0].body).toMatchObject({ model: 'test-modell', stream: true });
    expect(c[0].body.messages[0].role).toBe('system');
    expect(c[0].body.tools[0]).toMatchObject({ type: 'function' });
    expect(c[0].body.tools.map((t) => t.function.name)).toEqual(expect.arrayContaining(['get_profile', 'get_training']));
    expect(c[0].headers.authorization).toBeUndefined();                      // lokaler Server ohne Schlüssel
    expect(c[0].body.temperature).toBeUndefined();
    // Runde 2: Assistentenzug mit beiden Aufrufen (ohne <think>) und zwei Werkzeug-Nachrichten mit denselben IDs
    const m = c[1].body.messages;
    const asst = m.find((x) => x.role === 'assistant');
    expect(asst.content).toBe('Ich schaue nach.');
    expect(asst.tool_calls.map((t) => [t.id, t.function.name, t.function.arguments])).toEqual([['call_a', 'get_profile', '{}'], ['call_b', 'get_training', '{"days":7}']]);
    const tools = m.filter((x) => x.role === 'tool');
    expect(tools.map((t) => t.tool_call_id)).toEqual(['call_a', 'call_b']);
    expect(typeof tools[0].content).toBe('string');
  });

  test('Bild als image_url-Data-URL; PDF wird für diesen Endpunkt abgelehnt', async ({ page }) => {
    await openApp(page);
    await useOpenAI(page);
    await installFetch(page, [{ sse: oai([delta({ content: 'Ein Bild.' }, 'stop')]) }]);
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const out = await page.evaluate(async (png) => {
      const r = await BL.ai.ask({ purpose: 'test', messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png } }, { type: 'text', text: 'Was siehst du?' }] }] });
      let err = null;
      try { await BL.ai.ask({ purpose: 'test', messages: [{ role: 'user', content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'AA==' } }] }] }); } catch (e) { err = { code: e.code, msg: BL.ai.humanError(e) }; }
      return { text: r.text, err };
    }, png);
    expect(out.text).toBe('Ein Bild.');
    expect(out.err.code).toBe('pdf_unsupported');
    expect(out.err.msg).toContain('PDF');
    const c = await calls(page);
    expect(c).toHaveLength(1);                                               // der PDF-Fall geht gar nicht erst raus
    const user = c[0].body.messages.filter((x) => x.role === 'user').pop();
    expect(user.content.find((p) => p.type === 'image_url').image_url.url).toMatch(/^data:image\/png;base64,/);
  });

  test('HTTP-Fehler und Stream-Fehler werden zu lesbaren Meldungen; Netzfehler nennt CORS', async ({ page }) => {
    await openApp(page);
    await useOpenAI(page);
    await installFetch(page, [
      { status: 404, json: { error: { message: 'model not found' } } },
      { sse: 'data: ' + JSON.stringify({ error: { message: 'Kontext zu lang', code: 400 } }) + '\n\n' },
      { netError: 'Failed to fetch' }
    ]);
    const errs = await page.evaluate(async () => {
      const o = [];
      for (let i = 0; i < 3; i++) {
        try { await BL.ai.ask({ purpose: 'test', messages: [{ role: 'user', content: 'x' }] }); o.push(null); }
        catch (e) { o.push({ code: e.code, msg: BL.ai.humanError(e) }); }
      }
      return o;
    });
    expect(errs[0].code).toBe('http_404');
    expect(errs[0].msg).toContain('404');
    expect(errs[1].code).toBe('http_400');
    expect(errs[1].msg).toContain('Kontext zu lang');
    expect(errs[2].code).toBe('network');
    expect(errs[2].msg).toContain('CORS');
  });

  test('Modellliste: GET /models', async ({ page }) => {
    await openApp(page);
    await useOpenAI(page);
    await installFetch(page, [{ json: { data: [{ id: 'qwen3-27b' }, { id: 'embed-x' }] } }]);
    const m = await page.evaluate(() => BL.ai.listModels('openai'));
    expect(m).toEqual(['qwen3-27b', 'embed-x']);
    expect((await calls(page))[0].url).toBe('http://127.0.0.1:1234/v1/models');
  });
});

test.describe('Anthropic Messages API', () => {
  test('SSE: thinking + redacted_thinking + Text + tool_use (input_json_delta); Rückgabe unverändert und in Reihenfolge', async ({ page }) => {
    await openApp(page);
    await useAnthropic(page);
    const round1 = anth([
      ['message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', content: [], model: 'claude-sonnet-5-5', usage: { input_tokens: 25, output_tokens: 1 } } }],
      ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }],
      ['ping', { type: 'ping' }],
      ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Ich sollte das Profil lesen.' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'EqQBCgIYAhIM' } }],
      ['content_block_stop', { type: 'content_block_stop', index: 0 }],
      ['content_block_start', { type: 'content_block_start', index: 1, content_block: { type: 'redacted_thinking', data: 'EmwKAhgBEgy3va3pzix' } }],
      ['content_block_stop', { type: 'content_block_stop', index: 1 }],
      ['content_block_start', { type: 'content_block_start', index: 2, content_block: { type: 'text', text: '' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 2, delta: { type: 'text_delta', text: 'Ich lese ' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 2, delta: { type: 'text_delta', text: 'dein Profil äöü.' } }],
      ['content_block_stop', { type: 'content_block_stop', index: 2 }],
      ['content_block_start', { type: 'content_block_start', index: 3, content_block: { type: 'tool_use', id: 'toolu_01A', name: 'get_training', input: {} } }],
      ['content_block_delta', { type: 'content_block_delta', index: 3, delta: { type: 'input_json_delta', partial_json: '' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 3, delta: { type: 'input_json_delta', partial_json: '{"da' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 3, delta: { type: 'input_json_delta', partial_json: 'ys": 14}' } }],
      ['content_block_stop', { type: 'content_block_stop', index: 3 }],
      ['message_delta', { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 60 } }],
      ['message_stop', { type: 'message_stop' }]
    ]);
    const round2 = anth([
      ['message_start', { type: 'message_start', message: { id: 'msg_2', role: 'assistant', content: [], usage: { input_tokens: 80, output_tokens: 1, cache_read_input_tokens: 20 } } }],
      ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Fertig.' } }],
      ['content_block_stop', { type: 'content_block_stop', index: 0 }],
      ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 4 } }],
      ['message_stop', { type: 'message_stop' }]
    ]);
    await installFetch(page, [{ sse: round1 }, { sse: round2 }], 11);
    const r = await page.evaluate(async () => {
      const seen = [];
      const out = await BL.ai.ask({ purpose: 'test', messages: [{ role: 'user', content: 'Hallo' }], tools: BL.tools.list(), onText: (e) => seen.push(e.delta) });
      return { text: out.text, rounds: out.rounds, usage: out.usage, tools: out.tools, deltas: seen };
    });
    expect(r.text).toBe('Ich lese dein Profil äöü.\n\nFertig.');
    expect(r.deltas.slice(0, 2)).toEqual(['Ich lese ', 'dein Profil äöü.']);
    expect(r.tools).toEqual([{ name: 'get_training', ok: true }]);
    expect(r.usage).toMatchObject({ input: 105, output: 64, cacheRead: 20 });

    const c = await calls(page);
    expect(c).toHaveLength(2);
    expect(c[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(c[0].method).toBe('POST');
    expect(c[0].headers['anthropic-version']).toBe('2026-10-21');
    expect(c[0].headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(c[0].headers['x-api-key']).toBe(fakeKey());
    expect(c[0].body).toMatchObject({ model: 'claude-sonnet-5-5', stream: true, max_tokens: 16000 });
    for (const k of ['temperature', 'top_p', 'top_k']) expect(c[0].body[k]).toBeUndefined();
    expect(c[0].body.system.at(-1).cache_control).toEqual({ type: 'ephemeral' });
    expect(c[0].body.tools.find((t) => t.name === 'get_training').input_schema.type).toBe('object');
    // Runde 2: Assistentenzug exakt in Originalreihenfolge, danach tool_result mit passender ID
    const msgs = c[1].body.messages;
    const asst = msgs[msgs.length - 2], user = msgs[msgs.length - 1];
    expect(asst.role).toBe('assistant');
    expect(asst.content).toEqual([
      { type: 'thinking', thinking: 'Ich sollte das Profil lesen.', signature: 'EqQBCgIYAhIM' },
      { type: 'redacted_thinking', data: 'EmwKAhgBEgy3va3pzix' },
      { type: 'text', text: 'Ich lese dein Profil äöü.' },
      { type: 'tool_use', id: 'toolu_01A', name: 'get_training', input: { days: 14 } }
    ]);
    expect(user.role).toBe('user');
    expect(user.content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'toolu_01A' });
  });

  test('Fehler: 401 (Text), 529 mit einer Wiederholung, Stream-Fehler overloaded_error, abgeschnittene Antwort (max_tokens)', async ({ page }) => {
    await openApp(page);
    await useAnthropic(page);
    const ok = anth([
      ['message_start', { type: 'message_start', message: { usage: { input_tokens: 3, output_tokens: 1 } } }],
      ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Nach Wiederholung.' } }],
      ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 5 } }]
    ]);
    const cut = anth([
      ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Halber Satz' } }],
      ['message_delta', { type: 'message_delta', delta: { stop_reason: 'max_tokens' }, usage: { output_tokens: 16000 } }]
    ]);
    await installFetch(page, [
      { status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } },
      { status: 529, json: { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } } },
      { sse: ok },
      { sse: anth([['error', { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]]) },
      { sse: cut }
    ]);
    const out = await page.evaluate(async () => {
      const res = [];
      const ask = () => BL.ai.ask({ purpose: 'test', messages: [{ role: 'user', content: 'x' }] });
      try { await ask(); } catch (e) { res.push({ code: e.code, msg: BL.ai.humanError(e) }); }
      res.push({ text: (await ask()).text });
      try { await ask(); } catch (e) { res.push({ code: e.code }); }
      const t = await ask();
      res.push({ text: t.text, truncated: t.truncated, stop: t.stop });
      return res;
    });
    expect(out[0].code).toBe('http_401');
    expect(out[0].msg).toContain('Schlüssel');
    expect(out[1].text).toBe('Nach Wiederholung.');
    expect(out[2].code).toBe('http_529');
    expect(out[3].truncated).toBe(true);
    expect(out[3].stop).toBe('max_tokens');
    expect(out[3].text).toContain('Halber Satz');
    expect(out[3].text).toContain('abgeschnitten');
    expect(await page.evaluate(() => window.__calls.length)).toBe(5);
  });

  test('Modellliste mit Seitenblättern (has_more/after_id)', async ({ page }) => {
    await openApp(page);
    await useAnthropic(page);
    await installFetch(page, [
      { json: { data: [{ id: 'claude-opus-5-5' }, { id: 'claude-sonnet-5-5' }], has_more: true, last_id: 'claude-sonnet-5-5' } },
      { json: { data: [{ id: 'claude-haiku-5-5' }], has_more: false, last_id: 'claude-haiku-5-5' } }
    ]);
    const m = await page.evaluate(() => BL.ai.listModels('anthropic'));
    expect(m).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
    const c = await calls(page);
    expect(c[0].url).toContain('/v1/models?limit=100');
    expect(c[1].url).toContain('after_id=claude-sonnet-5-5');
  });
});

test.describe('SSE-Zerlegung', () => {
  test('CRLF, Kommentarzeilen, mehrzeilige data-Felder, Rest ohne Leerzeile', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const ev = [];
      let rest = BL.ai._t.splitSSE(': keep-alive\r\n\r\nevent: a\r\ndata: eins\r\ndata: zwei\r\n\r\ndata: {"x":1}\n\nda', (e) => ev.push(e));
      return { ev, rest };
    });
    expect(r.ev).toEqual([{ event: 'a', data: 'eins\nzwei' }, { event: '', data: '{"x":1}' }]);
    expect(r.rest).toBe('da');
  });

  test('think-Filter: Tags über Chunk-Grenzen, unvollständiges Ende, strip', async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const f = BL.ai._t.thinkFilter();
      let out = '';
      ['A <th', 'ink>geheim', ' noch</thi', 'nk> B', ' <', 'b>fett'].forEach((p) => { out += f(p); });
      out += f('', true);
      return { out, strip: BL.ai._t.stripThink('Ich denke nach.</think>\n\nAntwort'), plain: BL.ai._t.stripThink('  Antwort ohne Tags') };
    });
    expect(r.out).not.toMatch(/geheim|noch/);
    expect(r.out.startsWith('A ')).toBe(true);
    expect(r.out).toContain(' B');
    expect(r.out).toContain('<b>fett');
    expect(r.strip).toBe('Antwort');                                         // Vorlage setzt <think> selbst, im Stream kommt nur </think>
    expect(r.plain).toBe('Antwort ohne Tags');
  });
});
