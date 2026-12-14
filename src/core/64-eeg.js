/* ===================================================================
   EEG (Muse) – Anmeldung des Bereichs „eeg“ (Modul eg), Zeile in Profil & Mehr, Eintrag im „+“ von Körper.
   Muster: AREAS in 89-ext-longevity.js. Sitzungen liegen in eeg_sitzungen/<datum>T<HHMM> (Modul src/modules/eg).
   Selbst erfasste Daten, keine ärztliche Bewertung.
   Schlafnächte (Muse S, Zusammenfassung der Muse-App): Dokument mit art "schlaf" und Unterobjekt schlaf (Plan EEG-Schlaf 1.2). BL.eegNight hält die gemeinsame
   Logik (Eingabeprüfung/Dokument, Vergleich mit Fitbit/Withings, Zeile im Schlaf-Panel); das Formular und die Listen liegen im Modul eg.
   =================================================================== */
(function(){
  "use strict";
  var T = function(k, p){ try{ return BL.t(k, p); }catch(e){ return k; } };
  var COLL = "eeg_sitzungen";

  function reg(translated){
    try{ BL.nav.register({pane: "eg", token: "eeg", tab: "profil", title: translated ? T("eeg.nav") : "EEG (Muse)", hub: "koerper"}); }catch(e){ console.error("Bereich eeg:", e); }
  }
  reg(false);
  if(BL.i18n && BL.i18n.whenReady) BL.i18n.whenReady(function(){ reg(true); });


  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function ymd(d){ return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function addDays(s, n){ var p = String(s).split("-").map(Number), d = new Date(p[0], p[1] - 1, p[2] + n); return ymd(d); }
  function isNum(x){ return typeof x === "number" && isFinite(x); }
  function r1(x){ return Math.round(x * 10) / 10; }

  /* ---------- Schlafnacht: Prüfung und Dokument ---------- */
  var K = {MIN_BETT: 60, MAX_BETT: 960, MAX_PHASE: 900, MIN_SCHLAF: 60, ABW_MIN: 15, C: 10, MAX_FAKTOR: 3, FENSTER_TAGE: 14};
  /* Dezimalzahl aus Eingabe: "" -> null, "57,5" / "57.5" / 57.5 -> Zahl, alles andere -> NaN */
  function dez(v){
    if(v == null) return null;
    if(typeof v === "number") return isFinite(v) && v >= 0 ? v : NaN;
    var t = String(v).trim(); if(t === "") return null;
    return /^\d+(?:[.,]\d+)?$/.test(t) ? parseFloat(t.replace(",", ".")) : NaN;
  }
  function hmOk(s){ return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
  function dayOk(s){ return typeof s === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.test(s) && ymd(new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))) === s; }
  /* Start-Tag: Aufwachtag - 1, wenn die Startstunde >= 12 ist, sonst der Aufwachtag (Ortszeit) */
  function zeiten(tag, start, ende){
    if(!dayOk(tag) || !hmOk(start) || !hmOk(ende)) return null;
    var sh = +start.slice(0, 2), startTag = sh >= 12 ? addDays(tag, -1) : tag;
    var sp = startTag.split("-").map(Number), ep = tag.split("-").map(Number);
    var s = new Date(sp[0], sp[1] - 1, sp[2], sh, +start.slice(3, 5), 0).getTime(), e = new Date(ep[0], ep[1] - 1, ep[2], +ende.slice(0, 2), +ende.slice(3, 5), 0).getTime();
    return {startTag: startTag, start: s, ende: e, bett: Math.round((e - s) / 60000)};
  }
  function fmtHM(min){
    var m = Math.round(min), h = Math.floor(m / 60);
    return h > 0 ? T("eeg.n.hm", {h: h, m: m % 60}) : T("eeg.min", {n: m});
  }
  /* inp: {tag, start, ende, wach, rem, leicht, tief, hilfe?, score?, intensitaet?, stille?, hf_mittel?, hf_min?, pos?:{aufrecht,links,ruecken,rechts,bauch}, geraet?, notiz?, quelle?}
     -> {ok:true, id, doc, hinweis:{bett, summe}|null} | {ok:false, err:"tag"|"zeiten"|"zukunft"|"bett"|"phasen"|"summe"|"bereich", f?, min?, max?} */
  function build(inp, o){
    inp = inp || {}; o = o || {};
    var now = isNum(o.now) ? o.now : Date.now(), today = ymd(new Date(now));
    if(!dayOk(inp.tag) || inp.tag < "2000-01-01") return {ok: false, err: "tag"};
    if(inp.tag > today) return {ok: false, err: "zukunft"};
    var z = zeiten(inp.tag, inp.start, inp.ende);
    if(!z) return {ok: false, err: "zeiten"};
    if(z.ende > now + 60000) return {ok: false, err: "zukunft"};
    if(z.bett < K.MIN_BETT || z.bett > K.MAX_BETT) return {ok: false, err: "bett"};
    var ph = {};
    var bad = ["wach", "rem", "leicht", "tief"].some(function(k){ var v = dez(inp[k]); if(v == null || !isFinite(v) || v > K.MAX_PHASE) return true; ph[k] = r1(v); return false; });
    if(bad) return {ok: false, err: "phasen"};
    var schlaf = r1(ph.rem + ph.leicht + ph.tief);
    if(schlaf < K.MIN_SCHLAF) return {ok: false, err: "summe"};
    var sl = {aufwachtag: inp.tag, start: z.start, ende: z.ende, bett_min: z.bett, schlaf_min: schlaf, tief: ph.tief, rem: ph.rem, leicht: ph.leicht, wach: ph.wach};
    var fehler = null;
    function opt(key, label, v, min, max, tgt, dst){
      if(fehler) return; var n = dez(v); if(n == null) return;
      if(!isFinite(n) || n < min || n > max){ fehler = {ok: false, err: "bereich", f: label, min: min, max: max}; return; }
      (tgt || sl)[dst || key] = r1(n);
    }
    opt("hilfe_min", "eeg.n.hilfe", inp.hilfe, 0, K.MAX_BETT);
    opt("score", "eeg.n.score", inp.score, 0, 100);
    opt("intensitaet", "eeg.n.intensitaet", inp.intensitaet, 0, 100);
    opt("stille_pct", "eeg.n.stille", inp.stille, 0, 100);
    opt("hf_mittel", "eeg.n.hf_mittel", inp.hf_mittel, 30, 200);
    opt("hf_min", "eeg.n.hf_min", inp.hf_min, 30, 200);
    var pos = {}, pin = inp.pos || {};
    ["aufrecht", "links", "ruecken", "rechts", "bauch"].forEach(function(k){ opt(k, "eeg.n.pos_" + k, pin[k], 0, K.MAX_BETT, pos); });
    if(fehler) return fehler;
    if(Object.keys(pos).length) sl.position = pos;
    var hh = p2(+inp.start.slice(0, 2)) + ":" + inp.start.slice(3, 5);
    var ger = inp.geraet === "muse2" || inp.geraet === "muse_s" ? inp.geraet : "";
    var doc = {datum: z.startTag, zeit: hh, t: z.start, dauer_min: z.bett, art: "schlaf", quelle: inp.quelle === "coach" ? "coach" : "manuell", geraet: ger};
    var note = typeof inp.notiz === "string" ? inp.notiz.trim() : ""; if(note) doc.notiz = note.slice(0, 500);
    doc.schlaf = sl;
    var summe = r1(ph.wach + schlaf);
    return {ok: true, id: z.startTag + "T" + hh.replace(":", ""), doc: doc, hinweis: Math.abs(z.bett - summe) > K.ABW_MIN ? {bett: z.bett, summe: summe} : null};
  }
  function isNight(d){ return !!d && d.art === "schlaf" && !!d.schlaf && isNum(d.schlaf.tief) && typeof d.schlaf.aufwachtag === "string"; }

  /* ---------- Vergleich mit Fitbit/Withings derselben Nacht ---------- */
  async function recent(db, coll, field, cutoff, lim){
    var c = db.collection(coll);
    function rows(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
    try{ return rows(await c.where(field, ">=", cutoff).limit(lim || 100).get()); }
    catch(e){ return rows(await c.orderBy(field, "desc").limit(lim || 100).get()).filter(function(r){ return String(r[field] || "") >= cutoff; }); }
  }
  /* Gerätenächte (pickSleep) für einen Aufwachtag */
  async function pickDay(db, tag){
    var list;
    try{ var sn = await db.collection("hc_schlaf").where("datum", "==", tag).get(); list = sn.docs.filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
    catch(e){ list = (await recent(db, "hc_schlaf", "datum", tag, 200)).filter(function(r){ return r.datum === tag; }); }
    var pk = BL.healthMap && BL.healthMap.pickSleep ? BL.healthMap.pickSleep(list) : {};
    return pk[tag] || null;
  }
  function devView(x){
    if(!x) return null;
    var bett = isNum(x.bett_min) ? x.bett_min : (isNum(x.start) && isNum(x.ende) ? Math.round((x.ende - x.start) / 60000) : null);
    return {tief: isNum(x.tief) ? x.tief : null, rem: isNum(x.rem) ? x.rem : null, leicht: isNum(x.leicht) ? x.leicht : null, wach: isNum(x.wach) ? x.wach : null, schlaf: isNum(x.schlaf) ? x.schlaf : null, bett: bett};
  }
  /* -> {fitbit:view|null, withings:view|null, kal:{fitbit:{ein, grund}|undefined, withings}|null}; grund: ueberlappung|luecke|keinWert|alt|faktor|zukurz */
  async function compare(id, doc, db){
    db = db || await BL.store("");
    var tag = doc.schlaf.aufwachtag, pk = await pickDay(db, tag), out = {fitbit: null, withings: null, kal: null};
    if(!pk) return out;
    out.fitbit = devView(pk.alt && pk.alt.fitbit); out.withings = devView(pk.alt && pk.alt.withings);
    if(typeof BL.sleepEeg === "undefined" || !BL.sleepEeg) return out;
    try{
      var en = BL.sleepEeg.nights([Object.assign({id: id}, doc)]), kk = BL.sleepEeg.K || {}, mx = kk.MAX_FAKTOR || K.MAX_FAKTOR, c = kk.C_MIN || K.C, today = ymd(new Date());
      var kal = {}, any = false;
      ["fitbit", "withings"].forEach(function(dev){
        if(!pk.alt || !pk.alt[dev]) return;
        var r;
        if(!Object.keys(en).length) r = {ein: false, grund: "zukurz"};
        else{
          var pr = BL.sleepEeg.pairs(en, [pk], dev, today);
          if(pr && pr.paare && pr.paare.length) r = Math.abs(pr.paare[0].ln) > Math.log(mx) ? {ein: false, grund: "faktor"} : {ein: true};
          else{
            var g = ["ueberlappung", "luecke", "keinWert", "alt"].filter(function(k){ return pr && pr.ausgeschlossen && pr.ausgeschlossen[k] > 0; })[0] || "keinWert";
            r = {ein: false, grund: g};
          }
        }
        kal[dev] = r; any = true;
      });
      if(any) out.kal = kal;
      out.c = c;
    }catch(e){ console.warn("EEG-Vergleich:", e); out.kal = null; }
    return out;
  }

  BL.eegNight = {K: K, dez: dez, zeiten: zeiten, build: build, isNight: isNight, fmtHM: fmtHM, compare: compare, addDays: addDays, ymd: ymd};

  var last = "", timer = null, rowNight = null;
  async function refresh(){
    var rn = null;
    try{
      var db = await BL.store("");
      var docs = (await db.collection(COLL).get()).docs, best = "", cut = addDays(ymd(new Date()), -K.FENSTER_TAGE);
      docs.forEach(function(x){
        var d = x.data() || {}, ds = d.datum || String(x.id).slice(0, 10); if(ds > best) best = ds;
        if(isNight(d) && d.schlaf.aufwachtag >= cut && (!rn || d.schlaf.aufwachtag > rn.doc.schlaf.aufwachtag || (d.schlaf.aufwachtag === rn.doc.schlaf.aufwachtag && x.id > rn.id))) rn = {id: x.id, doc: d};
      });
      last = best;
    }catch(e){ last = ""; }
    var changed = (rn ? rn.id : "") !== (rowNight ? rowNight.id : "") || JSON.stringify(rn && rn.doc) !== JSON.stringify(rowNight && rowNight.doc);
    rowNight = rn;
    try{ BL.emit("ext:profil:rows", null); if(changed) BL.emit("ext:koerper:schlaf:rows", null); }catch(e){}
  }
  function later(){ clearTimeout(timer); timer = setTimeout(refresh, 80); }
  BL.on("app:ready", function(){ refresh(); });
  ["eeg", "import", "data:imported"].forEach(function(ev){ BL.on(ev, later); });
  BL.on("view", function(tok){ if(tok === "profil" || tok === "koerper") later(); });

  BL.ui.ext.add("profil:rows", {id: "eeg", bereich: "health", order: 68, icon: "longevity", label: function(){ return T("eeg.nav"); },
    sub: function(){
      var d = last; if(!d) return T("eeg.row.leer");
      var f = d; try{ f = BL.i18n.date(d, "short"); }catch(e){}
      return T("eeg.row.zuletzt", {datum: f});
    }, goto: "eeg"});
  BL.ui.ext.add("koerper:plus", {id: "eeg-schlaf", bereich: "health", order: 56, icon: "longevity", label: function(){ return T("eeg.plus.schlaf"); }, onTap: function(){ BL.nav.go("eeg", {add: "schlaf"}); }});

  /* Zeile im Schlaf-Panel (Gastgeber pz): letzte Muse-Nacht der letzten 14 Tage neben den Tiefschlafminuten der Geräte; ohne Nacht entfällt der Eintrag */
  function numFmt(x){ try{ return BL.i18n.num(x, {d: x % 1 ? 1 : 0}); }catch(e){ return String(x); } }
  async function nightRowHtml(){
    var rn = rowNight, esc = BL.ui.esc;
    if(!rn) return '<button class="row" type="button" data-ext-tap data-eeg-row><span class="row-ic">' + BL.ui.icon("longevity") + '</span><span class="row-t"><b>' + esc(T("eeg.row.nacht")) + BL.beta.html() + "</b><small>" + esc(T("eeg.row.leer") + " · " + T("eeg.plus.schlaf")) + '</small></span><i class="chev" aria-hidden="true"></i></button>';
    var sl = rn.doc.schlaf, f = sl.aufwachtag;
    try{ f = BL.i18n.date(f, "short"); }catch(e){}
    var parts = [T("eeg.row.nacht.sub", {datum: f, tief: numFmt(sl.tief)})];
    try{
      var pk = await pickDay(await BL.store(""), sl.aufwachtag);
      [["fitbit", "Fitbit"], ["withings", "Withings"]].forEach(function(g){ var v = pk && pk.alt && pk.alt[g[0]]; if(v && isNum(v.tief)) parts.push(T("eeg.row.geraet", {g: g[1], n: numFmt(v.tief)})); });
    }catch(e){}
    return '<button class="row" type="button" data-ext-tap data-eeg-row><span class="row-ic">' + BL.ui.icon("longevity") + '</span><span class="row-t"><b>' + esc(T("eeg.row.nacht")) + BL.beta.html() + "</b><small>" + esc(parts.join(" · ")) + '</small></span><i class="chev" aria-hidden="true"></i></button>';
  }
  BL.ui.ext.add("koerper:schlaf:rows", {id: "eeg-nacht", bereich: "health", order: 20, html: nightRowHtml,
    onTap: function(){ if(rowNight) BL.nav.go("eeg", {detail: rowNight.id}); else BL.nav.go("eeg", {add: "schlaf"}); }});
})();
