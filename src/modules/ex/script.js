var PFX="";

/* Experimente und Zusammenhänge (Token „experimente“): N-of-1-Selbstversuche mit Baseline und Interventionszeitraum, dazu ein Zusammenhangs-Explorer.
   Kern: BL.experiments und BL.stats (src/core/88-stats.js). Alles beschreibend: Unterschiede zwischen zwei Zeiträumen und Rangkorrelationen sind kein Beleg
   für Ursache und Wirkung. Zu wenig Daten (weniger als 7 Werte je Zeitraum, bei Pflege-Zählungen weniger als 2) wird als solche benannt, nie als Ergebnis gezeigt. */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var esc = function(s){ return BL.ui.esc(s); };
  var EX = BL.experiments, ST = BL.stats;
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function root(){ return BL.nav.root("ex"); }
  function fdate(s){ try{ return BL.i18n.date(s, "short"); }catch(e){ return s; } }
  function num(x, d){ try{ return BL.i18n.num(x, {d: d == null ? 1 : d}); }catch(e){ return String(Math.round(x * 100) / 100); } }
  function signed(x, d){ return (x > 0 ? "+" : "") + num(x, d); }
  function showStatus(t){ var s = $("status"); s.textContent = t || ""; s.classList.toggle("hidden", !t); }

  var st = {tab: "e", list: [], cat: [], lag: 0, tage: 60, vgl: {}, openId: null, sheet: null};

  /* ---------- Beschriftungen und Segmente ---------- */
  function labels(){
    $("exTabE").textContent = T("exp.ui.tab.e");
    $("exTabZ").textContent = T("exp.ui.tab.z");
    $("exHint").textContent = T(st.tab === "e" ? "exp.ui.hinweis.e" : "exp.ui.hinweis.z");
    $("exNeu").textContent = T("exp.ui.neu");
    $("exLeer").textContent = T("exp.ui.leer");
    $("exZT").textContent = T("exp.ui.z.titel");
    $("exXL").textContent = T("exp.ui.z.x");
    $("exYL").textContent = T("exp.ui.z.y");
    $("exLagL").textContent = T("exp.ui.z.lag");
    $("exTageL").textContent = T("exp.ui.z.tage");
    $("exVgl").textContent = T("exp.ui.z.vgl");
  }
  function setTab(t){
    st.tab = t;
    $("exTabE").setAttribute("aria-pressed", String(t === "e")); $("exTabZ").setAttribute("aria-pressed", String(t === "z"));
    $("exSecE").hidden = t !== "e"; $("exSecZ").hidden = t !== "z";
    $("exHint").textContent = T(t === "e" ? "exp.ui.hinweis.e" : "exp.ui.hinweis.z");
    if(t === "z") renderExplorer();
  }
  $("exTabE").addEventListener("click", function(){ setTab("e"); });
  $("exTabZ").addEventListener("click", function(){ setTab("z"); });

  /* ---------- Liste ---------- */
  function statusText(s){ return T("exp.status." + s); }
  function rowSub(x){
    var s = EX.status(x), bits = [statusText(s)];
    bits.push(x.ende ? T("exp.ui.zeitraum", {von: fdate(x.start), bis: fdate(x.ende)}) : T("exp.ui.seit", {von: fdate(x.start)}));
    bits.push(T("exp.ui.n.ziele", {n: (x.zielgroessen || []).length}));
    return bits.join(" · ");
  }
  function renderList(){
    var l = st.list;
    $("exLeer").hidden = l.length > 0; $("exRows").hidden = !l.length;
    $("exRows").innerHTML = l.map(function(x){
      var s = EX.status(x);
      return '<button type="button" class="row" data-id="' + esc(x.id) + '"><span class="row-t"><b>' + esc(x.titel) + "</b><small>" + esc(rowSub(x)) + '</small></span><span class="pill ' + (s === "laeuft" ? "ok" : s === "geplant" ? "open" : "") + '">' + esc(statusText(s)) + '</span><i class="chev" aria-hidden="true"></i></button>';
    }).join("");
  }
  $("exRows").addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-id]"); if(b) openDetail(b.getAttribute("data-id")); });
  async function loadList(){
    try{ st.list = await EX.list(); }catch(e){ st.list = []; }
    renderList();
  }
  async function loadCat(){ try{ st.cat = await ST.catalog(); }catch(e){ st.cat = []; } }

  /* ---------- Anlegen und Ändern ---------- */
  function catGroups(){
    var order = [["hc_tage", "exp.g.koerper"], ["hc_schlaf", "exp.g.schlaf"], ["pz_erholung", "exp.g.erholung"], ["pz_tage", "exp.g.erholung"], ["hc_blutdruck", "exp.g.koerper"], ["ernaehrung_log", "exp.g.ernaehrung"], ["sessions", "exp.g.training"], ["hc_glukose", "exp.g.glukose"], ["befinden", "exp.g.befinden"], ["pf_werte", "exp.g.haut"]];
    var g = [], idx = {};
    order.forEach(function(o){
      var k = o[1]; if(idx[k] == null){ idx[k] = g.length; g.push({k: k, items: []}); }
      st.cat.filter(function(c){ return c.quelle === o[0] && ST.quelleAn(c.quelle); }).forEach(function(c){ g[idx[k]].items.push(c); });
    });
    return g.filter(function(x){ return x.items.length; });
  }
  function openForm(doc){
    var sel = {}; // id -> richtung
    ((doc && doc.zielgroessen) || []).forEach(function(z){ sel[z.quelle + ":" + z.key] = z.richtung || "egal"; });
    var html = '<div class="ex-form">' +
      '<div class="field"><label for="exfT">' + esc(T("exp.ui.f.titel")) + '</label><input id="exfT" class="input" type="text" maxlength="80" autocomplete="off" value="' + esc(doc ? doc.titel : "") + '"></div>' +
      '<div class="field"><label for="exfI">' + esc(T("exp.ui.f.intervention")) + '</label><textarea id="exfI" class="input" rows="2" maxlength="400">' + esc(doc ? doc.intervention : "") + '</textarea></div>' +
      '<div class="field"><label for="exfH">' + esc(T("exp.ui.f.hypothese")) + '</label><textarea id="exfH" class="input" rows="2" maxlength="400">' + esc(doc ? doc.hypothese : "") + '</textarea></div>' +
      '<div class="ex-dates"><div class="field"><label for="exfS">' + esc(T("exp.ui.f.start")) + '</label><input id="exfS" class="input" type="date" value="' + esc(doc ? doc.start : ymd()) + '"></div>' +
      '<div class="field"><label for="exfE">' + esc(T("exp.ui.f.ende")) + '</label><input id="exfE" class="input" type="date" value="' + esc((doc && doc.ende) || "") + '"></div></div>' +
      '<div class="field"><label for="exfB">' + esc(T("exp.ui.f.baseline")) + '</label><input id="exfB" class="input" type="number" inputmode="numeric" min="3" max="90" step="1" value="' + esc(doc ? doc.baseline_tage : 14) + '"></div>' +
      '<div><span class="lbl" id="exfZL">' + esc(T("exp.ui.f.ziele")) + '</span><p class="note">' + esc(T("exp.ui.f.ziele.s")) + '</p><div id="exfZ"></div></div>' +
      '<div class="msg warn" id="exfM" role="alert" hidden></div>' +
      '<button class="btn primary wide" type="button" id="exfSave">' + esc(T("exp.ui.speichern")) + "</button></div>";
    var h = BL.ui.sheet(root(), {title: T(doc ? "exp.ui.f.bearbeiten" : "exp.ui.neu"), html: html, bind: function(body){
      var q = function(id){ return body.querySelector("#" + id); };
      function draw(){
        q("exfZ").innerHTML = catGroups().map(function(g){
          return '<div class="ex-grp">' + esc(T(g.k)) + '</div><div class="ex-chips">' + g.items.map(function(c){
            return '<button type="button" class="chip" data-z="' + esc(c.id) + '" aria-pressed="' + (sel[c.id] != null) + '">' + esc(c.label) + "</button>";
          }).join("") + "</div>";
        }).join("") + '<div class="ex-ziele" id="exfR">' + Object.keys(sel).map(function(id){
          var c = st.cat.filter(function(x){ return x.id === id; })[0]; if(!c) return "";
          return '<div class="ex-ziel"><span>' + esc(c.label) + '</span><select class="input" data-r="' + esc(id) + '" aria-label="' + esc(T("exp.ui.f.richtung") + ": " + c.label) + '">' +
            ["egal", "hoch", "runter"].map(function(r){ return '<option value="' + r + '"' + (sel[id] === r ? " selected" : "") + ">" + esc(T("exp.ui.r." + r)) + "</option>"; }).join("") + "</select></div>";
        }).join("") + "</div>";
      }
      draw();
      body.addEventListener("click", function(e){
        var b = e.target.closest && e.target.closest("[data-z]"); if(!b) return;
        var id = b.getAttribute("data-z");
        if(sel[id] != null) delete sel[id]; else if(Object.keys(sel).length < 8) sel[id] = "egal";
        draw();
      });
      body.addEventListener("change", function(e){ var s = e.target; if(s && s.getAttribute && s.getAttribute("data-r")) sel[s.getAttribute("data-r")] = s.value; });
      q("exfSave").addEventListener("click", async function(){
        var m = q("exfM"); m.hidden = true;
        var inp = {id: doc && doc.id, titel: q("exfT").value, intervention: q("exfI").value, hypothese: q("exfH").value, start: q("exfS").value, ende: q("exfE").value || null,
          baseline_tage: q("exfB").value, zielgroessen: Object.keys(sel).map(function(id){ var c = st.cat.filter(function(x){ return x.id === id; })[0]; return {quelle: c.quelle, key: c.key, label: c.label, richtung: sel[id]}; })};
        try{
          var saved = await EX.save(inp);
          h.close(); await loadList();
          if(!doc) openDetail(saved.id);
          else if(st.openId === saved.id) openDetail(saved.id);
        }catch(err){ m.textContent = String((err && err.message) || err); m.hidden = false; try{ m.scrollIntoView({block: "nearest"}); }catch(x){} }
      });
    }});
    return h;
  }
  $("exNeu").addEventListener("click", function(){ openForm(null); });

  /* ---------- Detail ---------- */
  function chartSvg(r, w){
    var pts = (r.reihe || []).filter(function(p){ return typeof p[1] === "number"; });
    if(!pts.length) return "";
    var W = 320, H = 120, L = 6, R = 6, Tp = 8, B = 18;
    var d0 = w.baseline[0], span = Math.max(1, dayDiff(d0, w.intervention[1] >= w.intervention[0] ? w.intervention[1] : w.baseline[1]));
    var vs = pts.map(function(p){ return p[1]; }), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    if(lo === hi){ lo -= 1; hi += 1; }
    var pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
    var X = function(d){ return L + (W - L - R) * dayDiff(d0, d) / span; }, Y = function(v){ return Tp + (H - Tp - B) * (1 - (v - lo) / (hi - lo)); };
    var sepX = X(w.intervention[0]), out = '<svg class="ex-ch" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(T("exp.ui.chart", {t: r.label})) + '">';
    out += '<line class="ax" x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '"/>';
    out += '<line class="sep" x1="' + sepX.toFixed(1) + '" y1="' + Tp + '" x2="' + sepX.toFixed(1) + '" y2="' + (H - B) + '"/>';
    function mline(cls, a, b, m){ if(m == null) return ""; return '<line class="' + cls + '" x1="' + X(a).toFixed(1) + '" y1="' + Y(m).toFixed(1) + '" x2="' + X(b).toFixed(1) + '" y2="' + Y(m).toFixed(1) + '"/>'; }
    out += mline("mb", w.baseline[0], w.baseline[1], r.mittel_vor) + mline("mi", w.intervention[0], w.intervention[1] >= w.intervention[0] ? w.intervention[1] : w.intervention[0], r.mittel_nach);
    pts.forEach(function(p){ out += '<circle class="' + (p[2] === "baseline" ? "pb" : "pi") + '" cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="2.6"/>'; });
    out += '<text x="' + L + '" y="' + (H - 4) + '">' + esc(fdate(w.baseline[0])) + '</text><text x="' + (W - R) + '" y="' + (H - 4) + '" text-anchor="end">' + esc(fdate(w.intervention[1] >= w.intervention[0] ? w.intervention[1] : w.baseline[1])) + "</text></svg>";
    return out;
  }
  function dayDiff(a, b){ var pa = a.split("-"), pb = b.split("-"); return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 86400000); }
  function resultHtml(r, w){
    var dec = r.dec == null ? 1 : r.dec, unit = r.einheit ? " " + r.einheit : "", n = r.n_vor + "/" + r.n_nach;
    var head = '<div class="ex-res" data-ziel="' + esc(r.quelle + ":" + r.key) + '"><b>' + esc(r.label) + "</b>";
    if(r.hinweis === "keine_daten") return head + '<p class="small">' + esc(T("exp.ui.keine.daten")) + "</p></div>";
    if(r.hinweis === "zu_wenig") return head + chartSvg(r, w) + '<p class="msg warn ex-zw">' + esc(r.quelle === "pf_werte" ? T("exp.ui.zu.wenig.werte", {n: n, min: r.min_n || 2}) : T("exp.ui.zu.wenig", {n: n, min: 7})) + "</p></div>";
    var pf = r.quelle === "pf_werte";
    /* Pflege-Zählungen: Mittel und Differenz mit einer Nachkommastelle, wenn nicht ganzzahlig (Differenz aus den ungerundeten Werten) */
    var ad = function(x){ return x == null ? 0 : (Math.round(x * 10) / 10 === Math.round(x) ? 0 : 1); };
    var dd = pf ? ad(r.differenz) : dec, da = pf ? ad(r.mittel_vor) : dec, db = pf ? ad(r.mittel_nach) : dec;
    var d = signed(r.differenz, dd) + unit;
    var line = r.ki95 ? T(pf ? "exp.ui.erg.werte" : "exp.ui.erg", {label: r.label, diff: d, lo: signed(r.ki95[0], pf ? 1 : dec), hi: signed(r.ki95[1], pf ? 1 : dec), n: n}) : T("exp.ui.erg.werte.kurz", {label: r.label, diff: d, n: n});
    var mit = r.g == null ? T("exp.ui.mittel.kurz", {a: num(r.mittel_vor, da), b: num(r.mittel_nach, db), u: r.einheit ? " " + r.einheit : ""}) : T("exp.ui.mittel", {a: num(r.mittel_vor, da), b: num(r.mittel_nach, db), u: r.einheit || "", g: num(r.g, 2)});
    return head + chartSvg(r, w) + '<p class="ex-line">' + esc(line) + "</p>" + '<p class="small">' + esc(mit.replace(/ \./g, ".")) + "</p></div>";
  }
  async function openDetail(id){
    var doc = await EX.get(id); if(!doc) return;
    st.openId = id;
    if(st.sheet && !st.sheet.closed) st.sheet.close();
    var h = BL.ui.sheet(root(), {title: doc.titel, html: '<div class="ex-det" id="exd"></div>', onClose: function(){ if(st.openId === id) st.openId = null; }});
    st.sheet = h;
    await renderDetail(h, id);
  }
  async function renderDetail(h, id){
    var doc = await EX.get(id), box = h.body.querySelector("#exd");
    if(!doc || !box){ h.close(); return; }
    var s = EX.status(doc), ev = null, fehler = "";
    try{ ev = await EX.evaluate(doc, {reihen: true}); }catch(e){ fehler = String((e && e.message) || e); }
    var w = ev && ev.fenster;
    var html = '<div class="ex-meta"><span class="pill ' + (s === "laeuft" ? "ok" : "") + '">' + esc(statusText(s)) + "</span><span class=\"small\">" +
      esc(doc.ende ? T("exp.ui.zeitraum", {von: fdate(doc.start), bis: fdate(doc.ende)}) : T("exp.ui.seit", {von: fdate(doc.start)})) + "</span></div>";
    if(doc.intervention) html += "<p><b>" + esc(T("exp.ui.f.intervention")) + ":</b> " + esc(doc.intervention) + "</p>";
    if(doc.hypothese) html += "<p><b>" + esc(T("exp.ui.f.hypothese")) + ":</b> " + esc(doc.hypothese) + "</p>";
    if(w) html += '<p class="small">' + esc(T("exp.ui.fenster", {b: doc.baseline_tage, nb: ev.n_baseline, ni: ev.n_intervention})) + "</p>";
    if(ev && s === "geplant") html += '<p class="msg">' + esc(T("exp.ui.noch.nicht")) + "</p>";
    html += '<div class="ex-legend"><span><i style="background:var(--g1)"></i>' + esc(T("exp.ui.l.baseline")) + '</span><span><i style="background:var(--accent)"></i>' + esc(T("exp.ui.l.intervention")) + "</span></div>";
    if(fehler) html += '<p class="msg bad">' + esc(fehler) + "</p>";
    else if(ev) html += ev.ergebnisse.map(function(r){ return resultHtml(r, w); }).join("");
    if(ev && ev.stoer_tage) html += '<p class="small">' + esc(T("exp.ui.stoer.tage", {n: ev.stoer_tage})) + "</p>";
    html += '<p class="note">' + esc(T("exp.ui.keine.ursache")) + "</p>";
    /* Störfaktoren */
    html += '<h3>' + esc(T("exp.ui.stoer")) + '</h3><p class="note">' + esc(T("exp.ui.stoer.s")) + '</p><ul class="ex-sf" id="exSf">' +
      (doc.stoerfaktoren || []).map(function(x, i){
        return "<li><span>" + esc(fdate(x.datum)) + " · " + esc(T("exp.art." + x.art)) + (x.notiz ? " · " + esc(x.notiz) : "") + '</span><button type="button" class="btn ghost" data-sfdel="' + i + '" aria-label="' + esc(T("exp.ui.stoer.weg")) + '">' + esc(T("exp.ui.weg")) + "</button></li>";
      }).join("") + "</ul>" +
      '<div class="ex-dates"><div class="field"><label for="exsD">' + esc(T("exp.ui.stoer.datum")) + '</label><input id="exsD" class="input" type="date" value="' + esc(ymd()) + '"></div>' +
      '<div class="field"><label for="exsA">' + esc(T("exp.ui.stoer.art")) + '</label><select id="exsA" class="input">' + EX.ARTEN.map(function(a){ return '<option value="' + a + '">' + esc(T("exp.art." + a)) + "</option>"; }).join("") + "</select></div></div>" +
      '<div class="field"><label for="exsN">' + esc(T("exp.ui.stoer.notiz")) + '</label><input id="exsN" class="input" type="text" maxlength="200" autocomplete="off"></div>' +
      '<div class="msg warn" id="exdM" role="alert" hidden></div>' +
      '<button type="button" class="btn ghost wide" id="exsAdd">' + esc(T("exp.ui.stoer.add")) + "</button>" +
      '<div class="ex-acts">' + (s !== "beendet" ? '<button type="button" class="btn primary wide" id="exFin">' + esc(T("exp.ui.beenden")) + "</button>" : "") +
      '<button type="button" class="btn ghost wide" id="exEdit">' + esc(T("exp.ui.f.bearbeiten")) + '</button><button type="button" class="btn ghost wide" id="exDel">' + esc(T("exp.ui.loeschen")) + "</button></div>";
    box.innerHTML = html;
    var q = function(i){ return box.querySelector("#" + i); }, msg = function(t){ var m = q("exdM"); m.textContent = t || ""; m.hidden = !t; };
    box.querySelector("#exSf").addEventListener("click", async function(e){
      var b = e.target.closest && e.target.closest("[data-sfdel]"); if(!b) return;
      await EX.removeStoerfaktor(id, +b.getAttribute("data-sfdel")); renderDetail(h, id);
    });
    q("exsAdd").addEventListener("click", async function(){
      try{ await EX.addStoerfaktor(id, {datum: q("exsD").value, art: q("exsA").value, notiz: q("exsN").value}); renderDetail(h, id); }
      catch(err){ msg(String((err && err.message) || err)); }
    });
    if(q("exFin")) q("exFin").addEventListener("click", async function(){
      try{ await EX.finish(id); await loadList(); renderDetail(h, id); }catch(err){ msg(String((err && err.message) || err)); }
    });
    q("exEdit").addEventListener("click", function(){ openForm(doc); });
    q("exDel").addEventListener("click", function(){
      if(q("exDel").getAttribute("data-sure") !== "1"){ q("exDel").setAttribute("data-sure", "1"); q("exDel").textContent = T("exp.ui.loeschen.sicher"); return; }
      EX.remove(id).then(function(){ h.close(); loadList(); });
    });
  }

  /* ---------- Zusammenhänge ---------- */
  function renderExplorer(){
    var vis = st.cat.filter(function(c){ return ST.quelleAn(c.quelle); });   /* Paket A: nur Quellen eingeschalteter Bereiche */
    var opts = function(sel){ return vis.map(function(c){ return '<option value="' + esc(c.id) + '"' + (c.id === sel ? " selected" : "") + ">" + esc(c.label) + "</option>"; }).join(""); };
    var x = $("exX").value || (vis[0] && vis[0].id), y = $("exY").value || (vis[1] && vis[1].id);
    $("exX").innerHTML = opts(x); $("exY").innerHTML = opts(y);
    $("exLag").innerHTML = '<option value="0"' + (st.lag === 0 ? " selected" : "") + ">" + esc(T("exp.ui.z.lag0")) + '</option><option value="1"' + (st.lag === 1 ? " selected" : "") + ">" + esc(T("exp.ui.z.lag1")) + "</option>";
    $("exTage").innerHTML = [30, 60, 90].map(function(n){ return '<button type="button" class="chip" data-tage="' + n + '" aria-pressed="' + (st.tage === n) + '">' + esc(T("exp.ui.z.t", {n: n})) + "</button>"; }).join("");
  }
  $("exTage").addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-tage]"); if(b){ st.tage = +b.getAttribute("data-tage"); renderExplorer(); } });
  $("exLag").addEventListener("change", function(){ st.lag = +$("exLag").value; });
  function scatter(punkte, xl, yl){
    var W = 320, H = 220, L = 34, R = 8, Tp = 8, B = 28;
    var xs = punkte.map(function(p){ return p.x; }), ys = punkte.map(function(p){ return p.y; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    if(x0 === x1){ x0 -= 1; x1 += 1; } if(y0 === y1){ y0 -= 1; y1 += 1; }
    var X = function(v){ return L + (W - L - R) * (v - x0) / (x1 - x0); }, Y = function(v){ return Tp + (H - Tp - B) * (1 - (v - y0) / (y1 - y0)); };
    var out = '<svg class="ex-scatter" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(T("exp.ui.z.streu", {x: xl, y: yl})) + '">' +
      '<line class="ax" x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '"/><line class="ax" x1="' + L + '" y1="' + Tp + '" x2="' + L + '" y2="' + (H - B) + '"/>';
    punkte.forEach(function(p){ out += '<circle class="pt" cx="' + X(p.x).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="3"/>'; });
    out += '<text x="' + (W / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + esc(xl) + '</text><text x="4" y="' + (Tp + 8) + '">' + esc(yl) + "</text></svg>";
    return out;
  }
  async function vergleichen(){
    var xid = $("exX").value, yid = $("exY").value;
    var cx = st.cat.filter(function(c){ return c.id === xid; })[0], cy = st.cat.filter(function(c){ return c.id === yid; })[0];
    if(!cx || !cy) return;
    var box = $("exErg"); box.hidden = false;
    if(xid === yid){ box.innerHTML = '<p class="msg warn">' + esc(T("exp.ui.z.gleich")) + "</p>"; return; }
    st.lag = +$("exLag").value;
    $("exVgl").disabled = true;
    try{
      var r = await ST.zusammenhang({x: {quelle: cx.quelle, key: cx.key}, y: {quelle: cy.quelle, key: cy.key}, lag: st.lag, tage: st.tage});
      st.vgl[[xid, yid, st.lag, st.tage].join("|")] = 1;
      var k = Object.keys(st.vgl).length;
      var html = '<div class="ex-erg"><h3>' + esc(cx.label) + " / " + esc(cy.label) + "</h3>";
      if(r.zu_wenig || r.rho == null){
        html += '<p class="msg warn" id="exZw">' + esc(T("exp.ui.z.zu.wenig", {n: r.n, min: 10})) + "</p>";
      } else {
        html += '<p class="big" id="exRho">' + esc(T("exp.ui.z.rho", {rho: num(r.rho, 2)})) + "</p><p>" + esc(T("exp.ui.z.n", {n: r.n, tage: r.tage})) +
          (r.p_naeherung != null ? " " + esc(T("exp.ui.z.p", {p: num(r.p_naeherung, 3)})) : "") + "</p>" + scatter(r.punkte, cx.label, cy.label);
      }
      html += '<p class="note">' + esc(T("exp.ui.z.lag.hinweis", {lag: st.lag})) + " " + esc(T("exp.ui.keine.ursache")) + "</p></div>";
      box.innerHTML = html;
      var m = $("exMehr");
      if(k >= 3){ m.textContent = ST.mehrfachtest(k); m.hidden = false; } else m.hidden = true;
    }catch(e){ box.innerHTML = '<p class="msg bad">' + esc(String((e && e.message) || e)) + "</p>"; }
    finally{ $("exVgl").disabled = false; }
  }
  $("exVgl").addEventListener("click", vergleichen);

  /* ---------- Start und Ereignisse ---------- */
  async function init(){
    labels();
    await loadCat();
    await loadList();
    renderExplorer();
    setTab(st.tab);
  }
  init();
  BL.on("experiment", function(){ loadList(); if(st.sheet && !st.sheet.closed && st.openId){ /* Detail bleibt, bis es geschlossen wird */ } });
  BL.on("bereiche:changed", function(){ try{ renderExplorer(); }catch(e){} });
  BL.on("lang", function(){ labels(); loadCat().then(function(){ renderList(); renderExplorer(); }); });
  BL.on("view", async function(tok, o){
    if(tok !== "experimente") return;
    labels(); await loadCat(); await loadList();
    if(o && o.tab === "zusammenhaenge") setTab("z"); else if(o && o.tab === "experimente") setTab("e");
    if(o && o.id) openDetail(o.id);
    else if(o && o.neu) openForm(null);
  });
})();
