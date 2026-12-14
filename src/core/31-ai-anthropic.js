/* ===================================================================
   KI-Anbieter 1: Anthropic Messages API (direkt aus der WebView, Streaming per fetch)
   Besitzer: WP-C (PLAN.md 5.2). Geprüft gegen die Anthropic-Dokumentation (Stand 02.11.2026):
   - Header: x-api-key, anthropic-version (aktuell 2026-10-21; 2023-06-01 funktioniert weiter), anthropic-dangerous-direct-browser-access: true
   - SSE-Ereignisse: message_start, content_block_start/delta/stop, message_delta (usage kumulativ), message_stop, ping, error
   - Deltas: text_delta, input_json_delta, thinking_delta, signature_delta
   - Claude 5 denkt standardmäßig adaptiv: thinking-/redacted_thinking-Blöcke MÜSSEN in der Werkzeug-Schleife unverändert und in
     Originalreihenfolge zurückgegeben werden, sonst antwortet die API mit 400. Denk-Tokens zählen zu max_tokens.
   - temperature/top_p/top_k werden in 2026-10-21 nicht mehr akzeptiert und deshalb nie gesendet.
   Gemeinsame Hilfen (SSE-Leser, Fehlerabbildung) stehen hier und werden auch vom OpenAI-Anbieter genutzt.
   =================================================================== */
var ANTH_BASE = "https://api.anthropic.com";
var ANTH_VERSION = "2026-10-21";

/* ---------- gemeinsame Hilfen ---------- */
function aiErr(code, message, extra){ var e = {code:code, message:message || code}; if(extra) Object.keys(extra).forEach(function(k){ e[k] = extra[k]; }); return e; }
function aiAbortErr(acc){ return aiErr("cancelled", "abgebrochen", {text:acc || ""}); }
function aiSleep(ms, signal){
  return new Promise(function(res, rej){
    var t = setTimeout(function(){ if(signal) signal.removeEventListener("abort", ab); res(); }, ms);
    function ab(){ clearTimeout(t); rej(aiAbortErr("")); }
    if(signal){ if(signal.aborted) return ab(); signal.addEventListener("abort", ab, {once:true}); }
  });
}
/** Fehlerobjekt-Typ der Anthropic-API (aus Body oder Stream-Ereignis) -> HTTP-Status */
function anthStatusOf(type){
  return {invalid_request_error:400, authentication_error:401, billing_error:402, permission_error:403, not_found_error:404, request_too_large:413,
    rate_limit_error:429, api_error:500, timeout_error:504, overloaded_error:529}[type] || 500;
}
/**
 * Liest einen SSE-Körper und ruft onEvent({event, data}) je Ereignis. data bleibt Text (JSON parst der Aufrufer).
 * Behandelt \r\n, mehrzeilige data:-Felder, Kommentarzeilen, Ereignisse über Chunk-Grenzen und ein letztes Ereignis ohne Leerzeile.
 */
async function aiReadSSE(res, onEvent, signal, acc){
  if(!res.body || !res.body.getReader){
    /* ohne Streaming-Körper (alte WebView): ganzen Text lesen und wie einen Stream behandeln */
    var all = await res.text(); aiSplitSSE(all + "\n\n", onEvent, true); return;
  }
  var reader = res.body.getReader(), dec = new TextDecoder(), buf = "";
  var onAbort = function(){ try{ reader.cancel(); }catch(e){} };
  if(signal) signal.addEventListener("abort", onAbort, {once:true});
  try{
    for(;;){
      var r;
      try{ r = await reader.read(); }
      catch(e){
        if((signal && signal.aborted) || (e && e.name === "AbortError")) throw aiAbortErr(acc);
        throw aiErr("network", (e && e.message) || "Stream unterbrochen", {text:acc || ""});
      }
      if(signal && signal.aborted) throw aiAbortErr(acc);
      if(r.done) break;
      buf += dec.decode(r.value, {stream:true});
      buf = aiSplitSSE(buf, onEvent, false);
    }
    buf += dec.decode();
    if(buf.trim()) aiSplitSSE(buf + "\n\n", onEvent, true);
  } finally { if(signal) signal.removeEventListener("abort", onAbort); }
}
/** Zerlegt Puffer in vollständige Ereignisse, gibt den unvollständigen Rest zurück. */
function aiSplitSSE(buf, onEvent){
  buf = buf.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  var parts = buf.split("\n\n"), rest = parts.pop();
  parts.forEach(function(p){
    var ev = "", data = [];
    p.split("\n").forEach(function(line){
      if(!line || line.charAt(0) === ":") return;
      var i = line.indexOf(":"), f = i < 0 ? line : line.slice(0, i), v = i < 0 ? "" : line.slice(i + 1);
      if(v.charAt(0) === " ") v = v.slice(1);
      if(f === "event") ev = v; else if(f === "data") data.push(v);
    });
    if(data.length) onEvent({event:ev, data:data.join("\n")});
  });
  return rest;
}
function aiJSON(s, dflt){ try{ return JSON.parse(s); }catch(e){ return dflt; } }

