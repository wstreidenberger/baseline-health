/* ===================================================================
   BL.koerper – reine Rechenhilfen für den Bereich Körper (Design 2.0, Stufe D3 Paket K, docs/PLAN-2.0-DESIGN-D3.md). Kein DOM, kein Zustand, getestet in test/unit/koerper2.spec.mjs.
   Texte stehen nur als Schlüssel (koerper2.*, src/i18n/parts/koerper2.<sprache>.json); die Module setzen die Zahlen ein.
   BL.koerper.WENIG                      0,2: „wenig“ heißt mehr als 20 % unter dem eigenen Schnitt (Entscheidung Hauptsitzung D3: nur dort, wo die bestehende Auswertung keine Markierung liefert)
   BL.koerper.mittel(liste)              Mittelwert der Zahlen (null ohne Zahl)
   BL.koerper.schnitte(nachten)          Ø je Kennzahl aus Nächten [{tief, rem, dauer, wach}] (Minuten); n = Anzahl Nächte mit Dauer; null unter 3 Nächten
   BL.koerper.schlafBefund(w, avg, opt)  Befund einer Nacht gegen den Schnitt -> {tief, rem, dauer, wach, befund, key}
                                         w {tief, rem, dauer, wach}; opt {tiefUnsicher, phasenFremd}: unsicherer Tiefschlaf-Index (1.6.2) wird für Tief und REM nie als „wenig“ gewertet;
                                         bei Phasen von Withings (phasenFremd) gilt nur die Dauer gegen den Schnitt (Geräte liegen unterschiedlich).
                                         Zustand je Kennzahl: "wenig" | "rahmen" | "unsicher" | "ohne"; befund: tief | rem | dauer | rahmen | dauerok | unsicher | keinschnitt
   BL.koerper.balkenZustand(v, avg)      Zustand eines Vergleichsbalkens aus Wert gegen eigenen Schnitt: abweichend (mehr als 20 % darunter) | rahmen | keine
   BL.koerper.erholungSatz(band)         Schlüssel des Satzes aus der bestehenden Einstufung (gruen, gelb, rot)
   BL.koerper.erholungKopf(band, empfehlung)  Kopfsatz der Erholung -> {key, p}; greift die HRV-Regel (wie auf Heute, BL.heute.lockerTage), lautet er „Heute locker: HRV seit n Tagen niedrig.“, sonst der Satz des Bandes
   BL.koerper.zWort(k, z)                Schlüssel des Wortes für einen Bestandteil des Scores (k: hrv, ruhepuls, schlaf, last; z: Beitrag zum Score, positiv = günstig); „keine“ ohne Wert
   BL.koerper.datenSatz(inp)             Satz der Daten-Seite -> {art, key, p}; inp {ok, verbunden, stunden, tage, hatDaten}
   BL.koerper.masseSatz(inp)             Satz der Maße-Seite -> {art, key, p}; inp {gewicht, ziel, richtung, einheit} (Zahlen)
   BL.koerper.altNacht(datum, heute, istNeueste)  true, wenn die gezeigte Nacht die neueste ist und älter als gestern (Aufwachtag vor gestern): Alt-Darstellung
   BL.koerper.tageszahl(a, b)            Tage zwischen zwei Datumstexten JJJJ-MM-TT
   =================================================================== */
