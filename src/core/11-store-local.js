/* ===================================================================
   Store-Backend "local" (IndexedDB, gleiche Oberfläche wie die db-Capability des Artifacts)
   Besitzer: WP-A (PLAN.md 3). Oberfläche siehe Kommentar in 10-store.js.

   Aufbau:
   - Persistenzschicht (IndexedDB "baseline" v1, Object-Store "docs", Schlüssel "k" = "coll/id", Index "coll";
     Fallback bei fehlendem/blockiertem IndexedDB: flüchtiger Speicher im Arbeitsspeicher, BL.storeVolatile = true)
   - In-Memory-Cache je Collection (lazy aus IndexedDB). Ausnahmen mit Read-Through ohne Vollcache: fo_img, pf_img, coach_files
   - Schreibpfad mit Sammel-Commit: alle in einem Tick abgesetzten Schreibvorgänge landen in EINER Transaktion
     (Reihenfolge bleibt, update liest den Stand inklusive vorheriger Operationen derselben Runde)
   - Listener: onSnapshot als In-Process-Pub/Sub (nur ein Schreiber), höchstens ein Aufruf je Microtask und Listener
   - Verwaltung: BL.storeAdmin (listCollections, dump, count, clearAll, bulkSet)
   =================================================================== */
(function(){
  /* Profile (F7): das Hauptprofil behält die Datenbank "baseline", jedes Nebenprofil hat eine eigene ("baseline__p_<id>", BL.profiles.dbName() aus 05-profiles.js) */
  var DB_NAME = (BL.profiles && BL.profiles.dbName && BL.profiles.dbName()) || "baseline", DB_VER = 1, OS = "docs";
  var READ_THROUGH = {fo_img:1, pf_img:1, coach_files:1};
  var WARN_BYTES = 1048576;
  var BULK_DOCS = 500, BULK_BYTES = 8 * 1048576;

  function sclone(o){ return typeof structuredClone === "function" ? structuredClone(o) : JSON.parse(JSON.stringify(o)); }
  function mkErr(code, message){ var e = new Error(message || code); e.code = code; return e; }
  var B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  function newId(){
    var b = new Uint8Array(20), s = "", i;
    try{ (window.crypto || window.msCrypto).getRandomValues(b); }catch(e){ for(i = 0; i < 20; i++) b[i] = Math.floor(Math.random() * 256); }
    for(i = 0; i < 20; i++) s += B62.charAt(b[i] % 62);
    return s;
  }

  /* ---------- Pfade ---------- */
  function checkSegs(p, what){
    if(p.some(function(x){ return !x; })) throw mkErr("invalid_argument", what + ": leere Pfadteile nicht erlaubt");
  }
  function parseDocPath(path){
    if(typeof path !== "string" || !path) throw mkErr("invalid_argument", "Dokumentpfad fehlt");
    var p = path.split("/");
    if(p.length < 2 || p.length % 2) throw mkErr("invalid_argument", "Dokumentpfad muss 'sammlung/id' lauten: " + path);
    checkSegs(p, "Dokumentpfad " + path);
    var id = p.pop();
    return {coll: p.join("/"), id: id};
  }
  function parseCollName(name){
    if(typeof name !== "string" || !name) throw mkErr("invalid_argument", "Collection-Name fehlt");
    var p = name.split("/");
    if(p.length % 2 === 0) throw mkErr("invalid_argument", "Collection-Pfad muss eine ungerade Zahl an Teilen haben: " + name);
    checkSegs(p, "Collection " + name);
    return name;
  }

  /* ---------- Persistenzschicht ---------- */
  function memLayer(){
    var m = new Map();
    return {
      kind: "memory",
      loadColl: async function(coll){ var o = []; m.forEach(function(r){ if(r.coll === coll) o.push([r.id, r.d]); }); return o; },
      getOne: async function(coll, id){ var r = m.get(coll + "/" + id); return r ? r.d : undefined; },
      commit: async function(w){ w.forEach(function(x){ if(x.d === null) m.delete(x.k); else m.set(x.k, {coll: x.coll, id: x.id, d: x.d}); }); },
      clear: async function(){ m.clear(); },
      colls: async function(){ var s = {}; m.forEach(function(r){ s[r.coll] = 1; }); return Object.keys(s).sort(); },
      count: async function(coll){ var n = 0; m.forEach(function(r){ if(r.coll === coll) n++; }); return n; }
    };
  }
  function idbReq(r){ return new Promise(function(res, rej){ r.onsuccess = function(){ res(r.result); }; r.onerror = function(){ rej(r.error); }; }); }
  function idbLayer(db){
    function os(mode){ return db.transaction(OS, mode).objectStore(OS); }
    return {
      kind: "indexeddb",
      loadColl: async function(coll){
        var rows = await idbReq(os("readonly").index("coll").getAll(IDBKeyRange.only(coll)));
        return rows.map(function(r){ return [r.id, r.d]; });
      },
      getOne: async function(coll, id){ var r = await idbReq(os("readonly").get(coll + "/" + id)); return r ? r.d : undefined; },
      commit: function(writes){
        return new Promise(function(res, rej){
          var t, s;
          try{
            t = db.transaction(OS, "readwrite"); s = t.objectStore(OS);
            writes.forEach(function(w){ if(w.d === null) s["delete"](w.k); else s.put({k: w.k, coll: w.coll, id: w.id, d: w.d}); });
          }catch(e){ rej(e); return; }
          t.oncomplete = function(){ res(); };
          t.onerror = function(){ rej(t.error || mkErr("idb_error", "IndexedDB-Schreibfehler")); };
          t.onabort = function(){ rej(t.error || mkErr("idb_abort", "IndexedDB-Transaktion abgebrochen")); };
        });
      },
      clear: async function(){ await idbReq(os("readwrite").clear()); },
      colls: function(){
        return new Promise(function(res, rej){
          var out = [], r = os("readonly").index("coll").openKeyCursor(null, "nextunique");
          r.onsuccess = function(){ var c = r.result; if(c){ out.push(c.key); c["continue"](); } else res(out); };
          r.onerror = function(){ rej(r.error); };
        });
      },
      count: async function(coll){ return idbReq(os("readonly").index("coll").count(IDBKeyRange.only(coll))); }
    };
  }
  function openIdb(){
    return new Promise(function(res, rej){
      if(typeof indexedDB === "undefined" || !indexedDB){ rej(new Error("IndexedDB fehlt")); return; }
      var r;
      try{ r = indexedDB.open(DB_NAME, DB_VER); }catch(e){ rej(e); return; }
      r.onupgradeneeded = function(){
        var db = r.result, st = db.objectStoreNames.contains(OS) ? r.transaction.objectStore(OS) : db.createObjectStore(OS, {keyPath: "k"});
        if(!st.indexNames.contains("coll")) st.createIndex("coll", "coll", {unique: false});
      };
      r.onsuccess = function(){ var db = r.result; db.onversionchange = function(){ db.close(); }; res(db); };
      r.onerror = function(){ rej(r.error || new Error("IndexedDB konnte nicht geöffnet werden")); };
    });
  }
  var layer = null, layerP = null;
  function getLayer(){
    if(!layerP){
      layerP = openIdb().then(idbLayer).catch(function(e){
        console.warn("IndexedDB nicht verfügbar – flüchtiger Speicher (Daten gehen beim Schließen verloren)", e);
        BL.storeVolatile = true;
        return memLayer();
      }).then(function(L){
        layer = L;
        try{ if(L.kind === "indexeddb" && navigator.storage && navigator.storage.persist) navigator.storage.persist()["catch"](function(){}); }catch(e){}
        return L;
      });
    }
    return layerP;
  }

  /* ---------- Cache ---------- */
  var caches = new Map();   /* coll -> {map: Map<id,data>, ready: Promise} */
  function ensureLoaded(coll){
    if(READ_THROUGH[coll]) return Promise.resolve(null);
    var c = caches.get(coll);
    if(!c){
      c = {map: null, ready: null};
      c.ready = getLayer().then(function(L){ return L.loadColl(coll); }).then(function(rows){
        var m = new Map(); rows.forEach(function(r){ m.set(r[0], r[1]); }); c.map = m; return c;
      });
      caches.set(coll, c);
      c.ready["catch"](function(){ if(caches.get(coll) === c) caches.delete(coll); });
    }
    return c.ready;
  }

  /* ---------- Normalisieren (JSON-Klon, undefined entfällt) ---------- */
  function normalize(obj, what){
    if(!obj || typeof obj !== "object" || Array.isArray(obj)) throw mkErr("invalid_argument", what + ": Dokument muss ein Objekt sein");
    var s;
    try{ s = JSON.stringify(obj); }catch(e){ throw mkErr("invalid_argument", what + ": Dokument nicht serialisierbar (" + e.message + ")"); }
    return {d: JSON.parse(s), size: s.length};
  }

  /* ---------- Schreibpfad mit Sammel-Commit ---------- */
  var pending = [], flushing = false, scheduled = false, idleWaiters = [];
  function whenIdle(){ if(!pending.length && !flushing) return Promise.resolve(); return new Promise(function(r){ idleWaiters.push(r); }); }
  function submit(op){ return new Promise(function(res, rej){ op.resolve = res; op.reject = rej; pending.push(op); sched(); }); }
  function sched(){ if(scheduled || flushing) return; scheduled = true; Promise.resolve().then(flush); }
  async function flush(){
    scheduled = false;
    if(flushing || !pending.length) return;
    flushing = true;
    var ops;
    if(pending[0].kind === "clear") ops = [pending.shift()];
    else { var n = -1, i; for(i = 0; i < pending.length; i++){ if(pending[i].kind === "clear"){ n = i; break; } } ops = n < 0 ? pending.splice(0) : pending.splice(0, n); }
    try{ await runOps(ops); }
    catch(e){ ops.forEach(function(o){ if(!o.settled){ o.settled = true; o.reject(e); } }); }
    flushing = false;
    if(pending.length) sched();
    else { var w = idleWaiters; idleWaiters = []; w.forEach(function(r){ r(); }); }
  }
  async function runOps(ops){
    var L = await getLayer();
    if(ops[0].kind === "clear"){
      await L.clear();
      var ac = new Set(), ak = new Set();
      caches.forEach(function(v, k){ ac.add(k); }); collL.forEach(function(v, k){ ac.add(k); }); docL.forEach(function(v, k){ ak.add(k); });
      caches.clear();
      ops[0].settled = true; ops[0].resolve();
      notify(ac, ak);
      return;
    }
    var need = {};
    ops.forEach(function(o){ if(!READ_THROUGH[o.coll]) need[o.coll] = 1; });
    await Promise.all(Object.keys(need).map(ensureLoaded));
    var base = {};
    await Promise.all(ops.filter(function(o){ return o.kind === "update" && READ_THROUGH[o.coll]; }).map(async function(o){
      if(!(o.k in base)) base[o.k] = await L.getOne(o.coll, o.id);
    }));
    var overlay = new Map(), failed = [];
    ops.forEach(function(o){
      var cur = overlay.has(o.k) ? overlay.get(o.k).d : (READ_THROUGH[o.coll] ? base[o.k] : caches.get(o.coll).map.get(o.id));
      var nd;
      if(o.kind === "set") nd = o.data;
      else if(o.kind === "delete") nd = null;
      else if(o.kind === "update"){
        if(cur === undefined || cur === null){ o.error = mkErr("not_found", "Dokument nicht gefunden: " + o.k); failed.push(o); return; }
        nd = Object.assign({}, cur, o.data);
      } else { o.error = mkErr("invalid_argument", "Unbekannte Operation " + o.kind); failed.push(o); return; }
      if(nd !== null && o.size > WARN_BYTES) console.warn("Dokument " + o.k + " ist " + (o.size / 1048576).toFixed(1) + " MB groß (Empfehlung: unter 1 MB)");
      overlay.set(o.k, {k: o.k, coll: o.coll, id: o.id, d: nd});
    });
    var writes = Array.from(overlay.values());
    if(writes.length) await L.commit(writes);
    var tc = new Set(), tk = new Set();
    writes.forEach(function(w){
      if(!READ_THROUGH[w.coll]){ var m = caches.get(w.coll).map; if(w.d === null) m["delete"](w.id); else m.set(w.id, w.d); }
      tc.add(w.coll); tk.add(w.k);
    });
    ops.forEach(function(o){
      o.settled = true;
      if(o.error) o.reject(o.error); else o.resolve();
    });
    if(writes.length) notify(tc, tk);
  }

  /* ---------- Listener ---------- */
  var docL = new Map(), collL = new Map();
  var dirty = new Set(), dirtyScheduled = false;
  function markDirty(l){
    if(l.dead) return;
    if(l.state === "pending"){ l.stale = true; return; }
    dirty.add(l);
    if(!dirtyScheduled){ dirtyScheduled = true; Promise.resolve().then(runDirty); }
  }
  function runDirty(){ dirtyScheduled = false; var a = Array.from(dirty); dirty.clear(); a.forEach(deliver); }
  function notify(colls, keys){
    keys.forEach(function(k){ var s = docL.get(k); if(s) s.forEach(markDirty); });
    colls.forEach(function(c){ var s = collL.get(c); if(s) s.forEach(markDirty); });
  }
  function deliver(l){
    if(l.dead) return;
    if(l.busy){ l.again = true; return; }
    l.busy = true;
    Promise.resolve().then(l.evalFn).then(function(snap){
      if(l.dead) return;
      try{ l.next(snap); }catch(e){ console.error(e); }
    }, function(e){
      if(l.err){ try{ l.err(e); }catch(x){ console.error(x); } } else console.error(e);
    }).then(function(){ l.busy = false; if(l.again){ l.again = false; deliver(l); } });
  }
  function listen(map, key, evalFn, next, err){
    if(typeof next !== "function") throw mkErr("invalid_argument", "onSnapshot braucht eine Callback-Funktion");
    var l = {evalFn: evalFn, next: next, err: typeof err === "function" ? err : null, state: "pending", dead: false, busy: true, again: false, stale: false};
    var set = map.get(key); if(!set){ set = new Set(); map.set(key, set); } set.add(l);
    Promise.resolve().then(evalFn).then(function(snap){
      l.state = "active";
      if(l.dead) return;
      try{ next(snap); }catch(e){ console.error(e); }
    }, function(e){
      l.state = "active";
      if(l.err){ try{ l.err(e); }catch(x){ console.error(x); } } else console.error(e);
    }).then(function(){
      l.busy = false;
      if(l.stale){ l.stale = false; l.again = true; }
      if(l.again){ l.again = false; deliver(l); }
    });
    return function(){ l.dead = true; dirty["delete"](l); var s = map.get(key); if(s){ s["delete"](l); if(!s.size) map["delete"](key); } };
  }

  /* ---------- Lesen ---------- */
  async function readDoc(coll, id){
    await whenIdle();
    if(READ_THROUGH[coll]){ var L = await getLayer(); return L.getOne(coll, id); }
    var c = await ensureLoaded(coll);
    return c.map.get(id);
  }
  function DocSnap(coll, id, raw){ this.id = id; this.exists = raw !== undefined; this._c = coll; this._r = raw; }
  DocSnap.prototype.data = function(){ return this.exists ? sclone(this._r) : undefined; };
  DocSnap.prototype.peek = function(){ return this.exists ? this._r : undefined; };   /* nur lesen, keine Kopie (Tempo 05.12.2026) */
  DocSnap.prototype.get = function(f){ return this.exists ? sclone(getF(this._r, f)) : undefined; };
  Object.defineProperty(DocSnap.prototype, "ref", {get: function(){ return docRef(this._c, this.id); }});

  /* Feldzugriff, auch "a.b" */
  function getF(o, f){
    if(o === null || typeof o !== "object") return undefined;
    if(Object.prototype.hasOwnProperty.call(o, f)) return o[f];
    if(f.indexOf(".") < 0) return undefined;
    var p = f.split("."), v = o, i;
    for(i = 0; i < p.length; i++){ if(v === null || typeof v !== "object") return undefined; v = v[p[i]]; }
    return v;
  }
  function typeRank(v){ return v === null ? 0 : typeof v === "boolean" ? 1 : typeof v === "number" ? 2 : typeof v === "string" ? 3 : 4; }
  function cmpV(a, b){
    var ra = typeRank(a), rb = typeRank(b);
    if(ra !== rb) return ra - rb;
    if(ra === 2) return a < b ? -1 : a > b ? 1 : 0;
    if(ra === 3) return a < b ? -1 : a > b ? 1 : 0;
    if(ra === 1) return (a ? 1 : 0) - (b ? 1 : 0);
    return 0;
  }
  function eqV(a, b){
    if(a === b) return true;
    if(a && b && typeof a === "object" && typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
    return false;
  }
  var OPS = {
    "==": function(v, x){ return v !== undefined && eqV(v, x); },
    "eq": function(v, x){ return v !== undefined && eqV(v, x); },
    "!=": function(v, x){ return v === undefined ? true : !eqV(v, x); },
    "neq": function(v, x){ return v === undefined ? true : !eqV(v, x); },
    "<": function(v, x){ return v !== undefined && typeRank(v) === typeRank(x) && cmpV(v, x) < 0; },
    "lt": function(v, x){ return v !== undefined && typeRank(v) === typeRank(x) && cmpV(v, x) < 0; },
    "<=": function(v, x){ return v !== undefined && typeRank(v) === typeRank(x) && cmpV(v, x) <= 0; },
    "lte": function(v, x){ return v !== undefined && typeRank(v) === typeRank(x) && cmpV(v, x) <= 0; },
    ">": function(v, x){ return v !== undefined && typeRank(v) === typeRank(x) && cmpV(v, x) > 0; },
    "gt": function(v, x){ return v !== undefined && typeRank(v) === typeRank(x) && cmpV(v, x) > 0; },
    ">=": function(v, x){ return v !== undefined && typeRank(v) === typeRank(x) && cmpV(v, x) >= 0; },
    "gte": function(v, x){ return v !== undefined && typeRank(v) === typeRank(x) && cmpV(v, x) >= 0; },
    "in": function(v, x){ return v !== undefined && Array.isArray(x) && x.some(function(y){ return eqV(v, y); }); },
    "not-in": function(v, x){ return v === undefined ? true : !(Array.isArray(x) && x.some(function(y){ return eqV(v, y); })); },
    "array-contains": function(v, x){ return Array.isArray(v) && v.some(function(y){ return eqV(y, x); }); }
  };
  async function runQuery(coll, spec){
    await whenIdle();
    var rows = [], c, L;
    if(READ_THROUGH[coll]){ L = await getLayer(); rows = await L.loadColl(coll); }
    else { c = await ensureLoaded(coll); c.map.forEach(function(d, id){ rows.push([id, d]); }); }
    if(spec.wh.length){
      rows = rows.filter(function(r){
        for(var i = 0; i < spec.wh.length; i++){ var w = spec.wh[i]; if(!w.fn(getF(r[1], w.f), w.v)) return false; }
        return true;
      });
    }
    function idCmp(a, b){ return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; }
    if(spec.ob){
      var f = spec.ob.f, dir = spec.ob.dir === "desc" ? -1 : 1;
      rows.sort(function(a, b){
        var x = getF(a[1], f), y = getF(b[1], f);
        if(x === undefined || y === undefined){ if(x === y) return idCmp(a, b); return x === undefined ? 1 : -1; }
        var k = cmpV(x, y); return k ? k * dir : idCmp(a, b);
      });
    } else rows.sort(idCmp);
    if(spec.lim > 0 && rows.length > spec.lim) rows = rows.slice(0, spec.lim);
    var docs = rows.map(function(r){ return new DocSnap(coll, r[0], r[1]); });
    return {docs: docs, empty: docs.length === 0, size: docs.length, forEach: function(fn, t){ docs.forEach(fn, t); }};
  }

  /* ---------- Referenzen ---------- */
  function docRef(coll, id){
    var k = coll + "/" + id;
    return {
      id: id, path: k,
      get: function(){ return readDoc(coll, id).then(function(raw){ return new DocSnap(coll, id, raw); }); },
      set: function(obj){
        var n; try{ n = normalize(obj, k); }catch(e){ return Promise.reject(e); }
        return submit({kind: "set", coll: coll, id: id, k: k, data: n.d, size: n.size});
      },
      update: function(patch){
        var n; try{ n = normalize(patch, k); }catch(e){ return Promise.reject(e); }
        return submit({kind: "update", coll: coll, id: id, k: k, data: n.d, size: n.size});
      },
      "delete": function(){ return submit({kind: "delete", coll: coll, id: id, k: k}); },
      onSnapshot: function(next, err){
        return listen(docL, k, function(){ return readDoc(coll, id).then(function(raw){ return new DocSnap(coll, id, raw); }); }, next, err);
      },
      collection: function(sub){ return collRef(coll + "/" + id + "/" + parseCollName(sub)); }
    };
  }
  function mkQuery(coll, spec){
    return {
      where: function(f, op, v){
        if(typeof f !== "string" || !f) throw mkErr("invalid_argument", "where: Feldname fehlt");
        var fn = OPS[op]; if(!fn) throw mkErr("invalid_argument", "where: unbekannter Operator " + op);
        return mkQuery(coll, {wh: spec.wh.concat([{f: f, fn: fn, v: v}]), ob: spec.ob, lim: spec.lim});
      },
      orderBy: function(f, dir){
        if(spec.ob) throw mkErr("invalid_argument", "orderBy: höchstens ein orderBy je Abfrage");
        if(typeof f !== "string" || !f) throw mkErr("invalid_argument", "orderBy: Feldname fehlt");
        var d = dir == null ? "asc" : String(dir).toLowerCase();
        if(d !== "asc" && d !== "desc") throw mkErr("invalid_argument", "orderBy: Richtung asc oder desc");
        return mkQuery(coll, {wh: spec.wh, ob: {f: f, dir: d}, lim: spec.lim});
      },
      limit: function(n){
        if(n != null && (typeof n !== "number" || !isFinite(n) || n < 0)) throw mkErr("invalid_argument", "limit: Zahl >= 0 erwartet");
        return mkQuery(coll, {wh: spec.wh, ob: spec.ob, lim: n ? Math.floor(n) : 0});
      },
      get: function(){ return runQuery(coll, spec); },
      onSnapshot: function(next, err){ return listen(collL, coll, function(){ return runQuery(coll, spec); }, next, err); }
    };
  }
  function collRef(coll){
    var q = mkQuery(coll, {wh: [], ob: null, lim: 0});
    q.id = coll.split("/").pop(); q.path = coll;
    q.doc = function(id){
      if(id == null || id === "") id = newId();
      id = String(id);
      if(id.indexOf("/") >= 0) throw mkErr("invalid_argument", "Dokument-ID darf kein '/' enthalten: " + id);
      return docRef(coll, id);
    };
    q.add = function(obj){ var r = q.doc(); return r.set(obj).then(function(){ return r; }); };
    return q;
  }

  var store = {
    doc: function(path){ var p = parseDocPath(path); return docRef(p.coll, p.id); },
    collection: function(name){ return collRef(parseCollName(name)); }
  };

  /* Singleton: BL.store() holt hier den Store (Backend "local") */
  var storeP = null;
  backends.local = function(){
    if(!storeP) storeP = getLayer().then(function(){ return store; });
    return storeP;
  };

  /* ---------- Verwaltung (Backup, Import, Tests) ---------- */
  BL.storeAdmin = {
    /** "indexeddb" | "memory" (erst nach ready() gesetzt) */
    backend: function(){ return layer ? layer.kind : null; },
    ready: function(){ return getLayer().then(function(L){ return L.kind; }); },
    listCollections: async function(){ await whenIdle(); var L = await getLayer(); return L.colls(); },
    count: async function(coll){
      await whenIdle();
      var c = caches.get(coll);
      if(c && c.map) return c.map.size;
      var L = await getLayer(); return L.count(coll);
    },
    /** {id: daten} einer Collection. opts.raw = true liefert die Cache-Objekte ohne Kopie (nur lesen!). */
    dump: async function(coll, opts){
      await whenIdle();
      var o = {}, raw = !!(opts && opts.raw), L, rows, c;
      if(READ_THROUGH[coll]){ L = await getLayer(); rows = await L.loadColl(coll); rows.forEach(function(r){ o[r[0]] = r[1]; }); return o; }
      c = await ensureLoaded(coll);
      c.map.forEach(function(d, id){ o[id] = raw ? d : sclone(d); });
      return o;
    },
    clearAll: function(){ return submit({kind: "clear"}); },
    /** Schreibt {id: daten} in Blöcken von höchstens 500 Dokumenten bzw. ca. 8 MB. opts.onProgress(geschrieben, gesamt). */
    bulkSet: async function(coll, docs, opts){
      parseCollName(coll);
      var ids = Object.keys(docs || {}), total = ids.length, done = 0, chunk = [], bytes = 0, i;
      var onProgress = opts && opts.onProgress;
      async function flushChunk(){
        if(!chunk.length) return;
        var c = chunk; chunk = []; bytes = 0;
        await Promise.all(c);
        done += c.length;
        if(onProgress){ try{ onProgress(done, total); }catch(e){} }
      }
      for(i = 0; i < ids.length; i++){
        var id = ids[i];
        if(id.indexOf("/") >= 0) throw mkErr("invalid_argument", "Dokument-ID darf kein '/' enthalten: " + id);
        var n = normalize(docs[id], coll + "/" + id);
        chunk.push(submit({kind: "set", coll: coll, id: id, k: coll + "/" + id, data: n.d, size: n.size}));
        bytes += n.size;
        if(chunk.length >= BULK_DOCS || bytes >= BULK_BYTES) await flushChunk();
      }
      await flushChunk();
      return total;
    }
  };
})();
