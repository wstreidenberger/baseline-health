var PFX="";

/* Baseline-Check (Token „baselinecheck“): fünf Schritte zu den Ausgangswerten: Profil, Blutwerte, Fitnesstests, Körpermaße, Training.
   Die Liste zeigt Status und Kontext; Details und Formulare öffnen im Sheet. Kern: BL.baselinecheck (src/core/89-ext-longevity.js), Messwerte schreibt BL.measure.
   Alles bleibt auf dem Gerät. Die Texte sind beschreibend (Anleitungen, Messwerte), sie bewerten nichts und stellen keine Diagnosen. */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var esc = function(s){ return BL.ui.esc(s); };
  var BC = BL.baselinecheck, M = BL.measure, V = BL.vo2;
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function root(){ return BL.nav.root("bc"); }
  function fdate(s){ try{ return BL.i18n.date(s, "short"); }catch(e){ return s; } }
  function num(x, d){ try{ return BL.i18n.num(x, {d: d == null ? 1 : d}); }catch(e){ return String(x); } }

  var st = {cfg: null};
  var STEPS = [["profil", "profil"], ["blut", "blutwerte"], ["fitness", "longevity"], ["koerper", "koerper"], ["training", "training"]];

  /* ---------- Liste ---------- */
  function rowSub(k, cfg, due){
    var s = cfg.schritte[k];
    if(s.status === "erledigt" && s.datum){
      var t = T("bc.row.erledigt", {datum: fdate(s.datum)});
      if(due[k] && due[k].datum) t += " · " + T(due[k].faellig ? "bc.row.faellig" : "bc.row.naechste", {datum: fdate(due[k].datum)});
      return t;
    }
    return T("bc.s." + k + ".d");
  }
  function render(){
    var cfg = st.cfg || BC.normalize(null), pr = BC.progress(cfg), due = BC.due(cfg);
    $("bcHint").textContent = T("bc.ui.hint");
    $("bcFuss").textContent = T("bc.ui.fuss");
    $("bcProg").textContent = T("bc.ui.fortschritt", {done: pr.done, total: pr.total});
    $("bcBar").style.width = Math.round(pr.done / pr.total * 100) + "%";
    $("bcRows").innerHTML = STEPS.map(function(x, i){
      var k = x[0], s = cfg.schritte[k], faellig = s.status === "erledigt" && due[k] && due[k].faellig;
      var pill = faellig ? ["due", T("bc.status.faellig")] : s.status === "erledigt" ? ["ok", T("bc.status.erledigt")] : s.status === "geplant" ? ["", T("bc.status.geplant")] : ["open", T("bc.status.offen")];
      return '<button type="button" class="row" data-step="' + k + '" data-status="' + s.status + '"><span class="row-ic">' + BL.ui.icon(x[1]) + '</span><span class="row-t"><b>' + (i + 1) + ". " + esc(T("bc.s." + k)) + "</b><small>" +
        esc(rowSub(k, cfg, due)) + '</small></span><span class="pill ' + pill[0] + '">' + esc(pill[1]) + '</span><i class="chev" aria-hidden="true"></i></button>';
    }).join("");
  }
  async function refresh(){
    try{ st.cfg = await BC.load(); }catch(e){ console.warn("Baseline-Check:", e); }
    render();
  }

  /* ---------- Sheet-Bausteine ---------- */
  function fld(id, label, o){
    o = o || {};
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label><input id="' + id + '" class="input" type="' + (o.type || "text") + '"' + (o.type === "date" ? "" : ' inputmode="decimal" autocomplete="off"') +
      (o.val != null ? ' value="' + esc(o.val) + '"' : "") + (o.max ? ' max="' + esc(o.max) + '"' : "") + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + "></div>";
  }
  function dateFld(id, label){ return fld(id, label || T("bc.f.datum"), {type: "date", val: ymd(), max: ymd()}); }
  var MSG = '<div class="msg warn" id="bcM" role="alert" hidden></div>';
  function sheet(title, html, wire){
    return BL.ui.sheet(root(), {title: title, html: '<div class="bc-sh">' + html + "</div>", bind: function(body, h){
      var q = function(id){ return body.querySelector("#" + id); };
      var m = q("bcM");
      var ctl = {q: q, body: body, h: h, msg: function(t){ if(m){ m.textContent = t || ""; m.hidden = !t; } }, val: function(id){ var el = q(id); return el ? el.value.trim() : ""; }};
      wire(ctl);
    }});
  }
  function toast(t){ try{ if(BL.ui.toast) BL.ui.toast(t, {kind: "ok"}); }catch(e){} }
  /* Knopf mit Sperre gegen Doppeltippen; Fehler (auch die klaren Texte von BL.measure) erscheinen im Sheet */
  function act(ctl, btn, fn){
    btn.addEventListener("click", async function(){
      ctl.msg(""); btn.disabled = true;
      try{ await fn(); }catch(err){ ctl.msg(String((err && err.message) || err)); }
      finally{ btn.disabled = false; }
    });
  }
  async function markGeplant(k){ if(st.cfg && st.cfg.schritte[k].status === "offen") await BC.setStep(k, "geplant"); }

  /* ---------- 1 Profil ---------- */
  function sheetProfil(){
    var cfg = {}; try{ cfg = BL.config.get(); }catch(e){}
    var p = cfg.profile || {}, pz = cfg.pz || {};
    var items = [["bc.profil.geb", !!p.geburtsdatum], ["bc.profil.sex", !!p.geschlecht], ["bc.profil.gr", typeof p.groesse_cm === "number"], ["bc.profil.hf", typeof pz.hfmax === "number"]];
    var html = "<p>" + esc(T("bc.profil.intro")) + '</p><ul class="bc-list" id="bcPl">' + items.map(function(x){
      return '<li><span>' + esc(T(x[0])) + "</span><span>" + esc(T(x[1] ? "bc.profil.gesetzt" : "bc.profil.fehlt")) + "</span></li>";
    }).join("") + '</ul><p class="note">' + esc(T("bc.profil.hinweis")) + '</p><button class="btn primary wide" type="button" id="bcGo">' + esc(T("bc.profil.go")) + "</button>";
    return sheet(T("bc.s.profil"), html, function(ctl){
      ctl.q("bcGo").addEventListener("click", function(){ ctl.h.close(); BL.nav.go("einstellungen", {sub: "profil"}); });
    });
  }

  /* ---------- 2 Blutwerte ---------- */
  var GROUPS = [
    ["blutbild", ["hb", "hk", "ery", "mcv", "rdw", "thr", "leu", "neu", "lym", "mono"]],
    ["lipide", ["ldl", "hdl", "tg", "chol", "apob", "lpa"]],
    ["stoffwechsel", ["glu", "hba1c", "ins", "uric"]],
    ["niere", ["krea", "egfr", "cysc", "alt", "ast", "ggt", "alb", "alp"]],
    ["horm", ["tt", "ft", "shbg", "e2", "dhea", "cort"]],
    ["schild", ["tsh", "ft4", "ft3"]],
    ["entz", ["hsc"]],
    ["vit", ["vitd", "b12", "fer", "hcy"]],
    ["uhr", ["alb", "alp", "ure", "chol", "krea", "cysc", "hba1c", "hsc", "ggt", "ery", "mcv", "rdw", "mono", "neu", "lym", "alt", "shbg", "vitd", "glu", "mch", "apoa1"]]
  ];
  function markerName(id){
    var c = (BL.data && BL.data.bwCatalog) || [];
    for(var i = 0; i < c.length; i++){ var r = c[i]; if(r && r.id === id) return r.name; }
    return id;
  }
  async function sheetBlut(){
    var cfg = st.cfg || BC.normalize(null), s0 = cfg.schritte.blut, n = cfg.intervalle.blut_monate;
    var rem = await BC.reminder();
    var groups = GROUPS.map(function(g){
      return "<details><summary>" + esc(T("bc.blut.k." + g[0])) + ' <span class="note">(' + g[1].length + ')</span></summary><ul class="bc-marker">' +
        g[1].map(function(id){ return "<li>" + esc(markerName(id)) + "</li>"; }).join("") + "</ul>" + (g[0] === "uhr" ? '<p class="note">' + esc(T("bc.blut.uhr.hinweis")) + "</p>" : "") + "</details>";
    }).join("");
    var html = "<p>" + esc(T("bc.blut.intro")) + "</p><h3>" + esc(T("bc.blut.marker.titel")) + "</h3>" + groups + '<p class="note">' + esc(T("bc.blut.arzt")) + "</p>" +
      '<button class="btn primary wide" type="button" id="bcAn">' + esc(T("bc.blut.aniva")) + '</button><p class="note" id="bcRef">' + esc(T("bc.blut.ref")) + "</p>" +
      '<button class="btn ghost wide" type="button" id="bcCo">' + esc(T("bc.blut.coach")) + '</button><p class="note">' + esc(T("bc.blut.coach.hinweis")) + "</p>" +
      "<h3>" + esc(T("bc.blut.fertig.titel")) + "</h3>" + dateFld("bcD", T("bc.blut.datum")) +
      '<label class="bc-chk"><input type="checkbox" id="bcRe" checked><span>' + esc(T("bc.blut.erinnern", {n: n})) + "</span></label>" +
      '<p class="note" id="bcRi">' + esc(rem ? T("bc.blut.erinn.hat", {datum: rem.faellig ? fdate(rem.faellig) : "–"}) : "") + "</p>" + MSG +
      '<button class="btn ghost wide" type="button" id="bcDone">' + esc(T("bc.blut.fertig")) + "</button>";
    return sheet(T("bc.s.blut"), html, function(ctl){
      var open = async function(){
        var go = async function(){ await BL.files.openUrl(BL.LINKS.aniva); };
        if(BL.premium && BL.premium.gate) BL.premium.gate("aniva_link", function(){ go().catch(function(){ ctl.msg(T("bc.blut.link.fehler")); }); });
        else await go();
        await markGeplant("blut");
      };
      act(ctl, ctl.q("bcAn"), open);
      ctl.q("bcCo").addEventListener("click", async function(){ await markGeplant("blut").catch(function(){}); ctl.h.close(); BL.nav.go("coach", {prompt: T("bc.blut.coach.prompt")}); });
      act(ctl, ctl.q("bcDone"), async function(){
        var d = ctl.val("bcD") || ymd();
        await BC.setStep("blut", "erledigt", {datum: d});
        var t = T("bc.erledigt");
        if(ctl.q("bcRe").checked){
          var r = await BC.remind("blut", {datum: d});
          t = !r.ok ? T("bc.blut.erinn.nein") : T("bc.blut.erinn.ok", {datum: fdate(r.faellig)}) + (r.plan && r.plan.ok === false && r.plan.reason === "keine_werte" ? " " + T("bc.blut.erinn.wartet") : "");
        }
        ctl.h.close(); toast(t);
      });
    });
  }

  /* ---------- 3 Fitnesstests ---------- */
  function sheetFitness(){
    var pf = M.profile(), meths = V.METHODEN.filter(function(x){ return x.k === "direkt" || x.k === "cooper" || x.k === "uth"; });
    var det = function(title, anl, fields){ return "<details><summary>" + esc(title) + "</summary><p>" + esc(anl) + "</p>" + fields + "</details>"; };
    var html = "<p>" + esc(T("bc.fit.intro")) + "</p>" + dateFld("bcD") +
      det(T("bc.fit.griff"), T("lg.ui.grip.anl"), '<div class="bc-2">' + fld("bcGl", T("lg.ui.links") + " (kg)") + fld("bcGr", T("lg.ui.rechts") + " (kg)") + "</div>") +
      det(T("bc.fit.vo2"), T("lg.ui.vo2.schaetzung"), '<div class="field"><label for="bcMeth">' + esc(T("lg.ui.vo2.methode")) + '</label><select id="bcMeth" class="input"><option value="">' + esc(T("bc.fit.vo2.keine")) + "</option>" +
        meths.map(function(x){ return '<option value="' + x.k + '">' + esc(x.name) + "</option>"; }).join("") + '</select></div><div id="bcPro"></div><p class="bc-est" id="bcEst" role="status" aria-live="polite" hidden></p>') +
      det(T("bc.fit.sitrise"), T("bc.fit.sitrise.anl"), fld("bcSr", T("bc.fit.sitrise.f"))) +
      det(T("bc.fit.oneleg"), T("bc.fit.oneleg.anl"), '<div class="bc-2">' + fld("bcEl", T("lg.ui.links") + " (s)") + fld("bcEr", T("lg.ui.rechts") + " (s)") + "</div>") +
      det(T("bc.fit.pushups"), T("bc.fit.pushups.anl"), fld("bcPu", T("bc.fit.pushups.f"))) +
      det(T("bc.fit.reaktion"), T("bc.fit.reaktion.anl"), fld("bcRt", T("bc.fit.reaktion.f"))) +
      '<p class="note">' + esc(T("bc.fit.hinweis")) + "</p>" + MSG + '<button class="btn primary wide" type="button" id="bcSave">' + esc(T("bc.ui.speichern")) + "</button>";
    return sheet(T("bc.s.fitness"), html, function(ctl){
      var meth = ctl.q("bcMeth"), g = function(id){ return ctl.val(id); };
      function est(){
        var k = meth.value;
        if(!k) return null;
        if(k === "direkt"){ var x = parseFloat(g("bcW").replace(",", ".")); return isFinite(x) ? x : null; }
        if(k === "cooper") return V.cooper(g("bcMeter"));
        return V.uth(g("bcHf"), g("bcRu"));
      }
      function upd(){
        var el = ctl.q("bcEst"), v = est();
        el.hidden = !meth.value;
        if(!meth.value) return;
        if(v == null){ el.textContent = T("lg.ui.vo2.noch"); return; }
        el.textContent = T("lg.ui.vo2.est", {v: num(v, 1)});
      }
      function draw(){
        var k = meth.value, h = "";
        if(k === "direkt") h = fld("bcW", T("lg.ui.vo2.wert"), {ph: "42,5"});
        else if(k === "cooper") h = "<p>" + esc(T("lg.ui.proto.cooper")) + "</p>" + fld("bcMeter", T("lg.ui.cooper.meter"), {ph: "2400"});
        else if(k === "uth") h = "<p>" + esc(T("lg.ui.proto.uth")) + '</p><div class="bc-2">' + fld("bcHf", T("lg.ui.uth.hfmax")) + fld("bcRu", T("lg.ui.uth.ruhe")) + "</div>";
        ctl.q("bcPro").innerHTML = h; upd();
      }
      meth.addEventListener("change", draw);
      ctl.q("bcPro").addEventListener("input", upd);
      act(ctl, ctl.q("bcSave"), async function(){
        var d = g("bcD") || undefined, jobs = [];
        if(g("bcGl") || g("bcGr")) jobs.push({art: "griffkraft", datum: d, links_kg: g("bcGl") || undefined, rechts_kg: g("bcGr") || undefined});
        var f = {};
        [["pushups", "bcPu"], ["sitrise", "bcSr"], ["oneleg_l", "bcEl"], ["oneleg_r", "bcEr"], ["reaction_ms", "bcRt"]].forEach(function(x){ if(g(x[1])) f[x[0]] = g(x[1]); });
        if(f.sitrise != null){
          var sr = parseFloat(String(f.sitrise).replace(",", "."));
          if(!isFinite(sr) || sr < 0 || sr > 10) throw new Error(T("bc.err.sitrise"));
        }
        if(Object.keys(f).length) jobs.push({art: "fitnesstest", datum: d, felder: f});
        if(meth.value){
          var v = est();
          if(v == null) throw new Error(T("lg.ui.vo2.noch"));
          jobs.push({art: "vo2max", datum: d, wert: v, methode: meths.filter(function(x){ return x.k === meth.value; })[0].name});
        }
        if(!jobs.length) throw new Error(T("lg.err.leer"));
        jobs.forEach(function(j){ M.paths(j); });   /* prüft alles vorab: bei einem Fehler wird nichts geschrieben */
        for(var i = 0; i < jobs.length; i++) await M.save(jobs[i]);
        await BC.setStep("fitness", "erledigt", {datum: d || ymd()});
        ctl.h.close(); toast(T("bc.gespeichert"));
      });
    });
  }

  /* ---------- 4 Körpermaße ---------- */
  function sheetKoerper(){
    var pf = M.profile();
    var html = "<p>" + esc(T("bc.kp.intro")) + "</p>" + dateFld("bcD") +
      '<div class="bc-2">' + fld("bcGew", T("bc.kp.gewicht") + " (kg)") + fld("bcTa", T("bc.kp.taille") + " (cm)") + fld("bcGr", T("bc.kp.groesse") + " (cm)", {val: pf.groesse_cm == null ? "" : pf.groesse_cm}) + fld("bcKfa", T("bc.kp.kfa") + " (%)") + "</div>" +
      '<div class="field"><label for="bcQ">' + esc(T("bc.kp.quelle")) + '</label><select id="bcQ" class="input">' + ["waage", "dexa", "bia", "manuell"].map(function(q){ return '<option value="' + q + '">' + esc(T("lg.ui.q." + q)) + "</option>"; }).join("") + "</select></div>" +
      '<p class="note">' + esc(T("bc.kp.hinweis")) + "</p>" + MSG + '<button class="btn primary wide" type="button" id="bcSave">' + esc(T("bc.ui.speichern")) + "</button>";
    return sheet(T("bc.s.koerper"), html, function(ctl){
      var g = ctl.val;
      act(ctl, ctl.q("bcSave"), async function(){
        var d = g("bcD") || undefined, jobs = [];
        if(g("bcGew")) jobs.push({art: "gewicht", datum: d, wert: g("bcGew")});
        if(g("bcTa")) jobs.push({art: "taille", datum: d, wert: g("bcTa")});
        if(g("bcKfa")) jobs.push({art: "koerperfett", datum: d, wert: g("bcKfa"), quelle: g("bcQ")});
        var gr = parseFloat(g("bcGr").replace(",", "."));
        var setGr = isFinite(gr) && gr >= 100 && gr <= 250 && gr !== pf.groesse_cm;
        if(g("bcGr") && !isFinite(gr)) throw new Error(T("bc.kp.err.groesse"));
        if(!jobs.length && !setGr) throw new Error(T("lg.err.leer"));
        jobs.forEach(function(j){ M.paths(j); });
        for(var i = 0; i < jobs.length; i++) await M.save(jobs[i]);
        /* Die Größe gehört zur Konfiguration (Profil); hier trägt sie die Person selbst ein */
        if(setGr){ var cur = BL.config.get().profile || {}; await BL.config.patch({profile: Object.assign({}, cur, {groesse_cm: gr})}); }
        await BC.setStep("koerper", "erledigt", {datum: d || ymd()});
        ctl.h.close(); toast(T("bc.gespeichert"));
      });
    });
  }

  /* ---------- 5 Training ---------- */
  function sheetTraining(){
    var html = "<p>" + esc(T("bc.tr.intro")) + '</p><button class="btn primary wide" type="button" id="bcGo">' + esc(T("bc.tr.go")) + "</button>" +
      '<p class="note">' + esc(T("bc.tr.hinweis")) + '</p><button class="btn ghost wide" type="button" id="bcDone">' + esc(T("bc.tr.fertig")) + "</button>" + MSG;
    return sheet(T("bc.s.training"), html, function(ctl){
      act(ctl, ctl.q("bcGo"), async function(){ await markGeplant("training"); ctl.h.close(); BL.nav.go("training", {sub: "wizard"}); });
      act(ctl, ctl.q("bcDone"), async function(){ await BC.setStep("training", "erledigt"); ctl.h.close(); toast(T("bc.erledigt")); });
    });
  }

  function openStep(k){
    if(k === "profil") return sheetProfil();
    if(k === "blut") return sheetBlut();
    if(k === "fitness") return sheetFitness();
    if(k === "koerper") return sheetKoerper();
    if(k === "training") return sheetTraining();
  }
  $("bcRows").addEventListener("click", function(e){
    var b = e.target.closest ? e.target.closest("[data-step]") : null;
    if(b) openStep(b.getAttribute("data-step"));
  });

  /* ---------- Start und Ereignisse ---------- */
  render();
  refresh();
  var later = null;
  function soon(){ clearTimeout(later); later = setTimeout(refresh, 120); }
  ["baselinecheck", "messung", "import", "config", "erinnerung"].forEach(function(ev){ BL.on(ev, soon); });
  BL.on("lang", function(){ render(); });
  BL.on("view", function(tok, o){
    if(tok !== "baselinecheck") return;
    BC.start().catch(function(){}).then(refresh).then(function(){ if(o && o.schritt) openStep(o.schritt); });
  });
})();
