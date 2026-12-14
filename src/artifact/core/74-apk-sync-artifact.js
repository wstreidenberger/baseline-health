/* ===================================================================
   Volle Trainingseinheiten aus der Handy-App (APK) ins Artifact (05.12.2026, Nutzer: „Warum kannst du nicht das volle Training ziehen?“).
   Die APK lädt beim Cloud-Sync die Einheiten der letzten 14 Tage vollständig hoch (Werkzeug get_training_sessions, Variante days=14).
   Das Artifact liest sie über den Baseline-Connector des Claude-Kontos (Capability mcp, Server "Baseline", Werkzeug get_training_sessions).
   Den Abgleich (keine Doppel, kein Überschreiben, Papierkorb) macht das Trainingslog (src/modules/tl/script.js, apkAbgleich).

   BL.apkSync.holen({seit, auto}) -> {ok, sessions:[…], stand, grund}
     auto:true = automatischer Lauf: fragt nie nach einer Freigabe (bei „prompt“ nur nach früherem Erfolg)
   =================================================================== */
(function(){
  "use strict";
  var SERVER = "Baseline", TOOL = "get_training_sessions", OK_KEY = "bl.apk.ok";
  var mcpP = null, permP = null, stopAuto = false;
  function use(name){ return (window.claude && typeof window.claude.use === "function" ? window.claude.use(name) : Promise.resolve(null)).then(function(x){ return x || null; }, function(){ return null; }); }
  function mcp(){ if(!mcpP) mcpP = use("mcp"); return mcpP; }
  function perm(){ if(!permP) permP = use("permissions"); return permP; }
  function hadOk(){ try{ return !!localStorage.getItem(OK_KEY); }catch(e){ return false; } }
  function setOk(){ try{ localStorage.setItem(OK_KEY, String(Date.now())); }catch(e){} }
  var FREIGABE = {permission_denied: 1, consent_required: 1, denied: 1, not_granted: 1, user_denied: 1};
  function grundVon(e){
    var c = String((e && e.code) || "");
    if(c === "needs_reauth") return "Die Verbindung zum Baseline-Connector ist abgelaufen. Verbinde ihn in claude.ai unter Einstellungen → Connectors neu.";
    if(c === "server_not_connected" || c === "not_available") return "Der Baseline-Connector ist in deinem Claude-Konto nicht verbunden.";
    if(c === "rate_limited") return "Der Baseline-Connector ist gerade ausgelastet. Später erneut.";
    if(FREIGABE[c]) return "Die Freigabe für den Baseline-Connector fehlt.";
    return "Abruf aus der Handy-App fehlgeschlagen: " + String((e && e.message) || c || "unbekannt").slice(0, 160);
  }
  /* Antwort des Connectors: Objekt (payload) oder Text-Inhalt mit JSON */
  function parse(res){
    var pl = res && res.payload !== undefined ? res.payload : res;
    if(typeof pl === "string"){ try{ pl = JSON.parse(pl); }catch(e){ return null; } }
    if(pl && !Array.isArray(pl.sessions) && Array.isArray(pl.content)){
      var t = pl.content.filter(function(c){ return c && c.type === "text"; }).map(function(c){ return c.text; }).join("");
      try{ pl = JSON.parse(t); }catch(e){ return null; }
    }
    return pl && typeof pl === "object" ? pl : null;
  }
  async function holen(o){
    o = o || {};
    var m = await mcp();
    if(!m) return {ok: false, sessions: [], grund: "Der Baseline-Connector ist auf dieser Seite nicht freigegeben."};
    var p = await perm(), ps = "unavailable";
    if(p && typeof p.state === "function"){ try{ ps = await p.state("mcp:" + SERVER); }catch(e){ ps = "unavailable"; } }
    if(ps === "denied") return {ok: false, sessions: [], grund: "Die Freigabe für den Baseline-Connector wurde abgelehnt. Erlaube sie im Berechtigungsmenü der Seite."};
    /* „prompt“ meldet die Laufzeit offenbar auch nach erteilter Freigabe: automatisch nur nach früherem Erfolg, nie mit Dialog beim Öffnen */
    if(ps === "prompt" && o.auto && (stopAuto || !hadOk())) return {ok: false, sessions: [], freigabe: true, grund: "Freigabe für den Baseline-Connector steht aus: einmal „Aus Handy-App holen“ tippen."};
    var input = {};
    if(o.seit) input.seit = o.seit;
    var res;
    try{ res = await m.callTool(SERVER, TOOL, input, {cache: false}); }
    catch(e){
      if(o.auto && FREIGABE[String((e && e.code) || "")]) stopAuto = true;
      return {ok: false, sessions: [], grund: grundVon(e)};
    }
    var d = parse(res);
    if(!d) return {ok: false, sessions: [], grund: "Antwort des Baseline-Connectors nicht lesbar."};
    if(d.fehler) return {ok: false, sessions: [], grund: String(d.fehler) + (d.hinweis ? " " + String(d.hinweis) : "")};
    setOk(); stopAuto = false;
    var list = Array.isArray(d.sessions) ? d.sessions.filter(function(x){ return x && typeof x.id === "string" && typeof x.date === "string" && Array.isArray(x.ex); }) : [];
    return {ok: true, sessions: list, stand: d.stand || null, app: d.app || null};
  }
  BL.apkSync = {holen: holen, SERVER: SERVER, TOOL: TOOL};
})();
