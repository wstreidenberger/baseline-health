/* ===================================================================
   Einrichtung (Onboarding), Kern. Besitzer: Paket P0 (docs/ONBOARDING-PLAN.md D.4 bis D.8, G.1 bis G.3).

   BL.onboarding   Zustand der Einrichtung in config/onboarding (kein neuer Collection-Name, "config" ist Rauschen für die Erststart-Erkennung)
     STEPS                          ["health","profil","fokus","training","ernaehrung","extras"] (feste Reihenfolge, sechs zählen für den Fortschritt)
     normalize(raw) -> Doc          kaputte oder leere Dokumente ergeben ein gültiges Doc (offen, alle Schritte offen)
     load() -> Promise<Doc>         normalisiert; fehlt das Dokument, kommt das Standard-Doc zurück (exists() sagt, ob es das Dokument gibt)
     exists() -> Promise<boolean>
     save(patch) -> Promise<Doc>    mischt status, quelle, gestartet, letzterSchritt und schritte (je Schritt gemischt), schreibt, Ereignis "onboarding"
     setStep(key, status, extra?) -> Promise<Doc>   status offen | erledigt | uebersprungen | nv; extra (z. B. felder, supplements, blut) wird in den Schritt gemischt
     derive({quelle?}) -> Promise<{health, profil, fokus, training, ernaehrung, extras}>   je "erledigt" | "offen" | "nv", rein lesend (schreibt nichts)
     start({quelle}) -> Promise<Doc>   legt das Dokument an (überschreibt ein vorhandenes), übernimmt derive(); ist alles erledigt, steht status "fertig"
     progress(doc, derived?) -> {done, total: 6, next}   erledigt, uebersprungen und nv zählen als erledigt (Prinzip 4); next = erster offener Schritt oder null
     effective(doc, derived) -> Doc    Kopie, in der abgeleitete Ergebnisse offene Schritte ersetzen
     active() -> boolean            status offen/pausiert UND aktuelle Ansicht ist einrichtung (oder training/ernaehrungsprofil, geöffnet mit opts.onb)
     pending() -> boolean           Dokument vorhanden und status nicht "fertig" (für die Heute-Zeile "Baseline-Check fortsetzen")
     pause() / resume() -> Promise<Doc>
     banner.render() -> Promise / banner.dismiss()   Light-DOM-Element #onb-banner (shell/index.html)
   Ereignis "onboarding" (Nutzlast: das geschriebene Doc) nach jedem Schreiben. Hört auf: app:ready, view, lang, i18n:ready, data:imported, profil:wechsel, firstrun:done,
   plan, ernaehrungsprofil (die letzten beiden und data:imported übernehmen abgeleitete Erledigungen ins Dokument).
   Bestandsnutzer: beim ersten app:ready ohne config/onboarding und ohne Erststart läuft start({quelle:"update"}) (ändert kein anderes Dokument).
   Registriert die Bereiche einrichtung (Pane ob) und ernaehrungsprofil (Pane nq) und den Eintrag "Einrichtung" in profil:rows.
   =================================================================== */
