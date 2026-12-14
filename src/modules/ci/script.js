var PFX="";

/* Check-in (Token „checkin“): Befinden (Skala 1 bis 5), Symptome, Notiz und Morgen-Check in einem Formular.
   Daten über BL.wellbeing (src/core/77-ext-log.js): befinden/{datum} und pz_morgen/{datum} (Format des Körper-Bereichs).
   Selbst erfasste Daten, keine ärztliche Bewertung: der Verlauf beschreibt nur Mittelwerte und Häufigkeiten. */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var esc = function(s){ return BL.ui.esc(s); };
  var W = BL.wellbeing;
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function root(){ return BL.nav.root("ci"); }
  function num(x, d){ return BL.i18n.num(x, {d: d}); }
  function norm(s){ return String(s == null ? "" : s).replace(/\s+/g, " ").trim().toLowerCase(); }
  function cssq(x){ try{ return CSS.escape(x); }catch(e){ return String(x).replace(/["\\]/g, "\\$&"); } }
  function slug(s){ return String(s).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, ""); }
  function showStatus(t){ var s = $("status"); s.textContent = t || ""; s.classList.toggle("hidden", !t); }
  function msg(t){ var m = $("ciMsg"); m.textContent = t || ""; m.hidden = !t; }

  var st = {datum: ymd(), cfg: null, werte: {}, symptome: [], notiz: "", morgen: {}, range: 14, all: [], dirty: false, seq: 0};

  /* ---------- Beschriftungen ---------- */
  function labels(){
    $("segCi").textContent = T("wb.seg.checkin");
    $("segVl").textContent = T("wb.seg.verlauf");
    $("ciNotizL").textContent = T("wb.notiz");
    $("ciMorgenT").textContent = T("wb.morgen.title");
    $("ciSave").textContent = T("wb.save");
    $("ciAnpassen").textContent = T("wb.anpassen");
    $("ciHint").textContent = T("wb.hinweis");
    $("vlNote").textContent = T("wb.verlauf.note");
  }

  /* ---------- Datum ---------- */
  function renderDatum(){
    var t = ymd(), y = addDays(t, -1), d = st.datum, other = d !== t && d !== y;
    $("ciDatum").innerHTML =
      '<button type="button" class="chip" data-d="' + t + '" aria-pressed="' + (d === t) + '">' + esc(T("wb.heute")) + "</button>" +
      '<button type="button" class="chip" data-d="' + y + '" aria-pressed="' + (d === y) + '">' + esc(T("wb.gestern")) + "</button>" +
      '<label class="sr-only" for="ciDate">' + esc(T("wb.datum")) + '</label><input id="ciDate" class="input" type="date" max="' + t + '" value="' + esc(d) + '"' + (other ? ' aria-current="date"' : "") + ">";
  }

  /* ---------- Formular ---------- */
  function activeDims(){ return st.cfg.dimensionen.filter(function(d){ return d.aktiv; }); }
  function scaleHtml(label, groupId, attr, val){
    var b = [1, 2, 3, 4, 5].map(function(n){ return '<button type="button" role="radio" class="ci-s" aria-checked="' + (val === n) + '" data-v="' + n + '">' + n + "</button>"; }).join("");
    return '<div class="ci-scale" role="radiogroup" aria-labelledby="' + groupId + '" ' + attr + ">" + b + "</div>";
  }
  function renderWerte(){
    var rows = activeDims().map(function(d){
      var id = "ciD-" + d.key;
      return '<div class="ci-dim"><div class="ci-dh"><b id="' + id + '">' + esc(W.dimLabel(d)) + "</b><small>" + esc(T(d.invers ? "wb.scale.inv" : "wb.scale.norm")) + "</small></div>" +
        scaleHtml(W.dimLabel(d), id, 'data-dim="' + esc(d.key) + '"', st.werte[d.key]) + "</div>";
    }).join("");
    $("ciWerte").innerHTML = '<h3 id="ciWerteT">' + esc(T("wb.werte.title")) + "</h3>" + rows;
  }
  function symIndex(tag){ return st.symptome.findIndex(function(s){ return norm(s.tag) === norm(tag); }); }
  function keepFocus(host, fn){
    var ae = root().activeElement, key = null;
    if(ae && host.contains(ae)) key = ae.getAttribute("data-fk");
    fn();
    if(key){ var el = host.querySelector('[data-fk="' + cssq(key) + '"]'); if(el) try{ el.focus({preventScroll: true}); }catch(e){} }
  }
  function renderSym(){
    keepFocus($("ciSym"), function(){
      var tags = st.cfg.tags.slice();
      st.symptome.forEach(function(s){ if(tags.map(norm).indexOf(norm(s.tag)) < 0) tags.push(s.tag); });
      var chips = tags.map(function(tag, i){
        return '<button type="button" class="chip" data-tag="' + esc(tag) + '" data-fk="tag' + i + '" aria-pressed="' + (symIndex(tag) >= 0) + '">' + esc(tag) + "</button>";
      }).join("");
      var sel = st.symptome.map(function(s, i){
        var segs = [1, 2, 3].map(function(n){ return '<button type="button" data-st="' + n + '" data-fk="st' + i + "_" + n + '" aria-pressed="' + (s.staerke === n) + '">' + esc(T("wb.staerke." + n)) + "</button>"; }).join("");
        return '<div class="ci-sy" data-sy="' + i + '"><div class="ci-syh"><b>' + esc(s.tag) + '</b><button type="button" class="btn ghost sm" data-syx data-fk="x' + i + '">' + esc(T("wb.sym.weg")) + "</button></div>" +
          '<div class="seg full" role="group" aria-label="' + esc(T("wb.sym.staerke", {tag: s.tag})) + '">' + segs + "</div>" +
          '<input class="input" data-sytext data-fk="t' + i + '" maxlength="200" autocomplete="off" placeholder="' + esc(T("wb.sym.detail")) + '" aria-label="' + esc(T("wb.sym.detailLabel", {tag: s.tag})) + '" value="' + esc(s.text || "") + '"></div>';
      }).join("");
      $("ciSym").innerHTML = '<h3 id="ciSymT">' + esc(T("wb.sym.title")) + "</h3>" + '<p class="small">' + esc(T("wb.sym.hint")) + '</p><div class="ci-tags">' + chips + "</div>" + sel +
        '<div class="ci-add"><input class="input" id="ciSymNeu" maxlength="40" autocomplete="off" placeholder="' + esc(T("wb.sym.eigen")) + '" aria-label="' + esc(T("wb.sym.eigen")) + '"><button type="button" class="btn ghost" data-symadd data-fk="add">' + esc(T("wb.sym.add")) + "</button></div>";
    });
  }
  var KSS = {1: 1, 3: 1, 5: 1, 7: 1, 9: 1};
  function renderMorgen(){
    var opts = '<option value="">–</option>' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function(n){ return '<option value="' + n + '"' + (st.morgen.kss === n ? " selected" : "") + ">" + esc(KSS[n] ? T("wb.kss." + n) : String(n)) + "</option>"; }).join("");
    $("ciMorgenB").innerHTML = '<p class="small">' + esc(T("wb.morgen.sub")) + '</p><div class="ci-mk">' +
      '<div class="field"><label for="ciKss">' + esc(T("wb.morgen.kss")) + '</label><select id="ciKss" class="input">' + opts + "</select></div>" +
      '<div class="ci-dim"><div class="ci-dh"><b id="ciMe">' + esc(T("wb.morgen.erholt")) + "</b><small>" + esc(T("wb.morgen.erholtHint")) + "</small></div>" + scaleHtml("", "ciMe", 'data-mk="erholt"', st.morgen.erholt) + "</div>" +
      '<div class="ci-dim"><div class="ci-dh"><b id="ciMq">' + esc(T("wb.morgen.qualitaet")) + "</b><small>" + esc(T("wb.morgen.qualitaetHint")) + "</small></div>" + scaleHtml("", "ciMq", 'data-mk="qualitaet"', st.morgen.qualitaet) + "</div></div>";
  }
  function renderForm(){
    renderDatum(); renderWerte(); renderSym(); renderMorgen();
    $("ciNotiz").value = st.notiz;
    var det = $("ciMorgen"), has = st.morgen.kss != null || st.morgen.erholt != null || st.morgen.qualitaet != null;
    det.open = has || (st.datum === ymd() && new Date().getHours() < 11);
  }

  /* ---------- Laden und Speichern ---------- */
  async function load(datum){
    var seq = ++st.seq;
    st.datum = datum || st.datum; msg(""); showStatus("");
    try{
      var r = await Promise.all([W.config(), W.get(st.datum)]);
      if(seq !== st.seq) return;
      st.cfg = r[0];
      var b = r[1].befinden || {}, m = r[1].morgen || {};
      st.werte = Object.assign({}, b.werte || {});
      st.symptome = (Array.isArray(b.symptome) ? b.symptome : []).map(function(s){ return Object.assign({}, s); });
      st.notiz = b.notiz || "";
      st.morgen = {kss: m.kss == null ? null : m.kss, erholt: m.erholt == null ? null : m.erholt, qualitaet: m.qualitaet == null ? null : m.qualitaet};
      st.dirty = false;
      renderForm();
    }catch(e){ showStatus(T("wb.err.laden")); }
  }
  async function save(){
    var btn = $("ciSave"); msg("");
    var werte = {};
    st.cfg.dimensionen.forEach(function(d){ werte[d.key] = st.werte[d.key] != null ? st.werte[d.key] : null; });
    var m = {};
    ["kss", "erholt", "qualitaet"].forEach(function(k){ if(st.morgen[k] != null) m[k] = st.morgen[k]; });
    var hasWert = Object.keys(werte).some(function(k){ return werte[k] != null; });
    st.notiz = $("ciNotiz").value;
    if(!hasWert && !st.symptome.length && !st.notiz.trim() && !Object.keys(m).length){ msg(T("wb.err.leer")); return; }
    btn.disabled = true;
    try{
      await W.put(st.datum, {werte: werte, symptome: st.symptome, notiz: st.notiz, morgen: Object.keys(m).length ? m : null, quelle: "app"});
      st.dirty = false;
      BL.ui.toast(T("wb.saved"), {kind: "ok"});
      await load(st.datum);
    }catch(e){ msg((e && e.message) || T("wb.err.speichern")); }
    btn.disabled = false;
  }

  /* ---------- Ereignisse im Formular ---------- */
  function setWert(key, v, group){
    if(st.werte[key] === v) delete st.werte[key]; else st.werte[key] = v;
    st.dirty = true;
    group.querySelectorAll(".ci-s").forEach(function(b){ b.setAttribute("aria-checked", String(+b.getAttribute("data-v") === st.werte[key])); });
  }
  function setMorgen(key, v, group){
    st.morgen[key] = st.morgen[key] === v ? null : v;
    st.dirty = true;
    group.querySelectorAll(".ci-s").forEach(function(b){ b.setAttribute("aria-checked", String(+b.getAttribute("data-v") === st.morgen[key])); });
    /* Schlafqualität füllt das Schlafgefühl vor, solange es leer ist */
    if(key === "qualitaet" && st.morgen.qualitaet != null && st.werte.schlafgefuehl == null && st.cfg.dimensionen.some(function(d){ return d.key === "schlafgefuehl" && d.aktiv; })){
      st.werte.schlafgefuehl = st.morgen.qualitaet; renderWerte();
    }
  }
  function addSym(tag){
    tag = String(tag || "").trim().slice(0, 40); if(!tag) return;
    if(symIndex(tag) < 0) st.symptome.push({tag: tag});
    st.dirty = true; renderSym();
  }
  $("ciDatum").addEventListener("click", function(e){
    var b = e.target.closest && e.target.closest("[data-d]"); if(b) load(b.getAttribute("data-d"));
  });
  $("ciDatum").addEventListener("change", function(e){
    if(e.target && e.target.id === "ciDate" && /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) && e.target.value <= ymd()) load(e.target.value);
  });
  $("ciWerte").addEventListener("click", function(e){
    var b = e.target.closest && e.target.closest(".ci-s"); if(!b) return;
    var g = b.closest("[data-dim]"); if(g) setWert(g.getAttribute("data-dim"), +b.getAttribute("data-v"), g);
  });
  $("ciMorgenB").addEventListener("click", function(e){
    var b = e.target.closest && e.target.closest(".ci-s"); if(!b) return;
    var g = b.closest("[data-mk]"); if(g) setMorgen(g.getAttribute("data-mk"), +b.getAttribute("data-v"), g);
  });
  $("ciMorgenB").addEventListener("change", function(e){
    if(e.target && e.target.id === "ciKss"){ st.morgen.kss = e.target.value === "" ? null : +e.target.value; st.dirty = true; }
  });
  $("ciSym").addEventListener("click", function(e){
    var t = e.target.closest && e.target.closest("[data-tag]");
    if(t){ var tag = t.getAttribute("data-tag"), i = symIndex(tag); if(i >= 0) st.symptome.splice(i, 1); else st.symptome.push({tag: tag}); st.dirty = true; renderSym(); return; }
    var s = e.target.closest && e.target.closest("[data-st]");
    if(s){ var row = s.closest("[data-sy]"), k = +row.getAttribute("data-sy"), n = +s.getAttribute("data-st"); if(st.symptome[k]){ if(st.symptome[k].staerke === n) delete st.symptome[k].staerke; else st.symptome[k].staerke = n; st.dirty = true; renderSym(); } return; }
    var x = e.target.closest && e.target.closest("[data-syx]");
    if(x){ var r2 = x.closest("[data-sy]"); st.symptome.splice(+r2.getAttribute("data-sy"), 1); st.dirty = true; renderSym(); return; }
    if(e.target.closest && e.target.closest("[data-symadd]")){ var inp = $("ciSymNeu"); addSym(inp.value); }
  });
  $("ciSym").addEventListener("input", function(e){
    var t = e.target; if(t && t.hasAttribute && t.hasAttribute("data-sytext")){ var k = +t.closest("[data-sy]").getAttribute("data-sy"); if(st.symptome[k]){ var v = t.value.trim(); if(v) st.symptome[k].text = v; else delete st.symptome[k].text; st.dirty = true; } }
  });
  $("ciSym").addEventListener("keydown", function(e){
    if(e.key === "Enter" && e.target && e.target.id === "ciSymNeu"){ e.preventDefault(); addSym(e.target.value); }
  });
  $("ciNotiz").addEventListener("input", function(){ st.dirty = true; });
  $("ciSave").addEventListener("click", save);
  $("ciAnpassen").addEventListener("click", openAnpassen);

  /* ---------- Check-in anpassen (Dimensionen und Symptom-Auswahl) ---------- */
  function openAnpassen(){
    var r = root(); if(!r) return;
    var uid = "ciA" + Date.now().toString(36);
    W.config().then(function(cfg){
      var rows = cfg.dimensionen.map(function(d){
        return '<label class="row ci-opt"><span class="row-t"><b>' + esc(W.dimLabel(d)) + "</b><small>" + esc(T(d.invers ? "wb.scale.inv" : "wb.scale.norm")) + '</small></span><input type="checkbox" class="switch" data-dim="' + esc(d.key) + '"' + (d.aktiv ? " checked" : "") + ' aria-label="' + esc(W.dimLabel(d)) + '"></label>';
      }).join("");
      var html = '<div class="ci-over"><p class="small">' + esc(T("wb.anp.sub")) + '</p><div class="rows">' + rows + "</div>" +
        '<div class="field"><label for="' + uid + 'N">' + esc(T("wb.anp.neu")) + '</label><input id="' + uid + 'N" class="input" maxlength="30" autocomplete="off" placeholder="' + esc(T("wb.anp.neuHint")) + '"></div>' +
        '<label style="display:flex;align-items:center;gap:12px;min-height:44px"><input type="checkbox" id="' + uid + 'I"><span>' + esc(T("wb.anp.inv")) + "</span></label>" +
        '<div class="field"><label for="' + uid + 'T">' + esc(T("wb.anp.tags")) + '</label><textarea id="' + uid + 'T" class="input" rows="6">' + esc(cfg.tags.join("\n")) + '</textarea><span class="small">' + esc(T("wb.anp.tagsHint")) + "</span></div>" +
        '<div class="msg warn" id="' + uid + 'M" role="alert" hidden></div>' +
        '<button class="btn primary wide" type="button" id="' + uid + 'S">' + esc(T("wb.anp.save")) + "</button>" +
        '<button class="btn ghost wide" type="button" id="' + uid + 'R">' + esc(T("wb.anp.reset")) + "</button></div>";
      BL.ui.sheet(r, {title: T("wb.anpassen"), html: html, bind: function(body, h){
        var q = function(s){ return body.querySelector("#" + uid + s); };
        q("S").addEventListener("click", async function(){
          var next = {dimensionen: cfg.dimensionen.map(function(d){
            var cb = body.querySelector('[data-dim="' + cssq(d.key) + '"]');
            return Object.assign({}, d, {aktiv: cb ? cb.checked : d.aktiv});
          }), tags: q("T").value.split("\n").map(function(s){ return s.trim(); }).filter(Boolean)};
          var nn = q("N").value.trim();
          if(nn){
            var key = slug(nn).slice(0, 40) || "eigen", n = 2, base = key;
            while(next.dimensionen.some(function(d){ return d.key === key; })) key = base + "_" + (n++);
            next.dimensionen.push({key: key, label: nn, aktiv: true, invers: q("I").checked, eigen: true});
          }
          if(!next.dimensionen.some(function(d){ return d.aktiv; })){ var m = q("M"); m.textContent = T("wb.anp.mind"); m.hidden = false; return; }
          try{ await W.saveConfig(next); h.close(); BL.ui.toast(T("wb.anp.saved"), {kind: "ok"}); await load(st.datum); renderVerlauf(); }
          catch(e){ var m2 = q("M"); m2.textContent = T("wb.err.speichern"); m2.hidden = false; }
        });
        q("R").addEventListener("click", async function(){
          var next = {dimensionen: cfg.dimensionen.map(function(d){ return Object.assign({}, d, {aktiv: true}); }), tags: []};
          try{ await W.saveConfig(next); h.close(); BL.ui.toast(T("wb.anp.saved"), {kind: "ok"}); await load(st.datum); renderVerlauf(); }
          catch(e){ var m3 = q("M"); m3.textContent = T("wb.err.speichern"); m3.hidden = false; }
        });
      }});
    });
  }
  try{ BL.ui.setAction(root(), {icon: "einstellungen", label: T("wb.anpassen"), onTap: openAnpassen}); }catch(e){ console.warn("ci: App-Bar", e); }

  /* ---------- Verlauf ---------- */
  function renderRange(){
    $("vlRange").innerHTML = [14, 30].map(function(n){ return '<button type="button" class="chip" data-range="' + n + '" aria-pressed="' + (st.range === n) + '">' + esc(T("wb.range", {n: n})) + "</button>"; }).join("");
  }
  function renderVerlauf(){
    renderRange();
    if(!st.cfg) return;
    var today = ymd(), from = addDays(today, -(st.range - 1)), dims = activeDims();
    var inRange = st.all.filter(function(x){ return x.datum >= from && x.datum <= today; });
    var leer = $("vlLeer"), any = st.all.length > 0;
    leer.hidden = any;
    if(!any){ leer.innerHTML = "<span>" + esc(T("wb.verlauf.leer")) + '</span><button type="button" class="btn sm ghost" data-golog>' + esc(T("wb.verlauf.zumCheckin")) + "</button>"; }
    ["vlMittel", "vlSpark", "vlSym", "vlTage"].forEach(function(id){ $(id).hidden = !any; });
    try{ BL.ui.setContext(root(), any ? T("wb.ctx", {n: st.all.filter(function(x){ return x.datum >= addDays(today, -6) && x.datum <= today; }).length}) : ""); }catch(e){}
    if(!any) return;
    /* Mittelwerte: letzte 7 Tage gegen die 7 Tage davor */
    var m1 = W.means(st.all, addDays(today, -6), today), m0 = W.means(st.all, addDays(today, -13), addDays(today, -7));
    var rows = dims.filter(function(d){ return m1[d.key] || m0[d.key]; }).map(function(d){
      var a = m1[d.key], b = m0[d.key], delta = a && b ? Math.round((a.mittel - b.mittel) * 10) / 10 : null;
      return "<tr><td>" + esc(W.dimLabel(d)) + "</td><td>" + (a ? num(a.mittel, 1) + " <small>(" + a.n + ")</small>" : "–") + "</td><td>" + (b ? num(b.mittel, 1) + " <small>(" + b.n + ")</small>" : "–") + "</td><td>" +
        (delta == null ? "–" : (delta > 0 ? "+" : delta < 0 ? "−" : "±") + num(Math.abs(delta), 1)) + "</td></tr>";
    }).join("");
    $("vlMittel").innerHTML = '<h3>' + esc(T("wb.verlauf.mittel")) + '</h3><table class="vl-tab"><caption class="sr-only">' + esc(T("wb.verlauf.mittel")) + "</caption><thead><tr><th scope=\"col\">" + esc(T("wb.verlauf.dim")) + '</th><th scope="col">' + esc(T("wb.verlauf.d7")) + '</th><th scope="col">' + esc(T("wb.verlauf.dvor")) + '</th><th scope="col">' + esc(T("wb.verlauf.delta")) + "</th></tr></thead><tbody>" + rows + "</tbody></table>";
    /* Verläufe: je Dimension eine Reihe aus Balken, ein Balken je Tag */
    var days = []; for(var i = st.range - 1; i >= 0; i--) days.push(addDays(today, -i));
    var byDay = {}; st.all.forEach(function(x){ byDay[x.datum] = x; });
    var sp = dims.map(function(d){
      var bars = days.map(function(dt){
        var v = byDay[dt] && byDay[dt].werte ? byDay[dt].werte[d.key] : null;
        return typeof v === "number" ? '<i style="height:' + Math.round(v / 5 * 100) + '%" title="' + esc(BL.i18n.date(dt, "dm") + ": " + v) + '"></i>' : '<i class="n" title="' + esc(BL.i18n.date(dt, "dm")) + '"></i>';
      }).join("");
      var vals = inRange.map(function(x){ return x.werte && x.werte[d.key]; }).filter(function(v){ return typeof v === "number"; });
      return '<div class="vl-row"><span class="vl-l">' + esc(W.dimLabel(d)) + '</span><span class="vl-bars" role="img" aria-label="' + esc(T("wb.verlauf.reihe", {dim: W.dimLabel(d), n: vals.length, tage: st.range})) + '">' + bars + "</span></div>";
    }).join("");
    $("vlSpark").innerHTML = "<h3>" + esc(T("wb.verlauf.reihen", {n: st.range})) + "</h3>" + sp + '<p class="small">' + esc(T("wb.verlauf.balken")) + "</p>";
    /* Symptome: Häufigkeit in den gewählten Tagen */
    var cnt = {};
    inRange.forEach(function(x){ (x.symptome || []).forEach(function(s){ var k = norm(s.tag), c = cnt[k] = cnt[k] || {tag: s.tag, n: 0, st: []}; c.n++; if(typeof s.staerke === "number") c.st.push(s.staerke); }); });
    var sy = Object.keys(cnt).map(function(k){ return cnt[k]; }).sort(function(a, b){ return b.n - a.n || a.tag.localeCompare(b.tag); });
    $("vlSym").innerHTML = "<h3>" + esc(T("wb.verlauf.sym", {n: st.range})) + "</h3>" + (sy.length ? sy.map(function(c){
      var mean = c.st.length ? c.st.reduce(function(a, v){ return a + v; }, 0) / c.st.length : null;
      return '<div class="vl-sym"><b>' + esc(c.tag) + "</b><span>" + esc(T("wb.verlauf.symTage", {n: c.n}) + (mean != null ? " · " + T("wb.verlauf.symStaerke", {m: num(mean, 1)}) : "")) + "</span></div>";
    }).join("") : '<p class="small">' + esc(T("wb.verlauf.keineSym")) + "</p>");
    /* Einträge */
    var list = st.all.slice(0, 30).map(function(x){
      var w = x.werte || {}, parts = dims.filter(function(d){ return typeof w[d.key] === "number"; }).slice(0, 3).map(function(d){ return W.dimLabel(d) + " " + w[d.key]; });
      var sub = parts.join(" · ") + ((x.symptome || []).length ? (parts.length ? " · " : "") + T("wb.verlauf.nSym", {n: x.symptome.length}) : "");
      return '<button type="button" class="row" data-open="' + esc(x.datum) + '"><span class="row-t"><b>' + esc(BL.i18n.date(x.datum, "weekday") + ", " + BL.i18n.date(x.datum, "short")) + "</b><small>" + esc(sub || T("wb.verlauf.nurNotiz")) + '</small></span><i class="chev" aria-hidden="true"></i></button>';
    }).join("");
    $("vlTage").innerHTML = '<h3 class="sec-t">' + esc(T("wb.verlauf.eintraege")) + '</h3><div class="rows">' + list + "</div>";
  }
  $("vlRange").addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-range]"); if(b){ st.range = +b.getAttribute("data-range"); renderVerlauf(); } });
  $("vlLeer").addEventListener("click", function(e){ if(e.target.closest && e.target.closest("[data-golog]")) goPanel("checkin"); });
  $("vlTage").addEventListener("click", function(e){
    var b = e.target.closest && e.target.closest("[data-open]"); if(!b) return;
    goPanel("checkin"); load(b.getAttribute("data-open"));
  });
  function goPanel(name){ try{ BL.ui.panels(root(), "ci").select(name); }catch(e){} }

  /* ---------- Start ---------- */
  labels();
  load(ymd()).then(function(){ renderVerlauf(); });
  W.watch(function(list){
    st.all = list.filter(function(x){ return x && x.datum; }).sort(function(a, b){ return a.datum < b.datum ? 1 : -1; });
    renderVerlauf();
  });
  BL.on("view", function(tok, opts){
    if(tok !== "checkin") return;
    labels();
    load(opts && opts.datum && /^\d{4}-\d{2}-\d{2}$/.test(opts.datum) ? opts.datum : ymd()).then(function(){
      renderVerlauf();
      if(opts && opts.anpassen) openAnpassen();   /* Einstellungen → Erinnerungen & Check-in → „Check-in anpassen“ */
    });
  });
  BL.on("config", function(){ W.config().then(function(c){ st.cfg = c; renderForm(); renderVerlauf(); }); });
})();
