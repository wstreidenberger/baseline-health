/* ===================================================================
   BL.sleepDeep – Tiefschlaf-Kennzahlen (Paket T1, Plan 1.4, Abschnitt 4). Rein funktional: kein Store, kein DOM, keine BL.t-Aufrufe (Texte nur als Schlüssel).
   Eingabe: Nächte aus M.pickSleep (src/core/71-health-map.js), Normwerte aus BL.data.sleepNorms (src/data/sleep-norms.js, wird erst beim Aufruf gelesen).

   BL.sleepDeep.METHODS   [{id, experimentell?, relativ?}] m1 … m7
   BL.sleepDeep.compute(method, ctx) -> {methode, wert, einheit, key, params, unsicher, experimentell, relativ, details}
     ctx = {nights: [pickSleep-Eintrag, …] (Array, Reihenfolge egal – wird nach datum sortiert; der Eintrag mit ctx.today bzw. der letzte ist „heute“),
            pz: {naechte: [pz_naechte-Dokument, …], kalibrierung: pz_kalibrierung/aktuell}, profil: {alter, geschlecht}, today: "YYYY-MM-DD" (optional)}
     pickSleep-Eintrag = {datum, nacht:{tief, schlaf, phasen?, teile?, ohneDaten_min?, …}, quelle:"fitbit"|"withings", grund, unsicher, alt:{fitbit, withings}}
     wert = null, wenn die Methode nicht rechnen kann; key nennt dann den Grund (sd.zuwenig, sd.keine_nacht, sd.m2.zu_kurz, sd.m4.keine_phasen, sd.m4.kein_tief,
     sd.m5.kein_alter, sd.m5.kein_band, sd.m6.nur_eine, sd.m7.eingeschraenkt …). Im Normalfall ist key "sd.<id>".
   Methoden
     m1 Minuten (Gerätewert)  m2 Anteil an der Schlafzeit  m3 eigene Basislinie (Median/IQR 14 und 28 Tage, Theil-Sen-Trend)
     m4 Tiefschlaf in den ersten 3,5 h (experimentell)  m5 Normwert (grober Bereich laut Tabelle, immer unsicher)  m6 Gerätevergleich Fitbit gegen Withings
     m7 Puls-Index (nur relativ, in % gegen die eigene Basis; nie Minuten). Nur m7 liest pz_naechte (idx.tief).
   Hilfsfunktionen: median, quartiles, theilSen, rle, normBand.

   EEG-Kalibrierung (Paket E1, PLAN-EEG-SCHLAF 3.6): BL.sleepEeg (src/core/73-sleep-eeg.js) wirkt als Schicht VOR compute und liefert korrigierte Nächte.
   Neue Felder in `nacht`: tief_quelle "geraet"|"eeg"|"kal", tief_geraet (Originalwert), kal {faktor, lo, hi, n, unsicher}, tief_lo, tief_hi. M1, M2, M3 melden sie in params
   (tief_quelle, tief_geraet, kal_n, bei kal zusätzlich tief_lo/tief_hi) und setzen `unsicher`, wenn die Kalibrierung unsicher ist. M4 rechnet gegen tief_geraet
   (die Phasen stammen vom Gerät). M5 liest nacht.tief wie bisher. M6 liest die Rohwerte aus alt.*. Es gibt keine Methode M8.

   M4 und Lücken: die Zeitleiste ist die RLE-Folge `phasen` der Nacht (Minuten ab Beginn des ersten Abschnitts). Lücken ZWISCHEN Abschnitten bzw. zusammengeführten
   Teilen stehen als N in `phasen` und laufen als Zeit mit (kein Tiefschlaf darin). Minuten ohne Daten am Anfang/Ende einer Sitzung stehen nicht in `phasen`
   (siehe docs/INTEGRATION.md, S1) und fehlen deshalb in der Zeitleiste; bei zusammengeführten Nächten verschiebt das den Nachteil um höchstens `ohneDaten_min`.
   Beides wird gemeldet: params.luecke_min (N im Fenster), params.abgedeckt_min (Minuten mit Daten im Fenster), params.ohneDaten_min und params.teile; sobald
   eines davon ≠ 0 ist, gilt der Wert als unsicher und details.einschraenkung = "sd.m4.einschraenkung_luecke".
   =================================================================== */