(function(){
  "use strict";
  var O = BL.onboarding = {};
  var STEPS = ["health", "profil", "fokus", "training", "ernaehrung", "extras"];
  var STATUS = ["offen", "erledigt", "uebersprungen", "nv"];
  var DOC = "config/onboarding", LS_PRIV = "bl.onb.privacyOk", SS_OFF = "bl.onb.bannerAus";
  var FELDER = ["geburtsdatum", "geschlecht", "groesse", "puls"];
  O.STEPS = STEPS.slice();

  function T(k, p, fb){ try{ if(BL.t){ var x = BL.t(k, p); if(x && x !== k) return x; } }catch(e){} return fb ? fb.replace(/\{(\w+)\}/g, function(m, n){ return p && p[n] != null ? p[n] : m; }) : k; }
  function nowIso(){ return new Date().toISOString(); }
  function isNum(x){ return typeof x === "number" && isFinite(x); }
  async function db(){ try{ return await BL.store(); }catch(e){ return null; } }

  /* ---------- Zustand ---------- */
  var S = {doc: null, exists: false, prog: null, p: null, view: null, onbView: false, gen: 0, timer: null, syncing: null};

  function newStep(k){
    var s = {status: "offen", t: null};
    if(k === "profil") s.felder = {geburtsdatum: false, geschlecht: false, groesse: false, puls: false};
    if(k === "extras"){ s.supplements = null; s.blut = null; }
    return s;
  }
  function normStep(k, raw){
    var s = newStep(k), r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    if(STATUS.indexOf(r.status) >= 0) s.status = r.status;
    if(typeof r.t === "string" && r.t) s.t = r.t;
    if(k === "profil" && r.felder && typeof r.felder === "object") FELDER.forEach(function(f){ s.felder[f] = r.felder[f] === true; });
    if(k === "extras"){
      if(r.supplements === "ja" || r.supplements === "nein") s.supplements = r.supplements;
      if(r.blut === "ja" || r.blut === "nein") s.blut = r.blut;
    }
    return s;
  }
  function normalize(raw){
    var r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    var n = {v: 1, status: "offen", quelle: "erststart", gestartet: "", aktualisiert: "", schritte: {}, letzterSchritt: null};
    if(r.status === "offen" || r.status === "pausiert" || r.status === "fertig") n.status = r.status;
    if(r.quelle === "erststart" || r.quelle === "import" || r.quelle === "update") n.quelle = r.quelle;
    if(typeof r.gestartet === "string") n.gestartet = r.gestartet;
    if(typeof r.aktualisiert === "string") n.aktualisiert = r.aktualisiert;
    var sr = r.schritte && typeof r.schritte === "object" ? r.schritte : {};
    STEPS.forEach(function(k){ n.schritte[k] = normStep(k, sr[k]); });
    if(STEPS.indexOf(r.letzterSchritt) >= 0) n.letzterSchritt = r.letzterSchritt;
    return n;
  }
  O.normalize = normalize;

  async function readDoc(d){
    var raw = null, ex = false;
    if(d){ try{ var x = await d.doc(DOC).get(); if(x && x.exists){ ex = true; raw = x.data(); } }catch(e){} }
    return {exists: ex, doc: normalize(raw)};
  }
  O.load = async function(){
    var r = await readDoc(await db());
    S.doc = r.doc; S.exists = r.exists;
    return r.doc;
  };
  O.exists = async function(){ await O.load(); return S.exists; };

  async function write(n){
    var d = await db(); if(!d) throw new Error(T("onb.err.speichern", {grund: T("bc.err.speicher", null, "Die Datenbank ist nicht verfügbar.")}, "Speichern fehlgeschlagen: {grund}"));
    n = normalize(n); n.aktualisiert = nowIso(); if(!n.gestartet) n.gestartet = n.aktualisiert;
    try{ await d.doc(DOC).set(n); }
    catch(e){ throw new Error(T("onb.err.speichern", {grund: String((e && e.message) || e)}, "Speichern fehlgeschlagen: {grund}")); }
    S.doc = n; S.exists = true;
    try{ BL.emit("onboarding", n); }catch(e){}
    return n;
  }
  O.save = async function(patch){
    patch = patch && typeof patch === "object" ? patch : {};
    var cur = await O.load(), n = normalize(cur);
    ["status", "quelle", "gestartet", "letzterSchritt"].forEach(function(k){ if(patch[k] !== undefined) n[k] = patch[k]; });
    if(patch.schritte && typeof patch.schritte === "object") STEPS.forEach(function(k){
      if(patch.schritte[k] && typeof patch.schritte[k] === "object") n.schritte[k] = Object.assign({}, n.schritte[k], patch.schritte[k]);
    });
    return write(n);
  };
  O.setStep = async function(key, status, extra){
    if(STEPS.indexOf(key) < 0) throw new Error("Schritt unbekannt: " + key);
    if(STATUS.indexOf(status) < 0) throw new Error("Status unbekannt: " + status);
    var cur = await O.load(), n = normalize(cur), s = Object.assign({}, n.schritte[key]);
    if(extra && typeof extra === "object"){
      if(key === "profil" && extra.felder) s.felder = Object.assign({}, s.felder, extra.felder);
      Object.keys(extra).forEach(function(f){ if(f !== "felder" && f !== "status" && f !== "t") s[f] = extra[f]; });
    }
    s.status = status; s.t = nowIso();
    n.schritte[key] = s; n.letzterSchritt = key;
    return write(n);
  };
  O.pause = function(){ return O.save({status: "pausiert"}); };
  O.resume = function(){ return O.save({status: "offen"}); };

  /* ---------- Fortschritt ---------- */
  /* Paket A (A-2): Schritte ausgeblendeter Bereiche gelten als "nv". Das wird hier abgeleitet, nie gespeichert (sync() schreibt dafür nichts);
     schaltet jemand den Bereich später ein, sind die Schritte wieder offen. Je Schritt die Bereiche, von denen mindestens einer an sein muss. */
  var BER_SCHRITT = {health: ["health"], ernaehrung: ["health"], extras: ["health"], training: ["training"], profil: ["training", "health"]};
  function bereichAus(k){
    var b = BER_SCHRITT[k];
    if(!b || !BL.bereiche) return false;
    try{ return !b.some(function(x){ return BL.bereiche.an(x); }); }catch(e){ return false; }
  }
  O.bereichAus = bereichAus;
  function effective(doc, dv){
    var n = normalize(doc);
    if(dv) STEPS.forEach(function(k){
      var st = n.schritte[k];
      if(st.status === "offen" && (dv[k] === "erledigt" || dv[k] === "nv")) st.status = dv[k];
    });
    STEPS.forEach(function(k){ var st = n.schritte[k]; if(st.status === "offen" && bereichAus(k)) st.status = "nv"; });
    return n;
  }
  O.effective = effective;
  O.progress = function(doc, dv){
    var n = effective(doc, dv), done = 0, next = null;
    STEPS.forEach(function(k){ if(n.schritte[k].status === "offen"){ if(!next) next = k; } else done++; });
    return {done: done, total: STEPS.length, next: next};
  };

  /* ---------- Ableitung: was fehlt (D.5), rein lesend ---------- */
  function hasDocs(snap, fn){
    var docs = snap && snap.docs ? snap.docs : [];
    for(var i = 0; i < docs.length; i++){ var x = docs[i]; if(x && x.exists !== false){ var v = x.data(); if(fn(v || {})) return true; } }
    return false;
  }
  async function count(name){ try{ return await BL.storeAdmin.count(name); }catch(e){ return 0; } }
  async function docExists(d, path){ try{ return !!(await d.doc(path).get()).exists; }catch(e){ return false; } }
  function withTimeout(p, ms, dflt){ return Promise.race([p, new Promise(function(r){ setTimeout(function(){ r(dflt); }, ms); })]); }

  async function deriveHealth(d){
    try{ if(BL.profiles && BL.profiles.isMain && !BL.profiles.isMain()) return "nv"; }catch(e){}
    try{ if(hasDocs(await d.collection("hc_tage").get(), function(v){ return v.quelle !== "manuell"; })) return "erledigt"; }catch(e){}
    if(!BL.health) return "nv";
    try{
      var av = await withTimeout(BL.health.available(), 3000, null);
      if(av && !av.ok && av.platform === "web") return "nv";      /* Web ohne Plugin und ohne ext (Artifact): keine Gesundheitsdaten */
      var st = await withTimeout(BL.health.status(), 3000, null);
      if(st && st.verbunden) return "erledigt";
    }catch(e){}
    return "offen";
  }
  function deriveProfil(){
    var c = {}; try{ c = BL.config.get(); }catch(e){}
    var p = c.profile || {}, z = c.pz || {};
    var f = {geburtsdatum: !!p.geburtsdatum, geschlecht: !!p.geschlecht, groesse: isNum(p.groesse_cm) && p.groesse_cm > 0, puls: isNum(z.ruhepuls)};
    return {ok: FELDER.every(function(k){ return f[k]; }), felder: f};
  }
  async function ownPlan(d){
    try{ var p = await d.doc("config/plan").get(); if(!p.exists) return false; var m = (p.data() || {}).meta; return !(m && m.vorlage === "founders"); }catch(e){ return docExists(d, "config/plan"); }
  }
  O.derive = async function(o){
    o = o || {};
    var d = await db(), out = {health: "offen", profil: "offen", fokus: "offen", training: "offen", ernaehrung: "offen", extras: "offen"};
    if(!d) return out;
    var cur = await readDoc(d), quelle = o.quelle || (cur.exists ? cur.doc.quelle : null);
    out.health = await deriveHealth(d);
    out.profil = deriveProfil().ok ? "erledigt" : "offen";
    /* fokus: der Nutzer hat entschieden (Schritt gesetzt), das Layout verändert (preset ungleich "alles") oder bringt per Import bzw. als
       Bestandsnutzer (Update) eine eigene, schon genutzte Konfiguration mit – dann öffnet der Banner direkt den nächsten echten Schritt */
    var fs = cur.doc.schritte.fokus.status, preset = "alles"; try{ preset = BL.config.get().preset || "alles"; }catch(e){}
    /* Paket A (A-1): Der Schritt "fokus" ist die Karte "Was willst du nutzen?"; er gilt auch als erledigt, sobald Bereiche ausgeblendet sind */
    var berGesetzt = false; try{ berGesetzt = !!(BL.bereiche && !BL.bereiche.alleAn()); }catch(e){}
    if(fs === "erledigt" || fs === "uebersprungen" || preset !== "alles" || berGesetzt || quelle === "import" || quelle === "update") out.fokus = "erledigt";
    /* 2.30.0: der vorinstallierte Plan „Founders Training“ (core/44-founders.js) zählt nicht als eingerichtet – die Karte Training bietet weiter den Plan-Assistenten an */
    var tr = (await ownPlan(d)) || (await count("sessions")) > 0;
    if(!tr && BL.baselinecheck && BL.baselinecheck.derive){ try{ var bd = await BL.baselinecheck.derive(d); tr = !!(bd && bd.training); }catch(e){} }
    if(tr) out.training = "erledigt";
    if(await docExists(d, "config/ernaehrungsprofil")) out.ernaehrung = "erledigt";
    if((await count("sp_items")) > 0 || (await count("werte")) > 0) out.extras = "erledigt";
    return out;
  };

  /* ---------- Start ---------- */
  O.start = async function(o){
    o = o || {};
    var quelle = o.quelle === "import" || o.quelle === "update" ? o.quelle : "erststart";
    var dv = await O.derive({quelle: quelle}), t = nowIso(), n = normalize(null);
    n.quelle = quelle; n.gestartet = t;
    STEPS.forEach(function(k){ if(dv[k] === "erledigt" || dv[k] === "nv"){ n.schritte[k].status = dv[k]; n.schritte[k].t = t; } });
    n.schritte.profil.felder = deriveProfil().felder;
    var p = O.progress(n);
    n.status = p.done >= p.total ? "fertig" : "offen";
    /* Bestandsnutzer sehen den Datenschutz-Bildschirm nicht (er ist für Neuinstallationen gedacht), der Merker wird still gesetzt */
    if(quelle === "update" && !BL.LS.get(LS_PRIV)) BL.LS.set(LS_PRIV, t);
    return write(n);
  };

  /* abgeleitete Erledigungen ins Dokument übernehmen (nur offen -> erledigt/nv; schreibt nie, solange es das Dokument nicht gibt) */
  function sync(){
    if(S.syncing) return S.syncing;
    S.syncing = (async function(){
      try{
        var cur = await O.load(); if(!S.exists || cur.status === "fertig") return;
        var dv = await O.derive(), t = nowIso(), ch = false;
        STEPS.forEach(function(k){
          var st = cur.schritte[k];
          if(st.status === "offen" && (dv[k] === "erledigt" || dv[k] === "nv")){ st.status = dv[k]; st.t = t; ch = true; }
        });
        var pf = deriveProfil().felder;
        FELDER.forEach(function(f){ if(cur.schritte.profil.felder[f] !== pf[f]){ cur.schritte.profil.felder[f] = pf[f]; ch = true; } });
        if(ch) await write(cur);
      }catch(e){ console.error("Einrichtung:", e); }
      finally{ S.syncing = null; }
    })();
    return S.syncing;
  }

  /* Kurzstand für die kombinierte Zeile „Baseline-Check & Einrichtung“ in Mehr (89-ext-longevity.js); null, solange die Einrichtung nicht begonnen ist */
  O.summary = function(){ var p = S.p; return S.exists && p ? {done: p.done, total: p.total, fertig: !!(S.doc && S.doc.status === "fertig") || p.done >= p.total} : null; };
  O.pending = function(){ return !!(S.exists && S.doc && S.doc.status !== "fertig"); };
  O.active = function(){
    if(!S.exists || !S.doc || (S.doc.status !== "offen" && S.doc.status !== "pausiert")) return false;
    var cur = null; try{ cur = BL.nav.current(); }catch(e){}
    return cur === "einrichtung" || ((cur === "training" || cur === "ernaehrungsprofil") && S.onbView);
  };

  /* ---------- Banner (D.4) ---------- */
  function $(id){ return document.getElementById(id); }
  function dismissed(){ try{ return !!sessionStorage.getItem(SS_OFF); }catch(e){ return false; } }
  var B = O.banner = {};
  B.dismiss = function(){
    try{ sessionStorage.setItem(SS_OFF, "1"); }catch(e){}
    var el = $("onb-banner"); if(el) el.hidden = true;
  };
  function hideNow(){ var el = $("onb-banner"); if(el && !el.hidden) el.hidden = true; }
  B.render = async function(){
    var el = $("onb-banner"); if(!el) return;
    var gen = ++S.gen, cur = null; try{ cur = BL.nav.current(); }catch(e){}
    /* ohne Datenzugriff entscheidbar: Erststart, Einrichtung/Import selbst, für die Sitzung geschlossen */
    if(BL.firstRun || cur === "einrichtung" || cur === "import" || dismissed()){ hideNow(); await refreshProg(gen); return; }
    var show = false, prog = null;
    try{
      var doc = await O.load();
      if(S.exists && (doc.status === "offen" || doc.status === "pausiert")){
        prog = O.progress(doc, await O.derive());
        show = prog.done < prog.total;
      }
    }catch(e){ show = false; }
    if(gen !== S.gen) return;
    if(!show){ hideNow(); await refreshProg(gen); return; }
    var t = $("onb-t"), w = $("onb-w"), x = $("onb-x"), go = $("onb-go");
    if(t) t.textContent = T("onb.banner.text", {done: prog.done, total: prog.total}, "Einrichtung {done}/{total}");
    if(w) w.textContent = T("onb.banner.weiter", null, "Weiter");
    if(x) x.setAttribute("aria-label", T("onb.banner.schliessen", null, "Für jetzt ausblenden"));
    if(go) go.setAttribute("aria-label", (t ? t.textContent : "") + ", " + T("onb.banner.weiter", null, "Weiter"));
    if(el.hidden) el.hidden = false;
    setProg(prog);
  };
  /* Zeilen in Profil und Heute neu zeichnen, wenn sich der Stand geändert hat */
  function setProg(p){
    S.p = p;
    var key = p ? p.done + "/" + p.total + "/" + (S.doc && S.doc.status) + "/" + S.exists : "-";
    if(key === S.prog) return;
    S.prog = key;
    try{ BL.emit("ext:profil:rows", null); BL.emit("ext:heute:rows", null); }catch(e){}
  }
  async function refreshProg(gen){
    try{
      /* abgeschlossen: nichts ableiten (derive liest u. a. ganz hc_tage und sp_items, im Artifact bei jedem Ansichtswechsel über das Netz) */
      var doc = await O.load(), p = !S.exists ? null : doc.status === "fertig" ? {done: STEPS.length, total: STEPS.length, next: null} : O.progress(doc, await O.derive());
      if(gen === S.gen) setProg(p);
    }catch(e){}
  }
  function later(){ clearTimeout(S.timer); S.timer = setTimeout(function(){ B.render().catch(function(e){ console.error("Einrichtung:", e); }); }, 60); }

  document.addEventListener("click", function(e){
    var t = e.target; if(!t || !t.closest) return;
    if(t.closest("#onb-x")){ B.dismiss(); return; }
    if(t.closest("#onb-go")){ BL.nav.go("einrichtung"); }
  });

  /* ---------- Ereignisse ---------- */
  BL.on("view", function(tok, opts){
    if(tok === "einrichtung") S.onbView = true;
    else if(opts && opts.onb) S.onbView = true;
    else if(!((tok === "training" || tok === "ernaehrungsprofil") && S.view === tok && S.onbView)) S.onbView = false;
    S.view = tok;
    hideIfNeeded(tok);
    later();
  });
  function hideIfNeeded(tok){ if(tok === "einrichtung" || tok === "import") hideNow(); }
  ["lang", "i18n:ready", "data:imported", "profil:wechsel", "firstrun:done", "onboarding"].forEach(function(ev){ BL.on(ev, later); });
  ["plan", "ernaehrungsprofil", "data:imported"].forEach(function(ev){ BL.on(ev, function(){ sync(); }); });
  BL.on("app:ready", function(){
    (async function(){
      try{
        if(!BL.firstRun && (await BL.store()) && !(await O.exists())) await O.start({quelle: "update"});   /* ohne Datenbank (Artifact ohne db) nichts anlegen */   /* Bestandsnutzer (D.6); legt nur config/onboarding an */
      }catch(e){ console.error("Einrichtung:", e); }
      later();
    })();
  });

  /* ---------- Registrierung der Bereiche und Einstiege ---------- */
  var AREAS = [["ob", "einrichtung", "onb.nav", "Einrichtung"], ["nq", "ernaehrungsprofil", "nq.nav", "Ernährungsprofil"]];
  function regAreas(translated){
    AREAS.forEach(function(a){ try{ BL.nav.register({pane: a[0], token: a[1], tab: "profil", title: translated ? T(a[2], null, a[3]) : a[3]}); }catch(e){ console.error("Bereich " + a[1] + ":", e); } });
  }
  regAreas(false);
  if(BL.i18n && BL.i18n.whenReady) BL.i18n.whenReady(function(){ regAreas(true); });

  /* 1.9: Solange der Bereich Baseline-Check registriert ist, zeigt Mehr eine gemeinsame Zeile (89-ext-longevity.js) */
  BL.ui.ext.add("profil:rows", {id: "einrichtung", order: 62, icon: "check", when: function(){ return !BL.nav.tokens().some(function(t){ return t.token === "baselinecheck" && t.allowed; }); }   /* Paket A: ein ausgeblendeter Baseline-Check (ohne Gesundheit) lässt die Zeile stehen */, label: function(){ return T("onb.nav", null, "Einrichtung"); },
    sub: function(){
      if(!S.exists || !S.doc || !S.p) return T("onb.row.offen", null, "noch nicht begonnen");
      var p = S.p;
      return S.doc.status === "fertig" || p.done >= p.total ? T("onb.row.fertig", null, "abgeschlossen") : T("onb.row.sub", {done: p.done, total: p.total}, "{done} von {total}");
    }, goto: "einrichtung"});
})();
