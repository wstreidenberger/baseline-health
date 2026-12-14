/* ===================================================================
   Supplement-Plan mit Versionen (Auftrag Nutzer 21.11.2026: Supplements wie Ernährung tracken, Plan bei jeder Änderung neu schreiben).
   BL.spPlan
     ensure(reason)  -> Promise<{neu, nachbau, version}>   seriell; liest sp_items und sp_plan, legt beim ersten Lauf die alten Versionen aus sp_log an
                                                            und schreibt eine neue Version, wenn sich der aktive Plan geändert hat
     list()          -> Promise<Version[]>                  alle Versionen, älteste zuerst
     cached()        -> Version[]                           letzter gelesener Stand (synchron, für die Anzeige)
     versionAt(vs, datum) -> Version | null                 gültige Version an einem Tag (größtes ab <= datum)
     pure = {snapshot, same, diff, nachbau, versionAt, docId}   rein, für Unit-Tests
   Collection sp_plan/{v0001 …} = {version, ab: JJJJ-MM-TT, pakete: {<Einnahmezeit>: [{id, name, dosierung|null, wochentage[], kategorie}]},
     aenderung: {plus: [Name], minus: [Name], geaendert: [Name]}, quelle: "auto" | "nachbau", t}
   Regeln:
   - Versionen werden nicht verändert. Ausnahme: Mehrere Änderungen am selben Tag fassen sich in der Version dieses Tages zusammen.
   - Eine neue Version entsteht nur, wenn sich der aktive Plan ändert: Eintrag kommt dazu oder fällt weg, wechselt die Einnahmezeit, Dosierung oder Wochentage.
   - Nachbau (einmalig, wenn sp_plan leer ist und sp_log Daten hat): je Einnahmezeit die Menge der Einträge aus den Tagesdokumenten; Einträge mit festen
     Wochentagen zählen an ihren freien Tagen nicht als Änderung. Trainingspakete, die erst später zum ersten Mal auftauchen, gelten ab der ersten Version.
     Nachgebaute Versionen kennen Name und Paket, aber nicht die Dosierung von damals (dosierung null).
   - sp_log bleibt unverändert. Welche Version an einem Tag galt, ergibt sich aus ab.
   Auslöser: app:ready (nach 2 s), Änderung an sp_items (1,5 s gebündelt), data:imported.
   =================================================================== */
