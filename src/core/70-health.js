/* ===================================================================
   BL.health – Health Connect (Android) / HealthKit (iOS) über @capgo/capacitor-health + Mock für Tests und Web
   Besitzer: WP-D (PLAN.md 4.1/4.2/4.3). Nur lesen, kein Hintergrund-Sync: Sync beim App-Start, beim Zurückkehren in die App und per Knopf.

   available() -> {ok, platform:'android'|'ios'|'web', reason?}
   status()    -> {verbunden, gewaehrt[], verweigert[], history:boolean|null, letzterSync:ms|null, platform}
   connect()   -> status           Berechtigungen (nur lesen) anfragen
   openSettings()                  Health-Connect-Einstellungen öffnen (Android)
   sync({full?, onProgress?}) -> {ok[], fehler[], hinweise[], tage, schlaf, bp, entfernt, dauerS, ...}
   autoSync(grund)                 Sync, wenn verbunden, aktiviert und der letzte Stand älter als 1 h ist
   call(tool, input) -> payload    Fassade in Google-Health-Form (PLAN.md 4.2), von pz und hc benutzt
                                   neu (F6): get_vo2max {days:[{dateTime, value:{vo2max, methode}}]}, get_blood_glucose {days:[{dateTime, punkte:[[minuteOfDay, mgdl]]}]}, get_height {points:[{dateTime, value_cm}]}
   setMock(fixture|null)           {platform?, samples:{[dataType]:HealthSample[]}, history?, connected?, denied?[], failures?{}}
   migrateSleep() -> {gruppen, geschrieben, geloescht}   einmalig (app:ready, Hauptprofil): Teile einer Geräte-Nacht zu einer Nacht zusammenführen, Nächte werden nie gelöscht (Schlaf 1.4, S1)
   getSettings() / setSettings(patch)   {autoSync, tage} in config/health
   SRC = 'health-connect' | 'healthkit' | 'mock'
   Ereignisse (BL.on): 'health' (nach jedem Sync, Wert = Ergebnis), 'health:state' ({running, msg})
   Die Zuordnung Payload -> hc_*-Dokumente steht in 71-health-map.js (BL.healthMap).
   =================================================================== */
