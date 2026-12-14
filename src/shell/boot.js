/* ===================================================================
   Start der App (läuft als letztes Skript; BL und window.Cap sind da)
   Besitzer: WP-A.
   0. App-Sperre (core/36-lock.js): BL.lock.gate() läuft vor allem anderen; solange gesperrt, zeichnet BL.boot() keinen einzigen Inhalt
   1. Erststart erkennen (BL.firstRun), bei Erststart den Plan „Founders Training“ anlegen (BL.founders.seed), dann BL.boot() der Hülle, bei Erststart die Einrichtung öffnen (Rückfall: Import-Screen, solange das Modul ob fehlt)
   2. nativ: Statusleiste dunkel, Splash ausblenden, Zurück-Taste, Vordergrund/Hintergrund melden
   3. täglich Auto-Backup (nur in der App)
   Ereignisse: BL.emit("app:ready"), "app:resume", "app:pause", "back" (Objekt {handled}: Sheets und Module können die Zurück-Taste übernehmen; sonst BL.nav.back())
   =================================================================== */
(function(){
  "use strict";
  var C = window.Cap || {}, nat = !!C.isNative;
  function quiet(fn){ try{ var r = fn(); if(r && typeof r.catch === "function") r.catch(function(){}); }catch(e){} }

  function setupNative(){
    if(!nat) return;
    if(C.StatusBar){
      if(BL.theme) BL.theme.apply();   /* Statusleiste passend zum Thema (Stil und Grundfarbe) */
      else{
        quiet(function(){ return C.StatusBar.setStyle({style: C.Style.Dark}); });
        if(C.platform === "android") quiet(function(){ return C.StatusBar.setBackgroundColor({color: "#0B0C14"}); });
      }
    }
    if(C.App){
      quiet(function(){
        return C.App.addListener("backButton", function(){
          /* Zurück-Taste: Sheet schließen (Ereignis "back", core/62-ui.js und Module) -> Einstellungs-Unterseite -> eine Ebene zurück (BL.nav.back) -> Heute -> App beenden */
          var ev = {handled: false};
          BL.emit("back", ev);
          if(ev.handled) return;
          if(BL.nav && BL.nav.back && BL.nav.back()) return;
          quiet(function(){ return C.App.exitApp(); });
        });
      });
      quiet(function(){
        return C.App.addListener("appStateChange", function(s){
          BL.emit(s && s.isActive ? "app:resume" : "app:pause");
          if(s && s.isActive) setTimeout(function(){ quiet(function(){ return BL.backup.autoBackup(); }); }, 5000);
        });
      });
    }
  }

  async function start(){
    /* Sperre zuerst: das Overlay steht, bevor irgendein Modul startet (Splash vorher ausblenden, sonst bliebe er bis zum Entsperren stehen) */
    try{
      if(BL.lock){
        if(BL.lock.willLock() && nat && C.SplashScreen) quiet(function(){ return C.SplashScreen.hide({fadeOutDuration: 0}); });
        await BL.lock.gate();
      }
    }catch(e){ console.error("Sperre", e); }
    var first = false;
    try{
      first = await Promise.race([BL.backup.isFirstRun(), new Promise(function(r){ setTimeout(function(){ r(false); }, 2500); })]);
    }catch(e){}
    BL.firstRun = !!first;
    /* Erststart: Founders Training als Plan vorinstallieren (core/44-founders.js), bevor die Module ihn lesen; nur ohne Plan und ohne Einheiten */
    if(BL.firstRun && BL.founders){
      try{ await Promise.race([BL.founders.seed(), new Promise(function(r){ setTimeout(function(){ r(false); }, 2500); })]); }catch(e){}
    }
    BL.boot();
    if(BL.firstRun){
      /* Erststart: Einrichtung (Modul ob, core/94-onboarding.js). Rückfall auf den Import-Screen, solange das Modul fehlt:
         ohne tpl-ob legt BL.boot() keinen Shadow-Root für host-ob an (BL.nav.root("ob") ist leer) – so bleibt der Erststart benutzbar. */
      var hasOb = false;
      try{ hasOb = !!(BL.nav.root && BL.nav.root("ob")); }catch(e){}
      BL.nav.go(hasOb ? "einrichtung" : "import");
    }
    setupNative();
    if(nat && C.SplashScreen) quiet(function(){ return C.SplashScreen.hide({fadeOutDuration: 200}); });
    BL.emit("app:ready");
    if(nat) setTimeout(function(){ quiet(function(){ return BL.backup.autoBackup(); }); }, 12000);
  }
  start();
})();
