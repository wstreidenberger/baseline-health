/* ===================================================================
   Anbieter "sample": Claude über das Konto des Betrachters (Capability sample des Claude-Artifacts), PLAN-ARTIFACT 3.2.
   Hängt sich über den Erweiterungspunkt aiExtra (30-ai.js) ein. Im Artifact ist "sample" der einzige Anbieter; der API-Schlüssel-Pfad entfällt,
   config/ui.ai.provider bleibt unverändert (der native Build liest ihn weiter). Die Werkzeugschleife läuft INNERHALB von sample (mehrere Runden
   in einem Aufruf); aiRun sieht deshalb nur eine fertige Antwort. Zugriff auf aiErr, aiBase64ToBlob (31-/30-ai) wie die Kern-Dateien.
   Grenzen der Capability: content nur als Text (kein Blockformat), PDF nicht möglich, Bilder nur wenn sample.limits().images existiert,
   Werkzeug-Rückgabe höchstens 32 KB, cache nur mit false zusammen mit tools.
   =================================================================== */
(function(){
  var sampleNsP = null;
  function sampleNs(){
    if(!sampleNsP) sampleNsP = (window.claude && typeof window.claude.use === "function" ? window.claude.use("sample") : Promise.resolve(null)).then(function(s){ return s || null; }, function(){ return null; });
    return sampleNsP;
  }
  async function sampleLimits(){ var s = await sampleNs(); try{ return s && s.limits ? ((await s.limits()) || {}) : {}; }catch(e){ return {}; } }
  var TIERS = {quick: 1, "default": 1, complex: 1};
  function add(text, piece){ return text + (text ? "\n\n" : "") + piece; }

  /* req: {provider, model, system:[string], messages:[{role, content:string|Block[]}], tools, signal, acc, round, purpose, chat, onDelta, onTool, used, modelTier}
     -> {content:[{type:"text", text}], stop:"end_turn"|"max_tokens", usage} */
  async function sampleTurn(req){
    var sample = await sampleNs();
    if(!sample) throw aiErr("no_provider", "Claude ist in dieser Ansicht nicht verfügbar");
    var lim = await sampleLimits(), images = [], last = req.messages.length - 1, mt = [];
    req.messages.forEach(function(m, i){
      var text = "";
      if(typeof m.content === "string") text = m.content;
      else (m.content || []).forEach(function(b){
        if(!b) return;
        if(b.type === "text") text = add(text, b.text);
        else if(b.type === "image"){
          if(i === last && m.role === "user") images.push(aiBase64ToBlob(b.source.data, b.source.media_type));
          else text = add(text, "[Bild aus einer früheren Nachricht, nicht erneut gesendet]");
        }
        else if(b.type === "document") throw aiErr("pdf_unsupported", "PDF wird über das Claude-Konto nicht unterstützt");
        else if(b.type === "tool_result") text = add(text, "[Werkzeugergebnis] " + String(b.content == null ? "" : b.content));
      });
      if(!text.trim()) text = "(leer)";
      var role = m.role === "assistant" ? "assistant" : "user";
      if(mt.length && mt[mt.length - 1].role === role) mt[mt.length - 1].content += "\n\n" + text; else mt.push({role: role, content: text});
    });
    /* Standardanweisungen: führender user-Turn (die Capability kennt keine system-Rolle); aufeinanderfolgende gleiche Rollen liest sie als einen Turn */
    var sys = (req.system || []).filter(Boolean).join("\n\n"), turns = sys ? [{role: "user", content: sys}].concat(mt) : mt;
    if(!turns.length || turns[turns.length - 1].role !== "user") turns.push({role: "user", content: "Bitte fortfahren."});
    var tier = TIERS[req.modelTier] ? req.modelTier : (req.purpose === "photos" ? "complex" : "default");
    var opts = {cache: false, modelTier: tier, signal: req.signal, onText: function(t){ if(t && t.delta) req.onDelta(t.delta); }};
    if(images.length){
      if(!lim.images) throw aiErr("images_unavailable", "Bilder können in dieser Ansicht nicht an Claude gesendet werden");
      opts.images = images.slice(0, lim.images.maxCount || images.length);
    }
    if(req.tools && req.tools.length){
      if(!lim.tools) throw aiErr("tools_unavailable", "Werkzeuge sind in dieser Ansicht nicht verfügbar");
      opts.tools = req.tools.map(function(t){
        return {name: t.name, description: String(t.description || "").slice(0, 1000), inputSchema: t.inputSchema || {type: "object", properties: {}},
          execute: async function(input, ctx){
            var out;
            try{ out = await t.execute(input || {}, {signal: ctx && ctx.signal, chat: req.chat || ""}); }
            catch(e){
              if(req.used) req.used.push({name: t.name, ok: false});
              if(req.onTool){ try{ req.onTool({name: t.name, input: input, ok: false, result: {fehler: (e && e.message) || String(e)}}); }catch(x){} }
              throw e instanceof Error ? e : new Error((e && e.message) || String(e));
            }
            if(req.used) req.used.push({name: t.name, ok: true});
            if(req.onTool){ try{ req.onTool({name: t.name, input: input, ok: true, result: out}); }catch(x){} }
            return out === undefined ? "ok" : out;
          }};
      });
    }
    /* 2.35.0 (B2, Meldung Nutzer 22.11.): invalid_request/upstream_error/transform_error kommen von der Capability auch vorübergehend.
       Einmal still wiederholen, solange weder Text gestreamt noch ein Werkzeug gelaufen ist (sonst würde doppelt geschrieben). */
    var streamed = false, toolsBefore = req.used ? req.used.length : 0, onText0 = opts.onText;
    opts.onText = function(t){ if(t && t.delta) streamed = true; onText0(t); };
    var r;
    try{ r = await sample(turns, opts); }   /* Fehler {code, message, text?} werden von aiRun durchgereicht (e.text = bisheriger Text) */
    catch(e){
      var c = e && e.code, again = (c === "invalid_request" || c === "upstream_error" || c === "transform_error") && !streamed && !(e && e.text) &&
        (req.used ? req.used.length : 0) === toolsBefore && !(req.signal && req.signal.aborted);
      if(!again) throw e;
      try{ console.warn("Coach: Capability-Fehler, einmal wiederholt", c, e && e.message); }catch(x){}
      r = await sample(turns, opts);
    }
    return {content: [{type: "text", text: r.text || ""}], stop: r.truncated ? "max_tokens" : "end_turn", usage: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0}};
  }

  aiExtra = {
    provider: function(){ return "sample"; },
    configured: async function(p){ return p === "sample" ? !!(await sampleNs()) : false; },
    turn: {sample: sampleTurn},
    label: function(p){ return p === "sample" ? "Claude über dein Claude-Konto" : null; },
    hint: function(reason){ return reason === "unavailable" ? "Claude ist in dieser Ansicht nicht erreichbar. Öffne die Seite in claude.ai (angemeldet) und erlaube der Seite die Nutzung von Claude." : ""; },
    supports: function(p){ return p === "sample" ? {pdf: false, images: sampleLimits().then(function(l){ return !!l.images; })} : null; },
    humanError: function(e){
      var c = e && e.code;
      if(c === "not_granted") return "Du hast der Seite die Nutzung von Claude nicht erlaubt. Lade die Seite neu und erlaube sie, oder ändere das im Menü „Berechtigungen“ des Artifacts.";
      if(c === "sampling_disabled" || c === "not_declared" || c === "capability_disabled" || c === "capability_removed" || c === "session_expired") return "Claude ist in dieser Ansicht gerade nicht verfügbar (" + c + "). Lade die Seite in claude.ai neu.";
      if(c === "refused") return "Claude hat diese Anfrage abgelehnt.";
      if(c === "empty_completion") return "Claude hat keine Antwort geliefert. Bitte noch einmal versuchen.";
      if(c === "images_unavailable") return "Bilder können in dieser Ansicht nicht an Claude gesendet werden. Nutze dafür die installierte App oder beschreibe den Inhalt als Text.";
      if(c === "image_rejected") return "Claude hat das Bild nicht angenommen (Format, Größe oder Anzahl).";
      if(c === "tools_unavailable") return "Werkzeuge stehen Claude in dieser Ansicht nicht zur Verfügung.";
      if(c === "pdf_unsupported") return "PDF-Dateien gehen über das Claude-Konto nicht. Fotografiere die Seiten und hänge die Fotos an, oder nutze die installierte App.";
      if(c === "no_provider") return "Claude ist in dieser Ansicht nicht verfügbar. Öffne die Seite in claude.ai.";
      if(c === "invalid_request" || c === "upstream_error" || c === "queue_overflow" || c === "transform_error"){
        /* 2.35.0 (B2): Wortlaut der Capability mit anzeigen (gekürzt), damit sich die Ursache eingrenzen lässt */
        var det = e && typeof e.message === "string" && e.message !== c ? e.message.replace(/\s+/g, " ").trim().slice(0, 160) : "";
        return "Claude konnte die Anfrage nicht verarbeiten (" + c + (det ? ": " + det : "") + "). Bitte noch einmal versuchen.";
      }
      return null;
    },
    testKey: async function(){ var ok = !!(await sampleNs()); return {ok: ok, message: ok ? "Claude über dein Claude-Konto ist bereit; ein Schlüssel ist nicht nötig." : "Claude ist in dieser Ansicht nicht verfügbar.", models: []}; },
    listModels: async function(){ return []; }
  };
})();
