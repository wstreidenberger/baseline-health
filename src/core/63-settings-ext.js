/* ===================================================================
   Einstellungsseiten „Anzeige im Training“ (ext-tl) und „Auto-Füllen“ (ext-autofill) (Plan 1.7, Paket A3).
   Beide sind Erweiterungen des Slots settings:sections (Gruppe anzeige bzw. erfassung) und benutzen dieselben Quellen wie die Bereiche selbst:
     tl        BL.config.tlElems / tlPresets, Schlüssel tl in config/ui (BL.config.save)
     autofill  BL.autofill.get / set / setPkg / vorlagen / openPackagesSheet / status
   Texte: Namensraum stg.* (src/i18n/parts/stg.*.json); Elementnamen und Presets sind die vorhandenen Quelltext-Schlüssel aus dem Trainingsmodul.
   =================================================================== */
(function(){
  var doc = document;
  function T(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function modLabel(k){
    try{ if(BL.nav && BL.nav.labelOf) return BL.nav.labelOf(k); }catch(e){}
    return T("module." + k);
  }
  /* Untertitel der Startliste an Ort und Stelle aktualisieren (die Liste zeichnet sich nur bei Slot-Änderungen neu) */
  function refreshSub(id, text){
    try{
      var r = BL.nav && BL.nav.root && BL.nav.root("st"), el = r && r.querySelector('[data-page="ext-' + id + '"] small');
      if(el) el.textContent = text;
    }catch(e){}
  }
  var CSS = "<style>.sx{display:grid;gap:12px}.sx h3{font:600 .95rem var(--f-ui);margin:0}.sx .small{font:var(--t-small);color:var(--g1);line-height:1.45}" +
    ".sx-row{display:flex;align-items:center;gap:12px;min-height:44px;padding:2px 0;cursor:pointer}.sx-row .sx-t{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}" +
    ".sx-row .sx-t b{font-weight:600;overflow-wrap:anywhere}.sx-row .sx-t small{font:var(--t-small);color:var(--g1);overflow-wrap:anywhere}.sx-row input.switch{margin-left:auto}" +
    ".sx-blk{display:grid;gap:8px;padding-top:12px;border-top:1px solid var(--line)}.sx-blk:first-of-type{border-top:0;padding-top:0}" +
    ".sx-seg{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(min-content,1fr);gap:3px;padding:3px;border:1.5px solid var(--line);border-radius:12px;background:var(--surface)}" +
    ".sx-seg>button{min-height:44px;padding:6px 4px;border:0;border-radius:9px;background:transparent;color:var(--g1);font:600 .8125rem/1.2 var(--f-ui);white-space:nowrap}   /* M-14: „Ausführlich“ bricht nicht mehr mitten im Wort */" +
    ".sx-seg>button[aria-pressed=true]{background:var(--accent);color:var(--accent-ink)}.sx-seg>button[disabled]{opacity:.45}" +
    ".sx select{min-height:44px;width:100%}.sx .btn{min-height:44px}</style>";

  /* ---------- Anzeige im Training ---------- */
  var TL_NAMES = [["minimal", "Minimal"], ["standard", "Standard"], ["ausfuehrlich", "Ausführlich"], ["eigene", "Eigene"]];
  function tlCfg(){
    var c = {}, P = BL.config.tlPresets || {};
    try{ c = BL.config.get().tl || {}; }catch(e){}
    var base = P[c.preset] || P.standard || {}, sh = Object.assign({}, base, c.show && typeof c.show === "object" ? c.show : {});
    return {preset: c.preset || "standard", show: sh, vorfrage: c.vorfrage !== false};
  }
  function tlOn(cfg, k){ var v = cfg.show[k]; return k === "erklaer" ? v === true : v !== false; }
  function tlPresetName(p){ var n = TL_NAMES.filter(function(x){ return x[0] === p; })[0]; return T(n ? n[1] : "Standard"); }
  function tlSub(){ return T("stg.tl.sub", {preset: tlPresetName(tlCfg().preset)}); }
  function tlRender(b){
    var c = tlCfg(), E = BL.config.tlElems || {};
    b.innerHTML = CSS + '<div class="sx"><p class="small">' + esc(T("stg.tl.intro")) + "</p>" +
      '<div class="sx-seg" role="group" aria-label="' + esc(T("stg.tl.preset")) + '">' + TL_NAMES.map(function(n){
        return '<button type="button" data-tlx-p="' + n[0] + '" aria-pressed="' + (c.preset === n[0]) + '"' + (n[0] === "eigene" && c.preset !== "eigene" ? " disabled" : "") + ">" + esc(T(n[1])) + "</button>";
      }).join("") + "</div>" +
      '<div class="sx-blk">' + Object.keys(E).map(function(k){
        return '<label class="sx-row" for="tlx-' + esc(k) + '"><span class="sx-t"><b>' + esc(T(E[k])) + '</b></span><input type="checkbox" class="switch" id="tlx-' + esc(k) + '" data-tlx-s="' + esc(k) + '"' + (tlOn(c, k) ? " checked" : "") + "></label>";
      }).join("") + "</div>" +
      /* Paket A (E16): die Frage nach den Einnahmen gehört zu Gesundheit; ohne Gesundheit entfällt der Schalter */
      (BL.bereiche && !BL.bereiche.an("health") ? "" : '<div class="sx-blk"><label class="sx-row" for="tlx-vorfrage"><span class="sx-t"><b>' + esc(T("intake.pre.schalter")) + '</b></span><input type="checkbox" class="switch" id="tlx-vorfrage" data-tlx-v' + (c.vorfrage ? " checked" : "") + "></label></div>") + "</div>";
  }
  function tlBind(section){
    var b = section.querySelector(".ext-body"); if(!b) return;
    tlRender(b);
    var off = BL.on("config", function(){
      if(!b.isConnected){ off(); return; }
      var f = b.getRootNode().activeElement && b.contains(b.getRootNode().activeElement) ? b.getRootNode().activeElement.id : null;
      tlRender(b); refreshSub("tl", tlSub());
      if(f){ var n = b.querySelector("#" + f); if(n) try{ n.focus({preventScroll: true}); }catch(e){} }
    });
    b.addEventListener("click", function(e){
      var p = e.target.closest && e.target.closest("[data-tlx-p]");
      if(p && !p.disabled) BL.config.save({tl: {preset: p.getAttribute("data-tlx-p")}});
    });
    b.addEventListener("change", function(e){
      var s = e.target.closest && e.target.closest("[data-tlx-s]");
      if(s){ var o = {}; o[s.getAttribute("data-tlx-s")] = !!s.checked; BL.config.save({tl: {show: o}}); return; }
      var v = e.target.closest && e.target.closest("[data-tlx-v]");
      if(v) BL.config.save({tl: {vorfrage: !!v.checked}});
    });
  }

  /* ---------- Auto-Füllen ---------- */
  function afGet(){ try{ return BL.autofill.get(); }catch(e){ return null; } }
  function fdate(s){ try{ return BL.i18n.date(s, "short"); }catch(e){ return s; } }
  function afSub(){
    var c = afGet(); if(!c) return "";
    var sp = c.sp.an ? T("stg.af.sub.sp.an", {name: modLabel("supplements"), datum: fdate(c.sp.seit || "")}) : T("stg.af.sub.sp.aus", {name: modLabel("supplements")});
    var er = c.er.an ? T("stg.af.sub.er.an", {name: modLabel("ernaehrung")}) : T("stg.af.sub.er.aus", {name: modLabel("ernaehrung")});
    return sp + " · " + er;
  }
  function lastRun(){
    var st = null; try{ st = BL.autofill.status(); }catch(e){}
    var z = st && st.zuletzt;
    if(!z) return T("stg.af.last.none");
    var d = new Date(z.t), when = "";
    try{ when = BL.i18n.date(d, "datetime"); }catch(e){ when = d.toLocaleString(); }
    return T("stg.af.last.at", {zeit: when, sp: String(z.sp || 0), er: String(z.er || 0)});
  }
  async function afRender(b){
    var c = afGet(); if(!c){ b.innerHTML = ""; return; }
    var vs = [];
    try{ vs = await BL.autofill.vorlagen(); }catch(e){}
    if(!b.isConnected) return;
    var cur = c.er.vorlage, opts = vs.slice();
    if(!opts.some(function(v){ return v.id === cur; })) opts.unshift({id: cur, titel: cur});
    var grund = null; try{ grund = c.er.an ? BL.autofill.erActive().grund : null; }catch(e){}
    var gtxt = grund === "keine_vorlage" ? T("auto.er.keineVorlage", {vorlage: cur}) : grund === "keine_mahlzeiten" ? T("auto.er.keineMahlzeiten", {vorlage: cur}) : "";
    b.innerHTML = CSS + '<div class="sx">' +
      '<div class="sx-blk"><h3>' + esc(modLabel("supplements")) + '</h3><label class="sx-row" for="afx-sp"><span class="sx-t"><b>' + esc(T("auto.sp.title")) + "</b><small>" + esc(c.sp.an ? T("auto.sp.sub.an", {datum: fdate(c.sp.seit || "")}) : T("auto.sp.sub.aus")) +
      '</small></span><input type="checkbox" class="switch" id="afx-sp" data-afx="sp"' + (c.sp.an ? " checked" : "") + "></label>" +
      (c.sp.an ? '<button type="button" class="btn ghost" data-afx-pk>' + esc(T("auto.sp.pakete")) + "</button>" : "") + "</div>" +
      '<div class="sx-blk"><h3>' + esc(modLabel("ernaehrung")) + '</h3><label class="sx-row" for="afx-er"><span class="sx-t"><b>' + esc(T("auto.er.title")) + "</b><small>" + esc(c.er.an ? T("auto.er.sub.an", {datum: fdate(c.er.seit || ""), vorlage: cur}) : T("auto.er.sub.aus", {vorlage: cur})) +
      '</small></span><input type="checkbox" class="switch" id="afx-er" data-afx="er"' + (c.er.an ? " checked" : "") + "></label>" +
      '<label class="small" for="afx-vl">' + esc(T("auto.er.vorlage")) + '</label><select class="input" id="afx-vl" data-afx-vl>' + opts.map(function(v){ return '<option value="' + esc(v.id) + '"' + (v.id === cur ? " selected" : "") + ">" + esc(v.titel) + "</option>"; }).join("") + "</select>" +
      (gtxt ? '<p class="small" role="status">' + esc(gtxt) + "</p>" : "") + "</div>" +
      '<div class="sx-blk"><h3>' + esc(T("stg.af.last")) + '</h3><p class="small" data-afx-last>' + esc(lastRun()) + '</p><p class="small">' + esc(T("stg.af.regel")) + "</p></div></div>";
  }
  function afBind(section){
    var b = section.querySelector(".ext-body"); if(!b) return;
    afRender(b);
    var offs = [];
    function again(){
      if(!b.isConnected){ offs.forEach(function(f){ f(); }); offs = []; return; }
      var ae = b.getRootNode().activeElement, f = ae && b.contains(ae) ? ae.id : null;
      afRender(b).then(function(){ refreshSub("autofill", afSub()); if(f){ var n = b.querySelector("#" + f); if(n) try{ n.focus({preventScroll: true}); }catch(e){} } });
    }
    offs.push(BL.on("autofill", again));
    offs.push(BL.on("config", function(){ if(b.isConnected) again(); }));
    b.addEventListener("change", function(e){
      var sw = e.target.closest && e.target.closest("[data-afx]");
      if(sw){
        var on = sw.checked, bereich = sw.getAttribute("data-afx");
        BL.autofill.set(bereich, {an: on}).then(function(){
          if(on && bereich === "sp" && BL.ui.toast) BL.ui.toast(T("auto.sp.an.toast"), {kind: "ok"});
        }).catch(function(x){ sw.checked = !on; if(BL.ui.toast) BL.ui.toast((x && x.message) || T("intake.err.speichern"), {kind: "bad"}); });
        return;
      }
      var vl = e.target.closest && e.target.closest("[data-afx-vl]");
      if(vl) BL.autofill.set("er", {vorlage: vl.value}).catch(function(x){ if(BL.ui.toast) BL.ui.toast((x && x.message) || T("intake.err.speichern"), {kind: "bad"}); });
    });
    b.addEventListener("click", function(e){
      if(e.target.closest && e.target.closest("[data-afx-pk]")) BL.autofill.openPackagesSheet(section.getRootNode());
    });
  }

  function register(){
    if(!BL.ui || !BL.ui.ext) return;
    BL.ui.ext.add("settings:sections", {id: "tl", group: "anzeige", order: 20, icon: "training", bereich: "training",
      terms: ["Training", "Hinweise", "Analyse", "KI-Kommentar", "Timer", "Preset", "Minimal", "Ausführlich", "Vor dem Training fragen"],
      titel: function(){ return T("stg.tl.title"); }, untertitel: tlSub, html: function(){ return ""; }, bind: tlBind});
    BL.ui.ext.add("settings:sections", {id: "autofill", bereich: "health", group: "erfassung", order: 20, icon: "import",
      terms: ["Auto-Füllen", "automatisch eintragen", "Pakete", "Vorlage", "Supplements", "Ernährung"],
      titel: function(){ return T("stg.af.title"); }, untertitel: afSub, html: function(){ return ""; }, bind: afBind});
  }
  /* BL.ui entsteht in 62-ui.js (vor dieser Datei); die Konfiguration lädt später: Untertitel nach app:ready neu setzen */
  register();
  BL.on("app:ready", function(){
    Promise.resolve(BL.autofill && BL.autofill.load ? BL.autofill.load() : null).catch(function(){}).then(function(){ refreshSub("autofill", afSub()); refreshSub("tl", tlSub()); });
  });
  BL.settingsExt = {tlSub: tlSub, afSub: afSub};
})();
