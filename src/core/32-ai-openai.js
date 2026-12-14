/* ===================================================================
   KI-Anbieter 2: OpenAI-kompatibler Endpunkt (z. B. LM Studio auf dem eigenen Rechner)
   Besitzer: WP-C (PLAN.md 5.2). POST {baseUrl}/chat/completions mit stream:true und tools:[{type:'function',function:{…}}].
   Tool-Aufrufe kommen als Teilstücke (delta.tool_calls[index].function.arguments) und werden je index zusammengesetzt; Ende mit „data: [DONE]“.
   Ob ein Zug Werkzeuge aufruft, entscheiden die zusammengesetzten Aufrufe, nicht finish_reason (lokale Server melden dort teils „stop“).
   Bilder gehen als image_url (data-URL) raus; PDF wird hier nicht unterstützt (-> pdf_unsupported). <think>…</think>-Abschnitte werden entfernt.
   Hilfen (aiErr, aiReadSSE, aiJSON, aiAbortErr) stehen in 31-ai-anthropic.js.
   =================================================================== */
function oaiBase(base){ return String(base || "").trim().replace(/\/+$/, ""); }
function oaiHost(base){ try{ return new URL(base).host; }catch(e){ return String(base || "").replace(/^https?:\/\//i, "").split("/")[0]; } }
function oaiHeaders(key){
  var h = {"content-type":"application/json"};
  if(key) h.authorization = "Bearer " + key;
  return h;
}
function oaiPartialSuffix(s, tag){
  var max = Math.min(s.length, tag.length - 1);
  for(var n = max; n > 0; n--) if(tag.indexOf(s.slice(s.length - n)) === 0 && s.slice(s.length - n) === tag.slice(0, n)) return n;
  return 0;
}
/** Filter für <think>…</think> über Chunk-Grenzen. f(chunk) -> sichtbarer Text; f("", true) leert den Puffer. */
function oaiThinkFilter(){
  var inT = false, buf = "";
  return function(chunk, flush){
    buf += chunk || ""; var out = "";
    for(;;){
      if(!inT){
        var i = buf.indexOf("<think>");
        if(i >= 0){ out += buf.slice(0, i); buf = buf.slice(i + 7); inT = true; continue; }
        var keep = flush ? 0 : oaiPartialSuffix(buf, "<think>");
        out += buf.slice(0, buf.length - keep); buf = buf.slice(buf.length - keep); break;
      }
      var j = buf.indexOf("</think>");
      if(j >= 0){ buf = buf.slice(j + 8).replace(/^\s+/, ""); inT = false; continue; }
      buf = flush ? "" : buf.slice(buf.length - oaiPartialSuffix(buf, "</think>")); break;
    }
    return out;
  };
}
/** Fehlt das öffnende <think> (manche Chat-Vorlagen setzen es selbst), steht das Denken vor einem einzelnen </think>. */
function oaiStripThink(text){
  text = String(text || "");
  if(text.indexOf("</think>") >= 0 && text.indexOf("<think>") < 0) text = text.slice(text.indexOf("</think>") + 8);
  return text.replace(/^\s+/, "");
}

/** Neutral (Anthropic-Form) -> OpenAI-Nachrichten */
function oaiMessages(system, msgs){
  var out = [];
  var sys = (system || []).filter(Boolean).join("\n\n");
  if(sys) out.push({role:"system", content:sys});
  msgs.forEach(function(m){
    var c = m.content;
    if(typeof c === "string"){ out.push({role:m.role, content:c}); return; }
    if(!Array.isArray(c)) return;
    if(m.role === "assistant"){
      var txt = "", calls = [];
      c.forEach(function(b){
        if(b.type === "text") txt += (txt ? "\n" : "") + b.text;
        else if(b.type === "tool_use") calls.push({id:b.id, type:"function", function:{name:b.name, arguments:JSON.stringify(b.input || {})}});
      });
      var am = {role:"assistant", content:txt || null};
      if(calls.length) am.tool_calls = calls;
      if(am.content !== null || calls.length) out.push(am);
      return;
    }
    var parts = [], hasImg = false;
    c.forEach(function(b){
      if(b.type === "tool_result"){
        var tc = typeof b.content === "string" ? b.content : JSON.stringify(b.content);
        out.push({role:"tool", tool_call_id:b.tool_use_id, content:tc});
      } else if(b.type === "text"){ if(String(b.text || "").trim()) parts.push({type:"text", text:b.text}); }
      else if(b.type === "image" && b.source && b.source.type === "base64"){
        hasImg = true; parts.push({type:"image_url", image_url:{url:"data:" + (b.source.media_type || "image/jpeg") + ";base64," + b.source.data}});
      } else if(b.type === "document"){ throw aiErr("pdf_unsupported", "PDF wird von diesem Endpunkt nicht unterstützt"); }
    });
    if(parts.length){
      if(hasImg) out.push({role:"user", content:parts});
      else out.push({role:"user", content:parts.map(function(p){ return p.text; }).join("\n\n")});
    }
  });
  return out;
}

/**
 * Ein Modellzug gegen /chat/completions.
 * req: {baseUrl, key, model, system:[string], messages, tools, maxTokens, signal, onDelta(text), acc}
 * -> {content:Block[], stop, usage}
 */
async function oaiTurn(req){
  var base = oaiBase(req.baseUrl);
  if(!base) throw aiErr("no_provider", "Kein Endpunkt eingetragen");
  var body = {model:req.model, messages:oaiMessages(req.system, req.messages), stream:true};
  if(req.maxTokens) body.max_tokens = req.maxTokens;
  if(req.tools && req.tools.length){
    body.tools = req.tools.map(function(t){ return {type:"function", function:{name:t.name, description:t.description, parameters:t.inputSchema || {type:"object", properties:{}}}}; });
  }
  var res;
  try{ res = await fetch(base + "/chat/completions", {method:"POST", signal:req.signal, headers:oaiHeaders(req.key), body:JSON.stringify(body)}); }
  catch(e){
    if((req.signal && req.signal.aborted) || (e && e.name === "AbortError")) throw aiAbortErr(req.acc);
    throw aiErr("network", (e && e.message) || "fetch fehlgeschlagen", {text:req.acc || "", host:oaiHost(base), local:true});
  }
  if(!res.ok){
    var m = "", t = "";
    try{ var j = await res.json(); var er = j && (j.error || j); m = (er && (er.message || er.error)) || ""; t = (er && er.type) || ""; }catch(e){}
    throw aiErr("http_" + res.status, typeof m === "string" ? m : JSON.stringify(m), {type:t, text:req.acc || "", host:oaiHost(base)});
  }
  var calls = [], text = "", finish = null, usage = {input:0, output:0, cacheRead:0, cacheWrite:0};
  var filter = oaiThinkFilter();
  function emit(s){ if(!s) return; text += s; if(req.onDelta) req.onDelta(s); }
  function callAt(tc){
    var idx = typeof tc.index === "number" ? tc.index : -1;
    if(idx < 0 && tc.id){ for(var i = 0; i < calls.length; i++) if(calls[i] && calls[i].id === tc.id){ idx = i; break; } }
    if(idx < 0) idx = tc.id || !calls.length ? calls.length : calls.length - 1;
    return calls[idx] || (calls[idx] = {id:"", name:"", args:""});
  }
  function handle(ev){
    var data = ev.data.trim(); if(!data || data === "[DONE]") return;
    var d = aiJSON(data, null); if(!d) return;
    if(d.error){ throw aiErr("http_" + (d.error.code && /^\d+$/.test(String(d.error.code)) ? d.error.code : 500), d.error.message || "Stream-Fehler", {text:req.acc || ""}); }
    if(d.usage){ usage.input = d.usage.prompt_tokens || usage.input; usage.output = d.usage.completion_tokens || usage.output; }
    var ch = d.choices && d.choices[0]; if(!ch) return;
    var dl = ch.delta || ch.message || {};
    if(typeof dl.content === "string" && dl.content) emit(filter(dl.content));
    if(Array.isArray(dl.tool_calls)) dl.tool_calls.forEach(function(tc){
      var c = callAt(tc);
      if(tc.id && !c.id) c.id = tc.id;
      var fn = tc.function || {};
      if(fn.name && !c.name) c.name = fn.name;
      if(typeof fn.arguments === "string") c.args += fn.arguments;
    });
    if(ch.finish_reason) finish = ch.finish_reason;
  }
  await aiReadSSE(res, handle, req.signal, req.acc);
  emit(filter("", true));
  var content = [];
  var final = oaiStripThink(text);
  if(final) content.push({type:"text", text:final});
  var n = 0;
  calls.forEach(function(c){
    if(!c || !c.name) return;
    var inp = c.args && c.args.trim() ? aiJSON(c.args, null) : {};
    content.push({type:"tool_use", id:c.id || ("call_" + (++n) + "_" + gdRand(5)), name:c.name, input:inp && typeof inp === "object" ? inp : {}});
  });
  var hasCalls = content.some(function(b){ return b.type === "tool_use"; });
  return {content:content, stop:hasCalls ? "tool_use" : finish === "length" ? "max_tokens" : "end_turn", usage:usage, text:final};
}

/** GET {baseUrl}/models -> string[] */
async function oaiListModels(baseUrl, key, signal){
  var base = oaiBase(baseUrl);
  if(!base) throw aiErr("no_provider", "Kein Endpunkt eingetragen");
  var res;
  try{ res = await fetch(base + "/models", {method:"GET", signal:signal, headers:oaiHeaders(key)}); }
  catch(e){ if(e && e.name === "AbortError") throw aiAbortErr(""); throw aiErr("network", (e && e.message) || "fetch fehlgeschlagen", {host:oaiHost(base), local:true}); }
  if(!res.ok){
    var m = ""; try{ var j = await res.json(); m = (j && j.error && (j.error.message || j.error)) || ""; }catch(e){}
    throw aiErr("http_" + res.status, typeof m === "string" ? m : "Fehler", {host:oaiHost(base)});
  }
  var j2 = await res.json(), out = [];
  (j2.data || j2.models || []).forEach(function(m){ var id = typeof m === "string" ? m : (m && (m.id || m.name)); if(id) out.push(String(id)); });
  return out;
}
