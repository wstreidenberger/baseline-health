/* ===================================================================
   BL.cloud – Baseline Cloud und KI-Connector (App-Seite). Besitzer: CA (Welle C2, Connector-App-Teil).
   Gegenstück: server/ (Cloudflare Worker), verbindliche Schnittstelle: server/README.md ("Schnittstelle für die App").

   Was es tut (alles nur nach ausdrücklichem Einschalten, Gesundheitsdaten Art. 9 DSGVO):
     - Anmeldung per OAuth (öffentlicher Client, PKCE S256, Ressource BASE/api, Scope "baseline.sync offline_access", Rückkehr app.baselinehealth://auth)
     - Sync: die App baut den Tool-Cache (dieselben Zusammenfassungen, die der Coach nutzt: 31 erlaubte Paare, Körperwerte nur mit beiden Schaltern)
       und ersetzt ihn per PUT /api/cache vollständig; danach holt sie Vorschläge von Claude/ChatGPT (GET /api/proposals) und legt sie lokal als Karten an
     - Übernehmen/Verwerfen meldet den Status an den Server (POST /api/proposals/:id/status)
     - ohne Cloud: exportForAI() erzeugt dieselben Zusammenfassungen als Markdown und JSON zum Anhängen in Claude/ChatGPT

   Öffentliche Schnittstelle (BL.cloud):
     available()            true nur im App-Build (nicht Artifact, nicht Nebenprofil) mit hinterlegter Server-Adresse (BL.LINKS.cloud aus store/owner.json, cloudUrl);
                            hat der Build keine, gilt der Override config/cloud.server.url (https, http nur Loopback; für Entwicklung und Tests, keine Oberfläche dafür)
     baseUrl() / setBaseUrl(url) / connectorUrl() / host()
     state()                {available, enabled, loggedIn, email, clientId, lastSync:{t,ok,items,error}, koerperdaten, koerperEffektiv, syncing, pendingProposals, loginPending, loginError, baseUrl, host, consent, loaded}
     statusText()           {kind:"aus"|"ok"|"login"|"fehler"|"pending", text}   (Wortlaut aus store/cloud-texts.md, Abschnitt 2)
     optIn({koerperdaten})  -> {ok}   schreibt config/cloud {enabled:true, consent:{t, version:1, koerperdaten}}; für alle kostenlos, kein Premium-Gate
     setKoerperdaten(on)    -> {ok, sync}   ändert consent.koerperdaten und synchronisiert sofort (Wirkung auch beim Abschalten: der Server löscht die Körperwerte)
     login() / handleRedirect(url) / logout()
     sync({reason, force})  -> {ok, items, stand, proposalsNew, error?}   Mutex: ein Lauf zur Zeit, Anfragen währenddessen laufen danach einmal nach
     buildCache({forExport}) -> {stand, app, koerperdaten, items:[{tool, variant, hash, data}]}
     pairs(koerper)         -> [[tool, variant], …]   die Paare, die buildCache erzeugt (Drift-Test gegen server/src/tools/variants.ts)
     proposals: {fetch(), report(cloudId, status, note), list(), apply(id), discard(id)}
     deleteAccount() / exportState() / serverState()
     exportForAI({koerper}) -> {markdown, json, filename, files:{markdown, json}, koerperdaten, items, sections:[Abschnittstitel]}
     links: {claudeConnectors, chatgptPlugins, claudeNew(prompt), chatgptNew(prompt), claudeInstall()}
                            claudeInstall() füllt in Claude Name und Adresse des Connectors vor (modal=add-custom-connector); "" ohne Server-Adresse. Der Nutzer bestätigt in Claude selbst.
     humanError(e) / setDebounce(ms)
   Ereignisse: "cloud:state" (state()), "cloud:proposal" (Vorschläge geändert).
   Lokal: config/cloud = {v:1, enabled, consent, server:{url}, user:{email}, lastSync}; Tokens und Client-ID nur in BL.secure (cloudAccess, cloudRefresh, cloudClient), nie in der
   Datenbank, nie im Export. Vorschläge liegen in coach_vorschlaege/cl-<id> (herkunft:"cloud", quelle:<Clientname>, cloud_id).
   Kein Hintergrund-Sync: Auslöser sind App-Start, Rückkehr in die App (je höchstens einmal pro Stunde), Änderungen (Ereignis "snapshot", 20 s entprellt), Knopf, Vorschlags-Status.
   =================================================================== */
