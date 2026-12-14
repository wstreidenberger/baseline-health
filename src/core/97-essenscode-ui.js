/* ===================================================================
   Essens-Codes: Oberfläche (docs/PLAN-ESSENSCODES.md Q3, Q5 bis Q10). Der Kern steht in 49-essenscode.js.
   BL.essenscodeUi.openList(root?)    Verwaltung: Liste, großer Code, umbenennen, löschen (Doppeltipp), drucken
   BL.essenscodeUi.openScan(root?)    Scannen: Live-Kamera, Foto vom Code, Liste ohne Kamera; trägt über BL.essenscode.trageEin ein
   BL.essenscodeUi.openPrint(root?)   Druckblatt: Auswahl, Ausgabe über BL.report.toPdf
   Anmeldungen: ernaehrung:plus (Code scannen, Essens-Codes), alle mit bereich "health".
   Jeder schreibende Knopf nimmt nach einem Tipp 1,5 s keinen zweiten Tipp und kein Enter an; Blätter öffnen nie mit dem Fokus auf einer schreibenden Antwort.
   =================================================================== */
BL.essenscodeUi = (function(){
  "use strict";
  var E = BL.essenscode;
  if(!E) return undefined;
  var LOCK = 1500;

  function T(key, params){
    var s = key;
    try{ if(BL.t) s = BL.t(key, params); }catch(e){}
    return s;
  }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function rootOf(r){ if(r && r.appendChild) return r; try{ return BL.nav.root("er"); }catch(e){ return null; } }
  function toast(t, o){ try{ return BL.ui.toast(t, o); }catch(e){ return null; } }
  function fmtDate(iso){
    if(!iso) return "";
    var d = new Date(iso); if(isNaN(d)) return "";
    var p = function(n){ return (n < 10 ? "0" : "") + n; };
    return p(d.getDate()) + "." + p(d.getMonth() + 1) + "." + d.getFullYear();
  }
  /* Sperre je Blatt: nach einem angenommenen Tipp 1,5 s keine Annahme (Timer statt Uhrzeit, damit eine feste Testuhr nichts ändert) */
  function sperre(){
    var zu = {};
    return function(k){ k = k || "x"; if(zu[k]) return false; zu[k] = true; setTimeout(function(){ zu[k] = false; }, LOCK); return true; };   /* je Knopf (Schlüssel k) */
  }
  var STYLE = "<style>" +
    ".ec-b{display:grid;gap:12px}.ec-b h3{margin:0;font-size:1rem}.ec-b p{margin:0}.ec-small{font-size:.85rem;color:var(--g1)}" +
    ".ec-list{display:grid}.ec-row{display:flex;align-items:center;gap:8px;width:100%;min-height:64px;padding:10px 4px;border:0;border-top:1px solid var(--line);background:none;color:var(--ink);text-align:left;font:inherit;cursor:pointer}" +
    ".ec-row:hover,.ec-row:focus-visible{background:var(--wash)}.ec-row .ec-t{display:grid;gap:2px;min-width:0;flex:1}.ec-row b{overflow-wrap:anywhere}.ec-row small{color:var(--g1);overflow-wrap:anywhere}" +
    ".ec-badge{display:inline-block;margin-right:6px;padding:1px 8px;border-radius:999px;border:1.5px solid var(--warn);background:var(--warn-soft);color:var(--ink);font-size:.76rem}" +
    ".ec-act{display:flex;flex-wrap:wrap;gap:8px}.ec-act .btn{min-height:44px;flex:1 1 auto}" +
    ".ec-qr{display:grid;justify-items:center;gap:8px;padding:14px;box-sizing:border-box;max-width:100%;min-width:0;border-radius:14px;background:#fff;border:1px solid var(--line)}.ec-qr svg{width:min(100%,300px);height:auto;display:block;background:#fff}.ec-qr b{color:#000;text-align:center;overflow-wrap:anywhere}" +
    ".ec-tabs{display:flex;flex-wrap:wrap;gap:8px}.ec-tab{appearance:none;min-height:44px;padding:6px 14px;border:1.5px solid var(--line2);border-radius:999px;background:var(--surface);color:var(--ink2);font:600 .88rem var(--f-ui);cursor:pointer}" +
    ".ec-tab[aria-pressed=true]{background:var(--accent-l);border-color:var(--accent);color:var(--accent-t)}" +
    ".ec-v{width:100%;max-height:300px;border-radius:12px;background:#000}.ec-msg{min-height:1.4em;margin:0}.ec-msg.warn{color:var(--ink);padding:8px 12px;border-radius:10px;border:1.5px solid var(--warn);background:var(--warn-soft)}" +
    ".ec-panel{display:grid;gap:10px;padding:12px;border-radius:12px;border:1.5px solid var(--warn);background:var(--warn-soft)}.ec-panel h3{margin:0}" +
    ".ec-pick{display:flex;align-items:center;gap:10px;min-height:48px}.ec-pick input{width:22px;height:22px;flex:none}.ec-pick span{min-width:0;overflow-wrap:anywhere}" +
    ".ec-in{width:100%;min-height:48px}" +
    "</style>";

  async function load(){ try{ return await E.liste(); }catch(e){ console.error(e); return []; } }
  function warnLine(w){ return w.map(function(x){ return x.name + ": " + x.texte.join("; "); }); }

  /* ---------- Verwaltung (Q3) ---------- */
  async function openList(rootIn, opt){
    var root = rootOf(rootIn); if(!root) return null;
    opt = opt || {};
    var cur = null;   /* id des geöffneten Codes oder null (Liste) */
    var h = BL.ui.sheet(root, {title: T("ec.title"), cls: "ec-sheet", html: STYLE + '<div class="ec-b" data-ec="main"></div>', onClose: function(){ off(); }});
    var main = h.body.querySelector('[data-ec="main"]'), lock = sperre();
    var off = BL.on("essenscode", function(){ if(!h.closed && !cur) paintList(); });
    async function paintList(){
      cur = null; h.setTitle(T("ec.title"));
      var codes = await load(), foods = await E.lebensmittel(), rows = [], i;
      for(i = 0; i < codes.length; i++){
        var c = codes[i], inf = await E.info(c, foods), w = await E.warnungen(c, foods);
        rows.push('<button type="button" class="ec-row" data-ec-open="' + esc(c.id) + '"><span class="ec-t"><b>' + esc(c.name) + "</b><small>" + esc(inf.zeile) + "</small><small>" +
          (w.length ? '<span class="ec-badge" title="' + esc(warnLine(w).join(" | ")) + '">' + esc(T("er.q.warn.kurz")) + "</span>" : "") +
          (inf.fehlend ? '<span class="ec-badge">' + esc(T(inf.fehlend === 1 ? "ec.fehlt.1" : "ec.fehlt.n", {n: inf.fehlend})) + "</span>" : "") +
          esc([inf.kcal != null ? T("ec.kcal", {kcal: inf.kcal}) : "", c.zuletzt ? T("ec.zuletzt", {d: fmtDate(c.zuletzt)}) : T("ec.nie")].filter(Boolean).join(" · ")) + "</small></span></button>");
      }
      main.innerHTML = (rows.length ? '<div class="ec-list" role="list">' + rows.join("") + "</div>" : '<p class="ec-small" data-ec="leer">' + esc(T("ec.liste.leer")) + "</p>") +
        '<div class="ec-act"><button type="button" class="btn primary" data-ec="neu">' + esc(T("ec.neu")) + "</button>" +
        (rows.length ? '<button type="button" class="btn ghost" data-ec="druck">' + esc(T("ec.druck.alle")) + "</button>" : "") +
        '<button type="button" class="btn ghost" data-ec="scan">' + esc(T("ec.scan.label")) + "</button></div>";
    }
    async function paintCode(id){
      var c = await E.hole(id); if(!c){ paintList(); return; }
      cur = id; h.setTitle(c.name);
      var inf = await E.info(c), w = await E.warnungen(c);
      main.innerHTML = '<button type="button" class="linkbtn" data-ec="zurueck">‹ ' + esc(T("ec.zurueck")) + "</button>" +
        '<div class="ec-qr">' + E.svg(E.text(id), {name: c.name}) + "<b>" + esc(c.name) + "</b></div>" +
        '<p class="ec-small">' + esc(inf.zeile) + (inf.kcal != null ? " · " + esc(T("ec.kcal", {kcal: inf.kcal})) : "") + "</p>" +
        (w.length ? '<p class="ec-msg warn" role="status">' + esc(warnLine(w).join(" | ")) + "</p>" : "") +
        (inf.fehlend ? '<p class="ec-msg warn" role="status">' + esc(T(inf.fehlend === 1 ? "ec.fehlt.1" : "ec.fehlt.n", {n: inf.fehlend})) + "</p>" : "") +
        '<div class="ec-act"><button type="button" class="btn ghost" data-ec="drucken">' + esc(T("ec.drucken")) + '</button><button type="button" class="btn ghost" data-ec="umb">' + esc(T("ec.umbenennen")) +
        '</button><button type="button" class="btn danger" data-ec="del">' + esc(T("ec.loeschen")) + "</button></div>";
    }
    function paintRename(){
      E.hole(cur).then(function(c){
        if(!c) return;
        main.innerHTML = '<label class="ec-small" for="ecName">' + esc(T("ec.name")) + '</label><input id="ecName" class="ec-in" type="text" maxlength="60" autocomplete="off" value="' + esc(c.name) + '">' +
          '<div class="ec-act"><button type="button" class="btn primary" data-ec="umb-ok">' + esc(T("ec.speichern")) + '</button><button type="button" class="btn ghost" data-ec="umb-x">' + esc(T("ec.abbrechen")) + "</button></div>";
      });
    }
    async function doRename(){
      var inp = main.querySelector("#ecName"), r = await E.umbenennen(cur, inp ? inp.value : "");
      if(r.ok) paintCode(cur); else toast(T("ec.msg.name"), {kind: "bad"});
    }
    main.addEventListener("keydown", function(e){
      if(e.key === "Enter" && e.target && e.target.id === "ecName"){ e.preventDefault(); if(lock("umb")) doRename(); }
    });
    main.addEventListener("click", async function(e){
      var b = e.target.closest && e.target.closest("[data-ec],[data-ec-open]"); if(!b) return;
      var a = b.getAttribute("data-ec"), o = b.getAttribute("data-ec-open");
      if(o){ paintCode(o); return; }
      if(a === "zurueck") paintList();
      else if(a === "neu"){ h.close(); newCode(root); }
      else if(a === "scan"){ h.close(); openScan(root); }
      else if(a === "druck"){ h.close(); openPrint(root); }
      else if(a === "drucken"){ h.close(); openPrint(root, {nur: cur}); }
      else if(a === "umb") paintRename();
      else if(a === "umb-x") paintCode(cur);
      else if(a === "umb-ok"){ if(lock("umb")) doRename(); }
      else if(a === "del"){
        if(b.dataset.armed !== "1"){
          b.dataset.armed = "1"; b.textContent = T("ec.loeschen.sicher");
          clearTimeout(b._t); b._t = setTimeout(function(){ b.dataset.armed = ""; b.textContent = T("ec.loeschen"); }, 4000);
          return;
        }
        if(!lock("del")) return;
        clearTimeout(b._t);
        var r2 = await E.loesche(cur);
        if(r2.ok){ toast(T("ec.geloescht"), {kind: "ok"}); paintList(); } else toast(T("ec.msg.fehler"), {kind: "bad"});
      }
    });
    if(opt.id) await paintCode(opt.id); else await paintList();
    return h;
  }

  /* „Neuer Code“: dieselbe Auswahl wie „Schnell erfassen“ (BL.er.openQuick im Code-Modus) */
  function newCode(root){
    if(BL.er && BL.er.openQuick) BL.er.openQuick({code: true});
    else toast(T("ec.msg.fehler"), {kind: "bad"});
  }

  /* ---------- Drucken (Q5) ---------- */
  async function openPrint(rootIn, opt){
    var root = rootOf(rootIn); if(!root) return null;
    opt = opt || {};
    var codes = await load(), foods = await E.lebensmittel(), lock = sperre();
    var infos = {}; for(var i = 0; i < codes.length; i++) infos[codes[i].id] = await E.info(codes[i], foods);
    var h = BL.ui.sheet(root, {title: T("ec.druck.titel"), cls: "ec-sheet", html: STYLE + '<div class="ec-b" data-ec="main"></div>'});
    var main = h.body.querySelector('[data-ec="main"]');
    if(!codes.length){ main.innerHTML = '<p class="ec-small">' + esc(T("ec.liste.leer")) + "</p>"; return h; }
    main.innerHTML = '<p class="ec-small">' + esc(T("ec.druck.hinweis")) + '</p><div class="ec-list" role="group" aria-label="' + esc(T("ec.druck.titel")) + '">' +
      codes.map(function(c){ return '<label class="ec-pick"><input type="checkbox" data-ec-id="' + esc(c.id) + '"' + (!opt.nur || opt.nur === c.id ? " checked" : "") + "><span>" + esc(c.name) + "</span></label>"; }).join("") + "</div>" +
      '<p class="ec-small" data-ec="n" role="status"></p><div class="ec-act"><button type="button" class="btn ghost" data-ec="alle">' + esc(T("ec.druck.alle.waehlen")) +
      '</button><button type="button" class="btn primary" data-ec="los">' + esc(T("ec.druck.los")) + '</button></div><p class="ec-msg" data-ec="msg" role="status"></p>';
    function picked(){ return Array.prototype.slice.call(main.querySelectorAll("input[data-ec-id]:checked")).map(function(x){ return x.getAttribute("data-ec-id"); }); }
    function count(){ var n = picked().length, el = main.querySelector('[data-ec="n"]'); el.textContent = T("ec.druck.n", {n: n}); main.querySelector('[data-ec="los"]').disabled = !n; }
    main.addEventListener("change", count); count();
    main.addEventListener("click", async function(e){
      var b = e.target.closest && e.target.closest("[data-ec]"); if(!b) return;
      var a = b.getAttribute("data-ec");
      if(a === "alle"){ var all = main.querySelectorAll("input[data-ec-id]"), on = picked().length < all.length; all.forEach(function(x){ x.checked = on; }); count(); }
      else if(a === "los"){
        if(!lock("los")) return;
        var ids = picked(), sel = codes.filter(function(c){ return ids.indexOf(c.id) >= 0; }).map(function(c){ return {id: c.id, name: c.name, kcal: infos[c.id].kcal}; });
        var msg = main.querySelector('[data-ec="msg"]');
        if(!sel.length) return;
        try{
          var lang = "de"; try{ lang = BL.i18n.lang() || "de"; }catch(x){}
          var r = await BL.report.toPdf(E.blatt(sel, {lang: lang}), "essens-codes.pdf");
          msg.textContent = r && r.canceled ? "" : T("ec.druck.ok");
        }catch(x){ console.error(x); msg.textContent = T("ec.druck.fehler"); }
      }
    });
    return h;
  }

  /* ---------- Scannen (Q6 bis Q10) ---------- */
  async function openScan(rootIn){
    var root = rootOf(rootIn); if(!root) return null;
    var canLive = false;
    try{ canLive = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && await E.hatDetektor(); }catch(e){ canLive = false; }
    var stage = canLive ? "live" : "foto", stream = null, running = false, busy = false, bad = null, lock = sperre();
    var h = BL.ui.sheet(root, {title: T("ec.scan.titel"), cls: "ec-sheet", html: STYLE + '<div class="ec-b" data-ec="main"></div>', onClose: function(){ stop(); }});
    var main = h.body.querySelector('[data-ec="main"]');
    function q(k){ return main.querySelector('[data-ec="' + k + '"]'); }
    function msg(t, warn){ var m = q("msg"); if(m){ m.textContent = t || ""; m.className = "ec-msg" + (warn ? " warn" : ""); } }
    function stop(){
      running = false;
      if(stream){ try{ stream.getTracks().forEach(function(t){ t.stop(); }); }catch(e){} stream = null; }
      var v = q("video"); if(v){ try{ v.srcObject = null; }catch(e){} }
    }
    function tabs(){
      var t = [];
      if(canLive) t.push(["live", T("ec.scan.live")]);
      t.push(["foto", T("ec.scan.foto")], ["liste", T("ec.scan.liste")]);
      return '<div class="ec-tabs" role="group" aria-label="' + esc(T("ec.scan.titel")) + '">' + t.map(function(x){ return '<button type="button" class="ec-tab" data-ec-stage="' + x[0] + '" aria-pressed="' + (x[0] === stage) + '">' + esc(x[1]) + "</button>"; }).join("") + "</div>";
    }
    async function paint(){
      stop();
      var body = "";
      if(stage === "live") body = '<video class="ec-v" data-ec="video" playsinline muted></video><p class="ec-small">' + esc(T("ec.scan.live.hint")) + "</p>";
      else if(stage === "foto") body = '<p class="ec-small">' + esc(T("ec.scan.foto.hint")) + '</p><button type="button" class="btn primary" data-ec="foto">' + esc(T("ec.scan.foto.knopf")) + "</button>";
      else {
        var codes = await load();
        body = codes.length ? '<div class="ec-list" role="list">' + codes.map(function(c){ return '<button type="button" class="ec-row" data-ec-code="' + esc(c.id) + '"><span class="ec-t"><b>' + esc(c.name) + "</b></span></button>"; }).join("") + "</div>"
          : '<p class="ec-small">' + esc(T("ec.liste.leer")) + "</p>";
      }
      main.innerHTML = tabs() + body + '<p class="ec-msg" data-ec="msg" role="status"></p><div data-ec="panel"></div>';
      if(stage === "live") startLive();
    }
    async function startLive(){
      var v = q("video"); if(!v) return;
      try{
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: "environment"}, audio: false});
        v.srcObject = stream; await v.play();
        var det = new window.BarcodeDetector({formats: ["qr_code"]});
        running = true;
        while(running){
          var hits = [];
          try{ hits = await det.detect(v); }catch(e){}
          if(!running) return;
          if(hits && hits.length && hits[0].rawValue){
            var raw = String(hits[0].rawValue), nowT = Date.now();
            /* gleicher falscher Code: 3 s lang nicht noch einmal melden */
            if(bad && bad.text === raw && nowT - bad.t < 3000){ await new Promise(function(r){ setTimeout(r, 250); }); continue; }
            var st = await handle(raw);
            if(st === "ok" || st === "frage"){ stop(); return; }   /* geschrieben oder Rückfrage offen */
            bad = {text: raw, t: Date.now()};
            await new Promise(function(r){ setTimeout(r, 2000); });   /* Meldung lesen lassen, dann läuft die Kamera von selbst weiter */
            continue;
          }
          await new Promise(function(r){ setTimeout(r, 250); });
        }
      }catch(e){ stop(); msg(T("ec.scan.kamera.fehler"), true); }
    }
    /* Text aus dem Code (oder null) verarbeiten: nur ein bekannter Essens-Code schreibt etwas */
    async function handle(text, opt){
      if(busy) return "busy"; busy = true;
      try{
        var r = E.lies(text);
        if(!r.ok){ msg(T(r.grund === "leer" ? "ec.msg.keiner" : "ec.msg.fremd"), true); return "fail"; }
        return await eintragen(r.id, opt);
      }finally{ busy = false; }
    }
    async function eintragen(id, opt){
      var res = await E.trageEin(id, opt);
      var panel = q("panel"); if(panel) panel.innerHTML = "";
      if(res.ok){
        h.close();
        toast(T("ec.eingetragen", {name: res.name}), {kind: "ok", action: res.id ? {label: T("ec.undo"), onTap: function(){ res.undo().then(function(u){ toast(T(u && u.ok ? "ec.undo.ok" : "ec.msg.fehler"), {kind: u && u.ok ? "ok" : "bad"}); }); }} : undefined});
        return "ok";
      }
      if(res.grund === "unbekannt"){ msg(T("ec.msg.unbekannt"), true); return "fail"; }
      if(res.grund === "sperre"){ msg(res.name ? T("ec.msg.sperre", {name: res.name}) : T("ec.msg.sperre.leer"), false); return "fail"; }
      if(res.grund === "fehler"){ msg(T("ec.msg.fehler"), true); return "fail"; }
      /* Rückfragen: der Fokus liegt auf „Abbrechen“, nie auf der schreibenden Antwort */
      msg("");
      var rows = res.grund === "warnung" ? res.warnungen.map(function(w){ return "<p><b>" + esc(w.name) + "</b>: " + esc(w.texte.join("; ")) + "</p>"; }).join("") : "<p>" + esc(T("ec.noch.text", {name: res.name})) + "</p>";
      panel = q("panel");
      panel.innerHTML = '<div class="ec-panel" role="alertdialog" aria-label="' + esc(T(res.grund === "warnung" ? "ec.warn.titel" : "ec.noch.titel", {name: res.name})) + '"><h3>' + esc(T(res.grund === "warnung" ? "ec.warn.titel" : "ec.noch.titel", {name: res.name})) + "</h3>" + rows +
        '<div class="ec-act"><button type="button" class="btn ghost" data-ec="x">' + esc(T("ec.abbrechen")) + '</button><button type="button" class="btn primary" data-ec="ja" data-g="' + res.grund + '" data-n="' + (opt && opt.nochmal ? "1" : "") + '" data-id="' + esc(id) + '">' +
        esc(T(res.grund === "warnung" ? "ec.warn.trotzdem" : "ec.noch.ja")) + "</button></div></div>";
      var x = panel.querySelector('[data-ec="x"]');
      if(x){ x.focus(); requestAnimationFrame(function(){ if(x.isConnected && x.getRootNode().activeElement !== x) x.focus(); }); }
      return "frage";
    }
    main.addEventListener("click", async function(e){
      var s = e.target.closest && e.target.closest("[data-ec-stage]");
      if(s){ stage = s.getAttribute("data-ec-stage"); paint(); return; }
      var c = e.target.closest && e.target.closest("[data-ec-code]");
      if(c){ if(lock("liste")) handle(E.text(c.getAttribute("data-ec-code"))); return; }
      var b = e.target.closest && e.target.closest("[data-ec]"); if(!b) return;
      var a = b.getAttribute("data-ec");
      if(a === "foto"){
        if(busy) return;
        busy = true; var text = null;
        try{
          var ph = await BL.files.takePhoto({name: "essenscode"});
          if(!ph){ busy = false; return; }   /* abgebrochen */
          msg(T("ec.scan.lese"));
          text = await E.ausBild(ph);
        }catch(x){ console.error(x); busy = false; msg(T("ec.scan.kamera.fehler"), true); return; }
        busy = false;
        await handle(text);
      } else if(a === "x"){ var p = q("panel"); if(p) p.innerHTML = ""; msg(""); if(stage === "live" && !running && !h.closed) startLive(); }
      else if(a === "ja"){
        if(!lock("ja")) return;
        var g = b.getAttribute("data-g"), id = b.getAttribute("data-id");
        var n = b.getAttribute("data-n") === "1";
        await eintragen(id, g === "warnung" ? {trotzdem: true, nochmal: n} : {nochmal: true});   /* Wiederholung prüft die Allergene erneut */
      }
    });
    await paint();
    return h;
  }

  /* ---------- Anmeldungen (Q13: bereich "health") ---------- */
  var registered = false;
  function register(){
    if(registered || !BL.ui || !BL.ui.ext) return;
    registered = true;
    BL.ui.ext.add("ernaehrung:plus", {id: "essenscode-scan", order: 4, top: true, bereich: "health", icon: "fotos", label: function(){ return T("ec.scan.label"); }, sub: function(){ return T("ec.scan.sub"); },
      onTap: function(root){ openScan(root).catch(function(e){ console.error("Essens-Code scannen", e); }); }});
    BL.ui.ext.add("ernaehrung:plus", {id: "essenscode-liste", order: 5, top: true, bereich: "health", icon: "ernaehrung", label: function(){ return T("ec.title"); }, sub: function(){ return T("ec.sub"); },
      onTap: function(root){ openList(root).catch(function(e){ console.error("Essens-Codes", e); }); }});
  }
  try{ register(); BL.on("app:ready", register); }catch(e){}

  return {openList: openList, openScan: openScan, openPrint: openPrint, newCode: newCode};
})();