(function(){
  "use strict";
  var S = BL.sleepDeep = {};
  var DAY = 86400000;
  var MIN_MEDIAN = 7, MIN_TREND = 10, MIN_BASIS_PZ = 10, M4_FENSTER = 210;

  S.METHODS = [{id: "m1", experimentell: false}, {id: "m2"}, {id: "m3"}, {id: "m4", experimentell: true}, {id: "m5"}, {id: "m6"}, {id: "m7", relativ: true}];

  function isNum(x){ return typeof x === "number" && isFinite(x); }
  function r1(x){ return Math.round(x * 10) / 10; }
  function r2(x){ return Math.round(x * 100) / 100; }

  /* ---------- Statistik ---------- */
  /* Quantil per lineare Interpolation (wie quant in modules/pz/script.js) */
  function quant(arr, q){
    var a = (Array.isArray(arr) ? arr : []).filter(isNum).sort(function(x, y){ return x - y; });
    if(!a.length) return null;
    var pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return a[lo] + (a[hi] - a[lo]) * (pos - lo);
  }
  function median(arr){ return quant(arr, 0.5); }
  function quartiles(arr){
    var q1 = quant(arr, 0.25), md = quant(arr, 0.5), q3 = quant(arr, 0.75);
    return q1 == null ? null : {q1: q1, med: md, q3: q3, iqr: q3 - q1};
  }
  /* Theil-Sen: Median aller paarweisen Steigungen (Punkte mit gleichem x werden übersprungen); Einheit y pro x; null bei < 2 verwertbaren Paaren */
  function theilSen(points){
    var p = (Array.isArray(points) ? points : []).filter(function(a){ return a && isNum(a.x) && isNum(a.y); }), s = [], i, j;
    for(i = 0; i < p.length; i++) for(j = i + 1; j < p.length; j++) if(p[j].x !== p[i].x) s.push((p[j].y - p[i].y) / (p[j].x - p[i].x));
    return s.length ? median(s) : null;
  }
  /* RLE-String „L40,D50,N12“ -> [{level, min}] (ungültige Teile werden ignoriert; gleiche Form wie M.phasenParse in 71-health-map.js, hier eigenständig, damit die Datei allein läuft) */
  function rle(str){
    var out = [];
    String(str == null ? "" : str).split(",").forEach(function(t){ var m = /^([LDRWAN])(\d+)$/.exec(t.trim()); if(m) out.push({level: m[1], min: +m[2]}); });
    return out;
  }
  S.median = median; S.quartiles = quartiles; S.theilSen = theilSen; S.rle = rle;

  /* ---------- Normwerte ---------- */
  function norms(){ return (BL.data && BL.data.sleepNorms) || {tabelle: [], quellen: [], widerspruch: false}; }
  function geschl(g){
    var s = String(g == null ? "" : g).trim().toLowerCase();
    if(/^(m|männlich|maennlich|male|mann)$/.test(s)) return "m";
    if(/^(w|f|weiblich|female|frau)$/.test(s)) return "w";
    return null;
  }
  /* Zeile der Normtabelle für Alter (Jahre) und Geschlecht; Zeile mit passendem Geschlecht geht vor einer ohne Geschlecht; keine passende Zeile -> null */
  function normBand(alter, geschlecht){
    if(!isNum(alter)) return null;
    var g = geschl(geschlecht), hit = null;
    (norms().tabelle || []).forEach(function(r){
      if(alter < r.von || alter > r.bis) return;
      if(r.geschlecht != null && r.geschlecht !== g) return;
      if(!hit || (hit.geschlecht == null && r.geschlecht != null)) hit = r;
    });
    return hit;
  }
  S.normBand = normBand;

  /* ---------- Eingaben ---------- */
  function dayIdx(datum){ var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(datum || "")); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : null; }
  function sorted(ctx){
    var a = ctx && Array.isArray(ctx.nights) ? ctx.nights : [];
    return a.filter(function(n){ return n && n.nacht && dayIdx(n.datum) != null; }).sort(function(p, q){ return dayIdx(p.datum) - dayIdx(q.datum); });
  }
  function heute(ctx){
    var a = sorted(ctx), t = ctx && ctx.today ? ctx.today : (a.length ? a[a.length - 1].datum : null), hit = null;
    a.forEach(function(n){ if(n.datum === t) hit = n; });
    return {list: a, entry: hit, today: t, idx: dayIdx(t)};
  }
  function res(id, o){
    var m = null; S.METHODS.forEach(function(x){ if(x.id === id) m = x; });
    var out = {methode: id, wert: null, einheit: null, key: "sd." + id, params: {}, unsicher: false, experimentell: !!(m && m.experimentell), relativ: !!(m && m.relativ), details: {}};
    for(var k in o) out[k] = o[k];
    return out;
  }
  function unsure(e){ return !!(e && (e.unsicher || (e.nacht && e.nacht.unsicher))); }
  /* wie unsure, zusätzlich bei unsicherer EEG-Kalibrierung der Nacht (M1–M3) */
  function unsureK(e){ return unsure(e) || !!(e && e.nacht && e.nacht.kal && e.nacht.kal.unsicher); }
  /* Herkunft des Tiefschlafwerts für params (E1): Quelle, Gerätewert, Anzahl Paare der Kalibrierung, Spanne bei kal */
  function herkunft(n){
    var o = {tief_quelle: n.tief_quelle || "geraet", tief_geraet: isNum(n.tief_geraet) ? n.tief_geraet : n.tief, kal_n: n.kal && isNum(n.kal.n) ? n.kal.n : null};
    if(n.kal){ o.tief_lo = isNum(n.tief_lo) ? n.tief_lo : null; o.tief_hi = isNum(n.tief_hi) ? n.tief_hi : null; }
    return o;
  }
  function mit(a, b){ for(var k in b) a[k] = b[k]; return a; }
  function schlafAnteil(n){
    return n && isNum(n.tief) && isNum(n.schlaf) && n.schlaf >= 60 ? r1(n.tief / n.schlaf * 100) : null;
  }

  /* ---------- Methoden ---------- */
  function m1(ctx){
    var h = heute(ctx), id = "m1";
    if(!h.entry || !isNum(h.entry.nacht.tief)) return res(id, {key: "sd.keine_nacht"});
    return res(id, {wert: h.entry.nacht.tief, einheit: "min", unsicher: unsureK(h.entry), params: mit({tief: h.entry.nacht.tief, quelle: h.entry.quelle || null}, herkunft(h.entry.nacht))});
  }

  function m2(ctx){
    var h = heute(ctx), id = "m2";
    if(!h.entry) return res(id, {key: "sd.keine_nacht"});
    var n = h.entry.nacht, w = schlafAnteil(n);
    if(w == null) return res(id, {key: "sd.m2.zu_kurz", einheit: "%", params: {tief: isNum(n.tief) ? n.tief : null, schlaf: isNum(n.schlaf) ? n.schlaf : null, min_schlaf: 60}});
    return res(id, {wert: w, einheit: "%", unsicher: unsureK(h.entry), params: mit({tief: n.tief, schlaf: n.schlaf}, herkunft(n))});
  }

  function m3(ctx){
    var h = heute(ctx), id = "m3";
    if(!h.entry || !isNum(h.entry.nacht.tief)) return res(id, {key: "sd.keine_nacht"});
    var dev = h.entry.quelle, tief = h.entry.nacht.tief;
    var same = h.list.filter(function(n){ return n.quelle === dev && isNum(n.nacht.tief); });
    function win(from, to){   /* Tage vor heute: from..to (einschließlich) */
      return same.filter(function(n){ var d = h.idx - dayIdx(n.datum); return d >= from && d <= to; });
    }
    var b14 = win(1, 14), b28 = win(1, 28);
    var v14 = b14.map(function(n){ return n.nacht.tief; }), v28 = b28.map(function(n){ return n.nacht.tief; });
    if(v14.length < MIN_MEDIAN) return res(id, {key: "sd.zuwenig", einheit: "min", params: {n: v14.length, min: MIN_MEDIAN, quelle: dev}});
    var q14 = quartiles(v14), q28 = v28.length >= MIN_MEDIAN ? quartiles(v28) : null;
    var pts = win(0, 27).map(function(n){ return {x: dayIdx(n.datum), y: n.nacht.tief}; });
    var trend = pts.length >= MIN_TREND ? theilSen(pts) : null;
    var abw = tief - q14.med;
    /* Mischreihe: heute EEG-Wert, die Basis aber (teils) unkalibrierte Gerätewerte -> Vergleich Ungleicher, als unsicher kennzeichnen (Opus-Befund K1) */
    var misch = h.entry.nacht.tief_quelle === "eeg" && b14.some(function(n){ return (n.nacht.tief_quelle || "geraet") === "geraet"; });
    return res(id, {wert: r1(abw), einheit: "min", unsicher: unsureK(h.entry) || misch,
      params: mit(herkunft(h.entry.nacht), {tief: tief, mischreihe: misch || undefined, quelle: dev, med14: r1(q14.med), iqr14: r1(q14.iqr), med28: q28 ? r1(q28.med) : null, iqr28: q28 ? r1(q28.iqr) : null,
        abw_iqr: q14.iqr > 0 ? r2(abw / q14.iqr) : null, trend_woche: trend == null ? null : r2(trend * 7), n14: v14.length, n28: v28.length, n_trend: pts.length})});
  }

  function m4(ctx){
    var h = heute(ctx), id = "m4";
    if(!h.entry || !isNum(h.entry.nacht.tief)) return res(id, {key: "sd.keine_nacht", einheit: "%"});
    var n = h.entry.nacht, seg = rle(n.phasen);
    if(!seg.length) return res(id, {key: "sd.m4.keine_phasen", einheit: "%"});
    var i = 0; while(i < seg.length && (seg[i].level === "W" || seg[i].level === "N")) i++;
    if(i >= seg.length) return res(id, {key: "sd.m4.keine_phasen", einheit: "%"});
    var el = 0, tief35 = 0, luecke = 0, abg = 0;
    for(; i < seg.length && el < M4_FENSTER; i++){
      var take = Math.min(seg[i].min, M4_FENSTER - el);
      if(seg[i].level === "N") luecke += take; else abg += take;
      if(seg[i].level === "D") tief35 += take;
      el += take;
    }
    var ohne = isNum(n.ohneDaten_min) ? n.ohneDaten_min : 0, teile = isNum(n.teile) ? n.teile : 1;
    var tiefG = isNum(n.tief_geraet) ? n.tief_geraet : n.tief;   /* die Phasen stammen vom Gerät: Nenner ist der Gerätewert, nie der EEG- oder kalibrierte Wert */
    var params = {tief35: tief35, tief: n.tief, tief_geraet: tiefG, fenster_min: M4_FENSTER, abgedeckt_min: abg, luecke_min: luecke, ohneDaten_min: ohne, teile: teile};
    var eingeschraenkt = luecke > 0 || abg < M4_FENSTER || ohne > 0 || teile > 1;
    if(!(tiefG > 0)) return res(id, {key: "sd.m4.kein_tief", einheit: "%", params: params, unsicher: true, details: eingeschraenkt ? {einschraenkung: "sd.m4.einschraenkung_luecke"} : {}});
    return res(id, {wert: r1(Math.min(100, tief35 / tiefG * 100)), einheit: "%", params: params, unsicher: unsure(h.entry) || eingeschraenkt,
      details: eingeschraenkt ? {einschraenkung: "sd.m4.einschraenkung_luecke"} : {}});
  }

  function m5(ctx){
    var h = heute(ctx), id = "m5", N = norms();
    var base = {quellen: (N.quellen || []).slice(), widerspruch: !!N.widerspruch, widerspruch_key: N.widerspruch_key || "sd.m5.widerspruch"};
    if(!h.entry) return res(id, {key: "sd.keine_nacht", einheit: "%", unsicher: true, params: base});
    var w = schlafAnteil(h.entry.nacht), p = ctx && ctx.profil ? ctx.profil : {};
    base.tief = h.entry.nacht.tief; base.schlaf = h.entry.nacht.schlaf; base.lo = null; base.hi = null; base.lage = null; base.mittel = null; base.sem = null; base.alter = isNum(p.alter) ? p.alter : null;
    if(w == null) return res(id, {key: "sd.m2.zu_kurz", einheit: "%", unsicher: true, params: base});
    if(!isNum(p.alter)) return res(id, {wert: w, einheit: "%", key: "sd.m5.kein_alter", unsicher: true, params: base});
    var row = normBand(p.alter, p.geschlecht);
    if(!row) return res(id, {wert: w, einheit: "%", key: "sd.m5.kein_band", unsicher: true, params: base});
    base.quelle = row.quelle; base.mittel = isNum(row.mittel) ? row.mittel : null; base.sem = isNum(row.sem) ? row.sem : null;
    var key = "sd.m5.nur_mittel";
    if(isNum(row.lo) && isNum(row.hi)){ base.lo = row.lo; base.hi = row.hi; base.lage = w < row.lo ? "unter" : w > row.hi ? "ueber" : "im"; key = "sd.m5"; }
    return res(id, {wert: w, einheit: "%", key: key, unsicher: true, params: base});
  }

  function m6(ctx){
    var h = heute(ctx), id = "m6";
    if(!h.entry) return res(id, {key: "sd.keine_nacht", einheit: "min", unsicher: true});
    function diff(e){ var a = e && e.alt; return a && a.fitbit && a.withings && isNum(a.fitbit.tief) && isNum(a.withings.tief) ? a.fitbit.tief - a.withings.tief : null; }
    var d = diff(h.entry), a = h.entry.alt || {};
    var f = a.fitbit && isNum(a.fitbit.tief) ? a.fitbit.tief : null, wi = a.withings && isNum(a.withings.tief) ? a.withings.tief : null;
    if(d == null) return res(id, {key: "sd.m6.nur_eine", einheit: "min", unsicher: true, params: {fitbit: f, withings: wi, diff: null, med14: null, n: 0}});
    var ds = h.list.filter(function(n){ var k = h.idx - dayIdx(n.datum); return k >= 0 && k <= 13; }).map(diff).filter(isNum);
    return res(id, {wert: d, einheit: "min", unsicher: true, params: {fitbit: f, withings: wi, diff: d, med14: median(ds), n: ds.length},
      details: {geraete: (norms().geraete || []).slice()}});
  }

  function m7(ctx){
    var h = heute(ctx), id = "m7", pz = ctx && ctx.pz ? ctx.pz : {}, kal = pz.kalibrierung || null;
    var all = (Array.isArray(pz.naechte) ? pz.naechte : []).filter(function(n){ return n && dayIdx(n.datum) != null; }).sort(function(p, q){ return dayIdx(p.datum) - dayIdx(q.datum); });
    var today = h.today || (all.length ? all[all.length - 1].datum : null), t = null;
    all.forEach(function(n){ if(n.datum === today) t = n; });
    var base = {zielTief: kal && isNum(kal.zielTief) ? kal.zielTief : null, cD: kal && isNum(kal.cD) ? kal.cD : null, kalN: kal && isNum(kal.n) ? kal.n : null,
      zielQuelle: kal && kal.ziel_quelle ? kal.ziel_quelle : null, zielN: kal && isNum(kal.ziel_n) ? kal.ziel_n : null};
    if(!t || !t.idx || !isNum(t.idx.tief)) return res(id, {key: "sd.keine_nacht", einheit: "%", params: base});
    if(t.eingeschraenkt) return res(id, {key: "sd.m7.eingeschraenkt", einheit: "%", unsicher: true, params: base});
    var prev = all.filter(function(n){ return dayIdx(n.datum) < dayIdx(today) && !n.eingeschraenkt && n.idx && isNum(n.idx.tief); });
    var vals = prev.slice(-28).map(function(n){ return n.idx.tief; });
    base.idx = t.idx.tief; base.n = vals.length; base.kalibriert = !!t.kalibriert;
    if(vals.length < MIN_BASIS_PZ) return res(id, {key: "sd.zuwenig", einheit: "%", unsicher: true, params: base});
    var b = median(vals);
    base.basis = r1(b);
    if(!(b > 0)) return res(id, {key: "sd.zuwenig", einheit: "%", unsicher: true, params: base});
    return res(id, {wert: r1(t.idx.tief / b * 100 - 100), einheit: "%", unsicher: !t.kalibriert || !kal, params: base});
  }

  var FN = {m1: m1, m2: m2, m3: m3, m4: m4, m5: m5, m6: m6, m7: m7};
  S.compute = function(method, ctx){
    var f = FN[method];
    return f ? f(ctx || {}) : {methode: String(method), wert: null, einheit: null, key: "sd.unbekannt", params: {}, unsicher: true, experimentell: false, relativ: false, details: {}};
  };
})();
