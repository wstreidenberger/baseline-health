/* ===================================================================
   BL.off – Produkt per Barcode aus Open Food Facts (Paket B2, docs/SCHLAF-BONS-PLAN.md Abschnitt 7)
   Nur App-Build (im Artifact ist BL.off undefiniert, der Build nimmt die Datei dort gar nicht erst auf). Kein Auszug der Datenbank im Bundle:
   eine einzelne Abfrage nur auf Tippen, nur mit gespeicherter Einwilligung, nur die Barcodenummer verlässt das Gerät (kein Konto, keine Kennung, keine Cookies).
   Daten: Open Food Facts, Open Database License (ODbL) 1.0. Die Attribution steht im Sheet.

   Schnittstelle (BL.off)
     validEan(s)           -> "<ziffern>" | null   (8, 12, 13 oder 14 Ziffern mit gültiger GS1-Prüfziffer)
     map(antwort, ean?)    -> Produkt | null       rein: OFF-Antwort {status, product} auf {ean, name, marke, menge, werte:{kcal, protein_g, fett_g, ges_fett_g, kh_g, zucker_g, ballaststoffe_g, salz_g}, allergene:[Schlüssel]}
                                                   fehlende Werte sind null, nie 0
     foodDoc(produkt, t?)  -> Dokument für lebensmittel/off_<ean>
     lookup(ean)           -> Promise<{ok:true, produkt} | {ok:false, grund:"ean"|"einwilligung"|"limit"|"nicht_gefunden"|"offline"|"fehler", wartenS?}>
     adopt(produkt)        -> Promise<{ok, id, neu}>   schreibt lebensmittel/off_<ean> (nur auf Tippen "Als Lebensmittel übernehmen")
     consent() / setConsent(an) / state()   Einwilligung in config/off (einwilligung: iso | null)
     open(root?)           -> Sheet öffnen (Eintrag "Produkt per Barcode" in ernaehrung:plus)
     isAvailable()         true nativ oder mit localStorage["bl.off.dev"] (Testhaken)
   =================================================================== */
