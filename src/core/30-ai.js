/* ===================================================================
   3. KI-ADAPTER (BL.ai)
   Besitzer: WP-C (PLAN.md 5.2). Zwei Anbieter (31-ai-anthropic.js, 32-ai-openai.js) hinter einer gemeinsamen Werkzeug-Schleife.
   Leitplanken laufen immer mit: Systemregeln, Notfall-Zusatz, Werkzeug-Hülle (Vorschlag statt Schreiben), Einwilligung (33-guardrails.js).
   Der API-Schlüssel liegt in BL.secure (nie in config/ui, nie im Export). Tests: BL.ai.setMock(fn) ersetzt nur den Modellzug, die Schleife,
   Leitplanken und Werkzeuge laufen echt.
   =================================================================== */
var aiMock = null;
var aiKeySeen = {anthropic:false, openai:false};
var AI_MODELS_KNOWN = ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5", "claude-fable-5-1"];
/* Erweiterungspunkt für zusätzliche Anbieter ohne Schlüssel (im Artifact-Ziel: src/artifact/core/36-ai-sample.js). Im nativen Build bleibt er null.
   {provider(), configured(p), turn:{[p]:fn(req)}, label(p), hint(reason), supports(p), humanError(e), testKey(p), listModels(p)} */
var aiExtra = null;
function aiIsExt(p){ return !!(aiExtra && aiExtra.turn && aiExtra.turn[p]); }

function aiCfg(){ return (state.cfg && state.cfg.ai) || {}; }
/* Baseline-Guthaben nur, wenn gewählt UND die Cloud angemeldet ist (31-ai-baseline.js); sonst still Anthropic. Im Artifact liefert aiExtra immer "sample". */
function aiProvider(){
  var x = aiExtra && aiExtra.provider && aiExtra.provider(); if(x) return x;
  var p = aiCfg().provider;
  return p === "openai" ? "openai" : (p === "baseline" && blCoachAvailable()) ? "baseline" : "anthropic";
}
function aiBaseUrl(){ var o = aiCfg().openai; return (o && o.baseUrl) || ""; }
function aiModelOf(p){
  var c = aiCfg();
  if(p === "baseline"){ var cs = blCoachStatusCached(); return (cs && cs.model) || DEFAULT_MODEL; }
  return p === "openai" ? ((c.openai && c.openai.model) || "") : (c.model || DEFAULT_MODEL);
}
function aiMaxTokens(o){ var n = o && o.maxTokens; if(typeof n === "number" && n > 0) return n; n = aiCfg().maxTokens; return typeof n === "number" && n > 0 ? n : AI_MAXTOKENS_DEFAULT; }
async function aiKey(p){ if(!SEC_KEYS[p]) return null; await secMigration; return await BL.secure.get(SEC_KEYS[p]); }
async function aiConfigured(p){
  if(aiMock) return true;
  if(aiIsExt(p)) return !!(await aiExtra.configured(p));
  if(p === "baseline"){ var bs = await blCoachStatus(false); return !!(bs && bs.enabled); }
  if(p === "openai") return !!aiBaseUrl();
  var k = await aiKey("anthropic"); aiKeySeen.anthropic = !!k; return !!k;
}

/** Was der Anbieter mit Dateien kann: {pdf, images} (images darf ein Promise sein). Standard: Anthropic beides, eigener Endpunkt keine PDF. */
function aiSupports(p){ var s = aiExtra && aiExtra.supports && aiExtra.supports(p); return s || ((p === "openai" || p === "baseline") ? {pdf:false, images:true} : {pdf:true, images:true}); }

