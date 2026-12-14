/* ===================================================================
   BL.search – Suche über Bereiche, Einstellungen und Aktionen (Plan 1.7, Paket A2; Lupe in der App-Bar kommt aus Paket A1).
   Light-DOM-Overlay #bl-search mit eigenem <style> (kein Eingriff in shell.css). Index bei jedem Öffnen neu, ohne Volltextsuche in Daten.

     BL.search.open(query?)             Overlay öffnen (Fokus ins Feld), optional mit Vorbelegung. Schnittstelle für die Lupe (#ab-suche) und die „Mehr“-Zeile.
     BL.search.close()                  schließen, Fokus zurück zum Öffner
     BL.search.isOpen()
     BL.search.index() -> Promise<Entry[]>   Index bauen (synchrone Teile sofort, Ziele und Experimente asynchron nachgeschoben)
     BL.search.query(q, entries) -> [{group, items}]   rein: normalisiert, filtert, sortiert, gruppiert, begrenzt (6 je Gruppe)
     BL.search.run(entry)               Treffer ausführen, Overlay schließen, Kennung merken
     BL.search.norm(s)                  Normalisierung (Kleinbuchstaben, ä→a ö→o ü→u ß→ss, Satzzeichen weg)
   Entry = {id, group: "bereiche"|"einstellungen"|"aktionen"|"objekte"|"coach", title, sub, icon, terms: string[], run()}

   Quellen: BL.nav.titleOf / moduleOf / subs (Reiter, Tabelle SUBS in 60-nav.js), BL.ui.settingsIndex,
   BL.ui.ext.list("<x>:plus"), feste „+“-Einträge (FIXED_PLUS), BL.goals.list, BL.experiments.list. Texte: Namensraum such.* (such.syn.<id> = Synonyme).
   =================================================================== */
