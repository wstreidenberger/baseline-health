/* ===================================================================
   BL.tlSaetze – Zählregel für Trainingssätze, eine Wahrheitsquelle für Report, Statistik und Snapshot (D3 T, Zählregel; docs/PLAN-2.0-DESIGN-D3.md).
   Ein Satz zählt genau dann, wenn das Trainingsmodul (src/modules/tl/script.js: filled, did, kindOf, bwMark) ihn zählt: Wiederholungen > 0 und
   (kg > 0, oder bw:true am Satz, oder die Übung ist laut Katalog (kind) bzw. Vorgabe-Liste eine Körpergewicht-Übung). Kein DOM, kein Zustand,
   getestet in test/unit/tlsaetze.spec.mjs. Der Katalog ist das Feld `catalog` des Dokuments config/plan ({Übungsname: {kind, ...}}); fehlt er, gilt nur die Vorgabe-Liste.
   Die Vorgabe-Liste BW_DEF ist eine Kopie aus dem Trainingsmodul (dort BW_DEF); wer sie dort ändert, ändert sie hier mit.
   BL.tlSaetze.BW_DEF                    Übungen, die ohne Eintrag im Katalog als Körpergewicht gelten
   BL.tlSaetze.kindOf(name, katalog)     Art der Übung: kind aus dem Katalog, sonst "bw" (Vorgabe-Liste), sonst "kg"
   BL.tlSaetze.istKoerpergewicht(name, katalog)   kindOf === "bw"
   BL.tlSaetze.ausgefuellt(z, name, katalog)      Satz ist ausgefüllt (wie filled im Trainingsmodul, mit der Art der Übung)
   BL.tlSaetze.zaehlt(z, name, katalog)           ausgefüllt und nicht als nicht abgehakt gespeichert (done:false) und kein Aufwärmsatz (tag "W")
   BL.tlSaetze.arbeitssaetze(e, katalog)          Sätze einer Übung e {name, sets, skipped, warmup}, die zählen; übersprungene und Aufwärmübungen: []
   =================================================================== */
(function(){
  "use strict";
  var BW_DEF = {"Rückenstrecker": 1, "Hyperextension": 1, "Hyperextensions": 1, "Rückenstrecker Bank": 1, "Back Extension": 1};
  function eintrag(name, katalog){ return katalog && typeof katalog === "object" && Object.prototype.hasOwnProperty.call(katalog, name) && katalog[name] && typeof katalog[name] === "object" ? katalog[name] : null; }
  function kindOf(name, katalog){
    var c = eintrag(name, katalog);
    return (c && c.kind) || (Object.prototype.hasOwnProperty.call(BW_DEF, name) ? "bw" : "kg");
  }
  function istKoerpergewicht(name, katalog){ return kindOf(name, katalog) === "bw"; }
  function ausgefuellt(z, name, katalog){
    if(!z || typeof z !== "object") return false;
    return z.reps != null && z.reps > 0 && ((z.kg != null && z.kg > 0) || z.bw === true || istKoerpergewicht(name, katalog));
  }
  function zaehlt(z, name, katalog){ return ausgefuellt(z, name, katalog) && z.done !== false && z.tag !== "W"; }
  function arbeitssaetze(e, katalog){
    if(!e || e.skipped || e.warmup) return [];
    return (e.sets || []).filter(function(z){ return zaehlt(z, e.name, katalog); });
  }
  BL.tlSaetze = {BW_DEF: BW_DEF, kindOf: kindOf, istKoerpergewicht: istKoerpergewicht, ausgefuellt: ausgefuellt, zaehlt: zaehlt, arbeitssaetze: arbeitssaetze};
})();
