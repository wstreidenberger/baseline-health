/* Simuliertes window.claude für die Tests des Artifact-Ziels (PLAN-ARTIFACT 9.1).
   Aufruf: await page.addInitScript(fakeClaudeInit, opts)   (vor jedem Skript der Seite; die Funktion wird serialisiert und läuft im Browser)
   opts = {seed: <Export-JSON {collections:{coll:{id:daten}}}> | null, sample: bool, images: bool, tools: bool, mcp: null | {auth?: string}, db: bool, downloads: bool, permissions: bool}
   Nachgebildet nach den Typdefinitionen der Laufzeit 0.2.67 (db, sample, mcp, downloads, permissions): strenge Pfadgrammatik, nur die neun Operatoren
   (keine Kurzformen), Abfrageergebnisse ohne forEach, tief eingefrorene data(), Dokumente über 256 KiB werden abgelehnt, ein Schreibvorgang je Dokument zur Zeit.
   Beobachtung für Tests: window.__claudeWrites, __claudeViolations, __claudeStats, __sampleCalls, __sampleToolResults, __mcpCalls, __downloads.
   mcp.drive === false: Server "Google Drive" nicht verbunden; mcp.driveAuth: authStatus dieses Servers. Dateien (Health-Sync-Blutdruck-CSV): window.__driveFiles = [{id, name, content, modified?, fail?}] (Standard: keine); window.__driveFail ({code}: alle Drive-Aufrufe werfen); window.__permState (Antwort von permissions.state(name), Standard 'granted').
   window.__ghSleep = [Sitzung im Google-Health-Format] ersetzt die synthetischen Schlafsitzungen von get_sleep_range (gefiltert nach dateOfSleep im angefragten Zeitraum); z. B. test/fixtures/sleep-nights.json.
   Steuerung: window.__dbUnbestaetigt (true: alle Lesungen melden fromCache/hasPendingWrites wie ein Gerätespeicher ohne Serverbestätigung), window.__sampleScript, __sampleFail, __mcpFail, __downloadsFail, __dbFail, __dbHang (Aufrufe hängen für immer). Echte Daten gelangen nur über opts.seed (Aufrufer liest BL_REAL_EXPORT). */
