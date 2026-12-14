/* ===================================================================
   BL.exvis2 – Paket X4c-1 (docs/PLAN-EXVIS-2.md, „Bauplan X4c“, „X4c-1: Klimmzug“): Klimmzug im Obergriff nach ACE „Pull-ups“ (Id 191), NASM „Pull-Up“ und NFPT „How To Do Pull-Ups“.
   Lädt nach data/exvis2.x4b.js (der Build bindet src/data/*.js alphabetisch ein). Freigeschaltet (abgenommen:true) im letzten Commit; die Abnahme steht im Feld abnahme. „Klimmzug mit Band“ hat weder Datensatz noch Alias und bleibt bei der alten Darstellung.
   Neuer Baustein (Seitenansicht, Figur hängt, blickt nach rechts):
     klimmzugstange  Stange als Kreis (Achse quer zur Bildebene) an fester Stelle, getragen von einem Pfosten hinter der Figur mit Querholm.
                     g: x, y Mitte der Stange, r Radius, post x des Pfostens, kopf Radius des Kopfes für die Prüfung (Vorgabe 10,6).
                     Anker (alle Phasen, auch Fehlbilder): Hand an der Stange (Abstand der Hand G zur Stangenachse unter 1,5 Einheiten); Schuhsohle mindestens 10 Einheiten über dem Boden (beide Füße; X4c-E18, vorher 4);
                     Kopf berührt die Stange nicht (Abstand Kopfmitte zur Stangenachse mindestens Kopfradius plus Stangenradius plus 1).
   Neuer Pose-Zusatz haengt:{x, y} (in exvis2.js, XM.pose): die Hand liegt in jeder Phase auf (x, y); die Figur wird als Ganzes verschoben.
   Schemawerte (Grundform, kein Hersteller, kein Satz im Text hängt an ihnen): Lage der Stange und des Pfostens; die Stange liegt in allen Phasen 15 Einheiten vor dem Schultergelenk (der Kopf kommt an ihr vorbei).
   Arm über Winkel (a Oberarm, e Ellbogenbeugung, uk Projektion des Oberarms): Die Werte kommen aus einer Suche, die die Hand auf 15 Einheiten vor der Schulter und die Höhe der Hand über der Schulter auf einen Wert zwischen 60,1 (Start, Arme gestreckt) und 6,4 (Ende, Kinn auf Höhe der Stange) legt; der Test hält sie fest.
   Belege je Aussage mit Fundstelle: docs/design-2.0/BELEGE-EXVIS2.md, Abschnitt „Paket X4c-1: Klimmzug“. Texte: i18n/parts/exvis2.*.json (Schlüssel exvis2.klimm.*)
   =================================================================== */
