/* ===================================================================
   BL.premium – Feature-Flags und Entitlements (PLAN.md 7.5, Besitzer WP-E)
   Alle Funktionen sind aktuell kostenlos (tier "free"). Wird ein Feature auf "premium" gesetzt, sperrt gate() es für Nutzer ohne aktives Pro.
   Entitlement = Doc config/entitlements {pro, bis, quelle:"none"|"manual"|"play"}; die Abrechnung (Google Play Billing) wird später an
   setEntitlements() angebunden. Der Backup-Import ignoriert config/entitlements (WP-A), damit ein Export kein Pro verschenkt.
   Schnittstelle:
     FEATURES                    {id:{label, tier, beschreibung}}  (veränderlich, z. B. für Tests/Remote-Konfiguration)
     state()                     -> {pro, bis, quelle, abgelaufen}   synchron (Cache aus localStorage, wird beim ersten Aufruf aus dem Store aufgefrischt)
     has(id)                     -> boolean
     gate(id, fn)                -> true, wenn fn ausgeführt wurde; sonst zeigt es das Premium-Sheet und gibt false zurück
     lockHtml(id)                -> HTML-Karte mit Stempel „Premium“ (für gesperrte Bereiche in Modulen)
     setEntitlements({pro,bis,quelle}) -> Promise<{ok, persisted}>
     setTiers(map)               Stufen zur Laufzeit ändern, z. B. {coach:"premium"}
     onChange(fn)                -> Abmelde-Funktion; fn(state)
     load()                      -> Promise<state>   liest config/entitlements neu (z. B. nach Import)
   =================================================================== */