export function fakeClaudeInit(opts) {
  opts = opts || {};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const W = window;
  W.__claudeWrites = []; W.__claudeViolations = []; W.__claudeStats = { calls: 0, maxActive: 0, snapshots: 0, maxSubs: 0, subsRejected: 0 };
  W.__sampleCalls = []; W.__sampleToolResults = []; W.__mcpCalls = []; W.__downloads = [];
  const err = (code, message) => ({ code, message: message || code });

  /* ---------- db ---------- */
  const SEG = /^[A-Za-z0-9_\-.~:@+]+$/;
  const store = new Map();   // Dokumentpfad -> JSON-Text
  let seeded = false;
  try {
    const saved = sessionStorage.getItem('__fakeDb');
    if (saved) { JSON.parse(saved).forEach(([k, v]) => store.set(k, v)); seeded = true; }
  } catch (e) { /* weiter mit Seed */ }
  if (!seeded && opts.seed && opts.seed.collections) {
    for (const [coll, docs] of Object.entries(opts.seed.collections)) for (const [id, d] of Object.entries(docs)) store.set(coll + '/' + id, JSON.stringify(d));
  }
  let saveT = null;
  function saveNow() {
    try { sessionStorage.setItem('__fakeDb', JSON.stringify([...store.entries()])); W.__fakeDbPersistFailed = false; } catch (e) { W.__fakeDbPersistFailed = true; }
  }
  function persist() { if (opts.persist === false) return; clearTimeout(saveT); saveT = setTimeout(saveNow, 120); }
  W.addEventListener('pagehide', saveNow);
  W.__fakeDbSave = saveNow;

  function deepFreeze(o) { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; }
  function segs(p, wantDoc) {
    if (typeof p !== 'string' || !p) throw new TypeError('Pfad fehlt');
    const s = p.split('/');
    if (s.length > 16 || p.length > 1000) throw new TypeError('Pfad zu lang: ' + p);
    s.forEach((x) => { if (!x || x === '.' || x === '..' || x.length > 200 || !SEG.test(x)) throw new TypeError('Ungültiges Segment "' + x + '" in ' + p); });
    if (wantDoc && s.length % 2) throw new TypeError('Dokumentpfad braucht eine gerade Segmentzahl: ' + p);
    if (!wantDoc && s.length % 2 === 0) throw new TypeError('Collection-Pfad braucht eine ungerade Segmentzahl: ' + p);
    return s;
  }
  let active = 0;
  async function io(fn) {
    W.__claudeStats.calls++;
    active++; W.__claudeStats.maxActive = Math.max(W.__claudeStats.maxActive, active);
    try {
      await sleep(2);
      if (active > 14) throw err('resource_exhausted', 'zu viele gleichzeitige Aufrufe');
      if (W.__dbHang) await new Promise(() => {});   /* 02.12.: Aufruf kommt nie zurück (schlechtes Netz im Gym) */
      const f = W.__dbFail;
      if (f && f.code && (f.times == null || f.times > 0)) { if (f.times != null) f.times--; throw err(f.code, 'simuliert'); }
      return fn();
    } finally { active--; }
  }
  const writing = new Set();
  async function write(op, path, fn) {
    if (writing.has(path)) W.__claudeViolations.push({ op, path, grund: 'gleichzeitiger Schreibvorgang auf dasselbe Dokument' });
    writing.add(path);
    try { return await io(() => { const r = fn(); W.__claudeWrites.push({ op, path, t: Date.now() }); persist(); notify(path); return r; }); }
    finally { writing.delete(path); }
  }
  function snapOf(path, json) {
    const exists = json != null;
    return { id: path.split('/').pop(), exists, data: () => (exists ? deepFreeze(JSON.parse(json)) : undefined), metadata: { fromCache: !!W.__dbUnbestaetigt, hasPendingWrites: !!W.__dbUnbestaetigt } };
  }
  function cmp(a, b) { if (a === b) return 0; if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : 1; return String(a) < String(b) ? -1 : 1; }
  function matchF(v, op, x) {
    const jeq = (p, q) => JSON.stringify(p) === JSON.stringify(q);
    switch (op) {
      case '==': return jeq(v, x);
      case '!=': return !jeq(v, x);
      case '<': return v != null && typeof v === typeof x && cmp(v, x) < 0;
      case '<=': return v != null && typeof v === typeof x && cmp(v, x) <= 0;
      case '>': return v != null && typeof v === typeof x && cmp(v, x) > 0;
      case '>=': return v != null && typeof v === typeof x && cmp(v, x) >= 0;
      case 'in': return Array.isArray(x) && x.some((y) => jeq(v, y));
      case 'not-in': return Array.isArray(x) && !x.some((y) => jeq(v, y));
      case 'array-contains': return Array.isArray(v) && v.some((y) => jeq(y, x));
      default: return false;
    }
  }
  const OPS = ['==', '!=', '<', '<=', '>', '>=', 'in', 'not-in', 'array-contains'];
  function runQuery(coll, q) {
    const n = coll.split('/').length + 1, pre = coll + '/';
    let rows = [];
    for (const [k, v] of store) {
      if (!k.startsWith(pre) || k.split('/').length !== n) continue;
      rows.push([k, v, JSON.parse(v)]);
    }
    q.filters.forEach((f) => { rows = rows.filter((r) => matchF(r[2][f.field], f.op, f.value)); });
    if (q.order) {
      const dir = q.order.dir === 'desc' ? -1 : 1, f = q.order.field;
      rows.sort((a, b) => {
        const x = a[2][f], y = b[2][f];
        if (x === undefined && y === undefined) return a[0] < b[0] ? -1 : 1;
        if (x === undefined) return 1;
        if (y === undefined) return -1;
        return cmp(x, y) * dir || (a[0] < b[0] ? -1 : 1);
      });
    } else rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (q.limit) rows = rows.slice(0, q.limit);
    return rows.map((r) => snapOf(r[0], r[1]));
  }
  function qsnap(docs) { return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: !!W.__dbUnbestaetigt, hasPendingWrites: !!W.__dbUnbestaetigt } }; }

  const listeners = new Set();
  function notify(path) { listeners.forEach((l) => { if (l.watch(path)) setTimeout(() => { if (listeners.has(l)) l.fire(); }, 3); }); }
  function subscribe(watch, fire, error) {
    if (listeners.size >= 64) { W.__claudeStats.subsRejected++; setTimeout(() => error && error(err('resource_exhausted', 'zu viele Abos')), 1); return () => {}; }
    const l = { watch, fire };
    listeners.add(l); W.__claudeStats.snapshots++;
    W.__claudeStats.maxSubs = Math.max(W.__claudeStats.maxSubs, listeners.size);
    setTimeout(() => { if (listeners.has(l)) l.fire(); }, 5);
    return () => listeners.delete(l);
  }

  function query(coll, q) {
    const mk = (nq) => query(coll, nq);
    return {
      where(field, op, value) {
        if (OPS.indexOf(op) < 0) throw new TypeError('Unbekannter Operator: ' + op);
        return mk({ ...q, filters: q.filters.concat([{ field, op, value }]) });
      },
      orderBy(field, dir) {
        if (q.order) throw new TypeError('Höchstens ein orderBy');
        if (dir != null && dir !== 'asc' && dir !== 'desc') throw new TypeError('Richtung: asc oder desc');
        return mk({ ...q, order: { field, dir: dir || 'asc' } });
      },
      limit(n) {
        if (!Number.isInteger(n) || n < 1 || n > 1000) throw new TypeError('limit: 1 bis 1000, nicht ' + n);
        return mk({ ...q, limit: n });
      },
      async get() {
        if (q.filters.length > 10) throw err('invalid_argument', 'zu viele Filter');
        return io(() => qsnap(runQuery(coll, q)));
      },
      onSnapshot(next, error) {
        const pre = coll + '/', n = coll.split('/').length + 1;
        return subscribe((p) => p.startsWith(pre) && p.split('/').length === n, () => next(qsnap(runQuery(coll, q))), error);
      }
    };
  }
  function collection(path) {
    segs(path, false);
    const base = query(path, { filters: [] });
    return Object.assign(base, {
      path, id: path.split('/').pop(),
      doc(id) { return doc(path + '/' + (id == null ? 'a' + Math.random().toString(36).slice(2, 12) : id)); },
      async add(data) { const d = this.doc(); await d.set(data); return d; }
    });
  }
  function checkBody(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw err('invalid_argument', 'Dokument muss ein Objekt sein');
    const json = JSON.stringify(data);
    if (json.length > 262144) throw err('invalid_argument', 'Dokument über 256 KiB');
    return json;
  }
  function doc(path) {
    segs(path, true);
    return {
      id: path.split('/').pop(), path,
      async get() { return io(() => snapOf(path, store.get(path))); },
      async set(data) {
        const json = checkBody(data);
        return write('set', path, () => { store.set(path, json); });
      },
      async update(data) {
        const json = checkBody(data);
        return write('update', path, () => {
          const cur = store.get(path);
          if (cur == null) throw err('invalid_argument', 'Dokument existiert nicht: ' + path);
          const merge = (a, b) => { const o = { ...a }; Object.keys(b).forEach((k) => { o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? merge(o[k], b[k]) : b[k]; }); return o; };
          store.set(path, JSON.stringify(merge(JSON.parse(cur), JSON.parse(json))));
        });
      },
      async delete() { return write('delete', path, () => { store.delete(path); }); },
      onSnapshot(next, error) { return subscribe((p) => p === path, () => next(snapOf(path, store.get(path))), error); },
      collection(sub) { return collection(path + '/' + sub); }
    };
  }
  const dbNs = Object.freeze({ doc, collection });
  W.__fakeDbDump = () => { const o = {}; for (const [k, v] of store) { const i = k.indexOf('/'); (o[k.slice(0, i)] || (o[k.slice(0, i)] = {}))[k.slice(i + 1)] = JSON.parse(v); } return o; };
  W.__fakeDbCount = (coll) => { let n = 0; for (const k of store.keys()) if (k.startsWith(coll + '/')) n++; return n; };

  /* ---------- sample ---------- */
  const chunk3 = (t) => { const a = Math.ceil(t.length / 3); return [t.slice(0, a), t.slice(a, 2 * a), t.slice(2 * a)].filter(Boolean); };
  async function sample(input, o) {
    o = o || {};
    if (W.__sampleFail) throw { ...W.__sampleFail, message: W.__sampleFail.message || W.__sampleFail.code };
    let turns;
    if (typeof input === 'string') turns = [{ role: 'user', content: input }];
    else if (Array.isArray(input)) turns = input;
    else throw err('invalid_request', 'input: String oder Turns');
    if (!turns.length || turns[0].role !== 'user' || turns[turns.length - 1].role !== 'user') throw err('invalid_request', 'Turns müssen mit user beginnen und enden');
    if (turns.some((t) => typeof t.content !== 'string')) throw err('invalid_request', 'content nur als Text');
    const imgs = o.images ? (o.images instanceof Blob ? [o.images] : Array.from(o.images)) : [];
    if (imgs.length && !opts.images) throw err('images_unavailable', 'Bilder nicht verfügbar');
    if (o.tools && o.tools.length && !opts.tools) throw err('tools_unavailable', 'Werkzeuge nicht verfügbar');
    const tools = o.tools || [];
    W.__sampleCalls.push({ turns: JSON.parse(JSON.stringify(turns)), cache: o.cache, modelTier: o.modelTier || 'default', images: imgs.length, tools: tools.map((t) => t.name), hasSignal: !!o.signal, hasOnText: typeof o.onText === 'function' });
    const script = (W.__sampleScript && W.__sampleScript.length ? W.__sampleScript.splice(0) : null) || ['Antwort von Claude (simuliert).'];
    const gap = W.__sampleDelay == null ? 12 : W.__sampleDelay;
    let text = '';
    const emit = async (piece) => {
      for (const c of chunk3(piece)) {
        if (o.signal && o.signal.aborted) throw err('cancelled', 'abgebrochen');
        text += c; if (o.onText) o.onText({ text, delta: c });
        await sleep(gap);
      }
    };
    for (const step of script) {
      if (o.signal && o.signal.aborted) throw err('cancelled', 'abgebrochen');
      if (typeof step === 'string') { await emit((text ? '\n\n' : '') + step); continue; }
      if (step && step.tool) {
        const t = tools.find((x) => x.name === step.tool);
        if (!t) { W.__sampleToolResults.push({ name: step.tool, error: 'unbekanntes Werkzeug' }); continue; }
        try {
          const result = await t.execute(step.input || {}, { signal: o.signal });
          W.__sampleToolResults.push({ name: step.tool, input: step.input || {}, result, bytes: JSON.stringify(result === undefined ? null : result).length });
        } catch (e) { W.__sampleToolResults.push({ name: step.tool, input: step.input || {}, error: (e && e.message) || String(e) }); }
      }
    }
    return { text, truncated: false, modelTierApplied: o.modelTier || 'default' };
  }
  sample.limits = async () => ({
    maxPromptBytes: 262144,
    tools: opts.tools ? { maxCount: 32 } : undefined,
    images: opts.images ? { maxCount: 6, maxInputBytes: 20e6, mediaTypes: ['image/jpeg', 'image/png'] } : undefined
  });
  sample.json = async (input, o) => JSON.parse((await sample(input, o)).text);
  Object.freeze(sample);

  /* ---------- mcp (Google Health) ---------- */
  const GH_TOOLS = ['get_sleep_range', 'get_heart_rate_range', 'get_hrv', 'get_activity_timeseries', 'get_body_log', 'get_respiratory_rate', 'get_spo2', 'get_skin_temperature', 'get_heart_rate_intraday'];
  const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const dayList = (a, b) => { const o = []; for (let d = a; d <= b && o.length < 400; d = addDays(d, 1)) o.push(d); return o; };
  const hash = (d) => { let h = 0; for (const c of d) h = (h * 31 + c.charCodeAt(0)) % 997; return h; };
  function ghPayload(tool, input) {
    const a = input.start, b = input.end;
    const ds = a && b ? dayList(a, b) : [];
    const sub = (d, k) => hash(d) % k;
    switch (tool) {
      case 'get_heart_rate_range': return { days: ds.map((d) => ({ dateTime: d, value: { restingHeartRate: 54 + sub(d, 6) } })) };
      case 'get_hrv': return { days: ds.map((d) => ({ dateTime: d, value: { dailyRmssd: 38 + sub(d, 9), deepRmssd: 46 + sub(d, 7) } })) };
      case 'get_activity_timeseries':
        return { points: ds.map((d) => ({ dateTime: d, value: input.resource === 'calories' ? 2300 + sub(d, 400) : 6500 + sub(d, 3000) })) };
      case 'get_body_log': return { weight: ds.filter((d) => sub(d, 3) === 0).map((d) => ({ date: d, time: '07:30:00', weight: 80 + sub(d, 10) / 10 })), fat: [] };
      case 'get_respiratory_rate': return { days: ds.map((d) => ({ dateTime: d, value: { breathingRate: 14 + sub(d, 20) / 10 } })) };
      case 'get_spo2': return { days: ds.map((d) => ({ dateTime: d, value: { avg: 95 + sub(d, 3), min: 92, max: 99 } })) };
      case 'get_skin_temperature': return { days: ds.map((d) => ({ dateTime: d, value: { nightlyRelative: (sub(d, 11) - 5) / 10 } })) };
      case 'get_sleep_range':
        if (Array.isArray(W.__ghSleep)) return { sleep: JSON.parse(JSON.stringify(W.__ghSleep.filter((s) => s.dateOfSleep >= a && s.dateOfSleep <= b))) };
        return { sleep: ds.map((d) => ({
          startTime: addDays(d, -1) + 'T22:50:00.000+01:00', endTime: d + 'T06:40:00.000+01:00', dateOfSleep: d, minutesAsleep: 420 + sub(d, 20), efficiency: 90,
          levels: { summary: { deep: { minutes: 70 }, rem: { minutes: 90 }, light: { minutes: 260 }, wake: { minutes: 30 } } }
        })) };
      case 'get_heart_rate_intraday': {
        const d = input.date, pts = [];
        for (let m = 6 * 60; m < 22 * 60; m++) {
          const h = Math.floor(m / 60), mi = m % 60;
          const ts = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), h, mi).getTime();
          pts.push({ time: String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0') + ':00', ts, value: 60 + Math.round(15 * Math.sin(m / 40)) + sub(d, 5) });
        }
        return { points: pts };
      }
      default: throw err('tool_error', 'Unbekanntes Werkzeug: ' + tool);
    }
  }
  /* Server "Google Drive" (Blutdruck-CSV von Health Sync): window.__driveFiles = [{id, name, content (Klartext), modified?, fail?: {code, message?}}], Standard: leer.
     search_files liefert nur Treffer, wenn die Anfrage die Ordner-ID enthält; download_file_content liefert {content: Base64} und wirft "File not found" für unbekannte IDs (veraltete Datei-IDs). */
  const DRIVE_FOLDER = '1WrZvtjfUO1iqGMZehuqgr9P1r-rqW6Xx';
  const b64 = (t) => btoa(unescape(encodeURIComponent(t)));
  const mcpNs = Object.freeze({
    async listTools(server) {
      if (W.__mcpFail) throw { ...W.__mcpFail, message: W.__mcpFail.message || W.__mcpFail.code };
      const auth = (opts.mcp && opts.mcp.auth) || 'connected';
      const connected = !(opts.mcp && opts.mcp.disconnected);
      const dr = !(opts.mcp && opts.mcp.drive === false);
      return { servers: [{ server: 'Google Health', kind: 'connector', authStatus: auth, tools: connected ? GH_TOOLS.map((name) => ({ name })) : [] },
        { server: 'Google Drive', kind: 'connector', authStatus: (opts.mcp && opts.mcp.driveAuth) || 'connected', tools: dr ? [{ name: 'search_files' }, { name: 'download_file_content' }] : [] }].filter((s) => !server || s.server === server) };
    },
    async callTool(server, tool, input, o) {
      W.__mcpCalls.push({ server, tool, input: JSON.parse(JSON.stringify(input || {})), t: Date.now() });
      await sleep(4);
      if (W.__mcpFail) throw { ...W.__mcpFail, message: W.__mcpFail.message || W.__mcpFail.code };
      if (server === 'Google Drive') {
        if (opts.mcp && opts.mcp.drive === false) throw err('server_not_connected', server);
        const files = W.__driveFiles || [];
        if (W.__driveFail) throw { ...W.__driveFail, message: W.__driveFail.message || W.__driveFail.code };   /* nur Drive-Aufrufe scheitern lassen: {code, message?} */
        if (tool === 'search_files') {
          const q = String((input || {}).query || '');
          const hits = q.includes(DRIVE_FOLDER) ? files.filter((f) => f.name.toLowerCase().includes('blutdruck')) : [];
          return { content: [], payload: { files: hits.map((f) => ({ id: f.id, title: f.name, mimeType: 'text/csv', modifiedTime: f.modified || '2026-11-08T05:00:00Z' })) } };
        }
        if (tool === 'download_file_content') {
          const f = files.find((x) => x.id === (input || {}).fileId);
          if (!f) throw err('tool_error', 'File not found: ' + (input || {}).fileId);
          if (f.fail) throw { ...f.fail, message: f.fail.message || f.fail.code };
          return { content: [], payload: { content: b64(f.content), mimeType: 'text/csv' } };
        }
        throw err('tool_error', 'Unbekanntes Werkzeug: ' + tool);
      }
      /* Server "Baseline" (05.12.2026, volle Einheiten der Handy-App): window.__apkSessions = [Einheiten], Antwort als Text-Inhalt wie ein entfernter MCP-Server */
      if (server === 'Baseline') {
        if (tool !== 'get_training_sessions') throw err('tool_error', 'Unbekanntes Werkzeug: ' + tool);
        if (W.__apkFail) throw { ...W.__apkFail, message: W.__apkFail.message || W.__apkFail.code };
        const seit = (input || {}).seit || '';
        const list = (W.__apkSessions || []).filter((x) => !seit || x.date >= seit);
        return { content: [{ type: 'text', text: JSON.stringify({ tage: 14, anzahl: list.length, sessions: list, stand: '2026-11-04T10:00:00Z' }) }] };
      }
      if (server !== 'Google Health') throw err('server_not_found', server);
      if (GH_TOOLS.indexOf(tool) < 0) throw err('tool_error', 'Unbekanntes Werkzeug: ' + tool);
      return { content: [], payload: ghPayload(tool, input || {}) };
    }
  });

  /* ---------- downloads, permissions, user ---------- */
  const downloadsNs = Object.freeze({
    async save(req) {
      if (W.__downloadsFail) throw { ...W.__downloadsFail, message: W.__downloadsFail.message || W.__downloadsFail.code };
      if (!req || typeof req.filename !== 'string' || !req.filename) throw err('bad_request', 'filename fehlt');
      const ext = (req.filename.split('.').pop() || '').toLowerCase();
      if (['gif', 'png', 'jpg', 'jpeg', 'webp', 'mp4', 'webm', 'txt', 'json', 'md', 'docx', 'pptx', 'epub', 'csv', 'ttf', 'html', 'svg', 'pdf', 'xlsx', 'zip'].indexOf(ext) < 0) throw err('rejected_extension', ext);
      const d = req.data;
      const bytes = typeof d === 'string' ? new TextEncoder().encode(d).length : d && d.size != null ? d.size : d && d.byteLength != null ? d.byteLength : 0;
      if (!bytes) throw err('bad_request', 'leere Daten');
      const text = typeof d === 'string' ? d : d instanceof Blob ? await d.text() : null;
      W.__downloads.push({ filename: req.filename, bytes, text: text == null ? null : text.length > 40e6 ? null : text });
      return { status: 'saved' };
    }
  });
  const permissionsNs = Object.freeze({
    async state(name) { return name ? (W.__permState || 'granted') : {}; },
    async request(names) { const m = new Map(); (names || []).forEach((n) => m.set(n, 'granted')); return m; },
    async manage() { W.__permissionsManaged = (W.__permissionsManaged || 0) + 1; }
  });
  const userNs = Object.freeze({ id: async () => 'u1', me: async () => ({ id: 'u1' }), isOwner: () => true, canEdit: () => true, can: () => true, profiles: async () => ({}) });

  /* ---------- window.claude ---------- */
  const NS = {
    db: opts.db === false ? null : dbNs,
    sample: opts.sample === false ? null : sample,
    mcp: opts.mcp ? mcpNs : null,
    downloads: opts.downloads === false ? null : downloadsNs,
    permissions: opts.permissions === false ? null : permissionsNs,
    user: userNs
  };
  const memo = new Map();
  Object.defineProperty(W, 'claude', {
    value: Object.freeze({ use(name) {
      if (!memo.has(name)) memo.set(name, (async () => { await sleep(15); return Object.prototype.hasOwnProperty.call(NS, name) ? NS[name] : null; })());
      return memo.get(name);
    } }),
    configurable: false, writable: false
  });
}