(function(){
  "use strict";
  var H = BL.health = {};
  var map = function(){ return BL.healthMap; };   /* 71-health-map.js wird nach dieser Datei geladen: erst zur Laufzeit auflösen */

  var TYPES = ["steps", "heartRate", "restingHeartRate", "heartRateVariability", "sleep", "oxygenSaturation", "respiratoryRate", "weight", "bodyFat", "bloodPressure", "totalCalories",
    /* Longevity (Stufe 2, F6): VO2max, Blutglukose, Körpergröße. Optional: fehlt die Berechtigung oder liefert das Gerät nichts, bleibt der Sync still */
    "vo2Max", "bloodGlucose", "height"];
  H.TYPES = TYPES.slice();
  var HOUR = 3600e3, DAY = 864e5;
  var CHUNK_DAYS = 14;          /* Leseblöcke: Schlaf mit Phasen und Zeitreihen werden sonst groß */
  var AUTO_MIN_MS = HOUR;       /* Auto-Sync höchstens stündlich */
  var CACHE_MS = 90e3;          /* kurzer Lese-Cache, damit Sync und Pulszonen sich nicht doppelt bedienen */
  var sleep = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
  var iso = function(t){ return new Date(t).toISOString(); };
  var isDate = function(s){ return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); };
  /* Text über BL.t (Namensraum hc), mit deutschem Ersatztext, falls der Schlüssel fehlt */
  var tr = function(key, fb, p){ try { if(BL.t){ var x = BL.t(key, p); if(x && x !== key) return x; } } catch(e) {} return fb.replace(/\{(\w+)\}/g, function(m, k){ return p && p[k] != null ? p[k] : m; }); };

  /* ---------- Plattform, Plugin, Mock ---------- */
  var mock = null, cache = {};
  /* austauschbarer Unterbau: im Artifact-Ziel der Google-Health-Connector (src/artifact/core/72-health-artifact.js), sonst null.
     ext = {name, src, datenquelle, platform, autoSyncDefault, hasSettings, available(), status(base), connect(), openSettings(), call(tool, input), humanError(e), isFatal(e), bpDays?, bpInfo?()} */
  var ext = null;
  H.useBackend = function(b){ ext = b || null; cache = {}; };
  var cap = function(){ return window.Cap || null; };
  var plug = function(){ var c = cap(); return c && c.isNative && c.Health ? c.Health : null; };
  var platformName = function(){ if(ext && !mock) return ext.platform || "artifact"; if(mock) return mock.platform === "ios" ? "ios" : "android"; var c = cap(); return c && c.isNative ? (c.platform === "ios" ? "ios" : "android") : "web"; };
  Object.defineProperty(H, "SRC", {get: function(){ return mock ? "mock" : ext ? ext.src : platformName() === "ios" ? "healthkit" : "health-connect"; }, enumerable: true});
  H.datenquelle = function(){ return ext && !mock ? ext.datenquelle : platformName() === "ios" ? "Apple Health" : "Health Connect"; };
  /* Kann dieses Ziel Gesundheitsdaten lesen (Gerät, Connector oder Testdaten)? Und gibt es eine Einstellungsseite des Anbieters? */
  H.capable = function(){ return !!mock || !!ext || !!plug(); };
  H.hasSettings = function(){ return ext && !mock ? !!ext.hasSettings : platformName() === "android"; };
  H.platform = platformName;
  H.mockActive = function(){ return !!mock; };

  H.setMock = function(fx){
    cache = {};
    if(!fx){ mock = null; return; }
    mock = {platform: fx.platform === "ios" ? "ios" : "android", samples: fx.samples || {}, history: fx.history !== false,
      connected: fx.connected !== false, denied: (fx.denied || []).slice(), failures: fx.failures || {}, calls: 0};
  };
  H._mockCalls = function(){ return mock ? mock.calls : 0; };

  function mockAuth(){
    var den = mock.denied, gew = mock.connected ? TYPES.filter(function(t){ return den.indexOf(t) < 0; }) : [];
    return {readAuthorized: gew, readDenied: mock.connected ? den.slice() : TYPES.slice(), writeAuthorized: [], writeDenied: [], historyAccessAuthorized: mock.history, historyAccessAvailable: true};
  }
  var mockImpl = {
    isAvailable: function(){ return {available: true, platform: mock.platform}; },
    checkAuthorization: function(){ return mockAuth(); },
    requestAuthorization: function(){ mock.connected = true; return mockAuth(); },
    openHealthConnectSettings: function(){ return {}; },
    readSamples: function(o){
      var f = mock.failures[o.dataType]; if(f) throw {code: f, message: "Mock-Fehler " + f + " bei " + o.dataType};
      if(!mock.connected || mock.denied.indexOf(o.dataType) >= 0) throw {code: "permission-denied", message: "Permission denied for " + o.dataType};
      var a = Date.parse(o.startDate), b = Date.parse(o.endDate);
      var list = (mock.samples[o.dataType] || []).filter(function(s){
        var s0 = Date.parse(s.startDate), s1 = Date.parse(s.endDate);
        return s1 > s0 ? (s1 > a && s0 < b) : (s0 >= a && s0 < b);
      }).sort(function(p, q){ return Date.parse(p.startDate) - Date.parse(q.startDate); });
      return {samples: JSON.parse(JSON.stringify(list))};
    },
    queryAggregated: function(o){
      var f = mock.failures["aggregated:" + o.dataType]; if(f) throw {code: f, message: "Mock-Fehler " + f};
      if(!mock.connected || mock.denied.indexOf(o.dataType) >= 0) throw {code: "permission-denied", message: "Permission denied for " + o.dataType};
      var a = Date.parse(o.startDate), b = Date.parse(o.endDate), step = o.bucket === "day" ? DAY : HOUR, out = {};
      (mock.samples[o.dataType] || []).forEach(function(s){
        var t = Date.parse(s.startDate); if(t < a || t >= b) return;
        var k = Math.floor((t - a) / step); out[k] = (out[k] || 0) + s.value;
      });
      return {samples: Object.keys(out).map(Number).sort(function(x, y){ return x - y; }).map(function(k){
        return {startDate: iso(a + k * step), endDate: iso(a + (k + 1) * step), value: out[k], values: {sum: out[k]}, unit: "count"};
      })};
    }
  };
  var realImpl = {};
  ["isAvailable", "checkAuthorization", "requestAuthorization", "openHealthConnectSettings", "readSamples", "queryAggregated"].forEach(function(m){
    realImpl[m] = function(o){
      var p = plug();
      if(!p) throw {code: "not_available", message: "Gesundheitsdaten gibt es nur in der App auf dem Handy."};
      return p[m](o);
    };
  });

  /* ---------- Fehler ---------- */
  function normErr(e){
    if(e && e.__bl) return e;
    var msg = String((e && (e.message || e.errorMessage)) || e || ""), code = String((e && e.code) || "");
    var out = {__bl: true, message: msg};
    if(code === "unsupported" || code === "not_available" || code === "not_granted" || code === "rate_limited") out.code = code;
    else if(/rate.?limit|quota/i.test(msg)) out.code = "rate_limited";
    else if(/permission|not granted|not authori[sz]ed|denied/i.test(code + " " + msg)) out.code = "not_granted";
    else if(/not installed|not available|unavailable|not implemented|update required|unsupported platform/i.test(msg)) out.code = "not_available";
    else out.code = "tool_error";
    return out;
  }
  H.isFatal = function(e){ if(ext && !mock && ext.isFatal) return !!ext.isFatal(e); return !!e && e.code === "not_available"; };
  H.humanError = function(e){
    if(ext && !mock && ext.humanError) return ext.humanError(e);
    var x = normErr(e), m = x.message;
    if(x.code === "not_available") return /install|update/i.test(m) ? "Health Connect ist nicht installiert oder muss im Play Store aktualisiert werden." : (m && /^Gesundheitsdaten/.test(m) ? m : "Health Connect ist auf diesem Gerät nicht verfügbar.");
    if(x.code === "not_granted") return "Dafür fehlt die Berechtigung. Tippe auf „Verbinden“ oder erlaube den Zugriff in den Health-Connect-Einstellungen.";
    if(x.code === "rate_limited") return "Health Connect begrenzt gerade die Abfragen. Versuche es in einigen Minuten erneut.";
    if(x.code === "unsupported") return m || "Vom Gerät nicht verfügbar.";
    return "Abruf fehlgeschlagen (" + (m || "unbekannter Fehler").slice(0, 160) + ")";
  };

  /* ---------- Plugin-Aufrufe: nacheinander (Health-Connect-Kontingent), ein Wiederholungsversuch bei Begrenzung ---------- */
  var chain = Promise.resolve();
  function callOnce(method, opts, retried){
    var impl = mock ? mockImpl : realImpl;
    if(mock) mock.calls++;
    return Promise.resolve().then(function(){ return impl[method](opts); }).catch(function(e){
      var x = normErr(e);
      if(x.code === "rate_limited" && !retried) return sleep(mock ? 5 : 4000).then(function(){ return callOnce(method, opts, true); });
      throw x;
    });
  }
  function P(method, opts){
    var run = function(){ return callOnce(method, opts, false); };
    var p = chain.then(run, run);
    chain = p.then(function(){}, function(){});
    return p;
  }
  function readRaw(type, t0, t1){
    return P("readSamples", {dataType: type, startDate: iso(t0), endDate: iso(t1), limit: 0, ascending: true}).then(function(r){ return (r && r.samples) || []; });
  }
  function read(type, t0, t1){
    if(type === "heartRate" || mock) return readRaw(type, t0, t1);   /* Minutenpuls ist groß: nicht zwischenspeichern */
    var k = type + "|" + t0 + "|" + t1, c = cache[k], now = Date.now();
    if(c && now - c.t < CACHE_MS) return c.p;
    var p = readRaw(type, t0, t1);
    cache[k] = {t: now, p: p};
    p.catch(function(){ delete cache[k]; });
    Object.keys(cache).forEach(function(x){ if(now - cache[x].t > CACHE_MS) delete cache[x]; });
    return p;
  }

  /* ---------- Einstellungen und Stand (config/health) ---------- */
  var cfgCache = null;
  async function cfgRef(){ var db = await BL.store(); return db ? db.doc("config/health") : null; }
  async function cfgGet(){
    var ref = await cfgRef(); if(!ref) return cfgCache || {};
    try { var s = await ref.get(); cfgCache = s.exists ? (s.data() || {}) : {}; } catch(e) { cfgCache = cfgCache || {}; }
    return cfgCache;
  }
  async function cfgSet(patch){
    var ref = await cfgRef(); if(!ref) return;
    var cur = await cfgGet(), next = Object.assign({}, cur, patch);
    await ref.set(next); cfgCache = next;
  }
  H.getSettings = async function(){
    var c = await cfgGet(), t = Math.round(+c.tage);
    return {autoSync: c.autoSync == null ? !(ext && ext.autoSyncDefault === false) : c.autoSync !== false, tage: t >= 14 && t <= 365 ? t : 120};
  };
  H.setSettings = async function(patch){
    var p = {}; patch = patch || {};
    if(typeof patch.autoSync === "boolean") p.autoSync = patch.autoSync;
    if(isFinite(+patch.tage)) p.tage = Math.max(14, Math.min(365, Math.round(+patch.tage)));
    await cfgSet(p); return H.getSettings();
  };

  /* ---------- Verfügbarkeit, Status, Verbinden ---------- */
  H.available = async function(){
    var pf = platformName();
    if(mock) return {ok: true, platform: pf};
    if(ext) return ext.available();
    if(!plug()) return {ok: false, platform: "web", reason: "Gesundheitsdaten gibt es nur in der App auf dem Handy."};
    try {
      var r = await P("isAvailable", {});
      if(r && r.available) return {ok: true, platform: pf};
      var why = String((r && r.reason) || "");
      return {ok: false, platform: pf, reason: /install|update/i.test(why) ? "Health Connect ist nicht installiert oder muss im Play Store aktualisiert werden." : (pf === "ios" ? "Apple Health ist auf diesem Gerät nicht verfügbar." : "Health Connect ist auf diesem Gerät nicht verfügbar.") + (why ? " (" + why.slice(0, 120) + ")" : "")};
    } catch(e) { return {ok: false, platform: pf, reason: H.humanError(e)}; }
  };
  H.status = async function(){
    if(ext && !mock){ var base = {}; try { base.letzterSync = (await cfgGet()).letzterSync || null; } catch(e) {} return ext.status(base); }
    var st = {verbunden: false, gewaehrt: [], verweigert: [], history: null, letzterSync: null, platform: platformName()};
    try { st.letzterSync = (await cfgGet()).letzterSync || null; } catch(e) {}
    var av = await H.available();
    if(!av.ok){ st.grund = av.reason; return st; }
    try {
      var a = await P("checkAuthorization", {read: TYPES});
      st.gewaehrt = (a && a.readAuthorized) || []; st.verweigert = (a && a.readDenied) || [];
      st.history = a && typeof a.historyAccessAuthorized === "boolean" ? a.historyAccessAuthorized : null;
      st.historyVerfuegbar = a && typeof a.historyAccessAvailable === "boolean" ? a.historyAccessAvailable : null;
      st.verbunden = st.gewaehrt.length > 0;
    } catch(e) { st.grund = H.humanError(e); }
    return st;
  };
  H.connect = async function(){
    if(ext && !mock){ await ext.connect(); cache = {}; return H.status(); }
    var av = await H.available();
    if(!av.ok) throw {code: "not_available", message: av.reason};
    await P("requestAuthorization", {read: TYPES, requestHistoryAccess: true});
    cache = {};
    return H.status();
  };
  H.openSettings = async function(){
    if(ext && !mock) return ext.openSettings();
    if(platformName() === "ios") return;   /* HealthKit hat keine App-Seite für Einstellungen; Berechtigungen stehen in iOS Einstellungen -> Health */
    await P("openHealthConnectSettings", {});
  };

  /* ===================================================================
     Fassade: Google-Health-Form (PLAN.md 4.2)
     =================================================================== */
  var dayWin = function(a, b){ var M = map(); return [M.at(a), M.at(M.addDays(b, 1))]; };
  var nightWin = function(a, b){ var M = map(); return [M.at(M.addDays(a, -1), 20), M.at(b, 12)]; };
  function range(input){
    var M = map(), b = input && input.end, a = input && input.start;
    if(!isDate(b)) b = M.ymd(Date.now());
    if(!isDate(a)) a = M.addDays(b, -13);
    if(a > b) throw {code: "tool_error", message: "Ungültiger Zeitraum: " + a + " bis " + b};
    return [a, b];
  }
  async function readDays(type, a, b){ var w = dayWin(a, b); return read(type, w[0], w[1]); }
  async function readNights(type, a, b){ var w = nightWin(a, b); return read(type, w[0], w[1]); }
  /* Schritte: Stundenbuckets (Summe) – Health Connect entfernt Überschneidungen zwischen Quellen selbst */
  async function stepsBuckets(a, b){
    var M = map(), out = [], from = a;
    while(from <= b){
      var to = M.addDays(from, 99); if(to > b) to = b;
      var w = dayWin(from, to);
      try {
        var r = await P("queryAggregated", {dataType: "steps", startDate: iso(w[0]), endDate: iso(w[1]), bucket: "hour", aggregation: "sum"});
        out = out.concat((r && r.samples) || []);
      } catch(e) {
        if(e.code === "not_granted" || e.code === "not_available" || e.code === "rate_limited") throw e;
        /* Fallback: Rohsamples, je Tag nur die beste Quelle */
        var raw = await read("steps", w[0], w[1]);
        var by = M.bestSourceByDay(raw, function(s){ var t = Date.parse(s.startDate); return isFinite(t) ? M.ymd(t) : null; });
        Object.keys(by).forEach(function(d){ by[d].forEach(function(s){ out.push({startDate: s.startDate, values: {sum: s.value}}); }); });
      }
      from = M.addDays(to, 1);
    }
    return out;
  }

  H.call = async function(tool, input){
    var M = map(), pl = M.payload, r, a, b;
    input = input || {};
    if(ext && !mock){
      if(tool === "get_vo2max" || tool === "get_blood_glucose" || tool === "get_height") throw {code: "unsupported", message: "Vom Connector nicht verfügbar"};   /* Longevity-Typen gibt es nur über das Gerät */
      if(tool !== "get_heart_rate_intraday" && tool !== "get_blood_pressure") range(input);
      return ext.call(tool, input);
    }   /* Zeitraum zuerst prüfen: ungültige Bereiche scheitern gleich */
    switch(tool){
      case "get_heart_rate_range":
        r = range(input); a = r[0]; b = r[1];
        return pl.heartRateRange(await readDays("restingHeartRate", a, b), a, b);
      case "get_hrv":
        r = range(input); a = r[0]; b = r[1];
        return pl.hrv(await readNights("heartRateVariability", a, b), a, b, platformName());
      case "get_activity_timeseries":
        r = range(input); a = r[0]; b = r[1];
        if(input.resource === "steps") return pl.steps(await stepsBuckets(a, b), a, b);
        if(input.resource === "calories") return pl.calories(await readDays("totalCalories", a, b), a, b);
        throw {code: "unsupported", message: "Unbekannte Aktivitätsreihe: " + input.resource};
      case "get_body_log": {
        r = range(input); a = r[0]; b = r[1];
        var w = await readDays("weight", a, b), f = [];
        try { f = await readDays("bodyFat", a, b); } catch(e) { if(e.code !== "not_granted") throw e; }
        return pl.bodyLog(w, f, a, b);
      }
      case "get_respiratory_rate":
        r = range(input); a = r[0]; b = r[1];
        return pl.respiratory(await readNights("respiratoryRate", a, b), a, b);
      case "get_spo2":
        r = range(input); a = r[0]; b = r[1];
        return pl.spo2(await readNights("oxygenSaturation", a, b), a, b);
      case "get_skin_temperature":
        throw {code: "unsupported", message: "Hauttemperatur: vom Gerät nicht verfügbar"};
      case "get_sleep_range":
        r = range(input); a = r[0]; b = r[1];
        return pl.sleepRange(await readDays("sleep", a, b), a, b);
      case "get_heart_rate_intraday": {
        var d = input.date; if(!isDate(d)) throw {code: "tool_error", message: "Datum fehlt"};
        var t0 = M.at(d), t1 = M.at(M.addDays(d, 1)) + HOUR;   /* lokaler Tag plus 1 h Rand */
        return pl.heartIntraday(await read("heartRate", t0, t1), d);
      }
      case "get_blood_pressure":
        r = range(input); a = r[0]; b = r[1];
        return pl.bloodPressure(await readDays("bloodPressure", a, b), a, b);
      case "get_vo2max":
        r = range(input); a = r[0]; b = r[1];
        return pl.vo2max(await readDays("vo2Max", a, b), a, b);
      case "get_blood_glucose":
        r = range(input); a = r[0]; b = r[1];
        return pl.glucose(await readDays("bloodGlucose", a, b), a, b);
      case "get_height":
        r = range(input); a = r[0]; b = r[1];
        return pl.height(await readDays("height", a, b), a, b);
      default:
        throw {code: "unsupported", message: "Unbekannte Abfrage: " + tool};
    }
  };

  /* ===================================================================
     Sync: Fassade -> hc_tage / hc_schlaf / hc_blutdruck / hc_status (PLAN.md 4.3)
     =================================================================== */
  var running = null, runState = {running: false, msg: ""};
  function setState(on, msg){ runState = {running: on, msg: msg || ""}; BL.emit("health:state", runState); }
  H.state = function(){ return runState; };

  function chunks(a, b, n){
    var M = map(), out = [];
    for(var x = a; x <= b; x = M.addDays(x, n)){ var y = M.addDays(x, n - 1); out.push([x, y < b ? y : b]); }
    return out;
  }
  async function loadDocs(db, col, field, from){
    var o = {}; (await db.collection(col).where(field, ">=", from).get()).docs.forEach(function(d){ o[d.id] = d.data(); }); return o;
  }

  /* Schlafquellen eines Abrufs (Diagnose): distinct source.id der Sitzungen, nur dort, wo das Gerät eine Kennung liefert */
  function sleepSources(pay, acc){
    var list = Array.isArray(pay) ? pay : (pay && (pay.sleep || pay.sessions)) || [];
    list.forEach(function(s){
      var id = s && s.source && typeof s.source.id === "string" ? s.source.id : ""; if(!id) return;
      var q = acc[id] || (acc[id] = {id: id, name: String(s.source.name || ""), geraet: String(s.geraet || ""), n: 0});
      q.n++;
    });
  }

  /* Einmalige Migration (Schlaf 1.4): Teile derselben Geräte-Nacht zu einem Dokument zusammenführen (Id des ersten Teils), die ersetzten Teil-Dokumente derselben
     Geräte-Quelle löschen (sie stehen in fragmente). Nächte und Withings-Dokumente bleiben; Handeinträge und Datei-Importe werden nicht angefasst. */
  H.migrateSleep = async function(){
    var M = map(), out = {gruppen: 0, geschrieben: 0, geloescht: 0};
    if(BL.profiles && !BL.profiles.isMain()) return Object.assign(out, {uebersprungen: true});
    var db = await BL.store("hc_"); if(!db) return Object.assign(out, {uebersprungen: true});
    var stored = {};
    (await db.collection("schlaf").get()).docs.forEach(function(d){ var v = d.data(); if(v) stored[d.id] = Object.assign({}, v, {id: d.id}); });
    var dev = Object.keys(stored).map(function(k){ return stored[k]; }).filter(function(x){ return M.isDeviceSrc(x.quelle) && (x.src === "google" || x.src === "withings") && typeof x.start === "number" && typeof x.ende === "number"; });
    var merged = M.mergeSleep(dev);
    for(var i = 0; i < merged.length; i++){
      var m = merged[i]; if(!(m.teile > 1)) continue;
      out.gruppen++;
      if(!M.sameSleep(stored[m.id], m)){ await db.collection("schlaf").doc(m.id).set(m); out.geschrieben++; }
      for(var j = 0; j < m.fragmente.length; j++){
        var fid = m.fragmente[j].id;
        if(fid !== m.id && stored[fid] && M.isDeviceSrc(stored[fid].quelle)){ await db.collection("schlaf").doc(fid).delete(); delete stored[fid]; out.geloescht++; }
      }
    }
    /* Kennzeichen nur, wenn wirklich Teile zusammengeführt wurden: sonst entsteht config/health nicht ohne Not (Neuinstallation, Bestand ohne Teile);
       den einmaligen Neuabruf (Withings ergänzen) setzt ohnehin der Sync über schlafNeuabruf. */
    if(out.gruppen && (await cfgGet()).schlafV2 !== 2) await cfgSet({schlafV2: 2});
    return out;
  };
  var startMig = null;   /* läuft einmal je Start; der Auto-Sync wartet darauf */
  function migrateOnStart(){
    if(!startMig) startMig = H.migrateSleep().catch(function(e){ console.warn("Schlaf-Migration", e); return null; });
    return startMig;
  }

  async function doSync(opts){
    var M = map(), t0 = Date.now(), prog = typeof opts.onProgress === "function" ? opts.onProgress : function(){};
    var note = function(t){ setState(true, t); try { prog(t); } catch(e) {} };
    var res = {ok: [], fehler: [], hinweise: [], tage: 0, schlaf: 0, bp: 0, entfernt: 0, dauerS: 0, voll: !!opts.full, erst: false, von: null, bis: null};
    var fin = function(){ res.dauerS = Math.round((Date.now() - t0) / 1000); return res; };
    note("Prüfe Verbindung …");
    var db = await BL.store("hc_");
    if(!db){ res.fehler.push("Die Datenbank ist nicht verfügbar."); return fin(); }
    var av = await H.available();
    if(!av.ok){ res.fehler.push(av.reason || "Gesundheitsdaten sind hier nicht verfügbar."); res.nichtVerfuegbar = true; return fin(); }
    var st = await H.status();
    if(!st.verbunden){ res.fehler.push("Noch nicht verbunden. Tippe auf „Verbinden“ und erlaube den Lesezugriff."); res.nichtVerbunden = true; return fin(); }

    var set = await H.getSettings();
    var maxDays = st.history === false ? 29 : set.tage;
    var last = st.letzterSync, first = !last, full = !!opts.full;
    var days = (full || first) ? maxDays : Math.min(maxDays, Math.max(CHUNK_DAYS, Math.ceil((Date.now() - last) / DAY) + 3));
    var sleepDays = (full || first) ? days : Math.min(maxDays, Math.max(days, 28));
    /* Schlaf 1.4: einmaliger Neuabruf über das ganze Fenster (Withings-Nächte ergänzen, Teile zusammenführen); erledigt, wenn schlafV2 und schlafNeuabruf gesetzt sind */
    var cfg0 = await cfgGet(), schlafNeu = !(cfg0.schlafV2 === 2 && cfg0.schlafNeuabruf === 2);
    if(!full && !first && schlafNeu) sleepDays = maxDays;
    var end = M.ymd(Date.now()), from = M.addDays(end, -(days - 1)), sleepFrom = M.addDays(end, -(sleepDays - 1));
    res.erst = first && !full; res.von = from; res.bis = end; res.schlaf_von = sleepFrom;
    if(st.history === false && (full || first)) res.hinweise.push("Der Zugriff auf ältere Daten ist nicht erlaubt: lesbar sind nur die letzten 30 Tage. Erlaube den Verlauf in den Health-Connect-Einstellungen, um 120 Tage zu laden.");
    var ctx = {quelle: H.SRC, datenquelle: H.datenquelle()};

    /* 1. Tageswerte */
    var existing = await loadDocs(db, "tage", "datum", from), manuellBlieb = 0;
    for(var ti = 0, types = M.types(ctx); ti < types.length; ti++){
      var t = types[ti]; note("Gesundheitsdaten: " + t.typ + " …");
      var docs = [];
      try {
        var cs = chunks(from, end, CHUNK_DAYS);
        for(var ci = 0; ci < cs.length; ci++) docs.push.apply(docs, t.map(await H.call(t.tool, Object.assign({}, t.input || {}, {start: cs[ci][0], end: cs[ci][1]}))));
      } catch(e) {
        if(H.isFatal(e)) throw e;
        if(t.optional) continue;   /* optionale Typen (VO2max, Größe): fehlende Berechtigung oder ein Gerät ohne Werte bleibt still */
        res.fehler.push(t.typ + ": " + H.humanError(e)); continue;
      }
      if(t.optional && !docs.length) continue;   /* nichts gelesen: auch nicht als „ok“ melden */
      res.ok.push(t.typ);
      var ids = {};
      for(var di = 0; di < docs.length; di++){
        var d = docs[di]; ids[d.id] = 1;
        var ex = existing[d.id];
        /* Von Hand eingetragene Werte gewinnen: ein Gerätewert desselben Tages überschreibt sie nicht (PLAN-STUFE2 F6) */
        if(ex && ex.quelle === "manuell"){ if(!M.sameFelder(ex.felder, d.felder)) manuellBlieb++; continue; }
        if(ex && M.isDeviceSrc(ex.quelle) && M.sameFelder(ex.felder, d.felder)) continue;
        await db.collection("tage").doc(d.id).set(d); existing[d.id] = d; res.tage++;
      }
      /* „Alles neu einlesen“: Werte anderer Herkunft (z. B. alte Datei-Importe) dieses Typs im Zeitraum entfernen, damit die Reihe aus einer Quelle stammt.
         Manuell eingetragene Werte (quelle 'manuell') werden nie entfernt. */
      if(full) for(var id in existing){ var o = existing[id]; if(o && o.typ === t.typ && !M.isDeviceSrc(o.quelle) && o.quelle !== "manuell" && !ids[id]){ await db.collection("tage").doc(id).delete(); delete existing[id]; res.entfernt++; } }
    }
    if(manuellBlieb) res.hinweise.push(tr("hc.manuell_bleibt", "Von Hand eingetragene Werte bleiben erhalten: an {n} Tagen weicht das Gerät ab und wurde nicht übernommen.", {n: manuellBlieb}));

    /* 2. Schlaf (1.4): beide Quellen werden gespeichert; Teile einer Nacht werden je Quelle zusammengeführt, Kopien nur innerhalb derselben Quelle entfernt.
       Welche Quelle als Nacht gilt, entscheidet BL.healthMap.pickSleep beim Lesen (Fitbit, solange vollständig; sonst Withings). */
    note("Gesundheitsdaten: Schlaf …");
    try {
      var raw = [], quellen = {}, sc = chunks(sleepFrom, end, CHUNK_DAYS);
      for(var si = 0; si < sc.length; si++){
        var pay = await H.call("get_sleep_range", {start: sc[si][0], end: sc[si][1]});
        sleepSources(pay, quellen);
        raw.push.apply(raw, M.sleepDocs(pay, ctx));
      }
      res.schlaf_quellen = Object.keys(quellen).map(function(k){ return quellen[k]; }).sort(function(p, q){ return q.n - p.n || (p.id < q.id ? -1 : 1); });
      var sessions = M.dedupeSleep(M.mergeSleep(raw));
      var old = await loadDocs(db, "schlaf", "datum", sleepFrom), sids = {};
      for(var k = 0; k < sessions.length; k++){
        var x = sessions[k]; sids[x.id] = 1;
        if(M.sameSleep(old[x.id], x)) continue;
        await db.collection("schlaf").doc(x.id).set(x); res.schlaf++;
      }
      /* Ersetzte Einträge im Zeitraum entfernen: nur, wenn ein neues Dokument DERSELBEN Quelle den alten Eintrag überlappt (> 50 % der kürzeren) und eine andere Id trägt
         (Fragment durch zusammengeführte Nacht ersetzt, alte Startminute). Withings-Kopien einer Fitbit-Nacht bleiben. Datei-Importe nur bei „Alles neu einlesen“, Handeinträge nie. */
      var wq = function(z){ return z.src === "withings" || z.geraet === "withings"; };
      for(var oid in old){
        var os = old[oid];
        if(!os || sids[oid] || typeof os.start !== "number" || typeof os.ende !== "number" || os.quelle === "manuell") continue;
        if(!M.isDeviceSrc(os.quelle) && !full) continue;
        var sup = sessions.some(function(y){ return y.id !== oid && wq(os) === wq(y) && M.sleepOverlap(os, y); });
        if(sup){ await db.collection("schlaf").doc(oid).delete(); res.entfernt++; }
      }
      res.ok.push("Schlaf");
      if(schlafNeu && sleepDays >= maxDays){
        await cfgSet({schlafV2: 2, schlafNeuabruf: 2});
        if(!first && !full) res.hinweise.push(tr("sleep.neu_eingelesen", "Schlaf einmalig neu eingelesen (Nächte aus Teilen zusammengeführt, Withings-Nächte ergänzt)."));
      }
    } catch(e) {
      if(H.isFatal(e)) throw e;
      res.fehler.push("Schlaf: " + H.humanError(e));
    }

    /* 3. Blutdruck (Geräte-Messungen; manuelle Einträge bleiben unberührt). Ein Unterbau mit bpDays (Artifact: Google-Drive-Import, immer die vollen 90 Tage)
       gleicht über das Fenster des inkrementellen Syncs hinaus ab, damit Übergangseinträge ohne Sekunden zuverlässig durch exakte ersetzt werden. */
    note("Gesundheitsdaten: Blutdruck …");
    try {
      var bpFrom = from;
      if(ext && !mock && ext.bpDays){ var bf = M.addDays(end, -(ext.bpDays - 1)); if(bf < bpFrom) bpFrom = bf; }
      var list = [], bc = chunks(bpFrom, end, CHUNK_DAYS * 2);
      for(var bi = 0; bi < bc.length; bi++) list.push.apply(list, await H.call("get_blood_pressure", {start: bc[bi][0], end: bc[bi][1]}));
      var cur = await loadDocs(db, "blutdruck", "datum", bpFrom), bd = M.bpDocs(list, ctx);
      /* Dieselbe Messung = gleiches Datum, gleiche Minute, gleiche sys/dia (die Sekunden unterscheiden sich je nach Herkunft: Datei, Gerät, Übergangsformat ohne Sekunden).
         Von mehreren Dokumenten derselben Messung bleibt das beste: mit Sekunden vor ohne (ungenau), Gerät vor Datei/Import; bei Gleichstand das vorhandene (kein Hin und Her).
         Ein manuell eingetragenes Dokument gewinnt immer und wird nie angefasst. Zwei Messungen derselben Lieferung (dieser Lauf) werden nie zusammengelegt. */
      var minKey = function(x){ return x.datum + "|" + x.zeit + "|" + x.sys + "|" + x.dia; }, byMin = {}, fresh = {};
      var rank = function(x){ return (x.ungenau === true ? 0 : 2) + (M.isDeviceSrc(x.quelle) ? 1 : 0); };
      var idx = function(id){ var x = cur[id]; if(x) (byMin[minKey(x)] = byMin[minKey(x)] || []).push(id); };
      Object.keys(cur).forEach(idx);
      for(var bj = 0; bj < bd.length; bj++){
        var b = bd[bj], mk = minKey(b);
        if(b.ungenau && cur[b.id] && minKey(cur[b.id]) !== mk){
          /* Eintrag ohne Sekunden, dessen ID eine andere Messung derselben Minute trägt: nächste Sekunde, die frei ist oder dieselbe Messung trägt (nie überschreiben) */
          var nid = null, ns = 0;
          for(; ns < 60 && !nid; ns++){ var cand = b.id.slice(0, -2) + M.pad(ns); if(!cur[cand] || minKey(cur[cand]) === mk) nid = cand; }
          if(!nid) continue;
          b = Object.assign({}, b, {id: nid, t: Math.floor(b.t / 60000) * 60000 + (ns - 1) * 1000});
        }
        if(b.dupOk && !b.ungenau && cur[b.id] && cur[b.id].quelle !== "manuell" && minKey(cur[b.id]) !== mk){
          /* Drive-Import: die ID trägt schon eine andere Messung derselben Sekunde (z. B. ein älterer Import mit „letzter gewinnt“). Der bestehende Eintrag bleibt;
             diese Messung geht auf das nächste freie Suffix -2, -3 … oder auf das Dokument, das genau diese Messung schon trägt. */
          var did = null, dbase = b.id.replace(/-\d+$/, "");
          for(var dn = 2; dn < 30 && !did; dn++){ var dc = dbase + "-" + dn; if(!cur[dc] || minKey(cur[dc]) === mk) did = dc; }
          if(!did) continue;
          b = Object.assign({}, b, {id: did});
        }
        var e0 = cur[b.id];
        var grp = (byMin[mk] || []).filter(function(id){ return !!cur[id] && minKey(cur[id]) === mk && (id === b.id || !fresh[id]); });
        if(e0 && e0.quelle === "manuell") continue;
        if(grp.some(function(id){ return cur[id].quelle === "manuell"; })) continue;
        var best = grp.reduce(function(m, id){ return Math.max(m, rank(cur[id])); }, -1);
        if(rank(b) <= best){   /* dieselbe Messung liegt schon gleich gut oder besser vor; dieses Dokument gehört jetzt zu dieser Zeile */
          var keep = e0 && grp.indexOf(b.id) >= 0 && rank(e0) === best ? b.id : grp.filter(function(id){ return rank(cur[id]) === best; })[0];
          if(keep) fresh[keep] = 1;
          continue;
        }
        var puls = b.puls || null;
        for(var gi = 0; gi < grp.length; gi++){
          var gid = grp[gi]; if(!puls && cur[gid].puls) puls = cur[gid].puls;
          if(gid !== b.id){ await db.collection("blutdruck").doc(gid).delete(); delete cur[gid]; res.entfernt++; }
        }
        if(!puls && e0 && e0.puls && e0.sys === b.sys && e0.dia === b.dia) puls = e0.puls;
        var nd = Object.assign({}, b, {puls: puls}); delete nd.dupOk;
        await db.collection("blutdruck").doc(b.id).set(nd); res.bp++;
        cur[b.id] = nd; fresh[b.id] = 1; idx(b.id);
      }
      res.ok.push("Blutdruck");
    } catch(e) {
      if(H.isFatal(e)) throw e;
      res.fehler.push("Blutdruck: " + H.humanError(e));
    }
    var bpi = null;
    try { bpi = ext && !mock && ext.bpInfo ? ext.bpInfo() : null; } catch(e) {}

    /* 3b. Blutglukose (optional, F6): Tageskurve und Kennzahlen -> hc_glukose/<datum>; ohne Berechtigung oder Werte still */
    note("Gesundheitsdaten: Glukose …");
    try {
      var gl = [], gc = chunks(from, end, CHUNK_DAYS);
      for(var gi = 0; gi < gc.length; gi++) gl.push.apply(gl, M.glukoseDocs(await H.call("get_blood_glucose", {start: gc[gi][0], end: gc[gi][1]}), ctx));
      if(gl.length){
        var gcur = await loadDocs(db, "glukose", "datum", from), gcol = db.collection("glukose");
        res.glukose = 0;
        for(var gj = 0; gj < gl.length; gj++){
          var g0 = gl[gj], g1 = gcur[g0.id];
          if(g1 && g1.quelle === "manuell") continue;
          if(g1 && M.isDeviceSrc(g1.quelle) && g1.n === g0.n && JSON.stringify(g1.punkte) === JSON.stringify(g0.punkte)) continue;
          await gcol.doc(g0.id).set(g0); res.glukose++;
        }
        res.ok.push("Glukose");
      }
    } catch(e) {
      if(H.isFatal(e)) throw e;   /* sonst: optional, kein Fehlerhinweis */
    }

    /* 4. Status */
    var now = Date.now();
    /* Blutdruck-Herkunft: im Artifact der Drive-Import (bp_via "drive", auch wenn er gerade ausfällt: bp_hinweis nennt dann den Grund, drive_t bleibt der letzte Erfolg);
       sonst (Health Connect / HealthKit) null. bp_letzter = Zeitpunkt der neuesten Messung in hc_blutdruck. */
    var bpLast = null;
    try { var bpAll = (await db.collection("blutdruck").get()).docs.map(function(d){ return d.data(); }).filter(function(x){ return x && isFinite(x.t); }); bpAll.forEach(function(x){ if(!bpLast || x.t > bpLast.t) bpLast = x; }); } catch(e) {}
    var drv = bpi && bpi.via === "drive", prevT = null;
    if(drv && !bpi.drive_t){ try { var pv = await db.doc("status/letzter_abruf").get(); prevT = pv && pv.exists ? pv.data().drive_t || null : null; } catch(e) {} }
    await db.doc("status/letzter_abruf").set({t: now, via: "app", quelle: ctx.quelle, gh_typen: res.ok, gh_tage: res.tage, gh_schlaf: res.schlaf, bp: res.bp, bp_via: drv ? "drive" : null, bp_hinweis: drv ? String(bpi.hinweis || "").slice(0, 300) || null : null,
      bp_letzter: bpLast ? bpLast.id : null, bp_letzter_t: bpLast ? bpLast.t : null, glukose: res.glukose || 0, gh_entfernt: res.entfernt, schlaf_quellen: res.schlaf_quellen || [],
      fehler: res.fehler.slice(0, 6), hinweise: res.hinweise.slice(0, 3), dateien: drv ? bpi.dateien || 0 : 0, neu: 0, drive_t: drv ? bpi.drive_t || prevT : null, von: from, bis: end, voll: full, erst: res.erst});
    if(res.ok.length) await cfgSet({letzterSync: now, letzterVersuch: now});
    else await cfgSet({letzterVersuch: now});
    return fin();
  }

  var curOpts = {};
  H.syncOpts = function(){ return curOpts; };   /* Optionen des laufenden Syncs (auto: Hintergrundlauf ohne Betrachter-Geste) */
  H.sync = function(opts){
    /* Gesundheitsdaten gehören dem Hauptprofil (F7): in Nebenprofilen wird nichts gelesen und nichts geschrieben */
    if(BL.profiles && !BL.profiles.isMain()) return Promise.resolve({ok:[], fehler:[(BL.t ? BL.t("hc.nur_haupt") : "Gesundheitsdaten gibt es nur im Hauptprofil")], hinweise:[], tage:0, schlaf:0, bp:0, entfernt:0, dauerS:0, voll:false});
    if(running) return running;
    opts = opts || {};
    curOpts = opts;
    running = doSync(opts).catch(function(e){
      return {ok: [], fehler: [H.humanError(e)], hinweise: [], tage: 0, schlaf: 0, bp: 0, entfernt: 0, dauerS: 0, voll: !!opts.full, nichtVerfuegbar: H.isFatal(e)};
    }).then(function(res){
      running = null; curOpts = {}; setState(false, "");
      try { BL.emit("health", res); } catch(e) {}
      try { if(res.ok && res.ok.length && BL.snapshot) BL.snapshot.schedule("sync"); } catch(e) {}
      return res;
    });
    return running;
  };

  H.autoSync = async function(grund){
    try {
      if(BL.profiles && !BL.profiles.isMain()) return null;
      if(running) return null;
      if(BL.premium && !BL.premium.has("health_sync")) return null;       /* gesperrtes Feature: still überspringen, kein Hinweisfenster beim Start */
      var set = await H.getSettings(); if(!set.autoSync) return null;
      var st = await H.status(); if(!st.verbunden) return null;
      if(st.letzterSync && Date.now() - st.letzterSync < AUTO_MIN_MS) return null;
      return await H.sync({auto: grund || "auto"});
    } catch(e) { console.warn("Auto-Sync", e); return null; }
  };

  /* Start der App und Rückkehr in die App; kein Hintergrund-Sync */
  BL.on("app:ready", function(){ migrateOnStart(); });
  setTimeout(function(){ migrateOnStart().then(function(){ return H.autoSync("start"); }); }, 3000);
  try {
    var capApp = cap() && cap().App;
    if(capApp && capApp.addListener) capApp.addListener("appStateChange", function(s){ if(s && s.isActive) H.autoSync("resume"); });
    else document.addEventListener("visibilitychange", function(){ if(!document.hidden) H.autoSync("resume"); });
  } catch(e) {}
})();