/** Verständliche Fehlermeldung für alle Anbieter (Quelltext deutsch, übersetzt über BL.t). */
function humanError(e){
  if(aiExtra && aiExtra.humanError){ var xt = aiExtra.humanError(e); if(xt) return xt; }
  var c = e && e.code, m = (e && e.message) || "", h = (e && e.host) || "";
  if(c === "cancelled") return "";
  if(c === "no_provider") return BL.t("KI nicht eingerichtet. Hinterlege in den Einstellungen unter „KI“ einen Anbieter und den Schlüssel bzw. den Endpunkt.");
  if(c === "consent_required") return BL.t("Ohne deine Einwilligung zur Datenübermittlung ist die KI aus. Du kannst sie jederzeit im Coach oder in den Einstellungen erteilen.");
  if(c === "login_required") return BL.t("Die Anmeldung bei Baseline Cloud ist abgelaufen. Melde dich unter „Cloud“ neu an.");
  if(c === "report_own_key") return BL.t("Report-Fragen gehen nur mit eigenem Schlüssel. Trage ihn in den Einstellungen unter „KI“ ein.");
  var ty = e && e.type;
  if(ty === "coach_disabled") return BL.t("Das Baseline-Guthaben ist auf dem Server nicht aktiviert. Nutze in den Einstellungen unter „KI“ deinen eigenen Schlüssel.");
  if(ty === "coach_not_allowed") return BL.t("Dieses Konto ist für das Baseline-Guthaben nicht freigeschaltet. Nutze in den Einstellungen unter „KI“ deinen eigenen Schlüssel.");
  if(ty === "quota_exceeded"){
    if(e.scope === "month") return BL.t("Das Monatskontingent des Baseline-Guthabens ist aufgebraucht. Es wird zum Monatsanfang zurückgesetzt.");
    if(e.scope === "global") return BL.t("Das Baseline-Guthaben ist heute für alle ausgeschöpft. Bitte morgen noch einmal versuchen.");
    return BL.t("Das Tageskontingent des Baseline-Guthabens ist aufgebraucht. Es wird in etwa {h} Stunden wieder frei.", {h: Math.max(1, Math.ceil((e.retryAfter || 3600) / 3600))});
  }
  if(ty === "upstream_config") return BL.t("Das Baseline-Guthaben ist gerade nicht erreichbar (Konfigurationsfehler auf dem Server). Bitte später erneut versuchen.");
  if(c === "pdf_unsupported") return BL.t("Dieser Endpunkt kann keine PDF-Dateien lesen. Mache stattdessen Fotos der Seiten oder wechsle in den Einstellungen zu Anthropic.");
  if(c === "rate_limited") return BL.t("Zu viele Anfragen. Bitte kurz warten und noch einmal versuchen.");
  if(c === "prompt_too_large") return BL.t("Die Unterhaltung ist zu lang geworden. Starte einen neuen Chat.");
  if(c === "network") return e && e.local
    ? BL.t("Verbindung zu {host} nicht möglich. Läuft der Server, ist die Adresse richtig und ist dort der Zugriff aus Browsern (CORS) erlaubt? Details: {details}", {host: h || BL.t("dem Endpunkt"), details: m})
    : BL.t("Verbindung zu {host} nicht möglich. Prüfe die Internetverbindung. Details: {details}", {host: h || "api.anthropic.com", details: m});
  if(/credit balance is too low/i.test(m || "")) return BL.t("Das Guthaben beim KI-Anbieter ist aufgebraucht. Lade es im Konto des Anbieters auf oder wechsle in den Einstellungen zum Baseline-Guthaben.");
  if(c === "http_400") return BL.t("Die KI hat die Anfrage abgelehnt (400): {details}", {details: m});
  if(c === "http_401") return BL.t("API-Schlüssel ungültig oder abgelaufen (401). Bitte in den Einstellungen prüfen.");
  if(c === "http_402") return BL.t("Beim KI-Anbieter ist ein Abrechnungsproblem aufgetreten (402). Prüfe Guthaben und Zahlungsdaten im Konto des Anbieters.");
  if(c === "http_403") return BL.t("Der Schlüssel hat keinen Zugriff auf dieses Modell oder diese Funktion (403).");
  if(c === "http_404") return BL.t("Modell oder Adresse nicht gefunden (404). Prüfe Modellname und Endpunkt in den Einstellungen.");
  if(c === "http_413") return BL.t("Die Anfrage ist zu groß (413). Sende weniger oder kleinere Dateien.");
  if(c === "http_429") return BL.t("Rate-Limit des Anbieters erreicht (429). Bitte später erneut versuchen.");
  if(c === "http_529" || c === "http_503") return BL.t("Der KI-Anbieter ist gerade überlastet ({code}). Bitte später erneut versuchen.", {code: c.slice(5)});
  if(c === "http_500" || c === "http_504") return BL.t("Der KI-Anbieter hat einen Fehler gemeldet ({code}). Bitte später erneut versuchen.", {code: c.slice(5)});
  if(/^http_/.test(c || "")) return BL.t("KI-Anbieter: {details} ({code})", {details: m || BL.t("Fehler"), code: c.slice(5)});
  return m || BL.t("Unbekannter Fehler");
}