(function(){
  var doc = typeof document !== "undefined" ? document : null;
  var LS_KEY = "bl.suche.zuletzt", LIMIT = 6, MAXRECENT = 5;
  function T(k, p){ try{ return BL.t ? BL.t(k, p) : k; }catch(e){ return k; } }
  /* Synonyme und Texte ohne Eintrag in der Liste der fehlenden Schlüssel */
  function TN(k, fb){ try{ return BL.i18n && BL.i18n.tn ? BL.i18n.tn(k, fb) : (BL.t ? BL.t(k) : fb); }catch(e){ return fb; } }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }

  /* ---------- Normalisierung und Ranking (rein) ---------- */
  function norm(s){
    var x = String(s == null ? "" : s);
    try{ x = x.normalize("NFKC"); }catch(e){}
    x = x.toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss");
    try{ x = x.normalize("NFD").replace(/[̀-ͯ]/g, ""); }catch(e){}
    return x.replace(/[^a-z0-9Ѐ-ӿ]+/g, " ").replace(/\s+/g, " ").trim();
  }
  /* Umschreibung: „koerper“, „ernaehrung“, „ueber“ finden „Körper“, „Ernährung“, „Über“ (norm macht ä→a; hier ae→a, oe→o, ue→u in der Anfrage).
     Nur als zweiter Versuch, damit echte Wörter mit „ue“ (neu, Dauer) weiter direkt treffen. */
  function fold(n){ return n.replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u"); }
  function words(n){ return n ? n.split(" ") : []; }
  function hasPrefix(ws, q){ for(var i = 0; i < ws.length; i++) if(ws[i].indexOf(q) === 0) return true; return false; }
  function allIn(qw, text){   /* jedes Anfragewort ist Präfix eines Wortes oder Teilstring */
    if(!text) return false;
    for(var i = 0; i < qw.length; i++) if(text.indexOf(qw[i]) < 0) return false;
    return true;
  }
  function allPrefix(qw, ws){ for(var i = 0; i < qw.length; i++) if(!hasPrefix(ws, qw[i])) return false; return true; }
  /* Rang: 0 Titel beginnt, 1 Titelwort beginnt, 2 Titel enthält, 3 Synonym/Begriff, 4 Untertitel; null = kein Treffer */
  function rank(e, qn, qw){
    var t = e._t, tw = e._tw;
    if(t.indexOf(qn) === 0) return 0;
    if(allPrefix(qw, tw)) return 1;
    if(allIn(qw, t)) return 2;
    if(allIn(qw, e._x) ) return 3;
    if(allIn(qw, e._s)) return 4;
    var all = t + " " + e._x + " " + e._s;
    return allIn(qw, all) ? 4 : null;
  }
  function prep(e){
    e._t = norm(e.title); e._tw = words(e._t); e._s = norm(e.sub); e._x = norm((e.terms || []).join(" "));
    return e;
  }
  var GROUPS = ["bereiche", "einstellungen", "aktionen", "objekte", "coach"];
  function cmp(a, b){ return a < b ? -1 : a > b ? 1 : 0; }
  function localeCmp(a, b){ try{ return String(a).localeCompare(String(b), BL.i18n && BL.i18n.lang ? BL.i18n.lang() : "de"); }catch(e){ return cmp(a, b); } }
  function query(q, entries){
    var qn = norm(q), qw = words(qn), by = {}, qf = fold(qn), qfw = words(qf);
    entries = entries || [];
    if(!qn) return [];
    entries.forEach(function(e){
      if(e.group === "coach") return;
      if(!e._t) prep(e);
      var r = rank(e, qn, qw);
      if(r == null && qf !== qn) r = rank(e, qf, qfw);
      if(r == null) return;
      (by[e.group] = by[e.group] || []).push({e: e, r: r});
    });
    var out = [];
    GROUPS.forEach(function(g){
      var l = by[g]; if(!l || !l.length) return;
      l.sort(function(a, b){ return (a.r - b.r) || localeCmp(a.e.title, b.e.title); });
      out.push({group: g, items: l.slice(0, LIMIT).map(function(x){ return x.e; })});
    });
    return out;
  }

  /* ---------- Index ---------- */
  var AREA_TOKENS = ["uebersicht", "training", "koerper", "ernaehrung", "supplements", "pflege", "blutwerte", "ziele", "fotos", "coach", "abruf", "import", "checkin", "eeg",
    "koerpermasse", "longevity", "report", "experimente", "baselinecheck", "einrichtung", "ernaehrungsprofil", "cloud", "einstellungen", "design-muster"];
  /* Feste „+“-Einträge: Bereich (Token), Fensterkürzel der App-Bar, Kennung (für Synonyme), Quelltext des Labels (wörtlich aus dem Modul) */
  var FIXED_PLUS = [
    {token: "koerper", pane: "pz", id: "blutdruck", label: "Blutdruck eintragen", icon: "koerper"},
    {token: "koerper", pane: "pz", id: "dosis", label: "Dosisänderung", icon: "supplements", run: function(){ go("koerper", {sub: "erholung", open: "dosis"}); }},
    {token: "ernaehrung", pane: "er", id: "schnell", label: "er.q.title", icon: "plus"},
    {token: "ernaehrung", pane: "er", id: "tag", label: "Tag erfassen", icon: "ernaehrung"},
    {token: "ernaehrung", pane: "er", id: "lebensmittel", label: "Lebensmittel anlegen", icon: "plus"},
    {token: "supplements", pane: "sp", id: "anlegen", label: "Supplement oder Medikament anlegen", icon: "supplements"},
    {token: "supplements", pane: "sp", id: "kauf", label: "Kauf erfassen", icon: "plus"},
    {token: "pflege", pane: "pf", id: "produkt", label: "such.act.pflege.produkt", icon: "pflege"},
    {token: "pflege", pane: "pf", id: "routine", label: "such.act.pflege.routine", icon: "pflege"},
    {token: "blutwerte", pane: "bw", id: "wert", label: "Wert eintragen", icon: "blutwerte"},
    {token: "blutwerte", pane: "bw", id: "befund", label: "Befund per Coach einlesen", icon: "coach"},
    {token: "blutwerte", pane: "bw", id: "csv", label: "CSV exportieren", icon: "import"},
    {token: "abruf", pane: "hc", id: "einstellungen", label: "such.act.abruf", icon: "abruf", run: function(){ go("abruf"); afterGo(function(){ BL.emit("hc:more"); }); }},   /* Blatt „Weitere Aktionen“ mit Auto-Abruf und Zeitraum */
    {token: "eeg", pane: "eg", id: "sitzung", label: "eeg.plus", icon: "longevity", run: function(){ go("eeg", {add: "manuell"}); }},
    {token: "training", pane: "tl", id: "schnellsatz", label: "such.act.schnellsatz", icon: "training"},
    {token: "training", pane: "tl", id: "homegym", label: "Homegym-Einheit starten", icon: "training"},
    {token: "training", pane: "tl", id: "plan", label: "Neuen Plan erstellen", icon: "ziele"},
    {token: "training", pane: "tl", id: "stufen", label: "Gerätestufen eintragen", icon: "training", run: function(){ go("training"); afterGo(function(){ BL.emit("tl:stufen"); }); }}   /* V3 (22.11.) */
  ];
  var PLUS_SLOTS = [["koerper", "pz", "koerper:plus"], ["supplements", "sp", "supplements:plus"], ["pflege", "pf", "pflege:plus"], ["blutwerte", "bw", "blutwerte:plus"], ["blutwerte", "bw", "blutwerte:overflow"],
    ["training", "tl", "training:plus"], ["ernaehrung", "er", "ernaehrung:plus"]];

  function syn(key){ var v = TN("such.syn." + key, ""); return v && v !== "such.syn." + key ? String(v).split(/\s*,\s*/) : []; }
  function nav(){ return BL.nav || {}; }
  function allowed(token){
    try{
      var m = nav().moduleOf ? nav().moduleOf(token) : null; if(!m) return false;
      var cfg = BL.config && BL.config.get ? BL.config.get() : null;
      if(BL.bereiche && !BL.bereiche.tokenAn(token, cfg)) return false;   /* Paket A: ausgeblendeter Bereich */
      if(nav().ALWAYS_ALLOWED && nav().ALWAYS_ALLOWED[m]) return true;
      if(m === "profil") return true;
      return !!(cfg && cfg.modules && cfg.modules[m] && (BL.config.zeigt ? BL.config.zeigt(m, cfg) : cfg.modules[m].visible));
    }catch(e){ return false; }
  }
  function titleOf(token){ try{ return String(nav().titleOf ? nav().titleOf(token) : token); }catch(e){ return token; } }
  function go(token, opts){ try{ nav().go(token, opts); }catch(e){ console.warn("Suche: Sprung", token, e); } }
  function subsOf(token){
    var l = [];
    try{ l = nav().subs ? nav().subs(token) || [] : []; }catch(e){}
    return l.map(function(x){ return {sub: x.sub, label: T(x.label)}; });
  }
  /* Bereichs-Aktion (öffnet das „+“-Blatt) nach dem Sprung ausführen */
  function afterGo(fn){
    var done = false;
    function f(){ if(done) return; done = true; try{ fn(); }catch(e){ console.warn("Suche: Aktion", e); } }
    if(typeof requestAnimationFrame === "function") requestAnimationFrame(function(){ setTimeout(f, 60); }); else setTimeout(f, 60);
  }
  function barOpen(pane){
    var acts = BL.ui && BL.ui.barState ? BL.ui.barState(pane).actions : [];
    if(acts[0] && typeof acts[0].onTap === "function") acts[0].onTap();
  }
  function artifact(){ return BL.target === "artifact"; }
  /* Weitere Eintragsquellen von Kern-Dateien (z. B. Postfach, 1.8.1): addSource(fn) mit fn() -> [Entry]; wird bei jedem Öffnen neu gerufen */
  var SOURCES = [];

  function buildSync(){
    var out = [];
    /* Bereiche und Reiter */
    AREA_TOKENS.forEach(function(token){
      if(token === "import" && BL.firstRun) return;
      if(!allowed(token)) return;
      var title = titleOf(token);
      out.push({id: "b:" + token, group: "bereiche", title: title, sub: "", icon: iconOf(token), terms: syn(token), run: function(){ go(token); }});
      subsOf(token).forEach(function(s){
        out.push({id: "r:" + token + ":" + s.sub, group: "bereiche", title: s.label, sub: title, icon: iconOf(token),
          terms: syn(token + "." + s.sub), run: function(){ go(token, {sub: s.sub}); }});
      });
    });
    /* Einstellungen */
    var idx = [];
    try{ idx = BL.ui && BL.ui.settingsIndex ? BL.ui.settingsIndex() : []; }catch(e){}
    idx.forEach(function(p){
      out.push({id: "s:" + p.k, group: "einstellungen", title: p.titel, sub: p.untertitel || p.gruppe || "", icon: "einstellungen",
        terms: (p.terms || []).concat(syn("einstellungen." + p.k)), run: function(){ go("einstellungen", {sub: p.k}); }});
    });
    /* Aktionen: Erweiterungen, dann feste Einträge */
    var seen = {};
    PLUS_SLOTS.forEach(function(s){
      var token = s[0], pane = s[1], slot = s[2];
      if(!allowed(token)) return;
      var list = []; try{ list = BL.ui.ext.list(slot); }catch(e){}
      list.forEach(function(e){
        var ok = true; try{ ok = typeof e.when === "function" ? e.when({root: nav().root ? nav().root(pane) : null}) !== false : true; }catch(x){ ok = false; }
        if(!ok) return;
        var label = ""; try{ label = typeof e.label === "function" ? e.label({}) : e.label; }catch(x){}
        label = T(label || e.id);
        var id = "a:" + slot + ":" + e.id; if(seen[id]) return; seen[id] = 1;
        out.push({id: id, group: "aktionen", title: label, sub: titleOf(token), icon: e.icon || "plus", terms: syn("aktion." + e.id), run: function(){
          go(token);
          afterGo(function(){
            if(typeof e.onTap === "function") e.onTap(nav().root ? nav().root(pane) : null, {root: nav().root ? nav().root(pane) : null});
            else if(e.goto) go(e.goto);
          });
        }});
      });
    });
    FIXED_PLUS.forEach(function(f){
      if(!allowed(f.token)) return;
      out.push({id: "a:fix:" + f.token + ":" + f.id, group: "aktionen", title: T(f.label), sub: titleOf(f.token), icon: f.icon, terms: syn("aktion." + f.token + "." + f.id),
        run: f.run || function(){ go(f.token); afterGo(function(){ barOpen(f.pane); }); }});
    });
    SOURCES.forEach(function(fn){ try{ (fn() || []).forEach(function(e){ out.push(e); }); }catch(e){ console.warn("Suche: Quelle", e); } });
    return out;
  }
  function iconOf(token){
    var m = {uebersicht: "heute", training: "training", koerper: "koerper", ernaehrung: "ernaehrung", supplements: "supplements", pflege: "pflege", blutwerte: "blutwerte", ziele: "ziele", fotos: "fotos",
      coach: "coach", abruf: "abruf", "import": "import", checkin: "check", eeg: "longevity", koerpermasse: "koerper", longevity: "longevity", report: "report",
      experimente: "experimente", baselinecheck: "check", einrichtung: "einstellungen", ernaehrungsprofil: "ernaehrung", cloud: "cloud", einstellungen: "einstellungen", "design-muster": "einstellungen"};
    return m[token] || "mehr";
  }
  function buildAsync(){
    var jobs = [];
    if(BL.goals && BL.goals.list && allowed("ziele")){
      jobs.push(Promise.resolve().then(function(){ return BL.goals.list(); }).then(function(l){
        return (l || []).filter(function(g){ return g && g.titel && (g.status || "aktiv") === "aktiv" && (!BL.bereiche || BL.bereiche.zielAn(g)); }).map(function(g){
          return {id: "o:ziel:" + g.id, group: "objekte", title: String(g.titel), sub: titleOf("ziele"), icon: "ziele", terms: [], run: function(){ go("ziele"); }};
        });
      }).catch(function(){ return []; }));
    }
    if(BL.experiments && BL.experiments.list && allowed("experimente")){
      jobs.push(Promise.resolve().then(function(){ return BL.experiments.list(); }).then(function(l){
        return (l || []).filter(function(x){ return x && x.titel; }).map(function(x){
          var st = ""; try{ st = BL.experiments.status ? T("exp.status." + BL.experiments.status(x)) : ""; }catch(e){}
          return {id: "o:exp:" + x.id, group: "objekte", title: String(x.titel), sub: titleOf("experimente") + (st ? " · " + st : ""), icon: "experimente",
            terms: x.hypothese ? [String(x.hypothese)] : [], run: function(){ go("experimente"); }};
        });
      }).catch(function(){ return []; }));
    }
    /* O7 (24.11.2026): Inhalte finden – Supplements und Medikamente nach Name, Übungen aus dem Trainingsplan. Nur lesen, nichts ändern */
    if(BL.store && allowed("supplements")){
      jobs.push(Promise.resolve().then(function(){ return BL.store("sp_"); }).then(function(db){ return db ? db.collection("items").get() : null; }).then(function(q){
        return (q && q.docs ? q.docs : []).map(function(d){ var x = d.data() || {}; return x.name ? {id: "o:sp:" + d.id, group: "objekte", title: String(x.name), sub: titleOf("supplements") + (x.aktiv === false ? " · " + T("such.inaktiv") : ""), icon: "supplements",
          terms: [x.kategorie, x.wirkstoff, x.marke].filter(Boolean).map(String), run: function(){ go("supplements"); }} : null; }).filter(Boolean);
      }).catch(function(){ return []; }));
    }
    if(BL.store && allowed("training")){
      jobs.push(Promise.resolve().then(function(){ return BL.store(""); }).then(function(db){ return db ? db.doc("config/plan").get() : null; }).then(function(d){
        var p = d && d.exists ? d.data() : null, cat = p && p.catalog ? p.catalog : {};
        return Object.keys(cat).map(function(n){ return {id: "o:ex:" + n, group: "objekte", title: n, sub: titleOf("training") + (cat[n] && cat[n].grp ? " · " + cat[n].grp : ""), icon: "training", terms: [], run: function(){ go("training"); }}; });
      }).catch(function(){ return []; }));
    }
    return Promise.all(jobs).then(function(r){ return [].concat.apply([], r); });
  }
  function index(){
    var base = buildSync().map(prep);
    return buildAsync().then(function(extra){ return base.concat(extra.map(prep)); }, function(){ return base; });
  }

  /* ---------- Zuletzt benutzt (nur Kennungen) ---------- */
  function recent(){ try{ var v = JSON.parse(localStorage.getItem(LS_KEY)); return Array.isArray(v) ? v.filter(function(x){ return typeof x === "string"; }).slice(0, MAXRECENT) : []; }catch(e){ return []; } }
  function remember(id){
    try{ var l = recent().filter(function(x){ return x !== id; }); l.unshift(id); localStorage.setItem(LS_KEY, JSON.stringify(l.slice(0, MAXRECENT))); }catch(e){}
  }

  /* ---------- Overlay ---------- */
  var CSS = "#bl-search{position:fixed;inset:0;z-index:2000000000;display:flex;align-items:flex-start;justify-content:center;background:rgba(6,9,14,.72);padding:max(12px,env(safe-area-inset-top)) 12px 12px;overflow:hidden}" +
    "#bl-search .bls-box{width:100%;max-width:600px;max-height:100%;display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto minmax(0,1fr);gap:10px 8px;background:var(--surface,#1A222D);color:var(--ink,#F3F4F6);border:1.5px solid var(--line,#2A3441);border-radius:18px;padding:14px;box-shadow:0 14px 40px rgba(0,0,0,.5)}" +
    "#bl-search h2{grid-column:1;grid-row:1;margin:0;align-self:center;font:700 1.15rem/1.2 var(--f-ui,system-ui,sans-serif);letter-spacing:-.02em}" +
    "#bl-search .bls-x{grid-column:2;grid-row:1;min-width:44px;min-height:44px;padding:0 12px;border:0;border-radius:12px;background:transparent;color:var(--accent-t,#60A5FA);font:600 .95rem var(--f-ui,system-ui,sans-serif);cursor:pointer}" +
    "#bl-search .bls-in{grid-column:1/3;grid-row:2;box-sizing:border-box;width:100%;min-height:48px;padding:0 14px;border:1.5px solid var(--line2,#374151);border-radius:14px;background:var(--wash,#111827);color:var(--ink,#F3F4F6);font:500 1rem var(--f-ui,system-ui,sans-serif)}" +
    "#bl-search .bls-in:focus{border-color:var(--accent,#3B82F6);box-shadow:0 0 0 3px var(--accent-l,rgba(59,130,246,.18));outline:none}" +
    "#bl-search .bls-res{grid-column:1/3;grid-row:3;overflow:auto;overscroll-behavior:contain;display:grid;gap:4px;align-content:start;min-height:0}" +
    "#bl-search .bls-lb{display:grid;gap:4px;align-content:start}" +
    "#bl-search .bls-grp{display:grid;gap:4px}" +
    "#bl-search .bls-g{margin:10px 4px 2px;font:500 .72rem/1.2 var(--f-mono,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--g1,#9CA3AF)}" +
    "#bl-search .bls-rows{display:grid;gap:0;border:1.5px solid var(--line,#2A3441);border-radius:14px;overflow:hidden}" +
    "#bl-search .bls-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;min-height:56px;width:100%;padding:8px 12px;border:0;border-top:1px solid var(--line,#2A3441);background:transparent;color:inherit;text-align:left;font:inherit;cursor:pointer}" +
    "#bl-search .bls-rows>.bls-row:first-child{border-top:0}" +
    "#bl-search .bls-row[aria-selected=true],#bl-search .bls-row:focus-visible{background:var(--accent-l,rgba(59,130,246,.18));outline:3px solid var(--accent-t,#60A5FA);outline-offset:-3px}" +
    "#bl-search .bls-ic{width:24px;height:24px;display:grid;place-items:center;color:var(--accent-t,#60A5FA)}#bl-search .bls-ic svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}" +
    "#bl-search .bls-t{display:grid;gap:2px;min-width:0}#bl-search .bls-t b{font-weight:600;overflow-wrap:anywhere}" +
    "#bl-search .bls-t small{color:var(--g1,#9CA3AF);font-size:.85rem;overflow-wrap:anywhere}" +
    "#bl-search .bls-ch{width:10px;height:10px;border-top:2px solid var(--g1,#9CA3AF);border-right:2px solid var(--g1,#9CA3AF);transform:rotate(45deg)}" +
    "#bl-search .bls-hint{margin:10px 4px;color:var(--g1,#9CA3AF);font-size:.9rem;line-height:1.45}" +
    "#bl-search .bls-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}" +
    "@media (max-width:360px){#bl-search{padding-inline:8px}#bl-search .bls-box{padding:12px}#bl-search .bls-row{gap:10px;padding-inline:10px}}" +
    "@media (prefers-reduced-motion:no-preference){#bl-search{animation:bls-fade .15s ease both}@keyframes bls-fade{from{opacity:0}to{opacity:1}}}";
  var S = {open: false, el: null, entries: [], flat: [], active: -1, opener: null, timer: null, seq: 0, inerted: []};
  var SHELL = ["app", "dock", "minibar"];

  function ensureStyle(){
    if(!doc || doc.getElementById("bl-search-style")) return;
    var st = doc.createElement("style"); st.id = "bl-search-style"; st.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(st);
  }
  function icon(name){ try{ return BL.ui && BL.ui.icon ? BL.ui.icon(name) : ""; }catch(e){ return ""; } }
  function setInert(on){
    if(on){
      S.inerted = [];
      SHELL.forEach(function(id){ var n = doc.getElementById(id); if(!n) return; if(!n.inert){ try{ n.inert = true; }catch(e){} n.setAttribute("aria-hidden", "true"); S.inerted.push(n); } });
      doc.body.style.overflow = "hidden";
    }else{
      /* Nur zurücksetzen, was die Suche selbst gesetzt hat – und nie unter einer aktiven App-Sperre: Die Sperre (36-lock.js) setzt inert/aria-hidden
         auf denselben Knoten und hebt sie beim Entsperren selbst auf. Das Ereignis „lock“ schließt die Suche erst nach inertShell(true). */
      var locked = false; try{ locked = !!(BL.lock && BL.lock.isLocked && BL.lock.isLocked()); }catch(e){}
      if(!locked) S.inerted.forEach(function(n){ try{ n.inert = false; }catch(e){} n.removeAttribute("aria-hidden"); });
      S.inerted = []; doc.body.style.overflow = "";
    }
  }
  function coachAn(){ try{ return !BL.bereiche || BL.bereiche.an("coach"); }catch(e){ return true; } }
  function render(){
    var el = S.el; if(!el) return;
    var q = el.querySelector(".bls-in").value, res = el.querySelector(".bls-res"), live = el.querySelector(".bls-live");
    var groups = [], hint = "", n = 0;
    if(norm(q)) groups = query(q, S.entries);
    else{
      var byId = {}; S.entries.forEach(function(e){ byId[e.id] = e; });
      var rec = recent().map(function(id){ return byId[id]; }).filter(Boolean);
      if(rec.length) groups = [{group: "zuletzt", items: rec}];
      hint = T("such.hint");
    }
    var coachTitle = norm(q) ? T("such.coach.frage", {q: q.trim()}) : T("such.coach.leer");
    /* Paket A (A-1): „Frag den Coach“ nur, wenn der Coach an ist */
    if(coachAn()) groups.push({group: "coach", items: [{id: "c", group: "coach", title: coachTitle, sub: T("such.coach.sub"), icon: "coach", run: function(){ go("coach", norm(q) ? {prompt: q.trim()} : undefined); }}]});
    S.flat = []; var html = "";
    groups.forEach(function(g, gi){
      var gid = "bls-g" + gi;
      html += '<div class="bls-grp" role="group" aria-labelledby="' + gid + '"><div class="bls-g" id="' + gid + '">' + esc(T("such.grp." + g.group)) + '</div><div class="bls-rows" role="presentation">';
      g.items.forEach(function(e){
        var i = S.flat.length; S.flat.push(e);
        html += '<button type="button" class="bls-row" role="option" tabindex="-1" id="bls-o' + i + '" data-i="' + i + '" aria-selected="false"><span class="bls-ic" aria-hidden="true">' + icon(e.icon || "mehr") + '</span><span class="bls-t"><b></b>' +
          '<small></small></span><i class="bls-ch" aria-hidden="true"></i></button>';
      });
      html += "</div></div>";
      if(g.group !== "coach" && g.group !== "zuletzt") n += g.items.length;
    });
    /* Hinweise stehen außerhalb der Listbox (darin nur Gruppen und Optionen) */
    var pre = "", post = "";
    if(hint) post = '<p class="bls-hint">' + esc(hint) + "</p>";
    else if(!n) pre = '<p class="bls-hint">' + esc(T("such.keine")) + "</p>";
    res.innerHTML = pre + '<div class="bls-lb" id="bls-lb" role="listbox" aria-label="' + esc(T("such.titel")) + '">' + html + "</div>" + post;
    S.flat.forEach(function(e, i){   /* Text nie als HTML: Treffer und Anfrage per textContent */
      var b = res.querySelector("#bls-o" + i); b.querySelector("b").textContent = e.title;
      var sm = b.querySelector("small"); if(e.sub) sm.textContent = e.sub; else sm.parentNode.removeChild(sm);
    });
    S.active = -1;
    try{ var fi = el.querySelector(".bls-in"); if(fi) fi.removeAttribute("aria-activedescendant"); }catch(e){}   /* NP-2: der markierte Treffer existiert nach dem Neuzeichnen nicht mehr */
    if(live) live.textContent = norm(q) ? T("such.treffer", {n: String(n)}) : "";
  }
  function setActive(i){
    var el = S.el; if(!el) return;
    var inp = el.querySelector(".bls-in");
    S.flat.forEach(function(_, k){ var b = el.querySelector("#bls-o" + k); if(b) b.setAttribute("aria-selected", k === i ? "true" : "false"); });
    S.active = i;
    if(i >= 0){ inp.setAttribute("aria-activedescendant", "bls-o" + i); var b = el.querySelector("#bls-o" + i); if(b && b.scrollIntoView) try{ b.scrollIntoView({block: "nearest"}); }catch(e){} }
    else inp.removeAttribute("aria-activedescendant");
  }
  function runIndex(i){ var e = S.flat[i]; if(e) run(e); }
  function run(e){
    if(!e) return;
    if(e.id && e.id !== "c") remember(e.id);
    close(true);
    try{ e.run(); }catch(x){ console.warn("Suche: Treffer", x); }
    setTimeout(focusScreen, 250);
  }
  /* Nach einem Treffer liegt der Fokus sonst auf body: auf den Titel des neuen Bildschirms setzen – nur wenn nichts anderes (Blatt, Eingabefeld des Coachs) den Fokus schon hat */
  function focusScreen(){
    if(!doc || S.open) return;
    var a = doc.activeElement; if(a && a !== doc.body && a !== doc.documentElement) return;
    var h = doc.getElementById("brand"); if(!h) return;
    if(!h.hasAttribute("tabindex")) h.setAttribute("tabindex", "-1");
    h.style.outline = "none";
    try{ h.focus({preventScroll: true}); }catch(x){}
  }
  function onKey(ev){
    if(!S.open) return;
    var el = S.el, inp = el.querySelector(".bls-in"), t = ev.target;
    if(ev.key === "Escape"){ ev.preventDefault(); ev.stopPropagation(); close(); return; }
    if(ev.key === "Tab"){
      var f = [].slice.call(el.querySelectorAll(".bls-in,.bls-row,.bls-x")), first = f[0], last = f[f.length - 1];
      if(ev.shiftKey && t === first){ ev.preventDefault(); last.focus(); }
      else if(!ev.shiftKey && t === last){ ev.preventDefault(); first.focus(); }
      return;
    }
    if(t === inp || (t && t.classList && t.classList.contains("bls-row"))){
      if(ev.key === "ArrowDown"){ ev.preventDefault(); if(S.flat.length) setActive(Math.min(S.flat.length - 1, S.active + 1)); if(t !== inp) focusRow(S.active); return; }
      if(ev.key === "ArrowUp"){ ev.preventDefault(); if(S.flat.length) setActive(S.active <= 0 ? (t === inp ? -1 : 0) : S.active - 1); if(t !== inp){ if(S.active >= 0) focusRow(S.active); else inp.focus(); } return; }
      if(ev.key === "Enter" && t === inp){ ev.preventDefault(); runIndex(S.active >= 0 ? S.active : (S.flat.length ? 0 : -1)); return; }
    }
  }
  function focusRow(i){ var b = S.el && S.el.querySelector("#bls-o" + i); if(b) b.focus(); }
  function open(q){
    /* Aufruf mit Text (open("schlaf")) oder Optionen (open({q, opener}) aus App-Bar und Mehr, Paket A1/A4) */
    var o = (q && typeof q === "object") ? q : {q: q}; q = o.q;
    if(!doc || S.open) { if(S.open && q != null){ var i0 = S.el.querySelector(".bls-in"); i0.value = String(q); render(); } return; }
    try{ if(BL.lock && BL.lock.isLocked && BL.lock.isLocked()) return; }catch(e){}
    ensureStyle();
    S.opener = o.opener || (doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : doc.getElementById("ab-suche"));
    var el = doc.createElement("div"); el.id = "bl-search"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "bl-search-t");
    el.innerHTML = '<div class="bls-box"><h2 id="bl-search-t"></h2>' +
      '<input class="bls-in" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" role="combobox" aria-expanded="true" aria-controls="bls-lb" aria-autocomplete="list">' +
      '<div class="bls-res" id="bls-res"></div><button type="button" class="bls-x"></button><div class="bls-sr bls-live" aria-live="polite"></div></div>';
    el.querySelector("h2").textContent = T("such.titel");
    var inp = el.querySelector(".bls-in"), x = el.querySelector(".bls-x");
    /* Platzhalter kurz (passt bei 320 px), der lange Satz steht im aria-label */
    inp.placeholder = T("such.platzhalter"); inp.setAttribute("aria-label", T("such.label"));
    x.textContent = T("such.abbrechen");
    el.addEventListener("click", function(ev){
      if(ev.target === el){ close(); return; }
      var b = ev.target.closest && ev.target.closest(".bls-row"); if(b){ runIndex(+b.getAttribute("data-i")); return; }
      if(ev.target.closest && ev.target.closest(".bls-x")) close();
    });
    el.addEventListener("keydown", onKey);
    inp.addEventListener("input", function(){
      if(S.timer) clearTimeout(S.timer);
      S.timer = setTimeout(function(){ S.timer = null; render(); }, 80);
    });
    doc.body.appendChild(el);
    S.el = el; S.open = true; S.entries = []; S.flat = []; S.active = -1;
    setInert(true);
    inp.value = q == null ? "" : String(q);
    var seq = ++S.seq;
    S.entries = buildSync().map(prep);
    render();
    index().then(function(all){ if(S.open && S.seq === seq){ S.entries = all; render(); } });
    try{ inp.focus(); }catch(e){}
    try{ BL.emit("search:open", {}); }catch(e){}
  }
  function close(silent){
    if(!S.open) return;
    if(S.timer){ clearTimeout(S.timer); S.timer = null; }
    var el = S.el; S.open = false; S.el = null;
    if(el && el.parentNode) el.parentNode.removeChild(el);
    setInert(false);
    var op = S.opener; S.opener = null;
    if(!silent && op && op.isConnected){ try{ op.focus(); }catch(e){} }
    try{ BL.emit("search:close", {}); }catch(e){}
  }

  BL.search = {version: 1, addSource: function(fn){ if(typeof fn === "function") SOURCES.push(fn); }, open: open, close: function(){ close(); }, isOpen: function(){ return S.open; }, index: index, query: query, run: run, norm: norm, fold: fold,
    _fixedPlus: FIXED_PLUS, _areaTokens: AREA_TOKENS};

  if(doc){
    /* Tastenkürzel „/“ am Rechner, nur ohne fokussiertes Eingabefeld */
    doc.addEventListener("keydown", function(ev){
      if(ev.key !== "/" || ev.ctrlKey || ev.metaKey || ev.altKey || S.open) return;
      var t = (ev.composedPath && ev.composedPath()[0]) || ev.target;
      var tag = t && t.tagName ? String(t.tagName).toLowerCase() : "";
      if(tag === "input" || tag === "textarea" || tag === "select" || (t && t.isContentEditable)) return;
      ev.preventDefault(); open();
    });
  }
  if(BL.on){
    BL.on("back", function(ev){ if(S.open && ev && !ev.handled){ close(); ev.handled = true; } });
    BL.on("lock", function(st){ if(st && st.locked) close(true); });
  }
})();
