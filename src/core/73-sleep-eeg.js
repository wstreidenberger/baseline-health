/* ===================================================================
   BL.sleepEeg – EEG-Schlafnächte (Muse) als Referenz für den Tiefschlaf der Geräte (Paket E1, PLAN-EEG-SCHLAF 1.4 und 3.1).
   Rein funktional wie 74-sleep-deep.js: kein Store, kein DOM, keine BL.t-Aufrufe (nur Schlüssel und Zahlen). Lädt vor 74 (Dateiname).
   Liest BL.healthMap.sleepCompleteness (71), wenn vorhanden; sonst gilt für Fitbit dieselbe Regel (<= 60 min ohne Phasendaten).

   Eingaben
     docs        eeg_sitzungen-Dokumente (mit id); Nacht = art "schlaf" mit Unterobjekt `schlaf` (Plan 1.2)
     pickNights  Array der pickSleep-Einträge {datum, nacht, quelle, grund, unsicher, alt:{fitbit, withings}} (wie ctx.nights in 74)
   BL.sleepEeg.K                                     Konstanten (C_MIN, N_MIN, N_SICHER, FENSTER_TAGE, HALBWERT_TAGE, MAX_FAKTOR, OVERLAP_MIN, MIN_BETT, MIN_SCHLAF)
   BL.sleepEeg.nights(docs)                          -> {[aufwachtag]: EegNight}  je Aufwachtag die Nacht mit der längsten Zeit im Bett
   BL.sleepEeg.pairs(eegNights, pickNights, device, today) -> {paare:[{datum, eeg, geraet, alter_tage, ln, w}], ausgeschlossen:{ueberlappung, luecke, keinWert, alt, faktor}}
   BL.sleepEeg.calibrate(pairsResult)                -> {ok, faktor, lo, hi, n, nAlle, ausgeschlossen, ausreisser:[datum], unsicher, grund:null|"zuwenig", paare}
                                                        (paare = alle gültigen Paare mit Feldern faktor, ausgeschlossen:null|"ausreisser")
   BL.sleepEeg.calibrateAll(eegNights, pickNights, today) -> {fitbit: Kal, withings: Kal}
   BL.sleepEeg.apply(pickNights, eegNights, kal, {ein}) -> NEUES Array von pickSleep-Einträgen (flache Kopien), nach datum sortiert; Originale bleiben unverändert
   BL.sleepEeg.korrigiert(tief, kal)                 -> {wert, lo, hi} | null
   BL.sleepEeg.wMedian(values, weights, q)           -> Zahl | null
   BL.sleepEeg.ziel(eegNights, today)                -> {zielTief, n} | null  (Kalibrierziel für den Puls-Index M7)

   Verfahren (Verhältnismodell, je Gerät getrennt, nur aus eigenen gepaarten Nächten, robust):
     ln-Verhältnis je Paar = ln((EEG + C) / (Gerät + C)), C = 10 min (gegen Division durch Null). Gewicht = 0,5^(Alter / 45 Tage), Fenster 90 Tage.
     Faktor = exp(gewichteter Median der ln-Werte). Ausreißer: |ln| > ln 3 immer raus; ab 5 verbleibenden Paaren zusätzlich |ln - Median| > 3 * 1,4826 * MAD
     (Median und MAD ungewichtet, MAD = 0 schaltet den Test ab). Spanne = gewichtete Quartile der verbleibenden ln-Werte; sie ist KEIN Konfidenzintervall.
   Gewichtetes Quantil: kleinster Wert, dessen kumuliertes Gewicht q * Summe erreicht (Treppenfunktion; so rechnet das Beispiel in Plan 1.4 nach).
   Ohne Gewichte (weights = null) gilt die lineare Interpolation wie quant in 74.
   Abweichung vom Wortlaut in Plan 3.1 („lineare Interpolation“): mit Gewichten ohne Interpolation, sonst wäre das Beispiel 1,35 (1,33–1,39) nicht erreichbar.

   Kennzeichnung der Nacht nach apply (nacht.*): tief (wirksam), tief_geraet (Originalwert, null bei „nur_eeg“), tief_quelle "geraet"|"eeg"|"kal";
     bei kal: kal {faktor, lo, hi, n, unsicher}, tief_lo, tief_hi; bei eeg: eeg {id, score, intensitaet}.
   MDR: nur Messwerte und Vergleiche, keine Bewertung. Referenz Muse-EEG heißt nie „wahrer Tiefschlaf“ (Texte in den Oberflächen).
   =================================================================== */