(function(){
  "use strict";
  var WENIG = 0.2;
  function isN(x){ return typeof x === "number" && isFinite(x); }
  function mittel(l){ var a = (l || []).filter(isN); if(!a.length) return null; var s = 0; a.forEach(function(x){ s += x; }); return s / a.length; }
  function schnitte(nachten){
    var list = (nachten || []).filter(function(n){ return n && isN(n.dauer); });
    if(list.length < 3) return null;
    return {tief: mittel(list.map(function(n){ return n.tief; })), rem: mittel(list.map(function(n){ return n.rem; })), dauer: mittel(list.map(function(n){ return n.dauer; })), wach: mittel(list.map(function(n){ return n.wach; })), n: list.length};
  }
  function zustand(v, avg){
    if(!isN(v) || !isN(avg) || !(avg > 0)) return "ohne";
    return (v - avg) / avg < -WENIG ? "wenig" : "rahmen";
  }
  function schlafBefund(w, avg, opt){
    w = w || {}; opt = opt || {};
    var a = avg || {};
    var z = {tief: zustand(w.tief, a.tief), rem: zustand(w.rem, a.rem), dauer: zustand(w.dauer, a.dauer), wach: "ohne"};
    if(opt.phasenFremd){ z.tief = "ohne"; z.rem = "ohne"; }
    else if(opt.tiefUnsicher){ z.tief = "unsicher"; z.rem = "unsicher"; }   /* REM-Index stammt aus demselben unsicheren Puls (Info-Blatt: kein Befund für Tief und REM) */
    var b;
    if(z.tief === "wenig") b = "tief";
    else if(z.rem === "wenig") b = "rem";
    else if(z.dauer === "wenig") b = "dauer";
    else if(z.dauer === "ohne" && z.tief === "ohne" && z.rem === "ohne") b = "keinschnitt";
    else if(z.tief === "unsicher") b = "unsicher";
    else if(z.tief === "ohne" || z.rem === "ohne") b = z.dauer === "rahmen" ? "dauerok" : "keinschnitt";
    else b = "rahmen";
    return {tief: z.tief, rem: z.rem, dauer: z.dauer, wach: z.wach, befund: b, key: "koerper2.sl.b." + b};
  }
  function balkenZustand(v, avg){ var z = zustand(v, avg); return z === "wenig" ? "abweichend" : z === "rahmen" ? "rahmen" : "keine"; }
  function erholungSatz(band){ return band === "gruen" ? "koerper2.er.gut" : band === "rot" ? "koerper2.er.niedrig" : band === "gelb" ? "koerper2.er.normal" : "koerper2.er.keine"; }
  function erholungKopf(band, emp){
    var n = BL.heute && BL.heute.lockerTage ? BL.heute.lockerTage(emp) : null;
    if(n != null) return {key: "koerper2.er.locker", p: {n: n}};
    return {key: erholungSatz(band), p: {}};
  }
  function zWort(k, z){
    if(!isN(z)) return "koerper2.z.keine";
    var st = z <= -1 ? "sm" : z < -0.5 ? "m" : z >= 1 ? "sp" : z > 0.5 ? "p" : "n";
    if(k === "last") st = z <= -1 ? "sm" : z < -0.5 ? "m" : "n";
    return "koerper2.z." + k + "." + st;
  }
  function datenSatz(inp){
    inp = inp || {};
    if(inp.ok === false) return {art: "nicht", key: "koerper2.da.nicht", p: {}};
    if(inp.verbunden === false) return {art: "unverbunden", key: "koerper2.da.unverbunden", p: {}};
    if(!isN(inp.stunden)) return {art: "keiner", key: "koerper2.da.keiner", p: {}};
    if(inp.stunden > 36) return {art: "alt", key: "koerper2.da.alt", p: {n: Math.max(1, isN(inp.tage) ? inp.tage : Math.floor(inp.stunden / 24))}};
    return {art: "aktuell", key: "koerper2.da.aktuell", p: {}};
  }
  function masseSatz(inp){
    inp = inp || {};
    var g = inp.gewicht;
    if(!isN(g)) return {art: "leer", key: "koerper2.ma.leer", p: {}};
    if(isN(inp.ziel) && inp.richtung !== "halten"){
      var rest = inp.richtung === "hoch" ? inp.ziel - g : g - inp.ziel, ab = Math.round(Math.abs(rest) * 10) / 10;
      if(ab === 0 || rest < 0) return {art: "erreicht", key: "koerper2.ma.erreicht", p: {w: g, ziel: inp.ziel}};
      return {art: "rest", key: "koerper2.ma.rest", p: {w: g, rest: ab, ziel: inp.ziel}};
    }
    return {art: "wert", key: "koerper2.ma.wert", p: {w: g}};
  }
  function tageszahl(a, b){
    var pa = String(a).split("-"), pb = String(b).split("-");
    return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 86400000);
  }
  function altNacht(datum, heute, istNeueste){
    if(!datum || !heute || !istNeueste) return false;
    return tageszahl(datum, heute) > 1;
  }
  BL.koerper = {WENIG: WENIG, mittel: mittel, schnitte: schnitte, schlafBefund: schlafBefund, balkenZustand: balkenZustand, erholungSatz: erholungSatz, erholungKopf: erholungKopf, zWort: zWort, datenSatz: datenSatz, masseSatz: masseSatz, altNacht: altNacht, tageszahl: tageszahl};
})();
