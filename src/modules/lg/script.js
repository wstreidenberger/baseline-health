var PFX="";

/* Longevity (Token „longevity“): vier Kacheln mit den letzten Werten und einem Verlauf: VO2max, Griffkraft, Körperzusammensetzung, Glukose.
   „+“ je Kachel öffnet das Formular zum Eintragen (mit Testprotokollen für die VO2max-Schätzung). Kern: BL.measure (src/core/89-ext-longevity.js), BL.vo2 (src/data/vo2max.js).
   Selbst erfasste oder vom Gerät gemessene Werte. Perzentile sind Vergleichswerte aus einer Normtabelle (FRIEND-Register, Laufband), keine Bewertung der Person. */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var esc = function(s){ return BL.ui.esc(s); };
  var M = BL.measure, V = BL.vo2;
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = s.split("-"); return ymd(new Date(+p[0], +p[1] - 1, +p[2] + n, 12)); }
  function root(){ return BL.nav.root("lg"); }
  function fdate(s){ try{ return BL.i18n.date(s, "short"); }catch(e){ return s; } }
  function num(x, d){ try{ return BL.i18n.num(x, {d: d == null ? 1 : d}); }catch(e){ return String(Math.round(x * 100) / 100); } }
  function isNum(x){ return typeof x === "number" && isFinite(x); }

  var st = {latest: null, hist: {}, prof: null, busy: false};

  /* ---------- Verlauf als kleine Linie ---------- */
  function chart(lines, o){
    o = o || {};
    var pts = []; lines.forEach(function(l){ l.pts.forEach(function(p){ pts.push(p); }); });
    if(pts.length < 2) return "";
    var W = 320, H = 96, L = 6, R = 6, Tp = 8, B = 18;
    var ds = pts.map(function(p){ return p[0]; }).sort(), d0 = ds[0], d1 = ds[ds.length - 1];
    var dd = function(a, b){ var pa = a.split("-"), pb = b.split("-"); return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 86400000); };
    var span = Math.max(1, dd(d0, d1));
    var vs = pts.map(function(p){ return p[1]; }); if(o.band){ vs.push(o.band[0], o.band[1]); }
    var lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs); if(lo === hi){ lo -= 1; hi += 1; }
    var pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
    var X = function(d){ return L + (W - L - R) * dd(d0, d) / span; }, Y = function(v){ return Tp + (H - Tp - B) * (1 - (v - lo) / (hi - lo)); };
    var out = '<svg class="lg-ch" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(o.label || "") + '">';
    if(o.band) out += '<rect class="band" x="' + L + '" y="' + Y(o.band[1]).toFixed(1) + '" width="' + (W - L - R) + '" height="' + Math.max(1, Y(o.band[0]) - Y(o.band[1])).toFixed(1) + '"/>';
    out += '<line class="ax" x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '"/>';
    lines.forEach(function(l){
      var s = l.pts.slice().sort(function(a, b){ return a[0] < b[0] ? -1 : 1; });
      if(s.length > 1) out += '<polyline class="' + l.cls + '" points="' + s.map(function(p){ return X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1); }).join(" ") + '"/>';
      s.forEach(function(p){ out += '<circle class="' + (l.cls === "l1" ? "p1" : "p2") + '" cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="2.6"/>'; });
    });
    out += '<text x="' + L + '" y="' + (H - 4) + '">' + esc(fdate(d0)) + '</text><text x="' + (W - R) + '" y="' + (H - 4) + '" text-anchor="end">' + esc(fdate(d1)) + "</text></svg>";
    return out;
  }
  function pts(map){ return Object.keys(map || {}).sort().map(function(d){ return [d, map[d]]; }); }

  /* ---------- Daten ---------- */
  async function loadAll(){
    var d = await BL.store(""), heute = ymd(), von = addDays(heute, -730);
    st.prof = M.profile(heute);
    st.latest = await M.latest(d, {today: heute});
    var h = st.hist = {};
    try{ h.vo2 = pts(await BL.stats.series("hc_tage", "VO2max", von, heute)); }catch(e){ h.vo2 = []; }
    try{
      var dd = (await d.collection("dd_tests").get()).docs.map(function(x){ return Object.assign({id: x.id}, x.data()); });
      h.gl = []; h.gr = [];
      dd.forEach(function(r){ var dt = r.datum || r.id; if(isNum(r.grip_l_kg)) h.gl.push([dt, r.grip_l_kg]); if(isNum(r.grip_r_kg)) h.gr.push([dt, r.grip_r_kg]); });
      h.dd = dd.map(function(r){ return Object.assign({}, r, {datum: r.datum || r.id}); }).sort(function(a, b){ return a.datum < b.datum ? 1 : -1; });
    }catch(e){ h.gl = []; h.gr = []; h.dd = []; }
    try{
      var km = (await d.collection("koerper_messungen").get()).docs.map(function(x){ return Object.assign({id: x.id}, x.data()); });
      h.kfa = km.filter(function(r){ return isNum(r.koerperfett_pct); }).map(function(r){ return [r.datum || r.id, r.koerperfett_pct]; });
      if(!h.kfa.length) h.kfa = pts(await BL.stats.series("hc_tage", "Koerperfett", von, heute));
      h.kfaDevice = !km.some(function(r){ return isNum(r.koerperfett_pct); }) && h.kfa.length > 0;
    }catch(e){ h.kfa = []; }
    try{ h.glu = pts(await BL.stats.series("hc_glukose", "mittel", addDays(heute, -13), heute)); }catch(e){ h.glu = []; }
  }

  /* ---------- Kacheln ---------- */
  function addBtn(kind){ return '<button type="button" class="btn ghost lg-add" data-add="' + kind + '" aria-label="' + esc(T("lg.ui.eintragen." + kind)) + '">+</button>'; }
  function tile(kind, title, body){
    return '<section class="card lg-tile" data-tile="' + kind + '" aria-labelledby="lgT-' + kind + '"><div class="lg-h"><h3 id="lgT-' + kind + '">' + esc(title) + "</h3>" + addBtn(kind) + "</div>" + body + "</section>";
  }
  function leer(kind){ return '<p class="lg-leer">' + esc(T("lg.ui.leer." + kind)) + "</p>"; }
  function perzText(v){
    var pf = st.prof, pz = v && v.perzentil;
    if(!v) return "";
    if(!pz){
      if(!pf.alter || !pf.geschlecht) return T("lg.ui.perz.fehlt");
      return T("lg.ui.perz.ausserhalb");
    }
    var sx = pz.gruppe ? T("lg.ui.perz.gruppe", {sex: T("lg.ui.sex." + (pf.geschlecht === "w" ? "w" : "m")), gruppe: pz.gruppe}) : "";
    var main = pz.grenze === "unter" ? T("lg.ui.perz.unter", {p: pz.p}) : pz.grenze === "ueber" ? T("lg.ui.perz.ueber", {p: pz.p}) : T("lg.ui.perz.etwa", {p: pz.p});
    return main + " " + T("lg.ui.perz.nach", {gruppe: sx});
  }
  function tileVo2(){
    var v = st.latest.vo2max, h = st.hist.vo2 || [];
    if(!v) return tile("vo2max", T("lg.ui.vo2.titel"), leer("vo2max"));
    var meta = [fdate(v.datum)]; if(v.methode) meta.push(v.methode); else if(v.quelle && v.quelle !== "manuell") meta.push(T("lg.ui.quelle.geraet"));
    return tile("vo2max", T("lg.ui.vo2.titel"), '<p class="lg-val" data-v="vo2max">' + esc(num(v.wert, 1)) + " <small>ml/min/kg</small></p>" +
      '<p class="lg-sub" data-perz>' + esc(perzText(v)) + '</p><p class="lg-sub mute">' + esc(meta.join(" · ")) + "</p>" +
      chart([{pts: h, cls: "l1"}], {label: T("lg.ui.chart", {t: T("lg.ui.vo2.titel")})}));
  }
  function tileGrip(){
    var g = st.latest.griff; if(!g) return tile("griff", T("lg.ui.griff.titel"), leer("griff"));
    var ev = null;
    try{ var e = BL.dontdie && BL.dontdie.evaluate ? BL.dontdie.evaluate({datum: g.datum, grip_l_kg: g.links, grip_r_kg: g.rechts}) : null; ev = e && e.tests ? e.tests.filter(function(t){ return t.k === "grip"; })[0] : null; }catch(x){}
    var best = Math.max(g.links || 0, g.rechts || 0);
    var seitenDiff = isNum(g.links) && isNum(g.rechts) && best > 0 ? Math.round(Math.abs(g.links - g.rechts) / best * 100) : null;
    var body = '<p class="lg-val" data-v="griff">' + (isNum(g.links) ? esc(num(g.links, 1)) : "–") + " / " + (isNum(g.rechts) ? esc(num(g.rechts, 1)) : "–") + " <small>kg " + esc(T("lg.ui.griff.lr")) + "</small></p>" +
      '<p class="lg-sub mute">' + esc(fdate(g.datum)) + (seitenDiff != null ? " · " + esc(T("lg.ui.griff.diff", {p: seitenDiff})) : "") + "</p>";
    if(ev) body += '<p class="lg-sub" data-ein>' + esc(T("lg.ui.griff.ein", {rang: ev.rang, ziel: ev.ziel})) + " " + esc(T("lg.ui.griff.tabelle")) + "</p>";
    var l1 = st.hist.gl || [], l2 = st.hist.gr || [];
    body += chart([{pts: l1, cls: "l1"}, {pts: l2, cls: "l2"}], {label: T("lg.ui.chart", {t: T("lg.ui.griff.titel")})});
    if(l1.length > 1 || l2.length > 1) body += '<div class="lg-legend"><span><i style="background:var(--accent)"></i>' + esc(T("lg.ui.links")) + '</span><span><i style="background:var(--g1)"></i>' + esc(T("lg.ui.rechts")) + "</span></div>";
    return tile("griff", T("lg.ui.griff.titel"), body);
  }
  function tileBody(){
    var k = st.latest.koerper, h = st.hist.kfa || [];
    var dexaLink = '<button type="button" class="linkbtn" data-goto="koerpermasse:dexa">' + esc(T("lg.ui.dexa.alle")) + "</button>";   /* Körpermaße & DEXA (Bereich km) */
    if(!k && !h.length) return tile("koerper", T("lg.ui.koerper.titel"), leer("koerper") + dexaLink);
    var kfa = k && k.koerperfett_pct != null ? k.koerperfett_pct : (h.length ? h[h.length - 1][1] : null), kfaDatum = k && k.koerperfett_pct != null ? k.datum : (h.length ? h[h.length - 1][0] : "");
    var rows = [];
    if(k && k.ffmi != null) rows.push([T("lg.ui.ffmi"), num(k.ffmi, 1)]);
    if(k && k.almi != null) rows.push([T("lg.ui.almi"), num(k.almi, 1)]);
    if(k && k.whtr != null) rows.push([T("lg.ui.whtr"), num(k.whtr, 2)]);
    if(k && k.taille_cm != null) rows.push([T("lg.ui.taille"), num(k.taille_cm, 1) + " cm"]);
    var full = st.hist.km && st.hist.km[0];
    if(full){
      if(full.viszeralfett_wert != null) rows.push([T("lg.ui.viszeral"), num(full.viszeralfett_wert, full.viszeralfett_einheit === "g" || full.viszeralfett_einheit === "cm2" ? 0 : 1) + (full.viszeralfett_einheit ? " " + (full.viszeralfett_einheit === "cm2" ? "cm²" : full.viszeralfett_einheit === "level" ? T("lg.ui.f.level") : full.viszeralfett_einheit) : "")]);
      if(full.bmd_gcm2 != null) rows.push([T("lg.ui.bmd"), num(full.bmd_gcm2, 3) + " g/cm²"]);
      if(full.t_score != null) rows.push([T("lg.ui.tscore"), num(full.t_score, 1)]);
    }
    var meta = []; if(kfaDatum) meta.push(fdate(kfaDatum));
    if(k && k.quelle) meta.push(T("lg.ui.q." + k.quelle)); else if(st.hist.kfaDevice) meta.push(T("lg.ui.q.waage"));
    var body = (kfa != null ? '<p class="lg-val" data-v="kfa">' + esc(num(kfa, 1)) + " <small>% " + esc(T("lg.ui.kfa")) + "</small></p>" : "") + '<p class="lg-sub mute">' + esc(meta.join(" · ")) + "</p>";
    if(rows.length) body += '<dl class="lg-kz">' + rows.map(function(r){ return "<div><dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>"; }).join("") + "</dl>";
    if(k && k.ffmi == null && k.koerperfett_pct != null) body += '<p class="lg-sub mute">' + esc(T("lg.ui.ffmi.fehlt")) + "</p>";
    body += chart([{pts: h, cls: "l1"}], {label: T("lg.ui.chart", {t: T("lg.ui.koerper.titel")})}) + dexaLink;
    return tile("koerper", T("lg.ui.koerper.titel"), body);
  }
  function tileGlu(){
    var g = st.latest.glukose; if(!g) return tile("glukose", T("lg.ui.glu.titel"), leer("glukose"));
    var kz = [[T("lg.ui.glu.mittel"), num(g.mittel, 0) + " mg/dl"], [T("lg.ui.glu.cv"), g.cv == null ? "–" : num(g.cv, 0) + " %"], [T("lg.ui.glu.tir"), g.tir_70_180 == null ? "–" : num(g.tir_70_180, 0) + " %"],
      [T("lg.ui.glu.tir2"), g.tir_70_140 == null ? "–" : num(g.tir_70_140, 0) + " %"], [T("lg.ui.glu.gmi"), g.gmi == null ? "–" : num(g.gmi, 1) + " %"]];
    var body = '<p class="lg-val" data-v="glukose">' + esc(num(g.mittel, 0)) + " <small>mg/dl " + esc(T("lg.ui.glu.mittel.k")) + "</small></p>" +
      '<p class="lg-sub mute">' + esc(T("lg.ui.glu.tage", {n: g.tage, datum: fdate(g.datum)})) + "</p>" +
      '<dl class="lg-kz">' + kz.map(function(r){ return "<div><dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd></div>"; }).join("") + "</dl>" +
      (g.gmi == null ? '<p class="lg-sub mute">' + esc(T("lg.ui.glu.gmi.fehlt")) + "</p>" : "") +
      chart([{pts: st.hist.glu || [], cls: "l1"}], {band: [70, 140], label: T("lg.ui.chart", {t: T("lg.ui.glu.titel")})});
    return tile("glukose", T("lg.ui.glu.titel"), body);
  }
  function render(){
    $("lgHint").textContent = T("lg.ui.hinweis");
    $("lgQuelle").textContent = T("lg.ui.quelle", {q: V ? V.QUELLE : ""});
    if(!st.latest){ $("lgTiles").innerHTML = ""; return; }
    $("lgTiles").innerHTML = tileVo2() + tileGrip() + tileBody() + tileGlu();
  }
  $("lgTiles").addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-add]"); if(b) openMeasure(b.getAttribute("data-add")); });

  /* ---------- Formulare ---------- */
  function fld(id, label, o){
    o = o || {};
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label><input id="' + id + '" class="input" type="' + (o.type || "text") + '"' + (o.type === "date" ? "" : ' inputmode="decimal" autocomplete="off"') +
      (o.val != null ? ' value="' + esc(o.val) + '"' : "") + (o.max ? ' max="' + esc(o.max) + '"' : "") + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + "></div>";
  }
  function dateFld(id){ return fld(id, T("lg.ui.f.datum"), {type: "date", val: ymd(), max: ymd()}); }
  function sheetWith(title, html, wire){
    return BL.ui.sheet(root(), {title: title, html: '<div class="lg-form">' + html + '<div class="msg warn" id="lgM" role="alert" hidden></div><button class="btn primary wide" type="button" id="lgSave">' + esc(T("lg.ui.speichern")) + "</button></div>", bind: function(body, h){
      var q = function(id){ return body.querySelector("#" + id); };
      var save = q("lgSave"), m = q("lgM");
      var ctl = {q: q, msg: function(t){ m.textContent = t || ""; m.hidden = !t; }};
      save.addEventListener("click", async function(){
        ctl.msg("");
        try{
          var inp = ctl.collect();
          if(inp == null) return;
          save.disabled = true;
          await ctl.write(inp);
          h.close(); if(BL.ui.toast) BL.ui.toast(T("lg.ui.gespeichert"), {kind: "ok"});
        }catch(err){ ctl.msg(String((err && err.message) || err)); }
        finally{ save.disabled = false; }
      });
      wire(ctl, body, h);
    }});
  }
  var read = function(ctl, id){ var el = ctl.q(id); return el ? el.value.trim() : ""; };

  function sheetVo2(){
    var pf = st.prof || M.profile(), meths = V.METHODEN;
    var html = dateFld("lgD") + '<div class="field"><label for="lgMeth">' + esc(T("lg.ui.vo2.methode")) + '</label><select id="lgMeth" class="input">' +
      meths.map(function(x){ return '<option value="' + x.k + '">' + esc(x.name) + "</option>"; }).join("") + '</select></div><div id="lgPro"></div><p class="lg-est" id="lgEst" role="status" aria-live="polite"></p>' +
      '<p class="note">' + esc(T("lg.ui.vo2.schaetzung")) + "</p>";
    return sheetWith(T("lg.ui.eintragen.vo2max"), html, function(ctl){
      var meth = ctl.q("lgMeth");
      function draw(){
        var k = meth.value, h = "";
        if(k === "direkt") h = fld("lgW", T("lg.ui.vo2.wert"), {ph: "42,5"});
        else if(k === "cooper") h = '<details open><summary>' + esc(T("lg.ui.proto")) + "</summary><p>" + esc(T("lg.ui.proto.cooper")) + "</p></details>" + fld("lgMeter", T("lg.ui.cooper.meter"), {ph: "2400"});
        else if(k === "uth") h = '<details open><summary>' + esc(T("lg.ui.proto")) + "</summary><p>" + esc(T("lg.ui.proto.uth")) + '</p></details><div class="lg-2">' + fld("lgHf", T("lg.ui.uth.hfmax")) + fld("lgRu", T("lg.ui.uth.ruhe")) + "</div>";
        else h = '<details open><summary>' + esc(T("lg.ui.proto")) + "</summary><p>" + esc(T("lg.ui.proto.rockport")) + '</p></details><div class="lg-2">' + fld("lgKg", T("lg.ui.rock.kg")) + fld("lgAl", T("lg.ui.rock.alter"), {val: pf.alter == null ? "" : pf.alter}) + fld("lgMin", T("lg.ui.rock.min"), {ph: "14,5"}) + fld("lgHr", T("lg.ui.rock.puls")) + "</div>" +
          '<div class="field"><label for="lgSex">' + esc(T("lg.ui.rock.sex")) + '</label><select id="lgSex" class="input"><option value="m"' + (pf.geschlecht === "m" ? " selected" : "") + ">" + esc(T("lg.ui.sex.opt.m")) + '</option><option value="w"' + (pf.geschlecht === "w" ? " selected" : "") + ">" + esc(T("lg.ui.sex.opt.w")) + "</option></select></div>";
        ctl.q("lgPro").innerHTML = h; upd();
      }
      function est(){
        var k = meth.value, g = function(id){ return read(ctl, id); };
        if(k === "direkt"){ var x = parseFloat(g("lgW").replace(",", ".")); return isFinite(x) ? x : null; }
        if(k === "cooper") return V.cooper(g("lgMeter"));
        if(k === "uth") return V.uth(g("lgHf"), g("lgRu"));
        return V.rockport({gewicht_kg: g("lgKg"), alter: g("lgAl"), geschlecht: g("lgSex"), minuten: g("lgMin"), puls: g("lgHr")});
      }
      function upd(){
        var v = est(), el = ctl.q("lgEst");
        if(v == null){ el.textContent = T("lg.ui.vo2.noch"); return; }
        var pz = V.perzentil(v, pf.alter, pf.geschlecht);
        el.textContent = T("lg.ui.vo2.est", {v: num(v, 1)}) + (pz ? " · " + perzText({perzentil: pz}) : "");
      }
      meth.addEventListener("change", draw);
      ctl.q("lgPro").addEventListener("input", upd);
      ctl.collect = function(){
        var v = est(); if(v == null){ ctl.msg(T("lg.ui.vo2.noch")); return null; }
        var name = V.METHODEN.filter(function(x){ return x.k === meth.value; })[0].name;
        return {art: "vo2max", datum: read(ctl, "lgD") || undefined, wert: v, methode: name};
      };
      ctl.write = function(inp){ return M.save(inp); };
      draw();
    });
  }
  function sheetGrip(){
    var html = dateFld("lgD") + '<div class="lg-2">' + fld("lgL", T("lg.ui.links") + " (kg)") + fld("lgR", T("lg.ui.rechts") + " (kg)") + "</div><p class=\"note\">" + esc(T("lg.ui.grip.anl")) + "</p>";
    return sheetWith(T("lg.ui.eintragen.griff"), html, function(ctl){
      ctl.collect = function(){ return {art: "griffkraft", datum: read(ctl, "lgD") || undefined, links_kg: read(ctl, "lgL") || undefined, rechts_kg: read(ctl, "lgR") || undefined}; };
      ctl.write = function(inp){ return M.save(inp); };
    });
  }
  function sheetBody(){
    var pf = st.prof || M.profile();
    var html = dateFld("lgD") + '<div class="field"><label for="lgQ">' + esc(T("lg.ui.f.quelle")) + '</label><select id="lgQ" class="input">' + ["dexa", "bia", "waage", "manuell"].map(function(q){ return '<option value="' + q + '">' + esc(T("lg.ui.q." + q)) + "</option>"; }).join("") + "</select></div>" +
      '<div class="lg-2">' + fld("lgKfa", T("lg.ui.kfa") + " (%)") + fld("lgGew", T("lg.ui.f.gewicht") + " (kg)") + fld("lgTa", T("lg.ui.taille") + " (cm)") + fld("lgGr", T("lg.ui.f.groesse") + " (cm)", {val: pf.groesse_cm == null ? "" : pf.groesse_cm}) + "</div>" +
      '<details><summary>' + esc(T("lg.ui.mehr.werte")) + '</summary><div class="lg-2">' + fld("lgFfm", T("lg.ui.f.ffm") + " (kg)") + fld("lgMus", T("lg.ui.f.muskel") + " (kg)") + fld("lgAlm", T("lg.ui.f.alm") + " (kg)") + fld("lgFm", T("lg.ui.f.fett") + " (kg)") +
      fld("lgVis", T("lg.ui.viszeral")) + '<div class="field"><label for="lgVisE">' + esc(T("lg.ui.f.viseinheit")) + '</label><select id="lgVisE" class="input"><option value="">–</option><option value="g">g</option><option value="cm2">cm²</option><option value="level">' + esc(T("lg.ui.f.level")) + "</option></select></div>" +
      fld("lgBmd", T("lg.ui.bmd") + " (g/cm²)") + fld("lgTs", T("lg.ui.tscore")) + "</div></details>" + '<p class="note">' + esc(T("lg.ui.koerper.hinweis")) + "</p>";
    return sheetWith(T("lg.ui.eintragen.koerper"), html, function(ctl){
      ctl.collect = function(){
        var map = {koerperfett_pct: "lgKfa", gewicht_kg: "lgGew", taille_cm: "lgTa", fettfreie_masse_kg: "lgFfm", skelettmuskel_kg: "lgMus", appendikulaere_magermasse_kg: "lgAlm", fettmasse_kg: "lgFm", viszeralfett_wert: "lgVis", bmd_gcm2: "lgBmd", t_score: "lgTs"};
        var felder = {}; Object.keys(map).forEach(function(k){ var v = read(ctl, map[k]); if(v) felder[k] = v; });
        if(felder.viszeralfett_wert && read(ctl, "lgVisE")) felder.viszeralfett_einheit = read(ctl, "lgVisE");
        var gr = read(ctl, "lgGr");
        if(!Object.keys(felder).length && !gr){ ctl.msg(T("lg.err.leer")); return null; }
        return {art: "koerperzusammensetzung", datum: read(ctl, "lgD") || undefined, felder: felder, quelle: read(ctl, "lgQ"), groesse: gr};
      };
      ctl.write = async function(inp){
        var gr = parseFloat(String(inp.groesse || "").replace(",", "."));
        if(Object.keys(inp.felder).length){ var x = Object.assign({}, inp); delete x.groesse; await M.save(x); }
        /* Die Größe gehört zur Konfiguration (Profil); hier trägt sie die Person selbst ein */
        if(isFinite(gr) && gr >= 100 && gr <= 250 && gr !== pf.groesse_cm){
          var cur = BL.config.get().profile || {};
          await BL.config.patch({profile: Object.assign({}, cur, {groesse_cm: gr})});
        }
      };
    });
  }
  function sheetGlu(){
    return BL.ui.sheet(root(), {title: T("lg.ui.glu.titel"), html: '<div class="lg-form"><p>' + esc(T("lg.ui.glu.info")) + "</p><p class=\"note\">" + esc(T("lg.ui.glu.info2")) + '</p><button class="btn ghost wide" type="button" id="lgGo">' + esc(T("lg.ui.glu.go")) + "</button></div>", bind: function(body, h){
      body.querySelector("#lgGo").addEventListener("click", function(){ h.close(); BL.nav.go("einstellungen", {sub: "gesund"}); });
    }});
  }
  function sheetGewicht(){
    return sheetWith(T("lg.ui.eintragen.gewicht"), dateFld("lgD") + fld("lgW", T("lg.ui.f.gewicht") + " (kg)") + '<p class="note">' + esc(T("lg.ui.gewicht.hinweis")) + "</p>", function(ctl){
      ctl.collect = function(){ return {art: "gewicht", datum: read(ctl, "lgD") || undefined, wert: read(ctl, "lgW")}; };
      ctl.write = function(inp){ return M.save(inp); };
    });
  }
  function sheetBp(){
    var now = new Date(), hm = p2(now.getHours()) + ":" + p2(now.getMinutes());
    return sheetWith(T("lg.ui.eintragen.blutdruck"), dateFld("lgD") + '<div class="field"><label for="lgZ">' + esc(T("lg.ui.f.zeit")) + '</label><input id="lgZ" class="input" type="time" value="' + hm + '"></div>' +
      '<div class="lg-2">' + fld("lgS", T("lg.ui.f.sys") + " (mmHg)") + fld("lgDi", T("lg.ui.f.dia") + " (mmHg)") + "</div>" + fld("lgP", T("lg.ui.f.puls") + " (" + T("lg.ui.f.optional") + ")"), function(ctl){
      ctl.collect = function(){ return {art: "blutdruck", datum: read(ctl, "lgD") || undefined, zeit: read(ctl, "lgZ") || undefined, sys: read(ctl, "lgS"), dia: read(ctl, "lgDi"), puls: read(ctl, "lgP") || undefined}; };
      ctl.write = function(inp){ return M.save(inp); };
    });
  }
  function openMeasure(kind){
    if(kind === "vo2max") return sheetVo2();
    if(kind === "griff") return sheetGrip();
    if(kind === "koerper") return sheetBody();
    if(kind === "glukose") return sheetGlu();
    if(kind === "gewicht") return sheetGewicht();
    if(kind === "blutdruck") return sheetBp();
  }
  function pickMeasure(){
    BL.ui.menuSheet(root(), {title: T("lg.plus"), items: ["vo2max", "griff", "koerper", "gewicht", "blutdruck"].map(function(k){
      return {label: T("lg.ui.eintragen." + k), icon: "longevity", onTap: function(){ openMeasure(k); }};
    })});
  }

  /* ---------- Start und Ereignisse ---------- */
  async function refresh(){
    try{
      await loadAll();
      var d = await BL.store(""), km = (await d.collection("koerper_messungen").get()).docs.map(function(x){ return Object.assign({id: x.id}, x.data()); }).sort(function(a, b){ return (a.datum || a.id) < (b.datum || b.id) ? 1 : -1; });
      st.hist.km = km;
    }catch(e){ console.warn("Longevity:", e); }
    render();
  }
  refresh();
  BL.on("messung", function(){ refresh(); });
  var cfgT = null;
  BL.on("config", function(){ clearTimeout(cfgT); cfgT = setTimeout(refresh, 120); });   /* Größe, Geburtsdatum und Geschlecht im Profil ändern Perzentil und FFMI */
  BL.on("import", function(){ refresh(); });
  BL.on("lang", function(){ render(); });
  BL.on("view", function(tok, o){
    if(tok !== "longevity") return;
    refresh().then(function(){ if(o && o.sub === "messen") pickMeasure(); else if(o && o.add) openMeasure(o.add); });
  });
})();
