/* ===================================================================
   BL.units – Einheiten als reine Anzeigeschicht (PLAN-STUFE2 F8). Besitzer: C2. Gespeichert wird weiter in den bisherigen Einheiten
   (kg, cm, °C, km, mg/dl bzw. Katalog-Einheit der Marker); nur die Darstellung wechselt.
   Konfiguration: config/ui.units = {system:"auto"|"metric"|"imperial", gewicht, laenge, temp, distanz, glukose ("auto" oder Einheit), marker:{<Marker-ID>: Einheit}}.
   "auto" richtet sich nach der Region des Systems (US -> imperial), sonst metrisch; Glukose bleibt automatisch mg/dl.

   BL.units.pref(kind) -> "kg"|"lb" | "cm"|"in" | "c"|"f" | "km"|"mi" | "mgdl"|"mmoll"   gewählte Anzeigeeinheit (kind: gewicht laenge temp distanz glukose)
   BL.units.conv(kind, value, from, to) -> number
   BL.units.fmt(kind, value, {from?, d?}) -> {wert, einheit, text}     value in Basiseinheit (from, Standard kg/cm/c/km/mgdl), Ergebnis in der Anzeigeeinheit
   BL.units.label(kind, unit) -> "kg" | "°C" | "mg/dl" …
   BL.units.tile({k, v, u}) -> {v, u}     Kachel mit fertig formatiertem Text (v "78,4", u "kg"): rechnet kg/cm/°C/km/mg/dl um, sonst unverändert
   BL.units.marker.options(id, catalogUnit) -> [Einheit, …]            Katalog-Einheit zuerst, dann die Alternativen aus data/units-marker.js
   BL.units.marker.unit(id, catalogUnit) -> Anzeigeeinheit des Markers (Auswahl je Marker, sonst Glukose-Schalter, sonst Katalog-Einheit)
   BL.units.marker.conv(id, value, catalogUnit, toUnit) -> number | null
   BL.units.marker.fmt(id, value, catalogUnit, {d?}) -> {wert, einheit, text, umgerechnet}
   BL.units.marker.range(id, lo, hi, catalogUnit) -> {lo, hi, einheit}  Referenzbereich in der Anzeigeeinheit
   Ereignis "units" nach einer Änderung der Einstellung.
   =================================================================== */
