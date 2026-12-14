/* ===================================================================
   BL.essenscode – Essens-Codes: QR-Code für ein Lieblingsessen erzeugen, drucken, scannen, eintragen (docs/PLAN-ESSENSCODES.md).
   Reiner Kern plus dünne Anbindung an den Speicher; die Oberfläche steht in 97-essenscode-ui.js.

   Ein Code ist ein gespeicherter Schnell-Eintrag mit Namen: er_codes/<id> = {name, items:[{ref, name, f, menge_text}], mahlzeit, erstellt, geaendert, scans, zuletzt}.
   Im QR-Code steht nur der Text BASELINE:ESSEN:<id> (id: 8 Zeichen aus 2-9 und A-Z ohne I und O). Keine Nährwerte, keine persönlichen Daten.

   Schnittstelle (BL.essenscode)
     neueId()                 -> "K7M2QX9A"
     text(id)                 -> "BASELINE:ESSEN:K7M2QX9A"
     lies(text)               -> {ok:true, id} | {ok:false, grund:"leer"|"fremd"}
     matrix(text)             -> Array<Array<boolean>>  (Fehlerkorrektur M, ohne Rand)
     svg(text, {name, rand})  -> SVG-Zeichenkette, schwarz auf weiß, Rand 4 Module, role="img", Name im aria-label
     ausBild(bild)            -> Promise<string|null>   Blob, {base64, mime}, Data-URL, ImageBitmap oder Bildelement; BarcodeDetector (qr_code), sonst jsQR
     speichere(code) / liste() / hole(id) / loesche(id) / umbenennen(id, name)
     warnungen(code)          -> Promise<[{name, texte:[...]}]>  dieselbe Warnregel wie „Schnell erfassen“ (Allergene, Ernährungsform, Konzepte, Abneigungen)
     fehlend(code)            -> Promise<Zahl>   Lebensmittel des Codes, die es nicht mehr gibt (Q11)
     trageEin(id, {nochmal, trotzdem}) -> Promise<{ok:true, name, id, undo()} | {ok:false, grund:"unbekannt"|"sperre"|"wiederholt"|"warnung"|"fehler", warnungen?}>
     blatt(codes, {lang})     -> HTML des Druckblatts (A4, 3 mal 4 Codes je Seite, keine Skripte)
   Geschrieben wird nur über das Werkzeug log_meal (BL.guard.wrapTools), genau wie in „Schnell erfassen“ (Rückgängig inklusive).
   =================================================================== */
