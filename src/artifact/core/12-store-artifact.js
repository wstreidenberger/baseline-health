/* ===================================================================
   Store-Backend "artifact": die db-Capability des Claude-Artifacts hinter einem Wrapper mit der Oberfläche von 11-store-local.js
   (Ziel BL_TARGET=artifact, PLAN-ARTIFACT 3.1). Läuft in derselben IIFE wie die Kern-Dateien (Zugriff auf BL, backends, backendName, isObj).

   Was der Wrapper gegenüber der rohen db-Capability angleicht (Module und Kern bleiben unverändert):
   - Abfrageergebnisse haben forEach (die Capability liefert nur docs/size/empty); data() liefert Kopien statt eingefrorener Objekte
   - update() ist ein flaches Merge (Dokument muss existieren, sonst Fehler not_found) wie im lokalen Store; die Capability mergt verschachtelt
   - Operator-Kurzformen (eq, neq, lt, lte, gt, gte), limit(0) = ohne Limit, limit(n) wird auf 1000 geklemmt
   - Schreibvorgänge je Dokument laufen nacheinander; insgesamt höchstens 8 Aufrufe gleichzeitig; ein Wiederholungsversuch bei unavailable / resource_exhausted
   BL.storeAdmin (Export, Import, Erststart-Erkennung) arbeitet mit der festen Liste KNOWN, weil die Capability keine Collection-Liste kennt.

   PFLEGEREGEL: Wer eine neue Collection einführt, trägt sie in KNOWN ein, sonst fehlt sie im Export (und im "Alles löschen").
   =================================================================== */
