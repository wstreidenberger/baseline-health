/* ===================================================================
   Blutdruck im Artifact aus Google Drive (Capability mcp, Server "Google Drive", Werkzeuge search_files und download_file_content). Ab 1.8.1.
   Health Sync schreibt täglich CSV-Dateien in den Ordner DRIVE_FOLDER: "Blutdruck JJJJ.MM.TT Health Connect.csv" (ein Tag) und
   "Blutdruck <von>-<bis> Health Connect.csv" (rollierend 30 Tage). Gespeicherte Datei-IDs veralten (Health Sync löscht alte Dateien):
   jeder Lauf sucht die Dateien neu und liest die neueste Bereichsdatei ganz plus die Tagesdateien danach. Parser, Dateiwahl und Dublettenregel: M.driveFileInfo / drivePick / driveParseCsv / driveMerge in 71-health-map.js.
   BL.health.bpDrive = {fetch(input), status(), text(), info(), SERVER, FOLDER}. 72-health-artifact.js ruft fetch() für get_blood_pressure. Wirft nie:
   der Google-Health-Abruf läuft bei jedem Fehler weiter. Der Baseline-Connector (get_measurements) ist keine Blutdruck-Quelle mehr.
   =================================================================== */
(function(){
  var H = BL.health, M = BL.healthMap, SERVER = "Google Drive", FOLDER = "1WrZvtjfUO1iqGMZehuqgr9P1r-rqW6Xx", MAX_FILES = 40, mcpP = null, permP = null;
  function use(name){ return (window.claude && typeof window.claude.use === "function" ? window.claude.use(name) : Promise.resolve(null)).then(function(x){ return x || null; }, function(){ return null; }); }
  function mcp(){ if(!mcpP) mcpP = use("mcp"); return mcpP; }
  function perm(){ if(!permP) permP = use("permissions"); return permP; }
  var T_ADD = "Füge „Google Drive“ in claude.ai unter Einstellungen → Connectors hinzu.";

  function grundVon(e){
    var c = String((e && e.code) || ""), m = String((e && e.message) || "");
    if(c === "server_not_connected" || c === "selection_required" || c === "server_not_found") return "Blutdruck: Google Drive ist nicht verbunden. " + T_ADD;
    if(c === "needs_reauth") return "Blutdruck: Die Verbindung zu Google Drive ist abgelaufen. Verbinde Google Drive in claude.ai unter Einstellungen → Connectors neu.";
    if(c === "not_in_manifest" || c === "consent_required" || c === "approval_required" || c === "not_granted") return "Blutdruck: Die Freigabe für Google Drive steht aus. Tippe einmal auf „Jetzt abrufen“ und erlaube den Zugriff.";
    if(c === "blocked_by_policy") return "Blutdruck: Deine Organisation blockiert den Zugriff auf Google Drive.";
    if(c === "capability_disabled" || c === "capability_removed" || c === "user_changed" || c === "self_only") return "Blutdruck: Der Zugriff auf Google Drive ist in dieser Ansicht nicht verfügbar. Öffne die Seite in claude.ai und erlaube den Connector.";
    if(c === "rate_limited") return "Blutdruck: Google Drive begrenzt gerade die Abfragen. Versuche es in einigen Minuten erneut.";
    if(c === "server_unavailable" || c === "upstream_error") return "Blutdruck: Google Drive antwortet gerade nicht. Versuche es in ein paar Minuten erneut.";
    return "Blutdruck: Abruf aus Google Drive fehlgeschlagen (" + (m || c || "unbekannter Fehler").slice(0, 160) + ")";
  }

  /* Antworten der Drive-Werkzeuge sind nicht fest verdrahtet: Listen unter files/results/items oder als Feld, Dateiname unter name/title, Inhalt als Base64 */
  function unwrap(pl){
    if(typeof pl === "string"){ try{ return JSON.parse(pl); }catch(e){ return pl; } }
    return pl;
  }
  function filesOf(pl){
    pl = unwrap(pl);
    var list = Array.isArray(pl) ? pl : pl && typeof pl === "object" ? (pl.files || pl.results || pl.items || pl.documents || []) : [];
    if(!Array.isArray(list)) list = [];
    return list.map(function(f){ return f && typeof f === "object" ? {id: f.id || f.fileId, name: f.name || f.title || f.fileName, modified: f.modifiedTime || f.modified || null} : null; }).filter(function(f){ return f && f.id && f.name; });
  }
  function nextToken(pl){ pl = unwrap(pl); return pl && typeof pl === "object" && !Array.isArray(pl) ? pl.nextPageToken || pl.next_page_token || null : null; }
  function b64Text(s){
    var bin = atob(String(s).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/")), by = new Uint8Array(bin.length);
    for(var i = 0; i < bin.length; i++) by[i] = bin.charCodeAt(i);
    return new TextDecoder("utf-8").decode(by);
  }
  function textOf(pl){
    pl = unwrap(pl);
    var c = pl && typeof pl === "object" ? (pl.content != null ? pl.content : pl.data != null ? pl.data : pl.text != null ? pl.text : pl.body) : pl;
    if(c && typeof c === "object" && c.data != null) c = c.data;
    if(typeof c !== "string") return "";
    if(/^﻿?\s*Datum[,;]/i.test(c) || /^﻿?\d{4}[.\-]\d{2}[.\-]\d{2}[ T]/.test(c)) return c;   /* schon Klartext */
    try{ return b64Text(c); }catch(e){ return c; }
  }

  var lc = null, memo = null, stopAuto = false;
  /* Früherer Erfolg: drive_t im Dokument hc_status/letzter_abruf (70-health.js hält dort den letzten Drive-Erfolg auch über einen Ausfall). Wirft nie; Lesefehler = kein früherer Erfolg. */
  async function hadSuccess(){
    try{
      var db = await BL.store("hc_"); if(!db) return false;
      var d = await db.doc("status/letzter_abruf").get();
      var t = d && d.exists ? d.data().drive_t : null;
      return typeof t === "number" && isFinite(t) && t > 0;
    }catch(e){ return false; }
  }
  var FREIGABE = {not_in_manifest: 1, consent_required: 1, approval_required: 1, not_granted: 1};
  var st = {ok: false, grund: "", dateien: 0, drive_t: null, letzter: null, zeilen: 0, verworfen: 0, uebersprungen: 0, t: 0};
  /* Verbindung des Servers "Google Drive" (5 s Zwischenspeicher): -> {m, grund?} */
  function listing(){
    var now = performance.now();
    if(lc && now - lc.t < 5000) return lc.p;
    var p = mcp().then(function(m){
      if(!m) return {m: null, grund: "Blutdruck: Der Zugriff auf Google Drive ist in dieser Ansicht nicht verfügbar (Capability fehlt). Öffne die Seite in claude.ai und erlaube den Connector."};
      return m.listTools(SERVER).then(function(res){
        var list = (res && res.servers) || [], s = list.filter(function(x){ return x && x.server === SERVER; })[0];
        if(!s || !s.tools || !s.tools.length) return {m: m, grund: "Blutdruck: Google Drive ist nicht verbunden. " + T_ADD};
        if(s.authStatus === "needs_reauth") return {m: m, grund: grundVon({code: "needs_reauth"})};
        return {m: m};
      }, function(e){ return {m: m, grund: grundVon(e)}; });
    });
    lc = {t: now, p: p};
    return p;
  }

  async function call(m, tool, input){
    for(var n = 0; ; n++){
      try{ return (await m.callTool(SERVER, tool, input, {cache: false})).payload; }
      catch(e){
        if(n === 0 && e && e.retryable){ await new Promise(function(r){ setTimeout(r, (e.retryAfterMs || 2000) + Math.random() * 500); }); continue; }
        throw e;
      }
    }
  }

  async function loadOnce(auto){
    var s = {ok: false, grund: "", dateien: 0, drive_t: null, letzter: null, zeilen: 0, verworfen: 0, uebersprungen: 0, t: Date.now()};
    st = s;
    var L = await listing();
    if(!L.m || L.grund){ s.grund = L.grund || "Google Drive nicht verfügbar"; return null; }
    var p = await perm(), ps = "unavailable";
    if(p && typeof p.state === "function"){ try{ ps = await p.state("mcp:" + SERVER); }catch(e){ ps = "unavailable"; } }
    if(ps === "denied"){ s.grund = "Blutdruck: Die Freigabe für Google Drive wurde abgelehnt. Erlaube sie im Berechtigungsmenü der Seite."; return null; }
    var autoPrompt = false;
    if(ps === "prompt" && auto){
      /* Die Laufzeit meldet „prompt“ offenbar auch nach erteilter Freigabe: Mit früherem Erfolg wird abgerufen, es sei denn, ein automatischer Versuch ist auf dieser Seite schon an der Freigabe gescheitert */
      if(stopAuto || !(await hadSuccess())){ s.grund = "Blutdruck: Die Freigabe für Google Drive steht aus. Tippe einmal auf „Jetzt abrufen“ und erlaube den Zugriff."; return null; }
      autoPrompt = true;
    }
    /* 1. Suche: jedes Mal neu (Datei-IDs veralten) */
    var found = [], token = null, pages = 0;
    try{
      do{
        var input = {query: "parentId = '" + FOLDER + "' and title contains 'Blutdruck' and trashed = false", orderBy: "modifiedTime desc", pageSize: 100, excludeContentSnippets: true};
        if(token) input.pageToken = token;
        var pl = await call(L.m, "search_files", input);
        found.push.apply(found, filesOf(pl)); token = nextToken(pl); pages++;
      }while(token && pages < 5);
    }catch(e){ lc = null; if(autoPrompt && FREIGABE[String((e && e.code) || "")]) stopAuto = true; s.grund = grundVon(e); return null; }
    var pick = M.drivePick(found).slice(0, MAX_FILES);
    if(!pick.length){ if(!auto) stopAuto = false; s.ok = true; s.drive_t = Date.now(); s.grund = ""; s.leer = true; return {rows: []}; }
    /* 2. Lesen: die Bereichsdatei ganz, dazu die Tagesdateien danach. Eine Datei, die nicht lesbar ist (ID inzwischen gelöscht), wird übersprungen. */
    var rows = [], read = 0, fatal = null;
    for(var i = 0; i < pick.length; i++){
      try{
        var txt = textOf(await call(L.m, "download_file_content", {fileId: pick[i].id}));
        var r = M.driveParseCsv(txt);
        rows.push.apply(rows, r.rows); s.zeilen += r.zeilen; s.verworfen += r.verworfen; read++;
      }catch(e){
        var c = String((e && e.code) || "");
        if(c === "needs_reauth" || c === "blocked_by_policy" || c === "capability_disabled" || c === "capability_removed" || c === "rate_limited"){ fatal = e; break; }
        s.uebersprungen++;
      }
    }
    if(!read){ lc = null; s.grund = fatal ? grundVon(fatal) : "Blutdruck: Die Dateien in Google Drive waren nicht lesbar (" + s.uebersprungen + " übersprungen)."; return null; }
    var merged = M.driveMerge(rows);
    if(!auto) stopAuto = false;   /* ein gelungener manueller Abruf hebt die Sperre auf */
    s.ok = true; s.dateien = read; s.drive_t = Date.now();
    s.letzter = merged.length ? merged[merged.length - 1].t : null;
    if(fatal || s.uebersprungen) s.grund = "Blutdruck: " + (s.uebersprungen + (fatal ? 1 : 0)) + " Datei(en) in Google Drive waren nicht lesbar und wurden übersprungen.";
    return {rows: merged};
  }

  /* Ein Abruf je Sync (60 s Zwischenspeicher, damit mehrere Blöcke einen Lauf teilen) */
  async function fetchRows(input){
    try{
      var o = H.syncOpts ? H.syncOpts() : null, now = performance.now();
      if(!memo || memo.o !== o || now - memo.t > 60000){
        var auto = !!(o && o.auto);
        memo = {o: o, t: now, p: loadOnce(auto).catch(function(e){ st = {ok: false, grund: grundVon(e), dateien: 0, drive_t: null, letzter: null, zeilen: 0, verworfen: 0, uebersprungen: 0, t: Date.now()}; return null; })};
      }
      var r = await memo.p;
      if(!r) return [];
      var a = input && input.start, b = input && input.end;
      return r.rows.filter(function(x){ var d = M.ymd(x.t); return (!a || d >= a) && (!b || d <= b); }).map(function(x){ return Object.assign({source: "drive"}, x); });
    }catch(e){ return []; }
  }

  function zeit(t){ try{ return new Date(t).toLocaleString("de-DE", {dateStyle: "short", timeStyle: "short"}); }catch(e){ return String(t); } }
  function textFor(s){
    if(!s.ok) return s.grund;
    if(!s.t) return "Blutdruck kommt aus Google Drive (Health-Sync-Dateien).";
    if(s.leer) return "Blutdruck: In Google Drive liegt keine Datei „Blutdruck … Health Connect.csv“. Prüfe, ob Health Sync läuft.";
    return "Blutdruck kommt aus Google Drive (Health Sync, " + s.dateien + " Datei" + (s.dateien === 1 ? "" : "en") + ")" + (s.letzter ? ", neueste Messung " + zeit(s.letzter) : "") + "." + (s.grund ? " " + s.grund : "");
  }
  H.bpDrive = {
    SERVER: SERVER, FOLDER: FOLDER, fetch: fetchRows,
    status: async function(){
      if(st.t) return Object.assign({}, st);
      var L = await listing();
      return L.m && !L.grund ? {ok: true, grund: "", dateien: 0, drive_t: null, letzter: null, t: 0} : {ok: false, grund: L.grund || "Google Drive nicht verfügbar", dateien: 0, drive_t: null, letzter: null, t: 0};
    },
    text: function(s){ return textFor(s || st); },
    /* für hc_status/letzter_abruf: bp_via "drive" gilt auch bei Ausfall; bp_hinweis nur, wenn etwas nicht stimmt */
    info: function(){ return {via: "drive", ok: st.ok, hinweis: st.ok && !st.grund && !st.leer ? "" : textFor(st), dateien: st.dateien, drive_t: st.ok ? st.drive_t : null}; }
  };
})();
