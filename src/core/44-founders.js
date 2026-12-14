/* ===================================================================
   BL.founders – vorinstallierter Trainingsplan „Founders Training“ (2.30.0, Wunsch von Nutzer am 22.11.2026)
   Jede neue App-Instanz startet mit diesem Plan statt mit einem leeren Trainingslog.
   Inhalt: des Nutzers Plan (Stand 21.11.2026) im Format von config/plan. Nur die Struktur: Blöcke, Varianten, Sätze, Pausen,
   Aufwärmsätze, Myo-Reps, Drops. Keine Gewichte, keine Gerätestufen (stack/step/addon/base/max/device): die gelten je Gym
   und ermittelt die App selbst aus den Einträgen (2.18.1) bzw. trägt der Nutzer ein (2.25.0). Heimübungen ergänzt der
   Trainingslog selbst (ensureHome, homeInit fehlt hier absichtlich).
   Übungen, die im Plan nicht stehen, aber Varianten bestehender Übungen sind (Reverse Pulldown eng, Scaption Kabel,
   Trizeps Pushdown), liegen im Katalog und lassen sich in der Einheit tauschen.

   Schnittstelle:
     NAME                        -> "Founders Training"
     plan()                      -> neue Kopie des Plans (config/plan), mit name und meta.vorlage = "founders"
     seed(db?)                   -> Promise<boolean>  schreibt config/plan nur, wenn es noch keinen Plan und keine Einheit gibt;
                                    true, wenn geschrieben. Bestehende Nutzerdaten bleiben immer unangetastet.
   Aufruf: shell/boot.js beim Erststart (BL.firstRun), bevor die Module starten.
   Abschalten (Tests): localStorage "bl.noFounders" = "1".
   =================================================================== */
BL.founders = (function(){
  "use strict";

  var NAME = "Founders Training", VERSION = 2;   /* 2: Multipresse Bankdrücken im Brust-Block (Nutzer 08.12.2026) */

  function m(grp, sets, x){ var o = {grp: grp, sets: sets, rest: 40, warm: 0}; if(x) Object.keys(x).forEach(function(k){ o[k] = x[k]; }); return o; }

  var CATALOG = {
    /* Beine */
    "Beinstrecker":            m("Beine", 2, {myo: true}),
    "Beinpresse":              m("Beine", 2, {warm: 2}),
    "Beinbeuger liegend":      m("Beine", 3, {myo: true}),
    "Glute Kickback":          m("Beine", 2, null),
    "Adduktoren":              m("Beine", 3, {myo: true}),
    "Abduktoren":              m("Beine", 2, {myo: true}),
    /* Rücken: Latzug und Rudern, je drei Griffweiten */
    "Pulldown eng":            m("Rücken", 2, {warm: 1}),
    "Pulldown mittel":         m("Rücken", 2, {warm: true}),
    "Pulldown breit":          m("Rücken", 2, {warm: true}),
    "Reverse Pulldown eng":    m("Rücken", 2, null),
    "Rudern vertikal eng":     m("Rücken", 2, null),
    "Rudern vertikal mittel":  m("Rücken", 2, null),
    "Rudern vertikal breit":   m("Rücken", 2, null),
    /* Schulter: aufrechtes Rudern mit leichtem Einstiegssatz vor dem Top-Satz (folge "auf", Nutzer 15.11.2026) */
    "Facepull":                m("Schulter", 3, {myo: true, warm: 1}),
    "Aufrechtes Rudern Kabel": m("Schulter", 2, {warm: 1, folge: "auf"}),
    "Scaption Kabel":          m("Schulter", 2, {warm: true}),
    /* Rumpf */
    "Bauchmuskelmaschine":     m("Rumpf", 2, null),
    "Rückenstrecker":          m("Rumpf", 2, null),
    /* Arme */
    "Bizeps Curl Kabel":       m("Arme", 2, null),
    "Trizeps Pushdown SZ":     m("Arme", 1, null),
    "Trizeps Pushdown Seil":   m("Arme", 2, {drop: 1}),
    "Trizeps Pushdown":        m("Arme", 2, null),
    /* Brust */
    "Dip-Maschine":            m("Brust", 2, {myo: true, warm: true}),
    "Brustmaschine eng":       m("Brust", 2, null),
    "Butterfly":               m("Brust", 2, null),
    /* Multipresse (Smith Machine), Nutzer 08.12.2026: Bankdrücken steht im Plan, die übrigen lassen sich in der Einheit tauschen */
    "Multipresse Bankdrücken":       m("Brust", 2, {warm: 1}),
    "Multipresse Schrägbankdrücken": m("Brust", 2, {warm: 1}),
    "Multipresse Schulterdrücken":   m("Schulter", 2, {warm: 1}),
    "Multipresse Kniebeuge":         m("Beine", 2, {warm: 1})
  };

  var BLOCKS = [
    {grp: "Beine", rotate: [["Beinstrecker", "Beinpresse", "Beinbeuger liegend"], ["Glute Kickback", "Adduktoren", "Beinstrecker", "Abduktoren"]]},
    {grp: "Rücken", key: "Rücken", label: "Pulldown", rotate: [["Pulldown eng"], ["Pulldown mittel"], ["Pulldown breit"]]},
    {grp: "Rücken", key: "Rücken-Rudern", label: "Rudern vertikal", rotate: [["Rudern vertikal eng"], ["Rudern vertikal mittel"], ["Rudern vertikal breit"]]},
    {grp: "Schulter", rotate: [["Facepull", "Aufrechtes Rudern Kabel"]]},
    {grp: "Rumpf", rotate: [["Bauchmuskelmaschine", "Rückenstrecker"]]},
    {grp: "Arme", rotate: [["Bizeps Curl Kabel", "Trizeps Pushdown SZ", "Trizeps Pushdown Seil"]]},
    {grp: "Brust", rotate: [["Multipresse Bankdrücken", "Dip-Maschine", "Brustmaschine eng", "Butterfly"]]}
  ];

  function plan(){
    var p = JSON.parse(JSON.stringify({name: NAME, goal: "aufbau_defizit", blocks: BLOCKS, catalog: CATALOG, supersets: [], supersetsNo: [], mig: ["tp-split-1", "multipresse-1"]}));
    p.meta = {vorlage: "founders", vorlageV: VERSION, name: NAME};
    return p;
  }

  function off(){ try{ return localStorage.getItem("bl.noFounders") === "1"; }catch(e){ return false; } }

  async function seed(db){
    if(off()) return false;
    try{
      var d = db || (await BL.store());
      if(!d) return false;
      if((await d.doc("config/plan").get()).exists) return false;
      var ss = await d.collection("sessions").limit(1).get();
      if(ss && ss.docs && ss.docs.length) return false;
      var p = plan(); p.t = Date.now();
      await d.doc("config/plan").set(p);
      return true;
    }catch(e){ console.error("Founders Training:", e); return false; }
  }

  return {NAME: NAME, VERSION: VERSION, plan: plan, seed: seed};
})();