/* ---------- Anfrage-Bausteine ---------- */
function anthHeaders(key){
  var h = {"content-type":"application/json", "anthropic-version":ANTH_VERSION, "anthropic-dangerous-direct-browser-access":"true"};
  if(key) h["x-api-key"] = key;
  return h;
}
/** Nachrichten in Anthropic-Form bringen: nur role/content, leere Textblöcke entfernen (die API lehnt sie ab). */
function anthMessages(msgs){
  return msgs.map(function(m){
    var c = m.content;
    if(Array.isArray(c)){
      c = c.filter(function(b){ return b && !(b.type === "text" && !String(b.text || "").trim()); }).map(function(b){
        var o = Object.assign({}, b); Object.keys(o).forEach(function(k){ if(k.charAt(0) === "_") delete o[k]; }); return o;
      });
      if(!c.length) c = "(leer)";
    }
    return {role:m.role, content:c};
  });
}
async function anthError(res){
  var m = "", t = "", rid = res.headers && res.headers.get ? res.headers.get("request-id") : "";
  var j2 = null;
  try{ var j = await res.json(); j2 = j; if(j && j.error && typeof j.error === "object"){ m = j.error.message || ""; t = j.error.type || ""; } }catch(e){}
  var extra = {type:t, requestId:rid || undefined};
  if(!m && j2 && typeof j2.error === "string"){
    /* Antwortform von Baseline Cloud: {error:"<code>", detail?, scope?}; Code als type, Retry-After in Sekunden */
    m = typeof j2.detail === "string" ? j2.detail : ""; extra.type = j2.error;
    if(typeof j2.scope === "string") extra.scope = j2.scope;
    var ra = parseInt(res.headers && res.headers.get ? res.headers.get("Retry-After") : "", 10);
    if(isFinite(ra) && ra > 0) extra.retryAfter = ra;
  }
  return aiErr("http_" + res.status, m || res.statusText || "Fehler", extra);
}

/**
 * Ein Modellzug (eine API-Anfrage mit Stream). Gibt den fertigen Assistenten-Inhalt in Anthropic-Form zurück.
 * req: {key, model, system:[string], messages, tools:[{name,description,inputSchema}], maxTokens, signal, onDelta(text), acc}
 * Optional für andere Wege zum selben Format (Baseline-Guthaben): send(body, signal) -> Promise<Response> ersetzt den Direktaufruf, host (für Fehlertexte), noRetry.
 * -> {content:Block[], stop, usage}
 */