/* ---------- Hilfen für die Schleife ---------- */
function aiBlocks(msgs){ var o = []; msgs.forEach(function(m){ if(Array.isArray(m.content)) m.content.forEach(function(b){ if(b) o.push(b); }); }); return o; }
/** „Datei im Kontext“: Bild, PDF und jeder Textblock, der aus einer Datei stammt (Rahmen von BL.guard.wrapFile/wrapFileText). Unabhängig vom Dateityp. */
function aiHasFiles(msgs){ return aiBlocks(msgs).some(function(b){ return b.type === "image" || b.type === "document" || (b.type === "text" && BL.guard.isFileFrame(b.text)); }); }
function aiHasPdf(msgs){ return aiBlocks(msgs).some(function(b){ return b.type === "document"; }); }
function aiLastUserText(msgs){
  for(var i = msgs.length - 1; i >= 0; i--){
    var m = msgs[i]; if(m.role !== "user") continue;
    if(typeof m.content === "string") return m.content;
    if(Array.isArray(m.content)){
      var t = m.content.filter(function(b){ return b && b.type === "text"; }).map(function(b){ return b.text; }).join("\n");
      if(t) return t;
    }
  }
  return "";
}
/** Simulierter Modellzug für Tests. fn({op:'turn', provider, model, system, messages, tools, round, purpose}) -> string | {text, toolCalls:[{name,input}], stop?, delay?} */
async function mockTurn(req){
  var r = await aiMock({op:"turn", provider:req.provider, model:req.model, system:req.system.slice(), messages:clone(req.messages), tools:(req.tools || []).map(function(t){ return {name:t.name, description:t.description, inputSchema:t.inputSchema}; }), round:req.round, purpose:req.purpose});
  if(typeof r === "string") r = {text:r};
  if(!r || typeof r !== "object") r = {text:""};
  if(r.error) throw r.error;
  var content = [];
  if(r.text){
    var parts = String(r.text).match(/[\s\S]{1,14}/g) || [];
    for(var i = 0; i < parts.length; i++){
      if(req.signal && req.signal.aborted) throw aiAbortErr(req.acc);
      if(req.onDelta) req.onDelta(parts[i]);
      await aiSleep(r.delay == null ? 4 : r.delay, req.signal);
    }
    content.push({type:"text", text:String(r.text)});
  }
  var calls = r.toolCalls || r.tool_calls || [];
  calls.forEach(function(c, i){ content.push({type:"tool_use", id:c.id || ("mock_" + req.round + "_" + i), name:c.name, input:c.input || {}}); });
  return {content:content, stop:calls.length ? "tool_use" : (r.stop || "end_turn"), usage:{input:0, output:0, cacheRead:0, cacheWrite:0}};
}