(function(){
  "use strict";
  var U = BL.util.day, ymd = U.ymd, isYmd = U.isYmd, isoWeekday = U.isoWeekday;
  var cache = [], chain = Promise.resolve(), timer = null, watchOff = null;

  function has(o, k){ return Object.prototype.hasOwnProperty.call(o, k); }
  function I(){ return BL.intake; }
  function zeitenOf(it){ return I() ? I().zeitenOf(it) : []; }
  function slugOf(z){ return I() ? I().zeitSlug(z) : String(z); }
  function wtOf(it){ return I() ? I().wochentageOf(it) : []; }
  function isTraining(z){ try{ return !!(I() && I().trainingKind(z)); }catch(e){ return false; } }
  function rowsOf(snap){ return (snap && snap.docs ? snap.docs : []).filter(function(d){ return d.exists !== false; }).map(function(d){ return Object.assign({id: d.id}, d.data()); }); }
  function docId(n){ var s = String(n); while(s.length < 4) s = "0" + s; return "v" + s; }
  function cmp(a, b){ return a < b ? -1 : a > b ? 1 : 0; }
  function byName(a, b){ return String(a.name || "").localeCompare(String(b.name || ""), "de") || cmp(a.id, b.id); }

  /* ---------- Reine Funktionen ---------- */
  /** Aktiver Plan aus sp_items: {<Einnahmezeit>: [{id, name, dosierung, wochentage, kategorie}]} (nur Status aktiv, nur Einträge mit Einnahmezeit) */
  function snapshot(items){
    var p = {};
    (Array.isArray(items) ? items : []).forEach(function(it){
      if(!it || it.status !== "aktiv" || !it.id) return;
      zeitenOf(it).forEach(function(z){
        var k = String(z).trim(); if(!k) return;
        var e = {id: it.id, name: String(it.name || it.id), dosierung: it.dosierung == null ? "" : String(it.dosierung), wochentage: wtOf(it), kategorie: it.kategorie || ""};
        (p[k] = p[k] || []).push(e);
      });
    });
    Object.keys(p).forEach(function(k){ p[k].sort(byName); });
    return p;
  }
  /* Paket-Schlüssel je Einnahmezeit über den Slug (gleiche Zeit in anderer Schreibweise = dasselbe Paket) */
  function bySlug(p){ var o = {}; Object.keys(p || {}).forEach(function(z){ o[slugOf(z)] = {zeit: z, list: p[z] || []}; }); return o; }
  function sig(e, mitDosis){ return e.id + "|" + (e.wochentage || []).join(",") + (mitDosis ? "|" + String(e.dosierung || "") : ""); }
  /** Gleich? Dosierung zählt nur, wo die alte Version sie kennt (nachgebaute Versionen haben dosierung null) */
  function same(alt, neu){ var d = diff(alt, neu); return !d.plus.length && !d.minus.length && !d.geaendert.length; }
  /** Unterschied alt -> neu nach Namen: plus (neu im Plan), minus (nicht mehr im Plan), geaendert (Zeit, Dosis oder Wochentage anders) */
  function diff(alt, neu){
    var a = bySlug(alt), b = bySlug(neu), ia = {}, ib = {}, out = {plus: [], minus: [], geaendert: []};
    function collect(m, idx){ Object.keys(m).forEach(function(s){ m[s].list.forEach(function(e){ (idx[e.id] = idx[e.id] || {name: e.name, by: {}}).by[s] = e; }); }); }
    collect(a, ia); collect(b, ib);
    Object.keys(ib).forEach(function(id){ if(!has(ia, id)) out.plus.push(ib[id].name); });
    Object.keys(ia).forEach(function(id){ if(!has(ib, id)) out.minus.push(ia[id].name); });
    Object.keys(ib).forEach(function(id){
      if(!has(ia, id)) return;
      var sa = Object.keys(ia[id].by).sort(), sb = Object.keys(ib[id].by).sort(), anders = sa.join() !== sb.join();
      if(!anders) anders = sa.some(function(s){ var x = ia[id].by[s], y = ib[id].by[s], mit = x.dosierung !== null && x.dosierung !== undefined; return sig(x, mit) !== sig(y, mit); });
      if(anders) out.geaendert.push(ib[id].name);
    });
    ["plus", "minus", "geaendert"].forEach(function(k){ out[k].sort(function(x, y){ return String(x).localeCompare(String(y), "de"); }); });
    return out;
  }
  /** Gültige Version an einem Tag: größtes ab <= datum (Versionen in beliebiger Reihenfolge) */
  function versionAt(vs, datum){
    var best = null;
    (vs || []).forEach(function(v){ if(v && isYmd(v.ab) && v.ab <= datum && (!best || v.ab > best.ab || (v.ab === best.ab && v.version > best.version))) best = v; });
    return best;
  }
  /** Nachbau der Versionen aus den Tagesdokumenten (sp_log). items: heutige sp_items (Namen, Wochentage, Kategorie). -> [{ab, pakete, aenderung}] älteste zuerst */
  function nachbau(items, logs){
    var meta = {}; (items || []).forEach(function(it){ if(it && it.id) meta[it.id] = it; });
    function due(id, datum){ var m = meta[id]; if(!m) return true; var w = wtOf(m); return !w.length || w.indexOf(isoWeekday(datum)) >= 0; }
    function entry(id){ var m = meta[id] || {}; return {id: id, name: String(m.name || id), dosierung: null, wochentage: m ? wtOf(m) : [], kategorie: m.kategorie || ""}; }
    var rows = (logs || []).filter(function(l){ return l && isYmd(l.datum) && l.zeit && l.items && typeof l.items === "object"; })
      .sort(function(a, b){ return cmp(a.datum, b.datum) || cmp(slugOf(a.zeit), slugOf(b.zeit)); });
    if(!rows.length) return [];
    var state = {}, zeitText = {}, res = [], seen = {}, first = {};
    function pakete(){ var p = {}; Object.keys(state).forEach(function(s){ if(state[s].length) p[zeitText[s]] = state[s].map(entry).sort(byName); }); return p; }
    var i = 0;
    while(i < rows.length){
      var datum = rows[i].datum, changed = !res.length;
      for(; i < rows.length && rows[i].datum === datum; i++){
        var l = rows[i], s = slugOf(l.zeit), ids = Object.keys(l.items).sort(), prev = state[s];
        var neuGesehen = ids.filter(function(id){ return !seen[id]; }); ids.forEach(function(id){ seen[id] = 1; });
        if(!prev){
          zeitText[s] = String(l.zeit); state[s] = ids; first[s] = datum;
          /* Trainingspaket taucht erst später auf (erstes Training): gilt rückwirkend ab der ersten Version, keine Änderung */
          if(res.length && isTraining(l.zeit)){ res.forEach(function(v){ v.pakete[zeitText[s]] = ids.map(entry).sort(byName); }); }
          else changed = true;
          continue;
        }
        var erwartet = prev.filter(function(id){ return due(id, datum); }).sort();
        if(erwartet.join() === ids.join()) continue;
        /* Eintrag mit festen Wochentagen, der in der ersten Woche des Pakets zum ersten Mal fällig ist: gehört von Anfang an dazu (keine Änderung) */
        var weg = erwartet.filter(function(id){ return ids.indexOf(id) < 0; }), dazu = ids.filter(function(id){ return erwartet.indexOf(id) < 0; });
        if(!weg.length && dazu.every(function(id){ return meta[id] && wtOf(meta[id]).length && neuGesehen.indexOf(id) >= 0; }) && U.dayDiff(first[s], datum) < 7){
          state[s] = prev.concat(dazu).sort();
          dazu.forEach(function(id){ res.forEach(function(v){ var z = Object.keys(v.pakete).filter(function(k){ return slugOf(k) === s; })[0] || zeitText[s]; (v.pakete[z] = v.pakete[z] || []).push(entry(id)); v.pakete[z].sort(byName); }); });
          continue;
        }
        state[s] = ids.concat(prev.filter(function(id){ return !due(id, datum) && ids.indexOf(id) < 0; })).sort();
        changed = true;
      }
      if(!changed) continue;
      var p = pakete(), vor = res[res.length - 1];
      if(vor && same(vor.pakete, p)) continue;
      res.push({ab: datum, pakete: p, aenderung: vor ? diff(vor.pakete, p) : {plus: [], minus: [], geaendert: []}});
    }
    /* Trainingspakete des heutigen Plans, die nie eingetragen wurden (kein Training zu dieser Zeit): gelten ab der ersten Version */
    var live = snapshot(items);
    Object.keys(live).forEach(function(z){
      var s = slugOf(z);
      if(!isTraining(z) || has(state, s)) return;
      res.forEach(function(v){ v.pakete[z] = live[z].map(function(e){ return entry(e.id); }); });
    });
    return res;
  }

  /* ---------- Speicher ---------- */
  async function store(){ try{ return await BL.store(""); }catch(e){ return null; } }
  async function readAll(d){
    var vs = rowsOf(await d.collection("sp_plan").get()).filter(function(v){ return isYmd(v.ab) && typeof v.version === "number"; });
    vs.sort(function(a, b){ return a.version - b.version; });
    cache = vs;
    return vs;
  }
  function ruht(){ try{ return !!(BL.bereiche && BL.bereiche.an && !BL.bereiche.an("health")); }catch(e){ return false; } }
  async function doEnsure(){
    var out = {neu: false, nachbau: 0, version: null};
    if(BL.firstRun || ruht()) return out;
    var d = await store(); if(!d) return out;
    var items = rowsOf(await d.collection("sp_items").get()), vs = await readAll(d), today = ymd();
    if(!vs.length){
      var logs = rowsOf(await d.collection("sp_log").get()).filter(function(l){ return l.datum && l.datum < today; });
      var alt = nachbau(items, logs), n = 0;
      for(var i = 0; i < alt.length; i++){
        n++;
        var doc = {version: n, ab: alt[i].ab, pakete: alt[i].pakete, aenderung: alt[i].aenderung, quelle: "nachbau", t: Date.now()};
        await d.doc("sp_plan/" + docId(n)).set(JSON.parse(JSON.stringify(doc)));
      }
      out.nachbau = n;
      vs = await readAll(d);
    }
    var jetzt = snapshot(items), last = vs[vs.length - 1];
    if(!last && !Object.keys(jetzt).length) return out;
    if(last && same(last.pakete, jetzt)){ out.version = last.version; return out; }
    /* Änderung am selben Tag: die Version dieses Tages fortschreiben (Unterschied gegen die Version davor) */
    var sameDay = last && last.ab === today && last.quelle !== "nachbau", basis = sameDay ? vs[vs.length - 2] : last;
    var nr = sameDay ? last.version : (last ? last.version + 1 : 1);
    var neu = {version: nr, ab: today, pakete: jetzt, aenderung: basis ? diff(basis.pakete, jetzt) : {plus: [], minus: [], geaendert: []}, quelle: "auto", t: Date.now()};
    if(sameDay && basis && same(basis.pakete, jetzt)){ await d.doc("sp_plan/" + docId(nr)).delete(); }   /* am selben Tag zurückgenommen */
    else await d.doc("sp_plan/" + docId(nr)).set(JSON.parse(JSON.stringify(neu)));
    await readAll(d);
    out.neu = true; out.version = nr;
    try{ BL.emit("sp_plan", {version: nr}); }catch(e){}
    return out;
  }
  function ensure(){ var r = chain.then(doEnsure, doEnsure); chain = r.catch(function(){}); return r; }
  function later(ms){ clearTimeout(timer); timer = setTimeout(function(){ ensure().catch(function(e){ console.warn("sp_plan", e); }); }, ms || 1500); }

  BL.spPlan = {
    ensure: ensure,
    list: async function(){ var d = await store(); return d ? readAll(d) : []; },
    cached: function(){ return cache.slice(); },
    versionAt: versionAt,
    pure: {snapshot: snapshot, same: same, diff: diff, nachbau: nachbau, versionAt: versionAt, docId: docId}
  };

  if(BL.on){
    BL.on("app:ready", function(){
      setTimeout(function(){
        later(1);
        store().then(function(d){
          if(!d || watchOff) return;
          var first = true;
          try{ watchOff = d.collection("sp_items").onSnapshot(function(){ if(first){ first = false; return; } later(1500); }, function(){}); }catch(e){}
        });
      }, 2000);
    });
    BL.on("data:imported", function(){ later(1500); });
  }
})();
