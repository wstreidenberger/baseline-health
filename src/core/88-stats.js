/* ===================================================================
   BL.stats / BL.experiments – Statistik und Selbstversuche (N-of-1) (PLAN-STUFE2 F2). Besitzer: C5.

   BL.stats   (rein funktional, deterministisch)
     mean(a) sd(a) median(a)
     effect(a, b, opts?)   Vorher (a) gegen Nachher (b): {diff, g (Hedges), ki95 [lo, hi] (Bootstrap 2000, Perzentile), n_a, n_b, mean_a, mean_b, zu_wenig}
     spearman(x, y)        {rho, n, p_naeherung, zu_wenig}  (mittlere Ränge, p über t-Näherung, erst ab n = 10)
     lagged(serX, serY, lag)   Paare (X am Tag d, Y am Tag d + lag) aus zwei Reihen {datum: Zahl}: {x, y, tage}
     zusammenhang(opts)    Reihen laden, Lag, Fenster, Spearman: {n, rho, p_naeherung, punkte, ...}
     mehrfachtest(k)       Hinweistext zu k Vergleichen; bonferroni(k) = 0,05 / k
     series(quelle, key, von, bis) -> Promise<{datum: Zahl}>   Messreihen aus den Collections (Quellen: siehe CATALOG)
     catalog() -> [{quelle, key, id, label, einheit, dec}]   Auswahlliste für Experimente und Zusammenhänge
   BL.experiments   experimente/{id}: list get save remove evaluate finish addStoerfaktor removeStoerfaktor windows status
   Die Statistik beschreibt Daten; sie belegt keine Ursache und keine Wirkung. Mit weniger als 7 Werten je Fenster wird nur "zu wenig Daten" gemeldet (Quelle pf_werte, Wochenwerte: weniger als 2; mit weniger als 7 nur Mittelwerte, ohne Effektstärke und Intervall).
   Zufall nur über mulberry32 mit festem Startwert, damit dieselben Daten dasselbe Konfidenzintervall ergeben.
   =================================================================== */