async function aiRun(o, prov, key){
  var msgs = o.messages.map(function(m){ return {role:m.role, content:m.content}; });
  var hasFiles = !!o.files || aiHasFiles(msgs);   /* o.files: Aufrufer meldet Dateiinhalt ausdrücklich (z. B. Coach mit Anhang) */
  var sc = BL.guard.scan(aiLastUserText(msgs));
  var guth = prov === "baseline";   /* Baseline-Guthaben: Regelblock und Hinweise ohne die Namen, die der Server dort entfernt */
  var system = [BL.guard.systemRules({guthaben:guth})];
  if(o.system) system.push(String(o.system));
  var extras = BL.guard.extras(sc, hasFiles, {guthaben:guth}); if(extras.length) system.push(extras.join("\n"));
  var proposals = [];
  var tools = BL.guard.wrapTools(o.tools || [], {chat:o.chat || "", files:hasFiles, guthaben:guth, maxCalls:o.maxCalls, onProposal:function(d){ proposals.push(d); if(o.onProposal){ try{ o.onProposal(d); }catch(e){} } }});
  var byName = {}; tools.forEach(function(t){ byName[t.name] = t; });
  var model = o.model || aiModelOf(prov);
  if(!aiMock && prov === "openai" && !model){
    try{ model = (await oaiListModels(aiBaseUrl(), key, o.signal))[0] || ""; }catch(e){}
    if(!model) throw aiErr("no_provider", "Kein Modell gewählt – trage in den Einstellungen unter „KI“ ein Modell des Endpunkts ein.");
  }
  var acc = "", usage = {input:0, output:0, cacheRead:0, cacheWrite:0}, used = [], truncated = false;
  var turn = aiMock ? mockTurn : (aiIsExt(prov) ? aiExtra.turn[prov] : (prov === "baseline" ? blTurn : (prov === "openai" ? oaiTurn : anthTurn)));
  /* C4-E8: eine Grenze für Werkzeuge: limits.toolCalls (oder o.maxCalls); die Schleife ist nur die Notbremse: nach dem letzten erlaubten Aufruf kommt der Hinweis, danach ein Zug für die Antwort */
  var maxRounds = (o.maxCalls || (BL.guard.limits() || {}).toolCalls || 12) + 2;
  for(var round = 0; round < maxRounds; round++){
    if(o.signal && o.signal.aborted) throw aiAbortErr(acc);
    var started = false;
    var req = {provider:prov, key:key, baseUrl:aiBaseUrl(), model:model, system:system, messages:msgs, tools:tools, maxTokens:aiMaxTokens(o), signal:o.signal, acc:acc, round:round, purpose:o.purpose || "",
      chat:o.chat || "", onTool:o.onTool, used:used, modelTier:o.modelTier,
      onDelta:function(d){ if(!started){ started = true; if(acc) acc += "\n\n"; } acc += d; if(o.onText) o.onText({text:acc, delta:d}); }};
    var t;
    try{ t = await turn(req); }
    catch(e){ if(e && typeof e === "object" && e.code){ if(e.text == null || e.text === "") e.text = acc; throw e; } throw aiErr("error", (e && e.message) || String(e), {text:acc}); }
    ["input", "output", "cacheRead", "cacheWrite"].forEach(function(k){ usage[k] += (t.usage && t.usage[k]) || 0; });
    var calls = t.content.filter(function(b){ return b.type === "tool_use"; });
    if(!started){
      /* Anbieter ohne Deltas (z. B. nicht streamender Server): Text nachtragen */
      var whole = t.content.filter(function(b){ return b.type === "text"; }).map(function(b){ return b.text; }).join("");
      if(whole){ if(acc) acc += "\n\n"; acc += whole; if(o.onText) o.onText({text:acc, delta:whole}); }
    }
    if(t.stop !== "tool_use" || !calls.length){
      if(t.stop === "max_tokens"){ truncated = true; acc += (acc ? "\n\n" : "") + BL.t("(Die Antwort wurde wegen des Längenlimits abgeschnitten. Frage ggf. nach einer Fortsetzung oder erhöhe das Limit in den Einstellungen.)"); }
      if(t.stop === "refusal" && !acc) acc = "Das Modell hat diese Anfrage aus Sicherheitsgründen abgelehnt.";
      return {text:acc, rounds:round + 1, usage:usage, stop:t.stop, truncated:truncated, proposals:proposals, tools:used, scan:sc};
    }
    msgs.push({role:"assistant", content:t.content});
    var results = [];
    for(var i = 0; i < calls.length; i++){
      var tb = calls[i], tool = byName[tb.name], out, isErr = false;
      if(o.signal && o.signal.aborted) throw aiAbortErr(acc);
      try{
        if(!tool){
          /* Paket A (H-1): Werkzeug eines ausgeblendeten Bereichs: Grund nennen statt „unbekannt“ */
          var tb_b = null; try{ tb_b = BL.tools && BL.tools.bereichVon ? BL.tools.bereichVon(tb.name) : null; if(tb_b && !(BL.bereiche && !BL.bereiche.an(tb_b))) tb_b = null; }catch(e){ tb_b = null; }
          if(tb_b) throw new Error("Werkzeug nicht verfügbar: Der Bereich " + BL.bereiche.name(tb_b) + " ist ausgeblendet. Der Nutzer kann ihn unter Einstellungen, Bereiche einschalten.");
          throw new Error("Unbekanntes Werkzeug: " + tb.name);
        }
        if(tb._badJson) throw new Error("Die Eingabe des Werkzeugs war kein gültiges JSON.");
        out = await tool.execute(tb.input, {signal:o.signal, chat:o.chat || ""});
      }catch(e){ isErr = true; out = BL.guard.capOut({fehler:(e && e.message) || String(e)}); }
      var txt; try{ txt = typeof out === "string" ? out : JSON.stringify(out); }catch(e){ txt = String(out); }
      if(txt == null) txt = "ok";
      used.push({name:tb.name, ok:!isErr});
      if(o.onTool){ try{ o.onTool({name:tb.name, input:tb.input, ok:!isErr, result:out}); }catch(e){} }
      results.push({type:"tool_result", tool_use_id:tb.id, content:txt, is_error:isErr});
    }
    msgs.push({role:"user", content:results});
  }
  return {text:acc + (acc ? "\n\n" : "") + BL.t("(Abgebrochen: mehr als {n} Werkzeugrunden.)", {n:maxRounds}), rounds:maxRounds, usage:usage, stop:"max_rounds", truncated:true, proposals:proposals, tools:used, scan:sc};
}

