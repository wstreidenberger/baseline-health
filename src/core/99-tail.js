/* ===================================================================
   Abschluss der Kernschicht (läuft nach allen anderen core-Dateien, noch innerhalb der IIFE)
   Besitzer: WP-A (PLAN.md 8).
   - BL.errors: die letzten Fehlermeldungen der Seite (nur im Arbeitsspeicher, nichts wird gesendet), für die Diagnose in den Einstellungen
   - BL.ready: Promise, das mit dem Ereignis "app:ready" (nach dem Start der Hülle) erfüllt wird
   - Hinweis, wenn der Datenspeicher nur im Arbeitsspeicher liegt (Ereignis "store:volatile")
   =================================================================== */
(function(){
  "use strict";
  var MAX = 50;
  BL.errors = [];
  function remember(kind, msg){
    try{
      BL.errors.push({t: new Date().toISOString(), kind: kind, msg: String(msg || "").slice(0, 400)});
      if(BL.errors.length > MAX) BL.errors.shift();
    }catch(e){}
  }
  window.addEventListener("error", function(ev){ remember("error", (ev && ev.message) || "Fehler"); });
  window.addEventListener("unhandledrejection", function(ev){ var r = ev && ev.reason; remember("promise", (r && (r.message || r.code)) || r); });

  BL.ready = new Promise(function(resolve){ var off = BL.on("app:ready", function(){ off(); resolve(true); }); });

  try{
    BL.storeAdmin.ready().then(function(kind){
      if(kind === "memory"){ BL.storeVolatile = true; BL.emit("store:volatile"); }   /* "indexeddb" (App) und "artifact" (Datenbank des Artifacts) sind dauerhaft */
    }).catch(function(){});
  }catch(e){}
})();
