/* Einrichtung (Token "einrichtung", Plan docs/ONBOARDING-PLAN.md D.2 bis D.5): ein Karten-Stapel, ein Gedanke je Karte.
   Zustand und Ableitung liegen in BL.onboarding (core/94-onboarding.js, config/onboarding). Dieses Modul zeigt nur die Karten und schreibt jede Antwort sofort.
   Karten: priv (Datenschutz), start (Sicherung?), health, geb/sex/figur/gr/gew/puls (Profil), fokus, training, ernaehrung, extras, fertig.
   Training und Ernährung öffnen ihre eigenen Bereiche mit {onb:true}; das Ereignis plan bzw. ernaehrungsprofil setzt den Schritt (core/94-onboarding.js),
   "Zurück zur Einrichtung" lädt diese Ansicht neu und sie springt zum nächsten offenen Schritt.
   Beim Erststart bleibt das Dock verborgen (BL.firstRun), bis die Einrichtung verlassen wird (Später weitermachen, Fertig, Training, Ernährung, Extras): leave() ruft dann BL.backup.markStarted(). */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var O = BL.onboarding, STEPS = O.STEPS;
  var LS_PRIV = "bl.onb.privacyOk";
  var YMIN = 1930, YDEF = 1990, ROW = 44;
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var esc = function(s){ return BL.ui.esc(s); };
  var isNum = function(x){ return typeof x === "number" && isFinite(x); };
  function reduced(){ try{ return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }catch(e){ return false; } }
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function fmt(x, d){ try{ return BL.i18n.num(x, {d: d || 0}); }catch(e){ return String(x); } }
  function isMain(){ try{ return !BL.profiles || !BL.profiles.isMain || !!BL.profiles.isMain(); }catch(e){ return true; } }
  function privOk(){ return !!BL.LS.get(LS_PRIV); }
  function art(){ return BL.target === "artifact"; }
  function st(){ return BL.store(); }
  function root(){ return BL.nav.root("ob"); }

  /* ---------- Zustand ---------- */
  var S = {card: null, hist: [], doc: null, dv: null, eff: null, subs: [], pi: 0, vals: {}, firstVisit: false, hc: {state: "init"}, stats: null, syncP: null, gen: 0, busy: false,
    pre: null, el: null, raf: 0, gebMode: "jahr", grEdit: false, fin: null, dirty: 0, lock: false};

  function q(sel){ return S.el ? S.el.querySelector(sel) : null; }
  function qa(sel){ return S.el ? Array.prototype.slice.call(S.el.querySelectorAll(sel)) : []; }
  function msg(text, kind){
    var m = q(".ob-msg"); if(!m) return;
    m.textContent = text || ""; m.className = "msg ob-msg" + (kind ? " " + kind : ""); m.hidden = !text;
  }

  /* ---------- Daten lesen ---------- */
  async function refresh(){
    S.doc = await O.load();
    S.dv = await O.derive();
    S.eff = O.effective(S.doc, S.dv);
    return S.eff;
  }
  function avgOf(f, key){ var x = f && f[key]; return x && isNum(x.avg) ? x.avg : null; }
  async function hcRows(typ){
    try{ var s = await (await st()).collection("hc_tage").where("typ", "==", typ).get(); return s.docs.map(function(d){ return d.data(); }).filter(function(r){ return r && r.datum; }); }
    catch(e){ return []; }
  }
  function newest(rows, key){
    var best = null; rows.forEach(function(r){ var v = avgOf(r.felder, key); if(v != null && (!best || r.datum > best.datum)) best = {datum: r.datum, v: v}; });
    return best;
  }
  /* Vorbelegung aus den Gesundheitsdaten (D.2, Karte 2): Größe (neuester Wert), Ruhepuls (Median 14 Tage), Gewicht nur fragen, wenn in 30 Tagen keiner */
  async function prefill(){
    if(S.syncP) await Promise.race([S.syncP, new Promise(function(r){ setTimeout(r, 2500); })]);
    var out = {gr: null, rhr: null, gewFrag: true}, today = ymd();
    var h = newest(await hcRows("Größe"), "Größe (cm)"); if(h) out.gr = Math.round(h.v);
    var vals = (await hcRows("Ruhepuls")).filter(function(r){ return r.datum >= addDays(today, -13); }).map(function(r){ return avgOf(r.felder, "Ruheherzfrequenz"); }).filter(isNum).sort(function(a, b){ return a - b; });
    if(vals.length){ var m = vals.length >> 1; out.rhr = Math.round(vals.length % 2 ? vals[m] : (vals[m - 1] + vals[m]) / 2); }
    var w = (await hcRows("Gewicht")).filter(function(r){ return r.datum >= addDays(today, -29) && avgOf(r.felder, "Gewicht") != null; });
    out.gewFrag = !w.length;
    S.pre = out;
    return out;
  }
  async function loadStats(){
    var days = {}, tage = 0, d = null;
    try{
      var s = await (await st()).collection("hc_tage").get();
      d = s.docs.map(function(x){ return x.data(); }).filter(function(r){ return r && r.datum && r.quelle !== "manuell"; });
      d.forEach(function(r){ days[r.datum] = 1; });
      tage = Object.keys(days).length;
    }catch(e){ d = []; }
    var w = newest(d.filter(function(r){ return r.typ === "Gewicht"; }), "Gewicht"), r = newest(d.filter(function(x){ return x.typ === "Ruhepuls"; }), "Ruheherzfrequenz");
    S.stats = {tage: tage, gewicht: w ? w.v : null, puls: r ? Math.round(r.v) : null};
    return S.stats;
  }
  function ageOf(geb){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(geb || "")) return null;
    var b = new Date(+geb.slice(0, 4), +geb.slice(5, 7) - 1, +geb.slice(8, 10)), n = new Date();
    var a = n.getFullYear() - b.getFullYear();
    if(n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
    return a >= 0 && a < 120 ? a : null;
  }
  function tanaka(age){ return age == null ? null : Math.round(208 - 0.7 * age); }
  function cfg(){ try{ return BL.config.get(); }catch(e){ return {}; } }

  /* ---------- Hilfen für Karten ---------- */
  var ICON_LOCK = '<svg class="ob-ic" viewBox="0 0 48 48" aria-hidden="true"><rect class="dr" pathLength="1" x="11" y="21" width="26" height="19" rx="5"/><path class="dr d2" pathLength="1" d="M17 21v-5a7 7 0 0 1 14 0v5"/><path class="dr d3" pathLength="1" d="M24 28.5v4.5"/></svg>';
  function iconCheck(cls){ return '<svg class="ob-ic' + (cls ? " " + cls : "") + '" viewBox="0 0 48 48" aria-hidden="true"><path class="dr" pathLength="1" d="M11 25.5l9 9 17-20"/></svg>'; }
  function opt(v, label, sub, on, group, extra){
    return '<button type="button" class="ob-opt" data-a="pick" data-g="' + group + '" data-v="' + esc(v) + '" aria-pressed="' + (on ? "true" : "false") + '"' + (extra || "") + '>' + esc(label) + (sub ? "<small>" + esc(sub) + "</small>" : "") + "</button>";
  }
  function btn(label, a, cls, extra){ return '<button type="button" class="btn ' + (cls || "ghost") + '" data-a="' + a + '"' + (extra || "") + ">" + esc(label) + "</button>"; }
  function cardHtml(o){
    var h = '<section class="ob-card" data-card="' + o.key + '" aria-label="' + esc(o.title) + '">';
    if(o.head) h += o.head;
    h += '<h2 class="ob-h" tabindex="-1">' + esc(o.title) + "</h2>";
    if(o.sub) h += '<p class="ob-p">' + esc(o.sub) + "</p>";
    h += '<div class="ob-body">' + (o.body || "") + '<p class="msg ob-msg" role="status" hidden></p></div>';
    if(o.foot) h += '<div class="ob-foot">' + o.foot + "</div>";
    else {
      h += '<div class="ob-foot">';
      if(S.hist.length && o.back !== false) h += btn(T("onb.zurueck"), "back", "ghost");
      if(o.primary) h += btn(o.primary.label, o.primary.a || "next", "primary", (o.primary.disabled ? " disabled" : ""));
      h += "</div>";
    }
    if(o.skip) h += '<button type="button" class="linkbtn ob-skip" data-a="' + (o.skipA || "skip") + '">' + esc(o.skip) + "</button>";
    return h + "</section>";
  }
  function setPrimary(on){ var b = q(".btn.primary"); if(b) b.disabled = !on; }

  /* ---------- Kopf: Zähler, Segmentbalken ---------- */
  function top(key){
    var def = C[key], step = def && def.step, t = $("obTop");
    if(!t) return;
    if(!step || (key === "fokus" && BL.firstRun)){ t.setAttribute("data-quiet", ""); $("obEyebrow").textContent = ""; $("obBar").textContent = ""; return; }
    t.removeAttribute("data-quiet");
    var idx = STEPS.indexOf(step), f = step === "profil" && S.subs.length ? (S.pi + 0.5) / S.subs.length : 0.5;
    $("obEyebrow").textContent = T("onb.schritt", {i: idx + 1, n: STEPS.length});
    var h = "";
    STEPS.forEach(function(k, i){
      var s = S.eff && S.eff.schritte[k] ? S.eff.schritte[k].status : "offen";
      var cls = s !== "offen" ? "on" : (i === idx ? "part" : "");
      h += '<i class="' + cls + '"' + (i === idx ? ' style="--f:' + f.toFixed(3) + '"' : "") + "><b></b></i>";
    });
    $("obBar").innerHTML = h;
    $("obLater").textContent = T("onb.spaeter");
  }

  /* ---------- Karten zeichnen ---------- */
  function paint(key, dir, swap){
    var def = C[key], spec = def.build();
    spec.key = key;
    var stage = $("obStage");
    Array.prototype.slice.call(stage.querySelectorAll(".ob-card.out")).forEach(function(n){ n.remove(); });
    var old = stage.querySelector(".ob-card");
    var wrap = document.createElement("div"); wrap.innerHTML = cardHtml(spec);
    var el = wrap.firstChild;
    var anim = !swap && !reduced();
    if(old){
      if(anim){
        Array.prototype.slice.call(old.querySelectorAll("[id]")).forEach(function(n){ n.removeAttribute("id"); });
        old.setAttribute("aria-hidden", "true"); old.classList.add("out"); if(dir < 0) old.classList.add("back");
        setTimeout(function(){ if(old.parentNode) old.remove(); }, 200);
      } else old.remove();
    }
    if(anim){ el.classList.add("in"); if(dir < 0) el.classList.add("back"); }
    stage.appendChild(el);
    S.el = el; S.card = key;
    if(spec.last) stage.setAttribute("data-last", ""); else stage.removeAttribute("data-last");
    top(key);
    if(def.bind) def.bind(el, spec);
    var live = $("obLive"); if(live && !swap) live.textContent = spec.title;
    if(!swap){
      try{ window.scrollTo(0, 0); }catch(e){}
      var h = el.querySelector(".ob-h"); if(h) try{ h.focus({preventScroll: true}); }catch(e){}
    }
  }
  function show(key, dir){
    dir = dir || 0;
    if(dir > 0 && S.card && S.card !== "priv" && S.card !== "start" && S.card !== "fertig" && S.card !== key) S.hist.push(S.card);
    if(key === "fertig") S.hist = [];
    paint(key, dir, false);
  }
  function rerender(){ if(S.card) paint(S.card, 0, true); }
  function goBack(){
    if(!S.hist.length) return false;
    var k = S.hist.pop();
    if(C[k].step === "profil" && S.subs.indexOf(k) >= 0) S.pi = S.subs.indexOf(k);
    paint(k, -1, false);
    return true;
  }

  /* ---------- Weiter: nächster offener Schritt ---------- */
  function isOpen(k){
    var s = S.eff.schritte[k].status;
    if(O.bereichAus(k)) return false;   /* Paket A: Schritte ausgeblendeter Bereiche fragt die Einrichtung nicht */
    /* Artifact: der Connector gilt als verbunden, gelesen ist aber noch nichts: die Karte fragt dann nach dem ersten Abruf */
    return s === "offen" || (k === "health" && s === "nv" && S.firstVisit && isMain()) || (k === "health" && S.artSync && s !== "uebersprungen");
  }
  function pickStep(after){
    var i, idx = after ? STEPS.indexOf(after) : -1;
    /* Paket A (A-1): in einer neuen Einrichtung steht "Was willst du nutzen?" vor allen anderen Schritten */
    if(S.eff.quelle === "erststart" && BL.firstRun && isOpen("fokus")) return "fokus";
    for(i = idx + 1; i < STEPS.length; i++) if(isOpen(STEPS[i])) return STEPS[i];
    for(i = 0; i < idx; i++) if(isOpen(STEPS[i])) return STEPS[i];
    return null;
  }
  async function cardForStep(step, all){
    if(step === "health"){ await prepHealth(); return "health"; }
    if(step === "profil"){ var subs = await startProfil(all); return subs; }
    return step;
  }
  /* -> Kartenschlüssel; null, wenn nichts zu fragen ist (Schritt wird dann erledigt) */
  async function startProfil(all){
    var c = cfg(), p = c.profile || {}, z = c.pz || {}, pre = await prefill(), subs = [];
    if(all || !p.geburtsdatum) subs.push("geb");
    if(all || !p.geschlecht) subs.push("sex");
    if(all || !(p.groesse_cm > 0)) subs.push("gr");
    if(pre.gewFrag) subs.push("gew");
    if(all || !isNum(z.ruhepuls)) subs.push("puls");
    if(subs.length === 1 && subs[0] === "gew" && !all){ subs = []; }
    S.subs = subs; S.pi = 0;
    S.grEdit = false;
    return subs.length ? subs[0] : null;
  }
  async function proceed(after){
    await refresh();
    var k = pickStep(after);
    if(!k){ await finishUp(); return; }
    var c = await cardForStep(k, false);
    if(c) show(c, 1);
    else { await O.setStep(k, "erledigt"); await proceed(k); }
  }
  async function finishUp(){
    S.fin = await finData();
    try{ await O.save({status: "fertig"}); }catch(e){ console.error("Einrichtung:", e); }
    await refresh();
    show("fertig", 1);
  }
  /* Beim Erststart zeigt die Hülle weder Dock noch Profil-Knopf. Wer die Einrichtung verlässt, beendet den Erststart (config/ui, Ereignis firstrun:done). */
  async function leave(){ if(BL.firstRun){ try{ await BL.backup.markStarted(); }catch(e){ console.error("Einrichtung:", e); } } }
  async function ensureDoc(){ if(!(await O.exists())) await O.start({quelle: BL.firstRun ? "erststart" : "update"}); }
  async function later(){
    if(S.busy) return;
    S.busy = true;
    /* Eine abgeschlossene Einrichtung bleibt abgeschlossen (Zurück-Taste auf „Eingerichtet.“ oder nach dem Antippen einer Zeile der Zusammenfassung) */
    try{ await ensureDoc(); if((await O.load()).status !== "fertig") await O.pause(); await leave(); BL.nav.go("uebersicht"); }
    catch(e){ msg(T("onb.err.speichern", {grund: (e && e.message) || e}), "bad"); }
    S.busy = false;
  }

  /* ---------- Eintritt ---------- */
  async function enter(opts){
    var gen = ++S.gen;
    S.hist = []; S.subs = []; S.pi = 0; S.vals = {}; S.firstVisit = false; S.artSync = false; S.grEdit = false; S.gebMode = "jahr"; S.fin = null;
    if(!S.hc || S.hc.state === "denied" || S.hc.state === "unavail" || S.hc.state === "error" || S.hc.state === "connecting") S.hc = {state: "init"};
    if(!privOk()){ S.eff = null; show("priv", 0); return; }
    try{
      if(!(await O.exists())) await O.start({quelle: BL.firstRun ? "erststart" : "update"});
      await refresh();
      if(gen !== S.gen) return;
      var jump = opts && opts.step && STEPS.indexOf(opts.step) >= 0 ? opts.step : null;
      if(jump){ await jumpTo(jump); return; }
      if(S.doc.status === "pausiert" && O.progress(S.doc, S.dv).next) await O.resume();
      var k = S.doc.status === "fertig" ? null : pickStep(null);
      if(!k){ S.fin = await finData(); if(gen === S.gen) show("fertig", 0); return; }
      var c = await cardForStep(k, false);
      if(gen !== S.gen) return;
      if(c) show(c, 0);
      else { await O.setStep(k, "erledigt"); await proceed(k); }
    }catch(e){
      console.error("Einrichtung:", e);
      show("fertig", 0);
      msg(T("onb.err.speichern", {grund: (e && e.message) || e}), "bad");
    }
  }
  async function jumpTo(step){
    await refresh();
    S.hist = [];
    if(step === "health"){ S.firstVisit = false; await prepHealth(); return show("health", 0); }
    if(step === "profil"){ var c = await startProfil(true); return show(c || "geb", 0); }
    show(step, 0);
  }

  /* ---------- Karten ---------- */
  var C = {};

  /* 0: Datenschutz */
  C.priv = {quiet: true,
    build: function(){
      var a = art();
      var lines = a ? [T("onb.priv.art")] : [T("onb.priv.z1"), T("onb.priv.z2"), T("onb.priv.z3")];
      var body = '<ul class="ob-lines">' + lines.map(function(l, i){ return '<li style="--i:' + i + '">' + esc(l) + "</li>"; }).join("") + "</ul>";
      return {title: a ? T("onb.priv.art.titel") : T("onb.priv.titel"), head: ICON_LOCK, body: body, primary: {label: T("onb.priv.ok")}, skip: T("onb.priv.mehr"), skipA: "mehr", back: false};
    },
    next: function(){
      BL.LS.set(LS_PRIV, new Date().toISOString());
      if(BL.firstRun) show("start", 1); else enter();
    },
    mehr: function(){
      var a = art(), h = "<p>" + esc(a ? T("onb.priv.art") : T("onb.priv.mehr.text")) + "</p>";
      if(!a) h += '<p><a href="' + (BL.i18n.lang() === "de" ? "privacypolicy.html" : "privacypolicy-en.html") + '" data-doc>' + esc(T("onb.priv.mehr.lesen")) + "</a></p>";
      var sh = BL.ui.info(root(), h, T("onb.priv.mehr.titel"));
      var l = sh && sh.el && sh.el.querySelector("[data-doc]");
      if(l) l.addEventListener("click", function(e){
        e.preventDefault();
        BL.ui.sheet(root(), {title: T("onb.priv.mehr.titel"), html: '<iframe title="' + esc(T("onb.priv.mehr.titel")) + '" src="' + esc(l.getAttribute("href")) + '" style="width:100%;height:68vh;border:0;border-radius:12px;background:#fff"></iframe>'});
      });
    }
  };

  /* 0b: Sicherung? (nur Erststart) */
  C.start = {quiet: true,
    build: function(){
      return {title: T("onb.start.titel"), sub: T("onb.start.sub"), foot: btn(T("onb.start.import"), "import", "ghost") + btn(T("onb.start.neu"), "neu", "primary"), back: false};
    },
    import: function(){ BL.nav.go("import"); },
    neu: async function(){
      await O.start({quelle: "erststart"});
      S.firstVisit = true;
      if(art()){ var l = await loadStats(); S.artSync = !(l && l.tage > 0); }
      await proceed(null);
    }
  };

  /* 1: Gesundheitsdaten */
  async function prepHealth(){
    if(S.hc.state === "reading") return;
    if(!BL.health || !BL.health.capable()){ S.hc = {state: "web"}; return; }
    var s = null; try{ s = await BL.health.status(); }catch(e){}
    if(s && s.verbunden && !S.artSync){ await loadStats(); S.hc = {state: "done"}; }
    else if(S.hc.state !== "done") S.hc = {state: "init"};
  }
  function installUrl(){ return "https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata"; }
  C.health = {step: "health",
    build: function(){
      var h = S.hc, a = art(), s = h.state, o = {title: T("onb.hc.titel")};
      var z1 = a ? T("onb.hc.z1.art") : T("onb.hc.z1"), z2 = a ? T("onb.hc.z2.art") : T("onb.hc.z2");
      var connectLbl = a ? T("onb.hc.gh") : T("onb.hc.verbinden");
      function two(second){ return btn(T("onb.hc.ohne"), "ohne", "ghost") + second; }
      if(s === "web"){
        o.sub = T("onb.hc.web"); o.body = '<p class="ob-note">' + esc(T("onb.hc.web.sub")) + "</p>"; o.primary = {label: T("onb.weiter")}; o.back = true;
      } else if(s === "reading"){
        o.sub = T("onb.hc.verbunden");
        o.body = '<div class="ob-reading" aria-busy="true"><span>' + esc(T("onb.hc.liest")) + '</span><div class="pbar"><i></i></div></div>';
        o.primary = {label: T("onb.weiter")};
      } else if(s === "done"){
        var d = S.stats || {tage: 0}, parts = [];
        if(d.gewicht != null) parts.push(T("onb.hc.gewicht", {kg: fmt(d.gewicht, 1) + " kg"}));
        if(d.puls != null) parts.push(T("onb.hc.puls", {bpm: fmt(d.puls)}));
        if(d.tage > 0){
          o.body = '<div class="ob-res"><div class="ob-res-row">' + iconCheck() + '<span class="ob-count" data-n="' + d.tage + '" role="text" aria-label="' + esc(T("onb.hc.ergebnis", {n: d.tage})) + '">' + (h.fresh && !reduced() ? "0" : fmt(d.tage)) + "</span>" +
            '<span class="ob-res-l">' + esc(T("onb.hc.einheit", {n: d.tage})) + "</span></div>" + (parts.length ? '<div class="ob-res-d">' + esc(parts.join(" · ")) + "</div>" : "") + "</div>";
        } else o.body = '<div class="ob-res"><div class="ob-res-row">' + iconCheck() + '<span class="ob-res-l">' + esc(T("onb.hc.leer")) + "</span></div></div>";
        o.sub = T("onb.hc.verbunden"); o.primary = {label: T("onb.weiter")};
      } else if(s === "denied"){
        o.sub = T("onb.hc.nichts"); o.body = '<p class="ob-note">' + esc(T("onb.hc.nichts.sub")) + "</p>";
        o.foot = two(BL.health.hasSettings() ? btn(T("onb.hc.oeffnen"), "settings", "primary") : btn(T("onb.hc.erneut"), "connect", "primary"));
      } else if(s === "unavail"){
        var android = h.plat === "android";
        o.sub = h.reason || ""; o.foot = two(android ? btn(T("onb.hc.install"), "install", "primary") : btn(T("onb.hc.erneut"), "connect", "primary"));
      } else if(s === "error"){
        o.sub = T("onb.hc.fehler", {grund: h.msg || ""}); o.foot = two(btn(T("onb.hc.erneut"), "connect", "primary"));
      } else {   /* init, connecting */
        o.sub = z1; o.body = '<p class="ob-note">' + esc(z2) + "</p>";
        o.foot = two(btn(connectLbl, "connect", "primary", s === "connecting" ? " disabled aria-busy=\"true\"" : ""));
      }
      return o;
    },
    bind: function(el){
      var n = el.querySelector(".ob-count");
      if(n && S.hc.fresh){ S.hc.fresh = false; countUp(n, +n.getAttribute("data-n")); }
    },
    connect: async function(){
      S.hc = {state: "connecting"}; rerender();
      var stt = null, err = null;
      try{ stt = await BL.health.connect(); }catch(e){ err = e; }
      if(S.card !== "health") return;
      if(err){
        var av = null; try{ av = await BL.health.available(); }catch(e){}
        S.hc = av && !av.ok ? {state: "unavail", reason: av.reason, plat: av.platform} : {state: "error", msg: (function(){ try{ return BL.health.humanError(err); }catch(e){ return String((err && err.message) || err); } })()};
        return rerender();
      }
      if(!stt || !stt.verbunden){ S.hc = {state: "denied"}; return rerender(); }
      await O.setStep("health", "erledigt");
      await refresh();
      read();
    },
    ohne: async function(){ S.firstVisit = false; await O.setStep("health", "uebersprungen"); await proceed("health"); },
    next: async function(){
      S.firstVisit = false;
      if(S.hc.state === "reading" || S.hc.state === "done") await O.setStep("health", "erledigt");
      await proceed("health");
    },
    settings: async function(){ try{ await BL.health.openSettings(); }catch(e){ msg(String((e && e.message) || e), "warn"); } },
    install: async function(){ try{ await BL.files.openApp(installUrl()); }catch(e){ msg(String((e && e.message) || e), "warn"); } }
  };
  function read(){
    S.artSync = false;
    S.hc = {state: "reading"}; if(S.card === "health") rerender();
    var p = S.syncP = BL.health.sync();
    p.then(async function(){
      if(S.syncP === p) S.syncP = null;
      await loadStats();
      S.hc = {state: "done", fresh: true};
      if(S.card === "health") rerender();
    }, function(){ S.syncP = null; });
  }
  function countUp(el, n){
    var fin = fmt(n);
    if(reduced() || n < 2){ el.textContent = fin; return; }
    var t0 = performance.now(), dur = 600;
    cancelAnimationFrame(S.raf);
    (function step(t){
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      if(!el.isConnected){ return; }
      el.textContent = p < 1 ? fmt(Math.round(n * e)) : fin;
      if(p < 1) S.raf = requestAnimationFrame(step);
    })(t0);
  }

  /* 2a: Geburtsjahr oder -datum */
  function wheelHtml(sel){
    var y0 = new Date().getFullYear(), items = "";
    for(var y = y0; y >= YMIN; y--) items += '<div class="ob-yr' + (y === sel ? " sel" : "") + '" data-y="' + y + '" role="presentation">' + y + "</div>";
    return '<div class="ob-wheelw"><div class="ob-wheel" tabindex="0" role="spinbutton" aria-label="' + esc(T("onb.prof.geb.jahr.aria")) + '" aria-valuemin="' + YMIN + '" aria-valuemax="' + y0 + '" aria-valuenow="' + sel + '">' + items + "</div></div>";
  }
  C.geb = {step: "profil",
    build: function(){
      var mode = S.gebMode, y = S.vals.jahr || YDEF, seg = '<div class="seg full ob-seg" role="group">' +
        '<button type="button" data-a="gebmode" data-v="jahr" aria-pressed="' + (mode === "jahr") + '">' + esc(T("onb.prof.geb.jahr")) + "</button>" +
        '<button type="button" data-a="gebmode" data-v="datum" aria-pressed="' + (mode === "datum") + '">' + esc(T("onb.prof.geb.datum")) + "</button></div>";
      var body = seg + (mode === "jahr" ? wheelHtml(y) :
        '<input class="input" type="date" data-f="datum" min="1900-01-01" max="' + ymd() + '" value="' + esc(S.vals.datum || "") + '" aria-label="' + esc(T("onb.prof.geb.datum.aria")) + '" autocomplete="off">');
      return {title: T("onb.prof.geb.titel"), sub: T("onb.prof.geb.sub"), body: body, primary: {label: T("onb.weiter")}, skip: T("onb.keine")};
    },
    bind: function(el){
      var w = el.querySelector(".ob-wheel");
      if(w){
        var y0 = new Date().getFullYear(), cur = S.vals.jahr || YDEF, tick = 0;
        function setYear(y, smooth){
          y = Math.max(YMIN, Math.min(y0, y)); S.vals.jahr = y; cur = y;
          w.setAttribute("aria-valuenow", String(y));
          Array.prototype.forEach.call(w.querySelectorAll(".ob-yr"), function(n){ n.classList.toggle("sel", +n.getAttribute("data-y") === y); });
          return y;
        }
        function scrollTo(y, smooth){ w.scrollTo({top: (y0 - y) * ROW, behavior: smooth && !reduced() ? "smooth" : "auto"}); }
        S.vals.jahr = cur; setYear(cur); w.scrollTop = (y0 - cur) * ROW;
        w.addEventListener("scroll", function(){
          if(tick) return;
          tick = requestAnimationFrame(function(){ tick = 0; var y = y0 - Math.round(w.scrollTop / ROW); if(y !== cur) setYear(y); });
        }, {passive: true});
        w.addEventListener("click", function(e){ var n = e.target.closest && e.target.closest(".ob-yr"); if(n){ var y = +n.getAttribute("data-y"); setYear(y); scrollTo(y, true); } });
        w.addEventListener("keydown", function(e){
          var d = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : e.key === "PageUp" ? 10 : e.key === "PageDown" ? -10 : 0;
          if(e.key === "Home"){ d = y0 - cur; } else if(e.key === "End"){ d = YMIN - cur; }
          if(!d) return;
          e.preventDefault(); var y = setYear(cur + d); scrollTo(y, true);
        });
      }
      var di = el.querySelector("[data-f=datum]"); if(di) di.addEventListener("input", function(){ S.vals.datum = di.value; });
    },
    gebmode: function(a){ S.gebMode = a.getAttribute("data-v"); rerender(); },
    next: async function(){
      var g;
      if(S.gebMode === "jahr") g = (S.vals.jahr || YDEF) + "-07-01";
      else {
        g = S.vals.datum || "";
        if(!/^\d{4}-\d{2}-\d{2}$/.test(g) || g > ymd() || g < "1900-01-01"){ msg(T("onb.prof.fehler.datum"), "warn"); return; }
      }
      S.vals.geb = g; await saveProfil({profile: {geburtsdatum: g}}); return nextSub();
    },
    skip: async function(){ S.vals.geb = null; return nextSub(); }
  };

  /* 2b: Geschlecht, 2b': Figur */
  C.sex = {step: "profil",
    build: function(){
      var v = S.vals.sex;
      var body = opt("m", T("onb.prof.sex.m"), "", v === "m", "sex") + opt("w", T("onb.prof.sex.w"), "", v === "w", "sex") + opt("d", T("onb.prof.sex.d"), "", v === "d", "sex");
      return {title: T("onb.prof.sex.titel"), sub: T("onb.prof.sex.sub"), body: body, primary: {label: T("onb.weiter"), disabled: !v}, skip: T("onb.keine")};
    },
    next: async function(){ var v = S.vals.sex; await saveProfil({profile: {geschlecht: v}}); return sexDone(v); },
    skip: async function(){ S.vals.sex = ""; return sexDone(""); }
  };
  function sexDone(v){
    var i = S.subs.indexOf("figur"), needs = v !== "m" && v !== "w";
    if(needs && i < 0) S.subs.splice(S.subs.indexOf("sex") + 1, 0, "figur");
    if(!needs && i >= 0) S.subs.splice(i, 1);
    return nextSub();
  }
  C.figur = {step: "profil",
    build: function(){
      var v = S.vals.figur;
      return {title: T("onb.prof.figur.titel"), body: opt("m", T("onb.prof.figur.m"), "", v === "m", "figur") + opt("w", T("onb.prof.figur.w"), "", v === "w", "figur"),
        primary: {label: T("onb.weiter"), disabled: !v}, skip: T("onb.keine")};
    },
    next: async function(){ try{ localStorage.setItem("bl.bodymap.figur", S.vals.figur); }catch(e){} return nextSub(); },
    skip: async function(){ return nextSub(); }
  };

  /* 2c: Größe */
  function numField(name, val, unit, label, extra){
    return '<div class="ob-num"><input class="input" type="text" inputmode="' + (extra && extra.dec ? "decimal" : "numeric") + '" data-f="' + name + '" value="' + esc(val == null ? "" : val) + '" aria-label="' + esc(label) + '" autocomplete="off" enterkeyhint="done"><span class="u">' + esc(unit) + "</span></div>";
  }
  function parseNum(s){ s = String(s == null ? "" : s).trim().replace(",", "."); if(!s) return null; var n = Number(s); return isFinite(n) ? n : NaN; }
  C.gr = {step: "profil",
    build: function(){
      var pre = S.pre && S.pre.gr, own = S.vals.gr;
      if(pre && !S.grEdit && own == null){
        return {title: T("onb.prof.gr.titel"), sub: T("onb.prof.gr.aus", {cm: pre}), body: '<p class="ob-big">' + pre + "<small>" + esc(T("onb.prof.gr.einheit")) + "</small></p>",
          foot: btn(T("onb.prof.aendern"), "grchange", "ghost") + btn(T("onb.prof.stimmt"), "grok", "primary"), skip: T("onb.keine")};
      }
      return {title: T("onb.prof.gr.titel"), body: numField("gr", own != null ? own : (pre || ""), T("onb.prof.gr.einheit"), T("onb.prof.gr.zahl")), primary: {label: T("onb.weiter")}, skip: T("onb.keine")};
    },
    bind: function(el){ if(el.querySelector("[data-f=gr]") && S.grEdit) try{ el.querySelector("[data-f=gr]").focus({preventScroll: true}); }catch(e){} },
    grchange: function(){ S.grEdit = true; S.vals.gr = S.pre.gr; rerender(); var i = q("[data-f=gr]"); if(i) try{ i.focus(); i.select(); }catch(e){} },
    grok: async function(){ S.vals.gr = S.pre.gr; await saveProfil({profile: {groesse_cm: S.pre.gr}}); return nextSub(); },
    next: async function(){
      var n = parseNum(q("[data-f=gr]").value);
      if(n === null){ S.vals.gr = null; return nextSub(); }
      if(isNaN(n) || n < 100 || n > 250){ msg(T("onb.prof.fehler.zahl", {lo: 100, hi: 250}), "warn"); return; }
      n = Math.round(n); S.vals.gr = n; await saveProfil({profile: {groesse_cm: n}}); return nextSub();
    },
    skip: async function(){ S.vals.gr = null; return nextSub(); }
  };

  /* 2c': Gewicht (nur ohne Wert der letzten 30 Tage) */
  C.gew = {step: "profil",
    build: function(){
      return {title: T("onb.prof.gew.titel"), sub: T("onb.prof.gew.sub"), body: numField("gew", S.vals.gew != null ? S.vals.gew : "", T("onb.prof.gew.einheit"), T("onb.prof.gew.zahl"), {dec: true}), primary: {label: T("onb.weiter")}, skip: T("onb.keine")};
    },
    next: async function(){
      var n = parseNum(q("[data-f=gew]").value);
      if(n === null) return nextSub();
      if(isNaN(n) || n < 30 || n > 300){ msg(T("onb.prof.fehler.zahl", {lo: 30, hi: 300}), "warn"); return; }
      n = Math.round(n * 10) / 10; S.vals.gew = n;
      try{ await BL.measure.save({art: "gewicht", wert: n, quelle: "manuell"}); }
      catch(e){ if(!(e && e.code === "geraetewert")){ msg(T("onb.err.speichern", {grund: (e && e.message) || e}), "bad"); return; } }
      return nextSub();
    },
    skip: async function(){ return nextSub(); }
  };

  /* 2d: Ruhepuls und Maximalpuls */
  function pulsAge(){ var g = S.vals.geb || cfg().profile && cfg().profile.geburtsdatum || ""; return ageOf(g); }
  C.puls = {step: "profil",
    build: function(){
      var pre = S.pre && S.pre.rhr, rhr = S.vals.rhr != null ? S.vals.rhr : (pre != null ? pre : (isNum((cfg().pz || {}).ruhepuls) ? cfg().pz.ruhepuls : "")), est = tanaka(pulsAge());
      var hf = S.vals.hfmax != null ? S.vals.hfmax : (est != null ? est : ""), guessed = est != null && String(hf) === String(est);
      var notes = [];
      if(pre != null && String(rhr) === String(pre)) notes.push(T("onb.prof.puls.aus", {bpm: pre}));
      if(est != null) notes.push(T("onb.prof.puls.schaetz", {bpm: est}));
      var body = '<div class="ob-two"><div class="field"><div class="ob-field-h"><label>' + esc(T("onb.prof.puls.rhr")) + '</label></div><input class="input" type="text" inputmode="numeric" data-f="rhr" value="' + esc(rhr) + '" autocomplete="off" aria-label="' + esc(T("onb.prof.puls.rhr")) + '"></div>' +
        '<div class="field"><div class="ob-field-h"><label>' + esc(T("onb.prof.puls.max")) + '</label><span class="ob-tag" data-tag' + (guessed ? "" : " hidden") + ">" + esc(T("onb.prof.geschaetzt")) + '</span></div><input class="input" type="text" inputmode="numeric" data-f="hfmax" value="' + esc(hf) + '" autocomplete="off" aria-label="' + esc(T("onb.prof.puls.max")) + '"></div></div>' +
        '<p class="ob-note">' + esc(T("onb.prof.puls.warum")) + "</p>" + notes.map(function(n){ return '<p class="ob-note">' + esc(n) + "</p>"; }).join("");
      return {title: T("onb.prof.puls.titel"), body: body, primary: {label: T("onb.weiter")}, skip: T("onb.keine"), est: est};
    },
    bind: function(el, spec){
      var hf = el.querySelector("[data-f=hfmax]"), tag = el.querySelector("[data-tag]");
      if(hf) hf.addEventListener("input", function(){ if(tag) tag.hidden = !(spec.est != null && hf.value.trim() === String(spec.est)); });
    },
    next: async function(){
      var r = parseNum(q("[data-f=rhr]").value), m = parseNum(q("[data-f=hfmax]").value);
      if(r !== null && (isNaN(r) || r < 30 || r > 120)){ msg(T("onb.prof.fehler.zahl", {lo: 30, hi: 120}), "warn"); return; }
      if(m !== null && (isNaN(m) || m < 120 || m > 230)){ msg(T("onb.prof.fehler.zahl", {lo: 120, hi: 230}), "warn"); return; }
      var pz = {}; if(r !== null) pz.ruhepuls = Math.round(r); if(m !== null) pz.hfmax = Math.round(m);
      S.vals.rhr = r !== null ? Math.round(r) : null; S.vals.hfmax = m !== null ? Math.round(m) : null;
      await saveProfil({pz: pz}); return nextSub();
    },
    skip: async function(){ S.vals.rhr = null; S.vals.hfmax = null; return nextSub(); }
  };

  async function saveProfil(patch){
    var has = Object.keys(patch).some(function(k){ return Object.keys(patch[k]).length; });
    if(!has) return;
    var r = await BL.config.save(patch);
    if(r && r.error) throw new Error(r.error);
  }
  function nextSub(){
    S.pi = S.subs.indexOf(S.card) + 1;
    if(S.pi < S.subs.length){ show(S.subs[S.pi], 1); return; }
    return finishProfil();
  }
  async function finishProfil(){
    var c = cfg(), p = c.profile || {}, z = c.pz || {};
    var f = {geburtsdatum: !!p.geburtsdatum, geschlecht: !!p.geschlecht, groesse: isNum(p.groesse_cm) && p.groesse_cm > 0, puls: isNum(z.ruhepuls)};
    var all = f.geburtsdatum && f.geschlecht && f.groesse && f.puls;
    await O.setStep("profil", all ? "erledigt" : "uebersprungen", {felder: f});
    await proceed("profil");
  }

  /* 3: „Was willst du nutzen?“ (Paket A, E8, A-1, A-8). Der Schritt-Schlüssel bleibt "fokus". In einer neuen Einrichtung (Quelle erststart, BL.firstRun) ist es die erste Karte nach
     Datenschutz und Sicherungs-Frage, nichts ist vorgewählt, "Weiter" braucht einen Datenbereich. Bei einem alten, halb eingerichteten Profil ist der aktuelle Stand vorgewählt. */
  var BER = ["training", "health", "skin", "coach"], BER_DAT = ["training", "health", "skin"];
  var BER_ICON = {training: "training", health: "koerper", skin: "pflege", coach: "coach"};
  var BER_HAKEN = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
  function berIcon(b){ try{ return BL.ui && BL.ui.icon ? BL.ui.icon(BER_ICON[b]) : ""; }catch(e){ return ""; } }
  function berNeu(){ return !!BL.firstRun && S.eff && S.eff.schritte.fokus.status === "offen"; }
  function berSel(){
    if(S.vals.ber) return S.vals.ber;
    var a = {training: false, health: false, skin: false, coach: false};
    if(!berNeu()) try{ a = BL.bereiche.aktiv(); }catch(e){}
    S.vals.ber = a; return a;
  }
  function berListe(a){
    var n = BER.filter(function(b){ return a[b]; }).map(function(b){ return BL.bereiche.name(b); });
    if(n.length < 2) return n.join("");
    return n.slice(0, -1).join(", ") + " " + T("onb.ber.und") + " " + n[n.length - 1];
  }
  function berOk(a){ return BER_DAT.some(function(b){ return a[b]; }); }
  /* Dock aus der Wahl (A-8): dock-fähige Module der gewählten Datenbereiche in der Reihenfolge von dockEligible, höchstens drei */
  function berDock(a){
    return BL.config.dockEligible.filter(function(k){ var b = BL.bereiche.vonModul(k); return b && b !== "coach" && a[b]; }).slice(0, 3);
  }
  function berSync(){
    var a = berSel(), ok = berOk(a);
    qa('[data-a="tog"]').forEach(function(b){ b.setAttribute("aria-pressed", a[b.getAttribute("data-b")] ? "true" : "false"); });
    var p = q(".btn.primary");
    if(p){ p.disabled = !ok; p.textContent = ok ? T("onb.ber.weiter", {liste: berListe(a)}) : T("onb.weiter"); }
    var n = q(".ob-note"); if(n) n.hidden = ok || !a.coach;
  }
  async function berSpeichern(a){
    var neu = berNeu();
    var r = await BL.bereiche.setzeAlle(a);
    if(!r.ok) throw new Error(T("onb.ber.min"));
    /* V-4: Sind alle vier Bereiche an, schreibt die Karte kein Dock; Dock und Voreinstellung bleiben wie vor der Karte (bei neuer Einrichtung: Standard) */
    var alle = BER.every(function(b){ return r.bereiche[b]; });
    if(neu && !alle){ var d = await BL.config.save({dock: berDock(r.bereiche)}); if(d && d.error) throw new Error(d.error); }
    await O.setStep("fokus", "erledigt");
    S.vals.ber = null;
    var nach = S.eff && S.eff.quelle === "erststart" ? null : "fokus";
    await proceed(nach);
    S.lock = true; setTimeout(function(){ S.lock = false; }, 1500);   /* 1,5 s keinen zweiten Tipp und kein Enter auf der nächsten Karte */
  }
  C.fokus = {step: "fokus",
    build: function(){
      var a = berSel(), art = BL.target === "artifact";
      var body = '<div class="ob-list ob-ber stag">' + BER.map(function(b, i){
        var sub = T(b === "coach" && art ? "onb.ber.beschr.coach.art" : "onb.ber.beschr." + b);
        return '<button type="button" class="ob-opt" data-a="tog" data-b="' + b + '" aria-pressed="' + (a[b] ? "true" : "false") + '" style="--i:' + i + '"><span class="ob-ic" aria-hidden="true">' + berIcon(b) + '</span><span class="ob-tx"><span class="ob-nm">' + esc(BL.bereiche.name(b)) + (BL.beta && BL.beta.bereich(b) ? BL.beta.html() : "") + "</span><small>" + esc(sub) + '</small></span><span class="ob-ck" aria-hidden="true">' + BER_HAKEN + "</span></button>";
      }).join("") + "</div>" +
        '<p class="ob-note" hidden>' + esc(T("onb.ber.min")) + "</p>" +
        '<p class="ob-note">' + esc(T("onb.ber.fuss")) + "</p>" +
        (BL.beta && BER.some(function(b){ return BL.beta.bereich(b); }) ? '<p class="ob-note" data-beta-legende>' + esc(BL.beta.legende()) + "</p>" : "");
      var ok = berOk(a);
      return {title: T("onb.ber.titel"), sub: T("onb.ber.sub"), body: body,
        primary: {label: ok ? T("onb.ber.weiter", {liste: berListe(a)}) : T("onb.weiter"), disabled: !ok}, skip: T("onb.ber.alle"), skipA: "alle"};
    },
    bind: function(){ berSync(); },
    tog: function(el){
      var b = el.getAttribute("data-b"), a = berSel(); a[b] = !a[b];
      berSync();
    },
    next: async function(){
      var a = berSel(); if(!berOk(a)){ msg(T("onb.ber.min"), "bad"); return; }
      await berSpeichern(Object.assign({}, a));
    },
    alle: async function(){ await berSpeichern({training: true, health: true, skin: true, coach: true}); }
  };

  /* 4 und 5: Training, Ernährung */
  function linkCard(step, o){
    var have = S.eff && S.eff.schritte[step].status === "erledigt" && S.dv && S.dv[step] === "erledigt";
    if(have) return {title: o.titel, body: '<div class="ob-done">' + iconCheck() + '<b>' + esc(o.da) + "</b></div>", primary: {label: T("onb.weiter")}, skip: T("onb.fertig.aendern"), skipA: "go"};
    return {title: o.titel, sub: o.sub, primary: {label: o.start, a: "go"}, skip: T("onb.tr.spaeter")};
  }
  C.training = {step: "training",
    build: function(){ return linkCard("training", {titel: T("onb.tr.titel"), sub: T("onb.tr.sub"), da: T("onb.tr.da"), start: T("onb.tr.start")}); },
    go: async function(){ await leave(); BL.nav.go("training", {sub: "wizard", onb: true}); },
    next: async function(){ await O.setStep("training", "erledigt"); await proceed("training"); },
    skip: async function(){ await O.setStep("training", "uebersprungen"); await proceed("training"); }
  };
  C.ernaehrung = {step: "ernaehrung",
    build: function(){ return linkCard("ernaehrung", {titel: T("onb.er.titel"), sub: T("onb.er.sub"), da: T("onb.er.da"), start: T("onb.er.start")}); },
    go: async function(){ await leave(); BL.nav.go("ernaehrungsprofil", {onb: true}); },
    next: async function(){ await O.setStep("ernaehrung", "erledigt"); await proceed("ernaehrung"); },
    skip: async function(){ await O.setStep("ernaehrung", "uebersprungen"); await proceed("ernaehrung"); }
  };

  /* 6: Extras */
  function exAns(){ var e = (S.doc && S.doc.schritte.extras) || {}; return {supplements: e.supplements || null, blut: e.blut || null}; }
  C.extras = {step: "extras",
    build: function(){
      var a = exAns();
      function row(key, title, goLabel){
        return '<div class="ob-q"><h3>' + esc(title) + '</h3><div class="ob-two">' +
          '<button type="button" class="ob-opt" data-a="exja" data-q="' + key + '" aria-pressed="' + (a[key] === "ja") + '">' + esc(goLabel) + "</button>" +
          '<button type="button" class="ob-opt" data-a="exnein" data-q="' + key + '" aria-pressed="' + (a[key] === "nein") + '">' + esc(T("onb.ex.nein")) + "</button></div></div>";
      }
      var body = row("supplements", T("onb.ex.supp"), T("onb.ex.ja")) + row("blut", T("onb.ex.blut"), T("onb.ex.ja")) + '<p class="ob-note">' + esc(T("onb.ex.hinweis")) + "</p>";
      return {title: T("onb.ex.titel"), body: body, primary: {label: T("onb.weiter"), disabled: !(a.supplements && a.blut)}, skip: T("onb.keine")};
    },
    exja: async function(el){
      var k = el.getAttribute("data-q"), p = {}; p[k] = "ja";
      await O.save({schritte: {extras: p}});
      await refresh(); await leave();
      if(k === "supplements") BL.nav.go("supplements"); else BL.nav.go("baselinecheck", {schritt: "blut"});
    },
    exnein: async function(el){
      var k = el.getAttribute("data-q"), p = {}; p[k] = "nein";
      await O.save({schritte: {extras: p}});
      await refresh(); rerender();
    },
    next: async function(){ var a = exAns(); await O.setStep("extras", "erledigt", {supplements: a.supplements, blut: a.blut}); await proceed("extras"); },
    skip: async function(){ await O.setStep("extras", "uebersprungen"); await proceed("extras"); }
  };

  /* 7: Fertig */
  async function finData(){
    var out = {plan: null, form: null, felder: 0};
    try{
      var d = await st(), p = await d.doc("config/plan").get();
      if(p.exists){
        var pl = p.data() || {}, nm = (pl.cycle && pl.cycle.name) || (pl.meta && pl.meta.name) || pl.goal || "";
        var tg = pl.meta && pl.meta.tage_pro_woche;
        out.plan = (nm ? nm : T("onb.tr.titel")) + (isNum(tg) ? " · " + T("onb.fertig.plan.tage", {n: tg}) : "");
      }
      var e = await d.doc("config/ernaehrungsprofil").get();
      if(e.exists){ var f = (e.data() || {}).form; out.form = f ? T("onb.fertig.form." + f) : T("onb.er.da"); if(out.form === "onb.fertig.form." + f) out.form = f; }
    }catch(e){}
    var c = cfg(), pr = c.profile || {}, z = c.pz || {};
    out.felder = [!!pr.geburtsdatum, !!pr.geschlecht, isNum(pr.groesse_cm) && pr.groesse_cm > 0, isNum(z.ruhepuls)].filter(Boolean).length;
    return out;
  }
  C.fertig = {
    build: function(){
      var f = S.fin || {plan: null, form: null, felder: 0}, e = S.eff ? S.eff.schritte : null, rows = [];
      function row(step, ok, text){ rows.push('<li><button type="button" data-a="edit" data-s="' + step + '"><span class="dot' + (ok ? "" : " off") + '"></span><span class="t">' + esc(text) + '</span><i class="chev" aria-hidden="true"></i></button></li>'); }
      if(e && e.health.status !== "nv"){ var hc = e.health.status === "erledigt"; row("health", hc, T(hc ? "onb.fertig.hc" : "onb.fertig.hc.nein")); }
      row("profil", f.felder > 0, T("onb.fertig.profil", {n: f.felder}));
      if(!e || e.training.status !== "nv") row("training", !!f.plan, f.plan ? T("onb.fertig.plan", {name: f.plan}) : T("onb.fertig.plan.nein"));
      row("ernaehrung", !!f.form, f.form ? T("onb.fertig.er", {form: f.form}) : T("onb.fertig.er.nein"));
      var head = '<div class="ob-ring">' + iconCheck() + "</div>";
      return {title: T("onb.fertig.titel"), sub: T("onb.fertig.sub"), head: head, body: '<ul class="ob-sum">' + rows.join("") + "</ul>",
        foot: btn(T("onb.fertig.go"), "go", "primary", ' aria-label="' + esc(T("onb.fertig.go.aria")) + '"'), last: true, back: false};
    },
    go: async function(){ await O.save({status: "fertig"}); await leave(); BL.nav.go("uebersicht"); },
    edit: async function(el){ await jumpTo(el.getAttribute("data-s")); }
  };

  /* ---------- Eingaben und Aktionen ---------- */
  function onClick(e){
    var a = e.target.closest && e.target.closest("[data-a]");
    if(!a || !S.el || !S.el.contains(a) || S.el.classList.contains("out")) return;
    var name = a.getAttribute("data-a");
    if(name === "pick"){ pick(a); return; }
    if(name === "back"){ goBack(); return; }
    var fn = C[S.card] && C[S.card][name];
    if(typeof fn !== "function") return;
    if(S.busy || S.lock) return;
    S.busy = true;
    msg("");
    Promise.resolve().then(function(){ return fn(a); }).catch(function(err){
      console.error("Einrichtung:", err);
      msg(T("onb.err.speichern", {grund: (err && err.message) || err}), "bad");
    }).then(function(){ S.busy = false; });
  }
  function pick(a){
    var g = a.getAttribute("data-g"), v = a.getAttribute("data-v");
    qa('[data-a="pick"][data-g="' + g + '"]').forEach(function(b){ b.setAttribute("aria-pressed", b === a ? "true" : "false"); });
    S.vals[g] = v;
    setPrimary(true);
  }
  function onKey(e){
    if(e.key !== "Enter" || e.isComposing) return;
    var t = e.target;
    if(t && t.closest && t.closest("button,a,summary,select,textarea")) return;
    var p = q(".btn.primary:not(:disabled)");
    if(p){ e.preventDefault(); p.click(); }
  }
  /* Wischen nach rechts = eine Karte zurück (60 px, nicht in Eingabefeldern und im Jahresrad) */
  var sw = null;
  function onDown(e){
    if(e.pointerType === "mouse" && e.button !== 0) return;
    if(e.target.closest && e.target.closest("input,select,textarea,.ob-wheelw")) { sw = null; return; }
    sw = {x: e.clientX, y: e.clientY};
  }
  function onUp(e){
    var s = sw; sw = null; if(!s) return;
    var dx = e.clientX - s.x, dy = e.clientY - s.y, ae = root() && root().activeElement;
    if(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    if(dx > 60 && Math.abs(dy) < dx * 0.6) goBack();
  }

  /* ---------- Verdrahten ---------- */
  var stage = $("obStage");
  stage.addEventListener("click", onClick);
  stage.addEventListener("keydown", onKey);
  stage.addEventListener("pointerdown", onDown);
  stage.addEventListener("pointerup", onUp);
  stage.addEventListener("pointercancel", function(){ sw = null; });
  $("obLater").textContent = T("onb.spaeter");
  $("obLater").addEventListener("click", later);

  BL.on("view", function(tok, opts){ if(tok === "einrichtung") enter(opts); else cancelAnimationFrame(S.raf); });
  BL.on("back", function(ev){
    if(!ev || ev.handled || BL.nav.current() !== "einrichtung") return;
    if(S.card === "priv") return;   /* Erststart vor dem Datenschutz-Bildschirm: nicht abfangen */
    ev.handled = true;
    if(!goBack()) later();
  });
  ["lang", "i18n:ready"].forEach(function(ev){ BL.on(ev, function(){ if(BL.nav.current() === "einrichtung" && S.card) rerender(); }); });
  /* aus den Health-Connect-Einstellungen zurück: erneut prüfen */
  BL.on("app:resume", async function(){
    if(BL.nav.current() !== "einrichtung" || S.card !== "health" || S.hc.state !== "denied") return;
    try{
      var s = await BL.health.status();
      if(s && s.verbunden){ await O.setStep("health", "erledigt"); await refresh(); read(); }
    }catch(e){}
  });
})();