async function anthTurn(req){
  var sys = (req.system || []).filter(Boolean);
  var body = {model:req.model, max_tokens:req.maxTokens, stream:true, messages:anthMessages(req.messages)};
  if(sys.length) body.system = sys.map(function(t, i){ var b = {type:"text", text:t}; if(i === sys.length - 1) b.cache_control = {type:"ephemeral"}; return b; });
  if(req.tools && req.tools.length) body.tools = req.tools.map(function(t){ return {name:t.name, description:t.description, input_schema:t.inputSchema || {type:"object", properties:{}}}; });
  var res, attempt = 0, payload = JSON.stringify(body);
  for(;;){
    try{
      res = req.send ? await req.send(payload, req.signal)
        : await fetch(ANTH_BASE + "/v1/messages", {method:"POST", signal:req.signal, headers:anthHeaders(req.key), body:payload});
    }catch(e){
      if((req.signal && req.signal.aborted) || (e && e.name === "AbortError")) throw aiAbortErr(req.acc);
      if(req.send && e && e.code === "login_required") throw aiErr("login_required", "Anmeldung abgelaufen", {text:req.acc || ""});
      throw aiErr("network", (e && e.message) || "fetch fehlgeschlagen", {text:req.acc || "", host:req.host || "api.anthropic.com"});
    }
    if(res.ok) break;
    var err = await anthError(res); err.text = req.acc || "";
    /* einmal wiederholen bei Überlastung (529) bzw. 503 */
    if((res.status === 529 || res.status === 503) && attempt < 1 && !req.noRetry){ attempt++; await aiSleep(1500, req.signal); continue; }
    throw err;
  }
  var blocks = [], stop = null, usage = {input:0, output:0, cacheRead:0, cacheWrite:0};
  function useOf(u){
    if(!u) return;
    if(typeof u.input_tokens === "number") usage.input = u.input_tokens;
    if(typeof u.output_tokens === "number") usage.output = u.output_tokens;
    if(typeof u.cache_read_input_tokens === "number") usage.cacheRead = u.cache_read_input_tokens;
    if(typeof u.cache_creation_input_tokens === "number") usage.cacheWrite = u.cache_creation_input_tokens;
  }
  function handle(ev){
    var d = aiJSON(ev.data, null); if(!d || typeof d !== "object") return;
    var t = d.type || ev.event;
    if(t === "message_start"){ useOf(d.message && d.message.usage); }
    else if(t === "content_block_start"){
      var cb = d.content_block || {};
      blocks[d.index] = {type:cb.type, id:cb.id, name:cb.name, text:cb.text || "", thinking:cb.thinking || "", signature:cb.signature || "", data:cb.data, json:"", input:cb.input};
    } else if(t === "content_block_delta"){
      var b = blocks[d.index], dl = d.delta || {}; if(!b) return;
      if(dl.type === "text_delta"){ b.text += dl.text; if(req.onDelta) req.onDelta(dl.text); }
      else if(dl.type === "input_json_delta"){ b.json += dl.partial_json; }
      else if(dl.type === "thinking_delta"){ b.thinking += dl.thinking || ""; }
      else if(dl.type === "signature_delta"){ b.signature = (b.signature || "") + (dl.signature || ""); }
    } else if(t === "message_delta"){
      if(d.delta && d.delta.stop_reason) stop = d.delta.stop_reason;
      useOf(d.usage);
    } else if(t === "error"){
      var et = d.error && d.error.type;
      throw aiErr("http_" + anthStatusOf(et), (d.error && d.error.message) || "Stream-Fehler", {type:et, text:req.acc || ""});
    }
  }
  await aiReadSSE(res, handle, req.signal, req.acc);
  /* in Anthropic-Form zurück: thinking/redacted_thinking unverändert, tool_use mit geparstem input; Fremdblöcke (fallback …) entfallen */
  var content = [];
  blocks.forEach(function(b){
    if(!b) return;
    if(b.type === "text"){ if(b.text) content.push({type:"text", text:b.text}); }
    else if(b.type === "thinking"){ content.push({type:"thinking", thinking:b.thinking, signature:b.signature}); }
    else if(b.type === "redacted_thinking"){ content.push({type:"redacted_thinking", data:b.data}); }
    else if(b.type === "tool_use"){
      var inp = b.json ? aiJSON(b.json, null) : (b.input && typeof b.input === "object" ? b.input : {});
      content.push({type:"tool_use", id:b.id, name:b.name, input:inp && typeof inp === "object" ? inp : {}, _badJson: b.json && inp === null ? true : undefined});
    }
  });
  return {content:content, stop:stop || "end_turn", usage:usage};
}

/** Modellliste (GET /v1/models). -> string[] */
async function anthListModels(key, signal){
  var out = [], after = "", guard = 0;
  do{
    var url = ANTH_BASE + "/v1/models?limit=100" + (after ? "&after_id=" + encodeURIComponent(after) : "");
    var res;
    try{ res = await fetch(url, {method:"GET", signal:signal, headers:anthHeaders(key)}); }
    catch(e){ if(e && e.name === "AbortError") throw aiAbortErr(""); throw aiErr("network", (e && e.message) || "fetch fehlgeschlagen", {host:"api.anthropic.com"}); }
    if(!res.ok) throw await anthError(res);
    var j = await res.json();
    (j.data || []).forEach(function(m){ if(m && typeof m.id === "string") out.push(m.id); });
    after = j.has_more && j.last_id ? j.last_id : "";
  }while(after && ++guard < 5);
  return out;
}