/* ---------- Bilder für die KI vorbereiten (längste Kante <= 1568 px, JPEG) ---------- */
function aiBlobToBase64(blob){
  return new Promise(function(res, rej){
    var fr = new FileReader();
    fr.onload = function(){ var s = String(fr.result || ""); res(s.slice(s.indexOf(",") + 1)); };
    fr.onerror = function(){ rej(aiErr("read_failed", "Datei konnte nicht gelesen werden")); };
    fr.readAsDataURL(blob);
  });
}
function aiBase64ToBlob(b64, mime){
  var bin = atob(b64), n = bin.length, u = new Uint8Array(n);
  for(var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], {type:mime || "image/jpeg"});
}
/** src: Blob/File oder {base64, mime}. -> {base64, mime:'image/jpeg', width, height, bytes} */
async function aiPrepImage(src, opt){
  opt = opt || {};
  var lim = BL.guard.limits(), maxEdge = opt.maxEdge || lim.imageMaxEdge || 1568, q = opt.quality || lim.imageQuality || 0.85;
  var blob = (src && src.base64) ? aiBase64ToBlob(src.base64, src.mime) : src;
  var bmp = null, w = 0, h = 0;
  try{ bmp = await createImageBitmap(blob); w = bmp.width; h = bmp.height; }
  catch(e){
    bmp = await new Promise(function(res, rej){
      var u = URL.createObjectURL(blob), im = new Image();
      im.onload = function(){ URL.revokeObjectURL(u); res(im); };
      im.onerror = function(){ URL.revokeObjectURL(u); rej(aiErr("image_failed", "Das Bild konnte nicht gelesen werden")); };
      im.src = u;
    });
    w = bmp.naturalWidth || bmp.width; h = bmp.naturalHeight || bmp.height;
  }
  var sc = Math.min(1, maxEdge / Math.max(w, h)), cw = Math.max(1, Math.round(w * sc)), ch = Math.max(1, Math.round(h * sc));
  var cv = document.createElement("canvas"); cv.width = cw; cv.height = ch;
  var cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cw, ch); cx.drawImage(bmp, 0, 0, cw, ch);
  if(bmp.close) try{ bmp.close(); }catch(e){}
  var url = cv.toDataURL("image/jpeg", q), b64 = url.slice(url.indexOf(",") + 1);
  return {base64:b64, mime:"image/jpeg", width:cw, height:ch, bytes:Math.round(b64.length * 0.75)};
}