(function(){
  "use strict";
  var ART = BL.target === "artifact";
  var KEY_CFG = "config/cloud";
  var CLIENT_NAME = "Baseline App", NATIVE_REDIRECT = "app.baselinehealth://auth", SCOPE = "baseline.sync offline_access";
  var TIMEOUT_MS = 20000, LOGIN_TIMEOUT_MS = 10 * 60 * 1000, MIN_AGE_MS = 60 * 60 * 1000, CLIENT_MAX_AGE_MS = 300 * 864e5;
  var MAX_ITEM_CHARS = 24000, MAX_PROPOSALS = 50;
  /* 05.12.2026: volle Trainingseinheiten für den Abgleich mit dem Artifact haben auf dem Server eigenen Platz (server/src/tools/variants.ts maxBytes) */
  var ITEM_CHARS = {get_training_sessions: 150000};
  var PENDING_KEY = "bl.cloud.pending", DIRTY_KEY = "bl.cloud.dirty";
  var KEYS = {cloudAccess: "bl.cloud.access", cloudRefresh: "bl.cloud.refresh", cloudClient: "bl.cloud.client"};

  /* Schlüssel für BL.secure.KEYS nachtragen (eraseAll löscht alle Einträge von KEYS); offizielle Eintragung in 35-secure.js ist im Bericht vermerkt */
  try{ if(BL.secure && BL.secure.KEYS){ Object.keys(KEYS).forEach(function(k){ if(!BL.secure.KEYS[k]) BL.secure.KEYS[k] = KEYS[k]; }); } }catch(e){}

  function T(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  function noop(){}
  function now(){ return Date.now(); }
  function ymdLocal(d){ var p = function(n){ return (n < 10 ? "0" : "") + n; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); }
  function hmLocal(d){ var p = function(n){ return (n < 10 ? "0" : "") + n; }; return p(d.getHours()) + ":" + p(d.getMinutes()); }
  function native(){ return !!(window.Cap && window.Cap.isNative); }
  function tick(){ return new Promise(function(r){ setTimeout(r, 0); }); }

  /* ---------- die 32 erlaubten (Werkzeug, Variante)-Paare: [Werkzeug, Variante, Argumente des App-Werkzeugs, Körperwerte] ----------
     Quelle der Wahrheit ist server/src/tools/variants.ts (README: "Erlaubte Cache-Paare"); ein falsches Paar ergibt 400 für den ganzen Sync.
     Der Drift-Test in test/e2e/cloud.spec.mjs vergleicht diese Tabelle mit variants.ts und defs.json. */
  var PAIRS = [
    ["get_profile", "-", null, 0],
    ["get_config", "-", null, 0],
    ["get_training", "days=7", {days: 7}, 0], ["get_training", "days=14", {days: 14}, 0], ["get_training", "days=28", {days: 28}, 0],
    ["get_training", "days=60", {days: 60}, 0], ["get_training", "days=120", {days: 120}, 0],
    ["get_training_sessions", "days=14", {days: 14}, 0],
    ["get_body", "days=7", {days: 7}, 1], ["get_body", "days=14", {days: 14}, 1], ["get_body", "days=30", {days: 30}, 1], ["get_body", "days=60", {days: 60}, 1],
    ["get_blood_latest", "-", null, 0],
    ["get_bio_age", "-", null, 0],
    ["get_nutrition", "-", null, 0],
    ["get_supplements", "alle=0", {alle: false}, 0], ["get_supplements", "alle=1", {alle: true}, 0],
    ["get_goals", "alle=0", {alle: false}, 0], ["get_goals", "alle=1", {alle: true}, 0],
    ["get_wellbeing", "days=14", {days: 14}, 1], ["get_wellbeing", "days=30", {days: 30}, 1],
    ["get_intake", "days=30", {days: 30}, 0],
    ["get_injections", "days=90", {days: 90}, 0],
    ["get_experiments", "-", {}, 0],
    ["get_longevity", "-", null, 1],
    ["get_measurements", "art=gewicht", {art: "gewicht", days: 90}, 1], ["get_measurements", "art=blutdruck", {art: "blutdruck", days: 90}, 1],
    ["get_measurements", "art=griffkraft", {art: "griffkraft", days: 90}, 1], ["get_measurements", "art=vo2max", {art: "vo2max", days: 90}, 1],
    ["get_measurements", "art=kz", {art: "koerperzusammensetzung", days: 90}, 1], ["get_measurements", "art=taille", {art: "taille", days: 90}, 1],
    ["get_notes", "days=30", {days: 30}, 0]
  ];
  /* Vorschläge aus der Cloud: nur diese App-Werkzeuge werden angelegt (alles andere ignoriert die App, auch wenn ein Server es schickt) */
  var CLOUD_TOOLS = ["set_config", "save_training_plan", "create_goal", "update_goal", "propose_import",
    "log_day", "log_meal", "log_wellbeing", "log_intake", "log_injection", "log_measurement", "log_set", "log_session", "add_note", "propose_nutrition_profile", "log_eeg_night"];   /* jede Art aus ENTRY_ARTS (server/scripts/gen-defs.mjs) muss hier stehen – gen-defs prüft das */

  /* ---------- Zustand ---------- */
  var S = {
    cfg: normCfg(null), loaded: false, loadP: null, access: null, refresh: null, client: null, expires: 0,
    syncing: false, syncP: null, again: false, timer: 0, debounce: 20000, blockedUntil: 0,
    refreshing: null, skip: [], loginPending: false, loginError: "", loginWait: null, pending: 0, inited: false
  };
  /* Coach-Guthaben: gemerkter Serverstatus (GET /api/coach/status); gen verwirft Antworten, die nach einem Abmelden eintreffen */
  var CO = {data: null, t: 0, ttl: 0, p: null, gen: 0};
  function normCfg(d){
    d = isObj(d) ? d : {};
    var c = isObj(d.consent) ? d.consent : null;
    var ls = isObj(d.lastSync) ? d.lastSync : null;
    return {
      v: 1, enabled: d.enabled === true,
      consent: c && c.t ? {t: +c.t || 0, version: +c.version || 1, koerperdaten: c.koerperdaten === true} : null,
      server: {url: isObj(d.server) && typeof d.server.url === "string" ? d.server.url : ""},
      user: {email: isObj(d.user) && typeof d.user.email === "string" ? d.user.email : ""},
      lastSync: ls ? {t: +ls.t || 0, ok: ls.ok === true, items: +ls.items || 0, error: typeof ls.error === "string" ? ls.error : ""} : null
    };
  }

  /* ---------- Adresse ---------- */
  function cleanUrl(u){
    u = String(u == null ? "" : u).trim();
    if(!u) return "";
    try{
      var x = new URL(u);
      if(x.search || x.hash || x.username || x.password || (x.pathname && x.pathname !== "/")) return "";
      if(x.protocol === "https:") return x.origin;
      if(x.protocol === "http:" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(x.hostname)) return x.origin;
    }catch(e){}
    return "";
  }
  /* Die Adresse kommt aus dem Build (store/owner.json, cloudUrl). Nur wenn der Build keine hat (Entwicklung, Tests), gilt der Override config/cloud.server.url;
     so kann eine fremde Sicherung eine ausgelieferte App nicht auf einen anderen Server umlenken. */
  function baseUrl(){ var b = cleanUrl(BL.LINKS && BL.LINKS.cloud); return b || cleanUrl(S.cfg.server && S.cfg.server.url); }
  function hostOf(){ try{ return new URL(baseUrl()).host; }catch(e){ return ""; } }
  function isMain(){ try{ return !BL.profiles || BL.profiles.isMain(); }catch(e){ return true; } }
  function available(){ return !ART && isMain() && !!baseUrl(); }
  function hasLogin(){ return !!(S.refresh || S.access); }
  function guardKoerper(){ try{ return !!(BL.guard && BL.guard.consent && BL.guard.consent.koerperdaten()); }catch(e){ return false; } }
  function koerperEffective(){ return guardKoerper() && !!(S.cfg.consent && S.cfg.consent.koerperdaten); }
  function canSync(){ return available() && S.cfg.enabled && !!S.cfg.consent && hasLogin(); }

  /* ---------- Zustand lesen/schreiben ---------- */
  function state(){
    var c = S.cfg;
    return {
      available: available(), enabled: c.enabled, loggedIn: hasLogin(), email: c.user.email, clientId: S.client ? S.client.id : "",
      lastSync: c.lastSync ? clone(c.lastSync) : null, koerperdaten: !!(c.consent && c.consent.koerperdaten), koerperEffektiv: koerperEffective(),
      syncing: S.syncing, pendingProposals: S.pending, loginPending: S.loginPending, loginError: S.loginError,
      baseUrl: baseUrl(), host: hostOf(), consent: c.consent ? clone(c.consent) : null, loaded: S.loaded, coach: CO.data
    };
  }
  function emitState(){
    try{ BL.emit("cloud:state", state()); }catch(e){}
    try{ BL.emit("ext:profil:rows", null); }catch(e){}
  }
  async function saveCfg(){
    try{
      var s = await BL.store(""); if(!s) return false;
      await s.doc(KEY_CFG).set(clone(S.cfg));
      return true;
    }catch(e){ return false; }
  }
  function parseClient(v){ try{ var o = JSON.parse(v); return o && typeof o.id === "string" && o.id ? o : null; }catch(e){ return null; } }
  function load(){
    if(S.loadP) return S.loadP;
    S.loadP = (async function(){
      if(!ART){
        try{
          var s = await BL.store("");
          if(s){ var d = await s.doc(KEY_CFG).get(); if(d.exists) S.cfg = normCfg(d.data()); }
        }catch(e){}
        try{
          S.access = await BL.secure.get(KEYS.cloudAccess);
          S.refresh = await BL.secure.get(KEYS.cloudRefresh);
          S.client = parseClient(await BL.secure.get(KEYS.cloudClient));
        }catch(e){}
        try{ S.pending = await countOpen(); }catch(e){}
        try{ await BL.guard.consent.load(); }catch(e){}   /* Stand der KI-Einwilligung (Körperdaten-Schalter) für state() und die Anzeige */
      }
      S.loaded = true;
      emitState();
      return true;
    })();
    return S.loadP;
  }
  function ensureLoaded(){ return S.loadP || load(); }

  /* ---------- Hilfen: Zufall, Hash, Kodierung ---------- */
  function randomBytes(n){
    if(!window.crypto || !crypto.getRandomValues) throw new Error("Zufallszahlen nicht verfügbar");
    var u = new Uint8Array(n); crypto.getRandomValues(u); return u;
  }
  function b64url(bytes){
    var s = "", i, CH = 0x8000;
    for(i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function hex(buf){ var u = new Uint8Array(buf), s = "", i; for(i = 0; i < u.length; i++) s += (u[i] < 16 ? "0" : "") + u[i].toString(16); return s; }
  async function sha256(str){ return crypto.subtle.digest("SHA-256", new TextEncoder().encode(str)); }
  async function sha256hex(str){
    try{ return hex(await sha256(str)); }
    catch(e){   /* ohne SubtleCrypto (unsicherer Kontext): einfache Prüfsumme genügt, der Hash dient nur der Diagnose */
      var h1 = 2166136261, h2 = 5381, i;
      for(i = 0; i < str.length; i++){ var c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = (Math.imul(h2, 33) + c) >>> 0; }
      return "f" + ("00000000" + h1.toString(16)).slice(-8) + ("00000000" + h2.toString(16)).slice(-8);
    }
  }
  function form(o){ return Object.keys(o).map(function(k){ return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]); }).join("&"); }

  /* ---------- Netzwerk ---------- */
  function mkErr(status, body, retryAfter){
    var b = isObj(body) ? body : {};
    var e = new Error(String(b.error_description || b.detail || b.error || ("HTTP " + status)));
    e.status = status; e.code = typeof b.error === "string" ? b.error : ""; e.detail = typeof b.detail === "string" ? b.detail : (typeof b.error_description === "string" ? b.error_description : "");
    if(retryAfter) e.retryAfter = retryAfter;
    return e;
  }
  function netErr(timeout){ var e = new Error(timeout ? "timeout" : "network"); e.code = timeout ? "timeout" : "network"; return e; }
  function loginRequired(){ var e = new Error("login_required"); e.code = "login_required"; e.status = 401; return e; }
  function request(url, opts){
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null, timedOut = false;
    var timer = setTimeout(function(){ timedOut = true; if(ctl) ctl.abort(); }, TIMEOUT_MS);
    var o = Object.assign({}, opts, ctl ? {signal: ctl.signal} : {});
    return fetch(url, o).then(function(r){ clearTimeout(timer); return r; }, function(){ clearTimeout(timer); throw netErr(timedOut); });
  }
  async function readJson(r){
    var t = ""; try{ t = await r.text(); }catch(e){}
    if(!t) return {};
    try{ return JSON.parse(t); }catch(e){ return {}; }
  }
  async function setTokens(j){
    S.access = j.access_token || S.access;
    if(j.refresh_token) S.refresh = j.refresh_token;
    S.expires = j.expires_in ? now() + (+j.expires_in) * 1000 : 0;
    await BL.secure.set(KEYS.cloudAccess, S.access || "");
    if(j.refresh_token) await BL.secure.set(KEYS.cloudRefresh, j.refresh_token);
  }
  async function dropLogin(dropClient){
    S.access = null; S.refresh = null; S.expires = 0;
    coachClear();
    try{ await BL.secure.del(KEYS.cloudAccess); await BL.secure.del(KEYS.cloudRefresh); if(dropClient){ S.client = null; await BL.secure.del(KEYS.cloudClient); } }catch(e){}
  }
  /** Zugriffstoken erneuern (Refresh-Token rotiert bei jeder Erneuerung: das neue wird gespeichert). Ein Aufruf zur Zeit. */
  function refreshToken(){
    if(S.refreshing) return S.refreshing;
    S.refreshing = (async function(){
      var rt = S.refresh, cid = S.client && S.client.id;
      if(!rt || !cid){ await dropLogin(false); emitState(); throw loginRequired(); }
      var r = await request(baseUrl() + "/oauth/token", {method: "POST", headers: {"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
        body: form({grant_type: "refresh_token", refresh_token: rt, client_id: cid})});
      var j = await readJson(r);
      if(r.ok && j && j.access_token){ await setTokens(j); return true; }
      if(r.status === 400 || r.status === 401){   /* invalid_grant, invalid_client: Anmeldung abgelaufen */
        await dropLogin(j && j.error === "invalid_client"); emitState();
        throw loginRequired();
      }
      throw mkErr(r.status, j);
    })();
    var clear = function(){ S.refreshing = null; };
    S.refreshing.then(clear, clear);
    return S.refreshing;
  }
  /** Authentifizierter Aufruf: Bearer-Token, bei 401 einmal erneuern und wiederholen, danach Anmeldung verwerfen (login_required).
      o: {body: bereits serialisierter Text, headers, signal, raw}. Ohne raw: Zeitlimit TIMEOUT_MS, Netzfehler als netErr. Mit raw (Streams):
      kein Zeitlimit, Signal des Aufrufers; Netzfehler als netErr, Abbruch durch den Aufrufer bleibt AbortError. Gibt die Response zurück. */
  async function authFetch(method, path, o){
    o = o || {};
    var url = baseUrl() + path, retried = false;
    for(;;){
      if(!hasLogin()) throw loginRequired();
      if(!S.access || (S.expires && now() > S.expires - 30000)) await refreshToken();
      var headers = {"Accept": "application/json"};
      Object.keys(o.headers || {}).forEach(function(k){ headers[k] = o.headers[k]; });
      headers["Authorization"] = "Bearer " + S.access;
      var opts = {method: method, headers: headers};
      if(o.body !== undefined){ if(!headers["Content-Type"]) headers["Content-Type"] = "application/json"; opts.body = o.body; }
      var r;
      if(o.raw){
        if(o.signal) opts.signal = o.signal;
        try{ r = await fetch(url, opts); }
        catch(e){ if((o.signal && o.signal.aborted) || (e && e.name === "AbortError")) throw e; throw netErr(false); }
      } else r = await request(url, opts);
      if(r.status === 401 && !retried){ retried = true; S.access = null; await refreshToken(); continue; }
      if(r.status === 401){ await dropLogin(false); emitState(); throw loginRequired(); }
      return r;
    }
  }
  /** Aufruf der App-API (JSON) */
  async function api(method, path, body){
    var r = await authFetch(method, path, {body: body === undefined ? undefined : JSON.stringify(body)});
    var j = await readJson(r);
    if(r.ok) return j;
    var ra = parseInt(r.headers && r.headers.get ? r.headers.get("Retry-After") : "", 10);
    throw mkErr(r.status, j, isFinite(ra) ? ra : 0);
  }

  function humanError(e){
    if(!e) return T("cloud.err.unbekannt");
    var c = e.code || "", st = e.status | 0;
    if(c === "login_required" || c === "invalid_grant" || st === 401) return T("cloud.err.abgelaufen");
    if(c === "timeout") return T("cloud.err.timeout");
    if(c === "network") return T("cloud.err.netz");
    if(c === "state_mismatch") return T("cloud.err.state");
    if(c === "access_denied") return T("cloud.err.denied");
    if(c === "invalid_redirect_uri" || c === "invalid_client_metadata") return T("cloud.err.nur_app");
    if(c === "iss_mismatch") return T("cloud.err.iss");
    if(st === 403) return T("cloud.err.forbidden");
    if(st === 413) return T("cloud.err.groesse");
    if(st === 429) return T("cloud.err.rate", {min: Math.max(1, Math.ceil((e.retryAfter || 60) / 60))});
    if(st === 400 && c === "invalid_cache") return T("cloud.err.cache", {detail: e.detail || ""});
    if(st >= 500) return T("cloud.err.server", {status: st});
    var dt = String(e.detail || e.message || c || "").slice(0, 160);
    return dt ? T("cloud.err.generic", {detail: dt}) : T("cloud.err.unbekannt");
  }

  /* ---------- Anmeldung (OAuth, PKCE) ---------- */
  function redirectUri(){ return native() ? NATIVE_REDIRECT : location.origin + location.pathname; }
  async function pendingSet(o){
    var s = JSON.stringify(o);
    if(native() && window.Cap.Preferences){ try{ await window.Cap.Preferences.set({key: PENDING_KEY, value: s}); return; }catch(e){} }
    try{ sessionStorage.setItem(PENDING_KEY, s); }catch(e){ try{ localStorage.setItem(PENDING_KEY, s); }catch(x){} }
  }
  async function pendingGet(){
    var v = null;
    if(native() && window.Cap.Preferences){ try{ var r = await window.Cap.Preferences.get({key: PENDING_KEY}); v = r && r.value; }catch(e){} }
    if(!v){ try{ v = sessionStorage.getItem(PENDING_KEY); }catch(e){} }
    if(!v){ try{ v = localStorage.getItem(PENDING_KEY); }catch(e){} }
    try{ var o = JSON.parse(v); return isObj(o) && o.state && o.verifier ? o : null; }catch(e){ return null; }
  }
  async function pendingClear(){
    if(native() && window.Cap.Preferences){ try{ await window.Cap.Preferences.remove({key: PENDING_KEY}); }catch(e){} }
    try{ sessionStorage.removeItem(PENDING_KEY); }catch(e){}
    try{ localStorage.removeItem(PENDING_KEY); }catch(e){}
  }
  /** Client-ID: Registrierung (DCR) einmalig je Adresse und Rückkehr-Adresse, 365 Tage gültig (hier nach 300 Tagen erneuert) */
  async function ensureClient(base, redirect, fresh){
    var c = S.client;
    if(!fresh && c && c.base === base && c.redirect === redirect && c.t && now() - c.t < CLIENT_MAX_AGE_MS) return c.id;
    var r = await request(base + "/oauth/register", {method: "POST", headers: {"Content-Type": "application/json", "Accept": "application/json"},
      body: JSON.stringify({client_name: CLIENT_NAME, redirect_uris: [redirect], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"]})});
    var j = await readJson(r);
    if(!r.ok || !j.client_id) throw mkErr(r.status, j);
    S.client = {id: String(j.client_id), base: base, redirect: redirect, t: now()};
    await BL.secure.set(KEYS.cloudClient, JSON.stringify(S.client));
    return S.client.id;
  }
  function openAuth(url){
    if(native() && window.Cap.Browser) return window.Cap.Browser.open({url: url});
    location.assign(url);
    return Promise.resolve();
  }
  /** Anmeldung starten (Browser/Custom Tab). Löst auf, sobald die Rückkehr verarbeitet ist; im Web lädt die Seite dazwischen neu (dann übernimmt handleRedirect beim Start). */
  async function login(o){
    o = o || {};
    if(!available()) throw Object.assign(new Error("na"), {code: "na"});
    await ensureLoaded();
    var base = baseUrl(), redirect = redirectUri();
    S.loginError = "";
    var cid = await ensureClient(base, redirect, !!o.fresh);
    var verifier = b64url(randomBytes(64)), st = b64url(randomBytes(24)), challenge = b64url(new Uint8Array(await sha256(verifier)));
    await pendingSet({state: st, verifier: verifier, redirect: redirect, base: base, client: cid, t: now(), after: typeof o.after === "string" && /^[a-z:]{1,40}$/.test(o.after) ? o.after : ""});
    var q = {response_type: "code", client_id: cid, redirect_uri: redirect, scope: SCOPE, state: st, code_challenge: challenge, code_challenge_method: "S256", resource: base + "/api"};
    var url = base + "/authorize?" + Object.keys(q).map(function(k){ return encodeURIComponent(k) + "=" + encodeURIComponent(q[k]); }).join("&");
    if(S.loginWait){ clearTimeout(S.loginWait.timer); }
    var wait = {};
    wait.p = new Promise(function(res, rej){
      wait.res = res; wait.rej = rej;
      wait.timer = setTimeout(function(){ if(S.loginWait === wait){ S.loginWait = null; S.loginPending = false; emitState(); } rej(Object.assign(new Error("timeout"), {code: "timeout"})); }, LOGIN_TIMEOUT_MS);
    });
    wait.p.catch(noop);   /* eine nie abgefragte Zusage (Seite lädt neu) soll keine Konsolenmeldung erzeugen */
    S.loginWait = wait; S.loginPending = true; emitState();
    try{ await openAuth(url); }
    catch(e){ S.loginWait = null; S.loginPending = false; clearTimeout(wait.timer); emitState(); throw e; }
    return wait.p;
  }
  function finishLogin(ok, err){
    var w = S.loginWait; S.loginWait = null; S.loginPending = false;
    if(w){ clearTimeout(w.timer); if(ok) w.res({ok: true}); else w.rej(err); }
    emitState();
  }
  /** Rückkehr verarbeiten (app.baselinehealth://auth?code=…&state=… bzw. im Web die eigene Adresse mit ?code=&state=). -> true, wenn die Adresse zu einer laufenden Anmeldung gehörte */
  async function handleRedirect(url){
    var u; try{ u = new URL(String(url)); }catch(e){ return false; }
    var p = u.searchParams;
    if(!p.has("state") || !(p.has("code") || p.has("error"))) return false;
    await ensureLoaded();
    var pend = await pendingGet();
    if(!pend) return false;
    if(!native()){ try{ history.replaceState(null, "", location.pathname + "#cloud"); }catch(e){} }   /* code und state nicht in der Adresszeile stehen lassen */
    var fail = async function(code, msg){
      await pendingClear();
      var e = Object.assign(new Error(msg || code), {code: code});
      S.loginError = humanError(e); finishLogin(false, e);
      try{ BL.nav.go("cloud"); }catch(x){}
      return true;
    };
    if(p.get("state") !== pend.state) return fail("state_mismatch");
    var iss = p.get("iss");
    if(iss && cleanUrl(iss) !== pend.base) return fail("iss_mismatch");
    if(p.has("error")) return fail(p.get("error") === "access_denied" ? "access_denied" : p.get("error"), p.get("error_description") || "");
    try{
      var r = await request(pend.base + "/oauth/token", {method: "POST", headers: {"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
        body: form({grant_type: "authorization_code", code: p.get("code"), redirect_uri: pend.redirect, client_id: pend.client, code_verifier: pend.verifier, resource: pend.base + "/api"})});
      var j = await readJson(r);
      if(!r.ok || !j.access_token){
        if(j && j.error === "invalid_client") await dropLogin(true);
        throw mkErr(r.status, j);
      }
      await setTokens(j);
      coachClear();
      await pendingClear();
      S.loginError = "";
      try{ var st = await api("GET", "/api/state"); if(st && st.user && st.user.email){ S.cfg.user.email = String(st.user.email); await saveCfg(); } }catch(e){}
      if(native() && window.Cap.Browser && window.Cap.Browser.close){ try{ window.Cap.Browser.close(); }catch(e){} }
      finishLogin(true);
      /* Anmeldung aus dem Coach („Coach einschalten“): zurück in den Coach statt in den Cloud-Bereich */
      try{ BL.nav.go(pend.after || "cloud"); }catch(e){}
      sync({reason: "login", force: true}).catch(noop);
      return true;
    }catch(e){
      await pendingClear();
      S.loginError = humanError(e);
      finishLogin(false, e);
      try{ BL.nav.go("cloud"); }catch(x){}
      return true;
    }
  }
  async function logout(){
    await ensureLoaded();
    clearTimeout(S.timer);
    await dropLogin(false);
    S.cfg.user.email = "";
    await saveCfg();
    emitState();
    return {ok: true};
  }

  /** Baseline Cloud lokal ausschalten (ohne Serverdaten zu löschen): Einwilligung und Anmeldung entfernen */
  async function disable(){
    await ensureLoaded();
    clearTimeout(S.timer);
    await dropLogin(false);
    S.cfg.enabled = false; S.cfg.consent = null; S.cfg.user.email = ""; S.cfg.lastSync = null;
    await saveCfg();
    LS.del(DIRTY_KEY);
    emitState();
    return {ok: true};
  }

  /* ---------- Einwilligung ---------- */
  async function optIn(o){
    o = o || {};
    if(!available()) throw Object.assign(new Error("na"), {code: "na"});
    await ensureLoaded();
    S.cfg.enabled = true;
    S.cfg.consent = {t: now(), version: 1, koerperdaten: !!o.koerperdaten && guardKoerper()};
    await saveCfg();
    emitState();
    return {ok: true};
  }
  async function setKoerperdaten(on){
    await ensureLoaded();
    if(!S.cfg.consent) throw Object.assign(new Error(T("cloud.koerper.voraus")), {code: "consent_required"});
    if(on && !guardKoerper()) throw Object.assign(new Error(T("cloud.koerper.voraus")), {code: "consent_required"});
    S.cfg.consent.koerperdaten = !!on;
    await saveCfg();
    emitState();
    var r = canSync() ? await sync({reason: "koerper", force: true}) : {ok: false, error: T("cloud.err.login")};
    return {ok: true, sync: r};
  }

  /* ---------- Cache bauen ---------- */
  function pairs(koerper){ return PAIRS.filter(function(p){ return koerper || !p[3]; }).map(function(p){ return [p[0], p[1]]; }); }
  async function buildCache(opts){
    opts = opts || {};
    try{ if(BL.guard && BL.guard.consent && BL.guard.consent.load) await BL.guard.consent.load(); }catch(e){}
    var koerper = guardKoerper() && (opts.forExport ? opts.koerper !== false : !!(S.cfg.consent && S.cfg.consent.koerperdaten));
    var byName = {}, list = [];
    try{ list = BL.tools.list({alle:true}); }catch(e){}
    list.forEach(function(t){ byName[t.name] = t; });
    var items = [], i;
    for(i = 0; i < PAIRS.length; i++){
      var p = PAIRS[i];
      if(p[3] && !koerper) continue;
      var t = byName[p[0]];
      if(!t || typeof t.execute !== "function") continue;   /* nicht vorhandenes Werkzeug (z. B. ohne Ziele) wird übersprungen */
      var data;
      try{ data = await t.execute(p[2] ? clone(p[2]) : {}, {cloud: true, profil: koerper}); }   /* profil: get_nutrition nimmt das Ernährungsprofil (Allergien = Gesundheitsdaten) nur mit Körperwerte-Freigabe auf */
      catch(e){ data = {fehler: String((e && e.message) || e).slice(0, 300)}; }
      if(data === undefined || data === null) data = {fehler: "keine Ausgabe"};
      var json = JSON.stringify(data);
      if(json.length > (ITEM_CHARS[p[0]] || MAX_ITEM_CHARS)){ data = {gekuerzt: true, hinweis: "Ausgabe für die Cloud gekürzt"}; json = JSON.stringify(data); }
      data = JSON.parse(json);
      items.push({tool: p[0], variant: p[1], hash: await sha256hex(json), data: data});
      if(i % 6 === 5) await tick();
    }
    return {stand: new Date().toISOString(), app: {version: String(BL.version || ""), platform: (window.Cap && window.Cap.platform) || "web"}, koerperdaten: koerper, items: items};
  }

  /** Gesamtgröße unter der Grenze des Servers halten (512 KB): die größten Zusammenfassungen werden durch einen Hinweis ersetzt */
  function fitBody(cache){
    var limit = 480000, size = JSON.stringify(cache).length;
    while(size > limit){
      var big = null;
      cache.items.forEach(function(it){ if(!it.data || it.data.gekuerzt) return; var n = JSON.stringify(it.data).length; if(ITEM_CHARS[it.tool]) n = n / 10; /* volle Einheiten zuletzt opfern */ if(!big || n > big.n) big = {it: it, n: n}; });
      if(!big) break;
      big.it.data = {gekuerzt: true, hinweis: "Ausgabe für die Cloud gekürzt"};
      size = JSON.stringify(cache).length;
    }
    return cache;
  }

  /* ---------- Vorschläge aus der Cloud ---------- */
  function toolByName(name){
    var l = []; try{ l = BL.tools.list({alle:true}); }catch(e){}
    for(var i = 0; i < l.length; i++) if(l[i].name === name) return l[i];
    return null;
  }
  function short(v, n){ var s = typeof v === "string" ? v : JSON.stringify(v); s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
  function describeInput(input){
    var lines = [];
    (function walk(o, pfx, depth){
      Object.keys(o).forEach(function(k){
        var v = o[k];
        if(lines.length >= 40) return;
        if(isObj(v) && depth < 2) walk(v, pfx + k + ".", depth + 1);
        else if(v !== null && v !== undefined && v !== "") lines.push(pfx + k + ": " + short(v, 160));
      });
    })(isObj(input) ? input : {}, "", 0);
    return lines;
  }
  function mkPreview(tool, input, prev){
    var p = isObj(prev) ? prev : {};
    var titel = typeof p.titel === "string" && p.titel ? p.titel : T("cloud.tool." + tool.name);
    if(titel === "cloud.tool." + tool.name) titel = tool.name;
    var zeilen = Array.isArray(p.zeilen) ? p.zeilen.map(String).slice(0, 60) : describeInput(input);
    var out = {titel: titel, zeilen: zeilen};
    if(p.diff) out.diff = p.diff;
    if(p.kind) out.kind = p.kind;
    if(isObj(p["import"])) out["import"] = p["import"];
    return out;
  }
  /** Eingabe eines Cloud-Vorschlags aufbereiten: private Felder weg, fehlendes datum/zeit aus created (Gerätezeit), KI-Einstellungen nie von außen */
  function prepInput(tool, p){
    var input = isObj(p.input) ? JSON.parse(JSON.stringify(p.input)) : {};
    Object.keys(input).forEach(function(k){ if(k.charAt(0) === "_" || k === "__proto__" || k === "constructor" || k === "prototype") delete input[k]; });
    if(tool.name === "set_config" && isObj(input.patch)) delete input.patch.ai;
    var props = (tool.inputSchema && tool.inputSchema.properties) || {};
    var d = new Date(p.created);
    if(isNaN(d.getTime())) d = new Date();
    if(props.datum && (input.datum === undefined || input.datum === null || input.datum === "")) input.datum = ymdLocal(d);
    if(props.zeit && !props.zeit["enum"] && (input.zeit === undefined || input.zeit === null || input.zeit === "")) input.zeit = hmLocal(d);
    return input;
  }
  async function countOpen(){
    var l = await pList();
    return l.filter(function(d){ return d.status === "offen"; }).length;
  }
  async function pList(){
    var all = []; try{ all = await BL.guard.proposals.list(); }catch(e){}
    return all.filter(function(d){ return d && d.herkunft === "cloud"; }).sort(function(a, b){ return (b.t || 0) - (a.t || 0); });
  }
  async function pReport(cloudId, status, note){
    try{
      var body = {status: status};
      if(note) body.note = String(note).slice(0, 300);
      await api("POST", "/api/proposals/" + encodeURIComponent(cloudId) + "/status", body);
      return true;
    }catch(e){ return !!(e && (e.status === 409 || e.status === 404)); }   /* endgültig oder unbekannt: nichts zu wiederholen */
  }
  /** Offene Vorschläge vom Server holen und als Karten anlegen; meldet "abgeholt". -> Anzahl neuer Karten */
  async function pFetch(){
    var s = await BL.store(""); if(!s) return 0;
    var n = 0, rejected = 0;
    var res = await api("GET", "/api/proposals?status=offen");
    var list = (res && Array.isArray(res.proposals) ? res.proposals : []).slice(0, MAX_PROPOSALS);
    for(var i = 0; i < list.length; i++){
      var p = list[i];
      if(!p || typeof p.id !== "string" || !/^[0-9a-z]{8}$/.test(p.id) || CLOUD_TOOLS.indexOf(p.tool) < 0) continue;
      var lid = "cl-" + p.id, snap = await s.doc("coach_vorschlaege/" + lid).get();
      if(snap.exists){   /* schon angelegt: nur den Status nachmelden */
        var ex = snap.data();
        if(ex.status === "uebernommen" || ex.status === "eingetragen") await pReport(p.id, "uebernommen");
        else if(ex.status === "verworfen") await pReport(p.id, "verworfen", ex.verwerfNotiz);
        else await pReport(p.id, "abgeholt");
        continue;
      }
      var tool = toolByName(p.tool); if(!tool) continue;   /* diese App-Version kennt das Werkzeug nicht: bleibt auf dem Server offen */
      var input = prepInput(tool, p);
      if(p.tool === "set_config" && (!isObj(input.patch) || !Object.keys(input.patch).length)){ await pReport(p.id, "verworfen", T("cloud.prop.note.ki")); rejected++; continue; }
      try{ if(typeof tool.check === "function") await tool.check(input); }
      catch(e){ await pReport(p.id, "verworfen", (e && e.message) || "Prüfung fehlgeschlagen"); rejected++; continue; }
      var prev = null;
      try{ prev = tool.preview ? await tool.preview(input) : null; }catch(e){ prev = {titel: tool.name, zeilen: [String((e && e.message) || e)]}; }
      var t0 = Date.parse(p.created);
      var doc = {id: lid, chat: "", tool: p.tool, input: input, preview: mkPreview(tool, input, prev), status: "offen", t: isFinite(t0) ? t0 : now(),
        herkunft: "cloud", quelle: typeof p.source === "string" && p.source ? p.source.slice(0, 60) : T("cloud.prop.quelle.unbekannt"), cloud_id: p.id};
      await s.doc("coach_vorschlaege/" + lid).set(doc);
      n++;
      await pReport(p.id, "abgeholt");
    }
    /* Bereits abgeholte, lokal aber schon erledigte Vorschläge, deren Meldung damals scheiterte, nachmelden */
    try{
      var ab = await api("GET", "/api/proposals?status=abgeholt");
      var abl = (ab && Array.isArray(ab.proposals) ? ab.proposals : []).slice(0, MAX_PROPOSALS);
      for(var k = 0; k < abl.length; k++){
        var q = abl[k]; if(!q || typeof q.id !== "string") continue;
        var sn = await s.doc("coach_vorschlaege/cl-" + q.id).get();
        if(!sn.exists) continue;
        var st = sn.data().status;
        if(st === "uebernommen" || st === "eingetragen") await pReport(q.id, "uebernommen");
        else if(st === "verworfen") await pReport(q.id, "verworfen", sn.data().verwerfNotiz);
      }
    }catch(e){}
    S.pending = await countOpen();
    if(n || rejected) try{ BL.emit("cloud:proposal", {neu: n, verworfen: rejected}); }catch(e){}
    emitState();
    return n;
  }
  /** Cloud-Vorschlag übernehmen (führt das App-Werkzeug aus) und den Status melden */
  async function pApply(id){
    var d = await BL.guard.proposals.get(id);
    if(!d || d.herkunft !== "cloud") return {ok: false, fehler: "Kein Vorschlag aus der Cloud"};
    var r = await BL.guard.proposals.apply(id);
    if(r.ok){ await pReport(d.cloud_id, "uebernommen"); S.pending = await countOpen(); schedule("proposal"); }
    try{ BL.emit("cloud:proposal", {id: id}); }catch(e){}
    emitState();
    return r;
  }
  async function pDiscard(id){
    var d = await BL.guard.proposals.get(id);
    if(!d || d.herkunft !== "cloud") return false;
    var ok = await BL.guard.proposals.discard(id);
    if(ok){
      var note = d.letzterFehler ? "Beim Übernehmen abgelehnt: " + d.letzterFehler : "";
      try{ var s = await BL.store(""); await s.doc("coach_vorschlaege/" + id).update({verwerfNotiz: note}); }catch(e){}
      await pReport(d.cloud_id, "verworfen", note);
      S.pending = await countOpen();
    }
    try{ BL.emit("cloud:proposal", {id: id}); }catch(e){}
    emitState();
    return ok;
  }

  /* ---------- Sync ---------- */
  function schedule(reason, ms, force){
    if(!canSync()) return;
    clearTimeout(S.timer);
    S.timer = setTimeout(function(){ S.timer = 0; sync({reason: reason, force: !!force}).catch(noop); }, ms == null ? S.debounce : ms);
  }
  function maybeSync(reason){
    if(!canSync()) return;
    var ls = S.cfg.lastSync, age = ls && ls.ok && ls.t ? now() - ls.t : Infinity, dirty = LS.get(DIRTY_KEY) === "1";
    if(age < MIN_AGE_MS && !dirty) return;
    schedule(reason, reason === "start" ? 3000 : 1000, dirty);
  }
  async function doSync(o){
    var res = {ok: false, items: 0, stand: null, proposalsNew: 0}, prevItems = S.cfg.lastSync ? S.cfg.lastSync.items : 0;
    try{
      var cache = fitBody(await buildCache());
      var r = null;
      /* Älterer Server kennt ein Paar noch nicht (400 invalid_cache, "Variante nicht erlaubt: <Werkzeug>:<Variante>"): Paar weglassen und erneut senden
         (höchstens 4 Mal, ein älterer Server kennt bis zu zwei neue Paare); das Weggelassene merkt sich der Lauf bis zum nächsten App-Start */
      cache.items = cache.items.filter(function(it){ return S.skip.indexOf(it.tool + ":" + it.variant) < 0; });
      for(var tries = 0; ; tries++){
        try{ r = await api("PUT", "/api/cache", cache); break; }
        catch(e1){
          var m = tries < 4 && e1 && e1.status === 400 && e1.code === "invalid_cache" ? /Variante nicht erlaubt: ([a-z_]+):(\S+)/.exec(e1.detail || "") : null;
          if(!m) throw e1;
          var n0 = cache.items.length;
          cache.items = cache.items.filter(function(it){ return !(it.tool === m[1] && it.variant === m[2]); });
          if(cache.items.length === n0) throw e1;
          S.skip.push(m[1] + ":" + m[2]);
        }
      }
      res.ok = true; res.items = r && r.stored != null ? r.stored : cache.items.length; res.stand = cache.stand; res.dropped = r && r.dropped ? r.dropped : 0;
      S.cfg.lastSync = {t: now(), ok: true, items: res.items, error: ""};
      LS.del(DIRTY_KEY);
      try{ res.proposalsNew = await pFetch(); }catch(e){ res.proposalError = humanError(e); }
    }catch(e){
      res.error = humanError(e);
      if(e && e.status === 429) S.blockedUntil = now() + Math.max(30, e.retryAfter || 60) * 1000;
      S.cfg.lastSync = {t: now(), ok: false, items: prevItems, error: res.error};
    }
    await saveCfg();
    return res;
  }
  /** Synchronisieren: ein Lauf zur Zeit; Anfragen währenddessen führen zu genau einem Nachlauf */
  function sync(o){
    o = o || {};
    if(!canSync()) return Promise.resolve({ok: false, items: 0, proposalsNew: 0, error: !available() ? T("cloud.err.na") : (!S.cfg.enabled || !S.cfg.consent) ? T("cloud.err.aus") : T("cloud.err.login")});
    if(S.syncP){ S.again = true; return S.syncP; }
    if(!o.force && S.blockedUntil > now()) return Promise.resolve({ok: false, items: 0, proposalsNew: 0, error: T("cloud.err.rate", {min: Math.max(1, Math.ceil((S.blockedUntil - now()) / 60000))})});
    S.syncing = true; emitState();
    var p = doSync(o).then(function(r){
      S.syncing = false; S.syncP = null; emitState();
      if(S.again){ S.again = false; schedule("again", 2000); }
      return r;
    }, function(e){
      S.syncing = false; S.syncP = null; emitState();
      return {ok: false, items: 0, proposalsNew: 0, error: humanError(e)};
    });
    S.syncP = p;
    return p;
  }

  /* ---------- Konto, Export, Serverstand ---------- */
  async function deleteAccount(){
    await ensureLoaded();
    await api("DELETE", "/api/account");
    clearTimeout(S.timer);
    await dropLogin(true);
    S.cfg = normCfg({server: S.cfg.server});
    await saveCfg();
    try{
      var s = await BL.store("");
      var l = await pList();
      for(var i = 0; i < l.length; i++) if(l[i].status === "offen") await s.doc("coach_vorschlaege/" + l[i].id).delete();
      S.pending = await countOpen();
    }catch(e){}
    LS.del(DIRTY_KEY);
    try{ BL.emit("cloud:proposal", null); }catch(e){}
    emitState();
    return {ok: true};
  }
  function exportState(){ return api("GET", "/api/export"); }
  function serverState(){ return api("GET", "/api/state"); }

  /* ---------- Coach-Guthaben: Serverstatus (nur lesen; der Aufruf selbst läuft über fetchRaw in 31-ai-baseline.js) ---------- */
  var COACH_TTL = 5 * 60 * 1000, COACH_FAIL_TTL = 60 * 1000;
  function coachClear(){
    var had = !!CO.data;
    CO.data = null; CO.t = 0; CO.ttl = 0; CO.p = null; CO.gen++;
    if(had){ try{ BL.emit("cloud:coach", null); }catch(e){} }
  }
  /** Gemerkter Status ohne Netz (oder null) */
  function coachStatusCached(){ return CO.data ? clone(CO.data) : null; }
  /** Markiert den gemerkten Status als veraltet (nach einer Coach-Anfrage ändert sich das Restkontingent); der nächste Abruf holt neu */
  function coachStale(){ CO.t = 0; }
  /** Status des Coach-Guthabens: 5 Minuten gemerkt, Fehler 60 Sekunden (dann null). Ohne Anmeldung null und ohne Netzaufruf. */
  async function coachStatus(o){
    o = o || {};
    await ensureLoaded();
    if(!available() || !hasLogin()) return null;
    if(CO.p) return CO.p;
    if(!o.force && CO.t && now() - CO.t < CO.ttl) return coachStatusCached();
    var gen = CO.gen;
    var p = api("GET", "/api/coach/status").then(function(j){
      if(gen !== CO.gen) return null;
      CO.data = isObj(j) && typeof j.enabled === "boolean" ? j : null; CO.t = now(); CO.ttl = CO.data ? COACH_TTL : COACH_FAIL_TTL; CO.p = null;
      try{ BL.emit("cloud:coach", coachStatusCached()); }catch(e){}
      return coachStatusCached();
    }, function(){
      if(gen !== CO.gen) return null;
      CO.data = null; CO.t = now(); CO.ttl = COACH_FAIL_TTL; CO.p = null;
      try{ BL.emit("cloud:coach", null); }catch(e){}
      return null;
    });
    CO.p = p;
    return p;
  }
  /** Roher Aufruf mit Anmeldung für Streams (31-ai-baseline.js): Response, ohne Zeitlimit, mit Signal des Aufrufers */
  function fetchRaw(method, path, o){ return authFetch(method, path, Object.assign({}, o, {raw: true})); }
  async function setBaseUrl(url){
    await ensureLoaded();
    var u = String(url == null ? "" : url).trim();
    var c = u ? cleanUrl(u) : "";
    if(u && !c) return false;
    if(c !== (S.cfg.server.url || "")){ await dropLogin(true); S.cfg.user.email = ""; S.cfg.lastSync = null; S.skip = []; }
    S.cfg.server.url = c;
    await saveCfg(); emitState();
    return true;
  }

  /* ---------- manuelle Alternative: Zusammenfassung als Markdown und JSON ---------- */
  var MD_PICK = {get_profile: "-", get_training: "days=28", get_body: "days=14", get_blood_latest: "-", get_bio_age: "-", get_nutrition: "-", get_supplements: "alle=0",
    get_goals: "alle=0", get_wellbeing: "days=14", get_intake: "days=30", get_injections: "days=90", get_experiments: "-", get_longevity: "-", get_measurements: "*", get_notes: "days=30"};
  var MD_ORDER = ["get_profile", "get_training", "get_blood_latest", "get_bio_age", "get_nutrition", "get_supplements", "get_goals", "get_body", "get_wellbeing", "get_measurements",
    "get_longevity", "get_intake", "get_injections", "get_experiments", "get_notes"];
  function mdCell(v){
    if(v === null || v === undefined) return "";
    var s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return s.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").slice(0, 200);
  }
  function mdTable(arr){
    var cols = [];
    arr.forEach(function(o){ Object.keys(o).forEach(function(k){ if(cols.indexOf(k) < 0 && cols.length < 12) cols.push(k); }); });
    var out = ["| " + cols.join(" | ") + " |", "| " + cols.map(function(){ return "---"; }).join(" | ") + " |"];
    arr.forEach(function(o){ out.push("| " + cols.map(function(c){ return mdCell(o[c]); }).join(" | ") + " |"); });
    return out;
  }
  /** Beliebige Tool-Ausgabe als Markdown: Listen gleichartiger Objekte als Tabelle, Objekte als Aufzählung, Tiefes als JSON */
  function mdOf(v, depth, level){
    var out = [];
    if(Array.isArray(v)){
      if(!v.length) return ["(leer)"];
      if(v.every(function(x){ return isObj(x); })) return mdTable(v.slice(0, 80));
      return ["- " + v.slice(0, 80).map(function(x){ return mdCell(x); }).join(", ")];
    }
    if(isObj(v)){
      Object.keys(v).forEach(function(k){
        var x = v[k];
        if(x === null || x === undefined || x === "") return;
        if(Array.isArray(x) || isObj(x)){
          if(depth >= 2) out.push("- **" + k + "**: `" + mdCell(x) + "`");
          else { out.push(""); out.push(new Array(Math.min(level + 1, 5) + 1).join("#") + " " + k); out = out.concat(mdOf(x, depth + 1, level + 1)); }
        } else out.push("- **" + k + "**: " + mdCell(x));
      });
      return out;
    }
    return [mdCell(v)];
  }
  /** format 2 (Zeilen als Listen, 41-tools-write.js get_measurements) für die Tabelle zu Objekten aufklappen */
  function unfold(d){
    if(!isObj(d) || d.format !== 2 || !Array.isArray(d.felder) || !Array.isArray(d.werte)) return d;
    var o = Object.assign({}, d);
    o.werte = d.werte.map(function(z){ var r = {}; d.felder.forEach(function(f, i){ r[f] = Array.isArray(z) ? z[i] : null; }); return r; });
    delete o.felder;
    return o;
  }
  async function exportForAI(o){
    o = o || {};
    var cache = await buildCache({forExport: true, koerper: o.koerper});
    var d = new Date(), day = ymdLocal(d), base = "baseline-fuer-ki-" + day;
    var pick = {}, i;
    cache.items.forEach(function(it){ pick[it.tool + "|" + it.variant] = it; });
    var md = ["# " + T("cloud.md.titel"), "", T("cloud.md.kopf", {stand: day + " " + hmLocal(d), version: BL.version}), "", T("cloud.md.hinweis"), ""], sections = [];
    for(i = 0; i < MD_ORDER.length; i++){
      var tool = MD_ORDER[i], want = MD_PICK[tool], its = [];
      if(want === "*") its = cache.items.filter(function(it){ return it.tool === tool; });
      else if(pick[tool + "|" + want]) its = [pick[tool + "|" + want]];
      for(var k = 0; k < its.length; k++){
        var it = its[k], title = T("cloud.md.sec." + tool);
        if(sections.indexOf(title) < 0) sections.push(title);
        if(want === "*") title += " (" + it.variant.split("=")[1] + ")";
        md.push("## " + title, "");
        md = md.concat(mdOf(unfold(it.data), 0, 2));
        md.push("");
      }
    }
    var markdown = md.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
    var json = JSON.stringify({format: "baseline-fuer-ki", version: 1, stand: cache.stand, app: cache.app, koerperdaten: cache.koerperdaten,
      hinweis: T("cloud.md.hinweis"), items: cache.items}, null, 1);
    return {markdown: markdown, json: json, filename: base, files: {markdown: base + ".md", json: base + ".json"}, koerperdaten: cache.koerperdaten, items: cache.items.length, sections: sections};
  }

  /* ---------- Statuszeile (Wortlaut: store/cloud-texts.md, Abschnitt 2) ---------- */
  function fmtTime(t){ try{ return BL.i18n.date(new Date(t), "datetime"); }catch(e){ return new Date(t).toLocaleString(); } }
  function statusText(){
    var c = S.cfg;
    if(S.loginPending) return {kind: "pending", text: T("cloud.status.pending")};
    if(!c.enabled) return {kind: "aus", text: T("cloud.status.aus")};
    if(!hasLogin()) return {kind: "login", text: T("cloud.status.login")};
    var ls = c.lastSync;
    if(ls && ls.ok === false && ls.error) return {kind: "fehler", text: T("cloud.status.fehler", {meldung: ls.error})};
    return {kind: "ok", text: T("cloud.status.ok", {email: c.user.email || "–", zeit: ls && ls.t ? fmtTime(ls.t) : "–"})};
  }

  /* ---------- Links ---------- */
  var links = {
    claudeConnectors: "https://claude.ai/customize/connectors",
    chatgptPlugins: "https://chatgpt.com/plugins",
    claudeInstall: function(){ var u = baseUrl() ? baseUrl() + "/mcp" : ""; return u ? "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Baseline&connectorUrl=" + encodeURIComponent(u) : ""; },
    claudeNew: function(prompt){ return "https://claude.ai/new?q=" + encodeURIComponent(String(prompt == null ? "" : prompt)); },
    chatgptNew: function(prompt){ return "https://chatgpt.com/?q=" + encodeURIComponent(String(prompt == null ? "" : prompt)); }
  };

  BL.cloud = {
    available: available, baseUrl: baseUrl, setBaseUrl: setBaseUrl, host: hostOf, connectorUrl: function(){ return baseUrl() ? baseUrl() + "/mcp" : ""; },
    state: state, statusText: statusText, ready: function(){ return ensureLoaded(); },
    optIn: optIn, setKoerperdaten: setKoerperdaten, login: login, handleRedirect: handleRedirect, logout: logout, disable: disable,
    sync: sync, buildCache: buildCache, pairs: pairs,
    proposals: {fetch: pFetch, report: pReport, list: pList, apply: pApply, discard: pDiscard, tools: CLOUD_TOOLS.slice()},
    deleteAccount: deleteAccount, exportState: exportState, serverState: serverState, exportForAI: exportForAI,
    fetchRaw: fetchRaw, coachStatus: coachStatus, coachStatusCached: coachStatusCached, coachStale: coachStale,
    links: links, humanError: humanError, setDebounce: function(ms){ S.debounce = Math.max(0, +ms || 0); }
  };

  /* ---------- Einbindung: Bereich, Zeile in Profil & Mehr, Auslöser ---------- */
  if(!ART){
    try{ BL.nav.register({pane: "cl", token: "cloud", tab: "profil", title: "cloud.title"}); }catch(e){ console.error("Bereich cloud:", e); }
    if(BL.ui && BL.ui.ext){
      BL.ui.ext.add("profil:rows", {id: "cloud", order: 72, icon: "cloud", when: function(){ return available(); },
        label: function(){ return T("cloud.title"); }, sub: function(){ return statusText().text; }, goto: "cloud"});
    }
    /* Rückkehr aus dem Browser (Android: Intent-Filter app.baselinehealth://auth) */
    try{
      if(native() && window.Cap.App && window.Cap.App.addListener){
        window.Cap.App.addListener("appUrlOpen", function(e){ if(e && e.url) handleRedirect(e.url).catch(noop); });
      }
    }catch(e){}
    BL.on("app:ready", function(){
      if(S.inited) return; S.inited = true;
      load().then(function(){
        if(!native()){ try{ handleRedirect(location.href).catch(noop); }catch(e){} }
        else if(window.Cap.App && window.Cap.App.getLaunchUrl){ try{ window.Cap.App.getLaunchUrl().then(function(r){ if(r && r.url) handleRedirect(r.url); }).catch(noop); }catch(e){} }
        maybeSync("start");
      });
    });
    BL.on("app:resume", function(){ maybeSync("resume"); });
    BL.on("snapshot", function(){ if(canSync()) schedule("snapshot"); });
    /* KI-Einwilligung geändert: Anzeige nachziehen; war der Körperdaten-Schalter der Cloud an, gleicht ein Sync den Server an (ohne Freigabe fallen die Körperwerte dort weg) */
    BL.on("consent", function(){ emitState(); if(canSync() && S.cfg.consent && S.cfg.consent.koerperdaten) schedule("consent", 3000, true); });
    BL.on("data:imported", function(){ LS.set(DIRTY_KEY, "1"); });
    BL.on("data:erased", function(){ clearTimeout(S.timer); S.cfg = normCfg(null); dropLogin(true); S.pending = 0; emitState(); });
    /* Zeile und Einstellungen erscheinen erst, wenn die Konfiguration (Server-Override) gelesen ist */
    load();
  }
})();