(function(){
"use strict";
var X = window.BL && window.BL.exvis2; if(!X || !X.registerData) return;
var XM = X.model, U = X.util, f1 = U.f1;

/* ---------- Live-Wert ---------- */
X.registerValue("hubweg", {f:function(P, P0){ return Math.round(Math.max(0, P0.S.y - P.S.y)*XM.CM) + " cm"; }});   /* Weg des Körpers nach oben gegenüber dem Start (Schema) */

/* ---------- Gerätebaustein ---------- */
X.registerGear("klimmzugstange", {
  layer:"back",
  svg:function(P, g){
    var r = g.r || 2.8, top = g.y - r, s = "";
    s += '<rect class="x2-benchl" x="' + f1(g.post - 14) + '" y="' + f1(XM.FLOOR - 3.5) + '" width="28" height="3.5" rx="1.5"/>';
    s += '<rect class="x2-bench" x="' + f1(g.post - 2.5) + '" y="' + f1(top) + '" width="5" height="' + f1(XM.FLOOR - 3.5 - top) + '"/>';
    s += '<rect class="x2-bench" x="' + f1(g.post - 2.5) + '" y="' + f1(top) + '" width="' + f1(g.x - g.post + 2.5) + '" height="' + f1(2*r) + '" rx="1.5"/>';   /* Querholm auf der Höhe der Stange: von der Seite führt er waagerecht zur Stange (Kreis) */
    s += '<circle class="x2-db" cx="' + f1(g.x) + '" cy="' + f1(g.y) + '" r="' + r + '"/>';
    return s;
  },
  anchors:function(P, g){
    var r = g.r || 2.8, hr = g.kopf || 10.6, bar = {x:g.x, y:g.y}, dk = XM.dist(P.HD, bar);
    var lo = Math.min(XM.FLOOR - U.shoeLow(P.A, P.fr), XM.FLOOR - U.shoeLow(P.far.A, P.far.fr));   /* kleinster Abstand einer Schuhsohle zum Boden */
    /* Die beiden letzten Anker sind harte Grenzen: Abweichung 0 = erfüllt, sonst über 1,5, damit die Prüfung (Grenze 1,5) bei jeder Unterschreitung anschlägt */
    return [{n:"Hand an der Stange", d:XM.dist(P.G, bar)},
      {n:"Schuhsohle mindestens 10 Einheiten über dem Boden", d:lo >= 10 ? 0 : 1.5 + (10 - lo)},
      {n:"Kopf berührt die Stange nicht", d:dk >= hr + r + 1 ? 0 : 1.5 + (hr + r + 1 - dk)}];
  }
});

/* ---------- Klimmzug ---------- */
var BAR = {x:160, y:-6, r:2.8, post:96};
/* Körper hängt senkrecht: Beine gestreckt nebeneinander, Rumpf aufrecht, Kopf in Linie. Die Hand liegt auf der Stange (haengt). */
function body(a, e, uk){ return {s:0, k:0, th:0, r:0, n:0, a:a, e:e, uk:uk, haengt:{x:BAR.x, y:BAR.y}}; }
function swing(a, e, uk, th, s){ var p = body(a, e, uk); p.th = th; p.s = s; return p; }

X.registerData("Klimmzug", {
  texte:"exvis2.klimm", ansicht:"seite", vb:[60, -34, 190, 244], vbErr:[60, -42, 190, 252],
  geraet:[{t:"boden", x:[64, 244], fern:"frei"}, {t:"klimmzugstange", x:BAR.x, y:BAR.y, r:BAR.r, post:BAR.post}],
  stand:"gestuetzt",
  linear:true,   /* Motor-Zusatz: gleichmäßig über den ganzen Weg */
  keys:[
    {u:0, p:body(163.54, 4.89, 1)},          /* Hang, Arme ganz gestreckt (Beugung unter 10 Grad) */
    {u:.039, p:body(150.59, 28.41, 0.95)},
    {u:.095, p:body(141, 43.37, 0.89)},
    {u:.166, p:body(131.26, 55.92, 0.81)},
    {u:.24, p:body(122.12, 65.6, 0.73)},
    {u:.322, p:body(112.73, 73.38, 0.64)},
    {u:.415, p:body(102.75, 80.26, 0.55)},
    {u:.508, p:body(93.35, 85.24, 0.46)},
    {u:.601, p:body(84.46, 88.9, 0.37)},
    {u:.695, p:body(75.89, 92.42, 0.29)},
    {u:.778, p:body(68.14, 96.17, 0.23)},
    {u:.862, p:body(60.22, 100.13, 0.17)},
    {u:.933, p:body(52.96, 104.7, 0.13)},
    {u:1, p:body(45.23, 110.38, 0.1)}            /* Kinn auf Höhe der Stange, Ellbogen unter der Schulter an der Körperseite */
  ],
  takt:[3000, 800, 3000, 800],
  phasen:{ruhe:[{bis:.02, k:"start"}, {bis:.98, k:"mitte"}, {bis:1.01, k:"ende"}], lauf:["auf", "halten", "ab", "oben"], knoepfe:[{u:0, k:"start"}, {u:.5, k:"mitte"}, {u:1, k:"ende"}]},
  steigt:"auf",
  muskeln:["oberer_ruecken"],
  werte:["ellbogen", "hubweg"],
  legende:["muskeln", "ruecken"],
  fuehrung:{ruecken:true, blick:true},   /* kein Weg: Hand und Stange stehen still, der Weg der Schulter liegt im Körper (verdeckt) */
  punkte:[
    {ort:{j:"G", von:[4, -2], fest:[190, 0], ziel:"G"}},
    {ort:{j:"S", von:[-4, 0], nach:[-28, 8], ziel:"S"}},
    {ort:{j:"sp2", von:[8, 0], nach:[36, 14], ziel:"sp2"}},
    {ort:{j:"E", von:[4, 0], nach:[30, 4], ziel:"E"}},
    {ort:{j:"HD", von:[-6, -4], nach:[-30, -4], ziel:"HD"}}
  ],
  ablauf:[{a:false}, {a:false}, {a:true}, {a:false}],
  tiefe:true, einstellung:false,
  fehler:[
    {pose:swing(93.35, 85.24, .46, -10, -30), mark:{ring:{j:"H", r:20}}, gelenk:"s", ref:0.5},
    {pose:body(150.49, 30, 1), mark:{ring:{j:"E", r:14}}, gelenk:"e", ref:0},
    (function(){ var p = body(26.1, 127.8, .1); p.n = -25; return {pose:p, mark:{ring:{j:"HD", r:15}}, gelenk:"n", ref:1}; })()
  ],
  abbruch:{n:4, note:false},
  belege:{"punkt.1":[0, 1, 2], "punkt.2":[0, 1, 2], "punkt.3":[0, 1, 2], "punkt.4":[0, 1], "punkt.5":[0, 1, 2],
    "ablauf.1":[0, 2], "ablauf.2":[0, 1], "ablauf.3":[0, 2], "ablauf.4":[0, 2],
    "tiefe":[0, 1, 2], "fehler.1":[0, 1, 2], "fehler.2":[0, 1, 2], "fehler.3":[0, 2],
    "abbruch.1":"regel", "abbruch.2":"regel", "abbruch.3":"regel", "abbruch.4":"regel"},
  quellen:[
    {url:"https://www.acefitness.org/resources/everyone/exercise-library/191/pull-ups/", org:true},
    {url:"https://www.nasm.org/exercise-library/pull-up", org:true},
    {url:"https://www.nfpt.com/?p=10925", org:true}
  ],
  hinweis:"person",
  abweichung:true, bildnote:true, rechnung:false,
  abgenommen:true, abnahme:"Opus, Abnahme X4c-1 vom 15.11.2026 (docs/TESTREPORT.md, Abschnitt „Abnahme X4c-1: Klimmzug (15.11.2026)“)"
});
})();