(function(){
  var KINDS = {
    gewicht: {base: "kg", units: ["kg", "lb"], label: {kg: "kg", lb: "lb"}, d: {kg: 1, lb: 1}},
    laenge: {base: "cm", units: ["cm", "in"], label: {cm: "cm", "in": "in"}, d: {cm: 0, "in": 1}},
    temp: {base: "c", units: ["c", "f"], label: {c: "°C", f: "°F"}, d: {c: 1, f: 1}},
    distanz: {base: "km", units: ["km", "mi"], label: {km: "km", mi: "mi"}, d: {km: 1, mi: 1}},
    glukose: {base: "mgdl", units: ["mgdl", "mmoll"], label: {mgdl: "mg/dl", mmoll: "mmol/l"}, d: {mgdl: 0, mmoll: 1}}
  };
  var MUL = {gewicht: {lb: 2.20462}, laenge: {"in": 0.393701}, distanz: {mi: 0.621371}, glukose: {mmoll: 1 / 18.016}};
  var IMPERIAL = {gewicht: "lb", laenge: "in", temp: "f", distanz: "mi", glukose: "mgdl"};

  function cfg(){ try{ var u = BL.config.get().units; return u && typeof u === "object" ? u : {}; }catch(e){ return {}; } }
  /* Region des Systems (navigator.languages[0], z. B. "en-US"): nur US gilt als imperial */
  function systemAuto(){
    var tag = "";
    try{ tag = (navigator.languages && navigator.languages[0]) || navigator.language || ""; }catch(e){}
    var m = /[-_]([A-Za-z]{2})\b/.exec(tag);
    return m && /^(US|LR|MM)$/i.test(m[1]) ? "imperial" : "metric";
  }
  function system(){ var s = cfg().system; return s === "metric" || s === "imperial" ? s : systemAuto(); }
  function pref(kind){
    var K = KINDS[kind]; if(!K) return null;
    var u = cfg()[kind];
    if(K.units.indexOf(u) >= 0) return u;
    return system() === "imperial" ? IMPERIAL[kind] : K.base;
  }
  function conv(kind, value, from, to){
    var K = KINDS[kind], x = Number(value);
    if(!K || !isFinite(x)) return NaN;
    from = from || K.base; to = to || K.base;
    if(from === to) return x;
    if(kind === "temp"){
      var c = from === "f" ? (x - 32) * 5 / 9 : x;
      return to === "f" ? c * 9 / 5 + 32 : c;
    }
    var base = from === K.base ? x : x / MUL[kind][from];
    return to === K.base ? base : base * MUL[kind][to];
  }
  function label(kind, unit){ var K = KINDS[kind]; return K && K.label[unit] != null ? K.label[unit] : String(unit || ""); }
  function round(x, d){ var p = Math.pow(10, d); return Math.round(x * p) / p; }
  function fmt(kind, value, o){
    o = o || {};
    var K = KINDS[kind]; if(!K) return {wert: NaN, einheit: "", text: "–"};
    var to = pref(kind), x = conv(kind, value, o.from || K.base, to);
    if(!isFinite(x)) return {wert: NaN, einheit: label(kind, to), text: "–"};
    var d = o.d != null ? o.d : K.d[to], w = round(x, d), un = label(kind, to);
    return {wert: w, einheit: un, text: BL.i18n.num(w, {d: d}) + " " + un};
  }
  function parseLocal(v){
    if(typeof v === "number") return v;
    var s = String(v == null ? "" : v).trim().replace(/ /g, "").replace(/\s/g, "");
    if(!/^-?\d+([.,]\d+)?$/.test(s) && !/^-?\d{1,3}([.]\d{3})+(,\d+)?$/.test(s)) return NaN;
    return /,/.test(s) ? parseFloat(s.replace(/\./g, "").replace(",", ".")) : parseFloat(s);
  }
  var TILE_UNITS = {"kg": ["gewicht", "kg"], "cm": ["laenge", "cm"], "°C": ["temp", "c"], "km": ["distanz", "km"], "mg/dl": ["glukose", "mgdl"]};
  function tile(t){
    t = t || {};
    var map = TILE_UNITS[t.u]; if(!map) return {v: t.v, u: t.u};
    var x = parseLocal(t.v); if(!isFinite(x)) return {v: t.v, u: t.u};
    var r = fmt(map[0], x, {from: map[1]});
    return {v: BL.i18n.num(r.wert, {d: KINDS[map[0]].d[pref(map[0])]}), u: r.einheit};
  }

  /* ---------- Marker ---------- */
  function table(){ return (BL.data && BL.data.unitsMarker) || {}; }
  function alts(id){ return table()[id] || []; }
  function options(id, catalogUnit){ return [catalogUnit].concat(alts(id).map(function(a){ return a.u; })); }
  function markerUnit(id, catalogUnit){
    var chosen = (cfg().marker || {})[id];
    if(chosen && (chosen === catalogUnit || alts(id).some(function(a){ return a.u === chosen; }))) return chosen;
    if(id === "glu" && pref("glukose") === "mmoll" && alts(id).some(function(a){ return a.u === "mmol/l"; })) return "mmol/l";
    return catalogUnit;
  }
  function markerConv(id, value, catalogUnit, toUnit){
    var x = Number(value); if(!isFinite(x)) return null;
    if(!toUnit || toUnit === catalogUnit) return x;
    var a = alts(id).filter(function(z){ return z.u === toUnit; })[0]; if(!a) return null;
    return typeof a.to === "function" ? a.to(x) : x * a.mul;
  }
  function autoDigits(x){ var a = Math.abs(x); return a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3; }
  function markerFmt(id, value, catalogUnit, o){
    o = o || {};
    var un = markerUnit(id, catalogUnit), x = markerConv(id, value, catalogUnit, un);
    if(x == null) return {wert: NaN, einheit: catalogUnit, text: "–", umgerechnet: false};
    var conv2 = un !== catalogUnit, d = o.d != null ? o.d : (conv2 ? autoDigits(x) : null);
    var w = d == null ? x : round(x, d);
    return {wert: w, einheit: un, text: BL.i18n.num(w, d == null ? {} : {d: d}) + " " + un, umgerechnet: conv2};
  }
  function markerRange(id, lo, hi, catalogUnit){
    var un = markerUnit(id, catalogUnit), f = function(v){ if(v == null) return null; var x = markerConv(id, v, catalogUnit, un); return x == null ? null : round(x, autoDigits(x) + (un === catalogUnit ? 1 : 0)); };
    return {lo: f(lo), hi: f(hi), einheit: un};
  }

  var last = JSON.stringify(cfg());
  BL.on("config", function(){ var now = JSON.stringify(cfg()); if(now !== last){ last = now; BL.emit("units"); } });

  BL.units = {
    KINDS: KINDS, system: system, pref: pref, conv: conv, fmt: fmt, label: label, tile: tile, parse: parseLocal,
    marker: {options: options, unit: markerUnit, conv: markerConv, fmt: markerFmt, range: markerRange, alternatives: alts}
  };
})();
