var PFX="";

/* Körpermaße & DEXA (Token „koerpermasse“, Profil & Mehr): Segmente „Maße“ und „DEXA“.
   Maße: letzter Wert je Umfang mit Unterschied zur vorigen Messung, Verlauf im Sheet, Rechenwerte Taille/Hüfte und Taille/Größe (nur Zahlen).
   DEXA: Liste der Scans (koerper_messungen mit quelle „dexa“), Detail mit Unterschied zum vorigen Scan, Formular mit Gesamt, Regional und Knochen.
   Alles liegt in koerper_messungen/<datum> (Merge) und wird über BL.measure.save geschrieben (src/core/89-ext-longevity.js).
   Selbst erfasste Daten, keine ärztliche Bewertung: Scores erscheinen nur als Zahl, es gibt keine Einordnung. */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var esc = function(s){ return BL.ui.esc(s); };
  var M = BL.measure;
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ d = d || new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function root(){ return BL.nav.root("km"); }
  function fdate(s){ try{ return BL.i18n.date(s, "short") || s; }catch(e){ return s; } }
  function num(x, d){ try{ return BL.i18n.num(x, {d: d == null ? 1 : d}); }catch(e){ return String(Math.round(x * 100) / 100); } }
  function isNum(x){ return typeof x === "number" && isFinite(x); }
  /* Zahl mit höchstens max Nachkommastellen, ohne überflüssige Nullen */
  function numT(x, max){
    var f = Math.pow(10, max), r = Math.round(x * f) / f, s = String(r), i = s.indexOf(".");
    return num(r, i < 0 ? 0 : s.length - i - 1);
  }
  function signed(d, max){
    var f = Math.pow(10, max), r = Math.round(d * f) / f;
    if(r === 0) return "0";
    return (r > 0 ? "+" : "−") + numT(Math.abs(r), max);
  }

  /* ---------- Schlüssel ---------- */
  var GROUPS = [
    {k: "hals", keys: ["hals_cm"]}, {k: "schulter", keys: ["schulter_cm"]}, {k: "brust", keys: ["brust_cm"]}, {k: "taille", keys: ["taille_cm"]},
    {k: "bauch", keys: ["bauch_cm"]}, {k: "hueften", keys: ["hueften_cm"]},
    {k: "oberarm", keys: ["oberarm_l_cm", "oberarm_r_cm"]}, {k: "unterarm", keys: ["unterarm_l_cm", "unterarm_r_cm"]},
    {k: "oberschenkel", keys: ["oberschenkel_l_cm", "oberschenkel_r_cm"]}, {k: "wade", keys: ["wade_l_cm", "wade_r_cm"]}
  ];

  /* ---------- Figur (Übersicht und „Wo messen?“) ---------- */
  /* Umriss von vorn, viewBox 0 0 300 560, symmetrisch um x = 150 */
  var BODY_D = "M150,74 L162,74 L163,94 Q186,96 206,108 Q216,116 216,132 L222,190 L226,226 L232,270 L236,318 L242,348 L230,356 L224,322 L214,272 L207,230 L200,178 L193,142 L195,165 L187,212 Q190,236 197,262 L199,300 L190,410 L191,452 L177,524 L186,545 L155,545 L157,524 L156,452 L156,410 L154,318 L150,300 L146,318 L144,410 L144,452 L143,524 L145,545 L114,545 L123,524 L109,452 L110,410 L101,300 L103,262 Q110,236 113,212 L105,165 L107,142 L100,178 L93,230 L86,272 L76,322 L70,356 L58,348 L64,318 L68,270 L74,226 L78,190 L84,132 Q84,116 94,108 Q114,96 137,94 L138,74 L150,74 Z";
  /* Messlinie je Gruppe: x1, y1, x2, y2 und Lage der Nummer (Reihenfolge = Nummer 1–10) */
  var FIG_LINES = [
    ["hals", 134, 86, 166, 86, 120, 86], ["schulter", 80, 118, 220, 118, 66, 118], ["brust", 104, 152, 196, 152, 90, 152],
    ["taille", 111, 208, 189, 208, 97, 208], ["bauch", 110, 236, 190, 236, 96, 236], ["hueften", 101, 276, 199, 276, 87, 276],
    ["oberarm", 198, 182, 224, 182, 262, 182], ["unterarm", 210, 254, 232, 254, 262, 254], ["oberschenkel", 152, 322, 199, 322, 262, 322], ["wade", 155, 440, 194, 440, 262, 440]
  ];
  /* Felder neben der Figur: links Hals bis Wade links, rechts Schulter bis Wade rechts */
  var FIG_L = ["hals_cm", "oberarm_l_cm", "unterarm_l_cm", "brust_cm", "bauch_cm", "oberschenkel_l_cm", "wade_l_cm"];
  var FIG_R = ["schulter_cm", "oberarm_r_cm", "unterarm_r_cm", "taille_cm", "hueften_cm", "oberschenkel_r_cm", "wade_r_cm"];
  function groupOf(k){ for(var i = 0; i < GROUPS.length; i++) if(GROUPS[i].keys.indexOf(k) >= 0) return GROUPS[i]; return null; }
  function figSvg(withLines, label){
    var o = '<svg class="km-body" viewBox="0 0 300 560" role="img" aria-label="' + esc(label || "") + '"><path class="km-body-p" d="' + BODY_D + '"/><ellipse class="km-body-p" cx="150" cy="44" rx="25" ry="31"/>';
    if(withLines){
      o += '<g class="km-ml">' + FIG_LINES.map(function(l){ return '<line x1="' + l[1] + '" y1="' + l[2] + '" x2="' + l[3] + '" y2="' + l[4] + '"/>'; }).join("") + "</g>";
      o += '<g class="km-mx">' + FIG_LINES.filter(function(l){ return l[5] > 240; }).map(function(l){ return '<line x1="' + (l[3] + 4) + '" y1="' + l[4] + '" x2="' + (l[5] - 9) + '" y2="' + l[6] + '"/>'; }).join("") + "</g>";
      o += FIG_LINES.map(function(l, i){ return '<circle class="km-mn" cx="' + l[5] + '" cy="' + l[6] + '" r="10"/><text class="km-mt" x="' + l[5] + '" y="' + (l[6] + 4.5) + '" text-anchor="middle">' + (i + 1) + "</text>"; }).join("");
    }
    return o + "</svg>";
  }
  function figLabel(k){
    var g = groupOf(k); if(!g) return k;
    var base = T(g.k === "bauch" ? "km.kurz.bauch" : "km.u." + g.k);
    return g.keys.length === 2 ? base + " " + T(g.keys.indexOf(k) ? "km.r" : "km.l") : base;
  }
  function figCell(k){
    var s = series(k)[0];
    return '<button type="button" class="km-fc" data-fg="' + k + '"><span>' + esc(figLabel(k)) + "</span><i>" + esc(s ? num(s[1], 1) + " cm" : "–") + "</i></button>";
  }
  function renderFig(){
    $("kmFigT").textContent = T("km.fig.titel");
    $("kmWo").textContent = T("km.fig.wo");
    $("kmFigG").innerHTML = '<div class="km-fc-col">' + FIG_L.map(figCell).join("") + '</div><div class="km-fig-b" aria-hidden="true">' + figSvg(false) + '</div><div class="km-fc-col">' + FIG_R.map(figCell).join("") + "</div>";
  }
  /* „Wo messen?“: Figur mit nummerierten Linien und je Punkt ein Satz (Messorte nach WHO 2008 und ISAK) */
  function woHtml(){
    return '<div class="km-wo">' + figSvg(true, T("km.wo.titel")) + '<ol class="km-wo-l">' + FIG_LINES.map(function(l){
      return "<li><b>" + esc(T("km.u." + l[0])) + "</b> " + esc(T("km.wo." + l[0])) + "</li>";
    }).join("") + '</ol><p class="note">' + esc(T("km.wo.regeln")) + "</p></div>";
  }
  function openWo(){ BL.ui.sheet(root(), {title: T("km.wo.titel"), html: '<div class="km-form">' + woHtml() + "</div>"}); }

  /* ---------- Import aus Text oder Screenshot ---------- */
  var IMP_PROMPT = "Lies aus diesem Bild nur Körperumfänge ab (zum Beispiel ein Screenshot einer Maßband- oder Waagen-App). Gib je Messpunkt genau eine Zeile aus: Name, Leerzeichen, Zahl, Einheit, so wie im Bild, zum Beispiel „Linker Arm 35,8 cm“. " +
    "Vervollständige abgeschnittene Namen (Linker Obersc… heißt Linker Oberschenkel). Nichts schätzen, nichts berechnen, keine weiteren Wörter. Steht kein Umfang im Bild, antworte nur: KEINE";
  function openImport(){
    var html = '<p class="note">' + esc(T("km.imp.text")) + '</p><div class="field"><label for="kmImpTx">' + esc(T("km.imp.text.label")) + '</label><textarea id="kmImpTx" class="input km-imp-tx" rows="7" maxlength="20000" placeholder="Hals 36,2 cm&#10;Linker Arm 35,8 cm&#10;Taille 87,8 cm"></textarea></div>' +
      '<button class="btn primary wide" type="button" id="kmImpGo">' + esc(T("km.imp.text.go")) + "</button>" +
      '<p class="note">' + esc(T("km.imp.bild")) + '</p><input type="file" id="kmImpF" accept="image/*" hidden>' +
      '<button class="btn ghost wide" type="button" id="kmImpBild">' + esc(T("km.imp.bild.go")) + "</button>" +
      '<p class="note" id="kmImpSt" role="status" hidden></p><div class="msg warn" id="kmImpM" role="alert" hidden></div>';
    BL.ui.sheet(root(), {title: T("km.imp.titel"), html: '<div class="km-form">' + html + "</div>", bind: function(b, h){
      var q = function(id){ return b.querySelector("#" + id); };
      var msg = function(t){ q("kmImpM").textContent = t || ""; q("kmImpM").hidden = !t; };
      var status = function(t){ q("kmImpSt").textContent = t || ""; q("kmImpSt").hidden = !t; };
      function take(text){
        var r = M.parseUmfaenge(text);
        if(!r.n){ msg(T("km.imp.leer")); return false; }
        h.close();
        openMasse({felder: r.felder, n: r.n, zoll: r.zoll});
        return true;
      }
      q("kmImpGo").addEventListener("click", function(){ msg(""); take(q("kmImpTx").value); });
      q("kmImpBild").addEventListener("click", function(){ msg(""); q("kmImpF").click(); });
      q("kmImpF").addEventListener("change", async function(){
        var f = q("kmImpF").files && q("kmImpF").files[0];
        q("kmImpF").value = "";
        if(!f) return;
        var btn = q("kmImpBild");
        try{
          var ai = await BL.ai.status();
          if(!ai.configured){ msg(T("km.imp.ki.fehlt")); return; }
          btn.disabled = true; status(T("km.imp.bild.laeuft"));
          var img = await BL.ai.prepImage(f);
          var r = await BL.ai.ask({purpose: "masse_import", messages: [{role: "user", content: [{type: "text", text: IMP_PROMPT}, {type: "image", source: {type: "base64", media_type: img.mime, data: img.base64}}]}]});
          var text = String((r && r.text) || "");
          status("");
          q("kmImpTx").value = text.trim();   /* gelesener Text bleibt sichtbar, falls nichts erkannt wird */
          take(text);
        }catch(e){
          status("");
          var hm = ""; try{ hm = BL.ai.humanError(e); }catch(x){}
          msg(e && e.code === "consent_required" ? hm : T("km.imp.fehler", {h: hm || (e && e.message) || String(e)}));
        }finally{ btn.disabled = false; }
      });
    }});
  }
  var DX_SEC = [
    {k: "gesamt", keys: ["koerperfett_pct", "fettmasse_kg", "fettfreie_masse_kg", "appendikulaere_magermasse_kg", "gewicht_kg"]},
    {k: "regional", keys: ["fett_arme_kg", "fett_beine_kg", "fett_rumpf_kg", "mager_arme_kg", "mager_beine_kg", "mager_rumpf_kg", "fett_android_pct", "fett_gynoid_pct", "viszeralfett_kg"]},
    {k: "knochen", keys: ["knochenmasse_kg", "bmd_gcm2", "t_score", "z_score"]}
  ];
  function unitOf(k){ return /_pct$/.test(k) ? "%" : k === "bmd_gcm2" ? "g/cm²" : /_score$/.test(k) ? "" : "kg"; }
  function maxDec(k){ return /_pct$/.test(k) ? 1 : k === "bmd_gcm2" ? 3 : /_score$/.test(k) ? 2 : 2; }
  function isScore(k){ return /_score$/.test(k); }
  /* Bereich je Schlüssel für die Prüfung im Formular (Kern: BL.measure.range prüft beim Speichern dieselben Grenzen) */
  function rng(k){
    var X = {koerperfett_pct: [2, 70], fettmasse_kg: [0, 200], fettfreie_masse_kg: [0, 200], appendikulaere_magermasse_kg: [0, 200], gewicht_kg: [20, 400], knochenmasse_kg: [0, 200], bmd_gcm2: [0, 5]};
    return X[k] || M.range(k);
  }
  function parse(v){ v = parseFloat(String(v).trim().replace(",", ".")); return isNum(v) ? v : null; }

  var st = {rows: [], prof: null, busy: false, gew: null, ziel: null, bp: null};

  /* ---------- Daten ---------- */
  async function load(){
    var d = await BL.store("");
    st.prof = M.profile(ymd());
    var snap = await d.collection("koerper_messungen").get();
    st.rows = snap.docs.filter(function(x){ return x.exists !== false; }).map(function(x){ return Object.assign({id: x.id}, x.data()); })
      .map(function(r){ r.datum = r.datum || r.id; return r; }).filter(function(r){ return /^\d{4}-\d{2}-\d{2}$/.test(r.datum); })
      .sort(function(a, b){ return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0; });
  }
  /* Gewicht (letzter Tageswert aus den Gesundheitsdaten), aktives Gewichtsziel und letzte Blutdruckmessung für Satz und Bereichsbalken; Fehler lassen die Maße unberührt */
  async function loadKopf(){
    st.gew = null; st.ziel = null; st.bp = null;
    try{
      var d = await BL.store("");
      var tg = await d.collection("hc_tage").get();
      tg.docs.map(function(x){ return x.data(); }).filter(function(r){ return r && r.typ === "Gewicht" && r.felder && r.felder.Gewicht && isNum(r.felder.Gewicht.avg) && /^\d{4}-\d{2}-\d{2}$/.test(r.datum || ""); })
        .forEach(function(r){ if(!st.gew || r.datum > st.gew.datum) st.gew = {datum: r.datum, w: Math.round(r.felder.Gewicht.avg * 10) / 10}; });
      var bp = await d.collection("hc_blutdruck").get();
      bp.docs.map(function(x){ return x.data(); }).filter(function(r){ return r && isNum(r.sys) && isNum(r.dia) && r.datum; })
        .forEach(function(r){ var k = r.datum + " " + (r.zeit || ""); if(!st.bp || k > st.bp.k) st.bp = {k: k, datum: r.datum, sys: r.sys, dia: r.dia}; });
    }catch(e){ /* ohne Gesundheitsdaten bleibt der Kopf leer */ }
    try{
      if(BL.goals && BL.goals.loadAll){
        var all = await BL.goals.loadAll();
        (all && all.items || []).forEach(function(x){ if(!st.ziel && x && x.g && x.g.typ === "gewicht" && x.g.status === "aktiv" && !x.ruht && isNum(x.g.ziel)) st.ziel = {g: x.g, p: x.p}; });
      }
    }catch(e){ /* ohne Ziel kein Zielbalken */ }
  }
  function renderKopf(){
    var ziel = st.ziel, p = ziel && ziel.p, w = st.gew ? st.gew.w : (p && isNum(p.aktuell) ? p.aktuell : null);
    var datum = st.gew ? st.gew.datum : (p && p.stand) || null;
    var r = BL.koerper.masseSatz({gewicht: w, ziel: ziel ? ziel.g.ziel : null, richtung: ziel ? ziel.g.richtung : null});
    var pp = Object.assign({}, r.p);
    if(isNum(pp.w)) pp.w = num(pp.w, 1);
    if(isNum(pp.rest)) pp.rest = num(pp.rest, 1);
    if(isNum(pp.ziel)) pp.ziel = numT(pp.ziel, 1);
    $("kmSatz").textContent = T(r.key, pp);
    var sub = [];
    var alt = datum && BL.koerper.tageszahl(datum, ymd()) > 1;
    if(datum) sub.push(T(alt ? "koerper2.stand.alt" : "koerper2.stand", {datum: fdate(datum)}));
    $("kmSub").textContent = sub.join(" · ");
    $("kmSub").hidden = !sub.length;
    var old = datum && BL.koerper.tageszahl(datum, ymd()) > 1 ? datum : false;
    var rg = "";
    if(isNum(w) && ziel && ziel.g.richtung !== "halten"){
      var a = isNum(ziel.g.start) ? ziel.g.start : w, z = ziel.g.ziel, lo = Math.min(a, z, w), hi = Math.max(a, z, w);
      /* Band = Zielbereich: abnehmen „bis Ziel“, zunehmen „ab Ziel“ (D3 K Abnahme: vorher kippte die Bedeutung, „ab 78 kg“ bei Ziel 78 abwärts) */
      var hoch = ziel.g.richtung === "hoch";
      rg = BL.ui.v2.range({name: T("koerper2.ma.gewicht"), wert: w, lo: hoch ? z : null, hi: hoch ? null : z,
        min: lo - (hi - lo) * 0.15 - 0.5, max: hi + (hi - lo) * 0.15 + 0.5, text: num(w, 1) + " kg", loText: numT(z, 1) + " kg", hiText: numT(z, 1) + " kg", zustand: "neutral", alt: old});
    }
    $("kmRng").innerHTML = rg;
    $("kmHead").hidden = false;
    $("kmBpT").textContent = T("koerper2.ma.bp");
    $("kmBpTx").textContent = st.bp ? T("koerper2.ma.bp") + " " + st.bp.sys + "/" + st.bp.dia + " · " + fdate(st.bp.datum) : T("koerper2.ma.bp.leer");
    $("kmBpGo").textContent = T("koerper2.ma.bp.link");
  }
  /* Reihe eines Schlüssels, neueste zuerst: [[datum, wert], …] */
  function series(k){ return st.rows.filter(function(r){ return isNum(r[k]); }).map(function(r){ return [r.datum, r[k]]; }); }
  function scans(){ return st.rows.filter(function(r){ return r.quelle === "dexa"; }); }

  /* ---------- Verlauf als kleine Linie ---------- */
  function chart(lines, label){
    var pts = []; lines.forEach(function(l){ l.pts.forEach(function(p){ pts.push(p); }); });
    if(pts.length < 2) return "";
    var W = 320, H = 100, L = 6, R = 6, Tp = 8, B = 18;
    var ds = pts.map(function(p){ return p[0]; }).sort(), d0 = ds[0], d1 = ds[ds.length - 1];
    var dd = function(a, b){ var pa = a.split("-"), pb = b.split("-"); return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 86400000); };
    var span = Math.max(1, dd(d0, d1));
    var vs = pts.map(function(p){ return p[1]; }), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    if(lo === hi){ lo -= 1; hi += 1; }
    var pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
    var X = function(d){ return L + (W - L - R) * dd(d0, d) / span; }, Y = function(v){ return Tp + (H - Tp - B) * (1 - (v - lo) / (hi - lo)); };
    var out = '<svg class="km-ch" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(label || "") + '">';
    out += '<line class="ax" x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '"/>';
    lines.forEach(function(l){
      var s = l.pts.slice().sort(function(a, b){ return a[0] < b[0] ? -1 : 1; });
      if(s.length > 1) out += '<polyline class="' + l.cls + '" points="' + s.map(function(p){ return X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1); }).join(" ") + '"/>';
      s.forEach(function(p){ out += '<circle class="' + (l.cls === "l1" ? "p1" : "p2") + '" cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="2.6"/>'; });
    });
    out += '<text x="' + L + '" y="' + (H - 4) + '">' + esc(fdate(d0)) + '</text><text x="' + (W - R) + '" y="' + (H - 4) + '" text-anchor="end">' + esc(fdate(d1)) + "</text></svg>";
    return out;
  }

  /* ---------- Maße: Liste ---------- */
  function groupSides(g){
    var sides = g.keys.map(function(k){ var s = series(k); return {k: k, last: s[0] || null, prev: s[1] || null}; });
    return sides.some(function(s){ return s.last; }) ? sides : null;
  }
  function cm(v){ return v == null ? "–" : num(v, 1); }
  function rowM(g){
    var sides = groupSides(g); if(!sides) return "";
    var pair = g.keys.length === 2;
    var latest = sides.filter(function(s){ return s.last; }).map(function(s){ return s.last[0]; }).sort().pop();
    /* Paare (links/rechts) zweizeilig mit Kurzzeichen L/R: eine Zeile „34,0 | 34,5 cm“ ließ der Textspalte bei 320 px nur ca. 60 px (Wortbruch) */
    var val = pair ? '<span class="pv"><span>' + esc(T("km.l") + " " + cm(sides[0].last && sides[0].last[1])) + '</span><span>' + esc(T("km.r") + " " + cm(sides[1].last && sides[1].last[1])) + " cm</span></span>"
      : esc(cm(sides[0].last[1]) + " cm");
    var delta = "";
    if(pair){
      var parts = [];
      sides.forEach(function(s, i){ if(s.last && s.prev) parts.push(T(i ? "km.r" : "km.l") + " " + signed(s.last[1] - s.prev[1], 1)); });
      if(parts.length) delta = T("km.delta", {d: parts.join(" · ") + " cm"});
    } else if(sides[0].prev) delta = T("km.delta", {d: signed(sides[0].last[1] - sides[0].prev[1], 1) + " cm"});
    return '<button type="button" class="row" data-g="' + g.k + '"><span class="row-ic">' + BL.ui.icon("koerper") + '</span><span class="row-t"><b>' + esc(T("km.u." + g.k)) + "</b><small>" +
      esc(fdate(latest) + (delta ? " · " + delta : "")) + '</small></span><span class="row-v">' + val + '</span><i class="chev" aria-hidden="true"></i></button>';
  }
  function calcHtml(){
    var h = st.prof && st.prof.groesse_cm, items = [];
    var dW = st.rows.filter(function(r){ return isNum(r.taille_cm) && isNum(r.hueften_cm); })[0];
    var dT = st.rows.filter(function(r){ return isNum(r.taille_cm); })[0];
    var whr = dW ? M.ratios(dW, h).whr : null, whtr = dT ? M.ratios(dT, h).whtr : null;
    if(whr != null) items.push([T("km.whr"), num(whr, 2), fdate(dW.datum)]);
    if(whtr != null) items.push([T("km.whtr"), num(whtr, 2), fdate(dT.datum)]);
    if(!items.length) return "";
    var ohneGr = dT && whtr == null ? '<p class="note" id="kmOhneGr">' + esc(T("km.rechen.ohne.groesse")) + "</p>" : "";
    return '<h3 id="kmCalcT">' + esc(T("km.rechen.titel")) + '</h3><dl class="km-kz">' + items.map(function(r){
      return "<div><dt>" + esc(r[0]) + '</dt><dd data-calc>' + esc(r[1]) + "<small>" + esc(r[2]) + "</small></dd></div>";
    }).join("") + "</dl>" + ohneGr + '<p class="note">' + esc(T("km.rechen.hinweis")) + "</p>";
  }

  /* ---------- Löschen (zweimal tippen, 4 s) ---------- */
  /* Bestätigung wird vorgelesen: aria-live am Knopf und aria-label mit dem Zusatz „Wirklich löschen?“ (vorher blieb das Label „… löschen“) */
  function armed(btn, idle, run){
    var t = null, label0 = btn.getAttribute("aria-label");
    btn.setAttribute("aria-live", "polite");
    function reset(){ btn.dataset.armed = ""; btn.classList.remove("arm"); btn.textContent = idle; if(label0 != null) btn.setAttribute("aria-label", label0); }
    btn.addEventListener("click", function(){
      if(btn.dataset.armed !== "1"){
        btn.dataset.armed = "1"; btn.classList.add("arm"); btn.textContent = T("km.loeschen.wirklich");
        if(label0 != null) btn.setAttribute("aria-label", label0 + ". " + T("km.loeschen.wirklich"));
        clearTimeout(t); t = setTimeout(reset, 4000);
        return;
      }
      clearTimeout(t); reset();
      run();
    });
  }
  async function doRemove(inp, h, scan){
    try{
      await M.remove(inp);
      var rest = scan && st.rows.some(function(r){ return r.datum === inp.datum && M.UMFANG_KEYS.some(function(k){ return isNum(r[k]); }); });
      h.close();
      if(BL.ui.toast) BL.ui.toast(T(rest ? "km.geloescht.rest" : "km.geloescht"), {kind: "ok"});
      await refresh();
    }catch(e){
      if(BL.ui.toast) BL.ui.toast(T("km.loeschen.fehler"), {kind: "bad"});
    }
  }

  /* ---------- Maße: Detail ---------- */
  function openGroup(k){
    var g = GROUPS.filter(function(x){ return x.k === k; })[0]; if(!g) return;
    var sides = groupSides(g); if(!sides) return;
    var pair = g.keys.length === 2, body = "";
    var val = pair ? cm(sides[0].last && sides[0].last[1]) + " | " + cm(sides[1].last && sides[1].last[1]) : cm(sides[0].last[1]);
    body += '<p class="km-val">' + esc(val) + " <small>cm" + (pair ? " " + esc(T("km.links") + " | " + T("km.rechts")) : "") + "</small></p>";
    if(pair && sides[0].last && sides[1].last) body += '<p class="km-sub">' + esc(T("km.diff.seiten", {d: num(Math.abs(sides[0].last[1] - sides[1].last[1]), 1)})) + "</p>";
    var lines = sides.map(function(s, i){ return {pts: series(s.k), cls: i ? "l2" : "l1"}; });
    var ch = chart(lines, T("km.chart", {t: T("km.u." + k)}));
    body += ch || '<p class="km-sub">' + esc(T("km.detail.keine")) + "</p>";
    if(ch && pair) body += '<div class="km-legend"><span><i style="background:var(--accent)"></i>' + esc(T("km.links")) + '</span><span><i style="background:var(--g1)"></i>' + esc(T("km.rechts")) + "</span></div>";
    var byDate = {};
    sides.forEach(function(s, i){ series(s.k).forEach(function(p){ (byDate[p[0]] = byDate[p[0]] || [null, null])[i] = p[1]; }); });
    var ds = Object.keys(byDate).sort().reverse().slice(0, 12);
    body += '<h4 class="km-h4">' + esc(T("km.detail.verlauf")) + '</h4><ul class="km-hist">' + ds.map(function(d){
      var v = byDate[d];
      return "<li><span>" + esc(fdate(d)) + "</span><b>" + esc(pair ? cm(v[0]) + " | " + cm(v[1]) : cm(v[0])) + ' cm</b><button type="button" class="btn ghost km-del" data-del-m="' + esc(d) +
        '" aria-label="' + esc(T("km.loeschen.aria", {was: T("km.u." + k), datum: fdate(d)})) + '">' + esc(T("km.loeschen")) + "</button></li>";
    }).join("") + "</ul>";
    BL.ui.sheet(root(), {title: T("km.u." + k), html: '<div class="km-form">' + body + "</div>", bind: function(b, h){
      b.querySelectorAll("[data-del-m]").forEach(function(btn){
        armed(btn, T("km.loeschen"), function(){ return doRemove({datum: btn.getAttribute("data-del-m"), keys: g.keys}, h, false); });
      });
    }});
  }

  /* ---------- DEXA: Liste und Detail ---------- */
  function headline(r){
    if(isNum(r.koerperfett_pct)) return numT(r.koerperfett_pct, 1) + " %";
    if(isNum(r.fettfreie_masse_kg)) return numT(r.fettfreie_masse_kg, 2) + " kg";
    if(isNum(r.bmd_gcm2)) return numT(r.bmd_gcm2, 3) + " g/cm²";
    return "–";
  }
  function fmtVal(k, v){ var u = unitOf(k); return numT(v, maxDec(k)) + (u ? " " + u : ""); }
  function rowD(r, i, list){
    var prev = list[i + 1], sub = [];
    if(r.anbieter) sub.push(r.anbieter);
    if(prev && isNum(r.koerperfett_pct) && isNum(prev.koerperfett_pct)) sub.push(T("km.dexa.delta", {d: signed(r.koerperfett_pct - prev.koerperfett_pct, 1) + " %"}));
    return '<button type="button" class="row" data-scan="' + esc(r.id) + '"><span class="row-ic">' + BL.ui.icon("koerper") + '</span><span class="row-t"><b>' + esc(fdate(r.datum)) + "</b>" +
      (sub.length ? "<small>" + esc(sub.join(" · ")) + "</small>" : "") + '</span><span class="row-v">' + esc(headline(r)) + '</span><i class="chev" aria-hidden="true"></i></button>';
  }
  function openScan(id){
    var list = scans(), i = -1;
    list.forEach(function(r, n){ if(r.id === id) i = n; });
    if(i < 0) return;
    var r = list[i], prev = list[i + 1], body = "";
    if(r.anbieter) body += '<p class="km-sub">' + esc(T("km.f.anbieter") + ": " + r.anbieter) + "</p>";
    var shown = 0;
    DX_SEC.forEach(function(sec){
      var items = sec.keys.filter(function(k){ return isNum(r[k]); });
      var vis = sec.k === "regional" && isNum(r.viszeralfett_wert);
      if(!items.length && !vis) return;
      shown++;
      body += '<h4 class="km-h4">' + esc(T("km.dexa.sec." + sec.k)) + '</h4><dl class="km-kz">' + items.map(function(k){
        var d = prev && isNum(prev[k]) ? r[k] - prev[k] : null, u = unitOf(k);
        return "<div><dt>" + esc(T("km.k." + k)) + '</dt><dd data-k="' + k + '">' + esc(fmtVal(k, r[k])) +
          (d != null ? "<small>" + esc(T("km.dexa.delta", {d: signed(d, maxDec(k)) + (u ? " " + u : "")})) + "</small>" : "") + "</dd></div>";
      }).join("") + (vis ? "<div><dt>" + esc(T("km.k.viszeralfett_wert")) + "</dt><dd>" + esc(numT(r.viszeralfett_wert, 2) + (r.viszeralfett_einheit ? " " + (r.viszeralfett_einheit === "cm2" ? "cm²" : r.viszeralfett_einheit === "level" ? T("km.level") : r.viszeralfett_einheit) : "")) + "</dd></div>" : "") + "</dl>";
    });
    if(!shown) body += '<p class="km-sub">' + esc(T("km.dexa.keine.werte")) + "</p>";
    body += '<p class="km-sub">' + esc(prev ? T("km.dexa.vorher", {datum: fdate(prev.datum)}) : T("km.dexa.erster")) + "</p>";
    if(r.notiz) body += '<p class="km-sub">' + esc(r.notiz) + "</p>";
    body += '<p class="note">' + esc(T("km.fuss")) + '</p><button type="button" class="btn ghost wide" id="kmMore">' + esc(T("km.dexa.ergaenzen")) + '</button><button type="button" class="btn ghost wide km-del-scan" id="kmDelScan">' + esc(T("km.scan.loeschen")) + "</button>";
    BL.ui.sheet(root(), {title: fdate(r.datum), html: '<div class="km-form">' + body + "</div>", bind: function(b, h){
      b.querySelector("#kmMore").addEventListener("click", function(){ h.close(); openDexa(r.datum); });
      var dbtn = b.querySelector("#kmDelScan");
      armed(dbtn, T("km.scan.loeschen"), function(){ return doRemove({datum: r.datum, dexa: true}, h, true); });
    }});
  }

  /* ---------- Formulare ---------- */
  function fld(id, label, o){
    o = o || {};
    return '<div class="field"><label for="' + id + '">' + esc(label) + '</label><input id="' + id + '" class="input" type="' + (o.type && o.type !== "free" ? o.type : "text") + '"' +
      (o.type === "date" || o.type === "free" ? "" : ' inputmode="' + (o.neg ? "text" : "decimal") + '" autocomplete="off"') + (o.val != null ? ' value="' + esc(o.val) + '"' : "") +
      (o.max ? ' max="' + esc(o.max) + '"' : "") + (o.maxlen ? ' maxlength="' + o.maxlen + '"' : "") + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") + "></div>";
  }
  function sheetWith(title, html, wire){
    return BL.ui.sheet(root(), {title: title, html: '<div class="km-form">' + html + '<div class="msg warn" id="kmM" role="alert" hidden></div><button class="btn primary wide" type="button" id="kmSave">' + esc(T("km.speichern")) + "</button></div>", bind: function(body, h){
      var q = function(id){ return body.querySelector("#" + id); };
      var save = q("kmSave"), m = q("kmM");
      var ctl = {q: q, msg: function(t){ m.textContent = t || ""; m.hidden = !t; }};
      save.addEventListener("click", async function(){
        ctl.msg("");
        try{
          var inp = ctl.collect();
          if(inp == null) return;
          save.disabled = true;
          await M.save(inp);
          h.close(); if(BL.ui.toast) BL.ui.toast(T("km.gespeichert"), {kind: "ok"});
        }catch(err){ ctl.msg(String((err && err.message) || err)); }
        finally{ save.disabled = false; }
      });
      wire(ctl, body, h);
    }});
  }
  /* Liest die Felder keys (Eingabe-ID kmF_<schlüssel>) und prüft sie gegen den Bereich; null und Fehlertext bei Verstoß */
  function collectFelder(ctl, keys, labelOf){
    var felder = {};
    for(var i = 0; i < keys.length; i++){
      var k = keys[i], el = ctl.q("kmF_" + k), raw = el ? el.value.trim() : "";
      if(!raw) continue;
      var v = parse(raw), r = rng(k);
      if(v == null || v < r[0] || v > r[1]){
        ctl.msg(T("km.err.bereich", {a: labelOf(k), lo: String(r[0]), hi: String(r[1])}));
        if(el) el.focus();
        return null;
      }
      felder[k] = v;
    }
    if(!Object.keys(felder).length){ ctl.msg(T("km.err.leer")); return false; }
    return felder;
  }
  function lastPh(k){ var s = series(k)[0]; return s ? num(s[1], isScore(k) ? 2 : /_cm$/.test(k) ? 1 : maxDec(k)) : ""; }

  function grOk(){ var h = st.prof && st.prof.groesse_cm; if(!isNum(h)){ try{ h = (BL.config.get().profile || {}).groesse_cm; }catch(e){} } return isNum(h); }
  function labelMass(k){
    for(var i = 0; i < GROUPS.length; i++){
      var g = GROUPS[i], j = g.keys.indexOf(k);
      if(j >= 0) return T("km.u." + g.k) + (g.keys.length === 2 ? " " + T(j ? "km.rechts" : "km.links") : "");
    }
    return k;
  }
  /* pre: {felder, n, zoll} aus dem Import (Text oder Screenshot): Felder vorbelegt, gespeichert wird erst mit „Speichern“ */
  function openMasse(pre){
    pre = pre && pre.felder ? pre : null;
    var singles = GROUPS.filter(function(g){ return g.keys.length === 1; }), pairs = GROUPS.filter(function(g){ return g.keys.length === 2; });
    var f = function(k){ return fld("kmF_" + k, labelMass(k) + " (cm)", {ph: lastPh(k), val: pre && isNum(pre.felder[k]) ? num(pre.felder[k], 1) : null}); };
    var preNote = pre ? '<p class="note km-pre" id="kmPre">' + esc(T("km.imp.geprueft", {n: String(pre.n)}) + (pre.zoll ? " " + T("km.imp.zoll") : "")) + "</p>" : "";
    var html = preNote + fld("kmD", T("km.f.datum"), {type: "date", val: ymd(), max: ymd()}) + '<p class="note">' + esc(T("km.hinweis.masse")) + "</p>" +
      '<details class="bl2-fold km-wo-f"><summary><span>' + esc(T("km.fig.wo")) + '</span><i class="bl2-chev" aria-hidden="true"></i></summary><div class="bl2-fold-b">' + woHtml() + "</div></details>" +
      '<div class="km-2">' + singles.map(function(g){ return f(g.keys[0]); }).join("") + "</div>" +
      pairs.map(function(g){ return '<div class="km-2">' + g.keys.map(f).join("") + "</div>"; }).join("") + '<p class="note">' + esc(T("km.ph.hinweis")) + "</p>" +
      /* Körpergröße (Profil) für Taille/Größe: nur solange sie fehlt; geändert wird sie sonst in Profil bzw. Longevity */
      (grOk() ? "" : fld("kmGr", T("km.f.groesse") + " (cm)", {ph: "180"}) + '<p class="note">' + esc(T("km.f.groesse.hinweis")) + "</p>");
    return sheetWith(T("km.add.masse"), html, function(ctl){
      ctl.collect = function(){
        var datum = (ctl.q("kmD").value || "").trim();
        if(!datum){ ctl.msg(T("km.err.datum")); return null; }
        var grEl = ctl.q("kmGr"), grRaw = grEl ? grEl.value.trim() : "", gr = grRaw ? parse(grRaw) : null;
        if(grRaw && (gr == null || gr < 100 || gr > 250)){ ctl.msg(T("km.err.bereich", {a: T("km.f.groesse"), lo: "100", hi: "250"})); grEl.focus(); return null; }
        var keys = []; GROUPS.forEach(function(g){ g.keys.forEach(function(k){ keys.push(k); }); });
        var felder = collectFelder(ctl, keys, labelMass);
        if(!felder) return null;
        if(gr != null){
          try{ var cur = BL.config.get().profile || {}; BL.config.patch({profile: Object.assign({}, cur, {groesse_cm: Math.round(gr * 10) / 10})}).catch(function(e){ console.warn("Körpergröße:", e); }); }
          catch(e){ console.warn("Körpergröße:", e); }
        }
        return {art: "koerperzusammensetzung", datum: datum, felder: felder};
      };
    });
  }
  function openDexa(datum){
    var f = function(k){
      var u = unitOf(k);
      return fld("kmF_" + k, T("km.k." + k) + (u ? " (" + u + ")" : ""), {ph: "", neg: isScore(k)});
    };
    var html = '<div class="km-2">' + fld("kmD", T("km.f.datum"), {type: "date", val: datum || ymd(), max: ymd()}) + fld("kmAnb", T("km.f.anbieter"), {type: "free", maxlen: 60, ph: T("km.f.anbieter.ph")}) + "</div>" +
      DX_SEC.map(function(sec){ return '<h4 class="km-h4">' + esc(T("km.dexa.sec." + sec.k)) + '</h4><div class="km-2">' + sec.keys.map(f).join("") + "</div>"; }).join("") +
      fld("kmNotiz", T("km.f.notiz"), {type: "free", maxlen: 300}) + '<p class="note">' + esc(T("km.dexa.anl")) + "</p>";
    return sheetWith(T("km.add.dexa"), html, function(ctl){
      ctl.collect = function(){
        var d = (ctl.q("kmD").value || "").trim();
        if(!d){ ctl.msg(T("km.err.datum")); return null; }
        var keys = []; DX_SEC.forEach(function(s){ s.keys.forEach(function(k){ keys.push(k); }); });
        var felder = collectFelder(ctl, keys, function(k){ return T("km.k." + k); });
        if(!felder) return null;
        var inp = {art: "koerperzusammensetzung", datum: d, felder: felder, quelle: "dexa"};
        var a = ctl.q("kmAnb").value.trim(), n = ctl.q("kmNotiz").value.trim();
        if(a) inp.anbieter = a;
        if(n) inp.notiz = n;
        return inp;
      };
    });
  }

  /* ---------- Zeichnen ---------- */
  function sel(name){ try{ BL.ui.panels(root(), "km").select(name); }catch(e){} }
  function render(){
    $("kmSeg").setAttribute("aria-label", T("km.seg.aria"));
    $("kmSegM").textContent = T("km.seg.masse");
    $("kmSegD").textContent = T("km.seg.dexa");
    try{   /* Beta-Marke (core/22-beta.js): fest im Segment-Knopf, als Knopf oben im DEXA-Panel */
      if(BL.beta && BL.beta.ist("koerpermasse:dexa")){
        $("kmSegD").insertAdjacentHTML("beforeend", BL.beta.html());
        var bz = $("kmBetaD"), bh = BL.beta.zeileHtml();
        if(bz && bz.__betaHtml !== bh){ bz.innerHTML = bh; bz.__betaHtml = bh; BL.beta.binde(bz, root()); }
      }
    }catch(e){ console.error(e); }
    $("kmHintM").textContent = T("km.hinweis.masse");
    $("kmAddM").textContent = T("km.add.masse");
    $("kmAddD").textContent = T("km.add.dexa");
    $("kmFuss").textContent = T("km.fuss");
    $("kmPdfT").textContent = T("km.dexa.pdf.titel");
    $("kmPdfTx").textContent = T("km.dexa.pdf");
    $("kmPdfGo").textContent = T("km.dexa.pdf.go");
    try{ BL.ui.setAction(root(), {icon: "plus", label: T("km.add.aria"), onTap: function(){ if(BL.ui.selected("km") === "dexa") openDexa(); else openMasse(); }}); }catch(e){}
    $("kmImpM").textContent = T("km.imp.knopf");
    renderFig();
    var rowsM = GROUPS.map(rowM).join("");
    $("kmMRows").innerHTML = rowsM;
    $("kmLeerM").hidden = !!rowsM; $("kmLeerM").textContent = T("km.leer.masse");
    var calc = calcHtml(), cs = $("kmCalc");
    cs.innerHTML = calc; cs.hidden = !calc;
    renderKopf();
    var sc = scans();
    $("kmDRows").innerHTML = sc.map(rowD).join("");
    $("kmLeerD").hidden = !!sc.length; $("kmLeerD").textContent = T("km.leer.dexa");
  }
  $("kmAddM").addEventListener("click", function(){ openMasse(); });
  $("kmImpM").addEventListener("click", function(){ openImport(); });
  $("kmWo").addEventListener("click", function(){ openWo(); });
  $("kmFigG").addEventListener("click", function(e){
    var b = e.target.closest && e.target.closest("[data-fg]"); if(!b) return;
    var g = groupOf(b.getAttribute("data-fg"));
    if(g && groupSides(g)) openGroup(g.k); else openMasse();
  });
  $("kmAddD").addEventListener("click", function(){ openDexa(); });
  $("kmMRows").addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-g]"); if(b) openGroup(b.getAttribute("data-g")); });
  $("kmDRows").addEventListener("click", function(e){ var b = e.target.closest && e.target.closest("[data-scan]"); if(b) openScan(b.getAttribute("data-scan")); });
  $("kmBpGo").addEventListener("click", function(){ BL.nav.go("koerper", {sub: "daten"}); });
  $("kmPdfGo").addEventListener("click", function(){ BL.nav.go("coach", {prompt: T("km.dexa.pdf.prompt")}); });

  /* ---------- Start und Ereignisse ---------- */
  async function refresh(){
    try{ await load(); await loadKopf(); $("status").classList.add("hidden"); }
    catch(e){ console.warn("Körpermaße:", e); var s = $("status"); s.textContent = T("km.status.fehler"); s.classList.remove("hidden"); }
    render();
  }
  render();
  refresh();
  BL.on("messung", function(){ refresh(); });
  BL.on("import", function(){ refresh(); });
  BL.on("lang", function(){ render(); });
  var cfgT = null;
  BL.on("config", function(){ clearTimeout(cfgT); cfgT = setTimeout(refresh, 120); });   /* Größe im Profil ändert Taille/Größe */
  /* Hub Körper → Maße: pz meldet „km:add“ nach dem Wechsel auf den Reiter (km startet erst mit dem Reiter und verpasst sonst das view:sub) */
  BL.on("km:add", function(what){
    refresh().then(function(){
      if(what === "dexa"){ sel("dexa"); openDexa(); } else { sel("masse"); openMasse(); }
    });
  });
  BL.on("view", function(tok, o){
    if(tok !== "koerpermasse") return;
    refresh().then(function(){
      if(o && o.sub === "dexa") sel("dexa"); else if(o && o.sub === "masse") sel("masse");
      if(o && o.add === "masse"){ sel("masse"); openMasse(); }
      else if(o && o.add === "dexa"){ sel("dexa"); openDexa(); }
    });
  });
})();