BL.ai = {
  humanError: humanError,
  knownModels: AI_MODELS_KNOWN,
  provider: aiProvider,
  /** Formatprüfung ohne Netz. -> {ok, key, reason} ; reason ist deutscher Quelltext (BL.t-Schlüssel) */
  keyFormat: function(provider, raw){
    var k = String(raw == null ? "" : raw).replace(/\s+/g, "");
    if(provider === "openai") return {ok: !!k, key: k, reason: ""};
    if(/^sk-a\x6et-admin/.test(k)) return {ok:false, key:k, reason:"Das ist ein Admin-Schlüssel, kein API-Schlüssel."};
    if(/^sk-a\x6et-oat/.test(k)) return {ok:false, key:k, reason:"Das ist ein Anmelde-Token des Claude-Abos. Apps dürfen das nicht nutzen; erstelle einen API-Schlüssel in der Console."};
    if(!/^sk-a\x6et-api\d{2}-[A-Za-z0-9_\-]{20,}$/.test(k)) return {ok:false, key:k, reason:"Das sieht nicht wie ein Anthropic-API-Schlüssel aus (beginnt mit sk-…)."};
    return {ok:true, key:k, reason:""};
  },
  /** supports("pdf"|"images") -> Promise<boolean>: kann der aktuelle Anbieter diese Dateiart lesen? */
  supports: function(kind){ return Promise.resolve(aiSupports(aiProvider())[kind]).then(function(v){ return v !== false && !!v; }); },
  model: function(){ return aiModelOf(aiProvider()); },
  /** Testhaken: ersetzt den Modellzug (siehe mockTurn). setMock(null) schaltet ab. */
  setMock: function(fn){ aiMock = typeof fn === "function" ? fn : null; },
  hasMock: function(){ return !!aiMock; },
  /** -> {provider: Name des nutzbaren Anbieters oder null, selected, label, model, hasKey, configured, consent, reason, mock, insecure} */
  status: async function(){
    var p = aiProvider(), mock = !!aiMock, ext = aiIsExt(p);
    var sel = aiCfg().provider;
    if(!ext && !mock && sel === "baseline" && p !== "baseline"){
      /* Baseline-Guthaben gewählt, aber die Cloud ist nicht angemeldet: Coach gesperrt mit Hinweis, kein stiller Anbieterwechsel in der Anzeige */
      return {provider:null, selected:"baseline", label:"Baseline-Guthaben", model:"", hasKey:false, configured:false, consent:false, reason:"cloud_login", mock:false, insecure:BL.secure.insecure, keyless:true, hint:""};
    }
    var bl = p === "baseline";
    var has = mock || ext || bl ? true : (p === "openai" ? !!(await aiKey("openai")) : !!(await aiKey("anthropic")));
    var configured = mock || (ext ? !!(await aiExtra.configured(p)) : bl ? await aiConfigured(p) : (p === "openai" ? !!aiBaseUrl() : has));
    var cs = null; try{ cs = await BL.guard.consent.get(); }catch(e){}
    var consent = BL.guard.consent.valid(cs, p);
    var model = aiModelOf(p), host = p === "openai" ? gdEndpoint("openai") : "";
    var label = mock ? "Testmodus (simulierte Antworten)" : ext ? ((aiExtra.label && aiExtra.label(p)) || p) : p === "openai" ? "Eigener Endpunkt" + (host ? " (" + host + ")" : "") + (model ? " · " + model : "") : bl ? "Baseline-Guthaben · " + model : "Anthropic · " + model;
    var reason = !configured ? (ext || bl ? "unavailable" : "no_key") : (!consent ? "no_consent" : null);
    return {provider:(configured && consent) ? p : null, selected:p, label:label, model:model, hasKey:has, configured:configured, consent:consent, reason:reason, mock:mock, insecure:BL.secure.insecure,
      keyless:ext || bl, hint:(ext && aiExtra.hint ? aiExtra.hint(reason) : "")};
  },
  /** ask({messages, system?, tools?, onText?, onTool?, onProposal?, signal?, model?, maxTokens?, purpose?, chat?}) -> {text, rounds, usage, stop, proposals, tools} */
  ask: async function(o){
    o = o || {};
    if(!Array.isArray(o.messages) || !o.messages.length) throw aiErr("invalid_request", "messages fehlt");
    var prov = aiProvider();
    if(!(await aiConfigured(prov))) throw aiErr("no_provider", "KI nicht eingerichtet");
    if(prov === "baseline" && o.purpose === "report") throw aiErr("report_own_key", "Report-Fragen gehen nur mit eigenem Schlüssel");
    if(aiSupports(prov).pdf === false && aiHasPdf(o.messages)) throw aiErr("pdf_unsupported", "PDF wird von diesem Anbieter nicht unterstützt");
    /* Einwilligung: nur bei Aufrufen mit purpose (vom Nutzer ausgelöst) darf das Sheet erscheinen; stille Aufrufe (z. B. Trainingskommentar) scheitern leise */
    var ok = await BL.guard.consent.ensure(prov, {interactive: !!o.purpose && o.interactive !== false});
    if(!ok) throw aiErr("consent_required", "Einwilligung fehlt");
    var key = aiMock || aiIsExt(prov) || prov === "baseline" ? "" : (prov === "openai" ? (await aiKey("openai")) || "" : await aiKey("anthropic"));
    return aiRun(o, prov, key);
  },
  /** Verbindungstest. key optional (sonst der gespeicherte). -> {ok, message, models?} */
  testKey: async function(provider, key){
    if(!aiMock && aiIsExt(provider)) return aiExtra.testKey(provider);
    if(!aiMock && provider === "baseline"){
      var ts = await blCoachStatus(true);
      if(!blCoachAvailable()) return {ok:false, message:BL.t("Nicht bei Baseline Cloud angemeldet."), models:[]};
      if(!ts) return {ok:false, message:BL.t("Der Server von Baseline Cloud ist gerade nicht erreichbar."), models:[]};
      if(!ts.enabled) return {ok:false, message:ts.reason === "not_allowed" ? BL.t("Dieses Konto ist für das Baseline-Guthaben nicht freigeschaltet.") : BL.t("Das Baseline-Guthaben ist auf dem Server nicht aktiviert."), models:[]};
      return {ok:true, message:BL.t("Baseline-Guthaben ist bereit ({model}).", {model:ts.model}), models:[ts.model]};
    }
    provider = provider === "openai" ? "openai" : "anthropic";
    try{
      if(aiMock){
        var m = await aiMock({op:"testKey", provider:provider, key:key ? "(gesetzt)" : ""});
        return m && typeof m === "object" ? m : {ok:true, message:"Testmodus: Verbindung simuliert.", models:AI_MODELS_KNOWN.slice()};
      }
      var k = key || await aiKey(provider);
      var models;
      if(provider === "openai") models = await oaiListModels(aiBaseUrl(), k || "");
      else { if(!k) return {ok:false, message:"Kein Schlüssel eingetragen.", models:[]}; models = await anthListModels(k); }
      return {ok:true, message:"Verbindung steht (" + models.length + " Modelle abrufbar).", models:models};
    }catch(e){ return {ok:false, message:humanError(e), error:e, models:[]}; }
  },
  /** Modellkennungen des Anbieters (mit dem gespeicherten Schlüssel). Wirft bei Fehlern. */
  listModels: async function(provider){
    if(!aiMock && aiIsExt(provider)) return aiExtra.listModels(provider);
    if(!aiMock && provider === "baseline"){ var ls = await blCoachStatus(false); return ls && ls.model ? [ls.model] : []; }
    provider = provider === "openai" ? "openai" : "anthropic";
    if(aiMock){
      var m = await aiMock({op:"models", provider:provider});
      return Array.isArray(m) ? m : AI_MODELS_KNOWN.slice();
    }
    if(provider === "openai") return oaiListModels(aiBaseUrl(), await aiKey("openai") || "");
    var k = await aiKey("anthropic"); if(!k) throw aiErr("no_provider", "Kein Schlüssel eingetragen");
    return anthListModels(k);
  },
  /** setKey(provider, key) bzw. setKey(key) für Anthropic. Leerer Schlüssel löscht. -> Promise<boolean> */
  setKey: async function(provider, key){
    if(arguments.length < 2 || (provider !== "anthropic" && provider !== "openai")){ key = provider; provider = "anthropic"; }
    var ok = await BL.secure.set(SEC_KEYS[provider], key);
    aiKeySeen[provider] = !!key && ok;
    return ok;
  },
  hasKey: async function(provider){ provider = provider === "openai" ? "openai" : "anthropic"; var k = await aiKey(provider); aiKeySeen[provider] = !!k; return !!k; },
  /** Bild verkleinern und als JPEG-Base64 liefern (für Anhänge und Fotobewertung) */
  prepImage: aiPrepImage,
  blobToBase64: aiBlobToBase64,
  /** Nur für Tests: SSE-Zerleger, Denk-Filter, einzelne Züge */
  _t: {splitSSE:aiSplitSSE, readSSE:aiReadSSE, thinkFilter:oaiThinkFilter, stripThink:oaiStripThink, oaiMessages:oaiMessages, anthTurn:anthTurn, oaiTurn:oaiTurn}
};
BL.ai.keySeen = function(p){ return !!aiKeySeen[p === "openai" ? "openai" : "anthropic"]; };
