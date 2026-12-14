var PFX="";

/* Cloud & KI-Connector (Token „cloud“, Bereich cl, Tab Profil & Mehr). Alle Logik steckt in BL.cloud (src/core/92-cloud.js), dieses Modul zeigt sie an:
   Cloud (Einrichten mit Einwilligung, Anmelden, Sync, Körperwerte, Vorschläge aus der Cloud, Beenden), Claude und ChatGPT (Link, der einen Chat mit einer
   Frage öffnet, plus Anleitung zum manuellen Einrichten), Mehr (Datei ohne Cloud, Serverdaten, Fehlerbehebung). Wortlaut: store/cloud-texts.md, Sprachdateien cloud.*.
   Es gibt keinen Link, der den Connector direkt hinzufügt: die Schaltflächen öffnen die Einstellungsseite von Claude bzw. ChatGPT, die Schritte stehen darunter. */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var esc = function(s){ return BL.ui.esc(s); };
  var C = BL.cloud;
  function root(){ return BL.nav.root("cl"); }

  var ui = {sync: "", syncKind: "", login: "", stop: "", koerper: "", chat: {claude: 1, chatgpt: 1}, text: {}, mehr: "", mehrKind: "", seq: 0, koerperDatei: true};
  var armTimer = null;

  function host(){ return C.state().host || ""; }
  function msgHtml(id, text, kind){ return '<p class="msg cl-msg' + (kind ? " " + kind : "") + '" id="' + id + '" role="status">' + esc(text || "") + "</p>"; }
  function setMsg(id, text, kind){ var n = $(id); if(!n) return; n.textContent = text || ""; n.className = "msg cl-msg" + (kind ? " " + kind : ""); }
  function fmtTime(t){ try{ return BL.i18n.date(new Date(t), "datetime"); }catch(e){ return new Date(t).toLocaleString(); } }
  function lines(arr){ return arr.map(function(k){ return "<li>" + esc(T(k)) + "</li>"; }).join(""); }
  function btn(act, label, cls, extra){ return '<button type="button" class="btn ' + (cls || "") + '" data-act="' + act + '"' + (extra || "") + ">" + esc(label) + "</button>"; }
  function openUrl(u){ try{ BL.files.openUrl(u).catch(function(){}); }catch(e){} }

  /* ---------- Beschriftungen und Statuszeile ---------- */
  function labels(){
    var set = function(id, k){ var n = $(id); if(n) n.textContent = T(k); };
    set("segCloud", "cloud.seg.cloud"); set("segClaude", "cloud.seg.claude"); set("segChatgpt", "cloud.seg.chatgpt"); set("segMehr", "cloud.seg.mehr");
    var seg = $("clSeg"); if(seg) seg.setAttribute("aria-label", T("cloud.seg.label"));
  }
  function renderStatus(){
    var el = $("clStatus"); if(!el) return;
    var s = C.state(), st = C.statusText(), kind = {ok: "ok", fehler: "bad", login: "warn"}[st.kind] || "";
    var text = st.text;
    if(!s.available) text = T(BL.profiles && BL.profiles.isMain && !BL.profiles.isMain() ? "cloud.na.profil" : "cloud.na");
    el.className = "msg" + (kind ? " " + kind : "");
    el.textContent = s.syncing ? T("cloud.sync.laeuft") : text;
  }

  /* ---------- Panel Cloud ---------- */
  function propCard(d){
    var pv = d.preview || {}, z = Array.isArray(pv.zeilen) ? pv.zeilen : [];
    var title = pv.titel || T("cloud.tool." + d.tool);
    var li = z.slice(0, 8).map(function(x){ return "<li>" + esc(x) + "</li>"; }).join("") + (z.length > 8 ? '<li class="mehr">…</li>' : "");
    return '<div class="cl-prop" data-prop="' + esc(d.id) + '"><div class="cl-prop-h"><b>' + esc(title) + '</b><span class="cl-prop-q">' + esc(T("cloud.prop.von", {quelle: d.quelle || T("cloud.prop.quelle.unbekannt")})) + "</span></div>" +
      (li ? '<ul class="cl-prop-z">' + li + "</ul>" : "") +
      (d.letzterFehler ? '<p class="msg bad cl-msg">' + esc(T("cloud.prop.fehler", {fehler: d.letzterFehler})) + "</p>" : "") +
      '<p class="msg cl-msg" data-pmsg="' + esc(d.id) + '" hidden></p>' +
      '<div class="cl-prop-b">' + btn("apply", T("cloud.prop.apply"), "okb", ' data-id="' + esc(d.id) + '"') + btn("discard", T("cloud.prop.discard"), "ghost", ' data-id="' + esc(d.id) + '"') +
      (d.tool === "propose_import" ? btn("imcoach", T("cloud.prop.imcoach"), "ghost sm", ' data-id="' + esc(d.id) + '"') : "") + "</div></div>";
  }
  function doneRow(d){
    var pv = d.preview || {}, st = d.status === "verworfen" ? "verworfen" : "uebernommen";
    return '<div class="cl-prop done"><div class="cl-prop-h"><b>' + esc(pv.titel || T("cloud.tool." + d.tool)) + '</b><span class="cl-prop-q">' + esc(T("cloud.prop.st." + st)) + "</span></div></div>";
  }
  async function propsHtml(){
    var list = [];
    try{ list = await C.proposals.list(); }catch(e){}
    var open = list.filter(function(d){ return d.status === "offen"; }), done = list.filter(function(d){ return d.status !== "offen"; }).slice(0, 4);
    var h = '<section class="card cl-card" id="clProps"><h2>' + esc(T("cloud.prop.title")) + "</h2>";
    if(open.length) h += '<div class="cl-props">' + open.map(propCard).join("") + "</div>";
    else h += '<p class="cl-line">' + esc(T("cloud.prop.leer")) + "</p>";
    h += '<p class="note">' + esc(T("cloud.prop.hinweis")) + "</p>";
    if(done.length) h += "<h3>" + esc(T("cloud.prop.done")) + '</h3><div class="cl-props">' + done.map(doneRow).join("") + "</div>";
    return h + "</section>";
  }
  async function renderCloud(){
    var el = $("clCloud"); if(!el) return;
    var seq = ++ui.seq, s = C.state(), h = "";
    if(!s.available){
      el.innerHTML = '<section class="card cl-card"><p class="cl-line">' + esc(T(BL.profiles && BL.profiles.isMain && !BL.profiles.isMain() ? "cloud.na.profil" : "cloud.na")) + "</p></section>";
      return;
    }
    if(!s.enabled){
      h = '<section class="card cl-card"><h2>' + esc(T("cloud.title")) + '</h2><p class="cl-line">' + esc(T("cloud.sub")) + '</p><p class="cl-line">' + esc(T("cloud.intro")) + "</p>" +
        '<div class="cl-btns">' + btn("setup", T("cloud.setup"), "primary") + "</div>" + '<p class="note">' + esc(T("cloud.ohne.kurz")) + "</p></section>";
    } else if(!s.loggedIn){
      h = '<section class="card cl-card"><h2>' + esc(T("cloud.title")) + "</h2>" +
        (s.loginPending ? '<p class="cl-line">' + esc(T("cloud.login.laeuft")) + "</p>" : "") +
        msgHtml("clLoginMsg", ui.login || s.loginError, ui.login || s.loginError ? "bad" : "") +
        '<div class="cl-btns">' + btn("login", T(s.loginPending ? "cloud.login.erneut" : "cloud.login"), "primary") + btn("disable", T("cloud.disable"), "ghost") + "</div>" +
        msgHtml("clStopMsg", ui.stop, "") + "</section>";
    } else {
      var ls = s.lastSync, last = ls && ls.t ? T("cloud.last", {zeit: fmtTime(ls.t), n: ls.items}) : T("cloud.last.nie");
      h = '<section class="card cl-card"><h2>' + esc(T("cloud.title")) + '</h2><p class="cl-line">' + esc(last) + '</p><p class="note">' + esc(T("cloud.zeitpunkt")) + "</p>" +
        '<div class="cl-btns">' + btn("sync", T(s.syncing ? "cloud.sync.laeuft" : "cloud.sync"), "primary", s.syncing ? " disabled" : "") + "</div>" + msgHtml("clSyncMsg", ui.sync, ui.syncKind) + "</section>";
      var gk = false; try{ gk = !!BL.guard.consent.koerperdaten(); }catch(e){}
      h += '<section class="card cl-card"><label class="cl-sw" for="clKoerper"><span><b>' + esc(T("cloud.koerper.label")) + "</b><small>" + esc(T("cloud.koerper.desc")) + "</small></span>" +
        '<input type="checkbox" class="switch" id="clKoerper"' + (s.koerperdaten && gk ? " checked" : "") + (gk ? "" : " disabled") + "></label>" +
        (gk ? "" : '<p class="note">' + esc(T("cloud.koerper.guard")) + "</p>") + msgHtml("clKoerperMsg", ui.koerper, "") + "</section>";
      h += await propsHtml();
      h += '<section class="card cl-card"><div class="cl-btns">' + btn("logout", T("cloud.logout"), "ghost") + btn("stop", T("cloud.stop"), "danger") + "</div>" +
        '<p class="note">' + esc(T("cloud.stop.info")) + "</p>" + msgHtml("clStopMsg", ui.stop, "") + "</section>";
    }
    if(seq !== ui.seq) return;
    el.innerHTML = h;
  }

  /* ---------- Claude und ChatGPT ---------- */
  function svcHtml(svc){
    var isC = svc === "claude", Cn = isC ? "claude" : "chatgpt", n = isC ? 3 : 5, hn = isC ? 5 : 3, i;
    var sel = ui.chat[svc], text = ui.text[svc] != null ? ui.text[svc] : T("cloud." + Cn + ".prompt." + sel);
    var chips = '<div class="cl-chips" role="group" aria-label="' + esc(T("cloud.chat.vorschlaege")) + '">';
    for(i = 1; i <= 4; i++) chips += '<button type="button" class="chip" aria-pressed="' + (i === sel && ui.text[svc] == null ? "true" : "false") + '" data-act="chip" data-svc="' + svc + '" data-i="' + i + '">' + esc(T("cloud.prompt.chip." + i)) + "</button>";
    chips += "</div>";
    var h = '<section class="card cl-card"><h2>' + esc(T("cloud." + Cn + ".title")) + '</h2><p class="cl-line">' + esc(T("cloud.chat.hinweis")) + "</p>" + chips +
      '<div class="field"><label for="clQ-' + svc + '">' + esc(T("cloud.chat.frage")) + '</label><textarea class="input cl-q" id="clQ-' + svc + '" data-svc="' + svc + '" maxlength="400">' + esc(text) + "</textarea></div>" +
      '<div class="cl-btns">' + btn("chat", T("cloud." + Cn + ".chat"), "primary", ' data-svc="' + svc + '"') + "</div></section>";
    var url = C.connectorUrl();
    h += '<section class="card cl-card"><h2>' + esc(T("cloud.setup.title")) + "</h2>";
    if(isC){
      var inst = url && C.state().loggedIn ? C.links.claudeInstall() : "";
      h += inst ? '<div class="cl-btns">' + btn("link", T("cloud.claude.install"), "ghost", ' data-url="' + esc(inst) + '"') + "</div>" : '<p class="note">' + esc(T("cloud.claude.login")) + "</p>";
    }
    if(url){
      h += '<div class="field"><label for="clA-' + svc + '">' + esc(T("cloud.adresse")) + '</label><div class="cl-addr"><input class="input" id="clA-' + svc + '" type="text" readonly value="' + esc(url) + '" aria-label="' + esc(T("cloud.adresse")) + '">' +
        btn("copy", T("cloud.kopieren"), "ghost sm", ' data-svc="' + svc + '"') + "</div></div>" + '<p class="note">' + esc(T("cloud.adresse.hinweis")) + "</p>" + msgHtml("clCopy-" + svc, "", "");
    }
    h += '<div class="cl-btns">' + btn("link", T("cloud." + Cn + ".settings"), "ghost", ' data-url="' + esc(isC ? C.links.claudeConnectors : C.links.chatgptPlugins) + '"') + "</div>";
    h += "<h3>" + esc(T("cloud." + Cn + ".schritte")) + '</h3><ol class="cl-steps">';
    for(i = 1; i <= n; i++) h += "<li>" + esc(T("cloud." + Cn + (isC ? ".n" : ".s") + i)) + "</li>";
    h += '</ol><ul class="cl-list">';
    for(i = 1; i <= hn; i++) h += "<li>" + esc(T("cloud." + Cn + ".h" + i)) + "</li>";
    return h + "</ul></section>";
  }
  function renderSvc(){
    var a = $("clClaude"), b = $("clChatgpt");
    if(a) a.innerHTML = svcHtml("claude");
    if(b) b.innerHTML = svcHtml("chatgpt");
  }

  /* ---------- Mehr ---------- */
  function renderMehr(){
    var el = $("clMehr"); if(!el) return;
    var s = C.state(), gk = false; try{ gk = !!BL.guard.consent.koerperdaten(); }catch(e){}
    var h = '<section class="card cl-card"><h2>' + esc(T("cloud.ohne.title")) + '</h2><p class="cl-line">' + esc(T("cloud.ohne.text")) + "</p>" +
      '<label class="cl-chk" for="clKoerperDatei"><input type="checkbox" id="clKoerperDatei"' + (gk && ui.koerperDatei ? " checked" : "") + (gk ? "" : " disabled") + "><span>" + esc(T("cloud.ohne.koerper")) + "</span></label>" +
      (gk ? "" : '<p class="note">' + esc(T("cloud.ohne.koerper.guard")) + "</p>") +
      '<div class="cl-btns">' + btn("md", T("cloud.ohne.md"), "primary") + btn("json", T("cloud.ohne.json"), "ghost") + "</div>" + msgHtml("clMehrMsg", ui.mehr, ui.mehrKind) + "</section>";
    if(s.available){
      h += '<section class="card cl-card"><h2>' + esc(T("cloud.server.title")) + '</h2><p class="cl-line">' + esc(T("cloud.server.host", {host: s.host})) + "</p>" +
        '<div class="cl-btns">' + (s.loggedIn ? btn("srvexport", T("cloud.server.export"), "ghost") : "") + btn("link", T("cloud.server.privacy"), "ghost", ' data-url="' + esc(s.baseUrl + "/privacy") + '"') +
        btn("link", T("cloud.server.loeschen"), "ghost", ' data-url="' + esc(s.baseUrl + "/account/delete") + '"') + "</div>" + (s.loggedIn ? "" : '<p class="note">' + esc(T("cloud.server.keine")) + "</p>") + msgHtml("clSrvMsg", "", "") + "</section>";
      h += '<section class="card cl-card"><h2>' + esc(T("cloud.fix.title")) + "</h2><div>";
      for(var i = 1; i <= 6; i++) h += '<details class="cl-fix"><summary>' + esc(T("cloud.fix." + i + ".q")) + "</summary><p>" + esc(T("cloud.fix." + i + ".a", {host: s.host})) + "</p></details>";
      h += "</div></section>";
    }
    el.innerHTML = h;
  }

  function renderAll(){ labels(); renderStatus(); renderCloud(); renderSvc(); renderMehr(); }
  var rafT = 0;
  function renderSoon(){ clearTimeout(rafT); rafT = setTimeout(function(){ renderStatus(); renderCloud(); renderMehr(); }, 30); }

  /* ---------- Einwilligung (Sheet) ---------- */
  function optInHtml(){
    var gk = false; try{ gk = !!BL.guard.consent.koerperdaten(); }catch(e){}
    var s = C.state(), p = function(k, o){ return "<p>" + esc(T(k, o)) + "</p>"; };
    return '<div class="cl-optin">' + p("cloud.optin.intro") +
      "<h3>" + esc(T("cloud.optin.h.was")) + "</h3>" + p("cloud.optin.was.kopf") + '<ul class="cl-list">' + lines(["cloud.optin.was.1", "cloud.optin.was.2", "cloud.optin.was.3", "cloud.optin.was.4", "cloud.optin.was.5"]) + "</ul>" +
      "<h3>" + esc(T("cloud.optin.h.nicht")) + "</h3>" + p("cloud.optin.nicht") +
      "<h3>" + esc(T("cloud.optin.h.wo")) + "</h3>" + p("cloud.optin.wo") +
      "<h3>" + esc(T("cloud.optin.h.e2e")) + "</h3>" + p("cloud.optin.e2e") +
      "<h3>" + esc(T("cloud.optin.h.fluss")) + "</h3>" + p("cloud.optin.fluss") +
      "<h3>" + esc(T("cloud.optin.h.loeschen")) + "</h3>" + p("cloud.optin.loeschen", {host: s.host}) +
      "<h3>" + esc(T("cloud.optin.h.verantwortlich")) + "</h3>" + p("cloud.optin.verantwortlich") +
      '<p><button type="button" class="btn ghost sm" data-act="link" data-url="' + esc(s.baseUrl + "/privacy") + '">' + esc(T("cloud.optin.privacy")) + "</button></p>" +
      '<label class="cl-chk" for="clConsent"><input type="checkbox" id="clConsent"><span>' + esc(T("cloud.optin.consent")) + "</span></label>" +
      '<label class="cl-chk" for="clKoerperOpt"><input type="checkbox" id="clKoerperOpt"' + (gk ? "" : " disabled") + "><span>" + esc(T("cloud.optin.koerper")) + "</span></label>" +
      '<p class="note">' + esc(T("cloud.optin.koerper.hinweis")) + "</p>" +
      '<div class="cl-btns">' + btn("optCancel", T("cloud.optin.abbrechen"), "ghost") + btn("optGo", T("cloud.optin.go"), "primary", " disabled") + "</div></div>";
  }
  function openOptIn(){
    if(!C.available()) return;
    BL.ui.sheet(root(), {title: T("cloud.optin.title"), html: optInHtml(), bind: function(body, h){
      var consent = body.querySelector("#clConsent"), go = body.querySelector('[data-act="optGo"]'), kp = body.querySelector("#clKoerperOpt");
      consent.addEventListener("change", function(){ go.disabled = !consent.checked; });
      body.addEventListener("click", async function(e){
        var b = e.target.closest && e.target.closest("[data-act]"); if(!b) return;
        var act = b.getAttribute("data-act");
        if(act === "link"){ openUrl(b.getAttribute("data-url")); return; }
        if(act === "optCancel"){ h.close(); return; }
        if(act === "optGo" && consent.checked){
          go.disabled = true;
          var r;
          try{ r = await C.optIn({koerperdaten: !!(kp && kp.checked && !kp.disabled)}); }catch(x){ r = {ok: false}; }
          if(!r.ok){ go.disabled = false; return; }
          h.close(); renderSoon();
          doLogin();
        }
      });
    }});
  }

  /* ---------- Aktionen ---------- */
  async function doLogin(){
    ui.login = "";
    var p;
    try{ p = C.login(); }catch(e){ ui.login = T("cloud.login.abbruch", {meldung: C.humanError(e)}); renderSoon(); return; }
    renderSoon();
    try{ await p; ui.login = ""; }
    catch(e){ ui.login = T("cloud.login.abbruch", {meldung: C.humanError(e)}); }
    renderSoon();
  }
  async function doSync(){
    ui.sync = ""; setMsg("clSyncMsg", "", "");
    var r = await C.sync({reason: "knopf", force: true});
    if(r.ok){ ui.sync = r.proposalsNew ? T("cloud.sync.neu", {n: r.items, v: r.proposalsNew}) : T("cloud.sync.ok", {n: r.items}); ui.syncKind = "ok"; }
    else { ui.sync = T("cloud.sync.fehler", {meldung: r.error || ""}); ui.syncKind = "bad"; }
    renderSoon();
  }
  async function doKoerper(on){
    ui.koerper = "";
    try{
      var r = await C.setKoerperdaten(on);
      ui.koerper = on ? T("cloud.koerper.an") : T("cloud.koerper.aus");
      if(r && r.sync && !r.sync.ok && r.sync.error) ui.koerper = T("cloud.sync.fehler", {meldung: r.sync.error});
    }catch(e){ ui.koerper = (e && e.message) || T("cloud.koerper.voraus"); }
    renderSoon();
  }
  function armBtn(b, run){
    if(!b.classList.contains("arm")){
      b.setAttribute("data-label", b.textContent); b.classList.add("arm"); b.textContent = T("cloud.stop.arm");
      clearTimeout(armTimer); armTimer = setTimeout(function(){ b.classList.remove("arm"); b.textContent = b.getAttribute("data-label"); }, 4000);
      return;
    }
    clearTimeout(armTimer); b.classList.remove("arm"); b.textContent = b.getAttribute("data-label");
    run();
  }
  async function doStop(b){
    b.disabled = true; setMsg("clStopMsg", T("cloud.stop.laeuft"), "");
    try{ await C.deleteAccount(); ui.stop = T("cloud.stop.ok"); }
    catch(e){ ui.stop = T("cloud.stop.fehler", {meldung: C.humanError(e)}); b.disabled = false; }
    renderSoon();
  }
  async function doProp(act, id, b){
    var card = b.closest(".cl-prop"), msg = card && card.querySelector("[data-pmsg]");
    card.querySelectorAll("button").forEach(function(x){ x.disabled = true; });
    if(act === "apply"){
      var r = await C.proposals.apply(id);
      if(!r.ok){
        card.querySelectorAll("button").forEach(function(x){ x.disabled = false; });
        if(msg){ msg.hidden = false; msg.className = "msg bad cl-msg"; msg.textContent = T("cloud.prop.fehler", {fehler: r.fehler || ""}); }
        return;
      }
      try{ BL.ui.toast(T("cloud.prop.ok"), {kind: "ok"}); }catch(e){}
    } else {
      await C.proposals.discard(id);
      try{ BL.ui.toast(T("cloud.prop.verworfen")); }catch(e){}
    }
    renderSoon();
  }
  function copyAddr(b){
    var svc = b.getAttribute("data-svc"), inp = $("clA-" + svc), url = C.connectorUrl(), m = "clCopy-" + svc;
    var done = function(){ setMsg(m, T("cloud.kopiert"), "ok"); };
    var fallback = function(){
      try{ inp.focus(); inp.select(); if(document.execCommand && document.execCommand("copy")){ done(); return; } }catch(e){}
      setMsg(m, T("cloud.kopieren.fehler"), "bad");
    };
    try{ if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(url).then(done, fallback); return; } }catch(e){}
    fallback();
  }
  function openChat(svc){
    var ta = $("clQ-" + svc), text = (ta && ta.value || "").trim();
    if(!text) text = T("cloud." + (svc === "claude" ? "claude" : "chatgpt") + ".prompt.1");
    /* Zuerst den Link öffnen (Tippgeste, sonst blockt der Browser das Fenster), dann im Hintergrund den Stand aktualisieren */
    var u = svc === "claude" ? C.links.claudeNew(text) : C.links.chatgptNew(text);
    try{ (BL.files.openApp || BL.files.openUrl)(u).catch(function(){}); }catch(e){}   /* Android: Claude- bzw. ChatGPT-App übernimmt den Link, wenn installiert */
    var s = C.state(); if(s.enabled && s.loggedIn && !s.syncing) C.sync({reason: "chat"}).catch(function(){});
  }
  async function share(kind, b){
    ui.mehr = T("cloud.ohne.erzeuge"); ui.mehrKind = ""; setMsg("clMehrMsg", ui.mehr, "");
    b.disabled = true;
    try{
      var k = $("clKoerperDatei"), ex = await C.exportForAI({koerper: !(k && !k.disabled && !k.checked)});
      var md = kind === "md", r = await BL.files.saveText({filename: md ? ex.files.markdown : ex.files.json, data: md ? ex.markdown : ex.json, mime: md ? "text/markdown" : "application/json"});
      ui.mehr = r && r.canceled ? T("cloud.ohne.abbruch") : T("cloud.ohne.ok"); ui.mehrKind = r && r.canceled ? "" : "ok";
    }catch(e){ ui.mehr = T("cloud.ohne.fehler", {fehler: (e && e.message) || e}); ui.mehrKind = "bad"; }
    b.disabled = false; setMsg("clMehrMsg", ui.mehr, ui.mehrKind);
  }
  async function srvExport(b){
    b.disabled = true; setMsg("clSrvMsg", T("cloud.ohne.erzeuge"), "");
    try{
      var j = await C.exportState();
      var r = await BL.files.saveText({filename: "baseline-cloud-export.json", data: JSON.stringify(j, null, 1), mime: "application/json"});
      setMsg("clSrvMsg", r && r.canceled ? T("cloud.ohne.abbruch") : T("cloud.server.export.ok"), r && r.canceled ? "" : "ok");
    }catch(e){ setMsg("clSrvMsg", T("cloud.ohne.fehler", {fehler: C.humanError(e)}), "bad"); }
    b.disabled = false;
  }

  /* ---------- Ereignisse ---------- */
  var rootEl = $("clStatus").getRootNode();
  rootEl.addEventListener("click", async function(e){
    var b = e.target.closest && e.target.closest("[data-act]"); if(!b || b.closest(".sheet")) return;
    var act = b.getAttribute("data-act");
    if(act === "setup") return openOptIn();
    if(act === "login") return doLogin();
    if(act === "sync") return doSync();
    if(act === "logout"){ await C.logout(); ui.stop = T("cloud.logout.ok"); renderSoon(); return; }
    if(act === "disable"){ await C.disable(); ui.stop = ""; ui.login = ""; renderSoon(); try{ BL.ui.toast(T("cloud.disable.ok")); }catch(x){} return; }
    if(act === "stop") return armBtn(b, function(){ doStop(b); });
    if(act === "apply" || act === "discard") return doProp(act, b.getAttribute("data-id"), b);
    if(act === "imcoach") return BL.nav.go("coach", {proposal: b.getAttribute("data-id")});   /* unklare Zeilen und Dubletten bearbeitet man in der Karte des Coachs */
    if(act === "copy") return copyAddr(b);
    if(act === "link") return openUrl(b.getAttribute("data-url"));
    if(act === "chat") return openChat(b.getAttribute("data-svc"));
    if(act === "chip"){
      var svc = b.getAttribute("data-svc"), i = +b.getAttribute("data-i");
      ui.chat[svc] = i; ui.text[svc] = null;
      var ta = $("clQ-" + svc); if(ta) ta.value = T("cloud." + svc + ".prompt." + i);
      b.parentNode.querySelectorAll(".chip").forEach(function(c){ c.setAttribute("aria-pressed", String(c === b)); });
      return;
    }
    if(act === "md" || act === "json") return share(act, b);
    if(act === "srvexport") return srvExport(b);
  });
  rootEl.addEventListener("input", function(e){
    var t = e.target; if(t && t.matches && t.matches("textarea.cl-q")){
      var svc = t.getAttribute("data-svc"); ui.text[svc] = t.value;
      var chips = t.closest(".card").querySelectorAll(".chip"); chips.forEach(function(c){ c.setAttribute("aria-pressed", "false"); });
    }
  });
  rootEl.addEventListener("change", function(e){
    var t = e.target; if(!t) return;
    if(t.id === "clKoerper") doKoerper(t.checked);
    else if(t.id === "clKoerperDatei") ui.koerperDatei = t.checked;
  });

  BL.on("cloud:state", renderSoon);
  BL.on("cloud:proposal", renderSoon);
  BL.on("coach:proposal", renderSoon);
  BL.on("config", renderSoon);
  BL.on("lang", renderAll);
  BL.on("view", function(tok, o){
    if(tok !== "cloud") return;
    renderAll();
    var sub = o && o.sub;
    if(sub && /^(cloud|claude|chatgpt|mehr)$/.test(sub)){ try{ BL.ui.panels(root(), "cl").select(sub); }catch(e){} }
    var s = C.state();
    if(s.enabled && s.loggedIn && !s.syncing) C.proposals.fetch().then(renderSoon, function(){});   /* beim Öffnen frische Vorschläge holen (ohne Cache-Upload) */
  });
  renderAll();
})();