(function(){
  "use strict";
  var S = BL.stats = {};
  var MIN_N = 7, MIN_N_RHO = 10, BOOT = 2000, PF_MIN_N = 2;   /* PF_MIN_N: Wochenwerte der Pflege (pf_werte), je Fenster mindestens 2 Werte */

  /* ---------- Zahlen ---------- */
  function isNum(x){ return typeof x === "number" && isFinite(x); }
  function clean(a){ return (Array.isArray(a) ? a : []).filter(isNum); }
  function mean(a){ a = clean(a); if(!a.length) return null; var s = 0, i; for(i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function sd(a){
    a = clean(a); if(a.length < 2) return null;
    var m = mean(a), s = 0, i; for(i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m);
    return Math.sqrt(s / (a.length - 1));
  }
  function median(a){
    a = clean(a).slice().sort(function(p, q){ return p - q; }); if(!a.length) return null;
    var m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function rnd(x, d){ var f = Math.pow(10, d == null ? 2 : d); return Math.round(x * f) / f; }
  S.mean = mean; S.sd = sd; S.median = median;

  /* mulberry32: kleiner, seedbarer Zufallsgenerator (0 <= x < 1) */
  function mulberry32(seed){
    var a = seed >>> 0;
    return function(){
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  S.rng = mulberry32;

  /* ---------- Effekt: Vorher gegen Nachher ---------- */
  /* diff = Mittel(b) - Mittel(a). g = Hedges g (Standardabweichungs-Einheiten, mit Korrektur für kleine Stichproben).
     ki95 = Perzentil-Bootstrap der Mittelwertdifferenz (2000 Ziehungen mit Zurücklegen, je Seite). */
  function effect(a, b, opts){
    opts = opts || {};
    a = clean(a); b = clean(b);
    var minN = isNum(opts.minN) && opts.minN >= 2 ? opts.minN : MIN_N;
    var na = a.length, nb = b.length, out = {diff: null, g: null, ki95: null, n_a: na, n_b: nb, mean_a: mean(a), mean_b: mean(b), sd_a: sd(a), sd_b: sd(b), zu_wenig: na < minN || nb < minN};
    if(!na || !nb) return out;
    out.diff = out.mean_b - out.mean_a;
    if(na < 2 || nb < 2) return out;
    var sp = Math.sqrt(((na - 1) * out.sd_a * out.sd_a + (nb - 1) * out.sd_b * out.sd_b) / (na + nb - 2));
    if(sp > 0){
      var J = 1 - 3 / (4 * (na + nb) - 9);
      out.g = out.diff / sp * J;
    }
    var rand = mulberry32(isNum(opts.seed) ? opts.seed : 20261102), n = opts.boot || BOOT, d = [], i, j, sa, sb;
    for(i = 0; i < n; i++){
      sa = 0; for(j = 0; j < na; j++) sa += a[Math.floor(rand() * na)];
      sb = 0; for(j = 0; j < nb; j++) sb += b[Math.floor(rand() * nb)];
      d.push(sb / nb - sa / na);
    }
    d.sort(function(p, q){ return p - q; });
    out.ki95 = [d[Math.floor(0.025 * (n - 1))], d[Math.ceil(0.975 * (n - 1))]];
    return out;
  }
  S.effect = effect;

  /* ---------- Spearman ---------- */
  function lgamma(x){
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, tmp = x + 5.5, ser = 1.000000000190015, j;
    tmp -= (x + 0.5) * Math.log(tmp);
    for(j = 0; j < 6; j++){ y += 1; ser += c[j] / y; }
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }
  function betacf(a, b, x){
    var FPMIN = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, m, aa, del, h;
    if(Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d; h = d;
    for(m = 1; m <= 300; m++){
      var m2 = 2 * m;
      aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if(Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if(Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if(Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if(Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; del = d * c; h *= del;
      if(Math.abs(del - 1) < 3e-14) break;
    }
    return h;
  }
  /* regularisierte unvollständige Betafunktion I_x(a, b) */
  function ibeta(x, a, b){
    if(x <= 0) return 0;
    if(x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  /* zweiseitiger p-Wert der t-Verteilung */
  function pT(t, df){ return ibeta(df / (df + t * t), df / 2, 0.5); }
  S.pT = pT;
  /* mittlere Ränge (Bindungen teilen sich den Durchschnitt) */
  function ranks(v){
    var idx = v.map(function(x, i){ return i; }).sort(function(p, q){ return v[p] - v[q]; }), r = new Array(v.length), i = 0, j, k, avg;
    while(i < idx.length){
      j = i; while(j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++;
      avg = (i + j) / 2 + 1;
      for(k = i; k <= j; k++) r[idx[k]] = avg;
      i = j + 1;
    }
    return r;
  }
  function pearson(x, y){
    var mx = mean(x), my = mean(y), sxy = 0, sxx = 0, syy = 0, i;
    for(i = 0; i < x.length; i++){ sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) * (x[i] - mx); syy += (y[i] - my) * (y[i] - my); }
    return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
  }
  function spearman(x, y){
    var px = [], py = [], i, n = Math.min(x ? x.length : 0, y ? y.length : 0);
    for(i = 0; i < n; i++) if(isNum(x[i]) && isNum(y[i])){ px.push(x[i]); py.push(y[i]); }
    n = px.length;
    var out = {rho: null, n: n, p_naeherung: null, zu_wenig: n < MIN_N_RHO};
    if(n < 3) return out;
    var rho = pearson(ranks(px), ranks(py));
    if(rho == null) return out;
    out.rho = rho;
    if(n >= MIN_N_RHO){
      if(Math.abs(rho) >= 1) out.p_naeherung = 0;
      else out.p_naeherung = pT(rho * Math.sqrt((n - 2) / (1 - rho * rho)), n - 2);
    }
    return out;
  }
  S.spearman = spearman;

  /* Y um lag Tage nach X: Paare (X am Tag d, Y am Tag d + lag), nur wo beide Werte da sind */
  function addDays(s, n){ var p = s.split("-"); var d = new Date(+p[0], +p[1] - 1, +p[2] + n, 12); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function lagged(serX, serY, lag){
    lag = Math.round(lag || 0);
    var x = [], y = [], tage = [];
    Object.keys(serX || {}).sort().forEach(function(d){
      var vx = serX[d], vy = serY ? serY[lag ? addDays(d, lag) : d] : null;
      if(isNum(vx) && isNum(vy)){ x.push(vx); y.push(vy); tage.push(d); }
    });
    return {x: x, y: y, tage: tage};
  }
  S.lagged = lagged;

  /* ---------- Mehrfachtests ---------- */
  S.bonferroni = function(k){ return k > 0 ? 0.05 / k : 0.05; };
  function de1(x){ return String(rnd(x, 3)).replace(".", ","); }
  S.mehrfachtest = function(k){
    k = Math.max(1, Math.round(k || 1));
    var p = {k: k, erwartet: de1(k * 0.05), schwelle: de1(0.05 / k)};
    var fb = "Bei " + k + " Vergleichen sind etwa " + p.erwartet + " Zufallstreffer zu erwarten (je Vergleich 5 %); die Bonferroni-Schwelle liegt bei " + p.schwelle + ".";
    try{ if(BL.t){ var t = BL.t("exp.mehrfach", p); if(t && t !== "exp.mehrfach") return t; } }catch(e){}
    return fb;
  };

  /* ===================================================================
     Messreihen
     =================================================================== */
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  function db(){ return BL.store(""); }
  async function between(d, coll, field, von, bis){
    var list;
    try{ list = rowsOf(await d.collection(coll).where(field, ">=", von).get()); }
    catch(e){ list = rowsOf(await d.collection(coll).get()); }
    return list.filter(function(r){ var v = String(r[field] || ""); return v >= von && v <= bis; });
  }
  function dayMean(map){ var o = {}; Object.keys(map).forEach(function(d){ o[d] = mean(map[d]); }); return o; }

  /* hc_tage-Typen: Kurzname -> [Typ im Dokument, Feld, Kennzahl] */
  var HC = {
    Ruhepuls: ["Ruhepuls", "Ruheherzfrequenz", "avg"], HRV: ["HRV", "HRV (Nacht, RMSSD)", "avg"], Gewicht: ["Gewicht", "Gewicht", "avg"],
    Schritte: ["Schritte", "Schritte", "sum"], SpO2: ["SpO2", "SpO2 (%)", "avg"], Atmung: ["Atmung", "Atemfrequenz pro Minute", "avg"],
    VO2max: ["VO2max", "VO2max (ml/min/kg)", "avg"], Energie: ["Verbrannte Energie", "Gesamtkalorien", "sum"], Koerperfett: ["Gewicht", "Körperfettanteil", "avg"]
  };
  /* Arbeitssätze wie im Trainingsmodul: ausgefüllt, nicht als nicht erledigt markiert, kein Aufwärmsatz */
  function workSets(e, katalog){ return BL.tlSaetze.arbeitssaetze(e, katalog); }      /* Zählregel wie im Trainingsmodul (core/84-tl-saetze.js) */
  function numOr(x, d){ return isNum(x) ? x : d; }

  var LOADERS = {
    hc_tage: async function(d, key, von, bis){
      var spec = HC[key] || [key, null, "avg"], rows = await between(d, "hc_tage", "datum", von, bis), out = {};
      rows.forEach(function(r){
        if(r.typ !== spec[0] || !r.felder) return;
        var f = spec[1] ? r.felder[spec[1]] : r.felder[Object.keys(r.felder)[0]];
        if(f && isNum(f[spec[2]])) out[r.datum] = f[spec[2]];
      });
      return out;
    },
    hc_schlaf: async function(d, key, von, bis){
      var rows = await between(d, "hc_schlaf", "datum", von, bis), pick = BL.healthMap.pickSleep(rows), out = {};
      var f = {dauer: "schlaf", tief: "tief", rem: "rem", leicht: "leicht", wach: "wach"}[key] || "schlaf";
      Object.keys(pick).forEach(function(dt){ var v = pick[dt].nacht[f]; if(isNum(v)) out[dt] = v; });
      return out;
    },
    /* Zahlen-Schritte der Pflege (RM-1211 R1): key = "<routineId>.<schrittId>"; ein Wert je Tag aus pf_log.werte (mehrere Einträge am Tag: der zuletzt gespeicherte), Übersprungenes zählt nicht */
    pf_werte: async function(d, key, von, bis){
      var k = String(key || ""), i = k.indexOf("."), out = {}, tt = {};
      if(i <= 0 || i >= k.length - 1) return out;
      var rid = k.slice(0, i), sid = k.slice(i + 1);
      (await between(d, "pf_log", "datum", von, bis)).forEach(function(r){
        if(r.routine !== rid || r.uebersprungen === true || !r.werte || !isNum(r.werte[sid])) return;
        var t = isNum(r.t) ? r.t : 0;
        if(!(r.datum in out) || t >= tt[r.datum]){ out[r.datum] = r.werte[sid]; tt[r.datum] = t; }
      });
      return out;
    },
    pz_erholung: async function(d, key, von, bis){
      var out = {}; (await between(d, "pz_erholung", "datum", von, bis)).forEach(function(r){ if(isNum(r[key || "score"])) out[r.datum] = r[key || "score"]; });
      return out;
    },
    pz_tage: async function(d, key, von, bis){
      var out = {};
      (await between(d, "pz_tage", "datum", von, bis)).forEach(function(r){
        var v = null, z = Array.isArray(r.z) ? r.z : [];
        if(key === "z2") v = numOr(z[1], null);
        else if(key === "zhart") v = (numOr(z[2], 0) + numOr(z[3], 0) + numOr(z[4], 0));
        else if(isNum(r[key])) v = r[key];
        if(isNum(v)) out[r.datum] = v;
      });
      return out;
    },
    befinden: async function(d, key, von, bis){
      var out = {}; (await between(d, "befinden", "datum", von, bis)).forEach(function(r){ if(r.werte && isNum(r.werte[key])) out[r.datum] = r.werte[key]; });
      return out;
    },
    hc_blutdruck: async function(d, key, von, bis){
      var by = {}; (await between(d, "hc_blutdruck", "datum", von, bis)).forEach(function(r){ if(isNum(r[key])) (by[r.datum] || (by[r.datum] = [])).push(r[key]); });
      return dayMean(by);
    },
    ernaehrung_log: async function(d, key, von, bis){
      var lm = {}; rowsOf(await d.collection("lebensmittel").get()).forEach(function(f){ lm[f.id] = f; });
      var f = key === "protein" ? "protein_g" : "kcal", out = {};
      (await between(d, "ernaehrung_log", "datum", von, bis)).forEach(function(r){
        if(BL.erCheck ? !BL.erCheck.zaehlt(r) : r.auswerten === false) return;   /* vom Nutzer ausgeschlossener Tag (core/79-er-check.js): kein Punkt */
        var s = 0, any = false;
        (r.mahlzeiten || []).forEach(function(m){ (m.items || []).forEach(function(it){ var l = lm[it.ref]; if(l && isNum(l[f]) && isNum(it.f)){ s += l[f] * it.f; any = true; } }); });
        if(any) out[r.datum] = Math.round(s);
      });
      return out;
    },
    sessions: async function(d, key, von, bis){
      var out = {}, kat = null;
      try{ var ps = await d.doc("config/plan").get(); kat = ps && ps.exists ? (ps.data() || {}).catalog : null; }catch(e){}
      (await between(d, "sessions", "date", von, bis)).forEach(function(s){
        if(!s.finished || s.fake) return;
        var n = 0; (s.ex || []).forEach(function(e){ n += workSets(e, kat).length; });
        out[s.date] = (out[s.date] || 0) + n;
      });
      return out;
    },
    hc_glukose: async function(d, key, von, bis){
      var out = {}; (await between(d, "hc_glukose", "datum", von, bis)).forEach(function(r){ if(r.kennzahlen && isNum(r.kennzahlen[key])) out[r.datum] = r.kennzahlen[key]; });
      return out;
    }
  };
  S.QUELLEN = Object.keys(LOADERS);

  S.series = async function(quelle, key, von, bis){
    var f = LOADERS[quelle]; if(!f) throw new Error("Unbekannte Quelle: " + quelle);
    var d = await db(); if(!d) return {};
    return f(d, key, von, bis);
  };

  /* Auswahlliste. label über BL.t (exp.s.<name>); Befinden-Dimensionen folgen der Konfiguration des Check-ins */
  var BASE = [
    ["hc_tage", "Ruhepuls", "ruhepuls", "bpm", 0], ["hc_tage", "HRV", "hrv", "ms", 0], ["hc_tage", "Gewicht", "gewicht", "kg", 1], ["hc_tage", "Schritte", "schritte", "", 0],
    ["hc_tage", "SpO2", "spo2", "%", 1], ["hc_tage", "Atmung", "atmung", "/min", 1], ["hc_tage", "VO2max", "vo2max", "ml/min/kg", 1],
    ["hc_schlaf", "dauer", "schlaf_dauer", "min", 0], ["hc_schlaf", "tief", "schlaf_tief", "min", 0], ["hc_schlaf", "rem", "schlaf_rem", "min", 0],
    ["pz_erholung", "score", "erholung", "", 0], ["pz_tage", "z2", "z2", "min", 0], ["pz_tage", "trimp", "trimp", "", 0],
    ["hc_blutdruck", "sys", "bp_sys", "mmHg", 0], ["hc_blutdruck", "dia", "bp_dia", "mmHg", 0],
    ["ernaehrung_log", "kcal", "kcal", "kcal", 0], ["ernaehrung_log", "protein", "protein", "g", 0], ["sessions", "saetze", "saetze", "", 0],
    ["hc_glukose", "mittel", "glu_mittel", "mg/dl", 0], ["hc_glukose", "tir_70_180", "glu_tir", "%", 0]
  ];
  var DIM_KEYS = ["energie", "stimmung", "stress", "libido", "verdauung", "haut", "schlafgefuehl", "schmerzen"];
  function T(k, p, fb){ try{ if(BL.t){ var x = BL.t(k, p); if(x && x !== k) return x; } }catch(e){} return fb || k; }
  /* Paket A (E14): Bereich je Quelle (Experimente bleiben sichtbar; Quellen ausgeblendeter Bereiche stehen nicht zur Wahl, laufende rechnen weiter) */
  var QUELLE_BEREICH = {sessions: "training", pf_werte: "skin"};
  S.bereichOf = function(quelle){ return Object.prototype.hasOwnProperty.call(QUELLE_BEREICH, quelle) ? QUELLE_BEREICH[quelle] : "health"; };
  /** Quelle (Bereich) an? Ohne BL.bereiche immer. */
  S.quelleAn = function(quelle){ try{ return !BL.bereiche || BL.bereiche.an(S.bereichOf(quelle)); }catch(e){ return true; } };
  S.catalog = async function(){
    var out = BASE.map(function(b){ return {quelle: b[0], key: b[1], id: b[0] + ":" + b[1], label: T("exp.s." + b[2], null, b[1]), einheit: b[3], dec: b[4]}; });
    var dims = DIM_KEYS.map(function(k){ return {key: k, label: T("wb.dim." + k, null, k)}; });
    try{
      if(BL.wellbeing && BL.wellbeing.config){
        var c = await BL.wellbeing.config();
        dims = (c.dimensionen || []).filter(function(x){ return x.aktiv !== false; }).map(function(x){ return {key: x.key, label: x.label || T("wb.dim." + x.key, null, x.key)}; });
      }
    }catch(e){}
    dims.forEach(function(x){ out.push({quelle: "befinden", key: x.key, id: "befinden:" + x.key, label: x.label, einheit: "1-5", dec: 1}); });
    /* Zahlen-Schritte aus Haut & Pflege (Routinen mit schritte[i].zahl) */
    try{
      var d = await db();
      if(d) rowsOf(await d.collection("pf_routinen").get()).forEach(function(r){
        (r.schritte || []).forEach(function(st){
          if(st && st.zahl && st.id) out.push({quelle: "pf_werte", key: r.id + "." + st.id, id: "pf_werte:" + r.id + "." + st.id, label: (r.name ? r.name + ": " : "") + (st.zahl.label || st.text || st.id), einheit: "", dec: 0});
        });
      });
    }catch(e){}
    return out;
  };
  S.labelOf = function(z, cat){
    var id = (z.quelle || "") + ":" + (z.key || ""), c = (cat || []).filter(function(x){ return x.id === id; })[0];
    return c ? c.label : (z.label || z.key);
  };

  /* Zusammenhang zweier Reihen. opts: {x:{quelle,key}, y:{quelle,key}, lag:0|1, tage:30|60|90, heute:"YYYY-MM-DD"} */
  S.zusammenhang = async function(opts){
    var heute = opts.heute || ymd(new Date()), tage = opts.tage || 60, von = addDays(heute, -(tage - 1)), lag = opts.lag || 0;
    var res = await Promise.all([S.series(opts.x.quelle, opts.x.key, von, heute), S.series(opts.y.quelle, opts.y.key, von, addDays(heute, lag))]);
    var p = lagged(res[0], res[1], lag), r = spearman(p.x, p.y);
    return {n: r.n, rho: r.rho, p_naeherung: r.p_naeherung, zu_wenig: r.zu_wenig, lag: lag, tage: tage, von: von, bis: heute,
      punkte: p.x.map(function(v, i){ return {x: v, y: p.y[i], datum: p.tage[i]}; })};
  };
  function ymd(d){ return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  S.addDays = addDays; S.ymd = ymd;

  /* ===================================================================
     BL.experiments – experimente/{id}
     {id, titel, hypothese, intervention, start, ende|null, baseline_tage:14, zielgroessen:[{quelle, key, label, richtung}], stoerfaktoren:[{datum, art, notiz}],
      status:'geplant'|'laeuft'|'beendet', notiz, erstellt, geaendert, auswertung:{t, n_baseline, n_intervention, ergebnisse:[…]}|null, quelle}
     =================================================================== */
  var E = BL.experiments = {};
  var ARTEN = ["krankheit", "reise", "alkohol", "training_spitze", "sonstiges"];
  E.ARTEN = ARTEN.slice();
  function clone(o){ return JSON.parse(JSON.stringify(o)); }
  function uid(){ return (BL.guard && BL.guard.id ? BL.guard.id() : Math.random().toString(36).slice(2, 8)); }
  function isYmd(s){ return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function emit(id){ try{ BL.emit("experiment", {id: id}); }catch(e){} }

  E.list = async function(){
    var d = await db(); if(!d) return [];
    return rowsOf(await d.collection("experimente").get()).sort(function(a, b){ return String(b.start || "") < String(a.start || "") ? -1 : String(b.start || "") > String(a.start || "") ? 1 : 0; });
  };
  E.get = async function(id){
    var d = await db(); if(!d) return null;
    var s = await d.doc("experimente/" + id).get();
    return s && s.exists ? Object.assign({id: id}, s.data()) : null;
  };
  /* prüft und normiert; wirft Error mit verständlichem Text */
  E.normalize = function(inp){
    inp = inp || {};
    var titel = String(inp.titel || "").trim().slice(0, 80);
    if(!titel) throw new Error(T("exp.err.titel", null, "Der Titel fehlt."));
    if(!isYmd(inp.start)) throw new Error(T("exp.err.start", null, "Das Startdatum fehlt."));
    var ende = inp.ende ? inp.ende : null;
    if(ende && (!isYmd(ende) || ende < inp.start)) throw new Error(T("exp.err.ende", null, "Das Enddatum liegt vor dem Start."));
    var zg = (Array.isArray(inp.zielgroessen) ? inp.zielgroessen : []).slice(0, 8).filter(function(z){ return z && LOADERS[z.quelle] && z.key; }).map(function(z){
      return {quelle: z.quelle, key: String(z.key).slice(0, 60), label: String(z.label || z.key).slice(0, 60), richtung: ["hoch", "runter", "egal"].indexOf(z.richtung) >= 0 ? z.richtung : "egal"};
    });
    if(!zg.length) throw new Error(T("exp.err.ziele", null, "Wähle mindestens eine Zielgröße."));
    var bt = Math.round(+inp.baseline_tage); if(!(bt >= 3 && bt <= 90)) bt = 14;
    return {titel: titel, hypothese: String(inp.hypothese || "").trim().slice(0, 400), intervention: String(inp.intervention || "").trim().slice(0, 400), start: inp.start, ende: ende,
      baseline_tage: bt, zielgroessen: zg, stoerfaktoren: Array.isArray(inp.stoerfaktoren) ? inp.stoerfaktoren : [], status: inp.status || null, notiz: String(inp.notiz || "").slice(0, 600)};
  };
  E.status = function(doc, heute){
    heute = heute || ymd(new Date());
    if(doc.status === "beendet") return "beendet";
    return doc.start > heute ? "geplant" : "laeuft";
  };
  E.save = async function(inp, opts){
    opts = opts || {};
    var d = await db(); if(!d) throw new Error("Datenbank nicht verfügbar");
    var n = E.normalize(inp), id = inp.id || uid(), old = inp.id ? await E.get(inp.id) : null, now = Date.now();
    /* Störfaktoren und gespeicherte Auswertung bleiben beim Bearbeiten erhalten, außer der Aufruf liefert sie ausdrücklich (finish) */
    var sf = Array.isArray(inp.stoerfaktoren) ? n.stoerfaktoren : (old && Array.isArray(old.stoerfaktoren) ? old.stoerfaktoren : []);
    var au = inp.auswertung !== undefined ? inp.auswertung : (old ? old.auswertung || null : null);
    var doc = Object.assign({}, old || {}, n, {id: id, erstellt: old ? old.erstellt : now, geaendert: now, quelle: (old && old.quelle) || opts.quelle || "app", stoerfaktoren: sf, auswertung: au});
    if(!n.status) doc.status = old && old.status === "beendet" ? "beendet" : E.status(doc);
    await d.doc("experimente/" + id).set(clone(doc));
    emit(id);
    return doc;
  };
  E.remove = async function(id){ var d = await db(); await d.doc("experimente/" + id).delete(); emit(id); };

  E.addStoerfaktor = async function(id, sf){
    var doc = await E.get(id); if(!doc) throw new Error("Experiment nicht gefunden");
    if(!isYmd(sf && sf.datum)) throw new Error(T("exp.err.datum", null, "Das Datum fehlt."));
    var art = ARTEN.indexOf(sf.art) >= 0 ? sf.art : "sonstiges";
    doc.stoerfaktoren = (doc.stoerfaktoren || []).concat([{datum: sf.datum, art: art, notiz: String(sf.notiz || "").slice(0, 200)}]);
    return E.save(doc);
  };
  E.removeStoerfaktor = async function(id, index){
    var doc = await E.get(id); if(!doc) throw new Error("Experiment nicht gefunden");
    doc.stoerfaktoren = (doc.stoerfaktoren || []).filter(function(x, i){ return i !== index; });
    return E.save(doc);
  };

  /* Fenster: Baseline = die baseline_tage Tage vor dem Start, Intervention = Start bis Ende (oder heute) */
  E.windows = function(doc, heute){
    heute = heute || ymd(new Date());
    var bt = doc.baseline_tage || 14, bis = doc.ende && doc.ende < heute ? doc.ende : heute;
    return {baseline: [addDays(doc.start, -bt), addDays(doc.start, -1)], intervention: [doc.start, bis < doc.start ? addDays(doc.start, -1) : bis]};
  };
  function inWin(d, w){ return d >= w[0] && d <= w[1]; }
  /* Störfaktor-Tage: der Tag selbst und je ein Tag davor und danach */
  function excluded(doc){
    var ex = {};
    (doc.stoerfaktoren || []).forEach(function(s){ if(isYmd(s.datum)){ ex[addDays(s.datum, -1)] = 1; ex[s.datum] = 1; ex[addDays(s.datum, 1)] = 1; } });
    return ex;
  }

  /* Auswertung berechnen (wird nicht gespeichert). idOrDoc: Dokument-ID oder Dokument. opts: {heute, reihen:true (Tageswerte je Zielgröße für Diagramme)}
     Ergebnis: {t, n_baseline, n_intervention, stoer_tage, fenster, ergebnisse:[{quelle, key, label, einheit, richtung, mittel_vor, mittel_nach, differenz, g, ki95, n_vor, n_nach, hinweis, reihe?}]}
     hinweis: 'zu_wenig' (weniger als 7 Werte in einem Fenster, bei pf_werte weniger als 2; min_n nennt die Grenze), 'keine_daten', sonst null. Keine Wertung, kein Beleg für Ursache und Wirkung. */
  E.evaluate = async function(idOrDoc, opts){
    opts = opts || {};
    var doc = typeof idOrDoc === "string" ? await E.get(idOrDoc) : idOrDoc;
    if(!doc) throw new Error("Experiment nicht gefunden");
    var heute = opts.heute || ymd(new Date()), w = E.windows(doc, heute), ex = excluded(doc), cat = await S.catalog();
    var von = w.baseline[0], bis = w.intervention[1] >= w.intervention[0] ? w.intervention[1] : w.baseline[1];
    var exUsed = {}, nb = 0, ni = 0, out = [];
    for(var i = 0; i < (doc.zielgroessen || []).length; i++){
      var z = doc.zielgroessen[i], ser = {};
      try{ ser = await S.series(z.quelle, z.key, von, bis); }catch(e){ ser = {}; }
      var a = [], b = [], reihe = [];
      Object.keys(ser).sort().forEach(function(d){
        var win = inWin(d, w.baseline) ? "baseline" : inWin(d, w.intervention) ? "intervention" : null;
        if(!win) return;
        if(ex[d]){ exUsed[d] = 1; return; }
        (win === "baseline" ? a : b).push(ser[d]);
        if(opts.reihen) reihe.push([d, ser[d], win]);
      });
      var wk = z.quelle === "pf_werte", minN = wk ? PF_MIN_N : MIN_N, e = effect(a, b, {minN: minN}), c = cat.filter(function(x){ return x.quelle === z.quelle && x.key === z.key; })[0];
      var r = {quelle: z.quelle, key: z.key, label: (z.quelle === "pf_werte" && (!z.label || z.label === z.key) && c && c.label) ? c.label : (z.label || (c && c.label) || z.key), einheit: c ? c.einheit : "", dec: c ? c.dec : 1, richtung: z.richtung || "egal",
        mittel_vor: e.mean_a == null ? null : rnd(e.mean_a, 2), mittel_nach: e.mean_b == null ? null : rnd(e.mean_b, 2), differenz: e.diff == null ? null : rnd(e.diff, 2),
        g: e.g == null ? null : rnd(e.g, 2), ki95: e.ki95 ? [rnd(e.ki95[0], 2), rnd(e.ki95[1], 2)] : null, n_vor: e.n_a, n_nach: e.n_b,
        hinweis: !e.n_a || !e.n_b ? "keine_daten" : e.zu_wenig ? "zu_wenig" : null};
      if(wk){
        r.min_n = minN;
        if(r.hinweis === null && (e.n_a < MIN_N || e.n_b < MIN_N)){
          r.hinweis = "wenige_werte";
          r.hinweis_text = "Wenige Werte: nur Mittelwerte, keine Aussage zur Sicherheit des Unterschieds.";
        }
        /* wenige Wochenwerte: nur Mittelwerte, keine Effektstärke und kein Intervall (Schätzung mit < 7 Werten je Seite nicht belastbar) */
        if(e.n_a < MIN_N || e.n_b < MIN_N){ r.g = null; r.ki95 = null; }
      }
      if(opts.reihen) r.reihe = reihe;
      nb = Math.max(nb, e.n_a); ni = Math.max(ni, e.n_b);
      out.push(r);
    }
    /* Störfaktor-Tage, die in einem der Fenster liegen (auch wenn die Reihe dort keinen Wert hatte) */
    var stoer = 0; Object.keys(ex).forEach(function(d){ if(inWin(d, w.baseline) || inWin(d, w.intervention)) stoer++; });
    return {t: Date.now(), n_baseline: nb, n_intervention: ni, stoer_tage: stoer, fenster: w, ergebnisse: out};
  };

  /* Beenden: Enddatum setzen (Standard heute), Status beendet, Auswertung speichern (ohne Tageswerte) */
  E.finish = async function(id, opts){
    opts = opts || {};
    var doc = await E.get(id); if(!doc) throw new Error("Experiment nicht gefunden");
    var heute = opts.heute || ymd(new Date());
    doc.ende = opts.ende || (doc.ende && doc.ende < heute ? doc.ende : heute);
    if(doc.ende < doc.start) doc.ende = doc.start;
    doc.status = "beendet";
    var ev = await E.evaluate(doc, {heute: heute});
    doc.auswertung = {t: ev.t, n_baseline: ev.n_baseline, n_intervention: ev.n_intervention, stoer_tage: ev.stoer_tage, ergebnisse: ev.ergebnisse.map(function(r){ var c = Object.assign({}, r); delete c.reihe; return c; })};
    return E.save(doc);
  };
})();
