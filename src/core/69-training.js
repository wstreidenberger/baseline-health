/* ===================================================================
   BL.training – reine Satz-Regeln für den Bereich Training (Design 2.0, Stufe D3 Paket T, docs/PLAN-2.0-DESIGN-D3.md, „Bauplan Paket T“).
   Kein DOM, kein Zustand, getestet in test/unit/training2.spec.mjs. Texte stehen nur als Schlüssel (training2.*, src/i18n/parts/training2.<sprache>.json);
   das Modul (src/modules/tl) setzt die Zahlen und Namen ein. Sätze kommen nur aus Daten, die der Bereich schon hat. Keine neuen Schwellen, keine Trainingstage, kein Ruhetag (das wäre F4).
   BL.training.WOERTER_MAX                 6 (höchstens sechs Wörter im Antwort-Satz)
   BL.training.woerter(text)               Anzahl Wörter (durch Leerraum getrennt)
   BL.training.startSatz(inp)              Antwort-Satz der Startansicht -> {art, key, p, unter: {key, p} | null, aktion}
                                           inp {hatPlan, offen: {heute, erledigt, gesamt, datum} | null, heuteFertig, titel, uebungen, zyklus: {i, k} | null}
                                           Reihenfolge: keinplan | laeuft | offen | heute | naechste
                                           aktion: plan | fortsetzen | starten (Hauptaktion); "offen" bietet zusätzlich „Abschließen“ (Modul)
   BL.training.wocheWert(inp)              Einheiten der letzten 7 Tage {wert, ziel, erreicht}; inp {daten: [JJJJ-MM-TT der zählenden Einheiten], heute, ziel}
                                           7-Tage-Wert mit 8-Tage-Regel (bisherige Rechnung der Start-Kachel): bei Training jeden 2. Tag fällt am Tag vor dem nächsten Training eine Einheit aus dem 7-Tage-Fenster
   BL.training.addTage(iso, n)             Datumstext JJJJ-MM-TT plus n Tage
   BL.training.verlaufSatz(inp)            Satz der Verlaufsansicht -> {art, key, p, unter} ; inp {einheiten, tage, saetze, tonnen, hatEinheiten (es gibt Einheiten, nur keine im Zeitraum)}
   BL.training.planSatz(inp)               Satz der Planansicht -> {art, key, p, unter: {key, p} | null}; inp {hatPlan, zyklus, ablaeufe, uebungen, modus, tage}
   =================================================================== */
(function(){
  "use strict";
  var WORTER = 6;
  function isN(x){ return typeof x === "number" && isFinite(x); }
  function woerter(t){ var s = String(t == null ? "" : t).trim(); return s ? s.split(/\s+/).length : 0; }
  function addTage(iso, n){
    var p = String(iso).split("-"), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n, 12));
    return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0");
  }
  function startSatz(inp){
    inp = inp || {};
    var o = inp.offen || null;
    if(!inp.hatPlan && !o) return {art: "keinplan", key: "training2.st.keinplan", p: {}, unter: {key: "training2.st.unter.keinplan", p: {}}, aktion: "plan"};
    if(o && o.heute) return {art: "laeuft", key: "training2.st.laeuft", p: {}, unter: {key: "training2.st.unter.laeuft", p: {done: o.erledigt | 0, length: o.gesamt | 0}}, aktion: "fortsetzen"};
    if(o) return {art: "offen", key: "training2.st.offen", p: {}, unter: {key: "training2.st.unter.offen", p: {done: o.erledigt | 0, length: o.gesamt | 0, date: o.datum == null ? "" : String(o.datum)}}, aktion: "fortsetzen"};
    var titel = String(inp.titel == null ? "" : inp.titel).trim();
    if(inp.heuteFertig) return {art: "heute", key: "training2.st.heute", p: {}, unter: titel ? {key: "training2.st.unter.naechste", p: {titel: titel}} : null, aktion: "starten"};
    var z = inp.zyklus && isN(inp.zyklus.i) && isN(inp.zyklus.k) ? inp.zyklus : null, n = inp.uebungen | 0;
    var rest = z ? {key: "training2.st.unter.zyklus", p: {n: n, i: z.i, k: z.k}} : {key: "training2.st.unter.rotation", p: {n: n}};
    /* „Als Nächstes: <Titel>.“ hat zwei Wörter vor dem Titel; wird der Satz länger als sechs Wörter, steht der Titel in der Unterzeile */
    if(!titel || 2 + woerter(titel) > WORTER) return {art: "naechste-lang", key: "training2.st.bereit", p: {}, unter: !titel ? rest : z ? {key: "training2.st.unter.titelzyklus", p: {titel: titel, n: n, i: z.i, k: z.k}} : {key: "training2.st.unter.titelrotation", p: {titel: titel, n: n}}, aktion: "starten"};
    return {art: "naechste", key: "training2.st.naechste", p: {titel: titel}, unter: rest, aktion: "starten"};
  }
  function wocheWert(inp){
    inp = inp || {};
    var daten = (inp.daten || []).filter(function(d){ return typeof d === "string" && d; }), heute = inp.heute, ziel = isN(inp.ziel) ? inp.ziel : 3.5;
    if(!heute) return {wert: 0, ziel: ziel, erreicht: false};
    var cut7 = addTage(heute, -6), tdy = daten.indexOf(heute) >= 0, cut8 = addTage(heute, tdy ? -7 : -8);
    var n7 = daten.filter(function(d){ return d >= cut7; }).length, n8 = daten.filter(function(d){ return d >= cut8; }).length;
    var wert = Math.max(n7, Math.round(n8 * 7 / 8 * 2) / 2);
    return {wert: wert, ziel: ziel, erreicht: wert >= ziel};
  }
  function verlaufSatz(inp){
    inp = inp || {};
    var n = inp.einheiten | 0, t = inp.tage | 0;
    if(n <= 0 && !inp.hatEinheiten) return {art: "keiner", key: "training2.vl.keiner", p: {}, unter: null};
    var unter = isN(inp.saetze) && inp.saetze > 0 ? {key: "training2.vl.unter", p: {saetze: Math.round(inp.saetze), tonnen: inp.tonnen == null ? "" : String(inp.tonnen)}} : null;
    return {art: "einheiten", key: "training2.vl.einheiten", p: {n: n, t: t}, unter: unter};
  }
  function planSatz(inp){
    inp = inp || {};
    if(!inp.hatPlan) return {art: "keinplan", key: "training2.pl.keinplan", p: {}, unter: null};
    var unter = inp.modus ? {key: isN(inp.tage) && inp.tage > 0 ? "training2.pl.unter.tage" : "training2.pl.unter.modus", p: {modus: String(inp.modus), tage: isN(inp.tage) ? inp.tage : 0}} : null;
    if(inp.zyklus > 0) return {art: "zyklus", key: "training2.pl.zyklus", p: {k: inp.zyklus | 0}, unter: unter};
    return {art: "ablaeufe", key: "training2.pl.ablaeufe", p: {n: inp.ablaeufe | 0, m: inp.uebungen | 0}, unter: unter};
  }
  BL.training = {WOERTER_MAX: WORTER, woerter: woerter, addTage: addTage, startSatz: startSatz, wocheWert: wocheWert, verlaufSatz: verlaufSatz, planSatz: planSatz};
})();