(function(){
  "use strict";
  var S = BL.sleepEeg = {};
  var DAY = 86400000;
  var K = S.K = {C_MIN: 10, N_MIN: 3, N_SICHER: 5, FENSTER_TAGE: 90, HALBWERT_TAGE: 45, MAX_FAKTOR: 3, OVERLAP_MIN: 0.8, MIN_BETT: 180, MIN_SCHLAF: 120};
  var ZIEL_N = 5, ZIEL_LO = 20, ZIEL_HI = 180, SPANNE_MAX = 1.6;

  function isNum(x){ return typeof x === "number" && isFinite(x); }
  function r1(x){ return Math.round(x * 10) / 10; }
  function r2(x){ return Math.round(x * 100) / 100; }
  function dayIdx(datum){ var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(datum || "")); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : null; }
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function localToday(){ var d = new Date(); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function hasSpan(x){ return !!x && isNum(x.start) && isNum(x.ende) && x.ende > x.start; }
  function overlapMs(a, b){ return hasSpan(a) && hasSpan(b) ? Math.max(0, Math.min(a.ende, b.ende) - Math.max(a.start, b.start)) : 0; }
  /* genügend Überlappung: >= OVERLAP_MIN der kürzeren Nacht (Spannen müssen bekannt sein) */
  function overlapOk(a, b){
    if(!hasSpan(a) || !hasSpan(b)) return false;
    return overlapMs(a, b) >= K.OVERLAP_MIN * Math.min(a.ende - a.start, b.ende - b.start) - 1;   /* 1 ms Toleranz gegen Gleitkomma */
  }

  /* ---------- Statistik ---------- */
  function quant(arr, q){
    var a = (Array.isArray(arr) ? arr : []).filter(isNum).sort(function(x, y){ return x - y; });
    if(!a.length) return null;
    var pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return a[lo] + (a[hi] - a[lo]) * (pos - lo);
  }
  /* Gewichtetes Quantil (Treppenfunktion, siehe Kopf); weights = null -> ungewichtet mit Interpolation */
  S.wMedian = function(values, weights, q){
    q = isNum(q) ? q : 0.5;
    var v = Array.isArray(values) ? values : [];
    if(!Array.isArray(weights)) return quant(v, q);
    var pts = [], total = 0;
    for(var i = 0; i < v.length; i++){ var w = weights[i]; if(isNum(v[i]) && isNum(w) && w > 0){ pts.push({v: v[i], w: w}); total += w; } }
    if(!pts.length) return null;
    pts.sort(function(a, b){ return a.v - b.v; });
    var goal = q * total, cum = 0;
    for(var j = 0; j < pts.length; j++){ cum += pts[j].w; if(cum >= goal - 1e-12) return pts[j].v; }
    return pts[pts.length - 1].v;
  };

  /* ---------- 1. EEG-Nächte ---------- */
  function num(x){ return isNum(x) ? x : null; }
  S.nights = function(docs){
    var out = {};
    (Array.isArray(docs) ? docs : []).forEach(function(d){
      if(!d || d.art !== "schlaf" || !d.schlaf || typeof d.schlaf !== "object") return;
      var s = d.schlaf, datum = s.aufwachtag;
      if(dayIdx(datum) == null || !isNum(s.tief) || s.tief < 0) return;
      var bett = isNum(s.bett_min) ? s.bett_min : (isNum(s.start) && isNum(s.ende) && s.ende > s.start ? Math.round((s.ende - s.start) / 60000) : null);
      var rem = isNum(s.rem) ? s.rem : 0, leicht = isNum(s.leicht) ? s.leicht : 0;
      var schlaf = isNum(s.schlaf_min) ? s.schlaf_min : r1(rem + leicht + s.tief);
      if(!isNum(bett) || bett < K.MIN_BETT || schlaf < K.MIN_SCHLAF) return;
      var n = {datum: datum, id: d.id == null ? null : d.id, start: num(s.start), ende: num(s.ende), bett_min: bett, schlaf: schlaf, tief: s.tief, rem: rem, leicht: leicht,
        wach: isNum(s.wach) ? s.wach : null, score: num(s.score), intensitaet: num(s.intensitaet), hilfe_min: num(s.hilfe_min), stille_pct: num(s.stille_pct),
        hf_mittel: num(s.hf_mittel), hf_min: num(s.hf_min), position: s.position && typeof s.position === "object" ? s.position : null, geraet: d.geraet || ""};
      if(!out[datum] || n.bett_min > out[datum].bett_min) out[datum] = n;
    });
    return out;
  };

  /* ---------- 2. Paare ---------- */
  function complete(device, g){
    if(device === "fitbit" && BL.healthMap && typeof BL.healthMap.sleepCompleteness === "function") return BL.healthMap.sleepCompleteness(g, null).ok !== false;
    var ohne = isNum(g.ohneDaten_min) ? g.ohneDaten_min : 0;
    return ohne <= 60;
  }
  S.pairs = function(eegNights, pickNights, device, today){
    var dev = device === "withings" ? "withings" : "fitbit", t = dayIdx(today) != null ? dayIdx(today) : dayIdx(localToday());
    var out = {paare: [], ausgeschlossen: {ueberlappung: 0, luecke: 0, keinWert: 0, alt: 0, faktor: 0}}, ex = out.ausgeschlossen, eeg = eegNights || {};
    (Array.isArray(pickNights) ? pickNights : []).forEach(function(e){
      if(!e || !e.datum || !e.alt || !eeg[e.datum]) return;
      var g = e.alt[dev], en = eeg[e.datum];
      if(!g) return;
      var alter = t - dayIdx(e.datum);
      if(alter > K.FENSTER_TAGE){ ex.alt++; return; }
      if(!isNum(g.tief) || !hasSpan(g) || !hasSpan(en)){ ex.keinWert++; return; }
      if(!overlapOk(en, g)){ ex.ueberlappung++; return; }
      if(!complete(dev, g)){ ex.luecke++; return; }
      if(en.tief === 0 && g.tief === 0){ ex.keinWert++; return; }
      alter = Math.max(0, alter);
      out.paare.push({datum: e.datum, eeg: en.tief, geraet: g.tief, alter_tage: alter, ln: Math.log((en.tief + K.C_MIN) / (g.tief + K.C_MIN)), w: Math.pow(0.5, alter / K.HALBWERT_TAGE)});
    });
    out.paare.sort(function(a, b){ return a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0; });
    return out;
  };

  /* ---------- 3. Schätzung ---------- */
  S.calibrate = function(pr){
    var paare = pr && Array.isArray(pr.paare) ? pr.paare.filter(function(p){ return p && isNum(p.ln) && isNum(p.w); }) : [];
    var ex = {ueberlappung: 0, luecke: 0, keinWert: 0, alt: 0, faktor: 0}, src = pr && pr.ausgeschlossen || {};
    ["ueberlappung", "luecke", "keinWert", "alt"].forEach(function(k){ ex[k] = isNum(src[k]) ? src[k] : 0; });
    ex.faktor = isNum(src.faktor) ? src.faktor : 0;
    var lim = Math.log(K.MAX_FAKTOR), out = [], rest = [];
    var info = paare.map(function(p){ return {datum: p.datum, eeg: p.eeg, geraet: p.geraet, alter_tage: p.alter_tage, ln: p.ln, w: p.w, faktor: r2(Math.exp(p.ln)), ausgeschlossen: null}; });
    info.forEach(function(p){ if(Math.abs(p.ln) > lim){ p.ausgeschlossen = "ausreisser"; } else rest.push(p); });
    if(rest.length >= K.N_SICHER){
      var md = quant(rest.map(function(p){ return p.ln; }), 0.5);
      var mad = quant(rest.map(function(p){ return Math.abs(p.ln - md); }), 0.5);
      if(mad > 0){
        var grenze = 3 * 1.4826 * mad;
        rest = rest.filter(function(p){ if(Math.abs(p.ln - md) > grenze){ p.ausgeschlossen = "ausreisser"; return false; } return true; });
      }
    }
    var ausreisser = info.filter(function(p){ return p.ausgeschlossen; }).map(function(p){ return p.datum; });
    ex.faktor += ausreisser.length;
    var n = rest.length, base = {ok: false, faktor: null, lo: null, hi: null, n: n, nAlle: paare.length, ausgeschlossen: ex, ausreisser: ausreisser, unsicher: true, grund: "zuwenig", paare: info};
    if(n < K.N_MIN) return base;
    var ln = rest.map(function(p){ return p.ln; }), w = rest.map(function(p){ return p.w; });
    var f = Math.exp(S.wMedian(ln, w, 0.5)), lo = Math.exp(S.wMedian(ln, w, 0.25)), hi = Math.exp(S.wMedian(ln, w, 0.75));
    return {ok: true, faktor: r2(f), lo: r2(lo), hi: r2(hi), n: n, nAlle: paare.length, ausgeschlossen: ex, ausreisser: ausreisser, unsicher: n < K.N_SICHER || hi / lo > SPANNE_MAX, grund: null, paare: info};
  };
  S.calibrateAll = function(eegNights, pickNights, today){
    return {fitbit: S.calibrate(S.pairs(eegNights, pickNights, "fitbit", today)), withings: S.calibrate(S.pairs(eegNights, pickNights, "withings", today))};
  };

  /* ---------- 4. Anwendung ---------- */
  function korr(tief, f){ return Math.max(0, Math.round((tief + K.C_MIN) * f - K.C_MIN)); }
  S.korrigiert = function(tief, kal){
    if(!kal || !kal.ok || !isNum(tief) || !isNum(kal.faktor)) return null;
    var lo = isNum(kal.lo) ? kal.lo : kal.faktor, hi = isNum(kal.hi) ? kal.hi : kal.faktor;
    return {wert: korr(tief, kal.faktor), lo: korr(tief, lo), hi: korr(tief, hi)};
  };
  function copyEntry(e){ var c = {}, k; for(k in e) c[k] = e[k]; c.nacht = {}; for(k in e.nacht) c.nacht[k] = e.nacht[k]; return c; }

  S.apply = function(pickNights, eegNights, kal, opts){
    var ein = !opts || opts.ein !== false, eeg = eegNights || {}, kk = kal || {}, seen = {}, out = [];
    (Array.isArray(pickNights) ? pickNights : []).forEach(function(e){
      if(!e) return;
      if(!e.nacht){ out.push(e); return; }
      seen[e.datum] = true;
      var c = copyEntry(e), n = c.nacht, orig = isNum(n.tief) ? n.tief : null, en = eeg[e.datum], kc = kk[e.quelle];
      n.tief_geraet = orig;
      if(ein && en && (!hasSpan(n) ? false : overlapOk(en, n))){
        n.tief = en.tief; n.tief_quelle = "eeg"; n.eeg = {id: en.id, score: en.score, intensitaet: en.intensitaet};
      } else if(ein && kc && kc.ok && orig != null){
        var kv = S.korrigiert(orig, kc);
        n.tief = kv.wert; n.tief_lo = kv.lo; n.tief_hi = kv.hi; n.tief_quelle = "kal";
        n.kal = {faktor: kc.faktor, lo: kc.lo, hi: kc.hi, n: kc.n, unsicher: !!kc.unsicher};
      } else n.tief_quelle = "geraet";
      out.push(c);
    });
    if(ein) Object.keys(eeg).forEach(function(d){
      if(seen[d]) return;
      var en = eeg[d];
      out.push({datum: d, quelle: "eeg", grund: "nur_eeg", unsicher: false, alt: {},
        nacht: {tief: en.tief, tief_geraet: null, tief_quelle: "eeg", eeg: {id: en.id, score: en.score, intensitaet: en.intensitaet}, schlaf: en.schlaf, rem: en.rem, leicht: en.leicht, wach: en.wach,
          start: en.start, ende: en.ende, bett_min: en.bett_min}});
    });
    return out.sort(function(a, b){ return (dayIdx(a && a.datum) || 0) - (dayIdx(b && b.datum) || 0); });
  };

  /* ---------- Kalibrierziel für M7 ---------- */
  S.ziel = function(eegNights, today){
    var t = dayIdx(today) != null ? dayIdx(today) : dayIdx(localToday()), v = [], w = [];
    Object.keys(eegNights || {}).forEach(function(d){
      var n = eegNights[d], a = t - dayIdx(d);
      if(!n || !isNum(n.tief) || a < 0 || a > K.FENSTER_TAGE) return;
      v.push(n.tief); w.push(Math.pow(0.5, a / K.HALBWERT_TAGE));
    });
    if(v.length < ZIEL_N) return null;
    var m = S.wMedian(v, w, 0.5);
    return {zielTief: Math.max(ZIEL_LO, Math.min(ZIEL_HI, Math.round(m))), n: v.length};
  };
})();
