var PFX="";

/* Arzt-Report (Token „report“): Zeitraum, Abschnitte, Sprache und Fragen wählen, dann Vorschau, PDF oder HTML teilen.
   Kern: BL.report (src/core/86-report.js). Selbst erfasste Daten, keine ärztliche Bewertung; der Report beschreibt nur.
   Die KI formuliert auf Wunsch Fragen an den Arzt; sie bleiben editierbar und sind als „von der KI formuliert“ markiert. */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var esc = function(s){ return BL.ui.esc(s); };
  var RP = BL.report;
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function addMonths(s, n){ var p = s.split("-"), d = new Date(+p[0], +p[1] - 1 + n, +p[2], 12); return ymd(d); }
  function root(){ return BL.nav.root("rp"); }
  function fdate(s){ try{ return BL.i18n.date(s, "short"); }catch(e){ return s; } }
  function showStatus(t){ var s = $("status"); s.textContent = t || ""; s.classList.toggle("hidden", !t); }
  function msg(t, kind){ var m = $("rpMsg"); m.textContent = t || ""; m.className = "msg" + (kind ? " " + kind : ""); m.hidden = !t; }

  var PRESETS = ["3m", "6m", "12m", "blut", "frei"];
  var st = {preset: "6m", von: "", bis: ymd(), secs: RP.SECTIONS.slice(), stamm: false, lang: "", fragen: [], id: null, lastDraw: null, busy: false, list: []};

  /* ---------- Beschriftungen ---------- */
  function labels(){
    /* Im Reiter „Report“ der Blutwerte (Panel-Modus) genügt der kurze Hinweis; die Seite „report“ zeigt den vollen Text */
    var panel = false; try{ panel = BL.nav.currentPane() === "bw"; }catch(e){}
    $("rpHint").textContent = T(panel ? "bw.report.hinweis" : "report.ui.hinweis");
    $("rpZeitT").textContent = T("report.ui.zeitraum");
    $("rpVonL").textContent = T("report.ui.von");
    $("rpBisL").textContent = T("report.ui.bis");
    $("rpSecT").textContent = T("report.ui.abschnitte");
    $("rpStammT").textContent = T("report.ui.stamm");
    $("rpStammS").textContent = T("report.ui.stamm.s");
    $("rpLangL").textContent = T("report.ui.sprache");
    $("rpFrT").textContent = T("report.ui.fragen");
    $("rpFrS").textContent = T("report.ui.fragen.s");
    $("rpFrNeuL").textContent = T("report.ui.fragen.neu");
    $("rpFrNeu").placeholder = T("report.ui.fragen.neu");
    $("rpFrAdd").textContent = T("report.ui.fragen.add");
    $("rpKI").textContent = T("report.ui.ki");
    $("rpKIHint").textContent = T("report.ui.ki.s");
    $("rpPdf").textContent = T("report.ui.pdf");
    $("rpVorschau").textContent = T("report.ui.vorschau");
    $("rpHtml").textContent = T("report.ui.html");
    $("rpFhir").textContent = T("report.ui.fhir");
    if($("rpFrame")) $("rpFrame").title = T("report.ui.vorschau");
    $("rpListeT").textContent = T("report.ui.frueher");
    $("rpListeLeer").textContent = T("report.ui.frueher.leer");
    $("rpFhir").hidden = !(BL.fhir && BL.fhir.bundle);
  }

  /* ---------- Zeitraum ---------- */
  function applyPreset(p){
    st.preset = p;
    var heute = ymd();
    if(p === "3m" || p === "6m" || p === "12m"){ st.bis = heute; st.von = addMonths(heute, -(p === "3m" ? 3 : p === "6m" ? 6 : 12)); }
    else if(p === "blut" && st.lastDraw){ st.von = st.lastDraw; st.bis = heute; }
    renderZeit();
  }
  function renderZeit(){
    $("rpPresets").innerHTML = PRESETS.map(function(p){
      var dis = p === "blut" && !st.lastDraw;
      return '<button type="button" class="chip" data-preset="' + p + '" aria-pressed="' + (st.preset === p) + '"' + (dis ? " disabled" : "") + ">" + esc(T("report.ui.p." + p)) + "</button>";
    }).join("");
    $("rpVon").value = st.von; $("rpBis").value = st.bis; $("rpVon").max = $("rpBis").max = ymd();
  }
  $("rpPresets").addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-preset]"); if(b && !b.disabled) applyPreset(b.getAttribute("data-preset")); });
  function dateChanged(){
    var v = $("rpVon").value, b = $("rpBis").value;
    if(/^\d{4}-\d{2}-\d{2}$/.test(v)) st.von = v;
    if(/^\d{4}-\d{2}-\d{2}$/.test(b)) st.bis = b;
    st.preset = "frei"; renderZeit();
  }
  $("rpVon").addEventListener("change", dateChanged); $("rpBis").addEventListener("change", dateChanged);

  /* ---------- Abschnitte, Name, Sprache ---------- */
  function renderSecs(){
    $("rpSecs").innerHTML = RP.sichtbar().map(function(s){
      return '<button type="button" class="chip" data-sec="' + s + '" aria-pressed="' + (st.secs.indexOf(s) >= 0) + '">' + esc(T("report.sec." + s)) + "</button>";
    }).join("");
    $("rpStamm").checked = !!st.stamm;
  }
  $("rpSecs").addEventListener("click", function(e){
    var b = e.target.closest && e.target.closest("[data-sec]"); if(!b) return;
    var s = b.getAttribute("data-sec"), i = st.secs.indexOf(s);
    if(i >= 0) st.secs.splice(i, 1); else st.secs.push(s);
    renderSecs();
  });
  $("rpStamm").addEventListener("change", function(){
    st.stamm = $("rpStamm").checked;
    if(st.stamm && st.secs.indexOf("stammdaten") < 0){ st.secs.push("stammdaten"); renderSecs(); }
  });
  function renderLang(){
    var cur = st.lang || BL.i18n.lang();
    $("rpLang").innerHTML = BL.i18n.LANGS.map(function(l){ return '<option value="' + esc(l.code) + '"' + (l.code === cur ? " selected" : "") + ">" + esc(l.name) + "</option>"; }).join("");
    st.lang = cur;
  }
  $("rpLang").addEventListener("change", function(){ st.lang = $("rpLang").value; });

  /* ---------- Fragen ---------- */
  function renderFragen(){
    $("rpFragen").innerHTML = st.fragen.map(function(f, i){
      return '<li><div><label class="sr-only" for="rpF' + i + '">' + esc(T("report.ui.frage.n", {n: i + 1})) + '</label><textarea id="rpF' + i + '" class="input" rows="2" maxlength="300" data-fi="' + i + '">' + esc(f.text) + "</textarea>" +
        (f.von === "ki" ? '<span class="pill">' + esc(T("report.fragen.ki")) + "</span>" : "") + '</div><button type="button" class="btn ghost rp-x" data-fdel="' + i + '" aria-label="' + esc(T("report.ui.frage.weg")) + '">' + esc(T("report.ui.weg")) + "</button></li>";
    }).join("");
  }
  $("rpFragen").addEventListener("input", function(e){ var t = e.target; if(t && t.getAttribute && t.getAttribute("data-fi") != null){ var f = st.fragen[+t.getAttribute("data-fi")]; if(f) f.text = t.value; } });
  $("rpFragen").addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-fdel]"); if(b){ st.fragen.splice(+b.getAttribute("data-fdel"), 1); renderFragen(); } });
  function addFrage(){
    var v = $("rpFrNeu").value.trim(); if(!v) return;
    if(st.fragen.length >= 20){ msg(T("report.ui.fragen.max"), "warn"); return; }
    st.fragen.push({text: v, von: "nutzer"}); $("rpFrNeu").value = ""; renderFragen();
  }
  $("rpFrAdd").addEventListener("click", addFrage);
  $("rpFrNeu").addEventListener("keydown", function(e){ if(e.key === "Enter"){ e.preventDefault(); addFrage(); } });

  function secsOn(){ var v = RP.sichtbar(); return st.secs.filter(function(s){ return v.indexOf(s) >= 0; }); }   /* Paket A: Abschnitt Training nur mit Training */
  function secsForData(){ return secsOn().filter(function(s){ return s !== "fragen"; }); }
  $("rpKI").addEventListener("click", async function(){
    if(st.busy) return;
    msg("");
    busy(true, "rpKI", T("report.ui.ki.laeuft"));
    try{
      var data = await RP.collect({von: st.von, bis: st.bis, abschnitte: secsForData(), stammdaten: false, lang: st.lang});
      var q = await RP.fragenKI({data: data, lang: st.lang});
      if(!q.length){ msg(T("report.ui.ki.leer"), "warn"); return; }
      q.forEach(function(x){ if(st.fragen.length < 20 && !st.fragen.some(function(f){ return f.text === x; })) st.fragen.push({text: x, von: "ki"}); });
      if(st.secs.indexOf("fragen") < 0) st.secs.push("fragen");
      renderSecs(); renderFragen();
      msg(T("report.ui.ki.fertig", {n: q.length}), "ok");
    }catch(e){
      var code = e && e.code;
      msg(code === "no_provider" ? T("report.ui.ki.nicht") : code === "consent_required" ? T("report.ui.ki.einwilligung") : T("report.ui.ki.fehler", {m: String((e && e.message) || e).slice(0, 140)}), "bad");
    }finally{ busy(false, "rpKI", T("report.ui.ki")); }
  });

  /* ---------- Aktionen ---------- */
  function busy(on, btn, label){
    st.busy = on;
    ["rpPdf", "rpVorschau", "rpHtml", "rpFhir", "rpKI"].forEach(function(id){ $(id).disabled = on; });
    if(btn && label) $(btn).textContent = label;
  }
  function opts(){
    return {id: st.id, von: st.von, bis: st.bis, abschnitte: secsOn(), stammdaten: st.stamm, lang: st.lang, fragen: st.fragen.filter(function(f){ return f.text.trim(); })};
  }
  function check(){
    if(!st.von || !st.bis || st.von > st.bis){ msg(T("report.ui.err.zeitraum"), "bad"); return false; }
    if(!secsOn().length){ msg(T("report.ui.err.abschnitte"), "bad"); return false; }
    return true;
  }
  async function run(btn, label, fn){
    if(st.busy || !check()) return;
    msg(""); busy(true, btn, T("report.ui.laeuft"));
    try{ await fn(); }
    catch(e){ console.error("Report:", e); msg(T("report.ui.err.fehler", {m: String((e && e.message) || e).slice(0, 140)}), "bad"); }
    finally{ busy(false, btn, label); }
  }
  function viaText(r){
    if(r.canceled) return T("report.ui.abgebrochen");
    return r.via === "pdf" ? T("report.ui.via.pdf") : r.via === "print" ? T("report.ui.via.print") : T("report.ui.via.download");
  }
  $("rpPdf").addEventListener("click", function(){
    run("rpPdf", T("report.ui.pdf"), async function(){
      var res = await RP.create(opts()); st.id = res.id;
      var r = await RP.toPdf(res.html, RP.filename({bis: st.bis}, "pdf"));
      msg(viaText(r), r.canceled ? "" : "ok"); loadList();
    });
  });
  $("rpHtml").addEventListener("click", function(){
    run("rpHtml", T("report.ui.html"), async function(){
      var res = await RP.create(opts()); st.id = res.id;
      var r = await RP.share(res.html, {format: "html", bis: st.bis});
      msg(r.canceled ? T("report.ui.abgebrochen") : T("report.ui.via.download"), r.canceled ? "" : "ok"); loadList();
    });
  });
  $("rpVorschau").addEventListener("click", function(){
    run("rpVorschau", T("report.ui.vorschau"), async function(){
      var res = await RP.create(opts()); st.id = res.id;
      /* der Rahmen entsteht erst bei der ersten Vorschau (ein leerer Rahmen mit sandbox="" meldet beim Laden Konsolenfehler, wenn Werkzeuge Skripte einspeisen) */
      var fr = $("rpFrame");
      if(!fr){ fr = document.createElement("iframe"); fr.id = "rpFrame"; fr.className = "rp-frame"; fr.setAttribute("sandbox", ""); fr.title = T("report.ui.vorschau"); $("rpFrameBox").appendChild(fr); }
      fr.srcdoc = res.html; $("rpPrev").hidden = false;
      try{ $("rpPrev").scrollIntoView({block: "start", behavior: "smooth"}); }catch(e){}
      loadList();
    });
  });
  $("rpFhir").addEventListener("click", function(){
    run("rpFhir", T("report.ui.fhir"), async function(){
      var b = await BL.fhir.bundle({von: st.von, bis: st.bis, stammdaten: st.stamm});
      var r = await BL.files.saveText({filename: "baseline-fhir-" + ymd() + ".json", data: JSON.stringify(b, null, 2), mime: "application/fhir+json"});
      msg(r && r.canceled ? T("report.ui.abgebrochen") : T("report.ui.via.fhir"), r && r.canceled ? "" : "ok");
    });
  });

  /* ---------- frühere Reports ---------- */
  function renderList(){
    var l = st.list;
    $("rpListeLeer").hidden = l.length > 0; $("rpRows").hidden = !l.length;
    $("rpRows").innerHTML = l.slice(0, 20).map(function(m){
      var sub = [T("report.ui.erstellt", {datum: fdate(new Date(m.t || Date.now()).toISOString().slice(0, 10))}), T("report.ui.n.abschnitte", {n: (m.abschnitte || []).length}), BL.i18n.langName(m.sprache || "de")];
      if(m.status === "entwurf") sub.unshift(T("report.ui.entwurf"));
      return '<div class="row" data-rid="' + esc(m.id) + '"><span class="row-t"><b>' + esc(T("report.ui.zeile", {von: fdate(m.von), bis: fdate(m.bis)})) + "</b><small>" + esc(sub.join(" · ")) + "</small></span>" +
        '<span class="rp-act"><button type="button" class="btn ghost" data-redo="' + esc(m.id) + '">' + esc(T("report.ui.erneut")) + '</button><button type="button" class="btn ghost" data-del="' + esc(m.id) + '" aria-label="' + esc(T("report.ui.loeschen")) + '">' + esc(T("report.ui.weg")) + "</button></span></div>";
    }).join("");
  }
  async function loadList(){ try{ st.list = await RP.list(); }catch(e){ st.list = []; } renderList(); }
  function fillFrom(m, keepId){
    st.von = m.von; st.bis = m.bis; st.preset = "frei";
    st.secs = (m.abschnitte && m.abschnitte.length ? m.abschnitte : RP.SECTIONS).filter(function(s){ return RP.SECTIONS.indexOf(s) >= 0; });
    st.stamm = !!m.stammdaten; st.lang = m.sprache || BL.i18n.lang();
    st.fragen = (m.fragen || []).map(function(f){ return {text: f.text, von: f.von === "ki" ? "ki" : "nutzer"}; });
    st.id = keepId ? m.id : null;
    renderAll();
  }
  $("rpRows").addEventListener("click", async function(e){
    var redo = e.target.closest && e.target.closest("[data-redo]"), del = e.target.closest && e.target.closest("[data-del]");
    if(redo){ var m = st.list.filter(function(x){ return x.id === redo.getAttribute("data-redo"); })[0]; if(m){ fillFrom(m, false); msg(T("report.ui.geladen"), "ok"); try{ $("rpZeitT").scrollIntoView({block: "start", behavior: "smooth"}); }catch(x){} } }
    if(del){ await RP.remove(del.getAttribute("data-del")); loadList(); }
  });

  function renderAll(){ labels(); renderZeit(); renderSecs(); renderLang(); renderFragen(); renderList(); }

  /* ---------- Start ---------- */
  async function init(){
    try{
      var d = await BL.store("");
      if(d){
        var s = await d.collection("werte").get(), last = "";
        s.docs.forEach(function(x){ var dt = x.data().datum; if(typeof dt === "string" && dt > last) last = dt; });
        st.lastDraw = last || null;
      }
    }catch(e){}
    st.lang = BL.i18n.lang();
    applyPreset("6m");
    renderAll();
    loadList();
  }
  init();
  BL.on("report", function(){ loadList(); });
  /* Aufruf mit Optionen: {id} (Entwurf aus dem Coach), {von, bis, abschnitte} (z. B. aus Blutwerte) */
  BL.on("view", async function(tok, o){
    if(tok !== "report") return;
    labels(); msg("");
    if(o && o.id){
      var m = await RP.get(o.id);
      if(m){ fillFrom(m, true); if(m.status === "entwurf") msg(T("report.ui.entwurf.hinweis"), "ok"); }
    } else if(o && (o.von || o.bis || o.abschnitte)){
      if(o.von) st.von = o.von; if(o.bis) st.bis = o.bis; if(o.von || o.bis) st.preset = "frei";
      if(Array.isArray(o.abschnitte)) st.secs = o.abschnitte.filter(function(s){ return RP.SECTIONS.indexOf(s) >= 0; });
      renderAll();
    } else { renderAll(); }
    loadList();
  });
  BL.on("lang", function(){ renderAll(); });
  BL.on("bereiche:changed", function(){ renderSecs(); });
  /* Reiter „Report“ der Blutwerte gewählt (Panel-Modus): kurzer Hinweis, kein Neuzeichnen des Formulars */
  BL.on("panel", function(e){ if(e && e.pane === "bw" && e.panel === "report") labels(); });
})();
