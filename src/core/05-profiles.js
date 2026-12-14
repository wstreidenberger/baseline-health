/* ===================================================================
   BL.profiles – mehrere Profile auf einem Gerät (PLAN-STUFE2 F7). Besitzer: C1.
   - Registry (geräteweit) in localStorage["bl.profiles"] = [{id, name, erstellt, farbe}], immer mit dem Hauptprofil "main" an erster Stelle;
     aktives Profil in localStorage["bl.profile.active"]. Beides steht in LS_GLOBAL (00-head.js) und bekommt keinen Präfix.
   - Jedes Nebenprofil hat eine eigene IndexedDB "baseline__p_<id>" (das Hauptprofil bleibt "baseline", unverändert) und den localStorage-Präfix "p<id>:".
   - Wechsel = Seite neu laden (kein Modul muss das Profil kennen). Gesundheitsdaten-Abruf, Auto-Sync und Billing gibt es nur im Hauptprofil
     (BL.profiles.isMain(); 70-health.js prüft das), API-Schlüssel und Sperre gelten geräteweit.
   - Artifact: Profile gibt es nicht (available() = false, active() ist immer das Hauptprofil).
   API: available() list() active() isMain() create({name}) rename(id,name) remove(id) switchTo(id) dbName() slug() fileTag()
   Ereignis: "profil:wechsel" ({id}) kurz vor dem Neuladen.
   Slot-Zeile "profil:rows" („Profile · 2 · aktiv: …“) wird nach dem Start des Kerns registriert (BL.ui entsteht erst in 62-ui.js).
   =================================================================== */