BL.off = (function(){
  "use strict";
  if(BL.target === "artifact") return undefined;

  var HOST = "https://world.openfoodfacts.org/api/v2/product/";
  var FIELDS = "product_name,product_name_de,brands,quantity,nutriments,allergens_tags,categories_tags,ingredients_text_de,ingredients_text";
  var LIMIT = 15, WINDOW = 60000, TIMEOUT = 10000, LAST_MAX = 20;
  var MACRO = ["kcal", "protein_g", "fett_g", "ges_fett_g", "kh_g", "zucker_g", "ballaststoffe_g", "salz_g"];
  var ALG = {"en:gluten": "gluten", "en:crustaceans": "krebstiere", "en:eggs": "eier", "en:fish": "fisch", "en:peanuts": "erdnuesse", "en:soybeans": "soja", "en:milk": "milch",
    "en:nuts": "schalenfruechte", "en:celery": "sellerie", "en:mustard": "senf", "en:sesame-seeds": "sesam", "en:sulphur-dioxide-and-sulphites": "sulfite", "en:lupin": "lupinen", "en:molluscs": "weichtiere"};

  var hooks = {http: null, now: null};
  var stamps = [];
  var st = {loaded: false, einwilligung: null, letzte: []};

  /* ---------- Helfer ---------- */
  function T(key, params){
    var s = key;
    try{ if(BL.t) s = BL.t(key, params); }catch(e){}
    return s;
  }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function now(){ return hooks.now ? hooks.now() : Date.now(); }
  function nn(x){
    if(x === null || x === undefined || x === "") return null;
    var n = typeof x === "number" ? x : Number(String(x).replace(",", "."));
    return isFinite(n) ? n : null;
  }
  function r2(x){ return Math.round(x * 100) / 100; }
  function fmt(x){ return x === null || x === undefined ? "–" : String(r2(x)).replace(".", ","); }

  /* ---------- EAN ---------- */
  function validEan(s){
    s = String(s == null ? "" : s).replace(/\s+/g, "");
    if(!/^\d+$/.test(s) || [8, 12, 13, 14].indexOf(s.length) < 0) return null;
    var sum = 0, n = s.length;
    for(var i = 0; i < n - 1; i++){
      var d = s.charCodeAt(n - 2 - i) - 48;
      sum += d * (i % 2 === 0 ? 3 : 1);
    }
    return ((10 - sum % 10) % 10) === s.charCodeAt(n - 1) - 48 ? s : null;
  }

  /* ---------- Abbildung der Antwort auf das Lebensmittel-Schema ---------- */
  function map(antwort, ean){
    var p = antwort && antwort.product;
    if(!p || typeof p !== "object" || antwort.status === 0) return null;
    var nu = p.nutriments && typeof p.nutriments === "object" ? p.nutriments : {};
    var w = {};
    var kcal = nn(nu["energy-kcal_100g"]);
    if(kcal === null){ var kj = nn(nu["energy-kj_100g"]); if(kj === null) kj = nn(nu["energy_100g"]); if(kj !== null) kcal = kj / 4.184; }
    w.kcal = kcal === null ? null : Math.round(kcal);
    var m = {protein_g: "proteins_100g", fett_g: "fat_100g", ges_fett_g: "saturated-fat_100g", kh_g: "carbohydrates_100g", zucker_g: "sugars_100g", ballaststoffe_g: "fiber_100g"};
    Object.keys(m).forEach(function(k){ var v = nn(nu[m[k]]); w[k] = v === null ? null : r2(v); });
    var salz = nn(nu["salt_100g"]);
    if(salz === null){ var na = nn(nu["sodium_100g"]); if(na !== null) salz = na * 2.5; }
    w.salz_g = salz === null ? null : r2(salz);
    var alg = [];
    (Array.isArray(p.allergens_tags) ? p.allergens_tags : []).forEach(function(t){ var k = ALG[String(t)]; if(k && alg.indexOf(k) < 0) alg.push(k); });
    function s(x){ return typeof x === "string" ? x.trim() : ""; }
    var code = ean || (antwort && antwort.code ? String(antwort.code) : "");
    return {ean: code, name: s(p.product_name_de) || s(p.product_name), marke: s(p.brands).split(",")[0].trim(), menge: s(p.quantity), werte: w, allergene: alg};
  }
  function foodDoc(p, t){
    var d = {name: p.name || ("Produkt " + p.ean), kategorie: "Sonstiges", portion: "100 g"};
    MACRO.forEach(function(k){ d[k] = p.werte && p.werte[k] !== undefined ? p.werte[k] : null; });
    d.mikronaehrstoffe = ""; d.mikro_richtwert = ""; d.quelle_typ = "Open Food Facts (ODbL)"; d.notiz = "";
    d.allergene = (p.allergene || []).slice(); d.tags = [];
    d.off_ean = p.ean; d.off_t = t || new Date(now()).toISOString(); d.marke = p.marke || ""; d.packung_text = p.menge || "";
    return d;
  }

  /* ---------- Einwilligung und Merkliste (config/off) ---------- */
  async function load(){
    if(st.loaded) return st;
    try{
      var s = await BL.store(""), d = await s.doc("config/off").get();
      var x = d && d.exists !== false && d.data ? (d.data() || {}) : {};
      st.einwilligung = typeof x.einwilligung === "string" && x.einwilligung ? x.einwilligung : null;
      st.letzte = Array.isArray(x.letzte) ? x.letzte.filter(function(l){ return l && validEan(l.ean); }).slice(0, LAST_MAX) : [];
    }catch(e){}
    st.loaded = true;
    return st;
  }
  async function save(){
    try{ var s = await BL.store(""); await s.doc("config/off").set({v: 1, einwilligung: st.einwilligung, letzte: st.letzte.slice(0, LAST_MAX)}); }catch(e){ console.warn("config/off", e); }
  }
  async function setConsent(an){
    await load();
    st.einwilligung = an ? new Date(now()).toISOString() : null;
    await save();
    return st.einwilligung;
  }
  async function consent(){ await load(); return !!st.einwilligung; }
  function state(){ return {einwilligung: st.einwilligung, letzte: st.letzte.slice()}; }

  /* ---------- Rate-Limit: höchstens 15 Anfragen in 60 s (Arbeitsspeicher) ---------- */
  function limiter(){
    var t = now();
    stamps = stamps.filter(function(x){ return t - x < WINDOW; });
    if(stamps.length >= LIMIT) return Math.max(1, Math.ceil((WINDOW - (t - stamps[0])) / 1000));
    return 0;
  }

  /* ---------- Netz: nativ CapacitorHttp (User-Agent ohne E-Mail), Browser fetch mit app_name ---------- */
  async function http(ean){
    var url = HOST + ean + "?fields=" + FIELDS;
    var ua = "Baseline/" + BL.version + " (app.baselinehealth)";
    if(hooks.http) return hooks.http(url, {"User-Agent": ua, Accept: "application/json"});
    var C = typeof window !== "undefined" ? window.Cap : null;
    if(C && C.isNative && C.CapacitorHttp){
      var r = await C.CapacitorHttp.get({url: url, headers: {"User-Agent": ua, Accept: "application/json"}, connectTimeout: TIMEOUT, readTimeout: TIMEOUT, responseType: "json"});
      var data = r.data;
      if(typeof data === "string"){ try{ data = JSON.parse(data); }catch(e){ data = null; } }
      return {status: r.status, data: data};
    }
    var ctl = new AbortController(), timer = setTimeout(function(){ ctl.abort(); }, TIMEOUT);
    try{
      var res = await fetch(url + "&app_name=Baseline&app_version=" + encodeURIComponent(BL.version), {headers: {Accept: "application/json"}, credentials: "omit", referrerPolicy: "no-referrer", signal: ctl.signal});
      var js = null; try{ js = await res.json(); }catch(e){}
      return {status: res.status, data: js};
    } finally { clearTimeout(timer); }
  }

  async function lookup(eanIn){
    var ean = validEan(eanIn);
    if(!ean) return {ok: false, grund: "ean"};
    await load();
    if(!st.einwilligung) return {ok: false, grund: "einwilligung"};
    var warten = limiter();
    if(warten) return {ok: false, grund: "limit", wartenS: warten};
    stamps.push(now());
    var r;
    try{ r = await http(ean); }catch(e){ return {ok: false, grund: "offline"}; }
    if(!r) return {ok: false, grund: "offline"};
    if(r.status === 429) return {ok: false, grund: "limit", wartenS: 60};
    if(r.status === 404) return {ok: false, grund: "nicht_gefunden"};
    if(r.status < 200 || r.status >= 300) return {ok: false, grund: "fehler"};
    var p = map(r.data, ean);
    if(!p) return {ok: false, grund: "nicht_gefunden"};
    st.letzte = [{ean: ean, t: new Date(now()).toISOString()}].concat(st.letzte.filter(function(l){ return l.ean !== ean; })).slice(0, LAST_MAX);
    save();
    return {ok: true, produkt: p};
  }

  async function adopt(p){
    if(!p || !validEan(p.ean)) return {ok: false, grund: "ean"};
    var s = await BL.store(""), id = "off_" + p.ean;
    var own = await s.doc("lebensmittel/" + id).get();
    if(own && own.exists) return {ok: true, neu: false, id: id};
    await s.doc("lebensmittel/" + id).set(foodDoc(p));
    try{ BL.emit("lebensmittel", {id: id, off: true}); }catch(e){}
    try{ BL.emit("off:lebensmittel", {id: id}); }catch(e){}
    return {ok: true, neu: true, id: id};
  }

  /* ---------- Oberfläche ---------- */
  function isAvailable(){
    try{ if(typeof window !== "undefined" && window.Cap && window.Cap.isNative) return true; }catch(e){}
    try{ return !!localStorage.getItem("bl.off.dev"); }catch(e){ return false; }
  }
  async function scanOk(){
    try{
      if(typeof window === "undefined" || !("BarcodeDetector" in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
      var f = await window.BarcodeDetector.getSupportedFormats();
      return f.indexOf("ean_13") >= 0 || f.indexOf("ean_8") >= 0;
    }catch(e){ return false; }
  }
  var STYLE = "<style>.of-b{display:grid;gap:10px}.of-b label{display:grid;gap:4px;font-size:.85rem}.of-act{display:flex;gap:8px;flex-wrap:wrap}" +
    ".of-card{display:grid;gap:6px;border:1px solid var(--line,rgba(128,128,128,.25));border-radius:12px;padding:12px}.of-card h3{margin:0;overflow-wrap:anywhere}" +
    ".of-t{display:grid;grid-template-columns:1fr auto;gap:2px 12px;font-size:.9rem}.of-t span:nth-child(even){text-align:right}.of-z{display:flex;gap:6px;flex-wrap:wrap}" +
    ".of-z button{min-height:44px}.of-f{font-size:.8rem;opacity:.8}.of-v{width:100%;max-height:240px;border-radius:12px;background:#000}</style>";

  async function open(rootIn){
    var root = rootIn || (BL.nav && BL.nav.root ? BL.nav.root("er") : null);
    if(!root || !BL.ui) return null;
    await load();
    var can = await scanOk();
    var h = BL.ui.sheet(root, {title: T("off.title"), html: STYLE + '<div class="of-b" data-of="main"></div>', onClose: function(){ stopScan(); }});
    var main = h.body.querySelector('[data-of="main"]');
    var q = function(k){ return main.querySelector('[data-of="' + k + '"]'); };
    var cur = null, busy = false, stream = null, scanning = false;

    function stopScan(){
      scanning = false;
      if(stream){ try{ stream.getTracks().forEach(function(t){ t.stop(); }); }catch(e){} stream = null; }
      var v = q("video"); if(v){ try{ v.srcObject = null; }catch(e){} v.hidden = true; }
    }
    var foot = '<p class="of-f">' + esc(T("off.attr")) + "</p>";

    function paintInput(msg, kind){
      var z = st.letzte.map(function(l){ return '<button class="btn ghost" type="button" data-of-last="' + esc(l.ean) + '">' + esc(l.ean) + "</button>"; }).join("");
      main.innerHTML = '<p class="note">' + esc(T("off.intro")) + "</p>" +
        '<label>' + esc(T("off.ean")) + '<input class="input" data-of="ean" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="4000417025005"></label>' +
        '<div class="of-act"><button class="btn primary" type="button" data-of="go">' + esc(T("off.go")) + "</button>" +
        (can ? '<button class="btn ghost" type="button" data-of="scan">' + esc(T("off.scan")) + "</button>" : "") + "</div>" +
        '<video class="of-v" data-of="video" playsinline muted hidden></video>' +
        '<p class="msg' + (kind ? " " + kind : "") + '" data-of="msg" role="status">' + esc(msg || "") + "</p>" +
        (z ? '<div><div class="of-f">' + esc(T("off.last")) + '</div><div class="of-z">' + z + "</div></div>" : "") +
        (st.einwilligung ? '<div class="of-act"><button class="btn ghost" type="button" data-of="revoke">' + esc(T("off.revoke")) + "</button></div>" : "") + foot;
      var inp = q("ean");
      q("go").addEventListener("click", function(){ run(inp.value); });
      inp.addEventListener("keydown", function(e){ if(e.key === "Enter") run(inp.value); });
      main.querySelectorAll("[data-of-last]").forEach(function(b){ b.addEventListener("click", function(){ inp.value = b.getAttribute("data-of-last"); run(inp.value); }); });
      var rv = q("revoke");
      if(rv) rv.addEventListener("click", async function(){ await setConsent(false); paintInput(T("off.revoked"), "ok"); });
      var sc = q("scan");
      if(sc) sc.addEventListener("click", function(){ scan(); });
    }
    function paintConsent(ean){
      main.innerHTML = '<h3>' + esc(T("off.consent.title")) + '</h3><p>' + esc(T("off.consent.text")) + "</p>" +
        '<div class="of-act"><button class="btn primary" type="button" data-of="yes">' + esc(T("off.consent.yes")) + '</button><button class="btn ghost" type="button" data-of="no">' + esc(T("off.consent.no")) + "</button></div>" + foot;
      q("yes").addEventListener("click", async function(){ await setConsent(true); run(ean); });
      q("no").addEventListener("click", function(){ paintInput(""); });
    }
    function paintResult(p){
      cur = p;
      var w = p.werte, rows = [["off.kcal", w.kcal], ["off.protein", w.protein_g], ["off.fett", w.fett_g], ["off.ges", w.ges_fett_g], ["off.kh", w.kh_g], ["off.zucker", w.zucker_g], ["off.ball", w.ballaststoffe_g], ["off.salz", w.salz_g]];
      var alg = p.allergene.map(function(k){ return T("nq.alg." + k); }).join(", ");
      main.innerHTML = '<div class="of-card"><h3>' + esc(p.name || ("Produkt " + p.ean)) + "</h3>" +
        '<div class="of-f">' + esc([p.marke, p.menge, p.ean].filter(Boolean).join(" · ")) + "</div>" +
        '<div class="of-f">' + esc(T("off.je100")) + "</div>" +
        '<div class="of-t">' + rows.map(function(r){ return "<span>" + esc(T(r[0])) + "</span><span>" + esc(fmt(r[1])) + "</span>"; }).join("") + "</div>" +
        '<div class="of-f">' + esc(alg ? T("off.allergene", {liste: alg}) : T("off.allergene.keine")) + "</div></div>" +
        '<div class="of-act"><button class="btn primary" type="button" data-of="take">' + esc(T("off.take")) + '</button><button class="btn ghost" type="button" data-of="back">' + esc(T("off.back")) + "</button></div>" +
        '<p class="msg" data-of="msg" role="status"></p>' + foot;
      q("back").addEventListener("click", function(){ paintInput(""); });
      q("take").addEventListener("click", async function(){
        if(busy) return; busy = true;
        try{
          var r = await adopt(cur);
          q("take").disabled = true;
          q("msg").textContent = r.ok ? T(r.neu ? "off.taken" : "off.exists") : T("off.err.fehler");
          if(r.ok){ try{ BL.ui.toast(T(r.neu ? "off.taken" : "off.exists"), {kind: "ok"}); }catch(e){} }
        }catch(e){ q("msg").textContent = T("off.err.fehler"); }
        busy = false;
      });
    }
    async function run(raw){
      if(busy) return;
      var ean = validEan(raw);
      if(!ean){ paintInput(T("off.err.ean"), "warn"); return; }
      if(!(await consent())){ paintConsent(ean); return; }
      busy = true;
      var g = q("go"); if(g) g.disabled = true;
      var m = q("msg"); if(m) m.textContent = T("off.busy");
      stopScan();
      var r = await lookup(ean);
      busy = false;
      if(r.ok) paintResult(r.produkt);
      else if(r.grund === "einwilligung") paintConsent(ean);
      else paintInput(r.grund === "limit" ? T("off.err.limit", {s: r.wartenS || 60}) : T("off.err." + r.grund), "warn");
    }
    async function scan(){
      var v = q("video"); if(!v) return;
      try{
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: "environment"}, audio: false});
        v.srcObject = stream; v.hidden = false; await v.play();
        var det = new window.BarcodeDetector({formats: ["ean_13", "ean_8", "upc_a"]});
        scanning = true;
        while(scanning){
          var codes = [];
          try{ codes = await det.detect(v); }catch(e){}
          var hit = null;
          codes.forEach(function(c){ if(!hit && validEan(c.rawValue)) hit = validEan(c.rawValue); });
          if(hit){ stopScan(); var i = q("ean"); if(i) i.value = hit; run(hit); return; }
          await new Promise(function(r){ setTimeout(r, 250); });
        }
      }catch(e){ stopScan(); var m = q("msg"); if(m) m.textContent = T("off.err.kamera"); }
    }
    paintInput("");
    return h;
  }

  /* ---------- Eintrag im +-Blatt der Ernährung ---------- */
  var registered = false;
  function register(){
    if(registered || !BL.ui || !BL.ui.ext) return;
    registered = true;
    BL.ui.ext.add("ernaehrung:plus", {id: "off-barcode", bereich: "health", order: 65, icon: "plus", label: function(){ return T("off.label"); }, sub: function(){ return T("off.sub"); },
      when: function(){ return isAvailable(); },
      onTap: function(root){ open(root).catch(function(e){ console.warn("Open Food Facts", e); }); }});
  }
  try{
    BL.on("app:ready", register);
    if(BL.ui && BL.ui.ext) register();
  }catch(e){}

  return {
    validEan: validEan, map: map, foodDoc: foodDoc, lookup: lookup, adopt: adopt, consent: consent, setConsent: setConsent, state: state, open: open, isAvailable: isAvailable,
    LIMIT: LIMIT, _test: {http: function(f){ hooks.http = f; }, now: function(f){ hooks.now = f; }, reset: function(){ hooks.http = null; hooks.now = null; stamps = []; st.loaded = false; st.einwilligung = null; st.letzte = []; }, grant: function(){ st.loaded = true; st.einwilligung = "test"; }}
  };
})();