BL.premium = (function(){
  var CACHE_KEY = "bl.premium";
  var FEATURES = {
    coach:        {label:"KI-Coach",                       tier:"free", beschreibung:"Chat mit dem Coach: Fragen zu Training, Schlaf, Blutwerten und Ernährung, mit Zugriff auf deine lokalen Daten nach Einwilligung."},
    coach_import: {label:"Import über den Coach",          tier:"free", beschreibung:"Blutbefunde, Etiketten, Kassenbons und Trainingspläne als PDF oder Foto einlesen und nach Vorschau übernehmen."},
    health_sync:  {label:"Health-Connect-Abruf",           tier:"free", beschreibung:"Schlaf, Puls, Gewicht und weitere Werte automatisch aus Health Connect übernehmen."},
    bioage:       {label:"Biologisches Alter",             tier:"free", beschreibung:"Altersuhren und Auswertungen aus Blutwerten."},
    exercise_vis: {label:"Übungsabläufe",                  tier:"free", beschreibung:"Animierter Bewegungsablauf und Körperkarte für jede Übung."},
    photos_eval:  {label:"Foto-Auswertung",                tier:"free", beschreibung:"Fortschrittsfotos mit der KI vergleichen und einordnen."},
    export:       {label:"Vollständiger Export",           tier:"free", beschreibung:"Alle Daten als Sicherung teilen und später wieder importieren."},
    aniva_link:   {label:"Bluttest-Empfehlung",            tier:"free", beschreibung:"Direkter Zugang zum nächsten Bluttest über den Empfehlungslink."},
    plan_generator:      {label:"Plan-Assistent",          tier:"free", beschreibung:"Trainingsplan aus wenigen Fragen: Tage, Erfahrung, Zeit, Ziele, Ausstattung und Einschränkungen."},
    plan_ki_verfeinern:  {label:"Plan mit KI verfeinern",  tier:"free", beschreibung:"Den erzeugten Plan vom Coach überarbeiten lassen; Änderungen kommen als Vorschlag mit Bestätigung."},
    plan_varianten_plus: {label:"Zusätzliche Varianten",   tier:"free", beschreibung:"Mehr Austausch-Übungen je Slot und eine dritte Rotationsvariante."}
  };
  var QUELLEN = ["none","manual","play"];
  var st = null, loaded = false, loading = null, subs = [], sheetEl = null, lastFocus = null;

  function norm(o){
    o = (o && typeof o === "object") ? o : {};
    var q = QUELLEN.indexOf(o.quelle) >= 0 ? o.quelle : "none";
    var bis = null;
    if(o.bis != null && o.bis !== ""){ var t = typeof o.bis === "number" ? o.bis : Date.parse(o.bis); if(!isNaN(t)) bis = typeof o.bis === "number" ? new Date(o.bis).toISOString() : String(o.bis); }
    return {pro:o.pro === true, bis:bis, quelle:q};
  }
  function readCache(){ var c = LS.getJSON(CACHE_KEY, null); return norm(c); }
  function expired(s){ if(!s.bis) return false; var t = Date.parse(s.bis); if(isNaN(t)) return false; /* reines Datum: bis Tagesende gültig */ if(/^\d{4}-\d\d-\d\d$/.test(s.bis)) t += 864e5; return t <= Date.now(); }
  function view(s){ var ab = s.pro && expired(s); return {pro:s.pro && !ab, bis:s.bis, quelle:s.quelle, abgelaufen:ab}; }
  function same(a, b){ return a.pro === b.pro && a.bis === b.bis && a.quelle === b.quelle; }
  function notify(){ var v = view(st); subs.slice().forEach(function(f){ try{ f(v); }catch(e){ console.error(e); } }); try{ BL.emit("premium", v); }catch(e){} }

  async function load(){
    if(loading) return loading;
    loading = (async function(){
      var next = st || readCache();
      try{
        var s = await BL.store();
        if(s){
          var d = await s.doc("config/entitlements").get();
          next = d.exists ? norm(d.data()) : {pro:false, bis:null, quelle:"none"};
          LS.setJSON(CACHE_KEY, next);
        }
      }catch(e){ /* Store (noch) nicht verfügbar: Cache gilt */ }
      var changed = !st || !same(st, next);
      st = next; loaded = true; loading = null;
      if(changed) notify();
      return view(st);
    })();
    return loading;
  }
  function ensure(){ if(!st) st = readCache(); if(!loaded && !loading) load(); }

  function state(){ ensure(); return view(st); }
  function has(id){
    var f = FEATURES[id]; if(!f) return false;     /* unbekannte Features sind gesperrt, damit ein Tippfehler nie versehentlich freischaltet */
    if(f.tier !== "premium") return true;
    return state().pro === true;
  }

  /* ---------- Sheet (Light DOM, eigene Stile; wird von jedem Modul aus geöffnet) ---------- */
  var CSS = '.blp-bg{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:flex-end;justify-content:center;background:rgba(5,8,12,.62);padding:0 0 env(safe-area-inset-bottom,0)}'+
    '.blp-sheet{box-sizing:border-box;width:100%;max-width:560px;max-height:88vh;overflow:auto;background:var(--surface,#1A222D);color:var(--ink,#F3F4F6);border:1.5px solid var(--line,#2B3644);border-bottom:0;border-radius:20px 20px 0 0;padding:22px 20px 24px;box-shadow:var(--sh,0 10px 30px rgba(0,0,0,.45));font:500 15px/1.5 var(--f-ui,system-ui,sans-serif)}'+
    '.blp-sheet h3{margin:6px 0 6px;font:700 1.35rem/1.2 var(--f-ui,system-ui,sans-serif);letter-spacing:-.02em}'+
    '.blp-eyebrow{font:500 .72rem/1 var(--f-mono,ui-monospace,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--g1,#9CA3AF)}'+
    '.blp-stamp{display:inline-block;transform:rotate(-4deg);border:2px solid var(--amber,#FBBF24);color:var(--amber,#FBBF24);border-radius:8px;padding:2px 10px;font:700 .78rem/1.5 var(--f-mono,ui-monospace,monospace);letter-spacing:.1em;text-transform:uppercase}'+
    '.blp-sheet p{margin:8px 0;color:var(--ink2,#D1D5DB)}.blp-row{display:flex;gap:10px;margin-top:16px;flex-wrap:wrap}'+
    '.blp-btn{flex:1 1 140px;min-height:44px;border-radius:12px;border:1.5px solid var(--line2,#374151);background:transparent;color:var(--ink,#F3F4F6);font:600 15px var(--f-ui,system-ui,sans-serif);cursor:pointer}'+
    '.blp-btn.p{background:var(--accent,#3B82F6);border-color:var(--accent,#3B82F6);color:var(--accent-ink,#0B1220)}'+
    '.blp-btn:focus-visible{outline:3px solid var(--hi,rgba(96,165,250,.5));outline-offset:2px}';
  function ensureCss(){ if(document.getElementById("bl-premium-css")) return; var s = document.createElement("style"); s.id = "bl-premium-css"; s.textContent = CSS; (document.head || document.documentElement).appendChild(s); }
  function esc(x){ return String(x == null ? "" : x).replace(/[&<>"]/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }); }
  function closeSheet(){
    if(!sheetEl) return; document.removeEventListener("keydown", onKey, true);
    if(sheetEl.parentNode) sheetEl.parentNode.removeChild(sheetEl); sheetEl = null;
    try{ if(lastFocus && lastFocus.focus) lastFocus.focus(); }catch(e){} lastFocus = null;
  }
  function onKey(e){ if(e.key === "Escape"){ e.stopPropagation(); closeSheet(); } }
  function showSheet(id){
    ensureCss(); closeSheet();
    var f = FEATURES[id] || {label:String(id), beschreibung:""};
    lastFocus = document.activeElement;
    var el = document.createElement("div"); el.className = "blp-bg"; el.setAttribute("data-premium-sheet", id);
    el.innerHTML = '<div class="blp-sheet" role="dialog" aria-modal="true" aria-label="Premium: '+esc(BL.t(f.label))+'">'+
      '<div class="blp-eyebrow">Baseline · Premium</div><h3>'+esc(BL.t(f.label))+'</h3><span class="blp-stamp">Premium</span>'+
      '<p>'+esc(BL.t(f.beschreibung))+'</p>'+
      '<p>'+esc(BL.t("Diese Funktion gehört zu Baseline Premium. Der Kauf ist in dieser Version noch nicht freigeschaltet; deine übrigen Daten und Funktionen bleiben unverändert nutzbar."))+'</p>'+
      '<div class="blp-row"><button type="button" class="blp-btn" data-blp="close">'+esc(BL.t("Schließen"))+'</button><button type="button" class="blp-btn p" data-blp="settings">'+esc(BL.t("Zu den Einstellungen"))+'</button></div></div>';
    el.addEventListener("click", function(e){
      var b = e.target.closest ? e.target.closest("[data-blp]") : null;
      if(e.target === el || (b && b.getAttribute("data-blp") === "close")){ closeSheet(); return; }
      if(b && b.getAttribute("data-blp") === "settings"){ closeSheet(); try{ BL.nav.go("einstellungen"); }catch(x){} }
    });
    document.body.appendChild(el); sheetEl = el; document.addEventListener("keydown", onKey, true);
    var first = el.querySelector("button"); if(first) first.focus();
  }

  function gate(id, fn){
    if(has(id)){ if(typeof fn === "function") fn(); return true; }
    showSheet(id); return false;
  }
  function lockHtml(id){
    var f = FEATURES[id] || {label:String(id), beschreibung:""};
    return '<div class="card blp-lock" data-premium-lock="'+esc(id)+'"><span class="stamp">Premium</span><h3 class="section-h">'+esc(BL.t(f.label))+'</h3><p class="note">'+esc(BL.t(f.beschreibung))+' '+esc(BL.t("Diese Funktion gehört zu Baseline Premium und ist in dieser Version noch nicht freigeschaltet."))+'</p></div>';
  }

  async function setEntitlements(o){
    var next = norm(o), persisted = false;
    try{
      var s = await BL.store();
      if(s){ await s.doc("config/entitlements").set({pro:next.pro, bis:next.bis, quelle:next.quelle, t:Date.now()}); persisted = true; }
    }catch(e){ console.warn("Entitlements nicht gespeichert:", e); }
    LS.setJSON(CACHE_KEY, next);
    var changed = !st || !same(st, next); st = next; loaded = true;
    if(changed) notify();
    return {ok:true, persisted:persisted};
  }
  function setTiers(map){ Object.keys(map || {}).forEach(function(k){ if(FEATURES[k] && (map[k] === "free" || map[k] === "premium")) FEATURES[k].tier = map[k]; }); }
  function onChange(fn){ subs.push(fn); return function(){ subs = subs.filter(function(f){ return f !== fn; }); }; }
  /* Nach einem Import (Plan 6.2) den Store neu lesen: ein Export darf Pro weder verschenken noch entziehen */
  BL.on("data:imported", function(){ loaded = false; load(); });

  return {FEATURES:FEATURES, state:state, has:has, gate:gate, lockHtml:lockHtml, setEntitlements:setEntitlements, setTiers:setTiers, onChange:onChange, load:load};
})();