BL.essenscode = (function(){
  "use strict";
  var COLL = "er_codes", PREFIX = "BASELINE:ESSEN:", ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ", ID_LEN = 8, MAX_ITEMS = 20, NAME_MAX = 60;
  var LOCK_MS = 1500, REPEAT_MS = 120000;
  var ID_RE = /^[2-9A-HJ-NP-Z]{8}$/;
  var hooks = {now: null};
  var last = {}, pending = {};   /* id -> Zeitpunkt der letzten Annahme (Sperre Q8) */

  /* Sperrzeiten laufen auf der monotonen Uhr (performance.now): eine verstellte Systemuhr kann die Sperre weder verlängern noch aufheben */
  function mono(){ if(hooks.now) return hooks.now(); try{ if(typeof performance !== "undefined" && performance.now) return performance.now(); }catch(e){} return Date.now(); }
  function iso(){ return new Date().toISOString(); }
  function T(key, params, de){
    var s = key;
    try{ if(BL.t) s = BL.t(key, params); }catch(e){}
    if(s && s !== key) return s;
    s = String(de == null ? key : de);
    if(params) Object.keys(params).forEach(function(k){ s = s.split("{" + k + "}").join(String(params[k])); });
    return s;
  }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function txt(v, max){ return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
  function libs(){ try{ return (typeof window !== "undefined" && window.__blLibs) || {}; }catch(e){ return {}; } }
  async function db(){ return BL.store(""); }

  /* ---------- Id, Text, Lesen (Q2) ---------- */
  function neueId(){
    var out = "", i, b = null;
    try{ b = new Uint8Array(ID_LEN); (typeof crypto !== "undefined" ? crypto : window.crypto).getRandomValues(b); }catch(e){ b = null; }
    for(i = 0; i < ID_LEN; i++) out += ALPHA.charAt((b ? b[i] : Math.floor(Math.random() * 256)) & 31);
    return out;
  }
  function text(id){ return PREFIX + id; }
  function lies(t){
    var s = typeof t === "string" ? t.trim() : "";
    if(!s) return {ok: false, grund: "leer"};
    if(s.indexOf(PREFIX) !== 0) return {ok: false, grund: "fremd"};
    var id = s.slice(PREFIX.length);
    return ID_RE.test(id) ? {ok: true, id: id} : {ok: false, grund: "fremd"};
  }

  /* ---------- Zeichnen (Q4) ---------- */
  function matrix(t){
    var L = libs(); if(!L.qrcode) throw new Error("qrcode fehlt");
    var qr = L.qrcode(0, "M");
    qr.addData(String(t), /^[0-9A-Z $%*+\-.\/:]+$/.test(t) ? "Alphanumeric" : "Byte");
    qr.make();
    var n = qr.getModuleCount(), m = [], r, c;
    for(r = 0; r < n; r++){ var row = []; for(c = 0; c < n; c++) row.push(!!qr.isDark(r, c)); m.push(row); }
    return m;
  }
  function svg(t, opt){
    opt = opt || {};
    var m = matrix(t), n = m.length, q = typeof opt.rand === "number" ? opt.rand : 4, size = n + 2 * q, d = "", r, c;
    for(r = 0; r < n; r++){
      c = 0;
      while(c < n){
        if(!m[r][c]){ c++; continue; }
        var s = c; while(c < n && m[r][c]) c++;
        d += "M" + (s + q) + " " + (r + q) + "h" + (c - s) + "v1h-" + (c - s) + "z";
      }
    }
    var name = txt(opt.name, NAME_MAX), label = name ? T("ec.svg.label", {name: name}, "Essens-Code: {name}") : T("ec.svg.label0", null, "Essens-Code");
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + " " + size + '" role="img" aria-label="' + esc(label) + '" shape-rendering="crispEdges"' +
      (opt.breite ? ' width="' + esc(opt.breite) + '" height="' + esc(opt.breite) + '"' : "") + '><title>' + esc(label) + '</title><rect width="' + size + '" height="' + size + '" fill="#ffffff"/><path d="' + d + '" fill="#000000"/></svg>';
  }

  /* ---------- Lesen aus einem Bild (Q6, Stufe 2) ---------- */
  async function toBitmap(b){
    if(!b) return null;
    if(typeof b === "string"){
      var res = await fetch(b); b = await res.blob();
    } else if(b.base64){
      var bin = atob(String(b.base64).replace(/^data:[^,]*,/, "")), u = new Uint8Array(bin.length), i;
      for(i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      b = new Blob([u], {type: b.mime || "image/jpeg"});
    }
    if(typeof Blob !== "undefined" && b instanceof Blob) return createImageBitmap(b);
    return b;   /* ImageBitmap, Bildelement, Canvas */
  }
  function pixels(bmp, maxSide){
    var w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight, k = Math.min(1, maxSide / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k)), cv = document.createElement("canvas");
    cv.width = cw; cv.height = ch;
    var cx = cv.getContext("2d", {willReadFrequently: true}); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cw, ch); cx.drawImage(bmp, 0, 0, cw, ch);
    return cx.getImageData(0, 0, cw, ch);
  }
  async function hatDetektor(){
    try{
      if(typeof window === "undefined" || !("BarcodeDetector" in window)) return false;
      var f = await window.BarcodeDetector.getSupportedFormats();
      return f.indexOf("qr_code") >= 0;
    }catch(e){ return false; }
  }
  async function ausBild(bild){
    var bmp = null;
    try{ bmp = await toBitmap(bild); }catch(e){ return null; }
    if(!bmp) return null;
    try{
      if(await hatDetektor()){
        var det = new window.BarcodeDetector({formats: ["qr_code"]}), hits = await det.detect(bmp);
        if(hits && hits.length && hits[0].rawValue) return String(hits[0].rawValue);
      }
    }catch(e){ /* weiter mit jsQR */ }
    var L = libs(); if(!L.jsQR) return null;
    var sides = [1600, 800, 480], i;
    for(i = 0; i < sides.length; i++){
      try{
        var im = pixels(bmp, sides[i]), r = L.jsQR(im.data, im.width, im.height, {inversionAttempts: "attemptBoth"});
        if(r && r.data) return String(r.data);
      }catch(e){ /* nächster Maßstab */ }
    }
    return null;
  }

  /* ---------- Speichern (Q1) ---------- */
  function cleanItems(items){
    var out = [];
    (Array.isArray(items) ? items : []).forEach(function(it){
      if(!it || typeof it !== "object") return;
      var ref = it.ref ? String(it.ref).slice(0, 120) : "", nm = txt(it.name, 120);
      if(!ref && !nm) return;
      var f = typeof it.f === "number" && isFinite(it.f) ? Math.min(50, Math.max(0.01, it.f)) : 1;
      out.push({ref: ref, name: nm, f: Math.round(f * 10000) / 10000, menge_text: txt(it.menge_text, 80)});
    });
    return out;
  }
  async function speichere(code){
    code = code || {};
    var name = txt(code.name, NAME_MAX), items = cleanItems(code.items);
    if(!name) return {ok: false, grund: "name"};
    if(!items.length) return {ok: false, grund: "leer"};
    if(items.length > MAX_ITEMS) return {ok: false, grund: "zuviele"};
    var s = await db(), id = code.id, t = iso(), i, doc;
    if(id){
      if(!ID_RE.test(id)) return {ok: false, grund: "id"};
      var old = await s.doc(COLL + "/" + id).get(); old = old && old.exists ? old.data() : null;
      doc = {name: name, items: items, mahlzeit: txt(code.mahlzeit, 40), erstellt: old ? old.erstellt : t, geaendert: t, scans: old ? old.scans || 0 : 0, zuletzt: old ? old.zuletzt || null : null};
    } else {
      for(i = 0; i < 12; i++){
        id = neueId();
        var ex = await s.doc(COLL + "/" + id).get();
        if(!(ex && ex.exists)) break;
        id = null;
      }
      if(!id) return {ok: false, grund: "id"};
      doc = {name: name, items: items, mahlzeit: txt(code.mahlzeit, 40), erstellt: t, geaendert: t, scans: 0, zuletzt: null};
    }
    await s.doc(COLL + "/" + id).set(doc);
    try{ BL.emit("essenscode", {id: id}); }catch(e){}
    return {ok: true, id: id, code: Object.assign({id: id}, doc)};
  }
  async function liste(){
    var s = await db(), snap = await s.collection(COLL).get();
    return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); })
      .sort(function(a, b){ return String(a.name).localeCompare(String(b.name), "de"); });
  }
  async function hole(id){
    if(!ID_RE.test(String(id))) return null;
    var s = await db(), d = await s.doc(COLL + "/" + id).get();
    return d && d.exists ? Object.assign({id: id}, d.data()) : null;
  }
  async function loesche(id){
    if(!ID_RE.test(String(id))) return {ok: false};
    var s = await db(); await s.doc(COLL + "/" + id).delete();
    delete last[id];
    try{ BL.emit("essenscode", {id: id, geloescht: true}); }catch(e){}
    return {ok: true};
  }
  async function umbenennen(id, name){
    name = txt(name, NAME_MAX);
    if(!name) return {ok: false, grund: "name"};
    var c = await hole(id); if(!c) return {ok: false, grund: "unbekannt"};
    var s = await db(); await s.doc(COLL + "/" + id).update({name: name, geaendert: iso()});
    try{ BL.emit("essenscode", {id: id}); }catch(e){}
    return {ok: true};
  }

  /* ---------- Lebensmittel, Warnungen, Anzeige ---------- */
  async function lebensmittel(){
    var s = await db(), snap = await s.collection("lebensmittel").get();
    return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); });
  }
  function istDa(it, foods){ return !!(it.ref && foods.some(function(f){ return f.id === it.ref && !f.ausgeschlossen; })); }
  async function fehlend(code){
    var foods = await lebensmittel();
    return (code.items || []).filter(function(it){ return !istDa(it, foods); }).length;
  }
  /* kcal und Zeile für die Verwaltung; foods optional (sonst gelesen) */
  async function info(code, foods){
    foods = foods || await lebensmittel();
    var kcal = 0, known = 0, miss = 0, names = [];
    (code.items || []).forEach(function(it){
      var f = foods.filter(function(x){ return x.id === it.ref; })[0];
      names.push((f ? f.name : it.name || it.ref) + (it.menge_text ? " (" + it.menge_text + ")" : ""));
      if(!f){ miss++; return; }
      if(typeof f.kcal === "number" && isFinite(f.kcal)){ kcal += f.kcal * (it.f || 1); known++; }
    });
    return {kcal: known ? Math.round(kcal) : null, fehlend: miss, zeile: names.join(" · ")};
  }
  /* Die Warnregel von „Schnell erfassen“ (er/script.js warnTexts): gleiche Prüfung, gleiche Texte */
  function warnTexts(r){
    var out = [];
    ((r && r.warnungen) || []).forEach(function(w){
      if(w.typ === "allergen") out.push(T(w.sicher ? "er.q.warn.enthaelt" : "er.q.warn.enthaelt.v", {a: T("er.q.al." + w.key)}));
      else if(w.typ === "form") out.push(T(w.sicher ? "er.q.warn.form" : "er.q.warn.form.v", {form: BL.nutri.formName(w.form)}));
      else if(w.typ === "konzept"){ var c = BL.nutri.concepts({alle: true}).filter(function(x){ return x.key === w.konzept; })[0]; out.push(T("er.q.warn.konzept", {k: c ? c.name : w.konzept})); }
      else if(w.typ === "abneigung") out.push(T("er.q.warn.abneigung"));
    });
    return out;
  }
  async function warnungen(code, foods){
    var prof = null;
    try{ prof = BL.nutri && BL.nutri.profil ? await BL.nutri.profil.load() : null; }catch(e){ prof = null; }
    if(!prof || !BL.nutri) return [];
    foods = foods || await lebensmittel();
    var out = [];
    (code.items || []).forEach(function(it){
      var f = foods.filter(function(x){ return x.id === it.ref; })[0]; if(!f) return;
      var r = BL.nutri.checkFood({id: f.id, name: f.name, kat: f.kategorie, basis_id: f.basis_id, allergene: Array.isArray(f.allergene) ? f.allergene : undefined, tags: Array.isArray(f.tags) ? f.tags : undefined}, prof);
      var t = warnTexts(r);
      if(t.length) out.push({name: f.name, texte: t});
    });
    return out;
  }

  /* ---------- Sperre (Q8) ---------- */
  function sperre(id, nochmal){
    var t = mono(), l = last[id];
    if(l != null){
      if(t - l < LOCK_MS) return "sperre";
      if(t - l < REPEAT_MS && !nochmal) return "wiederholt";
    }
    return "ok";
  }
  function defaultMahlzeit(){ var d = new Date(), m = d.getHours() * 60 + d.getMinutes(); return m < 630 ? "Frühstück" : m < 900 ? "Mittagessen" : m < 1050 ? "Snack" : m < 1290 ? "Abendessen" : "Snack"; }

  /* ---------- Eintragen (Q7, Q8, Q10, Q11) ---------- */
  async function trageEin(id, opt){
    opt = opt || {};
    /* Sperre gegen Gleichzeitigkeit: vor dem ersten await gesetzt, im finally gelöst */
    if(pending[id]) return {ok: false, grund: "sperre"};
    pending[id] = true;
    try{ return await trageEin1(id, opt); }
    finally{ delete pending[id]; }
  }
  async function trageEin1(id, opt){
    var code = await hole(id);
    if(!code) return {ok: false, grund: "unbekannt"};   /* nie etwas schreiben */
    var sp = sperre(id, !!opt.nochmal);
    if(sp !== "ok") return {ok: false, grund: sp, name: code.name};
    var foods = await lebensmittel();
    if(!opt.trotzdem){
      var w = await warnungen(code, foods);
      if(w.length) return {ok: false, grund: "warnung", name: code.name, warnungen: w};
    }
    last[id] = mono();   /* ab hier gilt die Sperre, auch wenn das Schreiben scheitert und der Nutzer erneut tippt */
    try{
      var tool = BL.toolsWrite && BL.toolsWrite.tool("log_meal"); if(!tool) throw new Error("log_meal");
      var wrapped = BL.guard.wrapTools([tool], {chat: "", maxCalls: 3})[0];
      var items = (code.items || []).map(function(it){
        if(istDa(it, foods)) return {ref: it.ref, f: it.f, menge_text: it.menge_text};
        return it.name ? {name: it.name, menge_text: it.menge_text} : null;   /* Q11: fehlt das Lebensmittel, steht es als Text ohne Nährwerte */
      }).filter(Boolean);
      var res = await wrapped.execute({items: items, mahlzeit: code.mahlzeit || defaultMahlzeit()});
      var eid = "", proposal = false;
      if(res && res.status === "eingetragen") eid = res.eintrag_id;
      else if(res && res.status === "wartet_auf_bestaetigung"){
        var a = await BL.guard.proposals.apply(res.vorschlag_id); if(!a || !a.ok) throw new Error((a && a.fehler) || "apply");
        proposal = true;
      } else if(res && res.fehler) throw new Error(res.fehler);
      else if(!res) throw new Error("leer");
      var prev = {scans: code.scans || 0, zuletzt: code.zuletzt || null}, s = await db();
      try{ await s.doc(COLL + "/" + id).update({scans: prev.scans + 1, zuletzt: iso()}); }catch(e){ console.warn("Essens-Code: Zähler", e); }
      try{ BL.emit("essenscode", {id: id}); }catch(e){}
      return {ok: true, name: code.name, id: eid, proposal: proposal, undo: async function(){
        if(!eid) return {ok: false};
        var r = await BL.guard.proposals.undo(eid);
        if(r && r.ok){
          delete last[id];
          try{ await (await db()).doc(COLL + "/" + id).update(prev); }catch(e){}
          try{ BL.emit("essenscode", {id: id}); }catch(e){}
        }
        return r;
      }};
    }catch(e){
      console.error("Essens-Code eintragen", e);
      return {ok: false, grund: "fehler", name: code.name};
    }
  }

  /* ---------- Druckblatt (Q5) ---------- */
  function blatt(codes, o){
    o = o || {};
    var per = 12, pages = [], i;
    codes = Array.isArray(codes) ? codes : [];
    for(i = 0; i < codes.length; i += per) pages.push(codes.slice(i, i + per));
    if(!pages.length) pages.push([]);
    var body = pages.map(function(p){
      return '<section class="seite">' + p.map(function(c){
        var k = c.kcal != null ? '<small>' + esc(c.kcal) + " kcal</small>" : "";
        return '<figure>' + svg(text(c.id), {name: c.name, breite: "45mm"}) + "<figcaption><b>" + esc(c.name) + "</b>" + k + "</figcaption></figure>";
      }).join("") + "</section>";
    }).join("");
    var title = T("ec.druck.titel", null, "Essens-Codes");
    return "<!doc" + 'type html><html lang="' + esc(o.lang || "de") + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title) + "</title><style>" +
      "@page{size:A4 portrait;margin:12mm}*{box-sizing:border-box}html,body{margin:0;background:#fff;color:#000;font:11pt/1.25 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}" +
      ".seite{display:grid;grid-template-columns:repeat(3,62mm);grid-auto-rows:68mm;justify-content:center;page-break-after:always;break-after:page}.seite:last-child{page-break-after:auto;break-after:auto}" +
      "figure{margin:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:2mm;text-align:center;overflow:hidden}" +
      "figure svg{width:45mm;height:45mm;display:block}figcaption{margin-top:2mm;max-width:58mm;overflow-wrap:anywhere}figcaption b{display:block;font-size:11pt}figcaption small{display:block;font-size:8pt;color:#333}" +
      "</style></head><bo" + "dy>" + body + "</bo" + "dy></html>";
  }

  return {
    neueId: neueId, text: text, lies: lies, matrix: matrix, svg: svg, ausBild: ausBild, hatDetektor: hatDetektor,
    speichere: speichere, liste: liste, hole: hole, loesche: loesche, umbenennen: umbenennen,
    warnungen: warnungen, fehlend: fehlend, info: info, lebensmittel: lebensmittel, trageEin: trageEin, sperre: sperre, blatt: blatt,
    COLL: COLL, PREFIX: PREFIX, MAX_ITEMS: MAX_ITEMS, LOCK_MS: LOCK_MS, REPEAT_MS: REPEAT_MS,
    _test: {now: function(f){ hooks.now = f; }, reset: function(){ hooks.now = null; last = {}; pending = {}; }}
  };
})();
