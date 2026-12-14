/* ===================================================================
   Health-Unterbau im Artifact: der Google-Health-Connector des Claude-Kontos (Capability mcp), PLAN-ARTIFACT 3.3.
   BL.health.useBackend(ext) (70-health.js) tauscht Health Connect / HealthKit gegen den Connector. Die Fassade BL.health.call(tool, input) liefert
   dieselben Payloads wie der Connector selbst, die Zuordnung zu hc_*-Dokumenten (71-health-map.js) bleibt unverändert. Quelle "google-health",
   prio 4, datenquelle "Google Health": feldgleich mit dem täglichen Cloud-Job, damit keine Dubletten entstehen.
   Nur lesen. Blutdruck gibt es bei Google Health nicht: er kommt aus Google Drive (Health-Sync-CSV, 73-bp-drive-artifact.js, H.bpDrive). Auto-Sync ist an
   (Start nach 3 s, Rückkehr zur Seite, höchstens 1x/h; der Cloud-Job läuft unverändert weiter).
   =================================================================== */
(function(){
  var GH = "Google Health", H = BL.health, M = BL.healthMap, mcpP = null, permP = null;
  function use(name){ return (window.claude && typeof window.claude.use === "function" ? window.claude.use(name) : Promise.resolve(null)).then(function(x){ return x || null; }, function(){ return null; }); }
  function mcp(){ if(!mcpP) mcpP = use("mcp"); return mcpP; }
  function perm(){ if(!permP) permP = use("permissions"); return permP; }
  var FATAL = ["needs_reauth", "server_not_connected", "selection_required", "server_not_found", "not_in_manifest", "consent_required", "blocked_by_policy", "approval_required",
    "not_granted", "capability_disabled", "capability_removed", "self_only", "user_changed"];
  var T_CONN = "Füge den Connector in claude.ai unter Einstellungen → Connectors hinzu.";
  var T_NOCAP = "Der Zugriff auf Google Health ist in dieser Ansicht nicht verfügbar. Öffne die Seite in claude.ai und erlaube den Connector.";

  /* MCP-Fehler -> {__bl, code: 'not_available'|'rate_limited'|'tool_error', message (deutsch), mcpCode} */
  function normErr(e){
    if(e && e.__bl) return e;
    var c = String((e && e.code) || ""), m = String((e && e.message) || ""), msg, code = "tool_error";
    if(c === "server_not_connected" || c === "selection_required" || c === "server_not_found") msg = GH + " ist nicht verbunden. " + T_CONN;
    else if(c === "needs_reauth") msg = "Die Verbindung zu " + GH + " ist abgelaufen. Verbinde " + GH + " in claude.ai unter Einstellungen → Connectors neu.";
    else if(c === "not_in_manifest" || c === "consent_required" || c === "approval_required" || c === "not_granted") msg = "Du hast dieser Seite den Zugriff auf " + GH + " nicht erlaubt. Lade die Seite neu, tippe auf „Jetzt abrufen“ und erlaube den Zugriff.";
    else if(c === "blocked_by_policy") msg = "Deine Organisation blockiert den Zugriff auf " + GH + ".";
    else if(c === "capability_disabled" || c === "capability_removed" || c === "user_changed" || c === "self_only") msg = "Der Zugriff auf " + GH + " ist in dieser Ansicht nicht verfügbar. Öffne die Seite in claude.ai und erlaube den Connector.";
    else if(c === "server_unavailable" || c === "upstream_error") msg = GH + " antwortet gerade nicht. Versuche es in ein paar Minuten erneut.";
    else if(c === "rate_limited"){ msg = GH + " begrenzt gerade die Abfragen. Versuche es in einigen Minuten erneut."; code = "rate_limited"; }
    else if(c === "cancelled") msg = "Abruf abgebrochen.";
    else if(c === "tool_error") msg = GH + " meldet einen Fehler: " + (m || "unbekannt").slice(0, 160);
    else msg = GH + ": Abruf fehlgeschlagen (" + (m || c || "unbekannter Fehler").slice(0, 160) + ")";
    if(FATAL.indexOf(c) >= 0) code = "not_available";
    return {__bl: true, code: code, message: msg, mcpCode: c};
  }

  /* Auflistung des Connectors (Verbindungsstatus): verfügbar() und status() fragen kurz nacheinander, deshalb 5 s Zwischenspeicher (performance.now: unabhängig von Testuhren) */
  var listC = null;
  function listing(){
    var now = performance.now();
    if(listC && now - listC.t < 5000) return listC.p;
    var p = mcp().then(function(m){
      if(!m) return {m: null};
      return m.listTools(GH).then(function(res){ return {m: m, res: res}; }, function(e){ return {m: m, err: e}; });
    });
    listC = {t: now, p: p};
    return p;
  }
  /* -> {ok, grund, auth}: grund erklärt, warum der Connector nicht nutzbar ist */
  async function verdict(){
    var L = await listing();
    if(!L.m) return {ok: false, grund: T_NOCAP};
    if(L.err) return {ok: false, grund: normErr(L.err).message};
    var list = (L.res && L.res.servers) || [], s = list.filter(function(x){ return x && x.server === GH; })[0] || list[0];
    if(!s || !s.tools || !s.tools.length) return {ok: false, grund: GH + " ist nicht verbunden. " + T_CONN};
    if(s.authStatus === "needs_reauth") return {ok: false, grund: "Die Verbindung zu " + GH + " ist abgelaufen. Verbinde " + GH + " in claude.ai unter Einstellungen → Connectors neu."};
    return {ok: true, auth: s.authStatus};
  }

  async function call(tool, input){
    var m = await mcp(); if(!m) throw normErr({code: "capability_disabled"});
    try{ return await callOnce(m, tool, input); }catch(e){ listC = null; throw e; }
  }
  async function callOnce(m, tool, input){
    try{ return (await m.callTool(GH, tool, input, {cache: false})).payload; }
    catch(e){
      /* alle Aufrufe lesen nur: abgerissene Verbindungen einmal wiederholen */
      var flaky = e && e.code === "tool_error" && /connection lost|timed? ?out|temporar|ECONNRESET|503|502/i.test(e.message || "");
      if(e && (e.retryable || flaky)){
        await new Promise(function(r){ setTimeout(r, (e.retryAfterMs || 2000) + Math.random() * 500); });
        try{ return (await m.callTool(GH, tool, input, {cache: false})).payload; }catch(e2){ throw normErr(e2); }
      }
      throw normErr(e);
    }
  }

  H.useBackend({
    name: "google-health", src: "google-health", datenquelle: "Google Health", platform: "artifact", autoSyncDefault: true, hasSettings: false, bpDays: 90,
    bpInfo: function(){ return H.bpDrive ? H.bpDrive.info() : null; },
    available: async function(){
      var v = await verdict();
      return v.ok ? {ok: true, platform: "artifact"} : {ok: false, platform: "artifact", reason: v.grund};
    },
    /* base = {letzterSync} aus config/health */
    status: async function(base){
      var st = Object.assign({verbunden: false, gewaehrt: [], verweigert: [], history: null, platform: "artifact"}, base), v = await verdict();
      if(!v.ok){ st.grund = v.grund; return st; }
      st.verbunden = true;
      st.gewaehrt = H.TYPES.filter(function(t){ return t !== "bloodPressure"; });
      st.zusammenfassung = "Schlaf, Puls, HRV, Schritte, Gewicht, Atmung, SpO2 und Hauttemperatur (nur lesen)";
      st.info = "Schlaf, Puls, HRV, Schritte, Gewicht, Atmung, SpO2 und Hauttemperatur kommen über den Google-Health-Connector deines Claude-Kontos. Die Seite liest nur, sie schreibt nie zu Google Health.";
      var bp = H.bpDrive ? await H.bpDrive.status() : null;
      if(bp && bp.ok){ st.zusammenfassung = "Schlaf, Puls, HRV, Schritte, Gewicht, Atmung, SpO2, Hauttemperatur (nur lesen) und Blutdruck (aus Google Drive)"; st.info += " Der Blutdruck kommt aus den Health-Sync-Dateien in Google Drive."; }
      st.hinweis = bp ? H.bpDrive.text(bp) : "Blutdruck kommt hier nicht automatisch: trage ihn von Hand ein oder importiere eine CSV-Datei.";
      return st;
    },
    connect: async function(){
      listC = null;
      var p = await perm();
      if(p){ try{ await p.request(["mcp:" + GH]); }catch(e){} }
      var today = M.ymd(Date.now());
      await call("get_heart_rate_range", {start: M.addDays(today, -1), end: today});   /* der erste Aufruf fragt den Betrachter, falls noch nicht erlaubt */
    },
    openSettings: async function(){ var p = await perm(); if(p && p.manage) await p.manage(); },
    call: async function(tool, input){
      if(tool === "get_blood_pressure") return H.bpDrive ? H.bpDrive.fetch(input) : [];   /* nicht bei Google Health: aus Google Drive (Health-Sync-CSV), wirft nie */
      var pl = await call(tool, input);
      if(tool === "get_sleep_range"){   /* wie das frühere Datenabruf-Modul: src immer google, das Gerät ergibt sich aus dem Minutenraster */
        var list = Array.isArray(pl) ? pl : (pl && (pl.sleep || pl.sessions)) || [];
        list.forEach(function(s){ if(s && typeof s === "object" && !s.src) s.src = "google"; });
      }
      return pl;
    },
    humanError: function(e){ return normErr(e).message; },
    isFatal: function(e){ return !!e && (e.code === "not_available" || FATAL.indexOf(e.mcpCode || e.code) >= 0); }
  });

  /* Hauttemperatur (nur Google Health): gleiches Dokument wie der Cloud-Job und das frühere Datenabruf-Modul */
  var origTypes = M.types;
  M.types = function(ctx){
    var list = origTypes(ctx);
    list.push({typ: "Hauttemperatur", tool: "get_skin_temperature", map: function(p){
      return (p && Array.isArray(p.days) ? p.days : []).filter(function(d){ return d && d.dateTime && d.value && M.isNum(d.value.nightlyRelative); })
        .map(function(d){ return {id: M.safeId("Hauttemperatur__" + d.dateTime), typ: "Hauttemperatur", datum: d.dateTime, felder: {"Abweichung (°C)": M.one(d.value.nightlyRelative)}, n: 1, prio: 4, datenquelle: ctx.datenquelle, quelle: ctx.quelle}; });
    }});
    return list;
  };
})();