(function(){
  var KNOWN = ["config", "snapshot", "sessions", "feedback", "werte", "marker", "befunde", "dd_tests", "ziele", "ziele_log", "lebensmittel", "einkaeufe",
    "vorschlaege", "beispieltag", "ernaehrung_log", "coach_chats", "coach_files", "coach_vorschlaege", "coach_meldungen", "importe",
    "pz_tage", "pz_naechte", "pz_roh", "pz_metriken", "pz_erholung", "pz_dosis", "pz_morgen", "pz_kalibrierung", "pz_status", "pz_kontext",
    "hc_tage", "hc_schlaf", "hc_blutdruck", "hc_dateien", "hc_status", "rm_tasks", "rm_comments", "sp_items", "sp_kaeufe", "sp_log", "sp_plan", "fo_img", "fo_meta", "fo_eval",
    /* Stufe 2 (PLAN-STUFE2 3.3): Befinden, Injektionen, Erinnerungen, Experimente, Körperzusammensetzung, Glukose, Reports, Notizen */
    "befinden", "injektionen", "erinnerungen", "experimente", "koerper_messungen", "eeg_sitzungen", "hc_glukose", "reports", "notizen",
    /* Plan 1.8: Haut & Pflege */
    "pf_produkte", "pf_img", "pf_routinen", "pf_log",
    /* Essens-Codes (PLAN-ESSENSCODES Q1) */
    "er_codes",
    /* Protokolle (core/72-protokolle.js, 22.11.2026) */
    "pr_reihen", "pr_protokolle", "pr_versionen", "pr_aktiv", "pr_tausch", "pr_log", "pr_phasen", "pr_meta",
    /* Training: Kopie jeder gelöschten oder verworfenen Einheit (01.12.2026) */
    "tl_papierkorb"];
  var OPS = {eq: "==", neq: "!=", lt: "<", lte: "<=", gt: ">", gte: ">="};
  var MAX_ACTIVE = 8, PROBE_TTL = 5 * 60e3;

  function sclone(o){ return o === undefined ? undefined : (typeof structuredClone === "function" ? structuredClone(o) : JSON.parse(JSON.stringify(o))); }
  function mkErr(code, message){ var e = new Error(message || code); e.code = code; return e; }
  /* rohe Fehler der Capability sind einfache Objekte {code, message}: zu Error-Objekten mit code machen (Module lesen e.code / e.message) */
  function conv(e){
    if(e instanceof Error) return e;
    if(e && typeof e === "object" && e.code){ var x = mkErr(e.code, e.message); Object.keys(e).forEach(function(k){ if(k !== "code" && k !== "message") x[k] = e[k]; }); return x; }
    return mkErr("unavailable", String((e && e.message) || e || "Fehler"));
  }
  function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  function norm(o, what){
    if(!isObj(o)) throw mkErr("invalid_argument", what + ": Dokument muss ein Objekt sein");
    try{ return JSON.parse(JSON.stringify(o)); }catch(e){ throw mkErr("invalid_argument", what + ": Dokument nicht serialisierbar (" + e.message + ")"); }
  }

  var rawP = null;
  function raw(){
    if(!rawP) rawP = (window.claude && typeof window.claude.use === "function" ? window.claude.use("db") : Promise.resolve(null)).then(function(ns){ return ns || null; }, function(){ return null; });
    return rawP;
  }

  /* ---------- Aufrufe begrenzen und einmal wiederholen ---------- */
  var active = 0, waiters = [];
  function slot(){ if(active < MAX_ACTIVE){ active++; return Promise.resolve(); } return new Promise(function(r){ waiters.push(r); }); }
  function release(){ var w = waiters.shift(); if(w) w(); else active--; }
  function attempt(fn, n){
    return Promise.resolve().then(fn).catch(function(e){
      var c = e && e.code;
      if(n < 1 && (c === "unavailable" || c === "resource_exhausted")) return sleep(c === "unavailable" ? 300 + Math.random() * 500 : 1500 + Math.random() * 1000).then(function(){ return attempt(fn, n + 1); });
      throw e;
    });
  }
  /* 02.12.2026: Jeder Aufruf hat eine Frist. Bei schlechtem Netz im Gym kam ein Aufruf nie zurück: er hielt seinen Platz und die Schreibkette des Dokuments,
     danach blieb jedes Speichern im Training auf „speichert …“ hängen, bis die Seite neu geladen wurde. Nach Ablauf gilt der Aufruf als fehlgeschlagen
     (code deadline_exceeded); der Aufrufer behält seinen Stand und versucht es erneut */
  var CALL_MS = 12000;
  function frist(p){
    var t; return Promise.race([p, new Promise(function(_, rej){ t = setTimeout(function(){ rej(mkErr("deadline_exceeded", "Keine Antwort vom Speicher (Zeitüberschreitung)")); }, window.__blCallMs || CALL_MS); })])
      .then(function(v){ clearTimeout(t); return v; }, function(e){ clearTimeout(t); throw e; });
  }
  function call(fn){
    return slot().then(function(){ return frist(attempt(fn, 0)); }).then(function(v){ release(); return v; }, function(e){ release(); throw conv(e); });
  }
  /* Schreibvorgänge je Dokumentpfad nacheinander (die Capability verlangt: ein Schreibvorgang je Dokument zur selben Zeit) */
  var chains = new Map();
  function serial(path, fn){
    var prev = chains.get(path) || Promise.resolve();
    var p = prev.then(fn), tail = p.then(function(){}, function(){});
    chains.set(path, tail);
    tail.then(function(){ if(chains.get(path) === tail) chains.delete(path); });
    return p;
  }

  /* Collections, in die diese Seite seit dem Start geschrieben hat (damit listCollections sie nicht erst nach Ablauf des Zwischenspeichers sieht) */
  var touched = {};
  function touch(path){ var c = String(path || "").split("/")[0]; if(c) touched[c] = 1; }

  /* ---------- Wrapper ---------- */
  /* metadata (01.12.2026): fromCache / hasPendingWrites durchreichen. Die Claude-App zeigt Stände aus dem Gerätespeicher, die der Server nie bestätigt hat;
     nur so kann das Training „gespeichert“ von „nur auf diesem Gerät“ unterscheiden */
  function meta(m){ return {fromCache: !!(m && m.fromCache), hasPendingWrites: !!(m && m.hasPendingWrites)}; }
  /* peek(): dieselben Daten ohne Kopie, nur zum Lesen (Tempo 05.12.2026: jede Änderung an einer Einheit kopierte sonst alle Einheiten mehrfach) */
  function wrapSnap(s){ return {id: s.id, exists: !!s.exists, metadata: meta(s.metadata), data: function(){ return s.exists ? sclone(s.data()) : undefined; }, peek: function(){ return s.exists ? s.data() : undefined; }}; }
  function wrapQS(q){ var docs = (q.docs || []).map(wrapSnap); return {docs: docs, size: docs.length, empty: !docs.length, metadata: meta(q.metadata), forEach: function(fn, t){ docs.forEach(fn, t); }}; }
  function wrapQuery(q){
    return {
      where: function(f, op, v){ return wrapQuery(q.where(f, OPS[op] || op, v)); },
      orderBy: function(f, d){ return wrapQuery(q.orderBy(f, d == null ? "asc" : String(d).toLowerCase())); },
      limit: function(n){ n = Math.floor(+n || 0); return n <= 0 ? wrapQuery(q) : wrapQuery(q.limit(Math.min(1000, n))); },
      get: function(){ return call(function(){ return q.get(); }).then(wrapQS); },
      onSnapshot: function(next, err){
        return q.onSnapshot(function(s){ next(wrapQS(s)); }, function(e){ if(typeof err === "function") err(conv(e)); else console.error(e); });
      }
    };
  }
  function wrapDoc(d){
    return {
      id: d.id, path: d.path,
      get: function(){ return call(function(){ return d.get(); }).then(wrapSnap); },
      set: function(o){
        var n; try{ n = norm(o, d.path); }catch(e){ return Promise.reject(e); }
        return serial(d.path, function(){ return call(function(){ return d.set(n); }); }).then(function(){ touch(d.path); });
      },
      update: function(patch){
        var n; try{ n = norm(patch, d.path); }catch(e){ return Promise.reject(e); }
        return serial(d.path, function(){
          return call(function(){ return d.get(); }).then(function(s){
            if(!s.exists) throw mkErr("not_found", "Dokument nicht gefunden: " + d.path);
            var merged = Object.assign({}, sclone(s.data()), n);
            return call(function(){ return d.set(merged); });
          });
        }).then(function(){ touch(d.path); });
      },
      "delete": function(){ return serial(d.path, function(){ return call(function(){ return d["delete"](); }); }); },
      onSnapshot: function(next, err){
        return d.onSnapshot(function(s){ next(wrapSnap(s)); }, function(e){ if(typeof err === "function") err(conv(e)); else console.error(e); });
      },
      collection: function(sub){ return wrapColl(d.collection(sub)); }
    };
  }
  function wrapColl(c){
    var q = wrapQuery(c); q.id = c.id; q.path = c.path;
    q.doc = function(id){ return wrapDoc(id == null || id === "" ? c.doc() : c.doc(String(id))); };
    q.add = function(o){ var n; try{ n = norm(o, c.path); }catch(e){ return Promise.reject(e); } var r = c.doc(); return wrapDoc(r).set(n).then(function(){ return wrapDoc(r); }); };
    return q;
  }
  /* Pfadfehler der Capability (TypeError) wie im lokalen Store als Fehler mit code invalid_argument melden */
  function guard(fn){ try{ return fn(); }catch(e){ throw (e && e.code) ? e : mkErr("invalid_argument", (e && e.message) || String(e)); } }

  var storeP = null;
  backends.artifact = function(){
    if(!storeP) storeP = raw().then(function(ns){
      return ns ? {doc: function(p){ return guard(function(){ return wrapDoc(ns.doc(p)); }); }, collection: function(n){ return guard(function(){ return wrapColl(ns.collection(n)); }); }} : null;
    });
    return storeP;
  };
  backendName = "artifact";

  /* ---------- Verwaltung (Export, Import, Erststart) ---------- */
  function pool(items, n, fn){
    var i = 0, errs = [];
    return Promise.all(Array.apply(null, Array(Math.min(n, items.length))).map(function(){
      return (function next(){
        if(i >= items.length) return Promise.resolve();
        var it = items[i++];
        return Promise.resolve().then(function(){ return fn(it); }).catch(function(e){ errs.push(e); }).then(next);
      })();
    })).then(function(){ return errs; });
  }
  var probe = null, probeT = 0;
  async function listCollections(){
    var s = await backends.artifact(); if(!s) return [];
    if(!probe || Date.now() - probeT > PROBE_TTL){
      var found = {};
      var errs = await pool(KNOWN, 4, async function(c){ var snap = await s.collection(c).limit(1).get(); if(!snap.empty) found[c] = 1; });
      if(errs.length && !Object.keys(found).length) throw errs[0];
      probe = found; probeT = Date.now();
    }
    var all = Object.assign({}, probe, touched);
    return Object.keys(all).sort();
  }
  function forget(){ probe = null; touched = {}; }

  BL.storeAdmin = {
    backend: function(){ return "artifact"; },
    ready: function(){ return backends.artifact().then(function(s){ return s ? "artifact" : "none"; }); },
    listCollections: listCollections,
    count: async function(coll){ var s = await backends.artifact(); if(!s) return 0; return (await s.collection(coll).get()).size; },
    /** {id: daten} einer Collection (Kopien) */
    dump: async function(coll){
      var s = await backends.artifact(), o = {}; if(!s) return o;
      (await s.collection(coll).get()).docs.forEach(function(d){ o[d.id] = d.data(); });
      return o;
    },
    /** löscht alle Dokumente der bekannten Collections (Dokument für Dokument) */
    clearAll: async function(){
      var s = await backends.artifact(); if(!s) return;
      var names = await listCollections(), errs = [];
      for(var i = 0; i < names.length; i++){
        var docs = (await s.collection(names[i]).get()).docs;
        errs = errs.concat(await pool(docs, 8, function(d){ return s.doc(names[i] + "/" + d.id)["delete"](); }));
      }
      forget();
      if(errs.length) throw errs[0];
    },
    /** schreibt {id: daten}; zu große oder ungültige Dokumente (invalid_argument) werden übersprungen und in BL.storeAdmin.skipped vermerkt. -> Zahl geschriebener Dokumente */
    bulkSet: async function(coll, docs, opts){
      var s = await backends.artifact(); if(!s) throw mkErr("unavailable", "Datenbank nicht verfügbar");
      var ids = Object.keys(docs || {}), total = ids.length, done = 0, written = 0, report = opts && opts.onProgress;
      BL.storeAdmin.skipped = BL.storeAdmin.skipped || [];
      var errs = await pool(ids, 6, async function(id){
        try{ await s.doc(coll + "/" + id).set(docs[id]); written++; }
        catch(e){ if(e && e.code === "invalid_argument"){ BL.storeAdmin.skipped.push({coll: coll, id: id, grund: e.message}); console.warn("Dokument übersprungen: " + coll + "/" + id + " (" + e.message + ")"); } else throw e; }
        done++; if(report){ try{ report(done, total); }catch(x){} }
      });
      forget();
      if(errs.length) throw errs[0];
      return written;
    },
    skipped: []
  };
})();
