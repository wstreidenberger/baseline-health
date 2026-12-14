/* ===================================================================
   BL – Baseline-Schichten (Light DOM, läuft vor allen Modulen)
   BL.store   Storage-Adapter (Oberfläche der db-Capability)
   BL.ai      KI-Adapter (anthropic-api | sample)
   BL.config  UI-Konfiguration (config/ui)
   BL.tools   Werkzeuge für den Coach
   =================================================================== */
/* Profile (F7): Im Nebenprofil bekommt jeder Schlüssel dieser Schicht den Präfix "p<id>:" (LS_PFX, einmal beim Start bestimmt; ein Wechsel lädt die Seite neu).
   Geräteweit bleiben nur die Schlüssel in LS_GLOBAL (Profil-Registry, aktives Profil, Sprache, Sperre, Datenschutz-Hinweis der Einrichtung). Der Präfix wird unten nach der Anlage von BL gesetzt,
   weil er vom Build-Ziel abhängt (Artifact: keine Profile). Module, die localStorage direkt benutzen, sind davon nicht betroffen. */
var LS_PFX = "";
var LS_GLOBAL = {"bl.profiles":1, "bl.profile.active":1, "bl.lang":1, "bl.theme":1, "bl.lock":1, "bl.onb.privacyOk":1};   /* bl.onb.privacyOk: Datenschutz-Hinweis der Einrichtung, einmal je Gerät (core/94-onboarding.js) */
function lsKey(k){ return (LS_PFX && !LS_GLOBAL[k]) ? LS_PFX + k : k; }
var LS = {
  get:function(k){ try{ return localStorage.getItem(lsKey(k)); }catch(e){ return null; } },
  set:function(k,v){ try{ localStorage.setItem(lsKey(k),v); return true; }catch(e){ return false; } },
  del:function(k){ try{ localStorage.removeItem(lsKey(k)); }catch(e){} },
  getJSON:function(k,d){ try{ var v=localStorage.getItem(lsKey(k)); return v?JSON.parse(v):d; }catch(e){ return d; } },
  setJSON:function(k,v){ try{ localStorage.setItem(lsKey(k),JSON.stringify(v)); return true; }catch(e){ return false; } }
};
/* BL.version: App-Version, der Build ersetzt den Platzhalter aus package.json (build/build.mjs).
   BL.build: Build-Stempel {zeit: ISO-Zeit des Builds, commit: Kurz-Hash, "+" = mit nicht eingecheckten Änderungen gebaut}; BL.versionLabel() für die Anzeige.
   BL.target: Build-Ziel "app" (Capacitor, Standard) oder "artifact" (Claude-Artifact, BL_TARGET=artifact). Module fragen Fähigkeiten über BL.ai/BL.health/BL.files ab,
   BL.target nur für reine Anzeigeentscheidungen (z. B. fehlende Dateien wie die Datenschutzerklärung). */
var BL = window.BL = { LS:LS, data:{}, version:"__BL_VERSION__", target:"__BL_TARGET__", build:{zeit:"__BL_BUILD_TIME__", commit:"__BL_COMMIT__"} };
/* "1.4.1 · 07.11.2026 10:40 · 41475e1" (Ortszeit des Geräts); fehlende Teile fallen weg (z. B. Tests ohne Build-Stempel) */
BL.versionLabel = function(){
  var out = [String(BL.version || "")], b = BL.build || {}, z = b.zeit && b.zeit.indexOf("__") !== 0 ? new Date(b.zeit) : null;
  if(z && !isNaN(z.getTime())){
    var p2 = function(n){ return (n < 10 ? "0" : "") + n; };
    out.push(p2(z.getDate()) + "." + p2(z.getMonth() + 1) + "." + z.getFullYear() + " " + p2(z.getHours()) + ":" + p2(z.getMinutes()));
  }
  if(b.commit && b.commit.indexOf("__") !== 0) out.push(b.commit);
  return out.join(" · ");
};
/* aktives Profil (Id) aus der geräteweiten Registry; ungültige oder unbekannte Angaben ergeben das Hauptprofil "main" */
BL.profileId = (function(){
  if(BL.target === "artifact") return "main";
  try{
    var id = localStorage.getItem("bl.profile.active");
    if(!id || id === "main" || !/^[a-z0-9]{3,12}$/.test(id)) return "main";
    var reg = JSON.parse(localStorage.getItem("bl.profiles") || "[]");
    return Array.isArray(reg) && reg.some(function(p){ return p && p.id === id; }) ? id : "main";
  }catch(e){ return "main"; }
})();
LS_PFX = BL.profileId === "main" ? "" : "p" + BL.profileId + ":";
/* Externe Links (Empfehlungslink Aniva: gekennzeichnet, siehe Blutwerte-Modul) */
BL.LINKS = { aniva:"https://anivahealth.com", anivaLabel:"Website", meldung:"__BL_MELDUNG__", cloud:"__BL_CLOUD_URL__", cam:"__BL_CAM_URL__", anthropicKeys:"https://platform.claude.com/settings/keys" };   /* meldung: Empfänger für „Antwort melden“, cloud: Adresse des Cloud-Servers, cam: Adresse der Aufnahme-Seite (Progress Cam); der Build setzt sie aus store/owner.json (email, cloudUrl, camUrl; leer, wenn die Datei oder das Feld fehlt) */
/* BL.compat: Übergangshilfe. Alte Aufrufe von Capabilities werden mit Fehlercode capability_removed abgelehnt, Module fangen das in try/catch ab */
BL.compat = { use: function(){ return Promise.reject({ code:"capability_removed", message:"Diese Funktion ist in der App nicht mehr als Capability verfügbar." }); } };
function clone(o){ return JSON.parse(JSON.stringify(o)); }
function isObj(o){ return o!==null && typeof o==="object" && !Array.isArray(o); }

/* kleiner Ereignisbus */
var listeners = {};
BL.on = function(ev, fn){ (listeners[ev] = listeners[ev] || []).push(fn); return function(){ listeners[ev] = (listeners[ev]||[]).filter(function(f){ return f!==fn; }); }; };
/* BL.emit(ev, a, b): zwei Nutzlasten, rückwärtskompatibel (Hörer mit einem Parameter sehen nur a). Beispiel: BL.emit("view", token, {sub:"schlaf"}) */
BL.emit = function(ev, a, b){ (listeners[ev]||[]).slice().forEach(function(fn){ try{ fn(a, b); }catch(e){ console.error(e); } }); };

