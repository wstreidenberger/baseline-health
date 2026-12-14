/* ===================================================================
   BL.theme – Thema der App: "dark" (Vorgabe), "light" (Vorschau bis D4) oder "system" (Design 2.0, Stufe D1).
   Die Wahl steht in config/ui.theme (Wahrheit, Validierung in 20-config.js) und als synchroner Zwischenspeicher in localStorage["bl.theme"]
   (geräteweit, LS_GLOBAL in 00-head.js; der Start kennt sie so vor dem Store). Angewendet wird per data-theme am Wurzelelement:
   ein kleines Skript im Kopf der Seite (build/build.mjs, THEME_BOOT) setzt es vor dem ersten Zeichnen, BL.theme.apply() hält es danach aktuell.
   Im Artifact gilt die Einstellung der App, nicht die des Rahmens ("system" folgt nur prefers-color-scheme des Browsers).
   BL.theme.get()            gewählter Modus: "dark" | "light" | "system"
   BL.theme.effective(mode?) tatsächliches Thema: "dark" | "light"
   BL.theme.set(mode)        speichert (config/ui + localStorage), wendet an -> Promise
   BL.theme.apply(mode?)     setzt data-theme, color-scheme der Statusleiste; Ereignis "theme" (effektives Thema)
   BL.theme.bg()             Grundfarbe des aktuellen Themas (für die Statusleiste)
   Ereignis "theme": BL.on("theme", function(effective){ … }) – z. B. Diagramme, die Farben einmal lesen
   =================================================================== */
(function(){
  "use strict";
  var MODES = ["dark", "light", "system"], BG = {dark: "#0B0C14", light: "#E9ECF2"}, last = null;
  function norm(m){ return MODES.indexOf(m) >= 0 ? m : "dark"; }
  function get(){ return norm(LS.get("bl.theme")); }
  function systemLight(){
    try{ return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches); }catch(e){ return false; }
  }
  function effective(mode){
    var m = norm(mode == null ? get() : mode);
    return m === "system" ? (systemLight() ? "light" : "dark") : m;
  }
  function bg(){ return BG[effective()]; }
  /* Statusleiste (nur nativ): dunkles Thema = helle Schrift (Style.Dark), helles Thema = dunkle Schrift (Style.Light) */
  function nativeBar(){
    var C = window.Cap || {};
    if(!C.isNative || !C.StatusBar) return;
    function quiet(fn){ try{ var r = fn(); if(r && typeof r.catch === "function") r.catch(function(){}); }catch(e){} }
    quiet(function(){ return C.StatusBar.setStyle({style: effective() === "light" ? C.Style.Light : C.Style.Dark}); });
    if(C.platform === "android") quiet(function(){ return C.StatusBar.setBackgroundColor({color: bg()}); });
  }
  function apply(mode){
    var eff = effective(mode), root = document.documentElement;
    if(root.getAttribute("data-theme") !== eff) root.setAttribute("data-theme", eff);
    nativeBar();
    if(last !== eff){ last = eff; try{ BL.emit("theme", eff); }catch(e){} }
    return eff;
  }
  /* config/ui.theme ist die Wahrheit; von 20-config.js nach Laden und Speichern gerufen (wie BL.i18n.syncConfig) */
  function syncConfig(mode){
    if(MODES.indexOf(mode) < 0) return;
    if(LS.get("bl.theme") !== mode) LS.set("bl.theme", mode);
    apply(mode);
  }
  function set(mode){
    if(MODES.indexOf(mode) < 0) return Promise.reject(new Error("Thema unbekannt: " + mode));
    LS.set("bl.theme", mode);
    apply(mode);
    var p = BL.config && BL.config.save ? BL.config.save({theme: mode}) : Promise.resolve();
    return Promise.resolve(p).catch(function(){}).then(function(){ return mode; });
  }
  /* „System“ folgt dem Gerät auch während die App läuft */
  try{
    var mq = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)");
    var onSys = function(){ if(get() === "system") apply(); };
    if(mq){ if(mq.addEventListener) mq.addEventListener("change", onSys); else if(mq.addListener) mq.addListener(onSys); }
  }catch(e){}
  BL.theme = {modes: MODES.slice(), get: get, effective: effective, set: set, apply: apply, syncConfig: syncConfig, bg: bg};
  apply();
})();
