/* ===================================================================
   Mapping Health-Samples -> Fassaden-Payloads (PLAN.md 4.2) -> hc_*-Dokumente (PLAN.md 4.3)
   Besitzer: WP-D. Reine Funktionen ohne Ein-/Ausgabe: Samples des Plugins @capgo/capacitor-health rein, Payloads/Dokumente raus.
   Formate verbindlich laut Formatbeschreibung der hc_*-Collections (Skill für die Gesundheitsdaten) (hc_tage, hc_schlaf, hc_blutdruck, hc_status).
   Quellenregel (Schlaf, seit 1.4): Fitbit (google) vor Withings, solange die Fitbit-Nacht vollständig ist (M.sleepCompleteness); sonst Withings. Keine Mittelung über Quellen.
   Teile einer Fitbit-Nacht (Lücke <= 90 min, gleiches Nachtfenster) werden zu einer Nacht zusammengeführt (M.mergeSleep); beide Quellen bleiben gespeichert.
   Zeitzone: Gerät (lokale Getter von Date), nicht fest verdrahtet.
   =================================================================== */
(function(){
  var M = BL.healthMap = {};

  /* ---------- kleine Helfer ---------- */
  var isNum = function(v){ return typeof v === "number" && isFinite(v); };
  var pad = function(n){ return String(n).padStart(2, "0"); };
  var r1 = function(v){ return Math.round(v * 10) / 10; };
  var r2 = function(v){ return Math.round(v * 100) / 100; };
  M.isNum = isNum; M.r1 = r1; M.r2 = r2;
  M.pad = pad;
  M.ymd = function(ms){ var d = new Date(ms); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  M.hm = function(ms){ var d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  M.hhmm = function(ms){ var d = new Date(ms); return pad(d.getHours()) + pad(d.getMinutes()); };
  M.hhmmss = function(ms){ var d = new Date(ms); return pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()); };
  /* lokaler Mitternachts-Zeitpunkt eines Datums YYYY-MM-DD (+ Stunden) */
  M.at = function(s, h, m){ var p = String(s).split("-").map(Number); return new Date(p[0], p[1] - 1, p[2], h || 0, m || 0, 0, 0).getTime(); };
  M.addDays = function(s, n){ var p = String(s).split("-").map(Number); return M.ymd(new Date(p[0], p[1] - 1, p[2] + n, 12, 0, 0, 0).getTime()); };
  M.safeId = function(s){ return String(s).replace(/[^A-Za-z0-9_\-.~:@+]/g, "_").slice(0, 180); };
  M.median = function(a){ if(!a.length) return null; var s = a.slice().sort(function(x, y){ return x - y; }), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  M.mean = function(a){ return a.length ? a.reduce(function(p, q){ return p + q; }, 0) / a.length : null; };
  var ms = function(iso){ var t = Date.parse(iso); return isFinite(t) ? t : null; };
  var iso = function(t){ return new Date(t).toISOString(); };
  /* Prozentwerte: Android liefert 0–100, iOS (HKUnit.percent) 0–1 */
  var pct = function(v){ return v > 0 && v <= 1 ? v * 100 : v; };

  M.isDeviceSrc = function(q){ return ["google-health", "health-connect", "healthkit", "mock"].indexOf(q) >= 0; };

  /* ---------- Quellen: sourceId -> {src, geraet} ---------- */
  M.quelleVon = function(s){
    var id = String((s && s.sourceId) || ""), nm = String((s && s.sourceName) || "");
    if(/withings/i.test(id) || /withings/i.test(nm)) return {src: "withings", geraet: "withings"};
    if(/fitbit/i.test(id) || /fitbit/i.test(nm) || /com\.google\.android\.apps\.fitbit/i.test(id)) return {src: "google", geraet: "fitbit"};
    return {src: "google", geraet: "unbekannt"};   /* die rohe Kennung steht im Schlafdokument als quelle_id */
  };
  /* Rang: Fitbit zuerst, andere Google-/Geräte-Quellen, Withings zuletzt */
  M.rank = function(q){ return q.geraet === "fitbit" ? 0 : q.src === "withings" ? 2 : 1; };
  var rankOf = function(s){ return M.rank(M.quelleVon(s)); };

  /* Je Tag nur die Quelle mit dem besten Rang (keine Mittelung über Quellen). dayOf(sample) -> 'YYYY-MM-DD' oder null (verwerfen). */
  M.bestSourceByDay = function(samples, dayOf){
    var days = {};
    samples.forEach(function(s){
      var d = dayOf(s); if(!d) return;
      var r = rankOf(s), x = days[d] || (days[d] = {rank: r, list: []});
      if(r < x.rank){ x.rank = r; x.list = []; }
      if(r === x.rank) x.list.push(s);
    });
    var out = {}; Object.keys(days).forEach(function(d){ out[d] = days[d].list; });
    return out;
  };
  /* Nachtfenster: 20:00–12:00 -> Aufwachtag */
  M.nachtTag = function(t){
    var h = new Date(t).getHours();
    if(h >= 20) return M.addDays(M.ymd(t), 1);
    if(h < 12) return M.ymd(t);
    return null;
  };
  var inRange = function(d, a, b){ return d >= a && d <= b; };
  var startMs = function(s){ return ms(s.startDate); };

  /* ===================================================================
     Fassaden-Payloads (PLAN.md 4.2): Samples -> Form der Google-Health-Antworten
     =================================================================== */
  var P = M.payload = {};

  P.heartRateRange = function(samples, a, b){
    var by = M.bestSourceByDay(samples, function(s){ var t = startMs(s); return t == null ? null : M.ymd(t); });
    var days = Object.keys(by).filter(function(d){ return inRange(d, a, b); }).sort().map(function(d){
      var v = by[d].map(function(s){ return s.value; }).filter(isNum).filter(function(x){ return x > 0; });
      return v.length ? {dateTime: d, value: {restingHeartRate: Math.round(M.mean(v))}} : null;
    }).filter(Boolean);
    return {days: days};
  };

  /* Android: RMSSD (dailyRmssd); iOS liefert nur SDNN. Nie mischen (Skill: HRV-Wechsel). */
  P.hrv = function(samples, a, b, platform){
    var by = M.bestSourceByDay(samples, function(s){ var t = startMs(s); return t == null ? null : M.nachtTag(t); });
    var days = Object.keys(by).filter(function(d){ return inRange(d, a, b); }).sort().map(function(d){
      var v = by[d].map(function(s){ return s.value; }).filter(isNum).filter(function(x){ return x > 0; });
      if(!v.length) return null;
      var med = r2(M.median(v));
      return {dateTime: d, value: platform === "ios" ? {sdnn: med} : {dailyRmssd: med, deepRmssd: 0}};
    }).filter(Boolean);
    return {days: days};
  };

  P.respiratory = function(samples, a, b){
    var by = M.bestSourceByDay(samples, function(s){ var t = startMs(s); return t == null ? null : M.nachtTag(t); });
    return {days: Object.keys(by).filter(function(d){ return inRange(d, a, b); }).sort().map(function(d){
      var v = by[d].map(function(s){ return s.value; }).filter(isNum).filter(function(x){ return x > 0; });
      return v.length ? {dateTime: d, value: {breathingRate: r1(M.mean(v))}} : null;
    }).filter(Boolean)};
  };

  P.spo2 = function(samples, a, b){
    var by = M.bestSourceByDay(samples, function(s){ var t = startMs(s); return t == null ? null : M.nachtTag(t); });
    return {days: Object.keys(by).filter(function(d){ return inRange(d, a, b); }).sort().map(function(d){
      var v = by[d].map(function(s){ return pct(s.value); }).filter(isNum).filter(function(x){ return x > 0; });
      return v.length ? {dateTime: d, value: {avg: r1(M.mean(v)), min: r1(Math.min.apply(null, v)), max: r1(Math.max.apply(null, v))}} : null;
    }).filter(Boolean)};
  };

  /* Schritte: Stundenbuckets von queryAggregated (Summe), je lokalem Datum addiert (Tagesbuckets des Plugins wären feste 24-h-Scheiben). */
  P.steps = function(buckets, a, b){
    var by = {};
    (buckets || []).forEach(function(x){
      var t = ms(x.startDate), v = x.values && isNum(x.values.sum) ? x.values.sum : x.value;
      if(t == null || !isNum(v)) return;
      var d = M.ymd(t); by[d] = (by[d] || 0) + v;
    });
    return {points: Object.keys(by).filter(function(d){ return inRange(d, a, b) && by[d] > 0; }).sort().map(function(d){ return {dateTime: d, value: Math.round(by[d])}; })};
  };

  /* Gesamtkalorien: Intervalle anteilig auf lokale Tage verteilen; je Tag nur die beste Quelle */
  P.calories = function(samples, a, b){
    var frag = {};   /* datum -> {rank, sum} */
    samples.forEach(function(s){
      var t0 = startMs(s), t1 = ms(s.endDate); if(t0 == null || !isNum(s.value) || s.value <= 0) return;
      if(t1 == null || t1 <= t0){ add(M.ymd(t0), rankOf(s), s.value); return; }
      var d = M.ymd(t0), guard = 0;
      while(guard++ < 400){
        var dStart = M.at(d), dEnd = M.at(M.addDays(d, 1)), lo = Math.max(t0, dStart), hi = Math.min(t1, dEnd);
        if(hi > lo) add(d, rankOf(s), s.value * (hi - lo) / (t1 - t0));
        if(t1 <= dEnd) break; d = M.addDays(d, 1);
      }
    });
    function add(d, r, v){ var x = frag[d]; if(!x || r < x.rank) x = frag[d] = {rank: r, sum: 0}; if(r === x.rank) x.sum += v; }
    return {points: Object.keys(frag).filter(function(d){ return inRange(d, a, b) && frag[d].sum > 0; }).sort().map(function(d){ return {dateTime: d, value: Math.round(frag[d].sum)}; })};
  };

  /* Gewicht/Körperfett: je Zeitstempel (Datum+Minute) nur ein Wert, Quelle mit besserem Rang gewinnt */
  P.bodyLog = function(weight, fat, a, b){
    var pick = function(samples, key, conv){
      var seen = {}, list = [];
      samples.slice().sort(function(p, q){ return rankOf(p) - rankOf(q) || startMs(p) - startMs(q); }).forEach(function(s){
        var t = startMs(s); if(t == null || !isNum(s.value) || s.value <= 0) return;
        var d = M.ymd(t); if(!inRange(d, a, b)) return;
        var k = d + "T" + M.hm(t); if(seen[k]) return; seen[k] = 1;
        var o = {date: d, time: M.hm(t)}; o[key] = conv(s.value); list.push(o);
      });
      return list.sort(function(p, q){ return (p.date + p.time).localeCompare(q.date + q.time); });
    };
    return {weight: pick(weight, "weight", function(v){ return r2(v); }), fat: pick(fat, "fat", function(v){ return r2(pct(v)); })};
  };

  /* Blutdruck: [{t, sys, dia, puls:null, source}] */
  P.bloodPressure = function(samples, a, b){
    var seen = {}, out = [];
    samples.forEach(function(s){
      var t = startMs(s), sys = isNum(s.systolic) ? s.systolic : null, dia = isNum(s.diastolic) ? s.diastolic : null;
      if(t == null || !(sys > 0 && dia > 0) || !inRange(M.ymd(t), a, b)) return;
      var k = t + "_" + Math.round(sys) + "_" + Math.round(dia); if(seen[k]) return; seen[k] = 1;
      out.push({t: t, sys: Math.round(sys), dia: Math.round(dia), puls: null, source: s.sourceName || s.sourceId || ""});
    });
    return out.sort(function(p, q){ return p.t - q.t; });
  };

  /* Puls je Minute eines lokalen Tages. min/max nur bei >= 2 Samples in der Minute (sonst null). Nur die beste Quelle des Tages. */
  P.heartIntraday = function(samples, date){
    var by = M.bestSourceByDay(samples, function(s){ var t = startMs(s); return t == null ? null : M.ymd(t); });
    var list = by[date] || [], buckets = {};
    list.forEach(function(s){
      var t = startMs(s); if(t == null || !isNum(s.value) || s.value <= 0) return;
      var k = Math.floor(t / 60000), x = buckets[k] || (buckets[k] = {n: 0, sum: 0, min: Infinity, max: -Infinity});
      x.n++; x.sum += s.value; x.min = Math.min(x.min, s.value); x.max = Math.max(x.max, s.value);
    });
    return {points: Object.keys(buckets).map(Number).sort(function(p, q){ return p - q; }).map(function(k){
      var x = buckets[k], t = k * 60000;
      return {ts: t, time: M.hm(t), value: Math.round(x.sum / x.n), min: x.n >= 2 ? Math.round(x.min) : null, max: x.n >= 2 ? Math.round(x.max) : null};
    })};
  };

  /* ---------- Longevity (F6): VO2max, Blutglukose, Körpergröße ---------- */
  /* Health-Connect-Messmethode (Vo2MaxRecord.MeasurementMethod): 1 Labor (Stoffwechselwagen), 2 Herzfrequenz-Verhältnis, 3 Cooper, 4 mehrstufig, 5 Rockport, 6 submaximal; sonst Gerätschätzung */
  var VO2_METHODE = {1: "labor", 2: "herzfrequenz", 3: "cooper", 4: "mehrstufig", 5: "rockport", 6: "submaximal"};
  /* je Tag der höchste Wert der besten Quelle: {days:[{dateTime, value:{vo2max, methode}}]} */
  P.vo2max = function(samples, a, b){
    var by = M.bestSourceByDay(samples, function(s){ var t = startMs(s); return t == null ? null : M.ymd(t); });
    return {days: Object.keys(by).filter(function(d){ return inRange(d, a, b); }).sort().map(function(d){
      var best = null;
      by[d].forEach(function(s){ if(isNum(s.value) && s.value > 0 && (!best || s.value > best.value)) best = s; });
      return best ? {dateTime: d, value: {vo2max: r1(best.value), methode: VO2_METHODE[best.measurementMethod] || "geraet"}} : null;
    }).filter(Boolean)};
  };
  /* Blutglukose: je lokalem Tag Punkte [Minute des Tages, mg/dl] der besten Quelle, gleiche Minute gemittelt; mmol/l wird nach mg/dl umgerechnet (x 18,016) */
  P.glucose = function(samples, a, b){
    var mgdl = function(s){ var v = s.value; if(!isNum(v) || v <= 0) return null; return /mmol/i.test(String(s.unit || "")) || v < 40 ? v * 18.016 : v; };
    var by = M.bestSourceByDay(samples, function(s){ var t = startMs(s); return t == null ? null : M.ymd(t); });
    return {days: Object.keys(by).filter(function(d){ return inRange(d, a, b); }).sort().map(function(d){
      var min = {};
      by[d].forEach(function(s){
        var t = startMs(s), v = mgdl(s); if(t == null || v == null) return;
        var q = new Date(t), m = q.getHours() * 60 + q.getMinutes(); (min[m] || (min[m] = [])).push(v);
      });
      var punkte = Object.keys(min).map(Number).sort(function(x, y){ return x - y; }).map(function(m){ return [m, r1(M.mean(min[m]))]; });
      return punkte.length ? {dateTime: d, punkte: punkte} : null;
    }).filter(Boolean)};
  };
  /* Körpergröße: letzter Wert je Tag, in cm (Android cm, iOS m) */
  P.height = function(samples, a, b){
    var by = {};
    samples.slice().sort(function(p, q){ return startMs(p) - startMs(q); }).forEach(function(s){
      var t = startMs(s); if(t == null || !isNum(s.value) || s.value <= 0) return;
      var d = M.ymd(t); if(!inRange(d, a, b)) return;
      var cm = s.value < 3 ? s.value * 100 : /^m$/i.test(String(s.unit || "")) ? s.value * 100 : s.value;
      if(cm >= 50 && cm <= 260) by[d] = r1(cm);
    });
    return {points: Object.keys(by).sort().map(function(d){ return {dateTime: d, value_cm: by[d]}; })};
  };

  /* ---------- Schlaf ---------- */
  var LEVEL = {awake: "wake", wake: "wake", asleep: "asleep", sleeping: "asleep", light: "light", deep: "deep", rem: "rem"};
  /* Android: eine Sitzung je Sample mit stages[]; iOS: ein Segment je Sample (sleepState). Ergebnis: Sitzungen {start, end, id, name, stages:[{start,end,level}]} */
  M.sleepSessions = function(samples){
    var sessions = [], segs = {};
    samples.forEach(function(s){
      var t0 = ms(s.startDate), t1 = ms(s.endDate); if(t0 == null || t1 == null || t1 <= t0) return;
      if(s.sleepState && !(Array.isArray(s.stages) && s.stages.length > 1)){
        if(s.sleepState === "inBed") return;   /* nur Bettzeit, keine Schlafphase */
        var lv = LEVEL[s.sleepState]; if(!lv) return;
        var key = String(s.sourceId || s.sourceName || "");
        (segs[key] || (segs[key] = {id: s.sourceId, name: s.sourceName, list: []})).list.push({start: t0, end: t1, level: lv});
        return;
      }
      var st = (Array.isArray(s.stages) ? s.stages : []).map(function(g){
        var a = ms(g.startDate), z = ms(g.endDate), lv2 = LEVEL[g.stage];
        return a != null && z != null && z > a && lv2 ? {start: a, end: z, level: lv2} : null;
      }).filter(Boolean).sort(function(p, q){ return p.start - q.start; });
      sessions.push({start: t0, end: t1, id: s.sourceId, name: s.sourceName, stages: st});
    });
    /* iOS-Segmente zu Sitzungen verbinden (Lücke > 90 min = neue Sitzung) */
    Object.keys(segs).forEach(function(k){
      var g = segs[k], list = g.list.sort(function(p, q){ return p.start - q.start; }), cur = null;
      list.forEach(function(x){
        if(!cur || x.start - cur.end > 90 * 60000){ cur = {start: x.start, end: x.end, id: g.id, name: g.name, stages: []}; sessions.push(cur); }
        cur.end = Math.max(cur.end, x.end); cur.stages.push(x);
      });
    });
    return sessions.sort(function(p, q){ return p.start - q.start; });
  };

  P.sleepRange = function(samples, a, b){
    var out = [];
    M.sleepSessions(samples).forEach(function(s){
      var q = M.quelleVon({sourceId: s.id, sourceName: s.name});
      var sec = {deep: 0, rem: 0, light: 0, wake: 0, asleep: 0}, cnt = {deep: 0, rem: 0, light: 0, wake: 0, asleep: 0}, data = [];
      s.stages.forEach(function(g){ var d = (g.end - g.start) / 1000; sec[g.level] += d; cnt[g.level]++; data.push({dateTime: iso(g.start), level: g.level, seconds: Math.round(d)}); });
      var staged = sec.deep + sec.rem + sec.light > 0;
      var mins = function(k){ return Math.round(sec[k] / 60); };
      var summary = {}, asleep;
      if(staged || sec.asleep + sec.wake > 0){
        if(staged){ ["deep", "rem", "light", "wake"].forEach(function(k){ summary[k] = {minutes: mins(k), count: cnt[k]}; }); if(sec.asleep > 0) summary.asleep = {minutes: mins("asleep"), count: cnt.asleep}; }
        else { if(sec.wake > 0) summary.wake = {minutes: mins("wake"), count: cnt.wake}; summary.asleep = {minutes: mins("asleep"), count: cnt.asleep}; }
        asleep = Math.round((sec.deep + sec.rem + sec.light + sec.asleep) / 60);
      } else {
        asleep = Math.round((s.end - s.start) / 60000);
        summary.asleep = {minutes: asleep, count: 1};
      }
      if(asleep < 20) return;   /* kürzer als 20 min Schlaf: Rauschen */
      var datum = M.ymd(s.end);
      if(!inRange(datum, a, b)) return;
      var vermutet = false;
      if(q.geraet === "unbekannt" && M.isMinuteGrid({levels: {data: data}})){ q = {src: "withings", geraet: "withings"}; vermutet = true; }   /* unbekannte Kennung im 1-min-Raster: Withings vermuten */
      var rec = {startTime: iso(s.start), endTime: iso(s.end), dateOfSleep: datum, minutesAsleep: asleep, efficiency: null,
        source: {id: s.id || "", name: s.name || ""}, src: q.src, geraet: q.geraet, levels: {summary: summary, data: data}};
      if(vermutet) rec.geraet_vermutet = true;
      out.push(rec);
    });
    return {sleep: out};
  };

  /* ===================================================================
     Payload -> hc_*-Dokumente (PLAN.md 4.3, Port der bisherigen Logik aus modules/hc)
     =================================================================== */
  var GH_PRIO = 4;
  var one = function(v){ return {n: 1, sum: r2(v), min: r2(v), max: r2(v), avg: r2(v)}; };
  var many = function(vs){ var sum = vs.reduce(function(a, b){ return a + b; }, 0); return {n: vs.length, sum: r2(sum), min: Math.min.apply(null, vs), max: Math.max.apply(null, vs), avg: r2(sum / vs.length)}; };
  M.one = one; M.many = many;
  var days = function(p){ return (p && Array.isArray(p.days) ? p.days : []).filter(function(d){ return d && d.dateTime && d.value; }); };
  var points = function(p){ return (p && Array.isArray(p.points) ? p.points : []).filter(function(d){ return d && d.dateTime && isNum(d.value) && d.value > 0; }); };

  /* ctx: {quelle: BL.health.SRC, datenquelle: 'Health Connect'|'Apple Health'} */
  M.types = function(ctx){
    var doc = function(typ, datum, felder){
      var n = Math.max.apply(null, Object.keys(felder).map(function(k){ return felder[k].n; }));
      return {id: M.safeId(typ + "__" + datum), typ: typ, datum: datum, felder: felder, n: n, prio: GH_PRIO, datenquelle: ctx.datenquelle, quelle: ctx.quelle};
    };
    var weight = function(p){
      /* Waagen schreiben teils doppelt (gleicher Zeitpunkt, 79,95 und 79,949): je Zeitpunkt nur der erste Wert */
      var uniq = function(arr, key){ var seen = {}, out = []; (Array.isArray(arr) ? arr : []).forEach(function(x){ var k = x && x.date + "T" + (x.time || ""); if(x && x.date && isNum(x[key]) && !seen[k]){ seen[k] = 1; out.push(x); } }); return out; };
      var by = {}, day = function(d){ return by[d] || (by[d] = {w: [], f: []}); };
      uniq(p && p.weight, "weight").forEach(function(x){ day(x.date).w.push(Math.round(x.weight * 10) / 10); });
      uniq(p && p.fat, "fat").forEach(function(x){ day(x.date).f.push(Math.round(x.fat * 10) / 10); });
      return Object.keys(by).filter(function(d){ return by[d].w.length; }).map(function(d){
        var f = {"Gewicht": many(by[d].w)}; if(by[d].f.length) f["Körperfettanteil"] = many(by[d].f);
        return doc("Gewicht", d, f);
      });
    };
    return [
      {typ: "Ruhepuls", tool: "get_heart_rate_range", map: function(p){ return days(p).filter(function(d){ return isNum(d.value.restingHeartRate); }).map(function(d){ return doc("Ruhepuls", d.dateTime, {"Ruheherzfrequenz": one(d.value.restingHeartRate)}); }); }},
      {typ: "HRV", tool: "get_hrv", map: function(p){ return days(p).map(function(d){
        if(isNum(d.value.dailyRmssd) && d.value.dailyRmssd > 0){
          var f = {"HRV (Nacht, RMSSD)": one(d.value.dailyRmssd)};
          if(isNum(d.value.deepRmssd) && d.value.deepRmssd > 0) f["Tiefschlaf-RMSSD"] = one(d.value.deepRmssd);   /* 0 = Platzhalter, kein Messwert */
          return doc("HRV", d.dateTime, f);
        }
        if(isNum(d.value.sdnn) && d.value.sdnn > 0) return doc("HRV", d.dateTime, {"HRV (SDNN)": one(d.value.sdnn)});   /* iOS: SDNN, nicht mit RMSSD vergleichbar */
        return null;
      }).filter(Boolean); }},
      {typ: "Schritte", tool: "get_activity_timeseries", input: {resource: "steps"}, map: function(p){ return points(p).map(function(d){ return doc("Schritte", d.dateTime, {"Schritte": one(d.value)}); }); }},
      {typ: "Verbrannte Energie", tool: "get_activity_timeseries", input: {resource: "calories"}, map: function(p){ return points(p).map(function(d){ return doc("Verbrannte Energie", d.dateTime, {"Gesamtkalorien": one(Math.round(d.value))}); }); }},
      {typ: "Gewicht", tool: "get_body_log", map: weight},
      {typ: "Atmung", tool: "get_respiratory_rate", map: function(p){
        var by = {}; days(p).forEach(function(d){ if(isNum(d.value.breathingRate)) by[d.dateTime] = d.value.breathingRate; });
        return Object.keys(by).map(function(d){ return doc("Atmung", d, {"Atemfrequenz pro Minute": one(by[d])}); });
      }},
      {typ: "SpO2", tool: "get_spo2", map: function(p){ return days(p).filter(function(d){ return isNum(d.value.avg); }).map(function(d){
        return doc("SpO2", d.dateTime, {"SpO2 (%)": {n: 1, sum: d.value.avg, avg: d.value.avg, min: isNum(d.value.min) ? d.value.min : d.value.avg, max: isNum(d.value.max) ? d.value.max : d.value.avg}});
      }); }},
      /* Longevity (F6), optional: ohne Berechtigung oder Werte bleibt der Sync still. Zusatzfeld methode im Dokument. */
      {typ: "VO2max", tool: "get_vo2max", optional: true, map: function(p){ return days(p).filter(function(d){ return isNum(d.value.vo2max) && d.value.vo2max > 0; }).map(function(d){
        var x = doc("VO2max", d.dateTime, {"VO2max (ml/min/kg)": one(d.value.vo2max)}); x.methode = d.value.methode || "geraet"; return x;
      }); }},
      {typ: "Größe", tool: "get_height", optional: true, map: function(p){ return (p && Array.isArray(p.points) ? p.points : []).filter(function(d){ return d && d.dateTime && isNum(d.value_cm) && d.value_cm > 0; }).map(function(d){
        return doc("Größe", d.dateTime, {"Größe (cm)": one(d.value_cm)});
      }); }}
    ];
  };

  /* hc_glukose/<datum>: {datum, punkte:[[minute, mg/dl]], n, kennzahlen:{mittel, sd, cv, min, max, tir_70_180, tir_70_140, gmi}, quelle}
     Anteile (tir_*) sind Prozent der Messpunkte des Tages im Bereich (Standard 70-180 mg/dl, eng 70-140 mg/dl); sd = Standardabweichung (n-1), cv = sd/mittel in %.
     GMI (%) = 3,31 + 0,02392 x mittlere Glukose in mg/dl (Bergenstal RM et al., Diabetes Care 2018;41:2275-2280); ein Tageswert ist nur ein grober Anhalt, ab 12 Punkten, sonst null. */
  M.glukoseKennzahlen = function(punkte){
    var v = (punkte || []).map(function(p){ return p[1]; }).filter(isNum);
    if(!v.length) return null;
    var n = v.length, mean = M.mean(v), sd = 0;
    if(n > 1) sd = Math.sqrt(v.reduce(function(a, x){ return a + (x - mean) * (x - mean); }, 0) / (n - 1));
    var tir = function(lo, hi){ return r1(v.filter(function(x){ return x >= lo && x <= hi; }).length / n * 100); };
    return {mittel: r1(mean), sd: r1(sd), cv: mean > 0 ? r1(sd / mean * 100) : null, min: Math.min.apply(null, v), max: Math.max.apply(null, v),
      tir_70_180: tir(70, 180), tir_70_140: tir(70, 140), gmi: n >= 12 ? r2(3.31 + 0.02392 * mean) : null};
  };
  M.glukoseDocs = function(p, ctx){
    return (p && Array.isArray(p.days) ? p.days : []).filter(function(d){ return d && d.dateTime && Array.isArray(d.punkte) && d.punkte.length; }).map(function(d){
      return {id: d.dateTime, datum: d.dateTime, punkte: d.punkte, n: d.punkte.length, kennzahlen: M.glukoseKennzahlen(d.punkte), datenquelle: ctx.datenquelle, quelle: ctx.quelle};
    });
  };

  /* Withings-Sitzungen kommen im 1-min-Raster, Fitbit-Sitzungen mit zusammengefassten Abschnitten (Fallback, wenn die Quelle fehlt) */
  M.isMinuteGrid = function(s){
    var d = (s.levels && s.levels.data) || [];
    if(d.length) return d.length > 60 && d.every(function(x){ return x.seconds === 60; });
    var st = Object.keys((s.levels && s.levels.summary) || {}).map(function(k){ return s.levels.summary[k]; }).filter(function(v){ return v && isNum(v.minutes) && v.minutes > 0; });
    return st.length > 0 && st.reduce(function(a, v){ return a + v.minutes; }, 0) > 60 && st.every(function(v){ return v.count === v.minutes; });
  };

  /* ---------- Schlaf: Phasenfolge als RLE-Text ("L40,D50,R30,W5,N12"), L leicht, D tief, R REM, W wach, A asleep ohne Phase, N ohne Daten ---------- */
  var PH_CH = {wake: "W", awake: "W", light: "L", deep: "D", rem: "R", asleep: "A", sleeping: "A"};
  /* data: Abschnitte [{dateTime, level, seconds}] (Form get_sleep_range). Lücken zwischen zwei Abschnitten (ab 30 s) werden zu N; Anfang und Ende der Sitzung ohne Daten
     erscheinen nicht (sie stehen als ohneDaten_min im Dokument). start/ende (ms, optional) beschneiden Abschnitte außerhalb der Sitzung. Gleiche Phasen hintereinander werden verbunden. */
  M.phasenRle = function(data, start, ende){
    var segs = (Array.isArray(data) ? data : []).map(function(g){
      var a = g && Date.parse(g.dateTime), sec = g && +g.seconds, ch = g && PH_CH[g.level];
      return isFinite(a) && sec > 0 && ch ? {a: a, b: a + sec * 1000, ch: ch} : null;
    }).filter(Boolean).sort(function(p, q){ return p.a - q.a; });
    var runs = [], pos = null;
    var push = function(ch, ms2){ var l = runs[runs.length - 1]; if(l && l.ch === ch) l.ms += ms2; else runs.push({ch: ch, ms: ms2}); };
    segs.forEach(function(g){
      var a = g.a, b = g.b;
      if(isNum(start)) a = Math.max(a, start);
      if(isNum(ende)) b = Math.min(b, ende);
      if(pos != null && a < pos) a = pos;   /* überlappende Abschnitte zählen nur einmal */
      if(b <= a) return;
      if(pos != null && a - pos >= 30000) push("N", a - pos);
      push(g.ch, b - a); pos = b;
    });
    return runs.map(function(r){ return {ch: r.ch, min: Math.round(r.ms / 60000)}; }).filter(function(r){ return r.min > 0; }).map(function(r){ return r.ch + r.min; }).join(",");
  };
  M.phasenParse = function(str){
    var out = [];
    String(str == null ? "" : str).split(",").forEach(function(t){ var m = /^([LDRWAN])(\d+)$/.exec(t.trim()); if(m) out.push({level: m[1], min: +m[2]}); });
    return out;
  };

  /* hc_schlaf-Dokumente aus einer get_sleep_range-Antwort */
  M.sleepDocs = function(p, ctx){
    var list = Array.isArray(p) ? p : (p && (p.sleep || p.sessions)) || [];
    return list.map(function(s){
      var st = Date.parse(s.startTime), en = Date.parse(s.endTime);
      if(!isFinite(st) || !isFinite(en)) return null;
      var sum = (s.levels && s.levels.summary) || {};
      var m = function(k){ return sum[k] && isNum(sum[k].minutes) ? sum[k].minutes : 0; };
      var tief = m("deep"), rem = m("rem"), leicht = m("light"), wach = m("wake") + m("awake");
      var schlaf = isNum(s.minutesAsleep) ? s.minutesAsleep : tief + rem + leicht + m("asleep");
      var datum = s.dateOfSleep || M.ymd(en);   /* Aufwachtag */
      var geraet = s.geraet || (M.isMinuteGrid(s) ? "withings" : "fitbit");
      var src = s.src || (geraet === "withings" ? "withings" : "google");
      var bett = Math.round((en - st) / 60000), daten = tief + rem + leicht + wach + m("asleep") + m("sleeping");
      var doc = {id: datum + "_" + M.hhmm(st) + "_" + src, datum: datum, start: st, ende: en, src: src, tief: tief, rem: rem, leicht: leicht, wach: wach,
        sonst: Math.max(0, schlaf - tief - rem - leicht), schlaf: schlaf, effizienz: isNum(s.efficiency) ? s.efficiency : null, quelle: ctx.quelle, geraet: geraet,
        bett_min: bett, daten_min: daten, ohneDaten_min: daten > 0 ? Math.max(0, bett - daten) : 0,   /* ohne Phasen: unbekannt, nicht „ohne Daten“ */
        phasen: M.phasenRle(s.levels && s.levels.data, st, en)};
      if(s.source && typeof s.source.id === "string" && s.source.id) doc.quelle_id = s.source.id;
      if(s.geraet_vermutet === true) doc.geraet_vermutet = true;
      return doc;
    }).filter(Boolean);
  };
  var isW = function(x){ return x.src === "withings" || x.geraet === "withings"; };
  var hasSpan = function(x){ return isNum(x.start) && isNum(x.ende) && x.ende > x.start; };
  /* gemeinsame Zeit in ms (0 = keine; Sitzungen ohne Zeitraum überlappen nie "messbar") */
  var overlapMs = function(x, y){ return hasSpan(x) && hasSpan(y) ? Math.max(0, Math.min(x.ende, y.ende) - Math.max(x.start, y.start)) : 0; };
  /* Überlappung laut Skill: zwischen Quellen (Withings gegen Fitbit) zählt JEDE zeitliche Überschneidung, auch eine einzige Minute (dieselbe Nacht).
     Kopien derselben Quelle (z. B. Fitbit-Sitzung aus Gerät und aus Datei-Import) zählen erst ab 50 % der kürzeren Sitzung als dieselbe, damit
     zwei echte, nur aneinanderstoßende Fitbit-Sitzungen (Nacht + Nickerchen) nicht ineinander fallen. */
  var overlap = function(x, y){
    var ms = overlapMs(x, y); if(ms <= 0) return false;
    if(isW(x) !== isW(y)) return true;
    return ms > 0.5 * Math.min(x.ende - x.start, y.ende - y.start);
  };
  M.sleepOverlap = overlap;

  M.SLEEP = {mergeGapMin: 90, maxNoDataMin: 60, minRatio: 0.7};
  var bettOf = function(x){ return isNum(x.bett_min) ? x.bett_min : hasSpan(x) ? Math.round((x.ende - x.start) / 60000) : 0; };
  var datenOf = function(x){ return isNum(x.daten_min) ? x.daten_min : (x.tief || 0) + (x.rem || 0) + (x.leicht || 0) + (x.wach || 0) + (x.sonst || 0); };
  /* Minuten ohne Phasendaten; Bestand ohne die neuen Felder: Bett minus Phasensumme, Sitzungen ohne Phasen: 0 */
  var ohneOf = function(x){
    if(isNum(x.ohneDaten_min)) return x.ohneDaten_min;
    var d = datenOf(x); return d > 0 && hasSpan(x) ? Math.max(0, bettOf(x) - d) : 0;
  };
  var byStart = function(p, q){ return p.start - q.start; };

  /* Teile einer Nacht je Quelle zu einer Nacht verbinden: Abstand <= 90 min und beide Teile im selben Nachtfenster (20:00–12:00, gleicher Aufwachtag).
     Die Lücke zählt als „ohne Daten“, nie als Schlaf. Nickerchen (anderes Fenster oder größerer Abstand) bleiben eigene Dokumente.
     Kopien derselben Sitzung (Überlappung > 50 % der kürzeren) werden nicht addiert, sondern unverändert durchgereicht (dedupeSleep entscheidet). Idempotent. */
  M.mergeSleep = function(list){
    var arr = Array.isArray(list) ? list : [], out = [], grp = {g: [], w: []};
    arr.forEach(function(x){ if(!x || !hasSpan(x)) out.push(x); else grp[isW(x) ? "w" : "g"].push(x); });
    var build = function(parts){
      if(parts.length === 1) return parts[0];
      var f = parts[0], last = parts.reduce(function(m, x){ return Math.max(m, x.ende); }, 0);
      var sum = function(fn){ return parts.reduce(function(a, x){ return a + fn(x); }, 0); };
      var frag = [];
      parts.forEach(function(x){ (Array.isArray(x.fragmente) && x.fragmente.length ? x.fragmente : [{start: x.start, ende: x.ende, schlaf: x.schlaf, id: x.id}]).forEach(function(g){ frag.push({start: g.start, ende: g.ende, schlaf: g.schlaf, id: g.id}); }); });
      frag.sort(byStart);
      var luecke = 0; for(var i = 1; i < frag.length; i++) luecke += Math.max(0, Math.round((frag[i].start - frag[i - 1].ende) / 60000));
      var bett = Math.round((last - f.start) / 60000), daten = sum(datenOf);
      var d = Object.assign({}, f, {
        ende: last, datum: M.ymd(last), tief: sum(function(x){ return x.tief || 0; }), rem: sum(function(x){ return x.rem || 0; }), leicht: sum(function(x){ return x.leicht || 0; }),
        wach: sum(function(x){ return x.wach || 0; }), sonst: sum(function(x){ return x.sonst || 0; }), schlaf: sum(function(x){ return x.schlaf || 0; }), effizienz: null,
        bett_min: bett, daten_min: daten, ohneDaten_min: Math.max(0, bett - daten), teile: frag.length, fragmente: frag, luecke_min: luecke});
      if(parts.every(function(x){ return typeof x.phasen === "string"; })){
        var pieces = [parts[0].phasen];
        for(var j = 1; j < parts.length; j++){ var gap = Math.round((parts[j].start - parts[j - 1].ende) / 60000); if(gap > 0) pieces.push("N" + gap); pieces.push(parts[j].phasen); }
        var ph = pieces.filter(Boolean).join(",");
        d.phasen = ph;
      } else delete d.phasen;
      return d;
    };
    ["g", "w"].forEach(function(k){
      var cur = null, curEnd = 0;
      grp[k].slice().sort(byStart).forEach(function(x){
        if(!cur){ cur = [x]; curEnd = x.ende; return; }
        if(cur.some(function(y){ return overlap(x, y); })){ out.push(x); return; }   /* Kopie einer schon erfassten Sitzung */
        var nt = M.nachtTag(x.start);
        if(nt != null && nt === M.nachtTag(cur[0].start) && x.start - curEnd <= M.SLEEP.mergeGapMin * 60000){ cur.push(x); curEnd = Math.max(curEnd, x.ende); }
        else { out.push(build(cur)); cur = [x]; curEnd = x.ende; }
      });
      if(cur) out.push(build(cur));
    });
    return out.sort(function(p, q){ return (isNum(p && p.start) ? p.start : 0) - (isNum(q && q.start) ? q.start : 0); });
  };

  /* Ist die Fitbit-Nacht f vollständig genug, um Withings (w, darf null sein) vorzuziehen?
     Lücke (> 60 min ohne Phasendaten) geht vor Verhältnis (Fitbit-Schlaf < 70 % des Withings-Schlafs). Ohne Withings gibt es keinen Rückfall. */
  M.sleepCompleteness = function(f, w){
    var ohne = ohneOf(f), ratio = w && isNum(w.schlaf) && w.schlaf > 0 ? f.schlaf / w.schlaf : null;
    var luecke = ohne > M.SLEEP.maxNoDataMin, kurz = ratio != null && ratio < M.SLEEP.minRatio;
    return {ok: !luecke && !kurz, grund: luecke ? "fitbit_unvollstaendig_luecke" : kurz ? "fitbit_unvollstaendig_kurz" : "fitbit", ohneDaten_min: ohne, ratio: ratio};
  };

  /* Überlappende Kopien derselben Quelle zählen einmal (Gerät vor Datei-Import, dann die längste). Withings bleibt neben Fitbit stehen. */
  M.dedupeSleep = function(list){
    var seen = {}, uniq = []; list.forEach(function(x){ var k = x.id + "|" + (isW(x) ? "w" : "g"); if(!seen[k]){ seen[k] = 1; uniq.push(x); } });
    var out = [];
    uniq.sort(function(p, q){ return (M.isDeviceSrc(q.quelle) - M.isDeviceSrc(p.quelle)) || q.schlaf - p.schlaf; })
      .forEach(function(x){ if(!out.some(function(y){ return isW(x) === isW(y) && overlap(x, y); })) out.push(x); });
    return out.sort(byStart);
  };

  /* Schlaf je Nacht (Aufwachtag) nach der verbindlichen Quellenregel des Gesundheits-Skills. Einzige Stelle dieser Auswahl: get_body (40-tools.js),
     Snapshot (85-snapshot.js), Ziele (50-goals.js) und weitere rufen sie auf.
       1. Nur Einträge mit src google|withings (Altlasten ohne src werden ignoriert); je Quelle werden Teile einer Nacht zusammengeführt (mergeSleep)
          und Kopien derselben Quelle entfernt (dedupeSleep).
       2. Je Aufwachtag: Fitbit-Kandidat = längste Fitbit-Sitzung, Withings-Kandidat = längste Withings-Sitzung, die den Fitbit-Kandidaten zeitlich überlappt
          (ohne Fitbit: die längste des Tages).
       3. Fitbit-Nacht vollständig (sleepCompleteness.ok) -> Fitbit. Unvollständig und Withings vorhanden -> Withings (passiv). Nur eine Quelle -> diese.
       4. Nie mitteln, nie quellenübergreifend den höheren Wert wählen. Nickerchen = übrige Sitzungen derselben Quelle wie die Nacht, separat.
     -> {[datum]: {datum, nacht:Sitzung, passiv:boolean (Nacht stammt von Withings), naps:Sitzung[], napMin:number, quelle:"fitbit"|"withings",
                   grund:"fitbit"|"nur_fitbit"|"nur_withings"|"fitbit_unvollstaendig_luecke"|"fitbit_unvollstaendig_kurz", unsicher:boolean, alt:{fitbit, withings}}} */
  M.pickSleep = function(list){
    var seen = {}, g = [], w = [];
    (Array.isArray(list) ? list : []).forEach(function(r){
      if(!r || typeof r.datum !== "string" || !isNum(r.schlaf)) return;
      var kind = isW(r) ? "w" : (r.src === "google" ? "g" : null); if(!kind) return;
      var k = r.id || (r.datum + "_" + r.start + "_" + r.src); if(seen[k + kind]) return; seen[k + kind] = 1;
      (kind === "g" ? g : w).push(r);
    });
    var keepG = M.dedupeSleep(M.mergeSleep(g)), keepW = M.dedupeSleep(M.mergeSleep(w));
    var days = {};
    var day = function(d){ return days[d] || (days[d] = {g: [], w: []}); };
    keepG.forEach(function(x){ day(x.datum).g.push(x); });
    keepW.forEach(function(x){ day(x.datum).w.push(x); });
    var longest = function(a){ return a.slice().sort(function(p, q){ return (q.schlaf - p.schlaf) || (bettOf(q) - bettOf(p)); }); };
    var out = {};
    Object.keys(days).forEach(function(d){
      var gs = longest(days[d].g), ws = longest(days[d].w), f = gs[0] || null, wc = null;
      if(f) wc = ws.filter(function(x){ return overlapMs(x, f) > 0 || !hasSpan(x) || !hasSpan(f); })[0] || null;
      else wc = ws[0] || null;
      var nacht, passiv, grund, unsicher = false;
      if(f && wc){
        var c = M.sleepCompleteness(f, wc);
        if(c.ok){ nacht = f; passiv = false; grund = "fitbit"; } else { nacht = wc; passiv = true; grund = c.grund; }
      } else if(f){
        nacht = f; passiv = false; grund = "nur_fitbit"; unsicher = M.sleepCompleteness(f, null).ok === false;
      } else { nacht = wc; passiv = true; grund = "nur_withings"; }
      var pool = passiv ? ws : gs, nap = pool.filter(function(x){ return x !== nacht; });
      out[d] = {datum: d, nacht: nacht, passiv: passiv, naps: nap, napMin: nap.reduce(function(a, x){ return a + x.schlaf; }, 0),
        quelle: passiv ? "withings" : "fitbit", grund: grund, unsicher: unsicher, alt: {fitbit: f, withings: wc}};
    });
    return out;
  };
  /* Felder, die zusätzlich zu den Summen verglichen werden: ein Dokument ohne sie wird beim nächsten Abruf einmal ergänzt */
  var SLEEP_EXTRA = ["bett_min", "daten_min", "ohneDaten_min", "phasen", "quelle_id", "geraet_vermutet", "teile", "fragmente", "luecke_min"];
  M.sameSleep = function(o, x){
    return !!o && M.isDeviceSrc(o.quelle) && o.src === x.src && o.schlaf === x.schlaf && o.tief === x.tief && o.rem === x.rem && o.leicht === x.leicht && o.wach === x.wach && o.sonst === x.sonst && o.start === x.start && o.ende === x.ende && o.geraet === x.geraet
      && SLEEP_EXTRA.every(function(k){ return JSON.stringify(o[k]) === JSON.stringify(x[k]); });
  };
  M.sameFelder = function(a, b){
    return !!a && Object.keys(a).length === Object.keys(b).length && Object.keys(b).every(function(k){ return a[k] && a[k].avg === b[k].avg && a[k].n === b[k].n && a[k].min === b[k].min && a[k].max === b[k].max; });
  };

  /* ---------- Blutdruck aus Google Drive (Health Sync, 1.8.1) ----------
     Dateien im Ordner: "Blutdruck JJJJ.MM.TT Health Connect.csv" (ein Tag) und "Blutdruck <von>-<bis> Health Connect.csv" (rollierend, 30 Tage).
     Zeilen: Datum,Zeit,Systolisch,Diastolisch ("2026.11.07 09:56:34,09:56:34,122.0,68.0"), keine Pulsspalte. Zeiten sind Ortszeit.
     Dublettenregel (merge): gleicher Zeitstempel (Sekunde) und gleiche Werte = eine Messung. Gleicher Zeitstempel mit anderen Werten = zwei Messungen:
     Sortierung nach sys, dia; die erste behält die ID JJJJ-MM-TTTHHMMSS, die weiteren bekommen das Suffix -2, -3 … (Feld dupOk, bpDocs vergibt die ID). */
  var DRIVE_NAME = /^Blutdruck (\d{4})\.(\d{2})\.(\d{2})(?:-(\d{4})\.(\d{2})\.(\d{2}))? Health Connect\.csv$/i;
  /* Dateiname -> {kind: 'tag'|'bereich', von, bis} (Datumsangaben JJJJ-MM-TT) oder null */
  M.driveFileInfo = function(name){
    var m = DRIVE_NAME.exec(String(name == null ? "" : name).trim());
    if(!m) return null;
    var von = m[1] + "-" + m[2] + "-" + m[3];
    if(m[4]) return {kind: "bereich", von: von, bis: m[4] + "-" + m[5] + "-" + m[6]};
    return {kind: "tag", von: von, bis: von};
  };
  /* Suchtreffer [{id, name}] -> Dateien, die zu lesen sind: die Bereichsdatei mit dem neuesten Ende plus alle Tagesdateien nach deren Ende.
     Ohne Bereichsdatei alle Tagesdateien. Tagesdateien, die ein Bereich schon deckt, entfallen. Gleiche Namen (Kopien) zählen einmal. */
  M.drivePick = function(files){
    var seen = {}, tag = [], ber = [];
    (files || []).forEach(function(f){
      if(!f || !f.id || seen[f.name]) return;
      var i = M.driveFileInfo(f.name); if(!i) return;
      seen[f.name] = 1; var o = {id: f.id, name: f.name, kind: i.kind, von: i.von, bis: i.bis};
      (i.kind === "bereich" ? ber : tag).push(o);
    });
    ber.sort(function(a, b){ return a.bis < b.bis ? 1 : a.bis > b.bis ? -1 : (a.von < b.von ? 1 : -1); });
    var top = ber[0], out = top ? [top] : [];
    tag.sort(function(a, b){ return a.von < b.von ? -1 : 1; }).forEach(function(f){ if(!top || f.von > top.bis) out.push(f); });
    return out;
  };
  /* CSV-Text -> {rows: [{t, sys, dia}], zeilen, verworfen}. Kopfzeile, BOM, Semikolon und Dezimalkomma werden vertragen; unbrauchbare Zeilen zählen als verworfen. */
  M.driveParseCsv = function(text){
    var out = {rows: [], zeilen: 0, verworfen: 0}, lines = String(text == null ? "" : text).replace(/^\uFEFF/, "").split(/\r?\n/);
    /* Spalten aus der Kopfzeile: Health Sync schreibt je Datei verschiedene Reihenfolgen
       (Bereichsdatei „Datum,Zeit,Systolisch,Diastolisch“, Tagesdatei „Datum,Zeit,Diastolisch,Systolisch,Puls,Kommentar“; echte Dateien vom 08./09.11.2026). */
    var col = {sys: 2, dia: 3, puls: -1}, hdr = false;
    lines.forEach(function(line){
      line = line.trim(); if(!line) return;
      var sep = line.indexOf(";") >= 0 ? ";" : ",", c = line.split(sep);
      var m = /^(\d{4})[.\-\/](\d{2})[.\-\/](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec((c[0] || "").trim());
      if(!m){
        if(/^(datum|date)/i.test(line)){
          var h = c.map(function(x){ return String(x).trim().toLowerCase(); }), f = function(re){ for(var i = 0; i < h.length; i++) if(re.test(h[i])) return i; return -1; };
          var is = f(/^sys/), id = f(/^dia/), ip = f(/^(puls|pulse|herz)/);
          if(is >= 0 && id >= 0){ col = {sys: is, dia: id, puls: ip}; hdr = true; }
          return;
        }
        out.zeilen++; out.verworfen++; return;
      }
      out.zeilen++;
      var num = function(x){ return parseFloat(String(x == null ? "" : x).trim().replace(",", ".")); };
      var sys = num(c[col.sys]), dia = num(c[col.dia]), puls = col.puls >= 0 ? num(c[col.puls]) : NaN;
      
      if(!(sys >= 40 && sys <= 300 && dia >= 20 && dia <= 200 && sys > dia)){ out.verworfen++; return; }
      out.rows.push({t: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime(), sys: Math.round(sys), dia: Math.round(dia), puls: puls > 0 ? Math.round(puls) : null});
    });
    return out;
  };
  /* Zeilen mehrerer Dateien -> Messungen ohne Dubletten (Regel siehe oben). Rückgabe nach Zeit sortiert, Feld dupOk: true; Quelle "drive". */
  M.driveMerge = function(rows){
    var by = {}, out = [];
    (rows || []).forEach(function(r){ if(r && isNum(r.t) && r.sys > 0 && r.dia > 0) (by[r.t] = by[r.t] || []).push(r); });
    Object.keys(by).map(Number).sort(function(a, b){ return a - b; }).forEach(function(t){
      var g = by[t].slice().sort(function(a, b){ return a.sys - b.sys || a.dia - b.dia; }), seen = {}, n = 0;
      g.forEach(function(r){
        var k = r.sys + "/" + r.dia; if(seen[k]) return; seen[k] = 1; n++;
        out.push({t: t, sys: r.sys, dia: r.dia, puls: r.puls > 0 ? r.puls : null, quelle: "drive", dupOk: true, nr: n});
      });
    });
    return out;
  };

  /* hc_blutdruck-Dokumente aus get_blood_pressure */
  M.bpDocs = function(list, ctx){
    var out = {};
    (Array.isArray(list) ? list : []).forEach(function(b){
      if(!b || !isNum(b.t) || !(b.sys > 0 && b.dia > 0)) return;
      var id = M.ymd(b.t) + "T" + M.hhmmss(b.t) + (b.dupOk && b.nr > 1 ? "-" + b.nr : "");
      out[id] = {id: id, datum: M.ymd(b.t), zeit: M.hm(b.t), t: b.t, sys: Math.round(b.sys), dia: Math.round(b.dia), puls: b.puls > 0 ? Math.round(b.puls) : null, quelle: typeof b.quelle === "string" && b.quelle ? b.quelle : ctx.quelle};
      if(b.dupOk) out[id].dupOk = true;   /* nur im Lauf: die Abgleichschleife in 70-health.js darf die ID verschieben; wird vor dem Speichern entfernt */
      if(b.ungenau === true) out[id].ungenau = true;   /* Messung ohne Sekunden (Übergangsformat): wird durch einen genauen Eintrag derselben Minute ersetzt */
    });
    return Object.keys(out).map(function(k){ return out[k]; });
  };
})();