(function(){
  var KEY_REG = "bl.profiles", KEY_ACT = "bl.profile.active";
  var NAME_MAX = 40, MAX_PROFILES = 8;
  var COLORS = ["#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#14B8A6", "#EC4899", "#64748B"];

  function t(k, p, de){
    var s = k;
    try{ if(BL.t) s = BL.t(k, p); }catch(e){}
    if(s && s !== k) return s;
    s = String(de == null ? k : de);
    if(p) Object.keys(p).forEach(function(x){ s = s.split("{" + x + "}").join(String(p[x])); });
    return s;
  }
  function rawGet(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
  function rawSet(k, v){ try{ localStorage.setItem(k, v); return true; }catch(e){ return false; } }
  function rawDel(k){ try{ localStorage.removeItem(k); }catch(e){} }
  function rand(n){
    var a = "abcdefghijklmnopqrstuvwxyz0123456789", o = "";
    try{ var u = new Uint8Array(n); crypto.getRandomValues(u); for(var i = 0; i < n; i++) o += a.charAt(u[i] % 36); return o; }
    catch(e){ for(var j = 0; j < n; j++) o += a.charAt(Math.floor(Math.random() * 36)); return o; }
  }
  function artifact(){ return BL.target === "artifact" || (BL.storeBackend && BL.storeBackend() === "artifact"); }

  /** Registry lesen und bereinigen (Hauptprofil immer vorhanden und zuerst) */
  function readReg(){
    var arr = [];
    try{ var p = JSON.parse(rawGet(KEY_REG) || "[]"); if(Array.isArray(p)) arr = p; }catch(e){}
    var out = [], seen = {};
    arr.forEach(function(x){
      if(!x || typeof x.id !== "string" || seen[x.id]) return;
      if(x.id !== "main" && !/^[a-z0-9]{3,12}$/.test(x.id)) return;
      seen[x.id] = 1;
      out.push({id: x.id, name: typeof x.name === "string" ? x.name : "", erstellt: +x.erstellt || 0, farbe: typeof x.farbe === "string" ? x.farbe : COLORS[0]});
    });
    if(!seen.main) out.unshift({id: "main", name: "", erstellt: 0, farbe: COLORS[0]});
    else out.sort(function(a, b){ return (a.id === "main" ? 0 : 1) - (b.id === "main" ? 0 : 1); });
    return out;
  }
  function writeReg(list){ return rawSet(KEY_REG, JSON.stringify(list)); }

  /** Anzeigename: Hauptprofil ohne eigenen Namen -> Name aus den Einstellungen (Profil), sonst „Hauptprofil“ */
  function display(p){
    if(p.name) return p.name;
    if(p.id === "main"){
      try{ var n = (BL.config && BL.config.get().profile.name) || ""; if(n.trim()) return n.trim(); }catch(e){}
      return t("prof.main", null, "Hauptprofil");
    }
    return t("prof.unnamed", null, "Profil");
  }
  function pub(p){ return {id: p.id, name: display(p), eigenerName: p.name, erstellt: p.erstellt, farbe: p.farbe, hauptprofil: p.id === "main"}; }

  /** URL- und dateinamentauglicher Teil des Namens (Kleinbuchstaben, a-z0-9 und Bindestrich) */
  function slugOf(name){
    var s = String(name || "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
    try{ s = s.normalize("NFD").replace(/[̀-ͯ]/g, ""); }catch(e){}
    return s.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  }
  function slugFor(p){ return p.id === "main" ? "" : (slugOf(p.name) || p.id); }

  function validName(name, list, selfId){
    name = String(name == null ? "" : name).replace(/\s+/g, " ").trim();
    if(!name) return {fehler: t("prof.err.leer", null, "Der Name darf nicht leer sein.")};
    if(name.length > NAME_MAX) return {fehler: t("prof.err.lang", {n: NAME_MAX}, "Höchstens {n} Zeichen.")};
    var s = slugOf(name) || "x", low = name.toLowerCase();
    var clash = (list || readReg()).filter(function(p){
      if(p.id === selfId) return false;
      return display(p).toLowerCase() === low || (p.id !== "main" && slugFor(p) === s);
    })[0];
    if(clash) return {fehler: t("prof.err.doppelt", null, "Dieser Name ist schon vergeben (oder zu ähnlich).")};
    return {name: name};
  }

  function dbNameFor(id){ return id === "main" ? "baseline" : "baseline__p_" + id; }

  /** IndexedDB eines Profils löschen. Offene Verbindungen schließen sich bei versionchange selbst (11-store-local.js); nach 4 s geben wir auf. */
  function deleteDb(name){
    return new Promise(function(res){
      if(typeof indexedDB === "undefined" || !indexedDB){ res(false); return; }
      var done = false, to = setTimeout(function(){ if(!done){ done = true; res(false); } }, 4000);
      function fin(ok){ if(done) return; done = true; clearTimeout(to); res(ok); }
      try{
        var r = indexedDB.deleteDatabase(name);
        r.onsuccess = function(){ fin(true); };
        r.onerror = function(){ fin(false); };
        r.onblocked = function(){ /* wartet auf das Schließen anderer Verbindungen; onsuccess folgt */ };
      }catch(e){ fin(false); }
    });
  }
  function dropLsKeys(id){
    var pre = "p" + id + ":", del = [];
    try{ for(var i = 0; i < localStorage.length; i++){ var k = localStorage.key(i); if(k && k.indexOf(pre) === 0) del.push(k); } }catch(e){}
    del.forEach(rawDel);
    return del.length;
  }
  async function dropBackups(slug){
    if(!slug) return 0;
    try{
      if(!(BL.files && BL.files.isNative && BL.files.isNative())) return 0;
      var rx = new RegExp("^auto-" + slug.replace(/[^a-z0-9-]/g, "") + "-\\d{4}-\\d{2}-\\d{2}"), n = 0;
      var l = await BL.files.listDir("backups", "Data");
      for(var i = 0; i < l.length; i++) if(rx.test(l[i].name)){ if(await BL.files.removeFile("backups/" + l[i].name, "Data")) n++; }
      return n;
    }catch(e){ return 0; }
  }

  var P = BL.profiles = {
    /** Gibt es Profile in diesem Build? (Artifact: nein) */
    available: function(){ return !artifact(); },
    list: function(){ return readReg().map(pub); },
    /** aktives Profil {id, name, anzeige, hauptprofil, farbe}; bei Artifact oder unbekannter Id das Hauptprofil.
        name ist die Beschriftung für den Profil-Knopf der App-Leiste (60-nav.js nimmt den ersten Buchstaben): bleibt leer, wenn es nur das Hauptprofil gibt und es
        weder einen eigenen Namen noch einen Namen in den Einstellungen hat (dann zeigt der Knopf das Symbol statt „H“ für „Hauptprofil“). anzeige ist immer ein Text. */
    active: function(){
      var id = BL.profileId, l = readReg(), p = l.filter(function(x){ return x.id === id; })[0] || l[0], r = pub(p);
      r.anzeige = r.name;
      if(p.id === "main" && !p.name && l.length === 1){
        var cn = ""; try{ cn = (BL.config && BL.config.get().profile.name) || ""; }catch(e){}
        if(!String(cn).trim()) r.name = "";
      }
      return r;
    },
    isMain: function(){ return BL.profileId === "main"; },
    /** Neues Profil anlegen (wechselt nicht). -> {ok, profil?, fehler?} */
    create: function(o){
      if(!P.available()) return {ok: false, fehler: t("prof.nur_app", null, "Profile gibt es nur in der installierten App.")};
      var l = readReg();
      if(l.length >= MAX_PROFILES) return {ok: false, fehler: t("prof.err.max", {n: MAX_PROFILES}, "Höchstens {n} Profile.")};
      var v = validName(o && o.name, l, null);
      if(v.fehler) return {ok: false, fehler: v.fehler};
      var id; do{ id = rand(6); }while(l.some(function(x){ return x.id === id; }));
      var p = {id: id, name: v.name, erstellt: Date.now(), farbe: COLORS[l.length % COLORS.length]};
      l.push(p);
      if(!writeReg(l)) return {ok: false, fehler: t("prof.err.speichern", null, "Speichern nicht möglich.")};
      BL.emit("profil:liste");
      return {ok: true, profil: pub(p)};
    },
    rename: function(id, name){
      var l = readReg(), p = l.filter(function(x){ return x.id === id; })[0];
      if(!p) return {ok: false, fehler: t("prof.err.unbekannt", null, "Profil nicht gefunden.")};
      var v = validName(name, l, id);
      if(v.fehler) return {ok: false, fehler: v.fehler};
      p.name = v.name; writeReg(l);
      BL.emit("profil:liste"); BL.emit("profil:wechsel", {id: BL.profileId, umbenannt: id});
      return {ok: true, profil: pub(p)};
    },
    /** Profil und alle seine Daten löschen (IndexedDB, localStorage-Schlüssel, Auto-Backups). Das Hauptprofil und das aktive Profil sind geschützt. */
    remove: async function(id){
      if(id === "main") return {ok: false, fehler: t("prof.err.main", null, "Das Hauptprofil lässt sich nicht löschen.")};
      var l = readReg(), p = l.filter(function(x){ return x.id === id; })[0];
      if(!p) return {ok: false, fehler: t("prof.err.unbekannt", null, "Profil nicht gefunden.")};
      if(id === BL.profileId) return {ok: false, fehler: t("prof.err.aktiv", null, "Wechsle zuerst zu einem anderen Profil.")};
      var slug = slugFor(p);
      writeReg(l.filter(function(x){ return x.id !== id; }));
      var dbOk = await deleteDb(dbNameFor(id));
      var keys = dropLsKeys(id), bk = await dropBackups(slug);
      BL.emit("profil:liste");
      return {ok: true, datenbank: dbOk, schluessel: keys, sicherungen: bk};
    },
    /** Zu einem Profil wechseln: aktiv setzen, Ereignis, Seite neu laden. -> false, wenn es das Profil nicht gibt */
    switchTo: function(id){
      if(!P.available()) return false;
      var l = readReg();
      if(!l.some(function(x){ return x.id === id; })) return false;
      if(id === BL.profileId) return true;
      writeReg(l);
      rawSet(KEY_ACT, id);
      BL.emit("profil:wechsel", {id: id});
      try{ location.reload(); }catch(e){}
      return true;
    },
    /** IndexedDB-Name des aktiven Profils */
    dbName: function(){ return artifact() ? "baseline" : dbNameFor(BL.profileId); },
    /** Dateiname-Teil des aktiven Profils: leer im Hauptprofil (alte Namen bleiben), sonst Slug des Namens. Beispiel: ["baseline-export", slug(), datum].filter(Boolean).join("-") */
    slug: function(){ var l = readReg(), p = l.filter(function(x){ return x.id === BL.profileId; })[0]; return p ? slugFor(p) : ""; },
    fileTag: function(){ return P.slug(); },
    _slugOf: slugOf
  };

  /* ---------- Zeile in „Profil & Mehr“ (Slot profil:rows) und Sheet zum Verwalten ---------- */
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); }
  function initial(name){ var ch = Array.from(String(name || "").trim())[0]; return ch ? ch.toLocaleUpperCase() : "?"; }

  function sheetHtml(msg){
    var av = P.available(), l = P.list(), act = BL.profileId, h = "";
    if(!av) return '<p class="sheet-note">' + esc(t("prof.nur_app", null, "Profile gibt es nur in der installierten App.")) + '</p>';
    if(msg) h += '<p class="sheet-note prof-msg" role="alert">' + esc(msg) + '</p>';
    h += '<div class="rows prof-list" role="list">';
    l.forEach(function(p){
      var isAct = p.id === act;
      h += '<div class="prof-item" role="listitem" data-pid="' + esc(p.id) + '">' +
        '<button type="button" class="row prof-sw" data-act="switch" data-pid="' + esc(p.id) + '"' + (isAct ? ' aria-current="true"' : "") + '>' +
          '<span class="row-ic prof-av" style="background:' + esc(p.farbe) + ';color:#fff" aria-hidden="true">' + esc(initial(p.name)) + '</span>' +
          '<span class="row-t"><b>' + esc(p.name) + '</b><small>' + esc(isAct ? t("prof.aktiv", null, "Aktiv") : p.hauptprofil ? t("prof.main_sub", null, "Hauptprofil, mit Gesundheitsdaten-Abruf") : t("prof.wechseln", null, "Tippen zum Wechseln")) + '</small></span>' +
        '</button>' +
        '<span class="prof-acts">' +
          '<button type="button" class="btn ghost sm" data-act="rename" data-pid="' + esc(p.id) + '">' + esc(t("prof.umbenennen", null, "Umbenennen")) + '</button>' +
          (p.hauptprofil ? "" : '<button type="button" class="btn danger sm" data-act="delete" data-pid="' + esc(p.id) + '"' + (isAct ? " disabled" : "") + '>' + esc(t("prof.loeschen", null, "Löschen")) + '</button>') +
        '</span></div>';
    });
    h += '</div>';
    h += '<div class="field prof-new"><label for="profNewName">' + esc(t("prof.neu_label", null, "Neues Profil")) + '</label>' +
      '<input id="profNewName" class="input" type="text" maxlength="' + NAME_MAX + '" autocomplete="off" placeholder="' + esc(t("prof.neu_ph", null, "Name, z. B. Anna")) + '"></div>' +
      '<button type="button" class="btn primary wide" data-act="create">' + esc(t("prof.anlegen", null, "Profil anlegen und wechseln")) + '</button>';
    h += '<p class="sheet-note">' + esc(t("prof.hinweis", null, "Jedes Profil hat eigene Daten auf diesem Gerät. Der Abruf von Gesundheitsdaten (Health Connect) und die Cloud-Anbindung gibt es nur im Hauptprofil. API-Schlüssel und App-Sperre gelten für alle Profile.")) + '</p>';
    return h;
  }
  function openSheet(root, msg, keep){
    if(!root || !BL.ui || !BL.ui.sheet) return null;
    var h = BL.ui.sheet(root, {title: t("prof.titel", null, "Profile"), html: sheetHtml(msg), cls: "prof-sheet", bind: function(body, handle){
      function repaint(m){ body.innerHTML = sheetHtml(m); var f = body.querySelector(".prof-msg"); if(f) try{ f.focus(); }catch(e){} }
      body.addEventListener("click", async function(ev){
        var b = ev.target.closest && ev.target.closest("[data-act]"); if(!b) return;
        var a = b.getAttribute("data-act"), id = b.getAttribute("data-pid");
        if(a === "switch"){ if(id !== BL.profileId){ handle.close(); P.switchTo(id); } }
        else if(a === "create"){
          var inp = body.querySelector("#profNewName"), r = P.create({name: inp ? inp.value : ""});
          if(!r.ok){ repaint(r.fehler); return; }
          handle.close(); P.switchTo(r.profil.id);
        }
        else if(a === "rename"){
          var item = b.closest(".prof-item"), p = P.list().filter(function(x){ return x.id === id; })[0]; if(!p || !item) return;
          item.innerHTML = '<div class="field"><label for="profRen">' + esc(t("prof.neuer_name", null, "Neuer Name")) + '</label><input id="profRen" class="input" type="text" maxlength="' + NAME_MAX + '" value="' + esc(p.eigenerName || p.name) + '" autocomplete="off"></div>' +
            '<span class="prof-acts"><button type="button" class="btn primary sm" data-act="rensave" data-pid="' + esc(id) + '">' + esc(t("prof.speichern", null, "Speichern")) + '</button><button type="button" class="btn ghost sm" data-act="rencancel">' + esc(t("prof.abbrechen", null, "Abbrechen")) + '</button></span>';
          var ri = item.querySelector("#profRen"); if(ri){ ri.focus(); ri.select(); }
        }
        else if(a === "rensave"){
          var rin = body.querySelector("#profRen"), rr = P.rename(id, rin ? rin.value : "");
          repaint(rr.ok ? "" : rr.fehler);
        }
        else if(a === "rencancel"){ repaint(""); }
        else if(a === "delete"){
          if(b.classList.contains("arm")){
            b.disabled = true;
            var dr = await P.remove(id);
            repaint(dr.ok ? "" : dr.fehler);
          } else {
            b.classList.add("arm"); b.textContent = t("prof.wirklich", null, "Wirklich löschen?");
            setTimeout(function(){ if(b.isConnected){ b.classList.remove("arm"); b.textContent = t("prof.loeschen", null, "Löschen"); } }, 4000);
          }
        }
      });
      body.addEventListener("keydown", function(ev){
        if(ev.key === "Enter" && ev.target && ev.target.id === "profNewName"){ ev.preventDefault(); var c = body.querySelector('[data-act="create"]'); if(c) c.click(); }
      });
    }});
    return h;
  }
  P.openSheet = openSheet;

  function registerRow(){
    if(!BL.ui || !BL.ui.ext || P._rowDone) return;
    P._rowDone = true;
    BL.ui.ext.add("profil:rows", {
      id: "profile", order: 80, icon: "profil",
      label: function(){ return t("prof.zeile", null, "Profile"); },
      sub: function(){
        if(!P.available()) return t("prof.nur_app", null, "Profile gibt es nur in der installierten App.");
        var n = P.list().length;
        return t("prof.zeile_sub", {n: n, name: P.active().anzeige}, "{n} · aktiv: {name}");
      },
      onTap: function(root){
        if(!P.available()){ if(BL.ui.toast) BL.ui.toast(t("prof.nur_app", null, "Profile gibt es nur in der installierten App.")); return; }
        openSheet(root);
      }
    });
  }
  /* BL.ui entsteht erst in 62-ui.js (nach dieser Datei): die Registrierung läuft, sobald der Kern fertig geladen ist */
  Promise.resolve().then(registerRow);
  BL.on("profil:liste", function(){ if(BL.ui && BL.ui.ext) BL.emit("ext:profil:rows", null); });
})();
